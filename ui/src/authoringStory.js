import { authoringMessage as message } from './authoringMessages.js';
import { projectCreationIdFactory } from '../../src/project/ProjectCreation.ts';
import { updateProjectText } from '../../src/project/ProjectTexts.ts';
import { compileProjectDialogue } from '../../src/project/NpcProject.ts';
import { eligibleCreationOwner } from './authoringOptions.js';

function reach(root, adjacency) {
  const found = new Set([root]);
  for (const id of found) for (const other of adjacency.get(id) ?? []) found.add(other);
  return found;
}

/** Breadth layers followed by a parent barycenter sweep. Iterative DFS classifies back edges. */
export function storyLayout(graph, selection, mode) {
  const nodes = new Map(graph.nodes.map(row => [row.id, row])), forward = new Map(), reverse = new Map();
  for (const id of nodes.keys()) { forward.set(id, []); reverse.set(id, []); }
  const edges = graph.edges.filter(edge => edge.resolved && edge.enabled);
  for (const edge of edges) {
    forward.get(edge.from).push(edge.to); reverse.get(edge.to).push(edge.from);
  }
  const reachable = reach(graph.root, forward);
  const routes = reach(selection, reverse), branch = reach(selection, forward);
  const cycles = new Map(), seen = new Set(), active = new Map();
  const outgoing = new Map([...nodes.keys()].map(id => [id, []]));
  for (const edge of edges) outgoing.get(edge.from).push(edge);
  for (const start of [graph.root, ...nodes.keys()]) {
    if (!nodes.has(start) || seen.has(start)) continue;
    const stack = [{ id: start, offset: 0, choices: 0 }];
    while (stack.length) {
      const current = stack.at(-1), id = current.id;
      seen.add(id); active.set(id, current.choices);
      const edge = outgoing.get(id)[current.offset++];
      if (!edge) { active.delete(id); stack.pop(); continue; }
      const choices = current.choices + Number(edge.kind === 'choice');
      if (active.has(edge.to)) cycles.set(edge, choices > active.get(edge.to) ? 'storyReturn' : 'storyLoop');
      else if (!seen.has(edge.to)) stack.push({ id: edge.to, offset: 0, choices });
    }
  }
  const visible = new Set([...nodes.keys()].filter(id => mode !== 'storyBranch' || branch.has(id)));
  const layers = [], positions = new Map(), queued = new Set();
  for (const start of [mode === 'storyBranch' ? selection : graph.root, ...visible]) {
    if (!visible.has(start) || queued.has(start)) continue;
    let layer = [start]; queued.add(start);
    while (layer.length) {
      const rank = new Map();
      for (const id of layer) {
        const parents = reverse.get(id).filter(other => positions.has(other));
        rank.set(id, parents.reduce((sum, other) => sum + positions.get(other).row, 0) / Math.max(1, parents.length));
      }
      layer.sort((a, b) => rank.get(a) - rank.get(b));
      const next = [];
      layer.forEach((id, row) => {
        positions.set(id, { row, column: layers.length, route: mode === 'storyRoutes' && reachable.has(id) && routes.has(id) });
        for (const child of forward.get(id)) if (visible.has(child) && !queued.has(child)) { queued.add(child); next.push(child); }
      });
      layers.push(layer); layer = next;
    }
  }
  return { positions, cycles, edges: edges.filter(edge => visible.has(edge.from) && visible.has(edge.to)), nodes };
}

export function editStory(source, ownerId, edit, allocate) {
  const project = structuredClone(source), s = project.semantics;
  const owner = s.nodes.find(node => node.id === ownerId);
  if (!owner || owner.kind !== 'text') throw new Error('AUTHORING_ENTITY_UNAVAILABLE');
  const locale = s.dialogueLocale;
  if (edit.kind === 'text') {
    const row = s.texts.find(text => text.id === owner.textRef);
    return updateProjectText(project, row.id, { key: row.key, values: { ...row.values, [locale]: edit.text }, placeholders: row.placeholders });
  }
  if (!eligibleCreationOwner(owner) || !edit.reply.trim()) throw new Error('AUTHORING_PORT_UNAVAILABLE');
  const dialogue = s.dialogues.find(row => row.id === owner.dialogueRef);
  const id = projectCreationIdFactory(project, allocate);
  function addText(text) {
    const key = id();
    s.texts.push({ id: key, key, values: { [locale]: text }, placeholders: [] }); return key;
  }
  let target = edit.target;
  if (!target) {
    if (!edit.text.trim()) throw new Error('PROJECT_TEXT_UPDATE');
    target = id();
    s.nodes.push({ id: target, dialogueRef: dialogue.id, enabled: true, kind: 'text', textRef: addText(edit.text), duration: 0,
      entry: {}, choiceRefs: [], reactions: [], opaqueRef: null });
  } else if (!s.nodes.some(node => node.id === target && node.dialogueRef === dialogue.id && node.enabled))
    throw new Error('AUTHORING_ENTITY_UNAVAILABLE');
  const choice = id();
  s.choices.push({ id: choice, ownerNodeRef: owner.id, nodeRef: target, textRef: addText(edit.reply), enabled: true });
  owner.choiceRefs.push(choice);
  if (owner.id !== dialogue.rootNodeRef) owner.entry = { menuKind: 'npc_say_menu' };
  delete project.presentation.workspaces[dialogue.id];
  const compiled = compileProjectDialogue(project, dialogue.id);
  if (compiled.lua === null) throw new Error(compiled.diagnostics[0].code);
  return project;
}

export function installStory(browser, projectUI, select) {
  const { document } = browser, el = id => document.getElementById(id);
  const panel = el('storyPanel'), board = el('storyBoard'), status = el('storyStatus'), editor = el('storyEdit');
  const create = (tag, text) => { const node = document.createElement(tag); node.textContent = text; return node; };
  let index, selected, project, mode = 'storyAll', busy = false;
  function editCard() {
    editor.replaceChildren();
    const row = index.lookup(selected);
    if (!row || row.contentKind !== 'text') return;
    const draft = projectUI.businessDraft();
    if (draft.project.project.id !== project) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
    const noteKey = 'npc.note.' + JSON.stringify([project, selected]);
    const field = (tag, key) => {
      const node = create(tag, ''), label = create('label', message(key));
      node.id = key; label.append(node); editor.append(label); return node;
    };
    const text = field('textarea', 'storyPreview'), bubble = create('blockquote', row.label);
    text.value = row.label; text.oninput = () => { bubble.textContent = text.value; }; editor.append(bubble);
    const note = field('textarea', 'storyNote');
    try { note.value = browser.localStorage.getItem(noteKey) ?? ''; }
    catch { status.textContent = message('layoutStorage'); }
    note.oninput = () => {
      try { browser.localStorage.setItem(noteKey, note.value); }
      catch { status.textContent = message('layoutStorage'); }
    };
    const node = draft.project.semantics.nodes.find(node => node.id === row.id);
    if (index.links(node.textRef).incoming.length > 1) editor.append(create('p', message('storyShared')));
    const save = (key, read) => {
      const button = create('button', message(key)); button.type = 'button'; button.id = key;
      button.onclick = async () => {
        if (busy) return;
        busy = true;
        try {
          const candidate = editStory(draft.project, row.id, read(), () => 'story-' + browser.crypto.randomUUID());
          const staged = projectUI.stageBusinessEdit(candidate, draft.stamp);
          const applied = await projectUI.applyBusinessDraft(staged.stamp);
          status.textContent = applied ? '' : message('storyStaged');
        } catch (error) { status.textContent = String(error.message); }
        finally { busy = false; }
      };
      editor.append(button);
    };
    save('storyApply', () => ({ kind: 'text', text: text.value }));
    if (!eligibleCreationOwner(node)) return;
    const reply = field('input', 'storyReply'), target = field('select', 'storyTarget'), next = field('textarea', 'storyNew');
    target.add(new browser.Option(message('storyNew'), ''));
    for (const item of index.graph.nodes) target.add(new browser.Option(item.label + ' · ' + item.id, item.id));
    target.onchange = () => { next.disabled = !!target.value; };
    save('storyAdd', () => ({ kind: 'reply', reply: reply.value, target: target.value, text: next.value }));
  }
  function draw(refreshEditor = true) {
    if (panel.hidden) return;
    board.replaceChildren(); status.textContent = '';
    try { if (refreshEditor) editCard(); } catch (error) { status.textContent = String(error.message); }
    const { nodes, positions, edges, cycles } = storyLayout(index.graph, selected, mode);
    const cards = new Map(), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    board.append(svg);
    for (const [id, point] of positions) {
      const row = nodes.get(id), card = create('article', ''), title = create('button', row.label ?? message('opaque'));
      card.style.gridArea = (point.row + 1) + ' / ' + (point.column + 1);
      card.classList.toggle('route', point.route); title.setAttribute('aria-pressed', String(selected === id));
      title.onclick = () => select(id);
      const length = title.textContent.length, seconds = Math.ceil(length / 15);
      card.append(title, create('small', seconds + ' s' + (length > 180 ? ' · ' + message('storyLong') : '')));
      if (!row.enabled) card.append(create('small', message('disabled')));
      cards.set(id, card); board.append(card);
    }
    for (const edge of edges) {
      const button = create('button', '→ ' + edge.label);
      button.onclick = () => select(edge.to); cards.get(edge.from).append(button);
      if (cycles.has(edge)) cards.get(edge.from).append(create('strong', message(cycles.get(edge))));
    }
    // Read geometry once after building the whole board.
    const boxes = new Map([...cards].map(([id, card]) => [id, { x: card.offsetLeft, y: card.offsetTop, width: card.offsetWidth }]));
    for (const edge of edges) {
      const from = boxes.get(edge.from), to = boxes.get(edge.to), path = document.createElementNS(svg.namespaceURI, 'path');
      const x = from.x + from.width, y = from.y + 25;
      path.setAttribute('d', 'M' + x + ' ' + y + ' C' + (x + 38) + ' ' + y + ' ' + (to.x - 38) + ' ' + (to.y + 25) + ' ' + to.x + ' ' + (to.y + 25));
      path.setAttribute('stroke', cycles.has(edge) ? '#ef9d4c' : '#55addd'); svg.append(path);
    }
  }
  el('storyGraph').onclick = () => {
    panel.hidden = !panel.hidden; el('dialogueOverview').hidden = !panel.hidden;
    el('storyGraph').setAttribute('aria-pressed', String(!panel.hidden)); draw();
  };
  for (const key of ['storyRoutes', 'storyBranch', 'storyAll']) el(key).onclick = () => { mode = key; draw(false); };
  return { update(next, id, owner) {
    if (index === next && selected === id) return;
    index = next; project = owner;
    selected = index.lookup(id)?.kind === 'node' ? id : index.graph.root;
    draw();
  } };
}
