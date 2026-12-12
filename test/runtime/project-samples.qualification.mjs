/** Run the shipped Lua against installed classes. All world files belong to a fresh JVM in scratch. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileProjectDialogue } from '../../src/project/NpcProject.ts';
import { luaStringLiteral } from '../../src/emitter/LuaText.ts';
import { buildSample, sampleNames } from '../../ui/src/projectExamples.js';

const harness = `
local T=luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local probe=luajava.bindClass("GeneratedLuaTextFixture")
local formatter=luajava.bindClass("org.schema.game.common.data.player.dialog.PlayerConversation")
local fixture=luajava.bindClass("NativePlayerSaveFixture")
local Class=luajava.bindClass("java.lang.Class")
local function field(name,target,key,value) fixture:field(Class:forName(name),target,key,value) end
local function allocate(name) return fixture:allocate(Class:forName(name)) end
local dialogClass="org.schema.game.common.data.player.dialog.AICreatureDialogAI"
local transform="org.schema.game.common.data.world.SimpleTransformableSendableObject"
local function partner(actor,id)
  local body=allocate("org.schema.game.common.data.creature.AICharacter")
  local npc=allocate("org.schema.game.common.data.creature.AICharacterPlayer")
  field("org.schema.game.common.data.creature.AIPlayer",npc,"creature",body)
  field(transform,body,"state",actor:getEntity():getState())
  field(transform,body,"factionId",luajava.newInstance("java.lang.Integer",actor:getEntity():getFactionId()))
  body:setUniqueIdentifier("ENTITY_CREATURE_"..id)
  field(dialogClass,actor,"converationPartner",npc)
  return body,npc
end
local function output(state,transition,code)
  return assert(state:getStateData():getOutput(transition,code))
end
local function choose(state,index) return output(state,T.DIALOG_AWNSER,index) end
local function enter(state,actor,code)
  probe:enterAndAssert(state,actor,code)
  return output(state,T.DIALOG_HOOK,code)
end
local function open(source)
  local env=setmetatable({}, {__index=_G})
  env._G=env
  assert(load(source,"sample","t",env))()
  return function(actor)
    local bindings=luajava.newInstance("javax.script.SimpleBindings")
    for k,v in pairs(env) do if type(v)=="function" then bindings:put(k,v) end end
    local graph=env.create(actor,bindings)
    return output(output(graph:getFromState(),T.NEXT,0),T.NEXT,0),env
  end
end
local config=luajava.bindClass("org.schema.game.server.data.ServerConfig")
local function world(id) config.WORLD:setCurrentState(id) end
local function catalog()
  local pkg="org.schema.game.common.data.element."
  local category=luajava.newInstance(pkg.."ElementCategory","demo",nil)
  local textures=luajava.bindClass("java.lang.reflect.Array"):newInstance(luajava.bindClass("java.lang.Short").TYPE,6)
  local item=luajava.newInstance(pkg.."ElementInformation",5,"armor",category,textures)
  item.volume=1
  local list=luajava.newInstance("java.util.ArrayList")
  list:add(item)
  luajava.bindClass(pkg.."ElementKeyMap"):initElements(list,category)
end
local function prepare(actor,credits,count)
  local player=actor:getEntity()
  player:setCredits(credits)
  if count>0 then assert(actor:giveType(5,count)==0) end
end
local function check(actor,credits,count)
  local player=actor:getEntity()
  assert(player:getCredits()==credits, "credits "..player:getCredits())
  assert(player:getInventory():getOverallQuantity(5)==count,"armor")
end
`;

const parliament = `
local pkg="org.schema.game.common.data.player.faction."
local m=pkg.."FactionManager"
local player=native:getEntity()
local state=player:getState()
local manager=state:getFactionManager()
local factions=luajava.newInstance("it.unimi.dsi.fastutil.ints.Int2ObjectOpenHashMap")
local offers=luajava.newInstance("it.unimi.dsi.fastutil.longs.Long2ObjectOpenHashMap")
local relations=luajava.newInstance("it.unimi.dsi.fastutil.longs.Long2ObjectOpenHashMap")
local queue=luajava.newInstance("java.util.ArrayList")
field(m,manager,"factionMap",factions)
field(m,manager,"relationShipOffers",offers)
field(m,manager,"relations",relations)
field(m,manager,"relationOffersToAdd",queue)
local function diplomacy(who,choice,code)
  local root=scripts[16](who)
  local menu=choose(choose(choose(root,0),3),2)
  enter(choose(menu,choice),who,code)
end
local body=partner(native,"JUNO")
diplomacy(native,0,5)
local function faction(id)
  local f=luajava.newInstance(pkg.."Faction",state,id,"Test"..id,"Test")
  factions:put(id,f)
  return f
end
local source=faction(10001)
faction(10002)
player:getFactionController():setFactionId(10001)
field(transform,body,"factionId",luajava.newInstance("java.lang.Integer",10002))
diplomacy(native,0,0)
diplomacy(native,2,6)
local function role(rank)
  source:getMembersUID():put(player:getName(),luajava.newInstance(pkg.."FactionPermission",player:getName(),rank,0))
end
role(0)
diplomacy(native,2,6)
role(4)
diplomacy(native,2,7)
`;

const mandate = `
diplomacy(native,1,0)
diplomacy(native,2,4)
assert(queue:size()==1)
local pending=queue:get(0)
assert(pending.a==10001 and pending.b==10002 and pending:isFriend() and pending:getInitiator()=="Alice")
diplomacy(native,2,3)
assert(queue:size()==1)
queue:clear()
offers:put(pending:getCode(),pending)
diplomacy(native,0,3)
diplomacy(native,2,3)
offers:clear()
local function relation(code)
  local r=luajava.newInstance(pkg.."FactionRelation",10001,10002,code)
  relations:put(r:getCode(),r)
end
relation(1)
diplomacy(native,2,1)
diplomacy(native,1,4)
assert(queue:size()==1 and queue:get(0):isNeutral())
queue:clear()
relation(2)
diplomacy(native,0,2)
diplomacy(native,2,2)
assert(queue:isEmpty())
relations:clear()
local npc=allocate("org.schema.game.server.data.simulation.npc.NPCFaction")
local id=luajava.newInstance("java.lang.Integer",-9999998)
field(pkg.."Faction",npc,"factionId",id)
field(transform,body,"factionId",id)
factions:put(-9999998,npc)
local changes=luajava.newInstance("java.util.ArrayList")
field(m,manager,"relationsToAdd",changes)
diplomacy(native,2,10)
local _,env=scripts[16](native)
assert(env.parliament_alliance(native,"refuse",3)==11)
assert(env.parliament_alliance(native,"invalid",3)==8)
assert(env.parliament_alliance(native,"reputation",1.5)==8)
assert(queue:isEmpty() and changes:isEmpty())
assert(env.parliament_alliance(native,"force",3)==9)
assert(changes:size()==1 and changes:get(0):isFriend())
changes:clear()
assert(env.parliament_alliance(native,"reputation",1)==9)
assert(changes:size()==1 and changes:get(0):isFriend())
changes:clear()
assert(env.parliament_alliance(native,"native",3)==4)
assert(queue:size()==1 and changes:isEmpty())
queue:clear()
field(transform,body,"factionId",luajava.newInstance("java.lang.Integer",10002))
assert(env.parliament_alliance(native,"force",3)==4)
assert(queue:size()==1 and changes:isEmpty())
queue:clear()
`;

function campaign(project, fixture) {
  const calls = [];
  for (const [i,player] of fixture.ports.players.entries()) {
    calls.push('prepare(' + ['native','nativeOther'][i] + ',100,' + (player.inventory[5] ?? 0) + ')');
  }
  const senate = project.semantics.dialogues.at(-1).name === 'senate_Juno';
  if (senate) calls.push(parliament);
  const visits = fixture.steps.filter(step => step.kind !== 'play');
  const nodes = new Map(project.semantics.nodes.map(n => [n.id,n]));
  const choices = new Map(project.semantics.choices.map(c => [c.id,c.nodeRef]));
  const fieldChecks=new Map();
  // Every optional field action must reject a pilot before chapter entry.
  for (const [i,dialogue] of project.semantics.dialogues.entries()) {
    const field=nodes.get(dialogue.npcRef+'-field');
    if (!field) continue;
    const child=(owner,index)=>nodes.get(choices.get(owner.choiceRefs[index]));
    const menu=child(child(nodes.get(dialogue.rootNodeRef),0),2);
    const option=menu.choiceRefs.findIndex(id=>choices.get(id)===field.id);
    assert.ok(option>=0);
    assert.deepEqual(field.reactions.map(edge=>edge.code),[0,1,2,3,4]);
    const locked='enter(choose(choose(choose(scripts['+(i+1)+'](native),0),2),'+option+'),native,1)';
    calls.push(locked);
    fieldChecks.set(dialogue.npcRef,locked);
  }
  for (const row of fixture.expected) {
    const actor = fixture.actors[row.actor], ref = actor.npcDefinitionId;
    const target = actor.runtimePlayerId === fixture.ports.players[0].runtimePlayerId ? 'native' : 'nativeOther';
    if (row.kind === 'result') {
      const index = project.semantics.dialogues.findIndex(d => d.npcRef === ref);
      const visit = visits.shift();
      assert.equal(visit.actor,row.actor);
      assert.equal(visit.dialogueRef,project.semantics.dialogues[index].id);
      let state = 'scripts[' + (index + 1) + '](' + target + ')';
      let node = nodes.get(project.semantics.dialogues[index].rootNodeRef);
      while (visits[0]?.kind === 'choose') {
        const step = visits.shift();
        assert.equal(step.actor,row.actor);
        state = 'choose(' + state + ',' + step.index + ')';
        node = nodes.get(choices.get(node.choiceRefs[step.index]));
      }
      // A successful guard or purchase can lead directly to another callback.
      while (node.id !== row.nodeId) {
        state = 'enter(' + state + ',' + target + ',0)';
        node = nodes.get(node.reactions.find(edge => edge.code === 0).nodeRef);
      }
      calls.push('enter(' + state + ',' + target + ',' + row.code + ')');
      if (fieldChecks.has(ref) && row.nodeId===ref+'-gold') calls.push(fieldChecks.get(ref));
      if (fieldChecks.has(ref) && row.nodeId===ref+'-second') calls.push(fieldChecks.get(ref).replaceAll('native','nativeOther'));
      if (senate && row.nodeId === 'Juno-aDone') calls.push(mandate);
      if (senate && row.nodeId === 'Juno-gold') calls.push('diplomacy(native,2,7)');
    } else if (row.kind === 'credits') {
      const count = fixture.expected.find(r => r.kind === 'inventory' && r.actor === row.actor).value;
      calls.push('check(' + target + ',' + row.value + ',' + count + ')');
    }
  }
  assert.equal(visits.length,0);
  return calls.join('\n');
}

const actions = {
  polyglot: 'assert(choose(scripts[1](native),0):getMessage()~=nil)',
  routes: `local root=scripts[1](native)
    for i=0,1 do assert(choose(choose(root,i),0)==root) end`,
  balance: `for _,actor in ipairs({native,nativeOther}) do
    local text=enter(choose(scripts[1](actor),0),actor,0)
    assert(formatter:getFormatedMessage(text:getMessage()):find(tostring(actor:getEntity():getCredits()),1,true))
    assert(choose(text,0)~=nil)
  end`,
  clearance: `enter(enter(choose(scripts[1](native),0),native,0),native,0)
    enter(choose(scripts[1](nativeOther),0),nativeOther,-1)
    nativeOther:getEntity():setCredits(50)
    enter(enter(choose(scripts[1](nativeOther),0),nativeOther,0),nativeOther,-1)
    check(native,100,1);check(nativeOther,50,0)`,
  daily: `for _,actor in ipairs({native,nativeOther}) do
    enter(choose(scripts[1](actor),0),actor,0)
    enter(choose(scripts[1](actor),0),actor,1)
  end
  check(native,125,1);check(nativeOther,35,0)`,
  visits: `for _,actor in ipairs({native,nativeOther}) do
    enter(enter(choose(scripts[1](actor),0),actor,0),actor,0)
  end`,
  supplies: `for _,shop in ipairs(scripts) do
    enter(enter(enter(choose(shop(native),0),native,0),native,0),native,0)
    enter(choose(shop(nativeOther),0),nativeOther,-1)
  end
  check(native,35,3);check(nativeOther,10,0)`,
  recruits: `for _,actor in ipairs({native,nativeOther}) do
    local player=actor:getEntity()
    player:newNetworkObject();player:getNetworkObject():init();player:getNetworkObject():addObserversForFields()
    for i,hire in ipairs(scripts) do
      partner(actor,"HIRE_"..i)
      local state=choose(hire(actor),0)
      enter(state,actor,0);enter(state,actor,-2)
      assert(player:getPlayerAiManager():getCrew():size()==i)
    end
  end`,
  airlock: `local a=luajava.newInstance("NativeTollFixture","AirlockAlice",100)
    local b=luajava.newInstance("NativeTollFixture","AirlockBob",10)
    a:addGate()
    local body,npc=partner(a,"GATE")
    field("org.schema.game.common.data.creature.AICreature",body,"affinity",a.owner)
    field(dialogClass,b,"converationPartner",npc)
    local confirmation=enter(choose(scripts[1](a),0),a,2)
    a:consumeGate(true)
    enter(choose(confirmation,0),a,0)
    a:assertSaved(75,0);a:assertGateSaved(true)
    enter(choose(scripts[1](b),0),b,-2)
    assert(b:getEntity():getCredits()==10)
    b:getEntity():setCredits(60)
    enter(choose(scripts[1](b),0),b,1)
    assert(b:getEntity():getCredits()==60)`,
  shift: `local offset=luajava.bindClass("java.time.ZoneOffset").UTC
    local function route() return math.floor(luajava.bindClass("java.time.LocalTime"):now(offset):getMinute()/20) end
    for _,actor in ipairs({native,nativeOther}) do
      local root,env=scripts[1](actor)
      local code=route()
      assert(env.dispatch_shift(actor)==code)
      enter(choose(root,0),actor,code)
    end`,
  beacon: `for _,actor in ipairs({native,nativeOther}) do
    local root,env=scripts[1](actor)
    local day=math.floor(luajava.bindClass("java.lang.System"):currentTimeMillis()/86400000)
    local hash=0
    local id=actor:getEntity():getUniqueIdentifier()
    for i=1,#id do hash=(31*hash+id:byte(i))%4294967296 end
    if hash>=2147483648 then hash=hash-4294967296 end
    local code=(hash+day)%3
    assert(env.dispatch_beacon(nil)==-1 and env.dispatch_beacon(actor)==code)
    enter(choose(root,0),actor,code)
  end`,
  waiting: `local pkg="org.schema.game.common.data.player.dialog."
    local server=native:getEntity():getState()
    local container=luajava.newInstance("org.schema.schine.network.NetworkStateContainer",false,server)
    field("org.schema.schine.network.server.ServerState",server,"stateContainer",container)
    local timer=luajava.newInstance("org.schema.schine.graphicsengine.core.Timer")
    for i,owner in ipairs({native,nativeOther}) do
      local player=owner:getEntity()
      player:setId(100+i)
      local actor=luajava.newInstance(dialogClass,"wait",player,nil)
      local body,npc=partner(actor,"WAIT_"..i)
      body:setId(200+i)
      container:getLocalObjects():put(player:getId(),player)
      container:getLocalObjects():put(body:getId(),body)
      field("org.schema.game.common.data.creature.AIPlayer",npc,"health",luajava.newInstance("java.lang.Float",100))
      field("org.schema.game.common.data.creature.AIPlayer",npc,"conversationStates",luajava.newInstance("it.unimi.dsi.fastutil.objects.Object2ObjectOpenHashMap"))
      local manager=player:getPlayerConversationManager()
      local state=choose(scripts[1](actor),0)
      local machines=luajava.newInstance("java.util.HashMap")
      local program=luajava.newInstance(pkg.."DialogProgram",manager,false,machines)
      local machine=luajava.newInstance(pkg.."DialogStateMachine",actor,program,state)
      machines:put("default",machine); program:reinit(machines);actor:setCurrentProgram(program)
      local conversation=luajava.newInstance(pkg.."PlayerConversation",player,npc,manager)
      field(pkg.."PlayerConversation",conversation,"dialogAI",actor)
      field(pkg.."PlayerConversation",conversation,"currentState",state)
      field(pkg.."PlayerConversationManager",manager,"conversation",conversation)
      machine:update()
      assert(actor:getStateCurrent()==state)
      actor:updateOnActive(timer)
      if i==2 then
        assert(actor:getStateCurrent()==state)
        luajava.bindClass("java.lang.Thread"):sleep(5100)
        actor:updateOnActive(timer)
      end
      assert(actor:getStateCurrent()==output(state,T.DIALOG_HOOK,i-1))
    end`
};

test('project examples use installed dialogue states, callbacks, inventory, saves and isolated HSQLDB', {timeout:300000}, async context => {
  const scratch = mkdtempSync(join(tmpdir(),'npcc-projects-')), installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
  const run = args => {
    const result = spawnSync('java',args,{cwd:scratch,encoding:'utf8',timeout:45000,maxBuffer:16*1024*1024});
    assert.equal(result.error,undefined);
    assert.equal(result.status,0,result.stdout + result.stderr);
    return result.stdout;
  };
  try {
    assert.match(readFileSync('/srv/StarMade/data/config/BlockTypes.properties','utf8'),/^GREY_STANDARD_ARMOR=5\r?$/m);
    const files = ['../contracts/java/NativeHookFixture','java/GeneratedLuaTextFixture','java/NativeEconomyFixture',
      'java/NativePlayerSaveFixture','java/NativeCargoSaveFixture','java/NativeTollFixture'];
    run(['-m','jdk.compiler/com.sun.tools.javac.Main','-cp',installed,'-d',scratch,...files.map(p=>fileURLToPath(new URL(p+'.java',import.meta.url)))]);
    for (const key of Object.keys(sampleNames)) {
      let serial=0;
      const project=buildSample(key,{engine:'0.304.7',lua:'5.2',runtimeAbi:'native/v1',provider:'hsqldb-world/v1',sqlSchema:1},()=> 'native-' + ++serial,'fr');
      const scripts=project.semantics.dialogues.map(d=>{
        const result=compileProjectDialogue(project,d.id);
        assert.deepEqual(result.diagnostics,[]);
        return 'open(' + luaStringLiteral(result.lua) + ')';
      });
      const cases = project.semantics.quests.length ? project.semantics.scenarios.map(s=>campaign(project,s))
        : ['prepare(native,100,1);prepare(nativeOther,10,0)\n' + actions[key]];
      for (const [index,body] of cases.entries()) await context.test(key+' '+index,()=>{
        const toll = key==='airlock', id=key+'_'+index, path=join(scratch,id+'.lua');
        const fixture = toll ? ['NativeTollFixture',path,join(scratch,'entities')] : ['NativeEconomyFixture',path];
        const script=harness+(toll?'':'\ncatalog()')+'\nworld("'+id+'")\nlocal scripts={'+scripts.join(',')+'}\n'+body+
          '\nluajava.bindClass("org.hsqldb.DatabaseManager"):closeDatabases(0)\nreturn "'+(toll?'CARGO':'ECONOMY')+'_ASSERTIONS_COMPLETE"';
        writeFileSync(path,script);
        assert.match(run(['-ea','-Djava.io.tmpdir='+scratch,'-cp',scratch+':'+installed,...fixture]),/NATIVE_(TOLL|ECONOMY)_FIXTURE_COMPLETE/);
      });
    }
  } finally { rmSync(scratch,{recursive:true,force:true}); }
});
