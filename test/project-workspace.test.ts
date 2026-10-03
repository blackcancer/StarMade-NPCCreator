import assert from 'node:assert/strict';
import Blockly from 'blockly';
// @ts-expect-error First-party browser JavaScript is bundled with the browser application.
import { registerAllBlocks } from '../ui/src/blocks/index.js';
// @ts-expect-error First-party browser JavaScript is bundled with the browser application.
import { examples } from '../ui/src/examples/index.js';
// @ts-expect-error First-party browser JavaScript is bundled with the browser application.
import { importProjectWorkspace, originalProjectWorkspace, captureProjectWorkspace, verifiedProjectWorkspace } from '../ui/src/projectWorkspace.js';
import { compileProjectDialogue, loadNpcProject, serializeNpcProject, projectSemanticSnapshot, projectFromDialogue } from '../src/project/NpcProject.js';
import type { NpcProject, ProjectTargets } from '../src/project/ProjectTypes.js';
import type { DialogueDiagnostic } from '../src/core/DialogueIR.js';

registerAllBlocks(Blockly);
const targets: ProjectTargets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
const allocator = () => { let next = 0; return () => 'business-' + ++next; };
const root = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Hello', PROJECT_ID: 'old_project', MODULE_ID: 'old_module' },
  inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Next' },
    inputs: { ACTIONS: { block: { type: 'npc_say', fields: { TEXT: 'Bye' } } } } } } } }] } };
interface Migration { project: NpcProject; supported: boolean; diagnostics: readonly DialogueDiagnostic[] }
interface VisualBlock {
  type: string; id?: string; x?: number; y?: number; collapsed?: boolean; enabled?: boolean;
  fields: Record<string, string>;
  inputs?: Record<string, { block: VisualBlock }>;
}
interface VisualWorkspace { blocks: { languageVersion: number; blocks: VisualBlock[] } }

describe('Business project legacy workspace boundary', () => {
  for (const [name, source] of Object.entries(examples)) it(`retains the actual ${name} original and declares its supported boundary`, () => {
    const original = JSON.stringify(source, null, 2), result: Migration = importProjectWorkspace(Blockly, original, name, targets, allocator());
    const supported = ['welcome_kiosk', 'toll_booth', 'crew_recruiter'].includes(name);
    assert.equal(result.supported, supported, JSON.stringify(result.diagnostics));
    assert.equal(originalProjectWorkspace(result.project), original);
    const loaded = loadNpcProject(serializeNpcProject(result.project)); assert.ok(loaded.project); assert.deepEqual(loaded.diagnostics, []);
    const dialogue = loaded.project.semantics.dialogues[0], compiled = compileProjectDialogue(loaded.project, dialogue.id);
    assert.equal(compiled.lua !== null, supported);
    if (!supported) assert.ok(compiled.diagnostics.some(issue => issue.code === 'PROJECT_OPAQUE_SEMANTICS'));
    assert.equal(JSON.stringify(source, null, 2), original);
    const repeat: Migration = importProjectWorkspace(Blockly, original, 'Other name', targets, () => { throw new Error('Must reuse migration'); }, result.project);
    assert.deepEqual(repeat.project, result.project);
    assert.equal(repeat.supported, supported);
  });

  it('allocates presentation IDs before loading and keeps business identity through layout and label edits', () => {
    const next = allocator(), original = JSON.stringify(root), initial: Migration = importProjectWorkspace(Blockly, original, 'Original', targets, next);
    assert.equal(initial.supported, true, JSON.stringify(initial.diagnostics));
    const dialogue = initial.project.semantics.dialogues[0], workspace = structuredClone(initial.project.presentation.workspaces[dialogue.id]);
    const blocks = workspace.blocks as unknown as { blocks: { id: string; x?: number; y?: number; collapsed?: boolean; fields: { TEXT: string } }[] };
    assert.ok(blocks.blocks[0].id); blocks.blocks[0].x = 100; blocks.blocks[0].y = 200; blocks.blocks[0].collapsed = true;
    const moved: Migration = importProjectWorkspace(Blockly, JSON.stringify(workspace), 'Original', targets, next, initial.project);
    assert.equal(moved.supported, true, JSON.stringify(moved.diagnostics));
    assert.equal(moved.project.project.id, initial.project.project.id);
    assert.equal(moved.project.semantics.dialogues[0].id, dialogue.id);
    assert.deepEqual(moved.project.semantics.nodes.map(item => item.id), initial.project.semantics.nodes.map(item => item.id));
    assert.deepEqual(moved.project.semantics.choices.map(item => item.id), initial.project.semantics.choices.map(item => item.id));
    assert.equal(projectSemanticSnapshot(moved.project), projectSemanticSnapshot(initial.project));
    blocks.blocks[0].fields.TEXT = 'Edited greeting';
    const edited: Migration = importProjectWorkspace(Blockly, JSON.stringify(workspace), 'Renamed', targets, next, moved.project);
    assert.equal(edited.supported, true, JSON.stringify(edited.diagnostics));
    assert.deepEqual(edited.project.semantics.namespaces, initial.project.semantics.namespaces);
    assert.equal(edited.project.semantics.nodes[0].id, initial.project.semantics.nodes[0].id);
    assert.notEqual(projectSemanticSnapshot(edited.project), projectSemanticSnapshot(initial.project));
  });

  it('preserves malformed/unknown workspace bytes instead of silently manufacturing a runnable project', () => {
    for (const original of ['{', 'null', '{"blocks":{"languageVersion":123,"blocks":[]}}', '{"future":{"source":"private original"}}']) {
      const result: Migration = importProjectWorkspace(Blockly, original, 'Draft', targets, allocator());
      assert.equal(result.supported, false); assert.equal(originalProjectWorkspace(result.project), original);
      assert.ok(result.diagnostics.length); assert.equal(compileProjectDialogue(result.project, result.project.semantics.dialogues[0].id).lua, null);
    }
    const malformed = importProjectWorkspace(Blockly, '{', 'Draft', targets, allocator());
    assert.throws(() => originalProjectWorkspace({ ...malformed.project, preservation: { originals: [], opaque: [], migrations: [] } }), /PROJECT_NO_LEGACY_WORKSPACE/);
    const multiple = { ...malformed.project, semantics: { ...malformed.project.semantics,
      dialogues: [...malformed.project.semantics.dialogues, { ...malformed.project.semantics.dialogues[0], id: 'second' }] } };
    assert.throws(() => importProjectWorkspace(Blockly, JSON.stringify(root), 'Draft', targets, allocator(), multiple), /WORKSPACE_DIALOGUE_SELECTION_REQUIRED/);
  });

  it('preserves every unrelated project collection when an explicitly selected dialogue is migrated', () => {
    const next = allocator(), initial: Migration = importProjectWorkspace(Blockly, JSON.stringify(root), 'First', targets, next);
    const selected = initial.project.semantics.dialogues[0], namespace = initial.project.semantics.namespaces[0];
    assert.ok(namespace, 'even unused explicit progression scope belongs to business data');
    const otherDialogue = { ...selected, id: 'other-dialogue', name: 'Commander', npcRef: 'other-npc', rootNodeRef: 'other-node' };
    const otherNpc = { id: 'other-npc', name: 'Commander', dialogueRefs: ['other-dialogue'] };
    const project: NpcProject = { ...initial.project, semantics: { ...initial.project.semantics,
      npcs: [...initial.project.semantics.npcs, otherNpc], dialogues: [...initial.project.semantics.dialogues, otherDialogue],
      nodes: [...initial.project.semantics.nodes, { ...initial.project.semantics.nodes[0], id: 'other-node', dialogueRef: 'other-dialogue', textRef: 'other-text', choiceRefs: [], entry: {} }],
      texts: [...initial.project.semantics.texts, { id: 'other-text', key: 'commander.text', values: { en: 'Other dialogue unchanged' }, placeholders: [] }],
      quests: [{ id: 'future-quest', name: 'Future quest', profile: 'future/v2', namespaceRef: namespace.id,
        storageKey: 'existing_quest', stages: [], stageRefs: [], definition: { rewards: 'not yet implemented' } }],
      modules: [{ id: 'module', name: 'Future module', version: 'fixed-1', profile: 'future/v2', definition: { source: 'kept' } }],
      scenarios: [{ id: 'scenario', name: 'Future scenario', version: 1, dialogueRef: 'other-dialogue', seed: 3,
        clock: 0, actors: { player: 'second-client' }, steps: [], ports: {}, customStubs: {}, expected: [] }],
      resources: [{ id: 'resource', path: 'private/catalog.json', bytes: 3, sha256: '0'.repeat(64), private: true }],
      catalogs: [{ id: 'catalog', name: 'Private catalogue', target: '0.304.7', version: 'saved', resourceRef: 'resource', provenance: 'local fixture' }],
    } };
    const workspace = JSON.parse(JSON.stringify(initial.project.presentation.workspaces[selected.id]));
    workspace.blocks.blocks[0].fields.TEXT = 'New greeting';
    for (const original of [JSON.stringify(workspace), '{']) {
      const result: Migration = importProjectWorkspace(Blockly, original, 'Edited', targets, next, project, selected.id);
      assert.equal(result.project.project.id, project.project.id);
      assert.deepEqual(result.project.semantics.npcs, project.semantics.npcs);
      assert.deepEqual(result.project.semantics.dialogues.find(item => item.id === 'other-dialogue'), otherDialogue);
      assert.deepEqual(result.project.semantics.nodes.find(item => item.id === 'other-node'), project.semantics.nodes.find(item => item.id === 'other-node'));
      for (const collection of ['quests', 'modules', 'scenarios', 'resources', 'catalogs'] as const) assert.deepEqual(result.project.semantics[collection], project.semantics[collection]);
      assert.deepEqual(result.project.semantics.namespaces, project.semantics.namespaces);
      assert.ok(result.project.preservation.originals.some(item => item.source === original));
      assert.equal(result.project.preservation.originals[0].source, project.preservation.originals[0].source);
      const loaded = loadNpcProject(serializeNpcProject(result.project)); assert.ok(loaded.project); assert.deepEqual(loaded.diagnostics, []);
      assert.match(compileProjectDialogue(loaded.project, 'other-dialogue').lua!, /Other dialogue unchanged/);
    }
    assert.throws(() => importProjectWorkspace(Blockly, JSON.stringify(root), 'Edited', targets, next, project, 'missing'), /WORKSPACE_UNKNOWN_DIALOGUE/);
  });

  it('does not silently reset progression or reassign added business IDs during subsequent edits', () => {
    const next = allocator(), initial: Migration = importProjectWorkspace(Blockly, JSON.stringify(root), 'First', targets, next);
    const dialogue = initial.project.semantics.dialogues[0];
    const workspace = JSON.parse(JSON.stringify(initial.project.presentation.workspaces[dialogue.id]));
    const originalChoice = workspace.blocks.blocks[0].inputs.CHOICES.block;
    originalChoice.next = { block: { type: 'npc_choice', fields: { LABEL: 'Added' },
      inputs: { ACTIONS: { block: { type: 'npc_say', fields: { TEXT: 'New leaf' } } } } } };
    const added: Migration = importProjectWorkspace(Blockly, JSON.stringify(workspace), 'First', targets, next, initial.project);
    assert.equal(added.supported, true, JSON.stringify(added.diagnostics));
    const latestWorkspace = JSON.parse(JSON.stringify(added.project.presentation.workspaces[dialogue.id]));
    latestWorkspace.blocks.blocks[0].x = 500;
    const moved: Migration = importProjectWorkspace(Blockly, JSON.stringify(latestWorkspace), 'First', targets, next, added.project);
    assert.equal(moved.supported, true, JSON.stringify(moved.diagnostics));
    assert.equal(projectSemanticSnapshot(moved.project), projectSemanticSnapshot(added.project));
    latestWorkspace.blocks.blocks[0].fields.PROJECT_ID = 'new_progression';
    const changed: Migration = importProjectWorkspace(Blockly, JSON.stringify(latestWorkspace), 'First', targets, next, moved.project);
    assert.equal(changed.supported, false); assert.ok(changed.diagnostics.some(issue => issue.code === 'WORKSPACE_PERSISTENCE_SCOPE_CHANGED'));
    assert.deepEqual(changed.project.semantics.namespaces, moved.project.semantics.namespaces);
    assert.equal(changed.project.project.id, moved.project.project.id);
    assert.ok(changed.project.preservation.originals.some(item => item.source === JSON.stringify(latestWorkspace)));
  });

  it('keeps disabled and detached drafts semantic, with stable IDs and layout-independent snapshots', () => {
    const next = allocator(), source: VisualWorkspace = structuredClone(root);
    const disabled = source.blocks.blocks[0].inputs!.CHOICES.block;
    disabled.enabled = false;
    source.blocks.blocks.push({ type: 'npc_say', fields: { TEXT: 'Detached authored text' }, x: 10, y: 20 });
    const initial: Migration = importProjectWorkspace(Blockly, JSON.stringify(source), 'Drafts', targets, next);
    assert.equal(initial.supported, true, JSON.stringify(initial.diagnostics));
    assert.ok(initial.project.semantics.drafts.length >= 3);
    assert.ok(initial.project.semantics.drafts.some(item => item.definition.inheritedDisabled === true));
    assert.ok(initial.project.semantics.drafts.some(item => (item.definition.fields as { TEXT?: string })?.TEXT === 'Detached authored text'));
    assert.doesNotMatch(compileProjectDialogue(initial.project, initial.project.semantics.dialogues[0].id).lua!, /Detached authored text|Bye/);
    const dialogueId = initial.project.semantics.dialogues[0].id;
    const state: VisualWorkspace = JSON.parse(JSON.stringify(initial.project.presentation.workspaces[dialogueId]));
    state.blocks.blocks[1].x = 800; state.blocks.blocks[1].y = 900; state.blocks.blocks[1].collapsed = true;
    const moved: Migration = captureProjectWorkspace(Blockly, JSON.stringify(state), 'Drafts', targets, next, initial.project, dialogueId);
    assert.equal(moved.supported, true, JSON.stringify(moved.diagnostics));
    assert.equal(projectSemanticSnapshot(moved.project), projectSemanticSnapshot(initial.project));
    assert.deepEqual(moved.project.semantics.drafts.map(item => item.id), initial.project.semantics.drafts.map(item => item.id));
    state.blocks.blocks[1].fields.TEXT = 'Edited detached text';
    const edited: Migration = captureProjectWorkspace(Blockly, JSON.stringify(state), 'Drafts', targets, next, moved.project, dialogueId);
    assert.notEqual(projectSemanticSnapshot(edited.project), projectSemanticSnapshot(initial.project));
    assert.equal(originalProjectWorkspace(edited.project), JSON.stringify(source));
  });

  it('bounds edit receipts without treating an earlier source match as an undo or dropping translations', () => {
    const next = allocator(), initial: Migration = importProjectWorkspace(Blockly, JSON.stringify(root), 'First', targets, next);
    const dialogueId = initial.project.semantics.dialogues[0].id;
    let project: NpcProject = { ...initial.project, semantics: { ...initial.project.semantics,
      texts: initial.project.semantics.texts.map(text => ({ ...text, values: { ...text.values, fr: 'Traduction conservée' } })) } };
    const state = JSON.parse(JSON.stringify(initial.project.presentation.workspaces[dialogueId]));
    for (let i = 0; i < 30; i++) {
      state.blocks.blocks[0].fields.TEXT = i % 2 === 0 ? 'First edited text' : 'Other edited text';
      const result: Migration = captureProjectWorkspace(Blockly, JSON.stringify(state), 'First', targets, next, project, dialogueId);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics)); project = result.project;
      const rootNode = project.semantics.nodes.find(node => node.id === project.semantics.dialogues[0].rootNodeRef)!;
      assert.equal(project.semantics.texts.find(text => text.id === rootNode.textRef)!.values.en, state.blocks.blocks[0].fields.TEXT);
      assert.ok(project.semantics.texts.every(text => text.values.fr === 'Traduction conservée'));
      assert.equal(project.preservation.originals.length, 2);
      assert.equal(project.preservation.migrations.length, 2);
    }
    assert.equal(originalProjectWorkspace(project), JSON.stringify(root));
    assert.throws(() => captureProjectWorkspace(Blockly, '{}', 'First', targets, next), /WORKSPACE_PROJECT_REQUIRED/);
  });

  it('verifies actual cached semantics before exposing a project view, never mutating authoritative data', () => {
    const initial: Migration = importProjectWorkspace(Blockly, JSON.stringify(root), 'First', targets, allocator());
    const project = initial.project, dialogueId = project.semantics.dialogues[0].id, before = serializeNpcProject(project);
    const view = verifiedProjectWorkspace(Blockly, project, dialogueId);
    assert.deepEqual(view, project.presentation.workspaces[dialogueId]);
    (view as VisualWorkspace).blocks.blocks[0].fields.TEXT = 'Uncommitted view';
    assert.equal(serializeNpcProject(project), before);
    const changed: NpcProject = { ...project, semantics: { ...project.semantics,
      texts: project.semantics.texts.map(text => ({ ...text, values: { en: 'Authoritative edit from API' } })) } };
    assert.throws(() => verifiedProjectWorkspace(Blockly, changed, dialogueId), /WORKSPACE_STALE_PRESENTATION/);
    assert.throws(() => verifiedProjectWorkspace(Blockly, project, 'missing'), /WORKSPACE_UNKNOWN_DIALOGUE/);
    assert.throws(() => verifiedProjectWorkspace(Blockly, { ...project, presentation: { ...project.presentation, workspaces: {} } }, dialogueId), /WORKSPACE_PROJECT_PROJECTION_UNAVAILABLE/);
    const raw: Migration = importProjectWorkspace(Blockly, JSON.stringify(examples.guild_faction_hub), 'Raw', targets, allocator());
    assert.throws(() => verifiedProjectWorkspace(Blockly, raw.project, raw.project.semantics.dialogues[0].id), /WORKSPACE_STALE_PRESENTATION/);
    assert.equal(serializeNpcProject(project), before);
  });

  it('keeps opaque business identity and bounded edit receipts while retaining the imported original', () => {
    const next = allocator(), original = JSON.stringify(examples.guild_faction_hub);
    const initial: Migration = importProjectWorkspace(Blockly, original, 'Opaque', targets, next);
    assert.equal(initial.supported, false);
    const dialogueId = initial.project.semantics.dialogues[0].id;
    const nodeId = initial.project.semantics.nodes[0].id, opaqueId = initial.project.semantics.nodes[0].opaqueRef;
    let project = initial.project;
    for (let i = 0; i < 25; i++) {
      const source = JSON.parse(JSON.stringify(project.presentation.workspaces[dialogueId]));
      source.blocks.blocks[0].fields.TEXT_THEN = 'Opaque greeting ' + i;
      const edited: Migration = captureProjectWorkspace(Blockly, JSON.stringify(source), 'Opaque', targets, next, project, dialogueId);
      project = edited.project;
      assert.equal(edited.supported, false);
      assert.equal(project.semantics.nodes[0].id, nodeId); assert.equal(project.semantics.nodes[0].opaqueRef, opaqueId);
      assert.equal(project.preservation.originals.length, 2); assert.equal(project.preservation.opaque.length, 1);
      assert.match(project.preservation.originals.at(-1)!.source, new RegExp('Opaque greeting ' + i));
      assert.deepEqual(loadNpcProject(serializeNpcProject(project)).diagnostics, []);
      assert.equal(compileProjectDialogue(project, dialogueId).lua, null);
    }
    assert.equal(originalProjectWorkspace(project), original);
  });

  it('retains declared variables, active references and connected drafts without conflating names with immutable symbols', () => {
    const allocate = allocator(), state = { blocks: { languageVersion: 0, blocks: [
      { type: 'npc_lua_var', fields: { NAME: 'quantity', MODE: 'number', VALUE: '3' } },
      { type: 'npc_var_ref', fields: { NAME: 'quantity' } },
      { type: 'npc_greeting', fields: { TEXT: 'Welcome', PROJECT_ID: 'bindings', MODULE_ID: 'main' }, inputs: {
        CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Give' }, inputs: { ACTIONS: { block: {
          type: 'npc_give_type', fields: { TYPE_ID: '424', COUNT: '1' }, inputs: { COUNT_VAR: { block: { type: 'npc_var_ref', fields: { NAME: 'quantity' } } },
            GIVEN: { block: { type: 'npc_say', fields: { TEXT: 'Done' } } } },
        } } } } },
      } },
      { type: 'npc_choice', fields: { LABEL: 'Detached' }, inputs: { ACTIONS: { block: { type: 'npc_say', fields: { TEXT: 'Detached action' }, next: {
        block: { type: 'npc_say', fields: { TEXT: 'Detached next' } },
      } } } } },
    ] } };
    const migrated: Migration = importProjectWorkspace(Blockly, JSON.stringify(state), 'Bindings', targets, allocate);
    assert.equal(migrated.supported, true, JSON.stringify(migrated.diagnostics));
    const project = migrated.project, dialogue = project.semantics.dialogues[0], variable = project.semantics.variables[0];
    assert.equal(variable.symbol, 'quantity');
    assert.equal(project.semantics.drafts.filter(draft => draft.definition.type === 'npc_var_ref').length, 1, 'only the detached reference belongs to drafts');
    const connected = project.semantics.drafts.find(draft => draft.definition.type === 'npc_choice')!;
    assert.equal(typeof (connected.definition.connections as Record<string, unknown>).ACTIONS, 'string');
    assert.ok(project.semantics.drafts.some(draft => typeof draft.definition.next === 'string'));
    const renamed = { ...project, semantics: { ...project.semantics,
      variables: project.semantics.variables.map(item => ({ ...item, name: 'Display quantity' })) } };
    const result: Migration = captureProjectWorkspace(Blockly, JSON.stringify(project.presentation.workspaces[dialogue.id]), 'Bindings', targets, allocate, renamed);
    assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
    assert.deepEqual(result.project.semantics.variables, renamed.semantics.variables);
    assert.match(compileProjectDialogue(result.project, dialogue.id).lua!, /quantity = 3/);
    const added = structuredClone(result.project.presentation.workspaces[dialogue.id]);
    added.blocks.blocks.push({ type: 'npc_lua_var', fields: { NAME: 'newQuantity', MODE: 'number', VALUE: '2' } },
      { type: 'npc_choice', fields: { LABEL: 'Unconnected draft' } });
    const newVariable: Migration = captureProjectWorkspace(Blockly, JSON.stringify(added), 'Bindings', targets, allocate, result.project);
    assert.equal(newVariable.supported, true, JSON.stringify(newVariable.diagnostics));
    assert.ok(newVariable.project.semantics.variables.some(item => item.name === 'newQuantity' && item.symbol === 'newQuantity'));
    assert.ok(newVariable.project.semantics.drafts.some(draft => draft.definition.type === 'npc_choice'
      && (draft.definition.fields as Record<string, string>).LABEL === 'Unconnected draft'
      && (draft.definition.connections as Record<string, unknown>).ACTIONS === null));
  });

  it('never assigns a persistence namespace implicitly when editing an API-owned unscoped dialogue', () => {
    const allocate = allocator(), project = projectFromDialogue({ version: 1, name: 'Unscoped', root: 'root', nodes: [
      { id: 'root', kind: 'text', text: 'Keep scope empty', duration: 0, choices: [] },
    ] }, targets, allocate), dialogueId = project.semantics.dialogues[0].id;
    assert.equal(project.semantics.dialogues[0].namespaceRef, null);
    const plain: Migration = captureProjectWorkspace(Blockly, JSON.stringify(root), 'Unscoped', targets, allocate, project, dialogueId);
    assert.equal(plain.supported, true, JSON.stringify(plain.diagnostics)); assert.deepEqual(plain.project.semantics.namespaces, []);
    const scoped: Migration = captureProjectWorkspace(Blockly, JSON.stringify(examples.toll_booth), 'Unscoped', targets, allocate, plain.project, dialogueId);
    assert.equal(scoped.supported, false); assert.ok(scoped.diagnostics.some(issue => issue.code === 'UNSUPPORTED_ADAPTER_FEATURE' && issue.property === 'persistence'));
    assert.equal(scoped.project.semantics.dialogues[0].namespaceRef, null); assert.deepEqual(scoped.project.semantics.namespaces, []);
    assert.equal(scoped.project.preservation.originals[0].source, project.preservation.originals[0].source);
    assert.equal(scoped.project.preservation.originals.at(-1)!.source, JSON.stringify(examples.toll_booth));
  });

  it('retains malformed original bytes even when a caller allocator fails with an untyped host value', () => {
    const allocate = allocator(); let fail = true;
    const result: Migration = importProjectWorkspace(Blockly, JSON.stringify(root), 'Host failure', targets, () => {
      if (fail) { fail = false; throw 12; } return allocate();
    });
    assert.equal(result.supported, false); assert.equal(result.diagnostics[0].code, 'WORKSPACE_INVALID_LEGACY');
    assert.equal(originalProjectWorkspace(result.project), JSON.stringify(root));
    assert.deepEqual(loadNpcProject(serializeNpcProject(result.project)).diagnostics, []);
  });

  it('refuses duplicate caller identities rather than admitting a partially migrated typed graph', () => {
    let next = 0;
    const result: Migration = importProjectWorkspace(Blockly, JSON.stringify(root), 'Collision', targets, () => ++next < 15 ? 'collision' : 'safe-' + next);
    assert.equal(result.supported, false); assert.ok(result.diagnostics.length);
    assert.equal(originalProjectWorkspace(result.project), JSON.stringify(root));
    assert.equal(compileProjectDialogue(result.project, result.project.semantics.dialogues[0].id).lua, null);
  });

  it('preserves opaque receipts that do not belong to the selected dialogue replacement', () => {
    const allocate = allocator(), initial: Migration = importProjectWorkspace(Blockly, JSON.stringify(root), 'Owned', targets, allocate);
    const project = initial.project, originalRef = project.preservation.originals[0].id;
    const receipt = { id: allocate(), originalRef, code: 'RETAINED_IMPORT_NOTE', start: 0, end: 1, ownerRef: null };
    const annotated = { ...project, preservation: { ...project.preservation, opaque: [receipt] } };
    const state = structuredClone(project.presentation.workspaces[project.semantics.dialogues[0].id]); state.blocks.blocks[0].fields.TEXT = 'New owned text';
    const changed: Migration = captureProjectWorkspace(Blockly, JSON.stringify(state), 'Owned', targets, allocate, annotated);
    assert.equal(changed.supported, true, JSON.stringify(changed.diagnostics));
    assert.deepEqual(changed.project.preservation.opaque, [receipt]); assert.deepEqual(loadNpcProject(serializeNpcProject(changed.project)).diagnostics, []);
    assert.equal(originalProjectWorkspace(changed.project), JSON.stringify(root));
  });

  it('does not certify a typed migration while preserved unrelated references remain invalid', () => {
    const allocate = allocator(), initial: Migration = importProjectWorkspace(Blockly, JSON.stringify(root), 'Draft', targets, allocate);
    const project = { ...initial.project, presentation: { ...initial.project.presentation,
      bindings: { ...initial.project.presentation.bindings, 'missing-business-entity': 'retained-block-id' } } };
    assert.ok(loadNpcProject(serializeNpcProject(project)).diagnostics.length);
    const state = structuredClone(project.presentation.workspaces[project.semantics.dialogues[0].id]); state.blocks.blocks[0].fields.TEXT = 'Edited invalid project';
    const result: Migration = captureProjectWorkspace(Blockly, JSON.stringify(state), 'Draft', targets, allocate, project);
    assert.equal(result.supported, false); assert.equal(result.diagnostics[0].code, 'WORKSPACE_PROJECT_MIGRATION_FAILED');
    assert.equal(result.project.presentation.bindings['missing-business-entity'], 'retained-block-id');
    assert.equal(result.project.project.id, project.project.id); assert.equal(result.project.semantics.dialogues[0].id, project.semantics.dialogues[0].id);
    assert.equal(originalProjectWorkspace(result.project), JSON.stringify(root));
    assert.ok(result.project.preservation.originals.some(item => item.source === JSON.stringify(state)));
    assert.ok(loadNpcProject(serializeNpcProject(result.project)).diagnostics.length);
    assert.equal(compileProjectDialogue(result.project, project.semantics.dialogues[0].id).lua, null);
  });

  it('preserves the live Blockly event context through real successful and failing staging loads', () => {
    const previousGroup = Blockly.Events.getGroup(), recordUndo = Blockly.Events.getRecordUndo(), enabled = Blockly.Events.isEnabled();
    try {
      Blockly.Events.setGroup('live-project-edit-group');
      const malformed = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { PROJECT_ID: 'group_test', MODULE_ID: 'main' },
        inputs: { CHOICES: { block: { type: 'npc_choice', inputs: { ACTIONS: { block: { type: 'npc_give_type', next: { block: { type: 'npc_say' } } } } } } } },
      }] } };
      for (const [state, supported] of [[root, true], [malformed, false]] as const) {
        const result: Migration = importProjectWorkspace(Blockly, JSON.stringify(state), 'Staging', targets, allocator());
        assert.equal(result.supported, supported); assert.equal(originalProjectWorkspace(result.project), JSON.stringify(state));
        assert.equal(Blockly.Events.getGroup(), 'live-project-edit-group');
        assert.equal(Blockly.Events.getRecordUndo(), recordUndo); assert.equal(Blockly.Events.isEnabled(), enabled);
      }
    } finally { Blockly.Events.setGroup(previousGroup); }
  });

  it('retains the explicitly validated namespace before unsupported native compilation, then permits safe repair', () => {
    const allocate = allocator(), state = structuredClone(root);
    state.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS = { block: { type: 'npc_call_tutorial', fields: { NAME: 'unqualified' } } };
    const raw = JSON.stringify(state), initial: Migration = importProjectWorkspace(Blockly, raw, 'Unsupported tutorial', targets, allocate);
    assert.equal(initial.supported, false);
    assert.ok(initial.diagnostics.some(issue => issue.code === 'UNSUPPORTED_NATIVE_TUTORIAL'));
    const dialogueId = initial.project.semantics.dialogues[0].id, namespace = initial.project.semantics.namespaces[0];
    assert.ok(namespace); assert.equal(namespace.projectId, 'old_project'); assert.equal(namespace.moduleId, 'old_module');
    assert.equal(initial.project.semantics.dialogues[0].namespaceRef, namespace.id);
    const disabled = structuredClone(initial.project.presentation.workspaces[dialogueId]);
    disabled.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.enabled = false;
    const repaired: Migration = captureProjectWorkspace(Blockly, JSON.stringify(disabled), 'Unsupported tutorial', targets, allocate, initial.project, dialogueId);
    assert.deepEqual(repaired.project.semantics.namespaces, initial.project.semantics.namespaces);
    assert.equal(repaired.project.semantics.dialogues[0].namespaceRef, namespace.id);
    assert.ok(repaired.project.preservation.originals.some(original => original.source === raw));
  });
});
