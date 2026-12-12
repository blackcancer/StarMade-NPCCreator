/** @fileoverview Shared installed HSQLDB profile for the visual editor and API. */
import { emitJdbcRuntime } from './JdbcRuntime.js';
import { emitPlayerIdentity, emitIdentityProfileGuard } from './PersistenceIdentity.js';
import { emitProjectScope, type PersistenceScope } from './PersistenceScope.js';

/** Emit world-bound, identity-checked and project-versioned operation-scoped JDBC. */
export function emitHsqlConnection(scope: PersistenceScope, customTables: string[], batchReads = false): string[] {
  const lines: string[] = [];
  const scopeSource = emitProjectScope(scope, batchReads);
  lines.push('-- HSQLDB persistent state (world-aware, auto-creates DB and tables)');
  lines.push('local _ServerConfig  = luajava.bindClass("org.schema.game.server.data.ServerConfig")');
  lines.push('local _worldName     = tostring(_ServerConfig.WORLD:getCurrentState()):lower()');
  lines.push('if not _worldName:match("^[a-z0-9_-]+$") or _worldName == "unset" then error("INVALID_DATABASE_WORLD", 0) end');
  lines.push('local _npcDbUrl      = "jdbc:hsqldb:file:./server-database/" .. _worldName .. "/npc_data/npc_state;shutdown=false;hsqldb.write_delay=false"');
  lines.push('luajava.bindClass("org.hsqldb.jdbc.JDBCDriver")');
  lines.push('local _DriverManager = luajava.bindClass("java.sql.DriverManager")');
  lines.push('local _dbSchema = "PUBLIC"');
  lines.push(emitJdbcRuntime('_DriverManager:getConnection(_npcDbUrl, "SA", "")', '_dbSchema', batchReads));
  lines.push(emitPlayerIdentity());
  lines.push(emitIdentityProfileGuard(customTables, batchReads));
  lines.push(scopeSource);
  lines.push('');
  return lines;
}

/** Atomic generic mutations shared by both authoring adapters. */
export const HSQL_STORAGE_HELPERS: readonly string[] = [
  'local function _dbUpsert(t, kc, kv, col, val)',
  '  t, kc, col = _dbIdentifier(t), _dbIdentifier(kc), _dbIdentifier(col)',
  '  _dbExec("MERGE INTO "..t.." AS tgt USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS LONGVARCHAR))) AS src(k,v) ON tgt."..kc.."=src.k WHEN MATCHED THEN UPDATE SET "..col.."=src.v WHEN NOT MATCHED THEN INSERT ("..kc..","..col..") VALUES(src.k,src.v)", kv, val)',
  'end',
  'local function _dbIncrement(t, kc, kv, col, n)',
  '  n = n or 1',
  '  t, kc, col = _dbIdentifier(t), _dbIdentifier(kc), _dbIdentifier(col)',
  '  _dbExec("MERGE INTO "..t.." AS tgt USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS DOUBLE))) AS src(k,v) ON tgt."..kc.."=src.k WHEN MATCHED THEN UPDATE SET "..col.."=COALESCE(tgt."..col..",0)+src.v WHEN NOT MATCHED THEN INSERT ("..kc..","..col..") VALUES(src.k,src.v)", kv, n)',
  'end',
];
