/** End-to-end DOM/controller authoring contracts using the real project authority and Blockly. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { createProjectUI } from '../ui/src/projectUi.js';
import { treeOrder, treeIcon } from '../ui/src/authoringTree.js';
import { createAuthoringUI } from '../ui/src/authoringUi.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { projectFromDialogue, serializeNpcProject, readPreparedProjectLoad } from '../src/project/NpcProject.js';
import { projectFromOpaqueSource } from '../src/project/ProjectLuaImport.js';
import { performanceCorpus, performanceWorkspace } from './performance/corpus.mjs';

registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
const navigationKey = 'starmade-npc-authoring.view-v1';
const targets = { engine: '0.304.7', lua: '5.2' as const, runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1' as const, sqlSchema: 1 };

describe('Single-authority accessible authoring UI', () => {
  const windows: JSDOM[] = [], workspaces: Blockly.Workspace[] = [];
  const cleanups: (() => void)[] = [];
  const authoringDisposals: (() => void)[] = [];
  beforeEach(() => Blockly.Events.disable());
  const projectInterfaces = [];
  afterEach(async () => {
    await Promise.all(projectInterfaces.splice(0).map(ui => ui.dispose()));
    for (const dispose of authoringDisposals.splice(0)) dispose();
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
    projectInterfaces.push(ui);
    authoring = createAuthoringUI({ Blockly, workspace, projectUI: ui, document, simulationAvailable, resize: () => { resizes++; } });
    authoringDisposals.push(authoring.dispose);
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

  async function largePresentation() {
    const test = setup(); let id = 0;
    const project = projectFromDialogue(performanceCorpus(65, 'balanced'), targets, () => 'paced-view-' + ++id);
    await test.load(serializeNpcProject(project));
    const presented = test.ui.controller.project();
    presented.project.id = 'next-presentation-owner'; presented.project.name = 'Next complete view';
    const originalView = test.ui.controller.projectView;
    test.ui.controller.projectView = () => presented;
    cleanups.push(() => { test.ui.controller.projectView = originalView; });
    const panels = ['explorerResults', 'dialogueOverview'].map(name => test.element(name));
    const original = panels.map(panel => [...panel.childNodes]);
    return { ...test, panels, original, presented };
  }

  async function ownedPresentation(nodes = 65) {
    const test = setup(); let id = 0;
    const project = projectFromDialogue(performanceCorpus(nodes, 'balanced'), targets, () => 'owned-view-' + ++id);
    await test.load(serializeNpcProject(project));
    const panels = ['explorerResults', 'dialogueOverview'].map(name => test.element(name));
    return { ...test, panels, original: panels.map(panel => [...panel.childNodes]) };
  }

  it('keeps the active Blockly binding and inspector in sync without replacing graph controls', async () => {
    const test = setup();
    await test.load(JSON.stringify(performanceWorkspace(65)));
    const graph = test.element('dialogueOverview'), project = test.ui.controller.projectView();
    assert.deepEqual(test.ui.controller.diagnostics(), []);
    for (const node of project.semantics.nodes.slice(1, 4)) {
      const button = graph.querySelector('[data-entity-id="' + node.id + '"]');
      const newElementId = project.presentation.bindings[node.id];
      test.authoring.handleBlocklyEvent({ type: Blockly.Events.SELECTED, newElementId });
      assert.equal(button.getAttribute('aria-pressed'), 'true');
      assert.ok(button.isConnected);
      assert.equal(test.authoring.selection().entityId, node.id);
      assert.equal(test.element('authoringFields').querySelector('[data-field-name=TEXT]').value,
        test.workspace.getBlockById(newElementId).getFieldValue('TEXT'));
    }
  });

  it('updates repeated targets in place and reconciles external changes on large published panels', async () => {
    const test = setup(), ir = performanceCorpus(65, 'balanced');
    ir.nodes[0].choices.push({ label: 'Again', target: ir.nodes[0].choices[0].target });
    let next = 0;
    const project = projectFromDialogue(ir, targets, () => 'repeat-' + ++next);
    await test.load(serializeNpcProject(project));
    const graph = test.element('dialogueOverview'), list = test.element('explorerResults');
    const [, first, second] = project.semantics.nodes;
    const buttons = [...graph.querySelectorAll('[data-entity-id="' + first.id + '"]')];
    assert.equal(buttons.length, 3);
    for (const id of [first.id, first.id, second.id]) {
      assert.equal(await test.authoring.selectEntity(id), true);
      for (const button of buttons) {
        assert.ok(button.isConnected, test.element('authoringDiagnostics').textContent);
        assert.equal(button.getAttribute('aria-pressed'), String(id === first.id));
      }
      assert.equal(list.querySelector('[aria-pressed=true]').dataset.entityId, id);
    }
    test.authoring.handleBlocklyEvent({ type: Blockly.Events.SELECTED, newElementId: null });
    assert.equal(graph.querySelector('[aria-pressed=true]'), null);
    for (const delayed of [false, true]) {
      const foreign = graph.appendChild(test.document.createElement('span'));
      if (delayed) await Promise.resolve();
      await test.authoring.selectEntity(first.id);
      assert.equal(foreign.isConnected, false);
    }
    test.element('authoringSearch').value = 'unmatched-entity';
    await test.authoring.selectEntity(second.id);
    assert.equal(list.querySelector('button'), null);
    test.ui.controller.invalidate();
    await test.authoring.selectEntity(first.id);
    assert.equal(graph.querySelectorAll('[aria-pressed=true]').length, 3);
  });

  it('passes actual codec-owned project identity through the complete guarded index and panel path without walking unrelated presentation again', async () => {
    const test = setup(), project = dialogueProject();
    project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
    await test.load(serializeNpcProject(project));
    await test.ui.controller.captureReadViewAsync('Merchant', async request => {
      const candidate = JSON.parse(request.project);
      candidate.project.name = 'Codec-owned presentation';
      return { project: JSON.stringify(candidate), supported: true, diagnostics: [] };
    }, 'en');
    const source = test.ui.controller.authoringSnapshot();
    assert.ok(readPreparedProjectLoad(source.project, source.original));
    test.authoring.refresh();
    const ids = ['explorerResults', 'dialogueOverview', 'authoringDiagnostics', 'authoringFields', 'authoringReferences'];
    const before = ids.map(id => test.element(id).innerHTML);
    let tasks = 0;
    const yieldTask = async () => { tasks++; };
    assert.equal(await test.authoring.refresh({ current: () => true, yieldTask }), true);
    assert.equal(tasks, 0, 'Complete short semantic derivation does not rewalk 6000 unrelated navigation rows');
    assert.deepEqual(ids.map(id => test.element(id).innerHTML), before);
    assert.equal(test.ui.controller.authoringSnapshot().project, source.project);
    assert.equal(test.ui.controller.export(), source.original);
    assert.equal(source.project.presentation.navigation.rows.length, 6000);
    const snapshot = test.ui.controller.authoringSnapshot, view = test.ui.controller.projectView;
    const foreign = Object.freeze(structuredClone(source.project));
    try {
      test.ui.controller.projectView = () => foreign;
      test.ui.controller.authoringSnapshot = () => ({ ...source, project: foreign });
      assert.equal(readPreparedProjectLoad(foreign, source.original), null);
      assert.equal(await test.authoring.refresh({ current: () => true, yieldTask }), true);
      assert.ok(tasks > 0, 'The same real scheduler runs full raw admission for a foreign DTO');
      assert.deepEqual(ids.map(id => test.element(id).innerHTML), before);
    } finally { test.ui.controller.projectView = view; test.ui.controller.authoringSnapshot = snapshot; }
    assert.equal(test.ui.controller.authoringSnapshot().project, source.project);
    assert.equal(test.ui.controller.export(), source.original);
  });

  it('paces the complete owned index before panel publication, preserving every row and live read provenance', async () => {
    const test = await ownedPresentation(), source = test.ui.controller.authoringSnapshot();
    assert.equal(source.project, test.ui.controller.projectView()); assert.equal(source.original, test.ui.controller.export());
    assert.equal(source.dialogueId, test.ui.controller.dialogueId()); assert.equal(source.operation, test.ui.controller.operationToken());
    const counts = test.panels.map(panel => panel.childNodes.length); let yields = 0;
    const before = test.ui.controller.export();
    assert.equal(await test.authoring.refresh({ current: () => true, yieldTask: async () => {
      yields++;
      for (const [i, panel] of test.panels.entries()) assert.deepEqual([...panel.childNodes], test.original[i]);
      test.panels[0].scrollTop = 123;
    } }), true);
    assert.ok(yields > 0); assert.deepEqual(test.panels.map(panel => panel.childNodes.length), counts);
    assert.equal(test.panels[0].scrollTop, 123); assert.equal(test.ui.controller.export(), before);
    const target = test.ui.controller.projectView().semantics.nodes[1].id;
    test.panels[0].querySelector(`[data-entity-id="${target}"]`).click();
    await settle(() => test.authoring.selection().entityId === target);
  });

  it('uses one navigation listener per panel and accepts only its owned buttons', async () => {
    const test = setup();
    const listeners = new Set<EventTarget>();
    const prototype = test.browser.EventTarget.prototype;
    const add = prototype.addEventListener;
    prototype.addEventListener = function (type, listener, options) {
      if (type === 'click') listeners.add(this);
      return Reflect.apply(add, this, [type, listener, options]);
    };
    try { await test.load(serializeNpcProject(dialogueProject())); }
    finally { prototype.addEventListener = add; }
    const target = test.ui.controller.projectView().semantics.nodes[1].id;
    const start = test.authoring.selection().entityId;
    const explorer = test.element('explorerResults');
    const graph = test.element('dialogueOverview');
    const button = explorer.querySelector(`[data-entity-id="${target}"]`);
    const foreign = button.cloneNode(true);
    explorer.append(foreign);
    foreign.click();
    assert.equal(test.authoring.selection().entityId, start);
    graph.append(button);
    button.click();
    assert.equal(test.authoring.selection().entityId, start);
    explorer.append(button);
    button.disabled = true;
    button.dispatchEvent(new test.browser.MouseEvent('click', { bubbles: true }));
    assert.equal(test.authoring.selection().entityId, start);
    button.disabled = false;
    explorer.dispatchEvent(new test.browser.MouseEvent('click', { bubbles: true }));
    assert.equal(test.authoring.selection().entityId, start);
    button.dataset.entityId = start;
    const label = test.document.createElement('span');
    label.textContent = 'Label';
    button.append(label);
    label.firstChild.dispatchEvent(new test.browser.MouseEvent('click', { bubbles: true }));
    await settle(() => test.authoring.selection().entityId === target);
    assert.equal(listeners.has(button), false);
    assert.equal([...listeners].some(node => node instanceof test.browser.HTMLButtonElement && node.dataset.entityId), false);
    test.authoring.dispose();
    explorer.querySelector(`[data-entity-id="${start}"]`).click();
    assert.equal(test.authoring.selection().entityId, target);
  });

  it('never publishes an index retired by actual owner, operation, source, provider, dialogue, filter or lifetime changes', async () => {
    for (const mode of ['entry', 'scheduler', 'operation', 'source', 'provider', 'view', 'dialogue', 'snapshot', 'filter', 'refresh', 'dispose']) {
      const test = await ownedPresentation(), controller = test.ui.controller;
      let active = mode !== 'entry', yields = 0;
      const snapshot = controller.authoringSnapshot, view = controller.projectView, dialogue = controller.dialogueId, exported = controller.export;
      try {
        const done = test.authoring.refresh({ current: () => active, yieldTask: async () => {
          assert.equal(yields++, 0, 'Retirement must prevent a second owned host yield');
          if (mode === 'scheduler') active = false;
          if (mode === 'operation') controller.invalidate();
          if (mode === 'source') controller.export = () => exported() + ' ';
          if (mode === 'provider') controller.authoringSnapshot = snapshot.bind(null);
          if (mode === 'view') controller.projectView = () => null;
          if (mode === 'dialogue') controller.dialogueId = () => 'foreign-dialogue';
          if (mode === 'snapshot') controller.authoringSnapshot = snapshot.bind(null);
          if (mode === 'filter') test.event('authoringSearch', 'input');
          if (mode === 'refresh') test.authoring.refresh();
          if (mode === 'dispose') test.authoring.dispose();
        } });
        assert.equal(await done, false, mode);
        assert.equal(yields > 0, mode !== 'entry', mode);
        for (const [i, panel] of test.panels.entries()) assert.deepEqual([...panel.childNodes], test.original[i], mode);
      } finally { controller.authoringSnapshot = snapshot; controller.projectView = view; controller.dialogueId = dialogue; controller.export = exported; }
    }
    const test = await ownedPresentation(), failure = new Error('Authoring host refused');
    await assert.rejects(test.authoring.refresh({ current: () => true, yieldTask: async () => { throw failure; } }), error => error === failure);
    for (const [i, panel] of test.panels.entries()) assert.deepEqual([...panel.childNodes], test.original[i]);
    const port = test.ui.controller.authoringSnapshot;
    delete test.ui.controller.authoringSnapshot;
    try { assert.equal(await test.authoring.refresh({ current: () => true, yieldTask: async () => {} }), true); }
    finally { test.ui.controller.authoringSnapshot = port; }
  });

  it('checks retirement before an actual host yield and again after a complete small read without host yields', async () => {
    const large = await ownedPresentation(250); let checks = 0, yields = 0;
    const yieldTask = async () => { yields++; };
    assert.equal(await large.authoring.refresh({ current: () => {
      if (++checks === 2) large.ui.controller.invalidate();
      return true;
    }, yieldTask }), false);
    assert.equal(checks, 2); assert.equal(yields, 0);
    for (const [i, panel] of large.panels.entries()) assert.deepEqual([...panel.childNodes], large.original[i]);
    const small = setup(); await small.importWorkspace();
    const oldRows = [...small.element('explorerResults').childNodes]; let retired = false;
    assert.equal(await small.authoring.refresh({ current: () => {
      if (!retired) { retired = true; queueMicrotask(() => small.ui.controller.invalidate()); }
      return true;
    }, yieldTask }), false);
    assert.equal(yields, 0);
    assert.equal(retired, true); assert.deepEqual([...small.element('explorerResults').childNodes], oldRows);
    assert.equal(await large.authoring.refresh({ current: () => true, yieldTask }), true);
    assert.ok(yields > 0, 'A new complete owner read must remain possible after retirement');
  });

  it('blocks stale buttons and refreshes the actual complete index for explicit selection, filters and native selection events', async () => {
    for (const mode of ['select', 'filter', 'event', 'older-host']) {
      // This interaction needs a natively editable two-node projection; the
      // separate large owned fixture still checks all paced index/panel rows.
      const test = setup(); await test.load(serializeNpcProject(dialogueProject()));
      const controller = test.ui.controller;
      const panels = ['explorerResults', 'dialogueOverview'].map(name => test.element(name));
      const target = controller.projectView().semantics.nodes[1].id;
      const before = test.authoring.selection().entityId;
      const oldButton = panels[0].querySelector(`[data-entity-id="${target}"]`);
      const next = controller.project(); next.project.name = 'Changed actual authority';
      next.semantics.texts[0].values.en = 'Changed authoritative text';
      await controller.open(serializeNpcProject(next), controller.dialogueId());
      oldButton.click(); assert.equal(test.authoring.selection().entityId, before);
      if (mode === 'select') { assert.equal(await test.authoring.selectEntity(target), true); assert.equal(test.authoring.selection().entityId, target); }
      if (mode === 'filter') { test.event('authoringSearch', 'input'); assert.match(test.element('authoringBreadcrumb').textContent, /Changed actual authority/); }
      if (mode === 'event') {
        assert.ok(test.workspace.getBlockById(controller.projectView().presentation.bindings[target]), 'Real native selection target exists');
        test.authoring.handleBlocklyEvent({ type: Blockly.Events.SELECTED, newElementId: controller.projectView().presentation.bindings[target] });
        assert.equal(test.authoring.selection().entityId, target);
      }
      if (mode === 'older-host') {
        const port = controller.authoringSnapshot; delete controller.authoringSnapshot;
        try { oldButton.click(); assert.equal(test.authoring.selection().entityId, before); test.authoring.refresh(); }
        finally { controller.authoringSnapshot = port; }
      }
      assert.match(test.element('authoringBreadcrumb').textContent, /Changed actual authority/);
      assert.ok(panels[0].textContent.includes('Changed authoritative text'));
    }
  });

  it('paces complete detached panel preparation, publishes all rows and preserves intervening focus/scroll', async () => {
    const test = await largePresentation(); let yields = 0;
    const expected = test.panels.map(panel => panel.childNodes.length);
    const positive = test.panels[0].querySelector('button'); positive.focus();
    const childId = test.presented.semantics.nodes[1].id;
    const oldChild = [...test.panels[0].querySelectorAll('button')].find(button => button.dataset.entityId === childId);
    const selected = test.authoring.selection().entityId;
    const done = test.authoring.refresh({ current: () => true, yieldTask: async () => {
      yields++;
      for (const [i, panel] of test.panels.entries()) assert.deepEqual([...panel.childNodes], test.original[i]);
      oldChild.click(); assert.equal(test.authoring.selection().entityId, selected);
      test.panels[0].scrollTop = 123; test.panels[0].scrollLeft = 7;
    } });
    assert.equal(await done, true); assert(yields > 1);
    assert.deepEqual(test.panels.map(panel => panel.childNodes.length), expected);
    assert.notEqual(test.panels[0].firstChild, test.original[0][0]);
    assert.notEqual(test.panels[1].firstChild, test.original[1][0]);
    assert.equal(test.document.activeElement.dataset.entityId, positive.dataset.entityId);
    assert.equal(test.panels[0].scrollTop, 123); assert.equal(test.panels[0].scrollLeft, 7);
    const currentChild = [...test.panels[0].querySelectorAll('button')].find(button => button.dataset.entityId === childId);
    currentChild.click(); await settle(() => test.authoring.selection().entityId === childId);
    const rootId = test.presented.semantics.nodes[0].id;
    const currentRoot = [...test.panels[0].querySelectorAll('button')].find(button => button.dataset.entityId === rootId);
    const dialogueId = test.ui.controller.dialogueId;
    test.ui.controller.dialogueId = () => 'foreign-dialogue-owner';
    try { currentRoot.click(); assert.equal(test.authoring.selection().entityId, childId); }
    finally { test.ui.controller.dialogueId = dialogueId; }
    currentRoot.click(); await settle(() => test.authoring.selection().entityId === rootId);
  });

  it('avoids origin writes for paced unfocused panels and restores both axes for displaced panels', async () => {
    const test = await largePresentation();
    const writes: [string, string, number][] = [];
    const origin = test.panels[0], displaced = test.panels[1];
    assert.equal(origin.contains(test.document.activeElement), false);
    for (const [panel, top, left] of [[origin, 0, 0], [displaced, 0, 7]] as const) {
      for (const [axis, position] of [['scrollTop', top], ['scrollLeft', left]] as const) {
        Object.defineProperty(panel, axis, { configurable: true, get: () => position,
          set: value => writes.push([panel.id, axis, value]) });
      }
    }
    assert.equal(await test.authoring.refresh({ current: () => true, yieldTask: async () => {} }), true);
    assert.deepEqual(writes, [[displaced.id, 'scrollTop', 0], [displaced.id, 'scrollLeft', 7]]);
    for (const [index, panel] of test.panels.entries()) assert.equal(panel.childNodes.length, test.original[index].length);
  });

  it('does not publish a retired explorer, graph, filtered or disposed asynchronous panel batch', async () => {
    for (const stop of ['entry', 'explorer', 'graph', 'filter', 'dispose']) {
      const test = await largePresentation(); let active = stop !== 'entry', yields = 0;
      const explorerYields = Math.floor((test.panels[0].childNodes.length - 1) / 64);
      const done = test.authoring.refresh({ current: () => active, yieldTask: async () => {
        yields++;
        if (stop === 'explorer' || stop === 'graph' && yields > explorerYields) active = false;
        if (stop === 'filter') test.event('authoringSearch', 'input');
        if (stop === 'dispose') test.authoring.dispose();
      } });
      assert.equal(await done, false, stop);
      if (stop !== 'filter') for (const [i, panel] of test.panels.entries()) assert.deepEqual([...panel.childNodes], test.original[i], stop);
      else {
        assert.equal(test.panels[0].childNodes.length, test.original[0].length);
        assert.equal(test.panels[1].childNodes.length, test.original[1].length);
        assert.notEqual(test.panels[0].firstChild, test.original[0][0]);
        assert.notEqual(test.panels[1].firstChild, test.original[1][0]);
      }
    }
  });

  it('rechecks ownership at actual DOM publication and cannot certify a revoked prepared panel', async () => {
    const test = await largePresentation(), get = test.document.getElementById;
    let diagnosticReads = 0;
    test.document.getElementById = function (id) {
      if (id === 'authoringDiagnostics' && ++diagnosticReads === 2) test.authoring.dispose();
      return get.call(this, id);
    };
    try {
      assert.equal(await test.authoring.refresh({ current: () => true, yieldTask: async () => {} }), false);
      assert.equal(diagnosticReads, 2);
      for (const [i, panel] of test.panels.entries()) assert.deepEqual([...panel.childNodes], test.original[i]);
    } finally { test.document.getElementById = get; }

    const next = await largePresentation();
    assert.equal(await next.authoring.refresh({
      current: () => next.panels[0].firstChild === next.original[0][0], yieldTask: async () => {},
    }), false);
    assert.equal(next.panels[0].childNodes.length, next.original[0].length);
    assert.notEqual(next.panels[0].firstChild, next.original[0][0]);
    assert.deepEqual([...next.panels[1].childNodes], next.original[1]);
    next.authoring.refresh();
    assert.notEqual(next.panels[1].firstChild, next.original[1][0]);
    assert.equal(next.panels[1].childNodes.length, next.original[1].length);
  });

  it('rejects paired publication revoked during creation construction or its fresh business guard', async () => {
    for (const phase of ['read', 'last-control', 'commit', 'yield', 'yield-error']) {
      const test = await ownedPresentation(), controller = test.ui.controller;
      const next = controller.project(); next.project.name = 'New source awaiting all panels';
      await controller.open(serializeNpcProject(next), controller.dialogueId());
      const creation = test.element('authoringCreation'), originalControls = [...creation.childNodes];
      const read = test.ui.businessView, create = test.document.createElement;
      let reads = 0, started = false, buttons = 0;
      test.ui.businessView = function () {
        const actual = read(); reads++;
        if (phase === 'read' && reads === 1) test.authoring.dispose();
        if (phase === 'commit' && reads === 2) controller.invalidate();
        return actual;
      };
      test.document.createElement = function (tag, ...args) {
        if (tag === 'fieldset') started = true;
        if (phase === 'last-control' && started && tag === 'button' && ++buttons === 5) test.authoring.dispose();
        return create.call(this, tag, ...args);
      };
      try {
        // Identical text is not the private owner's cancellation identity.
        const failure = new Error('AUTHORING_STALE_READ');
        const refresh = test.authoring.refresh({ current: () => true, yieldTask: async () => {
          if (started && phase === 'yield') controller.invalidate();
          if (started && phase === 'yield-error') throw failure;
        } });
        if (phase === 'yield-error') await assert.rejects(refresh, error => error === failure);
        else assert.equal(await refresh, false, phase);
        for (const [i, panel] of test.panels.entries()) assert.deepEqual([...panel.childNodes], test.original[i], phase);
        assert.deepEqual([...creation.childNodes], originalControls, phase);
      } finally { test.ui.businessView = read; test.document.createElement = create; }
    }
    const test = await largePresentation(), create = test.document.createElement;
    let graphRows = 0;
    test.document.createElement = function (tag, ...args) {
      // Each complete graph descriptor ends with its native edge list. Retire
      // after the final row returns, before the awaiting panel owner resumes.
      if (tag === 'ul' && ++graphRows === test.presented.semantics.nodes.length)
        queueMicrotask(() => test.authoring.dispose());
      return create.call(this, tag, ...args);
    };
    try {
      assert.equal(await test.authoring.refresh({ current: () => true, yieldTask: async () => {} }), false);
      assert.equal(graphRows, test.presented.semantics.nodes.length);
      for (const [i, panel] of test.panels.entries()) assert.deepEqual([...panel.childNodes], test.original[i]);
    } finally { test.document.createElement = create; }
  });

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

  it('keeps unresolved owners visible and assigns distinct icons by Blockly behaviour', () => {
    const records = [{ id: 'quest', kind: 'quest' }, { id: 'stage', kind: 'stage', campaignRef: 'quest' },
      { id: 'bad', kind: 'node', dialogueId: 'bad' }, { id: 'orphan', kind: 'choice' }];
    const index = { graph: { root: null }, lookup: id => records.find(row => row.id === id),
      links: () => ({ outgoing: [{ property: 'ownerNodeRef', resolved: false }] }) };
    assert.deepEqual(treeOrder(records, index, false).map(row => row.depth), [1, 2, 1, 1]);
    assert.equal(treeIcon({ kind: 'choice', blockId: null }, { getBlockById: () => null }), 'choice');
    const types = { greeting: 'greeting', quest_start: 'quest', stock_sell: 'market', wait_until: 'wait',
      confirm: 'condition', goback: 'back', choice: 'choice', hire: 'npc', activate_block: 'action', say_menu: 'node' };
    for (const [type, icon] of Object.entries(types)) {
      assert.equal(treeIcon({ kind: 'node', blockId: type }, { getBlockById: id => ({ type: 'npc_' + id }) }), icon);
    }
  });

  it('navigates and folds the project tree, searches closed branches and reveals selections', async () => {
    const test = setup(), project = dialogueProject();
    await test.load(serializeNpcProject(project));
    const list = test.element('explorerResults'), original = test.ui.controller.export();
    const [npc, dialogue, root, choice, child] = list.querySelectorAll('button');
    const folder = list.querySelector('div[role=treeitem]');
    const key = (node, key) => node.dispatchEvent(new test.browser.KeyboardEvent('keydown', { bubbles: true, key }));
    const active = () => test.document.activeElement;
    assert.deepEqual([npc, dialogue, root, choice, child].map(b => b.getAttribute('aria-level')), ['1','2','3','4','3']);
    assert.equal(choice.dataset.entityId, project.semantics.choices[0].id);
    assert.equal(root.querySelectorAll('svg').length, 1); assert.equal(root.querySelector('span').textContent, 'Hello');
    assert.equal(folder.getAttribute('aria-expanded'), 'false');
    key(list, 'Home'); key(npc, 'ArrowRight'); assert.equal(active(), dialogue);
    key(dialogue, 'ArrowDown'); assert.equal(active(), root);
    key(root, 'ArrowRight'); assert.equal(active(), choice);
    key(choice, 'ArrowRight'); key(choice, 'ArrowLeft'); assert.equal(active(), root);
    key(root, 'ArrowLeft'); assert.equal(choice.parentNode.hidden, true);
    key(root, 'ArrowRight'); assert.equal(choice.parentNode.hidden, false);
    key(root, 'ArrowUp'); assert.equal(active(), dialogue);
    key(dialogue, 'End'); assert.equal(active(), Array.from(list.querySelectorAll('li:not([hidden]) > [role=treeitem]')).at(-1));
    key(active(), 'Home'); assert.equal(active(), npc);
    key(npc, 'Tab'); key(npc, 'Enter'); key(npc, 'ArrowUp');
    folder.click(); assert.equal(folder.getAttribute('aria-expanded'), 'true');
    key(folder, ' '); assert.equal(folder.getAttribute('aria-expanded'), 'false');
    key(folder, 'Enter'); assert.equal(folder.getAttribute('aria-expanded'), 'true');
    npc.querySelector('.treeArrow').click(); assert.equal(dialogue.parentNode.hidden, true);
    assert.equal(test.authoring.selection().entityId, root.dataset.entityId);
    test.element('treeExpand').click(); assert.equal(dialogue.parentNode.hidden, false);
    test.element('treeCollapse').click(); assert.equal(child.parentNode.hidden, true);
    await test.authoring.selectEntity(child.dataset.entityId);
    assert.equal(list.querySelector('[aria-selected=true]').parentNode.hidden, false);
    test.element('treeCollapse').click();
    test.element('authoringSearch').value = 'Sold'; test.event('authoringSearch', 'input');
    assert.equal(list.querySelector('button').parentNode.hidden, false);
    test.element('authoringSearch').value = ''; test.event('authoringSearch', 'input');
    assert.equal(list.querySelector('button').getAttribute('aria-expanded'), 'false');
    assert.equal(test.ui.controller.export(), original);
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
  it('retains unrelated full explorer/graph rows through edits and selection, but rebuilds foreign owners', async () => {
    const test = setup(), original = dialogueProject(); await test.load(serializeNpcProject(original));
    const [root, target] = test.ui.controller.project().semantics.nodes;
    const graph = test.element('dialogueOverview'), explorer = test.element('explorerResults');
    const rootRow = graph.querySelector('[data-node-id="' + root.id + '"]'), targetRow = graph.querySelector('[data-node-id="' + target.id + '"]');
    const targetExplorer = explorer.querySelector('[data-entity-id="' + target.id + '"]').parentNode;
    targetRow.querySelector('button').focus(); graph.scrollTop = 60;
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Changed root only', 'TEXT'); test.ui.changed();
    assert.notEqual(graph.querySelector('[data-node-id="' + root.id + '"]'), rootRow);
    assert.equal(graph.querySelector('[data-node-id="' + target.id + '"]'), targetRow);
    assert.equal(explorer.querySelector('[data-entity-id="' + target.id + '"]').parentNode, targetExplorer);
    assert.match(graph.textContent, /Changed root only/); assert.equal(graph.querySelectorAll('[data-node-id]').length, 2);
    assert.equal(test.document.activeElement, graph.querySelector('[data-entity-id="' + target.id + '"]')); assert.equal(graph.scrollTop, 60);
    const rootAfter = graph.querySelector('[data-node-id="' + root.id + '"]');
    await test.authoring.selectEntity(target.id);
    assert.equal(graph.querySelector('[data-node-id="' + root.id + '"]').querySelector('[data-entity-id="' + target.id + '"]').getAttribute('aria-pressed'), 'true');
    assert.notEqual(graph.querySelector('[data-node-id="' + root.id + '"]'), rootAfter);
    const foreign = structuredClone(test.ui.controller.project()); foreign.project.id = 'foreign-row-owner';
    const currentRow = graph.querySelector('[data-node-id="' + target.id + '"]');
    await test.load(serializeNpcProject(foreign)); assert.notEqual(graph.querySelector('[data-node-id="' + target.id + '"]'), currentRow);
  });
  it('refreshes the selected inspector when a referenced label changes without changing any selected field or reference identity', async () => {
    const test = setup(); await test.load(serializeNpcProject(dialogueProject()));
    const project = test.ui.controller.project(), root = project.semantics.nodes[0], choice = project.semantics.choices[0];
    assert.equal(test.authoring.selection().entityId, root.id);
    const references = test.element('authoringReferences');
    assert.match(references.textContent, /Player choice: Buy/);
    const block = test.workspace.getBlockById(project.presentation.bindings[choice.id]);
    assert.equal(block.type, 'npc_choice');
    block.setFieldValue('Renamed choice', 'LABEL'); test.ui.changed();
    assert.equal(test.authoring.selection().entityId, root.id);
    assert.match(references.textContent, /Player choice: Renamed choice/);
    const button = references.querySelector('[data-entity-id="' + choice.id + '"]');
    assert.equal(button.disabled, false); button.click();
    await settle(() => test.authoring.selection().entityId === choice.id);
  });

  it('keeps the selected inspector intact through unrelated reference edits, without caching the live project authority', async () => {
    const test = setup(); await test.load(serializeNpcProject(dialogueProject()));
    const presented = test.ui.controller.project(), [root, target] = presented.semantics.nodes;
    const view = test.ui.controller.projectView;
    test.ui.controller.projectView = () => presented;
    try {
      test.authoring.refresh(); assert.equal(test.authoring.selection().entityId, root.id);
      const container = test.element('authoringReferences'), original = [...container.childNodes];
      const fields = [...test.element('authoringFields').childNodes];
      target.entry.variableRef = 'unrelated_missing_variable';
      test.authoring.refresh();
      assert.deepEqual([...container.childNodes], original);
      assert.deepEqual([...test.element('authoringFields').childNodes], fields);
      assert.ok(original.length > 0 && fields.length > 0);
      for (const [i, node] of original.entries()) assert.equal(container.childNodes[i], node);
      for (const [i, node] of fields.entries()) assert.equal(test.element('authoringFields').childNodes[i], node);
      assert.match(test.element('authoringDiagnostics').textContent, /PROJECT_INVALID_REFERENCE: entry.variableRef/);
      const button = container.querySelector('[data-entity-id="' + presented.semantics.choices[0].id + '"]');
      assert.equal(button.disabled, false);
    } finally { test.ui.controller.projectView = view; }
  });
  it('does not rewrite an unchanged root inspector width and still repairs an actual foreign value', async () => {
    const test = setup(); await test.load(serializeNpcProject(dialogueProject()));
    const style = test.document.documentElement.style, setProperty = style.setProperty;
    let writes = 0;
    style.setProperty = function (...args) { if (args[0] === '--inspector-width') writes++; return Reflect.apply(setProperty, this, args); };
    test.authoring.refresh(); test.authoring.refresh(); assert.equal(writes, 0);
    Reflect.apply(setProperty, style, ['--inspector-width', '280px']);
    test.authoring.refresh(); assert.equal(writes, 1); assert.equal(style.getPropertyValue('--inspector-width'), '340px');
    Reflect.apply(setProperty, style, ['--inspector-width', '340px', 'important']);
    test.authoring.refresh(); assert.equal(writes, 2); assert.equal(style.getPropertyPriority('--inspector-width'), '');
    test.element('inspectorWidth').value = '400'; test.authoring.refresh();
    assert.equal(writes, 3); assert.equal(style.getPropertyValue('--inspector-width'), '400px');
  });
  it('reads all panel positions before row writes and restores focus only after the complete render', async () => {
    const test = setup(); await test.load(serializeNpcProject(dialogueProject()));
    const project = test.ui.controller.project(), root = project.semantics.nodes[0], target = project.semantics.nodes[1];
    const ids = ['explorerResults', 'dialogueOverview', 'authoringDiagnostics'], operations: string[] = [];
    const panels = ids.map(id => test.element(id));
    const focused = panels[0].querySelector('[data-entity-id="' + root.id + '"]'); focused.focus();
    for (const panel of panels) {
      let top = 90, left = 8;
      Object.defineProperties(panel, {
        scrollTop: { configurable: true, get() { operations.push('read:' + panel.id); return top; },
          set(value) { operations.push('restore:' + panel.id); top = value; } },
        scrollLeft: { configurable: true, get() { return left; }, set(value) { left = value; } },
      });
      const insert = panel.insertBefore.bind(panel);
      panel.insertBefore = (node, reference) => { operations.push('write:' + panel.id); return insert(node, reference); };
      const replace = panel.replaceChild.bind(panel);
      panel.replaceChild = (node, previous) => { operations.push('write:' + panel.id); return replace(node, previous); };
    }
    test.authoring.handleBlocklyEvent({ type: Blockly.Events.SELECTED, newElementId: project.presentation.bindings[target.id] });
    assert.deepEqual(operations.filter(item => item.startsWith('read:')), ids.map(id => 'read:' + id));
    const firstWrite = operations.findIndex(item => item.startsWith('write:'));
    const lastWrite = operations.findLastIndex(item => item.startsWith('write:'));
    const firstRestore = operations.findIndex(item => item.startsWith('restore:'));
    assert.ok(firstWrite >= ids.length, 'Every actual panel position is read before the first live row mutation');
    assert.ok(firstRestore > lastWrite, 'No intermediate restore forces layout between panel writes');
    assert.equal(test.document.activeElement.dataset.entityId, root.id);
    assert.equal(panels[0].scrollTop, 90); assert.equal(panels[0].scrollLeft, 8);
    assert.equal(panels[1].scrollTop, 90); assert.equal(panels[1].scrollLeft, 8);
    assert.equal(test.authoring.selection().entityId, target.id);
    // Exercise insertion, not only replacement, through a real connected edit.
    const greeting = test.workspace.getBlocksByType('npc_greeting', false)[0];
    const choice = test.workspace.newBlock('npc_choice'), say = test.workspace.newBlock('npc_say');
    say.setFieldValue('New complete branch', 'TEXT');
    choice.getInput('ACTIONS').connection.connect(say.previousConnection);
    greeting.getInputTargetBlock('CHOICES').nextConnection.connect(choice.previousConnection);
    test.ui.changed();
    assert.equal(test.ui.controller.project().semantics.nodes.length, 3);
    assert.match(panels[0].textContent, /New complete branch/);
    assert.match(panels[1].textContent, /New complete branch/);
  });
  it('restores the first rendered occurrence without scanning large DOM collections and tolerates filtered-out focus', async () => {
    const test = setup(); await test.load(serializeNpcProject(dialogueProject()));
    const project = test.ui.controller.project(), target = project.semantics.nodes[1];
    const graph = test.element('dialogueOverview'), buttons = graph.querySelectorAll('[data-entity-id="' + target.id + '"]');
    assert.equal(buttons.length, 2); buttons[1].focus(); graph.scrollTop = 40;
    const query = graph.querySelectorAll;
    graph.querySelectorAll = () => { throw new Error('Full DOM scan forbidden by counter-test'); };
    try {
      await test.authoring.selectEntity(project.semantics.npcs[0].id);
      assert.equal(test.document.activeElement, graph.querySelector('[data-entity-id="' + target.id + '"]'));
      assert.equal(graph.scrollTop, 40);
      assert.throws(() => graph.querySelectorAll('button'), /Full DOM scan forbidden/, 'the counter-test port is actually armed');
    } finally { graph.querySelectorAll = query; }
    const explorer = test.element('explorerResults');
    explorer.querySelector('[data-entity-id="' + target.id + '"]').focus(); explorer.scrollTop = 22;
    test.element('authoringSearch').value = 'no-results'; test.event('authoringSearch', 'input');
    assert.match(explorer.textContent, /No matching/); assert.equal(explorer.scrollTop, 22);
  });

  it('opens the catalogue on the selected numeric Blockly field', async () => {
    const test = setup(); await test.importWorkspace();
    const block = test.workspace.newBlock('npc_give_type');
    test.authoring.handleBlocklyEvent({ type: Blockly.Events.SELECTED, newElementId: block.id });
    const input = test.document.querySelector('[data-field-name=TYPE_ID]');
    let picked;
    test.document.addEventListener('catalog-pick', event => { picked = event.target; });
    input.parentElement.nextElementSibling.click();
    assert.equal(picked, input);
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
    const originalProject = test.ui.controller.projectView, originalSelect = test.ui.selectDialogue;
    let release;
    test.ui.controller.projectView = () => Object.freeze({ ...project, semantics: { ...project.semantics, nodes: [node, foreign] } }); test.authoring.refresh();
    test.ui.selectDialogue = () => new Promise(resolve => { release = resolve; });
    try {
      const waiting = test.authoring.selectEntity(foreign.id);
      assert.equal(await test.authoring.selectEntity(node.id), true); release(true);
      assert.equal(await waiting, false); assert.equal(test.authoring.selection().entityId, node.id);
      assert.match(test.element('authoringStatus').textContent, /AUTHORING_STALE_SELECTION/);
    } finally { test.ui.controller.projectView = originalProject; test.ui.selectDialogue = originalSelect; }
  });

  it('restores only same-project/dialogue bounded navigation and tolerates denied optional storage', async () => {
    const project = dialogueProject(), dialogueId = project.semantics.dialogues[0].id;
    const hints = [null, '{invalid', 'x'.repeat(4097), JSON.stringify(null), JSON.stringify({ version: 2 }),
      JSON.stringify({ version: 1, projectId: 'other' }), JSON.stringify({ version: 1, projectId: project.project.id, dialogueId: 'other' }),
      ...['240', '600', '239', '601', [340], {}, 'abc', ''].map(width => JSON.stringify({ version: 1, projectId: project.project.id, dialogueId,
        selected: project.semantics.nodes[1].id, view: 'dialogue', width })),
      JSON.stringify({ version: 1, projectId: project.project.id, dialogueId, selected: 'missing', view: 'test', width: '350' })];
    const managed = setup(), grip = managed.document.createElement('div');
    grip.id = 'split-right'; managed.document.body.append(grip);
    managed.browser.localStorage.setItem(navigationKey, hints.at(-1));
    await managed.load(serializeNpcProject(project));
    assert.equal(managed.element('inspectorWidth').value, '340');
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
    const getProject = test.ui.controller.projectView;
    test.ui.controller.projectView = () => { const project = getProject(); return { ...project, semantics: { ...project.semantics, drafts: [...project.semantics.drafts,
      { id: 'added-draft', dialogueRef: project.semantics.dialogues[0].id, profile: 'blockly-draft/v1', blockId: block.id, definition: {} }] },
      presentation: { ...project.presentation, bindings: { ...project.presentation.bindings, 'added-draft': block.id } } }; };
    try { test.authoring.refresh(); assert.equal(test.authoring.selection().entityId, 'added-draft'); }
    finally { test.ui.controller.projectView = getProject; }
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
    assert.equal(Object.hasOwn(block, 'bumpNeighboursInternal'), true);
    test.authoring.dispose();
    assert.equal(Object.hasOwn(block, 'bumpNeighboursInternal'), false);
  });
});
