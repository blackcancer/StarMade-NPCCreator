/**
 * @fileoverview Reused project services on installed LuaJ/native descriptors and
 * real player/inventory saves plus file HSQLDB. Graph checks cover five families;
 * executed effects include physical toll cells with a separate original fixture.
 * Full server ticks, grouped-door physics and live sockets remain unqualified.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { createNpcProject, serializeNpcProject, validateNpcProject } from '../../src/project/NpcProject.ts';
import { appendProjectNpc } from '../../src/project/ProjectCreation.ts';
import { appendProjectService, attachProjectService } from '../../src/project/ServiceCreation.ts';
import { resolveProjectServiceEntry } from '../../src/project/ServiceProject.ts';
import { compileProjectPackage } from '../../src/project/ProjectPackage.ts';
import { luaStringLiteral } from '../../src/emitter/LuaText.ts';
import { campaignProjectFixture } from '../campaign-fixtures.ts';
import { compileDialogueValueRead } from '../../src/core/DialogueDisplays.ts';

function fixture(family) {
  let sequence = 0; const allocate = () => 'native-reuse-' + ++sequence;
  const campaign = family === 'delivery' || family === 'reward-claim';
  let project = campaign ? campaignProjectFixture() : createNpcProject('Native reuse', campaignProjectFixture().semantics.targets, allocate);
  const results = family === 'recruitment' ? { 0: 'Hired', '-2': 'Full', '-3': 'Wrong faction' }
    : family === 'toll' ? { 0: 'Confirmed', 1: 'Already active', '-1': 'Refused', '-2': 'Poor', 2: 'Confirm explicitly' }
      : { 0: 'Committed', 1: 'Refused' };
  const bindings = family === 'recruitment' ? {} : family === 'merchant'
    ? { shopId: 'ore', typeId: 424, count: 1, price: { parameter: 'price' }, cooldownId: 'wait', cooldownMs: 60000 }
    : family === 'toll' ? { price: { parameter: 'price' }, x: 1, y: 2, z: 3, active: true }
      : { questId: 'delivery-quest', transitionId: family === 'delivery' ? 'handover' : 'claim-reward' };
  if (campaign) project.semantics.quests[0].definition.objectives[0].typeId = 424;
  project = appendProjectService(project, { id: 'shared-service', name: 'Reusable service', version: '1.0.0', service: family,
    keyScope: family === 'merchant' ? 'instance' : 'none', bindings }).project;
  const rows = [];
  for (const [moduleId, price] of [['first', 25], ['second', 40]]) {
    const npc = appendProjectNpc(project, { name: 'Same NPC label', dialogueName: 'Same dialogue label', text: 'Choose',
      scope: { projectId: campaign ? 'campaign' : 'service_native', moduleId } }, allocate);
    project = npc.project;
    if (campaign) project.semantics.quests[0].definition.transitions.find(row => row.id === bindings.transitionId).npcRefs.push(npc.npcId);
    const attached = attachProjectService(project, { name: 'Same service label', moduleRef: 'shared-service', dialogueRef: npc.dialogueId,
      ownerNodeRef: project.semantics.dialogues.find(row => row.id === npc.dialogueId).rootNodeRef, namespaceRef: npc.namespaceId,
      parameters: family === 'merchant' || family === 'toll' ? { price } : {}, label: 'Use', text: 'Service', results,
      confirmationLabel: family === 'toll' ? 'Continue' : '', enablePersistence: true }, allocate);
    project = attached.project;
    const node = project.semantics.nodes.find(row => row.id === attached.nodeId);
    node.duration = 13;
    rows.push({ dialogueId: npc.dialogueId, nodeId: node.id, instanceId: attached.instanceId, action: resolveProjectServiceEntry(project, node).action, price });
  }
  assert.deepEqual(validateNpcProject(project), []);
  assert.deepEqual(project.semantics.moduleInstances.map(row => [row.moduleRef, row.version]), [['shared-service', '1.0.0'], ['shared-service', '1.0.0']]);
  assert.notEqual(rows[0].instanceId, rows[1].instanceId); assert.notEqual(rows[0].nodeId, rows[1].nodeId);
  const before = serializeNpcProject(project);
  const sources = new Map(project.semantics.dialogues.map(dialogue => {
    const compiled = compileProjectPackage(project, dialogue.id); assert.deepEqual(compiled.diagnostics, []); assert.ok(compiled.package);
    const script = compiled.package.scripts.find(row => row.dialogueRef === dialogue.id);
    const source = script.lua.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")',
      '{WORLD={getCurrentState=function() return "service_reuse_' + family.replace('-', '_') + '" end}}');
    return [dialogue.id, source + `
local ownBindings=luajava.newInstance("javax.script.SimpleBindings")
for name,value in pairs(_G) do if type(value)=="function" then ownBindings:put(name,value) end end
return {create=create,bindings=ownBindings,query=_dbGet,exec=_dbExec,key=_playerKey,stock=_stockGet,
  attach=_campaignAttach,run=campaignTransitionHook,read=_campaignRead,status=_campaignStatus,
  rule=_campaignRules and _campaignRules["delivery-quest"]}
`];
  }));
  assert.equal(serializeNpcProject(project), before, 'compilation must not mutate pins or authoring');
  return { rows, sources, resultCodes: Object.keys(results).map(Number).sort((a,b) => a-b) };
}

const common = `
local Transition=luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe=luajava.bindClass("GeneratedLuaTextFixture")
-- Each deployed script has its own Globals/bindings. Do not hide collisions by
-- renaming compiler hooks or let the last loaded file replace another's globals.
local function open(source)
  local env=setmetatable({}, {__index=_G});env._G=env
  local api=assert(load(source,"owned-service","t",env))()
  return api
end
local function entry(api,actor)
  local graph=api.create(actor,api.bindings)
  local visited=luajava.newInstance("java.util.IdentityHashMap")
  local pending,found={graph:getMainState()},nil
  while #pending>0 do
    local state=table.remove(pending)
    if not visited:containsKey(state) then
      visited:put(state,true)
      if state.getDurationInMs~=nil and state:getDurationInMs()==13 then assert(found==nil,"duplicate owned entry");found=state end
      local nextStates=state:getStateData():getTransitions():values():iterator()
      while nextStates:hasNext() do pending[#pending+1]=nextStates:next() end
    end
  end
  assert(found~=nil,"central service entry missing from installed graph")
  return found
end
local function enter(state,actor,result) Probe:enterAndAssert(state,actor,result) end
local alice,bob=native:getEntity(),nativeOther:getEntity()
alice:setCredits(100);bob:setCredits(100)
`;

test('five pinned families construct distinct native hooks for two NPC definitions and two players with exhaustive declared routes', { timeout: 120000 }, () => {
  withNative((run, scratch) => {
    for (const family of ['recruitment', 'merchant', 'toll', 'delivery', 'reward-claim']) {
      const f = fixture(family);
      const source = common + `
local first,second=${f.rows.map(row => 'open(' + luaStringLiteral(f.sources.get(row.dialogueId)) + ')').join(',')}
local aa,ab,ba,bb=entry(first,native),entry(first,nativeOther),entry(second,native),entry(second,nativeOther)
for _,pair in ipairs({{aa,ab},{aa,ba},{aa,bb},{ab,ba},{ab,bb},{ba,bb}}) do Probe:assertIndependentHooks(pair[1],pair[2]) end
for _,state in ipairs({aa,ab,ba,bb}) do
  local identity=luajava.newInstance("java.util.IdentityHashMap");identity:put(state,true)
  for _,code in ipairs({${f.resultCodes.join(',')}}) do
    local target=state:getStateData():getOutput(Transition.DIALOG_HOOK,code)
    assert(target~=nil and not identity:containsKey(target),"missing/repeating native outcome "..code)
  end
end
assert(alice:getCredits()==100 and bob:getCredits()==100,"constructing a reused service performed an effect")
assert(alice:getInventory():getOverallQuantity(424)==0 and bob:getInventory():getOverallQuantity(424)==0)
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
      run(scratch, family + '-graph', source);
    }
  });
});

test('instance merchants execute exact local prices, shared per-instance stock, player cooldowns and replay without cross-NPC leakage', { timeout: 60000 }, () => {
  withNative((run, scratch) => {
    const f = fixture('merchant'); assert.notEqual(f.rows[0].action.shopId, f.rows[1].action.shopId);
    const source = common + `
local first,second=${f.rows.map(row => 'open(' + luaStringLiteral(f.sources.get(row.dialogueId)) + ')').join(',')}
local shops={${f.rows.map(row => luaStringLiteral(row.action.shopId)).join(',')}}
for _,shop in ipairs(shops) do first.exec("INSERT INTO npc_shop_stock(shop_id,item_type,quantity) VALUES(?,?,?)",shop,424,2) end
local aa,ab,ba,bb=entry(first,native),entry(first,nativeOther),entry(second,native),entry(second,nativeOther)
enter(aa,native,0);native:assertSaved(75,1)
assert(bob:getCredits()==100 and bob:getInventory():getOverallQuantity(424)==0)
assert(first.stock(shops[1],424)==1 and second.stock(shops[2],424)==2)
enter(aa,native,0);native:assertSaved(75,1)
enter(entry(first,native),native,1)
enter(ba,native,0);native:assertSaved(35,2)
enter(ab,nativeOther,0);nativeOther:assertSaved(75,1)
assert(second.stock(shops[2],424)==1)
enter(bb,nativeOther,0);nativeOther:assertSaved(35,2)
enter(bb,nativeOther,0);nativeOther:assertSaved(35,2)
assert(first.stock(shops[1],424)==0 and second.stock(shops[2],424)==0)
assert(first.query("SELECT COUNT(*) FROM npc_effect_locks")==0)
assert(first.query("SELECT COUNT(*) FROM npc_cooldowns")==4)
first.exec("SHUTDOWN")
first,second=${f.rows.map(row => 'open(' + luaStringLiteral(f.sources.get(row.dialogueId)) + ')').join(',')}
assert(first.stock(shops[1],424)==0 and second.stock(shops[2],424)==0,"stock reset on reopen")
enter(entry(second,nativeOther),nativeOther,1);nativeOther:assertSaved(35,2)
first.exec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
    run(scratch, 'merchant-effects', source);
    // The independent save/balance oracle must detect a wrong local binding,
    // not merely agree with whatever canonical input was compiled this time.
    const changedPrice = source.replace(', 424, 1, 40, ', ', 424, 1, 25, ');
    assert.notEqual(changedPrice, source, 'price mutation must change a generated attachment');
    const wrongPrice = changedPrice.replaceAll('service_reuse_merchant', 'service_reuse_merchant_price_mutant');
    assert.throws(() => run(scratch, 'merchant-wrong-price', wrongPrice), /expected:<35> but was:<50>/);
  });
});

test('reused recruitment hooks hire distinct native creature UIDs into exact player rosters and preserve refusal/replay/save boundaries', { timeout: 60000 }, () => {
  withNative((run, scratch) => {
    const f = fixture('recruitment');
    run(scratch, 'recruitment-effects', common + `
local first,second=${f.rows.map(row => 'open(' + luaStringLiteral(f.sources.get(row.dialogueId)) + ')').join(',')}
local Class=luajava.bindClass("java.lang.Class")
local Fixture=luajava.bindClass("NativePlayerSaveFixture")
local function class(name) return Class:forName(name) end
local function allocate(name) return Fixture:allocate(class(name)) end
local function field(name,target,key,value) Fixture:field(class(name),target,key,value) end
local transformable="org.schema.game.common.data.world.SimpleTransformableSendableObject"
local dialogClass="org.schema.game.common.data.player.dialog.AICreatureDialogAI"
local function creature(uid,faction)
  local body=allocate("org.schema.game.common.data.creature.AICharacter")
  local partner=allocate("org.schema.game.common.data.creature.AICharacterPlayer")
  field("org.schema.game.common.data.creature.AIPlayer",partner,"creature",body)
  field(transformable,body,"state",alice:getState())
  field(transformable,body,"factionId",luajava.newInstance("java.lang.Integer",faction))
  body:setUniqueIdentifier(uid)
  return partner,body
end
local partnerA,bodyA=creature("ENTITY_CREATURE_SERVICE_A",alice:getFactionId())
local partnerB,bodyB=creature("ENTITY_CREATURE_SERVICE_B",bob:getFactionId())
assert(bodyA:getUniqueIdentifier()~=bodyB:getUniqueIdentifier())
-- Only the native network object's outgoing queue is initialized; no socket or
-- test replacement for hireConverationPartner/PlayerAiManager is installed.
for _,player in ipairs({alice,bob}) do
  player:newNetworkObject();player:getNetworkObject():init();player:getNetworkObject():addObserversForFields()
end
local aa,ab,ba,bb=entry(first,native),entry(first,nativeOther),entry(second,native),entry(second,nativeOther)
local function hire(state,actor,partner,code)
  field(dialogClass,actor,"converationPartner",partner)
  assert(actor:getConverationPartner():getUniqueIdentifier()==partner:getUniqueIdentifier())
  enter(state,actor,code)
end
local ac,bc=alice:getPlayerAiManager():getCrew(),bob:getPlayerAiManager():getCrew()
assert(ac:size()==0 and bc:size()==0)
field(transformable,bodyA,"factionId",luajava.newInstance("java.lang.Integer",alice:getFactionId()+1))
hire(aa,native,partnerA,-3);assert(ac:size()==0 and bc:size()==0)
field(transformable,bodyA,"factionId",luajava.newInstance("java.lang.Integer",alice:getFactionId()))
hire(aa,native,partnerA,0);assert(ac:size()==1 and ac:get(0):getUID()==bodyA:getUniqueIdentifier() and bc:size()==0)
hire(aa,native,partnerA,-2);assert(ac:size()==1)
hire(ba,native,partnerB,0);assert(ac:size()==2 and ac:get(1):getUID()==bodyB:getUniqueIdentifier())
hire(bb,nativeOther,partnerB,0);assert(bc:size()==1 and bc:get(0):getUID()==bodyB:getUniqueIdentifier())
hire(ab,nativeOther,partnerA,0);hire(ab,nativeOther,partnerA,-2)
assert(bc:size()==2 and bc:get(1):getUID()==bodyA:getUniqueIdentifier())
assert(alice:getCredits()==100 and bob:getCredits()==100)
assert(alice:getInventory():getOverallQuantity(424)==0 and bob:getInventory():getOverallQuantity(424)==0)
local directory=tostring(luajava.bindClass("java.lang.System"):getProperty("user.dir")).."/recruitment-checkpoint"
native:saveCheckpoint(directory);nativeOther:saveCheckpoint(directory)
ac:clear();bc:clear()
native:loadCheckpoint(directory);nativeOther:loadCheckpoint(directory)
assert(ac:size()==2 and bc:size()==2,"native roster did not survive player save/reload")
assert(ac:get(0):getUID()==bodyA:getUniqueIdentifier() and ac:get(1):getUID()==bodyB:getUniqueIdentifier())
assert(bc:get(0):getUID()==bodyB:getUniqueIdentifier() and bc:get(1):getUID()==bodyA:getUniqueIdentifier())
hire(aa,native,partnerA,-2);hire(bb,nativeOther,partnerB,-2)
assert(ac:size()==2 and bc:size()==2 and alice:getCredits()==100 and bob:getCredits()==100)
-- A full roster is an explicit initial-state boundary, not a replacement for
-- native hire logic. The candidate creature is not already on either roster.
local candidate,candidateBody=creature("ENTITY_CREATURE_SERVICE_C",alice:getFactionId())
for i=1,3 do ac:add(luajava.newInstance("org.schema.game.common.controller.ai.UnloadedAiContainer","fixture_capacity_"..i,alice:getState(),0)) end
hire(aa,native,candidate,-2)
assert(ac:size()==5 and bc:size()==2 and not alice:getPlayerAiManager():contains(candidateBody))
assert(ac:get(0):getUID()==bodyA:getUniqueIdentifier() and ac:get(1):getUID()==bodyB:getUniqueIdentifier())
assert(alice:getCredits()==100 and bob:getCredits()==100)
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
  });
});

test('central delivery and reward services share occurrence receipts across authorized NPCs but never across players or fresh occurrences', { timeout: 120000 }, () => {
  withNative((run, scratch) => {
    for (const family of ['delivery', 'reward-claim']) {
      const f = fixture(family), reward = family === 'reward-claim';
      run(scratch, family + '-effects', common + `
local first,second=${f.rows.map(row => 'open(' + luaStringLiteral(f.sources.get(row.dialogueId)) + ')').join(',')}
local recruiter=open(${luaStringLiteral(f.sources.get('dialogue-recruiter'))})
local trader=open(${luaStringLiteral(f.sources.get('dialogue-trader'))})
assert(native:giveType(424,3)==0 and nativeOther:giveType(424,3)==0)
local function prepare(actor)
  assert(recruiter.run(actor,recruiter.attach(actor,"recruiter"),"delivery-quest","accept")==0)
  ${reward ? 'assert(trader.run(actor,trader.attach(actor,"trader"),"delivery-quest","handover")==0)' : ''}
end
local early=entry(first,native)
enter(early,native,1)
prepare(native);prepare(nativeOther)
local a,b=first.key(native),first.key(nativeOther)
local ai,bi=first.read(a,first.rule).instance,first.read(b,first.rule).instance
assert(ai~=bi,"players share a quest occurrence")
enter(early,native,1)
local aa,ab,ba,bb=entry(first,native),entry(first,nativeOther),entry(second,native),entry(second,nativeOther)
enter(aa,native,0);enter(aa,native,0)
native:assertSaved(${reward ? 125 : 100},0)
assert(bob:getCredits()==100 and bob:getInventory():getOverallQuantity(424)==${reward ? 0 : 3},"Alice changed Bob's effects")
local receipts=first.query("SELECT COUNT(*) FROM npc_effect_operations WHERE player=?",a)
enter(ba,native,0)
assert(first.query("SELECT COUNT(*) FROM npc_effect_operations WHERE player=?",a)==receipts,"another NPC created a second receipt")
native:assertSaved(${reward ? 125 : 100},0)
enter(bb,nativeOther,0);enter(bb,nativeOther,0);enter(ab,nativeOther,0)
nativeOther:assertSaved(${reward ? 125 : 100},0)
assert(first.read(a,first.rule).${reward ? 'status=="complete"' : 'stage=="claim"'} and first.read(b,first.rule).${reward ? 'status=="complete"' : 'stage=="claim"'})
assert(first.query("SELECT COUNT(*) FROM npc_effect_locks")==0)
local directory=tostring(luajava.bindClass("java.lang.System"):getProperty("user.dir")).."/service-reuse-checkpoint"
native:saveCheckpoint(directory);nativeOther:saveCheckpoint(directory)
first.exec("SHUTDOWN")
first,second=${f.rows.map(row => 'open(' + luaStringLiteral(f.sources.get(row.dialogueId)) + ')').join(',')}
native:loadCheckpoint(directory);nativeOther:loadCheckpoint(directory)
assert(first.read(a,first.rule).instance==ai and first.read(b,first.rule).instance==bi)
enter(aa,native,0);enter(bb,nativeOther,0)
native:assertSaved(${reward ? 125 : 100},0);nativeOther:assertSaved(${reward ? 125 : 100},0)
${reward ? '' : `
local commander=open(${luaStringLiteral(f.sources.get('dialogue-commander'))})
assert(commander.run(native,commander.attach(native,"commander"),"delivery-quest","claim-reward")==0)
native:assertSaved(125,0)
`}
-- No wall-clock sleep or altered reward identity: expiry is explicit fixture setup.
first.exec("UPDATE npc_campaign_states SET closed_at=0 WHERE player=?",a)
recruiter=open(${luaStringLiteral(f.sources.get('dialogue-recruiter'))})
assert(recruiter.run(native,recruiter.attach(native,"recruiter"),"delivery-quest","accept")==0)
assert(first.read(a,first.rule).instance~=ai and first.read(b,first.rule).instance==bi)
enter(aa,native,0);native:assertSaved(125,0)
assert(first.read(a,first.rule).stage=="delivery","old committed callback modified a fresh occurrence")
enter(entry(second,native),native,1);native:assertSaved(125,0)
first.exec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
    }
  });
});

test('physical toll services debit exact local prices, consume real activation queues and reopen generated segment saves without cross-player effects', { timeout: 120000 }, () => {
  const f = fixture('toll');
  const blockObservation = compileDialogueValueRead({ kind: 'block-active', x: 1, y: 2, z: 3 }).lua;
  const missingObservation = compileDialogueValueRead({ kind: 'block-active', x: 10000, y: 20000, z: 30000 }).lua;
  const source = common + `
native=luajava.newInstance("NativeTollFixture","TollAlice",100)
nativeOther=luajava.newInstance("NativeTollFixture","TollBob",100)
local alice,bob=native:getEntity(),nativeOther:getEntity()
assert(native:setConversationState("fixture-routing")==0)
native:addGate();nativeOther:addGate()
local Class=luajava.bindClass("java.lang.Class")
local Fixture=luajava.bindClass("NativePlayerSaveFixture")
local function field(c,target,k,v) Fixture:field(Class:forName(c),target,k,v) end
local function allocate(c) return Fixture:allocate(Class:forName(c)) end
local function partner(owner,id)
  local body=allocate("org.schema.game.common.data.creature.AICharacter")
  local npc=allocate("org.schema.game.common.data.creature.AICharacterPlayer")
  field("org.schema.game.common.data.creature.AIPlayer",npc,"creature",body)
  field("org.schema.game.common.data.creature.AICreature",body,"affinity",owner)
  field("org.schema.game.common.data.world.SimpleTransformableSendableObject",body,"state",owner:getState())
  body:setUniqueIdentifier("ENTITY_CREATURE_"..id)
  return npc
end
local a,b=partner(native.owner,"toll_a"),partner(nativeOther.owner,"toll_b")
local function select(actor,npc) field("org.schema.game.common.data.player.dialog.AICreatureDialogAI",actor,"converationPartner",npc) end
local first,second=${f.rows.map(row => 'open(' + luaStringLiteral(f.sources.get(row.dialogueId)) + ')').join(',')}
select(native,a);select(nativeOther,b)
-- Public typed reads inspect actual SegmentPiece state; no fixture boolean
-- or activation return is substituted for the native state observation.
local function observe(dialogObject) return ${blockObservation} end
local function missing(dialogObject) return ${missingObservation} end
assert(observe(native)==false and observe(nativeOther)==false,"typed read fabricated active state")
local observedOk,observedError=pcall(missing,native)
assert(not observedOk and tostring(observedError):find("BLOCK_OBSERVATION_TARGET_UNAVAILABLE",1,true),"missing block was treated as inactive")
local function unavailable(code)
  local ok,err=pcall(observe,native)
  assert(not ok and tostring(err):find(code,1,true),"unavailable native target was accepted: "..code)
end
select(native,nil);unavailable("BLOCK_OBSERVATION_NPC_UNAVAILABLE")
select(native,alice);unavailable("BLOCK_OBSERVATION_NPC_UNAVAILABLE")
select(native,a)
local body=a:getCreature()
field("org.schema.game.common.data.creature.AIPlayer",a,"creature",nil)
unavailable("BLOCK_OBSERVATION_CREATURE_UNAVAILABLE")
field("org.schema.game.common.data.creature.AIPlayer",a,"creature",body)
field("org.schema.game.common.data.creature.AICreature",body,"affinity",nil)
unavailable("BLOCK_OBSERVATION_AFFINITY_UNAVAILABLE")
field("org.schema.game.common.data.creature.AICreature",body,"affinity",body)
unavailable("BLOCK_OBSERVATION_AFFINITY_UNAVAILABLE")
field("org.schema.game.common.data.creature.AICreature",body,"affinity",native.owner)
local buffer=native.owner:getSegmentBuffer()
field("org.schema.game.common.controller.SegmentController",native.owner,"segmentBuffer",nil)
unavailable("BLOCK_OBSERVATION_BUFFER_UNAVAILABLE")
field("org.schema.game.common.controller.SegmentController",native.owner,"segmentBuffer",buffer)
assert(observe(native)==false,"admission checks changed the real door state")
local aa,ab,ba,bb=entry(first,native),entry(first,nativeOther),entry(second,native),entry(second,nativeOther)
for _,pair in ipairs({{aa,ab},{aa,ba},{aa,bb},{ab,ba},{ab,bb},{ba,bb}}) do Probe:assertIndependentHooks(pair[1],pair[2]) end
enter(aa,native,2);native:assertSaved(75,0)
assert(bob:getCredits()==100 and nativeOther.owner:getBlockActivationBuffer():isEmpty())
-- Following the generated explicit Continue choice reaches the SAME descriptor.
local waiting=aa:getStateData():getOutput(Transition.DIALOG_HOOK,2)
local identity=luajava.newInstance("java.util.IdentityHashMap");identity:put(aa,true)
assert(identity:containsKey(waiting:getStateData():getOutput(Transition.DIALOG_AWNSER,0)),"confirmation must reuse the attachment intent")
enter(aa,native,2);native:assertSaved(75,0)
assert(native.owner:getBlockActivationBuffer():size()==1)
assert(observe(native)==false,"queued activation was mistaken for confirmation")
enter(bb,nativeOther,2);nativeOther:assertSaved(60,0)
assert(not native.owner:getSegmentBuffer():getPointUnsave(1,2,3):isActive())
assert(not nativeOther.owner:getSegmentBuffer():getPointUnsave(1,2,3):isActive())
native:consumeGate(true)
assert(observe(native)==true and observe(nativeOther)==false,"typed read crossed structure ownership")
nativeOther:consumeGate(true)
assert(observe(nativeOther)==true)
enter(aa,native,0);enter(bb,nativeOther,0)
native:assertGateSaved(true);nativeOther:assertGateSaved(true)
native:assertSaved(75,0);nativeOther:assertSaved(60,0)
-- A different player sees the same structure as already active, without paying.
select(native,b);select(nativeOther,a)
enter(ba,native,1);enter(ab,nativeOther,1)
native:assertSaved(75,0);nativeOther:assertSaved(60,0)
assert(native.owner:getBlockActivationBuffer():isEmpty() and nativeOther.owner:getBlockActivationBuffer():isEmpty())
assert(first.query("SELECT COUNT(*) FROM npc_effect_locks")==0)
assert(first.query("SELECT COUNT(*) FROM npc_effect_operations WHERE status='committed'")==4)
first.exec("SHUTDOWN")
first,second=${f.rows.map(row => 'open(' + luaStringLiteral(f.sources.get(row.dialogueId)) + ')').join(',')}
select(native,a);select(nativeOther,b)
-- A real later deactivation cannot make the committed callback debit or enqueue again.
assert(native:activateBlock(1,2,3,false)==0);native:consumeGate(false)
assert(nativeOther:activateBlock(1,2,3,false)==0);nativeOther:consumeGate(false)
enter(aa,native,0);enter(bb,nativeOther,0)
native:assertSaved(75,0);nativeOther:assertSaved(60,0)
assert(not native.owner:getSegmentBuffer():getPointUnsave(1,2,3):isActive())
assert(not nativeOther.owner:getSegmentBuffer():getPointUnsave(1,2,3):isActive())
assert(native.owner:getBlockActivationBuffer():isEmpty() and nativeOther.owner:getBlockActivationBuffer():isEmpty())
assert(observe(native)==false and observe(nativeOther)==false,"typed read kept a stale activation receipt")
-- No fixture save: disk still contains the earlier generated confirmed state.
native:assertGateSaved(true);nativeOther:assertGateSaved(true)
first.exec("SHUTDOWN")
return "CARGO_ASSERTIONS_COMPLETE"
`;
  withTollNative((run, call, classes, scratch) => {
    run('physical-effects', source, 0);
    const fabricatedActive = source.replace(blockObservation, 'true');
    assert.notEqual(fabricatedActive, source);
    assert.match(run('fabricated-block-active', fabricatedActive, 1).stderr, /typed read fabricated active state/);
    const missingAsInactive = source.replace(missingObservation, 'false');
    assert.notEqual(missingAsInactive, source);
    assert.match(run('missing-as-inactive', missingAsInactive, 1).stderr, /missing block was treated as inactive/);
    // Remove only the generated target writer. The read-only oracle must reject
    // the receipt rather than create the missing file itself. Every run is fresh.
    const save = luaStringLiteral('luajava.bindClass("org.schema.game.common.data.world.Sector"):writeSingle(current:getState(),current)').slice(1,-1);
    const missingSave = source.replaceAll(save, '-- deliberately suppressed native target save');
    assert.notEqual(missingSave, source);
    assert.match(run('missing-target-save', missingSave, 1).stderr, /generated adapter did not save target tag/);
    // Validate the fixture's tick precondition too, preserving its strict >0
    // assertion rather than dropping the branch to obtain a coverage score.
    assert.match(run('uninitialized-clock', 'luajava.bindClass("NativeTollFixture"):assertPositiveClock(0)', 1).stderr,
      /native activation clock must be positive/);
    assert.match(call(['-ea', '-javaagent:' + join(scratch,'jacocoagent.jar') + '=destfile=' + join(scratch,'toll.exec') + ',append=true',
      '-cp', classes, 'NativeTollFixture'], 1).stderr, /expected Lua path and synthetic entity directory/);
  });
});

/** Measure this original Java fixture separately; inherited fixtures retain their existing gate. */
function withTollNative(execute) {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-toll-native-'));
  const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  const dependencies = join(scratch,'dependencies'), classes = join(scratch,'classes');
  const reports = fileURLToPath(new URL('../../coverage/services-native-java/', import.meta.url));
  let invocation=0;
  const call = (args, expected = 0, cwd = scratch) => {
    const result = spawnSync('java', args, { cwd, encoding:'utf8', timeout:30000 });
    writeFileSync(join(reports,'java-call-'+ ++invocation+'.log'),result.stdout+result.stderr);
    assert.equal(result.error,undefined,result.stdout+result.stderr);assert.equal(result.status,expected,result.stdout+result.stderr);return result;
  };
  try {
    for (const directory of [dependencies,classes,reports]) mkdirSync(directory,{recursive:true});
    for (const [name, artifact, hash] of [
      ['jacocoagent.jar','org.jacoco.agent/0.8.13/org.jacoco.agent-0.8.13-runtime.jar','47e700ccb0fdb9e27c5241353f8161938f4e53c3561dd35e063c5fe88dc3349b'],
      ['jacococli.jar','org.jacoco.cli/0.8.13/org.jacoco.cli-0.8.13-nodeps.jar','8f748683833d4dc4d72cea5d6b43f49344687b831e0582c97bcb9b984e3de0a3'],
    ]) {
      const path=join(scratch,name);
      const download=spawnSync('curl',['--fail','--silent','--show-error','--location','--max-time','60',
        'https://repo1.maven.org/maven2/org/jacoco/'+artifact,'--output',path],{encoding:'utf8',timeout:65000});
      assert.equal(download.error,undefined);assert.equal(download.status,0,download.stderr);
      assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),hash);
    }
    const paths=['../contracts/java/NativeHookFixture.java','java/NativePlayerSaveFixture.java','java/NativeCargoSaveFixture.java','java/GeneratedLuaTextFixture.java']
      .map(path=>fileURLToPath(new URL(path,import.meta.url)));
    call(['-m','jdk.compiler/com.sun.tools.javac.Main','-cp',installed,'-d',dependencies,...paths]);
    call(['-m','jdk.compiler/com.sun.tools.javac.Main','-cp',dependencies+':'+installed,'-d',classes,
      fileURLToPath(new URL('java/NativeTollFixture.java',import.meta.url))]);
    const classpath=classes+':'+dependencies+':'+installed;
    execute((name,source,status)=>{
      const runDirectory=mkdtempSync(join(scratch,name+'-'));
      const path=join(runDirectory,'input.lua');writeFileSync(path,source);
      const result=call(['-ea','-Djava.io.tmpdir='+runDirectory,
        '-javaagent:'+join(scratch,'jacocoagent.jar')+'=destfile='+join(scratch,'toll.exec')+',append=true',
        '-cp',classpath,'NativeTollFixture',path,join(runDirectory,'entities')],status,runDirectory);
      writeFileSync(join(reports,name+'.log'),result.stdout+result.stderr);return result;
    },call,classpath,scratch);
    const xml=join(reports,'jacoco.xml');
    call(['-jar',join(scratch,'jacococli.jar'),'report',join(scratch,'toll.exec'),'--classfiles',classes,
      '--sourcefiles',fileURLToPath(new URL('java/',import.meta.url)),'--xml',xml]);
    const report=readFileSync(xml,'utf8');assert.equal([...report.matchAll(/<sourcefile name=/g)].length,1);
    const source=/<sourcefile name="NativeTollFixture.java">([\s\S]*?)<\/sourcefile>/.exec(report);assert.ok(source);
    for(const type of ['LINE','BRANCH']) {
      const counter=new RegExp('<counter type="'+type+'" missed="(\\d+)" covered="(\\d+)"/>').exec(source[1]);
      assert.ok(counter);assert.equal(Number(counter[1]),0,type+' coverage must be 100%');assert.ok(Number(counter[2])>0);
      console.log('NativeTollFixture.java_'+type+'_100_PERCENT '+counter[2]+'/'+counter[2]);
    }
  } finally { rmSync(scratch,{recursive:true,force:true}); }
}

/** All writes/compilation run in a new disposable directory, never the game save. */
function withNative(execute) {
  const scratch = mkdtempSync(join(tmpdir(), 'npcc-services-native-'));
  const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  const call = args => {
    const result = spawnSync('java', args, { cwd: scratch, encoding: 'utf8', timeout: 30000 });
    assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stdout + result.stderr); return result;
  };
  try {
    const paths = ['../contracts/java/NativeHookFixture.java', 'java/NativePlayerSaveFixture.java', 'java/NativeEconomyFixture.java', 'java/GeneratedLuaTextFixture.java']
      .map(path => fileURLToPath(new URL(path, import.meta.url)));
    call(['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch, ...paths]);
    execute((directory, name, source) => {
      const path = join(directory, name + '.lua'); writeFileSync(path, source);
      assert.match(call(['-ea', '-Djava.io.tmpdir=' + directory, '-cp', directory + ':' + installed, 'NativeEconomyFixture', path]).stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, name);
    }, scratch);
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}
