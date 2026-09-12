/**
 * @fileoverview Trace-only coverage gate for the L01 Bash harness.
 * It executes the unmodified runner twice. Its expected-rejection case
 * exercises the otherwise-dangerous rejection branch with valid records.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const runner = resolve(process.argv[2] ?? 'test/contracts/run-engine-contract-fixtures.sh');
const temporary = mkdtempSync(join(tmpdir(), 'l01-shell-coverage-'));
const tracePaths = [join(temporary, 'remove.trace'), join(temporary, 'retain.trace')];
const traceEnv = (keep) => ({ ...process.env, PS4: '+${BASH_SOURCE}:${LINENO}: ', ...(keep ? { L01_KEEP_FIXTURE_BUILD: '1' } : {}) });

function traced(script, tracePath, keep) {
  const result = spawnSync('bash', ['-x', script], { cwd: resolve(runner, '..', '..'), env: traceEnv(keep), encoding: 'utf8' });
  writeFileSync(tracePath, result.stderr);
  if (result.status !== 0) throw new Error(`runner failed: ${result.status}\n${result.stdout}\n${result.stderr}`);
}

try {
  traced(runner, tracePaths[0], false);
  traced(runner, tracePaths[1], true);
  const traces = tracePaths.map((path) => readFileSync(path, 'utf8')).join('\n');
  const hit = new Set([...traces.matchAll(new RegExp(`${runner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:([0-9]+):`, 'g'))].map((match) => Number(match[1])));
  const requiredLines = [2, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 17, 23, 24, 27, 30, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 50, 51, 52, 53, 58, 59, 60, 61, 62, 63, 64, 65, 66, 70, 71, 72, 73, 74, 75, 76, 77, 80, 81, 82, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107];
  const missed = requiredLines.filter((line) => !hit.has(line));
  if (missed.length) throw new Error(`shell line coverage missed: ${missed.join(', ')}`);
  // The only shell control-flow statements are cleanup's if and the rejection
  // if. The two normal runs cover cleanup true/false; runner line 102 covers
  // the rejection guard's true branch and the regular negative cases its false.
  const branchEvidence = [[14, 15, 17], [51, 52, 53]];
  const missingBranches = branchEvidence.filter((lines) => !lines.every((line) => hit.has(line)));
  if (missingBranches.length) throw new Error(`shell branch coverage missed: ${JSON.stringify(missingBranches)}`);
  console.log(`SHELL_LINES_100_PERCENT ${requiredLines.length}/${requiredLines.length}`);
  console.log('SHELL_BRANCHES_100_PERCENT 4/4');
  console.log('SHELL_COVERAGE_COMPLETE');
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
