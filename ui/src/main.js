// main.js — Entry point for StarMade NPC Creator (Blockly edition)
// Blockly is loaded from CDN as window.Blockly

import { registerAllBlocks }                          from './blocks/index.js';
import { syncVariableDisplays,
         updateVariableReferenceWarnings }             from './varSync.js';
import { showTab, generateAndShow, copyLua, downloadLua,
         showImportConversion, exportOriginalSource } from './ui.js';
import { createProjectUI }                            from './projectUi.js';
import { createAuthoringUI }                          from './authoringUi.js';
import { createSimulationUI }                         from './simulationUi.js';
import { createProjectCatalogUI }                     from './projectCatalogUi.js';
import { createProjectTextsUI }                       from './projectTextsUi.js';
import { projectMessage }                             from './projectMessages.js';
import { initHelpPanel }                              from './help.js';
import { createToolboxElement }                       from './toolbox.js';
import { applyStaticI18n, installBlocklyI18n,
         wireLocaleSelector }                        from './i18n.js';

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

/** Compile the authoritative business project and publish counts after success. */
function generateLua() {
  showImportConversion(workspace);
  return projectUI.compile();
}

// ── Expose to HTML onclick attributes ────────────────────────────────────────

document.querySelectorAll('[data-project-message]').forEach(element => { element.textContent = projectMessage(element.dataset.projectMessage); });
const projectUI = createProjectUI({ Blockly, workspace, regenerate: () => generateAndShow(generateLua), onView: () => { authoring.refresh(); simulation.refresh(); catalog.refresh(); texts.refresh(); } });
// Project construction registers handlers only; no view callback runs before this binding exists.
const authoring = createAuthoringUI({ Blockly, workspace, projectUI, document, simulationAvailable: true,
  resize: () => window.dispatchEvent(new window.Event('resize')) });
const simulation = createSimulationUI({ projectUI, authoring, document });
const catalog = createProjectCatalogUI({ projectUI, document });
const texts = createProjectTextsUI({ projectUI, document });
document.querySelector('#recoveryControls summary').textContent = projectMessage('legacyRecovery');
document.getElementById('recoveryStatus').textContent = projectMessage('legacyRecovery');

window.showTab        = showTab;
window.copyLua        = ()  => copyLua(generateLua);
window.downloadLua    = ()  => downloadLua(generateLua);
window.exportWorkspace = () => projectUI.export();
window.importWorkspace = () => projectUI.import();
window.clearWorkspace = ()  => projectUI.clear();
window.onFileLoad     = e => projectUI.onFileLoad(e);
window.loadExample    = n => projectUI.loadNamedExample(n);
window.restoreWorkspace = previous => projectUI.restoreLegacy(previous);
window.exportSavedRecovery = () => projectUI.exportLegacyRecovery();
window.exportOriginalSource = () => exportOriginalSource(workspace);
window._npcProject = projectUI.controller;
window._npcAuthoring = authoring;
window._npcSimulation = simulation;
window._npcTexts = texts;

// ── Auto-generate on change ───────────────────────────────────────────────────

workspace.addChangeListener(event => {
  authoring.handleBlocklyEvent(event);
  syncVariableDisplays(workspace);
  updateVariableReferenceWarnings(workspace);
  if (!event?.isUiEvent) projectUI.changed();
  generateAndShow(generateLua);
});

document.getElementById('scriptName').addEventListener('input', () => { projectUI.changed(); generateAndShow(generateLua); });
window.addEventListener('beforeunload', event => {
  if (projectUI.hasUnsavedWork()) { event.preventDefault(); event.returnValue = ''; }
});

// ── Load example on startup ───────────────────────────────────────────────────

window.addEventListener('load', () => {
  requestAnimationFrame(() => requestAnimationFrame(async () => {
    await projectUI.startup();
    generateAndShow(generateLua);
  }));
});
