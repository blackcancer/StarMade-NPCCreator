import assert from 'node:assert/strict';
import test from 'node:test';
import { qualifySequencePhysical } from './sequence-physical-evidence.mjs';

const expected = { player: 'alice', npc: 'ENTITY_CREATURE_1_0', npcName: 'Fixture', npcId: 9,
  ship: 'ENTITY_SHIP_Gate', shipName: 'Gate', shipId: 10, doorType: 588,
  initial: [14,16,16], pathFrom: [14,15,16], target: [19,16,18], intervalMs: 100, timeoutMs: 3000 };
const generation = i => '12345678-1234-1234-1234-' + String(i).padStart(12, '0');
const native = (i, phase, observations, clock, changes) => 'NPCC_L13_NATIVE|' + Object.entries({
  phase, player: 'alice', npc: expected.npc, nativeName: 'Fixture', ai: '11', generation: generation(i),
  pending: 1, observations, code: 'nil', reason: 'nil', navigation: 'nil', result: '-1',
  clockMs: clock, startedAtMs: [100,200,500][i - 1], evalClockMs: clock, queueSize: 1, receiptCount: i - 1, ...changes,
}).map(([key,value]) => key + '=' + value).join('|');
const physical = (phase, changes) => 'NPCC_L13_PHYSICAL|' + Object.entries({
  phase, player: 'alice', npc: expected.npc, ship: expected.ship, ai: '11', state: 'move', result: 'nil',
  x: 14, y: 16, z: 16, worldX: 0, worldY: 0, worldZ: -5.5,
  doorType: 588, doorActive: false, requests: 0, pathSize: -1, pending: 0, receipts: 1, ...changes,
}).map(([key,value]) => key + '=' + value).join('|');
const terminal = (i, count, clock) => native(i, 'complete', count, clock,
  { pending: 0, code: '0', reason: 'condition-true', navigation: 'confirmed', result: '0', queueSize: 0, receiptCount: i });
const atTarget = { x: 19, y: 16, z: 18, worldX: -2, worldY: 0, worldZ: -1, pathSize: 0 };
const opened = '[DIALOG] CONVERSATION PARTNER: AICharacter[(' + expected.npc + ')(Fixture)(9)]';
const path = 'AIPlayer(Fixture, 9) QUEUING ABSOLUTE (UNSAVE) PATH (14, 15, 16) -> (19, 16, 18); Affinity: Ship[Gate](10)';
const fixture = () => ({ passed: true, errors: [], cleanupErrors: [], steps: [
  { id: 'assign-physical-sequence', evidence: '' },
  { id: 'open-physical-sequence', evidence: opened },
  { id: 'run-physical-sequence', evidence: [
    physical('before-close', { state: 'close', doorActive: true, receipts: 0 }),
    physical('after-close', { state: 'close', result: '0', doorActive: true, requests: 1, receipts: 0 }),
    native(1, 'start', 0, 100, {}), terminal(1, 1, 110),
    physical('complete', { result: '0' }),
    physical('before-move', {}), path, physical('after-move', { result: '-1' }),
    native(2, 'start', 0, 200, {}), native(2, 'poll', 1, 200, { result: 'false' }),
    physical('poll', { state: 'arrival', result: 'false', pending: 1, pathSize: 1 }),
    native(2, 'poll', 2, 300, { result: 'false' }),
    physical('poll', { state: 'arrival', result: 'false', pending: 1, pathSize: 1, x: 17, worldZ: -3 }),
    terminal(2, 3, 400), physical('complete', { state: 'door', result: '0', receipts: 2, ...atTarget }),
    physical('before-open', { state: 'door', receipts: 2, ...atTarget }),
    physical('after-open', { state: 'door', result: '0', requests: 1, receipts: 2, ...atTarget }),
    native(3, 'start', 0, 500, {}), terminal(3, 1, 510),
    physical('complete', { state: 'done', result: '0', doorActive: true, receipts: 3, ...atTarget }),
  ].join('\n') },
].map((step,index) => ({ ...step, elapsedMs: 10, cursor: 'cursor-' + index, nextCursor: 'cursor-' + (index + 1) })) });

test('qualifies actual ordered closure, path submission, physical arrival and consumed opening', () => {
  assert.deepEqual(qualifySequencePhysical(fixture(), expected), {
    player: 'alice', npc: expected.npc, ship: expected.ship, ai: '11', generations: [1,2,3].map(generation),
    observations: [1,3,1], initial: [14,16,16], pathFrom: [14,15,16], target: [19,16,18],
    doorType: 588, finalActive: true, pending: 0, requests: 0, receipts: 3,
  });
});

test('rejects absent/replayed effects, wrong identity, request-only success and fabricated arrival', () => {
  const markers = [physical('before-close', { state: 'close', doorActive: true, receipts: 0 }),
    physical('after-close', { state: 'close', result: '0', doorActive: true, requests: 1, receipts: 0 }),
    physical('complete', { result: '0' }), physical('before-move', {}), path,
    physical('after-move', { result: '-1' }),
    physical('complete', { state: 'door', result: '0', receipts: 2, ...atTarget }),
    physical('before-open', { state: 'door', receipts: 2, ...atTarget }),
    physical('after-open', { state: 'door', result: '0', requests: 1, receipts: 2, ...atTarget }),
    physical('complete', { state: 'done', result: '0', doorActive: true, receipts: 3, ...atTarget })];
  for (const marker of markers) {
    for (const replacement of ['', marker + '\n' + marker]) {
      const r = fixture(); r.steps[2].evidence = r.steps[2].evidence.replace(marker, replacement);
      assert.throws(() => qualifySequencePhysical(r, expected));
    }
  }
  for (const [before, after] of [
    ['|ship=ENTITY_SHIP_Gate', '|ship=ENTITY_SHIP_Other'], ['|ai=11|state=door', '|ai=12|state=door'],
    ['|doorType=588', '|doorType=122'], ['|worldX=-2', '|worldX=NaN'], ['|x=19', '|x=14'],
    ['|phase=after-open', '|phase=before-open'], ['|result=-1|x=14', '|result=0|x=14'],
    ['|state=done|result=0', '|state=done|result=-1'], ['|requests=1', '|requests=0'],
    ['|worldZ=-3', '|worldZ=-5.5'], ['|pathSize=1', '|pathSize=-1'],
    ['|state=arrival|result=false', '|state=arrival|result=true'],
    ['|doorActive=true|requests=0|pathSize=0', '|doorActive=false|requests=0|pathSize=0'],
    ['|receipts=3', '|receipts=2'], ['|pending=0|receipts=3', '|pending=1|receipts=3'],
    ['PATH (14, 15, 16)', 'PATH (14, 16, 16)'],
  ]) {
    const r = fixture(); r.steps[2].evidence = r.steps[2].evidence.replaceAll(before, after);
    assert.throws(() => qualifySequencePhysical(r, expected), before);
  }
  const swapped = fixture(); const lines = swapped.steps[2].evidence.split('\n');
  [lines[4], lines[7]] = [lines[7], lines[4]]; swapped.steps[2].evidence = lines.join('\n');
  assert.throws(() => qualifySequencePhysical(swapped, expected));
  for (const suffix of ['\n[ADMIN COMMAND] TELEPORT_UID_TO unrelated', '\nLuaError: failure']) {
    const r = fixture(); r.steps[2].evidence += suffix;
    assert.throws(() => qualifySequencePhysical(r, expected));
  }
});

test('rejects corrupt bounded native callbacks and lost observations', () => {
  const start = native(2, 'start', 0, 200, {}), poll = native(2, 'poll', 2, 300, { result: 'false' }), end = terminal(2, 3, 400);
  for (const [marker, changes] of [
    [start, { pending: 0 }], [start, { observations: 1 }], [start, { result: '0' }], [start, { evalClockMs: 199 }],
    [poll, { observations: 3 }], [poll, { evalClockMs: 299 }], [poll, { result: 'true' }], [poll, { queueSize: 2 }],
    [poll, { startedAtMs: 201 }], [poll, { ai: '12' }], [poll, { generation: generation(1) }],
    [end, { observations: 2 }], [end, { evalClockMs: 3200, clockMs: 3200 }], [end, { evalClockMs: 300 }],
    [end, { code: '1' }], [end, { navigation: 'suppressed' }], [end, { pending: 1 }], [end, { receiptCount: 1 }],
  ]) {
    const r = fixture(); let replacement = marker;
    for (const [field, value] of Object.entries(changes)) replacement = replacement.replace(new RegExp('\\|' + field + '=[^|]+'), '|' + field + '=' + value);
    r.steps[2].evidence = r.steps[2].evidence.replace(marker, replacement);
    assert.throws(() => qualifySequencePhysical(r, expected));
  }
  for (const replacement of ['', start + '\n' + start]) {
    const r = fixture(); r.steps[2].evidence = r.steps[2].evidence.replace(start, replacement);
    assert.throws(() => qualifySequencePhysical(r, expected));
  }
});

test('requires a pinned valid physical expectation and strict fields', () => {
  for (const changes of [{ ship: 'Other' }, { shipName: 'invalid name' }, { shipId: 0 }, { doorType: 0 },
    { initial: null }, { target: [1,2] }, { pathFrom: [1,2,NaN] }, { initial: [2147483648,0,0] }])
    assert.throws(() => qualifySequencePhysical(fixture(), { ...expected, ...changes }));
  for (const suffix of ['|extra=x', '|x=1']) {
    const r = fixture(); r.steps[2].evidence = r.steps[2].evidence.replace(physical('before-move', {}), physical('before-move', {}) + suffix);
    assert.throws(() => qualifySequencePhysical(r, expected));
  }
  for (const [before, after] of [['|doorActive=false', '|doorActive=nil'], ['|requests=0', '|requests=-1'],
    ['|phase=poll|', '|phase=other|'], ['|x=14', '|x=1.5'], ['|worldY=0', '|worldY=Infinity'],
    ['|worldY=0', '|worldY=1e309'], ['|worldY=0', '|worldY='], ['|x=14', '|x=2147483648'],
    ['|requests=0', '|requests=2'], ['|pending=0', '|pending=2'], ['|receipts=1', '|receipts=4'],
    ['|pathSize=-1', '|pathSize=-2'], ['|state=move', '|state=unknown']]) {
    const r = fixture(); r.steps[2].evidence = r.steps[2].evidence.replaceAll(before, after);
    assert.throws(() => qualifySequencePhysical(r, expected));
  }
  const r = fixture(); r.steps[1].evidence = '';
  assert.throws(() => qualifySequencePhysical(r, expected));
  const foreign = fixture(); foreign.steps[2].evidence += '\n' + native(4, 'poll', 1, 100, { startedAtMs: 100, result: 'false' });
  assert.throws(() => qualifySequencePhysical(foreign, expected));
});

test('requires genuine intermediate world movement on any axis, not a terminal teleport', () => {
  const progress = physical('poll', { state: 'arrival', result: 'false', pending: 1, pathSize: 1, x: 17, worldZ: -3 });
  for (const changes of [{ worldX: 1 }, { worldY: 1 }]) {
    const r = fixture(); r.steps[2].evidence = r.steps[2].evidence.replace(progress,
      physical('poll', { state: 'arrival', result: 'false', pending: 1, pathSize: 1, x: 17, ...changes }));
    assert.equal(qualifySequencePhysical(r, expected).finalActive, true);
  }
});

test('requires fresh atomic checkpoints and valid elapsed metadata', () => {
  for (const change of [
    r => { delete r.steps[1].cursor; }, r => { r.steps[1].nextCursor = ''; },
    r => { r.steps[1].nextCursor = r.steps[1].cursor; }, r => { r.steps[1].cursor = 'skipped'; },
    r => { r.steps[1].elapsedMs = NaN; }, r => { r.steps[1].elapsedMs = -1; },
  ]) {
    const r = fixture(); change(r); assert.throws(() => qualifySequencePhysical(r, expected));
  }
});
