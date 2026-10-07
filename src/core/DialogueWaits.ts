/**
 * Data-only bounded wait contract and deterministic polling protocol.
 * This does not provide a background scheduler. Native integration must qualify
 * its owner guard and route acknowledgement independently of this state machine.
 */
import { decodeDialogueCondition, type DialogueCondition } from './DialogueConditions.js';

export interface DialogueWait {
  readonly condition: DialogueCondition;
  readonly intervalMs: number;
  readonly timeoutMs: number;
  readonly profile: 'native-conversation/v1';
  readonly cancellation: 'owner-or-explicit';
}

/** Authoring budgets, not an upstream engine timing or latency guarantee. */
export const DIALOGUE_WAIT_LIMITS = Object.freeze({ milliseconds: 2147483647, pendingPerOwner: 64, receiptsPerOwner: 32 });
export const DIALOGUE_WAIT_CONTRACT = Object.freeze({
  conditionResult: 'boolean', entryResult: 'integer', pendingCode: -1,
  results: Object.freeze([0, 1, 2, 3] as const),
  meanings: Object.freeze({ 0: 'condition-true', 1: 'timeout', 2: 'failure', 3: 'cancelled' }),
  intervalMeaning: 'minimum-observation-spacing', deadlinePriority: 'timeout-before-observation',
  persistence: 'memory-only', automaticRetry: false,
  nativeCloseNotification: 'does-not-detach-or-cancel',
  nativeOwnerInspection: 'read-only-private-conversation-and-ai-fields; pinned-target-required',
  nativeQueueCleanup: 'remove-only-owned-head-before-stale-followup; engine-thread; pinned-private-queue',
  backgroundEvents: 'unsupported',
});
export interface DialogueWaitDiagnostic { readonly code: string; readonly property: string }

/** Closed decoding: a boolean immediate predicate cannot silently become a wait. */
export function decodeDialogueWait(value: unknown): { wait: DialogueWait | null; diagnostics: DialogueWaitDiagnostic[] } {
  const diagnostics: DialogueWaitDiagnostic[] = [];
  const report = (code: string, property: string) => diagnostics.push({ code, property });
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { wait: null, diagnostics: [{ code: 'EXPECTED_OBJECT', property: '' }] };
  }
  const input = value as Record<string, unknown>;
  for (const field of Object.keys(input)) if (!['condition', 'intervalMs', 'timeoutMs', 'profile', 'cancellation'].includes(field)) report('UNSUPPORTED_PROPERTY', field);
  const decoded = decodeDialogueCondition(input.condition);
  for (const issue of decoded.diagnostics) report(issue.code, 'condition' + (issue.property ? '.' + issue.property : ''));
  for (const field of ['intervalMs', 'timeoutMs']) {
    const ms = input[field];
    if (typeof ms !== 'number') report('EXPECTED_NUMBER', field);
    else if (!Number.isSafeInteger(ms) || ms < 1 || ms > DIALOGUE_WAIT_LIMITS.milliseconds) report('INVALID_WAIT_TIMING', field);
  }
  if (input.profile !== 'native-conversation/v1') report('UNSUPPORTED_WAIT_PROFILE', 'profile');
  if (input.cancellation !== 'owner-or-explicit') report('UNSUPPORTED_WAIT_CANCELLATION', 'cancellation');
  return { wait: diagnostics.length ? null : {
    condition: decoded.condition!, intervalMs: input.intervalMs as number, timeoutMs: input.timeoutMs as number,
    profile: 'native-conversation/v1', cancellation: 'owner-or-explicit',
  }, diagnostics };
}

export type DialogueWaitCode = 0 | 1 | 2 | 3;
export type DialogueWaitReason = 'condition-true' | 'deadline' | 'explicit-cancel' | 'owner-lost' | 'owner-error'
  | 'clock-error' | 'invalid-clock' | 'observation-error' | 'nonboolean-observation';
export interface DialogueWaitTerminal {
  readonly code: DialogueWaitCode;
  readonly reason: DialogueWaitReason;
  /** Owner failures must never navigate a different conversation. */
  readonly routable: boolean;
}
export interface DialogueWaitState {
  readonly generation: string;
  readonly intervalMs: number;
  readonly timeoutMs: number;
  readonly startedAt: number;
  readonly lastClock: number;
  readonly nextDueElapsed: number;
  readonly observations: number;
  readonly terminal: DialogueWaitTerminal | null;
}
function clock(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
/** A native adapter supplies a new generation for each genuine FSM entry. */
export function startDialogueWait(wait: DialogueWait, generation: string, startedAt: number): DialogueWaitState {
  const decoded = decodeDialogueWait(wait);
  if (!decoded.wait) throw new Error('INVALID_WAIT_DECLARATION');
  if (typeof generation !== 'string' || generation.length === 0 || generation.length > 128) throw new Error('INVALID_WAIT_GENERATION');
  if (!clock(startedAt)) throw new Error('INVALID_WAIT_CLOCK');
  return { generation, intervalMs: decoded.wait.intervalMs, timeoutMs: decoded.wait.timeoutMs,
    startedAt, lastClock: startedAt, nextDueElapsed: 0, observations: 0, terminal: null };
}
export interface DialogueWaitPorts {
  /** Identity/generation/lifecycle guard; evaluated before cancellation and timing. */
  readonly owner: () => boolean;
  readonly clock: () => number;
  readonly observe: () => unknown;
}
export interface DialogueWaitPoll {
  readonly state: DialogueWaitState;
  readonly event: 'terminal' | 'throttled' | 'observed-false';
}
/** One callback, at most one observation. No catch-up loop or repeated action. */
export function pollDialogueWait(state: DialogueWaitState, ports: DialogueWaitPorts, cancelled = false): DialogueWaitPoll {
  const finish = (code: DialogueWaitCode, reason: DialogueWaitReason, routable: boolean, updated = state): DialogueWaitPoll => ({
    state: { ...updated, terminal: { code, reason, routable } }, event: 'terminal',
  });
  if (state.terminal) return { state, event: 'terminal' };
  try {
    const owned = ports.owner();
    if (typeof owned !== 'boolean') return finish(2, 'owner-error', false);
    if (!owned) return finish(3, 'owner-lost', false);
  } catch { return finish(2, 'owner-error', false); }
  if (cancelled) return finish(3, 'explicit-cancel', true);
  let now: number;
  try { now = ports.clock(); } catch { return finish(2, 'clock-error', true); }
  if (!clock(now) || now < state.lastClock) return finish(2, 'invalid-clock', true);
  const elapsed = now - state.startedAt;
  const updated = { ...state, lastClock: now };
  if (elapsed >= state.timeoutMs) return finish(1, 'deadline', true, updated);
  if (elapsed < state.nextDueElapsed) return { state: updated, event: 'throttled' };
  const observed = { ...updated, observations: state.observations + 1 };
  let value: unknown;
  try { value = ports.observe(); } catch { return finish(2, 'observation-error', true, observed); }
  if (typeof value !== 'boolean') return finish(2, 'nonboolean-observation', true, observed);
  if (value) return finish(0, 'condition-true', true, observed);
  return { state: { ...observed, nextDueElapsed: Math.min(elapsed + state.intervalMs, state.timeoutMs) }, event: 'observed-false' };
}

export interface DialogueWaitReceipt {
  readonly generation: string;
  readonly outcome: DialogueWaitTerminal;
  readonly observations: number;
  readonly navigation: 'confirmed' | 'failed' | 'suppressed';
}
/**
 * Store the outcome even if the native engine absorbs a transition failure.
 * This pure helper owns no registry: the adapter must memoize completion by
 * generation before calling it again (as the native adapter does).
 */
export function completeDialogueWait(state: DialogueWaitState, route: () => boolean): DialogueWaitReceipt {
  if (!state.terminal) throw new Error('WAIT_NOT_TERMINAL');
  let navigation: DialogueWaitReceipt['navigation'] = 'suppressed';
  if (state.terminal.routable) {
    try { navigation = route() === true ? 'confirmed' : 'failed'; } catch { navigation = 'failed'; }
  }
  return { generation: state.generation, outcome: { ...state.terminal }, observations: state.observations, navigation };
}
