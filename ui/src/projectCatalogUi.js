/** Local, inert catalogue authoring. Saved projects never grant themselves target trust. */
import { importProjectBlockCatalog, openProjectBlockCatalog } from '../../src/project/ProjectCatalog.ts';
import { businessReadView } from './projectReadView.js';
import { installation, localMetadata, readLocal } from './projectCatalogTools.js';
import { catalogView } from './projectCatalogView.js';
import { createNpcProject } from '../../src/project/NpcProject.ts';
import { catalogMessage as message } from './projectCatalogMessages.js';

export function createProjectCatalogUI({ projectUI, document }) {
  const element = id => document.getElementById(id), resources = projectUI.resources;
  let generation = 0, busy = false, volume, recipe, category;
  document.querySelectorAll('[data-catalog-message]').forEach(node => { node.textContent = message(node.dataset.catalogMessage); });
  const report = error => { element('catalogStatus').textContent = message('refused') + ': ' + (error.message === 'CATALOG_EFFECTIVE_CONFIG_REQUIRED' ? message('effective') : String(error.message)); };
  const clear = () => { view.clear(); element('catalogResults').replaceChildren(); element('catalogSelectedId').value = ''; element('catalogProvenance').textContent = ''; };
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
    const compare = element('catalogCompare').value;
    let previous;
    if (compare) {
      const ref = draft.project.semantics.catalogs.find(c => c.id === compare).resourceRef;
      const path = draft.project.semantics.resources.find(r => r.id === ref).path;
      previous = await openProjectBlockCatalog(draft.project, compare,
        Uint8Array.from(atob(entries.find(e => e.path === path).content), char => char.charCodeAt(0)));
    }
    const trusted = await resources.target(resource.sha256);
    unchanged(draft.stamp, token);
    if (trusted && Object.keys(catalog.fingerprint).some(key => trusted[key] !== catalog.fingerprint[key]))
      throw new Error('CATALOG_LOCAL_TARGET_MISMATCH');
    element('catalogProvenance').textContent = JSON.stringify(catalog.fingerprint, null, 2);
    const selectable = catalog.targetMatchesProject && trusted !== undefined;
    element('catalogStatus').textContent = !catalog.targetMatchesProject ? message('mismatch') : trusted ? message('trusted') : message('untrusted');
    category = () => {
      unchanged(draft.stamp, token);
      return view.category(catalog, trusted);
    };
    const shop = element('catalogShopOnly').checked;
    for (const { row, item, select } of view.results(catalog, previous, draft.project.semantics)) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = message('use'); button.dataset.catalogItem = String(item.typeId);
      button.disabled = !selectable || item.status !== 'present' || shop && item.inShop !== true;
      button.addEventListener('click', () => {
        try {
          unchanged(draft.stamp, token);
          if (element('catalogChoice').value !== id || element('catalogShopOnly').checked !== shop) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
          if (!catalog.targetMatchesProject || !trusted) throw new Error('CATALOG_TARGET_MISMATCH');
          const selected = catalog.requireItem(item.typeId, trusted, shop);
          element('catalogSelectedId').value = String(selected.typeId);
          volume = inventory => { unchanged(draft.stamp, token); return view.volume(catalog, trusted, inventory); };
          recipe = () => { unchanged(draft.stamp, token); return view.recipe(catalog, trusted); };
          select(() => {
            try { unchanged(draft.stamp, token); return String(selected.typeId); }
            catch (error) { report(error); return null; }
          });
        } catch (error) { report(error); }
      });
      row.append(button); element('catalogResults').append(row);
    }
    return true;
  }
  const requestSearch = () => { const token = generation + 1; void search().catch(error => {
    // A completed older query must not overwrite a newer query's status/results.
    if (token === generation) report(error);
  }); };
  const view = catalogView(document, requestSearch);
  async function importCatalog(reconnect = false) {
    if (busy) return false;
    busy = true; element('catalogImport').disabled = true;
    const token = ++generation;
    let applied = false;
    try {
      const draft = projectUI.businessDraft();
      const options = Object.fromEntries(['id', 'resourceId', 'path', 'name'].map(key => [key, element('catalogImport-' + key).value]));
      const setTarget = element('catalogSetTarget').checked, choice = element('catalogChoice').value;
      const folder = element('catalogFolder').files;
      const { files, icons, packs } = folder.length ? installation(folder)
        : { files: ['catalogConfig', 'catalogTypes'].map(id => element(id).files?.[0]), icons: new Map(), packs: new Map() };
      const version = element('catalogImport-build').value;
      const [blockConfig, blockTypes, installed] = await Promise.all(files.map(readLocal));
      const build = installed?.trim() ?? version;
      unchanged(draft.stamp, token);
      if (reconnect) {
        const row = draft.project.semantics.catalogs.find(c => c.id === choice);
        if (!row) throw new Error('CATALOG_REFERENCE');
        const resource = draft.project.semantics.resources.find(r => r.id === row.resourceRef);
        const empty = createNpcProject('Verification', draft.project.semantics.targets, () => 'verification');
        const check = await importProjectBlockCatalog(empty, { build, blockConfig, blockTypes },
          { id: row.id, resourceId: resource.id, path: resource.path, name: row.name });
        if (resource.sha256 !== check.fingerprint.catalogSha256) throw new Error('CATALOG_TARGET_MISMATCH');
        const meta = await localMetadata(blockConfig, packs, icons);
        const entries = await resources.entries(draft.project);
        unchanged(draft.stamp, token);
        await resources.save(draft.project, entries, true, check.fingerprint);
        unchanged(draft.stamp, token);
        view.attach(resource.sha256, meta);
        return await search();
      }
      const source = setTarget ? { ...draft.project, semantics: { ...draft.project.semantics,
        targets: { ...draft.project.semantics.targets, engine: build } } } : draft.project;
      const imported = await importProjectBlockCatalog(source, { build, blockConfig, blockTypes }, options);
      const meta = await localMetadata(blockConfig, packs, icons);
      const entries = await resources.entries(draft.project);
      unchanged(draft.stamp, token);
      await resources.save(imported.project, [...entries, imported.entry], true, imported.fingerprint);
      unchanged(draft.stamp, token);
      // Bytes/trust commit first. A failed or cancelled business apply can leave
      // only harmless content-addressed resources; never a false saved project.
      const staged = projectUI.stageBusinessEdit(imported.project, draft.stamp);
      applied = await projectUI.applyBusinessDraft(staged.stamp);
      element('catalogStatus').textContent = message(applied ? 'imported' : 'staged');
      if (applied) { view.attach(imported.fingerprint.catalogSha256, meta); element('catalogChoice').value = options.id; await search(); }
    } catch (error) { report(error); applied = false; }
    finally { busy = false; element('catalogImport').disabled = false; }
    return applied;
  }
  element('catalogReconnect').onclick = () => void importCatalog(true);
  element('catalogImport').addEventListener('click', () => void importCatalog());
  for (const id of ['catalogChoice', 'catalogShopOnly']) element(id).addEventListener('change', requestSearch);
  element('catalogQuery').addEventListener('input', requestSearch);
  return {
    import: importCatalog, search,
    category() {
      if (!category) throw new Error('CATALOG_CATEGORY_REQUIRED');
      return category();
    },
    volume(inventory) {
      if (!volume) throw new Error('CATALOG_VOLUME_UNAVAILABLE');
      return volume(inventory);
    },
    recipe() {
      if (!recipe) throw new Error('CATALOG_RECIPE_UNAVAILABLE');
      return recipe();
    },
    refresh() {
      generation++; clear();
      let draft;
      try { draft = businessReadView(projectUI); }
      catch (error) { report(error); return; }
      const selected = element('catalogChoice').value;
      view.reset();
      const compare = element('catalogCompare');
      compare.replaceChildren(); element('catalogChoice').replaceChildren();
      for (const [value, label] of [['', message('choose')], ...draft.project.semantics.catalogs.map(row => [row.id, row.name])]) {
        const option = document.createElement('option'); option.value = value; option.textContent = label; element('catalogChoice').append(option); compare.append(option.cloneNode(true));
      }
      element('catalogChoice').value = draft.project.semantics.catalogs.some(row => row.id === selected) ? selected : '';
      // Refresh already admitted the full current draft and cleared the result.
      // With no selection there is no query to authorize or resources to read.
      element('catalogStatus').textContent = '';
      if (element('catalogChoice').value) requestSearch();
    },
  };
}
