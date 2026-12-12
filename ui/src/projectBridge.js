import { csvRows } from './authoringGrid.js';
import { decodeSimulationScenario } from '../../src/simulation/ScenarioInput.ts';
import { projectDialogueIR } from '../../src/project/NpcProject.ts';
import { catalogIssues } from './projectCatalogTools.js';
import { deploymentPlan, deploymentSnapshot, packageText } from '../../src/cli/DeploymentPlan.ts';

const assert = (ok, code) => { if (!ok) throw new Error(code); };
const integer = n => Number.isInteger(n) && n >= -2147483648 && n <= 2147483647;
const validId = n => Number.isInteger(n) && n > 0 && n <= 32767;
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export function readProfile(data) {
  assert(data.format === 'npc-server-profile' && data.version === 1 && typeof data.build === 'string' && data.build.trim()
    && sha(data.blockConfigSha256) && sha(data.blockTypesSha256) && Array.isArray(data.ids) && data.ids.every(validId)
    && Array.isArray(data.structures), 'SERVER_PROFILE_INVALID');
  const ids = new Set(data.ids), paths = new Set();
  let total = 0;
  for (const { id, cells } of data.structures) {
    assert(typeof id === 'string' && id.length && id.length <= 512 && !paths.has(id) && Array.isArray(cells), 'PROFILE_STRUCTURE');
    paths.add(id);
    const used = new Set();
    for (const cell of cells) {
      assert(Array.isArray(cell) && cell.length === 6 && cell.slice(0, 3).every(integer) && validId(cell[3])
        && typeof cell[4] === 'boolean' && typeof cell[5] === 'boolean' && ++total <= 100000, 'PROFILE_CELL');
      const position = cell.slice(0, 3).join();
      assert(!used.has(position), 'PROFILE_DUPLICATE_CELL'); used.add(position);
    }
  }
  const p = data.sample;
  assert(p === null || Number.isSafeInteger(p.credits) && p.credits >= 0 && integer(p.factionId) && typeof p.creative === 'boolean', 'PROFILE_SAMPLE');
  assert(ids.size === data.ids.length, 'PROFILE_DUPLICATE_ID');
  return data;
}

export function scene(input, actor, structure, sample) {
  const scenario = decodeSimulationScenario(input), { ports, actors } = scenario;
  assert(Object.hasOwn(actors, actor), 'SIMULATION_UNKNOWN_ACTOR');
  const { worldId, playerId, npcId } = actors[actor];
  if (structure) {
    const npc = ports.npcs.find(n => n.worldId === worldId && n.npcId === npcId);
    assert(npc && !ports.structures.some(s => s.worldId === worldId && s.id === structure.id), 'PROFILE_STRUCTURE_CONFLICT');
    npc.structureId = structure.id; npc.position = null;
    const blocks = structure.cells.filter(c => c[5]).map(([x,y,z,,active,activatable]) => ({ x,y,z,active,activatable }));
    ports.structures.push({ worldId, id: structure.id, blocks });
  }
  if (sample) {
    const player = ports.players.find(p => p.worldId === worldId && p.playerId === playerId);
    assert(player, 'SIMULATION_PLAYER_UNAVAILABLE');
    player.credits = sample.credits; player.creative = sample.creative; player.factionId = sample.factionId;
  }
  assert(structure || sample, 'PROFILE_SELECT_STRUCTURE_OR_SAMPLE');
  return decodeSimulationScenario(scenario);
}

export function targets(project, dialogueId, structure) {
  const { ir, diagnostics } = projectDialogueIR(project, dialogueId);
  assert(ir, JSON.stringify(diagnostics.slice(0, 4)));
  const index = new Map(structure?.cells.map(c => [c.slice(0, 3).join(), c]));
  const rows = [];
  function visit(value, node, dynamic) {
    if (!value || typeof value !== 'object') return;
    if (['activate-block','toggle-block','block-active','paid-block-activation'].includes(value.kind)) {
      const coordinates = [value.x, value.y, value.z], cell = index.get(coordinates.join());
      rows.push({ node, kind: value.kind, coordinates,
        result: dynamic ? 'DYNAMIC' : !structure ? 'NO_STRUCTURE' : !cell ? 'MISSING' : cell[5] ? 'ACTIVATABLE' : 'NOT_ACTIVATABLE' });
    }
    for (const child of Object.values(value)) visit(child, node, dynamic);
  }
  for (const n of ir.nodes) visit(n, n.id, n.bindings?.some(b => ['x','y','z'].includes(b.property)));
  return rows;
}

// The same declared-only digest contract as the command line. No server receipt.
export async function review(project, pack, profile, structure) {
  const plan = deploymentPlan(await deploymentSnapshot(project, pack, true), null);
  const warnings = new Set(), s = project.semantics;
  if (!profile) warnings.add('NO_SERVER_PROFILE');
  else {
    if (profile.build !== s.targets.engine) warnings.add('BUILD_MISMATCH');
    if (!s.catalogs.length) warnings.add('CATALOG_NOT_PINNED');
    for (const c of s.catalogs) {
      const origin = JSON.parse(c.provenance);
      if (origin.blockTypesSha256 !== profile.blockTypesSha256 || origin.blockConfigSha256 !== profile.blockConfigSha256)
        warnings.add('CATALOG_MISMATCH ' + c.id);
    }
    for (const [, path] of catalogIssues(s, profile.ids.map(typeId => ({ typeId, status: 'present' })), []))
      warnings.add('UNKNOWN_BLOCK ' + path);
    const ids = new Set(profile.ids);
    for (const cell of structure?.cells ?? []) if (!ids.has(cell[3])) warnings.add('STRUCTURE_BLOCK ' + cell[3]);
  }
  const checks = pack.scripts.flatMap(script => targets(project, script.dialogueRef, structure));
  for (const row of checks) if (row.result !== 'ACTIVATABLE') warnings.add(row.node + ' ' + row.result);
  return { plan, build: profile?.build, structure: structure?.id, checks, warnings: [...warnings], nativeQualified: false, deployed: false };
}

const columns = ['PLAYER,QUEST_ID,STATUS,STEP,STARTED_AT,COMPLETED_AT','PLAYER,NPC_ID,SCORE',
  'PLAYER,QUEST_ID,RULE_VERSION,INSTANCE_ID,STATUS,STAGE_ID,REVISION,CLOSED_AT'];
export function progression(raw) {
  const [header, ...rows] = csvRows(raw.replace(/^\uFEFF/, ''), false);
  assert(header && columns.includes(header.join(',')), 'HSQLDB_COLUMNS');
  const keys = new Set();
  for (const row of rows) {
    const identity = JSON.stringify(row.slice(0, 2));
    assert(row.length === header.length && row[0] && row[1] && !keys.has(identity), 'HSQLDB_ROW');
    keys.add(identity);
    for (const [index, column] of header.entries()) if (['SCORE','STEP','STARTED_AT','COMPLETED_AT','REVISION','CLOSED_AT'].includes(column)) {
      if (column === 'CLOSED_AT' && !row[index]) continue;
      assert(/^-?\d+$/.test(row[index]), 'HSQLDB_NUMBER');
    }
  }
  return rows.map(row => Object.fromEntries(header.map((name, i) => [name, row[i]])));
}
export function gameLog(raw, script) {
  const results = [];
  for (const text of raw.split(/\r?\n/)) {
    if (!/error|exception|warn|stack traceback|invalid_|failed|\blua\b/i.test(text)) continue;
    const match = /(?:\.lua:|\]:|\bline\s+)(\d+)/i.exec(text);
    const line = match ? Number(match[1]) : null;
    const span = script.sourceMap.find(s => s.start.line <= line && line <= s.end.line);
    results.push({ text: text.slice(0, 1024), line, candidateNode: span?.nodeId });
    if (results.length === 500) break;
  }
  return results;
}
export function reviewedFiles(reviewed, stamp) {
  assert(reviewed && reviewed.stamp === stamp, 'REVIEW_STALE');
  return { report: JSON.stringify(reviewed.report, null, 2), pack: packageText(reviewed.pack) };
}
