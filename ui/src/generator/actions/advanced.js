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
import { createDialogueCustomEffectHook } from '../../../../src/core/DialogueCustomEffects.ts';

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
      // Opt-in declarations are supplied by an owned project/tooling adapter.
      // Existing raw hooks acquire no inferred effect metadata on import.
      const declared = metadata.customEffect === undefined ? null : createDialogueCustomEffectHook(metadata.customEffect);
      if (declared && (name !== declared.funcName || body !== declared.customEffect.body.join('\n')
          || (metadata.parameterNames !== undefined && JSON.stringify(metadata.parameterNames) !== JSON.stringify(declared.parameterNames))
          || (metadata.hookArguments !== undefined && JSON.stringify(metadata.hookArguments) !== JSON.stringify(declared.params)))) {
        throw new Error('INVALID_DECLARED_CUSTOM_EFFECT_SOURCE');
      }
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
      registerHook(hookFn, [
        `return dialogObject:setConversationState(${luaStringLiteral(state)});`,
      ]);
      const waitVn   = makeNode('...');
      const waitNode = getNode(waitVn);
      waitNode.hook  = hookFn;
      const nextBlock = block.getNextBlock();
      const nextVn    = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
      waitNode.reactions = [{ code: 0, target: nextVn || makeNode('State set.') }];
      return waitVn;
    }
    default:
      return undefined;
  }
}
