/** Journaled credit bonus with its cooldown committed in the same SQL receipt. */
import { luaStringLiteral } from '../emitter/LuaText.js';
import { PERSISTENCE_TABLE_SCHEMAS, schemaColumns } from './SqlSchema.js';

/** Emit after the shared effect journal; ambiguous native saves are never replayed. */
export function emitDailyRewardRuntime(): string {
  const schema = 'CREATE CACHED TABLE IF NOT EXISTS "NPC_COOLDOWNS" ('
    + schemaColumns(PERSISTENCE_TABLE_SCHEMAS.NPC_COOLDOWNS) + ')';
  return `_dbExec(${luaStringLiteral(schema)})
local function _dailyInteger(value,minimum,maximum)
  if type(value) ~= "number" or value < minimum or value > maximum or value % 1 ~= 0 then error("DAILY_REWARD_NUMBER_RANGE",0) end
  return value
end
local function _dailyReward(dialogObject,intent,actionId,credits,duration)
  _effectText(intent,200); _effectText(actionId,255)
  _dailyInteger(credits,0,9007199254740991); _dailyInteger(duration,1000,2147483647000)
  local player,key = _playerKey(dialogObject),_moduleKey(actionId)
  local payload = "daily-reward/v1:" .. #key .. ":" .. key .. string.format(":%.0f:%.0f",credits,duration)
  local handle = _effectClaim(player,"daily-reward:" .. intent,payload,tostring(luajava.bindClass("java.util.UUID"):randomUUID()))
  if handle.status == "committed" then return 0 end
  if handle.status ~= "pending" then error("DAILY_REWARD_" .. handle.status,0) end
  local phase = "prepared"
  local ok,result = pcall(function()
    local now = _dailyInteger(luajava.bindClass("java.lang.System"):currentTimeMillis(),0,9007199254740991-duration)
    local expires = _dbGet("SELECT expires_at FROM npc_cooldowns WHERE player=? AND action_id=?",player,key)
    if expires ~= nil and _dailyInteger(tonumber(expires),0,9007199254740991) > now then
      _effectFinish(handle,"prepared","failed","daily cooldown active")
      return 1
    end
    local entity = dialogObject:getEntity()
    local before = _dailyInteger(entity:getCredits(),0,9007199254740991)
    if credits > 9007199254740991-before then
      _effectFinish(handle,"prepared","failed","credit range refused before effects")
      return 1
    end
    local snapshot = string.format("credits_before=%.0f;credits_expected=%.0f",before,before+credits)
    local plan = _effectSavePlan(entity,nil)
    _effectStage(handle,"prepared","credits_pending",snapshot)
    phase = "credits_pending"
    if entity:getCredits() ~= before then error("DAILY_REWARD_BALANCE_CHANGED",0) end
    entity:setCredits(before+credits)
    if entity:getCredits() ~= before+credits then error("DAILY_REWARD_CREDIT_UNCONFIRMED",0) end
    _effectStage(handle,phase,"native_save_pending",snapshot)
    phase = "native_save_pending"
    local saved = _effectSaveNative(plan)
    _effectStage(handle,phase,"native_save_confirmed",saved .. "; " .. snapshot)
    phase = "native_save_confirmed"
    _effectFinish(handle,phase,"committed","daily reward saved; " .. snapshot,function()
      local completed = _dailyInteger(luajava.bindClass("java.lang.System"):currentTimeMillis(),0,9007199254740991-duration)
      _dbExec("MERGE INTO npc_cooldowns AS c USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(255)),CAST(? AS BIGINT))) AS v(p,a,e) ON c.player=v.p AND c.action_id=v.a WHEN MATCHED THEN UPDATE SET expires_at=v.e WHEN NOT MATCHED THEN INSERT(player,action_id,expires_at) VALUES(v.p,v.a,v.e)",player,key,completed+duration)
    end)
    return 0
  end)
  if not ok then
    local evidence = "phase=" .. phase .. "; " .. string.sub(tostring(result),1,60000)
    local safelyFailed = false
    if phase == "prepared" then safelyFailed = pcall(_effectFinish,handle,"prepared","failed",evidence) end
    if not safelyFailed then pcall(_effectReconcile,handle,evidence) end
    error("DAILY_REWARD_FAILED: " .. handle.id .. "; " .. tostring(result),0)
  end
  return result
end`;
}
