/** @fileoverview Executed five-family reuse matrix; isolated fake ports, never a native/live qualification claim. */
import assert from 'node:assert/strict';
import { createNpcProject, projectDialogueIR, serializeNpcProject, validateNpcProject } from '../src/project/NpcProject.js';
import { appendProjectNpc } from '../src/project/ProjectCreation.js';
import { appendProjectService, attachProjectService } from '../src/project/ServiceCreation.js';
import { resolveProjectServiceEntry } from '../src/project/ServiceProject.js';
import { compileProjectPackage } from '../src/project/ProjectPackage.js';
import { DialogueSimulator } from '../src/simulation/DialogueSimulator.js';
import type { ServiceKind } from '../src/project/ServiceModule.js';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { simulationActor, simulationFixture, simulationNpc } from './simulation-fixtures.js';

function fixture(family: ServiceKind) {
  let sequence = 0; const allocate = () => 'matrix-' + ++sequence;
  const campaign = family === 'delivery' || family === 'reward-claim';
  let project: any = campaign ? campaignProjectFixture() : createNpcProject('Reuse matrix', campaignProjectFixture().semantics.targets, allocate);
  const results = family === 'recruitment' ? { 0: 'Hired', '-2': 'Full', '-3': 'Wrong faction' }
    : family === 'toll' ? { 0: 'Confirmed', 1: 'Already active', '-1': 'Refused', '-2': 'Poor', 2: 'Confirm explicitly' }
      : { 0: 'Committed', 1: 'Refused' };
  const bindings = family === 'recruitment' ? {} : family === 'merchant'
    ? { shopId: 'ore', typeId: 5, count: 1, price: { parameter: 'price' }, cooldownId: 'wait', cooldownMs: 1000 }
    : family === 'toll' ? { price: { parameter: 'price' }, x: 1, y: 2, z: 3, active: true }
      : { questId: 'delivery-quest', transitionId: family === 'delivery' ? 'handover' : 'claim-reward' };
  project = appendProjectService(project, { id: 'reused-module', name: 'Shared definition', version: '1.0.0', service: family,
    keyScope: family === 'merchant' ? 'instance' : 'none', bindings }).project;
  const rows: any[] = [];
  for (const [moduleId, price] of [['service_a', 25], ['service_b', 40]] as const) {
    const created = appendProjectNpc(project, { name: 'Same displayed NPC name', dialogueName: 'Same dialogue label', text: 'Choose',
      scope: { projectId: campaign ? 'campaign' : 'service_matrix', moduleId } }, allocate);
    project = created.project;
    if (campaign) {
      const transition = project.semantics.quests[0].definition.transitions.find((row: any) => row.id === bindings.transitionId);
      transition.npcRefs.push(created.npcId);
    }
    const attached = attachProjectService(project, { name: 'Same instance label', moduleRef: 'reused-module', dialogueRef: created.dialogueId,
      ownerNodeRef: project.semantics.dialogues.find((row: any) => row.id === created.dialogueId).rootNodeRef,
      namespaceRef: created.namespaceId, parameters: family === 'merchant' || family === 'toll' ? { price } : {},
      label: 'Use', text: 'Service', results, confirmationLabel: family === 'toll' ? 'Continue' : '', enablePersistence: true }, allocate);
    project = attached.project; rows.push({ ...created, project: undefined, ...attached, price });
    delete rows.at(-1).project;
  }
  const dialogues: any = {}, owners: any = {}, scenario: any = simulationFixture();
  scenario.dialogueRef = rows[0].dialogueId; scenario.actors = {}; scenario.ports.npcs = []; scenario.ports.structures = [];
  scenario.ports.players.forEach((player: any) => { player.inventory['5'] = 3; });
  for (const npc of project.semantics.npcs) {
    const dialogueRef = npc.dialogueRefs[0], projected = projectDialogueIR(project, dialogueRef);
    assert.deepEqual(projected.diagnostics, []); dialogues[dialogueRef] = projected.ir; owners[dialogueRef] = npc.id;
    for (const [player, id] of [['Alice', 11], ['Bob', 12]] as const) scenario.actors[player + '-' + npc.id] = {
      ...simulationActor('ENTITY_PLAYERSTATE_' + player, id, 'deployed-' + npc.id), npcDefinitionId: npc.id };
    scenario.ports.npcs.push({ ...simulationNpc(scenario.actors['Alice-' + npc.id]), structureId: 'structure-' + npc.id });
    scenario.ports.structures.push({ worldId: 'isolated-save', id: 'structure-' + npc.id,
      blocks: [{ x: 1, y: 2, z: 3, active: false, activatable: true }] });
  }
  if (family === 'merchant') for (const row of rows) {
    const action: any = resolveProjectServiceEntry(project, project.semantics.nodes.find((node: any) => node.id === row.nodeId)).action;
    assert.equal(action.price, row.price); assert.match(action.shopId, new RegExp('^service:' + row.instanceId.length + ':' + row.instanceId + ':ore$'));
    scenario.ports.persistent.push({ address: { worldId: 'isolated-save', projectId: 'service_matrix', moduleId: 'project_shared',
      owner: { scope: 'world' }, key: JSON.stringify(['stock', action.shopId, 5]) }, value: 2 });
  }
  assert.deepEqual(validateNpcProject(project), []);
  assert.deepEqual(project.semantics.moduleInstances.map((row: any) => [row.moduleRef, row.version]), [['reused-module', '1.0.0'], ['reused-module', '1.0.0']]);
  assert.notEqual(rows[0].instanceId, rows[1].instanceId); assert.notEqual(rows[0].nodeId, rows[1].nodeId);
  const before = serializeNpcProject(project), packed = compileProjectPackage(project, rows[0].dialogueId);
  assert.deepEqual(packed.diagnostics, []); assert.ok(packed.package);
  assert.equal(serializeNpcProject(project), before);
  const simulator = new DialogueSimulator(dialogues, scenario, {}, owners);
  const result = (actor: string): number => (simulator.inspect().trace.findLast(row => row.actor === actor && row.kind === 'action')!.result as any).code;
  const enter = (actor: string, dialogueRef: string, invocation: string) => {
    simulator.execute({ kind: 'enter', actor, dialogueRef, invocationId: invocation }); simulator.play(actor);
  };
  const run = (player: string, index: number, invocation: string): number => {
    const row = rows[index], actor = player + '-' + row.npcId;
    enter(actor, row.dialogueId, invocation); simulator.execute({ kind: 'choose', actor, index: 0 }); simulator.play(actor);
    if (family === 'toll' && result(actor) === 2) {
      simulator.execute({ kind: 'observe-block', actor, x: 1, y: 2, z: 3, active: true });
      simulator.execute({ kind: 'choose', actor, index: 0 }); simulator.play(actor);
    }
    return result(actor);
  };
  const replay = (player: string, index: number) => {
    const row = rows[index], actor = player + '-' + row.npcId, ports = simulator.inspect().ports;
    simulator.execute({ kind: 'replay', actor, nodeId: row.nodeId }); simulator.play(actor);
    assert.deepEqual(simulator.inspect().ports, ports, 'a repeated bound callback cannot duplicate the economic/native effect');
  };
  const prepare = (player: string) => {
    enter(player + '-recruiter', 'dialogue-recruiter', 'accept-' + player);
    assert.equal(result(player + '-recruiter'), 0);
    if (family === 'reward-claim') {
      enter(player + '-trader', 'dialogue-trader', 'delivery-' + player);
      assert.equal(result(player + '-trader'), 0);
    }
  };
  return { project, rows, simulator, run, replay, prepare };
}

describe('Executed reusable services across two NPCs and two players', () => {
  it('recruits each concrete NPC independently despite identical display names and refuses a repeated hire', () => {
    const f = fixture('recruitment'); assert.equal(f.run('Alice', 0, 'hire-a'), 0); f.replay('Alice', 0);
    assert.deepEqual(f.simulator.inspect().ports.players[1].crew, []);
    assert.equal(f.run('Alice', 1, 'hire-b'), 0); assert.equal(f.run('Bob', 0, 'hire-bob-a'), 0); assert.equal(f.run('Bob', 1, 'hire-bob-b'), 0);
    assert.equal(f.run('Alice', 0, 'already-hired'), -2);
    for (const player of f.simulator.inspect().ports.players) {
      assert.deepEqual(player.crew, f.rows.map(row => 'deployed-' + row.npcId)); assert.equal(player.credits, 100); assert.equal(player.inventory['5'], 3);
    }
  });

  it('keeps merchant instance stocks, local prices and cooldowns separate while both players share each stock', () => {
    const f = fixture('merchant'); assert.equal(f.run('Alice', 0, 'buy-a'), 0); f.replay('Alice', 0);
    assert.equal(f.simulator.inspect().ports.players[1].credits, 100);
    assert.equal(f.run('Alice', 0, 'cooldown-a'), 1); assert.equal(f.run('Alice', 1, 'buy-b'), 0);
    assert.equal(f.run('Bob', 0, 'bob-a'), 0); assert.equal(f.run('Bob', 1, 'bob-b'), 0); f.replay('Bob', 1);
    for (const player of f.simulator.inspect().ports.players) { assert.equal(player.credits, 35); assert.equal(player.inventory['5'], 5); }
    const stock = f.simulator.inspect().ports.persistent.filter(row => row.address.key.startsWith('["stock",'));
    assert.equal(stock.length, 2); assert.notEqual(stock[0].address.key, stock[1].address.key); assert.deepEqual(stock.map(row => row.value), [0, 0]);
  });

  it('charges only the acting player and confirms distinct NPC-affinity structures without recharging active doors', () => {
    const f = fixture('toll'); assert.equal(f.run('Alice', 0, 'door-a'), 0); f.replay('Alice', 0);
    assert.equal(f.simulator.inspect().ports.players[1].credits, 100);
    assert.equal(f.run('Bob', 0, 'already-a'), 1); assert.equal(f.run('Bob', 1, 'door-b'), 0); f.replay('Bob', 1);
    assert.equal(f.run('Alice', 1, 'already-b'), 1);
    assert.deepEqual(f.simulator.inspect().ports.players.map(row => row.credits), [75, 60]);
    assert.deepEqual(f.simulator.inspect().ports.structures.map(row => row.blocks[0].active), [true, true]);
    assert.deepEqual(f.simulator.inspect().ports.players.map(row => row.inventory['5']), [3, 3]);
  });

  it('delivers once per player through either authorized NPC, preserving deliberate shared quest progress', () => {
    const f = fixture('delivery'); f.prepare('Alice'); f.prepare('Bob');
    assert.equal(f.run('Alice', 0, 'deliver-a'), 0); f.replay('Alice', 0);
    assert.equal(f.simulator.inspect().ports.players[1].inventory['5'], 3);
    const receipts = () => f.simulator.inspect().ports.persistent.filter(row => row.address.key.startsWith('["campaign-receipts",'));
    const aliceReceipt = receipts(); assert.equal(f.run('Alice', 1, 'duplicate-other-npc'), 0); assert.deepEqual(receipts(), aliceReceipt);
    assert.equal(f.run('Bob', 1, 'deliver-b'), 0); f.replay('Bob', 1);
    const bothReceipts = receipts(); assert.equal(f.run('Bob', 0, 'bob-duplicate'), 0); assert.deepEqual(receipts(), bothReceipts);
    assert.deepEqual(f.simulator.inspect().ports.players.map(row => row.inventory['5']), [0, 0]);
    assert.deepEqual(f.simulator.inspect().ports.players.map(row => row.credits), [100, 100]);
  });

  it('claims the central reward once per player across either NPC without creating a second reward identity', () => {
    const f = fixture('reward-claim'); f.prepare('Alice'); f.prepare('Bob');
    assert.equal(f.run('Alice', 0, 'claim-a'), 0); f.replay('Alice', 0);
    assert.equal(f.simulator.inspect().ports.players[1].credits, 100);
    // The canonical campaign receipt is player/occurrence/transition scoped:
    // another authorized NPC returns recorded success, not a new grant/refusal.
    const receipts = () => f.simulator.inspect().ports.persistent.filter(row => row.address.key.startsWith('["campaign-receipts",'));
    const aliceReceipt = receipts(); assert.equal(f.run('Alice', 1, 'duplicate-reward'), 0); assert.deepEqual(receipts(), aliceReceipt);
    assert.equal(f.run('Bob', 1, 'claim-b'), 0); f.replay('Bob', 1);
    const bothReceipts = receipts(); assert.equal(f.run('Bob', 0, 'bob-duplicate-reward'), 0); assert.deepEqual(receipts(), bothReceipts);
    assert.deepEqual(f.simulator.inspect().ports.players.map(row => row.credits), [125, 125]);
    assert.deepEqual(f.simulator.inspect().ports.players.map(row => row.inventory['5']), [0, 0]);
  });
});
