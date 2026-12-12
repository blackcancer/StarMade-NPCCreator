/** Browser-local layout preferences. Never serialized into project data. */
import { authoringMessage as message } from './authoringMessages.js';

const storageKey = 'npcc.layout.v1';
const defaults = { theme: 'dark', accent: '#60b8ff', density: 'normalMode', uiFont: 16, blockFont: 11,
  luaFont: 12, left: 220, right: 340, swap: false, order: ['authoringInspector', 'codeTools', 'projectControls'],
  visible: [true, true, false, true], heights: [0, 0, 0, 0] };
const panels = ['projectExplorer', 'authoringInspector', 'codeTools', 'authoringDiagnosticPanel'];
const titles = ['explorer', 'inspector', 'codeHelp', 'diagnostics'];
const ranges = { uiFont: [12, 21], blockFont: [9, 18], luaFont: [10, 24], left: [180, 500], right: [240, 600] };
const themes = ['dark', 'light', 'star', 'contrast', 'custom'], densities = ['compactMode', 'normalMode', 'comfortMode'];
function valid(value) {
  return value && themes.includes(value.theme) && densities.includes(value.density) && /^#[a-f0-9]{6}$/i.test(value.accent)
    && typeof value.swap === 'boolean' && Object.entries(ranges).every(([key, [min, max]]) =>
      Number.isInteger(value[key]) && value[key] >= min && value[key] <= max)
    && Array.isArray(value.order) && value.order.length === 3 && defaults.order.every(id => value.order.includes(id))
    && Array.isArray(value.visible) && value.visible.length === 4 && value.visible.every(flag => typeof flag === 'boolean')
    && Array.isArray(value.heights) && value.heights.length === 4 && value.heights.every(n => Number.isInteger(n) && n >= 0 && n <= 2000);
}

export function installLayout(browser, workspace, controller) {
  const { document } = browser, root = document.documentElement, el = id => document.getElementById(id);
  const dialog = el('layoutDialog'), controls = el('layoutControls'), error = el('layoutError');
  const current = structuredClone(defaults), inputs = {}, layouts = new Map(), cleanups = [];
  let detached, drag, moved, lastFont = defaults.blockFont;
  const listen = (target, name, callback) => {
    target.addEventListener(name, callback);
    cleanups.push(() => target.removeEventListener(name, callback));
  };
  const make = (tag, id, label = '') => {
    const node = document.createElement(tag); node.id = id; node.textContent = label;
    return node;
  };
  const button = (key, action) => {
    const node = make('button', key, message(key)); node.type = 'button'; node.className = 'btn btn-secondary';
    node.onclick = action; controls.append(node); return node;
  };
  const add = (key, input, title) => {
    const label = make('label', 'label-' + key, message(title)); label.htmlFor = input.id;
    label.append(input); controls.append(label); inputs[key] = input;
  };
  const warn = () => { error.textContent = message('layoutStorage'); };
  try {
    const stored = JSON.parse(browser.localStorage.getItem(storageKey));
    if (stored) {
      if (valid(stored.current)) Object.assign(current, stored.current);
      for (const [name, data] of stored.layouts) if (typeof name === 'string' && valid(data)) layouts.set(name, data);
    }
  } catch { warn(); }
  function persist() {
    try { browser.localStorage.setItem(storageKey, JSON.stringify({ current, layouts: [...layouts] })); }
    catch { warn(); }
  }
  function resize() { browser.dispatchEvent(new browser.Event('resize')); }
  function render() {
    root.dataset.theme = current.theme; root.dataset.density = current.density;
    root.classList.toggle('layoutSwap', current.swap);
    root.style.fontSize = current.uiFont + 'px';
    root.style.setProperty('--layout-accent', current.accent);
    root.style.setProperty('--layout-lua', current.luaFont + 'px');
    root.style.setProperty('--explorer-width', current.left + 'px');
    root.style.setProperty('--inspector-width', current.right + 'px');
    el('inspectorWidth').value = current.right;
    for (const [key, input] of Object.entries(inputs)) input.value = current[key];
    for (const [index, id] of panels.entries()) {
      const panel = el(id);
      panel.open = current.visible[index];
      el('layout-' + id).checked = panel.open;
      panel.style.height = current.heights[index] ? current.heights[index] + 'px' : '';
    }
    current.order.forEach((id, i) => { el(id).style.order = String(i); });
    if (lastFont !== current.blockFont) {
      lastFont = current.blockFont;
      const theme = workspace.getTheme();
      theme.setFontStyle({ ...theme.fontStyle, size: lastFont });
      workspace.refreshTheme(); workspace.render();
    }
    resize();
  }
  function change() { render(); persist(); }
  function focus(toggle) {
    root.classList.toggle('layoutFocus', toggle);
    el('layoutFocus').setAttribute('aria-pressed', String(toggle)); resize();
  }
  // Native radio navigation also handles arrow keys and accessible selection.
  const fold = el('ribFold');
  listen(fold, 'change', resize);
  listen(el('toggleBlocks'), 'change', () => workspace.resize());
  for (const tab of document.querySelectorAll('.ribTabs input[type=radio]')) {
    listen(tab, 'click', () => { fold.checked = false; resize(); });
  }
  for (const command of document.querySelectorAll('#ribbon [data-panel]')) {
    listen(command, 'click', () => {
      focus(false);
      el('authoringInspector').open = true;
      const panel = el(command.dataset.panel);
      panel.open = true;
      panel.querySelector('summary').focus();
      panel.scrollIntoView({ block: 'start' });
    });
  }
  el('layoutFocus').onclick = () => focus(!root.classList.contains('layoutFocus'));
  el('layoutOpen').onclick = () => dialog.showModal();
  listen(document, 'keydown', event => {
    if (event.key === 'Escape' && !dialog.open) focus(false);
    if (event.ctrlKey && event.key.toLowerCase() === 'k') focus(false);
  });
  const choices = { theme: ['layoutDark', 'layoutLight', 'StarMade', 'layoutContrast', 'layoutCustom'], density: densities };
  for (const [key, title] of Object.entries({ theme: 'layoutTheme', accent: 'layoutCustom', density: 'density',
    uiFont: 'uiFont', blockFont: 'blockFont', luaFont: 'luaFont', left: 'layoutWidth', right: 'inspectorWidth' })) {
    const input = make(choices[key] ? 'select' : 'input', 'layout-' + key);
    if (choices[key]) choices[key].forEach((label, index) => input.add(new browser.Option(
      label === 'StarMade' ? label : message(label), key === 'theme' ? themes[index] : label)));
    else if (ranges[key]) {
      input.type = 'range'; [input.min, input.max] = ranges[key]; input.step = key === 'right' ? '10' : '1';
    } else input.type = 'color';
    add(key, input, title);
    input.oninput = () => {
      current[key] = ranges[key] ? Number(input.value) : input.value;
      if (key === 'accent') current.theme = 'custom';
      change();
    };
  }
  const boundary = (key, target, header, horizontal) => {
    const grip = make('div', 'split-' + key);
    grip.className = 'layoutGrip ' + (horizontal ? 'rows' : 'columns');
    grip.title = header;
    target.append(grip);
    listen(grip, 'pointerdown', event => {
      event.preventDefault();
      drag = { key, horizontal, x: event.clientX, y: event.clientY, size: horizontal ? target.offsetHeight : current[key] };
    });
  };
  boundary('left', document.querySelector('.explorer-panel'), message('layoutWidth'), false);
  boundary('right', document.querySelector('.output-panel'), message('inspectorWidth'), false);
  listen(document, 'pointermove', event => {
    if (!drag) return;
    const { horizontal, key, x, y, size } = drag;
    if (horizontal) current.heights[key] = Math.min(2000, Math.max(80, Math.round(size + event.clientY - y)));
    else {
      const [min, max] = ranges[key], sign = (key === 'left') !== current.swap ? 1 : -1;
      current[key] = Math.max(min, Math.min(max, Math.round((size + sign * (event.clientX - x)) / 10) * 10));
    }
    render();
  });
  const stop = () => { if (drag) { drag = null; persist(); } };
  listen(document, 'pointerup', stop); listen(document, 'pointercancel', stop);
  listen(el('inspectorWidth'), 'input', event => { current.right = +event.target.value; inputs.right.value = current.right; persist(); });
  for (const [index, id] of panels.entries()) {
    const panel = el(id), input = make('input', 'layout-' + id), label = make('label', 'toggle-' + id, message(titles[index]));
    input.type = 'checkbox'; label.append(input); controls.append(label);
    input.onchange = () => { current.visible[index] = input.checked; change(); };
    listen(panel, 'toggle', () => {
      current.visible[index] = panel.open; input.checked = panel.open; resize(); persist();
    });
    boundary(index, panel, message(titles[index]), true);
  }
  const reorder = (from, to) => {
    const order = current.order;
    if (!order.includes(from) || !order.includes(to)) return;
    const index = order.indexOf(to);
    order.splice(order.indexOf(from), 1); order.splice(index, 0, from); change();
  };
  for (const id of defaults.order) {
    const summary = el(id).querySelector('summary');
    summary.draggable = true; summary.title = message('layoutOrder');
    listen(summary, 'dragstart', () => { moved = id; });
    listen(summary, 'dragend', () => { moved = null; });
    listen(summary, 'dragover', event => event.preventDefault());
    listen(summary, 'drop', event => { event.preventDefault(); reorder(moved, id); });
    listen(summary, 'keydown', event => {
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault(); reorder(id, current.order[current.order.indexOf(id) + (event.key === 'ArrowUp' ? -1 : 1)]);
      }
    });
  }
  button('layoutSide', () => { current.swap = !current.swap; change(); });
  button('layoutReset', () => { Object.assign(current, structuredClone(defaults)); change(); });
  const name = make('input', 'layoutName'), saved = make('select', 'layoutSaved');
  name.placeholder = message('layoutName'); name.maxLength = 64; name.setAttribute('aria-label', name.placeholder);
  saved.setAttribute('aria-label', message('layoutLoad')); controls.append(name, saved);
  function refresh() {
    saved.replaceChildren();
    for (const key of layouts.keys()) saved.add(new browser.Option(key, key));
    el('layoutLoad').disabled = el('layoutRemove').disabled = !layouts.size;
  }
  button('layoutSave', () => {
    const key = name.value.trim();
    if (!key) return;
    layouts.set(key, structuredClone(current)); refresh(); saved.value = key; persist();
  });
  button('layoutLoad', () => { Object.assign(current, structuredClone(layouts.get(saved.value))); change(); });
  button('layoutRemove', () => { layouts.delete(saved.value); refresh(); persist(); });
  const lua = el('luaOutput'), status = el('layoutStatus');
  status.setAttribute('aria-label', message('layoutStatus'));
  function update() {
    const memory = browser.performance.memory;
    status.textContent = [controller.projectView()?.project.name, el('projectStatus').textContent, el('statusBar').textContent,
      el('authoringDiagnosticCount').textContent, message('layoutBlocks') + ' ' + workspace.getAllBlocks(false).length,
      memory && message('layoutHeap') + ' ' + Math.round(memory.usedJSHeapSize / 1048576) + ' MiB'].filter(Boolean).join(' · ');
    if (detached && !detached.closed) {
      const pre = detached.document.querySelector('pre');
      pre.textContent = lua.dataset.previewState === 'pending' ? el('statusBar').textContent : lua.textContent;
      pre.style.fontSize = current.luaFont + 'px';
    }
  }
  button('detachLua', () => {
    if (!detached || detached.closed) detached = browser.open('', '_blank', 'popup,width=800,height=700');
    if (!detached) { error.textContent = message('popupBlocked'); return; }
    detached.opener = null;
    detached.document.title = 'NPC Creator · Lua';
    detached.document.body.replaceChildren(detached.document.createElement('pre')); update(); dialog.close();
  });
  const observer = new browser.MutationObserver(update);
  for (const source of [lua, el('projectStatus'), el('statusBar'), el('authoringDiagnosticCount')])
    observer.observe(source, { childList: true, attributeFilter: ['data-preview-state'] });
  render(); refresh(); update();
  return { dispose() {
    observer.disconnect(); cleanups.forEach(remove => remove()); detached?.close();
  } };
}
