/** Append-only module revisions and all-or-nothing, explicitly selected instance migrations. */
import { loadNpcProject, serializeNpcProject } from './NpcProject.js';
import { assertProjectJson, ProjectError } from './ProjectSchema.js';
import { bindServiceModule, diffServiceModules, type ServiceModuleDiff } from './ServiceModule.js';
import type { NpcProject, ProjectModule, ProjectObject } from './ProjectTypes.js';

export interface ServiceInstanceMigration {
  readonly instanceRef: string;
  readonly expected: { readonly npcRef: string; readonly namespaceRef: string; readonly parameters: ProjectObject };
  readonly parameters: ProjectObject;
}
export interface ServiceMigrationRequest {
  readonly fromModuleRef: string; readonly toModuleRef: string; readonly expectedDiff: ServiceModuleDiff;
  readonly instances: readonly ServiceInstanceMigration[];
}
const closed = (value: unknown, fields: readonly string[]): boolean => value !== null && typeof value === 'object'
  && !Array.isArray(value) && Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));
function fail(code: string, property = ''): never { throw new ProjectError(code, property); }
function snapshot(source: NpcProject): NpcProject {
  const loaded = loadNpcProject(serializeNpcProject(source));
  if (loaded.diagnostics.length) fail('SERVICE_PROJECT_INVALID', loaded.diagnostics[0].property);
  return loaded.project!;
}
function module(project: NpcProject, id: string): ProjectModule {
  const found = project.semantics.modules.find(row => row.id === id);
  if (!found) return fail('SERVICE_MODULE_REFERENCE', id);
  return found;
}
function newer(before: string, after: string): boolean {
  const left = before.split('.').map(Number), right = after.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return right[i] > left[i];
  return false;
}
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) : value !== null && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1).map(([key, child]) => [key, canonical(child)])) : value;
const equal = (a: unknown, b: unknown): boolean => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/**
 * Publish a new business ID/version, leaving the previous module and every pin
 * unchanged. This does not migrate instances, activate scripts or touch world data.
 * The caller must inspect the returned diff before requesting specific migrations.
 */
export function publishServiceModuleRevision(source: NpcProject, baseModuleRef: string, revision: ProjectModule):
  { readonly project: NpcProject; readonly diff: ServiceModuleDiff } {
  const project = snapshot(source), base = module(project, baseModuleRef), diff = diffServiceModules(base, revision);
  if (revision.id === base.id || !newer(base.version, revision.version)) fail('SERVICE_REVISION_IDENTITY');
  const result: NpcProject = { ...project, semantics: { ...project.semantics, modules: [...project.semantics.modules, structuredClone(revision)] } };
  return { project: snapshot(result), diff };
}

/**
 * Migrate only the listed instances after exact diff and old-state comparison.
 * Parameters are explicit; there is no defaulting, executable transform, name/
 * scope rewrite or implicit migration of other NPCs. Validate every binding
 * before returning any result. World progression is not copied or reconciled.
 */
export function migrateServiceModuleInstances(source: NpcProject, request: ServiceMigrationRequest): NpcProject {
  const project = snapshot(source);
  assertProjectJson(request);
  if (!closed(request, ['fromModuleRef', 'toModuleRef', 'expectedDiff', 'instances']) || !Array.isArray(request.instances)
      || !request.instances.length || request.instances.some(row => !closed(row, ['instanceRef', 'expected', 'parameters'])
        || !closed(row.expected, ['npcRef', 'namespaceRef', 'parameters']))) fail('SERVICE_MIGRATION_REQUEST');
  request = structuredClone(request);
  const before = module(project, request.fromModuleRef), after = module(project, request.toModuleRef), diff = diffServiceModules(before, after);
  if (before.id === after.id || !newer(before.version, after.version)) fail('SERVICE_REVISION_IDENTITY');
  if (!equal(request.expectedDiff, diff)) fail('SERVICE_MIGRATION_DIFF_STALE');
  const ids = request.instances.map(row => row.instanceRef);
  if (new Set(ids).size !== ids.length) fail('SERVICE_MIGRATION_DUPLICATE');
  const updates = new Map<string, NpcProject['semantics']['moduleInstances'][number]>(), affected = new Set<string>();
  for (const row of request.instances) {
    const instance = project.semantics.moduleInstances.find(item => item.id === row.instanceRef);
    // Snapshot admission already proves every instance version matches its
    // referenced module; checking the module ID retains that pinned invariant.
    if (!instance || instance.moduleRef !== before.id || !equal(row.expected,
      { npcRef: instance.npcRef, namespaceRef: instance.namespaceRef, parameters: instance.parameters })) fail('SERVICE_MIGRATION_INSTANCE_STALE', row.instanceRef);
    const replacement = { ...instance, moduleRef: after.id, version: after.version, parameters: row.parameters };
    bindServiceModule(after, replacement);
    updates.set(instance.id, replacement); affected.add(instance.npcRef);
  }
  const affectedDialogues = new Set(project.semantics.dialogues.filter(row => affected.has(row.npcRef)).map(row => row.id));
  const result: NpcProject = { ...project, semantics: { ...project.semantics,
    moduleInstances: project.semantics.moduleInstances.map(row => updates.get(row.id) ?? row) }, presentation: { ...project.presentation,
    workspaces: Object.fromEntries(Object.entries(project.presentation.workspaces).filter(([id]) => !affectedDialogues.has(id))) } };
  return snapshot(result);
}
