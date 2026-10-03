import assert from 'node:assert/strict';
import { assertProjectJson, projectSchema, projectShapeDiagnostics, PROJECT_LIMITS, ProjectError } from '../src/project/ProjectSchema.js';
import type { ProjectJson } from '../src/project/ProjectTypes.js';

const base = () => ({ format: 'npc-project', schemaVersion: 1, project: { id: 'p', name: 'Project' },
  semantics: { targets: { engine: 'test', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 0 },
    dialogueLocale: 'en', namespaces: [], npcs: [], dialogues: [], nodes: [], choices: [], quests: [], variables: [],
    texts: [], modules: [], moduleInstances: [], catalogs: [], scenarios: [], resources: [], drafts: [] },
  preservation: { originals: [], opaque: [], migrations: [] },
  presentation: { version: 1, workspaces: {}, bindings: {}, layout: {}, navigation: {} } });
const node = () => ({ id: 'n', dialogueRef: 'd', enabled: true, kind: 'text', textRef: null,
  duration: 0, choiceRefs: [], reactions: [{ code: -1, nodeRef: 'n' }], entry: {}, opaqueRef: null });
const variable = (initialValue: ProjectJson) => ({ id: 'v', name: 'Variable', dialogueRef: 'd', symbol: 'v', scope: 'module', initialValue });
const quest = (legacyStep: ProjectJson) => ({ id: 'q', name: 'Quest', profile: 'test', namespaceRef: null,
  storageKey: 'q', stages: [{ id: 's', name: 'Stage', legacyStep }], stageRefs: [], definition: {} });

describe('Project JSON boundary and public structural schema', () => {
  it('accepts JSON values and rejects unsafe values without executing accessors', () => {
    for (const value of [null, true, false, '', 0, -2.5, [], {}, Object.create(null), { a: [1, 'text', false, null] }])
      assert.doesNotThrow(() => assertProjectJson(value));
    for (const value of [undefined, NaN, Infinity, -Infinity, 1n, Symbol('x'), () => 1, new Date(), /x/])
      assert.throws(() => assertProjectJson(value), { code: 'PROJECT_NOT_JSON' });
    let calls = 0;
    const accessor = Object.defineProperty({}, 'secret', { enumerable: true, get() { calls++; return 1; } });
    // Invoke once ourselves to prove the sentinel is live; validation must not invoke it.
    assert.equal(Reflect.get(accessor, 'secret'), 1);
    assert.throws(() => assertProjectJson(accessor), { code: 'PROJECT_UNSAFE_PROPERTY', property: 'secret' });
    assert.equal(calls, 1);
    assert.throws(() => assertProjectJson(Object.defineProperty({}, 'hidden', { value: 1 })), { code: 'PROJECT_UNSAFE_PROPERTY' });
    for (const key of ['__proto__', 'constructor', 'prototype'])
      assert.throws(() => assertProjectJson(JSON.parse(`{"${key}":1}`)), { code: 'PROJECT_UNSAFE_PROPERTY', property: key });
    assert.throws(() => assertProjectJson(Object.assign([], { custom: 1 })), { code: 'PROJECT_NOT_JSON', property: 'custom' });
    assert.throws(() => assertProjectJson(new Array(2)), { code: 'PROJECT_SPARSE_ARRAY' });
    assert.throws(() => assertProjectJson({ [Symbol('hidden')]: 1 }), { code: 'PROJECT_NOT_JSON' });
    const shared = {}, cycle: Record<string, unknown> = {}; cycle.self = cycle;
    for (const value of [cycle, [shared, shared]]) assert.throws(() => assertProjectJson(value), { code: 'PROJECT_REPEATED_OBJECT' });
    const plain = new ProjectError('CODE'), located = new ProjectError('CODE', 'project.id');
    assert.equal(plain.message, 'CODE'); assert.equal(plain.property, '');
    assert.equal(located.message, 'CODE: project.id');
  });

  it('enforces actual object, depth and UTF-8 byte budgets at their boundaries', function () {
    this.timeout(20000);
    let deep: unknown = {};
    for (let depth = 0; depth < PROJECT_LIMITS.depth; depth++) deep = { child: deep };
    assert.doesNotThrow(() => assertProjectJson(deep));
    assert.throws(() => assertProjectJson({ child: deep }), { code: 'PROJECT_STRUCTURE_LIMIT' });
    const many = Array.from({ length: PROJECT_LIMITS.objects - 1 }, () => ({}));
    assert.doesNotThrow(() => assertProjectJson(many));
    many.push({});
    assert.throws(() => assertProjectJson(many), { code: 'PROJECT_STRUCTURE_LIMIT' });
    const exact = 'é'.repeat((PROJECT_LIMITS.bytes - 2) / 2);
    assert.doesNotThrow(() => assertProjectJson(exact));
    assert.throws(() => assertProjectJson(exact + 'a'), { code: 'PROJECT_BYTE_LIMIT' });
  });

  it('publishes standard JSON Schema types and closed objects without internal pseudo-types', () => {
    const schema = projectSchema() as any;
    assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
    assert.equal(schema.$id, 'urn:starmade-npccreator:project:v1');
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(schema.required, ['format', 'schemaVersion', 'project', 'semantics', 'preservation', 'presentation']);
    const semantics = schema.properties.semantics.properties;
    assert.deepEqual(semantics.dialogues.items.properties.namespaceRef.type, ['string', 'null']);
    assert.equal(semantics.dialogues.items.properties.namespaceRef.pattern, '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$');
    assert.deepEqual(semantics.dialogues.items.properties.persistence.type, ['object', 'null']);
    assert.deepEqual(semantics.quests.items.properties.stages.items.properties.legacyStep.type, ['integer', 'null']);
    assert.deepEqual(semantics.variables.items.properties.initialValue.type, ['string', 'number', 'boolean', 'null']);
    assert.equal(semantics.nodes.maxItems, PROJECT_LIMITS.entities);
    assert.equal(semantics.texts.items.properties.values.additionalProperties.type, 'string');
    assert.equal(semantics.targets.properties.provider.const, 'hsqldb-world/v1');
    assert.doesNotMatch(JSON.stringify(schema), /nullable-id|nullable-object|nullable-integer|"scalar"/);
    assertProjectJson(schema);
    assert.deepEqual(projectSchema(), schema);
  });

  it('isolates public description mutations from both later descriptions and executable validation', () => {
    const before = projectSchema(), publicSchema = projectSchema() as any;
    const required = projectShapeDiagnostics({}); assert.equal(required.length, 6);
    publicSchema.required.splice(0);
    publicSchema.properties.semantics.required.splice(0);
    publicSchema.properties.semantics.properties.nodes.items.properties.kind.enum.push('invented');
    publicSchema.properties.project.properties.name.maxLength = 100000;
    assert.deepEqual(projectSchema(), before); assert.deepEqual(projectShapeDiagnostics({}), required);
    const invalid: any = base(); invalid.semantics.nodes = [{ ...node(), kind: 'invented' }];
    assert.ok(projectShapeDiagnostics(invalid).some(issue => issue.code === 'PROJECT_ENUM' && issue.property === 'semantics.nodes.0.kind'));
    assert.doesNotThrow(() => assertProjectJson('é', 4));
    assert.throws(() => assertProjectJson('éa', 4), { code: 'PROJECT_BYTE_LIMIT' });
  });

  it('accepts nullable fields, scalar values and arbitrary declared JSON objects', () => {
    assert.deepEqual(projectShapeDiagnostics(base()), []);
    for (const initialValue of [null, true, 2.5, 'text']) {
      const value: any = base();
      value.semantics.variables = [variable(initialValue)];
      value.semantics.nodes = [node()];
      value.semantics.quests = [quest(null), quest(0)];
      value.semantics.dialogues = [{ id: 'd', name: 'D', npcRef: 'npc', namespaceRef: 'ns', rootNodeRef: 'n', persistence: { arbitrary: [1] } },
        { id: 'e', name: 'E', npcRef: 'npc', namespaceRef: null, rootNodeRef: null, persistence: null }];
      value.presentation.layout = { arbitrary: { value: true } };
      value.presentation.bindings = { block: 'node' };
      value.preservation.migrations = [{ version: 1, originalRef: 'original', adapter: 'test', ids: { old: 'new' } }];
      assert.deepEqual(projectShapeDiagnostics(value), []);
    }
  });

  it('reports exact structural diagnostic codes and paths for malformed fields', () => {
    const check = (value: ProjectJson, code: string, property: string) => {
      assert.ok(projectShapeDiagnostics(value).some(d => d.code === code && d.property === property
        && d.severity === 'error' && d.entityId === null), `${code}: ${property}`);
    };
    for (const value of [null, false, 'wrong', []]) check(value, 'PROJECT_OBJECT', '');
    check({}, 'PROJECT_REQUIRED', '.format');
    check({ ...base(), extra: 1 }, 'PROJECT_UNKNOWN_PROPERTY', 'extra');
    check({ ...base(), format: 'wrong' }, 'PROJECT_CONSTANT', 'format');
    check({ ...base(), project: { id: 'p', name: 'P', extra: 1 } }, 'PROJECT_UNKNOWN_PROPERTY', 'project.extra');
    check({ ...base(), project: { id: 'p' } }, 'PROJECT_REQUIRED', 'project.name');
    for (const [field, invalid, code] of [
      ['nodes', {}, 'PROJECT_ARRAY'], ['nodes', Array(PROJECT_LIMITS.entities + 1).fill(null), 'PROJECT_COLLECTION_LIMIT'],
      ['dialogueLocale', '', 'PROJECT_STRING_CONSTRAINT'], ['dialogueLocale', 'x'.repeat(65), 'PROJECT_STRING_CONSTRAINT'],
      ['dialogueLocale', 1, 'PROJECT_STRING'],
    ] as const) check({ ...base(), semantics: { ...base().semantics, [field]: invalid } }, code, `semantics.${field}`);
    for (const [field, invalid, code] of [
      ['kind', 'unknown', 'PROJECT_ENUM'], ['enabled', 1, 'PROJECT_TYPE'],
      ['duration', -1, 'PROJECT_INTEGER'], ['duration', 0.5, 'PROJECT_INTEGER'],
      ['textRef', 2, 'PROJECT_STRING'], ['textRef', 'bad id', 'PROJECT_STRING_CONSTRAINT'],
      ['entry', [], 'PROJECT_OBJECT'],
    ] as const) check({ ...base(), semantics: { ...base().semantics, nodes: [{ ...node(), [field]: invalid }] } }, code, `semantics.nodes.0.${field}`);
    for (const id of ['', 'bad id']) check({ ...base(), project: { id, name: 'P' } }, 'PROJECT_STRING_CONSTRAINT', 'project.id');
    check({ ...base(), project: { id: 'p', name: 'x'.repeat(1025) } }, 'PROJECT_STRING_CONSTRAINT', 'project.name');
    check({ ...base(), semantics: { ...base().semantics, variables: [variable({})] } }, 'PROJECT_SCALAR', 'semantics.variables.0.initialValue');
    check({ ...base(), semantics: { ...base().semantics, quests: [quest(-1)] } }, 'PROJECT_INTEGER', 'semantics.quests.0.stages.0.legacyStep');
  });
});
