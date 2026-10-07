import assert from 'node:assert/strict';
import test from 'node:test';
import { qualifySequenceClose } from './sequence-close-evidence.mjs';

const expected = { player: 'alice', npc: 'ENTITY_CREATURE_1_0', npcName: 'Fixture', npcId: 9, intervalMs: 1000, timeoutMs: 3000 };
const event = (phase, observations, evalClockMs, changes = {}) => {
  const values = {
    phase, player: 'alice', npc: 'ENTITY_CREATURE_1_0', nativeName: 'Fixture', ai: '-4',
    generation: '12345678-1234-1234-1234-123456789abc', pending: phase === 'complete' ? 0 : 1,
    observations, code: phase === 'complete' ? '1' : 'nil', reason: phase === 'complete' ? 'deadline' : 'nil',
    navigation: phase === 'complete' ? 'confirmed' : 'nil', result: phase === 'start' ? '-1' : phase === 'poll' ? 'false' : '0',
    clockMs: evalClockMs + 2, startedAtMs: 100, evalClockMs, queueSize: phase === 'complete' ? 0 : 1,
    receiptCount: phase === 'complete' ? 1 : 0, ...changes,
  };
  return 'NPCC_L13_NATIVE|' + Object.entries(values).map(([key, value]) => key + '=' + value).join('|');
};
const fixture = () => ({ passed: true, errors: [], cleanupErrors: [], steps: [
  { id: 'enter-bounded-wait', evidence: event('start', 0, 100) + '\n' + event('poll', 1, 100) },
  { id: 'close-notification', evidence: '[SERVER] PlS[alice ; id(2)(3)f(0)] canceling conversation with AIPlayer(Fixture, 9)\n' + event('poll', 2, 1100) },
  { id: 'native-timeout-after-close', evidence: event('poll', 3, 2100) + '\n' + event('complete', 3, 3100) },
] });

test('requires correlated native clocks, ownership, polling after close and drained work', () => {
  assert.deepEqual(qualifySequenceClose(fixture(), expected), {
    player: 'alice', npc: 'ENTITY_CREATURE_1_0', generation: '12345678-1234-1234-1234-123456789abc',
    ai: '-4', observations: 3, elapsedMs: 3000, minimumIntervalMs: 1000,
  });
});

test('rejects unsuccessful, incomplete, reordered or error-bearing native reports', () => {
  for (const mutate of [
    r => { r.passed = false; }, r => { r.errors.push('timeout'); }, r => { r.cleanupErrors.push('restore failed'); },
    r => { r.steps.pop(); }, r => { r.steps.reverse(); }, r => { r.steps[0].evidence = null; },
    r => { r.steps[0].evidence += '\norg.luaj.vm2.LuaError: broken'; },
    r => { r.steps[0].evidence += '\nException: absorbed'; },
    r => { r.steps[0].evidence += '\njava.lang.AssertionError: absorbed'; },
    r => { r.steps[0].evidence += '\njava.lang.NoSuchMethodError: native ABI mismatch'; },
    r => { r.steps[0].evidence += '\nHOOK_EXECUTION_FAILED'; },
    r => { r.steps[0].evidence += '\n[ADMIN COMMAND] [ERROR] YOU ARE NOT AN ADMIN!'; },
    r => { r.steps[0].evidence += '\n[ERROR][ADMIN COMMAND] OBJECT TO DESTROY NOT FOUND'; },
    r => { r.steps[0].evidence += '\nNPCC_L13_NATIVE|invalid'; },
    r => { r.steps[0].evidence += '\n' + event('start', 0, 100); },
    r => { r.steps[2].evidence = event('poll', 3, 2100); },
    r => { r.steps[0].evidence = 'no callback'; },
    r => { r.steps[1].evidence = event('poll', 2, 1100); },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace('Fixture, 9', 'Other, 9'); },
    r => { r.steps[1].evidence = r.steps[1].evidence.replace('PlS[alice', 'PlS[bob'); },
    r => { r.steps[1].evidence = ''; r.steps[2].evidence = event('complete', 1, 3100); },
  ]) {
    const report = fixture(); mutate(report); assert.throws(() => qualifySequenceClose(report, expected));
  }
});

test('rejects corrupt identities, fields, resources, outcomes and fabricated timing', () => {
  const corruptions = [
    ['player', 'bob'], ['npc', 'ENTITY_CREATURE_2_0'], ['nativeName', 'Other'], ['ai', 'different'],
    ['ai', '5'], ['generation', 'invalid'], ['generation', '12345678-1234-1234-1234-123456789abd'],
    ['pending', 2], ['observations', -1], ['observations', '01'], ['observations', 9007199254740992],
    ['observations', 0], ['observations', 4], ['code', '0'], ['reason', 'condition-true'],
    ['navigation', 'failed'], ['result', 'true'], ['clockMs', 2099], ['startedAtMs', 101],
    ['evalClockMs', 1099], ['evalClockMs', 3100], ['queueSize', 0], ['receiptCount', 1],
  ];
  for (const [key, value] of corruptions) {
    const report = fixture(); report.steps[2].evidence = event('poll', 3, 2100, { [key]: value }) + '\n' + event('complete', 3, 3100);
    assert.throws(() => qualifySequenceClose(report, expected), key + '=' + value);
  }
  for (const changes of [{ pending: 1 }, { observations: 2 }, { code: 2 }, { reason: 'owner-error' },
    { navigation: 'suppressed' }, { result: -1 }, { queueSize: 1 }, { receiptCount: 0 }, { evalClockMs: 3099 }]) {
    const report = fixture(); report.steps[2].evidence = event('poll', 3, 2100) + '\n' + event('complete', 3, 3100, changes);
    assert.throws(() => qualifySequenceClose(report, expected));
  }
  for (const changes of [{ pending: 0 }, { observations: 1 }, { result: 0 }, { queueSize: 0 }, { receiptCount: 1 },
    { code: '1' }, { reason: 'deadline' }, { navigation: 'confirmed' }]) {
    const report = fixture(); report.steps[0].evidence = event('start', 0, 100, changes) + '\n' + event('poll', 1, 100);
    assert.throws(() => qualifySequenceClose(report, expected));
  }
  const wrongKeys = fixture(); wrongKeys.steps[0].evidence = wrongKeys.steps[0].evidence.replace('|player=alice', '|extra=alice');
  assert.throws(() => qualifySequenceClose(wrongKeys, expected));
});

test('rejects invalid caller expectations and a close not followed by observations', () => {
  for (const changes of [{ player: '' }, { npc: 'bad|uid' }, { npcName: 'bad)' }, { npcId: 0 },
    { intervalMs: 0 }, { timeoutMs: 0 }, { timeoutMs: 9007199254740992 }, { intervalMs: 3001 }]) {
    assert.throws(() => qualifySequenceClose(fixture(), { ...expected, ...changes }));
  }
  const noLaterPoll = fixture();
  noLaterPoll.steps[0].evidence += '\n' + event('poll', 2, 1100) + '\n' + event('poll', 3, 2100);
  noLaterPoll.steps[1].evidence = '[SERVER] PlS[alice ; id(2)(3)f(0)] canceling conversation with AIPlayer(Fixture, 9)';
  noLaterPoll.steps[2].evidence = event('complete', 3, 3100);
  assert.throws(() => qualifySequenceClose(noLaterPoll, expected));
});
