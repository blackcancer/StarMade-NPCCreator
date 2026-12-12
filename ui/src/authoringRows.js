/** @fileoverview Owned complete DOM rows; paced preparations never grant business permission. */
export function createAuthoringRows() {
  let lastContainer = null, lastOwner = null, rows = new Map();
  let generation = 0, buttons = new Map();
  // The live DOM is always checked at publication. A paced descriptor plan
  // saves repeated serialization; it does not attest ownership of DOM nodes.
  const publish = (container, owner, models, keys, stamps, build) => {
      const sameOwner = container === lastContainer && owner === lastOwner;
      const wanted = new Set(keys), oldKeys = new Map([...rows].map(([key, row]) => [row.node, key]));
      const next = new Map(), targets = new Map(), nextButtons = new Map(); let changed = false;
      if (!sameOwner) { container.replaceChildren(); changed = true; }
      let cursor = container.firstChild;
      for (let index = 0; index < models.length; index++) {
        while (cursor && !wanted.has(oldKeys.get(cursor))) {
          const retired = cursor; cursor = cursor.nextSibling; retired.remove(); changed = true;
        }
        const key = keys[index], stamp = stamps === null ? JSON.stringify(models[index]) : stamps[index], previous = rows.get(key);
        // Duplicate IDs keep distinct occurrence slots. Only still-owned rows
        // with the complete rendered descriptor may survive a reorder/edit.
        const row = sameOwner && previous?.stamp === stamp && previous.node.parentNode === container
          ? previous : { ...build(models[index], key), stamp };
        if (row.node !== cursor) {
          changed = true;
          if (previous?.node === cursor) container.replaceChild(row.node, cursor);
          else container.insertBefore(row.node, cursor);
        }
        cursor = row.node.nextSibling;
        const register = (button, id) => {
          if (!targets.has(id)) targets.set(id, button);
          const previous = nextButtons.get(id);
          nextButtons.set(id, { button, row, previous });
        };
        row.targets.forEach(register);
        for (const [id, button] of row.extra ?? []) register(button, id);
        next.set(key, row);
      }
      while (cursor) { const retired = cursor; cursor = cursor.nextSibling; retired.remove(); changed = true; }
      lastContainer = container; lastOwner = owner; rows = next; buttons = nextButtons;
      return { targets, changed };
  };
  const renderer = {
    render(container, owner, models, build) {
      generation++;
      const counts = new Map(), keys = models.map(model => {
        const occurrence = counts.get(model.key) ?? 0; counts.set(model.key, occurrence + 1);
        return JSON.stringify([model.key, occurrence]);
      });
      return publish(container, owner, models, keys, null, build);
    },
    cancel() { generation++; },
    /** Update all occurrences, including shared graph edges. Retire changed
     * descriptor stamps so a later full publication never reuses stale state. */
    select(before, after) {
      if (before === after) return;
      for (const id of [before, after]) {
        for (let entry = buttons.get(id); entry; entry = entry.previous) {
          entry.button.setAttribute('aria-pressed', String(id === after));
          entry.row.stamp = null;
        }
      }
    },
    /**
     * Prepare detached rows, preserving the visible owner until a guarded commit.
     * @param {Element} container Actual presentation container, not an authority.
     * @param {string} owner Complete presentation-owner identity.
     * @param {object[]} models Structured-cloneable descriptors, owned before await.
     * @param {Function} build Synchronous inert DOM construction from a separate descriptor copy; may throw.
     * @param {{yieldTask:()=>Promise<void>,current:()=>boolean}} pacing Host task and live revision guard.
     * @returns {Promise<null|Function>} Null if obsolete; otherwise one guarded full commit.
     */
    async prepare(container, owner, models, build, { yieldTask, current }) {
      const token = ++generation;
      const valid = () => token === generation && current();
      if (!valid()) return null;
      const snapshot = structuredClone(models), prepared = new Map(), counts = new Map(), keys = [], stamps = [];
      // A DOM builder may retain its argument. It must never expose our stamped
      // plan to mutations across host tasks or between preparation and commit.
      const buildOwned = (model, key) => build(structuredClone(model), key);
      for (let index = 0; index < snapshot.length; index++) {
        // A reentrant renderer can revoke this batch during a build. The full
        // project guard can compare megabytes of text, so run it at host task
        // boundaries and before publication, not once per detached DOM row.
        if (token !== generation) return null;
        const model = snapshot[index], occurrence = counts.get(model.key) ?? 0;
        counts.set(model.key, occurrence + 1);
        const key = JSON.stringify([model.key, occurrence]), stamp = JSON.stringify(model), previous = rows.get(key);
        keys.push(key); stamps.push(stamp);
        if (container !== lastContainer || owner !== lastOwner || previous?.stamp !== stamp
            || previous.node.parentNode !== container) prepared.set(key, buildOwned(model, key));
        if ((index + 1) % 64 === 0 && index + 1 < snapshot.length) {
          await yieldTask();
          if (!valid()) return null;
        }
      }
      if (!valid()) return null;
      return () => {
        if (!valid()) return null;
        // Every descriptor was owned and stamped before host tasks. Recheck
        // actual parents/order/foreign nodes now, and rebuild detached rows.
        generation++;
        return publish(container, owner, snapshot, keys, stamps, (model, key) => prepared.get(key) ?? buildOwned(model, key));
      };
    },
  };
  return renderer;
}
