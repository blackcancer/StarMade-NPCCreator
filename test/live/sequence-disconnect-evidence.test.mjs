import assert from 'node:assert/strict';
import test from 'node:test';
import { qualifySequenceDisconnect } from './sequence-disconnect-evidence.mjs';

const expected = { player: 'alice', npc: 'ENTITY_CREATURE_1_0', npcName: 'Fixture', npcId: 9,
  playerStateId: 2, clientId: 3, intervalMs: 1000, timeoutMs: 3000, observationMs: 3500 };
const event = (phase, observations, evalClockMs, changes = {}) => {
  const complete = phase === 'complete';
  return 'NPCC_L13_NATIVE|' + Object.entries({
    phase, player: 'alice', npc: 'ENTITY_CREATURE_1_0', nativeName: 'Fixture', ai: '-4',
    generation: '12345678-1234-1234-1234-123456789abc', pending: complete ? 0 : 1, observations,
    code: complete ? '3' : 'nil', reason: complete ? 'owner-lost' : 'nil',
    navigation: complete ? 'suppressed' : 'nil', result: phase === 'start' ? '-1' : complete ? '0' : 'false',
    clockMs: evalClockMs + 2, startedAtMs: 100, evalClockMs, queueSize: complete ? 0 : 1,
    receiptCount: complete ? 1 : 0, ...changes,
  }).map(([key, value]) => key + '=' + value).join('|');
};
const removed = '[SERVER][ClientLogout] saving and removing Player PlS[alice ; id(2)(3)f(0)]';
const done = '[SERVER] onLoggedOut DONE for RegisteredClient: alice (3) connected: true';
const fixture = () => ({ passed: true, errors: [], cleanupErrors: [], steps: [
  { id: 'enter-bounded-wait', evidence: event('start', 0, 100) + '\n' + event('poll', 1, 100) },
  { id: 'disconnect-and-observe', elapsedMs: 4000, requiredObservationMs: 3500, observedMs: 3500,
    evidence: event('poll', 2, 1100) + '\n' + removed + '\n' + done + '\n' + event('complete', 2, 1200) },
] });

test('qualifies native removal, suppressed cancellation and the full post-logout window', () => {
  assert.deepEqual(qualifySequenceDisconnect(fixture(), expected), {
    player: 'alice', npc: 'ENTITY_CREATURE_1_0', generation: '12345678-1234-1234-1234-123456789abc',
    ai: '-4', observations: 2, observedMs: 3500, code: 3, reason: 'owner-lost', navigation: 'suppressed',
  });
});

test('rejects missing cancellation, short windows, wrong native identities and stale callbacks', () => {
  for (const change of [
    r => { r.steps[1].observedMs = 3499; }, r => { r.steps[1].requiredObservationMs = 3499; },
    r => { r.steps[1].observedMs = NaN; }, r => { r.steps[1].observedMs = Infinity; },
    r => { r.steps[1].elapsedMs = 3499; }, r => { r.steps[1].elapsedMs = NaN; },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace(removed, ''); },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace('id(2)(3)', 'id(4)(3)'); },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace(done, ''); },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace(done, done.replace('alice', 'bob')); },
    r => { r.steps[1].evidence += '\n' + done; },
    r => { r.steps[1].evidence += '\n' + event('complete', 2, 1200); },
    r => { r.steps[1].evidence += '\n' + event('poll', 3, 2100); },
    r => { r.steps[1].evidence = event('poll', 2, 1100) + '\n' + event('complete', 2, 1200) + '\n' + removed + '\n' + done; },
    r => { r.steps[1].evidence = removed + '\n' + done + '\n' + event('poll', 2, 1100) + '\n' + event('complete', 2, 1200); },
    r => { r.steps[1].evidence = removed + '\n' + done; },
    r => { r.steps[0].evidence = ''; },
  ]) {
    const r = fixture(); change(r); assert.throws(() => qualifySequenceDisconnect(r, expected));
  }
});

test('rejects corrupt registration, polling and terminal resource/navigation receipts', () => {
  for (const changes of [{ pending: 0 }, { observations: 1 }, { code: 1 }, { reason: 'deadline' },
    { navigation: 'confirmed' }, { result: 0 }, { queueSize: 0 }, { receiptCount: 1 }]) {
    const r = fixture(); r.steps[0].evidence = event('start', 0, 100, changes) + '\n' + event('poll', 1, 100);
    assert.throws(() => qualifySequenceDisconnect(r, expected));
  }
  for (const changes of [{ pending: 0 }, { observations: 3 }, { code: 3 }, { reason: 'owner-lost' },
    { navigation: 'suppressed' }, { result: 0 }, { queueSize: 0 }, { receiptCount: 1 },
    { evalClockMs: 1099 }, { evalClockMs: 3100 }, { generation: '12345678-1234-1234-1234-123456789abd' },
    { ai: '5' }, { startedAtMs: 101 }]) {
    const r = fixture(); r.steps[1].evidence = event('poll', 2, 1100, changes) + '\n' + removed + '\n' + done + '\n' + event('complete', 2, 1200);
    assert.throws(() => qualifySequenceDisconnect(r, expected));
  }
  for (const changes of [{ pending: 1 }, { observations: 3 }, { code: 1 }, { reason: 'deadline' },
    { navigation: 'confirmed' }, { result: -1 }, { queueSize: 1 }, { receiptCount: 0 }, { evalClockMs: 1099 }]) {
    const r = fixture(); r.steps[1].evidence = event('poll', 2, 1100) + '\n' + removed + '\n' + done + '\n' + event('complete', 2, 1200, changes);
    assert.throws(() => qualifySequenceDisconnect(r, expected));
  }
});

test('rejects invalid window and actor expectations before admitting native evidence', () => {
  for (const changes of [{ playerStateId: 0 }, { clientId: 0 }, { observationMs: 2999 },
    { observationMs: NaN }, { observationMs: Number.MAX_SAFE_INTEGER + 1 }]) {
    assert.throws(() => qualifySequenceDisconnect(fixture(), { ...expected, ...changes }));
  }
  const r = fixture(); r.steps[0].evidence = event('start', 0, 100) + '\n' + event('poll', 1, 99);
  assert.throws(() => qualifySequenceDisconnect(r, expected));
});
