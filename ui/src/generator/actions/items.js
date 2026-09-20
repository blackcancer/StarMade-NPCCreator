/**
 * @fileoverview Item, credit, inventory and HUD action generators.
 *
 * Handles inventory, shop, credit, meta item and server message actions.
 * Modules follow the StarMade-DB documentation style: file purpose first,
 * section separators, and small generator functions with explicit dependencies.
 *
 * @author InitSysRev
 * @version 1.0.0
 */
import { textExpr } from '../helpers.js';
import { blockGrantField, createBlockGrantHook } from '../../../../src/core/BlockGrantHook.ts';
import { ITEM_METHODS, createPricedHook, createMetaItemHook, itemNumberField } from '../../../../src/core/NativeItemHook.ts';

import { explicitResultReactions, makeResultNode } from '../../resultRoutes.js';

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
export function genItemAction(block, ctx) {
  const {
    getOptionalVarName,
    sanitizeIdentPart,
    hashCode,
    luaStringLiteral,
    registerHook,
    makeNode,
    getNode,
    makeBranchAction,
    processActions,
    processActionBlock,
  } = ctx;

  switch (block.type) {
    case 'npc_sell_item': {
      const item    = block.getFieldValue('ITEM');
      if (!Object.hasOwn(ITEM_METHODS, item)) throw new Error('Unknown sellable item: ' + item);
      const variable = getOptionalVarName(block, 'PRICE_VAR');
      const definition = createPricedHook(ITEM_METHODS[item], variable ? 0 : itemNumberField(block.getFieldValue('PRICE'), 'COST'), variable);
      registerHook(definition.funcName, definition.body, { parameterNames: definition.parameterNames });
      const waitVn = makeResultNode(block, 'Please wait...', makeNode);
      const node   = getNode(waitVn);
      node.hook    = definition.funcName;
      node.hookArguments = definition.params;
      node.reactions = explicitResultReactions(block, waitVn, processActions) ?? [
        { code:  0, target: processActions(block, 'SOLD',       waitVn) || makeNode('Thank you!') },
        { code: -1, target: processActions(block, 'NO_CREDITS', waitVn) || makeNode("You don't have enough money!") },
        { code: -2, target: processActions(block, 'INV_FULL',   waitVn) || makeNode('Sorry, your inventory is full!') },
      ];
      return waitVn;
    }
    case 'npc_give_type': {
      if (block.getInputTargetBlock('NO_CREDITS')) {
        throw new Error('LEGACY_GIVE_TYPE_CREDITS_BRANCH: Native free grants have no credit result; move the intended failure action to Inventory full.');
      }
      const typeId = blockGrantField(block.getFieldValue('TYPE_ID'), 'TYPE');
      const variable = getOptionalVarName(block, 'COUNT_VAR');
      const count = variable ? 1 : blockGrantField(block.getFieldValue('COUNT'), 'COUNT');
      const definition = createBlockGrantHook(typeId, count, variable);
      registerHook(definition.funcName, definition.body, { parameterNames: definition.parameterNames });
      const waitVn = makeResultNode(block, 'Please wait...', makeNode);
      const node   = getNode(waitVn);
      node.hook    = definition.funcName;
      node.hookArguments = definition.params;
      node.reactions = explicitResultReactions(block, waitVn, processActions) ?? [
        { code:  0, target: processActions(block, 'GIVEN',      waitVn) || makeNode('Here you go!') },
        { code: -1, target: processActions(block, 'INV_FULL',   waitVn) || makeNode('Your inventory is full!') },
      ];
      return waitVn;
    }
    case 'npc_give_meta_item': {
      const metaType = block.getFieldValue('META_TYPE');
      const subType  = itemNumberField(block.getFieldValue('SUB_TYPE'), 'SUBTYPE');
      const cost     = itemNumberField(block.getFieldValue('COST'), 'COST');
      const definition = createMetaItemHook(metaType, subType, cost);
      registerHook(definition.funcName, definition.body, { parameterNames: definition.parameterNames });
      const waitVn = makeResultNode(block, 'Please wait...', makeNode);
      const node = getNode(waitVn);
      node.hook = definition.funcName;
      node.hookArguments = definition.params;
      node.reactions = explicitResultReactions(block, waitVn, processActions) ?? [
        { code: 0,  target: processActions(block, 'GIVEN',      waitVn) || makeNode('Here you go!') },
        { code: -1, target: processActions(block, 'NO_CREDITS', waitVn) || makeNode("You don't have enough money!") },
        { code: -2, target: processActions(block, 'INV_FULL',   waitVn) || makeNode('Your inventory is full!') },
      ];
      return waitVn;
    }
    case 'npc_give_credits': {
      const amount  = Number(block.getFieldValue('AMOUNT') || 0);
      const hookFn  = 'giveCreditsHook_' + (amount < 0 ? 'n' + Math.abs(amount) : amount);
      registerHook(hookFn, [
        'local ps = dialogObject:getEntity()',
        'if ps == nil then return -1 end',
        'ps:setCredits(ps:getCredits() + ' + amount + ')',
        'return 0',
      ]);
      const waitVn   = makeResultNode(block, amount >= 0 ? 'Transferring credits...' : 'Charging credits...', makeNode);
      const waitNode = getNode(waitVn);
      waitNode.hook  = hookFn;
      const exact = explicitResultReactions(block, waitVn, processActions);
      if (exact !== undefined) waitNode.reactions = exact;
      else {
        const nextBlock = block.getNextBlock();
        const nextVn = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
        waitNode.reactions = [
          { code: 0, target: nextVn || makeNode(amount >= 0 ? 'Credits transferred.' : 'Charged.') },
          { code: -1, target: makeNode('Error: player not found.') },
        ];
      }
      return waitVn;
    }
    case 'npc_check_inventory': {
      const itemType = Number(block.getFieldValue('ITEM_TYPE') || 0);
      const count    = Number(block.getFieldValue('COUNT')     || 1);
      const hookFn   = `checkInvHook_${itemType}_${count}`;
      return makeBranchAction(hookFn, [
        `local inv = dialogObject:getEntity():getInventory()`,
        `if inv == nil then return -1 end`,
        `local total = 0`,
        `for i = 0, inv:getActiveSlotsMax() - 1 do`,
        `  if inv:getType(i) == ${itemType} then`,
        `    total = total + inv:getCount(i, ${itemType})`,
        `  end`,
        `end`,
        `if total >= ${count} then return 0 end`,
        `return -1`,
      ], block, 'Checking inventory...');
    }
    case 'npc_take_item': {
      const itemType = Number(block.getFieldValue('ITEM_TYPE') || 0);
      const count    = Number(block.getFieldValue('COUNT')     || 1);
      const hookFn   = `takeItemHook_${itemType}_${count}`;
      registerHook(hookFn, [
        `local inv = dialogObject:getEntity():getInventory()`,
        `if inv == nil then return -1 end`,
        `local total = 0`,
        `for i = 0, inv:getActiveSlotsMax() - 1 do`,
        `  if inv:getType(i) == ${itemType} then`,
        `    total = total + inv:getCount(i, ${itemType})`,
        `  end`,
        `end`,
        `if total < ${count} then return -1 end`,
        `local rem = ${count}`,
        `for i = 0, inv:getActiveSlotsMax() - 1 do`,
        `  if rem <= 0 then break end`,
        `  if inv:getType(i) == ${itemType} then`,
        `    local c = inv:getCount(i, ${itemType})`,
        `    if c <= rem then`,
        `      inv:decrementOrUpdateSlot(i, ${itemType}, c, true)`,
        `      rem = rem - c`,
        `    else`,
        `      inv:decrementOrUpdateSlot(i, ${itemType}, rem, true)`,
        `      rem = 0`,
        `    end`,
        `  end`,
        `end`,
        `return 0`,
      ]);
      const waitVn    = makeResultNode(block, 'Collecting item...', makeNode);
      const waitNode  = getNode(waitVn);
      waitNode.hook = hookFn;
      waitNode.reactions = explicitResultReactions(block, waitVn, processActions) ?? [
        { code:  0, target: processActions(block, 'THEN', waitVn) || makeNode('Done.') },
        { code: -1, target: processActions(block, 'ELSE', waitVn) || makeNode('Not found.') },
      ];
      return waitVn;
    }
    case 'npc_send_message': {
      const msgType = block.getFieldValue('TYPE') || 'info';
      const text    = block.getFieldValue('TEXT') ?? 'Quest updated!';
      const hookFn  = `sendMsgHook_${Math.abs(hashCode(text + msgType))}`;
      const typeMap = { simple: 0, info: 1, warn: 2, error: 3 };
      if (!Object.hasOwn(typeMap, msgType)) throw new Error('Unsupported server message type: ' + msgType);
      const typeCode = typeMap[msgType];
      registerHook(hookFn, [
        `local ps = dialogObject:getEntity()`,
        `if ps ~= nil then`,
        `  local message = luajava.newInstance("org.schema.schine.network.server.ServerMessage",`,
        `    ${textExpr(text)}, ${typeCode})`,
        `  message.receiverPlayerId = ps:getId()`,
        `  ps:sendServerMessage(message)`,
        `end`,
        `return 0`,
      ]);
      const waitVn   = makeNode('Sending message...');
      const waitNode = getNode(waitVn);
      waitNode.hook  = hookFn;
      const nextBlock = block.getNextBlock();
      const nextVn = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
      if (nextBlock && !nextVn) throw new Error('Unsupported notification continuation');
      waitNode.reactions = [{ code: 0, target: nextVn || makeNode('Message processed.') }];
      return waitVn;
    }
    default:
      return undefined;
  }
}
