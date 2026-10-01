/** Real result dispatch and HSQLDB effects; world/item/crew methods are doubles. */
import Blockly from 'blockly';
import { registerAllBlocks } from '../../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';

import { createGenerator } from "../../ui/src/generator/core.js";
let generationContext = createGenerator();
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


/** Historical native graph inspection rejects fabricated singleton-result edges. */
export function sparseResultScript(roundtrip: boolean): string {
  registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
  const binary = ['npc_if_condition', 'npc_check_credits', 'npc_check_player_value', 'npc_check_flag',
    'npc_check_custom_condition', 'npc_is_at_block', 'npc_check_inventory', 'npc_take_item',
    'npc_quest_require_status', 'npc_quest_require_step', 'npc_check_rep', 'npc_check_cooldown',
    'npc_check_stock', 'npc_check_flag_db', 'npc_check_world'];
  const cases: [string, Record<string, unknown>, [number, string][]][] = [
    ...binary.map(type => [type, {}, [[0, 'THEN'], [-1, 'ELSE']]] as [string, Record<string, unknown>, [number, string][]]),
    ['npc_give_type', {}, [[0, 'GIVEN'], [-1, 'INV_FULL']]],
    ['npc_give_meta_item', {}, [[0, 'GIVEN'], [-1, 'NO_CREDITS'], [-2, 'INV_FULL']]],
    ['npc_sell_item', {}, [[0, 'SOLD'], [-1, 'NO_CREDITS'], [-2, 'INV_FULL']]],
    ['npc_hire', { PRICE: 0 }, [[0, 'HIRED'], [-2, 'CREW_FULL'], [-3, 'REFUSED']]],
    ['npc_unhire', {}, [[0, 'SUCCESS'], [-1, 'FAIL']]],
    ['npc_spawn_crew', {}, [[0, 'SUCCESS'], [-1, 'NO_CREDITS'], [-2, 'CREW_FULL']]],
    ['npc_stock_sell', {}, [[0, 'SOLD'], [1, 'FAIL']]],
    ['npc_give_credits', { AMOUNT: 3 }, [[0, 'SUCCESS'], [-1, 'FAIL']]],
  ];
  // Split native scripts by result ordinal to stay below LuaJ's 200-local limit.
  const scripts: string[] = [];
  for (let ordinal = 0; ordinal < 3; ordinal++) {
    let choices: any;
    const assertions: string[] = [];
    for (const [type, fields, results] of cases) {
      if (ordinal >= results.length) continue;
      const [code, input] = results[ordinal], index = assertions.length;
      const text = type + '/' + code;
      // Partial outcomes belong to the retained compatibility profile, not the
      // strict typed predicate bridge, whose two outcomes are mandatory.
      const block = { type, fields, data: JSON.stringify({ conditionProfile: 'legacy-v1' }), extraState: { resultCodes: [code] }, inputs: {
        [input]: { block: { type: 'npc_say', fields: { TEXT: text, MS: 0 } } },
      } };
      const choice: any = { type: 'npc_choice', fields: { LABEL: text }, inputs: { ACTIONS: { block } } };
      if (choices) choice.next = { block: choices };
      choices = choice;
      assertions.push(`do
  local state = enter(system,INDEX_${index})
  ${results.map(([candidate]) => `assert(state:getStateData():existsOutput(Transition.DIALOG_HOOK,${candidate}) == ${candidate === code}, "fabricated or missing native result: ${text}")`).join('\n  ')}
  messages[#messages+1] = {state:getStateData():getOutput(Transition.DIALOG_HOOK,${code}):getMessage(),"${text}"}
end`);
    }
    // Choices were prepended; assign indices in their actual traversal order.
    const count = assertions.length;
    for (let index = 0; index < count; index++) assertions[index] = assertions[index].replace('INDEX_' + index, String(count - 1 - index));
    try {
      workspace.clear();
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
        TEXT: 'Root', PROJECT_ID: 'sparse', MODULE_ID: 'main',
      }, inputs: { CHOICES: { block: choices } } }] } }, workspace);
      let source = generateWorkspaceLua(workspace, 'sparse');
      if (roundtrip) {
        const imported = parseLuaToBlocklyState(source);
        workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
        source = generateWorkspaceLua(workspace, 'sparse-imported');
      }
      source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "fixture" end}}')
        .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:sparse' + ordinal + '"');
      scripts.push(source + `
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local system = create(native,bindings)
local Transition = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local function enter(system,index)
  local start = system:getFromState():getStateData():getOutput(Transition.NEXT,0)
  return start:getStateData():getOutput(Transition.NEXT,0):getStateData():getOutput(Transition.DIALOG_AWNSER,index)
end
local messages = {}
${assertions.join('\n')}
if _dbExec then _dbExec("SHUTDOWN") end
return messages`);
    } finally { workspace.clear(); }
  }
  workspace.dispose();
  // Each script has its own environment; same-named helpers cannot cross cases.
  return 'local messages = {}\n' + scripts.map(source => `do
local env = setmetatable({}, {__index=_G})
env._G = env
local chunk = assert(load(${JSON.stringify(source)},"sparse","t",env))
for _,row in ipairs(chunk()) do messages[#messages+1] = row end
end`).join('\n') + '\nreturn messages';
}

export function resultScript(roundtrip: boolean, lineEnding = '\n'): string {
  registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
  // Independent source-backed expectations, not the implementation's result map.
  const cases = [
    ['npc_activate_block', 'activateBlock', { X: 1, Y: -2, Z: 3, STATE: 'false' }, [0, 1, -1]],
    ['npc_activate_block', 'activateBlockSwitch', { X: 1, Y: -2, Z: 3, STATE: 'toggle' }, [0, -1]],
    ['npc_move_to', 'moveTo', { X: 1, Y: -2, Z: 3 }, [-1]],
    ['npc_give_gravity', 'giveGravity', { STATE: 'false' }, [0, 1, -1]],
    ['npc_destroy_ship', 'destroyShip', { UID: 'ENTITY_SHIP_fixture' }, [1, -1]],
    // Legacy raw-source return dispatch only. The supported tutorial block now
    // refuses export: 0.304.7 preserves this method as a no-op, not an action.
    ['npc_custom_hook', 'callTutorial', { NAME: 'legacyTutorialNoop', BODY: 'return dialogObject:callTutorial("intro")' }, [0]],
    ['npc_custom_hook', '', { NAME: 'customResults', BODY: 'return dialogObject:getEntity():getCredits() - 2147483648' }, [-2147483648, -1, 0, 7, 2147483647]],
    ['npc_give_type', 'giveType', { TYPE_ID: 424, COUNT: 2 }, [0, -1]],
    ['npc_give_meta_item', 'giveMetaItem', { META_TYPE: 'WEAPON', SUB_TYPE: 0, COST: 0 }, [0, -1, -2]],
    ['npc_sell_item', 'giveLaserWeapon', { ITEM: 'laser', PRICE: 0 }, [0, -1, -2]],
    ['npc_hire', 'hireConverationPartner', { PRICE: 0 }, [0, -2, -3]],
    ['npc_unhire', 'unhireConverationPartner', {}, [0, -1]],
    ['npc_spawn_crew', 'spawnCrew', { PRICE: 0 }, [0, -1, -2]],
  ] as const;
  let choices: any;
  for (let index = cases.length - 1; index >= 0; index--) {
    const [type, , fields, codes] = cases[index];
    const inputs = Object.fromEntries(codes.map((code, branch) => {
      const mapped = { npc_give_type: { 0: 'GIVEN', '-1': 'INV_FULL' }, npc_give_meta_item: { 0: 'GIVEN', '-1': 'NO_CREDITS', '-2': 'INV_FULL' },
        npc_sell_item: { 0: 'SOLD', '-1': 'NO_CREDITS', '-2': 'INV_FULL' }, npc_hire: { 0: 'HIRED', '-2': 'CREW_FULL', '-3': 'REFUSED' },
        npc_unhire: { 0: 'SUCCESS', '-1': 'FAIL' }, npc_spawn_crew: { 0: 'SUCCESS', '-1': 'NO_CREDITS', '-2': 'CREW_FULL' } };
      const input = mapped[type]?.[code] ?? (type === 'npc_custom_hook' && code === 0 || type === 'npc_destroy_ship' && code === 1 ? 'SUCCESS'
        : (type === 'npc_custom_hook' || type === 'npc_destroy_ship') && code === -1 ? 'FAIL' : 'RESULT_' + code);
      return [input, { block: { type: 'npc_memory_increment', fields: { KEY: 'case' + index + 'result' + branch, AMOUNT: 1 }, next: {
        block: { type: 'npc_say', fields: { TEXT: 'Case ' + index + ' result ' + code, MS: branch } },
      } } }];
    }));
    const choice: any = { type: 'npc_choice', fields: { LABEL: 'Case ' + index }, inputs: { ACTIONS: { block: { type, fields, inputs, extraState: { resultCodes: codes } } } } };
    if (choices) choice.next = { block: choices };
    choices = choice;
  }
  let source: string;
  const wrappers: string[] = [];
  try {
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
      TEXT: 'Root', PROJECT_ID: 'results', MODULE_ID: 'main',
    }, inputs: { CHOICES: { block: choices } } }] } }, workspace);
    source = generateWorkspaceLua(workspace, 'results');
    if (roundtrip) {
      const imported = parseLuaToBlocklyState(source.replace(/\n/g, lineEnding));
      workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
      source = generateWorkspaceLua(workspace, 'results-imported');
    }
    const root = generationContext.state.nodes.find(node => node.varName === generationContext.state.rootVar);
    for (const [index, [, method]] of cases.entries()) {
      if (!method) continue;
      const hook = generationContext.state.nodes.find(node => node.varName === root.choices[index].targetVarName).hook;
      wrappers.push(`do local original = ${hook}
${hook} = function(dialogObject, ...)
  local boundary = {${method}=function() probe_calls = probe_calls + 1; return probe_result end}
  return original(boundary, ...)
end end`);
    }
  } finally { workspace.dispose(); }
  source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "fixture" end}}')
    .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:results"');
  return source + '\n-- STUBBED world/item/crew effects; original hooks, descriptors, guards and edges execute.\n' + wrappers.join('\n') + `
native:getEntity():setName("Alice")
nativeOther:getEntity():setName("Bob")
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local alice,bob = create(native,bindings),create(nativeOther,bindings)
local Transition = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe = luajava.bindClass("GeneratedLuaTextFixture")
local function enter(system,index)
  local start = system:getFromState():getStateData():getOutput(Transition.NEXT,0)
  return start:getStateData():getOutput(Transition.NEXT,0):getStateData():getOutput(Transition.DIALOG_AWNSER,index)
end
local function step(state,ai,code)
  Probe:enterAndAssert(state,ai,code)
  return state:getStateData():getOutput(Transition.DIALOG_HOOK,code)
end
local expected = {{0,1,-1},{0,-1},{-1},{0,1,-1},{1,-1},{0},{-2147483648,-1,0,7,2147483647},{0,-1},{0,-1,-2},{0,-1,-2},{0,-2,-3},{0,-1},{0,-1,-2}}
local results = {}
local a,b = _playerKey(native),_playerKey(nativeOther)
for index,codes in ipairs(expected) do
  for branch,code in ipairs(codes) do
    -- Native PlayerState clamps negative credits; shift the input, not the oracle.
    native:getEntity():setCredits(code + 2147483648)
    nativeOther:getEntity():setCredits(code + 2147483648)
    probe_calls = 0
    probe_result = code
    local key = "case"..(index-1).."result"..(branch-1)
    local first = step(step(enter(alice,index-1),native,code),native,0)
    assert(_memGetNumber(a,key,0)==1 and _memGetNumber(b,key,0)==0, "wrong result effect or player")
    local second = step(step(enter(bob,index-1),nativeOther,code),nativeOther,0)
    assert(_memGetNumber(b,key,0)==1 and _memGetNumber(a,key,0)==1, "result effect replay or player leak")
    assert(probe_calls == (index == 7 and 0 or 2), "native effect boundary call count")
    local text = "Case "..(index-1).." result "..code
    results[#results+1] = {first:getMessage(),text}
    results[#results+1] = {second:getMessage(),text}
  end
end
_dbExec("SHUTDOWN")
return results`;
}
