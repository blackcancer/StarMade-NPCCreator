/** Session-only data. Item identity and selection always come from ProjectCatalog. */
import { SaxesParser } from 'saxes/saxes.js?npcc-runtime-port-v1';
import { CATALOG_LIMITS } from '../../src/project/BlockCatalogParser.ts';

const locales = { fr: 'french', de: 'german', es: 'spanish', ru: 'russian', ja: 'japanese' };
const atlas = /^data\/image-resource\/build-icons-(\d\d)-16x16-gui-\.png$/;

export function installation(files) {
  const paths = new Map(), icons = new Map(), packs = new Map();
  const languages = new Map(Object.entries(locales).map(([code, name]) => ['language/' + name + '/pack.xml', code]));
  for (const file of files) {
    const path = file.webkitRelativePath.split('/').slice(1).join('/');
    const sheet = atlas.exec(path);
    if (!sheet && !languages.has(path) && !['data/config/BlockConfig.xml', 'data/config/BlockTypes.properties',
      'version.txt', 'customBlockConfig/BlockConfigImport.xml'].includes(path)) continue;
    if (paths.has(path)) throw new Error('CATALOG_DUPLICATE_FILE');
    paths.set(path, file);
    if (sheet) icons.set(Number(sheet[1]), file);
    if (languages.has(path)) packs.set(languages.get(path), file);
  }
  if (paths.has('customBlockConfig/BlockConfigImport.xml')) throw new Error('CATALOG_EFFECTIVE_CONFIG_REQUIRED');
  return { icons, packs, files: ['data/config/BlockConfig.xml', 'data/config/BlockTypes.properties', 'version.txt'].map(path => paths.get(path)) };
}

export async function readLocal(file) {
  if (!file) throw new Error('CATALOG_FILES_REQUIRED');
  if (file.size > CATALOG_LIMITS.sourceBytes) throw new Error('CATALOG_SOURCE_LIMIT');
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
}

function walk(text, visit) {
  const parser = new SaxesParser({ xmlns: false }), stack = [];
  let tags = 0;
  parser.on('doctype', () => { throw new Error('CATALOG_DTD_FORBIDDEN'); });
  parser.on('opentag', tag => {
    if (++tags > CATALOG_LIMITS.tags || stack.length >= CATALOG_LIMITS.depth) throw new Error('CATALOG_XML_LIMIT');
    stack.push({ ...tag, value: '' });
  });
  const collect = value => { stack.at(-1).value += value; };
  parser.on('text', value => { if (stack.length) collect(value); });
  parser.on('cdata', collect);
  parser.on('closetag', () => visit(stack.pop(), stack));
  parser.write(text).close();
}

// Called only after strict admission of this exact XML by importProjectBlockCatalog.
export async function localMetadata(xml, packs, icons) {
  const details = new Map(), aliases = new Map();
  walk(xml, (tag, stack) => {
    const parent = stack.at(-1);
    if (parent?.name === 'Block' && ['Mass', 'Volume', 'Price'].includes(tag.name)) parent[tag.name] = numeric(tag.value);
    if (tag.name === 'Item' && parent?.name === 'Consistence' && stack.at(-2)?.name === 'Block') {
      const block = stack.at(-2);
      (block.recipe ??= []).push({ type: tag.value.trim(), count: numeric(tag.attributes.count) });
    }
    if (tag.name === 'Block') {
      const { type, icon } = tag.attributes;
      const category = stack.slice(2).map(node => node.name).join(' / ');
      details.set(type, { category, recipe: tag.recipe ?? [], icon: numeric(icon), price: tag.Price, volume: tag.Volume, mass: tag.Mass });
    }
  });
  for (const [locale, file] of packs) {
    walk(await readLocal(file), (tag, stack) => {
      if (stack.at(-1)?.name === 'Element') {
        if (tag.name === 'Translation') stack.at(-1).translation = tag.value.trim();
        if (tag.name === 'Original') stack.at(-1).original = tag.value.trim();
      }
      if (tag.name !== 'Element') return;
      const id = /^#BLOCK_(\d+)_BLOCKNAME$/.exec(tag.attributes.var);
      if (id && tag.translation) {
        const key = Number(id[1]);
        if (!aliases.has(key)) aliases.set(key, new Map());
        aliases.get(key).set(locale, { text: tag.translation, original: tag.original });
      }
    });
  }
  return { details, aliases, icons };
}

function numeric(value) {
  const n = Number(value);
  return value?.trim() && Number.isFinite(n) && n >= 0 ? n : undefined;
}

export function translatedNames(item, metadata) {
  const names = new Map();
  for (const [locale, alias] of metadata?.aliases.get(item.typeId) ?? []) {
    if (alias.original === item.name) names.set(locale, alias.text);
  }
  return names;
}

const fold = value => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
export function matches(item, names, query) {
  const needle = fold(query.trim());
  return String(item.typeId) === needle || [item.key, item.name, ...names.values()].some(value => value && fold(value).includes(needle));
}

export function differences(before, after, oldMeta, newMeta) {
  const byId = new Map(before.map(item => [item.typeId, item.key]));
  const old = new Map(before.map(item => [item.key, item])), changes = [];
  for (const item of after) {
    const previous = old.get(item.key), occupant = byId.get(item.typeId);
    old.delete(item.key);
    if (occupant && occupant !== item.key) changes.push(['collision', item.typeId + ' ' + occupant + ' → ' + item.key]);
    if (!previous) changes.push(['added', item.key + ' ' + item.typeId]);
    else {
      const changeset = [];
      for (const field of ['typeId', 'name', 'status', 'inShop', 'price', 'volume', 'mass', 'category', 'icon']) {
        const a = previous[field] ?? oldMeta?.details.get(item.key)?.[field];
        const b = item[field] ?? newMeta?.details.get(item.key)?.[field];
        if (a !== b && (field in item || oldMeta && newMeta)) changeset.push(field + ' ' + (a ?? '—') + ' → ' + (b ?? '—'));
      }
      if (changeset.length) changes.push([item.status === 'removed' ? 'removed' : 'changed', item.key + ' ' + changeset.join(', ')]);
    }
  }
  for (const item of old.values()) changes.push(['removed', item.key + ' ' + item.typeId]);
  return changes;
}

/** Only structured semantic references. Opaque Lua and retained originals are never interpreted. */
export function catalogIssues(semantics, items, previous) {
  const available = new Map(items.map(item => [item.typeId, item]));
  const old = new Map(previous.map(item => [item.typeId, item.key])), issues = [];
  function check(id, path) {
    if (!Number.isInteger(id) || id === 0) return;
    const current = available.get(id), before = old.get(id);
    if (!current || current.status !== 'present') issues.push([current?.status ?? 'absent', id + ' · ' + path]);
    if (before && current && current.key !== before) issues.push(['collision', id + ' · ' + before + ' → ' + current.key + ' · ' + path]);
  }
  function visit(value, path) {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      const field = path + '.' + key;
      if (['typeId', 'ITEM_TYPE', 'TYPE_ID', 'ITEM', 'REWARD_ITEM'].includes(key)) check(child, field);
      else if (key === 'inventory' && child && typeof child === 'object') {
        for (const id of Object.keys(child)) check(Number(id), field + '.' + id);
      } else visit(child, field);
    }
  }
  for (const group of ['nodes', 'quests', 'modules', 'moduleInstances', 'scenarios', 'drafts']) {
    for (const row of semantics[group]) visit(row, group + '/' + row.id);
  }
  return issues;
}

export function production(data, details, quantity) {
  if (!data.recipe.length || data.price === undefined) return null;
  let cost = 0;
  const inputs = [];
  for (const { type, count } of data.recipe) {
    const price = details.get(type)?.price;
    if (price === undefined || !Number.isSafeInteger(count) || count < 1) return null;
    cost += count * price;
    inputs.push(type + ' × ' + count * quantity);
  }
  return { inputs, cost: cost * quantity, margin: (data.price - cost) * quantity };
}
