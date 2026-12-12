/**
 * @fileoverview StarMade-NPCCreator Public API
 *
 * Fluent TypeScript API for generating StarMade NPC Lua dialog scripts.
 * Covers all dialogObject methods exposed by the Java AICreatureDialogAI class,
 * includes HSQLDB storage and offline HSQLDB migration tooling.
 * Native effects and release acceptance remain subject to qualification.
 *
 * @author InitSysRev
 * @version 3.0.0-dev.0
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
export { compileDialogue, validateDialogue, DIALOGUE_SQL_READ_BATCH_OPTIONS } from './core/DialogueIR.js';
export type { DialogueIR, DialogueIRNode, DialogueDiagnostic, DialogueSourceSpan, DialogueCompilationOptions } from './core/DialogueIR.js';
export { decodeDialogueInput, DIALOGUE_INPUT_LIMITS, DialogueInputError } from './core/DialogueInput.js';
export type { DialogueInputResult } from './core/DialogueInput.js';
export { dialogueFromScript, dialogueFromGenerator } from './core/DialogueAdapters.js';
export type { DialogueAdapterResult, DialogueGeneratorInput } from './core/DialogueAdapters.js';
export { dialogueFromVisualAuthoring } from './core/DialogueAuthoringContext.js';
export type { DialogueCompilationContext, DialogueNodeOrigin } from './core/DialogueAuthoringContext.js';
export type { DialogueDeclarationSourceSpan } from './core/NativeDialogueProgram.js';
export { DIALOGUE_REGISTRY, dialogueRegistryBindings, dialogueRequiredCapabilities } from './core/DialogueRegistry.js';
export { DIALOGUE_EDITOR_CONTRACTS, dialogueEditorContract } from './core/DialogueEditorContracts.js';
export type { DialogueEditorContract, DialogueEditorContractReference, DialogueEditorStage, DialogueEditorStageRole,
  DialogueEditorVariant, DialogueEditorProfile, DialogueEditorArgumentBinding, DialogueEditorUnitConversion } from './core/DialogueEditorContracts.js';
export type { DialogueRegistryBinding } from './core/DialogueRegistry.js';
export { dialogueRuntimeRequirements, DIALOGUE_RUNTIME_SERVICES } from './core/DialogueRuntimeRequirements.js';
export type { DialogueRuntimeRequirements, DialogueRuntimeService, DialogueRuntimeServiceId,
  DialogueNodeRuntimeRequirements, DialogueCustomRuntimeBoundary } from './core/DialogueRuntimeRequirements.js';
export { dialogueActionContract, DIALOGUE_ACTIONS } from './core/DialogueActions.js';
export type { DialogueAction, DialogueNativeActionContract } from './core/DialogueActions.js';
export { DIALOGUE_QUEST_ACTIONS, dialogueQuestActionContract, decodeDialogueQuestAction } from './core/DialogueQuestActions.js';
export type { DialogueQuestAction, DialogueQuestActionContract, DialogueQuestDiagnostic } from './core/DialogueQuestActions.js';
export type { NativeEquipmentKind, NativeMetaItemType } from './core/NativeItemHook.js';
export { decodeDialogueCustomEffect, createDialogueCustomEffectHook, readDialogueCustomEffectHook,
  DIALOGUE_CUSTOM_EFFECT_LIMITS, DIALOGUE_CUSTOM_EFFECT_MARKER } from './core/DialogueCustomEffects.js';
export type { DialogueCustomEffect, DialogueCustomEffectDiagnostic } from './core/DialogueCustomEffects.js';
export { decodeDialoguePersistence, emitDialoguePersistenceWithSourceMap, DIALOGUE_PERSISTENCE_FEATURES, DIALOGUE_PERSISTENCE_LIMITS } from './db/DialoguePersistence.js';
export type { DialoguePersistence, DialoguePersistenceFeature, DialoguePersistenceDiagnostic } from './db/DialoguePersistence.js';
export { compileDialogueCondition, decodeDialogueCondition, DIALOGUE_CONDITIONS, DIALOGUE_CONDITION_LIMITS,
  DIALOGUE_CONDITION_ROUTING } from './core/DialogueConditions.js';
export type { DialogueCondition, DialogueComparison, DialogueConditionDiagnostic, DialogueConditionInputResult } from './core/DialogueConditions.js';
export { decodeDialogueWait, startDialogueWait, pollDialogueWait, completeDialogueWait, DIALOGUE_WAIT_CONTRACT, DIALOGUE_WAIT_LIMITS } from './core/DialogueWaits.js';
export type { DialogueWait, DialogueWaitState, DialogueWaitTerminal, DialogueWaitReceipt, DialogueWaitCode, DialogueWaitReason, DialogueWaitPorts, DialogueWaitPoll, DialogueWaitDiagnostic } from './core/DialogueWaits.js';
export { createDialogueWaitHook, readDialogueWaitHook, DIALOGUE_WAIT_MARKER } from './core/DialogueWaitAuthoring.js';
export type { DialoguePersistentCondition } from './core/DialogueConditions.js';
export { DIALOGUE_PERSISTENT_READS, decodeDialoguePersistentRead, compileDialoguePersistentRead,
  validateDialoguePersistentReadPersistence, dialoguePersistentReadReferences } from './core/DialoguePersistentReads.js';
export type { DialoguePersistentRead, DialoguePersistentReadDiagnostic } from './core/DialoguePersistentReads.js';
export { DIALOGUE_PERSISTENT_MUTATIONS, decodeDialoguePersistentMutation,
  validateDialoguePersistentMutationPersistence, dialoguePersistentMutationReferences } from './core/DialoguePersistentMutations.js';
export type { DialoguePersistentMutation, DialogueMutationScalar, DialoguePersistentMutationDiagnostic } from './core/DialoguePersistentMutations.js';
export { DIALOGUE_JOURNALED_ACTIONS, decodeDialogueJournaledAction, validateDialogueJournaledActionPersistence } from './core/DialogueJournaledActions.js';
export type { DialogueJournaledAction, DialogueJournaledActionDiagnostic } from './core/DialogueJournaledActions.js';
export { DIALOGUE_PLAYER_READS, DIALOGUE_WORLD_READS, decodeDialogueValueRead, compileDialogueValueRead, decodeDialogueDisplay,
  validateDialogueDisplayPersistence, validateDialogueDisplayGraph, createDialogueDisplayHook, dialogueDisplayReferences } from './core/DialogueDisplays.js';
export type { DialogueValueRead, DialogueDisplay, DialogueDisplayTransform, DialogueDisplayDiagnostic, DialogueDisplayNode } from './core/DialogueDisplays.js';
export type { DialogueNativeCondition } from './core/DialogueConditions.js';
export { DIALOGUE_BINDABLE_PARAMETERS, decodeDialogueRuntimeRead, decodeDialogueActionBindings,
  createDialogueRuntimeReadHook, createDialogueBoundActionHook, validateDialogueRuntimeReadPersistence, dialogueRuntimeReadReferences } from './core/DialogueVariables.js';
export { decodeDialogueModuleVariables, emitDialogueModuleVariables, dialogueModuleVariableFromVisual } from './core/DialogueVariables.js';
export type { DialogueRuntimeRead, DialogueActionBinding, DialogueVariableDiagnostic, DialogueModuleVariable } from './core/DialogueVariables.js';
export { decodeDialogueVariableReference, compileDialogueVariableReference, validateDialogueVariableReferences } from './core/DialogueVariables.js';
export type { DialogueVariableReference } from './core/DialogueVariables.js';
export { createDialogueCommunicationHook, DIALOGUE_MESSAGE_TYPES } from './core/DialogueCommunication.js';
export type { DialogueCommunicationAction } from './core/DialogueCommunication.js';
export { compileDialogueInventoryQuantity, createDialogueWithdrawalHook, readDialogueWithdrawalHook, DIALOGUE_WITHDRAWAL_MARKER } from './core/DialogueInventory.js';
export type { DialogueWithdrawalAction } from './core/DialogueInventory.js';
export { dialogueConditionReferences, validateDialogueConditionVariables } from './core/DialogueConditions.js';
export type {
  DialogueActorContext, DialoguePortRead, DialogueMutationObservation, DialogueOperation,
  DialogueClockPort, DialogueIdentityPort, DialogueInventoryPort, DialogueCreditsPort,
  DialogueDataOwner, DialoguePersistenceAddress, DialoguePersistentValue, DialoguePersistenceEntry,
  DialoguePersistencePort, DialogueGravityRequestResult, DialogueGravityPort, DialogueRuntimePorts,
} from './core/DialogueRuntimePorts.js';
export { runDialogueCli, DIALOGUE_CLI_USAGE } from './cli/DialogueCommand.js';
export type { DialogueCliIO } from './cli/DialogueCommand.js';

// Durable business projects; not host admission, simulation or arbitrary Lua execution.
export type * from './project/ProjectTypes.js';
export { PROJECT_LIMITS, ProjectError, assertProjectJson, projectSchema } from './project/ProjectSchema.js';
export { createNpcProject, loadNpcProject, serializeNpcProject, validateNpcProject, projectFromDialogue, projectCampaignBundle,
  projectDialogueIR, compileProjectDialogue, projectSemanticSnapshot, assertProjectResourcePath } from './project/NpcProject.js';
export type { ProjectIdFactory, ProjectDialogueMigrationIdentity } from './project/NpcProject.js';
export { projectTextReport, updateProjectText, projectTextTranslationDiagnostics } from './project/ProjectTexts.js';
export type { ProjectTextRow, ProjectTextUsage } from './project/ProjectTexts.js';
export { createLocalizedDialogueSample, LOCALIZED_DIALOGUE_SAMPLE, createLocalizedDisplaySample, LOCALIZED_DISPLAY_SAMPLE } from './project/ProjectTextSamples.js';
export { forkNpcProject } from './project/ProjectFork.js';
export type { ProjectForkOptions } from './project/ProjectFork.js';
export { appendProjectNpc, appendProjectQuest } from './project/ProjectCreation.js';
export type { ProjectNpcCreation, ProjectQuestCreation } from './project/ProjectCreation.js';
export { projectWorkspaceSemantics } from './project/ProjectWorkspaceData.js';
export { createProjectSession, validateProjectCheckpoint } from './project/ProjectSession.js';
export type { ProjectStore, ProjectCheckpoint } from './project/ProjectSession.js';
export { importProjectLua, projectFromOpaqueSource } from './project/ProjectLuaImport.js';
export type { ProjectLuaImportResult } from './project/ProjectLuaImport.js';
export { validateProjectBundle, projectBackup, projectDigest, PROJECT_BUNDLE_LIMITS } from './project/ProjectBundle.js';
export type { ProjectBundle, ProjectBundleEntry, ProjectDigest } from './project/ProjectBundle.js';
export { CATALOG_LIMITS, parseBlockCatalog } from './project/BlockCatalogParser.js';
export type { BlockCatalogItem } from './project/BlockCatalogParser.js';
export { importProjectBlockCatalog, openProjectBlockCatalog } from './project/ProjectCatalog.js';
export type { BlockCatalogProvenance, BlockCatalogTarget, BlockCatalogSources, ProjectCatalogImport, VerifiedProjectBlockCatalog } from './project/ProjectCatalog.js';
export { SERVICE_MODULE_PROFILE, createServiceModule, describeServiceModule, bindServiceModule, diffServiceModules } from './project/ServiceModule.js';
export type { ServiceKind, ServiceModuleCreation, ServiceModuleDiff } from './project/ServiceModule.js';
export { appendProjectService, attachProjectService } from './project/ServiceCreation.js';
export type { ProjectServiceAttachment } from './project/ServiceCreation.js';
export { publishServiceModuleRevision, migrateServiceModuleInstances } from './project/ServiceRevision.js';
export type { ServiceInstanceMigration, ServiceMigrationRequest } from './project/ServiceRevision.js';
export { assertServiceProjectUpdate, sameServiceHistorySnapshot, sameServiceHistoryProjection } from './project/ServiceUpdate.js';
export { resolveProjectServiceEntry, isProjectServiceEntry } from './project/ServiceProject.js';
export { attachProjectTradeOffer, describeProjectTradeOffer } from './project/TradeOffer.js';
export type { ProjectTradeAttachment } from './project/TradeOffer.js';
export { compileProjectPackage } from './project/ProjectPackage.js';
export type { ProjectNativePackage, ProjectPackageScript, ProjectPackageCompilation } from './project/ProjectPackage.js';
export { runProjectCli, PROJECT_CLI_USAGE } from './cli/ProjectCommand.js';

// Structured campaign compiler and pure plans. Full L11 authoring/native qualification remains open.
export { decodeDialogueCampaignBundle } from './core/DialogueCampaigns.js';
export type { DialogueCampaignBundle, DialogueCampaignDefinition, DialogueCampaignAction,
  DialogueCampaignDiagnostic } from './core/DialogueCampaigns.js';
export { CAMPAIGN_PROFILE, CAMPAIGN_LIMITS, decodeCampaignDefinition, validateCampaignStructure,
  campaignSemanticDescriptor } from './campaign/CampaignDefinition.js';
export type { CampaignDefinition, CampaignStatus, CampaignDiagnostic, CampaignPrerequisite,
  CampaignObjective, CampaignReward, CampaignTransition } from './campaign/CampaignDefinition.js';
export { indexProjectCampaigns, projectCampaignDependencies } from './campaign/CampaignProject.js';
export type { ResolvedCampaign, CampaignProjectIndex, CampaignDependencyManifest } from './campaign/CampaignProject.js';
export { planCampaignTransition } from './campaign/CampaignTransition.js';
export type { CampaignState, CampaignReceipt, CampaignObservation, CampaignTransitionRequest,
  CampaignEffectPlan, CampaignTransitionPlan } from './campaign/CampaignTransition.js';

// Deterministic simulation owns fake state only; no authored Lua, Java or SQL is executed.
export { DialogueSimulator } from './simulation/DialogueSimulator.js';
export type { SimulationOrigins, SimulationReport, SimulationAssertion } from './simulation/DialogueSimulator.js';
export { decodeSimulationScenario, decodeSimulationStep, SIMULATION_LIMITS, persistenceKey } from './simulation/ScenarioInput.js';
export { createProjectSimulator } from './simulation/ProjectSimulation.js';
export { createIsolatedSimulationScenario } from './simulation/SimulationDefaults.js';
export { simulationAddress } from './simulation/SimulationWorld.js';
export { SimulationError } from './simulation/SimulationTypes.js';
export type { SimulationScenario, SimulationActor, SimulationPorts, SimulationPlayer, SimulationNpc, SimulationBlock,
  SimulationStep, SimulationExpectation, SimulationStub, SimulationStubChange, SimulationFaultPort, SimulationFaultMode,
  SimulationConversation, SimulationDelta, SimulationTrace, SimulationInspection, SimulationPendingRequest } from './simulation/SimulationTypes.js';
export { runSimulationCli, SIMULATION_CLI_USAGE } from './cli/SimulationCommand.js';

// Emitter
export { LuaEmitter } from './emitter/LuaEmitter.js';

// HSQLDB is the sole storage provider. The old constructor rejects migration by renaming.
export { HsqlState } from './db/HsqlState.js';
export type { TableSchema, HsqlStateOptions } from './db/HsqlState.js';
export { SqliteState } from './db/SqliteState.js';

// Offline HSQLDB legacy-data quarantine; never run automatically on dialog load.
export { emitLegacyMigration } from './db/LegacyMigration.js';
export type { LegacyMigrationOptions } from './db/LegacyMigration.js';
