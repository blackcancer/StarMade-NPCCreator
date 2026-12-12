import { projectFromDialogue } from '../../src/project/NpcProject.ts';
import { createIsolatedSimulationScenario } from '../../src/simulation/SimulationDefaults.ts';
import { authoringMessage as t } from './authoringMessages.js';

// Pure dispatch decisions. No native writes, user-provided class names, or
// evaluation in the browser. Both modes use the server clock in UTC.
export function javaSample(key, title, targets, allocate, locale) {
  const personal = key === 'beacon';
  const lines = ['sampleEast','sampleWest','sampleRelay','sampleOffline'];
  const codes = [0,1,2,-1];
  const customEffect = {
    name: 'dispatch_' + key, parameters: [],
    body: [
      'local ok, route = pcall(function()',
      'local utc = luajava.bindClass("java.time.ZoneId"):of("UTC")',
      'local now = luajava.bindClass("java.time.ZonedDateTime"):now(utc)',
      ...(personal ? [
        'local pilot = dialogObject:getEntity():getUniqueIdentifier()',
        'assert(type(pilot) == "string" and #pilot > 0)',
        'local hash = luajava.bindClass("java.util.Objects"):hashCode(pilot)',
        'local day = now:toLocalDate():toEpochDay()',
        'return (hash + day) % 3'
      ] : [
        'local minutes = now:getHour() * 60 + now:getMinute()',
        'return math.floor(minutes / 20) % 3'
      ]),
      'end)',
      'if not ok then return -1 end',
      'return route'
    ],
    contract:{effects:[{resource:'custom', scope:personal ? 'player' : 'world',access:'read'}],
      capabilities:personal ? ['java.time','player.identity','java.util.objects'] : ['java.time'],
      completion:'return-only', retry:'never', results:codes.map((code,i) => ({code,meaning:lines[i],
        classification:code === -1 ? 'failure' : 'success'}))}
  };
  const node = (id,text) => ({id,kind:'text',duration:0,text,choices:[]});
  const project = projectFromDialogue({version:1,name:key,root:'menu',nodes:[
    {...node('menu',title),choices:[{label:t('sampleProceed'),target:'dispatch'}]},
    {...node('dispatch',t('sampleChecking')),customEffect,reactions:codes.map((code,i)=>({code,target:lines[i]}))},
    ...lines.map(id=>node(id,t(id)))
  ]},targets,allocate);
  const data = project.semantics;
  project.project.name = title;
  data.dialogueLocale = locale;
  for (const text of data.texts) text.values = {[locale]:text.values.en};
  const dialogue = data.dialogues[0];
  data.scenarios = codes.map((code,i) => {
    const scenario = createIsolatedSimulationScenario(allocate(),dialogue.id,dialogue.npcRef,t(lines[i]));
    scenario.customStubs[customEffect.name] = {declaration:structuredClone(customEffect),outcomes:[{code,changes:[]}]};
    const actor = 'alice';
    scenario.steps.push({kind:'enter',actor,dialogueRef:dialogue.id,invocationId:'dispatch'},{kind:'play',actor},
      {kind:'choose',actor,index:0},{kind:'play',actor});
    scenario.expected.push({kind:'result',actor,nodeId:data.nodes[1].id,code},{kind:'status',actor,value:'ended'},
      {kind:'credits',actor,value:100});
    return scenario;
  });
  return project;
}
