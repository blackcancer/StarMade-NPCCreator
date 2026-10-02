/**
 * @fileoverview StarMade-NPCCreator Public API
 *
 * Fluent TypeScript API for generating StarMade NPC Lua dialog scripts.
 * Covers all dialogObject methods exposed by the Java AICreatureDialogAI class,
 * includes HSQLDB storage and offline HSQLDB migration tooling.
 * Native effects and release acceptance remain subject to qualification.
 *
 * @author InitSysRev
 * @version 2.0.0
 */

// Core
export type { DialogObject } from './core/DialogObject.js';
export { JAVA_CLASSES, HOOK_RESULT } from './core/DialogObject.js';

export { DialogNode } from './core/DialogNode.js';
export type { Reaction, DialogueMenuKind } from './core/DialogNode.js';

export type { HookDefinition } from './core/Hook.js';
export { Hooks } from './core/Hook.js';

export { ScriptDefinition } from './core/ScriptDefinition.js';
export type { ScriptOptions } from './core/ScriptDefinition.js';

export { DialogBuilder, NodeBuilder } from './core/DialogBuilder.js';

// Incremental shared compiler and loss-averse authoring adapters.
export { compileDialogue, validateDialogue } from './core/DialogueIR.js';
export type { DialogueIR, DialogueIRNode, DialogueDiagnostic, DialogueSourceSpan } from './core/DialogueIR.js';
export { decodeDialogueInput, DIALOGUE_INPUT_LIMITS, DialogueInputError } from './core/DialogueInput.js';
export type { DialogueInputResult } from './core/DialogueInput.js';
export { dialogueFromScript, dialogueFromGenerator } from './core/DialogueAdapters.js';
export type { DialogueAdapterResult, DialogueGeneratorInput } from './core/DialogueAdapters.js';
export { dialogueActionContract, DIALOGUE_ACTIONS } from './core/DialogueActions.js';
export type { DialogueAction, DialogueNativeActionContract } from './core/DialogueActions.js';
export { DIALOGUE_QUEST_ACTIONS, dialogueQuestActionContract, decodeDialogueQuestAction } from './core/DialogueQuestActions.js';
export type { DialogueQuestAction, DialogueQuestActionContract, DialogueQuestDiagnostic } from './core/DialogueQuestActions.js';
export type { NativeEquipmentKind, NativeMetaItemType } from './core/NativeItemHook.js';
export { decodeDialogueCustomEffect, DIALOGUE_CUSTOM_EFFECT_LIMITS } from './core/DialogueCustomEffects.js';
export type { DialogueCustomEffect, DialogueCustomEffectDiagnostic } from './core/DialogueCustomEffects.js';
export { decodeDialoguePersistence, DIALOGUE_PERSISTENCE_FEATURES, DIALOGUE_PERSISTENCE_LIMITS } from './db/DialoguePersistence.js';
export type { DialoguePersistence, DialoguePersistenceFeature, DialoguePersistenceDiagnostic } from './db/DialoguePersistence.js';
export { compileDialogueCondition, decodeDialogueCondition, DIALOGUE_CONDITIONS, DIALOGUE_CONDITION_LIMITS,
  DIALOGUE_CONDITION_ROUTING } from './core/DialogueConditions.js';
export type { DialogueCondition, DialogueComparison, DialogueConditionDiagnostic, DialogueConditionInputResult } from './core/DialogueConditions.js';
export type { DialoguePersistentCondition } from './core/DialogueConditions.js';
export { DIALOGUE_PERSISTENT_READS, decodeDialoguePersistentRead, compileDialoguePersistentRead,
  validateDialoguePersistentReadPersistence } from './core/DialoguePersistentReads.js';
export type { DialoguePersistentRead, DialoguePersistentReadDiagnostic } from './core/DialoguePersistentReads.js';
export { DIALOGUE_PERSISTENT_MUTATIONS, decodeDialoguePersistentMutation,
  validateDialoguePersistentMutationPersistence } from './core/DialoguePersistentMutations.js';
export type { DialoguePersistentMutation, DialogueMutationScalar, DialoguePersistentMutationDiagnostic } from './core/DialoguePersistentMutations.js';
export type {
  DialogueActorContext, DialoguePortRead, DialogueMutationObservation, DialogueOperation,
  DialogueClockPort, DialogueIdentityPort, DialogueInventoryPort, DialogueCreditsPort,
  DialogueDataOwner, DialoguePersistenceAddress, DialoguePersistentValue, DialoguePersistenceEntry,
  DialoguePersistencePort, DialogueGravityRequestResult, DialogueGravityPort, DialogueRuntimePorts,
} from './core/DialogueRuntimePorts.js';
export { runDialogueCli, DIALOGUE_CLI_USAGE } from './cli/DialogueCommand.js';
export type { DialogueCliIO } from './cli/DialogueCommand.js';

// Emitter
export { LuaEmitter } from './emitter/LuaEmitter.js';

// HSQLDB is the sole storage provider. The old constructor rejects migration by renaming.
export { HsqlState } from './db/HsqlState.js';
export type { TableSchema, HsqlStateOptions } from './db/HsqlState.js';
export { SqliteState } from './db/SqliteState.js';

// Offline HSQLDB legacy-data quarantine; never run automatically on dialog load.
export { emitLegacyMigration } from './db/LegacyMigration.js';
export type { LegacyMigrationOptions } from './db/LegacyMigration.js';
