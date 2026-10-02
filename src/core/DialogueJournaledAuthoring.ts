/** @fileoverview Exact first-party economy presentations with attachment-owned intent contracts. */
import type { HookDefinition } from './Hook.js';
import { createDialogueJournaledActionHook, decodeDialogueJournaledAction, readDialogueJournaledActionHook,
  type DialogueJournaledAction } from './DialogueJournaledActions.js';
import { PURCHASE_INTENT_BINDING } from '../db/StockPurchase.js';
import { luaStringLiteral } from '../emitter/LuaText.js';

export const JOURNALED_AUTHORING_MARKER = '-- NPCC_JOURNALED_AUTHORING_V1 ';

/** Preserve callable authoring profiles without inferring effects from arbitrary Lua. */
export function createDialogueJournaledAuthoringHook(value: DialogueJournaledAction, presentation: 'api' | 'visual'):
  HookDefinition & { action: DialogueJournaledAction } {
  const decoded = decodeDialogueJournaledAction(value);
  if (!decoded.action) throw new Error(decoded.diagnostics[0].code + ': ' + decoded.diagnostics[0].property, { cause: { diagnostics: decoded.diagnostics } });
  const action = decoded.action, canonical = createDialogueJournaledActionHook(action);
  if (presentation === 'api') {
    if (action.kind === 'daily-reward') return { ...canonical, funcName: 'apiDailyReward',
      parameterNames: ['intent', 'actionId', 'credits', 'duration'],
      body: ['return _dailyReward(dialogObject, intent, actionId, credits, duration)'] };
    if (action.kind === 'paid-block-activation') return { ...canonical, funcName: 'paidActivationApiHook',
      body: ['return _paidBlockActivation(dialogObject, intent, price, x, y, z, active)'] };
    return canonical;
  }
  if (presentation !== 'visual') throw new Error('UNSUPPORTED_JOURNALED_PRESENTATION');
  let call: string;
  switch (action.kind) {
    case 'stock-purchase': call = `_stockPurchase(dialogObject, (...), ${luaStringLiteral(action.shopId)}, ${action.typeId}, ${action.count}, ${action.price}`
      + (action.cooldownId === '' ? ')' : `, ${luaStringLiteral(action.cooldownId)}, ${action.cooldownMs})`); break;
    case 'daily-reward': call = `_dailyReward(dialogObject, (...), ${luaStringLiteral(action.actionId)}, ${action.credits}, ${action.durationMs})`; break;
    case 'paid-block-activation': call = `_paidBlockActivation(dialogObject, (...), ${action.price}, ${action.x}, ${action.y}, ${action.z}, ${action.active})`; break;
  }
  return { funcName: canonical.funcName, body: [JOURNALED_AUTHORING_MARKER + JSON.stringify(action), 'return ' + call],
    params: [PURCHASE_INTENT_BINDING], action };
}

/** Check the entire declaration and all bindings; shared function names do not own intents. */
export function matchesDialogueJournaledAuthoringHook(hook: HookDefinition, value: unknown): boolean {
  const decoded = decodeDialogueJournaledAction(value);
  if (!decoded.action) return false;
  return [createDialogueJournaledActionHook(decoded.action), createDialogueJournaledAuthoringHook(decoded.action, 'api'),
    createDialogueJournaledAuthoringHook(decoded.action, 'visual')].some(expected => hook.body.join('\n') === expected.body.join('\n')
      && JSON.stringify(hook.params ?? []) === JSON.stringify(expected.params)
      && JSON.stringify(hook.parameterNames ?? ['...']) === JSON.stringify(expected.parameterNames ?? ['...']));
}

const seeds: readonly DialogueJournaledAction[] = [
  { kind: 'stock-purchase', shopId: 'shop', typeId: 1, count: 1, price: 0, cooldownId: '', cooldownMs: 0 },
  { kind: 'daily-reward', actionId: 'bonus', credits: 0, durationMs: 1000 },
  { kind: 'paid-block-activation', price: 0, x: 0, y: 0, z: 0, active: false },
];

/** Import only exact owned profiles, never executing source or accepting author-selected intent IDs. */
export function readDialogueJournaledAuthoringHook(source: string, names: readonly string[], args: readonly string[]): DialogueJournaledAction | null {
  const canonical = readDialogueJournaledActionHook(source, names, args);
  if (canonical) return canonical;
  const lines = source.split(/\r?\n/).map(line => line.trim());
  const owned = (line: string) => line === JOURNALED_AUTHORING_MARKER.trimEnd() || line.startsWith(JOURNALED_AUTHORING_MARKER);
  if (owned(lines[0])) {
    let value: unknown;
    try { value = JSON.parse(lines[0].slice(JOURNALED_AUTHORING_MARKER.length)); }
    catch { throw new Error('INVALID_JOURNALED_AUTHORING_METADATA'); }
    const decoded = decodeDialogueJournaledAction(value);
    if (!decoded.action) throw new Error('INVALID_JOURNALED_AUTHORING_METADATA');
    if (!matchesDialogueJournaledAuthoringHook({ funcName: '', body: lines, parameterNames: [...names], params: [...args] }, decoded.action)) {
      throw new Error('ALTERED_JOURNALED_AUTHORING_BODY');
    }
    return decoded.action;
  }
  if (lines.some(owned)) throw new Error('ALTERED_JOURNALED_AUTHORING_BODY');
  for (const seed of seeds) {
    const template = createDialogueJournaledAuthoringHook(seed, 'api');
    if (source !== template.body.join('\n') || JSON.stringify(names) !== JSON.stringify(template.parameterNames)) continue;
    const canonicalTemplate = createDialogueJournaledActionHook(seed);
    const action = readDialogueJournaledActionHook(canonicalTemplate.body.join('\n'), canonicalTemplate.parameterNames!, args);
    if (action && matchesDialogueJournaledAuthoringHook({ funcName: '', body: [source], parameterNames: [...names], params: [...args] }, action)) return action;
  }
  return null;
}
