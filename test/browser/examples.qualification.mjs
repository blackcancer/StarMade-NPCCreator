import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';

test('offline file tools, editable projects, saved scenario playback and status distribution', {timeout:420000}, async () => {
  const browser = await chromium.launch({args:['--no-sandbox']});
  try {
    const page = await browser.newPage({offline:true,locale:'fr',viewport:{width:1600,height:940}});
    const errors = [];
    page.on('pageerror',errors.push.bind(errors));
    page.on('dialog',dialog=>dialog.accept());
    page.setDefaultTimeout(60000);
    await page.goto(new URL('../../ui/index.html',import.meta.url).href);
    const ready = 'window._npcProject?.project() && !window._npcProject.hasUnsavedWork() && document.getElementById("luaOutput").dataset.previewState === "current"';
    await page.waitForFunction(ready);
    await page.click('#ribFile');
    for (const id of ['fileImport','fileExport','fileClear','fileLoad','fileCopy']) {
      const icon = page.locator('#'+id+' svg');
      assert.ok(await icon.isVisible());
      assert.ok(await icon.evaluate(svg=>svg.getBBox().width>0));
    }
    const keys = await page.locator('#exampleSelect optgroup:not(:first-child) option').evaluateAll(rows=>rows.map(row=>row.value));
    assert.equal(keys.length,24);
    await page.click('#homeTitle');
    await page.fill('#homeDescription','Orion test');
    await page.click('#homeDescribe');
    await page.waitForFunction('window._npcProject.project().presentation.navigation.description === "Orion test"');
    await page.click('#homeDialog form button');
    await page.waitForFunction(ready);
    const before = await page.textContent('#luaOutput');
    await page.click('#ribCreate');
    await page.click('#toolNote');
    await page.waitForFunction('Blockly.getMainWorkspace().getTopComments().length===1');
    await page.evaluate('Blockly.getMainWorkspace().getTopComments()[0].setContent("Orion memo")');
    const savedNote = 'Object.values(window._npcProject.project().presentation.workspaces).some(state=>state.npcnotes?.[0]?.text==="Orion memo")';
    await page.waitForFunction(ready+' && '+savedNote);
    assert.equal(await page.textContent('#luaOutput'),before);
    await page.reload();
    await page.waitForFunction(ready+' && '+savedNote);
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getTopComments()[0].getContent()'),'Orion memo');
    let count = 0;
    for (const key of keys) {
      const old = await page.evaluate('window._npcProject.project().project.id');
      await page.click('#ribFile');
      await page.selectOption('#exampleSelect',key);
      await page.click('#fileLoad');
      await page.waitForFunction(ready+' && window._npcProject.project().project.id !== '+JSON.stringify(old));
      assert.ok(await page.evaluate('window._npcProject.editable()'),key);
      assert.match(await page.textContent('#luaOutput'),/function create\(/);
      if (['cordon','tug','debt'].includes(key)) {
        assert.ok(await page.evaluate('Blockly.getMainWorkspace().getAllBlocks(false).length >= 200'));
        assert.equal(await page.evaluate('Blockly.getMainWorkspace().getTopComments().length'),1);
      }
      if (['senate','tides','choir','archiveRun','glass','derby'].includes(key)) {
        assert.equal(await page.evaluate('Blockly.getMainWorkspace().getTopComments().length'),1);
        assert.equal(await page.evaluate('window._npcProject.project().semantics.dialogues.length'),16);
      }
      await page.click('#workspaceTabtest');
      const ids = await page.evaluate('window._npcProject.project().semantics.scenarios.map(row=>row.id)');
      for (const id of ids) {
        await page.selectOption('#simulationSaved',id);
        await page.click('#simulationLoad');
        await page.click('#simulationRun');
        assert.equal(await page.evaluate('window._npcSimulation.report().verdict'),'passed',key);
        count++;
      }
    }
    assert.equal(count,33);
    const frame = id => page.locator(id).boundingBox();
    assert.ok((await frame('#statusName')).x < 100);
    const middle = await frame('#statusGeneration');
    assert.ok(Math.abs(middle.x + middle.width/2 - 800) < 10);
    assert.ok((await frame('#statusBlocks')).x > 1100);
    for (const width of [960,390]) {
      await page.setViewportSize({width,height:900});
      assert.ok(await page.locator('#layoutStatus').evaluate(bar=>bar.scrollWidth<=bar.clientWidth));
    }
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
});
