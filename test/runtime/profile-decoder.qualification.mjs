import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, truncateSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BlueprintModMappings, PlayerState, Tags, readBlueprintFolderDocument } from 'starmade-decoder';
import { blocksFromSegments } from 'starmade-3d';
import { generate, profile } from '../../tools/server-profile.mjs';

test('installed geometry, ZIP, namespaced remaps and synthetic player with the public SDK', () => {
  const dir = mkdtempSync(join(tmpdir(), 'npc-profile-'));
  try {
    const paths = ['/srv/StarMade/version.txt','/srv/StarMade/data/config/BlockConfig.xml','/srv/StarMade/data/config/BlockTypes.properties'];
    const source = '/srv/StarMade/blueprints-default/Isanth Type-PNR-25-B';
    const result = generate([...paths, '-', '-', source]);
    assert.deepEqual(JSON.parse(execFileSync(process.execPath, ['tools/export-profile.mjs', ...paths, '-', '-', source])), result);
    assert.ok(result.structures[0].cells.some(c => c[5]));
    assert.equal(result.sample, null);
    const nodes = [...readBlueprintFolderDocument(source).model().nodes()];
    for (const node of nodes) {
      const grid = blocksFromSegments(node.entity.segments.flatMap(file => file.segments));
      const structure = result.structures.find(row => row.id === node.path);
      assert.deepEqual(structure.cells.map(cell => cell.slice(0, 5)).sort(),
        grid.map(({ position, state }) => [...position.map(axis => axis + 16), state.type, state.active]).sort());
    }
    const zip = join(dir,'test.sment'), save = join(dir,'test.ent'), map = join(dir,'test.json');
    writeFileSync(zip, readBlueprintFolderDocument(source).toBuffer());
    writeFileSync(save, PlayerState.fromTag(Tags.struct(null, [Tags.int(null, 42)])).toBuffer());
    writeFileSync(map,'[]');
    const second = generate([...paths, save, map, zip]);
    assert.equal(second.sample.credits, 42); assert.deepEqual(result.structures, second.structures);
    truncateSync(save, 129 * 1024 * 1024); assert.throws(() => generate([...paths, save, map]), /INPUT_LIMIT/);
    const mod = { modName: 'Demo', blockName: 'Test', id: 2 };
    const types = 'TEST=1', config = '<Config><Element><Block name="Test" type="TEST"><Deprecated>false</Deprecated></Block></Element></Config>';
    const cell = { state: { type: 2, active: true }, position: { x: 1, y: 0, z: 2 } };
    let cells = [cell];
    const files = new Map([['Example/modmappings.smbmm', new BlueprintModMappings([mod]).toBuffer()]]);
    const options = { build: 'test', types, config, sources: [{ files, model: () => ({ nodes: () => [{ path: 'Example', blocks: { entries: () => cells } }] }) }] };
    assert.throws(() => profile(options), /MOD_MAPPING/);
    assert.throws(() => profile({ ...options, remap: [mod] }), /MOD_MAPPING/);
    const remap = [{ ...mod, id: 1 }];
    assert.equal(profile({ ...options, remap }).structures[0].cells[0][3], 1);
    cells = Array(100001).fill(cell); assert.throws(() => profile({ ...options, remap }), /CELL_LIMIT/);
    files.clear(); assert.throws(() => profile(options), /UNKNOWN_BLOCK/);
    assert.throws(() => profile({ ...options, sources: [], player: { credits: -1n } }), /CREDITS/);
  } finally { rmSync(dir, { recursive: true }); }
});
