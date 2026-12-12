import { importProjectBlockCatalog } from '../src/project/ProjectCatalog.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { gameLog, progression, readProfile, review, reviewedFiles, scene, targets } from '../ui/src/projectBridge.js';
import { installBridge, projectCells } from '../ui/src/projectBridgeUi.js';
import { simulationFixture, simulationActionIr } from './simulation-fixtures.js';
import { projectFromDialogue } from '../src/project/NpcProject.js';
import { compileProjectPackage } from '../src/project/ProjectPackage.js';

function setup(dynamic = false) {
  let seq = 0;
  const ir = simulationActionIr({ kind: 'activate-block', x: 1, y: 2, z: 3, active: true });
  if (dynamic) {
    ir.variables = [{ name: 'coordinate', scope: 'module', value: 1 }];
    ir.nodes[0].bindings = [{ property: 'x', variable: 'coordinate' }];
  }
  const project = projectFromDialogue(ir, { engine: 'test', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'entity-' + ++seq);
  const id = project.semantics.dialogues[0].id;
  return { project, id, pack: compileProjectPackage(project, id).package };
}
const grid = { id: 'Ship', cells: [[1,2,3,5,true,true],[2,2,3,6,false,true],[0,2,3,7,false,false]] };
const profile = { format: 'npc-server-profile', version: 1, build: 'test', blockConfigSha256: 'a'.repeat(64),
  blockTypesSha256: 'b'.repeat(64), ids: [5,6], structures: [grid], sample: { credits: 21, factionId: -1, creative: true } };
describe('Offline StarMade workshop', () => {
  it('checks private profiles, explicit activation grids, aliases, conflict and actor isolation', () => {
    assert.equal(readProfile(profile), profile);
    const invalid = fields => assert.throws(() => readProfile({ ...profile, ...fields }), /PROFILE/);
    invalid({ version: 2 }); invalid({ blockConfigSha256: 2 }); invalid({ ids: [5,5] });
    invalid({ structures: [grid,grid] }); invalid({ sample: { ...profile.sample, credits: -1 } });
    invalid({ structures: [{ ...grid, cells: [grid.cells[0],grid.cells[0]] }] });
    invalid({ structures: [{ ...grid, cells: [[1,1,1,0,false,true]] }] });
    const sample = simulationFixture(), next = scene(sample, 'alice', grid, profile.sample);
    assert.equal(next.ports.players[0].credits, 21); assert.equal(next.ports.players[1].credits, 100);
    assert.equal(next.ports.structures.at(-1).blocks.length, 2);
    assert.throws(() => scene(next, 'alice', grid, null), /CONFLICT/);
    assert.throws(() => scene(next, 'ghost', grid, null), /UNKNOWN_ACTOR/);
    assert.throws(() => scene(next, 'alice', null, null), /SELECT_STRUCTURE/);
    assert.equal(scene(sample, 'alice', grid, null).ports.players[0].credits, 100);
    assert.equal(readProfile({ ...profile, sample: null }).sample, null);
    assert.equal(scene(sample, 'alice', null, profile.sample).ports.players[0].creative, true);
    assert.equal(sample.ports.players[0].creative, false);
    assert.deepEqual(projectCells([[0,0,0]], 45, 80), [{ index: 0, x: 270, y: 160 }]);
  });
  it('checks project and server data, runtime coordinate bindings and reviewed snapshots', async () => {
    const { project, id, pack } = setup();
    assert.equal(targets(project, id, grid)[0].result, 'ACTIVATABLE');
    assert.equal(targets(project, id, { cells: [] })[0].result, 'MISSING');
    assert.equal(targets(project, id, { cells: [[1,2,3,1,false,false]] })[0].result, 'NOT_ACTIVATABLE');
    assert.equal(targets(setup(true).project, id, grid)[0].result, 'DYNAMIC');
    assert.deepEqual((await review(project, pack, null, null)).warnings, ['NO_SERVER_PROFILE', project.semantics.nodes[0].id + ' NO_STRUCTURE']);
    const report = await review(project, pack, profile, grid);
    assert.deepEqual(report.warnings, ['CATALOG_NOT_PINNED','STRUCTURE_BLOCK 7']);
    assert.equal(report.deployed, false); assert.equal(report.nativeQualified, false);
    const imported = await importProjectBlockCatalog(project, { build: 'test', blockTypes: 'ORE=5',
      blockConfig: '<Config><Element><Block name="Ore" type="ORE"><Deprecated>false</Deprecated></Block></Element></Config>' },
      { id: 'x', resourceId: 'ref', name: 'Test', path: 'private/catalog.json' });
    const copy = imported.project, sample = simulationFixture();
    sample.dialogueRef = id; sample.ports.players[0].inventory = { 5: 1 }; copy.semantics.scenarios.push(sample);
    const updated = compileProjectPackage(copy, id).package;
    const other = { ...profile, ...imported.fingerprint, build: 'newer', ids: [] };
    const warnings = (await review(copy, updated, other, null)).warnings;
    assert.ok(warnings.includes('BUILD_MISMATCH')); assert.match(warnings.join(), /UNKNOWN_BLOCK/);
    assert.ok((await review(copy, updated, profile, grid)).warnings.includes('CATALOG_MISMATCH x'));
    assert.throws(() => reviewedFiles({ stamp: 'a' }, 'b'), /STALE/);
  });
  it('parses only recognized HSQLDB CSV headers and links candidate log lines without executing inputs', () => {
    assert.deepEqual(progression('PLAYER,NPC_ID,SCORE\n"=A,B",npc,-10'), [{ PLAYER: '=A,B', NPC_ID: 'npc', SCORE: '-10' }]);
    assert.equal(progression('PLAYER,QUEST_ID,RULE_VERSION,INSTANCE_ID,STATUS,STAGE_ID,REVISION,CLOSED_AT\nA,B,1,i,active,s,1,')[0].STAGE_ID, 's');
    assert.throws(() => progression('CREATE TABLE'), /COLUMNS/);
    assert.throws(() => progression('PLAYER,NPC_ID,SCORE\na,b,1\na,b,2'), /ROW/);
    assert.throws(() => progression('PLAYER,NPC_ID,SCORE\na,b,not-a-number'), /NUMBER/);
    const script = setup().pack.scripts[0], span = script.sourceMap[0];
    const rows = gameLog('silent\nWARN pending\nERROR file.lua:' + span.start.line, script);
    assert.equal(rows[1].candidateNode, span.nodeId); assert.equal(rows[0].line, null);
    assert.equal(gameLog('WARN\n'.repeat(501), script).length, 500);
  });
  it('imports multiple grids, renders projections, picks cells, shows code spans and downloads only reviewed data', async () => {
    const { window } = new JSDOM(readFileSync('ui/shell.html','utf8')), doc = window.document;
    const el = key => doc.getElementById('bridge' + key), run = key => el(key).onclick(), result = () => el('Result').textContent;
    const { project, id } = setup(), draft = { project, stamp: 1, dirty: false };
    let selected = 'unknown', accepted = false, picked, sceneDraft, editable = true, viewed;
    const downloads = [], fields = {}, groups = [];
    const ui = { businessView: () => draft, simulationInputState: () => ({ legacy: false }),
      controller: { editable: () => editable, dialogueId: () => id } };
    const author = { selection: () => ({ entityId: selected, blockId: 1 }), selectEntity: id => { picked = id; }, showView: key => { viewed = key; } };
    const simulation = { stageScene(fn) { sceneDraft = fn(simulationFixture(), 'alice'); return accepted; } };
    const block = { getField: () => true, getInputTargetBlock: () => null, setFieldValue(v,k) { fields[k] = v; } };
    const canvas = el('Canvas'); canvas.getContext = () => ({ clearRect() {}, fillRect() {}, strokeRect() {} });
    Object.defineProperties(canvas, { clientWidth: { value: 540 }, clientHeight: { value: 320 } });
    window.confirm = () => accepted; window.URL.createObjectURL = () => 'blob:test'; window.URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
    el('Dialog').showModal = () => {}; el('Dialog').close = () => {};
    installBridge(window, ui, author, simulation, { Events: { setGroup: v => groups.push(v) } }, { getBlockById: () => block });
    const load = (key, files) => {
      Object.defineProperty(el(key),'files',{ value: files, configurable: true }); return el(key).onchange();
    };
    const file = { name: 'p', size: 40, text: () => JSON.stringify(profile) };
    await run('Title'); await el('Active').onchange(); await run('Report'); assert.match(result(), /STALE/);
    await run('Apply'); assert.match(result(), /LITERAL/);
    await run('Locate'); assert.match(result(), /NOT_MAPPED/);
    selected = project.semantics.nodes[0].id; await run('Locate'); assert.ok(el('Lua').textContent.length);
    await run('Go'); assert.equal(picked, selected); el('Line').value = '0'; await run('Go'); assert.match(result(), /NOT_MAPPED/);
    await load('Profile', []); assert.match(result(), /1_TO_8/);
    await load('Profile', [{ size: 9000000 }]); assert.match(result(), /FILE_LIMIT/);
    await Promise.all([load('Profile', [file]),load('Profile', [file,file])]); assert.equal(el('Server').children.length, 2);
    await el('Server').onchange(); await el('Tilt').oninput(); await el('Structure').onchange();
    assert.equal(el('Point').children.length, 2);
    el('Active').checked = false; await el('Active').onchange(); assert.equal(el('Point').children.length, 3);
    const pt = projectCells(grid.cells,35,30).find(p => p.index === 1);
    await canvas.onclick({ offsetX: pt.x, offsetY: pt.y }); await run('Apply');
    assert.deepEqual(fields, { X: 2, Y: 2, Z: 3 }); assert.deepEqual(groups, [true,false]);
    await run('Check'); assert.match(result(), /ACTIVATABLE/);
    await run('Scene'); assert.equal(sceneDraft.ports.players[0].credits, 100);
    accepted = true; el('Player').checked = true; await run('Scene'); assert.equal(viewed, 'test'); assert.equal(sceneDraft.ports.players[0].credits, 21);
    await load('Log', [{ ...file, text: () => 'WARN line 4' }]); assert.match(result(), /WARN/);
    await load('Progress', [{ ...file, text: () => 'PLAYER,NPC_ID,SCORE\nA,B,42' }]); assert.match(result(), /42/);
    const pending = run('Plan'); draft.stamp++; await pending; assert.match(result(), /STALE/);
    await run('Plan'); assert.match(result(), /npc-deployment-plan/);
    await run('Report'); await run('Pack'); assert.equal(downloads.length, 2);
    await run('Admin'); assert.match(result(), /EDITABLE/);
    project.presentation.workspaces[id] = { large: 'x'.repeat(512000) }; await run('Admin'); assert.match(result(), /LIMIT/);
    project.presentation.workspaces[id] = {}; accepted = false; await run('Admin'); assert.equal(downloads.length, 2);
    accepted = true; await run('Admin'); assert.equal(downloads.at(-1), 'npc-admin-workspace.json');
    draft.dirty = true; await run('Plan'); assert.match(result(), /UNAPPLIED/);
    draft.dirty = false; project.semantics.dialogues[0].rootNodeRef = 'gone'; await run('Plan'); assert.match(result(), /PROJECT/);
    window.close();
  });
});
