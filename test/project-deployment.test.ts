/** @fileoverview Verify offline deployment reports against actual export bytes. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { deploymentPlan, deploymentSnapshot } from '../src/cli/DeploymentPlan.js';
import { compileProjectPackage } from '../src/project/ProjectPackage.js';
import { runDialogueCli } from '../src/cli/DialogueCommand.js';
import { serializeNpcProject, projectFromDialogue } from '../src/project/NpcProject.js';
import { createServiceModule } from '../src/project/ServiceModule.js';
import { campaignProjectFixture } from './campaign-fixtures.js';

const selection = ['--dialogue', 'dialogue-recruiter'];
const checksum = (data: string) => createHash('sha256').update(data).digest('hex');
const original = () => serializeNpcProject(campaignProjectFixture());
async function run(args: string[], current = original(), previous = original()) {
  const reads: string[] = [], errors: string[] = [], output: string[] = [], files: [string, string][] = [];
  const status = await runDialogueCli(args, {
    async readSource(path) { reads.push(path); return path === 'old' ? previous : current; },
    async writeArtifact(path, bytes) { files.push([path, bytes]); },
    async stdout(data) { output.push(data); }, async stderr(data) { errors.push(data); },
  });
  return { status, reads, errors, output, files };
}
const plan = ['project-plan', '-', ...selection];
const compare = [...plan, '--previous', 'old'];

describe('Offline deployment and migration review', () => {
  it('hashes the exact multi-NPC closure, UTF-8 Lua and maps without copying source or authoring data', async () => {
    const current = campaignProjectFixture();
    current.presentation.layout = { note: 'PRIVATE_LAYOUT' };
    current.preservation.originals.push({ id: 'secret', kind: 'lua', source: 'PRIVATE_ORIGINAL' });
    for (const text of current.semantics.texts) text.values.fr = 'À bientôt 🛰';
    const source = serializeNpcProject(current), flags = ['--locale', 'fr', '--batch-sql-reads'];
    const pack = (await run(['project-pack', '-', ...selection, ...flags], source)).output[0];
    const result = await run([...plan, ...flags], source);
    assert.equal(result.status, 0); assert.deepEqual(result.reads, ['-']);
    const report = JSON.parse(result.output[0]);
    assert.equal(report.format, 'npc-deployment-plan'); assert.equal(report.version, 1);
    assert.equal(report.previous, null); assert.equal(report.current.packageSha256, checksum(pack));
    assert.equal(report.current.packageBytes, Buffer.byteLength(pack));
    assert.equal(report.current.locale, 'fr'); assert.equal(report.current.sqlReads, 'batch/v1');
    assert.deepEqual(report.current.targets, current.semantics.targets);
    assert.equal(report.current.projectSchema, 1);
    assert.equal(report.current.scripts.length, 3);
    for (const [index, script] of JSON.parse(pack).scripts.entries()) {
      const row = report.current.scripts[index];
      assert.equal(row.path, script.path); assert.equal(row.npcRef, script.npcRef);
      assert.equal(row.luaSha256, checksum(script.lua)); assert.equal(row.bytes, Buffer.byteLength(script.lua));
      assert.equal(row.sourceMapSha256, checksum(JSON.stringify([script.sourceMap, script.declarationSourceMap])));
      assert.equal(row.storage.projectId, 'campaign'); assert.equal(row.storage.moduleId, script.npcRef);
    }
    assert.deepEqual(report.changes.added, report.current.scripts.map((s: any) => s.dialogueRef));
    assert.deepEqual(report.requirements, ['CHECK_EXISTING_WORLD']);
    assert.doesNotMatch(result.output[0], /PRIVATE_|À bientôt|__npc_|CREATE TABLE|sourceMap":/);
    const baseline = JSON.parse((await run([...compare, ...flags], source, source)).output[0]);
    assert.deepEqual(baseline.current, baseline.previous);
    assert.deepEqual(baseline.current, report.current);
    const single = await run(['project-compile', '-', ...selection, ...flags], source);
    assert.equal(single.output[0], JSON.parse(pack).scripts[1].lua + '\n');
    const saved = await run([...plan, ...flags, '--out', 'new'], source);
    assert.deepEqual(saved.files, [['new', result.output[0]]]); assert.deepEqual(saved.output, []);
  });

  it('distinguishes unchanged, presentation-only, script and declared state changes', async () => {
    const next = campaignProjectFixture();
    next.presentation.layout = { selected: 'other' }; next.semantics.dialogues.reverse();
    const same = JSON.parse((await run(compare, serializeNpcProject(next))).output[0]);
    assert.deepEqual(same.current, same.previous);
    assert.deepEqual(same.requirements, []);
    assert.deepEqual(same.changes.unchanged, ['dialogue-commander', 'dialogue-recruiter', 'dialogue-trader']);
    next.semantics.texts[0].values.en = 'Fresh greeting';
    const edit = JSON.parse((await run(compare, serializeNpcProject(next))).output[0]);
    assert.deepEqual(edit.changes.changed, ['dialogue-recruiter']);
    assert.deepEqual(edit.requirements, ['REVIEW_SCRIPT_EFFECTS']);
    next.semantics.targets.engine = 'new-build'; next.semantics.targets.runtimeAbi = 'different';
    next.semantics.targets.sqlSchema = 2; next.semantics.namespaces[1].moduleId = 'new_recruiter';
    next.semantics.quests[0].storageKey = 'other';
    next.semantics.modules.push(createServiceModule({ id: 'toll', name: 'Toll', version: '1.0.0', service: 'toll',
      keyScope: 'none', bindings: { price: 5, x: 1, y: 1, z: 1, active: true } }));
    next.semantics.moduleInstances.push({ id: 'instance', name: 'Toll', npcRef: 'trader', version: '1.0.0',
      namespaceRef: 'ns-trader', moduleRef: 'toll', parameters: {} });
    const updated = JSON.parse((await run(compare, serializeNpcProject(next))).output[0]);
    assert.deepEqual(updated.requirements, ['REQUALIFY_ENGINE', 'REQUALIFY_RUNTIME', 'REVIEW_SQL_SCHEMA',
      'REVIEW_PERSISTENCE', 'REVIEW_CAMPAIGNS', 'REVIEW_SERVICES', 'REVIEW_SCRIPT_EFFECTS']);
    assert.equal(updated.current.scripts[1].storage.moduleId, 'new_recruiter');
    assert.notEqual(updated.previous.campaigns[0].sha256, updated.current.campaigns[0].sha256);
    assert.deepEqual(updated.current.services.map((i: any) => i.instanceRef), ['instance']);
  });

  it('retains removed and added scripts for a rollback review, including a stateless dialogue', async () => {
    let n = 0;
    const project = projectFromDialogue({ version: 1, name: 'Plain', root: 'root', nodes: [
      { id: 'root', kind: 'text', text: 'Plain', duration: 0, choices: [] },
    ] }, campaignProjectFixture().semantics.targets, () => 'item-' + ++n,
    { projectId: 'project', npcId: 'recruiter', dialogueId: 'dialogue-recruiter', namespaceId: null, ids: {}, choiceKeys: {} });
    const source = serializeNpcProject(project);
    const reduced = JSON.parse((await run(compare, source)).output[0]);
    assert.equal(reduced.current.scripts[0].storage, null);
    assert.deepEqual(reduced.changes.removed, ['dialogue-commander', 'dialogue-trader']);
    assert.deepEqual(reduced.requirements, ['REVIEW_PERSISTENCE', 'REVIEW_CAMPAIGNS', 'REVIEW_SCRIPT_EFFECTS']);
    const expanded = JSON.parse((await run(compare, original(), source)).output[0]);
    assert.deepEqual(expanded.changes.added, reduced.changes.removed);
    assert.deepEqual(expanded.requirements, reduced.requirements);
  });

  it('requires review when an external resource changes without changing scripts or disclosing its path', async () => {
    const project = campaignProjectFixture();
    const pack = compileProjectPackage(project, 'dialogue-recruiter').package!;
    const dependencies = { ...pack.dependencies, resourceRefs: ['asset'] };
    const resource = { id: 'asset', path: 'assets/private.xml', bytes: 42, sha256: 'a'.repeat(64), private: true };
    project.semantics.resources = [resource];
    const previous = await deploymentSnapshot(project, { ...pack, dependencies }, false);
    resource.sha256 = 'b'.repeat(64);
    const current = await deploymentSnapshot(project, { ...pack, dependencies }, false);
    const report = deploymentPlan(current, previous);
    assert.deepEqual(report.current.externalResources, [{ resourceRef: 'asset', bytes: 42, sha256: resource.sha256, private: true }]);
    assert.deepEqual(report.requirements, ['REVIEW_EXTERNAL_RESOURCES']);
    assert.deepEqual(report.changes.changed, []);
    assert.doesNotMatch(JSON.stringify(report), /private.xml/);
  });

  it('refuses ambiguous previous inputs before I/O, and invalid or unrelated baselines before publication', async () => {
    for (const args of [[...compare, '--previous', 'old'], [...plan, '--previous', '-'], [...plan, '--previous'],
      ['project-pack', '-', ...selection, '--previous', 'old'], ['project-compile', '-', ...selection, '--previous', 'old']]) {
      const error = await run(args);
      assert.equal(error.status, 2); assert.deepEqual(error.reads, []);
    }
    const foreign = campaignProjectFixture(); foreign.project.id = 'different';
    const invalid = campaignProjectFixture(); invalid.semantics.dialogues[2].rootNodeRef = null;
    for (const [current, previous, code] of [[original(), '{', 'PROJECT_INVALID_JSON'],
      [original(), serializeNpcProject(foreign), 'PROJECT_DEPLOYMENT_ID_MISMATCH'],
      [original(), serializeNpcProject(invalid), 'PROJECT_ROOT_REQUIRED'],
      [serializeNpcProject(invalid), original(), 'PROJECT_ROOT_REQUIRED']]) {
      const result = await run([...compare, '--out', 'never'], current, previous);
      assert.equal(result.status, 1); assert.ok(result.errors[0].includes(code));
      assert.deepEqual(result.files, []); assert.deepEqual(result.output, []);
    }
  });
});

describe('Declared storage identities in deployment reports', () => {
  it('detects changed legacy objective and action keys even with identical SQL declarations', async () => {
    let n = 0;
    const project = projectFromDialogue({ version: 1, name: 'Key review', root: 'root',
      persistence: { profile: 'hsqldb-world/v1', scope: { projectId: 'world', moduleId: 'main' },
        features: ['quests', 'quest-effects'], tables: [] },
      nodes: [{ id: 'root', kind: 'text', text: 'Start', duration: 0, choices: [],
        action: { kind: 'quest-start', questId: 'delivery', step: 1 }, reactions: [{ code: 0, target: 'end' }] },
      { id: 'end', kind: 'text', text: 'Finish', duration: 0, choices: [], objectiveQuestId: 'other' }] },
    campaignProjectFixture().semantics.targets, () => 'item-' + ++n);
    const old = serializeNpcProject(project);
    const args = ['project-plan', '-', '--dialogue', project.semantics.dialogues[0].id, '--previous', 'old'];
    for (const index of [0, 1]) {
      const updated = JSON.parse(old);
      updated.semantics.quests[index].storageKey = 'moved';
      const report = JSON.parse((await run(args, serializeNpcProject(updated), old)).output[0]);
      assert.deepEqual(report.requirements, ['REVIEW_PERSISTENCE', 'REVIEW_SCRIPT_EFFECTS']);
      assert.equal(report.previous.scripts[0].storage.declarationSha256, report.current.scripts[0].storage.declarationSha256);
      assert.notEqual(report.previous.scripts[0].storage.contractsSha256, report.current.scripts[0].storage.contractsSha256);
    }
    const translated = JSON.parse(old);
    translated.semantics.texts[0].values.en = 'Changed words';
    const report = JSON.parse((await run(args, serializeNpcProject(translated), old)).output[0]);
    assert.deepEqual(report.requirements, ['REVIEW_SCRIPT_EFFECTS']);
  });

  it('compares live display reads independently of their localized templates', async () => {
    let n = 0;
    const project = projectFromDialogue({ version: 1, name: 'Display', root: 'read',
      persistence: { profile: 'hsqldb-world/v1', scope: { projectId: 'world', moduleId: 'main' }, features: ['memory'], tables: [] },
      nodes: [{ id: 'read', kind: 'text', text: 'Reading value...', duration: 0, choices: [],
        display: { read: { kind: 'memory-number', key: 'visits', defaultValue: 0 },
          transform: 'identity', target: 'message', text: 'Visits %s', duration: 0 }, reactions: [{ code: 0, target: 'message' }] },
      { id: 'message', kind: 'text', text: 'Visits %s', duration: 0, choices: [{ label: 'Continue', target: 'end' }] },
      { id: 'end', kind: 'text', text: 'Done', duration: 0, choices: [] }] },
    campaignProjectFixture().semantics.targets, () => 'item-' + ++n);
    const old = serializeNpcProject(project), updated = JSON.parse(old);
    const args = ['project-plan', '-', '--dialogue', project.semantics.dialogues[0].id, '--previous', 'old'];
    updated.semantics.texts.find((row: any) => row.values.en === 'Visits %s').values.en = 'Count %s';
    const words = await run(args, serializeNpcProject(updated), old);
    assert.deepEqual(JSON.parse(words.output[0]).requirements, ['REVIEW_SCRIPT_EFFECTS']);
    updated.semantics.nodes[0].entry.display.read.key = 'other';
    const changed = await run(args, serializeNpcProject(updated), old);
    assert.deepEqual(JSON.parse(changed.output[0]).requirements, ['REVIEW_PERSISTENCE', 'REVIEW_SCRIPT_EFFECTS']);
  });

  it('flags changed reward payloads, operation IDs, scoped reads and persistent writes', async () => {
    let n = 0;
    for (const [effect, patch, codes] of [
      [{ kind: 'quest-reward', questId: 'delivery', operationId: 'bonus1', credits: 100, typeId: 0, count: 0,
        reputationNpcId: '', reputationDelta: 0, flagName: '', flagValue: false }, { operationId: 'bonus2' }, [0, 1]],
      [{ kind: 'daily-reward', actionId: 'daily', credits: 5, durationMs: 1001 }, { credits: 6 }, [0, 1]],
      [{ kind: 'memory-set', key: 'seen', value: false }, { key: 'visited' }, [0]],
      [{ kind: 'persistent', read: { kind: 'flag', flagName: 'known' }, operator: '==', value: true },
        { read: { kind: 'flag', flagName: 'met' } }, [0, -1]],
    ] as const) {
      const field = effect.kind === 'persistent' ? 'condition' : 'action';
      const project = projectFromDialogue({ version: 1, name: 'Contracts', root: 'root',
        persistence: { profile: 'hsqldb-world/v1', scope: { projectId: 'world', moduleId: 'main' },
          features: ['memory', 'quests', 'quest-effects', 'daily-reward'], tables: [] },
        nodes: [{ id: 'root', kind: 'text', text: 'Start', duration: 0, choices: [], [field]: effect,
          reactions: codes.map(code => ({ code, target: 'end' })) },
        { id: 'end', kind: 'text', text: 'Finish', duration: 0, choices: [] }] },
      campaignProjectFixture().semantics.targets, () => 'item-' + ++n);
      const old = serializeNpcProject(project), updated = JSON.parse(old);
      Object.assign(updated.semantics.nodes[0].entry[field], patch);
      const args = ['project-plan', '-', '--dialogue', project.semantics.dialogues[0].id, '--previous', 'old'];
      if (effect.kind === 'quest-reward') {
        for (const change of ['amount', 'storage']) {
          const variant = JSON.parse(old);
          if (change === 'amount') variant.semantics.nodes[0].entry.action.credits++;
          else variant.semantics.quests[0].storageKey = 'deliveryNext';
          const review = await run(args, serializeNpcProject(variant), old);
          assert.deepEqual(JSON.parse(review.output[0]).requirements, ['REVIEW_PERSISTENCE', 'REVIEW_SCRIPT_EFFECTS']);
        }
      }
      const result = await run(args, serializeNpcProject(updated), old);
      assert.equal(result.status, 0, result.errors.join(''));
      assert.deepEqual(JSON.parse(result.output[0]).requirements, ['REVIEW_PERSISTENCE', 'REVIEW_SCRIPT_EFFECTS']);
    }
  });
});
