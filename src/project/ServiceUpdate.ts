/**
 * @fileoverview Service identity guard for whole-project editing, not world data migration.
 * Immutable published rules cannot be replaced through JSON, a cache or autosave.
 * Only explicit, independently recomputed migration requests may change old pins.
 */
import { SERVICE_MODULE_PROFILE } from './ServiceModule.js';
import { migrateServiceModuleInstances, type ServiceMigrationRequest } from './ServiceRevision.js';
import { assertProjectJson, ProjectError } from './ProjectSchema.js';
import type { NpcProject, ProjectModuleInstance } from './ProjectTypes.js';

const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
  : value !== null && typeof value === 'object'
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1).map(([key, child]) => [key, canonical(child)])) : value;
const equal = (a: unknown, b: unknown): boolean => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const binding = (instance: ProjectModuleInstance) => ({ moduleRef: instance.moduleRef, version: instance.version,
  npcRef: instance.npcRef, namespaceRef: instance.namespaceRef, parameters: instance.parameters });
function fail(code: string, property: string): never { throw new ProjectError(code, property); }

/**
 * Check admitted snapshots before any history, workspace or persistence mutation.
 * Names are presentation metadata. New modules/instances and explicit local input
 * edits remain allowed; existing module rules, versions and instance owners do not.
 * Detach a node to retire a service: retain its instance identity to prevent reuse.
 * A migration must match its reviewed diff, old state and actual candidate pins.
 * Restore/undo deliberately use separate history-bound ports, never this edit port.
 * @throws {ProjectError} Immutable rule, owner or unreviewed/stale migration change.
 */
export function assertServiceProjectUpdate(before: NpcProject, after: NpcProject,
  migrations: readonly ServiceMigrationRequest[] = []): void {
  assertProjectJson(migrations);
  if (!Array.isArray(migrations)) fail('SERVICE_MIGRATION_REQUEST', 'migrations');
  const oldModules = new Map(before.semantics.modules.map(row => [row.id, row]));
  const newModules = new Map(after.semantics.modules.map(row => [row.id, row]));
  for (const previous of oldModules.values()) {
    const next = newModules.get(previous.id);
    if (previous.profile !== SERVICE_MODULE_PROFILE && next?.profile !== SERVICE_MODULE_PROFILE) continue;
    if (!next || previous.profile !== next.profile || previous.version !== next.version
        || !equal(previous.definition, next.definition)) fail('SERVICE_PUBLISHED_REVISION_IMMUTABLE', previous.id);
  }
  // New revisions may be appended in this very edit, but cannot rewrite a rule
  // used to verify the request. Every request is recomputed on the original pins.
  let expected: NpcProject = { ...before, semantics: { ...before.semantics, modules: after.semantics.modules } };
  const selected = new Set<string>();
  for (const request of migrations) {
    expected = migrateServiceModuleInstances(expected, request);
    for (const row of request.instances) {
      if (selected.has(row.instanceRef)) fail('SERVICE_MIGRATION_DUPLICATE', row.instanceRef);
      selected.add(row.instanceRef);
    }
  }
  const expectedInstances = new Map(expected.semantics.moduleInstances.map(row => [row.id, row]));
  const nextInstances = new Map(after.semantics.moduleInstances.map(row => [row.id, row]));
  for (const previous of before.semantics.moduleInstances) {
    if (oldModules.get(previous.moduleRef)?.profile !== SERVICE_MODULE_PROFILE) continue;
    const next = nextInstances.get(previous.id);
    if (!next) fail('SERVICE_INSTANCE_IDENTITY_IMMUTABLE', previous.id);
    const oldNamespace = before.semantics.namespaces.find(row => row.id === previous.namespaceRef);
    const newNamespace = after.semantics.namespaces.find(row => row.id === previous.namespaceRef);
    if (oldNamespace && !equal(oldNamespace, newNamespace)) fail('SERVICE_INSTANCE_OWNER_IMMUTABLE', previous.id);
    if (selected.has(previous.id)) {
      if (!equal(binding(next), binding(expectedInstances.get(previous.id)!))) fail('SERVICE_MIGRATION_CANDIDATE', previous.id);
    } else {
      if (previous.npcRef !== next.npcRef || previous.namespaceRef !== next.namespaceRef) fail('SERVICE_INSTANCE_OWNER_IMMUTABLE', previous.id);
      if (previous.moduleRef !== next.moduleRef || previous.version !== next.version) fail('SERVICE_EXPLICIT_MIGRATION_REQUIRED', previous.id);
    }
  }
}

/** History identity excludes regenerated presentation only, retaining all business and originals. */
export function sameServiceHistorySnapshot(before: NpcProject, after: NpcProject): boolean {
  const { presentation: _before, ...left } = before, { presentation: _after, ...right } = after;
  return equal(left, right);
}

/** A checked history view may append projection receipts, never rewrite business or retained originals. */
export function sameServiceHistoryProjection(source: NpcProject, projected: NpcProject): boolean {
  if (!sameServiceHistorySnapshot(source, { ...projected, preservation: source.preservation })
      || !equal(source.preservation.opaque, projected.preservation.opaque)) return false;
  return (['originals', 'migrations'] as const).every(key => source.preservation[key].every((row, i) => equal(row, projected.preservation[key][i])));
}
