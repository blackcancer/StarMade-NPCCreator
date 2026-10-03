import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { createProjectStore, PROJECT_DATABASE } from '../ui/src/projectStore.js';
import { createNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';

const source = serializeNpcProject(createNpcProject('Store', { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'store-project'));
function decorated(factory, configure) {
  return { open(name, version) {
    const request = factory.open(name, version);
    request.addEventListener('success', () => configure(request.result));
    return request;
  } };
}

describe('Project IndexedDB host-event and write boundaries', () => {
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
          const request = factory.open(PROJECT_DATABASE, 2);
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
