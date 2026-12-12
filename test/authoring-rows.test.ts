import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createAuthoringRows } from '../ui/src/authoringRows.js';

describe('Owned complete authoring row rendering', () => {
  const opened: JSDOM[] = [];
  afterEach(() => { for (const dom of opened.splice(0)) dom.window.close(); });
  function setup() {
    const dom = new JSDOM('<div id="one"></div><div id="two"></div>'); opened.push(dom);
    const document = dom.window.document, rows = createAuthoringRows(); let builds = 0;
    const build = model => {
      if (model.fail) throw new Error('row build refused');
      builds++; const node = document.createElement('li'), button = document.createElement('button');
      button.dataset.entityId = model.key; button.textContent = model.label; node.append(button);
      return { node, targets: new Map([[model.key, button]]) };
    };
    return { rows, build, document, one: document.getElementById('one'), two: document.getElementById('two'), builds: () => builds };
  }
  it('updates only changed complete descriptors, reorders owned rows and removes retired rows without dropping data', () => {
    const t = setup(), a = { key: 'a', label: 'A' }, b = { key: 'b', label: 'B' }, c = { key: 'c', label: 'C' };
    const first = t.rows.render(t.one, 'owner', [a, b, c], t.build), original = [...t.one.childNodes];
    assert.equal(first.changed, true); assert.equal(first.targets.size, 3); assert.equal(t.builds(), 3);
    first.targets.clear(); assert.equal(t.rows.render(t.one, 'owner', [a, b, c], t.build).targets.size, 3);
    assert.equal(t.rows.render(t.one, 'owner', [a, b, c], t.build).changed, false); assert.equal(t.builds(), 3);
    a.label = 'Changed A'; t.rows.render(t.one, 'owner', [a, b, c], t.build);
    const changed = t.one.firstChild; assert.notEqual(changed, original[0]); assert.equal(t.one.childNodes[1], original[1]); assert.equal(t.builds(), 4);
    t.rows.render(t.one, 'owner', [c, a, b], t.build);
    assert.deepEqual([...t.one.childNodes], [original[2], changed, original[1]]); assert.equal(t.builds(), 4);
    t.rows.render(t.one, 'owner', [a, b], t.build); assert.deepEqual([...t.one.childNodes], [changed, original[1]]);
    t.rows.render(t.one, 'owner', [a, b, { key: 'd', label: 'D' }], t.build); assert.equal(t.one.childNodes.length, 3); assert.equal(t.builds(), 5);
    t.rows.render(t.one, 'owner', [a], t.build); assert.equal(t.one.firstChild, changed); assert.equal(t.one.childNodes.length, 1);
    assert.equal(t.rows.render(t.one, 'owner', [], t.build).changed, true); assert.equal(t.one.childNodes.length, 0);
    assert.equal(t.rows.render(t.one, 'owner', [], t.build).changed, false);
  });
  it('preserves duplicate occurrences and arbitrary keys, with first DOM occurrence owning focus', () => {
    const t = setup(), key = 'quote" ] __proto__', a = { key, label: 'First' }, b = { key, label: 'Second' };
    const first = t.rows.render(t.one, 'same', [a, b], t.build);
    assert.equal(t.one.childNodes.length, 2); assert.equal(first.targets.get(key), t.one.firstChild.firstChild);
    assert.equal(t.rows.render(t.one, 'same', [a, b], t.build).changed, false); assert.equal(t.builds(), 2);
    t.rows.render(t.one, 'same', [b, a], t.build); assert.equal(t.one.textContent, 'SecondFirst'); assert.equal(t.one.childNodes.length, 2);
  });
  it('never reuses foreign containers/owners or detached rows, and repairs unowned or reordered DOM', () => {
    const t = setup(), models = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }];
    t.rows.render(t.one, 'first', models, t.build); const first = t.one.firstChild;
    t.rows.render(t.one, 'second', models, t.build); assert.notEqual(t.one.firstChild, first);
    const second = t.one.firstChild;
    t.rows.render(t.two, 'second', models, t.build); assert.notEqual(t.two.firstChild, second); assert.equal(second.parentNode, t.one);
    t.rows.render(t.one, 'second', models, t.build); const detached = t.one.firstChild; detached.remove();
    t.rows.render(t.one, 'second', models, t.build); assert.notEqual(t.one.firstChild, detached); assert.equal(t.one.textContent, 'AB');
    const current = [...t.one.childNodes], foreign = t.document.createElement('p'); foreign.textContent = 'foreign'; t.one.prepend(foreign);
    t.rows.render(t.one, 'second', models, t.build); assert.deepEqual([...t.one.childNodes], current); assert.equal(foreign.parentNode, null);
    t.one.append(t.one.firstChild); t.rows.render(t.one, 'second', models, t.build); assert.deepEqual([...t.one.childNodes], current);
  });
  it('does not acknowledge a partially rendered failed batch as the next cache authority', () => {
    const t = setup(), a = { key: 'a', label: 'A' }, b = { key: 'b', label: 'B' };
    t.rows.render(t.one, 'owner', [a, b], t.build);
    const originalB = t.one.lastChild;
    assert.throws(() => t.rows.render(t.one, 'owner', [{ ...a, label: 'Changed' }, { ...b, fail: true }], t.build), /row build refused/);
    const partial = t.one.firstChild;
    t.rows.render(t.one, 'owner', [{ ...a, label: 'Changed' }, b], t.build);
    assert.notEqual(t.one.firstChild, partial); assert.equal(t.one.lastChild, originalB); assert.equal(t.one.textContent, 'ChangedB');
  });

  it('prepares every detached row in paced chunks, owns models before a yield and publishes only the complete current batch', async () => {
    const t = setup(), old = { key: 'old', label: 'Old' };
    t.rows.render(t.one, 'old owner', [old], t.build); const original = t.one.firstChild;
    const models = Array.from({ length: 130 }, (_, i) => ({ key: String(i), label: 'Row ' + i }));
    let yields = 0, checks = 0;
    const commit = await t.rows.prepare(t.one, 'new owner', models, t.build, {
      current: () => { checks++; return true; }, yieldTask: async () => {
        yields++; assert.equal(t.one.firstChild, original); assert.equal(t.one.childNodes.length, 1);
        models[129].label = 'Caller mutation';
      },
    });
    assert.equal(yields, 2); assert.equal(t.one.firstChild, original);
    assert.equal(checks, 4, 'Read the full project before and after preparation and after each host yield');
    const published = commit(); assert.equal(published.changed, true);
    assert.equal(t.one.childNodes.length, 130); assert.equal(t.one.lastChild.textContent, 'Row 129');
    assert.equal(published.targets.size, 130); assert.equal(commit(), null);
    assert.equal(checks, 5, 'Check the full project again before the only publication');
  });

  it('cannot publish refused, superseded, cancelled or failed preparations over current rows', async () => {
    const t = setup(), models = Array.from({ length: 65 }, (_, i) => ({ key: String(i), label: 'Row ' + i }));
    t.rows.render(t.one, 'owner', [{ key: 'old', label: 'Old' }], t.build);
    const original = t.one.firstChild;
    assert.equal(await t.rows.prepare(t.one, 'owner', models, t.build, { current: () => false, yieldTask: assert.fail }), null);
    let active = true;
    assert.equal(await t.rows.prepare(t.one, 'owner', models, t.build, { current: () => active, yieldTask: async () => { active = false; } }), null);
    assert.equal(t.one.firstChild, original);
    const cancelled = await t.rows.prepare(t.one, 'owner', [], t.build, { current: () => true, yieldTask: assert.fail });
    t.rows.cancel(); assert.equal(cancelled(), null); assert.equal(t.one.firstChild, original);
    const superseded = await t.rows.prepare(t.one, 'owner', [], t.build, { current: () => true, yieldTask: assert.fail });
    t.rows.render(t.one, 'owner', [{ key: 'new', label: 'New' }], t.build);
    assert.equal(superseded(), null); assert.equal(t.one.textContent, 'New');
    await assert.rejects(t.rows.prepare(t.one, 'owner', [{ key: 'bad', label: 'Bad', fail: true }], t.build,
      { current: () => true, yieldTask: assert.fail }), /row build refused/);
    assert.equal(t.one.textContent, 'New');
    active = true;
    const retiredDuringBuild = await t.rows.prepare(t.one, 'owner', [{ key: 'last', label: 'Last' }], model => {
      const row = t.build(model); active = false; return row;
    }, { current: () => active, yieldTask: assert.fail });
    assert.equal(retiredDuringBuild, null); assert.equal(t.one.textContent, 'New');
    const builds = t.builds();
    const cancelledDuringBuild = await t.rows.prepare(t.one, 'another owner', models, model => {
      const row = t.build(model); t.rows.cancel(); return row;
    }, { current: () => true, yieldTask: assert.fail });
    assert.equal(cancelledDuringBuild, null); assert.equal(t.builds(), builds + 1);
    assert.equal(t.one.textContent, 'New');
  });

  it('keeps occurrence identities, repairs detached owned rows and refuses a lost external owner at commit', async () => {
    const t = setup(), models = [{ key: 'duplicate', label: 'First' }, { key: 'duplicate', label: 'Second' }];
    t.rows.render(t.one, 'owner', models, t.build); const original = [...t.one.childNodes];
    let active = true;
    const prepare = () => t.rows.prepare(t.one, 'owner', models, t.build, { current: () => active, yieldTask: assert.fail });
    const unchanged = await prepare(); assert.equal(unchanged().changed, false); assert.deepEqual([...t.one.childNodes], original);
    const detached = await prepare(); original[0].remove();
    const result = detached(); assert.equal(result.changed, true); assert.equal(t.one.textContent, 'FirstSecond');
    assert.equal(result.targets.get('duplicate'), t.one.firstChild.firstChild);
    const lost = await prepare(); active = false; assert.equal(lost(), null);
    assert.equal(t.one.textContent, 'FirstSecond');
  });

  it('publishes a fully prepared descriptor plan without serializing again, while still repairing actual detached and foreign DOM', async () => {
    const t = setup(), models = Array.from({ length: 130 }, (_, i) => ({ key: String(i), label: 'Row ' + i }));
    t.rows.render(t.one, 'owner', models, t.build);
    const original = [...t.one.childNodes];
    models[64].label = 'Changed complete descriptor';
    const commit = await t.rows.prepare(t.one, 'owner', models, t.build, { current: () => true, yieldTask: async () => {} });
    original[0].remove();
    const foreign = t.document.createElement('p'); foreign.textContent = 'Unowned'; t.one.prepend(foreign);
    t.one.append(original[1]);
    models[129].label = 'Caller mutation after preparation';
    const stringify = JSON.stringify, refusal = new Error('Commit must use the already-owned complete plan');
    JSON.stringify = () => { throw refusal; };
    try {
      const result = commit();
      assert.equal(result.changed, true); assert.equal(result.targets.size, 130);
      assert.equal(t.one.childNodes.length, 130); assert.equal(t.one.firstChild.textContent, 'Row 0');
      assert.notEqual(t.one.firstChild, original[0]); assert.equal(t.one.childNodes[1], original[1]);
      assert.equal(t.one.childNodes[64].textContent, 'Changed complete descriptor');
      assert.equal(t.one.lastChild.textContent, 'Row 129'); assert.equal(foreign.parentNode, null);
      assert.equal(commit(), null);
      assert.throws(() => JSON.stringify(models), error => error === refusal, 'The negative serialization port is actually armed');
    } finally { JSON.stringify = stringify; }
    assert.equal(t.builds(), 132, 'Only the changed descriptor and the actually detached row are built');
    const empty = await t.rows.prepare(t.one, 'owner', [], t.build, { current: () => true, yieldTask: assert.fail });
    assert.equal(empty().changed, true); assert.equal(t.one.childNodes.length, 0);
  });

  it('does not expose the private complete plan to retained DOM-builder descriptors across a host yield', async () => {
    const t = setup(), models = Array.from({ length: 65 }, (_, i) => ({ key: String(i), label: 'Row ' + i, nested: { value: i } }));
    const retained = [];
    const commit = await t.rows.prepare(t.one, 'owner', models, (model, key) => {
      retained.push(model); return t.build(model, key);
    }, { current: () => true, yieldTask: async () => {
      retained[0].label = 'Foreign builder label'; retained[0].nested.value = -1;
    } });
    retained[64].label = 'Late foreign builder label';
    assert.equal(commit().changed, true); assert.equal(t.one.firstChild.textContent, 'Row 0');
    assert.equal(t.one.lastChild.textContent, 'Row 64');
    assert.equal(t.rows.render(t.one, 'owner', models, t.build).changed, false);
    assert.equal(t.builds(), 65, 'Retained builder arguments cannot change the admitted row descriptors');
  });
});
