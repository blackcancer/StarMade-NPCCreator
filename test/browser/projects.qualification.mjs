/** Real offline Chromium receipts for the business-authoritative default browser. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { IDBFactory } from 'fake-indexeddb';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { performanceWorkspace } from '../performance/corpus.mjs';

const editor = new URL('../../ui/index.html', import.meta.url).href;
const source = Buffer.from(JSON.stringify({ blocks: { languageVersion: 0, blocks: [
  { type: 'npc_greeting', fields: { TEXT: 'Browser original', PROJECT_ID: 'browser_project', MODULE_ID: 'main' } },
] } }));
// Fixed harness expressions run in the browser process, not in this Node driver.
// No imported project, Lua, or authored condition is evaluated by this harness.
const ready = page => page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork() && window._npcPreview?.status().completed > 0 && !window._npcPreview.status().pending');
const draft = page => page.evaluate('window._npcProject.export()');
const importWorkspace = async page => {
  await page.locator('#projectFile').setInputFiles({ name: 'legacy.json', mimeType: 'application/json', buffer: source });
  await page.waitForFunction('window._npcProject?.project()?.semantics.texts.some(text => text.values.en === "Browser original") && !window._npcProject.hasUnsavedWork()');
};
const edit = (page, text) => page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_greeting", false)[0].setFieldValue(' + JSON.stringify(text) + ', "TEXT")');
const downloaded = async (page, action) => {
  const waiting = page.waitForEvent('download'); await action();
  const file = await waiting; return readFile(await file.path());
};

// The exact same probe runs in Chromium and against real IndexedDB transactions
// in the driver, including native refusal/abort paths. No coverage exclusion.
async function readNativeCheckpoint(projectId, factory = globalThis.indexedDB) {
  const db = await new Promise((resolve, reject) => {
    const request = factory.open('starmade-npc-projects-v1');
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(['projects', 'navigation'], 'readonly', { durability: 'strict' });
      const checkpoint = transaction.objectStore('projects').get(projectId), cursor = transaction.objectStore('navigation').get('last');
      transaction.oncomplete = () => resolve({ checkpoint: checkpoint.result, navigation: cursor.result });
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

function restoreIndexedDb(descriptor) {
  if (descriptor) Object.defineProperty(globalThis, 'indexedDB', descriptor);
  else Reflect.deleteProperty(globalThis, 'indexedDB');
}

test('native checkpoint probe preserves complete receipts, database errors and real transaction aborts', async () => {
  const factory = new IDBFactory();
  const database = await new Promise(resolve => {
    const request = factory.open('starmade-npc-projects-v1', 2);
    request.onupgradeneeded = () => { request.result.createObjectStore('projects'); request.result.createObjectStore('navigation'); };
    request.onsuccess = () => resolve(request.result);
  });
  const record = { exact: '\ud800 retained raw payload' }, navigation = { projectId: 'probe' };
  await new Promise(resolve => {
    const transaction = database.transaction(['projects', 'navigation'], 'readwrite', { durability: 'strict' });
    transaction.objectStore('projects').put(record, 'probe'); transaction.objectStore('navigation').put(navigation, 'last');
    transaction.oncomplete = resolve;
  });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: factory });
  try {
    const installed = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    restoreIndexedDb(installed);
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'indexedDB'), installed, 'Existing host descriptors are preserved exactly');
    assert.deepEqual(await readNativeCheckpoint('probe'), { checkpoint: record, navigation });
    assert.deepEqual(await readNativeCheckpoint('missing', factory), { checkpoint: undefined, navigation });
    await assert.rejects(readNativeCheckpoint('probe', { open: name => factory.open(name, 1) }), /version/i);
    const prototype = Object.getPrototypeOf(database), original = prototype.transaction;
    prototype.transaction = function (...args) { const transaction = original.apply(this, args); queueMicrotask(() => transaction.abort()); return transaction; };
    try { await assert.rejects(readNativeCheckpoint('probe', factory), error => error === null); }
    finally { prototype.transaction = original; }
  } finally {
    database.close();
    restoreIndexedDb(previous);
  }
});

test('real project browser: owned offline storage Worker acknowledges exact native checkpoints and navigation', async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    for (const fallback of [false, true]) {
      const context = await browser.newContext({ offline: true });
      await context.addInitScript(fallback ? 'window.__storageRequests=[];window.Worker=undefined;' :
        'window.__storageRequests=[];const NativeStorageWorker=window.Worker;window.Worker=class extends NativeStorageWorker{postMessage(request,...rest){if(request.version===1&&typeof request.method==="string")window.__storageRequests.push({method:request.method,id:request.id});return super.postMessage(request,...rest);}};');
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => dialog.accept());
      await page.goto(editor); await ready(page);
      await edit(page, 'Native storage transport edit');
      await page.waitForFunction('window._npcProject.project().semantics.texts.some(text=>text.values.en==="Native storage transport edit")&&!window._npcProject.hasUnsavedWork()&&!window._npcPreview.status().pending');
      const current = await draft(page);
      const native = await page.evaluate(readNativeCheckpoint, JSON.parse(current).project.id);
      assert.equal(native.checkpoint.current, current); assert.ok(native.checkpoint.revision > 0);
      assert.equal(native.navigation.projectId, JSON.parse(current).project.id);
      const initialRequests = await page.evaluate('window.__storageRequests');
      if (!fallback) assert.ok(initialRequests.some(request => request.method === 'write'), 'A real Worker receives the save');
      await page.reload(); await ready(page); assert.equal(await draft(page), current);
      await page.locator('#projectRefresh').dispatchEvent('click');
      await page.waitForFunction('document.getElementById("savedProjects").children.length>0');
      const requests = await page.evaluate('window.__storageRequests');
      if (fallback) assert.deepEqual(requests, []);
      else for (const method of ['list', 'navigation', 'readRaw', 'remember']) assert.ok(requests.some(request => request.method === method), method);
      assert.deepEqual(errors, []); await context.close();
    }
  } finally { await browser.close(); }
});

test('idle storage owners release every completed result while native receipts and caller-held values remain intact', { timeout: 180000 }, async () => {
  const directory = fileURLToPath(new URL('../../ui/src/', import.meta.url));
  const options = { bundle: true, format: 'iife', platform: 'browser', minify: true, write: false };
  const worker = await build({ ...options, entryPoints: [directory + 'projectStoreWorker.js'] });
  const entry = await build({ ...options, stdin: { resolveDir: directory, contents:
    "import {createBrowserProjectStore} from './projectBrowserStore.js';window.storageRetentionApi=createBrowserProjectStore;" },
    define: { 'globalThis.__NPCC_STORE_WORKER__': JSON.stringify(worker.outputFiles[0].text) } });
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    for (const fallback of [false, true]) {
      const context = await browser.newContext({ offline: true }), page = await context.newPage(), errors = [];
      page.on('pageerror', errors.push.bind(errors)); page.on('dialog', dialog => dialog.accept());
      await page.goto(editor); await ready(page); await importWorkspace(page); await ready(page);
      const raw = await draft(page), projectId = JSON.parse(raw).project.id;
      const dialogueId = await page.evaluate('window._npcProject.dialogueId()');
      await page.addScriptTag({ content: entry.outputFiles[0].text });
      const delivered = await page.evaluate(`(async fallback => {
        const requests=[],results=[],workers=[];
        class TrackingWorker extends Worker {
          constructor(url){super(url);workers.push(this);}
          postMessage(request){requests.push(new WeakRef(request));return super.postMessage(request);}
        }
        const host={Worker:fallback?undefined:TrackingWorker,Blob,URL,
          indexedDB,IDBFactory,IDBDatabase,IDBObjectStore,
          setTimeout:setTimeout.bind(window),clearTimeout:clearTimeout.bind(window)};
        const client=window.storageRetentionApi({browser:host,indexedDB});
        const projectId=window._npcProject.project().project.id,dialogueId=window._npcProject.dialogueId();
        const baseline=await client.read(projectId);
        // Keep the owner, native Worker and one positive caller control alive.
        // Weak result collection must not depend on disposing the whole service.
        window.storageRetentionState={client,workers,requests,results,held:baseline,heldReference:new WeakRef(baseline)};
        for(let revision=0;revision<3;revision++){
          const record=await client.read(projectId);
          results.push(new WeakRef(await client.write(projectId,record.revision,record.current,true)));
          results.push(new WeakRef(await client.readRaw(projectId)));
          results.push(new WeakRef(await client.list()));
          results.push(new WeakRef(await client.remember(projectId,dialogueId)));
          results.push(new WeakRef(await client.navigation()));
          results.push(new WeakRef(record));
        }
        return{mode:client.mode(),workers:workers.length,posted:requests.length,results:results.length};
      })(${JSON.stringify(fallback)})`);
      assert.equal(delivered.mode, fallback ? 'fallback' : 'worker');
      assert.equal(delivered.workers, fallback ? 0 : 1); assert.equal(delivered.results, 18);
      assert.equal(delivered.posted, fallback ? 0 : 20);
      const cdp = await context.newCDPSession(page);
      await cdp.send('HeapProfiler.collectGarbage');
      assert.equal(await page.evaluate('window.storageRetentionState.requests.filter(ref=>ref.deref()).length'), 0);
      assert.equal(await page.evaluate('window.storageRetentionState.results.filter(ref=>ref.deref()).length'), 0,
        'An idle live serial queue must not retain its most recent fulfilled result');
      assert.equal(await page.evaluate('window.storageRetentionState.heldReference.deref()===window.storageRetentionState.held'), true);
      const native = await page.evaluate(readNativeCheckpoint, projectId);
      assert.equal(native.checkpoint.current, raw);
      assert.deepEqual(native.navigation, { projectId, dialogueId });
      await page.evaluate('window.storageRetentionState.held=null');
      await cdp.send('HeapProfiler.collectGarbage');
      assert.equal(await page.evaluate('window.storageRetentionState.heldReference.deref()===undefined'), true);
      await page.evaluate('window.storageRetentionState.client.dispose();delete window.storageRetentionState');
      assert.deepEqual(errors, []); await context.close();
    }
  } finally { await browser.close(); }
});

test('real project browser: complete large initial migration uses the actual Worker and identical offline fallback', async () => {
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const workspace=JSON.stringify(performanceWorkspace(400));assert(workspace.length>64*1024);
  try{
    for(const fallback of [false,true]){
      const context=await browser.newContext({offline:true,viewport:{width:1600,height:1000}});
      await context.addInitScript(fallback?'window.__migrationRequests=0;window.__migrationReplies=0;window.__projectionRequests=0;window.__projectionReplies=0;window.Worker=undefined;':
        'window.__migrationRequests=0;window.__migrationReplies=0;window.__projectionRequests=0;window.__projectionReplies=0;const MigrationNativeWorker=window.Worker; window.Worker=class extends MigrationNativeWorker { constructor(...args){super(...args);this.addEventListener("message",event=>{if(this.migrating&&typeof event.data?.project==="string")window.__migrationReplies++;if(this.verifying&&typeof event.data?.project==="string")window.__projectionReplies++;});} postMessage(request,...rest){ if(request.operation==="migration"){this.migrating=true;window.__migrationRequests++;}else if(typeof request.workspace==="string"){this.verifying=true;window.__projectionRequests++;} return super.postMessage(request,...rest); } };');
      const page=await context.newPage(),errors=[];
      page.on('pageerror',errors.push.bind(errors));page.on('dialog',dialog=>dialog.accept());
      await page.goto(editor);await ready(page);
      await page.evaluate('document.getElementById("projectFile").addEventListener("change",event=>{event.stopImmediatePropagation(); window.__migrationObserved={done:false}; window.onFileLoad(event).then(accepted=>{window.__migrationObserved.accepted=accepted;window.__migrationObserved.done=true;});},{capture:true,once:true});');
      await page.locator('#projectFile').setInputFiles({name:'large.json',mimeType:'application/json',buffer:Buffer.from(workspace)});
      await page.waitForFunction('window.__migrationObserved.done && !window._npcProject.hasUnsavedWork() && !window._npcPreview.status().pending');
      assert.equal(await page.evaluate('window.__migrationObserved.accepted'),true);
      assert.equal(await page.evaluate('window.__migrationRequests'),fallback?0:1);
      assert.equal(await page.evaluate('window.__migrationReplies'),fallback?0:1);
      assert.equal(await page.evaluate('window.__projectionRequests'),fallback?0:1);
      assert.equal(await page.evaluate('window.__projectionReplies'),fallback?0:1);
      const project=JSON.parse(await draft(page));
      assert.equal(project.semantics.nodes.length,400);assert.equal(project.semantics.choices.length,399);assert.equal(project.semantics.texts.length,799);
      assert.equal(project.semantics.namespaces[0].projectId,'performance');assert.equal(project.semantics.namespaces[0].moduleId,'main');
      assert.equal(project.preservation.originals[0].source,workspace);
      assert.equal(await page.evaluate('Blockly.getMainWorkspace().getAllBlocks(false).length'),799);
      const lua=await page.locator('#luaOutput').textContent();assert.match(lua,/PERF_NODE_399/);assert.doesNotMatch(lua,/-- ERREUR|-- ERROR/);
      assert.deepEqual(errors,[]);await context.close();
    }
  }finally{await browser.close();}
});

test('real project browser: explicit duplication shares or remaps progression without losing source and undo', async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    const page = await context.newPage(), errors = [], warnings = []; let accept = true;
    page.on('pageerror', errors.push.bind(errors));
    page.on('dialog', dialog => { warnings.push(dialog.message()); return accept ? dialog.accept() : dialog.dismiss(); });
    await page.goto(editor); await ready(page); await importWorkspace(page);
    const project = JSON.parse(await draft(page));
    project.semantics.dialogues[0].persistence = { profile: 'hsqldb-world/v1', tables: [], features: ['memory'] };
    await page.locator('#projectControls summary[data-project-message="inspect"]').click();
    await page.locator('#projectJson').fill(JSON.stringify(project)); await page.locator('#projectJsonApply').click();
    await page.waitForFunction('window._npcProject.project().semantics.dialogues[0].persistence?.features.includes("memory") && !window._npcProject.hasUnsavedWork()');
    const original = await draft(page), originalId = JSON.parse(original).project.id;
    accept = false; await page.locator('#projectForkPreserve').click();
    assert.equal(await draft(page), original);
    accept = true; await page.locator('#projectForkPreserve').click();
    await page.waitForFunction('window._npcProject.project().project.id !== ' + JSON.stringify(originalId) + ' && !window._npcProject.hasUnsavedWork()');
    const shared = JSON.parse(await draft(page));
    assert.deepEqual(shared.semantics.namespaces, JSON.parse(original).semantics.namespaces);
    assert.deepEqual(shared.semantics.nodes, JSON.parse(original).semantics.nodes);
    await page.locator('#projectForkRemap').click();
    await page.waitForFunction('window._npcProject.project().project.id !== ' + JSON.stringify(shared.project.id) + ' && !window._npcProject.hasUnsavedWork()');
    const remapped = await draft(page), copy = JSON.parse(remapped), scope = copy.semantics.namespaces[0];
    assert.notEqual(scope.projectId, shared.semantics.namespaces[0].projectId);
    await ready(page);
    assert.match(await page.locator('#luaOutput').textContent(), new RegExp('NPCC_PERSISTENCE_SCOPE_V1 ' + scope.projectId + ' main'));
    assert.deepEqual(copy.preservation, shared.preservation);
    await page.locator('#projectUndo').click();
    await page.waitForFunction('window._npcProject.project().project.id === ' + JSON.stringify(shared.project.id) + ' && !window._npcProject.hasUnsavedWork()');
    await page.locator('#projectRedo').click();
    await page.waitForFunction('window._npcProject.project().project.id === ' + JSON.stringify(copy.project.id) + ' && !window._npcProject.hasUnsavedWork()');
    assert.equal(await draft(page), remapped);
    assert.ok(warnings.some(text => text.includes('SHARE')));
    assert.ok(warnings.some(text => text.includes('unused world namespaces are not guaranteed')));
    await page.reload(); await ready(page); assert.equal(await draft(page), remapped);
    const backup = await downloaded(page, () => page.locator('#projectExport').click());
    assert.equal(backup.toString(), remapped);
    await page.click('#ribFile'); await page.locator('#exampleSelect').selectOption('delivery_quest');
    await page.locator('button[onclick^="loadExample("]').click();
    await page.waitForFunction('window._npcProject.project().project.name === "delivery_quest" && !window._npcProject.hasUnsavedWork()');
    const advanced = await draft(page);
    await page.locator('#projectForkRemap').click();
    await page.waitForFunction('document.getElementById("projectStatus").textContent.includes("PROJECT_FORK_REMAP_UNSUPPORTED")');
    assert.equal(await draft(page), advanced);
    const broken = JSON.parse(advanced); broken.project.id = 'browser-invalid-namespace';
    broken.semantics.dialogues[0].namespaceRef = 'missing-namespace';
    await page.locator('#projectControls summary[data-project-message="inspect"]').click();
    await page.locator('#projectJson').fill(JSON.stringify(broken)); await page.locator('#projectJsonApply').click();
    await page.waitForFunction('window._npcProject.project().project.id === "browser-invalid-namespace" && !window._npcProject.hasUnsavedWork()');
    assert.match(await page.locator('#projectDiagnostics').textContent(), /PROJECT_INVALID_REFERENCE/);
    await page.locator('#projectCompatibility').click();
    await page.waitForFunction('document.getElementById("projectStatus").textContent.includes("PROJECT_LEGACY_EXPORT_UNAVAILABLE")');
    assert.doesNotMatch(await page.locator('#luaOutput').textContent(), /function create/);
    assert.equal(JSON.parse(await draft(page)).semantics.dialogues[0].namespaceRef, 'missing-namespace');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('real project browser: autosave/close recovery, complete backups, JSON edits, undo and exact originals', async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    let page = await context.newPage(); const errors = [];
    page.on('pageerror', errors.push.bind(errors));
    page.on('dialog', dialog => dialog.accept());
    await page.goto(editor); await ready(page); await importWorkspace(page);
    const initial = JSON.parse(await draft(page));
    await edit(page, 'Browser saved edit');
    await page.waitForFunction('window._npcProject.project().semantics.texts[0].values.en === "Browser saved edit" && !window._npcProject.hasUnsavedWork()');
    const saved = await draft(page);
    assert.deepEqual(JSON.parse(saved).semantics.nodes.map(node => node.id), initial.semantics.nodes.map(node => node.id));
    const backup = await downloaded(page, () => page.locator('#projectExport').click()); assert.equal(backup.toString(), saved);
    await page.close(); page = await context.newPage();
    page.on('pageerror', errors.push.bind(errors)); page.on('dialog', dialog => dialog.accept());
    await page.goto(editor); await ready(page); assert.equal(await draft(page), saved);
    const project = JSON.parse(saved); project.semantics.texts[0].values.en = 'JSON authoritative edit';
    await page.locator('#projectControls summary[data-project-message="inspect"]').click();
    await page.locator('#projectJson').fill(JSON.stringify(project)); await page.locator('#projectJsonApply').click();
    await page.waitForFunction('window._npcProject.project().semantics.texts[0].values.en === "JSON authoritative edit" && !window._npcProject.hasUnsavedWork()');
    assert.match(await page.locator('#luaOutput').textContent(), /JSON authoritative edit/);
    await page.locator('#projectUndo').click();
    await page.waitForFunction('window._npcProject.project().semantics.texts[0].values.en === "Browser saved edit" && !window._npcProject.hasUnsavedWork()');
    await page.locator('#projectRedo').click();
    await page.waitForFunction('window._npcProject.project().semantics.texts[0].values.en === "JSON authoritative edit" && !window._npcProject.hasUnsavedWork()');
    const before = await draft(page), future = Buffer.from('{ "format": "npc-project", "schemaVersion": 99, "keep": "exact" }');
    await page.locator('#projectFile').setInputFiles({ name: 'future.json', mimeType: 'application/json', buffer: future });
    await page.waitForFunction('document.getElementById("projectStatus").textContent.includes("Input retained")');
    assert.equal(await draft(page), before);
    assert.deepEqual(await downloaded(page, () => page.locator('#projectOriginal').click()), future);
    const bad = Buffer.from([0xef, 0xbb, 0xbf, 0xff, 0x00]);
    await page.locator('#projectFile').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: bad });
    await page.waitForFunction('document.getElementById("projectStatus").textContent.includes("Invalid UTF-8")');
    assert.equal(await draft(page), before); assert.deepEqual(await downloaded(page, () => page.locator('#projectOriginal').click()), bad);
    const empty = { ...project, project: { id: 'empty-browser-project', name: 'Empty project' },
      semantics: Object.fromEntries(Object.entries(project.semantics).map(([key, value]) => [key, Array.isArray(value) ? [] : value])),
      preservation: { originals: [], opaque: [], migrations: [] },
      presentation: { version: 1, workspaces: {}, bindings: {}, layout: {}, navigation: {} } };
    await page.locator('#projectFile').setInputFiles({ name: 'empty.npc-project.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(empty)) });
    await page.waitForFunction('window._npcProject.project().project.id === "empty-browser-project" && !window._npcProject.hasUnsavedWork()');
    assert.deepEqual(JSON.parse(await draft(page)), empty);
    assert.match(await page.locator('#luaOutput').textContent(), /PROJECT_DIALOGUE_NOT_FOUND/);
    await page.reload(); await ready(page); assert.deepEqual(JSON.parse(await draft(page)), empty);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('real project browser: stale tab cannot overwrite the newer autosave and retains its complete losing draft', async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    const first = await context.newPage(), second = await context.newPage();
    first.on('dialog', dialog => dialog.accept()); second.on('dialog', dialog => dialog.accept());
    await first.goto(editor); await ready(first); await importWorkspace(first);
    await second.goto(editor); await ready(second); assert.equal(await draft(second), await draft(first));
    await edit(first, 'Winning tab');
    await first.waitForFunction('window._npcProject.project().semantics.texts[0].values.en === "Winning tab" && !window._npcProject.hasUnsavedWork()');
    const winning = await draft(first);
    await edit(second, 'Losing tab draft');
    await second.waitForFunction('document.getElementById("projectStatus").textContent.includes("PROJECT_STORAGE_CONFLICT")');
    const losing = await draft(second); assert.match(losing, /Losing tab draft/);
    assert.equal(await second.evaluate('window._npcProject.hasUnsavedWork()'), true);
    assert.equal((await downloaded(second, () => second.locator('#projectExport').click())).toString(), losing);
    const recovered = await context.newPage(); await recovered.goto(editor); await ready(recovered);
    assert.equal(await draft(recovered), winning);
  } finally { await browser.close(); }
});

test('real project browser: denied write keeps manual exports and requires a user-owned checkpoint before replacement', async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    await context.addInitScript(`{
      const transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (...args) {
        if (args[1] === 'readwrite') throw new DOMException('Qualification: refused local write', 'QuotaExceededError');
        return transaction.apply(this, args);
      };
    }`);
    const page = await context.newPage(), prompts = [];
    page.on('dialog', dialog => { prompts.push(dialog.message()); return dialog.accept(); });
    await page.goto(editor);
    await page.waitForFunction('window._npcProject?.project() && document.getElementById("projectStatus").textContent.includes("refused local write")');
    const before = await draft(page), id = JSON.parse(before).project.id;
    assert.equal(await page.evaluate('window._npcProject.hasUnsavedWork()'), true);
    assert.equal((await downloaded(page, () => page.locator('#projectExport').click())).toString(), before);
    const checkpoint = await downloaded(page, () => page.evaluate('window.clearWorkspace()'));
    assert.equal(checkpoint.toString(), before);
    await page.waitForFunction('window._npcProject.project().project.id !== ' + JSON.stringify(id));
    assert.ok(prompts.some(prompt => prompt.includes('Persistent storage is unavailable')));
    assert.equal(await page.evaluate('window._npcProject.hasUnsavedWork()'), true);
  } finally { await browser.close(); }
});

test('real project browser: renderer crash before transaction commit restores only the previous completed checkpoint', async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    const page = await context.newPage(); page.on('dialog', dialog => dialog.accept());
    await page.goto(editor); await ready(page); await importWorkspace(page);
    const committed = await draft(page);
    // A real request loop holds the actual readwrite transaction active. This
    // does not forge an application receipt: the browser renderer is then
    // terminated while the owning transaction still has pending requests.
    await page.evaluate(`{
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        const request = put.apply(this, args);
        if (this.name === 'projects') {
          window.__projectUncommittedTransaction = true;
          const hold = () => { this.get('__qualification_keepalive_read_only__').onsuccess = hold; };
          hold();
        }
        return request;
      };
    }`);
    await edit(page, 'Uncommitted crash draft');
    await page.waitForFunction('window.__projectUncommittedTransaction && window._npcProject.project().semantics.texts[0].values.en === "Uncommitted crash draft"');
    const losing = await draft(page); assert.notEqual(losing, committed);
    assert.equal(await page.evaluate('window._npcProject.hasUnsavedWork()'), true);
    const session = await context.newCDPSession(page), crashed = page.waitForEvent('crash');
    const termination = session.send('Page.crash').catch(() => undefined);
    await crashed;
    // A crashed renderer cannot reply to Page.crash. Closing that exact target
    // disconnects its pending CDP command without involving the browser store.
    await page.close(); await termination;
    const recovered = await context.newPage(); await recovered.goto(editor); await ready(recovered);
    assert.equal(await draft(recovered), committed);
    assert.match(await recovered.locator('#luaOutput').textContent(), /Browser original/);
    assert.doesNotMatch(await recovered.locator('#luaOutput').textContent(), /Uncommitted crash draft/);
  } finally { await browser.close(); }
});
