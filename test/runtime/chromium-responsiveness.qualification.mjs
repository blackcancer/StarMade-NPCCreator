/** Chromium editing regression and latency recording on the original balanced workloads. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { PERFORMANCE_TIERS, performanceWorkspace } from '../performance/corpus.mjs';
import { percentile } from '../performance/measure.mjs';

const budgets = JSON.parse(await readFile(new URL('../performance/budgets.json', import.meta.url), 'utf8'));
const editor = new URL('../../ui/index.html', import.meta.url).href;
// Browser-side expressions are fixed, independent of the authored project.
const idle = `!window._npcProject.hasUnsavedWork() && !window._npcPreview.status().pending`;
const settled = `${idle} && !Blockly.getMainWorkspace().getAllBlocks(false).some(block => block.bumpNeighboursPid)`;
const stopObserver = `(async () => {
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const measurement = window.__measurement;
  clearInterval(measurement.timer);
  return { gap: measurement.gap, elapsed: performance.now() - measurement.start, ticks: measurement.ticks };
})()`;

for (const size of PERFORMANCE_TIERS) {
  test(`Chromium balanced/${size} preserves the complete project and measures edit latency`, { timeout: 900000 }, async () => {
    const source = JSON.stringify(performanceWorkspace(size));
    const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
    try {
      const context = await browser.newContext({ offline: true, viewport: { width: 1600, height: 1000 } });
      await context.addInitScript(`localStorage.setItem('starmade-npccreator.locale', 'fr')`);
      const page = await context.newPage();
      page.setDefaultTimeout(60000);
      const errors = [];
      page.on('pageerror', errors.push.bind(errors));
      page.on('dialog', dialog => dialog.accept());
      await page.goto(editor);
      await page.waitForFunction(`window._npcProject?.projectView() && window._npcPreview?.status().completed > 0 && ${idle}`);
      await page.evaluate(`document.getElementById('projectFile').addEventListener('change', event => {
        event.stopImmediatePropagation();
        window.onFileLoad(event).then(accepted => { window.__loaded = { accepted }; }, error => { window.__loaded = { error: error.message }; });
      }, { capture: true, once: true });`);
      await page.locator('#projectFile').setInputFiles({ name: `balanced-${size}.json`, mimeType: 'application/json', buffer: Buffer.from(source) });
      await page.waitForFunction(`window.__loaded && ${settled}`);
      assert.deepEqual(await page.evaluate('window.__loaded'), { accepted: true });
      const readProject = async () => JSON.parse(await page.evaluate('window._npcProject.export()'));
      const initial = await readProject();
      assert.equal(initial.semantics.nodes.length, size);
      assert.equal(initial.semantics.choices.length, size - 1);
      assert.equal(initial.preservation.originals[0].source, source);
      assert.equal(await page.evaluate('Blockly.getMainWorkspace().getAllBlocks(false).length'), 2 * size - 1);
      const dialogue = initial.semantics.dialogues[0];
      const root = initial.semantics.nodes.find(node => node.id === dialogue.rootNodeRef);
      const locale = initial.semantics.dialogueLocale;
      const originalLabel = initial.semantics.texts.find(row => row.id === root.textRef).values[locale];
      const initialLua = await page.locator('#luaOutput').textContent();
      const quotedLabel = JSON.stringify(originalLabel);
      assert.ok(initialLua.includes(quotedLabel));
      const samples = [];
      for (let index = 0; index < budgets.warmups + budgets.samples; index++) {
        const text = `PERF_EDIT_${index}`;
        await page.evaluate(`(() => {
          const now = performance.now();
          const measurement = { start: now, previous: now, gap: 0, ticks: 0, revision: window._npcPreview.status().revision };
          window.__measurement = measurement;
          measurement.timer = setInterval(() => {
            const current = performance.now();
            measurement.gap = Math.max(measurement.gap, current - measurement.previous);
            measurement.previous = current;
            measurement.ticks++;
          }, 10);
          Blockly.getMainWorkspace().getTopBlocks(false)[0].setFieldValue(${JSON.stringify(text)}, 'TEXT');
        })()`);
        await page.waitForFunction(`window._npcPreview.status().revision > window.__measurement.revision && ${settled}`);
        const observation = await page.evaluate(stopObserver);
        assert.ok(observation.ticks > 0, 'A stalled timer cannot report zero latency');
        const actual = await readProject();
        assert.deepEqual(actual.semantics.nodes, initial.semantics.nodes);
        assert.deepEqual(actual.semantics.choices, initial.semantics.choices);
        assert.deepEqual(actual.semantics.texts, initial.semantics.texts.map(row => row.id === root.textRef
          ? { ...row, values: { ...row.values, [locale]: text } } : row));
        assert.equal(actual.preservation.originals[0].source, source);
        assert.equal(await page.evaluate('Blockly.getMainWorkspace().getAllBlocks(false).length'), 2 * size - 1);
        assert.equal(await page.evaluate('document.getElementById("projectJson").value === window._npcProject.export()'), true);
        const lua = await page.locator('#luaOutput').textContent();
        assert.equal(lua, initialLua.replaceAll(quotedLabel, JSON.stringify(text)));
        assert.doesNotMatch(lua, /-- ERREUR|-- ERROR/);
        assert.deepEqual(errors, []);
        samples.push(observation);
      }
      const p95 = percentile(samples.slice(budgets.warmups).map(sample => sample.gap), 0.95);
      console.log(JSON.stringify({ browser: browser.version(), size, topology: 'balanced', p95, samples }));
    } finally { await browser.close(); }
  });
}
