/**
 * @fileoverview Shared position-hook definitions with independently bound values.
 * Coordinates use the native signed Java int range; variable references are
 * explicit identifiers, never arbitrary expressions disguised as numeric fields.
 * This module qualifies binding syntax, not completion of native world effects.
 */
import type { HookDefinition } from './Hook.js';
import type { DialogueAction } from './DialogueActions.js';
import { validateLuaIdentifier } from './HookContract.js';

export type PositionMethod = 'activateBlock' | 'activateBlockSwitch' | 'moveTo' | 'isAtBlock';
export type PositionCoordinate = number | { variable: string };
const methods = new Set(['activateBlock', 'activateBlockSwitch', 'moveTo', 'isAtBlock']);

/**
 * Normalize a Blockly coordinate field or explicit variable socket.
 * @param value Numeric field value; decimal integer strings are accepted.
 * @param variable Connected variable name, or the empty string for a literal.
 * @throws Error for malformed numeric fields or invalid identifiers.
 */
export function positionCoordinate(value: unknown, variable: string): PositionCoordinate {
  if (variable) {
    validateLuaIdentifier(variable);
    return { variable };
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value)) value = Number(value);
  if (typeof value !== 'number') throw new Error('Invalid coordinate field');
  return value;
}

/**
 * Build one reusable definition and attachment-specific position arguments.
 * @param method Supported native method; its name does not depend on values.
 * @param coordinates Three int32 literals or explicit variable references.
 * @param active Required boolean only for activateBlock.
 * @returns A fresh hook definition with separate formal and bound arguments.
 * @throws Error for invalid methods, coordinates, arity or boolean state.
 * @example createPositionHook('moveTo', [-1, 0, 2147483647]);
 */
export function createPositionHook(method: PositionMethod, coordinates: readonly PositionCoordinate[], active?: boolean): HookDefinition {
  if (!methods.has(method)) throw new Error('Unsupported position method');
  if (!Array.isArray(coordinates) || coordinates.length !== 3) throw new Error('Expected three position coordinates');
  const params = coordinates.map(value => {
    if (typeof value === 'object' && value !== null) {
      validateLuaIdentifier(value.variable);
      return value.variable;
    }
    if (typeof value !== 'number' || !Number.isInteger(value) || value < -2147483648 || value > 2147483647) throw new Error('Invalid coordinate: expected a Java int');
    return String(value);
  });
  const parameterNames = ['x', 'y', 'z'];
  if (method === 'activateBlock') {
    if (typeof active !== 'boolean') throw new Error('Block state must be a boolean');
    parameterNames.push('active');
    params.push(String(active));
  } else if (active !== undefined) throw new Error('Unexpected block state argument');
  const call = `dialogObject:${method}(${parameterNames.join(', ')})`;
  let action: DialogueAction | undefined;
  if (method !== 'isAtBlock' && coordinates.every(value => typeof value === 'number')) {
    const [x, y, z] = coordinates;
    if (method === 'activateBlock') action = { kind: 'activate-block', x, y, z, active: active! };
    else action = { kind: method === 'moveTo' ? 'move-to' : 'toggle-block', x, y, z };
  }
  return {
    funcName: 'position_' + method,
    parameterNames,
    params,
    body: method === 'isAtBlock' ? [`if ${call} then return 0 end`, 'return -1'] : [`return ${call};`],
    ...(action ? { action } : {}),
  };
}
