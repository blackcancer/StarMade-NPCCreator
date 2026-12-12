/** One owned capture job. No business cache, and no authority granted by transport success. */
import { assertProjectCaptureRequest, compileProjectCapture } from './projectCaptureCompile.js';

export function createProjectCapture({ Blockly, browser, source = globalThis.__NPCC_CAPTURE_WORKER__ ?? '',
  validate = assertProjectCaptureRequest, compile = compileProjectCapture }) {
  let worker = null, pending = null, disposed = false, disabled = !source || typeof browser.Worker !== 'function';
  const clearTimer = job => { if (job.timer !== null) { browser.clearTimeout(job.timer); job.timer = null; } };
  const terminate = () => { if (worker) { worker.terminate(); worker = null; } };
  const cancel = () => {
    if (pending) { const job = pending; pending = null; clearTimer(job); terminate(); job.resolve(null); }
  };
  const finish = (job, value) => {
    if (pending !== job) return;
    pending = null; clearTimer(job); job.resolve(value);
  };
  const fallback = job => {
    if (pending !== job) return;
    clearTimer(job); disabled = true; terminate();
    Promise.resolve().then(() => {
      if (pending !== job) return;
      try { finish(job, compile(Blockly, job.request)); }
      catch (error) { finish(job, { version: 1, revision: job.request.revision, error: String(error.message) }); }
    });
  };
  // Idle workers may outlive many complete snapshots. Install these callbacks
  // outside start(job), so they retain the transport, never its last request.
  const bindWorker = transport => {
    transport.onmessage = event => {
      if (worker !== transport || pending === null) return;
      const job = pending, data = event.data;
      if (!data || data.version !== 1 || data.revision !== job.request.revision
          || !(typeof data.error === 'string' || typeof data.project === 'string'
            && typeof data.supported === 'boolean' && Array.isArray(data.diagnostics))) { fallback(job); return; }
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
    capture(snapshot, revision) {
      if (disposed) throw new Error('CAPTURE_DISPOSED');
      const request = Object.freeze({ ...snapshot, version: 1, revision });
      validate(request);
      // Blockly can dispatch another event for the same completed edit while
      // staging is still running. Both prefixes were allocated by this host;
      // adopt the first job's fresh IDs only for identical complete inputs.
      if (pending && ['operation', 'project', 'workspace', 'name', 'dialogueId', 'locale', 'targets', 'exportLocale'].every(key => pending.request[key] === request[key]))
        return pending.promise.then(result => result === null ? null : { ...result, revision });
      cancel();
      const job = { request, resolve: null, timer: null, promise: null };
      job.promise = new Promise(resolve => { job.resolve = resolve; });
      pending = job; start(job); return job.promise;
    },
    cancel,
    mode: () => disabled ? 'fallback' : 'worker',
    dispose() { disposed = true; cancel(); terminate(); },
  };
}
