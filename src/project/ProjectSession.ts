/** Whole-project history and revision-checked recovery, independent of Blockly or game saves. */
import { loadNpcProject, serializeNpcProject } from './NpcProject.js';
import { ProjectError } from './ProjectSchema.js';
import type { NpcProject } from './ProjectTypes.js';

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
export function validateProjectCheckpoint(value: ProjectCheckpoint, projectId: string): ProjectCheckpoint {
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
  const loaded = loadNpcProject(value.current);
  if (!loaded.project || loaded.project.project.id !== projectId) throw new ProjectError('PROJECT_CHECKPOINT_IDENTITY');
  return value;
}

/** Caller must display failures; denied/quota storage never disables manual project export. */
export function createProjectSession(initial: NpcProject, store: ProjectStore) {
  let current = serializeNpcProject(initial), revision = 0, generation = 0, ready = false, pending = 0;
  let saved: string | null = null, problem: unknown = null;
  let undo: string[] = [], redo: string[] = [], queue: Promise<unknown> = Promise.resolve();
  const projectId = initial.project.id;
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    pending++;
    const result = queue.then(task).catch(error => { problem = error; throw error; }).finally(() => pending--);
    queue = result.catch(() => {});
    return result;
  };
  const adopt = (raw: string, recordHistory: boolean) => {
    // All internal strings originate from the bounded serializer or a validated
    // checkpoint, including undo/redo. There is no unchecked raw-import port here.
    const project = loadNpcProject(raw).project!;
    if (project.project.id !== projectId) throw new ProjectError('PROJECT_SESSION_IDENTITY');
    if (recordHistory) { undo.push(current); if (undo.length > 20) undo.shift(); redo = []; }
    current = serializeNpcProject(project); generation++;
  };
  return {
    project: () => loadNpcProject(current).project!,
    export: () => current,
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
          validateProjectCheckpoint(record, projectId);
          if (record.current !== current && !restoreSaved) throw new ProjectError('PROJECT_RECOVERY_AVAILABLE');
          adopt(record.current, false); revision = record.revision; saved = current;
        }
        ready = true; problem = null;
        return record !== undefined;
      } catch (error) { problem = error; throw error; }
    },
    /** Apply a complete draft only if the originating async computation is still current. */
    update(project: NpcProject, expectedGeneration = generation) {
      if (generation !== expectedGeneration) throw new ProjectError('PROJECT_STALE_UPDATE');
      adopt(serializeNpcProject(project), true);
    },
    undo() {
      const previous = undo.pop(); if (previous === undefined) return false;
      redo.push(current); adopt(previous, false); return true;
    },
    redo() {
      const next = redo.pop(); if (next === undefined) return false;
      undo.push(current); adopt(next, false); return true;
    },
    save: (checkpoint = false) => enqueue(async () => {
      if (!ready) throw new ProjectError('PROJECT_RECOVERY_NOT_READY');
      const raw = current;
      if (raw !== saved || checkpoint) {
        const record = validateProjectCheckpoint(await store.write(projectId, revision, raw, checkpoint), projectId);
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
      if (!ready) throw new ProjectError('PROJECT_RECOVERY_NOT_READY');
      const token = generation, before = current;
      const record = validateProjectCheckpoint(await store.write(projectId, revision, before, true), projectId);
      if (record.current !== before || record.revision !== revision + 1) throw new ProjectError('PROJECT_INVALID_WRITE_RECEIPT');
      revision = record.revision; saved = before;
      if (generation !== token) throw new ProjectError('PROJECT_STALE_REPLACEMENT');
      adopt(raw, true); problem = null; return true;
    }),
    savedHistory: () => store.read(projectId),
  };
}
