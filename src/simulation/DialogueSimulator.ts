/** @fileoverview Typed-IR replay for CLI/Test adapters using isolated ports; never evaluates authored source. */
import { decodeDialogueInput } from '../core/DialogueInput.js';
import type { DialogueIR, DialogueIRNode } from '../core/DialogueIR.js';
import { dialogueActionContract } from '../core/DialogueActions.js';
import { isDialogueJournaledActionKind, type DialogueJournaledAction } from '../core/DialogueJournaledActions.js';
import { isDialogueQuestActionKind, type DialogueQuestAction } from '../core/DialogueQuestActions.js';
import { assertProjectJson } from '../project/ProjectSchema.js';
import { decodeSimulationScenario, decodeSimulationStep, persistenceKey, SIMULATION_LIMITS } from './ScenarioInput.js';
import { SimulationWorld, simulationNumber, simulationValue, type SimulationEvaluationContext } from './SimulationWorld.js';
import { SimulationEconomy } from './SimulationEconomy.js';
import { SimulationCampaigns } from './SimulationCampaigns.js';
import { SimulationWaits } from './SimulationWaits.js';
import { SimulationError, type SimulationScenario, type SimulationStep, type SimulationTrace, type SimulationConversation,
  type SimulationInspection, type SimulationExpectation } from './SimulationTypes.js';

/** Source origins belong to the authoring adapter, not the semantic IR or an inferred SVG identifier. */
export type SimulationOrigins = Readonly<Record<string, Readonly<Record<string, string>>>>;
export interface SimulationAssertion {
  readonly index: number; readonly expected: SimulationExpectation; readonly actual: unknown; readonly passed: boolean;
}
export interface SimulationReport {
  readonly profile: 'deterministic-fake-ports/v1'; readonly nativeQualified: false; readonly worldSaveAtomic: false;
  readonly verdict: 'passed' | 'failed' | 'unasserted'; readonly stubbed: boolean;
  readonly assertions: readonly SimulationAssertion[]; readonly inspection: SimulationInspection;
}

function stable(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable((value as Record<string, unknown>)[key])).join(',') + '}';
}

export class DialogueSimulator {
  private readonly initial: SimulationScenario;
  private readonly dialogues: Record<string, DialogueIR> = {};
  private readonly nodeIndexes = new Map<DialogueIR, ReadonlyMap<string, DialogueIRNode>>();
  private readonly origins: SimulationOrigins;
  private readonly owners: Readonly<Record<string, string>>;
  private world: SimulationWorld;
  private economy: SimulationEconomy;
  private campaigns: SimulationCampaigns;
  private waits = new SimulationWaits();
  private readonly activeWaits = new Map<string, string>();
  private conversations: Record<string, SimulationConversation> = {};
  private trace: SimulationTrace[] = [];
  private recorded: SimulationStep[] = [];
  private visited = new Map<string, Set<string>>();
  private invocations = new Set<string>();
  private randomState: number;
  private instanceSequence = 0;
  private transitions = 0;
  /**
   * Admit and clone executable-free IR, scenario and optional source/ownership mappings.
   * @param dialogues Dialogue-ID keyed IR, independently validated before execution.
   * @param scenario Closed fixture including initial ports, commands and authored expectations.
   * @param origins Optional business-node to Blockly-block mappings, not execution authority.
   * @param owners Optional dialogue to NPC-definition mappings; mismatches refuse entry.
   * @throws {SimulationError} For invalid IR/scenarios or a missing initial dialogue.
   */
  constructor(dialogues: Readonly<Record<string, unknown>>, scenario: unknown, origins: SimulationOrigins = {}, owners: Readonly<Record<string, string>> = {}) {
    this.initial = decodeSimulationScenario(scenario);
    assertProjectJson(dialogues, SIMULATION_LIMITS.bytes);
    assertProjectJson(origins, SIMULATION_LIMITS.bytes);
    assertProjectJson(owners, SIMULATION_LIMITS.bytes);
    for (const [id, value] of Object.entries(dialogues)) {
      const decoded = decodeDialogueInput(value);
      if (!decoded.ir) throw new SimulationError('SIMULATION_INVALID_IR', id + ':' + JSON.stringify(decoded.diagnostics));
      this.dialogues[id] = decoded.ir;
      this.nodeIndexes.set(decoded.ir, new Map(decoded.ir.nodes.map(node => [node.id, node])));
    }
    if (!Object.hasOwn(this.dialogues, this.initial.dialogueRef)) throw new SimulationError('SIMULATION_UNKNOWN_DIALOGUE', this.initial.dialogueRef);
    this.origins = structuredClone(origins);
    this.owners = structuredClone(owners);
    this.world = new SimulationWorld(this.initial.ports, this.initial.clock);
    this.randomState = this.initial.seed;
    this.economy = new SimulationEconomy(this.world, () => this.freshInstance());
    this.campaigns = new SimulationCampaigns(this.world, this.economy, () => this.freshInstance());
  }
  /** Return caller-owned data; inspecting or exporting cannot alter execution state or its original snapshot. */
  inspect(): SimulationInspection {
    return structuredClone({ epochMs: this.world.epochMs, monotonicMs: this.world.monotonicMs,
      ports: this.world.ports, conversations: this.conversations, pending: this.world.pending, waits: this.waits.inspect(), trace: this.trace });
  }
  /** Reset ports, clock, seed and invocation receipts to the original snapshot, not a native world save. */
  restart(): void {
    this.world = new SimulationWorld(this.initial.ports, this.initial.clock);
    this.conversations = {}; this.trace = []; this.recorded = []; this.visited.clear(); this.invocations.clear();
    this.waits = new SimulationWaits(); this.activeWaits.clear();
    this.randomState = this.initial.seed; this.transitions = 0;
    this.instanceSequence = 0;
    this.economy = new SimulationEconomy(this.world, () => this.freshInstance());
    this.campaigns = new SimulationCampaigns(this.world, this.economy, () => this.freshInstance());
  }
  /** Expectations remain authored oracles. Never replace them with the simulator's own observed result. */
  record(): SimulationScenario { return structuredClone({ ...this.initial, steps: this.recorded }); }
  private random(): number {
    this.randomState = (this.randomState + 0x6D2B79F5) >>> 0;
    let value = this.randomState;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  }
  private freshInstance(): string { return 'simulated-instance-' + ++this.instanceSequence + '-' + this.random().toString(16).slice(2); }
  // Index only decoded, privately owned IR. Mutable world ports, pending jobs
  // and attachment membership deliberately keep their lifecycle checks.
  private nodeAt(ir: DialogueIR, id: string): DialogueIRNode { return this.nodeIndexes.get(ir)!.get(id)!; }
  private context(actorName: string): SimulationEvaluationContext {
    if (!Object.hasOwn(this.initial.actors, actorName)) throw new SimulationError('SIMULATION_UNKNOWN_ACTOR', actorName);
    const conversation = this.conversations[actorName];
    if (!conversation) throw new SimulationError('SIMULATION_CONVERSATION_REQUIRED', actorName);
    return { actorName, actor: this.initial.actors[actorName], ir: this.dialogues[conversation.dialogueRef], variables: conversation.variables };
  }
  private emit(actor: string | null, node: DialogueIRNode | null, property: string, kind: SimulationTrace['kind'], result: unknown): void {
    const dialogueRef = actor === null ? null : this.conversations[actor]?.dialogueRef ?? null;
    this.trace.push({ sequence: this.trace.length, epochMs: this.world.epochMs, monotonicMs: this.world.monotonicMs,
      actor, dialogueRef, nodeId: node?.id ?? null, property,
      blockId: dialogueRef !== null && node !== null ? this.origins[dialogueRef]?.[node.id] ?? null : null,
      kind, result: structuredClone(result), deltas: this.world.drainDeltas() });
  }
  private enter(step: Extract<SimulationStep, { kind: 'enter' | 'enter-at' }>): void {
    if (!Object.hasOwn(this.initial.actors, step.actor)) throw new SimulationError('SIMULATION_UNKNOWN_ACTOR', step.actor);
    if (!Object.hasOwn(this.dialogues, step.dialogueRef)) throw new SimulationError('SIMULATION_UNKNOWN_DIALOGUE', step.dialogueRef);
    const actor = this.initial.actors[step.actor];
    if (Object.hasOwn(this.owners, step.dialogueRef) && this.owners[step.dialogueRef] !== actor.npcDefinitionId)
      throw new SimulationError('SIMULATION_DIALOGUE_ACTOR_OWNER', step.dialogueRef);
    const identity = JSON.stringify([actor.worldId, actor.playerId, step.invocationId]);
    if (this.invocations.has(identity)) throw new SimulationError('SIMULATION_DUPLICATE_INVOCATION', step.invocationId);
    const ir = this.dialogues[step.dialogueRef];
    const root = step.kind === 'enter' ? ir.root : step.nodeId;
    const node = this.nodeAt(ir, root);
    if (!node) throw new SimulationError('SIMULATION_UNKNOWN_NODE', root);
    this.invocations.add(identity);
    this.conversations[step.actor] = { dialogueRef: step.dialogueRef, invocationId: step.invocationId, nodeId: root,
      status: 'ready', variables: {}, displayText: null };
    if (ir.campaigns) this.campaigns.attach(this.context(step.actor), step.invocationId);
    this.visited.set(step.actor, new Set());
    this.emit(step.actor, node, '', 'enter', { invocationId: step.invocationId });
  }
  private evaluate(actor: string, node: DialogueIRNode): void {
    const context = this.context(actor), conversation = this.conversations[actor];
    let property = '';
    try {
      if (++this.transitions > SIMULATION_LIMITS.transitions) throw new SimulationError('SIMULATION_TRANSITION_LIMIT');
      this.visited.get(actor)!.add(node.id);
      let code: number | null = null;
      if (node.action) {
        property = 'action';
        const action = { ...node.action };
        for (const binding of node.bindings ?? []) {
          const scope = context.ir.variables?.some(variable => variable.name === binding.variable) ? 'module' : 'conversation';
          const value = simulationValue({ kind: 'variable', scope, name: binding.variable }, context);
          Object.assign(action, { [binding.property]: simulationNumber(value) });
        }
        const attachment = JSON.stringify([conversation.invocationId, node.id]);
        code = action.kind === 'campaign-transition' ? this.campaigns.transition(action, context, conversation.invocationId, node.id)
          : isDialogueJournaledActionKind(action.kind) ? this.economy.journal(action as DialogueJournaledAction, context, attachment)
          : isDialogueQuestActionKind(action.kind) ? this.economy.quest(action as DialogueQuestAction, context, attachment) : this.world.action(action, context);
        const contract = dialogueActionContract(action.kind);
        this.emit(actor, node, property, 'action', { code, meaning: (contract.resultMeanings as Readonly<Record<number, string>>)[code], completion: contract.completion });
      } else if (node.wait) {
        property = 'wait';
        const generation = this.freshInstance();
        this.activeWaits.set(actor, generation);
        const player = this.world.ports.players.find(p => p.worldId === context.actor.worldId && p.playerId === context.actor.playerId);
        const npc = this.world.ports.npcs.find(n => n.worldId === context.actor.worldId && n.npcId === context.actor.npcId);
        const structureId = npc?.structureId;
        const structure = this.world.ports.structures.find(s => s.worldId === context.actor.worldId && s.id === structureId);
        const owned = (entering = false) => this.conversations[actor] === conversation && conversation.nodeId === node.id
          && conversation.status === (entering ? 'ready' : 'waiting') && this.activeWaits.get(actor) === generation
          && player !== undefined && npc !== undefined && player.available && npc.available && npc.ai
          && this.world.ports.players.includes(player) && this.world.ports.npcs.includes(npc)
          && npc.structureId === structureId
          && (structureId === null || structure !== undefined && this.world.ports.structures.includes(structure))
          && this.world.fault(actor, 'player') === undefined && this.world.fault(actor, 'npc') === undefined;
        if (!owned(true)) {
          code = 3;
          this.emit(actor, node, property, 'wait', { generation, event: 'entry-owner-unavailable', code });
        } else {
          this.waits.start(actor, conversation.invocationId, node.id, generation, node.wait, {
            owner: owned, clock: () => this.world.monotonicMs, observe: () => this.world.condition(node.wait!.condition, context),
          }, outcome => {
            if (!owned()) return false;
            const reaction = node.reactions!.find(r => r.code === outcome)!;
            conversation.nodeId = reaction.target; conversation.status = 'ready';
            return conversation.nodeId === reaction.target;
          });
          conversation.status = 'waiting';
          this.emit(actor, node, property, 'wait', { generation, event: 'registered', code: -1 });
          return;
        }
      } else if (node.condition) {
        property = 'condition';
        const value = this.world.condition(node.condition, context); code = value ? 0 : -1;
        this.emit(actor, node, property, 'condition', { value, code });
      } else if (node.customEffect) {
        property = 'customEffect';
        const stub = this.initial.customStubs[node.customEffect.name];
        if (!stub || stable(stub.declaration) !== stable(node.customEffect)) throw new SimulationError('SIMULATION_UNSUPPORTED_CUSTOM', node.customEffect.name);
        const outcome = stub.outcomes[Math.floor(this.random() * stub.outcomes.length)];
        for (const change of outcome.changes) {
          const changed = change.resource === 'credits' ? this.world.credits(context, change.delta)
            : this.world.changeInventory(context, change.typeId, change.delta);
          if (!changed) throw new SimulationError('SIMULATION_STUB_EFFECT_REFUSED', change.resource);
        }
        code = outcome.code;
        this.emit(actor, node, property, 'custom-stub', { code, classification: node.customEffect.contract.results.find(r => r.code === code)!.classification,
          declarationOnly: true, nativeQualified: false });
      } else if (node.runtimeRead) {
        property = 'runtimeRead';
        const read = node.runtimeRead;
        delete conversation.variables[read.variable];
        const fallback = simulationValue(read.defaultValue, context);
        const value = this.world.stored(context, 'table', [read.table, read.column], fallback);
        conversation.variables[read.variable] = value; code = 0;
        this.emit(actor, node, property, 'read', { code, destination: read.variable, value });
      } else if (node.display) {
        property = 'display';
        const display = node.display;
        let value = this.world.read(display.read, context);
        if (display.transform === 'floor') value = Math.floor(simulationNumber(value));
        if (display.transform === 'ceil-seconds') value = Math.ceil(simulationNumber(value) / 1000);
        if (/\{(?:name|partner|faction|owner|self|entity)\}/.test(display.text)) throw new SimulationError('SIMULATION_UNSUPPORTED_NATIVE_TEXT');
        conversation.displayText = display.text.replace(/%%|%s/g, token => token === '%%' ? '%' : String(value)); code = 0;
        this.emit(actor, node, property, 'display', { code, value, text: conversation.displayText });
      }
      if (code !== null) {
        const reaction = node.reactions!.find(r => r.code === code);
        if (!reaction) throw new SimulationError('SIMULATION_UNROUTED_RESULT', String(code));
        conversation.nodeId = reaction.target; conversation.status = 'ready';
      } else {
        conversation.status = node.choices.length ? 'choice' : 'ended';
        this.emit(actor, node, '', conversation.status === 'choice' ? 'choice' : 'end', { choices: node.choices });
      }
    } catch (error) {
      const failure = error instanceof SimulationError ? error : new SimulationError('SIMULATION_EFFECT_ERROR');
      conversation.status = failure.code.startsWith('SIMULATION_UNSUPPORTED_') ? 'unsupported' : 'error';
      this.emit(actor, node, property, 'error', { code: failure.code, property: failure.property });
    }
  }
  /** A step is exactly one node observation/effect. Plain messages wait for a choice, never a guessed native timer. */
  private stepNode(actor: string): void {
    const context = this.context(actor), conversation = this.conversations[actor];
    if (conversation.status !== 'ready') throw new SimulationError('SIMULATION_NOT_READY', actor);
    this.evaluate(actor, this.nodeAt(context.ir, conversation.nodeId));
  }
  step(actor: string): void { this.execute({ kind: 'step', actor }); }
  play(actor: string): void { this.execute({ kind: 'play', actor }); }
  /** Stop before evaluating a selected node. Each transition remains individually reversible. */
  continueUntil(actor: string, stops: ReadonlySet<string>): void {
    this.context(actor);
    const conversation = this.conversations[actor];
    while (conversation.status === 'ready' && !stops.has(conversation.nodeId)) this.step(actor);
  }
  /**
   * Record a bounded admitted command. Throws SimulationError on invalid commands or unavailable lifecycle state.
   * @param value Data-only SimulationStep; no implicit choice, time advance or native callback is invented.
   */
  execute(value: unknown): void {
    const step = decodeSimulationStep(value);
    if (this.recorded.length >= SIMULATION_LIMITS.steps) throw new SimulationError('SIMULATION_STEP_LIMIT');
    if ('actor' in step && !Object.hasOwn(this.initial.actors, step.actor)) throw new SimulationError('SIMULATION_UNKNOWN_ACTOR', step.actor);
    switch (step.kind) {
      case 'enter-at': case 'enter': this.enter(step); break;
      case 'step': this.stepNode(step.actor); break;
      case 'play': this.context(step.actor); while (this.conversations[step.actor].status === 'ready') this.stepNode(step.actor); break;
      case 'choose': {
        const context = this.context(step.actor), conversation = this.conversations[step.actor];
        const node = this.nodeAt(context.ir, conversation.nodeId);
        const choice = node.choices[step.index];
        if (conversation.status !== 'choice' || !choice) throw new SimulationError('SIMULATION_INVALID_CHOICE', step.actor);
        conversation.nodeId = choice.target; conversation.status = 'ready'; conversation.displayText = null;
        this.emit(step.actor, node, 'choices.' + step.index, 'choice', { index: step.index, target: choice.target }); break;
      }
      case 'replay': {
        const context = this.context(step.actor);
        if (!this.visited.get(step.actor)!.has(step.nodeId)) throw new SimulationError('SIMULATION_UNOBSERVED_CALLBACK', step.nodeId);
        const node = this.nodeAt(context.ir, step.nodeId);
        if (node.wait) {
          const snapshot = this.waits.inspect().reverse().find(job => job.actor === step.actor && job.invocationId === this.conversations[step.actor].invocationId && job.nodeId === node.id);
          if (!snapshot) throw new SimulationError('SIMULATION_WAIT_RECEIPT_EVICTED', node.id);
          this.emit(step.actor, node, 'wait', 'wait', { event: 'registration-replay', generation: snapshot.state.generation,
            receipt: snapshot.receipt, ...(snapshot.receipt ? { code: snapshot.receipt.outcome.code } : {}) });
          break;
        }
        if (!node.action && !node.condition && !node.customEffect && !node.runtimeRead && !node.display) throw new SimulationError('SIMULATION_NOT_A_CALLBACK', step.nodeId);
        this.conversations[step.actor].nodeId = node.id;
        this.evaluate(step.actor, node); break;
      }
      case 'advance': this.world.advance(step.milliseconds); this.emit(null, null, '', 'advance', { milliseconds: step.milliseconds }); break;
      case 'poll-wait': {
        const context = this.context(step.actor), conversation = this.conversations[step.actor];
        if (conversation.status === 'detached') {
          this.emit(step.actor, null, 'wait', 'lifecycle', { event: 'detached-no-engine-callback' }); break;
        }
        const result = this.waits.poll(step.actor, conversation.invocationId);
        const job = result ? this.waits.inspect().find(job => job.state.generation === result.generation)! : null;
        this.emit(step.actor, job ? this.nodeAt(context.ir, job.nodeId) : null, 'wait', 'wait', result ? {
          ...result, ...(result.receipt ? { code: result.receipt.outcome.code } : {}),
        } : null);
        if (result?.receipt && !result.receipt.outcome.routable && conversation.status === 'waiting'
            && this.activeWaits.get(step.actor) === result.generation) conversation.status = 'detached';
        break;
      }
      case 'cancel-wait': {
        this.context(step.actor);
        const generation = this.activeWaits.get(step.actor);
        const cancelled = generation === undefined ? false : this.waits.cancel(generation);
        this.emit(step.actor, null, 'wait', 'lifecycle', { event: 'explicit-cancel-request', cancelled }); break;
      }
      case 'notify-close': this.context(step.actor);
        this.emit(step.actor, null, 'wait', 'lifecycle', { event: 'native-close-notification-only', cancelled: false }); break;
      case 'detach': this.context(step.actor); this.conversations[step.actor].status = 'detached';
        this.emit(step.actor, null, 'wait', 'lifecycle', { event: 'conversation-detached', pendingDiscarded: false }); break;
      case 'inject': this.world.inject(step.actor, step.port, step.mode, step.enabled); this.emit(step.actor, null, '', 'inject', step); break;
      case 'observe-block': this.world.observeBlock(this.context(step.actor), step.x, step.y, step.z, step.active);
        this.emit(step.actor, null, '', 'observation', step); break;
      case 'observe-position': this.world.observePosition(this.context(step.actor), step.structureId, step.position);
        this.emit(step.actor, null, '', 'observation', step); break;
    }
    this.recorded.push(step);
  }
  assertions(): SimulationAssertion[] {
    return this.initial.expected.map((expected, index) => {
      let actual: unknown;
      let value: unknown = 'value' in expected ? expected.value : expected.code;
      const actor = 'actor' in expected ? this.initial.actors[expected.actor] : null;
      switch (expected.kind) {
        case 'credits': actual = this.world.ports.players.find(p => p.worldId === actor!.worldId && p.playerId === actor!.playerId)?.credits; break;
        case 'inventory': {
          const player = this.world.ports.players.find(p => p.worldId === actor!.worldId && p.playerId === actor!.playerId);
          actual = player?.available && player.inventoryAvailable ? player.inventory[String(expected.typeId)] ?? 0 : undefined; break;
        }
        case 'persistent': {
          const entry = this.world.ports.persistent.find(e => persistenceKey(e.address) === persistenceKey(expected.address));
          actual = entry ? { found: true, value: entry.value } : { found: false, value: null };
          value = { found: expected.found, value: expected.value }; break;
        }
        case 'result': {
          const result = [...this.trace].reverse().find(t => t.actor === expected.actor && t.nodeId === expected.nodeId && ['action', 'custom-stub', 'condition', 'read', 'display', 'error', 'wait'].includes(t.kind));
          actual = (result?.result as { code?: unknown } | undefined)?.code; value = expected.code; break;
        }
        case 'status': actual = this.conversations[expected.actor]?.status; break;
      }
      return { index, expected: structuredClone(expected), actual: actual === undefined ? { unavailable: true } : structuredClone(actual), passed: stable(actual) === stable(value) };
    });
  }
  /** Return an independent assertion verdict and caller-owned trace; never a native or atomic-save certificate. */
  report(): SimulationReport {
    const assertions = this.assertions(), failed = this.trace.some(t => t.kind === 'error') || assertions.some(a => !a.passed);
    return { profile: 'deterministic-fake-ports/v1', nativeQualified: false, worldSaveAtomic: false,
      verdict: failed ? 'failed' : assertions.length ? 'passed' : 'unasserted', stubbed: this.trace.some(t => t.kind === 'custom-stub'),
      assertions, inspection: this.inspect() };
  }
  /** Fixture execution is explicit. No invented choices, implicit scheduler ticks or automatic effect retries. */
  run(): SimulationReport { this.restart(); for (const step of this.initial.steps) this.execute(step); return this.report(); }
}
