/** Authoring chrome is independent of script dialogue text/locale. */
import { getLocale } from './i18n.js';
import { authoringTranslations } from './authoringTranslations.js';
import { campaignEnglish } from './authoringCampaignMessages.js';
import { creationEnglish } from './authoringCreationMessages.js';
import { serviceEnglish } from './authoringServiceMessages.js';
import { tradeEnglish } from './authoringTradeMessages.js';

export const authoringEnglish = Object.freeze({
    layout: "Workspace layout",
    focusMode: "Focus mode",
    layoutSave: "Save layout",
    layoutRemove: "Delete layout",
    layoutLoad: "Load layout",
    layoutName: "Layout name",
    layoutReset: "Restore defaults",
    layoutStorage: "Local preferences unavailable",
    layoutTheme: "Theme",
    layoutDark: "Dark",
    layoutLight: "Light",
    layoutContrast: "High contrast",
    layoutCustom: "Custom accent",
    density: "Density",
    compactMode: "Compact",
    normalMode: "Normal",
    comfortMode: "Comfortable",
    uiFont: "Interface font size",
    blockFont: "Blockly font size",
    luaFont: "Lua font size",
    detachLua: "Open synchronized Lua window",
    popupBlocked: "Allow popup windows for this editor",
    layoutStatus: "Workspace status",
    layoutBlocks: "Blocks",
    layoutHeap: "JS heap",
    layoutSide: "Swap side panels",
    layoutClose: "Close",
    layoutWidth: "Explorer width",
    layoutOrder: "Drag to reorder or use arrows",
  ...campaignEnglish,
  ...creationEnglish,
  ...serviceEnglish,
  ...tradeEnglish,
  explorer: 'Project explorer', search: 'Search names, IDs and references', all: 'All types',
  dialogue: 'Dialogue', logic: 'Logic', test: 'Test',
  simulationUnavailable: 'Simulation is not available yet. No Lua or game code is executed here.',
  npc: 'NPC definition', node: 'Dialogue node', choice: 'Player choice', variable: 'Scoped variable',
  text: 'Dialogue text', quest: 'Quest definition', namespace: 'HSQLDB namespace', module: 'Reusable module',
  moduleInstance: 'Module instance', catalog: 'Versioned catalog', scenario: 'Scenario fixture',
  resource: 'Resource', draft: 'Inactive authoring draft', stage: 'Quest stage',
  original: 'Retained original', opaque: 'Opaque source receipt',
  inspector: 'Property inspector', inspectorWidth: 'Inspector width', properties: 'Block fields',
  references: 'Declared cross-references', incoming: 'Referenced by', outgoing: 'References',
  unresolved: 'Unresolved reference', noSelection: 'Select an entity or a Blockly block to inspect it.',
  noMapping: 'No verified Blockly mapping is available. Business data remains preserved.',
  readOnly: 'Read-only projection. Export the project or original before repairing it.',
  scopeWarning: 'Progression addresses are read-only here. Use the explicit duplication/remapping workflow.',
  workspaceBlock: 'Workspace block — not an independently typed business entity',
  disabled: 'Disabled', root: 'Dialogue entry', showLogic: 'Show in Logic',
  codeHelp: 'Generated code and help', diagnostics: 'Blocking diagnostics', noDiagnostics: 'No blocking diagnostics for this dialogue.',
  missingText: 'Missing dialogue translation', contextHelp: 'Contextual block help',
  addBlock: 'Add block', blockType: 'Block type', attachment: 'Attach to socket', detached: 'Keep as detached draft',
  enabled: 'Block enabled', fieldRefused: 'The block validator refused that value.',
  failure: 'Authoring action refused; existing work retained',
  skipEditor: 'Skip to authoring workspace', shortcuts: 'Keyboard: Ctrl+K search; Alt+1 Dialogue; Alt+2 Logic.',
  noResults: 'No matching entities', noProject: 'Open a project to navigate its business data.',
  player: 'Player', faction: 'Faction', world: 'World', actorContext: 'Entity context',
});

export function authoringMessage(key) {
  if (!Object.hasOwn(authoringEnglish, key)) throw new Error('AUTHORING_UNKNOWN_MESSAGE');
  return authoringTranslations[getLocale()]?.[key] ?? authoringEnglish[key];
}
