/** Private content-addressed browser resources; never game sources or an execution authority. */
import { loadNpcProject, serializeNpcProject } from '../../src/project/NpcProject.ts';
import { projectBackup, projectDigest, validateProjectBundle } from '../../src/project/ProjectBundle.ts';

export const PROJECT_RESOURCE_DATABASE = 'starmade-npc-resources-v1';
const RESOURCES = 'resources', TARGETS = 'catalog-targets';
const hashes = /^[a-f0-9]{64}$/;
function target(value, hash) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).length !== 4 || typeof value.build !== 'string' || !value.build.length || value.build.length > 1024
      || !['blockConfigSha256', 'blockTypesSha256', 'catalogSha256'].every(key => typeof value[key] === 'string' && hashes.test(value[key]))
      || value.catalogSha256 !== hash) throw new Error('CATALOG_LOCAL_TARGET_INVALID');
  return structuredClone(value);
}
function snapshot(project) {
  const loaded = loadNpcProject(serializeNpcProject(project));
  if (!loaded.project || loaded.diagnostics.length) throw new Error('PROJECT_RESOURCE_DOCUMENT_INVALID');
  return loaded.project;
}
function storedRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 3
      || value.version !== 1 || typeof value.content !== 'string' || typeof value.private !== 'boolean')
    throw new Error('PROJECT_RESOURCE_RECORD_INVALID');
  return value;
}

export function createProjectResources(indexedDB, digest = projectDigest) {
  const transact = (stores, write, action) => new Promise((resolve, reject) => {
    if (!indexedDB) { reject(new Error('PROJECT_RESOURCE_STORAGE_UNAVAILABLE')); return; }
    let abandoned = false;
    const opening = indexedDB.open(PROJECT_RESOURCE_DATABASE, 1);
    opening.onupgradeneeded = () => {
      for (const name of [RESOURCES, TARGETS]) opening.result.createObjectStore(name);
    };
    opening.onerror = () => reject(opening.error);
    opening.onblocked = () => { abandoned = true; reject(new Error('PROJECT_RESOURCE_STORAGE_BLOCKED')); };
    opening.onsuccess = () => {
      const database = opening.result;
      if (abandoned) { database.close(); return; }
      database.onversionchange = () => database.close();
      try {
        const transaction = database.transaction(stores, write ? 'readwrite' : 'readonly', { durability: 'strict' });
        let result, failure;
        transaction.oncomplete = () => { database.close(); resolve(result()); };
        transaction.onabort = () => { database.close(); reject(failure ?? transaction.error ?? new Error('PROJECT_RESOURCE_STORAGE_ABORTED')); };
        try { result = action(transaction, error => { failure = error; transaction.abort(); }); }
        catch (error) { failure = error; transaction.abort(); }
      } catch (error) { database.close(); reject(error); }
    };
  });
  return {
    /** All bytes admitted before the atomic write. Only an actual source import may supply a trusted target. */
    async save(project, entries, includePrivate = false, independentlyImportedTarget) {
      const document = snapshot(project), bundle = projectBackup(document, entries);
      // Capture the independent receipt before the hashing callback yields.
      const trusted = independentlyImportedTarget === undefined ? undefined
        : target(independentlyImportedTarget, independentlyImportedTarget?.catalogSha256);
      const admitted = await validateProjectBundle(bundle, includePrivate, digest);
      if (trusted && !document.semantics.resources.some(resource => resource.sha256 === trusted.catalogSha256))
        throw new Error('CATALOG_LOCAL_TARGET_RESOURCE');
      const records = new Map();
      for (const entry of admitted.entries) {
        const resource = document.semantics.resources.find(row => row.path === entry.path);
        const record = { version: 1, private: resource.private,
          content: btoa(Array.from(entry.bytes, byte => String.fromCharCode(byte)).join('')) };
        // All aliases are checked before enqueuing any IDB requests. Two reads
        // of the same absent/public hash must not race their later private/public puts.
        if (records.has(resource.sha256)) {
          if (records.get(resource.sha256).private !== record.private) throw new Error('PROJECT_RESOURCE_PRIVACY_ALIAS');
        } else records.set(resource.sha256, record);
      }
      return transact([RESOURCES, TARGETS], true, (transaction, abort) => {
        for (const [hash, record] of records) {
          const store = transaction.objectStore(RESOURCES), request = store.get(hash);
          request.onsuccess = () => {
            try {
              if (request.result !== undefined && storedRecord(request.result).private && !record.private)
                throw new Error('PROJECT_RESOURCE_PRIVACY_DOWNGRADE');
              store.put(record, hash);
            } catch (error) { abort(error); }
          };
        }
        if (trusted) transaction.objectStore(TARGETS).put(trusted, trusted.catalogSha256);
        return () => true;
      });
    },
    /** Hash and closed-envelope validation are repeated on reads; storage is not a trust boundary. */
    async entries(project) {
      const document = snapshot(project), resources = document.semantics.resources;
      if (!resources.length) return [];
      const records = await transact(RESOURCES, false, transaction => {
        const result = [];
        for (const resource of resources) {
          const request = transaction.objectStore(RESOURCES).get(resource.sha256);
          request.onsuccess = () => { result.push({ resource, record: request.result }); };
        }
        return () => result;
      });
      const entries = records.map(({ resource, record }) => {
        if (record === undefined) throw new Error('PROJECT_RESOURCE_MISSING: ' + resource.id);
        storedRecord(record);
        if (record.private && !resource.private) throw new Error('PROJECT_RESOURCE_PRIVACY_DOWNGRADE');
        return { path: resource.path, encoding: 'base64', content: record.content };
      });
      await validateProjectBundle(projectBackup(document, entries), true, digest);
      return entries;
    },
    async target(hash) {
      if (typeof hash !== 'string' || !hashes.test(hash)) throw new Error('CATALOG_LOCAL_TARGET_INVALID');
      const record = await transact(TARGETS, false, transaction => {
        let value;
        const request = transaction.objectStore(TARGETS).get(hash);
        request.onsuccess = () => { value = request.result; };
        return () => value;
      });
      return record === undefined ? undefined : target(record, hash);
    },
  };
}
