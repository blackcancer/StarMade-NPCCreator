/** @fileoverview Quest-instance identity and journaled rewards over world-scoped HSQLDB. */
import { luaStringLiteral } from '../emitter/LuaText.js';
import { PERSISTENCE_TABLE_SCHEMAS, QUEST_EFFECT_SCHEMAS, schemaColumns, sqlIdentifier } from './SqlSchema.js';

/** Each native attachment captures this scalar once, never once per callback. */
export const QUEST_INVOCATION_BINDING = 'tostring(luajava.bindClass("java.util.UUID"):randomUUID())';

/** Shared state accessors used by the API and editor before quest effects. */
export const QUEST_STATE_HELPERS: readonly string[] = [
  '-- Quest helpers (npc_quests)',
  'local function _questSet(player, qid, status, step)',
  '  qid = _moduleKey(qid)',
  '  local now = luajava.bindClass("java.lang.System"):currentTimeMillis()',
  '  local ca = (status == "complete" or status == "failed") and now or 0',
  '  _dbExec("MERGE INTO npc_quests AS q USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(32)),CAST(? AS INTEGER),CAST(? AS BIGINT),CAST(? AS BIGINT))) AS v(p,id,s,step,started,completed) ON q.player=v.p AND q.quest_id=v.id WHEN MATCHED THEN UPDATE SET status=v.s,step=v.step,completed_at=v.completed WHEN NOT MATCHED THEN INSERT(player,quest_id,status,step,started_at,completed_at) VALUES(v.p,v.id,v.s,v.step,v.started,v.completed)", player, qid, status, step, now, ca)',
  'end',
  'local function _questStatus(player, qid)',
  '  qid = _moduleKey(qid)',
  '  local v = _dbGet("SELECT status FROM npc_quests WHERE player=? AND quest_id=?", player, qid)',
  '  return v ~= nil and tostring(v) or "none"',
  'end',
  'local function _questStep(player, qid)',
  '  qid = _moduleKey(qid)',
  '  local v = _dbGet("SELECT step FROM npc_quests WHERE player=? AND quest_id=?", player, qid)',
  '  return v ~= nil and tonumber(v) or 0',
  'end',
  '',
];

/** Validate an explicit identity; display labels must not supply reward identity. */
export function questIdentity(value: unknown): string {
  if (typeof value !== 'string' || value === '' || new TextEncoder().encode(value).length > 255) throw new Error('QUEST_IDENTITY_REQUIRED');
  return value;
}

/** Parse only exact decimal integers within the specified native range. */
export function questInteger(value: unknown, minimum: number, maximum: number): number {
  if (typeof value === 'string' && /^-?\d+$/.test(value)) value = Number(value);
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > maximum) throw new Error('INVALID_QUEST_NUMBER');
  return value;
}

/** Require an absent item pair (0,0), or a positive native short/int pair. */
export function questRewardAmounts(credits: unknown, item: unknown, count: unknown) {
  const result = { credits: questInteger(credits, 0, Number.MAX_SAFE_INTEGER),
    item: questInteger(item, 0, 32767), count: questInteger(count, 0, 2147483647) };
  if ((result.item === 0) !== (result.count === 0)) throw new Error('INCOMPLETE_QUEST_ITEM_REWARD');
  return result;
}

/** Initialize/check quest identity tables even for read-only quest dialogs. */
export function emitQuestStore(): string {
  const declarations = Object.entries({ ...QUEST_EFFECT_SCHEMAS, NPC_QUESTS: PERSISTENCE_TABLE_SCHEMAS.NPC_QUESTS })
    .map(([table, columns]) => `_dbExec(${luaStringLiteral('CREATE CACHED TABLE IF NOT EXISTS ' + sqlIdentifier(table) + ' (' + schemaColumns(columns) + ')')})`).join('\n');
  return `local _questHasContract = _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=? AND TABLE_NAME='NPC_QUEST_CONTRACT'",_dbSchema) > 0
if _questHasContract and (_dbGet("SELECT COUNT(*) FROM npc_quest_contract") ~= 1 or _dbGet("SELECT version FROM npc_quest_contract WHERE id=1") ~= 1) then error("UNSUPPORTED_QUEST_CONTRACT: existing data preserved",0) end
if _questHasContract and _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=? AND TABLE_NAME IN ('NPC_QUEST_INSTANCES','NPC_QUEST_INVOCATIONS','NPC_QUESTS')",_dbSchema) ~= 3 then error("INCOMPLETE_QUEST_CONTRACT: existing data preserved",0) end
if not _questHasContract and _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=? AND TABLE_NAME IN ('NPC_QUEST_INSTANCES','NPC_QUEST_INVOCATIONS')",_dbSchema) > 0 then error("UNVERSIONED_QUEST_CONTRACT: existing data preserved",0) end
${declarations}
_dbExec("MERGE INTO npc_quest_contract AS c USING (VALUES(1)) AS v(id) ON c.id=v.id WHEN NOT MATCHED THEN INSERT(id,version) VALUES(1,1)")
if _dbGet("SELECT COUNT(*) FROM npc_quest_contract") ~= 1 or _dbGet("SELECT version FROM npc_quest_contract WHERE id=1") ~= 1 then error("UNSUPPORTED_QUEST_CONTRACT",0) end`;
}

/**
 * Emit the SQL/native effect adapter after the versioned store and effect journal.
 * A callback is attached to its first observed quest instance durably. A new
 * conversation can claim the same authored operation, but cannot deliver it twice
 * within that instance. An ambiguous native effect retains the player lock.
 * This is not an atomic transaction with the game's world-save flush.
 */
export function emitQuestEffects(): string {
  return `local function _questInteger(value,minimum,maximum)
  if type(value) ~= "number" or value < minimum or value > maximum or value % 1 ~= 0 then error("QUEST_NUMBER_RANGE",0) end
  return value
end
local function _questPart(value) return #value .. ":" .. value end
local function _questCurrent(player,qid,instance,allowComplete)
  if _dbGet("SELECT instance_id FROM npc_quest_instances WHERE player=? AND quest_id=?",player,qid) ~= instance then error("STALE_QUEST_INSTANCE",0) end
  local status = _dbGet("SELECT status FROM npc_quests WHERE player=? AND quest_id=?",player,qid)
  if status ~= "active" and not (allowComplete and status == "complete") then error("QUEST_NOT_ACTIVE",0) end
end
local function _questBind(player,invocation,qid)
  _effectText(invocation,200)
  return _dbTransaction(function()
    local previous = _dbGet("SELECT quest_id FROM npc_quest_invocations WHERE player=? AND invocation_id=?",player,invocation)
    if previous ~= nil then
      if previous ~= qid then error("QUEST_INVOCATION_CONFLICT",0) end
      return _dbGet("SELECT instance_id FROM npc_quest_invocations WHERE player=? AND invocation_id=?",player,invocation)
    end
    local instance = _dbGet("SELECT instance_id FROM npc_quest_instances WHERE player=? AND quest_id=?",player,qid)
    if instance == nil then error("QUEST_INSTANCE_REQUIRED: existing progress needs explicit reconciliation",0) end
    _questCurrent(player,qid,instance,true)
    _dbExec("INSERT INTO npc_quest_invocations VALUES(?,?,?,?)",player,invocation,qid,instance)
    return instance
  end)
end
local function _questHandle(player,id,payload)
  local handle = _effectClaim(player,id,payload,tostring(luajava.bindClass("java.util.UUID"):randomUUID()))
  if handle.status ~= "pending" and handle.status ~= "committed" then error("QUEST_" .. handle.status .. ": " .. id,0) end
  return handle
end
local function _questFailure(handle,phase,failure)
  local evidence = "phase=" .. phase .. "; " .. string.sub(tostring(failure),1,60000)
  local safe = false
  if phase == "prepared" then safe = pcall(_effectFinish,handle,"prepared","failed",evidence) end
  if not safe then pcall(_effectReconcile,handle,evidence) end
  error("QUEST_EFFECT_FAILED: " .. handle.id .. "; " .. tostring(failure),0)
end
local function _questChange(dialogObject,invocation,questId,action,step)
  local player,qid = _playerKey(dialogObject),_moduleKey(questId)
  _effectText(invocation,200); _questInteger(step,0,2147483647)
  if action ~= "start" and action ~= "step" and action ~= "fail" then error("INVALID_QUEST_ACTION",0) end
  local instance = ""
  if action ~= "start" then instance = _questBind(player,invocation,qid) end
  local payload = "quest-change/v1:" .. _questPart(qid) .. _questPart(instance) .. action .. ":" .. string.format("%.0f",step)
  local handle = _questHandle(player,"quest-change:" .. invocation,payload)
  if handle.status == "committed" then return 0 end
  local ok,failure = pcall(_effectFinish,handle,"prepared","committed","quest state confirmed",function()
    local now = luajava.bindClass("java.lang.System"):currentTimeMillis()
    if action == "start" then
      local status = _dbGet("SELECT status FROM npc_quests WHERE player=? AND quest_id=?",player,qid)
      local current = _dbGet("SELECT instance_id FROM npc_quest_instances WHERE player=? AND quest_id=?",player,qid)
      if (status == nil) ~= (current == nil) then error("QUEST_INSTANCE_RECONCILIATION_REQUIRED",0) end
      if status == "active" then return end
      if status ~= nil and status ~= "complete" and status ~= "failed" then error("UNKNOWN_QUEST_STATUS",0) end
      local fresh = tostring(luajava.bindClass("java.util.UUID"):randomUUID())
      _dbExec("MERGE INTO npc_quest_instances AS q USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(64)))) AS v(p,q,i) ON q.player=v.p AND q.quest_id=v.q WHEN MATCHED THEN UPDATE SET instance_id=v.i WHEN NOT MATCHED THEN INSERT VALUES(v.p,v.q,v.i)",player,qid,fresh)
      _dbExec("MERGE INTO npc_quests AS q USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(255)),CAST(? AS INTEGER),CAST(? AS BIGINT))) AS v(p,q,s,t) ON q.player=v.p AND q.quest_id=v.q WHEN MATCHED THEN UPDATE SET status='active',step=v.s,started_at=v.t,completed_at=0 WHEN NOT MATCHED THEN INSERT VALUES(v.p,v.q,'active',v.s,v.t,0)",player,qid,step,now)
    else
      _questCurrent(player,qid,instance,false)
      if action == "step" then _dbExec("UPDATE npc_quests SET step=? WHERE player=? AND quest_id=?",step,player,qid)
      else _dbExec("UPDATE npc_quests SET status='failed',completed_at=? WHERE player=? AND quest_id=?",now,player,qid) end
    end
  end)
  if not ok then _questFailure(handle,"prepared",failure) end
  return 0
end
local function _questTake(dialogObject,invocation,questId,operationId,typeId,count,step)
  local player,qid = _playerKey(dialogObject),_moduleKey(questId)
  _effectText(operationId,255)
  _questInteger(typeId,1,32767); _questInteger(count,1,2147483647); _questInteger(step,1,2147483647)
  local entity = dialogObject:getEntity()
  local inventory = entity:getInventory()
  if inventory == nil then return -1 end
  if not luajava.bindClass("org.schema.game.common.data.element.ElementKeyMap"):isValidType(typeId) then error("QUEST_ITEM_UNAVAILABLE",0) end
  local instance = _questBind(player,invocation,qid)
  local id = "quest:" .. _questPart(qid) .. _questPart(instance) .. "take:" .. operationId
  local payload = "quest-take/v1:" .. string.format("%.0f:%.0f:%.0f",typeId,count,step)
  local handle = _questHandle(player,id,payload)
  if handle.status == "committed" then return 0 end
  local phase = "prepared"
  local ok,result = pcall(function()
    _questCurrent(player,qid,instance,false)
    local beforeStep = _questInteger(_questStep(player,questId),0,2147483647)
    local beforeCount = _questInteger(inventory:getOverallQuantity(typeId),0,2147483647)
    local beforeCredits = _questInteger(entity:getCredits(),0,9007199254740991)
    local snapshot = string.format("quantity_before=%.0f;quantity_expected=%.0f;step_before=%.0f;step_expected=%.0f",beforeCount,beforeCount-count,beforeStep,step)
    if beforeCount < count or beforeStep >= step then
      _effectFinish(handle,"prepared","failed","handover refused before effects; " .. snapshot)
      return -1
    end
    local savePlan = _effectSavePlan(entity,inventory)
    _effectStage(handle,"prepared","inventory_pending",snapshot)
    phase = "inventory_pending"
    local changed = luajava.newInstance("it.unimi.dsi.fastutil.ints.IntOpenHashSet")
    inventory:decreaseBatch(typeId,count,changed)
    if inventory:getOverallQuantity(typeId) ~= beforeCount-count or entity:getCredits() ~= beforeCredits then error("QUEST_WITHDRAWAL_UNCONFIRMED",0) end
    inventory:sendInventoryModification(changed)
    _effectStage(handle,phase,"native_save_pending",snapshot)
    phase = "native_save_pending"
    local saved = _effectSaveNative(savePlan)
    _effectStage(handle,phase,"native_save_confirmed",saved .. "; " .. snapshot)
    phase = "native_save_confirmed"
    _effectFinish(handle,phase,"committed","handover confirmed; " .. saved .. "; " .. snapshot,function()
      _questCurrent(player,qid,instance,false)
      if _questStep(player,questId) ~= beforeStep then error("QUEST_STEP_CHANGED",0) end
      _dbExec("UPDATE npc_quests SET step=? WHERE player=? AND quest_id=?",step,player,qid)
    end)
    return 0
  end)
  if not ok then _questFailure(handle,phase,result) end
  return result
end
local function _questReward(dialogObject,invocation,questId,operationId,complete,credits,typeId,count,npcId,repDelta,flagName,flagValue)
  local player,qid = _playerKey(dialogObject),_moduleKey(questId)
  _effectText(operationId,255)
  _questInteger(credits,0,9007199254740991); _questInteger(typeId,0,32767); _questInteger(count,0,2147483647)
  _questInteger(repDelta,-2147483648,2147483647)
  if (typeId == 0) ~= (count == 0) then error("INCOMPLETE_QUEST_ITEM_REWARD",0) end
  if type(complete) ~= "boolean" or type(flagValue) ~= "boolean" then error("INVALID_QUEST_BOOLEAN",0) end
  if type(npcId) ~= "string" or #npcId > 255 or (repDelta ~= 0 and npcId == "") then error("INVALID_QUEST_REPUTATION",0) end
  if type(flagName) ~= "string" then error("INVALID_QUEST_FLAG",0) end
  if flagName ~= "" then _moduleKey("flag:" .. flagName) end
  local entity = dialogObject:getEntity()
  local inventory = entity:getInventory()
  if count > 0 then
    if inventory == nil then error("QUEST_INVENTORY_UNAVAILABLE",0) end
    if not luajava.bindClass("org.schema.game.common.data.element.ElementKeyMap"):isValidType(typeId) then error("QUEST_ITEM_UNAVAILABLE",0) end
  end
  local instance = _questBind(player,invocation,qid)
  local kind = complete and "complete:" or "reward:"
  local id = "quest:" .. _questPart(qid) .. _questPart(instance) .. kind .. operationId
  local payload = "quest-reward/v1:" .. string.format("%.0f:%.0f:%.0f:%.0f:",credits,typeId,count,repDelta) .. _questPart(npcId) .. _questPart(flagName) .. tostring(flagValue)
  local handle = _questHandle(player,id,payload)
  if handle.status == "committed" then return 0 end
  local phase = "prepared"
  local ok,result = pcall(function()
    _questCurrent(player,qid,instance,not complete)
    local beforeCredits = _questInteger(entity:getCredits(),0,9007199254740991)
    local beforeCount = 0
    if count > 0 then beforeCount = _questInteger(inventory:getOverallQuantity(typeId),0,2147483647) end
    local beforeRep = 0
    if repDelta ~= 0 then beforeRep = _questInteger(_repGet(player,npcId),-2147483648,2147483647) end
    local snapshot = string.format("quantity_before=%.0f;quantity_expected=%.0f;credits_before=%.0f;credits_expected=%.0f;rep_before=%.0f",beforeCount,beforeCount+count,beforeCredits,beforeCredits+credits,beforeRep)
    if credits > 9007199254740991-beforeCredits or count > 2147483647-beforeCount or beforeRep+repDelta > 2147483647 or beforeRep+repDelta < -2147483648 then
      _effectFinish(handle,"prepared","failed","range refused before effects; " .. snapshot)
      return 1
    end
    local savePlan
    if count > 0 or credits > 0 then savePlan = _effectSavePlan(entity,count > 0 and inventory or nil) end
    if count > 0 then
      _effectStage(handle,"prepared","inventory_pending",snapshot)
      phase = "inventory_pending"
      local delivered = dialogObject:giveType(typeId,count)
      local afterCount = inventory:getOverallQuantity(typeId)
      if delivered == -1 and afterCount == beforeCount and entity:getCredits() == beforeCredits then
        _effectFinish(handle,"inventory_pending","failed","inventory full; unchanged; " .. snapshot)
        return 1
      end
      if delivered ~= 0 or afterCount ~= beforeCount+count then error("QUEST_DELIVERY_UNCONFIRMED",0) end
      _effectStage(handle,"inventory_pending","inventory_confirmed",snapshot)
      phase = "inventory_confirmed"
    end
    if credits > 0 then
      _effectStage(handle,phase,"credits_pending",snapshot)
      phase = "credits_pending"
      if entity:getCredits() ~= beforeCredits then error("QUEST_BALANCE_CHANGED",0) end
      entity:setCredits(beforeCredits+credits)
      if entity:getCredits() ~= beforeCredits+credits then error("QUEST_CREDIT_UNCONFIRMED",0) end
    end
    if savePlan ~= nil then
      _effectStage(handle,phase,"native_save_pending",snapshot)
      phase = "native_save_pending"
      local saved = _effectSaveNative(savePlan)
      _effectStage(handle,phase,"native_save_confirmed",saved .. "; " .. snapshot)
      phase = "native_save_confirmed"
    end
    _effectFinish(handle,phase,"committed","quest reward confirmed; " .. snapshot,function()
      _questCurrent(player,qid,instance,not complete)
      if repDelta ~= 0 then
        if _repGet(player,npcId) ~= beforeRep then error("QUEST_REPUTATION_CHANGED",0) end
        _repAdd(player,npcId,repDelta)
      end
      if flagName ~= "" then _flagSet(player,flagName,flagValue) end
      if complete then _dbExec("UPDATE npc_quests SET status='complete',completed_at=? WHERE player=? AND quest_id=?",luajava.bindClass("java.lang.System"):currentTimeMillis(),player,qid) end
    end)
    return 0
  end)
  if not ok then _questFailure(handle,phase,result) end
  return result
end`;
}
