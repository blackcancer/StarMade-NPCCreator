import assert from 'node:assert/strict';
import { DialogueSimulator } from '../src/simulation/DialogueSimulator.js';
import { projectDialogueIR } from '../src/project/NpcProject.js';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { simulationFixture, simulationActor, simulationNpc } from './simulation-fixtures.js';
import { SimulationWorld } from '../src/simulation/SimulationWorld.js';
import { SimulationEconomy } from '../src/simulation/SimulationEconomy.js';
import { SimulationCampaigns } from '../src/simulation/SimulationCampaigns.js';

function fixture() {
  const project = campaignProjectFixture(), scenario = structuredClone(simulationFixture());
  const dialogues = Object.fromEntries(['recruiter', 'trader', 'commander'].map(npc => [
    'dialogue-' + npc, projectDialogueIR(project, 'dialogue-' + npc).ir,
  ]));
  scenario.dialogueRef = 'dialogue-recruiter'; scenario.actors = {}; scenario.ports.npcs = [];
  for (const [i, npc] of ['recruiter', 'trader', 'commander'].entries()) {
    for (const [player, runtime] of [['Alice', 11], ['Bob', 12]]) {
      const actor = { ...simulationActor('ENTITY_PLAYERSTATE_' + player, runtime), npcId: 'deployed-' + i, npcDefinitionId: npc };
      scenario.actors[player + '-' + npc] = actor;
    }
    scenario.ports.npcs.push(simulationNpc(scenario.actors['Alice-' + npc]));
  }
  scenario.actors.old = { ...scenario.actors['Alice-recruiter'] };
  scenario.ports.players.forEach(player => { player.inventory['5'] = 3; });
  return { dialogues, scenario };
}
function execute(simulator, actor, dialogue, invocation) {
  simulator.execute({ kind: 'enter', actor, dialogueRef: 'dialogue-' + dialogue, invocationId: invocation });
  simulator.play(actor);
  const trace = simulator.inspect().trace;
  return trace.findLast(e => e.actor === actor && e.kind === 'action')?.result.code;
}
function state(simulator, player = 'Alice') {
  const entry = simulator.inspect().ports.persistent.find(e => e.address.owner.scope === 'player'
    && e.address.owner.playerId === 'ENTITY_PLAYERSTATE_' + player && e.address.moduleId === 'shared'
    && e.address.key === JSON.stringify(['campaign-state', 'delivery']));
  return entry ? JSON.parse(entry.value) : null;
}
function runtime() {
  const { dialogues, scenario } = fixture(), world = new SimulationWorld(scenario.ports, scenario.clock);
  let sequence = 0;
  const economy = new SimulationEconomy(world, () => 'economic-' + ++sequence);
  const campaigns = new SimulationCampaigns(world, economy, () => 'campaign-' + ++sequence);
  const context = npc => ({ actorName: 'Alice-' + npc, actor: scenario.actors['Alice-' + npc], ir: dialogues['dialogue-' + npc], variables: {} });
  const action = (ctx, transition) => ({ kind: 'campaign-transition', questId: 'delivery-quest', transitionId: transition });
  const run = (npc, transition, invocation) => {
    const ctx = context(npc); campaigns.attach(ctx, invocation);
    return campaigns.transition(action(ctx, transition), ctx, invocation, 'decision');
  };
  return { world, economy, campaigns, context, action, run };
}

describe('Structured campaigns through the existing dialogue simulator and fake journal', () => {
  it('confirms failure and abandonment with inert retries, refused terminal callbacks and fresh repeat occurrences', () => {
    for (const [npc, transition, status] of [['trader', 'fail', 'failed'], ['recruiter', 'abandon', 'abandoned']]) {
      const r = runtime();
      assert.equal(r.run('recruiter', 'accept', 'start'), 0);
      const before = r.world.stored(r.context(npc), 'journal-lock', [], null);
      assert.equal(before, null);
      assert.equal(r.run(npc, transition, 'terminal'), 0);
      const entry = r.world.ports.persistent.find(e => e.address.key === JSON.stringify(['campaign-state', 'delivery']));
      const terminal = JSON.parse(entry.value);
      assert.equal(terminal.status, status); assert.equal(terminal.stageRef, null);
      assert.equal(r.campaigns.transition(r.action(r.context(npc), transition), r.context(npc), 'terminal', 'decision'), 0);
      assert.equal(r.run(npc, transition, 'fresh-terminal'), 1);
      assert.equal(r.run('recruiter', 'accept', 'cooldown'), 1);
      r.world.advance(1000);
      assert.equal(r.run('recruiter', 'accept', 'repeat'), 0);
      const repeated = JSON.parse(r.world.ports.persistent.find(e => e.address.key === JSON.stringify(['campaign-state', 'delivery'])).value);
      assert.notEqual(repeated.instanceId, terminal.instanceId); assert.equal(repeated.status, 'active');
      assert.equal(r.campaigns.transition(r.action(r.context(npc), transition), r.context(npc), 'terminal', 'decision'), 0);
      assert.equal(r.world.ports.players[0].credits, 100); assert.equal(r.world.ports.players[0].inventory['5'], 3);
      assert.equal(r.world.ports.players[1].credits, 100); assert.equal(r.world.ports.players[1].inventory['5'], 3);
    }
  });
  it('hands off recruiter/trader/commander progress across modules, isolates players and keeps replay inert', () => {
    const { dialogues, scenario } = fixture(), simulator = new DialogueSimulator(dialogues, scenario);
    simulator.execute({ kind: 'enter', actor: 'old', dialogueRef: 'dialogue-recruiter', invocationId: 'old-never-executed' });
    assert.equal(execute(simulator, 'Alice-recruiter', 'recruiter', 'accept-a'), 0);
    const first = state(simulator).instanceId;
    assert.equal(execute(simulator, 'Alice-trader', 'trader', 'deliver-a'), 0);
    assert.equal(execute(simulator, 'Alice-commander', 'commander', 'reward-a'), 0);
    assert.equal(state(simulator).status, 'complete'); assert.equal(state(simulator, 'Bob'), null);
    simulator.execute({ kind: 'replay', actor: 'Alice-commander', nodeId: 'root-commander' });
    assert.equal(simulator.inspect().ports.players[0].credits, 125);
    assert.equal(simulator.inspect().ports.players[0].inventory['5'], 0);
    assert.equal(simulator.inspect().ports.players[1].credits, 100);
    simulator.execute({ kind: 'advance', milliseconds: 1000 });
    simulator.play('old');
    assert.equal(simulator.inspect().trace.findLast(e => e.actor === 'old' && e.kind === 'action').result.code, 1);
    assert.equal(execute(simulator, 'Alice-recruiter', 'recruiter', 'new-accept-a'), 0);
    assert.notEqual(state(simulator).instanceId, first);
    simulator.execute({ kind: 'replay', actor: 'Alice-trader', nodeId: 'root-trader' });
    assert.equal(state(simulator).stageRef, 'delivery');
    assert.equal(execute(simulator, 'Bob-recruiter', 'recruiter', 'accept-b'), 0);
    assert.notEqual(state(simulator, 'Bob').instanceId, state(simulator).instanceId);
  });

  it('retains durable fake progress across a fresh interpreter without reusing prior seeded instance identities', () => {
    const { dialogues, scenario } = fixture(), first = new DialogueSimulator(dialogues, scenario);
    execute(first, 'Alice-recruiter', 'recruiter', 'one'); execute(first, 'Alice-trader', 'trader', 'two');
    execute(first, 'Alice-commander', 'commander', 'three');
    const original = state(first).instanceId;
    const snapshot = { ...scenario, ports: first.inspect().ports, clock: scenario.clock + 1000 };
    const reopened = new DialogueSimulator(dialogues, snapshot);
    assert.equal(execute(reopened, 'Alice-recruiter', 'recruiter', 'after-reopen'), 0);
    assert.notEqual(state(reopened).instanceId, original);
    assert.equal(reopened.inspect().ports.players[0].credits, 125);
    assert.equal(reopened.inspect().ports.players[0].inventory['5'], 0);
  });

  it('preserves the same global player barrier after a partial effect even when inventory guards now fail', () => {
    const { dialogues, scenario } = fixture(), simulator = new DialogueSimulator(dialogues, scenario);
    assert.equal(execute(simulator, 'Alice-recruiter', 'recruiter', 'start'), 0);
    simulator.execute({ kind: 'inject', actor: 'Alice-trader', port: 'notification', mode: 'throw-after-write', enabled: true });
    execute(simulator, 'Alice-trader', 'trader', 'take');
    assert.equal(simulator.inspect().conversations['Alice-trader'].status, 'error');
    assert.equal(simulator.inspect().ports.players[0].inventory['5'], 0);
    assert.equal(state(simulator).stageRef, 'delivery');
    simulator.execute({ kind: 'inject', actor: 'Alice-trader', port: 'notification', mode: 'throw-after-write', enabled: false });
    simulator.execute({ kind: 'replay', actor: 'Alice-trader', nodeId: 'root-trader' });
    assert.equal(simulator.inspect().trace.at(-1).result.code, 'SIMULATION_RECONCILIATION_REQUIRED');
    execute(simulator, 'Alice-commander', 'commander', 'claim');
    assert.equal(simulator.inspect().trace.at(-1).result.code, 'SIMULATION_PLAYER_BUSY');
    assert.equal(execute(simulator, 'Bob-recruiter', 'recruiter', 'bob-start'), 0);
  });

  it('keeps rule changes behind an explicit migration barrier while allowing translated labels', () => {
    const { dialogues, scenario } = fixture(), original = new DialogueSimulator(dialogues, scenario);
    execute(original, 'Alice-recruiter', 'recruiter', 'original');
    const snapshot = { ...scenario, ports: original.inspect().ports };
    const renamed = structuredClone(dialogues); renamed['dialogue-trader'].campaigns.campaigns[0].definition.objectives[0].name = 'Translated';
    assert.equal(execute(new DialogueSimulator(renamed, snapshot), 'Alice-trader', 'trader', 'renamed'), 0);
    const changed = structuredClone(dialogues); changed['dialogue-trader'].campaigns.campaigns[0].definition.objectives[0].count = 2;
    const modified = new DialogueSimulator(changed, snapshot);
    assert.throws(() => modified.execute({ kind: 'enter', actor: 'Alice-trader', dialogueRef: 'dialogue-trader', invocationId: 'changed' }), /RULE_MIGRATION_REQUIRED/);
    assert.deepEqual(modified.inspect().ports, snapshot.ports);
  });

  it('rejects corrupt attachment records, duplicate invocations and foreign deployed NPC definitions before effects', () => {
    const { world, campaigns, context, action } = runtime(), ctx = context('recruiter');
    assert.throws(() => campaigns.attach({ ...ctx, actor: { ...ctx.actor, npcDefinitionId: 'foreign' } }, 'wrong'), /ACTOR_OWNER/);
    world.ports.npcs[0].definitionId = 'foreign';
    assert.throws(() => campaigns.attach(ctx, 'wrong-native'), /ACTOR_OWNER/); world.ports.npcs[0].definitionId = 'recruiter';
    campaigns.attach(ctx, 'once');
    const before = structuredClone(world.ports);
    assert.throws(() => campaigns.attach(ctx, 'once'), /DUPLICATE_INVOCATION/); assert.deepEqual(world.ports, before);
    assert.throws(() => campaigns.transition(action(ctx, 'accept'), ctx, 'missing', 'choice'), /ATTACHMENT_REQUIRED/);
    const binding = world.ports.persistent.find(e => e.address.key === JSON.stringify(['campaign-binding', 'delivery', 'once']));
    for (const value of [42, 'not json']) {
      binding.value = value;
      assert.throws(() => campaigns.transition(action(ctx, 'accept'), ctx, 'once', 'choice'), /CAMPAIGN_DATA_REQUIRED/);
      assert.equal(world.ports.players[0].credits, 100);
    }
  });

  it('shares typed reputation reads and confirms optional item/credit rewards only with their durable fake receipt', () => {
    const r = runtime();
    for (const npc of ['recruiter', 'trader', 'commander']) {
      const reward = r.context(npc).ir.campaigns.campaigns[0].definition.rewards[0];
      reward.typeId = 6; reward.count = 2; reward.reputationNpcRef = 'trader'; reward.reputationDelta = 3;
    }
    r.world.write(r.context('commander'), r.world.address(r.context('commander'), 'reputation', 'trader'), 5);
    assert.equal(r.run('recruiter', 'accept', 'start'), 0); assert.equal(r.run('trader', 'handover', 'take'), 0);
    assert.equal(r.run('commander', 'claim-reward', 'reward'), 0);
    assert.equal(r.world.ports.players[0].inventory['6'], 2); assert.equal(r.world.ports.players[0].credits, 125);
    assert.equal(r.world.read({ kind: 'reputation', npcId: 'trader' }, r.context('recruiter')), 8);
    assert.equal(r.world.read({ kind: 'reputation', npcId: 'commander' }, r.context('commander')), 0);
    assert.equal(r.campaigns.transition(r.action(r.context('commander'), 'claim-reward'), r.context('commander'), 'reward', 'same'), 0);
    assert.equal(r.world.ports.players[0].inventory['6'], 2);
  });

  it('keeps SQL-only admission errors retryable and refuses unavailable catalog or credits before any owned game effect', () => {
    const r = runtime(); r.run('recruiter', 'accept', 'start');
    r.world.ports.catalog.blockIds = [];
    r.campaigns.attach(r.context('trader'), 'take');
    assert.throws(() => r.campaigns.transition(r.action(r.context('trader'), 'handover'), r.context('trader'), 'take', 'one'), /CATALOG_BLOCK_UNAVAILABLE/);
    assert.equal(r.world.ports.players[0].inventory['5'], 3);
    assert.equal(r.world.stored(r.context('trader'), 'journal-lock', [], null), null);
    r.world.ports.catalog.blockIds = [5, 6];
    assert.equal(r.campaigns.transition(r.action(r.context('trader'), 'handover'), r.context('trader'), 'take', 'one'), 0);
    r.world.inject('Alice-commander', 'credits', 'refuse', true);
    r.campaigns.attach(r.context('commander'), 'refused-credit');
    assert.throws(() => r.campaigns.transition(r.action(r.context('commander'), 'claim-reward'), r.context('commander'), 'refused-credit', 'two'), /CREDITS_UNAVAILABLE/);
    assert.equal(r.world.stored(r.context('commander'), 'journal-lock', [], null), null);
    r.world.inject('Alice-commander', 'credits', 'refuse', false);
    assert.equal(r.campaigns.transition(r.action(r.context('commander'), 'claim-reward'), r.context('commander'), 'refused-credit', 'two'), 0);
  });

  it('rejects a missing journal receipt instead of treating retained history as proof of a committed effect', () => {
    const r = runtime(); assert.equal(r.run('recruiter', 'accept', 'start'), 0);
    r.world.ports.persistent = r.world.ports.persistent.filter(e => !e.address.key.startsWith('["journal",'));
    assert.throws(() => r.campaigns.transition(r.action(r.context('recruiter'), 'accept'), r.context('recruiter'), 'start', 'choice'), /RECEIPT_CONFLICT/);
    assert.equal(r.world.ports.players[0].credits, 100); assert.equal(r.world.ports.players[0].inventory['5'], 3);
  });

  it('distinguishes a confirmed unchanged capacity refusal from partial delivery, external interference and lost state CAS', () => {
    for (const fault of ['capacity', 'withdrawal', 'mixed', 'credits-race', 'quantity-race', 'cas', 'credit-write', 'none']) {
      const r = runtime();
      for (const npc of ['recruiter', 'trader', 'commander']) {
        const rules = r.context(npc).ir.campaigns.campaigns[0].definition, reward = rules.rewards[0];
        reward.typeId = 6; reward.count = 2;
        if (fault === 'mixed') {
          rules.transitions.find(t => t.id === 'handover').rewardRef = reward.id;
          rules.transitions.find(t => t.id === 'claim-reward').rewardRef = null;
        }
      }
      r.run('recruiter', 'accept', 'start');
      const inventoryChange = r.world.changeInventory.bind(r.world), creditChange = r.world.credits.bind(r.world);
      r.world.changeInventory = (ctx, type, delta) => {
        if (fault === 'withdrawal' && delta < 0) r.world.ports.players[0].inventory[String(type)] = 0;
        if (delta > 0) {
          if (['capacity', 'mixed'].includes(fault)) r.world.ports.players[0].inventoryFull = true;
          if (fault === 'credits-race') { r.world.ports.players[0].credits++; return false; }
          if (fault === 'quantity-race') { r.world.ports.players[0].inventory[String(type)] = 1; return false; }
        }
        const result = inventoryChange(ctx, type, delta);
        if (fault === 'cas' && delta < 0) {
          const state = r.world.ports.persistent.find(e => e.address.key === JSON.stringify(['campaign-state', 'delivery']));
          state.value = JSON.stringify({ ...JSON.parse(state.value), revision: 1 });
        }
        return result;
      };
      r.world.credits = (ctx, delta) => fault === 'credit-write' ? false : creditChange(ctx, delta);
      const failure = fault === 'withdrawal' ? /WITHDRAWAL_UNCONFIRMED/ : fault === 'cas' ? /CAS_LOST/
        : fault === 'credit-write' ? /CREDIT_UNCONFIRMED/ : /DELIVERY_UNCONFIRMED/;
      if (['withdrawal', 'mixed', 'cas'].includes(fault)) {
        assert.throws(() => r.run('trader', 'handover', 'take'), failure);
        assert.equal(r.world.ports.players[0].inventory['5'], 0);
      } else {
        assert.equal(r.run('trader', 'handover', 'take'), 0);
        if (fault === 'capacity') {
          assert.equal(r.run('commander', 'claim-reward', 'reward'), 1);
          assert.equal(r.world.ports.players[0].credits, 100);
          assert.equal(r.world.ports.players[0].inventory['6'], undefined);
          assert.equal(r.world.stored(r.context('commander'), 'journal-lock', [], null), null);
          continue;
        }
        if (fault === 'none') {
          assert.equal(r.run('commander', 'claim-reward', 'reward'), 0);
          assert.equal(r.world.ports.players[0].credits, 125);
          assert.equal(r.world.ports.players[0].inventory['6'], 2);
          assert.equal(r.world.stored(r.context('commander'), 'journal-lock', [], null), null);
          continue;
        }
        assert.throws(() => r.run('commander', 'claim-reward', 'reward'), failure);
      }
      const lock = r.world.stored(r.context('commander'), 'journal-lock', [], null);
      assert.equal(typeof lock, 'string');
      assert.equal(r.world.stored(r.context('commander'), 'journal', [lock, 'status'], null), 'reconciliation_required');
      assert.equal(r.world.ports.players[1].credits, 100); assert.equal(r.world.ports.players[1].inventory['5'], 3);
    }
  });

  it('observes held items and credits without treating them as item withdrawals', () => {
    const r = runtime();
    for (const npc of ['recruiter', 'trader', 'commander']) {
      const rules = r.context(npc).ir.campaigns.campaigns[0].definition;
      rules.objectives[0].kind = 'hold-items';
      rules.objectives.push({ id: 'credit-reserve', name: 'Reserve', kind: 'credits', stageRef: 'delivery', amount: 100 });
      rules.transitions.find(t => t.id === 'handover').objectiveRefs.push('credit-reserve');
    }
    assert.equal(r.run('recruiter', 'accept', 'start'), 0);
    r.world.ports.players[0].credits = 99;
    assert.equal(r.run('trader', 'handover', 'low-credit'), 1);
    assert.equal(r.world.ports.players[0].inventory['5'], 3);
    r.world.ports.players[0].credits = 100;
    assert.equal(r.run('trader', 'handover', 'handover'), 0);
    assert.equal(r.world.ports.players[0].inventory['5'], 3);
    assert.equal(r.world.ports.players[0].credits, 100);
    assert.equal(r.run('commander', 'claim-reward', 'reward'), 0);
    assert.equal(r.world.ports.players[0].inventory['5'], 3);
    assert.equal(r.world.ports.players[0].credits, 125);
  });
});
