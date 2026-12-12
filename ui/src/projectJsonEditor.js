/** Owned CodeMirror textbox. Its complete immutable document, not the viewport,
 * is the authoring value. This render representation never admits project data.
 * Unsupported hosts keep their real native textarea and all existing contracts.
 */
import {ChangeSet, EditorState, EditorSelection, Text} from '@codemirror/state';
import {EditorView, keymap} from '@codemirror/view';
import {standardKeymap, insertNewline, history, historyKeymap} from '@codemirror/commands';

const largeDocument = 1024 * 1024;
const replacementChunk = 32 * 1024;
const maxReplacementChunks = 8;
const documentFromText = text => Text.of(text.split('\n'));
const encodeReplacement = JSON.stringify, decodeReplacement = JSON.parse;

function replaceOwnedDocument(doc, previous, next) {
  const changes = [];
  for (let from = 0; from < next.length; from += replacementChunk) {
    const to = Math.min(from + replacementChunk, next.length);
    const insert = next.slice(from, to);
    if (previous.slice(from, to) === insert) continue;
    if (changes.length === maxReplacementChunks) return documentFromText(next);
    // A changed leaf must not keep the backing string of a retired revision.
    const detached = decodeReplacement(encodeReplacement(insert));
    changes.push({from, to, insert: documentFromText(detached)});
  }
  // Every skipped range matches the source of the installed document exactly.
  return ChangeSet.of(changes, next.length).apply(doc);
}

export function installProjectJsonEditor(browser, document, View = EditorView) {
  if (typeof browser.ResizeObserver !== 'function') return null;
  const original = document.getElementById('projectJson'), label = document.getElementById('projectJsonLabel');
  let host = document.createElement('div'); host.className = 'project-json-editor';
  original.replaceWith(host);
  let active = true, view, input, cachedDoc = null, cachedText = '', installed = false;
  const assertActive = () => { if (!active) throw new Error('PROJECT_JSON_EDITOR_DISPOSED'); };
  const extensions = [history(), keymap.of([{key: 'Enter', run: insertNewline, shift: insertNewline}, ...standardKeymap, ...historyKeymap]),
    EditorView.updateListener.of(update => {
      if (update.docChanged) input.dispatchEvent(new browser.Event('input', {bubbles: true}));
    })];
  const state = doc => EditorState.create({doc, extensions});
  view = new View({parent: host, state: state(original.value)});
  input = view.contentDOM;
  input.id = original.id; input.setAttribute('role', 'textbox');
  input.setAttribute('aria-multiline', 'true'); input.setAttribute('aria-labelledby', label.id);
  const read = () => {
    assertActive();
    const doc = view.state.doc;
    // One serialization owned by the actual immutable editor document. There
    // is no incomplete DOM payload or caller-writable DTO behind this value.
    if (cachedDoc !== doc) { cachedText = doc.toString(); cachedDoc = doc; installed = false; }
    return cachedText;
  };
  const write = value => {
    assertActive();
    const text = (value === null ? '' : String(value)).replace(/\r\n?/g, '\n');
    const previous = read();
    if (previous === text) return;
    // A new business snapshot has no right to the previous document's undo
    // history. Ordinary user editing/undo remains entirely CodeMirror-owned.
    const doc = installed && text.length >= largeDocument && previous.length === text.length
      ? replaceOwnedDocument(cachedDoc, previous, text) : documentFromText(text);
    const next = state(doc);
    view.setState(next);
    // The string and its immutable document were built together. A foreign
    // replacement has a different identity and still gets read in full.
    cachedDoc = next.doc; cachedText = text; installed = true;
  };
  const start = () => { assertActive(); return view.state.selection.main.from; };
  const end = () => { assertActive(); return view.state.selection.main.to; };
  const select = (from, to) => {
    assertActive();
    const limit = Math.min(Number(to) >>> 0, view.state.doc.length);
    view.dispatch({selection: EditorSelection.single(Math.min(Number(from) >>> 0, limit), limit), scrollIntoView: true});
  };
  const properties = {value: {get: read, set: write}, selectionStart: {get: start}, selectionEnd: {get: end},
    setSelectionRange: {value: select}};
  for (const [name, descriptor] of Object.entries(properties)) Object.defineProperty(input, name, {...descriptor, configurable: true});
  const focus = () => view.focus();
  label.addEventListener('click', focus);
  return {
    dispose() {
      if (!active) return;
      active = false; label.removeEventListener('click', focus);
      for (const [name, descriptor] of Object.entries(properties)) {
        const actual = Object.getOwnPropertyDescriptor(input, name);
        if (actual && actual.get === descriptor.get && actual.value === descriptor.value) Reflect.deleteProperty(input, name);
      }
      // A caller may retain the detached content DOM. CodeMirror's DOM nodes
      // can retain their retired view, so release its complete source/history
      // through the public state API before destroying the native view.
      cachedDoc = null; cachedText = ''; view.setState(EditorState.create()); view.destroy(); host.remove(); view = null; input = null; host = null;
    },
  };
}
