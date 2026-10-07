/** @fileoverview Fresh native reopen/registration evidence; not a heap/GC proof. */
import assert from 'node:assert/strict';
import { readSequenceEvents } from './sequence-close-evidence.mjs';

/** Require complete journal handoff, distinct invocations and bounded owned queues. */
export function qualifySequenceReopen(report, expected) {
  for (const field of ['rounds', 'playerStateId', 'clientId']) {
    assert.ok(Number.isSafeInteger(expected[field]) && expected[field] > 0);
  }
  assert.ok(expected.rounds >= 2, 'a single open is not a reopen cohort');
  assert.equal(report.steps.length, expected.rounds * 3);
  const stepIds = Array.from({ length: expected.rounds }, (_, i) => ['open-' + (i + 1), 'enter-' + (i + 1), 'close-' + (i + 1)]).flat();
  const { events } = readSequenceEvents(report, expected, stepIds);
  let offset = 0;
  const ranges = report.steps.map((step, index) => {
    for (const field of ['cursor', 'nextCursor']) assert.ok(typeof step[field] === 'string' && step[field].length > 0);
    assert.notEqual(step.cursor, step.nextCursor, 'each native step needs a new checkpoint');
    assert.ok(Number.isFinite(step.elapsedMs) && step.elapsedMs >= 0);
    if (index > 0) assert.equal(report.steps[index - 1].nextCursor, step.cursor, 'no skipped journal records');
    const lines = step.evidence.split(/\r?\n/), from = offset;
    offset += lines.length;
    return { from, to: offset, lines };
  });
  const opening = '[DIALOG] CONVERSATION PARTNER: AICharacter[(' + expected.npc + ')(' + expected.npcName + ')(' + expected.npcId + ')]';
  const closePattern = new RegExp('^\\[SERVER\\] PlS\\[' + expected.player + ' ; id\\(' + expected.playerStateId
    + '\\)\\(' + expected.clientId + '\\)f\\(-?[0-9]+\\)\\] canceling conversation with AIPlayer\\(' + expected.npcName + ', ' + expected.npcId + '\\)$');
  const openings = [], closes = [], starts = [];
  for (let round = 0; round < expected.rounds; round++) {
    const open = ranges[round * 3], enter = ranges[round * 3 + 1], close = ranges[round * 3 + 2];
    const foundOpen = open.lines.map((line, index) => ({ line, index })).filter(entry => entry.line === opening);
    const foundClose = close.lines.map((line, index) => ({ line, index })).filter(entry => closePattern.test(entry.line));
    assert.equal(foundOpen.length, 1); assert.equal(foundClose.length, 1);
    openings.push(open.from + foundOpen[0].index); closes.push(close.from + foundClose[0].index);
    const registered = events.filter(event => event.phase === 'start' && event.position >= enter.from && event.position < enter.to);
    assert.equal(registered.length, 1, 'one fresh native registration per open');
    starts.push(registered[0]);
    assert.ok(!events.some(event => event.position > openings[round] && event.position < registered[0].position),
      'no old callback may resume after replacement opening');
  }
  assert.equal(new Set(starts.map(event => event.generation)).size, expected.rounds, 'do not reuse an invocation');
  assert.equal(new Set(starts.map(event => event.ai)).size, expected.rounds, 'observed native AIs must be distinct');
  const observations = [];
  for (const [round, start] of starts.entries()) {
    const end = round + 1 < expected.rounds ? openings[round + 1] : Infinity;
    const owned = events.filter(event => event.position >= start.position && event.position < end);
    assert.equal(owned[0], start);
    for (const [field, value] of Object.entries({ pending: 1, observations: 0, code: 'nil', reason: 'nil',
      navigation: 'nil', result: '-1', queueSize: 1, receiptCount: 0 })) assert.equal(start[field], value);
    assert.equal(start.evalClockMs, start.startedAtMs);
    const polls = owned.slice(1);
    assert.ok(polls.length >= 2, 'each wait must genuinely run before replacement');
    let previousClock = start.startedAtMs;
    for (const [index, poll] of polls.entries()) {
      assert.equal(poll.phase, 'poll', 'no extra registration or terminal callback');
      assert.equal(poll.generation, start.generation); assert.equal(poll.ai, start.ai);
      assert.equal(poll.startedAtMs, start.startedAtMs);
      assert.equal(poll.observations, index + 1, 'no missing or duplicate native observations');
      for (const [field, value] of Object.entries({ pending: 1, code: 'nil', reason: 'nil', navigation: 'nil',
        result: 'false', queueSize: 1, receiptCount: 0 })) assert.equal(poll[field], value);
      assert.ok(poll.evalClockMs >= previousClock);
      if (index > 0) assert.ok(poll.evalClockMs - previousClock >= expected.intervalMs);
      assert.ok(poll.evalClockMs - start.startedAtMs < expected.timeoutMs);
      previousClock = poll.evalClockMs;
    }
    assert.ok(polls.some(poll => poll.position > closes[round]), 'observe the notification-only close');
    observations.push(polls.length);
  }
  return { player: expected.player, npc: expected.npc, rounds: expected.rounds,
    generations: starts.map(event => event.generation), ais: starts.map(event => event.ai), observations,
    totalObservations: observations.reduce((sum, count) => sum + count, 0),
    maximumPending: 1, maximumQueueSize: 1, maximumReceiptCount: 0 };
}
