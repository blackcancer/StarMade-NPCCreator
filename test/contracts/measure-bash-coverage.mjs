/**
 * Reproducible source-map coverage for the unmodified L01 Bash runner.
 *
 * This tool never rewrites the runner or its conditions.  It executes the exact
 * file with Bash xtrace, records original line numbers, and checks the frozen
 * source hash and map before accepting a result.  The one forced scenario is an
 * external Java executable double: it makes the existing rejection guard see a
 * syntactically valid `--nonzero` record, so its alarm branch is actually run.
 */
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';

const root = resolve(new URL('../..', import.meta.url).pathname);
const runner = join(root, 'test/contracts/run-engine-contract-fixtures.sh');
const mapPath = join(root, 'test/contracts/bash-coverage-map.json');
const map = JSON.parse(readFileSync(mapPath, 'utf8'));
const runnerHash = createHash('sha256').update(readFileSync(runner)).digest('hex');
const scratch = mkdtempSync(join(tmpdir(), 'l01-bash-coverage-'));
const outputDirectory = process.env.L01_BASH_COVERAGE_OUTPUT_DIR ? resolve(process.env.L01_BASH_COVERAGE_OUTPUT_DIR) : scratch;
const traces = [];

function fail(message) { throw new Error(`L01 Bash coverage: ${message}`); }
function traceLineNumbers(trace) {
  const escaped = runner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new Set([...trace.matchAll(new RegExp(`${escaped}:(\\d+):`, 'g'))].map((match) => Number(match[1])));
}
function writeJavaDouble(directory) {
  mkdirSync(directory, { recursive: true });
  const file = join(directory, 'java');
  writeFileSync(file, `#!/usr/bin/env bash
for argument in "$@"; do
  if test "$argument" = EarlyZeroExitFixture; then fixture=1; fi
  if test "$argument" = --nonzero; then nonzero=1; fi
done
if test "\${fixture:-}" = 1 && test "\${nonzero:-}" = 1; then
  printf '%s\\n' ENGINE_CONTRACT_ASSERTIONS_COMPLETE ENGINE_CONTRACT_FIXTURE_COMPLETE
  exit 0
fi
exec /usr/bin/java "$@"
`);
  chmodSync(file, 0o755);
}
function run(name, expectedStatus, additions = {}) {
  const result = spawnSync('bash', ['-x', runner], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, PS4: '+${BASH_SOURCE}:${LINENO}: ', ...additions }
  });
  writeFileSync(join(outputDirectory, `bash-${name}.stdout`), result.stdout ?? '');
  writeFileSync(join(outputDirectory, `bash-${name}.trace`), result.stderr ?? '');
  if (result.status !== expectedStatus) fail(`${name} returned ${result.status}, expected ${expectedStatus}`);
  traces.push(result.stderr ?? '');
}

try {
  if (map.source !== 'test/contracts/run-engine-contract-fixtures.sh') fail('map source is not the submitted runner');
  if (map.sourceSha256 !== runnerHash) fail(`map hash ${map.sourceSha256} does not bind runner ${runnerHash}`);
  run('normal', 0);
  run('retain', 0, { L01_KEEP_FIXTURE_BUILD: '1' });
  const doubles = join(scratch, 'doubles');
  writeJavaDouble(doubles);
  run('nonzero-accepted-control', 1, { PATH: `${doubles}:${process.env.PATH}` });
  const hit = new Set(traces.flatMap((trace) => [...traceLineNumbers(trace)]));
  const missed = map.commandLines.filter((line) => !hit.has(line));
  if (missed.length) fail(`unexecuted source command lines: ${missed.join(',')}`);
  const requireLines = (lines, label) => {
    if (!lines.every((line) => hit.has(line))) fail(`uncovered ${label}`);
  };
  for (const [line, branch] of Object.entries(map.branches)) {
    requireLines(branch.trueLines ?? [Number(line)], `true branch ${line}`);
    requireLines(branch.falseLines ?? [Number(line)], `false branch ${line}`);
  }
  console.log(`BASH_RUNNER_SHA256 ${runnerHash}`);
  console.log(`BASH_LINES_100_PERCENT ${map.commandLines.length}/${map.commandLines.length}`);
  console.log(`BASH_BRANCHES_100_PERCENT ${Object.keys(map.branches).length * 2}/${Object.keys(map.branches).length * 2}`);
  console.log('BASH_COVERAGE_COMPLETE');
} finally {
  if (!process.env.L01_BASH_COVERAGE_OUTPUT_DIR) rmSync(scratch, { recursive: true, force: true });
}
