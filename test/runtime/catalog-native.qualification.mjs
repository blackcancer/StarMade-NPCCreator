/** Read-only qualification against the authorized installed game config; no native engine execution. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { parseBlockCatalog } from '../../src/project/BlockCatalogParser.ts';
import { importProjectBlockCatalog, openProjectBlockCatalog } from '../../src/project/ProjectCatalog.ts';
import { createNpcProject } from '../../src/project/NpcProject.ts';
import { projectBackup, validateProjectBundle } from '../../src/project/ProjectBundle.ts';

const paths = ['/srv/StarMade/data/config/BlockConfig.xml', '/srv/StarMade/data/config/BlockTypes.properties', '/srv/StarMade/version.txt'];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

test('installed catalog IDs, exact config fingerprints and private backup reopening', async () => {
  const inputs = await Promise.all(paths.map(path => readFile(path)));
  const [blockConfig, blockTypes, version] = inputs.map(bytes => new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  const build = version.trim(), items = parseBlockCatalog(blockConfig, blockTypes);
  const mapped = new Map(blockTypes.trim().split(/\r?\n/).map(line => {
    const [key, id] = line.split('='); return [key, Number(id)];
  }));
  assert.equal(items.length, mapped.size);
  for (const item of items) assert.equal(item.typeId, mapped.get(item.key));
  assert.equal(mapped.get('GREY_HULL'), 598); assert.equal(mapped.get('GREY_STANDARD_ARMOR'), 5);
  const empty = createNpcProject('Installed catalog qualification', { engine: build, lua: '5.2', runtimeAbi: 'native/v1',
    provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'project');
  const imported = await importProjectBlockCatalog(empty, { build, blockConfig, blockTypes },
    { id: 'catalog', resourceId: 'catalog-resource', name: 'Installed catalog', path: 'catalogs/installed.json' });
  assert.equal(imported.targetMatchesProject, true);
  const restored = await validateProjectBundle(projectBackup(imported.project, [imported.entry]), true);
  const catalog = await openProjectBlockCatalog(restored.project, 'catalog', restored.entries[0].bytes);
  assert.deepEqual(catalog.provenance, { build, blockConfigSha256: hash(inputs[0]), blockTypesSha256: hash(inputs[1]) });
  assert.deepEqual(catalog.search('').map(item => item.typeId), items.map(item => item.typeId));
  assert.equal(catalog.requireItem(598, imported.fingerprint, true).key, 'GREY_HULL');
  assert.equal(catalog.requireItem(5, imported.fingerprint, true).key, 'GREY_STANDARD_ARMOR');
  assert.throws(() => catalog.requireItem(598, { ...imported.fingerprint, blockTypesSha256: '0'.repeat(64) }), { code: 'CATALOG_TARGET_MISMATCH' });
  await assert.rejects(validateProjectBundle(projectBackup(imported.project, [imported.entry])), { code: 'PROJECT_PRIVATE_OR_UNDECLARED_RESOURCE' });
  const after = await Promise.all(paths.map(path => readFile(path)));
  assert.deepEqual(after.map(hash), inputs.map(hash), 'Installed inputs must not change during qualification');
  console.log(JSON.stringify({ kind: 'read-only-catalog-qualification', build, provenance: catalog.provenance,
    entries: items.length, present: items.filter(item => item.status === 'present').length,
    deprecated: items.filter(item => item.status === 'deprecated').length, removed: items.filter(item => item.status === 'removed').length,
    unknown: items.filter(item => item.status === 'unknown').length, resourcesPrivate: true,
    sourcesCopied: false, engineExecuted: false, worldMutated: false }));
});
