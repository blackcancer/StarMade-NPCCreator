/** Native quest state, explicit Continue and opaque sequence regressions. */
import Blockly from 'blockly';
import { registerAllBlocks } from '../../ui/src/blocks/index.js';
import { generateWorkspaceLua } from '../../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';

export function questScript(roundtrip: boolean): string {
  registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
  const quest = 'delivery"\\é';
  const say = (TEXT: string) => ({ type: 'npc_say', fields: { TEXT, MS: 0 } });
  const write = (KEY: string, next: object) => ({ type: 'npc_memory_increment', fields: { KEY, AMOUNT: 1 }, next: { block: next } });
  const next = { type: 'npc_say_menu', fields: { TEXT: 'Continued', MS: 0 }, inputs: { CHOICES: { block: {
    type: 'npc_goback', fields: { LABEL: 'Back to objective' },
  } } } };
  const sequence = { type: 'npc_auto_sequence', fields: { NAME: 'literal', BODY:
    'local player = _playerKey(dialogObject)\nlocal literal = "left;right" -- preserve ; comment\nif suffix == "!" then\n_memSet(player, "literal", literal .. suffix)\nend\n_memIncrement(player, "continued", 1)\nreturn 0' },
    data: JSON.stringify({ parameterNames: ['suffix'], hookArguments: ['"!"'] }), next: { block: next } };
  const objective = { type: 'npc_quest_objective', fields: { QUEST_ID: quest, TEXT: 'Objective journal' },
    data: '{"nodeMs":37,"continueLabel":"Read, continue"}', next: { block: sequence } };
  const advanced = { type: 'npc_quest_offer_advanced', fields: { QUEST_ID: quest, OFFER_TEXT: 'Authored offer', ACCEPT_LABEL: '', REFUSE_LABEL: '', STEP: 0 },
    data: '{"waitText":"Authored check","waitMs":17,"offerNode":{"ms":23},"startNode":{"text":"Authored start","ms":29}}', inputs: {
      ACCEPTED: { block: write('accepted', objective) }, REFUSED: { block: write('refused', say('Refused')) },
      ALREADY_ACTIVE: { block: say('Active') }, ALREADY_COMPLETE: { block: say('Complete') },
    } };
  const simple = { type: 'npc_quest_offer', fields: { QUEST_ID: 'simple', OFFER_TEXT: 'Simple offer', STEP: 0 }, inputs: {
    ACCEPTED: { block: { type: 'npc_auto_sequence', fields: { NAME: 'default' }, next: { block: say('Simple accepted') } } },
    REFUSED: { block: say('Simple refused') },
  } };
  let source: string;
  try {
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
      TEXT: 'Root', PROJECT_ID: 'quest_metadata', MODULE_ID: 'main',
    }, inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Advanced' }, inputs: { ACTIONS: { block: advanced } }, next: {
      block: { type: 'npc_choice', fields: { LABEL: 'Simple' }, inputs: { ACTIONS: { block: simple } }, next: { block: {
        type: 'npc_choice', enabled: false, fields: { LABEL: 'Disabled sequence' }, inputs: { ACTIONS: { block: {
          type: 'npc_auto_sequence', fields: { NAME: 'disabled', BODY: 'local text = " ]] ]=] "\nerror("disabled hook executed")\nreturn 0' },
        } } },
      } } },
    } } } } }] } }, workspace);
    source = generateWorkspaceLua(workspace, 'quests');
    if (roundtrip) {
      const state = parseLuaToBlocklyState(source);
      workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
      source = generateWorkspaceLua(workspace, 'quests-after');
    }
  } finally { workspace.dispose(); }
  source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "fixture" end}}')
    .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:quest_metadata"');
  return source + `
native:getEntity():setName("Alice")
nativeOther:getEntity():setName("Bob")
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local alice,bob = create(native,bindings),create(nativeOther,bindings)
local Transition = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe = luajava.bindClass("GeneratedLuaTextFixture")
local identities = luajava.newInstance("java.util.IdentityHashMap")
local function same(actual,expected)
  identities:clear(); identities:put(expected,true)
  return identities:containsKey(actual)
end
local function root(system)
  local start = system:getFromState():getStateData():getOutput(Transition.NEXT,0)
  return start:getStateData():getOutput(Transition.NEXT,0)
end
local function choose(state,index)
  assert(state:onEnter())
  return state:getStateData():getOutput(Transition.DIALOG_AWNSER,index)
end
local function step(state,ai,code)
  Probe:enterAndAssert(state,ai,code)
  return state:getStateData():getOutput(Transition.DIALOG_HOOK,code)
end
local a,b = _playerKey(native),_playerKey(nativeOther)
-- Independent literal construction: no emitter codec supplies this oracle.
local quest = "delivery"..string.char(34,92).."é"
local ar,br = root(alice),root(bob)
local ac,bc = choose(ar,0),choose(br,0)
assert(ac:getMessage()[1]=="Authored check", "lost check metadata")
assert(ac:getDurationInMs()==17, "lost check duration")
local ao,bo = step(ac,native,0),step(bc,nativeOther,0)
assert(ao:getDurationInMs()==23, "lost offer duration")
local start = choose(ao,0)
assert(start:getMessage()[1]=="Authored start", "lost start metadata")
assert(start:getDurationInMs()==29, "lost start duration")
local journal = step(step(start,native,0),native,0)
assert(journal:getDurationInMs()==37, "lost objective duration")
assert(_questStatus(a,quest)=="active" and _questStep(a,quest)==0, "quest identity or step zero changed")
assert(_questStatus(b,quest)=="none", "quest state leaked across players")
assert(_memGetNumber(a,"accepted",0)==1 and _memGetNumber(a,"continued",0)==0, "Continue bypassed")
local continued = step(choose(journal,0),native,0)
assert(_memGetText(a,"literal","")=="left;right!", "sequence source or binding changed")
assert(_memGetNumber(a,"continued",0)==1 and _memGetNumber(b,"continued",0)==0)
assert(same(choose(continued,0),journal), "wrong objective parent")
assert(_memGetNumber(a,"accepted",0)==1 and _memGetNumber(a,"continued",0)==1, "return replayed an effect")
local refused = step(choose(bo,1),nativeOther,0)
assert(_memGetNumber(b,"refused",0)==1 and _memGetNumber(a,"refused",0)==0)
local active = step(choose(ar,0),native,1)
_questSet(a,quest,"complete",7)
local complete = step(choose(ar,0),native,2)
local simple = step(step(choose(choose(br,1),0),nativeOther,0),nativeOther,0)
assert(_questStatus(b,"simple")=="active" and _questStep(b,"simple")==0, "simple quest step changed")
assert(_questStatus(a,"simple")=="none", "simple quest player isolation")
_dbExec("SHUTDOWN")
return {{journal:getMessage(),"Objective journal"},{continued:getMessage(),"Continued"},{refused:getMessage(),"Refused"},
  {active:getMessage(),"Active"},{complete:getMessage(),"Complete"},{simple:getMessage(),"Simple accepted"}}`;
}
