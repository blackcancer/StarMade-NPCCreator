import { addComment } from './projectComments.js';
import { authoringMessage as message } from './authoringMessages.js';
import { rewriteBlock } from './authoringConnections.js';

export function extendToolbox(root) {
  for (const key of ['toolStars', 'toolRecent']) {
    const category = root.ownerDocument.createElement('category');
    category.setAttribute('name', message(key)); category.setAttribute('custom', key);
    root.append(category);
  }
  return root;
}

const aliases = { npc_say: 'speak talk dialogue message parler dire', npc_give_type: 'reward give grant block item récompense objet',
  npc_take_item: 'remove withdraw collect livrer retirer', npc_greeting: 'hello start introduction accueil début',
  npc_choice: 'button reply réponse bouton', npc_check_inventory: 'backpack sac inventaire' };
const fold = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('_', ' ');

export function installBlockTools(browser, Blockly, workspace, controller, authoring) {
  const el = id => browser.document.getElementById(id);
  const types = el('authoringBlockType'), port = el('authoringPort'), input = el('toolFind'), star = el('toolStars');
  const storage = 'npc.block-tools.v1', lists = { toolStars: [], toolRecent: [] };
  const names = [...types.options].map(row => row.value), registered = new Set(names);
  const preview = new Map();
  try {
    const stored = JSON.parse(browser.localStorage.getItem(storage));
    if (stored) for (const key of Object.keys(lists)) lists[key] = stored[key].filter(type => registered.has(type));
  } catch { el('authoringStatus').textContent = message('layoutStorage'); }
  for (const key of Object.keys(lists)) workspace.registerToolboxCategoryCallback(key, () =>
    lists[key].map(type => ({ kind: 'block', type })));
  const save = () => {
    try { browser.localStorage.setItem(storage, JSON.stringify(lists)); }
    catch { el('authoringStatus').textContent = message('layoutStorage'); }
  };
  const refresh = () => star.setAttribute('aria-pressed', String(lists.toolStars.includes(types.value)));
  function reference() {
    if (!preview.size) {
      const sample = new Blockly.Workspace();
      Blockly.Events.disable();
      try {
        for (const type of names.filter(type => type.startsWith('npc_'))) {
          const block = sample.newBlock(type);
          const connector = block.outputConnection ?? block.previousConnection;
          const fields = block.inputList.flatMap(row => row.fieldRow);
          preview.set(type, { tooltip: block.tooltip, fields: fields.map(field => field.name).filter(Boolean),
            search: fold([type, aliases[type], block.tooltip, ...fields.map(field => field.getText())].join(' ')),
            kind: connector?.type, checks: connector?.getCheck() });
        }
      } finally { sample.dispose(); Blockly.Events.enable(); }
    }
    return preview;
  }
  function filter() {
    const search = fold(input.value.trim()), compatible = el('toolMatch').checked;
    const owner = workspace.getBlockById(authoring.selection().blockId);
    const socket = port.value === '$next' ? owner?.nextConnection : owner?.getInput(port.value)?.connection;
    const previous = types.value;
    const choices = [];
    if (search || compatible) reference();
    for (const name of names) {
      const data = preview.get(name);
      if (search && !(data?.search ?? fold(name)).includes(search)) continue;
      if (compatible) {
        if (!socket || !data || Blockly.OPPOSITE_TYPE[socket.type] !== data.kind) continue;
        const checks = socket.getCheck();
        if (checks && data.checks && !checks.some(check => data.checks.includes(check))) continue;
      }
      choices.push(new browser.Option(name, name));
    }
    types.replaceChildren(...choices);
    if (choices.some(choice => choice.value === previous)) types.value = previous;
    star.disabled = !types.value; refresh();
  }
  star.onclick = () => {
    const list = lists.toolStars, index = list.indexOf(types.value);
    if (index < 0) list.push(types.value); else list.splice(index, 1);
    save(); refresh(); workspace.getToolbox().refreshSelection();
  };
  input.oninput = filter; el('toolMatch').onchange = filter; port.onchange = filter; types.onchange = refresh;
  function edit(replace) {
    if (replace && !browser.confirm(message('toolConfirm'))) return;
    try {
      const fresh = rewriteBlock(Blockly, workspace, controller.editable(), authoring.selection().blockId, types.value, replace);
      fresh.select(); authoring.showView('logic');
    } catch (error) { el('authoringStatus').textContent = String(error.message); }
  }
  el('toolNote').onclick = () => {
    if (!controller.editable()) return;
    authoring.showView('logic');
    const view = workspace.getMetrics();
    addComment(Blockly, workspace, {text:message('toolNote'), width:270, height:118,
      x:(view.viewLeft + 32) / workspace.scale, y:(view.viewTop + 40) / workspace.scale});
  };
  el('toolInsert').onclick = () => edit(false);
  el('toolReplace').onclick = () => edit(true);
  refresh();
  return { reference, event(event) {
    if (event.type === Blockly.Events.SELECTED && el('toolMatch').checked) filter();
    if (event.type !== Blockly.Events.BLOCK_CREATE || event.ids.length !== 1) return;
    const type = workspace.getBlockById(event.blockId)?.type;
    if (!registered.has(type)) return;
    lists.toolRecent = [type, ...lists.toolRecent.filter(name => name !== type)].slice(0, 15); save();
  }, dispose() {
    for (const key of Object.keys(lists)) workspace.removeToolboxCategoryCallback(key);
  } };
}
