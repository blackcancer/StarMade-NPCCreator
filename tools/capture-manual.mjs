/** Regenerate the offline manual from the public kiosk fixture only. Build ui first. */
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const shots = {};
try {
  for (const locale of ['fr','en','de','es','ru','ja']) {
    const page = await browser.newPage({ offline: true, locale, viewport: { width:1600, height:1000 } });
    page.setDefaultTimeout(12000);
    await page.addInitScript('localStorage.setItem("starmade-npccreator.locale", "' + locale + '")');
    await page.goto(new URL('../ui/index.html', import.meta.url).href);
    await page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork() && document.getElementById("luaOutput").dataset.previewState === "current"');
    assert.equal(await page.inputValue('#scriptName'), 'welcome_kiosk');
    const images = shots[locale] = {};
    async function capture(topic, first, second, padding, labels) {
      await page.mouse.move(0,0);
      await page.evaluate('document.fonts.ready');
      const boxes = [];
      for (const selector of [first, second]) boxes.push(await page.locator(selector).first().boundingBox());
      const [a,b] = boxes;
      assert.notDeepEqual(a,b);
      const x = Math.max(0, Math.floor(Math.min(a.x,b.x) - padding[0]));
      const y = Math.max(0, Math.floor(Math.min(a.y,b.y) - padding[1]));
      const width = Math.min(1600-x, Math.ceil(Math.max(a.x+a.width,b.x+b.width) - x + padding[2]));
      const height = Math.min(1000-y, Math.ceil(Math.max(a.y+a.height,b.y+b.height) - y + padding[3]));
      const marks = boxes.map(({x:left,y:top,width:w,height:h}) => [left-x,top-y,w,h].map(Math.round));
      for (const [left,top,w,h] of marks) {
        assert.ok(left>=0 && top>=0 && w>0 && h>0 && left+w<=width+1 && top+h<=height+1, locale + ' ' + topic);
      }
      const png = await page.screenshot({clip:{x,y,width,height}, animations:'disabled'});
      const src = await page.evaluate(`(async () => {
        const image = new Image();
        image.src = 'data:image/png;base64,${png.toString('base64')}';
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext('2d').drawImage(image,0,0);
        return canvas.toDataURL('image/webp',0.93);
      })()`);
      images[topic] = {width,height,marks,labels,src};
    }
    await capture('start','#workspaceTablogic','#getLua',[225,16,14,44],['logic','manualLua']);
    await capture('navigate','#authoringSearch','#explorerResults [data-icon=greeting]',[14,50,195,56],['explorer','manualSelect']);
    await capture('dialog','.blocklyBlockCanvas [data-icon=greeting] > .blocklyEditableText','.blocklyBlockCanvas [data-icon=greeting] > [data-icon=choice] > .blocklyEditableText',[125,28,65,102],['manualGreeting','manualChoice']);
    await capture('placeholders','[data-field-name=TEXT]','[data-field-name=MS]',[26,46,16,80],['manualText','manualDuration']);
    await capture('import','#projectExport','#projectExportPackage',[16,110,16,62],['manualJson','manualPackage']);
    await page.click('#navMap');
    await page.waitForFunction('document.getElementById("navCanvas").getContext("2d").getImageData(0,0,200,100).data.some(value=>value)');
    await capture('map','#mapFit','#mapExpand',[165,24,80,209],['mapFit','mapExpand']);
    await page.click('#mapClose');
    await page.click('#ribView');
    await page.click('#layoutOpen');
    await capture('layout','#layout-theme','#layoutName',[28,77,280,103],['layoutTheme','layoutName']);
    await page.keyboard.press('Escape');
    await page.click('#workspaceTabtest');
    await page.click('#simulationNew');
    await page.click('#simulationLoad');
    await page.click('#simulationStart');
    await capture('test','#simulationLoad','#simulationStep',[305,76,108,76],['manualLoad','manualStep']);
    await page.click('#workspaceTablogic');
    await page.click('#ribReview');
    await capture('checks','[data-panel=healthPanel]','#navError',[14,49,164,50],['healthCheck','navError']);
    await capture('grid','#gridTitle','[data-panel=projectTextsPanel]',[42,46,74,45],['gridTitle','textShort']);
    await page.click('#ribFile');
    await capture('home','#homeTitle','#exampleSelect',[15,47,32,55],['homeTitle','homeExample']);
    await page.click('#ribCreate');
    await capture('wizard','[data-panel=wizardPanel]','[data-panel=authoringCreationPanel]',[44,51,55,52],['wizardTitle','creationTitle']);
    await capture('catalog','[data-panel=authoringCreationPanel]','[data-panel=projectCatalogPanel]',[43,49,43,52],['creationTitle','catalogShort']);
    await page.click('[data-panel=authoringCommands]');
    await page.fill('#toolFind','npc_choice');
    await page.locator('#toolFind').scrollIntoViewIfNeeded();
    await capture('insert','#toolFind','#authoringPort',[26,34,32,84],['toolFind','attachment']);
    await page.click('#workspaceTabdialogue');
    await page.click('#storyGraph');
    await capture('story','#storyAll','#storyBranch',[25,56,85,54],['storyAll','storyBranch']);
    console.log(locale, JSON.stringify(images).length);
    await page.close();
  }
} finally { await browser.close(); }
await writeFile(new URL('../ui/src/manualScreens.json', import.meta.url), JSON.stringify(shots,null,2)+'\n');
