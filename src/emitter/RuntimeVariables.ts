/** @fileoverview Per-dialog SQL values; a missing read is never a global fallback. */
import { validateLuaIdentifier } from '../core/HookContract.js';
import { sqlIdentifier } from '../db/SqlSchema.js';
import { decodeLuaStringContent, luaStringLiteral } from './LuaText.js';

export const SQL_READ_MARKER = '-- NPCC_SQL_READ_V1 ';
export const RUNTIME_VALUE_CONTEXT = 'local __npc_values = { values = {}, initialized = {} }';
export const RUNTIME_VALUE_HELPER = [
  'function __npc_value(context, name)',
  '  if context.initialized[name] ~= true then error("UNINITIALIZED_RUNTIME_VARIABLE: " .. name, 0) end',
  '  return context.values[name]',
  'end',
].join('\n');

/** Validate an explicit SQL destination name, excluding the compiler namespace. */
export function runtimeVariableName(name: unknown): string {
  validateLuaIdentifier(name);
  if (name.startsWith('__npc_')) throw new Error('RESERVED_RUNTIME_VARIABLE: ' + name);
  return name;
}

/** Encode one nil/boolean/finite number/string default, never an SQL/Lua fragment. */
export function runtimeDefault(source: unknown): string {
  if (typeof source !== 'string') throw new Error('INVALID_SQL_READ_DEFAULT');
  const value = source.trim();
  if (/^(?:nil|true|false)$/.test(value)) return value;
  if (/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) && Number.isFinite(Number(value))) return value;
  if (/^"(?:[^"\\\r\n]|\\.)*"$/.test(value)) return luaStringLiteral(decodeLuaStringContent(value.slice(1, -1)));
  throw new Error('INVALID_SQL_READ_DEFAULT: use nil, boolean, finite number or double-quoted text');
}

/** Canonical read body used by generation and import validation; next is graph-owned. */
export function sqlReadContract(fields: { TABLE: string; COL: string; DEFAULT: string; VAR: string }) {
  const table = sqlIdentifier(fields.TABLE), column = sqlIdentifier(fields.COL);
  const name = runtimeVariableName(fields.VAR), fallback = runtimeDefault(fields.DEFAULT);
  const spec = { TABLE: fields.TABLE, COL: fields.COL, DEFAULT: fields.DEFAULT, VAR: name };
  return { fields: spec, body: [
    SQL_READ_MARKER + JSON.stringify(spec),
    'local player = _playerKey(dialogObject)',
    // Clear an earlier read before JDBC: errors must not expose a stale value.
    `__npc_values.initialized[${luaStringLiteral(name)}] = nil`,
    `local _value = _dbGet(${luaStringLiteral('SELECT ' + column + ' FROM ' + table + ' WHERE "PLAYER" = ?')}, player)`,
    `if _value == nil then _value = ${fallback} end`,
    `__npc_values.values[${luaStringLiteral(name)}] = _value`,
    `__npc_values.initialized[${luaStringLiteral(name)}] = true`,
    'return 0',
  ] };
}

/** Read a declared runtime value at hook entry, retaining initialized nil/false. */
export function runtimeValueExpression(name: string): string {
  return '__npc_value(__npc_values, ' + luaStringLiteral(runtimeVariableName(name)) + ')';
}

/** Recognize only the compiler's exact runtime getter expression during import. */
export function runtimeReference(source: string): string {
  const match = /^__npc_value\(__npc_values, "([A-Za-z_][A-Za-z0-9_]*)"\)$/.exec(source);
  return match ? runtimeVariableName(match[1]) : '';
}

/** A marker is evidence only when the full read implementation is canonical. */
export function readSqlReadContract(body: string) {
  if (!body.startsWith(SQL_READ_MARKER)) return undefined;
  const fields = JSON.parse(body.split('\n')[0].slice(SQL_READ_MARKER.length));
  const contract = sqlReadContract(fields);
  if (body.split('\n').map(line => line.trim()).join('\n') !== contract.body.join('\n')) throw new Error('MODIFIED_SQL_READ_CONTRACT');
  return contract;
}
