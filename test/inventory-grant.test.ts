/** @fileoverview Free block grants: native result codes, bounds and legacy safety. */
import assert from 'node:assert/strict';
import { Hooks } from '../src/core/Hook.js';
import { DialogBuilder } from '../src/core/DialogBuilder.js';
import { LuaEmitter } from '../src/emitter/LuaEmitter.js';
import { DialogNode } from '../src/core/DialogNode.js';
import { ScriptDefinition } from '../src/core/ScriptDefinition.js';
import { ITEM_METHODS, META_TYPES, createPricedHook, createMetaItemHook, itemNumber, itemNumberField } from '../src/core/NativeItemHook.js';



import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }


function block(type: string, fields: Record<string, unknown> = {}, inputs: Record<string, unknown> = {}) {
  return { type, getFieldValue: (key: string) => fields[key], getInputTargetBlock: (key: string) => inputs[key] ?? null, getNextBlock: () => null };
}

describe('Free block grant contract', () => {
  it('shares one definition with independent short/int arguments and native 0/-1 destinations', () => {
    const a = Hooks.giveType(1, 1); const b = Hooks.giveType(32767, 2147483647);
    assert.equal(a.funcName, b.funcName); assert.deepEqual(a.body, b.body);
    assert.deepEqual(a.parameterNames, ['typeId', 'count']);
    assert.deepEqual(a.params, ['1', '1']); assert.deepEqual(b.params, ['32767', '2147483647']);
    assert.match(a.body.join('\n'), /return dialogObject:giveType\(typeId, count\)/);
    const script = new DialogBuilder({ name: 'free-grant' }).greeting('Root')
      .addChoice('One', n => n.giveType(1, 1)).addChoice('Many', n => n.giveType(32767, 2147483647)).build();
    for (const choice of script.root!.choices) {
      assert.deepEqual(choice.target.reactions.map(r => r.code), [0, -1]);
      assert.match(choice.target.reactions[1].target.text, /inventory.*full/i);
    }
    assert.match(LuaEmitter.emit(script), /32767, 2147483647/);
  });

  it('rejects invalid literal IDs/counts and never silently ignores a price', () => {
    for (const invalid of [0, -1, 32768, 1.5, NaN, Infinity, '1', null]) {
      assert.throws(() => Hooks.giveType(invalid as number, 1), /INVALID_ITEM_TYPE/);
    }
    for (const invalid of [0, -1, 2147483648, 1.5, NaN, Infinity, '1', null]) {
      assert.throws(() => Hooks.giveType(1, invalid as number), /INVALID_ITEM_COUNT/);
    }
    for (const price of [1, -1, NaN, Infinity, '0', null]) {
      assert.throws(() => new DialogBuilder({ name: 'paid' }).greeting('Root')
        .addChoice('Grant', n => n.giveType(1, 1, price as number)).build(), /PAID_BLOCK_GRANT_UNQUALIFIED/);
    }
  });

  it('routes Blockly inventory-full to its authored branch and rejects obsolete credit handling', () => {
    resetState(); generationContext.state.rootVar = generationContext.makeNode('Root');
    const action = generationContext.getNode(generationContext.processActionBlock(block('npc_give_type', { TYPE_ID: 424, COUNT: 5 }, {
      INV_FULL: block('npc_say', { TEXT: 'Make room', MS: 2000 }),
    }), generationContext.state.rootVar));
    assert.deepEqual(action.reactions.map(r => r.code), [0, -1]);
    assert.equal(generationContext.getNode(action.reactions[1].target).text, 'Make room');
    generationContext.getNode(generationContext.state.rootVar).choices.push({ label: 'Give', targetVarName: action.varName });
    const imported = parseLuaToBlocklyState(generationContext.emitLua('grant')).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
    assert.equal(imported.fields.TYPE_ID, 424); assert.equal(imported.fields.COUNT, 5);
    assert.equal(imported.inputs.INV_FULL.block.fields.TEXT, 'Make room');
    assert.equal(imported.inputs.NO_CREDITS, undefined);
    assert.throws(() => generationContext.processActionBlock(block('npc_give_type', { TYPE_ID: 424, COUNT: 5 }, {
      NO_CREDITS: block('npc_say', { TEXT: 'Old wrong branch' }),
    }), generationContext.state.rootVar), /LEGACY_GIVE_TYPE_CREDITS_BRANCH/);
  });

  it('preserves zero durations on terminal grant text and retains the menu default', () => {
    resetState();
    assert.equal(generationContext.getNode(generationContext.processActionBlock(block('npc_say', { TEXT: 'Instant', MS: 0 }), 'root')).ms, 0);
    assert.equal(generationContext.getNode(generationContext.processActionBlock(block('npc_say_menu', { TEXT: 'Menu' }), 'root')).ms, 2000);
  });

  it('binds explicit count variables, accepts integer fields and rejects injected expressions', () => {
    resetState();
    const action = generationContext.getNode(generationContext.processActionBlock(block('npc_give_type', { TYPE_ID: '424', COUNT: '5' }, {
      COUNT_VAR: block('npc_var_ref', { NAME: 'quantity' }),
    }), 'root'));
    assert.deepEqual(action.hookArguments, ['424', 'quantity']);
    assert.match(generationContext.state.hooks.get(action.hook).body.join('\n'), /INVALID_ITEM_COUNT/);
    const literal = generationContext.getNode(generationContext.processActionBlock(block('npc_give_type', { TYPE_ID: '424', COUNT: '5' }), 'root'));
    assert.deepEqual(literal.hookArguments, ['424', '5']);
    assert.throws(() => generationContext.processActionBlock(block('npc_give_type', { TYPE_ID: 1, COUNT: 1 }, {
      COUNT_VAR: block('npc_var_ref', { NAME: 'invalid-name' }),
    }), 'root'), /identifier/i);
    for (const value of ['1); injected()', '', '1e2', '1.5', true, undefined]) {
      assert.throws(() => generationContext.processActionBlock(block('npc_give_type', { TYPE_ID: 1, COUNT: value }), 'root'), /INVALID_ITEM_COUNT/);
      assert.throws(() => generationContext.processActionBlock(block('npc_give_type', { TYPE_ID: value, COUNT: 1 }), 'root'), /INVALID_ITEM_TYPE/);
    }
    assert.equal(generationContext.processActionBlock(block('unknown'), 'root'), null);
  });

  it('rejects legacy grant result remapping and preserves supported result continuations', () => {
    const script = new ScriptDefinition({ name: 'legacy-grant' });
    const grant = new DialogNode('grant', 'Grant').setHook({ funcName: 'oldGrant', body: ['return dialogObject:giveType(424, 5)'] });
    script.root = new DialogNode('root', 'Root').addChoice('Get', grant);
    const given = new DialogNode('given', '', 0);
    grant.addReaction(0, given).addReaction(-1, new DialogNode('credits', 'Legacy credits'))
      .addReaction(-2, new DialogNode('full', 'Inventory full'));
    const imported = () => parseLuaToBlocklyState(LuaEmitter.emit(script)).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
    assert.throws(imported, /UNSUPPORTED_NATIVE_RESULT: npc_give_type\/-2/);
    grant.addReaction(7, new DialogNode('unknown', 'Unsupported'));
    assert.throws(imported, /Unsupported imported block grant result/);
    grant.reactions.pop();
    grant.reactions.pop();
    const action = imported();
    assert.deepEqual(action.inputs.GIVEN.block.fields, { TEXT: '', MS: 0 });
    assert.equal(action.inputs.INV_FULL.block.fields.TEXT, 'Legacy credits');
    assert.deepEqual(action.extraState.resultCodes, [0, -1]);
    given.addChoice('Continue', new DialogNode('next', 'Next'));
    assert.equal(imported().inputs.GIVEN.block.type, 'npc_say_menu');
    assert.equal(imported().inputs.GIVEN.block.inputs.CHOICES.block.inputs.ACTIONS.block.fields.TEXT, 'Next');
    given.choices.pop();
    given.setHook({ funcName: 'nextEffect', body: ['return 0'] }).addReaction(0, new DialogNode('done', 'Done'));
    assert.equal(imported().inputs.GIVEN.block.fields.NAME, 'nextEffect');
    assert.equal(imported().inputs.GIVEN.block.inputs.SUCCESS.block.fields.TEXT, 'Done');
  });

  it('keeps an explicit quantity binding on import and rejects narrowed native numbers', () => {
    resetState(); generationContext.state.rootVar = generationContext.makeNode('Root');
    generationContext.state.luaVars.push({ name: 'quantity', value: '5', mode: 'number' });
    const action = generationContext.getNode(generationContext.processActionBlock(block('npc_give_type', { TYPE_ID: 424, COUNT: 1 }, {
      GIVEN: block('npc_say', { TEXT: 'Given', MS: 0 }), COUNT_VAR: block('npc_var_ref', { NAME: 'quantity' }),
    }), generationContext.state.rootVar));
    generationContext.getNode(generationContext.state.rootVar).choices.push({ label: 'Give', targetVarName: action.varName });
    const source = generationContext.emitLua('variable-grant');
    const imported = parseLuaToBlocklyState(source).blocks.blocks.at(-1).inputs.CHOICES.block.inputs.ACTIONS.block;
    assert.equal(imported.inputs.COUNT_VAR.block.fields.NAME, 'quantity');
    assert.equal(imported.fields.COUNT, 5);
    assert.equal(imported.inputs.GIVEN.block.fields.MS, 0);
    for (const [id, count, diagnostic] of [[0, 1, 'TYPE'], [32768, 1, 'TYPE'], [1, 0, 'COUNT'], [1, 2147483648, 'COUNT']] as const) {
      const script = new ScriptDefinition({ name: 'invalid-legacy-grant' });
      script.root = new DialogNode('root', 'Root').addChoice('Grant', new DialogNode('grant', 'Grant')
        .setHook({ funcName: 'oldGrant', body: [`return dialogObject:giveType(${id}, ${count})`] })
        .addReaction(0, new DialogNode('done', 'Done')));
      assert.throws(() => parseLuaToBlocklyState(LuaEmitter.emit(script)), new RegExp('INVALID_ITEM_' + diagnostic));
      script.root = script.root.choices[0].target;
      assert.throws(() => parseLuaToBlocklyState(LuaEmitter.emit(script)), /UNSUPPORTED_ROOT_HOOK/);
    }
  });
});

describe('Native equipment and crew parameter contracts', () => {
  it('validates every cost/subtype boundary without Java numeric narrowing', () => {
    for (const value of [0, 2147483647]) assert.equal(itemNumber(value, 'COST'), value);
    for (const value of [-32768, 0, 32767]) assert.equal(itemNumber(value, 'SUBTYPE'), value);
    for (const value of [-1, 2147483648, NaN, Infinity, 1.5, '0', null]) assert.throws(() => itemNumber(value, 'COST'), /INVALID_ITEM_COST/);
    for (const value of [-32769, 32768, NaN, -Infinity, 1.5, '0', null]) assert.throws(() => itemNumber(value, 'SUBTYPE'), /INVALID_ITEM_SUBTYPE/);
    assert.equal(itemNumberField('2147483647', 'COST'), 2147483647);
    assert.equal(itemNumberField('-32768', 'SUBTYPE'), -32768);
    for (const value of ['', '1e2', '1.5', '1); injected()', true, undefined]) assert.throws(() => itemNumberField(value, 'COST'), /INVALID_ITEM_COST/);
    assert.throws(() => createPricedHook('injected()', 0), /Unknown priced native method/);
    assert.throws(() => createPricedHook('spawnCrew', 0, 'bad-name'), /identifier/i);
    for (const name of ['entity', 'WEAPON); injected()', '', null]) assert.throws(() => createMetaItemHook(name as string, 0, 0), /INVALID_META_TYPE/);
  });

  it('shares each equipment/crew definition across independently bound prices', () => {
    for (const method of [...Object.values(ITEM_METHODS), 'spawnCrew']) {
      const first = createPricedHook(method, 0); const second = createPricedHook(method, 2147483647);
      assert.equal(first.funcName, second.funcName); assert.deepEqual(first.body, second.body);
      assert.deepEqual(first.params, ['0']); assert.deepEqual(second.params, ['2147483647']);
      assert.deepEqual(first.parameterNames, ['cost']);
    }
    for (const metaType of META_TYPES) {
      const first = Hooks.giveMetaItem(metaType, -32768, 0); const second = Hooks.giveMetaItem(metaType, 32767, 2147483647);
      assert.deepEqual(first.body, second.body); assert.equal(first.funcName, second.funcName);
      assert.deepEqual(first.params, [JSON.stringify(metaType), '-32768', '0']);
      assert.deepEqual(second.params, [JSON.stringify(metaType), '32767', '2147483647']);
    }
  });

  it('rejects paid recruitment rather than silently recruiting for free', () => {
    const free = new DialogBuilder({ name: 'crew' }).greeting('Root').addChoice('Hire', n => n.hire()).build();
    assert.deepEqual(free.root!.choices[0].target.reactions.map(r => r.code), [0, -2, -3]);
    for (const price of [1, -1, NaN, Infinity, '0', null]) {
      assert.throws(() => new DialogBuilder({ name: 'crew' }).greeting('Root').addChoice('Hire', n => n.hire(price as number)).build(), /PAID_HIRE_UNQUALIFIED/);
    }
    resetState();
    assert.throws(() => generationContext.processActionBlock(block('npc_hire', { PRICE: 1 }), 'root'), /PAID_HIRE_UNQUALIFIED/);
    assert.throws(() => generationContext.processActionBlock(block('npc_hire', { PRICE: 0 }, { PRICE_VAR: block('npc_var_ref', { NAME: 'fee' }) }), 'root'), /PAID_HIRE_UNQUALIFIED/);
    assert.throws(() => generationContext.processActionBlock(block('npc_hire', { PRICE: -1 }), 'root'), /INVALID_ITEM_COST/);
  });

  it('preserves explicit price variables and all terminal equipment/crew result branches', () => {
    for (const [type, fields, paths] of [
      ['npc_sell_item', { ITEM: 'laser', PRICE: 12 }, ['SOLD', 'NO_CREDITS', 'INV_FULL']],
      ['npc_spawn_crew', { PRICE: 12 }, ['SUCCESS', 'NO_CREDITS', 'CREW_FULL']],
    ] as const) {
      resetState(); generationContext.state.rootVar = generationContext.makeNode('Root'); generationContext.state.luaVars.push({ name: 'fee', mode: 'number', value: '12' });
      const inputs = Object.fromEntries(paths.map(path => [path, block('npc_say', { TEXT: path, MS: 0 })]));
      inputs.PRICE_VAR = block('npc_var_ref', { NAME: 'fee' });
      const action = generationContext.getNode(generationContext.processActionBlock(block(type, fields, inputs), generationContext.state.rootVar));
      assert.deepEqual(action.hookArguments, ['fee']);
      generationContext.getNode(generationContext.state.rootVar).choices.push({ label: 'Act', targetVarName: action.varName });
      const parsed = parseLuaToBlocklyState(generationContext.emitLua('cost-variable')).blocks.blocks.at(-1).inputs.CHOICES.block.inputs.ACTIONS.block;
      assert.equal(parsed.inputs.PRICE_VAR.block.fields.NAME, 'fee');
      assert.equal(parsed.fields.PRICE, 12);
      for (const path of paths) assert.deepEqual(parsed.inputs[path].block.fields, { TEXT: path, MS: 0 });
    }
    for (const [type, fields, paths] of [
      ['npc_hire', { PRICE: 0 }, ['HIRED', 'CREW_FULL', 'REFUSED']],
      ['npc_unhire', {}, ['SUCCESS', 'FAIL']],
      ['npc_give_meta_item', { META_TYPE: 'HELMET', SUB_TYPE: '-1', COST: '0' }, ['GIVEN', 'NO_CREDITS', 'INV_FULL']],
    ] as const) {
      resetState(); generationContext.state.rootVar = generationContext.makeNode('Root');
      const action = generationContext.getNode(generationContext.processActionBlock(block(type, fields, Object.fromEntries(paths.map(path => [path, block('npc_say', { TEXT: path, MS: 0 })]))), generationContext.state.rootVar));
      generationContext.getNode(generationContext.state.rootVar).choices.push({ label: 'Act', targetVarName: action.varName });
      const parsed = parseLuaToBlocklyState(generationContext.emitLua('result-paths')).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
      for (const path of paths) assert.deepEqual(parsed.inputs[path].block.fields, { TEXT: path, MS: 0 });
    }
  });

  it('rejects unsupported imported prices, arities and continuations without silently changing effects', () => {
    const script = new ScriptDefinition({ name: 'native-price-import' });
    const action = new DialogNode('action', 'Action').setHook({ funcName: 'original', body: ['return dialogObject:spawnCrew(12)'] });
    script.root = new DialogNode('root', 'Root').addChoice('Act', action);
    const done = new DialogNode('done', 'Done'); action.addReaction(0, done);
    const parse = () => parseLuaToBlocklyState(LuaEmitter.emit(script));
    for (const body of ['return dialogObject:spawnCrew()', 'return dialogObject:spawnCrew(1, 2)', 'return dialogObject:giveLaserWeapon()', 'return dialogObject:giveMetaItem("WEAPON", 0)']) {
      action.hook!.body = [body]; assert.throws(parse, /native item arity/);
    }
    for (const token of ['missing', '-1', '2147483648', '1.5']) {
      action.hook!.body = [`return dialogObject:spawnCrew(${token})`]; assert.throws(parse, /INVALID_ITEM_COST/);
    }
    action.hook!.body = ['return dialogObject:spawnCrew(12)'];
    action.addReaction(7, new DialogNode('unknown', 'Unknown')); assert.throws(parse, /item\/crew result/); action.reactions.pop();
    done.addChoice('Continue', new DialogNode('next', 'Next'));
    const menu = parse().blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.inputs.SUCCESS.block;
    assert.equal(menu.type, 'npc_say_menu');
    assert.equal(menu.inputs.CHOICES.block.inputs.ACTIONS.block.fields.TEXT, 'Next');
    done.choices.pop();
    done.setHook({ funcName: 'nextEffect', body: ['return 0'] }).addReaction(0, new DialogNode('last', 'Last'));
    const nested = parse().blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.inputs.SUCCESS.block;
    assert.equal(nested.fields.NAME, 'nextEffect');
    assert.equal(nested.inputs.SUCCESS.block.fields.TEXT, 'Last');
    done.hook = null; done.reactions.pop();
    for (const meta of ['"WEAPON"', 'MetaType.HELMET']) {
      action.hook!.body = [`local MetaType = luajava.bindClass("org.schema.game.common.data.element.meta.MetaObjectManager$MetaObjectType")`, `return dialogObject:giveMetaItem(${meta}, -1, 0)`];
      const parsed = parse().blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
      assert.equal(parsed.fields.COST, 0); assert.equal(parsed.fields.SUB_TYPE, -1);
      assert.equal(parsed.fields.META_TYPE, meta === '"WEAPON"' ? 'WEAPON' : 'HELMET');
    }
  });
});
