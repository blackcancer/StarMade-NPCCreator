/** @fileoverview Closed quest actions over the qualified world-bound HSQLDB runtime. */
import type { HookDefinition } from './Hook.js';
import { luaStringLiteral } from '../emitter/LuaText.js';
import { QUEST_INVOCATION_BINDING } from '../db/QuestEffects.js';
import type { PersistenceScope } from '../db/PersistenceScope.js';
import type { DialoguePersistenceFeature } from '../db/DialoguePersistence.js';

/** Explicit literals; invocation identities belong to native attachments, not authors. */
export type DialogueQuestAction =
  | { readonly kind: 'quest-start' | 'quest-set-step'; readonly questId: string; readonly step: number }
  | { readonly kind: 'quest-fail' | 'quest-offer-status'; readonly questId: string }
  | { readonly kind: 'quest-handover'; readonly questId: string; readonly operationId: string;
      readonly typeId: number; readonly count: number; readonly nextStep: number }
  | { readonly kind: 'quest-complete'; readonly questId: string; readonly credits: number;
      readonly typeId: number; readonly count: number }
  | { readonly kind: 'quest-reward'; readonly questId: string; readonly operationId: string;
      readonly credits: number; readonly typeId: number; readonly count: number;
      readonly reputationNpcId: string; readonly reputationDelta: number; readonly flagName: string; readonly flagValue: boolean };

export interface DialogueQuestDiagnostic { readonly code: string; readonly property: string }
const baseFields = ['questId'];
const fields = Object.freeze({
  'quest-start': Object.freeze([...baseFields, 'step']),
  'quest-set-step': Object.freeze([...baseFields, 'step']),
  'quest-fail': Object.freeze([...baseFields]),
  'quest-offer-status': Object.freeze([...baseFields]),
  'quest-handover': Object.freeze([...baseFields, 'operationId', 'typeId', 'count', 'nextStep']),
  'quest-complete': Object.freeze([...baseFields, 'credits', 'typeId', 'count']),
  'quest-reward': Object.freeze([...baseFields, 'operationId', 'credits', 'typeId', 'count',
    'reputationNpcId', 'reputationDelta', 'flagName', 'flagValue']),
});

/** Qualified helper observations, not direct Java methods or atomic world saves. */
export interface DialogueQuestActionContract {
  readonly kind: DialogueQuestAction['kind'];
  readonly capability: string;
  readonly execution: 'qualified-lua-helper';
  readonly nativeMethod: '_questChange' | '_questTake' | '_questReward' | '_questStatus';
  readonly effect: string;
  readonly scope: 'player';
  readonly completion: 'return-only';
  readonly resultType: 'integer';
  readonly results: readonly number[];
  readonly resultMeanings: Readonly<Record<number, string>>;
  readonly failures: readonly number[];
  readonly constraints: Readonly<Record<string, boolean>>;
  readonly signature: Readonly<Record<string, 'utf8-identity' | 'optional-utf8-identity' | 'nonnegative-int'
    | 'positive-int' | 'positive-short' | 'nonnegative-short' | 'nonnegative-safe-integer' | 'int32' | 'boolean'>>;
  readonly requiredPersistenceFeatures: readonly DialoguePersistenceFeature[];
  readonly ui: { readonly block: string; readonly fields: readonly string[] };
}

function contract(value: Omit<DialogueQuestActionContract, 'execution' | 'scope' | 'completion' | 'resultType'
  | 'constraints' | 'requiredPersistenceFeatures'>): DialogueQuestActionContract {
  return Object.freeze({ ...value, execution: 'qualified-lua-helper', scope: 'player', completion: 'return-only', resultType: 'integer',
    constraints: Object.freeze({ requiresWorldBoundHsql: true, journaled: value.kind !== 'quest-offer-status', worldSaveAtomic: false, automaticRetry: false }),
    requiredPersistenceFeatures: Object.freeze(value.kind === 'quest-offer-status' ? ['quests'] as const : ['quests', 'quest-effects'] as const),
    results: Object.freeze(value.results), resultMeanings: Object.freeze(value.resultMeanings), failures: Object.freeze(value.failures),
    signature: Object.freeze(value.signature), ui: Object.freeze({ ...value.ui, fields: Object.freeze(value.ui.fields) }) });
}

const changeMeaning = Object.freeze({ 0: 'state-journal-confirmed-or-already-committed' });
const identitySignature = Object.freeze({ questId: 'utf8-identity' as const });
const rewardSignature = Object.freeze({ ...identitySignature, credits: 'nonnegative-safe-integer' as const,
  typeId: 'nonnegative-short' as const, count: 'nonnegative-int' as const });

/** One explicit registry; thrown reconciliation failures are not successful numeric outcomes. */
export const DIALOGUE_QUEST_ACTIONS = Object.freeze({
  'quest-offer-status': contract({ kind: 'quest-offer-status', capability: 'persistence.quest.status', nativeMethod: '_questStatus', effect: 'none',
    results: [0, 1, 2], resultMeanings: { 0: 'none-or-failed-offer-allowed', 1: 'already-active', 2: 'already-complete' }, failures: [],
    signature: identitySignature, ui: { block: 'npc_quest_offer_advanced', fields: ['QUEST_ID'] } }),
  'quest-start': contract({ kind: 'quest-start', capability: 'persistence.quest.state', nativeMethod: '_questChange', effect: 'player.quest-state',
    results: [0], resultMeanings: changeMeaning, failures: [], signature: { ...identitySignature, step: 'nonnegative-int' },
    ui: { block: 'npc_quest_start', fields: ['QUEST_ID', 'STEP'] } }),
  'quest-set-step': contract({ kind: 'quest-set-step', capability: 'persistence.quest.state', nativeMethod: '_questChange', effect: 'player.quest-state',
    results: [0], resultMeanings: changeMeaning, failures: [], signature: { ...identitySignature, step: 'nonnegative-int' },
    ui: { block: 'npc_quest_set_step', fields: ['QUEST_ID', 'STEP'] } }),
  'quest-fail': contract({ kind: 'quest-fail', capability: 'persistence.quest.state', nativeMethod: '_questChange', effect: 'player.quest-state',
    results: [0], resultMeanings: changeMeaning, failures: [], signature: identitySignature,
    ui: { block: 'npc_quest_fail', fields: ['QUEST_ID'] } }),
  'quest-handover': contract({ kind: 'quest-handover', capability: 'persistence.quest.handover', nativeMethod: '_questTake', effect: 'player.inventory-and-quest-state',
    results: [0, -1], resultMeanings: { 0: 'handover-journal-confirmed-or-already-committed', '-1': 'inventory-unavailable-or-handover-refused' }, failures: [-1],
    signature: { ...identitySignature, operationId: 'utf8-identity', typeId: 'positive-short', count: 'positive-int', nextStep: 'positive-int' },
    ui: { block: 'npc_take_item', fields: ['QUEST_ID', 'OPERATION_ID', 'ITEM_TYPE', 'COUNT', 'STEP'] } }),
  'quest-complete': contract({ kind: 'quest-complete', capability: 'persistence.quest.reward', nativeMethod: '_questReward', effect: 'player.quest-state-and-reward',
    results: [0, 1], resultMeanings: { 0: 'completion-journal-confirmed-or-already-committed', 1: 'reward-refused-before-delivery' }, failures: [1], signature: rewardSignature,
    ui: { block: 'npc_quest_complete', fields: ['QUEST_ID', 'REWARD_CREDITS', 'REWARD_ITEM', 'REWARD_COUNT'] } }),
  'quest-reward': contract({ kind: 'quest-reward', capability: 'persistence.quest.reward', nativeMethod: '_questReward', effect: 'player.quest-reward-and-optional-sql-effects',
    results: [0, 1], resultMeanings: { 0: 'reward-journal-confirmed-or-already-committed', 1: 'reward-refused-before-delivery' }, failures: [1],
    signature: { ...rewardSignature, operationId: 'utf8-identity', reputationNpcId: 'optional-utf8-identity', reputationDelta: 'int32',
      flagName: 'optional-utf8-identity', flagValue: 'boolean' },
    ui: { block: 'npc_quest_reward', fields: ['QUEST_ID', 'OPERATION_ID', 'CREDITS', 'ITEM', 'COUNT', 'NPC_ID', 'REP_DELTA', 'FLAG_NAME', 'FLAG_VALUE'] } }),
});

/** Own-key lookup rejects fabricated helper capabilities. */
export function dialogueQuestActionContract(kind: DialogueQuestAction['kind']): DialogueQuestActionContract {
  if (!isDialogueQuestActionKind(kind)) throw new Error('Unsupported quest action: ' + kind);
  return DIALOGUE_QUEST_ACTIONS[kind];
}

/** Recognize only owned discriminants; prototype names are not actions. */
export function isDialogueQuestActionKind(kind: unknown): kind is DialogueQuestAction['kind'] {
  return typeof kind === 'string' && Object.hasOwn(fields, kind);
}

/**
 * Decode complete literal actions without Lua evaluation or numeric coercion.
 * @param value Untrusted compilation data, not an existing quest row.
 * @returns A fresh action or blocking field diagnostics; never partial actions.
 */
export function decodeDialogueQuestAction(value: unknown): {
  action: DialogueQuestAction | null; diagnostics: DialogueQuestDiagnostic[];
} {
  const diagnostics: DialogueQuestDiagnostic[] = [];
  const report = (code: string, property: string) => { diagnostics.push({ code, property }); };
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    report('EXPECTED_OBJECT', ''); return { action: null, diagnostics };
  }
  const data = value as Record<string, unknown>;
  if (!isDialogueQuestActionKind(data.kind)) { report('UNSUPPORTED_ACTION', 'kind'); return { action: null, diagnostics }; }
  for (const key of Object.keys(data)) if (key !== 'kind' && !fields[data.kind].includes(key)) report('UNSUPPORTED_PROPERTY', key);
  const text = (key: string, empty = false): string => {
    const candidate = data[key];
    if (typeof candidate !== 'string') { report('EXPECTED_STRING', key); return ''; }
    if ((!empty && candidate === '') || new TextEncoder().encode(candidate).length > 255) report('INVALID_ACTION_ARGUMENT', key);
    return candidate;
  };
  const number = (key: string, minimum: number, maximum: number): number => {
    const candidate = data[key];
    if (typeof candidate !== 'number') { report('EXPECTED_NUMBER', key); return 0; }
    if (!Number.isSafeInteger(candidate) || candidate < minimum || candidate > maximum) report('INVALID_ACTION_ARGUMENT', key);
    return candidate;
  };
  const questId = text('questId');
  let action: DialogueQuestAction;
  switch (data.kind) {
    case 'quest-start': case 'quest-set-step':
      action = { kind: data.kind, questId, step: number('step', 0, 2147483647) }; break;
    case 'quest-fail': case 'quest-offer-status': action = { kind: data.kind, questId }; break;
    case 'quest-handover':
      action = { kind: data.kind, questId, operationId: text('operationId'), typeId: number('typeId', 1, 32767),
        count: number('count', 1, 2147483647), nextStep: number('nextStep', 1, 2147483647) }; break;
    case 'quest-complete': case 'quest-reward': {
      const credits = number('credits', 0, Number.MAX_SAFE_INTEGER), typeId = number('typeId', 0, 32767), count = number('count', 0, 2147483647);
      if ((typeId === 0) !== (count === 0)) report('INCOMPLETE_QUEST_ITEM_REWARD', 'count');
      if (data.kind === 'quest-complete') action = { kind: data.kind, questId, credits, typeId, count };
      else {
        const reputationNpcId = text('reputationNpcId', true), reputationDelta = number('reputationDelta', -2147483648, 2147483647);
        if (reputationDelta !== 0 && reputationNpcId === '') report('INVALID_ACTION_ARGUMENT', 'reputationNpcId');
        if (typeof data.flagValue !== 'boolean') report('EXPECTED_BOOLEAN', 'flagValue');
        action = { kind: data.kind, questId, credits, typeId, count, operationId: text('operationId'),
          reputationNpcId, reputationDelta, flagName: text('flagName', true), flagValue: data.flagValue === true };
      }
      break;
    }
  }
  return { action: diagnostics.length ? null : action, diagnostics };
}

/** Required helpers are explicit dependencies, not permission to infer custom effects. */
export function dialogueQuestActionFeatures(action: DialogueQuestAction): readonly DialoguePersistenceFeature[] {
  const features: DialoguePersistenceFeature[] = action.kind === 'quest-offer-status' ? ['quests'] : ['quests', 'quest-effects'];
  if (action.kind === 'quest-reward') {
    if (action.reputationDelta !== 0) features.push('reputation');
    if (action.flagName !== '') features.push('memory');
  }
  return features;
}

/** Enforce the native UTF-8 module-key budget before emitting a valid action. */
export function validateDialogueQuestActionScope(action: DialogueQuestAction, scope: PersistenceScope): DialogueQuestDiagnostic[] {
  const diagnostics: DialogueQuestDiagnostic[] = [];
  const room = 255 - new TextEncoder().encode(scope.moduleId).length - 1;
  if (new TextEncoder().encode(action.questId).length > room) diagnostics.push({ code: 'PERSISTENCE_KEY_LIMIT', property: 'questId' });
  if (action.kind === 'quest-reward' && action.flagName !== '' && new TextEncoder().encode('flag:' + action.flagName).length > room) {
    diagnostics.push({ code: 'PERSISTENCE_KEY_LIMIT', property: 'flagName' });
  }
  return diagnostics;
}

/**
 * Build a canonical helper hook with attachment-owned invocation and literals.
 * @param value A complete quest action; every parameter is revalidated.
 * @returns First-party Lua source, never an executed JDBC/native operation.
 * @throws If the action is incomplete, unknown or contains executable expressions.
 * A confirmed journal result is not an atomic whole-world save receipt.
 */
export function createDialogueQuestActionHook(value: DialogueQuestAction): HookDefinition {
  const decoded = decodeDialogueQuestAction(value);
  if (!decoded.action) throw new Error(decoded.diagnostics[0].code + ': ' + decoded.diagnostics[0].property);
  const action = decoded.action;
  const identity = luaStringLiteral(action.questId);
  const base = { funcName: '_npc_' + action.kind.replaceAll('-', '_'),
    parameterNames: ['invocation', 'questId'], params: [QUEST_INVOCATION_BINDING, identity] };
  switch (action.kind) {
    case 'quest-offer-status': return { funcName: base.funcName, parameterNames: ['questId'], params: [identity], body: [
      'local player = _playerKey(dialogObject)', 'local status = _questStatus(player, questId)',
      'if status == "complete" then return 2 end', 'if status == "active" then return 1 end', 'return 0'] };
    case 'quest-start': case 'quest-set-step':
      return { ...base, parameterNames: [...base.parameterNames, 'step'], params: [...base.params, String(action.step)],
        body: [`return _questChange(dialogObject, invocation, questId, "${action.kind === 'quest-start' ? 'start' : 'step'}", step)`] };
    case 'quest-fail': return { ...base, body: ['return _questChange(dialogObject, invocation, questId, "fail", 0)'] };
    case 'quest-handover':
      return { ...base, parameterNames: [...base.parameterNames, 'operationId', 'typeId', 'count', 'nextStep'],
        params: [...base.params, luaStringLiteral(action.operationId), String(action.typeId), String(action.count), String(action.nextStep)],
        body: ['return _questTake(dialogObject, invocation, questId, operationId, typeId, count, nextStep)'] };
    case 'quest-complete':
      return { ...base, parameterNames: [...base.parameterNames, 'credits', 'typeId', 'count'],
        params: [...base.params, String(action.credits), String(action.typeId), String(action.count)],
        body: ['return _questReward(dialogObject, invocation, questId, "complete", true, credits, typeId, count, "", 0, "", true)'] };
    case 'quest-reward':
      return { ...base, parameterNames: [...base.parameterNames, 'operationId', 'credits', 'typeId', 'count',
        'reputationNpcId', 'reputationDelta', 'flagName', 'flagValue'],
        params: [...base.params, luaStringLiteral(action.operationId), String(action.credits), String(action.typeId), String(action.count),
          luaStringLiteral(action.reputationNpcId), String(action.reputationDelta), luaStringLiteral(action.flagName), String(action.flagValue)],
        body: ['return _questReward(dialogObject, invocation, questId, operationId, false, credits, typeId, count, reputationNpcId, reputationDelta, flagName, flagValue)'] };
  }
}
