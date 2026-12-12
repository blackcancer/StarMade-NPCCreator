/**
 * First-party regression for the test runner's serialization dependency.
 * Maintainer advisory: https://github.com/yahoo/serialize-javascript/security/advisories/GHSA-gfhx-hw2g-v5hg
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const serialize = require('serialize-javascript');

describe('Test runner serialization boundary', () => {
  it('locks and installs the patched dependency without adding a runtime provider', () => {
    const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
    const entry = lock.packages['node_modules/serialize-javascript'];
    assert.equal(entry.version, '7.1.5');
    assert.equal(entry.dev, true);
    assert.equal(require('serialize-javascript/package.json').version, entry.version);
    assert.equal(require('mocha/package.json').version, '12.0.2');
  });

  it('cannot turn serialized function source into HTML outside its script element', () => {
    // A fixed, local syntax fixture creates a function object; its body is never
    // called. JSDOM parses HTML with script execution disabled by default.
    const source = 'function boundary(value){ return value</script=+/ + \'</script><img id="serialization-leak" src="x">\' }';
    const value = Function('return ' + source)();
    const serialized = serialize({ callback: value });
    const dom = new JSDOM('<!doctype html><script>window.state = ' + serialized + '</script><p id="after">After</p>');
    try {
      assert.equal(dom.window.document.querySelectorAll('#serialization-leak').length, 0);
      assert.equal(dom.window.document.querySelectorAll('script').length, 1);
      assert.equal(dom.window.document.getElementById('after').textContent, 'After');
      assert.ok(dom.window.document.querySelector('script').textContent.endsWith('}'));
    } finally { dom.window.close(); }
  });
});
