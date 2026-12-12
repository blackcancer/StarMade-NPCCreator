/** Only ownership edges form the tree. Jump targets and quest prerequisites
 * can cycle and remain available through the reference inspector. */
const owners = new Map([
  ['dialogue', 'npcRef'], ['choice', 'ownerNodeRef'], ['moduleInstance', 'moduleRef'],
  ['opaque', 'originalRef'], ['catalog', 'resourceRef']
]);
const icons = [
  [/greeting/, 'greeting'], [/goback/, 'back'], [/choice/, 'choice'],
  [/quest|campaign/, 'quest'], [/stock|sell|credits/, 'market'],
  [/wait|cooldown|delayed/, 'wait'], [/check|cond|confirm/, 'condition'],
  [/^npc_(say|graph|send_message)/, 'node'], [/hire|crew/, 'npc'],
  [/rep_|_rep|give_type|give_meta/, 'reward'], [/sqlite|memory/, 'namespace'],
  [/var|player_value/, 'variable'], [/flag|world/, 'stage'], [/sequence/, 'transition'],
  [/inventory|take_item/, 'module'], [/custom_hook/, 'draft']
];
export function treeIcon(record, workspace) {
  if (record.kind !== 'node' && record.kind !== 'choice') return record.kind;
  const type = workspace.getBlockById(record.blockId)?.type;
  if (!type) return record.kind;
  return blockIcon(type);
}
export function blockIcon(type) {
  return icons.find(([pattern]) => pattern.test(type))?.[1] ?? 'action';
}

export function treeOrder(records, index, filtered) {
  const groups = new Map(), roots = [], texts = [];
  for (const record of records) {
    if (filtered) { roots.push(record); continue; }
    if (record.kind === 'text') { texts.push(record); continue; }
    const edge = owners.get(record.kind);
    const parent = edge
      ? index.links(record.id).outgoing.find(link => link.property === edge && link.resolved)?.targetId
      : record.campaignRef ?? record.dialogueId;
    const owner = index.lookup(parent);
    if (!owner || !index.lookup(record.id) || !edge && owner.kind !== (record.campaignRef ? 'quest' : 'dialogue')) roots.push(record);
    else {
      if (!groups.has(parent)) groups.set(parent, []);
      if (record.id === index.graph.root) groups.get(parent).unshift(record);
      else groups.get(parent).push(record);
    }
  }
  const plan = [];
  function append(rows, depth) {
    for (const record of rows) {
      const children = groups.get(record.id);
      plan.push({ record, depth, count: children?.length ?? 0 });
      if (children) append(children, depth + 1);
    }
  }
  append(roots, 1);
  if (texts.length) {
    plan.push({ depth: 1, count: texts.length });
    append(texts, 2);
  }
  return plan;
}

export function installTree(document, list) {
  const folded = new Set(), folder = Symbol('texts');
  let project, lastSelection, nodes = new Map();
  const key = item => item.dataset.entityId ?? folder;
  const level = item => Number(item.getAttribute('aria-level'));
  function visibility() {
    let hiddenBelow = Infinity;
    for (const item of list.querySelectorAll('[role=treeitem]')) {
      const depth = level(item);
      const hidden = depth > hiddenBelow;
      if (item.parentNode.hidden !== hidden) item.parentNode.hidden = hidden;
      if (item.parentNode.hidden) continue;
      hiddenBelow = Infinity;
      if (item.hasAttribute('aria-expanded')) {
        const closed = folded.has(key(item));
        if (item.getAttribute('aria-expanded') !== String(!closed)) item.setAttribute('aria-expanded', String(!closed));
        if (closed) hiddenBelow = depth;
      }
    }
  }
  function toggle(item) {
    const id = key(item);
    if (!folded.delete(id)) folded.add(id);
    visibility(); item.focus();
  }
  list.onkeydown = event => {
    const item = event.target;
    if (item.getAttribute('role') !== 'treeitem') return;
    const visible = [...list.querySelectorAll('li:not([hidden]) > [role=treeitem]:not(:disabled)')];
    const i = visible.indexOf(item), depth = level(item);
    const open = item.getAttribute('aria-expanded');
    let target;
    switch (event.key) {
      case 'Home': target = visible[0]; break;
      case 'End': target = visible.at(-1); break;
      case 'ArrowDown': target = visible[i + 1]; break;
      case 'ArrowUp': target = visible[i - 1]; break;
      case 'ArrowRight':
        if (open === 'false') toggle(item);
        else if (open === 'true') target = visible[i + 1];
        break;
      case 'ArrowLeft':
        if (open === 'true') toggle(item);
        else target = visible.slice(0, i).findLast(node => level(node) < depth);
        break;
      case 'Enter': case ' ':
        if (key(item) !== folder) return;
        toggle(item); break;
      default: return;
    }
    event.preventDefault(); target?.focus();
  };
  list.onclick = event => {
    const branch = event.target.closest?.('[role=treeitem][aria-expanded]');
    if (branch && (event.target.classList.contains('treeArrow') || key(branch) === folder)) {
      event.stopImmediatePropagation(); toggle(branch);
    }
  };
  const expand = document.getElementById('treeExpand'), collapse = document.getElementById('treeCollapse');
  expand.onclick = () => { folded.clear(); visibility(); };
  collapse.onclick = () => {
    for (const item of list.querySelectorAll('[aria-expanded]')) folded.add(key(item));
    visibility();
  };
  function reveal(id) {
    if (lastSelection === id) return;
    nodes.get(lastSelection)?.setAttribute('aria-selected', 'false');
    lastSelection = id;
    const item = nodes.get(id);
    item?.setAttribute('aria-selected', 'true');
    if (!item?.parentNode.hidden) return;
    let depth = level(item);
    for (let row = item.parentNode.previousElementSibling; row && depth > 1; row = row.previousElementSibling) {
      const parent = row.firstElementChild;
      if (level(parent) < depth) { folded.delete(key(parent)); depth--; }
    }
    visibility();
  }
  return {
    publish(owner, selected, targets) {
      if (owner !== project) { project = owner; folded.clear(); folded.add(folder); }
      nodes = targets;
      visibility(); reveal(selected);
    },
    reveal,
    dispose() { list.onclick = list.onkeydown = expand.onclick = collapse.onclick = null; }
  };
}
