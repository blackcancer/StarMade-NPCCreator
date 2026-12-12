/** @fileoverview Owned offscreen SVG painting; complete native models and geometry remain authoritative. */
const workspaceSignatures = { translate: 809660136, resize: 3067128007, setScale: 2032109759,
  dispose: 2319934454, addTopBlock: 3581808824, removeTopBlock: 1065796249 };
const blockSignatures = { translate: 2715794118, updateComponentLocations: 4267937580, setDragging: 542105500,
  getChildren: 2966312582, getSvgRoot: 2894636488, getRelativeToSurfaceXY: 2422393 };
const workspaceReads = { getTopBlocks: 2085444033, getParentSvg: 1519465672, getMetricsManager: 3700848504, isDragging: 405554451 };
const blockAttribute = 'data-npcc-block-paint', workspaceAttribute = 'data-npcc-workspace-paint';
let sequence = 0;
const inactive = () => false;
const nativeSourceText = Function.prototype.toString, nativeSourceCall = nativeSourceText.call;
const sourceSignatures = new WeakMap();
// Function.prototype is itself a function. The geometry reader deliberately
// accepts only objects; never broaden it to qualify foreign geometry providers.
const sourceData = key => Object.getOwnPropertyDescriptor(Function.prototype, key)?.value;
const data = (value, key) => value !== null && typeof value === 'object'
  ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
function signature(method) {
  if (typeof method !== 'function') return 0;
  // Function source is immutable, but the effective provider is not. Only the
  // unchanged intrinsic reader may reuse a fingerprint for the exact function;
  // every method/descriptor ownership check still runs on the current host.
  const native = sourceData('toString') === nativeSourceText
    && !Object.hasOwn(nativeSourceText, 'call') && sourceData('call') === nativeSourceCall;
  const previous = native ? sourceSignatures.get(method) : undefined;
  if (previous !== undefined) return previous;
  let hash = 2166136261;
  for (const character of Function.prototype.toString.call(method)) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  const value = hash >>> 0;
  if (native) sourceSignatures.set(method, value);
  return value;
}

/**
 * Clip only maximal native SVG subtrees wholly outside the current viewport.
 * All blocks, fields, connections, coordinates and serialization remain live.
 * Native inline display/collapse state is never written: a private scoped SVG
 * rule owns separate attributes. Root movement/rendering, zoom, resize, drag,
 * structural edits and workspace disposal retain the original native methods.
 * Unknown providers are left alone; no global prototype is modified.
 * @param {object} Blockly The locked public Blockly 10.4.3 provider.
 * @param {object} workspace Actual rendered owner, not a model or permission token.
 * @returns {{installed:boolean,refresh:()=>boolean,dispose:()=>boolean}}
 * Refresh is read-only with respect to business/native geometry. Disposal is
 * idempotent and does not overwrite later foreign attributes or methods.
 */
export function createAuthoringViewport(Blockly, workspace) {
  const fallback = { installed: false, refresh: inactive, dispose: inactive };
  const workspacePrototype = Blockly?.WorkspaceSvg?.prototype, blockPrototype = Blockly?.BlockSvg?.prototype;
  if (Blockly?.VERSION !== '10.4.3' || !workspacePrototype || !blockPrototype
      || !workspace || Object.getPrototypeOf(workspace) !== workspacePrototype || !Object.isExtensible(workspace)
      || !Object.entries(workspaceSignatures).every(([key, expected]) => !Object.hasOwn(workspace, key)
        && signature(data(workspacePrototype, key)) === expected)
      || !Object.entries(workspaceReads).every(([key, expected]) => !Object.hasOwn(workspace, key)
        && signature(data(workspacePrototype, key)) === expected)
      || !Object.entries(blockSignatures).every(([key, expected]) => signature(data(blockPrototype, key)) === expected)) return fallback;
  const svg = workspace.getParentSvg();
  if (!svg || svg.namespaceURI !== 'http://www.w3.org/2000/svg' || svg.hasAttribute(workspaceAttribute)) return fallback;
  const document = svg.ownerDocument, ownerId = 'npcc-viewport-' + ++sequence;
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  const rule = `svg[${workspaceAttribute}="${ownerId}"] [${blockAttribute}="${ownerId}"] { display: none; }`;
  style.textContent = rule; style.setAttribute('data-npcc-paint-rule', ownerId);
  svg.setAttribute(workspaceAttribute, ownerId); svg.prepend(style);
  let owner = workspace, depth = 0;
  const hidden = new Set(), roots = new Map(), hooks = new Map();
  let paintCurrent = false;
  const restore = () => {
    paintCurrent = false;
    for (const element of hidden) if (element.getAttribute(blockAttribute) === ownerId) element.removeAttribute(blockAttribute);
    hidden.clear();
  };
  const closeRoot = block => {
    const record = roots.get(block);
    if (!record) return;
    roots.delete(block);
    for (const [key, method] of record) if (data(block, key) === method
        && Object.getOwnPropertyDescriptor(block, key).configurable) Reflect.deleteProperty(block, key);
  };
  const wrap = (target, key, native, action) => function (...args) {
    if (!owner || this !== target) return Reflect.apply(native, this, args);
    const effective = Reflect.get(Object.getPrototypeOf(target), key, this);
    if (effective !== native) { restore(); return Reflect.apply(effective, this, args); }
    depth++;
    let result;
    try { result = action(native, this, args); }
    catch (error) { depth--; restore(); throw error; }
    depth--;
    return result;
  };
  const finishNative = (native, receiver, args) => {
    const result = Reflect.apply(native, receiver, args);
    if (depth === 1) refresh();
    return result;
  };
  const enrol = block => {
    if (roots.has(block)) return [...roots.get(block)].every(([key, method]) => data(block, key) === method);
    if (!block || Object.getPrototypeOf(block) !== blockPrototype || !Object.isExtensible(block)
        || Object.keys(blockSignatures).some(key => Object.hasOwn(block, key))) return false;
    const record = new Map();
    for (const key of ['translate', 'updateComponentLocations', 'setDragging']) {
      const native = data(blockPrototype, key);
      const method = wrap(block, key, native, (method, receiver, args) => {
        if (key === 'setDragging' && args[0]) restore();
        return finishNative(method, receiver, args);
      });
      Object.defineProperty(block, key, { configurable: true, writable: true, value: method }); record.set(key, method);
    }
    roots.set(block, record); return true;
  };
  function refresh() {
    if (!owner) return false;
    try {
      if (Object.getPrototypeOf(owner) !== workspacePrototype
          || svg.getAttribute(workspaceAttribute) !== ownerId || style.parentNode !== svg || style.textContent !== rule
          || [...hooks].some(([key, method]) => data(owner, key) !== method)
          || !Object.entries(workspaceReads).every(([key, expected]) => !Object.hasOwn(owner, key)
            && signature(data(workspacePrototype, key)) === expected)
          || !Object.entries(blockSignatures).every(([key, expected]) => signature(data(blockPrototype, key)) === expected)
          || owner.isDragging()) { restore(); return false; }
      const metrics = data(owner, 'metricsManager');
      if (!metrics || Object.getPrototypeOf(metrics) !== Blockly.MetricsManager?.prototype
          || Object.hasOwn(metrics, 'getViewMetrics') || signature(data(Blockly.MetricsManager.prototype, 'getViewMetrics')) !== 2359058375
          || !Array.isArray(data(owner, 'topBlocks'))) { restore(); return false; }
      const view = metrics.getViewMetrics(true);
      if (![view.left, view.top, view.width, view.height].every(Number.isFinite) || view.width <= 0 || view.height <= 0) { restore(); return false; }
      const currentRoots = owner.getTopBlocks(false), rootSet = new Set(currentRoots);
      for (const block of roots.keys()) if (!rootSet.has(block)) closeRoot(block);
      if (!currentRoots.every(enrol)) { restore(); return false; }
      const rows = [], bounds = new Map(), seen = new Set();
      const stack = currentRoots.map(block => ({ block, position: block.getRelativeToSurfaceXY() }));
      while (stack.length) {
        const { block, position } = stack.pop();
        const width = data(block, 'width'), height = data(block, 'height'), rtl = data(block, 'RTL');
        const children = data(block, 'childBlocks_'), element = data(block, 'svgGroup_');
        if (seen.has(block) || Object.getPrototypeOf(block) !== blockPrototype || data(block, 'workspace') !== owner
            || ['getChildren', 'getSvgRoot', 'getRelativeToSurfaceXY'].some(key => Object.hasOwn(block, key)) || data(block, 'dragging') === true
            || data(block, 'rendered') !== true || !(element instanceof document.defaultView.SVGElement)
            || !Array.isArray(children) || typeof rtl !== 'boolean'
            || ![width, height, position.x, position.y].every(Number.isFinite) || width < 0 || height < 0) { restore(); return false; }
        seen.add(block);
        const row = { block, children, element, left: position.x - (rtl ? width : 0), right: position.x + (rtl ? 0 : width),
          top: position.y, bottom: position.y + height };
        rows.push(row); bounds.set(block, row);
        for (const child of children) {
          const relative = data(child, 'relativeCoords'), x = data(relative, 'x'), y = data(relative, 'y');
          if (!Number.isFinite(x) || !Number.isFinite(y)) { restore(); return false; }
          stack.push({ block: child, position: { x: position.x + x, y: position.y + y } });
        }
      }
      for (let index = rows.length - 1; index >= 0; index--) {
        const row = rows[index];
        for (const child of row.children) {
          const other = bounds.get(child);
          row.left = Math.min(row.left, other.left); row.right = Math.max(row.right, other.right);
          row.top = Math.min(row.top, other.top); row.bottom = Math.max(row.bottom, other.bottom);
        }
      }
      const wanted = new Set(), pending = [...currentRoots];
      while (pending.length) {
        const row = bounds.get(pending.pop());
        if (row.right < view.left - 100 || row.left > view.left + view.width + 100
            || row.bottom < view.top - 100 || row.top > view.top + view.height + 100) {
          // Native rendering can leave an explicit inline display on a root.
          // Do not override it or stop there: its ordinary descendants can
          // still be clipped. Collapsed/foreign inline-hidden trees stay native.
          const display = row.element.style.display;
          if (display === 'none') continue;
          if (!display) { wanted.add(row.element); continue; }
        }
        pending.push(...row.children);
      }
      for (const element of hidden) if (!wanted.has(element)) {
        if (element.getAttribute(blockAttribute) === ownerId) element.removeAttribute(blockAttribute);
        hidden.delete(element);
      }
      for (const element of wanted) {
        if (hidden.has(element)) continue;
        if (element.hasAttribute(blockAttribute)) continue;
        element.setAttribute(blockAttribute, ownerId); hidden.add(element);
      }
      paintCurrent = true;
      return true;
    } catch { restore(); return false; }
  }
  // Selection alone does not move blocks. Pointer interaction restores the
  // native tree first, so its following selection still needs a fresh clip.
  const changed = event => {
    if (!paintCurrent || event.type !== Blockly.Events.SELECTED) refresh();
  };
  const dispose = () => {
    if (!owner) return false;
    const previous = owner; owner = null; restore(); previous.removeChangeListener(changed);
    svg.removeEventListener('pointerdown', interaction, true); svg.removeEventListener('pointermove', interaction, true);
    for (const block of roots.keys()) closeRoot(block);
    for (const [key, method] of hooks) if (data(previous, key) === method
        && Object.getOwnPropertyDescriptor(previous, key).configurable) Reflect.deleteProperty(previous, key);
    hooks.clear();
    if (svg.getAttribute(workspaceAttribute) === ownerId) svg.removeAttribute(workspaceAttribute);
    if (style.textContent === rule) style.remove();
    return true;
  };
  for (const key of Object.keys(workspaceSignatures)) {
    const native = data(workspacePrototype, key);
    const method = wrap(owner, key, native, (method, receiver, args) => {
      if (key === 'dispose') { dispose(); return Reflect.apply(method, receiver, args); }
      if (key === 'removeTopBlock') { restore(); closeRoot(args[0]); }
      const result = Reflect.apply(method, receiver, args);
      if (key === 'addTopBlock') enrol(args[0]);
      else if (key !== 'removeTopBlock' && depth === 1) refresh();
      return result;
    });
    Object.defineProperty(owner, key, { configurable: true, writable: true, value: method }); hooks.set(key, method);
  }
  // Restore before native pointer handlers read DOM bounding rectangles. Drag
  // rendering remains fully native; clipping resumes through ordinary events.
  const interaction = event => { if (event.type === 'pointerdown' || event.buttons) restore(); };
  svg.addEventListener('pointerdown', interaction, true); svg.addEventListener('pointermove', interaction, true);
  owner.addChangeListener(changed); refresh();
  return { installed: true, refresh, dispose };
}
