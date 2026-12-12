import { PERSISTENCE_TABLE_SCHEMAS } from '../src/db/SqlSchema.js';
import assert from 'node:assert/strict';
import { importCustomTables } from '../ui/src/parser/lua-schema.js';
import { luaStringLiteral } from '../src/emitter/LuaText.js';

describe('Declarative HSQLDB import', () => {
  const call = (sql: string) => '_dbExec(' + luaStringLiteral(sql) + ')';
  const first = call('CREATE TABLE IF NOT EXISTS custom (player VARCHAR(255) PRIMARY KEY, value INTEGER DEFAULT 0)');
  it('retains legacy and canonical schemas, including escaped SQL literals', () => {
    const second = call('CREATE CACHED TABLE IF NOT EXISTS "SECOND" ("ID" INTEGER, "NOTE" TEXT DEFAULT \'-- it\'\'s "quoted", (fine)\', PRIMARY KEY ("ID"))');
    assert.deepEqual(importCustomTables(first + '\n' + second), [
      { type: 'npc_sqlite_table', x: 550, y: 40, fields: { TABLE: 'CUSTOM', COLS: '"PLAYER" VARCHAR(255) PRIMARY KEY, "VALUE" INTEGER DEFAULT 0' } },
      { type: 'npc_sqlite_table', x: 550, y: 160, fields: { TABLE: 'SECOND', COLS: '"ID" INTEGER, "NOTE" LONGVARCHAR DEFAULT \'-- it\'\'s "quoted", (fine)\', PRIMARY KEY ("ID")' } },
    ]);
    assert.deepEqual(importCustomTables("_dbExec('CREATE TABLE IF NOT EXISTS single (id INTEGER)');"), [
      { type: 'npc_sqlite_table', x: 550, y: 40, fields: { TABLE: 'SINGLE', COLS: '"ID" INTEGER' } },
    ]);
  });
  it('does not turn commented or quoted examples into active table declarations', () => {
    for (const source of ['-- ' + first, '--[[\n' + first + '\n]]', '--[=[\n' + first + '\n]=]',
      'example = [=[\n' + first + '\n]=]', 'example = ' + luaStringLiteral(first)]) {
      assert.deepEqual(importCustomTables(source), []);
    }
    assert.equal(importCustomTables(first + ' -- trailing comment').length, 1);
    assert.deepEqual(importCustomTables(call('SELECT 1')), []);
  });
  it('checks both declarations of overlapping campaign and daily tables', () => {
    for (const name of ['NPC_REPUTATION','NPC_COOLDOWNS','NPC_MEMORY'] as const) {
      const sql = call('CREATE CACHED TABLE IF NOT EXISTS '+name+' ('+PERSISTENCE_TABLE_SCHEMAS[name]+')');
      assert.deepEqual(importCustomTables(sql),[]);
      if (name==='NPC_MEMORY') assert.throws(()=>importCustomTables(sql+'\n'+sql),/DUPLICATE_IMPORTED_SQL_TABLE/);
      else assert.deepEqual(importCustomTables(sql+'\n'+sql),[]);
      assert.throws(()=>importCustomTables(sql+'\n'+call('CREATE TABLE IF NOT EXISTS '+name+' (id INTEGER)')),/UNSUPPORTED_IMPORTED_BUILTIN_SCHEMA/);
    }
  });
  it('rejects ambiguous or unrepresentable DDL instead of replacing its meaning', () => {
    for (const sql of ['CREATE TABLE custom (id INTEGER)', 'CREATE TABLE IF NOT EXISTS schema.custom (id INTEGER)',
      'CREATE CACHED TABLE IF NOT EXISTS "mixed" (id INTEGER)', 'CREATE VIEW custom AS SELECT 1',
      'CREATE TABLE IF NOT EXISTS custom (id INTEGER); DROP TABLE custom']) {
      assert.throws(() => importCustomTables(call(sql)), /UNSUPPORTED_IMPORTED_SQL_SCHEMA|INVALID_SQL_IDENTIFIER/);
    }
    assert.throws(() => importCustomTables(first.slice(0, -1) + ', 1)'), /UNSUPPORTED_IMPORTED_SQL_SCHEMA/);
    assert.throws(() => importCustomTables(first + '\n' + first), /DUPLICATE_IMPORTED_SQL_TABLE/);
    assert.throws(() => importCustomTables(call('CREATE TABLE IF NOT EXISTS npc_memory (player VARCHAR(255), k INTEGER)')), /UNSUPPORTED_IMPORTED_BUILTIN_SCHEMA/);
    assert.throws(() => importCustomTables(call('CREATE TABLE IF NOT EXISTS custom (id INTEGER, ID TEXT)')), /DUPLICATE_SQL_COLUMN/);
  });
});
