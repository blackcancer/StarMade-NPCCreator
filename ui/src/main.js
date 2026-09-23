// main.js — Entry point for StarMade NPC Creator (Blockly edition)
// Blockly is loaded from CDN as window.Blockly

import { registerAllBlocks }                          from './blocks/index.js';
import { _state }                                    from './generator/state.js';
import { generateWorkspaceLua }                       from './compileWorkspace.js';
import { syncVariableDisplays,
         updateVariableReferenceWarnings }             from './varSync.js';
import { showTab, generateAndShow, copyLua, downloadLua,
         exportWorkspace, triggerImportInput, onFileLoad,
         clearWorkspace, loadExample, configureRecovery,
         restoreWorkspace, exportSavedRecovery,
         showImportConversion, exportOriginalSource } from './ui.js';
import { createEditorRecovery }                       from './editorRecovery.js';
import { createRecoveryStore }                        from './recoveryStore.js';
import { initHelpPanel }                              from './help.js';
import { createToolboxElement }                       from './toolbox.js';
import { applyStaticI18n, installBlocklyI18n,
         wireLocaleSelector, t, localizeDiagnostic }  from './i18n.js';

// ── Globals ───────────────────────────────────────────────────────────────────

const Blockly = window.Blockly;

// ── Register all custom blocks ────────────────────────────────────────────────

installBlocklyI18n(Blockly);
applyStaticI18n();
wireLocaleSelector();
registerAllBlocks(Blockly);
initHelpPanel();

// ── Toolbox ───────────────────────────────────────────────────────────────────

const workspace = Blockly.inject('blocklyDiv', {
  toolbox: createToolboxElement(),
  grid:    { spacing: 20, length: 3, colour: '#1a2540', snap: true },
  zoom:    { controls: true, wheel: true, startScale: 0.9, maxScale: 3, minScale: 0.3, scaleSpeed: 1.2 },
  theme: Blockly.Theme.defineTheme('starmade', {
    'base': Blockly.Themes.Classic,
    'componentStyles': {
      'workspaceBackgroundColour': '#0d1117',
      'toolboxBackgroundColour':   '#161b22',
      'toolboxForegroundColour':   '#c9d1d9',
      'flyoutBackgroundColour':    '#21262d',
      'flyoutForegroundColour':    '#c9d1d9',
      'flyoutOpacity':             0.95,
      'scrollbarColour':           '#0f3460',
    }
  }),
  trashcan:    true,
  scrollbars:  true,
});

// ── Core generate function ────────────────────────────────────────────────────

/** Compile the current workspace and publish counts only after success. */
function generateLua(scriptName) {
  showImportConversion(workspace);
  const lua = generateWorkspaceLua(workspace, scriptName);
  window._npcState = _state;
  return lua;
}

// ── Expose to HTML onclick attributes ────────────────────────────────────────

const recovery = createEditorRecovery({ Blockly, workspace,
  store: createRecoveryStore(window.indexedDB),
  getName: () => document.getElementById('scriptName').value,
  setName: name => { document.getElementById('scriptName').value = name; },
  report: message => { document.getElementById('recoveryStatus').textContent = localizeDiagnostic(message); },
});
configureRecovery(workspace, recovery);
const saveDraft = () => recovery.save().catch(() => {}); // Persistent status already reports failures.

window.showTab        = showTab;
window.copyLua        = ()  => copyLua(generateLua);
window.downloadLua    = ()  => downloadLua(generateLua);
window.exportWorkspace = () => exportWorkspace(Blockly, workspace);
window.importWorkspace = () => triggerImportInput();
window.clearWorkspace = ()  => clearWorkspace(Blockly, workspace);
window.onFileLoad     = (e) => onFileLoad(e, Blockly, workspace, generateLua);
window.loadExample    = (n) => loadExample(n, Blockly, workspace, generateLua);
window.restoreWorkspace = previous => restoreWorkspace(workspace, previous, generateLua);
window.exportSavedRecovery = () => exportSavedRecovery(workspace);
window.exportOriginalSource = () => exportOriginalSource(workspace);

// ── Auto-generate on change ───────────────────────────────────────────────────

workspace.addChangeListener(event => {
  syncVariableDisplays(workspace);
  updateVariableReferenceWarnings(workspace);
  generateAndShow(generateLua);
  if (!event?.isUiEvent) void saveDraft();
});

document.getElementById('scriptName').addEventListener('input', () => { generateAndShow(generateLua); void saveDraft(); });
window.addEventListener('beforeunload', event => {
  if (recovery.hasUnsavedWork()) { event.preventDefault(); event.returnValue = ''; }
});

// ── Load example on startup ───────────────────────────────────────────────────

window.addEventListener('load', () => {
  requestAnimationFrame(() => requestAnimationFrame(async () => {
    const restored = await recovery.start();
    // Do not overwrite work created while the initial layout was pending.
    if (!restored && workspace.getAllBlocks(false).length === 0) await loadExample('welcome_kiosk', Blockly, workspace, generateLua);
    else generateAndShow(generateLua);
  }));
});
