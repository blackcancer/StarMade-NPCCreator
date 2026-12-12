import assert from 'node:assert/strict';
import { describe, it } from 'mocha';
import { createEditorScheduling, createProjectViewScheduling, isSemanticBlocklyEvent } from '../ui/src/editorScheduling.js';

describe('Coalesced editor revisions', () => {
  const setup = () => {
    const frames = [], rendered = [], errors = [], requests = [];
    let captures = 0, invalidations = 0, cancels = 0;
    const handlers = {
      schedule: callback => frames.push(callback), capture: () => { captures++; },
      prepare: () => Object.freeze({ project: 'immutable snapshot' }),
      compile: (snapshot, revision) => new Promise((resolve, reject) => requests.push({ snapshot, revision, resolve, reject })),
      render: result => rendered.push(result), failure: error => errors.push(error),
      invalidate: () => { invalidations++; }, cancel: () => { cancels++; },
    };
    const work = createEditorScheduling(handlers);
    return { handlers, work, frames, rendered, errors, requests, counts: () => ({ captures, invalidations, cancels }) };
  };
  it('joins owned complete preparation before compiling a freshly read current snapshot', async () => {
    const test = setup(); let context, fresh = 'before host task';
    test.handlers.prepare = () => assert.fail('Async preparation must own the complete read');
    assert.throws(test.handlers.prepare, /Async preparation must own the complete read/);
    test.handlers.prepareAsync = async owner => {
      context = owner; await owner.yieldTask();
      return Object.freeze({ project: fresh });
    };
    const work = createEditorScheduling(test.handlers);
    work.request(); const done = work.flush(); test.frames.shift();
    assert.equal(context.current(), true); assert.equal(test.requests.length, 0);
    assert.equal(work.status().pending, true); fresh = 'fresh after actual host task';
    test.frames.shift()(); await new Promise(setImmediate);
    assert.equal(test.requests.length, 1); assert.equal(test.requests[0].snapshot.project, fresh);
    assert.equal(Object.isFrozen(test.requests[0].snapshot), true);
    test.requests[0].resolve({ lua: 'complete current preview' });
    assert.equal(await done, true); assert.equal(work.status().pending, false);
    assert.deepEqual(test.rendered, [{ lua: 'complete current preview' }]); work.dispose();
  });

  it('refuses obsolete, empty or failed async preparation without compiling or reviving old authority', async () => {
    for (const mode of ['supersede', 'dispose', 'suspend', 'reentrant', 'empty', 'refusal', 'late-refusal', 'scheduler', 'sync-refusal', 'sync-stale-refusal']) {
      const test = setup(), refused = new Error('Preparation refused ' + mode); let context, work;
      test.handlers.prepareAsync = owner => {
        context = owner;
        if (mode === 'sync-stale-refusal') work.request();
        if (mode === 'sync-refusal' || mode === 'sync-stale-refusal') throw refused;
        return (async () => {
          await owner.yieldTask();
          if (mode === 'refusal' || mode === 'late-refusal') throw refused;
          if (mode === 'reentrant') work.request();
          return mode === 'empty' ? null : { project: 'never compile this snapshot' };
        })();
      };
      if (mode === 'scheduler') test.handlers.schedulePublication = () => { throw refused; };
      work = createEditorScheduling(test.handlers);
      work.request(); const done = work.flush(); test.frames.shift();
      if (mode === 'supersede' || mode === 'late-refusal') work.request();
      if (mode === 'dispose') work.dispose();
      if (mode === 'suspend') work.suspend();
      if (test.frames.length && mode !== 'sync-stale-refusal') test.frames.shift()();
      assert.equal(await done, false, mode);
      assert.equal(test.requests.length, 0, mode); assert.deepEqual(test.rendered, [], mode);
      const failed = ['refusal', 'scheduler', 'sync-refusal'].includes(mode);
      assert.deepEqual(test.errors, failed ? [refused] : [], mode);
      work.dispose(); assert.equal(context.current(), false, mode);
    }
  });
  it('joins paced preview publication and refuses superseded or retired render owners', async () => {
    const test = setup(); let owner, release;
    test.handlers.render = (result, context) => {
      owner = context;
      return new Promise(resolve => { release = () => { if (context.current()) test.rendered.push(result); resolve(); }; });
    };
    const work = createEditorScheduling(test.handlers);
    work.request(); const first = work.flush(); test.requests[0].resolve({ lua: 'old' }); await Promise.resolve();
    assert.equal(owner.current(), true); assert.equal(work.status().pending, true);
    work.request(); assert.equal(owner.current(), false); release(); assert.equal(await first, false);
    const next = work.flush(); test.requests[1].resolve({ lua: 'current' }); await Promise.resolve();
    release(); assert.equal(await next, true); assert.deepEqual(test.rendered, [{ lua: 'current' }]);
    work.request(); const closed = work.flush(); test.requests[2].resolve({ lua: 'retired' }); await Promise.resolve();
    work.dispose(); assert.equal(owner.current(), false); release(); assert.equal(await closed, false);
  });

  it('owns render tasks through dead-scheduler retirement and handles current async render refusal', async () => {
    const test = setup(), cancelled = []; let context;
    test.handlers.schedulePublication = callback => { test.frames.push(callback); return 73; };
    test.handlers.cancelPublication = handle => cancelled.push(handle);
    test.handlers.render = async (result, owner) => {
      context = owner; await owner.yieldTask();
      if (owner.current()) test.rendered.push(result);
    };
    const work = createEditorScheduling(test.handlers);
    work.request(); const success = work.flush(); test.frames.shift();
    test.requests[0].resolve({ lua: 'complete' }); await Promise.resolve();
    test.frames.shift()(); assert.equal(await success, true); assert.equal(work.status().pending, false);
    work.request(); const closed = work.flush(); test.frames.shift();
    test.requests[1].resolve({ lua: 'never published' }); await Promise.resolve();
    work.dispose(); assert.equal(await closed, false); assert.deepEqual(cancelled, [73]);
    await context.yieldTask(); assert.equal(context.current(), false);
    assert.deepEqual(test.rendered, [{ lua: 'complete' }]);
    test.handlers.render = async () => { throw new Error('Async render refused'); };
    const failure = createEditorScheduling(test.handlers); failure.request();
    const refused = failure.flush(); test.requests[2].resolve({ lua: 'blocked' });
    assert.equal(await refused, false); assert.equal(test.errors.at(-1).message, 'Async render refused');
  });
  it('withdraws cached-page publication authority, releases default tasks and resumes with a fresh owner', async () => {
    const test = setup(); let context;
    test.handlers.render = async (result, owner) => { context = owner; await owner.yieldTask(); if (owner.current()) test.rendered.push(result); };
    const work = createEditorScheduling(test.handlers);
    work.request(); const old = test.frames.shift()(); test.requests[0].resolve({ lua: 'cached old result' });
    await Promise.resolve(); assert.equal(context.current(), true);
    work.suspend(); assert.equal(context.current(), false); assert.equal(await old, false);
    const retired = context; test.frames.shift()(); // An already-queued native callback cannot revive it.
    await retired.yieldTask(); assert.equal(test.rendered.length, 0);
    work.changed(); const resumed = test.frames.shift()(); test.requests[1].resolve({ lua: 'restored current result' });
    await Promise.resolve(); assert.notEqual(context, retired); assert.equal(context.current(), true);
    test.frames.shift()(); assert.equal(await resumed, true);
    assert.deepEqual(test.rendered, [{ lua: 'restored current result' }]);
    work.dispose(); work.suspend(); assert.equal(context.current(), false);
  });
  it('ignores ordinary UI events but retains connection moves even when their wrapper calls them UI-only', () => {
    for (const event of [undefined, {}, { isUiEvent: false }, { type: 'change', isUiEvent: false },
      { type: 'move', isUiEvent: true, oldParentId: 'first', newParentId: 'next' },
      { type: 'move', isUiEvent: true, oldInputName: 'FIRST', newInputName: 'NEXT' }]) assert.equal(isSemanticBlocklyEvent(event), true);
    for (const event of [{ isUiEvent: true }, { type: 'selected', isUiEvent: true },
      { type: 'move', isUiEvent: true, oldParentId: null, newParentId: null }]) assert.equal(isSemanticBlocklyEvent(event), false);
    assert.equal(isSemanticBlocklyEvent({ type: 'custom', isUiEvent: true, oldParentId: 'a', newParentId: 'b' }, 'custom'), true);
  });
  it('captures the completed edit once, uses the latest revision and leaves selection/navigation untouched', async () => {
    const test = setup(); assert.equal(await test.work.flush(), false); test.work.capture();
    test.work.changed({ isUiEvent: true }); assert.equal(test.frames.length, 0);
    test.work.changed(); test.work.changed({ type: 'change' }); test.work.changed({ type: 'move', oldParentId: 'a', newParentId: 'b', isUiEvent: true });
    assert.equal(test.frames.length, 1); assert.deepEqual(test.work.status(), { revision: 3, completed: 0, pending: true });
    const pending = test.frames.shift()(); assert.equal(test.counts().captures, 1); assert.equal(test.requests[0].revision, 3);
    assert.ok(Object.isFrozen(test.requests[0].snapshot)); test.requests[0].resolve({ lua: 'latest' }); assert.equal(await pending, true);
    assert.deepEqual(test.rendered, [{ lua: 'latest' }]); assert.equal(test.work.status().pending, false);
    test.work.changed({ isUiEvent: true }); assert.equal(test.frames.length, 0);
    test.work.dispose(); test.work.request(); assert.equal(await test.work.flush(), true);
  });
  it('cannot publish a stale success, failure or explicit cancelled result over a newer selection', async () => {
    const test = setup();
    test.work.request(); const first = test.work.flush(); test.work.request(); const second = test.work.flush();
    test.requests[1].resolve({ lua: 'new selection' }); assert.equal(await second, true);
    test.requests[0].resolve({ lua: 'old selection' }); assert.equal(await first, false);
    test.work.changed(); const oldFailure = test.work.flush(); test.work.request();
    test.requests[2].reject(new Error('Stale error')); assert.equal(await oldFailure, false); assert.deepEqual(test.errors, []);
    const cancelled = test.work.flush(); test.requests[3].resolve(null); assert.equal(await cancelled, false);
    test.work.request(); const disposed = test.work.flush(); test.work.dispose(); test.requests[4].resolve({ lua: 'late' });
    assert.equal(await disposed, false); assert.deepEqual(test.rendered, [{ lua: 'new selection' }]);
  });
  it('renders current failures without qualifying stale data and propagates synchronous capture failures', async () => {
    const test = setup(); test.work.changed(); test.work.capture(); test.work.capture(); assert.equal(test.counts().captures, 1);
    const pending = test.work.flush(); test.requests[0].reject(new Error('Current compilation failure')); assert.equal(await pending, false);
    assert.equal(test.errors[0].message, 'Current compilation failure'); assert.equal(test.work.status().pending, false);
    test.handlers.capture = () => { throw new Error('Captured refusal'); };
    const refused = createEditorScheduling(test.handlers); refused.changed(); assert.equal(await refused.flush(), false);
    assert.equal(test.errors.at(-1).message, 'Captured refusal');
    const late = setup(); late.work.request(); const error = late.work.flush(); late.work.dispose();
    late.requests[0].reject(new Error('Closed page')); assert.equal(await error, false); assert.deepEqual(late.errors, []);
  });
  it('awaits asynchronous business capture and cannot prepare an obsolete snapshot', async () => {
    const test = setup(), captures = [];
    test.handlers.capture = () => new Promise((resolve, reject) => captures.push({ resolve, reject }));
    const work = createEditorScheduling(test.handlers);
    work.changed(); const old = work.flush();
    assert.equal(test.requests.length, 0, 'preview cannot precede business admission');
    work.changed(); const current = work.flush();
    captures[0].resolve(); assert.equal(await old, false); assert.equal(test.requests.length, 0);
    captures[1].resolve(); await Promise.resolve();
    test.requests[0].resolve({ lua: 'admitted current snapshot' }); assert.equal(await current, true);
    work.changed(); const failure = work.flush();
    captures[2].reject(new Error('Async capture refused')); assert.equal(await failure, false);
    assert.equal(test.errors.at(-1).message, 'Async capture refused');
    work.changed(); const late = work.flush(); work.dispose();
    captures[3].reject(new Error('Obsolete capture')); assert.equal(await late, false);
    assert.equal(test.errors.length, 1);
  });
  it('flushes authoritative exports synchronously while cancelling a pending capture', async () => {
    const test = setup(); let resolve, immediate = 0;
    test.handlers.capture = () => new Promise(done => { resolve = done; });
    test.handlers.captureNow = () => { immediate++; };
    const work = createEditorScheduling(test.handlers);
    work.changed(); const old = work.flush(); work.capture();
    assert.equal(immediate, 1); assert.equal(test.counts().cancels, 1);
    resolve(); assert.equal(await old, false); assert.equal(test.requests.length, 0);
    const current = work.flush(); test.requests[0].resolve({ lua: 'synchronously admitted export' });
    assert.equal(await current, true);
    test.handlers.capture = () => ({ supported: true });
    const synchronous = createEditorScheduling(test.handlers); synchronous.changed();
    const next = synchronous.flush(); test.requests[1].resolve({ lua: 'synchronous fallback' }); assert.equal(await next, true);
  });
  it('does not prepare cancelled captures or successful captures returned after disposal', async () => {
    const test = setup(), captures = [];
    test.handlers.capture = () => new Promise(resolve => captures.push(resolve));
    const work = createEditorScheduling(test.handlers);
    work.changed(); const cancelled = work.flush(); captures[0](null); assert.equal(await cancelled, false);
    work.changed(); const closed = work.flush(); work.dispose(); work.capture(); captures[1]({ supported: true });
    assert.equal(await closed, false); assert.deepEqual(test.requests, []); assert.deepEqual(test.rendered, []);
  });
});

describe('Complete paced project views', () => {
  it('supplies live stage ownership and cancellable host-task pacing through retirement', async () => {
    const tasks = [], stages = []; let view;
    view = createProjectViewScheduling({ schedule: callback => tasks.push(callback),
      stages: [async context => { stages.push(context); await context.yieldTask(); }] });
    const done = view.refresh(); tasks.shift()(); await Promise.resolve();
    assert.equal(stages[0].current(), true); assert.equal(tasks.length, 1);
    view.invalidate(); assert.equal(stages[0].current(), false);
    view.dispose(); assert.equal(stages[0].current(), false); assert.equal(await done, false);
  });
  it('retires queued stages without requiring a dead scheduler to wake them', async () => {
    const tasks = new Map(), cancelled = [], rendered = [];
    const view = createProjectViewScheduling({ schedule: callback => { tasks.set(42, callback); return 42; },
      cancel: handle => { cancelled.push(handle); tasks.delete(handle); }, stages: [() => rendered.push('complete')] });
    const positive = view.refresh(); assert.equal(tasks.size, 1);
    const callback = tasks.get(42); tasks.delete(42); callback();
    assert.equal(await positive, true); assert.deepEqual(rendered, ['complete']);
    assert.deepEqual(cancelled, []);
    const work = view.refresh(); assert.equal(tasks.size, 1);
    await view.dispose(); assert.equal(await work, false);
    assert.deepEqual(cancelled, [42]); assert.equal(tasks.size, 0); assert.deepEqual(rendered, ['complete']);
  });
  it('awaits every complete stage with a browser task between stages', async () => {
    const tasks = [], rendered = [];
    const view = createProjectViewScheduling({ schedule: callback => tasks.push(callback),
      stages: [() => rendered.push('authoring'), () => rendered.push('simulation'), () => rendered.push('catalog'), () => rendered.push('texts')] });
    assert.equal(view.pending(), true);
    const done = view.flush(); assert.equal(view.flush(), done); assert.deepEqual(rendered, []);
    for (const expected of ['authoring', 'simulation', 'catalog', 'texts']) {
      tasks.shift()(); await Promise.resolve(); await Promise.resolve();
      assert.equal(rendered.at(-1), expected);
    }
    assert.equal(await done, true); assert.equal(tasks.length, 0); assert.equal(view.pending(), false);
    assert.equal(await view.flush(), true);
    view.invalidate(); assert.equal(view.pending(), true);
    view.dispose(); assert.equal(view.pending(), false); assert.equal(await view.refresh(), false); assert.equal(await view.flush(), false);
  });
  it('cancels stale queued and already-running stages without rendering later old panels', async () => {
    const tasks = [], rendered = [];
    let release;
    const view = createProjectViewScheduling({ schedule: callback => tasks.push(callback),
      stages: [() => new Promise(resolve => { release = resolve; rendered.push('first'); }), () => rendered.push('second')] });
    const obsolete = view.refresh(), latest = view.refresh(); tasks.shift()();
    assert.equal(await obsolete, false); assert.deepEqual(rendered, []);
    tasks.shift()(); await Promise.resolve(); assert.deepEqual(rendered, ['first']);
    view.invalidate(); release(); assert.equal(await latest, false); assert.deepEqual(rendered, ['first']);
    const positive = view.flush(); tasks.shift()(); await Promise.resolve(); release();
    await Promise.resolve(); await Promise.resolve(); tasks.shift()();
    assert.equal(await positive, true); assert.deepEqual(rendered, ['first', 'first', 'second']);
    const closed = view.refresh(); view.dispose(); tasks.shift()(); assert.equal(await closed, false);
    const closing = createProjectViewScheduling({ schedule: callback => callback(), stages: [() => closing.dispose()] });
    assert.equal(await closing.refresh(), false);
  });
  it('propagates stage failures and accepts a complete empty stage list', async () => {
    const view = createProjectViewScheduling({ schedule: callback => callback(), stages: [() => { throw new Error('View failure'); }] });
    await assert.rejects(view.refresh(), /View failure/);
    const tasks = [], schedule = callback => { tasks.push(callback); callback(); };
    assert.equal(await createProjectViewScheduling({ schedule, stages: [] }).refresh(), true);
    assert.equal(tasks.length, 0);
    const rendered = [];
    assert.equal(await createProjectViewScheduling({ schedule, stages: [() => rendered.push('positive')] }).refresh(), true);
    assert.equal(tasks.length, 1); assert.deepEqual(rendered, ['positive']);
  });
  it('rebuilds cancelled complete panels when a restored page has unchanged business bytes', async () => {
    const tasks = [], rendered = [];
    const view = createProjectViewScheduling({ schedule: callback => tasks.push(callback), stages: [() => rendered.push('complete')] });
    const old = view.refresh(); view.invalidate();
    const current = view.flush(); assert.notEqual(current, old); assert.equal(view.flush(), current);
    tasks.shift()(); assert.equal(await old, false); tasks.shift()(); assert.equal(await current, true);
    assert.deepEqual(rendered, ['complete']);
  });
});
