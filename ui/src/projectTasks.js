/** @fileoverview Owned browser tasks, never a microtask or business-admission cache. */

/**
 * Yield through an owned MessageChannel when available; timers remain the fallback.
 * @param {Window|object} browser Browser task ports, not imported project data.
 * @returns {{schedule:Function,cancel:Function,dispose:Function,pending:Function}} Opaque handles and exact cleanup.
 */
export function createProjectTaskScheduling(browser) {
  const channel = typeof browser.MessageChannel === 'function' ? new browser.MessageChannel() : null;
  const pending = new Map(), handles = new WeakMap();
  let sequence = 0, disposed = false;
  const execute = id => {
    const job = pending.get(id);
    if (!job) return;
    pending.delete(id); handles.delete(job.handle);
    job.callback();
  };
  if (channel) channel.port1.onmessage = event => execute(event.data);
  const cancel = handle => {
    const id = handles.get(handle), job = pending.get(id);
    if (!job) return;
    pending.delete(id); handles.delete(handle);
    if (!channel) browser.clearTimeout(job.timer);
  };
  return {
    schedule(callback) {
      if (disposed) throw new Error('PROJECT_TASK_SCHEDULER_DISPOSED');
      const handle = Object.freeze({}), id = ++sequence, job = { handle, callback, timer: null };
      pending.set(id, job); handles.set(handle, id);
      try {
        if (channel) channel.port2.postMessage(id);
        else job.timer = browser.setTimeout(() => execute(id), 0);
      } catch (error) { pending.delete(id); handles.delete(handle); throw error; }
      return handle;
    },
    cancel,
    pending: () => pending.size,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const job of pending.values()) cancel(job.handle);
      if (channel) { channel.port1.onmessage = null; channel.port1.close(); channel.port2.close(); }
    },
  };
}
