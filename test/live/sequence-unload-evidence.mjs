/** @fileoverview Native soft unload evidence, distinct from permanent UID deletion. */
import assert from 'node:assert/strict';
import { qualifySequenceOwnerLoss } from './sequence-owner-loss-evidence.mjs';

/** Require an exact selected-entity soft unload, actual removal and cancelled work. */
export function qualifySequenceUnload(report, expected) {
  assert.ok(Number.isSafeInteger(expected.clientId) && expected.clientId > 0);
  const identity = 'AICharacter\\[\\(' + expected.npc + '\\)\\(' + expected.npcName + '\\)\\(' + expected.npcId + '\\)\\]';
  const actor = 'RegisteredClient: ' + expected.player + ' \\(' + expected.clientId + '\\) connected: true';
  const triggerPattern = new RegExp('^\\[SEND\\]\\[SERVERMESSAGE\\] \\[ADMIN COMMAND\\] DESTROY: ' + identity + ' to ' + actor + '$');
  const effectPattern = new RegExp('^\\[ENTITIES\\] removed object from loaded state ' + identity + '; ' + expected.npcId + '$');
  const result = qualifySequenceOwnerLoss(report, expected, {
    stepIds: ['enter-bounded-wait', 'unload-and-observe'], triggerPattern, effectPattern,
  });
  const requestPattern = new RegExp('^\\[ADMIN COMMAND\\] SOFT_DESPAWN from ' + actor + ' params: \\[\\]$');
  const lines = report.steps[1].evidence.split(/\r?\n/);
  const requests = lines.map((line, position) => ({ line, position })).filter(entry => requestPattern.test(entry.line));
  assert.equal(requests.length, 1, 'require soft unload, not permanent deletion or an acknowledgement alone');
  assert.ok(requests[0].position < lines.findIndex(line => triggerPattern.test(line)), 'soft request must precede the exact native trigger');
  return result;
}
