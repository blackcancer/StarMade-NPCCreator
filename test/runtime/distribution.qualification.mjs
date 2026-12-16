/** Rebuild the npm archive twice, verify its exact contents and exercise the isolated CLI. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BLOCKLY_MEDIA } from '../../ui/offlineBuild.mjs';
import { campaignProjectFixture } from '../campaign-fixtures.ts';
import { serializeNpcProject } from '../../src/project/NpcProject.ts';

const digest = data => createHash('sha256').update(data).digest('hex');
const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const regularFiles = directory => readdirSync(directory, { recursive: true })
  .filter(name => lstatSync(join(directory, name)).isFile());

// Derive build paths from authored inputs. A stale compiler output cannot authorize itself.
const expectedFiles = [
  'package.json', 'LICENSE', 'README.md', 'CHANGELOG.md',
  ...['API', 'EXAMPLES', 'GUIDE', 'LIVE_AUTOMATION', 'SEQUENCES', 'OPTIONAL_EVENT_BRIDGE', 'SIMULATION',
    'OFFLINE_DISTRIBUTION', 'QUALIFICATION_030511'].map(name => 'docs/' + name + '.md'),
  'ui/index.html', 'ui/npccreator.svg', 'ui/favicon.svg', 'ui/THIRD_PARTY_NOTICES.txt', ...BLOCKLY_MEDIA.map(name => 'ui/assets/blockly/' + name),
  ...regularFiles('src').filter(name => !/\.d\.[cm]?ts$/.test(name)).map(name => {
    assert.match(name, /^[A-Za-z0-9_/]+\.ts$/);
    return 'dist/' + name.slice(0, -3);
  }).flatMap(stem => [stem + '.js', stem + '.d.ts']),
  ...['luaparse', 'saxes', 'xmlchars'].flatMap(dependency => {
    const base = 'node_modules/' + dependency;
    assert.equal(JSON.parse(readFileSync(base + '/package.json')).version, lock.packages[base].version);
    return regularFiles(base).map(name => base + '/' + name);
  }),
].sort();

function checkEntries(entries) {
  const names = new Set();
  let total = 0;
  for (const { path, size } of entries) {
    assert.match(path, /^[a-zA-Z0-9_-][a-zA-Z0-9_./-]*$/, 'unsafe name');
    assert.ok(path.split('/').every(part => !['', '.', '..'].includes(part)), 'unsafe path');
    assert.doesNotMatch(path, /\.(java|jar|class|pem|key|env)$/i, 'private file');
    assert.ok(!names.has(path.toLowerCase()), 'duplicate path');
    names.add(path.toLowerCase());
    assert.ok(Number.isSafeInteger(size) && size > 0 && size <= 8 * 1024 * 1024, 'invalid size');
    total += size;
  }
  assert.ok(total <= 16 * 1024 * 1024, 'archive too large');
  assert.deepEqual(entries.map(row => row.path).sort(), expectedFiles);
}

test('rejects unsafe, duplicate, private, stale and oversized archive members', () => {
  const entry = (path, size = 1) => ({ path, size });
  assert.throws(() => checkEntries([entry('/absolute')]), /unsafe name/);
  assert.throws(() => checkEntries([entry('dist/../file')]), /unsafe path/);
  assert.throws(() => checkEntries([entry('a'), entry('A')]), /duplicate path/);
  assert.throws(() => checkEntries([entry('dist/vendor.jar')]), /private file/);
  for (const size of [NaN, 0, 9000000]) assert.throws(() => checkEntries([entry('a', size)]), /invalid size/);
  assert.throws(() => checkEntries(['a', 'b', 'c'].map(name => entry(name, 6000000))), /archive too large/);
  assert.throws(() => checkEntries([...expectedFiles, 'dist/obsolete.js'].map(name => entry(name))), assert.AssertionError);
});

test('two deterministic archives contain only the shipping tree and run outside the checkout', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-distribution-'));
  const invoke = (command, args, cwd = scratch, status = 0) => {
    const result = spawnSync(command, args, { cwd, encoding: 'utf8', timeout: 60000, maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '', npm_config_offline: 'true' } });
    assert.equal(result.error, undefined);
    assert.equal(result.status, status, result.stderr);
    return result.stdout;
  };
  try {
    assert.equal(manifest.version, lock.version);
    assert.equal(manifest.version, lock.packages[''].version);
    const pack = () => {
      const [report] = JSON.parse(invoke('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', scratch], process.cwd()));
      assert.equal(report.filename, manifest.name + '-' + manifest.version + '.tgz');
      checkEntries(report.files);
      const bytes = readFileSync(join(scratch, report.filename));
      assert.equal(bytes.length, report.size);
      return { report, sha256: digest(bytes) };
    };
    const first = pack();
    assert.deepEqual(pack(), first);
    const { filename, files } = first.report;
    // This is a local npm output. Check tar paths and reject links before extraction.
    const listing = invoke('tar', ['--quoting-style=escape', '-tzvf', filename]).trimEnd().split('\n');
    const names = listing.map(line => {
      assert.match(line, /^-[-rwx]{9}\s+\S+\s+\d+\s+\S+\s+\S+\s+package\/[A-Za-z0-9_./-]+$/);
      return line.slice(line.indexOf('package/') + 8);
    });
    assert.deepEqual(names.sort(), expectedFiles);
    invoke('tar', ['--no-same-owner', '-xzf', filename]);
    const directory = join(scratch, 'package');
    const entries = files.map(({ path, size }) => {
      const bytes = readFileSync(join(directory, path));
      assert.equal(bytes.length, size, path);
      assert.equal(digest(bytes), digest(readFileSync(path)), path);
      return { path, size, sha256: digest(bytes) };
    });
    // Pinned from the locked production-only files. Extra local dependency files
    // must not be approved just because npm also included them in its listing.
    const bundled = entries.filter(row => row.path.startsWith('node_modules/')).map(row => [row.path, row.sha256]).sort();
    assert.equal(digest(JSON.stringify(bundled)), 'e3378d9c5bfd1c6101f8627ab9062ec5c3bbdc31814c0d15f118b99b88f4316a');
    const project = campaignProjectFixture();
    writeFileSync(join(scratch, 'previous.json'), serializeNpcProject(project));
    project.semantics.texts[0].values.en = 'Deployment test 🛰';
    writeFileSync(join(scratch, 'current.json'), serializeNpcProject(project));
    const cli = ['package/dist/cli/main.js'];
    const flags = ['current.json', '--dialogue', 'dialogue-recruiter', '--locale', 'en'];
    invoke(process.execPath, [...cli, 'project-validate', 'current.json']);
    const output = invoke(process.execPath, [...cli, 'project-pack', ...flags]);
    const args = [...cli, 'project-plan', ...flags, '--previous', 'previous.json', '--out', 'review.json'];
    invoke(process.execPath, args);
    const review = readFileSync(join(scratch, 'review.json'), 'utf8');
    const plan = JSON.parse(review);
    assert.equal(plan.current.packageSha256, digest(output));
    assert.deepEqual(plan.changes.changed, ['dialogue-recruiter']);
    assert.equal(plan.current.scripts.length, 3);
    for (const [i, script] of JSON.parse(output).scripts.entries()) {
      assert.equal(plan.current.scripts[i].luaSha256, digest(script.lua));
      assert.ok(script.sourceMap.length);
    }
    invoke(process.execPath, args, scratch, 2);
    assert.equal(readFileSync(join(scratch, 'review.json'), 'utf8'), review);
    const receipt = { filename, sha256: first.sha256, packageSha256: digest(output), entries };
    writeFileSync('coverage/distribution-manifest.json', JSON.stringify(receipt, null, 2) + '\n');
    console.log(JSON.stringify({ filename, sha256: first.sha256, files: entries.length, scripts: plan.current.scripts.length }));
  } finally { rmSync(scratch, { recursive: true, force: true }); }
});
