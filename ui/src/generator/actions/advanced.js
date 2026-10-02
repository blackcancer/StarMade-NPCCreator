/**
 * @fileoverview Advanced action generators.
 *
 * Handles player info, raw custom hooks and conversation state actions.
 *
 * @author InitSysRev
 * @version 1.0.0
 */
import { readBlockData } from '../helpers.js';
import { CUSTOM_HOOK_MARKER, explicitResultReactions } from '../../resultRoutes.js';
import { declaredCustomEffectFromBlock } from '../customEffects.js';
import { createDialogueCommunicationHook } from '../../../../src/core/DialogueCommunication.ts';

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
export function genAdvancedAction(block, ctx) {
  const {
    getOptionalVarName,
    sanitizeIdentPart,
    hashCode,
    luaStringLiteral,
    registerHook,
    makeNode,
    getNode,
    makeLiveValueAction,
    makeBranchAction,
    processActions,
    processActionBlock,
  } = ctx;

  switch (block.type) {
    case 'npc_get_info': {
      return makeLiveValueAction(block);
    }

    case 'npc_custom_hook': {

      const name = block.getFieldValue('NAME');
      const body = block.getFieldValue('BODY');
      const metadata = readBlockData(block);
      const declared = declaredCustomEffectFromBlock(block, name, body);
      registerHook(name, declared ? declared.body : [CUSTOM_HOOK_MARKER, body],
        { parameterNames: declared ? declared.parameterNames : metadata.parameterNames });
      const waitVn = makeNode(metadata.waitText ?? 'Please wait...', metadata.waitMs ?? 2000);
      const n = getNode(waitVn); n.hook = name;
      n.hookArguments = declared ? declared.params : metadata.hookArguments ?? [];
      if (declared) n.customEffect = declared.customEffect;
      n.reactions = explicitResultReactions(block, waitVn, processActions) ?? [
        { code:  0, target: processActions(block, 'SUCCESS', waitVn) || makeNode('Done!') },
        { code: -1, target: processActions(block, 'FAIL',    waitVn) || makeNode('Something went wrong.') },
      ];
      if (declared) {
        const expected = declared.customEffect.contract.results.map(result => result.code);
        const codes = n.reactions.map(reaction => reaction.code);
        if (expected.some(code => !codes.includes(code)) || codes.some(code => !expected.includes(code))) throw new Error('INCOMPLETE_CUSTOM_RESULTS');
      }
      return waitVn;
    }

    case 'npc_set_conv_state': {
      const state  = block.getFieldValue('STATE');
      const hookFn = `setConvStateHook_${sanitizeIdentPart(state)}`;
      const legacy = readBlockData(block).communicationProfile === 'legacy-v1';
      const definition = legacy ? null : createDialogueCommunicationHook({ kind: 'set-conversation-state', state });
      registerHook(hookFn, definition ? definition.body : [
        `return dialogObject:setConversationState(${luaStringLiteral(state)});`,
      ]);
      const waitVn   = makeNode('...');
      const waitNode = getNode(waitVn);
      waitNode.hook  = hookFn;
      if (definition) waitNode.action = definition.action;
      const nextBlock = block.getNextBlock();
      const nextVn    = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
      const exact = explicitResultReactions(block, waitVn, processActions);
      if (exact) waitNode.reactions = exact;
      else {
        waitNode.reactions = [{ code: 0, target: nextVn || makeNode('State set.') }];
        if (!legacy) waitNode.reactions.push({ code: -1, target: makeNode('Could not set state.') });
      }
      return waitVn;
    }
    default:
      return undefined;
  }
}
