/** @fileoverview Real Chromium/IndexedDB recovery, replacement and competing-tab acceptance. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { performanceWorkspace } from '../performance/corpus.mjs';

const url = new URL('../../ui/index.html', import.meta.url).href;
const workspace = 'Blockly.getMainWorkspace()';
const readRecord = `new Promise((resolve,reject)=>{
  const open=indexedDB.open('starmade-npc-projects-v1');
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{const db=open.result, tx=db.transaction(['projects','navigation'],'readonly'), cursor=tx.objectStore('navigation').get('last');let record;
    cursor.onsuccess=()=>{const get=tx.objectStore('projects').get(cursor.result.projectId);get.onsuccess=()=>{record=get.result}};
    tx.oncomplete=()=>{db.close();resolve(record)};tx.onabort=()=>{db.close();reject(tx.error)};};
})`;
const read = page => page.evaluate(readRecord);
const legacyRecord = `new Promise(resolve=>{const open=indexedDB.open('starmade-npc-editor-recovery-v1',1);
  open.onsuccess=()=>{const db=open.result,tx=db.transaction('checkpoints'),get=tx.objectStore('checkpoints').get('editor');
    tx.oncomplete=()=>{db.close();resolve(get.result)}}})`;
const ready = page => page.waitForFunction('window._npcProject?.projectView() && !window._npcProject.hasUnsavedWork() && window._npcPreview?.status().completed > 0 && !window._npcPreview.status().pending');
async function installLegacy(page, record) {
  await page.evaluate(`new Promise(resolve=>{const open=indexedDB.open('starmade-npc-editor-recovery-v1',1);
    open.onsuccess=()=>{const db=open.result,tx=db.transaction('checkpoints','readwrite');tx.objectStore('checkpoints').put(${JSON.stringify(record)},'editor');
      tx.oncomplete=()=>{db.close();localStorage.removeItem('starmade-npc-project.last-v1');resolve()}}})`);
  // An old editor has no durable project-selection cursor. Preserve project
  // records while deliberately constructing that legacy-only startup fixture.
  await page.evaluate(`new Promise((resolve,reject)=>{const open=indexedDB.open('starmade-npc-projects-v1');
    open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction('navigation','readwrite');
      tx.objectStore('navigation').delete('last');tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>{db.close();reject(tx.error)}}})`);
}
async function openPage(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('dialog', dialog => dialog.accept());
  await page.goto(url);
  await ready(page);
  return page;
}
async function edit(page, text) {
  await page.evaluate(`${workspace}.getBlocksByType('npc_greeting',false)[0].setFieldValue(${JSON.stringify(text)},'TEXT')`);
  await page.waitForFunction(`document.getElementById('luaOutput').textContent.includes(${JSON.stringify(text)})`);
}
async function saved(page, text) {
  await page.waitForFunction(`Blockly.getMainWorkspace().getBlocksByType('npc_greeting',false)[0]?.getFieldValue('TEXT') === ${JSON.stringify(text)} && !window._npcProject.hasUnsavedWork()`);
  assert.equal((await read(page)).current, await page.evaluate('window._npcProject.export()'));
}

test('real browser: durable reload, empty drafts, replacement backup and transaction conflicts', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    const page = await openPage(context);
    await page.locator('#scriptName').fill('Recovered author name');
    await edit(page, 'Authored durable draft'); await saved(page, 'Authored durable draft');
    await page.reload();
    await page.waitForFunction(`document.getElementById('luaOutput').textContent.includes('Authored durable draft')`);
    assert.equal(await page.locator('#scriptName').inputValue(), 'Recovered author name');

    const state = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Imported replacement', PROJECT_ID: 'recovery_fixture', MODULE_ID: 'main' } }] } };
    const authoredId = await page.evaluate('window._npcProject.project().project.id');
    await page.locator('#projectFile').setInputFiles({ name: 'replacement.workspace.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(state)) });
    await saved(page, 'Imported replacement');
    const replacement = await read(page);
    assert.notEqual(replacement.projectId, authoredId);
    const authored = await page.evaluate(`new Promise(resolve=>{const open=indexedDB.open('starmade-npc-projects-v1');open.onsuccess=()=>{const db=open.result,tx=db.transaction('projects'),get=tx.objectStore('projects').get(${JSON.stringify(authoredId)});tx.oncomplete=()=>{db.close();resolve(get.result)}}})`);
    assert.ok(authored.history.some(raw => raw.includes('Authored durable draft')));
    await page.evaluate('window.clearWorkspace()');
    await page.waitForFunction('window._npcProject.project().project.name === "my-npc" && !window._npcProject.hasUnsavedWork()');
    const empty = await read(page);
    assert.notEqual(empty.projectId, replacement.projectId);
    assert.notDeepEqual(JSON.parse(empty.current).semantics.namespaces, JSON.parse(replacement.current).semantics.namespaces);
    await page.reload();
    await ready(page);
    assert.equal(await page.evaluate(`${workspace}.getBlocksByType('npc_greeting',false)[0].getFieldValue('TEXT')`), '');
    assert.equal(await page.locator('#scriptName').inputValue(), 'my-npc');
    assert.equal((await read(page)).current, empty.current);
    await edit(page, 'Checkpoint content'); await saved(page, 'Checkpoint content');
    await page.evaluate('window._npcProject.save(true)');
    assert.ok((await read(page)).history.some(raw => raw.includes('Checkpoint content')));
    await edit(page, 'After checkpoint'); await saved(page, 'After checkpoint');
    await page.locator('#projectHistoryLoad').click();
    await page.waitForFunction('document.getElementById("projectHistory").options.length > 0');
    const restoreButton = page.locator('#projectHistoryRestore');
    const bounds = await restoreButton.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width);
    await restoreButton.click();
    await saved(page, 'Checkpoint content');
    assert.match(await page.locator('#luaOutput').textContent(), /Checkpoint content/);
    await page.locator('#projectUndo').click(); await saved(page, 'After checkpoint');
    await page.locator('#projectRedo').click(); await saved(page, 'Checkpoint content');

    const other = await openPage(context);
    await edit(page, 'Winning tab'); await saved(page, 'Winning tab');
    await edit(other, 'Conflicting tab');
    await other.waitForFunction('document.getElementById("projectStatus").textContent.includes("PROJECT_STORAGE_CONFLICT")');
    assert.match((await read(page)).current, /Winning tab/);
    assert.match(await other.locator('#luaOutput').textContent(), /Conflicting tab/);
    assert.match(await other.evaluate('window._npcProject.export()'), /Conflicting tab/);
    await other.reload();
    await ready(other);
    assert.match(await other.locator('#luaOutput').textContent(), /Winning tab/);

    // A quota fault must not clear the live draft or replace its durable backup.
    const previous = await read(other);
    await other.evaluate('window.originalRecoveryPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){throw new DOMException("quota test","QuotaExceededError")}');
    await edit(other, 'Unsaved quota draft');
    await other.waitForFunction('document.getElementById("projectStatus").textContent.includes("quota test")');
    other.removeAllListeners('dialog');
    other.on('dialog', dialog => dialog.message().includes('Persistent storage is unavailable') ? dialog.dismiss() : dialog.accept());
    assert.equal(await other.evaluate('window.clearWorkspace()'), false);
    assert.match(await other.locator('#projectStatus').textContent(), /PROJECT_EDITOR_MANUAL_BACKUP_UNCONFIRMED/);
    assert.match(await other.locator('#luaOutput').textContent(), /Unsaved quota draft/);
    assert.deepEqual(await read(other), previous);
    await other.evaluate('IDBObjectStore.prototype.put=window.originalRecoveryPut');

    // Both rendered commit and rollback fail; the durable pre-commit draft
    // still restores after a complete page reload with a fresh Blockly runtime.
    other.removeAllListeners('dialog'); other.on('dialog', dialog => dialog.accept());
    await other.reload();
    await ready(other);
    await other.evaluate(`window.originalRecoveryLoad=Blockly.serialization.workspaces.load;
      Blockly.serialization.workspaces.load=(state,workspace)=>{
        if(workspace.rendered){workspace.clear();throw new Error('double renderer failure')}
        return window.originalRecoveryLoad(state,workspace);
      }`);
    await other.locator('#projectFile').setInputFiles({ name: 'failed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(state)) });
    await other.waitForFunction('document.getElementById("projectStatus").textContent.includes("WORKSPACE_RECOVERY_FAILED")');
    await other.reload();
    await other.waitForFunction('document.getElementById("luaOutput").textContent.includes("Winning tab")');
    assert.match((await read(other)).current, /Winning tab/);

    // Corrupt storage remains exportable and is never replaced by the startup example.
    const corruptProjectId = await other.evaluate('window._npcProject.project().project.id');
    await other.evaluate(`new Promise((resolve,reject)=>{const open=indexedDB.open('starmade-npc-projects-v1');
      open.onsuccess=()=>{const db=open.result,tx=db.transaction('projects','readwrite');
        tx.objectStore('projects').put({version:999,retained:'raw recovery'},${JSON.stringify(corruptProjectId)});
        tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>reject(tx.error)};})`);
    await other.reload();
    await other.waitForFunction('document.getElementById("projectStatus").textContent.includes("PROJECT_INVALID_CHECKPOINT")');
    assert.equal(await other.evaluate(`${workspace}.getAllBlocks(false).length`), 0);
    const downloading = other.waitForEvent('download');
    await other.locator('#projectOriginal').click();
    const download = await downloading, stream = await download.createReadStream();
    let contents = ''; for await (const chunk of stream) contents += chunk.toString();
    assert.deepEqual(JSON.parse(contents), { version: 999, retained: 'raw recovery' });
    assert.deepEqual(await read(other), { version: 999, retained: 'raw recovery' });

    // Legacy recovery is a separate archive, never the default autosave target.
    const corruptLegacy = { version: 999, retained: 'old format bytes' };
    await installLegacy(other, corruptLegacy); await other.reload();
    await other.waitForFunction('document.getElementById("projectStatus").textContent.includes("RECOVERY_INVALID_RECORD")');
    assert.equal(await other.evaluate('window._npcProject.project()'), null);
    const legacyDownload = other.waitForEvent('download'); await other.evaluate('window.exportSavedRecovery()');
    const legacyStream = await (await legacyDownload).createReadStream(); let legacyContents = '';
    for await (const chunk of legacyStream) legacyContents += chunk.toString();
    assert.deepEqual(JSON.parse(legacyContents), corruptLegacy);
    assert.deepEqual(await other.evaluate(legacyRecord), corruptLegacy);
    const legacy = { version: 1, revision: 7, current: JSON.stringify({ name: 'Legacy copied', state }), previous: null };
    await installLegacy(other, legacy); await other.reload();
    await other.waitForFunction('window._npcProject?.project()?.project.name === "Legacy copied" && !window._npcProject.hasUnsavedWork()');
    assert.equal(await other.locator('#scriptName').inputValue(), 'Legacy copied');
    assert.match((await read(other)).current, /Imported replacement/);
    assert.deepEqual(await other.evaluate(legacyRecord), legacy);
    await edit(other, 'New project edit after legacy import'); await saved(other, 'New project edit after legacy import');
    assert.deepEqual(await other.evaluate(legacyRecord), legacy);
  } finally { await browser.close(); }
});

test('real browser: a committed draft survives a browser restart with the same profile', { timeout: 30000 }, async () => {
  const profile = await mkdtemp(join(tmpdir(), 'npcc-recovery-profile-'));
  try {
    for (const first of [true, false]) {
      const context = await chromium.launchPersistentContext(profile, { headless: true, offline: true, args: ['--no-sandbox'] });
      try {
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

test('real browser: reloads the exact durable checkpoint after two undos and redos on a 5,000-node project', { timeout: 720000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, viewport: { width: 1600, height: 1000 } });
    const page = await openPage(context), errors = [];
    page.setDefaultTimeout(60000);
    page.on('pageerror', error => errors.push(error.message));
    const source = JSON.stringify(performanceWorkspace(5000));
    await page.locator('#projectFile').setInputFiles({ name: 'large-recovery.json', mimeType: 'application/json', buffer: Buffer.from(source) });
    await saved(page, 'PERF_NODE_0');
    const imported = JSON.parse((await read(page)).current);
    assert.equal(imported.semantics.nodes.length, 5000);
    assert.equal(imported.preservation.originals[0].source, source);

    const earlierText = 'Longer retained reply 🧭';
    const laterText = 'Short reply';
    await edit(page, earlierText);
    await saved(page, earlierText);
    const earlier = JSON.parse((await read(page)).current);
    await edit(page, laterText);
    await saved(page, laterText);
    const later = JSON.parse((await read(page)).current);
    for (const [command, label, expected] of [['Undo', earlierText, earlier], ['Undo', 'PERF_NODE_0', imported],
      ['Redo', earlierText, earlier], ['Redo', laterText, later]]) {
      const preview = await page.evaluate('window._npcPreview.status().revision');
      await page.locator('#project' + command).click();
      await page.waitForFunction(revision => window._npcPreview.status().completed > revision && !window._npcPreview.status().pending, preview);
      await saved(page, label);
      const restored = JSON.parse((await read(page)).current);
      assert.deepEqual(restored.semantics, expected.semantics);
      assert.deepEqual(restored.preservation.originals.slice(0, expected.preservation.originals.length), expected.preservation.originals);
      assert.deepEqual(restored.preservation.opaque, expected.preservation.opaque);
      assert.equal(await page.locator('#projectStatus').textContent(), 'Project saved locally');
    }
    const native = await read(page), state = native.current;
    assert.equal(native.version, 'split-checkpoint/v1');
    assert.equal(native.history.length, 4);

    await page.reload();
    await ready(page);
    assert.equal(await page.evaluate('window._npcProject.export()'), state);
    assert.equal(await page.evaluate('document.getElementById("projectJson").value === window._npcProject.export()'), true);
    assert.match(await page.locator('#luaOutput').textContent(), /Short reply/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
