/** @fileoverview Typed, browser-independent action contracts, migrated by family. */
import type { HookDefinition } from './Hook.js';

/** Native integer actions are not delayed boolean conditions. */
export interface DialogueAction {
  readonly kind: 'gravity';
  readonly active: boolean;
}

/** The first qualified action contract; other families are not implied. */
const gravity = Object.freeze({
  kind: 'gravity' as const,
  capability: 'native.gravity' as const,
  nativeMethod: 'giveGravity' as const,
  effect: 'player.gravity' as const,
  scope: 'player' as const,
  completion: 'request-only' as const,
  resultType: 'integer' as const,
  results: Object.freeze([0, 1, -1]),
  resultMeanings: Object.freeze({ 0: 'requested', 1: 'already-set', '-1': 'refused' }),
  failures: Object.freeze([-1]),
  constraints: Object.freeze({ requiresNpcShipAffinity: true }),
  signature: Object.freeze({ active: 'boolean' as const }),
  ui: Object.freeze({ block: 'npc_give_gravity', field: 'STATE' }),
});

/** Unknown actions are unsupported, never simulated or exported as success. */
export function dialogueActionContract(kind: DialogueAction['kind']): typeof gravity {
  if (kind !== 'gravity') throw new Error('Unsupported dialogue action: ' + kind);
  return gravity;
}

/** Share native semantics without executing game operations in the compiler. */
export function createDialogueActionHook(action: DialogueAction): HookDefinition {
  dialogueActionContract(action.kind);
  if (typeof action.active !== 'boolean') throw new Error('Gravity state must be a boolean');
  return {
    funcName: `giveGravityHook_${action.active ? 'on' : 'off'}`,
    body: [`return dialogObject:giveGravity(${action.active});`],
    action: { ...action },
  };
}
