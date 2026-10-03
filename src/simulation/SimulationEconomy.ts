/** Journal/quest fake-port model calibrated to qualified helper protocols. This cannot prove atomic world saves. */
import type { DialogueJournaledAction } from '../core/DialogueJournaledActions.js';
import type { DialogueQuestAction } from '../core/DialogueQuestActions.js';
import { SimulationWorld, simulationNumber, type SimulationEvaluationContext } from './SimulationWorld.js';
import { SimulationError } from './SimulationTypes.js';

export interface Handle { id: string; payload: string; phase: string; context: SimulationEvaluationContext }
interface PaidSession { handle: Handle; before: number; target: string }
const INT_MAX = 2147483647;
export class SimulationEconomy {
  private readonly paid = new Map<string, PaidSession>();
  constructor(private readonly world: SimulationWorld, private readonly freshId: () => string) {}
  private get(context: SimulationEvaluationContext, area: string, keys: (string | number)[], fallback: null | string | number = null) {
    return this.world.stored(context, area, keys, fallback);
  }
  private put(context: SimulationEvaluationContext, area: string, keys: (string | number)[], value: null | string | number): void {
    this.world.write(context, this.world.address(context, area, ...keys), value);
  }
  /** Shared fake journal admission; callers must finish or preserve the unresolved barrier. */
  claim(context: SimulationEvaluationContext, id: string, payload: string): Handle | null {
    let unresolved = false;
    const handle = this.world.sql(() => {
      const previous = this.get(context, 'journal', [id, 'payload']), status = this.get(context, 'journal', [id, 'status']);
      if (previous !== null && previous !== payload) throw new SimulationError('SIMULATION_OPERATION_CONFLICT', id);
      if (status === 'committed') return null;
      if (status === 'pending' || status === 'reconciliation_required') {
        this.put(context, 'journal', [id, 'status'], 'reconciliation_required'); unresolved = true; return null;
      }
      if (status !== null && status !== 'failed') throw new SimulationError('SIMULATION_UNKNOWN_OPERATION_STATUS', id);
      const lock = this.get(context, 'journal-lock', []);
      if (lock !== null) {
        const lockStatus = this.get(context, 'journal', [String(lock), 'status']);
        if (lockStatus !== 'committed' && lockStatus !== 'failed') throw new SimulationError('SIMULATION_PLAYER_BUSY', String(lock));
        this.world.remove(context, this.world.address(context, 'journal-lock'));
      }
      this.put(context, 'journal', [id, 'payload'], payload);
      this.put(context, 'journal', [id, 'status'], 'pending');
      this.put(context, 'journal', [id, 'phase'], 'prepared');
      this.put(context, 'journal-lock', [], id);
      return { id, payload, phase: 'prepared', context };
    });
    // Native claim commits the reconciliation marker before reporting the unresolved receipt to the caller.
    if (unresolved) throw new SimulationError('SIMULATION_RECONCILIATION_REQUIRED', id);
    return handle;
  }
  stage(handle: Handle, phase: string): void {
    this.put(handle.context, 'journal', [handle.id, 'phase'], phase); handle.phase = phase;
  }
  finish(handle: Handle, status: 'committed' | 'failed', callback: () => void = () => {}): void {
    this.world.sql(() => {
      callback(); this.put(handle.context, 'journal', [handle.id, 'status'], status);
      this.world.remove(handle.context, this.world.address(handle.context, 'journal-lock'));
    });
  }
  fail(handle: Handle, error: unknown): never {
    try {
      if (handle.phase === 'prepared') this.finish(handle, 'failed');
      else this.put(handle.context, 'journal', [handle.id, 'status'], 'reconciliation_required');
    } catch { /* A broken SQL port cannot erase the unresolved native-effect barrier. */ }
    throw error;
  }
  save(handle: Handle): void {
    this.stage(handle, 'native_save_pending');
    if (this.world.fault(handle.context.actorName, 'save')) throw new SimulationError('SIMULATION_NATIVE_SAVE_UNCONFIRMED');
    // This phase records an explicitly successful FAKE save port, not a real save/SQL atomicity claim.
    this.stage(handle, 'fake_native_save_confirmed');
  }
  private run(handle: Handle | null, callback: (handle: Handle) => number): number {
    if (!handle) return 0;
    try { return callback(handle); } catch (error) { return this.fail(handle, error); }
  }
  private cooldown(context: SimulationEvaluationContext, id: string, duration: number): void {
    this.put(context, 'cooldown', [id], simulationNumber(this.world.epochMs + duration, 0, Number.MAX_SAFE_INTEGER, true));
  }
  journal(action: DialogueJournaledAction, context: SimulationEvaluationContext, attachment: string): number {
    if (action.kind === 'paid-block-activation') return this.activation(action, context, attachment);
    const player = this.world.player(context);
    if (action.kind === 'stock-purchase') {
      this.world.inventory(context);
      if (!this.world.ports.catalog.blockIds.includes(action.typeId)) throw new SimulationError('SIMULATION_CATALOG_BLOCK_UNAVAILABLE');
    }
    const handle = this.claim(context, action.kind + ':' + attachment, JSON.stringify(action));
    return this.run(handle, handle => {
      if (action.kind === 'daily-reward') {
        simulationNumber(this.world.epochMs, 0, Number.MAX_SAFE_INTEGER - action.durationMs, true);
        if (this.world.read({ kind: 'cooldown-active', actionId: action.actionId }, context)
            || action.credits > Number.MAX_SAFE_INTEGER - player.credits) { this.finish(handle, 'failed'); return 1; }
        this.stage(handle, 'credits_pending');
        if (!this.world.credits(context, action.credits)) throw new SimulationError('SIMULATION_CREDIT_UNCONFIRMED');
        this.save(handle);
        this.finish(handle, 'committed', () => this.cooldown(context, action.actionId, action.durationMs)); return 0;
      }
      const stock = simulationNumber(this.get(context, 'stock', [action.shopId, action.typeId], 0), 0, INT_MAX, true);
      const beforeCount = this.world.quantity(context, action.typeId);
      if (action.cooldownId && this.world.read({ kind: 'cooldown-active', actionId: action.cooldownId }, context)
          || player.credits < action.price || action.count > INT_MAX - beforeCount || stock < action.count) {
        this.finish(handle, 'failed'); return 1;
      }
      this.stage(handle, 'reserved');
      this.put(context, 'stock', [action.shopId, action.typeId], stock - action.count);
      this.stage(handle, 'inventory_pending');
      if (!this.world.changeInventory(context, action.typeId, action.count)) {
        this.finish(handle, 'failed', () => this.put(context, 'stock', [action.shopId, action.typeId], stock)); return 1;
      }
      if (action.price > 0) {
        this.stage(handle, 'credits_pending');
        if (!this.world.credits(context, -action.price)) throw new SimulationError('SIMULATION_CREDIT_UNCONFIRMED');
      }
      this.save(handle);
      this.finish(handle, 'committed', () => { if (action.cooldownId) this.cooldown(context, action.cooldownId, action.cooldownMs); }); return 0;
    });
  }
  private activation(action: Extract<DialogueJournaledAction, { kind: 'paid-block-activation' }>, context: SimulationEvaluationContext, attachment: string): number {
    const target = this.world.block(context, action.x, action.y, action.z);
    if (!target?.block?.activatable) throw new SimulationError('SIMULATION_BLOCK_UNAVAILABLE');
    const id = 'paid-block-activation:' + attachment;
    const key = JSON.stringify([context.actor.worldId, context.ir.persistence!.scope.projectId, context.actor.playerId, id]);
    const identity = JSON.stringify([target.structure.id, action.x, action.y, action.z, action.active]);
    let session = this.paid.get(key);
    if (session && session.target !== identity) throw new SimulationError('SIMULATION_OPERATION_CONFLICT', id);
    if (!session) {
      const handle = this.claim(context, id, JSON.stringify([identity, action.price]));
      if (!handle) return 0;
      session = { handle, before: this.world.player(context).credits, target: identity }; this.paid.set(key, session);
    }
    const handle = session.handle;
    try {
      if (handle.phase === 'prepared') {
        if (session.before < action.price) { this.finish(handle, 'failed'); this.paid.delete(key); return -2; }
        if (target.block.active === action.active) { this.finish(handle, 'committed'); this.paid.delete(key); return 1; }
        this.stage(handle, 'debit_pending');
        if (!this.world.credits(context, -action.price)) throw new SimulationError('SIMULATION_CREDIT_UNCONFIRMED');
        this.save(handle);
        this.stage(handle, 'request_pending');
        const requested = this.world.action({ kind: 'activate-block', x: action.x, y: action.y, z: action.z, active: action.active }, context);
        if (requested === -1) {
          this.stage(handle, 'refund_pending');
          if (this.world.player(context).credits !== session.before - action.price || !this.world.credits(context, action.price)) throw new SimulationError('SIMULATION_REFUND_UNCONFIRMED');
          this.save(handle); this.finish(handle, 'failed'); this.paid.delete(key); return -1;
        }
        this.stage(handle, 'awaiting_activation');
      }
      if (target.block.active !== action.active) return 2;
      this.stage(handle, 'world_save_pending');
      if (this.world.fault(context.actorName, 'save')) throw new SimulationError('SIMULATION_WORLD_SAVE_UNCONFIRMED');
      this.finish(handle, 'committed'); this.paid.delete(key); return 0;
    } catch (error) { this.paid.delete(key); return this.fail(handle, error); }
  }
  private questInstance(context: SimulationEvaluationContext, questId: string, attachment: string): string {
    const bound = this.get(context, 'quest-binding', [attachment, 'instance']);
    if (bound !== null) {
      if (this.get(context, 'quest-binding', [attachment, 'quest']) !== questId) throw new SimulationError('SIMULATION_QUEST_INVOCATION_CONFLICT');
      return String(bound);
    }
    const instance = this.get(context, 'quest', [questId, 'instance']);
    if (instance === null) throw new SimulationError('SIMULATION_QUEST_INSTANCE_REQUIRED');
    const status = this.get(context, 'quest', [questId, 'status']);
    if (status !== 'active' && status !== 'complete') throw new SimulationError('SIMULATION_QUEST_NOT_ACTIVE');
    this.world.sql(() => {
      this.put(context, 'quest-binding', [attachment, 'instance'], instance as string);
      this.put(context, 'quest-binding', [attachment, 'quest'], questId);
    });
    return String(instance);
  }
  private current(context: SimulationEvaluationContext, questId: string, instance: string, allowComplete: boolean): void {
    if (this.get(context, 'quest', [questId, 'instance']) !== instance) throw new SimulationError('SIMULATION_STALE_QUEST_INSTANCE');
    const status = this.get(context, 'quest', [questId, 'status']);
    if (status !== 'active' && !(allowComplete && status === 'complete')) throw new SimulationError('SIMULATION_QUEST_NOT_ACTIVE');
  }
  quest(action: DialogueQuestAction, context: SimulationEvaluationContext, attachment: string): number {
    if (action.kind === 'quest-offer-status') {
      const status = this.world.read({ kind: 'quest-status', questId: action.questId }, context);
      if (status === 'active') return 1;
      if (status === 'complete') return 2;
      if (status === 'none' || status === 'failed') return 0;
      throw new SimulationError('SIMULATION_UNKNOWN_QUEST_STATUS');
    }
    if (action.kind === 'quest-start' || action.kind === 'quest-set-step' || action.kind === 'quest-fail') {
      const instance = action.kind === 'quest-start' ? '' : this.questInstance(context, action.questId, attachment);
      const handle = this.claim(context, 'quest-change:' + attachment, JSON.stringify([action, instance]));
      return this.run(handle, handle => {
        this.finish(handle, 'committed', () => {
          if (action.kind === 'quest-start') {
            const status = this.get(context, 'quest', [action.questId, 'status']);
            const current = this.get(context, 'quest', [action.questId, 'instance']);
            if ((status === null) !== (current === null)) throw new SimulationError('SIMULATION_QUEST_INSTANCE_RECONCILIATION_REQUIRED');
            if (status === 'active') return;
            if (status !== null && status !== 'complete' && status !== 'failed') throw new SimulationError('SIMULATION_UNKNOWN_QUEST_STATUS');
            this.put(context, 'quest', [action.questId, 'instance'], this.freshId());
            this.put(context, 'quest', [action.questId, 'status'], 'active');
            this.put(context, 'quest', [action.questId, 'step'], action.step);
            this.put(context, 'quest', [action.questId, 'started-at'], this.world.epochMs);
            this.put(context, 'quest', [action.questId, 'completed-at'], 0);
          } else {
            this.current(context, action.questId, instance, false);
            if (action.kind === 'quest-set-step') this.put(context, 'quest', [action.questId, 'step'], action.step);
            else {
              this.put(context, 'quest', [action.questId, 'status'], 'failed');
              this.put(context, 'quest', [action.questId, 'completed-at'], this.world.epochMs);
            }
          }
        }); return 0;
      });
    }
    action = action as Extract<DialogueQuestAction, { readonly count: number }>;
    const player = this.world.player(context);
    if (action.kind === 'quest-handover' && !player.inventoryAvailable) return -1;
    if (action.count > 0 && !this.world.ports.catalog.blockIds.includes(action.typeId)) throw new SimulationError('SIMULATION_CATALOG_BLOCK_UNAVAILABLE');
    const instance = this.questInstance(context, action.questId, attachment);
    const operation = action.kind === 'quest-complete' ? 'complete' : action.operationId;
    const kind = action.kind === 'quest-handover' ? 'take' : action.kind === 'quest-complete' ? 'complete' : 'reward';
    const id = JSON.stringify(['quest', context.ir.persistence!.scope.moduleId, action.questId, instance, kind, operation]);
    const handle = this.claim(context, id, JSON.stringify(action));
    return this.run(handle, handle => {
      this.current(context, action.questId, instance, action.kind === 'quest-reward');
      if (action.kind === 'quest-handover') {
        const step = simulationNumber(this.get(context, 'quest', [action.questId, 'step'], 0), 0, INT_MAX, true);
        if (step >= action.nextStep || this.world.quantity(context, action.typeId) < action.count) { this.finish(handle, 'failed'); return -1; }
        this.stage(handle, 'inventory_pending');
        if (!this.world.changeInventory(context, action.typeId, -action.count)) throw new SimulationError('SIMULATION_WITHDRAWAL_UNCONFIRMED');
        this.save(handle);
        this.finish(handle, 'committed', () => {
          this.current(context, action.questId, instance, false);
          this.put(context, 'quest', [action.questId, 'step'], action.nextStep);
        }); return 0;
      }
      const reputation = action.kind === 'quest-reward' && action.reputationDelta !== 0
        ? simulationNumber(this.get(context, 'reputation', [action.reputationNpcId], 0), -2147483648, INT_MAX, true) : 0;
      const delta = action.kind === 'quest-reward' ? action.reputationDelta : 0;
      if (action.credits > Number.MAX_SAFE_INTEGER - player.credits
          || action.count > INT_MAX - (action.count > 0 ? this.world.quantity(context, action.typeId) : 0)
          || reputation + delta < -2147483648 || reputation + delta > INT_MAX) { this.finish(handle, 'failed'); return 1; }
      if (action.count > 0) {
        this.stage(handle, 'inventory_pending');
        if (!this.world.changeInventory(context, action.typeId, action.count)) { this.finish(handle, 'failed'); return 1; }
      }
      if (action.credits > 0) {
        this.stage(handle, 'credits_pending');
        if (!this.world.credits(context, action.credits)) throw new SimulationError('SIMULATION_CREDIT_UNCONFIRMED');
      }
      if (action.count > 0 || action.credits > 0) this.save(handle);
      this.finish(handle, 'committed', () => {
        this.current(context, action.questId, instance, action.kind === 'quest-reward');
        if (action.kind === 'quest-complete') {
          this.put(context, 'quest', [action.questId, 'status'], 'complete');
          this.put(context, 'quest', [action.questId, 'completed-at'], this.world.epochMs);
        } else {
          if (action.reputationDelta !== 0) this.put(context, 'reputation', [action.reputationNpcId], reputation + delta);
          if (action.flagName) this.world.mutation({ kind: 'flag-set', flagName: action.flagName, value: action.flagValue }, context);
        }
      }); return 0;
    });
  }
}
