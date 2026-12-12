import assert from 'node:assert/strict';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { createNpcProject, prepareNpcProjectLoadAsync, serializeNpcProject } from '../src/project/NpcProject.js';
import * as sessionApi from '../src/project/ProjectSession.js';
import { createProjectSession, validateProjectCheckpoint, validateProjectCheckpointEnvelope, readProjectCheckpoint, readProjectCheckpointAsync, type ProjectCheckpoint, type ProjectStore } from '../src/project/ProjectSession.js';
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
  it('shares only the same immutable read for the original or canonical project bytes', async () => {
    const initial = fresh(), raw = JSON.stringify(initial);
    const prepared = await prepareNpcProjectLoadAsync(raw, async () => {});
    const canonical = serializeNpcProject(initial);
    for (const source of [raw, canonical]) {
      const { session } = await sessionApi.createProjectSessionFromText(source, storeFor(), undefined, prepared.project);
      assert.equal(session!.projectView(), prepared.project);
      assert.equal(session!.export(), canonical);
    }
    const foreign = Object.freeze(structuredClone(initial));
    const detached = await sessionApi.createProjectSessionFromText(raw, storeFor(), undefined, foreign);
    assert.notEqual(detached.session!.projectView(), foreign);
    const changed = await sessionApi.createProjectSessionFromText(JSON.stringify(renamed(initial, 'New')), storeFor(), undefined, prepared.project);
    assert.equal(changed.session!.projectView().project.name, 'New');
    const invalid = await sessionApi.createProjectSessionFromText('{', storeFor(), undefined, prepared.project);
    assert.equal(invalid.session, null);
  });

  it('admits an ordinary receipt completely without preparing an unused canonical immutable session snapshot', async () => {
    const project = fresh(); project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value, enabled: true }));
    const raw = serializeNpcProject(project), record: ProjectCheckpoint = { version: 1, projectId: project.project.id, revision: 1, current: raw, history: [] };
    const stringify = JSON.stringify, freeze = Object.freeze; let pretty = 0, frozenProjects = 0, yields = 0;
    const observedStringify: typeof JSON.stringify = function (value: any, replacer?: any, space?: any) {
      if (value?.format === 'npc-project' && space === 2) pretty++;
      return Reflect.apply(stringify, this, [value, replacer, space]);
    };
    const observedFreeze: typeof Object.freeze = function (value: any) {
      if (value?.format === 'npc-project') frozenProjects++;
      return Reflect.apply(freeze, this, [value]);
    };
    JSON.stringify = observedStringify; Object.freeze = observedFreeze;
    let admitted;
    try { admitted = await readProjectCheckpointAsync(record, project.project.id, async () => { yields++; }); }
    finally { JSON.stringify = stringify; Object.freeze = freeze; }
    assert.ok(yields > 5); assert.equal(pretty, 0); assert.equal(frozenProjects, 0);
    assert.deepEqual(admitted.project, project); assert.equal(Object.isFrozen(admitted.project), false);
    assert.equal(Object.hasOwn(admitted, 'canonical'), false);
    admitted.project.project.name = 'Detached receipt'; assert.equal(project.project.name, 'Original');
    assert.equal(observedStringify({ plain: true }), stringify({ plain: true }));
    assert.equal(observedStringify(null), 'null');
    assert.equal(observedStringify(project, null, 2), stringify(project, null, 2)); assert.equal(pretty, 1);
    assert.deepEqual(observedFreeze({ plain: true }), { plain: true });
    assert.equal(observedFreeze(null), null);
    assert.equal(observedFreeze(admitted.project), admitted.project); assert.equal(frozenProjects, 1);
    for (const current of ['{', serializeNpcProject(fresh('foreign-prepared-owner'))]) {
      const session = createProjectSession(project, { ...storeFor(), read: async () => ({ ...record, current }) });
      await assert.rejects(session.start(true), /PROJECT_CHECKPOINT_IDENTITY/);
      assert.equal(session.export(), raw);
    }
  });

  it('creates a paced raw-text session from one private admission, retaining canonical bytes without a second parse', async () => {
    const initial = fresh(); initial.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value, enabled: true }));
    const raw = serializeNpcProject(initial), parse = JSON.parse; let calls = 0, yields = 0;
    JSON.parse = function (source, ...rest) { calls++; assert.equal(source, raw); assert.equal(this, JSON); assert.equal(rest.length, 0); return initial; };
    let preparing;
    try {
      preparing = sessionApi.createProjectSessionFromText(raw, storeFor(), async () => { yields++; initial.project.name = 'Caller mutation'; });
    } finally { JSON.parse = parse; }
    const result = await preparing, session = result.session!;
    assert.equal(calls, 1); assert.ok(yields > 5); assert.deepEqual(result.diagnostics, []);
    assert.equal(session.export(), raw); assert.equal(session.projectView().project.name, 'Original');
    assert.ok(Object.isFrozen(session.projectView().presentation.navigation.rows));
    assert.equal(Object.isFrozen(initial), false); assert.equal(initial.project.name, 'Caller mutation');
    const publicCopy = session.project(); publicCopy.project.name = 'Public mutation';
    assert.equal(session.projectView().project.name, 'Original'); assert.equal(session.hasUnsavedWork(), true);
    await session.start(); await session.save(); assert.equal(session.hasUnsavedWork(), false);
    const malformed = await sessionApi.createProjectSessionFromText('{}', storeFor());
    assert.equal(malformed.session, null); assert.equal(malformed.diagnostics[0].code, 'PROJECT_FORMAT');
    const defaults = await sessionApi.createProjectSessionFromText(raw, storeFor());
    assert.equal(defaults.session!.export(), raw); assert.equal(defaults.session!.projectView().project.name, 'Original');
    const failure = new Error('Construction task refused');
    await assert.rejects(sessionApi.createProjectSessionFromText(raw, storeFor(), async () => { throw failure; }), error => error === failure);
    let coercions = 0;
    const receipt = { validated: true, toString() { coercions++; return raw; } };
    await assert.rejects(sessionApi.createProjectSessionFromText(receipt as any, storeFor()), /PROJECT_TEXT_REQUIRED/);
    assert.equal(coercions, 0); assert.equal(Object.isFrozen(receipt), false);
    assert.equal(receipt.toString(), raw); assert.equal(coercions, 1, 'positive control proves coercion would be observed');
  });

  it('restores a privately admitted canonical checkpoint without replaying generic synchronous DTO validation', async () => {
    const initial = fresh(); initial.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
    const raw = JSON.stringify(initial), expected = serializeNpcProject(initial);
    const store = storeFor(); await store.write(initial.project.id, 0, raw, true);
    const descriptors = Object.getOwnPropertyDescriptors; let observe = descriptors, calls = 0, armed = false;
    const session = createProjectSession(initial, store, async () => {
      if (!armed) {
        armed = true;
        observe = function (value) { if ((value as any).format === 'npc-project') calls++; return Reflect.apply(descriptors, this, [value]); };
        Object.getOwnPropertyDescriptors = observe;
      }
    });
    try { await session.start(true); session.projectView(); }
    finally { Object.getOwnPropertyDescriptors = descriptors; }
    assert.ok(armed); assert.equal(calls, 0); assert.equal(session.export(), expected); assert.equal(session.hasUnsavedWork(), false);
    const plain = { plain: true }; assert.deepEqual(observe(plain), descriptors(plain)); assert.equal(calls, 0);
    assert.deepEqual(observe(initial), descriptors(initial)); assert.equal(calls, 1, 'positive control proves the observer detects a generic project traversal');
  });

  it('keeps the existing immutable view and full document during equivalent durable recovery', async () => {
    const initial = fresh();
    initial.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
    const raw = serializeNpcProject(initial), store = storeFor();
    await store.write(initial.project.id, 0, raw, true);
    const session = createProjectSession(initial, store), before = session.projectView();
    const operation = session.token();
    assert.equal(await session.start(), true);
    assert.equal(session.projectView(), before);
    assert.equal(session.export(), raw);
    assert.equal(session.hasUnsavedWork(), false);
    assert.equal(session.token(), operation + 1);
    const recovered = session.project(); recovered.project.name = 'Detached edit';
    assert.equal(session.projectView(), before);
    assert.equal(session.projectView().project.name, initial.project.name);
  });

  it('detaches even a small custom-store receipt before yielding to another microtask', async () => {
    const initial = fresh(), current = serializeNpcProject(initial);
    const record: ProjectCheckpoint = { version: 1, projectId: initial.project.id, revision: 1, current, history: [] };
    let observed = -1;
    const store: ProjectStore = {
      read: async () => {
        queueMicrotask(() => queueMicrotask(() => { (record as any).revision = 18; (record as any).current = '{}'; }));
        return record;
      },
      write: async (projectId, expectedRevision, raw) => {
        observed = expectedRevision;
        return { version: 1, projectId, revision: expectedRevision + 1, current: raw, history: [] };
      },
    };
    const session = createProjectSession(initial, store); await session.start(true); await session.save(true);
    assert.equal(observed, 1, 'the originally admitted revision, never the later caller mutation');
    assert.equal(session.export(), current);
  });

  it('owns paced checkpoint envelopes before yielding and retains complete identity and scheduler failure guards', async () => {
    const initial = fresh(); initial.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value, enabled: true }));
    const raw = serializeNpcProject(initial), record: ProjectCheckpoint = { version: 1, projectId: initial.project.id, revision: 1, current: raw, history: [raw] };
    let changed = false;
    const admitted = await readProjectCheckpointAsync(record, initial.project.id, async () => {
      changed = true; (record as any).current = '{}'; (record as any).revision = 18; (record.history as string[])[0] = 'foreign';
    });
    assert.ok(changed); assert.notEqual(admitted.checkpoint, record);
    assert.equal(admitted.checkpoint.current, raw); assert.equal(admitted.checkpoint.revision, 1);
    assert.deepEqual(admitted.checkpoint.history, [raw]); assert.deepEqual(admitted.project, initial);
    for (const current of ['{' + ' '.repeat(70 * 1024), serializeNpcProject({ ...initial, project: { ...initial.project, id: 'foreign' } })]) {
      await assert.rejects(readProjectCheckpointAsync({ ...record, current }, initial.project.id, async () => {}), /PROJECT_CHECKPOINT_IDENTITY/);
    }
    await assert.rejects(readProjectCheckpointAsync({ ...record, version: 2 } as any, initial.project.id, async () => {}), /PROJECT_INVALID_CHECKPOINT/);
    const failure = new Error('Host task refused');
    await assert.rejects(readProjectCheckpointAsync({ ...record, current: raw }, initial.project.id, async () => { throw failure; }), error => error === failure);
    const denied = createProjectStore(new IDBFactory(), async () => { throw failure; });
    await assert.rejects(denied.write(initial.project.id, 0, raw), error => error === failure);
    for (const [id, revision, current] of [['foreign', 0, raw], [initial.project.id, -1, raw], [initial.project.id, 0, ' '.repeat(70 * 1024) + '{}']] as const) {
      await assert.rejects(createProjectStore(new IDBFactory()).write(id, revision, current), /PROJECT_INVALID_WRITE/);
    }
  });

  it('guards session recovery and saved-history authorization after paced receipt reads without overwriting newer work', async () => {
    const initial = fresh(); initial.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value, enabled: true }));
    const raw = serializeNpcProject(initial), ordinary = storeFor(); await ordinary.write(initial.project.id, 0, raw, true);
    const changed = renamed(initial, 'During paced recovery'); let armed = false, edited = false;
    const session = createProjectSession(initial, ordinary, async () => {
      if (armed && !edited) { edited = true; session.update(changed); }
    });
    armed = true; await assert.rejects(session.start(true), /PROJECT_STALE_RECOVERY/);
    assert.equal(session.project().project.name, changed.project.name);
    armed = false; await session.start(true); edited = false; armed = true;
    await assert.rejects(session.authorizeSavedHistory(initial), /PROJECT_STALE_UPDATE/);
    assert.equal(session.project().project.name, changed.project.name);
    const defaultScheduler = createProjectSession(initial, ordinary); await defaultScheduler.start(true);
    assert.equal(defaultScheduler.export(), raw);
  });

  it('checks a prepared write receipt against the dispatched revision while a later edit stays unsaved', async () => {
    const initial = fresh(); initial.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
    const raw = serializeNpcProject(initial);
    const writes: ProjectCheckpoint[] = [];
    let yields = 0, release: (() => void) | undefined, hold = false;
    const store: ProjectStore = {
      read: async () => undefined,
      write: async (projectId, expected, current) => {
        const receipt = { version: 1 as const, projectId, revision: expected + 1, current, history: [raw] };
        writes.push(receipt);
        if (hold) await new Promise<void>(resolve => { release = resolve; });
        return receipt;
      },
    };
    const { session } = await sessionApi.createProjectSessionFromText(raw, store, async () => { yields++; });
    assert.ok(session); await session.start();
    const next = serializeNpcProject(renamed(initial, 'Newer edit'));
    const prepared = await session.prepareUpdateAsync(next, async () => {});
    assert.ok(prepared);
    hold = true; yields = 0;
    const saving = session.save();
    while (!release) await new Promise(resolve => setImmediate(resolve));
    prepared.commit();
    assert.equal(session.hasUnsavedWork(), true);
    release(); await saving;
    assert.equal(yields, 0, 'the receipt matches the complete admitted bytes dispatched before the edit');
    assert.equal(session.export(), next);
    assert.equal(session.hasUnsavedWork(), true);
    hold = false; await session.save();
    assert.deepEqual(writes.map(({ current, revision }) => [current, revision]), [[raw, 1], [next, 2]]);
    assert.equal(session.hasUnsavedWork(), false);
  });

  it('rejects malformed, stale or substituted write receipts for a prepared snapshot and re-admits with a changed parser', async () => {
    const initial = fresh(); initial.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
    const raw = serializeNpcProject(initial), substituted = serializeNpcProject(renamed(initial, 'Unexpected revision'));
    const valid: ProjectCheckpoint = { version: 1, projectId: initial.project.id, revision: 1, current: raw, history: [] };
    let received = valid, yields = 0;
    const store: ProjectStore = { read: async () => undefined, write: async () => received };
    const { session } = await sessionApi.createProjectSessionFromText(raw, store, async () => { yields++; });
    assert.ok(session); await session.start();
    for (const [receipt, code] of [
      [{ ...valid, history: new Array(1) }, 'PROJECT_INVALID_CHECKPOINT'],
      [{ ...valid, revision: 2 }, 'PROJECT_INVALID_WRITE_RECEIPT'],
      [{ ...valid, current: substituted }, 'PROJECT_INVALID_WRITE_RECEIPT'],
      [{ ...valid, current: '{' }, 'PROJECT_CHECKPOINT_IDENTITY'],
    ] as const) {
      received = receipt;
      await assert.rejects(session.save(), new RegExp(code));
      assert.equal(session.export(), raw);
      assert.equal(session.hasUnsavedWork(), true);
    }
    const parse = JSON.parse; let reads = 0;
    received = valid;
    JSON.parse = function (text, ...args) {
      reads++; return Reflect.apply(parse, this, [text, ...args]);
    };
    try { await session.save(); }
    finally { JSON.parse = parse; }
    assert.ok(yields > 5, 'the substituted document still passes through full admission before it is refused');
    assert.equal(reads, 1, 'a changed parser cannot use the exact-byte proof');
    assert.equal(session.hasUnsavedWork(), false);
  });

  it('paces large input, existing checkpoint, selection and session receipts with no transaction kept alive across host tasks', async () => {
    const factory = new IDBFactory(), initial = fresh();
    initial.presentation.navigation.rows = Array.from({ length: 6000 }, (_, i) => ({ value: i, enabled: true }));
    const raw = serializeNpcProject(initial); let yields = 0;
    const yieldTask = async () => { yields++; await new Promise(resolve => setTimeout(resolve, 0)); };
    const store = createProjectStore(factory, yieldTask);
    await store.write(initial.project.id, 0, raw, true); assert.ok(yields > 5, 'large input admission yields before storage');
    yields = 0; assert.equal((await store.read(initial.project.id)).current, raw); assert.ok(yields > 5);
    yields = 0; await store.remember(initial.project.id, null); assert.ok(yields > 5);
    yields = 0; await store.write(initial.project.id, 1, raw, true); assert.ok(yields > 10, 'new input and old stored bytes both fully admitted');
    const session = createProjectSession(initial, store, yieldTask); await session.start(true);
    yields = 0; await session.save(true); assert.ok(yields > 15, 'session receipt independently admitted cooperatively');
    assert.equal(session.hasUnsavedWork(), false); assert.equal(session.export(), raw);
    assert.equal((await store.read(initial.project.id)).revision, 3);
    yields = 0; await store.write(initial.project.id, 3, serializeNpcProject(fresh()), false);
    assert.ok(yields > 5, 'a small replacement still paces admission of the actual large previous record');
    assert.equal((await store.read(initial.project.id)).revision, 4);
  });

  it('refuses a changed actual envelope before write or selection after an operation-local paced admission', async () => {
    const initial = fresh(); initial.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value, enabled: true }));
    const raw = serializeNpcProject(initial); assert.ok(raw.length > 64 * 1024);
    for (const mode of ['write', 'select']) for (const change of ['current', 'history', 'history-content', 'revision', 'missing', 'malformed']) {
      const factory = new IDBFactory(), ordinary = storeFor(factory);
      const record = await ordinary.write(initial.project.id, 0, raw, true);
      let phase = 0, changed = false, retained;
      const store = createProjectStore(factory, async () => {
        // Observe the actual preflight read, keeping JSON.parse native so the
        // ordinary owned-tree pacing remains exercised. A replaced host parser
        // must detach its mutable DTO synchronously before any host yield.
        if (phase < 1 || changed) return;
        changed = true;
        const database = await new Promise<IDBDatabase>(resolve => {
          const request = factory.open(PROJECT_DATABASE, PROJECT_DATABASE_VERSION); request.onsuccess = () => resolve(request.result as unknown as IDBDatabase);
        });
        try {
          retained = change === 'malformed' ? { version: 99, current: 'retain corrupt envelope' }
            : { ...record, current: change === 'current' ? serializeNpcProject(renamed(initial, 'Other actual bytes')) : record.current,
              revision: record.revision + (change === 'revision' ? 1 : 0),
              history: change === 'history' ? [] : change === 'history-content' ? ['foreign history bytes'] : [...record.history] };
          await new Promise<void>((resolve, reject) => {
            const tx = database.transaction('projects', 'readwrite');
            if (change === 'missing') tx.objectStore('projects').delete(initial.project.id);
            else tx.objectStore('projects').put(retained, initial.project.id);
            tx.oncomplete = () => resolve(); tx.onabort = reject;
          });
        } finally { database.close(); }
      });
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (...args) { phase++; return Reflect.apply(get, this, args); };
      try {
        await assert.rejects(mode === 'write' ? store.write(initial.project.id, 1, raw, false) : store.remember(initial.project.id, null),
          /PROJECT_STORAGE_CONFLICT|PROJECT_INVALID_CHECKPOINT/, mode + ':' + change);
      } finally { IDBObjectStore.prototype.get = get; }
      assert.ok(changed); assert.equal(await ordinary.navigation(), undefined);
      assert.deepEqual(await ordinary.readRaw(initial.project.id), change === 'missing' ? undefined : retained);
    }
  });

  it('admits one input/old-record read per storage operation, retaining full checkpoint and navigation guards', async () => {
    const project = fresh(), raw = serializeNpcProject(project), store = storeFor();
    const native = JSON.parse; let calls = 0;
    JSON.parse = function (...args) { calls++; return Reflect.apply(native, this, args); };
    try {
      await store.write(project.project.id, 0, raw, true);
      assert.equal(calls, 1, 'one fresh input admission, not a second parse of the internally constructed receipt');
      calls = 0; await store.remember(project.project.id, null);
      assert.equal(calls, 1, 'the selected dialogue uses the same privately admitted stored project');
      calls = 0; await store.write(project.project.id, 1, raw, true);
      assert.equal(calls, 2, 'new input and actual previous checkpoint each remain fully checked');
      calls = 0; assert.equal((await store.read(project.project.id))!.revision, 2); assert.equal(calls, 1);
    } finally { JSON.parse = native; }
  });
  it('never turns an envelope or an earlier parsed read into storage authority for changed current bytes', async () => {
    const project = fresh(), current = serializeNpcProject(project), store = storeFor();
    const record = await store.write(project.project.id, 0, current, true);
    const read = readProjectCheckpoint(record, project.project.id);
    assert.equal(read.checkpoint, record); assert.deepEqual(read.project, project);
    read.project.project.name = 'Mutated earlier read';
    assert.equal(readProjectCheckpoint(record, project.project.id).project.project.name, project.project.name);
    const malformed = { ...record, current: '{malformed' };
    assert.equal(validateProjectCheckpointEnvelope(malformed, project.project.id), malformed, 'only the envelope is checked by this explicit helper');
    assert.throws(() => validateProjectCheckpoint(malformed, project.project.id), /PROJECT_CHECKPOINT_IDENTITY/);
    await assert.rejects(store.write(project.project.id, 1, malformed.current, false), /PROJECT_INVALID_WRITE/);
    await assert.rejects(store.write(project.project.id, 1, read as any, false), /PROJECT_INVALID_WRITE/);
    assert.equal((await store.read(project.project.id))!.current, current);
    await assert.rejects(store.remember(project.project.id, 'foreign-dialogue'), /PROJECT_INVALID_NAVIGATION/);
    assert.equal(await store.navigation(), undefined);
  });
  it('stages complete private immutable candidates and commits only their exact bytes and generation', async () => {
    const initial = fresh(), store = storeFor(), session = createProjectSession(initial, store); await session.start();
    const original = session.export(), candidate = renamed(initial, 'Prepared'), expected = serializeNpcProject(candidate);
    const prepared = session.prepareUpdate(expected), second = session.prepareUpdate(expected);
    assert.equal(session.export(), original); assert.ok(Object.isFrozen(prepared));
    assert.ok(Object.isFrozen(prepared.project)); assert.ok(Object.isFrozen(prepared.project.semantics.nodes));
    assert.equal(Reflect.set(prepared.project.project, 'name', 'poison'), false);
    const foreign = createProjectSession(fresh('foreign'), storeFor());
    prepared.commit.call(foreign); assert.equal(session.export(), expected);
    assert.equal(foreign.project().project.name, 'Original');
    assert.throws(() => second.commit(), /PROJECT_STALE_UPDATE/);
    assert.throws(() => prepared.commit(), /PROJECT_STALE_UPDATE/);
    assert.throws(() => session.prepareUpdate(expected, 0), /PROJECT_STALE_UPDATE/);
    assert.equal(session.undo(), true); assert.equal(session.export(), original);
    assert.equal(session.redo(), true); assert.equal(session.export(), expected);
    await session.save(); assert.equal((await store.read(initial.project.id)).current, expected);
    const before = session.projectView(), token = session.token(); session.prepareUpdate(expected).commit();
    assert.equal(session.projectView(), before); assert.equal(session.token(), token + 1);
  });
  it('refuses malformed staged data and foreign identities without mutating session authority', async () => {
    const initial = fresh(), session = createProjectSession(initial, storeFor()); await session.start();
    const before = session.export();
    for (const raw of ['{broken', '{}', JSON.stringify({ ...initial, project: { ...initial.project, name: 10 } })]) {
      assert.equal(session.prepareUpdate(raw), null); assert.equal(session.export(), before);
    }
    const foreign = session.prepareUpdate(serializeNpcProject(fresh('foreign')));
    assert.throws(() => foreign.commit(), /PROJECT_SESSION_IDENTITY/); assert.equal(session.export(), before);
    const draft = JSON.parse(before); draft.semantics.dialogues.push({ id: 'broken', name: 'Broken', npcRef: 'absent', rootNodeRef: 'absent', namespaceRef: null, persistence: null });
    const expected = serializeNpcProject(draft), prepared = session.prepareUpdate(expected);
    assert.ok(prepared); prepared.commit(); assert.equal(session.export(), expected);
    assert.equal(session.project().semantics.dialogues[0].npcRef, 'absent', 'semantic refusal drafts stay preserved, not silently repaired');
  });
  it('keeps host-parser DTOs mutable and detached from prepared byte authority', async () => {
    const initial = fresh(), session = createProjectSession(initial, storeFor()); await session.start();
    const supplied = renamed(initial, 'Host parser candidate'), original = JSON.parse, raw = serializeNpcProject(supplied);
    let calls = 0;
    JSON.parse = function (text: string) { assert.equal(this, JSON); assert.equal(text, raw); calls++; return supplied; };
    let prepared;
    try { prepared = session.prepareUpdate(raw); }
    finally { JSON.parse = original; }
    assert.equal(calls, 1); assert.equal(Object.isFrozen(supplied), false); assert.notEqual(prepared.project, supplied);
    supplied.project.name = 'Later host mutation'; prepared.commit([]);
    assert.equal(session.export(), raw); assert.equal(session.project().project.name, 'Host parser candidate');
  });
  it('owns one deeply immutable read view per current byte snapshot while keeping mutable copies detached', async () => {
    const original = fresh(), session = createProjectSession(original, storeFor()); await session.start();
    const view = session.projectView();
    assert.equal(session.projectView(), view); assert.ok(Object.isFrozen(view));
    assert.ok(Object.isFrozen(view.project)); assert.ok(Object.isFrozen(view.semantics.nodes));
    assert.equal(Reflect.set(view.project, 'name', 'poison'), false);
    const token = session.token(); session.update(original);
    assert.equal(session.token(), token + 1, 'Identical admitted bytes do not retain stale edit authority');
    assert.equal(session.projectView(), view, 'The exact unchanged byte snapshot keeps its immutable presentation owner');
    const mutable = session.project(); (mutable.presentation.navigation as any).poison = true;
    assert.equal(session.projectView().presentation.navigation.poison, undefined);
    assert.equal(session.export(), serializeNpcProject(original));
    const foreign = createProjectSession(original, storeFor()); assert.notEqual(foreign.projectView(), view);
    session.update(renamed(original, 'Changed')); const changed = session.projectView();
    assert.notEqual(changed, view); assert.equal(changed.project.name, 'Changed'); assert.equal(view.project.name, 'Original');
    assert.equal(session.undo(), true); const restored = session.projectView();
    assert.notEqual(restored, view); assert.deepEqual(restored, original);
    assert.equal(session.redo(), true); assert.notEqual(session.projectView(), changed);
    await session.save(); assert.equal(session.projectView().project.name, 'Changed');
  });
  it('admits each new update once without re-parsing the already owned source or the candidate at commit', async () => {
    const initial = fresh(), session = createProjectSession(initial, storeFor()); await session.start(); session.project();
    const candidate = structuredClone(renamed(initial, 'Single candidate admission')), raw = serializeNpcProject(candidate), parse = JSON.parse;
    const parsed: unknown[] = [];
    JSON.parse = (...args: Parameters<typeof JSON.parse>) => { parsed.push(args[0]); return parse(...args); };
    try {
      session.update(candidate); assert.deepEqual(parsed, [raw]);
      candidate.presentation.navigation.poison = 'caller mutation';
      assert.equal(session.project().project.name, 'Single candidate admission'); assert.equal(session.project().presentation.navigation.poison, undefined);
      const view = session.projectView();
      assert.ok(Object.isFrozen(view)); assert.ok(Object.isFrozen(view.presentation.navigation));
      assert.equal(Reflect.set(view.presentation.navigation, 'poison', 'view mutation'), false);
      assert.equal(session.projectView(), view);
      assert.deepEqual(parsed, [raw], 'Current reads retain the privately admitted candidate rather than parse it again');
      assert.equal(session.export(), raw);
    } finally { JSON.parse = parse; }
    assert.equal(session.undo(), true); assert.deepEqual(session.project(), initial);
    assert.equal(session.redo(), true); assert.equal(session.export(), raw);
  });
  it('retains the exact prepared large history across both directions and keeps persisted checkpoints complete', async function () {
    this.timeout(15000);
    const project = fresh(), store = storeFor();
    project.presentation.navigation.entries = Array.from({ length: 5 }, (_, index) => String(index).repeat(220000));
    const original = serializeNpcProject(project);
    const session = createProjectSession(project, store);
    await session.start();
    const previous = session.historyText();
    const raw = serializeNpcProject(renamed(project, 'Edited 🌱'));
    const prepared = await session.prepareUpdateAsync(raw, async () => {});
    assert.ok(prepared);
    assert.equal(session.historyText(), previous);
    prepared.commit();
    assert.notEqual(session.historyText(), previous);
    assert.equal(previous(), original);
    await session.save(true);
    assert.deepEqual((await store.read(project.project.id))?.history, [raw]);
    assert.equal(session.undo(), true);
    assert.equal(session.export(), original);
    assert.equal(session.redo(), true);
    assert.equal(session.export(), raw);
  });
  it('keeps the previous exact revision when processing a large history is superseded', async () => {
    const project = fresh(), store = storeFor();
    project.presentation.navigation.entries = Array.from({ length: 5 }, (_, index) => String(index).repeat(220000));
    const session = createProjectSession(project, store);
    const original = session.export();
    const raw = serializeNpcProject(fresh());
    const previous = session.historyText();
    await assert.rejects(session.prepareUpdateAsync(raw, async () => {
      session.update(renamed(project, 'New authority during history preparation'));
    }), /PROJECT_STALE_UPDATE/);
    assert.equal(previous(), original);
    assert.equal(session.projectView().project.name, 'New authority during history preparation');
    assert.equal(session.undo(), true);
    assert.equal(session.export(), original);
    assert.equal(session.undo(), false);
  });
  it('reuses only an exact serialized revision and keeps every public snapshot caller-owned', async () => {
    const original = fresh(), session = createProjectSession(original, storeFor());
    await session.start();
    const parse = JSON.parse;
    let reads = 0;
    JSON.parse = (...args: Parameters<typeof JSON.parse>) => { reads++; return parse(...args); };
    try {
      const first = session.project(), second = session.project();
      assert.deepEqual(first, original); assert.deepEqual(second, original);
      assert.notEqual(first, second); assert.notEqual(first.presentation, second.presentation);
      assert.equal(reads, 1, 'unchanged owned bytes are admitted once, not revalidated on every read');
      (first.presentation.navigation as Record<string, string>).panel = 'borrowed mutation';
      assert.deepEqual(session.project(), original);
      session.update(renamed(original, 'New revision'));
      assert.equal(reads, 2, 'Every changed candidate still crosses actual complete JSON admission');
      reads = 0;
      assert.equal(session.project().project.name, 'New revision'); session.project();
      assert.equal(reads, 0, 'Adoption already admitted these exact bytes; immutable current reads do not repeat it');
      session.undo(); assert.deepEqual(session.project(), original);
      session.redo(); assert.equal(session.project().project.name, 'New revision');
      assert.equal(session.export(), serializeNpcProject(renamed(original, 'New revision')));
    } finally { JSON.parse = parse; }
    await session.save();
    const restored = createProjectSession(original, storeFor());
    assert.deepEqual(restored.project(), original, 'a new owner has no old cache');
  });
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
