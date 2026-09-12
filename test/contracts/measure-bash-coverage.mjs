/**
 * Reproducible source-map coverage for the unmodified L01 Bash runner.
 *
 * This tool never rewrites the runner or its conditions.  It executes the exact
 * file with Bash xtrace, records original line numbers, and checks the frozen
 * source hash and map before accepting a result.  The one forced scenario is an
 * external Java executable doubles. They only replace a named invocation and
 * make the submitted guard fail at that exact condition; the runner itself is
 * never copied, edited, or short-circuited.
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
const retainedBuilds = new Set();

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
mode="\${L01_COVERAGE_DOUBLE:-}"
if test "$mode" = status-nonzero || test "$mode" = marker-missing; then
  for argument in "$@"; do if test "$argument" = EngineContractFixture; then engine=1; fi; done
  if test "\${engine:-}" = 1; then
    if test "$mode" = status-nonzero; then printf '%s\\n' 'forced nonzero' >&2; exit 1; fi
    printf '%s\\n' ENGINE_CONTRACT_ASSERTIONS_COMPLETE; exit 0
  fi
fi
if test "$mode" = nonzero && test "\${fixture:-}" = 1 && test "\${nonzero:-}" = 1; then
  printf '%s\\n' ENGINE_CONTRACT_ASSERTIONS_COMPLETE ENGINE_CONTRACT_FIXTURE_COMPLETE
  exit 0
fi
if test "$mode" = invalid-output && test "\${fixture:-}" = 1; then
  printf '%s\\n' 'different failure text' >&2; exit 1
fi
if test "$mode" = fatal-control; then
  for argument in "$@"; do if test "$argument" = MissingTransitionNativeProbe; then missing=1; fi; done
  if test "\${missing:-}" = 1; then
    printf '%s\\n' NATIVE_MISSING_TRANSITION_PROBE_ENTERED 'org.schema.schine.ai.stateMachines.FSMException: L01_NATIVE_MISSING_TRANSITION_THROWN' NATIVE_MISSING_TRANSITION_FATAL_CONTROL_RETURNED
    exit 0
  fi
fi
if test "$mode" = early-accepted; then
  for argument in "$@"; do if test "$argument" = EarlyZeroExitFixture; then early=1; fi; done
  if test "\${early:-}" = 1; then printf '%s\\n' ENGINE_CONTRACT_ASSERTIONS_COMPLETE ENGINE_CONTRACT_FIXTURE_COMPLETE; exit 0; fi
fi
if test "$mode" = early-valid; then
  for argument in "$@"; do if test "$argument" = EarlyZeroExitFixture; then early=1; fi; if test "$argument" = --valid; then valid=1; fi; done
  if test "\${early:-}" = 1 && test "\${valid:-}" = 1; then printf '%s\\n' ENGINE_CONTRACT_ASSERTIONS_COMPLETE ENGINE_CONTRACT_FIXTURE_COMPLETE; exit 0; fi
fi
if test "$mode" = jacoco-branch-fail || test "$mode" = jacoco-line-fail; then
  previous=; report=
  for argument in "$@"; do
    if test "$previous" = -jar && test "$argument" = *jacococli.jar; then cli=1; fi
    if test "$previous" = --xml; then report="$argument"; fi
    previous="$argument"
  done
  if test "\${cli:-}" = 1 && test -n "$report"; then
    if test "$mode" = jacoco-branch-fail; then branch='missed="1" covered="62"'; line='missed="0" covered="349"'; else branch='missed="0" covered="62"'; line='missed="1" covered="349"'; fi
    printf '<report><counter type="BRANCH" %s/><counter type="LINE" %s/></report>\\n' "$branch" "$line" > "$report"; exit 0
  fi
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
  for (const build of (result.stdout ?? '').matchAll(/^L01_FIXTURE_BUILD_RETAINED (.+)$/gm)) {
    const path = resolve(build[1]);
    if (!basename(path).startsWith('l01-engine-contract.')) fail(`unsafe retained build ${path}`);
    retainedBuilds.add(path);
  }
  traces.push({ name, trace: result.stderr ?? '' });
}

try {
  if (map.source !== 'test/contracts/run-engine-contract-fixtures.sh') fail('map source is not the submitted runner');
  if (map.sourceSha256 !== runnerHash) fail(`map hash ${map.sourceSha256} does not bind runner ${runnerHash}`);
  run('normal', 0);
  run('retain', 0, { L01_KEEP_FIXTURE_BUILD: '1' });
  const doubles = join(scratch, 'doubles');
  writeJavaDouble(doubles);
  const doubled = (mode) => ({ PATH: `${doubles}:${process.env.PATH}`, L01_COVERAGE_DOUBLE: mode });
  run('status-nonzero-control', 1, doubled('status-nonzero'));
  run('marker-missing-control', 1, doubled('marker-missing'));
  run('nonzero-accepted-control', 1, doubled('nonzero'));
  run('invalid-message-control', 1, doubled('invalid-output'));
  run('fatal-sentinel-control', 1, doubled('fatal-control'));
  run('jacoco-branch-control', 1, doubled('jacoco-branch-fail'));
  run('jacoco-line-control', 1, doubled('jacoco-line-fail'));
  run('early-accepted-control', 1, doubled('early-accepted'));
  run('early-valid-control', 1, doubled('early-valid'));
  const hit = new Set(traces.flatMap(({ trace }) => [...traceLineNumbers(trace)]));
  const missed = map.commandLines.filter((line) => !hit.has(line));
  if (missed.length) fail(`unexecuted source command lines: ${missed.join(',')}`);
  for (const [line, branch] of Object.entries(map.branches)) {
    for (const scenario of [...branch.trueScenarios, ...branch.falseScenarios]) {
      if (!traces.find((entry) => entry.name === scenario && entry.trace.includes(`:${line}:`))) fail(`untraced branch ${line} in ${scenario}`);
      if (!map.scenarios.includes(scenario)) fail(`unknown branch scenario ${scenario}`);
    }
  }
  console.log(`BASH_RUNNER_SHA256 ${runnerHash}`);
  console.log(`BASH_LINES_100_PERCENT ${map.commandLines.length}/${map.commandLines.length}`);
  console.log(`BASH_BRANCHES_100_PERCENT ${Object.keys(map.branches).length * 2}/${Object.keys(map.branches).length * 2}`);
  console.log('BASH_COVERAGE_COMPLETE');
} finally {
  for (const build of retainedBuilds) rmSync(build, { recursive: true, force: true });
  rmSync(scratch, { recursive: true, force: true });
}
