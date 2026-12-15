/** Persistent SQL mutations need explicit scalar types, owners, bounds and failure semantics. */
import assert from 'node:assert/strict';
import type { DialoguePersistentMutation } from '../src/core/DialoguePersistentMutations.js';
import type { DialoguePersistence } from '../src/db/DialoguePersistence.js';
import { DIALOGUE_PERSISTENT_MUTATIONS, decodeDialoguePersistentMutation, validateDialoguePersistentMutationPersistence,
  createDialoguePersistentMutationHook, readDialoguePersistentMutationHook, PERSISTENT_MUTATION_MARKER } from '../src/core/DialoguePersistentMutations.js';
import { createDialogueActionHook } from '../src/core/DialogueActions.js';
import { decodeDialogueInput, compileDialogue, dialogueFromScript, dialogueFromGenerator,
  HsqlState, ScriptDefinition, DialogNode, LuaEmitter, type DialogueIR } from '../src/index.js';
import { decodeDialogueAction } from '../src/core/DialogueActionInput.js';
import { runDialogueCli } from '../src/cli/DialogueCommand.js';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { persistentMutationBlock, readPersistentMutationBlock, mutationLiteral } from '../ui/src/generator/persistentMutations.js';
import { dialoguePersistentMutationReferences } from '../src/core/DialoguePersistentMutations.js';
import { createState } from '../ui/src/generator/state.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import * as api from '../src/core/DialoguePersistentMutations.js';

const mutations = [
  { kind: 'memory-set', key: 'visits', value: 0 },
  { kind: 'memory-increment', key: 'visits', amount: 0.5 },
  { kind: 'flag-set', flagName: 'done', value: false },
  { kind: 'reputation-set', npcId: 'guild', value: 0 },
  { kind: 'reputation-add', npcId: 'guild', amount: -2 },
  { kind: 'reputation-reset', npcId: 'guild' },
  { kind: 'cooldown-set', actionId: 'daily', durationMs: 120000 },
  { kind: 'cooldown-clear', actionId: 'daily' },
  { kind: 'stock-initialize', shopId: 'trader', typeId: 488, count: 3 },
  { kind: 'stock-add', shopId: 'trader', typeId: 488, count: 2 },
  { kind: 'stock-set', shopId: 'trader', typeId: 488, count: 0 },
  { kind: 'world-set', key: 'event', value: '' },
  { kind: 'table-set', table: 'visits', column: 'count', value: null },
  { kind: 'table-increment', table: 'visits', column: 'count', amount: 0.25 },
] as const satisfies readonly DialoguePersistentMutation[];
const persistence: DialoguePersistence = { profile: 'hsqldb-world/v1', scope: { projectId: 'guild', moduleId: 'npc' },
  features: ['memory', 'reputation', 'cooldowns', 'stock', 'world-state'],
  tables: [{ name: 'visits', columns: 'player VARCHAR(255) PRIMARY KEY, count DOUBLE, text LONGVARCHAR, done BOOLEAN' }] };
function project(action: DialoguePersistentMutation): DialogueIR {
  return { version: 1, name: 'mutations', root: 'write', persistence, nodes: [
    { id: 'write', kind: 'text', text: 'Writing...', duration: 0, choices: [], action, reactions: [{ code: 0, target: 'done' }] },
    { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
  ] };
}

describe('Closed persistent mutations', () => {
  it('resolves every mutable scalar reference without admitting variable ownership keys or arbitrary source', () => {
    const reference = { kind: 'variable', scope: 'module', name: 'dynamicValue' } as const;
    const dynamic: DialoguePersistentMutation[] = mutations.flatMap<DialoguePersistentMutation>(action => {
      if ('value' in action) return [{ ...action, value: reference }];
      if ('amount' in action) return [{ ...action, amount: reference }];
      if ('count' in action) return [{ ...action, count: reference }];
      if ('durationMs' in action) return [{ ...action, durationMs: reference }];
      return [];
    });
    assert.equal(dynamic.length, 12);
    for (const action of dynamic) {
      const decoded = decodeDialoguePersistentMutation(action); assert.deepEqual(decoded.diagnostics, []);
      assert.deepEqual(dialoguePersistentMutationReferences(action).map(item => item.reference), [reference]);
      const hook = createDialoguePersistentMutationHook(action);
      assert.deepEqual(readDialoguePersistentMutationHook(hook.body.join('\n'), [], []), decoded.action);
      assert.equal(dialoguePersistentMutationReferences(action)[0].reference === reference, false);
      assert.match(hook.body.join('\n'), /local __npc_mutation_/);
      assert.match(hook.body.join('\n'), /local value = dynamicValue;/);
      const input = { ...project(action), variables: [{ name: 'dynamicValue', scope: 'module' as const, value: 2 }] };
      assert.deepEqual(compileDialogue(input).diagnostics, []);
      const missing = compileDialogue(project(action)); assert.equal(missing.lua, null);
      assert.ok(missing.diagnostics.some(d => d.code === 'UNDECLARED_VARIABLE_REFERENCE' && d.nodeId === 'write' && d.property.startsWith('action.')));
      const wrongScope = { ...reference, scope: 'conversation' as const };
      const property = dialoguePersistentMutationReferences(action)[0].property;
      const mixed = decodeDialoguePersistentMutation({ ...action, [property]: wrongScope }).action!;
      assert.ok(compileDialogue({ ...input, nodes: project(mixed).nodes }).diagnostics.some(d => d.code === 'UNDECLARED_VARIABLE_REFERENCE'));
      for (const value of [{ ...reference, name: '' }, { ...reference, scope: 'world' }, { ...reference, extra: 'execute()' }]) {
        assert.equal(decodeDialoguePersistentMutation({ ...action, [property]: value }).action, null);
      }
    }
    assert.deepEqual(dialoguePersistentMutationReferences(mutations[0]), []);
    assert.deepEqual(dialoguePersistentMutationReferences(Object.assign({}, mutations[0], { key: '' })), []);
    assert.equal(decodeDialoguePersistentMutation({ ...mutations[8], typeId: reference }).action, null);
    assert.equal(decodeDialoguePersistentMutation({ ...mutations[12], table: reference }).action, null);
    assert.equal(decodeDialoguePersistentMutation({ ...mutations[0], key: reference }).action, null);
    const state = createState(); state.runtimeVariables.add('dynamicValue');
    for (const action of dynamic) {
      if (!['memory-set', 'memory-increment', 'table-set', 'table-increment'].includes(action.kind)) {
        assert.throws(() => persistentMutationBlock(action), /UNSUPPORTED_EDITOR_MUTATION_REFERENCE/); continue;
      }
      const serialized = persistentMutationBlock(action);
      const fake = { type: serialized.type, getFieldValue: name => serialized.fields[name],
        getInputTargetBlock: name => serialized.inputs?.[name] ? { type: 'npc_var_ref', getFieldValue: () => 'dynamicValue' } : null };
      assert.equal(fake.getInputTargetBlock('UNDECLARED_SOCKET'), null, 'fixture must not fabricate connections');
      const parsed = readPersistentMutationBlock(fake, state)!;
      assert.deepEqual(dialoguePersistentMutationReferences(parsed).map(item => item.reference), [{ ...reference, scope: 'conversation' }]);
      const global = readPersistentMutationBlock(fake, createState())!;
      assert.deepEqual(dialoguePersistentMutationReferences(global).map(item => item.reference), [reference]);
    }
  });

  it('owns all mutation signatures/scopes and never turns a SQL return into a save receipt or automatic retry', () => {
    assert.deepEqual(Object.keys(api.DIALOGUE_PERSISTENT_MUTATIONS), mutations.map(m => m.kind));
    assert.equal(Object.isFrozen(api.DIALOGUE_PERSISTENT_MUTATIONS), true);
    for (const mutation of mutations) {
      const descriptor = api.DIALOGUE_PERSISTENT_MUTATIONS[mutation.kind];
      for (const value of [descriptor, descriptor.signature, descriptor.results, descriptor.constraints, descriptor.ui]) assert.equal(Object.isFrozen(value), true);
      assert.deepEqual(Object.keys(descriptor.signature).sort(), Object.keys(mutation).filter(k => k !== 'kind').sort());
      assert.deepEqual(descriptor.results, [0]);
      assert.equal(descriptor.constraints.worldSaveAtomic, false); assert.equal(descriptor.constraints.automaticRetry, false);
      assert.equal(descriptor.constraints.journaled, false);
      const decoded = api.decodeDialoguePersistentMutation(mutation); assert.deepEqual(decoded.diagnostics, []);
      assert.notEqual(decoded.action, mutation);
      assert.deepEqual(api.validateDialoguePersistentMutationPersistence(decoded.action!, persistence), []);
      const hook = api.createDialoguePersistentMutationHook(decoded.action!);
      assert.deepEqual(hook.parameterNames, []); assert.equal(hook.body.at(-1), 'return 0');
      assert.deepEqual(hook.action, decoded.action);
      assert.deepEqual(api.readDialoguePersistentMutationHook(hook.body.join('\n'), [], []), decoded.action);
      assert.deepEqual(api.createDialoguePersistentMutationHook(decoded.action!), hook);
    }
  });

  it('rejects incomplete, coercible, out-of-range and executable input without a partial action', () => {
    const refuses = (value: unknown, code: string, property?: string) => {
      const decoded = decodeDialoguePersistentMutation(value); assert.equal(decoded.action, null);
      assert.ok(decoded.diagnostics.some(d => d.code === code && (property === undefined || d.property === property)), JSON.stringify(decoded));
    };
    for (const value of [null, undefined, [], 1, false, 'write()']) refuses(value, 'EXPECTED_OBJECT');
    for (const kind of [undefined, null, {}, 'future', '__proto__', 'constructor']) refuses({ kind }, 'UNSUPPORTED_ACTION', 'kind');
    refuses({ ...mutations[0], lua: 'execute()' }, 'UNSUPPORTED_PROPERTY', 'lua');
    for (const key of ['', '漢'.repeat(86)]) refuses({ ...mutations[0], key }, 'INVALID_ACTION_ARGUMENT', 'key');
    for (const key of [null, 0, {}, false]) refuses({ ...mutations[0], key }, 'EXPECTED_STRING', 'key');
    for (const value of [null, undefined]) refuses({ ...mutations[0], value }, 'EXPECTED_LITERAL_SCALAR', 'value');
    for (const value of [{}, []]) {
      const decoded = decodeDialoguePersistentMutation({ ...mutations[0], value });
      assert.equal(decoded.action, null); assert.ok(decoded.diagnostics.some(d => d.property.startsWith('value')));
    }
    let calls = 0;
    const untrustedFunction = () => { calls++; return 0; };
    refuses({ ...mutations[0], value: untrustedFunction }, 'EXPECTED_LITERAL_SCALAR', 'value');
    assert.equal(calls, 0, 'Decoding executed authored code');
    assert.equal(untrustedFunction(), 0); assert.equal(calls, 1);
    refuses({ ...mutations[0], value: 'a'.repeat(65537) }, 'PERSISTENT_TEXT_LIMIT', 'value');
    for (const value of [NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, -Number.MAX_SAFE_INTEGER - 1]) refuses({ ...mutations[0], value }, 'INVALID_ACTION_ARGUMENT', 'value');
    refuses({ ...mutations[1], amount: '0' }, 'EXPECTED_NUMBER', 'amount');
    for (const value of [null, 0, 'false']) refuses({ ...mutations[2], value }, 'EXPECTED_BOOLEAN', 'value');
    for (const value of [-2147483649, 2147483648, 0.5]) refuses({ ...mutations[3], value }, 'INVALID_ACTION_ARGUMENT', 'value');
    for (const durationMs of [-1, 0.5, 2147483647001, false]) refuses({ ...mutations[6], durationMs }, typeof durationMs === 'boolean' ? 'EXPECTED_NUMBER' : 'INVALID_ACTION_ARGUMENT', 'durationMs');
    for (const typeId of [0, 32768, 0.5]) refuses({ ...mutations[8], typeId }, 'INVALID_ACTION_ARGUMENT', 'typeId');
    for (const count of [-1, 2147483648, 0.5]) refuses({ ...mutations[8], count }, 'INVALID_ACTION_ARGUMENT', 'count');
    for (const table of [undefined, null, 'visits; DROP TABLE visits']) refuses({ ...mutations[12], table }, 'INVALID_SQL_IDENTIFIER', 'table');
    refuses({ ...mutations[13], column: 'count()' }, 'INVALID_SQL_IDENTIFIER', 'column');
    for (const value of [false, true, '', 'quote"\n漢', 0.25]) assert.equal(decodeDialoguePersistentMutation({ ...mutations[0], value }).action?.kind, 'memory-set');
    assert.deepEqual(decodeDialoguePersistentMutation(mutations[12]).action, { ...mutations[12], table: 'VISITS', column: 'COUNT' });
    assert.deepEqual(decodeDialogueAction(mutations[0], 65536).diagnostics, []);
    assert.equal(decodeDialogueAction({ ...mutations[0], value: 'abcd' }, 3).action, null);
    assert.throws(() => createDialoguePersistentMutationHook({ ...mutations[0], key: '' }), /INVALID_ACTION_ARGUMENT: key/);
  });

  it('validates scoped keys, features, player ownership and every declared SQL scalar domain', () => {
    const has = (action: DialoguePersistentMutation, declaration: unknown, code: string, property?: string) => {
      const diagnostics = validateDialoguePersistentMutationPersistence(action, declaration);
      assert.ok(diagnostics.some(d => d.code === code && (property === undefined || d.property === property)), JSON.stringify(diagnostics));
    };
    has({ ...mutations[0], key: '' }, persistence, 'INVALID_ACTION_ARGUMENT');
    has(mutations[0], undefined, 'PERSISTENCE_REQUIRED', 'persistence');
    has(mutations[0], { ...persistence, features: [] }, 'PERSISTENCE_FEATURE_REQUIRED');
    has({ ...mutations[0], key: 'a'.repeat(253) }, persistence, 'PERSISTENCE_KEY_LIMIT', 'key');
    has(mutations[12], { ...persistence, tables: [] }, 'UNDECLARED_PERSISTENCE_TABLE', 'table');
    has({ ...mutations[12], column: 'missing' }, persistence, 'UNKNOWN_PERSISTENCE_COLUMN', 'column');
    has({ ...mutations[12], column: 'player', value: 'Bob' }, persistence, 'PERSISTENT_OWNER_MUTATION_FORBIDDEN', 'column');
    const schema = (type: string): DialoguePersistence => ({ ...persistence, tables: [{ name: 'visits', columns: 'player VARCHAR(255) PRIMARY KEY, count ' + type }] });
    const cases: readonly [string, readonly (string | number | boolean | null)[], readonly (string | number | boolean)[]][] = [
      ['BOOLEAN', [false, true, null], [0, 'false']], ['LONGVARCHAR', ['', '漢', null], [0, false]],
      ['VARCHAR(2)', ['', 'ab', null], ['abc', 0, false]], ['TINYINT', [-128, 127, null], [-129, 128, 0.5, false]],
      ['SMALLINT', [-32768, 32767, null], [-32769, 32768, '0']], ['INTEGER', [-2147483648, 2147483647, null], [-2147483649, 2147483648]],
      ['BIGINT', [-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, null], [0.5, false]], ['REAL', [0.25, null], ['0', false]], ['DOUBLE', [0.5, null], ['0', false]],
    ];
    for (const [type, valid, invalid] of cases) {
      for (const value of valid) assert.deepEqual(validateDialoguePersistentMutationPersistence({ ...mutations[12], value }, schema(type)), [], type);
      for (const value of invalid) has({ ...mutations[12], value }, schema(type), 'PERSISTENT_COLUMN_VALUE_MISMATCH', 'value');
    }
    has(mutations[13], schema('INTEGER'), 'PERSISTENT_COLUMN_VALUE_MISMATCH', 'amount');
    has(mutations[13], schema('BOOLEAN'), 'PERSISTENT_COLUMN_VALUE_MISMATCH', 'amount');
    assert.deepEqual(validateDialoguePersistentMutationPersistence({ ...mutations[13], amount: 1 }, schema('INTEGER')), []);
  });

  it('owns complete hook source, metadata, formals and bindings without importing arbitrary code', () => {
    assert.equal(readDialoguePersistentMutationHook('return 0', [], []), null);
    const hook = createDialoguePersistentMutationHook(mutations[0]);
    for (const source of ['return 0\n' + hook.body.join('\n'), hook.body.join('\n') + '\nexternalEffect()',
      hook.body.join('\n').replace('_memSet(', '_worldSet(')]) assert.throws(() => readDialoguePersistentMutationHook(source, [], []), /ALTERED_PERSISTENT_MUTATION_BODY/);
    for (const source of [PERSISTENT_MUTATION_MARKER + '{', PERSISTENT_MUTATION_MARKER + 'null', PERSISTENT_MUTATION_MARKER + '{"kind":"future"}']) assert.throws(() => readDialoguePersistentMutationHook(source, [], []), /INVALID_PERSISTENT_MUTATION_METADATA/);
    assert.throws(() => readDialoguePersistentMutationHook(hook.body.join('\n'), ['value'], []), /ALTERED_PERSISTENT_MUTATION_BODY/);
    assert.throws(() => readDialoguePersistentMutationHook(hook.body.join('\n'), [], ['0']), /ALTERED_PERSISTENT_MUTATION_BODY/);
    for (const value of [false, true, 'line\n"漢', 0.5]) {
      const authored = createDialoguePersistentMutationHook({ ...mutations[0], value });
      assert.deepEqual(readDialoguePersistentMutationHook(authored.body.join('\n'), [], []), authored.action);
      const world = createDialoguePersistentMutationHook({ ...mutations[11], value });
      assert.deepEqual(readDialoguePersistentMutationHook(world.body.join('\n'), [], []), world.action);
    }
    for (const value of [false, '', null, 0, 0.5]) {
      const authored = createDialoguePersistentMutationHook({ ...mutations[12], value });
      assert.deepEqual(readDialoguePersistentMutationHook(authored.body.join('\n'), [], []), authored.action);
    }
  });

  it('shares all fourteen actions across canonical IR, fluent hooks and CLI with blocking dependency diagnostics', async () => {
    for (const action of mutations) {
      const decoded = decodeDialogueInput(project(action)); assert.deepEqual(decoded.diagnostics, []);
      const canonical = compileDialogue(decoded.ir!); assert.deepEqual(canonical.diagnostics, []);
      assert.ok(canonical.sourceMap.some(span => span.nodeId === 'write' && span.property === 'action'));
      assert.deepEqual(createDialogueActionHook(action), createDialoguePersistentMutationHook(action));
      assert.deepEqual(compileDialogue(decoded.ir!), canonical);
      const db = new HsqlState(persistence.scope); db.defineTable('visits', { player: 'VARCHAR(255) PRIMARY KEY', count: 'DOUBLE', text: 'LONGVARCHAR', done: 'BOOLEAN' });
      const script = new ScriptDefinition({ name: 'mutations', db });
      script.root = new DialogNode('write', 'Writing...', 0).setHook(db.mutationHook(action));
      script.root.addReaction(0, new DialogNode('done', 'Done', 0));
      const adapted = dialogueFromScript(script); assert.deepEqual(adapted.diagnostics, [], action.kind);
      assert.deepEqual(adapted.ir!.nodes.find(node => node.action)!.action, decodeDialoguePersistentMutation(action).action);
      assert.match(LuaEmitter.emit(script), /NPCC_PERSISTENT_ACTION_V1/);
      script.root.hook!.body.push('externalEffect()'); assert.equal(dialogueFromScript(script).ir, null);
      let output = '';
      assert.equal(await runDialogueCli(['compile', '-'], { readSource: async () => JSON.stringify(project(action)),
        writeArtifact: async () => { throw new Error('Unexpected write'); }, stdout: async text => { output += text; }, stderr: async () => { throw new Error('Unexpected error'); } }), 0);
      assert.equal(output.trimEnd(), canonical.lua!.trimEnd());
      const missing = { ...project(action), persistence: undefined };
      const refused = compileDialogue(missing); assert.equal(refused.lua, null);
      assert.ok(refused.diagnostics.some(d => d.nodeId === 'write' && d.property === 'persistence'));
      assert.equal(await runDialogueCli(['compile', '-'], { readSource: async () => JSON.stringify(missing),
        writeArtifact: async () => { throw new Error('Unsafe write'); }, stdout: async () => { throw new Error('Unsafe stdout'); }, stderr: async () => {} }), 1);
    }
    const bare = new ScriptDefinition({ name: 'bare' });
    bare.root = new DialogNode('write', 'Writing...', 0).setHook(createDialogueActionHook(mutations[0]));
    assert.throws(() => LuaEmitter.emit(bare), /PERSISTENCE_REQUIRED/);
    const bad = createDialogueActionHook(mutations[0]); Reflect.set(bad.action!, 'key', ''); bare.root = new DialogNode('write', 'Writing...', 0).setHook(bad);
    assert.throws(() => LuaEmitter.emit(bare), /INVALID_ACTION_ARGUMENT/);
    const scoped = compileDialogue(project({ ...mutations[0], key: 'a'.repeat(253) }));
    assert.ok(scoped.diagnostics.some(d => d.nodeId === 'write' && d.property === 'action.key' && d.code === 'PERSISTENCE_KEY_LIMIT'));
  });

  it('strictly checks the public scalar domains and rejects typed source, nullable built-ins and schema bypasses', function () {
    this.timeout(20000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-mutations-types-'));
    try {
      const consumer = join(scratch, 'consumer.mts');
      const entry = fileURLToPath(new URL('../src/index.ts', import.meta.url));
      writeFileSync(consumer, `import { HsqlState, DIALOGUE_PERSISTENT_MUTATIONS, decodeDialoguePersistentMutation,
validateDialoguePersistentMutationPersistence, type DialogueAction, type DialoguePersistentMutation } from ${JSON.stringify(entry)};
const db = new HsqlState({projectId:'guild',moduleId:'trader'});
const action: DialogueAction = {kind:'table-set',table:'visits',column:'done',value:null};
db.mutationHook(action);
db.mutationHook({kind:'memory-set',key:'key',value:false});
db.mutationHook({kind:'reputation-add',npcId:'guild',amount:-1});
const result=decodeDialoguePersistentMutation(action);
if(result.action)validateDialoguePersistentMutationPersistence(result.action,db.declaration());
const typed: DialoguePersistentMutation={kind:'cooldown-set',actionId:'daily',durationMs:1000};
db.mutationHook(typed);
// @ts-expect-error Numeric increments are never authored source strings.
db.mutationHook({kind:'memory-increment',key:'key',amount:'execute()'});
// @ts-expect-error Flag values require boolean literals.
db.mutationHook({kind:'flag-set',flagName:'done',value:'false'});
// @ts-expect-error Built-in memory SQL NULL is not a scalar.
db.mutationHook({kind:'memory-set',key:'key',value:null});
// @ts-expect-error SQL identifiers cannot be substituted with data objects.
db.mutationHook({kind:'table-set',table:{name:'visits'},column:'done',value:false});
// @ts-expect-error World literals never execute callbacks.
db.mutationHook({kind:'world-set',key:'event',value:()=>0});
// @ts-expect-error Cooldown units are explicit milliseconds.
db.mutationHook({kind:'cooldown-set',actionId:'daily',durationSeconds:10});
// @ts-expect-error Registry descriptors are immutable.
DIALOGUE_PERSISTENT_MUTATIONS['memory-set'].constraints.automaticRetry=true;
`);
      const compiler = fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url));
      const result = spawnSync(process.execPath, [compiler, '--noEmit', '--strict', '--skipLibCheck', 'false', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', '--target', 'ES2023', '--allowImportingTsExtensions', consumer], { env: { ...process.env, NODE_V8_COVERAGE: '' }, encoding: 'utf8', timeout: 15000 });
      assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });

  it('preserves SQL NULL, false, zero, text and fractions through actual Blockly and both Lua presentations', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    const actions: DialoguePersistentMutation[] = [...mutations,
      { ...mutations[0], value: false }, { ...mutations[0], value: 'line\n"漢' },
      { ...mutations[11], value: false }, { ...mutations[11], value: 0.25 },
      { ...mutations[12], column: 'text', value: '' }, { ...mutations[12], column: 'done', value: false }, { ...mutations[12], value: 0 },
      ...[1, 1001, 1002, 1000001, 2147483647000].map(durationMs => ({ kind: 'cooldown-set' as const, actionId: 'daily', durationMs })),
    ];
    try {
      for (const action of actions) {
        Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [
          { type: 'npc_sqlite_table', fields: { TABLE: 'visits', COLS: persistence.tables[0].columns } },
          { type: 'npc_greeting', fields: { TEXT: 'Root', PROJECT_ID: 'guild', MODULE_ID: 'npc' }, inputs: { CHOICES: { block: {
            type: 'npc_choice', fields: { LABEL: 'Write' }, inputs: { ACTIONS: { block: { ...persistentMutationBlock(action),
              next: { block: { type: 'npc_say', fields: { TEXT: 'Done', MS: 0 } } } } } },
          } } } },
        ] } }, workspace);
        const visual = compileWorkspace(workspace, 'mutations');
        const adapted = dialogueFromGenerator(visual.state, 'mutations', persistence.scope);
        assert.deepEqual(adapted.diagnostics, [], JSON.stringify(action));
        assert.deepEqual(adapted.ir!.nodes.find(n => n.action)!.action, decodeDialoguePersistentMutation(action).action);
        const canonical = compileDialogue(adapted.ir!); assert.deepEqual(canonical.diagnostics, []);
        for (const lua of [visual.lua, canonical.lua!]) {
          const imported = parseLuaToBlocklyState(lua); assert.deepEqual(imported.npcImport.issues, [], action.kind);
          workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
          const restored = dialogueFromGenerator(compileWorkspace(workspace, 'mutations').state, 'mutations', persistence.scope);
          assert.deepEqual(restored.diagnostics, []);
          assert.deepEqual(restored.ir!.nodes.find(n => n.action)!.action, decodeDialoguePersistentMutation(action).action);
        }
        assert.throws(() => parseLuaToBlocklyState(canonical.lua!.replace('return 0\nend', 'externalEffect()\nreturn 0\nend')), /ALTERED_PERSISTENT_MUTATION_BODY/);
        workspace.clear();
      }
    } finally { workspace.dispose(); }
  });

  it('rejects executable fresh fields and keeps explicit legacy/runtime-variable profiles separate', () => {
    const block = (type: string, fields: Record<string, unknown>, data = '', inputs: Record<string, unknown> = {}) => ({ type, data,
      getFieldValue: (name: string) => fields[name], getInputTargetBlock: (name: string) => inputs[name] ?? null });
    assert.equal(readPersistentMutationBlock(block('unknown', {})), null);
    assert.equal(readPersistentMutationBlock(block('npc_memory_set', {}, '{"persistenceProfile":"legacy-v1"}')), null);
    for (const [type, socket] of [['npc_memory_set', 'VALUE_VAR'], ['npc_memory_increment', 'AMOUNT_VAR']]) {
      assert.throws(() => readPersistentMutationBlock(block(type, {}, '', { [socket]: {} })), /PERSISTENT_VARIABLE_REFERENCE_REQUIRED/);
    }
    for (const value of ['nil', 'true', 'false', '0', '0.5', '1e2', '"quote\\010line"', "'text'"]) assert.notEqual(mutationLiteral(value), undefined);
    for (const value of ['execute()', '0 or execute()', '"text"; execute()', {}, null]) assert.throws(() => mutationLiteral(value), /PERSISTENT_LITERAL_REQUIRED/);
    assert.throws(() => mutationLiteral('"\\q"'), /Unsupported Lua string escape/);
    assert.throws(() => readPersistentMutationBlock(block('npc_memory_set', { KEY: 'visits', MODE: 'future', VALUE: 0 })), /INVALID_PERSISTENT_VALUE_MODE/);
    for (const fields of [{ MODE: 'number', VALUE: 'execute()' }, { MODE: 'raw', VALUE: 'nil' }]) {
      assert.throws(() => readPersistentMutationBlock(block('npc_memory_set', { KEY: 'visits', ...fields })), /INVALID_PERSISTENT_MUTATION/);
    }
    assert.throws(() => readPersistentMutationBlock(block('npc_flag_set', { FLAG_NAME: 'done', VALUE: 'execute()' })), /EXPECTED_BOOLEAN/);
    assert.deepEqual(readPersistentMutationBlock(block('npc_flag_set', { FLAG_NAME: 'done', VALUE: 'true' })), { kind: 'flag-set', flagName: 'done', value: true });
    assert.throws(() => readPersistentMutationBlock(block('npc_cooldown_set', { ACTION_ID: 'daily', DURATION_SEC: 'execute()' })), /EXPECTED_NUMBER/);
    for (const [seconds, milliseconds] of [[0, 0], [0.001, 1], ['1.001', 1001], ['1.002', 1002], [1000.001, 1000001], ['1e3', 1000000]]) {
      assert.deepEqual(readPersistentMutationBlock(block('npc_cooldown_set', { ACTION_ID: 'daily', DURATION_SEC: seconds })),
        { kind: 'cooldown-set', actionId: 'daily', durationMs: milliseconds });
    }
    for (const seconds of [null, false, NaN, Infinity, -Infinity, -1, 0.0001, 1e-8, Number.MIN_VALUE, 1.0001, 1e21, 2147483647.001]) {
      assert.throws(() => readPersistentMutationBlock(block('npc_cooldown_set', { ACTION_ID: 'daily', DURATION_SEC: seconds })), /INVALID_PERSISTENT_MUTATION/);
    }
    assert.deepEqual(readPersistentMutationBlock(block('npc_world_set', { KEY: 'weather', VALUE: 'rain' })), { kind: 'world-set', key: 'weather', value: 'rain' });
    assert.throws(() => persistentMutationBlock({ ...mutations[0], key: '' }), /INVALID_PERSISTENT_MUTATION/);
  });

  it('executes real SQL mutations for two native players and detects scope faults, overflow and failed writes', function () {
    this.timeout(60000);
    const root = fileURLToPath(new URL('..', import.meta.url)), scratch = mkdtempSync(join(tmpdir(), 'npcc-mutations-'));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/hsqldb.jar:/srv/StarMade/lib/junit-4.10.jar';
    try {
      const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        ...['test/contracts/java/NativeHookFixture.java', 'test/runtime/java/NativePlayerSaveFixture.java', 'test/runtime/java/NativeEconomyFixture.java'].map(path => join(root, path))], { encoding: 'utf8', timeout: 20000 });
      assert.equal(compiled.error, undefined); assert.equal(compiled.status, 0, compiled.stderr);
      const extra: DialoguePersistentMutation[] = [
        { kind: 'table-set', table: 'visits', column: 'done', value: false }, { kind: 'table-set', table: 'visits', column: 'text', value: '' },
        { kind: 'memory-set', key: 'visits', value: Number.MAX_SAFE_INTEGER }, { kind: 'reputation-set', npcId: 'guild', value: -2147483648 },
        { kind: 'stock-set', shopId: 'trader', typeId: 488, count: 2147483647 },
        { kind: 'cooldown-set', actionId: 'millisecond', durationMs: 1001 },
      ];
      const reference = { kind: 'variable', scope: 'module', name: 'dynamicValue' } as const;
      const dynamic: DialoguePersistentMutation[] = [
        { kind: 'memory-set', key: 'dynamic', value: reference },
        { kind: 'memory-increment', key: 'dynamic', amount: reference },
        { kind: 'flag-set', flagName: 'dynamic', value: reference },
        { kind: 'reputation-set', npcId: 'dynamic', value: reference },
        { kind: 'reputation-add', npcId: 'dynamic', amount: reference },
        { kind: 'cooldown-set', actionId: 'dynamic', durationMs: reference },
        { kind: 'stock-initialize', shopId: 'dynamic', typeId: 424, count: reference },
        { kind: 'stock-add', shopId: 'dynamic', typeId: 424, count: reference },
        { kind: 'stock-set', shopId: 'dynamic', typeId: 424, count: reference },
        { kind: 'world-set', key: 'dynamic', value: reference },
        { kind: 'table-set', table: 'visits', column: 'count', value: reference },
        { kind: 'table-increment', table: 'visits', column: 'count', amount: reference },
      ];
      const actions: readonly DialoguePersistentMutation[] = [...mutations, ...extra, ...dynamic], hooks = actions.map(createDialogueActionHook);
      const ir: DialogueIR = { version: 1, name: 'mutations', root: 'root', persistence,
        variables: [{ name: 'dynamicValue', scope: 'module', value: 1 }], nodes: [
        { id: 'root', kind: 'text', text: 'Root', duration: 0, choices: actions.map((_, i) => ({ label: String(i), target: 'write_' + i })) },
        ...actions.map((action, i) => ({ id: 'write_' + i, kind: 'text' as const, text: 'Writing...', duration: 0, choices: [], action, reactions: [{ code: 0, target: 'done' }] })),
        { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
      ] };
      const native = compileDialogue(ir); assert.deepEqual(native.diagnostics, []);
      const call = (i: number, player = 'native') => hooks[i].funcName + '(' + player + ')';
      const statements = [
        `assert(${call(0)}==0); assert(_memGetNumber(alice,"visits",-1)==0,"native memory write mismatch")`,
        `assert(${call(1)}==0); assert(_memGetNumber(alice,"visits",-1)==0.5)`,
        `assert(${call(2)}==0); assert(_memGetText(alice,"flag:done","missing")=="0")`,
        `assert(${call(3)}==0); assert(_repGet(alice,"guild")==0)`,
        `assert(${call(4)}==0); assert(_repGet(alice,"guild")==-2)`,
        `assert(${call(5)}==0); assert(_repGet(alice,"guild")==0)`,
        `assert(${call(6)}==0); local r=_cooldownRemaining(alice,"daily"); assert(r>0 and r<=120000)`,
        `assert(${call(7)}==0); assert(_cooldownRemaining(alice,"daily")==0)`,
        `assert(${call(8)}==0); assert(_stockGet("trader",488)==3)`,
        `assert(${call(9)}==0); assert(_stockGet("trader",488)==5)`,
        `assert(${call(8, 'nativeOther')}==0); assert(_stockGet("trader",488)==5,"initialization overwrote shared stock")`,
        `assert(${call(10)}==0); assert(_stockGet("trader",488)==0)`,
        `assert(${call(11)}==0); assert(_worldGet("event","missing")=="")`,
        `assert(${call(12)}==0); assert(_dbHasPlayerRow("VISITS",alice)); assert(_dbGetPlayerValue("VISITS","COUNT",alice,nil)==nil)`,
        `assert(${call(13)}==0); assert(_dbGetPlayerValue("VISITS","COUNT",alice,nil)==0.25)`,
        `assert(${call(14)}==0); assert(_dbGetPlayerValue("VISITS","DONE",alice,nil)==false)`,
        `assert(${call(15)}==0); assert(_dbGetPlayerValue("VISITS","TEXT",alice,nil)=="")`,
      ];
      const program = native.lua!
        .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "SYNTHETIC" end}}')
        .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:persistent_mutations"') + `
local alice,bob=_playerKey(native),_playerKey(nativeOther)
local graph=create(native,luajava.newInstance("javax.script.SimpleBindings"))
assert(graph:getMainState()~=nil)
${statements.join('\n')}
assert(not _memHas(bob,"visits") and not _memHas(bob,"flag:done"))
assert(_repGet(bob,"guild")==0 and _cooldownRemaining(bob,"daily")==0)
assert(not _dbHasPlayerRow("VISITS",bob),"custom table leaked across players")
assert(${call(1, 'nativeOther')}==0); assert(_memGetNumber(bob,"visits",-1)==0.5)
assert(${call(1, 'nativeOther')}==0); assert(_memGetNumber(bob,"visits",-1)==1,"non-idempotent increment did not repeat")
assert(_memGetNumber(alice,"visits",-1)==0.5)
local function refuses(fn)
  local ok,err=pcall(fn)
  assert(not ok,"failed SQL mutation became success")
  assert(err~=nil)
end
assert(${call(16)}==0)
refuses(function() return ${call(1)} end)
assert(_memGetNumber(alice,"visits",-1)==9007199254740991,"overflow was not rolled back")
assert(${call(17)}==0)
refuses(function() return ${call(4)} end)
assert(_repGet(alice,"guild")==-2147483648,"reputation overflow was not rolled back")
assert(${call(18)}==0)
refuses(function() return ${call(9)} end)
assert(_stockGet("trader",488)==2147483647,"stock overflow was not rolled back")
_memSet(alice,"visits","broken")
refuses(function() return ${call(1)} end)
assert(_memGetText(alice,"visits","")=="broken","corrupt memory was replaced")
local originalRead=_dbGetPlayerValue
_dbGetPlayerValue=function() return "fault" end
refuses(function() return ${call(12)} end)
_dbGetPlayerValue=originalRead
assert(_dbGetPlayerValue("VISITS","COUNT",alice,nil)==0.25,"failed readback was not rolled back")
_dbExec("ALTER TABLE VISITS ALTER COLUMN COUNT SET NOT NULL")
refuses(function() return ${call(12)} end)
assert(_dbGetPlayerValue("VISITS","COUNT",alice,nil)==0.25)
local originalBind=luajava.bindClass
local clockReads=0
luajava.bindClass=function(name) if name=="java.lang.System" then return {currentTimeMillis=function() clockReads=clockReads+1; return 1000 end} end return originalBind(name) end
assert(${call(6)}==0 and clockReads==1,"cooldown observed more than one clock")
assert(_dbGet("SELECT expires_at FROM npc_cooldowns WHERE player=? AND action_id=?",alice,_moduleKey("daily"))==121000)
assert(${call(19)}==0 and clockReads==2,"millisecond cooldown observed more than one clock")
assert(_dbGet("SELECT expires_at FROM npc_cooldowns WHERE player=? AND action_id=?",alice,_moduleKey("millisecond"))==2001,"millisecond duration was rounded")
for _,badClock in ipairs({-1,0.5,"bad",9007199254740991,0/0}) do
  luajava.bindClass=function(name) if name=="java.lang.System" then return {currentTimeMillis=function() return badClock end} end return originalBind(name) end
  refuses(function() return ${call(6)} end)
  assert(_dbGet("SELECT expires_at FROM npc_cooldowns WHERE player=? AND action_id=?",alice,_moduleKey("daily"))==121000,"invalid clock performed a write")
end
luajava.bindClass=originalBind
assert(_cooldownRemaining(alice,"daily")==0)
dynamicValue=2
assert(${call(20)}==0); assert(_memGetNumber(alice,"dynamic",-1)==2)
assert(${call(21)}==0); assert(_memGetNumber(alice,"dynamic",-1)==4)
assert(${call(21, 'nativeOther')}==0); assert(_memGetNumber(bob,"dynamic",-1)==2)
assert(_memGetNumber(alice,"dynamic",-1)==4,"dynamic player identity leaked")
dynamicValue=false
assert(${call(22)}==0); assert(_memGetText(alice,"flag:dynamic","")=="0")
dynamicValue="false"
refuses(function() return ${call(22)} end)
assert(_memGetText(alice,"flag:dynamic","")=="0")
dynamicValue=-3
assert(${call(23)}==0); assert(_repGet(alice,"dynamic")==-3)
dynamicValue=2
assert(${call(24)}==0); assert(_repGet(alice,"dynamic")==-1)
dynamicValue=0.5
refuses(function() return ${call(23)} end)
assert(_repGet(alice,"dynamic")==-1)
dynamicValue=1001
assert(${call(25)}==0); assert(_cooldownRemaining(alice,"dynamic")<=1001)
dynamicValue=-1
refuses(function() return ${call(25)} end)
dynamicValue=3
assert(${call(26)}==0); assert(_stockGet("dynamic",424)==3)
dynamicValue=2
assert(${call(26, 'nativeOther')}==0); assert(_stockGet("dynamic",424)==3)
assert(${call(27)}==0); assert(_stockGet("dynamic",424)==5)
dynamicValue=0
assert(${call(28)}==0); assert(_stockGet("dynamic",424)==0)
dynamicValue=-1
refuses(function() return ${call(28)} end)
assert(_stockGet("dynamic",424)==0)
dynamicValue="ready"
assert(${call(29)}==0); assert(_worldGet("dynamic","")=="ready")
dynamicValue={}
refuses(function() return ${call(29)} end)
assert(_worldGet("dynamic","")=="ready")
dynamicValue=0
assert(${call(30)}==0); assert(_dbGetPlayerValue("VISITS","COUNT",alice,nil)==0)
dynamicValue=0.5
assert(${call(31)}==0); assert(_dbGetPlayerValue("VISITS","COUNT",alice,nil)==0.5)
dynamicValue="bad"
refuses(function() return ${call(30)} end)
assert(_dbGetPlayerValue("VISITS","COUNT",alice,nil)==0.5)
dynamicValue=0
assert(${call(30)}==0)
_dbExec("ALTER TABLE VISITS ALTER COLUMN COUNT INTEGER")
dynamicValue=0.5
refuses(function() return ${call(31)} end)
assert(_dbGetPlayerValue("VISITS","COUNT",alice,nil)==0,"dynamic integer coercion was not rolled back")
dynamicValue=0
assert(${call(31)}==0); assert(_dbGetPlayerValue("VISITS","COUNT",alice,nil)==0)
_dbExec("DROP TABLE VISITS")
refuses(function() return ${call(13)} end)
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
      const wrongScope = program.replace('_memSet(player, "visits", 0)', '_memSet(player, "wrong", 0)');
      assert.notEqual(wrongScope, program);
      const wrongDynamicReadback = program.replaceAll('if after ~= expected then error("PERSISTENT_WRITE_MISMATCH",0) end', '');
      assert.notEqual(wrongDynamicReadback, program);
      for (const [source, status] of [[program, 0], [wrongScope, 1], [wrongDynamicReadback, 1]] as const) {
        const path = join(scratch, 'mutations.lua'); writeFileSync(path, source);
        const result = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 15000 });
        assert.equal(result.error, undefined); assert.equal(result.status, status, result.stderr);
        assert.equal(result.stdout.includes('NATIVE_ECONOMY_FIXTURE_COMPLETE'), status === 0);
        if (status !== 0) assert.match(result.stderr, /native memory write mismatch|failed SQL mutation became success/);
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
