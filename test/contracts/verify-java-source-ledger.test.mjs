/** Regression checks for the complete, immutable L01 Java source evidence. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { verifyJavaSourceLedger } from './verify-java-source-ledger.mjs';

const root = resolve(new URL('../..', import.meta.url).pathname);
const ledgerPath = resolve(root, 'runtime/compatibility/java-source-ledger.json');
const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'));
assert.equal(ledger.schemaVersion, 3);
const sourceRoot = '/virtual/l01-java-source';
// Unit inputs are original synthetic records: no external Java source is copied.
const contents = new Map(Object.entries(ledger.anchors).map(([id, anchor]) => [anchor.path, Buffer.from(Array.from({ length: Math.max(...anchor.entries.map((entry) => entry.line)) }, (_, index) => 'fixture-record ' + id + ' line ' + (index + 1)).join('\n') + '\n')]));
const quiet = () => {};
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const fixtureDigests = new Map();
for (const anchor of Object.values(ledger.anchors)) {
  const bytes = contents.get(anchor.path);
  fixtureDigests.set(bytes.toString('utf8'), anchor.sha256);
  const lines = bytes.toString('utf8').split('\n');
  for (const entry of anchor.entries) fixtureDigests.set(lines[entry.line - 1], entry.lineSha256);
}
// Hash doubles map our original records onto reviewed fingerprints. Unknown
// bytes use real SHA-256, so corruption still exercises the rejecting paths.
const fixtureHash = (algorithm) => {
  assert.equal(algorithm, 'sha256');
  return { update: (bytes) => ({ digest: (encoding) => {
    assert.equal(encoding, 'hex');
    return fixtureDigests.get(bytes.toString('utf8')) ?? digest(bytes);
  } }) };
};

function options(candidate = ledger, overrides = {}) {
  return {
    root, sourceRoot, log: quiet, hash: fixtureHash,
    realpath: (path) => path,
    readFile: (path) => path === ledgerPath ? JSON.stringify(candidate) : contents.get(relative(sourceRoot, path)),
    spawn: (command, args) => {
      assert.equal(command, 'git');
      if (args.includes('rev-parse')) return { status: 0, stdout: ledger.revision + '\n' };
      if (args.includes('status')) return { status: 0, stdout: '' };
      assert.ok(args.includes('show'));
      const [revision, path] = args.at(-1).split(':');
      assert.equal(revision, ledger.revision);
      return { status: 0, stdout: contents.get(path) };
    },
    ...overrides
  };
}

function rejects(change, expected, overrides = {}) {
  const candidate = structuredClone(ledger);
  change(candidate);
  assert.throws(() => verifyJavaSourceLedger(options(candidate, overrides)), expected);
}

assert.equal(verifyJavaSourceLedger(options()), '6/6 PASS');
rejects((candidate) => { candidate.schemaVersion = 1; }, /schema/);
rejects((candidate) => { candidate.repository = 'https://example.invalid/unrelated'; }, /repository/);
rejects((candidate) => { candidate.revision = 'a'.repeat(40); }, /pinned revision/);
for (const invalid of [null, [], 1, {}, { ...ledger, extra: true }]) {
  assert.throws(() => verifyJavaSourceLedger(options(invalid)), /schema/);
}
rejects((candidate) => { candidate.role = ''; }, /role/);
rejects((candidate) => { candidate.role = 1; }, /role/);
for (const invalid of [null, [], 1, {}, { J1: ledger.anchors.J1 }, { ...ledger.anchors, J7: ledger.anchors.J1 }]) {
  rejects((candidate) => { candidate.anchors = invalid; }, /six Java anchors/);
}
for (const id of Object.keys(ledger.anchors)) {
  rejects((candidate) => { delete candidate.anchors[id]; }, /six Java anchors/);
  rejects((candidate) => { candidate.anchors[id].entries.pop(); }, /complete entries/);
}
rejects((candidate) => { [candidate.anchors.J1, candidate.anchors.J2] = [candidate.anchors.J2, candidate.anchors.J1]; }, /anchor path/);
for (const invalid of [null, [], 1, {}, { ...ledger.anchors.J1, extra: true }]) {
  rejects((candidate) => { candidate.anchors.J1 = invalid; }, /anchor schema/);
}
for (const path of ['', null, 17, '/tmp/a.java', '../a.java', 'src/../../a.java', 'C:\\a.java', 'src/./main/java/org/schema/game/common/data/player/dialog/DialogStateMachineFactoryEntry.java', ledger.anchors.J2.path]) {
  rejects((candidate) => { candidate.anchors.J1.path = path; }, /anchor path/);
}
for (const sha256 of ['', null, 'A'.repeat(64), 'a'.repeat(63), 1]) {
  rejects((candidate) => { candidate.anchors.J1.sha256 = sha256; }, /anchor hash/);
}
rejects((candidate) => { candidate.anchors.J1.sha256 = 'a'.repeat(64); }, /hash mismatch J1/);
for (const invalid of [null, {}, [], [...ledger.anchors.J1.entries, ...ledger.anchors.J1.entries]]) {
  rejects((candidate) => { candidate.anchors.J1.entries = invalid; }, /complete entries/);
}
for (const invalid of [null, [], {}, { ...ledger.anchors.J1.entries[0], extra: true }]) {
  rejects((candidate) => { candidate.anchors.J1.entries[0] = invalid; }, /invalid entry/);
}
for (const [field, value] of [['kind', 'unrecognized'], ['symbol', 'OtherClass'], ['lineSha256', 'a'.repeat(64)], ['line', 1], ['line', 0], ['line', -1], ['line', 1.5], ['line', null]]) {
  rejects((candidate) => { candidate.anchors.J1.entries[0][field] = value; }, /entry contract/);
}
rejects((candidate) => { candidate.anchors.J3.entries.reverse(); }, /entry contract/);

const baseline = options();
for (const result of [{ status: 0, stdout: ledger.revision, error: new Error('EPERM') }, { status: 1, stdout: '' }, { status: null, stdout: null }, { status: 0, stdout: null }, { status: 0, stdout: 'wrong\n' }]) {
  assert.throws(() => verifyJavaSourceLedger(options(ledger, { spawn: () => result })), /revision/);
}
for (const result of [{ status: 0, stdout: '', error: new Error('EPERM') }, { status: 1, stdout: '' }, { status: 0, stdout: null }, { status: 0, stdout: ' M tracked.java\n' }, { status: 0, stdout: '?? untracked.java\n' }]) {
  assert.throws(() => verifyJavaSourceLedger(options(ledger, {
    spawn: (command, args) => args.includes('status') ? result : baseline.spawn(command, args)
  })), /dirty/);
}
for (const result of [{ status: 0, stdout: Buffer.from(''), error: new Error('EPERM') }, { status: 1, stdout: Buffer.from('') }, { status: 0, stdout: null }, { status: 0, stdout: Buffer.from('different pinned bytes') }]) {
  assert.throws(() => verifyJavaSourceLedger(options(ledger, {
    spawn: (command, args) => args.includes('show') ? result : baseline.spawn(command, args)
  })), /pinned blob/);
}

const firstPath = resolve(sourceRoot, ledger.anchors.J1.path);
for (const target of ['/outside/source.java', resolve(sourceRoot, 'alternate.java')]) {
  assert.throws(() => verifyJavaSourceLedger(options(ledger, {
    realpath: (path) => path === firstPath ? target : path
  })), /physical anchor path/);
}
const accessed = [];
assert.equal(verifyJavaSourceLedger(options(ledger, {
  readFile: (path) => { accessed.push(path); return baseline.readFile(path); }
})), '6/6 PASS');
assert.deepEqual(accessed, [ledgerPath, ...Object.values(ledger.anchors).map((anchor) => resolve(sourceRoot, anchor.path))]);

// Recompute an attacker's ledger checksum: a clean-looking status cannot hide a
// modified file from the independent comparison with the immutable Git blob.
const changedLines = contents.get(ledger.anchors.J1.path).toString('utf8').split('\n');
changedLines[ledger.anchors.J1.entries[0].line - 1] = 'fixture-record deliberately changed';
const changedBytes = Buffer.from(changedLines.join('\n'));
const forgedLedger = structuredClone(ledger);
forgedLedger.anchors.J1.sha256 = digest(changedBytes);
const forgedReads = new Map([[ledgerPath, JSON.stringify(forgedLedger)], [firstPath, changedBytes]]);
rejects((candidate) => { candidate.anchors.J1.sha256 = digest(changedBytes); }, /pinned blob/, {
  readFile: (path) => forgedReads.get(path)
});

// Independently wrong source locations must fail even with matching hashes and
// a matching blob supplied by the dependency double.
for (const bytes of [changedBytes, Buffer.from('too short\n')]) {
  const candidate = structuredClone(ledger);
  candidate.anchors.J1.sha256 = digest(bytes);
  const normal = options(candidate);
  assert.throws(() => verifyJavaSourceLedger(options(candidate, {
    readFile: (path) => path === firstPath ? bytes : normal.readFile(path),
    spawn: (command, args) => args.includes('show') ? { status: 0, stdout: bytes } : normal.spawn(command, args)
  })), /unmatched J1:18/);
}

// Exercise the real checkout and CLI without modifying the Java reference.
assert.equal(verifyJavaSourceLedger(), '6/6 PASS');
const cli = spawnSync(process.execPath, [resolve(root, 'test/contracts/verify-java-source-ledger.mjs')], {
  encoding: 'utf8', env: { ...process.env, L01_SOURCE_REFERENCE: '/srv/dev/StarMade-Open' }
});
assert.equal(cli.status, 0, cli.stderr);
assert.equal(cli.error, undefined);
assert.match(cli.stdout, /^JAVA_SOURCE_LEDGER 6\/6 PASS\n$/);
console.log('JAVA_SOURCE_LEDGER_REGRESSIONS_COMPLETE');
