/** @fileoverview Read-only qualification of correlated, cursor-scoped L13 close/timeout evidence. */
import assert from 'node:assert/strict';

const fields = ['phase', 'player', 'npc', 'nativeName', 'ai', 'generation', 'pending', 'observations',
  'code', 'reason', 'navigation', 'result', 'clockMs', 'startedAtMs', 'evalClockMs', 'queueSize', 'receiptCount'];
const numeric = ['pending', 'observations', 'clockMs', 'startedAtMs', 'evalClockMs', 'queueSize', 'receiptCount'];

/**
 * Decode strict native callback fields and check declared actor/character identity.
 * The caller supplies a completed trusted live-runner report captured with fresh
 * journal cursors. Fabricated unit fixtures are not native acceptance evidence.
 * Decoding alone does not qualify timing, resource cleanup or a lifecycle event;
 * the scenario-specific qualifier must check those independently.
 */
export function readSequenceEvents(report, expected, stepIds) {
  assert.match(expected.player, /^[A-Za-z0-9_]{1,48}$/);
  assert.match(expected.npc, /^ENTITY_CREATURE_[0-9]+_[0-9]+$/);
  assert.match(expected.npcName, /^[A-Za-z0-9_]{1,48}$/);
  for (const field of ['npcId', 'intervalMs', 'timeoutMs']) {
    assert.ok(Number.isSafeInteger(expected[field]) && expected[field] > 0, 'positive bounded expectation: ' + field);
  }
  assert.ok(expected.timeoutMs >= expected.intervalMs);
  assert.equal(report.passed, true, 'runner must be terminal successful');
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.cleanupErrors, []);
  assert.deepEqual(report.steps.map(step => step.id), stepIds);
  for (const step of report.steps) assert.equal(typeof step.evidence, 'string');
  const lines = report.steps.map(step => step.evidence).join('\n').split(/\r?\n/);
  const events = [];
  for (const [position, line] of lines.entries()) {
    assert.doesNotMatch(line, /LuaError|ScriptException|Exception:|(?:[A-Za-z_$][\w$]*)?Error:|HOOK_EXECUTION_FAILED|Error while executing script|\[ADMIN COMMAND\] \[ERROR\]|\[ERROR\]\[ADMIN COMMAND\]/);
    if (!line.startsWith('NPCC_L13_NATIVE|')) continue;
    const entries = line.slice('NPCC_L13_NATIVE|'.length).split('|').map(part => {
      const pair = part.split('='); assert.equal(pair.length, 2); return pair;
    });
    assert.deepEqual(entries.map(pair => pair[0]), fields, 'missing/reordered/duplicate native fields');
    const event = Object.fromEntries(entries);
    assert.match(event.phase, /^(start|poll|complete)$/);
    assert.equal(event.player, expected.player);
    assert.equal(event.npc, expected.npc);
    assert.equal(event.nativeName, expected.npcName);
    assert.match(event.ai, /^-?(0|[1-9][0-9]*)$/);
    assert.match(event.generation, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    for (const field of numeric) {
      assert.match(event[field], /^(0|[1-9][0-9]*)$/);
      event[field] = Number(event[field]); assert.ok(Number.isSafeInteger(event[field]));
    }
    assert.ok(event.clockMs >= event.evalClockMs, 'logging must not precede native evaluation');
    events.push({ ...event, position });
  }
  return { lines, events };
}

/** Qualify one notification-only close followed by timeout, not GC or whole L13. */
export function qualifySequenceClose(report, expected) {
  const { lines, events } = readSequenceEvents(report, expected,
    ['enter-bounded-wait', 'close-notification', 'native-timeout-after-close']);
  const starts = events.filter(event => event.phase === 'start');
  const completions = events.filter(event => event.phase === 'complete');
  const polls = events.filter(event => event.phase === 'poll');
  assert.equal(starts.length, 1, 'one fresh registration required');
  assert.equal(completions.length, 1, 'one actual terminal receipt required');
  assert.ok(polls.length >= 2, 'continued bounded observations required');
  const start = starts[0], complete = completions[0];
  for (const event of events) {
    assert.equal(event.generation, start.generation, 'do not substitute a different invocation');
    assert.equal(event.ai, start.ai, 'do not substitute another native AI');
    assert.equal(event.startedAtMs, start.startedAtMs);
  }
  for (const [field, value] of Object.entries({ pending: 1, observations: 0, code: 'nil', reason: 'nil',
    navigation: 'nil', result: '-1', queueSize: 1, receiptCount: 0 })) assert.equal(start[field], value);
  let previousClock = start.startedAtMs;
  for (const [index, poll] of polls.entries()) {
    assert.ok(poll.position > start.position && poll.position < complete.position);
    assert.equal(poll.observations, index + 1, 'no skipped/fabricated observation counts');
    for (const [field, value] of Object.entries({ pending: 1, code: 'nil', reason: 'nil', navigation: 'nil',
      result: 'false', queueSize: 1, receiptCount: 0 })) assert.equal(poll[field], value);
    assert.ok(poll.evalClockMs >= previousClock);
    if (index > 0) assert.ok(poll.evalClockMs - previousClock >= expected.intervalMs, 'native evaluation interval violated');
    assert.ok(poll.evalClockMs - start.startedAtMs < expected.timeoutMs, 'observation after deadline');
    previousClock = poll.evalClockMs;
  }
  for (const [field, value] of Object.entries({ pending: 0, observations: polls.length, code: '1', reason: 'deadline',
    navigation: 'confirmed', result: '0', queueSize: 0, receiptCount: 1 })) assert.equal(complete[field], value);
  const elapsedMs = complete.evalClockMs - start.startedAtMs;
  assert.ok(elapsedMs >= expected.timeoutMs, 'actual deadline must be reached');
  const closePattern = new RegExp('^\\[SERVER\\] PlS\\[' + expected.player + ' ; [^\\r\\n]+\\] canceling conversation with AIPlayer\\(' + expected.npcName + ', ' + expected.npcId + '\\)$');
  const closes = lines.map((line, position) => ({ line, position })).filter(entry => closePattern.test(entry.line));
  assert.equal(closes.length, 1, 'one matching native close notification required');
  assert.ok(closes[0].position > start.position && closes[0].position < complete.position);
  assert.ok(polls.some(poll => poll.position > closes[0].position), 'must observe after close');
  return { player: expected.player, npc: expected.npc, generation: start.generation, ai: start.ai,
    observations: polls.length, elapsedMs,
    minimumIntervalMs: Math.min(...polls.slice(1).map((poll, index) => poll.evalClockMs - polls[index].evalClockMs)) };
}
