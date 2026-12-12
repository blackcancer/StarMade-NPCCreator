/** Real offline catalogue/backup UI; synthetic authorized config, not native game acceptance. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright';

test('offline private catalogue: import, literal mod ID, reload, consent, backup restore without self-granted trust', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, locale: 'fr', acceptDownloads: true });
    await context.addInitScript(() => localStorage.setItem('starmade-npccreator.locale', 'fr'));
    const page = await context.newPage(), errors = [];
    page.on('pageerror', errors.push.bind(errors));
    const privateExportPrompt = 'Cette sauvegarde contient des données dérivées';
    let allowExport = false;
    page.on('dialog', async dialog => {
      if (dialog.message().startsWith(privateExportPrompt) && !allowExport) await dialog.dismiss();
      else await dialog.accept();
    });
    await page.goto(new URL('../../ui/index.html', import.meta.url).href);
    await page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork()');
    await page.click('#ribCreate'); await page.click('[data-panel="projectCatalogPanel"]');
    await page.locator('#projectCatalogPanel details summary').click();
    for (const [key, value] of Object.entries({ id: 'private-catalog', resourceId: 'private-resource', path: 'private/catalog.json', name: 'Catalogue mod de test', build: 'synthetic-mod#1' })) {
      await page.locator('#catalogImport-' + key).fill(value);
    }
    const config = '\uFEFF<Config><Element><Block type="MOD_ORE" name="Minerai local"><Volume>0.25</Volume><Mass>0.5</Mass><Price>25</Price><Deprecated>false</Deprecated><InShop>true</InShop></Block></Element></Config>';
    await page.locator('#catalogConfig').setInputFiles({ name: 'BlockConfig.xml', mimeType: 'text/xml', buffer: Buffer.from(config) });
    await page.locator('#catalogTypes').setInputFiles({ name: 'BlockTypes.properties', mimeType: 'text/plain', buffer: Buffer.from('MOD_ORE=30001\nREMOVED=30002') });
    await page.locator('#catalogSetTarget').check(); await page.locator('#catalogImport').click();
    await page.waitForFunction('window._npcProject.project().semantics.catalogs.length === 1 && !window._npcProject.hasUnsavedWork()');
    await page.locator('#catalogChoice').selectOption('private-catalog');
    await page.locator('#catalogQuery').fill('30001');
    const item = page.locator('[data-catalog-item="30001"]');
    await item.click(); assert.equal(await page.locator('#catalogSelectedId').inputValue(), '30001');
    await page.locator('#catalogQuantity').fill('4');
    assert.match(await page.locator('#catalogTotals').textContent(), /Prix.*100 cr.*Masse.*2 t.*Volume.*1 m³/s);
    await page.locator('#catalogResults input[type=checkbox]').check();
    await page.locator('#catalogFavorites').check();
    await page.locator('#catalogQuery').fill('');
    await page.waitForFunction('document.querySelector("#catalogResults p")?.textContent.endsWith(" 1")');
    assert.equal(await page.locator('#catalogResults button').count(), 1);
    assert.match(await page.locator('#catalogStatus').textContent(), /Vérifié par rapport/);
    assert.equal(await page.locator('#catalogProvenance').evaluate(node => getComputedStyle(node).whiteSpace), 'pre-wrap');
    assert.equal(await page.locator('#catalogProvenance').evaluate(node => node.scrollWidth <= node.clientWidth), true, 'full provenance remains inside the inspector');
    assert.equal(await page.evaluate('window._npcProject.project().semantics.targets.engine'), 'synthetic-mod#1');
    assert.doesNotMatch(await page.locator('#luaOutput').textContent(), /-- ERREUR|-- ERROR/);
    await page.reload();
    await page.waitForFunction('window._npcProject?.project()?.semantics.catalogs.length === 1 && !window._npcProject.hasUnsavedWork()');
    await page.click('#ribCreate'); await page.click('[data-panel="projectCatalogPanel"]');
    await page.locator('#catalogChoice').selectOption('private-catalog'); await page.locator('#catalogQuery').fill('30001');
    await item.click(); assert.equal(await page.locator('#catalogSelectedId').inputValue(), '30001');
    const downloads = [];
    page.on('download', downloads.push.bind(downloads));
    const rejected = page.waitForEvent('dialog'); await page.locator('#projectExport').click(); await rejected;
    assert.equal(downloads.length, 0);
    allowExport = true;
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#projectExport').click()]);
    const contents = await readFile(await download.path(), 'utf8'), backup = JSON.parse(contents);
    assert.match(download.suggestedFilename(), /\.npc-backup\.json$/);
    assert.equal(backup.format, 'npc-project-backup'); assert.equal(backup.entries.length, 1);
    assert.equal(JSON.parse(backup.document).semantics.resources[0].private, true);
    assert.equal(Buffer.from(backup.entries[0].content, 'base64').toString('utf8').includes('<Config>'), false);
    const fresh = await browser.newContext({ offline: true, locale: 'fr', acceptDownloads: true });
    await fresh.addInitScript(() => localStorage.setItem('starmade-npccreator.locale', 'fr'));
    const restored = await fresh.newPage(); restored.on('pageerror', errors.push.bind(errors)); restored.on('dialog', dialog => dialog.accept());
    await restored.goto(new URL('../../ui/index.html', import.meta.url).href);
    await restored.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork()');
    await restored.locator('#projectFile').setInputFiles({ name: 'private.npc-backup.json', mimeType: 'application/json', buffer: Buffer.from(contents) });
    await restored.waitForFunction('window._npcProject.project().semantics.catalogs.length === 1 && !window._npcProject.hasUnsavedWork()');
    await restored.click('#ribCreate'); await restored.click('[data-panel="projectCatalogPanel"]');
    await restored.locator('#catalogChoice').selectOption('private-catalog'); await restored.locator('#catalogQuery').fill('30001');
    const restoredItem = restored.locator('[data-catalog-item="30001"]'); await restoredItem.waitFor();
    assert.equal(await restoredItem.isDisabled(), true);
    assert.match(await restored.locator('#catalogStatus').textContent(), /non vérifiées indépendamment/);
    assert.deepEqual(errors, []);
    await fresh.close(); await context.close();
  } finally { await browser.close(); }
});
