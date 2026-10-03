import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
// @ts-expect-error First-party browser modules are bundled with the browser application.
import { registerAllBlocks } from '../ui/src/blocks/index.js';
// @ts-expect-error First-party browser modules are bundled with the browser application.
import { importProjectWorkspace } from '../ui/src/projectWorkspace.js';
// @ts-expect-error First-party browser modules are bundled with the browser application.
import { createProjectEditor } from '../ui/src/projectEditor.js';
// @ts-expect-error First-party browser modules are bundled with the browser application.
import { createProjectStore } from '../ui/src/projectStore.js';
import { examples } from '../ui/src/examples/index.js';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { createNpcProject, projectFromDialogue, serializeNpcProject } from '../src/project/NpcProject.js';
import { projectFromOpaqueSource } from '../src/project/ProjectLuaImport.js';
import type { NpcProject, ProjectTargets } from '../src/project/ProjectTypes.js';
import type { ProjectCheckpoint, ProjectStore } from '../src/project/ProjectSession.js';

registerAllBlocks(Blockly);
const targets: ProjectTargets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
const ids = () => { let next = 0; return () => 'editor-' + ++next; };
const source = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Initial greeting', PROJECT_ID: 'original', MODULE_ID: 'dialogue' } }] } };
function setup(store: ProjectStore = createProjectStore(new IDBFactory()),
  manualCheckpoint?: (snapshot: { projectId: string; current: string }) => Promise<{ current: string; confirmed: boolean } | null>,
  saveNavigation?: (projectId: string, dialogueId: string | null) => Promise<unknown>) {
  const allocate = ids(), workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(source, workspace);
  const editor = createProjectEditor({ Blockly, workspace, store, targets, allocate, manualCheckpoint, saveNavigation });
  return { editor, workspace, store, allocate };
}
const greeting = (workspace: Blockly.Workspace) => workspace.getBlocksByType('npc_greeting', false)[0];

describe('Business-authoritative browser project controller', () => {
  it('serializes the entire project/navigation receipt so a delayed older selection cannot overwrite a newer one', async () => {
    const store = createProjectStore(new IDBFactory()), workspace = new Blockly.Workspace();
    const selections: string[] = []; let release: () => void;
    const editor = createProjectEditor({ Blockly, workspace, store, targets, allocate: ids(), saveNavigation: async (projectId, dialogueId) => {
      selections.push(dialogueId);
      if (selections.length === 1) await new Promise<void>(resolve => { release = resolve; });
      return store.remember(projectId, dialogueId);
    } });
    try {
      const project = campaignProjectFixture(); await editor.open(serializeNpcProject(project), 'dialogue-trader');
      const first = editor.save();
      while (selections.length === 0) await new Promise(resolve => setImmediate(resolve));
      await editor.select('dialogue-commander'); const second = editor.save();
      await new Promise(resolve => setImmediate(resolve));
      assert.deepEqual(selections, ['dialogue-trader']); assert.equal(editor.hasUnsavedWork(), true);
      release(); await Promise.all([first, second]);
      assert.deepEqual(selections, ['dialogue-trader', 'dialogue-commander']);
      assert.deepEqual(await store.navigation(), { projectId: project.project.id, dialogueId: 'dialogue-commander' });
      assert.equal(editor.dialogueId(), 'dialogue-commander'); assert.equal(editor.hasUnsavedWork(), false);
    } finally { workspace.dispose(); }
  });
  it('acknowledges navigation only after its commit and keeps navigation failures unsaved until retry', async () => {
    const store = createProjectStore(new IDBFactory());
    let release: () => void, calls = 0, fail = false;
    const { editor, workspace } = setup(store, undefined, async (projectId, dialogueId) => {
      calls++; assert.equal(projectId, editor.project().project.id); assert.equal(dialogueId, editor.dialogueId());
      if (calls === 1) await new Promise<void>(resolve => { release = resolve; });
      if (fail) throw new Error('NAVIGATION_COMMIT_FAILED');
    });
    try {
      await editor.adopt('Durable navigation'); const expected = editor.export();
      const saving = editor.save();
      while (calls === 0) await new Promise(resolve => setImmediate(resolve));
      assert.equal((await store.read(editor.project().project.id)).current, expected);
      assert.equal(editor.hasUnsavedWork(), true, 'a committed project is not a committed navigation receipt');
      release(); await saving; assert.equal(editor.hasUnsavedWork(), false);
      fail = true; await assert.rejects(editor.save(), /NAVIGATION_COMMIT_FAILED/);
      assert.equal(editor.hasUnsavedWork(), true); assert.equal(editor.export(), expected);
      fail = false; await editor.save(); assert.equal(editor.hasUnsavedWork(), false);
    } finally { workspace.dispose(); }
  });
  it('exposes safe pre-open state and refuses every project-only operation before admission', async () => {
    const { editor, workspace } = setup();
    try {
      assert.equal(editor.project(), null); assert.equal(editor.dialogueId(), null);
      assert.equal(editor.editable(), false); assert.deepEqual(editor.diagnostics(), []);
      assert.equal(editor.original(), null); assert.equal(editor.hasUnsavedWork(), false);
      editor.invalidate();
      assert.equal(await editor.undo(), false); assert.equal(await editor.redo(), false);
      for (const operation of [() => editor.export(), () => editor.capture('none'), () => editor.compile(),
        () => editor.compileLegacy(), () => editor.save(), () => editor.history()]) assert.throws(operation, /PROJECT_EDITOR_NO_PROJECT/);
      await assert.rejects(editor.select('none'), /PROJECT_EDITOR_NO_PROJECT/);
      const before = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
      assert.equal((await editor.adopt('Cancelled', () => false)).opened, false);
      assert.equal(editor.project(), null);
      assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(workspace)), before);
    } finally { workspace.dispose(); }
  });

  it('opens empty and opaque documents as read-only views without losing their originals', async () => {
    const { editor, workspace, allocate } = setup();
    try {
      const empty = createNpcProject('Empty', targets, allocate);
      assert.equal((await editor.open(serializeNpcProject(empty), null)).opened, true);
      assert.equal(editor.dialogueId(), null); assert.equal(editor.editable(), false);
      assert.equal(workspace.getAllBlocks(false).length, 0);
      assert.equal(editor.compile().lua, null);
      assert.throws(() => editor.capture('Empty'), /PROJECT_EDITOR_READ_ONLY_VIEW/);
      assert.throws(() => editor.compileLegacy(), /PROJECT_LEGACY_EXPORT_UNAVAILABLE/);
      await editor.select(null);
      const opaque = projectFromOpaqueSource('return unknown()', 'lua', 'Opaque', targets, allocate, 'LUA_UNSUPPORTED_TOP_LEVEL');
      const result = await editor.open(serializeNpcProject(opaque), opaque.semantics.dialogues[0].id);
      assert.equal(result.readOnly, true); assert.equal(editor.editable(), false);
      assert.match(editor.export(), /return unknown/);
      assert.throws(() => editor.capture('Opaque'), /PROJECT_EDITOR_READ_ONLY_VIEW/);
      assert.throws(() => editor.compileLegacy(), /PROJECT_LEGACY_EXPORT_UNAVAILABLE/);
      assert.equal(await editor.undo(), true); assert.equal(editor.dialogueId(), null);
      assert.equal(await editor.redo(), true); assert.equal(editor.dialogueId(), opaque.semantics.dialogues[0].id);
    } finally { workspace.dispose(); }
  });

  it('projects explicit selections and refuses changes to an existing persistent identity', async () => {
    const { editor, workspace, allocate } = setup();
    try {
      const first = projectFromDialogue({ version: 1, name: 'Selection', root: 'root', nodes: [
        { id: 'root', kind: 'text', text: 'Business greeting', duration: 0, choices: [] },
      ] }, targets, allocate);
      const second = projectFromDialogue({ version: 1, name: 'Other selection', root: 'root', nodes: [
        { id: 'root', kind: 'text', text: 'Second business greeting', duration: 0, choices: [] },
      ] }, targets, allocate);
      const project = { ...first, semantics: { ...first.semantics,
        npcs: [...first.semantics.npcs, ...second.semantics.npcs], dialogues: [...first.semantics.dialogues, ...second.semantics.dialogues],
        nodes: [...first.semantics.nodes, ...second.semantics.nodes], texts: [...first.semantics.texts, ...second.semantics.texts] } };
      await editor.open(serializeNpcProject(project), project.semantics.dialogues[0].id);
      await editor.select(second.semantics.dialogues[0].id);
      assert.match(editor.compile().lua, /Second business greeting/);
      await editor.select(project.semantics.dialogues[0].id);
      assert.match(editor.compile().lua, /Business greeting/);
      assert.throws(() => editor.compileLegacy(), /PROJECT_LEGACY_EXPORT_UNAVAILABLE/);
      const raw = editor.export();
      const withoutView = { ...editor.project(), presentation: { version: 1, workspaces: {}, bindings: {}, layout: {}, navigation: {} } };
      await editor.open(serializeNpcProject(withoutView), editor.dialogueId());
      assert.match(editor.compile().lua, /Business greeting/);
      const namespaced = { ...editor.project(), semantics: { ...editor.project().semantics,
        namespaces: [{ id: 'new-namespace', projectId: 'new_scope', moduleId: 'main' }],
        dialogues: editor.project().semantics.dialogues.map(dialogue => ({ ...dialogue, namespaceRef: 'new-namespace' })) } };
      const before = editor.export();
      await assert.rejects(editor.open(serializeNpcProject(namespaced), editor.dialogueId()), /WORKSPACE_PERSISTENCE_SCOPE_CHANGED/);
      assert.equal(editor.export(), before); assert.match(raw, /Business greeting/);
      await assert.rejects(editor.select('missing'), /WORKSPACE_UNKNOWN_DIALOGUE/);
      assert.equal(editor.editable(), true); assert.equal(editor.dialogueId(), project.semantics.dialogues[0].id);
      assert.equal(editor.export(), before);
      await editor.select(project.semantics.dialogues[0].id);
      assert.equal(editor.editable(), true);
    } finally { workspace.dispose(); }
  });

  it('requires an exact positive manual-backup receipt and recovers from real DOM storage errors', async () => {
    for (const name of ['SecurityError', 'QuotaExceededError']) {
      const base: ProjectStore = createProjectStore(new IDBFactory());
      let denied = true;
      const failure = new DOMException('Browser denied storage', name);
      const store: ProjectStore = { read: id => denied ? Promise.reject(failure) : base.read(id),
        write: (...args) => denied ? Promise.reject(failure) : base.write(...args) };
      let receipt: 'null' | 'false' | 'mismatch' | 'valid' = 'null';
      const received: string[] = [];
      const { editor, workspace } = setup(store, async snapshot => {
        received.push(snapshot.current);
        if (receipt === 'null') return null;
        return { current: receipt === 'mismatch' ? snapshot.current + '\n' : snapshot.current, confirmed: receipt !== 'false' };
      });
      try {
        await editor.adopt('Denied');
        const before = editor.export(), view = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
        for (const invalid of ['null', 'false', 'mismatch'] as const) {
          receipt = invalid;
          await assert.rejects(editor.save(true), /PROJECT_EDITOR_MANUAL_BACKUP_UNCONFIRMED/);
          assert.equal(editor.export(), before);
          assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(workspace)), view);
          assert.equal(editor.hasUnsavedWork(), true);
        }
        receipt = 'valid'; await editor.save(true);
        assert.equal(received.at(-1), before); assert.equal(editor.hasUnsavedWork(), true);
        denied = false; await editor.save(true);
        assert.equal(editor.hasUnsavedWork(), false);
        assert.equal((await base.read(editor.project().project.id))!.current, before);
        denied = true;
        await editor.save(true);
        assert.equal(editor.hasUnsavedWork(), true);
        denied = false; await editor.save(); assert.equal(editor.hasUnsavedWork(), false);
      } finally { workspace.dispose(); }
    }
  });

  it('rejects non-storage failures on opening without reclassifying them as manual mode', async () => {
    const base: ProjectStore = createProjectStore(new IDBFactory());
    const failure = new Error('PROJECT_STORAGE_BLOCKED');
    const { editor, workspace } = setup({ ...base, read: async () => { throw failure; } });
    try {
      const before = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
      await assert.rejects(editor.adopt('Blocked'), failure);
      assert.equal(editor.project(), null);
      assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(workspace)), before);
    } finally { workspace.dispose(); }
  });

  it('refuses legacy exports with broken ownership, source slices, roots or persistence scopes', async () => {
    type Mutable<T> = T extends readonly (infer U)[] ? Mutable<U>[] : T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;
    const mutations: ((p: Mutable<NpcProject>) => void)[] = [
      p => { p.semantics.dialogues[0].rootNodeRef = null; },
      p => { p.semantics.nodes[0].opaqueRef = null; },
      p => { p.preservation.opaque[0].ownerRef = null; },
      p => { p.preservation.originals = []; },
      p => { p.preservation.originals[0].kind = 'lua'; },
      p => { p.preservation.opaque[0].start = 1; },
      p => { p.preservation.opaque[0].end--; },
    ];
    for (const mutate of mutations) {
      const { editor, workspace, allocate } = setup();
      try {
        const project = structuredClone(importProjectWorkspace(Blockly, JSON.stringify(examples.delivery_quest), 'Legacy', targets, allocate).project);
        mutate(project);
        project.presentation.workspaces = {};
        await editor.open(serializeNpcProject(project), project.semantics.dialogues[0].id);
        const before = editor.export();
        assert.throws(() => editor.compileLegacy(), /PROJECT_LEGACY_EXPORT_UNAVAILABLE/);
        assert.equal(editor.export(), before);
      } finally { workspace.dispose(); }
    }
    for (const field of ['PROJECT_ID', 'MODULE_ID']) {
      const { editor, workspace, allocate } = setup();
      try {
        const project = structuredClone(importProjectWorkspace(Blockly, JSON.stringify(examples.delivery_quest), 'Legacy', targets, allocate).project);
        const original = project.preservation.originals[0], state = JSON.parse(original.source);
        state.blocks.blocks[0].fields[field] = 'changed_scope';
        original.source = JSON.stringify(state); project.preservation.opaque[0].end = original.source.length;
        project.presentation.workspaces = {};
        await editor.open(serializeNpcProject(project), project.semantics.dialogues[0].id);
        const before = editor.export();
        assert.throws(() => editor.compileLegacy(), /WORKSPACE_PERSISTENCE_SCOPE_CHANGED/);
        assert.equal(editor.export(), before);
      } finally { workspace.dispose(); }
    }
  });

  it('retains a legacy draft with a removed business root even when its old Blockly cache still exists', async () => {
    const { editor, workspace, allocate } = setup();
    try {
      const project = structuredClone(importProjectWorkspace(Blockly, JSON.stringify(examples.delivery_quest), 'Legacy', targets, allocate).project);
      project.semantics.dialogues[0].rootNodeRef = null;
      const result = await editor.open(serializeNpcProject(project), project.semantics.dialogues[0].id);
      assert.equal(result.opened, true); assert.equal(result.readOnly, true);
      assert.equal(editor.project().semantics.dialogues[0].rootNodeRef, null);
      assert.deepEqual(editor.project().preservation, project.preservation);
      assert.equal(editor.compile().lua, null);
      assert.throws(() => editor.compileLegacy(), /PROJECT_LEGACY_EXPORT_UNAVAILABLE/);
    } finally { workspace.dispose(); }
  });

  it('retains a missing opaque reference as a diagnosed read-only draft despite its old Blockly cache', async () => {
    const { editor, workspace, allocate } = setup();
    try {
      const project = structuredClone(importProjectWorkspace(Blockly, JSON.stringify(examples.delivery_quest), 'Legacy', targets, allocate).project);
      project.semantics.nodes[0].opaqueRef = null;
      const result = await editor.open(serializeNpcProject(project), project.semantics.dialogues[0].id);
      assert.equal(result.opened, true); assert.equal(result.readOnly, true);
      assert.equal(editor.project().semantics.nodes[0].opaqueRef, null);
      assert.deepEqual(editor.project().preservation, project.preservation);
      assert.equal(editor.compile().lua, null);
      assert.throws(() => editor.compileLegacy(), /PROJECT_LEGACY_EXPORT_UNAVAILABLE/);
    } finally { workspace.dispose(); }
  });
  it('keeps typed identities through an invalid draft and its repair, rather than allocating a new dialogue', async () => {
    const { editor, workspace } = setup();
    try {
      await editor.adopt('First'); await editor.save();
      const project = editor.project(), nodeIds = project.semantics.nodes.map(node => node.id);
      greeting(workspace).setEnabled(false);
      assert.equal(editor.capture('First').supported, false);
      assert.equal(editor.compile().lua, null); assert.equal(editor.editable(), true);
      assert.ok(editor.diagnostics().some(issue => issue.code === 'MISSING_ROOT'));
      greeting(workspace).setEnabled(true);
      assert.equal(editor.capture('First').supported, true);
      assert.deepEqual(editor.project().semantics.nodes.map(node => node.id), nodeIds);
      assert.deepEqual(editor.project().semantics.dialogues.map(dialogue => dialogue.id), project.semantics.dialogues.map(dialogue => dialogue.id));
      assert.deepEqual(editor.project().semantics.namespaces, project.semantics.namespaces);
      assert.match(editor.compile().lua, /Initial greeting/); assert.deepEqual(editor.diagnostics(), []);
    } finally { workspace.dispose(); }
  });

  it('exports advanced legacy examples only explicitly and from authoritative retained source, not cached fields', async () => {
    const { editor, workspace, allocate } = setup();
    try {
      for (const key of ['delivery_quest', 'reputation_shop', 'guild_faction_hub']) {
        const migrated = importProjectWorkspace(Blockly, JSON.stringify(examples[key]), key, targets, allocate);
        assert.equal(migrated.supported, false);
        const project = migrated.project, dialogue = project.semantics.dialogues[0];
        const stale = { ...project, presentation: { ...project.presentation,
          workspaces: { [dialogue.id]: source } } };
        assert.equal((await editor.open(serializeNpcProject(stale), dialogue.id)).opened, true);
        assert.equal(editor.editable(), true);
        assert.equal(editor.compile().lua, null);
        const exported = editor.compileLegacy();
        assert.equal(exported.legacy, true); assert.match(exported.lua, /function create/);
        assert.doesNotMatch(exported.lua, /Initial greeting/);
        const root = workspace.getTopBlocks(false).find(block => ['npc_greeting', 'npc_cond_greeting'].includes(block.type));
        root.setFieldValue('Only a cached edit', root.type === 'npc_cond_greeting' ? 'TEXT_THEN' : 'TEXT');
        assert.doesNotMatch(editor.compileLegacy().lua, /Only a cached edit/);
        editor.capture(key);
        assert.match(editor.compileLegacy().lua, /Only a cached edit/);
        await editor.save();
      }
    } finally { workspace.dispose(); }
  });

  it('never lets explicit legacy export bypass broken business references or an absent progression namespace', async () => {
    for (const namespaceRef of ['missing-namespace', null]) {
      const { editor, workspace, allocate } = setup();
      try {
        const migrated = importProjectWorkspace(Blockly, JSON.stringify(examples.delivery_quest), 'Delivery', targets, allocate);
        const project = { ...migrated.project, semantics: { ...migrated.project.semantics,
          dialogues: migrated.project.semantics.dialogues.map(dialogue => ({ ...dialogue, namespaceRef })) } };
        const raw = serializeNpcProject(project);
        assert.equal((await editor.open(raw, project.semantics.dialogues[0].id)).opened, true);
        assert.equal(editor.compile().lua, null);
        assert.throws(() => editor.compileLegacy(), /PROJECT_LEGACY_EXPORT_UNAVAILABLE|WORKSPACE_PERSISTENCE_SCOPE_CHANGED/);
        if (namespaceRef !== null) {
          assert.equal(editor.editable(), false);
          assert.ok(editor.diagnostics().some(issue => issue.code === 'PROJECT_INVALID_REFERENCE' && issue.property === 'namespaceRef'));
        }
        assert.equal(editor.project().semantics.dialogues[0].namespaceRef, namespaceRef);
        assert.equal(editor.project().preservation.originals[0].source, migrated.project.preservation.originals[0].source);
        assert.ok(editor.export().includes('Delivery'));
      } finally { workspace.dispose(); }
    }
  });

  it('adopts, saves and reloads a project, deriving Lua from business data rather than an edited view', async () => {
    const { editor, workspace, store } = setup();
    try {
      assert.equal((await editor.adopt('First')).opened, true);
      await editor.save();
      assert.equal(editor.hasUnsavedWork(), false);
      greeting(workspace).setFieldValue('View changed without explicit capture', 'TEXT');
      assert.match(editor.compile().lua, /Initial greeting/);
      assert.doesNotMatch(editor.compile().lua, /View changed/);
      assert.equal(editor.capture('First').supported, true);
      assert.match(editor.compile().lua, /View changed without explicit capture/);
      await editor.save(true);
      const exported = editor.export(), project: NpcProject = editor.project(), reopened = setup(store);
      try {
        assert.equal((await reopened.editor.open(exported, project.semantics.dialogues[0].id)).opened, true);
        assert.equal(reopened.editor.export(), exported);
        assert.equal(greeting(reopened.workspace).getFieldValue('TEXT'), 'View changed without explicit capture');
        assert.equal((await editor.history()).history.length, 1);
      } finally { reopened.workspace.dispose(); }
    } finally { workspace.dispose(); }
  });

  it('makes whole-project replacement undoable across identities and keeps both CAS revisions usable', async () => {
    const { editor, workspace, store, allocate } = setup();
    try {
      await editor.adopt('First'); await editor.save();
      const first = editor.export(), firstId = editor.project().project.id;
      const second: NpcProject = importProjectWorkspace(Blockly, JSON.stringify(source), 'Second', targets, allocate).project;
      assert.equal((await editor.open(serializeNpcProject(second), second.semantics.dialogues[0].id, () => false)).opened, false);
      assert.equal(editor.export(), first);
      await editor.open(serializeNpcProject(second), second.semantics.dialogues[0].id);
      assert.equal(editor.project().project.id, second.project.id);
      assert.equal((await store.read(firstId))!.history.at(-1), first);
      assert.equal(await editor.undo(), true); assert.equal(editor.export(), first);
      assert.equal(await editor.redo(), true); assert.equal(editor.project().project.id, second.project.id);
      await editor.save();
      assert.equal((await store.read(second.project.id))!.current, editor.export());
    } finally { workspace.dispose(); }
  });

  it('replaces the same project without creating a stale private revision and preserves undo', async () => {
    const { editor, workspace, allocate } = setup();
    try {
      await editor.adopt('First'); await editor.save();
      const before = editor.export(), project: NpcProject = editor.project();
      const staging = new Blockly.Workspace();
      try {
        Blockly.serialization.workspaces.load(project.presentation.workspaces[editor.dialogueId()], staging);
        greeting(staging).setFieldValue('Replacement greeting', 'TEXT');
        // Explicit migration supplies a consistent semantic document and view.
        const replacement: NpcProject = importProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(staging)),
          'First', targets, allocate, project, editor.dialogueId()).project;
        await editor.open(serializeNpcProject(replacement), editor.dialogueId());
      } finally { staging.dispose(); }
      await editor.save(); assert.match(editor.compile().lua, /Replacement greeting/);
      await editor.undo(); assert.equal(editor.export(), before); await editor.save();
    } finally { workspace.dispose(); }
  });

  it('retains unknown originals and regenerates stale caches from business data before replacing the view', async () => {
    const { editor, workspace } = setup();
    try {
      await editor.adopt('First'); await editor.save(); const before = editor.export(), project: NpcProject = editor.project();
      const future = '{"format":"npc-project","schemaVersion":999,"secret":"kept exact"}';
      assert.equal((await editor.open(future, 'any')).readOnly, true);
      assert.equal(editor.original(), future); assert.equal(editor.export(), before);
      const stale: NpcProject = { ...project, semantics: { ...project.semantics,
        texts: project.semantics.texts.map(text => ({ ...text, values: { en: 'API edit not reflected by cache' } })) } };
      assert.equal((await editor.open(serializeNpcProject(stale), editor.dialogueId())).opened, true);
      assert.match(editor.compile().lua, /API edit not reflected by cache/);
      assert.equal(greeting(workspace).getFieldValue('TEXT'), 'API edit not reflected by cache');
      const regenerated = editor.export();
      await assert.rejects(editor.open(before, 'missing'), /PROJECT_EDITOR_DIALOGUE_SELECTION_REQUIRED/);
      assert.equal(editor.export(), regenerated); assert.equal(greeting(workspace).getFieldValue('TEXT'), 'API edit not reflected by cache');
    } finally { workspace.dispose(); }
  });

  it('cancels slow open after an edit and refuses overwriting a newer save in another tab', async () => {
    const originalStore: ProjectStore = createProjectStore(new IDBFactory());
    let release: ((record: ProjectCheckpoint | undefined) => void) | undefined;
    let delay = false;
    const store: ProjectStore = { ...originalStore, read: id => delay ? new Promise(resolve => { release = resolve; }) : originalStore.read(id) };
    const { editor, workspace, allocate } = setup(store);
    try {
      await editor.adopt('First'); await editor.save(); const before = editor.export(), project: NpcProject = editor.project();
      const second: NpcProject = importProjectWorkspace(Blockly, JSON.stringify(source), 'Second', targets, allocate).project;
      delay = true;
      const opening = editor.open(serializeNpcProject(second), second.semantics.dialogues[0].id);
      greeting(workspace).setFieldValue('Later user edit', 'TEXT'); editor.capture('First');
      release!(undefined); await assert.rejects(opening, /PROJECT_EDITOR_STALE_OPERATION/); delay = false;
      assert.match(editor.compile().lua, /Later user edit/);
      const other = setup(originalStore);
      try {
        await other.editor.open(before, project.semantics.dialogues[0].id);
        greeting(other.workspace).setFieldValue('Other tab newer content', 'TEXT'); other.editor.capture('First'); await other.editor.save();
        await assert.rejects(editor.save(), /PROJECT_STORAGE_CONFLICT/);
        assert.match(editor.export(), /Later user edit/);
        assert.match((await originalStore.read(project.project.id))!.current, /Other tab newer content/);
      } finally { other.workspace.dispose(); }
    } finally { workspace.dispose(); }
  });

  it('supports a manual-file editing fallback while reporting unavailable persistence', async () => {
    const { editor, workspace } = setup(createProjectStore(undefined));
    try {
      await editor.adopt('First');
      assert.equal(editor.hasUnsavedWork(), true);
      assert.match(editor.export(), /npc-project/);
      assert.match(editor.compile().lua, /Initial greeting/);
      await assert.rejects(editor.save(), /PROJECT_STORAGE_UNAVAILABLE/);
      assert.match(editor.export(), /Initial greeting/);
    } finally { workspace.dispose(); }
  });

  it('also refuses a slow open when the view changes before its edit event has been captured', async () => {
    let release!: (record: ProjectCheckpoint | undefined) => void;
    const base: ProjectStore = createProjectStore(new IDBFactory());
    let delay = false;
    const store: ProjectStore = { ...base, read: id => delay ? new Promise(resolve => { release = resolve; }) : base.read(id) };
    const { editor, workspace, allocate } = setup(store);
    try {
      await editor.adopt('First'); await editor.save(); const before = editor.export();
      const other: NpcProject = importProjectWorkspace(Blockly, JSON.stringify(source), 'Other', targets, allocate).project;
      delay = true;
      const opening = editor.open(serializeNpcProject(other), other.semantics.dialogues[0].id);
      greeting(workspace).setFieldValue('Event not yet captured', 'TEXT');
      release(undefined);
      await assert.rejects(opening, /PROJECT_EDITOR_STALE_OPERATION/);
      assert.equal(editor.export(), before);
      assert.equal(greeting(workspace).getFieldValue('TEXT'), 'Event not yet captured');
    } finally { workspace.dispose(); }
  });

  it('allows manual replacement and undo only after an exact user-owned backup is explicitly confirmed', async () => {
    let confirmed = false;
    const backups: string[] = [];
    const { editor, workspace, allocate } = setup(createProjectStore(undefined), async snapshot => {
      backups.push(snapshot.current); return { current: snapshot.current, confirmed };
    });
    try {
      await editor.adopt('First'); const initial = editor.export();
      greeting(workspace).setFieldValue('Manual edited draft', 'TEXT'); editor.capture('First'); const edited = editor.export();
      await assert.rejects(editor.undo(), /PROJECT_EDITOR_MANUAL_BACKUP_UNCONFIRMED/);
      assert.equal(editor.export(), edited);
      confirmed = true;
      assert.equal(await editor.undo(), true); assert.equal(editor.export(), initial);
      assert.equal(await editor.redo(), true); assert.equal(editor.export(), edited);
      const other: NpcProject = importProjectWorkspace(Blockly, JSON.stringify(source), 'Other', targets, allocate).project;
      await editor.open(serializeNpcProject(other), other.semantics.dialogues[0].id);
      assert.equal(backups.at(-1), edited);
      assert.equal(editor.project().project.id, other.project.id);
      assert.equal(editor.hasUnsavedWork(), true);
      await assert.rejects(editor.save(), /PROJECT_STORAGE_UNAVAILABLE/);
    } finally { workspace.dispose(); }
  });

  it('retries recovered storage without treating divergent recovery as an approved manual backup', async () => {
    const base: ProjectStore = createProjectStore(new IDBFactory());
    let denied = true, backupCalls = 0;
    const store: ProjectStore = { read: id => denied ? Promise.reject(new Error('PROJECT_STORAGE_UNAVAILABLE')) : base.read(id), write: base.write };
    const { editor, workspace } = setup(store, async snapshot => { backupCalls++; return { ...snapshot, confirmed: true }; });
    try {
      await editor.adopt('First'); denied = false; await editor.save();
      assert.equal(editor.hasUnsavedWork(), false); assert.equal(backupCalls, 0);
      const original = editor.export(), project: NpcProject = editor.project();
      // A separate unavailable session later encounters a newer stored version.
      const other = setup(store, async snapshot => { backupCalls++; return { ...snapshot, confirmed: true }; });
      try {
        denied = true; await other.editor.open(original, project.semantics.dialogues[0].id);
        greeting(workspace).setFieldValue('Newer persisted content', 'TEXT'); editor.capture('First'); await editor.save();
        denied = false;
        await assert.rejects(other.editor.save(true), /PROJECT_RECOVERY_AVAILABLE/);
        assert.equal(other.editor.export(), original); assert.equal(backupCalls, 0);
        assert.match((await base.read(project.project.id))!.current, /Newer persisted content/);
      } finally { other.workspace.dispose(); }
    } finally { workspace.dispose(); }
  });
});
