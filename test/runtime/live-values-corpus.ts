/** Actual Blockly -> LuaJ/native TextEntry -> installed HSQLDB display assertions. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../../ui/src/blocks/index.js';
import { generateWorkspaceLua } from '../../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';
import { luaStringLiteral } from '../../src/emitter/LuaText.js';
import { liveValueContract } from '../../src/emitter/LiveValue.js';

type BlockSpec = [string, Record<string, string>];
export function liveValueScript(roundtrip: boolean): string {
  registerAllBlocks(Blockly);
  const workspace = new Blockly.Workspace();
  const cases: { before: BlockSpec[]; read: BlockSpec; alice: string; bob: string }[] = [
    { before: [['npc_rep_set', { NPC_ID: 'guild', VALUE: '-5' }]], read: ['npc_get_rep', { NPC_ID: 'guild', TEXT: 'Rep %s / %s 100%% {entity}' }], alice: 'Rep -5 / -5 100% Alice', bob: 'Rep 0 / 0 100% Bob' },
    { before: [['npc_stock_init', { SHOP_ID: 'shop', ITEM_TYPE: '12', QTY: '4' }]], read: ['npc_get_stock', { SHOP_ID: 'shop', ITEM_TYPE: '12', TEXT: 'Stock %s' }], alice: 'Stock 4', bob: 'Stock 4' },
    { before: [['npc_cooldown_set', { ACTION_ID: 'daily', DURATION_SEC: '0' }]], read: ['npc_get_cooldown_remaining', { ACTION_ID: 'daily', TEXT: 'Seconds %s' }], alice: 'Seconds 0', bob: 'Seconds 0' },
    { before: [['npc_world_set', { KEY: 'phase', VALUE: 'é 100% %s' }]], read: ['npc_get_world', { KEY: 'phase', DEFAULT: '', TEXT: 'World [%s]' }], alice: 'World [é 100% %s]', bob: 'World [é 100% %s]' },
    { before: [], read: ['npc_world_get', { KEY: 'missing', DEFAULT: '', SUCCESS: 'Default [{world_val}]' }], alice: 'Default []', bob: 'Default []' },
    { before: [], read: ['npc_say_value', { VALUE_TYPE: 'credits', TEXT: '%s credits', MS: '0' }], alice: '17 credits', bob: '33 credits' },
    { before: [], read: ['npc_get_info', { INFO_TYPE: 'credits', TEXT: 'Credits %s; literal %%s; 50%' }], alice: 'Credits 17; literal %s; 50%', bob: 'Credits 33; literal %s; 50%' },
  ];
  let source: string;
  try {
    const root = workspace.newBlock('npc_greeting');
    for (const [key, value] of Object.entries({ PROJECT_ID: 'live', MODULE_ID: 'main', TEXT: 'Root' })) root.setFieldValue(value, key);
    let choices = root.getInput('CHOICES')!.connection!;
    for (const [index, item] of cases.entries()) {
      const choice = workspace.newBlock('npc_choice'); choice.setFieldValue('Case ' + index, 'LABEL');
      choices.connect(choice.previousConnection!); choices = choice.nextConnection!;
      let connection = choice.getInput('ACTIONS')!.connection!;
      for (const [type, fields] of [...item.before, item.read, ['npc_memory_increment', { KEY: 'continued' + index, AMOUNT: '1' }], ['npc_say', { TEXT: 'Done' }]] as BlockSpec[]) {
        const block = workspace.newBlock(type);
        for (const [key, value] of Object.entries(fields)) block.setFieldValue(value, key);
        connection.connect(block.previousConnection!); connection = block.nextConnection!;
      }
    }
    source = generateWorkspaceLua(workspace, 'live-value');
    if (roundtrip) {
      const state = parseLuaToBlocklyState(source);
      workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
      assert.equal(workspace.getBlocksByType('npc_say_value', false)[0].getFieldValue('MS'), 0);
      source = generateWorkspaceLua(workspace, 'live-value-imported');
    }
  } finally { workspace.dispose(); }
  source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "fixture" end}}')
    .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:live_values"');
  const checks = cases.map((item, index) => `do
  local first = reader(alice, ${index}, ${item.before.length}, true)
  local second = reader(bob, ${index}, ${item.before.length}, false)
  assert(first:onEnter())
  local firstDisplay = first:getStateData():getOutput(Transition.DIALOG_HOOK,0)
  assert(firstDisplay:getMessage()[1] == ${luaStringLiteral(item.alice)}, "Alice live message ${index}: " .. tostring(firstDisplay:getMessage()[1]))
  assert(firstDisplay:onEnter())
  assert(firstDisplay:getAwnsers().length == 2, "display requires Continue and Goodbye")
  assert(_memGetNumber(_playerKey(native), "continued${index}", 0) == 0, "display skipped before Continue")
  assert(second:onEnter())
  local secondDisplay = second:getStateData():getOutput(Transition.DIALOG_HOOK,0)
  assert(secondDisplay:getMessage()[1] == ${luaStringLiteral(item.bob)}, "Bob live message ${index}")
  assert(firstDisplay:getMessage()[1] == ${luaStringLiteral(item.alice)}, "shared live message ${index}")
  local continuation = firstDisplay:getStateData():getOutput(Transition.DIALOG_AWNSER,0)
  assert(continuation:onEnter())
  assert(_memGetNumber(_playerKey(native), "continued${index}", 0) == 1, "Continue did not execute successor")
  assert(_memGetNumber(_playerKey(nativeOther), "continued${index}", 0) == 0, "Continue leaked to other player")
  results[#results+1] = {native:format(firstDisplay:getMessage()[1]), ${luaStringLiteral(item.alice)}}
  results[#results+1] = {native:format(secondDisplay:getMessage()[1]), ${luaStringLiteral(item.bob)}}
end`);
  return source + `
native:getEntity():setName("Alice")
native:getEntity():setCredits(17)
nativeOther:getEntity():setName("Bob")
nativeOther:getEntity():setCredits(33)
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local alice = create(native,bindings)
local bob = create(nativeOther,bindings)
local Transition = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local function reader(system,index,writes,execute)
  local start = system:getFromState():getStateData():getOutput(Transition.NEXT,0)
  local root = start:getStateData():getOutput(Transition.NEXT,0)
  local current = root:getStateData():getOutput(Transition.DIALOG_AWNSER,index)
  for i=1,writes do
    if execute then assert(current:onEnter()) end
    current = current:getStateData():getOutput(Transition.DIALOG_HOOK,0)
  end
  return current
end
local results = {}
${checks.join('\n')}
_repSet(_playerKey(native), "guild", 9)
local refreshed = reader(alice,0,1,false)
assert(refreshed:onEnter())
assert(refreshed:getStateData():getOutput(Transition.DIALOG_HOOK,0):getMessage()[1] == "Rep 9 / 9 100% Alice", "stale value after re-entry")
_dbExec("SHUTDOWN")
return results`;
}

/** Lua expression/error boundaries use explicit player doubles, native formatting. */
export function liveValueBoundaryScript(profile: 'legacy-v1' | 'shared-v1' = 'legacy-v1'): string {
  const checks = [
    ['npc_get_info', { INFO_TYPE: 'credits' }, '-7'],
    ['npc_get_info', { INFO_TYPE: 'health' }, '12'],
    ['npc_get_info', { INFO_TYPE: 'maxHealth' }, '100'],
    ['npc_get_info', { INFO_TYPE: 'factionId' }, '-3'],
    ['npc_get_info', { INFO_TYPE: 'sectorId' }, '0'],
    ['npc_get_info', { INFO_TYPE: 'creative' }, 'false'],
    ['npc_say_value', { VALUE_TYPE: 'convState' }, 'ready %s'],
    ['npc_get_cooldown_remaining', { TEXT: '%s' }, '2'],
    ['npc_get_world', { TEXT: 'Literal %%s; %s / %s; 25% / 50%%\n"é"', DEFAULT: '100% %s' }, 'Literal %s; 100% %s / 100% %s; 25% / 50%\n"é"'],
    ['npc_get_world', { TEXT: '{name}|{partner}|{faction}|{owner}|{self}|{entity}' }, 'NPC|Affinity|Faction|Owner|Self|Player'],
  ] as const;
  const lines = [`local results = {}
local ps = {getCredits=function() return -7 end, getHealth=function() return 12.9 end,
getMaxHealth=function() return 100.1 end, getFactionId=function() return -3 end,
getCurrentSectorId=function() return 0 end, isCreativeModeEnabled=function() return false end,
getName=function() return "Player" end}
local dialog = {getEntity=function() return ps end, getConversationState=function() return "ready %s" end,
getConverationParterName=function() return "NPC" end, getConverationPartnerAffinity=function() return "Affinity" end,
getConverationPartnerFactionName=function() return "Faction" end, getConverationPartnerOwnerName=function() return "Owner" end,
getOwnName=function() return "Self" end}
local function _playerKey() return "player" end
local function _cooldownRemaining() return 1001 end
local function _worldGet(key, default) return default end
local function _repGet() error("READ_FAILED",0) end
local function _dbGet() error("READ_FAILED",0) end`];
  for (const [type, fields, expected] of checks) {
    lines.push('do', 'local function read(dialogObject, _message)', ...liveValueContract(type, fields, profile).body, 'end',
      'local message = native:format("Before")', 'assert(read(dialog, message) == 0)',
      'results[#results+1] = {message, ' + luaStringLiteral(expected) + '}', 'end');
  }
  for (const [type, receiver, diagnostic] of [
    ['npc_get_info', '{getEntity=function() return nil end}', 'LIVE_VALUE_PLAYER_UNAVAILABLE'],
    ['npc_get_world', 'dialog', 'EMPTY_LIVE_VALUE_MESSAGE'],
    ['npc_get_rep', 'dialog', 'READ_FAILED'],
  ]) {
    lines.push('do', 'local function read(dialogObject, _message)', ...liveValueContract(type, { TEXT: '%s' }, profile).body, 'end',
      'local message = native:format("Unchanged")',
      'local ok, failure = pcall(read, ' + receiver + ', message)',
      'assert(not ok and tostring(failure):find(' + luaStringLiteral(diagnostic) + ',1,true), "live error was swallowed")',
      'assert(message[1] == "Unchanged", "failed read overwrote message")', 'end');
  }
  return lines.concat('return results').join('\n');
}
