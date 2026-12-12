import assert from 'node:assert/strict';
import Blockly from 'blockly';
// @ts-expect-error First-party browser modules are bundled by the browser application.
import { registerAllBlocks } from '../ui/src/blocks/index.js';
// @ts-expect-error First-party browser modules are bundled by the browser application.
import { matchProjectProjection, projectBlocklyProjection } from '../ui/src/projectProjection.js';
// @ts-expect-error First-party browser modules are bundled by the browser application.
import { importProjectWorkspace, captureProjectWorkspace } from '../ui/src/projectWorkspace.js';
import { compileProjectDialogue, projectDialogueIR, projectFromDialogue, projectSemanticSnapshot, validateNpcProject } from '../src/project/NpcProject.js';
import { projectFromOpaqueSource } from '../src/project/ProjectLuaImport.js';
import type { DialogueIR } from '../src/core/DialogueIR.js';
import type { NpcProject, ProjectTargets } from '../src/project/ProjectTypes.js';

registerAllBlocks(Blockly);
const targets: ProjectTargets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
const ids = () => { let next = 0; return () => 'projection-' + ++next; };
const node = (id: string, text: string, choices: { label: string; target: string }[] = []) => ({ id, kind: 'text' as const, text, duration: 0, choices });
const ir: DialogueIR = { version: 1, name: 'Project', root: 'root', nodes: [node('root', 'Hello', [{ label: 'Go', target: 'leaf' }]), node('leaf', 'Goodbye')] };

describe('Business IR to checked Blockly projection', () => {
  it('retains supplied opaque cache block identities while admitting real loader defaults', () => {
    const allocate = ids(), source = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Sparse opaque' },
      inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Raw' }, inputs: { ACTIONS: { block: { type: 'npc_custom_hook',
        fields: { NAME: 'preservedHook', BODY: 'return private_call()' }, data: 'exact opaque metadata' } } } } } } }] } };
    const project = projectFromOpaqueSource(JSON.stringify(source), 'workspace', 'Sparse opaque', targets, allocate, 'WORKSPACE_UNSUPPORTED_SEMANTICS');
    const dialogue = project.semantics.dialogues[0].id, cached = structuredClone(source);
    cached.blocks.blocks[0].id = 'retained-root';
    cached.blocks.blocks[0].inputs.CHOICES.block.id = 'retained-choice';
    cached.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.id = 'retained-hook';
    cached.blocks.blocks[0].x = 321; cached.blocks.blocks[0].y = -15;
    const candidate = { ...project, presentation: { ...project.presentation, workspaces: { [dialogue]: cached } } };
    const checked = projectBlocklyProjection(Blockly, candidate, dialogue, allocate);
    assert.equal(checked.state.blocks.blocks[0].id, 'retained-root');
    assert.equal(checked.state.blocks.blocks[0].inputs.CHOICES.block.id, 'retained-choice');
    assert.equal(checked.state.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.id, 'retained-hook');
    assert.equal(checked.state.blocks.blocks[0].x, 321); assert.equal(checked.state.blocks.blocks[0].y, -15);
    assert.equal(checked.project.preservation.originals[0].source, JSON.stringify(source));
    assert.deepEqual(checked.project.semantics, project.semantics);
    assert.deepEqual(checked.project.presentation.workspaces[dialogue], checked.state);
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(checked.state, workspace);
      assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(workspace)), JSON.stringify(checked.state));
    } finally { workspace.dispose(); }
    const missingId = structuredClone(checked.state); delete missingId.blocks.blocks[0].inputs.CHOICES.block.id;
    const reidentified = projectBlocklyProjection(Blockly, { ...candidate, presentation: { ...candidate.presentation, workspaces: { [dialogue]: missingId } } }, dialogue, allocate);
    assert.equal(reidentified.state.blocks.blocks[0].id, 'retained-root');
    assert.ok(reidentified.state.blocks.blocks[0].inputs.CHOICES.block.id);
    assert.notEqual(reidentified.state.blocks.blocks[0].inputs.CHOICES.block.id, 'retained-choice');
  });
  it('detaches opaque authority before the first block-ID allocator callback and retains exact original source', () => {
    const allocate = ids(), source = JSON.stringify({ blocks: { languageVersion: 0, blocks: [
      { type: 'npc_greeting', fields: { TEXT: 'Original opaque' } },
    ] } });
    const project = projectFromOpaqueSource(source, 'workspace', 'Opaque', targets, allocate, 'WORKSPACE_UNSUPPORTED_SEMANTICS');
    const before = structuredClone(project), dialogueId = project.semantics.dialogues[0].id;
    const result = projectBlocklyProjection(Blockly, project, dialogueId, () => {
      project.project.name = 'Injected opaque name'; project.semantics.targets.engine = 'Injected engine';
      project.preservation.originals[0].source = 'return injected()';
      return allocate();
    });
    assert.equal(result.editable, true); assert.notEqual(result.project, project);
    assert.deepEqual(result.project, { ...before, presentation: { ...before.presentation,
      workspaces: { ...before.presentation.workspaces, [dialogueId]: result.state } } });
    assert.equal(result.project.preservation.originals[0].source, source);
    assert.equal(result.state.blocks.blocks[0].fields.TEXT, 'Original opaque');
  });
  it('recalculates falsified business/block bindings before enabling a matching cached graph', () => {
    const allocate = ids(), first = projectFromDialogue(ir, targets, allocate), dialogueId = first.semantics.dialogues[0].id;
    const checked = projectBlocklyProjection(Blockly, first, dialogueId, allocate), root = checked.project.semantics.nodes[0], leaf = checked.project.semantics.nodes[1];
    const changed = { ...checked.project, presentation: { ...checked.project.presentation,
      bindings: { ...checked.project.presentation.bindings, [root.id]: checked.project.presentation.bindings[leaf.id] } } };
    const result = projectBlocklyProjection(Blockly, changed, dialogueId, allocate);
    assert.equal(result.editable, true); assert.equal(projectSemanticSnapshot(result.project), projectSemanticSnapshot(first));
    assert.notEqual(result.project.presentation.bindings[root.id], result.project.presentation.bindings[leaf.id]);
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(result.state, workspace);
      assert.equal(workspace.getBlockById(result.project.presentation.bindings[root.id]).getFieldValue('TEXT'), 'Hello');
      assert.equal(workspace.getBlockById(result.project.presentation.bindings[leaf.id]).getFieldValue('TEXT'), 'Goodbye');
    } finally { workspace.dispose(); }
  });
  it('matches identities by complete graph structure, preserving ordered choices and shared nodes', () => {
    const actual: DialogueIR = { ...ir, root: 'view-root', nodes: [node('view-leaf', 'Goodbye'), node('view-root', 'Hello', [{ label: 'Go', target: 'view-leaf' }])] };
    assert.deepEqual([...matchProjectProjection(ir, actual)], [['view-root', 'root'], ['view-leaf', 'leaf']]);
    const shared: DialogueIR = { ...ir, nodes: [node('root', 'Hello', [{ label: 'A', target: 'leaf' }, { label: 'B', target: 'leaf' }]), node('leaf', 'Goodbye')] };
    const duplicated: DialogueIR = { ...shared, nodes: [node('root', 'Hello', [{ label: 'A', target: 'leaf' }, { label: 'B', target: 'copy' }]), node('leaf', 'Goodbye'), node('copy', 'Goodbye')] };
    assert.throws(() => matchProjectProjection(shared, duplicated), /PROJECT_PROJECTION_SEMANTIC_MISMATCH/);
    assert.throws(() => matchProjectProjection(duplicated, shared), /PROJECT_PROJECTION_SEMANTIC_MISMATCH/);
  });

  it('refuses changed labels, contracts, scopes, lost routes and missing/unreachable declarations', () => {
    const candidates: DialogueIR[] = [
      { ...ir, nodes: [node('root', 'Changed', ir.nodes[0].choices.slice()), ir.nodes[1]] },
      { ...ir, nodes: [node('root', 'Hello', [{ label: 'Other', target: 'leaf' }]), ir.nodes[1]] },
      { ...ir, nodes: [node('root', 'Hello'), ir.nodes[1]] },
      { ...ir, nodes: [ir.nodes[0]] },
      { ...ir, nodes: [...ir.nodes, node('detached', 'Hidden')] },
      { ...ir, variables: [{ name: 'new', scope: 'module', value: 1 }] },
      { ...ir, name: 'Other' },
    ];
    for (const candidate of candidates) assert.throws(() => matchProjectProjection(ir, candidate), /PROJECT_PROJECTION_SEMANTIC_MISMATCH/);
  });

  it('regenerates a cache-free project from business data without reassigning business identities', () => {
    const allocate = ids(), project = projectFromDialogue(ir, targets, allocate), before = projectSemanticSnapshot(project);
    const dialogueId = project.semantics.dialogues[0].id, projected = projectBlocklyProjection(Blockly, project, dialogueId, allocate);
    assert.equal(projected.editable, true, JSON.stringify(projected.diagnostics));
    assert.equal(projectSemanticSnapshot(projected.project), before);
    assert.deepEqual(projected.project.semantics, project.semantics, 'projection may add provenance/layout but must not rewrite any business collection');
    assert.equal(project.semantics.namespaces.length, 0);
    assert.equal(projected.project.semantics.namespaces.length, 0, 'unused Blockly defaults cannot assign a business namespace');
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(projected.state, workspace);
      workspace.getBlocksByType('npc_say', false)[0].setFieldValue('Edited from checked view', 'TEXT');
      const edit = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), 'Project', targets, allocate, projected.project, dialogueId);
      assert.equal(edit.supported, true, JSON.stringify(edit.diagnostics));
      assert.deepEqual(edit.project.semantics.nodes.map((item: { id: string }) => item.id), projected.project.semantics.nodes.map((item: { id: string }) => item.id));
      assert.match(compileProjectDialogue(edit.project, dialogueId).lua!, /Edited from checked view/);
    } finally { workspace.dispose(); }
  });

  it('regenerates stale fields from business data rather than using their old cached value', () => {
    const allocate = ids(), initial: NpcProject = importProjectWorkspace(Blockly, JSON.stringify({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Cached', PROJECT_ID: 'project', MODULE_ID: 'main' } }] } }), 'Project', targets, allocate).project;
    const project: NpcProject = { ...initial, semantics: { ...initial.semantics, texts: initial.semantics.texts.map(text => ({ ...text, values: { en: 'Business authority' } })) } };
    const result = projectBlocklyProjection(Blockly, project, project.semantics.dialogues[0].id, allocate);
    assert.equal(result.editable, true, JSON.stringify(result.diagnostics));
    assert.equal(projectSemanticSnapshot(result.project), projectSemanticSnapshot(project));
    assert.match(JSON.stringify(result.state), /Business authority/); assert.doesNotMatch(JSON.stringify(result.state), /Cached/);
  });

  it('keeps unrepresentable active actions and stale disabled drafts intact in a diagnosed read-only view', () => {
    const allocate = ids(), action: DialogueIR = { version: 1, name: 'Root action', root: 'root', nodes: [
      { ...node('root', 'Request'), action: { kind: 'gravity', active: true }, reactions: [0, 1, -1].map(code => ({ code, target: 'end' })) }, node('end', 'Done') ] };
    const project = projectFromDialogue(action, targets, allocate), before = projectSemanticSnapshot(project), dialogueId = project.semantics.dialogues[0].id;
    const result = projectBlocklyProjection(Blockly, project, dialogueId, allocate);
    assert.equal(result.editable, false); assert.ok(result.diagnostics.length); assert.equal(result.project, project);
    assert.equal(projectSemanticSnapshot(project), before); assert.ok(compileProjectDialogue(project, dialogueId).lua);
  });

  it('accepts consistent revisits and cycles while preserving a bijection of reachable identities', () => {
    const shared: DialogueIR = { ...ir, nodes: [node('root', 'Hello', [{ label: 'A', target: 'leaf' }, { label: 'B', target: 'leaf' }]),
      node('leaf', 'Goodbye', [{ label: 'Back', target: 'root' }])] };
    const view: DialogueIR = { ...shared, root: 'view-root', nodes: [node('view-leaf', 'Goodbye', [{ label: 'Back', target: 'view-root' }]),
      node('view-root', 'Hello', [{ label: 'A', target: 'view-leaf' }, { label: 'B', target: 'view-leaf' }])] };
    assert.deepEqual([...matchProjectProjection(shared, view)], [['view-root', 'root'], ['view-leaf', 'leaf']]);
    assert.throws(() => matchProjectProjection({ ...ir, root: 'absent' }, ir), /PROJECT_PROJECTION_SEMANTIC_MISMATCH/);
  });

  it('matches reaction codes independently of declaration order and rejects changed or removed ports', () => {
    const graph: DialogueIR = { ...ir, nodes: [{ ...node('root', 'Checking'), condition: { kind: 'constant', value: true },
      reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] }, node('yes', 'Yes'), node('no', 'No')] };
    const view: DialogueIR = { ...graph, root: 'view-root', nodes: [node('view-no', 'No'), node('view-yes', 'Yes'),
      { ...graph.nodes[0], id: 'view-root', reactions: [{ code: -1, target: 'view-no' }, { code: 0, target: 'view-yes' }] }] };
    assert.equal(matchProjectProjection(graph, view).get('view-yes'), 'yes');
    assert.throws(() => matchProjectProjection(graph, { ...view, nodes: [view.nodes[0], view.nodes[1],
      { ...view.nodes[2], reactions: [{ code: -1, target: 'view-no' }] }] }), /PROJECT_PROJECTION_SEMANTIC_MISMATCH/);
    assert.throws(() => matchProjectProjection(graph, { ...view, nodes: [view.nodes[0], view.nodes[1],
      { ...view.nodes[2], reactions: [{ code: -2, target: 'view-no' }, { code: 0, target: 'view-yes' }] }] }), /PROJECT_PROJECTION_SEMANTIC_MISMATCH/);
  });

  it('compares display observations and remaps their destinations without treating target IDs as content', () => {
    const graph: DialogueIR = { ...ir, root: 'reader', nodes: [{ ...node('reader', 'Reading value...'),
      display: { read: { kind: 'player-value', property: 'credits' }, transform: 'identity', target: 'message', text: 'Credits: %s', duration: 0 },
      reactions: [{ code: 0, target: 'message' }] }, node('message', 'Credits: %s')] };
    const view: DialogueIR = { ...graph, root: 'view-reader', nodes: [{ ...graph.nodes[0], id: 'view-reader',
      display: { ...graph.nodes[0].display!, target: 'view-message' }, reactions: [{ code: 0, target: 'view-message' }] }, node('view-message', 'Credits: %s')] };
    assert.deepEqual([...matchProjectProjection(graph, view)], [['view-reader', 'reader'], ['view-message', 'message']]);
    assert.throws(() => matchProjectProjection(graph, { ...view, nodes: [{ ...view.nodes[0],
      display: { ...view.nodes[0].display!, read: { kind: 'player-value', property: 'health' } } }, view.nodes[1]] }), /PROJECT_PROJECTION_SEMANTIC_MISMATCH/);
  });

  it('normalizes declaration order but not SQL schemas, defaults, features or deployment scopes', () => {
    const graph: DialogueIR = { ...ir, variables: [{ name: 'alpha', scope: 'module', value: null }, { name: 'beta', scope: 'module', value: true }],
      persistence: { profile: 'hsqldb-world/v1', scope: { projectId: 'projection', moduleId: 'main' }, features: ['memory', 'quests'],
        tables: [{ name: 'alpha', columns: 'player VARCHAR(255) PRIMARY KEY, value INTEGER' }, { name: 'beta', columns: 'player VARCHAR(255) PRIMARY KEY, value VARCHAR(255)' }] } };
    const reordered: DialogueIR = { ...graph, variables: [...graph.variables!].reverse(),
      persistence: { ...graph.persistence!, features: [...graph.persistence!.features].reverse(), tables: [...graph.persistence!.tables].reverse() } };
    assert.equal(matchProjectProjection(graph, reordered).size, 2);
    const changes: DialogueIR[] = [
      { ...reordered, variables: [{ name: 'alpha', scope: 'module', value: 1 }, graph.variables![1]] },
      { ...reordered, persistence: { ...graph.persistence!, scope: { projectId: 'other', moduleId: 'main' } } },
      { ...reordered, persistence: { ...graph.persistence!, features: ['memory'] } },
      { ...reordered, persistence: { ...graph.persistence!, tables: [{ ...graph.persistence!.tables[0], columns: 'player VARCHAR(255) PRIMARY KEY, value BOOLEAN' }, graph.persistence!.tables[1]] } },
    ];
    for (const changed of changes) assert.throws(() => matchProjectProjection(graph, changed), /PROJECT_PROJECTION_SEMANTIC_MISMATCH/);
  });

  it('reuses a checked cache without allocating IDs, retaining layout separately from business semantics', () => {
    const allocate = ids(), first = projectFromDialogue(ir, targets, allocate), dialogueId = first.semantics.dialogues[0].id;
    const initial = projectBlocklyProjection(Blockly, first, dialogueId, allocate);
    assert.equal(initial.editable, true);
    const cached = structuredClone(initial.project);
    const state = cached.presentation.workspaces[dialogueId] as any;
    state.blocks.blocks[0].x = 123; state.blocks.blocks[0].y = 456;
    const checked = projectBlocklyProjection(Blockly, cached, dialogueId, () => { throw new Error('Checked cache must not allocate'); });
    assert.equal(checked.project, cached); assert.deepEqual(checked.state, state); assert.notEqual(checked.state, state);
    assert.deepEqual(checked.diagnostics, []); assert.equal(checked.editable, true);
  });

  it('propagates unknown dialogue errors and regenerates invalid caches without substituting business data', () => {
    const allocate = ids(), project = projectFromDialogue(ir, targets, allocate), dialogueId = project.semantics.dialogues[0].id;
    assert.throws(() => projectBlocklyProjection(Blockly, project, 'unknown', allocate), /WORKSPACE_UNKNOWN_DIALOGUE/);
    const unsupported = { ...project, presentation: { ...project.presentation, workspaces: { [dialogueId]: { unknownSerializer: true } } } };
    const result = projectBlocklyProjection(Blockly, unsupported, dialogueId, allocate);
    assert.equal(result.editable, true); assert.equal(projectSemanticSnapshot(result.project), projectSemanticSnapshot(project));
    assert.equal(result.state.unknownSerializer, undefined);
  });

  it('retains disabled business nodes, choices and disconnected raw drafts in read-only views', () => {
    const allocate = ids(), project = projectFromDialogue({ ...ir, nodes: [node('root', 'Hello', [{ label: 'Go', target: 'leaf' }, { label: 'Alternative', target: 'leaf' }]), ir.nodes[1]] }, targets, allocate), dialogueId = project.semantics.dialogues[0].id;
    const root = project.semantics.nodes[0];
    const cases: NpcProject[] = [
      { ...project, semantics: { ...project.semantics, nodes: [...project.semantics.nodes,
        { ...root, id: allocate(), enabled: false, choiceRefs: [], reactions: [] }] } },
      { ...project, semantics: { ...project.semantics, choices: project.semantics.choices.map((choice, index) => ({ ...choice, enabled: index !== 0 })) } },
      { ...project, semantics: { ...project.semantics, drafts: [{ id: allocate(), dialogueRef: dialogueId, profile: 'blockly-draft/v1',
        blockId: 'retained-raw-draft', definition: { type: 'npc_custom_hook', fields: { BODY: 'return dangerous_private_call()' }, enabled: false } }] } },
    ];
    for (const draft of cases) {
      assert.deepEqual(validateNpcProject(draft), []);
      const before = projectSemanticSnapshot(draft), result = projectBlocklyProjection(Blockly, draft, dialogueId, allocate);
      assert.equal(result.editable, false); assert.equal(result.project, draft);
      assert.equal(result.diagnostics[0].code, 'PROJECT_DRAFT_PROJECTION_UNAVAILABLE');
      assert.deepEqual(result.state.blocks.blocks, []); assert.equal(projectSemanticSnapshot(result.project), before);
    }
  });

  it('reconstructs an opaque workspace from exact source rather than stale cached hook fields', () => {
    const allocate = ids(), source = JSON.stringify({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Original opaque' },
      inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Raw' }, inputs: { ACTIONS: { block: { type: 'npc_custom_hook', data: JSON.stringify({ privateOpaque: 'must stay exact' }), fields: { NAME: 'rawHook', BODY: 'return private_call()' } } } } } } } }] } });
    const project = projectFromOpaqueSource(source, 'workspace', 'Opaque', targets, allocate, 'WORKSPACE_UNSUPPORTED_SEMANTICS');
    const dialogueId = project.semantics.dialogues[0].id;
    const result = projectBlocklyProjection(Blockly, project, dialogueId, allocate);
    assert.equal(result.editable, true); assert.deepEqual(result.project, { ...project, presentation: { ...project.presentation,
      workspaces: { ...project.presentation.workspaces, [dialogueId]: result.state } } });
    assert.notEqual(result.project, project);
    assert.equal(result.diagnostics[0].code, 'PROJECT_OPAQUE_SEMANTICS');
    assert.equal(project.preservation.originals[0].source, source);
    assert.match(JSON.stringify(result.state), /return private_call\(\)/);
    const cached = structuredClone(result.state); cached.blocks.blocks[0].x = 321; cached.blocks.blocks[0].y = -15;
    const withCache = { ...project, presentation: { ...project.presentation, workspaces: { [dialogueId]: cached } } };
    const matching = projectBlocklyProjection(Blockly, withCache, dialogueId, allocate);
    assert.equal(matching.editable, true); assert.deepEqual(matching.state, cached); assert.notEqual(matching.state, cached);
    const stale = structuredClone(cached); stale.blocks.blocks[0].fields.TEXT = 'Forbidden stale cache';
    const mismatched = projectBlocklyProjection(Blockly, { ...withCache, presentation: { ...withCache.presentation, workspaces: { [dialogueId]: stale } } }, dialogueId, allocate);
    assert.equal(mismatched.editable, true); assert.match(JSON.stringify(mismatched.state), /Original opaque/);
    assert.doesNotMatch(JSON.stringify(mismatched.state), /Forbidden stale cache/); assert.equal(mismatched.state.blocks.blocks[0].x, result.state.blocks.blocks[0].x);
    const hidden = structuredClone(cached); hidden.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.data = JSON.stringify({ privateOpaque: 'changed behind visible fields' });
    const hiddenResult = projectBlocklyProjection(Blockly, { ...withCache, presentation: { ...withCache.presentation, workspaces: { [dialogueId]: hidden } } }, dialogueId, allocate);
    assert.equal(hiddenResult.editable, true); assert.match(JSON.stringify(hiddenResult.state), /must stay exact/);
    assert.doesNotMatch(JSON.stringify(hiddenResult.state), /changed behind visible fields/);
    assert.equal(project.preservation.originals[0].source, source);
  });

  it('does not promote partial, non-workspace, invalid or unknown-block opaque sources into editable graphs', () => {
    const allocate = ids();
    const projects = [
      projectFromOpaqueSource('return private_call()', 'lua', 'Lua opaque', targets, allocate, 'LUA_UNSUPPORTED_SOURCE'),
      projectFromOpaqueSource('{not valid JSON', 'workspace', 'Invalid workspace', targets, allocate, 'WORKSPACE_INVALID_LEGACY'),
      projectFromOpaqueSource(JSON.stringify({ blocks: { languageVersion: 0, blocks: [{ type: 'unknown_block' }] } }), 'workspace', 'Unknown block', targets, allocate, 'WORKSPACE_INVALID_LEGACY'),
    ];
    const complete = projectFromOpaqueSource(JSON.stringify({ blocks: { languageVersion: 0, blocks: [] } }), 'workspace', 'Partial source', targets, allocate, 'WORKSPACE_UNSUPPORTED_SEMANTICS');
    projects.push({ ...complete, preservation: { ...complete.preservation, opaque: complete.preservation.opaque.map(unit => ({ ...unit, start: 1 })) } });
    projects.push({ ...complete, preservation: { ...complete.preservation, opaque: complete.preservation.opaque.map(unit => ({ ...unit, end: unit.end - 1 })) } });
    for (const project of projects) {
      const source = project.preservation.originals[0].source;
      const result = projectBlocklyProjection(Blockly, project, project.semantics.dialogues[0].id, allocate);
      assert.equal(result.editable, false); assert.equal(result.project, project); assert.ok(result.diagnostics.length);
      assert.deepEqual(result.state.blocks.blocks, []); assert.equal(result.project.preservation.originals[0].source, source);
    }
  });

  it('refuses generated markings that the real Blockly parser cannot represent without losing them', () => {
    const allocate = ids(), project = projectFromDialogue({ ...ir, nodes: [{ ...ir.nodes[0], marking: 'mission-state' }, ir.nodes[1]] }, targets, allocate);
    const dialogueId = project.semantics.dialogues[0].id, before = projectSemanticSnapshot(project);
    assert.match(compileProjectDialogue(project, dialogueId).lua!, /setEntryMarking\("mission-state"\)/);
    const result = projectBlocklyProjection(Blockly, project, dialogueId, allocate);
    assert.equal(result.editable, false); assert.equal(result.diagnostics[0].code, 'PROJECT_PROJECTION_UNREPRESENTED_SOURCE');
    assert.equal(result.project, project); assert.equal(projectSemanticSnapshot(result.project), before);
  });

  it('preserves valid native membership observations as editable typed conditions rather than opaque legacy expressions', () => {
    const allocate = ids(), membership: DialogueIR = { ...ir, nodes: [node('root', 'Hello', [{ label: 'Check', target: 'check' }]),
      { ...node('check', 'Checking'), condition: { kind: 'in-team', expected: true }, reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] },
      node('yes', 'Yes'), node('no', 'No')] };
    const project = projectFromDialogue(membership, targets, allocate), dialogueId = project.semantics.dialogues[0].id;
    assert.deepEqual(validateNpcProject(project), []); assert.ok(compileProjectDialogue(project, dialogueId).lua);
    const before = projectSemanticSnapshot(project), result = projectBlocklyProjection(Blockly, project, dialogueId, allocate);
    assert.equal(result.editable, true); assert.deepEqual(result.diagnostics, []);
    assert.equal(projectSemanticSnapshot(result.project), before);
    const restored = projectDialogueIR(result.project, dialogueId).ir!;
    assert.deepEqual(restored.nodes.find(row => row.condition)!.condition, { kind: 'in-team', expected: true });
  });

  it('refuses a host-altered opaque predicate instead of replacing a declared typed condition', () => {
    const allocate = ids(), predicate: DialogueIR = { ...ir, nodes: [node('root', 'Hello', [{ label: 'Check', target: 'check' }]),
      { ...node('check', 'Checking'), condition: { kind: 'constant', value: true }, reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] }, node('yes', 'Yes'), node('no', 'No')] };
    const project = projectFromDialogue(predicate, targets, allocate), dialogueId = project.semantics.dialogues[0].id, before = projectSemanticSnapshot(project);
    const original = Blockly.Block.prototype.getFieldValue;
    Blockly.Block.prototype.getFieldValue = function (name: string) {
      return this.type === 'npc_cond_custom' && name === 'EXPR' ? 'unowned_predicate()' : original.call(this, name);
    };
    try {
      const result = projectBlocklyProjection(Blockly, project, dialogueId, allocate);
      assert.equal(result.editable, false); assert.equal(result.diagnostics[0].code, 'PROJECT_PROJECTION_UNSUPPORTED_PROFILE');
      assert.equal(result.project, project); assert.equal(projectSemanticSnapshot(result.project), before);
    } finally { Blockly.Block.prototype.getFieldValue = original; }
  });

  it('refuses automatic Continue choices without authoring ownership rather than assigning arbitrary choice IDs', () => {
    const allocate = ids(), continuation: DialogueIR = { ...ir, nodes: [node('root', 'Hello', [{ label: 'Go', target: 'middle' }]),
      { ...node('middle', 'Next', [{ label: 'Continue', target: 'leaf' }]), menuKind: 'npc_say' }, node('leaf', 'Goodbye')] };
    const project = projectFromDialogue(continuation, targets, allocate), dialogueId = project.semantics.dialogues[0].id;
    const result = projectBlocklyProjection(Blockly, project, dialogueId, allocate);
    assert.equal(result.editable, false); assert.equal(result.diagnostics[0].code, 'PROJECT_PROJECTION_MISSING_ORIGIN');
    assert.equal(result.project, project); assert.equal(project.semantics.choices.length, 2);
  });

  it('retains variable and quest identities when regenerating namespace-qualified declarations', () => {
    const allocate = ids(), declared: DialogueIR = { ...ir, variables: [{ name: 'quantity', scope: 'module', value: 3 }] };
    const variableProject = projectFromDialogue(declared, targets, allocate), variableDialogue = variableProject.semantics.dialogues[0].id;
    const variables = projectBlocklyProjection(Blockly, variableProject, variableDialogue, allocate);
    assert.equal(variables.editable, true, JSON.stringify(variables.diagnostics));
    assert.equal(projectSemanticSnapshot(variables.project), projectSemanticSnapshot(variableProject));
    assert.equal(variables.project.preservation.migrations.at(-1).ids['variable:module:quantity'], variableProject.semantics.variables[0].id);
    const questIr: DialogueIR = { ...ir, persistence: { profile: 'hsqldb-world/v1', scope: { projectId: 'projection', moduleId: 'main' }, features: ['quests', 'quest-effects'], tables: [] },
      nodes: [node('root', 'Hello', [{ label: 'Go', target: 'start' }]), { ...node('start', 'Starting quest...'),
        action: { kind: 'quest-start', questId: 'delivery', step: 1 }, reactions: [{ code: 0, target: 'leaf' }] }, { ...node('leaf', 'Goodbye'), objectiveQuestId: 'delivery' }] };
    const questProject = projectFromDialogue(questIr, targets, allocate), questDialogue = questProject.semantics.dialogues[0].id;
    const quests = projectBlocklyProjection(Blockly, questProject, questDialogue, allocate);
    assert.equal(quests.editable, true, JSON.stringify(quests.diagnostics));
    assert.equal(projectSemanticSnapshot(quests.project), projectSemanticSnapshot(questProject));
    const identity = quests.project.preservation.migrations.at(-1).ids;
    assert.equal(identity['quest:delivery'], questProject.semantics.quests[0].id);
    assert.equal(identity.namespace, questProject.semantics.namespaces[0].id);
  });

  it('rejects a receipt allocator colliding with an existing business identity before publishing presentation', () => {
    const project = projectFromDialogue({ ...ir, nodes: [node('root', 'Hello')] }, targets, ids()), dialogueId = project.semantics.dialogues[0].id;
    const before = projectSemanticSnapshot(project), result = projectBlocklyProjection(Blockly, project, dialogueId, () => project.project.id);
    assert.equal(result.editable, false); assert.equal(result.diagnostics[0].code, 'PROJECT_PROJECTION_INVALID_REFERENCES');
    assert.equal(result.project, project); assert.equal(projectSemanticSnapshot(result.project), before);
    assert.deepEqual(project.presentation.workspaces, {});
  });

  it('preserves structured display observations and identities of both nodes owned by the same authoring block', () => {
    const allocate = ids(), displayIr: DialogueIR = { ...ir, persistence: { profile: 'hsqldb-world/v1',
      scope: { projectId: 'projection', moduleId: 'main' }, features: ['memory'], tables: [] }, nodes: [
      node('root', 'Hello', [{ label: 'Read', target: 'reader' }]), { ...node('reader', 'Reading value...'),
        display: { read: { kind: 'memory-number', key: 'visits', defaultValue: 0 }, transform: 'identity', target: 'message', text: 'Visits: %s', duration: 0 },
        reactions: [{ code: 0, target: 'message' }] }, node('message', 'Visits: %s')] };
    const project = projectFromDialogue(displayIr, targets, allocate), dialogueId = project.semantics.dialogues[0].id;
    const result = projectBlocklyProjection(Blockly, project, dialogueId, allocate);
    assert.equal(result.editable, true, JSON.stringify(result.diagnostics));
    assert.equal(projectSemanticSnapshot(result.project), projectSemanticSnapshot(project));
    const reader = project.semantics.nodes[1], message = project.semantics.nodes[2];
    assert.equal(result.project.presentation.bindings[reader.id], result.project.presentation.bindings[message.id]);
    assert.ok(result.project.presentation.bindings[reader.id]);
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(result.state, workspace);
      assert.equal(workspace.getBlocksByType('npc_say_value', false).length, 1);
    } finally { workspace.dispose(); }
  });
});
