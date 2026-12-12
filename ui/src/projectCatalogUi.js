/** Local, inert catalogue authoring. Saved projects never grant themselves target trust. */
import { importProjectBlockCatalog, openProjectBlockCatalog } from '../../src/project/ProjectCatalog.ts';
import { businessReadView } from './projectReadView.js';
import { CATALOG_LIMITS } from '../../src/project/BlockCatalogParser.ts';
import { catalogMessage as message } from './projectCatalogMessages.js';

export function createProjectCatalogUI({ projectUI, document }) {
  const element = id => document.getElementById(id), resources = projectUI.resources;
  let generation = 0, busy = false;
  document.querySelectorAll('[data-catalog-message]').forEach(node => { node.textContent = message(node.dataset.catalogMessage); });
  const report = error => { element('catalogStatus').textContent = message('refused') + ': ' + String(error.message); };
  const clear = () => { element('catalogResults').replaceChildren(); element('catalogSelectedId').value = ''; element('catalogProvenance').textContent = ''; };
  // Search/selection only read admitted data. Re-run the full live guard at
  // every boundary without allocating an unused mutable whole-project copy.
  const unchanged = (stamp, token) => {
    if (token !== generation || businessReadView(projectUI).stamp !== stamp) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
  };
  async function search() {
    const token = ++generation;
    clear(); element('catalogStatus').textContent = '';
    const draft = businessReadView(projectUI), id = element('catalogChoice').value;
    if (!id) return false;
    const row = draft.project.semantics.catalogs.find(catalog => catalog.id === id);
    if (!row) throw new Error('CATALOG_REFERENCE');
    const resource = draft.project.semantics.resources.find(resource => resource.id === row.resourceRef);
    const entries = await resources.entries(draft.project);
    unchanged(draft.stamp, token);
    const entry = entries.find(entry => entry.path === resource.path);
    const bytes = Uint8Array.from(atob(entry.content), char => char.charCodeAt(0));
    const catalog = await openProjectBlockCatalog(draft.project, id, bytes);
    const trusted = await resources.target(resource.sha256);
    unchanged(draft.stamp, token);
    if (trusted && Object.keys(catalog.fingerprint).some(key => trusted[key] !== catalog.fingerprint[key]))
      throw new Error('CATALOG_LOCAL_TARGET_MISMATCH');
    element('catalogProvenance').textContent = JSON.stringify(catalog.fingerprint, null, 2);
    const selectable = catalog.targetMatchesProject && trusted !== undefined;
    element('catalogStatus').textContent = !catalog.targetMatchesProject ? message('mismatch') : trusted ? message('trusted') : message('untrusted');
    const shop = element('catalogShopOnly').checked, items = catalog.search(element('catalogQuery').value);
    const count = document.createElement('p'); count.textContent = message('count') + ': ' + items.length;
    element('catalogResults').append(count);
    for (const item of items.slice(0, 100)) {
      const row = document.createElement('div'), label = document.createElement('span'), button = document.createElement('button');
      label.textContent = item.typeId + ' — ' + item.key + ' — ' + (item.name ?? '') + ' — ' + message(item.status);
      button.type = 'button'; button.textContent = message('use'); button.dataset.catalogItem = String(item.typeId);
      button.disabled = !selectable || item.status !== 'present' || shop && item.inShop !== true;
      button.addEventListener('click', () => {
        try {
          unchanged(draft.stamp, token);
          if (element('catalogChoice').value !== id || element('catalogShopOnly').checked !== shop) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
          if (!catalog.targetMatchesProject || !trusted) throw new Error('CATALOG_TARGET_MISMATCH');
          const selected = catalog.requireItem(item.typeId, trusted, shop);
          element('catalogSelectedId').value = String(selected.typeId);
        } catch (error) { report(error); }
      });
      row.append(label, button); element('catalogResults').append(row);
    }
    return true;
  }
  const requestSearch = () => { const token = generation + 1; void search().catch(error => {
    // A completed older query must not overwrite a newer query's status/results.
    if (token === generation) report(error);
  }); };
  async function importCatalog() {
    if (busy) return false;
    busy = true; element('catalogImport').disabled = true;
    const token = ++generation;
    let applied = false;
    try {
      const draft = projectUI.businessDraft();
      const options = Object.fromEntries(['id', 'resourceId', 'path', 'name'].map(key => [key, element('catalogImport-' + key).value]));
      const build = element('catalogImport-build').value, setTarget = element('catalogSetTarget').checked;
      const files = ['catalogConfig', 'catalogTypes'].map(id => element(id).files?.[0]);
      if (files.some(file => !file)) throw new Error('CATALOG_FILES_REQUIRED');
      if (files.some(file => file.size > CATALOG_LIMITS.sourceBytes)) throw new Error('CATALOG_SOURCE_LIMIT');
      const contents = await Promise.all(files.map(file => file.arrayBuffer()));
      unchanged(draft.stamp, token);
      // Preserve a UTF-8 BOM in the string so re-encoding binds the actual
      // imported bytes, not a silently normalized configuration snapshot.
      const [blockConfig, blockTypes] = contents.map(bytes => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes));
      const source = setTarget ? { ...draft.project, semantics: { ...draft.project.semantics,
        targets: { ...draft.project.semantics.targets, engine: build } } } : draft.project;
      const imported = await importProjectBlockCatalog(source, { build, blockConfig, blockTypes }, options);
      const entries = await resources.entries(draft.project);
      unchanged(draft.stamp, token);
      await resources.save(imported.project, [...entries, imported.entry], true, imported.fingerprint);
      unchanged(draft.stamp, token);
      // Bytes/trust commit first. A failed or cancelled business apply can leave
      // only harmless content-addressed resources; never a false saved project.
      const staged = projectUI.stageBusinessEdit(imported.project, draft.stamp);
      applied = await projectUI.applyBusinessDraft(staged.stamp);
      element('catalogStatus').textContent = message(applied ? 'imported' : 'staged');
      if (applied) { element('catalogChoice').value = options.id; await search(); }
    } catch (error) { report(error); applied = false; }
    finally { busy = false; element('catalogImport').disabled = false; }
    return applied;
  }
  element('catalogImport').addEventListener('click', () => void importCatalog());
  for (const id of ['catalogChoice', 'catalogShopOnly']) element(id).addEventListener('change', requestSearch);
  element('catalogQuery').addEventListener('input', requestSearch);
  return {
    import: importCatalog, search,
    refresh() {
      generation++; clear();
      let draft;
      try { draft = businessReadView(projectUI); }
      catch (error) { report(error); return; }
      const selected = element('catalogChoice').value;
      element('catalogChoice').replaceChildren();
      for (const [value, label] of [['', message('choose')], ...draft.project.semantics.catalogs.map(row => [row.id, row.name])]) {
        const option = document.createElement('option'); option.value = value; option.textContent = label; element('catalogChoice').append(option);
      }
      element('catalogChoice').value = draft.project.semantics.catalogs.some(row => row.id === selected) ? selected : '';
      // Refresh already admitted the full current draft and cleared the result.
      // With no selection there is no query to authorize or resources to read.
      element('catalogStatus').textContent = '';
      if (element('catalogChoice').value) requestSearch();
    },
  };
}
