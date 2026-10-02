/** Persistent observations share one bounded predicate compiler, including API and CLI input. */
import assert from 'node:assert/strict';
import { createDialogueConditionHook } from '../src/core/DialogueConditions.js';
import { compileDialogue, decodeDialogueInput, dialogueFromScript, dialogueFromGenerator, DialogNode, HsqlState, Hooks,
  ScriptDefinition, LuaEmitter, type DialogueCondition, type DialogueIR, type DialoguePersistence } from '../src/index.js';
import { compileDialogueCondition, decodeDialogueCondition, validateDialogueConditionPersistence } from '../src/core/DialogueConditions.js';
import { type DialoguePersistentRead, compileDialoguePersistentRead } from '../src/core/DialoguePersistentReads.js';
import { runDialogueCli } from '../src/cli/DialogueCommand.js';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { typedConditionBlock, readTypedCondition } from '../ui/src/generator/typedConditions.js';
import { persistentConditionBlock, readPersistentConditionBlock, persistentNumber,
  readPersistentBranchBlock, persistentBranchBlock } from '../ui/src/generator/persistentConditions.js';
import { createDialogueConditionAuthoringHook, readDialogueConditionAuthoringHook,
  type DialogueConditionOrigin } from '../src/core/DialogueConditionAuthoring.js';
import { createState } from '../ui/src/generator/state.js';
import { createGenerator } from '../ui/src/generator/core.js';

const reads: DialoguePersistentRead[] = [
  { kind: 'memory-number', key: 'visits', defaultValue: 0 },
  { kind: 'memory-text', key: 'greeting', defaultValue: '' },
  { kind: 'memory-exists', key: 'seen' }, { kind: 'flag', flagName: 'delivered' },
  { kind: 'quest-status', questId: 'delivery' }, { kind: 'quest-step', questId: 'delivery' },
  { kind: 'reputation', npcId: 'guild' }, { kind: 'cooldown-active', actionId: 'daily' },
  { kind: 'cooldown-remaining', actionId: 'daily' }, { kind: 'stock', shopId: 'trader', typeId: 488 },
  { kind: 'world-number', key: 'weather', defaultValue: 0 }, { kind: 'world-text', key: 'event', defaultValue: '' },
  { kind: 'table-number', table: 'visits', column: 'count', defaultValue: 0 },
  { kind: 'table-text', table: 'visits', column: 'name', defaultValue: '' }, { kind: 'table-exists', table: 'visits' },
];
const persistence: DialoguePersistence = { profile: 'hsqldb-world/v1', scope: { projectId: 'guild', moduleId: 'npc' },
  features: ['memory', 'quests', 'reputation', 'cooldowns', 'stock', 'world-state'],
  tables: [{ name: 'visits', columns: 'player VARCHAR(255) PRIMARY KEY, count DOUBLE, name LONGVARCHAR' }] };
function predicate(read: DialoguePersistentRead): DialogueCondition {
  const valueType = compileDialoguePersistentRead(read).valueType;
  const decoded = decodeDialogueCondition({ kind: 'persistent', read, operator: '==',
    value: valueType === 'number' ? 0 : valueType === 'text' ? '' : false });
  assert.deepEqual(decoded.diagnostics, []); return decoded.condition!;
}
function project(condition: DialogueCondition): DialogueIR {
  return { version: 1, name: 'persistent', root: 'check', persistence, nodes: [
    { id: 'check', kind: 'text', text: 'Checking...', duration: 0, choices: [], condition,
      reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] },
    { id: 'yes', kind: 'text', text: 'Yes', duration: 0, choices: [] },
    { id: 'no', kind: 'text', text: 'No', duration: 0, choices: [] },
  ] };
}

describe('Integrated persistent predicates', () => {
  it('shares all persistent parent branches with the typed expression compiler and preserves exact editable imports', () => {
    registerAllBlocks(Blockly);
    const cases = [
      { type: 'npc_check_stock', origin: 'stock', fields: { SHOP_ID: 'trader', ITEM_TYPE: 488, OP: '>', VALUE: 0 } },
      { type: 'npc_check_rep', origin: 'reputation', fields: { NPC_ID: 'guild', OP: '>=', VALUE: -1 } },
      { type: 'npc_check_cooldown', origin: 'cooldown', fields: { ACTION_ID: 'daily', STATE: 'expired' } },
      { type: 'npc_check_flag_db', origin: 'flag-db', fields: { FLAG_NAME: 'done', VALUE: 'false' } },
      { type: 'npc_check_world', origin: 'world', fields: { KEY: 'event', OP: '~= text', VALUE: 'storm' } },
      { type: 'npc_check_world', origin: 'world', fields: { KEY: 'weather', OP: '> num', VALUE: '0' } },
      { type: 'npc_quest_require_status', origin: 'quest-status', fields: { QUEST_ID: 'delivery', STATUS: 'active' } },
      { type: 'npc_quest_require_step', origin: 'quest-step', fields: { QUEST_ID: 'delivery', OP: '>=', STEP: 2 } },
    ] satisfies { type: string; origin: DialogueConditionOrigin; fields: Record<string, string | number> }[];
    for (const entry of cases) {
      const workspace = new Blockly.Workspace(), restored = new Blockly.Workspace();
      try {
        const root = workspace.newBlock('npc_greeting'), choice = workspace.newBlock('npc_choice'), branch = workspace.newBlock(entry.type);
        root.setFieldValue('guild', 'PROJECT_ID'); root.setFieldValue('npc', 'MODULE_ID');
        root.getInput('CHOICES')!.connection!.connect(choice.previousConnection!);
        choice.getInput('ACTIONS')!.connection!.connect(branch.previousConnection!);
        for (const [name, value] of Object.entries(entry.fields)) branch.setFieldValue(String(value), name);
        const parsed = readPersistentBranchBlock(branch)!;
        assert.equal(parsed.origin, entry.origin);
        const decoded = decodeDialogueCondition(parsed.condition); assert.deepEqual(decoded.diagnostics, []);
        const definition = createDialogueConditionAuthoringHook(decoded.condition!, entry.origin);
        assert.deepEqual(readDialogueConditionAuthoringHook(definition.body.join('\n')), { origin: entry.origin, condition: decoded.condition });
        const generator = compileWorkspace(workspace, 'parent parity');
        const visual = dialogueFromGenerator(generator.state, 'parent parity', persistence.scope);
        assert.deepEqual(visual.diagnostics, []);
        assert.deepEqual(visual.ir!.nodes.find(node => node.condition)!.condition, decoded.condition);
        const db = new HsqlState(persistence.scope); db.conditionHook(decoded.condition!);
        const script = new ScriptDefinition({ name: 'parent parity', db });
        const nativeNodes = new Map(visual.ir!.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
        for (const node of visual.ir!.nodes) {
          const native = nativeNodes.get(node.id)!;
          if (node.condition) native.setHook(createDialogueConditionAuthoringHook(node.condition, entry.origin));
          for (const route of node.reactions ?? []) native.addReaction(route.code, nativeNodes.get(route.target)!);
          for (const choice of node.choices) native.addChoice(choice.label, nativeNodes.get(choice.target)!);
        }
        script.root = nativeNodes.get(visual.ir!.root)!;
        const api = dialogueFromScript(script); assert.deepEqual(api, visual);
        assert.deepEqual(compileDialogue(api.ir!), compileDialogue(visual.ir!));
        Blockly.serialization.workspaces.load(parseLuaToBlocklyState(generator.lua), restored);
        const imported = restored.getAllBlocks(false).find(block => block.type === entry.type)!;
        assert.ok(imported); assert.deepEqual(readPersistentBranchBlock(imported), parsed);
        assert.deepEqual(dialogueFromGenerator(compileWorkspace(restored, 'parent parity').state, 'parent parity', persistence.scope), visual);
        const serialized = persistentBranchBlock(decoded.condition!, entry.origin);
        assert.equal(serialized.type, entry.type);
      } finally { restored.dispose(); workspace.dispose(); }
    }
    const adapter = (type: string, fields: Record<string, unknown>, connected = false) => ({ type,
      getFieldValue: (name: string) => fields[name], getInputTargetBlock: () => connected ? {} : null });
    assert.equal(readPersistentBranchBlock(adapter('future', {})), null);
    assert.equal(readPersistentBranchBlock(adapter('npc_check_stock', cases[0].fields, true)), null);
    assert.throws(() => persistentBranchBlock(predicate(reads[0]), 'future'), /UNSUPPORTED_PERSISTENT_BRANCH_ORIGIN/);
    assert.throws(() => persistentBranchBlock(predicate(reads[0]), 'stock'), /UNSUPPORTED_PERSISTENT_BRANCH_SHAPE/);
    assert.throws(() => createDialogueConditionAuthoringHook({ kind: 'constant', value: true }, 'stock'), /INCOMPATIBLE_TYPED_CONDITION_ORIGIN/);
    assert.throws(() => createDialogueConditionAuthoringHook(predicate(reads[0]), 'stock'), /INCOMPATIBLE_TYPED_CONDITION_ORIGIN/);
    assert.throws(() => createDialogueConditionAuthoringHook({ kind: 'persistent', read: { kind: 'world-number', key: 'event', defaultValue: 1 }, operator: '==', value: 0 }, 'world'), /INCOMPATIBLE_TYPED_CONDITION_ORIGIN/);
    assert.throws(() => readPersistentBranchBlock(adapter('npc_check_world', { KEY: 'event', OP: null, VALUE: 0 })), /INVALID_PERSISTENT_WORLD_OPERATOR/);
  });
  it('decodes and compiles every observed value type through bounded JSON and the canonical backend', () => {
    for (const read of reads) {
      const condition = predicate(read), input = project(condition);
      const decoded = decodeDialogueInput(input); assert.deepEqual(decoded.diagnostics, []);
      const generated = compileDialogue(decoded.ir!); assert.deepEqual(generated.diagnostics, []);
      assert.match(generated.lua!, /NPCC_PERSISTENCE_SCOPE_V1 guild npc/);
      assert.ok(generated.sourceMap.some(span => span.nodeId === 'check' && span.property === 'condition'));
      assert.deepEqual(compileDialogue(decoded.ir!), generated);
      const compiled = compileDialogueCondition(condition);
      assert.ok(compiled.capabilities.includes('persistence.' + read.kind + '.read'));
      assert.equal(compiled.lua!.includes(' == false'), compileDialoguePersistentRead(read).valueType === 'boolean');
    }
  });

  it('rejects mismatched comparison types, coercion, arbitrary source, invalid defaults and unknown fields', () => {
    const has = (value: unknown, code: string, property: string) => {
      const decoded = decodeDialogueCondition(value); assert.equal(decoded.condition, null);
      assert.ok(decoded.diagnostics.some(d => d.code === code && d.property === property), JSON.stringify(decoded));
    };
    const good = { kind: 'persistent', read: reads[0], operator: '==', value: 0 };
    has({ ...good, read: null }, 'EXPECTED_OBJECT', 'read');
    has({ ...good, read: { ...reads[0], defaultValue: '0' } }, 'EXPECTED_NUMBER', 'read.defaultValue');
    for (const value of ['0', false, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      has({ ...good, value }, 'INVALID_PERSISTENT_COMPARISON_VALUE', 'value');
    }
    has({ ...good, operator: 'or execute()' }, 'INVALID_CONDITION_OPERATOR', 'operator');
    has({ ...good, read: reads[2], operator: '<', value: false }, 'INVALID_CONDITION_OPERATOR', 'operator');
    has({ ...good, read: reads[2], value: 'false' }, 'INVALID_PERSISTENT_COMPARISON_VALUE', 'value');
    has({ ...good, read: reads[1], value: 0 }, 'INVALID_PERSISTENT_COMPARISON_VALUE', 'value');
    has({ ...good, read: reads[1], value: 'a'.repeat(65537) }, 'INVALID_PERSISTENT_COMPARISON_VALUE', 'value');
    has({ ...good, rawLua: 'execute()' }, 'UNSUPPORTED_PROPERTY', 'rawLua');
    const nested = { kind: 'not', operand: { ...good, read: { kind: 'future' } } };
    has(nested, 'UNSUPPORTED_PERSISTENT_READ', 'operand.read.kind');
    const snapshot = decodeDialogueCondition(good); Reflect.set(good.read, 'key', 'changed');
    assert.equal(Reflect.get(Reflect.get(snapshot.condition!, 'read'), 'key'), 'visits');
    Reflect.set(good.read, 'key', 'visits');
  });

  it('checks every nested read dependency with node/property diagnostics before lowering or CLI writes', async () => {
    const condition: DialogueCondition = { kind: 'not', operand: { kind: 'all', operands: [predicate(reads[0]), predicate(reads[12])] } };
    assert.deepEqual(validateDialogueConditionPersistence(condition, persistence), []);
    assert.deepEqual(validateDialogueConditionPersistence({ kind: 'constant', value: true }, undefined), []);
    const malformed = { ...predicate(reads[0]) }; Reflect.set(malformed, 'read', null);
    assert.ok(validateDialogueConditionPersistence(malformed, persistence).length);
    for (const declared of [undefined, { ...persistence, features: [], tables: [] }]) {
      const input = { ...project(condition), persistence: declared };
      const decoded = decodeDialogueInput(input); assert.equal(decoded.ir, null);
      assert.ok(decoded.diagnostics.some(d => d.nodeId === 'check' && (d.code === 'PERSISTENCE_REQUIRED' || d.code === 'PERSISTENCE_FEATURE_REQUIRED')));
      const outputs: string[] = [];
      assert.equal(await runDialogueCli(['compile', '-'], {
        readSource: async () => JSON.stringify(input), writeArtifact: async () => { throw new Error('Unsafe artifact'); },
        stdout: async () => { throw new Error('Unsafe stdout'); }, stderr: async text => { outputs.push(text); },
      }), 1);
      assert.match(outputs.join(''), /PERSISTENCE/);
    }
    const overflow = project(predicate({ kind: 'flag', flagName: '漢'.repeat(83) }));
    assert.ok(decodeDialogueInput(overflow).diagnostics.some(d => d.nodeId === 'check' && d.property === 'condition.read.flagName'));
    for (const read of reads) {
      const input = project(predicate(read)), output: string[] = [];
      assert.equal(await runDialogueCli(['compile', '-'], {
        readSource: async () => JSON.stringify(input), writeArtifact: async () => { throw new Error('Unexpected file'); },
        stdout: async text => { output.push(text); }, stderr: async () => { throw new Error('Unexpected diagnostic'); },
      }), 0);
      assert.equal(output.join(''), compileDialogue(input).lua + '\n');
    }
  });

  it('preserves fluent declarations and refuses altered executable hook bodies', () => {
    for (const read of reads) {
      const condition = predicate(read), db = new HsqlState(persistence.scope);
      db.defineTable('visits', { player: 'VARCHAR(255) PRIMARY KEY', count: 'DOUBLE', name: 'LONGVARCHAR' });
      const script = new ScriptDefinition({ name: 'persistent', db });
      script.root = new DialogNode('check', 'Checking...', 0).setHook(db.conditionHook(condition));
      script.root.addReaction(0, new DialogNode('yes', 'Yes', 0)).addReaction(-1, new DialogNode('no', 'No', 0));
      const adapted = dialogueFromScript(script); assert.deepEqual(adapted.diagnostics, []);
      assert.deepEqual(adapted.ir!.nodes.find(node => node.id === 'check')!.condition, decodeDialogueCondition(condition).condition);
      assert.deepEqual(compileDialogue(adapted.ir!).diagnostics, []);
      assert.match(LuaEmitter.emit(script), /NPCC_PERSISTENCE_SCOPE_V1/);
      script.root.hook!.body.push('externalEffect()'); assert.equal(dialogueFromScript(script).ir, null);
    }
    const missing = new ScriptDefinition({ name: 'missing' });
    missing.root = new DialogNode('check', 'Checking...', 0).setHook(Hooks.condition(predicate(reads[0])));
    assert.throws(() => LuaEmitter.emit(missing), /PERSISTENCE_REQUIRED/);
    const incomplete = new ScriptDefinition({ name: 'missing', db: new HsqlState(persistence.scope) });
    incomplete.root = missing.root;
    assert.throws(() => LuaEmitter.emit(incomplete), /PERSISTENCE_FEATURE_REQUIRED/);
  });

  it('preserves all fifteen read families through actual Blockly, canonical Lua import and visual round trips', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      for (const read of reads) {
        const condition = read.kind === 'quest-status'
          ? decodeDialogueCondition({ kind: 'persistent', read, operator: '==', value: 'none' }).condition! : predicate(read);
        Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [
          { type: 'npc_sqlite_table', fields: { TABLE: 'visits', COLS: persistence.tables[0].columns } },
          { type: 'npc_greeting', fields: { TEXT: 'Root', PROJECT_ID: 'guild', MODULE_ID: 'npc' },
            inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Check' }, inputs: { ACTIONS: { block: {
              type: 'npc_if_condition', extraState: { resultCodes: [0, -1] }, inputs: {
                COND: { block: typedConditionBlock(condition) },
                THEN: { block: { type: 'npc_say', fields: { TEXT: 'Yes', MS: 0 } } },
                ELSE: { block: { type: 'npc_say', fields: { TEXT: 'No', MS: 0 } } },
              },
            } } } } } } },
        ] } }, workspace);
        const original = compileWorkspace(workspace, 'persistent');
        const adapted = dialogueFromGenerator(original.state, 'persistent', persistence.scope);
        assert.deepEqual(adapted.diagnostics, [], read.kind);
        assert.deepEqual(adapted.ir!.nodes.find(node => node.condition)!.condition, decodeDialogueCondition(condition).condition);
        const canonical = compileDialogue(adapted.ir!); assert.deepEqual(canonical.diagnostics, []);
        for (const lua of [original.lua, canonical.lua!]) {
          const imported = parseLuaToBlocklyState(lua); assert.deepEqual(imported.npcImport.issues, [], read.kind);
          workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
          const restored = dialogueFromGenerator(compileWorkspace(workspace, 'persistent').state, 'persistent', persistence.scope);
          assert.deepEqual(restored.diagnostics, []);
          assert.deepEqual(restored.ir!.nodes.find(node => node.condition)!.condition, decodeDialogueCondition(condition).condition);
        }
        const altered = canonical.lua!.replace('return observed', 'externalEffect(); return observed');
        assert.notEqual(altered, canonical.lua); assert.throws(() => parseLuaToBlocklyState(altered), /ALTERED_TYPED_CONDITION_BODY/);
        const extra = canonical.lua!.replace('function create(dialogObject, bindings)', '_dbExec("DELETE FROM npc_memory")\nfunction create(dialogObject, bindings)');
        assert.ok(parseLuaToBlocklyState(extra).npcImport.issues.some(issue => issue.code === 'UNSUPPORTED_MODULE_PREAMBLE'));
        workspace.clear();
      }
    } finally { workspace.dispose(); }
  });

  it('refuses unrepresentable editor predicates and executable field values instead of silently changing their meaning', () => {
    const block = (type: string, fields: Record<string, unknown>, inputs: Record<string, unknown> = {}) => ({ type,
      getFieldValue: (name: string) => fields[name], getInputTargetBlock: (name: string) => inputs[name] ?? null });
    assert.equal(persistentNumber('1e2'), 100); assert.equal(persistentNumber('0.5'), 0.5);
    assert.equal(persistentNumber('0 or execute()'), '0 or execute()');
    assert.equal(readPersistentConditionBlock(block('unknown', {})), null);
    assert.deepEqual(readTypedCondition(block('npc_check_credits', { AMOUNT: '0' }), createState()), { kind: 'credits', operator: '>=', amount: 0 });
    for (const input of ['VALUE_VAR', 'DEFAULT_VAR']) assert.equal(readPersistentConditionBlock(block('npc_cond_memory_number', {}, { [input]: {} })), null);
    for (const op of [undefined, '==text', 'or execute()']) assert.throws(() => readPersistentConditionBlock(block('npc_cond_world', { OP: op })), /INVALID_PERSISTENT_WORLD_OPERATOR/);
    for (const fields of [{ KEY: 'visits', OP: '==', VALUE: 'read()', DEFAULT: 0 },
      { KEY: 'visits', OP: '==', VALUE: 0, DEFAULT: 'read()' }]) {
      assert.throws(() => readTypedCondition(block('npc_cond_memory_number', fields), createState()), /INVALID_TYPED_CONDITION/);
    }
    for (const [type, fields] of [
      ['npc_cond_memory_exists', { KEY: 'seen', EXPECT: 'invalid' }],
      ['npc_cond_flag_db', { FLAG_NAME: 'delivered', VALUE: 'true' }],
      ['npc_cond_cooldown', { ACTION_ID: 'daily', STATE: 'active' }],
      ['npc_cond_cooldown', { ACTION_ID: 'daily', STATE: 'invalid' }],
      ['npc_cond_world', { KEY: 'weather', OP: '== num', VALUE: '0' }],
      ['npc_cond_world', { KEY: 'event', OP: '== text', VALUE: '' }],
      ['npc_cond_memory_number', { KEY: 'visits', OP: 0, VALUE: 0, DEFAULT: 0 }],
    ] as const) {
      const declared = readPersistentConditionBlock(block(type, fields));
      const decoded = decodeDialogueCondition(declared);
      assert.equal(decoded.condition === null, fields.OP === 0 || fields.EXPECT === 'invalid' || fields.STATE === 'invalid');
    }
    for (const condition of [
      decodeDialogueCondition({ kind: 'persistent', read: reads[0], operator: '>', value: 0.5 }).condition!,
      decodeDialogueCondition({ kind: 'persistent', read: reads[1], operator: '~=', value: '' }).condition!,
      decodeDialogueCondition({ kind: 'persistent', read: reads[7], operator: '==', value: true }).condition!,
    ]) assert.deepEqual(readTypedCondition(block(typedConditionBlock(condition).type, typedConditionBlock(condition).fields), createState()), condition);
    const futureStatus = decodeDialogueCondition({ kind: 'persistent', read: reads[4], operator: '==', value: 'future' }).condition!;
    assert.throws(() => typedConditionBlock(futureStatus), /UNSUPPORTED_PERSISTENT_CONDITION_EDITOR_SHAPE/);
    for (const condition of [
      decodeDialogueCondition({ kind: 'persistent', read: reads[1], operator: '<', value: '' }).condition!,
      decodeDialogueCondition({ kind: 'persistent', read: reads[2], operator: '~=', value: false }).condition!,
      decodeDialogueCondition({ kind: 'persistent', read: reads[6], operator: '~=', value: 0 }).condition!,
      decodeDialogueCondition({ kind: 'persistent', read: reads[10], operator: '<', value: 0 }).condition!,
    ]) assert.throws(() => persistentConditionBlock(condition), /UNSUPPORTED_PERSISTENT_CONDITION_EDITOR_SHAPE/);
  });

  it('blocks malformed visual storage dependencies before Lua emission while preserving disabled predicate drafts', () => {
    const generator = createGenerator();
    const expr = { type: 'npc_cond_memory_exists', getFieldValue: (name: string) => name === 'KEY' ? 'seen' : 'true', getInputTargetBlock: () => null };
    const branch = { type: 'npc_if_condition', getFieldValue: () => null,
      getInputTargetBlock: (name: string) => name === 'COND' ? expr : null, getNextBlock: () => null };
    generator.state.rootVar = generator.processActionBlock(branch, null);
    generator.state.usesHsqlMemory = false;
    assert.throws(() => generator.emitLua('missing', persistence.scope), (error: { nodeId: string; diagnostics: { code: string }[] }) => {
      assert.equal(error.nodeId, generator.state.rootVar);
      assert.equal(error.diagnostics[0].code, 'PERSISTENCE_REQUIRED'); return true;
    });
    generator.state.usesHsqlMemory = true;
    const node = generator.state.nodes.find(node => node.condition);
    node.condition = predicate({ kind: 'memory-exists', key: 'a'.repeat(252) });
    assert.throws(() => generator.emitLua('overflow', persistence.scope), /PERSISTENCE_KEY_LIMIT/);
    node.condition = predicate({ kind: 'table-exists', table: 'visits' });
    assert.throws(() => generator.emitLua('undeclared', persistence.scope), /UNDECLARED_PERSISTENCE_TABLE/);
    generator.state.dbTables.set('visits', { cols: 'player VARCHAR(30) PRIMARY KEY, count INTEGER' });
    assert.throws(() => generator.emitLua('bad-owner', persistence.scope), /PERSISTENT_PLAYER_KEY_REQUIRED/);
    node.condition = predicate(reads[2]); generator.state.dbTables.clear();
    const repaired = createDialogueConditionHook(node.condition);
    const definition = generator.state.hooks.get(node.hook);
    definition.body = repaired.body; definition.parameterNames = repaired.parameterNames;
    assert.match(generator.emitLua('valid', persistence.scope), /_memHas/);
  });
});
