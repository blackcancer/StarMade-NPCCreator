import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runRecipe, validateRecipe } from './recipe-runner.mjs';

const recipe = () => ({ timeoutMs: 10, pollMs: 5, prepare: [['prepare']], cleanup: [['restore'], ['verify']], steps: [
  { id: 'first', commands: [['act']], allOf: ['native=ok', 'balance=100'], noneOf: ['ERROR'] },
  { id: 'second', commands: [], allOf: ['next=ok'], noneOf: [] },
] });
const checkpoint = (evidence, cursor = 'observed') => ({ evidence, cursor });

function fixture() {
  let time = 0, reads = 0;
  const calls = [];
  return { calls, ports: {
    command: async (argv, timeout) => { calls.push([argv, timeout]); },
    cursor: async () => { calls.push('cursor'); return 'fresh'; },
    read: async (cursor) => {
      assert.equal(cursor, reads < 2 ? 'fresh' : 'first-accepted');
      return [checkpoint('', 'fresh'), checkpoint('native=ok balance=100', 'first-accepted'),
        checkpoint('', 'first-accepted'), checkpoint('next=ok', 'second-accepted')][reads++];
    },
    now: () => time,
    sleep: async (ms) => { time += ms; },
  } };
}

describe('Live recipe runner', () => {
  it('hands off the last observed cursor and detects errors emitted between steps', async () => {
    const r = recipe(); r.steps[1].noneOf = ['ERROR'];
    const { ports } = fixture(); let cursors = 0;
    ports.cursor = async () => { cursors++; assert.equal(cursors, 1, 'no cursor refresh'); return 'initial'; };
    ports.read = async cursor => cursor === 'initial'
      ? { evidence: 'native=ok balance=100', cursor: 'first-accepted' }
      : { evidence: 'ERROR next=ok', cursor: 'second-observed' };
    const result = await runRecipe(r, ports);
    assert.equal(result.passed, false);
    assert.equal(result.steps.length, 1);
    assert.match(result.errors[0], /first: late forbidden evidence: ERROR/);
    assert.equal(cursors, 1, 'must not skip unobserved records by refreshing the cursor');
  });
  it('preserves gap records without accepting them as evidence of the next command', async () => {
    const r = recipe(); r.steps[1].allOf = ['native=ok', 'balance=100'];
    const { ports } = fixture();
    ports.cursor = async () => 'initial';
    let reads = 0;
    ports.read = async () => [checkpoint('native=ok balance=100', 'first-accepted'),
      checkpoint('native=ok balance=100 gap-observation', 'pre-command')][reads++] ?? checkpoint('', 'pre-command');
    const result = await runRecipe(r, ports);
    assert.equal(result.passed, false);
    assert.equal(result.steps.length, 1);
    assert.match(result.steps[0].evidence, /gap-observation/);
    assert.equal(result.steps[0].nextCursor, 'pre-command');
    assert.match(result.errors[0], /second: native evidence timeout/);
  });
  it('rejects malformed journal checkpoints and still restores', async () => {
    for (const malformed of [null, 'old unstructured read', {}, { evidence: 1, cursor: 'next' },
      { evidence: '', cursor: '' }, { evidence: '', cursor: 1 }]) {
      const { calls, ports } = fixture();
      ports.read = async () => malformed;
      const result = await runRecipe(recipe(), ports);
      assert.equal(result.passed, false);
      assert.equal(result.steps.length, 0);
      assert.deepEqual(calls.slice(-2), [[['restore'], 10], [['verify'], 10]]);
    }
    const { calls, ports } = fixture(); let reads = 0;
    ports.read = async () => ++reads === 1 ? checkpoint('native=ok balance=100') : null;
    const result = await runRecipe(recipe(), ports);
    assert.equal(result.passed, false);
    assert.equal(result.steps.length, 1);
    assert.deepEqual(calls.slice(-2), [[['restore'], 10], [['verify'], 10]]);
  });
  it('requires fresh evidence, polls, sequences and restores', async () => {
    const { calls, ports } = fixture();
    const result = await runRecipe(recipe(), ports);
    assert.equal(result.passed, true);
    assert.deepEqual(result.steps.map(s => [s.id, s.elapsedMs]), [['first', 5], ['second', 0]]);
    assert.deepEqual(calls, [[['prepare'], 10], 'cursor', [['act'], 10], [['restore'], 10], [['verify'], 10]]);
    assert.equal(result.steps[0].nextCursor, result.steps[1].cursor);
  });
  for (const point of ['prepare', 'act', 'cursor', 'read']) {
    it(`restores after ${point} fails and does not continue`, async () => {
      const { calls, ports } = fixture();
      const original = ports.command;
      ports.command = async (argv, timeout) => { if (argv[0] === point) throw new Error(point); await original(argv, timeout); };
      if (point === 'cursor' || point === 'read') ports[point] = async () => { throw new Error(point); };
      const result = await runRecipe(recipe(), ports);
      assert.equal(result.passed, false);
      assert.equal(result.steps.length, 0);
      assert.match(result.errors[0], new RegExp(point));
      assert.deepEqual(calls.slice(-2), [[['restore'], 10], [['verify'], 10]]);
    });
  }
  it('rejects forbidden evidence even when success markers exist', async () => {
    const { ports } = fixture();
    ports.read = async () => checkpoint('native=ok balance=100 ERROR');
    const result = await runRecipe(recipe(), ports);
    assert.equal(result.passed, false);
    assert.match(result.errors[0], /forbidden evidence/);
  });
  it('fails on timeout without resending an effect', async () => {
    const { calls, ports } = fixture();
    ports.read = async () => checkpoint('still waiting');
    const result = await runRecipe(recipe(), ports);
    assert.match(result.errors[0], /native evidence timeout/);
    assert.equal(result.activeStep, 'first');
    assert.equal(result.lastEvidence, 'still waiting');
    assert.equal(calls.filter(c => Array.isArray(c) && c[0][0] === 'act').length, 1);
  });
  it('fails if cleanup fails but attempts all remaining cleanup commands', async () => {
    const { calls, ports } = fixture();
    const original = ports.command;
    ports.command = async (argv, timeout) => { if (argv[0] === 'restore') throw new Error('restore failed'); await original(argv, timeout); };
    const result = await runRecipe(recipe(), ports);
    assert.equal(result.passed, false);
    assert.equal(result.steps.length, 2);
    assert.match(result.cleanupErrors[0], /restore failed/);
    assert.deepEqual(calls.at(-1), [['verify'], 10]);
  });
  it('rejects even matching evidence observed after the deadline', async () => {
    const { ports } = fixture();
    let calls = 0;
    ports.now = () => calls++ === 0 ? 0 : 11;
    ports.read = async () => checkpoint('native=ok balance=100');
    const result = await runRecipe(recipe(), ports);
    assert.equal(result.passed, false);
    assert.match(result.errors[0], /native evidence timeout/);
    assert.equal(result.steps.length, 0);
  });
  it('continues reading the same cursor for the full window after native confirmation', async () => {
    const r = recipe(); r.timeoutMs = 30; r.steps = [r.steps[0]]; r.steps[0].observeMs = 10;
    const { calls, ports } = fixture(); let reads = 0;
    ports.read = async () => checkpoint(++reads === 1 ? '' : 'native=ok balance=100');
    const result = await runRecipe(r, ports);
    assert.equal(result.passed, true);
    assert.equal(result.steps[0].elapsedMs, 15);
    assert.equal(result.steps[0].observedMs, 10);
    assert.equal(result.steps[0].requiredObservationMs, 10);
    assert.equal(reads, 4);
    assert.equal(calls.filter(c => c === 'cursor').length, 1);
    assert.equal(calls.filter(c => Array.isArray(c) && c[0][0] === 'act').length, 1);
  });
  it('rejects late forbidden evidence throughout the observation window', async () => {
    const r = recipe(); r.timeoutMs = 30; r.steps[0].observeMs = 10;
    const { ports } = fixture(); let reads = 0;
    ports.read = async () => checkpoint(++reads < 3 ? 'native=ok balance=100' : 'native=ok balance=100 ERROR');
    const result = await runRecipe(r, ports);
    assert.equal(result.passed, false);
    assert.equal(result.steps.length, 0);
    assert.match(result.errors[0], /forbidden evidence/);
  });
  it('uses one clock sample for deadline, window and recorded acceptance', async () => {
    const r = recipe(); r.steps = [r.steps[0]]; r.steps[0].observeMs = 5;
    const { ports } = fixture(); const times = [0, 0, 0, 9, 11]; let tick = 0;
    ports.now = () => times[tick++];
    ports.read = async () => checkpoint('native=ok balance=100');
    const result = await runRecipe(r, ports);
    assert.equal(result.passed, true);
    assert.equal(result.steps[0].elapsedMs, 9);
    assert.equal(result.steps[0].observedMs, 9);
    assert.ok(result.steps[0].elapsedMs < r.timeoutMs);
  });
  it('does not accept a window whose confirmation disappears or arrives too late', async () => {
    for (const output of ['native=ok balance=100', 'lost confirmation']) {
      const r = recipe(); r.steps = [r.steps[0]]; r.steps[0].observeMs = 5;
      const { ports } = fixture(); let reads = 0;
      ports.read = async () => checkpoint(++reads === 1 ? '' : output);
      const result = await runRecipe(r, ports);
      assert.equal(result.passed, false);
      assert.match(result.errors[0], /native evidence timeout/);
    }
    const r = recipe(); r.steps[0].observeMs = 5;
    const { ports } = fixture(); let reads = 0;
    ports.read = async () => checkpoint(++reads === 1 ? 'native=ok balance=100' : 'lost confirmation');
    const result = await runRecipe(r, ports);
    assert.equal(result.passed, false);
    assert.match(result.errors[0], /native confirmation disappeared/);
  });
  for (const mutate of [
    r => { r.timeoutMs = 0; }, r => { r.timeoutMs = 1.5; },
    r => { r.pollMs = 0; }, r => { r.pollMs = '5'; },
    r => { r.prepare = null; }, r => { r.cleanup = [null]; },
    r => { r.prepare = [[]]; }, r => { r.prepare = [[3]]; }, r => { r.prepare = [['']]; },
    r => { r.steps = null; }, r => { r.steps = []; },
    r => { r.steps[0].id = 1; }, r => { r.steps[0].id = ''; }, r => { r.steps[1].id = 'first'; },
    r => { r.steps[0].allOf = null; }, r => { r.steps[0].allOf = []; },
    r => { r.steps[0].noneOf = null; }, r => { r.steps[0].allOf = [1]; }, r => { r.steps[0].noneOf = ['']; },
    ...[null, 0, -1, 1.5, '5', 10, Number.MAX_SAFE_INTEGER + 1].map(value => r => { r.steps[0].observeMs = value; }),
  ]) {
    it('rejects invalid recipes before side effects', async () => {
      const r = recipe(); mutate(r);
      assert.throws(() => validateRecipe(r));
      const { calls, ports } = fixture();
      await assert.rejects(runRecipe(r, ports));
      assert.deepEqual(calls, []);
    });
  }
});
