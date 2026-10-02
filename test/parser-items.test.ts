import assert from 'node:assert/strict';
import { registerItemsBlocks } from '../ui/src/blocks/items.js';
import { registerCrewBlocks } from '../ui/src/blocks/crew.js';


import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';

import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }


function block(type: string, fields: Record<string, unknown> = {}, inputs: Record<string, unknown> = {}, next: unknown = null) {
  return { type, getFieldValue: (key: string) => fields[key], getInputTargetBlock: (key: string) => inputs[key], getNextBlock: () => next };
}

describe('Item and notification definitions', () => {
  it('executes every item block definition and checks fields, sockets and notification values', () => {
    class Field { constructor(public value: unknown, ...limits: unknown[]) { this.limits = limits; } limits: unknown[]; }
    const Blockly = { Blocks: {} as Record<string, { init: Function }>, FieldNumber: Field, FieldDropdown: Field, FieldTextInput: Field };
    registerItemsBlocks(Blockly);
    registerCrewBlocks(Blockly);
    const expected: Record<string, string[]> = {
      npc_give_credits: [], npc_check_inventory: ['THEN', 'ELSE'], npc_take_item: ['THEN', 'ELSE'],
      npc_sell_item: ['PRICE_VAR', 'SOLD', 'NO_CREDITS', 'INV_FULL'], npc_give_type: ['COUNT_VAR', 'GIVEN', 'NO_CREDITS', 'INV_FULL'],
      npc_send_message: [], npc_give_meta_item: ['GIVEN', 'NO_CREDITS', 'INV_FULL'],
      npc_hire: ['PRICE_VAR', 'HIRED', 'CREW_FULL', 'REFUSED'], npc_unhire: ['SUCCESS', 'FAIL'],
      npc_spawn_crew: ['PRICE_VAR', 'SUCCESS', 'NO_CREDITS', 'CREW_FULL'],
    };
    assert.deepEqual(Object.keys(Blockly.Blocks), Object.keys(expected));
    for (const [id, definition] of Object.entries(Blockly.Blocks)) {
      const fields = new Map<string, Field>();
      const sockets: string[] = [];
      const metadata: unknown[] = [];
      const input = {
        appendField(value: Field | string, name?: string) { if (name) fields.set(name, value as Field); return this; },
        setCheck(check: unknown) { assert.equal(check, null); return this; },
      };
      definition.init.call({
        appendDummyInput: () => input,
        appendStatementInput(name: string) { sockets.push(name); return input; },
        appendValueInput(name: string) { sockets.push(name); return input; },
        setPreviousStatement(enabled: boolean, check: unknown) { assert.deepEqual([enabled, check], [true, null]); },
        setNextStatement(enabled: boolean, check: unknown) { assert.deepEqual([enabled, check], [true, null]); },
        setColour(colour: string) { metadata.push(colour); },
        setTooltip(tooltip: string) { metadata.push(tooltip); },
      });
      assert.deepEqual(sockets, expected[id]);
      assert.match(metadata[0] as string, /^#[0-9a-f]{6}$/);
      assert.ok((metadata[1] as string).length > 20);
      assert.equal(fields.size === 0, id === 'npc_unhire');
      if (id === 'npc_send_message') {
        assert.deepEqual(fields.get('TYPE')!.value, [['Info', 'info'], ['Warning', 'warn'], ['Error', 'error'], ['Simple', 'simple']]);
        assert.equal(fields.get('TEXT')!.value, 'Quest updated!');
      }
      if (id === 'npc_give_credits') assert.deepEqual(fields.get('AMOUNT')!.limits, [-999999999, 999999999]);
      if (id === 'npc_give_type') {
        assert.deepEqual(fields.get('TYPE_ID')!.limits, [1, 32767, 1]);
        assert.deepEqual(fields.get('COUNT')!.limits, [1, 2147483647, 1]);
        assert.match(metadata[1] as string, /0 = given, -1 = inventory full/);
        assert.match(metadata[1] as string, /legacy credit branch blocks export/);
      }
      if (['npc_hire', 'npc_spawn_crew', 'npc_sell_item'].includes(id)) assert.deepEqual(fields.get('PRICE')!.limits, [0, 2147483647, 1]);
      if (id === 'npc_hire') assert.equal(fields.get('PRICE')!.value, 0);
      if (id === 'npc_give_meta_item') {
        assert.deepEqual(fields.get('SUB_TYPE')!.limits, [-32768, 32767, 1]);
        assert.deepEqual(fields.get('COST')!.limits, [0, 2147483647, 1]);
      }
    }
  });

  it('emits all native notification codes, keeps empty text and restores placeholders', () => {
    for (const [type, code] of [['simple', 0], ['info', 1], ['warn', 2], ['error', 3]] as const) {
      for (const text of ['', '100% {entity} {self} {self}\n\\n']) {
        resetState();
        const root = generationContext.getNode(generationContext.processActionBlock(block('npc_say', { TEXT: 'Root' }), 'root'));
        generationContext.state.rootVar = root.varName;
        const action = generationContext.getNode(generationContext.processActionBlock(block('npc_send_message', { TYPE: type, TEXT: text }), root.varName));
        root.choices.push({ label: 'Send', targetVarName: action.varName });
        assert.match(generationContext.state.hooks.get(action.hook).body.join('\n'), new RegExp(', ' + code + '\\)'));
        assert.ok(generationContext.state.hooks.get(action.hook).body.includes('  message.receiverPlayerId = ps:getId()'));
        const imported = parseLuaToBlocklyState(generationContext.emitLua('notifications')).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
        assert.deepEqual(imported.fields, { TYPE: type, TEXT: text });
      }
    }
    resetState();
    const defaults = generationContext.getNode(generationContext.processActionBlock(block('npc_send_message'), 'root'));
    assert.match(generationContext.state.hooks.get(defaults.hook).body.join('\n'), /format\("Quest updated!"\), 1\)/);
    assert.throws(() => generationContext.processActionBlock(block('npc_send_message', { TYPE: 'unknown' }), 'root'), /Unsupported server message type/);
  });

  it('rejects unknown sale items instead of silently substituting a laser weapon', () => {
    resetState();
    assert.throws(() => generationContext.processActionBlock(block('npc_sell_item', { ITEM: 'unknown', PRICE: 10 }), 'root'), /Unknown sellable item/);
    assert.equal(generationContext.state.hooks.size, 0);
  });

  it('keeps legacy credit charges, zero-value defaults and connected continuations distinct', () => {
    for (const amount of [undefined, -5, 5]) {
      for (const next of [null, block('npc_say', { TEXT: 'After' })]) {
        resetState();
        const action = generationContext.getNode(generationContext.processActionBlock(block('npc_give_credits', { AMOUNT: amount }, {}, next), 'root'));
        const numeric = amount ?? 0;
        assert.ok(generationContext.state.hooks.get(action.hook).body.includes('local _creditDelta = ' + numeric));
        assert.ok(generationContext.state.hooks.get(action.hook).body.includes('if _creditNext < 0 then return -1 end'));
        assert.equal(action.text, numeric >= 0 ? 'Transferring credits...' : 'Charging credits...');
        assert.equal(generationContext.getNode(action.reactions[0].target).text, next ? 'After' : numeric >= 0 ? 'Credits transferred.' : 'Charged.');
        assert.equal(generationContext.getNode(action.reactions[1].target).text, 'Credit transfer refused: player unavailable or insufficient funds.');
      }
    }
  });

  it('rejects invalid imported withdrawal bounds before Blockly can clamp them to another item', () => {
    resetState();
    const root = generationContext.getNode(generationContext.processActionBlock(block('npc_say', { TEXT: 'Root' }), 'root'));
    generationContext.state.rootVar = root.varName;
    const legacy = { ...block('npc_take_item', { ITEM_TYPE: 488, COUNT: 3 }), data: '{"inventoryProfile":"legacy-v1"}' };
    const action = generationContext.getNode(generationContext.processActionBlock(legacy, root.varName));
    root.choices.push({ label: 'Hand over', targetVarName: action.varName });
    const source = generationContext.emitLua('withdrawal');
    for (const type of [0, -1, 32768]) {
      assert.throws(() => parseLuaToBlocklyState(source.replaceAll('inv:getOverallQuantity(488)', 'inv:getOverallQuantity(' + type + ')')), /INVALID_ITEM_TYPE/);
    }
    for (const count of [0, -1, 2147483648]) {
      assert.throws(() => parseLuaToBlocklyState(source.replace('total < 3', 'total < ' + count)), /INVALID_ITEM_COUNT/);
    }
    assert.equal(parseLuaToBlocklyState(source).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.fields.ITEM_TYPE, 488);
  });
  it('rejects a withdrawal without positive identifiers while retaining legacy read-only check defaults', () => {
    resetState();
    assert.throws(() => generationContext.processActionBlock(block('npc_take_item'), 'root'), /INVALID_ITEM_TYPE/);
    for (const type of ['npc_check_inventory']) {
      resetState();
      assert.throws(() => generationContext.processActionBlock(block(type), 'root'), /INVALID_TYPED_CONDITION/);
      const action = generationContext.getNode(generationContext.processActionBlock(
        { ...block(type), data: '{"conditionProfile":"legacy-v1"}' }, 'root'));
      const body = generationContext.state.hooks.get(action.hook).body.join('\n');
      assert.match(body, /getType\(i\) == 0|getOverallQuantity\(0\)/);
      assert.match(body, /total < 1|total >= 1/);
      assert.deepEqual(action.reactions.map(({ code }) => code), [0, -1]);
    }
  });
});
