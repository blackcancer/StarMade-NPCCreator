/** Economy failure boundaries and durable-receipt admission; expectations are independent of observed output. */
import assert from 'node:assert/strict';
import { SimulationEconomy } from '../src/simulation/SimulationEconomy.js';
import { SimulationWorld } from '../src/simulation/SimulationWorld.js';
import { simulationFixture, simulationActionIr } from './simulation-fixtures.js';

describe('Simulation journal and quest failure boundaries', () => {
  const daily = { kind: 'daily-reward', actionId: 'bonus', credits: 10, durationMs: 1000 } as const;
  const purchase = { kind: 'stock-purchase', shopId: 'shop', typeId: 5, count: 2, price: 25, cooldownId: '', cooldownMs: 0 } as const;
  const paid = { kind: 'paid-block-activation', price: 25, x: 1, y: 2, z: 3, active: true } as const;
  const handover = { kind: 'quest-handover', questId: 'q', operationId: 'ore', typeId: 5, count: 2, nextStep: 2 } as const;
  const reward = { kind: 'quest-reward', questId: 'q', operationId: 'bonus', credits: 10, typeId: 5, count: 1,
    reputationNpcId: 'guild', reputationDelta: 1, flagName: '', flagValue: false } as const;
  function setup() {
    const fixture = simulationFixture(), world = new SimulationWorld(fixture.ports, fixture.clock);
    const context = { actorName: 'alice', actor: fixture.actors.alice, ir: simulationActionIr({ kind: 'hire' }), variables: {} };
    let next = 0;
    const engine = new SimulationEconomy(world, () => 'instance-' + ++next);
    const put = (area: string, keys: (string | number)[], value: null | number | string) => world.write(context, world.address(context, area, ...keys), value);
    const get = (area: string, keys: (string | number)[]) => world.stored(context, area, keys, null);
    return { world, context, engine, put, get, player: world.ports.players[0] };
  }
  it('rejects unknown receipt states, commits unresolved markers and cleans only terminal stale locks', () => {
    const { engine, context, put, get, world } = setup();
    put('journal', ['daily-reward:bad', 'status'], 'unknown');
    assert.throws(() => engine.journal(daily, context, 'bad'), /UNKNOWN_OPERATION_STATUS/); assert.equal(get('journal', ['daily-reward:bad', 'status']), 'unknown');
    for (const status of ['pending', 'reconciliation_required']) {
      put('journal', ['daily-reward:unresolved', 'status'], status);
      assert.throws(() => engine.journal(daily, context, 'unresolved'), /RECONCILIATION_REQUIRED/);
      assert.equal(get('journal', ['daily-reward:unresolved', 'status']), 'reconciliation_required');
    }
    put('journal-lock', [], 'different'); assert.throws(() => engine.journal(daily, context, 'busy'), /PLAYER_BUSY/);
    for (const status of ['committed', 'failed']) {
      put('journal', ['different', 'status'], status); put('journal-lock', [], 'different');
      assert.equal(engine.journal(daily, context, 'clean-' + status), status === 'committed' ? 0 : 1);
      assert.equal(get('journal-lock', []), null);
    }
    assert.equal(world.ports.players[0].credits, 110);
  });
  it('refuses resource/range problems before delivery and leaves unconfirmed game effects behind a receipt barrier', () => {
    const test = setup(); test.player.credits = Number.MAX_SAFE_INTEGER;
    assert.equal(test.engine.journal(daily, test.context, 'range'), 1); assert.equal(test.player.credits, Number.MAX_SAFE_INTEGER);
    const unknown = setup(); unknown.world.ports.catalog.blockIds = [];
    assert.throws(() => unknown.engine.journal(purchase, unknown.context, 'catalog'), /CATALOG_BLOCK/);
    const overflow = setup(); overflow.player.inventory['5'] = 2147483647; overflow.put('stock', ['shop', 5], 3);
    assert.equal(overflow.engine.journal(purchase, overflow.context, 'range'), 1); assert.equal(overflow.player.inventory['5'], 2147483647);
    for (const action of [daily, purchase]) {
      const test = setup(); test.put('stock', ['shop', 5], 3); test.world.inject('alice', 'credits', 'refuse', true);
      assert.throws(() => test.engine.journal(action, test.context, 'refused'), /CREDIT_UNCONFIRMED/);
      assert.equal(test.player.credits, 100); assert.equal(test.get('journal', [action.kind + ':refused', 'status']), 'reconciliation_required');
    }
    const brokenSql = setup(), realCredits = brokenSql.world.credits.bind(brokenSql.world);
    brokenSql.world.credits = (context, amount) => {
      const result = realCredits(context, amount); brokenSql.world.inject('alice', 'persistence', 'unavailable', true); return result;
    };
    assert.throws(() => brokenSql.engine.journal(daily, brokenSql.context, 'lost-sql'), /PERSISTENCE_UNAVAILABLE/);
    assert.equal(brokenSql.player.credits, 110); brokenSql.world.inject('alice', 'persistence', 'unavailable', false);
    assert.equal(brokenSql.get('journal', ['daily-reward:lost-sql', 'status']), 'pending');
    assert.throws(() => brokenSql.engine.journal(daily, brokenSql.context, 'lost-sql'), /RECONCILIATION_REQUIRED/);
    assert.equal(brokenSql.get('journal', ['daily-reward:lost-sql', 'status']), 'reconciliation_required');
  });
  it('keeps paid activation requests, refund confirmations, changed affinity and world-save failures distinct', () => {
    const missing = setup(); missing.world.ports.structures = [];
    assert.throws(() => missing.engine.journal(paid, missing.context, 'missing'), /BLOCK_UNAVAILABLE/);
    const poor = setup(); poor.player.credits = 20;
    assert.equal(poor.engine.journal(paid, poor.context, 'poor'), -2); assert.equal(poor.player.credits, 20);
    const refused = setup(); refused.world.inject('alice', 'activation', 'refuse', true);
    assert.equal(refused.engine.journal(paid, refused.context, 'refusal'), -1); assert.equal(refused.player.credits, 100);
    assert.equal(refused.get('journal', ['paid-block-activation:refusal', 'status']), 'failed');
    const debit = setup(); debit.world.inject('alice', 'credits', 'refuse', true);
    assert.throws(() => debit.engine.journal(paid, debit.context, 'debit'), /CREDIT_UNCONFIRMED/);
    const refund = setup(); refund.world.action = () => { refund.world.inject('alice', 'credits', 'refuse', true); return -1; };
    assert.throws(() => refund.engine.journal(paid, refund.context, 'refund'), /REFUND_UNCONFIRMED/); assert.equal(refund.player.credits, 75);
    const changedBalance = setup(); changedBalance.world.action = () => { changedBalance.world.credits(changedBalance.context, -1); return -1; };
    assert.throws(() => changedBalance.engine.journal(paid, changedBalance.context, 'changed-balance'), /REFUND_UNCONFIRMED/); assert.equal(changedBalance.player.credits, 74);
    const changed = setup(); assert.equal(changed.engine.journal(paid, changed.context, 'affinity'), 2);
    changed.world.ports.structures.push({ ...structuredClone(changed.world.ports.structures[0]), id: 'replacement' }); changed.world.ports.npcs[0].structureId = 'replacement';
    assert.throws(() => changed.engine.journal(paid, changed.context, 'affinity'), /OPERATION_CONFLICT/); assert.equal(changed.player.credits, 75);
    const save = setup(); assert.equal(save.engine.journal(paid, save.context, 'save'), 2);
    save.world.observeBlock(save.context, 1, 2, 3, true); save.world.inject('alice', 'save', 'unavailable', true);
    assert.throws(() => save.engine.journal(paid, save.context, 'save'), /WORLD_SAVE_UNCONFIRMED/); assert.equal(save.player.credits, 75);
  });
  it('refuses unknown/incoherent quest rows and ambiguous callback bindings without starting a new instance', () => {
    const invalid = setup(); invalid.put('quest', ['q', 'status'], 'unknown');
    assert.throws(() => invalid.engine.quest({ kind: 'quest-offer-status', questId: 'q' }, invalid.context, 'offer'), /UNKNOWN_QUEST_STATUS/);
    assert.throws(() => invalid.engine.quest({ kind: 'quest-start', questId: 'q', step: 1 }, invalid.context, 'start'), /INSTANCE_RECONCILIATION_REQUIRED/);
    invalid.put('quest', ['q', 'instance'], 'previous');
    assert.throws(() => invalid.engine.quest({ kind: 'quest-start', questId: 'q', step: 1 }, invalid.context, 'start'), /UNKNOWN_QUEST_STATUS/);
    const active = setup(); active.engine.quest({ kind: 'quest-start', questId: 'q', step: 1 }, active.context, 'start');
    const first = active.get('quest', ['q', 'instance']); active.engine.quest({ kind: 'quest-start', questId: 'q', step: 1 }, active.context, 'different-start');
    assert.equal(active.get('quest', ['q', 'instance']), first);
    active.put('quest-binding', ['conflict', 'instance'], first); active.put('quest-binding', ['conflict', 'quest'], 'different');
    assert.throws(() => active.engine.quest(handover, active.context, 'conflict'), /QUEST_INVOCATION_CONFLICT/);
    active.world.ports.catalog.blockIds = []; assert.throws(() => active.engine.quest(handover, active.context, 'catalog'), /CATALOG_BLOCK/);
    const noRow = setup(); assert.throws(() => noRow.engine.quest(handover, noRow.context, 'missing'), /QUEST_INSTANCE_REQUIRED/);
  });
  it('protects handover confirmation, reward ranges and positive native credits against partial or refused writes', () => {
    const refused = setup(); refused.engine.quest({ kind: 'quest-start', questId: 'q', step: 1 }, refused.context, 'start'); refused.player.inventory['5'] = 3;
    refused.world.changeInventory = () => false;
    assert.throws(() => refused.engine.quest(handover, refused.context, 'take'), /WITHDRAWAL_UNCONFIRMED/);
    assert.equal(refused.player.inventory['5'], 3); assert.equal(refused.get('quest', ['q', 'step']), 1);
    const credits = setup(); credits.engine.quest({ kind: 'quest-start', questId: 'q', step: 1 }, credits.context, 'start'); credits.world.inject('alice', 'credits', 'refuse', true);
    assert.throws(() => credits.engine.quest(reward, credits.context, 'reward'), /CREDIT_UNCONFIRMED/); assert.equal(credits.player.credits, 100); assert.equal(credits.player.inventory['5'], 1);
    const overflow = setup(); overflow.engine.quest({ kind: 'quest-start', questId: 'q', step: 1 }, overflow.context, 'start'); overflow.player.inventory['5'] = 2147483647;
    assert.equal(overflow.engine.quest(reward, overflow.context, 'range'), 1);
    overflow.player.inventory['5'] = 0;
    for (const [value, delta] of [[2147483647, 1], [-2147483648, -1]] as const) {
      overflow.put('reputation', ['guild'], value);
      assert.equal(overflow.engine.quest({ ...reward, operationId: 'rep-' + delta, reputationDelta: delta }, overflow.context, 'rep-' + delta), 1); assert.equal(overflow.get('reputation', ['guild']), value);
    }
    const balance = setup(); balance.engine.quest({ kind: 'quest-start', questId: 'q', step: 1 }, balance.context, 'start'); balance.player.credits = Number.MAX_SAFE_INTEGER;
    assert.equal(balance.engine.quest(reward, balance.context, 'balance'), 1); assert.equal(balance.player.credits, Number.MAX_SAFE_INTEGER);
  });
  it('permits reward callbacks after completion but refuses bound mutations once their quest is no longer active', () => {
    const complete = setup(); complete.engine.quest({ kind: 'quest-start', questId: 'q', step: 1 }, complete.context, 'start');
    complete.put('quest', ['q', 'status'], 'complete');
    assert.equal(complete.engine.quest(reward, complete.context, 'reward'), 0);
    assert.equal(complete.player.credits, 110); assert.equal(complete.player.inventory['5'], 1);
    assert.throws(() => complete.engine.quest({ kind: 'quest-set-step', questId: 'q', step: 2 }, complete.context, 'step'), /QUEST_NOT_ACTIVE/);
    const failed = setup(); failed.engine.quest({ kind: 'quest-start', questId: 'q', step: 1 }, failed.context, 'start');
    const instance = failed.get('quest', ['q', 'instance']);
    failed.put('quest-binding', ['take', 'instance'], instance); failed.put('quest-binding', ['take', 'quest'], 'q');
    failed.put('quest', ['q', 'status'], 'failed');
    assert.throws(() => failed.engine.quest(handover, failed.context, 'take'), /QUEST_NOT_ACTIVE/);
    assert.equal(failed.player.inventory['5'] ?? 0, 0); assert.equal(failed.get('quest', ['q', 'step']), 1);
  });
});
