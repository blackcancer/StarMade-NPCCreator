/**
 * @fileoverview Sequence and follow-up action generators.
 *
 * Handles auto sequences, polling waits and delayed follow-up hooks.
 * Modules follow the StarMade-DB documentation style: file purpose first,
 * section separators, and small generator functions with explicit dependencies.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

import { SEQUENCE_HOOK_MARKER, createResultTargetResolver } from '../../resultRoutes.js';
import { readBlockData } from '../helpers.js';
import { declaredCustomEffectFromBlock } from '../customEffects.js';
import { readTypedCondition } from '../typedConditions.js';
import { applyConditionDependencies } from '../conditions.js';
import { createDialogueWaitHook } from '../../../../src/core/DialogueWaitAuthoring.ts';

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
export function genSequenceAction(block, ctx) {
  const {
    sanitizeIdentPart,
    hashCode,
    buildConditionExpression,
    registerHook,
    makeNode,
    getNode,
    processActions,
    processActionBlock,
  } = ctx;

  switch (block.type) {
    case 'npc_auto_sequence': {
      const authoredName = block.getFieldValue('NAME');
      const name = sanitizeIdentPart(authoredName);
      const raw = String(block.getFieldValue('BODY') ?? '');
      const declared = declaredCustomEffectFromBlock(block, authoredName, raw, true);
      const body = /^[\s;]*$/.test(raw) ? 'return 0' : raw;
      const hookFn = declared ? declared.funcName : `sequenceHook_${name}`;
      const metadata = readBlockData(block);
      registerHook(hookFn, declared ? declared.body : [SEQUENCE_HOOK_MARKER, body],
        { parameterNames: declared ? declared.parameterNames : metadata.parameterNames });
      const waitVn = makeNode('...');
      const node = getNode(waitVn);
      node.hook = hookFn;
      node.hookArguments = declared ? declared.params : metadata.hookArguments ?? [];
      if (declared) node.customEffect = declared.customEffect;
      node.reactions = [{ code: 0, target: processActionBlock(block.getNextBlock(), waitVn) || makeNode('Done!') }];
      return waitVn;
    }
    case 'npc_wait_until': {
      const profile = block.getFieldValue('WAIT_PROFILE');
      if (profile !== undefined && profile !== null && profile !== '' && profile !== 'legacy-v1' && profile !== 'bounded-v1') {
        throw new Error('INVALID_WAIT_AUTHORING_PROFILE');
      }
      if (profile === 'bounded-v1') {
        const child = block.getInputTargetBlock('COND');
        if (!child) throw new Error('WAIT_CONDITION_REQUIRED');
        const condition = readTypedCondition(child, ctx.state);
        if (!condition) throw new Error('UNSUPPORTED_WAIT_CONDITION');
        const milliseconds = value => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
        const definition = createDialogueWaitHook({ condition, intervalMs: milliseconds(block.getFieldValue('INTERVAL_MS')),
          timeoutMs: milliseconds(block.getFieldValue('TIMEOUT_MS')), profile: 'native-conversation/v1', cancellation: 'owner-or-explicit' });
        applyConditionDependencies(ctx.state, condition);
        registerHook(definition.funcName, definition.body, { parameterNames: definition.parameterNames });
        const waitVn = makeNode(block.getFieldValue('WAIT') || 'Please wait...', 0);
        const node = getNode(waitVn);
        node.hook = definition.funcName; node.hookArguments = definition.params; node.wait = definition.wait;
        const resolve = createResultTargetResolver(block, waitVn, processActions);
        node.reactions = [['DONE', 'Done!'], ['TIMEOUT', 'Wait timed out.'],
          ['FAILURE', 'Wait failed.'], ['CANCELLED', 'Wait cancelled.']]
          .map(([socket, fallback], code) => ({ code, target: resolve(code, socket) || makeNode(fallback) }));
        return waitVn;
      }
      const expr = buildConditionExpression(block.getInputTargetBlock('COND'));
      const hookFn = `waitUntilHook_${Math.abs(hashCode(expr))}`;
      registerHook(hookFn, [`local _c = ${expr}`, 'if _c then return 0 end', 'return -1']);
      const waitVn = makeNode(block.getFieldValue('WAIT') || 'Please wait...');
      const node = getNode(waitVn);
      node.hook = hookFn;
      node._unqualifiedPolling = true;
      node.reactions = [
        { code: 0,  target: processActions(block, 'DONE', waitVn) || makeNode('Done!') },
        { code: -1, target: waitVn },
      ];
      return waitVn;
    }
    case 'npc_delayed_followup': {
      const condBlock    = block.getInputTargetBlock('CONDITION');
      const condExpr     = buildConditionExpression(condBlock);
      const followupHook = block.getFieldValue('FOLLOWUP_HOOK');
      const followupBody = block.getFieldValue('FOLLOWUP_BODY');
      const condHookFn   = `delayedCondHook_${Math.abs(hashCode(condExpr))}`;
      registerHook(condHookFn, [
        `local _c = ${condExpr}`,
        `return not not _c`,
      ]);
      registerHook(followupHook, [followupBody]);
      const waitVn   = makeNode('...');
      const waitNode = getNode(waitVn);
      waitNode._delayedFollowup = { condHookFn, followupHook };
      const nextBlock = block.getNextBlock();
      const nextVn    = nextBlock ? processActionBlock(nextBlock, waitVn) : null;
      waitNode.reactions = [{ code: 0, target: nextVn || makeNode('Done.') }];
      return waitVn;
    }
    default:
      return undefined;
  }
}
