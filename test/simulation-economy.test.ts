import assert from 'node:assert/strict';
import { SimulationEconomy } from '../src/simulation/SimulationEconomy.js';
import { SimulationWorld } from '../src/simulation/SimulationWorld.js';
import { DialogueSimulator } from '../src/simulation/DialogueSimulator.js';
import type { DialogueQuestAction } from '../src/core/DialogueQuestActions.js';
import { simulationFixture, simulationActionIr, simulationIr, simulationNode } from './simulation-fixtures.js';

function economy() {
  const fixture = simulationFixture(), world = new SimulationWorld(fixture.ports, fixture.clock);
  const context = { actorName: 'alice', actor: fixture.actors.alice, ir: simulationActionIr({ kind: 'hire' }), variables: {} };
  let sequence = 0;
  return { world, context, engine: new SimulationEconomy(world, () => 'instance-' + ++sequence) };
}
const purchase = { kind: 'stock-purchase', shopId: 'shop', typeId: 5, count: 2, price: 25, cooldownId: '', cooldownMs: 0 } as const;
const reward = { kind: 'quest-complete', questId: 'delivery', credits: 50, typeId: 6, count: 2 } as const;

describe('Simulation economy invariants (independent fake-port assertions)', () => {
  it('qualifies delivery progression, completion and callback/operation replay without duplicating rewards', () => {
    const { world, context, engine } = economy();
    world.ports.players[0].inventory['5'] = 3;
    assert.equal(engine.quest({ kind: 'quest-offer-status', questId: 'delivery' }, context, 'offer'), 0);
    assert.equal(engine.quest({ kind: 'quest-start', questId: 'delivery', step: 1 }, context, 'start'), 0);
    assert.equal(engine.quest({ kind: 'quest-offer-status', questId: 'delivery' }, context, 'offer'), 1);
    assert.equal(engine.quest({ kind: 'quest-handover', questId: 'delivery', operationId: 'crates', typeId: 5, count: 3, nextStep: 2 }, context, 'take'), 0);
    assert.equal(world.ports.players[0].inventory['5'], 0); assert.equal(world.read({ kind: 'quest-step', questId: 'delivery' }, context), 2);
    assert.equal(engine.quest(reward, context, 'complete'), 0);
    assert.equal(world.ports.players[0].credits, 150); assert.equal(world.ports.players[0].inventory['6'], 2);
    assert.equal(engine.quest(reward, context, 'complete'), 0);
    assert.equal(engine.quest(reward, context, 'new-callback-same-operation'), 0);
    assert.equal(world.ports.players[0].credits, 150); assert.equal(world.ports.players[0].inventory['6'], 2);
    assert.equal(engine.quest({ kind: 'quest-offer-status', questId: 'delivery' }, context, 'offer'), 2);
    const instance = world.stored(context, 'quest', ['delivery', 'instance'], null);
    assert.equal(engine.quest({ kind: 'quest-start', questId: 'delivery', step: 1 }, context, 'new-start'), 0);
    assert.notEqual(world.stored(context, 'quest', ['delivery', 'instance'], null), instance);
    assert.equal(engine.quest(reward, context, 'complete'), 0); // Bound old committed receipt remains inert.
    assert.equal(world.ports.players[0].credits, 150);
    assert.equal(engine.quest(reward, context, 'fresh-reward-new-instance'), 0);
    assert.equal(world.ports.players[0].credits, 200);
  });
  it('keeps both players independent and detects payload mutation, stale callbacks and inactive quests', () => {
    const { world, context, engine } = economy();
    const bob = { ...context, actorName: 'bob', actor: simulationFixture().actors.bob };
    engine.quest({ kind: 'quest-start', questId: 'delivery', step: 1 }, context, 'start');
    engine.quest({ kind: 'quest-start', questId: 'delivery', step: 1 }, bob, 'start');
    engine.quest({ kind: 'quest-set-step', questId: 'delivery', step: 2 }, context, 'step');
    assert.equal(world.read({ kind: 'quest-step', questId: 'delivery' }, bob), 1);
    const oldTake = { kind: 'quest-handover', questId: 'delivery', operationId: 'old-take', typeId: 5, count: 1, nextStep: 3 } as const;
    assert.equal(engine.quest(oldTake, context, 'old-take-callback'), -1);
    engine.quest(reward, context, 'reward');
    assert.throws(() => engine.quest({ ...reward, credits: 51 }, context, 'reward'), /OPERATION_CONFLICT/);
    assert.equal(world.ports.players[0].credits, 150); assert.equal(world.ports.players[1].credits, 100);
    engine.quest({ kind: 'quest-start', questId: 'delivery', step: 1 }, context, 'restart');
    // The qualified helper returns committed receipts BEFORE checking current state: an old committed callback is inert.
    assert.equal(engine.quest({ kind: 'quest-set-step', questId: 'delivery', step: 2 }, context, 'step'), 0);
    assert.equal(world.read({ kind: 'quest-step', questId: 'delivery' }, context), 1);
    assert.throws(() => engine.quest(oldTake, context, 'old-take-callback'), /STALE_QUEST_INSTANCE/);
    engine.quest({ kind: 'quest-fail', questId: 'delivery' }, bob, 'fail');
    assert.equal(engine.quest({ kind: 'quest-offer-status', questId: 'delivery' }, bob, 'offer'), 0);
    assert.throws(() => engine.quest(reward, bob, 'new-reward'), /QUEST_NOT_ACTIVE/);
    assert.throws(() => engine.quest({ kind: 'quest-fail', questId: 'other' }, context, 'missing'), /INSTANCE_REQUIRED/);
  });
  it('refuses handover/rewards before effects and commits reputation/flags only with the successful receipt', () => {
    const { world, context, engine } = economy();
    engine.quest({ kind: 'quest-start', questId: 'delivery', step: 1 }, context, 'start');
    const take = { kind: 'quest-handover', questId: 'delivery', operationId: 'crates', typeId: 5, count: 3, nextStep: 2 } as const;
    assert.equal(engine.quest(take, context, 'take'), -1); assert.equal(world.read({ kind: 'quest-step', questId: 'delivery' }, context), 1);
    world.ports.players[0].inventoryAvailable = false; assert.equal(engine.quest(take, context, 'take'), -1);
    world.ports.players[0].inventoryAvailable = true; world.ports.players[0].inventoryFull = true;
    assert.equal(engine.quest(reward, context, 'reward'), 1); assert.equal(world.read({ kind: 'quest-status', questId: 'delivery' }, context), 'active');
    world.ports.players[0].inventoryFull = false;
    const composite: DialogueQuestAction = { kind: 'quest-reward', questId: 'delivery', operationId: 'bonus', credits: 0, typeId: 0, count: 0,
      reputationNpcId: 'merchant-definition', reputationDelta: 5, flagName: 'earned', flagValue: true };
    assert.equal(engine.quest(composite, context, 'bonus'), 0);
    assert.equal(world.read({ kind: 'reputation', npcId: 'merchant-definition' }, context), 5);
    assert.equal(world.read({ kind: 'flag', flagName: 'earned' }, context), true);
    assert.equal(engine.quest(composite, context, 'another-bonus-callback'), 0);
    assert.equal(world.read({ kind: 'reputation', npcId: 'merchant-definition' }, context), 5);
    world.ports.players[0].credits = Number.MAX_SAFE_INTEGER;
    assert.equal(engine.quest(reward, context, 'reward'), 1); assert.equal(world.ports.players[0].inventory['6'], undefined);
  });
  it('does not refund or repeat unknown native delivery/save outcomes', () => {
    const { world, context, engine } = economy();
    engine.quest({ kind: 'quest-start', questId: 'delivery', step: 1 }, context, 'start');
    world.inject('alice', 'save', 'unavailable', true);
    assert.throws(() => engine.quest(reward, context, 'reward'), /NATIVE_SAVE_UNCONFIRMED/);
    assert.equal(world.ports.players[0].credits, 150); assert.equal(world.ports.players[0].inventory['6'], 2);
    assert.equal(world.read({ kind: 'quest-status', questId: 'delivery' }, context), 'active');
    world.inject('alice', 'save', 'unavailable', false);
    assert.throws(() => engine.quest(reward, context, 'reward'), /RECONCILIATION_REQUIRED/);
    assert.throws(() => engine.journal({ kind: 'daily-reward', actionId: 'daily', credits: 1, durationMs: 1000 }, context, 'fresh-intent'), /PLAYER_BUSY/);
    assert.equal(world.ports.players[0].credits, 150);
  });
  it('implements purchase stock/cooldown/refusal and daily expiration with actor-owned intent replay', () => {
    const { world, context, engine } = economy();
    const stock = world.address(context, 'stock', 'shop', 5); world.write(context, stock, 4);
    world.ports.players[0].inventoryFull = true;
    assert.equal(engine.journal(purchase, context, 'buy'), 1); assert.equal(world.read({ kind: 'stock', shopId: 'shop', typeId: 5 }, context), 4);
    assert.equal(world.ports.players[0].credits, 100);
    world.ports.players[0].inventoryFull = false;
    const cooled = { ...purchase, cooldownId: 'shopping', cooldownMs: 1000 };
    assert.equal(engine.journal(cooled, context, 'cooled-buy'), 0);
    assert.equal(engine.journal(cooled, context, 'next-buy'), 1);
    world.advance(1000); assert.equal(engine.journal(cooled, context, 'next-buy'), 0);
    assert.equal(engine.journal(purchase, context, 'sold-out'), 1);
    const daily = { kind: 'daily-reward', actionId: 'daily', credits: 10, durationMs: 1000 } as const;
    assert.equal(engine.journal(daily, context, 'daily-a'), 0); assert.equal(world.ports.players[0].credits, 60);
    assert.equal(engine.journal(daily, context, 'daily-a'), 0); assert.equal(world.ports.players[0].credits, 60);
    assert.equal(engine.journal(daily, context, 'daily-b'), 1);
    world.advance(1000); assert.equal(engine.journal(daily, context, 'daily-b'), 0); assert.equal(world.ports.players[0].credits, 70);
  });
  it('interprets complete quest graphs deterministically instead of evaluating generated source', () => {
    const ir = simulationIr([
      simulationNode('start', { action: { kind: 'quest-start', questId: 'delivery', step: 1 }, reactions: [{ code: 0, target: 'complete' }] }),
      simulationNode('complete', { action: reward, reactions: [{ code: 0, target: 'done' }, { code: 1, target: 'done' }] }), simulationNode('done'),
    ]);
    const fixture = { ...simulationFixture(), steps: [{ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'a' }, { kind: 'play', actor: 'alice' }],
      expected: [{ kind: 'credits', actor: 'alice', value: 150 }, { kind: 'credits', actor: 'bob', value: 100 }, { kind: 'inventory', actor: 'alice', typeId: 6, value: 2 }] };
    const simulator = new DialogueSimulator({ 'dialogue-a': ir }, fixture);
    const report = simulator.run(); assert.equal(report.verdict, 'passed'); assert.deepEqual(simulator.run(), report);
  });
});
