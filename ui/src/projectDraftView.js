/** One private full-byte admission cache, never a business store or edit authority. */
import { loadNpcProject, loadNpcProjectAsync, readPreparedProjectLoad } from '../../src/project/NpcProject.ts';
import { freezeOwnedProjectRead, freezeOwnedProjectReadAsync } from '../../src/project/ProjectReadSnapshot.ts';

export function createProjectDraftView(load = loadNpcProject) {
  let retainedRaw = null, retained = null, key = null, stamp = null;
  let preparation = 0;
  const view = (raw, parts) => {
    // Incomplete/invalid documents retain their actual admission diagnostics;
    // new bytes always take the complete normal schema/semantic boundary.
    if (retained === null || raw !== retainedRaw) {
      preparation++;
      const loaded = load(raw);
      retainedRaw = raw; retained = freezeOwnedProjectRead(loaded);
    }
    // Compare complete host-owned primitive components without embedding two
    // copies of the whole project in another enormous JSON string. Tokens are
    // session-local CAS hints, not serialized identities or authorizations.
    const nextKey = [raw, ...parts];
    if (key === null || nextKey.length !== key.length || nextKey.some((value, index) => value !== key[index])) {
      // Reference identity cannot collide across editors/reloads or be
      // reconstructed from a serialized/borrowed token. Keep it immutable.
      key = nextKey; stamp = Object.freeze({});
    }
    return Object.freeze({ ...retained, stamp });
  };
  return {
    view,
    /** Only private raw-codec provenance can borrow a read; all other bytes receive full admission. */
    async prepare(raw, yieldTask, currentProject) {
      if (retained !== null && raw === retainedRaw) return true;
      const token = ++preparation;
      const guardedYield = async () => {
        await yieldTask();
        if (token !== preparation) throw new Error('PROJECT_DRAFT_VIEW_STALE');
      };
      // Custom synchronous loader ports keep their original complete behavior.
      const native = load === loadNpcProject;
      const owned = native ? readPreparedProjectLoad(currentProject, raw) : null;
      const loaded = owned ?? (native ? await loadNpcProjectAsync(raw, guardedYield) : load(raw));
      const next = owned ?? (native ? await freezeOwnedProjectReadAsync(loaded, guardedYield) : freezeOwnedProjectRead(loaded));
      if (token !== preparation) return false;
      retainedRaw = raw; retained = next; return true;
    },
    read(raw, parts) {
      const snapshot = view(raw, parts), { stamp, ...loaded } = snapshot;
      return { ...structuredClone(loaded), stamp };
    },
  };
}
