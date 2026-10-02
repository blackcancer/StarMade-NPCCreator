/** @fileoverview Whole-file UI generator boundary and legacy-path regressions. */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'mocha';



import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }


function block(type: string, fields: Record<string, unknown> = {}, inputs: Record<string, unknown> = {}, next: unknown = null) {
  return { type, getFieldValue: (name: string) => fields[name], getInputTargetBlock: (name: string) => inputs[name], getNextBlock: () => next };
}
const say = (text: string) => block('npc_say', { TEXT: text, MS: 1000 });

describe('UI generator whole-file boundaries', () => {
  beforeEach(resetState);

  it('preserves pending metadata, merges reusable comments and snapshots definitions', () => {
    const input = block('npc_unhire');
    input.getCommentText = () => 'first\nsecond';
    input.isEnabled = () => false;
    const node = generationContext.getNode(generationContext.processActionBlock(input, 'root'));
    assert.equal(node.disabled, true);
    assert.equal(node.comment, 'first\nsecond');
    generationContext.registerHook('unhireHookFunc', ['return dialogObject:unhireConverationPartner();'], { disabled: true });
    assert.equal(generationContext.state.hooks.get('unhireHookFunc').disabled, true);
    generationContext.registerHook('unhireHookFunc', ['return dialogObject:unhireConverationPartner();'], { disabled: false, comment: 'ignored replacement' });
    assert.equal(generationContext.state.hooks.get('unhireHookFunc').comment, 'first\nsecond');
    generationContext.registerHook('lateComment', ['return 0']);
    generationContext.registerHook('lateComment', ['return 0'], { comment: 'added later' });
    assert.equal(generationContext.state.hooks.get('lateComment').comment, 'added later');
    const body = ['return value'];
    const names = ['value'];
    generationContext.registerHook('snapshot', body, { parameterNames: names });
    body[0] = 'return -1'; names[0] = 'other';
    assert.deepEqual(generationContext.state.hooks.get('snapshot').body, ['return value']);
    assert.deepEqual(generationContext.state.hooks.get('snapshot').parameterNames, ['value']);
    const explicit = generationContext.getNode(generationContext.makeNode('Explicit', 25, { disabled: false, comment: 'explicit' }));
    assert.deepEqual([explicit.ms, explicit.disabled, explicit.comment], [25, false, 'explicit']);
  });

  it('handles direct choice chains, empty choices and unsupported siblings', () => {
    const back = block('npc_goback', { LABEL: 'Back' });
    const unknown = block('unknown', {}, {}, back);
    const empty = block('npc_choice', { LABEL: 'Empty' }, {}, unknown);
    const active = block('npc_choice', { LABEL: 'Active' }, { ACTIONS: say('Target') }, empty);
    const choices = generationContext.processChoices(block('container', {}, { CHOICES: active }), 'CHOICES', 'root');
    assert.deepEqual(choices.map(({ label }) => label), ['Active', 'Empty', 'Back']);
    assert.equal(generationContext.getNode(choices[0].targetVarName).text, 'Target');
    assert.equal(generationContext.getNode(choices[1].targetVarName).text, 'Empty');
    assert.equal(choices[2].targetVarName, '__BACK__root');
    assert.equal(generationContext.processActionBlock(null, 'root'), null);
    assert.equal(generationContext.processActionBlock(block('unknown'), 'root'), null);
    assert.equal(generationContext.processActions(block('empty'), 'ACTIONS', 'root'), null);
  });

  it('builds nested choice containers with metadata and back links', () => {
    const back = block('npc_goback', { LABEL: 'Back' });
    const child = block('npc_choice', { LABEL: 'Action' }, { ACTIONS: say('Target') }, back);
    const parent = block('parent', { LABEL: 'fallback' }, { ACTIONS: child });
    parent.data = JSON.stringify({ nodeText: 'Stored', nodeMs: 450 });
    generationContext.state.menuStack.push('outer');
    const nested = generationContext.getNode(generationContext.processActions(parent, 'ACTIONS', 'outer'));
    assert.equal(nested.text, 'Stored'); assert.equal(nested.ms, 450);
    assert.equal(nested.choices[1].targetVarName, 'outer');
    const onlyBack = block('parent', { LABEL: 'Label' }, { ACTIONS: back });
    assert.equal(generationContext.getNode(generationContext.processActions(onlyBack, 'ACTIONS', 'outer')).text, 'Label');
    const noLabel = block('parent', {}, { ACTIONS: back });
    assert.equal(generationContext.getNode(generationContext.processActions(noLabel, 'ACTIONS', 'outer')).text, '...');
  });

  it('propagates disabled choice state to its actions and restores subsequent active branches', () => {
    const active = block('npc_choice', { LABEL: 'Active' }, { ACTIONS: block('npc_unhire') });
    active.isEnabled = () => true;
    const disabled = block('npc_choice', { LABEL: 'Disabled' }, { ACTIONS: block('npc_unhire') }, active);
    disabled.isEnabled = () => false;
    const choices = generationContext.processChoices(block('parent', {}, { CHOICES: disabled }), 'CHOICES', 'root');
    assert.equal(generationContext.getNode(choices[0].targetVarName).disabled, true);
    assert.equal(generationContext.getNode(choices[1].targetVarName).disabled, false);
    assert.equal(generationContext.state.hooks.get('unhireHookFunc').disabled, false);
  });

  it('constructs greetings, alternate roots and default conditional branches', () => {
    const back = block('npc_goback', { LABEL: 'Back' });
    const choice = block('npc_choice', { LABEL: 'Choose' }, { ACTIONS: say('Target') }, back);
    assert.equal(generationContext.processGreeting(block('npc_greeting', { TEXT: 'Root', MS: 200 }, { CHOICES: choice })), 'entry');
    assert.equal(generationContext.getNode('entry').choices[1].targetVarName, 'entry');
    const alternate = generationContext.getNode(generationContext.processGreeting(block('npc_say_menu', { TEXT: 'Nested' })));
    assert.equal(alternate.ms, 2000);
    resetState();
    generationContext.processCondGreeting(block('npc_cond_greeting', {}, { CHOICES_THEN: choice, CHOICES_ELSE: choice }));
    assert.deepEqual(generationContext.state.nodes.filter(({ varName }) => /^(then|else)/.test(varName)).map(({ text, ms, choices }) => [text, ms, choices[1].targetVarName]), [['...', 2000, 'then1'], ['...', 2000, 'else3']]);
  });

  it('constructs explicit conditional greetings and two-sided branch actions', () => {
    generationContext.processCondGreeting(block('npc_cond_greeting', { TEXT_THEN: 'Yes', MS_THEN: 12, TEXT_ELSE: 'No', MS_ELSE: 13 }));
    assert.deepEqual(generationContext.state.nodes.map(({ text }) => text), ['...', 'Yes', 'No']);
    resetState();
    const connected = block('branch', {}, { THEN: say('Yes'), ELSE: say('No') });
    const first = generationContext.getNode(generationContext.makeBranchAction('branch', ['return 0'], connected, 'Custom wait'));
    assert.equal(first.text, 'Custom wait');
    assert.deepEqual(first.reactions.map(({ target }) => generationContext.getNode(target).text), ['Yes', 'No']);
    const fallback = generationContext.getNode(generationContext.makeBranchAction('fallback', ['return -1'], block('branch')));
    assert.equal(fallback.text, 'Checking...');
    assert.deepEqual(fallback.reactions.map(({ target }) => generationContext.getNode(target).text), ['Done.', 'Condition not met.']);
  });

  it('dispatches every action family through the real coordinator', () => {
    const cases = [
      ['npc_unhire', {}], ['npc_give_gravity', { STATE: 'true' }],
      ['npc_auto_sequence', { NAME: 'sequence', BODY: 'return 0' }],
      ['npc_check_credits', { AMOUNT: '1' }], ['npc_give_credits', { AMOUNT: '1' }],
      ['npc_memory_set', { KEY: 'key', VALUE: 'value', MODE: 'text' }],
      ['npc_quest_start', { QUEST_ID: 'quest', STEP: '1' }],
      ['npc_rep_add', { NPC_ID: 'guild', DELTA: '1' }],
      ['npc_cooldown_set', { ACTION_ID: 'action', DURATION_SEC: '1' }],
      ['npc_stock_add', { SHOP_ID: 'shop', ITEM_TYPE: '1', QTY: '1' }],
      ['npc_world_set', { KEY: 'world', VALUE: 'value' }],
      ['npc_custom_hook', { NAME: 'custom', BODY: 'return 0' }], ['npc_say', { TEXT: 'Text', MS: '1' }],
    ];
    for (const [type, fields] of cases) {
      resetState();
      const variable = generationContext.processActionBlock(block(type, fields), 'root');
      assert.equal(typeof variable, 'string', type);
      assert.ok(generationContext.getNode(variable), type);
    }
  });

  it('validates live-value types and waits for Continue before a successor', () => {
    assert.throws(() => generationContext.processActionBlock(block('npc_say_value', { VALUE_TYPE: 'unknown' }), 'root'), /Unsupported player information type/);
    const next = say('After value');
    const conversation = generationContext.getNode(generationContext.processActionBlock(block('npc_say_value', { VALUE_TYPE: 'convState', TEXT: 'Value %s', MS: '15' }, {}, next), 'root'));
    assert.equal(conversation.text, 'Reading value...');
    const body = generationContext.state.hooks.get(conversation.hook).body.join('\n');
    assert.match(body, /local value = dialogObject:getConversationState\(\)/);
    assert.match(body, /type\(value\) ~= "string".*INVALID_NATIVE_OBSERVATION/);
    const display = generationContext.getNode(conversation.reactions[0].target);
    assert.equal(display.text, 'Value %s'); assert.equal(display.ms, 15); assert.equal(display.hook, null);
    assert.equal(display.choices[0].label, 'Continue');
    assert.equal(generationContext.getNode(display.choices[0].targetVarName).text, 'After value');
    assert.throws(() => generationContext.processActionBlock(block('npc_say_value', { VALUE_TYPE: 'health' }, {}, block('unknown')), 'root'), /UNSUPPORTED_ACTION_CONTINUATION/);
  });

  it('constructs confirmation defaults and explicit labels/branches', () => {
    const defaults = generationContext.getNode(generationContext.processActionBlock(block('npc_confirm'), 'root'));
    assert.equal(defaults.text, 'Are you sure?'); assert.equal(defaults.ms, 2000);
    assert.deepEqual(defaults.choices.map(({ label, targetVarName }) => [label, generationContext.getNode(targetVarName).text]), [['Yes, proceed.', 'Done.'], ['No, cancel.', 'Cancelled.']]);
    const explicit = generationContext.getNode(generationContext.processActionBlock(block('npc_confirm', { TEXT: 'Confirm', MS: '1', YES_LABEL: 'Y', NO_LABEL: 'N' }, { YES: say('Yes'), NO: say('No') }), 'root'));
    assert.deepEqual(explicit.choices.map(({ label }) => label), ['Y', 'N']);
    assert.equal(explicit.ms, 1);
  });

  it('normalizes empty auto-sequence bodies and preserves explicit statements and continuations', () => {
    for (const body of [undefined, '; ;']) {
      resetState();
      const node = generationContext.getNode(generationContext.processActionBlock(block('npc_auto_sequence', { NAME: 'empty', BODY: body }), 'root'));
      assert.deepEqual(generationContext.state.hooks.get(node.hook).body, ['-- NPCC_SEQUENCE_HOOK_V1', 'return 0']);
      assert.equal(generationContext.getNode(node.reactions[0].target).text, 'Done!');
    }
    resetState();
    const node = generationContext.getNode(generationContext.processActionBlock(block('npc_auto_sequence', { NAME: 'statements', BODY: 'local x = 1; return x;' }, {}, say('After')), 'root'));
    assert.deepEqual(generationContext.state.hooks.get(node.hook).body, ['-- NPCC_SEQUENCE_HOOK_V1', 'local x = 1; return x;']);
    assert.equal(generationContext.getNode(node.reactions[0].target).text, 'After');
  });

  it('constructs polling drafts with default or explicit wait text and completion branches', () => {
    const fallback = generationContext.getNode(generationContext.processActionBlock(block('npc_wait_until'), 'root'));
    assert.equal(fallback.text, 'Please wait...');
    assert.equal(generationContext.getNode(fallback.reactions[0].target).text, 'Done!');
    assert.equal(fallback.reactions[1].target, fallback.varName);
    const explicit = generationContext.getNode(generationContext.processActionBlock(block('npc_wait_until', { WAIT: 'Wait here' }, { COND: block('npc_cond_custom', { EXPR: 'ready' }), DONE: say('Ready') }), 'root'));
    assert.equal(explicit.text, 'Wait here');
    assert.equal(generationContext.getNode(explicit.reactions[0].target).text, 'Ready');
  });

  it('retains delayed continuations as drafts and refuses enabled or disabled exports', () => {
    const input = block('npc_delayed_followup', { FOLLOWUP_HOOK: 'followup', FOLLOWUP_BODY: 'return 0' }, { CONDITION: block('npc_cond_custom', { EXPR: 'ready' }) }, say('After delay'));
    const node = generationContext.getNode(generationContext.processActionBlock(input, 'root'));
    assert.equal(generationContext.getNode(node.reactions[0].target).text, 'After delay');
    assert.deepEqual(generationContext.state.hooks.get(node._delayedFollowup.condHookFn).body, ['local _c = (ready)', 'return not not _c']);
    assert.throws(() => generationContext.emitLua('enabled-delay', { projectId: 'fixture', moduleId: 'main' }), /UNQUALIFIED_DELAYED_FOLLOWUP/);
    node.disabled = true;
    assert.throws(() => generationContext.emitLua('disabled-delay', { projectId: 'fixture', moduleId: 'main' }), /UNQUALIFIED_DELAYED_FOLLOWUP/);
    resetState();
    const unknownNext = generationContext.getNode(generationContext.processActionBlock(block('npc_delayed_followup', { FOLLOWUP_HOOK: 'followup', FOLLOWUP_BODY: 'return 0' }, {}, block('unknown')), 'root'));
    assert.equal(generationContext.getNode(unknownNext.reactions[0].target).text, 'Done.');
  });
});

describe('UI emitter whole-file boundaries', () => {
  function validRoot() { resetState(); generationContext.state.rootVar = generationContext.makeNode('Root'); }
  beforeEach(validRoot);

  it('emits each requested persistence subsystem and custom tables', () => {
    generationContext.state.usesHsqlMemory = true; generationContext.state.usesQuestTable = true; generationContext.state.usesReputation = true;
    generationContext.state.usesCooldowns = true; generationContext.state.usesShopStock = true; generationContext.state.usesWorldState = true;
    generationContext.state.dbTables.set('custom_table', { cols: 'value INTEGER' });
    const lua = generationContext.emitLua('storage', { projectId: 'fixture', moduleId: 'main' });
    for (const table of ['npc_memory', 'npc_quests', 'npc_reputation', 'npc_cooldowns', 'npc_shop_stock', 'npc_world_state', 'custom_table']) assert.ok(lua.includes('CREATE CACHED TABLE IF NOT EXISTS \\"' + table.toUpperCase() + '\\"'), table);
    for (const helper of ['_memSet', '_questSet', '_repSet', '_cooldownSet', '_stockTake', '_worldSet']) assert.ok(lua.includes('local function ' + helper), helper);
    assert.match(lua, /\\"VALUE\\" INTEGER/);
  });

  it('enables database initialization for each independent subsystem', () => {
    for (const flag of ['usesHsqlMemory', 'usesQuestTable', 'usesReputation', 'usesCooldowns', 'usesShopStock', 'usesWorldState']) {
      validRoot(); generationContext.state[flag] = true;
      assert.match(generationContext.emitLua(flag, { projectId: 'fixture', moduleId: 'main' }), /local _npcDb/);
    }
    validRoot(); generationContext.state.dbTables.set('custom', { cols: 'id INTEGER' });
    assert.match(generationContext.emitLua('only-table', { projectId: 'fixture', moduleId: 'main' }), /CREATE CACHED TABLE IF NOT EXISTS \\"CUSTOM\\"/);
    validRoot(); assert.doesNotMatch(generationContext.emitLua('empty', { projectId: 'fixture', moduleId: 'main' }), /local _npcDb/);
  });

  it('emits variable modes including explicit empty/default values', () => {
    generationContext.state.luaVars.push(
      { name: 'text', mode: 'text', value: 'quote"slash\\' }, { name: 'empty', mode: 'text', value: '' },
      { name: 'number', mode: 'number', value: '7' }, { name: 'zero', mode: 'number', value: '0' },
      { name: 'raw', mode: 'raw', value: 'true' }, { name: 'nilValue', mode: 'raw', value: '' },
    );
    const lua = generationContext.emitLua('variables', { projectId: 'fixture', moduleId: 'main' });
    assert.ok(lua.includes('text = "quote\\"slash\\\\";'));
    assert.ok(lua.includes('empty = "";'));
    assert.ok(lua.includes('number = 7;')); assert.ok(lua.includes('zero = 0;'));
    assert.ok(lua.includes('raw = true;')); assert.ok(lua.includes('nilValue = nil;'));
  });

  it('supports historical definition arrays and rejects unattached reactions', () => {
    generationContext.state.hooks.set('legacy', ['return 0']);
    const root = generationContext.getNode(generationContext.makeNode('Root')); generationContext.state.rootVar = root.varName;
    root.hook = 'legacy'; delete root.hookArguments;
    root.reactions = [{ code: 0, target: generationContext.makeNode('Done') }];
    assert.match(generationContext.emitLua('legacy', { projectId: 'fixture', moduleId: 'main' }), /hook_instance_1 = .*"__npc_result_1", \{\}/);
    assert.match(generationContext.emitLua('legacy', { projectId: 'fixture', moduleId: 'main' }), /pcall\(legacy, dialogObject, \.\.\.\)/);
    root.hook = null; root.reactions.push({ code: 0, target: root.varName });
    assert.throws(() => generationContext.emitLua('orphan', { projectId: 'fixture', moduleId: 'main' }), /Reactions require an attached hook/);
  });

  it('retains disabled drafts and comments but refuses disabled native entry points', () => {
    generationContext.registerHook('disabled', ['return 0'], { disabled: true, comment: 'first\nsecond' });
    const root = generationContext.getNode(generationContext.makeNode('Root')); generationContext.state.rootVar = root.varName;
    const target = generationContext.getNode(generationContext.makeNode('Target')); target.disabled = true;
    root.hook = 'disabled'; root.disabled = true; root.comment = 'root\ncomment';
    root.reactions = [{ code: 0, target }];
    root.choices = [{ label: 'Object', targetVarName: target }, { label: 'String', targetVarName: target.varName }];
    assert.throws(() => generationContext.emitLua('disabled-root', { projectId: 'fixture', moduleId: 'main' }), /Disabled dialog root/);
    generationContext.state.rootVar = generationContext.makeNode('Active root');
    const lua = generationContext.emitLua('disabled', { projectId: 'fixture', moduleId: 'main' });
    assert.match(lua, /--\[\[ DISABLED\nfunction disabled\(dialogObject, \.\.\.\)/);
    assert.ok(lua.includes('-- first\n-- second'));
    assert.ok(lua.includes('-- NPCC_COMMENT_V1 "root\\ncomment"'));
    assert.ok(lua.includes('  factory:setRootEntry(' + generationContext.state.rootVar + ')'));
    assert.doesNotMatch(lua, /-- \[DISABLED\] factory:setRootEntry/);
    assert.ok(lua.includes(`-- [DISABLED] ${root.varName}:addReaction(hook_instance_1, 0, ${target.varName})`));
    assert.ok(lua.includes(`-- [DISABLED] ${root.varName}:add(${target.varName},`));
    root.disabled = false;
    assert.throws(() => generationContext.emitLua('disabled-function', { projectId: 'fixture', moduleId: 'main' }), /Disabled hook on active node/);
  });

  it('rejects malformed reaction and choice targets instead of emitting raw objects', () => {
    generationContext.registerHook('shared', ['return 0']);
    const root = generationContext.getNode(generationContext.makeNode('Root')); generationContext.state.rootVar = root.varName; root.hook = 'shared';
    for (const target of [null, undefined, 123, {}, { varName: 'bad-name' }, 'bad-name']) {
      root.reactions = [{ code: 0, target }];
      assert.throws(() => generationContext.emitLua('invalid-reaction', { projectId: 'fixture', moduleId: 'main' }), /Invalid UI reaction target/);
      root.reactions = []; root.choices = [{ label: 'Invalid', targetVarName: target }];
      assert.throws(() => generationContext.emitLua('invalid-choice', { projectId: 'fixture', moduleId: 'main' }), /Invalid UI choice target/);
      root.choices = [];
    }
  });
});
