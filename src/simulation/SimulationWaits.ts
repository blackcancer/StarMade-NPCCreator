/**
 * @fileoverview Deterministic FIFO wait ownership and terminal receipts.
 * One explicit poll advances one head; advancing time alone never invents an
 * engine tick. Detached owners are retained as stalled memory, not resumed.
 * This fake adapter does not qualify private Java ABI or native state writes.
 */
import { startDialogueWait, pollDialogueWait, completeDialogueWait, DIALOGUE_WAIT_LIMITS,
  type DialogueWait, type DialogueWaitState, type DialogueWaitReceipt, type DialogueWaitPorts } from '../core/DialogueWaits.js';
import { SimulationError } from './SimulationTypes.js';

interface WaitJob {
  actor: string; invocationId: string; nodeId: string; state: DialogueWaitState;
  cancelled: boolean; receipt: DialogueWaitReceipt | null; ports: DialogueWaitPorts;
  route: (code: number) => boolean;
}
export class SimulationWaits {
  private readonly jobs = new Map<string, WaitJob>();
  private readonly queues = new Map<string, string[]>();
  private readonly receipts = new Map<string, string[]>();
  private key(actor: string, invocationId: string): string { return JSON.stringify([actor, invocationId]); }

  /** Each genuine entry has a fresh generation, even when reentering the same node. */
  start(actor: string, invocationId: string, nodeId: string, generation: string, wait: DialogueWait,
    ports: DialogueWaitPorts, route: (code: number) => boolean): DialogueWaitState {
    if (this.jobs.has(generation)) throw new SimulationError('SIMULATION_DUPLICATE_WAIT_GENERATION');
    const key = this.key(actor, invocationId), queue = this.queues.get(key) ?? [];
    if (queue.length >= DIALOGUE_WAIT_LIMITS.pendingPerOwner) throw new SimulationError('SIMULATION_WAIT_QUEUE_LIMIT');
    const state = startDialogueWait(wait, generation, ports.clock());
    this.jobs.set(generation, { actor, invocationId, nodeId, state, cancelled: false, receipt: null, ports, route });
    queue.push(generation); this.queues.set(key, queue);
    return state;
  }

  /** Mark a current generation only; FIFO may still have older stale heads. */
  cancel(generation: string): boolean {
    const job = this.jobs.get(generation);
    if (!job || job.receipt) return false;
    job.cancelled = true; return true;
  }

  /** Execute at most one condition observation, then remove only this terminal head. */
  poll(actor: string, invocationId: string): { generation: string; event: string; receipt: DialogueWaitReceipt | null } | null {
    const key = this.key(actor, invocationId), queue = this.queues.get(key);
    if (!queue?.length) return null;
    const generation = queue[0], job = this.jobs.get(generation)!;
    const poll = pollDialogueWait(job.state, job.ports, job.cancelled);
    job.state = poll.state;
    if (job.state.terminal) {
      // Store evidence before acknowledgement, never retry a failed route.
      job.receipt = completeDialogueWait(job.state, () => job.route(job.state.terminal!.code));
      queue.shift();
      const retained = this.receipts.get(key) ?? [];
      retained.push(generation);
      if (retained.length > DIALOGUE_WAIT_LIMITS.receiptsPerOwner) this.jobs.delete(retained.shift()!);
      this.receipts.set(key, retained);
    }
    return { generation, event: poll.event, receipt: job.receipt ? structuredClone(job.receipt) : null };
  }

  /** Data-only copies: no callback, context, registry or mutable receipt escapes. */
  inspect(): { actor: string; invocationId: string; nodeId: string; state: DialogueWaitState; receipt: DialogueWaitReceipt | null }[] {
    return [...this.jobs.values()].map(job => structuredClone({ actor: job.actor, invocationId: job.invocationId,
      nodeId: job.nodeId, state: job.state, receipt: job.receipt }));
  }
}
