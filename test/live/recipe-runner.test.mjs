import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runRecipe, validateRecipe } from './recipe-runner.mjs';

const recipe = () => ({ timeoutMs: 10, pollMs: 5, prepare: [['prepare']], cleanup: [['restore'], ['verify']], steps: [
  { id: 'first', commands: [['act']], allOf: ['native=ok', 'balance=100'], noneOf: ['ERROR'] },
  { id: 'second', commands: [], allOf: ['next=ok'], noneOf: [] },
] });

function fixture() {
  let time = 0, reads = 0;
  const calls = [];
  return { calls, ports: {
    command: async (argv, timeout) => { calls.push([argv, timeout]); },
    cursor: async () => { calls.push('cursor'); return 'fresh'; },
    read: async (cursor) => { assert.equal(cursor, 'fresh'); return ['', 'native=ok balance=100', 'next=ok'][reads++]; },
    now: () => time,
    sleep: async (ms) => { time += ms; },
  } };
}

describe('Live recipe runner', () => {
  it('requires fresh evidence, polls, sequences and restores', async () => {
    const { calls, ports } = fixture();
    const result = await runRecipe(recipe(), ports);
    assert.equal(result.passed, true);
    assert.deepEqual(result.steps.map(s => [s.id, s.elapsedMs]), [['first', 5], ['second', 0]]);
    assert.deepEqual(calls, [[['prepare'], 10], 'cursor', [['act'], 10], 'cursor', [['restore'], 10], [['verify'], 10]]);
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
    ports.read = async () => 'native=ok balance=100 ERROR';
    const result = await runRecipe(recipe(), ports);
    assert.equal(result.passed, false);
    assert.match(result.errors[0], /forbidden evidence/);
  });
  it('fails on timeout without resending an effect', async () => {
    const { calls, ports } = fixture();
    ports.read = async () => 'still waiting';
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
    ports.read = async () => 'native=ok balance=100';
    const result = await runRecipe(recipe(), ports);
    assert.equal(result.passed, false);
    assert.match(result.errors[0], /native evidence timeout/);
    assert.equal(result.steps.length, 0);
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
