/**
 * @fileoverview Exact-source, data-only authoring of bounded conversation waits.
 * The compiler installs a neutral entry adapter with pinned runtime ABI checks.
 * No imported source is evaluated and no arbitrary predicate is admitted.
 */
import { compileDialogueCondition } from './DialogueConditions.js';
import { decodeDialogueWait, type DialogueWait } from './DialogueWaits.js';
import { validateLuaIdentifier } from './HookContract.js';
import type { HookDefinition } from './Hook.js';

export const DIALOGUE_WAIT_MARKER = '-- NPCC_BOUNDED_WAIT_V1 ';

/**
 * Declare four terminal outcomes (0 true, 1 timeout, 2 failure, 3 cancelled).
 * The compiler owns the pending -1 self edge; authors must not add that edge.
 * @param wait Closed timing, predicate and lifecycle declaration.
 * @param name Explicit valid Lua symbol, independent of business node IDs.
 * @returns Caller-owned canonical hook; not proof of installed native support.
 * @throws {Error} For invalid declarations or identifiers.
 * @example
 * createDialogueWaitHook({ condition: { kind: 'constant', value: true },
 *   intervalMs: 100, timeoutMs: 1000, profile: 'native-conversation/v1',
 *   cancellation: 'owner-or-explicit' });
 */
export function createDialogueWaitHook(wait: DialogueWait, name?: string): HookDefinition {
  const decoded = decodeDialogueWait(wait);
  if (!decoded.wait) throw new Error('INVALID_WAIT_DECLARATION');
  const owned = decoded.wait;
  let hash = 0;
  const metadata = JSON.stringify(owned);
  for (let i = 0; i < metadata.length; i++) hash = ((hash << 5) - hash + metadata.charCodeAt(i)) | 0;
  const funcName = name ?? 'boundedWaitHook_' + Math.abs(hash);
  validateLuaIdentifier(funcName);
  const predicate = compileDialogueCondition(owned.condition);
  return { funcName, parameterNames: [], params: [], wait: owned, body: [
    DIALOGUE_WAIT_MARKER + metadata,
    'local generation = tostring(luajava.bindClass("java.util.UUID"):randomUUID())',
    // The callback parameter shadows the entry AI; only conversation values
    // are captured. The weak-key native registry must not retain its own key.
    'local observe = function(dialogObject) return ' + predicate.lua + ' end',
    `return _npcWaitStart(dialogObject, generation, observe, ${owned.intervalMs}, ${owned.timeoutMs})`,
  ] };
}

/** Recognize only a complete canonical body; comments cannot vouch for altered Lua. */
export function readDialogueWaitHook(source: string): DialogueWait | null {
  const lines = source.split(/\r?\n/).map(line => line.trim());
  const marked = (line: string) => line === DIALOGUE_WAIT_MARKER.trimEnd() || line.startsWith(DIALOGUE_WAIT_MARKER);
  if (!marked(lines[0])) {
    if (lines.some(marked)) throw new Error('ALTERED_WAIT_BODY');
    return null;
  }
  let value: unknown;
  try { value = JSON.parse(lines[0].slice(DIALOGUE_WAIT_MARKER.length)); }
  catch { throw new Error('INVALID_WAIT_METADATA'); }
  const decoded = decodeDialogueWait(value);
  if (!decoded.wait) throw new Error('INVALID_WAIT_METADATA');
  if (lines.join('\n') !== createDialogueWaitHook(decoded.wait).body.join('\n')) throw new Error('ALTERED_WAIT_BODY');
  return decoded.wait;
}
