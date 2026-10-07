import assert from 'node:assert/strict';
import test from 'node:test';
import { qualifySequenceDeath } from './sequence-death-evidence.mjs';

const expected = { player: 'alice', npc: 'ENTITY_CREATURE_1_0', npcName: 'Fixture', npcId: 9,
  playerBodyId: 7, intervalMs: 1000, timeoutMs: 3000, observationMs: 3500 };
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
const opened = '[DIALOG] CONVERSATION PARTNER: AICharacter[(ENTITY_CREATURE_1_0)(Fixture)(9)]';
const killed = 'PlayerCharacter[(ENTITY_PLAYERCHARACTER_alice)(7)] killed AI AIPlayer(Fixture, 9)';
const removed = '[ENTITIES] removed object from loaded state AICharacter[(ENTITY_CREATURE_1_0)(Fixture)(9)]; 9';
const fixture = () => ({ passed: true, errors: [], cleanupErrors: [], steps: [
  { id: 'open-before-native-death', evidence: opened },
  { id: 'enter-bounded-wait', evidence: event('start', 0, 100) + '\n' + event('poll', 1, 100) },
  { id: 'native-death-and-observe', elapsedMs: 4000, requiredObservationMs: 3500, observedMs: 3500,
    evidence: event('poll', 2, 1100) + '\n' + killed + '\n' + removed + '\n' + event('complete', 2, 1200) },
] });

test('requires native player kill, exact character removal and suppressed cancellation', () => {
  const result = { player: 'alice', npc: 'ENTITY_CREATURE_1_0', generation: '12345678-1234-1234-1234-123456789abc',
    ai: '-4', observations: 2, observedMs: 3500, code: 3, reason: 'owner-lost', navigation: 'suppressed' };
  assert.deepEqual(qualifySequenceDeath(fixture(), expected), result);
  const r = fixture(); r.steps[2].evidence = event('poll', 2, 1100) + '\n' + killed
    + '\n' + event('complete', 2, 1100) + '\n' + removed;
  assert.deepEqual(qualifySequenceDeath(r, expected), result);
});

test('rejects a mere command, another victim/shooter, missing effects or reused registration', () => {
  for (const change of [
    r => { r.steps[0].evidence = ''; },
    r => { r.steps[0].evidence += '\n' + opened; },
    r => { r.steps[0].evidence = opened.replace('CREATURE_1', 'CREATURE_2'); },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(killed, '[ADMIN COMMAND] DESTROY: Fixture'); },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(killed, killed.replace('alice', 'bob')); },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(killed, killed.replace('(7)', '(8)')); },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(killed, killed.replace('Fixture', 'Other')); },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(killed, killed.replace(', 9)', ', 10)')); },
    r => { r.steps[2].evidence += '\n' + killed; },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(removed, ''); },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(removed, removed.replace('CREATURE_1', 'CREATURE_2')); },
    r => { r.steps[2].evidence += '\n' + removed; },
    r => { r.steps[2].evidence = removed + '\n' + killed + '\n' + event('complete', 2, 1200); },
    r => { r.steps[2].evidence = event('complete', 2, 1200) + '\n' + killed + '\n' + removed; },
    r => { r.steps[2].evidence += '\n' + event('poll', 3, 2100); },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace('|navigation=suppressed|', '|navigation=confirmed|'); },
    r => { r.steps[2].evidence += '\njava.lang.AssertionError: combat'; },
  ]) {
    const r = fixture(); change(r); assert.throws(() => qualifySequenceDeath(r, expected));
  }
});

test('rejects unknown shooter identities and incomplete post-death windows', () => {
  for (const playerBodyId of [0, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => qualifySequenceDeath(fixture(), { ...expected, playerBodyId }));
  }
  const r = fixture(); r.steps[2].observedMs = 3499;
  assert.throws(() => qualifySequenceDeath(r, expected));
});
