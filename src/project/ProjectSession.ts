/** Whole-project history and revision-checked recovery, independent of Blockly or game saves. */
import { loadNpcProject, loadNpcProjectAsync, serializeNpcProject, prepareNpcProjectAsync, prepareNpcProjectLoadAsync, preparedProjectRead, readPreparedProjectLoad } from './NpcProject.js';
import { ProjectError } from './ProjectSchema.js';
import type { NpcProject } from './ProjectTypes.js';
import { assertServiceProjectUpdate, sameServiceHistorySnapshot, sameServiceHistoryProjection } from './ServiceUpdate.js';
import type { ServiceMigrationRequest } from './ServiceRevision.js';
import { freezeOwnedProjectRead } from './ProjectReadSnapshot.js';
import { ProjectHistoryText } from './ProjectHistory.js';

export interface ProjectCheckpoint {
  readonly version: 1;
  readonly projectId: string;
  readonly revision: number;
  readonly current: string;
  readonly history: readonly string[];
}
export interface ProjectStore {
  read(projectId: string): Promise<ProjectCheckpoint | undefined>;
  /** Implementations must check expected revision and write atomically, resolving only on commit. */
  write(projectId: string, expectedRevision: number, current: string, checkpoint: boolean): Promise<ProjectCheckpoint>;
}
/** Envelope validation alone is not project admission or a storage permission. */
export function validateProjectCheckpointEnvelope(value: ProjectCheckpoint, projectId: string): ProjectCheckpoint {
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new ProjectError('PROJECT_INVALID_CHECKPOINT');
  const fields = Object.getOwnPropertyDescriptors(value), keys = ['version', 'projectId', 'revision', 'current', 'history'];
  if (Object.getOwnPropertySymbols(value).length || Object.keys(fields).length !== keys.length
      || keys.some(key => !fields[key] || !Object.hasOwn(fields[key], 'value') || !fields[key].enumerable)) throw new ProjectError('PROJECT_INVALID_CHECKPOINT');
  if (value.version !== 1 || value.projectId !== projectId || !Number.isSafeInteger(value.revision)
      || value.revision < 1 || value.revision >= Number.MAX_SAFE_INTEGER || typeof value.current !== 'string'
      || !Array.isArray(value.history) || value.history.length > 20) {
    throw new ProjectError('PROJECT_INVALID_CHECKPOINT');
  }
  const entries = Object.getOwnPropertyDescriptors(value.history);
  if (Object.getOwnPropertySymbols(value.history).length || Object.keys(entries).length !== value.history.length + 1
      || Array.from({ length: value.history.length }, (_, index) => entries[String(index)])
        .some(entry => !entry || !Object.hasOwn(entry, 'value') || !entry.enumerable || typeof entry.value !== 'string')) throw new ProjectError('PROJECT_INVALID_CHECKPOINT');
  return value;
}

/** One complete invocation owns both the checked envelope and its parsed current project. */
export function readProjectCheckpoint(value: ProjectCheckpoint, projectId: string) {
  validateProjectCheckpointEnvelope(value, projectId);
  const loaded = loadNpcProject(value.current);
  if (!loaded.project || loaded.project.project.id !== projectId) throw new ProjectError('PROJECT_CHECKPOINT_IDENTITY');
  return { checkpoint: value, project: loaded.project };
}

/** Own the exact envelope before yielding; a caller-held DTO is never retained as authority. */
function snapshotProjectCheckpoint(value: ProjectCheckpoint, projectId: string): ProjectCheckpoint {
  validateProjectCheckpointEnvelope(value, projectId);
  return { version: 1, projectId: value.projectId, revision: value.revision,
    current: value.current, history: [...value.history] };
}

/** Independent complete receipt admission, without an unused canonical/frozen session snapshot. */
export async function readProjectCheckpointAsync(value: ProjectCheckpoint, projectId: string, yieldTask: () => Promise<void>) {
  const checkpoint = snapshotProjectCheckpoint(value, projectId);
  const loaded = await loadNpcProjectAsync(checkpoint.current, yieldTask);
  if (!loaded.project || loaded.project.project.id !== projectId) throw new ProjectError('PROJECT_CHECKPOINT_IDENTITY');
  return { checkpoint, project: loaded.project };
}

/** Startup alone consumes a privately prepared canonical/immutable snapshot. */
async function prepareProjectCheckpointAsync(value: ProjectCheckpoint, projectId: string, yieldTask: () => Promise<void>) {
  const checkpoint = snapshotProjectCheckpoint(value, projectId);
  const loaded = await prepareNpcProjectLoadAsync(checkpoint.current, yieldTask);
  if (!loaded.project || loaded.project.project.id !== projectId) throw new ProjectError('PROJECT_CHECKPOINT_IDENTITY');
  return { checkpoint, project: loaded.project, canonical: loaded.canonical };
}

export function validateProjectCheckpoint(value: ProjectCheckpoint, projectId: string): ProjectCheckpoint {
  return readProjectCheckpoint(value, projectId).checkpoint;
}

/** Caller must display failures; denied/quota storage never disables manual project export. */
export function createProjectSession(initial: NpcProject, store: ProjectStore, yieldTask: () => Promise<void> = async () => {}) {
  return createOwnedProjectSession(serializeNpcProject(initial), initial.project.id, store, yieldTask);
}

/** Only the exact codec-owned read of these bytes can avoid repeat admission.
 * A caller DTO or a different file always takes the full raw path. */
export async function createProjectSessionFromText(original: string, store: ProjectStore, yieldTask: () => Promise<void> = async () => {}, ownedRead?: unknown) {
  const read = preparedProjectRead(ownedRead);
  const admitted = read && (read.original === original || read.canonical === original)
    ? read : await prepareNpcProjectLoadAsync(original, yieldTask);
  return { diagnostics: admitted.diagnostics, session: admitted.project
    ? createOwnedProjectSession(admitted.canonical, admitted.project.project.id, store, yieldTask, admitted.project) : null };
}

/** Only the factories above can supply canonical bytes; the optional seed is privately deep-frozen. */
function createOwnedProjectSession(initialRaw: string, projectId: string, store: ProjectStore,
  yieldTask: () => Promise<void>, seed: NpcProject | null = null) {
  let current = initialRaw, revision = 0, generation = 0, ready = false, pending = 0;
  let saved: string | null = null, problem: unknown = null;
  let undo: ProjectHistoryText[] = [], redo: ProjectHistoryText[] = [], queue: Promise<unknown> = Promise.resolve();
  let currentHistory = new ProjectHistoryText(current), historyChunks: readonly string[] = [];
  let authorizedHistory: string | null = null;
  // Only these session-owned bytes can populate the single read snapshot.
  // Imports/updates/recovery still use their ordinary admission paths; callers
  // receive detached data and cannot invalidate or poison this internal value.
  let snapshotProject: NpcProject | null = seed;
  let frozen = seed !== null;
  const ownedProject = (): NpcProject => {
    // Every change of current bytes goes through commitCandidate, which also
    // installs its owned view. Recovery can produce distinct but equal large
    // strings. Reading the view must not repeatedly scan those strings.
    if (snapshotProject === null) {
      snapshotProject = loadNpcProject(current).project;
    }
    return snapshotProject!;
  };
  const readProject = (): NpcProject => structuredClone(ownedProject());
  const readView = (): NpcProject => {
    const project = ownedProject();
    if (!frozen) { freezeOwnedProjectRead(project); frozen = true; }
    return project;
  };
  // Even small receipts cross an await: own their envelope and parsed tree
  // before the first microtask, never retain a custom store/parser's mutable DTO.
  const readCheckpoint = (record: ProjectCheckpoint) => readProjectCheckpointAsync(record, projectId, yieldTask);
  const writeCheckpoint = async (raw: string, checkpoint: boolean) => {
    // Capture the dispatched revision's private view before the store can
    // yield or reenter. Validate the returned envelope independently. An
    // exact byte match to this codec-owned view proves the receipt's content
    // without building a second copy of the complete project.
    const project = snapshotProject;
    const received = await store.write(projectId, revision, raw, checkpoint);
    if (readPreparedProjectLoad(project, raw)) {
      const envelope = snapshotProjectCheckpoint(received, projectId);
      if (envelope.current === raw) return envelope;
      return (await readCheckpoint(envelope)).checkpoint;
    }
    return (await readCheckpoint(received)).checkpoint;
  };
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    pending++;
    const result = queue.then(task).catch(error => { problem = error; throw error; }).finally(() => pending--);
    queue = result.catch(() => {});
    return result;
  };
  const commitCandidate = (raw: string, recordHistory: boolean, project: NpcProject, prepared = true) => {
    // All internal strings originate from the bounded serializer or a validated
    // checkpoint, including undo/redo. There is no unchecked raw-import port here.
    // A supplied snapshot is private, fully loaded from these exact bytes in
    // this invocation. It never arrives through a public "already valid" flag.
    if (project.project.id !== projectId) throw new ProjectError('PROJECT_SESSION_IDENTITY');
    // Preserve the existing view identity for an exact same-byte revision.
    // Complete equality is checked at the write boundary, once per revision.
    const sameView = snapshotProject !== null && raw === current;
    if (!sameView) {
      snapshotProject = prepared ? project : freezeOwnedProjectRead(project);
      frozen = true;
    }
    if (recordHistory) { undo.push(currentHistory); if (undo.length > 20) undo.shift(); redo = []; }
    if (!sameView) current = raw;
    generation++;
    currentHistory = new ProjectHistoryText(current);
  };
  const adopt = (raw: string, recordHistory: boolean, project = loadNpcProject(raw).project!) => {
    const canonical = serializeNpcProject(project);
    commitCandidate(canonical, recordHistory, project, false);
  };
  const prepareHistory = (source: NpcProject, projected: NpcProject, expectedGeneration: number) => {
    if (generation !== expectedGeneration) throw new ProjectError('PROJECT_STALE_UPDATE');
    const original = loadNpcProject(serializeNpcProject(source)).project!, raw = serializeNpcProject(projected), candidate = loadNpcProject(raw).project!;
    if (![currentHistory, ...undo, ...redo, ...(authorizedHistory === null ? [] : [new ProjectHistoryText(authorizedHistory)])]
        .some(previous => sameServiceHistorySnapshot(loadNpcProject(previous.read()).project!, original))) throw new ProjectError('PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE');
    if (!sameServiceHistoryProjection(original, candidate)) throw new ProjectError('PROJECT_HISTORY_PROJECTION_CHANGED');
    return () => {
      if (generation !== expectedGeneration) throw new ProjectError('PROJECT_STALE_UPDATE');
      adopt(raw, true, candidate); authorizedHistory = null;
    };
  };
  return {
    project: readProject,
    /** Exact current-byte immutable presentation snapshot; never an edit token. */
    projectView: readView,
    export: () => current,
    /** A shared byte-exact read used by editor undo. It does not grant restore authority. */
    historyText: () => currentHistory.read,
    token: () => generation,
    problem: () => problem,
    hasUnsavedWork: () => pending > 0 || problem !== null || !ready || saved !== current,
    /** Never overwrite work changed during the read, even if it has the same serialized bytes again. */
    async start(restoreSaved = false) {
      const token = generation;
      try {
        const record = await store.read(projectId);
        if (generation !== token) throw new ProjectError('PROJECT_STALE_RECOVERY');
        if (record) {
          const admitted = await prepareProjectCheckpointAsync(record, projectId, yieldTask);
          if (generation !== token) throw new ProjectError('PROJECT_STALE_RECOVERY');
          if (admitted.checkpoint.current !== current && !restoreSaved) throw new ProjectError('PROJECT_RECOVERY_AVAILABLE');
          commitCandidate(admitted.canonical, false, admitted.project); revision = admitted.checkpoint.revision; saved = current;
        }
        ready = true; problem = null;
        return record !== undefined;
      } catch (error) { problem = error; throw error; }
    },
    /** Apply a complete draft only if the originating async computation is still current. */
    update(project: NpcProject, expectedGeneration = generation, migrations: readonly ServiceMigrationRequest[] = []) {
      if (generation !== expectedGeneration) throw new ProjectError('PROJECT_STALE_UPDATE');
      const raw = serializeNpcProject(project);
      const candidate = loadNpcProject(raw).project!;
      assertServiceProjectUpdate(ownedProject(), candidate, migrations);
      adopt(raw, true, candidate);
    },
    /**
     * Admit exact input bytes once, keeping the candidate private and immutable.
     * The returned commit is bound to this session and its originating generation;
     * it repeats live service authorization before touching history or authority.
     * This is not a caller-provided validation receipt or permission cache.
     */
    prepareUpdate(original: string, expectedGeneration = generation) {
      if (generation !== expectedGeneration) throw new ProjectError('PROJECT_STALE_UPDATE');
      const loaded = loadNpcProject(original);
      if (!loaded.project) return null;
      // A replaced host parser may return caller-owned objects. Never retain or
      // freeze those objects; only this detached, fully checked candidate escapes.
      const owned = structuredClone(loaded.project), raw = serializeNpcProject(owned), candidate = freezeOwnedProjectRead(owned);
      return Object.freeze({ project: candidate, commit: (migrations: readonly ServiceMigrationRequest[] = []) => {
        if (generation !== expectedGeneration) throw new ProjectError('PROJECT_STALE_UPDATE');
        assertServiceProjectUpdate(ownedProject(), candidate, migrations);
        commitCandidate(raw, true, candidate);
      } });
    },
    /** Paced complete text admission, with generation guards at every actual host yield. */
    async prepareUpdateAsync(original: string, yieldTask: () => Promise<void>, expectedGeneration = generation) {
      const currentGeneration = () => {
        if (generation !== expectedGeneration) throw new ProjectError('PROJECT_STALE_UPDATE');
      };
      currentGeneration();
      const admitted = await prepareNpcProjectAsync(original, async () => { await yieldTask(); currentGeneration(); });
      currentGeneration();
      if (!admitted) return null;
      // The editor and the session already own the same previous revision.
      // Compact that one exact source before synchronous publication, and
      // preserve the existing admission/generation boundary on every host task.
      const retained = await currentHistory.retain(historyChunks, async () => { await yieldTask(); currentGeneration(); });
      currentGeneration();
      historyChunks = retained;
      return Object.freeze({ project: admitted.project, commit: (migrations: readonly ServiceMigrationRequest[] = []) => {
        currentGeneration();
        assertServiceProjectUpdate(ownedProject(), admitted.project, migrations);
        commitCandidate(admitted.canonical, true, admitted.project);
      } });
    },
    /** Restore only recorded history/current authority; a newly authored rule is not a rollback. */
    restoreHistory(project: NpcProject, expectedGeneration = generation) {
      prepareHistory(project, project, expectedGeneration)();
    },
    /** Validate the exact checked projection BEFORE any host workspace mutation. */
    prepareHistoryRestore: (source: NpcProject, projected: NpcProject, expectedGeneration = generation) => prepareHistory(source, projected, expectedGeneration),
    /** Read a real saved checkpoint before authorizing one explicit history replacement. */
    async authorizeSavedHistory(project: NpcProject, expectedGeneration = generation) {
      const raw = serializeNpcProject(project), candidate = loadNpcProject(raw).project!;
      const record = await store.read(projectId);
      if (generation !== expectedGeneration) throw new ProjectError('PROJECT_STALE_UPDATE');
      if (!record) throw new ProjectError('PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE');
      const admitted = await readCheckpoint(record);
      if (generation !== expectedGeneration) throw new ProjectError('PROJECT_STALE_UPDATE');
      if (admitted.checkpoint.revision !== revision) throw new ProjectError('PROJECT_STALE_RECOVERY');
      if (!admitted.checkpoint.history.some(previous => {
        const loaded = loadNpcProject(previous);
        return loaded.project !== null && sameServiceHistorySnapshot(loaded.project, candidate);
      })) throw new ProjectError('PROJECT_HISTORY_SNAPSHOT_UNAVAILABLE');
      authorizedHistory = raw;
    },
    undo() {
      const previous = undo.pop(); if (previous === undefined) return false;
      redo.push(currentHistory); adopt(previous.read(), false); return true;
    },
    redo() {
      const next = redo.pop(); if (next === undefined) return false;
      undo.push(currentHistory); adopt(next.read(), false); return true;
    },
    save: (checkpoint = false) => enqueue(async () => {
      if (!ready) throw new ProjectError('PROJECT_RECOVERY_NOT_READY');
      const raw = current;
      if (raw !== saved || checkpoint) {
        const record = await writeCheckpoint(raw, checkpoint);
        if (record.current !== raw || record.revision !== revision + 1) throw new ProjectError('PROJECT_INVALID_WRITE_RECEIPT');
        revision = record.revision; saved = raw;
      }
      problem = null;
    }),
    /** Confirmation happens before checkpoint creation; edits while saving cancel the replacement. */
    replace: (project: NpcProject, confirm: () => boolean) => enqueue(async () => {
      const raw = serializeNpcProject(project), loaded = loadNpcProject(raw);
      if (!loaded.project || project.project.id !== projectId) throw new ProjectError('PROJECT_SESSION_IDENTITY');
      if (!confirm()) return false;
      assertServiceProjectUpdate(ownedProject(), loaded.project);
      if (!ready) throw new ProjectError('PROJECT_RECOVERY_NOT_READY');
      const token = generation, before = current;
      const record = await writeCheckpoint(before, true);
      if (record.current !== before || record.revision !== revision + 1) throw new ProjectError('PROJECT_INVALID_WRITE_RECEIPT');
      revision = record.revision; saved = before;
      if (generation !== token) throw new ProjectError('PROJECT_STALE_REPLACEMENT');
      adopt(raw, true, loaded.project); problem = null; return true;
    }),
    savedHistory: () => store.read(projectId),
  };
}
