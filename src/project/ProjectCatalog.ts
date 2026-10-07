/** Resource-backed derived catalog metadata. Import is not host admission or redistribution consent. */
import { parseBlockCatalog, CATALOG_LIMITS, type BlockCatalogItem } from './BlockCatalogParser.js';
import { projectDigest, type ProjectDigest, type ProjectBundleEntry } from './ProjectBundle.js';
import { loadNpcProject, serializeNpcProject, assertProjectResourcePath } from './NpcProject.js';
import { assertProjectJson, ProjectError, PROJECT_LIMITS } from './ProjectSchema.js';
import type { NpcProject } from './ProjectTypes.js';

export interface BlockCatalogProvenance {
  readonly build: string; readonly blockConfigSha256: string; readonly blockTypesSha256: string;
}
/** Capture from a trusted config import independently of the project being inspected. */
export interface BlockCatalogTarget extends BlockCatalogProvenance { readonly catalogSha256: string }
export interface BlockCatalogSources { readonly build: string; readonly blockConfig: string; readonly blockTypes: string }
export interface ProjectCatalogImport {
  readonly id: string; readonly resourceId: string; readonly name: string; readonly path: string;
}
interface CatalogData {
  readonly format: 'starmade-block-catalog'; readonly version: 1;
  readonly provenance: BlockCatalogProvenance; readonly items: readonly BlockCatalogItem[];
}
export interface VerifiedProjectBlockCatalog {
  /** Caller-owned copy; modifying it cannot change the search/selection authority. */
  readonly provenance: BlockCatalogProvenance;
  readonly fingerprint: BlockCatalogTarget;
  readonly targetMatchesProject: boolean;
  search(query: string): readonly BlockCatalogItem[];
  /** A full independent target fingerprint is mandatory, including both config hashes. */
  requireItem(typeId: number, target: BlockCatalogTarget, shopOnly?: boolean): BlockCatalogItem;
}
function fail(code: string, property = ''): never { throw new ProjectError(code, property); }
const closed = (value: unknown, keys: readonly string[]): value is Record<string, unknown> => value !== null && typeof value === 'object'
  && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const hashPattern = /^[a-f0-9]{64}$/;
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const label = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 1024;

function provenance(value: unknown): value is BlockCatalogProvenance {
  return closed(value, ['build', 'blockConfigSha256', 'blockTypesSha256']) && label(value.build)
    && typeof value.blockConfigSha256 === 'string' && hashPattern.test(value.blockConfigSha256)
    && typeof value.blockTypesSha256 === 'string' && hashPattern.test(value.blockTypesSha256);
}

/** Admit detached project data before any hashing callback can mutate the caller's objects. */
function snapshot(source: NpcProject): NpcProject {
  const loaded = loadNpcProject(serializeNpcProject(source));
  if (loaded.diagnostics.length) fail('CATALOG_PROJECT_INVALID', loaded.diagnostics[0].property);
  return loaded.project!;
}

/**
 * Derive only names, IDs and availability metadata from authorized local snapshots.
 * Catalog/resource identities are explicit and append-only. Sources and assets are
 * not retained. Derived names are private by default; a backup needs consent.
 * A mismatched project build is retained for inspection, never silently rewritten.
 * @returns A new project, a base64 private resource entry and explicit target-match flag.
 */
export async function importProjectBlockCatalog(source: NpcProject, input: BlockCatalogSources, options: ProjectCatalogImport,
  digest: ProjectDigest = projectDigest): Promise<{ readonly project: NpcProject; readonly entry: ProjectBundleEntry;
    readonly targetMatchesProject: boolean; readonly fingerprint: BlockCatalogTarget }> {
  const project = snapshot(source);
  assertProjectJson(input, CATALOG_LIMITS.sourceBytes * 2 + 4096); assertProjectJson(options);
  if (!closed(input, ['build', 'blockConfig', 'blockTypes']) || !label(input.build)) fail('CATALOG_IMPORT_SOURCES');
  if (!closed(options, ['id', 'resourceId', 'name', 'path']) || typeof options.id !== 'string' || !idPattern.test(options.id)
      || typeof options.resourceId !== 'string' || !idPattern.test(options.resourceId) || !label(options.name)
      || typeof options.path !== 'string') fail('CATALOG_IMPORT_OPTIONS');
  input = structuredClone(input); options = structuredClone(options);
  assertProjectResourcePath(options.path);
  const items = parseBlockCatalog(input.blockConfig, input.blockTypes);
  const blockConfigSha256 = await digest(new TextEncoder().encode(input.blockConfig));
  const blockTypesSha256 = await digest(new TextEncoder().encode(input.blockTypes));
  const origin = { build: input.build, blockConfigSha256, blockTypesSha256 };
  if (!provenance(origin)) fail('CATALOG_HASH_INVALID');
  const data: CatalogData = { format: 'starmade-block-catalog', version: 1, provenance: origin, items };
  const bytes = new TextEncoder().encode(JSON.stringify(data)), sha256 = await digest(Uint8Array.from(bytes));
  if (!hashPattern.test(sha256)) fail('CATALOG_HASH_INVALID');
  const result: NpcProject = { ...project, semantics: { ...project.semantics,
    catalogs: [...project.semantics.catalogs, { id: options.id, name: options.name, target: 'starmade-blocks/v1',
      version: input.build, resourceRef: options.resourceId, provenance: JSON.stringify(origin) }],
    resources: [...project.semantics.resources, { id: options.resourceId, path: options.path, bytes: bytes.length, sha256, private: true }],
  } };
  // Full project admission catches ID/path collisions, all resource budgets and
  // cross-collection identities. No partially appended document escapes.
  snapshot(result);
  return { project: result, entry: { path: options.path, encoding: 'base64',
    content: btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')) }, targetMatchesProject: project.semantics.targets.engine === input.build,
    fingerprint: { ...origin, catalogSha256: sha256 } };
}

function decodeCatalog(value: unknown): CatalogData {
  assertProjectJson(value, PROJECT_LIMITS.resourceBytes);
  if (!closed(value, ['format', 'version', 'provenance', 'items']) || value.format !== 'starmade-block-catalog' || value.version !== 1
      || !provenance(value.provenance) || !Array.isArray(value.items) || !value.items.length
      || value.items.length > CATALOG_LIMITS.entries) fail('CATALOG_DATA');
  const keys = new Set<string>(), ids = new Set<number>();
  for (const item of value.items) {
    if (!closed(item, ['key', 'typeId', 'name', 'status', 'inShop']) || typeof item.key !== 'string'
        || !/^[A-Z][A-Z0-9_]{0,127}$/.test(item.key) || typeof item.typeId !== 'number' || !Number.isSafeInteger(item.typeId)
        || item.typeId < 1 || item.typeId > 32767 || !['present', 'deprecated', 'removed', 'unknown'].includes(item.status as string)
        || item.inShop !== null && typeof item.inShop !== 'boolean') fail('CATALOG_DATA_ITEM');
    if (item.status === 'removed' ? item.name !== null || item.inShop !== null : !label(item.name) || !item.name.trim()) fail('CATALOG_DATA_ITEM');
    if (keys.has(item.key) || ids.has(item.typeId)) fail('CATALOG_DATA_DUPLICATE');
    keys.add(item.key); ids.add(item.typeId);
  }
  return structuredClone(value) as unknown as CatalogData;
}

/**
 * Reopen catalog bytes only after checking the project's metadata and SHA-256.
 * A matching resource proves integrity of the saved import, not authenticity of
 * user-edited project data. Item selection therefore requires a separately known
 * full target fingerprint captured from an independent trusted import, including
 * the derived catalog SHA-256. Declared source hashes alone do not bind item data.
 */
export async function openProjectBlockCatalog(source: NpcProject, catalogId: string, input: Uint8Array,
  digest: ProjectDigest = projectDigest): Promise<VerifiedProjectBlockCatalog> {
  const project = snapshot(source), rows = project.semantics.catalogs.filter(row => row.id === catalogId);
  if (rows.length !== 1 || rows[0].target !== 'starmade-blocks/v1') fail('CATALOG_REFERENCE', catalogId);
  const catalog = rows[0], resource = project.semantics.resources.find(row => row.id === catalog.resourceRef)!;
  if (!(input instanceof Uint8Array) || input.byteLength !== resource.bytes) fail('CATALOG_RESOURCE_SIZE');
  const bytes = Uint8Array.from(input);
  if (await digest(Uint8Array.from(bytes)) !== resource.sha256) fail('CATALOG_RESOURCE_HASH');
  let value: unknown;
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { return fail('CATALOG_RESOURCE_ENCODING'); }
  const data = decodeCatalog(value);
  if (catalog.version !== data.provenance.build || catalog.provenance !== JSON.stringify(data.provenance)) fail('CATALOG_PROVENANCE');
  return Object.freeze({
    get provenance() { return structuredClone(data.provenance); },
    get fingerprint() { return { ...data.provenance, catalogSha256: resource.sha256 }; },
    targetMatchesProject: project.semantics.targets.engine === data.provenance.build,
    search(query: string): readonly BlockCatalogItem[] {
      if (typeof query !== 'string' || query.length > 1024) fail('CATALOG_QUERY');
      const needle = query.normalize('NFKC').trim().toLowerCase();
      return data.items.filter(item => item.key.toLowerCase().includes(needle) || item.name?.normalize('NFKC').toLowerCase().includes(needle)
        || String(item.typeId) === needle).map(item => structuredClone(item));
    },
    requireItem(typeId: number, target: BlockCatalogTarget, shopOnly = false): BlockCatalogItem {
      assertProjectJson(target);
      if (!closed(target, ['build', 'blockConfigSha256', 'blockTypesSha256', 'catalogSha256'])
          || typeof target.catalogSha256 !== 'string' || !hashPattern.test(target.catalogSha256) || target.catalogSha256 !== resource.sha256
          || !provenance({ build: target.build, blockConfigSha256: target.blockConfigSha256, blockTypesSha256: target.blockTypesSha256 })
          || target.build !== data.provenance.build || target.blockConfigSha256 !== data.provenance.blockConfigSha256
          || target.blockTypesSha256 !== data.provenance.blockTypesSha256) fail('CATALOG_TARGET_MISMATCH');
      if (typeof shopOnly !== 'boolean') fail('CATALOG_QUERY');
      const item = data.items.find(item => item.typeId === typeId);
      if (!item) return fail('CATALOG_UNKNOWN_ITEM');
      if (item.status !== 'present' || shopOnly && item.inShop !== true) fail('CATALOG_ITEM_UNAVAILABLE');
      return structuredClone(item);
    },
  });
}
