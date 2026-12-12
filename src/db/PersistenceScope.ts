/** @fileoverview Explicit project schemas and module keys, independent of display names. */
import { luaStringLiteral } from '../emitter/LuaText.js';

export interface PersistenceScope { projectId: string; moduleId: string }

/** Explicit storage IDs are independent of filenames, NPC labels and layout. */
export function validatePersistenceScope(value: unknown): PersistenceScope {
  if (value === null || typeof value !== 'object') throw new Error('PERSISTENCE_SCOPE_REQUIRED: Set persistent project and module IDs on the greeting.');
  const scope = value as PersistenceScope;
  for (const name of ['projectId', 'moduleId'] as const) {
    if (typeof scope[name] !== 'string' || !/^[a-z0-9][a-z0-9_]{0,47}$/.test(scope[name])) {
      throw new Error('INVALID_PERSISTENCE_SCOPE: ' + name + ' must contain 1-48 lowercase letters, digits or underscores, starting with a letter or digit.');
    }
  }
  return { projectId: scope.projectId, moduleId: scope.moduleId };
}

/** Select a versioned project schema, creating only an empty, unambiguous one. */
export function emitProjectScope(value: unknown, batchReads = false): string {
  const { projectId, moduleId } = validatePersistenceScope(value);
  return `-- NPCC_PERSISTENCE_SCOPE_V1 ${projectId} ${moduleId}
local _projectId = ${luaStringLiteral(projectId)}
local _moduleId = ${luaStringLiteral(moduleId)}
local _targetSchema = "NPC_P_" .. _projectId:upper()
if _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SCHEMAS WHERE TABLE_SCHEM=?", _targetSchema) == 0 then
  local created, failure = pcall(_dbExec, 'CREATE SCHEMA "' .. _targetSchema .. '" AUTHORIZATION DBA')
  if not created and _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_SCHEMAS WHERE TABLE_SCHEM=?", _targetSchema) == 0 then error(failure, 0) end
end
_dbSchema = _targetSchema
${batchReads ? `local _schemaMetadata = _dbGetRow("SELECT COUNT(*), COUNT(CASE WHEN TABLE_NAME='NPC_CREATOR_SCHEMA' THEN 1 END) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=?", _dbSchema)
local _schemaTables = _schemaMetadata[1]
local _hasVersion = _schemaMetadata[2] > 0` : `local _schemaTables = _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=?", _dbSchema)
local _hasVersion = _dbGet("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM=? AND TABLE_NAME='NPC_CREATOR_SCHEMA'", _dbSchema) > 0`}
if not _hasVersion and _schemaTables > 0 then error("UNVERSIONED_PROJECT_SCHEMA: existing tables preserved", 0) end
_dbExec("CREATE CACHED TABLE IF NOT EXISTS npc_creator_schema (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, project_id VARCHAR(48) NOT NULL)")
if _dbGet("SELECT COUNT(*) FROM npc_creator_schema") == 0 then
  if _schemaTables > 1 then error("UNVERSIONED_PROJECT_SCHEMA: empty version marker with existing tables", 0) end
  _dbExec("MERGE INTO npc_creator_schema AS c USING (VALUES(CAST(? AS VARCHAR(48)))) AS v(p) ON c.id=1 WHEN NOT MATCHED THEN INSERT(id,version,project_id) VALUES(1,1,v.p)", _projectId)
end
${batchReads ? `local _schemaContract = _dbGetRow("SELECT version, project_id, (SELECT COUNT(*) FROM npc_creator_schema) FROM npc_creator_schema WHERE id=1")
if _schemaContract == nil or _schemaContract[1] ~= 1 or _schemaContract[2] ~= _projectId or _schemaContract[3] ~= 1 then` : `if _dbGet("SELECT COUNT(*) FROM npc_creator_schema") ~= 1 or _dbGet("SELECT version FROM npc_creator_schema WHERE id=1") ~= 1 or _dbGet("SELECT project_id FROM npc_creator_schema WHERE id=1") ~= _projectId then`}
  error("UNSUPPORTED_PROJECT_SCHEMA: existing database preserved", 0)
end
local function _moduleKey(key)
  if type(key) ~= "string" or key == "" or #_moduleId + 1 + #key > 255 then error("INVALID_PERSISTENCE_KEY", 0) end
  return _moduleId .. ":" .. key
end`;
}
