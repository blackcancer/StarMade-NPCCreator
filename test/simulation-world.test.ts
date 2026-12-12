/** Independent fake-port domain/effect assertions, including refusal and partial effects; not native qualification. */
import assert from 'node:assert/strict';
import { SimulationWorld, simulationAddress, simulationNumber, simulationValue } from '../src/simulation/SimulationWorld.js';
import { simulationSqlCell } from '../src/simulation/SimulationSql.js';
import { DialogueSimulator } from '../src/simulation/DialogueSimulator.js';
import { simulationFixture, simulationIr, simulationNode, simulationActionIr } from './simulation-fixtures.js';

describe('Explicit world adapters and numeric SQL destinations', () => {
  function setup() {
    const fixture = simulationFixture(), ir = simulationIr([simulationNode('root')]);
    const context = { actorName: 'alice', actor: fixture.actors.alice, ir, variables: { ready: 3 } };
    const world = new SimulationWorld(fixture.ports, fixture.clock);
    return { fixture, ir, context, world, player: world.ports.players[0], npc: world.ports.npcs[0] };
  }
  it('checks the complete resulting cargo volume before writing and still permits withdrawals', () => {
    const { world, player, context } = setup();
    player.storage = { capacity: 0.3, volumes: { 5: 0.1 } };
    player.inventory = { 5: 2 };
    assert.throws(() => world.changeInventory(context, 6, 1), /VOLUME_UNKNOWN/);
    player.storage.volumes[6] = 0.1;
    assert.equal(world.changeInventory(context, 6, 1), true);
    assert.equal(world.changeInventory(context, 6, 1), false);
    assert.deepEqual(player.inventory, { 5: 2, 6: 1 });
    assert.equal(world.changeInventory(context, 5, -1), true);
  });
  it('guards the actual SQL result domain, NULL constraints and unsupported schemas before any row write', () => {
    const ir = setup().ir;
    const cell = (type: string, value: unknown) => {
      ir.persistence.tables[0].columns = '"PLAYER" VARCHAR(255) PRIMARY KEY, "VALUE" ' + type;
      return simulationSqlCell(ir, 'TEST', 'VALUE', value as never);
    };
    assert.equal(cell('INTEGER', 2147483647), 2147483647); assert.equal(cell('INTEGER', -2147483648), -2147483648);
    for (const value of [2147483648, -2147483649]) assert.throws(() => cell('INTEGER', value), /SQL_RANGE/);
    assert.equal(cell('SMALLINT', 32767), 32767); assert.throws(() => cell('SMALLINT', -32769), /SQL_RANGE/);
    assert.equal(cell('BIGINT', Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);
    assert.equal(cell('DOUBLE', ' 2.5e1 '), 25); assert.equal(cell('DOUBLE', null), null);
    assert.equal(cell('DOUBLE NOT NULL', 0), 0); assert.throws(() => cell('DOUBLE NOT NULL', null), /SQL_NOT_NULL/);
    assert.throws(() => cell('INTEGER', 1.5), /UNSUPPORTED_SQL_ROUNDING/);
    for (const value of ['0b10', 'NaN', '', '\t2', '2\n', '2\u00a0', true, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => cell('DOUBLE', value), /SQL_NUMBER/);
    for (const type of ['DOUBLE CHECK("VALUE">0)', 'DECIMAL(10,2)', 'VARCHAR(5)', 'DOUBLE DEFAULT 2', 'DOUBLE, "OTHER" INTEGER'])
      assert.throws(() => cell(type, 1), /UNSUPPORTED_SQL_SCHEMA/);
    ir.persistence.tables[0].columns = '"PLAYER" VARCHAR(5) PRIMARY KEY, "VALUE" DOUBLE';
    assert.throws(() => simulationSqlCell(ir, 'TEST', 'VALUE', 1), /UNSUPPORTED_SQL_SCHEMA/);
    assert.throws(() => simulationSqlCell(ir, 'missing', 'VALUE', 1), /UNSUPPORTED_SQL_SCHEMA/);
    ir.persistence.tables[0].columns = '"PLAYER" VARCHAR(255) PRIMARY KEY, "VALUE" DOUBLE';
    assert.throws(() => simulationSqlCell(ir, 'TEST', 'OTHER', 1), /UNSUPPORTED_SQL_SCHEMA/);
    assert.throws(() => simulationSqlCell({ ...ir, persistence: undefined }, 'TEST', 'VALUE', 1), /UNSUPPORTED_SQL_SCHEMA/);
    const action = { kind: 'table-increment' as const, table: 'TEST', column: 'VALUE', amount: 1 }, graph = simulationActionIr(action), fixture = simulationFixture();
    graph.persistence.tables[0].columns = '"PLAYER" VARCHAR(255) PRIMARY KEY, "VALUE" INTEGER';
    fixture.ports.persistent.push({ address: simulationAddress(graph, fixture.actors.alice, 'table', 'TEST', 'VALUE'), value: 2147483647 });
    fixture.steps = [{ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'overflow' }, { kind: 'play', actor: 'alice' }];
    fixture.expected = [{ kind: 'result', actor: 'alice', nodeId: 'action', code: 0 }];
    const report = new DialogueSimulator({ 'dialogue-a': graph }, fixture).run();
    assert.equal(report.verdict, 'failed'); assert.equal(report.inspection.ports.persistent[0].value, 2147483647);
    assert.equal(report.inspection.trace[1].kind, 'error'); assert.deepEqual(report.inspection.trace[1].deltas, []);
  });
  it('observes block state without acknowledging a request and refuses unavailable or nonactivatable targets', () => {
    const { world, context, npc } = setup();
    const read = { kind: 'block-active', x: 1, y: 2, z: 3 } as const;
    const block = world.ports.structures[0].blocks[0];
    assert.equal(world.read(read, context), false);
    assert.equal(world.action({ kind: 'activate-block', x: 1, y: 2, z: 3, active: true }, context), 0);
    assert.equal(world.read(read, context), false); assert.equal(world.pending.length, 1);
    block.active = true; assert.equal(world.read(read, context), true); assert.equal(world.pending.length, 1);
    world.inject('alice', 'activation', 'unavailable', true);
    assert.throws(() => world.read(read, context), /BLOCK_UNAVAILABLE/);
    world.inject('alice', 'activation', 'unavailable', false);
    block.activatable = false; assert.throws(() => world.read(read, context), /BLOCK_UNAVAILABLE/);
    block.activatable = true;
    assert.throws(() => world.read({ ...read, x: 99 }, context), /BLOCK_UNAVAILABLE/);
    npc.structureId = null; assert.throws(() => world.read(read, context), /BLOCK_UNAVAILABLE/);
    npc.structureId = 'test-structure'; npc.ai = false; assert.throws(() => world.read(read, context), /BLOCK_UNAVAILABLE/);
    assert.equal(world.ports.players[0].credits, 100); assert.equal(world.ports.persistent.length, 0);
  });
  it('retains delivered equipment but never charges or routes success after an injected post-write failure', () => {
    for (const action of [{ kind: 'grant-equipment' as const, equipment: 'laser' as const, cost: 25 },
      { kind: 'grant-meta-item' as const, metaType: 'HELMET' as const, subType: -1, cost: 25 }]) {
      const fixture = simulationFixture(); fixture.steps = [
        { kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'partial' },
        { kind: 'inject', actor: 'alice', port: 'inventory', mode: 'throw-after-write', enabled: true }, { kind: 'play', actor: 'alice' }];
      fixture.expected = [{ kind: 'result', actor: 'alice', nodeId: 'action', code: 0 }];
      const report = new DialogueSimulator({ 'dialogue-a': simulationActionIr(action) }, fixture).run();
      assert.equal(report.verdict, 'failed'); assert.equal(report.inspection.ports.players[0].credits, 100);
      assert.equal(report.inspection.ports.players[0].equipment.length, 1); assert.deepEqual(report.inspection.ports.players[1].equipment, []);
      assert.equal(report.inspection.trace.at(-1).kind, 'error'); assert.equal(report.inspection.trace.at(-1).deltas[0].resource, 'equipment');
    }
  });
  it('keeps module literals separate from conversation reads and rejects numeric/type/clock errors atomically', () => {
    const { context, ir, world } = setup(); ir.variables = [{ name: 'initial', scope: 'module', value: false }];
    assert.equal(simulationValue({ kind: 'variable', scope: 'module', name: 'initial' }, context), false);
    assert.equal(simulationValue({ kind: 'variable', scope: 'conversation', name: 'ready' }, context), 3);
    assert.throws(() => simulationValue({ kind: 'variable', scope: 'module', name: 'missing' }, context), /UNREAD_VARIABLE/);
    assert.throws(() => simulationValue({ kind: 'variable', scope: 'module', name: 'initial' }, { ...context, ir: { ...ir, variables: undefined } }), /UNREAD_VARIABLE/);
    for (const value of [null, false, '3', Infinity, NaN, -1, 1.5]) assert.throws(() => simulationNumber(value, 0, 2, true), /NUMBER_RANGE/);
    assert.equal(simulationNumber(1, 0, 2, true), 1);
    const before = [world.epochMs, world.monotonicMs]; assert.throws(() => world.advance(Number.MAX_SAFE_INTEGER), /NUMBER_RANGE/);
    assert.deepEqual([world.epochMs, world.monotonicMs], before);
    assert.throws(() => simulationAddress({ ...ir, persistence: undefined }, context.actor, 'memory'), /PERSISTENCE_REQUIRED/);
  });
  it('checks catalog, availability, overflow and refused writes without erasing partial effects', () => {
    const { world, context, player, npc } = setup();
    assert.throws(() => world.changeInventory(context, 999, 1), /CATALOG_BLOCK/);
    assert.equal(world.changeInventory(context, 5, -1), false); assert.equal(world.quantity(context, 5), 0);
    player.inventory['5'] = 2147483647; assert.throws(() => world.changeInventory(context, 5, 1), /NUMBER_RANGE/);
    player.inventory['5'] = 0; world.inject('alice', 'inventory', 'throw-after-write', true);
    assert.throws(() => world.changeInventory(context, 5, 1), /INVENTORY_UNCONFIRMED/); assert.equal(player.inventory['5'], 1);
    world.inject('alice', 'inventory', 'throw-after-write', false); player.inventoryAvailable = false;
    assert.throws(() => world.inventory(context), /INVENTORY_UNAVAILABLE/); assert.equal(world.action({ kind: 'withdraw-blocks', typeId: 5, count: 1 }, context), -1);
    player.inventoryAvailable = true; world.inject('alice', 'inventory', 'unavailable', true);
    assert.equal(world.action({ kind: 'withdraw-blocks', typeId: 5, count: 1 }, context), -1);
    world.inject('alice', 'inventory', 'unavailable', false);
    assert.equal(world.action({ kind: 'withdraw-blocks', typeId: 5, count: 1 }, context), 0);
    assert.equal(player.inventory['5'], 0);
    assert.equal(world.action({ kind: 'withdraw-blocks', typeId: 5, count: 1 }, context), -1);
    assert.equal(world.action({ kind: 'adjust-credits', amount: -101 }, context), -1); assert.equal(player.credits, 100);
    world.inject('alice', 'credits', 'unavailable', true); assert.throws(() => world.credits(context, 1), /CREDITS_UNAVAILABLE/);
    world.inject('alice', 'credits', 'throw-after-write', true); assert.throws(() => world.credits(context, 1), /CREDIT_UNCONFIRMED/); assert.equal(player.credits, 101);
    world.inject('alice', 'credits', 'throw-after-write', false);
    player.credits = Number.MAX_SAFE_INTEGER; assert.throws(() => world.credits(context, 1), /NUMBER_RANGE/);
    player.available = false; assert.equal(world.action({ kind: 'adjust-credits', amount: 1 }, context), -1);
    assert.equal(world.action({ kind: 'withdraw-blocks', typeId: 5, count: 1 }, context), -1);
    assert.throws(() => world.player(context), /PLAYER_UNAVAILABLE/); player.available = true;
    world.inject('alice', 'player', 'refuse', true); assert.equal(world.action({ kind: 'adjust-credits', amount: 1 }, context), -1);
    assert.equal(world.action({ kind: 'withdraw-blocks', typeId: 5, count: 1 }, context), -1);
    world.inject('alice', 'player', 'refuse', false); world.ports.players = []; assert.throws(() => world.player(context), /PLAYER_UNAVAILABLE/);
    world.ports.players = [{ ...player, worldId: 'other-world' }]; assert.equal(world.action({ kind: 'adjust-credits', amount: 1 }, context), -1);
    npc.available = false; assert.throws(() => world.npc(context), /NPC_UNAVAILABLE/); npc.available = true;
    world.inject('alice', 'npc', 'unavailable', true); assert.throws(() => world.npc(context), /NPC_UNAVAILABLE/);
    world.inject('alice', 'npc', 'unavailable', false); world.ports.npcs = []; assert.throws(() => world.npc(context), /NPC_UNAVAILABLE/);
  });
  it('models nullable/missing rows, read-only snapshots, write faults and SQL-only rollback independently of game effects', () => {
    const { world, context } = setup(), address = world.address(context, 'table', 'TEST', 'VALUE');
    assert.deepEqual(world.entry(context, address), { found: false }); world.write(context, address, null);
    assert.deepEqual(world.entry(context, address), { found: true, value: null }); assert.equal(world.stored(context, 'table', ['TEST', 'VALUE'], 9), 9);
    world.write(context, address, 4); assert.equal(world.entry(context, address).value, 4);
    world.drainDeltas();
    assert.throws(() => world.sql(() => { world.write(context, address, 5); throw new Error('SQL transaction failed'); }), /transaction failed/);
    assert.equal(world.entry(context, address).value, 4); assert.deepEqual(world.drainDeltas(), []);
    assert.equal(world.sql(() => 7), 7);
    for (const mode of ['unavailable', 'refuse'] as const) {
      world.inject('alice', 'persistence', mode, true); assert.throws(() => world.write(context, address, 6), /PERSISTENCE_UNAVAILABLE/);
      assert.throws(() => world.entry(context, address), /PERSISTENCE_UNAVAILABLE/);
    }
    world.inject('alice', 'persistence', 'throw-after-write', true);
    assert.throws(() => world.write(context, address, 6), /PERSISTENCE_UNCONFIRMED/);
    world.inject('alice', 'persistence', 'throw-after-write', false); assert.equal(world.entry(context, address).value, 6);
    world.remove(context, address); assert.deepEqual(world.entry(context, address), { found: false });
  });
  it('keeps recorded payment, identity and reward oracles independent when intentional semantic mutations are introduced', () => {
    const fixture = simulationFixture(); fixture.steps = [{ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'payment' }, { kind: 'play', actor: 'alice' }];
    fixture.expected = [{ kind: 'credits', actor: 'alice', value: 75 }, { kind: 'credits', actor: 'bob', value: 100 }];
    const good = new DialogueSimulator({ 'dialogue-a': simulationActionIr({ kind: 'adjust-credits', amount: -25 }) }, fixture);
    assert.equal(good.run().verdict, 'passed');
    const recorded = JSON.parse(JSON.stringify(good.record()));
    assert.equal(new DialogueSimulator({ 'dialogue-a': simulationActionIr({ kind: 'adjust-credits', amount: -24 }) }, recorded).run().verdict, 'failed');
    const wrongPlayer = { ...recorded, steps: recorded.steps.map(step => ({ ...step, actor: 'bob' })) };
    assert.equal(new DialogueSimulator({ 'dialogue-a': simulationActionIr({ kind: 'adjust-credits', amount: -25 }) }, wrongPlayer).run().verdict, 'failed');
    const reward = { ...fixture, expected: [{ kind: 'credits', actor: 'alice', value: 110 }, { kind: 'credits', actor: 'bob', value: 100 }] };
    assert.equal(new DialogueSimulator({ 'dialogue-a': simulationActionIr({ kind: 'daily-reward', actionId: 'bonus', credits: 10, durationMs: 1000 }) }, reward).run().verdict, 'passed');
    assert.equal(new DialogueSimulator({ 'dialogue-a': simulationActionIr({ kind: 'daily-reward', actionId: 'bonus', credits: 9, durationMs: 1000 }) }, reward).run().verdict, 'failed');
  });
  it('observes every player/SQL family and preserves missing, NULL, invalid and foreign identities explicitly', () => {
    const { world, context, player, ir } = setup();
    for (const [property, expected] of [['credits', 100], ['health', 100], ['max-health', 100], ['faction-id', 42], ['sector-id', 17], ['creative', false]] as const)
      assert.equal(world.read({ kind: 'player-value', property }, context), expected);
    world.inject('alice', 'credits', 'refuse', true); assert.throws(() => world.read({ kind: 'player-value', property: 'credits' }, context), /CREDITS_UNAVAILABLE/);
    assert.equal(world.read({ kind: 'player-value', property: 'health' }, context), 100); world.inject('alice', 'credits', 'refuse', false);
    assert.equal(world.read({ kind: 'conversation-state' }, context), 'none');
    world.action({ kind: 'set-conversation-state', state: 'ready' }, context); assert.equal(world.read({ kind: 'conversation-state' }, context), 'ready');
    world.action({ kind: 'set-conversation-state', state: 'done' }, context);
    const other = { ...context, actorName: 'bob', actor: setup().fixture.actors.bob }; assert.equal(world.read({ kind: 'conversation-state' }, other), 'none');
    world.ports.npcs[0].ai = false; assert.throws(() => world.read({ kind: 'conversation-state' }, context), /CONVERSATION_UNAVAILABLE/);
    assert.equal(world.action({ kind: 'set-conversation-state', state: 'x' }, context), -1); world.ports.npcs[0].ai = true;
    assert.equal(world.read({ kind: 'memory-number', key: 'empty', defaultValue: 7 }, context), 7);
    assert.equal(world.read({ kind: 'memory-text', key: 'empty', defaultValue: 'fallback' }, context), 'fallback');
    assert.equal(world.read({ kind: 'memory-exists', key: 'empty' }, context), false);
    world.write(context, world.address(context, 'memory', 'empty'), null); assert.equal(world.read({ kind: 'memory-exists', key: 'empty' }, context), true);
    assert.equal(world.read({ kind: 'memory-number', key: 'empty', defaultValue: 7 }, context), 7);
    assert.equal(world.read({ kind: 'flag', flagName: 'first' }, context), false);
    world.write(context, world.address(context, 'memory', 'flag:first'), '1'); assert.equal(world.read({ kind: 'flag', flagName: 'first' }, context), true);
    world.write(context, world.address(context, 'memory', 'flag:first'), 'invalid'); assert.throws(() => world.read({ kind: 'flag', flagName: 'first' }, context), /FLAG_REQUIRED/);
    assert.equal(world.read({ kind: 'quest-status', questId: 'q' }, context), 'none'); assert.equal(world.read({ kind: 'quest-step', questId: 'q' }, context), 0);
    assert.equal(world.read({ kind: 'reputation', npcId: 'n' }, context), 0); assert.equal(world.read({ kind: 'stock', shopId: 's', typeId: 5 }, context), 0);
    for (const [area, read] of [['world', { kind: 'world-number', key: 'k', defaultValue: 2 }], ['table', { kind: 'table-number', table: 'TEST', column: 'VALUE', defaultValue: 2 }]] as const) {
      const keys = area === 'world' ? ['k'] : ['TEST', 'VALUE'];
      assert.equal(world.read(read, context), 2); world.write(context, world.address(context, area, ...keys), '3.25'); assert.equal(world.read(read, context), 3.25);
      for (const value of ['0b10', '0o10', ' ', '', 'Infinity', '\t2', '2\t', '\n2', '2\n', '\r2', '2\r', '2\u00a0', false, Number.MAX_SAFE_INTEGER + 1]) {
        world.write(context, world.address(context, area, ...keys), value); assert.throws(() => world.read(read, context), /NUMBER_RANGE/);
      }
    }
    assert.equal(world.read({ kind: 'world-text', key: 'missing', defaultValue: 'hello' }, context), 'hello');
    ir.variables = [{ name: 'fallback', scope: 'module', value: false }];
    assert.throws(() => world.read({ kind: 'memory-text', key: 'empty', defaultValue: { kind: 'variable', scope: 'module', name: 'fallback' } }, context), /TEXT_REQUIRED/);
    assert.throws(() => world.read({ kind: 'memory-number', key: 'empty', defaultValue: { kind: 'variable', scope: 'module', name: 'fallback' } }, context), /NUMBER_RANGE/);
    world.ports.persistent = [];
    assert.equal(world.read({ kind: 'table-exists', table: 'TEST' }, context), false);
    const own = world.address(context, 'table', 'TEST', 'VALUE');
    for (const address of [{ ...own, worldId: 'other' }, { ...own, projectId: 'other' }, { ...own, moduleId: 'other' },
      { ...own, owner: { scope: 'player' as const, playerId: 'other' } }, { ...own, key: JSON.stringify(['table', 'OTHER', 'VALUE']) }]) world.ports.persistent.push({ address, value: 1 });
    assert.equal(world.read({ kind: 'table-exists', table: 'TEST' }, context), false); world.write(context, own, null);
    assert.equal(world.read({ kind: 'table-exists', table: 'TEST' }, context), true);
    world.inject('alice', 'persistence', 'unavailable', true); assert.throws(() => world.read({ kind: 'table-exists', table: 'TEST' }, context), /PERSISTENCE_UNAVAILABLE/);
    assert.equal(player.credits, 100);
  });
  it('evaluates typed comparisons, lazy boolean trees, inventory/team and actual NPC coordinates without guessing missing observations', () => {
    const { world, context, player, npc } = setup();
    for (const operator of ['==', '~=', '<', '<=', '>', '>='] as const) {
      const value = operator === '~=' || operator === '>' ? 99 : operator === '<' ? 101 : 100;
    assert.equal(world.condition({ kind: 'credits', operator, amount: value }, context), true);
    assert.equal(world.condition({ kind: 'observed', read: { kind: 'player-value', property: 'credits' }, operator, value }, context), true);
    }
    assert.throws(() => world.condition({ kind: 'observed', read: { kind: 'player-value', property: 'credits' }, operator: '==', value: false }, context), /COMPARISON_TYPE/);
    assert.throws(() => world.condition({ kind: 'observed', read: { kind: 'player-value', property: 'credits' }, operator: '==', value: { kind: 'variable', scope: 'conversation', name: 'null' } },
      { ...context, variables: { null: null } }), /COMPARISON_TYPE/);
    const yes = { kind: 'constant' as const, value: true }, no = { kind: 'constant' as const, value: false };
    assert.equal(world.condition({ kind: 'not', operand: no }, context), true);
    assert.equal(world.condition({ kind: 'any', operands: [no, yes] }, context), true); assert.equal(world.condition({ kind: 'any', operands: [no] }, context), false);
    assert.equal(world.condition({ kind: 'all', operands: [yes, yes] }, context), true); assert.equal(world.condition({ kind: 'all', operands: [yes, no] }, context), false);
    assert.equal(world.condition({ kind: 'inventory', typeId: 5, count: 1 }, context), false); player.inventory['5'] = 1;
    assert.equal(world.condition({ kind: 'inventory', typeId: 5, count: 1 }, context), true);
    assert.equal(world.condition({ kind: 'persistent', read: { kind: 'memory-number', key: 'default', defaultValue: 3 }, operator: '==', value: 3 }, context), true);
    assert.equal(world.condition({ kind: 'in-team', expected: false }, context), true); player.fleet = [npc.npcId];
    assert.equal(world.condition({ kind: 'in-team', expected: true }, context), true); player.crew = [npc.npcId]; player.fleet = [];
    assert.equal(world.condition({ kind: 'in-team', expected: true }, context), true);
    assert.equal(world.condition({ kind: 'at-block', x: 1, y: 2, z: 3 }, context), true); assert.equal(world.condition({ kind: 'at-block', x: 2, y: 2, z: 3 }, context), false);
    npc.position = null; assert.throws(() => world.condition({ kind: 'at-block', x: 1, y: 2, z: 3 }, context), /POSITION_UNAVAILABLE/);
    npc.ai = false; assert.throws(() => world.condition({ kind: 'in-team', expected: false }, context), /NPC_NOT_AI/);
    assert.throws(() => world.condition({ kind: 'at-block', x: 1, y: 2, z: 3 }, context), /POSITION_UNAVAILABLE/);
    npc.ai = true; npc.structureId = null; assert.throws(() => world.condition({ kind: 'at-block', x: 1, y: 2, z: 3 }, context), /POSITION_UNAVAILABLE/);
  });
  it('executes every remaining SQL mutation family with stable scopes and integer/range safeguards', () => {
    const { world, context } = setup();
    world.action({ kind: 'memory-set', key: 'count', value: 2 }, context);
    world.action({ kind: 'memory-increment', key: 'count', amount: 3 }, context); assert.equal(world.read({ kind: 'memory-number', key: 'count', defaultValue: 0 }, context), 5);
    world.action({ kind: 'memory-set', key: 'non-sql-number', value: '0b10' }, context);
    assert.throws(() => world.action({ kind: 'memory-increment', key: 'non-sql-number', amount: 1 }, context), /NUMBER_RANGE/);
    assert.equal(world.read({ kind: 'memory-text', key: 'non-sql-number', defaultValue: '' }, context), '0b10');
    world.action({ kind: 'flag-set', flagName: 'f', value: true }, context); assert.equal(world.read({ kind: 'flag', flagName: 'f' }, context), true);
    world.action({ kind: 'flag-set', flagName: 'f', value: false }, context); assert.equal(world.read({ kind: 'flag', flagName: 'f' }, context), false);
    assert.throws(() => world.mutation({ kind: 'flag-set', flagName: 'f', value: { kind: 'variable', scope: 'conversation', name: 'ready' } }, context), /FLAG_VALUE/);
    world.action({ kind: 'reputation-set', npcId: 'n', value: 10 }, context); world.action({ kind: 'reputation-add', npcId: 'n', amount: -3 }, context);
    assert.equal(world.read({ kind: 'reputation', npcId: 'n' }, context), 7); world.action({ kind: 'reputation-reset', npcId: 'n' }, context);
    assert.equal(world.read({ kind: 'reputation', npcId: 'n' }, context), 0);
    world.action({ kind: 'cooldown-set', actionId: 'c', durationMs: 1000 }, context); assert.equal(world.read({ kind: 'cooldown-active', actionId: 'c' }, context), true);
    assert.equal(world.read({ kind: 'cooldown-remaining', actionId: 'c' }, context), 1000); world.action({ kind: 'cooldown-clear', actionId: 'c' }, context);
    assert.equal(world.read({ kind: 'cooldown-active', actionId: 'c' }, context), false); assert.equal(world.read({ kind: 'cooldown-remaining', actionId: 'c' }, context), 0);
    world.action({ kind: 'stock-initialize', shopId: 's', typeId: 5, count: 3 }, context); world.action({ kind: 'stock-initialize', shopId: 's', typeId: 5, count: 9 }, context);
    assert.equal(world.read({ kind: 'stock', shopId: 's', typeId: 5 }, context), 3); world.action({ kind: 'stock-set', shopId: 's', typeId: 5, count: 5 }, context);
    world.action({ kind: 'stock-add', shopId: 's', typeId: 5, count: 2 }, context); assert.equal(world.read({ kind: 'stock', shopId: 's', typeId: 5 }, context), 7);
    world.action({ kind: 'world-set', key: 'w', value: false }, context); assert.equal(world.read({ kind: 'world-text', key: 'w', defaultValue: '' }, context), 'false');
    world.action({ kind: 'table-set', table: 'TEST', column: 'VALUE', value: 2 }, context); world.action({ kind: 'table-increment', table: 'TEST', column: 'VALUE', amount: 3 }, context);
    assert.equal(world.read({ kind: 'table-number', table: 'TEST', column: 'VALUE', defaultValue: 0 }, context), 5);
    world.action({ kind: 'memory-set', key: 'scoped', value: { kind: 'variable', scope: 'conversation', name: 'ready' } }, context);
    assert.equal(world.read({ kind: 'memory-number', key: 'scoped', defaultValue: 0 }, context), 3);
    assert.throws(() => world.action({ kind: 'adjust-credits', amount: false } as never, context), /ACTION_ARGUMENT/);
    assert.throws(() => world.action({ kind: 'quest-start', questId: 'q', step: 1 }, context), /UNSUPPORTED_ACTION/);
  });
  it('distinguishes crew/meta refusals, queued world requests, missing targets and real observations without inventing completion', () => {
    const { world, context, player, npc } = setup();
    assert.equal(world.action({ kind: 'dismiss' }, context), -1); player.crew = [npc.npcId, 'retained-member']; assert.equal(world.action({ kind: 'dismiss' }, context), 0);
    assert.deepEqual(player.crew, ['retained-member']); player.fleet = [npc.npcId]; assert.equal(world.action({ kind: 'hire' }, context), -2); player.fleet = [];
    npc.ai = false; assert.throws(() => world.action({ kind: 'hire' }, context), /NPC_NOT_AI/); npc.ai = true;
    npc.factionId = 99; assert.equal(world.action({ kind: 'hire' }, context), -3); npc.factionId = 42;
    player.crew = ['a','b','c','d','e']; assert.equal(world.action({ kind: 'spawn-crew', cost: 10 }, context), -2);
    player.crew = []; player.credits = 0; assert.equal(world.action({ kind: 'spawn-crew', cost: 10 }, context), -1);
    assert.equal(world.action({ kind: 'grant-equipment', equipment: 'laser', cost: 10 }, context), -1); player.credits = 100;
    assert.throws(() => world.action({ kind: 'grant-equipment', equipment: 'rifle', cost: 10 } as never, context), /CATALOG_ITEM|ACTION_ARGUMENT/);
    assert.throws(() => world.action({ kind: 'grant-meta-item', metaType: 'WEAPON', subType: 1, cost: 10 }, context), /CATALOG_ITEM/);
    player.inventoryFull = true; assert.equal(world.action({ kind: 'grant-equipment', equipment: 'laser', cost: 10 }, context), -2); player.inventoryFull = false;
    world.inject('alice', 'inventory', 'refuse', true); assert.equal(world.action({ kind: 'grant-meta-item', metaType: 'HELMET', subType: -1, cost: 10 }, context), -2);
    world.inject('alice', 'inventory', 'refuse', false); assert.equal(world.action({ kind: 'grant-meta-item', metaType: 'HELMET', subType: -1, cost: 10 }, context), 0);
    assert.deepEqual(player.equipment, ['HELMET:-1']); assert.equal(player.credits, 90);
    world.inject('alice', 'credits', 'refuse', true); assert.throws(() => world.action({ kind: 'grant-equipment', equipment: 'laser', cost: 10 }, context), /CREDIT_UNCONFIRMED/);
    assert.throws(() => world.action({ kind: 'spawn-crew', cost: 10 }, context), /CREDIT_UNCONFIRMED/); world.inject('alice', 'credits', 'refuse', false);
    player.gravity = true; assert.equal(world.action({ kind: 'gravity', active: true }, context), 1);
    assert.equal(world.action({ kind: 'gravity', active: false }, context), 0); assert.equal(player.gravity, true); npc.ai = false;
    assert.equal(world.action({ kind: 'gravity', active: false }, context), -1); npc.ai = true; npc.structureId = null;
    assert.equal(world.action({ kind: 'gravity', active: false }, context), -1); assert.equal(world.action({ kind: 'move-to', x: 1, y: 2, z: 3 }, context), -1);
    npc.structureId = 'test-structure'; npc.ai = false; assert.equal(world.action({ kind: 'move-to', x: 1, y: 2, z: 3 }, context), -1); npc.ai = true;
    assert.equal(world.action({ kind: 'move-to', x: 1, y: 2, z: 3 }, context), -1); assert.equal(world.pending.at(-1).kind, 'movement');
    const target = { x: 1, y: 2, z: 3 };
    assert.equal(world.action({ kind: 'toggle-block', ...target }, context), 0); assert.equal(world.ports.structures[0].blocks[0].active, false);
    world.observeBlock(context, 1, 2, 3, true); assert.equal(world.ports.structures[0].blocks[0].active, true);
    assert.equal(world.action({ kind: 'activate-block', ...target, active: true }, context), 1);
    world.inject('alice', 'activation', 'refuse', true); assert.equal(world.action({ kind: 'activate-block', ...target, active: false }, context), -1);
    world.inject('alice', 'activation', 'refuse', false); world.ports.structures[0].blocks[0].activatable = false;
    assert.equal(world.action({ kind: 'toggle-block', ...target }, context), -1);
    assert.equal(world.action({ kind: 'toggle-block', x: 9, y: 2, z: 3 }, context), -1); assert.throws(() => world.observeBlock(context, 9, 2, 3, true), /BLOCK_UNAVAILABLE/);
    world.ports.structures = []; assert.equal(world.action({ kind: 'toggle-block', ...target }, context), -1);
    assert.equal(world.action({ kind: 'destroy-prefix', uidPrefix: 'absent' }, context), -1);
    assert.equal(world.action({ kind: 'hud-message', messageType: 'info', text: 'Hello' }, context), 0); assert.equal(world.pending.at(-1).target, '11');
    const count = world.pending.length; player.available = false;
    assert.equal(world.action({ kind: 'hud-message', messageType: 'info', text: 'Hello' }, context), 0); assert.equal(world.pending.length, count);
    player.available = true; world.inject('alice', 'player', 'unavailable', true); assert.equal(world.action({ kind: 'hud-message', messageType: 'info', text: 'Hello' }, context), 0);
    world.ports.players = []; assert.equal(world.action({ kind: 'hud-message', messageType: 'info', text: 'Hello' }, context), 0);
  });
});
