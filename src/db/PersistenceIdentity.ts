/** @fileoverview Native player-key validation and non-destructive legacy-identity preflight. */
import { luaStringLiteral } from '../emitter/LuaText.js';
import { EFFECT_JOURNAL_SCHEMAS, QUEST_EFFECT_SCHEMAS, sqlIdentifier } from './SqlSchema.js';

/** The native identifier is name-based; this is not an immutable account UUID. */
export function emitPlayerIdentity(): string {
  return `local function _playerKey(dialogObject)
  if dialogObject == nil then error("PLAYER_IDENTITY_UNAVAILABLE", 0) end
  local player = dialogObject:getEntity()
  if player == nil then error("PLAYER_IDENTITY_UNAVAILABLE", 0) end
  local name = player:getName()
  local key = player:getUniqueIdentifier()
  if type(name) ~= "string" or name == "" or type(key) ~= "string" or #key > 255 or key ~= "ENTITY_PLAYERSTATE_" .. name then
    error("PLAYER_IDENTITY_UNAVAILABLE", 0)
  end
  return key
end`;
}

/**
 * Fail closed on unclassified existing rows. No migration or ownership inference
 * occurs here: a separate backed-up reconciliation must establish their meaning.
 */
export function emitIdentityProfileGuard(customTables: string[] = [], batchReads = false): string {
  if (customTables.some(name => ['"NPC_CREATOR_IDENTITY_CONTRACT"', '"NPC_CREATOR_SCHEMA"', '"NPC_CREATOR_MIGRATIONS"'].includes(sqlIdentifier(name)))) {
    throw new Error('RESERVED_PERSISTENCE_TABLE');
  }
  const tables = [...new Set(['npc_quests', 'npc_memory', 'npc_reputation', 'npc_cooldowns', 'npc_shop_stock', 'npc_world_state', ...Object.keys(EFFECT_JOURNAL_SCHEMAS), ...Object.keys(QUEST_EFFECT_SCHEMAS), ...customTables]
    .map(name => sqlIdentifier(name).slice(1, -1)))];
  return `local function _dbTableExists(name)
  return _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM='PUBLIC' AND TABLE_NAME=?", name) > 0
end
local function _dbRequirePlayerIdentityProfile()
  local profile = "playerstate-name/v1"
${batchReads ? `  local tables = {${tables.map(luaStringLiteral).join(', ')}}
  local existing = {}
  for _, row in ipairs(_dbGetRows("SELECT TABLE_NAME FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM='PUBLIC' AND TABLE_NAME IN (${tables.map(() => '?').join(',')})", table.unpack(tables))) do existing[row[1]] = true end
  for _, name in ipairs(tables) do
    if existing[name] and _dbGet("SELECT COUNT(*) FROM PUBLIC." .. _dbIdentifier(name)) > 0 then` : `  for _, name in ipairs({${tables.map(luaStringLiteral).join(', ')}}) do
    if _dbTableExists(name) and _dbGet("SELECT COUNT(*) FROM PUBLIC." .. _dbIdentifier(name)) > 0 then`}
      error("LEGACY_PERSISTENCE_RECONCILIATION_REQUIRED: " .. name .. "; existing rows preserved; no player ownership inferred", 0)
    end
  end
  if not _dbTableExists("NPC_CREATOR_IDENTITY_CONTRACT") then
    _dbExec("CREATE CACHED TABLE IF NOT EXISTS PUBLIC.npc_creator_identity_contract (id INTEGER PRIMARY KEY, profile VARCHAR(64) NOT NULL)")
    _dbExec("MERGE INTO PUBLIC.npc_creator_identity_contract AS c USING (VALUES(CAST(? AS VARCHAR(64)))) AS v(p) ON c.id=1 WHEN NOT MATCHED THEN INSERT(id,profile) VALUES(1,v.p)", profile)
  end
${batchReads ? `  local contract = _dbGetRow("SELECT profile, (SELECT COUNT(*) FROM PUBLIC.npc_creator_identity_contract) FROM PUBLIC.npc_creator_identity_contract WHERE id=1")
  if contract == nil or contract[1] ~= profile or contract[2] ~= 1 then` : `  if _dbGet("SELECT COUNT(*) FROM PUBLIC.npc_creator_identity_contract") ~= 1 or _dbGet("SELECT profile FROM PUBLIC.npc_creator_identity_contract WHERE id=1") ~= profile then`}
    error("UNSUPPORTED_PERSISTENCE_IDENTITY_PROFILE: existing database preserved", 0)
  end
end
_dbRequirePlayerIdentityProfile()`;
}
