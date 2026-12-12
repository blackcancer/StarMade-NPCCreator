/** Project-keyed IndexedDB CAS; recovery-v1 remains untouched and independently exportable. */
import { loadNpcProject, loadNpcProjectAsync } from '../../src/project/NpcProject.ts';
import { readProjectCheckpointAsync, validateProjectCheckpointEnvelope } from '../../src/project/ProjectSession.ts';
import { PROJECT_PACED_BYTES } from '../../src/project/ProjectWork.ts';

export const PROJECT_DATABASE = 'starmade-npc-projects-v1';
export const PROJECT_DATABASE_VERSION = 3;
const STORE = 'projects';
const NAVIGATION = 'navigation';
const HISTORY = 'history';
const INLINE_HISTORY_UNITS = 32 * 1024 * 1024;
const SPLIT_CHECKPOINT = 'split-checkpoint/v1';

/** An on-disk manifest uses monotone slots, with negative slots for migrated inline history. */
function checkpointSlots(record, projectId) {
  if (record?.version !== SPLIT_CHECKPOINT) return null;
  const { history, ...fields } = record;
  validateProjectCheckpointEnvelope({ ...fields, version: 1, history: [] }, projectId);
  if (!Array.isArray(history) || history.length > 20 || Object.keys(history).length !== history.length
    || Array.from(history).some((slot, index) => !Number.isSafeInteger(slot) || slot === 0 || slot < -20
      || slot > record.revision || index > 0 && slot <= history[index - 1])) throw new Error('PROJECT_INVALID_CHECKPOINT');
  return history;
}

/** Read the manifest and all referenced values in the same actual IndexedDB transaction. */
function readStoredCheckpoint(transaction, projectId, record, complete, fail) {
  let slots;
  try { slots = checkpointSlots(record, projectId); }
  catch {
    // Unknown or malformed saved data still has an independent raw export.
    // Normal reads and mutation guards refuse the original private envelope.
    slots = null;
  }
  try {
    if (slots === null) { complete(record, slots); return; }
    // Queue native requests while the manifest's request is still active.
    const store = transaction.objectStore(HISTORY), history = new Array(slots.length);
    const finish = () => complete({ ...record, version: 1, history }, slots);
    let remaining = slots.length;
    if (remaining === 0) { finish(); return; }
    slots.forEach((slot, index) => {
      const request = store.get([projectId, slot]);
      request.onsuccess = () => {
        try {
          // A missing value is explicit in the recovery export and refused by
          // the ordinary string-only checkpoint admission.
          history[index] = request.result ?? null;
          if (--remaining === 0) finish();
        } catch (error) { fail(error); }
      };
    });
  } catch (error) { fail(error); }
}

/** Store only newly created slots and prune expired slots in the committing transaction. */
function putCheckpoint(transaction, store, record, previous, slots, append) {
  const { projectId, revision, current, history } = record;
  if (slots === null && current.length + history.reduce((size, source) => size + source.length, 0) <= INLINE_HISTORY_UNITS) {
    store.put(record, projectId);
    return;
  }
  const storage = transaction.objectStore(HISTORY);
  const oldHistory = previous?.history ?? [];
  const oldSlots = slots ?? oldHistory.map((_, index) => index - oldHistory.length);
  const newSlots = append ? [...oldSlots, revision].slice(-20) : oldSlots;
  for (const [index, slot] of newSlots.entries()) {
    if (slots === null || slot === revision) storage.put(history[index], [projectId, slot]);
  }
  if (slots !== null && slots.length > 0 && newSlots[0] !== slots[0]) storage.delete([projectId, slots[0]]);
  store.put({ ...record, version: SPLIT_CHECKPOINT, history: newSlots }, projectId);
}

export function validateNavigation(value) {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 2
      || typeof value.projectId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value.projectId)
      || !(value.dialogueId === null || typeof value.dialogueId === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value.dialogueId))) {
    throw new Error('PROJECT_INVALID_NAVIGATION');
  }
  return value;
}

export function createProjectStore(indexedDB, yieldTask = async () => {}) {
  const conflict = () => new Error('PROJECT_STORAGE_CONFLICT: Another tab has saved a newer project. Export both drafts before resolving.');
  // This capability is operation-local and cannot be supplied through a public
  // method. The actual transaction record must still match every admitted byte.
  const matchOwnedRead = (actual, owned, projectId) => {
    if (actual !== undefined) validateProjectCheckpointEnvelope(actual, projectId);
    const previous = owned?.checkpoint;
    if ((actual === undefined) !== (previous === undefined)
        || actual !== undefined && (actual.revision !== previous.revision || actual.current !== previous.current
          || actual.history.length !== previous.history.length || actual.history.some((raw, index) => raw !== previous.history[index]))) throw conflict();
    return owned;
  };
  const admit = (record, projectId) => readProjectCheckpointAsync(record, projectId, yieldTask);
  const operate = (projectId, expectedRevision, current, checkpoint, mode, dialogueId, ownedPrevious) => new Promise((resolve, reject) => {
    if (!indexedDB) { reject(new Error('PROJECT_STORAGE_UNAVAILABLE: Export a project file; browser storage is not available.')); return; }
    const write = current !== undefined || mode === 'select';
    let abandoned = false;
    const opening = indexedDB.open(PROJECT_DATABASE, PROJECT_DATABASE_VERSION);
    opening.onupgradeneeded = () => {
      const database = opening.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE);
      if (!database.objectStoreNames.contains(NAVIGATION)) database.createObjectStore(NAVIGATION);
      database.createObjectStore(HISTORY);
    };
    opening.onerror = () => reject(opening.error);
    opening.onblocked = () => { abandoned = true; reject(new Error('PROJECT_STORAGE_BLOCKED')); };
    opening.onsuccess = () => {
      const database = opening.result;
      if (abandoned) { database.close(); return; }
      database.onversionchange = () => database.close();
      try {
        const transaction = database.transaction(mode === 'select' ? [STORE, NAVIGATION, HISTORY] : mode === 'navigation' ? NAVIGATION : [STORE, HISTORY],
          write ? 'readwrite' : 'readonly', { durability: 'strict' });
        let result, failure;
        const fail = error => { failure = error; transaction.abort(); };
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
          const collect = () => {
            if (!keys || !records) return;
            result = keys.map(key => ({ key, record: undefined }));
            for (const [index, key] of keys.entries()) {
              readStoredCheckpoint(transaction, key, records[index], record => { result[index].record = record; }, fail);
            }
          };
          keyRequest.onsuccess = () => { keys = keyRequest.result; collect(); };
          recordsRequest.onsuccess = () => { records = recordsRequest.result; collect(); };
          return;
        }
        const request = store.get(projectId);
        request.onsuccess = () => readStoredCheckpoint(transaction, projectId, request.result, (record, slots) => {
          result = record;
          const admitted = ownedPrevious !== undefined ? matchOwnedRead(record, ownedPrevious, projectId) : null;
          if (!write) return;
          if (mode === 'select') {
            if (record === undefined) throw new Error('PROJECT_NAVIGATION_MISSING_PROJECT');
            const project = admitted.project;
            if (!(dialogueId === null && project.semantics.dialogues.length === 0)
                && !project.semantics.dialogues.some(dialogue => dialogue.id === dialogueId)) throw new Error('PROJECT_INVALID_NAVIGATION');
            result = validateNavigation({ projectId, dialogueId });
            transaction.objectStore(NAVIGATION).put(result, 'last');
            return;
          }
          if ((record?.revision ?? 0) !== expectedRevision) throw conflict();
          const history = [...(record?.history ?? [])];
          if (checkpoint) history.push(current);
          result = { version: 1, projectId, revision: expectedRevision + 1, current, history: history.slice(-20) };
          // A receipt comes from independently admitted new and old data.
          validateProjectCheckpointEnvelope(result, projectId);
          putCheckpoint(transaction, store, result, record, slots, checkpoint);
        }, fail);
      } catch (error) { database.close(); reject(error); }
    };
  });
  const rawRead = projectId => operate(projectId, undefined, undefined, undefined, 'raw');
  const write = async (projectId, expectedRevision, current, checkpoint) => {
    if (typeof current !== 'string') throw new Error('PROJECT_INVALID_WRITE');
    // Admission finishes before opening the read/write transaction. No active
    // IndexedDB transaction is kept alive by timers or dummy requests.
    const loaded = current.length > PROJECT_PACED_BYTES ? await loadNpcProjectAsync(current, yieldTask) : loadNpcProject(current);
    if (!loaded.project || loaded.project.project.id !== projectId || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error('PROJECT_INVALID_WRITE');
    const previous = await rawRead(projectId), owned = previous === undefined ? null : await admit(previous, projectId);
    return operate(projectId, expectedRevision, current, checkpoint, 'owned-write', undefined, owned);
  };
  return { read: async projectId => {
    const record = await rawRead(projectId);
    return record === undefined ? undefined : (await admit(record, projectId)).checkpoint;
  },
    // Invalid/future records remain discoverable and exportable. These methods
    // never authorize a write or turn their payload into an admitted project.
    readRaw: rawRead,
    list: () => operate(undefined, undefined, undefined, undefined, 'list'),
    /** Last acknowledged selection; never guessed from project ordering or names. */
    navigation: () => operate(undefined, undefined, undefined, undefined, 'navigation'),
    /** Commit only a selection present in an existing admitted checkpoint. */
    remember: async (projectId, dialogueId) => {
      const previous = await rawRead(projectId), owned = previous === undefined ? null : await admit(previous, projectId);
      return operate(projectId, undefined, undefined, undefined, 'select', dialogueId, owned);
    },
    write: (projectId, expectedRevision, current, checkpoint = false) => write(projectId, expectedRevision, current, checkpoint) };
}
