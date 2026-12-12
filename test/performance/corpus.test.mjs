/** Independent workload/measurement assertions; no measured speed is an oracle for correctness. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PERFORMANCE_TIERS, PERFORMANCE_TOPOLOGIES, performanceCorpus, performanceCorpusIdentity, performanceWorkspace } from './corpus.mjs';
import { measureOperation, percentile } from './measure.mjs';
import { luaLimitProbes } from './limits.mjs';

test('fixed tiers/topologies have exact reachable identities, distinct routes and no hidden truncation', () => {
  assert.deepEqual(PERFORMANCE_TIERS, [250, 1000, 5000]);
  assert.deepEqual(PERFORMANCE_TOPOLOGIES, ['balanced', 'chain', 'shared', 'conditions']);
  const hashes = new Set();
  for (const size of PERFORMANCE_TIERS) for (const topology of PERFORMANCE_TOPOLOGIES) {
    const graph = performanceCorpus(size, topology), identity = performanceCorpusIdentity(graph);
    assert.equal(graph.nodes.length, size); assert.equal(identity.nodes, size);
    assert.deepEqual(performanceCorpusIdentity(performanceCorpus(size, topology)), identity);
    assert.ok(!hashes.has(identity.sha256)); hashes.add(identity.sha256);
    const nodes = new Map(graph.nodes.map(node => [node.id, node])), seen = new Set(), pending = [graph.root];
    while (pending.length) {
      const id = pending.pop(); if (seen.has(id)) continue;
      const node = nodes.get(id); assert.ok(node); seen.add(id);
      pending.push(...[...node.choices, ...(node.reactions ?? [])].map(edge => edge.target));
    }
    assert.equal(seen.size, size);
    if (topology === 'chain') assert.equal(identity.choices, size - 1);
    if (topology === 'shared') assert.ok(graph.nodes.filter(node => node.choices.some(choice => choice.target === graph.root)).length > size / 3);
    if (topology === 'conditions') {
      assert.ok(identity.reactions > 0);
      for (const node of graph.nodes.filter(node => node.condition)) {
        assert.deepEqual(node.reactions.map(edge => edge.code), [0, -1]);
        assert.notEqual(node.reactions[0].target, node.reactions[1].target);
      }
    }
  }
  for (const size of [1, 5001, 2.5, NaN]) assert.throws(() => performanceCorpus(size, 'balanced'), /INVALID_PERFORMANCE_SIZE/);
  assert.throws(() => performanceCorpus(2, 'unknown'), /INVALID_PERFORMANCE_TOPOLOGY/);
  assert.throws(() => { PERFORMANCE_TIERS.push(1); }, TypeError);
});

test('balanced authoring workload preserves every text, duration, button and target', () => {
  for (const size of [2, 3, 250, 1000, 5000]) {
    const graph = performanceCorpus(size, 'balanced'), workspace = performanceWorkspace(size), all = [], pending = [workspace.blocks.blocks[0]];
    while (pending.length) {
      const block = pending.pop(); all.push(block);
      pending.push(...Object.values(block.inputs ?? {}).map(input => input.block));
      if (block.next) pending.push(block.next.block);
    }
    assert.equal(all.length, 2 * size - 1);
    assert.equal(new Set(all.map(block => block.id)).size, all.length);
    for (const node of graph.nodes) {
      const block = all.find(block => block.id === node.id); assert.equal(block.fields.TEXT, node.text); assert.equal(block.fields.MS, node.duration);
      let button = block.inputs?.CHOICES.block;
      for (const choice of node.choices) {
        assert.equal(button.fields.LABEL, choice.label); assert.equal(button.inputs.ACTIONS.block.id, choice.target); button = button.next?.block;
      }
      assert.equal(button, undefined);
    }
    assert.equal(workspace.blocks.blocks[0].fields.PROJECT_ID, 'performance');
  }
});

test('measurements detach authority and separate rejected workloads instead of scoring failures as fast success', () => {
  assert.equal(percentile([4, 1, 3, 2], 0.5), 2); assert.equal(percentile([4, 1, 3, 2], 0.95), 4);
  for (const [values, fraction] of [[[], 0.5], [[NaN], 0.5], [[-1], 0.5], [[1], 0], [[1], 2], [[1], NaN]])
    assert.throws(() => percentile(values, fraction), /INVALID_PERFORMANCE_SAMPLES/);
  const input = { value: 1 }; let tick = 0, calls = 0;
  const measured = measureOperation(input, data => { assert.equal(data.value, 1); data.value = 9; return { ok: ++calls % 2 === 0 }; },
    result => result.ok, { samples: 4, warmups: 1, now: () => tick++ });
  assert.deepEqual(input, { value: 1 }); assert.equal(calls, 6); assert.equal(measured.allAccepted, false);
  assert.equal(measured.successLatency.samples, 2); assert.equal(measured.rejectionLatency.samples, 2);
  assert.equal(measured.cold.accepted, false); assert.equal(measured.successLatency.p95Ms, 1);
  const success = measureOperation(input, () => ({ ok: true }), result => result.ok, { samples: 2, warmups: 0 });
  assert.equal(success.allAccepted, true); assert.equal(success.rejectionLatency, null);
  const rejected = measureOperation(input, () => ({ ok: false }), result => result.ok);
  assert.equal(rejected.successLatency, null); assert.equal(rejected.rejectionLatency.samples, 21);
  for (const options of [{ samples: 1 }, { samples: 101 }, { samples: 2.5 }, { warmups: -1 }, { warmups: 21 }, { warmups: 0.5 }])
    assert.throws(() => measureOperation(input, () => ({}), () => true, options), /INVALID_PERFORMANCE_RUN_BUDGET/);
  const acceptAll = () => true; assert.equal(acceptAll(), true);
  assert.throws(() => measureOperation(input, () => ({}), acceptAll, { now: () => NaN }), /INVALID_PERFORMANCE_CLOCK/);
  let backwards = 2;
  assert.throws(() => measureOperation(input, () => ({}), acceptAll, { now: () => backwards-- }), /INVALID_PERFORMANCE_CLOCK/);
  assert.throws(() => measureOperation(input, () => { throw new Error('PROPAGATED'); }, () => true), /PROPAGATED/);
});

test('LuaJ probes distinguish all compiler dimensions and execute every bounded chunk', () => {
  const probes = luaLimitProbes();
  assert.equal(probes.length, 22); assert.equal(new Set(probes.map(probe => probe.name)).size, probes.length);
  assert.deepEqual(probes.filter(probe => probe.family === 'locals').map(probe => probe.count), [198, 200, 201]);
  assert.deepEqual(probes.filter(probe => probe.family === 'call-registers').map(probe => probe.count), [244, 248, 249, 250, 251]);
  assert.deepEqual(probes.filter(probe => probe.family === 'upvalues').map(probe => probe.count), [59, 60, 61, 100, 200]);
  for (const probe of probes) {
    assert.doesNotMatch(probe.source, /luajava|os\.|io\./);
    if (probe.family === 'locals' || probe.family === 'upvalues')
      assert.equal([...probe.source.matchAll(/^local v\d+ = /gm)].length, probe.count);
    if (probe.family === 'constants') assert.equal([...probe.source.matchAll(/^values\["key_/gm)].length, probe.count);
    if (probe.family === 'bounded-functions') {
      assert.equal([...probe.source.matchAll(/^nodes\[\d+\] = /gm)].length, probe.count);
      assert.equal([...probe.source.matchAll(/^helpers\[\d+\] = function/gm)].length, Math.ceil(probe.count / 32));
      assert.match(probe.source, /for index = 1, #helpers do helpers\[index\]\(nodes\) end/);
      assert.ok(probe.source.includes('assert(#nodes == ' + probe.count + ')'));
    }
  }
  assert.deepEqual(luaLimitProbes(), probes);
});
