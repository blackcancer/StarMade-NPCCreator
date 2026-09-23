/** Real HSQLDB atomic SQL groups; named JDBC fault boundaries remain explicit. */
import { emitJdbcRuntime } from '../../src/db/JdbcRuntime.js';

/** Simultaneous LuaJ callers must never inherit another thread's SQL transaction. */
export function jdbcConcurrencyScript(): string {
  return `luajava.bindClass("org.hsqldb.jdbc.JDBCDriver")
local manager = luajava.bindClass("java.sql.DriverManager")
${emitJdbcRuntime('manager:getConnection("jdbc:hsqldb:mem:threaded_transactions","SA","")', '"PUBLIC"')}
_dbExec("CREATE TABLE owner_write (n INTEGER)")
_dbExec("CREATE TABLE unrelated_write (n INTEGER)")
local ready = luajava.newInstance("java.util.concurrent.CountDownLatch",1)
local written = luajava.newInstance("java.util.concurrent.CountDownLatch",1)
local seconds = luajava.bindClass("java.util.concurrent.TimeUnit").SECONDS
local errors = luajava.newInstance("java.util.concurrent.ConcurrentLinkedQueue")
local function start(callback)
  local thread = luajava.newInstance("java.lang.Thread",luajava.createProxy("java.lang.Runnable",{run=function()
    local ok,err = pcall(callback)
    if not ok then errors:add(tostring(err)) end
  end}))
  thread:start(); return thread
end
local owner = start(function()
  local ok,err = pcall(_dbTransaction,function()
    _dbExec("INSERT INTO owner_write VALUES(11)")
    ready:countDown()
    assert(written:await(30,seconds),"unrelated writer did not finish")
    error("owner rollback",0)
  end)
  assert(not ok and tostring(err):find("owner rollback",1,true))
end)
local other = start(function()
  assert(ready:await(30,seconds),"owner did not begin")
  _dbExec("INSERT INTO unrelated_write VALUES(22)")
  written:countDown()
end)
owner:join(60000); other:join(60000)
assert(not owner:isAlive() and not other:isAlive(),"transaction worker timeout")
assert(errors:isEmpty(),"concurrent transaction failure: " .. tostring(errors))
assert(_dbGet("SELECT COUNT(*) FROM owner_write") == 0)
assert(_dbGet("SELECT n FROM unrelated_write") == 22,"another caller joined the rolled-back transaction")
assert(_dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SESSIONS") == 1)
_dbExec("SHUTDOWN")
return {{native:format("concurrent-transactions-ok"),"concurrent-transactions-ok"}}`;
}

export function jdbcTransactionScript(): string {
  return `luajava.bindClass("org.hsqldb.jdbc.JDBCDriver")
local manager = luajava.bindClass("java.sql.DriverManager")
local opened, closed, fault, extraFault, trace = 0, 0, "", "", {}
local function fail(stage)
  trace[#trace+1] = stage
  if fault == stage or extraFault == stage then error("fault:" .. stage,0) end
end
local function txOpen()
  fail("open")
  local connection = manager:getConnection("jdbc:hsqldb:mem:transactions;shutdown=false","SA","")
  opened = opened + 1
  return {
    setAutoCommit=function(self,value) fail("autocommit"); connection:setAutoCommit(value) end,
    setSchema=function(self,schema) fail("schema"); connection:setSchema(schema) end,
    prepareStatement=function(self,sql) return connection:prepareStatement(sql) end,
    commit=function() fail("commit-before"); connection:commit(); fail("commit-after") end,
    rollback=function() fail("rollback"); connection:rollback() end,
    close=function() connection:close(); closed=closed+1; fail("close") end,
  }
end
${emitJdbcRuntime('txOpen()', '"PUBLIC"')}
_dbExec("CREATE TABLE state (id INTEGER PRIMARY KEY, n INTEGER)")
assert(_dbTransaction(function()
  _dbExec("INSERT INTO state VALUES(1,7)")
  _dbExec("UPDATE state SET n=n+3 WHERE id=1")
  assert(_dbGet("SELECT n FROM state WHERE id=1") == 10)
  return false
end) == false)
assert(_dbGet("SELECT n FROM state WHERE id=1") == 10)
assert(_dbTransaction(function() return nil end) == nil)
assert(_dbTransaction(function() return 0 end) == 0)
assert(opened == closed)
local before = opened
assert(_dbTransaction(function() _dbGet("SELECT COUNT(*) FROM state"); _dbGet("SELECT COUNT(*) FROM state"); return 41 end) == 41)
assert(opened == before + 1 and opened == closed, "one connection per SQL transaction")
local function refuses(callback, diagnostic)
  local ok,err = pcall(_dbTransaction,callback)
  assert(not ok and tostring(err):find(diagnostic,1,true), tostring(err))
  assert(opened == closed, "transaction connection leaked")
  return tostring(err)
end
refuses(function() _dbExec("UPDATE state SET n=99"); error("callback-failure",0) end,"callback-failure")
assert(_dbGet("SELECT n FROM state") == 10, "callback failure must roll back")
refuses(function() _dbExec("UPDATE state SET n=99"); _dbExec("INSERT INTO state VALUES(1,0)") end,"integrity constraint")
assert(_dbGet("SELECT n FROM state") == 10, "SQL error must roll back prior statements")
refuses(function() _dbExec("UPDATE state SET n=99"); _dbTransaction(function() error("nested callback must not run") end) end,"NESTED_JDBC_TRANSACTION")
assert(_dbGet("SELECT n FROM state") == 10)
for _,stage in ipairs({"open","autocommit","schema","commit-before","commit-after","close"}) do
  fault,trace = stage,{}
  refuses(function() _dbExec("UPDATE state SET n=11"); return true end,"fault:" .. stage)
  fault = ""
  local expected = (stage == "commit-after" or stage == "close") and 11 or 10
  assert(_dbGet("SELECT n FROM state") == expected, "wrong durability after " .. stage)
  _dbExec("UPDATE state SET n=10")
end
fault,extraFault = "rollback","close"
local diagnostic = refuses(function() _dbExec("UPDATE state SET n=99"); error("primary-failure",0) end,"primary-failure")
assert(diagnostic:find("rollback",1,true) and diagnostic:find("close",1,true), "secondary errors must not hide the original")
fault,extraFault = "",""
assert(_dbGet("SELECT n FROM state") == 10, "closing a failed transaction rolls back")
assert(_dbTransaction(function() _dbExec("UPDATE state SET n=12"); return 12 end) == 12)
assert(_dbGet("SELECT n FROM state") == 12 and opened == closed)
assert(_dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SESSIONS") == 1)
_dbExec("SHUTDOWN")
return {{native:format("transactions-ok"),"transactions-ok"}}`;
}
