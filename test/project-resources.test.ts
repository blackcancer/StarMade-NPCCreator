import assert from 'node:assert/strict';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { createProjectResources, PROJECT_RESOURCE_DATABASE } from '../ui/src/projectResources.js';
import { createNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';
import { importProjectBlockCatalog } from '../src/project/ProjectCatalog.js';
import { projectDigest } from '../src/project/ProjectBundle.js';

const sources = { build: 'catalog-test#1', blockConfig: '<Config><Element><Block type="MOD_ORE" name="Local ore"><Deprecated>false</Deprecated><InShop>true</InShop></Block></Element></Config>', blockTypes: 'MOD_ORE=30001' };
const options = { id: 'catalog', resourceId: 'resource', name: 'Local mod', path: 'private/catalog.json' };
const create = () => createNpcProject('Private resources', { engine: sources.build, lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'resource-project');
function decorated(factory, configure) {
  return { open(name, version) {
    const request = factory.open(name, version);
    request.addEventListener('success', () => configure(request.result)); return request;
  } };
}
async function seed(factory, store, key, value) {
  await new Promise<void>((resolve, reject) => {
    const opening = factory.open(PROJECT_RESOURCE_DATABASE, 1);
    opening.onerror = reject;
    opening.onsuccess = () => {
      const db = opening.result, tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(value, key);
      tx.oncomplete = () => { db.close(); resolve(); };
    };
  });
}

describe('Private browser project resources and independent local targets', () => {
  it('persists only derived bytes and an independent import receipt, across fresh store instances', async () => {
    const imported = await importProjectBlockCatalog(create(), sources, options), factory = new IDBFactory();
    const store = createProjectResources(factory), before = serializeNpcProject(imported.project);
    await assert.rejects(store.save(imported.project, [imported.entry]), /PROJECT_PRIVATE_OR_UNDECLARED_RESOURCE/);
    assert.equal(await store.save(imported.project, [imported.entry], true, imported.fingerprint), true);
    const reopened = createProjectResources(factory);
    assert.deepEqual(await reopened.entries(imported.project), [imported.entry]);
    assert.deepEqual(await reopened.target(imported.fingerprint.catalogSha256), imported.fingerprint);
    assert.equal(serializeNpcProject(imported.project), before);
    const returned = await reopened.target(imported.fingerprint.catalogSha256); returned.build = 'mutated';
    assert.deepEqual(await reopened.target(imported.fingerprint.catalogSha256), imported.fingerprint);
    assert.equal(atob(imported.entry.content).includes('<Config>'), false);
    assert.deepEqual(await reopened.entries(create()), []);
    // A different browser importing the exact backup does not acquire source trust.
    const elsewhere = createProjectResources(new IDBFactory());
    await elsewhere.save(imported.project, [imported.entry], true);
    assert.deepEqual(await elsewhere.entries(imported.project), [imported.entry]);
    assert.equal(await elsewhere.target(imported.fingerprint.catalogSha256), undefined);
  });

  it('freezes source, bundle and independent target before hashing yields', async () => {
    const imported = await importProjectBlockCatalog(create(), sources, options), factory = new IDBFactory();
    const document = structuredClone(imported.project), entry = structuredClone(imported.entry), receipt = structuredClone(imported.fingerprint);
    const store = createProjectResources(factory, async bytes => {
      document.semantics.resources[0].path = 'changed.json'; entry.content = ''; receipt.build = 'forged';
      return projectDigest(bytes);
    });
    await store.save(document, [entry], true, receipt);
    assert.deepEqual(await createProjectResources(factory).entries(imported.project), [imported.entry]);
    assert.deepEqual(await createProjectResources(factory).target(imported.fingerprint.catalogSha256), imported.fingerprint);
  });

  it('refuses malformed documents, invalid fingerprints and unrelated target resources before writing', async () => {
    const imported = await importProjectBlockCatalog(create(), sources, options), store = createProjectResources(new IDBFactory());
    const bad = structuredClone(imported.project); bad.semantics.catalogs[0].resourceRef = 'absent';
    await assert.rejects(store.entries(bad), /PROJECT_RESOURCE_DOCUMENT_INVALID/);
    await assert.rejects(store.save(bad, [imported.entry], true), /PROJECT_RESOURCE_DOCUMENT_INVALID/);
    for (const value of [null, [], {}, { ...imported.fingerprint, extra: 1 }, { ...imported.fingerprint, build: '' },
      { ...imported.fingerprint, build: 'a'.repeat(1025) }, { ...imported.fingerprint, build: 1 },
      { ...imported.fingerprint, blockTypesSha256: 'bad' }, { ...imported.fingerprint, blockConfigSha256: 5 }]) {
      await assert.rejects(store.save(imported.project, [imported.entry], true, value), /CATALOG_LOCAL_TARGET_INVALID/);
    }
    await assert.rejects(store.save(imported.project, [imported.entry], true, { ...imported.fingerprint, catalogSha256: 'a'.repeat(64) }), /CATALOG_LOCAL_TARGET_RESOURCE/);
    await assert.rejects(store.target(1), /CATALOG_LOCAL_TARGET_INVALID/);
    await assert.rejects(store.target('bad'), /CATALOG_LOCAL_TARGET_INVALID/);
    assert.equal(await store.target(imported.fingerprint.catalogSha256), undefined);
    await assert.rejects(store.entries(imported.project), /PROJECT_RESOURCE_MISSING/);
  });

  it('refuses missing, corrupt, future, noncanonical or forged stored bytes instead of treating IndexedDB as authority', async () => {
    const imported = await importProjectBlockCatalog(create(), sources, options), factory = new IDBFactory(), store = createProjectResources(factory);
    await store.save(imported.project, [imported.entry], true, imported.fingerprint);
    for (const record of [null, [], { version: 1 }, { version: 2, content: imported.entry.content }, { version: 1, content: 5 },
      { version: 1, content: imported.entry.content, extra: true }]) {
      await seed(factory, 'resources', imported.fingerprint.catalogSha256, record);
      await assert.rejects(store.entries(imported.project), /PROJECT_RESOURCE_RECORD_INVALID/);
    }
    for (const content of ['', 'bad!', btoa(atob(imported.entry.content).replace('Local ore', 'Fake ore!'))]) {
      await seed(factory, 'resources', imported.fingerprint.catalogSha256, { version: 1, private: true, content });
      await assert.rejects(store.entries(imported.project), /PROJECT_RESOURCE_(SIZE|ENCODING|HASH)/);
    }
    await seed(factory, 'catalog-targets', imported.fingerprint.catalogSha256, { ...imported.fingerprint, catalogSha256: 'a'.repeat(64) });
    await assert.rejects(store.target(imported.fingerprint.catalogSha256), /CATALOG_LOCAL_TARGET_INVALID/);
  });

  it('does not let an imported document declassify locally private bytes or overwrite malformed stored records', async () => {
    const imported = await importProjectBlockCatalog(create(), sources, options), factory = new IDBFactory(), store = createProjectResources(factory);
    await store.save(imported.project, [imported.entry], true, imported.fingerprint);
    const declassified = structuredClone(imported.project); declassified.semantics.resources[0].private = false;
    await assert.rejects(store.entries(declassified), /PROJECT_RESOURCE_PRIVACY_DOWNGRADE/);
    await assert.rejects(store.save(declassified, [imported.entry]), /PROJECT_RESOURCE_PRIVACY_DOWNGRADE/);
    assert.deepEqual(await store.entries(imported.project), [imported.entry]);
    await seed(factory, 'resources', imported.fingerprint.catalogSha256, { version: 99 });
    await assert.rejects(store.save(imported.project, [imported.entry], true), /PROJECT_RESOURCE_RECORD_INVALID/);
    const publicStore = createProjectResources(new IDBFactory());
    await publicStore.save(declassified, [imported.entry]);
    await publicStore.save(declassified, [imported.entry]);
    await publicStore.save(imported.project, [imported.entry], true);
    await assert.rejects(publicStore.entries(declassified), /PROJECT_RESOURCE_PRIVACY_DOWNGRADE/);
  });

  it('does not acknowledge unavailable, blocked or failed opens, and closes a late blocked connection', async () => {
    const imported = await importProjectBlockCatalog(create(), sources, options), unavailable = createProjectResources(undefined);
    await assert.rejects(unavailable.save(imported.project, [imported.entry], true), /PROJECT_RESOURCE_STORAGE_UNAVAILABLE/);
    await assert.rejects(unavailable.entries(imported.project), /PROJECT_RESOURCE_STORAGE_UNAVAILABLE/);
    await assert.rejects(unavailable.target(imported.fingerprint.catalogSha256), /PROJECT_RESOURCE_STORAGE_UNAVAILABLE/);
    let closed = 0;
    const blocked = createProjectResources({ open() {
      const request: any = { result: { close: () => closed++ } };
      queueMicrotask(() => { request.onblocked(); request.onsuccess(); }); return request;
    } });
    await assert.rejects(blocked.target(imported.fingerprint.catalogSha256), /PROJECT_RESOURCE_STORAGE_BLOCKED/);
    assert.equal(closed, 1);
    const denied = createProjectResources({ open() {
      const request: any = { error: new Error('open denied') };
      queueMicrotask(() => request.onerror()); return request;
    } });
    await assert.rejects(denied.target(imported.fingerprint.catalogSha256), /open denied/);
  });

  it('prevalidates privacy aliases by hash in either order and never races private/public puts', async () => {
    const imported = await importProjectBlockCatalog(create(), sources, options);
    for (const oldPublic of [false, true]) for (const reverse of [false, true]) {
      const factory = new IDBFactory(), store = createProjectResources(factory);
      if (oldPublic) {
        const publicProject = structuredClone(imported.project); publicProject.semantics.resources[0].private = false;
        await store.save(publicProject, [imported.entry]);
      }
      const project = structuredClone(imported.project), alias = { ...project.semantics.resources[0], id: 'alias', path: 'alias.json', private: false };
      project.semantics.resources.push(alias);
      const entries = [imported.entry, { ...imported.entry, path: alias.path }];
      if (reverse) { project.semantics.resources.reverse(); entries.reverse(); }
      await assert.rejects(store.save(project, entries, true, imported.fingerprint), /PROJECT_RESOURCE_PRIVACY_ALIAS/);
      assert.equal(await store.target(imported.fingerprint.catalogSha256), undefined);
      if (!oldPublic) await assert.rejects(store.entries(imported.project), /PROJECT_RESOURCE_MISSING/);
      alias.private = true;
      await store.save(project, entries, true, imported.fingerprint);
      assert.deepEqual(await store.entries(project), entries);
      alias.private = false;
      await assert.rejects(store.entries(project), /PROJECT_RESOURCE_PRIVACY_DOWNGRADE/);
    }
  });

  it('aborts partial resource/target puts and refuses real transaction failures', async () => {
    const imported = await importProjectBlockCatalog(create(), sources, options), factory = new IDBFactory(), normal = createProjectResources(factory);
    // Initialize without a receipt, then make the second store put throw.
    await normal.save(imported.project, [imported.entry], true);
    const original = IDBObjectStore.prototype.put;
    for (const failingStore of ['catalog-targets', 'resources']) {
      try {
        IDBObjectStore.prototype.put = function (...args) {
          if (this.name === failingStore) throw new Error('put denied');
          return original.apply(this, args);
        };
        await assert.rejects(normal.save(imported.project, [imported.entry], true, imported.fingerprint), /put denied/);
      } finally { IDBObjectStore.prototype.put = original; }
    }
    assert.equal(await normal.target(imported.fingerprint.catalogSha256), undefined);
    const aborted = createProjectResources(decorated(factory, db => {
      const original = db.transaction.bind(db);
      db.transaction = (...args) => { const tx = original(...args); queueMicrotask(() => tx.abort()); return tx; };
    }));
    await assert.rejects(aborted.entries(imported.project), /PROJECT_RESOURCE_STORAGE_ABORTED/);
    const denied = createProjectResources(decorated(factory, db => {
      db.transaction = () => { throw new Error('transaction denied'); };
    }));
    await assert.rejects(denied.target(imported.fingerprint.catalogSha256), /transaction denied/);
    assert.deepEqual(await normal.entries(imported.project), [imported.entry]);
  });

  it('closes during a version change and never downgrades an unknown future resource database', async () => {
    const imported = await importProjectBlockCatalog(create(), sources, options), factory = new IDBFactory();
    const normal = createProjectResources(factory); await normal.save(imported.project, [imported.entry], true);
    let upgrading;
    const concurrent = createProjectResources(decorated(factory, db => {
      const original = db.transaction.bind(db);
      db.transaction = (...args) => {
        const tx = original(...args);
        upgrading = new Promise(resolve => {
          const request = factory.open(PROJECT_RESOURCE_DATABASE, 2);
          request.onsuccess = () => { request.result.close(); resolve(true); };
        }); return tx;
      };
    }));
    assert.deepEqual(await concurrent.entries(imported.project), [imported.entry]); await upgrading;
    await assert.rejects(normal.entries(imported.project), { name: 'VersionError' });
  });
});
