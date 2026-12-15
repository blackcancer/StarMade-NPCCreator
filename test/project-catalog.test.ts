import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseBlockCatalog, CATALOG_LIMITS } from '../src/project/BlockCatalogParser.js';
import { importProjectBlockCatalog, openProjectBlockCatalog } from '../src/project/ProjectCatalog.js';
import { createNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';
import { projectBackup, validateProjectBundle } from '../src/project/ProjectBundle.js';
import { ProjectError } from '../src/project/ProjectSchema.js';
import type { NpcProject } from '../src/project/ProjectTypes.js';

// Original synthetic data, not copied game configuration or inferred engine IDs.
const xml = '<Config><Element><Fixture><Block type="FIXTURE_ITEM" name="Fixture &amp; item"><Deprecated>false</Deprecated><InShop>true</InShop></Block>'
  + '<Block type="OLD_ITEM" name="Old item"><Deprecated>true</Deprecated><InShop>false</InShop></Block></Fixture></Element></Config>';
const properties = 'FIXTURE_ITEM=1001\nOLD_ITEM=1002\nREMOVED_ITEM=1003\n';
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const digest = async (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const sources = () => ({ blockConfig: xml, blockTypes: properties, build: 'fixture-build#1' });
const options = () => ({ id: 'catalog', resourceId: 'catalog-resource', name: 'Fixture catalog', path: 'catalogs/fixture.json' });
const project = () => createNpcProject('Catalog fixture', { engine: 'fixture-build#1', lua: '5.2', runtimeAbi: 'native/v1',
  provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'project');
const fails = (code: string) => (error: unknown) => error instanceof ProjectError && error.code === code;
const oneBlock = (attributes = 'type="FIXTURE_ITEM" name="Fixture"', contents = '<Deprecated>false</Deprecated>') =>
  '<Config><Element><Block ' + attributes + '>' + contents + '</Block></Element></Config>';
type Mutable<T> = T extends readonly (infer U)[] ? Mutable<U>[] : T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;

/** Tampered bytes and matching resource hashes test admission, not just checksum rejection. */
async function altered(change: (data: any) => void) {
  const imported = await importProjectBlockCatalog(project(), sources(), options(), digest);
  const changed = imported.project as Mutable<NpcProject>;
  const data = JSON.parse(Buffer.from(imported.entry.content, 'base64').toString('utf8')); change(data);
  const bytes = Buffer.from(JSON.stringify(data));
  changed.semantics.resources[0].bytes = bytes.length;
  changed.semantics.resources[0].sha256 = createHash('sha256').update(bytes).digest('hex');
  return openProjectBlockCatalog(changed, 'catalog', bytes, digest);
}

describe('Verified, resource-backed block catalogs', () => {
  it('keeps source consumers and the private XML port strictly typed without skipping library checks', function () {
    this.timeout(30000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-catalog-types-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    try {
      const path = join(scratch, 'catalog.mts');
      writeFileSync(path, `import {parseBlockCatalog, type BlockCatalogTarget} from ${JSON.stringify(join(root, 'src/index.js'))};
        import {SaxesParser} from 'saxes/saxes.js?npcc-runtime-port-v1';
        const items=parseBlockCatalog('<Config/>', 'ITEM=1');
        const target:BlockCatalogTarget={build:'fixture',blockConfigSha256:'a',blockTypesSha256:'b',catalogSha256:'c'};
        const parser=new SaxesParser({xmlns:false});
        parser.on('opentag',tag=>{const name:string=tag.name;const type:string=tag.attributes.type;});
        parser.on('error',error=>{const message:string=error.message;});
        parser.write('<Config/>').close();
        // @ts-expect-error no source-to-ID coercion
        parseBlockCatalog({}, 'ITEM=1');
        // @ts-expect-error derived result fingerprint is mandatory
        const incomplete:BlockCatalogTarget={build:'fixture',blockConfigSha256:'a',blockTypesSha256:'b'};
        // @ts-expect-error this port is specifically non-namespace XML
        new SaxesParser({xmlns:true});
        // @ts-expect-error callbacks receive typed tags, not strings
        parser.on('opentag',(tag:string)=>{});
        // @ts-expect-error arbitrary events are not part of the catalog port
        parser.on('invented',()=>{});
        // @ts-expect-error imported code is not XML text
        parser.write(()=>{});
      `);
      const result = spawnSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict',
        '--skipLibCheck', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', path],
      { env: { ...process.env, NODE_V8_COVERAGE: '' }, encoding: 'utf8', timeout: 20000 });
      assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
  it('joins symbolic XML keys to property IDs and preserves availability distinctions', () => {
    assert.deepEqual(parseBlockCatalog(xml, properties), [
      { key: 'FIXTURE_ITEM', typeId: 1001, name: 'Fixture & item', status: 'present', inShop: true },
      { key: 'OLD_ITEM', typeId: 1002, name: 'Old item', status: 'deprecated', inShop: false },
      { key: 'REMOVED_ITEM', typeId: 1003, name: null, status: 'removed', inShop: null },
    ]);
  });

  it('accepts XML declarations, CDATA and unknown fields without interpreting assets or descriptions', () => {
    const result = parseBlockCatalog('<?xml version="1.0" encoding="UTF-8"?>' + oneBlock(undefined,
      '<Description><![CDATA[<Block type="NOT_A_BLOCK"/>]]></Description><Nested><InShop>wrong</InShop></Nested><Connections><Element>NOT_A_BLOCK</Element></Connections>'
      + '<Deprecated><!-- flag --> <![CDATA[false]]></Deprecated><InShop> false </InShop>'), 'FIXTURE_ITEM=1001');
    assert.deepEqual(result, [{ key: 'FIXTURE_ITEM', typeId: 1001, name: 'Fixture', status: 'present', inShop: false }]);
    assert.equal(parseBlockCatalog(oneBlock(), 'FIXTURE_ITEM=1001')[0].inShop, null);
    assert.equal(parseBlockCatalog(oneBlock(undefined, ''), 'FIXTURE_ITEM=1001')[0].status, 'unknown');
  });

  it('reads Java-property separators, continuation, Unicode and ordinary escapes literally', () => {
    for (const row of ['FIXTURE_ITEM:1001', ' FIXTURE_ITEM \t: 1001', 'FIXTURE_ITEM 1001', '\\u0046IXTURE_ITEM=1001',
      'FIXTURE\\_ITEM=1001', 'FIXTURE_ITEM=1\\\r\n \t001', '\t# comment\n!comment\n\nFIXTURE_ITEM=1001']) {
      assert.equal(parseBlockCatalog(oneBlock(), row)[0].typeId, 1001, row);
    }
    for (const row of ['FIXTURE_ITEM=\\t1001', 'FIXTURE_ITEM=\\r1001', 'FIXTURE_ITEM=\\n1001', 'FIXTURE_ITEM=\\f1001',
      'FIXTURE_ITEM=1001\\\\', '=1001', 'FIXTURE_ITEM', 'FIXTURE_ITEM=1 001']) {
      assert.throws(() => parseBlockCatalog(oneBlock(), row), fails('CATALOG_PROPERTIES_ENTRY'), row);
    }
    assert.throws(() => parseBlockCatalog(oneBlock(), 'FIXTURE_ITEM=1001\\'), fails('CATALOG_PROPERTIES_CONTINUATION'));
    assert.throws(() => parseBlockCatalog(oneBlock(), 'FIXTURE_ITEM\\=1001'), fails('CATALOG_PROPERTIES_ENTRY'));
    assert.throws(() => parseBlockCatalog(oneBlock(), 'FIXTURE_ITEM=\\u00XZ'), fails('CATALOG_PROPERTIES_ESCAPE'));
    assert.throws(() => parseBlockCatalog(oneBlock(), 'FIXTURE_ITEM=\\u0'), fails('CATALOG_PROPERTIES_ESCAPE'));
  });

  it('rejects incomplete/ambiguous configuration instead of inventing usable IDs', () => {
    const rows: [string, string, string][] = [
      ['CATALOG_DUPLICATE_KEY', xml, properties + 'FIXTURE_ITEM=1004'],
      ['CATALOG_DUPLICATE_ID', xml, properties + 'OTHER_ITEM=1001'],
      ['CATALOG_MISSING_MAPPING', xml, 'FIXTURE_ITEM=1001'],
      ['CATALOG_EMPTY_PROPERTIES', xml, '# No mappings'],
      ['CATALOG_ITEM_ID', xml, 'FIXTURE_ITEM=0'],
      ['CATALOG_ITEM_ID', xml, 'FIXTURE_ITEM=32768'],
      ['CATALOG_ITEM_ID', xml, 'FIXTURE_ITEM=9007199254740992'],
      ['CATALOG_PROPERTIES_ENTRY', xml, 'FIXTURE_ITEM=-1'],
      ['CATALOG_XML_ROOT', '<Other/>', properties],
      ['CATALOG_XML_ELEMENT', '<Config><Wrong><Element/></Wrong></Config>', properties],
      ['CATALOG_XML_ELEMENT', '<Config><Element/><Element/></Config>', properties],
      ['CATALOG_EMPTY_XML', '<Config/>', properties],
      ['CATALOG_EMPTY_XML', '<Config><Element/></Config>', properties],
      ['CATALOG_INVALID_XML', '<Config>', properties],
      ['CATALOG_INVALID_XML', '<Config>&unknown;</Config>', properties],
      ['CATALOG_INVALID_XML', oneBlock('type="FIXTURE_ITEM" type="OTHER_ITEM" name="Fixture"'), properties],
      ['CATALOG_DTD_FORBIDDEN', '<!DOCTYPE Config SYSTEM "file:///etc/passwd">' + xml, properties],
      ['CATALOG_XML_DECLARATION', '<?xml version="1.1"?>' + xml, properties],
      ['CATALOG_XML_DECLARATION', '<?xml version="1.0" encoding="ISO-8859-1"?>' + xml, properties],
      ['CATALOG_BLOCK_LOCATION', '<Config><Block type="FIXTURE_ITEM" name="Fixture"/></Config>', properties],
      ['CATALOG_BLOCK_LOCATION', oneBlock(undefined, '<Block type="OTHER_ITEM" name="Nested"/>'), properties],
      ['CATALOG_BLOCK_ATTRIBUTES', oneBlock('name="Fixture"'), properties],
      ['CATALOG_BLOCK_ATTRIBUTES', oneBlock('type="bad" name="Fixture"'), properties],
      ['CATALOG_BLOCK_ATTRIBUTES', oneBlock('type="FIXTURE_ITEM"'), properties],
      ['CATALOG_BLOCK_ATTRIBUTES', oneBlock('type="FIXTURE_ITEM" name=" "'), properties],
      ['CATALOG_BLOCK_ATTRIBUTES', oneBlock('type="FIXTURE_ITEM" name="' + 'a'.repeat(1025) + '"'), properties],
      ['CATALOG_DUPLICATE_KEY', '<Config><Element><Block type="FIXTURE_ITEM" name="One"/><Block type="FIXTURE_ITEM" name="Two"/></Element></Config>', properties],
      ['CATALOG_FLAG_CONTENT', oneBlock(undefined, '<InShop><Nested/></InShop>'), properties],
      ['CATALOG_FLAG_VALUE', oneBlock(undefined, '<InShop>1</InShop>'), properties],
      ['CATALOG_DUPLICATE_FLAG', oneBlock(undefined, '<InShop>false</InShop><InShop>true</InShop>'), properties],
    ];
    for (const [code, source, mappings] of rows) assert.throws(() => parseBlockCatalog(source, mappings), fails(code), code);
  });

  it('bounds input bytes, parsed entry counts, nesting and tag counts', function () {
    this.timeout(15000);
    assert.throws(() => parseBlockCatalog(null as any, properties), fails('CATALOG_SOURCE_TYPE'));
    assert.throws(() => parseBlockCatalog(xml, 1 as any), fails('CATALOG_SOURCE_TYPE'));
    assert.throws(() => parseBlockCatalog('a'.repeat(CATALOG_LIMITS.sourceBytes + 1), properties), fails('CATALOG_SOURCE_LIMIT'));
    assert.throws(() => parseBlockCatalog(xml, 'a'.repeat(CATALOG_LIMITS.sourceBytes + 1)), fails('CATALOG_SOURCE_LIMIT'));
    assert.throws(() => parseBlockCatalog('<Config>' + '<X>'.repeat(CATALOG_LIMITS.depth) + '</X>'.repeat(CATALOG_LIMITS.depth) + '</Config>', properties), fails('CATALOG_XML_LIMIT'));
    assert.throws(() => parseBlockCatalog('<Config>' + '<X/>'.repeat(CATALOG_LIMITS.tags) + '</Config>', properties), fails('CATALOG_XML_LIMIT'));
    const tooMany = Array.from({ length: CATALOG_LIMITS.entries + 1 }, (_, i) => 'ITEM_' + i + '=' + (i + 1)).join('\n');
    assert.throws(() => parseBlockCatalog(xml, tooMany), fails('CATALOG_ENTRY_LIMIT'));
    const tooManyXml = '<Config><Element>' + Array.from({ length: CATALOG_LIMITS.entries + 1 }, (_, i) =>
      '<Block type="ITEM_' + i + '" name="Fixture"/>').join('') + '</Element></Config>';
    assert.throws(() => parseBlockCatalog(tooManyXml, properties), fails('CATALOG_ENTRY_LIMIT'));
  });

  it('imports without source/assets, uses private resources, and verifies a complete backup after reopening', async () => {
    const source = project(), before = serializeNpcProject(source);
    const result = await importProjectBlockCatalog(source, sources(), options(), digest);
    assert.equal(serializeNpcProject(source), before);
    assert.equal(result.project.semantics.catalogs[0].target, 'starmade-blocks/v1');
    assert.equal(result.project.semantics.catalogs[0].version, 'fixture-build#1');
    assert.equal(result.project.semantics.resources[0].private, true);
    assert.equal(result.entry.path, 'catalogs/fixture.json');
    const bytes = Buffer.from(result.entry.content, 'base64');
    assert.equal(result.project.semantics.resources[0].sha256, hash(bytes.toString('utf8')));
    assert.equal(result.project.semantics.resources[0].bytes, bytes.length);
    const data = JSON.parse(bytes.toString('utf8'));
    assert.equal(data.provenance.blockConfigSha256, hash(xml));
    assert.equal(data.provenance.blockTypesSha256, hash(properties));
    assert.equal(data.provenance.build, 'fixture-build#1');
    assert.equal(bytes.includes(Buffer.from('<Config>')), false);
    const backup = projectBackup(result.project, [result.entry]);
    await assert.rejects(validateProjectBundle(backup, false, digest), fails('PROJECT_PRIVATE_OR_UNDECLARED_RESOURCE'));
    const restored = await validateProjectBundle(backup, true, digest);
    const catalog = await openProjectBlockCatalog(restored.project, 'catalog', restored.entries[0].bytes, digest);
    assert.deepEqual(catalog.search('fixture'), [{ key: 'FIXTURE_ITEM', typeId: 1001, name: 'Fixture & item', status: 'present', inShop: true }]);
    assert.deepEqual(result.fingerprint, { build: 'fixture-build#1', blockConfigSha256: hash(xml), blockTypesSha256: hash(properties), catalogSha256: hash(bytes.toString('utf8')) });
    assert.equal(catalog.requireItem(1001, result.fingerprint).key, 'FIXTURE_ITEM');
    assert.throws(() => catalog.requireItem(1002, result.fingerprint), fails('CATALOG_ITEM_UNAVAILABLE'));
    assert.throws(() => catalog.requireItem(1003, result.fingerprint), fails('CATALOG_ITEM_UNAVAILABLE'));
    assert.throws(() => catalog.requireItem(999, result.fingerprint), fails('CATALOG_UNKNOWN_ITEM'));
    assert.throws(() => catalog.requireItem(1001, { ...result.fingerprint, build: 'other' }), fails('CATALOG_TARGET_MISMATCH'));
    assert.throws(() => catalog.requireItem(1001, { ...result.fingerprint, blockTypesSha256: '0'.repeat(64) }), fails('CATALOG_TARGET_MISMATCH'));
  });

  it('uses detached inputs/results across asynchronous hashing and caller changes', async () => {
    const source = project(), input = sources(), config = options();
    let calls = 0;
    const imported = await importProjectBlockCatalog(source, input, config, async bytes => {
      calls++; input.build = 'changed'; config.path = 'changed'; (source as any).project.name = 'Changed';
      return digest(bytes);
    });
    assert.equal(calls, 3); assert.equal(imported.project.project.name, 'Catalog fixture');
    assert.equal(imported.project.semantics.catalogs[0].version, 'fixture-build#1');
    assert.equal(imported.entry.path, 'catalogs/fixture.json');
    const bytes = Buffer.from(imported.entry.content, 'base64'), original = Buffer.from(bytes);
    const opened = openProjectBlockCatalog(imported.project, 'catalog', bytes, async received => {
      bytes.fill(0); (imported.project as any).semantics.catalogs[0].version = 'changed';
      const result = await digest(received); received.fill(0); return result;
    });
    const catalog = await opened;
    assert.equal(catalog.provenance.build, 'fixture-build#1');
    const origin = catalog.provenance as Mutable<typeof catalog.provenance>; origin.build = 'changed';
    const found = catalog.search('') as Mutable<ReturnType<typeof catalog.search>>; found[0].name = 'Changed'; found.pop();
    const fingerprint = catalog.fingerprint as Mutable<typeof catalog.fingerprint>; fingerprint.build = 'Changed';
    assert.equal(catalog.fingerprint.build, 'fixture-build#1');
    const item = catalog.requireItem(1001, imported.fingerprint) as Mutable<ReturnType<typeof catalog.requireItem>>; item.typeId = 42;
    assert.equal(catalog.search('')[0].typeId, 1001); assert.equal(catalog.search('').length, 3);
    assert.equal(catalog.provenance.build, 'fixture-build#1'); assert.equal(original[0], 123);
    assert.equal(catalog.search('FIXTURE_ITEM').length, 1); assert.equal(catalog.search('1001').length, 1);
    assert.equal(catalog.search('removed')[0].name, null); assert.equal(catalog.search('missing').length, 0);
    assert.equal(catalog.search('ＦＩＸＴＵＲＥ').length, 1);
  });

  it('retains but flags mismatched builds, and refuses modded fingerprints and shop-unavailable items', async () => {
    const input = sources(); input.build = 'modded-build#2'; input.blockConfig = oneBlock(); input.blockTypes = 'FIXTURE_ITEM=1001';
    const imported = await importProjectBlockCatalog(project(), input, options(), digest);
    assert.equal(imported.targetMatchesProject, false);
    const catalog = await openProjectBlockCatalog(imported.project, 'catalog', Buffer.from(imported.entry.content, 'base64'), digest);
    assert.equal(catalog.targetMatchesProject, false);
    assert.equal(catalog.requireItem(1001, imported.fingerprint).inShop, null);
    assert.throws(() => catalog.requireItem(1001, imported.fingerprint, true), fails('CATALOG_ITEM_UNAVAILABLE'));
    assert.throws(() => catalog.requireItem(1001, { ...imported.fingerprint, blockConfigSha256: '0'.repeat(64) }), fails('CATALOG_TARGET_MISMATCH'));
    assert.throws(() => catalog.requireItem(1001, {} as any), fails('CATALOG_TARGET_MISMATCH'));
    assert.throws(() => catalog.requireItem(1001, imported.fingerprint, 1 as any), fails('CATALOG_QUERY'));
    assert.throws(() => catalog.search(1 as any), fails('CATALOG_QUERY'));
    assert.throws(() => catalog.search('a'.repeat(1025)), fails('CATALOG_QUERY'));
    const unknown = await importProjectBlockCatalog(project(), { ...sources(), blockConfig: oneBlock(undefined, ''), blockTypes: 'FIXTURE_ITEM=1001' }, options(), digest);
    const unresolved = await openProjectBlockCatalog(unknown.project, 'catalog', Buffer.from(unknown.entry.content, 'base64'), digest);
    assert.equal(unresolved.search('')[0].status, 'unknown');
    assert.throws(() => unresolved.requireItem(1001, unknown.fingerprint), fails('CATALOG_ITEM_UNAVAILABLE'));
  });

  it('rejects malformed sources/options, current identity/path collisions, invalid projects and failed hashes', async () => {
    for (const input of [null, [], {}, { ...sources(), extra: true }, { ...sources(), build: '' }, { ...sources(), build: 1 },
      { ...sources(), build: 'a'.repeat(1025) }]) {
      await assert.rejects(importProjectBlockCatalog(project(), input as any, options(), digest), fails('CATALOG_IMPORT_SOURCES'));
    }
    for (const input of [null, [], {}, { ...options(), extra: true }, { ...options(), id: 'bad id' }, { ...options(), resourceId: 1 },
      { ...options(), name: '' }, { ...options(), path: 1 }]) {
      await assert.rejects(importProjectBlockCatalog(project(), sources(), input as any, digest), fails('CATALOG_IMPORT_OPTIONS'));
    }
    await assert.rejects(importProjectBlockCatalog(project(), sources(), { ...options(), path: '../bad' }, digest), fails('PROJECT_RESOURCE_PATH'));
    await assert.rejects(importProjectBlockCatalog(project(), sources(), { ...options(), id: 'project' }, digest), fails('CATALOG_PROJECT_INVALID'));
    await assert.rejects(importProjectBlockCatalog(project(), sources(), { ...options(), id: 'catalog-resource' }, digest), fails('CATALOG_PROJECT_INVALID'));
    const invalid = project() as Mutable<NpcProject>; invalid.semantics.npcs = [{ id: 'npc', name: 'Invalid', dialogueRefs: ['missing'] }];
    await assert.rejects(importProjectBlockCatalog(invalid, sources(), options(), digest), fails('CATALOG_PROJECT_INVALID'));
    const first = await importProjectBlockCatalog(project(), sources(), options(), digest);
    await assert.rejects(importProjectBlockCatalog(first.project, sources(), options(), digest), fails('CATALOG_PROJECT_INVALID'));
    await assert.rejects(importProjectBlockCatalog(first.project, sources(), { ...options(), id: 'other', resourceId: 'other-resource' }, digest), fails('CATALOG_PROJECT_INVALID'));
    for (const position of [1, 2, 3]) {
      let calls = 0;
      await assert.rejects(importProjectBlockCatalog(project(), sources(), options(), async bytes => ++calls === position ? 'bad' : digest(bytes)), fails('CATALOG_HASH_INVALID'));
    }
    await assert.rejects(importProjectBlockCatalog(project(), sources(), options(), async () => { throw new Error('Hasher unavailable'); }), /Hasher unavailable/);
  });

  it('rejects wrong catalog/profile, altered resource bytes and invalid UTF-8/JSON', async () => {
    const imported = await importProjectBlockCatalog(project(), sources(), options(), digest);
    const bytes = Buffer.from(imported.entry.content, 'base64');
    await assert.rejects(openProjectBlockCatalog(imported.project, 'missing', bytes, digest), fails('CATALOG_REFERENCE'));
    const other = structuredClone(imported.project) as Mutable<NpcProject>; other.semantics.catalogs[0].target = 'other';
    await assert.rejects(openProjectBlockCatalog(other, 'catalog', bytes, digest), fails('CATALOG_REFERENCE'));
    await assert.rejects(openProjectBlockCatalog(imported.project, 'catalog', [] as any, digest), fails('CATALOG_RESOURCE_SIZE'));
    await assert.rejects(openProjectBlockCatalog(imported.project, 'catalog', bytes.subarray(1), digest), fails('CATALOG_RESOURCE_SIZE'));
    await assert.rejects(openProjectBlockCatalog(imported.project, 'catalog', Uint8Array.from(bytes, () => 0), digest), fails('CATALOG_RESOURCE_HASH'));
    for (const content of [Buffer.from([255]), Buffer.from('{bad')]) {
      const changed = structuredClone(imported.project) as Mutable<NpcProject>;
      changed.semantics.resources[0].bytes = content.length; changed.semantics.resources[0].sha256 = await digest(content);
      await assert.rejects(openProjectBlockCatalog(changed, 'catalog', content, digest), fails('CATALOG_RESOURCE_ENCODING'));
    }
  });

  it('admits only closed, coherent catalog data even if the caller recomputes its saved resource hash', async () => {
    for (const change of [
      (data: any) => { data.extra = 1; }, (data: any) => { data.format = 'other'; }, (data: any) => { data.version = 2; },
      (data: any) => { data.provenance.build = 1; }, (data: any) => { data.provenance.blockConfigSha256 = 1; },
      (data: any) => { data.provenance.blockConfigSha256 = 'bad'; }, (data: any) => { data.provenance.blockTypesSha256 = 1; },
      (data: any) => { data.provenance.blockTypesSha256 = 'bad'; }, (data: any) => { data.items = {}; },
      (data: any) => { data.items = []; }, (data: any) => { data.items = Array(CATALOG_LIMITS.entries + 1).fill(data.items[0]); },
    ]) await assert.rejects(altered(change), fails('CATALOG_DATA'));
    for (const change of [
      (item: any) => { item.extra = true; }, (item: any) => { item.key = 1; }, (item: any) => { item.key = 'bad'; },
      (item: any) => { item.typeId = '1'; }, (item: any) => { item.typeId = 1.5; }, (item: any) => { item.typeId = 0; },
      (item: any) => { item.typeId = 32768; }, (item: any) => { item.status = 'unsupported'; }, (item: any) => { item.inShop = 1; },
      (item: any) => { item.name = null; }, (item: any) => { item.name = ' '; }, (item: any) => { item.name = 'a'.repeat(1025); },
      (item: any) => { item.status = 'removed'; }, (item: any) => { item.status = 'removed'; item.name = null; },
    ]) await assert.rejects(altered(data => change(data.items[0])), fails('CATALOG_DATA_ITEM'));
    await assert.rejects(altered(data => { data.items[1].key = data.items[0].key; }), fails('CATALOG_DATA_DUPLICATE'));
    await assert.rejects(altered(data => { data.items[1].typeId = data.items[0].typeId; }), fails('CATALOG_DATA_DUPLICATE'));
    await assert.rejects(altered(data => { data.provenance.build = 'changed'; }), fails('CATALOG_PROVENANCE'));
    await assert.rejects(altered(data => { data.provenance.blockTypesSha256 = '0'.repeat(64); }), fails('CATALOG_PROVENANCE'));
  });

  it('rejects forged IDs and promoted removed/deprecated entries against an independently captured target', async () => {
    for (const variant of ['changed-id', 'promoted-deprecated', 'promoted-removed']) {
      const imported = await importProjectBlockCatalog(project(), sources(), options(), digest);
      const independentTarget = structuredClone(imported.fingerprint);
      const data = JSON.parse(Buffer.from(imported.entry.content, 'base64').toString('utf8'));
      let selected = 1001;
      if (variant === 'changed-id') { data.items[0].typeId = 4242; selected = 4242; }
      else if (variant === 'promoted-deprecated') { data.items[1].status = 'present'; data.items[1].inShop = true; selected = 1002; }
      else { data.items[2].status = 'present'; data.items[2].name = 'Forged availability'; data.items[2].inShop = true; selected = 1003; }
      const bytes = Buffer.from(JSON.stringify(data)), changed = imported.project as Mutable<NpcProject>;
      changed.semantics.resources[0].bytes = bytes.length; changed.semantics.resources[0].sha256 = await digest(bytes);
      const catalog = await openProjectBlockCatalog(changed, 'catalog', bytes, digest);
      assert.deepEqual(catalog.provenance, { build: independentTarget.build, blockConfigSha256: independentTarget.blockConfigSha256,
        blockTypesSha256: independentTarget.blockTypesSha256 });
      assert.notEqual(catalog.fingerprint.catalogSha256, independentTarget.catalogSha256);
      assert.throws(() => catalog.requireItem(selected, independentTarget, true), fails('CATALOG_TARGET_MISMATCH'));
    }
  });

  it('requires a complete target, never treating declared source hashes as a trust anchor', async () => {
    const imported = await importProjectBlockCatalog(project(), sources(), options(), digest);
    const catalog = await openProjectBlockCatalog(imported.project, 'catalog', Buffer.from(imported.entry.content, 'base64'), digest);
    assert.equal(catalog.requireItem(1001, imported.fingerprint, true).inShop, true);
    assert.throws(() => catalog.requireItem(1001, catalog.provenance as any), fails('CATALOG_TARGET_MISMATCH'));
    for (const target of [
      { ...imported.fingerprint, catalogSha256: 1 }, { ...imported.fingerprint, catalogSha256: 'bad' },
      { ...imported.fingerprint, catalogSha256: '0'.repeat(64) }, { ...imported.fingerprint, build: 1 },
    ]) assert.throws(() => catalog.requireItem(1001, target as any), fails('CATALOG_TARGET_MISMATCH'));
  });
});
