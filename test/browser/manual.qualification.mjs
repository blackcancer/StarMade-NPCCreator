import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';

test('offline manual, illustrated workflows and all block entries in each language', { timeout: 120000 }, async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const errors = [];
  try {
    for (const locale of ['fr','en','de','es','ru','ja']) {
      const page = await browser.newPage({ offline: true, locale, viewport: { width: 1440, height: 900 } });
      page.on('pageerror', errors.push.bind(errors));
      page.setDefaultTimeout(7500);
      await page.addInitScript(locale => localStorage.setItem('starmade-npccreator.locale', locale), locale);
      await page.goto(new URL('../../ui/index.html', import.meta.url).href);
      await page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork() && document.getElementById("luaOutput").dataset.previewState === "current"');
      const draft = await page.evaluate('window._npcProject.export()');
      const lua = await page.locator('#luaOutput').textContent();
      const topic = () => page.locator('#manualContents [aria-current=true]').getAttribute('data-topic');
      await page.locator('#navMap').focus();
      assert.ok(await page.locator('#manualTip').isVisible());
      await page.keyboard.press('F1');
      assert.equal(await topic(), 'map');
      await page.keyboard.press('Escape');
      await page.waitForSelector('#manualDialog', {state:'hidden'});
      assert.equal(await page.evaluate('document.activeElement.id'), 'navMap');
      await page.click('#manualMenu');
      await page.click('#manualOpen');
      assert.equal(await topic(), 'start');
      assert.equal(await page.locator('#manualContents button').count(), 138);
      assert.equal(await page.locator('#manualContents [data-topic^=npc_]').count(), 105);
      assert.deepEqual(await page.evaluate(`(async () => {
        const failures = [];
        let images = 0;
        for (const row of document.querySelectorAll('#manualContents button')) {
          row.click();
          const article = document.getElementById('manualArticle');
          const id = row.dataset.topic;
          if (!row.textContent.trim() || !article.querySelector('h3')?.textContent.trim()
              || (id.startsWith('npc_') && !article.textContent.includes(id))) failures.push(id);
          const img = article.querySelector('img');
          if (!img) continue;
          await img.decode();
          images++;
          if (!img.src.startsWith('data:image/webp') || !img.naturalWidth || article.querySelectorAll('rect').length !== 2 ||
              article.querySelectorAll('figcaption span').length !== 2) failures.push(id);
        }
        return [images,failures];
      })()`), [15,[]]);
      await page.fill('#manualSearch', 'INVALID_PERSISTENCE_SCOPE');
      assert.equal(await topic(), 'recovery');
      await page.fill('#manualSearch', 'npc_quest_reward');
      assert.equal(await topic(), 'npc_quest_reward');
      await page.fill('#manualSearch', '');
      await page.locator('[data-topic=dialog]').click();
      await page.click('.manualImage');
      assert.ok(await page.locator('#manualZoom').isVisible());
      await page.keyboard.press('Escape');
      await page.waitForSelector('#manualZoom', {state:'hidden'});
      assert.ok(await page.locator('#manualDialog').isVisible());
      await page.setViewportSize({width:390,height:820});
      await page.click('#manualNext');
      assert.equal(await topic(), 'story');
      assert.ok(await page.evaluate('document.getElementById("manualReader").scrollWidth <= document.getElementById("manualReader").clientWidth'));
      await page.click('#manualClose');
      assert.equal(await page.evaluate('window._npcProject.export()'), draft);
      assert.equal(await page.locator('#luaOutput').textContent(), lua);
      await page.close();
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('first NPC tutorial reaches a submenu, returns and exports both formats', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ offline: true, locale: 'fr', acceptDownloads: true });
    await page.addInitScript("localStorage.setItem('starmade-npccreator.locale','fr')");
    await page.goto(new URL('../../ui/index.html', import.meta.url).href);
    await page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork()');
    await page.evaluate(`(() => {
      const root = Blockly.getMainWorkspace().getBlocksByType('npc_greeting')[0];
      const choice = root.getInputTargetBlock('CHOICES');
      root.setFieldValue('Bienvenue, {entity} !', 'TEXT');
      choice.setFieldValue('Où suis-je ?', 'LABEL');
      choice.getChildren(false).find(c => c.type === 'npc_say_menu').setFieldValue('Sur la station.', 'TEXT');
    })()`);
    await page.waitForFunction('!window._npcProject.hasUnsavedWork() && document.getElementById("luaOutput").textContent.includes("Bienvenue,")');
    for (const id of ['workspaceTabtest','simulationNew','simulationLoad','simulationStart','simulationPlay']) {
      await page.click('#' + id);
    }
    const choices = page.locator('#simulationChoices button');
    assert.equal(await choices.first().textContent(), 'Où suis-je ?');
    await choices.first().click();
    await page.click('#simulationPlay');
    assert.equal(await choices.last().textContent(), 'Je vois, merci.');
    await choices.last().click();
    await page.click('#simulationPlay');
    assert.equal(await choices.first().textContent(), 'Où suis-je ?');
    for (const [id, suffix] of [['projectExport', '.npc-project.json'], ['getLua', '.lua']]) {
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#' + id)]);
      assert.ok(download.suggestedFilename().endsWith(suffix));
      assert.equal(await download.failure(), null);
    }
  } finally { await browser.close(); }
});
