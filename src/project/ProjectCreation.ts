/** @fileoverview Explicit append-only project authoring; no world reads, data migration or generated-source authority. */
import { serializeNpcProject } from './NpcProject.js';
import { assertProjectJson, ProjectError } from './ProjectSchema.js';
import { validatePersistenceScope } from '../db/PersistenceScope.js';
import type { NpcProject, ProjectJson, ProjectObject } from './ProjectTypes.js';
import type { ProjectIdFactory } from './NpcProject.js';

export interface ProjectNpcCreation {
  readonly name: string; readonly dialogueName: string; readonly text: string;
  readonly scope: { readonly projectId: string; readonly moduleId: string };
}
export interface ProjectQuestCreation {
  readonly name: string; readonly namespaceRef: string; readonly storageKey: string; readonly npcRef: string;
}
const closed = (value: unknown, keys: readonly string[]): boolean => value !== null && typeof value === 'object'
  && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const label = (value: unknown, maximum = 1024): boolean => typeof value === 'string' && value.length <= maximum;
const snapshot = (source: NpcProject): NpcProject => JSON.parse(serializeNpcProject(source));
const unique = <T extends { readonly id: string }>(rows: readonly T[], id: string): T => {
  const matches = rows.filter(row => row.id === id);
  if (matches.length !== 1) throw new ProjectError('PROJECT_CREATION_REFERENCE', id);
  return matches[0];
};
/** @internal Reserve identities against business data and retained provenance before appending entities. */
export function projectCreationIdFactory(project: NpcProject, allocate: ProjectIdFactory): ProjectIdFactory {
  const nested = project.semantics.quests.flatMap(quest => Object.values(quest.definition).filter(Array.isArray).flat())
    .filter((value): value is ProjectObject => value !== null && typeof value === 'object' && !Array.isArray(value));
  const used = new Set<ProjectJson>([project.project.id, ...Object.values(project.semantics).filter(Array.isArray).flat().map(row => row.id),
    ...project.semantics.quests.flatMap(quest => quest.stages.map(stage => stage.id)), ...nested.map(row => row.id),
    ...project.preservation.originals.map(row => row.id), ...project.preservation.opaque.map(row => row.id),
    ...project.preservation.migrations.flatMap(row => Object.values(row.ids))]);
  return () => {
    const id = allocate();
    if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(id) || used.has(id)) throw new ProjectError('PROJECT_CREATION_ID');
    used.add(id); return id;
  };
}

/**
 * Append one NPC definition and greeting dialogue with an explicitly chosen unused scope.
 * Existing labels, identities, progression addresses, receipts and view caches stay unchanged.
 * @param source Complete admitted project; unrelated semantic drafts are preserved.
 * @param options Closed labels/text/scope data, snapshotted before caller callbacks.
 * @param allocate Factory for fresh business identities, never native deployed entities.
 * @returns New caller-owned project and explicit created identities; no automatic selection.
 * @throws {ProjectError} On invalid options, reused scope, identity collision or document bounds.
 * @example const next = appendProjectNpc(project, {name:'Trader', dialogueName:'Trade', text:'Hello', scope:{projectId:'campaign',moduleId:'trader'}}, allocate);
 */
export function appendProjectNpc(source: NpcProject, options: ProjectNpcCreation, allocate: ProjectIdFactory):
  { readonly project: NpcProject; readonly npcId: string; readonly dialogueId: string; readonly namespaceId: string } {
  const project = snapshot(source);
  assertProjectJson(options);
  if (!closed(options, ['name', 'dialogueName', 'text', 'scope']) || !closed(options.scope, ['projectId', 'moduleId'])
    || !label(options.name) || !label(options.dialogueName) || !label(options.text, 2097152)) throw new ProjectError('PROJECT_CREATION_OPTIONS');
  options = JSON.parse(JSON.stringify(options));
  const scope = validatePersistenceScope(options.scope);
  if (project.semantics.namespaces.some(row => row.projectId === scope.projectId && row.moduleId === scope.moduleId)) throw new ProjectError('PROJECT_CREATION_SCOPE_REUSED');
  const id = projectCreationIdFactory(project, allocate), npcId = id(), dialogueId = id(), namespaceId = id(), nodeId = id(), textId = id();
  const result: NpcProject = { ...project, semantics: { ...project.semantics,
    npcs: [...project.semantics.npcs, { id: npcId, name: options.name, dialogueRefs: [dialogueId] }],
    dialogues: [...project.semantics.dialogues, { id: dialogueId, name: options.dialogueName, npcRef: npcId, namespaceRef: namespaceId,
      // An unused namespace is authoring identity, not a request to initialize
      // storage. Typed persistent actions declare their actual feature needs.
      rootNodeRef: nodeId, persistence: null }],
    namespaces: [...project.semantics.namespaces, { id: namespaceId, projectId: scope.projectId, moduleId: scope.moduleId }],
    nodes: [...project.semantics.nodes, { id: nodeId, dialogueRef: dialogueId, enabled: true, kind: 'text', textRef: textId, duration: 0,
      choiceRefs: [], reactions: [], entry: {}, opaqueRef: null }],
    texts: [...project.semantics.texts, { id: textId, key: textId, values: { [project.semantics.dialogueLocale]: options.text }, placeholders: [] }],
  } };
  serializeNpcProject(result);
  return { project: result, npcId, dialogueId, namespaceId };
}

/**
 * Append a valid no-effect structured quest with one stage and start/complete transitions.
 * Its namespace, key and authorized NPC are explicit; later property edits add objectives/rewards.
 * @param source Complete project snapshot; no native state is inspected or copied.
 * @param options Closed owner/key/actor/label data, never inferred from mutable names.
 * @param allocate Fresh stable identities; retired migration IDs cannot be reused.
 * @returns New project plus quest identity; existing project presentation stays unmodified.
 * @throws {ProjectError} On missing/ambiguous references, actor scope mismatch, storage collision or bounds.
 * @example const next = appendProjectQuest(project, {name:'Delivery',namespaceRef:'shared',storageKey:'delivery',npcRef:'recruiter'}, allocate);
 */
export function appendProjectQuest(source: NpcProject, options: ProjectQuestCreation, allocate: ProjectIdFactory):
  { readonly project: NpcProject; readonly questId: string } {
  const project = snapshot(source);
  assertProjectJson(options);
  if (!closed(options, ['name', 'namespaceRef', 'storageKey', 'npcRef']) || !label(options.name)
    || typeof options.storageKey !== 'string' || !options.storageKey) throw new ProjectError('PROJECT_CREATION_OPTIONS');
  options = JSON.parse(JSON.stringify(options));
  const namespace = unique(project.semantics.namespaces, options.namespaceRef), npc = unique(project.semantics.npcs, options.npcRef);
  const scope = validatePersistenceScope(namespace);
  if (new TextEncoder().encode(options.storageKey).length + scope.moduleId.length + 1 > 255) throw new ProjectError('CAMPAIGN_STORAGE_KEY');
  if (!npc.dialogueRefs.some(id => project.semantics.dialogues.some(dialogue => dialogue.id === id && dialogue.npcRef === npc.id
    && project.semantics.namespaces.some(row => row.id === dialogue.namespaceRef && row.projectId === scope.projectId)))) throw new ProjectError('CAMPAIGN_ACTOR_SCOPE');
  if (project.semantics.quests.some(quest => quest.storageKey === options.storageKey && project.semantics.namespaces.some(row =>
    row.id === quest.namespaceRef && row.projectId === scope.projectId && row.moduleId === scope.moduleId))) throw new ProjectError('CAMPAIGN_STORAGE_COLLISION');
  const id = projectCreationIdFactory(project, allocate), questId = id(), stageId = id(), startId = id(), completeId = id();
  const result: NpcProject = { ...project, semantics: { ...project.semantics, quests: [...project.semantics.quests,
    { id: questId, name: options.name, profile: 'structured-quest/v1', namespaceRef: namespace.id, storageKey: options.storageKey,
      stages: [{ id: stageId, name: 'Active', legacyStep: null }], stageRefs: [stageId], definition: {
        version: 1, initialStageRef: stageId, repeatability: 'never', cooldownMs: 0, prerequisites: [], objectives: [], rewards: [],
        transitions: [
          { id: startId, name: 'Start', kind: 'start', npcRefs: [npc.id], fromStageRef: null, toStageRef: stageId, objectiveRefs: [], rewardRef: null },
          { id: completeId, name: 'Complete', kind: 'complete', npcRefs: [npc.id], fromStageRef: stageId, toStageRef: null, objectiveRefs: [], rewardRef: null },
        ],
      } },
  ] } };
  serializeNpcProject(result);
  return { project: result, questId };
}
