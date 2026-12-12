/** Complete option DOM parity, batch-local templates and detached-control isolation. */
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createCreationOptions } from '../ui/src/authoringOptions.js';
import { authoringMessage as message } from '../ui/src/authoringMessages.js';

describe('Creation option batches', () => {
  it('preserves every ordered value and native text without sharing live option nodes', () => {
    const dom = new JSDOM('<body></body>'), document = dom.window.document;
    try {
      const append = createCreationOptions(document);
      const choices = [['x', '<script>&"\r\n\0'], ['y', '日本語 🙂'], ['x', 'Duplicate']];
      for (const selected of ['', 'x', 'missing', 'missing']) {
        const control = document.createElement('select'), expected = document.createElement('select');
        const values = [['', '—'], ...choices];
        if (!values.some(([id]) => id === selected)) values.push([selected, message('unresolved')]);
        for (const [id, name] of values) {
          const option = document.createElement('option'); option.textContent = name + ' [' + id + ']'; option.value = id; expected.append(option);
        }
        append(control, choices, selected);
        assert.equal(control.outerHTML, expected.outerHTML);
        assert.deepEqual([...control.options].map(option => [option.value, option.textContent]), values.map(([id, name]) => [id, name + ' [' + id + ']']));
        assert.equal(control.querySelector('script'), null);
        control.options[0].textContent = 'Foreign mutation'; control.options[1].value = 'poison';
      }
      const changed = document.createElement('select'); append(changed, [['x', 'New label']], 'x');
      assert.deepEqual([...changed.options].map(option => option.textContent), ['— []', 'New label [x]']);
      append.clear();
      const fresh = document.createElement('select'); append(fresh, [['x', 'New label']], 'x');
      assert.equal(fresh.outerHTML, changed.outerHTML); assert.notEqual(fresh.options[1], changed.options[1]);
      const other = createCreationOptions(document), empty = document.createElement('select'); other(empty, [], '');
      assert.equal(empty.outerHTML, '<select><option value="">— []</option></select>');
    } finally { dom.window.close(); }
  });
});
