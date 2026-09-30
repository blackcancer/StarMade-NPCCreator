/** Actual generated purchases over native inventory/credits and installed HSQLDB. */
import Blockly from 'blockly';



import { registerAllBlocks } from '../../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';
import { luaStringLiteral } from '../../src/emitter/LuaText.js';
import { PURCHASE_INTENT_BINDING } from '../../src/db/StockPurchase.js';
import { createGenerator } from "../../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


function purchaseSource(file: boolean, roundtrip: boolean): { source: string; hook: string } {
  resetState();
  generationContext.state.usesShopStock = true;
  const fields = { SHOP_ID: 'shop', ITEM_TYPE: 424, COUNT: 2, PRICE: 20 };
  const root = generationContext.processActionBlock({ type: 'npc_stock_sell', getFieldValue: (key: keyof typeof fields) => fields[key],
    getInputTargetBlock: () => null }, 'root');
  generationContext.state.rootVar = generationContext.makeNode('Shop');
  generationContext.getNode(generationContext.state.rootVar).choices.push({ label: 'Buy', targetVarName: root });
  let source = generationContext.emitLua('native-purchase', { projectId: 'purchases', moduleId: 'main' });
  if (roundtrip) {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(parseLuaToBlocklyState(source), workspace);
      source = generateWorkspaceLua(workspace, 'native-purchase-reloaded');
    } finally { workspace.dispose(); }
  }
  const hook = generationContext.state.nodes.find(node => node.hook?.startsWith('stockSellHook_'))!.hook;
  source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "purchase_fixture_' + roundtrip + '" end}}');
  if (!file) source = source.replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:purchases"');
  return { source, hook };
}

/** Independent generated instances contend on real SQL and native player objects. */
export function stockPurchaseConcurrencyScript(): string {
  const { source } = purchaseSource(false, true);
  const module = source + `
local pauses = {}
local seconds = luajava.bindClass("java.util.concurrent.TimeUnit").SECONDS
local function pause(point)
  local gate = pauses[point]
  if gate ~= nil then
    gate[1]:countDown()
    assert(gate[2]:await(20,seconds),"purchase worker release timeout")
  end
end
local get,stage = _dbGet,_effectStage
_dbGet = function(sql,...)
  local result = get(sql,...)
  if sql == "SELECT operation_id FROM npc_effect_locks WHERE player=?" then pause("claim") end
  return result
end
_effectStage = function(handle,expected,phase,evidence,callback)
  pause("before_" .. phase)
  local result = stage(handle,expected,phase,evidence,callback)
  pause("after_" .. phase)
  return result
end
return {
  buy=_stockPurchase, init=_stockInit, stock=_stockGet, query=_dbGet, exec=_dbExec,
  arm=function(point,ready,go) if point==nil then pauses={} else pauses[point]={ready,go} end end,
  status=function(dialog,id) return _dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id=?",_playerKey(dialog),"purchase:" .. id) end,
  locks=function(dialog) return _dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",_playerKey(dialog)) end,
}`;
  return `local function instance() return assert(load(${luaStringLiteral(module)}))() end
local first,second = instance(),instance()
local seconds = luajava.bindClass("java.util.concurrent.TimeUnit").SECONDS
local function latch(count) return luajava.newInstance("java.util.concurrent.CountDownLatch",count) end
local function start(callback)
  local result = {}
  local thread = luajava.newInstance("java.lang.Thread",luajava.createProxy("java.lang.Runnable",{run=function()
    result.ok,result.value = pcall(callback)
  end}))
  thread:start()
  return {thread=thread,result=result}
end
local function finish(worker)
  worker.thread:join(45000)
  assert(not worker.thread:isAlive(),"purchase worker join timeout")
  return worker.result
end
local function player(name)
  local dialog = luajava.newInstance("NativeEconomyFixture$FixtureDialog",name)
  dialog:getEntity():setCredits(100)
  return dialog
end
local function quantity(dialog) return dialog:getEntity():getInventory():getOverallQuantity(424) end
local function balance(dialog) return dialog:getEntity():getCredits() end
local function rejects(result,diagnostic)
  assert(not result.ok and tostring(result.value):find(diagnostic,1,true),"Expected rejection: " .. diagnostic .. "; " .. tostring(result.value))
end
-- Both independent modules own a claim before competing for the final item.
do
  local a,b = player("LastItemA"),player("LastItemB")
  first.init("last_item",424,1)
  local ready,go = latch(2),latch(1)
  first.arm("before_reserved",ready,go); second.arm("before_reserved",ready,go)
  local x = start(function() return first.buy(a,"last_a","last_item",424,1,20) end)
  local y = start(function() return second.buy(b,"last_b","last_item",424,1,20) end)
  assert(ready:await(20,seconds),"both purchases must claim before stock contention")
  go:countDown()
  local rx,ry = finish(x),finish(y)
  assert(rx.ok and ry.ok,tostring(rx.value) .. "; " .. tostring(ry.value))
  assert(rx.value+ry.value==1,"exactly one final-item purchase must succeed")
  assert(quantity(a)+quantity(b)==1 and balance(a)+balance(b)==180 and first.stock("last_item",424)==0,
    "contending purchases must not oversell or debit a refused player")
  assert(balance(a)==100-quantity(a)*20 and balance(b)==100-quantity(b)*20)
  assert(first.status(a,"last_a")== (rx.value==0 and "committed" or "failed"))
  assert(first.status(b,"last_b")== (ry.value==0 and "committed" or "failed"))
  assert(first.locks(a)==0 and first.locks(b)==0)
  assert(first.buy(a,"last_a","last_item",424,1,20)==rx.value)
  assert(second.buy(b,"last_b","last_item",424,1,20)==ry.value)
  assert(quantity(a)+quantity(b)==1 and balance(a)+balance(b)==180)
end
first.arm(nil); second.arm(nil)
-- A pending owner does not block an unrelated player's completed purchase.
-- The same player's distinct intent cannot pass the durable player lock.
do
  local a,b = player("OwnerA"),player("IndependentB")
  first.init("parallel",424,4)
  local ready,go = latch(1),latch(1)
  first.arm("after_reserved",ready,go)
  local owner = start(function() return first.buy(a,"owner","parallel",424,1,20) end)
  assert(ready:await(20,seconds))
  local busy = finish(start(function() return second.buy(a,"competing","parallel",424,1,20) end))
  rejects(busy,"PURCHASE_busy")
  assert(first.status(a,"competing")==nil and quantity(a)==0 and balance(a)==100)
  local other = finish(start(function() return second.buy(b,"independent","parallel",424,1,20) end))
  assert(other.ok and other.value==0 and quantity(b)==1 and balance(b)==80)
  go:countDown()
  local done = finish(owner)
  assert(done.ok and done.value==0 and quantity(a)==1 and balance(a)==80)
  assert(first.locks(a)==0 and first.locks(b)==0 and first.stock("parallel",424)==2)
  assert(second.buy(a,"competing","parallel",424,1,20)==0)
  assert(quantity(a)==2 and balance(a)==60 and first.stock("parallel",424)==1)
end
first.arm(nil)
-- A duplicate while the first callback is alive is ambiguous, not another grant.
for _,point in ipairs({"after_reserved","after_inventory_pending"}) do
  local a = player("Duplicate_" .. point)
  first.init(point,424,3)
  local ready,go = latch(1),latch(1)
  first.arm(nil); first.arm(point,ready,go)
  local owner = start(function() return first.buy(a,"duplicate",point,424,1,20) end)
  assert(ready:await(20,seconds))
  rejects(finish(start(function() return second.buy(a,"duplicate",point,424,1,20) end)),"PURCHASE_reconciliation_required")
  go:countDown()
  rejects(finish(owner),"EFFECT_CLAIM_LOST")
  local expected = point=="after_inventory_pending" and 1 or 0
  assert(quantity(a)==expected and balance(a)==100 and first.stock(point,424)==2)
  assert(first.status(a,"duplicate")=="reconciliation_required" and first.locks(a)==1)
  rejects(finish(start(function() return second.buy(a,"duplicate",point,424,1,20) end)),"PURCHASE_reconciliation_required")
  rejects(finish(start(function() return second.buy(a,"new_intent",point,424,1,20) end)),"PURCHASE_busy")
  assert(quantity(a)==expected and balance(a)==100 and first.stock(point,424)==2,
    "concurrent duplicate must preserve reconciliation without replay")
end
first.arm(nil)
-- Both first-time callers observe no lock; the unique SQL claim still arbitrates.
do
  local a = player("RacingClaims")
  first.init("claims",424,3)
  local ready,go = latch(2),latch(1)
  local claimed,finishOwner,completed = latch(1),latch(1),latch(1)
  first.arm("claim",ready,go); second.arm("claim",ready,go)
  first.arm("before_reserved",claimed,finishOwner); second.arm("before_reserved",claimed,finishOwner)
  local function attempt(module,id)
    local ok,value = pcall(module.buy,a,id,"claims",424,1,20)
    completed:countDown()
    if not ok then error(value,0) end
    return value
  end
  local x = start(function() return attempt(first,"claim_a") end)
  local y = start(function() return attempt(second,"claim_b") end)
  assert(ready:await(20,seconds),"both first claims must observe the empty lock")
  go:countDown()
  assert(claimed:await(20,seconds) and completed:await(20,seconds),"the losing claim must finish while the winner owns the lock")
  finishOwner:countDown()
  local rx,ry = finish(x),finish(y)
  assert(rx.ok ~= ry.ok,"only one racing claim may acquire the player")
  local winner,loser = rx.ok and rx or ry,rx.ok and ry or rx
  assert(winner.value==0 and tostring(loser.value):find("integrity constraint",1,true),tostring(loser.value))
  assert(quantity(a)==1 and balance(a)==80 and first.stock("claims",424)==2 and first.locks(a)==0)
  local failedId = rx.ok and "claim_b" or "claim_a"
  assert(first.status(a,failedId)==nil,"a lost claim must roll back its operation row")
  first.arm(nil); second.arm(nil)
  assert(first.buy(a,failedId,"claims",424,1,20)==0)
  assert(quantity(a)==2 and balance(a)==60 and first.stock("claims",424)==1)
end
assert(first.query("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SESSIONS")==1)
first.exec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}

/** Actual native checkpoints; partial mixed restores are an explicit unsupported diagnostic. */
export function stockPurchaseCrashScripts(point: string, phase: string, stock: number, quantity: number, credits: number,
  recoveredPhase = phase, recoveredStock = stock, nativeCheckpoint = true) {
  const { source } = purchaseSource(true, true);
  const runtime = source.replace('purchase_fixture_true', 'purchase_crash_' + point + '_' + nativeCheckpoint);
  const interrupt = runtime + `
local function crash(point)
  if point ~= ${luaStringLiteral(point)} then return end
  assert(_stockGet("crash_shop",424)==${stock})
  assert(native:getEntity():getInventory():getOverallQuantity(424)==${quantity})
  assert(native:getEntity():getCredits()==${credits})
  assert(_dbGet("SELECT phase FROM npc_effect_operations WHERE operation_id='purchase:crash'")==${luaStringLiteral(phase)})
  local output = luajava.bindClass("java.lang.System").out
  output:println("PURCHASE_HALT_${point}:stock=${stock};quantity=${quantity};credits=${credits};phase=${phase}")
  output:flush()
  luajava.bindClass("java.lang.Runtime"):getRuntime():halt(73)
end
local claim,stage,finish = _effectClaim,_effectStage,_effectFinish
local take,exec = _stockTake,_dbExec
_stockTake = function(...)
  local result = take(...)
  crash("reservation_uncommitted")
  return result
end
_dbExec = function(sql,...)
  local result = exec(sql,...)
  if sql:find("UPDATE npc_effect_operations SET status=?",1,true)==1 and (...)=="committed" then crash("finish_uncommitted") end
  return result
end
_effectClaim = function(...)
  local handle = claim(...)
  crash("prepared")
  return handle
end
_effectStage = function(handle,expected,phase,evidence,callback)
  local result = stage(handle,expected,phase,evidence,callback)
  crash(phase)
  return result
end
_effectFinish = function(...)
  finish(...)
  crash("committed")
end
local saveNative = _effectSaveNative
_effectSaveNative = function(plan)
  local result = saveNative(plan)
  crash("native_save_applied")
  return result
end
local actual = native:getEntity()
actual:setCredits(100)
${nativeCheckpoint ? '' : `native:saveCheckpoint("older_checkpoint_${point}")`}
native:saveCheckpoint("native_checkpoint_${point}_${nativeCheckpoint}")
_stockInit("crash_shop",424,3)
local entity = {
  getUniqueIdentifier=function() return actual:getUniqueIdentifier() end,
  getName=function() return actual:getName() end,
  getInventory=function() return actual:getInventory() end,
  getCredits=function() return actual:getCredits() end,
  setCredits=function(self,value) actual:setCredits(value); crash("credits_applied") end,
}
-- Only credit calls are intercepted; checkpointing still uses the real player.
local savePlan = _effectSavePlan
_effectSavePlan = function(subject,inventory) return savePlan(subject == entity and actual or subject,inventory) end
local dialog = {
  getEntity=function() return entity end,
  giveType=function(self,...)
    local result = native:giveType(...)
    crash("inventory_applied")
    return result
  end,
}
_stockPurchase(dialog,"crash","crash_shop",424,1,20)
error("configured abrupt exit was not reached",0)`;
  const saved = nativeCheckpoint && ['native_save_applied','native_save_confirmed','finish_uncommitted','committed'].includes(point);
  const recover = runtime + `
${nativeCheckpoint ? `native:loadCheckpoint("native_checkpoint_${point}_${nativeCheckpoint}")` : `-- Owner decision: restoration must use a coherent complete world.
-- Keep demonstrating this unsupported partial restore, not claiming recovery.
native:loadCheckpoint("older_checkpoint_${point}")`}
assert(native:getEntity():getCredits()==${saved ? 80 : 100} and native:getEntity():getInventory():getOverallQuantity(424)==${saved ? 1 : 0},"native checkpoint recovery values")
assert(_stockGet("crash_shop",424)==${recoveredStock},"abrupt exit lost committed SQL stock or retained an uncommitted reservation")
assert(_dbGet("SELECT phase FROM npc_effect_operations WHERE operation_id='purchase:crash'")==${luaStringLiteral(recoveredPhase)},"abrupt exit lost durable phase or retained an uncommitted transition")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_events WHERE operation_id='purchase:crash'")>0)
local function refuses(id,diagnostic)
  local ok,result = pcall(_stockPurchase,native,id,"crash_shop",424,1,20)
  assert(not ok and tostring(result):find(diagnostic,1,true),"restart must block unverified game effects: " .. tostring(result))
end
${!nativeCheckpoint ? `local ok,result = pcall(_stockPurchase,native,"crash","crash_shop",424,1,20)
assert(ok and result==0,"mixed-checkpoint diagnostic changed; requalify this unsupported outcome")
assert(native:getEntity():getCredits()==100 and native:getEntity():getInventory():getOverallQuantity(424)==0,
  "diagnostic must retain the deliberately older actual native player file")
assert(_dbGet("SELECT status FROM npc_effect_operations WHERE operation_id='purchase:crash'")=="committed" and _stockGet("crash_shop",424)==2,
  "diagnostic must demonstrate that newer SQL success does not validate an older player checkpoint")
print("UNSUPPORTED_MIXED_CHECKPOINT_DEMONSTRATED")` : point === 'committed' ? `assert(_stockPurchase(native,"crash","crash_shop",424,1,20)==0,"saved committed purchase must replay inertly")
assert(native:getEntity():getCredits()==80 and native:getEntity():getInventory():getOverallQuantity(424)==1 and _stockGet("crash_shop",424)==2)
assert(_dbGet("SELECT status FROM npc_effect_operations WHERE operation_id='purchase:crash'")=="committed")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks")==0)
assert(_stockPurchase(native,"fresh_after_restart","crash_shop",424,1,20)==0,"verified checkpoint must not impose a blanket restart lock")
assert(native:getEntity():getCredits()==60 and native:getEntity():getInventory():getOverallQuantity(424)==2 and _stockGet("crash_shop",424)==1)
native:assertSaved(60,2)
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_operations")==2)` : `refuses("crash","PURCHASE_reconciliation_required")
assert(_dbGet("SELECT status FROM npc_effect_operations WHERE operation_id='purchase:crash'")=="reconciliation_required")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks")==1)
refuses("fresh_after_restart","PURCHASE_busy")
assert(native:getEntity():getCredits()==${saved ? 80 : 100} and native:getEntity():getInventory():getOverallQuantity(424)==${saved ? 1 : 0} and _stockGet("crash_shop",424)==${recoveredStock},
  "restart must not replay or compensate an uncertain native effect")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_operations")==1)`}
assert(_dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SESSIONS")==1)
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
  return { interrupt, recover };
}

/** SQL values must not turn a per-create purchase intent into a per-click UUID. */
export function contextualPurchaseScript(roundtrip: boolean, mutation?: 'recreate' | 'shared'): string {
  registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
  const purchase = { type: 'npc_stock_sell', fields: { SHOP_ID: 'shop', ITEM_TYPE: 424, COUNT: 2, PRICE: 20 } };
  let source: string;
  try {
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [
      { type: 'npc_sqlite_table', fields: { TABLE: 'context_values', COLS: 'player VARCHAR(255) PRIMARY KEY, quantity INTEGER' } },
      { type: 'npc_greeting', fields: { TEXT: 'Context shop', PROJECT_ID: 'context_purchases', MODULE_ID: 'main' }, inputs: {
        CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Read' }, inputs: { ACTIONS: { block: {
          type: 'npc_sqlite_get', fields: { TABLE: 'context_values', COL: 'quantity', VAR: 'quantity', DEFAULT: '0' },
        } } }, next: { block: { type: 'npc_choice', fields: { LABEL: 'Buy A' }, inputs: { ACTIONS: { block: purchase } }, next: {
          block: { type: 'npc_choice', fields: { LABEL: 'Buy B' }, inputs: { ACTIONS: { block: purchase } } },
        } } } } },
      } },
    ] } }, workspace);
    source = generateWorkspaceLua(workspace, 'context-purchases');
    if (roundtrip) {
      const imported = parseLuaToBlocklyState(source);
      workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
      source = generateWorkspaceLua(workspace, 'context-purchases-restored');
    }
  } finally { workspace.dispose(); }
  if (mutation === 'recreate') source = source.replace('__npc_values.bound_2[1]', PURCHASE_INTENT_BINDING);
  if (mutation === 'shared') source = source.replace('__npc_values.bound_3[1]', '__npc_values.bound_2[1]');
  source = source.replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "context_purchase_fixture" end}}')
    .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:context_purchases"');
  return source + `
local alice,bob = native:getEntity(),nativeOther:getEntity()
alice:setCredits(100); bob:setCredits(70)
_stockInit("shop",424,20)
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local first,second,other = create(native,bindings),create(native,bindings),create(nativeOther,bindings)
local Transition = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe = luajava.bindClass("GeneratedLuaTextFixture")
local function choice(system,index)
  local root = system:getFromState():getStateData():getOutput(Transition.NEXT,0):getStateData():getOutput(Transition.NEXT,0)
  return root:getStateData():getOutput(Transition.DIALOG_AWNSER,index)
end
local function enter(system,index,dialog) Probe:enterAndAssert(choice(system,index),dialog,0) end
enter(first,0,native)
enter(first,1,native)
assert(alice:getCredits()==80 and alice:getInventory():getOverallQuantity(424)==2 and _stockGet("shop",424)==18)
enter(first,1,native)
assert(alice:getCredits()==80 and alice:getInventory():getOverallQuantity(424)==2 and _stockGet("shop",424)==18,
  "runtime values must not recreate a purchase intent on callback replay")
enter(first,2,native); enter(first,2,native)
assert(alice:getCredits()==60 and alice:getInventory():getOverallQuantity(424)==4 and _stockGet("shop",424)==16,
  "separate hook instances must not share a purchase intent")
enter(second,1,native); enter(second,1,native)
enter(other,1,nativeOther); enter(other,1,nativeOther)
assert(alice:getCredits()==40 and alice:getInventory():getOverallQuantity(424)==6)
assert(bob:getCredits()==50 and bob:getInventory():getOverallQuantity(424)==2 and _stockGet("shop",424)==12)
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_operations WHERE status='committed'")==4)
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}

export function stockPurchaseScript(file = false, roundtrip = false): string {
  const { source, hook } = purchaseSource(file, roundtrip);
  return `${source}
local alice,bob = native:getEntity(),nativeOther:getEntity()
local purchase = ${hook}
local function refuses(callback, diagnostic)
  local ok,err = pcall(callback)
  assert(not ok and tostring(err):find(diagnostic,1,true),"Expected purchase refusal: " .. diagnostic .. "; " .. tostring(err))
end
local function status(dialog,id)
  return _dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id=?",_playerKey(dialog),"purchase:" .. id)
end
alice:setCredits(40); bob:setCredits(71)
_stockInit("shop",424,10)
native.boundary.capacity = 0
assert(purchase(native,"purchase_a") == 1, "full inventory must refuse the purchase")
assert(alice:getCredits() == 40, "full inventory must not debit credits")
assert(alice:getInventory():getOverallQuantity(424) == 0)
assert(_stockGet("shop",424) == 10, "full inventory must release reserved stock")
assert(bob:getCredits() == 71 and bob:getInventory():getOverallQuantity(424) == 0)
assert(status(native,"purchase_a") == "failed")
native.boundary.capacity = 100
assert(purchase(native,"purchase_a") == 0)
assert(alice:getCredits() == 20 and alice:getInventory():getOverallQuantity(424) == 2 and _stockGet("shop",424) == 8)
assert(status(native,"purchase_a") == "committed")
native:assertSaved(20,2)
assert(purchase(native,"purchase_a") == 0 and purchase(native,"purchase_a") == 0)
assert(alice:getCredits() == 20 and alice:getInventory():getOverallQuantity(424) == 2 and _stockGet("shop",424) == 8, "committed purchase replay changed game state")
assert(purchase(nativeOther,"purchase_a") == 0)
assert(bob:getCredits() == 51 and bob:getInventory():getOverallQuantity(424) == 2 and _stockGet("shop",424) == 6)
nativeOther:assertSaved(51,2)
alice:setCredits(19)
assert(purchase(native,"poor") == 1 and status(native,"poor") == "failed")
assert(alice:getCredits() == 19 and alice:getInventory():getOverallQuantity(424) == 2 and _stockGet("shop",424) == 6)
_stockSet("shop",424,1)
assert(purchase(nativeOther,"empty") == 1 and status(nativeOther,"empty") == "failed")
assert(bob:getCredits() == 51 and bob:getInventory():getOverallQuantity(424) == 2 and _stockGet("shop",424) == 1)
_stockInit("free_shop",424,3)
assert(_stockPurchase(native,"free","free_shop",424,1,0) == 0)
assert(alice:getCredits() == 19 and alice:getInventory():getOverallQuantity(424) == 3 and _stockGet("free_shop",424) == 2)
assert(_stockPurchase(native,"free","free_shop",424,1,0) == 0 and alice:getInventory():getOverallQuantity(424) == 3)
refuses(function() _stockPurchase(native,"free","free_shop",424,2,0) end,"EFFECT_OPERATION_CONFLICT")
-- A real native notification exception occurs after inventory mutation.
_stockSet("shop",424,10)
nativeOther.boundary.failNotification = true
refuses(function() purchase(nativeOther,"notification") end,"INJECTED_NOTIFICATION_FAILURE")
nativeOther.boundary.failNotification = false
assert(bob:getCredits() == 51 and bob:getInventory():getOverallQuantity(424) == 4 and _stockGet("shop",424) == 8)
assert(status(nativeOther,"notification") == "reconciliation_required")
refuses(function() purchase(nativeOther,"notification") end,"PURCHASE_reconciliation_required")
refuses(function() purchase(nativeOther,"blocked") end,"PURCHASE_busy")
assert(bob:getCredits() == 51 and bob:getInventory():getOverallQuantity(424) == 4 and _stockGet("shop",424) == 8, "ambiguous delivery was replayed")
-- Observe real Java descriptors: each create binds one stable, distinct UUID.
local constructor,captured = luajava.newInstance,{}
luajava.newInstance = function(name,...)
  local value = constructor(name,...)
  if name == "org.schema.game.common.data.player.dialog.DialogTextEntryHookLua" then captured[#captured+1] = value end
  return value
end
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local first,second = create(native,bindings),create(native,bindings)
luajava.newInstance = constructor
assert(first ~= second and #captured == 2)
local id1,id2 = captured[1]:getArguments()[1],captured[2]:getArguments()[1]
assert(type(id1)=="string" and #id1==36 and id1:match("^[0-9a-f-]+$") and id1~=id2, "native purchase intents must be distinct UUIDs")
alice:setCredits(80)
local invoke = _G[captured[1]:getHandleFunction()]
assert(invoke(native,id1)==0 and invoke(native,id1)==0)
assert(alice:getCredits()==60 and alice:getInventory():getOverallQuantity(424)==5 and _stockGet("shop",424)==6)
assert(_G[captured[2]:getHandleFunction()](native,id2)==0)
assert(alice:getCredits()==40 and alice:getInventory():getOverallQuantity(424)==7 and _stockGet("shop",424)==4)
assert(captured[1]:getArguments()[1]==id1)
-- Exact aggregate int bounds are checked before another native grant.
local large = luajava.newInstance("NativeEconomyFixture$FixtureDialog","LargeInventory")
large.boundary.capacity = 10000000000
large:getEntity():setCredits(40)
assert(large:giveType(424,2147483646)==0)
assert(_stockPurchase(large,"overflow","shop",424,2,20)==1)
assert(large:getEntity():getCredits()==40 and large:getEntity():getInventory():getOverallQuantity(424)==2147483646 and _stockGet("shop",424)==4)
assert(_stockPurchase(large,"int_max","shop",424,1,0)==0)
assert(large:getEntity():getInventory():getOverallQuantity(424)==2147483647 and _stockGet("shop",424)==3)
assert(_stockPurchase(large,"over_max","shop",424,1,0)==1 and large:getEntity():getInventory():getOverallQuantity(424)==2147483647)
for _,bad in ipairs({0,-1,32768,0.5,0/0,math.huge,"424"}) do
  refuses(function() _stockPurchase(native,"bad","shop",bad,1,0) end,"PURCHASE_NUMBER_RANGE")
end
refuses(function() _stockPurchase(native,nil,"shop",424,1,0) end,"INVALID_EFFECT_JOURNAL_VALUE")
refuses(function() _stockPurchase(native,"bad","",424,1,0) end,"INVALID_EFFECT_JOURNAL_VALUE")
refuses(function() _stockPurchase(native,"bad","shop",425,1,0) end,"PURCHASE_ITEM_UNAVAILABLE")
refuses(function() _stockPurchase(native,"bad","shop",424,0,0) end,"PURCHASE_NUMBER_RANGE")
refuses(function() _stockPurchase(native,"bad","shop",424,1,-1) end,"PURCHASE_NUMBER_RANGE")
${file ? `_dbExec("SHUTDOWN")
assert(load(${luaStringLiteral(source)}))()
purchase = ${hook}
assert(purchase(native,"purchase_a")==0)
refuses(function() purchase(nativeOther,"notification") end,"PURCHASE_reconciliation_required")
assert(alice:getCredits()==40 and alice:getInventory():getOverallQuantity(424)==7 and bob:getCredits()==51 and bob:getInventory():getOverallQuantity(424)==4 and _stockGet("shop",424)==3, "file reopen lost economic replay barriers")` : ''}
assert(_dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SESSIONS")==1)
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}

/** Native owner-accessor guards, not full cargo serialization or live-world acceptance. */
/** Actual routed cargo effects and whole-ship checkpoint, with explicit failures. */
export function stockCargoPurchaseScript(roundtrip: boolean, fault: string): string {
  const { source, hook } = purchaseSource(false, roundtrip);
  return `${source}
local fault = ${luaStringLiteral(fault)}
local alice,bob = native:getEntity(),nativeOther:getEntity()
local function refuses(callback,diagnostic)
  local ok,err = pcall(callback)
  assert(not ok and tostring(err):find(diagnostic,1,true),"Expected cargo refusal: " .. diagnostic .. "; " .. tostring(err))
end
local function status(dialog,id)
  return _dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id=?",_playerKey(dialog),"purchase:" .. id)
end
assert(alice:getInventory()==native.cargo and bob:getInventory()==nativeOther.cargo)
native:checkpoint(); nativeOther:checkpoint()
native:assertSaved(100,0); nativeOther:assertSaved(70,0)
_stockInit("shop",424,10)
local obstructed
if fault=="player" then obstructed=alice:getUniqueIdentifier() end
if fault=="cargo" then obstructed=native.owner:getUniqueIdentifier() end
if obstructed~=nil then native:obstruct(obstructed) end
if fault=="metadata" then native:failMetadataWrite() end
if fault=="none" then
  assert(${hook}(native,"cargo_a")==0)
  native:assertSaved(80,2)
  assert(status(native,"cargo_a")=="committed")
  assert(${hook}(native,"cargo_a")==0,"committed cargo replay must be inert")
  assert(alice:getCredits()==80 and native.cargo:getOverallQuantity(424)==2)
  nativeOther:assertSaved(70,0)
  assert(${hook}(nativeOther,"cargo_a")==0)
  nativeOther:assertSaved(50,2)
  native:assertSaved(80,2)
  assert(_stockGet("shop",424)==6)
else
  refuses(function() ${hook}(native,"cargo_a") end,"PURCHASE_FAILED")
  assert(status(native,"cargo_a")=="reconciliation_required")
  assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",_playerKey(native))==1)
  assert(alice:getCredits()==80 and native.cargo:getOverallQuantity(424)==2)
  assert(_stockGet("shop",424)==8)
  if obstructed~=nil then native:clearObstruction(obstructed) end
  local savedCredits = fault=="player" and 100 or 80
  local savedCargo = fault=="metadata" and 2 or 0
  native:assertSaved(savedCredits,savedCargo)
  nativeOther:assertSaved(70,0)
  refuses(function() ${hook}(native,"cargo_a") end,"reconciliation_required")
  refuses(function() ${hook}(native,"cargo_new") end,"busy")
  native:assertSaved(savedCredits,savedCargo)
  assert(alice:getCredits()==80 and native.cargo:getOverallQuantity(424)==2 and _stockGet("shop",424)==8)
end
assert(alice:getPersonalInventory():getOverallQuantity(424)==0 and bob:getPersonalInventory():getOverallQuantity(424)==0)
assert(native.owner:getNetworkObject():getInventoryMultModBuffer():size()==1,"cargo modification must be enqueued exactly once")
assert(nativeOther.owner:getNetworkObject():getInventoryMultModBuffer():size()==(fault=="none" and 1 or 0),"cargo notification crossed owners or replayed")
_dbExec("SHUTDOWN")
return "CARGO_ASSERTIONS_COMPLETE"`;
}

/** Two native owners and actual file-backed SQL, interrupted in a separate JVM. */
export function stockCargoCrashScripts(point: string): { crash: string; recover: string } {
  const generated = purchaseSource(true,true);
  const source = generated.source.replace('purchase_fixture_true','cargo_crash_' + point);
  const stop = 'luajava.bindClass("java.lang.System").out:println("CARGO_HALT_' + point + '"); luajava.bindClass("java.lang.System").out:flush(); luajava.bindClass("java.lang.Runtime"):getRuntime():halt(73)';
  const crash = source.replace('plan.state:getController():writeEntity(target,true)',
    'plan.state:getController():writeEntity(target,true)\n    if (' + luaStringLiteral(point) + '=="player" and target==plan.entity) or (' + luaStringLiteral(point) + '=="cargo" and target~=plan.entity) then ' + stop + ' end') + `
native:checkpoint(); nativeOther:checkpoint()
_stockInit("shop",424,10)
assert(${generated.hook}(native,"crash")==0)
${stop}
error("unreachable cargo halt")`;
  const recover = source + `
native:restore(); nativeOther:restore()
local point = ${luaStringLiteral(point)}
local quantity = point=="player" and 0 or 2
local alice = native:getEntity()
native:assertSaved(80,quantity); nativeOther:assertSaved(70,0)
assert(alice:getCredits()==80 and alice:getInventory():getOverallQuantity(424)==quantity)
assert(_stockGet("shop",424)==8)
local player = _playerKey(native)
local status = _dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id='purchase:crash'",player)
if point=="committed" then
  assert(status=="committed" and ${generated.hook}(native,"crash")==0)
  native:assertSaved(80,2)
  assert(${generated.hook}(native,"next")==0)
  native:assertSaved(60,4)
  assert(_stockGet("shop",424)==6)
else
  assert(status=="pending")
  assert(_dbGet("SELECT phase FROM npc_effect_operations WHERE player=? AND operation_id='purchase:crash'",player)=="native_save_pending")
  local ok,err = pcall(${generated.hook},native,"crash")
  assert(not ok and tostring(err):find("reconciliation_required",1,true))
  assert(_dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)==1)
  ok,err = pcall(${generated.hook},native,"next")
  assert(not ok and tostring(err):find("busy",1,true))
  native:assertSaved(80,quantity)
  assert(alice:getCredits()==80 and alice:getInventory():getOverallQuantity(424)==quantity and _stockGet("shop",424)==8)
end
nativeOther:assertSaved(70,0)
_dbExec("SHUTDOWN")
return "CARGO_ASSERTIONS_COMPLETE"`;
  return { crash, recover };
}

export function stockSaveTargetsScript(): string {
  const { source } = purchaseSource(false,false);
  return source + `
local player = native:getEntity()
local state = player:getState()
local function refuses(callback,diagnostic)
  local ok,err = pcall(callback)
  assert(not ok and tostring(err):find(diagnostic,1,true),"native save guard: " .. diagnostic .. "; " .. tostring(err))
end
refuses(function() _effectSaveTarget(nil,state) end,"EFFECT_SAVE_TARGET_UNAVAILABLE")
refuses(function() _effectSaveTarget(player,{}) end,"EFFECT_SAVE_TARGET_UNAVAILABLE")
refuses(function() _effectSaveTarget({getState=function() return state end,isVolatile=function() return true end},state) end,"EFFECT_SAVE_TARGET_UNAVAILABLE")
refuses(function() _effectSaveTarget({getState=function() return state end,isVolatile=function() return false end,getUniqueIdentifier=function() return "" end},state) end,"INVALID_EFFECT_JOURNAL_VALUE")
refuses(function() _effectSavePlan({getState=function() return nil end},nil) end,"EFFECT_SAVE_CONTROLLER_UNAVAILABLE")
refuses(function() _effectSavePlan({getState=function() return {getController=function() return nil end} end},nil) end,"EFFECT_SAVE_CONTROLLER_UNAVAILABLE")
refuses(function() _effectSavePlan(player,{getInventoryHolder=function() return nil end}) end,"EFFECT_SAVE_INVENTORY_OWNER_UNAVAILABLE")
local targets = luajava.newInstance("NativeEconomyFixture$SaveTargets")
local plan = _effectSavePlan(player,targets.cargo)
assert(plan.targets[1]==player and plan.targets[2]==targets.ship,"cargo must select its actual native owner alongside the player")
refuses(function() _effectSaveNative(plan) end,"EFFECT_SAVE_INVENTORY_CHANGED")
targets.holder:getInventories():remove(42)
refuses(function() _effectSavePlan(player,targets.cargo) end,"EFFECT_SAVE_INVENTORY_DETACHED")
targets.holder:getInventories():put(42,targets.cargo)
targets:setOwner(nil)
refuses(function() _effectSavePlan(player,targets.cargo) end,"EFFECT_SAVE_TARGET_UNAVAILABLE")
targets:setOwner(targets.ship)
targets.ship:setVirtualBlueprint(true)
refuses(function() _effectSavePlan(player,targets.cargo) end,"EFFECT_SAVE_VIRTUAL_TARGET")
targets.ship:setVirtualBlueprint(false)
_effectSaveTarget(targets.ship,state)
refuses(function() _effectSaveTarget(targets.rock,state) end,"EFFECT_SAVE_TRANSIENT_TARGET")
targets.rock:setTouched(true,false)
_effectSaveTarget(targets.rock,state)
local personal = _effectSavePlan(player,player:getPersonalInventory())
personal.targets[2] = targets.ship
refuses(function() _effectSaveNative(personal) end,"EFFECT_SAVE_OWNER_CHANGED")
personal.targets[2] = nil; personal.state = {}
refuses(function() _effectSaveNative(personal) end,"EFFECT_SAVE_OWNER_CHANGED")
player:setCredits(42)
local receipt = _effectSaveNative(_effectSavePlan(player,nil))
assert(receipt=="native_writer_returned=" .. player:getUniqueIdentifier())
native:assertSaved(42,0)
-- Exercise checkpoint creation in an instrumented JVM too: Runtime.halt cases
-- deliberately cannot flush JaCoCo's shutdown data.
native:saveCheckpoint("native_save_targets_checkpoint")
player:setCredits(99)
native:loadCheckpoint("native_save_targets_checkpoint")
assert(player:getCredits()==42 and player:getInventory():getOverallQuantity(424)==0)
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}

/** Explicit fault boundaries delegate to real JDBC and native game methods. */
export function stockPurchaseFaultScript(): string {
  const { source } = purchaseSource(false, false);
  return `${source}
local cases = {
  {point="reserved",when="before",status="failed",quantity=0,debit=0,stock=10},
  {point="reserved",when="after",status="reconciliation_required",quantity=0,debit=0,stock=8},
  {point="inventory_pending",when="before",status="reconciliation_required",quantity=0,debit=0,stock=8},
  {point="inventory_pending",when="after",status="reconciliation_required",quantity=0,debit=0,stock=8},
  {point="inventory_confirmed",when="before",status="reconciliation_required",quantity=2,debit=0,stock=8},
  {point="inventory_confirmed",when="after",status="reconciliation_required",quantity=2,debit=0,stock=8},
  {point="credits_pending",when="before",status="reconciliation_required",quantity=2,debit=0,stock=8},
  {point="credits_pending",when="after",status="reconciliation_required",quantity=2,debit=0,stock=8},
  {point="inventory",when="before",status="reconciliation_required",quantity=0,debit=0,stock=8},
  {point="inventory",when="after",status="reconciliation_required",quantity=2,debit=0,stock=8},
  {point="credits",when="before",status="reconciliation_required",quantity=2,debit=0,stock=8},
  {point="credits",when="after",status="reconciliation_required",quantity=2,debit=20,stock=8},
  {point="finish",when="before",status="reconciliation_required",quantity=2,debit=20,stock=8},
  {point="finish",when="after",status="committed",quantity=2,debit=20,stock=8},
  {point="delivery_noop",status="reconciliation_required",quantity=0,debit=0,stock=8},
  {point="bad_result",status="reconciliation_required",quantity=2,debit=0,stock=8},
  {point="false_full",status="reconciliation_required",quantity=2,debit=0,stock=8},
  {point="debit_noop",status="reconciliation_required",quantity=2,debit=0,stock=8},
  {point="balance_invalid",status="failed",quantity=0,debit=0,stock=10},
  {point="balance_race",status="reconciliation_required",quantity=2,debit=-1,stock=8},
  {point="inventory_missing",status="absent",quantity=0,debit=0,stock=10},
  {point="native_save_pending",when="before",status="reconciliation_required",quantity=2,debit=20,stock=8},
  {point="native_save_pending",when="after",status="reconciliation_required",quantity=2,debit=20,stock=8},
  {point="native_save_confirmed",when="before",status="reconciliation_required",quantity=2,debit=20,stock=8},
  {point="native_save_confirmed",when="after",status="reconciliation_required",quantity=2,debit=20,stock=8},
  {point="native_write_error",status="reconciliation_required",quantity=2,debit=20,stock=8},
}
local completed = 0
for index,case in ipairs(cases) do
  local nativeDialog = luajava.newInstance("NativeEconomyFixture$FixtureDialog","FaultPlayer_" .. index)
  local entity = nativeDialog:getEntity()
  entity:setCredits(100)
  entity:getState():getController():writeEntity(entity,true)
  local shop,id = "fault_shop_" .. index,"fault_intent_" .. index
  _stockInit(shop,424,10)
  local fired,creditReads = false,0
  local function interrupt(point,when)
    if case.point == point and case.when == when then fired=true; error("INJECTED_" .. point .. "_" .. when,0) end
  end
  local stage,finish = _effectStage,_effectFinish
  _effectStage = function(handle,expected,phase,evidence,callback)
    interrupt(phase,"before")
    local value = stage(handle,expected,phase,evidence,callback)
    interrupt(phase,"after")
    return value
  end
  _effectFinish = function(handle,expected,status,evidence,callback)
    if status=="committed" then interrupt("finish","before") end
    finish(handle,expected,status,evidence,callback)
    if status=="committed" then interrupt("finish","after") end
  end
  local proxyEntity = {
    getName=function() return entity:getName() end,
    getUniqueIdentifier=function() return entity:getUniqueIdentifier() end,
    getInventory=function()
      if case.point=="inventory_missing" then fired=true; return nil end
      return entity:getInventory()
    end,
    getCredits=function()
      creditReads=creditReads+1
      if case.point=="balance_invalid" then fired=true; return -1 end
      if case.point=="balance_race" and creditReads==2 then fired=true; entity:setCredits(101) end
      return entity:getCredits()
    end,
    setCredits=function(self,value)
      interrupt("credits","before")
      if case.point=="debit_noop" then fired=true; return end
      entity:setCredits(value)
      interrupt("credits","after")
    end,
  }
  local proxy = {getEntity=function() return proxyEntity end,giveType=function(self,typeId,count)
    interrupt("inventory","before")
    if case.point=="delivery_noop" then fired=true; return 0 end
    local value = nativeDialog:giveType(typeId,count)
    if case.point=="bad_result" then fired=true; return 17 end
    if case.point=="false_full" then fired=true; return -1 end
    interrupt("inventory","after")
    return value
  end}
  local savePlan,saveNative = _effectSavePlan,_effectSaveNative
  _effectSavePlan = function(subject,inventory) return savePlan(subject == proxyEntity and entity or subject,inventory) end
  local temp = luajava.newInstance("java.io.File",luajava.bindClass("org.schema.game.server.data.GameServerState").ENTITY_DATABASE_PATH .. "/tmp")
  _effectSaveNative = function(plan)
    if case.point=="native_write_error" then
      fired=true; assert(temp:delete() and temp:createNewFile())
    end
    return saveNative(plan)
  end
  local ok,err = pcall(_stockPurchase,proxy,id,shop,424,2,20)
  _effectSavePlan,_effectSaveNative = savePlan,saveNative
  if case.point=="native_write_error" then
    assert(tostring(err):find("FileNotFoundException",1,true),tostring(err))
    assert(temp:delete() and temp:mkdir())
    nativeDialog:assertSaved(100,0)
  end
  _effectStage,_effectFinish = stage,finish
  assert(fired and not ok,"fault boundary was not exercised: " .. index .. "; " .. tostring(err))
  local player = _playerKey(nativeDialog)
  local status = _dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id=?",player,"purchase:" .. id) or "absent"
  assert(status==case.status,"wrong durable outcome: " .. index .. "; " .. status)
  assert(entity:getCredits()==100-case.debit and entity:getInventory():getOverallQuantity(424)==case.quantity and _stockGet(shop,424)==case.stock,"wrong native effects after fault: " .. index)
  local locks = _dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player)
  assert(locks==(case.status=="reconciliation_required" and 1 or 0),"wrong lock outcome: " .. index)
  if status=="reconciliation_required" then
    assert(not pcall(_stockPurchase,nativeDialog,id,shop,424,2,20))
    assert(not pcall(_stockPurchase,nativeDialog,id .. "_new",shop,424,2,20))
    assert(entity:getCredits()==100-case.debit and entity:getInventory():getOverallQuantity(424)==case.quantity and _stockGet(shop,424)==case.stock,"uncertain operation was automatically replayed: " .. index)
  else
    assert(_stockPurchase(nativeDialog,id,shop,424,2,20)==0)
    assert(entity:getCredits()==80 and entity:getInventory():getOverallQuantity(424)==2 and _stockGet(shop,424)==8,"known retry or committed replay duplicated an effect: " .. index)
  end
  completed=completed+1
end
assert(completed==26,"incomplete purchase fault matrix")
assert(_dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SESSIONS")==1)
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"`;
}
