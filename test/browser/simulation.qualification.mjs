/** Real offline Chromium interaction, independent payment/identity assertions and stale-report counter-test. */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { simulationEnglish, simulationMessage } from '../../ui/src/simulationMessages.js';

const editor = new URL('../../ui/index.html', import.meta.url).href;
const blockly = fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url));
const payment = {
  type: 'npc_give_credits', fields: { AMOUNT: -25 }, extraState: { resultCodes: [0, -1] },
  inputs: {
    SUCCESS: { block: { type: 'npc_say', fields: { TEXT: 'Paid' } } },
    FAIL: { block: { type: 'npc_say', fields: { TEXT: 'Poor' } } },
  },
};
const source = JSON.stringify({ blocks: { languageVersion: 0, blocks: [{
  type: 'npc_greeting', fields: { TEXT: 'Simulation merchant', PROJECT_ID: 'sim_browser', MODULE_ID: 'main' },
  inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Pay 25' }, inputs: { ACTIONS: { block: payment } } } } },
}] } });

test('simulation browser: two players, fixture replay, source link, draft preservation and six localized layouts', { timeout: 120000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
      const context = await browser.newContext({ offline: true, locale, viewport: { width: 768, height: 1000 }, acceptDownloads: true });
      await context.addInitScript(locale => localStorage.setItem('starmade-npccreator.locale', locale), locale);
      await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: blockly, contentType: 'application/javascript' }));
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(String(error))); page.on('dialog', dialog => dialog.accept());
      await page.goto(editor);
      await page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork()');
      await page.locator('#projectFile').setInputFiles({ name: 'simulation.json', mimeType: 'application/json', buffer: Buffer.from(source) });
      await page.waitForFunction('window._npcProject.project().semantics.texts.some(t=>Object.values(t.values).includes("Simulation merchant")) && !window._npcProject.hasUnsavedWork()');
      await page.locator('#workspaceTabtest').click(); await page.locator('#simulationNew').click();
      await page.waitForFunction('window._npcSimulation.report() !== null');
      for (const [key, value] of Object.entries(simulationEnglish)) {
        const nodes = page.locator('[data-simulation-message="' + key + '"]');
        if (await nodes.count()) assert.equal(await nodes.first().textContent(), simulationMessage(key, locale), value);
      }
      for (const actor of ['alice', 'bob']) {
        await page.locator('#simulationActor').selectOption(actor); await page.locator('#simulationStart').click(); await page.locator('#simulationPlay').click();
        assert.equal(await page.locator('#simulationChoices button').count(), 1);
        await page.locator('#simulationChoices button').click(); await page.locator('#simulationPlay').click();
      }
      const balances = await page.evaluate('window._npcSimulation.report().inspection.ports.players.map(p=>p.credits)');
      assert.deepEqual(balances, [75, 75]); assert.equal(await page.evaluate('window._npcSimulation.report().nativeQualified'), false);
      await page.locator('#simulationRecord').click();
      await page.locator('#simulationRun').click();
      assert.deepEqual(await page.evaluate('window._npcSimulation.report().inspection.ports.players.map(p=>p.credits)'), [75, 75]);
      assert.ok(await page.locator('#simulationTrace li').count() > 0);
      assert.equal(await page.locator('#simulationReport').getAttribute('data-stale'), 'false');
      await page.locator('#simulationDefinition summary').click();
      const fixture = JSON.parse(await page.locator('#simulationFixture').inputValue());
      fixture.expected = [{ kind: 'credits', actor: 'alice', value: 75 }, { kind: 'credits', actor: 'bob', value: 75 }];
      await page.locator('#simulationFixture').fill(JSON.stringify(fixture)); await page.locator('#simulationLoad').click(); await page.locator('#simulationRun').click();
      assert.equal(await page.evaluate('window._npcSimulation.report().verdict'), 'passed');
      await page.locator('#simulationSave').click();
      await page.waitForFunction('window._npcProject.project().semantics.scenarios.length === 1 && !window._npcProject.hasUnsavedWork()');
      assert.equal(await page.locator('#simulationReport').getAttribute('data-stale'), 'true');
      await page.locator('#simulationLoad').click(); await page.locator('#simulationRun').click();
      const download = page.waitForEvent('download'); await page.locator('#simulationExport').click(); assert.match((await download).suggestedFilename(), /\.simulation\.json$/);
      await page.locator('#simulationTrace button').first().click();
      await page.waitForFunction('window._npcAuthoring.selection().view === "logic"');
      assert.ok(await page.evaluate('window._npcAuthoring.selection().entityId !== null'));
      await page.locator('#workspaceTabtest').click();
      await page.locator('#projectControls summary[data-project-message="inspect"]').click();
      await page.locator('#projectJson').fill('unapplied project draft');
      assert.equal(await page.locator('#simulationPlay').isDisabled(), true);
      assert.equal(await page.locator('#simulationReport').getAttribute('data-stale'), 'true');
      assert.equal(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
      assert.deepEqual(errors, []); await context.close();
    }
  } finally { await browser.close(); }
});
