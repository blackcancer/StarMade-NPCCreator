/** Real pinned BlockSvg lifecycle and complete native geometry; no fake block oracle. */
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { createAuthoringViewport } from '../ui/src/authoringViewport.js';

describe('Owned native SVG viewport painting', () => {
  let dom: JSDOM, workspace: Blockly.WorkspaceSvg, previous, retired;
  const policies = [];
  beforeEach(() => {
    Blockly.Events.disable(); retired = false; dom = new JSDOM('<div id="workspace"></div>', { pretendToBeVisual: true });
    const keys = ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node'];
    previous = new Map(keys.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
    for (const key of keys) Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
    dom.window.HTMLCanvasElement.prototype.getContext = function () { return { measureText: text => ({ width: text.length * 8 }) }; };
    assert.equal(dom.window.document.createElement('canvas').getContext('2d').measureText('Native fixture').width, 112);
    workspace = Blockly.inject(dom.window.document.getElementById('workspace'), { toolbox: null, scrollbars: true });
    workspace.cachedParentSvgSize = { width: 500, height: 300 };
  });
  afterEach(() => {
    for (const policy of policies.splice(0)) policy.dispose();
    if (!retired) workspace.dispose(); dom.window.close();
    for (const key of previous.keys()) Reflect.deleteProperty(globalThis, key);
    Object.defineProperties(globalThis, Object.fromEntries([...previous].filter(entry => entry[1]))); Blockly.Events.enable();
  });
  const block = (x = 0, y = 0) => {
    const value = workspace.newBlock('text_print'); value.initSvg(); value.render(); value.moveBy(x, y); return value;
  };
  const policy = (engine = Blockly, owner = workspace) => { const value = createAuthoringViewport(engine, owner); policies.push(value); return value; };
  const marker = value => value.getSvgRoot().getAttribute('data-npcc-block-paint');
  const snapshot = () => ({ source: Blockly.serialization.workspaces.save(workspace),
    blocks: workspace.getAllBlocks(false).map(value => ({ id: value.id, width: value.width, height: value.height,
      relative: value.relativeCoords, surface: value.getRelativeToSurfaceXY(), transform: value.getSvgRoot().getAttribute('transform'),
      connections: value.getConnections_(true).map(connection => [connection.type, connection.x, connection.y, connection.targetBlock()?.id]) })) });

  it('paints only maximal offscreen subtrees without changing any native model, geometry or inline style', () => {
    const visible = block(), offscreen = block(900, 900), child = block();
    offscreen.nextConnection.connect(child.previousConnection);
    const before = snapshot(), style = offscreen.getSvgRoot().getAttribute('style'), active = policy();
    assert.equal(active.installed, true); assert.equal(active.refresh(), true);
    assert.equal(marker(visible), null); assert.ok(marker(offscreen)); assert.equal(marker(child), null);
    assert.deepEqual(snapshot(), before); assert.equal(offscreen.getSvgRoot().getAttribute('style'), style);
    assert.equal(active.refresh(), true); assert.equal(workspace.getAllBlocks(false).length, 3);
    active.dispose(); active.dispose(); assert.equal(active.refresh(), false);
    assert.equal(marker(offscreen), null); assert.equal(workspace.getParentSvg().querySelector('[data-npcc-paint-rule]'), null);
    assert.deepEqual(snapshot(), before);
  });

  it('never accepts an old function fingerprint after an effective source-reader or native method replacement', () => {
    block(); const root = block(900, 900), active = policy(), before = snapshot();
    assert.ok(marker(root)); assert.equal(active.refresh(), true);
    const native = Function.prototype.toString;
    const descriptor = Object.getOwnPropertyDescriptor(Function.prototype, 'toString');
    let reads = 0;
    try {
      Function.prototype.toString = function () { reads++; return 'Changed native source reader'; };
      assert.equal(active.refresh(), false); assert.equal(marker(root), null); assert.ok(reads > 0);
    } finally { Object.defineProperty(Function.prototype, 'toString', descriptor); }
    assert.equal(active.refresh(), true); assert.ok(marker(root));
    let absent;
    try { Reflect.deleteProperty(Function.prototype, 'toString'); absent = active.refresh(); }
    finally { Object.defineProperty(Function.prototype, 'toString', descriptor); }
    assert.equal(absent, false); assert.equal(marker(root), null);
    assert.equal(active.refresh(), true); assert.ok(marker(root));
    const callDescriptor = Object.getOwnPropertyDescriptor(Function.prototype, 'call'), nativeCall = Function.prototype.call;
    let calls = 0;
    try {
      Function.prototype.call = function (...args) {
        if (this === native) calls++;
        return Reflect.apply(nativeCall, this, args);
      };
      assert.equal(active.refresh(), true); assert.ok(calls > 0, 'Changed call provider requires fresh source reads, never cached fingerprints');
    } finally { Object.defineProperty(Function.prototype, 'call', callDescriptor); }
    assert.deepEqual(snapshot(), before);
    try {
      Object.defineProperty(native, 'call', { configurable: true, get() {
        reads++; return () => 'Changed reader call';
      } });
      const count = reads;
      assert.equal(active.refresh(), false); assert.equal(reads, count + 1, 'A foreign call accessor is read once, not cached or probed');
      assert.equal(marker(root), null);
    } finally { Reflect.deleteProperty(native, 'call'); }
    assert.equal(active.refresh(), true); assert.deepEqual(snapshot(), before);
    const prototype = Blockly.BlockSvg.prototype, translate = prototype.translate;
    try {
      prototype.translate = function () { return 'New method'; };
      assert.equal(active.refresh(), false); assert.equal(marker(root), null);
      assert.equal(root.translate(1, 2), 'New method', 'Positive control invokes the actual delegated replacement');
    } finally { prototype.translate = translate; }
    assert.equal(active.refresh(), true); assert.deepEqual(snapshot(), before);
  });

  it('reveals a moved tree automatically and preserves the native collapsed display after retirement', () => {
    block();
    const root = block(900, 900), child = block(); root.nextConnection.connect(child.previousConnection);
    const active = policy(); active.refresh(); assert.ok(marker(root));
    root.moveBy(-900, -900); assert.equal(marker(root), null);
    root.moveBy(900, 900); assert.ok(marker(root));
    root.setCollapsed(true); const before = child.getSvgRoot().style.display;
    active.dispose(); assert.equal(child.getSvgRoot().style.display, before); assert.equal(marker(root), null);
  });

  it('clips descendants of an explicitly displayed offscreen native root without overriding inline visibility', () => {
    block(); const root = block(900, 900), child = block(), grandchild = block();
    root.nextConnection.connect(child.previousConnection); child.nextConnection.connect(grandchild.previousConnection);
    root.getSvgRoot().style.setProperty('display', 'block', 'important');
    const before = snapshot(), active = policy();
    assert.equal(marker(root), null); assert.ok(marker(child)); assert.equal(marker(grandchild), null);
    assert.equal(root.getSvgRoot().style.getPropertyValue('display'), 'block');
    assert.equal(root.getSvgRoot().style.getPropertyPriority('display'), 'important'); assert.deepEqual(snapshot(), before);
    child.getSvgRoot().style.display = 'none'; assert.equal(active.refresh(), true);
    assert.equal(marker(child), null); assert.equal(marker(grandchild), null);
    child.getSvgRoot().style.display = 'block'; assert.equal(active.refresh(), true); assert.ok(marker(grandchild));
    root.moveBy(-900, -900); assert.equal(marker(grandchild), null);
    active.dispose(); assert.equal(root.getSvgRoot().style.getPropertyPriority('display'), 'important');
    assert.equal(child.getSvgRoot().style.display, 'block');
  });

  it('releases removed-root hooks and all owned attributes without replacing later foreign styles or methods', () => {
    block();
    const root = block(900, 900), active = policy(); active.refresh(); assert.ok(marker(root));
    root.getSvgRoot().style.display = 'none'; root.getSvgRoot().setAttribute('data-npcc-block-paint', 'foreign');
    const replacement = () => 'foreign'; root.translate = replacement;
    active.dispose(); assert.equal(root.translate(), 'foreign'); assert.equal(marker(root), 'foreign');
    assert.equal(root.getSvgRoot().style.display, 'none');
    delete root.translate; root.getSvgRoot().removeAttribute('data-npcc-block-paint');
    const next = policy(); next.refresh(); const translate = root.translate;
    root.dispose(false); assert.equal(Object.hasOwn(root, 'translate'), false); next.dispose();
    assert.equal(translate.call(block(), 0, 0), undefined);
  });

  it('skips selection-only geometry walks until a native interaction restores the tree', () => {
    block(); const root = block(900, 900), active = policy(); active.refresh(); assert.ok(marker(root));
    const fire = type => workspace.fireChangeListener({ type, recordUndo: false });
    const width = root.width;
    root.width = -1;
    fire(Blockly.Events.SELECTED); assert.ok(marker(root));
    fire(Blockly.Events.BLOCK_CHANGE); assert.equal(marker(root), null);
    root.width = width;
    fire(Blockly.Events.SELECTED); assert.ok(marker(root));
    workspace.getParentSvg().dispatchEvent(new dom.window.MouseEvent('pointerdown', { buttons: 1 }));
    assert.equal(marker(root), null);
    fire(Blockly.Events.SELECTED); assert.ok(marker(root));
  });

  it('restores all painted DOM before native pointer and drag handling, then clips again after movement', () => {
    block(); const root = block(900, 900), active = policy(); active.refresh(); assert.ok(marker(root));
    const svg = workspace.getParentSvg();
    svg.dispatchEvent(new dom.window.MouseEvent('pointermove', { buttons: 0 })); assert.ok(marker(root));
    svg.dispatchEvent(new dom.window.MouseEvent('pointerdown', { buttons: 1 })); assert.equal(marker(root), null);
    active.refresh(); svg.dispatchEvent(new dom.window.MouseEvent('pointermove', { buttons: 1 })); assert.equal(marker(root), null);
    active.refresh(); root.setDragging(true); assert.equal(marker(root), null); assert.equal(active.refresh(), false);
    root.setDragging(false); assert.ok(marker(root));
    active.dispose(); svg.dispatchEvent(new dom.window.MouseEvent('pointerdown', { buttons: 1 })); assert.equal(marker(root), null);
  });

  it('leaves unsupported providers, headless owners and pre-owned SVG namespaces unchanged', () => {
    const missing = createAuthoringViewport(undefined, workspace);
    assert.equal(missing.installed, false); assert.equal(missing.refresh(), false); assert.equal(missing.dispose(), false);
    const headless = new Blockly.Workspace();
    try {
      for (const [engine, owner] of [[{}, workspace], [{ ...Blockly, VERSION: 'other' }, workspace],
        [{ ...Blockly, WorkspaceSvg: undefined }, workspace], [{ ...Blockly, BlockSvg: undefined }, workspace],
        [Blockly, null], [Blockly, {}], [Blockly, headless], [Blockly, Object.preventExtensions(Object.create(Blockly.WorkspaceSvg.prototype))]]) {
        const value = policy(engine, owner); assert.equal(value.installed, false); assert.equal(value.refresh(), false); assert.equal(value.dispose(), false);
      }
    } finally { headless.dispose(); }
    const svg = workspace.getParentSvg(); svg.setAttribute('data-npcc-workspace-paint', 'foreign');
    assert.equal(policy().installed, false); assert.equal(svg.getAttribute('data-npcc-workspace-paint'), 'foreign'); svg.removeAttribute('data-npcc-workspace-paint');
    const root = block(), prototype = Blockly.BlockSvg.prototype, native = prototype.translate;
    try { prototype.translate = undefined; assert.equal(policy().installed, false); }
    finally { prototype.translate = native; }
    assert.equal(root.getSvgRoot().tagName, 'g');
    let reads = 0;
    Object.defineProperty(workspace, 'translate', { configurable: true, get: () => { reads++; return native; } });
    assert.equal(workspace.translate, native); assert.equal(reads, 1);
    assert.equal(policy().installed, false); assert.equal(reads, 1); delete workspace.translate;
    const parent = workspace.cachedParentSvg, group = workspace.svgGroup_; workspace.cachedParentSvg = null; workspace.svgGroup_ = null;
    assert.equal(policy().installed, false); workspace.cachedParentSvg = parent; workspace.svgGroup_ = group;
  });

  it('withdraws clipping for changed metrics, invalid geometry and custom providers without reading accessors', () => {
    block(); const root = block(900, 900), child = block(); root.nextConnection.connect(child.previousConnection);
    const active = policy(); active.refresh(); assert.ok(marker(root));
    const metrics = workspace.metricsManager, size = workspace.cachedParentSvgSize;
    for (const value of [{ width: 0, height: 300 }, { width: 500, height: 0 }, { width: NaN, height: 300 }]) {
      workspace.cachedParentSvgSize = value; assert.equal(active.refresh(), false); assert.equal(marker(root), null);
    }
    workspace.cachedParentSvgSize = size;
    workspace.metricsManager = {}; assert.equal(active.refresh(), false); workspace.metricsManager = metrics;
    let reads = 0;
    Object.defineProperty(metrics, 'getViewMetrics', { configurable: true, get: () => { reads++; return assert.fail; } });
    assert.equal(metrics.getViewMetrics, assert.fail); assert.equal(reads, 1);
    assert.equal(active.refresh(), false); assert.equal(reads, 1); delete metrics.getViewMetrics;
    for (const [key, value] of [['width', -1], ['height', -1], ['RTL', null], ['rendered', false], ['workspace', {}], ['childBlocks_', null], ['svgGroup_', null]]) {
      const old = child[key]; child[key] = value;
      assert.equal(active.refresh(), false, key); assert.equal(marker(root), null); child[key] = old;
    }
    const relative = child.relativeCoords; child.relativeCoords = null;
    assert.equal(active.refresh(), false); child.relativeCoords = relative;
    root.childBlocks_.push(root); assert.equal(active.refresh(), false); root.childBlocks_.pop();
    Object.defineProperty(child, 'getChildren', { configurable: true, get: () => { reads++; return assert.fail; } });
    assert.equal(child.getChildren, assert.fail); assert.equal(reads, 2);
    assert.equal(active.refresh(), false); assert.equal(reads, 2); delete child.getChildren;
    assert.equal(active.refresh(), true); assert.ok(marker(root));
    workspace.currentGesture_ = { isDragging: () => true }; assert.equal(active.refresh(), false); workspace.currentGesture_ = null;
    active.refresh(); assert.ok(marker(root));
    const top = workspace.topBlocks; workspace.topBlocks = [{}]; assert.equal(active.refresh(), false); workspace.topBlocks = top;
    workspace.topBlocks = null; assert.equal(active.refresh(), false); workspace.topBlocks = top;
    workspace.cachedParentSvgSize = null; assert.equal(active.refresh(), false); workspace.cachedParentSvgSize = size;
    const prototype = Object.getPrototypeOf(child); Object.setPrototypeOf(child, Object.create(prototype));
    assert.equal(active.refresh(), false); Object.setPrototypeOf(child, prototype);
    const oldPrototype = Object.getPrototypeOf(workspace); Object.setPrototypeOf(workspace, Object.create(oldPrototype));
    assert.equal(active.refresh(), false); Object.setPrototypeOf(workspace, oldPrototype);
  });

  it('preserves foreign attributes, namespaces, style rules and later method/prototype replacements', () => {
    block(); const root = block(900, 900);
    root.getSvgRoot().setAttribute('data-npcc-block-paint', 'foreign');
    const active = policy(); assert.equal(active.refresh(), true); assert.equal(marker(root), 'foreign');
    root.getSvgRoot().removeAttribute('data-npcc-block-paint'); active.refresh(); assert.ok(marker(root));
    const svg = workspace.getParentSvg(), rule = svg.querySelector('[data-npcc-paint-rule]');
    const text = rule.textContent; rule.textContent = '/* foreign rule */'; assert.equal(active.refresh(), false); assert.equal(marker(root), null);
    active.dispose(); assert.equal(rule.parentNode, svg); rule.remove();
    const next = policy(); next.refresh(); svg.setAttribute('data-npcc-workspace-paint', 'foreign');
    assert.equal(next.refresh(), false); next.dispose(); assert.equal(svg.getAttribute('data-npcc-workspace-paint'), 'foreign'); svg.removeAttribute('data-npcc-workspace-paint');
    const last = policy(); last.refresh(); workspace.translate = () => 'foreign';
    assert.equal(last.refresh(), false); last.dispose(); assert.equal(workspace.translate(), 'foreign'); delete workspace.translate;
    const changed = policy(); changed.refresh();
    const prototype = Blockly.BlockSvg.prototype, original = prototype.translate;
    try { prototype.translate = () => 'changed prototype'; assert.equal(root.translate(1, 2), 'changed prototype'); assert.equal(changed.refresh(), false); }
    finally { prototype.translate = original; }
    changed.dispose(); assert.equal(text.includes('display: none'), true);
  });

  it('restores and releases through native workspace disposal, including borrowed workspace calls and event removal', () => {
    block(); const root = block(900, 900), active = policy(); active.refresh();
    const svg = workspace.getParentSvg(), element = root.getSvgRoot(); assert.ok(marker(root));
    const native = Blockly.WorkspaceSvg.prototype.translate, own = workspace.translate;
    const receiver = { scale: 1, maybeFireViewportChangeEvent: () => {} };
    assert.equal(native.call(receiver, 0, 0), own.call(receiver, 0, 0));
    workspace.dispose(); retired = true;
    assert.equal(active.refresh(), false); assert.equal(active.dispose(), false);
    assert.equal(element.getAttribute('data-npcc-block-paint'), null); assert.equal(svg.hasAttribute('data-npcc-workspace-paint'), false);
    svg.dispatchEvent(new dom.window.MouseEvent('pointerdown', { buttons: 1 }));
  });

  it('retains actual RTL geometry, nested workspace calls and native removal failures', () => {
    workspace.dispose();
    workspace = Blockly.inject(dom.window.document.getElementById('workspace'), { toolbox: null, scrollbars: true, rtl: true });
    workspace.cachedParentSvgSize = { width: 500, height: 300 };
    block(); const root = block(900, 900), child = block(); root.nextConnection.connect(child.previousConnection);
    const before = snapshot(), active = policy();
    assert.equal(root.RTL, true); assert.equal(active.refresh(), true); assert.deepEqual(snapshot(), before);
    assert.throws(() => workspace.removeTopBlock(child), /not present/);
    assert.equal(marker(root), null); assert.deepEqual(snapshot(), before);
    assert.equal(active.refresh(), true);
    workspace.removeTopBlock(root); assert.equal(Object.hasOwn(root, 'translate'), false);
    workspace.addTopBlock(root); assert.equal(Object.hasOwn(root, 'translate'), true);
    workspace.setScale(0.7); workspace.resize();
    assert.equal(active.refresh(), true); assert.equal(workspace.scale, 0.7);
    const scaled = snapshot(); active.dispose(); assert.deepEqual(snapshot(), scaled);
  });

  it('delegates borrowed methods, preserves native failures and retires through the real workspace dispose', () => {
    block(); const root = block(900, 900), active = policy(); active.refresh();
    const translate = root.translate; assert.equal(translate.call(workspace.getTopBlocks(false)[0], 0, 0), undefined);
    const element = root.svgGroup_; root.svgGroup_ = null;
    assert.throws(() => root.translate(900, 900), TypeError); assert.equal(element.hasAttribute('data-npcc-block-paint'), false); root.svgGroup_ = element;
    active.refresh(); Object.defineProperty(root, 'translate', { configurable: false });
    Object.defineProperty(workspace, 'translate', { configurable: false });
    active.dispose(); assert.equal(root.translate(900, 900), undefined);
    assert.equal(workspace.translate(0, 0), undefined);
    const own = policy(); assert.equal(own.installed, false);
  });
});
