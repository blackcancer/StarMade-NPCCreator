/** Menu navigation through installed native states and isolated in-memory HSQLDB. */
import Blockly from 'blockly';
import { registerAllBlocks } from '../../ui/src/blocks/index.js';
import { generateWorkspaceLua } from '../../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';

export function menuScript(roundtrip: boolean): string {
  registerAllBlocks(Blockly);
  const workspace = new Blockly.Workspace();
  const say = (TEXT: string) => ({ type: 'npc_say', fields: { TEXT, MS: 0 } });
  const choice = (LABEL: string, action: object) => ({ type: 'npc_choice', fields: { LABEL }, inputs: { ACTIONS: { block: action } } });
  const write = (KEY: string, next: object) => ({ type: 'npc_memory_increment', fields: { KEY, AMOUNT: 1 }, next: { block: next } });
  const inner = { type: 'npc_say_menu', fields: { TEXT: 'Inner', MS: 0 }, inputs: { CHOICES: { block: {
    type: 'npc_goback', fields: { LABEL: 'Back to outer' }, next: { block: {
      type: 'npc_goback', fields: { LABEL: 'Home' }, data: '{"menuBackDepth":2}', next: { block: {
        type: 'npc_goback', fields: { LABEL: 'Self' }, data: '{"menuBackDepth":0}',
      } },
    } },
  } } } };
  const accepted = { type: 'npc_say_menu', fields: { TEXT: 'Accepted', MS: 0 }, inputs: { CHOICES: { block: {
    type: 'npc_goback', fields: { LABEL: 'Back to confirmation' },
  } } } };
  const confirm = { type: 'npc_confirm', fields: { TEXT: 'Confirm?', MS: 0 }, inputs: {
    YES: { block: write('accepted', accepted) }, NO: { block: write('refused', say('Refused')) },
  } };
  const outer = { type: 'npc_say_menu', fields: { TEXT: 'Outer', MS: 0 }, inputs: { CHOICES: { block: {
    ...choice('Nested', write('nested', inner)), next: { block: {
      ...choice('Confirm', confirm), next: { block: {
        ...choice('End', say('Done 100%')), next: { block: {
          ...choice('Disabled', write('draft', say('Draft'))), enabled: false, next: { block: {
            type: 'npc_goback', fields: { LABEL: 'Root' },
          } },
        } },
      } },
    } },
  } } } };
  let source: string;
  try {
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
      TEXT: 'Root', MS: 0, PROJECT_ID: 'menus', MODULE_ID: 'main',
    }, inputs: { CHOICES: { block: choice('Open', { ...say('Read before opening'), next: { block: write('opened', outer) } }) } } }] } }, workspace);
    source = generateWorkspaceLua(workspace, 'menus');
    if (roundtrip) {
      const imported = parseLuaToBlocklyState(source);
      workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
      source = generateWorkspaceLua(workspace, 'menus-imported');
    }
  } finally { workspace.dispose(); }
  source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "fixture" end}}')
    .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:menus"');
  return source + `
native:getEntity():setName("Alice")
nativeOther:getEntity():setName("Bob")
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local alice, bob = create(native,bindings), create(nativeOther,bindings)
local Transition = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe = luajava.bindClass("GeneratedLuaTextFixture")
-- Native State.equals compares classes, not instances. Use reference identity.
local identities = luajava.newInstance("java.util.IdentityHashMap")
local function same(actual, expected)
  identities:clear()
  identities:put(expected,true)
  return identities:containsKey(actual)
end
local function root(system)
  local start = system:getFromState():getStateData():getOutput(Transition.NEXT,0)
  return start:getStateData():getOutput(Transition.NEXT,0)
end
local function choose(state, index)
  assert(state:onEnter())
  return state:getStateData():getOutput(Transition.DIALOG_AWNSER,index)
end
local function step(state, ai)
  Probe:enterAndAssert(state,ai,0)
  return state:getStateData():getOutput(Transition.DIALOG_HOOK,0)
end
local a,b = _playerKey(native),_playerKey(nativeOther)
local ar,br = root(alice),root(bob)
local aspeech,bspeech = choose(ar,0),choose(br,0)
assert(aspeech:onEnter() and bspeech:onEnter())
assert(aspeech:getMessage()[1]=="Read before opening")
assert(aspeech:getAwnsers().length==2, "plain speech requires Continue and Goodbye")
local StateData = luajava.bindClass("org.schema.schine.ai.stateMachines.FSMStateData")
assert(not aspeech:getStateData():getTransitions():containsKey(StateData:getId(Transition.DIALOG_HOOK,0)), "plain speech must not auto-advance")
assert(_memGetNumber(a,"opened",0)==0 and _memGetNumber(b,"opened",0)==0, "speech skipped before Continue")
local ao = step(choose(aspeech,0),native)
assert(_memGetNumber(a,"opened",0)==1 and _memGetNumber(b,"opened",0)==0, "speech Continue leaked across players")
local bo = step(choose(bspeech,0),nativeOther)
local ai = step(choose(ao,0),native)
assert(same(choose(ai,0),ao), "wrong parent menu")
assert(same(choose(ai,1),ar), "wrong ancestor menu")
assert(same(choose(ai,2),ai), "wrong self menu")
assert(_memGetNumber(a,"opened",0)==1 and _memGetNumber(a,"nested",0)==1, "navigation repeated a write")
assert(_memGetNumber(b,"opened",0)==1 and _memGetNumber(b,"nested",0)==0, "navigation leaked across players")
local ac,bc = choose(ao,1),choose(bo,1)
local accepted = step(choose(ac,0),native)
assert(_memGetNumber(a,"accepted",0)==1 and _memGetNumber(b,"accepted",0)==0, "confirmation effect missing")
assert(same(choose(accepted,0),ac), "confirmation parent lost")
assert(_memGetNumber(a,"accepted",0)==1, "confirmation return repeated acceptance")
local refused = step(choose(bc,1),nativeOther)
assert(_memGetNumber(b,"refused",0)==1 and _memGetNumber(a,"refused",0)==0)
local terminal = choose(ao,2)
assert(terminal:onEnter())
assert(same(choose(ao,3),ar), "disabled button changed native choice order")
assert(_memGetNumber(a,"draft",0)==0 and _memGetNumber(b,"draft",0)==0)
assert(_memGetNumber(a,"opened",0)==1 and _memGetNumber(b,"opened",0)==1)
_dbExec("SHUTDOWN")
return {{terminal:getMessage(),"Done 100%"},{accepted:getMessage(),"Accepted"},{refused:getMessage(),"Refused"}}`;
}
