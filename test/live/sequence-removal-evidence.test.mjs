import assert from 'node:assert/strict';
import test from 'node:test';
import { qualifySequencePermanentRemoval } from './sequence-removal-evidence.mjs';

const expected = { player: 'alice', npc: 'ENTITY_CREATURE_1_0', npcName: 'Fixture', npcId: 9,
  intervalMs: 1000, timeoutMs: 3000, observationMs: 3500 };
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
const request = '[ADMIN COMMAND] DESTROY_UID from org.schema.schine.network.server.AdminLocalClient@abc params: [ENTITY_CREATURE_1_0]';
const trigger = '[SERVER-LOCAL-ADMIN] [ADMIN COMMAND] DESTROY: AICharacter[(ENTITY_CREATURE_1_0)(Fixture)(9)]';
const removed = '[ENTITIES] removed object from loaded state AICharacter[(ENTITY_CREATURE_1_0)(Fixture)(9)]; 9';
const fixture = () => ({ passed: true, errors: [], cleanupErrors: [], steps: [
  { id: 'open-before-permanent-removal', evidence: opened },
  { id: 'enter-bounded-wait', evidence: event('start', 0, 100) + '\n' + event('poll', 1, 100) },
  { id: 'permanent-removal-and-observe', elapsedMs: 4000, requiredObservationMs: 3500, observedMs: 3500,
    evidence: event('poll', 2, 1100) + '\n' + request + '\n' + trigger + '\n' + removed + '\n' + event('complete', 2, 1200) },
] });

test('requires exact UID deletion, native removal and drained cancellation', () => {
  assert.deepEqual(qualifySequencePermanentRemoval(fixture(), expected), {
    player: 'alice', npc: 'ENTITY_CREATURE_1_0', generation: '12345678-1234-1234-1234-123456789abc',
    ai: '-4', observations: 2, observedMs: 3500, code: 3, reason: 'owner-lost', navigation: 'suppressed',
  });
  const old = event('poll', 33, 32100, { ai: '5', generation: '12345678-1234-1234-1234-123456789abd' });
  const r = fixture(); r.steps[0].evidence = old + '\n' + opened;
  assert.equal(qualifySequencePermanentRemoval(r, expected).observations, 2);
  r.steps[0].evidence = opened + '\n' + old;
  assert.throws(() => qualifySequencePermanentRemoval(r, expected));
});

test('rejects soft unload, wrong UID/character, missing effects, bad scopes and replay', () => {
  for (const change of [
    r => { r.steps[0].evidence = ''; },
    r => { r.steps[0].evidence += '\n' + opened; },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(request, ''); },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace('DESTROY_UID', 'SOFT_DESPAWN'); },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(request, request.replace('CREATURE_1', 'CREATURE_2')); },
    r => { r.steps[2].evidence += '\n' + request; },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(request, '') + '\n' + request; },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(trigger, ''); },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(trigger, trigger.replace('Fixture', 'Other')); },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace(removed, ''); },
    r => { r.steps[2].evidence += '\n' + removed; },
    r => { r.steps[2].evidence += '\n' + event('poll', 3, 2100); },
    r => { r.steps[2].evidence = r.steps[2].evidence.replace('|navigation=suppressed|', '|navigation=confirmed|'); },
    r => { r.steps[2].evidence += '\n[ERROR][ADMIN COMMAND] OBJECT TO DESTROY NOT FOUND'; },
  ]) {
    const r = fixture(); change(r); assert.throws(() => qualifySequencePermanentRemoval(r, expected));
  }
});
