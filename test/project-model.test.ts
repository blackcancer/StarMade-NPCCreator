import assert from 'node:assert/strict';
import { createNpcProject, loadNpcProject, serializeNpcProject, validateNpcProject, projectDialogueIR,
  projectFromDialogue, projectSemanticSnapshot } from '../src/project/NpcProject.js';
import type { NpcProject, ProjectTargets } from '../src/project/ProjectTypes.js';
import type { DialogueIR } from '../src/core/DialogueIR.js';

type Mutable<T> = T extends readonly (infer U)[] ? Mutable<U>[] : T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;
const targets: ProjectTargets = { engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
function fixture(): Mutable<NpcProject> {
  const p = createNpcProject('Model', targets, () => 'project') as Mutable<NpcProject>;
  p.semantics.npcs = [{ id: 'npc', name: 'NPC', dialogueRefs: ['dialogue'] }];
  p.semantics.dialogues = [{ id: 'dialogue', name: 'Dialogue', npcRef: 'npc', namespaceRef: null, rootNodeRef: 'root', persistence: null }];
  p.semantics.nodes = [{ id: 'root', kind: 'text', dialogueRef: 'dialogue', enabled: true, textRef: 'text', opaqueRef: null,
    duration: 0, choiceRefs: [], reactions: [], entry: {} }];
  p.semantics.texts = [{ id: 'text', key: 'greeting', values: { en: 'Hello' }, placeholders: [] }];
  return p;
}
function expectIssue(p: NpcProject, code: string, entityId: string, property: string) {
  const original = serializeNpcProject(p), loaded = loadNpcProject(original);
  assert.ok(loaded.project);
  assert.equal(loaded.original, original);
  assert.equal(loaded.readOnly, false);
  assert.ok(loaded.diagnostics.some(d => d.code === code && d.entityId === entityId && d.property === property), JSON.stringify(loaded.diagnostics));
  assert.equal(projectDialogueIR(p, 'dialogue').ir, null);
}

describe('Business model collection and projection boundaries', () => {
  it('retains invalid JSON-domain inputs and rejects malformed serializable shapes', () => {
    for (const source of ['null', '[]', 'false', '{}', '{"format":"other"}']) {
      const result = loadNpcProject(source);
      assert.equal(result.project, null); assert.equal(result.original, source);
      assert.equal(result.readOnly, true); assert.equal(result.diagnostics[0].code, 'PROJECT_FORMAT');
    }
    const unsafe = '{"format":"npc-project","constructor":0}';
    assert.equal(loadNpcProject(unsafe).diagnostics[0].code, 'PROJECT_UNSAFE_PROPERTY');
    assert.equal(loadNpcProject(unsafe).original, unsafe);
    const p = fixture(); Reflect.deleteProperty(p.project, 'name');
    assert.throws(() => serializeNpcProject(p), { code: 'PROJECT_INVALID_SHAPE', property: 'project.name' });
  });

  it('diagnoses collection ownership, duplicate content and references without discarding drafts', () => {
    const cases: [string, string, string, (p: Mutable<NpcProject>) => void][] = [
      ['PROJECT_DIALOGUE_OWNER', 'dialogue', 'npcRef', p => { p.semantics.npcs[0].dialogueRefs = []; }],
      ['PROJECT_NODE_CONTENT', 'root', 'kind', p => { p.semantics.nodes[0].textRef = null; }],
      ['PROJECT_INVALID_REFERENCE', 'missing', 'presentation.bindings', p => { p.presentation.bindings = { missing: 'block' }; }],
      ['PROJECT_DUPLICATE_DRAFT_BLOCK', 'draft2', 'blockId', p => { p.semantics.drafts = ['draft1', 'draft2'].map(id => ({ id, dialogueRef: 'dialogue', profile: 'blockly-draft/v1', blockId: 'same', definition: {} })); }],
      ['PROJECT_QUEST_STAGE_ORDER', 'q', 'stageRefs', p => { p.semantics.quests = [{ id: 'q', name: 'Q', profile: 'test', namespaceRef: null, storageKey: 'q', stages: [], stageRefs: ['missing'], definition: {} }]; }],
      ['PROJECT_DUPLICATE_PLACEHOLDER', 'text', 'placeholders', p => { p.semantics.texts[0].placeholders = [{ name: 'x', type: 'text' }, { name: 'x', type: 'number' }]; }],
      ['PROJECT_DUPLICATE_ID', 'root', 'quests.stages.id', p => { p.semantics.quests = [{ id: 'q', name: 'Q', profile: 'test', namespaceRef: null, storageKey: 'q', stages: [{ id: 'root', name: 'S', legacyStep: null }], stageRefs: ['root'], definition: {} }]; }],
      ['PROJECT_MODULE_VERSION', 'instance', 'version', p => {
        p.semantics.namespaces = [{ id: 'ns', projectId: 'world', moduleId: 'main' }];
        p.semantics.modules = [{ id: 'module', name: 'M', version: '1', profile: 'test', definition: {} }];
        p.semantics.moduleInstances = [{ id: 'instance', name: 'I', moduleRef: 'module', version: '2', npcRef: 'npc', namespaceRef: 'ns', parameters: {} }];
      }],
      ['PROJECT_INVALID_REFERENCE', 'catalog', 'resourceRef', p => { p.semantics.catalogs = [{ id: 'catalog', name: 'C', target: 'test', version: '1', resourceRef: 'missing', provenance: 'fixture' }]; }],
      ['PROJECT_INVALID_REFERENCE', 'opaque', 'ownerRef', p => {
        p.preservation.originals = [{ id: 'original', kind: 'lua', source: 'abc' }];
        p.preservation.opaque = [{ id: 'opaque', originalRef: 'original', start: 0, end: 3, code: 'CUSTOM', ownerRef: 'missing' }];
      }],
      ['PROJECT_RESOURCE_PATH_COLLISION', 'parent', 'path', p => { p.semantics.resources = [
        { id: 'child', path: 'dir/file', bytes: 0, sha256: '0'.repeat(64), private: false },
        { id: 'parent', path: 'dir', bytes: 0, sha256: '0'.repeat(64), private: false },
      ]; }],
    ];
    for (const [code, owner, property, mutate] of cases) { const p = fixture(); mutate(p); expectIssue(p, code, owner, property); }
  });

  it('preserves but blocks unsupported conversation initializers instead of silently dropping declared state', () => {
    const project = fixture();
    project.semantics.variables = [{ id: 'conversation', name: 'Read destination', symbol: 'quantity', scope: 'conversation', initialValue: null, dialogueRef: 'dialogue' }];
    assert.deepEqual(projectDialogueIR(project, 'dialogue').diagnostics, []);
    for (const value of [0, false, '', 12345, 'nonempty']) {
      project.semantics.variables[0].initialValue = value;
      expectIssue(project, 'PROJECT_CONVERSATION_INITIAL_VALUE_UNSUPPORTED', 'conversation', 'initialValue');
      assert.equal(projectDialogueIR(project, 'dialogue').ir, null);
      assert.equal(JSON.parse(serializeNpcProject(project)).semantics.variables[0].initialValue, value);
    }
  });

  it('projects only supported quest namespaces and variable scopes through public entry data', () => {
    const p = fixture();
    p.semantics.variables = [{ id: 'v', name: 'V', symbol: 'value', scope: 'module', initialValue: 1, dialogueRef: 'dialogue' }];
    p.semantics.nodes[0].entry = { condition: { kind: 'variable', scope: 'conversation', variableRef: 'v' } };
    assert.ok(projectDialogueIR(p, 'dialogue').diagnostics.some(d => d.code === 'PROJECT_VARIABLE_SCOPE'));
    p.semantics.nodes[0].entry = { action: { questRef: 'missing' } };
    assert.ok(projectDialogueIR(p, 'dialogue').diagnostics.some(d => d.code === 'PROJECT_UNSUPPORTED_QUEST_PROFILE'));
    p.semantics.quests = [{ id: 'q', name: 'Quest', profile: 'legacy-quest-key/v1', namespaceRef: 'ns', storageKey: 'delivery', stages: [], stageRefs: [], definition: {} }];
    p.semantics.namespaces = [{ id: 'ns', projectId: 'world', moduleId: 'main' }];
    p.semantics.nodes[0].entry = { objectiveQuestRef: 'q' };
    assert.ok(projectDialogueIR(p, 'dialogue').diagnostics.some(d => d.code === 'PROJECT_QUEST_NAMESPACE'));
    p.semantics.dialogues[0].namespaceRef = 'ns';
    p.semantics.dialogues[0].persistence = { profile: 'hsqldb-world/v1', tables: [], features: ['quests'] };
    p.semantics.nodes[0].entry = { action: { kind: 'quest-start', questRef: 'q', step: 1 } };
    const projected = projectDialogueIR(p, 'dialogue');
    assert.equal(projected.diagnostics.some(d => d.code.startsWith('PROJECT_')), false);
    p.semantics.dialogues[0].persistence.tables = [{ name: 'invalid-name', columns: '' }];
    assert.ok(validateNpcProject(p).some(d => d.property.startsWith('persistence.')));
    p.semantics.nodes[0].entry = { action: { variableRef: 'missing' } };
    assert.ok(projectDialogueIR(p, 'dialogue').diagnostics.some(d => d.code === 'PROJECT_INVALID_REFERENCE'));
  });

  it('canonicalizes duplicate declaration ordering without erasing ordered or opaque data', () => {
    const p = fixture();
    p.semantics.nodes.push({ ...p.semantics.nodes[0] });
    assert.equal(projectSemanticSnapshot(p), projectSemanticSnapshot(structuredClone(p)));
    for (const source of ['null', '{}', '{"blocks":null}', '{"blocks":{"languageVersion":1,"blocks":[]}}', '{"blocks":{"languageVersion":0,"blocks":{}}}', '{']) {
      const opaque = fixture();
      opaque.preservation.originals = [{ id: 'original', kind: 'workspace', source }];
      opaque.preservation.opaque = [{ id: 'opaque', originalRef: 'original', start: 0, end: source.length, code: 'WORKSPACE_UNSUPPORTED_SEMANTICS', ownerRef: 'root' }];
      opaque.semantics.nodes[0].opaqueRef = 'opaque';
      const snapshot = JSON.parse(projectSemanticSnapshot(opaque));
      assert.equal(snapshot.opaqueContent[0].source, source);
      opaque.preservation.originals = [];
      assert.equal(JSON.parse(projectSemanticSnapshot(opaque)).opaqueContent[0].source, null);
    }
    const ordered = fixture();
    ordered.preservation.originals = [{ id: 'o', kind: 'lua', source: 'ab' }];
    ordered.preservation.opaque = ['z', 'a', 'a'].map(id => ({ id, originalRef: 'o', start: 0, end: 2, code: 'RAW', ownerRef: null }));
    ordered.semantics.nodes[0].opaqueRef = 'z';
    ordered.semantics.nodes.push({ ...ordered.semantics.nodes[0], id: 'n2', opaqueRef: 'a' });
    assert.deepEqual(JSON.parse(projectSemanticSnapshot(ordered)).opaqueContent.map((item: { id: string }) => item.id), ['a', 'a', 'z']);
    ordered.preservation.opaque.reverse();
    assert.deepEqual(JSON.parse(projectSemanticSnapshot(ordered)).opaqueContent.map((item: { id: string }) => item.id), ['a', 'a', 'z']);
    const workspace = fixture(), source = JSON.stringify({ blocks: { languageVersion: 0, blocks: [{ id: 'visual', x: 1, type: 'unsupported', fields: { VALUE: 3 } }] } });
    workspace.preservation.originals = [{ id: 'o', kind: 'workspace', source }];
    workspace.preservation.opaque = [{ id: 'opaque', originalRef: 'o', start: 0, end: source.length, code: 'WORKSPACE_UNSUPPORTED_SEMANTICS', ownerRef: 'root' }];
    workspace.semantics.nodes[0].opaqueRef = 'opaque';
    assert.deepEqual(JSON.parse(projectSemanticSnapshot(workspace)).opaqueContent[0].source,
      { blocks: { languageVersion: 0, blocks: [{ type: 'unsupported', fields: { VALUE: 3 } }] } });
  });

  it('lifts runtime reads and action bindings into durable variable identities', () => {
    const ir: DialogueIR = { version: 1, name: 'Variables', root: 'read', variables: [{ name: 'fallback', scope: 'module', value: 1 }], persistence: { profile: 'hsqldb-world/v1',
      scope: { projectId: 'variables', moduleId: 'npc' }, features: [],
      tables: [{ name: 'custom', columns: 'player VARCHAR(255) PRIMARY KEY, value INTEGER' }] }, nodes: [
      { id: 'read', kind: 'text', text: 'Read', duration: 0, choices: [], runtimeRead: { table: 'custom', column: 'value', variable: 'quantity', defaultValue: { kind: 'variable', scope: 'module', name: 'fallback' } }, reactions: [{ code: 0, target: 'again' }] },
      { id: 'grant', kind: 'text', text: 'Grant', duration: 0, choices: [], action: { kind: 'grant-blocks', typeId: 424, count: 1 }, bindings: [{ property: 'count', variable: 'quantity' }], reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] },
      { id: 'yes', kind: 'text', text: 'Yes', duration: 0, choices: [] }, { id: 'no', kind: 'text', text: 'No', duration: 0, choices: [] },
      { id: 'again', kind: 'text', text: 'Again', duration: 0, choices: [], runtimeRead: { table: 'custom', column: 'value', variable: 'quantity', defaultValue: 1 }, reactions: [{ code: 0, target: 'grant' }] },
    ] };
    let count = 0;
    const project = projectFromDialogue(ir, targets, () => 'runtime-' + ++count);
    assert.equal(project.semantics.variables.length, 2);
    assert.equal(project.semantics.variables[1].scope, 'conversation');
    const read = project.semantics.nodes[0].entry.runtimeRead as { variableRef: string };
    const binding = project.semantics.nodes[1].entry.bindings as { variableRef: string }[];
    assert.equal(read.variableRef, project.semantics.variables[1].id);
    assert.equal(binding[0].variableRef, read.variableRef);
    const restored = projectDialogueIR(project, project.semantics.dialogues[0].id);
    assert.deepEqual(restored.diagnostics, []);
    assert.equal(restored.ir?.nodes[0].runtimeRead?.variable, 'quantity');
    const moduleBinding: DialogueIR = { ...ir, nodes: ir.nodes.map(node => node.id === 'grant'
      ? { ...node, bindings: [{ property: 'count', variable: 'fallback' }] } : node) };
    const rebound = projectFromDialogue(moduleBinding, targets, () => 'module-' + ++count);
    assert.equal((rebound.semantics.nodes[1].entry.bindings as { variableRef: string }[])[0].variableRef, rebound.semantics.variables[0].id);
    const missingBinding: DialogueIR = { ...ir, nodes: ir.nodes.map(node => node.id === 'grant'
      ? { ...node, bindings: [{ property: 'count', variable: 'not_declared' }] } : node) };
    assert.throws(() => projectFromDialogue(missingBinding, targets, () => 'invalid-' + ++count), { code: 'PROJECT_INVALID_IR' });
  });

  it('migrates stable identity maps without reallocating known entities or binding keys', () => {
    const ir: DialogueIR = { version: 1, name: 'Migration', root: 'root', nodes: [
      { id: 'root', kind: 'text', text: 'Welcome', duration: 0, choices: [{ label: 'End', target: 'end' }] },
      { id: 'end', kind: 'text', text: 'Bye', duration: 0, choices: [] },
    ] };
    let counter = 0;
    const first = projectFromDialogue(ir, targets, () => 'id-' + ++counter);
    const identity = { projectId: first.project.id, npcId: first.semantics.npcs[0].id,
      dialogueId: first.semantics.dialogues[0].id, namespaceId: null,
      ids: first.preservation.migrations[0].ids, choiceKeys: { root: ['0'] } };
    const second = projectFromDialogue(ir, targets, () => 'id-' + ++counter, identity);
    assert.deepEqual(second.semantics, first.semantics);
    assert.notEqual(second.preservation.originals[0].id, first.preservation.originals[0].id);
    assert.deepEqual(validateNpcProject(second), []);
    assert.throws(() => projectFromDialogue({ ...ir, root: 'absent' }, targets, () => 'unused'), { code: 'PROJECT_INVALID_IR' });
    const questIr: DialogueIR = { ...ir, persistence: { profile: 'hsqldb-world/v1', scope: { projectId: 'world', moduleId: 'main' }, features: ['quests', 'quest-effects'], tables: [] },
      nodes: [{ ...ir.nodes[0], choices: [], action: { kind: 'quest-start', questId: 'delivery', step: 1 }, reactions: [{ code: 0, target: 'end' }] }, { ...ir.nodes[1], objectiveQuestId: 'delivery' }] };
    const questProject = projectFromDialogue(questIr, targets, () => 'quest-' + ++counter);
    assert.equal(questProject.semantics.quests[0].storageKey, 'delivery');
    assert.equal(questProject.semantics.quests[0].namespaceRef, questProject.semantics.namespaces[0].id);
    const projected = projectDialogueIR(questProject, questProject.semantics.dialogues[0].id);
    assert.deepEqual(projected.diagnostics, []);
    assert.deepEqual(projected.ir?.nodes[0].action, { kind: 'quest-start', questId: 'delivery', step: 1 });
    assert.equal(projected.ir?.nodes[1].objectiveQuestId, 'delivery');
  });
});
