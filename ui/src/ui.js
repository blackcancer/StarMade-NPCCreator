/** @fileoverview Editor actions; failed validation never reports successful export. */
import { renderLuaPreview, retireLuaPreview } from './luaPreview.js';
import { parseLuaToBlocklyState } from './parser/lua-to-blocks.js';
import { examples } from './examples/index.js';
import { localizeDiagnostic, localizeWorkspaceState, t } from './i18n.js';
import { getFailedRecovery, prepareWorkspaceReplacement, WORKSPACE_LIMITS } from './workspaceImport.js';
import { getImportConversion } from './importConversion.js';

const pendingImports = new WeakMap();
const recoveryControllers = new WeakMap();
const replacements = new WeakMap();
const element = id => document.getElementById(id);
const scriptName = () => element('scriptName').value || 'my-npc';
const status = message => { element('statusBar').textContent = message; };
const errorStatus = error => status(t('✗ Error: {message}', { message: localizeDiagnostic(String(error.message)) }));

/** Attach browser persistence without coupling the headless importer to storage. */
export function configureRecovery(workspace, controller) { recoveryControllers.set(workspace, controller); }

/** Persist the old workspace before commit; do not overwrite edits made while waiting. */
async function replaceEditor(Blockly, workspace, state, confirmReplace, name, stillCurrent) {
  const commit = prepareWorkspaceReplacement(Blockly, workspace, state, confirmReplace);
  if (!commit) return false;
  const beforeName = element('scriptName').value, token = Symbol('replacement');
  replacements.set(workspace, token);
  const controller = recoveryControllers.get(workspace);
  if (controller) await controller.beforeReplace();
  if (replacements.get(workspace) !== token || beforeName !== element('scriptName').value || !stillCurrent()) {
    throw new Error('IMPORT_STALE: Editing or another replacement continued during checkpoint creation.');
  }
  commit(); element('scriptName').value = name;
  showImportConversion(workspace);
  // The editor commit succeeded. Keep its output current even if the later
  // autosave fails; the recovery controller retains the backup and warning.
  if (controller) await controller.save().catch(() => {});
  return true;
}

/** Activate a tab only at the user's request, never during regeneration. */
export function showTab(id) {
  document.querySelectorAll('.tab').forEach((tab, i) => {
    tab.classList.toggle('active', ['lua', 'help'][i] === id);
  });
  document.querySelectorAll('.tab-content').forEach(tab => {
    tab.classList.toggle('active', tab.id === 'tab-' + id);
  });
}

/** Render generated Lua or a blocking diagnostic; return success explicitly. */
export function showPreviewPending() {
  element('luaOutput').dataset.previewState = 'pending';
  status(t('Compiling current project…'));
}

/** Terminal page disposal; cached-page restoration retains its current owner. */
export function retireLuaOutput() { retireLuaPreview(element('luaOutput')); }

/**
 * Allow preceding complete panels to lay out before reading the current code
 * scroll position. Both frame tasks retain the live editor revision; no Lua,
 * highlighting or user navigation is published by a superseded/retired owner.
 * @param {Function} generateLua Current complete compiler result or diagnostic.
 * @param {object|undefined} counts Complete generation counts.
 * @param {{current:()=>boolean,yieldTask:()=>Promise<void>}} pacing Owned frame tasks.
 * @returns {Promise<boolean>} The original synchronous rendering outcome, or false if retired.
 * @throws {Error} A refused scheduler is not a successful publication.
 * @example await generateAndShowAsync(() => 'return 0', { nodes: 0, hooks: 0 }, pacing);
 */
export async function generateAndShowAsync(generateLua, counts, { current, yieldTask }) {
  if (!current()) return false;
  await yieldTask();
  if (!current()) return false;
  await yieldTask();
  if (!current()) return false;
  return generateAndShow(generateLua, counts);
}

export function generateAndShow(generateLua, counts) {
  const output = element('luaOutput'), top = output.scrollTop, left = output.scrollLeft;
  let success;
  try {
    const lua = generateLua(scriptName());
    renderLuaPreview(output, lua);
    status(t('✓ Generated — {nodes} nodes, {hooks} hooks, {lines} lines', {
      nodes: counts?.nodes ?? window._npcState?.nodes?.length ?? 0,
      hooks: counts?.hooks ?? window._npcState?.hooks?.size ?? 0,
      lines: lua.split('\n').length,
    }));
    success = true;
    output.dataset.previewState = 'current';
  } catch (error) {
    retireLuaPreview(output);
    element('luaOutput').textContent = t('-- ERROR: {message}', { message: localizeDiagnostic(String(error.message)) });
    errorStatus(error);
    success = false;
    output.dataset.previewState = 'blocked';
  } finally {
    // Regeneration is not a navigation request: retain the current code view.
    output.scrollTop = top; output.scrollLeft = left;
  }
  return success;
}

/** Copy validated Lua; unavailable/denied clipboard uses a checked fallback. */
export async function copyLua(generateLua) {
  try {
    const lua = generateLua(scriptName());
    let fallback = false;
    try {
      await navigator.clipboard.writeText(lua);
    } catch {
      fallback = true;
      const field = document.createElement('textarea');
      field.value = lua;
      document.body.appendChild(field);
      try {
        field.select();
        if (!document.execCommand('copy')) throw new Error('CLIPBOARD_FAILED: Copy was refused.');
      } finally {
        field.remove();
      }
    }
    const badge = element('copyBadge');
    badge.style.display = 'block';
    setTimeout(() => { badge.style.display = 'none'; }, 2000);
    status(t(fallback ? '✓ Lua copied (fallback)' : '✓ Lua copied to clipboard'));
    return true;
  } catch (error) {
    errorStatus(error);
    return false;
  }
}

/** Release temporary download resources even if browser activation fails. */
function download(contents, name, type) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Download Lua only after successful compilation. */
export function downloadLua(generateLua) {
  try {
    const name = scriptName();
    download(generateLua(name), name + '.lua', 'text/plain');
    return true;
  } catch (error) {
    errorStatus(error);
    return false;
  }
}

/** Export editable JSON, including emergency recovery after a failed rollback. */
export function exportWorkspace(Blockly, workspace) {
  try {
    const state = getFailedRecovery(workspace) ?? Blockly.serialization.workspaces.save(workspace);
    const name = scriptName() + '.workspace.json';
    download(JSON.stringify(state, null, 2), name, 'application/json');
    status(t('✓ Workspace exported as {name}', { name }));
    return true;
  } catch (error) {
    errorStatus(error);
    return false;
  }
}

/** Display diagnostics as inert text; the complete record remains in workspace JSON. */
export function showImportConversion(workspace) {
  const panel = element('importConversion');
  if (!panel) return;
  const record = getImportConversion(workspace);
  panel.hidden = !record;
  if (!record) return;
  element('importConversionReport').textContent = record.issues.length
    ? t('{count} unrepresented statement(s). Validated Lua export blocked.', { count: record.issues.length }) + '\n'
      + record.issues.slice(0, 100).map(issue => t('{code} [statement {statement}]: {text}', issue)).join('\n')
      + '\n' + t('Complete diagnostics and original source are retained in workspace JSON.')
    : t('Original Lua retained. No loss detected by the supported-model checks. This is not a general Lua equivalence guarantee.');
}

/** Export retained original text without edits, never as regenerated or validated Lua. */
export function exportOriginalSource(workspace) {
  try {
    const failed = getFailedRecovery(workspace);
    const record = failed ? failed.npcImport : getImportConversion(workspace);
    if (!record) throw new Error('NO_IMPORTED_SOURCE: This workspace has no original Lua source.');
    download(record.source, scriptName() + '.original-unvalidated.lua', 'text/plain');
    status('Original Lua exported WITHOUT validation or current block edits.');
    return true;
  } catch (error) { errorStatus(error); return false; }
}

/** Open the hidden Import file input. */
export function triggerImportInput() {
  element('fileInput').click();
}

/** Ask before replacing an existing project, including when loading examples. */
function confirmReplacement() {
  return confirm(t('Replace the current workspace? Export it first to keep a copy.'));
}

/**
 * Read bounded JSON/Lua without executing Lua, then stage Blockly loading.
 * Slow/obsolete reads cannot overwrite later edits or newer imports.
 * @returns {void} FileReader callbacks report the eventual result.
 */
export function onFileLoad(event, Blockly, workspace, generateLua) {
  const file = event.target.files[0];
  if (!file) return;
  const token = Symbol('import');
  pendingImports.set(workspace, token);
  const current = () => pendingImports.get(workspace) === token;
  try {
    if (file.size > WORKSPACE_LIMITS.bytes) throw new Error('IMPORT_LIMIT: Input exceeds 2 MiB.');
    if (!/\.(lua|json)$/i.test(file.name)) throw new Error('IMPORT_TYPE: Select a Lua or JSON file.');
    const before = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
    const oldName = element('scriptName').value;
    const reader = new FileReader();
    reader.onerror = reader.onabort = () => {
      if (current()) errorStatus(new Error('IMPORT_READ_FAILED: File could not be read.'));
    };
    reader.onload = async () => {
      if (!current()) return;
      try {
        if (before !== JSON.stringify(Blockly.serialization.workspaces.save(workspace)) || oldName !== element('scriptName').value) {
          throw new Error('IMPORT_STALE: The workspace changed while reading. Import again.');
        }
        const source = reader.result;
        if (typeof source !== 'string' || new TextEncoder().encode(source).length > WORKSPACE_LIMITS.bytes) {
          throw new Error('IMPORT_LIMIT: Invalid or oversized text.');
        }
        const isLua = /\.lua$/i.test(file.name);
        const state = isLua ? parseLuaToBlocklyState(source) : JSON.parse(source);
        const name = file.name.replace(/(?:\.workspace)?\.(?:json|lua)$/i, '') || oldName;
        if (!await replaceEditor(Blockly, workspace, state, confirmReplacement, name, current)) return;
        if (generateAndShow(generateLua)) {
          status(t(isLua ? '✓ Lua imported: {name}' : '✓ Workspace imported: {name}', { name: file.name }));
        }
      } catch (error) {
        errorStatus(error);
      }
    };
    reader.readAsText(file);
  } catch (error) {
    errorStatus(error);
  } finally {
    event.target.value = '';
  }
}

/** Cancellation leaves blocks, output, status and pending reads untouched. */
export async function clearWorkspace(Blockly, workspace) {
  if (!confirm(t('Clear all blocks?'))) return false;
  try {
    await replaceEditor(Blockly, workspace, {}, () => true, element('scriptName').value, () => true);
    pendingImports.delete(workspace);
    element('luaOutput').textContent = t('-- Workspace cleared.');
    status(t('Workspace cleared.'));
    return true;
  } catch (error) { errorStatus(error); return false; }
}

/** Stage examples just like imported projects; never silently choose another. */
export async function loadExample(name, Blockly, workspace, generateLua) {
  try {
    if (!Object.hasOwn(examples, name)) throw new Error('UNKNOWN_EXAMPLE: ' + name);
    if (!await replaceEditor(Blockly, workspace, localizeWorkspaceState(examples[name]), confirmReplacement, element('scriptName').value, () => true)) return false;
    pendingImports.delete(workspace);
    return generateAndShow(generateLua);
  } catch (error) {
    errorStatus(error);
    return false;
  }
}

/** Explicit recovery preserves the replaced editor draft as the previous checkpoint. */
export async function restoreWorkspace(workspace, previous, generateLua) {
  try {
    if (!await recoveryControllers.get(workspace).restore(previous, confirmReplacement)) return false;
    pendingImports.delete(workspace);
    generateAndShow(generateLua);
    return true;
  } catch (error) { generateAndShow(generateLua); errorStatus(error); return false; }
}

/** Export raw saved data even when its version or workspace cannot be restored. */
export async function exportSavedRecovery(workspace) {
  try {
    const record = await recoveryControllers.get(workspace).exportSaved();
    if (record === undefined) throw new Error('RECOVERY_EMPTY: No saved recovery exists.');
    download(JSON.stringify(record, null, 2), 'npc-editor-recovery.json', 'application/json');
    return true;
  } catch (error) { errorStatus(error); return false; }
}
