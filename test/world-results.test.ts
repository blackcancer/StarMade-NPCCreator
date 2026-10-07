/** @fileoverview Source-backed world result routing; game effects remain separate. */
import assert from 'node:assert/strict';
import { DialogBuilder } from '../src/core/DialogBuilder.js';
import { Hooks } from '../src/core/Hook.js';
import { LuaEmitter } from '../src/emitter/LuaEmitter.js';



import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { registerWorldBlocks } from '../ui/src/blocks/world.js';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../ui/src/compileWorkspace.js';
import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


function block(type: string, fields: Record<string, unknown> = {}, next: unknown = null) {
  return { type, getFieldValue: (key: string) => fields[key], getInputTargetBlock: () => null, getNextBlock: () => next };
}

describe('World action native result routing', () => {
  it('preserves legacy tutorials as editable drafts and blocks only active export', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      const root = workspace.newBlock('npc_greeting');
      const choice = workspace.newBlock('npc_choice');
      const tutorial = workspace.newBlock('npc_call_tutorial');
      tutorial.setFieldValue('legacy_intro', 'NAME');
      root.getInput('CHOICES')!.connection!.connect(choice.previousConnection!);
      choice.getInput('ACTIONS')!.connection!.connect(tutorial.previousConnection!);
      const before = Blockly.serialization.workspaces.save(workspace);
      assert.throws(() => generateWorkspaceLua(workspace, 'legacy'), /UNSUPPORTED_NATIVE_TUTORIAL/);
      assert.deepEqual(Blockly.serialization.workspaces.save(workspace), before);
      tutorial.setEnabled(false);
      const disabledLua = generateWorkspaceLua(workspace, 'legacy');
      assert.match(disabledLua, /legacy_intro/);
      const restored = parseLuaToBlocklyState(disabledLua);
      workspace.clear(); Blockly.serialization.workspaces.load(restored, workspace);
      const imported = workspace.getBlocksByType('npc_call_tutorial', false)[0];
      assert.equal(imported.getFieldValue('NAME'), 'legacy_intro');
      assert.equal(imported.isEnabled(), false);
      imported.setEnabled(true);
      const parent = workspace.getBlocksByType('npc_choice', false)[0];
      parent.setEnabled(false);
      assert.doesNotThrow(() => generateWorkspaceLua(workspace, 'disabled-subtree'));
      parent.setEnabled(true);
      assert.throws(() => generateWorkspaceLua(workspace, 'legacy'), /UNSUPPORTED_NATIVE_TUTORIAL/);
    } finally { workspace.dispose(); }
  });
  it('registers the real world blocks with explicit movement and dangerous-prefix warnings', () => {
    class Field { constructor(public value: unknown) {} }
    const Blockly = { Blocks: {} as Record<string, { init: Function }>, FieldNumber: Field, FieldDropdown: Field, FieldTextInput: Field };
    registerWorldBlocks(Blockly);
    const expected = { npc_paid_activate: ['SUCCESS', 'ALREADY_ACTIVE', 'REFUSED', 'NO_CREDITS'], npc_activate_block: ['X_VAR', 'Y_VAR', 'Z_VAR'], npc_move_to: ['X_VAR', 'Y_VAR', 'Z_VAR'], npc_destroy_ship: ['SUCCESS', 'FAIL'], npc_give_gravity: [], npc_call_tutorial: [] };
    assert.deepEqual(Object.keys(Blockly.Blocks), Object.keys(expected));
    const tooltips: Record<string, string> = {};
    for (const [id, definition] of Object.entries(Blockly.Blocks)) {
      const fields = new Map<string, Field>(); const sockets: string[] = [];
      const input = { appendField(value: Field | string, name?: string) { if (name) fields.set(name, value as Field); return this; }, setCheck(value: unknown) { assert.equal(value, null); return this; } };
      definition.init.call({ appendDummyInput: () => input,
        appendValueInput(name: string) { sockets.push(name); return input; }, appendStatementInput(name: string) { sockets.push(name); return input; },
        setPreviousStatement(enabled: boolean, check: unknown) { assert.deepEqual([enabled, check], [true, null]); },
        setNextStatement(enabled: boolean, check: unknown) { assert.deepEqual([enabled, check], [true, null]); },
        setColour(colour: string) { assert.equal(colour, '#283593'); }, setTooltip(text: string) { tooltips[id] = text; },
      });
      assert.deepEqual(sockets, expected[id]); assert.ok(fields.size > 0);
    }
    assert.match(tooltips.npc_move_to, /next action runs immediately; arrival is not confirmed/);
    assert.match(tooltips.npc_destroy_ship, /DANGEROUS PREFIX DELETION/);
    assert.match(tooltips.npc_destroy_ship, /NOT an exact ID/);
  });
  it('gives every source-declared API world outcome an explicit destination', () => {
    const source = new DialogBuilder({ name: 'world-results' }).greeting('Root')
      .addChoice('Set', b => b.activateBlock(1, 2, 3))
      .addChoice('Toggle', b => b.activateBlockSwitch(1, 2, 3))
      .addChoice('Move', b => b.moveTo(1, 2, 3))
      .addChoice('Gravity', b => b.giveGravity(true))
      .addChoice('Destroy', b => b.destroyShip('ENTITY_SHIP_test'))
      .addChoice('Tutorial', b => b.callTutorial('intro')).build();
    assert.deepEqual(source.root!.choices.map(choice => choice.target.reactions.map(r => r.code)), [[0, 1, -1], [0, -1], [-1], [0, 1, -1], [1, -1], [0]]);
    assert.match(source.root!.choices[2].target.reactions[0].target.text, /arrival.*unconfirmed/i);
    assert.throws(() => LuaEmitter.emit(source), /UNSUPPORTED_NATIVE_TUTORIAL/);
  });

  it('keeps native failure off the Blockly continuation and treats movement as unconfirmed', () => {
    for (const [type, state, codes, continuations] of [
      ['npc_activate_block', 'true', [0, 1, -1], [0, 1]],
      ['npc_activate_block', 'false', [0, 1, -1], [0, 1]],
      ['npc_activate_block', 'toggle', [0, -1], [0]],
      ['npc_move_to', '', [-1], [-1]],
      ['npc_give_gravity', 'true', [0, 1, -1], [0, 1]],
      ['npc_give_gravity', 'false', [0, 1, -1], [0, 1]],
      ['npc_call_tutorial', '', [0], [0]],
    ] as const) {
      resetState(); generationContext.state.rootVar = generationContext.makeNode('Root');
      const action = generationContext.getNode(generationContext.processActionBlock(block(type, { X: 1, Y: 2, Z: 3, STATE: state, NAME: 'intro' }, block('npc_say', { TEXT: 'Next', MS: 1 })), generationContext.state.rootVar));
      assert.deepEqual(action.reactions.map(r => r.code), codes);
      assert.deepEqual(action.reactions.filter(r => generationContext.getNode(r.target).text === 'Next').map(r => r.code), continuations);
    }
    resetState();
    const move = generationContext.getNode(generationContext.processActionBlock(block('npc_move_to', { X: 1, Y: 2, Z: 3 }), 'root'));
    assert.match(generationContext.getNode(move.reactions[0].target).text, /arrival.*unconfirmed/i);
  });

  it('rejects unsupported continuations and malformed gravity state instead of dropping/injecting them', () => {
    for (const type of ['npc_activate_block', 'npc_move_to', 'npc_give_gravity', 'npc_call_tutorial']) {
      resetState();
      assert.throws(() => generationContext.processActionBlock(block(type, { X: 1, Y: 2, Z: 3, STATE: 'true', NAME: 'intro' }, block('unknown')), 'root'), /Unsupported world action continuation/);
    }
    for (const state of ['invalid', 'true); injected()', 1, 0, false, '']) {
      resetState();
      assert.throws(() => generationContext.processActionBlock(block('npc_give_gravity', { STATE: state }), 'root'), /Invalid gravity state/);
    }
    for (const state of ['false', 0, null]) assert.throws(() => Hooks.giveGravity(state as boolean), /Gravity state must be a boolean/);
  });

  it('uses destroy code 1, binds UID prefixes safely and rejects an empty destructive selector', () => {
    const prefix = 'ENTITY_SHIP_quote"\\line\n';
    resetState(); generationContext.state.rootVar = generationContext.makeNode('Root');
    const action = generationContext.getNode(generationContext.processActionBlock(block('npc_destroy_ship', { UID: prefix }), generationContext.state.rootVar));
    generationContext.getNode(generationContext.state.rootVar).choices.push({ label: 'Dangerous prefix deletion', targetVarName: action.varName });
    assert.deepEqual(action.reactions.map(r => r.code), [1, -1]);
    const definition = generationContext.state.hooks.get(action.hook);
    assert.deepEqual(definition.body, Hooks.destroyShip(prefix).body);
    assert.deepEqual(action.hookArguments, Hooks.destroyShip(prefix).params);
    assert.equal(Hooks.destroyShip('a-b').funcName, Hooks.destroyShip('a_b').funcName);
    assert.deepEqual(Hooks.destroyShip('a-b').body, Hooks.destroyShip('a_b').body);
    const imported = parseLuaToBlocklyState(generationContext.emitLua('prefix')).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
    assert.equal(imported.fields.UID, prefix);
    for (const invalid of ['', ' \n ', null, 1]) {
      assert.throws(() => Hooks.destroyShip(invalid as string), /nonempty UID prefix/);
      assert.throws(() => generationContext.processActionBlock(block('npc_destroy_ship', { UID: invalid }), 'root'), /nonempty UID prefix/);
    }
  });
});
