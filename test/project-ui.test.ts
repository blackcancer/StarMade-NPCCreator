import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { createProjectUI } from '../ui/src/projectUi.js';
import { createProjectStore, PROJECT_DATABASE, PROJECT_DATABASE_VERSION } from '../ui/src/projectStore.js';
import { createRecoveryStore, RECOVERY_DATABASE } from '../ui/src/recoveryStore.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { serializeNpcProject, projectFromDialogue, createNpcProject, projectSemanticSnapshot } from '../src/project/NpcProject.js';
import { createIsolatedSimulationScenario } from '../src/simulation/SimulationDefaults.js';
import { projectFromOpaqueSource } from '../src/project/ProjectLuaImport.js';
import { PROJECT_LIMITS } from '../src/project/ProjectSchema.js';
import { setLocale } from '../ui/src/i18n.js';
import { campaignProjectFixture } from './campaign-fixtures.js';

registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
const lastKey = 'starmade-npc-project.last-v1';
const workspaceSource = (text = 'Hello') => JSON.stringify({ blocks: { languageVersion: 0, blocks: [
  { type: 'npc_greeting', fields: { TEXT: text, PROJECT_ID: 'ui_test', MODULE_ID: 'main' } },
] } });

describe('Default durable project browser workflow', () => {
  it('restores the exact last project and dialogue after localStorage navigation is lost', async () => {
    const indexedDB = new IDBFactory(), first = setup(indexedDB);
    await first.file(serializeNpcProject(campaignProjectFixture()));
    first.element('pendingDialogue').value = 'dialogue-trader'; first.element('pendingOpen').click();
    await settle(() => first.ui.controller.dialogueId() === 'dialogue-trader' && !first.ui.hasUnsavedWork());
    await first.ui.selectDialogue('dialogue-commander');
    const expected = first.ui.controller.export(), reopened = setup(indexedDB);
    assert.equal(reopened.browser.localStorage.getItem(lastKey), null);
    assert.equal(await reopened.ui.startup(), true);
    assert.equal(reopened.ui.controller.export(), expected);
    assert.equal(reopened.ui.controller.dialogueId(), 'dialogue-commander');
    assert.equal(reopened.ui.hasUnsavedWork(), false);
  });
  it('does not let a stale localStorage hint replace the committed navigation or manufacture a missing saved project', async () => {
    const indexedDB = new IDBFactory(), first = setup(indexedDB);
    await first.file(workspaceSource('Restore this authority'));
    const expected = first.ui.controller.export(), project = first.ui.controller.project();
    const reopened = setup(indexedDB);
    reopened.browser.localStorage.setItem(lastKey, JSON.stringify({ projectId: 'stale', dialogueId: 'stale' }));
    assert.equal(await reopened.ui.startup(), true); assert.equal(reopened.ui.controller.export(), expected);
    await new Promise<void>(resolve => {
      const opening = indexedDB.open(PROJECT_DATABASE, PROJECT_DATABASE_VERSION);
      opening.onsuccess = () => {
        const db = opening.result, tx = db.transaction('projects', 'readwrite'); tx.objectStore('projects').delete(project.project.id);
        tx.oncomplete = () => { db.close(); resolve(); };
      };
    });
    const missing = setup(indexedDB); assert.equal(await missing.ui.startup(), false);
    assert.equal(missing.ui.controller.project(), null); assert.equal(missing.workspace.getAllBlocks(false).length, 0);
    assert.match(missing.element('projectStatus').textContent, /PROJECT_NAVIGATION_MISSING_PROJECT/);
    assert.equal((await createProjectStore(indexedDB).list()).length, 0, 'no welcome project may overwrite a dangling durable cursor');
  });
  it('downloads one complete native script snapshot and refuses unapplied or uncaptured edits', async () => {
    const test = setup();
    assert.equal(await test.ui.exportPackage(), false);
    assert.equal(test.downloads.length, 0);
    const project = campaignProjectFixture();
    await test.file(serializeNpcProject(project));
    test.element('pendingDialogue').value = 'dialogue-recruiter'; test.element('pendingOpen').click();
    await settle(() => test.ui.controller.dialogueId() === 'dialogue-recruiter');
    await test.ui.controller.save();
    const before = test.ui.controller.export();
    test.element('projectExportPackage').click();
    await settle(() => test.downloads.length === 1);
    const pack = JSON.parse(await test.downloads[0].text());
    assert.equal(pack.scripts.length, 3); assert.equal(pack.selectedDialogueRef, 'dialogue-recruiter');
    assert.deepEqual(JSON.parse(test.element('projectDependencies').textContent), pack.dependencies);
    assert.equal(test.ui.controller.export(), before); assert.equal(test.element('projectDependencies').childElementCount, 0);
    test.element('projectJson').value = '{unapplied'; test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    assert.equal(await test.ui.exportPackage(), false); assert.equal(test.downloads.length, 1);
    assert.match(test.element('projectStatus').textContent, /PROJECT_PACKAGE_UNAPPLIED_JSON/);
    assert.equal(test.element('projectJson').value, '{unapplied');
    const other = setup(); await other.file(workspaceSource());
    other.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Not captured', 'TEXT');
    assert.equal(await other.ui.exportPackage(), false); assert.equal(other.downloads.length, 0);
    assert.match(other.element('projectStatus').textContent, /AUTHORING_UNCAPTURED_WORKSPACE/);
    other.ui.changed(); await other.ui.controller.save();
    assert.equal(await other.ui.exportPackage(), true);
    assert.match(JSON.parse(await other.downloads[0].text()).scripts[0].lua, /Not captured/);
    assert.equal(await other.ui.loadNamedExample('delivery_quest'), true);
    other.element('projectCompatibility').click(); await settle(() => other.ui.simulationInputState().legacy);
    assert.equal(await other.ui.exportPackage(), false); assert.equal(other.downloads.length, 1);
    assert.match(other.element('projectStatus').textContent, /AUTHORING_BUSINESS_UNAVAILABLE/);
  });

  it('shows the failed dependency manifest without downloading a partly compilable package', async () => {
    const test = setup(), project = campaignProjectFixture();
    project.semantics.dialogues[2].rootNodeRef = null;
    await test.file(serializeNpcProject(project));
    test.element('pendingDialogue').value = 'dialogue-recruiter'; test.element('pendingOpen').click();
    await settle(() => test.ui.controller.dialogueId() === 'dialogue-recruiter');
    assert.equal(await test.ui.exportPackage(), false); assert.equal(test.downloads.length, 0);
    assert.deepEqual(JSON.parse(test.element('projectDependencies').textContent).npcRefs, ['commander', 'recruiter', 'trader']);
    assert.match(test.element('projectDiagnostics').textContent, /PROJECT_ROOT_REQUIRED/);
  });
  it('reports an uncaptured Blockly edit as unsaved before its queued event reaches the project store', async () => {
    const test = setup(); await test.file(workspaceSource());
    assert.equal(test.ui.hasUnsavedWork(), false);
    const before = test.ui.controller.export(), root = test.workspace.getBlocksByType('npc_greeting', false)[0];
    root.setFieldValue('Queued edit must not be lost', 'TEXT');
    assert.equal(test.ui.controller.export(), before, 'Blockly events are deliberately disabled in this fixture');
    assert.equal(test.ui.hasUnsavedWork(), true, 'a clean stored model does not prove the live workspace is captured');
    test.ui.changed(); await settle(() => !test.ui.hasUnsavedWork());
    assert.match(test.ui.controller.export(), /Queued edit must not be lost/);
    assert.equal(test.ui.hasUnsavedWork(), false);
  });
  const openWindows: JSDOM[] = [], workspaces: Blockly.Workspace[] = [];
  beforeEach(() => Blockly.Events.disable());
  afterEach(() => {
    for (const workspace of workspaces.splice(0)) workspace.dispose();
    for (const dom of openWindows.splice(0)) dom.window.close();
    Blockly.Events.enable();
  });

  function setup(indexedDB: IDBFactory | undefined = new IDBFactory()) {
    const dom = new JSDOM(shell, { url: 'https://project.test/' }); openWindows.push(dom);
    const browser = dom.window, document = browser.document, downloads: Blob[] = [], confirmations: string[] = [];
    Object.defineProperty(browser, 'indexedDB', { value: indexedDB, configurable: true });
    Object.defineProperty(browser, 'Blob', { value: Blob });
    browser.HTMLAnchorElement.prototype.click = () => {};
    browser.URL.createObjectURL = blob => { downloads.push(blob); return 'blob:owned-test'; };
    browser.URL.revokeObjectURL = () => {};
    let accept = true;
    browser.confirm = text => { confirmations.push(text); return accept; };
    const workspace = new Blockly.Workspace(); workspaces.push(workspace);
    let ui;
    const outputs: string[] = [];
    ui = createProjectUI({ Blockly, workspace, browser, regenerate: () => {
      try { outputs.push(ui.compile()); } catch (error) { outputs.push(String(error.message)); }
    } });
    const element = (id: string) => document.getElementById(id);
    const file = async (source: string | Uint8Array, name = 'legacy.json') => {
      const bytes = typeof source === 'string' ? new TextEncoder().encode(source) : source;
      const event = { target: { value: 'selected', files: [{ name, size: bytes.byteLength, type: 'application/octet-stream', arrayBuffer: async () => bytes }] } };
      const result = await ui.onFileLoad(event); assert.equal(event.target.value, ''); return result;
    };
    return { ui, browser, document, workspace, downloads, outputs, confirmations, element, file, accept: (value: boolean) => { accept = value; } };
  }
  async function settle(condition: () => boolean) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.fail('Project UI action did not reach its asserted state');
  }
  async function seed(indexedDB: IDBFactory, database: string, storeName: string, key: string, record: unknown, version?: number) {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(database, version);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, transaction = db.transaction(storeName, 'readwrite');
        transaction.objectStore(storeName).put(record, key);
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    });
  }

  it('autosaves the complete authoritative model, reloads stable identities and leaves recovery-v1 untouched', async () => {
    const indexedDB = new IDBFactory(), first = setup(indexedDB);
    assert.equal(await first.file(workspaceSource()), true);
    const original = first.ui.controller.export(), project = first.ui.controller.project();
    assert.equal(first.ui.hasUnsavedWork(), false);
    first.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Uncaptured view', 'TEXT');
    assert.throws(() => first.ui.compile(), /AUTHORING_UNCAPTURED_WORKSPACE/);
    assert.match(first.ui.controller.compile().lua!, /Hello/); assert.doesNotMatch(first.ui.controller.compile().lua!, /Uncaptured/);
    first.ui.changed(); await first.ui.controller.save();
    assert.match(first.ui.compile(), /Uncaptured view/);
    const saved = first.ui.controller.export();
    assert.deepEqual(first.ui.controller.project().semantics.nodes.map(node => node.id), project.semantics.nodes.map(node => node.id));
    assert.notEqual(saved, original);
    assert.equal((await createProjectStore(indexedDB).read(project.project.id)).current, saved);
    assert.equal(await createRecoveryStore(indexedDB).read(), undefined);
    assert.equal(first.ui.export(), true);
    assert.equal(await first.downloads.at(-1).text(), saved);
    const second = setup(indexedDB);
    second.browser.localStorage.setItem(lastKey, first.browser.localStorage.getItem(lastKey));
    assert.equal(await second.ui.startup(), true);
    assert.equal(second.ui.controller.export(), saved); assert.equal(second.ui.hasUnsavedWork(), false);
    assert.match(second.ui.compile(), /Uncaptured view/);
    assert.equal(await second.ui.startup(), false);
  });

  it('shares inspector edits with the recoverable JSON draft and refuses stale, foreign and malformed replacements', async () => {
    const test = setup();
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_BUSINESS_UNAVAILABLE/);
    test.element('projectJson').value = '{initial-draft'; test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_BUSINESS_UNAVAILABLE/);
    await test.file(workspaceSource());
    const before = test.ui.controller.export(), draft = test.ui.businessDraft();
    assert.equal(draft.dirty, false); assert.deepEqual(draft.diagnostics, []);
    const next = structuredClone(draft.project); next.project.name = 'Draft name';
    const staged = test.ui.stageBusinessEdit(next, draft.stamp);
    assert.equal(staged.dirty, true); assert.equal(staged.project.project.name, 'Draft name');
    assert.equal(test.ui.controller.export(), before); assert.equal(test.ui.hasUnsavedWork(), true);
    assert.throws(() => test.ui.stageBusinessEdit(next, draft.stamp), /AUTHORING_STALE_BUSINESS_DRAFT/);
    const foreign = structuredClone(next); foreign.project.id = 'foreign';
    assert.throws(() => test.ui.stageBusinessEdit(foreign, staged.stamp), /AUTHORING_STALE_BUSINESS_DRAFT/);
    const invalid = structuredClone(next); invalid.semantics.dialogues = 'wrong';
    assert.throws(() => test.ui.stageBusinessEdit(invalid, staged.stamp), /PROJECT_INVALID_SHAPE/);
    assert.equal(test.ui.businessDraft().project.project.name, 'Draft name');
    assert.equal(await test.ui.applyBusinessDraft(draft.stamp), false); assert.match(test.element('projectStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.equal(await test.ui.applyBusinessDraft(staged.stamp), true); assert.equal(test.ui.hasUnsavedWork(), false);
    assert.equal(test.ui.controller.project().project.name, 'Draft name');
    const saved = test.ui.controller.export(), stamp = test.ui.businessDraft();
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Uncaptured', 'TEXT');
    assert.throws(() => test.ui.stageBusinessEdit(stamp.project, stamp.stamp), /AUTHORING_UNCAPTURED_WORKSPACE/);
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_UNCAPTURED_WORKSPACE/);
    assert.equal(test.ui.controller.export(), saved);
    test.ui.changed(); await test.ui.controller.save();
    test.element('projectJson').value = '{malformed'; test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_INVALID_BUSINESS_DRAFT/);
    assert.equal(test.element('projectJson').value, '{malformed'); assert.match(test.ui.controller.export(), /Uncaptured/);
    test.element('projectJson').value = serializeNpcProject(foreign); test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_INVALID_BUSINESS_DRAFT/);
    assert.equal(test.element('projectJson').value, serializeNpcProject(foreign));
  });

  it('refuses inspector rebasing after a Blockly capture or legacy switch while keeping exact unapplied JSON', async () => {
    const test = setup(); await test.file(workspaceSource());
    const draft = test.ui.businessDraft(); draft.project.project.name = 'JSON draft';
    test.ui.stageBusinessEdit(draft.project, draft.stamp);
    const retained = test.element('projectJson').value;
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Newer Blockly', 'TEXT'); test.ui.changed(); await test.ui.controller.save();
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.equal(test.element('projectJson').value, retained); assert.match(test.ui.controller.export(), /Newer Blockly/);
    assert.equal(await test.ui.loadNamedExample('delivery_quest'), true);
    test.element('projectCompatibility').click(); await settle(() => test.ui.simulationInputState().legacy);
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_BUSINESS_UNAVAILABLE/);
  });

  it('preserves unapplied JSON after blur/autosave, warns on unload and requires a draft backup before replacement', async () => {
    const test = setup(); await test.file(workspaceSource());
    const beforeId = test.ui.controller.project().project.id, draft = '{"unfinished":';
    test.element('projectJson').value = draft;
    test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    test.element('projectJson').blur(); test.ui.changed(); await test.ui.controller.save();
    assert.equal(test.element('projectJson').value, draft); assert.equal(test.ui.hasUnsavedWork(), true);
    assert.equal(await test.ui.exportOriginal(), true); assert.equal(await test.downloads.at(-1).text(), draft);
    test.accept(false); await test.ui.clear();
    assert.equal(test.ui.controller.project().project.id, beforeId); assert.equal(test.element('projectJson').value, draft);
    test.accept(true); await test.ui.clear();
    assert.notEqual(test.ui.controller.project().project.id, beforeId);
    assert.equal(await test.downloads.at(-1).text(), draft);
    assert.equal(test.element('projectJson').value, test.ui.controller.export());
    assert.equal(test.ui.hasUnsavedWork(), false);
    assert.ok(test.confirmations.some(text => text.includes('Unapplied JSON')));
  });

  it('applies complete business JSON and undoes/redoes replacement without importing stale presentation fields', async () => {
    const test = setup(); await test.file(workspaceSource());
    const before = test.ui.controller.export(), project = test.ui.controller.project();
    const changed = { ...project, semantics: { ...project.semantics,
      texts: project.semantics.texts.map(text => ({ ...text, values: { en: 'Business JSON edit' } })) } };
    test.element('projectJson').value = serializeNpcProject(changed);
    test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    test.element('projectJsonApply').click();
    await settle(() => test.ui.controller.project().semantics.texts[0].values.en === 'Business JSON edit' && !test.ui.hasUnsavedWork());
    assert.match(test.ui.compile(), /Business JSON edit/);
    assert.equal(test.workspace.getBlocksByType('npc_greeting', false)[0].getFieldValue('TEXT'), 'Business JSON edit');
    test.element('projectUndo').click(); await settle(() => test.ui.controller.export() === before && !test.ui.hasUnsavedWork());
    test.element('projectRedo').click(); await settle(() => /Business JSON edit/.test(test.ui.compile()) && !test.ui.hasUnsavedWork());
  });

  it('rejects implicit HSQLDB progression remapping in same-project JSON without changing model or stored checkpoint', async () => {
    const test = setup(); await test.file(workspaceSource());
    const before = test.ui.controller.export(), project = test.ui.controller.project();
    const next = { ...project, semantics: { ...project.semantics, namespaces: project.semantics.namespaces.map(namespace => ({ ...namespace, projectId: 'another_scope' })) } };
    assert.equal(await test.file(serializeNpcProject(next), 'edited.npc-project.json'), false);
    assert.match(test.element('projectStatus').textContent, /WORKSPACE_PERSISTENCE_SCOPE_CHANGED/);
    assert.equal(test.ui.controller.export(), before);
    assert.equal((await createProjectStore(test.browser.indexedDB).read(project.project.id)).current, before);
  });

  it('duplicates explicitly with shared or remapped progression, complete checkpoints and identity undo', async () => {
    const test = setup(); await test.file(workspaceSource());
    const initial = test.ui.controller.project();
    const scoped = { ...initial, semantics: { ...initial.semantics, namespaces: [
      { id: 'fork-namespace', projectId: 'shared', moduleId: 'main' },
      { id: 'fork-alias', projectId: 'shared', moduleId: 'main' },
      { id: 'fork-other-module', projectId: 'shared', moduleId: 'other' },
      { id: 'fork-other-project', projectId: 'another', moduleId: 'main' },
    ], dialogues: initial.semantics.dialogues.map(dialogue => ({ ...dialogue, namespaceRef: 'fork-namespace',
      persistence: { profile: 'hsqldb-world/v1', tables: [], features: ['memory'] } })) } };
    // A new document identity is the explicit import boundary for this fixture.
    const imported = { ...scoped, project: { ...scoped.project, id: 'fork-ui-original' } };
    assert.equal(await test.file(serializeNpcProject(imported), 'scoped.json'), true);
    const before = test.ui.controller.export(), source = test.ui.controller.project(), sourceId = source.project.id;
    test.accept(false); test.element('projectForkPreserve').click();
    await settle(() => test.confirmations.some(text => text.includes('SHARE')));
    assert.equal(test.ui.controller.export(), before);
    test.accept(true); test.element('projectForkPreserve').click();
    await settle(() => test.ui.controller.project().project.id !== sourceId && !test.ui.hasUnsavedWork());
    const shared = test.ui.controller.project(), sharedId = shared.project.id;
    assert.deepEqual(shared.semantics.namespaces, source.semantics.namespaces);
    assert.deepEqual(shared.semantics.nodes.map(node => node.id), source.semantics.nodes.map(node => node.id));
    assert.match(test.ui.compile(), /NPCC_PERSISTENCE_SCOPE_V1 shared main/);
    const storedSource = await createProjectStore(test.browser.indexedDB).read(sourceId);
    assert.equal(storedSource.current, before); assert.equal(storedSource.history.at(-1), before);
    test.element('projectForkRemap').click();
    await settle(() => test.ui.controller.project().project.id !== sharedId && !test.ui.hasUnsavedWork());
    const remapped = test.ui.controller.project(), namespaces = remapped.semantics.namespaces;
    assert.equal(namespaces[0].projectId, namespaces[1].projectId);
    assert.equal(namespaces[0].projectId, namespaces[2].projectId);
    assert.notEqual(namespaces[0].projectId, namespaces[3].projectId);
    assert.ok(namespaces.every(item => !['shared', 'another'].includes(item.projectId)));
    assert.match(test.ui.compile(), new RegExp('NPCC_PERSISTENCE_SCOPE_V1 ' + namespaces[0].projectId + ' main'));
    assert.ok(test.confirmations.some(text => text.includes('unused world namespaces are not guaranteed')));
    test.element('projectUndo').click(); await settle(() => test.ui.controller.project().project.id === sharedId && !test.ui.hasUnsavedWork());
    assert.match(test.ui.compile(), /NPCC_PERSISTENCE_SCOPE_V1 shared main/);
    test.element('projectRedo').click(); await settle(() => test.ui.controller.project().project.id === remapped.project.id && !test.ui.hasUnsavedWork());
    assert.match(test.ui.compile(), new RegExp('NPCC_PERSISTENCE_SCOPE_V1 ' + namespaces[0].projectId + ' main'));
  });

  it('retains model and original on unsupported remapping or absent project, without pretending world data was reset', async () => {
    const test = setup();
    assert.equal(await test.ui.duplicate('preserve'), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_EDITOR_NO_PROJECT/);
    assert.equal(await test.ui.loadNamedExample('delivery_quest'), true);
    const before = test.ui.controller.export();
    assert.equal(await test.ui.duplicate('remap'), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_FORK_REMAP_UNSUPPORTED/);
    assert.equal(test.ui.controller.export(), before);
    assert.equal(await test.ui.duplicate('unknown'), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_FORK_OPTIONS/);
    assert.equal(test.ui.controller.export(), before);
    assert.equal(await test.ui.duplicate('preserve'), true);
    assert.deepEqual(test.ui.controller.project().preservation, JSON.parse(before).preservation);
  });

  it('requires explicit dialogue selection and preserves unrelated NPCs through switching, checkpoints and history restore', async () => {
    const test = setup(); await test.file(workspaceSource());
    const first = test.ui.controller.project(), firstDialogue = test.ui.controller.dialogueId();
    let allocated = 0;
    const second = projectFromDialogue({ version: 1, name: 'Other NPC', root: 'root', nodes: [
      { id: 'root', kind: 'text', text: 'Second dialogue', duration: 0, choices: [] },
    ] }, first.semantics.targets, () => 'other-npc-' + ++allocated);
    const combined = { ...first, semantics: { ...first.semantics,
      npcs: [...first.semantics.npcs, ...second.semantics.npcs], dialogues: [...first.semantics.dialogues, ...second.semantics.dialogues],
      nodes: [...first.semantics.nodes, ...second.semantics.nodes], texts: [...first.semantics.texts, ...second.semantics.texts] } };
    assert.equal(await test.file(serializeNpcProject(combined), 'multiple.json'), false);
    assert.equal(test.ui.controller.project().semantics.dialogues.length, 1);
    assert.equal(test.element('pendingProject').hidden, false);
    const unknown = '{"format":"npc-project","schemaVersion":999}';
    assert.equal(await test.file(unknown, 'future.json'), false);
    assert.equal(await test.ui.exportOriginal(), true);
    assert.equal(await test.downloads.at(-1).text(), unknown);
    const secondDialogue = second.semantics.dialogues[0].id;
    test.element('pendingDialogue').value = secondDialogue; test.element('pendingOpen').click();
    await settle(() => test.ui.controller.dialogueId() === secondDialogue && !test.ui.hasUnsavedWork());
    assert.match(test.ui.compile(), /Second dialogue/);
    assert.equal(await test.ui.exportOriginal(), true);
    assert.equal(await test.downloads.at(-1).text(), serializeNpcProject(combined), 'pending selection retains its own original, not a later rejected file');
    assert.equal(test.ui.controller.project().semantics.npcs.length, 2);
    test.element('projectDialogue').value = firstDialogue;
    test.element('projectDialogue').dispatchEvent(new test.browser.Event('change'));
    await settle(() => test.ui.controller.dialogueId() === firstDialogue);
    const checkpoint = test.ui.controller.export();
    test.element('projectCheckpoint').click(); await settle(() => test.element('projectStatus').textContent === 'Project saved locally');
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Edit after checkpoint', 'TEXT');
    test.ui.changed(); await test.ui.controller.save();
    test.element('projectHistoryLoad').click(); await settle(() => test.element('projectHistory').options.length === 2);
    test.element('projectHistory').value = '1'; test.element('projectHistoryRestore').click();
    await settle(() => test.ui.controller.export() === checkpoint && !test.ui.hasUnsavedWork());
    assert.equal(test.ui.controller.project().semantics.npcs.length, 2);
    assert.ok(test.ui.controller.project().semantics.texts.some(text => text.values.en === 'Second dialogue'));
    test.element('projectRefresh').click(); await settle(() => test.element('savedProjects').options.length === 1);
    test.element('projectOpenSaved').click(); await settle(() => !test.element('pendingProject').hidden);
    test.element('pendingDialogue').value = firstDialogue; test.element('pendingOpen').click();
    await settle(() => test.element('pendingProject').hidden && !test.ui.hasUnsavedWork());
    assert.equal(test.ui.controller.export(), checkpoint);
  });

  it('opens, backs up, reloads and undoes an empty business project without fabricating a dialogue', async () => {
    const indexedDB = new IDBFactory(), test = setup(indexedDB); await test.file(workspaceSource());
    const before = test.ui.controller.export(), empty = createNpcProject('Empty business project', test.ui.controller.project().semantics.targets, () => 'empty-ui-project');
    assert.equal(await test.file(serializeNpcProject(empty), 'empty.npc-project.json'), true);
    assert.equal(test.ui.controller.dialogueId(), null);
    assert.equal(test.ui.controller.editable(), false); assert.equal(test.workspace.getAllBlocks(false).length, 0);
    assert.equal(test.ui.controller.project().semantics.dialogues.length, 0);
    assert.equal(test.ui.controller.export(), serializeNpcProject(empty));
    assert.throws(() => test.ui.compile(), /PROJECT_DIALOGUE_NOT_FOUND/);
    assert.throws(() => test.ui.controller.compileLegacy(), /PROJECT_LEGACY_EXPORT_UNAVAILABLE/);
    const reopened = setup(indexedDB);
    reopened.browser.localStorage.setItem(lastKey, test.browser.localStorage.getItem(lastKey));
    assert.equal(await reopened.ui.startup(), true); assert.equal(reopened.ui.controller.export(), serializeNpcProject(empty));
    assert.equal(await test.ui.controller.undo(), true); assert.equal(test.ui.controller.export(), before);
    assert.equal(await test.ui.controller.redo(), true); assert.equal(test.ui.controller.export(), serializeNpcProject(empty));
  });

  it('retains future project files, invalid UTF-8 and unknown Lua byte-for-byte without replacing the current project', async () => {
    const test = setup(); await test.file(workspaceSource()); const before = test.ui.controller.export();
    const future = '{ "format": "npc-project", "schemaVersion": 999, "data": "exact" }';
    assert.equal(await test.file(future, 'future.json'), false);
    assert.equal(test.ui.controller.export(), before); assert.equal(await test.ui.exportOriginal(), true);
    assert.equal(await test.downloads.at(-1).text(), future);
    const invalid = new Uint8Array([0xef, 0xbb, 0xbf, 0xff, 0x00]);
    assert.equal(await test.file(invalid), false); assert.equal(test.ui.controller.export(), before);
    await test.ui.exportOriginal(); assert.deepEqual(new Uint8Array(await test.downloads.at(-1).arrayBuffer()), invalid);
    const lua = 'local arbitrary = function() error("DO NOT EXECUTE") end\n';
    assert.equal(await test.file(lua, 'opaque.lua'), true);
    assert.equal(test.ui.controller.editable(), false);
    assert.throws(() => test.ui.compile(), /PROJECT_OPAQUE_SEMANTICS/);
    assert.throws(() => test.ui.controller.compileLegacy(), /PROJECT_LEGACY_EXPORT_UNAVAILABLE/);
    await test.ui.exportOriginal(); assert.equal(await test.downloads.at(-1).text(), lua);
  });

  it('reads and copies valid legacy recovery but retains malformed/future envelopes without migration or writes', async () => {
    const indexedDB = new IDBFactory(), current = JSON.stringify({ state: JSON.parse(workspaceSource('Legacy recovery')), name: 'Recovered' });
    const record = { version: 1, revision: 4, current, previous: null };
    await seed(indexedDB, RECOVERY_DATABASE, 'checkpoints', 'editor', record);
    const valid = setup(indexedDB); assert.equal(await valid.ui.startup(), true);
    assert.match(valid.ui.compile(), /Legacy recovery/);
    assert.deepEqual(await createRecoveryStore(indexedDB).read(), record);
    const corruptDB = new IDBFactory(), future = { ...record, version: 99 };
    await seed(corruptDB, RECOVERY_DATABASE, 'checkpoints', 'editor', future);
    const corrupt = setup(corruptDB); assert.equal(await corrupt.ui.startup(), false);
    assert.equal(corrupt.ui.controller.project(), null); assert.equal(corrupt.workspace.getAllBlocks(false).length, 0);
    assert.match(corrupt.element('projectStatus').textContent, /RECOVERY_INVALID_RECORD/);
    await corrupt.ui.exportOriginal(); assert.deepEqual(JSON.parse(await corrupt.downloads.at(-1).text()), future);
    assert.deepEqual(await createRecoveryStore(corruptDB).read(), future);
  });

  it('discovers corrupt saved projects and exports their envelopes instead of overwriting them on startup', async () => {
    const indexedDB = new IDBFactory(), invalid = { version: 999, current: 'exact retained bytes', history: [], revision: 4 };
    await seed(indexedDB, PROJECT_DATABASE, 'projects', 'old-project', invalid);
    const test = setup(indexedDB);
    test.browser.localStorage.setItem(lastKey, JSON.stringify({ projectId: 'old-project', dialogueId: 'dialogue' }));
    assert.equal(await test.ui.startup(), false);
    assert.equal(test.ui.controller.project(), null);
    assert.match(test.element('projectStatus').textContent, /PROJECT_INVALID_CHECKPOINT/);
    await test.ui.exportOriginal(); assert.deepEqual(JSON.parse(await test.downloads.at(-1).text()), invalid);
    assert.deepEqual(await createProjectStore(indexedDB).list(), [{ key: 'old-project', record: invalid }]);
    assert.deepEqual(await createProjectStore(indexedDB).readRaw('old-project'), invalid);
    await assert.rejects(createProjectStore(indexedDB).read('old-project'), /PROJECT_INVALID_CHECKPOINT/);
  });

  it('reloads an admitted large project with independent history budgets instead of treating the whole envelope as one input file', async function () {
    this.timeout(15000);
    const indexedDB = new IDBFactory(), initial = setup(indexedDB); await initial.file(workspaceSource());
    const project = initial.ui.controller.project(), expanded = { ...project,
      presentation: { ...project.presentation, layout: { padding: 'x'.repeat(12 * 1024 * 1024) } } };
    const current = serializeNpcProject(expanded), record = { version: 1, projectId: project.project.id, revision: 4, current, history: [current, current] };
    assert.ok(new TextEncoder().encode(JSON.stringify(record)).length > 32 * 1024 * 1024);
    await seed(indexedDB, PROJECT_DATABASE, 'projects', project.project.id, record);
    const reopened = setup(indexedDB); reopened.browser.localStorage.setItem(lastKey, initial.browser.localStorage.getItem(lastKey));
    assert.equal(await reopened.ui.startup(), true);
    assert.equal(reopened.ui.controller.export(), current);
    assert.equal(reopened.ui.hasUnsavedWork(), false);
    assert.match(reopened.ui.compile(), /Hello/);
    assert.equal(await reopened.ui.exportOriginal(), true);
    assert.deepEqual(JSON.parse(await reopened.downloads.at(-1).text()), record);
    assert.deepEqual(await createProjectStore(indexedDB).read(project.project.id), record);
  });

  it('cancels file reads after JSON edits and leaves both the draft and business model intact', async () => {
    const test = setup(); await test.file(workspaceSource()); const before = test.ui.controller.export();
    let release;
    const reading = test.ui.onFileLoad({ target: { value: 'selected', files: [{ name: 'new.json', size: 20,
      arrayBuffer: () => new Promise(resolve => { release = resolve; }) }] } });
    test.element('projectJson').value = 'unapplied draft';
    test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    release(new TextEncoder().encode(workspaceSource('Late input')));
    assert.equal(await reading, false); assert.equal(test.ui.controller.export(), before);
    assert.equal(test.element('projectJson').value, 'unapplied draft');
    assert.match(test.element('projectStatus').textContent, /PROJECT_EDITOR_STALE_OPERATION/);
  });

  it('keeps pre-open commands non-destructive and exposes explicit errors for empty selections', async () => {
    const test = setup(); test.ui.changed();
    assert.equal(test.ui.hasUnsavedWork(), false);
    assert.equal(test.ui.export(), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_EDITOR_NO_PROJECT/);
    assert.equal(await test.ui.exportOriginal(), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_NO_ORIGINAL/);
    for (const [id, code] of [['projectCheckpoint', 'PROJECT_EDITOR_NO_PROJECT'], ['projectHistoryLoad', 'PROJECT_EDITOR_NO_PROJECT'],
      ['projectHistoryRestore', 'PROJECT_NO_HISTORY_SELECTION'], ['projectOpenSaved', 'PROJECT_NO_SAVED_SELECTION'],
      ['pendingOpen', 'PROJECT_EDITOR_DIALOGUE_SELECTION_REQUIRED']]) {
      test.element(id).click(); await settle(() => test.element('projectStatus').textContent.includes(code));
      assert.equal(test.ui.controller.project(), null);
    }
    test.element('projectUndo').click(); test.element('projectRedo').click();
    test.element('projectRefresh').click(); await settle(() => test.element('projectStatus').textContent === 'No saved projects');
    test.element('exampleSelect').value = '';
    assert.equal(await test.ui.loadExample(), false); assert.equal(await test.ui.loadNamedExample('constructor'), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_UNKNOWN_EXAMPLE/);
  });

  it('separates explicit legacy Lua export from typed compilation and never executes retained source', async () => {
    const test = setup(); assert.equal(await test.ui.loadNamedExample('delivery_quest'), true);
    assert.throws(() => test.ui.compile(), /PROJECT_OPAQUE_SEMANTICS/);
    test.element('projectCompatibility').click();
    await settle(() => test.element('projectStatus').textContent.includes('not typed IR'));
    assert.match(test.ui.compile(), /function create/);
    assert.equal(test.browser._npcState.nodes.length > 0, true);
    test.element('scriptName').value = ''; test.ui.changed(); await test.ui.controller.save();
    assert.equal(test.ui.controller.project().semantics.dialogues[0].name, 'my-npc');
    assert.throws(() => test.ui.compile(), /PROJECT_OPAQUE_SEMANTICS/);
    const raw = 'local opaque = "never execute this"', targets = test.ui.controller.project().semantics.targets;
    let next = 0;
    const opaque = projectFromOpaqueSource(raw, 'lua', 'Opaque business', targets, () => 'opaque-business-' + ++next, 'LUA_UNSUPPORTED_SOURCE');
    const direct = setup(); await direct.ui.controller.open(serializeNpcProject(opaque), opaque.semantics.dialogues[0].id);
    assert.equal(await direct.ui.exportOriginal(), true); assert.equal(await direct.downloads.at(-1).text(), raw);
    assert.equal(direct.ui.changed(), undefined); assert.equal(direct.workspace.getAllBlocks(false).length, 0);
    const workspaceOriginal = { ...opaque, preservation: { ...opaque.preservation,
      originals: opaque.preservation.originals.map(original => ({ ...original, kind: 'workspace' as const })) } };
    const other = setup(); await other.ui.controller.open(serializeNpcProject(workspaceOriginal), opaque.semantics.dialogues[0].id);
    assert.equal(await other.ui.exportOriginal(), true); assert.equal(await other.downloads.at(-1).text(), raw);
  });

  it('treats the export locale as business data, retaining UI-independent translations and missing-translation diagnostics', async () => {
    const test = setup(); await test.file(workspaceSource());
    const project = test.ui.controller.project(), translated = { ...project, semantics: { ...project.semantics,
      texts: project.semantics.texts.map(text => ({ ...text, values: { en: text.values.en, fr: 'Bonjour le joueur' } })) } };
    await test.file(serializeNpcProject(translated), 'translated.json');
    test.element('projectExportLocale').value = 'fr'; test.element('projectExportLocale').dispatchEvent(new test.browser.Event('change'));
    await settle(() => test.ui.controller.project().semantics.dialogueLocale === 'fr' && !test.ui.hasUnsavedWork());
    assert.match(test.ui.compile(), /Bonjour le joueur/);
    assert.equal(test.ui.controller.project().semantics.texts[0].values.en, 'Hello');
    test.element('projectExportLocale').value = 'ja'; test.element('projectExportLocale').dispatchEvent(new test.browser.Event('change'));
    await settle(() => test.ui.controller.project().semantics.dialogueLocale === 'ja' && !test.ui.hasUnsavedWork());
    assert.throws(() => test.ui.compile(), /PROJECT_MISSING_TRANSLATION/);
    assert.equal(test.ui.controller.project().semantics.texts[0].values.fr, 'Bonjour le joueur');
  });

  it('refuses oversized, unsupported and canceled inputs without touching current business data', async () => {
    const test = setup(); await test.file(workspaceSource()); const before = test.ui.controller.export();
    let reads = 0;
    const oversized = { target: { value: 'selected', files: [{ name: 'huge.json', size: PROJECT_LIMITS.bytes + 1, arrayBuffer: async () => { reads++; return new ArrayBuffer(0); } }] } };
    assert.equal(await test.ui.onFileLoad(oversized), false); assert.equal(reads, 0); assert.equal(oversized.target.value, '');
    assert.equal(await test.file('unsupported raw bytes', 'note.txt'), false);
    assert.match(test.element('projectStatus').textContent, /IMPORT_TYPE/);
    assert.equal(await test.ui.exportOriginal(), true); assert.equal(await test.downloads.at(-1).text(), 'unsupported raw bytes');
    assert.equal(await test.ui.onFileLoad({ target: { files: [] } }), false);
    assert.equal(await test.ui.onFileLoad({ target: {} }), false);
    test.accept(false); assert.equal(await test.file(workspaceSource('Canceled import')), false);
    assert.equal(test.ui.controller.export(), before);
    const directFailure = { target: { value: 'selected', files: [{ name: 'failure.json', size: 1, arrayBuffer: async () => { throw new Error('Read permission failure'); } }] } };
    assert.equal(await test.ui.onFileLoad(directFailure), false); assert.equal(test.ui.controller.export(), before);
    assert.match(test.element('projectStatus').textContent, /Read permission failure/);
    test.browser.URL.createObjectURL = () => { throw new Error('Download unavailable'); };
    assert.equal(test.ui.export(), false); assert.match(test.element('projectStatus').textContent, /Download unavailable/);
    assert.equal(test.ui.controller.export(), before);
  });

  it('copies legacy current/previous recovery deliberately and preserves raw envelopes for independent export', async () => {
    const indexedDB = new IDBFactory(), previous = JSON.stringify({ state: JSON.parse(workspaceSource('Before legacy replacement')), name: 'Previous' }),
      current = JSON.stringify({ state: JSON.parse(workspaceSource('Current legacy checkpoint')), name: 'Current' });
    const record = { version: 1, revision: 2, previous, current };
    await seed(indexedDB, RECOVERY_DATABASE, 'checkpoints', 'editor', record);
    const test = setup(indexedDB); await test.file(workspaceSource());
    await test.ui.restoreLegacy(true); assert.match(test.ui.compile(), /Before legacy replacement/);
    await test.ui.restoreLegacy(false); assert.match(test.ui.compile(), /Current legacy checkpoint/);
    await test.ui.exportLegacyRecovery(); assert.deepEqual(JSON.parse(await test.downloads.at(-1).text()), record);
    assert.deepEqual(await createRecoveryStore(indexedDB).read(), record);
    await seed(indexedDB, RECOVERY_DATABASE, 'checkpoints', 'editor', { ...record, previous: null });
    assert.equal(await test.ui.restoreLegacy(true), false); assert.match(test.element('projectStatus').textContent, /RECOVERY_NO_PREVIOUS/);
    assert.match(test.ui.compile(), /Current legacy checkpoint/);
  });

  it('requires explicit manual backup after storage denial, without claiming the draft was persisted', async () => {
    const noStore = setup(null);
    await noStore.file(workspaceSource()); const before = noStore.ui.controller.export(), id = noStore.ui.controller.project().project.id;
    assert.equal(noStore.ui.hasUnsavedWork(), true); assert.match(noStore.element('projectStatus').textContent, /PROJECT_STORAGE_UNAVAILABLE/);
    noStore.browser.confirm = text => !text.includes('Persistent storage is unavailable');
    await noStore.ui.clear(); assert.equal(noStore.ui.controller.export(), before);
    assert.match(noStore.element('projectStatus').textContent, /PROJECT_EDITOR_MANUAL_BACKUP_UNCONFIRMED/);
    noStore.browser.confirm = () => true; await noStore.ui.clear();
    assert.notEqual(noStore.ui.controller.project().project.id, id);
    assert.equal(await noStore.downloads.at(-1).text(), before);
    assert.equal(noStore.ui.hasUnsavedWork(), true);
  });

  it('treats denied navigation storage as optional while keeping authoritative IndexedDB recovery', async () => {
    const test = setup();
    Object.defineProperty(test.browser, 'localStorage', { value: {
      getItem: () => { throw new DOMException('Navigation denied', 'SecurityError'); },
      setItem: () => { throw new DOMException('Navigation denied', 'SecurityError'); },
    } });
    assert.equal(await test.ui.startup(), true);
    assert.equal(test.ui.hasUnsavedWork(), false);
    assert.ok(test.ui.controller.project()); assert.match(test.ui.compile(), /function create/);
  });

  it('retains drafts across refused navigation and keeps a pending multi-dialogue selection when replacement is canceled', async () => {
    const test = setup(); await test.file(workspaceSource());
    const before = test.ui.controller.export(), project = test.ui.controller.project(), id = test.ui.controller.dialogueId();
    const combined = { ...project, semantics: { ...project.semantics,
      dialogues: [...project.semantics.dialogues, { ...project.semantics.dialogues[0], id: 'second-dialogue', rootNodeRef: null }],
      npcs: project.semantics.npcs.map(npc => ({ ...npc, dialogueRefs: [...npc.dialogueRefs, 'second-dialogue'] })) } };
    await test.file(serializeNpcProject(combined), 'combined.json');
    test.element('pendingDialogue').value = 'second-dialogue'; test.accept(false); test.element('pendingOpen').click();
    await settle(() => test.confirmations.length > 1);
    assert.equal(test.element('pendingProject').hidden, false); assert.equal(test.ui.controller.export(), before);
    test.element('projectJson').value = '{"draft":'; test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    test.element('projectDialogue').value = id; test.element('projectDialogue').dispatchEvent(new test.browser.Event('change'));
    await settle(() => test.confirmations.some(text => text.includes('Unapplied JSON')));
    assert.equal(test.element('projectDialogue').value, id); assert.equal(test.ui.controller.export(), before);
    const count = test.confirmations.length; test.element('projectUndo').click();
    await settle(() => test.confirmations.length > count);
    assert.equal(test.ui.controller.export(), before); assert.equal(test.element('projectJson').value, '{"draft":');
    test.ui.import(); assert.equal(test.element('projectFile').type, 'file');
  });

  it('labels unreadable saved rows by key, preserves their raw envelope and treats missing history as empty', async () => {
    const factory = new IDBFactory(); await seed(factory, PROJECT_DATABASE, 'projects', 'unreadable', { version: 99, extra: 'Keep exact' });
    const test = setup(factory); await test.file(workspaceSource());
    test.element('projectRefresh').click(); await settle(() => test.element('savedProjects').options.length === 2);
    const row = [...test.element('savedProjects').options].find(option => option.textContent === 'unreadable'); assert.ok(row);
    test.element('savedProjects').value = row.value; const before = test.ui.controller.export();
    test.element('projectOpenSaved').click(); await settle(() => /PROJECT_INVALID_CHECKPOINT/.test(test.element('projectStatus').textContent));
    assert.equal(test.ui.controller.export(), before); await test.ui.exportOriginal();
    assert.deepEqual(JSON.parse(await test.downloads.at(-1).text()), { version: 99, extra: 'Keep exact' });
    const emptyFactory = new IDBFactory(), unsaved = setup(emptyFactory);
    const project = test.ui.controller.project(); await unsaved.ui.controller.open(before, project.semantics.dialogues[0].id);
    unsaved.element('projectHistoryLoad').click(); await settle(() => unsaved.element('projectHistory').options.length === 0);
    assert.equal(await createProjectStore(emptyFactory).read(project.project.id), undefined);
  });

  it('captures storage fixture failures and restores the host after actual open and transaction errors', async () => {
    const factory = new IDBFactory();
    const future = await new Promise<IDBDatabase>(resolve => { const request = factory.open(PROJECT_DATABASE, PROJECT_DATABASE_VERSION + 1); request.onsuccess = () => resolve(request.result); });
    future.close(); await assert.rejects(seed(factory, PROJECT_DATABASE, 'projects', 'bad', {}, 1), { name: 'VersionError' });
    const other = new IDBFactory(), interrupted = { open(database, version) {
      const request = other.open(database, version);
      request.addEventListener('success', () => {
        const db = request.result, original = db.transaction.bind(db);
        db.transaction = (...args) => { const transaction = original(...args); queueMicrotask(() => transaction.abort()); return transaction; };
      });
      return request;
    } };
    await assert.rejects(seed(interrupted, PROJECT_DATABASE, 'projects', 'bad', {}));
    assert.equal(await createProjectStore(other).readRaw('bad'), undefined);
  });

  it('imports localized examples as business text independently of the subsequent UI language', async () => {
    const test = setup();
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: test.browser.localStorage, configurable: true });
    try {
      setLocale('fr'); test.element('exampleSelect').value = 'welcome_kiosk'; assert.equal(await test.ui.loadExample(), true);
      const project = test.ui.controller.project(); assert.equal(project.semantics.dialogueLocale, 'fr');
      assert.ok(project.semantics.texts.every(text => typeof text.values.fr === 'string' && text.values.en === undefined));
      const before = test.ui.compile(); setLocale('en'); assert.equal(test.ui.compile(), before);
      test.element('scriptName').value = ''; test.ui.changed(); await test.ui.controller.save();
      assert.equal(test.ui.controller.project().semantics.dialogues[0].name, 'my-npc');
    } finally {
      setLocale('en'); Reflect.deleteProperty(globalThis, 'localStorage');
      Object.defineProperties(globalThis, Object.fromEntries([['localStorage', previous]].filter(([, descriptor]) => descriptor)));
    }
  });

  it('abandons startup recovery when a real workspace edit or a newer file read arrives first', async () => {
    const factory = new IDBFactory(), test = setup(factory);
    test.browser.localStorage.setItem(lastKey, JSON.stringify({ projectId: 'missing', dialogueId: 'missing' }));
    const startup = test.ui.startup(); test.workspace.newBlock('npc_greeting');
    assert.equal(await startup, false); assert.equal(test.ui.controller.project(), null);
    const empty = setup(factory); const booting = empty.ui.startup(); empty.ui.changed();
    assert.equal(await booting, false); assert.equal(empty.ui.controller.project(), null);
    const files = setup(); let release;
    const slow = { target: { value: 'selected', files: [{ name: 'slow.json', size: 1, type: '', arrayBuffer: () => new Promise(resolve => { release = resolve; }) }] } };
    const reading = files.ui.onFileLoad(slow); assert.equal(slow.target.value, ''); await files.file(workspaceSource('Later file'));
    const saved = files.ui.controller.export(); release(new TextEncoder().encode(workspaceSource('Slow file')));
    assert.equal(await reading, false); assert.equal(files.ui.controller.export(), saved);
    assert.match(files.ui.compile(), /Later file/); assert.match(files.element('projectStatus').textContent, /PROJECT_EDITOR_STALE_OPERATION/);
  });
  it('also abandons recovery when a user edit arrives during the project or legacy record read', async () => {
    for (const phase of ['project', 'legacy']) for (const mutation of ['workspace', 'epoch']) {
      const factory = new IDBFactory();
      if (phase === 'project') {
        const first = setup(factory); await first.file(workspaceSource('Preserve saved authority'));
      } else {
        await seed(factory, RECOVERY_DATABASE, 'checkpoints', 'editor', { version: 1, revision: 1,
          current: JSON.stringify({ state: JSON.parse(workspaceSource('Preserve legacy archive')), name: 'Archive' }), previous: null });
      }
      const store = createProjectStore(factory), before = await store.list();
      let test, projectOpens = 0, interrupted = false;
      const host = { open(database, version) {
        const request = factory.open(database, version);
        request.addEventListener('success', () => {
          if (database === PROJECT_DATABASE) projectOpens++;
          if (phase === 'project' && projectOpens === 2 || phase === 'legacy' && database === RECOVERY_DATABASE) {
            interrupted = true;
            if (mutation === 'workspace') test.workspace.newBlock('npc_greeting');
            else test.ui.changed();
          }
        });
        return request;
      } };
      test = setup(host); assert.equal(await test.ui.startup(), false); assert.equal(interrupted, true);
      assert.equal(test.ui.controller.project(), null); assert.deepEqual(await store.list(), before);
      assert.equal(test.workspace.getAllBlocks(false).length, mutation === 'workspace' ? 1 : 0);
    }
  });

  it('admits isolated scenarios through project history without duplicate authority or loss of stale drafts', async () => {
    const test = setup();
    const empty = createIsolatedSimulationScenario('fixture-a', 'dialogue-a', 'npc-a', 'Fixture');
    assert.equal(await test.ui.saveScenario(empty, ''), false);
    assert.equal(await test.ui.saveScenario({}, ''), false);
    await test.file(workspaceSource());
    const stamp = () => JSON.stringify([test.ui.controller.dialogueId(), projectSemanticSnapshot(test.ui.controller.project())]);
    const document = test.ui.controller.project(), dialogue = document.semantics.dialogues[0];
    const fixture = createIsolatedSimulationScenario('fixture-a', dialogue.id, dialogue.npcRef, 'Fixture');
    const before = test.ui.controller.export(), origin = stamp();
    assert.deepEqual(test.ui.simulationInputState(), { jsonDirty: false, legacy: false });
    assert.equal(await test.ui.saveScenario(fixture, origin), true);
    assert.equal(test.ui.controller.project().semantics.scenarios.length, 1);
    assert.equal(await test.ui.saveScenario({ ...fixture, name: 'Updated' }, stamp()), true);
    assert.equal(test.ui.controller.project().semantics.scenarios.length, 1);
    assert.equal(test.ui.controller.project().semantics.scenarios[0].name, 'Updated');
    assert.equal(await test.ui.saveScenario({ ...fixture, id: 'fixture-b' }, stamp()), true);
    assert.equal(await test.ui.saveScenario({ ...fixture, name: 'Updated again' }, stamp()), true);
    assert.deepEqual(test.ui.controller.project().semantics.scenarios.map(row => row.id), ['fixture-a', 'fixture-b']);
    const saved = test.ui.controller.export();
    assert.equal(await test.ui.saveScenario(fixture, origin), false); assert.equal(test.ui.controller.export(), saved);
    assert.equal(await test.ui.saveScenario({ ...fixture, id: dialogue.id }, stamp()), false);
    assert.match(test.element('projectStatus').textContent, /SIMULATION_INVALID_PROJECT/);
    assert.equal(test.ui.controller.export(), saved);
    test.element('projectUndo').click(); await settle(() => test.ui.controller.project().semantics.scenarios[0].name === 'Updated');
    test.element('projectUndo').click(); await settle(() => test.ui.controller.project().semantics.scenarios.length === 1);
    test.element('projectUndo').click(); await settle(() => test.ui.controller.project().semantics.scenarios[0].name === 'Fixture');
    test.element('projectUndo').click(); await settle(() => test.ui.controller.export() === before);
    test.element('projectRedo').click(); await settle(() => test.ui.controller.project().semantics.scenarios.length === 1);
    assert.equal(await test.ui.loadNamedExample('delivery_quest'), true);
    test.element('projectCompatibility').click(); await settle(() => test.ui.simulationInputState().legacy);
    const legacyDialogue = test.ui.controller.project().semantics.dialogues[0];
    const legacyFixture = createIsolatedSimulationScenario('legacy-fixture', legacyDialogue.id, legacyDialogue.npcRef, 'Not typed');
    assert.equal(await test.ui.saveScenario(legacyFixture, stamp()), false);
    assert.equal(await test.ui.saveScenario(fixture, stamp()), false);
    const reloaded = setup(); assert.equal(await reloaded.file(saved), true);
    const reloadedStamp = JSON.stringify([reloaded.ui.controller.dialogueId(), projectSemanticSnapshot(reloaded.ui.controller.project())]);
    reloaded.element('projectJson').value = 'Unapplied project draft'; reloaded.element('projectJson').dispatchEvent(new reloaded.browser.Event('input'));
    assert.equal(reloaded.ui.simulationInputState().jsonDirty, true);
    assert.equal(await reloaded.ui.saveScenario(fixture, reloadedStamp), false);
    assert.equal(reloaded.element('projectJson').value, 'Unapplied project draft');
    assert.equal(reloaded.ui.controller.export(), saved);
  });

  it('reports actual identity allocation denial without partially adopting the edited workspace', async () => {
    const test = setup(); await test.file(workspaceSource());
    const before = test.ui.controller.export(), id = test.ui.controller.project().project.id, uuid = test.browser.crypto.randomUUID;
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Retry this view', 'TEXT');
    try {
      test.browser.crypto.randomUUID = () => { throw new DOMException('Identity allocation denied', 'SecurityError'); };
      test.ui.changed(); assert.match(test.element('projectStatus').textContent, /Identity allocation denied/);
      assert.equal(test.ui.controller.export(), before);
      assert.equal((await createProjectStore(test.browser.indexedDB).read(id)).current, before);
      assert.equal(test.workspace.getBlocksByType('npc_greeting', false)[0].getFieldValue('TEXT'), 'Retry this view');
      assert.throws(() => test.ui.compile(), /AUTHORING_UNCAPTURED_WORKSPACE/);
    } finally { test.browser.crypto.randomUUID = uuid; }
    test.ui.changed(); await test.ui.controller.save(); assert.match(test.ui.compile(), /Retry this view/);
  });

  it('refuses export from a newer live workspace before capture, and accepts an exact visual undo without mutating the project', async () => {
    const test = setup(); await test.file(workspaceSource('Applied authority'));
    const before = test.ui.controller.export(), block = test.workspace.getBlocksByType('npc_greeting', false)[0];
    block.setFieldValue('Unapplied visual change', 'TEXT');
    assert.equal(test.ui.hasUnsavedWork(), true);
    assert.throws(() => test.ui.compile(), /AUTHORING_UNCAPTURED_WORKSPACE/);
    assert.equal(test.ui.controller.export(), before);
    block.setFieldValue('Applied authority', 'TEXT');
    assert.equal(test.ui.hasUnsavedWork(), false);
    assert.match(test.ui.compile(), /Applied authority/);
    assert.equal(test.ui.controller.export(), before);
  });
});
