/** @fileoverview Verified, data-only presentation metadata for typed predicates. */
import { createDialogueConditionHook, decodeDialogueCondition, DIALOGUE_CONDITION_ROUTING, DIALOGUE_CONDITION_AUTHORING_MARKER, type DialogueCondition } from './DialogueConditions.js';
import type { HookDefinition } from './Hook.js';

export { DIALOGUE_CONDITION_AUTHORING_MARKER } from './DialogueConditions.js';
export type DialogueConditionOrigin = 'if' | 'greeting' | 'credits' | 'player-value' | 'membership' | 'position' | 'inventory'
  | 'stock' | 'reputation' | 'cooldown' | 'flag-db' | 'world' | 'quest-status' | 'quest-step';
export interface DialogueConditionAuthoring {
  readonly origin: DialogueConditionOrigin;
  readonly condition: DialogueCondition;
}

function origin(value: unknown): value is DialogueConditionOrigin {
  return typeof value === 'string' && ['if', 'greeting', 'credits', 'player-value', 'membership', 'position',
    'inventory', 'stock', 'reputation', 'cooldown', 'flag-db', 'world', 'quest-status', 'quest-step'].includes(value);
}

/** Parent presentations have narrower editable shapes than generic persistent predicates. */
function persistentOrigin(condition: DialogueCondition, presentation: DialogueConditionOrigin): boolean {
  const kinds: Partial<Record<DialogueConditionOrigin, readonly string[]>> = {
    stock: ['stock'], reputation: ['reputation'], cooldown: ['cooldown-active'], 'flag-db': ['flag'],
    world: ['world-number', 'world-text'], 'quest-status': ['quest-status'], 'quest-step': ['quest-step'],
  };
  const allowed = kinds[presentation];
  if (!allowed) return true;
  if (condition.kind !== 'persistent' || !allowed.includes(condition.read.kind)) return false;
  if (typeof condition.value === 'object') return false;
  const read = condition.read;
  return !('defaultValue' in read) || read.defaultValue === (read.kind === 'world-text' ? '' : 0);
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Authoring cannot remove an outcome produced by the shared entry protocol. */
export function assertDialogueConditionResults(codes: readonly number[]): void {
  if (DIALOGUE_CONDITION_ROUTING.results.some(code => !codes.includes(code))
      || codes.some(code => !DIALOGUE_CONDITION_ROUTING.results.includes(code))) throw new Error('INCOMPLETE_CONDITION_RESULTS');
}

/** Presentation is not a second compiler: the body always comes from the core. */
export function createDialogueConditionAuthoringHook(condition: DialogueCondition, presentation: DialogueConditionOrigin,
  name?: string): HookDefinition {
  if (!origin(presentation)) throw new Error('INVALID_TYPED_CONDITION_ORIGIN');
  const hook = createDialogueConditionHook(condition, name);
  const owned = hook.condition!;
  if ((presentation === 'credits' && (owned.kind !== 'credits' || owned.operator !== '>='))
      || (presentation === 'player-value' && owned.kind !== 'credits'
        && !(owned.kind === 'observed' && owned.read.kind === 'player-value' && owned.read.property !== 'creative'))
      || (presentation === 'membership' && owned.kind !== 'in-team'
        && !(owned.kind === 'observed' && owned.read.kind === 'player-value' && owned.read.property === 'creative' && owned.operator === '==' && typeof owned.value === 'boolean'))
      || (presentation === 'position' && owned.kind !== 'at-block')
      || (presentation === 'inventory' && owned.kind !== 'inventory')
      || !persistentOrigin(owned, presentation)) throw new Error('INCOMPATIBLE_TYPED_CONDITION_ORIGIN');
  const body = hook.body[0].startsWith(DIALOGUE_CONDITION_AUTHORING_MARKER) ? hook.body.slice(1) : hook.body;
  return { ...hook, body: [DIALOGUE_CONDITION_AUTHORING_MARKER + JSON.stringify({ origin: presentation, condition: owned }), ...body] };
}

/**
 * Recognize only explicit metadata plus an exactly matching canonical body.
 * Imported Lua is never evaluated. Comments cannot vouch for changed code.
 */
export function readDialogueConditionAuthoringHook(source: string): DialogueConditionAuthoring | null {
  const lines = source.split(/\r?\n/).map(line => line.trim());
  if (lines[0] !== DIALOGUE_CONDITION_AUTHORING_MARKER.trimEnd()
      && !lines[0].startsWith(DIALOGUE_CONDITION_AUTHORING_MARKER)) {
    if (lines.some(line => line === DIALOGUE_CONDITION_AUTHORING_MARKER.trimEnd()
        || line.startsWith(DIALOGUE_CONDITION_AUTHORING_MARKER))) throw new Error('ALTERED_TYPED_CONDITION_BODY');
    return null;
  }
  let value: unknown;
  try { value = JSON.parse(lines[0].slice(DIALOGUE_CONDITION_AUTHORING_MARKER.length)); }
  catch { throw new Error('INVALID_TYPED_CONDITION_METADATA'); }
  if (!record(value)) throw new Error('INVALID_TYPED_CONDITION_METADATA');
  const candidate = value;
  if (Object.keys(candidate).some(key => key !== 'origin' && key !== 'condition') || !origin(candidate.origin)) {
    throw new Error('INVALID_TYPED_CONDITION_METADATA');
  }
  const decoded = decodeDialogueCondition(candidate.condition);
  if (decoded.condition === null) throw new Error('INVALID_TYPED_CONDITION_METADATA');
  const expected = createDialogueConditionAuthoringHook(decoded.condition, candidate.origin);
  if (lines.join('\n') !== expected.body.join('\n')) throw new Error('ALTERED_TYPED_CONDITION_BODY');
  return { origin: candidate.origin, condition: decoded.condition };
}
