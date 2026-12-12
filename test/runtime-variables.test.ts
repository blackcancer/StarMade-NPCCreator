import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../ui/src/compileWorkspace.js';
import { collectDeclaredVariablesFromBlocks, getMissingConnectedVariables, syncVariableDisplays, updateVariableReferenceWarnings } from '../ui/src/varSync.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { runtimeDefault, runtimeVariableName, sqlReadContract, readSqlReadContract, RUNTIME_VALUE_CONTEXT, RUNTIME_VALUE_HELPER } from '../src/emitter/RuntimeVariables.js';
import { buildRuntimeCondition } from '../ui/src/parser/runtime-values.js';



import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


const ref = (NAME = 'readValue') => ({ block: { type: 'npc_var_ref', fields: { NAME } } });
const read = (next?: object) => ({ type: 'npc_sqlite_get', fields: { TABLE: 'custom', COL: 'value', DEFAULT: 'false', VAR: 'readValue' }, ...(next ? { next: { block: next } } : {}) });

function workspaceFor(action: object) {
  registerAllBlocks(Blockly);
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [
    { type: 'npc_sqlite_table', fields: { TABLE: 'custom', COLS: 'player VARCHAR(255) PRIMARY KEY, value BOOLEAN' } },
    { type: 'npc_greeting', fields: { TEXT: 'Root', PROJECT_ID: 'runtime_vars', MODULE_ID: 'main' }, inputs: {
      CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Read' }, inputs: { ACTIONS: { block: action } } } },
    } },
  ] } }, workspace);
  return workspace;
}

describe('Runtime SQL variables', () => {
  it('preserves every context-bound node beyond the former local limit and rejects a shadowing parameter', () => {
    resetState(); generationContext.state.rootVar = generationContext.makeNode('Root'); generationContext.state.runtimeVariables.add('probe');
    const root = generationContext.getNode(generationContext.state.rootVar);
    for (let i = 1; i < 193; i++) root.choices.push({ label: 'Choice', targetVarName: generationContext.makeNode('Node') });
    assert.match(generationContext.emitLua('boundary'), /local __npc_values/);
    root.choices.push({ label: 'Extra', targetVarName: generationContext.makeNode('Node') });
    const extended = generationContext.emitLua('extended');
    assert.match(extended, /local __npc_values/);
    assert.match(extended, /NPCC_ITERATIVE_GRAPH_RUNTIME_V1/);
    assert.equal(generationContext.state.nodes.length, 194);
    assert.equal(root.choices.length, 193);
    assert.equal(extended.match(/__npc_graph.nodes.entry\d+ = luajava.newInstance/g)!.length, 194);
    assert.equal(extended.match(/:add\(__npc_graph.nodes.entry\d+,/g)!.length, 193);
    resetState(); generationContext.state.rootVar = generationContext.makeNode('Root'); generationContext.state.runtimeVariables.add('probe');
    generationContext.state.hooks.set('custom', { body: ['return 0'], parameterNames: ['__npc_values'] });
    assert.throws(() => generationContext.emitLua('shadowed'), /RESERVED_RUNTIME_CONTEXT_PARAMETER/);
    resetState();
  });
  it('validates literal defaults, destination namespaces and the complete imported read body', () => {
    for (const value of ['nil', 'true', 'false', '0', '-1.5', '.5', '1e2', '""']) assert.equal(runtimeDefault(value), value);
    assert.equal(runtimeDefault('"Unicode é\\n100%"'), '"Unicode é\\010100%"');
    for (const value of [undefined, 0, '', '1e999', 'NaN', 'run()', '"unclosed', '0; injected=true']) assert.throws(() => runtimeDefault(value), /INVALID_SQL_READ_DEFAULT/);
    assert.throws(() => runtimeVariableName('__npc_values'), /RESERVED_RUNTIME_VARIABLE/);
    const contract = sqlReadContract({ TABLE: 'custom', COL: 'value', DEFAULT: 'false', VAR: 'readValue' });
    assert.deepEqual(readSqlReadContract(contract.body.join('\n')), contract);
    assert.throws(() => readSqlReadContract(contract.body.join('\n').replace('if _value == nil', 'if not _value')), /MODIFIED_SQL_READ_CONTRACT/);
    assert.throws(() => readSqlReadContract('-- NPCC_SQL_READ_V1 {'), SyntaxError);
  });

  it('does not import modified or uncaptured runtime contexts as equivalent actions', () => {
    const workspace = workspaceFor(read({ type: 'npc_give_type', fields: { TYPE_ID: 12 }, inputs: { COUNT_VAR: ref() } }));
    try {
      const source = generateWorkspaceLua(workspace, 'canonical');
      const binding = source.split('\n').find(line => line.includes('bindings:put("__npc_context_instance_1"'))!.trim();
      const variations: [string, RegExp][] = [
        [source.replace(RUNTIME_VALUE_CONTEXT, ''), /INVALID_IMPORTED_RUNTIME_CONTEXT/],
        [source.replace(RUNTIME_VALUE_HELPER, ''), /INVALID_IMPORTED_RUNTIME_CONTEXT/],
        [source.replace(RUNTIME_VALUE_CONTEXT, RUNTIME_VALUE_CONTEXT + '\n' + RUNTIME_VALUE_CONTEXT), /INVALID_IMPORTED_RUNTIME_CONTEXT/],
        [source.replace(binding, binding + '\n' + binding), /Duplicate imported context binding/],
        [source.replace(binding, binding.replace('__npc_result_1', 'missing')), /Unknown imported context binding target/],
        [source.replace(binding, binding.replace('__npc_values)', '__npc_values wrong)')), /INVALID_IMPORTED_CONTEXT_ARGUMENTS/],
        [source.replace('"__npc_context_instance_1", {})', '"__npc_result_1", {})'), /IMPORTED_CONTEXT_REQUIRES_CLOSURE/],
        [source.replace(/dialogObject, __npc_values/g, 'dialogObject').replace(RUNTIME_VALUE_CONTEXT, ''), /INVALID_IMPORTED_RUNTIME_CONTEXT/],
      ];
      for (const [changed, error] of variations) { assert.notEqual(changed, source); assert.throws(() => parseLuaToBlocklyState(changed), error); }
      workspace.getBlocksByType('npc_choice', false)[0].setEnabled(false);
      const disabled = generateWorkspaceLua(workspace, 'disabled');
      assert.match(disabled, /-- \[DISABLED\] bindings:put\("__npc_context_instance_/);
      assert.equal(parseLuaToBlocklyState(disabled).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.enabled, false);
    } finally { workspace.dispose(); }
  });

  it('retains typed literal neighbors of dynamic conditions and rejects invalid predicates', () => {
    const value = '__npc_value(__npc_values, "readValue")';
    const expressions = [
      `dialogObject:isAtBlock(${value}, -2, 3)`,
      `_memGetText(_playerKey(dialogObject), "key", "") == ${value}`,
      `_memGetText(_playerKey(dialogObject), "key", ${value}) == "ready"`,
      `_dbGetPlayerValue("custom", "value", _playerKey(dialogObject), nil) == ${value}`,
      `_memGetNumber(_playerKey(dialogObject), "key", 0) >= ${value}`,
    ];
    for (const expression of expressions) assert.ok(buildRuntimeCondition(expression));
    assert.equal(buildRuntimeCondition(`arbitrary(${value})`), undefined);
    for (const expression of [
      `dialogObject:isAtBlock(${value}, 1)`, `dialogObject:isAtBlock(${value}, wrong, 0)`,
      `_memGetText(otherPlayer, "key", "") == ${value}`,
      `_dbGetPlayerNumber("custom", "value", _playerKey(dialogObject), 0, 1) == ${value}`,
    ]) assert.throws(() => buildRuntimeCondition(expression), /Unsupported imported runtime/);
  });

  it('retains instance-bound arguments and refuses orphaned, reordered or late-evaluated captures', () => {
    const workspace = workspaceFor(read({ type: 'npc_give_type', fields: { TYPE_ID: 12 }, inputs: { COUNT_VAR: ref() } }));
    try {
      const source = generateWorkspaceLua(workspace, 'captures');
      const capture = '__npc_values.bound_2 = {12}';
      const reference = '__npc_values.bound_2[1]';
      const dynamic = '__npc_value(__npc_values, "readValue")';
      const binding = source.split('\n').find(line => line.includes('bindings:put("__npc_context_instance_2"'))!.trim();
      assert.ok(source.includes(capture) && binding.includes(reference));
      const malformed: [string, RegExp][] = [
        [source.replace(capture, capture + '\n' + capture), /INVALID_IMPORTED_CONTEXT_CAPTURE/],
        [source.replace(capture, '__npc_values.bound_2 = {}'), /INVALID_IMPORTED_CONTEXT_CAPTURE/],
        [source.replace(capture, '__npc_values.bound_2 = {12,,13}'), /INVALID_IMPORTED_CONTEXT_CAPTURE/],
        [source.replace(capture, '__npc_values.bound_2 = {' + dynamic + '}'), /INVALID_IMPORTED_CONTEXT_CAPTURE/],
        [source.replace(capture, '-- [DISABLED] ' + capture), /INVALID_IMPORTED_CONTEXT_CAPTURE/],
        [source.replace(capture, ''), /INVALID_IMPORTED_CONTEXT_CAPTURE_REFERENCE/],
        [source.replace(reference, '__npc_values.bound_1[1]'), /INVALID_IMPORTED_CONTEXT_CAPTURE_REFERENCE/],
        [source.replace(reference, '__npc_values.bound_2[2]'), /INVALID_IMPORTED_CONTEXT_CAPTURE_REFERENCE/],
        [source.replace(binding, binding.replace(dynamic, '__npc_values.bound_2[2]')), /INVALID_IMPORTED_CONTEXT_CAPTURE_REFERENCE/],
        [source.replace(reference, '__npc_values.bound_2[0]'), /UNCAPTURED_CONTEXT_ARGUMENT/],
        [source.replace(reference, '12'), /UNCAPTURED_CONTEXT_ARGUMENT/],
        [source.replace(reference, dynamic), /UNUSED_IMPORTED_CONTEXT_CAPTURE/],
        [source.replace(capture, '__npc_values.bound_2 = {12,13}'), /UNUSED_IMPORTED_CONTEXT_CAPTURE/],
        [source.replace(capture, capture + '\n__npc_values.bound_99 = {sideEffect()}'), /UNUSED_IMPORTED_CONTEXT_CAPTURE/],
        [source.replace(capture, '').replace(reference, '12').replace(binding.replace(reference, '12'), binding.replace(reference, '12') + '\n' + capture), /INVALID_IMPORTED_CONTEXT_CAPTURE/],
        [source.replace(RUNTIME_VALUE_CONTEXT, '').replace(capture, capture + '\n' + RUNTIME_VALUE_CONTEXT), /INVALID_IMPORTED_CONTEXT_CAPTURE/],
        [source.replace(capture, '').replace(reference, 'createNewIntent()'), /UNCAPTURED_CONTEXT_ARGUMENT/],
      ];
      for (const [changed, expected] of malformed) {
        assert.notEqual(changed, source);
        assert.throws(() => parseLuaToBlocklyState(changed), expected);
      }
      // A legacy scalar literal has the same value at create and at callback.
      const legacy = source.replace(capture, '').replace(reference, '12');
      const restored = parseLuaToBlocklyState(legacy);
      workspace.clear(); Blockly.serialization.workspaces.load(restored, workspace);
      const regenerated = generateWorkspaceLua(workspace, 'legacy-literal-restored');
      assert.ok(regenerated.includes(capture) && regenerated.includes(reference));
      assert.equal(workspace.getBlocksByType('npc_give_type', false)[0].getFieldValue('TYPE_ID'), 12);
      assert.equal(workspace.getBlocksByType('npc_var_ref', false)[0].getFieldValue('NAME'), 'readValue');
    } finally { workspace.dispose(); }
  });

  it('keeps legacy read syntax importable and rejects unsupported numeric mutations', () => {
    const lua = (body: string) => `function sqliteGetHook_legacy(dialogObject)\n${body}\nreturn 0\nend\nfunction create(dialogObject, bindings)\nlocal root = luajava.newInstance(TextEntry, "Root", 0)\nlocal node = luajava.newInstance(TextEntry, "Read", 0)\nlocal done = luajava.newInstance(TextEntry, "Done", 0)\nlocal hook = luajava.newInstance(HookLua, "sqliteGetHook_legacy", {})\nfactory:setRootEntry(root)\nroot:add(node, "Read")\nnode:setHook(hook)\nnode:addReaction(hook, 0, done)\nend`;
    const legacy = parseLuaToBlocklyState(lua('local readValue = (_dbGet("SELECT value FROM custom WHERE player = ?", player) or 0)'));
    assert.equal(legacy.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.fields.VAR, 'readValue');
    assert.throws(() => parseLuaToBlocklyState(lua('_memIncrement(player, "key", unknown)')), /Unsupported imported numeric input/);
  });

  it('synchronizes only known constants, warns on unresolved references and guards reentrant updates', () => {
    const declaration = (name: string, value: string) => ({ type: 'npc_lua_var', getFieldValue: (key: string) => ({ NAME: name, VALUE: value }[key]) });
    const reference = (name?: string, connected = true): any => ({ type: 'npc_var_ref', getFieldValue: () => name, getParent: () => connected ? {} : null, setWarningText: (message: unknown) => { referenceWarnings.push(message); } });
    const referenceWarnings: unknown[] = [];
    const empty = reference(); const floating = reference('unknown', false); const known = reference('known'); const absent = reference('absent');
    const noParent = reference('withoutParent'); delete noParent.getParent;
    const refs = [empty, floating, known, absent, noParent, { type: 'npc_say' }];
    const declarations = [declaration('known', '7'), declaration('text', 'abc'), declaration('', '')];
    assert.deepEqual(collectDeclaredVariablesFromBlocks(undefined), new Map());
    updateVariableReferenceWarnings(undefined); syncVariableDisplays(undefined);
    updateVariableReferenceWarnings({ getAllBlocks: () => [...declarations, ...refs] });
    assert.deepEqual(referenceWarnings, ['Select a variable.', null, null, 'Variable not initialized: absent', null]);
    const disconnectedEmpty = reference('', false);
    updateVariableReferenceWarnings({ getAllBlocks: () => [disconnectedEmpty] }); assert.equal(referenceWarnings.at(-1), null);
    assert.deepEqual(getMissingConnectedVariables([...declarations, ...refs, reference('z'), reference('a')]), ['a', 'absent', 'z']);
    const updates: unknown[] = [];
    const numeric = (name: string, current: string, hasField = true): any => ({ type: 'npc_memory_increment', getInputTargetBlock: () => reference(name),
      getField: () => hasField ? { getValue: () => current, setValue: (value: unknown) => { updates.push(value); syncVariableDisplays(workspace); } } : null });
    const workspace = { getAllBlocks: () => [...declarations, numeric('known', '0'), numeric('known', '7'), numeric('known', '0', false), numeric('text', '0'),
      { type: 'npc_memory_increment' }, { type: 'npc_memory_increment', getInputTargetBlock: () => ({ type: 'other' }) }, numeric('', '0'),
      { ...numeric('known', '0'), type: 'npc_memory_set' }] };
    syncVariableDisplays(workspace); assert.deepEqual(updates, ['7', '7']);
  });

  it('preserves binding order and workspace order within each variable-bound block type', () => {
    const calls: string[] = [];
    const declaration = { type: 'npc_lua_var', getFieldValue: key => key === 'NAME' ? 'quantity' : '7' };
    const reference = { type: 'npc_var_ref', getFieldValue: () => 'quantity' };
    const block = (type: string, id: string) => ({ type, getInputTargetBlock: () => reference,
      getField: () => ({ getValue: () => '0', setValue: value => calls.push(id + '=' + value) }) });
    syncVariableDisplays({ getAllBlocks: () => [declaration, block('npc_memory_set', 'first-memory'),
      block('npc_give_type', 'grant'), block('npc_memory_set', 'second-memory')] });
    assert.deepEqual(calls, ['grant=7', 'first-memory=7', 'second-memory=7']);
  });

  it('retains SQL read successors and variable sockets after real Blockly import and regeneration', () => {
    for (const [type, input] of [
      ['npc_memory_set', 'VALUE_VAR'], ['npc_memory_increment', 'AMOUNT_VAR'],
      ['npc_sqlite_set', 'VALUE_VAR'], ['npc_sqlite_increment', 'AMOUNT_VAR'],
      ['npc_give_type', 'COUNT_VAR'], ['npc_sell_item', 'PRICE_VAR'], ['npc_spawn_crew', 'PRICE_VAR'],
      ['npc_activate_block', 'X_VAR'], ['npc_move_to', 'Y_VAR'], ['npc_is_at_block', 'Z_VAR'],
      ['npc_check_credits', 'AMOUNT_VAR'], ['npc_check_player_value', 'VALUE_VAR'],
    ]) {
      const workspace = workspaceFor(read({ type, fields: type.startsWith('npc_sqlite_') ? { TABLE: 'custom', COL: 'value' } : {}, inputs: { [input]: ref() } }));
      try {
        const parsed = parseLuaToBlocklyState(generateWorkspaceLua(workspace, 'before'));
        const action = parsed.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
        assert.equal(action.type, 'npc_sqlite_get');
        assert.equal(action.next.block.type, type);
        assert.equal(action.next.block.inputs[input].block.fields.NAME, 'readValue');
        workspace.clear(); Blockly.serialization.workspaces.load(parsed, workspace);
        assert.match(generateWorkspaceLua(workspace, 'after'), /__npc_value\(__npc_values, "readValue"\)/);
      } finally { workspace.dispose(); }
    }
  });

  it('retains runtime references in typed condition fields, including defaults and coordinates', () => {
    for (const [type, names] of [
      ['npc_cond_player_value', ['VALUE_VAR']], ['npc_cond_is_at_block', ['X_VAR', 'Y_VAR', 'Z_VAR']],
      ['npc_cond_sqlite_value', ['DEFAULT_VAR', 'VALUE_VAR']], ['npc_cond_sqlite_number', ['DEFAULT_VAR', 'VALUE_VAR']],
      ['npc_cond_sqlite_text', ['DEFAULT_VAR', 'VALUE_VAR']], ['npc_cond_memory_number', ['DEFAULT_VAR', 'VALUE_VAR']],
      ['npc_cond_memory_text', ['DEFAULT_VAR', 'VALUE_VAR']],
    ] as const) {
      const condition = { type, fields: type.startsWith('npc_cond_sqlite_') ? { TABLE: 'custom', COL: 'value' } : {}, inputs: Object.fromEntries(names.map(name => [name, ref()])) };
      const workspace = workspaceFor(read({ type: 'npc_if_condition', inputs: { COND: { block: condition } } }));
      try {
        const parsed = parseLuaToBlocklyState(generateWorkspaceLua(workspace, 'before'));
        const restored = parsed.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.next.block.inputs.COND.block;
        // The historical untyped SQL-value alias imports as the canonical
        // typed number predicate; all explicit variable sockets stay owned.
        assert.equal(restored.type, type === 'npc_cond_sqlite_value' ? 'npc_cond_sqlite_number' : type);
        for (const name of names) assert.equal(restored.inputs[name].block.fields.NAME, 'readValue');
        workspace.clear(); Blockly.serialization.workspaces.load(parsed, workspace);
        assert.match(generateWorkspaceLua(workspace, 'after'), /__npc_value\(__npc_values, "readValue"\)/);
      } finally { workspace.dispose(); }
    }
  });

  it('recognizes SQL read declarations without copying an unknown runtime value into literal fields', () => {
    const workspace = workspaceFor(read({ type: 'npc_memory_set', fields: { KEY: 'copied', MODE: 'raw', VALUE: 'untouched' }, inputs: { VALUE_VAR: ref() } }));
    try {
      assert.deepEqual(getMissingConnectedVariables(workspace.getAllBlocks(false)), []);
      syncVariableDisplays(workspace);
      assert.equal(workspace.getBlocksByType('npc_memory_set', false)[0].getFieldValue('VALUE'), 'untouched');
      workspace.getBlocksByType('npc_sqlite_get', false)[0].setEnabled(false);
      assert.equal(getMissingConnectedVariables(workspace.getAllBlocks(false).filter(b => b.isEnabled())).includes('readValue'), true);
    } finally { workspace.dispose(); }
  });

  it('keeps the successor and nil-aware value in a context allocated by each create call', () => {
    const workspace = workspaceFor(read({ type: 'npc_memory_set', fields: { KEY: 'copied' }, inputs: { VALUE_VAR: ref() } }));
    try {
      const lua = generateWorkspaceLua(workspace, 'context');
      assert.match(lua, /function create\(dialogObject, bindings\)[\s\S]*local __npc_values =/);
      assert.match(lua, /if _value == nil then _value = false end/);
      assert.match(lua, /__npc_values\.values\["readValue"\] = _value/);
      assert.match(lua, /local __npc_mutation_value = .*__npc_value\(__npc_values, "readValue"\)/);
      assert.match(lua, /_memSet\(player, "copied", __npc_mutation_value\)/);
      assert.match(lua, /INVALID_CONDITION_REFERENCE/);
      assert.match(lua, /bindings:put\("__npc_context_instance_/);
      assert.doesNotMatch(lua, /local readValue =|or false/);
    } finally { workspace.dispose(); }
  });

  it('evaluates native scalar variable arguments when the action runs, not at dialog creation', () => {
    const workspace = workspaceFor(read({ type: 'npc_give_type', fields: { TYPE_ID: 12, COUNT: 1 }, inputs: { COUNT_VAR: ref() } }));
    try {
      const lua = generateWorkspaceLua(workspace, 'late-argument');
      assert.match(lua, /__npc_values\.bound_\d+ = \{12\}/);
      assert.match(lua, /function\(_contextDialog\) return __npc_result_\d+\(_contextDialog, __npc_values, __npc_values\.bound_\d+\[1\], __npc_value\(__npc_values, "readValue"\)\) end/);
      assert.doesNotMatch(lua, /newInstance\(HookLua,[^\n]*\{[^}]*readValue/);
    } finally { workspace.dispose(); }
  });

  it('rejects ambiguous constant/read names and invalid SQL identifiers before export', () => {
    const workspace = workspaceFor(read());
    try {
      const declaration = workspace.newBlock('npc_lua_var'); declaration.setFieldValue('readValue', 'NAME');
      assert.throws(() => generateWorkspaceLua(workspace, 'collision'), /AMBIGUOUS_RUNTIME_VARIABLE/);
      declaration.dispose();
      const getter = workspace.getBlocksByType('npc_sqlite_get', false)[0];
      getter.setFieldValue('bad; DROP TABLE custom', 'COL');
      assert.throws(() => generateWorkspaceLua(workspace, 'invalid-column'), /INVALID_SQL_IDENTIFIER/);
      getter.setFieldValue('value', 'COL'); getter.setFieldValue('end', 'VAR');
      assert.throws(() => generateWorkspaceLua(workspace, 'invalid-variable'), /Invalid Lua identifier/);
    } finally { workspace.dispose(); }
  });
});
