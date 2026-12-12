import {odysseys,odyssey} from './projectOdysseys.js';
import { saga, sagas } from './projectSagas.js';
import { javaSample } from './projectJavaExamples.js';
import { campaignSample } from './projectCampaignExamples.js';
/** Complete projects use the same validated constructors as the editor.
 * Allocate a new document on each load. Scopes are stable per demonstration. */
import { createNpcProject, projectFromDialogue } from '../../src/project/NpcProject.ts';
import { createLocalizedDialogueSample, createLocalizedDisplaySample } from '../../src/project/ProjectTextSamples.ts';
import { appendProjectNpc } from '../../src/project/ProjectCreation.ts';
import { appendProjectService, attachProjectService } from '../../src/project/ServiceCreation.ts';
import { attachProjectTradeOffer } from '../../src/project/TradeOffer.ts';
import { createIsolatedSimulationScenario } from '../../src/simulation/SimulationDefaults.ts';
import delivery from '../../examples/projects/delivery.json' with { type: 'json' };
import { authoringMessage as message } from './authoringMessages.js';
import { withLocale } from './i18n.js';

export const sampleNames = {
  polyglot: 'sampleWelcome', balance: 'sampleBalance', routes: 'sampleRoutes',
  clearance: 'sampleCheck', waiting: 'sampleWait', daily: 'sampleDaily', visits: 'sampleVisits',
  recruits: 'sampleCrew', supplies: 'sampleShop', airlock: 'sampleGate', convoy: 'sampleDelivery',
  frontier:'sampleFrontier', rescue:'sampleRescue', shift:'sampleShift', beacon:'sampleBeacon', cordon:'cordon', tug:'tug', debt:'debt',
  ...Object.fromEntries(odysseys.map(key=>[key,key]))
};

function dialogue(key, targets, allocate) {
  const title = message(sampleNames[key]);
  const node = (id, text, extra = {}) => ({ id, kind: 'text', text, duration: 2000, choices: [], ...extra });
  const reply = (label, target) => ({ label: message(label), target });
  const menu = node('menu', title, { choices: [reply('sampleProceed', 'action')] });
  let nodes, features = [];
  if (key === 'routes') {
    menu.choices = [reply('sampleDock', 'dock'), reply('sampleMarket', 'market')];
    nodes = [menu, node('dock', message('sampleDockLine'), { menuKind:'npc_say_menu', choices: [reply('sampleReturn', 'menu')] }),
      node('market', message('sampleMarketLine'), { menuKind:'npc_say_menu', choices: [reply('sampleReturn', 'menu')] })];
  } else {
    let entry, outcomes;
    if (key === 'daily') {
      features = ['daily-reward'];
      entry = { action: { kind: 'daily-reward', actionId: 'pilot_bonus', credits: 25, durationMs: 86400000 } };
      outcomes = [[0,'samplePaid'], [1,'sampleLater']];
    } else if (key === 'visits') {
      features = ['memory','reputation'];
      entry = { action: { kind: 'memory-increment', key: 'visits', amount: 1 } };
      outcomes = [[0,'sampleVisit']];
    } else if (key === 'waiting') {
      entry = { duration:0, wait: { condition: { kind:'credits', operator:'>=', amount:100 }, intervalMs:250,
        timeoutMs:5000, profile:'native-conversation/v1', cancellation:'owner-or-explicit' } };
      outcomes = [[0,'sampleAllowed'], [1,'sampleExpired'], [2,'sampleUnavailable'], [3,'sampleCancelled']];
    } else {
      entry = { condition: { kind:'credits', operator:'>=', amount:50 } };
      outcomes = [[0,'sampleAllowed'], [-1,'sampleDenied']];
    }
    const reactions = outcomes.map(([code,label]) => ({ code, target:label }));
    nodes = [menu, node('action', message('sampleChecking'), { ...entry, reactions }),
      ...outcomes.map(([,label]) => node(label, message(label)))];

    if (key === 'clearance') {
      nodes[1].reactions = [{ code:0, target:'cargo' }, {code:-1,target:'poor'}];
      nodes.push(node('poor',message('samplePoor')));
      nodes.push(node('cargo', message('sampleChecking'), {condition:{kind:'inventory', typeId:5, count:1}, reactions}));
    }
    if (key === 'visits') {
      nodes[2].action = { kind:'reputation-add', npcId:'port', amount:1 };
      nodes[2].reactions = [{ code:0, target:'done' }];
      nodes.push(node('done', message('sampleStanding')));
    }
  }
  return projectFromDialogue({ version:1, name:key, root:nodes[0].id, nodes,
    ...features.length && { persistence:{ profile:'hsqldb-world/v1', scope:{ projectId:'demo_' + key, moduleId:'main' }, tables:[], features } } }, targets, allocate);
}

function serviceProject(key, targets, allocate) {
  const title = message(sampleNames[key]), shop = key === 'supplies', gate = key === 'airlock';
  const module = shop ? { service:'merchant', keyScope:'instance', bindings:{ shopId:'armor', typeId:5, count:1,
    price:{ parameter:'price' }, cooldownId:'rest', cooldownMs:1000 } }
    : gate ? { service:'toll', keyScope:'none', bindings:{ price:25, x:1, y:2, z:3, active:true } }
    : { service:'recruitment', keyScope:'none', bindings:{} };
  let project = appendProjectService(createNpcProject(title, targets, allocate),
    { id:'module-' + key, version:'1.0.0', name:title, ...module }).project;
  for (const id of gate ? ['alpha'] : ['alpha','beta']) {
    const name = key + '_' + id, price = id === 'alpha' ? 25 : 40;
    const created = appendProjectNpc(project, { name, dialogueName:name, text:title,
      scope:{ projectId:'demo_' + key, moduleId:id } }, allocate);
    project = created.project;
    const labels = shop ? {0:'sampleSold',1:'sampleRefused'} : gate
      ? {0:'sampleOpened',1:'sampleActive','-1':'sampleRefused','-2':'samplePoor',2:'sampleConfirm'}
      : {0:'sampleHired','-2':'sampleFull','-3':'sampleFaction'};
    const service = { name, moduleRef:'module-' + key, dialogueRef:created.dialogueId, namespaceRef:created.namespaceId,
      ownerNodeRef:project.semantics.dialogues.at(-1).rootNodeRef, parameters:shop ? { price } : {},
      label:shop ? message('sampleBuy') + ' · ' + price : message(sampleNames[key]), text:message('sampleChecking'),
      results:Object.fromEntries(Object.entries(labels).map(([code,label]) => [code,message(label)])),
      confirmationLabel:gate ? message('sampleVerify') : '', enablePersistence:true };
    project = shop ? attachProjectTradeOffer(project, { service, condition:{kind:'credits',operator:'>=',amount:price},
      stock:{mode:'initialize-if-missing', count:3}, refusal:{conditionText:message('samplePoor'),choice:null} }, allocate).project
      : attachProjectService(project, service, allocate).project;
  }
  return project;
}

function scenario(key, semantics, dialogue, allocate) {
  const fixture = createIsolatedSimulationScenario(allocate(), dialogue.id, dialogue.npcRef, dialogue.name);
  const { ports, steps, expected } = fixture;
  ports.catalog.blockIds.push(5);
  ports.players[0].inventory['5'] = 1;
  ports.players[1].credits = 10;
  if (key === 'airlock') {
    ports.npcs[0].structureId = 'dock';
    ports.structures.push({worldId:ports.npcs[0].worldId, id:'dock', blocks:[{x:1,y:2,z:3,active:false,activatable:true}]});
  }
  const action = semantics.nodes.find(n => n.dialogueRef === dialogue.id && n.id !== dialogue.rootNodeRef);
  for (const actor of ['alice','bob']) {
    const first = actor === 'alice';
    const choose = index => steps.push({kind:'choose',actor,index},{kind:'play',actor});
    steps.push({kind:'enter',actor,dialogueRef:dialogue.id,invocationId:actor + '-demo'},{kind:'play',actor});
    choose(key === 'routes' && !first ? 1 : 0);
    if (key === 'routes') choose(0);
    if (key === 'balance') choose(0);
    if (key === 'waiting') {
      if (!first) steps.push({kind:'advance',milliseconds:5000});
      steps.push({kind:'poll-wait',actor},{kind:'play',actor});
    }
    if (key === 'airlock') expected.push({kind:'result',actor,nodeId:action.id,code:first ? 0 : -2});
    if (key === 'airlock' && first) {
      steps.push({kind:'observe-block',actor,x:1,y:2,z:3,active:true});
      choose(0);
    }
    if (key === 'clearance' || key === 'waiting' || key === 'visits' || key === 'recruits') {
      const code = first ? 0 : key === 'waiting' ? 1 : key === 'clearance' ? -1 : 0;
      expected.push({kind:'result',actor,nodeId:action.id,code});
    }
    if (key === 'supplies') expected.push({kind:'inventory',actor,typeId:5,value:first ? 2 : 0});
    const cost = key === 'airlock' ? 25 : key === 'supplies' ? semantics.moduleInstances.find(row => row.npcRef === dialogue.npcRef).parameters.price : 0;
    expected.push({kind:'credits',actor,value:(first ? 100 - cost : 10) + (key === 'daily' ? 25 : 0)},
      {kind:'status',actor,value:key === 'routes' ? 'choice' : 'ended'});
  }
  return fixture;
}

export function buildSample(key, targets, allocate, locale) {
  return withLocale(locale, () => {
    const sample = makeSample(key, targets, allocate, locale);
    const summaries = {frontier:'sampleStation',rescue:'sampleLaunch',convoy:'sampleDeliveryHand',shift:'manualDispatch',
      beacon:'manualDispatch',airlock:'sampleConfirm',supplies:'sampleBuy',routes:'sampleDockLine',visits:'sampleStanding'};
    sample.presentation.navigation.description = message(sagas.includes(key) ? key+'Brief' : summaries[key] ?? sampleNames[key]);
    return sample;
  });
}

function makeSample(key, targets, allocate, locale) {
  if (odysseys.includes(key)) return odyssey(key,targets,allocate,locale);
  if (sagas.includes(key)) return saga(key,targets,allocate,locale);
  if (key === 'beacon' || key === 'shift') return javaSample(key, message(sampleNames[key]), targets, allocate, locale);
  if (key === 'frontier' || key === 'rescue') return campaignSample(key, message(sampleNames[key]), targets, allocate, locale);
  if (key === 'convoy') {
    const project = structuredClone(delivery);
    project.project = { id:allocate(), name:message('sampleDelivery') };
    const lines = ['sampleDeliveryAccept','sampleDeliveryHand','sampleDeliveryClaim','sampleDeliveryAccepted',
      'sampleRefused','sampleDeliveryReceived','sampleRefused','sampleDeliveryReward','sampleRefused'];
    const data = project.semantics;
    data.dialogueLocale = locale;
    data.texts.forEach((text, index) => { text.values[locale] = message(lines[index]); });
    data.dialogues.forEach((row, index) => { row.name = 'convoy_' + ['accept','deliver','reward'][index]; });
    data.scenarios[0].name = project.project.name;
    return project;
  }
  const project = key === 'polyglot' ? createLocalizedDialogueSample(targets, allocate, locale)
    : key === 'balance' ? createLocalizedDisplaySample(targets, allocate, locale)
    : ['supplies','airlock','recruits'].includes(key) ? serviceProject(key, targets, allocate)
    : dialogue(key, targets, allocate);
  project.project.name = message(sampleNames[key]);
  const data = project.semantics;
  data.dialogueLocale = locale;
  if (key !== 'polyglot' && key !== 'balance') {
    for (const text of data.texts) text.values = { [locale]:text.values.en };
  }
  data.scenarios = data.dialogues.map(row => scenario(key, data, row, allocate));
  return project;
}
