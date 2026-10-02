/** @fileoverview UI hook definition, attachment and import regressions. */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'mocha';




import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }


function twoAttachments() {
  const root = generationContext.makeNode('Root');
  generationContext.state.rootVar = root;
  const first = generationContext.getNode(generationContext.makeNode('First'));
  const second = generationContext.getNode(generationContext.makeNode('Second'));
  for (const [node, label] of [[first, 'A'], [second, 'B']] as const) {
    node.hook = 'shared';
    node.reactions = [
      { code: 0, target: generationContext.makeNode(label + ' success') },
      { code: -1, target: generationContext.makeNode(label + ' failure') },
    ];
    generationContext.getNode(root).choices.push({ label, targetVarName: node.varName });
  }
  return { first, second };
}

describe('UI hook definitions and independent attachments', () => {
  beforeEach(resetState);

  it('emits one function and a separate descriptor/reaction map for each node', () => {
    generationContext.registerHook('shared', ['return 0']);
    const { first, second } = twoAttachments();
    const lua = generationContext.emitLua('independent');
    assert.equal([...lua.matchAll(/^function shared\(/gm)].length, 1);
    assert.deepEqual([...lua.matchAll(/local (hook_instance_\d+) = luajava.newInstance\(HookLua, "__npc_result_\d+", \{\}\)/g)].map((match) => match[1]), ['hook_instance_1', 'hook_instance_2']);
    assert.ok(lua.includes(`${first.varName}:setHook(hook_instance_1)`));
    assert.ok(lua.includes(`${second.varName}:setHook(hook_instance_2)`));
    assert.ok(lua.includes(`${first.varName}:addReaction(hook_instance_1, 0, ${first.reactions[0].target})`));
    assert.ok(lua.includes(`${first.varName}:addReaction(hook_instance_1, -1, ${first.reactions[1].target})`));
    assert.ok(lua.includes(`${second.varName}:addReaction(hook_instance_2, 0, ${second.reactions[0].target})`));
    assert.ok(lua.includes(`${second.varName}:addReaction(hook_instance_2, -1, ${second.reactions[1].target})`));
    assert.equal(generationContext.emitLua('independent'), lua, 'emission must not consume an instance counter');
  });

  it('keeps formal names separate from per-node argument expressions', () => {
    generationContext.registerHook('shared', ['return value'], { parameterNames: ['value'] });
    const { first, second } = twoAttachments();
    first.hookArguments = ['11'];
    second.hookArguments = ['22'];
    const lua = generationContext.emitLua('bound');
    assert.match(lua, /^function shared\(dialogObject, value\)$/m);
    assert.match(lua, /hook_instance_1 = .*"__npc_result_1", \{11\}\)/);
    assert.match(lua, /hook_instance_2 = .*"__npc_result_2", \{22\}\)/);
    assert.doesNotMatch(lua, /function shared\(dialogObject, (11|22)\)/);
  });

  it('uses variadic legacy definitions and exact explicitly empty formals', () => {
    generationContext.registerHook('shared', ['return 0']);
    const { first } = twoAttachments();
    first.hookArguments = ['7', 'true'];
    assert.match(generationContext.emitLua('variadic'), /^function shared\(dialogObject, \.\.\.\)$/m);
    resetState();
    generationContext.registerHook('shared', ['return 0'], { parameterNames: [] });
    twoAttachments();
    assert.match(generationContext.emitLua('zero'), /^function shared\(dialogObject\)$/m);
  });

  it('deduplicates compatible definitions but rejects differing bodies and formals', () => {
    generationContext.registerHook('shared', ['return value'], { parameterNames: ['value'] });
    generationContext.registerHook('shared', ['return value'], { parameterNames: ['value'] });
    assert.equal(generationContext.state.hooks.size, 1);
    assert.throws(() => generationContext.registerHook('shared', ['return -1'], { parameterNames: ['value'] }));
    assert.throws(() => generationContext.registerHook('shared', ['return value'], { parameterNames: ['other'] }));
    assert.throws(() => generationContext.registerHook('shared', ['return value']));
    assert.deepEqual(generationContext.state.hooks.get('shared').body, ['return value']);
  });

  it('applies the same conflict rules to legacy helper registrations', () => {
    generationContext.helpers.registerHook('shared', ['return 0']);
    generationContext.registerHook('shared', ['return 0']);
    assert.throws(() => generationContext.registerHook('shared', ['return -1']));
    assert.throws(() => generationContext.helpers.registerHook('shared', ['return -1']));
    generationContext.state.hooks.set('legacy', ['return 0']);
    generationContext.registerHook('legacy', ['return 0']);
    assert.throws(() => generationContext.registerHook('legacy', ['return -1']));
    generationContext.helpers.registerHook('named', ['return value'], { parameterNames: ['value'] });
    assert.throws(() => generationContext.helpers.registerHook('named', ['return value'], { parameterNames: [] }));
  });

  it('rejects unsafe names, malformed arguments and missing definitions before emission', () => {
    assert.throws(() => generationContext.registerHook('a-b', ['return 0']));
    assert.throws(() => generationContext.registerHook('create', ['return 0']));
    assert.throws(() => generationContext.registerHook('while', ['return 0']));
    assert.throws(() => generationContext.registerHook('shared', []));
    assert.throws(() => generationContext.registerHook('shared', ['return 0'], { parameterNames: ['dialogObject'] }));
    const { first } = twoAttachments();
    assert.throws(() => generationContext.emitLua('missing'));
    generationContext.registerHook('shared', ['return value'], { parameterNames: ['value'] });
    assert.throws(() => generationContext.emitLua('arity'));
    first.hookArguments = [''];
    assert.throws(() => generationContext.emitLua('empty-expression'));
    generationContext.state.hooks.set('shared', { body: ['return 0'], parameterNames: ['value', 'value'] });
    assert.throws(() => generationContext.emitLua('mutated-definition'));
  });

  it('retains independent disabled attachments and round-trips their metadata', () => {
    generationContext.registerHook('shared', ['return dialogObject:unhireConverationPartner();'], { disabled: true, comment: 'Shared documentation' });
    generationContext.registerHook('shared', ['return dialogObject:unhireConverationPartner();'], { disabled: false });
    const { first, second } = twoAttachments();
    first.disabled = true;
    first.comment = 'Disabled action';
    second.comment = 'Active action';
    const lua = generationContext.emitLua('metadata');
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
    assert.equal(firstAction.icons.comment.text, 'Disabled action');
    assert.equal(secondAction.type, 'npc_unhire');
    assert.notEqual(secondAction.enabled, false);
    assert.equal(secondAction.icons.comment.text, 'Active action');
    assert.equal(firstAction.inputs.SUCCESS.block.fields.TEXT, 'A success');
    assert.equal(secondAction.inputs.SUCCESS.block.fields.TEXT, 'B success');
    assert.deepEqual(JSON.parse(firstAction.data).reactions.map(({ code, text }) => [code, text]), [[0, 'A success'], [-1, 'A failure']]);
    assert.deepEqual(JSON.parse(secondAction.data).reactions.map(({ code, text }) => [code, text]), [[0, 'B success'], [-1, 'B failure']]);
  });

  it('imports distinct bound values from descriptors sharing the same function', () => {
    generationContext.registerHook('shared', ['return dialogObject:giveType(typeId, count);'], { parameterNames: ['typeId', 'count'] });
    const { first, second } = twoAttachments();
    first.hookArguments = ['424', '2'];
    second.hookArguments = ['500', '3'];
    const parsed = parseLuaToBlocklyState(generationContext.emitLua('bound-import'));
    const choice = parsed.blocks.blocks[0].inputs.CHOICES.block;
    assert.deepEqual(choice.inputs.ACTIONS.block.fields, { TYPE_ID: 424, COUNT: 2 });
    assert.deepEqual(choice.next.block.inputs.ACTIONS.block.fields, { TYPE_ID: 500, COUNT: 3 });
  });

  it('restores disabled traversal state after rejecting an invalid hook', () => {
    const end = () => null;
    const invalid = { type: 'npc_custom_hook', getFieldValue: key => key === 'NAME' || key === 'BODY' ? 'invalid-name' : undefined };
    const choice = { type: 'npc_choice', isEnabled: () => false, getFieldValue: () => 'Disabled', getInputTargetBlock: () => invalid, getNextBlock: end };
    assert.throws(() => generationContext.processChoices({ getInputTargetBlock: () => choice }, 'CHOICES', 'root'), /Invalid Lua identifier/);
    resetState();
    const empty = { type: 'npc_choice', getFieldValue: () => 'Empty', getInputTargetBlock: end, getNextBlock: end };
    const emptyChoices = generationContext.processChoices({ getInputTargetBlock: () => empty }, 'CHOICES', 'root');
    assert.equal(generationContext.getNode(emptyChoices[0].targetVarName).disabled, false);
    const action = { type: 'npc_unhire', getInputTargetBlock: end };
    const active = { type: 'npc_choice', getFieldValue: () => 'Active', getInputTargetBlock: () => action, getNextBlock: end };
    const choices = generationContext.processChoices({ getInputTargetBlock: () => active }, 'CHOICES', 'root');
    assert.equal(generationContext.getNode(choices[0].targetVarName).disabled, false);
  });
});
