import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { createNpcProject, compileProjectDialogue, projectDialogueIR, resolveProjectDialogueEntry, serializeNpcProject, validateNpcProject } from '../src/project/NpcProject.js';
import { appendProjectNpc } from '../src/project/ProjectCreation.js';
import { appendProjectService } from '../src/project/ServiceCreation.js';
import { createServiceModule } from '../src/project/ServiceModule.js';
import { attachProjectTradeOffer, describeProjectTradeOffer } from '../src/project/TradeOffer.js';
import { resolveProjectServiceEntry } from '../src/project/ServiceProject.js';
import { projectServiceDraftEntry } from '../src/project/ServiceDrafts.js';
import { publishServiceModuleRevision, migrateServiceModuleInstances } from '../src/project/ServiceRevision.js';
import { projectBlocklyProjection } from '../ui/src/projectProjection.js';
import { captureProjectWorkspace } from '../ui/src/projectWorkspace.js';
import { compileProjectPackage } from '../src/project/ProjectPackage.js';
import { simulationFixture } from './simulation-fixtures.js';
import { DialogueSimulator } from '../src/simulation/DialogueSimulator.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { loadWorkspaceSilently } from '../ui/src/workspaceImport.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { dialogueFromVisualAuthoring } from '../src/core/DialogueAuthoringContext.js';

const allocator = (prefix = 'trade') => { let i = 0; return () => prefix + '-' + ++i; };
registerAllBlocks(Blockly);
function fixture() {
  const project = createNpcProject('Trade', { engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'project');
  const npc = appendProjectNpc(project, { name: 'Merchant', dialogueName: 'Shop', text: 'Welcome', scope: { projectId: 'trade_test', moduleId: 'shop' } }, allocator('npc'));
  const module = { id: 'merchant', name: 'Ore', version: '1.0.0', service: 'merchant' as const, keyScope: 'instance' as const,
    bindings: { shopId: { parameter: 'shop' }, typeId: { parameter: 'item' }, count: 1, price: { parameter: 'price' }, cooldownId: 'wait', cooldownMs: 1000 } };
  const source = appendProjectService(npc.project, module).project;
  const options: any = { service: { name: 'Ore offer', moduleRef: module.id, dialogueRef: npc.dialogueId, ownerNodeRef: npc.project.semantics.dialogues[0].rootNodeRef,
    namespaceRef: npc.namespaceId, parameters: { shop: 'ore', item: 5, price: 25 }, label: 'Buy ore', text: 'Purchase', results: { 0: 'Confirmed', 1: 'Purchase refused' }, confirmationLabel: '', enablePersistence: true },
    condition: { kind: 'credits', operator: '>=', amount: 25 }, stock: { mode: 'initialize-if-missing', count: 1 },
    refusal: { conditionText: 'Condition refused', choice: null } };
  return { project: source, module, options };
}
function nativeEntry(project: any, nodeId: string) { return resolveProjectServiceEntry(project, project.semantics.nodes.find(row => row.id === nodeId)); }
describe('Structured trade attachment and current-binding stock', () => {
  it('retains derived stock references when a parent choice is disabled and reactivates only current pin terms', () => {
    const { project, options } = fixture(), created = attachProjectTradeOffer(project, options, allocator());
    const allocate = allocator('stock-draft'), view = projectBlocklyProjection(Blockly, created.project, options.service.dialogueRef, allocate);
    assert.equal(view.editable, true, JSON.stringify(view.diagnostics));
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(view.state, workspace);
      const choice = workspace.getBlockById(view.project.presentation.bindings[created.choiceId])!;
      choice.setEnabled(false);
      const dormant = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Trade',
        project.semantics.targets, allocate, view.project, options.service.dialogueRef).project;
      for (const id of [created.stockNodeId, created.nodeId]) {
        const draft = dormant.semantics.drafts.find((row: any) => row.id === id);
        assert.deepEqual(projectServiceDraftEntry(draft), created.project.semantics.nodes.find(row => row.id === id)!.entry);
        assert.equal(draft.definition.inheritedDisabled, true);
      }
      assert.ok(compileProjectDialogue(dormant, options.service.dialogueRef).lua);
      delete dormant.presentation.workspaces[options.service.dialogueRef];
      const reopened = projectBlocklyProjection(Blockly, dormant, options.service.dialogueRef, allocate);
      assert.equal(reopened.editable, true, JSON.stringify(reopened.diagnostics));
      Blockly.serialization.workspaces.load(reopened.state, workspace);
      const edit = structuredClone(reopened.project); edit.semantics.moduleInstances[0].parameters.price = 50;
      workspace.getBlockById(choice.id)!.setEnabled(true);
      const old = JSON.stringify(Blockly.serialization.workspaces.save(workspace)), before = serializeNpcProject(edit);
      assert.throws(() => captureProjectWorkspace(Blockly, old, 'Trade', project.semantics.targets, allocate, edit,
        options.service.dialogueRef), { code: 'SERVICE_AUTHORING_OVERRIDE' });
      assert.equal(serializeNpcProject(edit), before);
      workspace.getBlockById(reopened.project.presentation.bindings[created.nodeId])!.setFieldValue(50, 'PRICE');
      const active = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Trade',
        project.semantics.targets, allocate, edit, options.service.dialogueRef).project;
      assert.deepEqual(active.semantics.nodes.find((row: any) => row.id === created.stockNodeId).entry,
        { serviceStockInstanceRef: created.instanceId, stockCount: 1 });
      assert.equal((nativeEntry(active, created.nodeId).action as any).price, 50);
      assert.ok(compileProjectDialogue(active, options.service.dialogueRef).lua);
      const invalid = structuredClone(dormant);
      invalid.semantics.drafts.find((row: any) => row.id === created.stockNodeId)!.definition.serviceReference.entry.stockCount = -1;
      assert.ok(validateNpcProject(invalid).some(row => row.code === 'SERVICE_STOCK_INVALID'));
    } finally { workspace.dispose(); }
  });
  it('composes exact condition / initializer / purchase routes and descriptions without writing or resetting world state', () => {
    const { project, options } = fixture(), before = serializeNpcProject(project), created = attachProjectTradeOffer(project, options, allocator());
    assert.equal(serializeNpcProject(project), before); assert.deepEqual(validateNpcProject(created.project), []);
    const choice = created.project.semantics.choices.find(row => row.id === created.choiceId)!;
    assert.equal(choice.nodeRef, created.conditionNodeId);
    const nodes = created.project.semantics.nodes;
    assert.deepEqual(nodes.find(row => row.id === created.conditionNodeId)!.reactions.map(row => row.code), [0, -1]);
    assert.equal(nodes.find(row => row.id === created.conditionNodeId)!.reactions[0].nodeRef, created.stockNodeId);
    assert.deepEqual(nodes.find(row => row.id === created.stockNodeId)!.entry, { serviceStockInstanceRef: created.instanceId, stockCount: 1 });
    assert.equal(nodes.find(row => row.id === created.stockNodeId)!.reactions[0].nodeRef, created.nodeId);
    assert.deepEqual(nodes.find(row => row.id === created.nodeId)!.reactions.map(row => row.code), [0, 1]);
    const action: any = nativeEntry(created.project, created.nodeId).action, stock: any = nativeEntry(created.project, created.stockNodeId!).action;
    assert.deepEqual(stock, { kind: 'stock-initialize', shopId: action.shopId, typeId: action.typeId, count: 1 });
    assert.deepEqual(created.offer.playerPays, { credits: 25 }); assert.deepEqual(created.offer.playerReceives, { typeId: 5, count: 1 });
    assert.equal(created.offer.interpretation, 'planned-offer-not-receipt'); assert.equal(created.offer.conditionAtomicWithPurchase, false);
    assert.equal(created.offer.automaticRetry, false); assert.equal(created.offer.cooldown.milliseconds, 1000);
    const compiled = compileProjectDialogue(created.project, options.service.dialogueRef); assert.ok(compiled.lua);
    assert.ok(compiled.lua!.includes('_stockInit')); assert.ok(compiled.lua!.includes('_stockPurchase'));
    assert.ok(compileProjectPackage(created.project, options.service.dialogueRef).package);
  });

  it('allows existing stock, no condition and explicit same-dialogue refusal choices without automatic retries', () => {
    const { project, options } = fixture(); options.condition = null; options.stock = { mode: 'existing' };
    options.refusal.choice = { label: 'Return to menu', nodeRef: options.service.ownerNodeRef };
    const created = attachProjectTradeOffer(project, options, allocator());
    assert.equal(created.stockNodeId, null); assert.equal(created.conditionNodeId, null); assert.equal(created.entryNodeId, created.nodeId);
    const refusal = created.project.semantics.nodes.find(row => row.id === created.project.semantics.nodes.find(row => row.id === created.nodeId)!.reactions[1].nodeRef)!;
    assert.deepEqual(refusal.entry, { menuKind: 'npc_say_menu' }); assert.equal(refusal.choiceRefs.length, 1);
    assert.equal(created.project.semantics.choices.find(row => row.id === refusal.choiceRefs[0])!.nodeRef, options.service.ownerNodeRef);
    options.condition = { kind: 'constant', value: false }; options.stock = { mode: 'initialize-if-missing', count: 0 };
    const full = attachProjectTradeOffer(project, options, allocator('full'));
    for (const id of [full.conditionNodeId, full.nodeId]) {
      const node = full.project.semantics.nodes.find(row => row.id === id)!;
      const leaf = full.project.semantics.nodes.find(row => row.id === node.reactions[1].nodeRef)!;
      assert.equal(leaf.choiceRefs.length, 1); assert.deepEqual(leaf.entry, { menuKind: 'npc_say_menu' });
    }
  });

  it('derives stock keys after parameter edits and explicit repins instead of retaining stale copied actions', () => {
    const { project, options, module } = fixture(), created = attachProjectTradeOffer(project, options, allocator());
    const edit: any = structuredClone(created.project); edit.semantics.moduleInstances[0].parameters = { price: 35, shop: 'new', item: 6 };
    assert.equal((nativeEntry(edit, created.stockNodeId!).action as any).typeId, 6);
    assert.match((nativeEntry(edit, created.stockNodeId!).action as any).shopId, /:new$/);
    assert.equal(describeProjectTradeOffer(edit, created.instanceId).playerPays.credits, 35);
    const published = publishServiceModuleRevision(created.project, 'merchant', createServiceModule({ ...module, id: 'merchant-v2', version: '2.0.0', bindings: { ...module.bindings, count: 2 } }));
    const instance = created.project.semantics.moduleInstances[0];
    const migrated = migrateServiceModuleInstances(published.project, { fromModuleRef: 'merchant', toModuleRef: 'merchant-v2', expectedDiff: published.diff,
      instances: [{ instanceRef: created.instanceId, expected: { npcRef: instance.npcRef, namespaceRef: instance.namespaceRef, parameters: instance.parameters }, parameters: { shop: 'repinned', item: 7, price: 50 } }] });
    const stock: any = nativeEntry(migrated, created.stockNodeId!).action;
    assert.equal(stock.typeId, 7); assert.match(stock.shopId, /:repinned$/); assert.equal(stock.count, 1);
    assert.deepEqual(describeProjectTradeOffer(migrated, created.instanceId).playerReceives, { typeId: 7, count: 2 });
    assert.ok(compileProjectDialogue(migrated, options.service.dialogueRef).lua);
  });

  it('retains both service references through genuine Blockly projection/capture and rejects edited initializer actions', () => {
    Blockly.Events.disable();
    try {
      const { project, options } = fixture(), created = attachProjectTradeOffer(project, options, allocator());
      const parsed = parseLuaToBlocklyState(compileProjectDialogue(created.project, options.service.dialogueRef).lua!);
      const workspace = new Blockly.Workspace();
      try {
        loadWorkspaceSilently(Blockly, parsed, workspace);
        const visual = compileWorkspace(workspace, 'Shop', { project: created.project, dialogueId: options.service.dialogueRef });
        const adapted = dialogueFromVisualAuthoring(visual.state, 'Shop', { projectId: 'trade_test', moduleId: 'shop' });
        assert.ok(adapted.ir, JSON.stringify(adapted.diagnostics));
      } finally { workspace.dispose(); }
      const projection = projectBlocklyProjection(Blockly, created.project, options.service.dialogueRef, allocator('view'));
      assert.equal(projection.editable, true, JSON.stringify(projection.diagnostics));
      const captured = captureProjectWorkspace(Blockly, JSON.stringify(projection.state), 'Trade', project.semantics.targets, allocator('capture'), projection.project, options.service.dialogueRef);
      for (const nodeId of [created.nodeId, created.stockNodeId]) assert.deepEqual(captured.project.semantics.nodes.find(row => row.id === nodeId)!.entry, created.project.semantics.nodes.find(row => row.id === nodeId)!.entry);
      const changed = structuredClone(projection.state);
      const visit = (row: any) => { if (!row || typeof row !== 'object') return; if (row.type === 'npc_stock_init') row.fields.QTY = 99; Object.values(row).forEach(visit); };
      visit(changed);
      assert.throws(() => captureProjectWorkspace(Blockly, JSON.stringify(changed), 'Trade', project.semantics.targets, allocator('changed'), projection.project, options.service.dialogueRef), /SERVICE_AUTHORING_OVERRIDE/);
    } finally { Blockly.Events.enable(); }
  });

  it('admits full typed project conditions, their storage consent and same-owner reference lowering', () => {
    const { project, options } = fixture(); options.condition = { kind: 'persistent', read: { kind: 'flag', flagName: 'permission' }, operator: '==', value: true };
    options.service.enablePersistence = false;
    assert.throws(() => attachProjectTradeOffer(project, options, () => assert.fail('Before allocator')), { code: 'SERVICE_ATTACHMENT_PERSISTENCE_CONSENT' });
    options.service.enablePersistence = true;
    const next = attachProjectTradeOffer(project, options, allocator());
    assert.ok(next.project.semantics.dialogues[0].persistence!.features.includes('memory'));
    const stored: any = structuredClone(project); stored.semantics.dialogues[0].persistence = { profile: 'hsqldb-world/v1', tables: [{ name: 'OWNED', columns: 'VALUE INTEGER' }], features: ['stock'] };
    const extra = attachProjectTradeOffer(stored, options, allocator('extra'));
    assert.deepEqual(extra.project.semantics.dialogues[0].persistence!.tables, stored.semantics.dialogues[0].persistence.tables);
    stored.semantics.dialogues[0].persistence.features.push('memory');
    assert.ok(attachProjectTradeOffer(stored, options, allocator('present')).conditionNodeId);
    const foreign = appendProjectNpc(project, { name: 'Foreign', dialogueName: 'Foreign', text: 'Foreign-only text', scope: { projectId: 'trade_test', moduleId: 'foreign' } }, allocator('foreign'));
    const untouched = structuredClone(foreign.project.semantics.dialogues.find(row => row.id === foreign.dialogueId));
    const scoped = attachProjectTradeOffer(foreign.project, options, allocator('scoped'));
    assert.deepEqual(scoped.project.semantics.dialogues.find(row => row.id === foreign.dialogueId), untouched);
    assert.ok(scoped.project.semantics.dialogues[0].persistence!.features.includes('memory'));
    assert.equal(scoped.offer.declaredNpcGraph.texts.some(row => row.values.en === 'Foreign-only text'), false);
    const variable: any = structuredClone(project); variable.semantics.variables.push({ id: 'threshold', name: 'Threshold', symbol: 'threshold', scope: 'module', dialogueRef: options.service.dialogueRef, initialValue: 20 });
    options.condition = { kind: 'credits', operator: '>=', amount: { kind: 'variable', scope: 'module', variableRef: 'threshold' } };
    assert.ok(attachProjectTradeOffer(variable, options, allocator()).conditionNodeId);
    assert.deepEqual(resolveProjectDialogueEntry(variable, options.service.dialogueRef, { condition: options.condition }), { condition: { kind: 'credits', operator: '>=', amount: { kind: 'variable', scope: 'module', name: 'threshold' } } });
    assert.throws(() => resolveProjectDialogueEntry(variable, 'missing', {}), { code: 'PROJECT_DIALOGUE_NOT_FOUND' });
  });

  it('refuses malformed, ambiguous and foreign intent before allocation, retaining the source and supplied drafts', () => {
    const { project, options } = fixture(), before = serializeNpcProject(project), refuse = () => assert.fail('No allocation');
    for (const value of [null, [], {}, { ...options, extra: true }, { ...options, refusal: {} }, { ...options, refusal: { ...options.refusal, conditionText: 1 } },
      { ...options, refusal: { ...options.refusal, choice: {} } }, { ...options, refusal: { ...options.refusal, choice: { label: 1, nodeRef: 'root' } } },
      { ...options, condition: [] }, { ...options, condition: false }, { ...options, stock: null }, { ...options, stock: {} }, { ...options, stock: { mode: 'existing', count: 5 } },
      { ...options, stock: { mode: 'initialize-if-missing', count: '5' } }, { ...options, stock: { mode: 'initialize-if-missing', count: 1.5 } },
      { ...options, stock: { mode: 'initialize-if-missing', count: -1 } }, { ...options, stock: { mode: 'initialize-if-missing', count: 2147483648 } }])
      assert.throws(() => attachProjectTradeOffer(project, value as any, refuse), { code: 'TRADE_ATTACHMENT_OPTIONS' });
    assert.throws(() => attachProjectTradeOffer(project, { ...options, service: null }, refuse), { code: 'SERVICE_ATTACHMENT_OPTIONS' });
    assert.throws(() => attachProjectTradeOffer(project, { ...options, service: { ...options.service, moduleRef: 'missing' } }, refuse), { code: 'SERVICE_MODULE_REFERENCE' });
    const crew = appendProjectService(project, { id: 'crew', name: 'Crew', version: '1.0.0', service: 'recruitment', bindings: {}, keyScope: 'none' }).project;
    assert.throws(() => attachProjectTradeOffer(crew, { ...options, service: { ...options.service, moduleRef: 'crew' } }, refuse), { code: 'TRADE_MERCHANT_REQUIRED' });
    assert.throws(() => attachProjectTradeOffer(project, { ...options, condition: { kind: 'guessed' } }, refuse), { code: 'TRADE_CONDITION_INVALID' });
    assert.throws(() => attachProjectTradeOffer(project, { ...options, condition: { kind: 'credits', operator: '>=', amount: { kind: 'variable', scope: 'module', variableRef: 'unknown' } } }, refuse), { code: 'PROJECT_INVALID_REFERENCE' });
    for (const target of ['absent', 1, null]) assert.throws(() => attachProjectTradeOffer(project, { ...options, refusal: { conditionText: 'No', choice: { label: 'Back', nodeRef: target } } }, refuse), { code: 'TRADE_REFUSAL_TARGET' });
    const disabled: any = structuredClone(project); disabled.semantics.nodes[0].enabled = false;
    assert.throws(() => attachProjectTradeOffer(disabled, { ...options, refusal: { conditionText: 'No', choice: { label: 'Back', nodeRef: options.service.ownerNodeRef } } }, refuse), { code: 'TRADE_REFUSAL_TARGET' });
    const second = appendProjectNpc(project, { name: 'Other', dialogueName: 'Other', text: 'Other', scope: { projectId: 'trade_test', moduleId: 'other' } }, allocator('other'));
    assert.throws(() => attachProjectTradeOffer(second.project, { ...options, refusal: { conditionText: 'No', choice: { label: 'Back', nodeRef: second.project.semantics.nodes.at(-1)!.id } } }, refuse), { code: 'TRADE_REFUSAL_TARGET' });
    const bad: any = structuredClone(project); bad.semantics.dialogues[0].npcRef = 'missing';
    assert.throws(() => attachProjectTradeOffer(bad, options, refuse), { code: 'SERVICE_PROJECT_INVALID' });
    assert.equal(serializeNpcProject(project), before);
  });

  it('keeps source/options detached from allocator side effects and rejects text key/compiled graph corruption', () => {
    const { project, options } = fixture(), allocate = allocator();
    const result = attachProjectTradeOffer(project, options, () => { project.project.name = 'Caller change'; options.stock.count = 0; options.refusal.conditionText = 'Caller change'; return allocate(); });
    assert.equal(result.project.project.name, 'Trade'); assert.equal((nativeEntry(result.project, result.stockNodeId!).action as any).count, 1);
    const { project: initial, options: invalid } = fixture(); invalid.refusal.conditionText = '{name}'.repeat(6);
    assert.throws(() => attachProjectTradeOffer(initial, invalid, allocator()), { code: 'TRADE_ATTACHMENT_INVALID' });
    const collided: any = structuredClone(initial); collided.semantics.texts[0].key = 'trade-13';
    assert.throws(() => attachProjectTradeOffer(collided, fixture().options, allocator()), { code: 'SERVICE_ATTACHMENT_TEXT_KEY' });
  });

  it('rejects wrong-family stock references, altered stock declarations and missing descriptive owners', () => {
    const { project, options } = fixture(), created = attachProjectTradeOffer(project, options, allocator());
    assert.throws(() => describeProjectTradeOffer(project, 'missing'), { code: 'SERVICE_REFERENCE' });
    const missing: any = structuredClone(created.project); missing.semantics.modules = [];
    assert.throws(() => describeProjectTradeOffer(missing, created.instanceId), { code: 'SERVICE_MODULE_REFERENCE' });
    const namespace: any = structuredClone(created.project); namespace.semantics.namespaces = [];
    assert.throws(() => describeProjectTradeOffer(namespace, created.instanceId), { code: 'SERVICE_NAMESPACE' });
    const crew: any = structuredClone(created.project); crew.semantics.modules[0] = createServiceModule({ id: 'merchant', name: 'Crew', version: '1.0.0', service: 'recruitment', bindings: {}, keyScope: 'none' }); crew.semantics.moduleInstances[0].parameters = {};
    assert.throws(() => describeProjectTradeOffer(crew, created.instanceId), { code: 'TRADE_MERCHANT_REQUIRED' });
    assert.throws(() => nativeEntry(crew, created.stockNodeId!), { code: 'SERVICE_STOCK_MERCHANT_REQUIRED' });
    const node: any = created.project.semantics.nodes.find(row => row.id === created.stockNodeId)!;
    for (const entry of [{ serviceStockInstanceRef: created.instanceId }, { serviceStockInstanceRef: created.instanceId, stockCount: 1, action: {} },
      { serviceStockInstanceRef: created.instanceId, stockCount: 1, serviceInstanceRef: created.instanceId }])
      assert.throws(() => resolveProjectServiceEntry(created.project, { ...node, entry }), { code: 'SERVICE_ENTRY_OVERRIDE' });
    for (const count of [null, false, -1, 1.5, '1', {}]) assert.throws(() => resolveProjectServiceEntry(created.project, { ...node, entry: { serviceStockInstanceRef: created.instanceId, stockCount: count } }), { code: 'SERVICE_STOCK_INVALID' });
    assert.throws(() => resolveProjectServiceEntry(created.project, { ...node, entry: { serviceStockInstanceRef: 'missing', stockCount: 1 } }), { code: 'SERVICE_REFERENCE', property: 'entry.serviceStockInstanceRef' });
    assert.ok(created.offer.declaredNpcGraph.nodes.some(row => Object.hasOwn(row.entry, 'condition')));
    assert.ok(created.offer.declaredNpcGraph.nodes.some(row => (row.entry.action as any)?.kind === 'stock-initialize'));
    assert.ok(created.offer.declaredNpcGraph.texts.some(row => row.values.en === 'Condition refused'));
    assert.equal(created.offer.declaredNpcGraph.interpretation, 'declared-npc-dialogues-not-offer-exclusive');
  });

  it('executes two players on the last unit, never resets zero stock, preserves committed replay and checks new-conversation cooldown', () => {
    const { project, options } = fixture(), created = attachProjectTradeOffer(project, options, allocator()), scenario: any = simulationFixture();
    const dialogue = options.service.dialogueRef, ir = projectDialogueIR(created.project, dialogue).ir!;
    const simulator = new DialogueSimulator({ [dialogue]: ir }, { ...scenario, dialogueRef: dialogue });
    const run = (actor: string, invocation: string) => {
      simulator.execute({ kind: 'enter', actor, dialogueRef: dialogue, invocationId: invocation }); simulator.play(actor);
      simulator.execute({ kind: 'choose', actor, index: 0 }); simulator.play(actor);
      return simulator.inspect().trace.findLast(row => row.actor === actor && row.kind === 'action')!.result.code;
    };
    assert.equal(run('alice', 'first'), 0); assert.equal(run('bob', 'last-unit'), 1);
    assert.equal(simulator.inspect().ports.players[0].credits, 75); assert.equal(simulator.inspect().ports.players[0].inventory['5'], 1);
    assert.equal(simulator.inspect().ports.players[1].credits, 100); assert.equal(simulator.inspect().ports.players[1].inventory['5'], undefined);
    simulator.execute({ kind: 'replay', actor: 'alice', nodeId: created.nodeId }); simulator.play('alice');
    assert.equal(simulator.inspect().ports.players[0].credits, 75); assert.equal(simulator.inspect().ports.players[0].inventory['5'], 1);
    assert.equal(run('alice', 'cooldown'), 1); simulator.execute({ kind: 'advance', milliseconds: 1000 });
    assert.equal(run('alice', 'empty'), 1); assert.equal(simulator.inspect().ports.players[0].inventory['5'], 1);
    const zero = simulator.inspect().ports.persistent.find(row => row.address.key === JSON.stringify(['stock', created.offer.stock.shopId, 5]))!;
    assert.equal(zero.value, 0); assert.equal(zero.address.owner.scope, 'world');
  });

  it('halts on condition/storage faults and retains the post-delivery reconciliation barrier with no refund or automatic continuation', () => {
    const { project, options } = fixture(), created = attachProjectTradeOffer(project, options, allocator()), dialogue = options.service.dialogueRef;
    for (const port of ['credits', 'persistence', 'notification'] as const) {
      const scenario = simulationFixture(), simulator = new DialogueSimulator({ [dialogue]: projectDialogueIR(created.project, dialogue).ir! }, { ...scenario, dialogueRef: dialogue });
      simulator.execute({ kind: 'enter', actor: 'alice', dialogueRef: dialogue, invocationId: 'fault' }); simulator.play('alice');
      simulator.execute({ kind: 'choose', actor: 'alice', index: 0 }); simulator.execute({ kind: 'inject', actor: 'alice', port, mode: 'unavailable', enabled: true }); simulator.play('alice');
      assert.equal(simulator.inspect().conversations.alice.status, 'error');
      assert.equal(simulator.inspect().ports.players[0].credits, 100);
      assert.equal(simulator.inspect().ports.players[0].inventory['5'], port === 'notification' ? 1 : undefined);
      if (port === 'notification') {
        simulator.execute({ kind: 'inject', actor: 'alice', port, mode: 'unavailable', enabled: false });
        simulator.execute({ kind: 'replay', actor: 'alice', nodeId: created.nodeId });
        assert.equal(simulator.inspect().conversations.alice.status, 'error');
        assert.equal((simulator.inspect().trace.at(-1)!.result as any).code, 'SIMULATION_RECONCILIATION_REQUIRED');
        assert.equal(simulator.inspect().ports.players[0].inventory['5'], 1); assert.equal(simulator.inspect().ports.players[0].credits, 100);
        simulator.execute({ kind: 'enter', actor: 'alice', dialogueRef: dialogue, invocationId: 'fresh-after-ambiguous' }); simulator.play('alice');
        simulator.execute({ kind: 'choose', actor: 'alice', index: 0 }); simulator.play('alice');
        assert.equal(simulator.inspect().conversations.alice.status, 'error');
        assert.equal((simulator.inspect().trace.at(-1)!.result as any).code, 'SIMULATION_PLAYER_BUSY');
        assert.equal(simulator.inspect().ports.players[0].inventory['5'], 1); assert.equal(simulator.inspect().ports.players[0].credits, 100);
      }
    }
  });

  it('takes condition-false route without preparing stock or claiming any economic intent', () => {
    const { project, options } = fixture(); options.condition = { kind: 'constant', value: false };
    const created = attachProjectTradeOffer(project, options, allocator()), dialogue = options.service.dialogueRef, scenario = simulationFixture();
    const simulator = new DialogueSimulator({ [dialogue]: projectDialogueIR(created.project, dialogue).ir! }, { ...scenario, dialogueRef: dialogue });
    simulator.execute({ kind: 'enter', actor: 'alice', dialogueRef: dialogue, invocationId: 'denied' }); simulator.play('alice');
    simulator.execute({ kind: 'choose', actor: 'alice', index: 0 }); simulator.play('alice');
    assert.equal(simulator.inspect().trace.findLast(row => row.kind === 'condition')!.result.code, -1);
    assert.equal(simulator.inspect().trace.filter(row => row.kind === 'action').length, 0); assert.deepEqual(simulator.inspect().ports.persistent, []);
    assert.equal(simulator.inspect().conversations.alice.status, 'ended'); assert.equal(simulator.inspect().ports.players[0].credits, 100);
    assert.deepEqual(simulator.inspect().ports.players[0].inventory, {});
  });
});
