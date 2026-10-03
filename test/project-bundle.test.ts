import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { projectBackup, projectDigest, validateProjectBundle, PROJECT_BUNDLE_LIMITS } from '../src/project/ProjectBundle.js';
import { createNpcProject, loadNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';
import { PROJECT_LIMITS, ProjectError } from '../src/project/ProjectSchema.js';
import type { NpcProject, ProjectTargets } from '../src/project/ProjectTypes.js';

const targets: ProjectTargets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
const abcHash = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const hostDigest = async (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
type ResourceFixture = { path: string; bytes: Uint8Array; private?: boolean };

/** Metadata and encoded fixtures come from Node crypto/Buffer, not the validator under test. */
function fixture(files: readonly ResourceFixture[] = [{ path: 'data/sample.txt', bytes: new TextEncoder().encode('abc') }]) {
  const empty = createNpcProject('Backup fixture', targets, () => 'project');
  const project: NpcProject = { ...empty, semantics: { ...empty.semantics, resources: files.map((file, index) => ({
    id: 'resource-' + index, path: file.path, bytes: file.bytes.length,
    sha256: createHash('sha256').update(file.bytes).digest('hex'), private: file.private ?? false,
  })) } };
  return { project, backup: projectBackup(project, files.map(file => ({ path: file.path, encoding: 'base64',
    content: Buffer.from(file.bytes).toString('base64') }))) };
}
const fresh = () => structuredClone(fixture().backup);
const code = (expected: string) => (error: unknown) => error instanceof ProjectError && error.code === expected;

describe('Validated project backup bundles', () => {
  it('snapshots all entry metadata before real WebCrypto yields to caller mutation', async () => {
    const { backup } = fixture([{ path: 'first.txt', bytes: new TextEncoder().encode('abc') },
      { path: 'second.txt', bytes: new TextEncoder().encode('def') }]);
    const pending = validateProjectBundle(backup);
    (backup.entries[0] as any).path = '../../outside.txt';
    (backup.entries[1] as any).path = '../../later.txt';
    (backup.entries[1] as any).content = 'not canonical base64';
    (backup as any).document = '{"format":"future"}';
    const admitted = await pending;
    assert.deepEqual(admitted.entries.map(entry => entry.path), ['first.txt', 'second.txt']);
    assert.deepEqual(admitted.entries.map(entry => new TextDecoder().decode(entry.bytes)), ['abc', 'def']);
    assert.equal(admitted.project.project.id, 'project');
  });

  it('isolates admitted resource bytes from an asynchronous digest provider retaining or mutating its input', async () => {
    const { backup } = fixture();
    let retained: Uint8Array;
    const admitted = await validateProjectBundle(backup, false, async bytes => {
      retained = bytes;
      const hash = await hostDigest(bytes); bytes.fill(0);
      (backup.entries[0] as any).path = '../../provider.txt';
      return hash;
    });
    retained!.fill(255);
    assert.equal(admitted.entries[0].path, 'data/sample.txt');
    assert.equal(new TextDecoder().decode(admitted.entries[0].bytes), 'abc');
    assert.equal(await hostDigest(admitted.entries[0].bytes), abcHash);
  });
  it('round-trips the complete declared resource budget independently of the embedded document ceiling', async function () {
    this.timeout(30000);
    const bytes = Buffer.alloc(PROJECT_LIMITS.resourceBytes, 97);
    const { backup, project } = fixture(['first.bin', 'second.bin', 'third.bin'].map(path => ({ path, bytes })));
    assert.deepEqual(loadNpcProject(backup.document).diagnostics, []);
    assert.equal(project.semantics.resources.reduce((total, resource) => total + resource.bytes, 0), PROJECT_LIMITS.resourcesBytes);
    const encoded = new TextEncoder().encode(JSON.stringify(backup));
    assert.ok(encoded.length > PROJECT_LIMITS.bytes); assert.ok(encoded.length < PROJECT_BUNDLE_LIMITS.bytes);
    const restored = await validateProjectBundle(JSON.parse(new TextDecoder().decode(encoded)), false, hostDigest);
    assert.equal(restored.entries.reduce((total, entry) => total + entry.bytes.length, 0), PROJECT_LIMITS.resourcesBytes);
    assert.ok(restored.entries.every(entry => createHash('sha256').update(entry.bytes).digest('hex') === createHash('sha256').update(bytes).digest('hex')));
    const tooLargeDocument = { ...backup, document: ' '.repeat(PROJECT_LIMITS.bytes + 1) };
    await assert.rejects(validateProjectBundle(tooLargeDocument, false, hostDigest), code('PROJECT_INVALID_BUNDLE_DOCUMENT'));
  });
  it('snapshots the full business document and independently restores canonical resources', async () => {
    const { project, backup } = fixture();
    assert.equal(backup.format, 'npc-project-backup'); assert.equal(backup.version, 1);
    assert.equal(loadNpcProject(backup.document).project?.project.name, 'Backup fixture');
    assert.equal(project.semantics.resources[0].sha256, abcHash);
    const restored = await validateProjectBundle(backup);
    assert.equal(restored.project.project.id, 'project');
    assert.deepEqual(restored.entries.map(entry => ({ path: entry.path, bytes: [...entry.bytes] })),
      [{ path: 'data/sample.txt', bytes: [97, 98, 99] }]);
    assert.deepEqual(backup.entries, [{ path: 'data/sample.txt', encoding: 'base64', content: 'YWJj' }]);
    assert.equal(createHash('sha256').update(restored.entries[0].bytes).digest('hex'), abcHash);
    restored.entries[0].bytes[0] = 0;
    assert.equal(backup.entries[0].content, 'YWJj', 'decoded buffers must not alias the original encoded source');
    assert.equal((await validateProjectBundle(backup)).entries[0].bytes[0], 97);
    assert.equal(backup.document, serializeNpcProject(project));
  });

  it('backs up preserved originals and future definitions as data rather than executable admission', async () => {
    const empty = createNpcProject('Private authoring backup', targets, () => 'project');
    const source = 'function unknown() return "café 😀" end\r\n';
    const project: NpcProject = { ...empty, semantics: { ...empty.semantics,
      modules: [{ id: 'module', name: 'Later feature', version: '2', profile: 'future-module/v2', definition: { retained: true } }] },
      preservation: { ...empty.preservation, originals: [{ id: 'original', kind: 'lua', source }] } };
    const backup = projectBackup(project, []), restored = await validateProjectBundle(backup);
    assert.equal(restored.project.preservation.originals[0].source, source);
    assert.deepEqual(restored.project.semantics.modules[0].definition, { retained: true });
    assert.deepEqual(restored.entries, []);
    assert.equal(Object.hasOwn(backup, 'qualified'), false);
    assert.equal(Object.hasOwn(backup, 'deployment'), false);
  });

  it('restores empty resources, both canonical padding forms and the complete base64 alphabet', async () => {
    const files = [
      { path: 'empty', bytes: new Uint8Array() },
      { path: 'one', bytes: new Uint8Array([97]) },
      { path: 'two', bytes: new Uint8Array([97, 98]) },
      { path: 'binary', bytes: new Uint8Array([251, 255, 254]) },
    ];
    const { backup } = fixture(files);
    assert.deepEqual(backup.entries.map(entry => entry.content), ['', 'YQ==', 'YWI=', '+//+']);
    const restored = await validateProjectBundle(backup, false, hostDigest);
    assert.deepEqual(restored.entries.map(entry => [...entry.bytes]), [[], [97], [97, 98], [251, 255, 254]]);
  });

  it('permits entry reorder without mismatching resource identities, sizes or content', async () => {
    const { backup } = fixture([{ path: 'first.txt', bytes: new Uint8Array([97]) }, { path: 'second.txt', bytes: new Uint8Array([98, 99]) }]);
    const reordered = { ...backup, entries: [...backup.entries].reverse() };
    const restored = await validateProjectBundle(reordered, false, hostDigest);
    assert.deepEqual(restored.entries.map(entry => ({ path: entry.path, bytes: [...entry.bytes] })),
      [{ path: 'second.txt', bytes: [98, 99] }, { path: 'first.txt', bytes: [97] }]);
  });

  const malformed: { name: string; input: () => unknown }[] = [
    { name: 'null envelope', input: () => null },
    { name: 'scalar envelope', input: () => 'npc-project-backup' },
    { name: 'wrong format', input: () => ({ ...fresh(), format: 'executable-package' }) },
    { name: 'future backup version', input: () => ({ ...fresh(), version: 2 }) },
    { name: 'nontext document', input: () => ({ ...fresh(), document: 1 }) },
    { name: 'nonarray entries', input: () => ({ ...fresh(), entries: {} }) },
    { name: 'unknown envelope field', input: () => ({ ...fresh(), command: 'never execute' }) },
  ];
  for (const example of malformed) it('rejects ' + example.name, async () => {
    await assert.rejects(validateProjectBundle(example.input()), code('PROJECT_INVALID_BUNDLE'));
  });

  it('blocks invalid/future and semantically invalid documents while leaving the original backup untouched', async () => {
    for (const document of ['{broken', '{"format":"npc-project","schemaVersion":999}', JSON.stringify({ ...fixture().project,
      presentation: { ...fixture().project.presentation, bindings: { missing: 'block' } } })]) {
      const backup = { ...fresh(), document };
      await assert.rejects(validateProjectBundle(backup), code('PROJECT_INVALID_BUNDLE_DOCUMENT'));
      assert.equal(backup.document, document);
    }
  });

  it('requires exactly one entry for every declared resource, including empty projects', async () => {
    const backup = fresh();
    await assert.rejects(validateProjectBundle({ ...backup, entries: [] }), code('PROJECT_BUNDLE_RESOURCE_COUNT'));
    await assert.rejects(validateProjectBundle({ ...backup, entries: [...backup.entries, { ...backup.entries[0] }] }), code('PROJECT_BUNDLE_RESOURCE_COUNT'));
    const empty = fixture([]).backup;
    await assert.rejects(validateProjectBundle({ ...empty, entries: backup.entries }), code('PROJECT_BUNDLE_RESOURCE_COUNT'));
  });

  const malformedEntries: { name: string; entry: unknown }[] = [
    { name: 'null entry', entry: null },
    { name: 'scalar entry', entry: 1 },
    { name: 'nontext path', entry: { path: 1, encoding: 'base64', content: 'YWJj' } },
    { name: 'nontext content', entry: { path: 'data/sample.txt', encoding: 'base64', content: 1 } },
    { name: 'wrong encoding', entry: { path: 'data/sample.txt', encoding: 'hex', content: '616263' } },
    { name: 'unknown entry field', entry: { path: 'data/sample.txt', encoding: 'base64', content: 'YWJj', symlink: '../outside' } },
  ];
  for (const example of malformedEntries) it('rejects ' + example.name, async () => {
    await assert.rejects(validateProjectBundle({ ...fresh(), entries: [example.entry] }), code('PROJECT_INVALID_BUNDLE_ENTRY'));
  });

  const unsafePaths = ['../outside', '/absolute', 'data/../outside', String.raw`data\outside`, 'C:/outside',
    'data//outside', 'data/./outside', 'data/%2e%2e/outside', 'data/NUL.txt', 'data/name.', 'data/a\u0000b', 'data/cafe\u0301'];
  for (const path of unsafePaths) it('refuses unsafe entry path ' + JSON.stringify(path), async () => {
    const backup = fresh();
    await assert.rejects(validateProjectBundle({ ...backup, entries: [{ ...backup.entries[0], path }] }), code('PROJECT_RESOURCE_PATH'));
  });

  it('rejects undeclared paths and case aliases rather than attaching content to the wrong resource', async () => {
    const backup = fresh();
    for (const path of ['data/undeclared.txt', 'DATA/SAMPLE.TXT']) {
      await assert.rejects(validateProjectBundle({ ...backup, entries: [{ ...backup.entries[0], path }] }), code('PROJECT_PRIVATE_OR_UNDECLARED_RESOURCE'));
    }
  });

  it('rejects duplicate entry paths even with the correct count and a valid collision-free manifest', async () => {
    const { backup } = fixture([{ path: 'first', bytes: new Uint8Array([97]) }, { path: 'second', bytes: new Uint8Array([98]) }]);
    const repeated = { ...backup, entries: [{ ...backup.entries[0] }, { ...backup.entries[0] }] };
    await assert.rejects(validateProjectBundle(repeated), code('PROJECT_DUPLICATE_RESOURCE_PATH'));
    await assert.rejects(validateProjectBundle({ ...backup, entries: [backup.entries[0], { ...backup.entries[0], path: 'FIRST' }] }),
      code('PROJECT_DUPLICATE_RESOURCE_PATH'));
  });

  it('rejects case and file/directory manifest collisions in either declaration order', async () => {
    for (const paths of [['data/file', 'DATA/FILE'], ['data', 'data/file'], ['data/file', 'data']]) {
      const { backup } = fixture(paths.map(path => ({ path, bytes: new Uint8Array([97]) })));
      await assert.rejects(validateProjectBundle(backup), code('PROJECT_INVALID_BUNDLE_DOCUMENT'));
    }
  });

  const invalidEncoding = [
    { name: 'invalid alphabet', content: '@@@@' },
    { name: 'embedded newline', content: 'YW\nj' },
    { name: 'unpadded partial quartet', content: 'YQ' },
    { name: 'extra padding', content: 'YWJj=' },
    { name: 'padding before final quartet', content: 'YQ==AAAA' },
    { name: 'nonpadding suffix after padding', content: 'AA=A' },
    { name: 'three padding characters', content: 'A===' },
  ];
  for (const example of invalidEncoding) it('rejects base64 ' + example.name, async () => {
    const backup = fresh();
    await assert.rejects(validateProjectBundle({ ...backup, entries: [{ ...backup.entries[0], content: example.content }] }), code('PROJECT_RESOURCE_ENCODING'));
  });

  it('rejects noncanonical padding bits even when the decoder yields the declared bytes', async () => {
    for (const example of [{ bytes: new Uint8Array([97]), content: 'YR==' }, { bytes: new Uint8Array([97, 98]), content: 'YWJ=' }]) {
      const { backup } = fixture([{ path: 'sample', bytes: example.bytes }]);
      await assert.rejects(validateProjectBundle({ ...backup, entries: [{ ...backup.entries[0], content: example.content }] }), code('PROJECT_RESOURCE_SIZE'));
    }
  });

  it('rejects decoded-size and hash mismatches separately without changing the encoded backup', async () => {
    const backup = fresh();
    await assert.rejects(validateProjectBundle({ ...backup, entries: [{ ...backup.entries[0], content: 'YQ==' }] }), code('PROJECT_RESOURCE_SIZE'));
    await assert.rejects(validateProjectBundle({ ...backup, entries: [{ ...backup.entries[0], content: 'YWJk' }] }), code('PROJECT_RESOURCE_HASH'));
    assert.equal(backup.entries[0].content, 'YWJj');
    const corrupted = fixture();
    const project: NpcProject = { ...corrupted.project, semantics: { ...corrupted.project.semantics,
      resources: corrupted.project.semantics.resources.map(resource => ({ ...resource, sha256: '0'.repeat(64) })) } };
    await assert.rejects(validateProjectBundle(projectBackup(project, corrupted.backup.entries)), code('PROJECT_RESOURCE_HASH'));
  });

  it('requires an explicit private-resource decision even though the archive is a backup rather than deployment', async () => {
    const { backup } = fixture([{ path: 'private/texture', bytes: new Uint8Array([1, 2, 3]), private: true }]);
    await assert.rejects(validateProjectBundle(backup), code('PROJECT_PRIVATE_OR_UNDECLARED_RESOURCE'));
    await assert.rejects(validateProjectBundle(backup, false), code('PROJECT_PRIVATE_OR_UNDECLARED_RESOURCE'));
    for (const flag of [1, 'true', 'false', {}, []]) {
      await assert.rejects(validateProjectBundle(backup, flag as unknown as boolean), code('PROJECT_PRIVATE_OR_UNDECLARED_RESOURCE'));
    }
    const restored = await validateProjectBundle(backup, true);
    assert.equal(restored.project.semantics.resources[0].private, true);
    assert.deepEqual([...restored.entries[0].bytes], [1, 2, 3]);
  });

  it('enforces decoded manifest budgets before hashing or returning any partial resources', async () => {
    const { project, backup } = fixture();
    const oversized: NpcProject = { ...project, semantics: { ...project.semantics,
      resources: project.semantics.resources.map(resource => ({ ...resource, bytes: PROJECT_LIMITS.resourceBytes + 1 })) } };
    await assert.rejects(validateProjectBundle(projectBackup(oversized, backup.entries)), code('PROJECT_INVALID_BUNDLE_DOCUMENT'));
    const aggregate: NpcProject = { ...project, semantics: { ...project.semantics, resources: Array.from({ length: 4 }, (_, i) => ({
      id: 'large-' + i, path: 'large/' + i, bytes: PROJECT_LIMITS.resourceBytes, sha256: abcHash, private: false,
    })) } };
    await assert.rejects(validateProjectBundle(projectBackup(aggregate, [])), code('PROJECT_INVALID_BUNDLE_DOCUMENT'));
  });

  it('enforces the encoded entry budget before decoder allocation', async () => {
    const backup = fresh(), content = 'A'.repeat(Math.ceil(PROJECT_LIMITS.resourceBytes / 3) * 4 + 4);
    await assert.rejects(validateProjectBundle({ ...backup, entries: [{ ...backup.entries[0], content }] }), code('PROJECT_RESOURCE_ENCODING'));
  });

  it('admits a real resource at the documented per-file limit without reducing the qualified budget', async function () {
    this.timeout(10000);
    const bytes = Buffer.alloc(PROJECT_LIMITS.resourceBytes), { backup } = fixture([{ path: 'large/zeroes', bytes }]);
    const restored = await validateProjectBundle(backup, false, hostDigest);
    assert.equal(restored.entries[0].bytes.length, PROJECT_LIMITS.resourceBytes);
    assert.equal(createHash('sha256').update(restored.entries[0].bytes).digest('hex'), createHash('sha256').update(bytes).digest('hex'));
  });

  it('rejects a transport envelope over its JSON byte budget before content is treated as a resource', async function () {
    this.timeout(20000);
    // JSON escapes NUL to six bytes: exercise the actual backup-envelope
    // budget separately from embedded-document and decoded-resource limits.
    const backup = fresh(), content = '\0'.repeat(Math.ceil(PROJECT_BUNDLE_LIMITS.bytes / 6) + 1);
    await assert.rejects(validateProjectBundle({ ...backup, entries: [{ ...backup.entries[0], content }] }), code('PROJECT_BYTE_LIMIT'));
  });

  it('rejects accessors and cycles through the public boundary without running hostile caller code', async () => {
    const backup = fresh();
    // The real platform getter has a brand check: invoking it on an ordinary
    // entry raises TypeError. Admission must inspect descriptors before reading.
    const descriptor = Object.getOwnPropertyDescriptor(Map.prototype, 'size'); assert.ok(descriptor?.get);
    assert.throws(() => descriptor.get!.call(backup.entries[0]), TypeError);
    Object.defineProperty(backup.entries[0], 'content', { enumerable: true, get: descriptor.get });
    await assert.rejects(validateProjectBundle(backup), code('PROJECT_UNSAFE_PROPERTY'));
    const circular: Record<string, unknown> = { format: 'npc-project-backup' }; circular.self = circular;
    await assert.rejects(validateProjectBundle(circular), code('PROJECT_REPEATED_OBJECT'));
  });

  it('fails closed when SHA-256 is unavailable in the host while retaining the backup for export', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto'); assert.ok(descriptor);
    const backup = fresh();
    try {
      Object.defineProperty(globalThis, 'crypto', { configurable: true, value: undefined });
      await assert.rejects(projectDigest(new Uint8Array([97, 98, 99])), code('PROJECT_HASH_UNAVAILABLE'));
      await assert.rejects(validateProjectBundle(backup), code('PROJECT_HASH_UNAVAILABLE'));
      Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {} });
      await assert.rejects(projectDigest(new Uint8Array([97, 98, 99])), code('PROJECT_HASH_UNAVAILABLE'));
      assert.equal(backup.entries[0].content, 'YWJj');
    } finally { Object.defineProperty(globalThis, 'crypto', descriptor); }
    assert.equal(await projectDigest(new Uint8Array([97, 98, 99])), abcHash);
  });

  it('propagates an unavailable digest provider without fabricating a checksum or successful result', async () => {
    const failure = new Error('HOST_DIGEST_UNAVAILABLE'), backup = fresh();
    await assert.rejects(validateProjectBundle(backup, false, async () => { throw failure; }), failure);
    assert.equal(backup.entries[0].content, 'YWJj');
    assert.equal((await validateProjectBundle(backup, false, hostDigest)).project.project.id, 'project');
  });
});
