/** Independent FIFO and deterministic simulator wait oracles; no native certification. */
import assert from 'node:assert/strict';
import { DialogueSimulator } from '../src/simulation/DialogueSimulator.js';
import { SimulationWaits } from '../src/simulation/SimulationWaits.js';
import { type DialogueWait } from '../src/core/DialogueWaits.js';
import { simulationFixture, simulationIr, simulationNode } from './simulation-fixtures.js';
import { type DialogueIR } from '../src/core/DialogueIR.js';
import type { SimulationWorld } from '../src/simulation/SimulationWorld.js';

const wait: DialogueWait = { condition: { kind: 'constant', value: true }, intervalMs: 100, timeoutMs: 500,
  profile: 'native-conversation/v1', cancellation: 'owner-or-explicit' };
function program(declaration = wait): DialogueIR {
  return simulationIr([simulationNode('wait', { wait: declaration,
    reactions: [0, 1, 2, 3].map(code => ({ code, target: 'outcome-' + code })) }),
  ...[0, 1, 2, 3].map(code => simulationNode('outcome-' + code))]);
}
function enter(simulator: DialogueSimulator, actor = 'alice', invocationId = 'conversation-1'): void {
  simulator.execute({ kind: 'enter', actor, dialogueRef: 'dialogue-a', invocationId });
  simulator.play(actor);
}
describe('bounded waits in deterministic simulation', () => {
  it('models four outcomes, throttling, deadline priority and two independent actors without implicit ticks', () => {
    for (const code of [0, 1, 2, 3]) {
      const declaration: DialogueWait = code === 1 ? { ...wait, condition: { kind: 'constant', value: false } }
        : code === 2 ? { ...wait, condition: { kind: 'inventory', typeId: 5, count: 1 } } : wait;
      const fixture = simulationFixture();
      const source = program(declaration);
      const simulator = new DialogueSimulator({ 'dialogue-a': source }, { ...fixture, expected: [
        { kind: 'result', actor: 'alice', nodeId: 'wait', code }, { kind: 'status', actor: 'alice', value: 'ended' },
      ] });
      enter(simulator); enter(simulator, 'bob', 'conversation-bob');
      assert.equal(simulator.inspect().conversations.alice.status, 'waiting');
      assert.equal(simulator.inspect().waits[0].state.observations, 0);
      assert.equal(simulator.inspect().conversations.bob.status, 'waiting');
      simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'wait' });
      assert.equal(simulator.inspect().waits.length, 2);
      if (code === 1) {
        simulator.execute({ kind: 'poll-wait', actor: 'alice' });
        simulator.execute({ kind: 'advance', milliseconds: 99 });
        simulator.execute({ kind: 'poll-wait', actor: 'alice' });
        assert.equal(simulator.inspect().waits[0].state.observations, 1);
        simulator.execute({ kind: 'advance', milliseconds: 401 });
        assert.equal(simulator.inspect().conversations.alice.status, 'waiting');
      }
      if (code === 2) simulator.execute({ kind: 'inject', actor: 'alice', port: 'inventory', mode: 'unavailable', enabled: true });
      if (code === 3) simulator.execute({ kind: 'cancel-wait', actor: 'alice' });
      simulator.execute({ kind: 'poll-wait', actor: 'alice' });
      assert.equal(simulator.inspect().conversations.alice.nodeId, 'outcome-' + code);
      simulator.play('alice'); assert.equal(simulator.report().verdict, 'passed');
      assert.equal(simulator.inspect().conversations.bob.status, 'waiting');
      const completed = simulator.inspect();
      simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'wait' });
      assert.deepEqual(simulator.inspect().waits, completed.waits);
      assert.equal(simulator.inspect().conversations.alice.nodeId, 'outcome-' + code);
      simulator.execute({ kind: 'cancel-wait', actor: 'alice' });
      simulator.execute({ kind: 'poll-wait', actor: 'alice' });
      assert.deepEqual(simulator.inspect().waits, completed.waits);
      simulator.restart(); assert.deepEqual(simulator.inspect().waits, []);
      assert.deepEqual(simulator.inspect().conversations, {});
      const replay = new DialogueSimulator({ 'dialogue-a': source }, simulator.record());
      assert.equal(replay.report().verdict, 'failed'); // Reset has not run authored expectations.
    }
  });

  it('distinguishes native close notification, detached ownership, reopen and lifecycle failure', () => {
    const simulator = new DialogueSimulator({ 'dialogue-a': program() }, simulationFixture());
    enter(simulator); simulator.execute({ kind: 'notify-close', actor: 'alice' });
    assert.equal(simulator.inspect().conversations.alice.status, 'waiting');
    simulator.execute({ kind: 'poll-wait', actor: 'alice' });
    assert.equal(simulator.inspect().waits[0].receipt!.outcome.code, 0);
    enter(simulator, 'alice', 'conversation-2'); simulator.execute({ kind: 'detach', actor: 'alice' });
    simulator.execute({ kind: 'advance', milliseconds: 1000 });
    simulator.execute({ kind: 'poll-wait', actor: 'alice' });
    assert.equal(simulator.inspect().conversations.alice.status, 'detached');
    assert.equal(simulator.inspect().waits[1].state.observations, 0);
    assert.equal(simulator.inspect().waits[1].receipt, null);
    enter(simulator, 'alice', 'conversation-3'); simulator.execute({ kind: 'poll-wait', actor: 'alice' });
    assert.equal(simulator.inspect().waits[2].receipt!.outcome.code, 0);
    assert.equal(simulator.inspect().waits[1].receipt, null);
    enter(simulator, 'alice', 'conversation-4');
    simulator.execute({ kind: 'inject', actor: 'alice', port: 'player', mode: 'unavailable', enabled: true });
    simulator.execute({ kind: 'poll-wait', actor: 'alice' });
    const lost = simulator.inspect().waits[3];
    assert.equal(lost.receipt!.outcome.code, 3); assert.equal(lost.receipt!.navigation, 'suppressed');
    assert.equal(lost.state.observations, 0); assert.equal(simulator.inspect().conversations.alice.status, 'detached');
    assert.throws(() => simulator.execute({ kind: 'cancel-wait', actor: 'bob' }), /SIMULATION_CONVERSATION_REQUIRED/);
  });

  it('drains stale FIFO heads without adopting or deleting a reentered wait at the same node', () => {
    const fixture = simulationFixture();
    const ir = simulationIr([simulationNode('entry', { action: { kind: 'adjust-credits', amount: 1 }, reactions: [{ code: 0, target: 'wait' }, { code: -1, target: 'outcome-2' }] }),
      ...program({ ...wait, condition: { kind: 'credits', operator: '>=', amount: 102 } }).nodes]);
    const simulator = new DialogueSimulator({ 'dialogue-a': ir }, fixture);
    enter(simulator); const first = simulator.inspect().waits[0].state.generation;
    simulator.execute({ kind: 'poll-wait', actor: 'alice' });
    simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'entry' }); simulator.step('alice');
    const second = simulator.inspect().waits[1].state.generation;
    assert.notEqual(second, first);
    simulator.execute({ kind: 'poll-wait', actor: 'alice' });
    assert.equal(simulator.inspect().waits[0].receipt!.navigation, 'suppressed');
    assert.equal(simulator.inspect().waits[0].state.observations, 1);
    assert.equal(simulator.inspect().conversations.alice.status, 'waiting');
    simulator.execute({ kind: 'poll-wait', actor: 'alice' });
    assert.equal(simulator.inspect().waits[1].receipt!.navigation, 'confirmed');
    assert.equal(simulator.inspect().conversations.alice.nodeId, 'outcome-0');
    assert.equal(simulator.inspect().ports.players[0].credits, 102);
    const report = simulator.inspect(); report.waits[1].state.observations = 999;
    assert.equal(simulator.inspect().waits[1].state.observations, 1);
  });

  it('owns bounded queues and receipts, rejects duplicate generations and never repeats a failed route', () => {
    const registry = new SimulationWaits(); let observations = 0, routes = 0, active = '';
    const ports = { owner: () => true, clock: () => 0, observe: () => { observations++; return true; } };
    assert.equal(registry.poll('alice', 'a'), null); assert.equal(registry.cancel('missing'), false);
    registry.start('alice', 'a', 'wait', 'first', wait, ports, () => { routes++; return false; });
    assert.throws(() => registry.start('alice', 'a', 'wait', 'first', wait, ports, () => true), /SIMULATION_DUPLICATE_WAIT_GENERATION/);
    const failed = registry.poll('alice', 'a')!;
    assert.equal(failed.receipt!.navigation, 'failed'); assert.equal(failed.receipt!.outcome.code, 0);
    assert.equal(registry.cancel('first'), false); assert.equal(registry.poll('alice', 'a'), null);
    assert.equal(routes, 1); assert.equal(observations, 1);
    for (let i = 0; i < 64; i++) {
      active = 'generation-' + i;
      registry.start('alice', 'a', 'wait', active, wait, { ...ports, owner: () => active === 'generation-' + i }, () => true);
    }
    assert.throws(() => registry.start('alice', 'a', 'wait', 'overflow', wait, ports, () => true), /SIMULATION_WAIT_QUEUE_LIMIT/);
    assert.equal(registry.cancel(active), true);
    for (let i = 0; i < 64; i++) {
      const result = registry.poll('alice', 'a')!;
      assert.equal(result.receipt!.outcome.code, 3);
      assert.equal(result.receipt!.navigation, i === 63 ? 'confirmed' : 'suppressed');
    }
    assert.equal(observations, 1); assert.equal(registry.inspect().length, 32);
    assert.equal(registry.cancel('first'), false);
    const copied = registry.inspect(); copied[0].receipt!.navigation = 'failed';
    assert.equal(registry.inspect()[0].receipt!.navigation, 'suppressed');
    let now = 0;
    registry.start('bob', 'b', 'wait', 'false', wait, { owner: () => true, clock: () => now, observe: () => false }, () => true);
    assert.equal(registry.poll('bob', 'b')!.event, 'observed-false');
    now = 99; assert.equal(registry.poll('bob', 'b')!.event, 'throttled');
    now = 500; assert.equal(registry.poll('bob', 'b')!.receipt!.outcome.code, 1);
  });

  it('keeps a successful observation separate from lost ownership during routing, and refuses evicted replays', () => {
    const simulator = new DialogueSimulator({ 'dialogue-a': program() }, simulationFixture());
    enter(simulator);
    // Adversarial fake-port boundary, not an authoring callback: perform the
    // real typed read, then remove its registered NPC before route admission.
    const world = (simulator as unknown as { world: SimulationWorld }).world;
    const observe = world.condition.bind(world);
    world.condition = (condition, context) => {
      const result = observe(condition, context); world.ports.npcs.splice(0, 1); return result;
    };
    simulator.execute({ kind: 'poll-wait', actor: 'alice' });
    const receipt = simulator.inspect().waits[0].receipt!;
    assert.equal(receipt.outcome.code, 0); assert.equal(receipt.navigation, 'failed');
    assert.equal(simulator.inspect().conversations.alice.nodeId, 'wait');
    const nodes = Array.from({ length: 33 }, (_, index) => simulationNode('wait-' + index, { wait: structuredClone(wait), reactions: [
      { code: 0, target: index === 32 ? 'success' : 'wait-' + (index + 1) },
      { code: 1, target: 'timeout' }, { code: 2, target: 'failure' }, { code: 3, target: 'cancelled' },
    ] }));
    const history = new DialogueSimulator({ 'dialogue-a': simulationIr([...nodes,
      ...['success', 'timeout', 'failure', 'cancelled'].map(id => simulationNode(id))]) }, simulationFixture());
    history.execute({ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'retention' });
    for (let index = 0; index < 33; index++) { history.step('alice'); history.execute({ kind: 'poll-wait', actor: 'alice' }); }
    assert.equal(history.inspect().waits.length, 32);
    assert.throws(() => history.execute({ kind: 'replay', actor: 'alice', nodeId: 'wait-0' }), /SIMULATION_WAIT_RECEIPT_EVICTED/);
    assert.equal(history.inspect().conversations.alice.nodeId, 'success');
  });
});
