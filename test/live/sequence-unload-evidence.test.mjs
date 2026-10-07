import assert from 'node:assert/strict';
import test from 'node:test';
import { qualifySequenceUnload } from './sequence-unload-evidence.mjs';

const expected = { player: 'alice', npc: 'ENTITY_CREATURE_1_0', npcName: 'Fixture', npcId: 9,
  clientId: 3, intervalMs: 1000, timeoutMs: 3000, observationMs: 3500 };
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
const request = '[ADMIN COMMAND] SOFT_DESPAWN from RegisteredClient: alice (3) connected: true params: []';
const trigger = '[SEND][SERVERMESSAGE] [ADMIN COMMAND] DESTROY: AICharacter[(ENTITY_CREATURE_1_0)(Fixture)(9)] to RegisteredClient: alice (3) connected: true';
const removed = '[ENTITIES] removed object from loaded state AICharacter[(ENTITY_CREATURE_1_0)(Fixture)(9)]; 9';
const fixture = () => ({ passed: true, errors: [], cleanupErrors: [], steps: [
  { id: 'enter-bounded-wait', evidence: event('start', 0, 100) + '\n' + event('poll', 1, 100) },
  { id: 'unload-and-observe', elapsedMs: 4000, requiredObservationMs: 3500, observedMs: 3500,
    evidence: event('poll', 2, 1100) + '\n' + request + '\n' + trigger + '\n' + removed + '\n' + event('complete', 2, 1200) },
] });

test('requires soft unload, actual native removal and drained owner-lost cancellation', () => {
  const result = { player: 'alice', npc: 'ENTITY_CREATURE_1_0', generation: '12345678-1234-1234-1234-123456789abc',
    ai: '-4', observations: 2, observedMs: 3500, code: 3, reason: 'owner-lost', navigation: 'suppressed' };
  assert.deepEqual(qualifySequenceUnload(fixture(), expected), result);
  // Volatile deletion is visible before final native removal: callback ordering
  // is not required to wait for the collection's removal notification.
  const r = fixture(); r.steps[1].evidence = event('poll', 2, 1100) + '\n' + request + '\n' + trigger
    + '\n' + event('complete', 2, 1100) + '\n' + removed;
  assert.deepEqual(qualifySequenceUnload(r, expected), result);
});

test('rejects acknowledgements without effects, permanent deletion and mismatched native scope', () => {
  for (const change of [
    r => { r.steps[1].evidence = r.steps[1].evidence.replace(request, ''); },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace('SOFT_DESPAWN', 'DESTROY_UID'); },
    r => { r.steps[1].evidence += '\n' + request; },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace(request, '') + '\n' + request; },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace(trigger, ''); },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace(trigger, trigger.replace('alice', 'bob')); },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace(removed, ''); },
    r => { r.steps[1].evidence += '\n' + removed; },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace(removed, removed.replace('(9)]; 9', '(10)]; 10')); },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace(removed, removed.replace('Fixture', 'Other')); },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace(removed, removed.replace('CREATURE_1', 'CREATURE_2')); },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace('|code=3|', '|code=1|'); },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace('|navigation=suppressed|', '|navigation=confirmed|'); },
    r => { r.steps[1].evidence += '\n' + event('poll', 3, 2100); },
    r => { r.steps[1].evidence += '\n[ADMIN COMMAND] [ERROR] YOU ARE NOT AN ADMIN!'; },
    r => { r.steps[1].evidence += '\n[ERROR][ADMIN COMMAND] OBJECT TO DESTROY NOT FOUND'; },
  ]) {
    const r = fixture(); change(r); assert.throws(() => qualifySequenceUnload(r, expected));
  }
});

test('rejects invalid actor expectations and incomplete negative windows', () => {
  assert.throws(() => qualifySequenceUnload(fixture(), { ...expected, clientId: 0 }));
  const r = fixture(); r.steps[1].observedMs = 3499;
  assert.throws(() => qualifySequenceUnload(r, expected));
});
