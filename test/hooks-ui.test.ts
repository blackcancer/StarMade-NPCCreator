/** @fileoverview UI hook definition, attachment and import regressions. */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'mocha';
import { _state, resetState } from '../ui/src/generator/state.js';
import { getNode, makeNode, registerHook, processChoices } from '../ui/src/generator/core.js';
import { registerHook as registerLegacyHook } from '../ui/src/generator/helpers.js';
import { emitLua } from '../ui/src/generator/emitter.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';

function twoAttachments() {
  const root = makeNode('Root');
  _state.rootVar = root;
  const first = getNode(makeNode('First'));
  const second = getNode(makeNode('Second'));
  for (const [node, label] of [[first, 'A'], [second, 'B']] as const) {
    node.hook = 'shared';
    node.reactions = [
      { code: 0, target: makeNode(label + ' success') },
      { code: -1, target: makeNode(label + ' failure') },
    ];
    getNode(root).choices.push({ label, targetVarName: node.varName });
  }
  return { first, second };
}

describe('UI hook definitions and independent attachments', () => {
  beforeEach(resetState);

  it('emits one function and a separate descriptor/reaction map for each node', () => {
    registerHook('shared', ['return 0']);
    const { first, second } = twoAttachments();
    const lua = emitLua('independent');
    assert.equal([...lua.matchAll(/^function shared\(/gm)].length, 1);
    assert.deepEqual([...lua.matchAll(/local (hook_instance_\d+) = luajava.newInstance\(HookLua, "__npc_result_\d+", \{\}\)/g)].map((match) => match[1]), ['hook_instance_1', 'hook_instance_2']);
    assert.ok(lua.includes(`${first.varName}:setHook(hook_instance_1)`));
    assert.ok(lua.includes(`${second.varName}:setHook(hook_instance_2)`));
    assert.ok(lua.includes(`${first.varName}:addReaction(hook_instance_1, 0, ${first.reactions[0].target})`));
    assert.ok(lua.includes(`${first.varName}:addReaction(hook_instance_1, -1, ${first.reactions[1].target})`));
    assert.ok(lua.includes(`${second.varName}:addReaction(hook_instance_2, 0, ${second.reactions[0].target})`));
    assert.ok(lua.includes(`${second.varName}:addReaction(hook_instance_2, -1, ${second.reactions[1].target})`));
    assert.equal(emitLua('independent'), lua, 'emission must not consume an instance counter');
  });

  it('keeps formal names separate from per-node argument expressions', () => {
    registerHook('shared', ['return value'], { parameterNames: ['value'] });
    const { first, second } = twoAttachments();
    first.hookArguments = ['11'];
    second.hookArguments = ['22'];
    const lua = emitLua('bound');
    assert.match(lua, /^function shared\(dialogObject, value\)$/m);
    assert.match(lua, /hook_instance_1 = .*"__npc_result_1", \{11\}\)/);
    assert.match(lua, /hook_instance_2 = .*"__npc_result_2", \{22\}\)/);
    assert.doesNotMatch(lua, /function shared\(dialogObject, (11|22)\)/);
  });

  it('uses variadic legacy definitions and exact explicitly empty formals', () => {
    registerHook('shared', ['return 0']);
    const { first } = twoAttachments();
    first.hookArguments = ['7', 'true'];
    assert.match(emitLua('variadic'), /^function shared\(dialogObject, \.\.\.\)$/m);
    resetState();
    registerHook('shared', ['return 0'], { parameterNames: [] });
    twoAttachments();
    assert.match(emitLua('zero'), /^function shared\(dialogObject\)$/m);
  });

  it('deduplicates compatible definitions but rejects differing bodies and formals', () => {
    registerHook('shared', ['return value'], { parameterNames: ['value'] });
    registerHook('shared', ['return value'], { parameterNames: ['value'] });
    assert.equal(_state.hooks.size, 1);
    assert.throws(() => registerHook('shared', ['return -1'], { parameterNames: ['value'] }));
    assert.throws(() => registerHook('shared', ['return value'], { parameterNames: ['other'] }));
    assert.throws(() => registerHook('shared', ['return value']));
    assert.deepEqual(_state.hooks.get('shared').body, ['return value']);
  });

  it('applies the same conflict rules to legacy helper registrations', () => {
    registerLegacyHook('shared', ['return 0']);
    registerHook('shared', ['return 0']);
    assert.throws(() => registerHook('shared', ['return -1']));
    assert.throws(() => registerLegacyHook('shared', ['return -1']));
    _state.hooks.set('legacy', ['return 0']);
    registerHook('legacy', ['return 0']);
    assert.throws(() => registerHook('legacy', ['return -1']));
    registerLegacyHook('named', ['return value'], { parameterNames: ['value'] });
    assert.throws(() => registerLegacyHook('named', ['return value'], { parameterNames: [] }));
  });

  it('rejects unsafe names, malformed arguments and missing definitions before emission', () => {
    assert.throws(() => registerHook('a-b', ['return 0']));
    assert.throws(() => registerHook('create', ['return 0']));
    assert.throws(() => registerHook('while', ['return 0']));
    assert.throws(() => registerHook('shared', []));
    assert.throws(() => registerHook('shared', ['return 0'], { parameterNames: ['dialogObject'] }));
    const { first } = twoAttachments();
    assert.throws(() => emitLua('missing'));
    registerHook('shared', ['return value'], { parameterNames: ['value'] });
    assert.throws(() => emitLua('arity'));
    first.hookArguments = [''];
    assert.throws(() => emitLua('empty-expression'));
    _state.hooks.set('shared', { body: ['return 0'], parameterNames: ['value', 'value'] });
    assert.throws(() => emitLua('mutated-definition'));
  });

  it('retains independent disabled attachments and round-trips their metadata', () => {
    registerHook('shared', ['return dialogObject:unhireConverationPartner();'], { disabled: true, comment: 'Shared documentation' });
    registerHook('shared', ['return dialogObject:unhireConverationPartner();'], { disabled: false });
    const { first, second } = twoAttachments();
    first.disabled = true;
    first.comment = 'Disabled action';
    second.comment = 'Active action';
    const lua = emitLua('metadata');
    assert.match(lua, /^function shared\(dialogObject, \.\.\.\)$/m);
    assert.match(lua, /-- \[DISABLED\] local hook_instance_1 =/);
    assert.match(lua, /^  local hook_instance_2 =/m);
    assert.ok(lua.includes(`-- [DISABLED] ${first.varName}:setHook(hook_instance_1)`));
    assert.ok(lua.includes(`${second.varName}:setHook(hook_instance_2)`));
    const parsed = parseLuaToBlocklyState(lua);
    const firstChoice = parsed.blocks.blocks[0].inputs.CHOICES.block;
    const firstAction = firstChoice.inputs.ACTIONS.block;
    const secondAction = firstChoice.next.block.inputs.ACTIONS.block;
    assert.equal(firstAction.type, 'npc_unhire');
    assert.equal(firstAction.enabled, false);
    assert.equal(firstAction.extraState.comment, 'Disabled action');
    assert.equal(secondAction.type, 'npc_unhire');
    assert.notEqual(secondAction.enabled, false);
    assert.equal(secondAction.extraState.comment, 'Active action');
    assert.equal(firstAction.inputs.SUCCESS.block.fields.TEXT, 'A success');
    assert.equal(secondAction.inputs.SUCCESS.block.fields.TEXT, 'B success');
    assert.deepEqual(JSON.parse(firstAction.data).reactions.map(({ code, text }) => [code, text]), [[0, 'A success'], [-1, 'A failure']]);
    assert.deepEqual(JSON.parse(secondAction.data).reactions.map(({ code, text }) => [code, text]), [[0, 'B success'], [-1, 'B failure']]);
  });

  it('imports distinct bound values from descriptors sharing the same function', () => {
    registerHook('shared', ['return dialogObject:giveType(typeId, count);'], { parameterNames: ['typeId', 'count'] });
    const { first, second } = twoAttachments();
    first.hookArguments = ['424', '2'];
    second.hookArguments = ['500', '3'];
    const parsed = parseLuaToBlocklyState(emitLua('bound-import'));
    const choice = parsed.blocks.blocks[0].inputs.CHOICES.block;
    assert.deepEqual(choice.inputs.ACTIONS.block.fields, { TYPE_ID: 424, COUNT: 2 });
    assert.deepEqual(choice.next.block.inputs.ACTIONS.block.fields, { TYPE_ID: 500, COUNT: 3 });
  });

  it('restores disabled traversal state after rejecting an invalid hook', () => {
    const end = () => null;
    const invalid = { type: 'npc_custom_hook', getFieldValue: () => 'invalid-name' };
    const choice = { type: 'npc_choice', isEnabled: () => false, getFieldValue: () => 'Disabled', getInputTargetBlock: () => invalid, getNextBlock: end };
    assert.throws(() => processChoices({ getInputTargetBlock: () => choice }, 'CHOICES', 'root'), /Invalid Lua identifier/);
    resetState();
    const empty = { type: 'npc_choice', getFieldValue: () => 'Empty', getInputTargetBlock: end, getNextBlock: end };
    const emptyChoices = processChoices({ getInputTargetBlock: () => empty }, 'CHOICES', 'root');
    assert.equal(getNode(emptyChoices[0].targetVarName).disabled, false);
    const action = { type: 'npc_unhire', getInputTargetBlock: end };
    const active = { type: 'npc_choice', getFieldValue: () => 'Active', getInputTargetBlock: () => action, getNextBlock: end };
    const choices = processChoices({ getInputTargetBlock: () => active }, 'CHOICES', 'root');
    assert.equal(getNode(choices[0].targetVarName).disabled, false);
  });
});
