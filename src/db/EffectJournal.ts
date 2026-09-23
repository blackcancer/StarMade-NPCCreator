/** Durable SQL journal primitives; game effects must execute outside SQL callbacks. */
import { luaStringLiteral } from '../emitter/LuaText.js';
import { EFFECT_JOURNAL_SCHEMAS } from './SqlSchema.js';
import { emitNativeEffectSave } from './NativeEffectSave.js';

/**
 * Emit project-schema journal operations over emitJdbcRuntime's SQL transaction.
 * Stable operation IDs and immutable payloads are supplied by the effect adapter.
 * A pending duplicate becomes reconciliation-required, never automatic replay.
 * These primitives do not by themselves identify a quest instance or deliver a reward.
 */
export function emitEffectJournal(): string {
  const declarations = Object.entries(EFFECT_JOURNAL_SCHEMAS).map(([table, columns]) =>
    `_dbExec(${luaStringLiteral('CREATE CACHED TABLE IF NOT EXISTS ' + table.toLowerCase() + ' (' + columns + ')')})`).join('\n');
  return `local function _effectText(value, maximum)
  if type(value) ~= "string" or value == "" or #value > maximum then error("INVALID_EFFECT_JOURNAL_VALUE",0) end
  return value
end
${emitNativeEffectSave()}
local _effectHasContract = _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=? AND TABLE_NAME='NPC_EFFECT_CONTRACT'", _dbSchema) > 0
if _effectHasContract and (_dbGet("SELECT COUNT(*) FROM npc_effect_contract") ~= 1 or _dbGet("SELECT version FROM npc_effect_contract WHERE id=1") ~= 1) then
  error("UNSUPPORTED_EFFECT_JOURNAL: existing data preserved",0)
end
if _effectHasContract and _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=? AND TABLE_NAME IN ('NPC_EFFECT_OPERATIONS','NPC_EFFECT_LOCKS','NPC_EFFECT_EVENTS')",_dbSchema) ~= 3 then
  error("INCOMPLETE_EFFECT_JOURNAL: existing data preserved",0)
end
if not _effectHasContract and _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=? AND TABLE_NAME IN ('NPC_EFFECT_OPERATIONS','NPC_EFFECT_LOCKS','NPC_EFFECT_EVENTS')",_dbSchema) > 0 then
  error("UNVERSIONED_EFFECT_JOURNAL: existing data preserved",0)
end
${declarations}
_dbExec("MERGE INTO npc_effect_contract AS c USING (VALUES(1)) AS v(id) ON c.id=v.id WHEN NOT MATCHED THEN INSERT(id,version) VALUES(1,1)")
if _dbGet("SELECT COUNT(*) FROM npc_effect_contract") ~= 1 or _dbGet("SELECT version FROM npc_effect_contract WHERE id=1") ~= 1 then error("UNSUPPORTED_EFFECT_JOURNAL",0) end
local function _effectEvent(handle, phase, evidence)
  local sequence = _dbGet("SELECT COUNT(*) FROM npc_effect_events WHERE player=? AND operation_id=?", handle.player,handle.id) + 1
  _dbExec("INSERT INTO npc_effect_events VALUES(?,?,?,?,?,?)",handle.player,handle.id,sequence,handle.owner,phase,_effectText(evidence,65536))
end
local function _effectClaim(player, operationId, payload, owner)
  player,operationId = _effectText(player,255),_effectText(operationId,1024)
  payload,owner = _effectText(payload,65536),_effectText(owner,255)
  local handle = {player=player,id=operationId,owner=owner}
  handle.status = _dbTransaction(function()
    local stored = _dbGet("SELECT payload FROM npc_effect_operations WHERE player=? AND operation_id=?",player,operationId)
    if stored ~= nil and stored ~= payload then error("EFFECT_OPERATION_CONFLICT",0) end
    local status = _dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id=?",player,operationId)
    if status == "committed" then return status end
    if status == "pending" or status == "reconciliation_required" then
      _dbExec("UPDATE npc_effect_operations SET status='reconciliation_required' WHERE player=? AND operation_id=?",player,operationId)
      _effectEvent(handle,"reconciliation_required","duplicate pending invocation; no automatic replay")
      return "reconciliation_required"
    end
    if status ~= nil and status ~= "failed" then error("UNKNOWN_EFFECT_STATUS",0) end
    local locked = _dbGet("SELECT operation_id FROM npc_effect_locks WHERE player=?",player)
    if locked ~= nil then
      local lockStatus = _dbGet("SELECT status FROM npc_effect_operations WHERE player=? AND operation_id=?",player,locked)
      if lockStatus ~= "committed" and lockStatus ~= "failed" then return "busy" end
      _dbExec("DELETE FROM npc_effect_locks WHERE player=? AND operation_id=?",player,locked)
    end
    if status == nil then
      _dbExec("INSERT INTO npc_effect_operations VALUES(?,?,?,?,'pending','prepared')",player,operationId,payload,owner)
    else
      if _dbExec("UPDATE npc_effect_operations SET owner=?,status='pending',phase='prepared' WHERE player=? AND operation_id=? AND status='failed'",owner,player,operationId) ~= 1 then error("EFFECT_CLAIM_LOST",0) end
    end
    _dbExec("INSERT INTO npc_effect_locks VALUES(?,?,?)",player,operationId,owner)
    _effectEvent(handle,"prepared",payload)
    return "pending"
  end)
  return handle
end
local function _effectCheckCallback(callback)
  if callback ~= nil and type(callback) ~= "function" then error("INVALID_EFFECT_SQL_CALLBACK",0) end
end
local function _effectStage(handle, expected, phase, evidence, callback)
  _effectText(expected,64); _effectText(phase,64); _effectCheckCallback(callback)
  return _dbTransaction(function()
    local changed = _dbExec("UPDATE npc_effect_operations SET phase=? WHERE player=? AND operation_id=? AND owner=? AND status='pending' AND phase=?",phase,handle.player,handle.id,handle.owner,expected)
    if changed ~= 1 then error("EFFECT_CLAIM_LOST",0) end
    _effectEvent(handle,phase,evidence)
    if callback ~= nil then return callback() end
  end)
end
local function _effectFinish(handle, expected, status, evidence, callback)
  if status ~= "committed" and status ~= "failed" then error("INVALID_EFFECT_TERMINAL_STATUS",0) end
  _effectText(expected,64); _effectCheckCallback(callback)
  _dbTransaction(function()
    local changed = _dbExec("UPDATE npc_effect_operations SET status=? WHERE player=? AND operation_id=? AND owner=? AND status='pending' AND phase=?",status,handle.player,handle.id,handle.owner,expected)
    if changed ~= 1 then error("EFFECT_CLAIM_LOST",0) end
    _effectEvent(handle,status,evidence)
    if callback ~= nil then callback() end
    if _dbExec("DELETE FROM npc_effect_locks WHERE player=? AND operation_id=? AND owner=?",handle.player,handle.id,handle.owner) ~= 1 then error("EFFECT_LOCK_LOST",0) end
  end)
end
local function _effectReconcile(handle, evidence)
  _dbTransaction(function()
    if _dbExec("UPDATE npc_effect_operations SET status='reconciliation_required' WHERE player=? AND operation_id=? AND owner=? AND status IN ('pending','reconciliation_required')",handle.player,handle.id,handle.owner) ~= 1 then error("EFFECT_CLAIM_LOST",0) end
    _effectEvent(handle,"reconciliation_required",evidence)
  end)
end`;
}
