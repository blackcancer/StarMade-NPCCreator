/** Browser project authority. Blockly is a checked view and an explicit edit adapter only. */
import { loadNpcProject, loadNpcProjectAsync, compileProjectDialogue, validateNpcProject } from '../../src/project/NpcProject.ts';
import { DIALOGUE_SQL_READ_BATCH_OPTIONS } from '../../src/core/DialogueIR.ts';
import { createProjectSession, createProjectSessionFromText } from '../../src/project/ProjectSession.ts';
import { captureProjectWorkspace, importProjectWorkspace } from './projectWorkspace.js';
import { projectBlocklyProjection } from './projectProjection.js';
import { prepareWorkspaceReplacement, validateWorkspaceState, loadWorkspaceSilently } from './workspaceImport.js';
import { compileWorkspace } from './compileWorkspace.js';
import { assertServiceProjectUpdate } from '../../src/project/ServiceUpdate.ts';
import { isDialogueRootBlock } from './resultRoutes.js';
import { assertProjectJson } from '../../src/project/ProjectSchema.ts';
import { PROJECT_PACED_BYTES } from '../../src/project/ProjectWork.ts';

// This chooses scheduling only; both paths perform complete fresh admission.
// Small documents keep the existing synchronous pre-await host contract.

export function createProjectEditor({ Blockly, workspace, store, targets, allocate, manualCheckpoint, saveNavigation = async () => {}, report = () => {}, yieldTask = () => Promise.resolve(), settlePublication = async () => {}, publicationPending = () => false, projectProjection = null }) {
  let active = null, generation = 0, pendingOriginal = null;
  let pendingSaves = 0, navigationProblem = null;
  let persistenceQueue = Promise.resolve();
  const manualSessions = new WeakSet();
  let undo = [], redo = [];
  // History retains the exact checkpoint bytes. Keeping each immutable parsed
  // tree as well retains every node, presentation object and lookup ancestor
  // across repeated large edits, even though only the current view needs them.
  const snapshot = () => active && { session: active.session, dialogueId: active.dialogueId, source: active.session.historyText() };
  const remember = before => { if (before) { undo.push(before); undo = undo.slice(-20); } redo = []; };
  const changed = token => { if (generation !== token) throw new Error('PROJECT_EDITOR_STALE_OPERATION'); };
  const view = (project, dialogueId) => dialogueId === null && project.semantics.dialogues.length === 0
    ? { project, state: { blocks: { languageVersion: 0, blocks: [] } }, editable: false,
      diagnostics: [{ severity: 'error', code: 'PROJECT_DIALOGUE_NOT_FOUND', entityId: null, property: 'dialogueId' }] }
    : projectBlocklyProjection(Blockly, project, dialogueId, allocate);
  const pacedView = project => projectProjection !== null && JSON.stringify(project).length > PROJECT_PACED_BYTES
    && project.semantics.dialogues.length !== 0;
  const viewAsync = (project, dialogueId, token) => projectProjection(project, dialogueId, allocate, async () => {
    await yieldTask(); changed(token);
  });
  const unchangedWorkspace = before => {
    if (JSON.stringify(Blockly.serialization.workspaces.save(workspace)) !== before) throw new Error('PROJECT_EDITOR_STALE_OPERATION');
  };
  // Publication follows activation; pre-open public operations never call it.
  const unsaved = () => Boolean(active && (pendingSaves > 0 || navigationProblem !== null || active.session.hasUnsavedWork() || publicationPending()));
  const publish = () => report({ projectId: active.session.projectView().project.id, dialogueId: active.dialogueId,
    unsaved: unsaved(), problem: active.session.problem() ?? navigationProblem });
  const unavailable = error => ['SecurityError', 'QuotaExceededError'].includes(error.name)
    || error.message.startsWith('PROJECT_STORAGE_UNAVAILABLE');
  const persist = checkpoint => {
    const session = active.session, current = session.export(), dialogueId = active.dialogueId;
    pendingSaves++;
    const execute = async () => {
      try {
        // Capture session/selection and register pending ownership BEFORE yielding.
        // Separate large fresh storage admission from the committing UI task;
        // never coalesce checkpoints or cancel an already-owned durable save.
        // Scheduler denial is not storage denial or manual-backup permission.
        if (current.length > PROJECT_PACED_BYTES) await yieldTask();
        try {
          // Retry actual storage after denial; a newly available divergent or corrupt
          // recovery record is still blocking, never reclassified as manual mode.
          if (manualSessions.has(session)) { await session.start(); manualSessions.delete(session); }
          await session.save(checkpoint);
          try { await saveNavigation(session.projectView().project.id, dialogueId); navigationProblem = null; }
          catch (error) { navigationProblem = error; throw error; }
        } catch (error) {
          if (!checkpoint || !unavailable(error) || !manualCheckpoint) throw error;
          const receipt = await manualCheckpoint({ projectId: session.projectView().project.id, current });
          if (!receipt || receipt.confirmed !== true || receipt.current !== current) throw new Error('PROJECT_EDITOR_MANUAL_BACKUP_UNCONFIRMED');
          // This acknowledges an explicit user-owned backup, not an IndexedDB save.
          // The session remains unsaved and retains its storage problem.
        }
        // The local UI publication is part of the complete acknowledgement, not
        // a storage mutation. Its failure must not grant a manual-storage bypass.
        await settlePublication();
      } finally { pendingSaves--; publish(); }
    };
    // Serialize the complete receipt, not only the underlying project write:
    // a delayed navigation commit must never replace a newer selection.
    const result = persistenceQueue.then(execute);
    persistenceQueue = result.catch(() => {});
    return result;
  };
  const open = async (original, dialogueId, confirm = () => true, restoreSaved = false, migrations = [], restoreHistory = false, ownedRead) => {
    const token = ++generation;
    const viewBefore = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
    pendingOriginal = original;
    const prepared = typeof original === 'string' && original.length > PROJECT_PACED_BYTES
      ? await createProjectSessionFromText(original, store, yieldTask, ownedRead) : null;
    const loaded = prepared ? { project: prepared.session?.projectView() ?? null, diagnostics: prepared.diagnostics } : loadNpcProject(original);
    changed(token);
    if (!loaded.project) return { opened: false, readOnly: true, diagnostics: loaded.diagnostics };
    // No first-dialogue heuristic, even for a single NPC with several dialogues.
    if (!(dialogueId === null && loaded.project.semantics.dialogues.length === 0)
        && !loaded.project.semantics.dialogues.some(item => item.id === dialogueId)) throw new Error('PROJECT_EDITOR_DIALOGUE_SELECTION_REQUIRED');
    if (!confirm()) return { opened: false, readOnly: false, diagnostics: [] };
    const before = snapshot();
    const sameIdentity = active?.session.projectView().project.id === loaded.project.project.id;
    if (restoreHistory && !sameIdentity) throw new Error('PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE');
    if (sameIdentity) {
      const current = active.session.projectView();
      if (restoreHistory) await active.session.authorizeSavedHistory(loaded.project);
      else assertServiceProjectUpdate(current, loaded.project, migrations);
      const scope = (project, dialogue) => {
        const namespace = project.semantics.namespaces.find(item => item.id === dialogue.namespaceRef);
        return namespace ? JSON.stringify([namespace.projectId, namespace.moduleId]) : null;
      };
      for (const dialogue of current.semantics.dialogues) {
        const next = loaded.project.semantics.dialogues.find(item => item.id === dialogue.id);
        // Editing project JSON is not a progression-cloning/migration authority.
        if (next && scope(current, dialogue) !== scope(loaded.project, next)) throw new Error('WORKSPACE_PERSISTENCE_SCOPE_CHANGED');
      }
      for (const quest of current.semantics.quests) {
        const next = loaded.project.semantics.quests.find(item => item.id === quest.id);
        // A campaign owner can differ from every dialogue namespace. Protect
        // its stable address/profile independently; JSON editing is not a
        // progression migration or implicit legacy-to-structured conversion.
        if (next && (quest.profile === 'structured-quest/v1' || next.profile === 'structured-quest/v1')
            && (scope(current, quest) !== scope(loaded.project, next)
              || quest.storageKey !== next.storageKey || quest.profile !== next.profile)) {
          throw new Error('WORKSPACE_PERSISTENCE_SCOPE_CHANGED');
        }
      }
    }
    const session = sameIdentity ? active.session : prepared?.session ?? createProjectSession(loaded.project, store, yieldTask);
    try { if (!sameIdentity) await session.start(restoreSaved); }
    catch (error) {
      // Manual file editing remains available where persistence is genuinely
      // unavailable. A corrupt record, conflicting saved file or storage block
      // never grants permission to overwrite recovery data.
      if (!unavailable(error)) throw error;
      manualSessions.add(session);
    }
    changed(token);
    unchangedWorkspace(viewBefore);
    const nextProject = sameIdentity ? loaded.project : session.projectView();
    const projection = pacedView(nextProject) ? await viewAsync(nextProject, dialogueId, token) : view(nextProject, dialogueId);
    changed(token); unchangedWorkspace(viewBefore);
    const commit = prepareWorkspaceReplacement(Blockly, workspace, projection.state, () => true);
    const restore = restoreHistory ? session.prepareHistoryRestore(nextProject, projection.project) : null;
    if (active) await persist(true);
    changed(token);
    commit();
    if (restore) restore();
    else if (sameIdentity || projection.project !== nextProject) session.update(projection.project, session.token(), migrations);
    active = { session, dialogueId, editable: projection.editable, diagnostics: projection.diagnostics };
    remember(before); pendingOriginal = null; generation++; publish();
    return { opened: true, readOnly: !projection.editable, diagnostics: [...loaded.diagnostics, ...projection.diagnostics] };
  };
  const travel = async direction => {
    const from = direction === 'undo' ? undo : redo, to = direction === 'undo' ? redo : undo;
    const target = from.at(-1);
    if (!target) return false;
    const token = ++generation, before = snapshot(), viewBefore = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
    const raw = target.source();
    const restored = raw.length > PROJECT_PACED_BYTES
      ? await loadNpcProjectAsync(raw, async () => { await yieldTask(); changed(token); })
      : loadNpcProject(raw);
    changed(token);
    if (!restored.project) throw new Error('PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE');
    const projection = pacedView(restored.project) ? await viewAsync(restored.project, target.dialogueId, token) : view(restored.project, target.dialogueId);
    changed(token); unchangedWorkspace(viewBefore);
    const commit = prepareWorkspaceReplacement(Blockly, workspace, projection.state, () => true);
    const restore = target.session.prepareHistoryRestore(restored.project, projection.project);
    await persist(true); changed(token);
    commit();
    restore();
    active = { session: target.session, dialogueId: target.dialogueId, editable: projection.editable, diagnostics: projection.diagnostics };
    from.pop(); to.push(before); generation++; publish(); return true;
  };
  const captureSnapshot = () => {
    if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT');
    if (!active.editable) throw new Error('PROJECT_EDITOR_READ_ONLY_VIEW');
    const token = generation, owner = active, before = snapshot(), original = owner.session.export(), project = owner.session.projectView();
    const source = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
    return { token, owner, before, original, project, source };
  };
  // Only the two controller-owned ports below can supply this private snapshot.
  // Actual complete workspace bytes are still rechecked before any adoption.
  const captureReadView = async (name, compute, locale, isCurrent, owned, paceDispatch = false) => {
    const { token, owner, before, original, project, source } = owned;
    // Keep ownership of the exact native snapshot across the task boundary.
    // The full content checks below still bracket admission and publication.
    const owns = () => isCurrent() && active === owner && active.session.export() === original && generation === token;
    if (paceDispatch) {
      await yieldTask();
      if (!owns()) return null;
    }
    const request = Object.freeze({ project: original, workspace: source, name, dialogueId: owner.dialogueId,
      allocationPrefix: allocate(), locale });
    const result = await compute(request);
    if (result === null) return null;
    await yieldTask();
    // The predicate can reenter the editor. Always check private ownership and
    // actual complete workspace bytes after it, at every publication boundary.
    const current = () => owns() && JSON.stringify(Blockly.serialization.workspaces.save(workspace)) === source;
    if (!current()) return null;
    if (result.error) throw new Error(result.error);
    const cancelled = {};
    let prepared;
    try {
      const descriptor = Object.getOwnPropertyDescriptor(result, 'project');
      if (typeof descriptor?.value === 'string' && descriptor.value.length > PROJECT_PACED_BYTES) {
        // Own the actual primitive before this extra host task. A mutable
        // result slot cannot redirect later admission. Accessor/inherited ports
        // retain their established read/coercion path below; no DTO is trusted.
        const original = descriptor.value;
        await yieldTask();
        if (!owns()) return null;
        prepared = await owner.session.prepareUpdateAsync(original, async () => {
          await yieldTask();
          if (!owns()) throw cancelled;
        });
      } else if (typeof result.project === 'string' && result.project.length > PROJECT_PACED_BYTES)
        prepared = await owner.session.prepareUpdateAsync(result.project, async () => {
          await yieldTask();
          // Internal admission has no publication side effect. Check ownership
          // here; the complete actual workspace is checked again before adoption.
          // Re-serializing thousands of native blocks at every work quantum would
          // itself monopolize input, without authorizing any additional mutation.
          if (!owns()) throw cancelled;
        });
      else prepared = owner.session.prepareUpdate(result.project);
    } catch (error) { if (error === cancelled) return null; throw error; }
    await yieldTask();
    if (!current()) return null;
    if (!prepared || prepared.project.project.id !== project.project.id
        || !prepared.project.semantics.dialogues.some(item => item.id === owner.dialogueId)
        || typeof result.supported !== 'boolean' || !Array.isArray(result.diagnostics)) throw new Error('INVALID_CAPTURE_RESULT');
    assertProjectJson(result.diagnostics);
    for (const namespace of project.semantics.namespaces) {
      const next = prepared.project.semantics.namespaces.find(item => item.id === namespace.id);
      if (!next || next.projectId !== namespace.projectId || next.moduleId !== namespace.moduleId) throw new Error('WORKSPACE_PERSISTENCE_SCOPE_CHANGED');
    }
    // Admission, service pins, history and storage/CAS stay on the host. No
    // scheduling boundary follows these fresh guards before the atomic update.
    prepared.commit(); active.diagnostics = structuredClone(result.diagnostics);
    remember(before); generation++; publish();
    return { project: active.session.projectView(), supported: result.supported, diagnostics: active.diagnostics };
  };
  const captureReadViewAsync = async (name, compute, locale, isCurrent = () => true) => captureReadView(name, compute, locale, isCurrent, captureSnapshot());
  return {
    open,
    /** Invalidate asynchronous replacement without pretending an uncommitted edit is business data. */
    invalidate: () => { generation++; },
    /** Read-only provenance for pre-admission async UI work, never an edit permission. */
    operationToken: () => generation,
    project: () => active?.session.project() ?? null,
    projectView: () => active?.session.projectView() ?? null,
    /** Bind a read to actual private ownership; never accept caller data or grant edit permission. */
    authoringSnapshot: () => active ? { project: active.session.projectView(), original: active.session.export(),
      dialogueId: active.dialogueId, operation: generation } : null,
    dialogueId: () => active?.dialogueId ?? null,
    editable: () => Boolean(active?.editable),
    diagnostics: () => active?.diagnostics ?? [],
    original: () => pendingOriginal,
    export: () => { if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT'); return active.session.export(); },
    hasUnsavedWork: unsaved,
    /** Explicit conversion keeps the current workspace untouched until the complete model is staged. */
    async adopt(name, confirm = () => true) {
      const source = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
      const migrated = importProjectWorkspace(Blockly, source, name, targets, allocate);
      return open(JSON.stringify(migrated.project), migrated.project.semantics.dialogues[0].id, confirm);
    },
    /** Called for user edits only. Loads are event-suppressed by the replacement boundary. */
    capture(name) {
      if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT');
      if (!active.editable) throw new Error('PROJECT_EDITOR_READ_ONLY_VIEW');
      const before = snapshot();
      const migrated = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)),
        // Editing an imported project retains its declared target profile. The
        // host defaults apply only to new projects, not an implicit migration.
        name, active.session.projectView().semantics.targets, allocate, active.session.projectView(), active.dialogueId);
      active.session.update(migrated.project); active.diagnostics = migrated.diagnostics; remember(before); generation++; publish();
      return migrated;
    },
    /** Internal render-only capture port; the complete result project is immutable. */
    captureReadViewAsync,
    /** Internal changed-only capture owns the no-op check and initial native read together. */
    captureChangedReadViewAsync: (name, compute, locale, isCurrent = () => true, run = action => action()) => {
      const owned = captureSnapshot();
      if (owned.project.semantics.dialogues.find(dialogue => dialogue.id === owned.owner.dialogueId).name === name
          && JSON.stringify(owned.project.presentation.workspaces[owned.owner.dialogueId]) === owned.source) return null;
      // The host registers the complete job before compute can reenter or
      // retire it. The callback receives a private operation, never its data.
      return run(() => captureReadView(name, compute, locale, isCurrent, owned, owned.original.length > PROJECT_PACED_BYTES));
    },
    /** Public capture keeps its existing detached mutable result. */
    async captureAsync(name, compute, locale, isCurrent = () => true) {
      const result = await captureReadViewAsync(name, compute, locale, isCurrent);
      return result === null ? null : { ...result, project: structuredClone(result.project) };
    },
    /** Generation never consults the Blockly cache. */
    compile: locale => {
      if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT');
      return compileProjectDialogue(active.session.projectView(), active.dialogueId ?? '', locale, DIALOGUE_SQL_READ_BATCH_OPTIONS);
    },
    /** Explicit compatibility export reads retained business source, never presentation fields. */
    compileLegacy() {
      if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT');
      const project = active.session.projectView(), dialogue = project.semantics.dialogues.find(item => item.id === active.dialogueId);
      if (validateNpcProject(project).length) throw new Error('PROJECT_LEGACY_EXPORT_UNAVAILABLE');
      const node = project.semantics.nodes.find(item => item.id === dialogue?.rootNodeRef);
      const unit = project.preservation.opaque.find(item => item.id === node?.opaqueRef);
      const original = project.preservation.originals.find(item => item.id === unit?.originalRef);
      if (node?.kind !== 'opaque' || unit?.code !== 'WORKSPACE_UNSUPPORTED_SEMANTICS' || unit.ownerRef !== node.id
          || original?.kind !== 'workspace' || unit.start !== 0 || unit.end !== original.source.length) throw new Error('PROJECT_LEGACY_EXPORT_UNAVAILABLE');
      const staging = new Blockly.Workspace();
      try {
        const state = JSON.parse(original.source);
        validateWorkspaceState(Blockly, state);
        loadWorkspaceSilently(Blockly, state, staging);
        const namespace = project.semantics.namespaces.find(item => item.id === dialogue.namespaceRef);
        const root = staging.getTopBlocks(false).find(block => isDialogueRootBlock(block) && block.isEnabled());
        if (!namespace || root?.getFieldValue('PROJECT_ID') !== namespace.projectId || root?.getFieldValue('MODULE_ID') !== namespace.moduleId) throw new Error('WORKSPACE_PERSISTENCE_SCOPE_CHANGED');
        return { ...compileWorkspace(staging, dialogue.name), legacy: true };
      } finally { staging.dispose(); }
    },
    save: (checkpoint = false) => { if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT'); return persist(checkpoint); },
    history: () => { if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT'); return active.session.savedHistory(); },
    async select(dialogueId) {
      if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT');
      const token = ++generation, viewBefore = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
      const project = active.session.projectView();
      const projection = pacedView(project) ? await viewAsync(project, dialogueId, token) : view(project, dialogueId);
      changed(token); unchangedWorkspace(viewBefore);
      const commit = prepareWorkspaceReplacement(Blockly, workspace, projection.state, () => true);
      commit();
      if (projection.project !== project) active.session.update(projection.project);
      active = { ...active, dialogueId, editable: projection.editable, diagnostics: projection.diagnostics }; generation++; publish();
    },
    undo: () => travel('undo'),
    redo: () => travel('redo'),
  };
}
