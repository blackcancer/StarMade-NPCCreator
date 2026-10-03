/** @fileoverview Typed, browser-independent action contracts, migrated by family. */
import type { HookDefinition } from './Hook.js';
import { createPositionHook } from './PositionHook.js';
import { createBlockGrantHook } from './BlockGrantHook.js';
import { luaStringLiteral } from '../emitter/LuaText.js';
import { createCreditHook } from './CreditHook.js';
import { createPricedHook, createMetaItemHook, ITEM_METHODS, type NativeEquipmentKind, type NativeMetaItemType } from './NativeItemHook.js';
import { DIALOGUE_QUEST_ACTIONS, createDialogueQuestActionHook, type DialogueQuestAction } from './DialogueQuestActions.js';
import { DIALOGUE_PERSISTENT_MUTATIONS, createDialoguePersistentMutationHook, type DialoguePersistentMutation } from './DialoguePersistentMutations.js';
import { DIALOGUE_JOURNALED_ACTIONS, createDialogueJournaledActionHook, type DialogueJournaledAction } from './DialogueJournaledActions.js';
import { createDialogueCommunicationHook, type DialogueCommunicationAction } from './DialogueCommunication.js';
import { createDialogueWithdrawalHook, type DialogueWithdrawalAction } from './DialogueInventory.js';
import { DIALOGUE_CAMPAIGN_ACTIONS, createDialogueCampaignHook, type DialogueCampaignAction } from './DialogueCampaigns.js';

/** Native integer actions are not delayed boolean conditions. */
export type DialogueAction =
  | DialogueCampaignAction
  | DialogueCommunicationAction
  | DialogueWithdrawalAction
  | DialogueQuestAction
  | DialoguePersistentMutation
  | DialogueJournaledAction
  | { readonly kind: 'gravity'; readonly active: boolean }
  | { readonly kind: 'hire' | 'dismiss' }
  | { readonly kind: 'grant-blocks'; readonly typeId: number; readonly count: number }
  | { readonly kind: 'activate-block'; readonly x: number; readonly y: number; readonly z: number; readonly active: boolean }
  | { readonly kind: 'toggle-block' | 'move-to'; readonly x: number; readonly y: number; readonly z: number }
  | { readonly kind: 'destroy-prefix'; readonly uidPrefix: string }
  | { readonly kind: 'adjust-credits'; readonly amount: number }
  | { readonly kind: 'spawn-crew'; readonly cost: number }
  | { readonly kind: 'grant-equipment'; readonly equipment: NativeEquipmentKind; readonly cost: number }
  | { readonly kind: 'grant-meta-item'; readonly metaType: NativeMetaItemType; readonly subType: number; readonly cost: number };

/** Public native profile; a return observation is never a world-save receipt. */
export interface DialogueNativeActionContract {
  readonly kind: DialogueAction['kind'];
  readonly capability: string;
  readonly nativeMethod: string;
  readonly effect: string;
  readonly scope: 'player' | 'npc' | 'world';
  readonly completion: 'request-only' | 'return-only';
  readonly resultType: 'integer';
  readonly results: readonly number[];
  readonly resultMeanings: Readonly<Record<number, string>>;
  readonly failures: readonly number[];
  readonly constraints: Readonly<Record<string, boolean>>;
  readonly signature: Readonly<Record<string, 'boolean' | 'positive-short' | 'positive-int' | 'int32' | 'nonempty-string'
    | 'safe-integer' | 'nonnegative-int' | 'int16' | 'equipment' | 'meta-type'
    | 'utf8-identity' | 'optional-utf8-identity' | 'nonnegative-short' | 'nonnegative-safe-integer'
    | 'literal-scalar' | 'nullable-scalar' | 'finite-number' | 'sql-identifier' | 'duration-ms'
    | 'scalar-or-reference' | 'nullable-scalar-or-reference' | 'number-or-reference' | 'boolean-or-reference'
    | 'int32-or-reference' | 'nonnegative-int-or-reference' | 'duration-ms-or-reference' | 'text' | 'message-type'>>;
  readonly ui: { readonly block: string; readonly field?: string; readonly fields?: readonly string[] };
}

/** Freeze all owned descriptor layers; field arrays are frozen at construction. */
function contract<T extends DialogueNativeActionContract>(value: T) {
  return Object.freeze({ ...value, results: Object.freeze(value.results), failures: Object.freeze(value.failures),
    resultMeanings: Object.freeze(value.resultMeanings), constraints: Object.freeze(value.constraints),
    signature: Object.freeze(value.signature), ui: Object.freeze(value.ui) });
}

/** The first qualified action contract; other families are not implied. */
const gravity = contract({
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

/** One explicit registry; unmigrated actions are not implied by their Lua bodies. */
export const DIALOGUE_ACTIONS = Object.freeze({
  ...DIALOGUE_CAMPAIGN_ACTIONS,
  ...DIALOGUE_QUEST_ACTIONS,
  ...DIALOGUE_PERSISTENT_MUTATIONS,
  ...DIALOGUE_JOURNALED_ACTIONS,
  gravity,
  hire: contract({ kind: 'hire', capability: 'native.crew.hire', nativeMethod: 'hireConverationPartner',
    effect: 'player.crew', scope: 'player', completion: 'return-only', resultType: 'integer',
    results: [0, -2, -3], resultMeanings: { 0: 'hired', '-2': 'crew-full-or-already-in-team', '-3': 'different-faction' },
    failures: [-2, -3], constraints: { free: true, requiresAiConversationPartner: true, requiresMatchingFaction: true },
    signature: {}, ui: { block: 'npc_hire' } }),
  dismiss: contract({ kind: 'dismiss', capability: 'native.crew.dismiss', nativeMethod: 'unhireConverationPartner',
    effect: 'player.crew', scope: 'player', completion: 'return-only', resultType: 'integer',
    results: [0, -1], resultMeanings: { 0: 'dismissed', '-1': 'not-in-team' }, failures: [-1],
    constraints: { requiresAiConversationPartner: true }, signature: {}, ui: { block: 'npc_unhire' } }),
  'grant-blocks': contract({ kind: 'grant-blocks', capability: 'native.inventory.grant-blocks', nativeMethod: 'giveType',
    effect: 'player.inventory', scope: 'player', completion: 'return-only', resultType: 'integer',
    results: [0, -1], resultMeanings: { 0: 'given', '-1': 'inventory-full' }, failures: [-1],
    constraints: { free: true, catalogMembershipRequiresQualification: true }, signature: { typeId: 'positive-short', count: 'positive-int' },
    ui: { block: 'npc_give_type', fields: Object.freeze(['TYPE_ID', 'COUNT']) } }),
  'activate-block': contract({ kind: 'activate-block', capability: 'native.world.activation', nativeMethod: 'activateBlock',
    effect: 'world.block-activation', scope: 'world', completion: 'request-only', resultType: 'integer',
    results: [0, 1, -1], resultMeanings: { 0: 'requested', 1: 'already-set', '-1': 'refused' }, failures: [-1],
    constraints: { requiresNpcStructureAffinity: true, usesNativeActivationState: true },
    signature: { x: 'int32', y: 'int32', z: 'int32', active: 'boolean' },
    ui: { block: 'npc_activate_block', fields: Object.freeze(['X', 'Y', 'Z', 'STATE']) } }),
  'toggle-block': contract({ kind: 'toggle-block', capability: 'native.world.activation', nativeMethod: 'activateBlockSwitch',
    effect: 'world.block-activation', scope: 'world', completion: 'request-only', resultType: 'integer',
    results: [0, -1], resultMeanings: { 0: 'requested', '-1': 'refused' }, failures: [-1],
    constraints: { requiresNpcStructureAffinity: true, usesNativeActivationState: true }, signature: { x: 'int32', y: 'int32', z: 'int32' },
    ui: { block: 'npc_activate_block', fields: Object.freeze(['X', 'Y', 'Z']) } }),
  'move-to': contract({ kind: 'move-to', capability: 'native.npc.movement', nativeMethod: 'moveTo',
    effect: 'npc.movement', scope: 'npc', completion: 'request-only', resultType: 'integer',
    results: [-1], resultMeanings: { '-1': 'request-returned-arrival-unconfirmed' }, failures: [],
    constraints: { requiresAiConversationPartner: true, arrivalRequiresSeparateObservation: true }, signature: { x: 'int32', y: 'int32', z: 'int32' },
    ui: { block: 'npc_move_to', fields: Object.freeze(['X', 'Y', 'Z']) } }),
  'destroy-prefix': contract({ kind: 'destroy-prefix', capability: 'native.world.destroy-prefix', nativeMethod: 'destroyShip',
    effect: 'world.entity-deletion', scope: 'world', completion: 'request-only', resultType: 'integer',
    results: [1, -1], resultMeanings: { 1: 'deletion-requested', '-1': 'not-found' }, failures: [-1],
    constraints: { dangerousPrefixMatch: true, exactEntityIdentity: false }, signature: { uidPrefix: 'nonempty-string' },
    ui: { block: 'npc_destroy_ship', fields: Object.freeze(['UID']) } }),
  'adjust-credits': contract({ kind: 'adjust-credits', capability: 'native.player.credits.adjust', nativeMethod: 'getCredits / setCredits',
    effect: 'player.credits', scope: 'player', completion: 'return-only', resultType: 'integer',
    results: [0, -1], resultMeanings: { 0: 'write-confirmed', '-1': 'missing-player-or-insufficient-credits' }, failures: [-1],
    constraints: { nonIdempotent: true, exactSafeIntegerBalance: true, nativeSaveConfirmed: false, sqlTransaction: false },
    signature: { amount: 'safe-integer' }, ui: { block: 'npc_give_credits', fields: Object.freeze(['AMOUNT']) } }),
  'set-conversation-state': contract({ kind: 'set-conversation-state', capability: 'native.dialog.conversation-state.write', nativeMethod: 'setConversationState',
    effect: 'player-npc.conversation-state', scope: 'npc', completion: 'return-only', resultType: 'integer',
    results: [0, -1], resultMeanings: { 0: 'state-set', '-1': 'partner-not-ai-player' }, failures: [-1],
    constraints: { playerScoped: true, nativeSaveConfirmed: false }, signature: { state: 'text' },
    ui: { block: 'npc_set_conv_state', fields: Object.freeze(['STATE']) } }),
  'hud-message': contract({ kind: 'hud-message', capability: 'native.player.message.send', nativeMethod: 'sendServerMessage',
    effect: 'player.communication', scope: 'player', completion: 'request-only', resultType: 'integer',
    results: [0], resultMeanings: { 0: 'processed-not-delivery-confirmed' }, failures: [],
    constraints: { missingPlayerSkipsDelivery: true, networkDeliveryConfirmed: false, receiverPlayerIdRequired: true },
    signature: { text: 'text', messageType: 'message-type' }, ui: { block: 'npc_send_message', fields: Object.freeze(['TEXT', 'TYPE']) } }),
  'withdraw-blocks': contract({ kind: 'withdraw-blocks', capability: 'native.inventory.withdraw', nativeMethod: 'decreaseBatch / sendInventoryModification',
    effect: 'player.inventory-withdrawal', scope: 'player', completion: 'return-only', resultType: 'integer',
    results: [0, -1], resultMeanings: { 0: 'quantity-decrease-confirmed', '-1': 'missing-player-inventory-or-insufficient-quantity' }, failures: [-1],
    constraints: { nonIdempotent: true, automaticRetry: false, journaled: false, nativeSaveConfirmed: false, notificationMayFailAfterMutation: true },
    signature: { typeId: 'positive-short', count: 'positive-int' }, ui: { block: 'npc_take_item', fields: Object.freeze(['ITEM_TYPE', 'COUNT']) } }),
  'spawn-crew': contract({ kind: 'spawn-crew', capability: 'native.crew.spawn', nativeMethod: 'spawnCrew',
    effect: 'player.crew-creation', scope: 'player', completion: 'request-only', resultType: 'integer',
    results: [0, -1, -2], resultMeanings: { 0: 'creation-requested', '-1': 'insufficient-credits', '-2': 'crew-full' }, failures: [-1, -2],
    constraints: { nonIdempotent: true, asynchronousCreation: true, completionRequiresSeparateObservation: true, sqlTransaction: false },
    signature: { cost: 'nonnegative-int' }, ui: { block: 'npc_spawn_crew', fields: Object.freeze(['PRICE']) } }),
  'grant-equipment': contract({ kind: 'grant-equipment', capability: 'native.inventory.priced-equipment', nativeMethod: Object.values(ITEM_METHODS).join(' / '),
    effect: 'player.inventory-and-credits', scope: 'player', completion: 'return-only', resultType: 'integer',
    results: [0, -1, -2], resultMeanings: { 0: 'given', '-1': 'insufficient-credits', '-2': 'inventory-full' }, failures: [-1, -2],
    constraints: { nonIdempotent: true, catalogMembershipRequiresQualification: true, sqlTransaction: false, nativeSaveConfirmed: false },
    signature: { equipment: 'equipment', cost: 'nonnegative-int' }, ui: { block: 'npc_sell_item', fields: Object.freeze(['ITEM', 'PRICE']) } }),
  'grant-meta-item': contract({ kind: 'grant-meta-item', capability: 'native.inventory.priced-meta-item', nativeMethod: 'giveMetaItem',
    effect: 'player.inventory-and-credits', scope: 'player', completion: 'return-only', resultType: 'integer',
    results: [0, -1, -2], resultMeanings: { 0: 'given', '-1': 'insufficient-credits', '-2': 'inventory-full' }, failures: [-1, -2],
    constraints: { nonIdempotent: true, catalogMembershipRequiresQualification: true, sqlTransaction: false, nativeSaveConfirmed: false },
    signature: { metaType: 'meta-type', subType: 'int16', cost: 'nonnegative-int' },
    ui: { block: 'npc_give_meta_item', fields: Object.freeze(['META_TYPE', 'SUB_TYPE', 'COST']) } }),
});

/** Own-key lookup prevents Object prototype names from becoming capabilities. */
export function isDialogueActionKind(kind: unknown): kind is DialogueAction['kind'] {
  return typeof kind === 'string' && Object.hasOwn(DIALOGUE_ACTIONS, kind);
}

/** Unknown actions are unsupported, never simulated or exported as success. */
export function dialogueActionContract<K extends DialogueAction['kind']>(kind: K): typeof DIALOGUE_ACTIONS[K] {
  if (!isDialogueActionKind(kind)) throw new Error('Unsupported dialogue action: ' + kind);
  return DIALOGUE_ACTIONS[kind];
}

/** Share native semantics without executing game operations in the compiler. */
export function createDialogueActionHook(action: DialogueAction): HookDefinition {
  dialogueActionContract(action.kind);
  let hook: HookDefinition;
  switch (action.kind) {
    case 'campaign-transition': return createDialogueCampaignHook(action);
    case 'set-conversation-state': case 'hud-message': return createDialogueCommunicationHook(action);
    case 'withdraw-blocks': return createDialogueWithdrawalHook(action);
    case 'stock-purchase': case 'daily-reward': case 'paid-block-activation':
      return createDialogueJournaledActionHook(action);
    case 'memory-set': case 'memory-increment': case 'flag-set':
    case 'reputation-set': case 'reputation-add': case 'reputation-reset':
    case 'cooldown-set': case 'cooldown-clear': case 'stock-initialize': case 'stock-add': case 'stock-set':
    case 'world-set': case 'table-set': case 'table-increment':
      return createDialoguePersistentMutationHook(action);
    case 'quest-start': case 'quest-set-step': case 'quest-fail': case 'quest-handover': case 'quest-complete': case 'quest-reward': case 'quest-offer-status':
      hook = createDialogueQuestActionHook(action); break;
    case 'gravity':
      if (typeof action.active !== 'boolean') throw new Error('Gravity state must be a boolean');
      hook = { funcName: `giveGravityHook_${action.active ? 'on' : 'off'}`, body: [`return dialogObject:giveGravity(${action.active});`] }; break;
    case 'hire': hook = { funcName: 'hireHookFunc', body: ['return dialogObject:hireConverationPartner();'] }; break;
    case 'dismiss': hook = { funcName: 'unhireHookFunc', body: ['return dialogObject:unhireConverationPartner();'] }; break;
    case 'grant-blocks': hook = createBlockGrantHook(action.typeId, action.count); break;
    case 'activate-block': hook = createPositionHook('activateBlock', [action.x, action.y, action.z], action.active); break;
    case 'toggle-block': hook = createPositionHook('activateBlockSwitch', [action.x, action.y, action.z]); break;
    case 'move-to': hook = createPositionHook('moveTo', [action.x, action.y, action.z]); break;
    case 'destroy-prefix':
      if (typeof action.uidPrefix !== 'string' || action.uidPrefix.trim() === '') throw new Error('Destruction requires a nonempty UID prefix');
      hook = { funcName: 'destroyShipHook', parameterNames: ['uidPrefix'], params: [luaStringLiteral(action.uidPrefix)], body: ['return dialogObject:destroyShip(uidPrefix);'] }; break;
    case 'adjust-credits':
      if (typeof action.amount !== 'number') throw new Error('INVALID_CREDIT_AMOUNT');
      hook = createCreditHook(action.amount); break;
    case 'spawn-crew': hook = createPricedHook('spawnCrew', action.cost); break;
    case 'grant-equipment':
      if (!Object.hasOwn(ITEM_METHODS, action.equipment)) throw new Error('INVALID_EQUIPMENT');
      hook = createPricedHook(ITEM_METHODS[action.equipment], action.cost); break;
    case 'grant-meta-item': hook = createMetaItemHook(action.metaType, action.subType, action.cost); break;
  }
  return { ...hook, action: { ...action } };
}
