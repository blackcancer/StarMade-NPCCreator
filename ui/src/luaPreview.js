/** Complete Lua presentation; cached nodes never authorize a business operation. */
import { highlight } from './highlight.js';

const rendered = new WeakMap();
const keywords = new Set(['function','local','return','if','then','else','elseif','end','and','or','not','for','in','do','while','repeat','until']);
const letter = value => value === 95 || (value >= 65 && value <= 90) || (value >= 97 && value <= 122);
const digit = value => value >= 48 && value <= 57;
const requiresHtmlParser = /[\r\0]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const GROUP_MIN_UNITS = 128 * 1024;
const GROUP_LINES = 128;
// Compilation state belongs to the host, not the highlighted document.
const foreign = (records, output) => records.some(record => record.type !== 'attributes' || record.target !== output || record.attributeName !== 'data-preview-state');

function quotedEnd(code, start) {
  let end = start + 1;
  while (end < code.length) {
    if (code[end] === '"' && code[end - 1] !== '\\') return end + 1;
    end++;
  }
  return end;
}

/** Mirror the existing minimal colorizer, merging adjacent uncolored text. */
function parts(code) {
  const result = []; let i = 0, raw = 0;
  const colored = (kind, end) => {
    if (raw < i) result.push({ kind: '', text: code.slice(raw, i) });
    result.push({ kind, text: code.slice(i, end) }); i = end; raw = end;
  };
  while (i < code.length) {
    const ch = code[i], next = code[i + 1];
    if (ch === '-' && next === '-') {
      let end = i + 2; while (end < code.length && code[end] !== '\n') end++;
      colored('cmt', end); continue;
    }
    if (ch === '[' && next === '[') {
      let end = i + 2;
      while (end < code.length && !(code[end] === ']' && code[end + 1] === ']')) end++;
      colored('str', Math.min(code.length, end + 2)); continue;
    }
    if (ch === '"') {
      colored('str', quotedEnd(code, i)); continue;
    }
    if (letter(code.charCodeAt(i))) {
      let end = i + 1;
      while (end < code.length && (letter(code.charCodeAt(end)) || digit(code.charCodeAt(end)))) end++;
      if (keywords.has(code.slice(i, end))) colored('kw', end); else i = end;
      continue;
    }
    if (digit(code.charCodeAt(i)) && !letter(code.charCodeAt(i - 1))) {
      let end = i + 1;
      while (end < code.length && (digit(code.charCodeAt(end)) || code[end] === '.')) end++;
      colored('num', end); continue;
    }
    i++;
  }
  if (raw < i) result.push({ kind: '', text: code.slice(raw, i) });
  return result;
}

/** Prove one complete quoted token changed and the remaining source is exact. */
function changedQuotedToken(previous, lua) {
  let offset = 0;
  // The common case is a small dialogue edit near the beginning. Keep the
  // speculative scan bounded before returning to ordinary full lexing.
  for (let index = 0; index < Math.min(previous.rows.length, 4096); index++) {
    const row = previous.rows[index];
    if (lua.startsWith(row.text, offset)) { offset += row.text.length; continue; }
    if (row.kind !== 'str' || row.text[0] !== '"' || lua[offset] !== '"') return null;
    const end = quotedEnd(lua, offset), suffix = previous.source.slice(offset + row.text.length);
    // Both lexers restart in the same state only after a closing quote. An
    // unterminated string can also be sound when both sources end at this row.
    if (lua.length - end !== suffix.length || !lua.endsWith(suffix)) return null;
    const text = lua.slice(offset, end);
    return requiresHtmlParser.test(text) ? null : { index, row: { kind: 'str', text } };
  }
  return null;
}

function createRow(document, { kind, text }) {
  if (!kind) return document.createTextNode(text);
  const node = document.createElement('span'); node.className = kind; node.textContent = text;
  return node;
}

/** Use only existing newline boundaries outside colored tokens. */
function prepareGroups(rows) {
  const groups = [];
  let group, lines = 0, offset = 0;
  const append = (row, index) => {
    if (!group) {
      group = { start: index, from: offset, to: offset, rows: [] };
      groups.push(group);
    }
    group.rows.push(row); offset += row.text.length; group.to = offset;
  };
  for (const [index, row] of rows.entries()) {
    if (row.kind) { append(row, index); continue; }
    let from = 0;
    for (let newline = row.text.indexOf('\n'); newline !== -1; newline = row.text.indexOf('\n', newline + 1)) {
      if (++lines < GROUP_LINES) continue;
      append({ kind: '', text: row.text.slice(from, newline + 1) }, index);
      from = newline + 1; group = null; lines = 0;
    }
    if (from < row.text.length) append({ kind: '', text: row.text.slice(from) }, index);
  }
  return groups;
}

/** Preserve exact groups at either end of a multi-token change. */
function publishGroups(output, lua, rows, previous) {
  const next = prepareGroups(rows), prior = previous?.groups ?? [];
  const matching = (a, b) => a.to - a.from === b.to - b.from
    && lua.startsWith(previous.source.slice(a.from, a.to), b.from);
  let start = 0, oldEnd = prior.length, newEnd = next.length;
  while (start < oldEnd && start < newEnd && matching(prior[start], next[start])) {
    next[start].node = prior[start].node; start++;
  }
  while (oldEnd > start && newEnd > start && matching(prior[oldEnd - 1], next[newEnd - 1])) {
    next[--newEnd].node = prior[--oldEnd].node;
  }
  const document = output.ownerDocument, fragment = document.createDocumentFragment();
  for (let index = start; index < newEnd; index++) {
    const group = next[index], node = document.createElement('span'); node.className = 'lua-layout-group';
    for (const row of group.rows) node.append(createRow(document, row));
    group.node = node; fragment.append(node);
  }
  if (!prior.length) output.replaceChildren(fragment);
  else {
    for (let index = start; index < oldEnd; index++) prior[index].node.remove();
    output.insertBefore(fragment, next[newEnd]?.node ?? null);
  }
  return next.map(({ start, from, to, node }) => ({ start, from, to, node }));
}

/** Release the single current presentation, including its DOM observer. */
export function retireLuaPreview(output) {
  const state = rendered.get(output);
  if (state) { rendered.delete(output); state.observer.disconnect(); }
}

/** Keep every byte represented; publish only complete synchronous revisions. */
export function renderLuaPreview(output, lua) {
  let previous = rendered.get(output);
  if (previous && foreign(previous.observer.takeRecords(), output)) { retireLuaPreview(output); previous = undefined; }
  if (previous && previous.source === lua) return;
  const Observer = output.ownerDocument.defaultView.MutationObserver;
  // Preserve HTML-parser normalization and malformed-UTF-16 handling instead
  // of introducing a different text or host-error oracle through text nodes.
  const changed = Observer && previous ? changedQuotedToken(previous, lua) : null;
  const cacheable = Boolean(Observer) && (changed !== null || !requiresHtmlParser.test(lua));
  const grouped = cacheable && lua.length >= GROUP_MIN_UNITS && output.id === 'luaOutput'
    && output.ownerDocument.defaultView.CSS?.supports('contain', 'layout');
  const next = changed ? previous.rows : cacheable ? parts(lua) : [];
  let start = changed?.index ?? 0;
  let oldEnd = changed ? start + 1 : previous?.rows.length ?? 0;
  let newEnd = changed ? oldEnd : next.length;
  if (previous && cacheable && !changed) {
    const equal = (a, b) => a.kind === b.kind && a.text === b.text;
    while (start < oldEnd && start < newEnd && equal(previous.rows[start], next[start])) start++;
    while (oldEnd > start && newEnd > start && equal(previous.rows[oldEnd - 1], next[newEnd - 1])) { oldEnd--; newEnd--; }
  }
  let groups = null;
  // Retire before mutation: failed publication must never retain a partial view.
  retireLuaPreview(output);
  if (grouped && previous?.groups && changed) {
    // The observer attests both the group boundaries and their child sequence.
    // The first row can be a continuation of a plain text row in another group.
    let groupIndex = previous.groups.length - 1;
    while (previous.groups[groupIndex].start > start) groupIndex--;
    const group = previous.groups[groupIndex];
    let token = group.node.firstChild;
    for (let index = group.start; index < start; index++) token = token.nextSibling;
    token.replaceWith(createRow(output.ownerDocument, changed.row));
    const shift = changed.row.text.length - next[start].text.length;
    // Ranges describe the visible source rather than a fixed line count. A
    // changed multiline token can stay in its group until a later full pass.
    let following = false;
    for (const part of previous.groups) {
      if (following) part.from += shift;
      if (part === group) following = true;
      if (following) part.to += shift;
    }
    next[start] = changed.row;
    groups = previous.groups;
  } else if (grouped) {
    if (changed) next[start] = changed.row;
    groups = publishGroups(output, lua, next, previous);
  } else if (previous?.groups || !changed && (!previous || !cacheable
      || oldEnd - start + newEnd - start > (previous.rows.length + next.length) / 2)) {
    if (changed) next[start] = changed.row;
    const template = output.ownerDocument.createElement('template');
    template.innerHTML = highlight(lua); output.replaceChildren(template.content);
  } else {
    // The observer attests the same complete sibling sequence. Locate only
    // the changed interval from the closer edge, without keeping wrappers
    // for every DOM node alive for the lifetime of the preview.
    let anchor = null;
    const tail = previous.rows.length - start - 1;
    if (start <= tail) {
      anchor = output.firstChild;
      for (let offset = 0; offset < start; offset++) anchor = anchor.nextSibling;
    } else if (tail >= 0) {
      anchor = output.lastChild;
      for (let offset = 0; offset < tail; offset++) anchor = anchor.previousSibling;
    }
    for (let i = start; i < oldEnd; i++) {
      const current = anchor;
      anchor = current.nextSibling;
      current.remove();
    }
    const fragment = output.ownerDocument.createDocumentFragment();
    for (let i = start; i < newEnd; i++) fragment.append(createRow(output.ownerDocument, changed?.row ?? next[i]));
    output.insertBefore(fragment, anchor);
    if (changed) next[start] = changed.row;
  }
  if (cacheable) {
    const observer = new Observer(records => { if (foreign(records, output)) retireLuaPreview(output); });
    observer.observe(output, { childList: true, characterData: true, attributes: true, subtree: true });
    rendered.set(output, { source: lua, rows: next, groups, observer });
  }
}
