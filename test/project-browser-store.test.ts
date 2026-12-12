/** The transport uses the real strict IndexedDB port; no simulated CAS or admission flags. */
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { createNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';
import { createProjectStore, PROJECT_DATABASE, PROJECT_DATABASE_VERSION } from '../ui/src/projectStore.js';
import { createBrowserProjectStore } from '../ui/src/projectBrowserStore.js';
import { installProjectStoreWorker } from '../ui/src/projectStoreWorker.js';

const targets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
const fresh = () => createNpcProject('Worker storage', targets, () => 'worker-project');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function seed(factory: any, key: string, record: any, abort = false) {
  const db: any = await new Promise((resolve, reject) => {
    const opening = factory.open(PROJECT_DATABASE, PROJECT_DATABASE_VERSION);
    opening.onsuccess = () => resolve(opening.result); opening.onerror = () => reject(opening.error);
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('projects', 'readwrite', { durability: 'strict' });
      transaction.objectStore('projects').put(record, key);
      transaction.oncomplete = () => resolve(); transaction.onabort = () => reject(transaction.error ?? new Error('Seed aborted'));
      if (abort) transaction.abort();
    });
  } finally { db.close(); }
}

function fixture(options: any = {}) {
  const factory = new IDBFactory(), direct = createProjectStore(factory);
  const timers = new Map(), workers: any[] = [], requests: any[] = [], urls: any[] = [];
  let timer = 0;
  const browser: any = {
    Blob,
    URL: { createObjectURL: (blob: any) => { urls.push(blob); return 'blob:owned'; }, revokeObjectURL: (url: any) => { assert.equal(url, 'blob:owned'); } },
    setTimeout: (callback: any) => { timers.set(++timer, callback); return timer; },
    clearTimeout: (handle: any) => { timers.delete(handle); },
    Worker: class {
      scope: any; onmessage: any; onerror: any; onmessageerror: any; terminated = 0;
      constructor(url: any) {
        assert.equal(url, 'blob:owned'); workers.push(this);
        this.scope = { postMessage: (data: any) => {
          const deliver = (packet: any) => this.onmessage({ data: structuredClone(packet) });
          if (options.reply) options.reply(data, deliver, this); else deliver(data);
        } };
        installProjectStoreWorker(this.scope, direct);
      }
      postMessage(data: any) {
        requests.push(structuredClone(data));
        if (options.send) options.send(data, this);
        else void this.scope.onmessage({ data: structuredClone(data) });
      }
      terminate() { this.terminated++; }
    },
  };
  const store = createBrowserProjectStore({ browser, indexedDB: factory, source: 'owned worker source', yieldTask: options.yieldTask });
  return { browser, factory, direct, store, workers, requests, timers, urls,
    expire: () => { const callbacks = [...timers.values()]; for (const callback of callbacks) callback(); } };
}

describe('Owned browser project storage', () => {
  it('round-trips all six operations and retains exact native records, history bounds and concurrent CAS', async () => {
    const f = fixture(), raw = serializeNpcProject(fresh());
    assert.equal(await f.store.read('worker-project'), undefined);
    assert.equal(await f.store.navigation(), undefined);
    for (let revision = 0; revision < 22; revision++) {
      const saved = await f.store.write('worker-project', revision, raw, true);
      assert.equal(saved.revision, revision + 1);
      assert.deepEqual(saved, await f.direct.readRaw('worker-project'));
    }
    const record = await f.store.read('worker-project');
    assert.equal(record.history.length, 20); assert.equal(record.current, raw);
    assert.deepEqual(await f.store.readRaw('worker-project'), record);
    assert.deepEqual(await f.store.list(), [{ key: 'worker-project', record }]);
    assert.deepEqual(await f.store.remember('worker-project', null), { projectId: 'worker-project', dialogueId: null });
    assert.deepEqual(await f.store.navigation(), await f.direct.navigation());
    await assert.rejects(f.store.remember('worker-project', 'missing-dialogue'), /PROJECT_INVALID_NAVIGATION/);
    await assert.rejects(f.store.remember('worker-project', 7), /PROJECT_INVALID_NAVIGATION/);
    await assert.rejects(f.store.write('worker-project', 0, raw), /PROJECT_STORAGE_CONFLICT/);
    assert.equal(f.store.mode(), 'worker'); assert.equal(f.workers.length, 1);
    assert.equal(f.timers.size, 0); f.store.dispose(); f.store.dispose();
    assert.equal(f.workers[0].terminated, 1); assert.equal(f.store.mode(), 'fallback');
    await assert.rejects(f.store.list(), /PROJECT_STORAGE_ABORTED/);
  });

  it('preserves native clone types and opaque future/corrupt records without admitting them', async () => {
    const f = fixture(); await f.direct.list();
    const corrupt: any = { version: 999, text: '\ud800\udfff', date: new Date(123), map: new Map([['key', 4]]) };
    corrupt.self = corrupt;
    await seed(f.factory, 'future', corrupt);
    await assert.rejects(seed(f.factory, 'aborted', corrupt, true), /Seed aborted/);
    await assert.rejects(seed({ open: (name: any) => f.factory.open(name, 1) }, 'wrong-version', corrupt), /version/i);
    assert.deepEqual(await f.store.readRaw('future'), corrupt);
    assert.deepEqual(await f.store.list(), [{ key: 'future', record: corrupt }]);
    await assert.rejects(f.store.read('future'), /PROJECT_/);
    assert.deepEqual(await f.direct.readRaw('future'), corrupt); f.store.dispose();
  });

  it('splits large checkpoints across acknowledged messages for every record-bearing operation', async () => {
    const parts: any[] = [];
    const f = fixture({ reply: (data: any, deliver: any) => {
      if (data.kind === 'part') parts.push({ id: data.id, index: data.index });
      deliver(data);
    } });
    const raw = serializeNpcProject(fresh());
    const old = 'x'.repeat(16 * 1024 * 1024) + '\ud800';
    const recent = 'y'.repeat(16 * 1024 * 1024) + '🧭';
    const record = { version: 1, projectId: 'worker-project', revision: 3, current: raw, history: [old, recent] };
    await f.direct.list(); await seed(f.factory, 'worker-project', record);
    const future = { version: 999, history: new Map([['opaque', 'future']]) };
    await seed(f.factory, 'future', future);
    assert.deepEqual(await f.store.read('worker-project'), record);
    assert.deepEqual(await f.store.readRaw('worker-project'), record);
    assert.deepEqual(await f.store.list(), [{ key: 'future', record: future }, { key: 'worker-project', record }]);
    const written = { ...record, revision: 4, history: [...record.history, raw] };
    assert.deepEqual(await f.store.write('worker-project', 3, raw, true), written);
    assert.deepEqual(await f.direct.readRaw('worker-project'), written);
    const acknowledgements = f.requests.filter((request: any) => request.kind === 'acknowledge');
    assert.deepEqual(acknowledgements.map(({ id, index }) => ({ id, index })), parts);
    assert.deepEqual(parts.map(({ index }) => index), [0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 3]);
    assert.equal(f.store.mode(), 'worker'); assert.equal(f.timers.size, 0); f.store.dispose();
  });

  it('rejects invalid segmented replies and retires interrupted mutations without replaying them', async () => {
    const packet = { version: 1, id: 1, kind: 'part', index: 0, source: 'current' };
    const final = { version: 1, id: 1, ok: true, segmented: true };
    const fields = { version: 1, projectId: 'worker-project', revision: 1 };
    const cases = [
      ['navigation', [packet]], ['read', [{ ...packet, index: 1 }]], ['read', [{ ...packet, source: 1 }]],
      ['read', [packet, packet]], ['read', [packet, { ...final, segmented: undefined }]],
      ['read', [packet, { ...final, result: null }]], ['read', [packet, { ...final, result: [fields, 0, 0] }]],
      ['read', [packet, { ...final, result: [fields, '0'] }]], ['read', [packet, { ...final, result: [fields, -1] }]],
      ['read', [packet, { ...final, result: [fields, 21] }]], ['read', [packet, { ...final, result: [fields, 1] }]],
      ['read', [packet, { ...final, result: [null] }]], ['read', [{ ...final, result: [null] }]],
      ['read', [packet, { ...final, result: [{ ...fields, projectId: 'foreign' }, 0] }]],
      ['readRaw', [packet, { ...packet, index: 1 }, { ...final, result: [fields, 0] }]],
      ['list', [packet, final]], ['navigation', [final]], ['write', [packet]],
    ] as const;
    for (const [method, replies] of cases) {
      const f = fixture({ reply: (data: any, deliver: any) => {
        if (data.kind === 'ready') deliver(data);
        else for (const response of replies) deliver(response);
      } });
      const args = method === 'write' ? ['worker-project', 0, serializeNpcProject(fresh())] : ['worker-project'];
      const failed = assert.rejects(f.store[method](...args), (error: any) => {
        assert.match(error.message, /PROJECT_/);
        assert.equal(error.uncertain, method === 'write'); return true;
      });
      if (method === 'write') {
        while (!f.requests.some(request => request.kind === 'acknowledge')) await tick();
        f.expire();
        assert.equal((await f.direct.readRaw('worker-project')).revision, 1);
        assert.equal(f.requests.filter(request => request.method === 'write').length, 1);
      }
      await failed;
      assert.equal(f.timers.size, 0); assert.equal(f.workers[0].terminated, 1); f.store.dispose();
    }
  });

  it('falls back only before dispatch when the source or Worker is unavailable', async () => {
    const f = fixture(), raw = serializeNpcProject(fresh());
    for (const args of [{ source: '' }, { browser: { ...f.browser, Worker: undefined } }]) {
      const store = createBrowserProjectStore({ browser: f.browser, indexedDB: f.factory, source: 'owned', ...args });
      assert.equal(store.mode(), 'fallback'); assert.deepEqual(await store.list(), []); store.dispose();
    }
    const store = createBrowserProjectStore({ browser: f.browser, indexedDB: f.factory });
    assert.equal((await store.write('worker-project', 0, raw)).revision, 1); store.dispose();
    assert.equal(f.workers.length, 0); f.store.dispose();
  });

  it('retains the legacy port for nonprimitive/invalid operation arguments', async () => {
    const f = fixture(), raw = serializeNpcProject(fresh());
    assert.equal(await f.store.read(7), undefined); assert.equal(await f.store.readRaw(7), undefined);
    await assert.rejects(f.store.remember(7, 8), /PROJECT_NAVIGATION_MISSING_PROJECT/);
    for (const args of [[7, 0, raw], ['worker-project', -1, raw], ['worker-project', 0, {}], ['worker-project', 0, raw, 'checkpoint']]) {
      if (args[3]) assert.equal((await f.store.write(...args)).revision, 1);
      else await assert.rejects(f.store.write(...args), /PROJECT_INVALID_WRITE/);
    }
    assert.equal(f.workers.length, 0); f.store.dispose();
  });

  it('refuses malformed and foreign write input before sending an operation', async () => {
    const f = fixture();
    for (const raw of ['{', serializeNpcProject({ ...fresh(), project: { ...fresh().project, id: 'foreign' } })]) {
      await assert.rejects(f.store.write('worker-project', 0, raw), /PROJECT_INVALID_WRITE/);
    }
    assert.equal(f.requests.length, 1); f.store.dispose();
  });

  it('retires idle broken Workers and safely uses the original port for the next explicit command', async () => {
    const f = fixture(); await f.store.list(); const worker = f.workers[0];
    worker.onerror(); assert.equal(worker.terminated, 1);
    worker.onmessage({ data: { version: 1, id: 1, ok: true, result: [] } });
    worker.onmessageerror(); assert.deepEqual(await f.store.list(), []); f.store.dispose();
  });

  it('disposal releases pending startup and queued commands without entering IndexedDB', async () => {
    const f = fixture({ send: () => {} });
    const first = f.store.list(), second = f.store.navigation();
    const rejects = [assert.rejects(first, /PROJECT_STORAGE_ABORTED/), assert.rejects(second, /PROJECT_STORAGE_ABORTED/)];
    await tick(); const worker = f.workers[0]; f.store.dispose(); f.expire();
    worker.onmessage({ data: { version: 1, kind: 'ready' } }); worker.onerror();
    await Promise.all(rejects); assert.equal(f.requests.length, 1); assert.equal(f.timers.size, 0);
  });

  it('falls back for constructor, object-URL, handshake and startup timeout failures before a write', async () => {
    for (const kind of ['url', 'constructor', 'revoke', 'post', 'bad-ready', 'timeout', 'error', 'messageerror']) {
      const f = fixture({ send: (request: any, worker: any) => {
        assert.equal(request.kind, 'hello');
        if (kind === 'post') throw Error('post refused');
        if (kind === 'bad-ready') worker.onmessage({ data: null });
        if (kind === 'error' || kind === 'messageerror') worker['on' + kind]({ preventDefault() {} });
      } });
      if (kind === 'url') f.browser.URL.createObjectURL = () => { throw Error('url refused'); };
      if (kind === 'constructor') f.browser.Worker = class { constructor() { throw Error('worker refused'); } };
      if (kind === 'revoke') f.browser.URL.revokeObjectURL = () => { throw Error('revoke refused'); };
      const pending = f.store.write('worker-project', 0, serializeNpcProject(fresh()));
      await tick(); f.expire();
      assert.equal((await pending).revision, 1); assert.equal((await f.direct.readRaw('worker-project')).revision, 1);
      assert.equal(f.store.mode(), 'fallback'); assert.equal(f.timers.size, 0); f.store.dispose();
    }
  });

  it('never replays an acknowledged-unknown mutation, including committed writes with a lost reply', async () => {
    for (const kind of ['lost', 'error', 'messageerror', 'post', 'dispose']) {
      let release: any;
      const completed = new Promise(resolve => { release = resolve; });
      const f = fixture({ reply: (data: any, deliver: any, worker: any) => {
        if (data.kind === 'ready') { deliver(data); return; }
        if (kind === 'error' || kind === 'messageerror') worker['on' + kind]({ preventDefault() {} });
        if (kind === 'dispose') f.store.dispose();
        release();
      } });
      if (kind === 'post') {
        const original = f.browser.Worker.prototype.postMessage;
        f.browser.Worker.prototype.postMessage = function (request: any) {
          if (request.kind === 'hello') return original.call(this, request);
          release(); throw Error('post refused');
        };
      }
      const raw = serializeNpcProject(fresh()), writing = f.store.write('worker-project', 0, raw);
      const rejected = assert.rejects(writing, (error: any) => { assert.equal(error.uncertain, true); return true; });
      await completed; f.expire(); await rejected;
      const record = await f.direct.readRaw('worker-project');
      assert.equal(record?.revision, kind === 'post' ? undefined : 1);
      assert.equal(f.requests.filter((request: any) => request.method === 'write').length, kind === 'post' ? 0 : 1);
      if (kind !== 'dispose' && kind !== 'post') await assert.rejects(f.store.write('worker-project', 0, raw), /PROJECT_STORAGE_CONFLICT/);
      const worker = f.workers[0]; worker.onmessage({ data: { version: 1, id: 1, ok: true, result: record } });
      assert.equal(worker.terminated, 1); assert.equal(f.timers.size, 0); f.store.dispose();
    }
  });

  it('rejects invalid protocol and list payloads without replaying the command', async () => {
    for (const response of [null, { version: 2 }, { version: 1, id: 99, ok: true },
      { version: 1, id: 1, ok: 'yes' }, { version: 1, id: 1, ok: true, result: {} },
      { version: 1, id: 1, ok: false },
      ...[null, {}, { name: 'Error', message: 'bad', code: {} }, { name: 'Error', message: 'bad', property: 4 }]
        .map(error => ({ version: 1, id: 1, ok: false, uncertain: false, error }))]) {
      const f = fixture({ reply: (data: any, deliver: any) => deliver(data.kind === 'ready' ? data : response) });
      await assert.rejects(f.store.list(), (error: any) => { assert.equal(error.uncertain, false); return true; });
      assert.equal(f.requests.length, 2); assert.equal(f.workers[0].terminated, 1);
      assert.deepEqual(await f.store.list(), []); f.store.dispose();
    }
  });

  it('freshly admits read/selection/write receipts and rejects substituted business bytes', async () => {
    const raw = serializeNpcProject(fresh());
    const badRecord = { version: 1, projectId: 'worker-project', revision: 1, current: '{', history: [] };
    for (const scenario of [
      { method: 'read', args: ['worker-project'], result: badRecord },
      { method: 'read', args: ['worker-project'], result: { ...badRecord, projectId: 'foreign', current: raw } },
      { method: 'write', args: ['worker-project', 0, raw], result: { ...badRecord, current: raw, revision: 2 } },
      { method: 'write', args: ['worker-project', 0, raw], result: { ...badRecord, current: raw + ' ' } },
      { method: 'remember', args: ['worker-project', null], result: { projectId: 'foreign', dialogueId: null } },
      { method: 'remember', args: ['worker-project', null], result: { projectId: 'worker-project', dialogueId: 'foreign' } },
      { method: 'navigation', args: [], result: { projectId: 'not valid', dialogueId: null } },
    ]) {
      const f = fixture({ reply: (data: any, deliver: any) => deliver(data.kind === 'ready' ? data : { version: 1, id: data.id, ok: true, result: scenario.result }) });
      await assert.rejects(f.store[scenario.method](...scenario.args), /PROJECT_/);
      assert.equal(f.workers[0].terminated, 1); f.store.dispose();
    }
  });

  it('keeps ordinary backend errors distinguishable and the healthy transport reusable', async () => {
    const f = fixture({ reply: (data: any, deliver: any) => {
      if (data.kind === 'ready') deliver(data);
      else deliver({ version: 1, id: data.id, ok: false, uncertain: false,
        error: { name: 'QuotaExceededError', message: 'quota', code: 22, property: 'storage' } });
    } });
    await assert.rejects(f.store.list(), (error: any) => {
      assert.equal(error.name, 'QuotaExceededError'); assert.equal(error.code, 22);
      assert.equal(error.property, 'storage'); assert.equal(error.uncertain, false); return true;
    });
    assert.equal(f.workers[0].terminated, 0); f.store.dispose();
  });

  it('paces real host admission and retires duplicate or disposed in-flight reads', async () => {
    const project = fresh(); project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
    const raw = serializeNpcProject(project);
    const f = fixture();
    assert.equal((await f.store.write('worker-project', 0, raw)).revision, 1);
    assert.equal((await f.store.read('worker-project')).current, raw); f.store.dispose();
    for (const kind of ['dispose', 'duplicate']) {
      let entered: any, release: any;
      const entering = new Promise(resolve => { entered = resolve; });
      const paused = new Promise<void>(resolve => { release = resolve; });
      const g = fixture({ yieldTask: async () => { entered(); await paused; } });
      await g.direct.write('worker-project', 0, raw);
      const reading = g.store.read('worker-project');
      const rejected = assert.rejects(reading, /PROJECT_STORAGE_ABORTED/);
      await entering;
      const worker = g.workers[0];
      if (kind === 'dispose') g.store.dispose();
      else worker.onmessage({ data: { version: 1, id: 1, ok: true, result: await g.direct.readRaw('worker-project') } });
      release(); await rejected; await tick(); g.store.dispose(); assert.equal(g.timers.size, 0);
    }
  });

  it('makes late timeouts, idle replies and synchronous dispatch completion harmless', async () => {
    const f = fixture({ send: (request: any, worker: any) => {
      if (request.kind === 'hello') { const callback = [...f.timers.values()][0];
        worker.onmessage({ data: { version: 1, kind: 'ready' } }); callback(); return; }
      const callback = [...f.timers.values()][0];
      worker.onmessage({ data: { version: 1, id: request.id, ok: true, result: [] } });
      callback(); throw Error('host threw after completion');
    } });
    assert.deepEqual(await f.store.list(), []);
    f.workers[0].onmessage({ data: null }); f.store.dispose();
  });

  it('retires the transport before dispatch when the actual host provider is foreign or modified', async () => {
    for (const kind of ['different', 'prototype', 'method', 'missing', 'getter', 'native']) {
      const f = fixture(); await f.store.list();
      f.browser.indexedDB = f.factory;
      f.browser.IDBFactory = { prototype: Object.getPrototypeOf(f.factory) };
      f.browser.IDBDatabase = { prototype: { transaction: Array.prototype.includes, close: Array.prototype.includes } };
      f.browser.IDBObjectStore = { prototype: { get: Array.prototype.includes, put: Array.prototype.includes,
        getAll: Array.prototype.includes, getAllKeys: Array.prototype.includes } };
      const open = f.factory.open;
      // Native function ownership is tested independently of the protocol;
      // the supplied Worker still runs the real unchanged IndexedDB port.
      f.factory.open = new Proxy(open, {});
      if (kind === 'different') f.browser.indexedDB = {};
      if (kind === 'prototype') f.browser.IDBFactory.prototype = {};
      if (kind === 'method') f.browser.IDBObjectStore.prototype.put = open;
      if (kind === 'missing') f.browser.IDBObjectStore.prototype.put = null;
      if (kind === 'getter') Object.defineProperty(f.browser, 'IDBObjectStore', { get() { throw Error('host refused'); } });
      assert.deepEqual(await f.store.list(), []);
      assert.equal(f.workers[0].terminated, kind === 'native' ? 0 : 1);
      f.factory.open = open;
      f.store.dispose();
    }
    const f = fixture(); f.browser.IDBDatabase = {};
    const store = createBrowserProjectStore({ browser: f.browser, indexedDB: undefined, source: 'owned' });
    await assert.rejects(store.list(), /PROJECT_STORAGE_UNAVAILABLE/); store.dispose(); f.store.dispose();
  });

  it('rechecks provider ownership after admission yields before sending any write', async () => {
    const project = fresh(); project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
    const f = fixture({ yieldTask: async () => { f.browser.IDBDatabase = {}; } });
    assert.equal((await f.store.write('worker-project', 0, serializeNpcProject(project))).revision, 1);
    assert.equal(f.requests.length, 1); assert.equal(f.workers[0].terminated, 1); f.store.dispose();
  });
});

describe('Owned storage Worker protocol', () => {
  it('reports the committed mutation as uncertain if the segment acknowledgement is corrupt', async () => {
    const messages: any[] = [], scope: any = { postMessage: (data: any) => {
      messages.push(data);
      if (data.kind === 'part') void scope.onmessage({ data: { version: 1, kind: 'acknowledge', id: data.id, index: 99 } });
    } };
    const current = 'z'.repeat(32 * 1024 * 1024 + 1);
    installProjectStoreWorker(scope, { write: async () => ({ version: 1, projectId: 'example', revision: 1, current, history: [] }) });
    await scope.onmessage({ data: { kind: 'acknowledge', index: 0 } });
    await scope.onmessage({ data: { version: 1, id: 1, method: 'write', args: ['example'] } });
    assert.deepEqual(messages.map(({ kind, ok, uncertain }) => [kind, ok, uncertain]),
      [['part', undefined, undefined], [undefined, false, true]]);
    assert.equal(messages[1].error.message, 'PROJECT_STORAGE_ABORTED');
  });

  it('rejects every malformed request without invoking a database method', async () => {
    const messages: any[] = [], scope: any = { postMessage: (data: any) => messages.push(data) };
    installProjectStoreWorker(scope, {});
    for (const data of [null, {}, { version: 2 }, { version: 1, id: 0 },
      { version: 1, id: 1, method: 'unknown' }, { version: 1, id: 1, method: 'list', args: {} }]) {
      await scope.onmessage({ data }); assert.equal(messages.at(-1).ok, false); assert.equal(messages.at(-1).uncertain, false);
    }
    await scope.onmessage({ data: { version: 1, kind: 'hello' } });
    assert.deepEqual(messages.at(-1), { version: 1, kind: 'ready' });
  });

  it('marks only already-completed mutations uncertain when reply cloning fails', async () => {
    for (const method of ['write', 'remember', 'list']) {
      let message: any, posted = 0;
      const scope: any = { postMessage: (data: any) => {
        if (++posted === 1) throw new DOMException('clone refused', 'DataCloneError');
        message = data;
      } };
      installProjectStoreWorker(scope, { [method]: async () => 'completed' });
      await scope.onmessage({ data: { version: 1, id: 1, method, args: [] } });
      assert.equal(message.ok, false); assert.equal(message.uncertain, method !== 'list');
      assert.equal(message.error.name, 'DataCloneError'); assert.equal(posted, 2);
    }
  });
});
