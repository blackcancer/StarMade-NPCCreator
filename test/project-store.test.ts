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
