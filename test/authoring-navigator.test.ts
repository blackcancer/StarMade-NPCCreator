import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { installNavigator } from '../ui/src/authoringNavigator.js';

const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
describe('Authoring navigator', () => {
  const cleanups = [];
  afterEach(() => { cleanups.splice(0).forEach(fn => fn()); });
  function setup() {
    const { window } = new JSDOM(shell, { url: 'https://nav.test/' });
    const doc = window.document, el = id => doc.getElementById(id);
    const list = [{ id: 'a', label: 'Alpha', kind: 'dialogue', dialogueId: 'a' }, { id: 'b', label: 'Beta', kind: 'dialogue', dialogueId: 'b' },
      { id: 'one', label: 'First', kind: 'node', dialogueId: 'a' }, { id: 'two', label: null, kind: 'node', dialogueId: 'a' }];
    const records = list.map(item => ({ ...item, search: item.id }));
    const index = { lookupBlock: id => records.find(row => row.id === id), records, lookup: id => records.find(row => row.id === id), diagnostics: [],
      links: id => ({ incoming: id === 'one' ? ['two', 'a'].map(sourceId => ({ sourceId, resolved: true })) : [],
        outgoing: [{ property: 'npcRef', targetId: 'b' }, { property: 'ownerNodeRef', targetId: 'a' }] }) };
    const drawings = [], frames = new Map(), picks = [];
    const canvas = el('navCanvas');
    canvas.setPointerCapture = () => {};
    canvas.getContext = () => ({ scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillText() {}, fillRect: (...args) => drawings.push(args), strokeRect() {} });
    Object.defineProperties(canvas, { clientWidth: { value: 248, configurable: true }, clientHeight: { value: 152, configurable: true } });
    window.requestAnimationFrame = fn => { frames.set(1, fn); return 1; }; window.cancelAnimationFrame = key => frames.delete(key);
    el('layoutFocus').textContent = 'Focus mode';
    const buttons = el('commandDialog');
    buttons.showModal = () => { buttons.open = true; }; buttons.close = () => { buttons.open = false; };
    const workspace = { scale: 1, scrollX: 20, scrollY: 40,
      scroll(x, y) { this.scrollX = x; this.scrollY = y; }, setScale(s) { this.scale = s; },
      getMetrics: () => ({ viewWidth: 140, viewHeight: 140, viewLeft: 0, viewTop: 0, contentWidth: 232, contentHeight: 136, contentLeft: 0, contentTop: 0 }),
      getAllBlocks: () => ['one', 'two', 'hidden', 'outside'].map((id, i) => ({
        id, type: i === 1 ? 'npc_choice' : 'npc_say', getSvgRoot: () => ({ getClientRects: () => id === 'hidden' ? [] : [1] }),
        getFieldValue: key => i === 0 && key === 'TEXT' ? 'First' : i === 1 && key === 'LABEL' ? 'Second choice' : null,
        getColour: () => '#1565c0', getParent: () => i === 1 ? { id: 'one' } : null,
        getRelativeToSurfaceXY: () => ({ x: i === 3 ? 500 : 10, y: 12 + i * 40 }), width: 80, height: 32 })),
      getBlockById: id => id === 'one' ? { getBoundingRectangle: () => ({ left: 0, right: 200, top: 0, bottom: 200 }) } : null,
      centerOnBlock(id) { picks.push(id); } };
    let allowed = true;
    const nav = installNavigator(window, workspace, async id => {
      if (!allowed) return false;
      picks.push(id); update(id); return true;
    });
    function update(id, model = index) { nav.update(model, id, 'p', index.lookup(id)?.dialogueId, id); }
    update('one');
    cleanups.push(() => { nav.dispose(); window.close(); });
    const key = (key, options = {}) => doc.dispatchEvent(new window.KeyboardEvent('keydown', { key, ...options }));
    return { window, el, nav, key, index, picks, workspace, drawings, frames, update, allow(value) { allowed = value; } };
  }
  it('navigates history, references, saved views, parent links and per-dialogue tabs', async () => {
    const { el, picks, update, index, workspace, allow, window } = setup();
    await el('navCycle').onclick(); await el('navCycle').onclick();
    assert.deepEqual(picks, ['two', 'a']);
    update('one'); await el('navBack').onclick(); await el('navNext').onclick(); assert.equal(picks.at(-1), 'one');
    el('navStar').click(); el('navStar').click(); el('navName').value = ' '; el('navMark').click();
    el('navName').value = 'Scene'; el('navMark').click(); assert.equal(el('navMarks').value, 'Scene');
    workspace.scale = 2; await el('navJump').onclick(); assert.equal(workspace.scale, 1);
    el('navDelete').click(); assert.equal(el('navMarks').length, 0);
    const tabs = el('dialogueTabs').children;
    await tabs[1].onclick(); workspace.scale = 2; await tabs[0].onclick();
    assert.equal(workspace.scale, 1); assert.equal(picks.at(-1), 'one');
    await el('authoringBreadcrumb').firstElementChild.onclick(); assert.equal(picks.at(-1), 'b');
    allow(false); await tabs[0].onclick(); assert.equal(picks.at(-1), 'b');
    allow(true); update('two'); el('navStar').click();
    const saved = window.localStorage.getItem('npc.places.p');
    assert.match(saved, /two/);
    const data = JSON.parse(saved); data.push(['bad', { id: 'none', scale: -1, x: 1, y: 2 }]);
    window.localStorage.setItem('npc.places.p', JSON.stringify(data));
    update('two', { ...index }); assert.match(el('navMarks').textContent, /two/);
    for (let i = 0; i < 204; i++) update(i % 2 ? 'two' : 'one');
    index.records.splice(2, 1); await el('navBack').onclick(); assert.equal(picks.at(-1), 'two');
    update(null, { ...index }); assert.equal(el('navStar').disabled, true);
  });
  it('does not trust malformed storage, inaccessible storage or stale navigation hints', async () => {
    const { window, nav, el, index, update } = setup();
    window.localStorage.setItem('npc.places.x', JSON.stringify([['old', { id: 'missing', scale: 1, x: 0, y: 0 }],
      ['old2', { id: 'one', scale: 3, x: 0, y: 0 }], ['bad', { id: 'a', x: 0, y: 0, scale: -1 }]]));
    nav.update({ ...index }, 'one', 'x', 'a', 'one');
    assert.equal(el('navMarks').length, 1);
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } });
    update('one', { ...index }); el('navStar').click(); assert.match(el('authoringStatus').textContent, /unavailable/);
    await el('navNext').onclick(); await el('navBack').onclick();
    index.links = () => ({ incoming: [], outgoing: [] }); update('one'); await el('navCycle').onclick();
    assert.equal(el('navCycle').disabled, true);
  });
  it('keeps the first wheel zoom during a pending selection repaint', () => {
    const { el, nav, frames, workspace } = setup();
    el('navMap').click(); frames.get(1)();
    nav.event();
    el('navCanvas').onwheel({ offsetX: 24, offsetY: 25, deltaY: -100, preventDefault() {} });
    frames.get(1)();
    assert.equal(el('mapFit').textContent, '140%');
    assert.equal(workspace.scale, 1);
  });
  it('maps visible branches, centers on clicks and fits the current selection', () => {
    const { el, workspace, picks, frames, drawings, nav, update } = setup();
    const canvas = el('navCanvas');
    el('navMap').click(); nav.event(); frames.get(1)();
    assert.deepEqual(drawings[0], [18, 20, 80, 24]);
    const point = { offsetX: 14, offsetY: 14, button: 0 };
    canvas.onpointerdown(point); canvas.onpointerup(point); assert.equal(workspace.scrollX, 64);
    el('navFit').click(); assert.equal(workspace.scale, 0.5); assert.equal(picks.at(-1), 'one');
    update('two'); el('navFit').click(); assert.equal(picks.length, 1);
  });
  it('explores the map without modifying workspace scale and guards stale, missing and unmapped targets', async () => {
    const { el, window, nav, frames, workspace, picks, index, update } = setup();
    const canvas = el('navCanvas'), paint = () => frames.get(1)();
    const point = (offsetX, offsetY, options = {}) => ({ offsetX, offsetY, pointerId: 1, button: 0, ...options });
    const first = point(24, 25), second = point(24, 64);
    const click = p => { canvas.onpointerdown(p); canvas.onpointerup(p); };
    el('navMap').click(); click(first); el('mapPlus').click();
    canvas.onpointermove(first); assert.equal(el('mapCaption').textContent, 'Minimap');
    Object.defineProperty(canvas, 'clientWidth', { value: 0 }); paint();
    Object.defineProperty(canvas, 'clientWidth', { value: 248 }); paint();
    canvas.onpointermove(second); assert.equal(el('mapCaption').textContent, 'Second choice');
    canvas.onpointermove(point(0, 0)); assert.equal(el('mapCaption').textContent, 'First');
    click(first); await Promise.resolve(); assert.deepEqual(picks, ['one']);
    paint(); click(second); assert.deepEqual(picks, ['one']);
    workspace.getBlockById = () => ({ select() { picks.push('native'); } });
    index.lookupBlock = () => null; click(second); assert.deepEqual(picks.slice(-2), ['native', 'two']);
    canvas.onpointerdown(point(0, 0, { button: 2 }));
    canvas.onpointerdown(first); canvas.onpointerdown(second);
    canvas.onpointermove(point(30, 30, { pointerId: 2 })); canvas.onpointermove(point(25, 26));
    canvas.onpointerup(point(40, 40, { pointerId: 2 }));
    canvas.onpointermove(point(44, 35)); canvas.onpointermove(first); canvas.onpointermove(point(44, 35));
    assert.deepEqual([workspace.scrollX, workspace.scrollY], [-20, -10]);
    canvas.onpointerup(first);
    canvas.onpointerdown(point(24, 25, { shiftKey: true })); canvas.onpointermove(point(34, 35)); paint();
    canvas.onlostpointercapture(); canvas.onpointermove(point(100, 50)); assert.equal(el('mapCaption').textContent, 'First');
    el('mapFit').click(); paint();
    canvas.onpointerdown(first); window.dispatchEvent(new window.Event('resize')); canvas.onpointermove(second);
    canvas.onpointerup(second); paint();
    for (const deltaY of [-1, 1]) canvas.onwheel({ ...first, preventDefault() {}, deltaY });
    el('mapPlus').click(); window.dispatchEvent(new window.Event('resize')); paint();
    assert.equal(el('mapFit').textContent, '150%'); assert.equal(workspace.scale, 1);
    el('mapMinus').click(); el('mapExpand').click(); paint();
    assert.equal(el('mapExpand').getAttribute('aria-pressed'), 'true');
    assert.equal(el('mapFit').textContent, '100%');
    canvas.onkeydown({ key: 'Enter' }); canvas.onkeydown({ key: 'ArrowDown', preventDefault() {} });
    assert.equal(workspace.scrollY, -70);
    nav.event({ type: 'viewport_change' }); update('missing'); paint();
    assert.equal(el('mapCaption').textContent, 'Minimap');
    canvas.onkeydown({ key: 'Escape' }); assert.equal(el('mapPanel').hidden, true);
  });
  it('routes commands and both F8 directions without evaluating authored strings', async () => {
    const { key, el, index, picks, update } = setup();
    key('F8'); index.diagnostics.push({ code: 'UNBOUND' }, { entityId: 'two', code: 'INVALID' });
    update('one', { ...index }); key('F8', { shiftKey: true }); await Promise.resolve();
    assert.equal(picks.at(-1), 'two'); el('navError').click(); assert.equal(el('authoringStatus').textContent, 'UNBOUND');
    key('p', { ctrlKey: true, shiftKey: true }); const search = el('commandSearch');
    search.value = 'type:node'; search.oninput(); key('Enter'); await Promise.resolve();
    assert.equal(picks.at(-1), 'one');
    key('p', { metaKey: true, shiftKey: true }); search.value = 'no-results'; search.oninput(); key('Enter');
    assert.equal(el('commandDialog').open, true);
    search.value = 'focus mode'; search.oninput(); el('commandList').firstElementChild.click(); assert.equal(el('commandDialog').open, false);
  });
});
