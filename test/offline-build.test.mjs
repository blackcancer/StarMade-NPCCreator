import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it as test } from 'mocha';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildOfflineUi, BLOCKLY_MEDIA, inlineScript } from '../ui/offlineBuild.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

function fixture(shell = '<head><!-- BLOCKLY --></head><!-- BUNDLE -->') {
  const directory = '/offline/ui', files = new Map([
    ['/offline/node_modules/blockly/package.json', JSON.stringify({ version: '10.4.3', license: 'Apache-2.0' })],
    ['/offline/node_modules/blockly/blockly.min.js', 'globalThis.Blockly = "$& </ScRiPt>";'],
    ['/offline/ui/style.css', '.test::after {content:"$&";}'],
    ['/offline/ui/shell.html', shell],
    ['/offline/ui/favicon.svg', Buffer.from('<svg/>')],
    ['/offline/ui/npccreator.svg', Buffer.from('<svg/>')],
    ...BLOCKLY_MEDIA.map(name => ['/offline/node_modules/blockly/media/' + name, Buffer.from(name)]),
  ]);
  const builds = [], writes = [], directories = [];
  return { files, builds, writes, directories, dependencies: {
    directory, readFile: path => { assert.ok(files.has(path), path); return files.get(path); },
    writeFile: (...args) => writes.push(args), mkdir: (...args) => directories.push(args),
    build: async options => { builds.push(options); return { outputFiles: [{ text: 'var bundle' + builds.length + '="$& </script>";' }] }; },
  } };
}

test('inline scripts escape mixed-case end tokens without changing string content', () => {
  assert.equal(inlineScript('let text="</ScRiPt> $&";'), '<script>\nlet text="<\\/ScRiPt> $&";\n</script>');
  assert.equal(inlineScript('let n=1;'), '<script>\nlet n=1;\n</script>');
});

test('offline build embeds exact selected scripts, CSS and three independent Workers before writing local media', async () => {
  const sample = fixture();
  assert.equal(await buildOfflineUi(sample.dependencies), '/offline/ui/index.html');
  assert.equal(sample.builds.length, 4);
  assert.equal(sample.builds[0].entryPoints[0], '/offline/ui/src/projectPreviewWorker.js');
  assert.equal(sample.builds[1].entryPoints[0], '/offline/ui/src/projectCaptureWorker.js');
  assert.equal(sample.builds[2].entryPoints[0], '/offline/ui/src/projectStoreWorker.js');
  assert.equal(sample.builds[3].entryPoints[0], '/offline/ui/src/main.js');
  assert.equal(sample.builds[3].define['globalThis.__NPCC_PREVIEW_WORKER__'], JSON.stringify('var bundle1="$& </script>";'));
  assert.equal(sample.builds[3].define['globalThis.__NPCC_CAPTURE_WORKER__'], JSON.stringify('var bundle2="$& </script>";'));
  assert.equal(sample.builds[3].define['globalThis.__NPCC_STORE_WORKER__'], JSON.stringify('var bundle3="$& </script>";'));
  assert.deepEqual(sample.directories, [['/offline/ui/assets/blockly', { recursive: true }]]);
  assert.deepEqual(sample.writes.slice(0, -1), BLOCKLY_MEDIA.map(name => ['/offline/ui/assets/blockly/' + name, Buffer.from(name)]));
  const [path, html, encoding] = sample.writes.at(-1);
  assert.equal(path, '/offline/ui/index.html'); assert.equal(encoding, 'utf8');
  assert.equal(html, '<head><script>\nglobalThis.Blockly = "$& <\\/ScRiPt>";\n</script><style>\n.test::after {content:"$&";}\n</style>\n</head><script>\nvar bundle4="$& <\\/script>";\n</script>');
  for (const options of sample.builds) {
    assert.equal(options.platform, 'browser'); assert.equal(options.write, false);
    assert.deepEqual(options.supported, { 'template-literal': false });
  }
});

test('an existing shell style is replaced, not duplicated, with exact literal CSS', async () => {
  const sample = fixture('<head><style>obsolete</style><!-- BLOCKLY --></head><!-- BUNDLE -->');
  await buildOfflineUi(sample.dependencies);
  assert.equal(sample.writes.at(-1)[1].match(/<style>/g).length, 1);
  assert.ok(sample.writes.at(-1)[1].includes('.test::after {content:"$&";}'));
  assert.ok(!sample.writes.at(-1)[1].includes('obsolete'));
});

test('unknown dependency versions and licenses are rejected before building or writing', async () => {
  for (const metadata of [{ version: '10.4.4', license: 'Apache-2.0' }, { version: '10.4.3', license: 'MIT' }]) {
    const sample = fixture(); sample.files.set('/offline/node_modules/blockly/package.json', JSON.stringify(metadata));
    await assert.rejects(buildOfflineUi(sample.dependencies), /UNQUALIFIED_BLOCKLY_BUILD/);
    assert.deepEqual(sample.builds, []); assert.deepEqual(sample.writes, []); assert.deepEqual(sample.directories, []);
  }
});

test('absent or duplicated injection markers cannot silently publish an incomplete editor', async () => {
  for (const shell of ['<!-- BUNDLE -->', '<!-- BLOCKLY -->', '<!-- BLOCKLY --><!-- BLOCKLY --><!-- BUNDLE -->', '<!-- BLOCKLY --><!-- BUNDLE --><!-- BUNDLE -->']) {
    const sample = fixture(shell);
    await assert.rejects(buildOfflineUi(sample.dependencies), /INVALID_BROWSER_BUILD_MARKER/);
    assert.deepEqual(sample.builds, []); assert.deepEqual(sample.writes, []);
  }
});

test('missing media and compiler refusal leave the output unpublished', async () => {
  const missing = fixture(); missing.files.delete('/offline/node_modules/blockly/media/sprites.svg');
  await assert.rejects(buildOfflineUi(missing.dependencies), /sprites.svg/);
  assert.deepEqual(missing.writes, []);
  const refused = fixture(); refused.dependencies.build = async () => { throw new Error('COMPILER_REFUSED'); };
  await assert.rejects(buildOfflineUi(refused.dependencies), /COMPILER_REFUSED/);
  assert.deepEqual(refused.writes, []); assert.deepEqual(refused.directories, []);
});

test('actual build wrapper produces byte-identical HTML on repeated builds and exact installed media', () => {
  execFileSync(process.execPath, ['ui/build.mjs'], { cwd: root });
  const first = readFileSync(new URL('../ui/index.html', import.meta.url));
  const logo = 'data:image/svg+xml;base64,' + readFileSync(new URL('../ui/npccreator.svg', import.meta.url)).toString('base64');
  const icon = 'data:image/svg+xml;base64,' + readFileSync(new URL('../ui/favicon.svg', import.meta.url)).toString('base64');
  assert.notEqual(logo, icon);
  assert.ok(first.includes('<link rel="icon" type="image/svg+xml" href="' + icon + '">'));
  assert.ok(!first.includes('"favicon.svg"'));
  assert.ok(first.includes('<img src="' + logo + '"'));
  assert.ok(!first.includes('"npccreator.svg"'));
  execFileSync(process.execPath, ['ui/build.mjs'], { cwd: root });
  assert.deepEqual(readFileSync(new URL('../ui/index.html', import.meta.url)), first);
  for (const name of BLOCKLY_MEDIA) {
    assert.deepEqual(readFileSync(new URL('../ui/assets/blockly/' + name, import.meta.url)),
      readFileSync(new URL('../node_modules/blockly/media/' + name, import.meta.url)));
  }
});

test('distributed browser HTML needs neither a CDN script nor remote font styles', () => {
  const html = readFileSync(new URL('../ui/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc\s*=/i);
  assert.doesNotMatch(html, /<link\b[^>]*https?:\/\//i);
});
