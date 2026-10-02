/**
 * @fileoverview Cooldown action generators.
 *
 * Handles cooldown mutation, display and branch checks.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

import { createDialogueJournaledAuthoringHook } from '../../../../src/core/DialogueJournaledAuthoring.ts';
import { cooldownMilliseconds } from '../persistentMutations.js';
import { persistentNumber } from '../persistentConditions.js';
import { explicitResultReactions, makeResultNode } from '../../resultRoutes.js';
import { t } from '../../i18n.js';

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
export function genCooldownAction(block, ctx) {
  const {
    getOptionalVarName,
    sanitizeIdentPart,
    hashCode,
    luaStringLiteral,
    registerStorageHook,
    makeNode,
    getNode,
    makeLiveValueAction,
    makeStorageBranchAction: makeBranchAction,
    processActions,
    processActionBlock,
    continueAction,
  } = ctx;

  switch (block.type) {
    case 'npc_daily_reward': {
      const definition = createDialogueJournaledAuthoringHook({ kind: 'daily-reward',
        actionId: block.getFieldValue('ACTION_ID'), credits: persistentNumber(block.getFieldValue('CREDITS')),
        durationMs: cooldownMilliseconds(block.getFieldValue('DURATION_SEC')) }, 'visual');
      ctx.state.usesDailyRewards = true;
      const hook = registerStorageHook('dailyRewardHook', definition.body, { action: definition.action });
      const wait = makeResultNode(block, t('Processing...'), makeNode), node = getNode(wait);
      node.hook = hook; node.hookArguments = definition.params; node.action = definition.action;
      node.reactions = explicitResultReactions(block, wait, processActions) ?? [
        { code: 0, target: processActions(block, 'SUCCESS', wait) || makeNode(t('Reward received!')) },
        { code: 1, target: processActions(block, 'FAIL', wait) || makeNode(t('On cooldown.')) },
      ];
      return wait;
    }
    case 'npc_cooldown_set': {

      const actionId = block.getFieldValue('ACTION_ID');
      const durMs    = Number(block.getFieldValue('DURATION_SEC') ?? 86400) * 1000;
      let hookFn   = 'cooldownSetHook_' + sanitizeIdentPart(actionId);
      hookFn = registerStorageHook(hookFn, ['local player = _playerKey(dialogObject)', '_cooldownSet(player, ' + luaStringLiteral(actionId) + ', ' + durMs + ')', 'return 0']);
      const waitVn = makeNode('Starting cooldown...');
      const n = getNode(waitVn); n.hook = hookFn;
      const nextBlock = block.getNextBlock();
      const nextVn    = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
      n.reactions = [{ code: 0, target: nextVn || makeNode('Cooldown started.') }];
      return waitVn;
    }

    case 'npc_check_cooldown': {
      const actionId = block.getFieldValue('ACTION_ID');
      const state    = block.getFieldValue('STATE') || 'expired';
      let hookFn   = `checkCooldownHook_${sanitizeIdentPart(actionId)}_${state}`;
      const cond     = state === 'expired'
        ? `not _cooldownActive(player, ${luaStringLiteral(actionId)})`
        : `_cooldownActive(player, ${luaStringLiteral(actionId)})`;
      return makeBranchAction(hookFn, [
        `local player = _playerKey(dialogObject)`,
        `if ${cond} then return 0 end`,
        `return -1`,
      ], block, 'Checking cooldown...');
    }

    case 'npc_get_cooldown_remaining': {
      return makeLiveValueAction(block);
    }

    case 'npc_cooldown_clear': {
      const actionId = block.getFieldValue('ACTION_ID');
      const success  = block.getFieldValue('SUCCESS') || 'Cooldown cleared.';
      let hookFn   = `cooldownClearHook_${sanitizeIdentPart(actionId)}`;
      hookFn = registerStorageHook(hookFn, [
        `local player = _playerKey(dialogObject)`,
        `_cooldownClear(player, ${luaStringLiteral(actionId)})`,
        `return 0`,
      ]);
      const waitVn    = makeNode('Clearing cooldown...');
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
