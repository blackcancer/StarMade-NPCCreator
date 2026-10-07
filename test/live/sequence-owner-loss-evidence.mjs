/** @fileoverview Shared read-only invariants for correlated native owner-loss receipts. */
import assert from 'node:assert/strict';
import { readSequenceEvents } from './sequence-close-evidence.mjs';

/**
 * Check one running wait, exact native lifecycle trigger/effect and cancellation.
 * Patterns belong to trusted scenario qualifiers, not imported runner reports.
 * Final removal can follow cancellation because native ownership changes first.
 * A post-confirmation window proves bounded silence, not heap collection.
 */
export function qualifySequenceOwnerLoss(report, expected, { stepIds, triggerPattern, effectPattern, opening }) {
  assert.ok(Number.isSafeInteger(expected.observationMs) && expected.observationMs > 0);
  assert.ok(expected.observationMs >= expected.timeoutMs, 'observe beyond the abandoned deadline');
  const { lines, events: decoded } = readSequenceEvents(report, expected, stepIds);
  let events = decoded;
  if (opening !== undefined) {
    const openings = lines.map((line, position) => ({ line, position })).filter(entry => entry.line === opening);
    assert.equal(openings.length, 1, 'one exact fresh native conversation required');
    // An old wait may tick before the open command reaches the server. Its
    // prefix is decoded/error-checked, but is not the newly registered wait.
    // Any old callback after the actual opening still fails owner correlation.
    events = decoded.filter(event => event.position > openings[0].position);
  }
  const window = report.steps.at(-1);
  assert.equal(window.requiredObservationMs, expected.observationMs);
  assert.ok(Number.isFinite(window.observedMs) && window.observedMs >= expected.observationMs);
  assert.ok(Number.isFinite(window.elapsedMs) && window.elapsedMs >= window.observedMs);
  const starts = events.filter(event => event.phase === 'start');
  const completions = events.filter(event => event.phase === 'complete');
  const polls = events.filter(event => event.phase === 'poll');
  assert.equal(starts.length, 1);
  assert.equal(completions.length, 1, 'one actual owner-lost receipt required');
  assert.ok(polls.length >= 2, 'prove the abandoned wait was actually running');
  const start = starts[0], complete = completions[0];
  const triggers = lines.map((line, position) => ({ line, position })).filter(entry => triggerPattern.test(entry.line));
  const effects = lines.map((line, position) => ({ line, position })).filter(entry => effectPattern.test(entry.line));
  assert.equal(triggers.length, 1, 'one exact native lifecycle trigger required');
  assert.equal(effects.length, 1, 'one exact completed native lifecycle effect required');
  assert.ok(triggers[0].position > start.position && effects[0].position > triggers[0].position);
  assert.ok(complete.position > triggers[0].position, 'cancellation must follow native ownership change');
  for (const event of events) {
    assert.equal(event.generation, start.generation);
    assert.equal(event.ai, start.ai);
    assert.equal(event.startedAtMs, start.startedAtMs);
    assert.ok(event.position <= complete.position, 'no callback may resume after cancellation');
  }
  for (const [field, value] of Object.entries({ pending: 1, observations: 0, code: 'nil', reason: 'nil',
    navigation: 'nil', result: '-1', queueSize: 1, receiptCount: 0 })) assert.equal(start[field], value);
  let previousClock = start.startedAtMs;
  for (const [index, poll] of polls.entries()) {
    assert.ok(poll.position > start.position && poll.position < triggers[0].position);
    assert.equal(poll.observations, index + 1);
    for (const [field, value] of Object.entries({ pending: 1, code: 'nil', reason: 'nil', navigation: 'nil',
      result: 'false', queueSize: 1, receiptCount: 0 })) assert.equal(poll[field], value);
    assert.ok(poll.evalClockMs >= previousClock);
    if (index > 0) assert.ok(poll.evalClockMs - previousClock >= expected.intervalMs);
    assert.ok(poll.evalClockMs - start.startedAtMs < expected.timeoutMs);
    previousClock = poll.evalClockMs;
  }
  for (const [field, value] of Object.entries({ pending: 0, observations: polls.length, code: '3', reason: 'owner-lost',
    navigation: 'suppressed', result: '0', queueSize: 0, receiptCount: 1 })) assert.equal(complete[field], value);
  // Owner loss precedes the clock read, so the last ordinary tick is valid.
  assert.ok(complete.evalClockMs >= previousClock);
  return { player: expected.player, npc: expected.npc, generation: start.generation, ai: start.ai,
    observations: polls.length, observedMs: window.observedMs, code: 3, reason: 'owner-lost', navigation: 'suppressed' };
}
