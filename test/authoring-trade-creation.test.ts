import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Blockly from 'blockly';
import { JSDOM } from 'jsdom';
import { IDBFactory } from 'fake-indexeddb';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { createProjectUI } from '../ui/src/projectUi.js';
import { createAuthoringUI } from '../ui/src/authoringUi.js';
import { createProjectCreationUI } from '../ui/src/authoringCreation.js';
import { editTradeCreationDraft, finishTradeCreation, tradeCreationDraft, renderTradeCreation } from '../ui/src/authoringTradeCreation.js';
import { tradeEnglish, tradeTranslations } from '../ui/src/authoringTradeMessages.js';
import { createNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';
import { appendProjectNpc } from '../src/project/ProjectCreation.js';
import { appendProjectService } from '../src/project/ServiceCreation.js';
import { describeProjectTradeOffer } from '../src/project/TradeOffer.js';

registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
const allocate = (prefix: string) => { let i = 0; return () => prefix + '-' + ++i; };
function fixture() {
  let project = createNpcProject('Trade controls', { engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'ui-trade');
  project = appendProjectNpc(project, { name: 'Trader', dialogueName: 'Shop', text: 'Shop', scope: { projectId: 'ui_trade', moduleId: 'shop' } }, allocate('npc')).project;
  project = appendProjectNpc(project, { name: 'Other', dialogueName: 'Other', text: 'Other', scope: { projectId: 'ui_trade', moduleId: 'other' } }, allocate('other')).project;
  project = appendProjectService(project, { id: 'merchant', name: 'Merchant', version: '1.0.0', service: 'merchant', keyScope: 'namespace',
    bindings: { shopId: 'ore', typeId: 5, count: 1, price: { parameter: 'price' }, cooldownId: '', cooldownMs: 0 } }).project;
  project = appendProjectService(project, { id: 'crew', name: 'Crew', version: '1.0.0', service: 'recruitment', keyScope: 'none', bindings: {} }).project;
  return project;
}
const values = { name: 'Ore offer', moduleRef: 'merchant', dialogueRef: 'npc-2', ownerNodeRef: 'npc-4', namespaceRef: 'npc-3', parameters: '{"price":25}',
  label: 'Buy', text: 'Purchase', enablePersistence: 'true', successText: 'Confirmed or recorded', purchaseRefusalText: 'Refused',
  condition: '{"kind":"credits","operator":">=","amount":25}', conditionText: 'Condition refused', stockMode: 'initialize-if-missing', stockCount: '1', refusalLabel: '', refusalNodeRef: '' };
function filled(project: any, changes = {}) {
  for (const [key, value] of Object.entries({ ...values, ...changes })) project = editTradeCreationDraft(project, key, value);
  return project;
}
async function settle(condition: () => boolean) {
  for (let i = 0; i < 100; i++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 5)); }
  assert.fail('Trade UI did not reach asserted state');
}
describe('Recoverable structured-trade creation', () => {
  it('keeps incomplete input inert, admits only closed string metadata and consumes its own form only', () => {
    const project = fixture(), before = serializeNpcProject(project), base = tradeCreationDraft(project);
    assert.equal(base.fields.stockMode, 'existing'); assert.equal(base.fields.condition, 'null');
    for (const value of [null, [], {}, { ...base, version: 2 }, { ...base, extra: true }, { ...base, fields: {} }, { ...base, fields: { ...base.fields, parameters: null } }]) {
      const next: any = structuredClone(project); next.presentation.navigation.tradeCreation = value;
      assert.throws(() => tradeCreationDraft(next), /AUTHORING_TRADE_CREATION_DRAFT/);
    }
    assert.throws(() => editTradeCreationDraft(project, 'unknown', ''), /AUTHORING_TRADE_CREATION_FIELD/);
    assert.throws(() => editTradeCreationDraft(project, 'name', 1), /AUTHORING_TRADE_CREATION_FIELD/);
    for (const changed of [{ parameters: '{partial' }, { condition: '{partial' }]) assert.throws(() => finishTradeCreation(filled(project, changed), allocate('bad')), SyntaxError);
    for (const stockMode of ['', 'reset']) assert.throws(() => finishTradeCreation(filled(project, { stockMode }), allocate('bad')), /AUTHORING_TRADE_CREATION_STOCK/);
    for (const stockCount of ['', '-1', '1.5', '01', '1e2']) assert.throws(() => finishTradeCreation(filled(project, { stockCount }), allocate('bad')), /AUTHORING_TRADE_CREATION_STOCK/);
    assert.throws(() => finishTradeCreation(filled(project, { enablePersistence: '' }), allocate('bad')), /AUTHORING_TRADE_CREATION_CONSENT/);
    assert.throws(() => finishTradeCreation(filled(project, { refusalLabel: 'Missing target' }), allocate('bad')), /AUTHORING_TRADE_CREATION_REFUSAL/);
    const next = filled(project); next.presentation.navigation.creation = { owned: 'unrelated inert metadata' };
    const created = finishTradeCreation(next, allocate('business'));
    assert.equal(tradeCreationDraft(created.project).fields.moduleRef, '');
    assert.deepEqual(created.project.presentation.navigation.creation, next.presentation.navigation.creation);
    const noInit = finishTradeCreation(filled(project, { stockMode: 'existing', condition: 'null', refusalNodeRef: 'npc-4', refusalLabel: 'Return' }), allocate('existing'));
    assert.equal(noInit.stockNodeId, null); assert.equal(noInit.conditionNodeId, null);
    assert.equal(serializeNpcProject(project), before);
    for (const [locale, dictionary] of Object.entries(tradeTranslations)) {
      assert.deepEqual(Object.keys(dictionary).sort(), Object.keys(tradeEnglish).sort(), locale);
      for (const value of Object.values(dictionary)) assert.equal(typeof value, 'string');
    }
  });

  const windows: JSDOM[] = [], workspaces: Blockly.Workspace[] = [];
  beforeEach(() => Blockly.Events.disable());
  const projectInterfaces = [];
  afterEach(async () => {
    await Promise.all(projectInterfaces.splice(0).map(ui => ui.dispose())); workspaces.splice(0).forEach(workspace => workspace.dispose()); windows.splice(0).forEach(dom => dom.window.close()); Blockly.Events.enable(); });
  function setup() {
    const dom = new JSDOM(shell, { url: 'https://trade.test/' }); windows.push(dom);
    const browser = dom.window, document = browser.document;
    Object.defineProperty(browser, 'indexedDB', { value: new IDBFactory() }); Object.defineProperty(browser, 'Blob', { value: Blob });
    browser.HTMLAnchorElement.prototype.click = () => {}; browser.URL.createObjectURL = () => 'blob:trade'; browser.URL.revokeObjectURL = () => {}; browser.confirm = () => true;
    const workspace = new Blockly.Workspace(); workspaces.push(workspace); let authoring;
    const ui = createProjectUI({ Blockly, workspace, browser, regenerate: () => {}, onView: () => authoring.refresh() });
    projectInterfaces.push(ui);
    authoring = createAuthoringUI({ Blockly, workspace, projectUI: ui, document });
    const input = (key: string) => document.querySelector('[data-trade-field="' + key + '"]') as HTMLInputElement;
    const change = (key: string, value: string) => { const control = input(key); control.focus(); control.value = value;
      control.dispatchEvent(new browser.Event(control.tagName === 'SELECT' ? 'change' : 'input')); return control; };
    const fill = (changes = {}) => { for (const [key, value] of Object.entries({ ...values, ...changes })) change(key, value); };
    const load = async (source = fixture()) => {
      const raw = serializeNpcProject(source);
      await ui.onFileLoad({ target: { value: '', files: [{ name: 'trade.json', size: raw.length, arrayBuffer: async () => new TextEncoder().encode(raw) }] } });
      document.getElementById('pendingDialogue').value = 'npc-2'; document.getElementById('pendingOpen').click();
      await settle(() => ui.controller.dialogueId() === 'npc-2' && !ui.hasUnsavedWork());
    };
    return { ui, authoring, document, browser, workspace, input, change, fill, load };
  }
  it('creates the whole offer from real controls with complete preview, central references and undo/redo', async () => {
    const test = setup(); await test.load();
    assert.doesNotMatch(test.input('moduleRef').textContent!, /Crew/); assert.equal(test.document.querySelector('[data-trade-preview]').textContent, '');
    test.fill(); const preview = JSON.parse(test.document.querySelector('[data-trade-preview]').textContent!);
    assert.deepEqual(preview.playerPays, { credits: 25 }); assert.equal(preview.stockPreparation.count, 1);
    assert.deepEqual(preview.condition, { kind: 'credits', operator: '>=', amount: 25 }); assert.equal(preview.refusal.conditionText, 'Condition refused');
    assert.equal(preview.purchaseResults['1'], 'Refused'); assert.equal(preview.interpretation, 'planned-offer-not-receipt');
    test.document.querySelector('[data-trade-submit]').click();
    await settle(() => test.ui.controller.project().semantics.moduleInstances.length === 1 && !test.ui.hasUnsavedWork());
    const instance = test.ui.controller.project().semantics.moduleInstances[0];
    const stock = test.ui.controller.project().semantics.nodes.find(row => row.entry.serviceStockInstanceRef === instance.id);
    assert.ok(stock); assert.equal(test.workspace.getBlocksByType('npc_stock_init', false).length, 1); assert.ok(test.ui.controller.compile().lua);
    await test.authoring.selectEntity(stock.id); assert.ok(test.document.querySelector('[data-service-apply-inputs]'));
    assert.ok(test.document.getElementById('authoringReferences').textContent.includes(instance.id));
    assert.equal(describeProjectTradeOffer(test.ui.controller.project(), instance.id).playerPays.credits, 25);
    test.document.getElementById('projectUndo').click(); await settle(() => test.ui.controller.project().semantics.moduleInstances.length === 0);
    test.document.getElementById('projectRedo').click(); await settle(() => test.ui.controller.project().semantics.moduleInstances.length === 1);
    assert.deepEqual(test.ui.controller.project().semantics.nodes.find(row => row.id === stock.id).entry, stock.entry);
    assert.equal(await test.ui.selectDialogue('other-2'), true); assert.equal(await test.ui.selectDialogue('npc-2'), true);
    assert.equal(test.ui.controller.project().semantics.moduleInstances.length, 1);
  });

  it('retains malformed input, unresolved references and stale forms without overwriting newer work', async () => {
    const test = setup(); await test.load(); test.fill(); test.change('parameters', '{unfinished');
    assert.match(test.document.querySelector('[data-trade-preview]').textContent!, /JSON/);
    const old = test.input('parameters'); test.document.querySelector('[data-trade-submit]').click();
    await settle(() => test.document.getElementById('authoringStatus').textContent.includes('JSON'));
    assert.equal(test.ui.controller.project().semantics.moduleInstances.length, 0); assert.equal(tradeCreationDraft(test.ui.businessDraft().project).fields.parameters, '{unfinished');
    assert.equal(await test.ui.selectDialogue('other-2'), true); old.dispatchEvent(new test.browser.Event('input'));
    await settle(() => test.document.getElementById('authoringStatus').textContent.includes('AUTHORING_STALE_BUSINESS_DRAFT'));
    let draft = test.ui.businessDraft(); test.ui.stageBusinessEdit(editTradeCreationDraft(draft.project, 'moduleRef', 'missing'), draft.stamp);
    test.document.activeElement.blur(); test.authoring.refresh();
    assert.match(test.input('moduleRef').textContent!, /Unresolved/);
    draft = test.ui.businessDraft(); draft.project.presentation.navigation.tradeCreation = { version: 2 };
    test.ui.stageBusinessEdit(draft.project, draft.stamp); assert.match(test.document.getElementById('authoringCreation').textContent, /AUTHORING_TRADE_CREATION_DRAFT/);
  });

  it('shows partial preview states and preserves exact form plus created candidate when Apply declines or throws', async () => {
    for (const throwApply of [false, true]) {
      const test = setup(); await test.load(); const errors: Error[] = [];
      const refused = { ...test.ui, applyBusinessDraft: async () => { if (throwApply) throw new Error('Host refusal'); return false; } };
      const creation = createProjectCreationUI({ projectUI: refused, document: test.document, report: error => errors.push(error) }); creation.refresh();
      test.change('moduleRef', 'merchant'); assert.match(test.document.querySelector('[data-trade-preview]').textContent!, /JSON/);
      test.change('parameters', '{"price":25}'); assert.equal(test.document.querySelector('[data-trade-preview]').textContent, '');
      test.fill(); test.document.querySelector('[data-trade-submit]').click();
      await settle(() => tradeCreationDraft(test.ui.businessDraft().project).fields.moduleRef === 'merchant' && test.ui.businessDraft().project.semantics.moduleInstances.length === 1);
      assert.equal(test.ui.controller.project().semantics.moduleInstances.length, 0);
      assert.deepEqual(tradeCreationDraft(test.ui.businessDraft().project).fields, values);
      assert.equal(errors.length, throwApply ? 1 : 0); test.document.activeElement.blur(); creation.refresh();
      assert.equal(test.input('parameters').value, '{"price":25}');
      assert.equal(await test.ui.applyBusinessDraft(test.ui.businessDraft().stamp), true);
    }
    const document = windows[0].window.document;
    assert.throws(() => renderTradeCreation({ document, container: document.createElement('div'), current: () => ({ project: { presentation: { navigation: { tradeCreation: null } } } }) }), /AUTHORING_TRADE_CREATION_DRAFT/);
  });

  it('never restores old form text over a newer draft while Apply is pending', async () => {
    const test = setup(); await test.load(); let release: (value: boolean) => void; const errors: Error[] = [];
    const refused = { ...test.ui, applyBusinessDraft: () => new Promise<boolean>(resolve => { release = resolve; }) };
    const creation = createProjectCreationUI({ projectUI: refused, document: test.document, report: error => errors.push(error) }); creation.refresh(); test.fill();
    test.document.querySelector('[data-trade-submit]').click(); await settle(() => typeof release === 'function');
    const draft = test.ui.businessDraft(); test.ui.stageBusinessEdit(editTradeCreationDraft(draft.project, 'name', 'Newer draft'), draft.stamp);
    release!(false); await settle(() => errors.length === 1); assert.match(errors[0].message, /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.equal(tradeCreationDraft(test.ui.businessDraft().project).fields.name, 'Newer draft');
  });

  it('checks the submitted stamp even when the host retains the same mounted form', async () => {
    const test = setup(), container = test.document.createElement('section'); test.document.body.append(container);
    let current = { project: filled(fixture()), stamp: 'initial' }, release: (value: boolean) => void;
    const errors: Error[] = [];
    renderTradeCreation({ projectUI: { applyBusinessDraft: () => new Promise<boolean>(resolve => { release = resolve; }) }, document: test.document, container,
      current: () => current, stage: project => { current = { project, stamp: 'submitted' }; }, mounted: () => {}, refresh: assert.fail, report: error => errors.push(error) });
    container.querySelector('[data-trade-submit]').click(); await settle(() => typeof release === 'function');
    current = { project: editTradeCreationDraft(current.project, 'name', 'External newer draft'), stamp: 'newer' };
    release!(false); await settle(() => errors.length === 1); assert.match(errors[0].message, /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.equal(tradeCreationDraft(current.project).fields.name, 'External newer draft');
  });

  it('avoids a real preview-only identity and updates only same-dialogue refusal choices without losing unresolved drafts', async () => {
    const test = setup(); let sequence = 0;
    const initial = finishTradeCreation(filled(fixture(), { parameters: '{"price":99}' }), () => ++sequence === 1 ? 'preview-only' : 'collision-' + sequence).project;
    await test.load(initial); test.fill();
    let preview = JSON.parse(test.document.querySelector('[data-trade-preview]').textContent!);
    assert.equal(preview.playerPays.credits, 25); assert.equal(preview.instanceId, 'preview-only-1');
    assert.ok(test.input('refusalNodeRef').textContent.includes('npc-4')); assert.ok(!test.input('refusalNodeRef').textContent.includes('other-4'));
    test.change('refusalNodeRef', 'npc-4'); test.change('dialogueRef', 'other-2');
    assert.ok(test.input('refusalNodeRef').textContent.includes('other-4')); assert.match(test.input('refusalNodeRef').textContent!, /Unresolved/);
    assert.equal(test.input('refusalNodeRef').value, 'npc-4'); assert.equal(tradeCreationDraft(test.ui.businessDraft().project).fields.refusalNodeRef, 'npc-4');
    test.change('dialogueRef', 'npc-2'); preview = JSON.parse(test.document.querySelector('[data-trade-preview]').textContent!);
    assert.equal(preview.playerPays.credits, 25);
  });
});
