/** Native hook entry/JDBC proof; grant delivery is an explicit Lua boundary double. */
import Blockly from 'blockly';
import assert from 'node:assert/strict';
import { registerAllBlocks } from '../../ui/src/blocks/index.js';
import { compileWorkspace } from '../../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';
import { sqlReadContract } from '../../src/emitter/RuntimeVariables.js';

export function runtimeVariablesScript(roundtrip: boolean): string {
  registerAllBlocks(Blockly);
  const workspace = new Blockly.Workspace();
  const ref = { block: { type: 'npc_var_ref', fields: { NAME: 'quantity' } } };
  const getter = { type: 'npc_sqlite_get', fields: { TABLE: 'custom', COL: 'quantity', DEFAULT: '0', VAR: 'quantity' }, next: {
    block: { type: 'npc_memory_set', fields: { KEY: 'copied' }, inputs: { VALUE_VAR: ref }, next: {
      block: { type: 'npc_give_type', fields: { TYPE_ID: 12 }, inputs: { COUNT_VAR: ref, GIVEN: { block: {
        type: 'npc_say_value', fields: { VALUE_TYPE: 'credits', TEXT: 'Credits %s' },
      } } } },
    } },
  } };
  let source: string;
  let grantHook: string;
  try {
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [
      { type: 'npc_sqlite_table', fields: { TABLE: 'custom', COLS: 'player VARCHAR(255) PRIMARY KEY, quantity INTEGER' } },
      { type: 'npc_greeting', fields: { TEXT: 'Root', PROJECT_ID: 'runtime_vars', MODULE_ID: 'main' }, inputs: { CHOICES: {
        block: { type: 'npc_choice', fields: { LABEL: 'Read' }, inputs: { ACTIONS: { block: getter } } },
      } } },
    ] } }, workspace);
    let compiled = compileWorkspace(workspace, 'runtime-variables');
    source = compiled.lua;
    if (roundtrip) {
      const imported = parseLuaToBlocklyState(source);
      workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
      compiled = compileWorkspace(workspace, 'runtime-variables-restored');
      source = compiled.lua;
    }
    const grants = compiled.state.nodes.filter(node => node.action?.kind === 'grant-blocks');
    assert.equal(grants.length, 1);
    assert.deepEqual(grants[0].action, { kind: 'grant-blocks', typeId: 12, count: 1 });
    assert.deepEqual(grants[0].bindings, [{ property: 'count', variable: 'quantity' }]);
    grantHook = grants[0].hook;
  } finally { workspace.dispose(); }
  source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "fixture" end}}')
    .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:runtime_variables"');
  const readBodies = [['flag', 'true'], ['zero', '99'], ['empty', '"fallback"'], ['absent', 'nil']].map(([name, fallback]) =>
    `local function read_${name}(dialogObject, __npc_values)\n${sqlReadContract({ TABLE: 'typed', COL: name, DEFAULT: fallback, VAR: name }).body.join('\n')}\nend`).join('\n');
  return source + `
native:getEntity():setName("Alice")
native:getEntity():setCredits(17)
nativeOther:getEntity():setName("Bob")
nativeOther:getEntity():setCredits(23)
local delivered
-- Observe the compiled late-bound call, without replacing its scalar guards.
do local original=${grantHook}
${grantHook}=function(dialogObject,...)
  local boundary={giveType=function(self,typeId,count)
    assert(typeId==12)
    delivered=count
    return 0
  end}
  return original(boundary,...)
end end
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local a = _playerKey(native)
local b = _playerKey(nativeOther)
_dbUpsert("custom","player",a,"quantity",9)
_dbUpsert("custom","player",b,"quantity",3)
local alice, aliceAgain, bob = create(native,bindings), create(native,bindings), create(nativeOther,bindings)
local Transition = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe = luajava.bindClass("GeneratedLuaTextFixture")
local function enter(system)
  local first = system:getFromState():getStateData():getOutput(Transition.NEXT,0)
  return first:getStateData():getOutput(Transition.NEXT,0):getStateData():getOutput(Transition.DIALOG_AWNSER,0)
end
local function step(state,ai)
  Probe:enterAndAssert(state,ai,0)
  return state:getStateData():getOutput(Transition.DIALOG_HOOK,0)
end
local first = step(enter(alice),native)
_dbUpsert("custom","player",a,"quantity",6)
local second = step(enter(aliceAgain),native)
local third = step(enter(bob),nativeOther)
local cases = {}
local function finish(state,ai,player,expected,credits)
  local grant = step(state,ai)
  assert(_memGetNumber(player,"copied",0) == expected, "runtime context leaked")
  local display = step(step(grant,ai),ai)
  assert(delivered == expected, "native scalar argument was captured too early")
  assert(display:onEnter())
  cases[#cases+1] = {display:getMessage(), "Credits " .. credits}
end
finish(second,native,a,6,17)
finish(third,nativeOther,b,3,23)
finish(first,native,a,9,17)
-- Refresh uses the new database value, not the earlier snapshot.
finish(step(enter(alice),native),native,a,6,17)
-- Direct reader/consumer calls exercise initialized nil/false/zero/empty and faults.
local ctx = {values={},initialized={}}
for _, value in ipairs({false,0,""}) do
  ctx.values.probe=value; ctx.initialized.probe=true
  assert(__npc_value(ctx,"probe") == value)
end
ctx.values.probe=nil
assert(__npc_value(ctx,"probe") == nil)
ctx.initialized.probe=nil
local ok, err = pcall(__npc_value,ctx,"probe")
assert(not ok and tostring(err):find("UNINITIALIZED_RUNTIME_VARIABLE",1,true))
_dbExec("CREATE MEMORY TABLE typed(player VARCHAR(255) PRIMARY KEY, flag BOOLEAN, zero INTEGER, empty LONGVARCHAR, absent INTEGER)")
_dbExec("INSERT INTO typed VALUES (?, FALSE, 0, '', NULL)",a)
${readBodies}
read_flag(native,ctx); read_zero(native,ctx); read_empty(native,ctx); read_absent(native,ctx)
assert(__npc_value(ctx,"flag") == false, "false replaced by default")
assert(__npc_value(ctx,"zero") == 0 and __npc_value(ctx,"empty") == "")
assert(__npc_value(ctx,"absent") == nil and ctx.initialized.absent == true)
read_flag(nativeOther,ctx)
assert(__npc_value(ctx,"flag") == true, "missing row must use default")
_dbExec("DROP TABLE typed")
assert(not pcall(read_flag,native,ctx))
assert(not pcall(__npc_value,ctx,"flag"), "failed read exposed stale value")
_dbExec("SHUTDOWN")
return cases`;
}
