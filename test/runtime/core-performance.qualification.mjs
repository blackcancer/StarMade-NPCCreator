/** @fileoverview Fresh-process compiler and strict-import gate over all twelve frozen workloads. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cpus, release } from 'node:os';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PERFORMANCE_TIERS, PERFORMANCE_TOPOLOGIES, performanceCorpus, performanceCorpusIdentity } from '../performance/corpus.mjs';
import { percentile } from '../performance/measure.mjs';

const bytes = readFileSync(new URL('../performance/budgets.json', import.meta.url));
const { samples, warmups, tiers } = JSON.parse(bytes);
assert.equal(samples, 21);
assert.equal(warmups, 3);
const worker = fileURLToPath(new URL('core-sample.mjs', import.meta.url));
const summarize = values => ({ p50: percentile(values, 0.5), p95: percentile(values, 0.95) });
console.log(JSON.stringify({ node: process.version, os: release(), cpu: cpus()[0].model, processors: cpus().length,
  budgetSha256: createHash('sha256').update(bytes).digest('hex'), samples, warmups }));

for (const size of PERFORMANCE_TIERS) for (const topology of PERFORMANCE_TOPOLOGIES) {
  test('compile and strict import ' + topology + '/' + size, () => {
    const identity = performanceCorpusIdentity(performanceCorpus(size, topology));
    const observations = [];
    for (let i = 0; i < samples; i++) {
      const repeats = i === 0 ? 1 + warmups + samples : 1;
      const child = spawnSync(process.execPath, ['--import', 'tsx/esm', worker, String(size), topology, String(repeats)],
        { encoding: 'utf8', timeout: 240000 });
      assert.equal(child.error, undefined);
      assert.equal(child.status, 0, child.stderr);
      const row = JSON.parse(child.stdout);
      observations.push(row);
      assert.deepEqual(row.identity, identity);
      assert.match(row.signature.luaSha256, /^[0-9a-f]{64}$/);
      assert.deepEqual(row.signature, observations[0].signature);
      assert.equal(row.compileMs.length, repeats);
      assert.equal(row.importMs.length, repeats);
      assert.ok(row.peakRssMiB > 0);
    }
    const phase = key => ({ cold: summarize(observations.map(row => row[key][0])),
      warm: summarize(observations[0][key].slice(1 + warmups)) });
    const compile = phase('compileMs'), importing = phase('importMs');
    const peakRssMiB = Math.max(...observations.map(row => row.peakRssMiB));
    console.log(JSON.stringify({ size, topology, compile, importing, peakRssMiB, observations }));
    for (const mode of ['cold', 'warm']) {
      assert.ok(compile[mode].p95 <= tiers[size].compileP95Ms, mode + ' compilation p95');
      assert.ok(importing[mode].p95 <= tiers[size].importP95Ms, mode + ' import p95');
    }
    assert.ok(peakRssMiB <= tiers[size].nodePeakRssMiB, 'peak process RSS');
  });
}
