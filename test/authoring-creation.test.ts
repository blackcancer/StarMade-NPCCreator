/** Creation drafts/controls share project recovery and explicit core commands. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { projectCreationDraft, editProjectCreationDraft, finishProjectCreation, createProjectCreationUI } from '../ui/src/authoringCreation.js';
import { createProjectUI } from '../ui/src/projectUi.js';
import { createAuthoringUI } from '../ui/src/authoringUi.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { serializeNpcProject } from '../src/project/NpcProject.js';

registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
describe('Recoverable project definition creation', () => {
  it('retains complete typed input metadata, preserves other forms and does not consume IDs before admission', () => {
    const original = campaignProjectFixture(), before = serializeNpcProject(original);
    let project = original;
    const npc = { name: 'NPC', dialogueName: 'Greeting', text: 'Hello', projectId: 'campaign', moduleId: 'new_npc' };
    const quest = { name: 'Quest', namespaceRef: 'ns-shared', storageKey: 'new', npcRef: 'recruiter' };
    for (const [kind, values] of Object.entries({ npc, quest })) for (const [key, value] of Object.entries(values)) project = editProjectCreationDraft(project, kind, key, value);
    assert.deepEqual(projectCreationDraft(project), { version: 1, npc, quest }); assert.equal(serializeNpcProject(original), before);
    let i = 0; const created = finishProjectCreation(project, 'npc', () => 'new-' + ++i);
    assert.equal(created.project.semantics.npcs.length, 4); assert.deepEqual(projectCreationDraft(created.project).quest, quest);
    assert.ok(Object.values(projectCreationDraft(created.project).npc).every(value => value === ''));
    const completed = finishProjectCreation(created.project, 'quest', () => 'new-' + ++i);
    assert.equal(completed.project.semantics.quests.length, 2); assert.ok(Object.values(projectCreationDraft(completed.project).quest).every(value => value === ''));
    assert.deepEqual(projectCreationDraft(project).npc, npc);
    for (const [kind, key, value] of [['bad', 'name', 'x'], ['npc', 'bad', 'x'], ['npc', 'name', 1]])
      assert.throws(() => editProjectCreationDraft(project, kind, key, value), /AUTHORING_CREATION_FIELD/);
    assert.throws(() => finishProjectCreation(project, 'bad', () => 'unused'), /AUTHORING_CREATION_KIND/);
    assert.throws(() => finishProjectCreation(original, 'npc', () => assert.fail('No allocation')), /INVALID_PERSISTENCE_SCOPE/);
  });

  it('preserves unknown, malformed and future creation metadata rather than normalizing it', () => {
    const project = campaignProjectFixture(), base = projectCreationDraft(project);
    for (const state of [null, [], {}, { ...base, extra: true }, { ...base, version: 2 },
      { ...base, npc: [] }, { ...base, npc: { ...base.npc, extra: '' } }, { ...base, npc: { ...base.npc, name: 1 } },
      { ...base, quest: { ...base.quest, npcRef: null } }]) {
      const altered = structuredClone(project); altered.presentation.navigation.creation = state; const before = serializeNpcProject(altered);
      assert.throws(() => projectCreationDraft(altered), /AUTHORING_CREATION_DRAFT/);
      assert.throws(() => editProjectCreationDraft(altered, 'npc', 'name', 'safe'), /AUTHORING_CREATION_DRAFT/);
      assert.equal(serializeNpcProject(altered), before);
    }
  });
});

describe('Creation controls with the real project workflow', () => {
  const windows: JSDOM[] = [], workspaces: Blockly.Workspace[] = [];
  beforeEach(() => Blockly.Events.disable());
  afterEach(() => { workspaces.splice(0).forEach(workspace => workspace.dispose()); windows.splice(0).forEach(dom => dom.window.close()); Blockly.Events.enable(); });
  function setup() {
    const dom = new JSDOM(shell, { url: 'https://creation.test/' }); windows.push(dom); const browser = dom.window, document = browser.document;
    Object.defineProperty(browser, 'indexedDB', { value: new IDBFactory() }); Object.defineProperty(browser, 'Blob', { value: Blob });
    browser.HTMLAnchorElement.prototype.click = () => {}; browser.URL.createObjectURL = () => 'blob:creation'; browser.URL.revokeObjectURL = () => {}; browser.confirm = () => true;
    const workspace = new Blockly.Workspace(); workspaces.push(workspace); let authoring;
    const ui = createProjectUI({ Blockly, workspace, browser, regenerate: () => {}, onView: () => authoring.refresh() });
    authoring = createAuthoringUI({ Blockly, workspace, projectUI: ui, document });
    const input = path => document.querySelector('[data-creation-field="' + path + '"]');
    const change = (path, value) => { const control = input(path); control.focus(); control.value = value; control.dispatchEvent(new browser.Event(control.tagName === 'SELECT' ? 'change' : 'input')); return control; };
    const load = async () => {
      const raw = serializeNpcProject(campaignProjectFixture());
      await ui.onFileLoad({ target: { value: '', files: [{ name: 'campaign.json', size: raw.length, arrayBuffer: async () => new TextEncoder().encode(raw) }] } });
      document.getElementById('pendingDialogue').value = 'dialogue-trader'; document.getElementById('pendingOpen').click();
      await settle(() => ui.controller.dialogueId() === 'dialogue-trader' && !ui.hasUnsavedWork());
    };
    return { ui, authoring, workspace, document, browser, load, input, change };
  }
  async function settle(condition) { for (let i = 0; i < 100; i++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 5)); } assert.fail('Creation did not reach the asserted state'); }

  it('creates both central entity kinds while preserving selected dialogue, focused draft, unrelated metadata and undo', async () => {
    const test = setup(); assert.match(test.document.getElementById('authoringCreation').textContent, /Open a project/); await test.load();
    const before = test.ui.controller.export();
    for (const [key, value] of Object.entries({ name: '<b>NPC</b>', dialogueName: 'Greeting', text: 'Hello', projectId: 'campaign', moduleId: 'new' })) test.change('npc.' + key, value);
    const focused = test.input('npc.moduleId'); test.authoring.refresh(); assert.equal(test.document.activeElement, focused);
    assert.equal(test.ui.hasUnsavedWork(), true); assert.equal(test.ui.controller.export(), before); assert.equal(test.document.querySelector('#authoringCreation b'), null);
    test.document.querySelector('[data-creation-submit="npc"]').click(); await settle(() => test.ui.controller.project().semantics.npcs.length === 4 && !test.ui.hasUnsavedWork());
    assert.equal(test.ui.controller.dialogueId(), 'dialogue-trader');
    const created = test.ui.controller.project().semantics.npcs.at(-1);
    assert.equal(await test.authoring.selectEntity(created.dialogueRefs[0]), true); assert.equal(test.ui.controller.editable(), true);
    assert.equal(test.ui.hasUnsavedWork(), false, 'regenerated presentation is saved before the next edit');
    assert.equal(test.workspace.getBlocksByType('npc_greeting', false).length, 1);
    for (const [key, value] of Object.entries({ name: 'Quest', namespaceRef: 'ns-shared', storageKey: 'new', npcRef: created.id })) test.change('quest.' + key, value);
    test.document.querySelector('[data-creation-submit="quest"]').click(); await settle(() => test.ui.controller.project().semantics.quests.length === 2 && !test.ui.hasUnsavedWork());
    const questId = test.ui.controller.project().semantics.quests.at(-1).id; assert.equal(await test.authoring.selectEntity(questId), true);
    assert.ok(test.document.querySelector('[data-campaign-field="definition.initialStageRef"]'));
    test.document.getElementById('projectUndo').click(); await settle(() => test.ui.controller.project().semantics.quests.length === 1);
    assert.equal(projectCreationDraft(test.ui.controller.project()).quest.name, '', 'Undo restores the prior applied project, not its unapplied form');
    test.document.getElementById('projectRedo').click(); await settle(() => test.ui.controller.project().semantics.quests.length === 2);
    assert.equal(test.ui.controller.project().semantics.quests.at(-1).name, 'Quest');
    assert.equal(test.ui.controller.project().semantics.quests.at(-1).storageKey, 'new', 'Redo retains the complete created business data');
  });

  it('keeps invalid scopes, malformed JSON, unknown metadata and orphaned controls recoverable', async () => {
    const test = setup(); await test.load(); const old = test.change('npc.projectId', 'BAD');
    test.document.querySelector('[data-creation-submit="npc"]').click(); await settle(() => test.document.getElementById('authoringStatus').textContent.includes('INVALID_PERSISTENCE_SCOPE'));
    assert.equal(test.ui.businessDraft().project.presentation.navigation.creation.npc.projectId, 'BAD'); assert.equal(test.ui.controller.project().semantics.npcs.length, 3);
    const raw = test.document.getElementById('projectJson'); raw.value = '{unfinished'; raw.dispatchEvent(new test.browser.Event('input'));
    old.value = 'must-not-replace'; old.dispatchEvent(new test.browser.Event('input')); assert.equal(raw.value, '{unfinished');
    await test.ui.selectDialogue('dialogue-commander'); old.dispatchEvent(new test.browser.Event('input'));
    assert.match(test.document.getElementById('authoringStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    const oldSubmit = test.document.querySelector('[data-creation-submit="npc"]');
    const draft = test.ui.businessDraft(); draft.project.presentation.navigation.creation = { version: 2 }; test.input('npc.name').blur(); test.ui.stageBusinessEdit(draft.project, draft.stamp);
    assert.match(test.document.getElementById('authoringCreation').textContent, /AUTHORING_CREATION_DRAFT/);
    oldSubmit.click(); assert.match(test.document.getElementById('authoringStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.deepEqual(test.ui.businessDraft().project.presentation.navigation.creation, { version: 2 });
  });

  it('retains unresolved creation references and a refused apply without clearing the recoverable form', async () => {
    const test = setup(); await test.load();
    const draft = test.ui.businessDraft(); let project = editProjectCreationDraft(draft.project, 'quest', 'namespaceRef', 'missing-owner');
    project = editProjectCreationDraft(project, 'quest', 'npcRef', 'missing-npc'); test.ui.stageBusinessEdit(project, draft.stamp);
    assert.equal(test.input('quest.namespaceRef').value, 'missing-owner'); assert.match(test.input('quest.npcRef').textContent, /Unresolved/);
    const errors = [], refused = { ...test.ui, applyBusinessDraft: async () => false };
    const controls = createProjectCreationUI({ projectUI: refused, document: test.document, report: error => errors.push(error) }); controls.refresh();
    for (const [key, value] of Object.entries({ name: 'NPC', dialogueName: 'Greeting', text: 'Hello', projectId: 'campaign', moduleId: 'new' })) test.change('npc.' + key, value);
    test.document.querySelector('[data-creation-submit="npc"]').click(); await settle(() => test.ui.businessDraft().project.semantics.npcs.length === 4);
    assert.equal(test.ui.controller.project().semantics.npcs.length, 3); assert.equal(test.ui.hasUnsavedWork(), true); assert.deepEqual(errors, []);
  });
});
