import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { createHash } from 'node:crypto';
import { createProjectUI } from '../ui/src/projectUi.js';
import { createProjectCatalogUI } from '../ui/src/projectCatalogUi.js';
import { catalogEnglish, catalogMessage } from '../ui/src/projectCatalogMessages.js';
import { catalogTranslations } from '../ui/src/projectCatalogTranslations.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { setLocale, getAvailableLocales } from '../ui/src/i18n.js';
import { projectBackup, validateProjectBundle, PROJECT_BUNDLE_LIMITS } from '../src/project/ProjectBundle.js';
import { importProjectBlockCatalog } from '../src/project/ProjectCatalog.js';
import { serializeNpcProject } from '../src/project/NpcProject.js';
import { PROJECT_LIMITS } from '../src/project/ProjectSchema.js';
import { CATALOG_LIMITS } from '../src/project/BlockCatalogParser.js';

registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
const xml = '<Config><Element><Block type="MOD_ORE" name="Minerai &lt;img src=x onerror=boom&gt;"><Deprecated>false</Deprecated><InShop>true</InShop></Block>'
  + '<Block type="OLD" name="Old"><Deprecated>true</Deprecated></Block><Block type="UNKNOWN" name="Unknown"/>'
  + '<Block type="NO_SHOP" name="Hidden"><Deprecated>false</Deprecated><InShop>false</InShop></Block></Element></Config>';
const properties = 'MOD_ORE=30001\nOLD=2\nUNKNOWN=3\nREMOVED=4\nNO_SHOP=5';
const input = { build: 'test-mod#1', blockConfig: xml, blockTypes: properties };
const options = { id: 'catalog', resourceId: 'resource', name: 'Catalogue local', path: 'private/catalog.json' };
const source = JSON.stringify({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Hello', PROJECT_ID: 'catalog_test', MODULE_ID: 'main' } }] } });

describe('Catalogue UI, independent provenance and complete private backups', () => {
  const opened: { dom: JSDOM; workspace: Blockly.Workspace }[] = [];
  beforeEach(() => { Blockly.Events.disable(); setLocale('en'); });
  const projectInterfaces = [];
  afterEach(async () => {
    await Promise.all(projectInterfaces.splice(0).map(ui => ui.dispose())); for (const value of opened.splice(0)) { value.workspace.dispose(); value.dom.window.close(); } Blockly.Events.enable(); });
  function setup(factory: IDBFactory | null = new IDBFactory()) {
    const dom = new JSDOM(shell, { url: 'https://catalog.test/' }), browser = dom.window, document = browser.document;
    const workspace = new Blockly.Workspace(); opened.push({ dom, workspace });
    Object.defineProperty(browser, 'indexedDB', { value: factory }); Object.defineProperty(browser, 'Blob', { value: Blob });
    const downloads: Blob[] = [], prompts: string[] = [], names: string[] = [];
    browser.URL.createObjectURL = blob => { downloads.push(blob); return 'blob:test'; }; browser.URL.revokeObjectURL = () => {};
    browser.HTMLAnchorElement.prototype.click = function () { names.push(this.download); };
    let accept = true;
    browser.confirm = text => { prompts.push(text); return accept; };
    let catalog;
    const ui = createProjectUI({ Blockly, workspace, browser, regenerate: () => {}, onView: () => catalog.refresh() });
    projectInterfaces.push(ui);
    catalog = createProjectCatalogUI({ projectUI: ui, document });
    const element = (id: string) => document.getElementById(id);
    const file = (value: string | Uint8Array, name = 'project.json') => {
      const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
      return ui.onFileLoad({ target: { value: 'selected', files: [{ name, size: bytes.length, type: 'application/json', arrayBuffer: async () => bytes }] } });
    };
    const putFile = (id: string, text: string | Uint8Array, override = {}) => {
      const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text;
      Object.defineProperty(element(id), 'files', { configurable: true, value: [{ size: bytes.length, arrayBuffer: async () => bytes, ...override }] });
    };
    const prepare = () => {
      for (const [key, value] of Object.entries({ ...options, build: input.build })) element('catalogImport-' + key).value = value;
      putFile('catalogConfig', xml); putFile('catalogTypes', properties);
    };
    return { ui, catalog, browser, document, workspace, element, file, putFile, prepare, downloads, prompts, names, accept(value: boolean) { accept = value; } };
  }
  async function settle(predicate) {
    for (let n = 0; n < 100; n++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 5)); }
    assert.fail('Catalogue action did not reach its asserted state');
  }
  async function imported(test, matching = true) {
    assert.equal(await test.file(source), true); test.prepare(); test.element('catalogSetTarget').checked = matching;
    assert.equal(await test.catalog.import(), true, test.element('catalogStatus').textContent);
    return test.ui.controller.project();
  }

  it('imports an authorized modded catalogue, preserves literal IDs and inert names, and survives a new browser controller', async () => {
    const factory = new IDBFactory(), test = setup(factory), project = await imported(test);
    assert.equal(project.semantics.targets.engine, input.build);
    assert.equal(project.semantics.resources[0].private, true);
    assert.equal(test.element('catalogChoice').value, 'catalog');
    assert.match(test.element('catalogStatus').textContent, /Verified against/);
    assert.equal(test.element('catalogResults').querySelector('img'), null, 'name is text, never HTML');
    assert.match(test.element('catalogResults').textContent, /30001.*MOD_ORE.*<img/);
    test.element('catalogResults').querySelector('[data-catalog-item="30001"]').click();
    assert.equal(test.element('catalogSelectedId').value, '30001');
    for (const id of ['2', '3', '4']) assert.equal(test.element('catalogResults').querySelector('[data-catalog-item="' + id + '"]').disabled, true);
    test.element('catalogShopOnly').checked = true; await test.catalog.search();
    assert.equal(test.element('catalogResults').querySelector('[data-catalog-item="5"]').disabled, true);
    test.element('catalogQuery').value = '30001'; await test.catalog.search();
    assert.equal(test.element('catalogResults').querySelectorAll('button').length, 1);
    test.element('catalogResults').querySelector('button').click(); assert.equal(test.element('catalogSelectedId').value, '30001');
    assert.doesNotMatch(test.ui.compile(), /ERREUR|ERROR/);
    const fresh = setup(factory); assert.equal(await fresh.ui.startup(), true);
    fresh.element('catalogChoice').value = 'catalog'; await fresh.catalog.search();
    assert.match(fresh.element('catalogStatus').textContent, /Verified against/);
    assert.equal(fresh.element('catalogResults').querySelector('[data-catalog-item="30001"]').disabled, false);
    assert.equal(fresh.ui.controller.project().semantics.targets.engine, input.build);
  });

  it('uses fresh complete immutable guards for catalogue reads without cloning edit DTOs or accepting changed workspace/draft bytes', async () => {
    const test = setup(); await imported(test);
    const before = test.ui.controller.export(), read = test.ui.businessView, edit = test.ui.businessDraft;
    let guards = 0;
    test.ui.businessView = () => { guards++; return read(); };
    test.ui.businessDraft = null; // A read-only action must not require an editable DTO port.
    assert.equal(await test.catalog.search(), true); assert.equal(guards, 3);
    const button = test.element('catalogResults').querySelector('[data-catalog-item="30001"]');
    button.click(); assert.equal(guards, 4); assert.equal(test.element('catalogSelectedId').value, '30001');
    const snapshot = read(); assert.equal(Object.isFrozen(snapshot.project.semantics.catalogs[0]), true);
    assert.throws(() => { snapshot.project.semantics.catalogs[0].name = 'Foreign mutation'; }, TypeError);
    assert.equal(test.ui.controller.export(), before);
    test.element('projectJson').value = '{ invalid complete draft';
    test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    await assert.rejects(test.catalog.search(), /AUTHORING_INVALID_BUSINESS_DRAFT/);
    test.element('projectJson').value = before;
    test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Uncaptured change', 'TEXT');
    await assert.rejects(test.catalog.search(), /AUTHORING_UNCAPTURED_WORKSPACE/);
    assert.equal(test.ui.controller.export(), before);
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Hello', 'TEXT');
    test.ui.businessDraft = edit; Reflect.deleteProperty(test.ui, 'businessView');
    assert.equal(await test.catalog.search(), true, 'older hosts still use the complete detached-read fallback');
  });

  it('clears the unselected catalog without repeating the complete admitted draft read', async () => {
    const test = setup(); await imported(test);
    const choice = test.element('catalogChoice') as HTMLSelectElement;
    test.element('catalogResults').querySelector('[data-catalog-item="30001"]').click();
    assert.equal(test.element('catalogSelectedId').value, '30001');
    assert.match(test.element('catalogStatus').textContent, /Verified against/);
    choice.value = '';
    const read = test.ui.businessView; let reads = 0;
    test.ui.businessView = () => { reads++; return read(); };
    test.catalog.refresh();
    assert.equal(reads, 1);
    assert.equal(choice.value, '');
    assert.deepEqual([...choice.options].map(option => option.value), ['', 'catalog']);
    assert.equal(test.element('catalogResults').textContent, '');
    assert.equal(test.element('catalogSelectedId').value, '');
    assert.equal(test.element('catalogProvenance').textContent, '');
    assert.equal(test.element('catalogStatus').textContent, '');
    assert.equal(await test.catalog.search(), false);
    assert.equal(reads, 2, 'Explicit search still reads the actual current draft');
  });

  it('flags a mismatched build and does not change the project target without explicit consent', async () => {
    const test = setup(), project = await imported(test, false);
    assert.equal(project.semantics.targets.engine, '0.304.7');
    assert.match(test.element('catalogStatus').textContent, /Target build differs/);
    const button = test.element('catalogResults').querySelector('[data-catalog-item="30001"]');
    assert.equal(button.disabled, true); button.disabled = false; button.click();
    assert.match(test.element('catalogStatus').textContent, /CATALOG_TARGET_MISMATCH/);
    assert.equal(test.element('catalogSelectedId').value, '');
  });

  it('binds the exact source bytes, including an XML UTF-8 BOM, without silently normalizing the fingerprint', async () => {
    const test = setup(); await test.file(source); test.prepare(); test.element('catalogSetTarget').checked = true;
    const originalBytes = new TextEncoder().encode('\uFEFF' + xml);
    test.putFile('catalogConfig', originalBytes);
    assert.equal(await test.catalog.import(), true, test.element('catalogStatus').textContent);
    const provenance = JSON.parse(test.ui.controller.project().semantics.catalogs[0].provenance);
    assert.equal(provenance.blockConfigSha256, createHash('sha256').update(originalBytes).digest('hex'));
    assert.notEqual(provenance.blockConfigSha256, createHash('sha256').update(xml).digest('hex'));
    assert.equal(test.element('catalogResults').querySelector('[data-catalog-item="30001"]').disabled, false);
  });

  it('exports/imports a complete private backup only with consent, and never grants trust from that backup', async () => {
    const test = setup(), project = await imported(test), before = test.ui.controller.export();
    test.accept(false); assert.equal(await test.ui.export(), false); assert.equal(test.downloads.length, 0);
    test.accept(true); test.element('projectExport').click(); await settle(() => test.downloads.length === 1);
    const backup = JSON.parse(await test.downloads[0].text());
    assert.equal(backup.format, 'npc-project-backup'); assert.match(test.names[0], /\.npc-backup\.json$/);
    assert.deepEqual((await validateProjectBundle(backup, true)).project, JSON.parse(before));
    assert.match(test.prompts.at(-1), /private derived catalogue/);
    assert.equal(test.ui.controller.export(), before);
    assert.equal(await test.ui.export(), true, 'public export API awaits a resource backup too');
    const fresh = setup(); await fresh.file(source); const retained = fresh.ui.controller.export();
    fresh.accept(false); assert.equal(await fresh.file(JSON.stringify(backup), 'copy.npc-backup.json'), false);
    assert.equal(fresh.ui.controller.export(), retained);
    fresh.accept(true); assert.equal(await fresh.file(JSON.stringify(backup), 'copy.npc-backup.json'), true);
    fresh.element('catalogChoice').value = 'catalog'; await fresh.catalog.search();
    assert.match(fresh.element('catalogStatus').textContent, /not independently verified/);
    const button = fresh.element('catalogResults').querySelector('[data-catalog-item="30001"]');
    assert.equal(button.disabled, true); button.disabled = false; button.click();
    assert.match(fresh.element('catalogStatus').textContent, /CATALOG_TARGET_MISMATCH/);
    assert.equal(await fresh.ui.resources.target(project.semantics.resources[0].sha256), undefined);
    fresh.accept(false); assert.equal(await fresh.ui.exportOriginal(), false); assert.equal(fresh.downloads.length, 0);
    fresh.accept(true); assert.equal(await fresh.ui.exportOriginal(), true);
    assert.deepEqual(JSON.parse(await fresh.downloads[0].text()), backup);
    // A metadata-only document cannot remove the local resource's private classification.
    const publicDocument = structuredClone(project); publicDocument.semantics.resources[0].private = false;
    assert.equal(await test.file(serializeNpcProject(publicDocument)), true);
    assert.equal(await test.ui.export(), false); assert.match(test.element('projectStatus').textContent, /PROJECT_RESOURCE_PRIVACY_DOWNGRADE/);
  });

  it('refuses corrupt backup bytes, missing resource bodies and wrong import types without replacing the active project', async () => {
    const test = setup(); await test.file(new TextEncoder().encode(source)); const project = test.ui.controller.project(), before = test.ui.controller.export();
    const derived = await importProjectBlockCatalog(project, input, options);
    const backup = projectBackup(derived.project, [{ ...derived.entry, content: '' }]);
    assert.equal(await test.file(JSON.stringify(backup), 'bad.npc-backup.json'), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_RESOURCE_SIZE/); assert.equal(test.ui.controller.export(), before);
    assert.equal(await test.file('bad', 'bad.npc-backup.json'), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_INVALID_BUNDLE/);
    test.accept(false); assert.equal(await test.ui.exportOriginal(), false); assert.equal(test.downloads.length, 0);
    test.accept(true); assert.equal(await test.ui.exportOriginal(), true); assert.equal(await test.downloads[0].text(), 'bad');
    assert.equal(await test.file(JSON.stringify({ ...backup, document: '{}' }), 'bad.npc-backup.json'), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_INVALID_BUNDLE_DOCUMENT/);
    assert.equal(await test.file(serializeNpcProject(derived.project)), true);
    assert.equal(await test.ui.export(), false); assert.match(test.element('projectStatus').textContent, /PROJECT_RESOURCE_MISSING/);
    test.element('catalogChoice').value = 'catalog'; test.element('catalogQuery').dispatchEvent(new test.browser.Event('input'));
    await settle(() => test.element('catalogStatus').textContent.includes('PROJECT_RESOURCE_MISSING'));
    assert.equal(test.element('catalogResults').childElementCount, 0);
  });

  it('accepts an explicitly named large bundle without enlarging ordinary document limits, and guards the larger budget', async () => {
    const test = setup(); await test.file(source); const project = test.ui.controller.project();
    const backup = JSON.stringify(projectBackup(project, []));
    // Transport whitespace changes neither the bounded document nor its project identity.
    assert.equal(await test.file(backup + ' '.repeat(PROJECT_LIMITS.bytes), 'large.npc-backup.json'), true);
    const oversized = { target: { value: '', files: [{ name: 'oversized.npc-backup.json', size: PROJECT_BUNDLE_LIMITS.bytes + 1,
      arrayBuffer: () => { assert.fail('oversized bundle must not be read'); } }] } };
    assert.equal(await test.ui.onFileLoad(oversized), false);
    assert.match(test.element('projectStatus').textContent, /import budget/);
    const imported = await importProjectBlockCatalog(project, input, options), publicProject = structuredClone(imported.project);
    publicProject.semantics.resources[0].private = false;
    const publicBackup = projectBackup(publicProject, [imported.entry]), fresh = setup();
    assert.equal(await fresh.file(JSON.stringify(publicBackup), 'public.npc-backup.json'), true);
    assert.equal(fresh.prompts.some(text => text.includes('contains private resources')), false);
    assert.equal(await fresh.ui.export(), true);
  });

  it('retains valid staged data when application is refused, and refuses duplicate identities on retry', async () => {
    const test = setup(); await test.file(source); test.prepare();
    const original = test.ui.applyBusinessDraft;
    test.ui.applyBusinessDraft = async () => false;
    assert.equal(await test.catalog.import(), false);
    assert.match(test.element('catalogStatus').textContent, /staged, not applied/);
    assert.equal(test.ui.controller.project().semantics.catalogs.length, 0);
    assert.equal(test.ui.businessDraft().project.semantics.catalogs.length, 1);
    assert.equal(await test.catalog.import(), false);
    assert.match(test.element('catalogStatus').textContent, /CATALOG_PROJECT_INVALID/);
    test.ui.applyBusinessDraft = original;
    assert.equal(await original(test.ui.businessDraft().stamp), true);
    assert.equal(test.ui.controller.project().semantics.catalogs.length, 1);
  });

  it('bounds and validates files before storing or staging any catalogue and releases the busy state after failure', async () => {
    const test = setup(); await test.file(source);
    assert.equal(await test.catalog.import(), false); assert.match(test.element('catalogStatus').textContent, /CATALOG_FILES_REQUIRED/);
    test.prepare(); test.putFile('catalogConfig', xml, { size: CATALOG_LIMITS.sourceBytes + 1, arrayBuffer: () => { assert.fail('must not read'); } });
    assert.equal(await test.catalog.import(), false); assert.match(test.element('catalogStatus').textContent, /CATALOG_SOURCE_LIMIT/);
    test.prepare(); test.putFile('catalogConfig', Uint8Array.of(255));
    assert.equal(await test.catalog.import(), false); assert.match(test.element('catalogStatus').textContent, /encoded data|encoding/i);
    test.prepare(); test.putFile('catalogTypes', 'MOD_ORE=30001\nOLD=30001');
    assert.equal(await test.catalog.import(), false); assert.match(test.element('catalogStatus').textContent, /CATALOG_DUPLICATE_ID/);
    assert.equal(test.ui.controller.project().semantics.catalogs.length, 0);
    assert.equal(test.element('catalogImport').disabled, false);
    const unavailable = setup(null); await unavailable.file(source); unavailable.prepare();
    assert.equal(await unavailable.catalog.import(), false); assert.match(unavailable.element('catalogStatus').textContent, /PROJECT_RESOURCE_STORAGE_UNAVAILABLE/);
    assert.equal(unavailable.ui.controller.project().semantics.catalogs.length, 0);
  });

  it('rejects stale source reads, busy duplicate submits and detached selection controls', async () => {
    const test = setup(); await test.file(source); test.prepare(); let release;
    test.putFile('catalogConfig', xml, { arrayBuffer: () => new Promise(resolve => { release = resolve; }) });
    const importing = test.catalog.import(); assert.equal(await test.catalog.import(), false);
    test.element('projectJson').value = test.element('projectJson').value.replace('Hello', 'Newer draft');
    test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    const newer = test.element('projectJson').value;
    release(new TextEncoder().encode(xml)); assert.equal(await importing, false);
    assert.equal(test.element('projectJson').value, newer); assert.match(test.element('catalogStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.equal(test.ui.controller.project().semantics.catalogs.length, 0);
    const clean = setup(); await imported(clean);
    const detached = clean.element('catalogResults').querySelector('[data-catalog-item="30001"]');
    clean.element('catalogShopOnly').checked = true; detached.click();
    assert.match(clean.element('catalogStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    clean.element('catalogShopOnly').checked = false; clean.element('catalogChoice').value = ''; detached.click();
    assert.match(clean.element('catalogStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    clean.element('catalogChoice').value = 'catalog'; await clean.catalog.search(); detached.click();
    assert.equal(clean.element('catalogSelectedId').value, '');
    assert.match(clean.element('catalogStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
  });

  it('does not let old asynchronous resource queries overwrite newer queries or edits', async () => {
    const test = setup(); await imported(test); const original = test.ui.resources.entries; let release;
    test.ui.resources.entries = () => new Promise(resolve => { release = resolve; });
    test.element('catalogQuery').value = 'Old search'; test.element('catalogQuery').dispatchEvent(new test.browser.Event('input'));
    test.ui.resources.entries = original;
    test.element('catalogQuery').value = '30001'; await test.catalog.search();
    const expected = test.element('catalogResults').textContent, status = test.element('catalogStatus').textContent;
    release(await original(test.ui.controller.project())); await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(test.element('catalogResults').textContent, expected); assert.equal(test.element('catalogStatus').textContent, status);
    test.element('catalogChoice').value = ''; test.element('catalogChoice').dispatchEvent(new test.browser.Event('change'));
    await settle(() => test.element('catalogResults').childElementCount === 0);
    test.element('catalogShopOnly').dispatchEvent(new test.browser.Event('change'));
    test.ui.businessView = () => { throw new Error('business unavailable'); };
    test.catalog.refresh(); assert.match(test.element('catalogStatus').textContent, /business unavailable/);
  });

  it('refuses changed source hashes and unavailable IDs even when disabled controls are forcibly invoked', async () => {
    const test = setup(); await imported(test);
    for (const id of ['2', '3', '4']) {
      const button = test.element('catalogResults').querySelector('[data-catalog-item="' + id + '"]');
      button.disabled = false; button.click(); assert.match(test.element('catalogStatus').textContent, /CATALOG_ITEM_UNAVAILABLE/);
    }
    const original = test.ui.resources.target;
    test.ui.resources.target = async hash => ({ ...await original(hash), blockConfigSha256: 'a'.repeat(64) });
    await assert.rejects(test.catalog.search(), /CATALOG_LOCAL_TARGET_MISMATCH/);
    assert.equal(test.element('catalogResults').childElementCount, 0);
    // Non-admitted selectors cannot manufacture a catalogue row.
    const option = test.document.createElement('option'); option.value = 'missing'; test.element('catalogChoice').append(option);
    test.element('catalogChoice').value = 'missing'; await assert.rejects(test.catalog.search(), /CATALOG_REFERENCE/);
  });

  it('guards catalogue operations after asynchronous derivation/storage and keeps saved and newer draft authorities separate', async () => {
    for (const phase of ['entries', 'save']) {
      const test = setup(); await test.file(source); test.prepare();
      let release, started;
      const waiting = new Promise(resolve => { started = resolve; });
      test.ui.resources[phase] = () => { started(); return new Promise(resolve => { release = resolve; }); };
      const operation = test.catalog.import(); await waiting;
      test.element('projectJson').value = test.element('projectJson').value.replace('Hello', phase + ' newer');
      test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
      const newer = test.element('projectJson').value;
      release(phase === 'entries' ? [] : true);
      assert.equal(await operation, false); assert.match(test.element('catalogStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
      assert.equal(test.element('projectJson').value, newer); assert.equal(test.ui.controller.project().semantics.catalogs.length, 0);
    }
    const clicked = setup(); await clicked.file(source); clicked.prepare();
    clicked.element('catalogImport').click(); await settle(() => clicked.ui.controller.project().semantics.catalogs.length === 1);
    await settle(() => !clicked.element('catalogImport').disabled);
    assert.equal(clicked.ui.controller.project().semantics.catalogs[0].id, 'catalog');
    const failing = setup(); await failing.file(source); failing.prepare();
    failing.ui.applyBusinessDraft = async () => { throw new Error('apply denied'); };
    assert.equal(await failing.catalog.import(), false); assert.match(failing.element('catalogStatus').textContent, /apply denied/);
    assert.equal(failing.ui.businessDraft().project.semantics.catalogs.length, 1);
  });

  it('refuses stale asynchronous exports and imports and retains their original bytes for recovery', async () => {
    const test = setup(); await imported(test); const original = test.ui.resources.entries; let release;
    test.ui.resources.entries = () => new Promise(resolve => { release = resolve; });
    const exporting = test.ui.export();
    test.element('projectJson').value = '{newer'; test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    release(await original(test.ui.controller.project()));
    assert.equal(await exporting, false); assert.equal(test.downloads.length, 0);
    assert.match(test.element('projectStatus').textContent, /PROJECT_EDITOR_STALE_OPERATION/);
    const snapshot = test.ui.controller.export(), previousExport = test.ui.controller.export;
    test.ui.controller.export = () => '{invalid'; assert.equal(await test.ui.export(), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_RESOURCE_DOCUMENT_INVALID/);
    test.ui.controller.export = previousExport;
    const backup = projectBackup(JSON.parse(snapshot), await original(JSON.parse(snapshot))), fresh = setup();
    await fresh.file(source); let start;
    const waiting = new Promise(resolve => { start = resolve; });
    fresh.ui.resources.save = () => { start(); return new Promise(resolve => { release = resolve; }); };
    const importing = fresh.file(JSON.stringify(backup), 'saved.npc-backup.json'); await waiting;
    fresh.element('projectJson').value = '{newer-import'; fresh.element('projectJson').dispatchEvent(new fresh.browser.Event('input'));
    release(true); assert.equal(await importing, false);
    assert.equal(fresh.element('projectJson').value, '{newer-import');
    assert.match(fresh.element('projectStatus').textContent, /PROJECT_EDITOR_STALE_OPERATION/);
    assert.equal(fresh.ui.controller.project().semantics.resources.length, 0);
    // Invalidation while real backup hashing is pending, before any resource write.
    const hashing = setup(); await hashing.file(source);
    const originalDigest = globalThis.crypto.subtle.digest;
    const hashingStarted = new Promise(resolve => { start = resolve; });
    try {
      globalThis.crypto.subtle.digest = function (...args) { start(); return new Promise(resolve => { release = () => resolve(originalDigest.apply(this, args)); }); };
      const importingHash = hashing.file(JSON.stringify(backup), 'saved.npc-backup.json'); await hashingStarted;
      hashing.element('projectJson').value = '{newer-hash'; hashing.element('projectJson').dispatchEvent(new hashing.browser.Event('input'));
      release(); assert.equal(await importingHash, false);
      assert.match(hashing.element('projectStatus').textContent, /PROJECT_EDITOR_STALE_OPERATION/);
      assert.equal(hashing.ui.controller.project().semantics.resources.length, 0);
    } finally { globalThis.crypto.subtle.digest = originalDigest; }
  });

  it('includes private bytes in a manual replacement checkpoint and refuses replacement if resource consent is denied', async () => {
    const factory = new IDBFactory(); let denied = false;
    const host = { open(name, version) {
      if (denied && name === 'starmade-npc-projects-v1') throw new DOMException('Project storage denied', 'SecurityError');
      return factory.open(name, version);
    } };
    const test = setup(host as any); await imported(test); const before = test.ui.controller.export(); denied = true;
    test.browser.confirm = text => !text.includes('This backup contains private');
    assert.equal(await test.ui.clear(), false); assert.equal(test.ui.controller.export(), before);
    assert.match(test.element('projectStatus').textContent, /PROJECT_EDITOR_MANUAL_BACKUP_UNCONFIRMED/);
    assert.equal(test.downloads.length, 0);
    test.browser.confirm = () => true;
    await test.ui.clear();
    assert.notEqual(test.ui.controller.export(), before, 'replacement happens only after the complete private checkpoint');
    assert.equal(test.downloads.length, 1);
    const manual = JSON.parse(await test.downloads[0].text());
    assert.equal(manual.format, 'npc-project-backup'); assert.match(test.names[0], /manual-backup\.npc-backup\.json$/);
    assert.deepEqual((await validateProjectBundle(manual, true)).project, JSON.parse(before));
    assert.equal(test.ui.controller.project().semantics.catalogs.length, 0);
  });

  it('provides every catalogue label in all UI languages independently of authored dialogue locale', () => {
    const previousStorage = globalThis.localStorage;
    for (const locale of getAvailableLocales()) {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => locale } });
      const test = setup();
      for (const key of Object.keys(catalogEnglish)) {
        assert.equal(typeof catalogMessage(key), 'string'); assert.ok(catalogMessage(key).length > 0);
        if (locale !== 'en') assert.equal(catalogMessage(key), catalogTranslations[locale][key], key + ':' + locale);
      }
      assert.equal(test.element('projectCatalogPanel').querySelector('summary').textContent, catalogMessage('title'));
    }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: previousStorage });
    assert.throws(() => catalogMessage('missing'), /CATALOG_UNKNOWN_MESSAGE/);
  });
});
