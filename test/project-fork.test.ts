import assert from 'node:assert/strict';
import { forkNpcProject, type ProjectForkOptions } from '../src/project/ProjectFork.js';
import { projectFromDialogue, serializeNpcProject, compileProjectDialogue, createNpcProject } from '../src/project/NpcProject.js';
import { projectFromOpaqueSource } from '../src/project/ProjectLuaImport.js';

const targets = { engine: '0.304.7', lua: '5.2' as const, runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1' as const, sqlSchema: 1 };
const identity = { id: 'fork-project', name: 'Copied display name' };
function fixture(): any {
  let id = 0;
  return projectFromDialogue({ version: 1, name: 'Original', root: 'root', nodes: [
    { id: 'root', kind: 'text', text: 'Hello', duration: 0, choices: [] },
  ], persistence: { profile: 'hsqldb-world/v1', scope: { projectId: 'world', moduleId: 'main' }, tables: [
    { name: 'custom', columns: 'player VARCHAR(255) PRIMARY KEY, value INTEGER' },
  ], features: ['memory'] } }, targets, () => 'source-' + ++id);
}
function options(source: any, mode = 'remap'): any {
  return { identity: { ...identity }, acknowledged: true, progression: mode === 'preserve' ? { mode } : { mode,
    namespaces: source.semantics.namespaces.map((namespace: any) => ({ ...namespace, projectId: 'other_' + namespace.projectId })) } };
}

describe('Explicit project duplication and progression ownership', () => {
  it('requires an explicit choice and acknowledgement without invoking getters or accepting extra options', () => {
    const source = fixture(), before = serializeNpcProject(source);
    for (const value of [null, false, [], {}, { identity, acknowledged: true, wrong: {} },
      { identity: {}, acknowledged: true, progression: { mode: 'preserve' } },
      { identity, acknowledged: false, progression: { mode: 'preserve' } },
      { identity, acknowledged: true, progression: null },
      { identity, acknowledged: true, progression: { mode: 'preserve', other: true, more: true } },
      { identity, acknowledged: true, progression: { mode: 'guess' } },
      { identity, acknowledged: true, progression: { mode: 'preserve', namespaces: [] } }]) {
      assert.throws(() => forkNpcProject(source, value as ProjectForkOptions), { code: 'PROJECT_FORK_OPTIONS' });
    }
    const unsafe = { acknowledged: true, progression: { mode: 'preserve' } };
    Object.defineProperty(unsafe, 'identity', { enumerable: true, get: Object.getOwnPropertyDescriptor(Map.prototype, 'size')!.get! });
    assert.throws(() => forkNpcProject(source, unsafe as ProjectForkOptions), { code: 'PROJECT_UNSAFE_PROPERTY' });
    // A real property read would throw a native incompatible-receiver error;
    // admission reports the descriptor violation without invoking that getter.
    assert.throws(() => Reflect.get(unsafe, 'identity'), TypeError);
    assert.equal(serializeNpcProject(source), before);
  });

  it('copies a complete project with stable internal IDs and explicitly shared progression', () => {
    const source = fixture(), namespace = source.semantics.namespaces[0];
    source.presentation.bindings[source.project.id] = 'project-view';
    source.presentation.bindings[source.semantics.nodes[0].id] = 'node-view';
    source.presentation.workspaces[source.semantics.dialogues[0].id] = { retained: 'cache' };
    const before = serializeNpcProject(source), copy = forkNpcProject(source, options(source, 'preserve'));
    assert.deepEqual(copy.project, identity); assert.deepEqual(copy.semantics, source.semantics);
    assert.deepEqual(copy.preservation, source.preservation);
    assert.deepEqual(copy.presentation.workspaces, source.presentation.workspaces);
    assert.equal(copy.presentation.bindings[identity.id], 'project-view');
    assert.equal(copy.presentation.bindings[source.project.id], undefined);
    const output = compileProjectDialogue(copy, copy.semantics.dialogues[0].id);
    assert.deepEqual(output.diagnostics, []); assert.match(output.lua!, new RegExp('NPCC_PERSISTENCE_SCOPE_V1 ' + namespace.projectId + ' ' + namespace.moduleId));
    (copy as any).semantics.texts[0].values.en = 'Independent copied data';
    assert.equal(serializeNpcProject(source), before);
  });

  it('preserves opaque originals exactly and updates only document-owned references', () => {
    let id = 0;
    const source: any = projectFromOpaqueSource('local unknown = [[world/main]]', 'lua', 'Unknown', targets, () => 'opaque-' + ++id, 'LUA_UNSUPPORTED_TOP_LEVEL');
    source.preservation.opaque[0].ownerRef = source.project.id;
    const copy = forkNpcProject(source, options(source, 'preserve'));
    assert.equal(copy.preservation.originals[0].source, source.preservation.originals[0].source);
    assert.equal(copy.preservation.opaque[0].ownerRef, identity.id);
    assert.throws(() => forkNpcProject(source, options(source)), { code: 'PROJECT_FORK_REMAP_UNSUPPORTED' });
  });

  it('rejects unchanged or colliding document identity and invalid source references', () => {
    const source = fixture(), same = options(source, 'preserve'); same.identity.id = source.project.id;
    assert.throws(() => forkNpcProject(source, same), { code: 'PROJECT_FORK_IDENTITY' });
    const collision = options(source, 'preserve'); collision.identity.id = source.semantics.nodes[0].id;
    assert.throws(() => forkNpcProject(source, collision), { code: 'PROJECT_FORK_INVALID_TARGET' });
    const invalidId = options(source, 'preserve'); invalidId.identity.id = 'bad/id';
    assert.throws(() => forkNpcProject(source, invalidId), { code: 'PROJECT_INVALID_SHAPE' });
    source.semantics.dialogues[0].rootNodeRef = 'missing';
    assert.throws(() => forkNpcProject(source, options(source)), { code: 'PROJECT_FORK_INVALID_SOURCE' });
  });

  it('requires a complete, unique namespace map with exact entity fields', () => {
    const source = fixture(), next = options(source).progression.namespaces[0];
    for (const namespaces of [undefined, {}, [], [null], [{ ...next, extra: true }], [{ ...next, id: 'unknown' }]]) {
      const value = options(source); if (namespaces === undefined) value.progression = { mode: 'remap' }; else value.progression.namespaces = namespaces;
      assert.throws(() => forkNpcProject(source, value), { code: 'PROJECT_FORK_NAMESPACE_MAP' });
    }
    source.semantics.namespaces.push({ ...source.semantics.namespaces[0], id: 'alias' });
    const duplicate = options(source); duplicate.progression.namespaces[1].id = duplicate.progression.namespaces[0].id;
    assert.throws(() => forkNpcProject(source, duplicate), { code: 'PROJECT_FORK_NAMESPACE_MAP' });
    const invalid = options(source); invalid.progression.namespaces.forEach((item: any) => { item.projectId = 'invalid/namespace'; });
    assert.throws(() => forkNpcProject(source, invalid), { code: 'PROJECT_INVALID_SHAPE' });
  });

  it('retains native project-table sharing and module aliases while generating only the new scopes', () => {
    const source = fixture(), first = source.semantics.namespaces[0];
    source.semantics.namespaces.push({ ...first, id: 'same-pair' }, { ...first, id: 'other-module', moduleId: 'other' },
      { id: 'other-project', projectId: 'another', moduleId: 'main' });
    const copy = forkNpcProject(source, options(source));
    assert.deepEqual(copy.semantics.namespaces.map(item => [item.projectId, item.moduleId]), [
      ['other_world', 'main'], ['other_world', 'main'], ['other_world', 'other'], ['other_another', 'main'],
    ]);
    assert.deepEqual(copy.presentation.workspaces, {});
    assert.deepEqual(copy.preservation, source.preservation);
    assert.deepEqual(copy.semantics.nodes.map(node => node.id), source.semantics.nodes.map((node: any) => node.id));
    const emitted = compileProjectDialogue(copy, copy.semantics.dialogues[0].id);
    assert.deepEqual(emitted.diagnostics, []);
    assert.match(emitted.lua!, /NPCC_PERSISTENCE_SCOPE_V1 other_world main/);
    assert.doesNotMatch(emitted.lua!, /NPCC_PERSISTENCE_SCOPE_V1 world main/);
    assert.match(compileProjectDialogue(source, source.semantics.dialogues[0].id).lua!, /NPCC_PERSISTENCE_SCOPE_V1 world main/);
  });

  it('refuses source project schemas, split shared tables, merged schemas and split or merged module aliases', () => {
    const source = fixture(), first = source.semantics.namespaces[0];
    const reused = options(source); reused.progression.namespaces[0].moduleId = 'another'; reused.progression.namespaces[0].projectId = first.projectId;
    assert.throws(() => forkNpcProject(source, reused), { code: 'PROJECT_FORK_NAMESPACE_REUSED' });
    source.semantics.namespaces.push({ ...first, id: 'alias' }, { ...first, id: 'module', moduleId: 'second' },
      { id: 'separate', projectId: 'another', moduleId: 'main' });
    for (const [index, property, value] of [[1, 'projectId', 'split'], [3, 'projectId', 'other_world'], [1, 'moduleId', 'split'], [2, 'moduleId', 'main']] as const) {
      const invalid = options(source); invalid.progression.namespaces[index][property] = value;
      assert.throws(() => forkNpcProject(source, invalid), { code: 'PROJECT_FORK_NAMESPACE_SHARING' });
    }
  });

  it('does not claim remapping of inactive content, future profiles, arbitrary Lua or invalid native entries', () => {
    const cases: ((source: any) => void)[] = [
      source => { source.semantics.drafts.push({ id: 'draft', dialogueRef: source.semantics.dialogues[0].id, profile: 'blockly-draft/v1', blockId: 'block', definition: {} }); },
      source => { source.semantics.modules.push({ id: 'module', name: 'Future', profile: 'future', version: '1', definition: {} }); },
      source => { source.semantics.scenarios.push({ id: 'scenario', name: 'Future', version: 1, dialogueRef: source.semantics.dialogues[0].id, seed: 0, clock: 0, actors: {}, steps: [], ports: {}, customStubs: {}, expected: [] }); },
      source => { source.semantics.quests.push({ id: 'quest', name: 'Future', profile: 'future', namespaceRef: null, storageKey: 'q', stages: [], stageRefs: [], definition: {} }); },
      source => { source.semantics.quests.push({ id: 'quest', name: 'Raw', profile: 'legacy-quest-key/v1', namespaceRef: null, storageKey: 'q', stages: [], stageRefs: [], definition: { unknown: 'world' } }); },
      source => { source.semantics.nodes[0].enabled = false; },
      source => { source.semantics.nodes[0].entry = { customEffect: {} }; },
      source => { source.semantics.nodes[0].entry = { condition: { kind: 'unimplemented' } }; },
      source => {
        const root = source.semantics.nodes[0]; root.choiceRefs = ['choice'];
        source.semantics.choices.push({ id: 'choice', ownerNodeRef: root.id, nodeRef: root.id, textRef: root.textRef, enabled: false });
      },
    ];
    for (const mutate of cases) {
      const source = fixture(); mutate(source); const before = serializeNpcProject(source);
      assert.throws(() => forkNpcProject(source, options(source)), { code: 'PROJECT_FORK_REMAP_UNSUPPORTED' });
      assert.equal(serializeNpcProject(source), before);
      assert.equal(forkNpcProject(source, options(source, 'preserve')).project.id, identity.id);
    }
    const supported = fixture(); supported.semantics.quests.push({ id: 'quest', name: 'Native', profile: 'legacy-quest-key/v1', namespaceRef: supported.semantics.namespaces[0].id, storageKey: 'q', stages: [], stageRefs: [], definition: {} });
    assert.equal(forkNpcProject(supported, options(supported)).semantics.quests[0].namespaceRef, supported.semantics.namespaces[0].id);
  });

  it('duplicates a project with no persistence or dialogue without fabricating namespaces', () => {
    const source = createNpcProject('Empty', targets, () => 'empty');
    for (const mode of ['preserve', 'remap']) {
      const copy = forkNpcProject(source, options(source, mode));
      assert.deepEqual(copy.semantics.namespaces, []); assert.deepEqual(copy.semantics.dialogues, []);
    }
  });
});
