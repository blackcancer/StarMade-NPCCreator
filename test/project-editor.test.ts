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
import { compileProjectCapture } from '../ui/src/projectCaptureCompile.js';
import { projectBlocklyProjectionAsync } from '../ui/src/projectProjection.js';
import { performanceWorkspace } from './performance/corpus.mjs';

registerAllBlocks(Blockly);
const targets: ProjectTargets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
const ids = () => { let next = 0; return () => 'editor-' + ++next; };
const source = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Initial greeting', PROJECT_ID: 'original', MODULE_ID: 'dialogue' } }] } };
function setup(store: ProjectStore = createProjectStore(new IDBFactory()),
  manualCheckpoint?: (snapshot: { projectId: string; current: string }) => Promise<{ current: string; confirmed: boolean } | null>,
  saveNavigation?: (projectId: string, dialogueId: string | null) => Promise<unknown>, yieldTask?: () => Promise<void>,
  settlePublication?: () => Promise<void>, projectProjection?: (...args: any[]) => Promise<any>) {
  const allocate = ids(), workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(source, workspace);
  const editor = createProjectEditor({ Blockly, workspace, store, targets, allocate, manualCheckpoint, saveNavigation, yieldTask, settlePublication, projectProjection });
  return { editor, workspace, store, allocate };
}
const greeting = (workspace: Blockly.Workspace) => workspace.getBlocksByType('npc_greeting', false)[0];

describe('Business-authoritative browser project controller', () => {
  it('paces large owned saves before storage while preserving every checkpoint and its original navigation selection', async () => {
    const store = createProjectStore(new IDBFactory());
    let hold = false, entered = 0, writes = 0, release: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const port = { ...store, write: (...args) => { writes++; return store.write(...args); } };
    const { editor, workspace } = setup(port, undefined, store.remember, async () => {
      if (hold) { entered++; await gate; }
    });
    try {
      const project = campaignProjectFixture();
      project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, index) => ({ index }));
      await editor.open(serializeNpcProject(project), 'dialogue-trader');
      const before = editor.export(); hold = true;
      const first = editor.save(true);
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(entered, 1); assert.equal(writes, 0); assert.equal(editor.hasUnsavedWork(), true);
      await editor.select('dialogue-commander'); const second = editor.save(true);
      const selected = editor.export();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(entered, 1, 'later saves remain behind the complete older receipt');
      assert.equal(writes, 0);
      hold = false; release(); await Promise.all([first, second]);
      const record = await store.read(project.project.id);
      assert.equal(writes, 2); assert.equal(record.revision, 2);
      // Selection may add its complete checked presentation before the queued
      // session save starts. Preserve the existing latest-session contract.
      assert.deepEqual(record.history, [selected, selected]); assert.equal(record.current, selected);
      assert.deepEqual(JSON.parse(record.current).semantics, JSON.parse(before).semantics);
      assert.deepEqual(await store.navigation(), { projectId: project.project.id, dialogueId: 'dialogue-commander' });
      assert.equal(editor.hasUnsavedWork(), false);
    } finally { release(); workspace.dispose(); }
  });
  it('drains a paced already-owned save before replacement without saving the replacement session', async () => {
    const store = createProjectStore(new IDBFactory());
    let hold = false, entered = false, release: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const { editor, workspace } = setup(store, undefined, store.remember, async () => {
      if (hold) { entered = true; await gate; }
    });
    try {
      const project = campaignProjectFixture(), dialogue = 'dialogue-trader';
      project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, index) => ({ index }));
      await editor.open(serializeNpcProject(project), dialogue);
      const before = editor.export(); hold = true;
      const saving = editor.save(true);
      await new Promise(resolve => setImmediate(resolve)); assert.equal(entered, true);
      hold = false;
      const replacement = createNpcProject('Replacement stays unsaved', targets, ids());
      replacement.project.id = 'owned-save-replacement';
      let opened = false;
      const replacing = editor.open(serializeNpcProject(replacement), null).then(result => { opened = true; return result; });
      await new Promise(resolve => setImmediate(resolve)); assert.equal(opened, false);
      release(); await saving; await replacing; editor.invalidate();
      const record = await store.read(project.project.id);
      assert.equal(record.current, before); assert.deepEqual(record.history, [before, before]);
      assert.equal(await store.read(replacement.project.id), undefined);
      assert.deepEqual(await store.navigation(), { projectId: project.project.id, dialogueId: dialogue });
      assert.equal(editor.projectView().project.id, replacement.project.id);
    } finally { release(); workspace.dispose(); }
  });
  it('does not grant manual-backup permission for paced-save scheduler failures and permits a complete retry', async () => {
    const store = createProjectStore(new IDBFactory()); let refuse = false, manual = 0;
    const refusal = Object.assign(new Error('Owned-save scheduler refused'), { name: 'SecurityError' });
    const manualCheckpoint = async snapshot => {
      manual++; return { current: snapshot.current, confirmed: true };
    };
    const { editor, workspace } = setup(store, manualCheckpoint, undefined, async () => { if (refuse) throw refusal; });
    try {
      const project = campaignProjectFixture(), dialogue = 'dialogue-trader';
      project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, index) => ({ index }));
      await editor.open(serializeNpcProject(project), dialogue);
      const before = editor.export(); refuse = true;
      await assert.rejects(editor.save(true), error => error === refusal);
      assert.equal(manual, 0); assert.equal(await store.read(project.project.id), undefined);
      assert.equal(editor.hasUnsavedWork(), true); refuse = false; await editor.save(true);
      const record = await store.read(project.project.id);
      assert.equal(record.current, before); assert.deepEqual(record.history, [before]);
      assert.equal(editor.hasUnsavedWork(), false);
    } finally { workspace.dispose(); }
    const denied = setup(createProjectStore(undefined), manualCheckpoint);
    try {
      await denied.editor.adopt('Actual manual storage fallback'); await denied.editor.save(true);
      assert.equal(manual, 1); assert.equal(denied.editor.hasUnsavedWork(), true);
    } finally { denied.workspace.dispose(); }
  });
  it('binds authoring reads only to actual private ownership, bytes, dialogue and operation, without an edit token', async () => {
    const { editor, workspace } = setup();
    try {
      assert.equal(editor.authoringSnapshot(), null);
      await editor.adopt('Owned presentation');
      const source = editor.authoringSnapshot();
      assert.equal(source.project, editor.projectView()); assert.equal(source.original, editor.export());
      assert.equal(source.dialogueId, editor.dialogueId()); assert.equal(source.operation, editor.operationToken());
      source.original = '{}'; source.operation = -1;
      assert.notEqual(editor.authoringSnapshot().original, '{}'); assert.equal(editor.authoringSnapshot().operation, editor.operationToken());
      const before = editor.authoringSnapshot(); editor.invalidate();
      assert.equal(editor.authoringSnapshot().project, before.project); assert.equal(editor.authoringSnapshot().original, before.original);
      assert.equal(editor.authoringSnapshot().operation, before.operation + 1);
    } finally { workspace.dispose(); }
  });
  it('uses complete async verification for large open, selection and both history directions while small/empty projects stay ordinary', async function () {
    this.timeout(30000);
    let jobs = 0;
    const projection = (project, dialogue, allocate, yieldTask) => projectBlocklyProjectionAsync(Blockly, project, dialogue, allocate,
      request => { jobs++; return compileProjectCapture(Blockly, { ...request, version: 1, revision: jobs, allocationPrefix: 'owned-view', locale: 'en' }); }, yieldTask);
    const { editor, workspace } = setup(undefined, undefined, undefined, async () => {}, undefined, projection);
    try {
      await editor.adopt('Small'); assert.equal(jobs, 0);
      const project = editor.project(), dialogue = editor.dialogueId();
      project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, index) => ({ index }));
      project.project.name = 'First large snapshot'; await editor.open(serializeNpcProject(project), dialogue);
      assert.equal(jobs, 1); assert.equal(editor.projectView().project.name, 'First large snapshot');
      const second = editor.project(); second.project.name = 'Second large snapshot';
      await editor.open(serializeNpcProject(second), dialogue); await editor.save(); assert.equal(jobs, 2);
      await editor.select(dialogue); assert.equal(jobs, 3);
      assert.equal(await editor.undo(), true); assert.equal(jobs, 4); assert.equal(editor.projectView().project.name, 'First large snapshot');
      assert.equal(await editor.redo(), true); assert.equal(jobs, 5); assert.equal(editor.projectView().project.name, 'Second large snapshot');
      assert.equal(greeting(workspace).getFieldValue('TEXT'), 'Initial greeting'); assert.ok(editor.compile().lua);
      const empty = createNpcProject('Empty large document', targets, ids());
      empty.presentation.navigation.rows = project.presentation.navigation.rows;
      await editor.open(serializeNpcProject(empty), null); assert.equal(jobs, 5); assert.equal(workspace.getAllBlocks(false).length, 0);
    } finally { workspace.dispose(); }
  });
  it('keeps all async projection entry points owned across actual workspace changes, invalidation and task refusal', async function () {
    this.timeout(60000);
    for (const operation of ['open', 'select', 'undo', 'redo']) for (const mode of ['workspace', 'generation', 'task']) {
      let hold = false, entered = false, release: () => void;
      const projection = (project, dialogue, allocate, yieldTask) => projectBlocklyProjectionAsync(Blockly, project, dialogue, allocate,
        async request => {
          const result = compileProjectCapture(Blockly, { ...request, version: 1, revision: 1, allocationPrefix: 'owned-refusal', locale: 'en' });
          if (hold) { entered = true; await new Promise<void>(resolve => { release = resolve; }); }
          return result;
        }, yieldTask);
      const { editor, workspace } = setup(undefined, undefined, undefined, async () => {
        if (hold && entered && mode === 'task') throw new Error('Projection task refused');
      }, undefined, projection);
      try {
        await editor.adopt('Small'); const large = editor.project(), dialogue = editor.dialogueId();
        large.presentation.navigation.rows = Array.from({ length: 6000 }, (_, index) => ({ index }));
        large.project.name = 'Large first'; await editor.open(serializeNpcProject(large), dialogue);
        const next = editor.project(); next.project.name = 'Large second'; await editor.open(serializeNpcProject(next), dialogue);
        if (operation === 'redo') await editor.undo();
        const before = editor.export(), actual = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
        hold = true;
        const pending = operation === 'open' ? editor.open(before, dialogue)
          : operation === 'select' ? editor.select(dialogue) : editor[operation]();
        const rejected = assert.rejects(pending, /PROJECT_EDITOR_STALE_OPERATION|Projection task refused/);
        while (!entered) await new Promise(resolve => setImmediate(resolve));
        assert.equal(editor.export(), before); assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(workspace)), actual);
        if (mode === 'workspace') greeting(workspace).setFieldValue('Silent edit during projection', 'TEXT');
        if (mode === 'generation') editor.invalidate();
        release(); await rejected; assert.equal(editor.export(), before);
        if (mode === 'workspace') assert.equal(greeting(workspace).getFieldValue('TEXT'), 'Silent edit during projection');
        else assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(workspace)), actual);
      } finally { workspace.dispose(); }
    }
  });
  it('refuses invalid history bytes and preserves the actual current workspace', async () => {
    const { editor, workspace } = setup();
    const parse = JSON.parse;
    try {
      await editor.adopt('History source');
      const previous = editor.export();
      greeting(workspace).setFieldValue('Current edit', 'TEXT');
      editor.capture('History source');
      const current = editor.export(); let refusals = 0;
      const readHistory = (source, reviver) => {
        if (source === previous) { refusals++; throw new SyntaxError('Unreadable history'); }
        return parse(source, reviver);
      };
      assert.deepEqual(readHistory('{}'), {});
      try {
        JSON.parse = readHistory;
        await assert.rejects(editor.undo(), /PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE/);
        assert.equal(refusals, 1);
        assert.equal(editor.export(), current);
        assert.equal(greeting(workspace).getFieldValue('TEXT'), 'Current edit');
      } finally { JSON.parse = parse; }
      assert.equal(await editor.undo(), true); assert.equal(editor.export(), previous);
      assert.equal(await editor.redo(), true); assert.equal(editor.export(), current);
    } finally { workspace.dispose(); }
  });
  it('keeps a committed save pending until its complete publication receipt settles', async () => {
    let entered = false, release: () => void;
    const { editor, workspace, store } = setup(undefined, undefined, undefined, undefined, async () => {
      entered = true; await new Promise<void>(resolve => { release = resolve; });
    });
    try {
      await editor.adopt('Complete publication'); const expected = editor.export();
      const saving = editor.save();
      while (!entered) await new Promise(resolve => setImmediate(resolve));
      assert.equal((await store.read(editor.projectView().project.id)).current, expected);
      assert.equal(editor.hasUnsavedWork(), true);
      release(); await saving; assert.equal(editor.hasUnsavedWork(), false);
      assert.equal(editor.export(), expected);
    } finally { workspace.dispose(); }
  });
  it('keeps a known saved project pending while its presentation is still being published', async () => {
    const store = createProjectStore(new IDBFactory()), workspace = new Blockly.Workspace();
    let pending = false;
    const editor = createProjectEditor({ Blockly, workspace, store, targets, allocate: ids(), publicationPending: () => pending });
    try {
      assert.equal(editor.hasUnsavedWork(), false);
      await editor.open(serializeNpcProject(campaignProjectFixture()), 'dialogue-trader'); await editor.save();
      const saved = editor.export(); assert.equal(editor.hasUnsavedWork(), false);
      await editor.open(saved, 'dialogue-trader'); pending = true;
      assert.equal(editor.hasUnsavedWork(), true); assert.equal(editor.export(), saved);
      pending = false; assert.equal(editor.hasUnsavedWork(), false);
    } finally { workspace.dispose(); }
  });
  it('does not reclassify publication failures as unavailable storage or manual backup permission', async () => {
    for (const name of ['SecurityError', 'QuotaExceededError']) {
      let manual = 0, publication = 0;
      const failure = Object.assign(new Error('Publication failed'), { name });
      const manualCheckpoint = async snapshot => {
        manual++; return { current: snapshot.current, confirmed: true };
      };
      const { editor, workspace, store } = setup(undefined, manualCheckpoint,
        undefined, undefined, async () => { publication++; throw failure; });
      try {
        await editor.adopt('Publication refusal'); const expected = editor.export();
        await assert.rejects(editor.save(true), error => error === failure);
        assert.equal(publication, 1); assert.equal(manual, 0);
        assert.equal((await store.read(editor.projectView().project.id)).current, expected);
        assert.equal(editor.export(), expected);
      } finally { workspace.dispose(); }
      const denied = setup(createProjectStore(undefined), manualCheckpoint);
      try {
        await denied.editor.adopt('Actual storage denial'); await denied.editor.save(true);
        assert.equal(manual, 1); assert.equal(denied.editor.hasUnsavedWork(), true);
      } finally { denied.workspace.dispose(); }
    }
  });
  it('returns an immutable captured read view without changing public detached capture results', async () => {
    const { editor, workspace } = setup();
    try {
      await editor.adopt('Read capture');
      const result = await editor.captureReadViewAsync('Read capture', request => compileProjectCapture(Blockly, { ...request, version: 1, revision: 1 }), 'en');
      assert.equal(result.project, editor.projectView()); assert.ok(Object.isFrozen(result.project.semantics.nodes));
      assert.equal(Reflect.set(result.project.project, 'name', 'poison'), false);
      const detached = editor.project(); detached.project.name = 'detached';
      assert.notEqual(detached.project.name, editor.projectView().project.name);
    } finally { workspace.dispose(); }
  });
  it('reads the complete live workspace once before a changed-only capture, retaining both fresh publication checks', async () => {
    const { editor, workspace } = setup();
    const save = Blockly.serialization.workspaces.save;
    try {
      await editor.adopt('Read capture'); let reads = 0, computes = 0;
      Blockly.serialization.workspaces.save = (...args) => { if (args[0] === workspace) reads++; return save(...args); };
      const compute = request => { computes++; assert.equal(reads, 1); return compileProjectCapture(Blockly, { ...request, version: 1, revision: 1 }); };
      const unchanged = editor.export(), operation = editor.operationToken();
      assert.equal(await editor.captureChangedReadViewAsync('Read capture', assert.fail, 'en'), null);
      assert.equal(reads, 1); assert.equal(editor.export(), unchanged); assert.equal(editor.operationToken(), operation);
      reads = 0; greeting(workspace).setFieldValue('Complete actual edit', 'TEXT');
      const result = await editor.captureChangedReadViewAsync('Read capture', compute, 'en');
      assert.ok(result); assert.equal(computes, 1); assert.equal(reads, 3);
      assert.match(editor.compile().lua, /Complete actual edit/);
      reads = 0;
      assert.ok(await editor.captureChangedReadViewAsync('Changed name', compute, 'en')); assert.equal(computes, 2);
      assert.equal(editor.projectView().semantics.dialogues[0].name, 'Changed name');
    } finally { Blockly.serialization.workspaces.save = save; workspace.dispose(); }
  });
  it('refuses changed-only capture results after an uncaptured newer native workspace edit', async () => {
    const { editor, workspace } = setup();
    try {
      await editor.adopt('Read capture'); greeting(workspace).setFieldValue('First edit', 'TEXT');
      const before = editor.export(); let deliver;
      const pending = editor.captureChangedReadViewAsync('Read capture', request => new Promise(resolve => {
        deliver = () => resolve(compileProjectCapture(Blockly, { ...request, version: 1, revision: 1 }));
      }), 'en');
      greeting(workspace).setFieldValue('Uncaptured newer edit', 'TEXT'); deliver();
      assert.equal(await pending, null); assert.equal(editor.export(), before);
      assert.equal(greeting(workspace).getFieldValue('TEXT'), 'Uncaptured newer edit');
    } finally { workspace.dispose(); }
  });
  it('dispatches large changed-only captures after an owned task and refuses superseded dispatch', async () => {
    for (const obsolete of [false, true]) {
      const tasks: (() => void)[] = [];
      let holdDispatch = false;
      const { editor, workspace } = setup(undefined, undefined, undefined,
        () => holdDispatch ? new Promise(resolve => tasks.push(resolve)) : Promise.resolve());
      try {
        workspace.clear();
        Blockly.serialization.workspaces.load(performanceWorkspace(250), workspace);
        await editor.adopt('Large dispatch');
        const before = editor.export(); assert.ok(before.length > 64 * 1024);
        greeting(workspace).setFieldValue('Edit retained by the owner', 'TEXT');
        holdDispatch = true;
        let offered;
        const pending = editor.captureChangedReadViewAsync('Large dispatch', request => { offered = request; return null; }, 'en');
        assert.equal(tasks.length, 1);
        assert.equal(offered, undefined);
        if (obsolete) editor.invalidate();
        tasks.shift()();
        assert.equal(await pending, null);
        assert.equal(editor.export(), before);
        if (obsolete) assert.equal(offered, undefined);
        else {
          assert.equal(offered.project, before);
          assert.equal(offered.workspace, JSON.stringify(Blockly.serialization.workspaces.save(workspace)));
          assert.match(offered.workspace, /Edit retained by the owner/);
        }
      } finally { workspace.dispose(); }
    }
  });
  it('rechecks actual workspace and reentrant predicates across both admission task boundaries', async () => {
    for (const phase of [0, 1]) for (const mode of ['workspace', 'generation', 'predicate', 'predicate-edit']) {
      const tasks: (() => void)[] = [];
      const { editor, workspace } = setup(undefined, undefined, undefined, () => new Promise(resolve => tasks.push(resolve)));
      try {
        await editor.adopt('Initial'); const before = editor.export(); let valid = true, mutate = false;
        const pending = editor.captureReadViewAsync('Candidate', request => compileProjectCapture(Blockly, { ...request, version: 1, revision: 1 }), 'en', () => {
          if (mutate) greeting(workspace).setFieldValue('Reentrant task-boundary edit', 'TEXT');
          return valid;
        });
        await Promise.resolve(); assert.equal(tasks.length, 1);
        if (phase === 1) { tasks.shift()(); await Promise.resolve(); assert.equal(tasks.length, 1); }
        if (mode === 'workspace') greeting(workspace).setFieldValue('Changed without event dispatch', 'TEXT');
        if (mode === 'generation') editor.invalidate();
        if (mode === 'predicate') valid = false;
        if (mode === 'predicate-edit') mutate = true;
        tasks.shift()(); assert.equal(await pending, null); assert.equal(editor.export(), before);
      } finally { workspace.dispose(); }
    }
  });
  it('does not admit a capture when either scheduling port rejects', async () => {
    for (const failAt of [1, 2]) {
      let calls = 0;
      const { editor, workspace } = setup(undefined, undefined, undefined, async () => {
        if (++calls === failAt) throw new Error('Task scheduling failed');
      });
      try {
        await editor.adopt('Initial'); const before = editor.export();
        await assert.rejects(editor.captureReadViewAsync('Candidate', request => compileProjectCapture(Blockly, { ...request, version: 1, revision: 1 }), 'en'), /Task scheduling failed/);
        assert.equal(editor.export(), before); assert.equal(calls, failAt);
      } finally { workspace.dispose(); }
    }
  });
  it('guards complete large-candidate admission at internal yields, cancelling edits and propagating task failures', async () => {
    for (const mode of ['complete', 'workspace', 'generation', 'scheduler']) {
      let calls = 0, before;
      const { editor, workspace } = setup(undefined, undefined, undefined, async () => {
        calls++; assert.equal(editor.export(), before, 'no partially admitted candidate is published');
        // The own-data path now owns its primitive in a separate second task;
        // the third task is the first actual asynchronous admission quantum.
        if (calls === 3) {
          if (mode === 'workspace') greeting(workspace).setFieldValue('Edit during admission', 'TEXT');
          if (mode === 'generation') editor.invalidate();
          if (mode === 'scheduler') throw new Error('Internal task refused');
        }
      });
      try {
        await editor.adopt('Initial'); before = editor.export();
        const candidate = editor.project(); candidate.project.name = 'Large complete candidate';
        candidate.presentation.navigation.rows = Array.from({ length: 6000 }, (_, i) => ({ index: i }));
        const pending = editor.captureReadViewAsync('Candidate', () => ({
          project: serializeNpcProject(candidate), supported: true, diagnostics: [],
        }), 'en');
        if (mode === 'scheduler') await assert.rejects(pending, /Internal task refused/);
        else {
          const result = await pending;
          if (mode === 'workspace' || mode === 'generation') assert.equal(result, null);
          else { assert.equal(result.project, editor.projectView()); assert.ok(Object.isFrozen(result.project.presentation.navigation.rows)); }
        }
        if (mode !== 'complete') assert.equal(editor.export(), before);
        else assert.equal(editor.projectView().project.name, 'Large complete candidate');
        assert.ok(calls >= 3);
      } finally { workspace.dispose(); }
    }
  });
  it('cancels internal admission on actual ownership loss for accessor and inherited complete capture ports', async () => {
    for (const mode of ['accessor', 'inherited']) {
      let calls = 0, reads = 0;
      const { editor, workspace } = setup(undefined, undefined, undefined, async () => {
        if (++calls === 2) editor.invalidate();
      });
      try {
        await editor.adopt('Original complete owner');
        const before = editor.export(), actual = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
        const candidate = editor.project(); candidate.project.name = 'Never admitted';
        candidate.presentation.navigation.rows = Array.from({ length: 6000 }, (_, i) => ({ index: i }));
        const raw = serializeNpcProject(candidate);
        const getter = { get project() { reads++; return raw; } };
        const reply = mode === 'accessor' ? getter : Object.create(getter);
        reply.supported = true; reply.diagnostics = [];
        assert.equal(await editor.captureReadViewAsync('Candidate', () => reply, 'en'), null);
        assert.equal(calls, 2); assert.equal(reads, 3);
        assert.equal(editor.export(), before);
        assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(workspace)), actual);
      } finally { workspace.dispose(); }
    }
  });
  it('owns a large primitive capture result before a distinct admission task, without accepting a changed owner or mutable result slot', async () => {
    for (const mode of ['complete', 'result-slot', 'generation', 'scheduler']) {
      let tasks = 0, parses = 0, before, response;
      const parse = JSON.parse;
      const { editor, workspace } = setup(undefined, undefined, undefined, async () => {
        assert.equal(editor.export(), before);
        if (++tasks === 2) {
          assert.equal(parses, 0, 'The complete actual workspace guard and large raw admission are distinct tasks');
          if (mode === 'result-slot') response.project = '{}';
          if (mode === 'generation') editor.invalidate();
          if (mode === 'scheduler') throw new Error('Capture admission task refused');
        }
      });
      try {
        await editor.adopt('Initial'); before = editor.export();
        const candidate = editor.project(); candidate.project.name = 'Complete owned large source';
        candidate.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
        response = { project: serializeNpcProject(candidate), supported: true, diagnostics: [] };
        JSON.parse = function (...args) { parses++; return Reflect.apply(parse, this, args); };
        const pending = editor.captureReadViewAsync('Candidate', () => response, 'en');
        if (mode === 'scheduler') await assert.rejects(pending, /Capture admission task refused/);
        else {
          const result = await pending;
          if (mode === 'generation') { assert.equal(result, null); assert.equal(editor.export(), before); assert.equal(parses, 0); }
          else { assert.equal(result.project.project.name, candidate.project.name); assert.deepEqual(result.project.presentation.navigation.rows, candidate.presentation.navigation.rows); }
        }
        assert.equal(tasks >= 2, true);
      } finally { JSON.parse = parse; workspace.dispose(); }
    }
  });
  it('retains the original large accessor and inherited capture-source timing without treating them as owned primitive slots', async () => {
    for (const kind of ['accessor', 'inherited']) {
      let tasks = 0, reads = 0, before, raw;
      const { editor, workspace } = setup(undefined, undefined, undefined, async () => {
        assert.equal(editor.export(), before);
        if (++tasks === 2 && kind === 'accessor') assert.equal(reads, 3, 'The custom getter retains its established three reads before the first admission task');
      });
      try {
        await editor.adopt('Initial'); before = editor.export();
        const candidate = editor.project(); candidate.project.name = 'Complete custom source';
        candidate.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value })); raw = serializeNpcProject(candidate);
        const response = kind === 'accessor' ? { supported: true, diagnostics: [] }
          : Object.assign(Object.create({ project: raw }), { supported: true, diagnostics: [] });
        if (kind === 'accessor') Object.defineProperty(response, 'project', { get: () => { reads++; return raw; } });
        const result = await editor.captureReadViewAsync('Candidate', () => response, 'en');
        assert.equal(result.project.project.name, candidate.project.name); assert.equal(tasks > 2, true);
        assert.equal(reads, kind === 'accessor' ? 3 : 0);
      } finally { workspace.dispose(); }
    }
  });
  it('guards paced large-open admission before confirmation and leaves both newer authority and actual workspace intact', async () => {
    let calls = 0, hold = false;
    const { editor, workspace } = setup(undefined, undefined, undefined, async () => {
      calls++;
      if (hold) { hold = false; greeting(workspace).setFieldValue('Newer edit during admission', 'TEXT'); editor.capture('Initial'); }
    });
    try {
      await editor.adopt('Initial');
      const candidate = editor.project(); candidate.presentation.navigation.rows = Array.from({ length: 6000 }, (_, i) => ({ index: i }));
      let confirmations = 0;
      const confirm = () => { confirmations++; return true; };
      const raw = serializeNpcProject(candidate);
      hold = true;
      await assert.rejects(editor.open(raw, editor.dialogueId(), confirm), /PROJECT_EDITOR_STALE_OPERATION/);
      assert.equal(confirmations, 0); assert.ok(calls > 0);
      assert.equal(greeting(workspace).getFieldValue('TEXT'), 'Newer edit during admission');
      assert.match(editor.export(), /Newer edit during admission/);
      assert.equal((await editor.open(raw, editor.dialogueId(), confirm)).opened, true);
      assert.equal(confirmations, 1); assert.deepEqual(editor.projectView().presentation.navigation.rows, candidate.presentation.navigation.rows);
    } finally { workspace.dispose(); }
  });
  it('opens a fresh large session from raw text and retains complete malformed-input diagnostics', async () => {
    let yields = 0;
    const { editor, workspace } = setup(undefined, undefined, undefined, async () => { yields++; });
    try {
      await editor.adopt('Before large open');
      const candidate = editor.project(); candidate.project.id = 'fresh-large-owner';
      candidate.presentation.navigation.rows = Array.from({ length: 6000 }, (_, index) => ({ index, visible: true }));
      const raw = serializeNpcProject(candidate), dialogue = editor.dialogueId();
      assert.equal((await editor.open(raw, dialogue)).opened, true); assert.ok(yields > 5);
      assert.equal(editor.projectView().project.id, candidate.project.id);
      assert.equal(editor.projectView().presentation.navigation.rows.length, 6000);
      assert.equal(editor.export(), raw);
      const malformed = JSON.stringify({ format: 'future', padding: ' '.repeat(70 * 1024) });
      const refused = await editor.open(malformed, dialogue);
      assert.equal(refused.opened, false); assert.equal(refused.readOnly, true);
      assert.equal(refused.diagnostics[0].code, 'PROJECT_FORMAT');
      assert.equal(editor.original(), malformed); assert.equal(editor.export(), raw);
    } finally { workspace.dispose(); }
  });
  it('exposes an immutable current view without changing detached project copies, capture or history', async () => {
    const { editor, workspace } = setup();
    try {
      assert.equal(editor.projectView(), null); await editor.adopt('Read view');
      const view = editor.projectView(); assert.equal(editor.projectView(), view); assert.ok(Object.isFrozen(view));
      assert.equal(Reflect.set(view.project, 'name', 'poison'), false);
      const mutable = editor.project(); mutable.project.name = 'detached'; assert.notEqual(mutable, view);
      assert.equal(editor.projectView().project.name, 'Read view');
      greeting(workspace).setFieldValue('Actual captured edit', 'TEXT'); editor.capture('Captured');
      assert.notEqual(editor.projectView(), view); assert.match(editor.compile().lua, /Actual captured edit/);
      assert.equal(await editor.undo(), true); assert.equal(editor.projectView().project.name, 'Read view');
    } finally { workspace.dispose(); }
  });
  it('admits asynchronous full capture through ordinary ownership, history and durable storage', async () => {
    const { editor, workspace } = setup();
    const compute = request => compileProjectCapture(Blockly, { ...request, version: 1, revision: 1 });
    try {
      await assert.rejects(editor.captureAsync('Before open', compute, 'en'), /PROJECT_EDITOR_NO_PROJECT/);
      await editor.adopt('Initial'); const before = editor.export();
      greeting(workspace).setFieldValue('Asynchronous edit', 'TEXT');
      const result = await editor.captureAsync('New name', compute, 'fr');
      assert.equal(result.supported, true); assert.deepEqual(result.diagnostics, []);
      assert.match(editor.compile().lua, /Asynchronous edit/); assert.equal(editor.project().semantics.dialogues[0].name, 'New name');
      result.project.project.name = 'borrowed mutation'; assert.doesNotMatch(editor.export(), /borrowed mutation/);
      await editor.save(); assert.equal(editor.hasUnsavedWork(), false);
      assert.equal(await editor.undo(), true); assert.equal(editor.export(), before);
      assert.equal(await editor.redo(), true); assert.match(editor.export(), /Asynchronous edit/);
      let opaqueId = 0;
      const opaque = projectFromOpaqueSource('return unknown()', 'lua', 'Opaque', targets, () => 'opaque-' + ++opaqueId, 'LUA_UNSUPPORTED_TOP_LEVEL');
      await editor.open(serializeNpcProject(opaque), opaque.semantics.dialogues[0].id);
      await assert.rejects(editor.captureAsync('Opaque', compute, 'en'), /PROJECT_EDITOR_READ_ONLY_VIEW/);
    } finally { workspace.dispose(); }
  });
  it('never admits stale captures after edits, selections, callbacks, synchronous exports or cancellations', async () => {
    for (const action of ['cancel', 'edit', 'select', 'sync', 'invalidate', 'guard', 'guard-invalidate', 'guard-select', 'guard-workspace']) {
      const { editor, workspace } = setup();
      try {
        await editor.adopt('Initial'); let resolve, guard = () => true;
        const pending = editor.captureAsync('Candidate', request => new Promise(done => {
          resolve = () => done(action === 'cancel' ? null : compileProjectCapture(Blockly, { ...request, version: 1, revision: 1 }));
        }), 'en', () => guard());
        if (action === 'edit') greeting(workspace).setFieldValue('Uncaptured newer edit', 'TEXT');
        if (action === 'select') await editor.select(editor.dialogueId());
        if (action === 'sync') { greeting(workspace).setFieldValue('Manual authoritative capture', 'TEXT'); editor.capture('Manual'); }
        if (action === 'invalidate') editor.invalidate();
        if (action === 'guard') guard = () => false;
        if (action === 'guard-invalidate') guard = () => { editor.invalidate(); return true; };
        if (action === 'guard-select') guard = () => { void editor.select(editor.dialogueId()); return true; };
        if (action === 'guard-workspace') guard = () => { greeting(workspace).setFieldValue('Reentrant live edit', 'TEXT'); return true; };
        const before = editor.export(); resolve(); assert.equal(await pending, null, action); assert.equal(editor.export(), before, action);
      } finally { workspace.dispose(); }
    }
  });
  it('refuses malformed, foreign or scope-changing capture results without losing the original', async () => {
    const { editor, workspace } = setup();
    try {
      await editor.adopt('Initial'); const before = editor.export();
      for (const mode of ['error', 'invalid', 'foreign', 'selection', 'supported', 'diagnostics', 'unsafe', 'scope', 'missing-scope']) {
        await assert.rejects(editor.captureAsync('Candidate', request => {
          const result = compileProjectCapture(Blockly, { ...request, version: 1, revision: 1 }), project = JSON.parse(result.project);
          if (mode === 'error') return { error: 'Capture refused' };
          if (mode === 'invalid') result.project = '{}';
          if (mode === 'foreign') { project.project.id = 'foreign-project'; result.project = serializeNpcProject(project); }
          if (mode === 'selection') { project.semantics.dialogues[0].id = 'foreign-dialogue'; result.project = serializeNpcProject(project); }
          if (mode === 'supported') result.supported = 'yes';
          if (mode === 'diagnostics') result.diagnostics = null;
          if (mode === 'unsafe') result.diagnostics = [undefined];
          if (mode === 'scope') { project.semantics.namespaces[0].projectId = 'foreign_scope'; result.project = serializeNpcProject(project); }
          if (mode === 'missing-scope') { project.semantics.namespaces = []; result.project = serializeNpcProject(project); }
          return result;
        }, 'en'), /Capture refused|INVALID_CAPTURE_RESULT|PROJECT_NOT_JSON|WORKSPACE_PERSISTENCE_SCOPE_CHANGED/);
        assert.equal(editor.export(), before, mode);
      }
    } finally { workspace.dispose(); }
  });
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
