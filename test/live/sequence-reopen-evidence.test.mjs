import assert from 'node:assert/strict';
import test from 'node:test';
import { qualifySequenceReopen } from './sequence-reopen-evidence.mjs';

const expected = { player: 'alice', npc: 'ENTITY_CREATURE_1_0', npcName: 'Fixture', npcId: 9,
  playerStateId: 2, clientId: 3, rounds: 2, intervalMs: 1000, timeoutMs: 3000 };
const generation = round => '12345678-1234-1234-1234-' + round.toString(16).padStart(12, '0');
const event = (round, phase, observations, evalClockMs, changes = {}) => 'NPCC_L13_NATIVE|' + Object.entries({
  phase, player: 'alice', npc: 'ENTITY_CREATURE_1_0', nativeName: 'Fixture', ai: String(10 + round),
  generation: generation(round), pending: 1, observations, code: 'nil', reason: 'nil', navigation: 'nil',
  result: phase === 'start' ? '-1' : 'false', clockMs: evalClockMs + 2, startedAtMs: 100,
  evalClockMs, queueSize: 1, receiptCount: 0, ...changes,
}).map(([key, value]) => key + '=' + value).join('|');
const opened = '[DIALOG] CONVERSATION PARTNER: AICharacter[(ENTITY_CREATURE_1_0)(Fixture)(9)]';
const closed = '[SERVER] PlS[alice ; id(2)(3)f(0)] canceling conversation with AIPlayer(Fixture, 9)';
const fixture = () => ({ passed: true, errors: [], cleanupErrors: [], steps: [1, 2].flatMap(round => [
  { id: 'open-' + round, evidence: opened },
  { id: 'enter-' + round, evidence: event(round, 'start', 0, 100) + '\n' + event(round, 'poll', 1, 100) },
  { id: 'close-' + round, evidence: closed + '\n' + event(round, 'poll', 2, 1100) },
]).map((step, index) => ({ ...step, elapsedMs: 2, cursor: 'cursor-' + index, nextCursor: 'cursor-' + (index + 1) })) });

test('qualifies fresh native opens, distinct registrations and bounded owned queues, not GC', () => {
  const result = qualifySequenceReopen(fixture(), expected);
  assert.deepEqual(result, { player: 'alice', npc: 'ENTITY_CREATURE_1_0', rounds: 2,
    generations: [generation(1), generation(2)], ais: ['11', '12'], observations: [2, 2],
    totalObservations: 4, maximumPending: 1, maximumQueueSize: 1, maximumReceiptCount: 0 });
  // A notification-only old wait can still tick before the next open reaches
  // the server. It cannot resume after the actual replacement opening.
  const r = fixture(); r.steps[3].evidence = event(1, 'poll', 3, 2100) + '\n' + opened;
  assert.deepEqual(qualifySequenceReopen(r, expected).observations, [3, 2]);
  r.steps[3].evidence = opened + '\n' + event(1, 'poll', 3, 2100);
  assert.throws(() => qualifySequenceReopen(r, expected));
});

test('rejects gaps, replay, wrong native identities and missing lifecycle receipts', () => {
  for (const change of [
    r => { r.steps[3].evidence = ''; },
    r => { r.steps[3].evidence += '\n' + opened; },
    r => { r.steps[3].evidence = opened.replace('Fixture', 'Other'); },
    r => { r.steps[5].evidence = r.steps[5].evidence.replace(closed, ''); },
    r => { r.steps[5].evidence += '\n' + closed; },
    r => { r.steps[5].evidence = r.steps[5].evidence.replace('id(2)(3)', 'id(4)(3)'); },
    r => { r.steps[4].evidence = ''; },
    r => { r.steps[4].evidence += '\n' + event(2, 'start', 0, 100); },
    r => { r.steps[5].evidence = closed + '\n' + event(2, 'poll', 3, 2100); },
    r => { r.steps[5].evidence = event(2, 'poll', 2, 1100) + '\n' + closed; },
    r => { r.steps[5].evidence = closed; },
    r => { r.steps[5].evidence += '\n' + event(2, 'complete', 2, 1200); },
    r => { r.steps[4].evidence = r.steps[4].evidence.replaceAll(generation(2), generation(1)); },
    r => { r.steps[4].evidence = r.steps[4].evidence.replaceAll('ai=12|', 'ai=11|'); },
    r => { r.steps[5].evidence += '\n[ADMIN COMMAND] [ERROR] native failure'; },
  ]) {
    const r = fixture(); change(r); assert.throws(() => qualifySequenceReopen(r, expected));
  }
});

test('rejects corrupt start/poll resources, skipped counters and interval/deadline violations', () => {
  for (const changes of [{ pending: 0 }, { observations: 1 }, { code: '3' }, { reason: 'owner-lost' },
    { navigation: 'suppressed' }, { result: 'false' }, { queueSize: 2 }, { receiptCount: 1 }]) {
    const r = fixture(); r.steps[4].evidence = event(2, 'start', 0, 100, changes) + '\n' + event(2, 'poll', 1, 100);
    assert.throws(() => qualifySequenceReopen(r, expected));
  }
  for (const changes of [{ pending: 0 }, { observations: 3 }, { code: '0' }, { reason: 'deadline' },
    { navigation: 'confirmed' }, { result: '-1' }, { queueSize: 2 }, { receiptCount: 1 },
    { ai: '13' }, { generation: generation(1) }, { startedAtMs: 101 }, { evalClockMs: 99 },
    { evalClockMs: 1099 }, { evalClockMs: 3100 }]) {
    const r = fixture(); r.steps[5].evidence = closed + '\n' + event(2, 'poll', 2, 1100, changes);
    assert.throws(() => qualifySequenceReopen(r, expected));
  }
});

test('requires complete cursor handoff and meaningful native cohort expectations', () => {
  for (const change of [
    r => { delete r.steps[1].cursor; },
    r => { r.steps[1].nextCursor = ''; },
    r => { r.steps[1].nextCursor = r.steps[1].cursor; },
    r => { r.steps[1].cursor = 'not-connected'; },
    r => { r.steps[1].elapsedMs = NaN; },
    r => { r.steps[1].elapsedMs = -1; },
  ]) {
    const r = fixture(); change(r); assert.throws(() => qualifySequenceReopen(r, expected));
  }
  for (const changes of [{ rounds: 1 }, { rounds: NaN }, { rounds: Number.MAX_SAFE_INTEGER + 1 },
    { rounds: 3 }, { playerStateId: 0 }, { clientId: 0 }]) {
    assert.throws(() => qualifySequenceReopen(fixture(), { ...expected, ...changes }));
  }
});
