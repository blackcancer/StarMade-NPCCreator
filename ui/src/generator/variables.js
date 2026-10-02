/** @fileoverview Closed SQL/module bindings; executable initial expressions stay explicitly legacy. */
import { createDialogueBoundActionHook } from '../../../src/core/DialogueVariables.ts';
import { DIALOGUE_ACTIONS } from '../../../src/core/DialogueActions.ts';
import { getOptionalVarName, attachVarRefInput } from './helpers.js';
import { readBlockData } from './helpers.js';

/** Migrate declared SQL destinations or literal module references, never implicit globals. */
export function boundActionFromBlock(block, state) {
  if (readBlockData(block).runtimeProfile === 'legacy-v1') return null;
  const field = name => block.getFieldValue(name), bindings = [];
  const bind = (property, socket) => {
    const variable = getOptionalVarName(block, socket);
    if (variable) bindings.push({ property, variable });
    return variable !== '';
  };
  let action;
  switch (block.type) {
    case 'npc_give_type':
      if (!bind('count', 'COUNT_VAR')) return null;
      action = { kind: 'grant-blocks', typeId: Number(field('TYPE_ID')), count: 1 }; break;
    case 'npc_sell_item':
      if (!bind('cost', 'PRICE_VAR')) return null;
      action = { kind: 'grant-equipment', equipment: field('ITEM'), cost: 0 }; break;
    case 'npc_spawn_crew':
      if (!bind('cost', 'PRICE_VAR')) return null;
      action = { kind: 'spawn-crew', cost: 0 }; break;
    case 'npc_activate_block': case 'npc_move_to': {
      const coordinates = Object.fromEntries(['X', 'Y', 'Z'].map(axis => [axis.toLowerCase(), bind(axis.toLowerCase(), axis + '_VAR') ? 0 : Number(field(axis))]));
      action = block.type === 'npc_move_to' ? { kind: 'move-to', ...coordinates }
        : field('STATE') === 'toggle' ? { kind: 'toggle-block', ...coordinates }
          : { kind: 'activate-block', ...coordinates, active: field('STATE') === 'true' };
      break;
    }
    default: return null;
  }
  if (bindings.length === 0 || bindings.some(binding => !state.runtimeVariables.has(binding.variable)
      && !state.luaVars.some(variable => variable.name === binding.variable && ['number', 'text', 'raw'].includes(variable.mode)))) return null;
  return createDialogueBoundActionHook(action, bindings);
}

/** Reconstruct exact native properties and explicit variable sockets, not arbitrary imported code. */
export function boundActionBlock(action, bindings, literalHints = {}) {
  const base = DIALOGUE_ACTIONS[action.kind];
  let fields;
  switch (action.kind) {
    case 'grant-blocks': fields = { TYPE_ID: action.typeId, COUNT: action.count }; break;
    case 'spawn-crew': fields = { PRICE: action.cost }; break;
    case 'grant-equipment': fields = { ITEM: action.equipment, PRICE: action.cost }; break;
    case 'grant-meta-item': throw new Error('UNSUPPORTED_EDITOR_ACTION_BINDING');
    case 'activate-block': fields = { X: action.x, Y: action.y, Z: action.z, STATE: String(action.active) }; break;
    case 'toggle-block': fields = { X: action.x, Y: action.y, Z: action.z, STATE: 'toggle' }; break;
    case 'move-to': fields = { X: action.x, Y: action.y, Z: action.z }; break;
    default: throw new Error('UNSUPPORTED_EDITOR_ACTION_BINDING');
  }
  const block = { type: base.ui.block, fields };
  for (const binding of bindings) {
    const field = binding.property === 'count' ? 'COUNT' : binding.property === 'cost' ? 'PRICE' : binding.property.toUpperCase();
    const hint = Object.hasOwn(literalHints, binding.variable) ? literalHints[binding.variable] : undefined;
    const valid = typeof hint === 'number' && Number.isSafeInteger(hint)
      && (binding.property === 'count' ? hint >= 1 && hint <= 2147483647
        : binding.property === 'cost' ? hint >= 0 && hint <= 2147483647 : hint >= -2147483648 && hint <= 2147483647);
    // Hints affect only the editor's masked literal field. The closed reference
    // still owns the native argument and its entry-time validation/capture.
    if (valid) fields[field] = hint;
    attachVarRefInput(block, field + '_VAR', binding.variable);
  }
  return block;
}
