import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { installLayout } from '../ui/src/authoringLayout.js';

const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
describe('Local editor layouts', () => {
  const windows = [];
  afterEach(() => { for (const window of windows.splice(0)) window.close(); });
  function setup() {
    const { window } = new JSDOM(shell, { url: 'https://layout.test/' });
    windows.push(window);
    const el = id => window.document.getElementById(id);
    const dialog = el('layoutDialog');
    dialog.showModal = () => { dialog.open = true; }; dialog.close = () => { dialog.open = false; };
    const theme = { fontStyle: {}, setFontStyle(value) { this.fontStyle = value; } };
    const workspace = { getTheme: () => theme, render() {}, refreshTheme() {}, getAllBlocks: () => [1, 2] };
    const install = () => installLayout(window, workspace, { projectView: () => ({ project: { name: 'Local' } }) });
    const input = (id, value) => { el(id).value = value; el(id).dispatchEvent(new window.Event('input')); };
    return { window, el, dialog, theme, install, input, root: window.document.documentElement };
  }

  it('restores named layouts, validates saved values and resizes, reorders and collapses panels', async () => {
    const { window, el, dialog, theme, install, input, root } = setup(), layout = install();
    const key = 'npcc.layout.v1', event = (name, x, y) => new window.MouseEvent(name, { clientX: x, clientY: y, bubbles: true });
    const press = (node, key, ctrlKey = false) => node.dispatchEvent(new window.KeyboardEvent('keydown', { key, ctrlKey, bubbles: true }));
    el('layoutFocus').click(); assert.equal(root.classList.contains('layoutFocus'), true);
    el('layoutOpen').click(); assert.equal(dialog.open, true); press(dialog, 'Escape'); dialog.close();
    press(root, 'Escape'); assert.equal(root.classList.contains('layoutFocus'), false);
    el('layoutFocus').click(); press(root, 'k', true); assert.equal(root.classList.contains('layoutFocus'), false);
    input('layout-theme', 'light'); input('layout-density', 'compactMode'); input('layout-blockFont', '15');
    assert.equal(theme.fontStyle.size, 15); assert.equal(root.dataset.theme, 'light');
    input('layout-accent', '#aa5511'); assert.equal(root.dataset.theme, 'custom');
    input('inspectorWidth', '380'); assert.equal(el('layout-right').value, '380');
    el('layout-projectExplorer').click(); assert.equal(el('projectExplorer').open, false);
    el('projectExplorer').open = true; el('projectExplorer').dispatchEvent(new window.Event('toggle'));
    assert.equal(el('layout-projectExplorer').checked, true);
    const doc = window.document;
    doc.dispatchEvent(event('pointermove', 12, 0)); doc.dispatchEvent(event('pointerup', 0, 0));
    el('split-left').dispatchEvent(event('pointerdown', 5, 5)); doc.dispatchEvent(event('pointermove', 35, 5));
    doc.dispatchEvent(event('pointerup', 35, 5)); assert.equal(el('layout-left').value, '250');
    el('split-right').dispatchEvent(event('pointerdown', 5, 5)); doc.dispatchEvent(event('pointermove', 35, 5));
    assert.equal(el('layout-right').value, '350'); doc.dispatchEvent(event('pointercancel', 35, 5));
    el('split-1').dispatchEvent(event('pointerdown', 10, 10)); doc.dispatchEvent(event('pointermove', 10, 250));
    assert.equal(el('authoringInspector').style.height, '240px'); doc.dispatchEvent(event('pointerup', 10, 250));
    const a = el('authoringInspector').querySelector('summary'), b = el('codeTools').querySelector('summary');
    a.dispatchEvent(event('dragstart', 1, 1)); b.dispatchEvent(event('dragover', 1, 2)); b.dispatchEvent(event('drop', 1, 3));
    a.dispatchEvent(event('dragend', 1, 3)); assert.equal(el('authoringInspector').style.order, '1');
    press(a, 'ArrowUp'); press(a, 'ArrowUp'); press(a, 'Enter'); press(a, 'ArrowDown');
    assert.equal(el('codeTools').style.order, '0');
    el('layoutSide').click(); assert.equal(root.classList.contains('layoutSwap'), true);
    el('layoutSave').click(); assert.equal(el('layoutLoad').disabled, true);
    el('layoutName').value = 'Writing'; el('layoutSave').click(); el('layoutReset').click();
    assert.equal(root.dataset.theme, 'dark');
    el('layoutLoad').click(); assert.equal(root.dataset.density, 'compactMode');
    assert.equal(el('layout-left').value, '250'); assert.equal(el('layout-right').value, '350');
    const stored = JSON.parse(window.localStorage.getItem(key));
    stored.layouts.push(['invalid', { ...stored.current, order: ['projectControls'] }]);
    window.localStorage.setItem(key, JSON.stringify(stored)); layout.dispose();
    el('layoutControls').replaceChildren(); const next = install();
    assert.equal(el('layoutSaved').options.length, 1); el('layoutRemove').click(); assert.equal(el('layoutRemove').disabled, true);
    next.dispose();
  });

  it('keeps preferences usable without storage, reports popup refusal and synchronizes only literal text', async () => {
    const { window, el, install } = setup();
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } });
    Object.defineProperty(window.performance, 'memory', { value: { usedJSHeapSize: 1048576 } });
    const layout = install();
    assert.match(el('layoutStatus').textContent, /Local.*2.*1 MiB/);
    el('layoutSide').click(); assert.match(el('layoutError').textContent, /unavailable/);
    window.open = () => null;
    el('detachLua').click(); assert.match(el('layoutError').textContent, /popup/);
    const popup = setup().window;
    window.open = () => popup;
    el('detachLua').click(); el('detachLua').click();
    const pre = popup.document.querySelector('pre');
    el('luaOutput').textContent = '<b>literal</b>'; await Promise.resolve();
    assert.equal(pre.textContent, '<b>literal</b>'); assert.equal(pre.childElementCount, 0);
    el('luaOutput').dataset.previewState = 'pending'; el('statusBar').textContent = 'Compiling'; await Promise.resolve();
    assert.equal(pre.textContent, 'Compiling');
    popup.closed = true; el('statusBar').textContent = 'closed'; await Promise.resolve();
    assert.equal(pre.textContent, 'Compiling'); layout.dispose();
  });
});
