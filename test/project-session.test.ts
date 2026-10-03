import assert from 'node:assert/strict';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { createNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';
import { createProjectSession, validateProjectCheckpoint, type ProjectCheckpoint, type ProjectStore } from '../src/project/ProjectSession.js';
import type { NpcProject, ProjectTargets } from '../src/project/ProjectTypes.js';
// Browser adapter is exercised with actual IndexedDB transactions, not an in-memory CAS imitation.
// @ts-expect-error First-party browser JavaScript has no declaration file.
import { createProjectStore, PROJECT_DATABASE, PROJECT_DATABASE_VERSION } from '../ui/src/projectStore.js';
// @ts-expect-error First-party browser JavaScript has no declaration file.
import { createRecoveryStore } from '../ui/src/recoveryStore.js';

const targets: ProjectTargets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
const fresh = (id = 'project-a') => createNpcProject('Original', targets, () => id);
const renamed = (project: NpcProject, name: string): NpcProject => ({ ...project, project: { ...project.project, name } });
const storeFor = (factory = new IDBFactory()): ProjectStore => createProjectStore(factory);

describe('Whole-project revisioned recovery', () => {
  it('separates project keys, survives a new session and does not touch recovery-v1', async () => {
    const factory = new IDBFactory(), store = storeFor(factory), original = fresh(), session = createProjectSession(original, store);
    const legacy = createRecoveryStore(factory); await legacy.write(0, 'untouched legacy original', true);
    assert.equal(session.hasUnsavedWork(), true); assert.equal(await session.start(), false);
    session.update(renamed(original, 'Author draft'));
    await session.save(); await session.save();
    assert.equal((await store.read(original.project.id))!.revision, 1);
    assert.equal(session.hasUnsavedWork(), false);
    const afterCrash = createProjectSession(original, store);
    await assert.rejects(afterCrash.start(), /PROJECT_RECOVERY_AVAILABLE/);
    assert.equal(afterCrash.project().project.name, 'Original');
    assert.equal(await afterCrash.start(true), true); assert.equal(afterCrash.project().project.name, 'Author draft');
    const other = createProjectSession(fresh('project-b'), store);
    await other.start(); await other.save();
    assert.equal((await store.read('project-b'))!.revision, 1);
    assert.equal((await legacy.read()).current, 'untouched legacy original');
  });

  it('makes replacement cancelable, fully undoable and durable in explicit version history', async () => {
    const store = storeFor(), original = fresh(), session = createProjectSession(original, store);
    await session.start();
    const replacement: NpcProject = { ...renamed(original, 'Replacement'),
      presentation: { ...original.presentation, navigation: { panel: 'logic' }, layout: { x: 42 } } };
    assert.equal(await session.replace(replacement, () => false), false);
    assert.equal(await store.read('project-a'), undefined);
    assert.equal(await session.replace(replacement, () => true), true);
    await session.save();
    const record = (await session.savedHistory())!;
    assert.equal(record.history.length, 1); assert.equal(record.history[0], serializeNpcProject(original));
    assert.deepEqual(session.project().presentation.navigation, { panel: 'logic' });
    assert.equal(session.undo(), true); assert.deepEqual(session.project(), original);
    assert.equal(session.undo(), false); assert.equal(session.redo(), true); assert.equal(session.redo(), false);
    session.undo(); session.update(renamed(original, 'Third')); assert.equal(session.redo(), false);
    for (let i = 0; i < 23; i++) { session.update(renamed(original, 'Revision ' + i)); await session.save(true); }
    assert.equal((await store.read('project-a'))!.history.length, 20);
    let count = 0; while (session.undo()) count++;
    assert.equal(count, 20);
  });

  it('refuses concurrent-tab overwrites and retains the losing draft for file export', async () => {
    const store = storeFor(), a = createProjectSession(fresh(), store), b = createProjectSession(fresh(), store);
    await a.start(); await b.start(); a.update(renamed(a.project(), 'A')); b.update(renamed(b.project(), 'B'));
    const results = await Promise.allSettled([a.save(), b.save()]);
    assert.equal(results[0].status, 'fulfilled'); assert.equal(results[1].status, 'rejected');
    if (results[1].status === 'rejected') assert.match(results[1].reason.message, /PROJECT_STORAGE_CONFLICT/);
    assert.equal(b.project().project.name, 'B'); assert.match(b.export(), /"B"/); assert.equal(b.hasUnsavedWork(), true);
    assert.match((await store.read('project-a'))!.current, /"A"/);
  });

  it('rejects stale startup, Worker results and replacement after intervening edits', async () => {
    const real = storeFor(), initial = fresh(); let release!: (value: ProjectCheckpoint | undefined) => void;
    const slowRead: ProjectStore = { ...real, read: () => new Promise(resolve => { release = resolve; }) };
    const session = createProjectSession(initial, slowRead), starting = session.start();
    const notStarted = createProjectSession(initial, real);
    await assert.rejects(notStarted.replace(initial, () => true), /PROJECT_RECOVERY_NOT_READY/);
    session.update(renamed(initial, 'Edit during load')); release(undefined);
    await assert.rejects(starting, /PROJECT_STALE_RECOVERY/);
    assert.equal(session.project().project.name, 'Edit during load');
    await assert.rejects(session.save(), /PROJECT_RECOVERY_NOT_READY/);
    const before = session.token(); session.update(renamed(initial, 'Later edit'));
    assert.throws(() => session.update(initial, before), /PROJECT_STALE_UPDATE/);
    const session2 = createProjectSession(initial, { ...real, write: async (...args) => {
      const record = await real.write(...args); session2.update(renamed(initial, 'Edit during checkpoint')); return record;
    } });
    await session2.start(); await assert.rejects(session2.replace(renamed(initial, 'Import'), () => true), /PROJECT_STALE_REPLACEMENT/);
    assert.equal(session2.project().project.name, 'Edit during checkpoint'); assert.match((await real.read('project-a'))!.current, /Original/);
  });

  it('keeps manual export on quota/permission failures and resumes the ordered queue after recovery', async () => {
    const real = storeFor(), initial = fresh(); let denied = true;
    const store: ProjectStore = { ...real, write: async (...args) => {
      if (denied) throw new Error('QuotaExceededError'); return real.write(...args);
    } };
    const session = createProjectSession(initial, store); await session.start();
    session.update(renamed(initial, 'Still exportable')); await assert.rejects(session.save(), /QuotaExceededError/);
    assert.match(session.export(), /Still exportable/); assert.ok(session.problem()); assert.equal(session.hasUnsavedWork(), true);
    denied = false; await session.save(); assert.equal(session.problem(), null); assert.equal(session.hasUnsavedWork(), false);
    const unavailable = createProjectSession(initial, createProjectStore(undefined));
    await assert.rejects(unavailable.start(), /PROJECT_STORAGE_UNAVAILABLE/);
    assert.equal(unavailable.export(), serializeNpcProject(initial));
    const badRead = createProjectSession(initial, { read: async () => { throw new Error('SecurityError'); }, write: real.write });
    await assert.rejects(badRead.start(), /SecurityError/); assert.ok(badRead.problem());
  });

  it('validates write receipts and record identities without silently adopting another document', async () => {
    const original = fresh(), current = serializeNpcProject(original);
    const record: ProjectCheckpoint = { version: 1, projectId: 'project-a', revision: 1, current, history: [] };
    assert.equal(validateProjectCheckpoint(record, 'project-a'), record);
    const accessor = Object.getOwnPropertyDescriptor(Map.prototype, 'size')!.get!;
    const getter = { ...record }; Object.defineProperty(getter, 'current', { enumerable: true, get: accessor });
    const hidden = { ...record }; Object.defineProperty(hidden, 'revision', { value: 1, enumerable: false });
    const symbol = { ...record, [Symbol('future')]: true };
    const sparse = { ...record, history: new Array(1) };
    const historyGetter = { ...record, history: ['kept'] }; Object.defineProperty(historyGetter.history, '0', { enumerable: true, get: accessor });
    const historyHidden = { ...record, history: ['kept'] }; Object.defineProperty(historyHidden.history, '0', { value: current, enumerable: false });
    const historySymbol = { ...record, history: [] }; historySymbol.history[Symbol('future')] = true;
    const missing = { ...record, unknownField: 'kept' }; Reflect.deleteProperty(missing, 'current');
    const displacedIndex = { ...record, history: new Array(1) }; displacedIndex.history.extra = current;
    assert.throws(() => Reflect.get(getter, 'current'), TypeError);
    assert.throws(() => Reflect.get(historyGetter.history, '0'), TypeError);
    for (const bad of [null, false, new Date(), { ...record, futureMetadata: 'do not drop' }, { ...record, history: 'not an array' },
      { ...record, current: undefined }, { ...record, projectId: 'project-a', history: ['valid', 1] }, getter, hidden, symbol, sparse, historyGetter, historyHidden, historySymbol, missing, displacedIndex]) {
      assert.throws(() => validateProjectCheckpoint(bad as ProjectCheckpoint, 'project-a'), /PROJECT_INVALID_CHECKPOINT/);
    }
    const plain = Object.assign(Object.create(null), record);
    assert.equal(validateProjectCheckpoint(plain, 'project-a'), plain);
    for (const bad of [{ ...record, version: 2 }, { ...record, projectId: 'other' }, { ...record, revision: 0 },
      { ...record, revision: Number.MAX_SAFE_INTEGER }, { ...record, current: false }, { ...record, history: ['x', 2] },
      { ...record, history: Array(21).fill('x') }]) assert.throws(() => validateProjectCheckpoint(bad as ProjectCheckpoint, 'project-a'), /PROJECT_INVALID_CHECKPOINT/);
    for (const source of ['{', serializeNpcProject(fresh('other'))]) assert.throws(() => validateProjectCheckpoint({ ...record, current: source }, 'project-a'), /PROJECT_CHECKPOINT_IDENTITY/);
    const real = storeFor();
    for (const corrupt of ['wrong-content', 'wrong-revision']) {
      const store: ProjectStore = { ...real, write: async (_id, expected, raw) => ({ ...record,
        revision: expected + (corrupt === 'wrong-revision' ? 2 : 1), current: corrupt === 'wrong-content' ? serializeNpcProject(renamed(original, 'Unrequested')) : raw }) };
      const session = createProjectSession(original, store); await session.start();
      await assert.rejects(session.save(), /PROJECT_INVALID_WRITE_RECEIPT/);
      await assert.rejects(session.replace(original, () => true), /PROJECT_INVALID_WRITE_RECEIPT/);
      assert.equal(session.export(), current);
    }
    const session = createProjectSession(original, real); await session.start();
    assert.throws(() => session.update(fresh('other')), /PROJECT_SESSION_IDENTITY/);
    await assert.rejects(session.replace(fresh('other'), () => true), /PROJECT_SESSION_IDENTITY/);
    await assert.rejects(storeFor().write('other', 0, current, false), /PROJECT_INVALID_WRITE/);
    await assert.rejects(storeFor().write('project-a', -1, current, false), /PROJECT_INVALID_WRITE/);
    await assert.rejects(storeFor().write('project-a', 0, 'broken', false), /PROJECT_INVALID_WRITE/);
  });

  it('rejects unexpected storage record shapes and failed puts instead of resolving on request success', async () => {
    const factory = new IDBFactory(), store = storeFor(factory);
    await store.write('project-a', 0, serializeNpcProject(fresh()), false);
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () { throw new Error('Permission denied'); };
    try { await assert.rejects(store.write('project-a', 1, serializeNpcProject(fresh()), false), /Permission denied/); }
    finally { IDBObjectStore.prototype.put = originalPut; }
    assert.equal((await store.read('project-a'))!.revision, 1);
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(PROJECT_DATABASE, PROJECT_DATABASE_VERSION); request.onsuccess = () => resolve(request.result as unknown as IDBDatabase); request.onerror = reject;
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('projects', 'readwrite'); transaction.objectStore('projects').put({ version: 17, original: 'retained' }, 'project-a');
      transaction.oncomplete = () => resolve(); transaction.onabort = reject;
    }); database.close();
    await assert.rejects(store.read('project-a'), /PROJECT_INVALID_CHECKPOINT/);
  });
});
