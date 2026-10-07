/** Independent service append/attachment contracts, including real inverse Blockly projection. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { appendProjectService, attachProjectService } from '../src/project/ServiceCreation.js';
import { appendProjectNpc } from '../src/project/ProjectCreation.js';
import { createNpcProject, serializeNpcProject, compileProjectDialogue, validateNpcProject, projectSemanticSnapshot } from '../src/project/NpcProject.js';
import { bindServiceModule, type ServiceKind } from '../src/project/ServiceModule.js';
import { compileProjectPackage } from '../src/project/ProjectPackage.js';
import { campaignProjectFixture } from './campaign-fixtures.js';
// @ts-expect-error Actual owned browser adapters are exercised below.
import { projectBlocklyProjection } from '../ui/src/projectProjection.js';
// @ts-expect-error Actual owned browser blocks are exercised below.
import { registerAllBlocks } from '../ui/src/blocks/index.js';
// @ts-expect-error Actual owned workspace inverse retains central references.
import { captureProjectWorkspace } from '../ui/src/projectWorkspace.js';
// @ts-expect-error Owned UI localization is checked without changing ambient storage.
import { t, setLocale } from '../ui/src/i18n.js';
registerAllBlocks(Blockly);
const allocate = (prefix = 'created') => { let next = 0; return () => prefix + '-' + ++next; };
function fixture(service: ServiceKind = 'recruitment', cooldown = false) {
  let project: any = campaignProjectFixture(), dialogueRef = 'dialogue-trader', ownerNodeRef = 'result-trader', namespaceRef = 'ns-trader';
  if (['recruitment', 'merchant', 'toll'].includes(service)) {
    const created = appendProjectNpc(createNpcProject('Service', project.semantics.targets, () => 'fresh-project'),
      { name: 'NPC', dialogueName: 'Service', text: 'Menu', scope: { projectId: 'services', moduleId: 'trader' } }, allocate('npc'));
    project = created.project; dialogueRef = created.dialogueId; namespaceRef = created.namespaceId;
    ownerNodeRef = project.semantics.dialogues[0].rootNodeRef;
  } else if (service === 'reward-claim') {
    dialogueRef = 'dialogue-commander'; namespaceRef = 'ns-commander'; ownerNodeRef = 'result-commander';
  }
  if (service === 'delivery' || service === 'reward-claim') {
    // Independent terminal outcomes are explicitly authored. Effectful shared
    // subgraphs have their separate read-only counter-test below.
    const root = project.semantics.nodes.find((row: any) => row.id === project.semantics.dialogues.find((row: any) => row.id === dialogueRef).rootNodeRef);
    project.semantics.nodes.push({ ...structuredClone(project.semantics.nodes.find((row: any) => row.id === ownerNodeRef)), id: 'independent-refusal' });
    root.reactions[1].nodeRef = 'independent-refusal';
  }
  const spec: any = { id: 'module', name: 'Service', version: '1.0.0', service, keyScope: service === 'merchant' ? 'instance' : 'none',
    bindings: service === 'recruitment' ? {} : service === 'merchant' ? { shopId: 'shop', typeId: 5, count: 1, price: { parameter: 'price' },
      cooldownId: cooldown ? 'wait' : '', cooldownMs: cooldown ? 1000 : 0 }
      : service === 'toll' ? { price: { parameter: 'price' }, x: 0, y: 1, z: 2, active: true }
      : { questId: 'delivery-quest', transitionId: service === 'delivery' ? 'handover' : 'claim-reward' } };
  project = appendProjectService(project, spec).project;
  const results = service === 'recruitment' ? { 0: 'Hired', '-2': 'Crew full', '-3': 'Faction mismatch' }
    : service === 'toll' ? { 0: 'Confirmed', 1: 'Already active', '-1': 'Refused', '-2': 'Insufficient credits', 2: 'Await confirmation' }
    : { 0: 'Committed', 1: 'Refused' };
  const options: any = { name: 'Attached', moduleRef: 'module', dialogueRef, ownerNodeRef, namespaceRef,
    parameters: service === 'merchant' || service === 'toll' ? { price: 25 } : {}, label: 'Use service', text: 'Service',
    results, confirmationLabel: service === 'toll' ? 'Continue' : '', enablePersistence: false };
  return { project, options, spec };
}

describe('Explicit service creation and exhaustive attachments', () => {
  it('publishes data only, refuses live/retired collisions and leaves all old pins and recovery data unchanged', () => {
    const { project, spec } = fixture(), before = serializeNpcProject(project);
    const next = appendProjectService(project, { ...spec, id: 'second' });
    assert.equal(next.moduleId, 'second'); assert.deepEqual(next.project.semantics.moduleInstances, []);
    assert.deepEqual(next.project.semantics.modules.slice(0, 1), project.semantics.modules);
    assert.deepEqual(next.project.presentation, project.presentation); assert.deepEqual(next.project.preservation, project.preservation);
    assert.equal(serializeNpcProject(project), before);
    for (const id of ['module', project.project.id, project.semantics.nodes[0].id])
      assert.throws(() => appendProjectService(project, { ...spec, id }), { code: 'PROJECT_CREATION_ID' });
    const retired = structuredClone(project); retired.preservation.originals = [{ id: 'original', kind: 'lua', source: '-- owned' }];
    retired.preservation.migrations = [{ version: 1, originalRef: 'original', adapter: 'owned', ids: { old: 'retired' } }];
    assert.throws(() => appendProjectService(retired, { ...spec, id: 'retired' }), { code: 'PROJECT_CREATION_ID' });
    const invalid = structuredClone(project); invalid.semantics.dialogues[0].npcRef = 'absent';
    assert.throws(() => appendProjectService(invalid, { ...spec, id: 'second' }), { code: 'SERVICE_PROJECT_INVALID' });
  });

  it('creates all five families with exact native routes, explicit persistence, locale, ownership and no source mutation', () => {
    for (const kind of ['recruitment', 'merchant', 'toll', 'delivery', 'reward-claim'] as const) {
      const { project, options } = fixture(kind, true), before = serializeNpcProject(project);
      project.presentation.workspaces = { [options.dialogueRef]: {}, unrelated: {} };
      // View keys must name admitted dialogues; use an existing other-NPC dialogue for campaigns.
      delete project.presentation.workspaces.unrelated;
      if (kind === 'delivery' || kind === 'reward-claim') project.presentation.workspaces['dialogue-recruiter'] = {};
      if (kind === 'merchant' || kind === 'toll') {
        assert.throws(() => attachProjectService(project, options, () => assert.fail('Consent precedes allocation')), { code: 'SERVICE_ATTACHMENT_PERSISTENCE_CONSENT' });
        options.enablePersistence = true;
      }
      const saved = serializeNpcProject(project), created = attachProjectService(project, options, allocate());
      assert.equal(serializeNpcProject(project), saved); assert.deepEqual(validateNpcProject(created.project), []);
      const instance = created.project.semantics.moduleInstances[0], node = created.project.semantics.nodes.find(row => row.id === created.nodeId)!;
      const contract = bindServiceModule(project.semantics.modules[0], instance).contract;
      assert.equal(instance.id, created.instanceId); assert.equal(instance.namespaceRef, options.namespaceRef);
      assert.deepEqual(node.entry, { serviceInstanceRef: created.instanceId });
      assert.deepEqual(node.reactions.map(row => row.code), contract.results);
      assert.equal(new Set(node.reactions.map(row => row.nodeRef)).size, contract.results.length);
      assert.equal(created.project.presentation.workspaces[options.dialogueRef], undefined);
      assert.deepEqual(created.project.preservation, project.preservation);
      assert.ok(compileProjectDialogue(created.project, options.dialogueRef).lua);
      const pack = compileProjectPackage(created.project, options.dialogueRef);
      assert.ok(pack.package); assert.equal(pack.package!.dependencies.modules[0].execution, 'native-action');
      if (kind === 'toll') {
        const pending = created.project.semantics.nodes.find(row => row.id === node.reactions.find(row => row.code === 2)!.nodeRef)!;
        assert.deepEqual(pending.entry, {}); assert.deepEqual(pending.reactions, []); assert.equal(pending.choiceRefs.length, 1);
        assert.equal(created.project.semantics.choices.find(row => row.id === pending.choiceRefs[0])!.nodeRef, node.id);
      }
      if (kind === 'merchant') assert.deepEqual(created.project.semantics.dialogues[0].persistence!.features, ['stock', 'stock-purchases', 'cooldowns']);
      assert.ok(before);
    }
    const { project, options } = fixture('recruitment'); project.semantics.dialogueLocale = 'fr';
    project.semantics.texts[0].values = { fr: 'Menu' };
    const next = attachProjectService(project, options, allocate());
    assert.deepEqual(next.project.semantics.texts.at(-1)!.values, { fr: 'Use service' });
    assert.equal(next.project.semantics.dialogues[0].persistence, null);
  });

  it('appends a second instance without shared stock keys or changing previous pins, inputs and choices', () => {
    const { project, options } = fixture('merchant'); options.enablePersistence = true;
    const first = attachProjectService(project, options, allocate('first'));
    options.enablePersistence = false; options.parameters.price = 30;
    const second = attachProjectService(first.project, options, allocate('second'));
    assert.deepEqual(second.project.semantics.moduleInstances[0], first.project.semantics.moduleInstances[0]);
    assert.equal(second.project.semantics.nodes[0].choiceRefs.length, 2);
    const actions: any[] = second.project.semantics.moduleInstances.map(row => bindServiceModule(second.project.semantics.modules[0], row).action);
    assert.notEqual(actions[0].shopId, actions[1].shopId); assert.equal(actions[0].price, 25); assert.equal(actions[1].price, 30);
    const namespace = fixture('merchant'); namespace.project.semantics.modules[0].definition.keyScope = 'namespace'; namespace.options.enablePersistence = true;
    const shared = attachProjectService(namespace.project, namespace.options, allocate());
    const instance = shared.project.semantics.moduleInstances[0];
    assert.equal((bindServiceModule(shared.project.semantics.modules[0], instance).action as any).shopId, 'namespace:' + instance.namespaceRef.length + ':' + instance.namespaceRef + ':shop');
  });

  it('refuses malformed/ambiguous attachment intent before allocation without guessing missing inputs or branches', () => {
    const { project, options } = fixture(), fail = () => assert.fail('No allocation before admission');
    const before = serializeNpcProject(project);
    for (const bad of [null, [], {}, { ...options, extra: true }, { ...options, name: 1 }, { ...options, name: 'a'.repeat(1025) },
      { ...options, label: 1 }, { ...options, text: null }, { ...options, confirmationLabel: 1 }, { ...options, enablePersistence: 'true' }])
      assert.throws(() => attachProjectService(project, bad as any, fail), { code: 'SERVICE_ATTACHMENT_OPTIONS' });
    for (const [field, value, code] of [['moduleRef', 'missing', 'SERVICE_MODULE_REFERENCE'], ['dialogueRef', 'missing', 'SERVICE_DIALOGUE_REFERENCE'],
      ['namespaceRef', 'missing', 'SERVICE_NAMESPACE'], ['ownerNodeRef', 'missing', 'SERVICE_ATTACHMENT_OWNER'],
      ['results', {}, 'SERVICE_ATTACHMENT_RESULTS'], ['results', { ...options.results, 99: 'extra' }, 'SERVICE_ATTACHMENT_RESULTS'],
      ['results', { ...options.results, 0: 1 }, 'SERVICE_ATTACHMENT_RESULTS'], ['confirmationLabel', 'Unexpected', 'SERVICE_ATTACHMENT_CONFIRMATION']])
      assert.throws(() => attachProjectService(project, { ...options, [field]: value }, fail), { code });
    for (const change of [{ enabled: false }, { entry: { action: { kind: 'hire' } } }, { entry: { menuKind: 'npc_confirm' } },
      { reactions: [{ code: 0, nodeRef: options.ownerNodeRef }] }]) {
      const altered = structuredClone(project); Object.assign(altered.semantics.nodes[0], change);
      assert.throws(() => attachProjectService(altered, options, fail), { code: 'SERVICE_ATTACHMENT_OWNER' });
    }
    const { project: campaign, options: delivery } = fixture('delivery');
    assert.throws(() => attachProjectService(campaign, { ...delivery, ownerNodeRef: 'result-recruiter' }, fail), { code: 'SERVICE_ATTACHMENT_OWNER' });
    const toll = fixture('toll');
    assert.throws(() => attachProjectService(toll.project, { ...toll.options, confirmationLabel: '' }, fail), { code: 'SERVICE_ATTACHMENT_CONFIRMATION' });
    const unscoped = structuredClone(project); unscoped.semantics.dialogues[0].namespaceRef = null;
    assert.throws(() => attachProjectService(unscoped, { ...options, namespaceRef: null }, fail), { code: 'SERVICE_NAMESPACE' });
    const opaque = structuredClone(project); const root = opaque.semantics.nodes[0]; root.kind = 'opaque'; root.textRef = null; root.opaqueRef = 'opaque';
    opaque.preservation.originals.push({ id: 'owned-original', kind: 'lua', source: '-- owned' });
    opaque.preservation.opaque.push({ id: 'opaque', originalRef: 'owned-original', code: 'owned-fixture', start: 0, end: 8, ownerRef: root.id });
    assert.throws(() => attachProjectService(opaque, options, fail), { code: 'SERVICE_ATTACHMENT_OWNER' });
    assert.equal(serializeNpcProject(project), before);
  });

  it('checks final real instance prefixes, native text limits and allocator isolation before returning any graph', () => {
    const { project, options } = fixture(); const before = serializeNpcProject(project);
    assert.throws(() => attachProjectService(project, options, () => 'module'), { code: 'PROJECT_CREATION_ID' });
    assert.throws(() => attachProjectService(project, { ...options, text: '{name}'.repeat(6) }, allocate()), { code: 'SERVICE_ATTACHMENT_INVALID' });
    const collision = structuredClone(project); collision.semantics.texts[0].key = 'created-4';
    assert.throws(() => attachProjectService(collision, options, allocate()), { code: 'SERVICE_ATTACHMENT_TEXT_KEY' });
    const merchant = fixture('merchant'); merchant.options.enablePersistence = true; merchant.spec.bindings.shopId = 'x'.repeat(240);
    merchant.project.semantics.modules[0].definition.bindings.shopId = merchant.spec.bindings.shopId;
    let index = 0;
    assert.throws(() => attachProjectService(merchant.project, merchant.options, () => ++index === 1 ? 'x'.repeat(128) : 'long-key-' + index), { code: 'SERVICE_ACTION_INVALID' });
    const ids = allocate();
    const next = attachProjectService(project, options, () => { project.project.name = 'Caller changed'; options.text = 'Caller changed'; return ids(); });
    assert.equal(next.project.project.name, 'Service');
    assert.equal(next.project.semantics.texts.find(row => row.id === next.project.semantics.nodes.find(row => row.id === next.nodeId)!.textRef)!.values.en, 'Service');
    assert.notEqual(serializeNpcProject(project), before);
  });

  it('round-trips every newly attached family through actual Blockly without flattening its reference or native outcomes', () => {
    Blockly.Events.disable();
    try {
      for (const kind of ['recruitment', 'merchant', 'toll', 'delivery', 'reward-claim'] as const) {
        const { project, options } = fixture(kind); options.enablePersistence = true;
        const created = attachProjectService(project, options, allocate()), before = serializeNpcProject(created.project);
        const projection = projectBlocklyProjection(Blockly, created.project, options.dialogueRef, allocate('view'));
        assert.equal(projection.editable, true, kind + ': ' + JSON.stringify(projection.diagnostics));
        const captured = captureProjectWorkspace(Blockly, JSON.stringify(projection.state), 'Service', created.project.semantics.targets, allocate('capture'), projection.project, options.dialogueRef);
        assert.deepEqual(captured.project.semantics.nodes.find((row: any) => row.id === created.nodeId).entry, { serviceInstanceRef: created.instanceId });
        assert.deepEqual(captured.project.semantics.moduleInstances, created.project.semantics.moduleInstances);
        assert.equal(serializeNpcProject(created.project), before);
      }
    } finally { Blockly.Events.enable(); }
  });

  it('retains pre-existing persistence features and menu presentation when attaching another service', () => {
    const merchant = fixture('merchant'); merchant.options.enablePersistence = true;
    merchant.project.semantics.dialogues[0].persistence = { profile: 'hsqldb-world/v1', tables: [{ name: 'custom', columns: 'VALUE INTEGER' }], features: ['stock'] };
    const first = attachProjectService(merchant.project, merchant.options, allocate());
    assert.deepEqual(first.project.semantics.dialogues[0].persistence, { profile: 'hsqldb-world/v1', tables: [{ name: 'custom', columns: 'VALUE INTEGER' }], features: ['stock', 'stock-purchases'] });
    const delivery = fixture('delivery');
    const a = attachProjectService(delivery.project, delivery.options, allocate('a'));
    const b = attachProjectService(a.project, delivery.options, allocate('b'));
    assert.equal(b.project.semantics.nodes.find(row => row.id === delivery.options.ownerNodeRef)!.choiceRefs.length, 2);
    assert.deepEqual(b.project.semantics.nodes.find(row => row.id === delivery.options.ownerNodeRef)!.entry, { menuKind: 'npc_say_menu' });
  });

  it('compares admitted storage declarations independently of order without masking feature/schema/scope changes or invalid data', () => {
    const source = fixture('merchant').project;
    source.semantics.dialogues[0].persistence = { profile: 'hsqldb-world/v1', features: ['stock', 'stock-purchases', 'paid-activation'],
      tables: [{ name: 'ztable', columns: 'VALUE INTEGER' }, { name: 'atable', columns: 'NAME VARCHAR(32)' }] };
    const before = serializeNpcProject(source), reversed = structuredClone(source);
    reversed.semantics.dialogues[0].persistence.features.reverse(); reversed.semantics.dialogues[0].persistence.tables.reverse();
    assert.equal(projectSemanticSnapshot(source), projectSemanticSnapshot(reversed)); assert.equal(serializeNpcProject(source), before);
    for (const change of [
      (p: any) => p.semantics.dialogues[0].persistence.features.pop(),
      (p: any) => p.semantics.dialogues[0].persistence.tables[0].columns = 'VALUE BIGINT',
      (p: any) => p.semantics.namespaces[0].moduleId = 'other',
    ]) { const altered = structuredClone(source); change(altered); assert.notEqual(projectSemanticSnapshot(source), projectSemanticSnapshot(altered)); }
    const future = structuredClone(source); future.semantics.dialogues[0].persistence.profile = 'unknown-profile';
    const reorderedFuture = structuredClone(future); reorderedFuture.semantics.dialogues[0].persistence.features.reverse();
    assert.notEqual(projectSemanticSnapshot(future), projectSemanticSnapshot(reorderedFuture));
    const invalid = structuredClone(source); invalid.semantics.dialogues[0].persistence.features.push('stock');
    const reorderedInvalid = structuredClone(invalid); reorderedInvalid.semantics.dialogues[0].persistence.features.reverse();
    assert.notEqual(projectSemanticSnapshot(invalid), projectSemanticSnapshot(reorderedInvalid));
    const missingNamespace = structuredClone(source); missingNamespace.semantics.dialogues[0].namespaceRef = null;
    const reorderedMissing = structuredClone(missingNamespace); reorderedMissing.semantics.dialogues[0].persistence.tables.reverse();
    assert.notEqual(projectSemanticSnapshot(missingNamespace), projectSemanticSnapshot(reorderedMissing));
  });

  it('retains effectful shared-result graphs read-only without merging attachments or losing business authority', () => {
    const source = fixture('delivery');
    source.project.semantics.nodes.find((row: any) => row.id === 'root-trader').reactions[1].nodeRef = 'result-trader';
    source.project.semantics.nodes = source.project.semantics.nodes.filter((row: any) => row.id !== 'independent-refusal');
    const created = attachProjectService(source.project, source.options, allocate()), before = serializeNpcProject(created.project);
    const projection = projectBlocklyProjection(Blockly, created.project, source.options.dialogueRef, allocate('view'));
    assert.equal(projection.editable, false); assert.equal(projection.diagnostics[0].code, 'PROJECT_PROJECTION_SEMANTIC_MISMATCH');
    assert.equal(serializeNpcProject(projection.project), before);
    assert.ok(compileProjectDialogue(projection.project, source.options.dialogueRef).lua, 'Business compiler still preserves the shared native target');
    assert.deepEqual(projection.project.semantics.nodes.find((row: any) => row.id === created.nodeId).entry, { serviceInstanceRef: created.instanceId });
  });

  it('translates the new paid result socket in every interface locale, leaving the native integer literal unchanged', () => {
    const check = (nested: boolean) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), values = new Map();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => values.get(key), setItem: (key: string, value: string) => values.set(key, value) } });
    try {
      for (const [locale, expected] of [['fr', 'Retour 1 (facultatif) →'], ['de', 'Rückgabe 1 (optional) →'], ['es', 'Resultado 1 (opcional) →'],
        ['ru', 'Результат 1 (необязательно) →'], ['ja', '結果1（任意）→']]) { setLocale(locale); assert.equal(t('Return 1 (optional) →'), expected); }
      if (nested) check(false);
    } finally { if (original) Object.defineProperty(globalThis, 'localStorage', original); else Reflect.deleteProperty(globalThis, 'localStorage'); }
    }; check(true);
  });
});
