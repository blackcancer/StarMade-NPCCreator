/** Offline migration qualification: installed library JARs, never a live world. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { emitLegacyMigration, type LegacyMigrationOptions } from '../../src/db/LegacyMigration.js';
import { luaStringLiteral } from '../../src/emitter/LuaText.js';

const libraries = '/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/hsqldb.jar';

/** Every fixture directory and database is created by this function. */
export function qualifyLegacyMigration(reports: string): void {
  const scratch = mkdtempSync('/tmp/npccreator-migration-test-');
  const logs = join(reports, 'migration'); mkdirSync(logs, { recursive: true });
  let sequence = 0;
  function run(source: string, status: number) {
    const result = spawnSync('java', ['--add-opens=java.base/java.security=ALL-UNNAMED', '-cp', libraries, 'lua', '-e', source], { encoding: 'utf8', timeout: 30000, maxBuffer: 1024 * 1024 });
    writeFileSync(join(logs, String(++sequence) + '.lua'), source);
    writeFileSync(join(logs, String(sequence) + '.stdout'), result.stdout);
    writeFileSync(join(logs, String(sequence) + '.stderr'), result.stderr);
    assert.equal(result.error, undefined);
    assert.equal(result.status, status, result.stdout + result.stderr);
    return result;
  }
  function sql(database: string, commands: string[], assertions: string) {
    const source = `local System=luajava.bindClass("java.lang.System")
local ok,failure=pcall(function()
luajava.bindClass("org.hsqldb.jdbc.JDBCDriver")
local c=luajava.bindClass("java.sql.DriverManager"):getConnection(${luaStringLiteral('jdbc:hsqldb:file:' + database + ';shutdown=true')},"SA","")
local s=c:createStatement()
${commands.map(command => 's:executeUpdate(' + luaStringLiteral(command) + ')').join('\n')}
${assertions}
s:close();c:close()
end)
if not ok then print(tostring(failure));System:exit(1) end
print("MIGRATION_FIXTURE_SQL_COMPLETE")`;
    assert.match(run(source, 0).stdout, /MIGRATION_FIXTURE_SQL_COMPLETE/);
  }
  function fixture(name: string): LegacyMigrationOptions {
    const directory = join(scratch, name); mkdirSync(directory, { mode: 0o700 });
    const options: LegacyMigrationOptions = { databasePath: join(directory, 'state'), backupPath: join(directory, "before's é.tar.gz"), mode: 'dry-run', customTables: ['custom', 'custom_lob', 'x'.repeat(128)] };
    sql(options.databasePath, [
      'CREATE CACHED TABLE npc_quests (player VARCHAR(255), step INTEGER, flag BOOLEAN, note LONGVARCHAR)',
      "INSERT INTO npc_quests VALUES('ambiguous NPC',42,FALSE,NULL)",
      "INSERT INTO npc_quests VALUES('ambiguous NPC',0,TRUE,'é, ''quote')",
      'CREATE CACHED TABLE npc_memory (n INTEGER)', 'INSERT INTO npc_memory VALUES(7)',
      'CREATE TABLE custom (n INTEGER)', 'INSERT INTO custom VALUES(5)',
      'CREATE CACHED TABLE custom_lob (payload CLOB)', "INSERT INTO custom_lob VALUES(CAST('preserved é' AS CLOB))",
      'CREATE TABLE ' + 'x'.repeat(128) + ' (n INTEGER)',
      'CREATE SCHEMA NPC_P_KEEP AUTHORIZATION DBA', 'CREATE TABLE NPC_P_KEEP.progress (n INTEGER)', 'INSERT INTO NPC_P_KEEP.progress VALUES(99)',
    ], '');
    return options;
  }
  function report(options: LegacyMigrationOptions) {
    const result = run(emitLegacyMigration(options), 0);
    assert.match(result.stdout, /NPCC_MIGRATION_COMPLETE/);
    const match = /^NPCC_MIGRATION_REPORT (.+)$/m.exec(result.stdout);
    assert.notEqual(match, null);
    return JSON.parse(match![1]);
  }
  function fail(options: LegacyMigrationOptions, diagnostic: RegExp) {
    const result = run(emitLegacyMigration(options), 1);
    assert.match(result.stderr, diagnostic); assert.doesNotMatch(result.stdout, /NPCC_MIGRATION_COMPLETE/);
  }
  function applyOptions(options: LegacyMigrationOptions): LegacyMigrationOptions {
    return { ...options, mode: 'apply', expectedFingerprint: report({ ...options, mode: 'dry-run' }).fingerprint };
  }
  function snapshot(options: LegacyMigrationOptions) {
    const directory = join(options.databasePath, '..');
    return readdirSync(directory).sort().map(name => ({ name, sha: createHash('sha256').update(readFileSync(join(directory, name))).digest('hex'), mtime: statSync(join(directory, name)).mtimeMs }));
  }
  function verifyRows(options: LegacyMigrationOptions, records: any[]) {
    const quest = records.find(row => row.source === 'NPC_QUESTS').quarantine;
    const memory = records.find(row => row.source === 'NPC_MEMORY').quarantine;
    const custom = records.find(row => row.source === 'CUSTOM').quarantine;
    const lob = records.find(row => row.source === 'CUSTOM_LOB').quarantine;
    sql(options.databasePath, [], `local r=s:executeQuery('SELECT player,step,flag,note FROM PUBLIC.${quest} ORDER BY step DESC')
assert(r:next() and r:getString(1)=="ambiguous NPC" and r:getInt(2)==42 and not r:getBoolean(3) and r:getString(4)==nil)
assert(r:next() and r:getInt(2)==0 and r:getBoolean(3) and r:getString(4)=="é, 'quote");assert(not r:next());r:close()
r=s:executeQuery('SELECT payload FROM PUBLIC.${lob}');assert(r:next() and r:getString(1)=="preserved é");r:close()
for _,spec in ipairs({{"PUBLIC.${memory}",7},{"PUBLIC.${custom}",5},{"NPC_P_KEEP.progress",99}}) do
  r=s:executeQuery("SELECT n FROM "..spec[1]);assert(r:next() and r:getInt(1)==spec[2]);r:close()
end`);
  }

  try {
    const normal = fixture('normal');
    const initial = snapshot(normal), dry = report(normal);
    assert.deepEqual(snapshot(normal), initial, 'dry-run must preserve names, bytes and modification times');
    const digestParts = ['legacy-quarantine/v1', normal.databasePath, normal.backupPath, dry.tables.map(row => row.source).join('\n')];
    for (const suffix of ['.properties', '.script', '.data', '.backup', '.log', '.lobs']) {
      const present = initial.find(entry => entry.name === 'state' + suffix);
      digestParts.push(suffix + ':' + (present ? present.sha : 'absent'));
    }
    assert.equal(dry.fingerprint, createHash('sha256').update(digestParts.join('\n')).digest('hex'), 'native SHA-256 and UTF-8 composition must match the independent Node implementation');
    assert.equal(dry.version, 1); assert.equal(dry.ownership, 'UNRESOLVED'); assert.equal(dry.status, 'new');
    assert.equal(report(normal).fingerprint, dry.fingerprint);
    assert.equal(dry.tables.find(row => row.source === 'NPC_QUESTS').rows, 2);
    assert.equal(dry.tables.find(row => row.source === 'NPC_COOLDOWNS').rows, -1);
    assert.equal(dry.tables.find(row => row.source === 'X'.repeat(128)).rows, 0);
    fail({ ...normal, mode: 'apply', expectedFingerprint: '0'.repeat(64) }, /MIGRATION_STALE_DRY_RUN/);
    const fresh = applyOptions(normal);
    sql(normal.databasePath, ["UPDATE custom SET n=6"], '');
    fail(fresh, /MIGRATION_STALE_DRY_RUN/);
    sql(normal.databasePath, ["UPDATE custom SET n=5"], '');
    const done = report(applyOptions(normal));
    assert.equal(done.status, 'complete'); assert.ok(done.tables.every(row => row.pending === false));
    const archive = readFileSync(normal.backupPath);
    assert.equal(done.backupSha256, createHash('sha256').update(archive).digest('hex'));
    verifyRows(normal, done.tables);
    assert.equal(report(applyOptions(normal)).status, 'complete');
    assert.deepEqual(readFileSync(normal.backupPath), archive, 'idempotent apply cannot replace the backup');
    verifyRows(normal, done.tables);
    const list = spawnSync('tar', ['-tzf', normal.backupPath], { encoding: 'utf8' }); assert.equal(list.status, 0, list.stderr);
    for (const entry of list.stdout.trim().split('\n')) assert.match(entry, /^state\.(?:properties|script|data|backup|log|lobs)$/);
    const restored = join(scratch, 'restored'); mkdirSync(restored);
    const unpacked = spawnSync('tar', ['-xzf', normal.backupPath, '-C', restored], { encoding: 'utf8' }); assert.equal(unpacked.status, 0, unpacked.stderr);
    verifyRows({ ...normal, databasePath: join(restored, 'state') }, done.tables.map(row => ({ ...row, quarantine: row.source })));

    writeFileSync(normal.backupPath, gzipSync(Buffer.from('valid gzip but different archive')));
    fail(normal, /MIGRATION_BACKUP_CHANGED/);
    writeFileSync(normal.backupPath, Buffer.from('broken gzip')); fail(normal, /GZIP/);
    writeFileSync(normal.backupPath, gzipSync(Buffer.alloc(0))); fail(normal, /MIGRATION_EMPTY_BACKUP/);
    writeFileSync(normal.backupPath, archive);
    renameSync(normal.backupPath, normal.backupPath + '.saved'); fail(normal, /MIGRATION_BACKUP_MISSING/); renameSync(normal.backupPath + '.saved', normal.backupPath);
    fail({ ...normal, customTables: ['different'] }, /MIGRATION_JOURNAL_MISMATCH/);
    fail({ ...normal, backupPath: join(scratch, 'different.tar.gz') }, /MIGRATION_JOURNAL_MISMATCH/);
    for (const change of ["version=2", "status='unknown'", "row_counts='x'", "row_counts='-2'", "row_counts='1.5'", "row_counts='9007199254740992'", "row_counts='1'", "row_counts=row_counts||','", "id=2"]) {
      const original = report(normal);
      sql(normal.databasePath, ["UPDATE npc_creator_migrations SET " + change], '');
      fail(normal, /MIGRATION_JOURNAL_MISMATCH/);
      const counts = original.tables.map(row => row.rows).join(',');
      sql(normal.databasePath, [`UPDATE npc_creator_migrations SET id=1,version=1,status='complete',row_counts='${counts}'`], '');
    }
    sql(normal.databasePath, ['INSERT INTO npc_creator_migrations SELECT 2,version,plan,row_counts,backup_path,backup_sha256,status FROM npc_creator_migrations'], '');
    fail(normal, /MIGRATION_JOURNAL_MISMATCH/);
    sql(normal.databasePath, ['DELETE FROM npc_creator_migrations WHERE id=2'], '');
    const questTarget = done.tables.find(row => row.source === 'NPC_QUESTS').quarantine;
    sql(normal.databasePath, [`INSERT INTO ${questTarget} VALUES('new',1,TRUE,NULL)`], ''); fail(normal, /MIGRATION_ROWS_CHANGED/);
    sql(normal.databasePath, [`DELETE FROM ${questTarget} WHERE player='new'`, 'CREATE TABLE npc_quests (n INTEGER)'], ''); fail(normal, /MIGRATION_TARGET_CONFLICT/);

    for (const marker of ['after-backup', 'after-journal-ddl', 'after-journal', 'before-rename', 'after-rename', 'before-complete']) {
      let options = fixture(marker);
      const source = emitLegacyMigration(applyOptions(options));
      const needle = '-- MIGRATION_STEP: ' + marker + '\n'; assert.ok(source.includes(needle));
      assert.match(run(source.replace(needle, 'error("INTERRUPTED_' + marker + '",0)\n'), 1).stderr, /INTERRUPTED_/);
      if (marker === 'after-backup' || marker === 'after-journal-ddl') {
        fail(options, /MIGRATION_BACKUP_ALREADY_EXISTS/);
        options = { ...options, backupPath: join(scratch, marker, 'retry.tar.gz') };
      } else assert.equal(report(options).status, 'prepared');
      const resumed = report(applyOptions(options)); assert.equal(resumed.status, 'complete'); verifyRows(options, resumed.tables);
    }
    for (const marker of ['after-journal', 'after-rename']) {
      const options = fixture('hard-' + marker);
      const source = emitLegacyMigration(applyOptions(options));
      const needle = '-- MIGRATION_STEP: ' + marker + '\n'; assert.ok(source.includes(needle));
      assert.doesNotMatch(run(source.replace(needle, 'luajava.bindClass("java.lang.Runtime"):getRuntime():halt(23)\n'), 23).stdout, /NPCC_MIGRATION_COMPLETE/);
      // The halted fixture JVM is confirmed terminal above. Preserve its stale
      // lock, then let HSQLDB perform ordinary recovery on this owned test copy.
      fail(options, /MIGRATION_OFFLINE_REQUIRED/);
      renameSync(options.databasePath + '.lck', options.databasePath + '.lck.crash');
      sql(options.databasePath, [], '');
      assert.equal(report(options).status, 'prepared');
      const resumed = report(applyOptions(options)); assert.equal(resumed.status, 'complete'); verifyRows(options, resumed.tables);
    }
    const conflict = fixture('conflict');
    sql(conflict.databasePath, ['CREATE TABLE NPC_Q0_001 (n INTEGER)'], '');
    fail(conflict, /MIGRATION_TARGET_CONFLICT/);
    assert.equal(readdirSync(join(scratch, 'conflict')).some(name => name.endsWith('.tar.gz')), false);
    const view = fixture('view'); sql(view.databasePath, ['CREATE VIEW npc_cooldowns AS SELECT n FROM custom'], ''); fail(view, /MIGRATION_UNSUPPORTED_OBJECT/);
    const lock = fixture('lock'); writeFileSync(lock.databasePath + '.lck', 'injected active lock'); fail(lock, /MIGRATION_OFFLINE_REQUIRED/);
    const link = fixture('symlink'); renameSync(link.databasePath + '.data', link.databasePath + '.data.saved'); symlinkSync(link.databasePath + '.data.saved', link.databasePath + '.data');
    fail(link, /MIGRATION_SYMLINK_COMPONENT/);
    fail({ ...normal, databasePath: join(scratch, 'absent') }, /MIGRATION_DATABASE_NOT_FOUND/);
    fail({ ...normal, backupPath: join(scratch, 'absent', 'before.tar.gz') }, /MIGRATION_BACKUP_PARENT_MISSING/);
    const publicBackup = join(scratch, 'public-backups'); mkdirSync(publicBackup);
    // Exercise the refusal even when the runner uses umask 077. The parent stays private.
    chmodSync(publicBackup, 0o755);
    assert.equal(statSync(publicBackup).mode & 0o777, 0o755);
    fail({ ...normal, backupPath: join(publicBackup, 'before.tar.gz') }, /MIGRATION_PRIVATE_BACKUP_DIRECTORY_REQUIRED/);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
