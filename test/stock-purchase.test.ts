/** Authoring guards and actual Blockly intent/schema round trips; native effects are separate. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { emitStockPurchaseRuntime, PURCHASE_INTENT_BINDING, stockPurchaseFields, stockPurchaseCooldown } from '../src/db/StockPurchase.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';

import { EFFECT_JOURNAL_SCHEMAS } from '../src/db/SqlSchema.js';
import { HsqlState } from '../src/db/HsqlState.js';
import { validateHookDefinition } from '../src/core/HookContract.js';
import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


describe('Journaled stock purchase authoring', () => {
  it('validates optional cooldowns and preserves them across Lua imports', () => {
    assert.equal(stockPurchaseCooldown('', undefined), null);
    assert.deepEqual(stockPurchaseCooldown('day', '86400'), { actionId: 'day', durationMs: 86400000 });
    assert.deepEqual(stockPurchaseCooldown('é'.repeat(127) + 'a', 2147483647),
      { actionId: 'é'.repeat(127) + 'a', durationMs: 2147483647000 });
    for (const id of [undefined, null, 2, 'é'.repeat(128)]) assert.throws(() => stockPurchaseCooldown(id, 1), /INVALID_PURCHASE_COOLDOWN/);
    for (const duration of [0, -1, 2147483648]) assert.throws(() => stockPurchaseCooldown('day', duration), /INVALID_PURCHASE_COOLDOWN/);
    assert.throws(() => stockPurchaseCooldown('day', 1.5), /INVALID_CREDIT_AMOUNT/);
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
        PROJECT_ID: 'cooldown_sale', MODULE_ID: 'main', TEXT: 'Purchase',
      }, inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Buy' }, inputs: { ACTIONS: { block: {
        type: 'npc_stock_sell', fields: { SHOP_ID: 'shop', ITEM_TYPE: 424, COUNT: 1, PRICE: 20,
          COOLDOWN_ID: 'day"é', COOLDOWN_SEC: 86400 },
      } } } } } } }] } }, workspace);
      for (let cycle = 0; cycle < 3; cycle++) {
        const source = generateWorkspaceLua(workspace, 'cooldown-sale');
        assert.match(source, /CREATE CACHED TABLE IF NOT EXISTS \\"NPC_COOLDOWNS\\"/);
        const imported = parseLuaToBlocklyState(source);
        workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
        const sale = workspace.getBlocksByType('npc_stock_sell', false)[0];
        assert.equal(sale.getFieldValue('COOLDOWN_ID'), 'day"é');
        assert.equal(sale.getFieldValue('COOLDOWN_SEC'), 86400);
      }
      const sale = workspace.getBlocksByType('npc_stock_sell', false)[0];
      sale.setFieldValue('day', 'COOLDOWN_ID');
      const source = generateWorkspaceLua(workspace, 'invalid-policy');
      assert.throws(() => parseLuaToBlocklyState(source.replace(', "day", 86400000)', ', "", 86400000)')), /ALTERED_JOURNALED_AUTHORING_BODY/);
      assert.throws(() => parseLuaToBlocklyState(source.replace(', "day", 86400000)', ', "day", 0)')), /ALTERED_JOURNALED_AUTHORING_BODY/);
    } finally { workspace.dispose(); }
  });
  it('accepts only explicit bounded shop/item/count/price values', () => {
    assert.deepEqual(stockPurchaseFields('shop', '424', '2', '0'), { shopId: 'shop', typeId: 424, count: 2, price: 0 });
    assert.deepEqual(stockPurchaseFields('é'.repeat(127) + 'a', 32767, 2147483647, Number.MAX_SAFE_INTEGER),
      { shopId: 'é'.repeat(127) + 'a', typeId: 32767, count: 2147483647, price: Number.MAX_SAFE_INTEGER });
    for (const shop of [undefined, 0, '', 'é'.repeat(128)]) assert.throws(() => stockPurchaseFields(shop, 424, 1, 0), /INVALID_PURCHASE_SHOP/);
    assert.throws(() => stockPurchaseFields('shop', 424, 1, -1), /INVALID_PURCHASE_PRICE/);
    assert.throws(() => stockPurchaseFields('shop', 424, 1, '1; command()'), /INVALID_CREDIT_AMOUNT/);
    assert.throws(() => stockPurchaseFields('shop', 0, 1, 0), /INVALID_ITEM_TYPE/);
    assert.throws(() => stockPurchaseFields('shop', 424, 0, 0), /INVALID_ITEM_COUNT/);
    assert.match(emitStockPurchaseRuntime(), /PURCHASE_DELIVERY_UNCONFIRMED/);
  });

  it('reserves journal schemas in the programmatic API', () => {
    for (const table of Object.keys(EFFECT_JOURNAL_SCHEMAS)) {
      assert.throws(() => new HsqlState({ projectId: 'test', moduleId: 'main' }).defineTable(table, { player: 'TEXT PRIMARY KEY' }), /RESERVED/);
    }
    for (const funcName of ['_dbTransaction', '_effectText', '_effectEvent', '_effectClaim', '_effectCheckCallback',
      '_effectSaveTarget', '_effectSavePlan', '_effectSaveNative',
      '_effectStage', '_effectFinish', '_effectReconcile', '_purchaseInteger', '_stockPurchase']) {
      assert.throws(() => validateHookDefinition({ funcName, body: ['return 0'] }), /reserved for economic runtime/);
    }
  });

  it('preserves independent per-instance intents and authored fields through real Blockly reloads', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
        TEXT: 'Shop', PROJECT_ID: 'purchase_test', MODULE_ID: 'main',
      }, inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Buy' }, inputs: { ACTIONS: { block: {
        type: 'npc_stock_sell', fields: { SHOP_ID: 'shop"é', ITEM_TYPE: 424, COUNT: 2, PRICE: 20 },
      } } } } } } }] } }, workspace);
      for (let cycle = 0; cycle < 3; cycle++) {
        const source = generateWorkspaceLua(workspace, 'purchase');
        const hookNode = generationContext.state.nodes.find(node => node.hook?.startsWith('stockSellHook_'))!;
        assert.deepEqual(hookNode.hookArguments, [PURCHASE_INTENT_BINDING]);
        assert.match(source, /local function _stockPurchase/);
        const imported = parseLuaToBlocklyState(source);
        workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
        const purchase = workspace.getAllBlocks(false).find(block => block.type === 'npc_stock_sell')!;
        assert.equal(workspace.getAllBlocks(false).filter(block => block.type === 'npc_lua_var').length, 0,
          'runtime-helper locals must not become global authoring variables');
        assert.equal(purchase.getFieldValue('SHOP_ID'), 'shop"é');
        assert.equal(purchase.getFieldValue('PRICE'), 20);
        assert.equal(purchase.getFieldValue('COUNT'), 2);
        assert.doesNotThrow(() => generateWorkspaceLua(workspace, 'reloaded'));
      }
      const source = generateWorkspaceLua(workspace, 'purchase');
      const bindingTable = '{' + PURCHASE_INTENT_BINDING + '}';
      assert.ok(source.includes(bindingTable));
      assert.throws(() => parseLuaToBlocklyState(source.replace(bindingTable, '{"reused-static-id"}')), /ALTERED_JOURNALED_AUTHORING_BODY/);
      assert.throws(() => parseLuaToBlocklyState(source.replace(bindingTable, '{}')), /ALTERED_JOURNALED_AUTHORING_BODY/);
      workspace.getAllBlocks(false).find(block => block.type === 'npc_stock_sell')!.setEnabled(false);
      const memoryChoice = workspace.newBlock('npc_choice');
      memoryChoice.setFieldValue('Memory only', 'LABEL');
      const memory = workspace.newBlock('npc_memory_set');
      memoryChoice.getInput('ACTIONS')!.connection!.connect(memory.previousConnection!);
      workspace.getAllBlocks(false).find(block => block.type === 'npc_choice' && block !== memoryChoice)!.nextConnection!.connect(memoryChoice.previousConnection!);
      const disabledSource = generateWorkspaceLua(workspace, 'disabled purchase');
      assert.match(disabledSource, /CREATE CACHED TABLE IF NOT EXISTS \\"NPC_MEMORY\\"/);
      assert.doesNotMatch(disabledSource, /CREATE CACHED TABLE IF NOT EXISTS npc_effect_/,
        'a disabled purchase must not activate journal tables beside unrelated active persistence');
    } finally { workspace.dispose(); }
  });
});
