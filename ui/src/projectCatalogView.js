import { catalogMessage as message } from './projectCatalogMessages.js';
import { getLocale } from './i18n.js';
import { matches, translatedNames, differences, catalogIssues, production } from './projectCatalogTools.js';

export function catalogView(document, requestSearch) {
  const element = id => document.getElementById('catalog' + id), browser = document.defaultView;
  const sheets = new Map(), favorites = new Set(), metadata = new Map();
  let page = 0, selected, target, details, verify;
  const apply = element('Apply');
  apply.disabled = true;
  function reset() {
    page = 0;
    element('Category').replaceChildren();
  }
  function clear() {
    selected = null; apply.disabled = true;
    for (const id of ['Changes', 'Page', 'Totals', 'Issues']) element(id).textContent = '';
    for (const id of ['Prev','Next']) element(id).disabled = true;
  }
  function totals() {
    const quantity = element('Quantity').valueAsNumber, output = element('Totals');
    output.textContent = '';
    if (!selected || !element('Quantity').checkValidity() || !Number.isInteger(quantity)) return;
    const number = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 10 });
    const lines = ['price', 'mass', 'volume'].map((key, index) => {
      const value = selected[key], unit = [' cr', ' t', ' m³'][index];
      return message(key) + ' · ' + (value === undefined ? '—' :
        number.format(value) + unit + ' × ' + quantity + ' = ' + number.format(value * quantity) + unit);
    });
    const estimate = production(selected, details, quantity);
    if (estimate) lines.push(...estimate.inputs, message('cost') + ' ' + number.format(estimate.cost) + ' cr',
      message('margin') + ' ' + number.format(estimate.margin) + ' cr');
    output.textContent = lines.join('\n');
  }
  function icon(row, data, meta) {
    const n = data?.icon, file = meta?.icons.get(Math.floor(n / 256));
    if (!file || !Number.isInteger(n) || file.type !== 'image/png' || file.size > 4194304) return;
    if (!sheets.has(file)) sheets.set(file, browser.URL.createObjectURL(file));
    const sprite = document.createElement('span');
    sprite.className = 'catalogIcon';
    sprite.style.backgroundImage = 'url("' + sheets.get(file) + '")';
    sprite.style.backgroundPosition = -(n % 16) * 40 + 'px ' + -Math.floor(n % 256 / 16) * 40 + 'px';
    row.append(sprite);
  }
  function results(catalog, previous, semantics) {
    const items = catalog.search(''), meta = metadata.get(catalog.fingerprint.catalogSha256);
    const prior = previous?.search('') ?? [];
    const issues = catalogIssues(semantics, items, prior);
    element('Issues').textContent = message('issues') + ' · ' + issues.length + '\n' +
      issues.map(([key, text]) => message(key) + ' · ' + text).join('\n');
    if (previous) {
      const old = metadata.get(previous.fingerprint.catalogSha256);
      const changes = differences(prior, items, old, meta);
      element('Changes').textContent = changes.length + '\n' + changes.map(([key, text]) => message(key) + ' · ' + text).join('\n');
    }
    const category = element('Category'), query = element('Query').value;
    if (!category.options.length && meta) {
      const categories = new Set([...meta.details.values()].map(data => data.category).filter(Boolean));
      category.add(new browser.Option(message('choose'), ''));
      for (const path of [...categories].sort()) category.add(new browser.Option(path, path));
    }
    const filtered = [];
    for (const item of items) {
      const data = meta?.details.get(item.key), names = translatedNames(item, meta);
      const key = item.typeId + '/' + item.key;
      if (category.value && data?.category !== category.value || element('Favorites').checked && !favorites.has(key)
        || !matches(item, names, query)) continue;
      filtered.push({ item, data, names, key });
    }
    const pages = Math.ceil(filtered.length / 100);
    page = Math.max(0, Math.min(page, pages - 1));
    element('Page').textContent = (pages ? page + 1 : 0) + ' / ' + pages;
    element('Prev').disabled = page === 0;
    element('Next').disabled = page + 1 >= pages;
    const count = document.createElement('p'); count.textContent = message('count') + ': ' + filtered.length;
    element('Results').append(count);
    return filtered.slice(page * 100, page * 100 + 100).map(({ item, data, names, key }) => {
      const row = document.createElement('div'), label = document.createElement('span'), star = document.createElement('input');
      star.type = 'checkbox'; star.title = message('favorites'); star.setAttribute('aria-label', star.title + ' ' + item.key);
      star.checked = favorites.has(key);
      star.onchange = () => {
        if (star.checked) favorites.add(key); else favorites.delete(key);
        if (element('Favorites').checked) requestSearch();
      };
      const favorite = document.createElement('label'); favorite.append(star, '★'); row.append(favorite);
      icon(row, data, meta);
      label.textContent = [item.typeId, item.key, item.name, names.get(getLocale()), message(item.status), data?.category].filter(Boolean).join(' — ');
      row.append(label);
      return { row, item, select(check) { verify = check; selected = data; details = meta?.details; totals(); apply.disabled = !target; } };
    });
  }
  element('Quantity').oninput = totals;
  element('Next').onclick = () => { page++; requestSearch(); };
  element('Prev').onclick = () => { page--; requestSearch(); };
  for (const key of ['Category', 'Favorites', 'Compare']) element(key).onchange = () => { page = 0; requestSearch(); };
  element('Choice').addEventListener('change', reset);
  element('Query').addEventListener('input', () => { page = 0; });
  document.addEventListener('catalog-pick', event => {
    target = event.target; apply.disabled = true;
    document.getElementById('projectCatalogPanel').open = true;
    element('Query').value = target.value;
    reset(); element('Favorites').checked = false;
    element('Query').focus(); requestSearch();
  });
  apply.onclick = () => {
    apply.disabled = true;
    if (!target.isConnected || target.disabled) return;
    const value = verify();
    if (value === null) return;
    target.value = value;
    target.dispatchEvent(new browser.Event('change', { bubbles: true }));
    target.focus(); target = null;
  };
  return { results, clear, reset, category(catalog, trusted) {
    const group = element('Category').value, data = metadata.get(catalog.fingerprint.catalogSha256);
    if (!group || !data || !trusted || !catalog.targetMatchesProject) throw new Error('CATALOG_CATEGORY_REQUIRED');
    return catalog.search('').filter(i => i.inShop && i.status === 'present' && data.details.get(i.key)?.category === group
      && matches(i, translatedNames(i, data), element('Query').value)).map(i => {
      const item = catalog.requireItem(i.typeId, trusted, true);
      return { typeId: item.typeId, name: item.name, price: data.details.get(item.key).price };
    });
  }, volume(catalog, trusted, inventory) {
    return Object.entries(inventory).reduce((sum, [id, count]) => {
      const item = catalog.requireItem(Number(id), trusted);
      const volume = details?.get(item.key)?.volume;
      if (!Number.isFinite(volume)) throw new Error('CATALOG_VOLUME_UNAVAILABLE ' + id);
      return sum + volume * count;
    }, 0);
  }, recipe(catalog, trusted) {
    if (!selected?.recipe.length) throw new Error('CATALOG_RECIPE_UNAVAILABLE');
    const items = new Map(catalog.search('').map(item => [item.key, item.typeId]));
    return selected.recipe.map(({ type, count }) => {
      const item = catalog.requireItem(items.get(type), trusted);
      return { name: item.name, typeId: item.typeId, count };
    });
  }, attach(hash, data) {
    for (const url of sheets.values()) browser.URL.revokeObjectURL(url);
    sheets.clear(); metadata.set(hash, data); reset();
  } };
}
