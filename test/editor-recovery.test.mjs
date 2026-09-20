import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { createRecoveryStore, validateRecoveryRecord } from '../ui/src/recoveryStore.js';
import { createEditorRecovery } from '../ui/src/editorRecovery.js';
import { getFailedRecovery } from '../ui/src/workspaceImport.js';

registerAllBlocks(Blockly);
const root = text => ({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: text } }] } });
const raw = (text, name = 'draft') => JSON.stringify({ name, state: root(text) });
const textOf = workspace => workspace.getBlocksByType('npc_greeting', false)[0].getFieldValue('TEXT');
const refusal = () => false;
const approval = () => true;

describe('Durable editor recovery', () => {
  const workspaces = [];
  const fixture = (store, name = 'draft') => {
    const workspace = new Blockly.Workspace(); workspaces.push(workspace);
    const names = { value: name }, messages = [];
    const manager = createEditorRecovery({ Blockly, workspace, store,
      getName: () => names.value, setName: value => { names.value = value; }, report: message => messages.push(message) });
    return { workspace, names, messages, manager };
  };
  beforeEach(() => Blockly.Events.disable());
  afterEach(() => { for (const workspace of workspaces.splice(0)) workspace.dispose(); Blockly.Events.enable(); });

  it('persists drafts and exact script names across new editor instances, including empty workspaces', async () => {
    const store = createRecoveryStore(new IDBFactory()), a = fixture(store, 'my authored name');
    assert.equal(a.manager.hasUnsavedWork(), true);
    assert.equal(await a.manager.start(), false);
    Blockly.serialization.workspaces.load(root('Authored'), a.workspace);
    const saving = a.manager.save(); assert.equal(a.manager.hasUnsavedWork(), true); await saving;
    await a.manager.save(); assert.equal((await store.read()).revision, 1);
    assert.equal(a.manager.hasUnsavedWork(), false);
    const b = fixture(store);
    assert.equal(await b.manager.start(), true);
    assert.equal(textOf(b.workspace), 'Authored'); assert.equal(b.names.value, 'my authored name');
    assert.equal(b.manager.hasUnsavedWork(), false);
    b.names.value = ''; b.workspace.clear(); await b.manager.save();
    const c = fixture(store); assert.equal(await c.manager.start(), true);
    assert.equal(c.names.value, ''); assert.equal(c.workspace.getAllBlocks(false).length, 0);
  });

  it('keeps a pre-replacement checkpoint and makes explicit recovery reversible', async () => {
    const store = createRecoveryStore(new IDBFactory()), a = fixture(store, 'before');
    await a.manager.start(); Blockly.serialization.workspaces.load(root('Original'), a.workspace);
    await a.manager.beforeReplace();
    Blockly.serialization.workspaces.load(root('Imported'), a.workspace); a.names.value = 'after'; await a.manager.save();
    assert.equal(await a.manager.restore(true, refusal), false);
    assert.equal(textOf(a.workspace), 'Imported');
    assert.equal(await a.manager.restore(true, approval), true);
    assert.equal(textOf(a.workspace), 'Original'); assert.equal(a.names.value, 'before');
    assert.equal(await a.manager.restore(true, approval), true);
    assert.equal(textOf(a.workspace), 'Imported'); assert.equal(a.names.value, 'after');
    assert.deepEqual(await a.manager.exportSaved(), await store.read());
  });

  it('serializes competing tabs and refuses stale autosaves without discarding either live draft', async () => {
    const store = createRecoveryStore(new IDBFactory()), a = fixture(store), b = fixture(store);
    await a.manager.start(); await b.manager.start();
    Blockly.serialization.workspaces.load(root('Tab A'), a.workspace);
    Blockly.serialization.workspaces.load(root('Tab B'), b.workspace);
    const results = await Promise.allSettled([a.manager.save(), b.manager.save()]);
    assert.equal(results[0].status, 'fulfilled'); assert.equal(results[1].status, 'rejected');
    assert.match(results[1].reason.message, /RECOVERY_CONFLICT/);
    assert.equal(textOf(b.workspace), 'Tab B'); assert.equal(b.manager.hasUnsavedWork(), true);
    assert.match(b.messages.at(-1), /RECOVERY_CONFLICT/);
    await b.manager.restore(false, approval);
    assert.equal(textOf(b.workspace), 'Tab A');
    assert.match((await store.read()).previous, /Tab B/);
    await assert.rejects(a.manager.beforeReplace(), /RECOVERY_CONFLICT/);
  });

  it('does not overwrite edits made before or during startup recovery', async () => {
    const store = createRecoveryStore(new IDBFactory()); await store.write(0, raw('Saved'));
    const a = fixture(store); Blockly.serialization.workspaces.load(root('Existing'), a.workspace);
    assert.equal(await a.manager.start(), true); assert.equal(textOf(a.workspace), 'Existing');
    await assert.rejects(a.manager.save(), /RECOVERY_NOT_READY/);
    let release;
    const delayed = { ...store, read: () => new Promise(resolve => { release = resolve; }) };
    const b = fixture(delayed), starting = b.manager.start();
    Blockly.serialization.workspaces.load(root('While reading'), b.workspace);
    release(await store.read()); assert.equal(await starting, true);
    assert.equal(textOf(b.workspace), 'While reading'); assert.match(b.messages.at(-1), /RECOVERY_AVAILABLE/);
    assert.match((await store.read()).current, /Saved/);
    const fresh = createRecoveryStore(new IDBFactory());
    const c = fixture({ ...fresh, read: () => new Promise(resolve => { release = resolve; }) });
    const startingFresh = c.manager.start();
    Blockly.serialization.workspaces.load(root('Early draft'), c.workspace);
    release(undefined); assert.equal(await startingFresh, false);
    assert.match((await fresh.read()).current, /Early draft/);
    const other = createRecoveryStore(new IDBFactory()), d = fixture(other);
    Blockly.serialization.workspaces.load(root('Existing first draft'), d.workspace);
    assert.equal(await d.manager.start(), false);
    assert.match((await other.read()).current, /Existing first draft/);
  });

  it('retains corrupt or unsupported saved records and allows raw recovery export', async () => {
    for (const current of ['{', 'null', JSON.stringify({ name: 3 }), JSON.stringify({name:'x'.repeat(1025)}),
      ' '.repeat(2 * 1024 * 1024 + 8193), JSON.stringify({ name: 'bad', state: { ignored: {} } })]) {
      const store = createRecoveryStore(new IDBFactory()); await store.write(0, current);
      const a = fixture(store); assert.equal(await a.manager.start(), true);
      assert.match(a.messages.at(-1), /Recovery unavailable/);
      assert.equal(a.workspace.getAllBlocks(false).length, 0);
      assert.equal((await a.manager.exportSaved()).current, current);
      await assert.rejects(a.manager.beforeReplace(), /RECOVERY_NOT_READY/);
    }
    const broken = { version: 19, current: 'retained' };
    const a = fixture({ read: async () => broken });
    assert.equal(await a.manager.start(), true); assert.deepEqual(await a.manager.exportSaved(), broken);
    const store = createRecoveryStore(new IDBFactory()); await store.write(0, raw('Saved'));
    const b = fixture(store); await b.manager.start();
    await assert.rejects(b.manager.restore(true, approval), /RECOVERY_NO_PREVIOUS/);
  });

  it('reports storage failure, name limits and unsaved changes without poisoning later queued saves', async () => {
    const real = createRecoveryStore(new IDBFactory()); let denied = true;
    const store = { ...real, write: (...args) => { if (denied) throw new Error('QuotaExceededError'); return real.write(...args); } };
    const a = fixture(store); await a.manager.start();
    Blockly.serialization.workspaces.load(root('Retained'), a.workspace);
    await assert.rejects(a.manager.save(), /QuotaExceededError/); assert.equal(a.manager.hasUnsavedWork(), true);
    assert.equal(await real.read(), undefined);
    denied = false; await a.manager.save(); assert.equal(a.manager.hasUnsavedWork(), false);
    const originalSave = Blockly.serialization.workspaces.save;
    Blockly.serialization.workspaces.save = () => { throw new Error('serialization failure'); };
    try { assert.equal(a.manager.hasUnsavedWork(), true); }
    finally { Blockly.serialization.workspaces.save = originalSave; }
    a.names.value = 'x'.repeat(1025); await assert.rejects(a.manager.save(), /RECOVERY_NAME_LIMIT/);
    a.names.value = 'repaired'; await a.manager.save();
    const inaccessible = fixture(createRecoveryStore(undefined));
    assert.equal(await inaccessible.manager.start(), true); assert.match(inaccessible.messages.at(-1), /Recovery unavailable/);
    const invalidName = fixture(real, 12);
    assert.equal(await invalidName.manager.start(), true); assert.match(invalidName.messages.at(-1), /RECOVERY_NAME_LIMIT/);
    const changing = fixture({ ...real, write: async (...args) => {
      const record = await real.write(...args); changing.names.value = 'changed during save'; return record;
    } });
    await changing.manager.start(); changing.names.value = 'first'; await changing.manager.save();
    assert.equal(changing.messages.at(-1), 'Draft changed; save pending');
  });

  it('rejects name and workspace edits during an asynchronous explicit recovery', async () => {
    for (const changeName of [false, true]) {
      const real = createRecoveryStore(new IDBFactory()); await real.write(0, raw('Saved'));
      const store = { ...real, write: async (...args) => {
        const record = await real.write(...args);
        if (changeName) a.names.value = 'Changed'; else a.workspace.newBlock('npc_say');
        return record;
      } };
      const a = fixture(store); await a.manager.start();
      const before = JSON.stringify({ name: a.names.value, state: Blockly.serialization.workspaces.save(a.workspace) });
      await assert.rejects(a.manager.restore(false, approval), /WORKSPACE_CHANGED/);
      assert.equal((await real.read()).previous, before);
    }
  });

  it('retains the durable original after replacement and rollback both fail', async () => {
    const store = createRecoveryStore(new IDBFactory()); await store.write(0, raw('Original'));
    const a = fixture(store); await a.manager.start();
    const load = Blockly.serialization.workspaces.load;
    Blockly.serialization.workspaces.load = (state, workspace) => {
      if (workspace === a.workspace) { workspace.clear(); throw new Error('render failure'); }
      return load(state, workspace);
    };
    try {
      await assert.rejects(a.manager.restore(false, approval), /WORKSPACE_RECOVERY_FAILED/);
      assert.ok(getFailedRecovery(a.workspace));
      await assert.rejects(a.manager.save(), /WORKSPACE_RECOVERY_REQUIRED/);
    } finally { Blockly.serialization.workspaces.load = load; }
    const b = fixture(store); assert.equal(await b.manager.start(), true); assert.equal(textOf(b.workspace), 'Original');
  });
});

describe('IndexedDB recovery adapter boundaries', () => {
  it('validates every record discriminator and never overwrites an invalid record', async () => {
    const valid = { version: 1, revision: 1, current: '{}', previous: null };
    for (const value of [null, { ...valid, version: 2 }, { ...valid, revision: 1.5 }, { ...valid, revision: 0 },
      { ...valid, revision: Number.MAX_SAFE_INTEGER }, { ...valid, current: 3 }, { ...valid, previous: {} }]) {
      assert.throws(() => validateRecoveryRecord(value), /RECOVERY_INVALID_RECORD/);
    }
    const factory = new IDBFactory(), store = createRecoveryStore(factory);
    await store.write(0, '{}');
    await assert.rejects(store.write(1, 5), /RECOVERY_INVALID_RECORD/);
    assert.equal((await store.read()).revision, 1);
  });

  it('waits for transaction completion and rolls back an abort after put success', async () => {
    const factory = new IDBFactory(), store = createRecoveryStore(factory); await store.write(0, 'before');
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(...args) {
      const request = put.apply(this, args);
      request.addEventListener('success', () => this.transaction.abort());
      return request;
    };
    try { await assert.rejects(store.write(1, 'after'), /RECOVERY_ABORTED/); }
    finally { IDBObjectStore.prototype.put = put; }
    assert.equal((await store.read()).current, 'before');
  });

  it('closes connections on blocked, version-change and synchronous setup failures', async () => {
    let closed = 0, created = 0;
    const request = {}, transaction = { objectStore: () => ({ get: () => ({}) }) };
    const db = { close: () => { closed++; }, createObjectStore: () => { created++; }, transaction: () => transaction };
    const store = createRecoveryStore({ open: () => request });
    let pending = store.read(); request.result = db; request.onupgradeneeded();
    request.onblocked(); await assert.rejects(pending, /RECOVERY_BLOCKED/); request.onsuccess();
    assert.equal(closed, 1); assert.equal(created, 1);
    pending = store.read(); request.error = new Error('denied'); request.onerror(); await assert.rejects(pending, /denied/);
    pending = store.read(); request.onsuccess(); db.onversionchange(); transaction.oncomplete(); await pending;
    assert.equal(closed, 3);
    pending = store.read(); request.onsuccess(); transaction.error = new Error('I/O failure'); transaction.onabort();
    await assert.rejects(pending, /I\/O failure/);
    db.transaction = () => { throw new Error('closed database'); };
    pending = store.read(); request.onsuccess(); await assert.rejects(pending, /closed database/);
  });
});
