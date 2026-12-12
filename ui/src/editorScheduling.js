/** Coalesce completed edits; UI selection is not business compilation authority. */
import { createProjectUiLifetime } from './projectUiLifetime.js';
export function isSemanticBlocklyEvent(event, moveType = 'move') {
  if (event?.type === moveType && (event.oldParentId !== event.newParentId || event.oldInputName !== event.newInputName)) return true;
  return !event?.isUiEvent;
}

/** Pace complete panels, never partial models; old jobs cannot render later stages. */
export function createProjectViewScheduling({ schedule, cancel = () => {}, stages }) {
  let revision = 0, disposed = false, dirty = true, job = null;
  const lifetime = createProjectUiLifetime({ schedule, cancel });
  const refresh = () => {
    if (disposed) return Promise.resolve(false);
    const owner = { token: ++revision, promise: null }; dirty = true;
    const execute = async () => {
      for (const stage of stages) {
        await lifetime.yieldTask();
        if (disposed || owner.token !== revision) return false;
        await stage({ current: () => !disposed && owner.token === revision,
          yieldTask: () => lifetime.yieldTask() });
        if (disposed || owner.token !== revision) return false;
      }
      dirty = false;
      return true;
    };
    job = owner;
    owner.promise = lifetime.track(execute).finally(() => { if (job === owner) job = null; });
    return owner.promise;
  };
  return {
    refresh,
    pending: () => !disposed && dirty,
    /** Join current work or rebuild cancelled views, including BFCache restore. */
    flush() {
      if (disposed) return Promise.resolve(false);
      if (job?.token === revision) return job.promise;
      return dirty ? refresh() : Promise.resolve(true);
    },
    invalidate() { revision++; dirty = true; },
    dispose() { disposed = true; revision++; void lifetime.dispose(); },
  };
}

/**
 * Coalesce complete capture, optional owned asynchronous preparation and render.
 * @param {object} ports Existing business ports and owned task scheduling.
 * @param {Function} [ports.prepareAsync] Fresh complete read after owned host tasks;
 *   null declines publication. The synchronous prepare/capture API is retained.
 * @returns {object} Revision owner and explicit capture/flush/retirement controls.
 * @example createEditorScheduling({ ...ports, prepareAsync: async pacing => {
 *   await pacing.yieldTask(); return pacing.current() ? readCompleteSnapshot() : null;
 * } });
 */
export function createEditorScheduling({ schedule, capture, captureNow = capture, prepare, prepareAsync, compile, render, failure, invalidate, cancel,
  schedulePublication = schedule, cancelPublication = () => {} }) {
  let revision = 0, queued = false, semantic = false, disposed = false, running = Promise.resolve(false);
  let completed = 0, capturing = null;
  const publicationOwner = () => createProjectUiLifetime({ schedule: schedulePublication, cancel: cancelPublication });
  let publication = publicationOwner();
  const failed = (error, token) => {
    if (disposed || token !== revision) return false;
    failure(error); completed = token; return false;
  };
  const compileSnapshot = (snapshot, token) => {
    if (disposed || token !== revision) return false;
    return Promise.resolve(compile(snapshot, token)).then(result => {
      if (disposed || token !== revision || result === null) return false;
      const current = () => !disposed && token === revision;
      const finish = () => {
        if (!current()) return false;
        completed = token; return true;
      };
      // A complete result is not a completed publication until its owned
      // rendering phases finish. Retirement releases dead host tasks; every
      // publisher must check current immediately before its actual DOM write.
      const owner = publication;
      const rendered = render(result, { current, yieldTask: () => owner.yieldTask() });
      return rendered && typeof rendered.then === 'function' ? Promise.resolve(rendered).then(finish) : finish();
    });
  };
  const compileCurrent = token => {
    if (disposed || token !== revision) return false;
    // Older hosts retain synchronous preparation and its timing. Only the
    // explicit async port may wait before the fresh full business read. Its
    // exact lifetime releases dead tasks, and compilation rechecks authority
    // after the actual preparation, including reentrant source changes.
    if (typeof prepareAsync !== 'function') return compileSnapshot(prepare(), token);
    const owner = publication;
    const pacing = { current: () => !disposed && token === revision,
      yieldTask: () => owner.yieldTask() };
    return Promise.resolve(prepareAsync(pacing)).then(snapshot =>
      snapshot === null ? false : compileSnapshot(snapshot, token));
  };
  const flush = () => {
    if (disposed || !queued) return running;
    queued = false;
    const token = revision;
    try {
      let captured;
      if (semantic) { semantic = false; captured = capture(); }
      if (captured && typeof captured.then === 'function') {
        capturing = token;
        running = Promise.resolve(captured).then(result => {
          if (capturing === token) capturing = null;
          return result === null ? false : compileCurrent(token);
        }).catch(error => {
          if (capturing === token) capturing = null;
          return failed(error, token);
        });
      } else running = Promise.resolve(compileCurrent(token)).catch(error => failed(error, token));
    } catch (error) { running = Promise.resolve(failed(error, token)); }
    return running;
  };
  const request = business => {
    if (disposed) return;
    // Invalidate publication immediately, but let compile compare the completed
    // snapshot before terminating an owner that may be doing identical work.
    revision++;
    if (business) { semantic = true; invalidate(); }
    if (!queued) { queued = true; schedule(flush); }
  };
  return {
    changed(event) { if (isSemanticBlocklyEvent(event)) request(true); },
    request: () => request(false),
    capture() {
      if (disposed) return;
      if (capturing !== null) { capturing = null; cancel(); semantic = true; request(false); }
      if (semantic) { semantic = false; return captureNow(); }
    },
    flush,
    status: () => ({ revision, completed, pending: queued || completed !== revision }),
    /** A cached page keeps its data/UI, never its pending publication authority. */
    suspend() {
      if (disposed) return;
      revision++; queued = false; capturing = null; cancel();
      void publication.dispose(); publication = publicationOwner();
    },
    dispose() { disposed = true; queued = false; semantic = false; cancel(); void publication.dispose(); },
  };
}
