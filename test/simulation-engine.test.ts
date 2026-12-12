import assert from 'node:assert/strict';
import { DialogueSimulator } from '../src/simulation/DialogueSimulator.js';
import { decodeSimulationScenario, decodeSimulationStep } from '../src/simulation/ScenarioInput.js';
import { SimulationWorld, simulationAddress, simulationValue, simulationNumber } from '../src/simulation/SimulationWorld.js';
import type { DialogueAction } from '../src/core/DialogueActions.js';
import type { SimulationScenario } from '../src/simulation/SimulationTypes.js';
import { simulationFixture, simulationIr, simulationNode, simulationActionIr } from './simulation-fixtures.js';

function session(action: DialogueAction, scenario: SimulationScenario = simulationFixture()) {
  const simulator = new DialogueSimulator({ 'dialogue-a': simulationActionIr(action) }, scenario, { 'dialogue-a': { action: 'block-action-origin' } });
  simulator.execute({ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'attachment-a' });
  return simulator;
}
function result(simulator: DialogueSimulator): unknown {
  return simulator.inspect().trace.filter(t => t.kind === 'action' || t.kind === 'error').at(-1)!.result;
}

describe('Deterministic simulator core (not native qualification)', () => {
  it('indexes admitted nodes per dialogue, isolates borrowed inputs and retains restart behavior', () => {
    const a = { version: 1, name: 'A', root: 'root', nodes: [simulationNode('root', { text: 'A', choices: [{ label: 'A finish', target: 'finish' }] }), simulationNode('finish', { text: 'A done' })] };
    const b = { version: 1, name: 'B', root: 'root', nodes: [simulationNode('root', { text: 'B', choices: [{ label: 'B finish', target: 'finish' }] }), simulationNode('finish', { text: 'B done' })] };
    const simulator = new DialogueSimulator({ 'dialogue-a': a, 'dialogue-b': b }, simulationFixture());
    a.nodes.length = 0; b.nodes.reverse();
    simulator.execute({ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'a' });
    simulator.execute({ kind: 'enter', actor: 'bob', dialogueRef: 'dialogue-b', invocationId: 'b' });
    simulator.play('alice'); simulator.play('bob');
    assert.deepEqual(simulator.inspect().trace.filter(row => row.kind === 'choice').map(row => row.result),
      [{ choices: [{ label: 'A finish', target: 'finish' }] }, { choices: [{ label: 'B finish', target: 'finish' }] }]);
    for (const actor of ['alice', 'bob']) {
      simulator.execute({ kind: 'choose', actor, index: 0 }); simulator.play(actor);
      assert.equal(simulator.inspect().conversations[actor].status, 'ended');
    }
    const before = simulator.inspect();
    simulator.restart();
    simulator.execute({ kind: 'enter', actor: 'bob', dialogueRef: 'dialogue-a', invocationId: 'a' }); simulator.play('bob');
    assert.deepEqual(simulator.inspect().trace.at(-1)!.result, { choices: [{ label: 'A finish', target: 'finish' }] });
    assert.deepEqual(before.conversations.alice.nodeId, 'finish');
  });
  it('isolates snapshots, records actual commands and retains authored independent expectations across replay/export', () => {
    const ir = simulationActionIr({ kind: 'adjust-credits', amount: -25 });
    const scenario = { ...simulationFixture(), steps: [{ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'attachment-a' },
      { kind: 'play', actor: 'alice' }], expected: [{ kind: 'credits', actor: 'alice', value: 75 }, { kind: 'credits', actor: 'bob', value: 100 }] };
    const simulator = new DialogueSimulator({ 'dialogue-a': ir }, scenario);
    scenario.ports.players[0].credits = 999;
    const first = simulator.run(); assert.equal(first.verdict, 'passed');
    assert.equal(first.nativeQualified, false); assert.equal(first.worldSaveAtomic, false);
    assert.deepEqual(simulator.run(), first);
    const exported = JSON.parse(JSON.stringify(simulator.record()));
    assert.deepEqual(new DialogueSimulator({ 'dialogue-a': ir }, exported).run(), first);
    exported.expected[0].value = 74;
    assert.equal(new DialogueSimulator({ 'dialogue-a': ir }, exported).run().verdict, 'failed');
    first.inspection.ports.players[0].credits = -100;
    assert.equal(simulator.inspect().ports.players[0].credits, 75);
    const stepped = new DialogueSimulator({ 'dialogue-a': ir }, { ...exported, expected: [] });
    stepped.execute(scenario.steps[0]); stepped.step('alice'); stepped.step('alice');
    assert.deepEqual(stepped.inspect().trace, simulator.inspect().trace);
    assert.equal(stepped.record().steps.length, 3); assert.equal(stepped.report().verdict, 'unasserted');
  });
  it('reports source-mapped partial effects instead of rollback or a fabricated refusal', () => {
    const simulator = session({ kind: 'grant-equipment', equipment: 'laser', cost: 25 });
    simulator.execute({ kind: 'inject', actor: 'alice', port: 'notification', mode: 'unavailable', enabled: true });
    simulator.play('alice');
    assert.equal(simulator.inspect().ports.players[0].credits, 100);
    assert.deepEqual(simulator.inspect().ports.players[0].equipment, ['laser']);
    const error = simulator.inspect().trace.at(-1)!;
    assert.equal(error.kind, 'error'); assert.equal(error.blockId, 'block-action-origin'); assert.equal(error.property, 'action');
    assert.deepEqual(error.result, { code: 'SIMULATION_NOTIFICATION_FAILED', property: '' });
    assert.equal(error.deltas[0].resource, 'equipment'); assert.equal(simulator.report().verdict, 'failed');
  });
  it('keeps queued world effects unobserved, requires explicit observations, and preserves native movement -1', () => {
    const movement = session({ kind: 'move-to', x: 4, y: 5, z: 6 }); movement.play('alice');
    assert.equal((result(movement) as { code: number }).code, -1);
    assert.deepEqual(movement.inspect().ports.npcs[0].position, { x: 1, y: 2, z: 3 });
    assert.equal(movement.inspect().pending[0].kind, 'movement');
    const activation = session({ kind: 'activate-block', x: 1, y: 2, z: 3, active: true }); activation.play('alice');
    assert.equal(activation.inspect().ports.structures[0].blocks[0].active, false);
    activation.execute({ kind: 'observe-block', actor: 'alice', x: 1, y: 2, z: 3, active: true });
    activation.execute({ kind: 'replay', actor: 'alice', nodeId: 'action' });
    assert.equal((result(activation) as { code: number }).code, 1); assert.equal(activation.inspect().pending.length, 1);
    const destruction = session({ kind: 'destroy-prefix', uidPrefix: 'ship-target' }); destruction.play('alice');
    assert.equal(destruction.inspect().pending[0].target, 'ship-target-a'); assert.equal(destruction.inspect().ports.entities.length, 2);
    const spawn = session({ kind: 'spawn-crew', cost: 25 }); spawn.play('alice');
    assert.equal(spawn.inspect().ports.players[0].credits, 75); assert.deepEqual(spawn.inspect().ports.players[0].crew, []);
  });
  it('matches native refusal priority, free hiring, fleet membership and inventory refusal', () => {
    const full = simulationFixture(); full.ports.players[0].crew = ['a', 'b', 'c', 'd', 'e']; full.ports.players[0].credits = 0;
    full.ports.npcs[0].factionId = 999;
    for (const action of [{ kind: 'hire' }, { kind: 'spawn-crew', cost: 25 }] as DialogueAction[]) {
      const simulator = session(action, full); simulator.play('alice'); assert.equal((result(simulator) as { code: number }).code, -2);
    }
    const hire = session({ kind: 'hire' }); hire.play('alice');
    assert.equal(hire.inspect().ports.players[0].credits, 100); assert.deepEqual(hire.inspect().ports.players[0].crew, ['npc-instance-a']);
    const fleet = simulationFixture(); fleet.ports.players[0].fleet = ['npc-instance-a'];
    const dismiss = session({ kind: 'dismiss' }, fleet); dismiss.play('alice');
    assert.equal((result(dismiss) as { code: number }).code, 0); assert.deepEqual(dismiss.inspect().ports.players[0].fleet, ['npc-instance-a']);
    const inventory = simulationFixture(); inventory.ports.players[0].inventoryFull = true;
    const refused = session({ kind: 'grant-blocks', typeId: 5, count: 3 }, inventory); refused.play('alice');
    assert.equal((result(refused) as { code: number }).code, -1); assert.deepEqual(refused.inspect().ports.players[0].inventory, {});
  });
  it('never deduplicates ordinary SQL increments and respects project/module/player scopes and controlled expiry', () => {
    const scenario = simulationFixture();
    const ir = simulationActionIr({ kind: 'memory-increment', key: 'counter', amount: 2 });
    const simulator = new DialogueSimulator({ 'dialogue-a': ir }, scenario);
    simulator.execute({ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'a' }); simulator.play('alice');
    simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'action' });
    simulator.execute({ kind: 'enter', actor: 'bob', dialogueRef: 'dialogue-a', invocationId: 'b' }); simulator.play('bob');
    const a = simulationAddress(ir, scenario.actors.alice, 'memory', 'counter');
    const b = simulationAddress(ir, scenario.actors.bob, 'memory', 'counter');
    assert.deepEqual(simulator.inspect().ports.persistent.map(e => e.value), ['4', '2']);
    assert.notDeepEqual(a, b);
    const world = new SimulationWorld(scenario.ports, scenario.clock);
    const context = { actorName: 'alice', actor: scenario.actors.alice, ir, variables: {} };
    world.mutation({ kind: 'cooldown-set', actionId: 'daily', durationMs: 1000 }, context);
    assert.equal(world.read({ kind: 'cooldown-active', actionId: 'daily' }, context), true);
    world.advance(1000); assert.equal(world.read({ kind: 'cooldown-active', actionId: 'daily' }, context), false);
    assert.equal(world.read({ kind: 'cooldown-remaining', actionId: 'daily' }, context), 0);
    assert.equal(world.monotonicMs, 1000);
    const otherModule = { ...ir, persistence: { ...ir.persistence!, scope: { projectId: 'simulation', moduleId: 'other' } } };
    assert.notDeepEqual(simulationAddress(ir, context.actor, 'memory', 'x'), simulationAddress(otherModule, context.actor, 'memory', 'x'));
    assert.deepEqual(simulationAddress(ir, context.actor, 'stock', 'shop', 5), simulationAddress(otherModule, scenario.actors.bob, 'stock', 'shop', 5));
  });
  it('replays journaled purchases without paying/granting twice and leaves ambiguous effects locked', () => {
    const action: DialogueAction = { kind: 'stock-purchase', shopId: 'shop', typeId: 5, count: 2, price: 25, cooldownId: '', cooldownMs: 0 };
    const scenario = simulationFixture(), ir = simulationActionIr(action);
    scenario.ports.persistent.push({ address: simulationAddress(ir, scenario.actors.alice, 'stock', 'shop', 5), value: 4 });
    const simulator = session(action, scenario); simulator.play('alice');
    simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'action' });
    assert.equal(simulator.inspect().ports.players[0].credits, 75); assert.equal(simulator.inspect().ports.players[0].inventory['5'], 2);
    assert.equal((result(simulator) as { code: number }).code, 0);
    const broken = session(action, scenario);
    broken.execute({ kind: 'inject', actor: 'alice', port: 'notification', mode: 'unavailable', enabled: true }); broken.play('alice');
    assert.equal(broken.inspect().ports.players[0].credits, 100); assert.equal(broken.inspect().ports.players[0].inventory['5'], 2);
    broken.execute({ kind: 'inject', actor: 'alice', port: 'notification', mode: 'unavailable', enabled: false });
    broken.execute({ kind: 'replay', actor: 'alice', nodeId: 'action' });
    assert.deepEqual(result(broken), { code: 'SIMULATION_RECONCILIATION_REQUIRED', property: 'stock-purchase:["attachment-a","action"]' });
    assert.equal(broken.inspect().ports.players[0].inventory['5'], 2);
  });
  it('requires an explicit paid-activation confirmation instead of charging a pending callback again', () => {
    const simulator = session({ kind: 'paid-block-activation', price: 25, x: 1, y: 2, z: 3, active: true });
    simulator.play('alice'); assert.equal((result(simulator) as { code: number }).code, 2);
    simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'action' });
    assert.equal(simulator.inspect().ports.players[0].credits, 75); assert.equal(simulator.inspect().pending.length, 1);
    simulator.execute({ kind: 'observe-block', actor: 'alice', x: 1, y: 2, z: 3, active: true });
    simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'action' });
    assert.equal((result(simulator) as { code: number }).code, 0);
    simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'action' });
    assert.equal(simulator.inspect().ports.players[0].credits, 75);
    const already = simulationFixture(); already.ports.structures[0].blocks[0].active = true;
    const satisfied = session({ kind: 'paid-block-activation', price: 25, x: 1, y: 2, z: 3, active: true }, already);
    satisfied.play('alice'); assert.equal((result(satisfied) as { code: number }).code, 1);
    satisfied.execute({ kind: 'observe-block', actor: 'alice', x: 1, y: 2, z: 3, active: false });
    satisfied.execute({ kind: 'replay', actor: 'alice', nodeId: 'action' });
    assert.equal((result(satisfied) as { code: number }).code, 0); assert.equal(satisfied.inspect().ports.players[0].credits, 100);
  });
  it('preserves qualified SQL text coercion and NULL defaults without converting unavailable reads into defaults', () => {
    const fixture = simulationFixture(), world = new SimulationWorld(fixture.ports, fixture.clock);
    const context = { actorName: 'alice', actor: fixture.actors.alice, ir: simulationActionIr({ kind: 'hire' }), variables: {} };
    const address = world.address(context, 'table', 'TEST', 'VALUE');
    for (const [value, expected] of [[42, '42'], [false, 'false'], [null, 'fallback']] as const) {
      world.write(context, address, value);
      assert.equal(world.read({ kind: 'table-text', table: 'TEST', column: 'VALUE', defaultValue: 'fallback' }, context), expected);
    }
    world.inject('alice', 'persistence', 'unavailable', true);
    assert.throws(() => world.read({ kind: 'table-text', table: 'TEST', column: 'VALUE', defaultValue: 'fallback' }, context), /PERSISTENCE_UNAVAILABLE/);
  });
  it('routes condition short-circuiting without converting unavailable reads into false', () => {
    const scenario = simulationFixture(); scenario.ports.players[0].available = false;
    const condition = { kind: 'all' as const, operands: [{ kind: 'constant' as const, value: false }, { kind: 'inventory' as const, typeId: 5, count: 1 }] };
    const ir = simulationIr([simulationNode('check', { condition, reactions: [{ code: 0, target: 'done' }, { code: -1, target: 'done' }] }), simulationNode('done')]);
    const simulator = new DialogueSimulator({ 'dialogue-a': ir }, scenario);
    simulator.execute({ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'a' }); simulator.play('alice');
    assert.deepEqual(simulator.inspect().trace[1].result, { value: false, code: -1 });
    const unavailable = session({ kind: 'grant-blocks', typeId: 5, count: 1 }, scenario); unavailable.play('alice');
    assert.equal(unavailable.inspect().conversations.alice.status, 'error');
  });
  it('cannot execute arbitrary source or reuse a stub after its declaration changes', () => {
    const effect = { name: 'custom_observation', body: ['error("never execute this source")'], parameters: [], contract: {
      effects: [{ resource: 'credits' as const, scope: 'player' as const, access: 'write' as const }], capabilities: ['fixture.credits.write'],
      results: [{ code: 0, meaning: 'stubbed', classification: 'success' as const }], completion: 'return-only' as const, retry: 'never' as const } };
    const ir = simulationIr([simulationNode('custom', { customEffect: effect, reactions: [{ code: 0, target: 'done' }] }), simulationNode('done')]);
    const unsupported = new DialogueSimulator({ 'dialogue-a': ir }, simulationFixture());
    unsupported.execute({ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'a' }); unsupported.play('alice');
    assert.equal(unsupported.inspect().conversations.alice.status, 'unsupported');
    const fixture = { ...simulationFixture(), customStubs: { custom_observation: { declaration: effect, outcomes: [{ code: 0, changes: [{ resource: 'credits', delta: 10 }] }] } } };
    const stubbed = new DialogueSimulator({ 'dialogue-a': ir }, fixture); stubbed.execute({ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'a' }); stubbed.play('alice');
    assert.equal(stubbed.inspect().ports.players[0].credits, 110); assert.equal(stubbed.report().stubbed, true);
    const edited = { ...ir, nodes: [{ ...ir.nodes[0], customEffect: { ...effect, body: ['return 0'] } }, ir.nodes[1]] };
    const changed = new DialogueSimulator({ 'dialogue-a': edited }, fixture); changed.execute({ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'a' }); changed.play('alice');
    assert.equal(changed.inspect().conversations.alice.status, 'unsupported');
  });
  it('rejects unsafe, ambiguous and out-of-budget data before any effect', () => {
    const bad: unknown[] = [null, {}, { ...simulationFixture(), seed: -1 }, { ...simulationFixture(), version: 2 },
      { ...simulationFixture(), actors: [] }, { ...simulationFixture(), expected: [{ kind: 'credits', actor: 'absent', value: 100 }] },
      { ...simulationFixture(), extra: true }, { ...simulationFixture(), steps: [{ kind: 'eval', source: 'os.execute()' }] }];
    for (const value of bad) assert.throws(() => decodeSimulationScenario(value));
    const repeated = simulationFixture(); repeated.ports.players.push(structuredClone(repeated.ports.players[0]));
    assert.throws(() => decodeSimulationScenario(repeated), /SIMULATION_DUPLICATE_IDENTITY/);
    const accessor = { ...simulationFixture(), get seed() { throw new Error('must not call getters'); } };
    assert.throws(() => decodeSimulationScenario(accessor), /PROJECT_UNSAFE_PROPERTY/);
    // Positive control: the adversarial getter is active, but was not evaluated during admission.
    assert.throws(() => accessor.seed, /must not call getters/);
    assert.throws(() => decodeSimulationStep({ kind: 'advance', milliseconds: Number.MAX_SAFE_INTEGER + 1 }), /SIMULATION_NUMBER/);
    const context = { actorName: 'alice', actor: simulationFixture().actors.alice, ir: simulationActionIr({ kind: 'hire' }), variables: {} };
    assert.throws(() => simulationValue({ kind: 'variable', scope: 'conversation', name: 'unset' }, context), /UNREAD_VARIABLE/);
    assert.throws(() => simulationNumber(false), /NUMBER_RANGE/);
    const simulator = session({ kind: 'hire' });
    assert.throws(() => simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'action' }), /UNOBSERVED_CALLBACK/);
    assert.throws(() => simulator.execute({ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'attachment-a' }), /DUPLICATE_INVOCATION/);
  });
});
