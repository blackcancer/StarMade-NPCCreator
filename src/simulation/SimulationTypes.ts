/** Data-only simulation contracts. A fake-port observation is never a native qualification or save receipt. */
import type { DialogueCustomEffect } from '../core/DialogueCustomEffects.js';
import type { DialogueWaitReceipt, DialogueWaitState } from '../core/DialogueWaits.js';
import type { DialogueActorContext, DialoguePersistenceAddress, DialoguePersistentValue } from '../core/DialogueRuntimePorts.js';

export interface SimulationActor extends DialogueActorContext {
  readonly npcDefinitionId: string;
  readonly runtimePlayerId: number;
}
export interface SimulationPlayer {
  worldId: string; playerId: string; runtimePlayerId: number; available: boolean;
  credits: number; inventoryAvailable: boolean; inventoryFull: boolean;
  storage?: { capacity: number; volumes: Record<string, number> };
  inventory: Record<string, number>; equipment: string[];
  crew: string[]; fleet: string[]; factionId: number; health: number; maxHealth: number;
  sectorId: number; creative: boolean; gravity: boolean;
}
export interface SimulationNpc {
  worldId: string; npcId: string; definitionId: string; available: boolean; ai: boolean;
  structureId: string | null; factionId: number; position: { x: number; y: number; z: number } | null;
}
export interface SimulationBlock { x: number; y: number; z: number; active: boolean; activatable: boolean }
export interface SimulationPorts {
  players: SimulationPlayer[];
  npcs: SimulationNpc[];
  structures: { worldId: string; id: string; blocks: SimulationBlock[] }[];
  entities: { worldId: string; uid: string; sectorId: number }[];
  persistent: { address: DialoguePersistenceAddress; value: DialoguePersistentValue }[];
  /** Fixture-owned admissions and refusal switches, NOT a model of native volume or a redistributed catalog. */
  catalog: { blockIds: number[]; equipment: string[]; metaItems: { metaType: string; subType: number }[] };
}
export type SimulationFaultPort = 'player' | 'npc' | 'inventory' | 'notification' | 'credits' | 'persistence' | 'activation' | 'save';
export type SimulationFaultMode = 'unavailable' | 'refuse' | 'throw-after-write';
export type SimulationStep =
  | { readonly kind: 'enter-at'; readonly actor: string; readonly dialogueRef: string; readonly invocationId: string; readonly nodeId: string }
  | { readonly kind: 'enter'; readonly actor: string; readonly dialogueRef: string; readonly invocationId: string }
  | { readonly kind: 'step' | 'play'; readonly actor: string }
  | { readonly kind: 'poll-wait' | 'cancel-wait' | 'notify-close' | 'detach'; readonly actor: string }
  | { readonly kind: 'choose'; readonly actor: string; readonly index: number }
  | { readonly kind: 'replay'; readonly actor: string; readonly nodeId: string }
  | { readonly kind: 'advance'; readonly milliseconds: number }
  | { readonly kind: 'inject'; readonly actor: string; readonly port: SimulationFaultPort; readonly mode: SimulationFaultMode; readonly enabled: boolean }
  | { readonly kind: 'observe-position'; readonly actor: string; readonly structureId: string | null;
      readonly position: { readonly x: number; readonly y: number; readonly z: number } | null }
  | { readonly kind: 'observe-block'; readonly actor: string; readonly x: number; readonly y: number; readonly z: number; readonly active: boolean };
export type SimulationExpectation =
  | { readonly kind: 'credits'; readonly actor: string; readonly value: number }
  | { readonly kind: 'inventory'; readonly actor: string; readonly typeId: number; readonly value: number }
  | { readonly kind: 'persistent'; readonly address: DialoguePersistenceAddress; readonly found: boolean; readonly value: DialoguePersistentValue }
  | { readonly kind: 'result'; readonly actor: string; readonly nodeId: string; readonly code: number }
  | { readonly kind: 'status'; readonly actor: string; readonly value: SimulationConversation['status'] };
export type SimulationStubChange =
  | { readonly resource: 'credits'; readonly delta: number }
  | { readonly resource: 'inventory'; readonly typeId: number; readonly delta: number };
export interface SimulationStub {
  /** Bind all source, parameters and declaration fields; a same-name edited hook cannot reuse an old stub. */
  readonly declaration: DialogueCustomEffect;
  readonly outcomes: readonly { readonly code: number; readonly changes: readonly SimulationStubChange[] }[];
}
/** Same durable envelope as ProjectScenario; L10 admits the previously opaque nested objects. */
export interface SimulationScenario {
  readonly id: string; readonly name: string; readonly version: 1; readonly dialogueRef: string;
  readonly seed: number; readonly clock: number;
  readonly actors: Readonly<Record<string, SimulationActor>>;
  readonly steps: readonly SimulationStep[];
  readonly ports: SimulationPorts;
  readonly customStubs: Readonly<Record<string, SimulationStub>>;
  readonly expected: readonly SimulationExpectation[];
}
export interface SimulationConversation {
  dialogueRef: string; invocationId: string; nodeId: string;
  status: 'ready' | 'choice' | 'waiting' | 'detached' | 'ended' | 'error' | 'unsupported';
  variables: Record<string, DialoguePersistentValue>;
  displayText: string | null;
}
export interface SimulationDelta {
  readonly resource: string; readonly key: string;
  readonly before: unknown; readonly after: unknown;
}
export interface SimulationTrace {
  readonly sequence: number; readonly epochMs: number; readonly monotonicMs: number;
  readonly actor: string | null; readonly dialogueRef: string | null;
  readonly nodeId: string | null; readonly property: string; readonly blockId: string | null;
  readonly kind: 'enter' | 'condition' | 'action' | 'custom-stub' | 'read' | 'display' | 'choice' | 'end' | 'advance' | 'inject' | 'observation' | 'error' | 'wait' | 'lifecycle';
  readonly result: unknown; readonly deltas: readonly SimulationDelta[];
}
export interface SimulationPendingRequest {
  readonly actor: string; readonly kind: string; readonly target: string; readonly payload: unknown;
}
export interface SimulationInspection {
  readonly waits: readonly { readonly actor: string; readonly invocationId: string; readonly nodeId: string;
    readonly state: DialogueWaitState; readonly receipt: DialogueWaitReceipt | null }[];
  readonly epochMs: number; readonly monotonicMs: number;
  readonly ports: SimulationPorts;
  readonly conversations: Readonly<Record<string, SimulationConversation>>;
  readonly pending: readonly SimulationPendingRequest[];
  readonly trace: readonly SimulationTrace[];
}
export class SimulationError extends Error {
  constructor(readonly code: string, readonly property = '') { super(code + (property ? ': ' + property : '')); }
}
