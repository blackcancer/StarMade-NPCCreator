/** Closed-envelope adversarial cases: data validation never executes user code or repairs ambiguous identity. */
import assert from 'node:assert/strict';
import { decodeSimulationScenario, decodeSimulationStep, persistenceKey, SIMULATION_LIMITS } from '../src/simulation/ScenarioInput.js';
import { simulationFixture } from './simulation-fixtures.js';

describe('Closed scenario input admission', () => {
  it('rejects wrong scalar/container domains and every budget before constructing a world', () => {
    for (const [property, value, code] of [['name', 3, 'STRING'], ['name', 'x'.repeat(65537), 'STRING'], ['seed', 1.5, 'NUMBER'],
      ['steps', {}, 'ARRAY'], ['steps', [null], 'OBJECT'], ['steps', [[]], 'OBJECT'], ['actors', null, 'OBJECT'],
      ['ports', [], 'OBJECT'], ['steps', Array.from({ length: SIMULATION_LIMITS.steps + 1 }, () => ({ kind: 'advance', milliseconds: 0 })), 'COLLECTION_LIMIT']] as const) {
      assert.throws(() => decodeSimulationScenario({ ...simulationFixture(), [property]: value }), new RegExp('SIMULATION_' + code));
    }
    const fixture = simulationFixture(); fixture.ports.players[0].available = 'true' as never;
    assert.throws(() => decodeSimulationScenario(fixture), /SIMULATION_BOOLEAN/);
    fixture.ports.players[0].available = true;
    fixture.ports.persistent = [{ address: { worldId: 'w', projectId: 'p', moduleId: 'm', owner: { scope: 'world' }, key: 'k' }, value: {} as never }];
    assert.throws(() => decodeSimulationScenario(fixture), /SIMULATION_SCALAR/);
    fixture.ports.persistent = [];
    fixture.actors = Object.fromEntries(Array.from({ length: 65 }, (_, index) => ['actor-' + index, structuredClone(fixture.actors.alice)]));
    assert.throws(() => decodeSimulationScenario(fixture), /SIMULATION_COLLECTION_LIMIT/);
    assert.throws(() => decodeSimulationStep({ kind: 3 }), /UNSUPPORTED_KIND/);
  });
  it('rejects invalid inventory keys, duplicated identities and actor/step aliases rather than guessing ownership', () => {
    for (const key of ['0', '01', '32768', 'abc']) {
      const fixture = simulationFixture(); fixture.ports.players[0].inventory[key] = 1;
      assert.throws(() => decodeSimulationScenario(fixture), /SIMULATION_BLOCK_ID/);
    }
    const conflict = simulationFixture(); conflict.ports.players[0].runtimePlayerId = 999;
    assert.throws(() => decodeSimulationScenario(conflict), /IDENTITY_CONFLICT/);
    conflict.ports.players[0].runtimePlayerId = 11; conflict.ports.npcs[0].definitionId = 'foreign';
    assert.throws(() => decodeSimulationScenario(conflict), /IDENTITY_CONFLICT/);
    conflict.ports.npcs = []; assert.equal(decodeSimulationScenario(conflict).ports.npcs.length, 0);
    const bad = simulationFixture(); bad.steps = [{ kind: 'play', actor: 'absent' }];
    assert.throws(() => decodeSimulationScenario(bad), /UNKNOWN_ACTOR/);
    const duplicate = simulationFixture(); duplicate.ports.players[1].runtimePlayerId = 11;
    assert.throws(() => decodeSimulationScenario(duplicate), /DUPLICATE_IDENTITY/);
    for (const collection of ['structures', 'entities', 'npcs'] as const) {
      const fixture = simulationFixture(); fixture.ports[collection].push(structuredClone(fixture.ports[collection][0]) as never);
      assert.throws(() => decodeSimulationScenario(fixture), /DUPLICATE_IDENTITY/);
    }
    const address = { worldId: 'w', projectId: 'p', moduleId: 'm', owner: { scope: 'world' as const }, key: 'k' };
    const world = persistenceKey(address), player = persistenceKey({ ...address, owner: { scope: 'player', playerId: 'p' } }), npc = persistenceKey({ ...address, owner: { scope: 'npc', npcId: 'p' } });
    assert.notEqual(world, player); assert.notEqual(player, npc);
    const input = simulationFixture(); input.ports.persistent = [
      { address: structuredClone(address), value: null }, { address: structuredClone(address), value: 0 }];
    assert.throws(() => decodeSimulationScenario(input), /DUPLICATE_IDENTITY/);
  });
  it('admits custom source only as a complete bounded declaration and refuses fabricated results or resource permissions', () => {
    const declaration = { name: 'custom', body: ['return 0'], parameters: [], contract: {
      effects: [{ resource: 'credits', scope: 'player', access: 'write' }], capabilities: ['fixture.credits.write'],
      results: [{ code: 0, meaning: 'stubbed', classification: 'success' }], completion: 'return-only', retry: 'never' } };
    const fixture = () => ({ ...simulationFixture(), customStubs: { custom: { declaration: structuredClone(declaration), outcomes: [{ code: 0, changes: [] }] } } });
    assert.equal(decodeSimulationScenario(fixture()).customStubs.custom.outcomes.length, 1);
    const invalid = fixture(); invalid.customStubs.custom.declaration = {} as never;
    assert.throws(() => decodeSimulationScenario(invalid), /INVALID_STUB/);
    invalid.customStubs.custom.declaration = structuredClone(declaration); invalid.customStubs.custom.declaration.name = 'other';
    assert.throws(() => decodeSimulationScenario(invalid), /INVALID_STUB/);
    invalid.customStubs.custom.declaration.name = 'custom'; invalid.customStubs.custom.outcomes = [];
    assert.throws(() => decodeSimulationScenario(invalid), /INVALID_STUB/);
    invalid.customStubs.custom.outcomes = [{ code: 1, changes: [] }]; assert.throws(() => decodeSimulationScenario(invalid), /STUB_RESULT/);
    const effect = fixture(); effect.customStubs.custom.outcomes[0].changes = [{ resource: 'inventory', typeId: 5, delta: 1 }] as never;
    assert.throws(() => decodeSimulationScenario(effect), /STUB_EFFECT/);
  });
});
