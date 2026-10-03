/** Original generated-Lua recipes: real inventory/files/JDBC, explicit clock/network boundaries. */
import assert from 'node:assert/strict';
import { campaignProjectFixture } from '../campaign-fixtures.js';
import { compileProjectDialogue } from '../../src/project/NpcProject.js';
import { luaStringLiteral as literal } from '../../src/emitter/LuaText.js';

type Fixture = ReturnType<typeof campaignProjectFixture>;

/** All economic steps deliberately use the same item to detect wrong readbacks/aggregation. */
function economicProject(): Fixture {
  const project = campaignProjectFixture(), rules = project.semantics.quests[0].definition;
  rules.cooldownMs = 0;
  rules.objectives[0].typeId = 424; rules.objectives[0].count = 2;
  rules.objectives.push({ id: 'second-delivery', name: 'Second delivery', kind: 'deliver-items', stageRef: 'delivery', typeId: 424, count: 1 },
    { id: 'held-reserve', name: 'Held reserve', kind: 'hold-items', stageRef: 'delivery', typeId: 424, count: 5 },
    { id: 'credit-reserve', name: 'Credit reserve', kind: 'credits', stageRef: 'delivery', amount: 50 });
  const reward = rules.rewards[0];
  reward.typeId = 424; reward.count = 2; reward.reputationNpcRef = 'trader'; reward.reputationDelta = 3;
  rules.rewards.push({ ...reward, id: 'exchange-bonus', name: 'Exchange reward' });
  rules.transitions.push({ id: 'exchange', name: 'Exchange', kind: 'complete', npcRefs: ['trader', 'commander'],
    fromStageRef: 'delivery', toStageRef: null, objectiveRefs: ['deliver-ore', 'second-delivery', 'held-reserve', 'credit-reserve'], rewardRef: 'exchange-bonus' });
  return project;
}

function modules(project: Fixture, world: string, controlledClock: boolean): string {
  const sources = ['recruiter', 'trader', 'commander'].map(npc => {
    const compiled = compileProjectDialogue(project, 'dialogue-' + npc);
    assert.deepEqual(compiled.diagnostics, []); assert.ok(compiled.lua);
    let source = compiled.lua.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")',
      '{WORLD={getCurrentState=function() return ' + literal(world) + ' end}}');
    if (controlledClock) {
      const expression = 'luajava.bindClass("java.lang.System"):currentTimeMillis()';
      assert.ok(source.includes(expression)); source = 'local _fixtureClock=1000\n' + source.replace(expression, '_fixtureClock');
    }
    return source + `
local observe=function() end
local claim,stage,finish,exec,save=_effectClaim,_effectStage,_effectFinish,_dbExec,_effectSaveNative
_effectClaim=function(...) local handle=claim(...); observe("prepared",handle); return handle end
_effectStage=function(handle,expected,phase,evidence,callback)
  local result=stage(handle,expected,phase,evidence,callback); observe(phase,handle,evidence); return result
end
_effectFinish=function(handle,...) finish(handle,...); observe("committed",handle) end
_dbExec=function(sql,...)
  local result=exec(sql,...)
  if sql:find("UPDATE npc_effect_operations SET status=?",1,true)==1 and (...)=="committed" then observe("finish_uncommitted") end
  return result
end
_effectSaveNative=function(plan) local result=save(plan); observe("native_save_applied"); return result end
return {attach=_campaignAttach,run=_campaignTransition,read=_campaignRead,status=_campaignStatus,
  rule=_campaignRules["delivery-quest"],rules=_campaignRules,get=_dbGet,exec=_dbExec,key=_playerKey,
  arm=function(callback) observe=callback end,observe=function(...) observe(...) end,
  clock=function(value) _fixtureClock=value end,
  nativePlan=function() local plan=_effectSavePlan
    _effectSavePlan=function(entity,inventory) return plan(native:getEntity(),native:getEntity():getInventory()) end
  end}
`;
  });
  return `local recruiterSource,traderSource,commanderSource=${sources.map(literal).join(',')}
local function open(source) return assert(load(source))() end
local recruiter,trader,commander=open(recruiterSource),open(traderSource),open(commanderSource)
local function run(owner,dialog,session,transition) return owner.run(dialog,session,"delivery-quest",transition) end
local function quantity(dialog) return dialog:getEntity():getInventory():getOverallQuantity(424) end
local function balance(dialog) return dialog:getEntity():getCredits() end
local function rejection(callback,diagnostic)
  local ok,err=pcall(callback)
  assert(not ok and tostring(err):find(diagnostic,1,true),"Expected " .. diagnostic .. "; " .. tostring(err))
end
local directory=tostring(luajava.bindClass("java.lang.System"):getProperty("user.dir")) .. "/owned-${world}"
`;
}

/** Real partner geometry and fail-closed context guards; no isAtBlock stub. */
export function campaignPositionScript(): string {
  const project = economicProject(), rules = project.semantics.quests[0].definition;
  rules.objectives.push({ id: 'native-position', name: 'Native partner position', kind: 'at-block',
    stageRef: 'delivery', x: 18, y: 19, z: 12 });
  rules.transitions.push({ id: 'check-position', name: 'Check partner position', kind: 'advance',
    npcRefs: ['trader'], fromStageRef: 'delivery', toStageRef: 'claim', objectiveRefs: ['native-position'], rewardRef: null });
  return modules(project, 'campaign_position', false) + `
local Class=luajava.bindClass("java.lang.Class")
local Fixture=luajava.bindClass("NativePlayerSaveFixture")
local function class(name) return Class:forName(name) end
local function allocate(name) return Fixture:allocate(class(name)) end
local function field(name,target,key,value) Fixture:field(class(name),target,key,value) end
local transformable="org.schema.game.common.data.world.SimpleTransformableSendableObject"
local aiPlayer="org.schema.game.common.data.creature.AIPlayer"
local aiCreature="org.schema.game.common.data.creature.AICreature"
local dialogClass="org.schema.game.common.data.player.dialog.AICreatureDialogAI"
local function transform(entity)
  local remote=allocate(transformable .. "$1")
  local physics=luajava.newInstance("org.schema.schine.network.objects.container.PhysicsDataContainer")
  field("org.schema.game.common.controller.RemoteTransformable",remote,"physicsDataContainer",physics)
  field(transformable,entity,"remoteTransformable",remote)
  local value=physics:getCurrentPhysicsTransform(); value:setIdentity(); return value
end
assert(luajava.bindClass("org.schema.game.common.data.world.Segment").HALF_DIM==16,"independent block origin contract")
local creature=allocate("org.schema.game.common.data.creature.AICharacter")
local partner=allocate("org.schema.game.common.data.creature.AICharacterPlayer")
local ship=allocate("org.schema.game.common.controller.Ship")
field(aiPlayer,partner,"creature",creature); field(aiCreature,creature,"affinity",ship)
local body,affinity=transform(creature),transform(ship)
affinity.origin:set(100,-20,7); body.origin:set(102,-17,3)
local calls=0
local function proxy(dialog)
  return {getEntity=function() return dialog:getEntity() end,
    getConverationPartner=function() return dialog:getConverationPartner() end,
    isAtBlock=function(_,x,y,z) calls=calls+1; return dialog:isAtBlock(x,y,z) end}
end
local function begin(name)
  local dialog=luajava.newInstance("NativeEconomyFixture$FixtureDialog","Position_" .. name)
  dialog:getEntity():setCredits(100); assert(dialog:giveType(424,5)==0); dialog:saveCheckpoint(directory)
  assert(run(recruiter,dialog,recruiter.attach(dialog,"recruiter"),"accept")==0)
  return dialog,recruiter.key(dialog)
end
for _,mode in ipairs({"translation","rotation","rounded_below","rounded_above"}) do
  affinity:setIdentity(); affinity.origin:set(100,-20,7); body:setIdentity(); body.origin:set(102,-17,3)
  if mode=="rotation" then
    -- Exact +90 degree basis, independent of the engine coordinate helper.
    affinity.basis:set(luajava.newInstance("javax.vecmath.Matrix3f",0,-1,0,1,0,0,0,0,1)); body.origin:set(97,-18,3)
    assert(affinity.basis:getElement(0,1)==-1 and affinity.basis:getElement(1,0)==1 and affinity.basis:getElement(2,2)==1)
  elseif mode=="rounded_below" then body.origin:set(102.49,-17,3)
  elseif mode=="rounded_above" then body.origin:set(102.51,-17,3) end
  local dialog,player=begin(mode); field(dialogClass,dialog,"converationPartner",partner)
  local observed=proxy(dialog); local session=trader.attach(observed,"trader"); local before=calls
  if mode=="rounded_above" then
    assert(run(trader,observed,session,"check-position")==1,"rounded threshold must refuse adjacent block")
    assert(trader.read(player,trader.rule).revision==0 and quantity(dialog)==5 and balance(dialog)==100)
    assert(calls==before+1,"native position calls must not be stubbed")
    body.origin:set(102,-17,3); before=calls
  end
  assert(run(trader,observed,session,"check-position")==0 and calls==before+1)
  local state=trader.read(player,trader.rule)
  assert(state.stage=="claim" and state.revision==1 and state.status=="active")
  -- The receipt is inert even after the partner moves to an unrelated block.
  body.origin:set(-1000,-1000,-1000); before=calls
  assert(run(trader,observed,session,"check-position")==0 and calls==before)
  assert(run(commander,dialog,commander.attach(dialog,"commander"),"claim-reward")==0)
  dialog:assertSaved(125,7)
end
for _,mode in ipairs({"no_partner","wrong_partner","no_creature","no_affinity","wrong_affinity"}) do
  local dialog,player=begin(mode); local observed=proxy(dialog)
  field(aiPlayer,partner,"creature",creature); field(aiCreature,creature,"affinity",ship)
  if mode=="wrong_partner" then field(dialogClass,dialog,"converationPartner",dialog:getEntity())
  elseif mode~="no_partner" then
    field(dialogClass,dialog,"converationPartner",partner)
    if mode=="no_creature" then field(aiPlayer,partner,"creature",nil)
    elseif mode=="no_affinity" then field(aiCreature,creature,"affinity",nil)
    else field(aiCreature,creature,"affinity",allocate("org.schema.game.common.data.creature.AICharacter")) end
  end
  local session=trader.attach(observed,"trader"); local before=calls
  assert(run(trader,observed,session,"check-position")==1 and calls==before,"invalid native context must refuse before engine fallback")
  local state=trader.read(player,trader.rule)
  assert(state.status=="active" and state.stage=="delivery" and state.revision==0 and state.closed==nil)
  assert(quantity(dialog)==5 and balance(dialog)==100)
  assert(trader.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==0)
  dialog:assertSaved(100,5)
end
recruiter.exec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}

export function campaignLifecycleScript(mode: 'never' | 'after-complete' | 'after-terminal'): string {
  if (!['never', 'after-complete', 'after-terminal'].includes(mode)) throw new Error('UNKNOWN_CAMPAIGN_MODE');
  const project = economicProject(), rules = project.semantics.quests[0].definition;
  rules.repeatability = mode; rules.cooldownMs = 50;
  return modules(project, 'campaign_lifecycle_' + mode.replaceAll('-', '_'), true) + `
local function clock(value) recruiter.clock(value); trader.clock(value); commander.clock(value) end
for _,terminal in ipairs({"complete","fail","abandon"}) do
  clock(1000)
  local dialog=luajava.newInstance("NativeEconomyFixture$FixtureDialog","Matrix_${mode}_" .. terminal)
  dialog:getEntity():setCredits(100); assert(dialog:giveType(424,5)==0); dialog:saveCheckpoint(directory)
  local player=recruiter.key(dialog)
  local unused=recruiter.attach(dialog,"recruiter")
  local owner=terminal=="abandon" and recruiter or terminal=="fail" and trader or commander
  local actor=terminal=="abandon" and "recruiter" or terminal=="fail" and "trader" or "commander"
  local transition=terminal=="complete" and "claim-reward" or terminal
  assert(run(owner,dialog,owner.attach(dialog,actor),transition)==1,"terminal without an occurrence must refuse")
  local start=recruiter.attach(dialog,"recruiter")
  assert(run(recruiter,dialog,start,"accept")==0 and run(recruiter,dialog,start,"accept")==0)
  local first=recruiter.read(player,recruiter.rule).instance
  assert(run(recruiter,dialog,unused,"accept")==1 and recruiter.read(player,recruiter.rule).revision==0)
  local early=commander.attach(dialog,"commander")
  assert(run(commander,dialog,early,"claim-reward")==1,"wrong stage is unchanged")
  if terminal=="complete" then
    local delivery=trader.attach(dialog,"trader")
    assert(run(trader,dialog,delivery,"handover")==0 and run(trader,dialog,delivery,"handover")==0)
    assert(quantity(dialog)==3 and balance(dialog)==100,"handover only consumes its declared two items")
    assert(run(trader,dialog,trader.attach(dialog,"trader"),"fail")==1)
    assert(run(recruiter,dialog,recruiter.attach(dialog,"recruiter"),"abandon")==1)
  end
  clock(2000)
  local closing=owner.attach(dialog,actor)
  assert(run(owner,dialog,closing,transition)==0 and run(owner,dialog,closing,transition)==0)
  local closed=recruiter.read(player,recruiter.rule)
  assert(closed.instance==first and closed.closed==2000 and closed.stage==nil)
  assert(closed.status==(terminal=="complete" and "complete" or terminal=="fail" and "failed" or "abandoned"))
  local expectedCredits=terminal=="complete" and 125 or 100
  assert(balance(dialog)==expectedCredits and quantity(dialog)==5)
  assert((recruiter.get("SELECT score FROM npc_reputation WHERE player=? AND npc_id='trader'",player) or 0)==(terminal=="complete" and 3 or 0))
  clock(1999); assert(run(recruiter,dialog,recruiter.attach(dialog,"recruiter"),"accept")==1)
  clock(2049); assert(run(recruiter,dialog,recruiter.attach(dialog,"recruiter"),"accept")==1)
  clock(2050)
  local canRepeat=${literal(mode)}=="after-terminal" or ${literal(mode)}=="after-complete" and terminal=="complete"
  local repeatStart=recruiter.attach(dialog,"recruiter")
  assert(run(recruiter,dialog,repeatStart,"accept")== (canRepeat and 0 or 1),"repeat occurrence policy at exact cooldown threshold")
  if canRepeat then
    local nextState=recruiter.read(player,recruiter.rule)
    assert(nextState.instance~=first and nextState.status=="active" and nextState.revision==0)
    assert(run(owner,dialog,closing,transition)==0,"old committed receipt must confirm without closing the new occurrence")
    local replayed=recruiter.read(player,recruiter.rule)
    assert(replayed.instance==nextState.instance and replayed.status=="active" and replayed.stage==nextState.stage and replayed.revision==0 and replayed.closed==nil)
    assert(run(recruiter,dialog,unused,"accept")==1)
    assert(run(recruiter,dialog,start,"accept")==0 and recruiter.read(player,recruiter.rule).instance==nextState.instance)
    assert(balance(dialog)==expectedCredits and quantity(dialog)==5)
  else assert(recruiter.read(player,recruiter.rule).instance==first and recruiter.read(player,recruiter.rule).status==closed.status) end
  assert(recruiter.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==0)
end
recruiter.exec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}

/** Independent objective oracles; no result is obtained from the pure planner. */
export function campaignObjectivesScript(): string {
  const project = economicProject(), rules = project.semantics.quests[0].definition;
  project.semantics.quests.push({ id: 'preflight-quest', name: 'Preflight', profile: 'structured-quest/v1',
    namespaceRef: 'ns-shared', storageKey: 'preflight', stages: [{ id: 'preflight-stage', name: 'Preflight', legacyStep: null }],
    stageRefs: ['preflight-stage'], definition: { version: 1, initialStageRef: 'preflight-stage', repeatability: 'never', cooldownMs: 0,
      prerequisites: [], objectives: [], rewards: [], transitions: [
        { id: 'preflight-start', name: 'Start', kind: 'start', npcRefs: ['recruiter'], fromStageRef: null, toStageRef: 'preflight-stage', objectiveRefs: [], rewardRef: null },
        { id: 'preflight-complete', name: 'Complete', kind: 'complete', npcRefs: ['commander'], fromStageRef: 'preflight-stage', toStageRef: null, objectiveRefs: [], rewardRef: null },
      ] } });
  rules.prerequisites = [{ questRef: 'preflight-quest', status: 'complete' }];
  rules.objectives.push({ id: 'preflight-status', name: 'Preflight status', kind: 'quest-status', stageRef: 'delivery', questRef: 'preflight-quest', status: 'complete' });
  rules.transitions.find(transition => transition.id === 'exchange').objectiveRefs.push('preflight-status');
  const original = modules(project, 'campaign_objectives', false);
  for (const quest of project.semantics.quests) {
    quest.name = 'Renamed'; for (const stage of quest.stages) stage.name = 'Renamed stage';
    for (const transition of quest.definition.transitions) transition.name = 'Renamed transition';
  }
  const renamed = modules(project, 'campaign_objectives', false);
  return original + `
native:getEntity():setCredits(100); nativeOther:getEntity():setCredits(49)
assert(native:giveType(424,5)==0 and nativeOther:giveType(424,5)==0)
native:saveCheckpoint(directory); nativeOther:saveCheckpoint(directory)
local a,b=recruiter.key(native),recruiter.key(nativeOther)
local startA,startB=recruiter.attach(native,"recruiter"),recruiter.attach(nativeOther,"recruiter")
assert(run(recruiter,native,startA,"accept")==1 and run(recruiter,nativeOther,startB,"accept")==1)
assert(recruiter.run(native,recruiter.attach(native,"recruiter"),"preflight-quest","preflight-start")==0)
local prerequisite=commander.attach(native,"commander")
assert(commander.run(native,prerequisite,"preflight-quest","preflight-complete")==0)
assert(commander.run(native,prerequisite,"preflight-quest","preflight-complete")==0)
assert(run(recruiter,native,startA,"accept")==0)
assert(run(recruiter,nativeOther,startB,"accept")==1,"prerequisite is per player, not globally complete")
assert(recruiter.status(b,"preflight-quest")=="none" and recruiter.status(b,"delivery-quest")=="none")
assert(recruiter.run(nativeOther,recruiter.attach(nativeOther,"recruiter"),"preflight-quest","preflight-start")==0)
assert(commander.run(nativeOther,commander.attach(nativeOther,"commander"),"preflight-quest","preflight-complete")==0)
assert(run(recruiter,nativeOther,startB,"accept")==0)
local exchangeA,exchangeB=trader.attach(native,"trader"),trader.attach(nativeOther,"trader")
local changed=luajava.newInstance("it.unimi.dsi.fastutil.ints.IntOpenHashSet")
native:getEntity():getInventory():decreaseBatch(424,1,changed); native:getEntity():getInventory():sendInventoryModification(changed)
assert(quantity(native)==4 and run(trader,native,exchangeA,"exchange")==1,"hold-only requirement must refuse despite enough deliverable items")
assert(balance(native)==100 and trader.read(a,trader.rule).revision==0 and quantity(native)==4)
assert(run(trader,nativeOther,exchangeB,"exchange")==1,"credit threshold must not admit one less than required")
assert(balance(nativeOther)==49 and quantity(nativeOther)==5 and trader.read(b,trader.rule).revision==0)
assert(native:giveType(424,1)==0); nativeOther:getEntity():setCredits(50)
assert(run(trader,native,exchangeA,"exchange")==0 and run(trader,nativeOther,exchangeB,"exchange")==0)
assert(run(trader,native,exchangeA,"exchange")==0 and run(trader,nativeOther,exchangeB,"exchange")==0)
assert(quantity(native)==4 and quantity(nativeOther)==4,"aggregate withdrawals are three items, not a held reserve or a single component")
assert(balance(native)==125 and balance(nativeOther)==75)
native:assertSaved(125,4); nativeOther:assertSaved(75,4)
local instanceA,instanceB=trader.read(a,trader.rule).instance,trader.read(b,trader.rule).instance
assert(instanceA~=instanceB and trader.read(a,trader.rule).revision==1 and trader.read(b,trader.rule).revision==1)
local version=trader.rule.version
do
${renamed}
assert(trader.rule.version==version and trader.read(a,trader.rule).instance==instanceA and trader.read(b,trader.rule).instance==instanceB,"renaming must not reset occurrences or rule identity")
assert(trader.status(a,"delivery-quest")=="complete" and trader.status(b,"delivery-quest")=="complete")
assert(trader.get("SELECT COUNT(*) FROM npc_effect_locks")==0)
assert(trader.get("SELECT COUNT(*) FROM npc_effect_operations WHERE status='committed' AND operation_id LIKE '%exchange'")==2)
trader.exec("SHUTDOWN")
end
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}

const crashExpectations = {
  prepared: ['prepared', 5, 100, false],
  inventory_pending: ['inventory_pending', 5, 100, false],
  withdrawal_applied: ['inventory_pending', 2, 100, false],
  inventory_confirmed: ['inventory_confirmed', 2, 100, false],
  reward_pending: ['inventory_pending', 2, 100, false],
  reward_applied: ['inventory_pending', 4, 100, false],
  credits_pending: ['credits_pending', 4, 100, false],
  credits_applied: ['credits_pending', 4, 125, false],
  native_save_pending: ['native_save_pending', 4, 125, false],
  native_save_applied: ['native_save_pending', 4, 125, true],
  native_save_confirmed: ['native_save_confirmed', 4, 125, true],
  finish_uncommitted: ['native_save_confirmed', 4, 125, true],
  committed: ['native_save_confirmed', 4, 125, true],
} as const;
export const CAMPAIGN_CRASH_POINTS = Object.keys(crashExpectations) as (keyof typeof crashExpectations)[];

export function campaignCrashScripts(point: keyof typeof crashExpectations): { interrupt: string; recover: string } {
  if (!Object.hasOwn(crashExpectations, point)) throw new Error('UNKNOWN_CAMPAIGN_CRASH_POINT');
  const [phase, expectedQuantity, credits, saved] = crashExpectations[point];
  const runtime = modules(economicProject(), 'campaign_crash_' + point, false);
  const interrupt = runtime + `
native:getEntity():setCredits(100); nativeOther:getEntity():setCredits(70)
assert(native:giveType(424,5)==0 and nativeOther:giveType(424,5)==0)
native:saveCheckpoint(directory); nativeOther:saveCheckpoint(directory)
local player=recruiter.key(native)
assert(run(recruiter,native,recruiter.attach(native,"recruiter"),"accept")==0)
local session=trader.attach(native,"trader")
local function crash(observed,handle,evidence)
  if observed=="inventory_pending" and evidence=="campaign reward" then observed="reward_pending" end
  if observed~=${literal(point)} then return end
  assert(quantity(native)==${expectedQuantity} and balance(native)==${credits},"crash must reach exact native values")
  assert(trader.get("SELECT phase FROM npc_effect_operations WHERE player=? AND operation_id LIKE '%exchange'",player)==${literal(phase)})
  local output=luajava.bindClass("java.lang.System").out
  output:println("CAMPAIGN_HALT_${point}"); output:flush()
  luajava.bindClass("java.lang.Runtime"):getRuntime():halt(73)
end
trader.arm(crash); trader.nativePlan()
local actual=native:getEntity(); local inventory=actual:getInventory()
local proxyInventory={getOverallQuantity=function(self,...) return inventory:getOverallQuantity(...) end,
  decreaseBatch=function(self,...) inventory:decreaseBatch(...); crash("withdrawal_applied") end,
  sendInventoryModification=function(self,...) return inventory:sendInventoryModification(...) end}
local proxyEntity={getUniqueIdentifier=function() return actual:getUniqueIdentifier() end,getName=function() return actual:getName() end,
  getInventory=function() return proxyInventory end,getCredits=function() return actual:getCredits() end,
  setCredits=function(self,value) actual:setCredits(value); crash("credits_applied") end}
local proxy={getEntity=function() return proxyEntity end,giveType=function(self,...)
  local result=native:giveType(...); crash("reward_applied"); return result end}
assert(run(trader,proxy,session,"exchange")==0)
error("configured campaign process halt not reached",0)`;
  const recover = runtime + `
native:loadCheckpoint(directory); nativeOther:loadCheckpoint(directory)
local player,other=recruiter.key(native),recruiter.key(nativeOther)
local state=trader.read(player,trader.rule)
local invocation=trader.get("SELECT invocation_id FROM npc_campaign_invocations WHERE player=? AND npc_definition_id='trader' AND attached_instance IS NOT NULL",player)
assert(invocation~=nil and state.instance~=nil)
local session={player=player,invocation=invocation,npc="trader"}
local expectedState=state
assert(balance(native)==${saved ? 125 : 100} and quantity(native)==${saved ? 4 : 5},"recovery must read the actual native file, not unsaved memory")
assert(balance(nativeOther)==70 and quantity(nativeOther)==5 and recruiter.status(other,"delivery-quest")=="none")
assert(trader.get("SELECT phase FROM npc_effect_operations WHERE player=? AND operation_id LIKE '%exchange'",player)==${literal(phase)})
assert(state.status==${literal(point === 'committed' ? 'complete' : 'active')} and state.revision==${point === 'committed' ? 1 : 0})
assert((trader.get("SELECT score FROM npc_reputation WHERE player=? AND npc_id='trader'",player) or 0)==${point === 'committed' ? 3 : 0})
${point === 'committed' ? `assert(run(trader,native,session,"exchange")==0,"committed old receipt must survive an independent JVM")
assert(trader.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==0)
local repeatStart=recruiter.attach(native,"recruiter")
assert(run(recruiter,native,repeatStart,"accept")==0 and recruiter.read(player,recruiter.rule).instance~=state.instance)
expectedState=recruiter.read(player,recruiter.rule)
assert(expectedState.status=="active" and expectedState.revision==0 and expectedState.stage=="delivery" and expectedState.closed==nil)
assert(run(trader,native,session,"exchange")==0)` : `
rejection(function() run(trader,native,session,"exchange") end,"CAMPAIGN_reconciliation_required")
rejection(function() run(trader,native,trader.attach(native,"trader"),"exchange") end,"CAMPAIGN_reconciliation_required")
rejection(function() run(recruiter,native,recruiter.attach(native,"recruiter"),"abandon") end,"CAMPAIGN_busy")
assert(trader.get("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id LIKE '%exchange'",player)=="reconciliation_required")
assert(trader.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==1)`}
assert(balance(native)==${saved ? 125 : 100} and quantity(native)==${saved ? 4 : 5},"recovery must neither replay nor compensate ambiguous native effects")
local replayed=trader.read(player,trader.rule)
assert(replayed.instance==expectedState.instance and replayed.status==expectedState.status and replayed.stage==expectedState.stage and replayed.revision==expectedState.revision and replayed.closed==expectedState.closed,"old receipts must preserve the complete current state tuple")
assert((trader.get("SELECT score FROM npc_reputation WHERE player=? AND npc_id='trader'",player) or 0)==${point === 'committed' ? 3 : 0})
assert(run(recruiter,nativeOther,recruiter.attach(nativeOther,"recruiter"),"accept")==0)
assert(run(commander,nativeOther,commander.attach(nativeOther,"commander"),"exchange")==0,"independent player must remain operable")
assert(balance(nativeOther)==95 and quantity(nativeOther)==4)
assert((trader.get("SELECT score FROM npc_reputation WHERE player=? AND npc_id='trader'",other) or 0)==3)
nativeOther:assertSaved(95,4)
assert(trader.get("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SESSIONS")==1)
trader.exec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
  return { interrupt, recover };
}

export const CAMPAIGN_ADMISSION_MODES = ['same-decision', 'fresh-start', 'other-quest'] as const;

/** Real racing admissions share the existing journal, never a second test planner. */
export function campaignAdmissionConcurrencyScripts(mode: typeof CAMPAIGN_ADMISSION_MODES[number]): { run: string; recover: string } {
  if (!CAMPAIGN_ADMISSION_MODES.includes(mode)) throw new Error('UNKNOWN_CAMPAIGN_ADMISSION_MODE');
  const project = economicProject();
  project.semantics.quests[0].definition.transitions[0].npcRefs.push('trader');
  project.semantics.quests.push({ id: 'side-quest', name: 'Independent side quest', profile: 'structured-quest/v1',
    namespaceRef: 'ns-shared', storageKey: 'side', stages: [{ id: 'side-stage', name: 'Side stage', legacyStep: null }],
    stageRefs: ['side-stage'], definition: { version: 1, initialStageRef: 'side-stage', repeatability: 'never', cooldownMs: 0,
      prerequisites: [], objectives: [], rewards: [], transitions: [
        { id: 'side-start', name: 'Side start', kind: 'start', npcRefs: ['recruiter', 'trader'], fromStageRef: null, toStageRef: 'side-stage', objectiveRefs: [], rewardRef: null },
        { id: 'side-close', name: 'Side close', kind: 'complete', npcRefs: ['commander'], fromStageRef: 'side-stage', toStageRef: null, objectiveRefs: [], rewardRef: null },
      ] } });
  for (const npc of project.semantics.npcs) {
    const root = project.semantics.nodes.find(node => node.id === 'root-' + npc.id);
    const id = 'side-' + npc.id;
    root.choiceRefs.push(id + '-choice');
    project.semantics.choices.push({ id: id + '-choice', enabled: true, ownerNodeRef: root.id, textRef: 'text-' + npc.id, nodeRef: id });
    project.semantics.nodes.push({ id, dialogueRef: 'dialogue-' + npc.id, enabled: true, kind: 'text', textRef: 'text-' + npc.id,
      duration: 0, choiceRefs: [], reactions: [0, 1].map(code => ({ code, nodeRef: 'result-' + npc.id })), opaqueRef: null,
      entry: { action: { kind: 'campaign-transition', questRef: 'side-quest', transitionRef: npc.id === 'commander' ? 'side-close' : 'side-start' } } });
  }
  const runtime = modules(project, 'campaign_admission_' + mode.replaceAll('-', '_'), false);
  const runSource = runtime + `
native:getEntity():setCredits(100); nativeOther:getEntity():setCredits(70)
assert(native:giveType(424,5)==0 and nativeOther:giveType(424,5)==0)
native:saveCheckpoint(directory); nativeOther:saveCheckpoint(directory)
local mode=${literal(mode)}
local player,other=recruiter.key(native),recruiter.key(nativeOther)
local first=recruiter.attach(native,"recruiter")
local second=mode=="same-decision" and first or trader.attach(native,"trader")
local ready,go=luajava.newInstance("java.util.concurrent.CountDownLatch",1),luajava.newInstance("java.util.concurrent.CountDownLatch",1)
local seconds=luajava.bindClass("java.util.concurrent.TimeUnit").SECONDS
recruiter.arm(function(observed,handle)
  if observed=="prepared" and handle.player==player and handle.status=="pending" then
    ready:countDown(); assert(go:await(20,seconds),"start owner release timeout")
  end
end)
local result={}
local thread=luajava.newInstance("java.lang.Thread",luajava.createProxy("java.lang.Runnable",{run=function()
  result.ok,result.value=pcall(function() return run(recruiter,native,first,"accept") end)
end}))
thread:start(); assert(ready:await(20,seconds),"start owner must reach durable prepared phase")
local owner=mode=="same-decision" and recruiter or trader
if mode=="same-decision" then
  rejection(function() run(owner,native,second,"accept") end,"CAMPAIGN_reconciliation_required")
elseif mode=="other-quest" then
  rejection(function() owner.run(native,second,"side-quest","side-start") end,"CAMPAIGN_busy")
else rejection(function() run(owner,native,second,"accept") end,"CAMPAIGN_busy") end
assert(recruiter.status(player,"delivery-quest")=="none" and recruiter.status(player,"side-quest")=="none","cross-quest barrier cannot manufacture progression")
assert(run(recruiter,nativeOther,recruiter.attach(nativeOther,"recruiter"),"accept")==0,"another player must not inherit this admission barrier")
go:countDown(); thread:join(45000); assert(not thread:isAlive(),"start owner join timeout")
if mode=="same-decision" then
  assert(not result.ok and tostring(result.value):find("EFFECT_CLAIM_LOST",1,true),tostring(result.value))
  assert(recruiter.status(player,"delivery-quest")=="none")
  assert(recruiter.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==1)
  rejection(function() run(trader,native,trader.attach(native,"trader"),"accept") end,"CAMPAIGN_busy")
else
  assert(result.ok and result.value==0,tostring(result.value))
  local before=recruiter.read(player,recruiter.rule)
  assert(before.status=="active" and before.stage=="delivery" and before.revision==0 and before.closed==nil)
  assert(run(recruiter,native,first,"accept")==0)
  if mode=="other-quest" then
    assert(trader.run(native,second,"side-quest","side-start")==0)
    local side=trader.read(player,trader.rules["side-quest"])
    assert(side.instance~=before.instance and side.status=="active" and side.stage=="side-stage" and side.revision==0 and side.closed==nil)
  else assert(run(trader,native,second,"accept")==1,"fresh racing start cannot create a second occurrence") end
  local after=recruiter.read(player,recruiter.rule)
  assert(after.instance==before.instance and after.status==before.status and after.stage==before.stage and after.revision==before.revision and after.closed==before.closed,"complete state tuple after racing admission")
  assert(recruiter.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==0)
end
assert(balance(native)==100 and quantity(native)==5 and balance(nativeOther)==70 and quantity(nativeOther)==5)
assert(recruiter.get("SELECT COUNT(*) FROM npc_reputation WHERE player=?",player)==0)
recruiter.exec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
  const recover = runtime + `
native:loadCheckpoint(directory); nativeOther:loadCheckpoint(directory)
local mode=${literal(mode)}
local player,other=recruiter.key(native),recruiter.key(nativeOther)
local first=recruiter.read(player,recruiter.rule)
local side=trader.read(player,trader.rules["side-quest"])
assert(balance(native)==100 and quantity(native)==5 and balance(nativeOther)==70 and quantity(nativeOther)==5)
assert(recruiter.status(other,"delivery-quest")=="active" and recruiter.status(other,"side-quest")=="none")
local invocation=recruiter.get("SELECT invocation_id FROM npc_campaign_invocations WHERE player=? AND quest_id=? AND npc_definition_id='recruiter'",player,recruiter.rule.qid)
assert(invocation~=nil)
local session={player=player,invocation=invocation,npc="recruiter"}
if mode=="same-decision" then
  assert(first==nil and side==nil and recruiter.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==1)
  rejection(function() run(recruiter,native,session,"accept") end,"CAMPAIGN_reconciliation_required")
  rejection(function() trader.run(native,trader.attach(native,"trader"),"side-quest","side-start") end,"CAMPAIGN_busy")
  assert(recruiter.read(player,recruiter.rule)==nil and trader.read(player,trader.rules["side-quest"])==nil,"complete state tuple must remain absent")
else
  assert(first.status=="active" and first.stage=="delivery" and first.revision==0 and first.closed==nil)
  assert(run(recruiter,native,session,"accept")==0)
  local after=recruiter.read(player,recruiter.rule)
  assert(after.instance==first.instance and after.status==first.status and after.stage==first.stage and after.revision==first.revision and after.closed==first.closed,"complete state tuple must survive independent JVM replay")
  if mode=="other-quest" then
    assert(side.instance~=first.instance and side.status=="active" and side.stage=="side-stage" and side.revision==0 and side.closed==nil)
  else assert(side==nil) end
  assert(recruiter.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==0)
end
assert(balance(native)==100 and quantity(native)==5 and recruiter.get("SELECT COUNT(*) FROM npc_reputation WHERE player=?",player)==0)
recruiter.exec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
  return { run: runSource, recover };
}

export const CAMPAIGN_CONCURRENCY_POINTS = ['prepared', 'inventory_pending', 'credits_pending', 'native_save_confirmed'] as const;
export function campaignConcurrencyScript(point: typeof CAMPAIGN_CONCURRENCY_POINTS[number]): string {
  if (!CAMPAIGN_CONCURRENCY_POINTS.includes(point)) throw new Error('UNKNOWN_CAMPAIGN_CONCURRENCY_POINT');
  const expectedQuantity = point === 'prepared' ? 5 : point === 'inventory_pending' ? 2 : 4;
  const expectedCredits = point === 'prepared' || point === 'inventory_pending' ? 100 : 125;
  return modules(economicProject(), 'campaign_concurrency_' + point, false) + `
native:getEntity():setCredits(100); nativeOther:getEntity():setCredits(70)
assert(native:giveType(424,5)==0 and nativeOther:giveType(424,5)==0)
native:saveCheckpoint(directory); nativeOther:saveCheckpoint(directory)
local player=recruiter.key(native)
assert(run(recruiter,native,recruiter.attach(native,"recruiter"),"accept")==0)
local first,second=trader.attach(native,"trader"),commander.attach(native,"commander")
local ready=luajava.newInstance("java.util.concurrent.CountDownLatch",1)
local go=luajava.newInstance("java.util.concurrent.CountDownLatch",1)
local seconds=luajava.bindClass("java.util.concurrent.TimeUnit").SECONDS
trader.arm(function(observed,handle)
  if observed==${literal(point)} and handle.player==player then
    ready:countDown(); assert(go:await(20,seconds),"campaign owner release timeout")
  end
end)
local result={}
local thread=luajava.newInstance("java.lang.Thread",luajava.createProxy("java.lang.Runnable",{run=function()
  result.ok,result.value=pcall(function() return run(trader,native,first,"exchange") end)
end}))
thread:start(); assert(ready:await(20,seconds),"campaign owner must reach its durable pause")
rejection(function() run(commander,native,second,"exchange") end,"CAMPAIGN_reconciliation_required")
assert(run(recruiter,nativeOther,recruiter.attach(nativeOther,"recruiter"),"accept")==0)
assert(run(commander,nativeOther,commander.attach(nativeOther,"commander"),"exchange")==0,"independent player cannot inherit another player's barrier")
assert(balance(nativeOther)==95 and quantity(nativeOther)==4)
go:countDown(); thread:join(45000); assert(not thread:isAlive(),"campaign worker join timeout")
assert(not result.ok and tostring(result.value):find("EFFECT_CLAIM_LOST",1,true),tostring(result.value))
assert(quantity(native)==${expectedQuantity} and balance(native)==${expectedCredits},"concurrent duplicate must never apply a second effect")
assert(trader.read(player,trader.rule).status=="active" and trader.read(player,trader.rule).revision==0)
assert(trader.get("SELECT COUNT(*) FROM npc_reputation WHERE player=?",player)==0)
assert(trader.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==1)
rejection(function() run(recruiter,native,recruiter.attach(native,"recruiter"),"abandon") end,"CAMPAIGN_busy")
rejection(function() run(commander,native,second,"exchange") end,"CAMPAIGN_reconciliation_required")
trader.exec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}

/** A fresh JVM must preserve the barrier caused specifically by a concurrent callback. */
export function campaignConcurrencyRecoveryScript(point: typeof CAMPAIGN_CONCURRENCY_POINTS[number]): string {
  if (!CAMPAIGN_CONCURRENCY_POINTS.includes(point)) throw new Error('UNKNOWN_CAMPAIGN_CONCURRENCY_POINT');
  const saved = point === 'native_save_confirmed';
  return modules(economicProject(), 'campaign_concurrency_' + point, false) + `
native:loadCheckpoint(directory); nativeOther:loadCheckpoint(directory)
local player,other=trader.key(native),trader.key(nativeOther)
local before=trader.read(player,trader.rule)
assert(before.status=="active" and before.stage=="delivery" and before.revision==0 and before.closed==nil)
assert(balance(native)==${saved ? 125 : 100} and quantity(native)==${saved ? 4 : 5},"read actual native files after concurrent uncertainty")
assert(balance(nativeOther)==95 and quantity(nativeOther)==4 and trader.status(other,"delivery-quest")=="complete")
assert(trader.get("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id LIKE '%exchange'",player)=="reconciliation_required")
assert(trader.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==1)
assert(trader.get("SELECT COUNT(*) FROM npc_reputation WHERE player=?",player)==0)
assert(trader.get("SELECT score FROM npc_reputation WHERE player=? AND npc_id='trader'",other)==3)
local invocation=trader.get("SELECT invocation_id FROM npc_campaign_invocations WHERE player=? AND npc_definition_id='commander'",player)
assert(invocation~=nil)
local session={player=player,invocation=invocation,npc="commander"}
rejection(function() run(commander,native,session,"exchange") end,"CAMPAIGN_reconciliation_required")
rejection(function() run(recruiter,native,recruiter.attach(native,"recruiter"),"abandon") end,"CAMPAIGN_busy")
local after=trader.read(player,trader.rule)
assert(after.instance==before.instance and after.status==before.status and after.stage==before.stage and after.revision==before.revision and after.closed==before.closed)
assert(balance(native)==${saved ? 125 : 100} and quantity(native)==${saved ? 4 : 5} and trader.get("SELECT COUNT(*) FROM npc_reputation WHERE player=?",player)==0)
assert(trader.get("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==1)
trader.exec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}
