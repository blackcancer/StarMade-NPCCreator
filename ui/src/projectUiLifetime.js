/** Own listeners/jobs until retirement; never an admission or permission cache. */
export function createProjectUiLifetime({ schedule, cancel }) {
  let active = true, retirement = null;
  const pending = new Set(), listeners = [], timers = new Map();
  const assertActive = () => { if (!active) throw new Error('PROJECT_UI_DISPOSED'); };
  return {
    active: () => active,
    assertActive,
    pending: () => pending.size,
    yieldTask() {
      if (!active) return Promise.resolve();
      return new Promise(resolve => {
        const token = { handle: null };
        const complete = () => { timers.delete(token); resolve(); };
        // A supported host scheduler can also invoke its callback synchronously.
        timers.set(token, complete);
        try { token.handle = schedule(complete); }
        catch (error) { timers.delete(token); throw error; }
      });
    },
    listen(target, type, handler) {
      assertActive();
      target.addEventListener(type, handler);
      listeners.push([target, type, handler]);
    },
    track(action) {
      assertActive();
      let release;
      const observed = new Promise(resolve => { release = resolve; });
      // Register before invoking code: an action can synchronously retire us.
      pending.add(observed);
      const finish = () => { pending.delete(observed); release(); };
      let result;
      try { result = Promise.resolve(action()); }
      catch (error) { finish(); throw error; }
      result.then(finish, finish);
      return result;
    },
    dispose() {
      if (retirement) return retirement;
      active = false;
      for (const [target, type, handler] of listeners) target.removeEventListener(type, handler);
      listeners.length = 0;
      for (const [token, complete] of timers) { cancel(token.handle); complete(); }
      retirement = (async () => {
        while (pending.size) await Promise.all([...pending]);
      })();
      return retirement;
    },
  };
}
