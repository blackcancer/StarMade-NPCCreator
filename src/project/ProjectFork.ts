/** Explicit document duplication; never reads, copies or resets world progression. */
import { loadNpcProject, serializeNpcProject, validateNpcProject, projectDialogueIR } from './NpcProject.js';
import { assertProjectJson, ProjectError } from './ProjectSchema.js';
import type { NpcProject, ProjectEntity, ProjectNamespace } from './ProjectTypes.js';

export interface ProjectForkOptions {
  readonly identity: ProjectEntity;
  readonly acknowledged: true;
  readonly progression: { readonly mode: 'preserve' }
    | { readonly mode: 'remap'; readonly namespaces: readonly ProjectNamespace[] };
}

const closed = (value: unknown, keys: readonly string[]): boolean => value !== null && typeof value === 'object'
  && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

/** IDs inside the copied document remain stable and project-local; this is not a merge API. */
export function forkNpcProject(source: NpcProject, options: ProjectForkOptions): NpcProject {
  const before = loadNpcProject(serializeNpcProject(source)).project!;
  assertProjectJson(options);
  if (!closed(options, ['identity', 'acknowledged', 'progression']) || options.acknowledged !== true
      || !closed(options.identity, ['id', 'name'])) throw new ProjectError('PROJECT_FORK_OPTIONS');
  const progression = options.progression;
  if (!closed(progression, ['mode']) && !closed(progression, ['mode', 'namespaces'])) throw new ProjectError('PROJECT_FORK_OPTIONS');
  if (progression.mode !== 'preserve' && progression.mode !== 'remap'
      || progression.mode === 'preserve' && !closed(progression, ['mode'])) throw new ProjectError('PROJECT_FORK_OPTIONS');
  if (options.identity.id === before.project.id) throw new ProjectError('PROJECT_FORK_IDENTITY');
  const invalid = validateNpcProject(before);
  if (invalid.length) throw new ProjectError('PROJECT_FORK_INVALID_SOURCE', invalid[0].property);
  let namespaces = before.semantics.namespaces;
  if (progression.mode === 'remap') {
    if (!Array.isArray(progression.namespaces) || progression.namespaces.length !== namespaces.length
        || progression.namespaces.some(item => !closed(item, ['id', 'projectId', 'moduleId']))) throw new ProjectError('PROJECT_FORK_NAMESPACE_MAP');
    const replacements = new Map(progression.namespaces.map(item => [item.id, item]));
    if (replacements.size !== namespaces.length || namespaces.some(item => !replacements.has(item.id))) throw new ProjectError('PROJECT_FORK_NAMESPACE_MAP');
    // Unknown or inactive authoring data may carry literal SQL/Lua scopes. Its
    // original is preserved, not guessed or rewritten into an executable clone.
    if (before.preservation.opaque.length || before.semantics.drafts.length || before.semantics.modules.length
        || before.semantics.scenarios.length
        || before.semantics.quests.some(quest => quest.profile !== 'legacy-quest-key/v1' || Object.keys(quest.definition).length)
        || before.semantics.nodes.some(node => !node.enabled || Object.hasOwn(node.entry, 'customEffect'))
        || before.semantics.choices.some(choice => !choice.enabled)
        || before.semantics.dialogues.some(dialogue => projectDialogueIR(before, dialogue.id).ir === null)) {
      throw new ProjectError('PROJECT_FORK_REMAP_UNSUPPORTED');
    }
    const oldProjects = new Set(namespaces.map(item => item.projectId));
    const projectForward = new Map<string, string>(), projectReverse = new Map<string, string>();
    const scopeForward = new Map<string, string>(), scopeReverse = new Map<string, string>();
    const associate = (old: string, next: string, forward: Map<string, string>, reverse: Map<string, string>) => {
      if (forward.has(old) && forward.get(old) !== next || reverse.has(next) && reverse.get(next) !== old) {
        throw new ProjectError('PROJECT_FORK_NAMESPACE_SHARING');
      }
      forward.set(old, next); reverse.set(next, old);
    };
    namespaces = namespaces.map(item => {
      const next = replacements.get(item.id)!;
      if (oldProjects.has(next.projectId)) throw new ProjectError('PROJECT_FORK_NAMESPACE_REUSED');
      // Native custom tables are project-shared, whereas managed row keys also
      // use moduleId. Preserve both sharing partitions, not merely unique pairs.
      associate(item.projectId, next.projectId, projectForward, projectReverse);
      associate(JSON.stringify([item.projectId, item.moduleId]), JSON.stringify([next.projectId, next.moduleId]), scopeForward, scopeReverse);
      return { ...next };
    });
  }
  const result: NpcProject = { ...before, project: { ...options.identity },
    semantics: { ...before.semantics, namespaces },
    preservation: { ...before.preservation, opaque: before.preservation.opaque.map(unit => ({ ...unit,
      ownerRef: unit.ownerRef === before.project.id ? options.identity.id : unit.ownerRef })) },
    presentation: { ...before.presentation,
      workspaces: progression.mode === 'remap' ? {} : before.presentation.workspaces,
      bindings: Object.fromEntries(Object.entries(before.presentation.bindings)
        .map(([id, binding]) => [id === before.project.id ? options.identity.id : id, binding])) } };
  // Includes namespace syntax, identity collisions and document byte budgets.
  serializeNpcProject(result);
  const diagnostics = validateNpcProject(result);
  if (diagnostics.length) throw new ProjectError('PROJECT_FORK_INVALID_TARGET', diagnostics[0].property);
  return result;
}
