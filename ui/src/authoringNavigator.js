import { installMinimap } from './authoringMinimap.js';
/** Navigation owns only view state. All business selection goes through the guarded authoring controller. */
import { authoringMessage as message } from './authoringMessages.js';
import { searchAuthoring } from './authoringModel.js';

export function installNavigator(browser, workspace, select) {
  const { document } = browser, el = id => document.getElementById(id);
  const commands = el('commandDialog'), search = el('commandSearch'), marks = el('navMarks');
  const history = [], places = new Map(), views = new Map();
  let index, selected, project, dialogue, block, cursor = -1, travelling = false, diagnostic = -1;
  let reference, lastTabs, lastTrail;
  for (const node of document.querySelectorAll('[data-nav]')) {
    node.title = message(node.dataset.nav); node.setAttribute('aria-label', node.title);
  }
  el('navName').placeholder = message('navName');
  search.placeholder = message('navCommands') + ' · Ctrl+Shift+P';
  function action(label, click) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
    button.onclick = click; return button;
  }
  const position = () => ({ id: selected, dialogue, scale: workspace.scale, x: workspace.scrollX, y: workspace.scrollY });
  const restore = view => { workspace.setScale(view.scale); workspace.scroll(view.x, view.y); };
  function buttons() {
    el('navBack').disabled = cursor <= 0; el('navNext').disabled = cursor + 1 >= history.length;
    el('navMark').disabled = el('navStar').disabled = !selected;
    el('navFit').disabled = !block; el('navError').disabled = !index.diagnostics.length;
    el('navStar').setAttribute('aria-pressed', String(places.has('★ ' + selected)));
    el('navCycle').disabled = !reference && !index.links(selected).incoming.length;
  }
  function refreshPlaces() {
    marks.replaceChildren();
    for (const [name, view] of places) {
      const row = index.lookup(view.id);
      if (row) marks.add(new browser.Option(name.startsWith('★ ') ? '★ ' + (row.label ?? row.id) : name, name));
    }
    el('navJump').disabled = el('navDelete').disabled = !marks.options.length;
    buttons();
  }
  function save() {
    refreshPlaces();
    try { browser.localStorage.setItem('npc.places.' + project, JSON.stringify([...places])); }
    catch { el('authoringStatus').textContent = message('layoutStorage'); }
  }
  function load() {
    places.clear();
    try {
      const data = JSON.parse(browser.localStorage.getItem('npc.places.' + project) || '[]');
      for (const [name, view] of data) {
        if (typeof name === 'string' && typeof view.id === 'string' && [view.x, view.y, view.scale].every(Number.isFinite)
          && view.scale >= 0.3 && view.scale <= 3) places.set(name, view);
      }
    } catch { places.clear(); }
  }
  async function go(id, view, step) {
    if (travelling || !index.lookup(id)) return;
    travelling = true;
    try {
      if (await select(id, true)) {
        if (view) restore(view);
        if (step !== undefined) cursor = step;
        else record(id);
      }
    } finally { travelling = false; buttons(); }
  }
  function record(id) {
    if (!id || history[cursor] === id) return;
    history.splice(++cursor); history.push(id);
    if (history.length > 200) { history.shift(); cursor--; }
  }
  function move(step) {
    let next = cursor + step;
    while (history[next] && !index.lookup(history[next])) next += step;
    return go(history[next], null, next);
  }
  el('navBack').onclick = () => move(-1);
  el('navNext').onclick = () => move(1);
  el('navStar').onclick = () => {
    const key = '★ ' + selected;
    if (!places.delete(key)) places.set(key, position());
    save();
  };
  el('navMark').onclick = () => {
    const name = el('navName').value.trim();
    if (name && !name.startsWith('★ ')) { places.set(name, position()); save(); marks.value = name; }
  };
  el('navDelete').onclick = () => { places.delete(marks.value); save(); };
  el('navJump').onclick = () => {
    const view = places.get(marks.value); return go(view.id, view);
  };
  el('navCycle').onclick = async () => {
    const root = reference?.root ?? selected, refs = index.links(root).incoming.filter(edge => edge.resolved);
    if (!refs.length) return;
    const next = ((reference?.next ?? -1) + 1) % refs.length;
    reference = { root, next, target: refs[next].sourceId };
    await go(reference.target);
  };
  const errorStep = step => {
    const list = index.diagnostics;
    if (!list.length) return;
    if (diagnostic < 0 && step < 0) diagnostic = 0;
    diagnostic = (diagnostic + step + list.length) % list.length;
    el('authoringDiagnosticPanel').open = true;
    const issue = list[diagnostic];
    if (index.lookup(issue.entityId)) void go(issue.entityId);
    else el('authoringStatus').textContent = issue.code;
  };
  el('navError').onclick = () => errorStep(1);
  const map = installMinimap(browser, workspace, () => block, id => {
    const item = workspace.getBlockById(id);
    if (!item) return;
    const record = index.lookupBlock(id);
    if (record) void go(record.id);
    else { item.select(); workspace.centerOnBlock(id); }
  });
  el('navFit').onclick = () => {
    const item = workspace.getBlockById(block);
    if (!item) return;
    el('workspaceTablogic').click();
    const box = item.getBoundingRectangle(), metrics = workspace.getMetrics();
    workspace.setScale(Math.min(3, Math.max(0.3, Math.min((metrics.viewWidth - 40) / (box.right - box.left),
      (metrics.viewHeight - 40) / (box.bottom - box.top)))));
    workspace.centerOnBlock(block);
  };
  function results() {
    const query = search.value.trim().toLowerCase(), list = el('commandList');
    list.replaceChildren();
    for (const target of document.querySelectorAll('button:not(:disabled)')) {
      if (target.closest('dialog, #explorerResults, #dialogueOverview, #authoringDiagnostics, #authoringReferences, #catalogResults, #dialogueTabs')) continue;
      const label = target.title || target.textContent.trim();
      if (label && label.toLowerCase().includes(query)) list.append(action(label, () => { commands.close(); target.click(); }));
    }
    for (const row of searchAuthoring(index, query).slice(0, 100)) {
      list.append(action(message(row.kind) + ' · ' + (row.label ?? row.id), () => { commands.close(); return go(row.id); }));
    }
  }
  el('navCommands').onclick = () => { search.value = ''; results(); commands.showModal(); search.focus(); };
  search.oninput = results;
  const keys = event => {
    if (event.key === 'F8') { event.preventDefault(); errorStep(event.shiftKey ? -1 : 1); }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'p') {
      event.preventDefault(); el('navCommands').click();
    }
    if (commands.open && event.key === 'Enter' && document.activeElement === search) {
      event.preventDefault(); el('commandList').firstElementChild?.click();
    }
  };
  document.addEventListener('keydown', keys);
  function update(nextIndex, id, owner, current, blockId) {
    const changed = index !== nextIndex;
    index = nextIndex; selected = id; block = blockId;
    if (project !== owner) {
      project = owner; cursor = -1; history.length = 0; views.clear(); reference = null; load();
    }
    if (reference && reference.target !== id && !travelling) reference = null;
    if (dialogue !== current) map.reset();
    dialogue = current;
    if (!travelling) record(id);
    if (changed) {
      diagnostic = -1; refreshPlaces();
      const tabs = index.records.filter(row => row.kind === 'dialogue');
      const signature = JSON.stringify([project, current, tabs.map(row => [row.id, row.label])]);
      if (lastTabs !== signature) {
        lastTabs = signature;
        el('dialogueTabs').replaceChildren(...tabs.map(row => {
          const tab = action(row.label, () => {
            views.set(dialogue, position());
            const view = views.get(row.id);
            return go(view && index.lookup(view.id)?.dialogueId === row.id ? view.id : row.id, view);
          });
          tab.setAttribute('aria-pressed', String(row.id === current)); return tab;
        }));
      }
    }
    const trail = el('authoringBreadcrumb');
    if (changed || lastTrail !== id) {
      lastTrail = id;
      const row = index.lookup(id), parent = index.links(current).outgoing.find(edge => edge.property === 'npcRef');
      const ownerNode = index.links(id).outgoing.find(edge => edge.property === 'ownerNodeRef');
      const path = [parent?.targetId, current, ownerNode?.targetId, row?.id];
      const records = [...new Set(path)].map(key => index.lookup(key)).filter(Boolean);
      if (records.length) {
        trail.replaceChildren();
        for (const entry of records) trail.append(action(entry.label ?? entry.id, () => go(entry.id)));
      }
    }
    buttons(); map.refresh();
  }
  return { update, event: map.refresh, dispose() {
    document.removeEventListener('keydown', keys);
    map.dispose();
  } };
}
