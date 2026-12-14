/** Portable contract between the server grid and the centred 3D inspection grid. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BlockState, Segment } from 'starmade-decoder';
import { blocksFromSegments } from 'starmade-3d';
import { profile } from '../../tools/server-profile.mjs';

test('profile cells retain game coordinates across segment boundaries and docked entities', () => {
  const parent = new Segment({ x: -32, y: 0, z: 32 })
    .set(31, 16, 0, BlockState.create(1, { active: true }));
  const next = new Segment({ x: 0, y: 0, z: 32 })
    .set(0, 16, 0, BlockState.create(2, { active: false }));
  const child = new Segment({ x: -32, y: 0, z: 32 })
    .set(31, 16, 0, BlockState.create(2, { active: false }));
  const nodes = [
    { path: 'port', blocks: { entries: () => [...parent.entries(), ...next.entries()] } },
    { path: 'port/shuttle', blocks: child },
  ];
  const result = profile({
    build: 'fixture', types: 'SWITCH=1\nLIGHT=2',
    config: '<Config><Element><Block name="Switch" type="SWITCH"><Deprecated>false</Deprecated></Block>' +
      '<Block name="Light" type="LIGHT"><Deprecated>false</Deprecated></Block></Element></Config>',
    sources: [{ files: new Map(), model: () => ({ nodes: () => nodes }) }],
  });
  const cells = result.structures.map(row => row.cells.map(cell => cell.slice(0, 5)));
  assert.deepEqual(result.structures.map(row => row.id), ['port', 'port/shuttle']);
  assert.deepEqual(cells, [[[-1, 16, 32, 1, true], [0, 16, 32, 2, false]], [[-1, 16, 32, 2, false]]]);
  const grids = [[parent, next], [child]].map(segments =>
    blocksFromSegments(segments.map(segment => segment.toData())).map(({ position, state }) =>
      [...position.map(axis => axis + 16), state.type, state.active]));
  assert.deepEqual(grids, cells);
});
