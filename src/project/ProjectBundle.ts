/** Validated data-only project backups, not deployable packages or host-admission receipts. */
import { assertProjectJson, PROJECT_LIMITS, ProjectError } from './ProjectSchema.js';
import { assertProjectResourcePath, loadNpcProject, serializeNpcProject } from './NpcProject.js';
import type { NpcProject } from './ProjectTypes.js';

export interface ProjectBundleEntry { readonly path: string; readonly encoding: 'base64'; readonly content: string }
export interface ProjectBundle { readonly format: 'npc-project-backup'; readonly version: 1;
  readonly document: string; readonly entries: readonly ProjectBundleEntry[] }
// JSON quotes the already bounded document, base64 expands resource bytes,
// and paths/entry metadata have their own bounded transport overhead. This is
// not permission to enlarge the embedded document or decoded resource limits.
export const PROJECT_BUNDLE_LIMITS = Object.freeze({ bytes: PROJECT_LIMITS.bytes * 2
  + Math.ceil(PROJECT_LIMITS.resourcesBytes / 3) * 4 + PROJECT_LIMITS.entities * (6 * 1024 + 128) });
export type ProjectDigest = (bytes: Uint8Array) => Promise<string>;
export const projectDigest: ProjectDigest = async bytes => {
  if (!globalThis.crypto?.subtle) throw new ProjectError('PROJECT_HASH_UNAVAILABLE');
  const hash = await globalThis.crypto.subtle.digest('SHA-256', Uint8Array.from(bytes).buffer);
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
};

/** Original backup export may include private resources only with an explicit caller decision. */
export async function validateProjectBundle(value: unknown, includePrivate = false, digest: ProjectDigest = projectDigest): Promise<{
  project: NpcProject; entries: readonly { path: string; bytes: Uint8Array }[];
}> {
  assertProjectJson(value, PROJECT_BUNDLE_LIMITS.bytes);
  // Freeze admitted data before hashing yields. Callers may otherwise mutate
  // a validated path or a later entry while real WebCrypto is awaiting its job.
  const bundle = JSON.parse(JSON.stringify(value)) as ProjectBundle;
  if (!bundle || bundle.format !== 'npc-project-backup' || bundle.version !== 1
      || typeof bundle.document !== 'string' || !Array.isArray(bundle.entries)
      || Object.keys(bundle).some(key => !['format', 'version', 'document', 'entries'].includes(key))) throw new ProjectError('PROJECT_INVALID_BUNDLE');
  const loaded = loadNpcProject(bundle.document);
  if (!loaded.project || loaded.diagnostics.length) throw new ProjectError('PROJECT_INVALID_BUNDLE_DOCUMENT');
  const resources = loaded.project.semantics.resources, seen = new Set<string>(), entries: { path: string; bytes: Uint8Array }[] = [];
  if (bundle.entries.length !== resources.length) throw new ProjectError('PROJECT_BUNDLE_RESOURCE_COUNT');
  for (const entry of bundle.entries) {
    if (!entry || typeof entry.path !== 'string' || typeof entry.content !== 'string' || entry.encoding !== 'base64'
        || Object.keys(entry).some(key => !['path', 'encoding', 'content'].includes(key))) throw new ProjectError('PROJECT_INVALID_BUNDLE_ENTRY');
    assertProjectResourcePath(entry.path);
    if (seen.has(entry.path.toLowerCase())) throw new ProjectError('PROJECT_DUPLICATE_RESOURCE_PATH'); seen.add(entry.path.toLowerCase());
    const resource = resources.find(resource => resource.path === entry.path);
    if (!resource || resource.private && includePrivate !== true) throw new ProjectError('PROJECT_PRIVATE_OR_UNDECLARED_RESOURCE');
    const padding = entry.content.indexOf('=');
    if (entry.content.length > Math.ceil(PROJECT_LIMITS.resourceBytes / 3) * 4 || entry.content.length % 4 !== 0
        || /[^A-Za-z0-9+/=]/.test(entry.content)
        || padding !== -1 && (padding < entry.content.length - 2
          || !['=', '=='].includes(entry.content.slice(padding)))) throw new ProjectError('PROJECT_RESOURCE_ENCODING');
    const decoded = atob(entry.content), bytes = Uint8Array.from(decoded, char => char.charCodeAt(0));
    // Re-encoding rejects noncanonical padding bits, not merely invalid characters.
    if (btoa(decoded) !== entry.content || bytes.length !== resource.bytes) throw new ProjectError('PROJECT_RESOURCE_SIZE');
    // Admission already bounds the sum of declared sizes. Unique declared paths
    // and exact per-entry byte equality above make that bound apply to contents.
    if (await digest(Uint8Array.from(bytes)) !== resource.sha256) throw new ProjectError('PROJECT_RESOURCE_HASH');
    entries.push({ path: entry.path, bytes });
  }
  return { project: loaded.project, entries };
}

export function projectBackup(project: NpcProject, entries: readonly ProjectBundleEntry[]): ProjectBundle {
  return { format: 'npc-project-backup', version: 1, document: serializeNpcProject(project), entries };
}
