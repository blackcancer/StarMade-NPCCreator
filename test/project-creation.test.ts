/** Independent creation contracts: stable scopes/IDs, complete snapshots and no native effects. */
import assert from 'node:assert/strict';
import { appendProjectNpc, appendProjectQuest } from '../src/project/ProjectCreation.js';
import { createNpcProject, serializeNpcProject, validateNpcProject, compileProjectDialogue } from '../src/project/NpcProject.js';
import { campaignProjectFixture } from './campaign-fixtures.js';

const npc = { name: 'Trader', dialogueName: 'Trade', text: 'Welcome', scope: { projectId: 'campaign', moduleId: 'new_trader' } };
const quest = { name: 'New quest', namespaceRef: 'ns-shared', storageKey: 'new_quest', npcRef: 'recruiter' };
const allocator = () => { let id = 0; return () => 'created-' + ++id; };

describe('Project-wide NPC and quest creation', () => {
  it('appends a valid scoped NPC/dialogue without rebuilding any previous model or presentation', () => {
    const source = campaignProjectFixture(), before = serializeNpcProject(source);
    const result = appendProjectNpc(source, npc, allocator());
    assert.equal(serializeNpcProject(source), before);
    for (const collection of ['npcs', 'dialogues', 'namespaces', 'nodes', 'texts'])
      assert.deepEqual(result.project.semantics[collection].slice(0, source.semantics[collection].length), source.semantics[collection]);
    assert.deepEqual(result.project.semantics.quests, source.semantics.quests); assert.deepEqual(result.project.preservation, source.preservation);
    assert.deepEqual(result.project.presentation, source.presentation); assert.deepEqual(validateNpcProject(result.project), []);
    const created = result.project.semantics.npcs.find(row => row.id === result.npcId);
    assert.equal(created.name, 'Trader'); assert.deepEqual(created.dialogueRefs, [result.dialogueId]);
    const dialogue = result.project.semantics.dialogues.find(row => row.id === result.dialogueId);
    assert.equal(dialogue.npcRef, result.npcId); assert.equal(dialogue.namespaceRef, result.namespaceId);
    assert.equal(dialogue.persistence, null, 'A greeting with no persistent actions must not invent a storage initialization');
    const root = result.project.semantics.nodes.find(row => row.id === dialogue.rootNodeRef);
    assert.deepEqual(root.entry, {}); assert.equal(result.project.semantics.texts.find(row => row.id === root.textRef).values.en, 'Welcome');
    assert.ok(compileProjectDialogue(result.project, result.dialogueId).lua);
    assert.notEqual(result.npcId, result.dialogueId, 'NPC definition identity is not a dialogue or deployed entity identity');
    result.project.semantics.npcs[0].name = 'Changed returned snapshot'; assert.equal(serializeNpcProject(source), before);
  });

  it('creates a no-effect central quest using an explicit owner/key/actor and deterministic closed rules', () => {
    const source = campaignProjectFixture(), before = serializeNpcProject(source);
    const result = appendProjectQuest(source, quest, allocator());
    assert.equal(serializeNpcProject(source), before); assert.deepEqual(validateNpcProject(result.project), []);
    const created = result.project.semantics.quests.at(-1);
    assert.equal(created.id, result.questId); assert.equal(created.storageKey, 'new_quest'); assert.equal(created.namespaceRef, 'ns-shared');
    assert.equal(created.profile, 'structured-quest/v1'); assert.deepEqual(created.stageRefs, [created.stages[0].id]);
    assert.deepEqual(created.definition.objectives, []); assert.deepEqual(created.definition.rewards, []);
    assert.equal(created.definition.repeatability, 'never'); assert.equal(created.definition.cooldownMs, 0);
    assert.deepEqual(created.definition.transitions.map(row => row.kind), ['start', 'complete']);
    assert.deepEqual(created.definition.transitions.map(row => row.npcRefs), [['recruiter'], ['recruiter']]);
    for (const collection of ['npcs', 'dialogues', 'nodes', 'texts', 'namespaces']) assert.deepEqual(result.project.semantics[collection], source.semantics[collection]);
    assert.deepEqual(result.project.preservation, source.preservation); assert.deepEqual(result.project.presentation, source.presentation);
  });

  it('admits empty/unscoped projects and current dialogue locale without deriving addresses from labels', () => {
    const source = createNpcProject('Initial', campaignProjectFixture().semantics.targets, () => 'initial');
    source.semantics.dialogueLocale = 'fr';
    const result = appendProjectNpc(source, { ...npc, name: 'French NPC' }, allocator());
    assert.deepEqual(validateNpcProject(result.project), []);
    assert.deepEqual(result.project.semantics.texts[0].values, { fr: 'Welcome' });
    assert.deepEqual(result.project.semantics.namespaces[0], { id: result.namespaceId, projectId: 'campaign', moduleId: 'new_trader' });
    const again = appendProjectNpc(result.project, { ...npc, name: 'French NPC', scope: { projectId: 'campaign', moduleId: 'other' } }, (() => { let i = 0; return () => 'other-' + ++i; })());
    assert.equal(again.project.semantics.npcs.length, 2); assert.deepEqual(validateNpcProject(again.project), []);
  });

  it('refuses unsafe/future/extra options, invalid labels/scopes and references before allocating', () => {
    const source = campaignProjectFixture(), before = serializeNpcProject(source), fail = () => assert.fail('Admission must precede allocation');
    for (const options of [null, [], {}, { ...npc, extra: true }, { ...npc, scope: { ...npc.scope, extra: true } },
      { ...npc, name: 1 }, { ...npc, name: 'x'.repeat(1025) }, { ...npc, dialogueName: 1 }, { ...npc, text: 1 }, { ...npc, text: 'x'.repeat(2097153) },
      { ...npc, scope: { projectId: 'Bad project', moduleId: 'main' } }, { ...npc, scope: { projectId: 'campaign', moduleId: 'shared' } }])
      assert.throws(() => appendProjectNpc(source, options, fail));
    for (const options of [null, [], {}, { ...quest, extra: true }, { ...quest, name: 1 }, { ...quest, namespaceRef: 'missing' },
      { ...quest, npcRef: 'missing' }, { ...quest, storageKey: '' }, { ...quest, storageKey: 'x'.repeat(256) }, { ...quest, storageKey: 'delivery' }])
      assert.throws(() => appendProjectQuest(source, options, fail));
    const accessor = Object.defineProperty({}, 'name', { enumerable: true, get: () => assert.fail('Never read getters') });
    assert.throws(() => appendProjectNpc(source, accessor, fail), /PROJECT_UNSAFE_PROPERTY/);
    const broken = structuredClone(source); broken.semantics.npcs.push(structuredClone(broken.semantics.npcs[0]));
    assert.throws(() => appendProjectQuest(broken, quest, fail), /PROJECT_CREATION_REFERENCE/);
    const wrongActor = structuredClone(source); wrongActor.semantics.namespaces.find(row => row.id === 'ns-recruiter').projectId = 'foreign';
    assert.throws(() => appendProjectQuest(wrongActor, quest, fail), /CAMPAIGN_ACTOR_SCOPE/);
    const wrongOwner = structuredClone(source); wrongOwner.semantics.namespaces.push({ ...wrongOwner.semantics.namespaces[0] });
    assert.throws(() => appendProjectQuest(wrongOwner, quest, fail), /PROJECT_CREATION_REFERENCE/);
    assert.equal(serializeNpcProject(source), before);
  });

  it('refuses allocated collisions with nested, retained and earlier newly created identities without partial mutation', () => {
    const source = campaignProjectFixture(); source.preservation.originals.push({ id: 'source', kind: 'lua', source: '-- retained' });
    source.preservation.migrations.push({ version: 1, originalRef: 'source', adapter: 'fixture', ids: { old: 'retired-id' } });
    source.preservation.opaque.push({ id: 'receipt', originalRef: 'source', code: 'fixture', start: 0, end: 11, ownerRef: null });
    const before = serializeNpcProject(source);
    for (const id of ['', 'bad space', null, 'project', 'recruiter', 'delivery', 'deliver-ore', 'source', 'receipt', 'retired-id'])
      for (const create of [() => appendProjectNpc(source, npc, () => id), () => appendProjectQuest(source, quest, () => id)]) assert.throws(create, /PROJECT_CREATION_ID/);
    for (const create of [() => appendProjectNpc(source, npc, () => 'same-id'), () => appendProjectQuest(source, quest, () => 'same-id')])
      assert.throws(create, /PROJECT_CREATION_ID/);
    assert.equal(serializeNpcProject(source), before);
  });

  it('snapshots source/options before allocation, preserves unrelated invalid drafts and detects namespace aliases', () => {
    const source = campaignProjectFixture(), options = structuredClone(npc), next = allocator();
    const result = appendProjectNpc(source, options, () => { source.project.name = 'External mutation'; options.text = 'Changed'; return next(); });
    assert.equal(result.project.project.name, 'Delivery campaign');
    assert.equal(result.project.semantics.texts.at(-1).values.en, 'Welcome');
    const alias = campaignProjectFixture(); alias.semantics.namespaces.push({ id: 'alias', projectId: 'campaign', moduleId: 'shared' });
    assert.throws(() => appendProjectQuest(alias, { ...quest, namespaceRef: 'alias', storageKey: 'delivery' }, () => assert.fail('No collision allocation')), /CAMPAIGN_STORAGE_COLLISION/);
    const invalid = campaignProjectFixture(); invalid.semantics.quests[0].definition = { collection: [null, 1, [], { id: 'nested' }] };
    const created = appendProjectNpc(invalid, npc, allocator());
    assert.deepEqual(created.project.semantics.quests[0].definition, invalid.semantics.quests[0].definition);
    assert.ok(validateNpcProject(created.project).length);
    assert.throws(() => appendProjectNpc(invalid, npc, () => 'nested'), /PROJECT_CREATION_ID/);
  });
});
