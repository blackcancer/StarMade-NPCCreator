/** Closed module/SQL variable contracts and authoring parity; native/runtime receipts remain separately qualified. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import Blockly from 'blockly';
import { compileDialogue, decodeDialogueInput, dialogueFromScript, dialogueFromGenerator, Hooks, HsqlState,
  DialogNode, ScriptDefinition, LuaEmitter, type DialogueIR, type DialogueAction, type DialogueRuntimeRead,
  type DialogueActionBinding, type DialogueModuleVariable } from '../src/index.js';
import { decodeDialogueRuntimeRead, validateDialogueRuntimeReadPersistence, createDialogueRuntimeReadHook,
  decodeDialogueActionBindings, createDialogueBoundActionHook, readDialogueVariableHook, decodeDialogueModuleVariables,
  emitDialogueModuleVariables, DIALOGUE_RUNTIME_READ_MARKER, DIALOGUE_BOUND_ACTION_MARKER } from '../src/core/DialogueVariables.js';
import { decodeDialogueVariableReference, compileDialogueVariableReference, type DialogueVariableReference } from '../src/core/DialogueVariables.js';
import { decodeDialogueCondition, compileDialogueCondition, dialogueConditionReferences, validateDialogueConditionVariables,
  type DialogueCondition } from '../src/core/DialogueConditions.js';
import { runtimeValueExpression, RUNTIME_VALUE_CONTEXT, RUNTIME_VALUE_HELPER } from '../src/emitter/RuntimeVariables.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { boundActionFromBlock, boundActionBlock } from '../ui/src/generator/variables.js';
import { createState } from '../ui/src/generator/state.js';
import { createDialogueActionHook } from '../src/core/DialogueActions.js';
import { decodeDialoguePersistentRead, compileDialoguePersistentRead, dialoguePersistentReadReferences, type DialoguePersistentRead } from '../src/core/DialoguePersistentReads.js';
import { dialogueRuntimeReadReferences, validateDialogueVariableReferences } from '../src/core/DialogueVariables.js';
import { dialogueDisplayReferences } from '../src/core/DialogueDisplays.js';
import { dialogueModuleVariableFromVisual } from '../src/core/DialogueVariables.js';
import { isDialoguePersistentMutationKind, decodeDialoguePersistentMutation } from '../src/core/DialoguePersistentMutations.js';

const read: DialogueRuntimeRead = { table: 'custom', column: 'value', variable: 'quantity', defaultValue: 1 };
const action: DialogueAction = { kind: 'grant-blocks', typeId: 424, count: 1 };
const bindings: DialogueActionBinding[] = [{ property: 'count', variable: 'quantity' }];
function project(): DialogueIR {
  return { version: 1, name: 'variables', root: 'read', persistence: { profile: 'hsqldb-world/v1',
    scope: { projectId: 'variables', moduleId: 'npc' }, features: [],
    tables: [{ name: 'custom', columns: 'player VARCHAR(255) PRIMARY KEY, value INTEGER' }] }, nodes: [
    { id: 'read', kind: 'text', text: '...', duration: 0, choices: [], runtimeRead: read, reactions: [{ code: 0, target: 'grant' }] },
    { id: 'grant', kind: 'text', text: 'Granting...', duration: 0, choices: [], action, bindings,
      reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] },
    { id: 'yes', kind: 'text', text: 'Given', duration: 0, choices: [] },
    { id: 'no', kind: 'text', text: 'Full', duration: 0, choices: [] },
  ] };
}
function api(input = project()): ScriptDefinition {
  const db = new HsqlState({ projectId: 'variables', moduleId: 'npc' });
  db.defineTable('custom', { player: 'VARCHAR(255) PRIMARY KEY', value: 'INTEGER' });
  const script = new ScriptDefinition({ name: input.name, db, variables: input.variables });
  const nodes = new Map(input.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
  for (const node of input.nodes) {
    const native = nodes.get(node.id)!;
    if (node.runtimeRead) native.setHook(db.runtimeReadHook(node.runtimeRead));
    if (node.condition) native.setHook(db.conditionHook(node.condition));
    if (node.action) native.setHook(node.bindings ? Hooks.boundAction(node.action, node.bindings)
      : isDialoguePersistentMutationKind(node.action.kind) ? db.mutationHook(decodeDialoguePersistentMutation(node.action).action!)
        : createDialogueActionHook(node.action));
    for (const route of node.reactions ?? []) native.addReaction(route.code, nodes.get(route.target)!);
    for (const choice of node.choices) native.addChoice(choice.label, nodes.get(choice.target)!);
  }
  script.root = nodes.get(input.root)!; return script;
}
function workspaceFor(block: object): Blockly.Workspace {
  registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [
    { type: 'npc_sqlite_table', fields: { TABLE: 'custom', COLS: 'player VARCHAR(255) PRIMARY KEY, value INTEGER' } },
    { type: 'npc_greeting', fields: { TEXT: 'Root', PROJECT_ID: 'variables', MODULE_ID: 'npc' }, inputs: {
      CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Read' }, inputs: { ACTIONS: { block: {
        type: 'npc_sqlite_get', fields: { TABLE: 'custom', COL: 'value', VAR: 'quantity', DEFAULT: '1' }, next: { block },
      } } } } },
    } },
  ] } }, workspace); return workspace;
}
const reference = { block: { type: 'npc_var_ref', fields: { NAME: 'quantity' } } };

describe('Shared variable scopes and native bindings', () => {
  it('adapts an unbound native action after a SQL read without inventing a binding declaration', () => {
    const original = project();
    const input: DialogueIR = { ...original, nodes: original.nodes.map(node => node.id === 'grant' ? { ...node,
      action: { kind: 'gravity', active: true }, bindings: undefined,
      reactions: [{ code: 0, target: 'yes' }, { code: 1, target: 'yes' }, { code: -1, target: 'no' }] } : node) };
    const adapted = dialogueFromScript(api(input)); assert.deepEqual(adapted.diagnostics, []);
    assert.deepEqual(compileDialogue(adapted.ir!), compileDialogue(input));
    assert.equal(adapted.ir!.nodes.find(node => node.id === 'grant')!.bindings, undefined);
  });
  it('shares literal editor module decoding and rejects executable or mislabeled initial values', () => {
    const cases = [
      { name: 'numberValue', mode: 'number', value: '1.5', expected: 1.5 },
      { name: 'textValue', mode: 'text', value: 'execute()', expected: 'execute()' },
      { name: 'rawValue', mode: 'raw', value: 'nil', expected: null },
      { name: 'rawValue', mode: 'raw', value: 'true', expected: true },
      { name: 'rawValue', mode: 'raw', value: 'false', expected: false },
      { name: 'rawValue', mode: 'raw', value: '"text"', expected: 'text' },
      { name: 'rawValue', mode: 'raw', value: '0', expected: 0 },
    ];
    for (const { expected, ...input } of cases) assert.deepEqual(dialogueModuleVariableFromVisual(input), { name: input.name, scope: 'module', value: expected });
    for (const value of [null, [], false, {}, { name: 1, mode: 'number', value: '1' },
      { name: 'value', mode: 'number', value: 1 }, { name: 'value', mode: 'number', value: 'false' },
      { name: 'value', mode: 'future', value: '1' }, { name: 'value', mode: 'raw', value: 'execute()' },
      { name: 'value', mode: 'raw', value: '1', extra: true }]) assert.throws(() => dialogueModuleVariableFromVisual(value));
  });

  it('imports every module scalar from semantic and fluent Lua without evaluating comment or string source', () => {
    const variables: DialogueModuleVariable[] = [
      { name: 'quantity', scope: 'module', value: 5 },
      { name: 'small', scope: 'module', value: 1e-7 },
      { name: 'fraction', scope: 'module', value: -1.5 },
      { name: 'minimum', scope: 'module', value: -9007199254740991 },
      { name: 'maximum', scope: 'module', value: 9007199254740991 },
      { name: 'enabled', scope: 'module', value: true },
      { name: 'disabled', scope: 'module', value: false },
      { name: 'unset', scope: 'module', value: null },
      { name: 'message', scope: 'module', value: 'é\n"execute()"; pretend = true' },
    ];
    const input: DialogueIR = { version: 1, name: 'module_literals', root: 'menu', variables, nodes: [
      { id: 'menu', kind: 'text', text: 'Root', duration: 0, choices: [{ label: 'Grant', target: 'grant' }] },
      { id: 'grant', kind: 'text', text: 'Granting...', duration: 0, choices: [], action, bindings,
        reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] },
      { id: 'yes', kind: 'text', text: 'Given', duration: 0, choices: [] },
      { id: 'no', kind: 'text', text: 'Full', duration: 0, choices: [] },
    ] };
    const script = new ScriptDefinition({ name: input.name, variables, preamble: [
      '--[=[\npretend = true\nlocal counterfeit = 12\n]=]',
    ] });
    const granted = new DialogNode('grant', 'Granting...', 0).setHook(Hooks.boundAction(action, bindings))
      .addReaction(0, new DialogNode('yes', 'Given', 0)).addReaction(-1, new DialogNode('no', 'Full', 0));
    script.root = new DialogNode('menu', 'Root', 0).addChoice('Grant', granted);
    const compiled = compileDialogue(input); assert.deepEqual(compiled.diagnostics, []);
    const expected = [...variables].sort((a, b) => a.name.localeCompare(b.name));
    for (const source of [compiled.lua!, LuaEmitter.emit(script)]) {
      const workspace = new Blockly.Workspace();
      registerAllBlocks(Blockly);
      try {
        Blockly.serialization.workspaces.load(parseLuaToBlocklyState(source), workspace);
        assert.equal(workspace.getBlocksByType('npc_lua_var', false).length, variables.length);
        assert.equal(workspace.getBlocksByType('npc_give_type', false)[0].getFieldValue('COUNT'), 5);
        const visual = compileWorkspace(workspace, input.name);
        assert.match(visual.lua, /message = "é\\010\\"execute\(\)\\"; pretend = true";/);
        const adapted = dialogueFromGenerator(visual.state, input.name);
        assert.deepEqual(adapted.diagnostics, []);
        assert.deepEqual([...adapted.ir!.variables!].sort((a, b) => a.name.localeCompare(b.name)), expected);
        const bound = adapted.ir!.nodes.find(node => node.bindings)!;
        assert.deepEqual(bound.action, action); assert.deepEqual(bound.bindings, bindings);
        workspace.clear();
        Blockly.serialization.workspaces.load(parseLuaToBlocklyState(visual.lua), workspace);
        assert.deepEqual(dialogueFromGenerator(compileWorkspace(workspace, input.name).state, input.name), adapted);
      } finally { workspace.dispose(); }
    }
  });

  it('uses only valid owned module hints in masked native fields and keeps the reference authoritative', () => {
    const count = (hint: unknown) => boundActionBlock(action, bindings, { quantity: hint });
    assert.equal(count(5).fields.COUNT, 5);
    for (const hint of [null, false, true, '5', 0, -1, 1.5, 2147483648, Infinity]) {
      const block = count(hint);
      assert.equal(block.fields.COUNT, 1);
      assert.equal(block.inputs.COUNT_VAR.block.fields.NAME, 'quantity');
    }
    assert.equal(boundActionBlock(action, bindings, Object.create({ quantity: 7 })).fields.COUNT, 1);
    assert.equal(boundActionBlock({ kind: 'spawn-crew', cost: 0 },
      [{ property: 'cost', variable: 'fee' }], { fee: 12 }).fields.PRICE, 12);
    assert.equal(boundActionBlock({ kind: 'spawn-crew', cost: 0 },
      [{ property: 'cost', variable: 'fee' }], { fee: 2147483648 }).fields.PRICE, 0);
    assert.equal(boundActionBlock({ kind: 'move-to', x: 0, y: 0, z: 0 },
      [{ property: 'x', variable: 'where' }], { where: -4 }).fields.X, -4);
  });

  it('owns eager SQL defaults and typed persistent fallbacks with precise declaration paths', () => {
    const ref: DialogueVariableReference = { kind: 'variable', scope: 'module', name: 'fallbackValue' };
    const source = { ...read, defaultValue: ref }, hook = createDialogueRuntimeReadHook(source);
    assert.deepEqual(readDialogueVariableHook(hook.body.join('\n'), [], []), { runtimeRead: source });
    assert.deepEqual(dialogueRuntimeReadReferences(source), [{ reference: ref, property: 'defaultValue' }]);
    assert.deepEqual(dialogueRuntimeReadReferences(read), []);
    assert.deepEqual(dialogueRuntimeReadReferences(Object.assign({}, source, { variable: '' })), []);
    const clear = hook.body.findIndex(line => line.includes('initialized["quantity"] = nil'));
    const evaluate = hook.body.findIndex(line => line.includes('local __npc_read_fallback'));
    const jdbc = hook.body.findIndex(line => line.includes('local _value = _dbGet'));
    assert.ok(clear < evaluate && evaluate < jdbc);
    assert.match(hook.body.join('\n'), /if _value == nil then _value = __npc_read_fallback end/);
    assert.deepEqual(validateDialogueVariableReferences([{ reference: ref, property: 'defaultValue' }], new Set(['fallbackValue']), new Set()),
      [{ code: 'UNDECLARED_VARIABLE_REFERENCE', property: 'defaultValue.name' }]);
    assert.deepEqual(validateDialogueVariableReferences([{ reference: ref, property: 'defaultValue' }], new Set(), new Set(['fallbackValue'])), []);
    assert.equal(decodeDialogueModuleVariables([{ name: 'owner', scope: 'module', value: ref }]).variables, null);
    const original = project(), input = { ...original, nodes: original.nodes.map((node, index) => index === 0 ? { ...node, runtimeRead: source } : node) };
    assert.ok(compileDialogue(input).diagnostics.some(d => d.property === 'runtimeRead.defaultValue.name'));
    const valid = { ...input, variables: [{ name: 'fallbackValue', scope: 'module' as const, value: false }] };
    assert.deepEqual(compileDialogue(valid).diagnostics, []);
    assert.deepEqual(compileDialogue(dialogueFromScript(api(valid)).ir!), compileDialogue(valid));
    assert.throws(() => LuaEmitter.emit(api(input)), (error: Error & { diagnostics: { code: string; property: string }[] }) =>
      error.diagnostics.some(diagnostic => diagnostic.code === 'UNDECLARED_VARIABLE_REFERENCE' && diagnostic.property === 'runtimeRead.defaultValue.name'));
    const editableRoot = { ...valid, root: 'menu', nodes: [
      { id: 'menu', kind: 'text' as const, text: 'Menu', duration: 0, choices: [{ label: 'Read', target: valid.root }] }, ...valid.nodes,
    ] };
    assert.throws(() => parseLuaToBlocklyState(compileDialogue(editableRoot).lua!), /UNSUPPORTED_EDITOR_RUNTIME_DEFAULT/);
    const reads: DialoguePersistentRead[] = [
      { kind: 'memory-number', key: 'missing', defaultValue: ref }, { kind: 'memory-text', key: 'missing', defaultValue: ref },
      { kind: 'world-number', key: 'missing', defaultValue: ref }, { kind: 'world-text', key: 'missing', defaultValue: ref },
      { kind: 'table-number', table: 'custom', column: 'value', defaultValue: ref },
      { kind: 'table-text', table: 'custom', column: 'value', defaultValue: ref },
    ];
    for (const read of reads) {
      const decoded = decodeDialoguePersistentRead(read); assert.deepEqual(decoded.diagnostics, []);
      assert.deepEqual(dialoguePersistentReadReferences(read), [{ reference: ref, property: 'defaultValue' }]);
      assert.match(compileDialoguePersistentRead(read).lua!, /local __npc_read_fallback/);
      assert.equal(decodeDialoguePersistentRead({ ...read, defaultValue: { ...ref, scope: 'world' } }).read, null);
      assert.deepEqual(dialogueDisplayReferences({ read, target: 'text', transform: 'identity', text: '%s', duration: 2000 }),
        [{ reference: ref, property: 'read.defaultValue' }]);
      const predicate: DialogueCondition = { kind: 'persistent', read, operator: '==', value: read.kind.endsWith('text') ? '' : 0 };
      assert.deepEqual(dialogueConditionReferences(predicate), [{ reference: ref, property: 'read.defaultValue' }]);
    }
    assert.deepEqual(dialoguePersistentReadReferences({ kind: 'memory-exists', key: 'missing' }), []);
    assert.deepEqual(dialoguePersistentReadReferences({ kind: 'memory-number', key: 'missing', defaultValue: 0 }), []);
    assert.deepEqual(dialoguePersistentReadReferences(Object.assign({}, reads[0], { key: '' })), []);
    assert.deepEqual(dialogueDisplayReferences({ read: { kind: 'conversation-state' }, target: 'text', transform: 'identity', text: '%s', duration: 0 }), []);
  });

  it('guards all dynamic scalar domains and clears stale SQL slots before eager defaults in installed LuaJ', () => {
    const ref: DialogueVariableReference = { kind: 'variable', scope: 'conversation', name: 'fallback' };
    const readWithDefault = createDialogueRuntimeReadHook({ ...read, defaultValue: ref });
    const selfReference = createDialogueRuntimeReadHook({ ...read, defaultValue: { ...ref, name: 'quantity' } });
    const domains = ['number', 'text', 'boolean', 'nonnegative-integer', 'int32', 'nonnegative-int', 'duration-ms', 'scalar', 'nullable-scalar'] as const;
    const checks = domains.map(domain => 'local function check_' + domain.replaceAll('-', '_') + '() return ' + compileDialogueVariableReference(ref, domain) + ' end').join('\n');
    const memoryNumber = compileDialoguePersistentRead({ kind: 'memory-number', key: 'value', defaultValue: ref }).lua!;
    const memoryText = compileDialoguePersistentRead({ kind: 'memory-text', key: 'value', defaultValue: ref }).lua!;
    const source = `${RUNTIME_VALUE_HELPER}
${RUNTIME_VALUE_CONTEXT}
${checks}
local observed=nil
local jdbcReads=0
local function _playerKey() return "Alice" end
local function _moduleKey(value) return value end
local function _dbGet() jdbcReads=jdbcReads+1; return observed end
local function _memGetText(player,key,fallback) jdbcReads=jdbcReads+1; if observed==nil then return fallback end; return observed end
local dialogObject={}
local function readValue() ${readWithDefault.body.join('\n')} end
local function readSelf() ${selfReference.body.join('\n')} end
local function memoryNumber() return ${memoryNumber} end
local function memoryText() return ${memoryText} end
local function fails(fn,expected)
  local ok,err=pcall(fn); assert(not ok and tostring(err):find(expected,1,true),tostring(err))
end
__npc_values.initialized.fallback=true
__npc_values.values.fallback=5
assert(check_number()==5 and check_nonnegative_integer()==5 and check_int32()==5)
assert(check_nonnegative_int()==5 and check_duration_ms()==5 and check_scalar()==5 and check_nullable_scalar()==5)
assert(memoryNumber()==5)
observed=12; assert(memoryNumber()==12)
__npc_values.values.fallback="wrong"
local before=jdbcReads
fails(memoryNumber,"INVALID_CONDITION_REFERENCE"); assert(jdbcReads==before,"invalid eager numeric fallback performed JDBC")
__npc_values.values.fallback="ready"; observed=nil
assert(check_text()=="ready" and check_scalar()=="ready" and memoryText()=="ready")
__npc_values.values.fallback=string.rep("é",65536); assert(check_scalar()==__npc_values.values.fallback)
__npc_values.values.fallback=false
assert(check_boolean()==false and check_scalar()==false and check_nullable_scalar()==false)
assert(readValue()==0 and __npc_value(__npc_values,"quantity")==false)
observed=0; assert(readValue()==0 and __npc_value(__npc_values,"quantity")==0)
__npc_values.values.fallback=nil; observed=nil
assert(check_nullable_scalar()==nil)
assert(readValue()==0 and __npc_values.initialized.quantity==true and __npc_values.values.quantity==nil)
fails(check_scalar,"INVALID_CONDITION_REFERENCE")
__npc_values.values.fallback={}
before=jdbcReads
fails(readValue,"INVALID_CONDITION_REFERENCE")
assert(jdbcReads==before and __npc_values.initialized.quantity==nil,"failed fallback exposed a stale read")
__npc_values.values.fallback=3
__npc_values.initialized.quantity=true; __npc_values.values.quantity=999
fails(readSelf,"UNINITIALIZED_RUNTIME_VARIABLE")
assert(__npc_values.initialized.quantity==nil)
for _,bad in ipairs({0/0,1/0,-1/0,9007199254740992,-9007199254740992}) do
  __npc_values.values.fallback=bad
  fails(check_number,"INVALID_CONDITION_REFERENCE")
  fails(check_scalar,"INVALID_CONDITION_REFERENCE")
end
for _,bad in ipairs({-1,0.5,2147483648}) do
  __npc_values.values.fallback=bad; fails(check_nonnegative_int,"INVALID_CONDITION_REFERENCE")
end
__npc_values.values.fallback=-1; fails(check_duration_ms,"INVALID_CONDITION_REFERENCE")
__npc_values.values.fallback=2147483647001; fails(check_duration_ms,"INVALID_CONDITION_REFERENCE")
__npc_values.values.fallback=1; fails(check_boolean,"INVALID_CONDITION_REFERENCE"); fails(check_text,"INVALID_CONDITION_REFERENCE")
__npc_values.values.fallback=3; observed="corrupt"
fails(memoryNumber,"PERSISTENT_NUMBER_REQUIRED")
__npc_values.values.fallback="ready"; observed=false
fails(memoryText,"PERSISTENT_TEXT_REQUIRED")
print("LUAJ_DYNAMIC_DEFAULTS_COMPLETE")`;
    const result = spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar', 'lua', '-'], { input: source, encoding: 'utf8', timeout: 15000 });
    assert.equal(result.error, undefined); assert.equal(result.status, 0); assert.equal(result.stderr, '');
    assert.match(result.stdout, /LUAJ_DYNAMIC_DEFAULTS_COMPLETE/);
    const wrong = source.replace('if _value == nil then _value = __npc_read_fallback end', 'if not _value then _value = 99 end');
    assert.notEqual(wrong, source);
    const rejected = spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar', 'lua', '-'], { input: wrong, encoding: 'utf8', timeout: 15000 });
    assert.ok(rejected.status !== 0 || rejected.stderr.includes('assertion failed'));
    assert.doesNotMatch(rejected.stdout, /LUAJ_DYNAMIC_DEFAULTS_COMPLETE/);
  });

  it('shares dynamic persistent mutations and defaults across actual Blockly, semantic IR and exact imports', () => {
    const cases = [
      { type: 'npc_memory_set', fields: { KEY: 'bound', MODE: 'raw', VALUE: 'masked()' }, inputs: { VALUE_VAR: reference } },
      { type: 'npc_memory_increment', fields: { KEY: 'bound', AMOUNT: 0 }, inputs: { AMOUNT_VAR: reference } },
      { type: 'npc_sqlite_set', fields: { TABLE: 'custom', COL: 'value', VALUE: 'masked()' }, inputs: { VALUE_VAR: reference } },
      { type: 'npc_sqlite_increment', fields: { TABLE: 'custom', COL: 'value', AMOUNT: 0 }, inputs: { AMOUNT_VAR: reference } },
      ...['npc_cond_memory_number', 'npc_cond_memory_text', 'npc_cond_sqlite_number', 'npc_cond_sqlite_text'].map(type => ({
        type: 'npc_if_condition', inputs: { COND: { block: { type,
          fields: { KEY: 'bound', TABLE: 'custom', COL: 'value', VALUE: 0, OP: '==', DEFAULT: '' },
          inputs: { DEFAULT_VAR: reference, VALUE_VAR: reference } } } },
      })),
    ];
    for (const block of cases) {
      const workspace = workspaceFor(block), restored = new Blockly.Workspace();
      try {
        const visual = compileWorkspace(workspace, 'variables');
        const adapted = dialogueFromGenerator(visual.state, 'variables', project().persistence!.scope);
        assert.deepEqual(adapted.diagnostics, []);
        const core = compileDialogue(adapted.ir!); assert.deepEqual(core.diagnostics, []);
        assert.deepEqual(compileDialogue(dialogueFromScript(api(adapted.ir!)).ir!), core);
        Blockly.serialization.workspaces.load(parseLuaToBlocklyState(visual.lua), restored);
        assert.equal(restored.getBlocksByType('npc_var_ref', false).length, block.type === 'npc_if_condition' ? 2 : 1);
        assert.deepEqual(dialogueFromGenerator(compileWorkspace(restored, 'variables').state, 'variables', project().persistence!.scope), adapted);
      } finally { restored.dispose(); workspace.dispose(); }
    }
  });

  it('decodes bounded explicit references and guards every predicate domain without global fallbacks', () => {
    const reference: DialogueVariableReference = { kind: 'variable', scope: 'conversation', name: 'quantity' };
    assert.deepEqual(decodeDialogueVariableReference(reference).reference, reference);
    for (const value of [null, [], { ...reference, kind: 'run()' }, { ...reference, scope: 'world' },
      { ...reference, name: '' }, { ...reference, name: 'a'.repeat(129) }, { ...reference, extra: true }]) {
      assert.equal(decodeDialogueVariableReference(value).reference, null);
    }
    assert.throws(() => compileDialogueVariableReference(Object.assign({}, reference, { name: '' }), 'number'), /INVALID_VARIABLE_REFERENCE/);
    for (const domain of ['number', 'text', 'boolean', 'nonnegative-integer', 'int32'] as const) {
      assert.match(compileDialogueVariableReference(reference, domain), /__npc_value\(__npc_values, "quantity"\)/);
      assert.match(compileDialogueVariableReference({ ...reference, scope: 'module' }, domain), /local value = quantity;/);
    }
    const cases: DialogueCondition[] = [
      { kind: 'credits', operator: '>=', amount: reference },
      { kind: 'at-block', x: reference, y: 0, z: reference },
      { kind: 'persistent', read: { kind: 'memory-number', key: 'visits', defaultValue: 0 }, operator: '==', value: reference },
      { kind: 'persistent', read: { kind: 'memory-text', key: 'name', defaultValue: '' }, operator: '==', value: reference },
      { kind: 'persistent', read: { kind: 'flag', flagName: 'done' }, operator: '==', value: reference },
      { kind: 'observed', read: { kind: 'conversation-state' }, operator: '==', value: reference },
      { kind: 'observed', read: { kind: 'player-value', property: 'creative' }, operator: '==', value: reference },
      { kind: 'observed', read: { kind: 'player-value', property: 'health' }, operator: '>=', value: reference },
    ];
    for (const condition of cases) {
      assert.deepEqual(decodeDialogueCondition(condition).condition, condition);
      assert.match(compileDialogueCondition(condition).lua!, /INVALID_CONDITION_REFERENCE/);
      assert.ok(dialogueConditionReferences(condition).length > 0);
      assert.deepEqual(validateDialogueConditionVariables(condition, new Set(['quantity']), new Set()), []);
      assert.ok(validateDialogueConditionVariables(condition, new Set(), new Set(['quantity'])).length);
    }
    assert.deepEqual(dialogueConditionReferences({ kind: 'constant', value: true }), []);
    const malformed = { ...cases[0] }; Reflect.set(malformed, 'amount', { ...reference, name: '' });
    assert.deepEqual(dialogueConditionReferences(malformed), []);
    const tree: DialogueCondition = { kind: 'not', operand: { kind: 'any', operands: [cases[0],
      { kind: 'all', operands: [{ kind: 'constant', value: true }, cases[1]] }] } };
    assert.equal(dialogueConditionReferences(tree).length, 3);
    const input = project();
    const boundCondition = { ...input, nodes: input.nodes.map((node, index) => index === 1
      ? { ...node, action: undefined, bindings: undefined, condition: cases[0] } : node) };
    assert.deepEqual(compileDialogue(boundCondition).diagnostics, []);
    const missing = { ...boundCondition, root: 'grant', nodes: boundCondition.nodes.slice(1) };
    assert.ok(compileDialogue(missing).diagnostics.some(d => d.code === 'UNDECLARED_VARIABLE_REFERENCE'));
    assert.deepEqual(compileDialogue({ ...missing, variables: [{ name: 'quantity', scope: 'module', value: 5 }] }).diagnostics.map(d => d.code), ['UNDECLARED_VARIABLE_REFERENCE']);
    const moduleCondition: DialogueCondition = { kind: 'credits', operator: '>=', amount: { ...reference, scope: 'module' } };
    const moduleInput = { ...missing, variables: [{ name: 'quantity', scope: 'module' as const, value: 5 }],
      nodes: missing.nodes.map((node, index) => index === 0 ? { ...node, condition: moduleCondition } : node) };
    assert.deepEqual(compileDialogue(moduleInput).diagnostics, []);
    assert.deepEqual(validateDialogueConditionVariables(moduleCondition, new Set(), new Set(['quantity'])), []);
    const source = `${RUNTIME_VALUE_HELPER}
      ${RUNTIME_VALUE_CONTEXT}
      __npc_values.initialized.quantity=true
      local function failed(body) local ok,error=pcall(body); assert(not ok and tostring(error):find("INVALID_CONDITION_REFERENCE",1,true)) end
      __npc_values.values.quantity=5
      assert(${compileDialogueVariableReference(reference, 'number')}==5)
      assert(${compileDialogueVariableReference(reference, 'nonnegative-integer')}==5)
      assert(${compileDialogueVariableReference(reference, 'int32')}==5)
      __npc_values.values.quantity="ready"; assert(${compileDialogueVariableReference(reference, 'text')}=="ready")
      __npc_values.values.quantity=false; assert(${compileDialogueVariableReference(reference, 'boolean')}==false)
      failed(function() return ${compileDialogueVariableReference(reference, 'number')} end)
      __npc_values.values.quantity=nil; failed(function() return ${compileDialogueVariableReference(reference, 'text')} end)
      __npc_values.values.quantity=1; failed(function() return ${compileDialogueVariableReference(reference, 'boolean')} end)
      __npc_values.values.quantity=-1; failed(function() return ${compileDialogueVariableReference(reference, 'nonnegative-integer')} end)
      __npc_values.values.quantity=2147483648; failed(function() return ${compileDialogueVariableReference(reference, 'int32')} end)
      print("LUAJ_TYPED_REFERENCES_COMPLETE")`;
    const result = spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar', 'lua', '-'], { input: source, encoding: 'utf8', timeout: 15000 });
    assert.equal(result.error, undefined); assert.equal(result.status, 0); assert.equal(result.stderr, '');
    assert.match(result.stdout, /LUAJ_TYPED_REFERENCES_COMPLETE/);
  });
  it('decodes scalar defaults, names and closed binding sets without coercion or aliases', () => {
    for (const defaultValue of [null, false, true, 0, -1.5, '', 'é 100%\n"text"']) {
      const decoded = decodeDialogueRuntimeRead({ ...read, defaultValue });
      assert.deepEqual(decoded.diagnostics, []); assert.equal(decoded.read!.defaultValue, defaultValue);
      const hook = createDialogueRuntimeReadHook(decoded.read!);
      assert.deepEqual(readDialogueVariableHook(hook.body.join('\n'), [], []), { runtimeRead: decoded.read });
      assert.ok(hook.body.indexOf('return 0') > 0);
    }
    for (const value of [null, [], false, 1, '', undefined]) assert.equal(decodeDialogueRuntimeRead(value).read, null);
    for (const property of ['table', 'column', 'variable']) for (const value of [null, 1, 'bad-name', 'a'.repeat(129)]) {
      assert.equal(decodeDialogueRuntimeRead({ ...read, [property]: value }).read, null);
    }
    for (const defaultValue of [undefined, [], {}, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, 'a'.repeat(65537)]) {
      assert.equal(decodeDialogueRuntimeRead({ ...read, defaultValue }).read, null);
    }
    assert.equal(decodeDialogueRuntimeRead({ ...read, extra: true }).read, null);
    assert.equal(decodeDialogueRuntimeRead({ ...read, variable: '__npc_values' }).read, null);
    assert.throws(() => createDialogueRuntimeReadHook(Object.assign({}, read, { variable: '' })), /INVALID_DIALOGUE_RUNTIME_READ/);
    const invalidBindings = [null, false, [], [{ property: 'count', variable: 'quantity' }, { property: 'count', variable: 'quantity' }],
      [null], [{ property: 'count', variable: 'bad-name' }], [{ property: 'count', variable: 'quantity', extra: true }],
      [{ property: '__proto__', variable: 'quantity' }], [{ property: 1, variable: 'quantity' }], Array(4).fill(bindings[0])];
    for (const value of invalidBindings) assert.equal(decodeDialogueActionBindings(action, value).bindings, null);
    assert.equal(decodeDialogueActionBindings({ kind: 'hire' }, bindings).bindings, null);
    assert.throws(() => createDialogueBoundActionHook(action, []), /INVALID_ACTION_BINDINGS/);
    const wrong = { ...action }; Reflect.set(wrong, 'count', 0);
    assert.throws(() => createDialogueBoundActionHook(wrong, bindings), /INVALID_BOUND_ACTION/);
    const bound = createDialogueBoundActionHook(action, bindings);
    assert.deepEqual(bound.params, ['424', 'quantity']); assert.notEqual(bound.bindings, bindings);
    assert.deepEqual(readDialogueVariableHook(bound.body.join('\n'), bound.parameterNames!, ['424', runtimeValueExpression('quantity')]), { action, bindings });
    for (const native of [{ kind: 'spawn-crew', cost: 0 }, { kind: 'grant-equipment', equipment: 'laser', cost: 0 },
      { kind: 'grant-meta-item', metaType: 'HELMET', subType: -1, cost: 0 }] satisfies DialogueAction[]) {
      assert.equal(createDialogueBoundActionHook(native, [{ property: 'cost', variable: 'price' }]).params!.at(-1), 'price');
    }
    for (const native of [{ kind: 'activate-block', x: 0, y: -2, z: 3, active: false }, { kind: 'toggle-block', x: 0, y: -2, z: 3 },
      { kind: 'move-to', x: 0, y: -2, z: 3 }] satisfies DialogueAction[]) {
      const hook = createDialogueBoundActionHook(native, [{ property: 'z', variable: 'zValue' }, { property: 'x', variable: 'xValue' }]);
      assert.deepEqual(hook.bindings.map(binding => binding.property), ['x', 'z']);
      assert.match(hook.body.join('\n'), /INVALID_BOUND_COORDINATE/);
      assert.deepEqual(readDialogueVariableHook(hook.body.join('\n'), hook.parameterNames!, hook.params!), { action: native, bindings: hook.bindings });
    }
  });

  it('requires exact owned functions, formals and binding parameters on import', () => {
    assert.equal(readDialogueVariableHook('return 0', [], []), null);
    for (const marker of [DIALOGUE_RUNTIME_READ_MARKER, DIALOGUE_BOUND_ACTION_MARKER]) {
      for (const metadata of ['', '{', 'null', '[]', '{}', '{"extra":true}', '{"action":{"kind":"hire"},"bindings":[]}']) {
        assert.throws(() => readDialogueVariableHook(marker + metadata, [], []), /INVALID_DIALOGUE_VARIABLE_METADATA/);
      }
      assert.throws(() => readDialogueVariableHook('return 0\n' + marker.trimEnd(), [], []), /ALTERED_DIALOGUE_VARIABLE_BODY/);
    }
    for (const hook of [createDialogueRuntimeReadHook(read), createDialogueBoundActionHook(action, bindings)]) {
      for (const [body, names, params] of [[hook.body.join('\n') + '\nreturn 1', hook.parameterNames!, hook.params!],
        [hook.body.join('\n'), ['wrong'], hook.params!], [hook.body.join('\n'), hook.parameterNames!, ['wrong']]] as const) {
        assert.throws(() => readDialogueVariableHook(body, names, params), /ALTERED_DIALOGUE_VARIABLE_BODY/);
      }
    }
  });

  it('validates persistence, runtime declarations and result routes before lowering', () => {
    assert.deepEqual(validateDialogueRuntimeReadPersistence(read, project().persistence), []);
    assert.ok(validateDialogueRuntimeReadPersistence(read, undefined).length);
    assert.ok(validateDialogueRuntimeReadPersistence({ ...read, column: 'missing' }, project().persistence).length);
    assert.ok(validateDialogueRuntimeReadPersistence(Object.assign({}, read, { variable: '' }), project().persistence).length);
    const decoded = decodeDialogueInput(project()); assert.deepEqual(decoded.diagnostics, []);
    const result = compileDialogue(decoded.ir!); assert.deepEqual(result.diagnostics, []);
    assert.ok(result.sourceMap.some(span => span.nodeId === 'read' && span.property.startsWith('runtimeRead.body.')));
    assert.match(result.lua!, /local __npc_values =/); assert.match(result.lua!, /__npc_value\(__npc_values, "quantity"\)/);
    assert.deepEqual(compileDialogue({ ...decoded.ir!, nodes: [...decoded.ir!.nodes].reverse() }), result);
    assert.deepEqual(compileDialogue(dialogueFromScript(api()).ir!), result);
    assert.match(LuaEmitter.emit(api()), /__npc_context_instance_/);
    for (const input of [
      { ...project(), persistence: undefined },
      { ...project(), nodes: project().nodes.map((node, i) => i === 0 ? { ...node, reactions: [] } : node) },
      { ...project(), nodes: project().nodes.map((node, i) => i === 0 ? { ...node, runtimeRead: null } : node) },
      { ...project(), nodes: project().nodes.map((node, i) => i === 1 ? { ...node, bindings: [{ property: 'count', variable: 'missing' }] } : node) },
      { ...project(), nodes: project().nodes.map((node, i) => i === 2 ? { ...node, bindings } : node) },
      { ...project(), nodes: project().nodes.map((node, i) => i === 0 ? { ...node, action: { kind: 'hire' } } : node) },
    ]) assert.equal(decodeDialogueInput(input).ir, null);
    const altered = api(); altered.root!.hook!.body.push('return 1');
    assert.equal(dialogueFromScript(altered).ir, null); assert.throws(() => LuaEmitter.emit(altered), /ALTERED_DIALOGUE_VARIABLE_BODY/);
    const undeclared = api(); undeclared.root = undeclared.root!.reactions[0].target;
    assert.throws(() => LuaEmitter.emit(undeclared), /UNDECLARED_RUNTIME_VARIABLE/);
  });

  it('preserves module initial values, rejects namespace collisions and distinguishes module bindings from SQL entries', () => {
    const variables: DialogueModuleVariable[] = [
      { name: 'quantity', scope: 'module', value: 5 }, { name: 'greeting', scope: 'module', value: 'é\n"%s"' },
      { name: 'flag', scope: 'module', value: false }, { name: 'unset', scope: 'module', value: null },
    ];
    assert.deepEqual(emitDialogueModuleVariables(variables), ['flag = false;', 'greeting = "é\\010\\\"%s\\\"";', 'quantity = 5;', 'unset = nil;']);
    assert.deepEqual(decodeDialogueModuleVariables([]).variables, []);
    for (const source of [null, {}, [null], Array(257).fill(variables[0]), [variables[0], variables[0]],
      [{ ...variables[0], scope: 'player' }], [{ ...variables[0], value: Infinity }], [{ ...variables[0], extra: true }]]) {
      assert.equal(decodeDialogueModuleVariables(source).variables, null);
    }
    for (const name of ['create', 'luajava', '__npc_values', '_G', '_dbGet', '_npcShop', '_moduleKey', '_projectKey', '_playerKey']) {
      assert.equal(decodeDialogueModuleVariables([{ ...variables[0], name }]).variables, null);
    }
    assert.throws(() => emitDialogueModuleVariables([{ ...variables[0], name: 'create' }]), /INVALID_MODULE_VARIABLES/);
    assert.throws(() => new ScriptDefinition({ name: 'bad', variables: [{ ...variables[0], name: 'create' }] }), /INVALID_MODULE_VARIABLES/);
    const input = { ...project(), root: 'grant', variables, nodes: project().nodes.slice(1) };
    const decoded = decodeDialogueInput(input); assert.deepEqual(decoded.diagnostics, []);
    const result = compileDialogue(decoded.ir!); assert.match(result.lua!, /quantity = 5;/);
    assert.doesNotMatch(result.lua!, /local __npc_values/);
    assert.deepEqual(compileDialogue({ ...decoded.ir!, variables: [...decoded.ir!.variables!].reverse() }), result);
    assert.deepEqual(compileDialogue(dialogueFromScript(api(decoded.ir!)).ir!), result);
    assert.ok(compileDialogue({ ...project(), variables }).diagnostics.some(d => d.code === 'AMBIGUOUS_RUNTIME_VARIABLE'));
    assert.ok(compileDialogue({ ...project(), variables: [{ name: createDialogueRuntimeReadHook(read).funcName, scope: 'module', value: 0 }] }).diagnostics.some(d => d.code === 'CONFLICTING_MODULE_NAME'));
  });

  it('adapts actual Blockly SQL reads and dynamic native actions, preserving explicit references on import', () => {
    const cases = [
      { type: 'npc_give_type', fields: { TYPE_ID: 424, COUNT: 1 }, inputs: { COUNT_VAR: reference } },
      { type: 'npc_sell_item', fields: { ITEM: 'laser', PRICE: 0 }, inputs: { PRICE_VAR: reference } },
      { type: 'npc_spawn_crew', fields: { PRICE: 0 }, inputs: { PRICE_VAR: reference } },
      { type: 'npc_activate_block', fields: { X: 0, Y: -2, Z: 3, STATE: 'true' }, inputs: { X_VAR: reference } },
      { type: 'npc_activate_block', fields: { X: 0, Y: -2, Z: 3, STATE: 'toggle' }, inputs: { X_VAR: reference } },
      { type: 'npc_move_to', fields: { X: 0, Y: -2, Z: 3 }, inputs: { X_VAR: reference } },
    ];
    for (const item of cases) {
      const workspace = workspaceFor(item), restored = new Blockly.Workspace();
      try {
        const source = compileWorkspace(workspace, 'variables');
        const adapted = dialogueFromGenerator(source.state, 'variables', project().persistence!.scope);
        assert.deepEqual(adapted.diagnostics, []);
        const native = adapted.ir!.nodes.find(node => node.bindings)!;
        assert.equal(native.bindings![0].variable, 'quantity');
        assert.equal(adapted.ir!.nodes.find(node => node.runtimeRead)!.runtimeRead!.variable, 'quantity');
        assert.deepEqual(compileDialogue(dialogueFromScript(api(adapted.ir!)).ir!), compileDialogue(adapted.ir!));
        Blockly.serialization.workspaces.load(parseLuaToBlocklyState(source.lua), restored);
        const imported = restored.getAllBlocks(false).find(block => block.type === item.type)!;
        assert.ok(imported);
        const socket = item.type === 'npc_give_type' ? 'COUNT_VAR' : item.type === 'npc_sell_item' || item.type === 'npc_spawn_crew' ? 'PRICE_VAR' : 'X_VAR';
        assert.equal(imported.getInputTargetBlock(socket)!.getFieldValue('NAME'), 'quantity');
        const recompiled = compileWorkspace(restored, 'variables');
        assert.deepEqual(dialogueFromGenerator(recompiled.state, 'variables', project().persistence!.scope), adapted);
        if (item.type === 'npc_activate_block' && item.fields.STATE === 'true') {
          const first = imported.getInputTargetBlock('RESULT_0')!, second = imported.getInputTargetBlock('RESULT_1')!;
          const owner = recompiled.state.nodes.find(node => node.bindings)!;
          assert.equal(owner.reactions.find(route => route.code === 0)!.target, owner.reactions.find(route => route.code === 1)!.target);
          const spans = recompiled.sourceMap.filter(span => span.nodeId === owner.reactions[0].target && span.property === 'text');
          assert.deepEqual(new Set(spans.map(span => span.blockId)), new Set([first.id, second.id]));
          second.setFieldValue('Edited second result', 'TEXT');
          const edited = compileWorkspace(restored, 'variables');
          const changed = edited.state.nodes.find(node => node.bindings)!;
          assert.notEqual(changed.reactions.find(route => route.code === 0)!.target, changed.reactions.find(route => route.code === 1)!.target);
          assert.match(edited.lua, /Edited second result/);
        }
      } finally { restored.dispose(); workspace.dispose(); }
    }
    const state = createState(); state.runtimeVariables.add('quantity');
    const fake = (type: string, fields = {}, socket = '') => ({ type, getFieldValue: (key: string) => fields[key],
      getInputTargetBlock: (key: string) => key === socket ? { type: 'npc_var_ref', getFieldValue: () => 'quantity' } : null });
    assert.equal(boundActionFromBlock(fake('future'), state), null);
    assert.equal(boundActionFromBlock(fake('npc_give_type', { TYPE_ID: 424 }), state), null);
    assert.equal(boundActionFromBlock({ ...fake('npc_give_type', { TYPE_ID: 424 }, 'COUNT_VAR'), data: '{"runtimeProfile":"legacy-v1"}' }, state), null);
    assert.equal(boundActionFromBlock(fake('npc_give_type', { TYPE_ID: 424 }, 'COUNT_VAR'), createState()), null);
    const moduleState = createState(); moduleState.luaVars.push({ name: 'quantity', mode: 'number', value: '5' });
    assert.ok(boundActionFromBlock(fake('npc_give_type', { TYPE_ID: 424 }, 'COUNT_VAR'), moduleState));
    assert.throws(() => boundActionBlock({ kind: 'hire' }, []), /UNSUPPORTED_EDITOR_ACTION_BINDING/);
    assert.throws(() => boundActionBlock({ kind: 'grant-meta-item', metaType: 'HELMET', subType: -1, cost: 0 }, [{ property: 'cost', variable: 'price' }]), /UNSUPPORTED_EDITOR_ACTION_BINDING/);
  });

  it('shares variable-bound native and persistent predicates with exact Blockly sockets and scoped imports', () => {
    const cases = [
      { type: 'npc_check_credits', fields: { AMOUNT: 0 }, inputs: { AMOUNT_VAR: reference } },
      { type: 'npc_check_player_value', fields: { VALUE_TYPE: 'health', OP: '>=', VALUE: 0 }, inputs: { VALUE_VAR: reference } },
      { type: 'npc_is_at_block', fields: { X: 0, Y: -2, Z: 3 }, inputs: { X_VAR: reference } },
      ...[
        { type: 'npc_cond_player_value', fields: { VALUE_TYPE: 'credits', OP: '>=', VALUE: 0 } },
        { type: 'npc_cond_is_at_block', fields: { X: 0, Y: 0, Z: 0 }, inputs: { X_VAR: reference } },
        { type: 'npc_cond_memory_number', fields: { KEY: 'visits', OP: '>=', VALUE: 0, DEFAULT: 0 } },
        { type: 'npc_cond_memory_text', fields: { KEY: 'name', OP: '==', VALUE: '', DEFAULT: '' } },
        { type: 'npc_cond_sqlite_number', fields: { TABLE: 'custom', COL: 'value', OP: '>=', VALUE: 0, DEFAULT: 0 } },
        { type: 'npc_cond_sqlite_text', fields: { TABLE: 'custom', COL: 'value', OP: '==', VALUE: '', DEFAULT: '' } },
      ].map(condition => ({ type: 'npc_if_condition', inputs: { COND: { block: { ...condition,
        inputs: condition.inputs ?? { VALUE_VAR: reference } } } } })),
    ];
    for (const item of cases) {
      const workspace = workspaceFor(item), restored = new Blockly.Workspace();
      try {
        const source = compileWorkspace(workspace, 'variables');
        const adapted = dialogueFromGenerator(source.state, 'variables', project().persistence!.scope);
        assert.deepEqual(adapted.diagnostics, []);
        const predicate = adapted.ir!.nodes.find(node => node.condition)!.condition!;
        assert.deepEqual(dialogueConditionReferences(predicate).map(item => item.reference), [{ kind: 'variable', scope: 'conversation', name: 'quantity' }]);
        assert.deepEqual(compileDialogue(dialogueFromScript(api(adapted.ir!)).ir!), compileDialogue(adapted.ir!));
        Blockly.serialization.workspaces.load(parseLuaToBlocklyState(source.lua), restored);
        assert.equal(restored.getBlocksByType('npc_var_ref', false)[0].getFieldValue('NAME'), 'quantity');
        assert.deepEqual(dialogueFromGenerator(compileWorkspace(restored, 'variables').state, 'variables', project().persistence!.scope), adapted);
      } finally { restored.dispose(); workspace.dispose(); }
    }
  });

  it('runs the generated context and integer guards in installed LuaJ with interleaved owners and wrong-count control', () => {
    const hook = createDialogueBoundActionHook(action, bindings), reader = createDialogueRuntimeReadHook(read);
    const source = `${RUNTIME_VALUE_HELPER}
      local observed=2
      local function _playerKey(dialogObject) return dialogObject.name end
      local function _dbGet(sql,player) return observed end
      local function readValue(dialogObject,__npc_values) ${reader.body.join('\n')} end
      local function grant(dialogObject,__npc_values,typeId,count) ${hook.body.join('\n')} end
      local alice={name="Alice",quantity=0,giveType=function(self,id,count) assert(id==424); self.quantity=self.quantity+count; return 0 end}
      local bob={name="Bob",quantity=0,giveType=alice.giveType}
      local function createContext() ${RUNTIME_VALUE_CONTEXT}; return __npc_values end
      local a=createContext(); local b=createContext()
      local ok,failure=pcall(function() grant(alice,a,424,__npc_value(a,"quantity")) end)
      assert(not ok and tostring(failure):find("UNINITIALIZED_RUNTIME_VARIABLE",1,true))
      readValue(alice,a); observed=3; readValue(bob,b)
      grant(alice,a,424,__npc_value(a,"quantity")); grant(bob,b,424,__npc_value(b,"quantity"))
      assert(alice.quantity==2 and bob.quantity==3)
      observed=false; readValue(alice,a); assert(__npc_value(a,"quantity")==false)
      ok,failure=pcall(function() grant(alice,a,424,__npc_value(a,"quantity")) end)
      assert(not ok and tostring(failure):find("INVALID_ITEM_COUNT",1,true)); assert(alice.quantity==2)
      observed=nil; readValue(alice,a); assert(__npc_value(a,"quantity")==1)
      _dbGet=function() error("INJECTED_READ_FAILURE",0) end
      ok,failure=pcall(function() readValue(alice,a) end); assert(not ok)
      ok,failure=pcall(function() __npc_value(a,"quantity") end)
      assert(not ok and tostring(failure):find("UNINITIALIZED_RUNTIME_VARIABLE",1,true))
      assert(__npc_value(b,"quantity")==3)
      print("LUAJ_SHARED_VARIABLES_COMPLETE")`;
    const run = (input: string) => spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar', 'lua', '-'], { input, encoding: 'utf8', timeout: 15000 });
    const result = run(source); assert.equal(result.error, undefined); assert.equal(result.status, 0); assert.equal(result.stderr, '');
    assert.match(result.stdout, /LUAJ_SHARED_VARIABLES_COMPLETE/);
    const rejected = run(source.replace('giveType(typeId, count)', 'giveType(typeId, 1)'));
    assert.ok(rejected.status !== 0 || rejected.stderr.includes('assertion failed'), 'The actual per-player quantity oracle must reject a wrong dynamic binding');
    assert.doesNotMatch(rejected.stdout, /LUAJ_SHARED_VARIABLES_COMPLETE/);
  });
});
