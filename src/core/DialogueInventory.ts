/** @fileoverview Guarded inventory observations and standalone withdrawals; no journal/save/retry guarantee. */
import type { HookDefinition } from './Hook.js';
import { blockGrantInteger } from './BlockGrantHook.js';

export interface DialogueWithdrawalAction { readonly kind: 'withdraw-blocks'; readonly typeId: number; readonly count: number }
export const DIALOGUE_WITHDRAWAL_MARKER = '-- NPCC_WITHDRAWAL_V1 ';

/** Read only the selected player's native aggregate; malformed/unavailable observations raise. */
export function compileDialogueInventoryQuantity(typeId: number): string {
  blockGrantInteger(typeId, 'TYPE');
  return '(function() local player = dialogObject:getEntity(); if player == nil then error("CONDITION_PLAYER_UNAVAILABLE",0) end; '
    + 'local inventory = player:getInventory(); if inventory == nil then error("CONDITION_INVENTORY_UNAVAILABLE",0) end; '
    + 'local observed = inventory:getOverallQuantity(' + typeId + '); '
    + 'if type(observed) ~= "number" or observed % 1 ~= 0 or observed < 0 or observed > 9007199254740991 then error("CONDITION_INVENTORY_QUANTITY_REQUIRED",0) end; return observed end)()';
}

/** Confirm the native quantity decrease before reporting zero; failures after mutation remain non-retryable. */
export function createDialogueWithdrawalHook(action: DialogueWithdrawalAction): HookDefinition & { action: DialogueWithdrawalAction } {
  blockGrantInteger(action.typeId, 'TYPE'); blockGrantInteger(action.count, 'COUNT');
  return { funcName: 'takeItemHook_' + action.typeId + '_' + action.count, parameterNames: [], params: [], action: { ...action }, body: [
    DIALOGUE_WITHDRAWAL_MARKER + JSON.stringify(action),
    'local player = dialogObject:getEntity()',
    'if player == nil then return -1 end',
    'local inv = player:getInventory()',
    'if inv == nil then return -1 end',
    'local total = inv:getOverallQuantity(' + action.typeId + ')',
    'if type(total) ~= "number" or total % 1 ~= 0 or total < 0 or total > 9007199254740991 then error("INVENTORY_QUANTITY_REQUIRED",0) end',
    'if total < ' + action.count + ' then return -1 end',
    'local changed = luajava.newInstance("it.unimi.dsi.fastutil.ints.IntOpenHashSet")',
    'inv:decreaseBatch(' + action.typeId + ', ' + action.count + ', changed)',
    'if inv:getOverallQuantity(' + action.typeId + ') ~= total - ' + action.count + ' then error("ITEM_WITHDRAWAL_UNCONFIRMED", 0) end',
    'inv:sendInventoryModification(changed)',
    'return 0',
  ] };
}

/** Marker, complete body, formals and bindings must all agree; no imported source is evaluated. */
export function readDialogueWithdrawalHook(source: string, parameterNames: readonly string[], params: readonly string[]): DialogueWithdrawalAction | null {
  const lines = source.split(/\r?\n/).map(line => line.trim());
  const owned = (line: string) => line === DIALOGUE_WITHDRAWAL_MARKER.trimEnd() || line.startsWith(DIALOGUE_WITHDRAWAL_MARKER);
  if (!owned(lines[0])) {
    if (lines.some(owned)) throw new Error('ALTERED_WITHDRAWAL_BODY');
    return null;
  }
  let value: unknown;
  try { value = JSON.parse(lines[0].slice(DIALOGUE_WITHDRAWAL_MARKER.length)); }
  catch { throw new Error('INVALID_WITHDRAWAL_METADATA'); }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('INVALID_WITHDRAWAL_METADATA');
  const action = value as Record<string, unknown>;
  if (Object.keys(action).some(key => !['kind', 'typeId', 'count'].includes(key)) || action.kind !== 'withdraw-blocks'
      || typeof action.typeId !== 'number' || typeof action.count !== 'number') throw new Error('INVALID_WITHDRAWAL_METADATA');
  let expected: HookDefinition & { action: DialogueWithdrawalAction };
  try { expected = createDialogueWithdrawalHook({ kind: action.kind, typeId: action.typeId, count: action.count }); }
  catch { throw new Error('INVALID_WITHDRAWAL_METADATA'); }
  if (parameterNames.length || params.length || lines.join('\n') !== expected.body.map(line => line.trim()).join('\n')) throw new Error('ALTERED_WITHDRAWAL_BODY');
  return expected.action;
}
