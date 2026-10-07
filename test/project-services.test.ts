import assert from 'node:assert/strict';
import { createServiceModule, bindServiceModule, diffServiceModules } from '../src/project/ServiceModule.js';
import type { ProjectModuleInstance } from '../src/project/ProjectTypes.js';
import { createNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';
import { publishServiceModuleRevision, migrateServiceModuleInstances } from '../src/project/ServiceRevision.js';

const parameter = (name: string) => ({ parameter: name });
const instance = (moduleRef: string, parameters: Record<string, any>, id = 'instance'): ProjectModuleInstance =>
  ({ id, name: 'Fixture instance', moduleRef, version: '1.0.0', npcRef: 'npc', namespaceRef: 'namespace', parameters });
function revisions() {
  const base = createServiceModule({ id: 'old', name: 'Recruitment', version: '1.0.0', service: 'recruitment', keyScope: 'none', bindings: {} });
  const revision = { ...base, id: 'new', version: '2.0.0' };
  const empty = createNpcProject('Revision refusal fixture', { engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'project');
  const source = { ...empty, semantics: { ...empty.semantics, namespaces: [{ id: 'namespace', projectId: 'fixture', moduleId: 'crew' }],
    npcs: [{ id: 'npc', name: 'Recruiter', dialogueRefs: [] }], modules: [base], moduleInstances: [instance('old', {})] } };
  const published = publishServiceModuleRevision(source, 'old', revision);
  const request = { fromModuleRef: 'old', toModuleRef: 'new', expectedDiff: published.diff,
    instances: [{ instanceRef: 'instance', expected: { npcRef: 'npc', namespaceRef: 'namespace', parameters: {} }, parameters: {} }] };
  return { source, published, request, base, revision };
}

describe('Versioned native-service binding contracts', () => {
  it('declares all five service families using the existing action registry', () => {
    const cases = [
      { service: 'recruitment', kind: 'hire', bindings: {}, parameters: {}, keyScope: 'none' },
      { service: 'merchant', kind: 'stock-purchase', bindings: { shopId: parameter('shop'), typeId: parameter('item'),
        count: 3, price: parameter('price'), cooldownId: '', cooldownMs: 0 }, parameters: { shop: 'fixture-shop', item: 1001, price: 50 }, keyScope: 'instance' },
      { service: 'toll', kind: 'paid-block-activation', bindings: { price: parameter('price'), x: 0, y: 1, z: 2, active: true }, parameters: { price: 50 }, keyScope: 'none' },
      { service: 'delivery', kind: 'campaign-transition', bindings: { questId: parameter('quest'), transitionId: parameter('transition') },
        parameters: { quest: 'fixture-quest', transition: 'fixture-deliver' }, keyScope: 'none' },
      { service: 'reward-claim', kind: 'campaign-transition', bindings: { questId: parameter('quest'), transitionId: parameter('transition') },
        parameters: { quest: 'fixture-quest', transition: 'fixture-complete' }, keyScope: 'none' },
    ] as const;
    for (const row of cases) {
      const module = createServiceModule({ id: 'module', name: 'Fixture module', version: '1.0.0', service: row.service,
        bindings: row.bindings, keyScope: row.keyScope });
      const bound = bindServiceModule(module, instance(module.id, row.parameters));
      assert.equal(bound.action.kind, row.kind); assert.equal(bound.namespaceRef, 'namespace');
      assert.equal(bound.npcRef, 'npc'); assert.equal(bound.operationIdentity, 'attachment-owned');
      assert.ok(bound.contract.results.length > 0);
    }
  });

  it('isolates instance keys injectively, retaining explicit namespace sharing and native cooldown semantics', () => {
    const definition = { id: 'module', name: 'Merchant', version: '1.0.0', service: 'merchant' as const,
      bindings: { shopId: parameter('shop'), typeId: 1001, count: 1, price: 50, cooldownId: parameter('cooldown'), cooldownMs: 1000 }, keyScope: 'instance' as const };
    const module = createServiceModule(definition);
    const first = bindServiceModule(module, instance('module', { shop: 'c', cooldown: 'cooldown' }, 'a:b'));
    const second = bindServiceModule(module, instance('module', { shop: 'b:c', cooldown: 'cooldown' }, 'a'));
    assert.ok(first.action.kind === 'stock-purchase'); assert.ok(second.action.kind === 'stock-purchase');
    assert.notEqual(first.action.shopId, second.action.shopId); assert.notEqual(first.action.cooldownId, second.action.cooldownId);
    const shared = createServiceModule({ ...definition, keyScope: 'namespace' });
    assert.equal((bindServiceModule(shared, instance('module', { shop: 'c', cooldown: 'cooldown' })).action as any).shopId, 'namespace:9:namespace:c');
    assert.equal((bindServiceModule(shared, instance('module', { shop: 'c', cooldown: 'cooldown' })).action as any).cooldownId, 'namespace:9:namespace:cooldown');
    const left = bindServiceModule(shared, { ...instance('module', { shop: 'c', cooldown: 'cooldown' }, 'left'), npcRef: 'left-npc' });
    const right = bindServiceModule(shared, { ...instance('module', { shop: 'c', cooldown: 'cooldown' }, 'right'), npcRef: 'right-npc' });
    const other = bindServiceModule(shared, { ...instance('module', { shop: 'c', cooldown: 'cooldown' }), namespaceRef: 'other' });
    assert.equal((left.action as any).shopId, (right.action as any).shopId);
    assert.notEqual((left.action as any).shopId, (other.action as any).shopId);
  });

  it('requires a semantic diff when a revision changes price, bindings or key-sharing behavior', () => {
    const original = createServiceModule({ id: 'old', name: 'Merchant', version: '1.0.0', service: 'merchant', keyScope: 'instance',
      bindings: { shopId: 'shop', typeId: 1001, count: 1, price: 50, cooldownId: '', cooldownMs: 0 } });
    const next = { ...original, id: 'next', version: '2.0.0', name: 'Renamed', definition: { ...original.definition,
      bindings: { ...(original.definition.bindings as any), price: 75 }, keyScope: 'namespace' } };
    const diff = diffServiceModules(original, next);
    assert.deepEqual(diff.changes.map(change => change.path), ['definition.bindings.price', 'definition.keyScope']);
    assert.equal(diff.changes[0].before, 50); assert.equal(diff.changes[0].after, 75);
    assert.deepEqual(diff.from, { moduleRef: 'old', version: '1.0.0' });
    assert.deepEqual(diff.to, { moduleRef: 'next', version: '2.0.0' });
    assert.deepEqual(diffServiceModules(original, { ...original, name: 'Display-only rename' }).changes, []);
  });

  it('publishes an append-only revision and migrates only explicitly selected, unchanged instances', () => {
    const first = createServiceModule({ id: 'old', name: 'Toll', version: '1.0.0', service: 'toll', keyScope: 'none',
      bindings: { price: parameter('price'), x: 0, y: 1, z: 2, active: true } });
    const empty = createNpcProject('Revision fixture', { engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'project');
    const project = { ...empty, semantics: { ...empty.semantics,
      namespaces: [{ id: 'namespace', projectId: 'fixture', moduleId: 'toll' }],
      npcs: [{ id: 'npc', name: 'First', dialogueRefs: ['dialogue'] }, { id: 'other-npc', name: 'Second', dialogueRefs: ['other-dialogue'] }],
      dialogues: ['dialogue', 'other-dialogue'].map((id, i) => ({ id, name: id, npcRef: i ? 'other-npc' : 'npc', namespaceRef: 'namespace', rootNodeRef: null, persistence: null })),
      modules: [first], moduleInstances: [instance('old', { price: 50 }), { ...instance('old', { price: 75 }, 'other-instance'), npcRef: 'other-npc' }] },
      presentation: { ...empty.presentation, workspaces: { dialogue: {}, 'other-dialogue': {} } } };
    const before = serializeNpcProject(project);
    const revision = { ...first, id: 'new', version: '2.0.0', definition: { ...first.definition,
      bindings: { ...(first.definition.bindings as any), price: parameter('newPrice') } } };
    const published = publishServiceModuleRevision(project, 'old', revision);
    assert.equal(serializeNpcProject(project), before);
    assert.deepEqual(published.project.semantics.modules, [first, revision]);
    assert.deepEqual(published.project.semantics.moduleInstances, project.semantics.moduleInstances);
    const request = { fromModuleRef: 'old', toModuleRef: 'new', expectedDiff: published.diff,
      instances: [{ instanceRef: 'instance', expected: { npcRef: 'npc', namespaceRef: 'namespace', parameters: { price: 50 } }, parameters: { newPrice: 90 } }] };
    const publishedBefore = serializeNpcProject(published.project), migrated = migrateServiceModuleInstances(published.project, request);
    assert.equal(serializeNpcProject(published.project), publishedBefore);
    assert.deepEqual(migrated.semantics.moduleInstances[1], project.semantics.moduleInstances[1]);
    assert.equal(migrated.semantics.moduleInstances[0].moduleRef, 'new');
    assert.equal(migrated.semantics.moduleInstances[0].version, '2.0.0');
    assert.equal(migrated.semantics.moduleInstances[0].npcRef, 'npc');
    assert.equal(migrated.semantics.moduleInstances[0].namespaceRef, 'namespace');
    assert.deepEqual(migrated.semantics.moduleInstances[0].parameters, { newPrice: 90 });
    assert.deepEqual(migrated.presentation.workspaces, { 'other-dialogue': {} });
    assert.throws(() => migrateServiceModuleInstances(migrated, request), { code: 'SERVICE_MIGRATION_INSTANCE_STALE' });
    assert.throws(() => migrateServiceModuleInstances(published.project, { ...request, instances: [structuredClone(request.instances[0]),
      { ...structuredClone(request.instances[0]), instanceRef: 'other-instance' }] }), { code: 'SERVICE_MIGRATION_INSTANCE_STALE' });
    assert.throws(() => migrateServiceModuleInstances(published.project, { ...request, expectedDiff: { ...request.expectedDiff, changes: [] } }), { code: 'SERVICE_MIGRATION_DIFF_STALE' });
    assert.throws(() => migrateServiceModuleInstances(published.project, { ...request, instances: [{ ...request.instances[0], parameters: { newPrice: -1 } }] }), { code: 'SERVICE_ACTION_INVALID' });
    assert.equal(serializeNpcProject(published.project), publishedBefore);
  });

  it('refuses untyped definitions, unsafe slots, incompatible alias types, stale pins and executable input values', () => {
    const spec = { id: 'module', name: 'Toll', version: '1.0.0', service: 'toll' as const, keyScope: 'none' as const,
      bindings: { price: parameter('price'), x: 0, y: 1, z: 2, active: true } };
    for (const malformed of [null, [], {}, { ...spec, extra: 1 }]) assert.throws(() => createServiceModule(malformed as any), { code: 'SERVICE_CREATION' });
    for (const change of [{ id: 'bad id' }, { name: 1 }, { name: 'a'.repeat(1025) }, { version: '1' }, { version: '01.0.0' }, { version: 1 }])
      assert.throws(() => createServiceModule({ ...spec, ...change } as any), { code: 'SERVICE_MODULE' });
    for (const change of [{ service: 'invented' }, { bindings: [] }, { service: 1 }])
      assert.throws(() => createServiceModule({ ...spec, ...change } as any), { code: 'SERVICE_DEFINITION' });
    assert.throws(() => createServiceModule({ ...spec, keyScope: 'instance' }), { code: 'SERVICE_KEY_SCOPE' });
    assert.throws(() => createServiceModule({ ...spec, service: 'merchant' }), { code: 'SERVICE_KEY_SCOPE' });
    for (const bindings of [{}, { ...spec.bindings, cost: 1 }]) assert.throws(() => createServiceModule({ ...spec, bindings }), { code: 'SERVICE_BINDINGS' });
    for (const binding of [{}, { parameter: 1 }, { parameter: 'bad name' }, { parameter: 'constructor' }, { parameter: 'prototype' },
      { parameter: 'price', extra: true }]) {
      assert.throws(() => createServiceModule({ ...spec, bindings: { ...spec.bindings, price: binding } }), { code: 'SERVICE_PARAMETER' });
    }
    for (const binding of [null, []]) assert.throws(() => createServiceModule({ ...spec, bindings: { ...spec.bindings, price: binding } }), { code: 'SERVICE_BINDING_LITERAL' });
    assert.throws(() => createServiceModule({ ...spec, bindings: { ...spec.bindings, x: parameter('price') } }), { code: 'SERVICE_PARAMETER_TYPE' });
    const module = createServiceModule(spec), bound = instance('module', { price: 50 });
    for (const malformed of [null, [], {}, { ...bound, extra: true }, { ...bound, id: 'bad id' }, { ...bound, name: 1 },
      { ...bound, name: 'a'.repeat(1025) }, { ...bound, npcRef: '' }, { ...bound, namespaceRef: null }, { ...bound, moduleRef: 'other' }, { ...bound, version: '2.0.0' }])
      assert.throws(() => bindServiceModule(module, malformed as any), { code: 'SERVICE_INSTANCE' });
    for (const parameters of [{}, [], { price: 1, extra: true }]) assert.throws(() => bindServiceModule(module, { ...bound, parameters } as any), { code: 'SERVICE_INPUTS' });
    for (const value of [null, {}, []]) assert.throws(() => bindServiceModule(module, { ...bound, parameters: { price: value } }), { code: 'SERVICE_INPUT_LITERAL' });
    for (const price of [-1, 1.5, '50', false]) assert.throws(() => bindServiceModule(module, { ...bound, parameters: { price } }), { code: 'SERVICE_ACTION_INVALID' });
    assert.throws(() => bindServiceModule(module, { ...bound, parameters: { price: () => 50 } } as any), { code: 'PROJECT_NOT_JSON' });
    assert.throws(() => diffServiceModules({ ...module, profile: 'unknown' }, module), { code: 'SERVICE_MODULE' });
    for (const definition of [{ ...module.definition, extra: true }, { ...module.definition, version: 2 }])
      assert.throws(() => diffServiceModules({ ...module, definition }, module), { code: 'SERVICE_DEFINITION' });
  });

  it('detaches bound contracts and normalizes aliases without changing the source definition or instance', () => {
    const spec = { id: 'module', name: 'Toll', version: '1.0.0', service: 'toll' as const, keyScope: 'none' as const,
      bindings: { price: parameter('price'), x: parameter('coordinate'), y: parameter('coordinate'), z: 2, active: parameter('enabled') } };
    const module = createServiceModule(spec), before = structuredClone(module);
    spec.bindings.price.parameter = 'changed';
    assert.deepEqual(module, before);
    const source = instance('module', { price: 0, coordinate: 0, enabled: false }), snapshot = structuredClone(source);
    const first = bindServiceModule(module, source);
    assert.deepEqual(first.action, { kind: 'paid-block-activation', price: 0, x: 0, y: 0, z: 2, active: false });
    (first.action as any).price = 999; (first.inputs as any).price = 'wrong'; (first.contract.results as any).pop();
    const second = bindServiceModule(module, source);
    assert.equal((second.action as any).price, 0); assert.notDeepEqual(second.contract.results, first.contract.results);
    assert.equal(second.inputs.coordinate, 'int32'); assert.equal(second.inputs.enabled, 'boolean');
    assert.deepEqual(module, before); assert.deepEqual(source, snapshot);
    const reordered = { ...module, definition: Object.fromEntries(Object.entries(module.definition).reverse()) };
    assert.deepEqual(diffServiceModules(module, reordered).changes, []);
    const literal = { ...module, definition: { ...module.definition, bindings: { ...(module.definition.bindings as any), price: 50 } } };
    assert.deepEqual(diffServiceModules(module, literal).changes[0], { path: 'definition.bindings.price', before: { parameter: 'price' }, after: 50 });
    const noInputs = createServiceModule({ id: 'merchant', name: 'Merchant', version: '1.0.0', service: 'merchant', keyScope: 'instance',
      bindings: { shopId: 'shop', typeId: 1001, count: 1, price: 0, cooldownId: '', cooldownMs: 0 } });
    const merchant = bindServiceModule(noInputs, instance('merchant', {}));
    assert.equal((merchant.action as any).cooldownId, '');
    assert.throws(() => bindServiceModule(noInputs, instance('merchant', {}, 'a'.repeat(129))), { code: 'SERVICE_INSTANCE' });
    const crew = createServiceModule({ id: 'module', name: 'Crew', version: '2.0.0', service: 'recruitment', keyScope: 'none', bindings: {} });
    const removed = diffServiceModules(module, crew).changes;
    assert.ok(removed.some(row => row.path === 'definition.bindings.x' && row.after === null));
    assert.ok(diffServiceModules(crew, module).changes.some(row => row.path === 'definition.bindings.x' && row.before === null));
  });

  it('refuses revisions without a new ID/increasing version and projects with invalid current references', () => {
    const { source, revision, base } = revisions(), before = serializeNpcProject(source);
    assert.throws(() => publishServiceModuleRevision(source, 'missing', revision), { code: 'SERVICE_MODULE_REFERENCE' });
    assert.throws(() => publishServiceModuleRevision(source, 'old', { ...revision, id: 'old' }), { code: 'SERVICE_REVISION_IDENTITY' });
    for (const version of ['1.0.0', '0.9.0']) assert.throws(() => publishServiceModuleRevision(source, 'old', { ...revision, version }), { code: 'SERVICE_REVISION_IDENTITY' });
    for (const version of ['1.0.1', '1.1.0']) assert.equal(publishServiceModuleRevision(source, 'old', { ...revision, version }).project.semantics.modules.length, 2);
    assert.throws(() => publishServiceModuleRevision(source, 'old', { ...revision, id: 'project' }), { code: 'SERVICE_PROJECT_INVALID' });
    assert.throws(() => publishServiceModuleRevision({ ...source, semantics: { ...source.semantics, moduleInstances: [{ ...instance('old', {}), version: '2.0.0' }] } },
      'old', revision), { code: 'SERVICE_PROJECT_INVALID' });
    assert.deepEqual(source.semantics.modules, [base]); assert.equal(serializeNpcProject(source), before);
  });

  it('fails closed on malformed, duplicate, stale, missing or already migrated instance selections', () => {
    const { published, request, source, base } = revisions(), before = serializeNpcProject(published.project);
    for (const candidate of [null, [], {}, { ...request, extra: true }, { ...request, instances: {} }, { ...request, instances: [] },
      { ...request, instances: [null] }, { ...request, instances: [{ instanceRef: 'instance', expected: {}, parameters: {} }] }]) {
      assert.throws(() => migrateServiceModuleInstances(published.project, candidate as any), { code: 'SERVICE_MIGRATION_REQUEST' });
    }
    assert.throws(() => migrateServiceModuleInstances(published.project, { ...request, fromModuleRef: 'missing' }), { code: 'SERVICE_MODULE_REFERENCE' });
    assert.throws(() => migrateServiceModuleInstances(published.project, { ...request, toModuleRef: 'old' }), { code: 'SERVICE_REVISION_IDENTITY' });
    assert.throws(() => migrateServiceModuleInstances(published.project, { ...request, fromModuleRef: 'new', toModuleRef: 'old' }), { code: 'SERVICE_REVISION_IDENTITY' });
    assert.throws(() => migrateServiceModuleInstances(published.project, { ...request, expectedDiff: null } as any), { code: 'SERVICE_MIGRATION_DIFF_STALE' });
    assert.throws(() => migrateServiceModuleInstances(published.project, { ...request, instances: [structuredClone(request.instances[0]), structuredClone(request.instances[0])] }), { code: 'SERVICE_MIGRATION_DUPLICATE' });
    assert.throws(() => migrateServiceModuleInstances(published.project, { ...request, instances: [{ ...request.instances[0], instanceRef: 'missing' }] }), { code: 'SERVICE_MIGRATION_INSTANCE_STALE' });
    assert.throws(() => migrateServiceModuleInstances(published.project, { ...request, instances: [{ ...request.instances[0], expected: {
      ...request.instances[0].expected, npcRef: 'other' } }] }), { code: 'SERVICE_MIGRATION_INSTANCE_STALE' });
    const already = { ...published.project, semantics: { ...published.project.semantics,
      moduleInstances: [{ ...instance('new', {}), version: '2.0.0' }] } };
    assert.throws(() => migrateServiceModuleInstances(already, request), { code: 'SERVICE_MIGRATION_INSTANCE_STALE' });
    const equalVersion = { ...source, semantics: { ...source.semantics, modules: [base, { ...structuredClone(base), id: 'new' }] } };
    assert.throws(() => migrateServiceModuleInstances(equalVersion, request), { code: 'SERVICE_REVISION_IDENTITY' });
    const changedDiff = { ...request.expectedDiff, changes: [{ path: 'invented', before: 0, after: null }] };
    assert.throws(() => migrateServiceModuleInstances(published.project, { ...request, expectedDiff: changedDiff }), { code: 'SERVICE_MIGRATION_DIFF_STALE' });
    const reorder = { ...request, expectedDiff: { changes: [], to: { version: '2.0.0', moduleRef: 'new' }, from: { version: '1.0.0', moduleRef: 'old' } } };
    assert.equal(migrateServiceModuleInstances(published.project, reorder).semantics.moduleInstances[0].version, '2.0.0');
    assert.equal(serializeNpcProject(published.project), before);
  });
});
