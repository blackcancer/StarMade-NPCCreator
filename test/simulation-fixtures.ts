/** Independent fixture values; no expected economy outcome is recorded from generated Lua or simulator output. */
import type { DialogueIR, DialogueIRNode } from '../src/core/DialogueIR.js';
import type { DialogueAction } from '../src/core/DialogueActions.js';
import { dialogueActionContract } from '../src/core/DialogueActions.js';
import type { SimulationActor, SimulationScenario, SimulationPlayer, SimulationNpc } from '../src/simulation/SimulationTypes.js';

export function simulationActor(playerId: string, runtimePlayerId: number, npcId = 'npc-instance-a'): SimulationActor {
  return { worldId: 'isolated-save', playerId, runtimePlayerId, npcId, npcDefinitionId: 'merchant-definition' };
}
export function simulationPlayer(actor: SimulationActor): SimulationPlayer {
  return { worldId: actor.worldId, playerId: actor.playerId, runtimePlayerId: actor.runtimePlayerId, available: true,
    credits: 100, inventoryAvailable: true, inventoryFull: false, inventory: {}, equipment: [], crew: [], fleet: [],
    factionId: 42, health: 100, maxHealth: 100, sectorId: 17, creative: false, gravity: false };
}
export function simulationNpc(actor: SimulationActor): SimulationNpc {
  return { worldId: actor.worldId, npcId: actor.npcId, definitionId: actor.npcDefinitionId, available: true,
    ai: true, structureId: 'test-structure', factionId: 42, position: { x: 1, y: 2, z: 3 } };
}
export function simulationFixture(): SimulationScenario {
  const alice = simulationActor('ENTITY_PLAYERSTATE_Alice', 11), bob = simulationActor('ENTITY_PLAYERSTATE_Bob', 12);
  return { id: 'deterministic-example', name: 'Isolated simulation', version: 1, dialogueRef: 'dialogue-a', seed: 3719, clock: 10000,
    actors: { alice, bob }, steps: [], customStubs: {}, expected: [],
    ports: { players: [simulationPlayer(alice), simulationPlayer(bob)], npcs: [simulationNpc(alice)],
      structures: [{ worldId: alice.worldId, id: 'test-structure', blocks: [{ x: 1, y: 2, z: 3, active: false, activatable: true }] }],
      entities: [{ worldId: alice.worldId, uid: 'ship-target-a', sectorId: 17 }, { worldId: alice.worldId, uid: 'ship-target-b', sectorId: 17 }],
      persistent: [], catalog: { blockIds: [5, 6], equipment: ['laser', 'helmet'], metaItems: [{ metaType: 'HELMET', subType: -1 }] } } };
}
export function simulationNode(id: string, extra: Partial<DialogueIRNode> = {}): DialogueIRNode {
  return { id, kind: 'text', text: id, duration: 0, choices: [], ...extra };
}
export function simulationIr(nodes: readonly DialogueIRNode[]): DialogueIR {
  return { version: 1, name: 'simulated_dialogue', root: nodes[0].id, nodes,
    persistence: { profile: 'hsqldb-world/v1', scope: { projectId: 'simulation', moduleId: 'merchant' },
      tables: [{ name: 'TEST', columns: '"PLAYER" VARCHAR(255) PRIMARY KEY, "VALUE" DOUBLE' }],
      features: ['memory', 'quests', 'quest-effects', 'reputation', 'cooldowns', 'stock', 'stock-purchases', 'paid-activation', 'world-state', 'daily-reward'] } };
}
export function simulationActionIr(action: DialogueAction): DialogueIR {
  return simulationIr([simulationNode('action', { action, reactions: dialogueActionContract(action.kind).results.map(code => ({ code,
    target: action.kind === 'paid-block-activation' && code === 2 ? 'confirmation' : 'done' })) }),
    ...(action.kind === 'paid-block-activation' ? [simulationNode('confirmation', { choices: [{ label: 'Confirm', target: 'action' }] })] : []), simulationNode('done')]);
}
