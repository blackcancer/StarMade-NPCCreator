/** Daily bonus emission contracts; native durability is a separate gate. */
import assert from 'node:assert/strict';
import { HsqlState, DialogBuilder, DialogNode, LuaEmitter } from '../src/index.js';

describe('Journaled daily credit rewards', () => {
  it('validates policy before enabling its runtime and binds one intent per attachment', () => {
    const db = new HsqlState({ projectId: 'daily', moduleId: 'main' });
    for (const args of [['', 10], ['bonus', -1], ['bonus', NaN], ['bonus', 10, 0], ['bonus', 10, 2147483648]]) {
      assert.throws(() => db.dailyRewardHook(...args));
      assert.doesNotMatch(db.emitInit(), /local function _dailyReward/);
    }
    const hook = db.dailyRewardHook('bonus', 10000);
    assert.deepEqual(hook.params!.slice(1), ['"bonus"', '10000', '86400000']);
    assert.match(hook.params![0], /randomUUID/);
    assert.deepEqual(db.dailyRewardHook('other', 0, 3).params!.slice(1), ['"other"', '0', '3000']);
    const lua = LuaEmitter.emit(new DialogBuilder({ name: 'daily', db }).greeting('Bonus')
      .addChoice('Claim', b => b.customHook(hook, {
        0: new DialogNode('saved', 'Reward saved'), 1: new DialogNode('wait', 'Not yet available'),
      })).build());
    assert.equal(lua.match(/local function _effectClaim\(/g)?.length, 1);
    assert.match(lua, /local function _dailyReward\(/);
    assert.ok(lua.includes(String.raw`CREATE CACHED TABLE IF NOT EXISTS \"NPC_COOLDOWNS\"`));
    assert.ok(lua.indexOf('_effectClaim(player,"daily-reward:"') < lua.indexOf('SELECT expires_at FROM npc_cooldowns'));
    assert.ok(lua.indexOf('_effectStage(handle,"prepared","credits_pending"') < lua.indexOf('entity:setCredits(before+credits)'));
    assert.ok(lua.indexOf('_effectSaveNative(plan)') < lua.indexOf('_effectFinish(handle,phase,"committed"'));
    assert.match(lua, /_effectFinish\(handle,phase,"committed",[^\n]+function\(\)/);
    assert.match(lua, /UPDATE SET expires_at=v\.e/);
    assert.match(lua, /if handle\.status == "committed" then return 0 end/);
    assert.match(lua, /pcall\(_effectReconcile,handle,evidence\)/);
  });

  it('does not duplicate the journal when daily rewards, quests and gates share a scope', () => {
    const db = new HsqlState({ projectId: 'combined', moduleId: 'main' });
    db.dailyRewardHook('bonus', 1);
    db.questStartHook('mission');
    db.enablePaidActivations();
    const lua = db.emitInit();
    assert.equal(lua.match(/local function _effectClaim\(/g)?.length, 1);
    assert.match(lua, /local function _questReward/);
    assert.match(lua, /local function _paidActivation/);
    assert.match(lua, /local function _dailyReward/);
  });
});
