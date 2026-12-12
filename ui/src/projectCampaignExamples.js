import { createNpcProject } from '../../src/project/NpcProject.ts';
import { createIsolatedSimulationScenario } from '../../src/simulation/SimulationDefaults.ts';
import { authoringMessage as t } from './authoringMessages.js';

// Each encounter is a deployable NPC. The explicit reply commits the transition.
// The two routes share one stage, so the first successful handover locks the other.
export function campaignSample(key, title, targets, allocate, locale) {
  const project = createNpcProject(title, targets, allocate), data = project.semantics;
  data.dialogueLocale = locale;
  const namespace = moduleId => {
    const id = 'ns-' + moduleId;
    data.namespaces.push({id, moduleId, projectId:'demo_' + key});
    return id;
  };
  const shared = namespace('shared');
  const prompts = {Delta:'sampleStart', Atlas:'sampleGive', Mira:'sampleHold', Vega:'samplePay', Sol:'samplePay',
    Nova:'sampleStart', Echo:'sampleFollow', Beacon:'sampleStart', Pax:'sampleCheckFunds', Lux:'sampleStop',
    Iris:'sampleDeliveryHand', Ash:'sampleFail', Ray:'samplePay'};
  function quest(id, label, stageRefs, prerequisites, repeatability, cooldownMs) {
    const definition = {version:1, initialStageRef:stageRefs[0], repeatability, cooldownMs, prerequisites,
      objectives:[], rewards:[], transitions:[]};
    data.quests.push({id, name:label, namespaceRef:shared, storageKey:id, profile:'structured-quest/v1',
      stages:stageRefs.map(id => ({id, name:id, legacyStep:null})), stageRefs, definition});
    return {id, definition};
  }
  function encounter(mission, npc, kind, from, to, line, requirements = [], credits = 0, count = 0) {
    const rules = mission.definition, transitionRef = 'visit-' + npc, name = key + '_' + npc;
    const objectiveRefs = requirements.map((requirement,i) => {
      const id = 'check-' + npc + i;
      rules.objectives.push({id, name:npc + ' · ' + requirement.kind, stageRef:from, ...requirement});
      return id;
    });
    const rewardRef = credits ? 'pay-' + npc : null;
    if (credits) rules.rewards.push({id:rewardRef, name:npc + ' +' + credits, credits, typeId:count ? 5 : 0,
      count, reputationNpcRef:npc, reputationDelta:2});
    rules.transitions.push({id:transitionRef, name:npc, kind, npcRefs:[npc], fromStageRef:from, toStageRef:to, objectiveRefs, rewardRef});
    const contact = 'contact-' + npc, dialogueRef = 'dialogue-' + npc, rootNodeRef = 'root-' + npc;
    data.npcs.push({id:npc, name:npc, dialogueRefs:[dialogueRef]});
    data.dialogues.push({id:dialogueRef, name, npcRef:npc, namespaceRef:namespace(npc.toLowerCase()), rootNodeRef:contact,
      persistence:{profile:'hsqldb-world/v1', tables:[], features:['campaigns']}});
    function node(id, text, entry, reactions) {
      const textRef = 'text-' + id;
      data.texts.push({id:textRef,key:textRef,values:{[locale]:text},placeholders:[]});
      data.nodes.push({id, dialogueRef, enabled:true, kind:'text', textRef, duration:0, choiceRefs:[], reactions, opaqueRef:null, entry});
    }
    node(contact, npc + ' · ' + t(prompts[npc]), {}, []);
    const choice = 'confirm-' + npc, textRef = 'label-' + npc;
    data.nodes.at(-1).choiceRefs.push(choice);
    data.texts.push({id:textRef,key:textRef,values:{[locale]:t('sampleYes')},placeholders:[]});
    data.choices.push({id:choice,ownerNodeRef:contact,nodeRef:rootNodeRef,textRef,enabled:true});
    node(rootNodeRef, t('sampleChecking'), {action:{kind:'campaign-transition', questRef:mission.id, transitionRef}},
      [{code:0,nodeRef:'ok-' + npc},{code:1,nodeRef:'no-' + npc}]);
    node('ok-' + npc, t(line), {}, []);
    node('no-' + npc, t('sampleBlocked'), {}, []);
  }
  function replay(name, paths) {
    const fixture = createIsolatedSimulationScenario(allocate(), data.dialogues[0].id, data.npcs[0].id, name);
    const {ports,steps,expected} = fixture;
    ports.catalog.blockIds.push(5);
    ports.npcs = data.npcs.map(({id}) => ({...ports.npcs[0], npcId:'body-' + id, definitionId:id}));
    fixture.actors = {};
    for (const [i,[amount,visits,credits,left]] of paths.entries()) {
      const player = ports.players[i];
      player.inventory[5] = amount;
      let actor;
      for (const [index,[npc,code]] of visits.entries()) {
        actor = 'pilot-' + i + '-' + index;
        const {playerId, runtimePlayerId, worldId} = player;
        fixture.actors[actor] = {playerId,runtimePlayerId,worldId,npcId:'body-' + npc,npcDefinitionId:npc};
        steps.push({kind:'enter', actor, dialogueRef:'dialogue-' + npc, invocationId:'visit-' + actor},{kind:'play',actor});
        steps.push({kind:'choose',actor,index:0},{kind:'play',actor});
        expected.push({kind:'result',actor,nodeId:'root-' + npc,code});
      }
      expected.push({kind:'credits',actor,value:credits},{kind:'inventory',actor,typeId:5,value:left});
    }
    data.scenarios.push(fixture);
  }
  const cargo = count => ({kind:'deliver-items',typeId:5,count});
  if (key === 'frontier') {
    const power = quest('outpost', title, ['fork','grid','haven'], [], 'never', 0);
    encounter(power,'Delta','start',null,'fork','sampleStation');
    encounter(power,'Atlas','advance','fork','grid','sampleAtlas',[cargo(3)]);
    encounter(power,'Mira','advance','fork','haven','sampleMira',[{kind:'hold-items',typeId:5,count:2}]);
    encounter(power,'Vega','complete','grid',null,'sampleUnlock',[],90);
    encounter(power,'Sol','complete','haven',null,'sampleUnlock',[],25);
    const supply = quest('supply', 'Nova → Echo', ['cargo'], [{questRef:'outpost',status:'complete'}], 'never', 0);
    encounter(supply,'Nova','start',null,'cargo','sampleFollow');
    encounter(supply,'Echo','complete','cargo',null,'sampleDeliveryReward',[cargo(2)],50);
    replay(title, [
      [5,[['Nova',1],['Delta',0],['Atlas',0],['Mira',1],['Sol',1],['Vega',0],['Nova',0],['Echo',0],['Echo',0]],240,0],
      [2,[['Delta',0],['Atlas',1],['Mira',0],['Vega',1],['Sol',0],['Nova',0],['Echo',0]],175,0]
    ]);
  } else {
    const rescue = quest('evacuation', title, ['reserve','repair','orbit'], [], 'after-terminal', 60000);
    encounter(rescue,'Beacon','start',null,'reserve','sampleLaunch');
    encounter(rescue,'Pax','advance','reserve','repair','sampleBoard',[{kind:'credits',amount:100}]);
    encounter(rescue,'Lux','abandon','reserve',null,'sampleAgain');
    encounter(rescue,'Iris','advance','repair','orbit','sampleOrbit',[cargo(3)]);
    encounter(rescue,'Ash','fail','repair',null,'sampleAgain');
    encounter(rescue,'Ray','complete','orbit',null,'sampleDeliveryReward',[],120,1);
    replay(title, [
      [3,[['Beacon',0],['Pax',0],['Ray',1],['Iris',0],['Ray',0],['Ray',0],['Beacon',1]],220,1],
      [2,[['Beacon',0],['Pax',0],['Iris',1],['Ash',0],['Ray',1],['Beacon',1]],100,2]
    ]);
    replay(t('sampleCancelled'), [[3,[['Beacon',0],['Lux',0],['Pax',1],['Beacon',1]],100,3]]);
  }
  return project;
}
