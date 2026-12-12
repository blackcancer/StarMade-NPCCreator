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
  const projectInterfaces = [];
  afterEach(async () => {
    await Promise.all(projectInterfaces.splice(0).map(ui => ui.dispose())); workspaces.splice(0).forEach(workspace => workspace.dispose()); windows.splice(0).forEach(dom => dom.window.close()); Blockly.Events.enable(); });
  function setup() {
    const dom = new JSDOM(shell, { url: 'https://creation.test/' }); windows.push(dom); const browser = dom.window, document = browser.document;
    Object.defineProperty(browser, 'indexedDB', { value: new IDBFactory() }); Object.defineProperty(browser, 'Blob', { value: Blob });
    browser.HTMLAnchorElement.prototype.click = () => {}; browser.URL.createObjectURL = () => 'blob:creation'; browser.URL.revokeObjectURL = () => {}; browser.confirm = () => true;
    const workspace = new Blockly.Workspace(); workspaces.push(workspace); let authoring;
    const ui = createProjectUI({ Blockly, workspace, browser, regenerate: () => {}, onView: () => authoring.refresh() });
    projectInterfaces.push(ui);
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

  it('prepares every real creation control off-DOM and retains exact controls, native values and stale-form refusal', async () => {
    const t = setup(); await t.load(); const errors = [];
    const creation = createProjectCreationUI({ projectUI: t.ui, document: t.document, report: error => errors.push(error.message) });
    const container = t.document.getElementById('authoringCreation'), before = container.innerHTML;
    let yields = 0;
    const prepared = await creation.prepare({ current: () => true, yieldTask: async () => { yields++; assert.equal(container.innerHTML, before); } });
    assert.ok(yields > 30); assert.equal(container.innerHTML, before); assert.equal(prepared(), true); assert.equal(prepared(), false);
    assert.equal(container.innerHTML, before);
    const stale = container.querySelector('[data-creation-field="npc.name"]');
    const draft = t.ui.businessDraft(); draft.project.project.name = 'New real draft'; t.ui.stageBusinessEdit(draft.project, draft.stamp);
    stale.value = 'Must not apply'; stale.dispatchEvent(new t.browser.Event('input', { bubbles: true }));
    assert.deepEqual(errors, ['AUTHORING_STALE_BUSINESS_DRAFT']);
    assert.equal(t.ui.businessView().project.project.name, 'New real draft');
  });

  it('reuses unchanged large creation forms with the latest draft and rebuilds on visible data or host changes', async () => {
    const t = setup(), project = campaignProjectFixture(), errors = [];
    const row = project.semantics.nodes.at(-1)!;
    project.semantics.nodes = Array.from({ length: 1000 }, (_, index) => ({ ...structuredClone(row), id: 'large-node-' + index }));
    let active = true, staged = 0;
    let draft = { project, stamp: {} };
    const change = (edit: (next: typeof project) => void = () => {}) => {
      const next = structuredClone(draft.project); edit(next); draft = { project: next, stamp: {} };
    };
    const projectUI = {
      controller: { projectView: () => draft.project }, businessView: () => draft,
      stageBusinessEdit(candidate, stamp) {
        assert.equal(stamp, draft.stamp); staged++;
        draft = { project: candidate, stamp: {} }; return draft;
      },
    };
    const creation = createProjectCreationUI({ projectUI, document: t.document, report: error => errors.push(error.message) });
    const container = t.document.getElementById('authoringCreation');
    const pacing = { current: () => active, yieldTask: async () => {} }, noYield = { ...pacing, yieldTask: assert.fail };
    const commit = async (ports = pacing) => assert.equal((await creation.prepare(ports))(), true);
    creation.refresh();
    const original = t.input('npc.name'), choices = container.querySelector('[data-service-creation-field="attachment.ownerNodeRef"]');
    assert.ok(choices.children.length >= 1001);
    change(next => { next.project.name = 'New full project'; });
    await commit(noYield); assert.ok(t.input('npc.name') === original);
    assert.ok(container.querySelector('[data-service-creation-field="attachment.ownerNodeRef"]') === choices);
    original.value = 'Draft name'; original.dispatchEvent(new t.browser.Event('input'));
    assert.equal(draft.project.project.name, 'New full project'); assert.equal(staged, 1);
    assert.equal(projectCreationDraft(draft.project).npc.name, 'Draft name');
    await commit(); assert.ok(t.input('npc.name') !== original);
    original.dispatchEvent(new t.browser.Event('input')); assert.deepEqual(errors, ['AUTHORING_STALE_BUSINESS_DRAFT']);

    let previous = t.input('npc.name');
    change(next => { next.project.name = 'Rebound synchronously'; });
    creation.refresh(); assert.ok(t.input('npc.name') === previous);
    change(); const interrupted = await creation.prepare(noYield);
    active = false; assert.equal(interrupted(), false); active = true;
    const focusing = await creation.prepare(noYield);
    previous.focus(); previous.value = 'Unsent input';
    assert.equal(focusing(), true); assert.equal(previous.value, 'Unsent input'); assert.equal(t.document.activeElement, previous);
    previous.value = 'Draft name'; previous.blur();
    change(); const superseded = await creation.prepare(noYield); change(); assert.equal(superseded(), false);
    const mutated = await creation.prepare(noYield);
    previous.setAttribute('aria-label', 'foreign');
    assert.equal(mutated(), true); assert.ok(t.input('npc.name') !== previous);
    previous = t.input('npc.name'); previous.value = 'foreign value'; change(); await commit();
    assert.ok(t.input('npc.name') !== previous); assert.equal(t.input('npc.name').value, 'Draft name');

    previous = t.input('npc.name');
    previous.previousSibling.textContent = 'foreign caption'; await Promise.resolve();
    change(); await commit(); assert.ok(t.input('npc.name') !== previous);
    previous = t.input('npc.name');
    change(next => { next.semantics.nodes[0].enabled = false; }); await commit();
    assert.ok(t.input('npc.name') !== previous);
    assert.equal(container.querySelector('[data-service-creation-field="attachment.ownerNodeRef"]').children.length, choices.children.length - 1);

    change(); const retired = await creation.prepare(noYield), last = t.input('npc.name');
    creation.dispose(); assert.equal(retired(), false);
    last.dispatchEvent(new t.browser.Event('input')); assert.equal(staged, 1);
    assert.deepEqual(errors, ['AUTHORING_STALE_BUSINESS_DRAFT', 'AUTHORING_STALE_BUSINESS_DRAFT']);

    change(next => {
      next.semantics.modules = [{ id: 'preview', name: 'Preview', profile: 'unsupported', version: '1.0.0' } as any];
      next.presentation.navigation.tradeCreation = { version: 1, fields: { moduleRef: 'preview' } };
    });
    await commit(); assert.match(container.textContent, /AUTHORING_TRADE_CREATION_DRAFT/);
    previous = t.input('npc.name'); change(); await commit(); assert.ok(t.input('npc.name') !== previous);
  });

  it('discards canceled, superseded, failed and stale detached preparations without replacing visible controls', async () => {
    const t = setup(); await t.load();
    const creation = createProjectCreationUI({ projectUI: t.ui, document: t.document, report: assert.fail });
    const container = t.document.getElementById('authoringCreation'), before = container.innerHTML;
    assert.equal(await creation.prepare({ current: () => false, yieldTask: assert.fail }), null);
    let active = true;
    assert.equal(await creation.prepare({ current: () => active, yieldTask: async () => { active = false; } }), null);
    assert.equal(container.innerHTML, before);
    await assert.rejects(creation.prepare({ current: () => true, yieldTask: async () => { throw Error('Scheduler refused'); } }), /Scheduler refused/);
    assert.equal(container.innerHTML, before);
    const pending = await creation.prepare({ current: () => true, yieldTask: async () => {} });
    creation.refresh(); assert.equal(pending(), false);
    const ready = await creation.prepare({ current: () => true, yieldTask: async () => {} });
    const draft = t.ui.businessDraft(); draft.project.project.name = 'Changed while prepared'; t.ui.stageBusinessEdit(draft.project, draft.stamp);
    const current = container.innerHTML; assert.equal(ready(), false); assert.equal(container.innerHTML, current);
    active = true;
    const last = await creation.prepare({ current: () => active, yieldTask: async () => {} });
    active = false; assert.equal(last(), false);
    const invalidated = await creation.prepare({ current: () => true, yieldTask: async () => {} });
    const json = t.document.getElementById('projectJson');
    json.value = '{unfinished'; json.dispatchEvent(new t.browser.Event('input', { bubbles: true }));
    assert.match(container.textContent, /AUTHORING_INVALID_BUSINESS_DRAFT/, 'The real JSON input first renders its ordinary refusal');
    const controls = [...container.childNodes];
    assert.throws(invalidated, /AUTHORING_INVALID_BUSINESS_DRAFT/);
    assert.deepEqual([...container.childNodes], controls, 'A refused fresh guard cannot publish prepared controls');
    assert.equal(json.value, '{unfinished', 'The complete invalid draft remains recoverable');
  });

  it('retains focus arriving during preparation and renders the normal no-project/error fallback only when current', async () => {
    const empty = setup(), creation = createProjectCreationUI({ projectUI: empty.ui, document: empty.document, report: assert.fail });
    let active = true;
    const canceled = await creation.prepare({ current: () => active, yieldTask: assert.fail });
    active = false; assert.equal(canceled(), false);
    assert.equal((await creation.prepare({ current: () => true, yieldTask: assert.fail }))(), true);
    await empty.load(); creation.refresh();
    const unchanged = await creation.prepare({ current: () => true, yieldTask: assert.fail });
    assert.equal(unchanged(), true);
    active = true;
    const reentrant = await creation.prepare({ current: () => active, yieldTask: assert.fail });
    const read = empty.ui.businessView, before = [...empty.document.getElementById('authoringCreation').childNodes];
    empty.ui.businessView = () => { const actual = read(); active = false; return actual; };
    try {
      assert.equal(reentrant(), false, 'A fresh read can retire the owner before a no-op publication');
      assert.deepEqual([...empty.document.getElementById('authoringCreation').childNodes], before);
    } finally { empty.ui.businessView = read; }
    const draft = empty.ui.businessDraft(); draft.project.project.name = 'Preparing focused controls'; empty.ui.stageBusinessEdit(draft.project, draft.stamp);
    const prepared = await creation.prepare({ current: () => true, yieldTask: async () => {} });
    const focused = empty.input('npc.name'); focused.focus();
    assert.equal(prepared(), true); assert.equal(empty.document.activeElement, focused); assert.equal(empty.input('npc.name'), focused);
    const preserving = await creation.prepare({ current: () => true, yieldTask: assert.fail }); assert.equal(preserving(), true);
    focused.blur();
    const json = empty.document.getElementById('projectJson'); json.value = '{'; json.dispatchEvent(new empty.browser.Event('input', { bubbles: true }));
    active = true;
    const refused = await creation.prepare({ current: () => active, yieldTask: assert.fail });
    active = false; assert.equal(refused(), false);
    const fallback = await creation.prepare({ current: () => true, yieldTask: assert.fail }); assert.equal(fallback(), true);
    assert.match(empty.document.getElementById('authoringCreation').textContent, /AUTHORING_INVALID_BUSINESS_DRAFT/);
  });

  it('rejects ownership changes and retirement at final detached construction, keeping malformed metadata recoverable', async () => {
    const t = setup(); await t.load();
    const creation = createProjectCreationUI({ projectUI: t.ui, document: t.document, report: assert.fail });
    let active = true, buttons = 0;
    const create = t.document.createElement.bind(t.document);
    t.document.createElement = function (tag, ...args) { if (tag === 'button' && ++buttons === 5) active = false; return create(tag, ...args); };
    try { assert.equal(await creation.prepare({ current: () => active, yieldTask: async () => {} }), null); }
    finally { t.document.createElement = create; }
    const ready = await creation.prepare({ current: () => true, yieldTask: async () => {} });
    const next = campaignProjectFixture(); next.project.id = 'new-creation-owner'; const raw = serializeNpcProject(next);
    await t.ui.onFileLoad({ target: { value: '', files: [{ name: 'other.json', size: raw.length, arrayBuffer: async () => new TextEncoder().encode(raw) }] } });
    t.document.getElementById('pendingDialogue').value = 'dialogue-trader'; t.document.getElementById('pendingOpen').click();
    await settle(() => t.ui.controller.project().project.id === next.project.id && !t.ui.hasUnsavedWork());
    const before = t.document.getElementById('authoringCreation').innerHTML;
    assert.equal(ready(), false); assert.equal(t.document.getElementById('authoringCreation').innerHTML, before);
    const draft = t.ui.businessDraft(); draft.project.presentation.navigation.creation = { version: 99 };
    t.ui.stageBusinessEdit(draft.project, draft.stamp);
    const malformed = await creation.prepare({ current: () => true, yieldTask: assert.fail }); assert.equal(malformed(), true);
    assert.match(t.document.getElementById('authoringCreation').textContent, /AUTHORING_CREATION_DRAFT/);
    assert.deepEqual(t.ui.businessView().project.presentation.navigation.creation, { version: 99 });
  });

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
