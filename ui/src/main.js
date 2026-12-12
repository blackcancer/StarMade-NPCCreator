import { sagas } from "./projectSagas.js";
import { sampleNames } from './projectExamples.js';
import { authoringMessage } from './authoringMessages.js';
import { installManual } from './authoringManual.js';
import { installBlockGlyphs, paintToolbox } from './authoringGlyphs.js';
import { installBridge } from './projectBridgeUi.js';
import { installShop } from './projectShop.js';
import { installHome } from './projectHome.js';
// main.js — Entry point for StarMade NPC Creator (Blockly edition)
// The build embeds the locked public Blockly dependency as window.Blockly.

import { registerAllBlocks }                          from './blocks/index.js';
import { syncVariableDisplays,
         updateVariableReferenceWarnings }             from './varSync.js';
import { showTab, generateAndShow, generateAndShowAsync, showPreviewPending, retireLuaOutput, copyLua, downloadLua,
         showImportConversion, exportOriginalSource } from './ui.js';
import { createProjectUI }                            from './projectUi.js';
import { installBlockTools, extendToolbox } from './authoringBlockTools.js';
import { installGroups } from './authoringGroups.js';
import { installHealth } from './authoringHealth.js';
import { installGrid } from './authoringGrid.js';
import { installWizards } from './authoringWizards.js';
import { installStory } from './authoringStory.js';
import { installNavigator } from './authoringNavigator.js';
import { installLayout } from './authoringLayout.js';
import { createAuthoringUI }                          from './authoringUi.js';
import { createSimulationUI }                         from './simulationUi.js';
import { createProjectCatalogUI }                     from './projectCatalogUi.js';
import { createProjectTextsUI }                       from './projectTextsUi.js';
import { projectMessage }                             from './projectMessages.js';
import { createProjectPreview }                       from './projectPreview.js';
import { createEditorScheduling, createProjectViewScheduling } from './editorScheduling.js';
import { createProjectTaskScheduling } from './projectTasks.js';
import { installWorkspaceNeighbours } from './workspaceNeighbours.js';
import { initHelpPanel }                              from './help.js';
import { createToolboxElement }                       from './toolbox.js';
import { applyStaticI18n, installBlocklyI18n,
         wireLocaleSelector }                        from './i18n.js';

// ── Globals ───────────────────────────────────────────────────────────────────

const Blockly = window.Blockly;

// ── Register all custom blocks ────────────────────────────────────────────────

installBlocklyI18n(Blockly);
applyStaticI18n();
const large = document.createElement('optgroup');
large.label = authoringMessage('sagaGroup');
const samples = document.createElement('optgroup');
samples.label = authoringMessage('sampleGroup');
for (const [key,label] of Object.entries(sampleNames)) (sagas.includes(key) ? large : samples).append(new window.Option(authoringMessage(label), key));
const exampleList = document.getElementById('exampleSelect');
for (const option of exampleList.options) option.textContent = option.textContent.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '');
exampleList.firstElementChild.label = authoringMessage('tutorialGroup');
exampleList.append(samples,large);
wireLocaleSelector();
registerAllBlocks(Blockly);
installBlockGlyphs(Blockly);
initHelpPanel();

// ── Toolbox ───────────────────────────────────────────────────────────────────

const openingScale = 0.9;
// Let Blockly measure the palette at a stable scale, including its drag targets.
class BlockPalette extends Blockly.VerticalFlyout {
  getFlyoutScale() { return openingScale; }
}

const workspace = Blockly.inject('blocklyDiv', {
  plugins: { flyoutsVerticalToolbox: BlockPalette },
  media: './assets/blockly/',
  sounds: false,
  toolbox: extendToolbox(createToolboxElement()),
  grid:    { spacing: 20, length: 3, colour: '#1a2540', snap: true },
  zoom:    { controls: true, wheel: true, startScale: openingScale, maxScale: 3, minScale: 0.3, scaleSpeed: 1.2 },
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
paintToolbox(document);

// ── Core generate function ────────────────────────────────────────────────────

const retireNeighbourIndex = installWorkspaceNeighbours(Blockly, workspace);

/** Compile the authoritative business project and publish counts after success. */
function generateLua() {
  editorWork.capture();
  showImportConversion(workspace);
  return projectUI.compile();
}

// ── Expose to HTML onclick attributes ────────────────────────────────────────

document.querySelectorAll('[data-project-message]').forEach(element => { element.textContent = projectMessage(element.dataset.projectMessage); });
const projectUI = createProjectUI({ Blockly, workspace, regenerate: () => editorWork.request(),
  onView: () => { simulation.invalidate(); return views.refresh(); }, settlePublication: () => editorWork.flush(),
  publicationPending: () => editorWork.status().pending || views.pending() });
// Project construction registers handlers only; no view callback runs before this binding exists.
const story = installStory(window, projectUI, id => authoring.selectEntity(id));
const navigatorUI = installNavigator(window, workspace, (id, logic) => authoring.selectEntity(id, logic));
const authoring = createAuthoringUI({ Blockly, workspace, projectUI, document, simulationAvailable: true, onSelection(...args) { navigatorUI.update(...args); story.update(...args); },
  resize: () => window.dispatchEvent(new window.Event('resize')) });
const groups = installGroups(window, Blockly, workspace, projectUI.controller, authoring);
const blockTools = installBlockTools(window, Blockly, workspace, projectUI.controller, authoring);
const disposeManual = installManual(document, authoring, workspace, blockTools.reference);
const layout = installLayout(window, workspace, projectUI.controller);
const catalog = createProjectCatalogUI({ projectUI, document });
const simulation = createSimulationUI({ projectUI, authoring, document, catalog });
installWizards(window, projectUI, catalog);
installHealth(window, projectUI, workspace, authoring);
installGrid(window, projectUI);
installHome(window, projectUI);
installShop(window, projectUI, catalog);
installBridge(window, projectUI, authoring, simulation, Blockly, workspace);
const texts = createProjectTextsUI({ projectUI, document });
const viewTasks = createProjectTaskScheduling(window);
const views = createProjectViewScheduling({ schedule: viewTasks.schedule,
  cancel: viewTasks.cancel,
  stages: [pacing => projectUI.prepareBusinessView(pacing), pacing => authoring.refresh(pacing),
    () => simulation.refresh(), () => catalog.refresh(), pacing => texts.refreshAsync(pacing)] });
const preview = createProjectPreview({ browser: window });
const preparePreview = () => { showImportConversion(workspace); showPreviewPending(); return projectUI.previewSnapshot(); };
const editorWork = createEditorScheduling({
  schedule: callback => requestAnimationFrame(callback),
  schedulePublication: callback => requestAnimationFrame(callback),
  cancelPublication: handle => cancelAnimationFrame(handle),
  capture: async () => {
    syncVariableDisplays(workspace); updateVariableReferenceWarnings(workspace);
    try {
      const result = await projectUI.changed(true);
      if (result !== null) await views.flush();
      return result;
    } catch (error) {
      // A refused service edit leaves the business document intact. Preserve
      // the authoritative preview guard, not an old Lua marked current.
      projectUI.previewSnapshot(); throw error;
    }
  },
  captureNow: () => { syncVariableDisplays(workspace); updateVariableReferenceWarnings(workspace); projectUI.changed(); },
  prepare: preparePreview,
  // The final text report and the full preview snapshot/Worker admission are
  // distinct owned tasks, not one long promise continuation. Read all business
  // authority afresh after the frame; stale/cached/closed owners decline it.
  prepareAsync: async pacing => {
    await pacing.yieldTask();
    return pacing.current() ? preparePreview() : null;
  },
  compile: (snapshot, revision) => snapshot.legacy ? { lua: projectUI.compile() } : preview.compile(snapshot, revision),
  render: (result, pacing) => generateAndShowAsync(() => {
    if (result.error) throw new Error(result.error);
    if (result.lua === null) throw new Error([...projectUI.controller.diagnostics(), ...result.diagnostics]
      .map(issue => issue.code + (issue.property ? ': ' + issue.property : '')).join('\n'));
    return result.lua;
  }, result.counts, pacing),
  failure: error => generateAndShow(() => { throw error; }),
  invalidate: () => { projectUI.invalidate(); simulation.invalidate(); views.invalidate(); showPreviewPending(); }, cancel: () => { preview.cancel(); projectUI.cancelCapture(); },
});
document.querySelector('#recoveryControls summary').textContent = projectMessage('legacyRecovery');
document.getElementById('recoveryStatus').textContent = projectMessage('legacyRecovery');

window.showTab        = showTab;
window.copyLua        = ()  => copyLua(generateLua);
window.downloadLua    = ()  => downloadLua(generateLua);
window.exportWorkspace = () => { editorWork.capture(); return projectUI.export(); };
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
window._npcPreview = { ...editorWork, mode: preview.mode };

// ── Auto-generate on change ───────────────────────────────────────────────────

workspace.addChangeListener((event = {}) => {
  navigatorUI.event(event);
  authoring.handleBlocklyEvent(event);
  blockTools.event(event);
  if (event.type === Blockly.Events.BLOCK_DELETE || event.type === Blockly.Events.FINISHED_LOADING) groups.render();
  editorWork.changed(event);
});

document.getElementById('scriptName').addEventListener('input', () => editorWork.changed());
window.addEventListener('beforeunload', event => {
  if (projectUI.hasUnsavedWork()) { event.preventDefault(); event.returnValue = ''; }
});
window.addEventListener('pagehide', event => {
  preview.cancel(); projectUI.cancelCapture(); views.invalidate();
  if (event.persisted) editorWork.suspend();
  else { disposeManual(); blockTools.dispose(); navigatorUI.dispose(); layout.dispose(); editorWork.dispose(); preview.dispose(); projectUI.dispose(); authoring.dispose(); views.dispose(); viewTasks.dispose(); retireNeighbourIndex(); retireLuaOutput(); }
});
window.addEventListener('pageshow', event => { if (event.persisted) editorWork.changed(); });

// ── Load example on startup ───────────────────────────────────────────────────

window.addEventListener('load', () => {
  requestAnimationFrame(() => requestAnimationFrame(async () => {
    await projectUI.startup();
    editorWork.request(); await editorWork.flush();
  }));
});
