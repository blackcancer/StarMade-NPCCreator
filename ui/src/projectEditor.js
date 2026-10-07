/** Browser project authority. Blockly is a checked view and an explicit edit adapter only. */
import { loadNpcProject, compileProjectDialogue, validateNpcProject } from '../../src/project/NpcProject.ts';
import { createProjectSession } from '../../src/project/ProjectSession.ts';
import { captureProjectWorkspace, importProjectWorkspace } from './projectWorkspace.js';
import { projectBlocklyProjection } from './projectProjection.js';
import { prepareWorkspaceReplacement, validateWorkspaceState, loadWorkspaceSilently } from './workspaceImport.js';
import { compileWorkspace } from './compileWorkspace.js';
import { assertServiceProjectUpdate } from '../../src/project/ServiceUpdate.ts';

export function createProjectEditor({ Blockly, workspace, store, targets, allocate, manualCheckpoint, saveNavigation = async () => {}, report = () => {} }) {
  let active = null, generation = 0, pendingOriginal = null;
  let pendingSaves = 0, navigationProblem = null;
  let persistenceQueue = Promise.resolve();
  const manualSessions = new WeakSet();
  let undo = [], redo = [];
  const snapshot = () => active && { ...active, project: active.session.project() };
  const remember = before => { if (before) { undo.push(before); undo = undo.slice(-20); } redo = []; };
  const changed = token => { if (generation !== token) throw new Error('PROJECT_EDITOR_STALE_OPERATION'); };
  const view = (project, dialogueId) => dialogueId === null && project.semantics.dialogues.length === 0
    ? { project, state: { blocks: { languageVersion: 0, blocks: [] } }, editable: false,
      diagnostics: [{ severity: 'error', code: 'PROJECT_DIALOGUE_NOT_FOUND', entityId: null, property: 'dialogueId' }] }
    : projectBlocklyProjection(Blockly, project, dialogueId, allocate);
  // Publication follows activation; pre-open public operations never call it.
  const unsaved = () => Boolean(active && (pendingSaves > 0 || navigationProblem !== null || active.session.hasUnsavedWork()));
  const publish = () => report({ projectId: active.session.project().project.id, dialogueId: active.dialogueId,
    unsaved: unsaved(), problem: active.session.problem() ?? navigationProblem });
  const unavailable = error => ['SecurityError', 'QuotaExceededError'].includes(error.name)
    || error.message.startsWith('PROJECT_STORAGE_UNAVAILABLE');
  const persist = checkpoint => {
    const session = active.session, current = session.export(), dialogueId = active.dialogueId;
    pendingSaves++;
    const execute = async () => {
    try {
      // Retry actual storage after denial; a newly available divergent or corrupt
      // recovery record is still blocking, never reclassified as manual mode.
      if (manualSessions.has(session)) { await session.start(); manualSessions.delete(session); }
      await session.save(checkpoint);
      try { await saveNavigation(session.project().project.id, dialogueId); navigationProblem = null; }
      catch (error) { navigationProblem = error; throw error; }
    } catch (error) {
      if (!checkpoint || !unavailable(error) || !manualCheckpoint) throw error;
      const receipt = await manualCheckpoint({ projectId: session.project().project.id, current });
      if (!receipt || receipt.confirmed !== true || receipt.current !== current) throw new Error('PROJECT_EDITOR_MANUAL_BACKUP_UNCONFIRMED');
      // This acknowledges an explicit user-owned backup, not an IndexedDB save.
      // The session remains unsaved and retains its storage problem.
    } finally { pendingSaves--; publish(); }
    };
    // Serialize the complete receipt, not only the underlying project write:
    // a delayed navigation commit must never replace a newer selection.
    const result = persistenceQueue.then(execute);
    persistenceQueue = result.catch(() => {});
    return result;
  };
  const open = async (original, dialogueId, confirm = () => true, restoreSaved = false, migrations = [], restoreHistory = false) => {
    const token = ++generation;
    const viewBefore = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
    pendingOriginal = original;
    const loaded = loadNpcProject(original);
    if (!loaded.project) return { opened: false, readOnly: true, diagnostics: loaded.diagnostics };
    // No first-dialogue heuristic, even for a single NPC with several dialogues.
    if (!(dialogueId === null && loaded.project.semantics.dialogues.length === 0)
        && !loaded.project.semantics.dialogues.some(item => item.id === dialogueId)) throw new Error('PROJECT_EDITOR_DIALOGUE_SELECTION_REQUIRED');
    if (!confirm()) return { opened: false, readOnly: false, diagnostics: [] };
    const before = snapshot();
    const sameIdentity = active?.session.project().project.id === loaded.project.project.id;
    if (restoreHistory && !sameIdentity) throw new Error('PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE');
    if (sameIdentity) {
      const current = active.session.project();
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
    const session = sameIdentity ? active.session : createProjectSession(loaded.project, store);
    try { if (!sameIdentity) await session.start(restoreSaved); }
    catch (error) {
      // Manual file editing remains available where persistence is genuinely
      // unavailable. A corrupt record, conflicting saved file or storage block
      // never grants permission to overwrite recovery data.
      if (!unavailable(error)) throw error;
      manualSessions.add(session);
    }
    changed(token);
    if (JSON.stringify(Blockly.serialization.workspaces.save(workspace)) !== viewBefore) throw new Error('PROJECT_EDITOR_STALE_OPERATION');
    const nextProject = sameIdentity ? loaded.project : session.project();
    const projection = view(nextProject, dialogueId);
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
    const token = ++generation, before = snapshot();
    const projection = view(target.project, target.dialogueId);
    const commit = prepareWorkspaceReplacement(Blockly, workspace, projection.state, () => true);
    const restore = target.session.prepareHistoryRestore(target.project, projection.project);
    await persist(true); changed(token);
    commit();
    restore();
    active = { session: target.session, dialogueId: target.dialogueId, editable: projection.editable, diagnostics: projection.diagnostics };
    from.pop(); to.push(before); generation++; publish(); return true;
  };
  return {
    open,
    /** Invalidate asynchronous replacement without pretending an uncommitted edit is business data. */
    invalidate: () => { generation++; },
    project: () => active?.session.project() ?? null,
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
        name, active.session.project().semantics.targets, allocate, active.session.project(), active.dialogueId);
      active.session.update(migrated.project); active.diagnostics = migrated.diagnostics; remember(before); generation++; publish();
      return migrated;
    },
    /** Generation never consults the Blockly cache. */
    compile: locale => {
      if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT');
      return compileProjectDialogue(active.session.project(), active.dialogueId ?? '', locale);
    },
    /** Explicit compatibility export reads retained business source, never presentation fields. */
    compileLegacy() {
      if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT');
      const project = active.session.project(), dialogue = project.semantics.dialogues.find(item => item.id === active.dialogueId);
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
        const root = staging.getTopBlocks(false).find(block => ['npc_greeting', 'npc_cond_greeting'].includes(block.type) && block.isEnabled());
        if (!namespace || root?.getFieldValue('PROJECT_ID') !== namespace.projectId || root?.getFieldValue('MODULE_ID') !== namespace.moduleId) throw new Error('WORKSPACE_PERSISTENCE_SCOPE_CHANGED');
        return { ...compileWorkspace(staging, dialogue.name), legacy: true };
      } finally { staging.dispose(); }
    },
    save: (checkpoint = false) => { if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT'); return persist(checkpoint); },
    history: () => { if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT'); return active.session.savedHistory(); },
    async select(dialogueId) {
      if (!active) throw new Error('PROJECT_EDITOR_NO_PROJECT');
      const project = active.session.project(), projection = view(project, dialogueId);
      const commit = prepareWorkspaceReplacement(Blockly, workspace, projection.state, () => true);
      commit();
      if (projection.project !== project) active.session.update(projection.project);
      active = { ...active, dialogueId, editable: projection.editable, diagnostics: projection.diagnostics }; generation++; publish();
    },
    undo: () => travel('undo'),
    redo: () => travel('redo'),
  };
}
