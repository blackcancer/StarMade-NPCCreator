/** Reproducible xtrace coverage for the submitted L01 Bash contract runner. */
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceName = 'test/contracts/run-engine-contract-fixtures.sh';
const moduleRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const scenarioStatuses = Object.freeze({
  normal: 0, retain: 0, 'retain-failure-cleanup-control': 1, 'cleanup-rm-fail-control': 0,
  'fixture-fail-rm-fail-control': 1, 'status-nonzero-control': 1, 'marker-missing-control': 1, 'assertions-missing-control': 1,
  'nonzero-accepted-control': 1, 'invalid-message-control': 1, 'invalid-zero-control': 1,
  'native-real-nonzero-control': 1, 'native-control-return-nonzero-control': 1,
  'native-missing-control-return-nonzero-control': 1, 'native-real-control-nonzero-control': 1,
  'fatal-sentinel-control': 1, 'jacoco-branch-control': 1,
  'jacoco-line-control': 1, 'early-accepted-control': 1, 'early-valid-control': 1
});
export function fail(message) { throw new Error('L01 Bash coverage: ' + message); }
export function contractRoot(env = process.env, defaultRoot = moduleRoot) {
  if (!env.L01_CONTRACT_ROOT) return defaultRoot;
  if (env.L01_MEASURE_TEST_MODE !== '1') fail('L01_CONTRACT_ROOT is available only in test mode');
  return resolve(env.L01_CONTRACT_ROOT);
}
export function structuralInventory(source) {
  const syntax = spawnSync('bash', ['-n', '-c', source], { encoding: 'utf8', timeout: 5000 });
  if (syntax.error || syntax.status !== 0) fail('invalid Bash syntax or unavailable Bash: ' + syntax.stderr);
  const lines = source.split(/\r?\n/), continuations = {}, continuationLines = new Set(), commandLines = [], branchLines = [], branches = {}, stack = [];
  for (let index = 0; index < lines.length; index += 1) {
    const text = lines[index].trim();
    if (text.startsWith('#') || continuationLines.has(index + 1) || !text.endsWith('\\')) continue;
    const children = [];
    for (let child = index + 1; child < lines.length; child += 1) {
      // A comment consumes its physical line, including any trailing backslash;
      // it cannot continue the command into the next executable source line.
      if (lines[child].trimStart().startsWith('#')) break;
      children.push(child + 1); continuationLines.add(child + 1);
      if (!lines[child].trimEnd().endsWith('\\')) break;
    }
    continuations[index + 1] = children;
  }
  for (let index = 0; index < lines.length; index += 1) {
    const line = index + 1, text = lines[index].trim();
    if (!text || text.startsWith('#') || continuationLines.has(line)) continue;
    if (/^[A-Za-z_][A-Za-z0-9_]*\(\)\s*\{$/.test(text) || text === '}') continue;
    if (text === 'else') { stack.at(-1).side = 'falseLine'; continue; }
    if (text === 'fi') {
      const branch = stack.pop();
      if (Object.keys(branches[branch.line]).length !== 2) fail('each if must have two explicit nonempty arms');
      continue;
    }
    // Fail closed for control-flow forms this restricted inventory cannot count.
    if (/^(for|while|until|case|select|elif|coproc|function|!|test|\[)(\s|\[)/.test(text) || /&&|\|\||[;&]\s*(then|else|fi)\b/.test(text.replace(/; then$/, '')) || /[;&]\s*$/.test(text)) fail('unsupported Bash control flow at line ' + line);
    if (stack.length) {
      const branch = stack.at(-1);
      if (!branches[branch.line][branch.side]) branches[branch.line][branch.side] = line;
    }
    commandLines.push(line);
    if (text.startsWith('if ')) {
      if (!text.endsWith('; then')) fail('if must use a single-line condition');
      branchLines.push(line); branches[line] = {}; stack.push({ line, side: 'trueLine' });
    }
  }
  return { commandLines, continuations, branchLines, branches };
}
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const branchKeys = (map) => Object.keys(map.branches).map(Number).sort((a, b) => a - b);
export function loadCoverageMap({ root, readFile = readFileSync, hash = createHash }) {
  const runner = resolve(root, sourceName), mapPath = resolve(root, 'test/contracts/bash-coverage-map.json');
  const runnerBytes = readFile(runner), map = JSON.parse(readFile(mapPath, 'utf8'));
  const sourceHash = hash('sha256').update(runnerBytes).digest('hex'), inventory = structuralInventory(runnerBytes.toString('utf8'));
  if (map.format !== 3) fail('map format must be 3');
  if (map.source !== sourceName) fail('map source is not the submitted runner');
  if (map.sourceSha256 !== sourceHash) fail('map hash does not bind runner');
  if (!Array.isArray(map.commandLines) || !map.commandLines.length) fail('map command denominator is not positive');
  if (!map.branches || !branchKeys(map).length) fail('map branch denominator is not positive');
  if (!same(map.commandLines, inventory.commandLines) || !same(map.continuations, inventory.continuations) || !same(map.branches, inventory.branches)) fail('map differs from the canonical runner inventory');
  if (!same(map.scenarios, Object.keys(scenarioStatuses))) fail('map scenarios do not match the explicit campaign');
  return { map, runner, sourceHash, inventory };
}
export function traceEvents(trace, runner) {
  return [...trace.matchAll(/^\++L01TRACE:(\d+):(\d+):(.+):(\d+): /gm)]
    .filter((match) => match[3] === runner)
    .map((match) => ({ pid: match[1], depth: Number(match[2]), line: Number(match[4]) }));
}
export function traceLineNumbers(trace, runner) {
  return new Set(traceEvents(trace, runner).map(({ line }) => line));
}
/** Continuation children count only when xtrace observed their logical anchor. */
export function physicalWitnessLines(traced, map) {
  const witnessed = new Set();
  for (const anchor of map.commandLines) {
    if (!traced.has(anchor)) continue;
    witnessed.add(anchor);
    for (const child of map.continuations[String(anchor)] ?? []) witnessed.add(child);
  }
  return witnessed;
}
export function retainedBuildsFrom(output, runnerTmp) {
  const builds = new Set();
  for (const match of output.matchAll(/^L01_FIXTURE_BUILD_RETAINED (.+)$/gm)) {
    const build = resolve(match[1]);
    if (dirname(build) !== runnerTmp || !basename(build).startsWith('l01-engine-contract.')) fail('unsafe retained build ' + build);
    builds.add(build);
  }
  return builds;
}
export function writeCampaignDoubles({ directory, runnerTmp, mkdir = mkdirSync, writeFile = writeFileSync, chmod = chmodSync }) {
  mkdir(directory, { recursive: true });
  const java = join(directory, 'java'), rm = join(directory, 'rm');
  const javaScript = [
    '#!/usr/bin/env bash', 'mode="@{L01_COVERAGE_DOUBLE:-}"; fixture=; previous=; report=',
    'if test -z "$mode"; then exec /usr/bin/java "$@"; fi',
    'printf "%s\\n" "L01_CONTROL_DOUBLE $mode" >&2',
    'for argument in "$@"; do case "$argument" in *Fixture|MissingTransitionNativeProbe) fixture="$argument";; esac; test "$previous" = --xml && report="$argument"; previous="$argument"; done',
    'if test "$1" = -m; then exit 0; fi',
    'if test "$1" = -jar; then if test -n "$report"; then branch="missed=\\"0\\" covered=\\"62\\""; line="missed=\\"0\\" covered=\\"349\\""; case "$mode" in jacoco-branch-control) branch="missed=\\"1\\" covered=\\"62\\"";; esac; test "$mode" = jacoco-line-control && line="missed=\\"1\\" covered=\\"349\\""; printf "<report><counter type=\\"BRANCH\\" %s/><counter type=\\"LINE\\" %s/></report>\\n" "$branch" "$line" > "$report"; fi; exit 0; fi',
    'case "$mode:$fixture" in',
    'status-nonzero-control:EngineContractFixture) exit 1;;',
    'fixture-fail-rm-fail-control:EngineContractFixture) exit 1;;',
    'marker-missing-control:EngineContractFixture) printf "%s\\n" ENGINE_CONTRACT_ASSERTIONS_COMPLETE; exit 0;;',
    'assertions-missing-control:EngineContractFixture) printf "%s\\n" ENGINE_CONTRACT_FIXTURE_COMPLETE; exit 0;;',
    'nonzero-accepted-control:EarlyZeroExitFixture) case " $* " in *" --nonzero "*) printf "%s\\n" ENGINE_CONTRACT_ASSERTIONS_COMPLETE ENGINE_CONTRACT_FIXTURE_COMPLETE; exit 0;; esac;;',
    'invalid-message-control:*) case " $* " in *" --unsupported "*|*" --invalid "*) printf "%s\\n" "different failure text" >&2; exit 1;; esac;;',
    'invalid-zero-control:*) case " $* " in *" --unsupported "*|*" --invalid "*) printf "%s\\n" "unsupported fixture mode"; exit 0;; esac;;',
    'native-real-nonzero-control:MissingTransitionNativeProbe) case " $* " in *" --native-real "*) exit 1;; esac;;',
    'native-control-return-nonzero-control:MissingTransitionNativeProbe) case " $* " in *" --control-return "*) exit 1;; esac;;',
    'native-missing-control-return-nonzero-control:MissingTransitionNativeProbe) case " $* " in *" --missing-control-return "*) exit 1;; esac;;',
    'native-real-control-nonzero-control:MissingTransitionNativeProbe) case " $* " in *" --native-real-control "*) exit 1;; esac;;',
    'fatal-sentinel-control:MissingTransitionNativeProbe) case " $* " in *" --native-real "*) printf "%s\\n" NATIVE_MISSING_TRANSITION_PROBE_ENTERED "org.schema.schine.ai.stateMachines.FSMException: L01_NATIVE_MISSING_TRANSITION_THROWN" NATIVE_MISSING_TRANSITION_FATAL_CONTROL_RETURNED; exit 0;; esac;;',
    'early-accepted-control:EarlyZeroExitFixture) case " $* " in *" --valid "*) ;; *) printf "%s\\n" ENGINE_CONTRACT_ASSERTIONS_COMPLETE ENGINE_CONTRACT_FIXTURE_COMPLETE; exit 0;; esac;;',
    'early-valid-control:EarlyZeroExitFixture) case " $* " in *" --valid "*) printf "%s\\n" early-exit; exit 0;; esac;;',
    'esac', 'case "$fixture" in',
    'EngineContractFixture) case " $* " in *" --expected-failure "*) printf "%s\\n" ENGINE_CONTRACT_EXPECTED_FAILURE_ASSERTIONS_COMPLETE ENGINE_CONTRACT_EXPECTED_FAILURE_COMPLETE;; *" --unsupported "*) printf "%s\\n" "unsupported fixture mode" >&2; exit 1;; *) printf "%s\\n" ENGINE_CONTRACT_ASSERTIONS_COMPLETE ENGINE_CONTRACT_FIXTURE_COMPLETE;; esac;;',
    'LuaJContractFixture) case " $* " in *" --expected-failure "*) printf "%s\\n" LUAJ_CONTRACT_EXPECTED_FAILURE_ASSERTIONS_COMPLETE LUAJ_CONTRACT_EXPECTED_FAILURE_COMPLETE;; *" --unsupported "*) printf "%s\\n" "unsupported fixture mode" >&2; exit 1;; *) printf "%s\\n" LUAJ_CONTRACT_ASSERTIONS_COMPLETE LUAJ_CONTRACT_FIXTURE_COMPLETE;; esac;;',
    'ClassOriginFixture) case " $* " in *" --invalid "*) printf "%s\\n" "unsupported fixture mode" >&2; exit 1;; *) printf "%s\\n" CLASS_ORIGIN_ASSERTIONS_COMPLETE CLASS_ORIGIN_FIXTURE_COMPLETE;; esac;;',
    'HsqldbContractFixture) case " $* " in *" --invalid "*) printf "%s\\n" "unsupported fixture mode" >&2; exit 1;; *) printf "%s\\n" HSQLDB_CONTRACT_ASSERTIONS_COMPLETE HSQLDB_CONTRACT_FIXTURE_COMPLETE;; esac;;',
    'NativeHookFixture) case " $* " in *" --invalid "*) printf "%s\\n" "unsupported fixture mode" >&2; exit 1;; *) printf "%s\\n" NATIVE_HOOK_ASSERTIONS_COMPLETE NATIVE_HOOK_FIXTURE_COMPLETE;; esac;;',
    'MissingTransitionNativeProbe) case " $* " in *" --invalid "*) printf "%s\\n" "unsupported fixture mode" >&2; exit 1;; *" --native-real "*) printf "%s\\n" NATIVE_MISSING_TRANSITION_PROBE_ENTERED "org.schema.schine.ai.stateMachines.FSMException: L01_NATIVE_MISSING_TRANSITION_THROWN";; *" --control-return "*|*" --missing-control-return "*) printf "%s\\n" NATIVE_MISSING_TRANSITION_PROBE_ENTERED NATIVE_MISSING_TRANSITION_POST_HANDLE_SENTINEL;; *" --native-real-control "*) printf "%s\\n" NATIVE_MISSING_TRANSITION_PROBE_ENTERED NATIVE_MISSING_TRANSITION_FATAL_CONTROL_RETURNED;; esac;;',
    'EarlyZeroExitFixture) case " $* " in *" --valid "*) printf "%s\\n" ENGINE_CONTRACT_ASSERTIONS_COMPLETE ENGINE_CONTRACT_FIXTURE_COMPLETE;; *" --nonzero "*) printf "%s\\n" ENGINE_CONTRACT_ASSERTIONS_COMPLETE ENGINE_CONTRACT_FIXTURE_COMPLETE; exit 1;; *" --invalid "*) printf "%s\\n" "unsupported fixture mode" >&2; exit 1;; *) printf "%s\\n" early-exit;; esac;;',
    '*) exec /usr/bin/java "$@";;', 'esac'
  ].join('\n').replaceAll('@{', '$' + '{');
  const quotedTmp = "'" + runnerTmp.replaceAll("'", "'\\''") + "'";
  const rmScript = ['#!/usr/bin/env bash', 'if test "$#" -ne 3 || test "$1" != -rf || test "$2" != --; then exit 97; fi', 'if test "@{3%/*}" != ' + quotedTmp + '; then exit 98; fi', 'case "@{3##*/}" in l01-engine-contract.*) ;; *) exit 98;; esac', 'case "@{L01_COVERAGE_DOUBLE:-}" in cleanup-rm-fail-control|fixture-fail-rm-fail-control) exit 1;; esac', 'exec /usr/bin/rm "$@"'].join('\n').replaceAll('@{', '$' + '{');
  writeFile(java, javaScript); writeFile(rm, rmScript); chmod(java, 0o755); chmod(rm, 0o755);
}
const controlMode = (name) => (name === 'retain-failure-cleanup-control' || name === 'fixture-fail-rm-fail-control' ? 'status-nonzero-control' : name);
export function runScenario({ name, expectedStatus, root, runner, campaignRoot, outputDirectory = campaignRoot, env = process.env, spawn = spawnSync, writeFile = writeFileSync, mkdir = mkdirSync, doubles = writeCampaignDoubles }) {
  const runnerTmp = join(campaignRoot, 'tmp'), doubleDirectory = join(campaignRoot, 'doubles');
  mkdir(runnerTmp, { recursive: true }); mkdir(outputDirectory, { recursive: true }); doubles({ directory: doubleDirectory, runnerTmp });
  const additions = { PATH: doubleDirectory + ':' + env.PATH, TMPDIR: runnerTmp, PS4: '+L01TRACE:@{BASHPID}:@{#BASH_SOURCE[@]}:@{BASH_SOURCE}:@{LINENO}: ', BASH_XTRACEFD: '3', BASH_ENV: '', L01_COVERAGE_DOUBLE: '', L01_KEEP_FIXTURE_BUILD: '0' };
  if (name !== 'normal' && name !== 'retain' && name !== 'cleanup-rm-fail-control') additions.L01_COVERAGE_DOUBLE = controlMode(name);
  if (name === 'retain' || name === 'retain-failure-cleanup-control') additions.L01_KEEP_FIXTURE_BUILD = '1';
  if (name === 'cleanup-rm-fail-control' || name === 'fixture-fail-rm-fail-control') additions.L01_COVERAGE_DOUBLE = name;
  additions.PS4 = additions.PS4.replaceAll('@{', '$' + '{');
  const result = spawn('bash', ['-x', runner], { cwd: root, encoding: 'utf8', env: { ...env, ...additions }, stdio: ['ignore', 'pipe', 'pipe', 'pipe'], timeout: 180000, maxBuffer: 32 * 1024 * 1024 });
  const stdout = result.stdout ?? '', trace = result.output?.[3] ?? '';
  writeFile(join(outputDirectory, 'bash-' + name + '.stdout'), stdout); writeFile(join(outputDirectory, 'bash-' + name + '.trace'), trace); writeFile(join(outputDirectory, 'bash-' + name + '.stderr'), result.stderr ?? '');
  if (result.error || result.status !== expectedStatus) fail(name + ' returned ' + result.status + ', expected ' + expectedStatus + ': ' + result.error);
  return { name, trace, status: result.status, retainedBuilds: retainedBuildsFrom(stdout, runnerTmp) };
}
export function validateWitnesses({ map, traces, runner }) {
  if (!same(map.scenarios, Object.keys(scenarioStatuses))) fail('map scenarios do not match the explicit campaign');
  if (!same(traces.map(({ name }) => name), map.scenarios)) fail('missing or duplicate scenario results');
  const witnessed = new Set();
  for (const result of traces) {
    if (result.status !== scenarioStatuses[result.name]) fail('unexpected scenario status ' + result.name);
    const events = traceEvents(result.trace, runner);
    for (let index = 0; index < events.length; index += 1) {
      const event = events[index], branch = map.branches[event.line];
      if (!branch) continue;
      // A callee/subshell is not an arm of its caller's decision. Stop at the
      // first peer/parent event, never borrow a later invocation's terminal.
      const next = events.slice(index + 1).find((candidate) => candidate.pid === event.pid && candidate.depth <= event.depth);
      if (!next || next.depth !== event.depth) continue;
      for (const side of ['trueLine', 'falseLine']) if (next.line === branch[side]) witnessed.add(event.line + ':' + side);
    }
  }
  for (const line of Object.keys(map.branches)) for (const side of ['trueLine', 'falseLine']) {
    if (!witnessed.has(line + ':' + side)) fail('unobserved branch outcome ' + line + ':' + side);
  }
  return witnessed;
}
export function cleanupRetainedBuilds({ builds, rm = rmSync }) { for (const build of builds) rm(build, { recursive: true, force: true }); }
export function runCampaign({ env = process.env, root = contractRoot(env), scratch = mkdtempSync(join(tmpdir(), 'l01-bash-coverage-')), outputDirectory = env.L01_BASH_COVERAGE_OUTPUT_DIR ? resolve(env.L01_BASH_COVERAGE_OUTPUT_DIR) : scratch, loadMap = loadCoverageMap, run = runScenario, copyReport = copyFileSync, cleanRetained = cleanupRetainedBuilds, remove = rmSync, log = console.log } = {}) {
  const traces = [], retained = new Set();
  try {
    const { map, runner, sourceHash } = loadMap({ root });
    for (const [name, expectedStatus] of Object.entries(scenarioStatuses)) {
      const result = run({ name, expectedStatus, root, runner, campaignRoot: join(scratch, name), outputDirectory, env });
      traces.push(result); for (const build of result.retainedBuilds) retained.add(build);
      if (name === 'retain') {
        if (result.retainedBuilds.size !== 1) fail('retain scenario must report exactly one build');
        // Retain is a real-Java run. Preserve its per-file XML before deleting
        // the private build, independently of later fault-injection reports.
        const [build] = result.retainedBuilds;
        copyReport(join(build, 'jacoco.xml'), join(outputDirectory, 'jacoco-real.xml'));
      }
    }
    validateWitnesses({ map, traces, runner });
    const hit = new Set(traces.flatMap(({ trace }) => [...traceLineNumbers(trace, runner)])), missed = map.commandLines.filter((line) => !hit.has(line));
    if (missed.length) fail('unexecuted source command lines: ' + missed.join(','));
    const expectedPhysical = new Set([...map.commandLines, ...Object.values(map.continuations).flat()]);
    const physical = physicalWitnessLines(hit, map), missedPhysical = [...expectedPhysical].filter((line) => !physical.has(line));
    if (missedPhysical.length) fail('unexecuted source physical lines: ' + missedPhysical.join(','));
    log('BASH_RUNNER_SHA256 ' + sourceHash); log('BASH_LINES_100_PERCENT ' + map.commandLines.length + '/' + map.commandLines.length);
    log('BASH_PHYSICAL_LINES_100_PERCENT ' + expectedPhysical.size + '/' + expectedPhysical.size);
    log('BASH_BRANCHES_100_PERCENT ' + Object.keys(map.branches).length * 2 + '/' + Object.keys(map.branches).length * 2); log('BASH_COVERAGE_COMPLETE');
  } finally { try { cleanRetained({ builds: retained }); } finally { remove(scratch, { recursive: true, force: true }); } }
}
export function isCli(moduleUrl, argvEntry) { return Boolean(argvEntry) && resolve(argvEntry) === fileURLToPath(moduleUrl); }
export function runCli(options) { runCampaign(options); }
if (isCli(import.meta.url, process.argv[1])) runCli();
