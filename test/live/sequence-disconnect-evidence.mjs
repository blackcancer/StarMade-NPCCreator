/** @fileoverview Correlated native player-removal/cancellation evidence, not a GC proof. */
import assert from 'node:assert/strict';
import { qualifySequenceOwnerLoss } from './sequence-owner-loss-evidence.mjs';

/**
 * Require real logout, one owner-lost cancellation with suppressed navigation,
 * and a trusted runner's complete post-confirmation observation window.
 * This qualifies one disconnect; reconnect, unload/restart and whole L13 remain
 * separate scenarios. Absence during a window is not proof of heap collection.
 */
export function qualifySequenceDisconnect(report, expected) {
  for (const field of ['playerStateId', 'clientId']) {
    assert.ok(Number.isSafeInteger(expected[field]) && expected[field] > 0, 'positive bounded expectation: ' + field);
  }
  const removedPattern = new RegExp('^\\[SERVER\\]\\[ClientLogout\\] saving and removing Player PlS\\['
    + expected.player + ' ; id\\(' + expected.playerStateId + '\\)\\(' + expected.clientId + '\\)f\\(-?[0-9]+\\)\\]$');
  const donePattern = new RegExp('^\\[SERVER\\] onLoggedOut DONE for RegisteredClient: '
    + expected.player + ' \\(' + expected.clientId + '\\) connected: (true|false)$');
  return qualifySequenceOwnerLoss(report, expected, {
    stepIds: ['enter-bounded-wait', 'disconnect-and-observe'], triggerPattern: removedPattern, effectPattern: donePattern,
  });
}
