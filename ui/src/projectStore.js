/** Project-keyed IndexedDB CAS; recovery-v1 remains untouched and independently exportable. */
import { loadNpcProject } from '../../src/project/NpcProject.ts';
import { validateProjectCheckpoint } from '../../src/project/ProjectSession.ts';

export const PROJECT_DATABASE = 'starmade-npc-projects-v1';
const STORE = 'projects';

export function createProjectStore(indexedDB) {
  const operate = (projectId, expectedRevision, current, checkpoint, mode = 'validated') => new Promise((resolve, reject) => {
    if (!indexedDB) { reject(new Error('PROJECT_STORAGE_UNAVAILABLE: Export a project file; browser storage is not available.')); return; }
    const write = current !== undefined;
    if (write) {
      const loaded = loadNpcProject(current);
      if (!loaded.project || loaded.project.project.id !== projectId || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        reject(new Error('PROJECT_INVALID_WRITE')); return;
      }
    }
    let abandoned = false;
    const opening = indexedDB.open(PROJECT_DATABASE, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    opening.onerror = () => reject(opening.error);
    opening.onblocked = () => { abandoned = true; reject(new Error('PROJECT_STORAGE_BLOCKED')); };
    opening.onsuccess = () => {
      const database = opening.result;
      if (abandoned) { database.close(); return; }
      database.onversionchange = () => database.close();
      try {
        const transaction = database.transaction(STORE, write ? 'readwrite' : 'readonly', { durability: 'strict' });
        let result, failure;
        transaction.oncomplete = () => { database.close(); resolve(result); };
        transaction.onabort = () => { database.close(); reject(failure ?? transaction.error ?? new Error('PROJECT_STORAGE_ABORTED')); };
        const store = transaction.objectStore(STORE);
        if (mode === 'list') {
          let keys, records;
          const keyRequest = store.getAllKeys(), recordsRequest = store.getAll();
          const collect = () => { if (keys && records) result = keys.map((key, index) => ({ key, record: records[index] })); };
          keyRequest.onsuccess = () => { keys = keyRequest.result; collect(); };
          recordsRequest.onsuccess = () => { records = recordsRequest.result; collect(); };
          return;
        }
        const request = store.get(projectId);
        request.onsuccess = () => {
          try {
            result = request.result;
            if (result !== undefined && mode !== 'raw') validateProjectCheckpoint(result, projectId);
            if (!write) return;
            if ((result?.revision ?? 0) !== expectedRevision) throw new Error('PROJECT_STORAGE_CONFLICT: Another tab has saved a newer project. Export both drafts before resolving.');
            const history = [...(result?.history ?? [])];
            if (checkpoint) history.push(current);
            result = { version: 1, projectId, revision: expectedRevision + 1, current, history: history.slice(-20) };
            validateProjectCheckpoint(result, projectId);
            store.put(result, projectId);
          } catch (error) { failure = error; transaction.abort(); }
        };
      } catch (error) { database.close(); reject(error); }
    };
  });
  return { read: projectId => operate(projectId),
    // Invalid/future records remain discoverable and exportable. These methods
    // never authorize a write or turn their payload into an admitted project.
    readRaw: projectId => operate(projectId, undefined, undefined, undefined, 'raw'),
    list: () => operate(undefined, undefined, undefined, undefined, 'list'),
    write: (projectId, expectedRevision, current, checkpoint = false) => typeof current === 'string'
      ? operate(projectId, expectedRevision, current, checkpoint) : Promise.reject(new Error('PROJECT_INVALID_WRITE')) };
}
