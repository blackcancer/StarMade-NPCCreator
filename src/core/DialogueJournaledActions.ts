/** @fileoverview Closed journaled economy contracts over qualified helpers; compilation performs no native I/O. */
import type { HookDefinition } from './Hook.js';
import type { DialogueNativeActionContract } from './DialogueActions.js';
import { luaStringLiteral, decodeLuaStringContent } from '../emitter/LuaText.js';
import { PURCHASE_INTENT_BINDING } from '../db/StockPurchase.js';
import { decodeDialoguePersistence, dialoguePersistenceProperty, type DialoguePersistenceFeature } from '../db/DialoguePersistence.js';

/** Native attachments own intent UUIDs. Authors supply literals, never identities for replay. */
export type DialogueJournaledAction =
  | { readonly kind: 'stock-purchase'; readonly shopId: string; readonly typeId: number; readonly count: number;
      readonly price: number; readonly cooldownId: string; readonly cooldownMs: number }
  | { readonly kind: 'daily-reward'; readonly actionId: string; readonly credits: number; readonly durationMs: number }
  | { readonly kind: 'paid-block-activation'; readonly price: number; readonly x: number; readonly y: number;
      readonly z: number; readonly active: boolean };
export interface DialogueJournaledActionDiagnostic { readonly code: string; readonly property: string }
/** Small semantic graph port; no Blockly, DOM or executable hook source is required. */
export interface JournaledConfirmationNode {
  readonly hooked: boolean;
  readonly reactions: readonly unknown[];
  readonly choices: readonly { readonly target: string }[];
}
export const JOURNALED_ACTION_MARKER = '-- NPCC_JOURNALED_ACTION_V1 ';

function descriptor(kind: DialogueJournaledAction['kind'], nativeMethod: string, effect: string,
  results: number[], resultMeanings: Record<number, string>, failures: number[],
  signature: DialogueNativeActionContract['signature'], block: string, features: DialoguePersistenceFeature[]) {
  return Object.freeze({ kind, capability: 'persistence.' + kind, execution: 'qualified-lua-helper' as const,
    nativeMethod, effect, scope: kind === 'paid-block-activation' ? 'world' as const : 'player' as const,
    completion: 'return-only' as const, resultType: 'integer' as const,
    results: Object.freeze(results), resultMeanings: Object.freeze(resultMeanings), failures: Object.freeze(failures),
    signature: Object.freeze(signature), ui: Object.freeze({ block }), requiredPersistenceFeatures: Object.freeze(features),
    constraints: Object.freeze({ journaled: true, attachmentOwnedIntent: true, worldSaveAtomic: false, automaticRetry: false,
      requiresExplicitConfirmation: kind === 'paid-block-activation' }), failurePolicy: 'raise-not-success' as const });
}

/** Journal returns have family-specific meanings; they are never global world-save receipts. */
export const DIALOGUE_JOURNALED_ACTIONS = Object.freeze({
  'stock-purchase': descriptor('stock-purchase', '_stockPurchase', 'player.inventory-and-credits-and-project-stock',
    [0, 1], { 0: 'purchase-journal-confirmed-or-already-committed', 1: 'purchase-refused-without-delivery' }, [1],
    { shopId: 'utf8-identity', typeId: 'positive-short', count: 'positive-int', price: 'nonnegative-safe-integer',
      cooldownId: 'optional-utf8-identity', cooldownMs: 'duration-ms' }, 'npc_stock_sell', ['stock', 'stock-purchases']),
  'daily-reward': descriptor('daily-reward', '_dailyReward', 'player.credits-and-module-cooldown',
    [0, 1], { 0: 'reward-journal-confirmed-or-already-committed', 1: 'reward-refused-before-delivery' }, [1],
    { actionId: 'utf8-identity', credits: 'nonnegative-safe-integer', durationMs: 'duration-ms' }, 'npc_daily_reward', ['daily-reward']),
  'paid-block-activation': descriptor('paid-block-activation', '_paidBlockActivation', 'player.credits-and-npc-affinity-structure',
    [0, 1, -1, -2, 2], { 0: 'activation-journal-confirmed-or-already-committed', 1: 'target-already-satisfied-without-debit',
      '-1': 'request-refused-and-refund-confirmed', '-2': 'insufficient-credits-before-effects', 2: 'request-pending-explicit-confirmation-required' }, [-1, -2],
    { price: 'nonnegative-safe-integer', x: 'int32', y: 'int32', z: 'int32', active: 'boolean' }, 'npc_paid_activate', ['paid-activation']),
});

/** Own-key discrimination prevents inherited property names from becoming effects. */
export function isDialogueJournaledActionKind(kind: unknown): kind is DialogueJournaledAction['kind'] {
  return typeof kind === 'string' && Object.hasOwn(DIALOGUE_JOURNALED_ACTIONS, kind);
}

/**
 * Decode a complete independent action without coercion or source evaluation.
 * @param value Untrusted literal configuration, not a stored journal receipt.
 * @returns A snapshot or blocking field diagnostics; never a partial action.
 */
export function decodeDialogueJournaledAction(value: unknown): { action: DialogueJournaledAction | null; diagnostics: DialogueJournaledActionDiagnostic[] } {
  const diagnostics: DialogueJournaledActionDiagnostic[] = [];
  const report = (code: string, property: string) => { diagnostics.push({ code, property }); };
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    report('EXPECTED_OBJECT', ''); return { action: null, diagnostics };
  }
  const data = value as Record<string, unknown>;
  if (!isDialogueJournaledActionKind(data.kind)) { report('UNSUPPORTED_ACTION', 'kind'); return { action: null, diagnostics }; }
  for (const name of Object.keys(data)) if (name !== 'kind' && !Object.hasOwn(DIALOGUE_JOURNALED_ACTIONS[data.kind].signature, name)) report('UNSUPPORTED_PROPERTY', name);
  const text = (name: string, empty = false) => {
    const v = data[name];
    if (typeof v !== 'string') { report('EXPECTED_STRING', name); return ''; }
    if ((!empty && v === '') || new TextEncoder().encode(v).length > 255) report('INVALID_ACTION_ARGUMENT', name);
    return v;
  };
  const number = (name: string, min: number, max: number) => {
    const v = data[name];
    if (typeof v !== 'number') { report('EXPECTED_NUMBER', name); return 0; }
    if (!Number.isSafeInteger(v) || v < min || v > max) report('INVALID_ACTION_ARGUMENT', name);
    return v;
  };
  let action: DialogueJournaledAction;
  switch (data.kind) {
    case 'stock-purchase': {
      const cooldownId = text('cooldownId', true), cooldownMs = number('cooldownMs', 0, 2147483647000);
      if (cooldownId === '' ? cooldownMs !== 0 : cooldownMs < 1000) report('INVALID_ACTION_ARGUMENT', 'cooldownMs');
      action = { kind: data.kind, shopId: text('shopId'), typeId: number('typeId', 1, 32767), count: number('count', 1, 2147483647),
        price: number('price', 0, Number.MAX_SAFE_INTEGER), cooldownId, cooldownMs }; break;
    }
    case 'daily-reward': action = { kind: data.kind, actionId: text('actionId'), credits: number('credits', 0, Number.MAX_SAFE_INTEGER), durationMs: number('durationMs', 1000, 2147483647000) }; break;
    case 'paid-block-activation':
      if (typeof data.active !== 'boolean') report('EXPECTED_BOOLEAN', 'active');
      action = { kind: data.kind, price: number('price', 0, Number.MAX_SAFE_INTEGER),
        x: number('x', -2147483648, 2147483647), y: number('y', -2147483648, 2147483647), z: number('z', -2147483648, 2147483647), active: data.active === true }; break;
  }
  return { action: diagnostics.length ? null : action, diagnostics };
}

/** Storage dependency selection is explicit; it never opens a connection. */
export function dialogueJournaledActionFeatures(action: DialogueJournaledAction): readonly DialoguePersistenceFeature[] {
  return [...DIALOGUE_JOURNALED_ACTIONS[action.kind].requiredPersistenceFeatures,
    ...(action.kind === 'stock-purchase' && action.cooldownId !== '' ? ['cooldowns'] as const : [])];
}

/** Validate the selected world profile, features and UTF-8 keys before lowering effects. */
export function validateDialogueJournaledActionPersistence(value: DialogueJournaledAction, persistence: unknown): DialogueJournaledActionDiagnostic[] {
  const decoded = decodeDialogueJournaledAction(value);
  if (decoded.action === null) return decoded.diagnostics;
  if (persistence === undefined || persistence === null) return [{ code: 'PERSISTENCE_REQUIRED', property: 'persistence' }];
  const declared = decodeDialoguePersistence(persistence);
  if (declared.persistence === null) return declared.diagnostics.map(d => ({ code: d.code, property: dialoguePersistenceProperty(d.property) }));
  const action = decoded.action, diagnostics: DialogueJournaledActionDiagnostic[] = [];
  for (const feature of dialogueJournaledActionFeatures(action)) if (!declared.persistence.features.includes(feature)) diagnostics.push({ code: 'PERSISTENCE_FEATURE_REQUIRED', property: 'persistence.features' });
  const key = action.kind === 'daily-reward' ? action.actionId : action.kind === 'stock-purchase' ? action.cooldownId : '';
  if (key !== '' && new TextEncoder().encode(declared.persistence.scope.moduleId + ':' + key).length > 255) {
    diagnostics.push({ code: 'PERSISTENCE_KEY_LIMIT', property: action.kind === 'daily-reward' ? 'actionId' : 'cooldownId' });
  }
  return diagnostics;
}

/** Pending paid activations must return through an unhooked explicit choice to the same attachment. */
export function validateDialogueJournaledConfirmation(action: DialogueJournaledAction, nodeId: string,
  reactions: readonly { readonly code: number; readonly target: string }[],
  nodes: ReadonlyMap<string, JournaledConfirmationNode>): DialogueJournaledActionDiagnostic[] {
  if (action.kind !== 'paid-block-activation') return [];
  const pendingId = reactions.find(r => r.code === 2)?.target;
  const pending = pendingId === undefined ? undefined : nodes.get(pendingId);
  if (pending === undefined || pending.hooked || pending.reactions.length !== 0 || pending.choices.length !== 1
      || pending.choices[0].target !== nodeId) return [{ code: 'PAID_CONFIRMATION_REQUIRED', property: 'reactions' }];
  return [];
}

/**
 * Prepare one attachment-owned first-party helper call, not an executed effect.
 * @param value Complete literal economy configuration.
 * @returns Owned source, typed metadata and bindings with one native intent UUID.
 * @throws For unknown, incomplete or out-of-domain arguments.
 * An interrupted operation may require reconciliation; automatic retry is never implied.
 */
export function createDialogueJournaledActionHook(value: DialogueJournaledAction): HookDefinition & { action: DialogueJournaledAction } {
  const decoded = decodeDialogueJournaledAction(value);
  if (!decoded.action) throw new Error(decoded.diagnostics[0].code + ': ' + decoded.diagnostics[0].property, { cause: { diagnostics: decoded.diagnostics } });
  const action = decoded.action;
  const names = Object.keys(DIALOGUE_JOURNALED_ACTIONS[action.kind].signature);
  const params = names.map(name => {
    const v: unknown = Reflect.get(action, name);
    return typeof v === 'string' ? luaStringLiteral(v) : String(v);
  });
  let body: string[];
  switch (action.kind) {
    case 'stock-purchase': body = ['if cooldownId == "" then return _stockPurchase(dialogObject, intent, shopId, typeId, count, price) end',
      'return _stockPurchase(dialogObject, intent, shopId, typeId, count, price, cooldownId, cooldownMs)']; break;
    case 'daily-reward': body = ['return _dailyReward(dialogObject, intent, actionId, credits, durationMs)']; break;
    case 'paid-block-activation': body = ['return _paidBlockActivation(dialogObject, intent, price, x, y, z, active)']; break;
  }
  return { funcName: '_npc_' + action.kind.replaceAll('-', '_'), body: [JOURNALED_ACTION_MARKER + action.kind, ...body],
    parameterNames: ['intent', ...names], params: [PURCHASE_INTENT_BINDING, ...params], action };
}

const seeds: Readonly<Record<DialogueJournaledAction['kind'], DialogueJournaledAction>> = {
  'stock-purchase': { kind: 'stock-purchase', shopId: 'shop', typeId: 1, count: 1, price: 0, cooldownId: '', cooldownMs: 0 },
  'daily-reward': { kind: 'daily-reward', actionId: 'bonus', credits: 0, durationMs: 1000 },
  'paid-block-activation': { kind: 'paid-block-activation', price: 0, x: 0, y: 0, z: 0, active: false },
};

/** Recognize only complete owned source/formals/bindings; importing Lua never executes it. */
export function readDialogueJournaledActionHook(source: string, names: readonly string[], args: readonly string[]): DialogueJournaledAction | null {
  const lines = source.split(/\r?\n/).map(line => line.trim());
  const owned = (line: string) => line === JOURNALED_ACTION_MARKER.trimEnd() || line.startsWith(JOURNALED_ACTION_MARKER);
  if (!owned(lines[0])) {
    if (lines.some(owned)) throw new Error('ALTERED_JOURNALED_ACTION_BODY');
    return null;
  }
  const kind = lines[0].slice(JOURNALED_ACTION_MARKER.length);
  if (!isDialogueJournaledActionKind(kind)) throw new Error('INVALID_JOURNALED_ACTION_METADATA');
  const template = createDialogueJournaledActionHook(seeds[kind]);
  if (lines.join('\n') !== template.body.join('\n') || JSON.stringify(names) !== JSON.stringify(template.parameterNames)
      || args.length !== names.length || args[0] !== PURCHASE_INTENT_BINDING) throw new Error('ALTERED_JOURNALED_ACTION_BODY');
  const data: Record<string, unknown> = { kind };
  try {
    for (let index = 1; index < names.length; index++) {
      const token = args[index];
      data[names[index]] = /^"(?:[^"\\]|\\.)*"$/.test(token) ? decodeLuaStringContent(token.slice(1, -1))
        : token === 'true' ? true : token === 'false' ? false : /^-?(?:0|[1-9]\d*)$/.test(token) ? Number(token) : undefined;
    }
  } catch { throw new Error('INVALID_JOURNALED_ACTION_METADATA'); }
  const decoded = decodeDialogueJournaledAction(data);
  if (!decoded.action) throw new Error('INVALID_JOURNALED_ACTION_METADATA');
  const expected = createDialogueJournaledActionHook(decoded.action);
  if (JSON.stringify(args) !== JSON.stringify(expected.params)) throw new Error('ALTERED_JOURNALED_ACTION_BINDINGS');
  return decoded.action;
}
