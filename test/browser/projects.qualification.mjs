/** Real offline Chromium receipts for the business-authoritative default browser. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright';

const editor = new URL('../../ui/index.html', import.meta.url).href;
const blockly = fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url));
const source = Buffer.from(JSON.stringify({ blocks: { languageVersion: 0, blocks: [
  { type: 'npc_greeting', fields: { TEXT: 'Browser original', PROJECT_ID: 'browser_project', MODULE_ID: 'main' } },
] } }));
// Fixed harness expressions run in the browser process, not in this Node driver.
// No imported project, Lua, or authored condition is evaluated by this harness.
const ready = page => page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork()');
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

test('real project browser: explicit duplication shares or remaps progression without losing source and undo', async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: blockly, contentType: 'application/javascript' }));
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
    await page.locator('#exampleSelect').selectOption('delivery_quest');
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
    await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: blockly, contentType: 'application/javascript' }));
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
    await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: blockly, contentType: 'application/javascript' }));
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
    await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: blockly, contentType: 'application/javascript' }));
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
    await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: blockly, contentType: 'application/javascript' }));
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
