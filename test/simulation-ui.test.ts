/** Real project/Blockly/JSDOM workflow; no simulation host or persistence authority is mocked. */
import { speech } from '../ui/src/simulationLab.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { createProjectUI } from '../ui/src/projectUi.js';
import { createAuthoringUI } from '../ui/src/authoringUi.js';
import { createSimulationUI } from '../ui/src/simulationUi.js';
import { simulationEnglish, simulationMessage } from '../ui/src/simulationMessages.js';
import { simulationTranslations } from '../ui/src/simulationTranslations.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { projectFromDialogue, serializeNpcProject, projectSemanticSnapshot } from '../src/project/NpcProject.js';
import { simulationIr, simulationNode } from './simulation-fixtures.js';
import { DialogueSimulator } from '../src/simulation/DialogueSimulator.js';

registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
describe('Source-mapped Test panel and complete interface locales', () => {
  const windows: JSDOM[] = [], workspaces: Blockly.Workspace[] = [];
  beforeEach(() => Blockly.Events.disable());
  const projectInterfaces = [];
  afterEach(async () => {
    await Promise.all(projectInterfaces.splice(0).map(ui => ui.dispose())); for (const workspace of workspaces.splice(0)) workspace.dispose(); for (const dom of windows.splice(0)) dom.window.close(); Blockly.Events.enable(); });
  function setup() {
    const dom = new JSDOM(shell, { url: 'https://simulation.test/' }); windows.push(dom);
    const browser = dom.window, document = browser.document, downloads: { name: string; blob: Blob }[] = [];
    Object.defineProperty(browser, 'indexedDB', { value: new IDBFactory() }); Object.defineProperty(browser, 'Blob', { value: Blob });
    let blob: Blob, accept = true;
    browser.URL.createObjectURL = value => { blob = value; return 'blob:simulation-test'; }; browser.URL.revokeObjectURL = () => {};
    browser.HTMLAnchorElement.prototype.click = function () { downloads.push({ name: this.download, blob }); };
    browser.confirm = () => accept;
    const workspace = new Blockly.Workspace(); workspaces.push(workspace);
    let authoring, simulation;
    const project = createProjectUI({ Blockly, workspace, browser, regenerate: () => {}, onView: () => { authoring.refresh(); simulation.refresh(); } });
    projectInterfaces.push(project);
    authoring = createAuthoringUI({ Blockly, workspace, projectUI: project, document, simulationAvailable: true });
    simulation = createSimulationUI({ projectUI: project, authoring, document, browser, catalog: { volume: row => Number(Object.keys(row)[0]) * 2 } });
    const element = (id: string) => document.getElementById(id), event = (id: string, type = 'click') => element(id).dispatchEvent(new browser.Event(type, { bubbles: true }));
    const load = async (raw: string) => project.onFileLoad({ target: { value: 'selected', files: [{ name: 'test.npc-project.json', size: Buffer.byteLength(raw), arrayBuffer: async () => new TextEncoder().encode(raw) }] } });
    return { browser, document, project, authoring, simulation, workspace, element, event, load, downloads, accept: (value: boolean) => { accept = value; } };
  }
  async function settle(condition: () => boolean) {
    for (let i = 0; i < 100; i++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 5)); }
    assert.fail('Simulation UI did not reach the independently asserted state');
  }
  it('replays from a selected node, stops before effects and inspects actual branches, deltas and profiles', async () => {
    const test = setup(), doc = merchant(), el = test.element, click = test.event;
    assert.equal(speech(doc.semantics, { id: 'opaque', textRef: null }), 'opaque');
    await test.load(serializeNpcProject(doc)); await test.simulation.newScenario();
    const [hello, pay] = doc.semantics.nodes;
    await test.authoring.selectEntity(doc.semantics.dialogues[0].id);
    click('labat'); assert.match(el('simulationStatus').textContent, /SELECT_NODE/);
    await test.authoring.selectEntity(pay.id);
    click('labstop'); assert.equal(el('labStops').textContent, pay.id);
    click('labat'); click('labresume');
    assert.equal(test.simulation.report().inspection.conversations.alice.nodeId, pay.id);
    assert.equal(test.simulation.report().inspection.ports.players[0].credits, 100);
    click('labstop'); click('labresume');
    assert.match(el('labWatch').textContent, /100 → 75/);
    click('labback'); click('labback');
    assert.equal(test.simulation.report().inspection.ports.players[0].credits, 100);
    click('simulationStep');
    const recorded = await test.simulation.record();
    assert.equal(recorded.steps[0].kind, 'enter-at');
    click('simulationRun'); assert.equal(test.simulation.report().inspection.ports.players[0].credits, 75);
    click('labcapture'); assert.match(el('simulationStatus').textContent, /PROFILE_NAME/);
    el('labName').value = 'Test'; click('labapplyProfile'); assert.match(el('simulationStatus').textContent, /PROFILE_UNAVAILABLE/);
    click('labcapture'); assert.equal(el('labProfiles').children.length, 1);
    el('simulationActor').value = 'bob'; click('labapplyProfile');
    assert.equal(JSON.parse(el('simulationFixture').value).ports.players[1].credits, 75);
    await test.simulation.load();
    assert.equal(test.simulation.stageScene((draft, actor) => ({ ...draft, name: actor })), true);
    assert.equal(JSON.parse(el('simulationFixture').value).name, 'alice');
    await test.simulation.load(); await test.simulation.record(); test.accept(false);
    assert.equal(test.simulation.stageScene(value => value), false);
    test.accept(true); await test.simulation.load();
    click('labvolumes'); assert.match(el('simulationStatus').textContent, /CAPACITY/);
    el('labCapacity').value = '21'; click('labvolumes'); assert.match(el('simulationStatus').textContent, /BLOCK_IDS_REQUIRED/);
    const draft = JSON.parse(el('simulationFixture').value);
    draft.ports.players[0].inventory = { 5: 2 }; draft.ports.catalog.blockIds = [6];
    el('simulationFixture').value = JSON.stringify(draft); await test.simulation.load();
    click('labvolumes'); await test.simulation.load(); assert.match(el('labWatch').textContent, /20 \/ 21/);
    click('labbatch'); assert.equal(test.downloads.at(-1).name.endsWith('.batch.json'), true);
    click('simulationStart'); click('labresume'); assert.match(el('labSpeech').textContent, /hello/);
    assert.match(el('labPaths').textContent, /0 \/ 3/);
    el('simulationChoices').querySelector('button').click(); click('labresume');
    assert.match(el('labPaths').textContent, /2 \/ 3/);
    click('labbatch');
    const rows = JSON.parse(await test.downloads.at(-1).blob.text()).cases;
    assert.equal(rows[0].report.verdict, 'unasserted'); assert.equal(rows[1].scenario.ports.players[0].credits, 0);
    assert.equal(rows[2].scenario.ports.players[0].available, false);
    assert.ok(rows[0].paths.visited.includes(hello.id + ' ? 0'));
    draft.steps = [{ kind: 'enter-at', actor: 'alice', invocationId: 'unknown', dialogueRef: draft.dialogueRef, nodeId: 'unknown' }]; el('simulationFixture').value = JSON.stringify(draft);
    await test.simulation.load(); click('labbatch'); assert.match(el('labBatch').textContent, /UNKNOWN_NODE/);
    draft.ports.players.shift(); draft.steps = []; el('simulationFixture').value = JSON.stringify(draft);
    await test.simulation.load(); click('labcapture'); assert.match(el('simulationStatus').textContent, /PLAYER_UNAVAILABLE/);
    click('labbatch'); assert.equal(JSON.parse(await test.downloads.at(-1).blob.text()).cases[0].scenario.steps.length, 2);
  });
  function merchant() {
    let next = 0;
    return projectFromDialogue(simulationIr([
      simulationNode('hello', { choices: [{ label: '<script>not executable</script> Buy', target: 'pay' }] }),
      simulationNode('pay', { action: { kind: 'adjust-credits', amount: -25 }, reactions: [{ code: 0, target: 'done' }, { code: -1, target: 'done' }] }), simulationNode('done'),
    ]), { engine: 'simulation-fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'sim-ui-' + ++next);
  }
  it('has every simulation key in every interface language and refuses inherited/unknown keys', () => {
    const keys = Object.keys(simulationEnglish).sort();
    for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
      if (locale !== 'en') assert.deepEqual(Object.keys(simulationTranslations[locale]).sort(), keys);
      for (const key of keys) assert.equal(typeof simulationMessage(key, locale), 'string');
    }
    assert.equal(simulationMessage('step', 'unknown'), simulationEnglish.step);
    assert.equal(typeof simulationMessage('step'), 'string');
    assert.throws(() => simulationMessage('toString'), /MESSAGE_UNKNOWN/); assert.throws(() => simulationMessage('missing'), /MESSAGE_UNKNOWN/);
  });
  it('invalidates execution synchronously without rewriting the fixture or simulation report', async () => {
    const test = setup(); test.simulation.invalidate();
    assert.equal(test.element('simulationPlay').disabled, true);
    assert.equal(test.element('simulationReport').dataset.stale, 'false');
    await test.load(serializeNpcProject(merchant())); await test.simulation.newScenario();
    test.event('simulationStart'); test.event('simulationPlay');
    const before = test.simulation.report(), fixture = test.element('simulationFixture').value;
    const rendered = test.element('simulationReport').textContent;
    assert.equal(test.element('simulationPlay').disabled, false);
    test.simulation.invalidate();
    assert.equal(test.element('simulationPlay').disabled, true);
    assert.equal(test.element('simulationReport').dataset.stale, 'true');
    for (const button of test.document.querySelectorAll('#simulationTrace button, #simulationChoices button')) assert.equal(button.disabled, true);
    assert.deepEqual(test.simulation.report(), before);
    assert.equal(test.element('simulationFixture').value, fixture);
    assert.equal(test.element('simulationReport').textContent, rendered);
    test.simulation.refresh();
    assert.equal(test.element('simulationPlay').disabled, false);
    assert.equal(test.element('simulationReport').dataset.stale, 'false');
    test.element('simulationFixture').value = fixture + ' ';
    test.simulation.invalidate(); test.simulation.refresh();
    assert.equal(test.element('simulationPlay').disabled, true);
    assert.equal(test.element('simulationReport').dataset.stale, 'true');
  });
  it('limits live simulation permission scans to the actual Test panel and discovers newly inserted controls', () => {
    const test = setup(), panel = test.element('workspacetest'), query = test.document.querySelectorAll;
    const fresh = test.document.createElement('button'); fresh.dataset.simulationExecute = ''; panel.append(fresh);
    const trace = test.document.createElement('button'); test.element('simulationTrace').append(trace);
    const refusal = new Error('Whole-document permission scan forbidden');
    test.document.querySelectorAll = () => { throw refusal; };
    try {
      test.simulation.invalidate();
      assert.equal(fresh.disabled, true); assert.equal(trace.disabled, true);
      assert.equal(test.element('simulationPlay').disabled, true);
      fresh.remove();
      const replacement = test.document.createElement('button'); replacement.dataset.simulationExecute = ''; panel.append(replacement);
      test.simulation.refresh(); assert.equal(replacement.disabled, true);
      assert.throws(() => test.document.querySelectorAll('button'), error => error === refusal, 'The broad-scan refusal is actually armed');
    } finally { test.document.querySelectorAll = query; }
  });
  it('compares actual permission properties before writing unchanged disabled and stale presentation state', () => {
    const test = setup(), button = test.element('simulationPlay'), report = test.element('simulationReport');
    let disabled = button.disabled, writes = 0, attributes = 0;
    Object.defineProperty(button, 'disabled', { configurable: true, get: () => disabled, set: value => { writes++; disabled = value; } });
    const setAttribute = report.setAttribute;
    report.setAttribute = function (...args) { if (args[0] === 'data-stale') attributes++; return Reflect.apply(setAttribute, this, args); };
    test.simulation.invalidate(); test.simulation.invalidate();
    assert.equal(writes, 0); assert.equal(attributes, 0);
    disabled = false; Reflect.apply(setAttribute, report, ['data-stale', 'true']);
    test.simulation.invalidate(); assert.equal(disabled, true); assert.equal(writes, 1); assert.equal(attributes, 1);
    test.simulation.refresh(); assert.equal(writes, 1); assert.equal(attributes, 1);
  });
  it('records two-player commands, saves through the real project authority and exports reloadable fixture/report data', async () => {
    const test = setup(), document = merchant(); assert.equal(await test.load(serializeNpcProject(document)), true);
    assert.equal(test.element('workspaceTabtest').disabled, false); assert.equal(test.authoring.showView('test'), true);
    assert.equal(await test.simulation.newScenario(), true);
    test.event('simulationStart'); test.event('simulationPlay');
    assert.equal(test.element('simulationChoices').querySelectorAll('script').length, 0);
    test.element('simulationChoices').querySelector('button').click(); test.event('simulationPlay');
    assert.equal(test.simulation.report().inspection.ports.players[0].credits, 75);
    test.element('simulationActor').value = 'bob'; test.event('simulationActor', 'change'); test.event('simulationStart'); test.event('simulationPlay');
    test.element('simulationChoices').querySelector('button').click(); test.event('simulationPlay');
    assert.equal(test.simulation.report().inspection.ports.players[1].credits, 75);
    const value = await test.simulation.record();
    assert.ok(value.steps.some(step => step.kind === 'choose')); assert.deepEqual(value.expected, []);
    assert.equal(test.simulation.report().verdict, 'unasserted');
    const recordedTrace = test.simulation.report().inspection.trace;
    test.event('simulationRun');
    assert.deepEqual(test.simulation.report().inspection.ports.players.map(player => player.credits), [75, 75]);
    assert.deepEqual(test.simulation.report().inspection.trace, recordedTrace);
    assert.equal(test.element('simulationReport').dataset.stale, 'false');
    test.event('simulationRun');
    assert.deepEqual(test.simulation.report().inspection.trace, recordedTrace);
    const before = test.project.controller.export(); assert.equal(await test.simulation.saveScenario(), true);
    assert.notEqual(test.project.controller.export(), before);
    assert.equal(test.project.controller.project().semantics.scenarios[0].id, value.id);
    assert.equal(test.element('simulationReport').dataset.stale, 'true');
    assert.equal(await test.simulation.record(), false);
    assert.equal(await test.simulation.load(), true);
    test.event('simulationExport'); test.event('simulationExportReport');
    const exported = JSON.parse(await test.downloads[0].blob.text()), report = JSON.parse(await test.downloads[1].blob.text());
    assert.deepEqual(exported.expected, []); assert.equal(report.stale, false); assert.equal(report.report.nativeQualified, false);
    const ir = simulationIr([simulationNode('done')]);
    // A reload using its actual project proves that export does not require any UI-owned session or closures.
    assert.equal(typeof new DialogueSimulator({ [exported.dialogueRef]: ir }, { ...exported, steps: [] }).report(), 'object');
    test.event('simulationRun');
    assert.deepEqual(test.simulation.report().inspection.ports.players.map(player => player.credits), [75, 75]);
    // Imported invocation IDs need not be sequential; a new UI entry must never reuse an executed attachment.
    const imported = JSON.parse(test.element('simulationFixture').value);
    imported.steps[0].invocationId = 'ui-invocation-1';
    imported.steps.find(step => step.kind === 'enter' && step.actor === 'bob').invocationId = 'external-entry';
    test.element('simulationFixture').value = JSON.stringify(imported); await test.simulation.load(); test.event('simulationRun');
    test.element('simulationActor').value = 'alice'; test.event('simulationStart');
    assert.equal((await test.simulation.record()).steps.at(-1).invocationId, 'ui-invocation-2');
    const saved = test.project.controller.project().semantics.scenarios[0];
    test.element('simulationSaved').value = saved.id; test.event('simulationSaved', 'change');
    assert.equal(JSON.parse(test.element('simulationFixture').value).id, saved.id);
    assert.equal(await test.simulation.load(), true);
    test.event('simulationRestart'); assert.equal(test.simulation.report().inspection.trace.length, 0);
  });
  it('preserves drafts and makes reports stale on fixture edits, unapplied project JSON and business changes', async () => {
    const test = setup(); await test.load(serializeNpcProject(merchant())); await test.simulation.newScenario();
    test.event('simulationStart'); test.event('simulationPlay'); const trace = test.simulation.report().inspection.trace.length;
    const original = test.element('simulationFixture').value;
    test.element('simulationFixture').value = original + ' '; test.event('simulationFixture', 'input');
    assert.equal(test.element('simulationPlay').disabled, true); assert.equal(test.element('simulationReport').dataset.stale, 'true');
    assert.equal(await test.simulation.record(), false); assert.equal(test.simulation.report().inspection.trace.length, trace);
    test.accept(false); assert.equal(await test.simulation.newScenario(), false); assert.equal(test.element('simulationFixture').value, original + ' ');
    test.accept(true); assert.equal(await test.simulation.newScenario(), true);
    assert.equal(test.downloads[0].name, 'unapplied-simulation-fixture.json');
    test.event('projectJson', 'input'); assert.equal(test.element('simulationPlay').disabled, true); assert.equal(await test.simulation.load(), false);
    test.event('simulationExportReport'); assert.equal(JSON.parse(await test.downloads.at(-1).blob.text()).stale, true);
    assert.equal(await test.simulation.newScenario(), false);
    // Importing a backed-up project is the existing protected route, not a simulator bypass of its draft guard.
    await test.load(serializeNpcProject(merchant())); await test.simulation.newScenario();
    const changed = test.project.controller.project();
    changed.semantics.texts[0].values.en = 'Business edit';
    await test.load(serializeNpcProject(changed));
    await settle(() => !test.project.controller.hasUnsavedWork());
    assert.equal(test.element('simulationReport').dataset.stale, 'true');
  });
  it('uses bounded admissions, clock/fault commands and source navigation without evaluating source', async () => {
    const test = setup(); assert.equal(test.simulation.report(), null); assert.equal(await test.simulation.record(), false);
    assert.equal(await test.simulation.load(), false); assert.equal(await test.simulation.newScenario(), false);
    test.event('simulationExportReport'); assert.match(test.element('simulationStatus').textContent, /first/);
    await test.load(serializeNpcProject(merchant())); await test.simulation.newScenario();
    const validFixture = JSON.parse(test.element('simulationFixture').value);
    test.event('simulationStart'); test.event('simulationStep');
    for (const control of ['simulationPollWait', 'simulationCancelWait', 'simulationNotifyClose']) test.event(control);
    assert.deepEqual(JSON.parse(test.element('simulationState').textContent).waits, []);
    test.event('simulationDetach'); assert.equal(test.simulation.report().inspection.conversations.alice.status, 'detached');
    test.event('simulationPollWait'); test.event('simulationStart'); test.event('simulationStep');
    test.element('simulationMilliseconds').value = '1.5'; test.event('simulationAdvance'); assert.match(test.element('simulationStatus').textContent, /INVALID_CLOCK_ADVANCE/);
    test.element('simulationMilliseconds').value = '1000'; test.event('simulationAdvance'); assert.equal(test.simulation.report().inspection.monotonicMs, 1000);
    test.element('simulationFaultPort').value = 'credits'; test.event('simulationInject');
    test.element('simulationChoices').querySelector('button').click(); test.event('simulationPlay');
    assert.equal(test.simulation.report().verdict, 'failed'); test.event('simulationClearFault');
    test.element('simulationTrace').querySelector('[data-simulation-replay]').click();
    const link = test.element('simulationTrace').querySelector('button'); link.click();
    await settle(() => test.authoring.selection().view === 'logic');
    test.element('simulationFixture').value = 'invalid JSON'; assert.equal(await test.simulation.load(), false);
    test.element('simulationFixture').value = 'x'.repeat(8 * 1024 * 1024 + 1); assert.equal(await test.simulation.load(), false);
    assert.match(test.element('simulationStatus').textContent, /BYTE_LIMIT/);
    const stamp = JSON.stringify([test.project.controller.dialogueId(), projectSemanticSnapshot(test.project.controller.project())]);
    assert.equal(await test.project.saveScenario({}, stamp), false); assert.equal(await test.project.saveScenario(validFixture, 'wrong-stamp'), false);
  });
  it('records explicit world observations, rejects malformed coordinates atomically and preserves stale-session guards', async () => {
    const test = setup(); await test.load(serializeNpcProject(merchant())); await test.simulation.newScenario();
    const fixture = JSON.parse(test.element('simulationFixture').value), npc = fixture.ports.npcs[0];
    npc.structureId = 'observed-structure'; npc.position = { x: 0, y: 0, z: 0 };
    fixture.ports.structures = [{ worldId: npc.worldId, id: npc.structureId,
      blocks: [{ x: -1, y: 2, z: 3, active: false, activatable: true }] }];
    test.element('simulationFixture').value = JSON.stringify(fixture); assert.equal(await test.simulation.load(), true);
    test.event('simulationStart'); test.event('simulationPlay');
    test.element('simulationObservedStructure').value = npc.structureId;
    for (const [axis, value] of [['X', '-1'], ['Y', '2'], ['Z', '3']]) test.element('simulationObserved' + axis).value = value;
    test.event('simulationObservePosition');
    assert.deepEqual(test.simulation.report().inspection.ports.npcs[0].position, { x: -1, y: 2, z: 3 });
    assert.equal(test.simulation.report().inspection.ports.structures[0].blocks[0].active, false);
    test.element('simulationObservedActive').checked = true; test.event('simulationObserveBlock');
    assert.equal(test.simulation.report().inspection.ports.structures[0].blocks[0].active, true);
    test.element('simulationObservedActive').checked = false; test.event('simulationObserveBlock');
    assert.equal(test.simulation.report().inspection.ports.structures[0].blocks[0].active, false);
    const recorded = await test.simulation.record(), before = test.simulation.report().inspection;
    assert.deepEqual(recorded.steps.slice(-3).map(step => step.kind), ['observe-position', 'observe-block', 'observe-block']);
    assert.equal(test.simulation.report().nativeQualified, false); assert.equal(before.pending.length, 0);
    for (const invalid of ['', '1.5', '1e3', ' 1', '01', '2147483648', '-2147483649']) {
      test.element('simulationObservedX').value = invalid; test.event('simulationObservePosition');
      assert.deepEqual(test.simulation.report().inspection, before); assert.match(test.element('simulationStatus').textContent, /SIMULATION_/);
    }
    test.element('simulationObservedX').value = '-1'; test.event('simulationRun');
    assert.deepEqual(test.simulation.report().inspection, before);
    test.event('simulationObserveDetachedNpc');
    assert.equal(test.simulation.report().inspection.ports.npcs[0].structureId, null);
    assert.equal(test.simulation.report().inspection.ports.npcs[0].position, null);
    const detached = test.simulation.report().inspection;
    test.element('simulationFixture').value += ' '; test.event('simulationFixture', 'input');
    for (const id of ['simulationObservePosition', 'simulationObserveDetachedNpc', 'simulationObserveBlock']) {
      assert.equal(test.element(id).disabled, true); test.event(id); assert.deepEqual(test.simulation.report().inspection, detached);
    }
  });
  it('keeps disabled choices inert, replaces a saved fixture atomically and refuses unsaved/stale fixture execution', async () => {
    const test = setup(), document = merchant();
    const node = document.semantics.nodes[0], choice = document.semantics.choices[0];
    document.semantics.choices.unshift({ ...choice, id: 'disabled-choice', enabled: false });
    node.choiceRefs.unshift('disabled-choice');
    await test.load(serializeNpcProject(document)); await test.simulation.newScenario();
    test.event('simulationStart'); test.event('simulationPlay');
    assert.equal(test.element('simulationChoices').children.length, 1);
    test.element('simulationChoices').querySelector('button').click(); test.event('simulationPlay');
    assert.equal(test.simulation.report().inspection.ports.players[0].credits, 75);
    await test.simulation.record(); assert.equal(await test.simulation.saveScenario(), true);
    const saved = test.project.controller.project().semantics.scenarios[0];
    test.element('simulationSaved').value = ''; test.event('simulationSaved', 'change');
    assert.equal(JSON.parse(test.element('simulationFixture').value).id, saved.id);
    test.element('simulationFixture').value = JSON.stringify({ ...saved, name: 'Replaced scenario', expected: [{ kind: 'credits', actor: 'alice', value: 75 }] });
    test.element('simulationSaved').value = saved.id;
    test.event('simulationFixture', 'input');
    test.event('simulationExportReport'); assert.equal(JSON.parse(await test.downloads.at(-1).blob.text()).stale, true);
    assert.equal(await test.simulation.saveScenario(), true);
    assert.equal(test.project.controller.project().semantics.scenarios.length, 1);
    assert.equal(test.project.controller.project().semantics.scenarios[0].name, 'Replaced scenario');
    assert.equal(await test.simulation.load(), true); test.event('simulationRun');
    assert.equal(test.simulation.report().verdict, 'passed');
    const history = test.project.controller.export();
    test.element('simulationFixture').value = JSON.stringify({ ...saved, dialogueRef: 'missing-dialogue' });
    assert.equal(await test.simulation.saveScenario(), false); assert.equal(test.project.controller.export(), history);
    const noActors = { ...saved, actors: {}, steps: [], expected: [] };
    test.element('simulationFixture').value = JSON.stringify(noActors); assert.equal(await test.simulation.load(), true);
    assert.equal(test.element('simulationActor').children.length, 0);
    assert.equal(test.simulation.report().verdict, 'unasserted');
    test.event('simulationStart'); assert.match(test.element('simulationStatus').textContent, /SIMULATION_/);
    assert.equal(await test.project.loadNamedExample('delivery_quest'), true);
    test.event('projectCompatibility'); assert.equal(test.project.simulationInputState().legacy, true);
    assert.equal(await test.simulation.load(), false);
    test.event('simulationExportReport'); assert.equal(JSON.parse(await test.downloads.at(-1).blob.text()).stale, true);
    await assert.rejects(settle(() => false), /independently asserted state/);
  });
});
