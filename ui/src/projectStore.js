/** Project-keyed IndexedDB CAS; recovery-v1 remains untouched and independently exportable. */
import { loadNpcProject } from '../../src/project/NpcProject.ts';
import { validateProjectCheckpoint } from '../../src/project/ProjectSession.ts';

export const PROJECT_DATABASE = 'starmade-npc-projects-v1';
export const PROJECT_DATABASE_VERSION = 2;
const STORE = 'projects';
const NAVIGATION = 'navigation';

function validateNavigation(value) {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 2
      || typeof value.projectId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value.projectId)
      || !(value.dialogueId === null || typeof value.dialogueId === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value.dialogueId))) {
    throw new Error('PROJECT_INVALID_NAVIGATION');
  }
  return value;
}

export function createProjectStore(indexedDB) {
  const operate = (projectId, expectedRevision, current, checkpoint, mode = 'validated', dialogueId) => new Promise((resolve, reject) => {
    if (!indexedDB) { reject(new Error('PROJECT_STORAGE_UNAVAILABLE: Export a project file; browser storage is not available.')); return; }
    const write = current !== undefined || mode === 'select';
    if (current !== undefined) {
      const loaded = loadNpcProject(current);
      if (!loaded.project || loaded.project.project.id !== projectId || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        reject(new Error('PROJECT_INVALID_WRITE')); return;
      }
    }
    let abandoned = false;
    const opening = indexedDB.open(PROJECT_DATABASE, PROJECT_DATABASE_VERSION);
    opening.onupgradeneeded = () => {
      const database = opening.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE);
      database.createObjectStore(NAVIGATION);
    };
    opening.onerror = () => reject(opening.error);
    opening.onblocked = () => { abandoned = true; reject(new Error('PROJECT_STORAGE_BLOCKED')); };
    opening.onsuccess = () => {
      const database = opening.result;
      if (abandoned) { database.close(); return; }
      database.onversionchange = () => database.close();
      try {
        const transaction = database.transaction(mode === 'select' ? [STORE, NAVIGATION] : mode === 'navigation' ? NAVIGATION : STORE,
          write ? 'readwrite' : 'readonly', { durability: 'strict' });
        let result, failure;
        transaction.oncomplete = () => { database.close(); resolve(result); };
        transaction.onabort = () => { database.close(); reject(failure ?? transaction.error ?? new Error('PROJECT_STORAGE_ABORTED')); };
        const store = transaction.objectStore(mode === 'navigation' ? NAVIGATION : STORE);
        if (mode === 'navigation') {
          const request = store.get('last');
          request.onsuccess = () => {
            try { result = request.result === undefined ? undefined : validateNavigation(request.result); }
            catch (error) { failure = error; transaction.abort(); }
          };
          return;
        }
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
            if (mode === 'select') {
              if (result === undefined) throw new Error('PROJECT_NAVIGATION_MISSING_PROJECT');
              const project = loadNpcProject(result.current).project;
              if (!(dialogueId === null && project.semantics.dialogues.length === 0)
                  && !project.semantics.dialogues.some(dialogue => dialogue.id === dialogueId)) throw new Error('PROJECT_INVALID_NAVIGATION');
              result = validateNavigation({ projectId, dialogueId });
              transaction.objectStore(NAVIGATION).put(result, 'last');
              return;
            }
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
    /** Last acknowledged selection; never guessed from project ordering or names. */
    navigation: () => operate(undefined, undefined, undefined, undefined, 'navigation'),
    /** Commit only a selection present in an existing admitted checkpoint. */
    remember: (projectId, dialogueId) => operate(projectId, undefined, undefined, undefined, 'select', dialogueId),
    write: (projectId, expectedRevision, current, checkpoint = false) => typeof current === 'string'
      ? operate(projectId, expectedRevision, current, checkpoint) : Promise.reject(new Error('PROJECT_INVALID_WRITE')) };
}
