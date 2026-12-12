/** Offline real-browser authoring tasks; no imported Lua, Java or game effect is executed. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { authoringEnglish } from '../../ui/src/authoringMessages.js';
import { authoringTranslations } from '../../ui/src/authoringTranslations.js';
import { performanceWorkspace } from '../performance/corpus.mjs';

const editor = new URL('../../ui/index.html', import.meta.url).href;
// Saved business data alone can still be the previous snapshot while Blockly's
// asynchronous event queue and the preview Worker are processing a newer edit.
const ready = page => page.waitForFunction(`(() => {
  const controller=window._npcProject, project=controller?.project();
  return project && !controller.hasUnsavedWork()
    && window._npcAuthoring?.selection().projectId===project.project.id
    && window._npcPreview?.status().completed>0 && !window._npcPreview.status().pending
    && JSON.stringify(project.presentation.workspaces[controller.dialogueId()])
      ===JSON.stringify(Blockly.serialization.workspaces.save(Blockly.getMainWorkspace()));
})()`);
const project = page => page.evaluate('window._npcProject.project()');
const selection = page => page.evaluate('window._npcAuthoring.selection()');
const field = (page, name) => page.locator('#authoringFields [data-field-name="' + name + '"]');
const emptyMerchant = JSON.stringify({ blocks: { languageVersion: 0, blocks: [
  { type: 'npc_greeting', fields: { TEXT: 'Merchant', PROJECT_ID: 'merchant', MODULE_ID: 'main' } },
] } });

async function open(browser, locale = 'en', width = 1280) {
  const context = await browser.newContext({ offline: true, locale, viewport: { width, height: 900 }, acceptDownloads: true });
  await context.addInitScript(locale => localStorage.setItem('starmade-npccreator.locale', locale), locale);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', errors.push.bind(errors)); page.on('dialog', dialog => dialog.accept());
  await page.goto(editor); await ready(page); return { page, context, errors };
}
async function load(page, source = emptyMerchant) {
  await page.locator('#projectFile').setInputFiles({ name: 'merchant.json', mimeType: 'application/json', buffer: Buffer.from(source) });
  await page.waitForFunction('window._npcProject.project()?.semantics.texts.some(text => text.values.en === "Merchant") && !window._npcProject.hasUnsavedWork()');
  await ready(page);
}
async function editField(page, name, value) {
  const blockId = (await selection(page)).blockId;
  await field(page, name).focus(); await field(page, name).fill(value); await field(page, name).press('Tab');
  // A clean previous project does not acknowledge a DOM change still waiting
  // for blur. Observe the real field before requiring its business capture.
  await page.waitForFunction('({blockId,name,value}) => String(Blockly.getMainWorkspace().getBlockById(blockId).getFieldValue(name)) === value', { blockId, name, value });
  await ready(page);
}
async function command(page, type, port) {
  if (await page.locator('#authoringCommands').getAttribute('open') === null) {
    await page.locator('#ribCreate').focus(); await page.keyboard.press('Space');
    await page.locator('[data-panel="authoringCommands"]').focus(); await page.keyboard.press('Enter');
  }
  await page.locator('#authoringBlockType').selectOption(type); await page.locator('#authoringPort').selectOption(port);
  await page.locator('#authoringAdd').focus(); await page.keyboard.press('Enter');
  await page.waitForFunction(type => Blockly.getSelected()?.type === type, type); await ready(page);
}

test('authoring browser: complete large panels retain their visible owner through paced and cancelled preparation', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const { page, errors } = await open(browser);
    await page.locator('#projectFile').setInputFiles({ name: 'balanced-128.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(performanceWorkspace(128))) });
    await page.waitForFunction('window._npcProject.project()?.semantics.nodes.length===128 && !window._npcProject.hasUnsavedWork()');
    await ready(page);
    const value = await project(page);
    const collections = ['npcs', 'dialogues', 'nodes', 'choices', 'variables', 'texts', 'quests', 'namespaces',
      'modules', 'moduleInstances', 'catalogs', 'scenarios', 'resources', 'drafts'];
    const records = collections.reduce((total, name) => total + value.semantics[name].length, 0)
      + value.preservation.originals.length + value.preservation.opaque.length;
    assert.equal(await page.locator('#explorerResults > li > button[data-entity-id]').count(), records);
    assert.equal(await page.locator('#dialogueOverview > li[data-node-id]').count(), 128);
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getAllBlocks(false).length'), 255);
    const first = page.locator('#explorerResults button').first();
    await first.locator('.treeArrow').click();
    assert.equal(await first.getAttribute('aria-expanded'), 'false');
    await first.press('ArrowRight'); await first.press('ArrowRight');
    assert.equal(await page.evaluate('document.activeElement.getAttribute("aria-level")'), '2');
    assert.ok(await page.locator('#explorerResults [aria-level="3"] svg').first().evaluate(svg => svg.getBBox().width > 0));
    assert.ok((await first.boundingBox()).height < 40);
    await page.click('#treeCollapse');
    assert.equal(await page.locator('#explorerResults [aria-level="2"]:visible').count(), 0);
    await page.click('#treeExpand');
    assert.ok(await page.locator('#explorerResults [aria-level="4"]:visible').count() > 0);
    const sidebar = page.locator('.explorer-panel');
    await page.click('#navPlaces summary');
    const navigation = page.locator('#navPlaces');
    const startY = (await navigation.boundingBox()).y;
    const sidebarBox = await sidebar.boundingBox();
    await page.mouse.move(sidebarBox.x + 50, sidebarBox.y + sidebarBox.height - 65);
    await page.mouse.wheel(0, 360);
    await page.waitForFunction(() => document.querySelector('.explorer-panel').scrollTop > 0);
    const offset = await sidebar.evaluate(node => node.scrollTop);
    assert.equal((await navigation.boundingBox()).y, startY - offset);
    for (const id of ['projectExplorer', 'explorerResults']) {
      assert.equal(await page.locator('#' + id).evaluate(node => getComputedStyle(node).overflowY), 'visible');
    }
    await page.locator('#explorerResults button').last().scrollIntoViewIfNeeded();
    const end = await sidebar.evaluate(node => node.scrollTop);
    assert.ok(end > offset);
    const panels = [page.locator('#explorerResults > li'), page.locator('#dialogueOverview > li')];
    const originals = await Promise.all(panels.map(panel => panel.elementHandles()));
    const labels = await Promise.all(panels.map(panel => panel.allTextContents()));
    const intact = async () => {
      assert.deepEqual(await Promise.all(panels.map(panel => panel.allTextContents())), labels);
      for (const nodes of originals) {
        assert.equal(await page.evaluate(nodes => nodes.every(node => node.isConnected), nodes), true);
        assert.equal(await page.evaluate(nodes => nodes.every((node, i) => node.parentNode.children[i] === node), nodes), true);
      }
    };
    // The browser bridge only holds/releases real task continuations. Assertions
    // run in this measured driver, against actual DOM identities and full rows.
    const begin = () => page.evaluate(`(() => {
      window.__panelTask = {active:true,yields:0,release:null,done:false};
      window._npcAuthoring.refresh({current:()=>window.__panelTask.active,
        yieldTask:()=>new Promise(resolve=>{window.__panelTask.yields++;window.__panelTask.release=resolve})})
        .then(result=>{window.__panelTask.result=result;window.__panelTask.done=true});
    })()`);
    await begin(); let yielded = false;
    while (!await page.evaluate('window.__panelTask.done')) {
      yielded = true;
      await page.waitForFunction('typeof window.__panelTask.release === "function"');
      await intact();
      await page.evaluate('window.__panelTask.release()');
    }
    assert.equal(await sidebar.evaluate(node => node.scrollTop), end);
    assert.equal(yielded, true); assert.equal(await page.evaluate('window.__panelTask.result'), true);
    await intact();
    await begin(); await page.waitForFunction('typeof window.__panelTask.release === "function"');
    await intact();
    await page.evaluate('window.__panelTask.active=false;window.__panelTask.release()');
    await page.waitForFunction('window.__panelTask.done');
    assert.equal(await page.evaluate('window.__panelTask.result'), false); await intact();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('authoring browser: a 1,000-node edit preserves all unchanged creation controls and binds them to the new draft', { timeout: 90000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const { page, errors } = await open(browser);
    const source = JSON.stringify(performanceWorkspace(1000));
    await page.locator('#projectFile').setInputFiles({ name: 'balanced-1000.json', mimeType: 'application/json', buffer: Buffer.from(source) });
    await page.waitForFunction('window._npcProject.projectView()?.semantics.nodes.length===1000 && !window._npcProject.hasUnsavedWork()');
    await ready(page);
    // Exercise both UI and deferred native selection. All published buttons
    // must keep their identity, including repeated targets in graph edges.
    const nodes = (await project(page)).semantics.nodes, samples = [];
    const buttons = await page.evaluateHandle(() => [...document.querySelectorAll('#explorerResults button, #dialogueOverview button')]);
    for (let i = 0; i < 15; i++) {
      const id = nodes[(i * 337 + 78) % nodes.length].id;
      const start = performance.now();
      assert.equal(await page.evaluate(id => window._npcAuthoring.selectEntity(id), id), true);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      samples.push(performance.now() - start);
      assert.equal((await selection(page)).entityId, id);
      const states = await page.evaluate(buttons => buttons.map(button => [button.isConnected, button.dataset.entityId, button.getAttribute('aria-pressed')]), buttons);
      for (const [connected, entity, pressed] of states) {
        assert.equal(connected, true);
        assert.equal(pressed, String(entity === id));
      }
      for (const panel of ['explorerResults', 'dialogueOverview'])
        assert.ok(await page.locator('#' + panel + ' button[aria-pressed=true]').count() > 0);
    }
    await buttons.dispose();
    console.log('1,000-node selection through two frames including Playwright (median ms)', samples.slice(2).sort((a, b) => a - b)[6]);
    const form = page.locator('#authoringCreation');
    const choices = page.locator('[data-service-creation-field="attachment.ownerNodeRef"]');
    assert.equal(await choices.evaluate(input => input.options.length), 1001);
    const original = await form.innerHTML(), controls = await form.locator('input, select, textarea, button').elementHandles();
    const lua = await page.locator('#luaOutput').textContent();
    await page.evaluate(`Blockly.getMainWorkspace().getTopBlocks(false)[0].setFieldValue('Current retained forms', 'TEXT')`);
    await page.waitForFunction('window._npcProject.projectView().semantics.texts.some(row => row.values.en === "Current retained forms")');
    await ready(page);
    assert.equal(await page.evaluate(handles => Array.from(document.querySelectorAll('#authoringCreation input, #authoringCreation select, #authoringCreation textarea, #authoringCreation button'))
      .every((node, index, current) => current.length === handles.length && node === handles[index]), controls), true);
    assert.equal(await form.innerHTML(), original);
    assert.equal(await page.locator('#luaOutput').textContent(), lua.replaceAll('"PERF_NODE_0"', '"Current retained forms"'));
    await page.click('#ribCreate'); await page.click('[data-panel="authoringCreationPanel"]');
    await page.locator('[data-creation-field="npc.name"]').fill('Retained draft input');
    const staged = JSON.parse(await page.locator('#projectJson').evaluate(input => input.value));
    assert.equal(staged.presentation.navigation.creation.npc.name, 'Retained draft input');
    assert.ok(staged.semantics.texts.some(row => row.values.en === 'Current retained forms'));
    assert.equal(staged.preservation.originals[0].source, source);
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getAllBlocks(false).length'), 1999);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('authoring browser: keyboard merchant task, typed references, graph selection and branch correction', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const { page, errors } = await open(browser); await load(page);
    await editField(page, 'TEXT', 'Merchant welcomes you');
    assert.equal(await field(page, 'PROJECT_ID').isDisabled(), true); assert.equal(await field(page, 'MODULE_ID').isDisabled(), true);
    await command(page, 'npc_choice', 'CHOICES'); await editField(page, 'LABEL', 'Buy a laser');
    await command(page, 'npc_sell_item', 'ACTIONS'); await editField(page, 'PRICE', '125');
    await command(page, 'npc_say', 'NO_CREDITS'); await editField(page, 'TEXT', 'Not enough credits');
    const draft = await project(page), root = draft.semantics.nodes.find(node => node.id === draft.semantics.dialogues[0].rootNodeRef);
    const sale = draft.semantics.nodes.find(node => node.entry.action?.kind === 'grant-equipment');
    assert.ok(sale, 'A typed sale, not an opaque fallback, owns the merchant operation');
    assert.equal(sale.entry.action.cost, 125); assert.equal(sale.entry.action.equipment, 'laser');
    const refused = draft.semantics.nodes.find(node => node.id === sale.reactions.find(route => route.code === -1).nodeRef);
    assert.equal(draft.semantics.texts.find(text => text.id === refused.textRef).values.en, 'Not enough credits');
    assert.match(await page.locator('#luaOutput').textContent(), /125/);
    assert.doesNotMatch(await page.locator('#luaOutput').textContent(), /-- ERROR/);
    await page.keyboard.press('Alt+1'); assert.equal((await selection(page)).view, 'dialogue');
    const graph = page.locator('#dialogueOverview > li[data-node-id="' + sale.id + '"]');
    await graph.locator('h3 button').focus(); await page.keyboard.press('Enter');
    await page.waitForFunction(id => window._npcAuthoring.selection().entityId === id, sale.id);
    assert.equal((await selection(page)).blockId, draft.presentation.bindings[sale.id]);
    await page.locator('#authoringShowLogic').focus(); await page.keyboard.press('Enter');
    await page.waitForFunction('window._npcAuthoring.selection().view === "logic"');
    await page.keyboard.press('Control+k'); await page.keyboard.type(root.id);
    await page.locator('#authoringKind').selectOption('node');
    assert.equal(await page.locator('#explorerResults button').count(), 1);
    assert.match(await page.locator('#explorerResults').textContent(), /Merchant welcomes you/);
    await page.locator('#explorerResults button').focus(); await page.keyboard.press('Enter');
    await page.waitForFunction(id => window._npcAuthoring.selection().entityId === id, root.id);
    await page.locator('#authoringReferences').locator('..').locator('summary').focus(); await page.keyboard.press('Enter');
    assert.match(await page.locator('#authoringReferences').textContent(), /choiceRefs/);
    await page.locator('#workspaceTabdialogue').focus(); await page.keyboard.press('End');
    assert.equal(await page.evaluate('document.activeElement.id'), 'workspaceTabtest');
    await page.keyboard.press('Home'); assert.equal(await page.evaluate('document.activeElement.id'), 'workspaceTabdialogue');
    assert.equal(await page.locator('#workspaceTabtest').isDisabled(), false); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('authoring browser: compilation/autosave preserves focused field, active tab, code scroll and view recovery', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const { page, errors } = await open(browser); await load(page);
    await page.locator('#codeTools summary').click();
    await page.locator('#luaOutput').evaluate(node => { node.scrollTop = 120; node.scrollLeft = 30; });
    const before = await page.locator('#luaOutput').evaluate(node => ({ top: node.scrollTop, left: node.scrollLeft })); assert.ok(before.top > 0);
    await field(page, 'TEXT').focus(); await field(page, 'TEXT').fill('Unapplied inspector text');
    await page.evaluate('window._npcAuthoring.refresh(); document.getElementById("scriptName").dispatchEvent(new Event("input", {bubbles:true}))');
    assert.equal(await field(page, 'TEXT').inputValue(), 'Unapplied inspector text');
    assert.equal(await page.evaluate('document.activeElement.dataset.fieldName'), 'TEXT');
    assert.deepEqual(await page.locator('#luaOutput').evaluate(node => ({ top: node.scrollTop, left: node.scrollLeft })), before);
    await field(page, 'TEXT').press('Tab'); await ready(page);
    await page.keyboard.press('Alt+1'); const selected = await selection(page);
    await page.evaluate('document.getElementById("scriptName").dispatchEvent(new Event("input", {bubbles:true}))'); assert.equal((await selection(page)).view, 'dialogue');
    await page.reload(); await ready(page); assert.equal((await selection(page)).view, 'dialogue');
    assert.equal((await selection(page)).entityId, selected.entityId);
    assert.match(await page.locator('#luaOutput').textContent(), /Unapplied inspector text/); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('authoring browser: native SVG bump scheduling uses current roots and disposes only its own hook', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const { page, errors } = await open(browser); await load(page);
    const first = await page.evaluate(`(() => {
      const workspace=Blockly.getMainWorkspace(), root=workspace.getTopBlocks(false)[0];
      window.__bump={root, calls:0, publicMethod:root.bumpNeighbours};
      for(const database of workspace.connectionDBList.filter(Boolean)) {
        const native=database.getNeighbours;
        database.getNeighbours=function(...args) { window.__bump.calls++; return Reflect.apply(native,this,args); };
      }
      root.setFieldValue('Single tree edit','TEXT'); root.bumpNeighbours();
      return {version:Blockly.VERSION, roots:workspace.getTopBlocks(false).length,
        installed:Object.hasOwn(root,'bumpNeighboursInternal'), scheduled:!!root.bumpNeighboursPid};
    })()`);
    assert.deepEqual(first, { version: '10.4.3', roots: 1, installed: true, scheduled: true });
    await page.waitForFunction('window.__bump.root.bumpNeighboursPid===0'); await ready(page);
    assert.deepEqual(await page.evaluate(`({calls:window.__bump.calls,
      sameTimer:window.__bump.publicMethod===window.__bump.root.bumpNeighbours,
      field:window.__bump.root.getFieldValue('TEXT')})`), { calls: 0, sameTimer: true, field: 'Single tree edit' });
    assert.match(await page.locator('#luaOutput').textContent(), /Single tree edit/);
    const second = await page.evaluate(`(() => {
      const workspace=Blockly.getMainWorkspace(), root=window.__bump.root;
      root.bumpNeighbours();
      const other=workspace.newBlock('npc_choice'); other.initSvg(); other.render();
      const connection=root.getInput('CHOICES').connection;
      other.moveBy(connection.x-other.previousConnection.x+1,connection.y-other.previousConnection.y+1);
      window.__bump.other=other; window.__bump.before=other.getRelativeToSurfaceXY();
      return {scheduled:!!root.bumpNeighboursPid, roots:workspace.getTopBlocks(false).length};
    })()`);
    assert.deepEqual(second, { scheduled: true, roots: 2 });
    await page.waitForFunction('window.__bump.root.bumpNeighboursPid===0');
    const bumped = await page.evaluate(`(() => {
      const position=window.__bump.other.getRelativeToSurfaceXY(), before=window.__bump.before;
      const result={queries:window.__bump.calls, moved:position.x!==before.x||position.y!==before.y};
      window.__bump.other.dispose(false); return result;
    })()`);
    assert.ok(bumped.queries > 0); assert.equal(bumped.moved, true); await ready(page);
    assert.doesNotMatch(await page.locator('#luaOutput').textContent(), /-- ERROR/);
    assert.equal(await page.evaluate(`(() => {
      window._npcAuthoring.dispose(); window._npcAuthoring.dispose();
      return Object.hasOwn(window.__bump.root,'bumpNeighboursInternal');
    })()`), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('authoring browser: all six locales, desktop/narrow actions and visible blocking diagnostics', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
      const { page, context, errors } = await open(browser, locale);
      const dictionary = locale === 'en' ? authoringEnglish : authoringTranslations[locale];
      for (const entry of await page.locator('[data-authoring-message]').evaluateAll(nodes => nodes.filter(node => node.id !== 'authoringDiagnosticCount').map(node => [node.dataset.authoringMessage, node.textContent]))) {
        assert.equal(entry[1], dictionary[entry[0]], locale + ': ' + entry[0]);
      }
      for (const width of [1280, 768, 320]) {
        await page.setViewportSize({ width, height: 900 });
        for (const tab of ['File', 'Create', 'Review', 'View', 'Edit']) {
          await page.click('#rib' + tab);
          assert.equal(await page.locator('.ribBar:visible').count(), 1);
          assert.ok(await page.locator('#bar' + tab).isVisible());
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), locale + tab + width);
        }
        // This fixed harness expression runs in Chromium, not the Node driver.
        // It never contains imported/authored project source.
        const layout = await page.evaluate(`(() => ({ viewport: innerWidth, page: document.documentElement.scrollWidth,
          tabs: document.getElementById('workspaceTabs').getBoundingClientRect().toJSON(),
          controls: [...document.querySelectorAll('header button, header select, #workspaceTabs button')].map(node => ({
            name: node.textContent, rect: node.getBoundingClientRect().toJSON(), visible: getComputedStyle(node).visibility,
          })), diagnostic: document.getElementById('authoringDiagnosticPanel').getBoundingClientRect().toJSON() }))()`);
        assert.ok(layout.page <= width, locale + ': horizontal overflow at ' + width);
        assert.ok(layout.tabs.height > 0 && layout.diagnostic.height > 0);
        for (const control of layout.controls) { assert.ok(control.rect.x >= 0 && control.rect.right <= width, control.name); assert.equal(control.visible, 'visible'); }
        await page.keyboard.press('Alt+1'); assert.equal((await selection(page)).view, 'dialogue');
        await page.keyboard.press('Alt+2'); assert.equal((await selection(page)).view, 'logic');
      }
      const draft = await project(page); draft.project.id = 'authoring-broken-' + locale;
      draft.semantics.dialogues[0].namespaceRef = 'missing-namespace';
      await page.locator('#projectFile').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(draft)) });
      await page.waitForFunction('document.getElementById("authoringDiagnostics").textContent.includes("PROJECT_INVALID_REFERENCE")');
      assert.equal(await page.locator('#authoringDiagnosticPanel').isVisible(), true);
      assert.equal(await page.evaluate('window.downloadLua()'), false); assert.deepEqual(errors, []);
      await context.close();
    }
  } finally { await browser.close(); }
});
