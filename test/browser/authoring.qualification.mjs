/** Offline real-browser authoring tasks; no imported Lua, Java or game effect is executed. */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { authoringEnglish } from '../../ui/src/authoringMessages.js';
import { authoringTranslations } from '../../ui/src/authoringTranslations.js';

const editor = new URL('../../ui/index.html', import.meta.url).href;
const blockly = fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url));
const ready = page => page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork() && window._npcAuthoring?.selection().projectId === window._npcProject.project().project.id');
const project = page => page.evaluate('window._npcProject.project()');
const selection = page => page.evaluate('window._npcAuthoring.selection()');
const field = (page, name) => page.locator('#authoringFields [data-field-name="' + name + '"]');
const emptyMerchant = JSON.stringify({ blocks: { languageVersion: 0, blocks: [
  { type: 'npc_greeting', fields: { TEXT: 'Merchant', PROJECT_ID: 'merchant', MODULE_ID: 'main' } },
] } });

async function open(browser, locale = 'en', width = 1280) {
  const context = await browser.newContext({ offline: true, locale, viewport: { width, height: 900 }, acceptDownloads: true });
  await context.addInitScript(locale => localStorage.setItem('starmade-npccreator.locale', locale), locale);
  await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: blockly, contentType: 'application/javascript' }));
  const page = await context.newPage(), errors = [];
  page.on('pageerror', errors.push.bind(errors)); page.on('dialog', dialog => dialog.accept());
  await page.goto(editor); await ready(page); return { page, context, errors };
}
async function load(page, source = emptyMerchant) {
  await page.locator('#projectFile').setInputFiles({ name: 'merchant.json', mimeType: 'application/json', buffer: Buffer.from(source) });
  await page.waitForFunction('window._npcProject.project()?.semantics.texts.some(text => text.values.en === "Merchant") && !window._npcProject.hasUnsavedWork()');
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
    await page.locator('#authoringCommands summary').focus(); await page.keyboard.press('Enter');
  }
  await page.locator('#authoringBlockType').selectOption(type); await page.locator('#authoringPort').selectOption(port);
  await page.locator('#authoringAdd').focus(); await page.keyboard.press('Enter');
  await page.waitForFunction(type => Blockly.getSelected()?.type === type, type); await ready(page);
}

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
