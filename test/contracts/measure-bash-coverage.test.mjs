/** Regression tests for measured Bash control-flow edges and campaign isolation. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as measure from './measure-bash-coverage.mjs';

const temporary = mkdtempSync(join(tmpdir(), 'l01-measure-regressions-'));
const fixtureRoot = join(temporary, 'contract');
const sourceName = 'test/contracts/run-engine-contract-fixtures.sh';
const runner = join(fixtureRoot, sourceName);
const source = '#!/usr/bin/env bash\nif [[ "${L01_COVERAGE_DOUBLE:-}" =~ ^(cleanup-rm-fail-control)?$ ]]; then\n  status=0\nelse\n  status=1\nfi\nbuild="$(mktemp -d "${TMPDIR}/l01-engine-contract.XXXXXX")"\nprintf "%s\\n" \'<report fixture="synthetic-test-only"/>\' >"${build}/jacoco.xml"\nprintf "%s\\n" "L01_FIXTURE_BUILD_RETAINED ${build}"\nexit "$status"\n';
const sourceHash = createHash('sha256').update(source).digest('hex');
const names = Object.keys(measure.scenarioStatuses);
const map = { format: 3, source: sourceName, sourceSha256: sourceHash, commandLines: [2, 3, 5, 7, 8, 9, 10], continuations: {}, branches: { 2: { trueLine: 3, falseLine: 5 } }, scenarios: names };
const quiet = () => {};
const event = (line, pid = '101', depth = 1) => '+L01TRACE:' + pid + ':' + depth + ':' + runner + ':' + line + ': command\n';
const negativeName = 'status-nonzero-control';
const tracesFor = (negativeTrace = event(2) + event(5)) => names.map((name) => ({
  name, status: measure.scenarioStatuses[name],
  trace: new Map([['normal', event(2) + event(3)], [negativeName, negativeTrace]]).get(name) ?? '', retainedBuilds: new Set()
}));
const validate = (traces) => measure.validateWitnesses({ map, traces, runner });
const runNode = (args, env = {}) => {
  const result = spawnSync(process.execPath, args, { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 30_000 });
  assert.equal(result.error, undefined);
  return result;
};
const mapFailure = (change, expected) => {
  const candidate = structuredClone(map);
  change(candidate);
  assert.throws(() => measure.loadCoverageMap({ root: fixtureRoot, readFile: (path) => path === runner ? Buffer.from(source) : JSON.stringify(candidate) }), expected);
};

try {
  mkdirSync(dirname(runner), { recursive: true });
  writeFileSync(runner, source); chmodSync(runner, 0o755);
  writeFileSync(join(dirname(runner), 'bash-coverage-map.json'), JSON.stringify(map));

  assert.deepEqual(measure.structuralInventory(source), { commandLines: [2, 3, 5, 7, 8, 9, 10], continuations: {}, branchLines: [2], branches: { 2: { trueLine: 3, falseLine: 5 } } });
  const nested = '# comment\nf() {\n  :\n}\nif true; then\n  if false; then\n    :\n  else\n    :\n  fi\n  :\nelse\n  :\nfi\n';
  assert.deepEqual(measure.structuralInventory(nested), { commandLines: [3, 5, 6, 7, 9, 11, 13], continuations: {}, branchLines: [5, 6], branches: { 5: { trueLine: 6, falseLine: 13 }, 6: { trueLine: 7, falseLine: 9 } } });
  const continued = "printf \\\n  '%s\\n' \\\n  value\nprintf done\n";
  assert.deepEqual(measure.structuralInventory(continued), { commandLines: [1, 4], continuations: { 1: [2, 3] }, branchLines: [], branches: {} });
  assert.deepEqual(measure.structuralInventory('printf \\'), { commandLines: [1], continuations: { 1: [] }, branchLines: [], branches: {} });
  assert.deepEqual(measure.structuralInventory('# comment \\\nprintf omitted\n'), { commandLines: [2], continuations: {}, branchLines: [], branches: {} });
  assert.deepEqual(measure.structuralInventory('# comment \\\nprintf \\\n value\n'), { commandLines: [2], continuations: { 2: [3] }, branchLines: [], branches: {} });
  assert.deepEqual(measure.structuralInventory('printf \\\n# comment \\\nprintf next\n'), { commandLines: [1, 3], continuations: { 1: [] }, branchLines: [], branches: {} });
  assert.throws(() => measure.structuralInventory('if true; then\n'), /invalid Bash syntax/);
  assert.throws(() => measure.structuralInventory('if true; then\n :\nfi\n'), /two explicit nonempty arms/);
  assert.deepEqual(measure.structuralInventory('if true; then\n# comment \\\n :\nelse\n :\nfi\n'), { commandLines: [1, 3, 5], continuations: {}, branchLines: [1], branches: { 1: { trueLine: 3, falseLine: 5 } } });
  assert.throws(() => measure.structuralInventory('if true\nthen\n :\nelse\n :\nfi\n'), /single-line condition/);
  for (const unsupported of ['for i in a; do :; done', 'while false; do :; done', 'until true; do :; done', 'case x in x) :;; esac', 'select x in a; do break; done', '! true', 'test 1 = 1', '[ 1 = 1 ]', '[[ 1 = 1 ]]', 'true && false', 'true || false', 'true;', 'if true; then :; else :; fi']) {
    assert.throws(() => measure.structuralInventory(unsupported), /unsupported Bash control flow/);
  }

  assert.equal(measure.contractRoot({}, fixtureRoot), fixtureRoot);
  assert.equal(measure.contractRoot({ L01_CONTRACT_ROOT: fixtureRoot, L01_MEASURE_TEST_MODE: '1' }), fixtureRoot);
  assert.throws(() => measure.contractRoot({ L01_CONTRACT_ROOT: fixtureRoot }), /only in test mode/);
  assert.equal(measure.isCli(import.meta.url, undefined), false);
  assert.equal(measure.isCli(import.meta.url, runner), false);
  assert.equal(measure.isCli(import.meta.url, new URL(import.meta.url).pathname), true);
  assert.equal(measure.loadCoverageMap({ root: fixtureRoot }).sourceHash, sourceHash);
  mapFailure((candidate) => { candidate.format = 2; }, /format/);
  mapFailure((candidate) => { candidate.source = 'other.sh'; }, /source/);
  mapFailure((candidate) => { candidate.sourceSha256 = 'bad'; }, /hash/);
  for (const value of [null, []]) mapFailure((candidate) => { candidate.commandLines = value; }, /command denominator/);
  for (const value of [null, {}]) mapFailure((candidate) => { candidate.branches = value; }, /branch denominator/);
  mapFailure((candidate) => { candidate.commandLines = [2, 3]; }, /canonical/);
  mapFailure((candidate) => { candidate.continuations = { 2: [3] }; }, /canonical/);
  mapFailure((candidate) => { candidate.branches[2].falseLine = 3; }, /canonical/);
  mapFailure((candidate) => { candidate.scenarios = []; }, /scenarios/);

  assert.deepEqual(measure.traceEvents('diagnostic ' + runner + ':999:\n' + event(2) + event(3).replace(runner, '/another/runner') + '+' + event(5, '202', 2), runner), [{ pid: '101', depth: 1, line: 2 }, { pid: '202', depth: 2, line: 5 }]);
  assert.deepEqual([...measure.traceLineNumbers(event(2) + event(2) + event(5), runner)], [2, 5]);
  assert.deepEqual([...measure.physicalWitnessLines(new Set([1]), { commandLines: [1, 4], continuations: { 1: [2, 3] } })], [1, 2, 3]);
  assert.deepEqual([...measure.physicalWitnessLines(new Set([4]), { commandLines: [1, 4], continuations: { 1: [2, 3] } })], [4]);
  assert.equal(validate(tracesFor()).size, 2);
  assert.throws(() => measure.validateWitnesses({ map: { ...map, scenarios: [] }, traces: [], runner }), /scenarios/);
  assert.throws(() => validate(tracesFor().slice(1)), /missing or duplicate/);
  const duplicate = tracesFor(); duplicate[1].name = duplicate[0].name;
  assert.throws(() => validate(duplicate), /missing or duplicate/);
  const wrongStatus = tracesFor(); wrongStatus[0].status = 1;
  assert.throws(() => validate(wrongStatus), /unexpected scenario status/);
  for (const incomplete of [event(2), event(2) + event(5, '202'), event(2) + event(5, '101', 2), event(2, '101', 2) + event(99, '101', 1) + event(5, '101', 2), event(2) + event(99) + event(5)]) {
    assert.throws(() => validate(tracesFor(incomplete)), /unobserved branch outcome 2:falseLine/);
  }
  assert.equal(validate(tracesFor(event(2) + event(99, '101', 2) + event(5))).size, 2);
  assert.equal(validate(tracesFor(event(2) + event(99, '202') + event(5))).size, 2);
  const onlyFalse = tracesFor(); onlyFalse[0].trace = '';
  assert.throws(() => validate(onlyFalse), /unobserved branch outcome 2:trueLine/);

  const safeTmp = join(temporary, 'retained'), safeBuild = join(safeTmp, 'l01-engine-contract.safe');
  assert.deepEqual([...measure.retainedBuildsFrom('no marker\nL01_FIXTURE_BUILD_RETAINED ' + safeBuild + '\nL01_FIXTURE_BUILD_RETAINED ' + safeBuild + '\n', safeTmp)], [safeBuild]);
  for (const unsafe of [join(temporary, 'l01-engine-contract.outside'), join(safeTmp, 'unrelated')]) {
    assert.throws(() => measure.retainedBuildsFrom('L01_FIXTURE_BUILD_RETAINED ' + unsafe + '\n', safeTmp), /unsafe retained build/);
  }
  mkdirSync(safeBuild, { recursive: true });
  measure.cleanupRetainedBuilds({ builds: new Set([safeBuild]) });
  assert.equal(existsSync(safeBuild), false);

  const realTraces = [];
  for (const [name, expectedStatus] of Object.entries(measure.scenarioStatuses)) {
    const result = measure.runScenario({ name, expectedStatus, root: fixtureRoot, runner, campaignRoot: join(temporary, 'individual', name), env: { ...process.env, BASH_ENV: '/not-allowed', L01_COVERAGE_DOUBLE: 'inherited-garbage', L01_KEEP_FIXTURE_BUILD: '1' } });
    assert.equal(result.status, expectedStatus);
    assert.ok(measure.traceLineNumbers(result.trace, runner).has(2));
    realTraces.push(result);
  }
  assert.equal(validate(realTraces).size, 2);
  const writes = [];
  const scenarioOptions = { name: 'normal', expectedStatus: 0, root: fixtureRoot, runner, campaignRoot: join(temporary, 'fake-scenario'), mkdir: quiet, doubles: quiet, writeFile: (...args) => writes.push(args) };
  for (const result of [{ status: 1 }, { status: 0, error: new Error('EPERM') }]) {
    assert.throws(() => measure.runScenario({ ...scenarioOptions, spawn: () => result }), /returned/);
  }
  assert.equal(measure.runScenario({ ...scenarioOptions, spawn: () => ({ status: 0 }) }).trace, '');
  assert.equal(measure.runScenario({ ...scenarioOptions, spawn: () => ({ status: 0, output: [] }) }).trace, '');
  assert.ok(writes.some(([path]) => path.endsWith('.stderr')));

  const doubledTmp = join(temporary, "doubled'tmp"), doubles = join(temporary, 'doubles');
  mkdirSync(doubledTmp);
  measure.writeCampaignDoubles({ directory: doubles, runnerTmp: doubledTmp });
  const doubleRun = (program, args, mode = '') => {
    const result = spawnSync(join(doubles, program), args, { encoding: 'utf8', env: { ...process.env, L01_COVERAGE_DOUBLE: mode }, timeout: 30_000 });
    assert.equal(result.error, undefined);
    return result;
  };
  for (const mode of ['', 'unrecognized-control']) {
    const version = doubleRun('java', ['-version'], mode);
    assert.equal(version.status, 0); assert.match(version.stderr, /version/);
    assert.equal(version.stderr.includes('L01_CONTROL_DOUBLE'), mode !== '');
  }
  assert.equal(doubleRun('java', ['-m', 'unused.compiler'], 'controlled').status, 0);
  const javaCases = [
    ['status-nonzero-control', 'EngineContractFixture', [], 1, ''],
    ['fixture-fail-rm-fail-control', 'EngineContractFixture', [], 1, ''],
    ['marker-missing-control', 'EngineContractFixture', [], 0, 'ENGINE_CONTRACT_ASSERTIONS_COMPLETE\n'],
    ['assertions-missing-control', 'EngineContractFixture', [], 0, 'ENGINE_CONTRACT_FIXTURE_COMPLETE\n'],
    ['nonzero-accepted-control', 'EarlyZeroExitFixture', ['--nonzero'], 0, 'ENGINE_CONTRACT_ASSERTIONS_COMPLETE\nENGINE_CONTRACT_FIXTURE_COMPLETE\n'],
    ['invalid-message-control', 'EngineContractFixture', ['--unsupported'], 1, ''],
    ['invalid-zero-control', 'EngineContractFixture', ['--invalid'], 0, 'unsupported fixture mode\n'],
    ['native-real-nonzero-control', 'MissingTransitionNativeProbe', ['--native-real'], 1, ''],
    ['native-control-return-nonzero-control', 'MissingTransitionNativeProbe', ['--control-return'], 1, ''],
    ['native-missing-control-return-nonzero-control', 'MissingTransitionNativeProbe', ['--missing-control-return'], 1, ''],
    ['native-real-control-nonzero-control', 'MissingTransitionNativeProbe', ['--native-real-control'], 1, ''],
    ['early-valid-control', 'EarlyZeroExitFixture', ['--valid'], 0, 'early-exit\n']
  ];
  for (const [mode, fixture, args, status, stdout] of javaCases) {
    const result = doubleRun('java', [fixture, ...args], mode);
    assert.equal(result.status, status); assert.equal(result.stdout, stdout);
  }
  assert.match(doubleRun('java', ['MissingTransitionNativeProbe', '--native-real'], 'fatal-sentinel-control').stdout, /NATIVE_MISSING_TRANSITION_FATAL_CONTROL_RETURNED/);
  for (const [mode, missed] of [['controlled', '0'], ['jacoco-branch-control', '1'], ['early-valid-control', '0']]) {
    const report = join(temporary, mode + '.xml');
    assert.equal(doubleRun('java', ['-jar', 'cli.jar', '--xml', report], mode).status, 0);
    assert.ok(readFileSync(report, 'utf8').includes('type="BRANCH" missed="' + missed + '"'));
  }
  const lineReport = join(temporary, 'line.xml');
  assert.equal(doubleRun('java', ['-jar', 'cli.jar', '--xml', lineReport], 'jacoco-line-control').status, 0);
  assert.match(readFileSync(lineReport, 'utf8'), /type="LINE" missed="1"/);

  const safeDelete = join(doubledTmp, 'l01-engine-contract.delete');
  mkdirSync(safeDelete);
  assert.equal(doubleRun('rm', ['-rf', '--', safeDelete], 'cleanup-rm-fail-control').status, 1);
  assert.equal(existsSync(safeDelete), true);
  assert.equal(doubleRun('rm', ['-rf', '--', safeDelete]).status, 0);
  assert.equal(existsSync(safeDelete), false);
  assert.equal(doubleRun('rm', ['-rf', safeDelete]).status, 97);
  const protectedDir = join(doubledTmp, 'protected');
  mkdirSync(protectedDir);
  assert.equal(doubleRun('rm', ['-rf', '--', protectedDir]).status, 98);
  const traversalBase = join(doubledTmp, 'l01-engine-contract.base');
  mkdirSync(traversalBase);
  assert.equal(doubleRun('rm', ['-rf', '--', traversalBase + '/../protected']).status, 98);
  assert.equal(existsSync(protectedDir), true);

  const captured = [];
  const campaignScratch = join(temporary, 'campaign-success');
  measure.runCampaign({ root: fixtureRoot, scratch: campaignScratch, log: (line) => captured.push(line) });
  assert.ok(captured.includes('BASH_BRANCHES_100_PERCENT 2/2'));
  assert.ok(captured.includes('BASH_LINES_100_PERCENT 7/7'));
  assert.equal(existsSync(campaignScratch), false);
  const output = join(temporary, 'persistent-output');
  measure.runCampaign({ root: fixtureRoot, scratch: join(temporary, 'campaign-output'), env: { ...process.env, L01_BASH_COVERAGE_OUTPUT_DIR: output }, log: quiet });
  assert.ok(readFileSync(join(output, 'bash-normal.trace'), 'utf8').includes('L01TRACE:'));
  assert.equal(readFileSync(join(output, 'jacoco-real.xml'), 'utf8'), '<report fixture="synthetic-test-only"/>\n');

  const fakeRuns = new Map(tracesFor().map((trace) => [trace.name, trace]));
  fakeRuns.get('normal').trace += [7, 8, 9, 10].map((line) => event(line)).join('');
  fakeRuns.get('retain').retainedBuilds.add(safeBuild);
  const copies = [];
  const fakeCampaign = { root: fixtureRoot, scratch: join(temporary, 'synthetic'), outputDirectory: temporary, run: ({ name }) => fakeRuns.get(name), copyReport: (...paths) => copies.push(paths), log: quiet };
  assert.throws(() => measure.runCampaign({ ...fakeCampaign, loadMap: () => ({ map: { ...map, commandLines: [...map.commandLines, 99] }, runner, sourceHash }) }), /unexecuted source command lines: 99/);
  assert.throws(() => measure.runCampaign({ ...fakeCampaign, loadMap: () => ({ map: { ...map, continuations: { 99: [100] } }, runner, sourceHash }) }), /unexecuted source physical lines: 100/);
  mkdirSync(safeBuild, { recursive: true });
  fakeRuns.get('normal').retainedBuilds.add(safeBuild);
  measure.runCampaign({ ...fakeCampaign, loadMap: () => ({ map, runner, sourceHash }) });
  assert.equal(existsSync(safeBuild), false);
  assert.deepEqual(copies[0], [join(safeBuild, 'jacoco.xml'), join(temporary, 'jacoco-real.xml')]);
  for (const builds of [new Set(), new Set([safeBuild, join(safeTmp, 'l01-engine-contract.second')])]) {
    const badRetain = { ...fakeRuns.get('retain'), retainedBuilds: builds };
    assert.throws(() => measure.runCampaign({ ...fakeCampaign, loadMap: () => ({ map, runner, sourceHash }), run: ({ name }) => name === 'retain' ? badRetain : fakeRuns.get(name) }), /exactly one build/);
  }
  const failedCopy = join(temporary, 'failed-copy'); mkdirSync(failedCopy);
  assert.throws(() => measure.runCampaign({ ...fakeCampaign, scratch: failedCopy, loadMap: () => ({ map, runner, sourceHash }), copyReport: () => { throw new Error('copy rejected'); } }), /copy rejected/);
  assert.equal(existsSync(failedCopy), false);
  const failedScratch = join(temporary, 'failed-map'); mkdirSync(failedScratch);
  assert.throws(() => measure.runCampaign({ ...fakeCampaign, scratch: failedScratch, loadMap: () => { throw new Error('map rejected'); } }), /map rejected/);
  assert.equal(existsSync(failedScratch), false);
  const cleanupScratch = join(temporary, 'failed-cleanup'); mkdirSync(cleanupScratch);
  assert.throws(() => measure.runCampaign({ ...fakeCampaign, scratch: cleanupScratch, loadMap: () => ({ map, runner, sourceHash }), cleanRetained: () => { throw new Error('cleanup rejected'); } }), /cleanup rejected/);
  assert.equal(existsSync(cleanupScratch), false);

  const cliEnv = { L01_CONTRACT_ROOT: fixtureRoot, L01_MEASURE_TEST_MODE: '1' };
  const cliPath = new URL('./measure-bash-coverage.mjs', import.meta.url).pathname;
  const cli = runNode([cliPath], cliEnv);
  assert.equal(cli.status, 0, cli.stderr); assert.match(cli.stdout, /BASH_COVERAGE_COMPLETE/);
  const noBash = runNode([cliPath], { ...cliEnv, PATH: '/l01-intentionally-missing-bin' });
  assert.equal(noBash.status, 1); assert.match(noBash.stderr, /unavailable Bash/);
  console.log('BASH_COVERAGE_REGRESSIONS_COMPLETE');
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
