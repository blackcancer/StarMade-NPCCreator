/** Authored movement/arrival/door oracles. Observations are explicit fake ports, never native receipts. */
import assert from 'node:assert/strict';
import { DialogueSimulator } from '../src/simulation/DialogueSimulator.js';
import { decodeSimulationStep } from '../src/simulation/ScenarioInput.js';
import { simulationFixture, simulationIr, simulationNode, simulationNpc } from './simulation-fixtures.js';
import type { SimulationWorld } from '../src/simulation/SimulationWorld.js';

const destination = { x: 4, y: 5, z: 6 };
const wait = { intervalMs: 100, timeoutMs: 500, profile: 'native-conversation/v1' as const, cancellation: 'owner-or-explicit' as const };
function program() {
  const outcomes = (success: string) => [0, 1, 2, 3].map(code => ({ code, target: [success, 'timeout', 'failure', 'cancelled'][code] }));
  return simulationIr([
    simulationNode('move', { action: { kind: 'move-to', ...destination }, reactions: [{ code: -1, target: 'arrival' }] }),
    simulationNode('arrival', { wait: { ...wait, condition: { kind: 'at-block', ...destination } }, reactions: outcomes('door') }),
    simulationNode('door', { action: { kind: 'activate-block', x: 1, y: 2, z: 3, active: true },
      reactions: [{ code: 0, target: 'opened' }, { code: 1, target: 'opened' }, { code: -1, target: 'failure' }] }),
    simulationNode('opened', { wait: { ...wait, condition: { kind: 'observed',
      read: { kind: 'block-active', x: 1, y: 2, z: 3 }, operator: '==', value: true } }, reactions: outcomes('done') }),
    ...['done', 'timeout', 'failure', 'cancelled'].map(id => simulationNode(id)),
  ]);
}
function start(simulator: DialogueSimulator, actor = 'alice', invocationId = 'sequence') {
  simulator.execute({ kind: 'enter', actor, dialogueRef: 'dialogue-a', invocationId }); simulator.play(actor);
}
describe('movement, observed arrival and door sequences', () => {
  it('never invents movement or activation and replays recorded observations deterministically', () => {
    const fixture = simulationFixture();
    fixture.actors.bob = { ...fixture.actors.bob, npcId: 'npc-instance-b' };
    fixture.ports.npcs.push(simulationNpc(fixture.actors.bob));
    const simulator = new DialogueSimulator({ 'dialogue-a': program() }, { ...fixture, expected: [
      { kind: 'result', actor: 'alice', nodeId: 'arrival', code: 0 },
      { kind: 'result', actor: 'alice', nodeId: 'door', code: 0 },
      { kind: 'result', actor: 'alice', nodeId: 'opened', code: 0 },
      { kind: 'status', actor: 'alice', value: 'ended' },
    ] });
    start(simulator); start(simulator, 'bob', 'bob-sequence');
    assert.deepEqual(simulator.inspect().ports.npcs[0].position, { x: 1, y: 2, z: 3 });
    assert.equal(simulator.inspect().ports.structures[0].blocks[0].active, false);
    assert.equal(simulator.inspect().pending.length, 2);
    simulator.execute({ kind: 'poll-wait', actor: 'alice' });
    simulator.execute({ kind: 'advance', milliseconds: 99 });
    simulator.execute({ kind: 'observe-position', actor: 'alice', structureId: 'test-structure', position: destination });
    simulator.execute({ kind: 'poll-wait', actor: 'alice' });
    assert.equal(simulator.inspect().conversations.alice.nodeId, 'arrival');
    assert.equal(simulator.inspect().waits[0].state.observations, 1);
    assert.deepEqual(simulator.inspect().ports.npcs[1].position, { x: 1, y: 2, z: 3 });
    simulator.execute({ kind: 'advance', milliseconds: 1 }); simulator.execute({ kind: 'poll-wait', actor: 'alice' });
    assert.equal(simulator.inspect().conversations.alice.nodeId, 'door'); simulator.play('alice');
    assert.equal(simulator.inspect().ports.structures[0].blocks[0].active, false);
    assert.deepEqual(simulator.inspect().pending.map(r => r.kind), ['movement', 'movement', 'activation']);
    simulator.execute({ kind: 'poll-wait', actor: 'alice' });
    simulator.execute({ kind: 'observe-block', actor: 'alice', x: 1, y: 2, z: 3, active: true });
    assert.equal(simulator.inspect().conversations.alice.nodeId, 'opened');
    simulator.execute({ kind: 'advance', milliseconds: 100 }); simulator.execute({ kind: 'poll-wait', actor: 'alice' }); simulator.play('alice');
    assert.equal(simulator.report().verdict, 'passed'); assert.equal(simulator.report().nativeQualified, false);
    assert.equal(simulator.inspect().conversations.bob.status, 'waiting');
    assert.equal(simulator.inspect().pending.filter(r => r.actor === 'alice' && r.kind === 'movement').length, 1);
    const observations = simulator.inspect().trace.filter(row => row.kind === 'observation');
    assert.deepEqual(observations[0].deltas.map(d => d.resource), ['npc-affinity-observation', 'npc-position-observation']);
    const replay = new DialogueSimulator({ 'dialogue-a': program() }, simulator.record()); replay.run();
    assert.deepEqual(replay.inspect(), simulator.inspect()); assert.deepEqual(replay.report(), simulator.report());
    const mutated = simulator.record(); mutated.steps = mutated.steps.filter(s => s.kind !== 'observe-position');
    const noArrival = new DialogueSimulator({ 'dialogue-a': program() }, mutated); noArrival.run();
    assert.equal(noArrival.report().verdict, 'failed');
    assert.equal(noArrival.inspect().pending.some(r => r.kind === 'activation'), false);
  });

  it('keeps timeout, cancellation, unobservable position and no-op movement distinct', () => {
    const timeout = new DialogueSimulator({ 'dialogue-a': program() }, simulationFixture()); start(timeout);
    timeout.execute({ kind: 'advance', milliseconds: 500 });
    timeout.execute({ kind: 'observe-position', actor: 'alice', structureId: 'test-structure', position: destination });
    timeout.execute({ kind: 'poll-wait', actor: 'alice' });
    assert.equal(timeout.inspect().waits[0].receipt!.outcome.code, 1);
    assert.equal(timeout.inspect().pending.filter(r => r.kind === 'activation').length, 0);
    const cancelled = new DialogueSimulator({ 'dialogue-a': program() }, simulationFixture()); start(cancelled);
    cancelled.execute({ kind: 'cancel-wait', actor: 'alice' }); cancelled.execute({ kind: 'poll-wait', actor: 'alice' });
    assert.equal(cancelled.inspect().waits[0].receipt!.outcome.code, 3);
    assert.equal(cancelled.inspect().conversations.alice.nodeId, 'cancelled');
    const unknown = new DialogueSimulator({ 'dialogue-a': program() }, simulationFixture()); start(unknown);
    unknown.execute({ kind: 'observe-position', actor: 'alice', structureId: 'test-structure', position: null });
    unknown.execute({ kind: 'poll-wait', actor: 'alice' });
    assert.equal(unknown.inspect().waits[0].receipt!.outcome.code, 2);
    const missingAffinity = simulationFixture(); missingAffinity.ports.npcs[0].structureId = null;
    const noOp = new DialogueSimulator({ 'dialogue-a': program() }, missingAffinity); start(noOp);
    noOp.execute({ kind: 'poll-wait', actor: 'alice' });
    assert.equal(noOp.inspect().pending.length, 0); assert.equal(noOp.inspect().waits[0].receipt!.outcome.code, 2);
    const notAi = simulationFixture(); notAi.ports.npcs[0].ai = false;
    const refusedEntry = new DialogueSimulator({ 'dialogue-a': program() }, notAi); start(refusedEntry);
    assert.equal(refusedEntry.inspect().waits.length, 0); assert.equal(refusedEntry.inspect().pending.length, 0);
    assert.equal(refusedEntry.inspect().conversations.alice.nodeId, 'cancelled');
  });

  it('pins attachment identity and refuses fabricated or unregistered structure observations without partial writes', () => {
    for (const structureId of [null, 'other-structure']) {
      const fixture = simulationFixture(); fixture.ports.structures.push({ worldId: fixture.actors.alice.worldId, id: 'other-structure', blocks: [] });
      const simulator = new DialogueSimulator({ 'dialogue-a': program() }, fixture); start(simulator);
      simulator.execute({ kind: 'observe-position', actor: 'alice', structureId, position: destination });
      simulator.execute({ kind: 'poll-wait', actor: 'alice' });
      assert.equal(simulator.inspect().waits[0].receipt!.outcome.code, 3);
      assert.equal(simulator.inspect().waits[0].receipt!.navigation, 'suppressed');
      assert.equal(simulator.inspect().waits[0].state.observations, 0);
    }
    for (const change of ['remove', 'replace']) {
      const simulator = new DialogueSimulator({ 'dialogue-a': program() }, simulationFixture()); start(simulator);
      const world = (simulator as unknown as { world: SimulationWorld }).world;
      const original = world.ports.structures.splice(0, 1)[0];
      if (change === 'replace') world.ports.structures.push(structuredClone(original));
      simulator.execute({ kind: 'poll-wait', actor: 'alice' });
      assert.equal(simulator.inspect().waits[0].receipt!.outcome.code, 3);
    }
    const simulator = new DialogueSimulator({ 'dialogue-a': program() }, simulationFixture()); start(simulator);
    const before = simulator.inspect();
    assert.throws(() => simulator.execute({ kind: 'observe-position', actor: 'alice', structureId: 'unloaded', position: destination }), /STRUCTURE_UNAVAILABLE/);
    assert.deepEqual(simulator.inspect(), before);
    for (const field of ['x', 'y', 'z']) for (const value of ['', '1', 1.5, NaN, 2147483648, -2147483649])
      assert.throws(() => decodeSimulationStep({ kind: 'observe-position', actor: 'alice', structureId: 'test-structure', position: { ...destination, [field]: value } }));
    assert.throws(() => decodeSimulationStep({ kind: 'observe-position', actor: 'alice', structureId: 'test-structure', position: { ...destination, extra: true } }), /UNKNOWN_PROPERTY/);
    assert.throws(() => decodeSimulationStep({ kind: 'observe-position', actor: 'alice', structureId: '', position: null }), /SIMULATION_STRING/);
  });
});
