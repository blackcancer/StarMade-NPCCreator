/** Real HSQLDB ownership, immutable operation payloads and reconciliation barriers. */
import { emitEffectJournal } from '../../src/db/EffectJournal.js';
import { HsqlState } from '../../src/db/HsqlState.js';
import { luaStringLiteral } from '../../src/emitter/LuaText.js';

export function effectJournalScript(file = false): string {
  let init = new HsqlState({ projectId: 'effects', moduleId: 'main' }).emitInit()
    .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "effect_journal" end}}');
  if (!file) init = init.replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:effect_journal"');
  const reopen = init + '\n' + emitEffectJournal() + '\nreturn function(player,id) return _dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id=?",player,id) .. ":" .. _dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player) end';
  return `${init}
local function initializeJournal()
${emitEffectJournal()}
  return {claim=_effectClaim,stage=_effectStage,finish=_effectFinish,reconcile=_effectReconcile}
end
local j = initializeJournal()
local function refuses(callback, expected)
  local ok,err = pcall(callback)
  assert(not ok and tostring(err):find(expected,1,true), "Expected journal refusal: " .. expected .. "; observed: " .. tostring(err))
end
local function status(player,id) return _dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id=?",player,id) end
local function phase(player,id) return _dbGet("SELECT phase FROM npc_effect_operations WHERE player=? AND operation_id=?",player,id) end
local function events(player,id) return _dbGet("SELECT COUNT(*) FROM npc_effect_events WHERE player=? AND operation_id=?",player,id) end
local function locks(player) return _dbGet("SELECT COUNT(*) FROM npc_effect_locks WHERE player=?",player) end
native:getEntity():setName("Alice"); nativeOther:getEntity():setName("Bob")
local alice,bob = _playerKey(native),_playerKey(nativeOther)
for _,bad in ipairs({false,7,"",string.rep("x",65537)}) do
  refuses(function() j.claim(bad,"op","payload","token") end,"INVALID_EFFECT_JOURNAL_VALUE")
  refuses(function() j.claim(alice,bad,"payload","token") end,"INVALID_EFFECT_JOURNAL_VALUE")
  refuses(function() j.claim(alice,"op",bad,"token") end,"INVALID_EFFECT_JOURNAL_VALUE")
  refuses(function() j.claim(alice,"op","payload",bad) end,"INVALID_EFFECT_JOURNAL_VALUE")
end
refuses(function() j.claim(nil,"op","payload","token") end,"INVALID_EFFECT_JOURNAL_VALUE")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_operations") == 0)
local a = j.claim(alice,"mission:instance:reward","credits=20;item=424;count=2","attempt_a")
assert(a.status == "pending" and phase(alice,a.id) == "prepared" and locks(alice) == 1 and events(alice,a.id) == 1)
local b = j.claim(bob,a.id,"credits=20;item=424;count=2","attempt_b")
assert(b.status == "pending" and locks(bob) == 1)
local busy = j.claim(alice,"another_operation","other payload","attempt_other")
assert(busy.status == "busy" and status(alice,busy.id) == nil, "active player lock must block another operation")
refuses(function() j.claim(alice,a.id,"changed reward","changed") end,"EFFECT_OPERATION_CONFLICT")
refuses(function() j.stage(a,"prepared","inventory_pending","",nil) end,"INVALID_EFFECT_JOURNAL_VALUE")
assert(phase(alice,a.id) == "prepared" and events(alice,a.id) == 1)
refuses(function() j.stage(a,"prepared","inventory_pending","snapshot",false) end,"INVALID_EFFECT_SQL_CALLBACK")
refuses(function() j.finish(a,"prepared","unknown","snapshot") end,"INVALID_EFFECT_TERMINAL_STATUS")
j.stage(a,"prepared","inventory_pending","before=0;expected=2")
assert(phase(alice,a.id) == "inventory_pending" and events(alice,a.id) == 2)
refuses(function() j.stage(a,"prepared","incorrect","snapshot") end,"EFFECT_CLAIM_LOST")
-- A duplicate while pending cannot guess whether delivery happened.
local duplicate = initializeJournal().claim(alice,a.id,"credits=20;item=424;count=2","duplicate")
assert(duplicate.status == "reconciliation_required" and locks(alice) == 1)
assert(j.claim(alice,a.id,"credits=20;item=424;count=2","duplicate2").status == "reconciliation_required")
refuses(function() j.finish(a,"inventory_pending","committed","cannot finish") end,"EFFECT_CLAIM_LOST")
j.reconcile(a,"delivery result unavailable; before=0;expected=2")
assert(status(alice,a.id) == "reconciliation_required")
assert(j.claim(alice,"other","other","blocked").status == "busy")
-- A known refusal with no game effect can be retried without duplicating grants.
j.finish(b,"prepared","failed","inventory full; unchanged")
assert(status(bob,b.id) == "failed" and locks(bob) == 0)
local retry = j.claim(bob,b.id,"credits=20;item=424;count=2","retry")
assert(retry.status == "pending" and events(bob,b.id) == 3)
refuses(function() j.stage(b,"prepared","stale","old owner") end,"EFFECT_CLAIM_LOST")
j.stage(retry,"prepared","inventory_confirmed","before=0;after=2")
j.finish(retry,"inventory_confirmed","committed","credits=91;item_count=2")
assert(status(bob,b.id) == "committed" and locks(bob) == 0)
local before = events(bob,b.id)
assert(j.claim(bob,b.id,"credits=20;item=424;count=2","reopened").status == "committed")
assert(events(bob,b.id) == before, "committed replay must not add another attempt")
refuses(function() j.reconcile(retry,"already committed") end,"EFFECT_CLAIM_LOST")
-- SQL stock and journal stages change in the same native transaction.
_dbExec("CREATE TABLE effect_stock (quantity INTEGER)"); _dbExec("INSERT INTO effect_stock VALUES(10)")
local sale = j.claim(bob,"purchase","price=20;count=2","sale")
refuses(function() j.stage(sale,"prepared","reserved","reserve2",function()
  _dbExec("UPDATE effect_stock SET quantity=quantity-2"); error("reservation fault",0)
end) end,"reservation fault")
assert(phase(bob,sale.id) == "prepared" and _dbGet("SELECT quantity FROM effect_stock") == 10 and events(bob,sale.id) == 1)
assert(j.stage(sale,"prepared","reserved","reserve2",function() _dbExec("UPDATE effect_stock SET quantity=quantity-2"); return 2 end) == 2)
assert(_dbGet("SELECT quantity FROM effect_stock") == 8)
refuses(function() j.finish(sale,"reserved","committed","final",function() error("final SQL fault",0) end) end,"final SQL fault")
assert(status(bob,sale.id) == "pending" and events(bob,sale.id) == 2 and locks(bob) == 1)
j.finish(sale,"reserved","failed","no effect; reservation released",function() _dbExec("UPDATE effect_stock SET quantity=quantity+2") end)
assert(_dbGet("SELECT quantity FROM effect_stock") == 10 and locks(bob) == 0)
-- Stale terminal locks can be cleaned, but orphan/unknown active locks cannot.
_dbExec("INSERT INTO npc_effect_locks VALUES(?,?,?)",bob,sale.id,"stale")
local final = j.claim(bob,"final","none","final")
assert(final.status == "pending")
_dbExec("DELETE FROM npc_effect_locks WHERE player=?",bob)
refuses(function() j.finish(final,"prepared","committed","missing lock") end,"EFFECT_LOCK_LOST")
assert(status(bob,final.id) == "pending" and events(bob,final.id) == 1)
_dbExec("INSERT INTO npc_effect_locks VALUES(?,?,?)",bob,final.id,final.owner)
j.finish(final,"prepared","committed","done")
_dbExec("INSERT INTO npc_effect_locks VALUES(?,?,?)",bob,final.id,"stale_committed")
local last = j.claim(bob,"last","none","last")
_dbExec("UPDATE npc_effect_operations SET status='unknown' WHERE player=? AND operation_id=?",bob,last.id)
refuses(function() j.claim(bob,last.id,"none","wrong") end,"UNKNOWN_EFFECT_STATUS")
assert(j.claim(bob,"blocked","none","blocked").status == "busy")
${file ? `_dbExec("SHUTDOWN")
local reopened = assert(load(${luaStringLiteral(reopen)}))()
assert(reopened(alice,a.id) == "reconciliation_required:1", "pending effect barrier lost after file reopen")
assert(reopened(bob,retry.id) == "committed:1", "committed outcome lost after file reopen")` : ''}
-- Unknown journal versions are preserved without silently resetting metadata.
_dbExec("ALTER TABLE npc_effect_operations RENAME TO fixture_saved_operations")
refuses(initializeJournal,"INCOMPLETE_EFFECT_JOURNAL")
assert(_dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=? AND TABLE_NAME='NPC_EFFECT_OPERATIONS'",_dbSchema) == 0)
assert(_dbGet("SELECT COUNT(*) FROM fixture_saved_operations") > 0)
_dbExec("ALTER TABLE fixture_saved_operations RENAME TO npc_effect_operations")
_dbExec("CREATE TABLE PUBLIC.npc_effect_locks (player VARCHAR(255))")
_dbExec("INSERT INTO PUBLIC.npc_effect_locks VALUES('unclassified legacy owner')")
refuses(assert(load(${luaStringLiteral(init)})),"LEGACY_PERSISTENCE_RECONCILIATION_REQUIRED")
assert(_dbGet("SELECT player FROM PUBLIC.npc_effect_locks") == "unclassified legacy owner")
_dbExec("DROP TABLE PUBLIC.npc_effect_locks")
_dbExec("UPDATE npc_effect_contract SET version=2")
refuses(initializeJournal,"UNSUPPORTED_EFFECT_JOURNAL")
assert(_dbGet("SELECT version FROM npc_effect_contract") == 2)
_dbExec("UPDATE npc_effect_contract SET version=1")
assert(initializeJournal().claim(alice,a.id,"credits=20;item=424;count=2","again").status == "reconciliation_required")
_dbExec("DELETE FROM npc_effect_contract")
refuses(initializeJournal,"UNSUPPORTED_EFFECT_JOURNAL")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_contract") == 0)
_dbExec("DROP TABLE npc_effect_contract")
refuses(initializeJournal,"UNVERSIONED_EFFECT_JOURNAL")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_events") > 0)
assert(_dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SESSIONS") == 1)
_dbExec("SHUTDOWN")
return {{native:format("effect-journal-ok"),"effect-journal-ok"}}`;
}
