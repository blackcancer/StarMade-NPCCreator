/** Offline export assertions; compiled packages are not native deployment receipts. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { compileProjectPackage } from '../src/project/ProjectPackage.js';
import { compileProjectDialogue, projectDialogueIR, projectFromDialogue, serializeNpcProject } from '../src/project/NpcProject.js';
import { compileDialogue } from '../src/core/DialogueIR.js';
import { campaignProjectFixture } from './campaign-fixtures.js';

describe('Dependency-aware native project exports', () => {
  it('runs the actual package CLI, preserves existing files, and compiles every script with installed LuaJ', function () {
    this.timeout(30000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-package-native-'));
    try {
      const root = fileURLToPath(new URL('..', import.meta.url)), entry = join(root, 'src/cli/main.ts');
      const project = campaignProjectFixture(), source = serializeNpcProject(project);
      const run = (args: string[], input = source) => spawnSync(process.execPath, ['--import', 'tsx/esm', entry, ...args],
        { cwd: root, input, encoding: 'utf8', timeout: 10000 });
      const result = run(['project-pack', '-', '--dialogue', 'dialogue-recruiter']);
      assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), compileProjectPackage(project, 'dialogue-recruiter').package);
      for (const script of JSON.parse(result.stdout).scripts) {
        const parsed = spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar', 'luac', '-p', '-c', 'UTF-8', '-'],
          { cwd: scratch, input: script.lua, encoding: 'utf8', timeout: 10000 });
        assert.equal(parsed.error, undefined); assert.equal(parsed.status, 0, parsed.stderr);
        assert.equal(parsed.stdout, ''); assert.equal(parsed.stderr, '');
      }
      const output = join(scratch, 'existing.json'); writeFileSync(output, 'KEEP_EXACT');
      const denied = run(['project-pack', '-', '--dialogue', 'dialogue-recruiter', '--out', output]);
      assert.equal(denied.status, 2); assert.match(denied.stderr, /PROJECT_CLI_IO_ERROR/); assert.match(denied.stderr, /EEXIST/);
      assert.equal(readFileSync(output, 'utf8'), 'KEEP_EXACT'); assert.equal(denied.stdout, '');
      project.semantics.dialogues[2].rootNodeRef = null;
      const broken = run(['project-pack', '-', '--dialogue', 'dialogue-recruiter'], serializeNpcProject(project));
      assert.equal(broken.status, 1); assert.equal(broken.stdout, ''); assert.match(broken.stderr, /PROJECT_ROOT_REQUIRED/);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
  it('flags individual Lua exports with a data-only transitive manifest without shifting source maps', () => {
    const project = campaignProjectFixture(), result = compileProjectDialogue(project, 'dialogue-recruiter');
    const plain = compileDialogue(projectDialogueIR(project, 'dialogue-recruiter').ir!);
    assert.deepEqual(result.sourceMap, plain.sourceMap); assert.deepEqual(result.declarationSourceMap, plain.declarationSourceMap);
    assert.equal(result.dependencyInspection, 'declared-only');
    assert.deepEqual(result.dependencies!.npcRefs, ['commander', 'recruiter', 'trader']);
    const suffix = result.lua!.slice(plain.lua!.length);
    assert.ok(suffix.startsWith('\n-- NPCC_PROJECT_DEPENDENCIES_V1 '));
    assert.deepEqual(JSON.parse(suffix.slice(suffix.indexOf('{'))), result.dependencies);
    assert.equal(suffix.trim().split('\n').length, 1, 'manifest bytes never escape their Lua line comment');
  });

  it('exports every dialogue in the closure, deterministically and without backup/private source bytes', () => {
    const project = campaignProjectFixture();
    project.preservation.originals.push({ id: 'private-original', kind: 'lua', source: 'PRIVATE_BYTES_NOT_FOR_PACKAGE' });
    project.presentation.layout = { secret: 'PRIVATE_LAYOUT' };
    project.semantics.resources.push({ id: 'unrelated', path: 'private.java', bytes: 1, sha256: '0'.repeat(64), private: true });
    const before = serializeNpcProject(project), result = compileProjectPackage(project, 'dialogue-recruiter');
    assert.deepEqual(result.diagnostics, []); assert.ok(result.package);
    const pack = result.package;
    assert.equal(pack.format, 'npc-native-package'); assert.equal(pack.version, 1);
    assert.equal(pack.dependencyInspection, 'declared-only'); assert.equal(pack.resourcePolicy, 'external-not-included');
    assert.equal(pack.selectedDialogueRef, 'dialogue-recruiter'); assert.equal(pack.locale, 'en');
    assert.deepEqual(pack.targets, project.semantics.targets); assert.equal(pack.projectRef, project.project.id);
    assert.deepEqual(pack.dependencies, result.dependencies);
    assert.deepEqual(pack.scripts.map(script => script.dialogueRef), ['dialogue-commander', 'dialogue-recruiter', 'dialogue-trader']);
    assert.equal(new Set(pack.scripts.map(script => script.path)).size, 3);
    for (const script of pack.scripts) {
      assert.match(script.path, /^scripts\/d[a-z2-7]+\.lua$/);
      assert.equal(script.npcRef, project.semantics.dialogues.find(d => d.id === script.dialogueRef)!.npcRef);
      const compiled = compileProjectDialogue(project, script.dialogueRef);
      assert.equal(script.lua, compiled.lua); assert.deepEqual(script.sourceMap, compiled.sourceMap);
      assert.deepEqual(script.declarationSourceMap, compiled.declarationSourceMap);
    }
    assert.doesNotMatch(JSON.stringify(pack), /PRIVATE_BYTES|PRIVATE_LAYOUT|private\.java/);
    assert.equal(serializeNpcProject(project), before);
    project.semantics.npcs.reverse(); project.semantics.dialogues.reverse(); project.semantics.nodes.reverse(); project.semantics.texts.reverse();
    assert.deepEqual(compileProjectPackage(project, 'dialogue-recruiter').package, pack);
    project.semantics.targets.engine = 'changed';
    assert.equal(pack.targets.engine, 'fixture', 'the exported snapshot never aliases the caller');
  });

  it('keeps case-distinct business IDs distinct on case-insensitive filesystems and pads base32 correctly', () => {
    const paths: string[] = [];
    const vectors = [['A', 'ie'], ['AA', 'ifaq'], ['AAG', 'ifauo'], ['AAa', 'ifawc'],
      ['AAAA', 'ifaucqi'], ['AAAAA', 'ifaucqkb']];
    for (const [dialogueId, encoding] of vectors) {
      let id = 0;
      const project = projectFromDialogue({ version: 1, name: 'Plain', root: 'root', nodes: [{ id: 'root', kind: 'text', text: 'Plain', duration: 0, choices: [] }] },
        { engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'entity-' + ++id,
        { projectId: 'project', npcId: 'npc', dialogueId, namespaceId: null, ids: {}, choiceKeys: {} });
      const path = compileProjectPackage(project, dialogueId).package!.scripts[0].path;
      assert.equal(path, 'scripts/d' + encoding + '.lua'); paths.push(path.toLowerCase());
    }
    assert.equal(new Set(paths).size, vectors.length);
  });

  it('uses one explicit locale across all required scripts and refuses partial packages', () => {
    const project = campaignProjectFixture();
    for (const text of project.semantics.texts) text.values.fr = 'Bonjour';
    assert.ok(compileProjectPackage(project, 'dialogue-trader', 'fr').package!.scripts.every(script => script.lua.includes('Bonjour')));
    project.semantics.dialogueLocale = 'fr';
    assert.equal(compileProjectPackage(project, 'dialogue-trader').package!.locale, 'fr');
    delete project.semantics.texts[2].values.fr;
    const result = compileProjectPackage(project, 'dialogue-trader');
    assert.equal(result.package, null); assert.ok(result.diagnostics.some(d => d.code === 'PROJECT_MISSING_TRANSLATION'));
    assert.ok(result.dependencies!.requiresOtherNpcs);
    project.semantics.dialogues[2].rootNodeRef = null;
    assert.ok(compileProjectPackage(project, 'dialogue-recruiter', 'en').diagnostics.some(d => d.code === 'PROJECT_ROOT_REQUIRED'));
  });

  it('blocks downstream modules and extension events even when the selected Lua alone compiles', () => {
    const project = campaignProjectFixture();
    project.semantics.resources.push({ id: 'required-art', path: 'assets/art', bytes: 0, sha256: '0'.repeat(64), private: true });
    project.semantics.modules.push({ id: 'service', name: 'Service', version: '1', profile: 'future-service/v1\n--not-code', definition: { resourceRef: 'required-art' } });
    project.semantics.moduleInstances.push({ id: 'service-at-trader', name: 'Service', moduleRef: 'service', version: '1', npcRef: 'trader', namespaceRef: 'ns-trader', parameters: {} });
    const individual = compileProjectDialogue(project, 'dialogue-recruiter');
    assert.ok(individual.lua);
    const line = individual.lua.split('\n').find(line => line.startsWith('-- NPCC_PROJECT_DEPENDENCIES_V1 '))!;
    assert.equal(JSON.parse(line.slice(line.indexOf('{'))).modules[0].profile, 'future-service/v1\n--not-code');
    const moduleResult = compileProjectPackage(project, 'dialogue-recruiter');
    assert.equal(moduleResult.package, null);
    assert.ok(moduleResult.diagnostics.some(d => d.code === 'PROJECT_MODULE_IMPLEMENTATION_UNAVAILABLE'));
    assert.deepEqual(moduleResult.dependencies!.resourceRefs, ['required-art']);
    project.semantics.moduleInstances = [];
    project.semantics.quests[0].definition.objectives.push({ id: 'external', name: 'External', kind: 'extension-event', stageRef: 'claim', event: 'arrived', target: 'target\n--not-code' });
    project.semantics.quests[0].definition.transitions[2].objectiveRefs = ['external'];
    const eventResult = compileProjectPackage(project, 'dialogue-recruiter');
    assert.equal(eventResult.package, null); assert.ok(eventResult.diagnostics.some(d => d.code === 'PROJECT_EXTENSION_EVENT_UNAVAILABLE'));
    assert.equal(compileProjectDialogue(project, 'dialogue-recruiter').lua, null, 'native compiler independently refuses an unimplemented event bridge');
  });

  it('keeps missing selections and invalid drafts closed, and encodes long portable business IDs injectively', () => {
    const project = campaignProjectFixture();
    const missing = compileProjectPackage(project, 'missing');
    assert.equal(missing.package, null); assert.equal(missing.dependencies, null);
    assert.equal(missing.diagnostics[0].code, 'PROJECT_DIALOGUE_NOT_FOUND');
    assert.equal(compileProjectDialogue(project, 'missing').dependencies, null);
    project.semantics.nodes[0].textRef = 'missing';
    const invalid = compileProjectPackage(project, 'dialogue-recruiter');
    assert.equal(invalid.package, null); assert.equal(invalid.dependencies, null);
    assert.ok(invalid.diagnostics.some(d => d.code === 'PROJECT_INVALID_REFERENCE'));
    assert.throws(() => compileProjectPackage({} as never, 'missing'), /PROJECT_INVALID_SHAPE/);
    let id = 0;
    const plain = projectFromDialogue({ version: 1, name: 'Plain', root: 'root', nodes: [{ id: 'root', kind: 'text', text: 'Plain', duration: 0, choices: [] }] },
      { engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'A:._-' + 'x'.repeat(116) + ++id);
    const result = compileProjectPackage(plain, plain.semantics.dialogues[0].id);
    assert.equal(result.package!.scripts.length, 1); assert.equal(result.package!.dependencies.requiresOtherNpcs, false);
    assert.ok(result.package!.scripts[0].path.length < 255);
    assert.doesNotMatch(result.package!.scripts[0].lua, /NPCC_PROJECT_DEPENDENCIES/);
  });
});
