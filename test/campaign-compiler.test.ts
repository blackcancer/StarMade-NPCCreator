import assert from 'node:assert/strict';
import { compileProjectDialogue, projectDialogueIR, projectFromDialogue } from '../src/project/NpcProject.js';
import { compileDialogue, validateDialogue } from '../src/core/DialogueIR.js';
import { decodeDialogueInput } from '../src/core/DialogueInput.js';
import { decodeDialogueAction } from '../src/core/DialogueActionInput.js';
import { createDialogueActionHook, dialogueActionContract } from '../src/core/DialogueActions.js';
import { decodeDialogueCampaignBundle, decodeDialogueCampaignAction, resolveDialogueCampaign, readDialogueCampaignHook, createDialogueCampaignHook } from '../src/core/DialogueCampaigns.js';
import { dialogueRuntimeRequirements } from '../src/core/DialogueRuntimeRequirements.js';
import { indexProjectCampaigns } from '../src/campaign/CampaignProject.js';
import { validateHookDefinition } from '../src/core/HookContract.js';
import { emitCampaignRuntime } from '../src/db/CampaignRuntime.js';
import { decodeDialoguePersistence, emitDialoguePersistence } from '../src/db/DialoguePersistence.js';
import { compileNativeDialogue } from '../src/emitter/NativeDialogueEmitter.js';
import { campaignProjectFixture } from './campaign-fixtures.js';

function dialogue(npc = 'recruiter') {
  const projected = projectDialogueIR(campaignProjectFixture(), 'dialogue-' + npc);
  assert.deepEqual(projected.diagnostics, []);
  assert.ok(projected.ir);
  return projected.ir;
}

describe('Central campaign compiler and native admission', () => {
  it('recognizes the exact owned callback, never its name, and admits only literal stable references with the owned session', () => {
    const action = { kind: 'campaign-transition' as const, questId: 'delivery-quest', transitionId: 'accept' };
    const hook = createDialogueCampaignHook(action), body = hook.body.join('\n');
    assert.deepEqual(readDialogueCampaignHook('  ' + body + '\n', hook.parameterNames, hook.params), action);
    assert.equal(readDialogueCampaignHook('return 0', hook.parameterNames, hook.params), null);
    assert.equal(readDialogueCampaignHook(body, ['session', 'transitionRef', 'questRef'], hook.params), null);
    assert.equal(readDialogueCampaignHook(body + '\nerror("injected")', hook.parameterNames, hook.params), null);
    for (const args of [[], [...hook.params, 'extra'], ['unowned', ...hook.params.slice(1)],
      [hook.params[0], 'player:getName()', '"accept"'], [hook.params[0], "'delivery-quest'", '"accept"'],
      [hook.params[0], '"delivery-quest"', '""'], [hook.params[0], '"bad id"', '"accept"']]) {
      assert.throws(() => readDialogueCampaignHook(body, hook.parameterNames, args), /INVALID_IMPORTED_CAMPAIGN_BINDING/);
    }
    assert.throws(() => readDialogueCampaignHook(body, hook.parameterNames,
      [hook.params[0], String.raw`"bad\q"`, '"accept"']), /Unsupported Lua string escape/);
    assert.deepEqual(readDialogueCampaignHook(body, hook.parameterNames,
      [hook.params[0], String.raw`"delivery\045quest"`, '"accept"']), action);
  });
  it('requires the complete project for campaign migration instead of inventing missing NPCs or legacy rules', () => {
    const input = dialogue(), before = structuredClone(input);
    assert.throws(() => projectFromDialogue(input, campaignProjectFixture().semantics.targets,
      () => { throw new Error('Allocator must not run on an incomplete campaign context'); }), /PROJECT_CAMPAIGN_CONTEXT_REQUIRED/);
    assert.deepEqual(input, before);
  });
  it('exports three modules with one stable central address, journal, complete result routes and create-time attachment', () => {
    const project = campaignProjectFixture(), index = indexProjectCampaigns(project);
    for (const npc of ['recruiter', 'trader', 'commander']) {
      const ir = dialogue(npc), decoded = decodeDialogueInput(JSON.parse(JSON.stringify(ir)));
      assert.deepEqual(decoded.diagnostics, []); assert.deepEqual(decoded.ir, ir);
      const result = compileProjectDialogue(project, 'dialogue-' + npc);
      assert.deepEqual(result.diagnostics, []); assert.ok(result.lua);
      assert.equal(result.lua.match(/local function _effectClaim\(/g).length, 1);
      assert.equal(result.lua.match(/local function _campaignTransition\(/g).length, 1);
      assert.match(result.lua, new RegExp('local __npc_campaign_session = _campaignAttach\\(dialogObject, "' + npc + '"\\)'));
      assert.match(result.lua, /shared:delivery/);
      assert.equal(resolveDialogueCampaign(ir.campaigns.campaigns[0]).descriptor, index.campaigns.get('delivery-quest').descriptor);
      const span = result.declarationSourceMap.find(s => s.property === 'campaigns');
      assert.ok(span && span.end.line > span.start.line);
    }
    const ir = dialogue(), original = compileDialogue(ir).lua;
    const reorderedScope = { key: 'delivery', moduleId: 'shared', projectId: 'campaign' };
    assert.equal(resolveDialogueCampaign({ ...ir.campaigns.campaigns[0], scope: reorderedScope }).descriptor,
      resolveDialogueCampaign(ir.campaigns.campaigns[0]).descriptor);
    assert.equal(compileDialogue(ir).lua, original, 'compilation cannot mutate authoring declarations');
  });

  it('keeps blocks as central references and rejects copied effects, wrong actors and missing declarations', () => {
    const action = dialogue().nodes[0].action;
    assert.deepEqual(decodeDialogueAction(action, 128).action, action);
    assert.equal(decodeDialogueAction({ ...action, count: 3 }, 128).action, null);
    assert.equal(decodeDialogueAction({ ...action, questId: 'x'.repeat(129) }, 128).action, null);
    assert.equal(decodeDialogueAction(action, 1).action, null);
    assert.throws(() => createDialogueActionHook({ ...action, questId: '' }), /INVALID_CAMPAIGN_ACTION/);
    assert.deepEqual(createDialogueActionHook(action).params, ['__npc_campaign_session', '"delivery-quest"', '"accept"']);
    assert.deepEqual(dialogueActionContract(action.kind).results, [0, 1]);
    const ir = dialogue(); delete ir.campaigns;
    assert.ok(validateDialogue(ir).some(d => d.code === 'CAMPAIGN_DECLARATION_REQUIRED'));
    for (const [code, mutate] of [
      ['CAMPAIGN_TRANSITION_ACTOR', ir => { ir.campaigns.npcDefinitionId = 'trader'; }],
      ['CAMPAIGN_QUEST_REFERENCE', ir => { ir.nodes[0].action.questId = 'missing'; }],
      ['CAMPAIGN_TRANSITION_REFERENCE', ir => { ir.nodes[0].action.transitionId = 'missing'; }],
      ['PERSISTENCE_REQUIRED', ir => { delete ir.persistence; }],
      ['PERSISTENCE_FEATURE_REQUIRED', ir => { ir.persistence.features = []; }],
      ['CAMPAIGN_CROSS_PROJECT', ir => { ir.persistence.scope.projectId = 'another'; }],
      ['CAMPAIGN_EXTENSION_REQUIRED', ir => { ir.campaigns.campaigns[0].definition.objectives[0] = {
        id: 'deliver-ore', name: 'External event', kind: 'extension-event', stageRef: 'delivery', event: 'cargo', target: 'sector' }; }],
    ]) {
      const input = dialogue(); mutate(input);
      const compiled = compileDialogue(input);
      assert.equal(compiled.lua, null);
      assert.ok(compiled.diagnostics.some(d => d.code === code), code + ': ' + JSON.stringify(compiled.diagnostics));
    }
    assert.throws(() => validateHookDefinition({ funcName: '_campaignAttach', body: ['return 0'] }), /reserved for economic runtime/);
    assert.throws(() => validateHookDefinition({ funcName: '_campaignAtBlock', body: ['return 0'] }), /reserved for economic runtime/);
    assert.throws(() => validateHookDefinition({ funcName: '__npc_campaign_session', body: ['return 0'] }), /reserved for result validation/);
  });

  it('derives runtime prerequisites from selected central objectives and rewards, not every quest transition', () => {
    const start = dialogueRuntimeRequirements(dialogue()).requirements;
    assert.ok(start.services.some(s => s.id === 'effect-journal'));
    assert.ok(!start.capabilities.includes('native.inventory.withdraw'));
    const handover = dialogueRuntimeRequirements(dialogue('trader')).requirements;
    assert.ok(handover.capabilities.includes('native.inventory.withdraw'));
    assert.ok(handover.services.some(s => s.id === 'native-player-save'));
    const reward = dialogueRuntimeRequirements(dialogue('commander')).requirements;
    assert.ok(reward.capabilities.includes('native.player.credits.adjust'));
    assert.ok(!reward.capabilities.includes('native.inventory.withdraw'));
    const observation = dialogue('trader'), rules = observation.campaigns.campaigns[0].definition;
    rules.objectives[0].kind = 'hold-items';
    rules.objectives.push({ id: 'credit-reserve', name: 'Reserve', kind: 'credits', stageRef: 'delivery', amount: 100 },
      { id: 'position-check', name: 'NPC position', kind: 'at-block', stageRef: 'delivery', x: 1, y: 2, z: 3 },
      { id: 'active-check', name: 'Active', kind: 'quest-status', stageRef: 'delivery', questRef: 'delivery-quest', status: 'active' });
    rules.transitions.find(t => t.id === 'handover').objectiveRefs = rules.objectives.map(o => o.id);
    const needed = dialogueRuntimeRequirements(observation).requirements;
    assert.ok(needed.capabilities.includes('native.npc.block-position.read'));
    assert.ok(needed.capabilities.includes('persistence.campaign.status.read'));
    assert.ok(needed.services.some(s => s.id === 'element-catalog'));
    assert.ok(!needed.services.some(s => s.id === 'native-player-save'));
    const optional = dialogue('commander'), bonus = optional.campaigns.campaigns[0].definition.rewards[0];
    bonus.count = 2; bonus.typeId = 424; bonus.reputationNpcRef = 'trader'; bonus.reputationDelta = 3;
    const granted = dialogueRuntimeRequirements(optional).requirements;
    assert.ok(granted.capabilities.includes('native.inventory.grant-blocks'));
    assert.ok(granted.capabilities.includes('persistence.reputation.read'));
    assert.ok(granted.capabilities.includes('persistence.reputation-add'));
    const external = dialogue('trader');
    external.campaigns.campaigns[0].definition.objectives[0] = { id: 'deliver-ore', name: 'External',
      kind: 'extension-event', stageRef: 'delivery', event: 'cargo-delivered', target: 'sector' };
    const unavailable = dialogueRuntimeRequirements(external);
    assert.equal(unavailable.requirements, null);
    assert.ok(unavailable.diagnostics.some(d => d.code === 'CAMPAIGN_EXTENSION_REQUIRED'));
  });

  it('rechecks central declarations and the exact owned runtime when the semantic compiler is bypassed', () => {
    const ir = dialogue(), action = ir.nodes[0].action, hook = createDialogueActionHook(action);
    const program = { presentation: 'fluent', prefix: [...emitDialoguePersistence(ir.persistence), emitCampaignRuntime(ir.campaigns)],
      rootVar: 'root', runtimeVariables: new Set(), persistence: ir.persistence, campaigns: ir.campaigns, validateLiveValues: false,
      hooks: [{ ...hook, resultType: 'integer', sourceKind: 'generated' }],
      nodes: [{ varName: 'root', text: 'Hello', ms: 0, hook: hook.funcName, hookArguments: hook.params, action,
        reactions: [{ code: 0, target: 'result' }, { code: 1, target: 'result' }], choices: [] },
        { varName: 'result', text: 'Done', ms: 0, reactions: [], choices: [] }] };
    assert.ok(compileNativeDialogue(program).lua);
    for (const code of [0, 1]) {
      const incomplete = { ...program, nodes: [{ ...program.nodes[0], reactions: [{ code, target: 'result' }] }, program.nodes[1]] };
      assert.throws(() => compileNativeDialogue(incomplete), /INCOMPLETE_ACTION_RESULTS/);
    }
    assert.throws(() => compileNativeDialogue({ ...program, campaigns: undefined }), /CAMPAIGN_DECLARATION_REQUIRED/);
    assert.throws(() => compileNativeDialogue({ ...program, campaigns: null }), /CAMPAIGN_OBJECT/);
    assert.throws(() => compileNativeDialogue({ ...program, persistence: undefined }), /PERSISTENCE_REQUIRED/);
    assert.throws(() => compileNativeDialogue({ ...program, prefix: program.prefix.slice(0, -1) }), /CAMPAIGN_RUNTIME_REQUIRED/);
    const invalid = { ...ir, campaigns: null };
    assert.ok(validateDialogue(invalid).some(d => d.property === 'campaigns'));
    assert.ok(decodeDialogueInput(invalid).diagnostics.some(d => d.property === 'campaigns'));
  });

  it('keeps invalid bundles data-only and reserves structured tables against arbitrary custom declarations', () => {
    const bundle = dialogue().campaigns;
    for (const value of [null, [], {}, { ...bundle, code: 'return 0' }, { ...bundle, version: 2 },
      { ...bundle, npcDefinitionId: '' }, { ...bundle, campaigns: false }, { ...bundle, campaigns: [null] }]) {
      assert.equal(decodeDialogueCampaignBundle(value).bundle, null);
      assert.throws(() => emitCampaignRuntime(value), /INVALID_CAMPAIGN_BUNDLE/);
    }
    const broken = structuredClone(bundle); broken.campaigns[0].definition.prerequisites = [{ questRef: 'delivery-quest', status: 'none' }];
    assert.ok(decodeDialogueCampaignBundle(broken).diagnostics.some(d => d.code === 'CAMPAIGN_SELF_PREREQUISITE'));
    const absent = structuredClone(bundle); absent.campaigns[0].definition.prerequisites = [{ questRef: 'missing', status: 'active' }];
    assert.ok(decodeDialogueCampaignBundle(absent).diagnostics.some(d => d.code === 'CAMPAIGN_QUEST_REFERENCE'));
    const reserved = decodeDialoguePersistence({ ...dialogue().persistence,
      tables: [{ name: 'npc_campaign_states', columns: 'player VARCHAR(255) PRIMARY KEY' }] });
    assert.ok(reserved.diagnostics.some(d => d.code === 'RESERVED_PERSISTENCE_TABLE'));
  });

  it('bounds raw bundle admission, closed identities, storage addresses and prerequisite closure independently', () => {
    const base = dialogue().campaigns;
    const cases = [
      ['CAMPAIGN_OBJECT', b => { b.campaigns[0].scope = false; }],
      ['CAMPAIGN_PROPERTY', b => { b.campaigns[0].scope.worldId = 'invented'; }],
      ['CAMPAIGN_PROPERTY', b => { b.campaigns[0].code = 'return 0'; }],
      ['CAMPAIGN_NAMESPACE_INVALID', b => { b.campaigns[0].scope.projectId = 'Uppercase'; }],
      ['CAMPAIGN_STORAGE_KEY', b => { b.campaigns[0].scope.key = 3; }],
      ['CAMPAIGN_STORAGE_KEY', b => { b.campaigns[0].scope.key = ''; }],
      ['CAMPAIGN_STORAGE_KEY', b => { b.campaigns[0].scope.key = 'é'.repeat(128); }],
      ['CAMPAIGN_ID', b => { b.campaigns[0].questRef = ''; }],
      ['CAMPAIGN_ID', b => { b.campaigns[0].stages[0] = 3; }],
      ['CAMPAIGN_ARRAY', b => { b.campaigns[0].stages = null; }],
      ['CAMPAIGN_DUPLICATE_ID', b => { b.campaigns[0].stages.push('delivery'); }],
      ['CAMPAIGN_STORAGE_COLLISION', b => { b.campaigns.push(structuredClone(b.campaigns[0])); }],
      ['CAMPAIGN_ID', b => { b.npcDefinitionId = 3; }],
      ['CAMPAIGN_ENUM', b => { b.campaigns[0].definition.version = 2; }],
      ['CAMPAIGN_COLLECTION_LIMIT', b => { b.campaigns = Array.from({ length: 513 }, () => structuredClone(b.campaigns[0])); }],
      ['CAMPAIGN_COLLECTION_LIMIT', b => { b.campaigns[0].stages = Array(513).fill('delivery'); }],
      ['CAMPAIGN_STAGE_REFERENCE', b => { b.campaigns[0].definition.initialStageRef = 'missing'; }],
    ];
    for (const [code, mutate] of cases) {
      const input = structuredClone(base); mutate(input);
      const result = decodeDialogueCampaignBundle(input);
      assert.equal(result.bundle, null); assert.ok(result.diagnostics.some(d => d.code === code), code + ': ' + JSON.stringify(result.diagnostics));
    }
    assert.ok(decodeDialogueCampaignBundle(new Proxy({}, { ownKeys() { throw new Error('injected trap'); } }))
      .diagnostics.some(d => d.code === 'CAMPAIGN_INVALID_JSON'));
    assert.equal(decodeDialogueCampaignBundle({ ...base, huge: 'x'.repeat(2 * 1024 * 1024) }).bundle, null);
    for (const value of [null, [], 3, { kind: 'wrong', questId: 'delivery-quest', transitionId: 'accept' },
      { kind: 'campaign-transition', questId: 3, transitionId: '' }]) assert.equal(decodeDialogueCampaignAction(value).action, null);
    const other = structuredClone(base.campaigns[0]);
    other.questRef = 'other-quest'; other.scope = { ...other.scope, projectId: 'other', key: 'other' };
    other.stages = other.stages.map(id => 'other-' + id);
    other.definition.initialStageRef = 'other-delivery';
    other.definition.objectives = other.definition.objectives.map(o => ({ ...o, id: 'other-' + o.id, stageRef: 'other-' + o.stageRef }));
    other.definition.rewards = other.definition.rewards.map(r => ({ ...r, id: 'other-' + r.id }));
    other.definition.transitions = other.definition.transitions.map(t => ({ ...t, id: 'other-' + t.id,
      fromStageRef: t.fromStageRef === null ? null : 'other-' + t.fromStageRef,
      toStageRef: t.toStageRef === null ? null : 'other-' + t.toStageRef,
      objectiveRefs: t.objectiveRefs.map(id => 'other-' + id), rewardRef: t.rewardRef === null ? null : 'other-' + t.rewardRef }));
    const shared = structuredClone(base); shared.campaigns.push(other);
    shared.campaigns[0].definition.prerequisites = [{ questRef: other.questRef, status: 'complete' }];
    assert.ok(decodeDialogueCampaignBundle(shared).diagnostics.some(d => d.code === 'CAMPAIGN_CROSS_PROJECT'));
    other.scope.projectId = 'campaign';
    other.definition.prerequisites = [{ questRef: 'delivery-quest', status: 'complete' }];
    assert.ok(decodeDialogueCampaignBundle(shared).diagnostics.some(d => d.code === 'CAMPAIGN_PREREQUISITE_CYCLE'));
    other.definition.prerequisites = [{ questRef: 'delivery-quest', status: 'none' }];
    assert.deepEqual(decodeDialogueCampaignBundle(shared).diagnostics, []);
    const third = JSON.parse(JSON.stringify(other).replaceAll('other-', 'third-'));
    third.scope.key = 'third'; third.definition.prerequisites = [{ questRef: other.questRef, status: 'complete' }];
    shared.campaigns.push(third); shared.campaigns[0].definition.prerequisites.push({ questRef: third.questRef, status: 'complete' });
    assert.deepEqual(decodeDialogueCampaignBundle(shared).diagnostics, []);
    shared.campaigns.reverse(); assert.deepEqual(decodeDialogueCampaignBundle(shared).diagnostics, []);
    const diamond = dialogue(), rules = diamond.campaigns.campaigns[0].definition;
    rules.transitions.push({ id: 'alternative', name: 'Alternative', kind: 'advance', npcRefs: ['recruiter'],
      fromStageRef: 'delivery', toStageRef: 'claim', objectiveRefs: [], rewardRef: null });
    assert.deepEqual(compileDialogue(diamond).diagnostics, []);
  });

  it('blocks native stage cycles without removing ordinary menu cycles or inventing callback decision identities', () => {
    const ir = dialogue(), rules = ir.campaigns.campaigns[0].definition;
    rules.objectives = []; rules.transitions.find(t => t.id === 'handover').objectiveRefs = [];
    rules.transitions.push({ id: 'back', name: 'Back', kind: 'advance', npcRefs: ['recruiter'],
      fromStageRef: 'claim', toStageRef: 'delivery', objectiveRefs: [], rewardRef: null });
    const result = compileDialogue(ir);
    assert.equal(result.lua, null);
    assert.ok(result.diagnostics.some(d => d.code === 'CAMPAIGN_NATIVE_DECISION_ID_UNAVAILABLE'));
  });
});
