/** @fileoverview Real HSQLDB/PlayerState API checks; synthetic worlds, no live server. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { DialogBuilder, DialogNode, Hooks, HsqlState, LuaEmitter } from '../../src/index.js';
import { luaStringLiteral } from '../../src/emitter/LuaText.js';
import { registerAllBlocks } from '../../ui/src/blocks/index.js';
import { generateWorkspaceLua } from '../../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';

/** API -> optional real Blockly import -> installed LuaJ/HSQLDB, including file reopen. */
export function hsqlApiScript(roundtrip: boolean, disk: boolean, worldSuffix = ''): string {
  const db = new HsqlState({ projectId: 'api', moduleId: 'npc' }).defineTable('probe', {
    player: 'VARCHAR(255) PRIMARY KEY', value: 'INTEGER DEFAULT 0', enabled: 'BOOLEAN', note: 'TEXT',
  });
  const read = (column: string, fallback: string) => db.exprGet('probe', column, 'player', fallback);
  const hook = Hooks.custom('applyApiState', [
    'local player = ' + db.playerKey(),
    ...db.linesSet('probe', 'value', '0', 'player'),
    ...db.linesSet('probe', 'enabled', 'false', 'player'),
    ...db.linesSet('probe', 'note', luaStringLiteral('quote " and \\ and 漢'), 'player'),
    `assert(${read('value', 'error("zero lost")')} == 0)`,
    `assert(${read('enabled', 'error("false lost")')} == false)`,
    ...db.linesIncrement('probe', 'value', 'player', 3),
    `assert(${read('value', 'error("value lost")')} == 3)`,
    'return 0',
  ]);
  const script = new DialogBuilder({ name: 'api-hsql', db }).greeting('API root')
    .addChoice('Write', node => node.customHook(hook, { 0: new DialogNode('finished', 'Saved') })).build();
  let source = LuaEmitter.emit(script);
  registerAllBlocks(Blockly);
  if (roundtrip) {
    const state = parseLuaToBlocklyState(source);
    assert.deepEqual(state.npcImport.issues, []);
    const workspace = new Blockly.Workspace();
    try { Blockly.serialization.workspaces.load(state, workspace); source = generateWorkspaceLua(workspace, 'api-hsql'); }
    finally { workspace.dispose(); }
  }
  const world = 'api_' + roundtrip + worldSuffix;
  source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "' + world.toUpperCase() + '" end}}');
  if (!disk) source = source.replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:api_' + roundtrip + '"');
  const reopen = source + '\nreturn function(player) local value = _dbGet("SELECT value FROM probe WHERE player=?", player); _dbExec("SHUTDOWN"); return value end';
  const otherWorld = source.replaceAll(world.toUpperCase(), 'other_' + world);
  return source + `
native:getEntity():setName("Alice")
nativeOther:getEntity():setName("Bob")
local alice, bob = _playerKey(native), _playerKey(nativeOther)
local player, defaults = alice, 0
local function fallback() defaults = defaults + 1; return 41 end
assert(${db.exprGet('probe', 'value', 'player', 'fallback()')} == 41 and defaults == 1)
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local Transition = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe = luajava.bindClass("GeneratedLuaTextFixture")
local function apply(ai)
  local system = create(ai,bindings)
  local start = system:getFromState():getStateData():getOutput(Transition.NEXT,0)
  local root = start:getStateData():getOutput(Transition.NEXT,0)
  local entry = root:getStateData():getOutput(Transition.DIALOG_AWNSER,0)
  Probe:enterAndAssert(entry,ai,0)
  return entry:getStateData():getOutput(Transition.DIALOG_HOOK,0):getMessage()
end
local result = apply(native)
assert(_dbGet("SELECT value FROM probe WHERE player=?",alice) == 3)
assert(_dbGet("SELECT value FROM probe WHERE player=?",bob) == nil)
assert(${db.exprGet('probe', 'enabled', 'alice', 'fallback()')} == false and defaults == 1)
assert(${db.exprGet('probe', 'note', 'alice')} == ${luaStringLiteral('quote " and \\ and 漢')})
apply(nativeOther)
${db.linesSet('probe', 'note', 'nil', 'alice').join('\n')}
assert(${db.exprGet('probe', 'note', 'alice', 'fallback()')} == 41 and defaults == 2)
assert(_dbGet("SELECT note FROM probe WHERE player=?",bob) ~= nil)
-- Reinitialization must retain project rows and both player identities.
assert(load(${luaStringLiteral(source)}))()
assert(_dbGet("SELECT value FROM probe WHERE player=?",alice) == 3)
${disk ? `_dbExec("SHUTDOWN")
local reopened = assert(load(${luaStringLiteral(reopen)}))()
assert(reopened(alice) == 3, "world file reopen lost API state")
local other = assert(load(${luaStringLiteral(otherWorld + '\nreturn function(player) local value = _dbGet("SELECT value FROM probe WHERE player=?", player); _dbExec("SHUTDOWN"); return value end')}))()
assert(other(alice) == nil, "API state crossed world directories")` : '_dbExec("SHUTDOWN")'}
return {{result,"Saved"}}`;
}

/** Real PlayerState balances and native hook-result transitions, plus named failure doubles. */
export function creditScript(roundtrip: boolean): string {
  registerAllBlocks(Blockly);
  const sources: string[] = [];
  for (const amount of [-20, 0, 5]) {
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Credits' },
        inputs: { CHOICES: { block: { type: 'npc_choice', inputs: { ACTIONS: { block: { type: 'npc_give_credits', fields: { AMOUNT: amount } } } } } } },
      }] } }, workspace);
      let source = generateWorkspaceLua(workspace, 'credits');
      if (roundtrip) {
        const state = parseLuaToBlocklyState(source);
        assert.deepEqual(state.npcImport.issues, []);
        Blockly.serialization.workspaces.load(state, workspace);
        source = generateWorkspaceLua(workspace, 'credits');
      }
      const name = amount < 0 ? 'giveCreditsHook_n20' : 'giveCreditsHook_' + amount;
      sources.push(`do
${source}
local fn = ${name}
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local system = create(native,bindings)
local T = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe = luajava.bindClass("GeneratedLuaTextFixture")
local entry = system:getFromState():getStateData():getOutput(T.NEXT,0):getStateData():getOutput(T.NEXT,0):getStateData():getOutput(T.DIALOG_AWNSER,0)
for _,before in ipairs({0,17,20,30}) do
  native:getEntity():setCredits(before)
  nativeOther:getEntity():setCredits(71)
  local expected = before + ${amount} < 0 and -1 or 0
  Probe:enterAndAssert(entry,native,expected)
  local after = expected == 0 and before + ${amount} or before
  assert(native:getEntity():getCredits() == after, "incorrect final credit balance")
  assert(nativeOther:getEntity():getCredits() == 71, "other player's balance changed")
end
assert(fn({getEntity=function() return nil end}) == -1)
-- Failure injection doubles, not claims about a live server lifecycle.
for _,before in ipairs({false,"17",-1,0.5,math.huge,0/0,9007199254740992}) do
  local writes = 0
  local ps = {getCredits=function() return before end, setCredits=function() writes=writes+1 end}
  local ok,err = pcall(fn,{getEntity=function() return ps end})
  assert(not ok and tostring(err):find("CREDIT_BALANCE_RANGE") and writes == 0)
end
native:getEntity():setCredits(9007199254740991)
local ok,err = pcall(fn,native)
if ${amount} > 0 then assert(not ok and tostring(err):find("CREDIT_BALANCE_RANGE"))
else assert(ok and err == 0) end
assert(native:getEntity():getCredits() == 9007199254740991 + math.min(0,${amount}))
if ${amount} ~= 0 then
  local writes = 0
  local ps = {getCredits=function() return 30 end, setCredits=function() writes=writes+1 end}
  local confirmed,diagnostic = pcall(fn,{getEntity=function() return ps end})
  assert(not confirmed and tostring(diagnostic):find("CREDIT_WRITE_UNCONFIRMED") and writes == 1)
end
local writes = 0
local ps = {getCredits=function() return 30 end, setCredits=function() writes=writes+1; error("injected write failure") end}
local written,diagnostic = pcall(fn,{getEntity=function() return ps end})
assert(not written and tostring(diagnostic):find("injected write failure") and writes == 1)
end`);
    } finally { workspace.dispose(); }
  }
  return sources.join('\n') + '\nreturn {{native:format("credits-ok"),"credits-ok"}}';
}
