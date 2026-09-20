/** @fileoverview Offline, backed-up HSQLDB quarantine without inferred row ownership. */
import { luaStringLiteral } from '../emitter/LuaText.js';
import { emitJdbcRuntime } from './JdbcRuntime.js';
import { sqlIdentifier } from './SqlSchema.js';

export interface LegacyMigrationOptions {
  /** Absolute HSQLDB file prefix, without .properties/.script/.data suffix. */
  databasePath: string;
  /** New absolute .tar.gz archive path; never overwritten. Reuse it on resume. */
  backupPath: string;
  mode: 'dry-run' | 'apply';
  /** Fingerprint from a fresh dry-run against this exact database and table list. */
  expectedFingerprint?: string;
  /** Only editor-owned custom tables; unrelated and native game tables are out of scope. */
  customTables?: string[];
}

function absolutePath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value === '/' || /[;\u0000-\u001f\u007f\\?#]/.test(value)
      || value.slice(1).split('/').some(part => part === '' || part === '.' || part === '..')) {
    throw new Error('INVALID_MIGRATION_PATH: use an absolute file path without URL options or traversal');
  }
  return value;
}

/**
 * Emit a standalone offline LuaJ migration, not a dialog/server startup hook.
 * Only library JARs are required. Errors exit the CLI nonzero (LuaJ otherwise
 * sometimes prints an error with status 0). The JSON report contains no row data.
 * @param options Explicit offline database, new/private backup path, mode and reviewed fingerprint.
 * @returns Lua source; generation does not access or modify a database.
 * @throws Error for unsafe paths, unsupported options, identifiers or a missing apply fingerprint.
 * @example
 * emitLegacyMigration({databasePath: '/private/copy/state', backupPath: '/private/backups/before.tar.gz', mode: 'dry-run'});
 */
export function emitLegacyMigration(options: LegacyMigrationOptions): string {
  const databasePath = absolutePath(options.databasePath), backupPath = absolutePath(options.backupPath);
  if (!backupPath.endsWith('.tar.gz')) throw new Error('INVALID_MIGRATION_BACKUP: expected a new .tar.gz archive');
  if (options.mode !== 'dry-run' && options.mode !== 'apply') throw new Error('INVALID_MIGRATION_MODE');
  if (options.mode === 'apply' && (typeof options.expectedFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(options.expectedFingerprint))) {
    throw new Error('MIGRATION_DRY_RUN_REQUIRED: supply the fingerprint from a fresh dry-run');
  }
  const custom = options.customTables ?? [];
  if (!Array.isArray(custom) || custom.length > 128) throw new Error('INVALID_MIGRATION_TABLES');
  const names = [...new Set(['npc_quests', 'npc_memory', 'npc_reputation', 'npc_cooldowns', 'npc_shop_stock', 'npc_world_state', ...custom]
    .map(name => sqlIdentifier(name).slice(1, -1)))].sort();
  if (names.some(name => name.startsWith('NPC_CREATOR_') || name.startsWith('NPC_Q0_'))) throw new Error('RESERVED_PERSISTENCE_TABLE');
  const tables = names.map((name, i) => `{source=${luaStringLiteral(name)},target="NPC_Q0_${String(i + 1).padStart(3, '0')}"}`).join(',\n  ');
  return `-- Offline legacy quarantine v1. No player/project ownership is inferred.
local System = luajava.bindClass("java.lang.System")
local connection
local ok, report = pcall(function()
local mode = ${luaStringLiteral(options.mode)}
local database = ${luaStringLiteral(databasePath)}
local backup = ${luaStringLiteral(backupPath)}
local expected = ${luaStringLiteral(options.expectedFingerprint ?? '')}
local plan = ${luaStringLiteral(names.join('\n'))}
local tables = {${tables}}
local function file(path) return luajava.newInstance("java.io.File", path) end
database, backup = file(database):getCanonicalPath(), file(backup):getCanonicalPath()
if not file(database .. ".properties"):isFile() then error("MIGRATION_DATABASE_NOT_FOUND", 0) end
if file(database .. ".lck"):exists() then error("MIGRATION_OFFLINE_REQUIRED: stop the database owner; do not delete its lock", 0) end
if not file(backup):getParentFile():isDirectory() then error("MIGRATION_BACKUP_PARENT_MISSING", 0) end
local Files = luajava.bindClass("java.nio.file.Files")
local Permission = luajava.bindClass("java.nio.file.attribute.PosixFilePermission")
local permissions = Files:getPosixFilePermissions(file(backup):getParentFile():toPath(), {})
for _, permission in ipairs({Permission.GROUP_READ, Permission.GROUP_WRITE, Permission.GROUP_EXECUTE, Permission.OTHERS_READ, Permission.OTHERS_WRITE, Permission.OTHERS_EXECUTE}) do
  if permissions:contains(permission) then error("MIGRATION_PRIVATE_BACKUP_DIRECTORY_REQUIRED: use mode 0700", 0) end
end
local MessageDigest = luajava.bindClass("java.security.MessageDigest")
local OutputStream = luajava.bindClass("java.io.OutputStream")
local function hex(bytes)
  local parts = {}
  for i = 1, #bytes do parts[i] = string.format("%02x", string.byte(bytes, i)) end
  return table.concat(parts)
end
local function textDigest(text)
  return hex(MessageDigest:getInstance("SHA-256"):digest(text))
end
local function streamDigest(path, compressed)
  local input = luajava.newInstance("java.io.FileInputStream", path)
  local resultOk, value = pcall(function()
    if compressed then input = luajava.newInstance("java.util.zip.GZIPInputStream", input) end
    local digest = MessageDigest:getInstance("SHA-256")
    input = luajava.newInstance("java.security.DigestInputStream", input, digest)
    local size = input:transferTo(OutputStream:nullOutputStream())
    if compressed and size == 0 then error("MIGRATION_EMPTY_BACKUP", 0) end
    return hex(digest:digest())
  end)
  local closed, closeFailure = pcall(function() input:close() end)
  if not resultOk then
    if not closed then value = tostring(value) .. "; stream cleanup: " .. tostring(closeFailure) end
    error(value, 0)
  end
  if not closed then error(closeFailure, 0) end
  return value
end
local function archiveDigest()
  if not file(backup):isFile() then error("MIGRATION_BACKUP_MISSING", 0) end
  streamDigest(backup, true) -- Read through gzip CRC before accepting an archive.
  return streamDigest(backup, false)
end
local parts = {"legacy-quarantine/v1", database, backup, plan}
for _, suffix in ipairs({".properties", ".script", ".data", ".backup", ".log", ".lobs"}) do
  local path = database .. suffix
  if file(path):getCanonicalPath() ~= path then error("MIGRATION_SYMLINK_COMPONENT", 0) end
  parts[#parts + 1] = suffix .. ":" .. (file(path):exists() and streamDigest(path, false) or "absent")
end
local fingerprint = textDigest(table.concat(parts, "\\n"))
if mode == "apply" and expected ~= fingerprint then error("MIGRATION_STALE_DRY_RUN", 0) end
luajava.bindClass("org.hsqldb.jdbc.JDBCDriver")
local DriverManager = luajava.bindClass("java.sql.DriverManager")
local url = "jdbc:hsqldb:file:" .. database .. ";ifexists=true;shutdown=true;hsqldb.write_delay=false"
if mode == "dry-run" then url = url .. ";readonly=true;files_readonly=true" end
connection = DriverManager:getConnection(url, "SA", "") -- Hold the file lock for the entire operation.
${emitJdbcRuntime('DriverManager:getConnection(url, "SA", "")', '"PUBLIC"')}
local function exists(name)
  local kind = _dbGet("SELECT TABLE_TYPE FROM INFORMATION_SCHEMA.SYSTEM_TABLES WHERE TABLE_SCHEM='PUBLIC' AND TABLE_NAME=?", name)
  if kind ~= nil and kind ~= "TABLE" then error("MIGRATION_UNSUPPORTED_OBJECT: " .. name, 0) end
  return kind ~= nil
end
local journal = exists("NPC_CREATOR_MIGRATIONS")
local status, backupSha, counts = "new", "", {}
if journal then
  local rows = _dbGet("SELECT COUNT(*) FROM PUBLIC.npc_creator_migrations")
  if rows > 0 then
    if rows ~= 1 or _dbGet("SELECT version FROM PUBLIC.npc_creator_migrations WHERE id=1") ~= 1
      or _dbGet("SELECT plan FROM PUBLIC.npc_creator_migrations WHERE id=1") ~= plan
      or _dbGet("SELECT backup_path FROM PUBLIC.npc_creator_migrations WHERE id=1") ~= backup then error("MIGRATION_JOURNAL_MISMATCH", 0) end
    status = _dbGet("SELECT status FROM PUBLIC.npc_creator_migrations WHERE id=1")
    if status ~= "prepared" and status ~= "complete" then error("MIGRATION_JOURNAL_MISMATCH", 0) end
    backupSha = archiveDigest()
    if backupSha ~= _dbGet("SELECT backup_sha256 FROM PUBLIC.npc_creator_migrations WHERE id=1") then error("MIGRATION_BACKUP_CHANGED", 0) end
    local stored = _dbGet("SELECT row_counts FROM PUBLIC.npc_creator_migrations WHERE id=1")
    for value in string.gmatch(stored, "[^,]+") do
      local n = tonumber(value)
      if n == nil or n < -1 or n > 9007199254740991 or n ~= math.floor(n) then error("MIGRATION_JOURNAL_MISMATCH", 0) end
      counts[#counts + 1] = n
    end
    if #counts ~= #tables or table.concat(counts, ",") ~= stored then error("MIGRATION_JOURNAL_MISMATCH", 0) end
  end
end
if status == "new" and file(backup):exists() then error("MIGRATION_BACKUP_ALREADY_EXISTS: choose a new archive; existing file preserved", 0) end
for i, item in ipairs(tables) do
  local source, target = exists(item.source), exists(item.target)
  if status == "new" then
    if target then error("MIGRATION_TARGET_CONFLICT: " .. item.target, 0) end
    counts[i] = source and _dbGet("SELECT COUNT(*) FROM PUBLIC." .. _dbIdentifier(item.source)) or -1
  else
    if (counts[i] == -1 and (source or target)) or (counts[i] >= 0 and source == target)
      or (status == "complete" and source) then error("MIGRATION_TARGET_CONFLICT: " .. item.source, 0) end
    if counts[i] >= 0 then
      local current = source and item.source or item.target
      if _dbGet("SELECT COUNT(*) FROM PUBLIC." .. _dbIdentifier(current)) ~= counts[i] then error("MIGRATION_ROWS_CHANGED: " .. current, 0) end
    end
  end
  item.rows, item.pending = counts[i], source
end
if mode == "apply" then
  if status == "new" then
    _dbExec("BACKUP DATABASE TO '" .. backup:gsub("'", "''") .. "' BLOCKING")
    backupSha = archiveDigest()
    -- MIGRATION_STEP: after-backup
    _dbExec("CREATE CACHED TABLE IF NOT EXISTS PUBLIC.npc_creator_migrations (id INTEGER PRIMARY KEY,version INTEGER NOT NULL,plan LONGVARCHAR NOT NULL,row_counts LONGVARCHAR NOT NULL,backup_path LONGVARCHAR NOT NULL,backup_sha256 VARCHAR(64) NOT NULL,status VARCHAR(16) NOT NULL)")
    -- MIGRATION_STEP: after-journal-ddl
    _dbExec("INSERT INTO PUBLIC.npc_creator_migrations VALUES(1,1,?,?,?,?,?)", plan, table.concat(counts, ","), backup, backupSha, "prepared")
    _dbExec("CHECKPOINT") -- The journal must survive a hard stop before any rename.
    status = "prepared"
    -- MIGRATION_STEP: after-journal
  end
  for _, item in ipairs(tables) do
    if item.pending then
      -- MIGRATION_STEP: before-rename
      _dbExec("ALTER TABLE PUBLIC." .. _dbIdentifier(item.source) .. " RENAME TO " .. _dbIdentifier(item.target))
      -- MIGRATION_STEP: after-rename
      item.pending = false
    end
  end
  -- MIGRATION_STEP: before-complete
  _dbExec("UPDATE PUBLIC.npc_creator_migrations SET status='complete' WHERE id=1")
  _dbExec("CHECKPOINT")
  status = "complete"
end
local function json(value)
  return '"' .. value:gsub('[%z\\1-\\31\\\\"]', function(c) return string.format('\\\\u%04x', string.byte(c)) end) .. '"'
end
local records = {}
for i, item in ipairs(tables) do
  records[i] = '{"source":' .. json(item.source) .. ',"quarantine":' .. json(item.target) .. ',"rows":' .. item.rows .. ',"pending":' .. tostring(item.pending) .. '}'
end
return '{"version":1,"mode":' .. json(mode) .. ',"status":' .. json(status) .. ',"fingerprint":' .. json(fingerprint)
  .. ',"backup":' .. json(backup) .. ',"backupSha256":' .. json(backupSha) .. ',"ownership":"UNRESOLVED","tables":[' .. table.concat(records, ',') .. ']}'
end)
if connection ~= nil then
  local closed, failure = pcall(function() connection:close() end)
  if not closed then ok, report = false, tostring(report) .. "; migration connection cleanup: " .. tostring(failure) end
end
if not ok then io.stderr:write("NPCC_MIGRATION_FAILED: " .. tostring(report) .. "\\n"); System:exit(1) end
print("NPCC_MIGRATION_REPORT " .. report)
print("NPCC_MIGRATION_COMPLETE")
`;
}
