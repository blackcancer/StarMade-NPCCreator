/** Real offline localized project authoring, preview, package, reload and invalid-draft repair; not live-game acceptance. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright';
// Qualification runs after build: exercise the shipped library as well as the bundled UI, with no TS runtime loader requirement.
import { createLocalizedDialogueSample, createLocalizedDisplaySample } from '../../dist/project/ProjectTextSamples.js';

test('offline central translations keep the UI language separate, export the chosen dialogue locale and repair typed drafts without identity loss', { timeout: 60000 }, async () => {
  let next = 0;
  const project = createLocalizedDialogueSample({ engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'browser-text-' + ++next, 'en');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, locale: 'fr', acceptDownloads: true });
    await context.addInitScript(() => localStorage.setItem('starmade-npccreator.locale', 'fr'));
    await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url)), contentType: 'application/javascript' }));
    const page = await context.newPage(), errors = [];
    page.on('pageerror', errors.push.bind(errors)); page.on('dialog', dialog => dialog.accept());
    await page.goto(new URL('../../ui/index.html', import.meta.url).href);
    await page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork()');
    await page.locator('#projectFile').setInputFiles({ name: 'localized.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
    await page.waitForFunction(id => window._npcProject.project().project.id === id && !window._npcProject.hasUnsavedWork(), project.project.id);
    assert.equal(await page.evaluate('window._npcProject.dialogueId()'), project.semantics.dialogues[0].id);
    assert.equal(await page.locator('#languageSelect').inputValue(), 'fr'); assert.equal(await page.locator('#projectExportLocale').inputValue(), 'en');
    await page.locator('#projectTextsPanel summary').first().click();
    await page.locator('#textEdit-textRef').selectOption(project.semantics.texts[0].id);
    const values = { ...project.semantics.texts[0].values, fr: 'Salut {name}, prêt à 100%.' };
    await page.locator('#textEdit-values').fill(JSON.stringify(values)); await page.locator('#textCheck').click();
    const preview = JSON.parse(await page.locator('#textReport').textContent());
    assert.deepEqual(preview.diagnostics, []); assert.equal(preview.draftTextRef, project.semantics.texts[0].id);
    assert.notEqual(await page.evaluate('window._npcProject.project().semantics.texts[0].values.fr'), values.fr);
    await page.locator('#textApply').click();
    await page.waitForFunction(value => window._npcProject.project().semantics.texts[0].values.fr === value && !window._npcProject.hasUnsavedWork(), values.fr);
    await page.locator('#projectExportLocale').fill('fr'); await page.locator('#projectExportLocale').dispatchEvent('change');
    await page.waitForFunction('window._npcProject.project().semantics.dialogueLocale === "fr" && !window._npcProject.hasUnsavedWork()');
    assert.equal(await page.evaluate('window._npcProject.editable()'), true);
    assert.match(await page.locator('#luaOutput').textContent(), /Salut %s, prêt à 100%%/);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#projectExportPackage').click()]);
    const packed = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(packed.locale, 'fr'); assert.equal(packed.scripts.length, 1); assert.match(packed.scripts[0].lua, /Salut %s/);
    await page.reload();
    await page.waitForFunction('window._npcProject?.project()?.semantics.dialogueLocale === "fr" && !window._npcProject.hasUnsavedWork()');
    await page.locator('#projectTextsPanel summary').first().click();
    assert.equal(await page.locator('#textEdit-textRef').inputValue(), project.semantics.texts[0].id);
    await page.locator('#textEdit-placeholders').fill('[{"name":"name","type":"number"}]'); await page.locator('#textCheck').click();
    assert.match(await page.locator('#textStatus').textContent(), /PROJECT_TEXT_PLACEHOLDER_TYPE/);
    await page.locator('#textApply').click();
    await page.waitForFunction('window._npcProject.project().semantics.texts[0].placeholders[0].type === "number" && !window._npcProject.hasUnsavedWork()');
    assert.equal(await page.evaluate('window._npcProject.editable()'), false); assert.match(await page.locator('#luaOutput').textContent(), /PROJECT_TEXT_PLACEHOLDER_TYPE/);
    await page.locator('#textEdit-placeholders').fill('[{"name":"name","type":"text"}]'); await page.locator('#textApply').click();
    await page.waitForFunction('window._npcProject.project().semantics.texts[0].placeholders[0].type === "text" && window._npcProject.editable() && !window._npcProject.hasUnsavedWork()');
    assert.deepEqual(await page.evaluate('window._npcProject.project().semantics.nodes.map(n=>n.id)'), project.semantics.nodes.map(n => n.id));
    assert.deepEqual(errors, []); await context.close();
  } finally { await browser.close(); }
});

test('offline live display controls follow the chosen authored locale and central edits stay editable after reload', { timeout: 60000 }, async () => {
  let next = 0;
  const project = createLocalizedDisplaySample({ engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'browser-balance-' + ++next, 'en');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, locale: 'fr' });
    await context.addInitScript(() => localStorage.setItem('starmade-npccreator.locale', 'fr'));
    await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url)), contentType: 'application/javascript' }));
    const page = await context.newPage(), errors = [];
    page.on('pageerror', errors.push.bind(errors)); page.on('dialog', dialog => dialog.accept());
    await page.goto(new URL('../../ui/index.html', import.meta.url).href);
    await page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork()');
    await page.locator('#projectFile').setInputFiles({ name: 'balance.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
    await page.waitForFunction(id => window._npcProject.project().project.id === id && !window._npcProject.hasUnsavedWork(), project.project.id);
    await page.locator('#projectExportLocale').fill('ja'); await page.locator('#projectExportLocale').dispatchEvent('change');
    await page.waitForFunction('window._npcProject.project().semantics.dialogueLocale === "ja" && window._npcProject.editable() && !window._npcProject.hasUnsavedWork()');
    assert.equal(await page.locator('#languageSelect').inputValue(), 'fr');
    assert.match(await page.locator('#luaOutput').textContent(), /残高を確認中…/);
    assert.match(await page.locator('#luaOutput').textContent(), /続ける/);
    await page.locator('#projectTextsPanel summary').first().click();
    await page.locator('#textEdit-textRef').selectOption(project.semantics.texts[2].id);
    const values = { ...project.semantics.texts[2].values, ja: '口座の残高を確認中…' };
    await page.locator('#textEdit-values').fill(JSON.stringify(values)); await page.locator('#textApply').click();
    await page.waitForFunction(value => window._npcProject.project().semantics.texts[2].values.ja === value && window._npcProject.editable() && !window._npcProject.hasUnsavedWork(), values.ja);
    assert.match(await page.locator('#luaOutput').textContent(), /口座の残高を確認中…/);
    await page.reload();
    await page.waitForFunction('window._npcProject?.project()?.semantics.dialogueLocale === "ja" && window._npcProject.editable() && !window._npcProject.hasUnsavedWork()');
    assert.equal(await page.evaluate('window._npcProject.project().semantics.texts[2].values.ja'), values.ja);
    assert.deepEqual(await page.evaluate('window._npcProject.project().semantics.nodes.map(node=>node.id)'), project.semantics.nodes.map(node => node.id));
    assert.deepEqual(errors, []); await context.close();
  } finally { await browser.close(); }
});
