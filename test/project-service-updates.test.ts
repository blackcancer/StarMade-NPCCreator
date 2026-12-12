/** Service edits and reviewed migrations retain authority through real sessions, controllers and recovery. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { createServiceModule, describeServiceModule } from '../src/project/ServiceModule.js';
import { publishServiceModuleRevision, migrateServiceModuleInstances } from '../src/project/ServiceRevision.js';
import { assertServiceProjectUpdate, sameServiceHistorySnapshot, sameServiceHistoryProjection } from '../src/project/ServiceUpdate.js';
import { createProjectSession } from '../src/project/ProjectSession.js';
import { serializeNpcProject, projectFromDialogue } from '../src/project/NpcProject.js';
import { createProjectStore } from '../ui/src/projectStore.js';
import { createProjectEditor } from '../ui/src/projectEditor.js';
import { createProjectUI } from '../ui/src/projectUi.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
registerAllBlocks(Blockly);

function fixture() {
  const source = campaignProjectFixture();
  const module = createServiceModule({ id: 'service-old', name: 'Toll', version: '1.0.0', service: 'toll', keyScope: 'none',
    bindings: { price: { parameter: 'price' }, x: 0, y: 1, z: 2, active: true } });
  source.semantics.modules = [module, { ...structuredClone(module), id: 'legacy-module', profile: 'opaque/future' }];
  source.semantics.moduleInstances = ['trader', 'commander'].map(npc => ({ id: 'instance-' + npc, name: npc, moduleRef: module.id,
    version: module.version, npcRef: npc, namespaceRef: 'ns-' + npc, parameters: { price: 50 } }));
  // Unknown retained modules have no instances and are not claimed executable.
  const revision = { ...module, id: 'service-new', version: '2.0.0', definition: { ...module.definition,
    bindings: { ...(module.definition.bindings as any), price: { parameter: 'newPrice' } } } };
  const published = publishServiceModuleRevision(source, module.id, revision);
  const request = { fromModuleRef: module.id, toModuleRef: revision.id, expectedDiff: published.diff, instances: [{ instanceRef: 'instance-trader',
    expected: { npcRef: 'trader', namespaceRef: 'ns-trader', parameters: { price: 50 } }, parameters: { newPrice: 75 } }] };
  const migrated = migrateServiceModuleInstances(published.project, request);
  return { source, module, published, request, migrated };
}

describe('Immutable service revisions at every project edit boundary', () => {
  it('rechecks exact reviewed service migrations at a cooperatively prepared commit, not at an earlier admission', async () => {
    const f = fixture(), session = createProjectSession(f.source, createProjectStore(new IDBFactory()));
    const original = session.export();
    const yieldTask = async () => {};
    // Force actual paced work without changing business topology or rules.
    f.migrated.presentation.navigation.rows = Array.from({ length: 6000 }, (_, i) => ({ index: i }));
    const prepared = await session.prepareUpdateAsync(serializeNpcProject(f.migrated), yieldTask);
    assert.throws(() => prepared.commit(), { code: 'SERVICE_EXPLICIT_MIGRATION_REQUIRED' });
    assert.equal(session.export(), original);
    const stale = structuredClone(f.request); stale.expectedDiff = null;
    assert.throws(() => prepared.commit([stale]), { code: 'SERVICE_MIGRATION_DIFF_STALE' });
    assert.equal(session.export(), original);
    prepared.commit([f.request]); assert.equal(session.export(), serializeNpcProject(f.migrated));
    assert.throws(() => prepared.commit([f.request]), { code: 'PROJECT_STALE_UPDATE' });
    assert.equal(session.undo(), true); assert.equal(session.export(), original);
  });
  it('authorizes staged candidates against live service rules and exact reviewed migrations only at commit', async () => {
    const f = fixture(), session = createProjectSession(f.source, createProjectStore(new IDBFactory())); await session.start();
    const original = session.export(), token = session.token();
    const changed = structuredClone(f.source); changed.semantics.modules[0].definition.keyScope = 'instance';
    const invalid = session.prepareUpdate(serializeNpcProject(changed));
    assert.throws(() => invalid.commit(), { code: 'SERVICE_PUBLISHED_REVISION_IMMUTABLE' });
    assert.equal(session.export(), original); assert.equal(session.token(), token); assert.equal(session.undo(), false);
    const migration = session.prepareUpdate(serializeNpcProject(f.migrated));
    assert.throws(() => migration.commit(), { code: 'SERVICE_EXPLICIT_MIGRATION_REQUIRED' });
    assert.equal(session.export(), original); assert.equal(session.token(), token);
    const request = structuredClone(f.request); request.expectedDiff = null;
    assert.throws(() => migration.commit([request]), { code: 'SERVICE_MIGRATION_DIFF_STALE' });
    assert.equal(session.export(), original);
    migration.commit([f.request]); assert.equal(session.export(), serializeNpcProject(f.migrated));
    assert.throws(() => invalid.commit(), { code: 'PROJECT_STALE_UPDATE' });
    assert.equal(session.undo(), true); assert.equal(session.export(), original);
  });
  it('describes independent native inputs/results/effects and permits append-only rules, names and local inputs', () => {
    const f = fixture(), before = serializeNpcProject(f.source), contract = describeServiceModule(f.module);
    assert.deepEqual(contract.inputs, { price: 'nonnegative-safe-integer' });
    assert.equal(contract.service, 'toll'); assert.equal(contract.keyScope, 'none'); assert.equal(contract.contract.effect, 'player.credits-and-npc-affinity-structure');
    assert.deepEqual(contract.contract.results, [0, 1, -1, -2, 2]);
    (contract.contract.results as number[]).push(99); (contract.inputs as any).price = 'changed';
    assert.deepEqual(describeServiceModule(f.module).contract.results, [0, 1, -1, -2, 2]);
    assert.deepEqual(describeServiceModule(f.module).inputs, { price: 'nonnegative-safe-integer' });
    assertServiceProjectUpdate(f.source, f.published.project);
    const next = structuredClone(f.source);
    next.semantics.modules[0].name = 'Display rename';
    next.semantics.modules[0].definition.bindings = { active: true, z: 2, y: 1, x: 0, price: { parameter: 'price' } };
    next.semantics.modules[1].definition = { nested: [{ b: false, a: null }] };
    next.semantics.moduleInstances[1].parameters.price = 90;
    next.semantics.moduleInstances.push({ ...next.semantics.moduleInstances[1], id: 'new-instance' });
    assertServiceProjectUpdate(f.source, next);
    next.semantics.moduleInstances = [];
    assert.throws(() => assertServiceProjectUpdate(f.source, next), { code: 'SERVICE_INSTANCE_IDENTITY_IMMUTABLE' });
    assert.equal(serializeNpcProject(f.source), before);
  });

  it('refuses JSON identity/profile/rule replacement, removed revisions and owner reassignment before any side effect', () => {
    const f = fixture(), before = serializeNpcProject(f.source);
    for (const mutate of [
      (next: any) => { next.semantics.modules[0].version = '1.0.1'; next.semantics.moduleInstances.forEach((row: any) => { row.version = '1.0.1'; }); },
      (next: any) => { next.semantics.modules[0].profile = 'opaque/future'; },
      (next: any) => { next.semantics.modules[1].profile = f.module.profile; },
      (next: any) => { next.semantics.modules[0].definition.bindings.price = 100; },
      (next: any) => { next.semantics.modules.shift(); next.semantics.moduleInstances = []; },
    ]) {
      const next = structuredClone(f.source); mutate(next);
      assert.throws(() => assertServiceProjectUpdate(f.source, next), { code: 'SERVICE_PUBLISHED_REVISION_IMMUTABLE' });
    }
    for (const key of ['npcRef', 'namespaceRef']) {
      const next = structuredClone(f.source); (next.semantics.moduleInstances[0] as any)[key] = key === 'npcRef' ? 'commander' : 'ns-commander';
      assert.throws(() => assertServiceProjectUpdate(f.source, next), { code: 'SERVICE_INSTANCE_OWNER_IMMUTABLE' });
    }
    assert.throws(() => assertServiceProjectUpdate(f.source, f.migrated), { code: 'SERVICE_EXPLICIT_MIGRATION_REQUIRED' });
    const staleVersion = structuredClone(f.source); staleVersion.semantics.moduleInstances[0].version = '2.0.0';
    assert.throws(() => assertServiceProjectUpdate(f.source, staleVersion), { code: 'SERVICE_EXPLICIT_MIGRATION_REQUIRED' });
    const address = structuredClone(f.source); address.semantics.namespaces.find(row => row.id === 'ns-trader')!.moduleId = 'different';
    assert.throws(() => assertServiceProjectUpdate(f.source, address), { code: 'SERVICE_INSTANCE_OWNER_IMMUTABLE' });
    const missingNamespace = structuredClone(f.source); missingNamespace.semantics.namespaces = [];
    assertServiceProjectUpdate(missingNamespace, structuredClone(missingNamespace));
    const unknown = structuredClone(f.source); unknown.semantics.moduleInstances.push({ ...structuredClone(unknown.semantics.moduleInstances[0]), id: 'future-instance', moduleRef: 'missing-module' });
    assertServiceProjectUpdate(unknown, structuredClone(unknown));
    assert.equal(serializeNpcProject(f.source), before);
  });

  it('recomputes explicit diffs/old-state/selected pins and refuses unrepresented, forged or repeated migrations', () => {
    const f = fixture();
    assertServiceProjectUpdate(f.source, f.migrated, [f.request]);
    const renamed = structuredClone(f.migrated); renamed.semantics.moduleInstances[0].name = 'Metadata rename';
    assertServiceProjectUpdate(f.source, renamed, [f.request]);
    for (const value of [null, {}, 'migration']) assert.throws(() => assertServiceProjectUpdate(f.source, f.migrated, value as any), { code: 'SERVICE_MIGRATION_REQUEST' });
    assert.throws(() => assertServiceProjectUpdate(f.source, f.migrated,
      [{ ...f.request, expectedDiff: { ...f.request.expectedDiff, changes: [] } }]), { code: 'SERVICE_MIGRATION_DIFF_STALE' });
    for (const mutate of [
      (next: any) => { next.semantics.moduleInstances[0].parameters.newPrice = 999; },
      (next: any) => { next.semantics.moduleInstances[0].npcRef = 'commander'; },
    ]) {
      const next = structuredClone(f.migrated); mutate(next);
      assert.throws(() => assertServiceProjectUpdate(f.source, next, [f.request]), { code: 'SERVICE_MIGRATION_CANDIDATE' });
    }
    const chain = { ...f.migrated, semantics: { ...f.migrated.semantics, modules: [...f.migrated.semantics.modules,
      { ...f.migrated.semantics.modules[2], id: 'service-third', version: '3.0.0' }] } };
    const second = publishServiceModuleRevision(f.migrated, 'service-new', chain.semantics.modules.at(-1)!);
    const request = { fromModuleRef: 'service-new', toModuleRef: 'service-third', expectedDiff: second.diff, instances: [
      { instanceRef: 'instance-trader', expected: { npcRef: 'trader', namespaceRef: 'ns-trader', parameters: { newPrice: 75 } }, parameters: { newPrice: 90 } }] };
    const twice = migrateServiceModuleInstances(second.project, request);
    assert.throws(() => assertServiceProjectUpdate(f.source, twice, [f.request, request]), { code: 'SERVICE_MIGRATION_DUPLICATE' });
    const removed = structuredClone(f.migrated); removed.semantics.moduleInstances.shift();
    assert.throws(() => assertServiceProjectUpdate(f.source, removed, [f.request]), { code: 'SERVICE_INSTANCE_IDENTITY_IMMUTABLE' });
  });

  it('keeps immutable edits/migrations atomic in a real session and permits only recorded history restores', async () => {
    const f = fixture(), store = createProjectStore(new IDBFactory()), session = createProjectSession(f.source, store);
    await session.start(); await session.save();
    const raw = session.export(), token = session.token();
    const changed = structuredClone(f.source); changed.semantics.modules[0].definition.keyScope = 'instance';
    assert.throws(() => session.update(changed), { code: 'SERVICE_PUBLISHED_REVISION_IMMUTABLE' });
    await assert.rejects(session.replace(changed, () => true), { code: 'SERVICE_PUBLISHED_REVISION_IMMUTABLE' });
    assert.equal(session.export(), raw); assert.equal(session.token(), token); assert.equal(session.undo(), false);
    assert.equal((await store.read(f.source.project.id)).revision, 1);
    session.update(f.migrated, token, [f.request]); await session.save();
    assert.equal(session.project().semantics.moduleInstances[0].moduleRef, 'service-new');
    assert.equal(session.undo(), true); assert.equal(session.export(), raw);
    assert.equal(session.redo(), true); assert.equal(session.project().semantics.moduleInstances[0].moduleRef, 'service-new');
    const historical = structuredClone(f.source); historical.presentation.workspaces = { 'dialogue-trader': { restored: true } };
    assert.equal(sameServiceHistorySnapshot(f.source, historical), true);
    assert.equal(sameServiceHistorySnapshot(f.source, changed), false);
    assert.throws(() => session.restoreHistory(historical, token), { code: 'PROJECT_STALE_UPDATE' });
    assert.throws(() => session.restoreHistory(changed), { code: 'PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE' });
    session.restoreHistory(historical); await session.save();
    assert.equal(session.project().semantics.moduleInstances[0].moduleRef, 'service-old');
    assert.deepEqual(session.project().presentation.workspaces, historical.presentation.workspaces);
    const recovered = createProjectSession(f.migrated, store); await recovered.start(true);
    assert.deepEqual(recovered.project().semantics.modules, f.source.semantics.modules);
  });

  it('guards actual editor JSON before cache/checkpoint replacement and preserves explicit migrations through undo/redo and reload', async () => {
    const f = fixture(), store = createProjectStore(new IDBFactory()), workspace = new Blockly.Workspace();
    let id = 0;
    const editor = createProjectEditor({ Blockly, workspace, store, targets: f.source.semantics.targets, allocate: () => 'guard-' + ++id });
    try {
      await editor.open(serializeNpcProject(f.source), 'dialogue-trader'); await editor.save();
      const raw = editor.export(), view = Blockly.serialization.workspaces.save(workspace), record = await store.read(f.source.project.id);
      const changed = editor.project(); changed.semantics.modules[0].definition.bindings.price = 100;
      await assert.rejects(editor.open(serializeNpcProject(changed), 'dialogue-trader'), /SERVICE_PUBLISHED_REVISION_IMMUTABLE/);
      await assert.rejects(editor.open(serializeNpcProject(f.migrated), 'dialogue-trader'), /SERVICE_EXPLICIT_MIGRATION_REQUIRED/);
      assert.equal(editor.export(), raw); assert.deepEqual(Blockly.serialization.workspaces.save(workspace), view);
      assert.deepEqual(await store.read(f.source.project.id), record);
      assert.equal(await editor.undo(), false);
      await editor.open(serializeNpcProject(f.migrated), 'dialogue-trader', () => true, false, [f.request]);
      assert.equal(editor.project().semantics.moduleInstances[0].moduleRef, 'service-new');
      assert.equal(editor.project().semantics.moduleInstances[1].moduleRef, 'service-old');
      assert.equal(await editor.undo(), true); assert.equal(editor.project().semantics.moduleInstances[0].moduleRef, 'service-old');
      assert.equal(await editor.redo(), true); await editor.save();
      const saved = await store.read(f.source.project.id);
      const reopened = createProjectEditor({ Blockly, workspace, store, targets: f.source.semantics.targets, allocate: () => 'reload-' + ++id });
      await reopened.open(saved.current, 'dialogue-trader');
      assert.deepEqual(reopened.project().semantics.moduleInstances, f.migrated.semantics.moduleInstances);
    } finally { workspace.dispose(); }
  });

  it('refuses a delete/save/recreate identity bypass and binds prepared history to unchanged business and retained originals', async () => {
    const f = fixture();
    f.source.preservation.originals = [{ id: 'existing-receipt', kind: 'project', source: '{}' }];
    f.source.preservation.migrations = [{ version: 1, adapter: 'blockly-authoring/v1', originalRef: 'existing-receipt', ids: {} }];
    const session = createProjectSession(f.source, createProjectStore(new IDBFactory()));
    await session.start(); await session.save(); const before = session.export();
    const deleted = structuredClone(f.source); deleted.semantics.moduleInstances.shift();
    assert.throws(() => session.update(deleted), { code: 'SERVICE_INSTANCE_IDENTITY_IMMUTABLE' });
    await session.save(); assert.equal(session.export(), before);
    const projection = structuredClone(f.source);
    projection.preservation.originals.push({ id: 'new-receipt', kind: 'project', source: 'owned inert receipt' });
    assert.equal(sameServiceHistoryProjection(f.source, projection), true);
    for (const mutate of [
      (next: any) => { next.semantics.moduleInstances[0].parameters.price = 999; },
      (next: any) => { next.preservation.opaque.push({ id: 'new-opaque', originalRef: 'new-receipt', ownerRef: null, code: 'draft', start: 0, end: 1 }); },
      (next: any) => { next.preservation.originals.shift(); },
      (next: any) => { next.preservation.migrations.shift(); },
    ]) {
      const next = structuredClone(projection); mutate(next);
      assert.equal(sameServiceHistoryProjection(f.source, next), false);
      assert.throws(() => session.prepareHistoryRestore(f.source, next), { code: 'PROJECT_HISTORY_PROJECTION_CHANGED' });
    }
    const commit = session.prepareHistoryRestore(f.source, projection);
    session.update({ ...f.source, project: { ...f.source.project, name: 'New edit' } });
    assert.throws(commit, { code: 'PROJECT_STALE_UPDATE' });
    assert.equal(session.project().project.name, 'New edit');
  });

  it('authorizes only actual stored history, refusing missing, malformed, stale or raced recovery receipts', async () => {
    const f = fixture(), real = createProjectStore(new IDBFactory());
    let mode = 'normal', session: ReturnType<typeof createProjectSession>;
    const store = { ...real, read: async (id: string) => {
      const record = await real.read(id);
      if (mode === 'race') session.update({ ...session.project(), project: { ...session.project().project, name: 'Raced edit' } });
      if (mode === 'stale') return { ...record!, revision: record!.revision + 1 };
      if (mode === 'malformed') return { ...record!, history: ['{invalid'] };
      if (mode === 'mixed') return { ...record!, history: ['{invalid', ...record!.history] };
      return record;
    } };
    session = createProjectSession(f.source, store); await session.start();
    await assert.rejects(session.authorizeSavedHistory(f.source), { code: 'PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE' });
    await session.save(true); session.update(f.migrated, session.token(), [f.request]); await session.save();
    mode = 'stale'; await assert.rejects(session.authorizeSavedHistory(f.source), { code: 'PROJECT_STALE_RECOVERY' });
    mode = 'malformed'; await assert.rejects(session.authorizeSavedHistory(f.source), { code: 'PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE' });
    mode = 'normal'; await assert.rejects(session.authorizeSavedHistory({ ...f.source, project: { ...f.source.project, name: 'Invented history' } }), { code: 'PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE' });
    mode = 'race'; await assert.rejects(session.authorizeSavedHistory(f.source), { code: 'PROJECT_STALE_UPDATE' });
    mode = 'mixed'; await session.authorizeSavedHistory(f.source);
    session.restoreHistory(f.source); assert.equal(session.project().semantics.moduleInstances[0].moduleRef, 'service-old');
    assert.throws(() => session.prepareHistoryRestore(f.migrated, f.source), { code: 'PROJECT_HISTORY_PROJECTION_CHANGED' });
  });

  it('restores real cacheless saved history without changing the view on an unauthorized restoration', async () => {
    const store = createProjectStore(new IDBFactory()), workspace = new Blockly.Workspace(); let serial = 0;
    const allocate = () => 'cacheless-' + ++serial, targets = fixture().source.semantics.targets;
    const original = projectFromDialogue({ version: 1, name: 'Cacheless history', root: 'root', nodes: [
      { id: 'root', kind: 'text', text: 'Hello', duration: 0, choices: [] }] }, targets, allocate);
    const raw = serializeNpcProject(original), dialogue = original.semantics.dialogues[0].id;
    await store.write(original.project.id, 0, raw, false); await store.write(original.project.id, 1, raw, true);
    const editor = createProjectEditor({ Blockly, workspace, store, targets, allocate });
    try {
      await assert.rejects(editor.open(raw, dialogue, () => true, false, [], true), /PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE/);
      await editor.open(raw, dialogue); await editor.save();
      workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Changed', 'TEXT'); editor.capture('Cacheless history'); await editor.save();
      const before = editor.export(), view = Blockly.serialization.workspaces.save(workspace);
      const invented = structuredClone(original); invented.semantics.texts[0].values.en = 'Unrecorded';
      await assert.rejects(editor.open(serializeNpcProject(invented), dialogue, () => true, false, [], true), /PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE/);
      assert.equal(editor.export(), before); assert.deepEqual(Blockly.serialization.workspaces.save(workspace), view);
      await editor.open(raw, dialogue, () => true, false, [], true);
      assert.match(editor.compile().lua, /Hello/); assert.equal(workspace.getBlocksByType('npc_greeting', false)[0].getFieldValue('TEXT'), 'Hello');
      assert.ok(editor.project().preservation.originals.length > original.preservation.originals.length);
      assert.equal(await editor.undo(), true); assert.match(editor.compile().lua, /Changed/);
    } finally { workspace.dispose(); }
  });

  it('applies reviewed migrations through the project UI, consuming draft selection only after success', async () => {
    const dom = new JSDOM(readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8'), { url: 'https://service-project.test/' });
    const browser = dom.window, workspace = new Blockly.Workspace();
    Object.defineProperty(browser, 'indexedDB', { value: new IDBFactory() }); Object.defineProperty(browser, 'Blob', { value: Blob });
    browser.confirm = () => true;
    browser.URL.createObjectURL = () => 'blob:service-update'; browser.URL.revokeObjectURL = () => {};
    browser.HTMLAnchorElement.prototype.click = () => {};
    try {
      const ui = createProjectUI({ Blockly, workspace, browser, regenerate: () => {} }), f = fixture();
      try {
      await ui.controller.open(serializeNpcProject(f.source), 'dialogue-trader'); await ui.selectDialogue('dialogue-trader');
      let draft = ui.businessDraft(); draft = ui.stageBusinessEdit(f.published.project, draft.stamp);
      assert.equal(await ui.migrateServices(f.request, 'stale'), false);
      assert.equal(await ui.migrateServices(f.request, draft.stamp), true);
      assert.equal(ui.controller.project().semantics.moduleInstances[0].moduleRef, 'service-new');
      const restore = ui.controller.project();
      await ui.controller.undo(); await ui.selectDialogue('dialogue-trader');
      draft = ui.businessDraft(); const selected = structuredClone(f.published.project); selected.presentation.navigation.serviceMigrations = { 'service-old': { draft: true } };
      draft = ui.stageBusinessEdit(selected, draft.stamp); assert.equal(await ui.migrateServices(f.request, draft.stamp), true);
      assert.deepEqual(ui.controller.project().semantics.moduleInstances, restore.semantics.moduleInstances);
      assert.equal(Object.hasOwn(ui.controller.project().presentation.navigation.serviceMigrations, 'service-old'), false);
      } finally { await ui.dispose(); }
    } finally { workspace.dispose(); dom.window.close(); }
  });
});
