/**
 * @fileoverview Quest action generators.
 *
 * Handles quest start, step, completion, failure and offer flows.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

import { readBlockData } from '../helpers.js';
import { QUEST_INVOCATION_BINDING, questIdentity, questInteger, questRewardAmounts } from '../../../../src/db/QuestEffects.ts';
import { createDialogueCampaignHook } from '../../../../src/core/DialogueCampaigns.ts';
import { makeResultNode, explicitResultReactions, isDialogueRootBlock } from '../../resultRoutes.js';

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
export function genQuestAction(block, ctx) {
  const { state: generatorState } = ctx;
  const {
    getOptionalVarName,
    sanitizeIdentPart,
    hashCode,
    luaStringLiteral,
    registerStorageHook,
    registerQuestAction,
    makeNode,
    getNode,
    makeStorageBranchAction: makeBranchAction,
    processActions,
    processActionBlock,
  } = ctx;
  const metadata = readBlockData(block);
  const registerChange = (name, id, action, step) => {
    const questId = questIdentity(id);
    const value = questInteger(step, 0, 2147483647);
    return registerQuestAction(name, action === 'fail' ? { kind: 'quest-fail', questId }
      : { kind: action === 'start' ? 'quest-start' : 'quest-set-step', questId, step: value });
  };

  switch (block.type) {
    case 'npc_campaign_transition': {
      // Incomplete disabled content belongs to the saved workspace draft, not
      // the executable dependency graph. Never admit its references or hook.
      if (ctx.disabled) return makeResultNode(block, 'Applying campaign transition...', makeNode);
      const hook = createDialogueCampaignHook({ kind: 'campaign-transition', questId: block.getFieldValue('QUEST_REF'), transitionId: block.getFieldValue('TRANSITION_REF') });
      ctx.registerHook(hook.funcName, hook.body, { parameterNames: hook.parameterNames });
      const root = isDialogueRootBlock(block);
      const wait = root ? makeNode(block.getFieldValue('TEXT'), Number(block.getFieldValue('MS')))
        : makeResultNode(block, 'Applying campaign transition...', makeNode), node = getNode(wait);
      if (root) generatorState.rootVar = wait;
      node.hook = hook.funcName; node.hookArguments = hook.params; node.action = hook.action;
      node.reactions = explicitResultReactions(block, wait, processActions) ?? [
        { code: 0, target: processActions(block, 'SUCCESS', wait) || makeNode('Campaign transition committed.') },
        { code: 1, target: processActions(block, 'FAIL', wait) || makeNode('Campaign transition refused.') },
      ];
      if (root) node.choices = ctx.processChoices(block, 'CHOICES', wait).map(choice => ({ ...choice,
        targetVarName: choice.targetVarName.startsWith('__BACK__') ? choice.targetVarName.slice(8) : choice.targetVarName }));
      return wait;
    }
    case 'npc_quest_offer_advanced': {
      generatorState.usesQuestTable = true;

      const questId     = questIdentity(block.getFieldValue('QUEST_ID'));
      const offerText   = block.getFieldValue('OFFER_TEXT')   ?? 'Will you take this mission?';
      const acceptLabel = block.getFieldValue('ACCEPT_LABEL') ?? 'Yes, I will do it!';
      const refuseLabel = block.getFieldValue('REFUSE_LABEL') ?? 'Not now.';
      const step        = block.getFieldValue('STEP') ?? 1;
      let checkHookFn = 'questOfferCheckHook_' + sanitizeIdentPart(questId);
      let startHookFn = 'questOfferStartHook_' + sanitizeIdentPart(questId);
      checkHookFn = registerQuestAction(checkHookFn, { kind: 'quest-offer-status', questId });
      if (block.graphStatus_ === true) {
        const checkVn = makeResultNode(block, 'Checking quest...', makeNode), checkNode = getNode(checkVn);
        checkNode.hook = checkHookFn;
        checkNode.reactions = [[0, 'OFFER'], [1, 'ALREADY_ACTIVE'], [2, 'ALREADY_COMPLETE']].map(([code, input]) => {
          const target = processActions(block, input, checkVn);
          if (!target) throw new Error('MISSING_QUEST_STATUS_ACTION: ' + code);
          return { code, target };
        });
        return checkVn;
      }
      startHookFn = registerChange(startHookFn, questId, 'start', step);
      const checkVn   = makeNode('Checking quest...');
      const checkNode = getNode(checkVn);
      const offerVn   = makeNode(offerText, metadata.offerNode?.ms ?? 2000, metadata.offerNode);
      const offerNode = getNode(offerVn);
      const waitVn    = makeNode(metadata.startNode?.text ?? 'Starting quest...', metadata.startNode?.ms ?? 2000, metadata.startNode);
      const waitNode  = getNode(waitVn);
      const activeVn  = processActions(block, 'ALREADY_ACTIVE', checkVn) || makeNode('You already have this quest active.');
      const completeVn = processActions(block, 'ALREADY_COMPLETE', checkVn) || makeNode('You have already completed this quest.');
      let acceptedVn, refusedVn;
      generatorState.menuStack.push(offerVn);
      try {
        acceptedVn = processActions(block, 'ACCEPTED', waitVn) || makeNode('Quest started. Good luck!');
        refusedVn = processActions(block, 'REFUSED', offerVn) || makeNode('Come back if you change your mind.');
      } finally { generatorState.menuStack.pop(); }
      checkNode.hook = checkHookFn;
      checkNode.reactions = [
        { code: 0, target: offerVn },
        { code: 1, target: activeVn },
        { code: 2, target: completeVn },
      ];
      waitNode.hook = startHookFn;
      waitNode.hookArguments = [QUEST_INVOCATION_BINDING];
      waitNode.reactions = [{ code: 0, target: acceptedVn }];
      offerNode.choices = [
        { label: acceptLabel, targetVarName: waitVn },
        { label: refuseLabel, targetVarName: refusedVn },
      ];
      return checkVn;
    }

    case 'npc_quest_start': {
      generatorState.usesQuestTable = true;

      const questId = block.getFieldValue('QUEST_ID');
      const step    = block.getFieldValue('STEP');
      let hookFn  = 'questStartHook_' + sanitizeIdentPart(questId);
      hookFn = registerChange(hookFn, questId, 'start', step);
      const waitVn   = makeNode('Starting quest...');
      const waitNode = getNode(waitVn);
      waitNode.hook  = hookFn;
      waitNode.hookArguments = [QUEST_INVOCATION_BINDING];
      const nextBlock = block.getNextBlock();
      const nextVn    = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
      waitNode.reactions = [{ code: 0, target: nextVn || makeNode('Quest started.') }];
      return waitVn;
    }

    case 'npc_quest_set_step': {
      generatorState.usesQuestTable = true;

      const questId = block.getFieldValue('QUEST_ID');
      const step    = block.getFieldValue('STEP');
      let hookFn  = 'questSetStepHook_' + sanitizeIdentPart(questId) + '_' + sanitizeIdentPart(step);
      hookFn = registerChange(hookFn, questId, 'step', step);
      const waitVn   = makeNode('Updating quest...');
      const waitNode = getNode(waitVn);
      waitNode.hook  = hookFn;
      waitNode.hookArguments = [QUEST_INVOCATION_BINDING];
      const nextBlock = block.getNextBlock();
      const nextVn    = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
      waitNode.reactions = [{ code: 0, target: nextVn || makeNode('Quest updated.') }];
      return waitVn;
    }

    case 'npc_quest_require_status': {
      generatorState.usesQuestTable = true;

      const questId = block.getFieldValue('QUEST_ID');
      const status  = block.getFieldValue('STATUS') || 'active';
      let hookFn  = 'questRequireStatusHook_' + sanitizeIdentPart(questId) + '_' + sanitizeIdentPart(status);
      return makeBranchAction(hookFn, [
        'local player = _playerKey(dialogObject)',
        'if _questStatus(player, ' + luaStringLiteral(questId) + ') == ' + luaStringLiteral(status) + ' then return 0 end',
        'return -1',
      ], block, 'Checking quest status...');
    }

    case 'npc_quest_require_step': {
      generatorState.usesQuestTable = true;

      const questId = block.getFieldValue('QUEST_ID');
      const op      = block.getFieldValue('OP') || '==';
      const step    = Number(block.getFieldValue('STEP') ?? 0);
      let hookFn  = 'questRequireStepHook_' + sanitizeIdentPart(questId) + '_' + String(op).replace(/\W/g, '_') + '_' + step;
      return makeBranchAction(hookFn, [
        'local player = _playerKey(dialogObject)',
        'if _questStep(player, ' + luaStringLiteral(questId) + ') ' + op + ' ' + step + ' then return 0 end',
        'return -1',
      ], block, 'Checking quest step...');
    }

    case 'npc_quest_objective': {

      const text = block.getFieldValue('TEXT') ?? 'Objective updated.';
      const objectiveVn = makeNode(text, metadata.nodeMs ?? 2000);
      const objectiveNode = getNode(objectiveVn);
      objectiveNode.objectiveQuestId = block.getFieldValue('QUEST_ID') ?? '';
      const nextBlock = block.getNextBlock();
      if (nextBlock) {
        generatorState.menuStack.push(objectiveVn);
        try {
          const nextVn = processActionBlock(nextBlock, objectiveVn);
          if (!nextVn) throw new Error('UNSUPPORTED_OBJECTIVE_CONTINUATION');
          objectiveNode.choices = [{ label: metadata.continueLabel ?? 'Continue.', targetVarName: nextVn,
            disabled: metadata.continueDisabled ?? false }];
        } finally { generatorState.menuStack.pop(); }
      }
      return objectiveVn;
    }

    case 'npc_quest_reward': {
      generatorState.usesQuestTable = true;
      generatorState.usesQuestEffects = true;
      const questId = questIdentity(block.getFieldValue('QUEST_ID'));
      const operationId = questIdentity(block.getFieldValue('OPERATION_ID'));
      const success    = block.getFieldValue('SUCCESS') || 'Reward received!';
      const { credits, item, count } = questRewardAmounts(block.getFieldValue('CREDITS') ?? 0,
        block.getFieldValue('ITEM') ?? 0, block.getFieldValue('COUNT') ?? 0);
      const npcId      = block.getFieldValue('NPC_ID') || '';
      const repDelta   = questInteger(block.getFieldValue('REP_DELTA') ?? 0, -2147483648, 2147483647);
      const flagName   = block.getFieldValue('FLAG_NAME') || '';
      const flagValue  = block.getFieldValue('FLAG_VALUE') ?? 'true';
      if (!['true', 'false'].includes(flagValue)) throw new Error('INVALID_QUEST_BOOLEAN');
      if (repDelta !== 0) {
        questIdentity(npcId);
        generatorState.usesReputation = true;
      }
      if (flagName) {
        questIdentity(flagName);
        generatorState.usesHsqlMemory = true;
      }
      const hookFn = registerQuestAction('questRewardHook_' + sanitizeIdentPart(questId) + '_' + sanitizeIdentPart(operationId),
        { kind: 'quest-reward', questId, operationId, credits, typeId: item, count,
          reputationNpcId: npcId, reputationDelta: repDelta, flagName, flagValue: flagValue === 'true' }, success);
      const waitVn   = makeNode('Giving reward...');
      const waitNode = getNode(waitVn);
      waitNode.hook  = hookFn;
      waitNode.hookArguments = [QUEST_INVOCATION_BINDING];
      const nextBlock = block.getNextBlock();
      const nextVn    = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
      waitNode.reactions = [{ code: 0, target: nextVn || makeNode(success) },
        { code: 1, target: processActions(block, 'FAIL', waitVn) || makeNode('Reward refused: make room in your inventory and try again. No reward was delivered.') }];
      return waitVn;
    }

    case 'npc_quest_complete': {
      generatorState.usesQuestTable = true;
      generatorState.usesQuestEffects = true;
      const questId = questIdentity(block.getFieldValue('QUEST_ID'));
      const { credits, item, count } = questRewardAmounts(block.getFieldValue('REWARD_CREDITS') ?? 0,
        block.getFieldValue('REWARD_ITEM') ?? 0, block.getFieldValue('REWARD_COUNT') ?? 0);
      let hookFn      = 'questCompleteHook_' + sanitizeIdentPart(questId);
      hookFn = registerQuestAction(hookFn, { kind: 'quest-complete', questId, credits, typeId: item, count });
      const waitVn   = makeNode('Completing quest...');
      const waitNode = getNode(waitVn);
      waitNode.hook  = hookFn;
      waitNode.hookArguments = [QUEST_INVOCATION_BINDING];
      const nextBlock = block.getNextBlock();
      const nextVn    = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
      waitNode.reactions = [{ code: 0, target: nextVn || makeNode('Quest complete!') },
        { code: 1, target: processActions(block, 'FAIL', waitVn) || makeNode('Quest not completed: reward refused. Make room in your inventory and try again.') }];
      return waitVn;
    }

    case 'npc_quest_fail': {
      generatorState.usesQuestTable = true;

      const questId = block.getFieldValue('QUEST_ID');
      let hookFn  = 'questFailHook_' + sanitizeIdentPart(questId);
      hookFn = registerChange(hookFn, questId, 'fail', 0);
      const waitVn   = makeNode('Updating quest...');
      const waitNode = getNode(waitVn);
      waitNode.hook  = hookFn;
      waitNode.hookArguments = [QUEST_INVOCATION_BINDING];
      const nextBlock = block.getNextBlock();
      const nextVn    = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
      waitNode.reactions = [{ code: 0, target: nextVn || makeNode('Quest failed.') }];
      return waitVn;
    }

    case 'npc_quest_offer': {
      generatorState.usesQuestTable = true;

      const questId     = block.getFieldValue('QUEST_ID');
      const offerText   = block.getFieldValue('OFFER_TEXT')   ?? 'Will you take this mission?';
      const acceptLabel = block.getFieldValue('ACCEPT_LABEL') ?? 'Yes, I will do it!';
      const refuseLabel = block.getFieldValue('REFUSE_LABEL') ?? 'Not now.';
      const step        = block.getFieldValue('STEP') ?? 1;
      let hookFn      = 'questOfferHook_' + sanitizeIdentPart(questId);
      hookFn = registerChange(hookFn, questId, 'start', step);
      const offerVn   = makeNode(offerText, metadata.offerNode?.ms ?? 2000, metadata.offerNode);
      const offerNode = getNode(offerVn);
      const waitVn    = makeNode(metadata.startNode?.text ?? 'Starting quest...', metadata.startNode?.ms ?? 2000, metadata.startNode);
      const waitNode  = getNode(waitVn);
      waitNode.hook   = hookFn;
      waitNode.hookArguments = [QUEST_INVOCATION_BINDING];
      let acceptedVn, refusedVn;
      generatorState.menuStack.push(offerVn);
      try {
        acceptedVn = processActions(block, 'ACCEPTED', waitVn) || makeNode('Quest started. Good luck!');
        refusedVn = processActions(block, 'REFUSED', offerVn) || makeNode('Come back if you change your mind.');
      } finally { generatorState.menuStack.pop(); }
      waitNode.reactions = [{ code: 0, target: acceptedVn }];
      offerNode.choices  = [
        { label: acceptLabel, targetVarName: waitVn },
        { label: refuseLabel, targetVarName: refusedVn },
      ];
      return offerVn;
    }
    default:
      return undefined;
  }
}
