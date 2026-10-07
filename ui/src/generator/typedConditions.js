/** @fileoverview Bounded Blockly-to-condition data adapter; no source evaluation. */
import { decodeDialogueCondition, DIALOGUE_CONDITION_LIMITS } from '../../../src/core/DialogueConditions.ts';
import { readPersistentConditionBlock, persistentConditionBlock } from './persistentConditions.js';
import { attachVarRefInput } from './helpers.js';

/** Keep unsupported variables/custom/DB conditions on their explicit legacy path. */
export function readTypedCondition(block, state) {
  let count = 0;
  const number = value => typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value;
  const decimal = value => typeof value === 'string' && /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : value;
  const boolean = value => value === 'true' ? true : value === 'false' ? false : value;
  const reference = (current, socket) => {
    const child = current.getInputTargetBlock(socket);
    if (!child || child.type !== 'npc_var_ref') return null;
    state.visitedBlocks.add(child);
    const name = String(child.getFieldValue('NAME') ?? '').trim();
    return { kind: 'variable', name, scope: state.runtimeVariables.has(name) ? 'conversation' : 'module' };
  };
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
      case 'npc_check_inventory':
        value = { kind: 'inventory', typeId: number(field('ITEM_TYPE')), count: number(field('COUNT')) }; break;
      case 'npc_cond_custom': {
        const literal = field('EXPR');
        if (literal !== 'true' && literal !== 'false') return null;
        value = { kind: 'constant', value: literal === 'true' }; break;
      }
      case 'npc_check_credits':
        value = { kind: 'credits', operator: '>=', amount: reference(current, 'AMOUNT_VAR') ?? number(field('AMOUNT')) }; break;
      case 'npc_check_player_value': case 'npc_cond_player_value':
        if (field('VALUE_TYPE') === 'credits') value = { kind: 'credits', operator: field('OP'), amount: reference(current, 'VALUE_VAR') ?? number(field('VALUE')) };
        else {
          const names = { health: 'health', maxHealth: 'max-health', factionId: 'faction-id', sectorId: 'sector-id' };
          value = { kind: 'observed', read: { kind: 'player-value', property: names[field('VALUE_TYPE')] }, operator: field('OP'), value: reference(current, 'VALUE_VAR') ?? decimal(field('VALUE')) };
        }
        break;
      case 'npc_check_flag': case 'npc_cond_flag':
        if (field('FLAG') === 'inTeam') value = { kind: 'in-team', expected: boolean(field('EXPECT')) };
        else value = { kind: 'observed', read: { kind: 'player-value', property: field('FLAG') }, operator: '==', value: boolean(field('EXPECT')) };
        break;
      case 'npc_cond_conv_state':
        value = { kind: 'observed', read: { kind: 'conversation-state' }, operator: '==', value: field('STATE') }; break;
      case 'npc_cond_block_active':
        value = { kind: 'observed', read: { kind: 'block-active', x: number(field('X')), y: number(field('Y')), z: number(field('Z')) },
          operator: field('OP'), value: boolean(field('EXPECT')) }; break;
      case 'npc_is_at_block': case 'npc_cond_is_at_block':
        value = { kind: 'at-block', x: reference(current, 'X_VAR') ?? number(field('X')),
          y: reference(current, 'Y_VAR') ?? number(field('Y')), z: reference(current, 'Z_VAR') ?? number(field('Z')) }; break;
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
        const ref = reference(current, 'VALUE_VAR');
        const fallback = reference(current, 'DEFAULT_VAR');
        if (connected('DEFAULT_VAR') && !fallback || connected('VALUE_VAR') && !ref) return null;
        const text = current.type === 'npc_cond_memory_text' || current.type === 'npc_cond_sqlite_text';
        value = readPersistentConditionBlock(ref || fallback ? { type: current.type,
          getFieldValue: name => (name === 'VALUE' && ref || name === 'DEFAULT' && fallback) ? text ? '' : 0 : field(name),
          getInputTargetBlock: () => null } : current);
        if (value === null) return null;
        if (ref) value = { ...value, value: ref };
        if (fallback) value = { ...value, read: { ...value.read, defaultValue: fallback } };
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
  const literal = (value, fallback) => typeof value === 'object' ? fallback : value;
  const bound = (block, socket, value) => typeof value === 'object'
    ? attachVarRefInput(block, socket, value.name) : block;
  switch (condition.kind) {
    case 'inventory': throw new Error('UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE'); // No nested inventory expression exists in the editor.
    case 'constant': return { type: 'npc_cond_custom', fields: { EXPR: String(condition.value) } };
    case 'credits': return bound({ type: 'npc_cond_player_value', fields: { VALUE_TYPE: 'credits', OP: condition.operator, VALUE: literal(condition.amount, 0) } }, 'VALUE_VAR', condition.amount);
    case 'in-team': return { type: 'npc_cond_flag', fields: { FLAG: 'inTeam', EXPECT: String(condition.expected) } };
    case 'at-block': {
      const block = { type: 'npc_cond_is_at_block', fields: { X: literal(condition.x, 0), Y: literal(condition.y, 0), Z: literal(condition.z, 0) } };
      for (const axis of ['x', 'y', 'z']) bound(block, axis.toUpperCase() + '_VAR', condition[axis]);
      return block;
    }
    case 'persistent': {
      const fallback = 'defaultValue' in condition.read && typeof condition.read.defaultValue === 'object';
      if (typeof condition.value !== 'object' && !fallback) return persistentConditionBlock(condition);
      const numeric = ['memory-number', 'table-number'], text = ['memory-text', 'table-text'];
      if (!numeric.includes(condition.read.kind) && !text.includes(condition.read.kind)) throw new Error('UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE');
      const placeholder = numeric.includes(condition.read.kind) ? 0 : '';
      const block = persistentConditionBlock({ ...condition, value: literal(condition.value, placeholder),
        read: fallback ? { ...condition.read, defaultValue: placeholder } : condition.read });
      bound(block, 'VALUE_VAR', condition.value);
      return fallback ? bound(block, 'DEFAULT_VAR', condition.read.defaultValue) : block;
    }
    case 'observed': {
      if (condition.read.kind === 'block-active') {
        if (typeof condition.value !== 'boolean') throw new Error('UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE');
        return { type: 'npc_cond_block_active', fields: { X: condition.read.x, Y: condition.read.y, Z: condition.read.z,
          OP: condition.operator, EXPECT: String(condition.value) } };
      }
      if (condition.read.kind === 'conversation-state') {
        if (condition.operator !== '==' || typeof condition.value !== 'string') throw new Error('UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE');
        return { type: 'npc_cond_conv_state', fields: { STATE: condition.value } };
      }
      if (condition.read.property === 'creative') {
        if (condition.operator !== '==' || typeof condition.value === 'object') throw new Error('UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE');
        return { type: 'npc_cond_flag', fields: { FLAG: 'creative', EXPECT: String(condition.value) } };
      }
      const names = { credits: 'credits', health: 'health', 'max-health': 'maxHealth', 'faction-id': 'factionId', 'sector-id': 'sectorId' };
      return bound({ type: 'npc_cond_player_value', fields: { VALUE_TYPE: names[condition.read.property], OP: condition.operator, VALUE: literal(condition.value, 0) } }, 'VALUE_VAR', condition.value);
    }
    case 'not': return { type: 'npc_cond_not', inputs: { COND: { block: typedConditionBlock(condition.operand) } } };
    case 'all': case 'any': {
      if (condition.operands.length !== 2) throw new Error('UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE');
      const type = condition.kind === 'all' ? 'npc_cond_and' : 'npc_cond_or';
      return { type, inputs: { A: { block: typedConditionBlock(condition.operands[0]) },
        B: { block: typedConditionBlock(condition.operands[1]) } } };
    }
  }
}
