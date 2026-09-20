/** @fileoverview Real Chromium/IndexedDB recovery, replacement and competing-tab acceptance. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const url = new URL('../../ui/index.html', import.meta.url).href;
const workspace = 'Blockly.getMainWorkspace()';
const readRecord = `new Promise((resolve,reject)=>{
  const open=indexedDB.open('starmade-npc-editor-recovery-v1',1);
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{const db=open.result, tx=db.transaction('checkpoints','readonly'), get=tx.objectStore('checkpoints').get('editor');
    tx.oncomplete=()=>{db.close();resolve(get.result)};tx.onabort=()=>{db.close();reject(tx.error)};};
})`;
const read = page => page.evaluate(readRecord);
async function openPage(context) {
  const page = await context.newPage();
  page.on('dialog', dialog => dialog.accept());
  await page.goto(url);
  await page.waitForFunction('/Draft saved locally|Saved draft restored/.test(document.getElementById("recoveryStatus").textContent)');
  return page;
}
async function edit(page, text) {
  await page.evaluate(`${workspace}.getBlocksByType('npc_greeting',false)[0].setFieldValue(${JSON.stringify(text)},'TEXT')`);
  await page.waitForFunction(`document.getElementById('luaOutput').textContent.includes(${JSON.stringify(text)})`);
}
async function saved(page, text) {
  await page.waitForFunction(`${readRecord}.then(record=>record.current.includes(${JSON.stringify(text)}))`);
}

test('real browser: durable reload, empty drafts, replacement backup and transaction conflicts', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url)), contentType: 'application/javascript' }));
    const page = await openPage(context);
    await page.locator('#scriptName').fill('Recovered author name');
    await edit(page, 'Authored durable draft'); await saved(page, 'Authored durable draft');
    await page.reload();
    await page.waitForFunction(`document.getElementById('luaOutput').textContent.includes('Authored durable draft')`);
    assert.equal(await page.locator('#scriptName').inputValue(), 'Recovered author name');

    const state = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Imported replacement' } }] } };
    await page.locator('#fileInput').setInputFiles({ name: 'replacement.workspace.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(state)) });
    await page.waitForFunction('document.getElementById("statusBar").textContent.includes("Workspace imported")');
    assert.match((await read(page)).previous, /Authored durable draft/);
    assert.equal(await page.evaluate('window.clearWorkspace()'), true);
    await page.reload();
    await page.waitForFunction('document.getElementById("recoveryStatus").textContent === "Saved draft restored"');
    assert.equal(await page.evaluate(`${workspace}.getAllBlocks(false).length`), 0);
    assert.equal(await page.locator('#scriptName').inputValue(), 'replacement');
    await page.locator('#recoveryControls summary').click();
    const restoreButton = page.getByRole('button', { name: 'Restore before replacement', exact: true });
    const bounds = await restoreButton.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width);
    await restoreButton.click();
    await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("Imported replacement")');
    assert.match(await page.locator('#luaOutput').textContent(), /Imported replacement/);
    assert.equal(await page.evaluate('window.restoreWorkspace(true)'), true);
    assert.equal(await page.evaluate(`${workspace}.getAllBlocks(false).length`), 0);
    assert.equal(await page.evaluate('window.restoreWorkspace(true)'), true);

    const other = await openPage(context);
    await edit(page, 'Winning tab'); await saved(page, 'Winning tab');
    await edit(other, 'Conflicting tab');
    await other.waitForFunction('document.getElementById("recoveryStatus").textContent.includes("RECOVERY_CONFLICT")');
    assert.match((await read(page)).current, /Winning tab/);
    assert.match(await other.locator('#luaOutput').textContent(), /Conflicting tab/);
    assert.equal(await other.evaluate('window.restoreWorkspace(false)'), true);
    assert.match((await read(other)).previous, /Conflicting tab/);
    assert.match(await other.locator('#luaOutput').textContent(), /Winning tab/);

    // A quota fault must not clear the live draft or replace its durable backup.
    const previous = await read(other);
    await other.evaluate('window.originalRecoveryPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){throw new DOMException("quota test","QuotaExceededError")}');
    await edit(other, 'Unsaved quota draft');
    await other.waitForFunction('document.getElementById("recoveryStatus").textContent.includes("quota test")');
    assert.equal(await other.evaluate('window.clearWorkspace()'), false);
    assert.match(await other.locator('#luaOutput').textContent(), /Unsaved quota draft/);
    assert.deepEqual(await read(other), previous);
    await other.evaluate('IDBObjectStore.prototype.put=window.originalRecoveryPut');

    // Both rendered commit and rollback fail; the durable pre-commit draft
    // still restores after a complete page reload with a fresh Blockly runtime.
    assert.equal(await other.evaluate('window.restoreWorkspace(false)'), true);
    await other.evaluate(`window.originalRecoveryLoad=Blockly.serialization.workspaces.load;
      Blockly.serialization.workspaces.load=(state,workspace)=>{
        if(workspace.rendered){workspace.clear();throw new Error('double renderer failure')}
        return window.originalRecoveryLoad(state,workspace);
      }`);
    await other.locator('#fileInput').setInputFiles({ name: 'failed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(state)) });
    await other.waitForFunction('document.getElementById("statusBar").textContent.includes("WORKSPACE_RECOVERY_FAILED")');
    await other.reload();
    await other.waitForFunction('document.getElementById("luaOutput").textContent.includes("Winning tab")');
    assert.match((await read(other)).current, /Winning tab/);

    // Corrupt storage remains exportable and is never replaced by the startup example.
    await other.evaluate(`new Promise((resolve,reject)=>{const open=indexedDB.open('starmade-npc-editor-recovery-v1',1);
      open.onsuccess=()=>{const db=open.result,tx=db.transaction('checkpoints','readwrite');
        tx.objectStore('checkpoints').put({version:999,retained:'raw recovery'},'editor');
        tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>reject(tx.error)};})`);
    await other.reload();
    await other.waitForFunction('document.getElementById("recoveryStatus").textContent.includes("RECOVERY_INVALID_RECORD")');
    assert.equal(await other.evaluate(`${workspace}.getAllBlocks(false).length`), 0);
    const downloading = other.waitForEvent('download');
    assert.equal(await other.evaluate('window.exportSavedRecovery()'), true);
    const download = await downloading, stream = await download.createReadStream();
    let contents = ''; for await (const chunk of stream) contents += chunk.toString();
    assert.deepEqual(JSON.parse(contents), { version: 999, retained: 'raw recovery' });
    assert.deepEqual(await read(other), { version: 999, retained: 'raw recovery' });
  } finally { await browser.close(); }
});

test('real browser: a committed draft survives a browser restart with the same profile', { timeout: 30000 }, async () => {
  const profile = await mkdtemp(join(tmpdir(), 'npcc-recovery-profile-'));
  try {
    for (const first of [true, false]) {
      const context = await chromium.launchPersistentContext(profile, { headless: true, offline: true, args: ['--no-sandbox'] });
      try {
        await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url)), contentType: 'application/javascript' }));
        const page = await openPage(context);
        if (first) {
          await page.locator('#scriptName').fill('Restarted profile');
          await edit(page, 'Browser process restart'); await saved(page, 'Browser process restart');
        } else {
          assert.equal(await page.locator('#scriptName').inputValue(), 'Restarted profile');
          assert.match(await page.locator('#luaOutput').textContent(), /Browser process restart/);
          assert.match((await read(page)).current, /Browser process restart/);
        }
      } finally { await context.close(); }
    }
  } finally { await rm(profile, { recursive: true, force: true }); }
});
