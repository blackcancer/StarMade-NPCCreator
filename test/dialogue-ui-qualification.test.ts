/** UI/import admission qualification: real workspaces and explicit data-only adapters. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace, validateAndCompileWorkspace } from '../ui/src/compileWorkspace.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { readTypedCondition, typedConditionBlock } from '../ui/src/generator/typedConditions.js';
import { readPersistentMutationBlock } from '../ui/src/generator/persistentMutations.js';
import { declaredCustomEffectFromBlock } from '../ui/src/generator/customEffects.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { buildRuntimeCondition } from '../ui/src/parser/runtime-values.js';
import { DialogNode, ScriptDefinition, LuaEmitter } from '../src/index.js';
import { compileDialogue, type DialogueIR } from '../src/core/DialogueIR.js';
import { dialogueFromGenerator } from '../src/core/DialogueAdapters.js';
import { emitLuaWithSourceMap } from '../ui/src/generator/emitter.js';
import { createDialogueConditionAuthoringHook } from '../src/core/DialogueConditionAuthoring.js';
import { JOURNALED_AUTHORING_MARKER } from '../src/core/DialogueJournaledAuthoring.js';
import { PURCHASE_INTENT_BINDING } from '../src/db/StockPurchase.js';

function workspaceFor(action: object, declarations: object[]) {
  registerAllBlocks(Blockly);
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [...declarations, {
    type: 'npc_greeting', fields: { TEXT: 'Root', MS: 0, PROJECT_ID: 'qualification', MODULE_ID: 'ui' },
    inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Run' },
      inputs: { ACTIONS: { block: action } } } } },
  }] } }, workspace);
  return workspace;
}

function importedAction(state: ReturnType<typeof parseLuaToBlocklyState>) {
  return state.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
}

function withoutJournaledMarker(source: string): string {
  const changed = source.split('\n').filter(line => !line.trimStart().startsWith(JOURNALED_AUTHORING_MARKER)).join('\n');
  assert.notEqual(changed, source, 'fixture must remove an actual owned authoring marker');
  return changed;
}

function replaceInvocationBinding(source: string, replacement: string): string {
  const invocation = source.split('\n').find(line => line.includes('luajava.newInstance(')
    && line.includes('HookLua') && line.includes(PURCHASE_INTENT_BINDING));
  assert.ok(invocation, 'fixture must target an attached hook invocation, not a helper implementation');
  return source.replace(invocation, invocation.replace(PURCHASE_INTENT_BINDING, replacement));
}

function tableDeclaration() {
  return { type: 'npc_sqlite_table', fields: { TABLE: 'samples', COLS: 'player VARCHAR(255) PRIMARY KEY, value DOUBLE' } };
}

const runtimeRef = { block: { type: 'npc_var_ref', fields: { NAME: 'readValue' } } };
function runtimeRead(next: object) {
  return { type: 'npc_sqlite_get', fields: { TABLE: 'samples', COL: 'value', VAR: 'readValue', DEFAULT: '0' },
    next: { block: next } };
}

describe('UI and parser admission qualification', () => {
  it('rejects corrupt display/custom modes at the public data-only adapter boundary with source ownership', () => {
    const generator = createGenerator();
    const fields = { READ_MODE: 'corrupt' };
    assert.throws(() => generator.processActionBlock({ type: 'npc_say_value', id: 'corrupt-display',
      getFieldValue: (name: string) => fields[name as keyof typeof fields],
      getInputTargetBlock: () => null, getNextBlock: () => null }, null), error => {
      assert(error instanceof Error);
      assert.match(error.message, /INVALID_DISPLAY_READ_MODE/);
      assert.equal(Reflect.get(error, 'blockId'), 'corrupt-display');
      assert.equal(Reflect.get(error, 'property'), 'display.read');
      return true;
    });
    assert.equal(generator.state.nodes.length, 0);
    assert.equal(generator.state.hooks.size, 0);
    assert.throws(() => declaredCustomEffectFromBlock({ getFieldValue: () => 'corrupt' }, 'custom', 'return 0'),
      /INVALID_CUSTOM_SOURCE_MODE/);
    generator.state.rootVar = generator.makeNode('After refusal', 0);
    assert.match(generator.emitLua('after refusal'), /After refusal/);
  });

  it('preserves disabled preset reads as legacy drafts without requesting active storage', () => {
    const workspace = workspaceFor({ type: 'npc_get_rep', fields: { NPC_ID: 'guide', TEXT: 'Score %s' }, enabled: false }, []);
    try {
      const result = compileWorkspace(workspace, 'disabled observation');
      const read = result.state.nodes.find(node => node.liveDisplay !== undefined);
      assert.ok(read);
      assert.equal(read.disabled, true);
      const definition = result.state.hooks.get(read.hook);
      assert.equal(definition.disabled, true);
      assert.equal(read.display, undefined);
      assert.equal(result.state.usesReputation, false);
      assert.doesNotMatch(result.lua, /CREATE CACHED TABLE[^\n]*npc_reputation/);
      assert.ok(result.sourceMap.some(span => span.blockId === workspace.getBlocksByType('npc_get_rep', false)[0].id && span.disabled));
    } finally { workspace.dispose(); }
  });

  it('refuses opaque legacy conditional roots and preserves legacy notifications through import and recompilation', () => {
    registerAllBlocks(Blockly);
    const greeting = new Blockly.Workspace();
    const notifications = workspaceFor({ type: 'npc_send_message', data: JSON.stringify({ communicationProfile: 'legacy-v1' }),
      fields: { TEXT: 'Notice 100% {entity}', TYPE: 'warn' }, next: { block: { type: 'npc_say', fields: { TEXT: 'Next', MS: 0 } } } }, []);
    const restored = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_cond_greeting',
        data: JSON.stringify({ conditionProfile: 'legacy-v1' }), fields: { TEXT_THEN: 'Allowed', TEXT_ELSE: 'Refused' },
        inputs: { COND: { block: { type: 'npc_cond_custom', fields: { EXPR: 'true' } } } } }] } }, greeting);
      const conditional = compileWorkspace(greeting, 'legacy greeting');
      assert.equal(conditional.state.nodes.find(node => node.hook).condition, undefined);
      assert.throws(() => parseLuaToBlocklyState(conditional.lua), /UNSUPPORTED_ROOT_HOOK.*keep the original Lua/);
      assert.equal(greeting.getBlocksByType('npc_cond_greeting', false)[0].getFieldValue('TEXT_THEN'), 'Allowed');

      const generated = compileWorkspace(notifications, 'legacy notification');
      const notification = generated.state.nodes.find(node => node.hook);
      assert.equal(notification.action, undefined);
      assert.match(generated.lua, /message\.receiverPlayerId = ps:getId\(\)/);
      assert.match(generated.lua, /ps:sendServerMessage\(message\)/);
      const parsed = parseLuaToBlocklyState(generated.lua), action = importedAction(parsed);
      assert.equal(action.type, 'npc_send_message');
      assert.equal(action.fields.TEXT, 'Notice 100% {entity}');
      assert.equal(action.fields.TYPE, 'warn');
      assert.deepEqual(parsed.npcImport.issues, [], 'legacy receiver assignment must remain executable-source faithful');
      assert.equal(action.next.block.fields.TEXT, 'Next');
      Blockly.serialization.workspaces.load(parsed, restored);
      const recompiled = compileWorkspace(restored, 'restored notification');
      // The closed HUD body is identical to its legacy variant: importing it
      // into the shared action is safe without retaining an opaque selector.
      assert.deepEqual(recompiled.state.nodes.find(node => node.action).action,
        { kind: 'hud-message', text: 'Notice 100% {entity}', messageType: 'warn' });
      assert.match(recompiled.lua, /message\.receiverPlayerId = ps:getId\(\)/);
      assert.deepEqual(parseLuaToBlocklyState(recompiled.lua).npcImport.issues, []);
    } finally { restored.dispose(); greeting.dispose(); notifications.dispose(); }
  });

  it('keeps provenance optional for structural adapters and refuses reuse of effectful terminals', () => {
    const generator = createGenerator();
    const child = { type: 'npc_choice', getFieldValue: () => 'Standalone choice', getInputTargetBlock: () => null,
      getNextBlock: () => null };
    const parent = { getFieldValue: () => 'Menu', getInputTargetBlock: () => child };
    const menu = generator.processActions(parent, 'ACTIONS', null);
    const node = generator.getNode(menu);
    assert.equal(node.choices[0].label, 'Standalone choice');
    assert.equal(Object.hasOwn(node.choices[0], 'blockId'), false);
    const owned = createGenerator(), ownedChild = { ...child, id: 'choice-owner' };
    const ownedMenu = owned.processActions({ ...parent, getInputTargetBlock: () => ownedChild }, 'ACTIONS', null);
    assert.equal(owned.getNode(ownedMenu).choices[0].blockId, 'choice-owner');
    const terminal = generator.makeNode('Terminal', 0), target = generator.getNode(terminal);
    target.hook = 'effect';
    assert.throws(() => generator.processActions.reuseTerminalTarget(terminal, child), /INVALID_SHARED_TERMINAL/);
    target.hook = null; target.choices.push({ label: 'Next', targetVarName: menu });
    assert.throws(() => generator.processActions.reuseTerminalTarget(terminal, child), /INVALID_SHARED_TERMINAL/);
    target.choices.length = 0; target.reactions.push({ code: 0, target: menu });
    assert.throws(() => generator.processActions.reuseTerminalTarget(terminal, child), /INVALID_SHARED_TERMINAL/);
    assert.equal(target.blockIdAliases, undefined);
    assert.equal(generator.state.blockNodes.has(child), false);
  });

  it('preserves producer exceptions and restores authoring context without disguising them as graph diagnostics', () => {
    const generator = createGenerator(), sentinel = 'third-party comment accessor failed';
    // Structural adapters can be supplied by plugins. Their JavaScript faults
    // must remain distinct from modeled Lua/native failures and cannot leak owners.
    assert.throws(() => generator.processActionBlock({ type: 'npc_say', id: 'failed-owner',
      getCommentText: () => { throw sentinel; } }, null), error => {
      assert.equal(error, sentinel); return true;
    });
    generator.state.rootVar = generator.makeNode('Recovered', 0);
    const root = generator.getNode(generator.state.rootVar);
    assert.equal(root.blockId, undefined);
    assert.match(generator.emitLua('recovered'), /Recovered/);
    root.blockId = 'real-owner';
    const failure = Object.assign(new Error('upstream value accessor failed'), { nodeId: root.varName });
    Object.defineProperty(root, 'text', { configurable: true, get: () => { throw failure; } });
    assert.throws(() => generator.emitLuaWithSourceMap('failed producer'), error => {
      assert.equal(error, failure); assert.equal(Reflect.get(error, 'blockId'), 'real-owner');
      assert.equal(Reflect.get(error, 'property'), undefined); return true;
    });
    Object.defineProperty(root, 'text', { configurable: true, writable: true, value: 'Recovered again' });
    assert.match(generator.emitLua('recovered producer'), /Recovered again/);
  });

  it('attributes a missing connected variable to its actual reference, not an earlier empty draft', () => {
    const workspace = workspaceFor({ type: 'npc_spawn_crew', fields: { PRICE: 3 },
      inputs: { PRICE_VAR: { block: { type: 'npc_var_ref', fields: { NAME: '' } } },
        SUCCESS: { block: { type: 'npc_spawn_crew', fields: { PRICE: 5 },
          inputs: { PRICE_VAR: { block: { type: 'npc_var_ref', fields: { NAME: 'missingPrice' } } } } } } } }, []);
    try {
      const references = workspace.getBlocksByType('npc_var_ref', false);
      const empty = references.find(block => block.getFieldValue('NAME') === '');
      const missing = references.find(block => block.getFieldValue('NAME') === 'missingPrice');
      assert.ok(empty && missing);
      const result = validateAndCompileWorkspace(workspace, 'missing variable');
      assert.equal(result.lua, null);
      assert.ok(result.diagnostics.some(d => d.blockId === missing.id && d.property === 'variable.name'));
      assert.equal(result.diagnostics.some(d => d.blockId === empty.id), false);
      assert.equal(empty.getFieldValue('NAME'), '');
      assert.equal(missing.getFieldValue('NAME'), 'missingPrice');
    } finally { workspace.dispose(); }
  });

  it('blocks hook/module name collisions for unused and referenced scalars, with declaration ownership', () => {
    const generator = createGenerator();
    generator.state.luaVars.push({ name: 'conflictingHook', mode: 'number', value: '3' });
    generator.registerHook('conflictingHook', ['return 0']);
    generator.state.nodes.push({ varName: 'root', text: 'Root', ms: 0, hook: null, hookArguments: [], choices: [], reactions: [],
      condition: { kind: 'credits', operator: '>=', amount: { kind: 'variable', scope: 'module', name: 'conflictingHook' } } });
    generator.state.rootVar = 'root';
    for (const referenced of [true, false]) {
      if (!referenced) delete generator.state.nodes[0].condition;
      for (const context of [{}, { declarationOrigins: new Map([['variables.0', 'declaration-owner']]) }]) {
        assert.throws(() => generator.emitLuaWithSourceMap('collision', undefined, context), error => {
          assert(error instanceof Error); assert.match(error.message, /CONFLICTING_MODULE_NAME/);
          assert.equal(Reflect.get(error, 'property'), 'variables.0.name');
          assert.equal(Reflect.get(error, 'blockId'), 'declarationOrigins' in context ? 'declaration-owner' : undefined);
          assert.equal(Reflect.get(error, 'nodeId'), null);
          return true;
        });
      }
    }
  });

  it('validates every unused literal declaration with API/IR parity and exact declaring-block provenance', () => {
    for (const name of ['math', 'luajava', 'type', 'error', '_G', 'bad-name', 'return']) {
      for (const mode of ['number', 'text', 'raw']) {
        const declarations = [{ name: 'validUnused', scope: 'module' as const, value: 1 },
          { name, scope: 'module' as const, value: mode === 'text' ? '0' : 0 }];
        const code = ['bad-name', 'return'].includes(name) ? 'INVALID_RUNTIME_IDENTIFIER' : 'RESERVED_MODULE_VARIABLE';
        const workspace = workspaceFor({ type: 'npc_say', fields: { TEXT: 'Hello', MS: 0 } }, declarations.map((variable, index) =>
          ({ type: 'npc_lua_var', fields: { NAME: variable.name, MODE: index === 0 ? 'number' : mode, VALUE: index === 0 ? '1' : '0' } })));
        try {
          const declaration = workspace.getBlocksByType('npc_lua_var', false)[1];
          const result = validateAndCompileWorkspace(workspace, 'unused declarations');
          assert.equal(result.lua, null); assert.equal(result.state, null);
          assert.deepEqual(result.sourceMap, []); assert.deepEqual(result.declarationSourceMap, []);
          assert.deepEqual(result.diagnostics, [{ severity: 'error', code, nodeId: null,
            property: 'variables.1.name', blockId: declaration.id }]);
          const ir: DialogueIR = { version: 1, name: 'unused declarations', root: 'root', variables: declarations,
            nodes: [{ id: 'root', kind: 'text', text: 'Hello', duration: 0, choices: [] }] };
          assert.deepEqual(compileDialogue(ir).diagnostics, result.diagnostics.map(({ blockId, ...diagnostic }) => diagnostic));
          assert.throws(() => new ScriptDefinition({ name: 'unused declarations', variables: declarations }), error => {
            assert(error instanceof Error);
            assert.deepEqual(Reflect.get(error.cause as object, 'diagnostics'), [{ code, property: '1.name' }]);
            return true;
          });
        } finally { workspace.dispose(); }
      }
    }
    const workspace = workspaceFor({ type: 'npc_say', fields: { TEXT: 'Hello', MS: 0 } }, [
      { type: 'npc_lua_var', fields: { NAME: 'duplicate', MODE: 'number', VALUE: '1' } },
      { type: 'npc_lua_var', fields: { NAME: 'duplicate', MODE: 'text', VALUE: 'different' } },
    ]);
    try {
      const result = validateAndCompileWorkspace(workspace, 'duplicate declarations');
      assert.equal(result.lua, null);
      assert.deepEqual(result.diagnostics, [{ severity: 'error', code: 'DUPLICATE_MODULE_VARIABLE', nodeId: null,
        property: 'variables.1.name', blockId: workspace.getBlocksByType('npc_lua_var', false)[1].id }]);
    } finally { workspace.dispose(); }
  });

  it('refuses invalid unused numeric literals instead of silently replacing them with zero', () => {
    for (const value of ['bad', 'NaN', '1e999', 'true', 'nil']) {
      const workspace = workspaceFor({ type: 'npc_say', fields: { TEXT: 'Hello', MS: 0 } }, [
        { type: 'npc_lua_var', fields: { NAME: 'unused', MODE: 'number', VALUE: value } },
      ]);
      try {
        const result = validateAndCompileWorkspace(workspace, 'invalid unused value');
        assert.equal(result.lua, null); assert.equal(result.state, null);
        assert.deepEqual(result.diagnostics, [{ severity: 'error', code: 'INVALID_MODULE_VARIABLE', nodeId: null,
          property: 'variables.0.value', blockId: workspace.getBlocksByType('npc_lua_var', false)[0].id }]);
      } finally { workspace.dispose(); }
    }
    const generator = createGenerator();
    generator.state.rootVar = generator.makeNode('Hello', 0);
    generator.state.luaVars = Array.from({ length: 257 }, (_, index) => ({ name: 'unused' + index, mode: 'number', value: '0' }));
    assert.throws(() => generator.emitLua('too many unused declarations'), /MODULE_VARIABLE_LIMIT/);
    generator.state.luaVars = [{ name: 'unused', mode: 'number', value: 7 }];
    assert.throws(() => generator.emitLua('nontext visual value'), /INVALID_MODULE_VARIABLE/);
    generator.state.luaVars = [{ name: 'unused', mode: 'raw', value: 7 }];
    assert.throws(() => generator.emitLua('nontext raw value'), /INVALID_MODULE_VARIABLE/);
  });

  it('keeps explicit raw expressions on the legacy boundary but validates their names and refuses typed consumption', () => {
    const workspace = workspaceFor({ type: 'npc_say', fields: { TEXT: 'Hello', MS: 0 } }, [
      { type: 'npc_lua_var', fields: { NAME: 'opaqueUnused', MODE: 'raw', VALUE: 'someGlobal.value' } },
    ]);
    try {
      const result = validateAndCompileWorkspace(workspace, 'legacy raw');
      assert.deepEqual(result.diagnostics, []); assert.match(result.lua!, /opaqueUnused = someGlobal\.value;/);
      assert.equal(dialogueFromGenerator(result.state, 'legacy raw').ir, null, 'raw source is not silently admitted to the typed IR');
      const declaration = workspace.getBlocksByType('npc_lua_var', false)[0];
      declaration.setFieldValue('math', 'NAME');
      const reserved = validateAndCompileWorkspace(workspace, 'legacy raw reserved');
      assert.equal(reserved.lua, null);
      assert.deepEqual(reserved.diagnostics, [{ severity: 'error', code: 'RESERVED_MODULE_VARIABLE', nodeId: null,
        property: 'variables.0.name', blockId: declaration.id }]);
      declaration.setEnabled(false);
      assert.deepEqual(validateAndCompileWorkspace(workspace, 'disabled raw draft').diagnostics, []);
    } finally { workspace.dispose(); }
    const consumed = workspaceFor({ type: 'npc_spawn_crew', fields: { PRICE: 3 },
      inputs: { PRICE_VAR: { block: { type: 'npc_var_ref', fields: { NAME: 'opaquePrice' } } } } }, [
      { type: 'npc_lua_var', fields: { NAME: 'opaquePrice', MODE: 'raw', VALUE: 'someGlobal.price' } },
    ]);
    try {
      const result = validateAndCompileWorkspace(consumed, 'typed raw consumption');
      assert.equal(result.lua, null);
      assert.deepEqual(result.diagnostics, [{ severity: 'error', code: 'INVALID_MODULE_VARIABLE', nodeId: null,
        property: 'variables.0.value', blockId: consumed.getBlocksByType('npc_lua_var', false)[0].id }]);
      const declaration = consumed.getBlocksByType('npc_lua_var', false)[0];
      declaration.setFieldValue('7', 'VALUE');
      const valid = compileWorkspace(consumed, 'owned binding');
      const boundNode = valid.state.nodes.find(node => node.bindings);
      assert.ok(boundNode);
      const definition = valid.state.hooks.get(boundNode.hook);
      definition.bindings = boundNode.bindings; definition.action = boundNode.action;
      delete boundNode.bindings;
      delete boundNode.action;
      assert.doesNotThrow(() => emitLuaWithSourceMap(valid.state, 'valid inherited binding'));
      valid.state.luaVars[0].value = 'someGlobal.price';
      assert.throws(() => emitLuaWithSourceMap(valid.state, 'inherited typed raw consumption'), /INVALID_SQL_READ_DEFAULT/);
    } finally { consumed.dispose(); }
  });

  it('decodes decimal observations exactly and refuses unavailable/unsupported variable sockets', () => {
    const state = createGenerator().state;
    for (const value of ['1.5', 1.5]) {
      const fields = { VALUE_TYPE: 'health', OP: '<', VALUE: value };
      assert.deepEqual(readTypedCondition({ type: 'npc_cond_player_value', getFieldValue: (name: string) => fields[name as keyof typeof fields],
        getInputTargetBlock: () => null }, state), { kind: 'observed', read: { kind: 'player-value', property: 'health' }, operator: '<', value: 1.5 });
    }
    assert.throws(() => readTypedCondition({ type: 'npc_cond_player_value', getFieldValue: (name: string) =>
      ({ VALUE_TYPE: 'health', OP: '<', VALUE: 'not a number' })[name], getInputTargetBlock: () => null }, state), /INVALID_TYPED_CONDITION/);
    const emptyReference = { type: 'npc_var_ref', getFieldValue: () => null };
    assert.throws(() => readTypedCondition({ type: 'npc_check_credits', getFieldValue: () => '3',
      getInputTargetBlock: () => emptyReference }, state), /INVALID_TYPED_CONDITION/);
    assert.throws(() => readPersistentMutationBlock({ type: 'npc_memory_increment',
      getFieldValue: (name: string) => ({ KEY: 'counter', AMOUNT: 3 })[name], getInputTargetBlock: () => emptyReference }, state),
      /INVALID_PERSISTENT_MUTATION/);
    const foreignExpression = { type: 'npc_cond_custom', getFieldValue: () => 'external()' };
    assert.equal(readTypedCondition({ type: 'npc_cond_memory_number', getFieldValue: () => 'ignored',
      getInputTargetBlock: (name: string) => name === 'VALUE_VAR' ? foreignExpression : null }, state), null);
    assert.throws(() => typedConditionBlock({ kind: 'persistent', read: { kind: 'reputation', npcId: 'guide' }, operator: '>=',
      value: { kind: 'variable', scope: 'module', name: 'minimum' } }), /UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE/);
  });

  it('keeps oversize/incomplete custom forms editable and prevents a mode change from detaching a connected outcome', () => {
    const workspace = workspaceFor({ type: 'npc_custom_hook', fields: { NAME: 'custom', BODY: 'return 17' },
      inputs: { SUCCESS: { block: { type: 'npc_say', fields: { TEXT: 'Keep this branch', MS: 0 } } } } }, []);
    try {
      const block = workspace.getBlocksByType('npc_custom_hook', false)[0];
      const connected = block.getInputTargetBlock('SUCCESS');
      const contract = { effects: [], capabilities: ['custom.probe'], completion: 'return-only', retry: 'never',
        results: [{ code: 17, meaning: 'probe', classification: 'success' }] };
      block.setFieldValue(JSON.stringify(contract), 'EFFECT_CONTRACT');
      const warnings: (string | null)[] = [];
      block.setWarningText = (warning: string | null) => { warnings.push(warning); };
      block.setFieldValue('declared', 'SOURCE_MODE');
      assert.equal(block.getFieldValue('SOURCE_MODE'), 'legacy');
      assert.equal(block.getInputTargetBlock('SUCCESS'), connected);
      assert.match(String(warnings[0]), /CONNECTED_CUSTOM_RESULTS/);
      connected!.previousConnection!.disconnect();
      block.setFieldValue('declared', 'SOURCE_MODE');
      assert.equal(block.getFieldValue('SOURCE_MODE'), 'declared');
      block.setFieldValue(' '.repeat(2 * 1024 * 1024 + 1), 'EFFECT_CONTRACT');
      assert.equal(String(block.getFieldValue('EFFECT_CONTRACT')).length, 2 * 1024 * 1024 + 1);
      let refused = validateAndCompileWorkspace(workspace, 'oversize');
      assert.equal(refused.lua, null);
      assert.ok(refused.diagnostics.some(d => d.blockId === block.id && d.property === 'customEffect.contract'));
      const oversizedResults = { ...contract, results: Array.from({ length: 65 }, (_, code) => ({ code, meaning: 'outcome', classification: 'success' })) };
      block.setFieldValue(JSON.stringify(oversizedResults), 'EFFECT_CONTRACT');
      refused = validateAndCompileWorkspace(workspace, 'too many results');
      assert.equal(refused.lua, null);
      assert.ok(refused.diagnostics.some(d => d.blockId === block.id));
      assert.equal(connected!.getParent(), null);
    } finally { workspace.dispose(); }
  });

  it('reconstructs every dynamic native observation without changing its getter or comparison', () => {
    const methods = { getCredits: 'credits', getHealth: 'health', getMaxHealth: 'maxHealth', getFactionId: 'factionId', getCurrentSectorId: 'sectorId' };
    for (const [method, type] of Object.entries(methods)) {
      const block = buildRuntimeCondition(`dialogObject:getEntity():${method}() >= __npc_value(__npc_values, "readValue")`);
      assert.equal(block.type, 'npc_cond_player_value');
      assert.deepEqual(block.fields, { VALUE_TYPE: type, OP: '>=', VALUE: 0 });
      assert.deepEqual(block.inputs.VALUE_VAR, runtimeRef);
    }
  });

  it('retains legacy contextual branch references, routes and faithful executable source', () => {
    const branches = [
      { type: 'npc_check_credits', data: JSON.stringify({ conditionProfile: 'legacy-v1' }), fields: { AMOUNT: 0 }, inputs: { AMOUNT_VAR: runtimeRef } },
      { type: 'npc_if_condition', data: JSON.stringify({ conditionProfile: 'legacy-v1' }), inputs: { COND: { block: {
        type: 'npc_cond_player_value', fields: { VALUE_TYPE: 'health', OP: '>=', VALUE: 0 }, inputs: { VALUE_VAR: runtimeRef },
      } } } },
    ];
    for (const branch of branches) {
      const workspace = workspaceFor(runtimeRead(branch), [tableDeclaration()]), restored = new Blockly.Workspace();
      try {
        const original = compileWorkspace(workspace, 'dynamic legacy');
        const parsed = parseLuaToBlocklyState(original.lua), action = importedAction(parsed).next.block;
        assert.equal(action.type, branch.type);
        assert.equal(JSON.parse(action.data).conditionProfile, 'legacy-v1');
        const reference = branch.type === 'npc_check_credits' ? action.inputs.AMOUNT_VAR : action.inputs.COND.block.inputs.VALUE_VAR;
        assert.deepEqual(reference, runtimeRef);
        assert.ok(action.inputs.THEN && action.inputs.ELSE);
        assert.deepEqual(parsed.npcImport.issues, []);
        Blockly.serialization.workspaces.load(parsed, restored);
        assert.deepEqual(parseLuaToBlocklyState(compileWorkspace(restored, 'dynamic restored').lua).npcImport.issues, []);
      } finally { restored.dispose(); workspace.dispose(); }
    }
  });

  it('preserves raw legacy SQL setter references without replacing them by a numeric or textual literal', () => {
    const workspace = workspaceFor(runtimeRead({ type: 'npc_sqlite_set', data: JSON.stringify({ persistenceProfile: 'legacy-v1' }),
      fields: { TABLE: 'samples', COL: 'value', VALUE: 'false' }, inputs: { VALUE_VAR: runtimeRef } }), [tableDeclaration()]);
    const restored = new Blockly.Workspace();
    try {
      const generated = compileWorkspace(workspace, 'legacy setter'), parsed = parseLuaToBlocklyState(generated.lua);
      const setter = importedAction(parsed).next.block;
      assert.equal(setter.type, 'npc_sqlite_set'); assert.equal(setter.fields.VALUE, '');
      assert.deepEqual(setter.inputs.VALUE_VAR, runtimeRef);
      assert.deepEqual(parsed.npcImport.issues, []);
      Blockly.serialization.workspaces.load(parsed, restored);
      assert.deepEqual(parseLuaToBlocklyState(compileWorkspace(restored, 'legacy setter').lua).npcImport.issues, []);
    } finally { restored.dispose(); workspace.dispose(); }
  });

  it('round-trips explicit null and quoted multiline runtime-read defaults without inventing fallback values', () => {
    for (const fallback of ['nil', JSON.stringify('Quoted "value"\n100%')]) {
      const workspace = workspaceFor({ type: 'npc_sqlite_get', fields: { TABLE: 'samples', COL: 'value', VAR: 'readValue', DEFAULT: fallback } },
        [tableDeclaration()]), restored = new Blockly.Workspace();
      try {
        const generated = compileWorkspace(workspace, 'defaults'), parsed = parseLuaToBlocklyState(generated.lua);
        assert.equal(importedAction(parsed).fields.DEFAULT, fallback);
        assert.deepEqual(parsed.npcImport.issues, []);
        Blockly.serialization.workspaces.load(parsed, restored);
        const second = compileWorkspace(restored, 'defaults');
        assert.deepEqual(second.state.nodes.find(node => node.runtimeRead).runtimeRead,
          generated.state.nodes.find(node => node.runtimeRead).runtimeRead);
        assert.deepEqual(parseLuaToBlocklyState(second.lua).npcImport.issues, []);
      } finally { restored.dispose(); workspace.dispose(); }
    }
  });

  it('refuses incomplete conditional-root routing and preserves a greeting-profile predicate on a non-root action', () => {
    const hook = createDialogueConditionAuthoringHook({ kind: 'constant', value: true }, 'greeting', 'conditional');
    const script = new ScriptDefinition({ name: 'conditional' });
    // An unguarded historical import can attach a declared predicate but omit
    // all its reactions. It must fail admission, never invent empty branches.
    const incomplete = `function conditional(dialogObject)\n${hook.body.join('\n')}\nend
function create(dialogObject, bindings)
  local dSys = luajava.newInstance("org.schema.game.common.data.player.dialog.DialogSystem", dialogObject)
  local factory = dSys:getFactory(bindings)
  local hook = luajava.newInstance("org.schema.game.common.data.player.dialog.DialogTextEntryHookLua", "conditional", {})
  local root = luajava.newInstance("org.schema.game.common.data.player.dialog.TextEntry", "Checking", 0)
  factory:setRootEntry(root)
  root:setHook(hook)
  return dSys
end`;
    assert.throws(() => parseLuaToBlocklyState(incomplete), /INCOMPLETE_CONDITION_RESULTS/);
    const action = new DialogNode('action', 'Checking', 0).setHook(hook);
    action.addReaction(0, new DialogNode('yes', 'Accepted', 0)).addReaction(-1, new DialogNode('no', 'Refused', 0));
    script.root = new DialogNode('root', 'Root', 0).addChoice('Run', action);
    const parsed = parseLuaToBlocklyState(LuaEmitter.emit(script)), imported = importedAction(parsed);
    assert.equal(imported.type, 'npc_if_condition');
    assert.deepEqual(imported.inputs.COND.block, { type: 'npc_cond_custom', fields: { EXPR: 'true' } });
    assert.equal(imported.inputs.THEN.block.fields.TEXT, 'Accepted');
    assert.equal(imported.inputs.ELSE.block.fields.TEXT, 'Refused');
    assert.deepEqual(parsed.npcImport.issues, []);
  });

  it('imports historical stock-purchase wrappers and rejects author-selected intents and invalid cooldowns', () => {
    for (const cooldown of ['', 'sale']) {
      const workspace = workspaceFor({ type: 'npc_stock_sell', fields: { SHOP_ID: 'shop', ITEM_TYPE: 12, COUNT: 2, PRICE: 3,
        COOLDOWN_ID: cooldown, COOLDOWN_SEC: 1.001 } }, []), restored = new Blockly.Workspace();
      try {
        const original = compileWorkspace(workspace, 'purchase'), historical = withoutJournaledMarker(original.lua);
        const parsed = parseLuaToBlocklyState(historical), action = importedAction(parsed);
        assert.equal(action.type, 'npc_stock_sell');
        assert.equal(action.fields.SHOP_ID, 'shop'); assert.equal(action.fields.ITEM_TYPE, 12);
        assert.equal(action.fields.COUNT, 2); assert.equal(action.fields.PRICE, 3);
        assert.equal(action.fields.COOLDOWN_ID ?? '', cooldown);
        if (cooldown) assert.equal(action.fields.COOLDOWN_SEC, 1.001);
        assert.deepEqual(parsed.npcImport.issues, []);
        Blockly.serialization.workspaces.load(parsed, restored);
        assert.deepEqual(compileWorkspace(restored, 'purchase').state.nodes.find(node => node.action).action,
          original.state.nodes.find(node => node.action).action);
        const wrongIntent = replaceInvocationBinding(historical, '"author-selected-intent"');
        assert.notEqual(wrongIntent, historical);
        assert.throws(() => parseLuaToBlocklyState(wrongIntent), /UNSUPPORTED_PURCHASE_INTENT/);
        if (cooldown) {
          const invalidCooldown = historical.replace('"sale", 1001)', '"", 1001)');
          assert.notEqual(invalidCooldown, historical);
          assert.throws(() => parseLuaToBlocklyState(invalidCooldown), /INVALID_PURCHASE_COOLDOWN/);
          for (const milliseconds of [999, 2147483647001]) {
            const outOfRange = historical.replace('"sale", 1001)', `"sale", ${milliseconds})`);
            assert.notEqual(outOfRange, historical);
            assert.throws(() => parseLuaToBlocklyState(outOfRange), /INVALID_PURCHASE_COOLDOWN/);
          }
        }
      } finally { restored.dispose(); workspace.dispose(); }
    }
  });

  it('imports historical paid activation with confirmation and refuses malformed target/intent/confirmation shapes', () => {
    const workspace = workspaceFor({ type: 'npc_paid_activate', fields: { PRICE: 3, X: -1, Y: 2, Z: 3, STATE: 'false',
      PENDING_TEXT: 'Pending', CONFIRM_LABEL: 'Inspect again' } }, []), restored = new Blockly.Workspace();
    try {
      const original = compileWorkspace(workspace, 'paid'), historical = withoutJournaledMarker(original.lua);
      const parsed = parseLuaToBlocklyState(historical), action = importedAction(parsed);
      assert.equal(action.type, 'npc_paid_activate');
      assert.deepEqual(action.fields, { PRICE: 3, X: -1, Y: 2, Z: 3, STATE: 'false', PENDING_TEXT: 'Pending', CONFIRM_LABEL: 'Inspect again' });
      assert.deepEqual(parsed.npcImport.issues, []);
      Blockly.serialization.workspaces.load(parsed, restored);
      assert.deepEqual(compileWorkspace(restored, 'paid').state.nodes.find(node => node.action).action,
        original.state.nodes.find(node => node.action).action);
      const malformedCalls = [
        historical.replace('return _paidBlockActivation(dialogObject, (...)', 'return _paidBlockActivation(other, (...)'),
        historical.replace('return _paidBlockActivation(dialogObject, (...), 3, -1, 2, 3, false)',
          'return _paidBlockActivation(dialogObject, (...), 3, -1, 2, 3, invalid)'),
      ];
      for (const changed of malformedCalls) {
        assert.notEqual(changed, historical);
        assert.throws(() => parseLuaToBlocklyState(changed), /UNSUPPORTED_PAID_ACTIVATION/);
      }
      const wrongIntent = replaceInvocationBinding(historical, '"chosen"');
      assert.notEqual(wrongIntent, historical);
      assert.throws(() => parseLuaToBlocklyState(wrongIntent), /UNSUPPORTED_QUEST_INVOCATION/);
      const pending = original.state.nodes.find(node => node.text === 'Pending');
      const confirmation = historical.split('\n').find(line => line.trimStart().startsWith(pending.varName + ':add('));
      assert.ok(confirmation);
      assert.throws(() => parseLuaToBlocklyState(historical.replace(confirmation, '')), /UNSUPPORTED_PAID_ACTIVATION_CONFIRMATION/);
    } finally { restored.dispose(); workspace.dispose(); }
  });
});
