import assert from 'node:assert/strict';
import { describe, it } from 'mocha';
import { JSDOM } from 'jsdom';
import { highlight } from '../ui/src/highlight.js';
import { renderLuaPreview, retireLuaPreview } from '../ui/src/luaPreview.js';

describe('Complete owned Lua presentation', () => {
  it('matches the unchanged colorizer over edits, boundaries, escapes and deterministic lexical counterexamples', function () {
    this.timeout(30000);
    const dom = new JSDOM('<pre></pre>'), output = dom.window.document.querySelector('pre');
    const reference = dom.window.document.createElement('pre');
    const cases = ['', '--', '--\nx', 'x--comment\nnext', '[[', '[[]]', '[[x]\ny]]', '"', '"x\\"', '"<&>"', 'local x=1',
      'function foo_2(AZaz_09) return 3.4...5 end', 'repeat until until1 _repeat 1end', 'é123',
      'x\0y', 'x\r\ny\rz', '\udbff\udbff', 'x\udc00', 'o\ude42\ude42', 'not and or in do while if then else elseif for', '🙂<&>\t'];
    let seed = 1791505448;
    const chars = [...'fucntiol_re123.[]-"\\<&>\n\t é🙂'];
    for (let index = 0; index < 2000; index++) {
      let code = '';
      for (let n = 0; n < index % 121; n++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; code += chars[seed % chars.length]; }
      cases.push(code);
    }
    for (const code of cases) {
      let parserError;
      try { reference.innerHTML = highlight(code); } catch (error) { parserError = error; }
      if (parserError) assert.throws(() => renderLuaPreview(output, code), { name: parserError.name, message: parserError.message });
      else {
        renderLuaPreview(output, code);
        assert.equal(output.innerHTML, reference.innerHTML, JSON.stringify(code));
        assert.equal(output.textContent, reference.textContent);
      }
    }
    retireLuaPreview(output); retireLuaPreview(output); dom.window.close();
  });

  it('retains unchanged nodes, publishes all text, and reconciles insertions, deletions and changed lexical boundaries', () => {
    const dom = new JSDOM('<pre></pre>'), output = dom.window.document.querySelector('pre');
    const original = 'local first = 1\nreturn "before" .. 2\nend';
    const changed = 'local first = 1\nreturn "after <script>&" .. 2\nend';
    renderLuaPreview(output, original);
    const first = output.firstChild, last = output.lastChild, oldString = output.querySelector('.str');
    renderLuaPreview(output, changed);
    assert.equal(output.firstChild, first); assert.equal(output.lastChild, last);
    assert.notEqual(output.querySelector('.str'), oldString);
    assert.equal(output.textContent, changed); assert.equal(output.querySelector('script'), null);
    const string = output.querySelector('.str'); renderLuaPreview(output, changed);
    assert.equal(output.querySelector('.str'), string);
    const changes = [changed + ' suffix', changed, changed + '\nreturn 3', changed, 'local first = 1\nreturn alpha .. 2\nend', changed];
    for (const code of changes) {
      renderLuaPreview(output, code);
      const reference = dom.window.document.createElement('pre'); reference.innerHTML = highlight(code);
      assert.equal(output.innerHTML, reference.innerHTML); assert.equal(output.textContent, code);
      assert.equal(output.firstChild, first);
    }
    retireLuaPreview(output); dom.window.close();
  });

  it('updates complete large output without retaining a JavaScript list of its DOM nodes', () => {
    const dom = new JSDOM('<pre></pre>'), output = dom.window.document.querySelector('pre');
    const reference = dom.window.document.createElement('pre');
    const suffix = 'local value = 42\n'.repeat(5000);
    const original = 'local first = "before"\n' + suffix;
    const revised = 'local first = "after"\n' + suffix;
    let enumerations = 0;
    const children = Object.getOwnPropertyDescriptor(dom.window.Node.prototype, 'childNodes').get;
    Object.defineProperty(output, 'childNodes', { get() { enumerations++; return children.call(this); } });
    renderLuaPreview(output, original);
    const first = output.firstChild, last = output.lastChild;
    renderLuaPreview(output, revised);
    reference.innerHTML = highlight(revised);
    assert.equal(output.textContent, revised);
    assert.equal(output.innerHTML, reference.innerHTML);
    assert.equal(output.firstChild, first);
    assert.equal(output.lastChild, last);
    assert.equal(enumerations, 0);
    assert.ok(output.childNodes.length > 20000);
    assert.equal(enumerations, 1);
    retireLuaPreview(output); dom.window.close();
  });

  it('shares unchanged lexical rows over single quoted edits and refuses any changed suffix or lexical boundary', () => {
    const dom = new JSDOM('<pre></pre>'), output = dom.window.document.querySelector('pre');
    const reference = dom.window.document.createElement('pre');
    const check = (code) => {
      renderLuaPreview(output, code);
      reference.innerHTML = highlight(code);
      assert.equal(output.innerHTML, reference.innerHTML);
      assert.equal(output.textContent, reference.textContent);
    };
    for (const [first, changes] of [
      ['"short"', ['"a very long 😀 value"', '"x"', '"unterminated', '"short"']],
      ['return "old"; return "tail"', ['return "new \\"quoted\\" <&>"; return "tail"', 'return "x"; return "changed suffix"',
        'return "open; return tail', 'return "x"; return "tail"', 'return "lone \ud800"; return "tail"',
        'return "x"; return "tail"', 'return "a\rb"; return "tail"', 'return "x"; return "tail"']],
      ['return [[bracket]]\nend', ['return [[changed bracket]]\nend', 'return "changed quotes"\nend']],
      ['local v=2\n'.repeat(1600) + 'return "distant"', ['local v=2\n'.repeat(1600) + 'return "changed distant"']],
    ]) {
      retireLuaPreview(output); check(first);
      for (const code of changes) check(code);
    }
    retireLuaPreview(output); dom.window.close();
  });

  it('keeps full highlighted output and unchanged groups through edits, boundaries and fallback', () => {
    const dom = new JSDOM('<pre id="luaOutput"></pre>'), output = dom.window.document.querySelector('pre');
    dom.window.CSS = { supports: () => true };
    const reference = dom.window.document.createElement('pre');
    const plainLines = '\n'.repeat(260);
    const base = 'local first = "one"\n' + plainLines + 'local long = [[' + 'a'.repeat(128 * 1024) + '\nlong]]\n'
      + 'local middle = "second"\n' + plainLines + 'local last = "third"\n' + plainLines;
    const check = (code, grouped) => {
      renderLuaPreview(output, code);
      reference.innerHTML = highlight(code);
      const groups = [...output.querySelectorAll('.lua-layout-group')];
      assert.equal(groups.length > 0, grouped);
      assert.equal(output.textContent, reference.textContent);
      assert.equal(grouped ? groups.map(group => group.innerHTML).join('') : output.innerHTML, reference.innerHTML);
      return groups;
    };
    const original = check(base, true);
    const firstEdit = base.replace('"one"', '"x\nlonger"');
    const after = check(firstEdit, true);
    assert.deepEqual(after, original);
    const lastEdit = firstEdit.replace('"third"', '"third updated"');
    assert.deepEqual(check(lastEdit, true), original);
    const multi = lastEdit.replace('local middle', 'local middle_again').replace('"third updated"', '"new value"');
    const afterMulti = check(multi, true);
    assert.equal(afterMulti[0], original[0]);
    assert.equal(afterMulti.at(-1), original.at(-1));
    assert.ok(afterMulti.some((group, index) => group !== original[index]));
    check(multi + 'return 99', true);
    afterMulti[0].append('foreign'); check(multi, true);
    check(multi.replace('"new value"', '"with\rCR"'), false);
    check(base, true); check('return "short"', false);
    dom.window.CSS.supports = () => false; check(base, false);
    dom.window.CSS.supports = () => true; check(firstEdit, true);
    dom.window.CSS.supports = () => false; check(firstEdit.replace('"x\nlonger"', '"lower"'), false);
    retireLuaPreview(output); dom.window.close();
  });

  it('rejects foreign synchronous and delivered DOM mutations, including an unchanged source', async () => {
    const dom = new JSDOM('<pre></pre>'), output = dom.window.document.querySelector('pre');
    const code = 'return "safe"'; renderLuaPreview(output, code);
    const keyword = output.firstChild;
    output.dataset.previewState = 'pending'; renderLuaPreview(output, code);
    assert.equal(output.firstChild, keyword);
    output.dataset.previewState = 'current'; await Promise.resolve(); renderLuaPreview(output, code);
    assert.equal(output.firstChild, keyword);
    output.className = 'foreign'; renderLuaPreview(output, code);
    assert.notEqual(output.firstChild, keyword);
    output.querySelector('.str').textContent = 'foreign'; renderLuaPreview(output, code);
    assert.equal(output.textContent, code);
    output.firstChild.className = 'foreign'; await Promise.resolve(); renderLuaPreview(output, code);
    assert.equal(output.firstChild.className, 'kw');
    output.replaceChildren(dom.window.document.createElement('script')); renderLuaPreview(output, code + '\nend');
    assert.equal(output.querySelector('script'), null); assert.equal(output.textContent, code + '\nend');
    retireLuaPreview(output); dom.window.close();
  });

  it('keeps the parser fallback exact when observation is absent or parser normalization applies', () => {
    const dom = new JSDOM('<pre></pre>'), output = dom.window.document.querySelector('pre');
    renderLuaPreview(output, 'return 1');
    const Observer = dom.window.MutationObserver; dom.window.MutationObserver = undefined;
    for (const code of ['return 2', 'return 2', '']) {
      renderLuaPreview(output, code); const reference = dom.window.document.createElement('pre'); reference.innerHTML = highlight(code);
      assert.equal(output.innerHTML, reference.innerHTML);
    }
    dom.window.MutationObserver = Observer;
    renderLuaPreview(output, 'return 1'); renderLuaPreview(output, 'return "x\r\ny\0"');
    const reference = dom.window.document.createElement('pre'); reference.innerHTML = highlight('return "x\r\ny\0"');
    assert.equal(output.innerHTML, reference.innerHTML);
    renderLuaPreview(output, 'return 1'); assert.equal(output.textContent, 'return 1');
    retireLuaPreview(output); dom.window.close();
  });

  it('retires before failed incremental publication and can subsequently rebuild a complete view', () => {
    const dom = new JSDOM('<pre></pre>'), output = dom.window.document.querySelector('pre');
    renderLuaPreview(output, 'local first = 1\nreturn "before"\nend');
    const insert = output.insertBefore;
    output.insertBefore = () => { throw new Error('HOST_PUBLICATION_FAILED'); };
    assert.throws(() => renderLuaPreview(output, 'local first = 1\nreturn "after"\nend'), /HOST_PUBLICATION_FAILED/);
    output.insertBefore = insert;
    renderLuaPreview(output, 'return "rebuilt"'); assert.equal(output.textContent, 'return "rebuilt"');
    retireLuaPreview(output); output.textContent = 'foreign after disposal';
    renderLuaPreview(output, 'return "rebuilt"'); assert.equal(output.textContent, 'return "rebuilt"');
    retireLuaPreview(output); dom.window.close();
  });
});
