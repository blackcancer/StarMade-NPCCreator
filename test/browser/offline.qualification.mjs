/** Real offline file:// distribution: no route supplying missing dependencies. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { compileProjectDialogue, loadNpcProject } from '../../dist/project/NpcProject.js';

const editor = new URL('../../ui/index.html', import.meta.url).href;
const ready = page => page.waitForFunction('window._npcProject?.project() && window._npcPreview?.status().completed > 0 && !window._npcPreview.status().pending');

async function download(page, selector) {
  const waiting = page.waitForEvent('download'); await page.locator(selector).click();
  return readFile(await (await waiting).path(), 'utf8');
}

test('fresh offline distribution opens, edits and exports with native Workers or without Workers/storage', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    for (const mode of ['native', 'fallback']) {
      const context = await browser.newContext({ offline: true, acceptDownloads: true });
      if (mode === 'fallback') await context.addInitScript('window.Worker=undefined; Object.defineProperty(window,"indexedDB",{value:undefined});');
      const page = await context.newPage(), errors = [], remote = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', request => { if (/^https?:/.test(request.url())) remote.push(request.url()); });
      page.on('dialog', dialog => dialog.accept());
      await page.goto(editor); await ready(page);
      assert.equal(await page.evaluate('Blockly.VERSION'), '10.4.3');
      assert.equal(await page.evaluate('Blockly.getMainWorkspace().options.pathToMedia'), './assets/blockly/');
      assert.equal(await page.evaluate('window._npcPreview.mode()'), mode === 'native' ? 'worker' : 'fallback');
      await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_greeting",false)[0].setFieldValue("Offline qualified edit", "TEXT")');
      await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("Offline qualified edit")');
      await ready(page);
      const exported = await download(page, '#projectExport');
      const admitted = loadNpcProject(exported); assert.ok(admitted.project, JSON.stringify(admitted.diagnostics));
      const expected = compileProjectDialogue(admitted.project, admitted.project.semantics.dialogues[0].id);
      assert.ok(expected.lua); assert.deepEqual(expected.diagnostics, []);
      assert.equal(await download(page, '[onclick="downloadLua()"]'), expected.lua);
      assert.equal(await page.locator('#luaOutput').textContent(), expected.lua);
      if (mode === 'fallback') {
        assert.equal(await page.evaluate('window._npcProject.hasUnsavedWork()'), true);
        assert.match(await page.locator('#projectStatus').textContent(), /PROJECT_STORAGE_UNAVAILABLE/);
      } else {
        await page.waitForFunction('!window._npcProject.hasUnsavedWork()');
        const projectId = admitted.project.project.id;
        await page.reload(); await ready(page);
        assert.equal(await page.evaluate('window._npcProject.project().project.id'), projectId);
        assert.match(await page.locator('#luaOutput').textContent(), /Offline qualified edit/);
      }
      assert.deepEqual(remote, [], 'No intercepted CDN, font, image or media request may supply a dependency');
      assert.deepEqual(errors, []);
      // Positive controls prove the dependency/error observers are active.
      await page.evaluate(() => fetch('https://offline-probe.invalid/observer-control').catch(() => null));
      assert.deepEqual(remote, ['https://offline-probe.invalid/observer-control']);
      const errorControl = page.waitForEvent('pageerror');
      await page.evaluate(() => { setTimeout(() => { throw new Error('OFFLINE_ERROR_OBSERVER_CONTROL'); }, 0); });
      assert.match((await errorControl).message, /OFFLINE_ERROR_OBSERVER_CONTROL/);
      assert.deepEqual(errors, ['OFFLINE_ERROR_OBSERVER_CONTROL']);
      await page.evaluate(() => alert('Offline dialog observer control'));
      await context.close();
    }
  } finally { await browser.close(); }
});
