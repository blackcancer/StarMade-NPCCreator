import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { DialogNode } from '../src/core/DialogNode.js';
import { ScriptDefinition } from '../src/core/ScriptDefinition.js';
import { Hooks } from '../src/core/Hook.js';
import { LuaEmitter } from '../src/emitter/LuaEmitter.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { campaignProjectFixture } from './campaign-fixtures.js';


import { BINARY_RESULT_TYPES, EXACT_RESULT_TYPES, explicitResultReactions, nativeResultCodes, resultInput, validateResultCodes } from '../ui/src/resultRoutes.js';
import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function generateWorkspaceLua(workspace, name, context?) {
  const { lua, state } = compileForContext(workspace, name, context);
  generationContext = createGenerator(state);
  return lua;
}


const cases = [
  ['npc_activate_block', Hooks.activateBlock(1, -2, 3, false), [0, 1, -1]],
  ['npc_activate_block', Hooks.activateBlockSwitch(1, -2, 3), [0, -1]],
  ['npc_move_to', Hooks.moveTo(1, -2, 3), [-1]],
  ['npc_give_gravity', Hooks.giveGravity(false), [0, 1, -1]],
  ['npc_destroy_ship', Hooks.destroyShip('ENTITY_SHIP_fixture'), [1, -1]],
  ['npc_call_tutorial', Hooks.callTutorial('intro'), [0]],
  ['npc_custom_hook', { funcName: 'customResults', body: ['return probe_result'] }, [-2147483648, -1, 0, 7, 2147483647]],
] as const;

function fixture(definition: any, codes: readonly number[]) {
  // Construct historical Lua without the new export policy marker. The import
  // must preserve its authored graph, then current export must refuse it.
  const { unsupportedNative, ...historicalDefinition } = definition;
  const script = new ScriptDefinition({ name: 'result-import' });
  const action = new DialogNode('action', 'Authored wait', 0).setHook(historicalDefinition);
  for (const [index, code] of codes.entries()) action.addReaction(code, new DialogNode('result' + index, 'Result ' + code, index));
  script.root = new DialogNode('root', 'Root').addChoice('Run', action);
  return { script, action };
}
const importedAction = (state: any) => state.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;

describe('Exact native and custom result import', () => {
  it('preserves historical result subsets, requires independent central authority and refuses partial central results', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      for (const type of EXACT_RESULT_TYPES) {
        if (cases.some(([covered]) => covered === type)) continue;
        workspace.clear();
        const action: any = { type };
        // Historical partial-result profiles remain importable. Newly authored
        // typed predicates require both outcomes (dialogue-blockly-conditions).
        action.data = JSON.stringify({ conditionProfile: 'legacy-v1' });
        if (type === 'npc_hire') action.fields = { PRICE: 0 };
        Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Root', PROJECT_ID: 'subset', MODULE_ID: 'main' }, inputs: {
          CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Run' }, inputs: { ACTIONS: { block: action } } } },
        } }] } }, workspace);
        const original = Blockly.serialization.workspaces.save(workspace);
        if (type === 'npc_campaign_transition') {
          // Unlike historical partial-result actions, this closed central
          // contract requires both outcomes and the complete project. An
          // standalone Lua receipt must not supply its own project authority.
          assert.throws(() => generateWorkspaceLua(workspace, 'subset'), /WORKSPACE_CAMPAIGN_CONTEXT_REQUIRED/);
          const project = campaignProjectFixture(), context = { project, dialogueId: 'dialogue-recruiter' };
          const greeting = workspace.getBlocksByType('npc_greeting', false)[0], central = workspace.getBlocksByType(type, false)[0];
          greeting.setFieldValue('campaign', 'PROJECT_ID'); greeting.setFieldValue('recruiter', 'MODULE_ID');
          central.setFieldValue('delivery-quest', 'QUEST_REF'); central.setFieldValue('accept', 'TRANSITION_REF');
          const lua = generateWorkspaceLua(workspace, 'subset', context);
          assert.deepEqual(generationContext.state.nodes.find(node => node.action).reactions.map(reaction => reaction.code), [0, 1]);
          assert.throws(() => parseLuaToBlocklyState(lua), /WORKSPACE_CAMPAIGN_CONTEXT_REQUIRED/);
          const parsed = parseLuaToBlocklyState(lua, context);
          assert.deepEqual(parsed.npcImport.issues, []);
          assert.equal(importedAction(parsed).type, 'npc_campaign_transition');
          assert.deepEqual(importedAction(parsed).fields, { QUEST_REF: 'delivery-quest', TRANSITION_REF: 'accept' });
          assert.deepEqual(importedAction(parsed).extraState.resultCodes, [0, 1]);
          const complete = Blockly.serialization.workspaces.save(workspace);
          for (const code of [0, 1]) {
            workspace.clear(); Blockly.serialization.workspaces.load(complete, workspace);
            const block = workspace.getBlocksByType(type, false)[0]; block.loadExtraState({ resultCodes: [code] });
            const child = workspace.newBlock('npc_say'); child.setFieldValue('Central result ' + code, 'TEXT');
            block.getInput(resultInput(type, code)).connection.connect(child.previousConnection);
            const json = Blockly.serialization.workspaces.save(workspace);
            workspace.clear(); Blockly.serialization.workspaces.load(json, workspace);
            assert.deepEqual(workspace.getBlocksByType(type, false)[0].getResultCodes(), [code]);
            assert.throws(() => generateWorkspaceLua(workspace, 'subset', context), /INCOMPLETE_ACTION_RESULTS/);
          }
          continue;
        }
        generateWorkspaceLua(workspace, 'subset');
        const originalNode = generationContext.state.nodes.find(node => node.varName === generationContext.state.nodes.find(node => node.varName === generationContext.state.rootVar).choices[0].targetVarName);
        const expected = BINARY_RESULT_TYPES.has(type) ? [0, -1]
          : ({ npc_give_type: [0, -1], npc_give_meta_item: [0, -1, -2], npc_sell_item: [0, -1, -2], npc_hire: [0, -2, -3],
            npc_unhire: [0, -1], npc_spawn_crew: [0, -1, -2], npc_stock_sell: [0, 1], npc_daily_reward: [0, 1],
            npc_set_conv_state: [0, -1], npc_give_credits: [0, -1] })[type];
        assert.deepEqual(originalNode.reactions.map(reaction => reaction.code), expected, type);
        for (let mask = 1; mask < 2 ** expected.length; mask++) {
          const retained = expected.filter((code, index) => mask & (1 << index));
          workspace.clear(); Blockly.serialization.workspaces.load(original, workspace);
          generateWorkspaceLua(workspace, 'subset');
          const selected = generationContext.state.nodes.find(node => node.varName === originalNode.varName);
          selected.text = ''; selected.ms = 0;
          selected.reactions = selected.reactions.filter(reaction => retained.includes(reaction.code));
          const source = generationContext.emitLua('subset', { projectId: 'subset', moduleId: 'main' });
          let state = parseLuaToBlocklyState(source);
          for (let pass = 0; pass < 2; pass++) {
            assert.equal(importedAction(state).type, type, type);
            if (type === 'npc_set_conv_state' && retained.length === 1 && retained[0] === 0) {
              // The historical success-only setter owns its continuation via
              // linear next, not an invented explicit-result socket.
              assert.equal(importedAction(state).extraState, undefined);
              assert.equal(JSON.parse(importedAction(state).data).communicationProfile, 'legacy-v1');
              assert.equal(importedAction(state).next.block.fields.TEXT, 'State set.');
            } else assert.deepEqual(importedAction(state).extraState.resultCodes, retained, type);
            workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
            const recompiled = generateWorkspaceLua(workspace, 'subset');
            const root = generationContext.state.nodes.find(node => node.varName === generationContext.state.rootVar);
            const node = generationContext.state.nodes.find(node => node.varName === root.choices[0].targetVarName);
            assert.deepEqual(node.reactions.map(reaction => reaction.code), retained, type);
            assert.equal(node.text, '', type); assert.equal(node.ms, 0, type);
            state = parseLuaToBlocklyState(recompiled);
          }
        }
      }
    } finally { workspace.dispose(); }
  });
  for (const [type, definition, codes] of cases) it('retains all ' + definition.funcName + ' destinations after real Blockly reload', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      let state = parseLuaToBlocklyState(LuaEmitter.emit(fixture(definition, codes).script));
      for (let pass = 0; pass < 2; pass++) {
        const action = importedAction(state);
        assert.equal(action.type, type);
        assert.deepEqual(action.extraState.resultCodes, codes);
        workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
        const block = workspace.getBlocksByType(type, false)[0];
        assert.deepEqual(block.saveExtraState(), { resultCodes: codes });
        if (type === 'npc_call_tutorial') {
          assert.throws(() => generateWorkspaceLua(workspace, 'regenerated'), /UNSUPPORTED_NATIVE_TUTORIAL/);
          continue;
        }
        const source = generateWorkspaceLua(workspace, 'regenerated');
        const generated = generationContext.state.nodes.find(node => node.hook);
        assert.equal(generated.text, 'Authored wait'); assert.equal(generated.ms, 0);
        assert.deepEqual(generated.reactions.map(reaction => [reaction.code, generationContext.state.nodes.find(node => node.varName === reaction.target).text,
          generationContext.state.nodes.find(node => node.varName === reaction.target).ms]), codes.map((code, index) => [code, 'Result ' + code, index]));
        state = parseLuaToBlocklyState(source);
      }
    } finally { workspace.dispose(); }
  });

  it('does not fabricate absent native/custom result edges and rejects unknown native codes', () => {
    for (const [type, definition, codes] of cases) {
      const state = parseLuaToBlocklyState(LuaEmitter.emit(fixture(definition, [codes[0]]).script));
      assert.deepEqual(importedAction(state).extraState.resultCodes, [codes[0]]);
      if (type !== 'npc_custom_hook') {
        if ('action' in definition) assert.throws(() => LuaEmitter.emit(fixture(definition, [17]).script),
          (error: Error & { diagnostics: { code: string; property: string }[] }) =>
            error.diagnostics.some(diagnostic => diagnostic.code === 'INCOMPLETE_ACTION_RESULTS' && diagnostic.property === 'reactions'));
        else assert.throws(() => parseLuaToBlocklyState(LuaEmitter.emit(fixture(definition, [17]).script)), /UNSUPPORTED_NATIVE_RESULT/);
      }
    }
  });

  it('validates exact int32 result sets, bounds expansion and rejects duplicate or missing paths', () => {
    for (const codes of [null, {}, '0', [null], [true], ['1'], [NaN], [Infinity], [1.5], [-2147483649], [2147483648], [0, 0], Array(10001).fill(0)]) {
      assert.throws(() => validateResultCodes(codes), /INVALID_RESULT_CODES/);
    }
    const boundary = Array.from({ length: 10000 }, (_, code) => code);
    assert.deepEqual(validateResultCodes(boundary), boundary);
    assert.deepEqual(validateResultCodes([]), []);
    assert.throws(() => nativeResultCodes('__proto__'), /UNKNOWN_RESULT_ACTION/);
    assert.equal(resultInput('npc_destroy_ship', 17), 'RESULT_17');
    const block: any = { type: 'npc_move_to', getResultCodes: () => [-1], getNextBlock: () => null, getFieldValue: () => undefined };
    assert.throws(() => explicitResultReactions(block, 'parent', () => null), /MISSING_RESULT_ACTION/);
    block.getResultCodes = () => [0];
    assert.throws(() => explicitResultReactions(block, 'parent', () => 'child'), /UNSUPPORTED_NATIVE_RESULT/);
    block.getNextBlock = () => ({});
    assert.throws(() => explicitResultReactions(block, 'parent', () => 'child'), /AMBIGUOUS_RESULT_CONTINUATION/);
  });

  it('preserves result shapes in JSON and refuses to detach connected children during reshaping', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      for (const type of ['npc_custom_hook', 'npc_activate_block', 'npc_move_to', 'npc_give_gravity', 'npc_destroy_ship', 'npc_call_tutorial']) {
        const block = workspace.newBlock(type);
        assert.equal(block.saveExtraState(), null); assert.equal(block.getResultCodes(), undefined);
        assert.throws(() => block.loadExtraState(null), /INVALID_RESULT_CODES/);
        const child = workspace.newBlock('npc_say');
        if (block.nextConnection) block.nextConnection.connect(child.previousConnection);
        else block.getInput('SUCCESS').connection.connect(child.previousConnection);
        assert.throws(() => block.loadExtraState({ resultCodes: [0] }), /CONNECTED_RESULT_SHAPE/);
        assert.equal(child.getParent(), block);
        child.unplug(); child.dispose();
        block.loadExtraState({ resultCodes: [7, -1, 0] });
        assert.equal(block.nextConnection, null);
        const snapshot = block.saveExtraState(); snapshot.resultCodes.push(2);
        const codes = block.getResultCodes(); codes.pop();
        assert.deepEqual(block.getResultCodes(), [7, -1, 0]);
        assert.ok(block.getInput('RESULT_7'));
        block.loadExtraState({ resultCodes: [] });
        assert.deepEqual(block.saveExtraState(), { resultCodes: [] });
        assert.equal(block.getInput('RESULT_7'), null);
      }
      for (const type of ['npc_get_info', 'npc_set_conv_state', 'npc_cond_conv_state']) assert.equal(workspace.newBlock(type).type, type);
    } finally { workspace.dispose(); }
  });

  it('keeps unchanged neighboring block defaults and linear children in real Blockly JSON', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    const cases = [
      ['npc_quest_set_step', 'STEP', 2],
      ['npc_quest_objective', 'QUEST_ID', 'intro_delivery'], ['npc_quest_reward', 'CREDITS', 0],
      ['npc_quest_complete', 'REWARD_COUNT', 0], ['npc_quest_fail', 'QUEST_ID', 'intro_delivery'],
      ['npc_rep_reset', 'NPC_ID', 'trading_guild'], ['npc_stock_add', 'QTY', 1], ['npc_stock_reset', 'QTY', 10],
      ['npc_get_stock', 'TEXT', 'Available: %s'], ['npc_world_get', 'DEFAULT', ''], ['npc_get_world', 'DEFAULT', ''],
    ] as const;
    try {
      for (const [type, field, expected] of cases) {
        workspace.clear();
        const block = workspace.newBlock(type), child = workspace.newBlock('npc_say');
        assert.equal(block.getFieldValue(field), expected, type);
        child.setFieldValue('Preserved child', 'TEXT');
        block.nextConnection.connect(child.previousConnection);
        const state = Blockly.serialization.workspaces.save(workspace);
        workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
        const restored = workspace.getBlocksByType(type, false)[0];
        assert.equal(restored.getFieldValue(field), expected, type);
        assert.equal(restored.getNextBlock().getFieldValue('TEXT'), 'Preserved child', type);
      }
    } finally { workspace.dispose(); }
  });

  it('keeps authored custom hooks opaque even when their body resembles a built-in action', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      for (const body of ['', 'return dialogObject:moveTo(1, 2, 3)', '_memIncrement(player, "key", 1)\nreturn 7']) {
        workspace.clear();
        Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Root' }, inputs: {
          CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Run' }, inputs: { ACTIONS: { block: {
            type: 'npc_custom_hook', fields: { NAME: 'opaque', BODY: body }, extraState: { resultCodes: [7] },
            inputs: { RESULT_7: { block: { type: 'npc_say', fields: { TEXT: 'Seven' } } } },
          } } } } },
        } }] } }, workspace);
        const source = generateWorkspaceLua(workspace, 'opaque');
        for (const lineEnding of ['\n', '\r\n']) {
          const restored = importedAction(parseLuaToBlocklyState(source.replace(/\n/g, lineEnding)));
          assert.equal(restored.type, 'npc_custom_hook');
          assert.equal(restored.fields.BODY.replace(/\r\n/g, '\n').replace(/\n  /g, '\n'), body);
          assert.deepEqual(restored.extraState.resultCodes, [7]);
        }
      }
    } finally { workspace.dispose(); }
  });
});
