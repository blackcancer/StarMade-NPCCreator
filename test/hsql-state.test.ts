/** @fileoverview HSQLDB-only API contracts; runtime effects are qualified separately. */
import assert from 'node:assert/strict';
import { HsqlState, SqliteState } from '../src/index.js';
import { luaStringLiteral } from '../src/emitter/LuaText.js';

describe('HSQLDB-only API provider', () => {
  const table = () => new HsqlState({ projectId: 'demo', moduleId: 'npc' }).defineTable('state', {
    player: 'VARCHAR(255) NOT NULL PRIMARY KEY', value: 'INTEGER DEFAULT 0', note: 'TEXT', enabled: 'BOOLEAN',
  });

  it('rejects the removed SQLite constructor instead of reinterpreting its database path', () => {
    assert.throws(() => new SqliteState({ dbPath: './existing.sqlite' }), /SQLITE_PROVIDER_REMOVED/);
    assert.throws(() => new SqliteState(), /SQLITE_PROVIDER_REMOVED/);
  });

  it('uses the active world, explicit copied scope and the installed HSQLDB runtime', () => {
    const options = { projectId: 'original', moduleId: 'npc' };
    const db = new HsqlState(options);
    options.projectId = 'changed';
    const source = db.emitInit();
    assert.ok(source.includes('org.hsqldb.jdbc.JDBCDriver'));
    assert.ok(source.includes('jdbc:hsqldb:file:./server-database/'));
    assert.ok(source.includes('_ServerConfig.WORLD:getCurrentState()'));
    assert.ok(source.includes('INVALID_DATABASE_WORLD'));
    assert.ok(source.includes('NPCC_PERSISTENCE_SCOPE_V1 original npc'));
    assert.ok(source.includes('resources[#resources + 1] = connection'));
    assert.ok(source.includes('resources[i]:close()'));
    assert.ok(source.includes('select("#", ...)'));
    assert.ok(source.includes('LEGACY_PERSISTENCE_RECONCILIATION_REQUIRED'));
    assert.ok(!/jdbc:sqlite|org\.sqlite|ON CONFLICT/.test(source));
  });

  it('requires scope and rejects legacy path/driver settings or invalid receiver names', () => {
    for (const options of [null, {}, { projectId: 'bad/path', moduleId: 'npc' }, { projectId: 'demo', moduleId: '' }]) {
      assert.throws(() => new HsqlState(options as any), /PERSISTENCE_SCOPE/);
    }
    for (const option of ['dbPath', 'driverClass', 'connVar']) {
      assert.throws(() => new HsqlState({ projectId: 'demo', moduleId: 'npc', [option]: 'obsolete' }), /HSQLDB_UNSUPPORTED_OPTION/);
    }
    assert.equal(table().playerKey(), '_playerKey(dialogObject)');
    assert.equal(table().playerKey('actor'), '_playerKey(actor)');
    assert.throws(() => table().playerKey('actor;bad()'), /identifier/i);
  });

  it('snapshots validated schemas and quotes reserved SQL names and literal defaults', () => {
    const schema = { player: 'VARCHAR(255) NOT NULL PRIMARY KEY', order: "TEXT DEFAULT 'it''s ]], safe'" };
    const db = new HsqlState({ projectId: 'demo', moduleId: 'npc' }).defineTable('select', schema);
    schema.order = 'TEXT; DROP TABLE select';
    const source = db.emitInit();
    assert.ok(source.includes(luaStringLiteral('CREATE CACHED TABLE IF NOT EXISTS "SELECT" ("PLAYER" VARCHAR(255) NOT NULL PRIMARY KEY, "ORDER" LONGVARCHAR DEFAULT \'it\'\'s ]], safe\')')));
    assert.throws(() => db.defineTable('SELECT', { value: 'INTEGER' }), /DUPLICATE_HSQLDB_TABLE/);
    for (const name of ['npc_quests', 'npc_creator_schema', 'npc_creator_identity_contract', 'npc_creator_migrations']) {
      assert.throws(() => db.defineTable(name, {}), /RESERVED_PERSISTENCE_TABLE/);
    }
    for (const name of ['a.b', 'a"b', 'a;drop', 'x'.repeat(129)]) assert.throws(() => db.defineTable(name, {}), /INVALID_SQL_IDENTIFIER/);
    for (const schema of [null, 'TEXT', [], {}, { value: 'TEXT; DROP TABLE other' },
      { value: 'TEXT', VALUE: 'TEXT' }, { 'value-x': 'TEXT' }, { value: null }]) {
      assert.throws(() => new HsqlState({ projectId: 'demo', moduleId: 'npc' }).defineTable('invalid', schema as any), /SQL/);
    }
  });

  it('emits lazy nil-only defaults and exact bound writes with safe integer increments', () => {
    const db = table();
    const read = db.exprGet('state', 'enabled', db.playerKey(), 'fallback()');
    assert.ok(read.includes('if _value == nil then return _fallback() end return _value'));
    assert.ok(read.includes(luaStringLiteral('SELECT "ENABLED" FROM "STATE" WHERE "PLAYER" = ?')));
    assert.ok(read.endsWith('function() return (fallback()) end)'));
    assert.ok(db.exprGet('state', 'value', 'player').endsWith('function() return (nil) end)'));
    assert.deepEqual(db.linesSet('state', 'note', 'nil', 'player'), ['_dbUpsert("STATE", "PLAYER", player, "NOTE", nil)']);
    assert.deepEqual(db.linesIncrement('state', 'value', 'player'), ['_dbIncrement("STATE", "PLAYER", player, "VALUE", 1)']);
    assert.deepEqual(db.linesIncrement('state', 'value', 'player', 0), ['_dbIncrement("STATE", "PLAYER", player, "VALUE", 0)']);
    assert.match(db.linesIncrement('state', 'value', 'player', -2)[0], /, -2\)$/);
    for (const amount of [NaN, Infinity, -Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => db.linesIncrement('state', 'value', 'player', amount), /INVALID_HSQLDB_INCREMENT/);
    }
    for (const [t, c] of [['missing', 'value'], ['state', 'missing'], ['state;bad', 'value'], ['state', 'value;bad']]) {
      assert.throws(() => db.exprGet(t, c, 'player'), /SQL/);
      assert.throws(() => db.linesSet(t, c, '0', 'player'), /SQL/);
    }
  });

  it('requires an explicit unique player key for writes without rewriting keys or old rows', () => {
    const db = new HsqlState({ projectId: 'demo', moduleId: 'npc' }).defineTable('legacy', { player: "TEXT DEFAULT 'UNIQUE'", value: 'INTEGER' });
    assert.match(db.exprGet('legacy', 'value', 'player'), /SELECT/);
    assert.throws(() => db.linesSet('legacy', 'value', '1', 'player'), /HSQLDB_UNIQUE_PLAYER_REQUIRED/);
    assert.throws(() => table().linesSet('state', 'player', '"new"', 'player'), /HSQLDB_KEY_UPDATE_UNSUPPORTED/);
    const unique = new HsqlState({ projectId: 'demo', moduleId: 'npc' }).defineTable('state', { player: 'VARCHAR(255) UNIQUE NOT NULL', value: 'INTEGER' });
    assert.match(unique.linesSet('state', 'value', '1', 'player')[0], /_dbUpsert/);
    assert.throws(() => new HsqlState({ projectId: 'demo', moduleId: 'npc' }).defineTable('no_player', { value: 'INTEGER' }).exprGet('no_player', 'value', 'player'), /HSQLDB_PLAYER_COLUMN_REQUIRED/);
  });

  it('encodes compatibility read/set values without claiming atomic game rewards', () => {
    const value = '"\nreturn 99\n--', body = table().bodyCheckAndSet('state', 'note', value, 'player');
    assert.ok(body[1].includes(luaStringLiteral(value)));
    assert.ok(body[2].includes(luaStringLiteral(value)));
    assert.ok(!body.join('\n').includes('\nreturn 99\n'));
    assert.equal(body.at(-1), 'return 0');
  });
});
