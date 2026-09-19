/** Unit and CLI checks for the mechanically generated Bash coverage map. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkBashCoverageMap } from './check-bash-coverage-map.mjs';
import { generateBashCoverageMap } from './generate-bash-coverage-map.mjs';
import { scenarioStatuses } from './measure-bash-coverage.mjs';

const root = mkdtempSync(join(tmpdir(), 'l01-map-tools-test-'));
const sourceName = 'test/contracts/run-engine-contract-fixtures.sh';
const runnerPath = join(root, sourceName);
const mapPath = join(root, 'test/contracts/bash-coverage-map.json');
const source = '#!/usr/bin/env bash\nset -eu\nif test "$#" -eq 0; then\n  printf "%s\\n" \\\n    yes\nelse\n  printf "%s\\n" no\nfi\n';
const sourceHash = createHash('sha256').update(source).digest('hex');
const expected = {
  format: 3, source: sourceName, sourceSha256: sourceHash,
  commandLines: [2, 3, 4, 7], continuations: { 4: [5] },
  branches: { 3: { trueLine: 4, falseLine: 7 } }, scenarios: Object.keys(scenarioStatuses)
};
const logs = [];
const log = (message) => logs.push(message);
const resetMap = (map) => writeFileSync(mapPath, JSON.stringify(map, null, 2) + '\n');
const cli = (filename, args) => spawnSync(process.execPath, [fileURLToPath(new URL(filename, import.meta.url)), ...args], {
  encoding: 'utf8', env: { ...process.env, L01_MEASURE_TEST_MODE: '1', L01_CONTRACT_ROOT: root }
});

try {
  mkdirSync(join(root, 'test/contracts'), { recursive: true });
  writeFileSync(runnerPath, source);
  // --write must create a complete map without reading or trusting an old one.
  const generated = generateBashCoverageMap({ option: '--write', root, log });
  assert.deepEqual(generated, expected);
  assert.equal(readFileSync(mapPath, 'utf8'), JSON.stringify(expected, null, 2) + '\n');
  assert.deepEqual(logs, ['BASH_COVERAGE_MAP_GENERATED ' + sourceHash]);
  assert.deepEqual(generateBashCoverageMap({ option: '--check', root, log }), expected);

  const reads = [], writes = [], hashes = [];
  const readFile = (...args) => { reads.push(args[0]); return readFileSync(...args); };
  const writeFile = (...args) => { writes.push(args[0]); writeFileSync(...args); };
  const hash = (algorithm) => { hashes.push(algorithm); return createHash(algorithm); };
  generateBashCoverageMap({ option: '--write', root, readFile, writeFile, hash, log });
  assert.deepEqual(reads, [runnerPath]);
  assert.deepEqual(writes, [mapPath]);
  assert.deepEqual(hashes, ['sha256']);
  assert.equal(checkBashCoverageMap({ root, readFile, hash, log }), sourceHash);
  assert.deepEqual(reads, [runnerPath, runnerPath, mapPath]);
  assert.deepEqual(hashes, ['sha256', 'sha256']);
  assert.equal(logs.at(-1), 'BASH_COVERAGE_MAP_CANONICAL ' + sourceHash);
  assert.throws(() => generateBashCoverageMap(), /usage:/);
  assert.throws(() => generateBashCoverageMap({ root, option: '--unknown', log }), /usage:/);

  for (const alteration of [
    { format: 2 }, { source: 'another-runner.sh' }, { sourceSha256: '0'.repeat(64) },
    { commandLines: [2, 3, 4] }, { continuations: {} },
    { branches: { 3: { trueLine: 7, falseLine: 4 } } },
    { scenarios: expected.scenarios.slice(1) }
  ]) {
    resetMap({ ...expected, ...alteration });
    assert.throws(() => generateBashCoverageMap({ option: '--check', root, log }), /not canonical/);
    assert.throws(() => checkBashCoverageMap({ root, log }), /L01 Bash coverage:/);
  }
  // Former hand-authored witness data must disappear on regeneration.
  resetMap({ ...expected, branches: { 3: { true: ['normal'], false: ['retain'] } }, manualWitness: 'stale' });
  assert.deepEqual(generateBashCoverageMap({ option: '--write', root, log }), expected);
  assert.equal(checkBashCoverageMap({ root, log }), sourceHash);
  writeFileSync(mapPath, '{ malformed');
  assert.throws(() => generateBashCoverageMap({ option: '--check', root, log }), SyntaxError);
  assert.throws(() => checkBashCoverageMap({ root, log }), SyntaxError);
  resetMap(expected);
  writeFileSync(runnerPath, source + '# changed after mapping\n');
  assert.throws(() => checkBashCoverageMap({ root, log }), /hash does not bind/);
  assert.throws(() => generateBashCoverageMap({ option: '--check', root, log }), /not canonical/);
  writeFileSync(runnerPath, 'if then\n');
  assert.throws(() => generateBashCoverageMap({ option: '--write', root, log }), /invalid Bash syntax/);
  writeFileSync(runnerPath, source);

  const generatedCli = cli('generate-bash-coverage-map.mjs', ['--write']);
  assert.equal(generatedCli.status, 0, generatedCli.stderr);
  assert.equal(generatedCli.stdout, 'BASH_COVERAGE_MAP_GENERATED ' + sourceHash + '\n');
  const checkCli = cli('generate-bash-coverage-map.mjs', ['--check']);
  assert.equal(checkCli.status, 0, checkCli.stderr);
  const checkedCli = cli('check-bash-coverage-map.mjs', []);
  assert.equal(checkedCli.status, 0, checkedCli.stderr);
  assert.equal(checkedCli.stdout, 'BASH_COVERAGE_MAP_CANONICAL ' + sourceHash + '\n');
  const invalidCli = cli('generate-bash-coverage-map.mjs', []);
  assert.equal(invalidCli.status, 1);
  assert.match(invalidCli.stderr, /usage:/);
  resetMap({ ...expected, scenarios: [] });
  const staleCli = cli('check-bash-coverage-map.mjs', []);
  assert.equal(staleCli.status, 1);
  assert.match(staleCli.stderr, /map scenarios/);
} finally {
  rmSync(root, { recursive: true, force: true });
}
console.log('BASH_MAP_TOOLS_TESTS_COMPLETE');
