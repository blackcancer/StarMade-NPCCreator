/**
 * @fileoverview Dialog action generators.
 *
 * Handles root greetings, text nodes, menus and confirmation prompts. The helper
 * implementations still live in core.js while the central dispatch is being
 * reduced.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

// =============================================================================
// ACTION GENERATOR
// =============================================================================

import { readBlockData } from '../helpers.js';

/**
 * Try to generate Lua state for a dialog block.
 *
 * @param {Object} block Blockly block instance.
 * @param {Object} ctx Explicit generator dependencies from core.js.
 * @returns {string|undefined} Root node variable name when handled; undefined otherwise.
 */
export function genDialogAction(block, ctx) {
  const {
    makeNode,
    getNode,
    processChoices,
    processActionBlock,
    processGreeting,
    processCondGreeting,
    genSayValue,
    genConfirm,
  } = ctx;

  switch (block.type) {
    case 'npc_graph_root': {
      const child = block.getInputTargetBlock('ENTRY');
      if (!child) throw new Error('MISSING_GRAPH_ROOT');
      const result = processActionBlock(child, null);
      if (!result) throw new Error('UNSUPPORTED_GRAPH_ROOT');
      ctx.state.rootVar = result;
      return result;
    }
    case 'npc_graph_node': {
      const vn = makeNode(block.getFieldValue('TEXT'), Number(block.getFieldValue('MS') ?? 2000));
      const node = getNode(vn);
      const metadata = readBlockData(block);
      if (metadata.menuKind !== undefined) node.menuKind = metadata.menuKind;
      if (metadata.objectiveQuestId !== undefined) node.objectiveQuestId = metadata.objectiveQuestId;
      const choices = processChoices(block, 'CHOICES', vn);
      node.choices.push(...choices.map(choice => ({ ...choice, targetVarName: choice.targetVarName?.startsWith('__BACK__')
        ? choice.targetVarName.slice(8) : choice.targetVarName })));
      return vn;
    }
    case 'npc_greeting': {
      return processGreeting(block);
    }
    case 'npc_cond_greeting': {
      return processCondGreeting(block);
    }
    case 'npc_say': {
      const text = block.getFieldValue('TEXT');
      const ms   = Number(block.getFieldValue('MS') ?? 2000);
      const vn   = makeNode(text, ms);
      const nextBlock = block.getNextBlock();
      if (nextBlock) {
        const node = getNode(vn);
        const nextVn = processActionBlock(nextBlock, vn);
        if (nextVn) {
          node.menuKind = 'npc_say';
          node.choices.push({ label: 'Continue', targetVarName: nextVn });
          if (!node.disabled && getNode(nextVn).disabled) throw new Error('Disabled speech continuation target');
        }
      }
      return vn;
    }
    case 'npc_say_menu': {
      const text = block.getFieldValue('TEXT');
      const ms   = Number(block.getFieldValue('MS') ?? 2000);
      const vn   = makeNode(text, ms);
      const node = getNode(vn);
      node.menuKind = 'npc_say_menu';
      const choices = processChoices(block, 'CHOICES', vn);
      for (const c of choices) {
        node.choices.push({
          label: c.label,
          targetVarName: c.targetVarName?.startsWith('__BACK__') ? c.targetVarName.slice(8) : c.targetVarName,
          disabled: c.disabled,
          ...(c.blockId === undefined ? {} : { blockId: c.blockId }),
        });
      }
      return vn;
    }
    case 'npc_say_value': {
      return genSayValue(block);
    }
    case 'npc_confirm': {
      return genConfirm(block);
    }
    default:
      return undefined;
  }
}
