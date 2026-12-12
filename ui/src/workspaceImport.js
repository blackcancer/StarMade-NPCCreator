/** @fileoverview Bounded, staged Blockly replacement and emergency recovery. */

export const WORKSPACE_LIMITS = Object.freeze({ bytes: 2 * 1024 * 1024, objects: 50000, depth: 512 });
const recovery = new WeakMap();
const nativeLoads = new WeakMap();

/**
 * Bind the locked native dependency at trusted bundle bootstrap, before jobs.
 * Minification changes function source, not the selected 10.4.3 serializer ABI.
 * This binds code identity only: never call from project data or accept a DTO
 * claiming validation. Replacing the provider function later invalidates it.
 */
export function bindBundledWorkspaceLoading(Blockly) {
  const load = Blockly.serialization.workspaces.load;
  if (Blockly.VERSION !== '10.4.3' || typeof Blockly.WorkspaceSvg !== 'function' || typeof load !== 'function') {
    throw new Error('UNSUPPORTED_BUNDLED_BLOCKLY_LOADER');
  }
  nativeLoads.set(load, true);
}

/** Frozen 10.4.3 code capability, not a workspace fingerprint or admission cache. */
function ownsNativeLoadPhases(Blockly, load) {
  if (Blockly.VERSION !== '10.4.3' || typeof Blockly.WorkspaceSvg !== 'function') return false;
  if (!nativeLoads.has(load)) {
    const source = Reflect.apply(Function.prototype.toString, load, []);
    let signature = 2166136261;
    for (let index = 0; index < source.length; index++) signature = Math.imul(signature ^ source.charCodeAt(index), 16777619);
    // Installed Node and browser loaders must independently match this code
    // signature. It selects a qualified native ABI only; it is not cryptographic
    // verification and can never authorize data or skip workspace admission.
    nativeLoads.set(load, (signature >>> 0) === 1915475597);
  }
  return nativeLoads.get(load);
}

/** Same public serializer order, with a cache lease closed in every owned phase. */
function loadOwnedNativePhases(Blockly, state, workspace) {
  const registered = Blockly.registry.getAllItems(Blockly.registry.Type.SERIALIZER, true);
  if (!registered) return;
  const serializers = Object.entries(registered).sort((a, b) => b[1].priority - a[1].priority);
  Blockly.Events.setRecordUndo(false);
  if (!Blockly.Events.getGroup()) Blockly.Events.setGroup(true);
  const rendered = workspace instanceof Blockly.WorkspaceSvg;
  let cacheStarted = false, resizingStarted = false;
  try {
    Blockly.utils.dom.startTextWidthCache(); cacheStarted = true;
    if (rendered) { resizingStarted = true; workspace.setResizesEnabled(false); }
    for (let index = serializers.length - 1; index >= 0; index--) serializers[index][1]?.clear(workspace);
    for (const [name, serializer] of serializers) if (state[name]) serializer?.load(state[name], workspace);
  } finally {
    try { if (resizingStarted) workspace.setResizesEnabled(true); }
    finally { if (cacheStarted) Blockly.utils.dom.stopTextWidthCache(); }
  }
  // Cache ownership is already closed before construction/firing can fail.
  Blockly.Events.fire(new (Blockly.Events.get(Blockly.Events.FINISHED_LOADING))(workspace));
}

/** Return the last pre-replacement snapshot if rollback itself failed. */
export function getFailedRecovery(workspace) {
  return recovery.get(workspace);
}

/** Reject malformed, recursive or excessive state before invoking Blockly. */
export function validateWorkspaceState(Blockly, state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw new Error('INVALID_WORKSPACE: Expected a workspace object.');
  }
  const serializers = Blockly.registry.getAllItems(Blockly.registry.Type.SERIALIZER, true);
  for (const key of Object.keys(state)) {
    if (!Object.hasOwn(serializers, key)) throw new Error(`UNSUPPORTED_WORKSPACE_SECTION: ${key}`);
  }
  if (Object.hasOwn(state, 'blocks')) {
    const blocks = state.blocks;
    if (!blocks || typeof blocks !== 'object' || Array.isArray(blocks) || !Array.isArray(blocks.blocks)) {
      throw new Error('INVALID_WORKSPACE: Expected blocks.blocks to be an array.');
    }
    if (Object.hasOwn(blocks, 'languageVersion') && blocks.languageVersion !== 0) {
      throw new Error('UNSUPPORTED_WORKSPACE_VERSION: Expected Blockly languageVersion 0.');
    }
  }
  const pending = [[state, 0]];
  const seen = new Set();
  while (pending.length) {
    const [value, depth] = pending.pop();
    if (!value || typeof value !== 'object') continue;
    if (seen.has(value)) throw new Error('RECURSIVE_WORKSPACE: Repeated object reference.');
    seen.add(value);
    if (seen.size > WORKSPACE_LIMITS.objects || depth > WORKSPACE_LIMITS.depth) {
      throw new Error('WORKSPACE_LIMIT: Object count or nesting exceeds the import budget.');
    }
    for (const child of Object.values(value)) pending.push([child, depth + 1]);
  }
  if (new TextEncoder().encode(JSON.stringify(state)).length > WORKSPACE_LIMITS.bytes) {
    throw new Error('WORKSPACE_LIMIT: Input exceeds 2 MiB.');
  }
}

/** Run a load with events suppressed and restore Blockly's global event context. */
export function loadWorkspaceSilently(Blockly, state, workspace) {
  const group = Blockly.Events.getGroup();
  const recordUndo = Blockly.Events.getRecordUndo();
  Blockly.Events.disable();
  try {
    const load = Blockly.serialization.workspaces.load;
    if (ownsNativeLoadPhases(Blockly, load)) loadOwnedNativePhases(Blockly, state, workspace);
    else Reflect.apply(load, Blockly.serialization.workspaces, [state, workspace]);
  } finally {
    Blockly.Events.setGroup(group);
    Blockly.Events.setRecordUndo(recordUndo);
    Blockly.Events.enable();
  }
}

/**
 * Validate in an isolated headless workspace before asking to replace the editor.
 * Existing undo/redo events survive failed replacement; success starts new history.
 * @param {object} Blockly The same Blockly runtime used by the editor.
 * @param {import('blockly').Workspace} workspace Current editor workspace.
 * @param {object} state Parsed workspace state, never executable Lua.
 * @param {() => boolean} confirmReplace User approval for replacing existing blocks.
 * @returns {null|(() => boolean)} Null on cancellation; a guarded commit otherwise.
 * @throws {Error} Invalid input or load failure; emergency snapshot retained if needed.
 */
export function prepareWorkspaceReplacement(Blockly, workspace, state, confirmReplace) {
  if (recovery.has(workspace)) {
    throw new Error('WORKSPACE_RECOVERY_REQUIRED: Export the recovery workspace, then reload the editor before importing again.');
  }
  validateWorkspaceState(Blockly, state);
  const staging = new Blockly.Workspace();
  try {
    loadWorkspaceSilently(Blockly, state, staging);
  } finally {
    staging.dispose();
  }
  if (workspace.getAllBlocks(false).length && !confirmReplace()) return null;

  const previous = Blockly.serialization.workspaces.save(workspace);
  const fingerprint = JSON.stringify(previous);
  return () => {
    if (JSON.stringify(Blockly.serialization.workspaces.save(workspace)) !== fingerprint) {
      throw new Error('WORKSPACE_CHANGED: Editing continued during checkpoint creation; replacement cancelled.');
    }
    recovery.set(workspace, previous);
    try {
      loadWorkspaceSilently(Blockly, state, workspace);
    } catch (error) {
      try {
        loadWorkspaceSilently(Blockly, previous, workspace);
        recovery.delete(workspace);
      } catch (restoreError) {
        throw new Error(`WORKSPACE_RECOVERY_FAILED: ${error.message}; ${restoreError.message}. Export the recovery workspace before continuing.`);
      }
      throw error;
    }
    recovery.delete(workspace);
    workspace.clearUndo();
    return true;
  };
}

/** Synchronous replacement for callers that do not own a browser recovery store. */
export function replaceWorkspace(Blockly, workspace, state, confirmReplace) {
  const commit = prepareWorkspaceReplacement(Blockly, workspace, state, confirmReplace);
  return commit ? commit() : false;
}
