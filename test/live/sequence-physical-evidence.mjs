/** @fileoverview Independent live closure/movement/arrival/door effect evidence. */
import assert from 'node:assert/strict';
import { readSequenceEvents } from './sequence-close-evidence.mjs';

const fields = ['phase','player','npc','ship','ai','state','result','x','y','z',
  'worldX','worldY','worldZ','doorType','doorActive','requests','pathSize','pending','receipts'];
const blockPosition = event => [event.x,event.y,event.z];
const worldPosition = event => [event.worldX,event.worldY,event.worldZ];

/** Require actual changes/consumption, never integer request returns alone. */
export function qualifySequencePhysical(report, expected) {
  assert.match(expected.shipName, /^[A-Za-z0-9_]{1,48}$/);
  assert.equal(expected.ship, 'ENTITY_SHIP_' + expected.shipName);
  for (const field of ['shipId','doorType']) assert.ok(Number.isSafeInteger(expected[field]) && expected[field] > 0);
  for (const field of ['initial','pathFrom','target']) {
    assert.ok(Array.isArray(expected[field]) && expected[field].length === 3);
    for (const coordinate of expected[field]) assert.ok(Number.isInteger(coordinate) && coordinate >= -2147483648 && coordinate <= 2147483647);
  }
  const { lines, events } = readSequenceEvents(report, expected,
    ['assign-physical-sequence','open-physical-sequence','run-physical-sequence']);
  for (const [index,step] of report.steps.entries()) {
    for (const field of ['cursor','nextCursor']) assert.ok(typeof step[field] === 'string' && step[field].length > 0);
    assert.notEqual(step.cursor, step.nextCursor, 'fresh physical evidence required');
    assert.ok(Number.isFinite(step.elapsedMs) && step.elapsedMs >= 0);
    if (index > 0) assert.equal(report.steps[index - 1].nextCursor, step.cursor, 'no inter-step evidence gap');
  }
  const opening = '[DIALOG] CONVERSATION PARTNER: AICharacter[(' + expected.npc + ')(' + expected.npcName + ')(' + expected.npcId + ')]';
  const openings = lines.map((line,position) => ({ line,position })).filter(entry => entry.line === opening);
  assert.equal(openings.length, 1);
  assert.doesNotMatch(lines.slice(openings[0].position).join('\n'), /\[ADMIN COMMAND\].*TELEPORT|\[ADMIN\].*[Ww]arp/);
  const physical = [];
  for (const [position,line] of lines.entries()) {
    if (!line.startsWith('NPCC_L13_PHYSICAL|')) continue;
    const pairs = line.slice('NPCC_L13_PHYSICAL|'.length).split('|').map(part => {
      const pair = part.split('='); assert.equal(pair.length, 2); return pair;
    });
    assert.deepEqual(pairs.map(pair => pair[0]), fields);
    const event = Object.fromEntries(pairs);
    assert.match(event.phase, /^(before-close|after-close|before-move|after-move|before-open|after-open|before-start|after-start|poll|complete)$/);
    assert.equal(event.player, expected.player); assert.equal(event.npc, expected.npc); assert.equal(event.ship, expected.ship);
    assert.equal(event.doorType, String(expected.doorType)); assert.match(event.doorActive, /^(true|false)$/);
    assert.match(event.state, /^(entry|close|closed|move|arrival|door|opened|done|timeout|failure|cancelled)$/);
    for (const field of ['x','y','z','pathSize']) {
      assert.match(event[field], /^-?(0|[1-9][0-9]*)$/); event[field] = Number(event[field]);
      assert.ok(Number.isSafeInteger(event[field]));
    }
    for (const field of ['x','y','z']) assert.ok(event[field] >= -2147483648 && event[field] <= 2147483647);
    assert.ok(event.pathSize >= -1);
    for (const field of ['requests','pending','receipts']) {
      assert.match(event[field], /^(0|[1-9][0-9]*)$/); event[field] = Number(event[field]);
      assert.ok(Number.isSafeInteger(event[field]));
    }
    assert.ok(event.requests <= 1 && event.pending <= 1 && event.receipts <= 3);
    for (const field of ['worldX','worldY','worldZ']) {
      assert.match(event[field], /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/);
      event[field] = Number(event[field]); assert.ok(Number.isFinite(event[field]));
    }
    assert.ok(position > openings[0].position);
    physical.push({ ...event, position });
  }
  const one = (phase,state) => {
    const found = physical.filter(event => event.phase === phase && event.state === state);
    assert.equal(found.length, 1, 'one physical ' + phase + '/' + state + ' required'); return found[0];
  };
  const beforeClose = one('before-close','close'), afterClose = one('after-close','close'), closed = one('complete','move');
  const beforeMove = one('before-move','move'), afterMove = one('after-move','move'), arrived = one('complete','door');
  const beforeOpen = one('before-open','door'), afterOpen = one('after-open','door'), done = one('complete','done');
  const milestones = [beforeClose,afterClose,closed,beforeMove,afterMove,arrived,beforeOpen,afterOpen,done];
  for (const [index,event] of milestones.entries()) {
    if (index > 0) assert.ok(event.position > milestones[index - 1].position, 'ordered physical effects required');
    assert.equal(event.pending, 0);
  }
  const starts = events.filter(event => event.phase === 'start'), completes = events.filter(event => event.phase === 'complete');
  assert.equal(starts.length, 3); assert.equal(completes.length, 3);
  const generations = new Set(starts.map(event => event.generation));
  assert.equal(generations.size, 3);
  for (const event of events) assert.ok(generations.has(event.generation), 'no foreign callback may be ignored');
  assert.equal(new Set(events.map(event => event.ai)).size, 1);
  for (const event of physical) assert.equal(event.ai, starts[0].ai);
  for (const [index,start] of starts.entries()) {
    const complete = completes[index];
    if (index > 0) assert.ok(start.evalClockMs >= completes[index - 1].evalClockMs);
    assert.equal(start.evalClockMs, start.startedAtMs);
    for (const [field,value] of Object.entries({ pending:1, observations:0, code:'nil', reason:'nil', navigation:'nil',
      result:'-1', queueSize:1, receiptCount:index })) assert.equal(start[field], value);
    const owned = events.filter(event => event.generation === start.generation);
    assert.equal(owned[0], start); assert.equal(owned.at(-1), complete);
    let previousClock = start.startedAtMs;
    for (const [pollIndex,poll] of owned.slice(1,-1).entries()) {
      assert.equal(poll.phase, 'poll'); assert.equal(poll.startedAtMs, start.startedAtMs);
      assert.equal(poll.observations, pollIndex + 1);
      for (const [field,value] of Object.entries({ pending:1, code:'nil', reason:'nil', navigation:'nil',
        result:'false', queueSize:1, receiptCount:index })) assert.equal(poll[field], value);
      assert.ok(poll.evalClockMs >= previousClock);
      if (pollIndex > 0) assert.ok(poll.evalClockMs - previousClock >= expected.intervalMs);
      assert.ok(poll.evalClockMs - start.startedAtMs < expected.timeoutMs);
      previousClock = poll.evalClockMs;
    }
    assert.equal(complete.generation, start.generation); assert.equal(complete.startedAtMs, start.startedAtMs);
    // The successful observation is counted in its terminal receipt: the native
    // synchronous completion can precede the outer poll wrapper's log return.
    assert.equal(complete.observations, owned.length - 1);
    assert.ok(complete.evalClockMs >= previousClock);
    if (complete.observations > 1) assert.ok(complete.evalClockMs - previousClock >= expected.intervalMs);
    assert.ok(complete.evalClockMs - start.startedAtMs < expected.timeoutMs);
    for (const [field,value] of Object.entries({ pending:0, code:'0', reason:'condition-true', navigation:'confirmed',
      result:'0', queueSize:0, receiptCount:index + 1 })) assert.equal(complete[field], value);
  }
  const outcomes = [closed,arrived,done];
  for (const [index,event] of outcomes.entries()) {
    assert.ok(event.position > completes[index].position);
    assert.equal(event.receipts, index + 1); assert.equal(event.result, '0'); assert.equal(event.requests, 0);
  }
  assert.ok(starts[0].position > afterClose.position && completes[0].position < closed.position);
  assert.ok(starts[1].position > afterMove.position && completes[1].position < arrived.position);
  assert.ok(starts[2].position > afterOpen.position && completes[2].position < done.position);
  for (const [before,after,active,receipts] of [[beforeClose,afterClose,'true',0],[beforeOpen,afterOpen,'false',2]]) {
    assert.equal(before.doorActive, active); assert.equal(after.doorActive, active);
    assert.equal(before.requests, 0); assert.equal(after.requests, 1);
    assert.equal(before.result, 'nil'); assert.equal(after.result, '0');
    assert.equal(before.receipts, receipts); assert.equal(after.receipts, receipts);
  }
  for (const event of [closed,beforeMove,afterMove,arrived,beforeOpen,afterOpen]) assert.equal(event.doorActive, 'false');
  assert.deepEqual(blockPosition(beforeMove), expected.initial);
  assert.deepEqual(blockPosition(afterMove), expected.initial); assert.deepEqual(worldPosition(afterMove), worldPosition(beforeMove));
  assert.equal(afterMove.result, '-1'); assert.equal(beforeMove.result, 'nil'); assert.equal(afterMove.receipts, 1);
  const request = 'AIPlayer(' + expected.npcName + ', ' + expected.npcId + ') QUEUING ABSOLUTE (UNSAVE) PATH ('
    + expected.pathFrom.join(', ') + ') -> (' + expected.target.join(', ') + '); Affinity: Ship[' + expected.shipName + '](' + expected.shipId + ')';
  const submissions = lines.map((line,position) => ({ line,position })).filter(entry => entry.line === request);
  assert.equal(submissions.length, 1);
  assert.ok(submissions[0].position > beforeMove.position && submissions[0].position < afterMove.position);
  const moving = physical.filter(event => event.phase === 'poll' && event.state === 'arrival');
  assert.ok(moving.length >= 2);
  for (const event of moving) {
    assert.ok(event.position > starts[1].position && event.position < completes[1].position);
    assert.equal(event.result, 'false'); assert.equal(event.pending, 1); assert.equal(event.receipts, 1);
    assert.equal(event.requests, 0); assert.equal(event.doorActive, 'false');
    assert.notDeepEqual(blockPosition(event), expected.target, 'do not fabricate a false arrival');
  }
  assert.ok(moving.some(event => event.pathSize > 0), 'actual path callback required');
  assert.ok(moving.some(event => event.worldZ !== beforeMove.worldZ || event.worldX !== beforeMove.worldX
    || event.worldY !== beforeMove.worldY), 'intermediate physical movement required');
  for (const event of [arrived,beforeOpen,afterOpen,done]) assert.deepEqual(blockPosition(event), expected.target);
  assert.notDeepEqual(worldPosition(arrived), worldPosition(beforeMove));
  assert.equal(done.doorActive, 'true'); assert.equal(done.pathSize, 0);
  return { player:expected.player, npc:expected.npc, ship:expected.ship, ai:starts[0].ai,
    generations:starts.map(event => event.generation), observations:completes.map(event => event.observations),
    initial:[...expected.initial], pathFrom:[...expected.pathFrom], target:[...expected.target],
    doorType:expected.doorType, finalActive:true, pending:0, requests:0, receipts:3 };
}
