/** Optional local SDK adapter. Run from a checkout after npm run build. Outputs JSON to stdout only. */
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { BlockConfig, BlueprintModMappings, PlayerState, readBlueprintDocument, readBlueprintFolderDocument,
  registerAllFactories } from '../../StarMade-Decoder/dist/index.js';
import { parseBlockCatalog } from '../dist/project/BlockCatalogParser.js';

const digest = value => createHash('sha256').update(value).digest('hex');
export function profile({ build, config, types, sources, player, remap = [] }) {
  const items = parseBlockCatalog(config, types);
  const blocks = BlockConfig.fromXml(config, new Map(items.map(item => [item.key, item.typeId])));
  const structures = [];
  let count = 0;
  for (const source of sources) {
    const files = source.files;
    for (const node of source.model().nodes()) {
      const file = files.get(node.path + '/modmappings.smbmm');
      const mappings = new Map();
      if (file?.length) for (const row of BlueprintModMappings.fromBuffer(file).mappings) {
        const match = remap.filter(r => r.modName === row.modName && r.blockName === row.blockName);
        if (match.length !== 1 || !blocks.getById(match[0].id)) throw new Error('AMBIGUOUS_MOD_MAPPING ' + row.modName + '/' + row.blockName);
        mappings.set(row.id, match[0].id);
      }
      const cells = [];
      for (const { state, position } of node.blocks.entries()) {
        const id = mappings.get(state.type) ?? state.type, definition = blocks.getById(id);
        if (!definition) throw new Error('UNKNOWN_BLOCK ' + id);
        if (++count > 100000) throw new Error('PROFILE_CELL_LIMIT');
        cells.push([position.x, position.y, position.z, id, state.active, definition.canActivate]);
      }
      structures.push({ id: node.path, cells });
    }
  }
  const sample = player ? { credits: Number(player.credits), creative: player.hasCreativeMode, factionId: player.factionId } : null;
  if (sample && (!Number.isSafeInteger(sample.credits) || sample.credits < 0)) throw new Error('PROFILE_CREDITS');
  return { format: 'npc-server-profile', version: 1, build, blockConfigSha256: digest(config), blockTypesSha256: digest(types),
    ids: items.filter(item => item.status === 'present').map(item => item.typeId), structures, sample };
}
export function generate([versionFile, configFile, typesFile, playerFile, mappingFile, ...paths]) {
  registerAllFactories();
  const read = path => {
    if (statSync(path).size > 128 * 1024 * 1024) throw new Error('PROFILE_INPUT_LIMIT');
    return readFileSync(path);
  };
  return profile({ build: read(versionFile).toString().trim(), config: read(configFile).toString(), types: read(typesFile).toString(),
    sources: paths.map(path => statSync(path).isDirectory() ? readBlueprintFolderDocument(path) : readBlueprintDocument(read(path))),
    player: playerFile === '-' ? null : PlayerState.fromBuffer(read(playerFile)),
    remap: mappingFile === '-' ? [] : JSON.parse(read(mappingFile).toString()) });
}
