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
    const icons = page.locator('.blocklyTreeIcon svg.glyph');
    assert.equal(await icons.count(), 17);
    assert.ok(await page.evaluate(`Array.from(document.querySelectorAll('.blocklyTreeIcon use')).every(
      icon => getComputedStyle(icon).visibility === 'visible' && icon.getBBox().width > 0)`));
    const colors = await page.evaluate(`Array.from(document.querySelectorAll('.blocklyTreeRow'), row => [
      getComputedStyle(row).borderLeftColor, getComputedStyle(row.querySelector('use')).stroke])`);
    assert.ok(colors.every(([border, stroke]) => border === stroke));
    assert.equal(new Set(colors.map(([border]) => border)).size, 5);
    const category = page.locator('.blocklyTreeRow').first();
    await category.click();
    assert.ok(await page.locator('.blocklyFlyout [data-icon="greeting"] use[href="#icon-greeting"]').first().isVisible());
    const size = async () => {
      const {width,height} = await page.locator('.blocklyFlyout [data-icon="greeting"]').first().boundingBox();
      return [width,height];
    };
    const standard = await size();
    assert.ok(standard[0] > 0 && standard[1] > 0);
    await category.click();
    for (const scale of [0.3,3,0.9]) {
      await page.evaluate(value => Blockly.getMainWorkspace().setScale(value),scale);
      assert.equal(await page.evaluate('Blockly.getMainWorkspace().scale'),scale);
      await category.click();
      assert.deepEqual(await size(),standard);
      await category.click();
    }
    assert.deepEqual(await page.evaluate(`(() => {
      const workspace = Blockly.getMainWorkspace(), missing = [];
      const types = Object.keys(Blockly.Blocks).filter(type => type.startsWith('npc_'));
      Blockly.Events.disable();
      try {
        for (const type of types) {
          const block = workspace.newBlock(type);
          try {
            block.initSvg();
            block.render();
            const root = block.getSvgRoot(), symbol = root.querySelector('svg.glyph use');
            if (!symbol?.getBBox().width || symbol.getAttribute('href') !== '#icon-' + root.dataset.icon) missing.push(type);
          } finally { block.dispose(false); }
        }
      } finally { Blockly.Events.enable(); }
      return [types.length, missing];
    })()`), [105, []]);
    const canvasHeight = async () => (await page.locator('#blocklyDiv').boundingBox()).height;
    const expanded = await canvasHeight();
    await page.click('#ribFold');
    assert.ok(await canvasHeight() > expanded);
    await page.click('#ribEdit');
    assert.equal(await canvasHeight(), expanded);
    await page.click('#toggleBlocks');
    assert.equal(await page.locator('.blocklyToolboxDiv').isVisible(), false);
    await page.click('#toggleBlocks');
    assert.equal(await page.locator('.blocklyToolboxDiv').isVisible(), true);
    const lua = await page.locator('#luaOutput').textContent();
    await page.click('#ribFile'); await page.click("#homeTitle"); await page.waitForSelector("#homeCards button");
    await page.fill("#homeName", "Offline save"); await page.click("#homePin");
    await page.waitForFunction(() => document.getElementById("homeVersions").textContent.includes("Offline save"));
    await page.click("#homeCompare"); assert.equal(await page.locator("#homeReport").textContent(), "[]");
    await page.keyboard.press("Escape");
    await page.keyboard.press('Control+Shift+p');
    await page.fill('#commandSearch', 'type:node');
    await page.locator('#commandList button').first().click();
    await page.click('#ribReview'); await page.click('#bridgeTitle');
    await page.setInputFiles('#bridgeProfile', { name: 'local.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 'npc-server-profile', version: 1, build: 'test',
        blockConfigSha256: 'a'.repeat(64), blockTypesSha256: 'b'.repeat(64), ids: [5], sample: null,
        structures: [{ id: 'Grid', cells: [[1,2,3,5,true,true]] }] })) });
    await page.waitForFunction('document.getElementById("bridgePoint").options.length === 1');
    assert.equal(await page.locator('#bridgePoint').textContent(), '1, 2, 3 · #5 ●');
    await page.click('#bridgeLocate');
    assert.ok((await page.locator('#bridgeLua').textContent()).length, await page.locator('#bridgeResult').textContent());
    await page.click('#bridgePlan');
    await page.waitForFunction('document.getElementById("bridgeResult").textContent.includes("npc-deployment-plan")');
    const report = JSON.parse(await page.locator('#bridgeResult').textContent());
    assert.equal(report.deployed, false); assert.ok(report.warnings.includes('BUILD_MISMATCH'));
    await page.keyboard.press('Escape');
    await page.click('#ribEdit'); await page.click('#navMap');
    await page.waitForFunction('document.getElementById("navCanvas").getContext("2d").getImageData(0,0,240,144).data.some(value=>value)');
    const frame = await page.locator('#mapPanel').boundingBox();
    assert.ok(frame.width <= 250 && frame.height <= 212);
    const map = page.locator('#navCanvas'), mini = await map.boundingBox();
    const scale = await page.evaluate('Blockly.getMainWorkspace().scale');
    await page.click('#mapExpand');
    const expandedMap = await map.boundingBox();
    assert.ok(expandedMap.width > mini.width && expandedMap.height > mini.height);
    const corner = await page.evaluate(([x, y]) => document.elementFromPoint(x, y).id, [expandedMap.x + 5, expandedMap.y + 10]);
    assert.equal(corner, 'navCanvas');
    const m = await page.evaluate('Blockly.getMainWorkspace().getMetrics()');
    const target = await page.evaluate(`(() => {
      const choice = Blockly.getMainWorkspace().getBlocksByType('npc_choice', false)[0];
      return { ...choice.getRelativeToSurfaceXY(), id: choice.id, label: choice.getFieldValue('LABEL') };
    })()`);
    const r = Math.min((expandedMap.width - 16) / m.contentWidth, (expandedMap.height - 16) / m.contentHeight);
    const position = {
      x: expandedMap.width / 2 + ((target.x + 12) * scale - m.contentLeft - m.contentWidth / 2) * r,
      y: expandedMap.height / 2 + ((target.y + 10) * scale - m.contentTop - m.contentHeight / 2) * r
    };
    await map.hover({ position });
    assert.equal(await page.locator('#mapCaption').textContent(), target.label);
    await map.click({ position });
    await page.waitForFunction(id => window._npcAuthoring.selection().blockId === id, target.id);
    await page.mouse.wheel(0, -100);
    await page.waitForFunction(() => document.getElementById('mapFit').textContent === '140%');
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().scale'), scale);
    const beforeDrag = await page.evaluate('Blockly.getMainWorkspace().scrollY');
    await page.mouse.down(); await page.mouse.move(expandedMap.x + position.x, expandedMap.y + position.y + 35); await page.mouse.up();
    assert.notEqual(await page.evaluate('Blockly.getMainWorkspace().scrollY'), beforeDrag);
    await page.click('#mapFit'); await page.click('#mapExpand');
    await page.click('#navFit'); await page.click('#ribEdit'); await page.click('#navMap');
    await page.click('#navStar'); await page.click('#navPlaces summary');
    assert.equal(await page.locator('#navMarks option').count(), 1);
    await page.fill('#navName', 'Saved view'); await page.click('#navMark');
    await page.click('#navJump');
    await page.click('#navPlaces summary');
    await page.click('#ribEdit'); await page.click('[data-panel="groupPanel"]');
    await page.click('[data-group="groupToggle"]');
    assert.equal(await page.locator('#groupCount').textContent(), '1');
    await page.fill('#groupName', 'Intro'); await page.click('[data-group="groupZone"]');
    await page.click('[data-group="groupClear"]');
    assert.equal(await page.locator('#blocklyDiv .npcGroup').count(), 1);
    await page.click('[data-group="groupRemove"]');
    await page.locator('#groupPanel summary').click();
    await page.click('#ribCreate'); await page.click('[data-panel="authoringCommands"]');
    await page.fill('#toolFind', 'parler');
    await page.selectOption('#authoringBlockType', 'npc_say');
    await page.click('#toolStars');
    assert.equal(await page.locator('#toolStars').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getToolboxCategoryCallback("toolStars")()[0].type'), 'npc_say');
    await page.click('#workspaceTabdialogue'); await page.click('#storyGraph');
    assert.ok(await page.locator('#storyBoard article').count() > 0);
    await page.click('#storyRoutes');
    assert.ok(await page.locator('#storyBoard .route').count() > 0);
    await page.fill('#storyNote', 'author note'); await page.click('#storyGraph');
    await page.click('#workspaceTablogic');
    await page.click('#ribCreate'); await page.click('[data-panel="wizardPanel"]');
    await page.fill('#wizard-name', 'Test NPC');
    await page.fill('#wizard-projectId', 'test_qol');
    await page.fill('#wizard-moduleId', 'guide');
    await page.selectOption('#wizard-role', 'wizardGuide');
    await page.click('#wizardReview');
    assert.match(await page.locator('#wizardReport').textContent(), /Test NPC/);
    await page.fill('#wizard-name', 'Modified'); assert.equal(await page.locator('#wizardApply').isDisabled(), true);
    await page.locator('#wizardPanel summary').click();
    await page.click('#ribReview'); await page.click('#gridTitle');
    await page.fill('#gridLocales', 'en,fr'); await page.click('#gridLoad');
    assert.equal(await page.locator('#gridTable tr').first().locator('td').count(), 3);
    await page.click('#gridPreview');
    await page.keyboard.press('Escape');
    await page.click('#ribReview'); await page.click('[data-panel="healthPanel"]'); await page.click('#healthCheck');
    assert.match(await page.locator('#healthStatus').textContent(), /Error 0/);
    const snapshot = await page.evaluate('window._npcProject.export()');
    const width = async () => (await page.locator('#blocklyDiv').boundingBox()).width;
    const initial = await width();
    await page.click('#ribView'); await page.click('#layoutFocus'); assert.ok(await width() > initial);
    await page.keyboard.press('Escape');
    const left = page.locator('#split-left'), right = page.locator('#split-right');
    const grip = await left.boundingBox();
    await page.locator('.explorer-panel').evaluate(panel => { panel.scrollTop = panel.scrollHeight; });
    assert.deepEqual(await left.boundingBox(), grip);
    await left.hover();
    await right.hover();
    const dragRight = async delta => {
      const box = await right.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + delta, box.y + box.height / 2);
      assert.equal(await right.evaluate(node => node.classList.contains('dragging')), true);
      await page.mouse.up();
    };
    await dragRight(-17);
    assert.equal(await width(), initial - 17);
    await right.press('ArrowRight');
    assert.equal(await width(), initial - 16);
    await right.dblclick(); assert.equal(await width(), initial);
    const scrollHandle = page.locator('.blocklyScrollbarVertical .blocklyScrollbarHandle:visible').last();
    await scrollHandle.hover();
    const thumb = () => page.locator('.output-panel').evaluate(node => getComputedStyle(node, '::-webkit-scrollbar-thumb').backgroundColor);
    const dark = await thumb();
    await left.hover();
    assert.equal(await scrollHandle.evaluate(node => getComputedStyle(node).fill), dark);
    assert.equal(await page.locator('#barView input[type=range]').count(), 0);
    await page.mouse.move(grip.x + 2, grip.y + 10); await page.mouse.down();
    await page.mouse.move(grip.x + 52, grip.y + 10); await page.mouse.up();
    assert.equal(await width(), initial - 50);
    await page.click('#ribView'); await page.click('#layoutOpen');
    await page.selectOption('#layout-theme', 'light'); await page.selectOption('#layout-density', 'compactMode');
    assert.notEqual(await thumb(), dark);
    assert.equal(await scrollHandle.evaluate(node => getComputedStyle(node).fill), await thumb());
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
    await page.click('#ribView'); await page.click('#layoutOpen'); await page.click('#layoutReset'); await page.click('#layoutLoad');
    assert.equal(await left.getAttribute('aria-valuenow'), '270');
    await page.keyboard.press('Escape');
    await dragRight(-23);
    await page.reload(); await ready();
    assert.equal(await right.getAttribute('aria-valuenow'), '363');
    assert.equal(await page.locator('.output-panel').evaluate(node => node.offsetWidth), 363);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
