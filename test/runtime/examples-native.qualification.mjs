/** Compile shipped examples and qualify bounded effects with isolated native fixtures. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as publicApi from '../../src/index.ts';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import Blockly from 'blockly';
import { registerAllBlocks } from '../../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../../ui/src/compileWorkspace.js';
import { localizeWorkspaceState } from '../../ui/src/i18n.js';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';

import { examples } from '../../ui/src/examples/index.js';
import { merchant } from '../../ui/src/examples/merchant.js';
import { dailyTrader } from '../../ui/src/examples/daily_trader.js';
import { guard } from '../../ui/src/examples/guard.js';
import { inventoryQuest } from '../../ui/src/examples/inventory_quest.js';
import { questGiver } from '../../ui/src/examples/quest_giver.js';
import { emitPaidActivationRuntime, emitPaidBlockActivationAdapter } from '../../src/db/PaidActivation.ts';
import { DialogBuilder, DialogNode, HsqlState, LuaEmitter } from '../../src/index.ts';
import { createGenerator } from "../../ui/src/generator/core.js";
let generationContext = createGenerator();
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


registerAllBlocks(Blockly);
const directory = new URL('../../ui/src/examples/', import.meta.url);
const compile = source => spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar',
  'luac', '-p', '-c', 'UTF-8', '-'], { input: source, encoding: 'utf8', timeout: 30000 });

test('installed LuaJ rejects invalid source (compiler failure control)', () => {
  const result = compile('function create( return end');
  assert.equal(result.error, undefined);
  // This installed CLI reports syntax errors on stderr but returns zero.
  // Successful examples therefore must have both empty output streams below.
  assert.equal(result.status, 0);
  assert.match(result.stderr, /org\.luaj\.vm2\.LuaError: stdin:1:.*expected/);
});

test('generated withdrawals and paid gates use installed inventory, native saves and SQL', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-take-native-'));
  const workspace = new Blockly.Workspace();
  const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  try {
    const sources = ['../contracts/java/NativeHookFixture.java', 'java/NativePlayerSaveFixture.java',
      'java/NativeEconomyFixture.java'].map(path => fileURLToPath(new URL(path, import.meta.url)));
    const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed,
      '-d', scratch, ...sources], { encoding: 'utf8', timeout: 30000 });
    assert.equal(compiled.status, 0, compiled.stderr);
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{
      type: 'npc_greeting', fields: { TEXT: 'Withdrawal' }, inputs: { CHOICES: { block: {
        type: 'npc_choice', fields: { LABEL: 'Hand over' }, inputs: { ACTIONS: { block: {
          type: 'npc_take_item', fields: { ITEM_TYPE: 424, COUNT: 3 },
        } } },
      } } },
    }] } }, workspace);
    const source = generateWorkspaceLua(workspace, 'native-withdrawal');
    workspace.clear();
    Blockly.serialization.workspaces.load(parseLuaToBlocklyState(source), workspace);
    const restored = generateWorkspaceLua(workspace, 'native-withdrawal-restored');
    const path = join(scratch, 'withdrawal.lua');
    for (const script of [source, restored]) {
    writeFileSync(path, script + `
local inventory = native:getEntity():getInventory()
native:getEntity():setCredits(123)
assert(takeItemHook_424_3(native)==-1)
assert(inventory:getOverallQuantity(424)==0)
inventory:incExistingOrNextFreeSlot(424,2)
assert(takeItemHook_424_3(native)==-1)
assert(inventory:getOverallQuantity(424)==2)
inventory:incExistingOrNextFreeSlot(424,3)
assert(takeItemHook_424_3(native)==0)
assert(inventory:getOverallQuantity(424)==2)
assert(native.boundary.modifications==1, "successful withdrawal must notify its inventory holder")
assert(takeItemHook_424_3(native)==-1)
assert(native.boundary.modifications==1, "refusal must not send a successful modification")
inventory:incExistingOrNextFreeSlot(424,1)
assert(takeItemHook_424_3(native)==0)
assert(inventory:getOverallQuantity(424)==0 and native.boundary.modifications==2)
inventory:incExistingOrNextFreeSlot(424,3)
native.boundary.failNotification=true
local ok,err=pcall(takeItemHook_424_3,native)
assert(not ok and tostring(err):find("INJECTED_NOTIFICATION_FAILURE",1,true))
assert(inventory:getOverallQuantity(424)==0 and native.boundary.modifications==3)
assert(takeItemHook_424_3(native)==-1, "failed notification must not cause another withdrawal")
native.boundary.failNotification=false
native.boundary.expectedModifiedSlots=2
inventory:put(0,424,2,-1)
inventory:put(1,424,2,-1)
assert(takeItemHook_424_3(native)==0)
assert(inventory:getOverallQuantity(424)==1 and native.boundary.modifications==4)
-- Explicit fault doubles check refusal/error handling, not native arithmetic.
local missing={getEntity=function() return {getInventory=function() return nil end} end}
assert(takeItemHook_424_3(missing)==-1)
local broken={getOverallQuantity=function() return 3 end,decreaseBatch=function() end}
local invalid={getEntity=function() return {getInventory=function() return broken end} end}
local confirmed,reason=pcall(takeItemHook_424_3,invalid)
assert(not confirmed and tostring(reason):find("ITEM_WITHDRAWAL_UNCONFIRMED",1,true))
assert(native:getEntity():getCredits()==123)
assert(nativeOther:getEntity():getInventory():getOverallQuantity(424)==0)
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
    const result = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
      'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 30000 });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
    }
    for (const [name, z] of [['delivery_quest', 3], ['guild_faction_hub', 4]]) {
      workspace.clear();
      Blockly.serialization.workspaces.load(examples[name], workspace);
      const condition = workspace.getBlocksByType('npc_check_custom_condition', false)
        .find(block => block.getFieldValue('EXPR').includes('getCurrentSector()'));
      assert.ok(condition, name + ': coordinate-based destination missing');
      const expression = condition.getFieldValue('EXPR');
      writeFileSync(path, `
local function destination(dialogObject) return (${expression}) end
assert(not destination({getEntity=function() return nil end}))
local fixture=luajava.bindClass("NativePlayerSaveFixture")
local classes=luajava.bindClass("java.lang.Class")
local playerClass=classes:forName("org.schema.game.common.data.player.PlayerState")
fixture:field(playerClass,native:getEntity(),"currentSector",nil)
assert(not destination(native))
local sector=luajava.newInstance("org.schema.common.util.linAlg.Vector3i",1,2,${z})
fixture:field(playerClass,native:getEntity(),"currentSector",sector)
native:getEntity():setCurrentSectorId(118)
assert(destination(native), "coordinates must match independently of runtime ID")
native:getEntity():setCurrentSectorId(999)
assert(destination(native), "reload ID changes must not invalidate destination")
for _,axis in ipairs({"x","y","z"}) do
  local original=sector[axis]
  sector[axis]=original+1
  assert(not destination(native), "wrong coordinate accepted: " .. axis)
  sector[axis]=original
end
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
      const sectorResult = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
        'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 30000 });
      assert.equal(sectorResult.status, 0, sectorResult.stderr);
      assert.match(sectorResult.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
    }
    workspace.clear();
    Blockly.serialization.workspaces.load(examples.delivery_quest, workspace);
    const delivery = generateWorkspaceLua(workspace, 'native-delivery-loyalty');
    workspace.clear();
    Blockly.serialization.workspaces.load(parseLuaToBlocklyState(delivery), workspace);
    const deliveryRestored = generateWorkspaceLua(workspace, 'native-delivery-loyalty-restored');
    for (const script of [delivery, deliveryRestored]) {
      const hooks = ['questOfferStartHook_guild_delivery', 'questTakeHook_guild_delivery',
        'questCompleteHook_guild_delivery', 'questOfferCheckHook_guild_delivery',
        'questRewardHook_guild_delivery_loyalty_reward'].map(prefix => {
        const match = script.match(new RegExp('function (' + prefix + '_[0-9]+)\\('));
        assert.ok(match, prefix);
        return match[1];
      });
      const isolated = script.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")',
        '{WORLD={getCurrentState=function() return "delivery_loyalty_fixture" end}}')
        .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:delivery_loyalty_fixture"');
      writeFileSync(path, isolated + `
local start,take,complete,offer,loyalty=${hooks.join(',')}
local alice,bob=_playerKey(native),_playerKey(nativeOther)
local category=luajava.newInstance("org.schema.game.common.data.element.ElementCategory","fixture",nil)
local textures=luajava.bindClass("java.lang.reflect.Array"):newInstance(luajava.bindClass("java.lang.Short").TYPE,6)
local item=luajava.newInstance("org.schema.game.common.data.element.ElementInformation",488,"fixture Threns Ore",category,textures)
item.volume=1
luajava.bindClass("org.schema.game.common.data.element.ElementKeyMap"):initElements(luajava.bindClass("java.util.Collections"):singletonList(item),category)
native:getEntity():setCredits(100)
assert(start(native,"setup_start")==0 and _questStep(alice,"guild_delivery")==1)
assert(take(native,"empty")==-1 and _questStep(alice,"guild_delivery")==1)
native:getEntity():getInventory():incExistingOrNextFreeSlot(488,6)
assert(take(native,"handover")==0)
assert(native:getEntity():getInventory():getOverallQuantity(488)==3 and _questStep(alice,"guild_delivery")==2)
assert(take(native,"reopened_handover")==0 and take(native,"handover")==0)
assert(native:getEntity():getInventory():getOverallQuantity(488)==3 and native:getEntity():getCredits()==100)
assert(_questTake(native,"other_handover","guild_delivery","other_operation",488,3,2)==-1)
assert(native:getEntity():getInventory():getOverallQuantity(488)==3, "already reached step must not withdraw again")
local invalid,diagnostic=pcall(_questTake,native,"invalid_type","guild_delivery","bad",0,3,2)
assert(not invalid and tostring(diagnostic):find("QUEST_NUMBER_RANGE",1,true))
local unknown,missing=pcall(_questTake,native,"unknown_type","guild_delivery","bad",999,3,2)
assert(not unknown and tostring(missing):find("QUEST_ITEM_UNAVAILABLE",1,true))
local noInventory={getEntity=function() return {
  getName=function() return native:getEntity():getName() end,
  getUniqueIdentifier=function() return native:getEntity():getUniqueIdentifier() end,
  getInventory=function() return nil end
} end}
assert(take(noInventory,"no_inventory")==-1, "explicit unavailable-inventory boundary")
assert(complete(native,"paid_before_interruption")==0)
assert(take(native,"reopen_after_complete")==0 and native:getEntity():getInventory():getOverallQuantity(488)==3)
assert(_questStatus(alice,"guild_delivery")=="complete" and native:getEntity():getCredits()==25100)
-- Deliberately stop between the actual generated completion and loyalty hooks.
-- This models the reachable persisted state, not an actual process crash.
assert(_repGet(alice,"trading_guild")==0 and not _flagGet(alice,"delivery_done"))
assert(offer(native)==2, "completed offer must select the newly reachable retry route")
assert(loyalty(native,"reopened_after_payment")==0)
assert(_repGet(alice,"trading_guild")==15 and _flagGet(alice,"delivery_done"))
assert(loyalty(native,"another_reopen")==0 and loyalty(native,"reopened_after_payment")==0)
assert(_repGet(alice,"trading_guild")==15 and native:getEntity():getCredits()==25100)
assert(_repGet(bob,"trading_guild")==0 and not _flagGet(bob,"delivery_done"))
-- Faults around actual native withdrawal/save and real SQL; not process crashes.
local scenarios={
 {point="inventory_pending",when="before",quantity=6,status="failed",step=1},
 {point="inventory_pending",when="after",quantity=6,status="reconciliation_required",step=1},
 {point="native_save_pending",when="before",quantity=3,status="reconciliation_required",step=1},
 {point="native_save_pending",when="after",quantity=3,status="reconciliation_required",step=1},
 {point="save",when="before",quantity=3,status="reconciliation_required",step=1},
 {point="save",when="after",quantity=3,status="reconciliation_required",step=1},
 {point="native_save_confirmed",when="before",quantity=3,status="reconciliation_required",step=1},
 {point="native_save_confirmed",when="after",quantity=3,status="reconciliation_required",step=1},
 {point="finish",when="before",quantity=3,status="reconciliation_required",step=1},
 {point="finish",when="after",quantity=3,status="committed",step=2},
 {point="commit_sql",when="after",quantity=3,status="reconciliation_required",step=1},
 {point="notification",when="after",quantity=3,status="reconciliation_required",step=1},
 {point="step_race",when="after",quantity=3,status="reconciliation_required",step=7},
 {point="quest_race",when="after",quantity=3,status="reconciliation_required",step=1}
}
for index,scenario in ipairs(scenarios) do
  -- Reset only this fixture player's isolated in-memory state between cases.
  for _,tableName in ipairs({"npc_effect_events","npc_effect_locks","npc_effect_operations","npc_quest_invocations","npc_quest_instances","npc_quests"}) do
    _dbExec("DELETE FROM " .. tableName .. " WHERE player=?",bob)
  end
  nativeOther:getEntity():setCredits(100)
  nativeOther:getEntity():getInventory():put(0,488,6,-1)
  assert(start(nativeOther,"start_fault_" .. index)==0)
  local stage,save,finish,exec=_effectStage,_effectSaveNative,_effectFinish,_dbExec
  local function interrupt(point,when)
    if scenario.point==point and scenario.when==when then error("INJECTED_HANDOVER_" .. point .. "_" .. when,0) end
  end
  _effectStage=function(handle,expected,phase,...)
    interrupt(phase,"before"); local result=stage(handle,expected,phase,...); interrupt(phase,"after"); return result
  end
  _effectSaveNative=function(plan)
    interrupt("save","before"); local result=save(plan); interrupt("save","after")
    if scenario.point=="step_race" then exec("UPDATE npc_quests SET step=7 WHERE player=?",bob) end
    if scenario.point=="quest_race" then exec("UPDATE npc_quests SET status='failed' WHERE player=?",bob) end
    return result
  end
  _effectFinish=function(handle,expected,status,...)
    if status=="committed" then interrupt("finish","before") end
    local result=finish(handle,expected,status,...)
    if status=="committed" then interrupt("finish","after") end
    return result
  end
  _dbExec=function(sql,...)
    local result=exec(sql,...)
    if sql=="UPDATE npc_quests SET step=? WHERE player=? AND quest_id=?" then interrupt("commit_sql","after") end
    return result
  end
  nativeOther.boundary.failNotification=scenario.point=="notification"
  local ok,err=pcall(take,nativeOther,"fault_" .. index)
  _effectStage,_effectSaveNative,_effectFinish,_dbExec=stage,save,finish,exec
  nativeOther.boundary.failNotification=false
  assert(not ok and tostring(err):find("QUEST_EFFECT_FAILED",1,true),"fault not observed: " .. index)
  assert(nativeOther:getEntity():getInventory():getOverallQuantity(488)==scenario.quantity,"quantity: " .. index)
  assert(_questStep(bob,"guild_delivery")==scenario.step,"step rollback: " .. index)
  assert(_dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id LIKE '%take:%'",bob)==scenario.status,"receipt: " .. index)
  if scenario.status=="reconciliation_required" then
    local retry,reason=pcall(take,nativeOther,"fresh_retry_" .. index)
    assert(not retry and tostring(reason):find("QUEST_",1,true))
    assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",bob)==1)
    assert(nativeOther:getEntity():getInventory():getOverallQuantity(488)==scenario.quantity)
  else
    assert(take(nativeOther,"safe_retry_" .. index)==0)
    assert(nativeOther:getEntity():getInventory():getOverallQuantity(488)==3 and _questStep(bob,"guild_delivery")==2)
  end
  assert(nativeOther:getEntity():getCredits()==100)
end
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
      const deliveryResult = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
        'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 30000 });
      assert.equal(deliveryResult.status, 0, deliveryResult.stderr);
      assert.match(deliveryResult.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
      // Abrupt JVM termination, not a caught exception. Each recovery process
      // reads the same actual native player file and file-backed HSQL database.
      for (const [point, saved, committed] of [
        ['inventory_pending', false, false], ['native_save_pending', false, false],
        ['native_save_applied', true, false], ['native_save_confirmed', true, false],
        ['step_uncommitted', true, false], ['committed', true, true],
      ]) {
        const caseDirectory = mkdtempSync(join(scratch, 'handover-crash-'));
        const runtime = script.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")',
          '{WORLD={getCurrentState=function() return "handover_crash_fixture" end}}')
          .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:file:handover;shutdown=false;hsqldb.write_delay=false"');
        const setup = `
local player=_playerKey(native)
local function take(id) return _questTake(native,id,"guild_delivery","crash_handover",424,3,2) end
`;
        const interrupt = runtime + setup + `
native:getEntity():setCredits(100)
native:getEntity():getInventory():incExistingOrNextFreeSlot(424,6)
native:saveCheckpoint("player")
assert(${hooks[0]}(native,"start")==0)
local function halt(point)
  if point~="${point}" then return end
  local output=luajava.bindClass("java.lang.System").out
  output:println("HANDOVER_HALT_" .. point)
  output:flush()
  luajava.bindClass("java.lang.Runtime"):getRuntime():halt(73)
end
local stage,save,finish,exec=_effectStage,_effectSaveNative,_effectFinish,_dbExec
_effectStage=function(...)
  local result=stage(...)
  halt(select(3,...))
  return result
end
_effectSaveNative=function(...)
  local result=save(...)
  halt("native_save_applied")
  return result
end
_dbExec=function(sql,...)
  local result=exec(sql,...)
  if sql:find("UPDATE npc_quests SET step=",1,true)==1 then halt("step_uncommitted") end
  return result
end
_effectFinish=function(...)
  local result=finish(...)
  halt("committed")
  return result
end
take("handover")
error("configured abrupt exit was not reached")
`;
        const recover = runtime + setup + `
native:loadCheckpoint("player")
assert(native:getEntity():getCredits()==100)
assert(native:getEntity():getInventory():getOverallQuantity(424)==${saved ? 3 : 6})
assert(_questStep(player,"guild_delivery")==${committed ? 2 : 1},"receipt and step must commit together")
assert(_questStatus(player,"guild_delivery")=="active")
for _,id in ipairs({"handover","fresh_conversation"}) do
  local ok,result=pcall(take,id)
  ${committed ? 'assert(ok and result==0,"committed handover must replay without withdrawal")' : 'assert(not ok and tostring(result):find("QUEST_reconciliation_required",1,true),tostring(result))'}
end
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==${committed ? 0 : 1})
assert(native:getEntity():getInventory():getOverallQuantity(424)==${saved ? 3 : 6})
assert(native:getEntity():getCredits()==100)
assert(_questStep(player,"guild_delivery")==${committed ? 2 : 1})
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
        const interruptPath = join(caseDirectory, 'interrupt.lua');
        const recoverPath = join(caseDirectory, 'recover.lua');
        writeFileSync(interruptPath, interrupt); writeFileSync(recoverPath, recover);
        const halted = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
          'NativeEconomyFixture', interruptPath], { cwd: caseDirectory, encoding: 'utf8', timeout: 30000 });
        assert.equal(halted.status, 73, halted.stderr);
        assert.match(halted.stdout, new RegExp('HANDOVER_HALT_' + point));
        const recovered = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
          'NativeEconomyFixture', recoverPath], { cwd: caseDirectory, encoding: 'utf8', timeout: 30000 });
        assert.equal(recovered.status, 0, recovered.stderr);
        assert.match(recovered.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
      }
    }
    workspace.clear();
    // Daily API: actual native balances, player files and HSQLDB receipts.
    // SQL expiry edits below affect this isolated in-memory fixture only.
    const dailyDb = new HsqlState({ projectId: 'api_daily', moduleId: 'main' });
    const dailyHook = dailyDb.dailyRewardHook('bonus', 10);
    const apiDaily = LuaEmitter.emit(new DialogBuilder({ name: 'api_daily', db: dailyDb })
      .greeting('Bonus').addChoice('Claim', b => b.customHook(dailyHook, {
        0: new DialogNode('saved', 'Saved'), 1: new DialogNode('unavailable', 'Unavailable'),
      })).build())
      .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")',
        '{WORLD={getCurrentState=function() return "daily_reward_fixture" end}}')
      .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:api_daily_reward"');
    writeFileSync(path, apiDaily + `
local player,key=_playerKey(native),_moduleKey("bonus")
local function claim(who,id) return apiDailyReward(who,id,"bonus",10,86400000) end
local function expiry(who)
  return _dbGet("SELECT expires_at FROM npc_cooldowns WHERE player=? AND action_id=?",_playerKey(who),key)
end
native:getEntity():setCredits(100)
nativeOther:getEntity():setCredits(50)
assert(claim(native,"first")==0)
native:assertSaved(110,0)
local expires=expiry(native)
assert(expires>luajava.bindClass("java.lang.System"):currentTimeMillis())
assert(claim(native,"first")==0 and native:getEntity():getCredits()==110)
assert(expiry(native)==expires,"replay must not extend the cooldown")
assert(claim(native,"too_soon")==1 and native:getEntity():getCredits()==110)
assert(expiry(native)==expires)
assert(claim(nativeOther,"first")==0)
nativeOther:assertSaved(60,0)
assert(native:getEntity():getCredits()==110)
local ok,reason=pcall(apiDailyReward,native,"first","bonus",11,86400000)
assert(not ok and tostring(reason):find("EFFECT_OPERATION_CONFLICT",1,true))
assert(native:getEntity():getCredits()==110 and expiry(native)==expires)
_dbExec("UPDATE npc_cooldowns SET expires_at=0 WHERE player=? AND action_id=?",player,key)
assert(claim(native,"next_day")==0)
native:assertSaved(120,0)
assert(apiDailyReward(native,"zero","zero",0,1000)==0)
native:assertSaved(120,0)
native:getEntity():setCredits(9007199254740991)
assert(apiDailyReward(native,"overflow","overflow",1,1000)==1)
assert(native:getEntity():getCredits()==9007199254740991)
assert(_dbGet("SELECT COUNT(*) FROM npc_cooldowns WHERE player=? AND action_id=?",player,_moduleKey("overflow"))==0)
native:getEntity():setCredits(120)
local stage,finish=_effectStage,_effectFinish
for _,point in ipairs({"credits_pending","native_save_pending","native_save_confirmed","commit"}) do
  local action="fault_"..point
  local before=native:getEntity():getCredits()
  _effectStage=function(handle,previous,nextPhase,evidence)
    if nextPhase==point then error("INJECTED_DAILY_"..point,0) end
    return stage(handle,previous,nextPhase,evidence)
  end
  _effectFinish=function(handle,phase,status,evidence,callback)
    if point=="commit" and status=="committed" then
      return finish(handle,phase,status,evidence,function()
        callback()
        error("INJECTED_DAILY_commit",0)
      end)
    end
    return finish(handle,phase,status,evidence,callback)
  end
  local success,err=pcall(apiDailyReward,native,action,action,10,1000)
  assert(not success and tostring(err):find("INJECTED_DAILY_"..point,1,true),tostring(err))
  _effectStage,_effectFinish=stage,finish
  local expected=before
  if point~="credits_pending" then expected=before+10 end
  assert(native:getEntity():getCredits()==expected)
  assert(_dbGet("SELECT COUNT(*) FROM npc_cooldowns WHERE player=? AND action_id=?",player,_moduleKey(action))==0,
    "cooldown must roll back with its uncommitted receipt")
  if point=="credits_pending" then
    assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==0)
    assert(apiDailyReward(native,action,action,10,1000)==0,"pre-effect refusal can safely retry")
  else
    assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==1)
    for _,id in ipairs({action,"fresh_"..action}) do
      local retried,failure=pcall(apiDailyReward,native,id,action,10,1000)
      assert(not retried,tostring(failure))
      assert(native:getEntity():getCredits()==expected,"ambiguous rewards must not duplicate")
    end
    -- Reset only isolated fixture journal rows to exercise the next fault.
    _dbExec("DELETE FROM npc_effect_locks WHERE player=?",player)
  end
end
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
    const dailyResult = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
      'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 30000 });
    assert.equal(dailyResult.status, 0, dailyResult.stderr);
    assert.match(dailyResult.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
    // Real player credits, native saves and SQL; world adapters below are
    // explicit doubles, not evidence of physical gate or segment persistence.
    const paidBase = delivery.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")',
      '{WORLD={getCurrentState=function() return "paid_activation_fixture" end}}')
      .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:paid_activation"');
    const apiPaid = LuaEmitter.emit(new DialogBuilder({ name: 'api_paid',
      db: new HsqlState({ projectId: 'api_paid', moduleId: 'main' }) })
      .greeting('Gate').addChoice('Pay', b => b.paidActivateBlock(10, 10, 0, 5)).build())
      .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")',
        '{WORLD={getCurrentState=function() return "paid_activation_fixture" end}}')
      .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:api_paid_activation"');
    for (const runtime of [paidBase + '\n' + emitPaidActivationRuntime() + '\n' + emitPaidBlockActivationAdapter(), apiPaid]) {
    writeFileSync(path, runtime + `
local active,requests,saves=false,0,0
local result=0
local function inspect() return active end
local function request() requests=requests+1; return result end
local function save() saves=saves+1; return "WORLD_SAVE_DOUBLE" end
local function pay(id) return _paidActivation(native,id,"gate:10,0,5",10,inspect,request,save) end
local player=_playerKey(native)
nativeOther:getEntity():setCredits(70)
native:getEntity():setCredits(5)
assert(pay("poor")==-2 and requests==0 and native:getEntity():getCredits()==5)
native:getEntity():setCredits(100)
active=true
assert(pay("already")==1 and requests==0 and native:getEntity():getCredits()==100)
active=false
assert(pay("first")==2 and requests==1 and saves==0)
native:assertSaved(90,0)
assert(pay("first")==2 and requests==1 and native:getEntity():getCredits()==90)
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==1)
active=true
assert(pay("first")==0 and saves==1 and requests==1)
assert(pay("first")==0 and saves==1 and requests==1)
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==0)
active=false; result=-1
assert(pay("refused")==-1 and native:getEntity():getCredits()==90)
native:assertSaved(90,0)
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==0)
result=0
assert(pay("interrupted")==2 and native:getEntity():getCredits()==80)
native:assertSaved(80,0)
_paidActivationSessions={}
local ok,err=pcall(pay,"interrupted")
assert(not ok and tostring(err):find("PAID_ACTIVATION_reconciliation_required",1,true))
ok,err=pcall(pay,"fresh")
assert(not ok and tostring(err):find("PAID_ACTIVATION_busy",1,true))
assert(native:getEntity():getCredits()==80 and requests==3)
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==1)
assert(nativeOther:getEntity():getCredits()==70)
local originalStage,originalSave=_effectStage,_effectSaveNative
for _,scenario in ipairs({
  {point="before_credits_pending",credits=100,locks=0},
  {point="after_credits_pending",credits=100,locks=1},
  {point="before_debit_save_pending",credits=90,locks=1},
  {point="after_request_pending",credits=90,locks=1},
  {point="native_save",credits=90,locks=1},
  {point="request",credits=90,locks=1},
  {point="world_save",credits=90,locks=1},
  {point="refund_save",credits=100,locks=1},
}) do
  -- Reset only this isolated in-memory fixture, never live journal records.
  _dbExec("DELETE FROM npc_effect_locks")
  _dbExec("DELETE FROM npc_effect_events")
  _dbExec("DELETE FROM npc_effect_operations")
  _paidActivationSessions={}
  native:getEntity():setCredits(100)
  active=false
  local saveCalls=0
  local function fault(point) if scenario.point==point then error("INJECTED_" .. point,0) end end
  _effectStage=function(handle,expected,phase,...)
    fault("before_" .. phase)
    local value=originalStage(handle,expected,phase,...)
    fault("after_" .. phase)
    return value
  end
  _effectSaveNative=function(...)
    saveCalls=saveCalls+1
    fault("native_save")
    if saveCalls==2 then fault("refund_save") end
    return originalSave(...)
  end
  local function failingRequest()
    fault("request")
    if scenario.point=="refund_save" then return -1 end
    active=true
    return 0
  end
  local function failingWorldSave() fault("world_save"); return "WORLD_SAVE_DOUBLE" end
  local success,reason=pcall(_paidActivation,native,"fault","gate",10,inspect,failingRequest,failingWorldSave)
  assert(not success and tostring(reason):find("INJECTED_" .. scenario.point,1,true),tostring(reason))
  assert(native:getEntity():getCredits()==scenario.credits,scenario.point)
  assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==scenario.locks,scenario.point)
  _effectStage,_effectSaveNative=originalStage,originalSave
  if scenario.locks==1 then
    success,reason=pcall(_paidActivation,native,"another","gate",10,inspect,request,save)
    assert(not success and tostring(reason):find("PAID_ACTIVATION_busy",1,true),tostring(reason))
    assert(native:getEntity():getCredits()==scenario.credits)
  end
end
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
    const paidResult = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
      'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 30000 });
    assert.equal(paidResult.status, 0, paidResult.stderr);
    assert.match(paidResult.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
    }
    // Abrupt-process qualification of money/journal durability. World callbacks
    // deliberately remain doubles; these cases do not certify physical gates.
    for (const [point, recoveredCredits, committed] of [
      ['credits_pending', 100, false], ['debit_save_pending', 100, false],
      ['request_pending', 90, false], ['awaiting_activation', 90, false],
      ['world_save_pending', 90, false], ['refund_save_pending', 90, false],
      ['committed', 90, true],
    ]) {
      const caseDirectory = mkdtempSync(join(scratch, 'paid-crash-'));
      const runtime = paidBase.replace('jdbc:hsqldb:mem:paid_activation',
        'jdbc:hsqldb:file:paid_activation;shutdown=false;hsqldb.write_delay=false')
        + '\n' + emitPaidActivationRuntime();
      const interruptPath = join(caseDirectory, 'interrupt.lua');
      const recoveryPath = join(caseDirectory, 'recover.lua');
      writeFileSync(interruptPath, runtime + `
native:getEntity():setCredits(100)
native:saveCheckpoint("player")
local active=false
local function halt(point)
  if point~="${point}" then return end
  local out=luajava.bindClass("java.lang.System").out
  out:println("PAID_ACTIVATION_HALT_" .. point)
  out:flush()
  luajava.bindClass("java.lang.Runtime"):getRuntime():halt(73)
end
local stage,finish=_effectStage,_effectFinish
_effectStage=function(handle,expected,phase,...)
  local value=stage(handle,expected,phase,...)
  halt(phase)
  return value
end
_effectFinish=function(...)
  local value=finish(...)
  halt("committed")
  return value
end
local function request()
  if "${point}"=="refund_save_pending" then return -1 end
  active=true
  return 0
end
_paidActivation(native,"interrupted","gate",10,function() return active end,
  request,function() return "WORLD_SAVE_DOUBLE" end)
error("configured abrupt exit was not reached")
`);
      writeFileSync(recoveryPath, runtime + `
native:loadCheckpoint("player")
local player=_playerKey(native)
assert(native:getEntity():getCredits()==${recoveredCredits},"native checkpoint must match the interrupted phase")
local function forbidden() error("REPLAY_MUST_NOT_CALL_WORLD",0) end
local function replay(id) return _paidActivation(native,id,"gate",10,forbidden,forbidden,forbidden) end
local ok,result=pcall(replay,"interrupted")
${committed ? 'assert(ok and result==0,"committed intent must replay without another debit")' : `assert(not ok and tostring(result):find("PAID_ACTIVATION_reconciliation_required",1,true),tostring(result))
ok,result=pcall(replay,"new_conversation")
assert(not ok and tostring(result):find("PAID_ACTIVATION_busy",1,true),tostring(result))`}
assert(native:getEntity():getCredits()==${recoveredCredits},"recovery must not repeat or guess compensation")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==${committed ? 0 : 1})
assert(_dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id=?",player,"paid-activation:interrupted")=="${committed ? 'committed' : 'reconciliation_required'}")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_operations WHERE player=?",player)==1)
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
      const interrupted = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
        'NativeEconomyFixture', interruptPath], { cwd: caseDirectory, encoding: 'utf8', timeout: 30000 });
      assert.equal(interrupted.status, 73, interrupted.stderr);
      assert.match(interrupted.stdout, new RegExp('PAID_ACTIVATION_HALT_' + point));
      const recovered = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
        'NativeEconomyFixture', recoveryPath], { cwd: caseDirectory, encoding: 'utf8', timeout: 30000 });
      assert.equal(recovered.status, 0, recovered.stderr);
      assert.match(recovered.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
    }
  } finally {
    workspace.dispose();
    rmSync(scratch, { recursive: true, force: true });
  }
});

// Keep the bounded shop recipe independently runnable; paid-gate crash windows
// must not be repeated merely to diagnose a shop compiler/import regression.
test('shop initialization and daily purchases preserve permissions, stock and journaled cooldowns', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-shop-native-'));
  const workspace = new Blockly.Workspace();
  const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  try {
    const sources = ['../contracts/java/NativeHookFixture.java', 'java/NativePlayerSaveFixture.java',
      'java/NativeEconomyFixture.java'].map(path => fileURLToPath(new URL(path, import.meta.url)));
    const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed,
      '-d', scratch, ...sources], { encoding: 'utf8', timeout: 30000 });
    assert.equal(compiled.status, 0, compiled.stderr);
    const path = join(scratch, 'shop.lua');
    Blockly.serialization.workspaces.load(examples.reputation_shop, workspace);
    const shop = generateWorkspaceLua(workspace, 'native-shop')
      .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")',
        '{WORLD={getCurrentState=function() return "shop_fixture" end}}')
      .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:shop_fixture"');
    const guard = [...generationContext.state.hooks.entries()].find(([, hook]) => hook.body.join('\n').includes(':isAdmin()'))[0];
    const initializationHooks = [...generationContext.state.hooks.entries()].filter(([, hook]) => hook.action?.kind === 'stock-initialize');
    assert.deepEqual(initializationHooks.map(([, hook]) => hook.action), [
      { kind: 'stock-initialize', shopId: 'guild_shop', typeId: 6, count: 5 },
      { kind: 'stock-initialize', shopId: 'guild_shop', typeId: 3, count: 2 },
    ]);
    const initializers = initializationHooks.map(([name]) => name);
    assert.equal(initializers.length, 2);
    writeFileSync(path, shop + `
local guard = ${guard}
assert(guard(native)==-1, "missing admin registry must refuse")
local state=native:getEntity():getState()
local admins=luajava.newInstance("java.util.HashMap")
local classes=luajava.bindClass("java.lang.Class")
local fixture=luajava.bindClass("NativePlayerSaveFixture")
fixture:field(classes:forName("org.schema.game.server.data.GameServerState"),state,"admins",admins)
assert(native:getEntity():isAdmin(), "native empty-registry policy must be observed")
assert(guard(native)==-1, "empty admin registry must refuse restocking")
admins:put("bob","fixture")
assert(guard(native)==-1 and guard(nativeOther)==0, "admin access must remain player-specific")
admins:put("alice","fixture")
assert(guard(native)==0)
admins:remove("alice")
assert(guard(native)==-1, "revoked permission must not remain cached")
assert(guard({getEntity=function() return nil end})==-1)
local initializers={${initializers.join(',')}}
for _,initialize in ipairs(initializers) do assert(initialize(native)==0) end
assert(_stockGet("guild_shop",6)==5 and _stockGet("guild_shop",3)==2)
assert(_stockTake("guild_shop",6,1))
for _,initialize in ipairs(initializers) do assert(initialize(native)==0) end
assert(_stockGet("guild_shop",6)==4, "opening the shop must not refill existing stock")
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
    const shopResult = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
      'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 30000 });
    assert.equal(shopResult.status, 0, shopResult.stderr);
    assert.match(shopResult.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
    workspace.clear();
    Blockly.serialization.workspaces.load(dailyTrader, workspace);
    const daily = generateWorkspaceLua(workspace, 'native-daily');
    const originalDailyHooks = [...generationContext.state.hooks.entries()];
    const originalDailyNodes = generationContext.state.nodes;
    workspace.clear();
    Blockly.serialization.workspaces.load(parseLuaToBlocklyState(daily), workspace);
    const dailyRestored = generateWorkspaceLua(workspace, 'native-daily-restored');
    const restoredDailyHooks = [...generationContext.state.hooks.entries()];
    const restoredDailyNodes = generationContext.state.nodes;
    const dailyInitializers = [...generationContext.state.hooks.entries()].filter(([, hook]) => hook.action?.kind === 'stock-initialize');
    assert.equal(dailyInitializers.length, 1);
    assert.deepEqual(dailyInitializers[0][1].action, { kind: 'stock-initialize', shopId: 'daily_trader_stock', typeId: 488, count: 10 });
    for (const [script, declarations, nodes] of [[daily, originalDailyHooks, originalDailyNodes],
      [dailyRestored, restoredDailyHooks, restoredDailyNodes]]) {
      // Select owned semantic entries, not obsolete pre-unification function prefixes.
      // The native assertions below remain independent and unchanged for both presentations.
      const checks = nodes.filter(node => node.condition?.kind === 'persistent');
      const purchases = declarations.filter(([, hook]) => hook.action?.kind === 'stock-purchase');
      const initializations = declarations.filter(([, hook]) => hook.action?.kind === 'stock-initialize');
      assert.equal(checks.length, 1); assert.equal(purchases.length, 1); assert.equal(initializations.length, 1);
      assert.deepEqual(checks[0].condition, { kind: 'persistent', read: { kind: 'cooldown-active', actionId: 'daily_deal' },
        operator: '==', value: false });
      assert.deepEqual(declarations.find(([name]) => name === checks[0].hook)[1].parameterNames, []);
      assert.deepEqual(purchases[0][1].action, { kind: 'stock-purchase', shopId: 'daily_trader_stock', typeId: 488,
        count: 1, price: 500, cooldownId: 'daily_deal', cooldownMs: 86400000 });
      assert.deepEqual(initializations[0][1].action, { kind: 'stock-initialize', shopId: 'daily_trader_stock', typeId: 488, count: 10 });
      const hooks = [checks[0].hook, initializations[0][0], purchases[0][0]];
      for (const hook of hooks) assert.ok(script.includes('function ' + hook + '('), 'owned hook must be declared in each presentation');
      const isolated = script.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")',
        '{WORLD={getCurrentState=function() return "daily_fixture" end}}')
        .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:daily_fixture"');
      writeFileSync(path, isolated + `
-- Original synthetic catalogue entry; actual inventory arithmetic and writer.
local category=luajava.newInstance("org.schema.game.common.data.element.ElementCategory","fixture",nil)
local array=luajava.bindClass("java.lang.reflect.Array")
local textures=array:newInstance(luajava.bindClass("java.lang.Short").TYPE,6)
local item=luajava.newInstance("org.schema.game.common.data.element.ElementInformation",488,"fixture Threns Ore",category,textures)
item.volume=1
luajava.bindClass("org.schema.game.common.data.element.ElementKeyMap"):initElements(luajava.bindClass("java.util.Collections"):singletonList(item),category)
local check,initialize,buy=${hooks.join(',')}
local alice,bob=native:getEntity(),nativeOther:getEntity()
alice:setCredits(499)
bob:setCredits(1000)
assert(check(native)==0 and check(nativeOther)==0)
assert(initialize(native)==0 and _stockGet("daily_trader_stock",488)==10)
assert(buy(native,"insufficient")==1)
assert(alice:getCredits()==499 and alice:getInventory():getOverallQuantity(488)==0)
assert(check(native)==0 and _stockGet("daily_trader_stock",488)==10)
alice:setCredits(1000)
assert(buy(native,"purchase")==0)
assert(alice:getCredits()==500 and alice:getInventory():getOverallQuantity(488)==1)
assert(_stockGet("daily_trader_stock",488)==9)
assert(check(native)==-1 and check(nativeOther)==0, "cooldown must commit inside sale without a subsequent hook")
local expiry=_dbGet("SELECT expires_at FROM npc_cooldowns WHERE player=? AND action_id=?",_playerKey(native),_moduleKey("daily_deal"))
assert(expiry~=nil and expiry>luajava.bindClass("java.lang.System"):currentTimeMillis(),"committed cooldown must have a real future expiry")
assert(buy(native,"stale_open_dialogue")==1, "fresh intent cannot bypass cooldown through stale UI")
assert(buy(native,"purchase")==0, "same journal intent replays without duplicate effect")
assert(alice:getCredits()==500 and alice:getInventory():getOverallQuantity(488)==1)
assert(_dbGet("SELECT expires_at FROM npc_cooldowns WHERE player=? AND action_id=?",_playerKey(native),_moduleKey("daily_deal"))==expiry, "replay must not extend cooldown")
assert(initialize(native)==0 and _stockGet("daily_trader_stock",488)==9, "reopening must not replenish")
nativeOther.boundary.capacity=0
assert(buy(nativeOther,"full")==1)
assert(bob:getCredits()==1000 and bob:getInventory():getOverallQuantity(488)==0)
assert(check(nativeOther)==0 and _stockGet("daily_trader_stock",488)==9)
nativeOther.boundary.capacity=100
assert(_stockTake("daily_trader_stock",488,9))
assert(buy(nativeOther,"sold_out")==1)
assert(bob:getCredits()==1000 and bob:getInventory():getOverallQuantity(488)==0)
assert(check(nativeOther)==0)
_stockAdd("daily_trader_stock",488,4)
_dbExec("UPDATE npc_cooldowns SET expires_at=0 WHERE player=?",_playerKey(native))
assert(check(native)==0 and buy(native,"after_expiration")==0)
assert(alice:getCredits()==0 and alice:getInventory():getOverallQuantity(488)==2)
assert(check(native)==-1 and _stockGet("daily_trader_stock",488)==3)
-- Fail after the cooldown SQL write but before receipt commit: SQL must roll
-- back together, while already saved game effects must block any fresh retry.
local originalCooldownSet=_cooldownSet
_cooldownSet=function(...) originalCooldownSet(...); error("INJECTED_COOLDOWN_COMMIT_FAILURE",0) end
local succeeded,failure=pcall(buy,nativeOther,"cooldown_commit_failure")
assert(not succeeded and tostring(failure):find("INJECTED_COOLDOWN_COMMIT_FAILURE",1,true))
_cooldownSet=originalCooldownSet
assert(bob:getCredits()==500 and bob:getInventory():getOverallQuantity(488)==1)
assert(check(nativeOther)==0, "uncommitted cooldown must roll back with receipt")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_operations WHERE player=? AND status='reconciliation_required'",_playerKey(nativeOther))==1)
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",_playerKey(nativeOther))==1)
local retried,reason=pcall(buy,nativeOther,"fresh_after_failure")
assert(not retried and tostring(reason):find("PURCHASE_",1,true))
assert(bob:getCredits()==500 and bob:getInventory():getOverallQuantity(488)==1 and _stockGet("daily_trader_stock",488)==2)
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
      const dailyResult = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
        'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 30000 });
      assert.equal(dailyResult.status, 0, dailyResult.stderr);
      assert.match(dailyResult.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
    }
  } finally {
    workspace.dispose();
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('public quest API journals native handover and reward without duplicate effects', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-api-quest-native-'));
  const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  try {
    const sources = ['../contracts/java/NativeHookFixture.java', 'java/NativePlayerSaveFixture.java',
      'java/NativeEconomyFixture.java'].map(path => fileURLToPath(new URL(path, import.meta.url)));
    const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed,
      '-d', scratch, ...sources], { encoding: 'utf8', timeout: 30000 });
    assert.equal(compiled.status, 0, compiled.stderr);
    const db = new HsqlState({ projectId: 'api_quest', moduleId: 'main' });
    // 424 is the fixture's registered ore, not the guide's production block 488.
    const start = db.questStartHook('delivery');
    const handover = db.questHandoverHook('delivery', 'ore', 424, 3, 2);
    const complete = db.questCompleteHook('delivery', 15000);
    const lua = LuaEmitter.emit(new DialogBuilder({ name: 'api_quest', db }).greeting('Quest')
      .addChoice('Start', b => b.customHook(start, { 0: new DialogNode('active', 'Active') }))
      .addChoice('Hand over', b => b.customHook(handover, {
        0: new DialogNode('taken', 'Taken'), [-1]: new DialogNode('missing', 'Missing ore'),
      }))
      .addChoice('Complete', b => b.customHook(complete, {
        0: new DialogNode('paid', 'Paid'), 1: new DialogNode('refused', 'Refused'),
      })).build())
      .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")',
        '{WORLD={getCurrentState=function() return "api_quest_fixture" end}}')
      .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:api_quest"');
    const path = join(scratch, 'quest.lua');
    writeFileSync(path, lua + `
local player=_playerKey(native)
native:getEntity():setCredits(100)
nativeOther:getEntity():setCredits(50)
local inventory=native:getEntity():getInventory()
inventory:incExistingOrNextFreeSlot(424,6)
assert(apiQuestStart(native,"start","delivery",1)==0)
assert(apiQuestStart(native,"resume","delivery",1)==0)
assert(_questStep(player,"delivery")==1 and _questStatus(player,"delivery")=="active")
assert(apiQuestHandover(native,"take","delivery","ore",424,3,2)==0)
native:assertSaved(100,3)
assert(_questStep(player,"delivery")==2)
assert(apiQuestHandover(native,"retry","delivery","ore",424,3,2)==0)
assert(inventory:getOverallQuantity(424)==3)
assert(apiQuestComplete(native,"reward","delivery",15000,0,0)==0)
native:assertSaved(15100,3)
assert(_questStatus(player,"delivery")=="complete")
assert(apiQuestComplete(native,"new_conversation","delivery",15000,0,0)==0)
assert(native:getEntity():getCredits()==15100 and inventory:getOverallQuantity(424)==3)
assert(nativeOther:getEntity():getCredits()==50)
assert(_questStatus(_playerKey(nativeOther),"delivery")=="none")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==0)
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
    const result = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
      'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 30000 });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('daily API survives abrupt JVM halts without duplicating credits or committing a lone cooldown', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-daily-crash-native-'));
  const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  try {
    const sources = ['../contracts/java/NativeHookFixture.java', 'java/NativePlayerSaveFixture.java',
      'java/NativeEconomyFixture.java'].map(path => fileURLToPath(new URL(path, import.meta.url)));
    const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed,
      '-d', scratch, ...sources], { encoding: 'utf8', timeout: 30000 });
    assert.equal(compiled.status, 0, compiled.stderr);
    const db = new HsqlState({ projectId: 'daily_crash', moduleId: 'main' });
    const hook = db.dailyRewardHook('bonus', 10);
    const runtime = LuaEmitter.emit(new DialogBuilder({ name: 'daily_crash', db }).greeting('Bonus')
      .addChoice('Claim', b => b.customHook(hook, {
        0: new DialogNode('saved', 'Saved'), 1: new DialogNode('unavailable', 'Unavailable'),
      })).build())
      .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")',
        '{WORLD={getCurrentState=function() return "daily_crash_fixture" end}}')
      .replace(/local _npcDbUrl[^\n]+/,
        'local _npcDbUrl = "jdbc:hsqldb:file:daily;shutdown=false;hsqldb.write_delay=false"');
    for (const [point, credits, committed] of [
      ['credits_pending', 100, false], ['native_save_pending', 100, false],
      ['native_save_applied', 110, false], ['native_save_confirmed', 110, false],
      ['cooldown_uncommitted', 110, false], ['committed', 110, true],
    ]) {
      const directory = mkdtempSync(join(scratch, 'case-'));
      const interruptPath = join(directory, 'interrupt.lua');
      const recoveryPath = join(directory, 'recover.lua');
      writeFileSync(interruptPath, runtime + `
native:getEntity():setCredits(100)
native:saveCheckpoint("player")
local function halt(point)
  if point~="${point}" then return end
  local out=luajava.bindClass("java.lang.System").out
  out:println("DAILY_REWARD_HALT_"..point)
  out:flush()
  luajava.bindClass("java.lang.Runtime"):getRuntime():halt(73)
end
local stage,save,finish,exec=_effectStage,_effectSaveNative,_effectFinish,_dbExec
_effectStage=function(...)
  local result=stage(...)
  halt(select(3,...))
  return result
end
_effectSaveNative=function(...)
  local result=save(...)
  halt("native_save_applied")
  return result
end
_dbExec=function(sql,...)
  local result=exec(sql,...)
  if sql:find("MERGE INTO npc_cooldowns AS c",1,true)==1 then halt("cooldown_uncommitted") end
  return result
end
_effectFinish=function(...)
  local result=finish(...)
  halt("committed")
  return result
end
apiDailyReward(native,"interrupted","bonus",10,86400000)
error("configured abrupt exit was not reached")
`);
      writeFileSync(recoveryPath, runtime + `
native:loadCheckpoint("player")
local player,key=_playerKey(native),_moduleKey("bonus")
assert(native:getEntity():getCredits()==${credits},"native credits must match the saved phase")
assert(_dbGet("SELECT COUNT(*) FROM npc_cooldowns WHERE player=? AND action_id=?",player,key)==${committed ? 1 : 0},
  "cooldown cannot outlive a rolled-back receipt")
local function claim(id) return apiDailyReward(native,id,"bonus",10,86400000) end
local ok,result=pcall(claim,"interrupted")
${committed ? `assert(ok and result==0,"committed replay must be inert")
assert(claim("new_conversation")==1,"new intent must respect the committed cooldown")` : `assert(not ok and tostring(result):find("DAILY_REWARD_reconciliation_required",1,true),tostring(result))
ok,result=pcall(claim,"new_conversation")
assert(not ok and tostring(result):find("DAILY_REWARD_busy",1,true),tostring(result))`}
assert(native:getEntity():getCredits()==${credits},"recovery must never duplicate payment")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==${committed ? 0 : 1})
assert(_dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id=?",player,"daily-reward:interrupted")=="${committed ? 'committed' : 'reconciliation_required'}")
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
      const interrupted = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
        'NativeEconomyFixture', interruptPath], { cwd: directory, encoding: 'utf8', timeout: 30000 });
      assert.equal(interrupted.status, 73, interrupted.stderr);
      assert.match(interrupted.stdout, new RegExp('DAILY_REWARD_HALT_' + point));
      const recovered = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
        'NativeEconomyFixture', recoveryPath], { cwd: directory, encoding: 'utf8', timeout: 30000 });
      assert.equal(recovered.status, 0, recovered.stderr);
      assert.match(recovered.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('published guide quests enforce actual generated objectives and one-time rewards', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-guide-quests-native-'));
  const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  try {
    const sources = ['../contracts/java/NativeHookFixture.java', 'java/NativePlayerSaveFixture.java',
      'java/NativeEconomyFixture.java'].map(path => fileURLToPath(new URL(path, import.meta.url)));
    const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed,
      '-d', scratch, ...sources], { encoding: 'utf8', timeout: 30000 });
    assert.equal(compiled.status, 0, compiled.stderr);
    const markdown = readFileSync(new URL('../../docs/EXAMPLES.md', import.meta.url), 'utf8');
    const snippets = [...markdown.matchAll(/^```ts\n([\s\S]*?)^```/gm)].map(match => match[1]);
    for (const [index, quest, count, reward, z, check] of [
      [4, 'ore_collection', 5, 10000, 0, 'checkMission'],
      [7, 'ore_delivery', 3, 25000, 3, 'checkMission'],
      [9, 'guild_ore_delivery', 3, 15000, 4, 'oreQuestHook'],
    ]) {
      const modules = { 'starmade-npccreator': publicApi, fs: { writeFileSync: () => {} } };
      const context = { exports: {}, require: name => modules[name], console: { log: () => {} }, generatedLua: '' };
      const javascript = ts.transpileModule(snippets[index] + '\nglobalThis.generatedLua = lua;', {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      }).outputText;
      runInNewContext(javascript, context, { timeout: 5000 });
      const runtime = context.generatedLua
        .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")',
          '{WORLD={getCurrentState=function() return "guide_quest_fixture" end}}')
        .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:guide_quest"');
      const path = join(scratch, 'guide.lua');
      writeFileSync(path, runtime + `
local category=luajava.newInstance("org.schema.game.common.data.element.ElementCategory","fixture",nil)
local textures=luajava.bindClass("java.lang.reflect.Array"):newInstance(luajava.bindClass("java.lang.Short").TYPE,6)
local item=luajava.newInstance("org.schema.game.common.data.element.ElementInformation",488,"fixture Threns Ore",category,textures)
item.volume=1
luajava.bindClass("org.schema.game.common.data.element.ElementKeyMap"):initElements(luajava.bindClass("java.util.Collections"):singletonList(item),category)
local quest="${quest}"
local player=_playerKey(native)
local function start(id) return apiQuestStart(native,id,quest,1) end
local function take(id) return apiQuestHandover(native,id,quest,"ore_handover",488,${count},2) end
local function complete(id) return apiQuestComplete(native,id,quest,${reward},0,0) end
native:getEntity():setCredits(100)
native:saveCheckpoint("player")
assert(${check}(native)==-1,"unaccepted mission must not permit handover")
assert(complete("early")==2 and native:getEntity():getCredits()==100)
assert(start("accept")==0 and ${check}(native)==0)
assert(complete("before_handover")==2,"acceptance is not delivery")
${z ? `local fixture=luajava.bindClass("NativePlayerSaveFixture")
local playerClass=luajava.bindClass("java.lang.Class"):forName("org.schema.game.common.data.player.PlayerState")
fixture:field(playerClass,native:getEntity(),"currentSector",nil)
assert(take("missing_sector")==-2)
local sector=luajava.newInstance("org.schema.common.util.linAlg.Vector3i",1,2,${z})
fixture:field(playerClass,native:getEntity(),"currentSector",sector)
for _,axis in ipairs({"x","y","z"}) do
  local original=sector[axis]
  sector[axis]=original+1
  assert(take("wrong_"..axis)==-2,"each destination coordinate must match")
  sector[axis]=original
end
native:getEntity():setCurrentSectorId(999)` : ''}
assert(take("missing_ore")==-1 and _questStep(player,quest)==1)
native:getEntity():getInventory():incExistingOrNextFreeSlot(488,${count + 2})
assert(take("delivered")==0 and _questStep(player,quest)==2)
assert(take("retry_handover")==0)
assert(native:getEntity():getInventory():getOverallQuantity(488)==2)
assert(complete("reward")==0 and ${check}(native)==1)
assert(start("stale_accept")==1,"stale acceptance must not restart one-time quest")
assert(complete("stale_reward")==0)
assert(native:getEntity():getCredits()==${100 + reward})
native:loadCheckpoint("player")
assert(native:getEntity():getCredits()==${100 + reward})
assert(native:getEntity():getInventory():getOverallQuantity(488)==2)
assert(${check}(nativeOther)==-1 and _questStatus(_playerKey(nativeOther),quest)=="none")
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
      const result = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed,
        'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 30000 });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('installed LuaJ compiles every shipped example in English and French', () => {
  const files = readdirSync(directory).filter(file => file !== 'index.js');
  const workspaces = { ...examples, merchant, daily_trader: dailyTrader, guard,
    inventory_quest: inventoryQuest, quest_giver: questGiver };
  assert.equal(files.length, 11);
  assert.deepEqual(Object.keys(workspaces).map(name => name + '.js').sort(), files.sort());
  for (const locale of ['en', 'fr']) {
    // Locale override is confined to this qualification process.
    globalThis.localStorage = { getItem: () => locale };
    for (const [file, state] of Object.entries(workspaces)) {
      const workspace = new Blockly.Workspace();
      try {
        Blockly.serialization.workspaces.load(localizeWorkspaceState(state), workspace);
        const result = compile(generateWorkspaceLua(workspace, file));
        assert.equal(result.error, undefined, file);
        assert.equal(result.status, 0, `${locale}/${file}: ${result.stderr}`);
        assert.equal(result.stdout, '', file);
        assert.equal(result.stderr, '', file);
      } finally {
        workspace.dispose();
      }
    }
  }
});
