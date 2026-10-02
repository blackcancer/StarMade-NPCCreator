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
import { creditAmount, createCreditHook } from '../../../../src/core/CreditHook.ts';
import { blockGrantField, createBlockGrantHook } from '../../../../src/core/BlockGrantHook.ts';
import { ITEM_METHODS, createPricedHook, createMetaItemHook, itemNumberField } from '../../../../src/core/NativeItemHook.ts';

import { explicitResultReactions, makeResultNode } from '../../resultRoutes.js';
import { QUEST_INVOCATION_BINDING, questIdentity, questInteger } from '../../../../src/db/QuestEffects.ts';
import { createDialogueCommunicationHook } from '../../../../src/core/DialogueCommunication.ts';
import { readBlockData } from '../helpers.js';
import { createDialogueWithdrawalHook } from '../../../../src/core/DialogueInventory.ts';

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
  const { state: generatorState } = ctx;
  const {
    getOptionalVarName,
    sanitizeIdentPart,
    hashCode,
    luaStringLiteral,
    registerHook,
    registerStorageHook,
    registerQuestAction,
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
      if (definition.action) node.action = definition.action;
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
      if (definition.action) node.action = definition.action;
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
      node.action = definition.action;
      node.reactions = explicitResultReactions(block, waitVn, processActions) ?? [
        { code: 0,  target: processActions(block, 'GIVEN',      waitVn) || makeNode('Here you go!') },
        { code: -1, target: processActions(block, 'NO_CREDITS', waitVn) || makeNode("You don't have enough money!") },
        { code: -2, target: processActions(block, 'INV_FULL',   waitVn) || makeNode('Your inventory is full!') },
      ];
      return waitVn;
    }
    case 'npc_give_credits': {
      const amount = creditAmount(block.getFieldValue('AMOUNT') ?? 0);
      const definition = createCreditHook(amount);
      const hookFn = definition.funcName;
      registerHook(hookFn, definition.body);
      const waitVn   = makeResultNode(block, amount >= 0 ? 'Transferring credits...' : 'Charging credits...', makeNode);
      const waitNode = getNode(waitVn);
      waitNode.hook  = hookFn;
      waitNode.action = definition.action;
      const exact = explicitResultReactions(block, waitVn, processActions);
      if (exact !== undefined) waitNode.reactions = exact;
      else {
        const nextBlock = block.getNextBlock();
        const nextVn = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
        waitNode.reactions = [
          { code: 0, target: nextVn || makeNode(amount >= 0 ? 'Credits transferred.' : 'Charged.') },
          { code: -1, target: makeNode('Credit transfer refused: player unavailable or insufficient funds.') },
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
      const itemType = blockGrantField(block.getFieldValue('ITEM_TYPE'), 'TYPE');
      const count = blockGrantField(block.getFieldValue('COUNT'), 'COUNT');
      const questId = block.getFieldValue('QUEST_ID') ?? '';
      const standalone = questId === '' && readBlockData(block).inventoryProfile !== 'legacy-v1'
        ? createDialogueWithdrawalHook({ kind: 'withdraw-blocks', typeId: itemType, count }) : null;
      let hookFn = `takeItemHook_${itemType}_${count}`;
      if (questId !== '') {
        generatorState.usesQuestTable = true;
        generatorState.usesQuestEffects = true;
        hookFn = registerQuestAction('questTakeHook_' + sanitizeIdentPart(questIdentity(questId)), {
          kind: 'quest-handover', questId, operationId: questIdentity(block.getFieldValue('OPERATION_ID')),
          typeId: itemType, count, nextStep: questInteger(block.getFieldValue('STEP'), 1, 2147483647),
        });
      } else registerHook(hookFn, standalone ? standalone.body : [
        `local inv = dialogObject:getEntity():getInventory()`,
        `if inv == nil then return -1 end`,
        `local total = inv:getOverallQuantity(${itemType})`,
        `if total < ${count} then return -1 end`,
        `local changed = luajava.newInstance("it.unimi.dsi.fastutil.ints.IntOpenHashSet")`,
        `inv:decreaseBatch(${itemType}, ${count}, changed)`,
        `if inv:getOverallQuantity(${itemType}) ~= total - ${count} then error("ITEM_WITHDRAWAL_UNCONFIRMED", 0) end`,
        `inv:sendInventoryModification(changed)`,
        `return 0`,
      ], { parameterNames: standalone?.parameterNames });
      const waitVn    = makeResultNode(block, 'Collecting item...', makeNode);
      const waitNode  = getNode(waitVn);
      waitNode.hook = hookFn;
      if (questId !== '') waitNode.hookArguments = [QUEST_INVOCATION_BINDING];
      if (standalone) waitNode.action = standalone.action;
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
      const legacy = readBlockData(block).communicationProfile === 'legacy-v1';
      const definition = legacy ? null : createDialogueCommunicationHook({ kind: 'hud-message', text, messageType: msgType });
      registerHook(hookFn, definition ? definition.body : [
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
      if (definition) waitNode.action = definition.action;
      const nextBlock = block.getNextBlock();
      const nextVn = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
      if (nextBlock && !nextVn) throw new Error('Unsupported notification continuation');
      waitNode.reactions = explicitResultReactions(block, waitVn, processActions) ?? [{ code: 0, target: nextVn || makeNode('Message processed.') }];
      return waitVn;
    }
    default:
      return undefined;
  }
}
