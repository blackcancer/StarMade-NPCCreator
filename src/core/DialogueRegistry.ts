/** @fileoverview Shared read-only semantic registry and explicit program capability inventory; not runtime certification. */
import { DIALOGUE_ACTIONS } from './DialogueActions.js';
import { DIALOGUE_CONDITIONS } from './DialogueConditions.js';
import { DIALOGUE_PERSISTENT_READS } from './DialoguePersistentReads.js';
import { DIALOGUE_PLAYER_READS, DIALOGUE_WORLD_READS } from './DialogueDisplays.js';
import { DIALOGUE_WAIT_CONTRACT } from './DialogueWaits.js';
import type { DialogueIR, DialogueDiagnostic } from './DialogueIR.js';
import { dialogueRuntimeRequirements } from './DialogueRuntimeRequirements.js';
import { DIALOGUE_EDITOR_CONTRACTS } from './DialogueEditorContracts.js';

/** One discoverable index reuses descriptors rather than duplicating their signatures or outcomes. */
export const DIALOGUE_REGISTRY: Readonly<{ version: 1; actions: typeof DIALOGUE_ACTIONS;
  conditions: typeof DIALOGUE_CONDITIONS; persistentReads: typeof DIALOGUE_PERSISTENT_READS;
  playerReads: typeof DIALOGUE_PLAYER_READS; worldReads: typeof DIALOGUE_WORLD_READS; waits: typeof DIALOGUE_WAIT_CONTRACT; editorContracts: typeof DIALOGUE_EDITOR_CONTRACTS }> = Object.freeze({ version: 1 as const, actions: DIALOGUE_ACTIONS,
  conditions: DIALOGUE_CONDITIONS, persistentReads: DIALOGUE_PERSISTENT_READS, playerReads: DIALOGUE_PLAYER_READS,
  worldReads: DIALOGUE_WORLD_READS, waits: DIALOGUE_WAIT_CONTRACT, editorContracts: DIALOGUE_EDITOR_CONTRACTS });

export interface DialogueRegistryBinding {
  readonly block: string;
  readonly family: 'action' | 'condition' | 'persistent-read' | 'player-read' | 'world-read';
  readonly kind: string;
}

/**
 * Produce an independent metadata snapshot for tooling/docs and qualification-index checks.
 * A block may deliberately represent multiple contracts. Generic structured
 * observations expose all reads; that mapping does not certify game behavior.
 * @returns Deterministically ordered block/semantic correspondences, with no DOM access.
 * @example dialogueRegistryBindings().filter(binding => binding.block === 'npc_say_value');
 */
export function dialogueRegistryBindings(): readonly DialogueRegistryBinding[] {
  const entries = new Map<string, DialogueRegistryBinding>();
  for (const presentation of DIALOGUE_EDITOR_CONTRACTS) for (const variant of presentation.variants)
    for (const stage of variant.stages) for (const ref of stage.contracts) {
      if (ref.family === 'conversation-read' || ref.family === 'runtime-read') continue;
      const binding = { block: presentation.block, family: ref.family, kind: ref.kind };
      entries.set(binding.block + ':' + binding.family + ':' + binding.kind, binding);
    }
  return [...entries.values()].sort((a, b) => (a.block + ':' + a.family + ':' + a.kind).localeCompare(b.block + ':' + b.family + ':' + b.kind, 'en'));
}

/**
 * List requirements only for a fully valid program. No clock, player, inventory
 * or database is accessed; custom capabilities are author declarations, not a
 * sandbox guarantee. Primitive read/write ports remain independently qualified.
 * @param ir Complete semantic compilation input.
 * @returns Sorted distinct requirements, or blocking diagnostics and no partial inventory.
 * @example dialogueRequiredCapabilities(ir).capabilities;
 */
export function dialogueRequiredCapabilities(ir: DialogueIR): { capabilities: readonly string[]; diagnostics: readonly DialogueDiagnostic[] } {
  const result = dialogueRuntimeRequirements(ir);
  return { capabilities: result.requirements?.declaredCapabilities ?? [], diagnostics: result.diagnostics };
}
