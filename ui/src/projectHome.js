import { authoringMessage as message } from './authoringMessages.js';
import { authoringIndex } from './authoringModel.js';
import { loadNpcProject, serializeNpcProject, validateNpcProject } from '../../src/project/NpcProject.ts';
import { projectBackup } from '../../src/project/ProjectBundle.ts';

// Named snapshots are separate from rotating CAS history. Resource references
// point at the same immutable content hashes as their parent project.
export function archive(db, method, key, value) {
  return new Promise((resolve, reject) => {
    const opening = db.open('npc-named-snapshots-v1', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('versions');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const connection = opening.result;
      const tx = connection.transaction('versions', method === 'list' ? 'readonly' : 'readwrite');
      connection.close();
      const store = tx.objectStore('versions');
      tx.onabort = () => reject(tx.error);
      const request = method === 'list' ? store.getAll() : method === 'add' ? store.add(value, key) : store.delete(key);
      tx.oncomplete = () => resolve(request.result);
    };
  });
}
function entities(project) {
  const rows = new Map();
  for (const [kind, items] of Object.entries(project.semantics)) if (Array.isArray(items))
    for (const row of items) rows.set(row.id, { kind, row });
  return rows;
}
export function compareVersions(before, after) {
  if (before.project.id !== after.project.id) throw new Error('PROJECT_ID_MISMATCH');
  const a = entities(before), b = entities(after), changes = [];
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const older = a.get(id), newer = b.get(id);
    if (JSON.stringify(older) !== JSON.stringify(newer))
      changes.push({ id, kind: (older ?? newer).kind, before: older?.row, after: newer?.row });
  }
  return changes;
}
export function recover(before, after, ids) {
  if (before.project.id !== after.project.id || !ids.length) throw new Error('PROJECT_RECOVERY_SELECTION');
  const old = entities(before), next = structuredClone(after), live = entities(next), index = authoringIndex(before, null);
  const queue = new Set(ids);
  for (const id of queue) {
    const { row, kind } = old.get(id), target = live.get(id);
    if (target && target.kind !== kind) throw new Error('PROJECT_RECOVERY_CONFLICT');
    const replacement = structuredClone(row), rows = next.semantics[kind];
    if (target) rows[rows.indexOf(target.row)] = replacement;
    else rows.push(replacement);
    for (const edge of index.links(id).outgoing) if (old.has(edge.targetId) && !live.has(edge.targetId)) queue.add(edge.targetId);
  }
  // Recover reverse membership without overwriting unrelated edits to owners.
  const ownership = new Map([...next.semantics.nodes, ...next.semantics.npcs].map(row => [row.id, row]));
  for (const id of queue) {
    const { kind, row } = old.get(id);
    if (kind === 'choices' || kind === 'dialogues') {
      const refs = kind === 'choices' ? ownership.get(row.ownerNodeRef).choiceRefs : ownership.get(row.npcRef).dialogueRefs;
      if (!refs.includes(id)) refs.push(id);
    }
  }
  const changed = new Set([...queue].map(id => index.lookup(id)?.dialogueId));
  const shared = [...queue].some(id => ['texts', 'modules', 'moduleInstances', 'quests'].includes(old.get(id).kind));
  for (const dialogue of next.semantics.dialogues) {
    const affected = changed.has(dialogue.id) || shared;
    if (affected) delete next.presentation.workspaces[dialogue.id];
  }
  const errors = validateNpcProject(next);
  if (errors.length) throw new Error(JSON.stringify(errors.slice(0, 5)));
  return next;
}

// One handle for one explicitly approved project, never a globally remembered path.
export function directoryCopies(browser, ui, status) {
  let active, timer, generation = 0;
  function stop() {
    generation++; active = null; browser.clearTimeout(timer); status('');
  }
  async function copy() {
    const target = active, raw = ui.controller.export(), project = ui.controller.projectView();
    if (!target || target.owner !== project.project.id || target.last === raw) return;
    const entries = await ui.resources.entries(project);
    if (active !== target || raw !== ui.controller.export()) return;
    const filename = 'npc-' + Date.now() + '-' + browser.crypto.randomUUID() + '.npc-backup.json';
    const file = await target.folder.getFileHandle(filename, { create: true });
    const output = await file.createWritable();
    try {
      await output.write(JSON.stringify(projectBackup(project, entries)));
      if (target !== active) return await output.abort();
      await output.close();
      target.last = raw;
      status(filename);
    } catch (error) { await output.abort(); throw error; }
  }
  return { stop, copy,
    async start() {
      if (!browser.showDirectoryPicker) throw new Error('DIRECTORY_PICKER_UNAVAILABLE');
      const owner = ui.businessView().project.project.id;
      if (!browser.confirm(message('homeAllow'))) return;
      stop();
      const ticket = generation, folder = await browser.showDirectoryPicker({ mode: 'readwrite' });
      if (ticket !== generation || owner !== ui.businessView().project.project.id) return;
      active = { owner, folder }; await copy();
    },
    saved() {
      if (!active) return;
      browser.clearTimeout(timer);
      timer = browser.setTimeout(() => copy().catch(error => status(error.message)), 1000);
    },
  };
}

export function installHome(browser, ui) {
  const document = browser.document, get = id => document.getElementById(id), el = key => get('home' + key);
  const create = (tag, text) => { const node = document.createElement(tag); node.textContent = text; return node; };
  const dialog = el('Dialog'), report = el('Report'), timeline = el('Versions');
  const folder = id => 'npc.folder.' + id, recent = id => 'npc.recent.' + id;
  const copies = directoryCopies(browser, ui, text => { el('DirectoryStatus').textContent = text; });
  let versions, draft, previous, origin, descriptionOwner;
  const description = project => {
    const value = project?.presentation.navigation.description;
    return typeof value === 'string' ? value : '';
  };
  const bind = (key, action) => el(key).onclick = async () => {
    report.textContent = '';
    try { await action(); } catch (error) { report.textContent = error.message; }
  };
  const options = (select, rows) => select.replaceChildren(...rows.map(([value, name]) => {
    const option = create('option', name); option.value = value; return option;
  }));
  function saved() {
    copies.saved();
    const id = ui.controller.projectView().project.id;
    try { browser.localStorage.setItem(recent(id), String(Date.now())); } catch { /* Optional metadata. */ }
  }
  async function refresh() {
    const storage = browser.localStorage, current = ui.controller.projectView(), id = current?.project.id;
    const rows = await ui.homeRows(), named = await archive(browser.indexedDB, 'list');
    const cards = el('Cards'); cards.replaceChildren();
    rows.sort((a, b) => Number(storage.getItem(recent(b.key))) - Number(storage.getItem(recent(a.key))));
    const folders = new Map();
    for (const { key, record } of rows) {
      const p = loadNpcProject(record.current).project;
      if (!p) continue;
      const path = storage.getItem(folder(key)) || '—';
      if (!folders.has(path)) {
        const group = create('section', ''); group.append(create('h4', path)); cards.append(group); folders.set(path, group);
      }
      const button = create('button', p.project.name), s = p.semantics;
      const thumb = create('span', '');
      for (const n of s.nodes.slice(0, 24)) thumb.append(create('i', n.choiceRefs.length ? '◆' : '●'));
      button.append(thumb, create('small', '♟ ' + s.npcs.length + '   ☰ ' + s.dialogues.length + '   ◉ ' + s.nodes.length));
      const summary = create('small', description(p));
      summary.className = 'projectSummary';
      summary.title = summary.textContent;
      button.append(summary);
      button.onclick = () => { dialog.close(); get('savedProjects').value = String(ui.homeIndex(key)); get('projectOpenSaved').click(); };
      folders.get(path).append(button);
    }
    el('Folder').value = storage.getItem(folder(id)) ?? '';
    const history = current ? (await ui.controller.history())?.history ?? [] : [];
    versions = [...named.filter(v => v.owner === id).reverse(), ...history.map((raw, i) => ({ raw, name: '#' + (i + 1) })).reverse()];
    options(timeline, versions.map((v, i) => [i, v.key ? v.date + ' · ' + v.name + ' · ' + v.memo : v.name]));
    el('Changes').replaceChildren(); previous = null;
    const bytes = text => new TextEncoder().encode(text).length;
    el('Storage').textContent = rows.length + ' · ' + rows.reduce((sum, r) => sum + bytes(r.record.current), 0)
      + ' B  +  ' + named.length + ' · ' + named.reduce((sum, v) => sum + bytes(v.raw), 0) + ' B';
  }
  bind('Title', async () => {
    dialog.showModal();
    descriptionOwner = ui.controller.projectView();
    el('Description').value = description(descriptionOwner);
    el('Describe').disabled = !descriptionOwner;
    el('Examples').replaceChildren(...Array.from(get('exampleSelect').children, child => child.cloneNode(true)));
    await refresh();
  });
  bind('Describe', async () => {
    const view = ui.businessView();
    if (view.dirty || view.project.project.id !== descriptionOwner.project.id ||
        description(view.project) !== description(descriptionOwner)) throw new Error(message('descriptionConflict'));
    const candidate = structuredClone(view.project);
    candidate.presentation.navigation.description = el('Description').value.trim();
    const staged = ui.stageBusinessEdit(candidate, view.stamp);
    if (!await ui.applyBusinessDraft(staged.stamp)) throw new Error(message('descriptionConflict'));
    descriptionOwner = ui.controller.projectView();
    await refresh();
    report.textContent = message('descriptionSaved');
  });
  bind('Backup', () => { dialog.close(); get('projectFile').click(); });
  bind('Example', () => { dialog.close(); return ui.loadNamedExample(el('Examples').value); });
  bind('Template', () => { dialog.close(); get('wizardPanel').open = true; get('wizardPanel').scrollIntoView(); });
  bind('Move', () => {
    browser.localStorage.setItem(folder(ui.businessView().project.project.id), el('Folder').value.trim());
    return refresh();
  });
  bind('Pin', async () => {
    const view = ui.businessView(), name = el('Name').value.trim();
    if (view.dirty || !name) throw new Error('PROJECT_CHECKPOINT_NAME_OR_DRAFT');
    const key = Date.now() + '-' + browser.crypto.randomUUID();
    await archive(browser.indexedDB, 'add', key, { key, name, memo: el('Memo').value, owner: view.project.project.id,
      date: new Date().toISOString(), raw: serializeNpcProject(view.project) });
    await refresh();
  });
  const selected = () => versions[timeline.value];
  bind('Remove', async () => {
    const key = selected()?.key;
    if (!key) throw new Error('PROJECT_NAMED_CHECKPOINT_REQUIRED');
    if (browser.confirm(message('homeDelete'))) { await archive(browser.indexedDB, 'delete', key); await refresh(); }
  });
  bind('Compare', () => {
    draft = ui.businessView();
    origin = selected();
    if (!origin) throw new Error('PROJECT_NO_HISTORY_SELECTION');
    previous = loadNpcProject(origin.raw).project;
    const diff = compareVersions(previous, draft.project).filter(row => !el('Trash').checked || !row.after);
    report.textContent = JSON.stringify(diff, null, 2);
    options(el('Changes'), diff.filter(row => row.before).map(row => [row.id, row.kind + ' · ' + row.id]));
  });
  bind('Recover', () => {
    if (!previous || selected() !== origin) throw new Error('PROJECT_COMPARE_FIRST');
    const candidate = recover(previous, draft.project, Array.from(el('Changes').selectedOptions, o => o.value));
    ui.stageBusinessEdit(candidate, draft.stamp);
    get('projectJson').closest('details').open = true;
    report.textContent = message('homeStaged');
    previous = null;
  });
  bind('Directory', copies.start);
  bind('Off', copies.stop);
  document.addEventListener('npc-saved', saved);
  return { saved, refresh, copies };
}
