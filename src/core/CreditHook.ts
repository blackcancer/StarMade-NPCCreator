/** @fileoverview Exact credit adjustment with refusal before overdraft or numeric loss. */
import type { HookDefinition } from './Hook.js';

/** Parse a decimal integer from Blockly without coercing expressions or booleans. */
export function creditAmount(value: unknown): number {
  if (typeof value === 'string' && /^-?\d+$/.test(value)) value = Number(value);
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error('INVALID_CREDIT_AMOUNT');
  return value;
}

/**
 * Emit one non-idempotent credit adjustment, not a composite payment transaction.
 * Return -1 for missing player or insufficient funds. Invalid/unconfirmed balances
 * throw; an ambiguous write must not become a successful continuation or retry.
 */
export function createCreditHook(amount: number): HookDefinition {
  amount = creditAmount(amount);
  return { funcName: 'giveCreditsHook_' + (amount < 0 ? 'n' + Math.abs(amount) : amount),
    action: { kind: 'adjust-credits', amount }, body: [
    'local ps = dialogObject:getEntity()',
    'if ps == nil then return -1 end',
    'local _creditDelta = ' + amount,
    'local _creditBefore = ps:getCredits()',
    'if type(_creditBefore) ~= "number" or _creditBefore < 0 or _creditBefore > 9007199254740991 or _creditBefore % 1 ~= 0 then error("CREDIT_BALANCE_RANGE", 0) end',
    'local _creditNext = _creditBefore + _creditDelta',
    'if _creditNext < 0 then return -1 end',
    'if _creditDelta > 9007199254740991 - _creditBefore then error("CREDIT_BALANCE_RANGE", 0) end',
    'ps:setCredits(_creditNext)',
    'if ps:getCredits() ~= _creditNext then error("CREDIT_WRITE_UNCONFIRMED", 0) end',
    'return 0',
  ] };
}
