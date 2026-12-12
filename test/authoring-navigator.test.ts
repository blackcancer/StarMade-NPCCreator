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
    const index = { records, lookup: id => records.find(row => row.id === id), diagnostics: [],
      links: id => ({ incoming: id === 'one' ? ['two', 'a'].map(sourceId => ({ sourceId, resolved: true })) : [],
        outgoing: [{ property: 'npcRef', targetId: 'b' }, { property: 'ownerNodeRef', targetId: 'a' }] }) };
    const drawings = [], frames = new Map(), picks = [];
    const canvas = el('navCanvas');
    canvas.getContext = () => ({ fillRect: (...args) => drawings.push(args), strokeRect() {}, clearRect() {} });
    Object.defineProperties(canvas, { clientWidth: { value: 240 }, clientHeight: { value: 144 } });
    window.requestAnimationFrame = fn => { frames.set(1, fn); return 1; }; window.cancelAnimationFrame = key => frames.delete(key);
    el('layoutFocus').textContent = 'Focus mode';
    const buttons = el('commandDialog');
    buttons.showModal = () => { buttons.open = true; }; buttons.close = () => { buttons.open = false; };
    const workspace = { scale: 1, scrollX: 20, scrollY: 40,
      scroll(x, y) { this.scrollX = x; this.scrollY = y; }, setScale(s) { this.scale = s; },
      getMetrics: () => ({ viewWidth: 140, viewHeight: 140, viewLeft: 0, viewTop: 0, contentWidth: 232, contentHeight: 136, contentLeft: 0, contentTop: 0 }),
      getAllBlocks: () => ['one', 'two'].map(id => ({ id, getRelativeToSurfaceXY: () => ({ x: 10, y: 12 }), width: 15, height: 16 })),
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
  it('maps visible branches, centers on clicks and fits the current selection', () => {
    const { el, workspace, picks, frames, drawings, nav, update } = setup();
    el('navMap').click(); el('navCanvas').click(); nav.event(); frames.get(1)();
    assert.deepEqual(drawings[0], [14, 16, 15, 16]);
    el('navCanvas').onclick({ offsetX: 14, offsetY: 14 }); assert.equal(workspace.scrollX, 60);
    el('navFit').click(); assert.equal(workspace.scale, 0.5); assert.equal(picks.at(-1), 'one');
    update('two'); el('navFit').click(); assert.equal(picks.length, 1);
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
