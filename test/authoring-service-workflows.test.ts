/** Service property forms use real DOM, Blockly, project history and revision-checked IndexedDB. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { createServiceModule, describeServiceModule } from '../src/project/ServiceModule.js';
import { publishServiceModuleRevision, migrateServiceModuleInstances } from '../src/project/ServiceRevision.js';
import { serializeNpcProject, validateNpcProject } from '../src/project/NpcProject.js';
import { serviceSelection, serviceRevisionDraft, editServiceRevisionDraft, publishServiceRevisionDraft, editServiceInstance,
  serviceMigrationRequest, renderServiceInspector } from '../ui/src/authoringServices.js';
import { serviceMigrationDraft, editServiceMigrationDraft } from '../ui/src/authoringServices.js';
import { serviceEnglish, serviceTranslations } from '../ui/src/authoringServiceMessages.js';
import { authoringMessage } from '../ui/src/authoringMessages.js';
import { createProjectUI } from '../ui/src/projectUi.js';
import { createAuthoringUI } from '../ui/src/authoringUi.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { setLocale } from '../ui/src/i18n.js';
registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');

function fixture() {
  const project = campaignProjectFixture();
  const module = createServiceModule({ id: 'toll-old', name: 'Toll', version: '1.0.0', service: 'toll', keyScope: 'none',
    bindings: { price: { parameter: 'price' }, x: { parameter: 'position' }, y: 1, z: 2, active: { parameter: 'enabled' } } });
  project.semantics.modules = [module];
  project.semantics.moduleInstances = ['trader', 'commander'].map(npc => ({ id: 'toll-' + npc, name: npc, moduleRef: module.id,
    version: '1.0.0', npcRef: npc, namespaceRef: 'ns-' + npc, parameters: { price: 50, position: 0, enabled: true } }));
  return project;
}
function revision(project) {
  let draft = project;
  for (const [field, value] of Object.entries({ id: 'toll-new', name: 'New toll', version: '2.0.0',
    bindings: JSON.stringify({ price: { parameter: 'newPrice' }, x: { parameter: 'position' }, y: 1, z: 2, active: { parameter: 'enabled' } }) }))
    draft = editServiceRevisionDraft(draft, 'toll-old', field, value);
  return publishServiceRevisionDraft(draft, 'toll-old');
}

describe('Recoverable service authoring and explicit version migration', () => {
  it('describes module/instance/node identities and retains malformed revision text without changing published rules', () => {
    const project = fixture(), before = serializeNpcProject(project);
    assert.equal(serviceSelection(project, 'toll-old').instance, null);
    assert.equal(serviceSelection(project, 'toll-trader').module.id, 'toll-old');
    const referenced = structuredClone(project); referenced.semantics.nodes[1].entry = { serviceInstanceRef: 'toll-trader' };
    assert.equal(serviceSelection(referenced, 'root-trader').instance.id, 'toll-trader');
    assert.throws(() => serviceSelection(project, 'absent'), /AUTHORING_SERVICE_UNAVAILABLE/);
    const future = structuredClone(project); future.semantics.modules[0].profile = 'future';
    assert.throws(() => serviceSelection(future, 'toll-old'), /AUTHORING_SERVICE_UNAVAILABLE/);
    assert.deepEqual(serviceRevisionDraft(project, 'toll-old'), { id: '', name: 'Toll', version: '', service: 'toll',
      bindings: JSON.stringify(project.semantics.modules[0].definition.bindings, null, 2), keyScope: 'none' });
    let draft = project;
    for (const [field, value] of Object.entries({ id: 'draft-id', name: '<img src=x>', version: 'malformed', service: 'future', bindings: '{partial', keyScope: 'unknown' }))
      draft = editServiceRevisionDraft(draft, 'toll-old', field, value);
    assert.equal(serviceRevisionDraft(draft, 'toll-old').bindings, '{partial');
    assert.deepEqual(draft.semantics.modules, project.semantics.modules);
    assert.throws(() => publishServiceRevisionDraft(draft, 'toll-old'), SyntaxError);
    assert.throws(() => editServiceRevisionDraft(project, 'toll-old', '__proto__', 'bad'), /REVISION_FIELD/);
    assert.throws(() => editServiceRevisionDraft(project, 'toll-old', 'id', 1), /REVISION_FIELD/);
    for (const value of [null, [], {}, { ...serviceRevisionDraft(project, 'toll-old'), name: 1 }, { ...serviceRevisionDraft(project, 'toll-old'), extra: 'value' }]) {
      const broken = structuredClone(project); broken.presentation.navigation.serviceRevisions = { 'toll-old': value };
      assert.throws(() => serviceRevisionDraft(broken, 'toll-old'), /REVISION_DRAFT/);
    }
    const published = revision(project);
    assert.equal(published.project.semantics.modules.length, 2); assert.deepEqual(published.project.semantics.moduleInstances, project.semantics.moduleInstances);
    assert.equal(Object.hasOwn(published.project.presentation.navigation.serviceRevisions, 'toll-old'), false);
    assert.deepEqual(published.diff.changes.map(row => row.path), ['definition.bindings.price.parameter']);
    assert.equal(serializeNpcProject(project), before);
  });

  it('edits local literal inputs with exact types, retaining invalid drafts and invalidating only affected NPC caches', () => {
    const project = fixture(); project.presentation.workspaces = { 'dialogue-trader': {}, 'dialogue-commander': {}, 'dialogue-recruiter': {} };
    const before = serializeNpcProject(project);
    let next = editServiceInstance(project, 'toll-trader', 'name', 'Local label');
    assert.deepEqual(next.presentation.workspaces, project.presentation.workspaces);
    for (const [field, value, expected] of [['price', '75', 75], ['position', '-3', -3], ['enabled', 'false', false], ['enabled', 'true', true],
      ['price', '', ''], ['price', 'Infinity', 'Infinity'], ['price', '1.5', 1.5], ['enabled', 'unknown', 'unknown']]) {
      next = editServiceInstance(next, 'toll-trader', 'parameters.' + field, value);
      assert.equal(next.semantics.moduleInstances[0].parameters[field], expected);
    }
    assert.equal(next.semantics.moduleInstances[1].parameters.price, 50);
    assert.deepEqual(Object.keys(next.presentation.workspaces), ['dialogue-commander', 'dialogue-recruiter']);
    assert.ok(validateNpcProject(next).some(row => row.code === 'SERVICE_ACTION_INVALID'));
    for (const field of ['id', 'moduleRef', 'version', 'npcRef', 'namespaceRef', 'parameters.__proto__'])
      assert.throws(() => editServiceInstance(project, 'toll-trader', field, 'anything'), /INPUT_FIELD/);
    assert.throws(() => editServiceInstance(project, 'toll-trader', 'name', 1), /INPUT_VALUE/);
    assert.throws(() => editServiceInstance(project, 'toll-old', 'name', 'Name'), /SERVICE_INSTANCE/);
    const delivery = structuredClone(project);
    delivery.semantics.modules[0] = createServiceModule({ id: 'toll-old', name: 'Delivery', version: '1.0.0', service: 'delivery', keyScope: 'none',
      bindings: { questId: { parameter: 'quest' }, transitionId: { parameter: 'transition' } } });
    delivery.semantics.moduleInstances[0].parameters = { quest: 'delivery-quest', transition: 'handover' };
    assert.equal(editServiceInstance(delivery, 'toll-trader', 'parameters.quest', '0123').semantics.moduleInstances[0].parameters.quest, '0123');
    assert.equal(serializeNpcProject(project), before);
  });

  it('constructs exact reviewed requests without implicit selections, guessed inputs or owner/pin mutation', () => {
    const source = fixture(), published = revision(source).project;
    assert.deepEqual(serviceMigrationRequest(published, 'toll-old', 'toll-new', []).instances, []);
    const request = serviceMigrationRequest(published, 'toll-old', 'toll-new', [{ instanceRef: 'toll-trader',
      parameters: { newPrice: '75', position: '-3', enabled: 'false' } }]);
    assert.deepEqual(request.instances, [{ instanceRef: 'toll-trader', expected: { npcRef: 'trader', namespaceRef: 'ns-trader',
      parameters: { price: 50, position: 0, enabled: true } }, parameters: { newPrice: 75, position: -3, enabled: false } }]);
    const migrated = migrateServiceModuleInstances(published, request);
    assert.equal(migrated.semantics.moduleInstances[0].moduleRef, 'toll-new'); assert.equal(migrated.semantics.moduleInstances[1].moduleRef, 'toll-old');
    request.instances[0].expected.parameters.price = 999;
    assert.equal(published.semantics.moduleInstances[0].parameters.price, 50);
    assert.throws(() => serviceMigrationRequest(published, 'toll-old', 'toll-new', [{ instanceRef: 'missing', parameters: { newPrice: '75', position: '0', enabled: 'true' } }]), /MIGRATION_INSTANCE/);
    for (const rows of [null, {}, [null], [{}], [{ instanceRef: 1, parameters: {} }], [{ instanceRef: 'toll-trader', parameters: {} }],
      [{ instanceRef: 'toll-trader', parameters: { newPrice: 1, position: '0', enabled: 'true' } }]])
      assert.throws(() => serviceMigrationRequest(published, 'toll-old', 'toll-new', rows), /MIGRATION_INPUT/);
  });

  it('retains selected migration inputs as inert drafts and refuses malformed metadata or unowned controls', () => {
    const project = revision(fixture()).project, before = serializeNpcProject(project);
    assert.deepEqual(serviceMigrationDraft(project, 'toll-old'), { targetModuleRef: '', instances: [] });
    let draft = editServiceMigrationDraft(project, 'toll-old', { targetModuleRef: 'toll-new' });
    let state = serviceMigrationDraft(draft, 'toll-old');
    assert.equal(state.instances[0].selected, false); assert.equal(state.instances[0].parameters.newPrice, '');
    draft = editServiceMigrationDraft(draft, 'toll-old', { instanceRef: 'toll-trader', selected: true });
    draft = editServiceMigrationDraft(draft, 'toll-old', { instanceRef: 'toll-trader', parameter: 'newPrice', value: 'incomplete' });
    assert.equal(serviceMigrationDraft(draft, 'toll-old').instances[0].parameters.newPrice, 'incomplete');
    assert.equal(serviceMigrationDraft(draft, 'toll-old').instances[0].selected, true);
    assert.deepEqual(draft.semantics.moduleInstances, project.semantics.moduleInstances);
    const cleared = editServiceMigrationDraft(draft, 'toll-old', { targetModuleRef: '' });
    assert.deepEqual(serviceMigrationDraft(cleared, 'toll-old'), { targetModuleRef: '', instances: [] });
    const row = { instanceRef: 'toll-trader', selected: true, parameters: { price: '50' } };
    for (const value of [null, [], {}, { targetModuleRef: 1, instances: [] }, { targetModuleRef: 'toll-new', instances: {} },
      ...[null, {}, { ...row, instanceRef: 1 }, { ...row, selected: 'yes' }, { ...row, parameters: null }, { ...row, parameters: [] },
        { ...row, parameters: 'value' }, { ...row, parameters: { price: 1 } }].map(instance => ({ targetModuleRef: 'toll-new', instances: [instance] }))]) {
      const broken = structuredClone(project); broken.presentation.navigation.serviceMigrations = { 'toll-old': value };
      assert.throws(() => serviceMigrationDraft(broken, 'toll-old'), /MIGRATION_DRAFT/);
    }
    for (const command of [null, {}, { instanceRef: 'missing', selected: true }])
      assert.throws(() => editServiceMigrationDraft(draft, 'toll-old', command), /MIGRATION_INSTANCE/);
    for (const command of [{ instanceRef: 'toll-trader', selected: 'true' }, { instanceRef: 'toll-trader', parameter: 'price', value: '50' },
      { instanceRef: 'toll-trader', parameter: 'newPrice', value: 50 }, { instanceRef: 'toll-trader', extra: true }])
      assert.throws(() => editServiceMigrationDraft(draft, 'toll-old', command), /MIGRATION_CONTROL/);
    assert.equal(serializeNpcProject(project), before);
  });

  it('provides every service chrome key in all six interface locales without translating business data', () => {
    const check = nested => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const storage = new Map();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => storage.get(key), setItem: (key, value) => { storage.set(key, value); } } });
    try {
    for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
      setLocale(locale);
      const dictionary = locale === 'en' ? serviceEnglish : serviceTranslations[locale];
      assert.deepEqual(Object.keys(dictionary).sort(), Object.keys(serviceEnglish).sort());
      for (const [key, value] of Object.entries(dictionary)) { assert.ok(value.length > 0); assert.equal(authoringMessage(key), value); }
    }
    setLocale('en');
    if (nested) { check(false); assert.equal(globalThis.localStorage.getItem('starmade-npccreator.locale'), 'en'); }
    } finally { if (previous) Object.defineProperty(globalThis, 'localStorage', previous); else delete globalThis.localStorage; }
    };
    check(true);
  });

  it('publishes, reviews selected inputs, migrates one instance and preserves pins through actual UI history and recovery', async () => {
    const test = await setup();
    try {
      assert.equal(await test.authoring.selectEntity('toll-trader'), true);
      assert.equal(test.element('authoringEnabled').disabled, true); assert.equal(test.element('authoringAdd').disabled, true);
      assert.match(test.document.querySelector('[data-service-contract]').textContent, /player.credits-and-npc-affinity-structure/);
      test.input('[data-service-input="parameters.price"]', '65');
      assert.equal(JSON.parse(test.element('projectJson').value).semantics.moduleInstances[0].parameters.price, 65);
      assert.equal(test.ui.controller.project().semantics.moduleInstances[0].parameters.price, 50);
      test.click('[data-service-apply-inputs]'); await settle(() => test.ui.controller.project().semantics.moduleInstances[0].parameters.price === 65);
      await settle(() => !test.ui.hasUnsavedWork());
      test.authoring.refresh();
      for (const [field, value] of Object.entries({ id: 'toll-new', version: '2.0.0', bindings: JSON.stringify({ price: { parameter: 'newPrice' },
        x: { parameter: 'position' }, y: 1, z: 2, active: { parameter: 'enabled' } }) })) test.input('[data-service-revision-field="' + field + '"]', value);
      test.click('[data-service-publish]');
      assert.match(test.document.querySelector('[data-service-revision-diff]').textContent, /definition.bindings.price.parameter/);
      assert.deepEqual(test.ui.controller.project().semantics.modules.map(row => row.id), ['toll-old']);
      test.click('[data-service-apply-revision]'); await settle(() => test.ui.controller.project().semantics.modules.length === 2);
      await settle(() => !test.ui.hasUnsavedWork()); test.authoring.refresh();
      const target = test.document.querySelector('[data-service-target]'); target.value = 'toll-new'; target.dispatchEvent(new test.browser.Event('change'));
      assert.equal(test.document.querySelectorAll('[data-service-migrate-instance]:checked').length, 0);
      const checked = test.document.querySelector('[data-service-migrate-instance="toll-trader"]'); checked.checked = true; checked.dispatchEvent(new test.browser.Event('change'));
      test.input('[data-service-migrate-input="toll-trader.newPrice"]', '90');
      test.click('[data-service-review-migration]');
      let preview = JSON.parse(test.document.querySelector('[data-service-migration-diff]').textContent);
      assert.deepEqual(preview.instances.map(row => row.instanceRef), ['toll-trader']); assert.equal(preview.instances[0].expected.parameters.price, 65);
      assert.equal(preview.instances[0].parameters.newPrice, 90);
      test.input('[data-service-migrate-input="toll-trader.newPrice"]', '91');
      assert.equal(test.document.querySelector('[data-service-migrate]').disabled, true, 'changing inputs invalidates the reviewed request');
      test.click('[data-service-review-migration]'); test.click('[data-service-migrate]');
      await settle(() => test.ui.controller.project().semantics.moduleInstances[0].moduleRef === 'toll-new'); await settle(() => !test.ui.hasUnsavedWork());
      assert.equal(test.ui.controller.project().semantics.moduleInstances[0].parameters.newPrice, 91);
      assert.equal(test.ui.controller.project().semantics.moduleInstances[1].moduleRef, 'toll-old');
      assert.equal(await test.ui.controller.undo(), true); assert.equal(test.ui.controller.project().semantics.moduleInstances[0].moduleRef, 'toll-old');
      assert.equal(await test.ui.controller.redo(), true); await test.ui.controller.save();
      const reopen = await setup(test.indexedDB, false);
      try {
        assert.equal(await reopen.ui.startup(), true); assert.equal(reopen.ui.controller.project().semantics.moduleInstances[0].moduleRef, 'toll-new');
        assert.equal(reopen.ui.controller.project().semantics.moduleInstances[1].parameters.price, 50);
      } finally { await reopen.close(); }
    } finally { await test.close(); }
  });

  it('refuses malformed/stale forms and raw JSON rewrites, retaining backups and previous authority', async () => {
    const test = await setup();
    try {
      await test.authoring.selectEntity('toll-old');
      assert.equal(test.document.querySelector('[data-service-apply-inputs]'), null);
      test.input('[data-service-revision-field="bindings"]', '{broken'); test.click('[data-service-publish]');
      assert.match(test.element('authoringStatus').textContent, /refused/);
      assert.equal(JSON.parse(test.element('projectJson').value).presentation.navigation.serviceRevisions['toll-old'].bindings, '{broken');
      const staleInput = test.document.querySelector('[data-service-revision-field="id"]');
      const oldApply = test.document.querySelector('[data-service-apply-revision]');
      await test.authoring.selectEntity('delivery-quest');
      staleInput.value = 'stale'; staleInput.dispatchEvent(new test.browser.Event('input')); oldApply.click();
      assert.match(test.element('authoringStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
      const current = test.ui.controller.export(), changed = test.ui.controller.project(); changed.semantics.modules[0].definition.bindings.price = 999;
      test.element('projectJson').value = serializeNpcProject(changed); test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
      assert.equal(await test.ui.applyBusinessDraft(test.ui.businessDraft().stamp), false);
      assert.match(test.element('projectStatus').textContent, /SERVICE_PUBLISHED_REVISION_IMMUTABLE/);
      assert.equal(test.ui.controller.export(), current); assert.match(test.element('projectJson').value, /999/);
      assert.equal(await test.ui.migrateServices({}, 'obsolete'), false);
      assert.match(test.element('projectStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    } finally { await test.close(); }
  });

  it('preserves a saved migration selection on reload but requires a fresh review, including empty-selection refusal', async () => {
    // This fixture deliberately uses the normal afterEach teardown below.
    const test = await setup();
    let draft = test.ui.businessDraft(); draft = test.ui.stageBusinessEdit(revision(draft.project).project, draft.stamp);
    assert.equal(await test.ui.applyBusinessDraft(draft.stamp), true);
    await test.authoring.selectEntity('toll-old');
    const target = test.document.querySelector('[data-service-target]'); target.value = 'toll-new'; target.dispatchEvent(new test.browser.Event('change'));
    test.click('[data-service-review-migration]');
    assert.match(test.element('authoringStatus').textContent, /AUTHORING_SERVICE_MIGRATION_SELECTION/);
    const unreviewed = test.document.querySelector('[data-service-migrate]'); unreviewed.dispatchEvent(new test.browser.Event('click'));
    assert.match(test.element('authoringStatus').textContent, /AUTHORING_SERVICE_MIGRATION_REVIEW_REQUIRED/);
    const checkbox = test.document.querySelector('[data-service-migrate-instance="toll-trader"]'); checkbox.checked = true; checkbox.dispatchEvent(new test.browser.Event('change'));
    test.input('[data-service-migrate-input="toll-trader.newPrice"]', 'incomplete');
    assert.equal(await test.ui.applyBusinessDraft(test.ui.businessDraft().stamp), true);
    const reopened = await setup(test.indexedDB, false); assert.equal(await reopened.ui.startup(), true);
    await reopened.authoring.selectEntity('toll-old');
    assert.equal(reopened.document.querySelector('[data-service-target]').value, 'toll-new');
    assert.equal(reopened.document.querySelector('[data-service-migrate-instance="toll-trader"]').checked, true);
    assert.equal(reopened.document.querySelector('[data-service-migrate-input="toll-trader.newPrice"]').value, 'incomplete');
    assert.equal(reopened.document.querySelector('[data-service-migrate]').disabled, true);
    assert.equal(reopened.document.querySelector('[data-service-migration-diff]').textContent, '');
    assert.deepEqual(reopened.ui.controller.project().semantics.moduleInstances.map(row => row.moduleRef), ['toll-old', 'toll-old']);
  });

  it('keeps malformed saved service metadata available for JSON repair instead of fabricating a migration form', async () => {
    const test = await setup();
    let draft = test.ui.businessDraft(), next = revision(draft.project).project;
    next.presentation.navigation.serviceMigrations = { 'toll-old': { targetModuleRef: 'toll-new', instances: [] } };
    draft = test.ui.stageBusinessEdit(next, draft.stamp);
    await test.authoring.selectEntity('toll-old');
    assert.match(test.element('authoringStatus').textContent, /AUTHORING_SERVICE_MIGRATION_DRAFT/);
    assert.deepEqual(JSON.parse(test.element('projectJson').value).presentation.navigation.serviceMigrations['toll-old'].instances, []);
    assert.equal(test.ui.controller.project().semantics.modules.length, 1);
  });

  it('does not rebuild or discard form text when the guarded project host refuses apply', async () => {
    const dom = new JSDOM(shell, { url: 'https://refused-service.test/' }), document = dom.window.document;
    const source = revision(fixture()).project, original = serializeNpcProject(source), container = document.getElementById('authoringFields');
    let draft = { project: source, diagnostics: [], stamp: 'fixture' }, rebuilds = 0;
    const errors = [], host = { businessDraft: () => draft, stageBusinessEdit: project => { draft = { ...draft, project }; return draft; },
      applyBusinessDraft: async () => false, migrateServices: async () => false };
    try {
      renderServiceInspector({ projectUI: host, entityId: 'toll-trader', container, document, report: error => errors.push(error.message), rebuild: () => { rebuilds++; } });
      container.querySelector('[data-service-apply-inputs]').click(); container.querySelector('[data-service-apply-revision]').click();
      const target = container.querySelector('[data-service-target]'); target.value = 'toll-new'; target.dispatchEvent(new dom.window.Event('change'));
      const checkbox = container.querySelector('[data-service-migrate-instance="toll-trader"]'); checkbox.checked = true; checkbox.dispatchEvent(new dom.window.Event('change'));
      const value = container.querySelector('[data-service-migrate-input="toll-trader.newPrice"]'); value.value = '75'; value.dispatchEvent(new dom.window.Event('input'));
      container.querySelector('[data-service-review-migration]').click(); container.querySelector('[data-service-migrate]').click();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(rebuilds, 0); assert.equal(value.value, '75'); assert.deepEqual(errors, []); assert.equal(serializeNpcProject(source), original);
    } finally { dom.window.close(); }
  });

  const resources: (() => Promise<void>)[] = [];
  beforeEach(() => { Blockly.Events.disable(); setLocale('en'); });
  afterEach(async () => { for (const close of resources.splice(0)) await close(); Blockly.Events.enable(); });
  async function setup(indexedDB = new IDBFactory(), open = true) {
    const dom = new JSDOM(shell, { url: 'https://service-authoring.test/' }), browser = dom.window, document = browser.document;
    Object.defineProperty(browser, 'indexedDB', { value: indexedDB }); Object.defineProperty(browser, 'Blob', { value: Blob });
    browser.confirm = () => true; browser.HTMLAnchorElement.prototype.click = () => {};
    browser.URL.createObjectURL = () => 'blob:owned-services'; browser.URL.revokeObjectURL = () => {};
    const workspace = new Blockly.Workspace(); let authoring;
    const ui = createProjectUI({ Blockly, workspace, browser, regenerate: () => {}, onView: () => { if (authoring) authoring.refresh(); } });
    authoring = createAuthoringUI({ Blockly, workspace, projectUI: ui, document });
    const close = async () => { await ui.dispose(); workspace.dispose(); dom.window.close(); }; resources.push(close);
    if (open) { await ui.controller.open(serializeNpcProject(fixture()), 'dialogue-trader'); await ui.selectDialogue('dialogue-trader'); }
    return { browser, document, workspace, indexedDB, ui, authoring, close: () => { resources.splice(resources.indexOf(close), 1); return close(); },
      element: id => document.getElementById(id), click: selector => { const node = document.querySelector(selector); assert.ok(node, selector); node.focus(); node.click(); },
      input: (selector, value) => { const node = document.querySelector(selector); assert.ok(node, selector); node.focus(); node.value = value; node.dispatchEvent(new browser.Event('input')); } };
  }
  async function settle(condition) {
    for (let attempt = 0; attempt < 100; attempt++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 5)); }
    assert.fail('Service workflow did not settle');
  }
});
