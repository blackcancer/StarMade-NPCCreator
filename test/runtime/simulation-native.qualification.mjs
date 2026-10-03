/** Independent installed LuaJ/Java/HSQLDB comparison; isolated worlds, explicit capacity boundary, no proprietary source copy. */
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectLuaJCompilerProfile } from '../../runtime/compatibility/luaj-runtime-profile.mjs';
import { compileDialogue } from '../../src/core/DialogueIR.ts';
import { DialogueSimulator } from '../../src/simulation/DialogueSimulator.ts';
import { SimulationEconomy } from '../../src/simulation/SimulationEconomy.ts';
import { simulationSqlCell } from '../../src/simulation/SimulationSql.ts';
import { simulationAddress, SimulationWorld } from '../../src/simulation/SimulationWorld.ts';
import { simulationFixture, simulationIr, simulationNode, simulationActionIr } from '../simulation-fixtures.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'npcc-simulation-differential-'));
const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
const runtimeHashes = Object.fromEntries([
  ['game', '/srv/StarMade/StarMade.jar'], ['jme', '/srv/StarMade/lib/luaj-jme-3.0.jar'], ['jse', '/srv/StarMade/lib/luaj-jse-3.0.jar'],
].map(([name, path]) => [name, createHash('sha256').update(readFileSync(path)).digest('hex')]));
const profile = selectLuaJCompilerProfile(runtimeHashes);
const evidence = { profile: profile.id, runtimeHashes, nativeWorldSaveAtomic: false, comparisons: [] };
before(() => {
  const sources = ['../contracts/java/NativeHookFixture.java', 'java/NativePlayerSaveFixture.java', 'java/NativeEconomyFixture.java']
    .map(path => fileURLToPath(new URL(path, import.meta.url)));
  const result = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch, ...sources],
    { cwd: scratch, encoding: 'utf8', timeout: 30000 });
  assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stderr);
});
after(() => {
  mkdirSync(join(root, 'coverage'), { recursive: true });
  writeFileSync(join(root, 'coverage/simulation-native-observations.json'), JSON.stringify(evidence, null, 2));
  rmSync(scratch, { recursive: true, force: true });
});
function native(source) {
  const path = join(scratch, 'comparison.lua'); writeFileSync(path, source);
  const result = spawnSync('java', ['-ea', '-Djava.io.tmpdir=' + scratch, '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path],
    { cwd: scratch, encoding: 'utf8', timeout: 30000 });
  assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
  const receipt = /^NPCC_DIFF=(.+)$/m.exec(result.stdout); assert.ok(receipt, result.stdout);
  return JSON.parse(receipt[1]);
}

test('native differential: generated payments, capacity refusal, partial delivery and two independent players', () => {
  const actions = [
    { kind: 'adjust-credits', amount: -25 }, { kind: 'grant-blocks', typeId: 424, count: 2 },
    { kind: 'grant-blocks', typeId: 424, count: 1 }, { kind: 'withdraw-blocks', typeId: 424, count: 1 },
  ];
  const ir = simulationIr([simulationNode('menu', { choices: actions.map((_, index) => ({ label: 'Action ' + index, target: 'action-' + index })) }),
    ...actions.map((action, index) => ({ ...simulationActionIr(action).nodes[0], id: 'action-' + index })), simulationNode('done')]);
  const compiled = compileDialogue(ir); assert.deepEqual(compiled.diagnostics, []); assert.ok(compiled.lua);
  // WORLD is an explicit test configuration boundary. All JDBC/arithmetic/inventory methods below are installed code.
  const world = `local bind = luajava.bindClass
luajava.bindClass = function(name)
  if name == "org.schema.game.server.data.ServerConfig" then return {WORLD={getCurrentState=function() return "simulation_diff" end}} end
  return bind(name)
end
`;
  const observed = native(world + compiled.lua + `
local alice,bob = native:getEntity(),nativeOther:getEntity()
alice:setCredits(100); bob:setCredits(100)
local rows = {}
local function record(code)
  rows[#rows+1] = string.format('[%s,%d,%d,%d,%d]',code,alice:getCredits(),alice:getInventory():getOverallQuantity(424),bob:getCredits(),bob:getInventory():getOverallQuantity(424))
end
record(giveCreditsHook_n25(native))
record(giveTypeHookFunc(native,424,2))
native.boundary.capacity=2
record(giveTypeHookFunc(native,424,1))
record(giveCreditsHook_n25(nativeOther))
record(giveTypeHookFunc(nativeOther,424,2))
native.boundary.capacity=10; native.boundary.failNotification=true
local ok,reason=pcall(giveTypeHookFunc,native,424,1)
assert(not ok and tostring(reason):find("INJECTED_NOTIFICATION_FAILURE",1,true))
record('"error"')
native.boundary.failNotification=false
record(takeItemHook_424_1(native))
print('NPCC_DIFF=['..table.concat(rows,',')..']')
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
  const fixture = simulationFixture(); fixture.ports.catalog.blockIds = [424];
  const simulator = new DialogueSimulator({ 'dialogue-a': ir }, fixture), rows = [];
  let invocation = 0;
  function enter(actor, index) {
    simulator.execute({ kind: 'enter', actor, dialogueRef: 'dialogue-a', invocationId: 'entry-' + ++invocation });
    simulator.step(actor); simulator.execute({ kind: 'choose', actor, index }); simulator.step(actor);
    const state = simulator.inspect(), trace = state.trace.at(-1), players = state.ports.players;
    rows.push([trace.kind === 'error' ? 'error' : trace.result.code, players[0].credits, players[0].inventory['424'] ?? 0,
      players[1].credits, players[1].inventory['424'] ?? 0]);
  }
  enter('alice', 0); enter('alice', 1);
  simulator.execute({ kind: 'inject', actor: 'alice', port: 'inventory', mode: 'refuse', enabled: true }); enter('alice', 2);
  enter('bob', 0);
  enter('bob', 1);
  simulator.execute({ kind: 'inject', actor: 'alice', port: 'inventory', mode: 'refuse', enabled: false });
  simulator.execute({ kind: 'inject', actor: 'alice', port: 'notification', mode: 'unavailable', enabled: true }); enter('alice', 2);
  simulator.execute({ kind: 'inject', actor: 'alice', port: 'notification', mode: 'unavailable', enabled: false }); enter('alice', 3);
  const expected = [[0,75,0,100,0],[0,75,2,100,0],[-1,75,2,100,0],[0,75,2,75,0],[0,75,2,75,2],['error',75,3,75,2],[0,75,2,75,2]];
  assert.deepEqual(observed, expected); assert.deepEqual(rows, expected); assert.deepEqual(rows, observed);
  evidence.comparisons.push({ capability: 'credits/blocks/withdrawal', boundary: 'installed methods; explicit capacity and notification doubles', expected, native: observed, simulation: rows });
});

test('native differential: integer SQL overflow refuses without a success trace and LuaJ rejects JavaScript-only numbers', () => {
  const numericCases = [['0b10', null], ['0o10', null], ['0x10', 16], [' 2 ', 2], [' 0X10 ', 16], ['+2', 2], ['.5', 0.5], ['2e2', 200],
    ['\t2', null], ['2\t', null], ['\n2', null], ['2\n', null], ['\r2', null], ['2\r', null], ['-0x10', null], ['0x1p2', null]];
  const sqlCases = [[' 2 ', 2], ['+2', 2], ['.5', 0.5], ['2e2', 200], ['\t2', null], ['2\n', null], ['2\u00a0', null], ['0x10', null], ['0b10', null]];
  const observed = native(`
local driver=luajava.bindClass("java.sql.DriverManager")
luajava.bindClass("org.hsqldb.jdbc.JDBCDriver")
local connection=driver:getConnection("jdbc:hsqldb:mem:simulation_numeric","SA","")
local statement=connection:createStatement()
statement:execute('CREATE TABLE boundary_value (v INTEGER)')
statement:execute('INSERT INTO boundary_value VALUES(2147483647)')
local accepted=pcall(function() statement:execute('UPDATE boundary_value SET v=v+1') end)
assert(not accepted)
local result=statement:executeQuery('SELECT v FROM boundary_value'); assert(result:next())
local value=result:getInt(1); assert(value==2147483647)
result:close(); statement:close()
local sqlNumbers={}
for _,text in ipairs({${sqlCases.map(([text]) => JSON.stringify(text)).join(',')}}) do
  local ok,number=pcall(function()
    local query=connection:prepareStatement("SELECT CAST(? AS DOUBLE) FROM (VALUES(0))")
    query:setString(1,text)
    local row=query:executeQuery(); assert(row:next())
    local value=row:getDouble(1); row:close(); query:close(); return value
  end)
  sqlNumbers[#sqlNumbers+1]=ok and tostring(number) or 'null'
end
connection:close()
local numeric={}
for _,text in ipairs({${numericCases.map(([text]) => JSON.stringify(text)).join(',')}}) do
  numeric[#numeric+1]=tostring(tonumber(text) or 'null')
end
print('NPCC_DIFF=['..tostring(accepted)..','..value..',['..table.concat(numeric,',')..'],['..table.concat(sqlNumbers,',')..']]')
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
  const action = { kind: 'table-increment', table: 'TEST', column: 'VALUE', amount: 1 }, ir = simulationActionIr(action), fixture = simulationFixture();
  ir.persistence.tables[0].columns = '"PLAYER" VARCHAR(255) PRIMARY KEY, "VALUE" INTEGER';
  fixture.ports.persistent.push({ address: simulationAddress(ir, fixture.actors.alice, 'table', 'TEST', 'VALUE'), value: 2147483647 });
  const simulator = new DialogueSimulator({ 'dialogue-a': ir }, fixture);
  simulator.execute({ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'overflow' }); simulator.play('alice');
  assert.equal(simulator.inspect().conversations.alice.status, 'error');
  const numbers = numericCases.map(([, expected]) => expected);
  const actual = [false, simulator.inspect().ports.persistent[0].value, numbers, sqlCases.map(([, expected]) => expected)]; assert.deepEqual(actual, observed);
  for (const [text, expected] of numericCases) {
    const input = simulationFixture(), context = { actorName: 'alice', actor: input.actors.alice, ir, variables: {} };
    input.ports.persistent.push({ address: simulationAddress(ir, context.actor, 'memory', 'numeric'), value: text });
    const world = new SimulationWorld(input.ports, input.clock), read = { kind: 'memory-number', key: 'numeric', defaultValue: 0 };
    if (expected === null) assert.throws(() => world.read(read, context), /NUMBER_RANGE/);
    else assert.equal(world.read(read, context), expected);
  }
  const numericIr = structuredClone(ir); numericIr.persistence.tables[0].columns = '"PLAYER" VARCHAR(255) PRIMARY KEY, "VALUE" DOUBLE';
  for (const [text, expected] of sqlCases) {
    const input = simulationFixture(), context = { actorName: 'alice', actor: input.actors.alice, ir: numericIr, variables: {} };
    input.ports.persistent.push({ address: simulationAddress(numericIr, context.actor, 'memory', 'numeric'), value: text });
    const world = new SimulationWorld(input.ports, input.clock), increment = { kind: 'memory-increment', key: 'numeric', amount: 1 };
    if (expected === null) {
      assert.throws(() => simulationSqlCell(numericIr, 'TEST', 'VALUE', text), /SQL_NUMBER/);
      assert.throws(() => world.action(increment, context), /NUMBER_RANGE/);
      assert.equal(world.ports.persistent[0].value, text);
    } else {
      assert.equal(simulationSqlCell(numericIr, 'TEST', 'VALUE', text), expected);
      assert.equal(world.action(increment, context), 0); assert.equal(world.ports.persistent[0].value, String(expected + 1));
    }
  }
  evidence.comparisons.push({ capability: 'integer SQL mutation / strict LuaJ numeric read', native: observed, simulation: actual });
});

test('native differential: daily reward receipts, saved credits, cooldown refusal and independent player identity', () => {
  const action = { kind: 'daily-reward', actionId: 'bonus', credits: 10, durationMs: 60000 }, ir = simulationActionIr(action);
  const compiled = compileDialogue(ir); assert.deepEqual(compiled.diagnostics, []); assert.ok(compiled.lua);
  const observed = native(`local bind=luajava.bindClass
luajava.bindClass=function(name)
  if name=="org.schema.game.server.data.ServerConfig" then return {WORLD={getCurrentState=function() return "simulation_reward" end}} end
  return bind(name)
end
` + compiled.lua + `
local alice,bob=native:getEntity(),nativeOther:getEntity()
alice:setCredits(100); bob:setCredits(100)
local rows={}
local function record(code)
  rows[#rows+1]=string.format('[%d,%d,%d]',code,alice:getCredits(),bob:getCredits())
end
record(_npc_daily_reward(native,"receipt-a","bonus",10,60000))
native:assertSaved(110,0)
record(_npc_daily_reward(native,"receipt-a","bonus",10,60000))
record(_npc_daily_reward(native,"receipt-new","bonus",10,60000))
record(_npc_daily_reward(nativeOther,"receipt-a","bonus",10,60000))
nativeOther:assertSaved(110,0)
print('NPCC_DIFF=['..table.concat(rows,',')..']')
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
  const fixture = simulationFixture(), simulator = new DialogueSimulator({ 'dialogue-a': ir }, fixture), rows = [];
  function record() {
    const state = simulator.inspect(); rows.push([state.trace.filter(row => row.kind === 'action').at(-1).result.code,
      state.ports.players[0].credits, state.ports.players[1].credits]);
  }
  simulator.execute({ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'receipt-a' }); simulator.step('alice'); record();
  simulator.execute({ kind: 'replay', actor: 'alice', nodeId: 'action' }); record();
  simulator.execute({ kind: 'enter', actor: 'alice', dialogueRef: 'dialogue-a', invocationId: 'receipt-new' }); simulator.step('alice'); record();
  simulator.execute({ kind: 'enter', actor: 'bob', dialogueRef: 'dialogue-a', invocationId: 'receipt-a' }); simulator.step('bob'); record();
  const expected = [[0,110,100],[0,110,100],[1,110,100],[0,110,110]];
  assert.deepEqual(observed, expected); assert.deepEqual(rows, expected); assert.deepEqual(rows, observed);
  evidence.comparisons.push({ capability: 'daily reward receipts/cooldown/player saves', expected, native: observed, simulation: rows,
    boundary: 'installed player writer and HSQLDB; no SQL/world atomicity or crash-recovery claim' });
});

test('native differential: terminal stale locks are cleaned and pending replay commits its reconciliation barrier before refusing', () => {
  const action = { kind: 'daily-reward', actionId: 'bonus', credits: 10, durationMs: 60000 }, ir = simulationActionIr(action);
  const compiled = compileDialogue(ir); assert.deepEqual(compiled.diagnostics, []); assert.ok(compiled.lua);
  const observed = native(`local bind=luajava.bindClass
luajava.bindClass=function(name)
  if name=="org.schema.game.server.data.ServerConfig" then return {WORLD={getCurrentState=function() return "simulation_barrier" end}} end
  return bind(name)
end
` + compiled.lua + `
local alice=native:getEntity(); alice:setCredits(100)
local player=_playerKey(native)
local old=_effectClaim(player,"stale","seed","test-owner")
_effectFinish(old,"prepared","failed","no effects delivered")
_dbExec("INSERT INTO npc_effect_locks VALUES(?,?,?)",player,"stale","test-owner")
local code=_npc_daily_reward(native,"clean","bonus",10,60000)
assert(code==0 and _dbGet("SELECT operation_id FROM npc_effect_locks WHERE player=?",player)==nil)
local key=_moduleKey("bonus")
local payload="daily-reward/v1:"..#key..":"..key..string.format(":%.0f:%.0f",10,60000)
_effectClaim(player,"daily-reward:pending",payload,"test-owner")
local accepted,reason=pcall(_npc_daily_reward,native,"pending","bonus",10,60000)
assert(not accepted and tostring(reason):find("reconciliation_required",1,true))
local status=_dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id=?",player,"daily-reward:pending")
assert(status=="reconciliation_required" and alice:getCredits()==110)
assert(_dbGet("SELECT operation_id FROM npc_effect_locks WHERE player=?",player)=="daily-reward:pending")
print('NPCC_DIFF=['..code..','..alice:getCredits()..','..tostring(accepted)..',"'..status..'"]')
return "ECONOMY_ASSERTIONS_COMPLETE"
`);
  const fixture = simulationFixture(), context = { actorName: 'alice', actor: fixture.actors.alice, ir, variables: {} };
  const world = new SimulationWorld(fixture.ports, fixture.clock), engine = new SimulationEconomy(world, String);
  const put = (area, keys, value) => world.write(context, world.address(context, area, ...keys), value);
  put('journal', ['stale', 'status'], 'failed'); put('journal-lock', [], 'stale');
  const code = engine.journal(action, context, 'clean'); assert.equal(world.stored(context, 'journal-lock', [], null), null);
  put('journal', ['daily-reward:pending', 'payload'], JSON.stringify(action));
  put('journal', ['daily-reward:pending', 'status'], 'pending'); put('journal-lock', [], 'daily-reward:pending');
  assert.throws(() => engine.journal(action, context, 'pending'), /RECONCILIATION_REQUIRED/);
  const status = world.stored(context, 'journal', ['daily-reward:pending', 'status'], null);
  assert.equal(world.stored(context, 'journal-lock', [], null), 'daily-reward:pending');
  const actual = [code, world.ports.players[0].credits, false, status], expected = [0, 110, false, 'reconciliation_required'];
  assert.deepEqual(observed, expected); assert.deepEqual(actual, expected);
  evidence.comparisons.push({ capability: 'terminal lock cleanup / committed unresolved replay barrier', expected, native: observed, simulation: actual });
});
