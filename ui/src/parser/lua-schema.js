/** Recover declarative HSQLDB tables without executing imported Lua or SQL. */
import { PERSISTENCE_TABLE_SCHEMAS, schemaColumns, sqlIdentifier } from '../../../src/db/SqlSchema.ts';
import { decodeStringExpression, readCallArguments } from './lua-text.js';

export function importCustomTables(source) {
  // Ignore comments and long strings, keeping line boundaries and quoted SQL.
  const code = source.replace(/"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'|(?:--)?\[(=*)\[[\s\S]*?\]\1\]|--[^\r\n]*/g,
    token => /^["']/.test(token) ? token : token.replace(/[^\r\n]/g, ' '));
  const tables = [];
  const names = new Set();
  for (const call of code.matchAll(/^_dbExec\s*(\([^\r\n]*\))\s*;?\s*$/gm)) {
    const args = readCallArguments(call[1]);
    const sql = decodeStringExpression(args[0]);
    if (!/^CREATE\b/i.test(sql)) continue;
    const match = /^CREATE (?:CACHED )?TABLE IF NOT EXISTS ("[A-Z_][A-Z0-9_]*"|[A-Za-z_][A-Za-z0-9_]*) \(([\s\S]*)\)$/i.exec(sql);
    if (!match || args.length !== 1) throw new Error('UNSUPPORTED_IMPORTED_SQL_SCHEMA: preserve the original Lua');
    const name = sqlIdentifier(match[1].replace(/^"([A-Z_][A-Z0-9_]*)"$/, '$1')).slice(1, -1);
    const cols = schemaColumns(match[2]);

    if (Object.hasOwn(PERSISTENCE_TABLE_SCHEMAS, name)) {
      if (cols !== schemaColumns(PERSISTENCE_TABLE_SCHEMAS[name])) throw new Error('UNSUPPORTED_IMPORTED_BUILTIN_SCHEMA: ' + name);
      // Campaigns and daily rewards also create their canonical tables.
      // Only their identical, idempotent built-ins may be declared twice.
      if (['NPC_REPUTATION','NPC_COOLDOWNS'].includes(name)) continue;
    }
    if (names.has(name)) throw new Error('DUPLICATE_IMPORTED_SQL_TABLE: ' + name);
    names.add(name);
    if (Object.hasOwn(PERSISTENCE_TABLE_SCHEMAS, name)) continue;
    tables.push({ type: 'npc_sqlite_table', x: 550, y: 40 + tables.length * 120, fields: { TABLE: name, COLS: cols } });
  }
  return tables;
}
