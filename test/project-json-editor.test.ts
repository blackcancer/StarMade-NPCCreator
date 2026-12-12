import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { Text } from '@codemirror/state';
import {EditorView} from '@codemirror/view';
import { installProjectJsonEditor } from '../ui/src/projectJsonEditor.js';

function fixture(supported = true) {
  const browser = new JSDOM('<label id="projectJsonLabel" for="projectJson">Business JSON</label><textarea id="projectJson">initial</textarea>').window;
  if (supported) browser.ResizeObserver = class {} as any;
  const instances = [];
  class View {
    state; contentDOM; destroyed = 0;
    constructor({state,parent}) { this.state=state;this.contentDOM=browser.document.createElement('div');this.contentDOM.tabIndex=0;parent.append(this.contentDOM);instances.push(this); }
    setState(state) { this.state=state; }
    focus() { this.contentDOM.focus(); }
    dispatch(transaction) {
      const update=this.state.update(transaction);this.state=update.state;
      for(const listener of this.state.facet(EditorView.updateListener))listener({docChanged:update.docChanged});
    }
    destroy() { this.destroyed++; }
  }
  return { browser, document: browser.document, View, instances };
}

describe('Complete immutable-document project JSON widget', () => {
  it('preserves the real native textarea on unsupported hosts', () => {
    const {browser,document}=fixture(false),original=document.getElementById('projectJson');
    assert.equal(installProjectJsonEditor(browser,document),null);
    assert.equal(document.getElementById('projectJson'),original);assert.equal((original as HTMLTextAreaElement).value,'initial');
  });
  it('reads the complete current document, preserves unchanged selection and clears replacement history without fake input', () => {
    const {browser,document,View,instances}=fixture(),owner=installProjectJsonEditor(browser,document,View);assert(owner);
    const input=document.getElementById('projectJson') as any,view=instances[0];let events=0;
    input.addEventListener('input',()=>{events++;});
    assert.equal(input.tagName,'DIV');assert.equal(input.value,'initial');assert.equal(input.value,'initial');
    assert.equal(input.getAttribute('role'),'textbox');assert.equal(input.getAttribute('aria-multiline'),'true');
    assert.equal(input.getAttribute('aria-labelledby'),'projectJsonLabel');
    for(const value of ['', 'one\n', '\n\n', 'a\r\nb\rc', '<script>not executed</script>', Array.from({length:1030},(_,index)=>'line '+index).join('\n')]){
      input.value=value;assert.equal(input.value,value.replace(/\r\n?/g,'\n'));
    }
    input.value=null;assert.equal(input.value,'');input.value=42;assert.equal(input.value,'42');
    input.value='unchanged';input.setSelectionRange(3,6);const state=view.state;
    input.value='unchanged';assert.equal(view.state,state);assert.equal(input.selectionStart,3);assert.equal(input.selectionEnd,6);assert.equal(events,0);
    input.setSelectionRange(9,2);assert.equal(input.selectionStart,2);assert.equal(input.selectionEnd,2);
    view.dispatch({changes:{from:0,to:view.state.doc.length,insert:'actual current document'}});
    assert.equal(events,1);assert.equal(input.value,'actual current document');
    document.getElementById('projectJsonLabel').click();assert.equal(document.activeElement,input);
    owner.dispose();owner.dispose();assert.equal(view.destroyed,1);assert.equal(view.state.doc.toString(),'');assert.equal(Object.hasOwn(input,'value'),false);assert.equal(document.querySelector('.project-json-editor'),null);
  });
  it('reuses the exact text of an installed document and reads a foreign replacement in full', () => {
    const { browser, document, View, instances } = fixture();
    const owner = installProjectJsonEditor(browser, document, View);
    assert(owner);
    const input = document.getElementById('projectJson') as HTMLTextAreaElement;
    const view = instances[0];
    const text = 'first\nline é😀\n'.repeat(6000);
    let reads = 0;
    const observe = (doc: Text) => {
      const read = doc.toString;
      Object.defineProperty(doc, 'toString', { value() { reads++; return read.call(doc); } });
    };
    input.value = text;
    observe(view.state.doc);
    assert.equal(input.value, text);
    assert.equal(input.value, text);
    assert.equal(reads, 0);
    const install = view.setState.bind(view);
    view.setState = state => {
      const modified = state.update({ changes: { from: state.doc.length, insert: 'actual replacement' } }).state;
      observe(modified.doc);
      install(modified);
    };
    input.value = text + '\r\nnew';
    assert.equal(input.value, text + '\nnewactual replacement');
    assert.equal(reads, 1);
    view.setState = install;
    owner.dispose();
    assert.equal(view.state.doc.toString(), '');
  });
  it('updates disjoint equal-length ranges of a large owned document and resets the complete editor state', () => {
    const { browser, document, View, instances } = fixture();
    const owner = installProjectJsonEditor(browser, document, View);
    assert.ok(owner);
    const input = document.getElementById('projectJson') as HTMLTextAreaElement, view = instances[0];
    const source = '0123456789 é😀\n'.repeat(80000);
    input.value = source;
    const state = view.state, doc = state.doc as Text;
    const retained = doc.children?.at(-1);
    assert.ok(retained);
    let events = 0;
    input.addEventListener('input', () => { events++; });
    input.setSelectionRange(10, 20);
    const middle = 32 * 1024;
    const changed = '!' + source.slice(1, middle) + 'XX' + source.slice(middle + 2);
    input.value = changed;
    assert.notEqual(view.state, state);
    assert.equal(view.state.doc.toString(), changed);
    assert.equal(input.value, changed);
    assert.equal(input.selectionStart, 0);
    assert.equal(input.selectionEnd, 0);
    assert.equal(events, 0);
    assert.equal(view.state.doc.children?.at(-1), retained, 'the unchanged last native text subtree is reused');

    input.value = 'x'.repeat(source.length);
    assert.equal(view.state.doc.toString(), 'x'.repeat(source.length), 'broad changes take the complete build path');
    input.value = source + '\n';
    assert.equal(view.state.doc.toString(), source + '\n');
    view.dispatch({ changes: { from: 0, to: 1, insert: 'y' } });
    assert.equal(input.value, 'y' + source.slice(1) + '\n');
    input.value = source + '\n';
    assert.equal(view.state.doc.toString(), source + '\n');
    assert.equal(events, 1);
    owner.dispose();
  });
  it('removes only owned API descriptors, retires the listener and refuses stale captured methods', () => {
    const {browser,document,View,instances}=fixture(),owner=installProjectJsonEditor(browser,document,View);assert(owner);
    const input=document.getElementById('projectJson') as any;
    const value=Object.getOwnPropertyDescriptor(input,'value'),start=Object.getOwnPropertyDescriptor(input,'selectionStart'),end=Object.getOwnPropertyDescriptor(input,'selectionEnd'),select=input.setSelectionRange;
    Object.defineProperty(input,'value',{configurable:true,value:'foreign owner'});Reflect.deleteProperty(input,'selectionEnd');
    input.blur();owner.dispose();document.getElementById('projectJsonLabel').click();assert.notEqual(document.activeElement,input);
    assert.equal(input.value,'foreign owner');assert.equal(instances[0].destroyed,1);
    assert.throws(()=>value.get.call(input),/PROJECT_JSON_EDITOR_DISPOSED/);assert.throws(()=>value.set.call(input,'late'),/PROJECT_JSON_EDITOR_DISPOSED/);
    assert.throws(()=>start.get.call(input),/PROJECT_JSON_EDITOR_DISPOSED/);assert.throws(()=>end.get.call(input),/PROJECT_JSON_EDITOR_DISPOSED/);
    assert.throws(()=>select(0,0),/PROJECT_JSON_EDITOR_DISPOSED/);
  });
});
