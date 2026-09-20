/** @fileoverview HSQLDB-only API storage using the editor's qualified runtime profile. */
import { luaStringLiteral } from '../emitter/LuaText.js';
import { validateLuaIdentifier } from '../core/HookContract.js';
import { PERSISTENCE_TABLE_SCHEMAS, schemaColumns, sqlIdentifier } from './SqlSchema.js';
import { validatePersistenceScope, type PersistenceScope } from './PersistenceScope.js';
import { emitHsqlConnection, HSQL_STORAGE_HELPERS } from './HsqlRuntime.js';

export interface TableSchema { [column: string]: string; }
export interface HsqlStateOptions extends PersistenceScope { }

/**
 * Explicit world/project storage. Custom tables are project-shared, as in the
 * editor; use distinct table names for deliberately separate modules. Player
 * identity is obtained from the installed engine, not from NPC display names.
 * No caller-supplied database path or driver is accepted. Existing SQLite files
 * are not opened or migrated. The generated runtime uses only installed JARs.
 * @example
 * const db = new HsqlState({ projectId: 'demo', moduleId: 'recruiter' });
 * db.defineTable('visits', { player: 'VARCHAR(255) PRIMARY KEY', count: 'INTEGER DEFAULT 0' });
 * db.linesIncrement('visits', 'count', db.playerKey());
 */
export class HsqlState {
  private readonly scope: PersistenceScope;
  private readonly tables = new Map<string, { columns: Map<string, string>; sql: string }>();

  /** @throws For missing/invalid scope or obsolete path/driver options. */
  constructor(options: HsqlStateOptions) {
    this.scope = validatePersistenceScope(options);
    if (Object.keys(options).some(key => key !== 'projectId' && key !== 'moduleId')) {
      throw new Error('HSQLDB_UNSUPPORTED_OPTION: database path and driver are selected by the world profile');
    }
  }

  /** Snapshot validated columns. No key, row ownership or migration is invented. */
  defineTable(name: string, schema: TableSchema): this {
    const table = sqlIdentifier(name).slice(1, -1);
    if (Object.hasOwn(PERSISTENCE_TABLE_SCHEMAS, table) || ['NPC_CREATOR_IDENTITY_CONTRACT', 'NPC_CREATOR_MIGRATIONS'].includes(table)) {
      throw new Error('RESERVED_PERSISTENCE_TABLE');
    }
    if (this.tables.has(table)) throw new Error('DUPLICATE_HSQLDB_TABLE');
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) throw new Error('INVALID_SQL_SCHEMA');
    const columns = new Map<string, string>();
    const declarations = Object.entries(schema).map(([name, definition]) => {
      const column = sqlIdentifier(name);
      columns.set(column.slice(1, -1), definition);
      return column + ' ' + definition;
    });
    const sql = schemaColumns(declarations.join(', '));
    this.tables.set(table, { columns, sql });
    return this;
  }

  /** Engine-backed player identity expression, with a validated receiver identifier. */
  playerKey(receiver = 'dialogObject'): string {
    validateLuaIdentifier(receiver);
    return `_playerKey(${receiver})`;
  }

  /** Validate declared names and the single-player write key without altering data. */
  private reference(table: string, col: string, write = false): [string, string] {
    const name = sqlIdentifier(table).slice(1, -1), column = sqlIdentifier(col).slice(1, -1);
    const schema = this.tables.get(name);
    if (!schema || !schema.columns.has(column)) throw new Error('UNKNOWN_HSQLDB_TABLE_OR_COLUMN');
    const player = schema.columns.get('PLAYER');
    if (!player) throw new Error('HSQLDB_PLAYER_COLUMN_REQUIRED');
    if (write) {
      if (!/\b(?:PRIMARY KEY|UNIQUE)\b/i.test(player.replace(/'(?:[^']|'')*'/g, "''"))) {
        throw new Error('HSQLDB_UNIQUE_PLAYER_REQUIRED: reconcile existing rows before adding a key');
      }
      if (column === 'PLAYER') throw new Error('HSQLDB_KEY_UPDATE_UNSUPPORTED');
    }
    return [name, column];
  }

  /** Emit the shared identity/schema preflight, scoped JDBC, declarations and SQL helpers. */
  emitInit(): string {
    const lines = emitHsqlConnection(this.scope, [...this.tables.keys()]);
    for (const [table, { sql }] of this.tables) {
      lines.push(`_dbExec(${luaStringLiteral('CREATE CACHED TABLE IF NOT EXISTS ' + sqlIdentifier(table) + ' (' + sql + ')')})`, '');
    }
    lines.push(...HSQL_STORAGE_HELPERS);
    return lines.join('\n');
  }

  /** Read a scalar; evaluate trusted default code only for SQL NULL or an absent row. */
  exprGet(table: string, col: string, keyExpr: string, defaultExpr = 'nil'): string {
    const [name, column] = this.reference(table, col);
    const sql = 'SELECT ' + sqlIdentifier(column) + ' FROM ' + sqlIdentifier(name) + ' WHERE "PLAYER" = ?';
    return `(function(_value, _fallback) if _value == nil then return _fallback() end return _value end)(_dbGet(${luaStringLiteral(sql)}, ${keyExpr}), function() return (${defaultExpr}) end)`;
  }

  /** Atomically set one declared value. Key/value expressions are trusted caller Lua. */
  linesSet(table: string, col: string, valExpr: string, keyExpr: string): string[] {
    const [name, column] = this.reference(table, col, true);
    return [`_dbUpsert(${luaStringLiteral(name)}, "PLAYER", ${keyExpr}, ${luaStringLiteral(column)}, ${valExpr})`];
  }

  /** Atomically increment a declared numeric value by a finite exact integer delta. */
  linesIncrement(table: string, col: string, keyExpr: string, amount = 1): string[] {
    const [name, column] = this.reference(table, col, true);
    if (!Number.isSafeInteger(amount)) throw new Error('INVALID_HSQLDB_INCREMENT');
    return [`_dbIncrement(${luaStringLiteral(name)}, "PLAYER", ${keyExpr}, ${luaStringLiteral(column)}, ${amount})`];
  }

  /**
   * Compatibility read/set sequence, NOT an atomic claim or exactly-once reward.
   * Both previously stored and newly stored text return 0. Plain text is encoded.
   */
  bodyCheckAndSet(table: string, col: string, successValue: string, keyExpr: string): string[] {
    const value = luaStringLiteral(successValue);
    return [`local _val = ${this.exprGet(table, col, keyExpr)}`, `if _val == ${value} then return 0 end`,
      ...this.linesSet(table, col, value, keyExpr), 'return 0'];
  }
}
