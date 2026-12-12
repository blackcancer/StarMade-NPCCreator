/** @fileoverview Owned storage transport with full host admission and no uncertain-write replay. */
import { createProjectStore, validateNavigation } from './projectStore.js';
import { loadNpcProjectAsync } from '../../src/project/NpcProject.ts';
import { readProjectCheckpointAsync, validateProjectCheckpointEnvelope } from '../../src/project/ProjectSession.ts';

const mutates = method => method === 'write' || method === 'remember';
const aborted = uncertain => Object.assign(new Error('PROJECT_STORAGE_ABORTED'), { uncertain });

/** Restore the ordinary receipt from ordered transport parts before any admission. */
function assembleReply(job, data) {
  if (data.segmented !== true) {
    if (job.parts.length) throw aborted(mutates(job.method));
    return data.result;
  }
  let index = 0;
  const decode = (entry, key) => {
    if (!Array.isArray(entry)) throw aborted(mutates(job.method));
    if (entry.length === 1) return entry[0];
    const [fields, count] = entry;
    if (entry.length !== 2 || !Number.isInteger(count) || count < 0 || count > 20 || index + 1 + count > job.parts.length)
      throw aborted(mutates(job.method));
    const record = { ...fields, current: job.parts[index++], history: job.parts.slice(index, index + count) };
    index += count;
    return validateProjectCheckpointEnvelope(record, key);
  };
  let result;
  if (job.method === 'list' && Array.isArray(data.result)) {
    result = data.result.map(row => ({ key: row.key, record: decode(row.record, row.key) }));
  } else if (['read', 'readRaw', 'write'].includes(job.method)) result = decode(data.result, job.args[0]);
  else throw aborted(mutates(job.method));
  if (!index || index !== job.parts.length) throw aborted(mutates(job.method));
  job.parts = [];
  return result;
}

/**
 * Keep the existing database/schema/durability/CAS port, moving native I/O off
 * the main thread where a local Worker can start. Receipts still receive fresh
 * host checks; no transport success is an admission or write capability.
 * @param {{browser:object,indexedDB:object,yieldTask:()=>Promise<void>,source?:string}} options
 * @returns {object} Existing six storage operations plus owned terminal disposal.
 * Startup refusal falls back before sending any operation. An active-operation
 * transport loss rejects that operation; it is never replayed automatically.
 */
export function createBrowserProjectStore({ browser, indexedDB, yieldTask = async () => {},
  source = globalThis.__NPCC_STORE_WORKER__ ?? '' }) {
  const fallback = createProjectStore(indexedDB, yieldTask);
  // A Worker has its own API prototypes. Never bypass a modified host storage
  // provider (including a denial shim or a transaction held by its owner).
  // Explicit minimal test hosts have no native IDB interfaces to compare.
  const ownsHostStorage = () => {
    try {
      return browser.IDBDatabase === undefined || Boolean(indexedDB) && indexedDB === browser.indexedDB
        && Object.getPrototypeOf(indexedDB) === browser.IDBFactory.prototype
        && [indexedDB.open, browser.IDBDatabase.prototype.transaction, browser.IDBDatabase.prototype.close,
          browser.IDBObjectStore.prototype.get, browser.IDBObjectStore.prototype.put,
          browser.IDBObjectStore.prototype.getAll, browser.IDBObjectStore.prototype.getAllKeys]
          .every(method => typeof method === 'function' && /\[native code\]/.test(Function.prototype.toString.call(method)));
    } catch { return false; }
  };
  let worker = null, ready = null, active = null, disposed = false, sequence = 0;
  let disabled = !source || typeof browser.Worker !== 'function';
  let queue = Promise.resolve();
  const assertActive = () => { if (disposed) throw aborted(false); };
  const clearTimer = job => { browser.clearTimeout(job.timer); };
  const stop = () => { if (worker) { worker.terminate(); worker = null; } disabled = true; };
  const startupFailure = () => {
    if (!ready) return;
    const job = ready; ready = null; clearTimer(job); stop(); job.resolve(false);
  };
  const fail = error => {
    if (!active) return;
    const job = active; active = null; clearTimer(job); stop();
    error.uncertain = mutates(job.method); job.reject(error);
  };
  const finish = (job, value) => {
    if (active !== job) return;
    active = null; clearTimer(job); job.resolve(value);
  };
  const restoreError = data => {
    if (!data || typeof data.name !== 'string' || typeof data.message !== 'string'
        || !(data.code === undefined || typeof data.code === 'string' || typeof data.code === 'number')
        || !(data.property === undefined || typeof data.property === 'string')) throw aborted(false);
    const error = new Error(data.message); error.name = data.name;
    if (data.code !== undefined) error.code = data.code;
    if (data.property !== undefined) error.property = data.property;
    return error;
  };
  const bind = transport => {
    transport.onmessage = event => {
      if (worker !== transport || disposed) return;
      const data = event.data;
      if (ready) {
        if (data?.version !== 1 || data.kind !== 'ready') { startupFailure(); return; }
        const job = ready; ready = null; clearTimer(job); job.resolve(true); return;
      }
      if (!active) return;
      const job = active;
      void (async () => {
        try {
          if (!data || data.version !== 1 || data.id !== job.id || job.received)
            throw aborted(mutates(job.method));
          if (data.kind === 'part') {
            if (!['read', 'readRaw', 'write', 'list'].includes(job.method) || data.index !== job.parts.length || typeof data.source !== 'string')
              throw aborted(mutates(job.method));
            job.parts.push(data.source);
            transport.postMessage({ version: 1, id: job.id, kind: 'acknowledge', index: data.index });
            return;
          }
          if (typeof data.ok !== 'boolean') throw aborted(mutates(job.method));
          job.received = true;
          if (!data.ok) {
            if (typeof data.uncertain !== 'boolean') throw aborted(mutates(job.method));
            const error = restoreError(data.error); error.uncertain = data.uncertain;
            active = null; clearTimer(job); job.reject(error); return;
          }
          let value = assembleReply(job, data);
          if (job.method === 'read' && value !== undefined) {
            value = (await readProjectCheckpointAsync(value, job.args[0], async () => {
              assertActive(); await yieldTask(); assertActive();
            })).checkpoint;
          } else if (job.method === 'write') {
            validateProjectCheckpointEnvelope(value, job.args[0]);
            if (value.current !== job.args[2] || value.revision !== job.args[1] + 1) throw aborted(true);
          } else if (job.method === 'remember' || job.method === 'navigation' && value !== undefined) {
            validateNavigation(value);
            if (job.method === 'remember' && (value.projectId !== job.args[0] || value.dialogueId !== job.args[1])) throw aborted(true);
          } else if (job.method === 'list' && !Array.isArray(value)) throw aborted(false);
          assertActive(); finish(job, value);
        } catch (error) { if (active === job) fail(error); }
      })();
    };
    const broken = event => {
      if (worker !== transport || disposed) return;
      if (ready) startupFailure();
      else if (active) fail(aborted(mutates(active.method)));
      else stop();
      event?.preventDefault();
    };
    transport.onerror = transport.onmessageerror = broken;
  };
  const start = () => {
    if (disabled) return Promise.resolve(false);
    if (worker) return Promise.resolve(true);
    return new Promise(resolve => {
      ready = { resolve, timer: null };
      try {
        const url = browser.URL.createObjectURL(new browser.Blob([source], { type: 'application/javascript' }));
        try { worker = new browser.Worker(url); } finally { browser.URL.revokeObjectURL(url); }
        bind(worker);
        ready.timer = browser.setTimeout(startupFailure, 30000);
        worker.postMessage({ version: 1, kind: 'hello' });
      } catch { startupFailure(); }
    });
  };
  const eligible = (method, args) => method === 'list' || method === 'navigation'
    || typeof args[0] === 'string' && (method === 'read' || method === 'readRaw'
      || method === 'remember' && (args[1] === null || typeof args[1] === 'string')
      || method === 'write' && Number.isSafeInteger(args[1]) && args[1] >= 0
        && typeof args[2] === 'string' && typeof args[3] === 'boolean');
  const perform = async (method, args) => {
    assertActive();
    if (!eligible(method, args)) return fallback[method](...args);
    if (!disabled && !ownsHostStorage()) stop();
    if (!await start()) { assertActive(); return fallback[method](...args); }
    assertActive();
    if (method === 'write') {
      const loaded = await loadNpcProjectAsync(args[2], async () => { assertActive(); await yieldTask(); assertActive(); });
      if (!loaded.project || loaded.project.project.id !== args[0]) throw new Error('PROJECT_INVALID_WRITE');
    }
    assertActive();
    // Admission/handshake can yield. Recheck the actual provider immediately
    // before dispatch; no operation was sent, so fallback is still safe here.
    if (!ownsHostStorage()) { stop(); return fallback[method](...args); }
    return new Promise((resolve, reject) => {
      const job = { id: ++sequence, method, args, resolve, reject, parts: [], received: false, timer: null };
      active = job; job.timer = browser.setTimeout(() => { if (active === job) fail(aborted(mutates(method))); }, 30000);
      try { worker.postMessage({ version: 1, id: job.id, method, args }); }
      catch (error) { fail(error); }
    });
  };
  const request = (method, args) => {
    const promise = queue.then(() => perform(method, args));
    queue = promise.then(() => {}, () => {}); return promise;
  };
  return {
    read: id => request('read', [id]), readRaw: id => request('readRaw', [id]),
    list: () => request('list', []), navigation: () => request('navigation', []),
    remember: (id, dialogue) => request('remember', [id, dialogue]),
    write: (id, revision, current, checkpoint = false) => request('write', [id, revision, current, checkpoint]),
    mode: () => disabled ? 'fallback' : 'worker',
    dispose() {
      if (disposed) return;
      disposed = true;
      if (ready) startupFailure();
      if (active) fail(aborted(mutates(active.method)));
      stop();
    },
  };
}
