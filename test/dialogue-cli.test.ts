import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { runMain, isExecutableEntry } from '../src/cli/main.js';
import { compileDialogue } from '../src/core/DialogueIR.js';
import { cliInput, memoryIO } from './dialogue-command.test.js';

const entry = fileURLToPath(new URL('../src/cli/main.ts', import.meta.url));
const project = fileURLToPath(new URL('..', import.meta.url));

describe('Executable compiler CLI', () => {
  it('recognizes real npm-style bin links while imports and invalid entry paths stay inert', async () => {
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-cli-entry-'));
    try {
      const alias = join(scratch, 'starmade-npc');
      symlinkSync(entry, alias);
      assert.equal(isExecutableEntry(undefined, entry), false);
      assert.equal(isExecutableEntry(join(scratch, 'missing'), entry), false);
      assert.equal(isExecutableEntry(alias, entry), true);
      assert.equal(isExecutableEntry(entry, 'different'), false);
      const memory = memoryIO();
      assert.equal(await runMain(['validate', 'input'], memory.io), 0);
      memory.io.stderr = async () => { throw new Error('Broken diagnostic channel'); };
      assert.equal(await runMain([], memory.io), 2);
      const help = spawnSync(process.execPath, ['--import', 'tsx/esm', entry, '--help'], { cwd: project, encoding: 'utf8' });
      assert.equal(help.error, undefined);
      assert.equal(help.status, 0, help.stderr);
      assert.match(help.stdout, /Usage: starmade-npc/);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });

  it('runs actual stdin/file commands, preserves failed outputs and emits LuaJ-compilable Lua', function () {
    this.timeout(30000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-cli-process-'));
    const nativeScratch = mkdtempSync(join(tmpdir(), 'npcc-cli-luaj-'));
    try {
      const input = JSON.stringify(cliInput());
      const path = join(scratch, 'input.json');
      const output = join(scratch, 'new.lua');
      writeFileSync(path, input);
      const run = (args: string[], source = input) => spawnSync(process.execPath, ['--import', 'tsx/esm', entry, ...args],
        { cwd: project, input: source, encoding: 'utf8', timeout: 10000 });
      const lua = run(['compile', '-']);
      assert.equal(lua.error, undefined);
      assert.equal(lua.status, 0, lua.stderr);
      assert.equal(lua.stdout, compileDialogue(cliInput()).lua + '\n');
      const native = spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar', 'luac', '-p', '-c', 'UTF-8', '-'],
        { input: lua.stdout, encoding: 'utf8', timeout: 10000, cwd: nativeScratch });
      assert.equal(native.error, undefined);
      assert.equal(native.status, 0);
      assert.equal(native.stderr, ''); assert.equal(native.stdout, '');
      const publish = run(['compile', path, '--out', output]);
      assert.equal(publish.status, 0, publish.stderr);
      assert.equal(publish.stdout, '');
      assert.equal(readFileSync(output, 'utf8'), lua.stdout);
      for (const destination of [path, output]) {
        const refused = run(['compile', path, '--out', destination]);
        assert.equal(refused.status, 2);
        assert.match(refused.stderr, /CLI_IO_ERROR/);
      }
      assert.equal(readFileSync(path, 'utf8'), input);
      const invalid = run(['compile', '-', '--out', join(scratch, 'invalid.lua')], 'invalid private source');
      assert.equal(invalid.status, 1);
      assert.match(invalid.stderr, /INVALID_JSON/);
      assert.doesNotMatch(invalid.stderr, /private source/);
      const oversized = run(['validate', '-'], ' '.repeat(2 * 1024 * 1024 + 1));
      assert.equal(oversized.status, 1, oversized.stderr);
      assert.match(oversized.stderr, /INPUT_BYTE_LIMIT/);
      assert.deepEqual(readdirSync(scratch).sort(), ['input.json', 'new.lua']);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
      rmSync(nativeScratch, { recursive: true, force: true });
    }
  });

  it('ships a working offline-installed bin without requiring game libraries or Java sources', function () {
    this.timeout(60000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-cli-package-'));
    try {
      const build = spawnSync('npm', ['run', 'build-lib'], { cwd: project, encoding: 'utf8', timeout: 20000 });
      assert.equal(build.status, 0, build.stdout + build.stderr);
      const packed = spawnSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', scratch],
        { cwd: project, encoding: 'utf8', timeout: 10000 });
      assert.equal(packed.status, 0, packed.stderr);
      const metadata: { filename: string; files: { path: string }[] }[] = JSON.parse(packed.stdout);
      assert.ok(metadata[0].files.some(file => file.path === 'dist/cli/main.js'));
      assert.ok(metadata[0].files.every(file => !/\.(java|jar|class)$/.test(file.path)));
      const consumer = join(scratch, 'consumer');
      const installed = spawnSync('npm', ['install', '--prefix', consumer, '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
        join(scratch, metadata[0].filename)], { cwd: scratch, encoding: 'utf8', timeout: 15000 });
      assert.equal(installed.status, 0, installed.stdout + installed.stderr);
      const binary = join(consumer, 'node_modules/.bin/starmade-npc');
      const cli = spawnSync(binary, ['compile', '-', '--json'],
        { cwd: consumer, input: JSON.stringify(cliInput()), encoding: 'utf8', timeout: 10000 });
      assert.equal(cli.error, undefined);
      assert.equal(cli.status, 0, cli.stderr);
      assert.deepEqual(JSON.parse(cli.stdout), compileDialogue(cliInput()));
      const library = spawnSync(process.execPath, ['--input-type=module', '-e',
        'import { decodeDialogueInput } from "starmade-npccreator"; console.log(decodeDialogueInput(null).diagnostics[0].code);'],
        { cwd: consumer, encoding: 'utf8', timeout: 10000 });
      assert.equal(library.status, 0, library.stderr);
      assert.equal(library.stdout, 'EXPECTED_OBJECT\n');
      const conditionInput = { version: 1, name: 'conditions', root: 'check', nodes: [
        { id: 'check', kind: 'text', text: '', duration: 0, choices: [], condition: { kind: 'constant', value: true },
          reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] },
        { id: 'yes', kind: 'text', text: 'Yes', duration: 0, choices: [] },
        { id: 'no', kind: 'text', text: 'No', duration: 0, choices: [] },
      ] };
      const conditionCli = spawnSync(binary, ['compile', '-', '--json'],
        { cwd: consumer, input: JSON.stringify(conditionInput), encoding: 'utf8', timeout: 10000 });
      assert.equal(conditionCli.error, undefined); assert.equal(conditionCli.status, 0, conditionCli.stderr);
      const compiledCondition = JSON.parse(conditionCli.stdout);
      assert.deepEqual(compiledCondition.diagnostics, []); assert.match(compiledCondition.lua, /if true then return 0 end/);
      assert.ok(compiledCondition.sourceMap.some((span: { property: string }) => span.property === 'condition.body.0'));
      const types = join(consumer, 'consumer.mts');
      writeFileSync(types, `import { decodeDialogueInput, compileDialogue, type DialogueRuntimePorts,
        type DialogueGravityRequestResult, type DialogueCondition, Hooks, DIALOGUE_CONDITIONS,
        dialogueRuntimeRequirements, dialogueEditorContract, type DialogueRuntimeServiceId } from 'starmade-npccreator';
        declare const ports: DialogueRuntimePorts;
        const decoded = decodeDialogueInput(null);
        if (decoded.ir !== null) compileDialogue(decoded.ir);
        const queued: DialogueGravityRequestResult = {code:0,status:'pending'};
        ports.clock.epochMs();
        // @ts-expect-error installed declarations must not turn a request into completion
        const completed: DialogueGravityRequestResult = {code:0,status:'unchanged'};
        const condition: DialogueCondition = {kind:'credits',operator:'>=',amount:100};
        Hooks.condition(condition);
        // @ts-expect-error installed declarations must preserve boolean condition types
        const effect: DialogueCondition = {kind:'hire'};
        // @ts-expect-error installed descriptor signatures must remain readonly
        DIALOGUE_CONDITIONS.credits.signature.amount = 'any';
        if (decoded.ir !== null) {
          const admission = dialogueRuntimeRequirements(decoded.ir);
          if (admission.requirements) {
            const status: 'declared-not-qualified' = admission.requirements.status;
            // @ts-expect-error declarations cannot become a qualified host receipt
            const qualified: 'qualified' = admission.requirements.status;
            // @ts-expect-error manifests are immutable admission snapshots
            admission.requirements.capabilities.push('invented');
          }
        }
        const service: DialogueRuntimeServiceId = 'native-block-observation';
        // @ts-expect-error SQLite is not an available runtime service
        const foreign: DialogueRuntimeServiceId = 'sqlite';
        const editor = dialogueEditorContract('npc_activate_block');
        if (editor) {
          // @ts-expect-error presentation descriptors cannot mutate compiler contracts
          editor.variants[0].stages[0].results = [999];
        }
      `);
      const checked = spawnSync(process.execPath, [join(project, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict',
        '--skipLibCheck', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', types],
        { cwd: consumer, env: { ...process.env, NODE_V8_COVERAGE: '' }, encoding: 'utf8', timeout: 15000 });
      assert.equal(checked.error, undefined);
      assert.equal(checked.status, 0, checked.stdout + checked.stderr);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });

  it('routes decoded CLI actions on native factories and detects a deliberately removed failure edge', async function () {
    this.timeout(30000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-cli-native-'));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/junit-4.10.jar';
    try {
      const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        join(project, 'test/contracts/java/NativeHookFixture.java'), join(project, 'test/runtime/java/WorldResultRoutingFixture.java')],
        { encoding: 'utf8', timeout: 10000 });
      assert.equal(compiled.error, undefined);
      assert.equal(compiled.status, 0, compiled.stderr);
      for (const active of [false, true]) {
        const base = cliInput();
        const data = { ...base, nodes: [{ ...base.nodes[0], action: { kind: 'gravity', active } }, base.nodes[1]] };
        const memory = memoryIO(JSON.stringify(data));
        assert.equal(await runMain(['compile', '-'], memory.io), 0);
        const lua = memory.out[0];
        // Effect method is STUBBED; LuaJ, native factory, result transitions and
        // missing-edge failure are real. No game source implementation is copied.
        const source = lua.replace(`return dialogObject:giveGravity(${active});`,
          `return ({giveGravity=function(self, enabled) assert(enabled == ${active}); probe_calls = probe_calls + 1; return probe_result end}):giveGravity(${active});`);
        assert.notEqual(source, lua);
        const mutant = source.replace(/^.*:addReaction\(hook_instance_1, -1,.*\n/m, '');
        assert.notEqual(mutant, source);
        const path = join(scratch, 'generated.lua');
        for (const broken of [false, true]) {
          writeFileSync(path, broken ? mutant : source);
          const result = spawnSync('java', ['-cp', scratch + ':' + installed, 'WorldResultRoutingFixture', path, 'giveGravity'],
            { cwd: scratch, encoding: 'utf8', timeout: 10000 });
          assert.equal(result.error, undefined);
          assert.equal(result.status, broken ? 1 : 0, result.stderr);
          if (broken) assert.match(result.stderr, /FSMException:[\s\S]*DIALOG_HOOK[\s\S]*not found/);
          else assert.match(result.stdout, /WORLD_RESULT_ROUTING_FIXTURE_COMPLETE/);
        }
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
