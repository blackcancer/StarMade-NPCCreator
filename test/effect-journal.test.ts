/** Generator-level journal contract; SQL outcomes are tested against installed HSQLDB. */
import assert from 'node:assert/strict';
import { emitEffectJournal } from '../src/db/EffectJournal.js';

describe('Durable effect journal generation', () => {
  it('emits a deterministic project-local journal over the existing SQL transaction helper', () => {
    const source = emitEffectJournal();
    assert.equal(source, emitEffectJournal());
    for (const name of ['contract', 'operations', 'locks', 'events']) {
      assert.match(source, new RegExp('CREATE CACHED TABLE IF NOT EXISTS npc_effect_' + name));
    }
    assert.match(source, /_dbTransaction\(function\(\)/);
    assert.match(source, /PRIMARY KEY\(player,operation_id,event_no\)/);
    assert.doesNotMatch(source, /jdbc:|getOwnName|setCredits|giveType|\.java/);
    assert.ok(source.indexOf('UNSUPPORTED_EFFECT_JOURNAL: existing data preserved') < source.indexOf('CREATE CACHED TABLE'));
  });
});
