import assert from 'node:assert/strict';
import { runDialogueCli } from '../src/cli/DialogueCommand.js';
import { runProjectCli } from '../src/cli/ProjectCommand.js';
import { projectFromDialogue, serializeNpcProject } from '../src/project/NpcProject.js';
import { readUtf8Source } from '../src/cli/NodeIO.js';
import { PROJECT_LIMITS } from '../src/project/ProjectSchema.js';
import type { NpcProject } from '../src/project/ProjectTypes.js';
import { campaignProjectFixture } from './campaign-fixtures.js';

const fixture = () => { let id = 0; return projectFromDialogue({ version: 1, name: 'Test', root: 'root', nodes: [
  { id: 'root', kind: 'text', text: 'Welcome', duration: 0, choices: [] },
] }, { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'id-' + ++id); };
const ioFor = (source: string) => {
  const output: string[] = [], errors: string[] = [], writes: { path: string; data: string }[] = [], reads: { path: string; budget?: number }[] = [];
  return { output, errors, writes, reads, io: {
    readSource: async (path: string, budget?: number) => { reads.push({ path, budget }); return source; },
    stdout: async (text: string) => { output.push(text); }, stderr: async (text: string) => { errors.push(text); },
    writeArtifact: async (path: string, data: string) => { writes.push({ path, data }); },
  } };
};

describe('Versioned project CLI', () => {
  it('packs the complete dependency closure through the public dispatcher and publishes no partial artifact', async () => {
    const project = campaignProjectFixture();
    for (const text of project.semantics.texts) text.values.fr = 'Bonjour';
    const memory = ioFor(serializeNpcProject(project));
    assert.equal(await runDialogueCli(['project-pack', 'input', '--dialogue', 'dialogue-recruiter'], memory.io), 0);
    assert.equal(JSON.parse(memory.output[0]).scripts.length, 3);
    assert.equal(await runProjectCli(['project-pack', 'input', '--dialogue', 'dialogue-recruiter', '--locale', 'fr', '--out', 'new.npc-native.json'], memory.io), 0);
    const pack = JSON.parse(memory.writes[0].data);
    assert.equal(pack.format, 'npc-native-package'); assert.equal(pack.locale, 'fr');
    assert.ok(pack.scripts.every((script: { lua: string }) => script.lua.includes('Bonjour')));
    project.semantics.dialogues[2].rootNodeRef = null;
    const broken = ioFor(serializeNpcProject(project));
    assert.equal(await runProjectCli(['project-pack', 'input', '--dialogue', 'dialogue-recruiter', '--out', 'never-written'], broken.io), 1);
    assert.equal(broken.writes.length, 0); assert.equal(broken.output.length, 0);
    assert.match(broken.errors[0], /PROJECT_ROOT_REQUIRED/);
    const existing = ioFor(serializeNpcProject(fixture()));
    existing.io.writeArtifact = async () => { throw new Error('Existing package must be retained'); };
    assert.equal(await runProjectCli(['project-pack', 'input', '--dialogue', fixture().semantics.dialogues[0].id, '--out', 'existing'], existing.io), 2);
    assert.match(existing.errors[0], /Existing package must be retained/);
    for (const args of [['project-pack', 'input'], ['project-pack', 'input', '--dialogue', 'x', '--json']]) {
      const denied = ioFor('not read');
      assert.equal(await runProjectCli(args, denied.io), 2); assert.equal(denied.reads.length, 0);
    }
  });
  it('validates data-only business projects and compiles an explicitly selected dialogue through the public dispatcher', async () => {
    const project = fixture(), source = serializeNpcProject(project), memory = ioFor(source), dialogue = project.semantics.dialogues[0].id;
    assert.equal(await runDialogueCli(['project-validate', '-'], memory.io), 0);
    assert.deepEqual(memory.output, ['{"diagnostics":[]}\n']); assert.deepEqual(memory.reads, [{ path: '-', budget: PROJECT_LIMITS.bytes }]);
    assert.equal(await runDialogueCli(['project-compile', 'input', '--dialogue', dialogue], memory.io), 0);
    assert.match(memory.output[1], /dialogObject:format\("Welcome"\)/); assert.match(memory.output[1], /factory:setRootEntry/);
    assert.equal(await runProjectCli(['project-compile', 'input', '--dialogue', dialogue, '--locale', 'en', '--json', '--out', 'new.json'], memory.io), 0);
    assert.equal(memory.writes.length, 1); assert.equal(memory.writes[0].path, 'new.json');
    assert.deepEqual(JSON.parse(memory.writes[0].data).diagnostics, []); assert.equal(memory.errors.length, 0);
  });

  it('refuses ambiguous flags and missing selection before reading or writing', async () => {
    for (const args of [['project-unknown', 'input'], ['project-validate'], ['project-validate', '--help'], ['project-compile', 'input'],
      ['project-validate', 'input', '--json'], ['project-compile', 'input', '--dialogue'], ['project-compile', 'input', '--dialogue', '--out'],
      ['project-compile', 'input', '--dialogue', 'x', '--out', '-'], ['project-compile', 'input', '--dialogue', 'x', '--json', '--json'],
      ['project-compile', 'input', '--dialogue', 'x', '--dialogue', 'y'], ['project-compile', 'input', '--dialogue', 'x', '--locale', 'en', '--locale', 'fr'],
      ['project-compile', 'input', '--dialogue', 'x', '--out', 'a', '--out', 'b'], ['project-compile', 'input', '--dialogue', 'x', '--other', 'value']]) {
      const memory = ioFor('not read'); assert.equal(await runProjectCli(args, memory.io), 2, args.join(' '));
      assert.equal(memory.reads.length, 0); assert.equal(memory.writes.length, 0); assert.match(memory.errors[0], /project-compile/);
    }
  });

  it('rejects structural, semantic, missing-target and unsupported version inputs without publishing artifacts', async () => {
    const project = fixture(), dialogue = project.semantics.dialogues[0].id;
    const broken: NpcProject = { ...project, semantics: { ...project.semantics, dialogues: project.semantics.dialogues.map(item => ({ ...item, rootNodeRef: 'missing' })) } };
    for (const source of ['{', JSON.stringify({ format: 'npc-project', schemaVersion: 2, privateSource: 'not echoed' }), serializeNpcProject(broken)]) {
      const memory = ioFor(source); assert.equal(await runProjectCli(['project-compile', 'input', '--dialogue', dialogue, '--out', 'new.lua'], memory.io), 1);
      assert.equal(memory.writes.length, 0); assert.equal(memory.output.length, 0); assert.doesNotMatch(memory.errors.join(''), /not echoed/);
    }
    const missing = ioFor(serializeNpcProject(project));
    assert.equal(await runProjectCli(['project-compile', 'input', '--dialogue', 'missing'], missing.io), 1); assert.match(missing.errors[0], /PROJECT_DIALOGUE_NOT_FOUND/);
    const noRoot: NpcProject = { ...project, semantics: { ...project.semantics, dialogues: project.semantics.dialogues.map(item => ({ ...item, rootNodeRef: null })) } };
    const draft = ioFor(serializeNpcProject(noRoot));
    assert.equal(await runProjectCli(['project-validate', 'input'], draft.io), 1); assert.match(draft.errors[0], /PROJECT_ROOT_REQUIRED/);
    const noLocale = ioFor(serializeNpcProject(project));
    assert.equal(await runProjectCli(['project-compile', 'input', '--dialogue', dialogue, '--locale', 'missing'], noLocale.io), 1);
    assert.match(noLocale.errors[0], /PROJECT_MISSING_TRANSLATION/);
  });

  it('propagates I/O failures and bounds UTF-8 reads without changing the old IR budget', async () => {
    const memory = ioFor(serializeNpcProject(fixture())); memory.io.readSource = async () => { throw new Error('Read denied'); };
    assert.equal(await runProjectCli(['project-validate', 'input'], memory.io), 2); assert.match(memory.errors[0], /PROJECT_CLI_IO_ERROR/);
    const other = ioFor(serializeNpcProject(fixture())); other.io.writeArtifact = async () => { throw new Error('Existing output'); };
    const dialogue = fixture().semantics.dialogues[0].id;
    assert.equal(await runProjectCli(['project-compile', 'input', '--dialogue', dialogue, '--out', 'existing.lua'], other.io), 2);
    assert.match(other.errors[0], /Existing output/);
    const untyped = ioFor(serializeNpcProject(fixture())); untyped.io.readSource = async () => { throw 'Host denied'; };
    assert.equal(await runProjectCli(['project-validate', 'input'], untyped.io), 2);
    assert.deepEqual(JSON.parse(untyped.errors[0]), { error: { code: 'PROJECT_CLI_IO_ERROR', message: 'Project operation failed' } });
    assert.equal(untyped.output.length, 0); assert.equal(untyped.writes.length, 0);
    async function* source(bytes: number) { yield 'a'.repeat(bytes); }
    assert.equal((await readUtf8Source('-', source(2 * 1024 * 1024 + 1), PROJECT_LIMITS.bytes)).length, 2 * 1024 * 1024 + 1);
    await assert.rejects(readUtf8Source('-', source(2 * 1024 * 1024 + 1)), /INPUT_BYTE_LIMIT/);
    for (const budget of [0, -1, NaN, 1.5, PROJECT_LIMITS.bytes + 1]) await assert.rejects(readUtf8Source('-', source(1), budget), /INVALID_INPUT_BUDGET/);
  });
});
