import {odysseys} from './projectOdysseys.js';
import { createNpcProject } from '../../src/project/NpcProject.ts';
import { createIsolatedSimulationScenario } from '../../src/simulation/SimulationDefaults.ts';
import { authoringMessage as t } from './authoringMessages.js';

export const sagas = ['cordon','tug','debt',...odysseys];
const ports = ['Orion','Sirius','Vega','Lyra','Argo','Hydra','Cygnus','Draco','Perseus','Carina','Aries','Aquila'];
const runs = {cordon:['seal','openDock'], tug:['convoyRun','shuttleRun'], debt:['workRun','guarantee']};

// Each port owns a local chain. Its final contract also needs the neighbouring
// port's first clearance. Both first contracts remain independently accessible.
export function saga(key, targets, allocate, locale) {
  const title = t(key), project = createNpcProject(title, targets, allocate), data = project.semantics;
  const investigation = key === 'cordon', tow = key === 'tug';
  data.dialogueLocale = locale;
  const namespace = moduleId => {
    const id = 'scope-' + moduleId;
    data.namespaces.push({id, moduleId, projectId:'saga_' + key});
    return id;
  };
  const shared = namespace('shared');
  const hints = project.presentation.navigation.hints = {};
  for (const [i,port] of ports.entries()) {
    const next = ports[(i+1)%ports.length], dialogueRef = 'radio-' + port;
    data.npcs.push({id:port,name:port,dialogueRefs:[dialogueRef]});
    data.dialogues.push({id:dialogueRef,name:key+'_'+port,npcRef:port,namespaceRef:namespace(port.toLowerCase()),
      rootNodeRef:'root-'+port,persistence:{profile:'hsqldb-world/v1',tables:[],features:['campaigns']}});
    const text = (id,value) => {
      const ref = 'txt-'+id;
      data.texts.push({id:ref,key:ref,values:{[locale]:value},placeholders:[]});
      return ref;
    };
    function node(id,line,entry={},reactions=[]) {
      const row = {id, dialogueRef,enabled:true,kind:'text',textRef:text(id,line),duration:0,choiceRefs:[],reactions,opaqueRef:null,entry};
      data.nodes.push(row);
      return row;
    }
    function option(owner,label,target) {
      const id = 'opt-'+owner.id+'-'+owner.choiceRefs.length;
      owner.choiceRefs.push(id);
      data.choices.push({id,ownerNodeRef:owner.id,nodeRef:target,textRef:text(id,label),enabled:true});
    }
    const root = node('root-'+port,port+' · '+t(key+'Brief'));
    hints[dialogueRef] = t(key+'Brief')+'\n'+port+' 1 → 2 → 3 · '+next+' 1 + '+port+' 3 → 4';
    for (let j=1;j<=4;j++) {
      const id = port+j, label = port+' '+j, stage = suffix => id+'-'+suffix;
      const stages = ['ready','left','right','audit'].map(stage);
      const prerequisites = [];
      if (j>1) prerequisites.push({questRef:port+(j-1),status:'complete'});
      if (j===4) prerequisites.push({questRef:next+'1',status:'complete'});
      const definition = {version:1,initialStageRef:stages[0],repeatability:'after-terminal',cooldownMs:60000,
        prerequisites, objectives:[],rewards:[],transitions:[]};
      data.quests.push({id,name:label,namespaceRef:shared,storageKey:id.toLowerCase(),profile:'structured-quest/v1',
        stages:stages.map(id=>({id,name:id,legacyStep:null})),stageRefs:stages,definition});
      const menu = (name,line) => node(stage(name),line,{menuKind:'npc_say_menu'});
      const required = prerequisites.map(p=>p.questRef).join(' + ');
      const brief = menu('brief', label+' · '+(required || t('sampleStart')));
      option(root,label,brief.id);
      function action(owner,name,prompt,kind,from,to,result,checks=[],credits=0,count=0) {
        const transitionRef = stage(name), ref = 'act-'+transitionRef;
        const objectiveRefs = checks.map((check,index)=>{
          const id = 'check-'+transitionRef+'-'+index;
          definition.objectives.push({id,name:prompt,stageRef:from,...check});
          return id;
        });
        const rewardRef = credits ? 'pay-'+transitionRef : null;
        if (credits) definition.rewards.push({id:rewardRef,name:prompt,credits,typeId:count?5:0,count,reputationNpcRef:port,reputationDelta:1});
        definition.transitions.push({id:transitionRef,name:prompt,kind,npcRefs:[port],fromStageRef:from,toStageRef:to,objectiveRefs,rewardRef});
        option(owner,prompt,ref);
        node(ref,t('sampleChecking'),{action:{kind:'campaign-transition',questRef:id,transitionRef}},
          [{code:0,nodeRef:'ok-'+ref},{code:1,nodeRef:'no-'+ref}]);
        node('ok-'+ref,result);
        node('no-'+ref,label+' · '+t('sampleBlocked'));
      }
      const [ready,left,right,audit] = stages;
      const manifest = 101+4*i+j, mismatch = (i+j)%3===1;
      const cargo = j+i%3, guarantee = 80+20*(j-1)+i;
      const a = investigation ? 'manifestRead' : runs[key][0], b = investigation ? 'scanRead' : runs[key][1];
      action(brief,'start',t('sampleStart'),'start',null,ready,t(a)+' / '+t(b));
      const routes = menu('routes',investigation?t('sealRule'):t(key+'Brief'));
      option(brief,t('sampleProceed'),routes.id);
      const finish = t(investigation?'sagaVerdict':'sagaClose');
      const claim = menu('claim',label+' · '+finish);
      option(brief,finish,claim.id);
      action(brief,'stop',t('withdraw'),'abandon',ready,null,t('sagaRetry'));
      for (const [side,branch] of [left,right].entries()) {
        const route = t(runs[key][side]), other = t(side?a:b);
        const records = [t(a)+' '+manifest,t(b)+' '+(manifest+Number(mismatch))];
        const material = tow || !side;
        const quantity = side ? 1 : cargo;
        const need = material ? t('handOver')+' '+quantity+' × #5' : t('showOnly')+' '+guarantee+' cr';
        const checks = material ? [{kind:'deliver-items',typeId:5,count:quantity}] : [{kind:'credits',amount:guarantee}];
        const pay = 20+j*5+i+(side?0:20), bonus = tow && side ? 2 : 0;
        const reward = '+'+pay+' cr'+(bonus?' +2 × #5':'');
        if (investigation) {
          action(routes,'read'+side,t(side?b:a),'advance',ready,branch,records[side]+' → '+other);
          action(routes,'cross'+side,other+' ← '+t(side?b:a),'advance',branch,audit,records[1-side]+' / '+records[side]+' · '+t('sealRule'));
          const correct = Boolean(side)!==mismatch;
          action(claim,'verdict'+side,route,correct?'complete':'fail',audit,null,correct?reward:t('sagaRetry'),[],correct?pay:0);
        } else {
          const offer = menu('offer'+side,route+' · '+need+' → '+reward);
          option(routes,route,offer.id);
          action(offer,'sign'+side,t('sampleYes'),'advance',ready,branch,need);
          action(offer,'submit'+side,need,'advance',branch,audit,reward+' → '+finish,checks,pay,bonus);
          if (!side) action(offer,'transfer0',t(runs[key][1]),'advance',left,right,t(runs[key][1]));
          action(offer,'abort'+side,t('withdraw'),'abandon',branch,null,t('sagaRetry'));
        }
      }
      if (!investigation) action(claim,'finish',t('sampleYes'),'complete',audit,null,label+' ✓');
    }
  }
  replay(project,key,allocate);
  return project;
}

function replay(project,key,allocate) {
  const data = project.semantics;
  const fixture = createIsolatedSimulationScenario(allocate(),data.dialogues[0].id,ports[0],project.project.name);
  const {ports:world,steps,expected} = fixture;
  world.catalog.blockIds.push(5);
  world.npcs = ports.map(id=>({...world.npcs[0],npcId:'body-'+id,definitionId:id}));
  fixture.actors = {};
  for (const [i,player] of world.players.entries()) {
    const {playerId,runtimePlayerId,worldId}=player;
    player.inventory[5]=i?1:3;
    let actor;
    function visit(path,name,code) {
      actor = 'pilot-'+steps.length;
      fixture.actors[actor]={playerId,runtimePlayerId,worldId,npcId:'body-Orion',npcDefinitionId:'Orion'};
      steps.push({kind:'enter',actor,dialogueRef:'radio-Orion',invocationId:'visit-'+actor},{kind:'play',actor});
      for (const index of path) steps.push({kind:'choose',actor,index},{kind:'play',actor});
      expected.push({kind:'result',actor,nodeId:'act-Orion'+(path[0]+1)+'-'+name,code});
    }
    visit([1,0],'start',1);
    visit([0,0],'start',0);
    if (key==='cordon') {
      visit([0,1,i*2],'read'+i,0);
      visit([0,2,i],'verdict'+i,1);
      visit([0,1,i*2+1],'cross'+i,0);
      visit([0,2,i],'verdict'+i,0);
    } else {
      visit([0,1,0,0],'sign0',0);
      if (i) visit([0,1,0,2],'transfer0',0);
      visit([0,1,i,1],'submit'+i,0);
      visit([0,2,0],'finish',0);
    }
    visit([1,0],'start',key==='cordon' && i ? 1:0);
    const left = key==='cordon'?player.inventory[5]:i ? (key==='tug'?2:1):2;
    expected.push({kind:'credits',actor,value:i?(key==='cordon'?100:125):145},{kind:'inventory',actor,typeId:5,value:left});
  }
  data.scenarios.push(fixture);
}
