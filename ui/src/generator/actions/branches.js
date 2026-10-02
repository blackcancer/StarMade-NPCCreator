/**
 * @fileoverview Branch/check action generators.
 *
 * Turns Blockly check blocks into hook-backed THEN/ELSE Lua flows.
 * Modules follow the StarMade-DB documentation style: file purpose first,
 * section separators, and small generator functions with explicit dependencies.
 *
 * @author InitSysRev
 * @version 1.0.0
 */
import { createPositionHook, positionCoordinate } from '../../../../src/core/PositionHook.ts';
import { explicitResultReactions, makeResultNode } from '../../resultRoutes.js';
import { readTypedCondition } from '../typedConditions.js';
import { readBlockData } from '../helpers.js';
import { createDialogueConditionAuthoringHook } from '../../../../src/core/DialogueConditionAuthoring.ts';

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
export function genBranchAction(block, ctx) {
  const {
    getOptionalVarName,
    getOptionalVarExpression,
    sanitizeIdentPart,
    hashCode,
    buildConditionExpression,
    registerHook,
    makeNode,
    getNode,
    makeBranchAction,
    processActions,
  } = ctx;

  // The source importer explicitly preserves the previous profile. Newly
  // authored literal predicates use one verified, browser-independent compiler.
  const origins = { npc_check_credits: 'credits', npc_check_player_value: 'player-value', npc_check_flag: 'membership',
    npc_is_at_block: 'position', npc_if_condition: 'if', npc_check_inventory: 'inventory' };
  if (Object.hasOwn(origins, block.type) && readBlockData(block).conditionProfile !== 'legacy-v1') {
    const condition = readTypedCondition(block.type === 'npc_if_condition' ? block.getInputTargetBlock('COND') : block, ctx.state);
    if (condition !== null) {
      const definition = createDialogueConditionAuthoringHook(condition, origins[block.type], 'typedCondition_entry' + (ctx.state.nodeCounter + 1));
      const text = { credits: 'Checking credits...', 'player-value': 'Checking...', membership: 'Checking flag...', position: 'Checking position...', if: 'Checking...', inventory: 'Checking inventory...' }[origins[block.type]];
      return makeBranchAction(definition.funcName, definition.body, block, text,
        { parameterNames: definition.parameterNames, condition: definition.condition });
    }
  }

  switch (block.type) {
    case 'npc_check_credits': {
      const amount = getOptionalVarExpression(block, 'AMOUNT_VAR') || block.getFieldValue('AMOUNT');
      return makeBranchAction(`checkCreditsHook_${sanitizeIdentPart(amount)}`, [
        'local ps = dialogObject:getEntity()',
        'if ps ~= nil and ps:getCredits() >= ' + amount + ' then return 0 end',
        'return -1',
      ], block, 'Checking credits...');
    }
    case 'npc_check_player_value': {
      const valueType = block.getFieldValue('VALUE_TYPE');
      const op = block.getFieldValue('OP');
      const value = getOptionalVarExpression(block, 'VALUE_VAR') || block.getFieldValue('VALUE');
      const expr = buildConditionExpression({ type: 'npc_cond_player_value', getFieldValue: (n) => ({ VALUE_TYPE:valueType, OP:op, VALUE:value }[n]), getInputTargetBlock: () => null });
      return makeBranchAction(`checkValueHook_${valueType}_${String(op).replace(/\W/g,'_')}_${sanitizeIdentPart(value)}`,
        [`if ${expr} then return 0 end`, 'return -1'], block, 'Checking...');
    }
    case 'npc_check_flag': {
      const flag = block.getFieldValue('FLAG');
      const expect = block.getFieldValue('EXPECT') === 'true' ? 'true' : 'false';
      const expr = flag === 'creative'
        ? `(dialogObject:getEntity() ~= nil and dialogObject:getEntity():isCreativeModeEnabled() == ${expect})`
        : `(dialogObject:isConverationPartnerInTeam() == ${expect})`;
      return makeBranchAction(`checkFlagHook_${flag}_${expect}`, [`if ${expr} then return 0 end`, 'return -1'], block, 'Checking flag...');
    }
    case 'npc_check_custom_condition': {
      const expr = block.getFieldValue('EXPR') || 'false';
      return makeBranchAction(`customConditionHook_${Math.abs(hashCode(expr))}`, [`if (${expr}) then return 0 end`, 'return -1'], block, 'Checking...');
    }
    case 'npc_if_condition': {
      const expr = buildConditionExpression(block.getInputTargetBlock('COND'));
      return makeBranchAction(`ifConditionHook_${Math.abs(hashCode(expr))}`, [`if ${expr} then return 0 end`, 'return -1'], block, 'Checking...');
    }
    case 'npc_is_at_block': {
      const coordinates = ['X', 'Y', 'Z'].map(axis => positionCoordinate(block.getFieldValue(axis), getOptionalVarName(block, axis + '_VAR')));
      const success = block.getFieldValue('SUCCESS');
      const fail    = block.getFieldValue('FAIL');
      const definition = createPositionHook('isAtBlock', coordinates);
      const hookFn = definition.funcName;
      registerHook(hookFn, definition.body, { parameterNames: definition.parameterNames });
      const waitVn = makeResultNode(block, 'Checking position...', makeNode);
      const waitNode = getNode(waitVn);
      waitNode.hook = hookFn;
      waitNode.hookArguments = definition.params;
      waitNode.reactions = explicitResultReactions(block, waitVn, processActions) ?? [
        { code: 0, target: processActions(block, 'THEN', waitVn) || makeNode(success || 'You are here.') },
        { code: -1, target: processActions(block, 'ELSE', waitVn) || makeNode(fail || 'Not there yet.') },
      ];
      return waitVn;
    }
    default:
      return undefined;
  }
}
