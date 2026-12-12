import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';

test('workspace preferences survive reload without changing the saved project or generated Lua', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', errors.push.bind(errors));
    await page.goto(new URL('../../ui/index.html', import.meta.url).href);
    const ready = () => page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork() && document.getElementById("luaOutput").dataset.previewState === "current"');
    await ready();
    const lua = await page.locator('#luaOutput').textContent();
    const snapshot = await page.evaluate('window._npcProject.export()');
    const width = async () => (await page.locator('#blocklyDiv').boundingBox()).width;
    const initial = await width();
    await page.click('#layoutFocus'); assert.ok(await width() > initial);
    await page.keyboard.press('Escape');
    const grip = await page.locator('#split-left').boundingBox();
    await page.mouse.move(grip.x + 2, grip.y + 10); await page.mouse.down();
    await page.mouse.move(grip.x + 52, grip.y + 10); await page.mouse.up();
    assert.equal(await width(), initial - 50);
    await page.click('#layoutOpen');
    await page.selectOption('#layout-theme', 'light'); await page.selectOption('#layout-density', 'compactMode');
    const blockSize = () => page.locator('#blocklyDiv .blocklyBlockCanvas .blocklyText').first().evaluate(node => parseFloat(getComputedStyle(node).fontSize));
    const previousSize = await blockSize();
    await page.locator('#layout-blockFont').press('ArrowRight');
    assert.ok(await blockSize() > previousSize);
    await page.fill('#layoutName', 'Editing'); await page.click('#layoutSave');
    await page.click('#layoutSide');
    const next = page.waitForEvent('popup'); await page.click('#detachLua'); const popup = await next;
    assert.equal(await popup.locator('pre').textContent(), lua);
    assert.equal(await page.evaluate('window._npcProject.export()'), snapshot);
    await page.reload(); await ready();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    assert.equal(await page.locator('#luaOutput').textContent(), lua);
    await page.click('#layoutOpen'); await page.click('#layoutReset'); await page.click('#layoutLoad');
    assert.equal(await page.locator('#layout-left').inputValue(), '270');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
