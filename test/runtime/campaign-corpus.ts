/** First-party multi-NPC recipe over installed native player/inventory/save and real HSQLDB. */
import assert from 'node:assert/strict';
import { compileProjectDialogue } from '../../src/project/NpcProject.js';
import { luaStringLiteral } from '../../src/emitter/LuaText.js';
import { campaignProjectFixture } from '../campaign-fixtures.js';
import { compileDialoguePersistentRead } from '../../src/core/DialoguePersistentReads.js';
import { createServiceModule } from '../../src/project/ServiceModule.js';

/** The independent installed-API fixture owns block 424; this is not a copied game catalog. */
export function campaignNativeScript(fault: string): string {
  const project = campaignProjectFixture();
  project.semantics.quests[0].definition.objectives[0].typeId = 424;
  project.semantics.quests[0].definition.cooldownMs = 0;
  const reward = project.semantics.quests[0].definition.rewards[0];
  reward.typeId = 424; reward.count = 2; reward.reputationNpcRef = 'trader'; reward.reputationDelta = 3;
  if (fault === 'services') {
    for (const [service, npcRef, transition] of [['delivery', 'trader', 'handover'], ['reward-claim', 'commander', 'claim-reward']] as const) {
      const module = createServiceModule({ id: 'module-' + service, name: 'Native service fixture', version: '1.0.0', service,
        keyScope: 'none', bindings: { questId: { parameter: 'quest' }, transitionId: { parameter: 'transition' } } });
      project.semantics.modules.push(structuredClone(module));
      const instanceRef = 'instance-' + service;
      project.semantics.moduleInstances.push({ id: instanceRef, name: 'Native instance fixture', moduleRef: module.id, version: module.version,
        npcRef, namespaceRef: 'ns-' + npcRef, parameters: { quest: 'delivery-quest', transition } });
      project.semantics.nodes.find(node => node.id === 'root-' + npcRef)!.entry = { serviceInstanceRef: instanceRef };
    }
  }
  if (fault === 'guards') {
    const rules = project.semantics.quests[0].definition;
    rules.objectives[0].kind = 'hold-items';
    rules.objectives.push({ id: 'credit-reserve', name: 'Reserve', kind: 'credits', stageRef: 'delivery', amount: 100 });
    rules.transitions.find(t => t.id === 'handover').objectiveRefs.push('credit-reserve');
    rules.objectives.push({ id: 'position-objective', name: 'NPC position', kind: 'at-block', stageRef: 'delivery', x: 1, y: 2, z: 3 });
    rules.transitions.push({ id: 'check-position', name: 'Check position', kind: 'advance', npcRefs: ['trader'],
      fromStageRef: 'delivery', toStageRef: 'claim', objectiveRefs: ['position-objective'], rewardRef: null });
  }
  const sources = ['recruiter', 'trader', 'commander'].map(npc => {
    const result = compileProjectDialogue(project, 'dialogue-' + npc);
    assert.deepEqual(result.diagnostics, []); assert.ok(result.lua);
    return result.lua.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "campaign_native_' + fault + '" end}}')
      + '\nlocal function reputation(dialogObject) return ' + compileDialoguePersistentRead({ kind: 'reputation', npcId: 'trader' }).lua + ' end'
      + '\nreturn {create=create,attach=_campaignAttach,run=campaignTransitionHook,read=_campaignRead,status=_campaignStatus,rule=_campaignRules["delivery-quest"],get=_dbGet,exec=_dbExec,key=_playerKey,reputation=reputation}';
  });
  return `
local fault = ${luaStringLiteral(fault)}
local recruiterSource,traderSource,commanderSource = ${sources.map(luaStringLiteral).join(',')}
local function open(source) return load(source)() end
local recruiter,trader,commander = open(recruiterSource),open(traderSource),open(commanderSource)
local alice,bob = native:getEntity(),nativeOther:getEntity()
alice:setCredits(100); bob:setCredits(70)
assert(native:giveType(424,3)==0 and nativeOther:giveType(424,3)==0)
local directory = tostring(luajava.bindClass("java.lang.System"):getProperty("user.dir")) .. "/campaign-owned-player-save-" .. fault
native:saveCheckpoint(directory); nativeOther:saveCheckpoint(directory)
local a,b = recruiter.key(native),recruiter.key(nativeOther)
local function run(owner,dialog,session,transition) return owner.run(dialog,session,"delivery-quest",transition) end
local function refuses(callback,diagnostic)
  local ok,err=pcall(callback)
  assert(not ok and tostring(err):find(diagnostic,1,true),"Expected campaign error: " .. diagnostic .. "; " .. tostring(err))
end
local function serviceEntry(owner,dialog)
  local bindings=luajava.newInstance("javax.script.SimpleBindings")
  for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
  local graph=owner.create(dialog,bindings)
  local Transition=luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
  return graph:getFromState():getStateData():getOutput(Transition.NEXT,0):getStateData():getOutput(Transition.NEXT,0)
end
if fault=="guards" then
  local early=trader.attach(native,"trader")
  assert(run(trader,native,early,"handover")==1 and trader.status(a,"delivery-quest")=="none")
  local session=recruiter.attach(native,"recruiter")
  refuses(function() run(recruiter,nativeOther,session,"accept") end,"CAMPAIGN_INVOCATION_PLAYER_CONFLICT")
  refuses(function() run(recruiter,native,session,"handover") end,"CAMPAIGN_ACTOR_NOT_AUTHORIZED")
  refuses(function() run(recruiter,native,session,"missing") end,"CAMPAIGN_ACTOR_NOT_AUTHORIZED")
  assert(run(recruiter,native,session,"accept")==0)
  assert(run(recruiter,native,recruiter.attach(native,"recruiter"),"accept")==1)
  local premature=commander.attach(native,"commander")
  assert(run(commander,native,premature,"claim-reward")==1)
  assert(alice:getCredits()==100 and alice:getInventory():getOverallQuantity(424)==3)
  local delivery=trader.attach(native,"trader")
  assert(native:getConverationPartner()==nil,"this boundary deliberately has no valid positioned NPC")
  assert(run(trader,native,delivery,"check-position")==1 and trader.read(a,trader.rule).stage=="delivery")
  local mutantSource,changed=traderSource:gsub("not _campaignAtBlock%(dialogObject,objective%)","not dialogObject:isAtBlock(objective.x,objective.y,objective.z)",1)
  assert(changed==1,"position mutation must alter exactly the generated objective guard")
  local mutant=open(mutantSource)
  refuses(function() run(mutant,native,delivery,"check-position") end,"CAMPAIGN_EFFECT_FAILED")
  assert(trader.read(a,trader.rule).stage=="delivery" and alice:getInventory():getOverallQuantity(424)==3 and alice:getCredits()==100)
  alice:setCredits(99)
  assert(run(trader,native,delivery,"handover")==1 and trader.read(a,trader.rule).stage=="delivery")
  assert(trader.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",a)==0)
  alice:setCredits(100)
  assert(run(trader,native,delivery,"handover")==0 and alice:getInventory():getOverallQuantity(424)==3)
  assert(run(trader,native,delivery,"handover")==0 and alice:getInventory():getOverallQuantity(424)==3)
  assert(run(recruiter,native,recruiter.attach(native,"recruiter"),"abandon")==1)
  assert(run(commander,native,premature,"claim-reward")==0)
  assert(run(commander,native,premature,"claim-reward")==0)
  native:assertSaved(125,5)
  assert(run(trader,native,trader.attach(native,"trader"),"fail")==1)
  local repeatStart=recruiter.attach(native,"recruiter")
  assert(run(recruiter,native,repeatStart,"accept")==0)
  assert(run(recruiter,native,repeatStart,"abandon")==0 and recruiter.status(a,"delivery-quest")=="abandoned")
  assert(run(recruiter,native,repeatStart,"abandon")==0 and alice:getCredits()==125)
  assert(run(recruiter,native,recruiter.attach(native,"recruiter"),"abandon")==1)
  assert(bob:getCredits()==70 and bob:getInventory():getOverallQuantity(424)==3 and recruiter.status(b,"delivery-quest")=="none")
  recruiter.exec("SHUTDOWN")
  return "ECONOMY_ASSERTIONS_COMPLETE"
end
if fault=="construction" then
  local function construct(dialog)
    local bindings=luajava.newInstance("javax.script.SimpleBindings")
    for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
    local graph=recruiter.create(dialog,bindings)
    local Transition=luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
    local start=graph:getFromState():getStateData():getOutput(Transition.NEXT,0)
    return start:getStateData():getOutput(Transition.NEXT,0)
  end
  local aliceEntry,bobEntry=construct(native),construct(nativeOther)
  local Probe=luajava.bindClass("GeneratedLuaTextFixture")
  Probe:assertIndependentHooks(aliceEntry,bobEntry)
  Probe:enterAndAssert(aliceEntry,native,0)
  assert(recruiter.status(a,"delivery-quest")=="active" and recruiter.status(b,"delivery-quest")=="none")
  Probe:enterAndAssert(bobEntry,nativeOther,0)
  assert(recruiter.status(b,"delivery-quest")=="active")
  local first=recruiter.read(a,recruiter.rule).instance
  Probe:enterAndAssert(aliceEntry,native,0)
  assert(recruiter.read(a,recruiter.rule).instance==first)
  assert(first~=recruiter.read(b,recruiter.rule).instance)
  recruiter.exec("SHUTDOWN")
  return "ECONOMY_ASSERTIONS_COMPLETE"
end
local untouched = recruiter.attach(native,"recruiter")
local oldTrader = trader.attach(native,"trader")
local accepted = recruiter.attach(native,"recruiter")
assert(run(recruiter,native,accepted,"accept")==0)
local first = recruiter.read(a,recruiter.rule).instance
assert(run(recruiter,native,accepted,"accept")==0 and recruiter.read(a,recruiter.rule).instance==first)
assert(run(trader,native,oldTrader,"handover")==1,"an unopened old callback cannot attach itself to a later occurrence")
assert(recruiter.status(b,"delivery-quest")=="none" and bob:getCredits()==70 and bob:getInventory():getOverallQuantity(424)==3)
local delivery = trader.attach(native,"trader")
if fault=="notification" then native.boundary.failNotification=true end
if fault=="notification" then
  refuses(function() run(trader,native,delivery,"handover") end,"CAMPAIGN_EFFECT_FAILED")
  assert(alice:getInventory():getOverallQuantity(424)==0 and trader.read(a,trader.rule).stage=="delivery")
  refuses(function() run(trader,native,delivery,"handover") end,"reconciliation_required")
  assert(trader.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",a)==1)
  assert(bob:getInventory():getOverallQuantity(424)==3)
else
  if fault=="services" then
    local probe=luajava.bindClass("GeneratedLuaTextFixture")
    local first,second=serviceEntry(trader,native),serviceEntry(trader,nativeOther)
    probe:assertIndependentHooks(first,second)
    probe:enterAndAssert(first,native,0)
    probe:enterAndAssert(first,native,0)
    probe:enterAndAssert(second,nativeOther,1)
    assert(alice:getInventory():getOverallQuantity(424)==0 and bob:getInventory():getOverallQuantity(424)==3)
  end
  assert(run(trader,native,delivery,"handover")==0)
  assert(run(trader,native,delivery,"handover")==0 and alice:getInventory():getOverallQuantity(424)==0)
  assert(trader.read(a,trader.rule).stage=="claim" and trader.read(a,trader.rule).revision==1)
  local claimed = commander.attach(native,"commander")
  native.boundary.capacity=0
  local rewardEntry
  if fault=="services" then
    rewardEntry=serviceEntry(commander,native)
    local probe=luajava.bindClass("GeneratedLuaTextFixture")
    probe:assertIndependentHooks(rewardEntry,serviceEntry(commander,nativeOther))
    probe:enterAndAssert(rewardEntry,native,1)
  end
  assert(run(commander,native,claimed,"claim-reward")==1,"full reward inventory is a confirmed unchanged refusal")
  assert(alice:getCredits()==100 and commander.status(a,"delivery-quest")=="active")
  native.boundary.capacity=100
  if fault=="services" then
    local probe=luajava.bindClass("GeneratedLuaTextFixture")
    probe:enterAndAssert(rewardEntry,native,0)
    probe:enterAndAssert(rewardEntry,native,0)
  end
  assert(run(commander,native,claimed,"claim-reward")==0)
  assert(run(commander,native,claimed,"claim-reward")==0)
  native:assertSaved(125,2)
  assert(commander.status(a,"delivery-quest")=="complete")
  assert(commander.reputation(native)==3 and commander.reputation(nativeOther)==0,"existing typed reputation reads must observe the same stable NPC definition")
  assert(commander.get("SELECT COUNT(*) FROM npc_reputation WHERE player=?",b)==0)
  assert(run(recruiter,native,untouched,"accept")==1,"an old unexecuted start cannot begin a repeat occurrence")
  local bobStart=recruiter.attach(nativeOther,"recruiter")
  assert(run(recruiter,nativeOther,bobStart,"accept")==0)
  local bobDelivery=trader.attach(nativeOther,"trader")
  assert(run(trader,nativeOther,bobDelivery,"handover")==0)
  local bobReward=commander.attach(nativeOther,"commander")
  assert(run(commander,nativeOther,bobReward,"claim-reward")==0)
  nativeOther:assertSaved(95,2); native:assertSaved(125,2)
  commander.exec("SHUTDOWN")
  recruiter,trader,commander=open(recruiterSource),open(traderSource),open(commanderSource)
  native:loadCheckpoint(directory); nativeOther:loadCheckpoint(directory)
  assert(alice:getCredits()==125 and bob:getCredits()==95)
  assert(commander.status(a,"delivery-quest")=="complete" and commander.status(b,"delivery-quest")=="complete")
  assert(run(commander,native,claimed,"claim-reward")==0,"a saved reward receipt must survive HSQLDB reopen")
  local repeatStart=recruiter.attach(native,"recruiter")
  assert(run(recruiter,native,repeatStart,"accept")==0)
  assert(recruiter.read(a,recruiter.rule).instance~=first and recruiter.status(a,"delivery-quest")=="active")
  assert(run(commander,native,claimed,"claim-reward")==0 and alice:getCredits()==125 and alice:getInventory():getOverallQuantity(424)==2)
  assert(run(trader,native,delivery,"handover")==0,"old committed delivery confirms its own receipt without touching the new occurrence")
  assert(recruiter.read(a,recruiter.rule).stage=="delivery")
  assert(run(recruiter,native,repeatStart,"abandon")==0 and recruiter.status(a,"delivery-quest")=="abandoned")
  assert(run(recruiter,native,repeatStart,"abandon")==0 and alice:getCredits()==125)
  local failedStart=recruiter.attach(native,"recruiter")
  assert(run(recruiter,native,failedStart,"accept")==0)
  local failed=trader.attach(native,"trader")
  assert(run(trader,native,failed,"fail")==0 and trader.status(a,"delivery-quest")=="failed")
  assert(run(trader,native,failed,"fail")==0 and alice:getCredits()==125)
end
commander.exec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}
