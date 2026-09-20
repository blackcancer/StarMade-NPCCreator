import assert from 'node:assert/strict';
import { emitLegacyMigration, type LegacyMigrationOptions } from '../src/index.js';

describe('Offline legacy migration authoring contract', () => {
  const options: LegacyMigrationOptions = { databasePath: '/isolated/state', backupPath: '/isolated/before.tar.gz', mode: 'dry-run' };
  it('requires explicit paths and never permits JDBC options or traversal in a path', () => {
    for (const field of ['databasePath', 'backupPath']) for (const value of [undefined, 7, '', '/', 'relative', '/a/../b', '/a/./b', '/a//b', '/a/', '/a;readonly=false', '/a\0b', '/a\\b', '/a?b', '/a#b']) {
      assert.throws(() => emitLegacyMigration({ ...options, [field]: value }), /INVALID_MIGRATION_PATH/);
    }
    assert.throws(() => emitLegacyMigration({ ...options, backupPath: '/isolated/archive.tar' }), /INVALID_MIGRATION_BACKUP/);
    assert.throws(() => emitLegacyMigration({ ...options, mode: 'automatic' } as any), /INVALID_MIGRATION_MODE/);
  });
  it('requires a reviewed fresh fingerprint for apply and validates explicit custom tables', () => {
    for (const expectedFingerprint of [undefined, '', 'A'.repeat(64), '0'.repeat(63), 7]) {
      assert.throws(() => emitLegacyMigration({ ...options, mode: 'apply', expectedFingerprint } as any), /MIGRATION_DRY_RUN_REQUIRED/);
    }
    for (const customTables of [7, {}, Array(129).fill('t')]) assert.throws(() => emitLegacyMigration({ ...options, customTables } as any), /INVALID_MIGRATION_TABLES/);
    for (const name of ['a.b', 'x;DROP', '']) assert.throws(() => emitLegacyMigration({ ...options, customTables: [name] }), /INVALID_SQL_IDENTIFIER/);
    for (const name of ['npc_creator_migrations', 'npc_q0_001']) assert.throws(() => emitLegacyMigration({ ...options, customTables: [name] }), /RESERVED_PERSISTENCE_TABLE/);
    const script = emitLegacyMigration({ ...options, mode: 'apply', expectedFingerprint: 'a'.repeat(64), customTables: ['custom', 'CUSTOM', 'npc_quests'] });
    assert.match(script, /MIGRATION_STALE_DRY_RUN/);
    assert.match(script, /System:exit\(1\)/);
    assert.match(script, /NPCC_MIGRATION_REPORT/);
    assert.doesNotMatch(script, /DROP TABLE|DELETE FROM|ENTITY_PLAYERSTATE_/);
    assert.equal(script.match(/source="CUSTOM"/g)!.length, 1);
    assert.match(emitLegacyMigration(options), /readonly=true;files_readonly=true/);
  });
});
