/** Actual pinned SVG neighbour-search contracts, not a fake workspace oracle. */
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { createAuthoringBumpPolicy } from '../ui/src/authoringBumpPolicy.js';

describe('Pinned SVG single-tree neighbour-search policy', () => {
  let dom: JSDOM, workspace: Blockly.WorkspaceSvg, previous: Map<string, PropertyDescriptor | undefined>;
  const cleanups: (() => void)[] = [];
  beforeEach(() => {
    Blockly.Events.disable();
    dom = new JSDOM('<div id="workspace"></div>', { pretendToBeVisual: true });
    const keys = ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node'];
    previous = new Map(keys.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
    for (const key of keys) Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
    dom.window.HTMLCanvasElement.prototype.getContext = function () {
      return { measureText: text => ({ width: text.length * 8 }) } as any;
    };
    assert.equal(dom.window.document.createElement('canvas').getContext('2d')!.measureText('Real SVG fixture').width, 128);
    workspace = Blockly.inject(dom.window.document.getElementById('workspace')!, { toolbox: null, scrollbars: true });
  });
  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
    workspace.dispose(); dom.window.close();
    for (const key of previous.keys()) Reflect.deleteProperty(globalThis, key);
    Object.defineProperties(globalThis, Object.fromEntries([...previous].filter(entry => entry[1])));
    Blockly.Events.enable();
  });
  function block() {
    const value = workspace.newBlock('text_print'); value.initSvg(); value.render(); return value as any;
  }
  function policy(engine: any = Blockly, target: any = workspace) {
    const result = createAuthoringBumpPolicy(engine, target); cleanups.push(result.dispose); return result;
  }
  function searches() {
    let count = 0;
    const database: any = workspace.connectionDBList;
    for (const db of database.filter(Boolean)) {
      const native = db.getNeighbours;
      db.getNeighbours = function (...args) { count++; return Reflect.apply(native, this, args); };
      cleanups.push(() => { db.getNeighbours = native; });
    }
    return () => count;
  }

  it('keeps the complete connected graph while skipping an impossible different-root bump', () => {
    const root = block(), child = block(); root.nextConnection.connect(child.previousConnection);
    const before = Blockly.serialization.workspaces.save(workspace), count = searches(), active = policy();
    assert.equal(active.installed, true); active.refresh(); active.refresh();
    root.bumpNeighboursInternal();
    assert.equal(count(), 0);
    assert.equal(workspace.getAllBlocks(false).length, 2);
    assert.deepEqual(Blockly.serialization.workspaces.save(workspace), before);
    active.dispose(); active.dispose(); active.refresh();
    root.bumpNeighboursInternal(); assert.ok(count() > 0);
    assert.equal(Object.hasOwn(root, 'bumpNeighboursInternal'), false);
  });

  it('delegates the actual native search and displacement when another root exists', () => {
    const root = block(), other = block(), active = policy(), count = searches();
    const random = Math.random; Math.random = () => 0.5;
    assert.equal(Math.random(), 0.5); cleanups.push(() => { Math.random = random; });
    other.moveBy(root.nextConnection.x - other.previousConnection.x + 1,
      root.nextConnection.y - other.previousConnection.y + 1);
    // Overlapping unconnected roots must retain native bump-away behaviour.
    const native = root.bumpNeighboursInternal;
    const start = other.getRelativeToSurfaceXY();
    native.call(root);
    const nativePosition = other.getRelativeToSurfaceXY();
    assert.notDeepEqual(nativePosition, start);
    other.moveBy(start.x - nativePosition.x, start.y - nativePosition.y);
    active.refresh(); const before = count(); root.bumpNeighboursInternal();
    assert.ok(count() > before); assert.deepEqual(other.getRelativeToSurfaceXY(), nativePosition);
    assert.equal(workspace.getTopBlocks(false).length, 2);
  });

  it('uses fresh roots when the unchanged native timer fires and restores its group and PID', async () => {
    const root = block(), active = policy(), count = searches(); active.refresh();
    const publicMethod = root.bumpNeighbours;
    Blockly.Events.setGroup('scheduled-bump'); root.bumpNeighbours();
    const pid = root.bumpNeighboursPid; assert.ok(pid); root.bumpNeighbours(); assert.equal(root.bumpNeighboursPid, pid);
    const other = block(); active.refresh(); Blockly.Events.setGroup('current-bump');
    await new Promise(resolve => setTimeout(resolve, Blockly.config.bumpDelay + 30));
    assert.equal(root.bumpNeighbours, publicMethod); assert.equal(root.bumpNeighboursPid, 0);
    assert.equal(Blockly.Events.getGroup(), 'current-bump'); assert.ok(count() > 0);
    assert.equal(workspace.getTopBlocks(false).length, 2); assert.equal(other.getRootBlock(), other);
    Blockly.Events.setGroup(false);
  });

  it('keeps the native single-root timer lifetime, collapsed graph and connected shadow', async () => {
    const root = block(), shadow = workspace.newBlock('text') as any;
    shadow.setShadow(true); shadow.initSvg(); shadow.render(); root.getInput('TEXT').connection.connect(shadow.outputConnection);
    root.setCollapsed(true); const active = policy(), count = searches(); active.refresh();
    const before = Blockly.serialization.workspaces.save(workspace);
    root.bumpNeighbours(); assert.ok(root.bumpNeighboursPid);
    await new Promise(resolve => setTimeout(resolve, Blockly.config.bumpDelay + 30));
    assert.equal(root.bumpNeighboursPid, 0); assert.equal(count(), 0);
    assert.deepEqual(Blockly.serialization.workspaces.save(workspace), before);
    assert.equal(workspace.getAllBlocks(false).length, 2); assert.equal(shadow.isShadow(), true);
  });

  it('restores former roots now connected to another tree and the exact prior own descriptor', () => {
    const root = block(), child = block(), native = child.bumpNeighboursInternal;
    const descriptor = { configurable: true, enumerable: true, writable: false, value: native };
    Object.defineProperty(child, 'bumpNeighboursInternal', descriptor);
    const active = policy(); active.refresh(); assert.notEqual(child.bumpNeighboursInternal, native);
    assert.equal(child.bumpNeighboursInternal(), undefined);
    root.nextConnection.connect(child.previousConnection); active.dispose();
    assert.equal(Object.hasOwn(root, 'bumpNeighboursInternal'), false);
    assert.deepEqual(Object.getOwnPropertyDescriptor(child, 'bumpNeighboursInternal'), descriptor);
    assert.equal(child.bumpNeighboursInternal(), undefined);
  });

  it('does not overwrite custom methods, accessors or non-configurable native instance methods', () => {
    const custom = block(), accessor = block(), fixed = block();
    let calls = 0; const replacement = () => { calls++; return 'custom'; };
    custom.bumpNeighboursInternal = replacement;
    Object.defineProperty(accessor, 'bumpNeighboursInternal', { configurable: true, get: () => replacement });
    Object.defineProperty(fixed, 'bumpNeighboursInternal', { configurable: false, writable: false, value: fixed.bumpNeighboursInternal });
    const active = policy(); active.refresh(); active.dispose();
    assert.equal(custom.bumpNeighboursInternal(), 'custom'); assert.equal(accessor.bumpNeighboursInternal(), 'custom');
    assert.equal(calls, 2); assert.equal(fixed.bumpNeighboursInternal, (Blockly.BlockSvg.prototype as any).bumpNeighboursInternal);
    fixed.bumpNeighboursInternal();
  });

  it('preserves a subsequent foreign replacement and does not retain retired roots through disposal', () => {
    const root = block(), active = policy(); active.refresh();
    const wrapper = root.bumpNeighboursInternal; root.dispose(false); active.dispose();
    assert.equal(wrapper.call(root), undefined);
    active.refresh(); active.dispose();
    const current = block(), next = policy(); next.refresh();
    current.bumpNeighboursInternal = () => 'foreign'; next.refresh();
    const unregistered = block(); next.dispose();
    assert.equal(current.bumpNeighboursInternal(), 'foreign');
    assert.equal(Object.hasOwn(unregistered, 'bumpNeighboursInternal'), false);
  });

  it('delegates a borrowed receiver, changed prototype, missing identity and different current root', () => {
    const root = block(), child = block(), active = policy(), count = searches(); active.refresh();
    const wrapper = root.bumpNeighboursInternal, before = count(); wrapper.call(child); assert.ok(count() > before);
    root.nextConnection.connect(child.previousConnection);
    const id = root.id; root.id = 'not-in-owner-map';
    const beforeMissing = count(); wrapper.call(root); assert.ok(count() > beforeMissing); root.id = id;
    // Connected former roots also have no different tree to bump.
    const childWrapper = child.bumpNeighboursInternal, beforeChild = count(); childWrapper.call(child);
    assert.equal(count(), beforeChild);
    // Actual public root-list transitions must not grant a stale single-tree shortcut.
    workspace.removeTopBlock(root); const beforeZero = count(); wrapper.call(root);
    assert.ok(count() > beforeZero);
    const other = block(), beforeDifferent = count(); wrapper.call(root);
    assert.ok(count() > beforeDifferent); workspace.addTopBlock(root); other.dispose(false);
    const foreign = new Blockly.Workspace(), originalWorkspace = root.workspace;
    root.workspace = foreign;
    try { assert.throws(() => wrapper.call(root), /isDragging/); }
    finally { root.workspace = originalWorkspace; foreign.dispose(); }
    const prototype: any = Blockly.BlockSvg.prototype, original = prototype.bumpNeighboursInternal;
    prototype.bumpNeighboursInternal = function (...args) { assert.equal(this, root); return ['replacement', ...args]; };
    try { assert.deepEqual(wrapper.call(root, 'argument'), ['replacement', 'argument']); }
    finally { prototype.bumpNeighboursInternal = original; }
    active.dispose(); assert.equal(Object.hasOwn(root, 'bumpNeighboursInternal'), false);
  });

  it('does not invoke or overwrite a foreign accessor during cleanup or restore a removed wrapper', () => {
    const root = block(), child = block(), active = policy(); active.refresh();
    let reads = 0;
    Object.defineProperty(root, 'bumpNeighboursInternal', { configurable: true, get: () => { reads++; return 'foreign getter'; } });
    Reflect.deleteProperty(child, 'bumpNeighboursInternal'); active.dispose();
    assert.equal(reads, 0); assert.equal(root.bumpNeighboursInternal, 'foreign getter'); assert.equal(reads, 1);
    assert.equal(Object.hasOwn(child, 'bumpNeighboursInternal'), false);
  });

  it('does not activate on another Blockly version, headless workspace or missing native hook', () => {
    const headless = new Blockly.Workspace();
    try {
      for (const [engine, target] of [[{ ...Blockly, VERSION: '10.4.4' }, workspace], [Blockly, headless],
        [{ ...Blockly, BlockSvg: undefined }, workspace], [{ ...Blockly, BlockSvg: { prototype: {} } }, workspace]]) {
        const active = policy(engine, target); assert.equal(active.installed, false); active.refresh(); active.dispose();
      }
    } finally { headless.dispose(); }
  });

  it('preserves a connected descendant custom hook even when the native root is the only tree', () => {
    const root = block(), child = block(); root.nextConnection.connect(child.previousConnection);
    const active = policy(); active.refresh(); let calls = 0;
    child.bumpNeighboursInternal = () => { calls++; };
    root.bumpNeighboursInternal(); assert.equal(calls, 1);
    let reads = 0;
    Object.defineProperty(child, 'bumpNeighboursInternal', { configurable: true, get: () => { reads++; return () => { calls++; }; } });
    root.bumpNeighboursInternal(); assert.equal(reads, 1); assert.equal(calls, 2);
    Reflect.deleteProperty(child, 'bumpNeighboursInternal');
    const nativePrototype = Object.getPrototypeOf(child);
    Object.setPrototypeOf(child, Object.create(nativePrototype)); const count = searches();
    root.bumpNeighboursInternal(); assert.ok(count() > 0); Object.setPrototypeOf(child, nativePrototype);
    const headless = new Blockly.Workspace(); child.workspace = headless;
    try { assert.throws(() => root.bumpNeighboursInternal(), /isDragging/); }
    finally { child.workspace = workspace; headless.dispose(); }
    const id = child.id; child.id = 'missing-child'; const before = count();
    root.bumpNeighboursInternal(); assert.ok(count() > before); child.id = id;
    // A former-root wrapper whose instance property was removed is not a capability.
    root.nextConnection.disconnect(); active.refresh(); Reflect.deleteProperty(child, 'bumpNeighboursInternal');
    root.nextConnection.connect(child.previousConnection); const beforeNative = count();
    root.bumpNeighboursInternal(); assert.equal(count(), beforeNative);
    const original = nativePrototype.bumpNeighboursInternal;
    Object.defineProperty(root, 'bumpNeighboursInternal', { configurable: true, value: original });
    active.dispose(); const ownRoot = policy(); ownRoot.refresh();
    nativePrototype.bumpNeighboursInternal = () => { calls++; };
    try { root.bumpNeighboursInternal(); assert.equal(calls, 3); }
    finally { nativePrototype.bumpNeighboursInternal = original; }
  });
});
