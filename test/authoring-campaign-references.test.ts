/** Central reference choices are typed, actor-bound, searchable and atomically edited through real Blockly. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { campaignReferenceOptions, campaignReferenceStamp, editCampaignReference, renderCampaignReference } from '../ui/src/authoringCampaignReferences.js';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { createProjectUI } from '../ui/src/projectUi.js';
import { createAuthoringUI } from '../ui/src/authoringUi.js';
import { importProjectWorkspace } from '../ui/src/projectWorkspace.js';
import { serializeNpcProject } from '../src/project/NpcProject.js';

registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
describe('Central campaign reference selector', () => {
  const workspaces: Blockly.Workspace[] = [], windows: JSDOM[] = [];
  beforeEach(() => Blockly.Events.disable());
  const projectInterfaces = [];
  afterEach(async () => {
    await Promise.all(projectInterfaces.splice(0).map(ui => ui.dispose())); workspaces.splice(0).forEach(workspace => workspace.dispose()); windows.splice(0).forEach(dom => dom.window.close()); Blockly.Events.enable(); });
  function workspace() { const result = new Blockly.Workspace(); workspaces.push(result); return result; }
  function host(project = campaignProjectFixture(), dialogueId = 'dialogue-recruiter') {
    let editable = true, dirty = false;
    return { controller: { project: () => project, dialogueId: () => dialogueId, editable: () => editable },
      simulationInputState: () => ({ jsonDirty: dirty }), permission: value => { editable = value; }, json: value => { dirty = value; } };
  }
  const value = transition => JSON.stringify(['delivery-quest', transition]);

  it('offers only the selected NPC’s admitted transitions and scopes qualified IDs independently of labels', () => {
    const project = campaignProjectFixture();
    for (const [npc, transitions] of [['recruiter', ['accept', 'abandon']], ['trader', ['handover', 'fail']], ['commander', ['claim-reward']]]) {
      assert.deepEqual(campaignReferenceOptions(project, 'dialogue-' + npc).map(row => row.transitionRef), transitions);
      for (const row of campaignReferenceOptions(project, 'dialogue-' + npc)) { assert.equal(row.questRef, 'delivery-quest'); assert.equal(row.value, value(row.transitionRef)); assert.match(row.label, /delivery-quest/); }
    }
    assert.deepEqual(campaignReferenceOptions(project, 'missing'), []);
    const broken = structuredClone(project); broken.semantics.quests[0].definition = {}; assert.deepEqual(campaignReferenceOptions(broken, 'dialogue-recruiter'), []);
    const noActor = structuredClone(project); noActor.semantics.npcs.push({ id: 'other', name: 'NPC', dialogueRefs: ['other-dialogue'] });
    noActor.semantics.dialogues.push({ ...noActor.semantics.dialogues[0], id: 'other-dialogue', npcRef: 'other', rootNodeRef: null });
    assert.deepEqual(campaignReferenceOptions(noActor, 'other-dialogue'), []);
  });

  it('groups real pair edits, accepts subsequent capture, refuses stale context/actors and restores normalizing or throwing validators', () => {
    const model = host(), ws = workspace(), block = ws.newBlock('npc_campaign_transition');
    block.setFieldValue('old-quest', 'QUEST_REF'); block.setFieldValue('old-transition', 'TRANSITION_REF');
    Blockly.Events.setGroup('outer');
    const stamp = () => campaignReferenceStamp(model.controller.project(), model.controller.dialogueId(), block);
    editCampaignReference(Blockly, ws, block, model, stamp(), value('accept'));
    assert.equal(block.getFieldValue('QUEST_REF'), 'delivery-quest'); assert.equal(block.getFieldValue('TRANSITION_REF'), 'accept'); assert.equal(Blockly.Events.getGroup(), 'outer');
    const captured = stamp(); model.controller.project().presentation.navigation.capture = 'view-only';
    editCampaignReference(Blockly, ws, block, model, captured, value('abandon')); assert.equal(block.getFieldValue('TRANSITION_REF'), 'abandon');
    assert.throws(() => editCampaignReference(Blockly, ws, block, model, captured, value('accept')), /STALE/);
    assert.throws(() => editCampaignReference(Blockly, ws, block, model, stamp(), value('claim-reward')), /AUTHORING_CAMPAIGN_REFERENCE/);
    model.permission(false); assert.throws(() => editCampaignReference(Blockly, ws, block, model, stamp(), value('accept')), /STALE/); model.permission(true);
    model.json(true); assert.throws(() => editCampaignReference(Blockly, ws, block, model, stamp(), value('accept')), /STALE/); model.json(false);
    const field = block.getField('TRANSITION_REF'), old = field.getValidator();
    const normalize = () => 'different'; field.setValidator(normalize);
    assert.throws(() => editCampaignReference(Blockly, ws, block, model, stamp(), value('accept')), /REFERENCE_VALIDATOR/);
    assert.deepEqual([block.getFieldValue('QUEST_REF'), block.getFieldValue('TRANSITION_REF')], ['delivery-quest', 'abandon']); assert.equal(field.getValidator(), normalize);
    block.setFieldValue('old-quest', 'QUEST_REF');
    const throwing = () => { throw new Error('Throwing validator'); }; field.setValidator(throwing);
    assert.throws(() => editCampaignReference(Blockly, ws, block, model, stamp(), value('accept')), /Throwing validator/);
    assert.deepEqual([block.getFieldValue('QUEST_REF'), block.getFieldValue('TRANSITION_REF')], ['old-quest', 'abandon']); assert.equal(field.getValidator(), throwing);
    assert.equal(Blockly.Events.getGroup(), 'outer'); field.setValidator(old);
    const stale = stamp(); model.controller.project().semantics.quests[0].name = 'Updated';
    assert.throws(() => editCampaignReference(Blockly, ws, block, model, stale, value('accept')), /STALE/);
    const other = ws.newBlock('npc_say'); assert.throws(() => editCampaignReference(Blockly, ws, other, model, campaignReferenceStamp(model.controller.project(), model.controller.dialogueId(), other), value('accept')), /AUTHORING_CAMPAIGN_REFERENCE/);
    block.dispose(); assert.throws(() => editCampaignReference(Blockly, ws, block, model, stale, value('accept')), /STALE/);
    Blockly.Events.setGroup(false);
    assert.notEqual(campaignReferenceStamp(model.controller.project(), 'missing', other), stale);
  });

  it('filters inert names/IDs, retains unresolved/current pairs and refuses detached/read-only controls', () => {
    const dom = new JSDOM('<div id="fields"></div>', { url: 'https://references.test/' }); windows.push(dom);
    const document = dom.window.document, container = document.getElementById('fields'), ws = workspace(), block = ws.newBlock('npc_campaign_transition'), model = host(), errors = [];
    block.setFieldValue('delivery-quest', 'QUEST_REF'); block.setFieldValue('accept', 'TRANSITION_REF');
    const render = () => renderCampaignReference({ Blockly, workspace: ws, block, projectUI: model, container, document, report: error => errors.push(error) });
    render(); let search = container.querySelector('input'), select = container.querySelector('select');
    assert.equal(select.options.length, 2); assert.equal(select.disabled, false);
    search.value = 'ABANDON'; search.dispatchEvent(new dom.window.Event('input')); assert.equal(select.options.length, 2, 'Selected reference survives a nonmatching search');
    select.value = value('abandon'); select.dispatchEvent(new dom.window.Event('change')); assert.equal(block.getFieldValue('TRANSITION_REF'), 'abandon');
    search.value = 'no match'; search.dispatchEvent(new dom.window.Event('input')); assert.equal(select.options.length, 1); assert.equal(select.value, value('abandon'));
    search.value = ' accept '; search.dispatchEvent(new dom.window.Event('input')); select.value = value('accept'); select.dispatchEvent(new dom.window.Event('change')); assert.equal(block.getFieldValue('TRANSITION_REF'), 'accept');
    model.json(true); container.replaceChildren(); render(); assert.equal(container.querySelector('select').disabled, true); model.json(false);
    model.permission(false); container.replaceChildren(); render(); assert.equal(container.querySelector('select').disabled, true); model.permission(true);
    block.setFieldValue('missing', 'TRANSITION_REF'); container.replaceChildren(); render();
    select = container.querySelector('select'); assert.match(select.options[0].textContent, /Unresolved/); assert.equal(select.options[0].disabled, true);
    const old = select; container.replaceChildren(); old.dispatchEvent(new dom.window.Event('change')); assert.match(errors.at(-1).message, /STALE/);
    assert.equal(container.querySelector('script'), null);
    render(); select = container.querySelector('select'); select.value = value('accept'); model.json(true); select.dispatchEvent(new dom.window.Event('change')); assert.match(errors.at(-1).message, /STALE/);
  });

  it('integrates with actual saved-view project authoring, emits both normal field events and never rewrites central rules', async () => {
    const ws = workspace(), greeting = ws.newBlock('npc_greeting'), choice = ws.newBlock('npc_choice'), block = ws.newBlock('npc_campaign_transition');
    greeting.setFieldValue('campaign', 'PROJECT_ID'); greeting.setFieldValue('recruiter', 'MODULE_ID');
    greeting.getInput('CHOICES').connection.connect(choice.previousConnection); choice.getInput('ACTIONS').connection.connect(block.previousConnection);
    block.setFieldValue('delivery-quest', 'QUEST_REF'); block.setFieldValue('accept', 'TRANSITION_REF');
    let i = 0; const source = importProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(ws)), 'Dialogue', campaignProjectFixture().semantics.targets, () => 'reference-' + ++i, campaignProjectFixture(), 'dialogue-recruiter').project;
    const dom = new JSDOM(shell, { url: 'https://references.test/' }); windows.push(dom); const browser = dom.window, document = browser.document;
    Object.defineProperty(browser, 'indexedDB', { value: new IDBFactory() }); Object.defineProperty(browser, 'Blob', { value: Blob });
    let exported: Blob, filename = '', revoked = '';
    browser.HTMLAnchorElement.prototype.click = function () { filename = this.download; };
    browser.URL.createObjectURL = blob => { exported = blob; return 'blob:reference'; };
    browser.URL.revokeObjectURL = url => { revoked = url; }; browser.confirm = () => true;
    let authoring; const ui = createProjectUI({ Blockly, workspace: ws, browser, regenerate: () => {}, onView: () => authoring.refresh() });
    projectInterfaces.push(ui);
    authoring = createAuthoringUI({ Blockly, workspace: ws, projectUI: ui, document });
    const raw = serializeNpcProject(source); await ui.onFileLoad({ target: { value: '', files: [{ name: 'campaign.json', size: raw.length, arrayBuffer: async () => new TextEncoder().encode(raw) }] } });
    document.getElementById('pendingDialogue').value = 'dialogue-recruiter'; document.getElementById('pendingOpen').click();
    for (let j = 0; j < 100 && ui.controller.dialogueId() !== 'dialogue-recruiter'; j++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(ui.controller.editable(), true);
    const current = ws.getBlocksByType('npc_campaign_transition', false)[0], owner = ui.controller.project().semantics.nodes.find(row => row.entry.action?.transitionRef === 'accept');
    await authoring.selectEntity(owner.id); assert.equal(document.querySelector('[data-field-name="QUEST_REF"]'), null);
    const select = document.querySelector('[data-campaign-reference]'); assert.ok(select);
    const quests = structuredClone(ui.controller.project().semantics.quests);
    Blockly.Events.enable(); const events = []; const listener = event => { if (event.type === Blockly.Events.BLOCK_CHANGE) events.push(event); }; ws.addChangeListener(listener);
    select.value = value('abandon'); select.focus(); select.dispatchEvent(new browser.Event('change'));
    await new Promise(resolve => setTimeout(resolve, 20)); ui.changed(); await ui.controller.save();
    assert.deepEqual(ui.controller.diagnostics(), []);
    assert.equal(current.getFieldValue('TRANSITION_REF'), 'abandon'); assert.ok(events.some(event => event.name === 'TRANSITION_REF'));
    assert.ok(events.every(event => Boolean(event.group))); assert.deepEqual(ui.controller.project().semantics.quests, quests);
    const updated = ui.controller.project().semantics.nodes.find(row => row.id === owner.id);
    assert.ok(updated, JSON.stringify({ owner: owner.id, nodes: ui.controller.project().semantics.nodes, migrations: ui.controller.project().preservation.migrations.at(-1) }));
    assert.equal(updated.entry.action.transitionRef, 'abandon');
    assert.equal(ui.export(), true); assert.equal(filename, source.project.id + '.npc-project.json'); assert.equal(revoked, 'blob:reference');
    assert.deepEqual(JSON.parse(await exported.text()), ui.controller.project());
    assert.deepEqual(ui.controller.project().semantics.targets, source.semantics.targets, 'capture must not migrate imported target profiles to browser defaults');
    ws.removeChangeListener(listener); Blockly.Events.disable();
  });
});
