/** Real Blockly/native branch traversal; only the game-state recorder is stubbed. */
import Blockly from 'blockly';
import { registerAllBlocks } from '../../ui/src/blocks/index.js';
import { generateWorkspaceLua } from '../../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';

export function branchScript(roundtrip: boolean): string {
  registerAllBlocks(Blockly);
  const workspace = new Blockly.Workspace();
  const say = (TEXT: string) => ({ type: 'npc_say', fields: { TEXT } });
  const memory = (KEY: string, next: object) => ({ type: 'npc_memory_increment', fields: { KEY, AMOUNT: 1 }, next: { block: next } });
  const action = { type: 'npc_check_credits', fields: { AMOUNT: 10 }, inputs: {
    THEN: { block: memory('accepted', { type: 'npc_check_rep', fields: { NPC_ID: 'guild', OP: '>=', VALUE: 5 }, inputs: {
      THEN: { block: { type: 'npc_get_rep', fields: { NPC_ID: 'guild', TEXT: 'Reputation %s' }, next: { block: memory('continued', say('Complete')) } } },
      ELSE: { block: memory('poor', say('Low reputation')) },
    } }) },
    ELSE: { block: memory('refused', say('Rejected')) },
  } };
  let source: string;
  try {
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
      TEXT: 'Root', PROJECT_ID: 'branches', MODULE_ID: 'main',
    }, inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Run' }, inputs: { ACTIONS: { block: action } } } } } }] } }, workspace);
    source = generateWorkspaceLua(workspace, 'branches');
    if (roundtrip) {
      const state = parseLuaToBlocklyState(source);
      workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
      source = generateWorkspaceLua(workspace, 'branches-imported');
    }
  } finally { workspace.dispose(); }
  source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "fixture" end}}')
    .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:branches"');
  return source + `
native:getEntity():setName("Alice")
native:getEntity():setCredits(17)
nativeOther:getEntity():setName("Bob")
nativeOther:getEntity():setCredits(3)
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local alice, bob = create(native,bindings), create(nativeOther,bindings)
local Transition = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe = luajava.bindClass("GeneratedLuaTextFixture")
local function enter(system)
  local start = system:getFromState():getStateData():getOutput(Transition.NEXT,0)
  return start:getStateData():getOutput(Transition.NEXT,0):getStateData():getOutput(Transition.DIALOG_AWNSER,0)
end
local function step(state, ai, expected)
  Probe:enterAndAssert(state,ai,expected)
  return state:getStateData():getOutput(Transition.DIALOG_HOOK,expected)
end
local a, b = _playerKey(native), _playerKey(nativeOther)
_repSet(a,"guild",9)
local first = step(enter(alice),native,0)
first = step(first,native,0)
assert(_memGetNumber(a,"accepted",0) == 1 and _memGetNumber(b,"accepted",0) == 0)
first = step(first,native,0)
local display = step(first,native,0)
assert(display:getMessage()[1] == "Reputation 9")
assert(display:onEnter())
assert(_memGetNumber(a,"continued",0) == 0, "Continue was bypassed")
local last = step(display:getStateData():getOutput(Transition.DIALOG_AWNSER,0),native,0)
assert(_memGetNumber(a,"continued",0) == 1 and _memGetNumber(b,"continued",0) == 0)
local rejected = step(step(enter(bob),nativeOther,-1),nativeOther,0)
assert(_memGetNumber(b,"refused",0) == 1 and _memGetNumber(a,"refused",0) == 0)
nativeOther:getEntity():setCredits(17)
local poor = step(step(enter(bob),nativeOther,0),nativeOther,0)
poor = step(step(poor,nativeOther,-1),nativeOther,0)
assert(_memGetNumber(b,"poor",0) == 1 and _memGetNumber(a,"poor",0) == 0)
assert(_memGetNumber(b,"continued",0) == 0 and _memGetNumber(a,"accepted",0) == 1)
_dbExec("SHUTDOWN")
return {{last:getMessage(),"Complete"},{rejected:getMessage(),"Rejected"},{poor:getMessage(),"Low reputation"}}`;
}
