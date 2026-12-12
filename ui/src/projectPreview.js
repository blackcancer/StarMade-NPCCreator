/** One owned Worker and one immutable request; stale/cancelled work never publishes. */
import { assertProjectPreviewRequest, compileProjectPreview } from './projectPreviewCompile.js';

export function createProjectPreview({ browser = window, source = globalThis.__NPCC_PREVIEW_WORKER__ ?? '' } = {}) {
  let worker = null, pending = null, cached = null, disposed = false, disabled = !source || typeof browser.Worker !== 'function';
  const clearTimer = job => { if (job.timer !== null) { browser.clearTimeout(job.timer); job.timer = null; } };
  const terminate = () => { if (worker) { worker.terminate(); worker = null; } };
  const cancel = () => {
    if (pending) { const job = pending; pending = null; clearTimer(job); terminate(); job.resolve(null); }
  };
  const finish = (job, value) => {
    if (pending !== job) return;
    if (!Object.hasOwn(value, 'error')) cached = { request: job.request, result: Object.freeze({ ...value,
      counts: Object.freeze({ ...value.counts }),
      diagnostics: Object.freeze(value.diagnostics.map(issue => Object.freeze({ ...issue }))) }) };
    pending = null; clearTimer(job); job.resolve(value);
  };
  const fallback = job => {
    if (pending !== job) return;
    clearTimer(job); disabled = true; terminate();
    // Yield to the host before the synchronous file-open fallback. It uses the
    // identical pure compiler/protocol, not a reduced or permissive compiler.
    Promise.resolve().then(() => {
      if (pending !== job) return;
      try { finish(job, compileProjectPreview(job.request)); }
      catch (error) { finish(job, { version: 1, revision: job.request.revision, error: String(error.message) }); }
    });
  };
  // Only cached deliberately owns one completed snapshot. Reused transport
  // callbacks must not retain a last job, especially after an error/disposal.
  const bindWorker = transport => {
    transport.onmessage = event => {
      if (worker !== transport || pending === null) return;
      const job = pending, data = event.data;
      if (!data || data.version !== 1 || data.revision !== job.request.revision
          || !(typeof data.error === 'string' || (data.lua === null || typeof data.lua === 'string')
            && Array.isArray(data.diagnostics) && Number.isSafeInteger(data.counts?.nodes) && data.counts.nodes >= 0
            && Number.isSafeInteger(data.counts?.hooks) && data.counts.hooks >= 0)) { fallback(job); return; }
      finish(job, data);
    };
    transport.onerror = transport.onmessageerror = event => {
      if (worker === transport && pending !== null) fallback(pending);
      event?.preventDefault();
    };
  };
  const start = job => {
    if (disabled) { fallback(job); return; }
    try {
      if (!worker) {
        const url = browser.URL.createObjectURL(new browser.Blob([source], { type: 'application/javascript' }));
        try { worker = new browser.Worker(url); }
        finally { browser.URL.revokeObjectURL(url); }
        bindWorker(worker);
      }
      job.timer = browser.setTimeout(() => fallback(job), 30000);
      worker.postMessage(job.request);
    } catch { fallback(job); }
  };
  return {
    compile(snapshot, revision) {
      if (disposed) throw new Error('PREVIEW_DISPOSED');
      const request = Object.freeze({ version: 1, revision, project: snapshot?.project, dialogueId: snapshot?.dialogueId });
      assertProjectPreviewRequest(request);
      // A later event can describe the exact same complete snapshot while its
      // compilation is still running. Adopt that result for the new revision;
      // the scheduler independently prevents the old revision from publishing.
      if (pending && pending.request.project === request.project && pending.request.dialogueId === request.dialogueId)
        return pending.promise.then(result => result === null ? null : { ...result, revision });
      cancel();
      // One editor-owned complete snapshot/result. No partial dependency key,
      // business-object alias, history-wide cache or game-resource ownership.
      if (cached && cached.request.project === request.project && cached.request.dialogueId === request.dialogueId)
        return Promise.resolve({ ...cached.result, revision });
      cached = null;
      const job = { request, resolve: null, timer: null, promise: null };
      job.promise = new Promise(resolve => { job.resolve = resolve; });
      pending = job; start(job);
      return job.promise;
    },
    cancel,
    mode: () => disabled ? 'fallback' : 'worker',
    dispose() { disposed = true; cached = null; cancel(); terminate(); },
  };
}
