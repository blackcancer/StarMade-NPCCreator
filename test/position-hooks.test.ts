import assert from 'node:assert/strict';
import { Hooks } from '../src/core/Hook.js';
import { DialogBuilder } from '../src/core/DialogBuilder.js';
import { LuaEmitter } from '../src/emitter/LuaEmitter.js';
import { _state, resetState } from '../ui/src/generator/state.js';
import { makeNode, getNode, processActionBlock } from '../ui/src/generator/core.js';
import { emitLua } from '../ui/src/generator/emitter.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { createPositionHook, positionCoordinate } from '../src/core/PositionHook.js';

function block(type: string, fields: Record<string, unknown> = {}, inputs: Record<string, unknown> = {}, next: unknown = null) {
  return { type, getFieldValue: (key: string) => fields[key], getInputTargetBlock: (key: string) => inputs[key], getNextBlock: () => next };
}

describe('Position hook definitions and bindings', () => {
  it('uses value-independent API definitions and keeps both boolean states in separate attachments', () => {
    const on = Hooks.activateBlock(-1, -2147483648, 2147483647, true);
    const off = Hooks.activateBlock(-1, -2147483648, 2147483647, false);
    assert.equal(on.funcName, off.funcName);
    assert.match(on.funcName, /^[A-Za-z_][A-Za-z0-9_]*$/);
    assert.deepEqual(on.body, off.body);
    assert.deepEqual(on.parameterNames, ['x', 'y', 'z', 'active']);
    assert.deepEqual(on.params, ['-1', '-2147483648', '2147483647', 'true']);
    assert.deepEqual(off.params, ['-1', '-2147483648', '2147483647', 'false']);
    const script = new DialogBuilder({ name: 'opposite-states' }).greeting('Root')
      .addChoice('On', node => node.activateBlock(-1, -2, -3, true))
      .addChoice('Off', node => node.activateBlock(-1, -2, -3, false)).build();
    assert.equal(script.hooks.size, 1);
    const lua = LuaEmitter.emit(script);
    assert.match(lua, /\{-1, -2, -3, true\}/);
    assert.match(lua, /\{-1, -2, -3, false\}/);
  });

  it('validates each API coordinate instead of placing invalid numbers in names or arguments', () => {
    for (const method of ['activateBlockSwitch', 'moveTo', 'isAtBlock'] as const) {
      const first = Hooks[method](-1, 0, 2);
      const second = Hooks[method](3, 4, -5);
      assert.equal(first.funcName, second.funcName);
      assert.deepEqual(first.body, second.body);
      assert.deepEqual(first.parameterNames, ['x', 'y', 'z']);
      assert.deepEqual(first.params, ['-1', '0', '2']);
      for (const bad of [-2147483649, 2147483648, 1.5, NaN, Infinity, '12']) {
        for (let axis = 0; axis < 3; axis++) {
          const args: any = [0, 0, 0]; args[axis] = bad;
          assert.throws(() => Hooks[method](...args), /coordinate/);
        }
      }
    }
    assert.throws(() => Hooks.activateBlock(1, 2, 3, 'false' as unknown as boolean), /boolean/);
  });

  it('shares API/UI coordinate definitions and imports actual descriptor arguments', () => {
    for (const [type, state, method] of [
      ['npc_activate_block', 'true', 'activateBlock'], ['npc_activate_block', 'false', 'activateBlock'],
      ['npc_activate_block', 'toggle', 'activateBlockSwitch'], ['npc_move_to', '', 'moveTo'], ['npc_is_at_block', '', 'isAtBlock'],
    ] as const) {
      resetState(); _state.rootVar = makeNode('Root');
      const action = getNode(processActionBlock(block(type, { X: '-1', Y: '0', Z: '2', STATE: state }), _state.rootVar));
      getNode(_state.rootVar).choices.push({ label: 'Action', targetVarName: action.varName });
      const expected = method === 'activateBlock' ? Hooks.activateBlock(-1, 0, 2, state === 'true') : Hooks[method](-1, 0, 2);
      assert.equal(action.hook, expected.funcName);
      assert.deepEqual(_state.hooks.get(action.hook).body, expected.body);
      assert.deepEqual(action.hookArguments, expected.params);
      const imported = parseLuaToBlocklyState(emitLua('position-roundtrip')).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
      assert.equal(imported.type, type);
      assert.deepEqual([imported.fields.X, imported.fields.Y, imported.fields.Z], [-1, 0, 2]);
      if (type === 'npc_activate_block') assert.equal(imported.fields.STATE, state);
    }
  });

  it('retains explicit global variable bindings and rejects invalid literal fields or states', () => {
    resetState(); _state.rootVar = makeNode('Root');
    _state.luaVars.push({ name: 'where', mode: 'number', value: '-4' });
    const action = getNode(processActionBlock(block('npc_move_to', { X: 0, Y: 1, Z: 2 }, { X_VAR: block('npc_var_ref', { NAME: 'where' }) }), _state.rootVar));
    getNode(_state.rootVar).choices.push({ label: 'Move', targetVarName: action.varName });
    assert.deepEqual(action.hookArguments, ['where', '1', '2']);
    const imported = parseLuaToBlocklyState(emitLua('variable-coordinate')).blocks.blocks.at(-1).inputs.CHOICES.block.inputs.ACTIONS.block;
    assert.equal(imported.inputs.X_VAR.block.fields.NAME, 'where');
    assert.equal(imported.fields.X, -4);
    for (const value of ['', '1.5', '0x10', 'x + 1', null, undefined, NaN, 2147483648]) {
      assert.throws(() => processActionBlock(block('npc_move_to', { X: value, Y: 0, Z: 0 }), _state.rootVar), /coordinate/);
    }
    assert.throws(() => processActionBlock(block('npc_activate_block', { X: 1, Y: 2, Z: 3, STATE: 'invalid' }), _state.rootVar), /block state/);
  });

  it('rejects malformed shared-contract calls before creating a definition', () => {
    assert.throws(() => createPositionHook('constructor' as any, [0, 0, 0]), /Unsupported position method/);
    for (const coordinates of [null, [1, 2], [1, 2, 3, 4]]) assert.throws(() => createPositionHook('moveTo', coordinates as any), /three position coordinates/);
    assert.throws(() => createPositionHook('moveTo', [0, 0, 0], false), /Unexpected block state/);
    assert.throws(() => createPositionHook('moveTo', [null as any, 0, 0]), /coordinate/);
    assert.throws(() => createPositionHook('moveTo', [{ variable: 'end' }, 0, 0]), /Invalid Lua identifier/);
    assert.throws(() => positionCoordinate(0, 'a + b'), /Invalid Lua identifier/);
  });

  it('retains the declared gravity default and the fail-closed empty custom predicate', () => {
    resetState();
    const gravity = getNode(processActionBlock(block('npc_give_gravity'), 'root'));
    assert.deepEqual(_state.hooks.get(gravity.hook).body, ['return dialogObject:giveGravity(true);']);
    const condition = getNode(processActionBlock(block('npc_check_custom_condition'), 'root'));
    assert.deepEqual(_state.hooks.get(condition.hook).body, ['if (false) then return 0 end', 'return -1']);
    assert.deepEqual(condition.reactions.map(reaction => reaction.code), [0, -1]);
  });
});
