import assert from 'node:assert/strict';
import { createProjectUiLifetime as create } from '../ui/src/projectUiLifetime.js';
const createProjectUiLifetime = () => create({ schedule: callback => setTimeout(callback, 0), cancel: handle => clearTimeout(handle) });

describe('Project UI ownership lifetime', () => {
  it('owns exact listeners and removes them only once, refusing new work after retirement', async () => {
    const life = createProjectUiLifetime(), target = new EventTarget(); let calls = 0;
    const handler = () => { calls++; };
    life.listen(target, 'edit', handler); target.dispatchEvent(new Event('edit')); assert.equal(calls, 1);
    life.assertActive(); assert.equal(life.active(), true); assert.equal(life.pending(), 0);
    const retirement = life.dispose(); assert.equal(life.dispose(), retirement); await retirement;
    target.dispatchEvent(new Event('edit')); assert.equal(calls, 1); assert.equal(life.active(), false);
    assert.throws(() => life.assertActive(), /PROJECT_UI_DISPOSED/);
    assert.throws(() => life.listen(target, 'edit', handler), /PROJECT_UI_DISPOSED/);
    assert.throws(() => life.track(() => { throw new Error('Must not execute'); }), /PROJECT_UI_DISPOSED/);
  });

  it('preserves synchronous effects/throws and async errors while draining every owned job', async () => {
    const life = createProjectUiLifetime(); let started = false, accept, refuse;
    const success = life.track(() => { started = true; return new Promise(resolve => { accept = resolve; }); });
    assert.equal(started, true);
    const failure = life.track(() => new Promise((_resolve, reject) => { refuse = reject; }));
    const observed = assert.rejects(failure, /Owned failure/);
    assert.throws(() => life.track(() => { throw new Error('Synchronous failure'); }), /Synchronous failure/);
    assert.equal(life.pending(), 2);
    let retired = false; const retirement = life.dispose().then(() => { retired = true; });
    await Promise.resolve(); assert.equal(retired, false);
    accept(42); assert.equal(await success, 42); assert.equal(life.pending(), 1);
    refuse(new Error('Owned failure')); await observed; await retirement;
    assert.equal(retired, true); assert.equal(life.pending(), 0);
  });

  it('joins work even when it synchronously disposes its own owner', async () => {
    const life = createProjectUiLifetime(); let release, retirement;
    const work = life.track(() => {
      retirement = life.dispose(); return new Promise(resolve => { release = resolve; });
    });
    assert.equal(life.pending(), 1);
    release('complete'); assert.equal(await work, 'complete'); await retirement;
    assert.equal(life.pending(), 0);
  });

  it('releases only owned yields on disposal and resolves future retired yields without scheduling', async () => {
    const life = createProjectUiLifetime();
    await life.yieldTask();
    const pending = life.track(async () => { await life.yieldTask(); return 'owned'; });
    const retired = life.dispose();
    assert.equal(await pending, 'owned'); await retired; await life.yieldTask();
    assert.equal(life.pending(), 0);
  });

  it('does not retain a timer lease when the host refuses scheduling', async () => {
    const life = create({ schedule: () => { throw new Error('Host scheduler refused'); }, cancel: assert.fail });
    await assert.rejects(life.yieldTask(), /Host scheduler refused/);
    await life.dispose();
  });
});
