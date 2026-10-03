/** Explicit demo inputs for an isolated fake world, not observations inferred from a live player or game catalog. */
import { decodeSimulationScenario } from './ScenarioInput.js';
import type { SimulationScenario, SimulationPlayer } from './SimulationTypes.js';

/**
 * @param id Stable project-local scenario identity.
 * @param dialogueRef Owning project dialogue ID, not a Blockly block or deployed entity.
 * @param npcDefinitionId Business NPC definition shared by the two explicit fake actors.
 * @param name Display label for the scenario.
 * @returns A bounded, unasserted demo fixture with empty inventory/catalog and no inferred world observations.
 * @throws {SimulationError} If the supplied labels/identities violate scenario admission.
 */
export function createIsolatedSimulationScenario(id: string, dialogueRef: string, npcDefinitionId: string, name: string): SimulationScenario {
  const player = (playerId: string, runtimePlayerId: number): SimulationPlayer => ({
    worldId: 'simulated-world', playerId, runtimePlayerId, available: true, credits: 100,
    inventoryAvailable: true, inventoryFull: false, inventory: {}, equipment: [], crew: [], fleet: [],
    factionId: 0, health: 100, maxHealth: 100, sectorId: 0, creative: false, gravity: false,
  });
  return decodeSimulationScenario({ id, name, version: 1, dialogueRef, seed: 1, clock: 0,
    actors: Object.fromEntries([['alice', 'ENTITY_PLAYERSTATE_SimulatorAlice', 1], ['bob', 'ENTITY_PLAYERSTATE_SimulatorBob', 2]]
      .map(([key, playerId, runtimePlayerId]) => [key, { worldId: 'simulated-world', playerId, runtimePlayerId,
        npcId: 'simulated-npc-instance', npcDefinitionId }])),
    ports: { players: [player('ENTITY_PLAYERSTATE_SimulatorAlice', 1), player('ENTITY_PLAYERSTATE_SimulatorBob', 2)],
      npcs: [{ worldId: 'simulated-world', npcId: 'simulated-npc-instance', definitionId: npcDefinitionId,
        available: true, ai: true, structureId: null, factionId: 0, position: null }],
      structures: [], entities: [], persistent: [], catalog: { blockIds: [], equipment: [], metaItems: [] } },
    steps: [], customStubs: {}, expected: [] });
}
