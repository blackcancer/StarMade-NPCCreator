/** @fileoverview Operation-owned browser storage; transport never grants business admission. */
import { createProjectStore } from './projectStore.js';
import { validateProjectCheckpointEnvelope } from '../../src/project/ProjectSession.ts';

const methods = ['read', 'readRaw', 'list', 'navigation', 'remember', 'write'];
const MAX_REPLY_UNITS = 32 * 1024 * 1024;

/** Preserve opaque recovery data while separating the strings in recognized checkpoints. */
function prepareReply(method, result, projectId) {
  const strings = [];
  let units = 0;
  const encode = (record, key) => {
    try { validateProjectCheckpointEnvelope(record, key); }
    catch { return [record]; }
    const { current, history, ...fields } = record;
    strings.push(current, ...history);
    units += current.length + history.reduce((size, source) => size + source.length, 0);
    return [fields, history.length];
  };
  const layout = method === 'list' && Array.isArray(result) ? result.map(row => ({ key: row.key, record: encode(row.record, row.key) }))
    : ['read', 'readRaw', 'write'].includes(method) ? encode(result, projectId) : null;
  return units > MAX_REPLY_UNITS ? { layout, strings } : null;
}

/**
 * Bind the unchanged strict IndexedDB port inside one owned Worker.
 * @param {object} scope Actual worker global or an isolated test host.
 * @param {object} store Complete existing storage port, never a validity flag.
 * @returns {void} Replies follow actual transaction completion, not request success.
 */
export function installProjectStoreWorker(scope, store) {
  let acknowledgement = null;
  scope.onmessage = async event => {
    const request = event.data;
    if (request?.version === 1 && request.kind === 'hello') {
      scope.postMessage({ version: 1, kind: 'ready' }); return;
    }
    if (request?.kind === 'acknowledge') {
      acknowledgement?.(request); return;
    }
    let completed = false;
    try {
      if (!request || request.version !== 1 || !Number.isSafeInteger(request.id) || request.id <= 0
          || !methods.includes(request.method) || !Array.isArray(request.args)) throw new Error('PROJECT_STORAGE_ABORTED');
      const result = await store[request.method](...request.args);
      completed = true;
      const segmented = prepareReply(request.method, result, request.args[0]);
      if (segmented) {
        // Backpressure keeps each native clone in a separate message and makes
        // Chromium release it before the next checkpoint is sent.
        for (const [index, source] of segmented.strings.entries()) {
          try {
            await new Promise((resolve, reject) => {
              acknowledgement = reply => {
                if (reply.version === 1 && reply.id === request.id && reply.index === index) resolve();
                else reject(new Error('PROJECT_STORAGE_ABORTED'));
              };
              scope.postMessage({ version: 1, id: request.id, kind: 'part', index, source });
            });
          } finally { acknowledgement = null; }
        }
        scope.postMessage({ version: 1, id: request.id, ok: true, result: segmented.layout, segmented: true });
      } else scope.postMessage({ version: 1, id: request.id, ok: true, result });
    } catch (error) {
      scope.postMessage({ version: 1, id: request?.id, ok: false,
        error: { name: error.name, message: error.message, code: error.code, property: error.property },
        uncertain: completed && ['write', 'remember'].includes(request.method) });
    }
  };
}

// Installing a handler opens no database and performs no mutation. The real
// handshake is requested by the owner before it dispatches any storage operation.
installProjectStoreWorker(globalThis, createProjectStore(globalThis.indexedDB));
