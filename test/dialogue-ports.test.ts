import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { compileDialogue, type DialogueIR, type DialogueRuntimePorts, type DialogueActorContext,
  type DialoguePersistenceAddress, type DialoguePersistentValue, type DialoguePersistenceEntry } from '../src/index.js';

// Host-boundary contract doubles only: not native save/DB/effect qualification
// and not a simulation interpreter. All state belongs to this one fixture.
function host() {
  const inventories = new Map<string, number>(), credits = new Map<string, number>();
  const data = new Map<string, DialoguePersistentValue>();
  const actorKey = (actor: DialogueActorContext) => JSON.stringify([actor.worldId, actor.playerId]);
  const inventoryKey = (actor: DialogueActorContext, block: number) => actorKey(actor) + ':' + block;
  const addressKey = (address: DialoguePersistenceAddress) => JSON.stringify([address.worldId, address.projectId,
    address.moduleId, address.owner.scope, address.owner.scope === 'world' ? null
      : address.owner.scope === 'npc' ? address.owner.npcId : address.owner.playerId, address.key]);
  const entry = (address: DialoguePersistenceAddress): DialoguePersistenceEntry => data.has(addressKey(address))
    ? { found: true, value: data.get(addressKey(address))! } : { found: false };
  const calls: string[] = [];
  const ports: DialogueRuntimePorts = {
    clock: { epochMs: () => 1790800000000, monotonicMs: () => 2500 },
    identities: { profile: 'playerstate-name/v1', resolve: async actor => ({ status: 'available', value: { ...actor } }) },
    inventory: {
      quantity: async (actor, block) => ({ status: 'available', value: inventories.get(inventoryKey(actor, block)) ?? 0 }),
      change: async (actor, request) => {
        calls.push(request.operationId);
        const key = inventoryKey(actor, request.blockId), value = (inventories.get(key) ?? 0) + request.delta;
        if (value < 0) return { status: 'refused', reason: 'Insufficient blocks' };
        inventories.set(key, value); return { status: 'applied', value };
      },
    },
    credits: {
      balance: async actor => ({ status: 'available', value: credits.get(actorKey(actor)) ?? 0 }),
      change: async (actor, request) => {
        calls.push(request.operationId);
        const key = actorKey(actor), value = (credits.get(key) ?? 0) + request.delta;
        if (value < 0) return { status: 'refused', reason: 'Insufficient credits' };
        credits.set(key, value); return { status: 'applied', value };
      },
    },
    persistence: {
      read: async address => ({ status: 'available', value: entry(address) }),
      write: async (address, value, operation) => {
        calls.push(operation.operationId); data.set(addressKey(address), value);
        return { status: 'applied', value: entry(address) };
      },
      remove: async (address, operation) => {
        calls.push(operation.operationId); data.delete(addressKey(address));
        return { status: 'applied', value: entry(address) };
      },
    },
    gravity: { request: async (actor, active) => {
      calls.push(JSON.stringify([actor, active])); return { code: 0, status: 'pending' };
    } },
  };
  return { ports, calls };
}

const alice: DialogueActorContext = { worldId: 'save/a', npcId: 'npc/a', playerId: 'ENTITY_PLAYERSTATE_Alice' };
const bob: DialogueActorContext = { ...alice, playerId: 'ENTITY_PLAYERSTATE_Bob' };

describe('Host-owned runtime port contracts', () => {
  it('keeps actors, worlds and independent host lifetimes separate without treating queued effects as complete', async () => {
    const first = host(), second = host();
    assert.equal(first.ports.clock.epochMs(), 1790800000000);
    assert.equal(first.ports.clock.monotonicMs(), 2500);
    assert.equal(first.ports.identities.profile, 'playerstate-name/v1');
    assert.deepEqual(await first.ports.identities.resolve(alice), { status: 'available', value: alice });
    assert.deepEqual(await first.ports.credits.change(alice, { operationId: 'credit/a', delta: 100 }), { status: 'applied', value: 100 });
    assert.deepEqual(await first.ports.credits.change(alice, { operationId: 'credit/b', delta: -40 }), { status: 'applied', value: 60 });
    assert.deepEqual(await first.ports.credits.change(alice, { operationId: 'credit/c', delta: -61 }), { status: 'refused', reason: 'Insufficient credits' });
    assert.deepEqual(await first.ports.credits.balance(alice), { status: 'available', value: 60 });
    assert.deepEqual(await first.ports.inventory.change(alice, { operationId: 'item/a', blockId: 5, delta: 3 }), { status: 'applied', value: 3 });
    assert.deepEqual(await first.ports.inventory.change(alice, { operationId: 'item/b', blockId: 5, delta: -2 }), { status: 'applied', value: 1 });
    assert.deepEqual(await first.ports.inventory.change(alice, { operationId: 'item/c', blockId: 5, delta: -2 }), { status: 'refused', reason: 'Insufficient blocks' });
    assert.deepEqual(await first.ports.inventory.quantity(alice, 5), { status: 'available', value: 1 });
    assert.deepEqual(await first.ports.inventory.quantity(alice, 6), { status: 'available', value: 0 });
    for (const actor of [bob, { ...alice, worldId: 'save/b' }]) {
      assert.deepEqual(await first.ports.credits.balance(actor), { status: 'available', value: 0 });
      assert.deepEqual(await first.ports.inventory.quantity(actor, 5), { status: 'available', value: 0 });
    }
    const otherNpc = { ...alice, npcId: 'npc/b' };
    assert.deepEqual(await first.ports.credits.balance(otherNpc), { status: 'available', value: 60 });
    assert.deepEqual(await first.ports.inventory.quantity(otherNpc, 5), { status: 'available', value: 1 });
    assert.deepEqual(await second.ports.credits.balance(alice), { status: 'available', value: 0 });
    assert.deepEqual(await second.ports.inventory.quantity(alice, 5), { status: 'available', value: 0 });
    for (const active of [true, false]) assert.deepEqual(await first.ports.gravity!.request(alice, active), { code: 0, status: 'pending' });
    assert.equal(first.calls.length, 8);
    assert.deepEqual(second.calls, []);
  });

  it('distinguishes missing data from NULL and isolates every explicit persistence address component', async () => {
    const { ports } = host();
    const address: DialoguePersistenceAddress = { worldId: alice.worldId, projectId: 'quest', moduleId: 'delivery',
      owner: { scope: 'player', playerId: alice.playerId }, key: 'stage' };
    assert.deepEqual(await ports.persistence.read(address), { status: 'available', value: { found: false } });
    const before = JSON.stringify(address);
    assert.deepEqual(await ports.persistence.write(address, null, { operationId: 'null' }), { status: 'applied', value: { found: true, value: null } });
    assert.deepEqual(await ports.persistence.read(address), { status: 'available', value: { found: true, value: null } });
    for (const other of [{ ...address, worldId: 'save/b' }, { ...address, projectId: 'other' }, { ...address, moduleId: 'other' },
      { ...address, key: 'other' }, { ...address, owner: { scope: 'player' as const, playerId: bob.playerId } },
      { ...address, owner: { scope: 'npc' as const, npcId: alice.npcId } },
      { ...address, owner: { scope: 'npc' as const, npcId: 'npc/b' } }, { ...address, owner: { scope: 'world' as const } }]) {
      assert.deepEqual(await ports.persistence.read(other), { status: 'available', value: { found: false } });
      assert.deepEqual(await ports.persistence.write(other, 2, { operationId: 'scoped' }), { status: 'applied', value: { found: true, value: 2 } });
      assert.deepEqual(await ports.persistence.read(other), { status: 'available', value: { found: true, value: 2 } });
      assert.deepEqual(await ports.persistence.read(address), { status: 'available', value: { found: true, value: null } });
    }
    for (const value of [false, true, 0, 3, '', 'delivery']) {
      assert.deepEqual(await ports.persistence.write(address, value, { operationId: 'value' }), { status: 'applied', value: { found: true, value } });
    }
    assert.deepEqual(await ports.persistence.remove(address, { operationId: 'remove' }), { status: 'applied', value: { found: false } });
    assert.deepEqual(await ports.persistence.remove(address, { operationId: 'remove-again' }), { status: 'applied', value: { found: false } });
    assert.equal(JSON.stringify(address), before);
  });

  it('compiles without consulting any host port, even with failing host implementations present', async () => {
    const { ports, calls } = host();
    ports.identities.resolve = async () => ({ status: 'unavailable', reason: 'Identity offline' });
    ports.credits.balance = async () => ({ status: 'unavailable', reason: 'Player offline' });
    ports.credits.change = async () => ({ status: 'indeterminate', reason: 'Lost acknowledgement' });
    assert.deepEqual(await ports.identities.resolve(alice), { status: 'unavailable', reason: 'Identity offline' });
    assert.deepEqual(await ports.credits.balance(alice), { status: 'unavailable', reason: 'Player offline' });
    assert.deepEqual(await ports.credits.change(alice, { operationId: 'unknown', delta: -1 }), { status: 'indeterminate', reason: 'Lost acknowledgement' });
    const ir: DialogueIR = { version: 1, name: 'pure', root: 'root', nodes: [{ id: 'root', kind: 'text', text: 'Hi', duration: 0, choices: [] }] };
    const result = compileDialogue(ir);
    assert.deepEqual(result.diagnostics, []);
    assert.match(result.lua!, /dialogObject:format\("Hi"\)/);
    assert.deepEqual(compileDialogue(ir), result);
    assert.deepEqual(calls, []);
  });

  it('strictly checks positive host implementations and rejects unsafe public type combinations', function () {
    this.timeout(30000);
    const root = fileURLToPath(new URL('..', import.meta.url));
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-runtime-port-types-'));
    try {
      const fixture = join(scratch, 'ports.mts');
      // Compile only. @ts-expect-error must fail if a negative case becomes legal;
      // the fixture itself is never executed and contains no any/assertion cast.
      writeFileSync(fixture, `import { compileDialogue, type DialogueIR, type DialogueRuntimePorts,
        type DialogueActorContext, type DialogueIdentityPort, type DialogueDataOwner, type DialoguePortRead,
        type DialoguePersistentValue, type DialoguePersistenceEntry,
        type DialogueMutationObservation, type DialogueGravityRequestResult } from ${JSON.stringify(join(root, 'src/index.js'))};
        import ${JSON.stringify(join(root, 'test/dialogue-ports.test.js'))};
        declare const ports: DialogueRuntimePorts, ir: DialogueIR, actor: DialogueActorContext;
        const pending: DialogueGravityRequestResult = {code:0,status:'pending'};
        const unchanged: DialogueGravityRequestResult = {code:1,status:'unchanged'};
        const refused: DialogueGravityRequestResult = {code:-1,status:'refused'};
        const unknown: DialogueMutationObservation<number> = {status:'indeterminate',reason:'Lost acknowledgement'};
        const queued: DialogueMutationObservation<number> = {status:'pending',reason:'Queued'};
        const absent: DialoguePersistenceEntry = {found:false};
        const storedNull: DialoguePersistenceEntry = {found:true,value:null};
        const world: DialogueDataOwner = {scope:'world'};
        // @ts-expect-error world owners cannot carry a player key
        const mixedOwner: DialogueDataOwner = {scope:'world',playerId:'Alice'};
        // @ts-expect-error player ownership needs its explicit key
        const missingOwner: DialogueDataOwner = {scope:'player'};
        // @ts-expect-error reads are observations, not bare balances
        const bareRead: DialoguePortRead<number> = 0;
        // @ts-expect-error unavailable is not an available zero balance
        const silentZero: DialoguePortRead<number> = {status:'unavailable',value:0};
        // @ts-expect-error applied observations require their observed value
        const missingReceipt: DialogueMutationObservation<number> = {status:'applied'};
        // @ts-expect-error pending is not an applied observation
        const fabricatedReceipt: DialogueMutationObservation<number> = {status:'pending',value:1};
        // @ts-expect-error request code zero cannot imply completion
        const completed: DialogueGravityRequestResult = {code:0,status:'unchanged'};
        // @ts-expect-error native integer action results are not booleans
        const booleanResult: DialogueGravityRequestResult = {code:true,status:'pending'};
        // @ts-expect-error core persistent scalar values are not arbitrary source objects
        const objectValue: DialoguePersistentValue = {source:'os.exit()'};
        // @ts-expect-error missing data is not a stored NULL
        const conflated: DialoguePersistenceEntry = {found:false,value:null};
        // @ts-expect-error host contexts are readonly
        actor.worldId = 'another-save';
        // @ts-expect-error name-based profile is not an immutable UUID guarantee
        const renamedIdentity: DialogueIdentityPort = {profile:'account-uuid/v1',resolve:ports.identities.resolve};
        // @ts-expect-error no imported Lua execution boundary
        ports.executeLua('os.exit()');
        // @ts-expect-error no raw SQL boundary
        ports.persistence.executeSql('DROP SCHEMA PUBLIC');
        // @ts-expect-error required ports cannot be omitted
        const incomplete: DialogueRuntimePorts = {clock:ports.clock};
        // @ts-expect-error compiler cannot receive execution ports
        compileDialogue(ir, ports);
      `);
      const result = spawnSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict',
        '--skipLibCheck', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', fixture],
        { env: { ...process.env, NODE_V8_COVERAGE: '' }, encoding: 'utf8', timeout: 15000 });
      assert.equal(result.error, undefined);
      assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
