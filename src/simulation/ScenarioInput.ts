/** Closed, bounded, executable-free scenario admission shared by CLI and browser hosts. */
import { assertProjectJson } from '../project/ProjectSchema.js';
import { decodeDialogueCustomEffect } from '../core/DialogueCustomEffects.js';
import { ITEM_METHODS, META_TYPES } from '../core/NativeItemHook.js';
import { SimulationError, type SimulationScenario } from './SimulationTypes.js';

export const SIMULATION_LIMITS = Object.freeze({ bytes: 8 * 1024 * 1024, steps: 4096, actors: 64, transitions: 10000 });
type Shape = { kind: 'optional'; item: Shape }
  | { kind: 'string'; pattern?: string; max?: number }
  | { kind: 'number'; min: number; max: number; integer: boolean }
  | { kind: 'boolean' | 'scalar' | 'json' }
  | { kind: 'enum'; values: readonly (string | number)[] }
  | { kind: 'object'; fields: Record<string, Shape> }
  | { kind: 'map'; item: Shape; max: number }
  | { kind: 'array'; item: Shape; max: number }
  | { kind: 'nullable'; item: Shape }
  | { kind: 'union'; tag: string; options: Record<string, Shape> };
const text: Shape = { kind: 'string', max: 65536 };
const id: Shape = { kind: 'string', pattern: '^.{1,512}$', max: 512 };
const businessId: Shape = { kind: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$' };
const namespace: Shape = { kind: 'string', pattern: '^[a-z0-9][a-z0-9_]{0,47}$' };
const integer = (min = 0, max = Number.MAX_SAFE_INTEGER): Shape => ({ kind: 'number', min, max, integer: true });
const number: Shape = { kind: 'number', min: -Number.MAX_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER, integer: false };
const bool: Shape = { kind: 'boolean' }, scalar: Shape = { kind: 'scalar' };
const object = (fields: Record<string, Shape>): Shape => ({ kind: 'object', fields });
const array = (item: Shape, max = 10000): Shape => ({ kind: 'array', item, max });
const map = (item: Shape, max = 10000): Shape => ({ kind: 'map', item, max });
const enumeration = (...values: (string | number)[]): Shape => ({ kind: 'enum', values });
const union = (tag: string, options: Record<string, Shape>): Shape => ({ kind: 'union', tag, options });
const position = { x: integer(-2147483648, 2147483647), y: integer(-2147483648, 2147483647), z: integer(-2147483648, 2147483647) };
const address = object({ worldId: id, projectId: namespace, moduleId: namespace, key: id,
  owner: union('scope', {
    world: object({ scope: enumeration('world') }),
    player: object({ scope: enumeration('player'), playerId: id }),
    npc: object({ scope: enumeration('npc'), npcId: id }),
  }) });
const actorFields = { worldId: id, playerId: id, npcId: id, npcDefinitionId: id, runtimePlayerId: integer() };
const step = union('kind', {
  'enter-at': object({ kind: enumeration('enter-at'), actor: id, dialogueRef: businessId, invocationId: id, nodeId: businessId }),
  enter: object({ kind: enumeration('enter'), actor: id, dialogueRef: businessId, invocationId: id }),
  step: object({ kind: enumeration('step'), actor: id }),
  play: object({ kind: enumeration('play'), actor: id }),
  'poll-wait': object({ kind: enumeration('poll-wait'), actor: id }),
  'cancel-wait': object({ kind: enumeration('cancel-wait'), actor: id }),
  'notify-close': object({ kind: enumeration('notify-close'), actor: id }),
  detach: object({ kind: enumeration('detach'), actor: id }),
  choose: object({ kind: enumeration('choose'), actor: id, index: integer(0, 4999) }),
  replay: object({ kind: enumeration('replay'), actor: id, nodeId: id }),
  advance: object({ kind: enumeration('advance'), milliseconds: integer() }),
  inject: object({ kind: enumeration('inject'), actor: id,
    port: enumeration('player', 'npc', 'inventory', 'notification', 'credits', 'persistence', 'activation', 'save'),
    mode: enumeration('unavailable', 'refuse', 'throw-after-write'), enabled: bool }),
  'observe-block': object({ kind: enumeration('observe-block'), actor: id, ...position, active: bool }),
  'observe-position': object({ kind: enumeration('observe-position'), actor: id,
    structureId: { kind: 'nullable', item: id }, position: { kind: 'nullable', item: object(position) } }),
});
const expectation = union('kind', {
  credits: object({ kind: enumeration('credits'), actor: id, value: integer() }),
  inventory: object({ kind: enumeration('inventory'), actor: id, typeId: integer(1, 32767), value: integer(0, 2147483647) }),
  persistent: object({ kind: enumeration('persistent'), address, found: bool, value: scalar }),
  result: object({ kind: enumeration('result'), actor: id, nodeId: id, code: integer(-2147483648, 2147483647) }),
  status: object({ kind: enumeration('status'), actor: id, value: enumeration('ready', 'choice', 'waiting', 'detached', 'ended', 'error', 'unsupported') }),
});
const shape = object({ id: businessId, name: text, version: enumeration(1), dialogueRef: businessId,
  seed: integer(0, 4294967295), clock: integer(), actors: map(object(actorFields), SIMULATION_LIMITS.actors),
  steps: array(step, SIMULATION_LIMITS.steps),
  ports: object({
    players: array(object({ worldId: id, playerId: id, runtimePlayerId: integer(), available: bool,
      credits: integer(), inventoryAvailable: bool, inventoryFull: bool,
      storage: { kind: 'optional', item: object({ capacity: { ...number, min: 0 }, volumes: map({ ...number, min: 0 }) }) },
      inventory: map(integer(0, 2147483647)), equipment: array(text), crew: array(id), fleet: array(id),
      factionId: integer(-2147483648, 2147483647), health: number, maxHealth: number,
      sectorId: integer(-2147483648, 2147483647), creative: bool, gravity: bool })),
    npcs: array(object({ worldId: id, npcId: id, definitionId: id, available: bool, ai: bool,
      structureId: { kind: 'nullable', item: id }, factionId: integer(-2147483648, 2147483647),
      position: { kind: 'nullable', item: object(position) } })),
    structures: array(object({ worldId: id, id, blocks: array(object({ ...position, active: bool, activatable: bool })) })),
    entities: array(object({ worldId: id, uid: id, sectorId: integer(-2147483648, 2147483647) })),
    persistent: array(object({ address, value: scalar })),
    catalog: object({ blockIds: array(integer(1, 32767)), equipment: array(enumeration(...Object.keys(ITEM_METHODS))),
      metaItems: array(object({ metaType: enumeration(...META_TYPES), subType: integer(-32768, 32767) })) }),
  }),
  customStubs: map(object({ declaration: { kind: 'json' }, outcomes: array(object({ code: integer(-2147483648, 2147483647),
    changes: array(union('resource', {
      credits: object({ resource: enumeration('credits'), delta: integer(-Number.MAX_SAFE_INTEGER) }),
      inventory: object({ resource: enumeration('inventory'), typeId: integer(1, 32767), delta: integer(-2147483647, 2147483647) }),
    }), 64) }), 64) }), 128),
  expected: array(expectation, SIMULATION_LIMITS.steps),
});

function check(value: unknown, shape: Shape, path: string): void {
  const fail = (code: string): never => { throw new SimulationError(code, path); };
  switch (shape.kind) {
    case 'json': return;
    case 'string':
      if (typeof value !== 'string' || value.length > (shape.max ?? 512)
          || shape.pattern !== undefined && !new RegExp(shape.pattern, 's').test(value)) fail('SIMULATION_STRING');
      return;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value) || value < shape.min || value > shape.max
          || shape.integer && !Number.isInteger(value)) fail('SIMULATION_NUMBER');
      return;
    case 'boolean': if (typeof value !== 'boolean') fail('SIMULATION_BOOLEAN'); return;
    case 'scalar': if (value !== null && !['string', 'boolean', 'number'].includes(typeof value)) fail('SIMULATION_SCALAR'); return;
    case 'enum': if (!shape.values.includes(value as string | number)) fail('SIMULATION_ENUM'); return;
    case 'optional': if (value !== undefined) check(value, shape.item, path); return;
    case 'nullable': if (value !== null) check(value, shape.item, path); return;
    case 'array':
      if (!Array.isArray(value)) fail('SIMULATION_ARRAY');
      if ((value as unknown[]).length > shape.max) fail('SIMULATION_COLLECTION_LIMIT');
      (value as unknown[]).forEach((entry, i) => check(entry, shape.item, path + '.' + i)); return;
    case 'map': case 'object': case 'union': {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) fail('SIMULATION_OBJECT');
      const data = value as Record<string, unknown>;
      if (shape.kind === 'union') {
        const tag = data[shape.tag];
        if (typeof tag !== 'string' || !Object.hasOwn(shape.options, tag)) fail('SIMULATION_UNSUPPORTED_KIND');
        check(data, shape.options[tag as string], path); return;
      }
      if (shape.kind === 'map') {
        if (Object.keys(data).length > shape.max) fail('SIMULATION_COLLECTION_LIMIT');
        for (const [key, entry] of Object.entries(data)) { check(key, id, path); check(entry, shape.item, path + '.' + key); }
      } else {
        for (const key of Object.keys(data)) if (!Object.hasOwn(shape.fields, key)) throw new SimulationError('SIMULATION_UNKNOWN_PROPERTY', path + '.' + key);
        for (const [key, child] of Object.entries(shape.fields)) check(data[key], child, path + '.' + key);
      }
    }
  }
}

export function decodeSimulationStep(value: unknown): import('./SimulationTypes.js').SimulationStep {
  assertProjectJson(value, SIMULATION_LIMITS.bytes);
  check(value, step, 'step');
  return structuredClone(value) as unknown as import('./SimulationTypes.js').SimulationStep;
}

/** Refuse executable properties, ambiguous identities and undeclared custom outcomes before creating a session. */
export function decodeSimulationScenario(value: unknown): SimulationScenario {
  assertProjectJson(value, SIMULATION_LIMITS.bytes);
  check(value, shape, 'scenario');
  const scenario = structuredClone(value) as unknown as SimulationScenario;
  const unique = (keys: readonly string[], path: string) => {
    if (new Set(keys).size !== keys.length) throw new SimulationError('SIMULATION_DUPLICATE_IDENTITY', path);
  };
  const tuple = (...keys: (string | number)[]) => JSON.stringify(keys);
  unique(scenario.ports.players.map(p => tuple(p.worldId, p.playerId)), 'ports.players');
  unique(scenario.ports.players.map(p => tuple(p.worldId, p.runtimePlayerId)), 'ports.players.runtimePlayerId');
  unique(scenario.ports.npcs.map(n => tuple(n.worldId, n.npcId)), 'ports.npcs');
  unique(scenario.ports.structures.map(s => tuple(s.worldId, s.id)), 'ports.structures');
  unique(scenario.ports.entities.map(e => tuple(e.worldId, e.uid)), 'ports.entities');
  unique(scenario.ports.persistent.map(e => persistenceKey(e.address)), 'ports.persistent');
  unique(scenario.ports.catalog.blockIds.map(String), 'ports.catalog.blockIds');
  unique(scenario.ports.catalog.equipment, 'ports.catalog.equipment');
  unique(scenario.ports.catalog.metaItems.map(e => tuple(e.metaType, e.subType)), 'ports.catalog.metaItems');
  for (const structure of scenario.ports.structures) unique(structure.blocks.map(b => tuple(b.x, b.y, b.z)), 'ports.structures.blocks');
  for (const player of scenario.ports.players) {
    for (const key of Object.keys(player.inventory)) if (!/^[1-9][0-9]*$/.test(key) || Number(key) > 32767)
      throw new SimulationError('SIMULATION_BLOCK_ID', 'ports.players.inventory.' + key);
    unique(player.crew, 'ports.players.crew'); unique(player.fleet, 'ports.players.fleet');
  }
  for (const [name, actor] of Object.entries(scenario.actors)) {
    const player = scenario.ports.players.find(p => p.worldId === actor.worldId && p.playerId === actor.playerId);
    const npc = scenario.ports.npcs.find(n => n.worldId === actor.worldId && n.npcId === actor.npcId);
    if (player && player.runtimePlayerId !== actor.runtimePlayerId || npc && npc.definitionId !== actor.npcDefinitionId)
      throw new SimulationError('SIMULATION_IDENTITY_CONFLICT', 'actors.' + name);
  }
  for (const [i, step] of scenario.steps.entries()) if ('actor' in step && !Object.hasOwn(scenario.actors, step.actor))
    throw new SimulationError('SIMULATION_UNKNOWN_ACTOR', 'steps.' + i);
  for (const [i, expected] of scenario.expected.entries()) if ('actor' in expected && !Object.hasOwn(scenario.actors, expected.actor))
    throw new SimulationError('SIMULATION_UNKNOWN_ACTOR', 'expected.' + i);
  for (const [name, stub] of Object.entries(scenario.customStubs)) {
    const decoded = decodeDialogueCustomEffect(stub.declaration);
    if (!decoded.effect || decoded.effect.name !== name || !stub.outcomes.length)
      throw new SimulationError('SIMULATION_INVALID_STUB', 'customStubs.' + name);
    for (const outcome of stub.outcomes) {
      if (!decoded.effect.contract.results.some(r => r.code === outcome.code)) throw new SimulationError('SIMULATION_STUB_RESULT', name);
      for (const change of outcome.changes) if (!decoded.effect.contract.effects.some(e => e.resource === change.resource && e.scope === 'player' && e.access === 'write'))
        throw new SimulationError('SIMULATION_STUB_EFFECT', name);
    }
  }
  return scenario;
}

/** Collision-free address encoding retains every host-owned component, including NULL versus missing entries. */
export function persistenceKey(address: import('../core/DialogueRuntimePorts.js').DialoguePersistenceAddress): string {
  return JSON.stringify([address.worldId, address.projectId, address.moduleId, address.owner.scope,
    address.owner.scope === 'world' ? null : address.owner.scope === 'player' ? address.owner.playerId : address.owner.npcId, address.key]);
}
