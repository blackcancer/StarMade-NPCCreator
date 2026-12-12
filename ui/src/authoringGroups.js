/** Groups keep live Blockly object identities. Reopening another dialogue cannot reuse stale IDs. */
import { authoringMessage as message } from './authoringMessages.js';

export function installGroups(browser, Blockly, workspace, controller, authoring) {
  const { document } = browser, el = id => document.getElementById(id);
  const selected = new Set(), zones = new Map(), fragments = new Map();
  const live = block => workspace.getBlockById(block.id) === block;
  const name = () => el('groupName').value.trim();
  const guard = blocks => {
    if (!controller.editable() || !blocks.length || !blocks.every(block => live(block) && block.isEditable()))
      throw new Error('AUTHORING_READ_ONLY');
  };
  function wrap(fn) {
    return () => {
      const group = Blockly.Events.getGroup();
      Blockly.Events.setGroup(group || true);
      try { fn(); }
      catch (error) { el('authoringStatus').textContent = String(error.message); }
      finally { Blockly.Events.setGroup(group); render(); }
    };
  }
  function button(target, key, fn, label = message(key)) {
    const node = document.createElement('button');
    node.type = 'button'; node.className = 'btn btn-secondary'; node.dataset.group = key;
    node.textContent = label; node.title = message(key); node.onclick = wrap(fn); target.append(node);
    return node;
  }
  function roots() {
    const blocks = [...selected];
    guard(blocks);
    return blocks.filter(block => {
      for (let parent = block.getParent(); parent; parent = parent.getParent()) if (selected.has(parent)) return false;
      return true;
    });
  }
  function snapshot() {
    return roots().map(block => {
      if (block.getDescendants(false).some(item => item.getField('PROJECT_ID') || item.type.startsWith('npc_graph_')))
        throw new Error('AUTHORING_FIELD_UNAVAILABLE');
      return Blockly.serialization.blocks.save(block, { addCoordinates: true, doFullSerialization: true, saveIds: false });
    });
  }
  function paste(states) {
    if (!controller.editable()) throw new Error('AUTHORING_READ_ONLY');
    const added = [];
    try {
      for (const state of states) {
        const block = Blockly.serialization.blocks.append(structuredClone(state), workspace, { recordUndo: true });
        added.push(block); block.setEnabled(false); block.moveBy(36, 36);
      }
    } catch (error) { for (const block of added) block.dispose(false); throw error; }
    clear(); added.forEach(block => selected.add(block));
  }
  function arrange(mode, dx, dy) {
    const items = roots().map(block => {
      if (block.getParent() || !block.isMovable()) throw new Error('AUTHORING_PORT_OCCUPIED');
      return { block, ...block.getRelativeToSurfaceXY(), height: block.getHeightWidth().height };
    }).sort((a, b) => a.y - b.y);
    const left = Math.min(...items.map(item => item.x));
    let top = items[0].y;
    const sum = items.reduce((total, item) => total + item.height, 0), last = items.at(-1);
    const gap = Math.max(16, (last.y + last.height - top - sum) / Math.max(1, items.length - 1));
    for (const item of items) {
      if (mode === 'groupAlign') item.block.moveBy(left - item.x, 0);
      else if (mode === 'groupDistribute') { item.block.moveBy(0, top - item.y); top += item.height + gap; }
      else item.block.moveBy(dx, dy);
    }
  }
  const decorate = (block, color) => {
    const svg = block.getSvgRoot();
    svg.style.setProperty('--npc-group', color);
    svg.classList.toggle('npcGroup', !!color);
  };
  function clear() {
    for (const block of selected) if (live(block)) decorate(block, '');
    selected.clear();
  }
  function render() {
    const container = el('groupZones'); container.replaceChildren();
    for (const [label, zone] of zones) {
      zone.blocks = zone.blocks.filter(live);
      if (!zone.blocks.length) { zones.delete(label); continue; }
      for (const block of zone.blocks) decorate(block, zone.color);
      const pick = button(container, 'groupToggle', () => { clear(); zone.blocks.forEach(block => selected.add(block)); }, label);
      pick.style.borderColor = zone.color;
      button(container, 'groupFold', () => {
        guard(zone.blocks);
        const fold = !zone.blocks.every(block => block.isCollapsed());
        for (const block of zone.blocks) block.setCollapsed(fold);
      });
      button(container, 'groupRemove', () => {
        zones.delete(label);
        for (const block of zone.blocks) decorate(block, '');
      });
    }
    for (const block of selected) {
      if (live(block)) decorate(block, '#ffd466'); else selected.delete(block);
    }
    el('groupCount').textContent = String(selected.size);
    const library = el('groupFragments'); library.replaceChildren();
    for (const [label, states] of fragments) button(library, 'groupPaste', () => paste(states), message('groupPaste') + ' · ' + label);
  }
  const add = (key, fn) => button(el('groupOperations'), key, fn);
  add('groupToggle', () => {
    const block = workspace.getBlockById(authoring.selection().blockId);
    if (!block) throw new Error('AUTHORING_ENTITY_UNAVAILABLE');
    if (selected.delete(block)) decorate(block, ''); else selected.add(block);
  });
  add('groupClear', clear);
  for (const [label, dx, dy] of [['←', -20, 0], ['→', 20, 0], ['↑', 0, -20], ['↓', 0, 20]])
    button(el('groupOperations'), 'groupTitle', () => arrange('move', dx, dy), label);
  for (const mode of ['groupAlign', 'groupDistribute']) add(mode, () => arrange(mode));
  add('groupDisable', () => { guard([...selected]); selected.forEach(block => block.setEnabled(false)); });
  add('groupCopy', () => paste(snapshot()));
  add('groupDelete', () => {
    const blocks = roots();
    if (!blocks.every(block => block.isDeletable())) throw new Error('AUTHORING_READ_ONLY');
    if (browser.confirm(message('groupDelete') + ' · ' + blocks.length + ' ?')) {
      clear(); blocks.forEach(block => block.dispose(false));
    }
  });
  add('groupZone', () => {
    if (!name() || zones.has(name())) return;
    zones.set(name(), { blocks: roots(), color: el('groupColor').value });
  });
  add('groupSave', () => { if (name()) fragments.set(name(), snapshot()); });
  el('groupColor').setAttribute('aria-label', message('groupZone'));
  el('groupPanel').ontoggle = render;
  return { render };
}
