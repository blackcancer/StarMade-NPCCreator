/** Strict, bounded configuration join. No game assets, Java sources or guessed IDs. */
/// <reference path="./SaxesRuntime.d.cts" />
import { SaxesParser } from 'saxes/saxes.js?npcc-runtime-port-v1';
import { ProjectError } from './ProjectSchema.js';

export const CATALOG_LIMITS = Object.freeze({ sourceBytes: 16 * 1024 * 1024, entries: 10000, depth: 64, tags: 500000 });
export interface BlockCatalogItem {
  readonly key: string; readonly typeId: number; readonly name: string | null;
  readonly status: 'present' | 'deprecated' | 'removed' | 'unknown'; readonly inShop: boolean | null;
}
interface Block { key: string; name: string; deprecated: boolean | null; inShop: boolean | null }
const keyPattern = /^[A-Z][A-Z0-9_]{0,127}$/;
function fail(code: string, property = ''): never { throw new ProjectError(code, property); }
const bounded = (text: string, property: string): void => {
  if (typeof text !== 'string') fail('CATALOG_SOURCE_TYPE', property);
  if (new TextEncoder().encode(text).length > CATALOG_LIMITS.sourceBytes) fail('CATALOG_SOURCE_LIMIT', property);
};

/** Java properties escapes after complete logical-line admission. */
function unescapeProperty(text: string): string {
  // Odd terminal backslashes have already been consumed as continuations (or
  // rejected at EOF); every remaining escape necessarily has a following char.
  return text.replace(/\\(u[\s\S]{0,4}|[\s\S])/g, (_match, escape: string) => {
    if (escape.startsWith('u')) {
      if (!/^u[0-9a-fA-F]{4}$/.test(escape)) return fail('CATALOG_PROPERTIES_ESCAPE');
      return String.fromCharCode(parseInt(escape.slice(1), 16));
    }
    const controls: Record<string, string> = { t: '\t', r: '\r', n: '\n', f: '\f' };
    return controls[escape] ?? escape;
  });
}

/** Preserve removed mappings; duplicates and missing XML mappings never become guesses. */
function parseProperties(text: string): Map<string, number> {
  const mappings = new Map<string, number>(), ids = new Set<number>();
  const lines = text.split(/\r\n|\n|\r/);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/^[ \t\f]+/, '');
    if (!line || /^[#!]/.test(line)) continue;
    while (/(?:^|[^\\])(?:\\\\)*\\$/.test(line)) {
      if (++i === lines.length) fail('CATALOG_PROPERTIES_CONTINUATION');
      line = line.slice(0, -1) + lines[i].replace(/^[ \t\f]+/, '');
    }
    // The first unescaped delimiter terminates the key; preceding whitespace
    // may be followed by an optional '=' or ':', exactly as Java properties.
    const split = /^(?:[^\\=:\s]|\\[\s\S])*/.exec(line)![0].length;
    const key = unescapeProperty(line.slice(0, split));
    const value = unescapeProperty(line.slice(split).replace(/^[ \t\f]*[=:]?[ \t\f]*/, ''));
    if (!keyPattern.test(key) || !/^[0-9]+$/.test(value)) fail('CATALOG_PROPERTIES_ENTRY', key);
    const typeId = Number(value);
    if (!Number.isSafeInteger(typeId) || typeId < 1 || typeId > 32767) fail('CATALOG_ITEM_ID', key);
    if (mappings.has(key)) fail('CATALOG_DUPLICATE_KEY', key);
    if (ids.has(typeId)) fail('CATALOG_DUPLICATE_ID', key);
    mappings.set(key, typeId); ids.add(typeId);
    if (mappings.size > CATALOG_LIMITS.entries) fail('CATALOG_ENTRY_LIMIT');
  }
  if (!mappings.size) fail('CATALOG_EMPTY_PROPERTIES');
  return mappings;
}

function parseXml(text: string): Map<string, Block> {
  const blocks = new Map<string, Block>(), stack: string[] = [];
  const parser = new SaxesParser({ xmlns: false });
  let block: Block | null = null, blockDepth = 0, tags = 0, elementSeen = false;
  let flag: 'deprecated' | 'inShop' | null = null, flagText = '';
  parser.on('error', () => fail('CATALOG_INVALID_XML'));
  parser.on('doctype', () => fail('CATALOG_DTD_FORBIDDEN'));
  parser.on('xmldecl', declaration => {
    if (declaration.version !== '1.0' || declaration.encoding && !/^utf-8$/i.test(declaration.encoding)) fail('CATALOG_XML_DECLARATION');
  });
  parser.on('opentag', tag => {
    stack.push(tag.name);
    if (stack.length > CATALOG_LIMITS.depth || ++tags > CATALOG_LIMITS.tags) fail('CATALOG_XML_LIMIT');
    if (stack.length === 1 && tag.name !== 'Config') fail('CATALOG_XML_ROOT');
    // Root container and per-block connection metadata share the same tag
    // name in the actual format. Only the former declares catalog membership.
    if (tag.name === 'Element' && block === null) {
      if (stack.length !== 2 || elementSeen) fail('CATALOG_XML_ELEMENT');
      elementSeen = true;
    }
    if (flag !== null) fail('CATALOG_FLAG_CONTENT');
    if (tag.name === 'Block') {
      if (block !== null || stack[1] !== 'Element') fail('CATALOG_BLOCK_LOCATION');
      const key = tag.attributes.type, name = tag.attributes.name;
      if (typeof key !== 'string' || !keyPattern.test(key) || typeof name !== 'string'
          || !name.trim() || name.length > 1024) fail('CATALOG_BLOCK_ATTRIBUTES');
      if (blocks.has(key)) fail('CATALOG_DUPLICATE_KEY', key);
      block = { key, name, deprecated: null, inShop: null }; blockDepth = stack.length;
    } else if (block !== null && stack.length === blockDepth + 1 && ['Deprecated', 'InShop'].includes(tag.name)) {
      flag = tag.name === 'Deprecated' ? 'deprecated' : 'inShop'; flagText = '';
      if (block[flag] !== null) fail('CATALOG_DUPLICATE_FLAG', block.key);
    }
  });
  const collect = (text: string) => { if (flag !== null) flagText += text; };
  parser.on('text', collect); parser.on('cdata', collect);
  parser.on('closetag', tag => {
    if (flag !== null) {
      const value = flagText.trim();
      if (value !== 'true' && value !== 'false') fail('CATALOG_FLAG_VALUE', block!.key);
      block![flag] = value === 'true'; flag = null;
    }
    if (tag.name === 'Block') {
      blocks.set(block!.key, block!); block = null;
      if (blocks.size > CATALOG_LIMITS.entries) fail('CATALOG_ENTRY_LIMIT');
    }
    stack.pop();
  });
  parser.write(text).close();
  if (!elementSeen || !blocks.size) fail('CATALOG_EMPTY_XML');
  return blocks;
}

/**
 * Join the authorized BlockConfig.xml and BlockTypes.properties snapshots.
 * Unknown/deprecated shop flags remain null; absent mappings block admission.
 * Returned IDs are literal configuration IDs, not indexes or display labels.
 * @throws {ProjectError} On malformed/oversized XML, DTDs, duplicate keys/IDs or missing mappings.
 */
export function parseBlockCatalog(blockConfig: string, blockTypes: string): readonly BlockCatalogItem[] {
  bounded(blockConfig, 'blockConfig'); bounded(blockTypes, 'blockTypes');
  const blocks = parseXml(blockConfig), mappings = parseProperties(blockTypes);
  for (const key of blocks.keys()) if (!mappings.has(key)) fail('CATALOG_MISSING_MAPPING', key);
  return [...mappings].map(([key, typeId]): BlockCatalogItem => {
    const block = blocks.get(key);
    return { key, typeId, name: block?.name ?? null,
      status: !block ? 'removed' : block.deprecated === null ? 'unknown' : block.deprecated ? 'deprecated' : 'present', inShop: block?.inShop ?? null };
  }).sort((a, b) => a.typeId - b.typeId);
}
