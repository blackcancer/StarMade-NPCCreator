/**
 * @fileoverview Browser-local recovery storage with transactional revision checks.
 * No game database or network service is involved. IndexedDB read/write
 * transactions serialize competing tabs; stale writers must not overwrite data.
 */
export const RECOVERY_DATABASE = 'starmade-npc-editor-recovery-v1';
const STORE = 'checkpoints';

/** Validate the versioned envelope without interpreting either workspace. */
export function validateRecoveryRecord(record) {
  if (!record || record.version !== 1 || !Number.isSafeInteger(record.revision) || record.revision < 1
      || record.revision === Number.MAX_SAFE_INTEGER || typeof record.current !== 'string'
      || !(record.previous === null || typeof record.previous === 'string')) {
    throw new Error('RECOVERY_INVALID_RECORD: Saved data is retained; export it before repairing storage.');
  }
  return record;
}

/**
 * Create a short-connection IndexedDB adapter. Writes resolve on transaction
 * completion, never just request success. Strict durability is requested;
 * browser eviction, disk failure and manual data clearing remain outside it.
 * @param {IDBFactory} indexedDB Browser IndexedDB factory.
 * @returns {{read:()=>Promise<object|undefined>, write:(number,string,boolean)=>Promise<object>}}
 */
export function createRecoveryStore(indexedDB) {
  const operate = (write, expected, current, checkpoint) => new Promise((resolve, reject) => {
    let abandoned = false;
    const opening = indexedDB.open(RECOVERY_DATABASE, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    opening.onerror = () => reject(opening.error);
    opening.onblocked = () => {
      abandoned = true;
      reject(new Error('RECOVERY_BLOCKED: Close older editor tabs and reload.'));
    };
    opening.onsuccess = () => {
      const db = opening.result;
      if (abandoned) { db.close(); return; }
      db.onversionchange = () => db.close();
      let transaction;
      try {
        transaction = db.transaction(STORE, write ? 'readwrite' : 'readonly', { durability: 'strict' });
        const store = transaction.objectStore(STORE);
        let result, failure;
        transaction.oncomplete = () => { db.close(); resolve(result); };
        transaction.onabort = () => {
          db.close(); reject(failure ?? transaction.error ?? new Error('RECOVERY_ABORTED: Checkpoint was not saved.'));
        };
        const request = store.get('editor');
        request.onsuccess = () => {
          try {
            result = request.result;
            if (!write) return;
            const previous = result === undefined ? null : validateRecoveryRecord(result);
            if ((previous?.revision ?? 0) !== expected) throw new Error('RECOVERY_CONFLICT: Another tab changed the saved draft. Export your work before restoring.');
            result = { version: 1, revision: expected + 1, current,
              previous: checkpoint ? current : previous?.previous ?? null };
            validateRecoveryRecord(result);
            store.put(result, 'editor');
          } catch (error) { failure = error; transaction.abort(); }
        };
      } catch (error) { db.close(); reject(error); }
    };
  });
  return { read: () => operate(false), write: (expected, current, checkpoint = false) => operate(true, expected, current, checkpoint) };
}
