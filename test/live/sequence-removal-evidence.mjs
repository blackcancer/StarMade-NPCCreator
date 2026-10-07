/** @fileoverview Exact native UID deletion evidence, distinct from recoverable unload. */
import assert from 'node:assert/strict';
import { qualifySequenceOwnerLoss } from './sequence-owner-loss-evidence.mjs';

/** Check one explicitly targeted local-console deletion and the abandoned wait. */
export function qualifySequencePermanentRemoval(report, expected) {
  const identity = 'AICharacter[(' + expected.npc + ')(' + expected.npcName + ')(' + expected.npcId + ')]';
  const escapedIdentity = 'AICharacter\\[\\(' + expected.npc + '\\)\\(' + expected.npcName + '\\)\\(' + expected.npcId + '\\)\\]';
  const triggerPattern = new RegExp('^\\[SERVER-LOCAL-ADMIN\\] \\[ADMIN COMMAND\\] DESTROY: ' + escapedIdentity + '$');
  const effectPattern = new RegExp('^\\[ENTITIES\\] removed object from loaded state ' + escapedIdentity + '; ' + expected.npcId + '$');
  const result = qualifySequenceOwnerLoss(report, expected, {
    stepIds: ['open-before-permanent-removal', 'enter-bounded-wait', 'permanent-removal-and-observe'],
    triggerPattern, effectPattern, opening: '[DIALOG] CONVERSATION PARTNER: ' + identity,
  });
  const requestPattern = new RegExp('^\\[ADMIN COMMAND\\] DESTROY_UID from org\\.schema\\.schine\\.network\\.server\\.AdminLocalClient@[0-9a-f]+ params: \\[' + expected.npc + '\\]$');
  const lines = report.steps[2].evidence.split(/\r?\n/);
  const requests = lines.map((line, position) => ({ line, position })).filter(entry => requestPattern.test(entry.line));
  assert.equal(requests.length, 1, 'one exact UID deletion request required, not soft unload');
  assert.ok(requests[0].position < lines.findIndex(line => triggerPattern.test(line)), 'request must precede the matching native trigger');
  return result;
}
