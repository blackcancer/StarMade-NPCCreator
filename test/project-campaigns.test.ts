/** Project-gate evidence for central campaign projection; standalone dialogues are not complete campaigns. */
import assert from 'node:assert/strict';
import { compileProjectDialogue, projectDialogueIR, projectCampaignBundle, projectFromDialogue, serializeNpcProject, loadNpcProject,
  type ProjectDialogueMigrationIdentity } from '../src/project/NpcProject.js';
import { campaignProjectFixture } from './campaign-fixtures.js';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
// @ts-expect-error First-party browser modules are bundled with the application.
import { registerAllBlocks } from '../ui/src/blocks/index.js';
// @ts-expect-error First-party browser modules are bundled with the application.
import { createProjectEditor } from '../ui/src/projectEditor.js';
// @ts-expect-error First-party browser modules are bundled with the application.
import { createProjectStore } from '../ui/src/projectStore.js';

describe('Project campaign compilation boundary', () => {
  it('packages a detached deterministic closure from explicit central IDs, including status objectives and prerequisites', () => {
    const project = campaignProjectFixture();
    for (const id of ['a', 'z']) project.semantics.quests.push({
      id: id + '-quest', name: id, profile: 'structured-quest/v1', namespaceRef: 'ns-shared', storageKey: id,
      stages: [{ id: id + '-stage', name: id, legacyStep: null }], stageRefs: [id + '-stage'],
      definition: { version: 1, initialStageRef: id + '-stage', repeatability: 'never', cooldownMs: 0,
        prerequisites: [], objectives: [], rewards: [], transitions: [
          { id: id + '-start', name: 'Start', kind: 'start', npcRefs: ['recruiter'], fromStageRef: null,
            toStageRef: id + '-stage', objectiveRefs: [], rewardRef: null },
          { id: id + '-complete', name: 'Complete', kind: 'complete', npcRefs: ['recruiter'], fromStageRef: id + '-stage',
            toStageRef: null, objectiveRefs: [], rewardRef: null },
        ] },
    });
    project.semantics.quests[0].definition.prerequisites = [{ questRef: 'a-quest', status: 'complete' }];
    project.semantics.quests[0].definition.objectives.push({ id: 'check-other', name: 'Other quest', kind: 'quest-status',
      stageRef: 'claim', questRef: 'z-quest', status: 'complete' });
    project.semantics.quests[0].definition.transitions[2].objectiveRefs = ['check-other'];
    const before = serializeNpcProject(project), bundle = projectCampaignBundle(project, 'dialogue-trader', ['delivery-quest', 'delivery-quest']);
    assert.equal(bundle.npcDefinitionId, 'trader');
    assert.deepEqual(bundle.campaigns.map(c => c.questRef), ['a-quest', 'delivery-quest', 'z-quest']);
    assert.deepEqual(projectCampaignBundle(project, 'dialogue-trader', ['z-quest', 'delivery-quest', 'a-quest']), bundle);
    assert.deepEqual(projectCampaignBundle(project, 'dialogue-trader', []), { version: 1, npcDefinitionId: 'trader', campaigns: [] });
    (bundle.campaigns[0].definition as { cooldownMs: number }).cooldownMs = 900;
    assert.equal(serializeNpcProject(project), before, 'export never aliases the central business authority');
    assert.throws(() => projectCampaignBundle(project, 'missing', []), /WORKSPACE_UNKNOWN_DIALOGUE/);
    assert.throws(() => projectCampaignBundle(project, 'dialogue-trader', ['missing']), /CAMPAIGN_QUEST_REFERENCE/);
    project.semantics.quests.push({ id: 'legacy', name: 'Legacy', profile: 'legacy-quest-key/v1', namespaceRef: 'ns-shared',
      storageKey: 'old', stages: [], stageRefs: [], definition: {} });
    assert.throws(() => projectCampaignBundle(project, 'dialogue-trader', ['legacy']), /CAMPAIGN_QUEST_REFERENCE/);
    project.semantics.quests[0].definition.initialStageRef = 'missing';
    assert.throws(() => projectCampaignBundle(project, 'dialogue-trader', []), /PROJECT_INVALID_CONTEXT/);
  });
  function identity(project, npc = 'recruiter'): ProjectDialogueMigrationIdentity {
    return { projectId: project.project.id, npcId: npc, dialogueId: 'dialogue-' + npc, namespaceId: 'ns-' + npc,
      ids: { ['node:root-' + npc]: 'root-' + npc, ['node:result-' + npc]: 'result-' + npc,
        ['text:root-' + npc]: 'text-' + npc, ['text:result-' + npc]: 'text-' + npc }, choiceKeys: {} };
  }
  it('edits each selected campaign dialogue with complete context, stable references and unrelated content intact', () => {
    let project = campaignProjectFixture(), next = 0;
    project.semantics.dialogueLocale = 'fr';
    project.semantics.texts.forEach(text => { text.values.fr = 'Bonjour'; });
    const original = serializeNpcProject(project), central = structuredClone(project.semantics.quests);
    for (const npc of ['recruiter', 'trader', 'commander']) {
      const otherNodes = project.semantics.nodes.filter(n => n.dialogueRef !== 'dialogue-' + npc);
      const ir = projectDialogueIR(project, 'dialogue-' + npc).ir;
      ir.name = 'Renamed dialogue'; ir.nodes.forEach(n => { n.text = 'Updated text'; });
      const before = serializeNpcProject(project), input = structuredClone(ir);
      project = projectFromDialogue(ir, project.semantics.targets, () => 'context-' + ++next, identity(project, npc), project);
      assert.equal(JSON.stringify(ir), JSON.stringify(input));
      assert.deepEqual(project.semantics.quests, central);
      assert.deepEqual(project.semantics.nodes.filter(n => n.dialogueRef !== 'dialogue-' + npc), otherNodes);
      assert.equal(project.semantics.dialogues.find(d => d.id === 'dialogue-' + npc).name, 'Renamed dialogue');
      assert.equal(project.semantics.texts.find(t => t.id === 'text-' + npc).values.en, 'Hello');
      assert.equal(project.semantics.texts.find(t => t.id === 'text-' + npc).values.fr, 'Updated text');
      assert.deepEqual(loadNpcProject(serializeNpcProject(project)).diagnostics, []);
      assert.ok(compileProjectDialogue(project, 'dialogue-' + npc).lua);
      assert.notEqual(serializeNpcProject(project), before);
      const action = project.semantics.nodes.find(n => n.id === 'root-' + npc).entry.action;
      assert.equal(action.questRef, 'delivery-quest'); assert.ok(action.transitionRef);
      assert.ok(!('questId' in action));
    }
    assert.equal(project.preservation.migrations.length, 3);
    assert.equal(project.semantics.texts.length, 3, 'round-trip retains actual shared text identities, not newly allocated copies');
    assert.equal(JSON.parse(original).semantics.dialogues[0].name, 'Dialogue');
  });
  it('admits context before allocation and refuses forged owners, rules, actors or target profiles without mutation', () => {
    const project = campaignProjectFixture(), ir = projectDialogueIR(project, 'dialogue-recruiter').ir;
    const before = serializeNpcProject(project), original = JSON.stringify(ir);
    const forbidden = () => { throw new Error('Context must be admitted before allocation'); };
    const hostileIdentity = Object.defineProperty({}, 'dialogueId', { enumerable: true, get: forbidden });
    assert.throws(() => projectFromDialogue(ir, project.semantics.targets, forbidden, hostileIdentity, project), /PROJECT_UNSAFE_PROPERTY/);
    const hostileTargets = Object.defineProperty({}, 'engine', { enumerable: true, get: forbidden });
    assert.throws(() => projectFromDialogue(ir, hostileTargets, forbidden, identity(project), project), /PROJECT_UNSAFE_PROPERTY/);
    assert.throws(() => projectFromDialogue(ir, project.semantics.targets, forbidden, undefined, project), /PROJECT_DIALOGUE_CONTEXT_MISMATCH/);
    for (const change of [
      id => { id.projectId = 'another'; }, id => { id.npcId = 'trader'; },
      id => { id.dialogueId = 'missing'; }, id => { id.namespaceId = 'ns-shared'; },
    ]) {
      const id = identity(project); change(id);
      assert.throws(() => projectFromDialogue(ir, project.semantics.targets, forbidden, id, project), /PROJECT_DIALOGUE_CONTEXT_MISMATCH/);
    }
    assert.throws(() => projectFromDialogue(ir, { ...project.semantics.targets, engine: 'wrong' }, forbidden, identity(project), project), /PROJECT_DIALOGUE_CONTEXT_MISMATCH/);
    const moved = structuredClone(ir); moved.campaigns.npcDefinitionId = 'trader';
    moved.nodes[0].action.transitionId = 'handover';
    assert.throws(() => projectFromDialogue(moved, project.semantics.targets, forbidden, identity(project), project), /PROJECT_DIALOGUE_CONTEXT_MISMATCH/);
    for (const change of [
      input => { input.campaigns.campaigns[0].scope.moduleId = 'recruiter'; },
      input => { input.campaigns.campaigns[0].scope.key = 'remapped'; },
      input => { input.campaigns.campaigns[0].definition.cooldownMs = 2000; },
      input => { input.campaigns.campaigns[0].questRef = 'invented'; input.nodes[0].action.questId = 'invented'; },
    ]) {
      const input = structuredClone(ir); change(input);
      assert.throws(() => projectFromDialogue(input, project.semantics.targets, forbidden, identity(project), project), /PROJECT_CAMPAIGN_CONTEXT_MISMATCH/);
    }
    const wrongScope = structuredClone(ir); wrongScope.persistence.scope.moduleId = 'shared';
    assert.throws(() => projectFromDialogue(wrongScope, project.semantics.targets, forbidden, identity(project), project), /WORKSPACE_PERSISTENCE_SCOPE_CHANGED/);
    const invalid = structuredClone(project); invalid.semantics.npcs[0].dialogueRefs = ['missing'];
    assert.throws(() => projectFromDialogue(ir, project.semantics.targets, forbidden, identity(project), invalid), /PROJECT_INVALID_CONTEXT/);
    assert.equal(serializeNpcProject(project), before); assert.equal(JSON.stringify(ir), original);
  });
  it('preserves complete campaign context when an edit removes its last transition and invalidates only selected presentation', () => {
    const project = campaignProjectFixture(), id = identity(project), ir = projectDialogueIR(project, id.dialogueId).ir;
    ir.nodes.forEach(node => { delete node.action; delete node.reactions; }); delete ir.campaigns;
    ir.nodes.find(node => node.id === 'root-recruiter').choices = [{ label: 'Continue', target: 'result-recruiter' }];
    project.semantics.variables.push({ id: 'existing-variable', name: 'Translated variable', symbol: 'count', dialogueRef: id.dialogueId, scope: 'module', initialValue: 1 },
      { id: 'trader-variable', name: 'Trader', symbol: 'stock', dialogueRef: 'dialogue-trader', scope: 'module', initialValue: 4 });
    project.semantics.choices.push({ id: 'old-choice', ownerNodeRef: 'root-recruiter', nodeRef: 'result-recruiter', textRef: 'text-recruiter', enabled: true });
    project.semantics.nodes.find(node => node.id === 'root-recruiter').choiceRefs = ['old-choice'];
    ir.variables = [{ name: 'count', scope: 'module', value: 2 }, { name: 'newCount', scope: 'module', value: 3 }];
    id.ids['variable:module:count'] = 'existing-variable';
    project.presentation.bindings = { 'root-recruiter': 'old-block', 'root-trader': 'retained-block', draft: 'draft-block' };
    project.presentation.workspaces = { [id.dialogueId]: { blocks: { languageVersion: 0, blocks: [] } }, 'dialogue-trader': { blocks: { languageVersion: 0, blocks: [] } } };
    project.semantics.drafts.push({ id: 'draft', dialogueRef: id.dialogueId, profile: 'blockly-draft/v1', blockId: 'draft-block', definition: {} },
      { id: 'other-draft', dialogueRef: 'dialogue-trader', profile: 'blockly-draft/v1', blockId: 'other-block', definition: {} });
    project.preservation.originals.push({ id: 'retained-source', kind: 'lua', source: 'opaque' });
    project.preservation.opaque.push({ id: 'retained-unit', ownerRef: 'draft', originalRef: 'retained-source', start: 0, end: 6, code: 'UNSUPPORTED' },
      { id: 'unowned-unit', ownerRef: null, originalRef: 'retained-source', start: 0, end: 6, code: 'UNSUPPORTED' });
    let next = 0;
    const result = projectFromDialogue(ir, { ...project.semantics.targets }, () => 'plain-context-' + ++next, id, project);
    assert.deepEqual(result.semantics.quests, project.semantics.quests);
    assert.deepEqual(result.presentation.bindings, { 'root-trader': 'retained-block' });
    assert.deepEqual(Object.keys(result.presentation.workspaces), ['dialogue-trader']);
    assert.deepEqual(result.semantics.drafts.map(d => d.id), ['other-draft']);
    assert.ok(result.preservation.opaque.every(u => u.ownerRef === null));
    assert.deepEqual(result.preservation.originals[0], project.preservation.originals[0]);
    assert.equal(result.semantics.variables.find(v => v.id === 'existing-variable').name, 'Translated variable');
    assert.equal(result.semantics.variables.find(v => v.id === 'existing-variable').initialValue, 2);
    assert.equal(result.semantics.variables.find(v => v.id === 'trader-variable').initialValue, 4);
    assert.equal(result.semantics.variables.find(v => v.symbol === 'newCount').name, 'newCount');
    assert.deepEqual(loadNpcProject(serializeNpcProject(result)).diagnostics, []);
    const noNamespace = structuredClone(project); noNamespace.semantics.dialogues[0].namespaceRef = null;
    noNamespace.semantics.dialogues[0].persistence = null;
    noNamespace.semantics.nodes.filter(node => node.dialogueRef === id.dialogueId).forEach(node => { node.entry = {}; node.reactions = []; });
    // Keep the campaign's recruiter in a second independently scoped dialogue.
    noNamespace.semantics.dialogues.push({ ...structuredClone(noNamespace.semantics.dialogues[0]), id: 'other-recruiter', namespaceRef: 'ns-recruiter', rootNodeRef: null });
    noNamespace.semantics.npcs[0].dialogueRefs.push('other-recruiter');
    const missingNamespace = { ...id, namespaceId: null };
    assert.throws(() => projectFromDialogue(ir, project.semantics.targets, () => { throw new Error('No allocation'); }, missingNamespace, noNamespace), /WORKSPACE_PERSISTENCE_SCOPE_CHANGED/);
    delete ir.persistence;
    let plainNext = 0;
    const pure = projectFromDialogue(ir, project.semantics.targets, () => 'pure-' + ++plainNext, id, project);
    assert.equal(pure.semantics.dialogues[0].namespaceRef, 'ns-recruiter');
    const unscoped = projectFromDialogue(ir, project.semantics.targets, () => 'unscoped-' + ++plainNext, missingNamespace, noNamespace);
    assert.equal(unscoped.semantics.dialogues[0].namespaceRef, null);
  });
  it('rejects shared-text rewrites rather than changing another NPC through a selected-dialogue edit', () => {
    const project = campaignProjectFixture(), id = identity(project);
    project.semantics.nodes.find(node => node.id === 'root-trader').textRef = 'text-recruiter';
    const ir = projectDialogueIR(project, id.dialogueId).ir, before = serializeNpcProject(project);
    let next = 0;
    const allocate = () => 'shared-edit-' + ++next;
    const unchanged = projectFromDialogue(ir, project.semantics.targets, allocate, id, project);
    assert.equal(unchanged.semantics.nodes.find(n => n.id === 'root-trader').textRef, 'text-recruiter');
    // Keep intra-dialogue aliases consistent: only the independent inter-NPC
    // ownership guard may refuse this edit, not the duplicate-content guard.
    ir.nodes.forEach(node => { node.text = 'Other text'; });
    assert.throws(() => projectFromDialogue(ir, project.semantics.targets, allocate, id, project), /PROJECT_DIALOGUE_SHARED_TEXT_CHANGED/);
    assert.equal(serializeNpcProject(project), before);
    // A shared choice label has the same isolation constraint as a node text.
    project.semantics.choices.push({ id: 'other-choice', ownerNodeRef: 'root-trader', nodeRef: 'result-trader', textRef: 'text-recruiter', enabled: true });
    project.semantics.nodes.find(node => node.id === 'root-trader').choiceRefs = ['other-choice'];
    assert.throws(() => projectFromDialogue(ir, project.semantics.targets, allocate, id, project), /PROJECT_DIALOGUE_SHARED_TEXT_CHANGED/);
  });
  it('retains identical intra-dialogue text references, refuses conflicting aliases and never hides fresh allocator collisions', () => {
    const project = campaignProjectFixture(), id = identity(project), ir = projectDialogueIR(project, id.dialogueId).ir;
    let next = 0;
    const allocate = () => 'intra-text-' + ++next;
    const unchanged = projectFromDialogue(ir, project.semantics.targets, allocate, id, project);
    assert.equal(unchanged.semantics.texts.length, project.semantics.texts.length);
    assert.ok(unchanged.semantics.nodes.filter(n => n.dialogueRef === id.dialogueId).every(n => n.textRef === 'text-recruiter'));
    assert.ok(compileProjectDialogue(unchanged, id.dialogueId).lua);
    const changed = structuredClone(ir); changed.nodes[0].text = 'Divergent alias';
    assert.throws(() => projectFromDialogue(changed, project.semantics.targets, allocate, id, project), /PROJECT_DIALOGUE_SHARED_TEXT_CHANGED/);
    id.ids['text:root-recruiter'] = id.ids['text:result-recruiter'] = 'new-collision';
    assert.throws(() => projectFromDialogue(ir, project.semantics.targets, allocate, id, project), /PROJECT_MIGRATION_FAILED/);
  });
  it('refuses stale legacy key/profile/namespace mappings rather than silently retargeting a dialogue', () => {
    const targets = campaignProjectFixture().semantics.targets;
    const input = { version: 1, name: 'Legacy context', root: 'root', persistence: { profile: 'hsqldb-world/v1',
      scope: { projectId: 'legacy', moduleId: 'dialogue' }, tables: [], features: ['quests', 'quest-effects'] }, nodes: [
      { id: 'root', kind: 'text', text: 'Start', duration: 0, choices: [], action: { kind: 'quest-start', questId: 'oldkey', step: 1 }, reactions: [{ code: 0, target: 'result' }] },
      { id: 'result', kind: 'text', text: 'Result', duration: 0, choices: [] },
    ] };
    let next = 0;
    const project = projectFromDialogue(input, targets, () => 'legacy-context-' + ++next), ids = project.preservation.migrations[0].ids;
    const id = { projectId: project.project.id, npcId: ids.npc, dialogueId: ids.dialogue, namespaceId: ids.namespace, ids: { ...ids }, choiceKeys: {} };
    const before = serializeNpcProject(project), forbidden = () => { throw new Error('No allocation on stale context'); };
    const edited = structuredClone(input); edited.nodes[0].action.questId = 'newkey';
    id.ids['quest:newkey'] = ids['quest:oldkey'];
    assert.throws(() => projectFromDialogue(edited, targets, forbidden, id, project), /PROJECT_LEGACY_QUEST_CONTEXT_MISMATCH/);
    delete id.ids['quest:newkey'];
    const wrongNamespace = structuredClone(project); wrongNamespace.semantics.namespaces.push({ id: 'other-ns', projectId: 'legacy', moduleId: 'other' });
    wrongNamespace.semantics.quests[0].namespaceRef = 'other-ns';
    assert.throws(() => projectFromDialogue(input, targets, forbidden, id, wrongNamespace), /PROJECT_LEGACY_QUEST_CONTEXT_MISMATCH/);
    const campaign = campaignProjectFixture(), campaignId = identity(campaign), campaignIr = projectDialogueIR(campaign, campaignId.dialogueId).ir;
    campaignId.ids['quest:delivery'] = 'delivery-quest';
    assert.throws(() => projectFromDialogue(campaignIr, targets, forbidden, campaignId, campaign), /PROJECT_LEGACY_QUEST_CONTEXT_MISMATCH/);
    const restored = projectFromDialogue(input, targets, () => 'legacy-retained-' + ++next, id, project);
    assert.equal(projectDialogueIR(restored, id.dialogueId).ir.nodes[0].action.questId, 'oldkey');
    const freshId = structuredClone(id); freshId.ids['quest:newkey'] = 'new-legacy-quest';
    const fresh = projectFromDialogue(edited, targets, () => 'legacy-new-' + ++next, freshId, project);
    assert.equal(projectDialogueIR(fresh, id.dialogueId).ir.nodes[0].action.questId, 'newkey');
    assert.equal(serializeNpcProject(project), before);
  });
  it('snapshots central authority, target data and identity maps before the caller allocator can mutate them', () => {
    const project = campaignProjectFixture(), id = identity(project), targets = structuredClone(project.semantics.targets);
    const ir = projectDialogueIR(project, id.dialogueId).ir;
    let next = 0;
    const edited = projectFromDialogue(ir, targets, () => {
      project.semantics.quests[0].storageKey = 'mutated'; project.project.name = 'Mutated';
      id.ids['node:root-recruiter'] = 'mutated-root'; targets.engine = 'Mutated'; ir.nodes[0].text = 'Mutated';
      return 'snapshot-context-' + ++next;
    }, id, project);
    assert.equal(edited.project.name, 'Delivery campaign');
    assert.equal(edited.semantics.targets.engine, 'fixture');
    assert.equal(edited.semantics.quests[0].storageKey, 'delivery');
    assert.ok(edited.semantics.nodes.some(node => node.id === 'root-recruiter'));
    assert.equal(edited.semantics.texts.find(text => text.id === 'text-recruiter').values.en, 'Hello');
  });
  it('blocks same-project owner/key/profile remapping independently of dialogue namespaces while allowing label edits and deletion', async () => {
    registerAllBlocks(Blockly);
    const project = campaignProjectFixture(), workspace = new Blockly.Workspace(), store = createProjectStore(new IDBFactory());
    project.semantics.quests.push({ id: 'legacy', name: 'Legacy', profile: 'legacy-quest-key/v1', namespaceRef: 'ns-recruiter',
      storageKey: 'legacy-key', stages: [], stageRefs: [], definition: {} });
    let next = 0;
    const editor = createProjectEditor({ Blockly, workspace, store, targets: project.semantics.targets, allocate: () => 'campaign-editor-' + ++next });
    try {
      assert.equal((await editor.open(serializeNpcProject(project), 'dialogue-recruiter')).opened, true);
      await editor.save(true);
      const before = editor.export(), saved = await store.read(project.project.id);
      const beforeWorkspace = Blockly.serialization.workspaces.save(workspace);
      assert.equal(workspace.getBlocksByType('npc_campaign_transition', false).length, 1,
        'the cacheless campaign now opens as a real authoring view');
      for (const change of [
        p => { p.semantics.namespaces.find(n => n.id === 'ns-shared').moduleId = 'changed'; },
        p => { p.semantics.quests[0].namespaceRef = 'ns-recruiter'; },
        p => { p.semantics.quests[0].namespaceRef = null; },
        p => { p.semantics.quests[0].storageKey = 'different'; },
        p => { p.semantics.quests[0].profile = 'legacy-quest-key/v1'; p.semantics.quests[0].definition = {}; },
        p => { p.semantics.quests[1].profile = 'structured-quest/v1'; },
      ]) {
        const changed = JSON.parse(before); change(changed);
        await assert.rejects(editor.open(serializeNpcProject(changed), 'dialogue-recruiter'), /WORKSPACE_PERSISTENCE_SCOPE_CHANGED/);
        assert.equal(editor.export(), before); assert.deepEqual(await store.read(project.project.id), saved);
        assert.deepEqual(Blockly.serialization.workspaces.save(workspace), beforeWorkspace,
          'refused owner remapping preserves the complete active authoring view');
      }
      const renamed = JSON.parse(before); renamed.semantics.quests[0].name = 'Renamed campaign';
      renamed.semantics.quests[0].definition.transitions[0].name = 'Translated accept';
      assert.equal((await editor.open(serializeNpcProject(renamed), 'dialogue-recruiter')).opened, true);
      assert.equal(editor.project().semantics.quests[0].name, 'Renamed campaign');
      const removed = JSON.parse(editor.export()); removed.semantics.quests = [];
      removed.semantics.nodes.forEach(node => { node.entry = {}; node.reactions = []; });
      assert.equal((await editor.open(serializeNpcProject(removed), 'dialogue-recruiter')).opened, true);
      assert.deepEqual(editor.project().semantics.quests, []);
    } finally { workspace.dispose(); }
  });
  it('retains central owners and transitive prerequisites without copying hidden legacy quest keys', () => {
    const project = campaignProjectFixture(), rules = project.semantics.quests[0].definition;
    project.semantics.quests.push({ id: 'permit', name: 'Permit', profile: 'structured-quest/v1', namespaceRef: 'ns-shared', storageKey: 'permit',
      stages: [{ id: 'permit-ready', name: 'Ready', legacyStep: null }], stageRefs: ['permit-ready'],
      definition: { version: 1, initialStageRef: 'permit-ready', repeatability: 'never', cooldownMs: 0, prerequisites: [], objectives: [], rewards: [],
        transitions: [
          { id: 'permit-start', name: 'Start', kind: 'start', npcRefs: ['recruiter'], fromStageRef: null, toStageRef: 'permit-ready', objectiveRefs: [], rewardRef: null },
          { id: 'permit-complete', name: 'Complete', kind: 'complete', npcRefs: ['commander'], fromStageRef: 'permit-ready', toStageRef: null, objectiveRefs: [], rewardRef: null },
        ] } });
    rules.prerequisites = [{ questRef: 'permit', status: 'complete' }];
    rules.objectives.push({ id: 'permit-check', name: 'Permit required', kind: 'quest-status', stageRef: 'delivery', questRef: 'permit', status: 'complete' });
    rules.transitions.find(t => t.id === 'handover').objectiveRefs.push('permit-check');
    const before = serializeNpcProject(project);
    assert.deepEqual(loadNpcProject(before).diagnostics, []);
    for (const npc of ['recruiter', 'trader', 'commander']) {
      const projected = projectDialogueIR(project, 'dialogue-' + npc);
      assert.deepEqual(projected.diagnostics, []);
      assert.equal(projected.ir.campaigns.npcDefinitionId, npc);
      assert.deepEqual(projected.ir.campaigns.campaigns.map(c => c.questRef), ['delivery-quest', 'permit']);
      assert.ok(projected.ir.campaigns.campaigns.every(c => c.scope.moduleId === 'shared'));
      const compiled = compileProjectDialogue(project, 'dialogue-' + npc);
      assert.deepEqual(compiled.diagnostics, []); assert.ok(compiled.lua);
      assert.throws(() => projectFromDialogue(projected.ir, project.semantics.targets,
        () => { throw new Error('Incomplete campaign conversion must not allocate identities'); }), /PROJECT_CAMPAIGN_CONTEXT_REQUIRED/);
    }
    assert.equal(serializeNpcProject(project), before);
  });
});
