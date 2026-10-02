import assert from 'node:assert/strict';
import { DialogNode } from '../src/core/DialogNode.js';
import { ScriptDefinition } from '../src/core/ScriptDefinition.js';
import { LuaEmitter } from '../src/emitter/LuaEmitter.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';



import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }


function adapter(data: any): any {
  return { type: data.type, data: data.data,
    getFieldValue: (key: string) => data.fields[key],
    getInputTargetBlock: (key: string) => data.inputs?.[key] ? adapter(data.inputs[key].block) : null,
    getNextBlock: () => data.next ? adapter(data.next.block) : null,
    getResultCodes: () => data.extraState?.resultCodes,
  };
}

describe('Custom hook import preservation', () => {
  it('retains a shared body, line comments, formal names and independent bound values after regeneration', () => {
    const source = new ScriptDefinition({ name: 'custom-arguments' });
    const root = new DialogNode('root', 'Root');
    const body = ['-- a comment must not swallow the next statement', 'probe_seen = value', 'return probe_result'];
    for (const [name, value] of [['first', '11'], ['second', '22']]) {
      const action = new DialogNode(name, name, 1).setHook({ funcName: 'shared', body, parameterNames: ['value'], params: [value] });
      action.addReaction(0, new DialogNode(name + '_yes', name + ' yes')).addReaction(-1, new DialogNode(name + '_no', name + ' no'));
      root.addChoice(name, action);
    }
    source.root = root;
    const greeting = parseLuaToBlocklyState(LuaEmitter.emit(source)).blocks.blocks[0];
    const first = greeting.inputs.CHOICES.block.inputs.ACTIONS.block;
    const second = greeting.inputs.CHOICES.block.next.block.inputs.ACTIONS.block;
    assert.equal(first.fields.BODY, body.join('\n  '));
    assert.deepEqual(JSON.parse(first.data).parameterNames, ['value']);
    assert.deepEqual(JSON.parse(first.data).hookArguments, ['11']);
    assert.deepEqual(JSON.parse(second.data).hookArguments, ['22']);
    resetState();
    generationContext.processGreeting(adapter(greeting));
    assert.equal(generationContext.state.hooks.size, 1);
    const lua = generationContext.emitLua('custom-regenerated');
    assert.match(lua, /function shared\(dialogObject, value\)/);
    assert.match(lua, /"__npc_result_1", \{11\}/);
    assert.match(lua, /"__npc_result_2", \{22\}/);
    assert.match(lua, /-- a comment must not swallow the next statement\n  probe_seen = value\n  return probe_result/);
    assert.deepEqual(generationContext.state.nodes.filter(node => node.hook === 'shared').map(node => [node.text, node.ms]), [['first', 1], ['second', 1]]);
    assert.deepEqual(generationContext.state.nodes.filter(node => node.text.endsWith(' yes') || node.text.endsWith(' no')).map(node => node.text), ['first yes', 'first no', 'second yes', 'second no']);
  });

  it('does not replace an empty custom body with invented success', () => {
    const lua = '\nfunction empty(dialogObject)\n\nend\nfunction create(dialogObject, bindings)\nlocal root = luajava.newInstance(TextEntry, "Root", 1)\nlocal action = luajava.newInstance(TextEntry, "Action", 1)\nlocal hook = luajava.newInstance(HookLua, "empty", {})\nfactory:setRootEntry(root)\nroot:add(action, "Run")\naction:setHook(hook)\nend';
    const greeting = parseLuaToBlocklyState(lua).blocks.blocks[0];
    assert.equal(greeting.inputs.CHOICES.block.inputs.ACTIONS.block.fields.BODY, '');
    resetState();
    generationContext.processGreeting(adapter(greeting));
    assert.deepEqual(generationContext.state.hooks.get('empty').body, ['-- NPCC_CUSTOM_HOOK_V1', '']);
    assert.throws(() => generationContext.emitLua('missing-results'), /HOOK_WITHOUT_REACTIONS/);
    assert.throws(() => parseLuaToBlocklyState(lua.replace('empty(dialogObject)', 'empty(dialogObject, first, ...)')), /Unsupported mixed variadic hook signature/);
  });

  it('generates connected conversation-state continuations and rejects unknown information types', () => {
    resetState();
    const legacy = generationContext.getNode(generationContext.processActionBlock(adapter({ type: 'npc_custom_hook', fields: { NAME: 'legacy', BODY: 'return 0' } }), 'root'));
    assert.deepEqual(legacy.reactions.map(reaction => [reaction.code, generationContext.getNode(reaction.target).text]), [[0, 'Done!'], [-1, 'Something went wrong.']]);
    const action = generationContext.getNode(generationContext.processActionBlock(adapter({ type: 'npc_set_conv_state', fields: { STATE: 'done' }, next: {
      block: { type: 'npc_say', fields: { TEXT: 'Next', MS: 1 } },
    } }), 'root'));
    assert.equal(generationContext.getNode(action.reactions[0].target).text, 'Next');
    const info = generationContext.getNode(generationContext.processActionBlock(adapter({ type: 'npc_get_info', fields: { INFO_TYPE: 'credits' } }), 'root'));
    assert.equal(info.text, 'Reading value...');
    assert.equal(generationContext.getNode(info.reactions[0].target).hook, null);
    const body = generationContext.state.hooks.get(info.hook).body.join('\n');
    assert.match(body, /local value = ps:getCredits\(\)/);
    assert.match(body, /INVALID_NATIVE_OBSERVATION/);
    assert.match(body, /LIVE_VALUE_PLAYER_UNAVAILABLE/);
    assert.throws(() => generationContext.processActionBlock(adapter({ type: 'npc_get_info', fields: { INFO_TYPE: 'invented' } }), 'root'), /Unsupported player information type/);
  });
});
