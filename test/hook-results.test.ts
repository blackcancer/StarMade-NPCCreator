/** @fileoverview Per-attachment native result guards and lossless import tests. */
import assert from 'node:assert/strict';
import { describe, it } from 'mocha';
import { DialogNode } from '../src/core/DialogNode.js';
import { ScriptDefinition } from '../src/core/ScriptDefinition.js';
import { LuaEmitter } from '../src/emitter/LuaEmitter.js';



import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }


function api() {
  const script = new ScriptDefinition({ name: 'result-policy' });
  script.root = new DialogNode('root', 'Root');
  for (const [id, code] of [['first', 0], ['second', -7]] as const) {
    const action = new DialogNode(id, id).setHook({ funcName: 'shared', parameterNames: ['value'], params: ['11'], body: ['return value'] });
    action.addReaction(code, new DialogNode(id + '_end', 'End'));
    script.root.addChoice(id, action);
  }
  return script;
}

function ui() {
  resetState();
  generationContext.state.rootVar = generationContext.makeNode('Root');
  generationContext.registerHook('shared', ['return value'], { parameterNames: ['value'] });
  for (const code of [0, -7]) {
    const action = generationContext.getNode(generationContext.makeNode('Action'));
    action.hook = 'shared'; action.hookArguments = ['11'];
    action.reactions.push({ code, target: generationContext.makeNode('End') });
    generationContext.getNode(generationContext.state.rootVar).choices.push({ label: 'Action', targetVarName: action.varName });
  }
}

describe('Native hook result policy', () => {
  it('guards each API/UI attachment with its own exact reaction set', () => {
    ui();
    for (const lua of [LuaEmitter.emit(api()), generationContext.emitLua('policy')]) {
      assert.match(lua, /function __npc_result_1\(dialogObject, \.\.\.\)/);
      assert.match(lua, /local _ok, _result = pcall\(shared, dialogObject, \.\.\.\)/);
      assert.match(lua, /type\(_result\) ~= "number" or not \(_result == 0\)/);
      assert.match(lua, /type\(_result\) ~= "number" or not \(_result == -7\)/);
      assert.match(lua, /"__npc_result_1", \{11\}/);
      assert.match(lua, /"__npc_result_2", \{11\}/);
      assert.match(lua, /HOOK_EXECUTION_FAILED:shared/);
      assert.match(lua, /HOOK_RESULT_UNMAPPED:shared/);
      assert.equal(lua.match(/^function shared\(/gm)!.length, 1);
    }
  });

  it('rejects an active hook without reactions before effects can execute', () => {
    const script = api(); script.root!.choices[0].target.reactions.length = 0;
    assert.throws(() => LuaEmitter.emit(script), /HOOK_WITHOUT_REACTIONS/);
    ui(); generationContext.state.nodes.find(node => node.hook).reactions.length = 0;
    assert.throws(() => generationContext.emitLua('invalid'), /HOOK_WITHOUT_REACTIONS/);
  });

  it('imports only intact generated guards and preserves the original custom body', () => {
    const lua = LuaEmitter.emit(api());
    const action = parseLuaToBlocklyState(lua).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
    assert.equal(action.type, 'npc_custom_hook');
    assert.equal(action.fields.BODY, 'return value');
    assert.throws(() => parseLuaToBlocklyState(lua.replace('_result == 0', '_result == 1')), /Invalid imported result guard/);
    assert.throws(() => parseLuaToBlocklyState(lua.replace('pcall(shared,', 'pcall(missing,')), /Invalid imported result guard/);
    assert.throws(() => parseLuaToBlocklyState(lua.replace('local _ok, _result = pcall', 'local broken = pcall')), /Invalid imported result guard/);
    assert.throws(() => parseLuaToBlocklyState(lua.replace('pcall(shared,', 'pcall(__npc_result_2,')), /Invalid imported result guard/);
    assert.throws(() => parseLuaToBlocklyState(lua.replace('first:addReaction(hook_instance_1, 0, first_end)', '')), /Invalid imported result guard/);
    assert.throws(() => parseLuaToBlocklyState(lua.replace('function __npc_result_1(dialogObject, ...)', 'function __npc_result_1(dialogObject, value)')), /Invalid imported result guard/);
    assert.throws(() => parseLuaToBlocklyState(lua.replace('function shared(dialogObject, value)', 'function shared(dialogObject, first, second)')), /guarded hook argument count/);
  });

  it('wires notification continuation or an explicit terminal acknowledgement', () => {
    resetState();
    const next = { type: 'npc_say', getFieldValue: (key: string) => ({ TEXT: 'Next', MS: 1 })[key], getNextBlock: () => null };
    for (const following of [null, next]) {
      const action = generationContext.getNode(generationContext.processActionBlock({ type: 'npc_send_message', getFieldValue: () => null, getNextBlock: () => following }, 'root'));
      assert.equal(action.reactions.length, 1);
      assert.equal(action.reactions[0].code, 0);
      assert.equal(generationContext.getNode(action.reactions[0].target).text, following === next ? 'Next' : 'Message processed.');
    }
    assert.throws(() => generationContext.processActionBlock({ type: 'npc_send_message', getFieldValue: () => null, getNextBlock: () => ({ type: 'unknown' }) }, 'root'), /Unsupported notification continuation/);
  });
});
