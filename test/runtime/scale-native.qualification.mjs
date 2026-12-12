/** Installed LuaJ construction and loader checks in a disposable working directory. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir, release } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compileDialogue } from '../../src/core/DialogueIR.ts';
import { PERFORMANCE_TIERS, PERFORMANCE_TOPOLOGIES, performanceCorpus, performanceCorpusIdentity } from '../performance/corpus.mjs';
import { percentile } from '../performance/measure.mjs';

const home = '/opt/starmade-java/jre21';
const java = join(home, 'bin/java');
const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
const hash = data => createHash('sha256').update(data).digest('hex');
const budgets = readFileSync(new URL('../performance/budgets.json', import.meta.url));
const { samples, warmups, tiers } = JSON.parse(budgets);
const summary = values => ({ p50: percentile(values, 0.5), p95: percentile(values, 0.95) });

// Build expected routes directly from the authored graph, independently of lowering.
function workload(size, topology, scratch) {
  const graph = performanceCorpus(size, topology);
  const identity = performanceCorpusIdentity(graph);
  const { lua, diagnostics } = compileDialogue(graph);
  assert.deepEqual(diagnostics, []);
  const names = new Map(graph.nodes.map(node => [node.id, node.text]));
  const rows = graph.nodes.map(node => [node.text, node.duration, node.condition ? Number(node.condition.value) - 1 : '',
    ...node.choices.map(({ target, label }, index) => [index, names.get(target), label].join(',')),
    ...(node.reactions ?? []).map(({ target, code }) => [code, names.get(target)].join(','))].join('\t'));
  writeFileSync(join(scratch, 'data/script/scale.lua'), lua);
  writeFileSync(join(scratch, 'expected.tsv'), rows.join('\n') + '\n');
  return { size, topology, identity, luaSha256: hash(lua) };
}

test('fresh and repeated opens preserve every route and release retired native owners', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-scale-'));
  const classes = join(scratch, 'classes'), support = join(scratch, 'support');
  const reports = fileURLToPath(new URL('../../coverage/scale-native-java/', import.meta.url));
  const run = (binary, args, expectedStatus = 0) => {
    const result = spawnSync(binary, args, { cwd: scratch, encoding: 'utf8', timeout: 120000, maxBuffer: 64 * 1024 * 1024 });
    assert.equal(result.error, undefined);
    assert.equal(result.status, expectedStatus, (result.stdout + result.stderr).slice(-2000));
    return result;
  };
  try {
    assert.equal(samples, 21);
    assert.equal(warmups, 3);
    for (const dir of [classes, support, reports, join(scratch, 'data/script')]) mkdirSync(dir, { recursive: true });
    const version = run(java, ['-version']).stderr;
    assert.match(version, /version "21\./);
    const hashes = Object.fromEntries(['/srv/StarMade/StarMade.jar', '/srv/StarMade/lib/luaj-jse-3.0.jar',
      join(home, 'lib/modules')].map(path => [path, hash(readFileSync(path))]));
    console.log(JSON.stringify({ version, hashes, os: release(), cpu: cpus()[0].model, processors: cpus().length,
      budgetSha256: hash(budgets), samples, warmups }));
    const javac = ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '--source', '21', '--target', '21', '--system', home];
    run('/usr/bin/java', [...javac, '-cp', installed, '-d', support,
      fileURLToPath(new URL('../contracts/java/NativeHookFixture.java', import.meta.url))]);
    run('/usr/bin/java', [...javac, '-cp', support + ':' + installed, '-d', classes,
      fileURLToPath(new URL('java/NativeScaleFixture.java', import.meta.url))]);
    assert.equal(readFileSync(join(classes, 'NativeScaleFixture.class')).readUInt16BE(6), 65);
    const args = ['-ea', '-Xmx512m', '-cp', classes + ':' + support + ':' + installed, 'NativeScaleFixture',
      'data/script/scale.lua', 'expected.tsv'];

    // Run instrumentation separately so the measured JVMs never load the agent.
    for (const [name, artifact, digest] of [
      ['agent.jar', 'org.jacoco.agent/0.8.13/org.jacoco.agent-0.8.13-runtime.jar', '47e700ccb0fdb9e27c5241353f8161938f4e53c3561dd35e063c5fe88dc3349b'],
      ['cli.jar', 'org.jacoco.cli/0.8.13/org.jacoco.cli-0.8.13-nodeps.jar', '8f748683833d4dc4d72cea5d6b43f49344687b831e0582c97bcb9b984e3de0a3'],
    ]) {
      run('curl', ['--fail', '--silent', '--show-error', '--location', '--max-time', '60',
        'https://repo1.maven.org/maven2/org/jacoco/' + artifact, '--output', name]);
      assert.equal(hash(readFileSync(join(scratch, name))), digest);
    }
    workload(250, 'conditions', scratch);
    const instrumented = run(java, ['-javaagent:agent.jar=destfile=scale.exec,includes=NativeScaleFixture*', ...args, '2']);
    assert.match(instrumented.stdout, /^SCALE_COMPLETE 2 250 1168$/m);
    const xml = join(reports, 'jacoco.xml');
    run(java, ['-jar', 'cli.jar', 'report', 'scale.exec', '--classfiles', classes, '--xml', xml]);
    const report = readFileSync(xml, 'utf8');
    assert.equal([...report.matchAll(/<sourcefile name=/g)].length, 1);
    const fixture = /<sourcefile name="NativeScaleFixture.java">([\s\S]*?)<\/sourcefile>/.exec(report);
    assert.ok(fixture);
    for (const type of ['LINE', 'BRANCH']) {
      const counter = new RegExp('<counter type="' + type + '" missed="(\\d+)" covered="(\\d+)"/>').exec(fixture[1]);
      assert.ok(counter);
      assert.equal(Number(counter[1]), 0, type + ' coverage must be 100%');
      assert.ok(Number(counter[2]) > 0);
      console.log('NativeScaleFixture.java ' + type + ' ' + counter[2] + '/' + counter[2]);
    }
    const expected = join(scratch, 'expected.tsv');
    const oracle = readFileSync(expected, 'utf8');
    for (const [before, after, reason] of [['0,PERF_NODE_1\t', '0,PERF_NODE_2\t', /wrong destination/],
      ['Go 3', 'Go 9', /Go /], ['PERF_NODE_0\t0\t0\t', 'PERF_NODE_0\t0\t-1\t', /expected:<-1>/]]) {
      const mutation = oracle.replace(before, after);
      assert.notEqual(mutation, oracle);
      writeFileSync(expected, mutation);
      const rejected = run(java, [...args, '1'], 1);
      assert.match(rejected.stderr, reason);
      assert.doesNotMatch(rejected.stdout, /SCALE_COMPLETE/);
    }

    for (const size of PERFORMANCE_TIERS) for (const topology of PERFORMANCE_TOPOLOGIES) {
      const input = workload(size, topology, scratch);
      const owned = size + 9 + input.identity.reactions;
      const observations = [];
      for (let i = 0; i < samples; i++) {
        const repeats = i === 0 ? 1 + warmups + samples : 1;
        const { stdout } = run(java, [...args, String(repeats)]);
        const markers = stdout.split('\n').filter(line => line.startsWith('SCALE_'));
        assert.equal(markers.pop(), 'SCALE_COMPLETE ' + repeats + ' ' + size + ' ' + repeats * (2 * owned + 2));
        assert.equal(markers.length, repeats * 2);
        const pairs = [];
        for (let j = 0; j < markers.length; j += 2) {
          const [direct, loader] = markers.slice(j, j + 2).map(line => {
            assert.match(line, /^SCALE_OPEN \d+ \d+ \d+ \d+$/);
            return line.split(' ').slice(1).map(Number);
          });
          assert.equal(direct[3], owned + 2);
          assert.equal(loader[3], owned);
          assert.equal(loader[0], 0);
          const times = [...direct.slice(0, 3), ...loader.slice(1, 3)].map(ns => ns / 1e6);
          assert.ok(times.every(ms => ms > 0));
          pairs.push(times);
        }
        observations.push(pairs);
      }
      const fields = ['compile', 'construct', 'attach', 'fileLoadAfterDirect', 'fileAttach'];
      const timings = Object.fromEntries(fields.map((field, k) => [field, {
        cold: summary(observations.map(pairs => pairs[0][k])),
        warm: summary(observations[0].slice(1 + warmups).map(pair => pair[k])),
      }]));
      console.log(JSON.stringify({ ...input, timings, fields, observations }));
      for (const mode of ['cold', 'warm']) {
        assert.ok(timings.construct[mode].p95 <= tiers[size].nativeConstructionP95Ms, mode + ' native construction p95');
      }
    }
  } finally { rmSync(scratch, { recursive: true, force: true }); }
});
