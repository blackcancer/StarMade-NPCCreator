/** End-to-end DOM/controller authoring contracts using the real project authority and Blockly. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { createProjectUI } from '../ui/src/projectUi.js';
import { createAuthoringUI } from '../ui/src/authoringUi.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { projectFromDialogue, serializeNpcProject } from '../src/project/NpcProject.js';
import { projectFromOpaqueSource } from '../src/project/ProjectLuaImport.js';

registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
const navigationKey = 'starmade-npc-authoring.view-v1';
const targets = { engine: '0.304.7', lua: '5.2' as const, runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1' as const, sqlSchema: 1 };

describe('Single-authority accessible authoring UI', () => {
  const windows: JSDOM[] = [], workspaces: Blockly.Workspace[] = [];
  const cleanups: (() => void)[] = [];
  beforeEach(() => Blockly.Events.disable());
  afterEach(() => {
    for (const workspace of workspaces.splice(0)) workspace.dispose();
    for (const window of windows.splice(0)) window.window.close();
    for (const cleanup of cleanups.splice(0)) cleanup();
    Blockly.Events.enable();
  });
  function setup(svg = false, simulationAvailable = false) {
    const dom = new JSDOM(shell, { url: 'https://authoring.test/', pretendToBeVisual: true }); windows.push(dom);
    const browser = dom.window, document = browser.document, downloads: Blob[] = [];
    Object.defineProperty(browser, 'indexedDB', { value: new IDBFactory() });
    Object.defineProperty(browser, 'Blob', { value: Blob });
    browser.HTMLAnchorElement.prototype.click = () => {};
    browser.URL.createObjectURL = blob => { downloads.push(blob); return 'blob:authoring-test'; };
    browser.URL.revokeObjectURL = () => {};
    let accept = true, resizes = 0, authoring;
    browser.confirm = () => accept;
    if (svg) {
      const keys = ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node'];
      const previous = new Map(keys.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
      for (const key of keys) Object.defineProperty(globalThis, key, { configurable: true, value: browser[key] });
      browser.HTMLCanvasElement.prototype.getContext = function () { return { measureText: text => ({ width: text.length * 8 }) }; };
      assert.equal(document.createElement('canvas').getContext('2d').measureText('Font fixture').width, 96);
      cleanups.push(() => { for (const key of keys) Reflect.deleteProperty(globalThis, key); Object.defineProperties(globalThis, Object.fromEntries([...previous].filter(entry => entry[1]))); });
    }
    const workspace = svg ? Blockly.inject(document.getElementById('blocklyDiv'), { toolbox: null, scrollbars: true }) : new Blockly.Workspace(); workspaces.push(workspace);
    const ui = createProjectUI({ Blockly, workspace, browser, regenerate: () => {}, onView: () => authoring.refresh() });
    authoring = createAuthoringUI({ Blockly, workspace, projectUI: ui, document, simulationAvailable, resize: () => { resizes++; } });
    const element = (id: string) => document.getElementById(id);
    const event = (id: string, type = 'change') => element(id).dispatchEvent(new browser.Event(type, { bubbles: true }));
    const load = async (raw: string, name = 'test.json') => ui.onFileLoad({ target: { value: 'selected', files: [
      { name, size: Buffer.byteLength(raw), arrayBuffer: async () => new TextEncoder().encode(raw) },
    ] } });
    const importWorkspace = () => load(JSON.stringify({ blocks: { languageVersion: 0, blocks: [
      { type: 'npc_greeting', fields: { TEXT: 'Merchant', PROJECT_ID: 'merchant', MODULE_ID: 'main' } },
    ] } }));
    return { ui, authoring, workspace, browser, document, element, event, load, importWorkspace, downloads,
      accept: (value: boolean) => { accept = value; }, resizes: () => resizes };
  }
  async function settle(condition: () => boolean) {
    for (let i = 0; i < 100; i++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 5)); }
    assert.fail('Authoring action failed to reach its asserted state');
  }
  function dialogueProject() {
    let id = 0;
    return projectFromDialogue({ version: 1, name: 'Merchant', root: 'hello', nodes: [
      { id: 'hello', kind: 'text', text: 'Hello', duration: 0, choices: [{ label: 'Buy', target: 'sale' }] },
      { id: 'sale', kind: 'text', text: 'Sold', duration: 0, choices: [] },
    ] }, targets, () => 'ui-author-' + ++id);
  }

  it('enables the admitted Test host, wraps all three keyboard tabs and restores only its matching navigation', async () => {
    const test = setup(false, true); await test.importWorkspace();
    assert.equal(test.element('workspaceTabtest').disabled, false); assert.equal(test.authoring.showView('test'), true);
    const key = value => test.element('workspaceTabs').dispatchEvent(new test.browser.KeyboardEvent('keydown', { key: value, bubbles: true }));
    test.element('workspaceTabdialogue').focus(); key('End'); assert.equal(test.document.activeElement.id, 'workspaceTabtest');
    key('ArrowRight'); assert.equal(test.document.activeElement.id, 'workspaceTabdialogue');
    key('ArrowLeft'); assert.equal(test.document.activeElement.id, 'workspaceTabtest');
    test.event('workspaceTabtest', 'click');
    const projectId = test.ui.controller.project().project.id, dialogueId = test.ui.controller.dialogueId();
    test.browser.localStorage.setItem(navigationKey, JSON.stringify({ version: 1, projectId, dialogueId, view: 'test', width: '340', selected: null }));
    const next = createAuthoringUI({ Blockly, workspace: test.workspace, projectUI: test.ui, document: test.document, simulationAvailable: true });
    assert.equal(next.selection().view, 'test');
  });

  it('renders an inert empty view and semantic tabs without presenting an unavailable simulator as a pass', () => {
    const test = setup();
    assert.match(test.element('explorerResults').textContent, /Open a project/);
    assert.match(test.element('authoringPermission').textContent, /Read-only/);
    assert.equal(test.element('workspaceTabtest').disabled, true);
    assert.equal(test.authoring.showView('test'), false); assert.match(test.element('authoringStatus').textContent, /not available/);
    assert.equal(test.authoring.showView('dialogue'), true);
    assert.equal(test.element('workspacedialogue').hidden, false); assert.equal(test.element('workspacelogic').hidden, true);
    assert.equal(test.element('workspaceTabdialogue').tabIndex, 0); assert.equal(test.element('workspaceTablogic').tabIndex, -1);
    test.element('workspaceTablogic').click(); assert.equal(test.resizes(), 1);
    test.element('workspaceTabdialogue').click(); assert.equal(test.authoring.selection().view, 'dialogue');
    test.authoring.handleBlocklyEvent(null); test.authoring.handleBlocklyEvent({ type: 'change' });
    assert.equal(test.authoring.selection().entityId, null);
  });

  it('routes business identities and real block selection through one authority without changing the project', async () => {
    const test = setup(); await test.load(serializeNpcProject(dialogueProject()));
    const before = test.ui.controller.export(), project = test.ui.controller.project();
    const root = project.semantics.nodes[0], target = project.semantics.nodes[1], block = test.workspace.getBlockById(project.presentation.bindings[root.id]);
    assert.equal(test.authoring.selection().entityId, root.id); assert.equal(test.authoring.selection().blockId, block.id);
    assert.equal(await test.authoring.selectEntity(target.id, true), true);
    assert.equal(test.authoring.selection().entityId, target.id); assert.equal(test.authoring.selection().view, 'logic');
    test.authoring.handleBlocklyEvent({ type: Blockly.Events.SELECTED, newElementId: block.id });
    assert.equal(test.authoring.selection().entityId, root.id);
    test.element('explorerResults').querySelector('[data-entity-id="' + target.id + '"]').click();
    await settle(() => test.authoring.selection().entityId === target.id);
    test.element('authoringShowLogic').click(); await settle(() => test.authoring.selection().view === 'logic');
    assert.equal(await test.authoring.selectEntity('missing'), false); assert.match(test.element('authoringStatus').textContent, /AUTHORING_ENTITY_UNAVAILABLE/);
    assert.equal(test.ui.controller.export(), before);
    test.authoring.handleBlocklyEvent({ type: Blockly.Events.SELECTED }); assert.equal(test.authoring.selection().blockId, null);
  });

  it('searches typed names/IDs/references and preserves focus, scroll and selected view during refresh', async () => {
    const test = setup(); await test.importWorkspace(); const project = test.ui.controller.project(), root = project.semantics.nodes[0];
    const rows = test.element('explorerResults'), button = rows.querySelector('[data-entity-id="' + root.id + '"]');
    button.focus(); rows.scrollTop = 90; rows.scrollLeft = 8;
    await test.authoring.selectEntity(project.semantics.npcs[0].id);
    assert.equal(test.document.activeElement.dataset.entityId, root.id); assert.equal(rows.scrollTop, 90); assert.equal(rows.scrollLeft, 8);
    assert.equal(test.element('authoringAdd').disabled, true); assert.match(test.element('authoringPermission').textContent, /No verified/);
    test.element('authoringAdd').dispatchEvent(new test.browser.Event('click')); await settle(() => test.element('authoringStatus').textContent.includes('AUTHORING_PORT_UNAVAILABLE'));
    test.element('authoringSearch').value = 'merchant'; test.event('authoringSearch', 'input');
    test.element('authoringKind').value = 'node'; test.event('authoringKind'); assert.equal(rows.querySelectorAll('button').length, 1);
    test.element('authoringSearch').value = 'missing'; test.event('authoringSearch', 'input'); assert.match(rows.textContent, /No matching/);
    test.authoring.showView('dialogue'); test.authoring.refresh(); test.authoring.refresh();
    assert.equal(test.authoring.selection().view, 'dialogue'); assert.equal(test.element('workspacelogic').hidden, true);
  });

  it('edits real validators, retains uncommitted focused text, rejects stale controls and locks HSQLDB addresses', async () => {
    const test = setup(); await test.importWorkspace(); const block = test.workspace.getBlocksByType('npc_greeting', false)[0];
    const field = test.element('authoringFields').querySelector('[data-field-name="TEXT"]');
    field.focus(); field.value = 'Uncommitted'; test.authoring.refresh();
    assert.equal(test.document.activeElement, field); assert.equal(field.value, 'Uncommitted');
    field.dispatchEvent(new test.browser.Event('change')); await settle(() => block.getFieldValue('TEXT') === 'Uncommitted');
    assert.equal(test.ui.controller.project().semantics.texts[0].values.en, 'Merchant', 'Field control is not a second capture path');
    test.ui.changed(); await test.ui.controller.save(); assert.equal(test.ui.controller.project().semantics.texts[0].values.en, 'Uncommitted');
    assert.equal(test.element('authoringFields').querySelector('[data-field-name="PROJECT_ID"]').disabled, true);
    const ms = test.element('authoringFields').querySelector('[data-field-name="MS"]');
    assert.equal(ms.min, '0'); assert.equal(ms.max, String(Number.MAX_SAFE_INTEGER)); assert.equal(ms.step, '1');
    block.getField('TEXT').setValidator(value => value === 'bad' ? null : value);
    field.value = 'bad'; field.dispatchEvent(new test.browser.Event('change'));
    await settle(() => test.element('authoringStatus').textContent.includes('validator refused')); assert.equal(field.value, 'Uncommitted');
    field.value = 'Accepted value'; field.dispatchEvent(new test.browser.Event('change')); assert.equal(block.getFieldValue('TEXT'), 'Accepted value');
    const draft = test.workspace.newBlock('npc_say');
    test.authoring.handleBlocklyEvent({ type: Blockly.Events.SELECTED, newElementId: draft.id });
    field.value = 'Detached stale edit'; field.dispatchEvent(new test.browser.Event('change'));
    await settle(() => test.element('authoringStatus').textContent.includes('AUTHORING_STALE_FIELD'));
    assert.equal(block.getFieldValue('TEXT'), 'Accepted value');
    test.authoring.refresh(); assert.equal(test.authoring.selection().blockId, draft.id);
    test.element('authoringShowLogic').click(); assert.equal(test.authoring.selection().view, 'logic');
  });

  it('creates real blocks, empty attachments and enabled edits without replacing an occupied socket', async () => {
    const test = setup(); await test.importWorkspace(); const root = test.workspace.getBlocksByType('npc_greeting', false)[0];
    test.element('authoringBlockType').value = 'npc_choice'; test.element('authoringPort').value = 'CHOICES'; test.element('authoringAdd').click();
    await settle(() => root.getInputTargetBlock('CHOICES') !== null);
    const choice = root.getInputTargetBlock('CHOICES'); assert.equal(test.authoring.selection().blockId, choice.id);
    assert.equal(test.element('authoringEnabled').checked, true); test.element('authoringEnabled').checked = false; test.event('authoringEnabled');
    await settle(() => !choice.isEnabled()); assert.equal(test.ui.controller.project().semantics.choices.length, 0);
    test.element('authoringBlockType').value = 'npc_say'; test.element('authoringPort').value = ''; test.element('authoringAdd').click();
    await settle(() => test.workspace.getBlocksByType('npc_say', false).length === 1);
    test.authoring.handleBlocklyEvent({ type: Blockly.Events.SELECTED, newElementId: root.id });
    assert.equal(test.element('authoringPort').querySelector('[value="CHOICES"]').disabled, true);
    test.authoring.handleBlocklyEvent({ type: Blockly.Events.SELECTED, newElementId: 'missing' });
    test.element('authoringEnabled').dispatchEvent(new test.browser.Event('change')); await settle(() => test.element('authoringStatus').textContent.includes('AUTHORING_READ_ONLY'));
  });

  it('offers keyboard tab navigation, search, view shortcuts and a bounded inspector width', async () => {
    const test = setup(); await test.importWorkspace();
    const key = (target, name, options = {}) => target.dispatchEvent(new test.browser.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...options }));
    key(test.element('workspaceTabs'), 'Home'); assert.equal(test.authoring.selection().view, 'logic');
    test.element('workspaceTablogic').focus(); key(test.element('workspaceTabs'), 'ignored'); assert.equal(test.authoring.selection().view, 'logic');
    for (const [name, expected] of [['Home', 'dialogue'], ['End', 'logic'], ['ArrowLeft', 'dialogue'], ['ArrowRight', 'logic']]) {
      key(test.element('workspaceTabs'), name); assert.equal(test.authoring.selection().view, expected);
      assert.equal(test.document.activeElement.id, 'workspaceTab' + expected);
    }
    test.element('projectExplorer').open = false; key(test.document, 'K', { ctrlKey: true });
    assert.equal(test.element('projectExplorer').open, true); assert.equal(test.document.activeElement.id, 'authoringSearch');
    key(test.document, 'k', { metaKey: true }); assert.equal(test.document.activeElement.id, 'authoringSearch');
    key(test.document, '1', { altKey: true }); assert.equal(test.authoring.selection().view, 'dialogue');
    key(test.document, '2', { altKey: true }); assert.equal(test.authoring.selection().view, 'logic');
    key(test.document, 'q'); key(test.document, '3', { altKey: true });
    test.element('inspectorWidth').value = '500'; test.event('inspectorWidth', 'input');
    assert.equal(test.document.documentElement.style.getPropertyValue('--inspector-width'), '500px');
    assert.equal(JSON.parse(test.browser.localStorage.getItem(navigationKey)).width, '500');
  });

  it('invalidates focused controls after same-ID workspace replacement and keeps the unapplied text available', async () => {
    const test = setup(); await test.importWorkspace(); const project = test.ui.controller.project();
    const root = project.semantics.nodes[0], old = test.workspace.getBlockById(project.presentation.bindings[root.id]);
    const field = test.element('authoringFields').querySelector('[data-field-name="TEXT"]');
    field.focus(); field.value = 'Old pending value';
    const state = Blockly.serialization.workspaces.save(test.workspace);
    state.blocks.blocks[0].fields.TEXT = 'New revision'; Blockly.serialization.workspaces.load(state, test.workspace);
    const replacement = test.workspace.getBlockById(old.id); assert.notEqual(replacement, old);
    test.authoring.refresh();
    assert.notEqual(test.element('authoringFields').querySelector('[data-field-name="TEXT"]'), field);
    assert.match(test.element('authoringStatus').textContent, /AUTHORING_STALE_FIELD: Old pending value/);
    field.dispatchEvent(new test.browser.Event('change'));
    await settle(() => test.element('authoringStatus').textContent.includes('AUTHORING_STALE_FIELD'));
    assert.equal(replacement.getFieldValue('TEXT'), 'New revision');
  });

  it('shows blocking projection diagnostics even when the admitted IR itself is valid', async () => {
    const test = setup(); const project = dialogueProject(), root = project.semantics.nodes[0];
    Object.assign(root, { entry: { action: { kind: 'gravity', active: true } }, choiceRefs: [], reactions: [
      { code: 0, nodeRef: project.semantics.nodes[1].id }, { code: 1, nodeRef: project.semantics.nodes[1].id }, { code: -1, nodeRef: project.semantics.nodes[1].id },
    ] });
    Object.assign(project.semantics, { choices: [] });
    await test.load(serializeNpcProject(project));
    assert.equal(test.ui.controller.editable(), false);
    const diagnostic = test.ui.controller.diagnostics()[0]; assert.equal(diagnostic.code, 'UNSUPPORTED_ROOT_HOOK');
    assert.match(test.element('authoringDiagnostics').textContent, /UNSUPPORTED_ROOT_HOOK/);
    assert.equal(test.element('authoringDiagnosticCount').textContent, 'Blocking diagnostics: 1');
    assert.match(test.element('authoringPermission').textContent, /Read-only/);
    test.element('authoringDiagnostics').querySelector('button').click();
    await settle(() => test.authoring.selection().entityId === diagnostic.entityId);
  });

  it('uses the protected multi-dialogue selection route rather than discarding an unapplied JSON draft', async () => {
    const test = setup(), first = dialogueProject(), next = structuredClone(first), firstId = first.semantics.dialogues[0].id;
    const rename = id => id + '-second';
    for (const npc of next.semantics.npcs) Object.assign(npc, { id: rename(npc.id), dialogueRefs: npc.dialogueRefs.map(rename) });
    for (const dialogue of next.semantics.dialogues) Object.assign(dialogue, { id: rename(dialogue.id), npcRef: rename(dialogue.npcRef), rootNodeRef: rename(dialogue.rootNodeRef), name: 'Second dialogue' });
    for (const node of next.semantics.nodes) Object.assign(node, { id: rename(node.id), dialogueRef: rename(node.dialogueRef), textRef: rename(node.textRef), choiceRefs: node.choiceRefs.map(rename) });
    for (const choice of next.semantics.choices) Object.assign(choice, { id: rename(choice.id), ownerNodeRef: rename(choice.ownerNodeRef), nodeRef: rename(choice.nodeRef), textRef: rename(choice.textRef) });
    for (const text of next.semantics.texts) Object.assign(text, { id: rename(text.id) });
    const combined = { ...first, semantics: { ...first.semantics, npcs: [...first.semantics.npcs, ...next.semantics.npcs], dialogues: [...first.semantics.dialogues, ...next.semantics.dialogues],
      nodes: [...first.semantics.nodes, ...next.semantics.nodes], choices: [...first.semantics.choices, ...next.semantics.choices], texts: [...first.semantics.texts, ...next.semantics.texts] } };
    assert.equal(await test.load(serializeNpcProject(combined)), false);
    test.element('pendingDialogue').value = firstId; test.element('pendingOpen').click(); await settle(() => test.ui.controller.dialogueId() === firstId);
    const source = '{"unapplied":'; test.element('projectJson').value = source; test.event('projectJson', 'input');
    test.accept(false); assert.equal(await test.authoring.selectEntity(next.semantics.nodes[0].id), false);
    assert.equal(test.ui.controller.dialogueId(), firstId); assert.equal(test.element('projectJson').value, source);
    test.accept(true); assert.equal(await test.authoring.selectEntity(next.semantics.nodes[0].id), true);
    assert.equal(test.authoring.selection().dialogueId, next.semantics.dialogues[0].id);
    assert.equal(test.authoring.selection().entityId, next.semantics.nodes[0].id);
    assert.equal(await test.downloads.at(-1).text(), source);
    assert.match(test.element('authoringBreadcrumb').textContent, /Second dialogue/);
  });

  it('rejects a superseded asynchronous selection without switching the newer entity back', async () => {
    const test = setup(), first = dialogueProject(); await test.load(serializeNpcProject(first));
    const project = test.ui.controller.project(), node = project.semantics.nodes[0], foreign = { ...project.semantics.nodes[1], dialogueRef: 'foreign-dialogue' };
    // Fault injection at the asynchronous selection port reproduces the race;
    // project admission/rendering and all actual block operations stay native.
    const originalProject = test.ui.controller.project, originalSelect = test.ui.selectDialogue;
    let release;
    test.ui.controller.project = () => ({ ...project, semantics: { ...project.semantics, nodes: [node, foreign] } }); test.authoring.refresh();
    test.ui.selectDialogue = () => new Promise(resolve => { release = resolve; });
    try {
      const waiting = test.authoring.selectEntity(foreign.id);
      assert.equal(await test.authoring.selectEntity(node.id), true); release(true);
      assert.equal(await waiting, false); assert.equal(test.authoring.selection().entityId, node.id);
      assert.match(test.element('authoringStatus').textContent, /AUTHORING_STALE_SELECTION/);
    } finally { test.ui.controller.project = originalProject; test.ui.selectDialogue = originalSelect; }
  });

  it('restores only same-project/dialogue bounded navigation and tolerates denied optional storage', async () => {
    const project = dialogueProject(), dialogueId = project.semantics.dialogues[0].id;
    const hints = [null, '{invalid', 'x'.repeat(4097), JSON.stringify(null), JSON.stringify({ version: 2 }),
      JSON.stringify({ version: 1, projectId: 'other' }), JSON.stringify({ version: 1, projectId: project.project.id, dialogueId: 'other' }),
      ...['240', '600', '239', '601', [340], {}, 'abc', ''].map(width => JSON.stringify({ version: 1, projectId: project.project.id, dialogueId,
        selected: project.semantics.nodes[1].id, view: 'dialogue', width })),
      JSON.stringify({ version: 1, projectId: project.project.id, dialogueId, selected: 'missing', view: 'test', width: '350' })];
    for (const raw of hints) {
      const test = setup(); if (raw !== null) test.browser.localStorage.setItem(navigationKey, raw);
      await test.load(serializeNpcProject(project));
      const hint = raw?.startsWith('{"version":1,"projectId":"' + project.project.id + '","dialogueId":"' + dialogueId + '"') ? JSON.parse(raw) : null;
      assert.equal(test.authoring.selection().entityId, hint?.selected === project.semantics.nodes[1].id ? hint.selected : project.semantics.nodes[0].id);
      assert.equal(test.authoring.selection().view, hint?.view === 'dialogue' ? 'dialogue' : 'logic');
      assert.equal(test.element('inspectorWidth').value, ['240', '600', '350'].includes(hint?.width) ? hint.width : '340');
    }
    const test = setup(); Object.defineProperty(test.browser, 'localStorage', { value: {
      getItem() { throw new Error('Storage denied'); }, setItem() { throw new Error('Storage denied'); },
    } });
    await test.load(serializeNpcProject(project)); assert.equal(test.authoring.showView('dialogue'), true);
    assert.equal(test.authoring.selection().entityId, project.semantics.nodes[0].id);
  });

  it('keeps missing translations, disabled and opaque nodes plus unresolved edges/references explicit', async () => {
    const test = setup(), project = dialogueProject(), root = project.semantics.nodes[0], choice = project.semantics.choices[0];
    Object.assign(root, { enabled: false, textRef: null }); Object.assign(choice, { nodeRef: 'missing-target', textRef: 'missing-text' });
    await test.load(serializeNpcProject(project));
    assert.match(test.element('dialogueOverview').textContent, /Missing dialogue translation/);
    assert.match(test.element('dialogueOverview').textContent, /Unresolved reference: missing-target/);
    assert.match(test.element('dialogueOverview').textContent, /Disabled/);
    await test.authoring.selectEntity(choice.id);
    assert.match(test.element('authoringReferences').textContent, /Unresolved reference: missing-target/);
    assert.match(test.element('authoringReferences').textContent, /Unresolved reference: missing-text/);
    let id = 0; const opaque = projectFromOpaqueSource('return arbitrary_unexecuted_source()', 'lua', 'Opaque', targets, () => 'opaque-author-' + ++id, 'LUA_UNSUPPORTED_SOURCE');
    await test.load(serializeNpcProject(opaque));
    assert.match(test.element('dialogueOverview').textContent, /Opaque source receipt/);
    assert.match(test.element('authoringPermission').textContent, /Read-only/);
    const current = test.ui.controller.project();
    const empty = { ...current, project: { id: 'empty-authoring', name: 'Empty' }, semantics: Object.fromEntries(Object.entries(current.semantics).map(([key, value]) => [key, Array.isArray(value) ? [] : value])),
      preservation: { originals: [], opaque: [], migrations: [] }, presentation: { version: 1, bindings: {}, workspaces: {}, layout: {}, navigation: {} } };
    await test.load(JSON.stringify(empty));
    assert.match(test.element('authoringBreadcrumb').textContent, /Select an entity/);
    assert.match(test.element('authoringDiagnostics').textContent, /PROJECT_DIALOGUE_NOT_FOUND/);
    const diagnostics = test.ui.controller.diagnostics;
    test.ui.controller.diagnostics = () => [{ severity: 'error', code: 'HOST_DIAGNOSTIC', entityId: null, property: '' }];
    try { test.authoring.refresh(); assert.match(test.element('authoringDiagnostics').textContent, /HOST_DIAGNOSTIC/); }
    finally { test.ui.controller.diagnostics = diagnostics; }
  });

  it('uses dropdown, checkbox and unconstrained numeric validators on actual selected workspace blocks', async () => {
    const test = setup(); await test.importWorkspace();
    Blockly.Blocks.authoring_ui_fields = { init() {
      this.appendDummyInput().appendField(new Blockly.FieldCheckbox('TRUE'), 'BOOLEAN')
        .appendField(new Blockly.FieldDropdown([['First', 'first'], ['Second', 'second']]), 'OPTION')
        .appendField(new Blockly.FieldNumber(0), 'NUMBER');
    } };
    const block = test.workspace.newBlock('authoring_ui_fields');
    test.authoring.handleBlocklyEvent({ type: Blockly.Events.SELECTED, newElementId: block.id });
    const controls = test.element('authoringFields'), boolean = controls.querySelector('[data-field-name="BOOLEAN"]'), option = controls.querySelector('[data-field-name="OPTION"]'), number = controls.querySelector('[data-field-name="NUMBER"]');
    assert.equal(boolean.checked, true); assert.equal(number.step, 'any'); assert.equal(number.min, ''); assert.equal(number.max, '');
    option.value = 'second'; option.dispatchEvent(new test.browser.Event('change')); assert.equal(block.getFieldValue('OPTION'), 'second');
    for (const value of [false, true]) { boolean.checked = value; boolean.dispatchEvent(new test.browser.Event('change')); assert.equal(block.getFieldValue('BOOLEAN'), value ? 'TRUE' : 'FALSE'); }
    number.value = '12.5'; number.dispatchEvent(new test.browser.Event('change')); assert.equal(block.getFieldValue('NUMBER'), 12.5);
    const root = test.ui.controller.project().semantics.nodes[0];
    test.authoring.handleBlocklyEvent({ type: Blockly.Events.SELECTED, newElementId: test.ui.controller.project().presentation.bindings[root.id] });
    const event = { type: Blockly.Events.SELECTED, newElementId: block.id }; test.authoring.handleBlocklyEvent(event);
    const getProject = test.ui.controller.project;
    test.ui.controller.project = () => { const project = getProject(); return { ...project, semantics: { ...project.semantics, drafts: [...project.semantics.drafts,
      { id: 'added-draft', dialogueRef: project.semantics.dialogues[0].id, profile: 'blockly-draft/v1', blockId: block.id, definition: {} }] },
      presentation: { ...project.presentation, bindings: { ...project.presentation.bindings, 'added-draft': block.id } } }; };
    try { test.authoring.refresh(); assert.equal(test.authoring.selection().entityId, 'added-draft'); }
    finally { test.ui.controller.project = getProject; }
    const plain = createAuthoringUI({ Blockly, workspace: test.workspace, projectUI: test.ui, document: test.document });
    assert.equal(plain.showView('logic'), true);
  });

  it('selects and centers actual SVG blocks and creates a rendered command block', async () => {
    const test = setup(true); await test.importWorkspace(); const root = test.ui.controller.project().semantics.nodes[0];
    assert.equal(await test.authoring.selectEntity(root.id, true), true);
    assert.equal(Blockly.getSelected().id, test.authoring.selection().blockId);
    test.element('authoringBlockType').value = 'npc_say'; test.element('authoringPort').value = ''; test.element('authoringAdd').click();
    await settle(() => test.workspace.getBlocksByType('npc_say', false).length === 1);
    const block = test.workspace.getBlocksByType('npc_say', false)[0];
    assert.equal(block.rendered, true); assert.equal(Blockly.getSelected(), block);
  });
});
