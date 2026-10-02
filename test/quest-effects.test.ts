/** Authoring/import contracts; native effects and durable outcomes have a separate corpus. */
import assert from 'node:assert/strict';
import { HsqlState, DialogBuilder, DialogNode, LuaEmitter } from '../src/index.js';

describe('API journaled quest hooks', () => {
  it('validates identities and amounts before enabling a persistent subsystem', () => {
    const db = new HsqlState({ projectId: 'api_quests', moduleId: 'main' });
    for (const build of [() => db.questStartHook('', 1), () => db.questStartHook('q', -1),
      () => db.questHandoverHook('q', '', 488, 3, 2), () => db.questHandoverHook('q', 'ore', 0, 3, 2),
      () => db.questHandoverHook('q', 'ore', 488, 0, 2), () => db.questHandoverHook('q', 'ore', 488, 3, 0),
      () => db.questCompleteHook('q', -1), () => db.questCompleteHook('q', 1, 488, 0),
      () => db.questStatusExpr(''), () => db.questStepExpr('', 'dialogObject'),
      () => db.questStatusExpr('q', 'not Lua'), () => db.questStepExpr('q', 'not Lua')]) {
      assert.throws(build);
      assert.doesNotMatch(db.emitInit(), /local function _questReward/);
    }
  });

  it('emits shared quest state and one effect journal for combined paid and quest actions', () => {
    const db = new HsqlState({ projectId: 'api_quests', moduleId: 'main' });
    const start = db.questStartHook('ore_delivery');
    const take = db.questHandoverHook('ore_delivery', 'ore', 488, 3, 2);
    const complete = db.questCompleteHook('ore_delivery', 25000);
    assert.match(start.params!.join(','), /randomUUID/);
    assert.deepEqual(start.params!.slice(1), ['"ore_delivery"', '1']);
    assert.deepEqual(take.params!.slice(1), ['"ore_delivery"', '"ore"', '488', '3', '2']);
    assert.deepEqual(complete.params!.slice(1), ['"ore_delivery"', '25000', '0', '0']);
    assert.deepEqual(db.questStartHook('q', 2).params!.slice(1), ['"q"', '2']);
    assert.deepEqual(db.questCompleteHook('q').params!.slice(1), ['"q"', '0', '0', '0']);
    assert.deepEqual(db.questCompleteHook('q', 10, 488, 2).params!.slice(1), ['"q"', '10', '488', '2']);
    assert.equal(db.questStatusExpr('ore_delivery'), '_questStatus(_playerKey(dialogObject), "ore_delivery")');
    assert.equal(db.questStepExpr('ore_delivery'), '_questStep(_playerKey(dialogObject), "ore_delivery")');
    assert.equal(db.questStatusExpr('q', 'other'), '_questStatus(_playerKey(other), "q")');
    assert.equal(db.questStepExpr('q', 'other'), '_questStep(_playerKey(other), "q")');
    const build = new DialogBuilder({ name: 'api_quests', db }).greeting('Quartermaster')
      .addChoice('Start', b => b.customHook(start, { 0: new DialogNode('accepted', 'Accepted') }))
      .addChoice('Hand over', b => b.customHook(take, { 0: new DialogNode('taken', 'Delivered'), [-1]: new DialogNode('missing', 'Missing ore') }))
      .addChoice('Reward', b => b.customHook(complete, { 0: new DialogNode('rewarded', 'Reward saved'), 1: new DialogNode('refused', 'Reward refused') }));
    const questOnly = LuaEmitter.emit(build.build());
    assert.match(questOnly, /local function _questTake/);
    assert.doesNotMatch(questOnly, /local function _paidActivation/);
    assert.equal(questOnly.match(/local function _effectClaim\(/g)?.length, 1);
    const both = LuaEmitter.emit(new DialogBuilder({ name: 'combined', db }).greeting('Gate')
      .addChoice('Gate', b => b.paidActivateBlock(10, 0, 0, 0)).build());
    assert.match(both, /local function _paidActivation/);
    assert.equal(both.match(/local function _effectClaim\(/g)?.length, 1);
  });
});
import Blockly from 'blockly';
import { emitQuestEffects, emitQuestStore, QUEST_INVOCATION_BINDING, questIdentity, questInteger, questRewardAmounts } from '../src/db/QuestEffects.js';
import { QUEST_EFFECT_SCHEMAS } from '../src/db/SqlSchema.js';
import { HsqlState } from '../src/db/HsqlState.js';
import { validateHookDefinition } from '../src/core/HookContract.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';


import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


const reward = { QUEST_ID: 'delivery"é', OPERATION_ID: 'cargo', CREDITS: 20, ITEM: 424, COUNT: 2,
  NPC_ID: 'guild', REP_DELTA: 3, FLAG_NAME: 'paid', FLAG_VALUE: 'false', SUCCESS: 'Delivered' };
function workspaceFor(type: string, fields: object) {
  registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting',
    fields: { TEXT: 'Quests', PROJECT_ID: 'quest_test', MODULE_ID: 'main' }, inputs: { CHOICES: { block: {
      type: 'npc_choice', fields: { LABEL: 'Action' }, inputs: { ACTIONS: { block: { type, fields } } },
    } } } }] } }, workspace);
  return workspace;
}

describe('Journaled quest authoring and import', () => {
  it('preserves a journaled handover and refuses invalid invocation or arguments', () => {
    const workspace = workspaceFor('npc_take_item', { QUEST_ID: 'delivery"é', OPERATION_ID: 'handover',
      ITEM_TYPE: 488, COUNT: 3, STEP: 2 });
    try {
      for (let round = 0; round < 3; round++) {
        const source = generateWorkspaceLua(workspace, 'handover');
        assert.match(source, /CREATE CACHED TABLE IF NOT EXISTS \\"NPC_QUESTS\\"/);
        const imported = parseLuaToBlocklyState(source);
        workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
        const take = workspace.getBlocksByType('npc_take_item', false)[0];
        assert.equal(take.getFieldValue('QUEST_ID'), 'delivery"é');
        assert.equal(take.getFieldValue('OPERATION_ID'), 'handover');
        assert.equal(take.getFieldValue('STEP'), 2);
      }
      const take = workspace.getBlocksByType('npc_take_item', false)[0];
      take.setFieldValue('delivery', 'QUEST_ID');
      const source = generateWorkspaceLua(workspace, 'handover');
      const call = '_questTake(dialogObject, (...), "delivery", "handover", 488, 3, 2)';
      assert.ok(source.includes(call));
      for (const bad of ['_questTake(dialogObject)', call.replace('dialogObject', 'other'), call.replace('(...)', '1')]) {
        assert.throws(() => parseLuaToBlocklyState(source.replace(call, bad)), /UNSUPPORTED_QUEST_HANDOVER/);
      }
      assert.throws(() => parseLuaToBlocklyState(source.replace(call, call.replace(', 488,', ', 0,'))), /INVALID_ITEM_TYPE/);
      assert.throws(() => parseLuaToBlocklyState(source.replace('{' + QUEST_INVOCATION_BINDING + '}', '{"static"}')), /UNSUPPORTED_QUEST_INVOCATION/);
      take.setFieldValue('', 'OPERATION_ID');
      assert.throws(() => generateWorkspaceLua(workspace, 'missing operation'), /QUEST_IDENTITY_REQUIRED/);
      take.setFieldValue('handover', 'OPERATION_ID');
      take.setEnabled(false);
      assert.doesNotMatch(generateWorkspaceLua(workspace, 'disabled handover'), /CREATE CACHED TABLE IF NOT EXISTS npc_effect_/);
      assert.throws(() => validateHookDefinition({ funcName: '_questTake', body: ['return 0'] }), /reserved for economic runtime/);
    } finally { workspace.dispose(); }
  });
  it('requires explicit bounded identities and exact native reward amounts', () => {
    assert.equal(questIdentity('é'.repeat(127) + 'a'), 'é'.repeat(127) + 'a');
    for (const value of [undefined, null, 1, '', 'é'.repeat(128)]) assert.throws(() => questIdentity(value), /QUEST_IDENTITY_REQUIRED/);
    assert.equal(questInteger('0', 0, 1), 0); assert.equal(questInteger('-1', -1, 1), -1);
    assert.equal(questInteger(1, 0, 1), 1);
    for (const value of [undefined, true, '1; effect()', '1.0', NaN, Infinity, 0.1, -1, 2, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => questInteger(value, 0, 1), /INVALID_QUEST_NUMBER/);
    }
    assert.deepEqual(questRewardAmounts(0, 0, 0), { credits: 0, item: 0, count: 0 });
    assert.deepEqual(questRewardAmounts(Number.MAX_SAFE_INTEGER, 32767, 2147483647),
      { credits: Number.MAX_SAFE_INTEGER, item: 32767, count: 2147483647 });
    for (const [item, count] of [[0, 1], [1, 0]]) assert.throws(() => questRewardAmounts(0, item, count), /INCOMPLETE_QUEST_ITEM_REWARD/);
    for (const table of Object.keys(QUEST_EFFECT_SCHEMAS)) assert.throws(() => new HsqlState({ projectId: 'test', moduleId: 'main' })
      .defineTable(table, { player: 'TEXT PRIMARY KEY' }), /RESERVED/);
    for (const funcName of ['_questInteger', '_questPart', '_questCurrent', '_questBind', '_questHandle', '_questFailure', '_questChange', '_questReward']) {
      assert.throws(() => validateHookDefinition({ funcName, body: ['return 0'] }), /reserved for economic runtime/);
    }
    const source = emitQuestEffects();
    assert.equal(source, emitQuestEffects());
    assert.ok(emitQuestStore().indexOf('INCOMPLETE_QUEST_CONTRACT') < emitQuestStore().indexOf('CREATE CACHED TABLE'));
  });

  it('does not assign a legacy reward to an invented quest or operation', () => {
    const workspace = workspaceFor('npc_quest_reward', {});
    try {
      const block = workspace.getBlocksByType('npc_quest_reward', false)[0];
      assert.equal(block.getFieldValue('QUEST_ID'), ''); assert.equal(block.getFieldValue('OPERATION_ID'), '');
      assert.throws(() => generateWorkspaceLua(workspace, 'legacy'), /QUEST_IDENTITY_REQUIRED/);
      block.setFieldValue('delivery', 'QUEST_ID');
      assert.throws(() => generateWorkspaceLua(workspace, 'legacy'), /QUEST_IDENTITY_REQUIRED/);
      block.setFieldValue('cargo', 'OPERATION_ID');
      assert.doesNotThrow(() => generateWorkspaceLua(workspace, 'identified'));
      block.setFieldValue('1', 'REP_DELTA'); block.setFieldValue('', 'NPC_ID');
      assert.throws(() => generateWorkspaceLua(workspace, 'missing reputation'), /QUEST_IDENTITY_REQUIRED/);
      block.setFieldValue('0', 'REP_DELTA');
      const original = block.getFieldValue.bind(block);
      block.getFieldValue = name => name === 'FLAG_VALUE' ? 'unknown' : original(name);
      assert.throws(() => generateWorkspaceLua(workspace, 'invalid flag'), /INVALID_QUEST_BOOLEAN/);
    } finally { workspace.dispose(); }
  });

  it('preserves refusal and success continuations, stable identities and literal fields through Blockly reloads', () => {
    for (const type of ['npc_quest_reward', 'npc_quest_complete']) {
      const fields = type === 'npc_quest_reward' ? reward : { QUEST_ID: reward.QUEST_ID, REWARD_CREDITS: 20, REWARD_ITEM: 424, REWARD_COUNT: 2 };
      const workspace = workspaceFor(type, fields);
      try {
        const block = workspace.getBlocksByType(type, false)[0];
        const refusal = workspace.newBlock('npc_memory_increment'); refusal.setFieldValue('refused', 'KEY');
        block.getInput('FAIL')!.connection!.connect(refusal.previousConnection!);
        const success = workspace.newBlock('npc_memory_increment'); success.setFieldValue('accepted', 'KEY');
        block.nextConnection!.connect(success.previousConnection!);
        for (let pass = 0; pass < 3; pass++) {
          const source = generateWorkspaceLua(workspace, 'quests');
          assert.deepEqual(generationContext.state.nodes.find(node => node.hook?.startsWith(type === 'npc_quest_reward' ? 'questRewardHook_' : 'questCompleteHook_'))!.hookArguments, [QUEST_INVOCATION_BINDING]);
          const imported = parseLuaToBlocklyState(source);
          workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
          const restored = workspace.getBlocksByType(type, false)[0];
          for (const [key, value] of Object.entries(fields)) assert.equal(restored.getFieldValue(key), value);
          assert.equal(restored.getInputTargetBlock('FAIL')!.getFieldValue('KEY'), 'refused');
          assert.equal(restored.getNextBlock()!.getFieldValue('KEY'), 'accepted');
        }
        if (type === 'npc_quest_reward') {
          const source = generateWorkspaceLua(workspace, 'title');
          assert.throws(() => parseLuaToBlocklyState(source.replace(/-- NPCC_QUEST_REWARD_SUCCESS_V1[^\n]+/, '')), /UNSUPPORTED_QUEST_REWARD_TITLE/);
        }
      } finally { workspace.dispose(); }
    }
  });

  it('rejects forged invocation bindings, malformed helper calls and unrepresented completion payloads', () => {
    const workspace = workspaceFor('npc_quest_complete', { QUEST_ID: 'delivery', REWARD_CREDITS: 20, REWARD_ITEM: 424, REWARD_COUNT: 2 });
    try {
      const source = generateWorkspaceLua(workspace, 'complete');
      const original = '_questReward(dialogObject, (...), "delivery", "complete", true, 20, 424, 2, "", 0, "", true)';
      assert.ok(source.includes(original));
      for (const replacement of [
        original.replace('dialogObject,', 'other,'), original.replace('(...),', 'nil,'), original.replace(', true, 20', ', nil, 20'),
        original.replace(', "", true)', ', "", nil)'), original.replace('"delivery"', 'questVariable'),
        original.replace('"complete"', '"another"'), original.replace('2, "",', '2, "guild",'),
        original.replace(', 0, "",', ', 1, "",'), original.replace(', "", true)', ', "flag", true)'),
        original.replace(', "", true)', ', "", false)'), original.replace(', "", true)', ')'),
      ]) assert.throws(() => parseLuaToBlocklyState(source.replace(original, replacement)), /UNSUPPORTED_QUEST_/);
      for (const binding of ['{}', '{"static"}', '{"a", "b"}']) {
        assert.throws(() => parseLuaToBlocklyState(source.replace('{' + QUEST_INVOCATION_BINDING + '}', binding)), /UNSUPPORTED_QUEST_INVOCATION/);
      }
      for (const codes of [[0], [1, 2], [0, 2]]) {
        generateWorkspaceLua(workspace, 'bad routing');
        const node = generationContext.state.nodes.find(node => node.hook?.startsWith('questCompleteHook_'))!;
        node.reactions = codes.map(code => ({ code, target: node.reactions[0].target }));
        if (codes.includes(2)) {
          assert.throws(() => generationContext.emitLua('bad routing', { projectId: 'quest_test', moduleId: 'main' }),
            (error: Error & { diagnostics: { code: string; property: string }[] }) =>
              error.diagnostics.some(diagnostic => diagnostic.code === 'INCOMPLETE_ACTION_RESULTS' && diagnostic.property === 'reactions'));
        } else {
          const changed = generationContext.emitLua('bad routing', { projectId: 'quest_test', moduleId: 'main' });
          assert.throws(() => parseLuaToBlocklyState(changed), /UNSUPPORTED_QUEST_RESULTS/);
        }
      }
    } finally { workspace.dispose(); }
    const start = workspaceFor('npc_quest_start', { QUEST_ID: 'delivery', STEP: 0 });
    try {
      const source = generateWorkspaceLua(start, 'start');
      const original = '_questChange(dialogObject, (...), "delivery", "start", 0)';
      for (const replacement of [original.replace('dialogObject,', 'other,'), original.replace('(...),', 'nil,'),
        original.replace(', 0)', ')'), original.replace('"start"', '"unknown"')]) {
        assert.throws(() => parseLuaToBlocklyState(source.replace(original, replacement)), /UNSUPPORTED_QUEST_CHANGE/);
      }
    } finally { start.dispose(); }
  });

  it('retains legacy unjournaled mutations as blocked imports rather than silently certifying them', () => {
    for (const [type, statement] of [
      ['npc_quest_start', '_questSet(player, "delivery", "active", 0)'],
      ['npc_quest_set_step', '_questSet(player, "delivery", "active", 0)'],
      ['npc_quest_fail', '_questSet(player, "delivery", "failed", 0)'],
    ]) {
      const workspace = workspaceFor(type, { QUEST_ID: 'delivery', ...(type === 'npc_quest_fail' ? {} : { STEP: 0 }) });
      try {
        const source = generateWorkspaceLua(workspace, 'legacy').replace(/return _questChange\(dialogObject, \(\.\.\.\), "delivery", "(?:start|step|fail)", 0\)/,
          statement + '\nreturn 0');
        const imported = parseLuaToBlocklyState(source);
        assert.equal(imported.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.type, type);
        workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
        assert.throws(() => generateWorkspaceLua(workspace, 'unsafe legacy'), /IMPORT_CONVERSION_BLOCKED/);
      } finally { workspace.dispose(); }
    }
  });
});
