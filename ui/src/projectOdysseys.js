import {encounter} from './projectEncounters.js';
import {senateDiplomacy} from './projectDiplomacy.js';
import {createNpcProject} from '../../src/project/NpcProject.ts';
import {createIsolatedSimulationScenario} from '../../src/simulation/SimulationDefaults.ts';
import {authoringMessage as t} from './authoringMessages.js';

// Stages belong to the quest, while memories and timers belong to the station.
// A player can revisit a station without resetting a decision or a reward.
const stories = {
  senate: ['Iona Borel Cleo Dom Eve Fenn Gala Hadi Ina Kira Leon Mo Nara Oren Pia Juno','Sign','Local','memory','reputation'],
  tides: ['Nautilus Delta Nereid Foam Coral Abyss Reef Siren Lagoon Trench Tide Pearl Kelp Cove Shelf Atlantis','Dive','Dry','cooldowns','memory'],
  choir: ['Do Re Mi Fa Sol La Si Octave Coda Alto Tenor Bass Chord Pulse Wave Echo','Sync','Echo','world-state','memory'],
  archiveRun: ['Ada Bram Ciro Dora Ezra Fay Grey Hope Iris Kai Lia Max Nell Ora Pax Jude','Voice','Secret','memory'],
  glass: ['Seed Moss Fern Root Leaf Spore Bloom Rain Grove Oak Ash Lily Pine Elm Fruit Eden','Convoy','Bypass','stock','stock-purchases','cooldowns','daily-reward'],
  derby: ['Keel Wake Drift Rust Reef Hull Rift Forge Flare Wing Mast Gale Storm Bow Anchor Haven','Extract','Rescue','stock','stock-purchases','cooldowns','memory']
};
export const odysseys = Object.keys(stories);
const word = name => t('odyssey'+name);
const saved = (read,value=true,operator='==') => ({kind:'persistent',read,value,operator});
const flag = flagName => saved({kind:'flag',flagName});
const number = key => ({kind:'memory-number',key,defaultValue:0});
const all = (...operands) => ({kind:'all',operands});
const any = (...operands) => ({kind:'any',operands});
const not = operand => ({kind:'not',operand});
const funds = amount => ({kind:'credits',operator:'>=',amount});
const armor = count => ({kind:'inventory',typeId:5,count});
const deliver = count => ({kind:'deliver-items',typeId:5,count});
const hold = count => ({kind:'hold-items',typeId:5,count});
const setFlag = (flagName,value) => ({kind:'flag-set',flagName,value});
const set = (key,value) => ({kind:'memory-set',key,value});
const increment = key => ({kind:'memory-increment',key,amount:1});
const timer = actionId => ({kind:'cooldown-active',actionId});
const left = actionId => ({kind:'cooldown-remaining',actionId});
const table = 'VOICES';
const columns = '"PLAYER" VARCHAR(255) PRIMARY KEY, "FRAGMENTS" INTEGER';
const record = {kind:'memory-text',key:'signature',defaultValue:''};
const fragments = {kind:'table-number',table,column:'FRAGMENTS',defaultValue:0};

export function odyssey(key,targets,allocate,locale) {
  const [roster,primary,alternative,...features] = stories[key], cast = roster.split(' ');
  const sharedEncounter=['derby','glass','choir'].includes(key);
  if (sharedEncounter && key!=='choir') features.push('world-state');
  const project = createNpcProject(t(key),targets,allocate), data = project.semantics;
  const hints = project.presentation.navigation.hints = {};
  data.dialogueLocale = locale;
  const namespace = moduleId => {
    const id = 'scope-'+moduleId;
    data.namespaces.push({id,moduleId,projectId:'voyage_'+key.toLowerCase()});
    return id;
  };
  const shared = namespace('shared'), acts=t(key+'Acts').split('~');
  for (const [i,npc] of cast.entries()) {
    const dialogueRef = 'radio-'+npc, prefix = npc+'-', chapter = word('Act')+' '+String(i+1).padStart(2,'0')+' · '+npc;
    const final = i===cast.length-1, next = final ? word('End') : cast[i+1];
    const quest = id => 'journey-'+id;
    const last = i ? cast[i-1] : '';
    const rootNodeRef = prefix+'root';
    data.npcs.push({id:npc,name:chapter,dialogueRefs:[dialogueRef]});
    data.dialogues.push({id:dialogueRef,name:key+'_'+npc,npcRef:npc,namespaceRef:namespace(npc.toLowerCase()),rootNodeRef,
      persistence:{profile:'hsqldb-world/v1',tables:key==='archiveRun'?[{name:table,columns}]:[],features:['campaigns',...features]}});
    let serial=0;
    function text(id,line) {
      const ref='line-'+id;
      data.texts.push({id:ref,key:ref,values:{[locale]:line},placeholders:line.includes('%s')?[{name:'value',type:'number'}]:[]});
      return ref;
    }
    function node(name,line,entry={},edges=[]) {
      const id=prefix+name;
      const row={id,dialogueRef,enabled:true,kind:'text',textRef:text(id,line),duration:0,choiceRefs:[],opaqueRef:null,entry:structuredClone(entry),
        reactions:edges.map(([code,target])=>({code,nodeRef:target.id}))};
      data.nodes.push(row);
      return row;
    }
    const leaf = line => node('line'+ ++serial,line);
    function option(owner,label,target) {
      const id='reply-'+owner.id+'-'+owner.choiceRefs.length;
      owner.choiceRefs.push(id);
      data.choices.push({id,ownerNodeRef:owner.id,nodeRef:target.id,textRef:text(id,label),enabled:true});
      return target;
    }
    const menu=(owner,label,line)=>option(owner,label,node('menu'+ ++serial,line,{menuKind:'npc_say_menu'}));
    function branch(owner,label,condition,yes,no) {
      option(owner,label,node('check'+ ++serial,t('sampleChecking'),{condition},[[0,leaf(yes)],[-1,leaf(no)]]));
    }
    function write(owner,label,action,result) {
      option(owner,label,node('write'+ ++serial,t('sampleChecking'),{action},[[0,leaf(result)]]));
    }
    function display(owner,label,read) {
      const line=label+' · %s', target=leaf(line);
      option(owner,label,node('read'+ ++serial,t('sampleChecking'),{display:{read,transform:'identity',nodeRef:target.id,text:line,duration:0}},[[0,target]]));
    }
    function mission(id,prerequisites,stages,name) {
      const stageRefs=stages.map(s=>id+'-'+s);
      const definition={version:1,initialStageRef:stageRefs[0],repeatability:'never',cooldownMs:0,prerequisites,
        objectives:[],rewards:[],transitions:[]};
      data.quests.push({id,name,namespaceRef:shared,storageKey:id.toLowerCase(),profile:'structured-quest/v1',
        stages:stageRefs.map(s=>({id:s,name:s,legacyStep:null})),stageRefs,definition});
      return function transition(owner,tag,label,from,to,result,checks=[],credits=0,count=0,guard=null) {
        const transitionRef=id+'-via-'+tag, source=from && id+'-'+from;
        const objectiveRefs=checks.map((check,index)=>{
          const ref='obj-'+transitionRef+'-'+index;
          definition.objectives.push({id:ref,name:label,stageRef:source,...check});
          return ref;
        });
        const rewardRef=credits?'pay-'+transitionRef:null;
        if (credits) definition.rewards.push({id:rewardRef,name:label,credits,typeId:count?5:0,count,
          reputationNpcRef:key==='senate'?npc:null,reputationDelta:key==='senate'?1:0});
        definition.transitions.push({id:transitionRef,name:label,kind:!from?'start':to?'advance':'complete',npcRefs:[npc],
          fromStageRef:source,toStageRef:to && id+'-'+to,objectiveRefs,rewardRef});
        const action={kind:'campaign-transition',questRef:id,transitionRef};
        const effect=node(tag,t('sampleChecking'),{action},[[0,leaf(result)],[1,leaf(chapter+' · '+word('Guide'))]]);
        option(owner,label,guard?node('guard-'+tag,t('sampleChecking'),{condition:guard},[[0,effect],[-1,leaf(word('Guide')+' · + '+label)]]):effect);
      };
    }
    const scene=acts[Math.floor(i/4)];
    const root=node('root',chapter+' · '+scene);
    const quantity=1+i%3, fee=8+i, price=key==='derby'?5:fee;
    const pathA=word(primary), pathB=word(alternative);
    const checkpoint=i>0 && i%4===0;
    const instructions=scene+'\n'+word('Help')+'\n'+(last?last+(checkpoint?' ★ '+word('Aid'):'')+' → ':'')+npc+' → '+next;
    const story=menu(root,chapter,instructions);
    const prep=menu(root,'+ '+word('Ready'),t(key+'Brief'));
    const log=menu(root,word('Log'),instructions);
    const side=menu(root,'★ '+word('Aid'),t('showOnly')+' '+quantity+' × #5');
    const before=last?[{questRef:quest(last),status:'complete'}]:[];
    if (checkpoint) before.push({questRef:'aid-'+last,status:'complete'});
    const stages=['fork','a','b','safe','home'];
    if (key==='derby') stages.push('raft');
    const main=mission(quest(npc),before,stages,chapter);
    const bonus=mission('aid-'+npc,[{questRef:quest(npc),status:'complete'}],['open','supply','escort'],word('Aid')+' · '+npc);
    const route=menu(story,'I · '+word('Path'),pathA+' / '+pathB);
    main(route,'start',t('sampleStart'),null,'fork','II · '+pathA+' / '+pathB);
    const choice=menu(story,'II · '+word('Path'),t(key+'Brief'));
    const resolve=menu(story,'III · '+word('Finish'),chapter+' · '+t('showOnly')+' #5');
    const finish=menu(story,'IV · '+t('sagaClose'),npc+' → '+next);
    let requirement,guide;
    const audit=menu(log,word('Read'),chapter);
    const device=menu(prep,'A · '+pathA,pathA);
    const fallback=menu(prep,'B · '+pathB,pathB);
    const journal=menu(log,word('Log'),chapter);
    const ready=word('Ready')+' → II · '+pathA;
    const supply=t('handOver')+' '+quantity+' × #5';
    const signal=String(17+i*7), call='tone_'+npc;
    const trust={kind:'reputation',npcId:npc};
    const shopId='depot_'+npc, stock={kind:'stock',shopId,typeId:5};
    if (key==='senate') {
      guide=word('Pledge')+' + '+word('Trust')+' ≥ '+quantity;
      requirement=all(flag('pledge'),saved(trust,quantity,'>='));
      write(device,word('Pledge'),setFlag('pledge',true),word('Vote'));
      write(device,word('Vote'),{kind:'reputation-add',npcId:npc,amount:1},word('Trust')+' +1');
      write(fallback,word('Local'),setFlag('pledge',false),pathB);
      write(fallback,word('Reset'),{kind:'reputation-reset',npcId:npc},word('Trust')+' 0');
      branch(audit,word('Pledge'),flag('pledge'),word('Vote'),word('Pledge'));
      branch(audit,word('Trust'),saved(trust,quantity,'>='),pathA,pathB);
      display(journal,word('Trust'),trust);
      if (last) {
        const previous={kind:'reputation',npcId:last};
        display(journal,last+' · '+word('Trust'),previous);
        requirement=all(requirement,saved(previous,1,'>='));
        guide+=' + '+last+' ≥ 1';
      }
    } else if (key==='tides') {
      guide=word('Clock')+' + '+word('Air');
      requirement=all(saved(timer('dive')),flag('air'));
      write(device,word('Clock'),{kind:'cooldown-set',actionId:'dive',durationMs:90000},word('Air'));
      write(device,word('Air'),setFlag('air',true),ready);
      write(fallback,word('Reset'),{kind:'cooldown-clear',actionId:'dive'},pathB);
      write(fallback,word('Dry'),setFlag('air',false),supply);
      branch(audit,word('Clock'),saved(left('dive'),15000,'>='),word('Dive'),word('Clock'));
      branch(audit,word('Air'),flag('air'),pathA,pathB);
      display(journal,word('Clock')+' (ms)',left('dive'));
      const health={kind:'player-value',property:'health'};
      display(journal,'HP',health);
      const wait={condition:{kind:'observed',read:health,operator:'>=',value:50},intervalMs:250,
        timeoutMs:5000,profile:'native-conversation/v1',cancellation:'owner-or-explicit'};
      option(device,'HP ≥ 50 · 5 s',node('pulse',word('Air'),{wait},
        [[0,leaf(ready)],[1,leaf(t('sampleExpired'))],[2,leaf(t('sampleUnavailable'))],[3,leaf(t('sampleCancelled'))]]));
    } else if (key==='choir') {
      const tuned=saved({kind:'world-text',key:call,defaultValue:''},signal);
      const echo=saved({kind:'memory-text',key:call,defaultValue:''},signal);
      guide=word('Signal')+' / '+word('Echo')+' · '+signal;
      const chorus=last?all(tuned,saved({kind:'world-text',key:'tone_'+last,defaultValue:''},String(10+i*7))):tuned;
      requirement=any(chorus,echo);
      if (last) guide+=' + '+last;
      write(device,word('Signal')+' '+signal,{kind:'world-set',key:call,value:signal},ready);
      write(device,word('Mute'),{kind:'world-set',key:call,value:'off'},pathB);
      write(fallback,word('Echo'),set(call,signal),ready);
      write(fallback,word('Reset'),set(call,'off'),guide);
      branch(audit,word('Signal'),tuned,ready,word('Mute'));
      branch(audit,word('Echo'),echo,ready,guide);
      write(device,word('Log'),{kind:'hud-message',messageType:'info',text:npc+' → '+next+' · '+signal},guide);
      branch(journal,word('Log'),saved({kind:'memory-exists',key:call}),word('Echo'),word('Signal'));
    } else if (key==='archiveRun') {
      guide=word('Name')+' '+npc+' + '+word('Fragment')+' × '+(i+1);
      const named=saved(record,npc), full=saved(fragments,i+1,'>=');
      requirement=all(all(named,full),not(flag('sealed')));
      write(device,word('Name')+' '+npc,set('signature',npc),guide);
      const collect=node('collect',t('sampleChecking'),{action:{kind:'table-increment',table,column:'FRAGMENTS',amount:1}},[[0,leaf(word('Fragment')+' +1')]]);
      option(device,word('Fragment'),node('transcribe',guide,{condition:all(named,not(full))},[[0,collect],[-1,leaf(guide)]]));
      write(fallback,word('Secret'),setFlag('sealed',true),pathB);
      write(fallback,word('Reset'),setFlag('sealed',false),guide);
      branch(audit,word('Name'),all(saved({kind:'table-exists',table}),named),npc,guide);
      branch(audit,word('Secret'),flag('sealed'),pathB,pathA);
      display(journal,word('Fragment'),fragments);
    } else {
      const race=key==='derby', lot=race?1:3;
      guide=word('Stock')+' → '+t('sampleBuy')+' · '+price+' cr';
      requirement=race?flag('pass'):armor(quantity);
      write(device,word('Stock'),{kind:'stock-initialize',shopId,typeId:5,count:lot},guide);
      const bought=race?node('pass',word('Shortcut'),{action:setFlag('pass',true)},[[0,leaf(ready)]]):leaf(t('sampleSold'));
      const purchase={kind:'stock-purchase',shopId,typeId:5,count:1,price,cooldownId:'purchase',cooldownMs:1000};
      option(device,t('sampleBuy')+' · '+price+' cr',node('buy',t('sampleChecking'),{action:purchase},[[0,bought],[1,leaf(t('sampleRefused')+' → '+pathB)]]));
      if (race) {
        branch(fallback,word('Shortcut'),flag('pass'),ready,pathB);
        write(fallback,word('Rescue'),increment('rescues'),pathB);
        display(journal,word('Rescue'),number('rescues'));
      } else {
        option(fallback,t('sampleDaily'),node('daily',t('sampleChecking'),{action:{kind:'daily-reward',actionId:'relief',credits:25,durationMs:86400000}},
          [[0,leaf(t('samplePaid'))],[1,leaf(t('sampleLater'))]]));
        branch(fallback,word('Bypass'),funds(price),guide,pathB);
      }
      branch(audit,word('Stock'),saved(stock,1,'>='),guide,pathB);
      branch(audit,t('sampleBuy'),all(not(saved(timer('purchase'))),funds(price)),guide,t('sampleLater'));
      display(journal,word('Stock'),stock);
    }
    data.texts.find(row=>row.id===device.textRef).values[locale]=guide;
    hints[dialogueRef]=instructions+'\nA · '+guide+'\nB · '+pathB;
    option(route,word('Read'),leaf(guide+' / '+pathB));
    branch(choice,word('Read'),requirement,ready,guide);
    main(choice,'first','A · '+pathA,'fork','a','III · '+pathA,[],0,0,requirement);
    const costly=['senate','tides'].includes(key);
    const seal=key==='archiveRun'?flag('sealed'):null;
    main(choice,'second','B · '+pathB+(costly?' · '+supply:''),'fork','b','III · '+pathB,costly?[deliver(quantity)]:[],0,0,seal);
    const cargo=key==='glass'?quantity:key==='derby'?1:0;
    main(resolve,'aDone',pathA+(cargo?' · '+t('handOver')+' '+cargo+' × #5':''),'a','home','IV · '+pathA,cargo?[deliver(cargo)]:[],0,0,key==='tides'?requirement:null);
    if (key==='derby') {
      const rescue=word('Rescue')+' × '+(quantity+1)+' · #5';
      data.texts.find(row=>row.id===fallback.textRef).values[locale]=rescue;
      main(resolve,'rescue',rescue,'b','raft','III · '+word('Finish'),[hold(1)],0,0,saved(number('rescues'),quantity+1,'>='));
      main(resolve,'land',word('Finish'),'raft','safe','IV · '+pathB);
    } else main(resolve,'bDone',pathB,'b','safe','IV · '+pathB);
    main(resolve,'detour',word('Bypass')+' → '+pathB,'a','b','III · '+pathB,costly?[deliver(quantity)]:[],0,0,seal);
    const pay=final?250:30+i;
    const destination=ending=>final?acts[ending]:(i%4===3?'★ '+word('Aid')+' → ':'')+next;
    main(finish,'gold',pathA+' +'+pay+' cr','home',null,pathA+' · '+destination(4)+' +'+pay+' cr',[],pay);
    main(finish,'silver',pathB+' +15 cr +1 × #5','safe',null,pathB+' · '+destination(5)+' +15 cr +1 × #5',[],15,1);
    if (key!=='senate') {
      const customEffect=encounter(key,npc,signal,scene,quantity);
      const label=t('field'+key);
      const reservation=sharedEncounter
        ? {kind:'world-text',key:'encounter/'+npc,defaultValue:''}
        : {kind:'memory-text',key:'encounter/'+npc,defaultValue:''};
      branch(audit,label,saved(reservation,''),'III · A · '+label,t('fieldUsed'));
      const edges=customEffect.contract.results.map(({code,meaning})=>[code,leaf(t('field'+(code===0?key+'Done':meaning)))]);
      option(resolve,label,node('field',t('sampleChecking'),{customEffect},edges));
      hints[dialogueRef]+='\nIII · A · '+label+' — '+t('field'+key+'Done');
    }
    if (key==='senate' && final) {
      const embassy=menu(finish,t('dipTitle'),t('dipHelp'));
      hints[dialogueRef]+='\nIV · '+t('dipHelp')+'\n'+t('dipPolicy');
      for (const action of ['status','peace','alliance']) {
        const customEffect=senateDiplomacy(action);
        const edges=customEffect.contract.results.map(({code,meaning})=>[code,leaf(t('dip'+meaning))]);
        option(embassy,t('dip'+action),node(action,t('sampleChecking'),{customEffect},edges));
      }
    }
    branch(prep,word('Read'),requirement,ready,guide);
    display(journal,'cr',{kind:'player-value',property:'credits'});
    branch(log,word('Aid'),armor(quantity),word('Aid')+' ✓',t('samplePoor')+' · #5');
    const help=menu(side,word('Aid'),supply);
    bonus(side,'assist',t('sampleStart'),null,'open',supply+' / '+word('Rescue'));
    bonus(help,'give',supply,'open','supply',t('sagaClose'),[deliver(quantity)]);
    bonus(help,'escort',word('Rescue'),'open','escort',t('sagaClose'),[hold(quantity)]);
    bonus(side,'donor',t('sagaClose')+' · '+t('handOver'),'supply',null,'+'+(quantity*10)+' cr',[],quantity*10);
    bonus(side,'pilot',t('sagaClose')+' · '+word('Rescue'),'escort',null,'+1 × #5',[],1,1);
  }
  playthrough(project,key,cast,allocate);
  return project;
}

// Reuse one actor per player and port. Each conversation has a fresh invocation.
// The last callback is the oracle for a visit, including chained guards and purchases.
function playthrough(project,key,cast,allocate) {
  const data=project.semantics;
  const fixture=createIsolatedSimulationScenario(allocate(),data.dialogues[0].id,cast[0],project.project.name);
  const {ports:world,steps,expected}=fixture;
  world.catalog.blockIds.push(5);
  world.npcs=cast.map(id=>({...world.npcs[0],npcId:'body-'+id,definitionId:id}));
  fixture.actors={};
  const nodes=new Map(data.nodes.map(n=>[n.id,n])), choices=new Map(data.choices.map(c=>[c.id,c.nodeRef]));
  for (const [pilot,player] of world.players.entries()) {
    const {playerId,runtimePlayerId,worldId}=player;
    player.inventory[5]=40;
    for (const [i,npc] of cast.entries()) {
      const actor='pilot-'+pilot+'-'+npc;
      fixture.actors[actor]={playerId,runtimePlayerId,worldId,npcId:'body-'+npc,npcDefinitionId:npc};
      function visit(path,name,code=0) {
        const dialogue=data.dialogues[i];
        let nodeId=dialogue.rootNodeRef;
        steps.push({kind:'enter',actor,dialogueRef:dialogue.id,invocationId:'visit-'+steps.length},{kind:'play',actor});
        for (const index of path) {
          steps.push({kind:'choose',actor,index},{kind:'play',actor});
          nodeId=choices.get(nodes.get(nodeId).choiceRefs[index]);
        }
        expected.push({kind:'result',actor,nodeId:name?npc+'-'+name:nodeId,code});
      }
      visit([0,0,0],'start');
      if (!pilot) {
        visit([1,0,0]);
        if (key==='senate') {
          for (let vote=0;vote<=i%3;vote++) visit([1,0,1]);
        } else if (key==='derby') visit([1,0,1],'pass');
        else if (key==='archiveRun') visit([1,0,1],'collect');
        else if (key!=='choir') visit([1,0,1]);
        visit([0,1,1],'first');
        visit([0,2,0],'aDone');
        visit([0,3,0],'gold');
      } else {
        if (key==='derby') {
          visit([1,0,0]);
          visit([1,0,1],'buy',1);
        }
        if (key==='archiveRun') visit([1,1,0]);
        if (key==='choir') visit([1,2]);
        visit([0,1,2],'second');
        if (key==='derby') {
          for (let raft=0;raft<2+i%3;raft++) visit([1,1,1]);
          visit([0,2,1],'rescue');
          visit([0,2,2],'land');
        } else visit([0,2,1],'bDone');
        visit([0,3,1],'silver');
      }
      if (i%4===3 && i<cast.length-1) {
        visit([3,1],'assist');
        visit([3,0,1],'escort');
        visit([3,3],'pilot');
      }
    }
    const actor='pilot-'+pilot+'-'+cast.at(-1);
    const fees={derby:80,glass:248};
    const used=pilot?(['senate','tides'].includes(key)?31:0):key==='glass'?15:0;
    expected.push({kind:'credits',actor,value:pilot?343:908-(fees[key]??0)},
      {kind:'inventory',actor,typeId:5,value:43+(pilot?16:0)-used});
  }
  data.scenarios.push(fixture);
}
