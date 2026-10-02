/** @fileoverview Free block grants with validated short/int bindings and runtime checks. */
import type { HookDefinition } from './Hook.js';
import { validateLuaIdentifier } from './HookContract.js';

/** Validate a positive block ID or quantity; no Java narrowing/coercion is allowed. */
function integer(value: unknown, kind: 'TYPE' | 'COUNT'): number {
  const maximum = kind === 'TYPE' ? 32767 : 2147483647;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > maximum) {
    throw new Error(`INVALID_ITEM_${kind}: Expected an integer between 1 and ${maximum}.`);
  }
  return value;
}
export { integer as blockGrantInteger };

/** Normalize a Blockly integer field without accepting executable expressions. */
export function blockGrantField(value: unknown, kind: 'TYPE' | 'COUNT'): number {
  if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
  return integer(value, kind);
}

/**
 * Create a reusable free-grant hook; attachment arguments never enter its name.
 * @param typeId Positive native short block ID (catalog membership is separate).
 * @param count Positive native int quantity, ignored only for an explicit variable.
 * @param countVariable Optional validated Lua identifier bound at construction.
 * @returns A definition returning native 0 (given) or -1 (inventory full).
 * @throws Error for invalid literals/identifiers; invalid live arguments throw in Lua.
 * @example createBlockGrantHook(424, 5);
 */
export function createBlockGrantHook(typeId: number, count: number, countVariable = ''): HookDefinition {
  const id = integer(typeId, 'TYPE');
  let quantity: string;
  if (countVariable) {
    validateLuaIdentifier(countVariable);
    quantity = countVariable;
  } else {
    quantity = String(integer(count, 'COUNT'));
  }
  return {
    funcName: 'giveTypeHookFunc',
    parameterNames: ['typeId', 'count'],
    params: [String(id), quantity],
    ...(countVariable ? {} : { action: { kind: 'grant-blocks' as const, typeId: id, count } }),
    body: [
      'if type(typeId) ~= "number" or typeId < 1 or typeId > 32767 or typeId % 1 ~= 0 then',
      '  error("INVALID_ITEM_TYPE: Expected a positive Java short", 0)',
      'end',
      'if type(count) ~= "number" or count < 1 or count > 2147483647 or count % 1 ~= 0 then',
      '  error("INVALID_ITEM_COUNT: Expected a positive Java int", 0)',
      'end',
      'return dialogObject:giveType(typeId, count);',
    ],
  };
}
