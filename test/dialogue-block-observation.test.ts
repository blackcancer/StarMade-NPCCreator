/** Independent closed-input, editor round-trip and runtime admission oracles for loaded block reads. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { compileDialogueValueRead, decodeDialogueValueRead, createDialogueDisplayHook,
  decodeDialogueDisplay, dialogueDisplayReferences, validateDialogueDisplayPersistence,
  type DialogueValueRead } from '../src/core/DialogueDisplays.js';
import { decodeDialogueCondition, compileDialogueCondition, type DialogueCondition } from '../src/core/DialogueConditions.js';
import { dialogueRuntimeRequirements } from '../src/core/DialogueRuntimeRequirements.js';
import { dialogueRegistryBindings, DIALOGUE_REGISTRY } from '../src/core/DialogueRegistry.js';
import { createState } from '../ui/src/generator/state.js';
import { createConditionCompiler } from '../ui/src/generator/conditions.js';
import { readTypedCondition, typedConditionBlock } from '../ui/src/generator/typedConditions.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';

const read = { kind: 'block-active', x: -7, y: 8, z: 9 } as const;
const predicate = { kind: 'observed', read, operator: '==', value: true } as const;
describe('typed loaded block observations', () => {
  it('admits only literal int32 coordinates with a closed inert shape', () => {
    assert.deepEqual(decodeDialogueValueRead(read), { read, diagnostics: [] });
    assert.deepEqual(decodeDialogueValueRead({ ...read, x: -2147483648, z: 2147483647 }).diagnostics, []);
    for (const axis of ['x', 'y', 'z']) for (const value of [undefined, null, '', '1', false, {}, 1.5, NaN, Infinity, -2147483649, 2147483648]) {
      const decoded = decodeDialogueValueRead({ ...read, [axis]: value });
      assert.equal(decoded.read, null); assert.deepEqual(decoded.diagnostics,
        [{ code: 'INVALID_BLOCK_OBSERVATION_COORDINATE', property: axis }]);
    }
    assert.equal(decodeDialogueValueRead({ ...read, execute: 'os.exit()' }).read, null);
    assert.throws(() => compileDialogueValueRead({ ...read, x: '1' } as unknown as DialogueValueRead), /INVALID_DIALOGUE_READ/);
  });
  it('shares read guards, boolean types and storage-free displays and predicates', () => {
    const compiled = compileDialogueValueRead(read);
    assert.equal(compiled.valueType, 'boolean'); assert.deepEqual(compiled.features, []);
    assert.deepEqual(compiled.capabilities, ['native.world.block-active.read']);
    for (const call of ['getCreature', 'getAffinity', 'getSegmentBuffer', 'getPointUnsave', 'isActive']) assert.ok(compiled.lua.includes(call));
    assert.ok(compiled.lua.includes('not info.canActivate')); assert.ok(compiled.lua.includes('type(value) ~= "boolean"'));
    assert.ok(!compiled.lua.includes('activateBlock(')); assert.ok(!compiled.lua.includes('_db'));
    const display = { read, transform: 'identity' as const, target: 'message', text: 'Active: %s', duration: 0 };
    assert.deepEqual(validateDialogueDisplayPersistence(display, undefined), []);
    assert.deepEqual(dialogueDisplayReferences(display), []);
    assert.ok(createDialogueDisplayHook(display).body.join('\n').includes(compiled.lua));
    assert.equal(decodeDialogueDisplay({ ...display, transform: 'floor' }).display, null);
    for (const operator of ['==', '~='] as const) for (const value of [true, false]) {
      const condition = { ...predicate, operator, value };
      assert.deepEqual(decodeDialogueCondition(condition), { condition, diagnostics: [] });
      assert.deepEqual(compileDialogueCondition(condition).capabilities, compiled.capabilities);
    }
    for (const operator of ['>', '<', '>=', '<=']) assert.equal(decodeDialogueCondition({ ...predicate, operator }).condition, null);
    for (const value of [0, '', null]) assert.equal(decodeDialogueCondition({ ...predicate, value }).condition, null);
    const bound = { ...predicate, value: { kind: 'variable', scope: 'conversation', name: 'desired' } } as const;
    assert.deepEqual(decodeDialogueCondition(bound).condition, bound);
    assert.ok(compileDialogueCondition(bound).lua?.includes('INVALID_CONDITION_REFERENCE'));
  });
  it('declares the catalog and block observation service without requiring storage or native save', () => {
    const result = dialogueRuntimeRequirements({ version: 1, name: 'block_probe', root: 'check', nodes: [
      { id: 'check', kind: 'text', text: 'Check', duration: 0, choices: [], condition: predicate,
        reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] },
      ...['yes', 'no'].map(id => ({ id, kind: 'text' as const, text: id, duration: 0, choices: [] })),
    ] });
    assert.deepEqual(result.diagnostics, []); assert.deepEqual(result.requirements!.declaredCapabilities, ['native.world.block-active.read']);
    assert.deepEqual(result.requirements!.services.map(s => s.id), ['element-catalog', 'native-block-observation', 'native-dialogue']);
    assert.equal(result.requirements!.persistence, null);
    assert.equal(DIALOGUE_REGISTRY.worldReads['block-active'].valueType, 'boolean');
    for (const block of ['npc_say_value', 'npc_cond_block_active']) assert.ok(dialogueRegistryBindings()
      .some(binding => binding.block === block && binding.family === 'world-read' && binding.kind === 'block-active'));
  });
  it('round trips the real Blockly expression through canonical Lua, and guards opaque parents too', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace(), restored = new Blockly.Workspace();
    try {
      for (const operator of ['==', '~='] as const) for (const value of [true, false]) {
        const condition = { ...predicate, operator, value };
        Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Root' },
          inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Check door' }, inputs: { ACTIONS: { block: {
            type: 'npc_if_condition', inputs: { COND: { block: typedConditionBlock(condition) },
              THEN: { block: { type: 'npc_say', fields: { TEXT: 'Matches', MS: 0 } } },
              ELSE: { block: { type: 'npc_say', fields: { TEXT: 'Different', MS: 0 } } } },
          } } } } } } }] } }, workspace);
        const block = workspace.getBlocksByType('npc_cond_block_active', false)[0];
        assert.deepEqual(readTypedCondition(block, createState()), condition);
        assert.equal(createConditionCompiler(createState())(block), compileDialogueCondition(condition).lua);
        const compiled = compileWorkspace(workspace, 'block_probe');
        assert.ok(compiled.lua.includes('BLOCK_OBSERVATION_TARGET_UNAVAILABLE'));
        const imported = parseLuaToBlocklyState(compiled.lua); assert.deepEqual(imported.npcImport.issues, []);
        Blockly.serialization.workspaces.load(imported, restored);
        assert.deepEqual(readTypedCondition(restored.getBlocksByType('npc_cond_block_active', false)[0], createState()), condition);
        assert.equal(compileWorkspace(restored, 'block_probe').lua, compiled.lua);
      }
      assert.throws(() => typedConditionBlock({ ...predicate, value: { kind: 'variable', name: 'desired', scope: 'module' } }), /UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE/);
      const bad = { type: 'npc_cond_block_active', getFieldValue: (name: string) => name === 'EXPECT' ? 'invalid' : name === 'OP' ? '==' : 0,
        getInputTargetBlock: () => null };
      assert.throws(() => readTypedCondition(bad, createState()), /INVALID_TYPED_CONDITION/);
    } finally { workspace.dispose(); restored.dispose(); }
  });
});
