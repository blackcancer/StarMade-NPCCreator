/** @fileoverview Native combat death evidence; no injected health/deletion flags. */
import assert from 'node:assert/strict';
import { qualifySequenceOwnerLoss } from './sequence-owner-loss-evidence.mjs';

/** Correlate the actual player character's kill with victim removal and cancelled work. */
export function qualifySequenceDeath(report, expected) {
  assert.ok(Number.isSafeInteger(expected.playerBodyId) && expected.playerBodyId > 0);
  const identity = 'AICharacter[(' + expected.npc + ')(' + expected.npcName + ')(' + expected.npcId + ')]';
  const triggerPattern = new RegExp('^PlayerCharacter\\[\\(ENTITY_PLAYERCHARACTER_' + expected.player
    + '\\)\\(' + expected.playerBodyId + '\\)\\] killed AI AIPlayer\\(' + expected.npcName + ', ' + expected.npcId + '\\)$');
  const effectPattern = new RegExp('^\\[ENTITIES\\] removed object from loaded state AICharacter\\[\\('
    + expected.npc + '\\)\\(' + expected.npcName + '\\)\\(' + expected.npcId + '\\)\\]; ' + expected.npcId + '$');
  return qualifySequenceOwnerLoss(report, expected, {
    stepIds: ['open-before-native-death', 'enter-bounded-wait', 'native-death-and-observe'], triggerPattern, effectPattern,
    opening: '[DIALOG] CONVERSATION PARTNER: ' + identity,
  });
}
