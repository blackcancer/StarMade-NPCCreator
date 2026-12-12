/** Deterministic fake host. Request queues are explicit; no native engine, SQL connection, wall clock or ambient randomness. */
import type { DialogueIR } from '../core/DialogueIR.js';
import type { DialogueAction } from '../core/DialogueActions.js';
import { decodeDialogueAction } from '../core/DialogueActionInput.js';
import type { DialogueCondition, DialogueComparison } from '../core/DialogueConditions.js';
import type { DialogueValueRead } from '../core/DialogueDisplays.js';
import { DIALOGUE_PERSISTENT_READS } from '../core/DialoguePersistentReads.js';
import { isDialoguePersistentMutationKind, type DialoguePersistentMutation } from '../core/DialoguePersistentMutations.js';
import type { DialogueVariableReference } from '../core/DialogueVariables.js';
import type { DialoguePersistenceAddress, DialoguePersistentValue } from '../core/DialogueRuntimePorts.js';
import { persistenceKey } from './ScenarioInput.js';
import { simulationSqlCell } from './SimulationSql.js';
import { SimulationError, type SimulationActor, type SimulationPorts, type SimulationFaultPort, type SimulationFaultMode,
  type SimulationDelta, type SimulationPendingRequest, type SimulationPlayer, type SimulationNpc } from './SimulationTypes.js';

type Scalar = DialoguePersistentValue;
type Variables = Readonly<Record<string, Scalar>>;
export interface SimulationEvaluationContext {
  readonly actorName: string; readonly actor: SimulationActor; readonly ir: DialogueIR; readonly variables: Variables;
}
const INT_MAX = 2147483647;

/** Addresses describe the existing SQL scopes, not an alternative persistent store or a raw table name. */
export function simulationAddress(ir: DialogueIR, actor: SimulationActor, area: string, ...parts: (string | number)[]): DialoguePersistenceAddress {
  if (!ir.persistence) throw new SimulationError('SIMULATION_PERSISTENCE_REQUIRED');
  const shared = ['reputation', 'stock', 'world', 'table', 'journal', 'journal-lock'].includes(area);
  return { worldId: actor.worldId, projectId: ir.persistence.scope.projectId,
    moduleId: shared ? 'project_shared' : ir.persistence.scope.moduleId,
    owner: ['stock', 'world'].includes(area) ? { scope: 'world' } : { scope: 'player', playerId: actor.playerId },
    key: JSON.stringify([area, ...parts]) };
}
/** A value resolved from the wrong scope or before its entry read is an error, not a default. */
export function simulationValue(value: Scalar | DialogueVariableReference, context: SimulationEvaluationContext): Scalar {
  if (value === null || typeof value !== 'object') return value;
  if (value.scope === 'module') {
    const variable = context.ir.variables?.find(v => v.name === value.name);
    if (!variable) throw new SimulationError('SIMULATION_UNREAD_VARIABLE', value.name);
    return variable.value;
  }
  if (!Object.hasOwn(context.variables, value.name)) throw new SimulationError('SIMULATION_UNREAD_VARIABLE', value.name);
  return context.variables[value.name];
}
export function simulationNumber(value: Scalar, minimum = -Number.MAX_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum || integer && !Number.isInteger(value))
    throw new SimulationError('SIMULATION_NUMBER_RANGE');
  return value;
}
function compare(left: Scalar, operator: DialogueComparison, right: Scalar): boolean {
  if (typeof left !== typeof right || left === null || right === null) throw new SimulationError('SIMULATION_COMPARISON_TYPE');
  switch (operator) {
    case '==': return left === right;
    case '~=': return left !== right;
    case '<': return left < right;
    case '<=': return left <= right;
    case '>': return left > right;
    case '>=': return left >= right;
  }
}

export class SimulationWorld {
  readonly ports: SimulationPorts;
  readonly pending: SimulationPendingRequest[] = [];
  epochMs: number;
  monotonicMs = 0;
  private readonly faults = new Map<string, SimulationFaultMode>();
  private readonly conversationStates = new Map<string, string>();
  private deltas: SimulationDelta[] = [];
  constructor(ports: SimulationPorts, epochMs: number) { this.ports = structuredClone(ports); this.epochMs = epochMs; }
  drainDeltas(): SimulationDelta[] { const deltas = this.deltas; this.deltas = []; return deltas; }
  fault(actor: string, port: SimulationFaultPort): SimulationFaultMode | undefined { return this.faults.get(JSON.stringify([actor, port])); }
  inject(actor: string, port: SimulationFaultPort, mode: SimulationFaultMode, enabled: boolean): void {
    const key = JSON.stringify([actor, port]);
    if (enabled) this.faults.set(key, mode); else this.faults.delete(key);
  }
  advance(milliseconds: number): void {
    simulationNumber(milliseconds, 0, Number.MAX_SAFE_INTEGER, true);
    const epoch = simulationNumber(this.epochMs + milliseconds, 0, Number.MAX_SAFE_INTEGER, true);
    const monotonic = simulationNumber(this.monotonicMs + milliseconds, 0, Number.MAX_SAFE_INTEGER, true);
    this.epochMs = epoch; this.monotonicMs = monotonic;
  }
  player(context: SimulationEvaluationContext): SimulationPlayer {
    const player = this.ports.players.find(p => p.worldId === context.actor.worldId && p.playerId === context.actor.playerId);
    if (!player || !player.available || this.fault(context.actorName, 'player')) throw new SimulationError('SIMULATION_PLAYER_UNAVAILABLE');
    return player;
  }
  npc(context: SimulationEvaluationContext): SimulationNpc {
    const npc = this.ports.npcs.find(n => n.worldId === context.actor.worldId && n.npcId === context.actor.npcId);
    if (!npc || !npc.available || this.fault(context.actorName, 'npc')) throw new SimulationError('SIMULATION_NPC_UNAVAILABLE');
    return npc;
  }
  inventory(context: SimulationEvaluationContext): Record<string, number> {
    const player = this.player(context);
    if (!player.inventoryAvailable || this.fault(context.actorName, 'inventory') === 'unavailable') throw new SimulationError('SIMULATION_INVENTORY_UNAVAILABLE');
    return player.inventory;
  }
  quantity(context: SimulationEvaluationContext, typeId: number): number { return this.inventory(context)[String(typeId)] ?? 0; }
  private set<T extends object, K extends keyof T>(object: T, property: K, value: T[K], resource: string, key: string): void {
    const before = Object.hasOwn(object, property) ? structuredClone(object[property]) : null;
    object[property] = value;
    this.deltas.push({ resource, key, before, after: structuredClone(value) });
  }
  credits(context: SimulationEvaluationContext, delta: number): boolean {
    const player = this.player(context), balance = player.credits + delta;
    if (balance < 0 || this.fault(context.actorName, 'credits') === 'refuse') return false;
    simulationNumber(balance, 0, Number.MAX_SAFE_INTEGER, true);
    if (this.fault(context.actorName, 'credits') === 'unavailable') throw new SimulationError('SIMULATION_CREDITS_UNAVAILABLE');
    this.set(player, 'credits', balance, 'credits', JSON.stringify([player.worldId, player.playerId]));
    if (this.fault(context.actorName, 'credits') === 'throw-after-write') throw new SimulationError('SIMULATION_CREDIT_UNCONFIRMED');
    return true;
  }
  changeInventory(context: SimulationEvaluationContext, typeId: number, delta: number): boolean {
    if (!this.ports.catalog.blockIds.includes(typeId)) throw new SimulationError('SIMULATION_CATALOG_BLOCK_UNAVAILABLE', String(typeId));
    const inventory = this.inventory(context), before = inventory[String(typeId)] ?? 0, after = before + delta;
    if (after < 0 || delta > 0 && (this.player(context).inventoryFull || this.fault(context.actorName, 'inventory') === 'refuse')) return false;
    const storage = this.player(context).storage;
    if (storage && delta > 0) {
      let used = 0;
      for (const [id, count] of Object.entries<number>({ ...inventory, [typeId]: after })) {
        if (!Object.hasOwn(storage.volumes, id)) throw new SimulationError('SIMULATION_VOLUME_UNKNOWN', id);
        used += storage.volumes[id] * count;
      }
      if (used - storage.capacity > Math.max(used, storage.capacity) * 1e-12) return false;
    }
    simulationNumber(after, 0, INT_MAX, true);
    this.set(inventory, String(typeId), after, 'inventory', JSON.stringify([context.actor.worldId, context.actor.playerId, typeId]));
    if (this.fault(context.actorName, 'inventory') === 'throw-after-write') throw new SimulationError('SIMULATION_INVENTORY_UNCONFIRMED');
    this.notify(context);
    return true;
  }
  notify(context: SimulationEvaluationContext): void {
    if (this.fault(context.actorName, 'notification')) throw new SimulationError('SIMULATION_NOTIFICATION_FAILED');
  }
  private indexedRows?: SimulationPorts['persistent'];
  private readonly rows = new Map<string, SimulationPorts['persistent'][number]>();
  // The ports array remains the ordered snapshot. Rollback and removal replace it.
  private persistenceIndex() {
    const rows = this.ports.persistent;
    if (this.indexedRows !== rows || this.rows.size !== rows.length) {
      this.rows.clear();
      for (const row of rows) this.rows.set(persistenceKey(row.address), row);
      this.indexedRows = rows;
    }
    return this.rows;
  }
  entry(context: SimulationEvaluationContext, address: DialoguePersistenceAddress): { found: false } | { found: true; value: Scalar } {
    if (this.fault(context.actorName, 'persistence')) throw new SimulationError('SIMULATION_PERSISTENCE_UNAVAILABLE');
    const entry = this.persistenceIndex().get(persistenceKey(address));
    return entry ? { found: true, value: entry.value } : { found: false };
  }
  write(context: SimulationEvaluationContext, address: DialoguePersistenceAddress, value: Scalar): void {
    if (this.fault(context.actorName, 'persistence') === 'unavailable' || this.fault(context.actorName, 'persistence') === 'refuse')
      throw new SimulationError('SIMULATION_PERSISTENCE_UNAVAILABLE');
    const key = persistenceKey(address), entry = this.persistenceIndex().get(key);
    const before = entry ? entry.value : null;
    if (entry) entry.value = value;
    else {
      const row = { address: structuredClone(address), value };
      this.ports.persistent.push(row);
      this.rows.set(key, row);
    }
    this.deltas.push({ resource: 'persistence', key, before, after: value });
    if (this.fault(context.actorName, 'persistence') === 'throw-after-write') throw new SimulationError('SIMULATION_PERSISTENCE_UNCONFIRMED');
  }
  remove(context: SimulationEvaluationContext, address: DialoguePersistenceAddress): void {
    const before = this.entry(context, address);
    this.ports.persistent = this.ports.persistent.filter(e => persistenceKey(e.address) !== persistenceKey(address));
    this.deltas.push({ resource: 'persistence', key: persistenceKey(address), before, after: { found: false } });
  }
  /** SQL callback rollback only. Native credits/inventory/requests never participate in this transaction. */
  sql<T>(callback: () => T): T {
    const persistent = structuredClone(this.ports.persistent), count = this.deltas.length;
    try { return callback(); }
    catch (error) { this.ports.persistent = persistent; this.deltas.length = count; throw error; }
  }
  address(context: SimulationEvaluationContext, area: string, ...parts: (string | number)[]): DialoguePersistenceAddress {
    return simulationAddress(context.ir, context.actor, area, ...parts);
  }
  stored(context: SimulationEvaluationContext, area: string, parts: (string | number)[], fallback: Scalar): Scalar {
    const entry = this.entry(context, this.address(context, area, ...parts));
    return entry.found && entry.value !== null ? entry.value : fallback;
  }
  read(read: DialogueValueRead, context: SimulationEvaluationContext): Exclude<Scalar, null> {
    if (read.kind === 'block-active') {
      if (this.fault(context.actorName, 'activation')) throw new SimulationError('SIMULATION_BLOCK_UNAVAILABLE');
      const target = this.block(context, read.x, read.y, read.z);
      if (!target?.block || !target.block.activatable) throw new SimulationError('SIMULATION_BLOCK_UNAVAILABLE');
      return target.block.active;
    }
    if (read.kind === 'player-value') {
      if (this.fault(context.actorName, 'credits') && read.property === 'credits') throw new SimulationError('SIMULATION_CREDITS_UNAVAILABLE');
      const player = this.player(context);
      const key = { credits: 'credits', health: 'health', 'max-health': 'maxHealth', 'faction-id': 'factionId', 'sector-id': 'sectorId', creative: 'creative' } as const;
      return player[key[read.property]];
    }
    if (read.kind === 'conversation-state') {
      if (!this.npc(context).ai) throw new SimulationError('SIMULATION_CONVERSATION_UNAVAILABLE');
      return this.conversationStates.get(JSON.stringify([context.actor.worldId, context.actor.npcId, context.actor.runtimePlayerId])) ?? 'none';
    }
    const contract = DIALOGUE_PERSISTENT_READS[read.kind];
    const fallback = 'defaultValue' in read ? simulationValue(read.defaultValue, context) : contract.valueType === 'text' ? 'none' : 0;
    if ('defaultValue' in read) {
      if (contract.valueType === 'number') simulationNumber(fallback);
      else if (typeof fallback !== 'string') throw new SimulationError('SIMULATION_PERSISTENT_TEXT_REQUIRED');
    }
    let observed: Scalar;
    switch (read.kind) {
      case 'memory-number': case 'memory-text': observed = this.stored(context, 'memory', [read.key], fallback); break;
      case 'memory-exists': return this.entry(context, this.address(context, 'memory', read.key)).found;
      case 'flag': {
        const value = this.stored(context, 'memory', ['flag:' + read.flagName], '0');
        if (value !== '0' && value !== '1') throw new SimulationError('SIMULATION_PERSISTENT_FLAG_REQUIRED');
        return value === '1';
      }
      case 'quest-status': observed = this.stored(context, 'quest', [read.questId, 'status'], 'none'); break;
      case 'quest-step': observed = this.stored(context, 'quest', [read.questId, 'step'], 0); break;
      case 'reputation': observed = this.stored(context, 'reputation', [read.npcId], 0); break;
      case 'cooldown-active': case 'cooldown-remaining': {
        const expires = simulationNumber(this.stored(context, 'cooldown', [read.actionId], 0), 0, Number.MAX_SAFE_INTEGER, true);
        return read.kind === 'cooldown-active' ? expires > this.epochMs : Math.max(0, expires - this.epochMs);
      }
      case 'stock': observed = this.stored(context, 'stock', [read.shopId, read.typeId], 0); break;
      case 'world-number': case 'world-text': observed = this.stored(context, 'world', [read.key], fallback); break;
      case 'table-number': case 'table-text': observed = this.stored(context, 'table', [read.table, read.column], fallback); break;
      case 'table-exists': {
        const prefix = this.address(context, 'table', read.table);
        if (this.fault(context.actorName, 'persistence')) throw new SimulationError('SIMULATION_PERSISTENCE_UNAVAILABLE');
        return this.ports.persistent.some(e => e.address.worldId === prefix.worldId && e.address.projectId === prefix.projectId
          && e.address.moduleId === prefix.moduleId && JSON.stringify(e.address.owner) === JSON.stringify(prefix.owner)
          && e.address.key.startsWith(JSON.stringify(['table', read.table]).slice(0, -1) + ','));
      }
    }
    if (contract.valueType === 'number') {
      // Installed LuaJ accepts surrounding ASCII spaces, not JavaScript's broader trim whitespace.
      if (typeof observed === 'string' && /^ *(?:[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?|0[xX][0-9a-fA-F]+) *(?![\s\S])/.test(observed)) observed = Number(observed);
      return simulationNumber(observed, contract.range?.minimum, contract.range?.maximum, contract.range?.integer);
    }
    // Qualified text helpers apply tostring to non-NULL cells; unlike numeric reads, they do not reject stored booleans/numbers.
    return String(observed);
  }
  condition(condition: DialogueCondition, context: SimulationEvaluationContext): boolean {
    switch (condition.kind) {
      case 'constant': return condition.value;
      case 'not': return !this.condition(condition.operand, context);
      case 'all': return condition.operands.every(c => this.condition(c, context));
      case 'any': return condition.operands.some(c => this.condition(c, context));
      case 'inventory': return this.quantity(context, condition.typeId) >= condition.count;
      case 'credits': return compare(this.read({ kind: 'player-value', property: 'credits' }, context), condition.operator,
        simulationNumber(simulationValue(condition.amount, context), 0, Number.MAX_SAFE_INTEGER, true));
      case 'in-team': {
        if (!this.npc(context).ai) throw new SimulationError('SIMULATION_NPC_NOT_AI');
        const player = this.player(context);
        return (player.crew.includes(context.actor.npcId) || player.fleet.includes(context.actor.npcId)) === condition.expected;
      }
      case 'at-block': {
        const npc = this.npc(context);
        if (!npc.ai || !npc.structureId || !npc.position
            || !this.ports.structures.some(s => s.worldId === npc.worldId && s.id === npc.structureId))
          throw new SimulationError('SIMULATION_POSITION_UNAVAILABLE');
        return ['x', 'y', 'z'].every(key => npc.position![key as 'x' | 'y' | 'z'] === simulationNumber(simulationValue(condition[key as 'x' | 'y' | 'z'], context), -2147483648, INT_MAX, true));
      }
      case 'persistent': case 'observed': return compare(this.read(condition.read, context), condition.operator, simulationValue(condition.value, context));
    }
  }
  request(context: SimulationEvaluationContext, kind: string, target: string, payload: unknown): void {
    const request = { actor: context.actorName, kind, target, payload: structuredClone(payload) };
    this.pending.push(request);
    this.deltas.push({ resource: 'request', key: String(this.pending.length - 1), before: null, after: request });
  }
  block(context: SimulationEvaluationContext, x: number, y: number, z: number) {
    const npc = this.npc(context);
    const structure = this.ports.structures.find(s => s.worldId === context.actor.worldId && s.id === npc.structureId);
    return npc.ai && structure ? { structure, block: structure.blocks.find(b => b.x === x && b.y === y && b.z === z) } : null;
  }
  observeBlock(context: SimulationEvaluationContext, x: number, y: number, z: number, active: boolean): void {
    const target = this.block(context, x, y, z);
    if (!target?.block) throw new SimulationError('SIMULATION_BLOCK_UNAVAILABLE');
    this.set(target.block, 'active', active, 'world-observation', JSON.stringify([context.actor.worldId, target.structure.id, x, y, z]));
  }
  /** A fixture observation, never execution/acknowledgement of a movement request. */
  observePosition(context: SimulationEvaluationContext, structureId: string | null, position: SimulationNpc['position']): void {
    const npc = this.npc(context);
    if (structureId !== null && !this.ports.structures.some(s => s.worldId === npc.worldId && s.id === structureId))
      throw new SimulationError('SIMULATION_STRUCTURE_UNAVAILABLE');
    const key = JSON.stringify([npc.worldId, npc.npcId]);
    this.set(npc, 'structureId', structureId, 'npc-affinity-observation', key);
    this.set(npc, 'position', structuredClone(position), 'npc-position-observation', key);
  }
  mutation(action: DialoguePersistentMutation, context: SimulationEvaluationContext): number {
    const write = (area: string, keys: (string | number)[], value: Scalar) => this.write(context, this.address(context, area, ...keys), value);
    const value = (v: Scalar | DialogueVariableReference) => simulationValue(v, context);
    const increment = (area: string, keys: (string | number)[], amount: number, minimum = -Number.MAX_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER, integer = false) => {
      const raw = this.stored(context, area, keys, 0);
      const before = typeof raw === 'string' && /^ *[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)? *(?![\s\S])/.test(raw) ? Number(raw) : raw;
      return simulationNumber(simulationNumber(before) + amount, minimum, maximum, integer);
    };
    switch (action.kind) {
      case 'memory-set': write('memory', [action.key], String(value(action.value))); break;
      case 'memory-increment': write('memory', [action.key], String(increment('memory', [action.key], simulationNumber(value(action.amount))))); break;
      case 'flag-set': {
        const flag = value(action.value);
        if (typeof flag !== 'boolean') throw new SimulationError('SIMULATION_FLAG_VALUE');
        write('memory', ['flag:' + action.flagName], flag ? '1' : '0'); break;
      }
      case 'reputation-set': write('reputation', [action.npcId], simulationNumber(value(action.value), -2147483648, INT_MAX, true)); break;
      case 'reputation-add': write('reputation', [action.npcId], increment('reputation', [action.npcId], simulationNumber(value(action.amount), -2147483648, INT_MAX, true), -2147483648, INT_MAX, true)); break;
      case 'reputation-reset': write('reputation', [action.npcId], 0); break;
      case 'cooldown-set': write('cooldown', [action.actionId], simulationNumber(this.epochMs + simulationNumber(value(action.durationMs), 0, 2147483647000, true), 0, Number.MAX_SAFE_INTEGER, true)); break;
      case 'cooldown-clear': this.remove(context, this.address(context, 'cooldown', action.actionId)); break;
      case 'stock-initialize': case 'stock-set': case 'stock-add': {
        const count = simulationNumber(value(action.count), 0, INT_MAX, true), keys = [action.shopId, action.typeId];
        if (action.kind === 'stock-initialize' && this.entry(context, this.address(context, 'stock', ...keys)).found) break;
        write('stock', keys, action.kind === 'stock-add' ? increment('stock', keys, count, 0, INT_MAX, true) : count); break;
      }
      case 'world-set': write('world', [action.key], String(value(action.value))); break;
      case 'table-set': write('table', [action.table, action.column], simulationSqlCell(context.ir, action.table, action.column, value(action.value))); break;
      case 'table-increment': write('table', [action.table, action.column], simulationSqlCell(context.ir, action.table, action.column,
        increment('table', [action.table, action.column], simulationNumber(value(action.amount))))); break;
    }
    return 0;
  }
  action(action: DialogueAction, context: SimulationEvaluationContext): number {
    // Resolve scalar references before any native effect; reuse the action decoder's parameter bounds.
    const resolved = Object.fromEntries(Object.entries(action).map(([key, value]) => [key, value && typeof value === 'object' ? simulationValue(value, context) : value]));
    const decoded = decodeDialogueAction(resolved, 65536);
    if (!decoded.action) throw new SimulationError('SIMULATION_ACTION_ARGUMENT', JSON.stringify(decoded.diagnostics));
    action = decoded.action;
    if (isDialoguePersistentMutationKind(action.kind)) return this.mutation(action as DialoguePersistentMutation, context);
    switch (action.kind) {
      case 'adjust-credits':
        if (!this.ports.players.some(p => p.worldId === context.actor.worldId && p.playerId === context.actor.playerId && p.available)
            || this.fault(context.actorName, 'player')) return -1;
        return this.credits(context, action.amount) ? 0 : -1;
      case 'grant-blocks': return this.changeInventory(context, action.typeId, action.count) ? 0 : -1;
      case 'withdraw-blocks':
        if (!this.ports.players.some(p => p.worldId === context.actor.worldId && p.playerId === context.actor.playerId && p.available)
            || this.fault(context.actorName, 'player')) return -1;
        if (!this.player(context).inventoryAvailable || this.fault(context.actorName, 'inventory') === 'unavailable') return -1;
        return this.changeInventory(context, action.typeId, -action.count) ? 0 : -1;
      case 'hire': case 'dismiss': {
        const npc = this.npc(context), player = this.player(context);
        if (!npc.ai) throw new SimulationError('SIMULATION_NPC_NOT_AI');
        const inTeam = player.crew.includes(npc.npcId) || player.fleet.includes(npc.npcId);
        if (action.kind === 'hire') {
          if (player.crew.length >= 5 || inTeam) return -2;
          if (player.factionId !== npc.factionId) return -3;
          this.set(player, 'crew', [...player.crew, npc.npcId], 'crew', context.actor.playerId); return 0;
        }
        if (!inTeam) return -1;
        this.set(player, 'crew', player.crew.filter(id => id !== npc.npcId), 'crew', context.actor.playerId); return 0;
      }
      case 'spawn-crew': {
        const player = this.player(context);
        if (player.crew.length >= 5) return -2;
        if (player.credits < action.cost) return -1;
        this.request(context, 'spawn-crew', context.actor.playerId, { cost: action.cost });
        if (!this.credits(context, -action.cost)) throw new SimulationError('SIMULATION_CREDIT_UNCONFIRMED');
        return 0;
      }
      case 'grant-equipment': case 'grant-meta-item': {
        const player = this.player(context);
        if (player.credits < action.cost) return -1;
        this.inventory(context);
        const item = action.kind === 'grant-equipment' ? action.equipment : action.metaType + ':' + action.subType;
        const known = action.kind === 'grant-equipment' ? this.ports.catalog.equipment.includes(action.equipment)
          : this.ports.catalog.metaItems.some(m => m.metaType === action.metaType && m.subType === action.subType);
        if (!known) throw new SimulationError('SIMULATION_CATALOG_ITEM_UNAVAILABLE', item);
        if (player.inventoryFull || this.fault(context.actorName, 'inventory') === 'refuse') return -2;
        this.set(player, 'equipment', [...player.equipment, item], 'equipment', context.actor.playerId);
        if (this.fault(context.actorName, 'inventory') === 'throw-after-write') throw new SimulationError('SIMULATION_INVENTORY_UNCONFIRMED');
        this.notify(context);
        if (!this.credits(context, -action.cost)) throw new SimulationError('SIMULATION_CREDIT_UNCONFIRMED');
        return 0;
      }
      case 'gravity': {
        const player = this.player(context);
        if (player.gravity === action.active) return 1;
        const npc = this.npc(context);
        if (!npc.ai || !npc.structureId) return -1;
        this.request(context, 'gravity', context.actor.playerId, { active: action.active }); return 0;
      }
      case 'activate-block': case 'toggle-block': {
        const target = this.block(context, action.x, action.y, action.z);
        if (!target?.block?.activatable || this.fault(context.actorName, 'activation')) return -1;
        if (action.kind === 'activate-block' && target.block.active === action.active) return 1;
        this.request(context, 'activation', target.structure.id,
          { x: action.x, y: action.y, z: action.z, active: action.kind === 'activate-block' ? action.active : !target.block.active }); return 0;
      }
      case 'move-to': {
        const npc = this.npc(context);
        if (npc.ai && npc.structureId) this.request(context, 'movement', npc.npcId, { x: action.x, y: action.y, z: action.z });
        return -1;
      }
      case 'destroy-prefix': {
        const player = this.player(context);
        const target = this.ports.entities.find(e => e.worldId === player.worldId && e.sectorId === player.sectorId && e.uid.startsWith(action.uidPrefix));
        if (!target) return -1;
        this.request(context, 'deletion', target.uid, { prefix: action.uidPrefix }); return 1;
      }
      case 'set-conversation-state': {
        if (!this.npc(context).ai) return -1;
        const key = JSON.stringify([context.actor.worldId, context.actor.npcId, context.actor.runtimePlayerId]);
        const before = this.conversationStates.get(key) ?? 'none';
        this.conversationStates.set(key, action.state);
        this.deltas.push({ resource: 'conversation-state', key, before, after: action.state }); return 0;
      }
      case 'hud-message': {
        const player = this.ports.players.find(p => p.worldId === context.actor.worldId && p.playerId === context.actor.playerId);
        if (player?.available && !this.fault(context.actorName, 'player')) this.request(context, 'hud', String(player.runtimePlayerId), action);
        return 0;
      }
      default: throw new SimulationError('SIMULATION_UNSUPPORTED_ACTION', action.kind);
    }
  }
}
