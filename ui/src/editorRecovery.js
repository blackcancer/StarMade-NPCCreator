/** @fileoverview Durable editor checkpoints; never silently overwrite a saved or live draft. */
import { getFailedRecovery, prepareWorkspaceReplacement, validateWorkspaceState, WORKSPACE_LIMITS } from './workspaceImport.js';
import { validateRecoveryRecord } from './recoveryStore.js';

/**
 * Coordinate one editor with a revision-checked browser store.
 * Autosaves and explicit checkpoints share an ordered queue. An asynchronous
 * read never replaces edits made while it was pending. Storage errors remain
 * visible independently of Lua generation, and leave manual JSON export usable.
 * @param {object} options Explicit editor, storage, name and status adapters.
 * @returns {object} Startup, save, pre-replacement and explicit restore operations.
 */
export function createEditorRecovery({ Blockly, workspace, store, getName, setName, report }) {
  let ready = false, revision = 0, saved, pending = 0, problem = false;
  let queue = Promise.resolve();
  const snapshot = () => {
    if (getFailedRecovery(workspace)) throw new Error('WORKSPACE_RECOVERY_REQUIRED: Export the retained workspace before continuing.');
    const value = { name: getName(), state: Blockly.serialization.workspaces.save(workspace) };
    validateWorkspaceState(Blockly, value.state);
    if (typeof value.name !== 'string' || value.name.length > 1024) throw new Error('RECOVERY_NAME_LIMIT: Script name exceeds 1024 characters.');
    return JSON.stringify(value);
  };
  const decode = raw => {
    if (new TextEncoder().encode(raw).length > WORKSPACE_LIMITS.bytes + 8192) throw new Error('RECOVERY_SIZE_LIMIT: Saved draft exceeds its budget.');
    const value = JSON.parse(raw);
    if (!value || typeof value.name !== 'string' || value.name.length > 1024) throw new Error('RECOVERY_INVALID_NAME');
    validateWorkspaceState(Blockly, value.state);
    return value;
  };
  const failed = error => { problem = true; report('Recovery unavailable: ' + error.message); };
  const enqueue = task => {
    pending++;
    const result = queue.then(task).finally(() => { pending--; });
    queue = result.catch(failed);
    return result;
  };
  const persist = async checkpoint => {
    if (!ready) throw new Error('RECOVERY_NOT_READY: Restore or export saved recovery before replacing work.');
    const raw = snapshot();
    if (raw !== saved || checkpoint) {
      report('Saving draft locally…');
      const record = await store.write(revision, raw, checkpoint);
      revision = record.revision; saved = raw;
    }
    problem = false;
    report(raw === snapshot() ? 'Draft saved locally' : 'Draft changed; save pending');
  };
  return {
    async start() {
      try {
        const before = snapshot();
        const record = await store.read();
        if (record !== undefined) {
          validateRecoveryRecord(record);
          const value = decode(record.current);
          if (snapshot() !== before || workspace.getAllBlocks(false).length) {
            throw new Error('RECOVERY_AVAILABLE: Existing work was kept. Use Restore saved draft or export both drafts.');
          }
          const commit = prepareWorkspaceReplacement(Blockly, workspace, value.state, null);
          commit(); setName(value.name);
          revision = record.revision; saved = record.current; ready = true; problem = false;
          report('Saved draft restored');
          return true;
        }
        ready = true; problem = false;
        if (snapshot() !== before || workspace.getAllBlocks(false).length) await persist(false);
        return false;
      } catch (error) { failed(error); return true; }
    },
    save: () => enqueue(() => persist(false)),
    beforeReplace: () => enqueue(() => persist(true)),
    hasUnsavedWork: () => {
      try { return pending > 0 || problem || !ready || snapshot() !== saved; }
      catch { return true; }
    },
    exportSaved: () => store.read(),
    restore: (previous, confirmReplace) => enqueue(async () => {
      const record = validateRecoveryRecord(await store.read());
      const raw = previous ? record.previous : record.current;
      if (raw === null) throw new Error('RECOVERY_NO_PREVIOUS: No pre-replacement checkpoint exists.');
      const value = decode(raw), name = getName();
      const commit = prepareWorkspaceReplacement(Blockly, workspace, value.state, confirmReplace);
      if (!commit) return false;
      // Explicit user-approved conflict resolution adopts the observed revision;
      // the transaction still refuses a newer concurrent writer.
      const backup = snapshot();
      const checkpoint = await store.write(record.revision, backup, true);
      revision = checkpoint.revision; saved = backup; ready = true;
      if (getName() !== name) throw new Error('WORKSPACE_CHANGED: Script name changed during recovery.');
      commit(); setName(value.name);
      await persist(false);
      return true;
    }),
  };
}
