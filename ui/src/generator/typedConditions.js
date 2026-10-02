/** @fileoverview Bounded Blockly-to-condition data adapter; no source evaluation. */
import { decodeDialogueCondition, DIALOGUE_CONDITION_LIMITS } from '../../../src/core/DialogueConditions.ts';
import { readPersistentConditionBlock, persistentConditionBlock } from './persistentConditions.js';

/** Keep unsupported variables/custom/DB conditions on their explicit legacy path. */
export function readTypedCondition(block, state) {
  let count = 0;
  const number = value => typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value;
  const boolean = value => value === 'true' ? true : value === 'false' ? false : value;
  const visit = (current, depth) => {
    if (depth > DIALOGUE_CONDITION_LIMITS.depth || ++count > DIALOGUE_CONDITION_LIMITS.nodes) {
      throw new Error('TYPED_CONDITION_TREE_LIMIT');
    }
    if (!current) return { kind: 'constant', value: false };
    state.visitedBlocks.add(current);
    const field = name => current.getFieldValue(name);
    const connected = name => current.getInputTargetBlock(name);
    let value;
    switch (current.type) {
      case 'npc_cond_custom': {
        const literal = field('EXPR');
        if (literal !== 'true' && literal !== 'false') return null;
        value = { kind: 'constant', value: literal === 'true' }; break;
      }
      case 'npc_check_credits':
        if (connected('AMOUNT_VAR')) return null;
        value = { kind: 'credits', operator: '>=', amount: number(field('AMOUNT')) }; break;
      case 'npc_check_player_value': case 'npc_cond_player_value':
        if (field('VALUE_TYPE') !== 'credits' || connected('VALUE_VAR')) return null;
        value = { kind: 'credits', operator: field('OP'), amount: number(field('VALUE')) }; break;
      case 'npc_check_flag': case 'npc_cond_flag':
        if (field('FLAG') !== 'inTeam') return null;
        value = { kind: 'in-team', expected: boolean(field('EXPECT')) }; break;
      case 'npc_is_at_block': case 'npc_cond_is_at_block':
        if (connected('X_VAR') || connected('Y_VAR') || connected('Z_VAR')) return null;
        value = { kind: 'at-block', x: number(field('X')), y: number(field('Y')), z: number(field('Z')) }; break;
      case 'npc_cond_not': {
        const operand = visit(connected('COND'), depth + 1);
        if (operand === null) return null;
        value = { kind: 'not', operand }; break;
      }
      case 'npc_cond_and': case 'npc_cond_or': {
        const a = visit(connected('A'), depth + 1), b = visit(connected('B'), depth + 1);
        if (a === null || b === null) return null;
        value = { kind: current.type === 'npc_cond_and' ? 'all' : 'any', operands: [a, b] }; break;
      }
      default:
        value = readPersistentConditionBlock(current);
        if (value === null) return null;
    }
    const decoded = decodeDialogueCondition(value);
    if (decoded.condition === null) {
      const error = new Error('INVALID_TYPED_CONDITION: ' + JSON.stringify(decoded.diagnostics));
      error.blockId = current.id ?? null;
      error.diagnostics = decoded.diagnostics;
      throw error;
    }
    return decoded.condition;
  };
  return visit(block, 1);
}

/** Serialize only exact editor shapes; never silently regroup a semantic tree. */
export function typedConditionBlock(condition) {
  switch (condition.kind) {
    case 'constant': return { type: 'npc_cond_custom', fields: { EXPR: String(condition.value) } };
    case 'credits': return { type: 'npc_cond_player_value', fields: { VALUE_TYPE: 'credits', OP: condition.operator, VALUE: condition.amount } };
    case 'in-team': return { type: 'npc_cond_flag', fields: { FLAG: 'inTeam', EXPECT: String(condition.expected) } };
    case 'at-block': return { type: 'npc_cond_is_at_block', fields: { X: condition.x, Y: condition.y, Z: condition.z } };
    case 'persistent': return persistentConditionBlock(condition);
    case 'not': return { type: 'npc_cond_not', inputs: { COND: { block: typedConditionBlock(condition.operand) } } };
    case 'all': case 'any': {
      if (condition.operands.length !== 2) throw new Error('UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE');
      const type = condition.kind === 'all' ? 'npc_cond_and' : 'npc_cond_or';
      return { type, inputs: { A: { block: typedConditionBlock(condition.operands[0]) },
        B: { block: typedConditionBlock(condition.operands[1]) } } };
    }
  }
}
