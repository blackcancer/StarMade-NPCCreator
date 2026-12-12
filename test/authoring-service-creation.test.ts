/** Recoverable module/attachment forms with real project/Blockly/IndexedDB integration and refusal evidence. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { serializeNpcProject } from '../src/project/NpcProject.js';
import { appendProjectNpc } from '../src/project/ProjectCreation.js';
import { serviceCreationDraft, editServiceCreationDraft, finishServiceCreation, renderServiceCreation } from '../ui/src/authoringServiceCreation.js';
import { createProjectUI } from '../ui/src/projectUi.js';
import { createAuthoringUI } from '../ui/src/authoringUi.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { createProjectCreationUI } from '../ui/src/authoringCreation.js';
registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
const moduleFields = { id: 'created-service', name: '<b>Crew</b>', version: '1.0.0', service: 'recruitment', bindings: '{}', keyScope: 'none' };
const attachmentFields = { name: 'Crew', moduleRef: 'created-service', dialogueRef: 'new-2', ownerNodeRef: 'new-4',
  namespaceRef: 'new-3', parameters: '{}', label: 'Hire', text: 'Crew', results: JSON.stringify({ 0: 'Hired', '-2': 'Full', '-3': 'Faction' }),
  confirmationLabel: '', enablePersistence: 'false' };
function fixture() {
  let next = 0;
  return appendProjectNpc(campaignProjectFixture(), { name: 'New NPC', dialogueName: 'New dialogue', text: 'Menu',
    scope: { projectId: 'campaign', moduleId: 'new' } }, () => 'new-' + ++next).project;
}
function fill(project, kind, values) {
  for (const [key, value] of Object.entries(values)) project = editServiceCreationDraft(project, kind, key, value);
  return project;
}
describe('Recoverable service creation metadata', () => {
  it('keeps malformed JSON inert, consumes only the selected form and preserves old NPC/quest metadata', () => {
    const project = fixture(), before = serializeNpcProject(project);
    project.presentation.navigation.creation = { arbitrary: 'retained' };
    let draft = fill(project, 'module', moduleFields); draft = fill(draft, 'attachment', attachmentFields);
    assert.deepEqual(serviceCreationDraft(draft), { version: 1, module: moduleFields, attachment: attachmentFields });
    const malformed = editServiceCreationDraft(draft, 'module', 'bindings', '{unfinished');
    assert.throws(() => finishServiceCreation(malformed, 'module', () => assert.fail('No allocation')), SyntaxError);
    assert.equal(serviceCreationDraft(malformed).module.bindings, '{unfinished');
    const published = finishServiceCreation(draft, 'module', () => assert.fail('Module ID is explicit'));
    assert.equal(published.moduleId, moduleFields.id); assert.deepEqual(serviceCreationDraft(published.project).attachment, attachmentFields);
    assert.ok(Object.values(serviceCreationDraft(published.project).module).every(value => value === ''));
    let next = 0; const attached = finishServiceCreation(published.project, 'attachment', () => 'attached-' + ++next);
    assert.equal(attached.project.semantics.moduleInstances.length, 1);
    assert.deepEqual(serviceCreationDraft(attached.project).attachment, serviceCreationDraft(campaignProjectFixture()).attachment);
    assert.deepEqual(attached.project.presentation.navigation.creation, { arbitrary: 'retained' });
    assert.deepEqual(project.semantics.modules, []); assert.notEqual(serializeNpcProject(project), before, 'Only this test-owned metadata was changed');
    for (const [kind, key, value] of [['future', 'name', 'x'], ['module', 'future', 'x'], ['attachment', 'name', 1]])
      assert.throws(() => editServiceCreationDraft(project, kind, key, value), /SERVICE_CREATION_FIELD/);
    assert.throws(() => finishServiceCreation(project, 'future', () => 'unused'), /SERVICE_CREATION_KIND/);
    assert.throws(() => finishServiceCreation(editServiceCreationDraft(published.project, 'attachment', 'enablePersistence', ''), 'attachment', () => 'unused'), /SERVICE_CREATION_CONSENT/);
    const enabled = editServiceCreationDraft(published.project, 'attachment', 'enablePersistence', 'true');
    let second = 0; assert.equal(finishServiceCreation(enabled, 'attachment', () => 'enabled-' + ++second).project.semantics.moduleInstances.length, 1);
  });

  it('refuses unknown versions, non-string fields and closed-schema violations without replacing the saved draft', () => {
    const project = campaignProjectFixture(), base = serviceCreationDraft(project);
    for (const value of [null, [], {}, { ...base, version: 2 }, { ...base, extra: true }, { ...base, module: {} },
      { ...base, attachment: [] }, { ...base, module: { ...base.module, id: 1 } }, { ...base, attachment: { ...base.attachment, parameters: null } }]) {
      const altered = structuredClone(project); altered.presentation.navigation.serviceCreation = value;
      const before = serializeNpcProject(altered);
      assert.throws(() => serviceCreationDraft(altered), /SERVICE_CREATION_DRAFT/);
      assert.throws(() => editServiceCreationDraft(altered, 'module', 'name', 'safe'), /SERVICE_CREATION_DRAFT/);
      assert.equal(serializeNpcProject(altered), before);
    }
  });
});

describe('Service creation controls integrated with project authority', () => {
  const windows: JSDOM[] = [], workspaces: Blockly.Workspace[] = [];
  beforeEach(() => Blockly.Events.disable());
  const projectInterfaces = [];
  afterEach(async () => {
    await Promise.all(projectInterfaces.splice(0).map(ui => ui.dispose())); workspaces.splice(0).forEach(workspace => workspace.dispose()); windows.splice(0).forEach(dom => dom.window.close()); Blockly.Events.enable(); });
  function setup() {
    const dom = new JSDOM(shell, { url: 'https://services-creation.test/' }); windows.push(dom); const browser = dom.window, document = browser.document;
    Object.defineProperty(browser, 'indexedDB', { value: new IDBFactory() }); Object.defineProperty(browser, 'Blob', { value: Blob });
    browser.HTMLAnchorElement.prototype.click = () => {}; browser.URL.createObjectURL = () => 'blob:service'; browser.URL.revokeObjectURL = () => {}; browser.confirm = () => true;
    const workspace = new Blockly.Workspace(); workspaces.push(workspace); let authoring;
    const ui = createProjectUI({ Blockly, workspace, browser, regenerate: () => {}, onView: () => authoring.refresh() });
    projectInterfaces.push(ui);
    authoring = createAuthoringUI({ Blockly, workspace, projectUI: ui, document });
    const input = path => document.querySelector('[data-service-creation-field="' + path + '"]');
    const change = (path, value) => { const control = input(path); control.focus(); control.value = value;
      control.dispatchEvent(new browser.Event(control.tagName === 'SELECT' ? 'change' : 'input')); return control; };
    const load = async () => {
      const raw = serializeNpcProject(fixture());
      await ui.onFileLoad({ target: { value: '', files: [{ name: 'campaign.json', size: raw.length, arrayBuffer: async () => new TextEncoder().encode(raw) }] } });
      document.getElementById('pendingDialogue').value = 'new-2'; document.getElementById('pendingOpen').click();
      await settle(() => ui.controller.dialogueId() === 'new-2' && !ui.hasUnsavedWork());
    };
    return { ui, authoring, document, browser, workspace, input, change, load };
  }
  async function settle(condition) { for (let i = 0; i < 100; i++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 5)); } assert.fail('Service creation did not reach the asserted state'); }
  async function publish(test) {
    for (const [key, value] of Object.entries(moduleFields)) test.change('module.' + key, value);
    test.document.querySelector('[data-service-creation-submit="module"]').click();
    await settle(() => test.ui.controller.project().semantics.modules.length === 1 && !test.ui.hasUnsavedWork());
  }

  it('creates and attaches through real controls, retains central refs on navigation/reopen and supports recorded undo/redo', async () => {
    const test = setup(); await test.load(); const initial = test.ui.controller.export();
    await publish(test); assert.notEqual(test.ui.controller.export(), initial); assert.equal(test.document.querySelector('#authoringCreation b'), null);
    assert.equal(test.ui.controller.dialogueId(), 'new-2');
    for (const [key, value] of Object.entries(attachmentFields)) test.change('attachment.' + key, value);
    assert.match(test.document.querySelector('[data-service-creation-contract]').textContent, /"recruitment"/);
    assert.match(test.document.querySelector('[data-service-creation-contract]').textContent, /crew-full-or-already-in-team/);
    test.authoring.refresh(); assert.equal(test.input('attachment.enablePersistence'), test.document.activeElement);
    test.document.querySelector('[data-service-creation-submit="attachment"]').click();
    await settle(() => test.ui.controller.project().semantics.moduleInstances.length === 1 && !test.ui.hasUnsavedWork());
    const instance = test.ui.controller.project().semantics.moduleInstances[0];
    const service = test.ui.controller.project().semantics.nodes.find(row => row.entry.serviceInstanceRef === instance.id);
    assert.equal(test.workspace.getBlocksByType('npc_hire', false).length, 1); assert.ok(test.ui.controller.compile().lua);
    assert.equal(await test.authoring.selectEntity(instance.id), true); assert.ok(test.document.querySelector('[data-service-apply-inputs]'));
    test.document.getElementById('projectUndo').click(); await settle(() => test.ui.controller.project().semantics.moduleInstances.length === 0);
    test.document.getElementById('projectRedo').click(); await settle(() => test.ui.controller.project().semantics.moduleInstances.length === 1);
    assert.deepEqual(test.ui.controller.project().semantics.nodes.find(row => row.id === service.id).entry, { serviceInstanceRef: instance.id });
    assert.equal(await test.ui.selectDialogue('dialogue-commander'), true); assert.equal(await test.ui.selectDialogue('new-2'), true);
    assert.deepEqual(test.ui.controller.project().semantics.moduleInstances[0], instance);
    test.input('attachment.moduleRef').blur(); test.authoring.refresh();
    test.change('attachment.moduleRef', moduleFields.id); assert.match(test.document.querySelector('[data-service-creation-contract]').textContent, /recruitment/);
    test.change('attachment.moduleRef', ''); assert.equal(test.document.querySelector('[data-service-creation-contract]').textContent, '');
  });

  it('keeps missing references, partial JSON, stale controls and unknown metadata recoverable without changing live authority', async () => {
    const test = setup(); await test.load();
    const partial = test.change('module.bindings', '{unfinished'); test.document.querySelector('[data-service-creation-submit="module"]').click();
    await settle(() => test.document.getElementById('authoringStatus').textContent.includes('JSON'));
    assert.equal(test.ui.businessDraft().project.presentation.navigation.serviceCreation.module.bindings, '{unfinished');
    assert.deepEqual(test.ui.controller.project().semantics.modules, []);
    const raw = test.document.getElementById('projectJson'); raw.value = '{other-unfinished'; raw.dispatchEvent(new test.browser.Event('input'));
    partial.value = '{}'; partial.dispatchEvent(new test.browser.Event('input')); assert.equal(raw.value, '{other-unfinished');
    await test.ui.selectDialogue('dialogue-commander'); partial.dispatchEvent(new test.browser.Event('input'));
    await settle(() => test.document.getElementById('authoringStatus').textContent.includes('AUTHORING_STALE_BUSINESS_DRAFT'));
    let draft = test.ui.businessDraft(); const next = editServiceCreationDraft(draft.project, 'attachment', 'moduleRef', 'missing-module');
    next.semantics.nodes.find(row => row.id === 'result-trader').entry = { menuKind: 'npc_say_menu' };
    next.semantics.nodes.find(row => row.id === 'result-recruiter').entry = { menuKind: 'npc_confirm' };
    test.ui.stageBusinessEdit(next, draft.stamp); assert.equal(test.input('attachment.moduleRef').value, 'missing-module');
    assert.match(test.input('attachment.ownerNodeRef').textContent, /result-trader/);
    assert.doesNotMatch(test.input('attachment.ownerNodeRef').textContent, /result-recruiter/);
    assert.match(test.input('attachment.moduleRef').textContent, /Unresolved/);
    const oldSubmit = test.document.querySelector('[data-service-creation-submit="module"]');
    draft = test.ui.businessDraft(); draft.project.presentation.navigation.serviceCreation = { version: 2 };
    test.ui.stageBusinessEdit(draft.project, draft.stamp);
    assert.match(test.document.getElementById('authoringCreation').textContent, /AUTHORING_SERVICE_CREATION_DRAFT/);
    oldSubmit.click(); await settle(() => test.document.getElementById('authoringStatus').textContent.includes('AUTHORING_STALE_BUSINESS_DRAFT'));
    assert.deepEqual(test.ui.businessDraft().project.presentation.navigation.serviceCreation, { version: 2 });
  });

  it('retains complete inputs when the host declines apply and describes a preselected service on rebuild', async () => {
    const test = setup(); await test.load(); await publish(test);
    let draft = test.ui.businessDraft(), project = fill(draft.project, 'attachment', attachmentFields); test.ui.stageBusinessEdit(project, draft.stamp);
    const errors = [], refused = { ...test.ui, applyBusinessDraft: async () => false };
    const creation = createProjectCreationUI({ projectUI: refused, document: test.document, report: error => errors.push(error) }); creation.refresh();
    assert.match(test.document.querySelector('[data-service-creation-contract]').textContent, /recruitment/);
    test.document.querySelector('[data-service-creation-submit="attachment"]').click();
    await settle(() => test.ui.businessDraft().project.semantics.moduleInstances.length === 1);
    assert.equal(test.ui.controller.project().semantics.moduleInstances.length, 0); assert.equal(test.ui.hasUnsavedWork(), true);
    assert.equal(test.input('attachment.parameters').value, '{}', 'A declined Apply must not clear the displayed form'); assert.deepEqual(errors, []);
    await settle(() => serviceCreationDraft(test.ui.businessDraft().project).attachment.parameters === '{}');
    const retained = JSON.parse(serializeNpcProject(test.ui.businessDraft().project));
    assert.deepEqual(serviceCreationDraft(retained).attachment, attachmentFields, 'Export retains the complete declined form, not only visible fields');
    test.document.activeElement.blur(); creation.refresh();
    for (const [key, value] of Object.entries(attachmentFields)) assert.equal(test.input('attachment.' + key).value, value, 'Rebuilt field: ' + key);
    const stagedInstance = retained.semantics.moduleInstances[0];
    assert.equal(await test.ui.applyBusinessDraft(test.ui.businessDraft().stamp), true, 'Retry applies the already-created candidate rather than allocating a second service');
    assert.deepEqual(test.ui.controller.project().semantics.moduleInstances, [stagedInstance]);
    assert.deepEqual(serviceCreationDraft(test.ui.controller.project()).attachment, attachmentFields);
    const container = test.document.createElement('div');
    assert.throws(() => renderServiceCreation({ projectUI: refused, document: test.document, container,
      current: () => ({ project: { presentation: { navigation: { serviceCreation: null } } } }) }), /SERVICE_CREATION_DRAFT/);
    renderServiceCreation({ projectUI: test.ui, document: test.document, container,
      current: () => test.ui.businessView(), stage: assert.fail, mounted: assert.fail, refresh: assert.fail, report: assert.fail });
    assert.equal(container.querySelectorAll('[data-service-creation-submit]').length, 2);
  });

  it('retains a published candidate and exact form after a throwing apply without changing the controller', async () => {
    const test = setup(); await test.load();
    for (const [key, value] of Object.entries(moduleFields)) test.change('module.' + key, value);
    const errors = [], failed = { ...test.ui, applyBusinessDraft: async () => { throw new Error('HOST_APPLY_FAILED'); } };
    const creation = createProjectCreationUI({ projectUI: failed, document: test.document, report: error => errors.push(error) });
    test.document.activeElement.blur(); creation.refresh();
    test.document.querySelector('[data-service-creation-submit="module"]').click();
    await settle(() => errors.length === 1);
    assert.match(errors[0].message, /HOST_APPLY_FAILED/);
    assert.deepEqual(test.ui.controller.project().semantics.modules, []);
    assert.deepEqual(serviceCreationDraft(test.ui.businessDraft().project).module, moduleFields);
    const candidate = JSON.parse(serializeNpcProject(test.ui.businessDraft().project));
    assert.equal(candidate.semantics.modules[0].id, moduleFields.id);
    test.document.activeElement.blur(); creation.refresh();
    for (const [key, value] of Object.entries(moduleFields)) assert.equal(test.input('module.' + key).value, value);
    assert.equal(await test.ui.applyBusinessDraft(test.ui.businessDraft().stamp), true);
    assert.deepEqual(test.ui.controller.project().semantics.modules, candidate.semantics.modules);
  });

  it('never restores old form metadata over an edit made while Apply is pending', async () => {
    const test = setup(); await test.load();
    for (const [key, value] of Object.entries(moduleFields)) test.change('module.' + key, value);
    let release;
    const pending = new Promise<boolean>(resolve => { release = resolve; });
    const errors = [], deferred = { ...test.ui, applyBusinessDraft: () => pending };
    const creation = createProjectCreationUI({ projectUI: deferred, document: test.document, report: error => errors.push(error) });
    test.document.activeElement.blur(); creation.refresh();
    test.document.querySelector('[data-service-creation-submit="module"]').click();
    await settle(() => test.ui.businessDraft().project.semantics.modules.length === 1);
    test.change('module.name', 'Newer recoverable name');
    const newer = serializeNpcProject(test.ui.businessDraft().project), stamp = test.ui.businessDraft().stamp;
    release(false); await settle(() => errors.length === 1);
    assert.match(errors[0].message, /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.equal(serializeNpcProject(test.ui.businessDraft().project), newer);
    assert.equal(test.ui.businessDraft().stamp, stamp);
    assert.equal(serviceCreationDraft(test.ui.businessDraft().project).module.name, 'Newer recoverable name');
    assert.equal(test.input('module.name').value, 'Newer recoverable name');
    assert.deepEqual(test.ui.controller.project().semantics.modules, []);
  });
});
