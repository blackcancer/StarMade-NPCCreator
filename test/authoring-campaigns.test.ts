/** Quest forms preserve complete business drafts and use closed commands, never native execution. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { campaignFields, editCampaign, campaignComponentId } from '../ui/src/authoringCampaigns.js';
import { authoringIndex, authoringReferences, searchAuthoring } from '../ui/src/authoringModel.js';
import { createProjectUI } from '../ui/src/projectUi.js';
import { createAuthoringUI } from '../ui/src/authoringUi.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { serializeNpcProject, validateNpcProject } from '../src/project/NpcProject.js';

registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
const questId = 'delivery-quest';
const fieldEdit = (path, value) => ({ op: 'field', path, value });
const keyOf = collection => collection === 'stages' ? 'stages' : 'definition.' + collection;

describe('Central structured quest authoring', () => {
  it('describes every closed rule and edits all scalar/typed references without mutating source or scopes', () => {
    let project = campaignProjectFixture();
    const before = serializeNpcProject(project);
    const quest = project.semantics.quests[0]; assert.equal(quest.id, questId);
    assert.equal(campaignFields(project, questId).sections.length, 10);
    const cases = [
      ['name', 'Renamed quest'], ['definition.initialStageRef', 'claim'], ['definition.repeatability', 'never'], ['definition.cooldownMs', '123'],
      ['stages.0.name', 'Delivery renamed'], ['definition.objectives.0.stageRef', 'claim'], ['definition.objectives.0.typeId', '12'],
      ['definition.objectives.0.count', '4'], ['definition.rewards.0.credits', '100'], ['definition.rewards.0.typeId', '5'], ['definition.rewards.0.count', '2'],
      ['definition.rewards.0.reputationNpcRef', 'trader'], ['definition.rewards.0.reputationDelta', '-2'],
      ['definition.transitions.0.npcRefs', ['recruiter', 'trader']], ['definition.transitions.1.objectiveRefs', ['deliver-ore']],
      ['definition.transitions.2.rewardRef', 'delivery-bonus'], ['definition.transitions.1.fromStageRef', 'claim'],
      ['definition.transitions.1.toStageRef', 'delivery'], ['definition.transitions.4.kind', 'abandon'],
    ];
    for (const [path, value] of cases) project = editCampaign(project, questId, fieldEdit(path, value), () => assert.fail('Renaming must never allocate'));
    assert.equal(project.semantics.quests[0].name, 'Renamed quest');
    assert.equal(project.semantics.quests[0].definition.cooldownMs, 123);
    assert.equal(project.semantics.quests[0].definition.rewards[0].reputationDelta, -2);
    assert.deepEqual(project.semantics.quests[0].definition.transitions[0].npcRefs, ['recruiter', 'trader']);
    assert.deepEqual(project.preservation, campaignProjectFixture().preservation);
    assert.deepEqual(project.semantics.namespaces, campaignProjectFixture().semantics.namespaces);
    assert.equal(serializeNpcProject(campaignProjectFixture()), before);
    for (const name of ['id', 'profile', 'storageKey', 'namespaceRef', 'stages.0.id', 'definition.version'])
      assert.throws(() => editCampaign(project, questId, fieldEdit(name, 'anything'), () => 'unused'), /AUTHORING_CAMPAIGN_FIELD/);
  });

  it('supports every objective kind, keeps stable identity and removes inactive variant fields explicitly', () => {
    for (const kind of ['deliver-items', 'hold-items', 'credits', 'at-block', 'quest-status', 'extension-event']) {
      let project = editCampaign(campaignProjectFixture(), questId, fieldEdit('definition.objectives.0.kind', kind), () => 'unused');
      const fields = campaignFields(project, questId).sections.flatMap(section => section.fields).filter(field => field.path.startsWith('definition.objectives.0.'));
      const expected = {
        'deliver-items': ['typeId', 'count'], 'hold-items': ['typeId', 'count'], credits: ['amount'], 'at-block': ['x', 'y', 'z'],
        'quest-status': ['questRef', 'status'], 'extension-event': ['event', 'target'],
      }[kind];
      assert.deepEqual(fields.slice(3).map(field => field.path.split('.').at(-1)), expected);
      assert.equal(project.semantics.quests[0].definition.objectives[0].id, 'deliver-ore');
      for (const key of expected) {
        const value = key === 'questRef' ? questId : key === 'status' ? 'active' : key === 'event' ? 'dock-event' : key === 'target' ? 'Dock A' : '5';
        project = editCampaign(project, questId, fieldEdit('definition.objectives.0.' + key, value), () => 'unused');
      }
      assert.ok(campaignFields(project, questId).sections.length > 0);
    }
  });

  it('adds and removes all component collections and preserves deliberate dangling references/invalid drafts', () => {
    for (const collection of ['stages', 'prerequisites', 'objectives', 'rewards', 'transitions']) {
      let project = campaignProjectFixture();
      const initial = collection === 'stages' ? project.semantics.quests[0].stages.length : project.semantics.quests[0].definition[collection].length;
      project = editCampaign(project, questId, { op: 'add', collection, kind: 'deliver-items' }, () => 'new-component');
      let fields = campaignFields(project, questId).sections.flatMap(section => section.fields);
      if (collection === 'prerequisites') {
        project = editCampaign(project, questId, fieldEdit('definition.prerequisites.0.questRef', questId), () => 'unused');
        project = editCampaign(project, questId, fieldEdit('definition.prerequisites.0.status', 'complete'), () => 'unused');
      }
      assert.ok(fields.some(field => field.path.startsWith(keyOf(collection) + '.' + initial + '.')));
      project = editCampaign(project, questId, { op: 'remove', collection, index: initial }, () => 'unused');
      assert.equal(collection === 'stages' ? project.semantics.quests[0].stages.length : project.semantics.quests[0].definition[collection].length, initial);
    }
    const missingStage = editCampaign(campaignProjectFixture(), questId, { op: 'remove', collection: 'stages', index: 0 }, () => 'unused');
    assert.deepEqual(missingStage.semantics.quests[0].stageRefs, ['claim']);
    assert.equal(missingStage.semantics.quests[0].definition.initialStageRef, 'delivery');
    assert.ok(validateNpcProject(missingStage).some(issue => issue.code === 'CAMPAIGN_STAGE_REFERENCE'));
    let invalid = editCampaign(campaignProjectFixture(), questId, fieldEdit('definition.cooldownMs', ''), () => 'unused');
    assert.equal(invalid.semantics.quests[0].definition.cooldownMs, '');
    assert.ok(validateNpcProject(invalid).some(issue => issue.code === 'CAMPAIGN_NUMBER'));
    invalid = editCampaign(invalid, questId, fieldEdit('definition.cooldownMs', 'Infinity'), () => 'unused');
    assert.equal(invalid.semantics.quests[0].definition.cooldownMs, 'Infinity');
    assert.ok(campaignFields(invalid, questId).sections.length > 0, 'Semantic invalidity is not a reason to erase the form');
    invalid = editCampaign(invalid, questId, fieldEdit('definition.cooldownMs', '1.5'), () => 'unused');
    assert.equal(invalid.semantics.quests[0].definition.cooldownMs, 1.5);
    assert.ok(validateNpcProject(invalid).some(issue => issue.code === 'CAMPAIGN_NUMBER'));
    invalid = editCampaign(invalid, questId, fieldEdit('definition.rewards.0.reputationNpcRef', ''), () => 'unused');
    assert.equal(invalid.semantics.quests[0].definition.rewards[0].reputationNpcRef, null);
    invalid = editCampaign(invalid, questId, fieldEdit('definition.transitions.1.toStageRef', ''), () => 'unused');
    assert.equal(invalid.semantics.quests[0].definition.transitions[1].toStageRef, null);
    invalid = editCampaign(invalid, questId, fieldEdit('definition.initialStageRef', ''), () => 'unused');
    assert.equal(invalid.semantics.quests[0].definition.initialStageRef, '');
  });

  it('refuses unknown commands, malformed shapes, unowned paths, invented references and colliding IDs without mutation', () => {
    const project = campaignProjectFixture(), original = serializeNpcProject(project);
    assert.throws(() => campaignFields(project, 'missing'), /UNAVAILABLE/);
    const legacy = structuredClone(project); legacy.semantics.quests[0].profile = 'quest/v1'; assert.throws(() => campaignFields(legacy, questId), /UNAVAILABLE/);
    for (const definition of [{}, { ...project.semantics.quests[0].definition, version: 2 },
      { ...project.semantics.quests[0].definition, future: true }]) {
      const malformed = structuredClone(project); malformed.semantics.quests[0].definition = definition;
      assert.throws(() => campaignFields(malformed, questId), /SHAPE/);
    }
    for (const [command, code] of [
      [fieldEdit('__proto__.polluted', 'yes'), 'FIELD'], [fieldEdit('name', 123), 'VALUE'],
      [fieldEdit('definition.initialStageRef', 'invented-stage'), 'REFERENCE'], [fieldEdit('definition.objectives.0.kind', 'invented'), 'REFERENCE'],
      [fieldEdit('definition.transitions.0.npcRefs', 'recruiter'), 'REFERENCE'], [fieldEdit('definition.transitions.0.npcRefs', ['missing-npc']), 'REFERENCE'],
      [{ op: 'add', collection: 'unknown' }, 'COLLECTION'], [{ op: 'remove', collection: 'stages', index: -1 }, 'COMPONENT'],
      [{ op: 'remove', collection: 'stages', index: 99 }, 'COMPONENT'], [{ op: 'remove', collection: 'stages', index: 0.5 }, 'COMPONENT'],
      [{ op: 'unknown', collection: 'stages' }, 'COMMAND'], [{ op: 'add', collection: 'objectives', kind: 'unknown' }, 'KIND'],
    ]) assert.throws(() => editCampaign(project, questId, command, () => 'fresh'), new RegExp('AUTHORING_CAMPAIGN_' + code));
    for (const id of ['delivery', 'recruiter', 'deliver-ore', '', 'bad space', null])
      assert.throws(() => editCampaign(project, questId, { op: 'add', collection: 'stages' }, () => id), /AUTHORING_CAMPAIGN_ID/);
    const broken = structuredClone(project); broken.semantics.quests[0].definition.transitions[0].npcRefs = ['missing-npc'];
    const retained = editCampaign(broken, questId, fieldEdit('definition.transitions.0.npcRefs', ['missing-npc']), () => 'unused');
    assert.deepEqual(retained.semantics.quests[0].definition.transitions[0].npcRefs, ['missing-npc']);
    broken.semantics.quests[0].definition.initialStageRef = 'missing-stage';
    assert.equal(editCampaign(broken, questId, fieldEdit('definition.initialStageRef', 'missing-stage'), () => 'unused').semantics.quests[0].definition.initialStageRef, 'missing-stage');
    assert.equal(serializeNpcProject(project), original); assert.equal(Object.prototype.polluted, undefined);
  });

  it('indexes owned components and every nested dependency, including broken and same-local-ID references', () => {
    const project = campaignProjectFixture();
    project.semantics.quests[0].definition.prerequisites = [{ questRef: 'absent-quest', status: 'complete' }];
    project.semantics.quests[0].definition.objectives.push({ id: 'status-objective', name: 'Status', kind: 'quest-status', stageRef: 'claim', questRef: 'absent-quest', status: 'complete' });
    project.semantics.quests[0].definition.rewards[0].reputationNpcRef = 'trader'; project.semantics.quests[0].definition.rewards[0].reputationDelta = 1;
    const before = serializeNpcProject(project), index = authoringIndex(project, 'dialogue-trader');
    const transition = campaignComponentId(questId, 'transition', 'handover'), objective = campaignComponentId(questId, 'objective', 'deliver-ore');
    assert.equal(index.lookup(transition).campaignRef, questId); assert.equal(index.lookup(objective).kind, 'objective');
    assert.equal(index.lookup('delivery').campaignRef, questId);
    assert.ok(authoringReferences(index, transition).outgoing.some(ref => ref.targetId === objective && ref.resolved));
    assert.ok(authoringReferences(index, transition).outgoing.some(ref => ref.targetId === 'trader' && ref.resolved));
    assert.ok(authoringReferences(index, transition).incoming.some(ref => ref.sourceId === 'root-trader' && ref.property === 'entry.action.transitionRef'));
    assert.ok(authoringReferences(index, questId).outgoing.some(ref => ref.targetId === 'absent-quest' && !ref.resolved));
    assert.ok(authoringReferences(index, campaignComponentId(questId, 'reward', 'delivery-bonus')).outgoing.some(ref => ref.targetId === 'trader' && ref.resolved));
    assert.equal(searchAuthoring(index, 'handover', 'transition')[0].id, transition);
    assert.equal(serializeNpcProject(project), before);
    const malformed = structuredClone(project); malformed.semantics.quests[0].definition = {};
    assert.equal(authoringIndex(malformed, 'dialogue-trader').lookup(transition), null);
    const broken = structuredClone(project); broken.semantics.nodes[1].entry.action.transitionRef = 'missing';
    assert.ok(authoringIndex(broken, 'dialogue-trader').references.some(ref => ref.property === 'entry.action.transitionRef' && !ref.resolved));
    broken.semantics.nodes[1].entry.action.questRef = 123;
    assert.equal(authoringIndex(broken, 'dialogue-trader').references.filter(ref => ref.property === 'entry.action.transitionRef').length, 2);
    broken.semantics.nodes[0].entry.action.transitionRef = null;
    assert.equal(authoringIndex(broken, 'dialogue-trader').references.filter(ref => ref.property === 'entry.action.transitionRef').length, 1);
  });
});

describe('Single-authority quest inspector DOM', () => {
  const windows: JSDOM[] = [], workspaces: Blockly.Workspace[] = [];
  beforeEach(() => Blockly.Events.disable());
  const projectInterfaces = [];
  afterEach(async () => {
    await Promise.all(projectInterfaces.splice(0).map(ui => ui.dispose())); workspaces.splice(0).forEach(workspace => workspace.dispose()); windows.splice(0).forEach(window => window.window.close()); Blockly.Events.enable(); });
  function setup(readOnlyView = false) {
    const dom = new JSDOM(shell, { url: 'https://quests.test/' }); windows.push(dom);
    const browser = dom.window, document = browser.document, downloads: Blob[] = [];
    Object.defineProperty(browser, 'indexedDB', { value: new IDBFactory() }); Object.defineProperty(browser, 'Blob', { value: Blob });
    browser.HTMLAnchorElement.prototype.click = () => {};
    browser.URL.createObjectURL = blob => { downloads.push(blob); return 'blob:quest-test'; }; browser.URL.revokeObjectURL = () => {};
    let accept = true; browser.confirm = () => accept;
    const workspace = new Blockly.Workspace(); workspaces.push(workspace);
    let authoring;
    const ui = createProjectUI({ Blockly, workspace, browser, regenerate: () => {}, onView: () => authoring.refresh() });
    projectInterfaces.push(ui);
    authoring = createAuthoringUI({ Blockly, workspace, projectUI: ui, document });
    const element = id => document.getElementById(id);
    const load = async () => {
      const project = campaignProjectFixture();
      if (readOnlyView) {
        const root = project.semantics.nodes.find(node => node.id === 'root-trader');
        root.entry = { action: { kind: 'gravity', active: true } };
        root.reactions = [0, 1, -1].map(code => ({ code, nodeRef: 'result-trader' }));
      }
      const source = serializeNpcProject(project);
      await ui.onFileLoad({ target: { value: '', files: [{ name: 'campaign.json', size: source.length, arrayBuffer: async () => new TextEncoder().encode(source) }] } });
      element('pendingDialogue').value = 'dialogue-trader'; element('pendingOpen').click();
      await settle(() => ui.controller.dialogueId() === 'dialogue-trader' && !ui.hasUnsavedWork());
      await authoring.selectEntity(questId);
    };
    const input = path => element('authoringFields').querySelector('[data-campaign-field="' + path + '"]');
    const change = (path, value) => { const control = input(path); control.focus(); control.value = value; control.dispatchEvent(new browser.Event(control.tagName === 'SELECT' ? 'change' : 'input')); return control; };
    return { ui, authoring, browser, document, element, load, input, change, downloads, accept: value => { accept = value; } };
  }
  async function settle(condition) {
    for (let i = 0; i < 100; i++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 5)); }
    assert.fail('Quest inspector action failed to reach its asserted state');
  }

  it('edits every rule without Blockly permission; keeps keystrokes, applies the selected NPC and supports undo/redo', async () => {
    const test = setup(true); await test.load();
    assert.equal(test.ui.controller.editable(), false);
    assert.match(test.element('authoringPermission').textContent, /Central quest draft/);
    assert.equal(test.element('authoringAdd').disabled, true); assert.equal(test.element('authoringEnabled').disabled, true);
    const before = test.ui.controller.export(), original = test.ui.controller.project().preservation;
    const control = test.change('name', '<script>Renamed</script>'); test.authoring.refresh();
    assert.equal(test.document.activeElement, control); assert.equal(control.value, '<script>Renamed</script>');
    assert.equal(test.ui.controller.export(), before); assert.equal(test.ui.hasUnsavedWork(), true);
    assert.equal(JSON.parse(test.element('projectJson').value).semantics.quests[0].name, '<script>Renamed</script>');
    assert.equal(test.element('authoringFields').querySelector('script'), null);
    test.change('definition.cooldownMs', '');
    assert.match(test.element('authoringFields').querySelector('[data-campaign-diagnostics]').textContent, /CAMPAIGN_NUMBER/);
    test.change('definition.cooldownMs', '2000');
    test.element('authoringFields').querySelector('[data-campaign-apply]').click();
    await settle(() => test.ui.controller.project().semantics.quests[0].name === '<script>Renamed</script>' && !test.ui.hasUnsavedWork());
    assert.equal(test.ui.controller.dialogueId(), 'dialogue-trader'); assert.equal(test.ui.controller.project().semantics.quests[0].definition.cooldownMs, 2000);
    assert.deepEqual(test.ui.controller.project().preservation, original);
    test.element('projectUndo').click(); await settle(() => test.ui.controller.project().semantics.quests[0].name !== '<script>Renamed</script>');
    test.element('projectRedo').click(); await settle(() => test.ui.controller.project().semantics.quests[0].name === '<script>Renamed</script>');
    assert.equal(await test.authoring.selectEntity(campaignComponentId(questId, 'transition', 'handover')), true);
    assert.ok(test.input('definition.transitions.1.npcRefs')); assert.equal(test.element('authoringReferences').querySelectorAll('button').length > 0, true);
    assert.equal(await test.authoring.selectEntity('delivery'), true); assert.ok(test.input('stages.0.name'));
  });

  it('rebuilds union/add/remove controls and retains missing reference options without translating IDs', async () => {
    const test = setup(); await test.load();
    const old = test.change('definition.objectives.0.kind', 'at-block');
    assert.notEqual(test.input('definition.objectives.0.kind'), old); assert.ok(test.input('definition.objectives.0.x'));
    test.change('definition.objectives.0.x', '-4');
    test.change('definition.objectives.0.kind', 'quest-status');
    test.change('definition.objectives.0.questRef', questId); test.change('definition.objectives.0.status', 'active');
    test.change('definition.objectives.0.kind', 'extension-event');
    test.change('definition.objectives.0.event', 'dock'); test.change('definition.objectives.0.target', 'Dock');
    for (const collection of ['stages', 'prerequisites', 'objectives', 'rewards', 'transitions']) {
      test.input('name').blur(); const before = test.element('authoringFields').querySelectorAll('[data-campaign-remove]').length;
      test.element('authoringFields').querySelector('[data-campaign-add="' + collection + '"]').click();
      assert.equal(test.element('authoringFields').querySelectorAll('[data-campaign-remove]').length, before + 1);
      [...test.element('authoringFields').querySelectorAll('[data-campaign-remove]')].filter(button => button.dataset.campaignRemove.startsWith(collection + '.')).at(-1).click();
      assert.equal(test.element('authoringFields').querySelectorAll('[data-campaign-remove]').length, before);
    }
    const npc = test.input('definition.transitions.0.npcRefs');
    [...npc.options].forEach(option => { option.selected = ['recruiter', 'trader'].includes(option.value); }); npc.focus(); npc.dispatchEvent(new test.browser.Event('change'));
    assert.deepEqual(test.ui.businessDraft().project.semantics.quests[0].definition.transitions[0].npcRefs, ['recruiter', 'trader']);
    const draft = test.ui.businessDraft(); draft.project.semantics.quests[0].definition.initialStageRef = 'missing-stage';
    draft.project.semantics.quests[0].definition.transitions[0].npcRefs = ['missing-npc'];
    npc.blur(); test.ui.stageBusinessEdit(draft.project, draft.stamp); test.authoring.refresh();
    assert.equal(test.input('definition.initialStageRef').value, 'missing-stage');
    assert.match(test.input('definition.initialStageRef').textContent, /Unresolved reference: missing-stage/);
    assert.equal([...test.input('definition.transitions.0.npcRefs').selectedOptions][0].value, 'missing-npc');
  });

  it('preserves invalid JSON, rejected navigation and stale controls instead of silently applying a newer or foreign draft', async () => {
    const test = setup(); await test.load();
    const old = test.change('name', 'Retained draft');
    test.accept(false); assert.equal(await test.ui.selectDialogue('dialogue-commander'), false);
    assert.equal(JSON.parse(test.element('projectJson').value).semantics.quests[0].name, 'Retained draft');
    test.element('projectJson').value = '{unfinished'; test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    old.value = 'Must not replace'; old.dispatchEvent(new test.browser.Event('input'));
    assert.equal(test.element('projectJson').value, '{unfinished'); assert.match(test.element('authoringStatus').textContent, /AUTHORING_INVALID_BUSINESS_DRAFT/);
    old.blur(); test.authoring.refresh(); assert.match(test.element('authoringFields').textContent, /invalid project JSON/);
    assert.equal(await test.ui.exportOriginal(), true); assert.equal(await test.downloads.at(-1).text(), '{unfinished');
    test.accept(true); await test.ui.selectDialogue('dialogue-commander'); await test.authoring.selectEntity(questId);
    old.dispatchEvent(new test.browser.Event('input')); assert.match(test.element('authoringStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    const apply = test.element('authoringFields').querySelector('[data-campaign-apply]');
    await test.authoring.selectEntity('commander'); apply.click(); assert.match(test.element('authoringStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
  });

  it('renders malformed definitions read-only and retains live stale-operation failures', async () => {
    const test = setup(); await test.load();
    const old = test.input('name'); old.focus(); const stamp = test.ui.businessDraft();
    const next = structuredClone(stamp.project); next.semantics.quests[0].name = 'External newer draft'; test.ui.stageBusinessEdit(next, stamp.stamp);
    old.value = 'Stale'; old.dispatchEvent(new test.browser.Event('input'));
    assert.match(test.element('authoringStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.equal(test.ui.businessDraft().project.semantics.quests[0].name, 'External newer draft');
    const draft = test.ui.businessDraft(); draft.project.semantics.quests[0].definition = {}; old.blur();
    test.ui.stageBusinessEdit(draft.project, draft.stamp); test.authoring.refresh();
    assert.match(test.element('authoringStatus').textContent, /AUTHORING_CAMPAIGN_SHAPE/); assert.equal(test.input('name'), null);
    assert.match(test.element('projectJson').value, /"definition": \{\}/);
  });
});
