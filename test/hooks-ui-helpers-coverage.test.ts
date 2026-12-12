/** @fileoverview Boundary tests for the complete UI helper and generator-state modules. */
import assert from 'node:assert/strict';
import * as pureHelpers from '../ui/src/generator/helpers.js';
import { createHelpers } from '../ui/src/generator/helpers.js';
import { createState } from '../ui/src/generator/state.js';
let helperState = createState();
let helpers = { ...pureHelpers, ...createHelpers(helperState) };
function resetHelpers() {
  helperState = createState();
  helpers = { ...pureHelpers, ...createHelpers(helperState) };
}

/** A Blockly-shaped value with explicit fields, inputs and chain relationships. */
function block(type: string, fields: Record<string, unknown> = {}, inputs: Record<string, unknown> = {}, next: unknown = null, parent: unknown = null) {
  return {
    type,
    getFieldValue: (name: string) => fields[name] ?? null,
    getInputTargetBlock: (name: string) => inputs[name] ?? null,
    getNextBlock: () => next,
    getParent: () => parent,
  };
}

describe('UI helper boundaries and isolated generator state', () => {
  let originalDispatcher: typeof helpers.processActionBlock;
  beforeEach(() => {
    originalDispatcher = helpers.processActionBlock;
    resetHelpers();
  });
  afterEach(() => {
    helpers.setProcessActionBlock(originalDispatcher);
    resetHelpers();
  });

  it('allocates independent state collections and resets every generation flag', () => {
    const left = createState();
    const right = createState();
    assert.notEqual(left, right);
    for (const key of ['hooks', 'nodes', 'dbTables', 'luaVars', 'visitedBlocks', 'runtimeVariables', 'menuStack', 'blockNodes',
      'nodeIndex', 'graphDefinitions', 'graphReservations', 'graphPending', 'graphPlaceholders']) assert.notEqual(left[key], right[key]);
    assert.deepEqual(left, {
      nodeCounter: 0, hooks: new Map(), nodes: [], rootVar: 'entry', dbTables: new Map(), luaVars: [], visitedBlocks: new Set(), runtimeVariables: new Set(), menuStack: [], blockNodes: new Map(),
      nodeIndex: new Map(), graphDefinitions: new Map(), graphReservations: new Map(), graphPending: [], graphPlaceholders: new Map(),
      usesHsqlMemory: false, usesQuestTable: false, usesQuestEffects: false, usesCampaigns: false, usesReputation: false,
      usesCooldowns: false, usesShopStock: false, usesStockPurchases: false, usesPaidActivations: false, usesDailyRewards: false, usesWorldState: false,
    });
    const previous = helperState;
    previous.nodeCounter = 17;
    previous.hooks.set('oldHook', ['return 0']);
    previous.nodes.push({ varName: 'stale' });
    previous.dbTables.set('legacy', { cols: [] });
    previous.luaVars.push({ name: 'old' });
    previous.runtimeVariables.add('oldRead');
    previous.menuStack.push('oldMenu');
    previous.visitedBlocks.add({ type: 'old' });
    previous.blockNodes.set({ type: 'old' }, 'stale');
    for (const flag of ['usesHsqlMemory', 'usesQuestTable', 'usesCampaigns', 'usesReputation', 'usesCooldowns', 'usesShopStock', 'usesStockPurchases', 'usesWorldState']) previous[flag] = true;
    resetHelpers();
    assert.notEqual(helperState, previous);
    assert.deepEqual(helperState, right);
    assert.equal(previous.hooks.size, 1, 'reset must replace state without mutating an earlier snapshot');
  });

  it('allocates names once and preserves explicit zero durations', () => {
    assert.equal(helpers.nextVar(), 'entry1');
    assert.equal(helpers.nextVar('custom'), 'custom2');
    const first = helpers.makeNode('first');
    const second = helpers.makeNode('immediate', 0);
    assert.equal(first, 'entry3');
    assert.equal(second, 'entry4');
    assert.equal(helpers.getNode(first).ms, 2000);
    assert.equal(helpers.getNode(second).ms, 0);
    assert.equal(helpers.getNode(second).text, 'immediate');
    assert.equal(helpers.getNode(second).hook, null);
    assert.deepEqual(helpers.getNode(second).hookArguments, []);
    assert.notEqual(helpers.getNode(first).hookArguments, helpers.getNode(second).hookArguments);
    helpers.getNode(first).hookArguments.push('7');
    assert.deepEqual(helpers.getNode(second).hookArguments, []);
    assert.deepEqual(helpers.getNode(second).reactions, []);
    assert.deepEqual(helpers.getNode(second).choices, []);
    assert.equal(helpers.getNode('unknown'), undefined);
  });

  it('registers identical hook definitions idempotently', () => {
    helpers.registerHook('helperAction', ['return 0']);
    helpers.registerHook('helperAction', ['return 0']);
    assert.equal(helperState.hooks.size, 1);
    assert.equal(helperState.hooks.has('helperAction'), true);
    assert.deepEqual(helperState.hooks.get('helperAction'), { body: ['return 0'], parameterNames: undefined });
  });

  it('copies formal names and bodies and refuses conflicting re-registration', () => {
    const body = ['return value'];
    const formals = ['value'];
    helpers.registerHook('parameterized', body, { parameterNames: formals });
    body[0] = 'return -1';
    formals[0] = 'mutated';
    assert.deepEqual(helperState.hooks.get('parameterized'), { body: ['return value'], parameterNames: ['value'] });
    helpers.registerHook('parameterized', ['return value'], { parameterNames: ['value'] });
    assert.throws(() => helpers.registerHook('parameterized', ['return -1'], { parameterNames: ['value'] }), /Conflicting hook definition/);
    assert.throws(() => helpers.registerHook('parameterized', ['return value'], { parameterNames: ['other'] }), /Conflicting hook definition/);
    assert.throws(() => helpers.registerHook('parameterized', ['return value']), /Conflicting hook definition/);
    helpers.registerHook('zeroParameters', ['return 0'], { parameterNames: [] });
    assert.deepEqual(helperState.hooks.get('zeroParameters').parameterNames, []);
    assert.deepEqual(helperState.hooks.get('parameterized'), { body: ['return value'], parameterNames: ['value'] });
  });

  it('checks compatibility with legacy array definitions without replacing them', () => {
    const historicalBody = ['return 0'];
    helperState.hooks.set('legacyArray', historicalBody);
    helpers.registerHook('legacyArray', ['return 0']);
    assert.equal(helperState.hooks.get('legacyArray'), historicalBody);
    assert.throws(() => helpers.registerHook('legacyArray', ['return -1']), /Conflicting hook definition/);
    assert.equal(helperState.hooks.get('legacyArray'), historicalBody);
  });

  it('rejects unsafe definitions before they mutate the hook registry', () => {
    for (const name of ['bad-name', 'while']) assert.throws(() => helpers.registerHook(name, ['return 0']), /Invalid Lua identifier/);
    assert.throws(() => helpers.registerHook('create', ['return 0']), /reserved/);
    assert.throws(() => helpers.registerHook('emptyBody', []), /nonempty array/);
    assert.throws(() => helpers.registerHook('badLine', [null]), /nonempty array/);
    assert.throws(() => helpers.registerHook('duplicateFormal', ['return 0'], { parameterNames: ['value', 'value'] }), /Duplicate hook parameter/);
    assert.throws(() => helpers.registerHook('reservedFormal', ['return 0'], { parameterNames: ['dialogObject'] }), /Duplicate hook parameter/);
    assert.equal(helperState.hooks.size, 0);
  });

  it('resolves all supported placeholder names and leaves unknown text intact', () => {
    const names = '{name}|{partner}|{faction}|{owner}|{self}';
    assert.equal(helpers.resolvePlaceholders(names), '%s|%s|%s|%s|%s');
    assert.equal(helpers.resolvePlaceholders('{name}/{name}/{unknown}'), '%s/%s/{unknown}');
    assert.deepEqual(helpers.formatArgs(names), [
      'dialogObject:getConverationParterName()',
      'dialogObject:getConverationPartnerAffinity()',
      'dialogObject:getConverationPartnerFactionName()',
      'dialogObject:getConverationPartnerOwnerName()',
      'dialogObject:getOwnName()',
    ]);
    assert.deepEqual(helpers.formatArgs('{entity}/{name}/{entity}'), [
      'dialogObject:getEntity():getName()', 'dialogObject:getConverationParterName()', 'dialogObject:getEntity():getName()',
    ]);
    assert.throws(() => helpers.textExpr(names + '{entity}'), /at most 5/);
    assert.deepEqual(helpers.formatArgs('ordinary text'), []);
    assert.equal(helpers.textExpr('line "one"\nline two'), 'dialogObject:format("line \\"one\\"\\010line two")');
    assert.equal(helpers.textExpr('Hello {name}'), 'dialogObject:format("Hello %s", dialogObject:getConverationParterName())');
    assert.throws(() => helpers.resolvePlaceholders(null), TypeError);
  });

  it('quotes literal backslashes and quotes without confusing null with zero', () => {
    assert.equal(helpers.luaStringLiteral('a\\b"c'), '"a\\\\b\\"c"');
    assert.equal(helpers.luaStringLiteral(null), '""');
    assert.equal(helpers.luaStringLiteral(undefined), '""');
    assert.equal(helpers.luaStringLiteral(0), '"0"');
    assert.equal(helpers.luaStringLiteral(false), '"false"');
  });

  it('normalizes identifier segments and escapes every regular-expression metacharacter', () => {
    assert.equal(helpers.sanitizeIdentPart('__hello...world__'), 'hello_world');
    assert.equal(helpers.sanitizeIdentPart('!?'), 'value');
    assert.equal(helpers.sanitizeIdentPart(undefined), 'value');
    assert.equal(helpers.sanitizeIdentPart('abc123'), 'abc123');
    const special = '.*+?^${}()|[]\\';
    assert.equal(new RegExp('^' + helpers.escapeRegExp(special) + '$').test(special), true);
    assert.equal(helpers.escapeRegExp(undefined), '');
    assert.equal(helpers.hashCode('abc'), 96354);
    assert.equal(helpers.hashCode(''), 0);
    assert.equal(helpers.hashCode(null), 0);
    assert.equal(helpers.hashCode('abcdefghij'), -634317659);
  });

  it('resolves decimal literals, local assignments and own constants in priority order', () => {
    assert.equal(helpers.resolveLuaNumeric(undefined), 0);
    assert.equal(helpers.resolveLuaNumeric('  -12.75; '), -12.75);
    assert.equal(helpers.resolveLuaNumeric('price', 'local price = 7;\n', { price: 99 }), 7);
    assert.equal(helpers.resolveLuaNumeric('price', '\r\n price = -3.5\r\n'), -3.5);
    assert.equal(helpers.resolveLuaNumeric('LIMIT', null, { LIMIT: '23' }), 23);
    assert.equal(helpers.resolveLuaNumeric('ZERO', '', { ZERO: 0 }), 0);
    assert.equal(helpers.resolveLuaNumeric('BAD', '', { BAD: 'invalid' }), 0);
    assert.equal(helpers.resolveLuaNumeric('missing', undefined), 0);
    assert.equal(helpers.resolveLuaNumeric('inherited', '', Object.create({ inherited: 9 })), 0);
  });

  it('recovers from missing or malformed serialized metadata', () => {
    assert.deepEqual(helpers.readBlockData(null), {});
    assert.deepEqual(helpers.readBlockData({}), {});
    assert.deepEqual(helpers.readBlockData({ data: '' }), {});
    assert.deepEqual(helpers.readBlockData({ data: '{broken' }), {});
    assert.deepEqual(helpers.readBlockData({ data: 'null' }), {});
    assert.deepEqual(helpers.readBlockData({ data: '{"nodeText":"saved","nodeMs":500}' }), { nodeText: 'saved', nodeMs: 500 });
    const serialized = { type: 'npc_choice', data: 'preserved' };
    assert.equal(helpers.enrichSerializedBlock(serialized, null), serialized);
    assert.equal(helpers.enrichSerializedBlock(serialized, {}), serialized);
    assert.equal(serialized.data, 'preserved');
    assert.equal(helpers.enrichSerializedBlock(serialized, { nodeText: 'updated' }), serialized);
    assert.deepEqual(JSON.parse(serialized.data), { nodeText: 'updated' });
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    assert.throws(() => helpers.enrichSerializedBlock(serialized, circular), TypeError);
  });

  it('matches numeric reaction codes and falls back for absent or empty text', () => {
    assert.equal(helpers.reactionText(undefined, 0, 'fallback'), 'fallback');
    assert.equal(helpers.reactionText({ reactions: {} }, 0, 'fallback'), 'fallback');
    assert.equal(helpers.reactionText({ reactions: [{ code: 1, text: 'one' }, { code: '0', text: 'zero' }] }, 0, 'fallback'), 'zero');
    assert.equal(helpers.reactionText({ reactions: [{ code: 0, text: '' }] }, 0, 'fallback'), '');
    assert.equal(helpers.reactionText({ reactions: [{ code: 7, text: 'seven' }] }, 0, 'fallback'), 'fallback');
  });

  it('reads optional variable references and rejects missing or unrelated inputs', () => {
    assert.equal(helpers.getOptionalVarName(null, 'VALUE'), '');
    assert.equal(helpers.getOptionalVarName({}, 'VALUE'), '');
    assert.equal(helpers.getOptionalVarName(block('owner'), 'VALUE'), '');
    assert.equal(helpers.getOptionalVarName(block('owner', {}, { VALUE: block('npc_say') }), 'VALUE'), '');
    assert.equal(helpers.getOptionalVarName(block('owner', {}, { VALUE: block('npc_var_ref', { NAME: ' price ' }) }), 'VALUE'), 'price');
    assert.equal(helpers.getOptionalVarName(block('owner', {}, { VALUE: block('npc_var_ref') }), 'VALUE'), '');
  });

  it('serializes variable inputs while preserving unrelated connections', () => {
    assert.equal(helpers.serializedVarRef(''), null);
    assert.deepEqual(helpers.serializedVarRef('price'), { block: { type: 'npc_var_ref', fields: { NAME: 'price' } } });
    const empty: { type: string; inputs?: Record<string, unknown> } = { type: 'npc_owner' };
    assert.equal(helpers.attachVarRefInput(empty, 'VALUE', null), empty);
    assert.equal(Object.hasOwn(empty, 'inputs'), false);
    assert.equal(helpers.attachVarRefInput(empty, 'VALUE', 'price'), empty);
    assert.deepEqual(empty.inputs.VALUE, helpers.serializedVarRef('price'));
    const existing = { type: 'npc_owner', inputs: { OTHER: { block: { type: 'npc_say' } } } };
    const originalInputs = existing.inputs;
    helpers.attachVarRefInput(existing, 'VALUE', 'stock');
    assert.equal(existing.inputs, originalInputs);
    assert.deepEqual(existing.inputs.OTHER, { block: { type: 'npc_say' } });
    assert.deepEqual(existing.inputs.VALUE, helpers.serializedVarRef('stock'));
  });

  it('collects declared variables, ignoring unrelated and unnamed blocks', () => {
    assert.deepEqual(helpers.collectDeclaredVariablesFromBlocks(undefined), new Map());
    const declarations = helpers.collectDeclaredVariablesFromBlocks([
      block('npc_say'), block('npc_lua_var'), block('npc_lua_var', { NAME: ' ' }),
      block('npc_lua_var', { NAME: 'price', MODE: 'number', VALUE: '0' }),
      block('npc_lua_var', { NAME: ' optional ' }),
      block('npc_lua_var', { NAME: 'price', MODE: 'number', VALUE: '42' }),
    ]);
    assert.deepEqual([...declarations], [['price', { mode: 'number', value: '42' }], ['optional', { mode: 'raw', value: '' }]]);
  });

  it('reports connected undeclared names once, sorted, and ignores floating references', () => {
    const parent = {};
    const missing = helpers.getMissingConnectedVariables([
      block('npc_lua_var', { NAME: 'known', VALUE: '1' }),
      block('npc_var_ref', { NAME: 'floating' }),
      { type: 'npc_var_ref' },
      block('npc_var_ref', {}, {}, null, parent),
      block('npc_var_ref', { NAME: '  ' }, {}, null, parent),
      block('npc_var_ref', { NAME: 'known' }, {}, null, parent),
      block('npc_var_ref', { NAME: ' zeta ' }, {}, null, parent),
      block('npc_var_ref', { NAME: 'alpha' }, {}, null, parent),
      block('npc_var_ref', { NAME: 'zeta' }, {}, null, parent),
    ]);
    assert.deepEqual(missing, ['alpha', 'zeta']);
    assert.deepEqual(helpers.getMissingConnectedVariables([]), []);
  });

  it('keeps variable literal modes separate and supplies their empty defaults', () => {
    assert.equal(helpers.luaVarLiteral('text', 'a"b'), '"a\\"b"');
    assert.equal(helpers.luaVarLiteral('text', undefined), '""');
    assert.equal(helpers.luaVarLiteral('number', '-2.5'), '-2.5');
    assert.equal(helpers.luaVarLiteral('number', 'not a number'), '0');
    assert.equal(helpers.luaVarLiteral('raw', 'dialogObject.value'), 'dialogObject.value');
    assert.equal(helpers.luaVarLiteral('raw', ''), 'nil');
  });

  it('provides an empty legacy dispatcher until an implementation is installed', () => {
    assert.equal(helpers.processActionBlock(block('npc_say'), 'root'), null);
    assert.equal(helpers.processActions(block('owner'), 'ACTIONS', 'root'), null);
    const action = block('npc_say');
    helpers.setProcessActionBlock((child, parent) => {
      assert.equal(child, action);
      assert.equal(parent, 'root');
      return 'handled';
    });
    assert.equal(helpers.processActions(block('owner', {}, { ACTIONS: action }), 'ACTIONS', 'root'), 'handled');
  });

  it('creates branch fallbacks when THEN and ELSE are empty', () => {
    const root = helpers.makeBranchAction('branchDefault', ['return 0'], block('owner'), '');
    assert.equal(root, 'entry1');
    assert.equal(helpers.getNode(root).hook, 'branchDefault');
    assert.equal(helpers.getNode(root).text, 'Checking...');
    assert.deepEqual(helpers.getNode(root).reactions, [{ code: 0, target: 'entry2' }, { code: -1, target: 'entry3' }]);
    assert.equal(helpers.getNode('entry2').text, 'Done.');
    assert.equal(helpers.getNode('entry3').text, 'Condition not met.');
  });

  it('uses explicit branch targets and passes the wait node as their parent', () => {
    const thenBlock = block('npc_say', { TEXT: 'accepted' });
    const elseBlock = block('npc_say', { TEXT: 'rejected' });
    const visited = [];
    helpers.setProcessActionBlock((child, parent) => {
      visited.push([child, parent]);
      return helpers.makeNode(child.getFieldValue('TEXT'));
    });
    const root = helpers.makeBranchAction('branchExplicit', ['return -1'], block('owner', {}, { THEN: thenBlock, ELSE: elseBlock }), 'Verifying');
    assert.equal(helpers.getNode(root).text, 'Verifying');
    assert.deepEqual(visited, [[thenBlock, root], [elseBlock, root]]);
    assert.deepEqual(helpers.getNode(root).reactions, [{ code: 0, target: 'entry2' }, { code: -1, target: 'entry3' }]);
    assert.equal(helpers.getNode('entry2').text, 'accepted');
    assert.equal(helpers.getNode('entry3').text, 'rejected');
  });

  it('walks choice chains, ignores unrelated blocks and synthesizes empty targets', () => {
    const tail = block('unrelated');
    const back = block('npc_goback', { LABEL: 'Back' }, {}, tail);
    const emptyChoice = block('npc_choice', { LABEL: 'Just text' }, {}, back);
    const action = block('npc_say');
    const first = block('npc_choice', { LABEL: 'Act' }, { ACTIONS: action }, emptyChoice);
    helpers.setProcessActionBlock((child, parent) => {
      assert.equal(child, action);
      assert.equal(parent, 'parent');
      return helpers.makeNode('result');
    });
    assert.deepEqual(helpers.processChoices(block('owner'), 'CHOICES', 'parent'), []);
    const choices = helpers.processChoices(block('owner', {}, { CHOICES: first }), 'CHOICES', 'parent');
    assert.deepEqual(choices, [{ label: 'Act', targetVarName: 'entry1' }, { label: 'Just text', targetVarName: 'entry2' }, { label: 'Back', targetVarName: '__BACK__parent' }]);
    assert.equal(helpers.getNode('entry2').text, 'Just text');
  });

  it('restores menu metadata and maps back choices to the real parent', () => {
    const back = block('npc_goback', { LABEL: 'Back' });
    const choice = block('npc_choice', { LABEL: 'Next' }, {}, back);
    const owner = { ...block('owner', { LABEL: 'ignored fallback' }, { ACTIONS: choice }), data: JSON.stringify({ nodeText: 'Restored menu', nodeMs: '750' }) };
    const target = helpers.processActions(owner, 'ACTIONS', 'root');
    assert.equal(helpers.getNode(target).text, 'Restored menu');
    assert.equal(helpers.getNode(target).ms, 750);
    assert.deepEqual(helpers.getNode(target).choices, [{ label: 'Next', targetVarName: 'entry2' }, { label: 'Back', targetVarName: 'root' }]);
  });

  it('uses labels or ellipsis when menu metadata is absent', () => {
    const back = block('npc_goback', { LABEL: 'Back' });
    const labelled = helpers.processActions(block('owner', { LABEL: 'Fallback title' }, { ACTIONS: back }), 'ACTIONS', 'root');
    assert.equal(helpers.getNode(labelled).text, 'Fallback title');
    assert.equal(helpers.getNode(labelled).ms, 2000);
    assert.deepEqual(helpers.getNode(labelled).choices, [{ label: 'Back', targetVarName: 'root' }]);
    const empty = helpers.processActions(block('owner', {}, { ACTIONS: back }), 'ACTIONS', 'root');
    assert.equal(helpers.getNode(empty).text, '...');
  });
});
