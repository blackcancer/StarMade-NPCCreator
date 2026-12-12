import { authoringMessage as message } from './authoringMessages.js';

/** Map coordinates stay in Blockly units, independent of both zoom levels. */
export function installMinimap(browser, workspace, selection, visit) {
  const el = id => browser.document.getElementById(id);
  const panel = el('mapPanel'), canvas = el('navCanvas'), caption = el('mapCaption');
  let frame = 0, items, camera, drag, hits = [], zoom = 1;
  function collect() {
    const rows = new Map();
    for (const item of workspace.getAllBlocks(false)) {
      if (!item.getSvgRoot().getClientRects().length) continue;
      const { x, y } = item.getRelativeToSurfaceXY();
      // A statement's full height includes all nested statements. Only its
      // header belongs to the block itself.
      const text = item.getFieldValue('LABEL') || item.getFieldValue('TEXT') || item.type;
      const color = item.type === 'npc_choice' ? '#45dbc0' : item.getColour();
      rows.set(item.id, { id: item.id, parent: item.getParent()?.id, x, y, color,
        width: item.width, height: Math.min(item.height, 24), text });
    }
    return rows;
  }
  function draw() {
    frame = 0;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ctx = canvas.getContext('2d'), density = browser.devicePixelRatio;
    canvas.width = Math.round(w * density); canvas.height = Math.round(h * density);
    ctx.scale(density, density);
    const m = workspace.getMetrics(), s = workspace.scale;
    items ??= collect();
    if (!camera) {
      const ratio = Math.min((w - 16) / Math.max(1, m.contentWidth), (h - 16) / Math.max(1, m.contentHeight)) * s;
      camera = { ratio: Math.max(0.00001, ratio), x: (m.contentLeft + m.contentWidth / 2) / s,
        y: (m.contentTop + m.contentHeight / 2) / s };
    }
    const r = camera.ratio * zoom, dx = w / 2 - camera.x * r, dy = h / 2 - camera.y * r;
    ctx.strokeStyle = '#52718d'; ctx.beginPath();
    hits = [];
    for (const row of items.values()) {
      const x = dx + row.x * r, y = dy + row.y * r;
      const width = Math.max(3, row.width * r), height = Math.max(2, row.height * r);
      const parent = items.get(row.parent);
      if (parent) {
        const px = dx + parent.x * r + 2;
        ctx.moveTo(px, dy + parent.y * r);
        ctx.lineTo(px, y + height / 2); ctx.lineTo(x, y + height / 2);
      }
      if (x + width >= 0 && x < w && y + height >= 0 && y < h) hits.push({ row, x, y, width, height });
    }
    ctx.stroke();
    ctx.font = '12px system-ui'; ctx.textBaseline = 'middle';
    let selected;
    for (const hit of hits) {
      const { row, x, y, width, height } = hit;
      ctx.fillStyle = row.color;
      ctx.fillRect(x, y, width, height);
      if (height >= 14 && width > 36) {
        ctx.fillStyle = '#132639';
        ctx.fillRect(x + 4, y, width - 4, height);
        ctx.fillStyle = '#eef6ff';
        const limit = Math.floor((width - 10) / 8);
        const label = row.text.length > limit ? row.text.slice(0, limit - 1) + '…' : row.text;
        ctx.fillText(label, x + 7, y + height / 2, width - 10);
      }
      if (row.id === selection()) selected = hit;
    }
    if (selected) {
      ctx.strokeStyle = '#ffd466'; ctx.lineWidth = 2;
      ctx.strokeRect(selected.x, selected.y, selected.width, selected.height);
    }
    ctx.fillStyle = '#76c7ff15'; ctx.strokeStyle = '#b7e5ff'; ctx.lineWidth = 1;
    const viewport = [dx + m.viewLeft * r / s, dy + m.viewTop * r / s, m.viewWidth * r / s, m.viewHeight * r / s];
    ctx.fillRect(...viewport); ctx.strokeRect(...viewport);
    caption.textContent = items.get(selection())?.text ?? message('navMap');
    el('mapFit').textContent = Math.round(zoom * 100) + '%';
  }
  function schedule() {
    if (!panel.hidden && !frame) frame = browser.requestAnimationFrame(draw);
  }
  function reset() { zoom = 1; camera = null; drag = null; hits = []; schedule(); }
  function magnify(factor, x = 0, y = 0) {
    if (!camera) return;
    const next = Math.max(1, Math.min(256, zoom * factor));
    const shift = (1 / zoom - 1 / next) / camera.ratio;
    camera.x += x * shift; camera.y += y * shift;
    zoom = next; schedule();
  }
  const hit = (x, y) => hits.findLast(box => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height);
  function center(x, y) {
    const m = workspace.getMetrics();
    workspace.scroll(m.viewWidth / 2 - x * workspace.scale, m.viewHeight / 2 - y * workspace.scale);
    schedule();
  }
  canvas.onpointerdown = event => {
    if (!camera || drag || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    const m = workspace.getMetrics();
    drag = { id: event.pointerId, pan: event.shiftKey,
      cx: (m.viewLeft + m.viewWidth / 2) / workspace.scale, cy: (m.viewTop + m.viewHeight / 2) / workspace.scale,
      ...camera, startX: event.offsetX, startY: event.offsetY };
  };
  canvas.onpointermove = event => {
    const { offsetX: x, offsetY: y } = event;
    if (!drag) {
      const target = hit(x, y);
      caption.textContent = target?.row.text ?? items?.get(selection())?.text ?? message('navMap');
      canvas.title = caption.textContent;
      canvas.style.cursor = target ? 'pointer' : 'grab';
      return;
    }
    if (drag.id !== event.pointerId || !camera) return;
    const dx = x - drag.startX, dy = y - drag.startY, r = drag.ratio * zoom;
    if (Math.hypot(dx, dy) < 3 && !drag.moved) return;
    drag.moved = true;
    if (drag.pan) {
      camera.x = drag.x - dx / r; camera.y = drag.y - dy / r; schedule();
    } else center(drag.cx + dx / r, drag.cy + dy / r);
  };
  canvas.onpointerup = event => {
    if (!drag || drag.id !== event.pointerId) return;
    const start = drag; drag = null;
    if (start.moved || !camera) return;
    const { offsetX: x, offsetY: y } = event, target = hit(x, y);
    const r = camera.ratio * zoom;
    if (target) visit(target.row.id);
    else center(camera.x + (x - canvas.clientWidth / 2) / r, camera.y + (y - canvas.clientHeight / 2) / r);
  };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onwheel = event => {
    if (!camera && frame) { browser.cancelAnimationFrame(frame); draw(); }
    event.preventDefault();
    magnify(event.deltaY < 0 ? 1.4 : 1 / 1.4, event.offsetX - canvas.clientWidth / 2, event.offsetY - canvas.clientHeight / 2);
  };
  el('mapPlus').onclick = () => magnify(1.5);
  el('mapMinus').onclick = () => magnify(1 / 1.5);
  el('mapFit').onclick = reset;
  el('mapExpand').onclick = () => {
    el('mapExpand').setAttribute('aria-pressed', String(panel.classList.toggle('large')));
    reset();
  };
  el('navMap').onclick = () => {
    panel.hidden = !panel.hidden;
    el('navMap').setAttribute('aria-pressed', String(!panel.hidden));
    if (!panel.hidden) { items = null; el('workspaceTablogic').click(); reset(); }
  };
  el('mapClose').onclick = () => el('navMap').click();
  canvas.onkeydown = event => {
    const moves = { ArrowRight: [60, 0], ArrowLeft: [-60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] };
    if (Object.hasOwn(moves, event.key)) {
      event.preventDefault();
      const [x, y] = moves[event.key];
      workspace.scroll(workspace.scrollX - x, workspace.scrollY - y); schedule();
    } else if (event.key === 'Escape') el('mapClose').click();
  };
  function resized() { if (zoom === 1) camera = null; schedule(); }
  browser.addEventListener('resize', resized);
  return {
    refresh(event) {
      if (event?.type !== 'viewport_change') {
        items = null;
        if (!drag && zoom === 1) camera = null;
      }
      schedule();
    },
    reset,
    dispose() {
      browser.removeEventListener('resize', resized);
      if (frame) browser.cancelAnimationFrame(frame);
    }
  };
}
