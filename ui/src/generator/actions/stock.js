/**
 * @fileoverview Stock action generators.
 *
 * Handles shop stock mutation, selling, display and branch checks.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

// =============================================================================
// ACTION GENERATOR
// =============================================================================

/**
 * Try to generate Lua state for a block owned by this category.
 *
 * @param {Object} block Blockly block instance.
 * @param {Object} ctx Explicit generator dependencies from core.js.
 * @returns {string|undefined} Root node variable name when handled; undefined otherwise.
 */
export function genStockAction(block, ctx) {
  const {
    getOptionalVarName,
    sanitizeIdentPart,
    hashCode,
    luaStringLiteral,
    registerStorageHook,
    makeNode,
    getNode,
    makeStorageBranchAction: makeBranchAction,
    processActions,
    processActionBlock,
    continueAction,
  } = ctx;

  switch (block.type) {
    case 'npc_stock_init': {
      const shopId   = block.getFieldValue('SHOP_ID');
      const itemType = Number(block.getFieldValue('ITEM_TYPE') || 0);
      const qty      = Number(block.getFieldValue('QTY') || 0);
      let hookFn   = `stockInitHook_${sanitizeIdentPart(shopId)}_${itemType}`;
      hookFn = registerStorageHook(hookFn, [
        `_stockInit(${luaStringLiteral(shopId)}, ${itemType}, ${qty})`,
        `return 0`,
      ]);
      const waitVn   = makeNode('Initializing stock...');
      const doneVn   = continueAction(block, waitVn, 'Stock initialized.');
      const waitNode = getNode(waitVn);
      waitNode.hook      = hookFn;
      waitNode.reactions = [{ code: 0, target: doneVn }];
      return waitVn;
    }

    case 'npc_stock_sell': {

      const shopId   = block.getFieldValue('SHOP_ID');
      const itemType = Number(block.getFieldValue('ITEM_TYPE') || 0);
      const price    = Number(block.getFieldValue('PRICE')     || 0);
      const count    = Number(block.getFieldValue('COUNT')     || 1);
      let hookFn   = 'stockSellHook_' + sanitizeIdentPart(shopId) + '_' + itemType;
      hookFn = registerStorageHook(hookFn, [
        'local player = _playerKey(dialogObject)',
        'if dialogObject:getEntity():getCredits() < ' + price + ' then return 1 end',
        'if not _stockTake(' + luaStringLiteral(shopId) + ', ' + itemType + ', ' + count + ') then return 1 end',
        'dialogObject:getEntity():setCredits(dialogObject:getEntity():getCredits() - ' + price + ')',
        'dialogObject:giveType(' + itemType + ', ' + count + ')',
        'return 0',
      ]);
      const waitVn = makeNode('Processing...');
      const n = getNode(waitVn); n.hook = hookFn;
      n.reactions = [
        { code: 0, target: processActions(block, 'SOLD', waitVn) || makeNode('Here is your item.') },
        { code: 1, target: processActions(block, 'FAIL', waitVn) || makeNode('Sorry, out of stock.') },
      ];
      return waitVn;
    }

    case 'npc_stock_add': {
      const shopId   = block.getFieldValue('SHOP_ID');
      const itemType = Number(block.getFieldValue('ITEM_TYPE') || 0);
      const qty      = Number(block.getFieldValue('QTY') ?? 1);
      const success  = block.getFieldValue('SUCCESS') || 'Stock restocked.';
      let hookFn   = `stockAddHook_${sanitizeIdentPart(shopId)}_${itemType}`;
      hookFn = registerStorageHook(hookFn, [
        `_stockAdd(${luaStringLiteral(shopId)}, ${itemType}, ${qty})`,
        `return 0`,
      ]);
      const waitVn    = makeNode('Restocking...');
      const successVn = continueAction(block, waitVn, success);
      const waitNode  = getNode(waitVn);
      waitNode.hook      = hookFn;
      waitNode.reactions = [{ code: 0, target: successVn }];
      return waitVn;
    }

    case 'npc_check_stock': {
      const shopId   = block.getFieldValue('SHOP_ID');
      const itemType = Number(block.getFieldValue('ITEM_TYPE') || 0);
      const op       = block.getFieldValue('OP') || '>=';
      const value    = Number(block.getFieldValue('VALUE') ?? 1);
      let hookFn   = `checkStockHook_${sanitizeIdentPart(shopId)}_${itemType}`;
      return makeBranchAction(hookFn, [
        `if _stockGet(${luaStringLiteral(shopId)}, ${itemType}) ${op} ${value} then return 0 end`,
        `return -1`,
      ], block, 'Checking stock...');
    }

    case 'npc_get_stock': {
      const shopId   = block.getFieldValue('SHOP_ID');
      const itemType = Number(block.getFieldValue('ITEM_TYPE') || 0);
      const text     = block.getFieldValue('TEXT') || 'Available stock: %s';
      let hookFn   = `getStockHook_${sanitizeIdentPart(shopId)}_${itemType}`;
      hookFn = registerStorageHook(hookFn, [
        `local val = _stockGet(${luaStringLiteral(shopId)}, ${itemType})`,
        `return 0`,
      ]);
      const waitVn   = makeNode(text.replace('%s', '...'));
      const waitNode = getNode(waitVn);
      waitNode.hook  = hookFn;
      return waitVn;
    }

    case 'npc_stock_reset': {
      const shopId   = block.getFieldValue('SHOP_ID');
      const itemType = Number(block.getFieldValue('ITEM_TYPE') || 0);
      const qty      = Number(block.getFieldValue('QTY') || 0);
      const success  = block.getFieldValue('SUCCESS') || 'Stock reset.';
      let hookFn   = `stockResetHook_${sanitizeIdentPart(shopId)}_${itemType}`;
      hookFn = registerStorageHook(hookFn, [
        `_stockSet(${luaStringLiteral(shopId)}, ${itemType}, ${qty})`,
        `return 0`,
      ]);
      const waitVn    = makeNode('Resetting stock...');
      const successVn = continueAction(block, waitVn, success);
      const waitNode  = getNode(waitVn);
      waitNode.hook      = hookFn;
      waitNode.reactions = [{ code: 0, target: successVn }];
      return waitVn;
    }
    default:
      return undefined;
  }
}
