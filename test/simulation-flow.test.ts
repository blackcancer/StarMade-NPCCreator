/** Interpreter lifecycle, entry reads, display formatting and adversarial callback contracts. */
import assert from 'node:assert/strict';
import { DialogueSimulator } from '../src/simulation/DialogueSimulator.js';
import { SimulationWorld, simulationAddress } from '../src/simulation/SimulationWorld.js';
import { SIMULATION_LIMITS } from '../src/simulation/ScenarioInput.js';
import { simulationFixture, simulationIr, simulationNode, simulationActionIr } from './simulation-fixtures.js';

describe('Scenario interpreter observations and command lifecycle', () => {
  const entry = { kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'first' };
  it('uses fresh conversation destinations and explicit module bindings without reusing stale SQL reads', () => {
    const read = { table: 'TEST', column: 'VALUE', variable: 'live', defaultValue: 3 }, graph = simulationIr([
      simulationNode('read', { runtimeRead: read, reactions: [{ code: 0, target: 'grant' }] }),
      simulationNode('grant', { action: { kind: 'grant-blocks', typeId: 5, count: 1 }, bindings: [{ property: 'count', variable: 'live' }],
        reactions: [{ code: 0, target: 'done' }, { code: -1, target: 'done' }] }), simulationNode('done')]);
    const fixture = simulationFixture(); fixture.expected = [{ kind: 'inventory', actor: 'alice', typeId: 5, value: 3 }];
    const simulator = new DialogueSimulator({ 'dialogue-a': graph }, fixture); assert.equal(simulator.assertions()[0].actual, 0);
    simulator.execute(entry); simulator.step('alice');
    assert.equal(simulator.inspect().conversations.alice.variables.live, 3); simulator.step('alice');
    assert.equal(simulator.inspect().ports.players[0].inventory['5'], 3);
    assert.equal(simulator.report().verdict, 'passed'); assert.equal(simulator.assertions()[0].actual, 3);
    simulator.execute({ kind: 'inject', actor: 'alice', port: 'persistence', mode: 'unavailable', enabled: true });
    simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'read' });
    assert.deepEqual(simulator.inspect().conversations.alice.variables, {}); assert.equal(simulator.inspect().conversations.alice.status, 'error');
    const moduleGraph = simulationActionIr({ kind: 'grant-blocks', typeId: 5, count: 1 });
    moduleGraph.variables = [{ name: 'initial', scope: 'module', value: 4 }]; moduleGraph.nodes[0].bindings = [{ property: 'count', variable: 'initial' }];
    const bound = new DialogueSimulator({ 'dialogue-a': moduleGraph }, simulationFixture()); bound.execute(entry); bound.play('alice');
    assert.equal(bound.inspect().ports.players[0].inventory['5'], 4);
  });
  it('formats entry-time displays deterministically, preserves literal percent text and stops at a real Continue choice', () => {
    for (const [transform, read, expected] of [
      ['identity', { kind: 'player-value', property: 'credits' }, 'Value 100 / 100, 100%'],
      ['floor', { kind: 'player-value', property: 'health' }, 'Value 10 / 10, 100%'],
      ['ceil-seconds', { kind: 'cooldown-remaining', actionId: 'c' }, 'Value 2 / 2, 100%'],
    ] as const) {
      const text = 'Value %s / %s, 100%%', graph = simulationIr([
        simulationNode('read', { text: 'Reading value...', display: { read, transform, target: 'message', text, duration: 0 }, reactions: [{ code: 0, target: 'message' }] }),
        simulationNode('message', { text, choices: [{ label: 'Continue', target: 'done' }] }), simulationNode('done')]);
      const fixture = simulationFixture(); fixture.ports.players[0].health = 10.8;
      fixture.ports.persistent.push({ address: simulationAddress(graph, fixture.actors.alice, 'cooldown', 'c'), value: fixture.clock + 1501 });
      const simulator = new DialogueSimulator({ 'dialogue-a': graph }, fixture); simulator.execute(entry); simulator.play('alice');
      assert.equal(simulator.inspect().conversations.alice.displayText, expected); assert.equal(simulator.inspect().conversations.alice.status, 'choice');
      simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'read' }); assert.equal(simulator.inspect().conversations.alice.displayText, expected);
      simulator.play('alice'); simulator.execute({ kind: 'choose', actor: 'alice', index: 0 }); simulator.play('alice');
      assert.equal(simulator.inspect().conversations.alice.displayText, null); assert.equal(simulator.inspect().conversations.alice.status, 'ended');
      graph.nodes[0].display.text = 'Hello {name}, %s'; graph.nodes[1].text = graph.nodes[0].display.text;
      const unsupported = new DialogueSimulator({ 'dialogue-a': graph }, fixture); unsupported.execute(entry); unsupported.play('alice');
      assert.equal(unsupported.inspect().conversations.alice.status, 'unsupported'); assert.equal(unsupported.report().verdict, 'failed');
    }
  });
  it('refuses unknown dialogues/actors, non-ready commands, unobserved and non-hook callbacks without recording a successful command', () => {
    const graph = simulationIr([simulationNode('root')]), simulator = new DialogueSimulator({ 'dialogue-a': graph }, simulationFixture());
    assert.throws(() => new DialogueSimulator({ 'dialogue-a': {} }, simulationFixture()), /INVALID_IR/);
    assert.throws(() => new DialogueSimulator({}, simulationFixture()), /UNKNOWN_DIALOGUE/);
    assert.throws(() => simulator.execute({ ...entry, actor: 'unknown' }), /UNKNOWN_ACTOR/);
    assert.throws(() => simulator.execute({ ...entry, dialogueRef: 'missing' }), /UNKNOWN_DIALOGUE/);
    assert.throws(() => simulator.play('alice'), /CONVERSATION_REQUIRED/);
    simulator.execute(entry); assert.throws(() => simulator.execute({ kind: 'choose', actor: 'alice', index: 0 }), /INVALID_CHOICE/);
    simulator.play('alice'); assert.throws(() => simulator.step('alice'), /NOT_READY/);
    assert.throws(() => simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'root' }), /NOT_A_CALLBACK/);
    assert.equal(simulator.record().steps.length, 2);
    const fixture = simulationFixture(); fixture.expected = [
      { kind: 'status', actor: 'alice', value: 'ended' }, { kind: 'result', actor: 'alice', nodeId: 'root', code: 0 },
      { kind: 'credits', actor: 'bob', value: 100 }];
    fixture.ports.players = [];
    const missing = new DialogueSimulator({ 'dialogue-a': graph }, fixture);
    assert.deepEqual(missing.assertions().map(row => row.actual), [{ unavailable: true }, { unavailable: true }, { unavailable: true }]);
  });
  it('reports missing/NULL persistent assertions exactly and records injected faults before a conversation exists', () => {
    const fixture = simulationFixture(), graph = simulationIr([simulationNode('root')]), address = simulationAddress(graph, fixture.actors.alice, 'memory', 'value');
    fixture.expected = [{ kind: 'persistent', address: structuredClone(address), found: false, value: null }];
    const missing = new DialogueSimulator({ 'dialogue-a': graph }, fixture);
    assert.equal(missing.report().verdict, 'passed'); missing.execute({ kind: 'inject', actor: 'alice', port: 'save', mode: 'refuse', enabled: true });
    assert.equal(missing.inspect().trace[0].dialogueRef, null);
    fixture.ports.persistent = [{ address, value: null }]; fixture.expected[0].found = true;
    assert.equal(new DialogueSimulator({ 'dialogue-a': graph }, fixture).report().verdict, 'passed');
    const origins = new DialogueSimulator({ 'dialogue-a': graph }, fixture, { 'dialogue-a': { other: 'not-this-block' } });
    origins.execute(entry); assert.equal(origins.inspect().trace[0].blockId, null);
  });
  it('bounds recorded commands and automatic transition loops without native callbacks or invented timers', () => {
    const plain = new DialogueSimulator({ 'dialogue-a': simulationIr([simulationNode('root')]) }, simulationFixture());
    for (let index = 0; index < SIMULATION_LIMITS.steps; index++) plain.execute({ kind: 'advance', milliseconds: 0 });
    assert.throws(() => plain.execute({ kind: 'advance', milliseconds: 0 }), /STEP_LIMIT/);
    const loop = simulationIr([simulationNode('menu', { choices: [{ label: 'Again', target: 'action-0' }] }),
      ...Array.from({ length: 6 }, (_, index) => simulationNode('action-' + index, { action: { kind: 'adjust-credits', amount: 0 },
        reactions: [{ code: 0, target: index === 5 ? 'menu' : 'action-' + (index + 1) }, { code: -1, target: 'done' }] })), simulationNode('done')]);
    const bounded = new DialogueSimulator({ 'dialogue-a': loop }, simulationFixture()); bounded.execute(entry); bounded.play('alice');
    for (let cycle = 0; cycle < Math.ceil(SIMULATION_LIMITS.transitions / 7); cycle++) {
      bounded.execute({ kind: 'choose', actor: 'alice', index: 0 }); bounded.play('alice');
    }
    assert.equal(bounded.inspect().conversations.alice.status, 'error'); assert.equal(bounded.inspect().trace.at(-1).result.code, 'SIMULATION_TRANSITION_LIMIT');
    assert.equal(bounded.inspect().ports.players[0].credits, 100);
  });
  it('fails closed if an effect adapter violates its declared return or throws a non-domain host error', () => {
    const real = SimulationWorld.prototype.action;
    try {
      SimulationWorld.prototype.action = () => 777;
      const invalid = new DialogueSimulator({ 'dialogue-a': simulationActionIr({ kind: 'hire' }) }, simulationFixture()); invalid.execute(entry); invalid.play('alice');
      assert.equal(invalid.inspect().trace.at(-1).result.code, 'SIMULATION_UNROUTED_RESULT');
      SimulationWorld.prototype.action = () => { throw new Error('Injected adapter defect'); };
      const broken = new DialogueSimulator({ 'dialogue-a': simulationActionIr({ kind: 'hire' }) }, simulationFixture()); broken.execute(entry); broken.play('alice');
      assert.equal(broken.inspect().trace.at(-1).result.code, 'SIMULATION_EFFECT_ERROR'); assert.equal(broken.report().verdict, 'failed');
    } finally { SimulationWorld.prototype.action = real; }
  });
  it('protects internal actor admission, both condition results and unavailable inventory/status assertions independently', () => {
    const graph = simulationIr([simulationNode('condition', { condition: { kind: 'constant', value: true },
      reactions: [{ code: 0, target: 'done' }, { code: -1, target: 'done' }] }), simulationNode('done')]);
    const fixture = simulationFixture(); fixture.expected = [{ kind: 'status', actor: 'alice', value: 'ended' }];
    const simulator = new DialogueSimulator({ 'dialogue-a': graph }, fixture);
    // The interpreter's internal callback boundaries remain defensive even if a host bypasses the outer dispatcher.
    assert.throws(() => Reflect.get(simulator, 'context').call(simulator, 'unknown'), /UNKNOWN_ACTOR/);
    assert.throws(() => Reflect.get(simulator, 'enter').call(simulator, { ...entry, actor: 'unknown' }), /UNKNOWN_ACTOR/);
    simulator.execute(entry); simulator.play('alice'); assert.equal(simulator.report().verdict, 'passed');
    assert.deepEqual(simulator.inspect().trace[1].result, { value: true, code: 0 });
    for (const available of [true, false]) {
      const missing = simulationFixture(); missing.ports.players[0].available = available; missing.ports.players[0].inventoryAvailable = false;
      missing.expected = [{ kind: 'inventory', actor: 'alice', typeId: 5, value: 0 }];
      assert.equal(new DialogueSimulator({ 'dialogue-a': graph }, missing).report().verdict, 'failed');
    }
  });
  it('applies only declared custom inventory/credit stubs and exposes refused partial stub effects as errors', () => {
    const declaration = { name: 'custom', body: ['error("source must never execute")'], parameters: [], contract: {
      effects: [{ resource: 'inventory', scope: 'player', access: 'write' }, { resource: 'credits', scope: 'player', access: 'write' }],
      capabilities: ['fixture.inventory.write', 'fixture.credits.write'], results: [{ code: 0, meaning: 'stubbed', classification: 'success' }], completion: 'return-only', retry: 'never' } };
    const graph = simulationIr([simulationNode('custom', { customEffect: declaration as never, reactions: [{ code: 0, target: 'done' }] }), simulationNode('done')]);
    for (const [full, debit, expectedInventory] of [[false, -101, 1], [true, 1, 0], [false, 1, 1]] as const) {
      const fixture = simulationFixture(); fixture.ports.players[0].inventoryFull = full;
      fixture.customStubs = { custom: { declaration: structuredClone(declaration), outcomes: [{ code: 0,
        changes: [{ resource: 'inventory', typeId: 5, delta: 1 }, { resource: 'credits', delta: debit }] }] } };
      const simulator = new DialogueSimulator({ 'dialogue-a': graph }, fixture); simulator.execute(entry); simulator.play('alice');
      assert.equal(simulator.inspect().ports.players[0].inventory['5'] ?? 0, expectedInventory);
      if (full || debit < 0) {
        assert.equal(simulator.inspect().conversations.alice.status, 'error');
        assert.equal(simulator.inspect().trace.at(-1).result.code, 'SIMULATION_STUB_EFFECT_REFUSED');
      } else { assert.equal(simulator.report().stubbed, true); assert.equal(simulator.inspect().ports.players[0].credits, 101); }
    }
  });
});
