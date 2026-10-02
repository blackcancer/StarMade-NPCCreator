/** @fileoverview Closed persistent value reads; compilation performs no JDBC/native I/O. */
import { luaStringLiteral } from '../emitter/LuaText.js';
import { sqlIdentifier } from '../db/SqlSchema.js';
import { decodeDialoguePersistence, dialoguePersistenceProperty, type DialoguePersistenceFeature } from '../db/DialoguePersistence.js';
import { decodeDialogueVariableReference, compileDialogueVariableReference, type DialogueVariableReference } from './DialogueVariables.js';

/** Closed literal/reference configuration; player/world identity comes from the selected runtime. */
export type DialoguePersistentRead =
  | { readonly kind: 'memory-number'; readonly key: string; readonly defaultValue: number | DialogueVariableReference }
  | { readonly kind: 'memory-text'; readonly key: string; readonly defaultValue: string | DialogueVariableReference }
  | { readonly kind: 'memory-exists'; readonly key: string }
  | { readonly kind: 'flag'; readonly flagName: string }
  | { readonly kind: 'quest-status'; readonly questId: string }
  | { readonly kind: 'quest-step'; readonly questId: string }
  | { readonly kind: 'reputation'; readonly npcId: string }
  | { readonly kind: 'cooldown-active'; readonly actionId: string }
  | { readonly kind: 'cooldown-remaining'; readonly actionId: string }
  | { readonly kind: 'stock'; readonly shopId: string; readonly typeId: number }
  | { readonly kind: 'world-number'; readonly key: string; readonly defaultValue: number | DialogueVariableReference }
  | { readonly kind: 'world-text'; readonly key: string; readonly defaultValue: string | DialogueVariableReference }
  | { readonly kind: 'table-number'; readonly table: string; readonly column: string; readonly defaultValue: number | DialogueVariableReference }
  | { readonly kind: 'table-text'; readonly table: string; readonly column: string; readonly defaultValue: string | DialogueVariableReference }
  | { readonly kind: 'table-exists'; readonly table: string };

export interface DialoguePersistentReadDiagnostic { readonly code: string; readonly property: string }
type ValueType = 'number' | 'text' | 'boolean';
type Signature = Readonly<Record<string, 'identity' | 'text-or-reference' | 'number-or-reference' | 'positive-short' | 'sql-identifier'>>;
interface Range { readonly minimum: number; readonly maximum: number; readonly integer: boolean }
function descriptor(valueType: ValueType, scope: 'player-module' | 'player-npc-definition' | 'project-shop' | 'project-world' | 'player-project-table',
  signature: Signature, features: DialoguePersistenceFeature[], clock: 'native-wall-clock' | null = null, range: Range | null = null) {
  return Object.freeze({ valueType, scope, signature: Object.freeze(signature), features: Object.freeze(features), clock,
    range: range === null ? null : Object.freeze(range), effect: 'none' as const, failurePolicy: 'raise-not-default' as const,
    execution: 'qualified-lua-storage' as const, nullPolicy: 'documented-default' as const });
}
const intRange = { minimum: 0, maximum: 2147483647, integer: true };
const identity = { key: 'identity' as const };

/** Descriptors describe observations, not reward completion or atomic world saves. */
export const DIALOGUE_PERSISTENT_READS = Object.freeze({
  'memory-number': descriptor('number', 'player-module', { ...identity, defaultValue: 'number-or-reference' }, ['memory']),
  'memory-text': descriptor('text', 'player-module', { ...identity, defaultValue: 'text-or-reference' }, ['memory']),
  'memory-exists': descriptor('boolean', 'player-module', identity, ['memory']),
  flag: descriptor('boolean', 'player-module', { flagName: 'identity' }, ['memory']),
  'quest-status': descriptor('text', 'player-module', { questId: 'identity' }, ['quests']),
  'quest-step': descriptor('number', 'player-module', { questId: 'identity' }, ['quests'], null, intRange),
  reputation: descriptor('number', 'player-npc-definition', { npcId: 'identity' }, ['reputation'], null,
    { minimum: -2147483648, maximum: 2147483647, integer: true }),
  'cooldown-active': descriptor('boolean', 'player-module', { actionId: 'identity' }, ['cooldowns'], 'native-wall-clock'),
  'cooldown-remaining': descriptor('number', 'player-module', { actionId: 'identity' }, ['cooldowns'], 'native-wall-clock',
    { minimum: 0, maximum: Number.MAX_SAFE_INTEGER, integer: true }),
  stock: descriptor('number', 'project-shop', { shopId: 'identity', typeId: 'positive-short' }, ['stock'], null, intRange),
  'world-number': descriptor('number', 'project-world', { ...identity, defaultValue: 'number-or-reference' }, ['world-state']),
  'world-text': descriptor('text', 'project-world', { ...identity, defaultValue: 'text-or-reference' }, ['world-state']),
  'table-number': descriptor('number', 'player-project-table', { table: 'sql-identifier', column: 'sql-identifier', defaultValue: 'number-or-reference' }, []),
  'table-text': descriptor('text', 'player-project-table', { table: 'sql-identifier', column: 'sql-identifier', defaultValue: 'text-or-reference' }, []),
  'table-exists': descriptor('boolean', 'player-project-table', { table: 'sql-identifier' }, []),
});
function kind(value: unknown): value is DialoguePersistentRead['kind'] {
  return typeof value === 'string' && Object.hasOwn(DIALOGUE_PERSISTENT_READS, value);
}

/** Decode complete independent values; never coerce numbers, evaluate source or return partial reads. */
export function decodeDialoguePersistentRead(value: unknown): {
  read: DialoguePersistentRead | null; diagnostics: DialoguePersistentReadDiagnostic[];
} {
  const diagnostics: DialoguePersistentReadDiagnostic[] = [];
  const report = (code: string, property: string) => { diagnostics.push({ code, property }); };
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    report('EXPECTED_OBJECT', ''); return { read: null, diagnostics };
  }
  const data = value as Record<string, unknown>;
  if (!kind(data.kind)) { report('UNSUPPORTED_PERSISTENT_READ', 'kind'); return { read: null, diagnostics }; }
  const contract = DIALOGUE_PERSISTENT_READS[data.kind];
  for (const key of Object.keys(data)) if (key !== 'kind' && !Object.hasOwn(contract.signature, key)) report('UNSUPPORTED_PROPERTY', key);
  const text = (key: string, literal = false): string => {
    const v = data[key];
    if (typeof v !== 'string') { report('EXPECTED_STRING', key); return ''; }
    if (literal) { if (v.length > 65536) report('PERSISTENT_TEXT_LIMIT', key); }
    else if (v === '' || new TextEncoder().encode(v).length > 255) report('INVALID_PERSISTENT_ARGUMENT', key);
    return v;
  };
  const number = (key: string, short = false): number => {
    const v = data[key];
    if (typeof v !== 'number') { report('EXPECTED_NUMBER', key); return 0; }
    if (!Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER || short && (!Number.isInteger(v) || v < 1 || v > 32767)) {
      report('INVALID_PERSISTENT_ARGUMENT', key);
    }
    return v;
  };
  const identifier = (key: string): string => {
    const v = data[key];
    try { if (typeof v !== 'string') throw new Error('identifier'); return sqlIdentifier(v).slice(1, -1); }
    catch { report('INVALID_SQL_IDENTIFIER', key); return ''; }
  };
  const defaultValue = <T extends number | string>(literal: () => T): T | DialogueVariableReference => {
    if (data.defaultValue !== null && typeof data.defaultValue === 'object') {
      const decoded = decodeDialogueVariableReference(data.defaultValue);
      for (const diagnostic of decoded.diagnostics) report(diagnostic.code, 'defaultValue' + (diagnostic.property ? '.' + diagnostic.property : ''));
      return decoded.reference ?? literal();
    }
    return literal();
  };
  let read: DialoguePersistentRead;
  switch (data.kind) {
    case 'memory-number': case 'world-number': read = { kind: data.kind, key: text('key'), defaultValue: defaultValue(() => number('defaultValue')) }; break;
    case 'memory-text': case 'world-text': read = { kind: data.kind, key: text('key'), defaultValue: defaultValue(() => text('defaultValue', true)) }; break;
    case 'memory-exists': read = { kind: data.kind, key: text('key') }; break;
    case 'flag': read = { kind: data.kind, flagName: text('flagName') }; break;
    case 'quest-status': case 'quest-step': read = { kind: data.kind, questId: text('questId') }; break;
    case 'reputation': read = { kind: data.kind, npcId: text('npcId') }; break;
    case 'cooldown-active': case 'cooldown-remaining': read = { kind: data.kind, actionId: text('actionId') }; break;
    case 'stock': read = { kind: data.kind, shopId: text('shopId'), typeId: number('typeId', true) }; break;
    case 'table-number': read = { kind: data.kind, table: identifier('table'), column: identifier('column'), defaultValue: defaultValue(() => number('defaultValue')) }; break;
    case 'table-text': read = { kind: data.kind, table: identifier('table'), column: identifier('column'), defaultValue: defaultValue(() => text('defaultValue', true)) }; break;
    case 'table-exists': read = { kind: data.kind, table: identifier('table') }; break;
  }
  return { read: diagnostics.length ? null : read, diagnostics };
}

/** Require an unambiguous engine-player key; SQL literals cannot forge schema columns or constraints. */
function playerKey(columns: string): boolean {
  const syntax = columns.replace(/'(?:[^']|'')*'/g, "''");
  const player = /(?:^|,)\s*"PLAYER"\s+VARCHAR\((\d+)\)([^,]*)/i.exec(syntax);
  return player !== null && Number(player[1]) >= 255 && (/\b(?:PRIMARY KEY|UNIQUE)\b/i.test(player[2])
    || /(?:^|,)\s*PRIMARY KEY\s*\("PLAYER"\)\s*(?:,|$)/i.test(syntax));
}

/** Check storage dependencies, module UTF-8 budgets and declared table references without connecting to JDBC. */
export function validateDialoguePersistentReadPersistence(value: DialoguePersistentRead, persistence: unknown): DialoguePersistentReadDiagnostic[] {
  const decoded = decodeDialoguePersistentRead(value);
  if (decoded.read === null) return decoded.diagnostics;
  if (persistence === undefined || persistence === null) return [{ code: 'PERSISTENCE_REQUIRED', property: 'persistence' }];
  const declared = decodeDialoguePersistence(persistence);
  if (declared.persistence === null) return declared.diagnostics.map(d => ({ code: d.code, property: dialoguePersistenceProperty(d.property) }));
  const read = decoded.read, declaration = declared.persistence;
  const diagnostics: DialoguePersistentReadDiagnostic[] = [];
  const contract = DIALOGUE_PERSISTENT_READS[read.kind];
  for (const feature of contract.features) if (!declaration.features.includes(feature)) diagnostics.push({ code: 'PERSISTENCE_FEATURE_REQUIRED', property: 'persistence.features' });
  const moduleKey = (property: string, key: string) => {
    if (new TextEncoder().encode(declaration.scope.moduleId + ':' + key).length > 255) diagnostics.push({ code: 'PERSISTENCE_KEY_LIMIT', property });
  };
  switch (read.kind) {
    case 'memory-number': case 'memory-text': case 'memory-exists': moduleKey('key', read.key); break;
    case 'flag': moduleKey('flagName', 'flag:' + read.flagName); break;
    case 'quest-step': case 'quest-status': moduleKey('questId', read.questId); break;
    case 'cooldown-active': case 'cooldown-remaining': moduleKey('actionId', read.actionId); break;
  }
  if ('table' in read) {
    const table = declaration.tables.find(table => table.name === read.table);
    if (!table) diagnostics.push({ code: 'UNDECLARED_PERSISTENCE_TABLE', property: 'table' });
    else {
      if (!playerKey(table.columns)) diagnostics.push({ code: 'PERSISTENT_PLAYER_KEY_REQUIRED', property: 'table' });
      const syntax = table.columns.replace(/'(?:[^']|'')*'/g, "''");
      if ('column' in read && !new RegExp('(?:^|,)\\s*"' + read.column + '"\\s+[A-Z]', 'i').test(syntax)) {
        diagnostics.push({ code: 'UNKNOWN_PERSISTENCE_COLUMN', property: 'column' });
      }
    }
  }
  return diagnostics;
}

/**
 * Emit a typed scalar expression with runtime observation guards and explicit dependencies.
 * @param value Complete literal/scoped-reference read, not an authored SQL/Lua expression.
 * @returns Source and required features/capabilities; invalid input has no source.
 * Only absent/SQL-NULL values use documented defaults. Malformed observed data raises.
 * This does not perform I/O, execute a read, or certify a live-world capability.
 */
export function compileDialoguePersistentRead(value: DialoguePersistentRead): {
  lua: string | null; diagnostics: DialoguePersistentReadDiagnostic[]; valueType: ValueType | null;
  features: readonly DialoguePersistenceFeature[]; capabilities: readonly string[];
} {
  const decoded = decodeDialoguePersistentRead(value);
  if (decoded.read === null) return { lua: null, diagnostics: decoded.diagnostics, valueType: null, features: [], capabilities: [] };
  const read = decoded.read, contract = DIALOGUE_PERSISTENT_READS[read.kind], literal = luaStringLiteral;
  const fallback = 'defaultValue' in read ? typeof read.defaultValue === 'object' ? '__npc_read_fallback'
    : typeof read.defaultValue === 'string' ? literal(read.defaultValue) : String(read.defaultValue) : '';
  const prefix = 'defaultValue' in read && typeof read.defaultValue === 'object'
    ? ['local __npc_read_fallback = ' + compileDialogueVariableReference(read.defaultValue, contract.valueType === 'text' ? 'text' : 'number')] : [];
  const player = '_playerKey(dialogObject)';
  let call: string;
  switch (read.kind) {
    case 'memory-number': call = `_dbGet("SELECT v FROM npc_memory WHERE player=? AND k=?", ${player}, _moduleKey(${literal(read.key)}))`; break;
    case 'memory-text': call = `_memGetText(${player}, ${literal(read.key)}, ${fallback})`; break;
    case 'memory-exists': call = `_memHas(${player}, ${literal(read.key)})`; break;
    case 'flag': call = `_memGetText(${player}, ${literal('flag:' + read.flagName)}, "0")`; break;
    case 'quest-status': call = `_questStatus(${player}, ${literal(read.questId)})`; break;
    case 'quest-step': call = `_dbGet("SELECT step FROM npc_quests WHERE player=? AND quest_id=?", ${player}, _moduleKey(${literal(read.questId)}))`; break;
    case 'reputation': call = `_dbGet("SELECT score FROM npc_reputation WHERE player=? AND npc_id=?", ${player}, ${literal(read.npcId)})`; break;
    case 'cooldown-active': call = `_cooldownActive(${player}, ${literal(read.actionId)})`; break;
    case 'cooldown-remaining': call = `_cooldownRemaining(${player}, ${literal(read.actionId)})`; break;
    case 'stock': call = `_dbGet("SELECT quantity FROM npc_shop_stock WHERE shop_id=? AND item_type=?", ${literal(read.shopId)}, ${read.typeId})`; break;
    case 'world-number': call = `_dbGet(${literal('SELECT "VALUE" FROM npc_world_state WHERE "KEY"=?')}, ${literal(read.key)})`; break;
    case 'world-text': call = `_worldGet(${literal(read.key)}, ${fallback})`; break;
    case 'table-number': call = `_dbGetPlayerValue(${literal(read.table)}, ${literal(read.column)}, ${player}, nil)`; break;
    case 'table-text': call = `_dbGetPlayerText(${literal(read.table)}, ${literal(read.column)}, ${player}, ${fallback})`; break;
    case 'table-exists': call = `_dbHasPlayerRow(${literal(read.table)}, ${player})`; break;
  }
  const lines = [...prefix, 'local observed = ' + call];
  if (read.kind === 'flag') {
    lines.push('if observed ~= "0" and observed ~= "1" then error("PERSISTENT_FLAG_REQUIRED", 0) end', 'return observed == "1"');
  } else if (contract.valueType === 'number') {
    if ('defaultValue' in read) lines.push(`if observed == nil then observed = ${fallback} end`);
    else if (read.kind !== 'cooldown-remaining') lines.push('if observed == nil then observed = 0 end');
    lines.push('if type(observed) ~= "number" and type(observed) ~= "string" then error("PERSISTENT_NUMBER_REQUIRED", 0) end',
      'observed = tonumber(observed)',
      'if observed == nil or observed ~= observed or math.abs(observed) > 9007199254740991 then error("PERSISTENT_NUMBER_REQUIRED", 0) end');
    if (contract.range !== null) lines.push(`if observed % 1 ~= 0 or observed < ${contract.range.minimum} or observed > ${contract.range.maximum} then error("PERSISTENT_NUMBER_REQUIRED", 0) end`);
    lines.push('return observed');
  } else {
    lines.push(`if type(observed) ~= "${contract.valueType === 'text' ? 'string' : 'boolean'}" then error("PERSISTENT_${contract.valueType === 'text' ? 'TEXT' : 'BOOLEAN'}_REQUIRED", 0) end`, 'return observed');
  }
  return { lua: '(function() ' + lines.join('; ') + ' end)()', diagnostics: [], valueType: contract.valueType,
    features: [...contract.features], capabilities: ['persistence.' + read.kind + '.read', ...(contract.clock === null ? [] : ['native.wall-clock.read'])] };
}

/** Default arguments are the only reference-bearing read property; player/world identity remains native-owned. */
export function dialoguePersistentReadReferences(value: DialoguePersistentRead): { reference: DialogueVariableReference; property: string }[] {
  const decoded = decodeDialoguePersistentRead(value);
  const read = decoded.read;
  return read && 'defaultValue' in read && typeof read.defaultValue === 'object'
    ? [{ reference: read.defaultValue, property: 'defaultValue' }] : [];
}
