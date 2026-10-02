/** Generated-Lua assertions execute on the installed HSQLDB, not a SQL emulator. */
import assert from 'node:assert/strict';
import { emitJdbcRuntime } from '../../src/db/JdbcRuntime.js';



import Blockly from 'blockly';
import { registerAllBlocks } from '../../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../../ui/src/compileWorkspace.js';
import { luaStringLiteral } from '../../src/emitter/LuaText.js';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';
import { createGenerator } from "../../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


/** Follow real native reaction edges while SQL mutations execute on isolated HSQLDB. */
export function storageChainScript(roundtrip: boolean): string {
  registerAllBlocks(Blockly);
  const workspace = new Blockly.Workspace();
  let source: string;
  const actions: [string, Record<string, string>][] = [
    ['npc_memory_set', { KEY: 'counter', VALUE: '1' }], ['npc_memory_set', { KEY: 'counter', VALUE: '2' }],
    ['npc_memory_increment', { KEY: 'counter', AMOUNT: '3' }],
    ['npc_rep_set', { NPC_ID: 'guild', VALUE: '-5' }], ['npc_rep_add', { NPC_ID: 'guild', DELTA: '0' }],
    ['npc_rep_reset', { NPC_ID: 'other' }], ['npc_cooldown_set', { ACTION_ID: 'daily', DURATION_SEC: '0' }],
    ['npc_cooldown_clear', { ACTION_ID: 'daily' }], ['npc_stock_init', { SHOP_ID: 'shop', ITEM_TYPE: '12', QTY: '4' }],
    ['npc_stock_add', { SHOP_ID: 'shop', ITEM_TYPE: '12', QTY: '0' }],
    ['npc_stock_reset', { SHOP_ID: 'shop', ITEM_TYPE: '12', QTY: '2' }],
    ['npc_flag_set', { FLAG_NAME: 'ready', VALUE: 'true' }],
    ['npc_world_set', { KEY: 'phase', VALUE: 'first' }], ['npc_world_set', { KEY: 'phase', VALUE: 'second' }],
    ['npc_quest_start', { QUEST_ID: 'q', STEP: '1' }], ['npc_quest_set_step', { QUEST_ID: 'q', STEP: '2' }],
    ['npc_sqlite_set', { TABLE: 'custom', COL: 'score', VALUE: '7' }],
    ['npc_sqlite_set', { TABLE: 'custom', COL: 'score', VALUE: '9' }],
    ['npc_sqlite_increment', { TABLE: 'custom', COL: 'score', AMOUNT: '3' }],
  ];
  try {
    const greeting = workspace.newBlock('npc_greeting');
    greeting.setFieldValue('chain', 'PROJECT_ID'); greeting.setFieldValue('main', 'MODULE_ID');
    greeting.setFieldValue('Root', 'TEXT');
    const table = workspace.newBlock('npc_sqlite_table');
    table.setFieldValue('custom', 'TABLE');
    table.setFieldValue("player VARCHAR(255) NOT NULL, score INTEGER DEFAULT 0, note TEXT DEFAULT 'it''s, (safe)', PRIMARY KEY(player)", 'COLS');
    const choice = workspace.newBlock('npc_choice');
    greeting.getInput('CHOICES')!.connection!.connect(choice.previousConnection!);
    let connection = choice.getInput('ACTIONS')!.connection!;
    for (const [type, fields] of actions) {
      const block = workspace.newBlock(type);
      for (const [name, value] of Object.entries(fields)) block.setFieldValue(value, name);
      connection.connect(block.previousConnection!); connection = block.nextConnection!;
    }
    const final = workspace.newBlock('npc_say'); final.setFieldValue('Chain complete', 'TEXT');
    connection.connect(final.previousConnection!);
    source = generateWorkspaceLua(workspace, 'chain');
    if (roundtrip) {
      const state = parseLuaToBlocklyState(source);
      let action = state.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
      for (const [type] of actions) {
        assert.equal(action.type, type);
        const original = workspace.getBlocksByType(type, false)[0];
        for (const field of Object.keys(action.fields)) assert.ok(original.getField(field), 'unknown imported field: ' + type + '.' + field);
        action = action.next.block;
      }
      assert.equal(action.type, 'npc_say'); assert.equal(action.fields.TEXT, 'Chain complete');
      workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
      source = generateWorkspaceLua(workspace, 'chain-imported');
    }
  } finally { workspace.dispose(); }
  source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "fixture" end}}')
    .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:action_chain"');
  return source + `
native:getEntity():setName("Alice")
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key, value in pairs(_G) do if type(value) == "function" then bindings:put(key,value) end end
local system = create(native, bindings)
local Transition = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
-- The native factory's main state is its end state, not the authored greeting.
local start = system:getFromState():getStateData():getOutput(Transition.NEXT,0)
local root = start:getStateData():getOutput(Transition.NEXT,0)
assert(root:getMessage()[1] == "Root", "native entry did not reach the greeting")
local current = root:getStateData():getOutput(Transition.DIALOG_AWNSER,0)
assert(current:getMessage()[1] == "Saving memory...", "wrong first authored action")
for index = 1, ${actions.length} do
  assert(current:onEnter(), "native entry refused at " .. index)
  current = current:getStateData():getOutput(Transition.DIALOG_HOOK,0)
  assert(current ~= nil, "missing native continuation at " .. index)
end
assert(current:getMessage()[1] == "Chain complete", "chain did not reach its authored terminal")
local player = _playerKey(native)
assert(_memGetNumber(player,"counter",0) == 5 and _repGet(player,"guild") == -5, "ordered player mutations or zero delta lost")
assert(_repGet(player,"other") == 0 and not _cooldownActive(player,"daily"))
assert(_stockGet("shop",12) == 2 and _flagGet(player,"ready") and _worldGet("phase","") == "second")
assert(_questStep(player,"q") == 2 and _questStatus(player,"q") == "active")
assert(_dbGet("SELECT score FROM custom WHERE player=?", player) == 12, "custom table continuation lost")
assert(_dbGet("SELECT note FROM custom WHERE player=?", player) == "it's, (safe)", "SQL literal default changed")
assert(_memGetNumber("ENTITY_PLAYERSTATE_Bob","counter",0) == 0, "player isolation lost")
_dbExec("SHUTDOWN")
return {{native:format("chain-ok"), "chain-ok"}}`;
}

/** Every built-in subsystem combination, compiled from real connected Blockly blocks. */
export function subsystemScript(mutate: boolean): string {
  registerAllBlocks(Blockly);
  const families = [
    ['npc_memory_set', 'NPC_MEMORY'], ['npc_quest_start', 'NPC_QUESTS'],
    ['npc_rep_set', 'NPC_REPUTATION'], ['npc_cooldown_set', 'NPC_COOLDOWNS'],
    ['npc_stock_init', 'NPC_SHOP_STOCK'], ['npc_world_set', 'NPC_WORLD_STATE'],
  ];
  const cases: string[] = [];
  for (let mask = 0; mask < 64; mask++) {
    const workspace = new Blockly.Workspace();
    try {
      const greeting = workspace.newBlock('npc_greeting');
      greeting.setFieldValue('matrix', 'PROJECT_ID'); greeting.setFieldValue('main', 'MODULE_ID');
      let connection = greeting.getInput('CHOICES')!.connection!;
      const tables: string[] = [];
      families.forEach(([type, table], bit) => {
        const active = workspace.newBlock(type);
        if (type === 'npc_stock_init') active.setFieldValue('488', 'ITEM_TYPE');
        if (mask & (1 << bit)) {
          const choice = workspace.newBlock('npc_choice');
          connection.connect(choice.previousConnection!); connection = choice.nextConnection!;
          choice.getInput('ACTIONS')!.connection!.connect(active.previousConnection!);
          tables.push('NPC_P_MATRIX.' + table);
          if (type === 'npc_quest_start') tables.push(...[
            'NPC_QUEST_CONTRACT', 'NPC_QUEST_INSTANCES', 'NPC_QUEST_INVOCATIONS',
            'NPC_EFFECT_CONTRACT', 'NPC_EFFECT_OPERATIONS', 'NPC_EFFECT_LOCKS', 'NPC_EFFECT_EVENTS',
          ].map(name => 'NPC_P_MATRIX.' + name));
        }
        // The other active block remains detached. A separate disabled subtree
        // must not activate the family either, including quest generator flags.
        const disabled = workspace.newBlock('npc_choice'); disabled.setEnabled(false);
        connection.connect(disabled.previousConnection!); connection = disabled.nextConnection!;
        disabled.getInput('ACTIONS')!.connection!.connect(workspace.newBlock(type).previousConnection!);
      });
      if (mask !== 0) tables.push('PUBLIC.NPC_CREATOR_IDENTITY_CONTRACT', 'NPC_P_MATRIX.NPC_CREATOR_SCHEMA');
      const url = 'jdbc:hsqldb:mem:subsystem_' + mask;
      let source = generateWorkspaceLua(workspace, 'subsystem-' + mask)
        .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "fixture" end}}')
        .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = ' + luaStringLiteral(url));
      if (mutate) source = source.replaceAll('\\"NPC_MEMORY\\"', '\\"UNEXPECTED_MEMORY\\"');
      cases.push(`do
local initialize = assert(load(${luaStringLiteral(source)}))
for restart = 1, 2 do
  initialize()
  inspect(${luaStringLiteral(url)}, {${tables.map(luaStringLiteral).join(',')}})
end
local c = driver:getConnection(${luaStringLiteral(url)}, "SA", "")
local s = c:createStatement(); s:execute("SHUTDOWN"); s:close(); c:close()
end`);
    } finally { workspace.dispose(); }
  }
  return `local driver = luajava.bindClass("java.sql.DriverManager")
luajava.bindClass("org.hsqldb.jdbc.JDBCDriver")
local function inspect(url, names)
  local expected = {}; for _, name in ipairs(names) do expected[name] = true end
  local c = driver:getConnection(url, "SA", "")
  local s = c:createStatement()
  local rs = s:executeQuery("SELECT TABLE_SCHEM,TABLE_NAME FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM IN ('PUBLIC','NPC_P_MATRIX')")
  local count = 0
  while rs:next() do
    local name = rs:getString(1) .. "." .. rs:getString(2)
    assert(expected[name], "unexpected subsystem table: " .. name)
    expected[name] = nil; count = count + 1
  end
  rs:close(); s:close(); c:close()
  assert(count == #names, "missing subsystem table")
end
${cases.join('\n')}
return {{native:format("subsystems-ok"), "subsystems-ok"}}`;
}

export function persistenceScript(file: boolean): string {
  resetState();
  generationContext.state.rootVar = generationContext.makeNode('Isolated JDBC qualification');
  for (const flag of ['usesQuestTable', 'usesHsqlMemory', 'usesReputation', 'usesCooldowns', 'usesShopStock', 'usesWorldState']) generationContext.state[flag] = true;
  generationContext.state.dbTables.set('probe', { cols: 'player VARCHAR(255) PRIMARY KEY, n DOUBLE, b BOOLEAN, s LONGVARCHAR, z INTEGER, big BIGINT' });
  const fields = { QUEST_ID: 'identity_quest', STEP: 1 };
  const startQuest = generationContext.processActionBlock({ type: 'npc_quest_start', getFieldValue: (name: string) => fields[name], getNextBlock: () => null }, generationContext.state.rootVar);
  generationContext.getNode(generationContext.state.rootVar).choices.push({ label: 'Start', targetVarName: startQuest });
  let source = generationContext.emitLua('jdbc-native', { projectId: 'fixture', moduleId: 'main' });
  // Only world configuration is supplied by the fixture. JDBC, DDL and helpers are real.
  source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "Fixture" end}}');
  if (!file) source = source.replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:npc_qualification"');
  const reinitialize = source.split('\n').filter(line => line.startsWith('_dbExec("CREATE CACHED TABLE')).join('\n');
  return source + '\n' + reinitialize + `
native:getEntity():setName("Alice")
nativeOther:getEntity():setName("Bob")
local alice, bob = _playerKey(native), _playerKey(nativeOther)
assert(alice == "ENTITY_PLAYERSTATE_Alice" and bob == "ENTITY_PLAYERSTATE_Bob" and alice ~= bob, "player keys must match distinct native identities")
assert(${generationContext.getNode(startQuest).hook}(native,"identity_start") == 0)
assert(_questStatus(alice, "identity_quest") == "active" and _questStatus(bob, "identity_quest") == "none")
assert(${generationContext.getNode(startQuest).hook}(nativeOther,"identity_start") == 0)
_questSet(alice, "identity_quest", "complete", 2)
assert(_questStatus(bob, "identity_quest") == "active" and _questStep(bob, "identity_quest") == 1)
local renamedNpc = {getEntity=function() return native:getEntity() end, getOwnName=function() error("NPC names must never identify players") end}
assert(_playerKey(renamedNpc) == alice)
native:getEntity():setName("RenamedAccount")
assert(_playerKey(native) ~= alice and _questStatus(_playerKey(native), "identity_quest") == "none", "account rename needs explicit reconciliation")
native:getEntity():setName("Alice")
assert(_questStatus(_playerKey(native), "identity_quest") == "complete")
assert(not pcall(_playerKey, nil))
assert(not pcall(_playerKey, {getEntity=function() return nil end, getOwnName=function() return "Alice" end}))
for _, name in ipairs({"", string.rep("x",256)}) do nativeOther:getEntity():setName(name); assert(not pcall(_playerKey,nativeOther)) end
nativeOther:getEntity():setName(nil); assert(not pcall(_playerKey,nativeOther))
nativeOther:getEntity():setName("Bob")
for _, key in ipairs({7, "wrong", "ENTITY_PLAYERSTATE_Alice"}) do
  local fake = {getName=function() return "Bob" end, getUniqueIdentifier=function() return key end}
  assert(not pcall(_playerKey, {getEntity=function() return fake end}))
end
_dbRequirePlayerIdentityProfile()
_dbExec("UPDATE PUBLIC.npc_creator_identity_contract SET profile='future/v2'")
assert(not pcall(_dbRequirePlayerIdentityProfile))
_dbExec("UPDATE PUBLIC.npc_creator_identity_contract SET profile='playerstate-name/v1'")
_dbExec("INSERT INTO PUBLIC.npc_creator_identity_contract VALUES(2,'playerstate-name/v1')")
assert(not pcall(_dbRequirePlayerIdentityProfile))
_dbExec("DELETE FROM PUBLIC.npc_creator_identity_contract WHERE id=1")
assert(not pcall(_dbRequirePlayerIdentityProfile))
_dbExec("DELETE FROM PUBLIC.npc_creator_identity_contract WHERE id=2")
assert(not pcall(_dbRequirePlayerIdentityProfile))
_dbExec("INSERT INTO PUBLIC.npc_creator_identity_contract VALUES(1,'playerstate-name/v1')")
_dbRequirePlayerIdentityProfile()
local originalOpen = _dbOpen
_dbSchema = "PUBLIC"
for _, name in ipairs({"NPC_QUESTS", "NPC_MEMORY", "NPC_REPUTATION", "NPC_COOLDOWNS", "NPC_SHOP_STOCK", "NPC_WORLD_STATE", "PROBE", "NPC_QUEST_CONTRACT", "NPC_QUEST_INSTANCES", "NPC_QUEST_INVOCATIONS"}) do
  _dbOpen = function() return _DriverManager:getConnection("jdbc:hsqldb:mem:legacy_" .. name, "SA", "") end
  _dbExec("CREATE TABLE " .. name .. " (player VARCHAR(255), amount INTEGER)")
  _dbExec("INSERT INTO " .. name .. " VALUES('Ambiguous NPC',42)")
  local ok, failure = pcall(_dbRequirePlayerIdentityProfile)
  assert(not ok and tostring(failure):find("LEGACY_PERSISTENCE_RECONCILIATION_REQUIRED",1,true), "legacy rows must be blocked, not assigned to a player")
  assert(_dbGet("SELECT COUNT(*) FROM " .. name) == 1 and _dbGet("SELECT player FROM " .. name) == "Ambiguous NPC")
  assert(not _dbTableExists("NPC_CREATOR_IDENTITY_CONTRACT"), "legacy preflight must not stamp unknown rows as migrated")
  _dbExec("DELETE FROM " .. name)
  _dbRequirePlayerIdentityProfile()
  assert(_dbTableExists("NPC_CREATOR_IDENTITY_CONTRACT"), "empty legacy tables need no ownership inference")
  _dbExec("SHUTDOWN")
end
_dbOpen = originalOpen
_dbSchema = _targetSchema
assert(_dbExec("INSERT INTO probe(player,n,b,s,z,big) VALUES(?,?,?,?,?,?)", "p1", 0, false, nil, 7, 9007199254740991) == 1)
assert(_dbGet("SELECT s FROM probe WHERE player=?", "p1") == nil)
assert(_dbGet("SELECT z FROM probe WHERE player=?", "p1") == 7, "nil must not truncate later parameters")
assert(_dbGet("SELECT big FROM probe WHERE player=?", "p1") == 9007199254740991)
assert(_dbGetPlayerValue("probe", "b", "p1", true) == false, "false must not become a default")
assert(_dbGetPlayerValue("probe", "n", "p1", 42) == 0)
assert(_dbGetPlayerValue("probe", "s", "p1", "fallback") == "fallback")
assert(_dbGetPlayerText("probe", "b", "p1", true) == "false")
assert(_dbGetPlayerText("probe", "s", "missing", false) == "false")
assert(_dbGetPlayerText("probe", "s", "missing", nil) == "")
assert(_dbGetPlayerNumber("probe", "s", "missing", "7") == 7)
assert(_dbGetPlayerNumber("probe", "s", "missing", "invalid") == 0)
assert(_dbHasPlayerRow("probe", "p1") and not _dbHasPlayerRow("probe", "absent"))
assert(_dbExec("UPDATE probe SET n=? WHERE player=?", 1.5, "p1") == 1)
assert(_dbGet("SELECT n FROM probe WHERE player=?", "p1") == 1.5)
assert(_dbExec("UPDATE probe SET n=? WHERE player=?", 7, "absent") == 0)
_dbUpsert("probe", "player", "p2", "n", 4)
_dbUpsert("probe", "player", "p2", "n", 6)
_dbIncrement("probe", "player", "p2", "n")
_dbIncrement("probe", "player", "p3", "n", 2)
_dbUpsert("probe", "player", "p4", "n", nil)
_dbIncrement("probe", "player", "p4", "n", 3)
assert(_dbGetPlayerNumber("probe", "n", "p2", 0) == 7)
assert(_dbGetPlayerNumber("probe", "n", "p3", 0) == 2)
assert(_dbGetPlayerNumber("probe", "n", "p4", 0) == 3)
assert(_questStatus("p1", "q") == "none" and _questStep("p1", "q") == 0)
_questSet("p1", "q", "active", 1)
local started = _dbGet("SELECT started_at FROM npc_quests WHERE player=? AND quest_id=?", "p1", _moduleKey("q"))
_questSet("p1", "q", "complete", 2)
assert(_questStatus("p1", "q") == "complete" and _questStep("p1", "q") == 2)
assert(_dbGet("SELECT started_at FROM npc_quests WHERE player=? AND quest_id=?", "p1", _moduleKey("q")) == started)
assert(_dbGet("SELECT completed_at FROM npc_quests WHERE player=? AND quest_id=?", "p1", _moduleKey("q")) >= started)
_questSet("p2", "q", "failed", 0)
assert(_dbGet("SELECT completed_at FROM npc_quests WHERE player=? AND quest_id=?", "p2", _moduleKey("q")) > 0)
assert(_questStatus("p3", "q") == "none", "independent explicit player keys")
assert(not _memHas("p1", "k") and _memGetText("p1", "k") == "")
_memSet("p1", "k", "quoted ' Unicode é, ")
assert(_memHas("p1", "k") and _memGetText("p1", "k") == "quoted ' Unicode é, ")
_memSet("p1", "k", 2)
_memIncrement("p1", "k", 3)
_memIncrement("p2", "k")
assert(_memGetNumber("p1", "k", 0) == 5 and _memGetNumber("p2", "k", 0) == 1)
assert(_memGetNumber("p3", "k", "invalid") == 0)
_flagSet("p1", "f", false)
assert(not _flagGet("p1", "f"))
_flagSet("p1", "f", true)
assert(_flagGet("p1", "f") and not _flagGet("p2", "f"))
assert(_repGet("p1", "npc1") == 0)
_repAdd("p1", "npc1", 5)
_repAdd("p1", "npc1", -2)
assert(_repGet("p1", "npc1") == 3 and _repGet("p1", "npc2") == 0 and _repGet("p2", "npc1") == 0)
_repSet("p1", "npc1", 9)
_repSet("p2", "npc1", 8)
assert(_repGet("p1", "npc1") == 9 and _repGet("p2", "npc1") == 8)
assert(not _cooldownActive("p1", "daily") and _cooldownRemaining("p1", "daily") == 0)
_cooldownSet("p1", "clear", 600000)
_cooldownClear("p1", "clear")
_cooldownClear("p1", "clear")
assert(not _cooldownActive("p1", "clear"))
_cooldownSet("p1", "daily", 600000)
assert(_cooldownActive("p1", "daily") and _cooldownRemaining("p1", "daily") > 0)
_cooldownSet("p1", "daily", -1)
assert(not _cooldownActive("p1", "daily") and _cooldownRemaining("p1", "daily") == 0)
assert(_stockGet("shop", 1) == 0 and not _stockTake("shop", 1, 1))
_stockInit("shop", 1, 2)
_stockInit("shop", 1, 99)
assert(_stockGet("shop", 1) == 2)
assert(not _stockTake("shop", 1, 3) and _stockGet("shop", 1) == 2)
assert(_stockTake("shop", 1, 2) and not _stockTake("shop", 1, 1))
assert(_stockGet("shop", 1) == 0)
_stockAdd("shop", 1, 3)
_stockAdd("shop", 2, 4)
assert(_stockGet("shop", 1) == 3 and _stockGet("shop", 2) == 4)
_stockSet("reset", 1, 2)
_stockSet("reset", 1, 0)
assert(_stockGet("reset", 1) == 0)
_stockInit("concurrent", 1, 37)
local ready = luajava.newInstance("java.util.concurrent.CountDownLatch", 2)
local start = luajava.newInstance("java.util.concurrent.CountDownLatch", 1)
local wins = luajava.newInstance("java.util.concurrent.atomic.AtomicInteger", 0)
local failures = luajava.newInstance("java.util.concurrent.ConcurrentLinkedQueue")
local threads = {}
for i = 1, 2 do
  local runnable = luajava.createProxy("java.lang.Runnable", {run=function()
    local ok, failure = pcall(function()
      ready:countDown()
      start:await()
      for attempt = 1, 32 do
        if _stockTake("concurrent", 1, 1) then wins:incrementAndGet() end
      end
    end)
    if not ok then failures:add(tostring(failure)) end
  end})
  threads[i] = luajava.newInstance("java.lang.Thread", runnable)
  threads[i]:start()
end
assert(ready:await(30, luajava.bindClass("java.util.concurrent.TimeUnit").SECONDS), "workers must start")
start:countDown()
for i = 1, 2 do threads[i]:join(30000); assert(not threads[i]:isAlive(), "worker timeout") end
assert(failures:isEmpty(), "concurrent JDBC failure: " .. tostring(failures))
assert(wins:get() == 37 and _stockGet("concurrent", 1) == 0, "concurrent stock must not oversell")
for _, qty in ipairs({-1, 0.5, "1", 2147483648, 0/0, math.huge}) do
  assert(not pcall(_stockInit, "bad", 1, qty))
  assert(not pcall(_stockAdd, "bad", 1, qty))
  assert(not pcall(_stockSet, "bad", 1, qty))
  assert(not pcall(_stockTake, "shop", 1, qty))
end
assert(not pcall(_stockTake, "shop", 1, 0))
assert(_worldGet("phase", "none") == "none" and _worldGetNumber("phase", "invalid") == 0)
_worldSet("phase", "start")
assert(_worldGet("phase", "none") == "start")
_worldSet("phase", 2)
assert(_worldGetNumber("phase", 0) == 2)
${reinitialize}
assert(_questStatus("p1", "q") == "complete" and _stockGet("shop", 1) == 3, "reinitialization must preserve rows")
for _, value in ipairs({{}, function() end, math.huge, 0/0, 9007199254740992}) do
  assert(not pcall(_dbExec, "UPDATE probe SET n=? WHERE player='p1'", value))
end
_dbExec("UPDATE probe SET big=9007199254740992 WHERE player='p1'")
assert(not pcall(_dbGet, "SELECT big FROM probe WHERE player='p1'"))
assert(not pcall(_dbGet, "SELECT missing FROM absent"))
assert(not pcall(_dbExec, "INSERT INTO probe(player) VALUES(?)", "p1"))
for i = 1, 64 do assert(_dbGetPlayerValue("probe", "b", "p1", true) == false) end
assert(_dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SESSIONS") == 1, "connections must not leak")
_dbExec("SHUTDOWN")
${file ? 'assert(luajava.newInstance("java.io.File", "./server-database/fixture/npc_data/npc_state.properties"):exists())' : ''}
${file ? 'assert(_questStatus("p1", "q") == "complete", "disk progress must survive shutdown/reopen"); _dbExec("SHUTDOWN")' : ''}
return {{native:format("jdbc-ok"), "jdbc-ok"}}
`;
}

/** Separate generated script instances; only the world configuration is supplied. */
export function persistenceScopeScript(): string {
  resetState(); generationContext.state.rootVar = generationContext.makeNode('Scope qualification');
  for (const flag of ['usesQuestTable', 'usesHsqlMemory', 'usesReputation', 'usesCooldowns', 'usesShopStock', 'usesWorldState']) generationContext.state[flag] = true;
  generationContext.state.dbTables.set('custom', { cols: 'player VARCHAR(255) PRIMARY KEY, n INTEGER' });
  const factories = [
    ['first', 'alpha', 'main', 'scope_a'], ['same', 'alpha', 'main', 'scope_a'],
    ['module', 'alpha', 'side', 'scope_a'], ['project', 'beta', 'main', 'scope_a'],
    ['world', 'alpha', 'main', 'scope_b'], ['orphan', 'orphan', 'main', 'scope_a'],
    ['empty', 'empty', 'main', 'scope_a'],
  ].map(([name, projectId, moduleId, world]) => {
    const source = generationContext.emitLua('Independently named ' + name, { projectId, moduleId })
      .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "' + world + '" end}}');
    const exports = `return {questSet=_questSet, questStatus=_questStatus, questStep=_questStep,
memSet=_memSet, memGet=_memGetText, memNumber=_memGetNumber, memHas=_memHas, memAdd=_memIncrement,
flagSet=_flagSet, flagGet=_flagGet, cooldownSet=_cooldownSet, cooldownActive=_cooldownActive,
cooldownRemaining=_cooldownRemaining, cooldownClear=_cooldownClear, repSet=_repSet, repGet=_repGet,
stockSet=_stockSet, stockGet=_stockGet, worldSet=_worldSet, worldGet=_worldGet,
upsert=_dbUpsert, getPlayer=_dbGetPlayerNumber, exec=_dbExec, get=_dbGet, key=_moduleKey, guard=_dbRequirePlayerIdentityProfile}`;
    return `local function open_${name}()\n${source}\n${exports}\nend`;
  });
  return factories.join('\n') + `
local a, same, m, p, w = open_first(), open_same(), open_module(), open_project(), open_world()
local player = "ENTITY_PLAYERSTATE_Alice"
a.questSet(player,"q","active",3); a.memSet(player,"k",7); a.flagSet(player,"f",true); a.cooldownSet(player,"daily",600000)
a.repSet(player,"guild",9); a.stockSet("shop",12,8); a.worldSet("phase","start"); a.upsert("custom","player",player,"n",42)
assert(same.questStatus(player,"q") == "active" and same.questStep(player,"q") == 3, "same scope must share cross-NPC progress")
assert(same.memNumber(player,"k",0) == 7 and same.flagGet(player,"f") and same.cooldownActive(player,"daily"))
for _, other in ipairs({m,p,w}) do
  assert(other.questStatus(player,"q") == "none" and other.questStep(player,"q") == 0, "quest scope leak")
  assert(other.memGet(player,"k","absent") == "absent" and not other.memHas(player,"k") and not other.flagGet(player,"f"), "memory scope leak")
  assert(not other.cooldownActive(player,"daily") and other.cooldownRemaining(player,"daily") == 0, "cooldown scope leak")
  other.questSet(player,"q","failed",2); other.memAdd(player,"k",1); other.flagSet(player,"f",false)
  other.cooldownSet(player,"daily",600000); other.cooldownClear(player,"daily")
  assert(other.questStatus(player,"q") == "failed" and other.memNumber(player,"k",0) == 1 and not other.cooldownActive(player,"daily"))
end
assert(a.questStatus(player,"q") == "active" and a.memNumber(player,"k",0) == 7 and a.flagGet(player,"f") and a.cooldownActive(player,"daily"), "other scopes must not mutate main")
assert(m.repGet(player,"guild") == 9 and m.stockGet("shop",12) == 8 and m.worldGet("phase") == "start" and m.getPlayer("custom","n",player,0) == 42, "explicit project-shared IDs")
for _, other in ipairs({p,w}) do
  assert(other.repGet(player,"guild") == 0 and other.stockGet("shop",12) == 0 and other.worldGet("phase","absent") == "absent" and other.getPlayer("custom","n",player,0) == 0, "project/world scope leak")
end
assert(a.key(string.rep("x",250)) == "main:" .. string.rep("x",250))
for _, invalid in ipairs({"", 7, false, string.rep("x",251)}) do assert(not pcall(a.key,invalid), "invalid scoped key accepted") end
assert(not pcall(a.key,nil))
local function refuses(open, diagnostic)
  local ok, failure = pcall(open)
  assert(not ok and tostring(failure):find(diagnostic,1,true), "expected " .. diagnostic .. ": " .. tostring(failure))
end
a.exec("UPDATE npc_creator_schema SET version=2")
refuses(open_same,"UNSUPPORTED_PROJECT_SCHEMA")
assert(a.get("SELECT version FROM npc_creator_schema") == 2 and a.questStep(player,"q") == 3, "unsupported version must be preserved")
a.exec("UPDATE npc_creator_schema SET version=1,project_id='wrong'")
refuses(open_same,"UNSUPPORTED_PROJECT_SCHEMA")
a.exec("UPDATE npc_creator_schema SET project_id='alpha',id=2")
refuses(open_same,"UNSUPPORTED_PROJECT_SCHEMA")
a.exec("INSERT INTO npc_creator_schema VALUES(1,1,'alpha')")
refuses(open_same,"UNSUPPORTED_PROJECT_SCHEMA")
a.exec("DELETE FROM npc_creator_schema")
refuses(open_same,"UNVERSIONED_PROJECT_SCHEMA")
assert(a.get("SELECT COUNT(*) FROM npc_creator_schema") == 0)
a.exec("INSERT INTO npc_creator_schema VALUES(1,1,'alpha')")
assert(open_same().questStep(player,"q") == 3)
a.exec("CREATE SCHEMA NPC_P_ORPHAN AUTHORIZATION DBA")
a.exec("CREATE TABLE NPC_P_ORPHAN.legacy (n INTEGER)"); a.exec("INSERT INTO NPC_P_ORPHAN.legacy VALUES(42)")
refuses(open_orphan,"UNVERSIONED_PROJECT_SCHEMA")
assert(a.get("SELECT n FROM NPC_P_ORPHAN.legacy") == 42)
a.exec("CREATE SCHEMA NPC_P_EMPTY AUTHORIZATION DBA")
a.exec("CREATE TABLE NPC_P_EMPTY.npc_creator_schema (id INTEGER PRIMARY KEY,version INTEGER NOT NULL,project_id VARCHAR(48) NOT NULL)")
local empty = open_empty()
assert(empty.get("SELECT version FROM npc_creator_schema") == 1, "empty interrupted initialization can resume")
a.exec("CREATE TABLE PUBLIC.npc_world_state (n INTEGER)"); a.exec("INSERT INTO PUBLIC.npc_world_state VALUES(42)")
refuses(open_same,"LEGACY_PERSISTENCE_RECONCILIATION_REQUIRED")
assert(a.get("SELECT n FROM PUBLIC.npc_world_state") == 42, "an existing identity marker cannot classify unscoped data")
a.exec("ALTER TABLE PUBLIC.npc_world_state RENAME TO preserved_legacy_world")
assert(open_same().questStep(player,"q") == 3)
a.exec("SHUTDOWN"); w.exec("SHUTDOWN")
local resumed = open_same()
assert(resumed.questStep(player,"q") == 3 and resumed.memNumber(player,"k",0) == 7, "generated initialization must preserve progress after disk reopen")
assert(resumed.get("SELECT n FROM PUBLIC.preserved_legacy_world") == 42)
resumed.exec("SHUTDOWN")
return {{native:format("scopes-ok"), "scopes-ok"}}
`;
}

/** Faults are explicit Lua doubles; success semantics are tested against real JDBC above. */
export function jdbcFaultScript(): string {
  return `local stage, closed, parameters, closeFault, columnType, columnValue, nullValue
local function step(name)
  if stage == name then error("fault:" .. name, 0) end
end
local function resource(name)
  return {close=function()
    closed[#closed+1] = name
    if closeFault == name or closeFault == "all" then error("close:" .. name, 0) end
  end}
end
local function fixtureOpen()
  step("open")
  local c, ps, rs = resource("connection"), resource("statement"), resource("result")
  c.setAutoCommit = function() step("autocommit") end
  c.setSchema = function(self, schema) step("schema"); assert(schema == "FIXTURE") end
  c.prepareStatement = function() step("prepare"); return ps end
  for _, method in ipairs({"setNull", "setBoolean", "setLong", "setDouble", "setString"}) do
    ps[method] = function(self, index, value) step("bind"); parameters[index] = {method, value} end
  end
  ps.executeUpdate = function() step("update"); return 1 end
  ps.executeQuery = function() step("query"); return rs end
  rs.next = function() step("next"); return stage ~= "empty" end
  rs.getMetaData = function() step("metadata"); return {getColumnType=function() step("column-type"); return columnType end} end
  for _, method in ipairs({"getBoolean", "getDouble", "getString"}) do rs[method] = function() step("value"); return columnValue end end
  rs.wasNull = function() step("null"); return nullValue end
  return c
end
${emitJdbcRuntime('fixtureOpen()', '"FIXTURE"')}
local function reset()
  stage, closeFault, columnType, columnValue, nullValue = "", "", 4, 0, false
  closed, parameters = {}, {}
end
for _, fault in ipairs({"open", "autocommit", "schema", "prepare", "bind", "update", "query", "next", "metadata", "column-type", "value", "null"}) do
  reset(); stage = fault
  local ok, failure = pcall(_dbRun, fault ~= "update", "SQL", nil, false, 0, 1.5, "text")
  assert(not ok and tostring(failure):find("fault:" .. fault, 1, true))
  local expected = "result,statement,connection"
  if fault == "open" then expected = ""
  elseif fault == "autocommit" or fault == "schema" or fault == "prepare" then expected = "connection"
  elseif fault == "bind" or fault == "update" or fault == "query" then expected = "statement,connection" end
  assert(table.concat(closed, ",") == expected, "cleanup order for " .. fault)
end
for _, fault in ipairs({"result", "statement", "connection", "all"}) do
  reset(); closeFault = fault
  local ok, failure = pcall(_dbGet, "SQL")
  assert(not ok and tostring(failure):find("close:", 1, true))
  assert(table.concat(closed, ",") == "result,statement,connection")
end
reset(); stage, closeFault = "next", "all"
local ok, failure = pcall(_dbGet, "SQL")
assert(not ok and tostring(failure):find("fault:next", 1, true) and tostring(failure):find("JDBC cleanup failed", 1, true))
assert(table.concat(closed, ",") == "result,statement,connection")
reset(); assert(_dbExec("SQL", nil, false, 0, 1.5, "text") == 1)
assert(parameters[1][1] == "setNull" and parameters[2][2] == false and parameters[3][1] == "setLong" and parameters[4][1] == "setDouble" and parameters[5][2] == "text")
assert(table.concat(closed, ",") == "statement,connection")
reset(); stage="empty"; assert(_dbGet("SQL") == nil)
for _, kind in ipairs({16, -7, -6, 5, 4, -5, 6, 7, 8, 2, 3, 12}) do
  reset(); columnType, columnValue = kind, 0
  assert(_dbGet("SQL") == 0)
  nullValue = true; assert(_dbGet("SQL") == nil)
end
for _, name in ipairs({"", "a.b", string.rep("a",129), 7, false, "a;DROP"}) do assert(not pcall(_dbIdentifier,name)) end
assert(not pcall(_dbIdentifier,nil))
assert(_dbIdentifier("mixed_Name") == '"MIXED_NAME"')
assert(_dbDefault(false,true) == false and _dbDefault(0,7) == 0 and _dbDefault(nil,7) == 7)
return {{native:format("faults-ok"), "faults-ok"}}
`;
}
