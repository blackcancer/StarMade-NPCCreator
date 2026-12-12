/** Optional independent local oracle. No SDK code or game resources ship in the editor. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { BlockConfig } from '../../../StarMade-Decoder/dist/index.js';
import { parseBlockCatalog } from '../../src/project/BlockCatalogParser.ts';
import { localMetadata, translatedNames } from '../../ui/src/projectCatalogTools.js';

test('local catalogue metadata agrees with StarMade-Decoder and installed language packs', async () => {
  const config = await readFile('/srv/StarMade/data/config/BlockConfig.xml', 'utf8');
  const types = await readFile('/srv/StarMade/data/config/BlockTypes.properties', 'utf8');
  const items = parseBlockCatalog(config, types);
  const reference = BlockConfig.fromXml(config, new Map(items.map(item => [item.key, item.typeId])));
  const packs = new Map();
  for (const language of ['french', 'german', 'spanish', 'russian', 'japanese']) {
    packs.set(language, new Blob([await readFile('/srv/StarMade/language/' + language + '/pack.xml')]));
  }
  const meta = await localMetadata(config, packs, new Map());
  for (const item of items) {
    if (item.status === 'removed') continue;
    const block = reference.getById(item.typeId), data = meta.details.get(item.key);
    assert.deepEqual(data.recipe, block.metadata.consistence, item.key);
    for (const field of ['price', 'volume', 'mass', 'icon']) assert.equal(data[field], block[field], item.key + ' ' + field);
  }
  assert.match(translatedNames(items.find(item => item.typeId === 488), meta).get('french'), /Threns/i);
  console.log('Verified physical and price metadata for ' + meta.details.size + ' definitions');
});
