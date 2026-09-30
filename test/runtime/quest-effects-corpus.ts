/** Actual generated quest completions over installed inventory, credits and HSQLDB. */



import Blockly from 'blockly';
import { registerAllBlocks } from '../../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';
import { luaStringLiteral } from '../../src/emitter/LuaText.js';
import { emitQuestStore } from '../../src/db/QuestEffects.js';
import { createGenerator } from "../../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


function questSource(roundtrip: boolean, file: boolean) {
  resetState();
  generationContext.state.rootVar = generationContext.makeNode('Quests');
  const hooks = [];
  for (const type of ['npc_quest_start', 'npc_quest_complete', 'npc_quest_reward', 'npc_quest_set_step', 'npc_quest_fail']) {
    const fields = { QUEST_ID: 'delivery', STEP: 0, REWARD_CREDITS: 20, REWARD_ITEM: 424, REWARD_COUNT: 2,
      OPERATION_ID: 'cargo', CREDITS: 5, ITEM: 424, COUNT: 1, NPC_ID: 'guild', REP_DELTA: 3, FLAG_NAME: 'paid', FLAG_VALUE: 'true' };
    const action = generationContext.processActionBlock({ type, getFieldValue: (key: keyof typeof fields) => fields[key],
      getNextBlock: () => null, getInputTargetBlock: () => null }, generationContext.state.rootVar);
    generationContext.getNode(generationContext.state.rootVar).choices.push({ label: type, targetVarName: action });
    hooks.push(generationContext.getNode(action).hook);
  }
  let source = generationContext.emitLua('quest-completion', { projectId: 'quest_effects', moduleId: 'main' });
  if (roundtrip) {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(parseLuaToBlocklyState(source), workspace);
      source = generateWorkspaceLua(workspace, 'quest-restored');
    } finally { workspace.dispose(); }
  }
  source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "quest_effects_' + roundtrip + '" end}}');
  if (!file) source = source.replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:quest_effects"');
  return { source, hooks };
}

/** Native cargo reward/save behavior, with no player-inventory redirect. */
export function questCargoScript(roundtrip: boolean, fault: string): string {
  const { source, hooks } = questSource(roundtrip,false);
  return source + `
local start,complete,reward = ${hooks.slice(0,3).join(',')}
local fault = ${luaStringLiteral(fault)}
local alice,bob = native:getEntity(),nativeOther:getEntity()
local a,b = _playerKey(native),_playerKey(nativeOther)
local function refuses(callback,diagnostic)
  local ok,err = pcall(callback)
  assert(not ok and tostring(err):find(diagnostic,1,true),"Expected cargo quest refusal: " .. diagnostic .. "; " .. tostring(err))
end
native:checkpoint(); nativeOther:checkpoint()
assert(start(native,"start_a")==0)
local obstructed
if fault=="player" then obstructed=alice:getUniqueIdentifier() end
if fault=="cargo" then obstructed=native.owner:getUniqueIdentifier() end
if obstructed~=nil then native:obstruct(obstructed) end
if fault=="metadata" then native:failMetadataWrite() end
if fault=="none" then
  assert(complete(native,"complete_a")==0 and _questStatus(a,"delivery")=="complete")
  native:assertSaved(120,2)
  assert(complete(native,"complete_a")==0 and complete(native,"reopened_a")==0)
  assert(alice:getCredits()==120 and native.cargo:getOverallQuantity(424)==2)
  assert(reward(native,"reward_a")==0 and reward(native,"reward_reopened_a")==0)
  native:assertSaved(125,3)
  assert(_repGet(a,"guild")==3 and _flagGet(a,"paid"))
  assert(_questStatus(b,"delivery")=="none" and _repGet(b,"guild")==0)
  nativeOther:assertSaved(70,0)
  assert(start(nativeOther,"start_a")==0 and complete(nativeOther,"complete_a")==0)
  nativeOther:assertSaved(90,2)
  native:assertSaved(125,3)
else
  refuses(function() complete(native,"complete_a") end,"QUEST_EFFECT_FAILED")
  assert(_questStatus(a,"delivery")=="active")
  assert(_dbGet("SELECT COUNT(*) FROM npc_effect_operations WHERE player=? AND status='reconciliation_required'",a)==1)
  assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",a)==1)
  assert(alice:getCredits()==120 and native.cargo:getOverallQuantity(424)==2)
  if obstructed~=nil then native:clearObstruction(obstructed) end
  local savedCredits = fault=="player" and 100 or 120
  local savedCargo = fault=="metadata" and 2 or 0
  native:assertSaved(savedCredits,savedCargo)
  refuses(function() complete(native,"complete_a") end,"reconciliation_required")
  refuses(function() complete(native,"reopened_a") end,"reconciliation_required")
  native:assertSaved(savedCredits,savedCargo)
  nativeOther:assertSaved(70,0)
  assert(_questStatus(a,"delivery")=="active" and _questStatus(b,"delivery")=="none")
end
assert(alice:getPersonalInventory():getOverallQuantity(424)==0 and bob:getPersonalInventory():getOverallQuantity(424)==0)
assert(native.owner:getNetworkObject():getInventoryMultModBuffer():size()==(fault=="none" and 2 or 1),"quest cargo notifications must not replay")
assert(nativeOther.owner:getNetworkObject():getInventoryMultModBuffer():size()==(fault=="none" and 1 or 0),"quest cargo notification crossed players")
_dbExec("SHUTDOWN")
return "CARGO_ASSERTIONS_COMPLETE"`;
}

export function questCompletionScript(roundtrip = false, file = false): string {
  const { source, hooks } = questSource(roundtrip, file);
  const reopen = source + '\nreturn {' + hooks.join(',') + '}';
  return source + `
local start,complete,reward,step,fail = ${hooks.join(',')}
local alice,bob = native:getEntity(),nativeOther:getEntity()
local a,b = _playerKey(native),_playerKey(nativeOther)
local function refuses(callback,diagnostic)
  local ok,err=pcall(callback)
  assert(not ok and tostring(err):find(diagnostic,1,true),"Expected quest refusal: "..diagnostic.."; "..tostring(err))
end
local function instance(player) return _dbGet("SELECT instance_id FROM npc_quest_instances WHERE player=? AND quest_id='main:delivery'",player) end
alice:setCredits(40); bob:setCredits(70)
assert(start(native,"start_a")==0)
local first=instance(a)
assert(step(native,"step_a")==0)
assert(_questChange(native,"advanced_step","delivery","step",7)==0)
assert(start(native,"already_active")==0 and step(native,"step_a")==0)
assert(_questStep(a,"delivery")==7,"start/step replay must not reset progress")
native.boundary.capacity=0
assert(complete(native,"complete_a")==1,"full inventory must report a recoverable quest refusal")
assert(_questStatus(a,"delivery")=="active","full inventory must leave the quest active")
assert(alice:getCredits()==40 and alice:getInventory():getOverallQuantity(424)==0,"a refused quest reward must not grant credits")
native.boundary.capacity=100
assert(complete(native,"complete_a")==0)
assert(_questStatus(a,"delivery")=="complete")
assert(alice:getCredits()==60 and alice:getInventory():getOverallQuantity(424)==2)
native:assertSaved(60,2)
assert(complete(native,"complete_a")==0 and complete(native,"reopened_a")==0)
assert(alice:getCredits()==60 and alice:getInventory():getOverallQuantity(424)==2,"completed quest replay must not grant another reward")
assert(_questStatus(b,"delivery")=="none" and bob:getCredits()==70 and bob:getInventory():getOverallQuantity(424)==0)
assert(reward(native,"reward_a")==0 and reward(native,"reward_reopened_a")==0)
assert(alice:getCredits()==65 and alice:getInventory():getOverallQuantity(424)==3 and _repGet(a,"guild")==3 and _flagGet(a,"paid"),"composite reward must apply once")
native:assertSaved(65,3)
assert(start(native,"start_a")==0 and start(native,"already_active")==0 and instance(a)==first and _questStatus(a,"delivery")=="complete","old start callbacks must not restart a completed quest")
assert(start(native,"start_b")==0 and instance(a)~=first and _questStep(a,"delivery")==0)
assert(complete(native,"complete_a")==0 and reward(native,"reward_a")==0)
assert(_questStatus(a,"delivery")=="active" and alice:getCredits()==65 and alice:getInventory():getOverallQuantity(424)==3,"old committed callbacks must not touch a new instance")
-- A refused old callback is still bound to its old run after failure/restart.
native.boundary.capacity=0
assert(complete(native,"stale_refused")==1)
assert(fail(native,"fail_b")==0 and _questStatus(a,"delivery")=="failed")
native.boundary.capacity=100
assert(start(native,"start_c")==0)
refuses(function() complete(native,"stale_refused") end,"STALE_QUEST_INSTANCE")
assert(_questStatus(a,"delivery")=="active" and alice:getCredits()==65)
assert(complete(native,"complete_c")==0 and alice:getCredits()==85 and alice:getInventory():getOverallQuantity(424)==5)
assert(start(nativeOther,"start_a")==0 and complete(nativeOther,"complete_a")==0)
assert(bob:getCredits()==90 and bob:getInventory():getOverallQuantity(424)==2,"quest rewards must isolate players")
${file ? `_dbExec("SHUTDOWN")
local reopened=assert(load(${luaStringLiteral(reopen)}))()
assert(reopened[2](native,"after_file_reopen")==0 and reopened[3](nativeOther,"bob_reward")==0)
assert(alice:getCredits()==85 and alice:getInventory():getOverallQuantity(424)==5)
assert(bob:getCredits()==95 and bob:getInventory():getOverallQuantity(424)==3)` : ''}
-- Actual installed descriptors/transitions use scalar per-create callback IDs.
local bindings=luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local firstGraph,secondGraph=create(native,bindings),create(native,bindings)
local Transition=luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe=luajava.bindClass("GeneratedLuaTextFixture")
local function enter(system,index,result)
  local root=system:getFromState():getStateData():getOutput(Transition.NEXT,0):getStateData():getOutput(Transition.NEXT,0)
  Probe:enterAndAssert(root:getStateData():getOutput(Transition.DIALOG_AWNSER,index),native,result)
end
enter(firstGraph,0,0)
native.boundary.capacity=0
enter(firstGraph,1,1)
assert(_questStatus(a,"delivery")=="active" and alice:getCredits()==85)
native.boundary.capacity=100
enter(firstGraph,1,0); enter(firstGraph,1,0); enter(secondGraph,1,0)
assert(alice:getCredits()==105 and alice:getInventory():getOverallQuantity(424)==7,"native graph replay/reopening must not repeat completion")
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}

/** Faults surround real JDBC/native calls; they are not actual process crashes. */
export function questRewardFaultScript(): string {
  const { source } = questSource(false,false);
  return source + `
local cases={
 {point="inventory_pending",when="before",status="failed",quantity=0,credit=0},
 {point="inventory_pending",when="after",status="reconciliation_required",quantity=0,credit=0},
 {point="inventory_confirmed",when="before",status="reconciliation_required",quantity=2,credit=0},
 {point="inventory_confirmed",when="after",status="reconciliation_required",quantity=2,credit=0},
 {point="credits_pending",when="before",status="reconciliation_required",quantity=2,credit=0},
 {point="credits_pending",when="after",status="reconciliation_required",quantity=2,credit=0},
 {point="inventory",when="before",status="reconciliation_required",quantity=0,credit=0},
 {point="inventory",when="after",status="reconciliation_required",quantity=2,credit=0},
 {point="credits",when="before",status="reconciliation_required",quantity=2,credit=0},
 {point="credits",when="after",status="reconciliation_required",quantity=2,credit=20},
 {point="finish",when="before",status="reconciliation_required",quantity=2,credit=20},
 {point="finish",when="after",status="committed",quantity=2,credit=20},
 {point="delivery_noop",status="reconciliation_required",quantity=0,credit=0},
 {point="bad_result",status="reconciliation_required",quantity=2,credit=0},
 {point="false_full",status="reconciliation_required",quantity=2,credit=0},
 {point="credit_noop",status="reconciliation_required",quantity=2,credit=0},
 {point="balance_invalid",status="failed",quantity=0,credit=0},
 {point="balance_race",status="reconciliation_required",quantity=2,credit=1},
 {point="inventory_missing",status="absent",quantity=0,credit=0},
 {point="notification",status="reconciliation_required",quantity=2,credit=0},
 {point="flag",when="before",status="reconciliation_required",quantity=2,credit=20},
 {point="flag",when="after",status="reconciliation_required",quantity=2,credit=20},
 {point="rep_race",status="reconciliation_required",quantity=2,credit=20},
 {point="native_save_pending",when="before",status="reconciliation_required",quantity=2,credit=20},
 {point="native_save_pending",when="after",status="reconciliation_required",quantity=2,credit=20},
 {point="native_save_confirmed",when="before",status="reconciliation_required",quantity=2,credit=20},
 {point="native_save_confirmed",when="after",status="reconciliation_required",quantity=2,credit=20},
 {point="native_write_error",status="reconciliation_required",quantity=2,credit=20},
}

local completed=0
for index,case in ipairs(cases) do
 local dialog=luajava.newInstance("NativeEconomyFixture$FixtureDialog","QuestFault_"..index)
 local entity=dialog:getEntity(); entity:setCredits(100)
 entity:getState():getController():writeEntity(entity,true)
 local player=_playerKey(dialog)
 _questChange(dialog,"start","fault","start",1)
 local function reward(receiver,id)
   return _questReward(receiver,id,"fault","reward",true,20,424,2,"guild",3,"paid",true)
 end
 local fired,reads,repReads=false,0,0
 local function interrupt(point,when)
   if case.point==point and case.when==when then fired=true; error("INJECTED_"..point.."_"..when,0) end
 end
 local stage,finish,flag,rep=_effectStage,_effectFinish,_flagSet,_repGet
 _effectStage=function(handle,expected,phase,evidence,callback)
   interrupt(phase,"before")
   local value=stage(handle,expected,phase,evidence,callback)
   interrupt(phase,"after"); return value
 end
 _effectFinish=function(handle,expected,status,evidence,callback)
   if status=="committed" then interrupt("finish","before") end
   finish(handle,expected,status,evidence,callback)
   if status=="committed" then interrupt("finish","after") end
 end
 _flagSet=function(p,k,v)
   interrupt("flag","before"); flag(p,k,v); interrupt("flag","after")
 end
 _repGet=function(p,n)
   repReads=repReads+1
   if case.point=="rep_race" and repReads==2 then fired=true; _repSet(p,n,1) end
   return rep(p,n)
 end
 local proxyEntity={
   getName=function() return entity:getName() end,
   getUniqueIdentifier=function() return entity:getUniqueIdentifier() end,
   getInventory=function()
     if case.point=="inventory_missing" then fired=true; return nil end
     return entity:getInventory()
   end,
   getCredits=function()
     reads=reads+1
     if case.point=="balance_invalid" then fired=true; return -1 end
     if case.point=="balance_race" and reads==2 then fired=true; entity:setCredits(101) end
     return entity:getCredits()
   end,
   setCredits=function(self,value)
     interrupt("credits","before")
     if case.point=="credit_noop" then fired=true; return end
     entity:setCredits(value); interrupt("credits","after")
   end,
 }
 local proxy={getEntity=function() return proxyEntity end,giveType=function(self,typeId,count)
   interrupt("inventory","before")
   if case.point=="delivery_noop" then fired=true; return 0 end
   if case.point=="notification" then fired=true; dialog.boundary.failNotification=true end
   local value=dialog:giveType(typeId,count)
   if case.point=="bad_result" then fired=true; return 17 end
   if case.point=="false_full" then fired=true; return -1 end
   interrupt("inventory","after"); return value
 end}
 local savePlan,saveNative=_effectSavePlan,_effectSaveNative
 _effectSavePlan=function(subject,inventory) return savePlan(subject==proxyEntity and entity or subject,inventory) end
 local temp=luajava.newInstance("java.io.File",luajava.bindClass("org.schema.game.server.data.GameServerState").ENTITY_DATABASE_PATH.."/tmp")
 _effectSaveNative=function(plan)
   if case.point=="native_write_error" then fired=true; assert(temp:delete() and temp:createNewFile()) end
   return saveNative(plan)
 end
 local ok,err=pcall(reward,proxy,"claim")
 _effectSavePlan,_effectSaveNative=savePlan,saveNative
 if case.point=="native_write_error" then
   assert(tostring(err):find("FileNotFoundException",1,true),tostring(err))
   assert(temp:delete() and temp:mkdir())
   dialog:assertSaved(100,0)
 end
 _effectStage,_effectFinish,_flagSet,_repGet=stage,finish,flag,rep
 dialog.boundary.failNotification=false
 assert(fired and not ok,"quest fault not exercised: "..index.."; "..tostring(err))
 local status=_dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id LIKE 'quest:%'",player) or "absent"
 assert(status==case.status,"wrong quest durable outcome: "..index.."; "..status)
 assert(entity:getCredits()==100+case.credit and entity:getInventory():getOverallQuantity(424)==case.quantity,"wrong quest fault native effects: "..index)
 local committed=status=="committed"
 assert(_questStatus(player,"fault")==(committed and "complete" or "active"),"quest completion must follow confirmed effects: "..index)
 assert(_repGet(player,"guild")== (committed and 3 or 0) and _flagGet(player,"paid")==committed,"quest SQL effects must commit together: "..index)
 assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==(status=="reconciliation_required" and 1 or 0))
 if status=="reconciliation_required" then
   assert(not pcall(reward,dialog,"claim") and not pcall(reward,dialog,"fresh_dialog"),"ambiguous quest reward must not replay")
   assert(not pcall(_questChange,dialog,"restart","fault","start",1),"unresolved player lock must block another quest mutation")
   assert(entity:getCredits()==100+case.credit and entity:getInventory():getOverallQuantity(424)==case.quantity,"quest replay changed native effects")
 else
   assert(reward(dialog,"claim")==0 and reward(dialog,"reopen")==0)
   assert(entity:getCredits()==120 and entity:getInventory():getOverallQuantity(424)==2 and _repGet(player,"guild")==3 and _flagGet(player,"paid"),"quest retry or committed replay duplicated an effect")
 end
 completed=completed+1
end
assert(completed==28,"incomplete quest fault matrix")
assert(_dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SESSIONS")==1)
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}

/** Real SQL preflight preservation and native numeric/identity boundaries. */
export function questGuardScript(): string {
  const { source } = questSource(false,false);
  return source + `
local function refuses(callback,diagnostic)
 local ok,err=pcall(callback)
 assert(not ok and tostring(err):find(diagnostic,1,true),"Expected quest guard: "..diagnostic.."; "..tostring(err))
end
local player=_playerKey(native)
local function reward(credits,item,count,npc,rep,flag,value)
 return _questReward(native,"guard","delivery","guard",false,credits,item,count,npc,rep,flag,value)
end
refuses(function() reward(0,0,0,"",0,"",true) end,"QUEST_INSTANCE_REQUIRED")
_questSet(player,"legacy","active",3)
refuses(function() _questChange(native,"legacy","legacy","start",0) end,"QUEST_INSTANCE_RECONCILIATION_REQUIRED")
assert(_questStatus(player,"legacy")=="active" and _questStep(player,"legacy")==3,"legacy progress must be preserved")
_questChange(native,"start","delivery","start",0)
for _,bad in ipairs({false,"1",-1,0.5,0/0,math.huge,9007199254740992}) do
 refuses(function() reward(bad,0,0,"",0,"",true) end,"QUEST_NUMBER_RANGE")
end
refuses(function() reward(nil,0,0,"",0,"",true) end,"QUEST_NUMBER_RANGE")
refuses(function() reward(0,32768,1,"",0,"",true) end,"QUEST_NUMBER_RANGE")
refuses(function() reward(0,424,2147483648,"",0,"",true) end,"QUEST_NUMBER_RANGE")
refuses(function() reward(0,0,1,"",0,"",true) end,"INCOMPLETE_QUEST_ITEM_REWARD")
refuses(function() reward(0,424,0,"",0,"",true) end,"INCOMPLETE_QUEST_ITEM_REWARD")
refuses(function() reward(0,0,0,"",0,"",nil) end,"INVALID_QUEST_BOOLEAN")
refuses(function() _questReward(native,"guard","delivery","guard",nil,0,0,0,"",0,"",true) end,"INVALID_QUEST_BOOLEAN")
for _,npc in ipairs({false,string.rep("x",256),""}) do
 refuses(function() reward(0,0,0,npc,1,"",true) end,"INVALID_QUEST_REPUTATION")
end
refuses(function() reward(0,0,0,"",0,false,true) end,"INVALID_QUEST_FLAG")
refuses(function() reward(0,0,0,"",0,string.rep("x",251),true) end,"INVALID_PERSISTENCE_KEY")
refuses(function() reward(0,425,1,"",0,"",true) end,"QUEST_ITEM_UNAVAILABLE")
refuses(function() _questChange(native,"bad","delivery","unknown",0) end,"INVALID_QUEST_ACTION")
assert(reward(0,0,0,"",0,"",false)==0,"zero reward must not call native delivery or credit mutation")
assert(reward(0,0,0,"",0,"",false)==0)
refuses(function() reward(1,0,0,"",0,"",false) end,"EFFECT_OPERATION_CONFLICT")
refuses(function() _questReward(native,"guard","other","guard",false,0,0,0,"",0,"",false) end,"QUEST_INVOCATION_CONFLICT")
native:getEntity():setCredits(9007199254740991)
assert(_questReward(native,"overflow","delivery","overflow",false,1,0,0,"",0,"",false)==1)
assert(native:getEntity():getCredits()==9007199254740991 and _questStatus(player,"delivery")=="active")
native:getEntity():setCredits(0)
_repSet(player,"guild",2147483647)
assert(_questReward(native,"rep_max","delivery","rep_max",false,0,0,0,"guild",1,"",true)==1)
_repSet(player,"guild",-2147483648)
assert(_questReward(native,"rep_min","delivery","rep_min",false,0,0,0,"guild",-1,"",true)==1)
assert(_questReward(native,"rep_ok","delivery","rep_ok",false,0,0,0,"guild",2147483647,"false_flag",false)==0)
assert(_repGet(player,"guild")==-1 and not _flagGet(player,"false_flag"))
_questChange(native,"fail","delivery","fail",0)
refuses(function() _questReward(native,"failed","delivery","failed",false,0,0,0,"",0,"",true) end,"QUEST_NOT_ACTIVE")
local large=luajava.newInstance("NativeEconomyFixture$FixtureDialog","QuestLargeInventory")
large.boundary.capacity=10000000000
large:getEntity():setCredits(0)
_questChange(large,"start","large","start",2147483647)
assert(large:giveType(424,2147483647)==0)
assert(_questReward(large,"overflow","large","item",true,0,424,1,"",0,"",true)==1)
assert(large:getEntity():getInventory():getOverallQuantity(424)==2147483647)
-- Corrupt/unknown identity stores must fail before reconstructing missing tables.
local function initialize()
${emitQuestStore()}
end
local function exists(name) return _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=? AND TABLE_NAME=?",_dbSchema,name) end
local function schema(index)
 _dbExec('CREATE SCHEMA "QUEST_GUARD_'..index..'" AUTHORIZATION DBA')
 _dbSchema="QUEST_GUARD_"..index
end
schema(1)
initialize(); initialize()
_dbExec("UPDATE npc_quest_contract SET version=99")
refuses(initialize,"UNSUPPORTED_QUEST_CONTRACT")
assert(_dbGet("SELECT version FROM npc_quest_contract")==99)
_dbExec("DELETE FROM npc_quest_contract")
refuses(initialize,"UNSUPPORTED_QUEST_CONTRACT")
_dbExec("INSERT INTO npc_quest_contract VALUES(1,1)"); _dbExec("INSERT INTO npc_quest_contract VALUES(2,1)")
refuses(initialize,"UNSUPPORTED_QUEST_CONTRACT")
for index,tableName in ipairs({"NPC_QUEST_INSTANCES","NPC_QUEST_INVOCATIONS","NPC_QUESTS"}) do
 schema(index+1); initialize()
 _dbExec('DROP TABLE "'..tableName..'"')
 refuses(initialize,"INCOMPLETE_QUEST_CONTRACT")
 assert(exists(tableName)==0,"missing quest evidence must not be reconstructed")
end
schema(5)
_dbExec("CREATE TABLE npc_quest_instances(sentinel INTEGER)")
_dbExec("INSERT INTO npc_quest_instances VALUES(73)")
refuses(initialize,"UNVERSIONED_QUEST_CONTRACT")
assert(exists("NPC_QUEST_CONTRACT")==0 and _dbGet("SELECT sentinel FROM npc_quest_instances")==73)
schema(6)
local exec=_dbExec
_dbExec=function(sql,...)
 local value=exec(sql,...)
 if sql:find("MERGE INTO npc_quest_contract",1,true) then exec("UPDATE npc_quest_contract SET version=77") end
 return value
end
refuses(initialize,"UNSUPPORTED_QUEST_CONTRACT")
_dbExec=exec
assert(_dbGet("SELECT version FROM npc_quest_contract")==77)
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}
