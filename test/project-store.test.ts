import assert from 'node:assert/strict';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { createProjectStore, PROJECT_DATABASE, PROJECT_DATABASE_VERSION } from '../ui/src/projectStore.js';
import { createNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';
import { campaignProjectFixture } from './campaign-fixtures.js';

const source = serializeNpcProject(createNpcProject('Store', { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'store-project'));
function decorated(factory, configure) {
  return { open(name, version) {
    const request = factory.open(name, version);
    request.addEventListener('success', () => configure(request.result));
    return request;
  } };
}

async function transaction(factory, stores, mode, action, version = PROJECT_DATABASE_VERSION, upgrade = null) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = factory.open(PROJECT_DATABASE, version);
    opening.onupgradeneeded = upgrade;
    opening.onsuccess = () => resolve(opening.result as unknown as IDBDatabase);
    opening.onerror = () => reject(opening.error);
  });
  try {
    return await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(stores, mode), requests = action(tx);
      tx.oncomplete = () => resolve(requests.map(request => request.result));
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

describe('Project IndexedDB host-event and write boundaries', () => {
  it('migrates version one without rewriting admitted, future or corrupt project envelopes', async () => {
    const factory = new IDBFactory(), record = { version: 1, projectId: 'store-project', revision: 7, current: source, history: [source] };
    const future = { version: 99, current: 'Retain these exact bytes' };
    await new Promise<void>((resolve, reject) => {
      const opening = factory.open(PROJECT_DATABASE, 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore('projects');
      opening.onerror = reject;
      opening.onsuccess = () => {
        const db = opening.result, tx = db.transaction('projects', 'readwrite');
        tx.objectStore('projects').put(record, 'store-project'); tx.objectStore('projects').put(future, 'future');
        tx.oncomplete = () => { db.close(); resolve(); };
      };
    });
    const store = createProjectStore(factory);
    assert.equal(await store.navigation(), undefined);
    assert.deepEqual(await store.read('store-project'), record);
    assert.deepEqual(await store.readRaw('future'), future);
    assert.deepEqual(await store.list(), [{ key: 'future', record: future }, { key: 'store-project', record }]);
    assert.deepEqual(await store.remember('store-project', null), { projectId: 'store-project', dialogueId: null });
    assert.deepEqual(await store.navigation(), { projectId: 'store-project', dialogueId: null });
    assert.deepEqual(await store.read('store-project'), record, 'selection is not a project rewrite or extra history entry');
  });

  it('moves large inline history atomically on write and keeps all twenty ordered entries exact', async function () {
    this.timeout(30000);
    const factory = new IDBFactory(), oldProject = JSON.parse(source);
    oldProject.presentation.layout.legacy = 'x'.repeat(2 * 1024 * 1024);
    const big = serializeNpcProject(oldProject);
    const history = Array.from({ length: 20 }, (_, index) => big.replace('Store', 'Revision ' + index));
    const old = { version: 1, projectId: 'store-project', revision: 23, current: big, history };
    await transaction(factory, ['projects', 'navigation'], 'readwrite', tx => [tx.objectStore('projects').put(old, old.projectId),
      tx.objectStore('navigation').put({projectId: old.projectId, dialogueId: null}, 'last')], 2, event => {
      event.target.result.createObjectStore('projects');
      event.target.result.createObjectStore('navigation');
    });
    const store = createProjectStore(factory);
    assert.deepEqual(await store.read(old.projectId), old);
    assert.deepEqual(await store.navigation(), { projectId: old.projectId, dialogueId: null });
    const entries = () => transaction(factory, ['projects', 'history'], 'readonly', tx => [
      tx.objectStore('projects').get(old.projectId), tx.objectStore('history').getAllKeys()]);
    assert.deepEqual(await entries(), [old, []]);
    const put = IDBObjectStore.prototype.put;
    try {
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'projects') throw new Error('Manifest write refused');
        return Reflect.apply(put, this, args);
      };
      await assert.rejects(store.write(old.projectId, 23, big, true), /Manifest write refused/);
    } finally { IDBObjectStore.prototype.put = put; }
    assert.deepEqual(await entries(), [old, []]);

    const first = await store.write(old.projectId, 23, big, true);
    assert.deepEqual(first, { ...old, revision: 24, history: [...history.slice(1), big] });
    assert.deepEqual(await store.readRaw(old.projectId), first);
    assert.deepEqual(await store.list(), [{ key: old.projectId, record: first }]);
    assert.deepEqual(await store.remember(old.projectId, null), { projectId: old.projectId, dialogueId: null });
    const [manifest, slots] = await entries() as any[];
    assert.deepEqual(manifest.history, [...Array.from({ length: 19 }, (_, index) => index - 19), 24]);
    assert.deepEqual(slots, manifest.history.map(slot => [old.projectId, slot]));
    const current = await store.write(old.projectId, 24, source);
    assert.deepEqual(current, { ...first, revision: 25, current: source });
    assert.deepEqual((await entries() as any[])[1], slots);

    const competing = await Promise.allSettled([store.write(old.projectId, 25, big, true), store.write(old.projectId, 25, source, true)]) as any[];
    assert.equal(competing.filter(value => value.status === 'fulfilled').length, 1);
    assert.match(competing.find(value => value.status === 'rejected').reason.message, /PROJECT_STORAGE_CONFLICT/);
    const after = await store.read(old.projectId);
    assert.equal(after.revision, 26);
    assert.deepEqual(after.history, [...current.history.slice(1), after.current]);
    assert.deepEqual((await entries() as any[])[1], [...slots.slice(1), [old.projectId, 26]]);

    await assert.rejects(transaction(factory, 'history', 'readwrite', tx => {
      const request = tx.objectStore('history').put(source, [old.projectId, 27]);
      tx.abort();
      return [request];
    }), error => error === null);
    assert.deepEqual((await entries() as any[])[1], [...slots.slice(1), [old.projectId, 26]]);
    await assert.rejects(transaction(factory, 'history', 'readonly', () => [], 2), { name: 'VersionError' });
  });

  it('refuses malformed manifests and missing history while their available raw data remains discoverable', async () => {
    const factory = new IDBFactory(), store = createProjectStore(factory);
    await store.list();
    const split = { version: 'split-checkpoint/v1', projectId: 'store-project', revision: 4, current: source, history: [1, 3] };
    const read = () => store.read(split.projectId);
    const seed = record => transaction(factory, ['projects', 'history'], 'readwrite', tx => [
      tx.objectStore('projects').put(record, split.projectId), tx.objectStore('history').put(source, [split.projectId, 1])]);
    await seed(split);
    assert.deepEqual(await store.readRaw(split.projectId), { ...split, version: 1, history: [source, null] });
    await assert.rejects(read(), /PROJECT_INVALID_CHECKPOINT/);
    await assert.rejects(store.write(split.projectId, 4, source), /PROJECT_INVALID_CHECKPOINT/);
    for (const history of [null, Array(21).fill(1), [, 1], [1.5], [0], [-21], [5], [2, 1]]) {
      const malformed = { ...split, history };
      await seed(malformed);
      assert.deepEqual(await store.readRaw(split.projectId), malformed);
      assert.deepEqual(await store.list(), [{ key: split.projectId, record: malformed }]);
      await assert.rejects(read(), /PROJECT_INVALID_CHECKPOINT/);
    }
    const blank = { ...split, history: [] };
    await seed(blank);
    assert.deepEqual(await read(), { ...blank, version: 1 });
  });

  it('creates a split manifest for a new large project on its first checkpoint', async function () {
    this.timeout(15000);
    const factory = new IDBFactory(), store = createProjectStore(factory), large = JSON.parse(source);
    large.presentation.layout.padding = 'a'.repeat(17 * 1024 * 1024);
    const raw = serializeNpcProject(large);
    const first = await store.write(large.project.id, 0, raw, true);
    assert.deepEqual(await store.read(large.project.id), first);
    assert.deepEqual(await transaction(factory, 'history', 'readonly', tx => [tx.objectStore('history').get([large.project.id, 1])]), [raw]);
    await assert.rejects(createProjectStore(undefined).read(large.project.id), /PROJECT_STORAGE_UNAVAILABLE/);
    assert.equal(await store.read('missing'), undefined);
    await assert.rejects(store.write(large.project.id, -1, raw), /PROJECT_INVALID_WRITE/);
    await assert.rejects(store.write(large.project.id, 0, raw), /PROJECT_STORAGE_CONFLICT/);
  });

  it('admits only existing project/dialogue selections and preserves the prior cursor after refusal or a failed put', async () => {
    const factory = new IDBFactory(), store = createProjectStore(factory), project = campaignProjectFixture();
    const empty = await store.write('store-project', 0, source);
    const record = await store.write(project.project.id, 0, serializeNpcProject(project));
    await assert.rejects(store.remember('missing', null), /PROJECT_NAVIGATION_MISSING_PROJECT/);
    await assert.rejects(store.remember('store-project', 'absent'), /PROJECT_INVALID_NAVIGATION/);
    await assert.rejects(store.remember(project.project.id, null), /PROJECT_INVALID_NAVIGATION/);
    await assert.rejects(store.remember(project.project.id, 'absent'), /PROJECT_INVALID_NAVIGATION/);
    const cursor = { projectId: project.project.id, dialogueId: 'dialogue-trader' };
    assert.deepEqual(await store.remember(cursor.projectId, cursor.dialogueId), cursor);
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () { throw new Error('Navigation put denied'); };
    try { await assert.rejects(store.remember('store-project', null), /Navigation put denied/); }
    finally { IDBObjectStore.prototype.put = original; }
    assert.deepEqual(await store.navigation(), cursor);
    assert.deepEqual(await store.read('store-project'), empty); assert.deepEqual(await store.read(project.project.id), record);
  });

  it('rejects malformed durable navigation instead of replacing or guessing its authority', async () => {
    const factory = new IDBFactory(), store = createProjectStore(factory);
    const record = await store.write('store-project', 0, source);
    const invalid = [null, 3, {}, { projectId: 3, dialogueId: null }, { projectId: '?bad', dialogueId: null },
      { projectId: 'store-project', dialogueId: false }, { projectId: 'store-project', dialogueId: '?bad' }];
    const db = await new Promise<IDBDatabase>(resolve => {
      const opening = factory.open(PROJECT_DATABASE, PROJECT_DATABASE_VERSION); opening.onsuccess = () => resolve(opening.result);
    });
    try {
      for (const value of invalid) {
        await new Promise<void>(resolve => {
          const tx = db.transaction('navigation', 'readwrite'); tx.objectStore('navigation').put(value, 'last'); tx.oncomplete = () => resolve();
        });
        await assert.rejects(store.navigation(), /PROJECT_INVALID_NAVIGATION/);
        const retained = await new Promise(resolve => {
          const request = db.transaction('navigation').objectStore('navigation').get('last'); request.onsuccess = () => resolve(request.result);
        });
        assert.deepEqual(retained, value);
      }
      assert.deepEqual(await store.read('store-project'), record);
    } finally { db.close(); }
  });
  it('never interprets a missing/non-string write as an ordinary read receipt', async () => {
    const factory = new IDBFactory(), store = createProjectStore(factory);
    const record = await store.write('store-project', 0, source);
    for (const current of [undefined, null, {}, 1]) await assert.rejects(store.write('store-project', 1, current), /PROJECT_INVALID_WRITE/);
    assert.deepEqual(await store.read('store-project'), record);
  });

  it('closes a late successful connection after the open was already rejected as blocked', async () => {
    let closed = 0;
    const request = { result: { close: () => { closed++; } } };
    const store = createProjectStore({ open() {
      queueMicrotask(() => { request.onblocked(); request.onsuccess(); }); return request;
    } });
    await assert.rejects(store.read('store-project'), /PROJECT_STORAGE_BLOCKED/);
    assert.equal(closed, 1);
  });

  it('propagates request errors without exposing a success or mutating an existing record', async () => {
    const factory = new IDBFactory(), normal = createProjectStore(factory), record = await normal.write('store-project', 0, source);
    const denied = new DOMException('Storage denied', 'SecurityError'), request = { error: denied };
    const store = createProjectStore({ open() { queueMicrotask(() => request.onerror()); return request; } });
    await assert.rejects(store.read('store-project'), error => error === denied);
    assert.deepEqual(await normal.read('store-project'), record);
  });

  it('waits for a real aborted transaction rather than acknowledging request success', async () => {
    const factory = new IDBFactory(), normal = createProjectStore(factory), record = await normal.write('store-project', 0, source);
    const aborted = createProjectStore(decorated(factory, db => {
      const original = db.transaction.bind(db);
      db.transaction = (...args) => { const transaction = original(...args); queueMicrotask(() => transaction.abort()); return transaction; };
    }));
    await assert.rejects(aborted.read('store-project'), /PROJECT_STORAGE_ABORTED/);
    assert.deepEqual(await normal.read('store-project'), record);
    const unreadable = createProjectStore(decorated(factory, db => {
      db.transaction = () => { throw new DOMException('Transaction permission denied', 'SecurityError'); };
    }));
    await assert.rejects(unreadable.read('store-project'), /Transaction permission denied/);
    assert.deepEqual(await normal.read('store-project'), record);
  });

  it('closes on version change and refuses a future database version without downgrading its contents', async () => {
    const factory = new IDBFactory(), normal = createProjectStore(factory), record = await normal.write('store-project', 0, source);
    let close, upgraded;
    const versionChange = createProjectStore(decorated(factory, db => {
      const original = db.transaction.bind(db);
      db.transaction = (...args) => {
        const transaction = original(...args);
        upgraded = new Promise(resolve => {
          const request = factory.open(PROJECT_DATABASE, PROJECT_DATABASE_VERSION + 1);
          request.onsuccess = () => { close = request.result; resolve(true); };
        });
        return transaction;
      };
    }));
    assert.deepEqual(await versionChange.read('store-project'), record);
    await upgraded; close.close();
    await assert.rejects(normal.read('store-project'), { name: 'VersionError' });
  });
});
