/** @fileoverview Closed SQL-only mutations; compilation never performs I/O or implies native-save atomicity. */
import { luaStringLiteral } from '../emitter/LuaText.js';
import { sqlIdentifier } from '../db/SqlSchema.js';
import { decodeDialoguePersistence, type DialoguePersistenceFeature } from '../db/DialoguePersistence.js';
import { compileDialoguePersistentRead, validateDialoguePersistentReadPersistence, type DialoguePersistentRead } from './DialoguePersistentReads.js';
import type { HookDefinition } from './Hook.js';
import type { DialogueNativeActionContract } from './DialogueActions.js';

export type DialogueMutationScalar = string | number | boolean;
/** Literal values only; native player/world identities are never authored parameters. */
export type DialoguePersistentMutation =
  | { readonly kind: 'memory-set'; readonly key: string; readonly value: DialogueMutationScalar }
  | { readonly kind: 'memory-increment'; readonly key: string; readonly amount: number }
  | { readonly kind: 'flag-set'; readonly flagName: string; readonly value: boolean }
  | { readonly kind: 'reputation-set'; readonly npcId: string; readonly value: number }
  | { readonly kind: 'reputation-add'; readonly npcId: string; readonly amount: number }
  | { readonly kind: 'reputation-reset'; readonly npcId: string }
  | { readonly kind: 'cooldown-set'; readonly actionId: string; readonly durationMs: number }
  | { readonly kind: 'cooldown-clear'; readonly actionId: string }
  | { readonly kind: 'stock-initialize' | 'stock-add' | 'stock-set'; readonly shopId: string; readonly typeId: number; readonly count: number }
  | { readonly kind: 'world-set'; readonly key: string; readonly value: DialogueMutationScalar }
  | { readonly kind: 'table-set'; readonly table: string; readonly column: string; readonly value: DialogueMutationScalar | null }
  | { readonly kind: 'table-increment'; readonly table: string; readonly column: string; readonly amount: number };
export interface DialoguePersistentMutationDiagnostic { readonly code: string; readonly property: string }
export const PERSISTENT_MUTATION_MARKER = '-- NPCC_PERSISTENT_ACTION_V1 ';
type Signature = DialogueNativeActionContract['signature'];
function descriptor(kind: DialoguePersistentMutation['kind'], scope: 'player' | 'world', helper: string,
  signature: Signature, block: string, nonIdempotent = false, feature: DialoguePersistenceFeature | null = null) {
  return Object.freeze({ kind, capability: 'persistence.' + kind, nativeMethod: helper, effect: 'sql.' + kind, scope,
    dataScope: scope === 'world' ? kind === 'world-set' ? 'project-world' : 'project-shop'
      : kind.startsWith('reputation-') ? 'player-npc-definition' : kind.startsWith('table-') ? 'player-project-table' : 'player-module',
    completion: 'return-only' as const, resultType: 'integer' as const, results: Object.freeze([0]),
    resultMeanings: Object.freeze({ 0: 'sql-returned-not-world-save' }), failures: Object.freeze([] as number[]),
    constraints: Object.freeze({ worldSaveAtomic: false, automaticRetry: false, journaled: false, nonIdempotent }),
    signature: Object.freeze(signature), ui: Object.freeze({ block }), features: Object.freeze(feature === null ? [] : [feature]),
    failurePolicy: 'raise-not-success' as const, execution: 'sql-only' as const });
}
/** SQL effects are not game effects, journaled intents, automatic retries or whole-world receipts. */
export const DIALOGUE_PERSISTENT_MUTATIONS = Object.freeze({
  'memory-set': descriptor('memory-set', 'player', '_memSet', { key: 'utf8-identity', value: 'literal-scalar' }, 'npc_memory_set', false, 'memory'),
  'memory-increment': descriptor('memory-increment', 'player', '_memIncrement', { key: 'utf8-identity', amount: 'finite-number' }, 'npc_memory_increment', true, 'memory'),
  'flag-set': descriptor('flag-set', 'player', '_flagSet', { flagName: 'utf8-identity', value: 'boolean' }, 'npc_flag_set', false, 'memory'),
  'reputation-set': descriptor('reputation-set', 'player', '_repSet', { npcId: 'utf8-identity', value: 'int32' }, 'npc_rep_set', false, 'reputation'),
  'reputation-add': descriptor('reputation-add', 'player', '_repAdd', { npcId: 'utf8-identity', amount: 'int32' }, 'npc_rep_add', true, 'reputation'),
  'reputation-reset': descriptor('reputation-reset', 'player', '_repSet', { npcId: 'utf8-identity' }, 'npc_rep_reset', false, 'reputation'),
  'cooldown-set': descriptor('cooldown-set', 'player', '_dbExec (cooldown upsert)', { actionId: 'utf8-identity', durationMs: 'duration-ms' }, 'npc_cooldown_set', true, 'cooldowns'),
  'cooldown-clear': descriptor('cooldown-clear', 'player', '_cooldownClear', { actionId: 'utf8-identity' }, 'npc_cooldown_clear', false, 'cooldowns'),
  'stock-initialize': descriptor('stock-initialize', 'world', '_stockInit', { shopId: 'utf8-identity', typeId: 'positive-short', count: 'nonnegative-int' }, 'npc_stock_init', false, 'stock'),
  'stock-add': descriptor('stock-add', 'world', '_stockAdd', { shopId: 'utf8-identity', typeId: 'positive-short', count: 'nonnegative-int' }, 'npc_stock_add', true, 'stock'),
  'stock-set': descriptor('stock-set', 'world', '_stockSet', { shopId: 'utf8-identity', typeId: 'positive-short', count: 'nonnegative-int' }, 'npc_stock_reset', false, 'stock'),
  'world-set': descriptor('world-set', 'world', '_worldSet', { key: 'utf8-identity', value: 'literal-scalar' }, 'npc_world_set', false, 'world-state'),
  'table-set': descriptor('table-set', 'player', '_dbUpsert', { table: 'sql-identifier', column: 'sql-identifier', value: 'nullable-scalar' }, 'npc_sqlite_set'),
  'table-increment': descriptor('table-increment', 'player', '_dbIncrement', { table: 'sql-identifier', column: 'sql-identifier', amount: 'finite-number' }, 'npc_sqlite_increment', true),
});
export function isDialoguePersistentMutationKind(value: unknown): value is DialoguePersistentMutation['kind'] {
  return typeof value === 'string' && Object.hasOwn(DIALOGUE_PERSISTENT_MUTATIONS, value);
}

/** Decode complete independent snapshots; reject source, coercion and fields outside the selected signature. */
export function decodeDialoguePersistentMutation(value: unknown): { action: DialoguePersistentMutation | null; diagnostics: DialoguePersistentMutationDiagnostic[] } {
  const diagnostics: DialoguePersistentMutationDiagnostic[] = [];
  const report = (code: string, property: string) => { diagnostics.push({ code, property }); };
  if (value === null || typeof value !== 'object' || Array.isArray(value)) { report('EXPECTED_OBJECT', ''); return { action: null, diagnostics }; }
  const data = value as Record<string, unknown>;
  if (!isDialoguePersistentMutationKind(data.kind)) { report('UNSUPPORTED_ACTION', 'kind'); return { action: null, diagnostics }; }
  const contract = DIALOGUE_PERSISTENT_MUTATIONS[data.kind];
  for (const key of Object.keys(data)) if (key !== 'kind' && !Object.hasOwn(contract.signature, key)) report('UNSUPPORTED_PROPERTY', key);
  const identity = (key: string) => {
    const v = data[key];
    if (typeof v !== 'string') { report('EXPECTED_STRING', key); return ''; }
    if (!v || new TextEncoder().encode(v).length > 255) report('INVALID_ACTION_ARGUMENT', key);
    return v;
  };
  const number = (key: string, minimum = -Number.MAX_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER, integer = false) => {
    const v = data[key];
    if (typeof v !== 'number') { report('EXPECTED_NUMBER', key); return 0; }
    if (!Number.isFinite(v) || v < minimum || v > maximum || integer && !Number.isInteger(v)) report('INVALID_ACTION_ARGUMENT', key);
    return v;
  };
  function scalar(key: string, nullable: true): DialogueMutationScalar | null;
  function scalar(key: string, nullable?: false): DialogueMutationScalar;
  function scalar(key: string, nullable = false): DialogueMutationScalar | null {
    const v = data[key];
    if (v === null && nullable) return null;
    if (typeof v === 'number') return number(key);
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') { if (v.length > 65536) report('PERSISTENT_TEXT_LIMIT', key); return v; }
    report('EXPECTED_LITERAL_SCALAR', key); return '';
  }
  const identifier = (key: string) => {
    try { if (typeof data[key] !== 'string') throw new Error('identifier'); return sqlIdentifier(data[key]).slice(1, -1); }
    catch { report('INVALID_SQL_IDENTIFIER', key); return ''; }
  };
  let action: DialoguePersistentMutation;
  switch (data.kind) {
    case 'memory-set': case 'world-set': action = { kind: data.kind, key: identity('key'), value: scalar('value') }; break;
    case 'memory-increment': action = { kind: data.kind, key: identity('key'), amount: number('amount') }; break;
    case 'flag-set':
      if (typeof data.value !== 'boolean') report('EXPECTED_BOOLEAN', 'value');
      action = { kind: data.kind, flagName: identity('flagName'), value: data.value === true }; break;
    case 'reputation-set': action = { kind: data.kind, npcId: identity('npcId'), value: number('value', -2147483648, 2147483647, true) }; break;
    case 'reputation-add': action = { kind: data.kind, npcId: identity('npcId'), amount: number('amount', -2147483648, 2147483647, true) }; break;
    case 'reputation-reset': action = { kind: data.kind, npcId: identity('npcId') }; break;
    case 'cooldown-set': action = { kind: data.kind, actionId: identity('actionId'), durationMs: number('durationMs', 0, 2147483647000, true) }; break;
    case 'cooldown-clear': action = { kind: data.kind, actionId: identity('actionId') }; break;
    case 'stock-initialize': case 'stock-add': case 'stock-set': action = { kind: data.kind, shopId: identity('shopId'), typeId: number('typeId', 1, 32767, true), count: number('count', 0, 2147483647, true) }; break;
    case 'table-set': action = { kind: data.kind, table: identifier('table'), column: identifier('column'), value: scalar('value', true) }; break;
    case 'table-increment': action = { kind: data.kind, table: identifier('table'), column: identifier('column'), amount: number('amount') }; break;
  }
  return { action: diagnostics.length ? null : action, diagnostics };
}

function observation(action: DialoguePersistentMutation): DialoguePersistentRead {
  switch (action.kind) {
    case 'memory-set': case 'memory-increment': return { kind: 'memory-number', key: action.key, defaultValue: 0 };
    case 'flag-set': return { kind: 'flag', flagName: action.flagName };
    case 'reputation-set': case 'reputation-add': case 'reputation-reset': return { kind: 'reputation', npcId: action.npcId };
    case 'cooldown-set': case 'cooldown-clear': return { kind: 'cooldown-remaining', actionId: action.actionId };
    case 'stock-initialize': case 'stock-add': case 'stock-set': return { kind: 'stock', shopId: action.shopId, typeId: action.typeId };
    case 'world-set': return { kind: 'world-text', key: action.key, defaultValue: '' };
    case 'table-set': case 'table-increment': return { kind: 'table-number', table: action.table, column: action.column, defaultValue: 0 };
  }
}

/** Validate scoped dependencies and custom-column scalar domains, without opening a database. */
export function validateDialoguePersistentMutationPersistence(value: DialoguePersistentMutation, persistence: unknown): DialoguePersistentMutationDiagnostic[] {
  const decoded = decodeDialoguePersistentMutation(value);
  if (decoded.action === null) return decoded.diagnostics;
  const action = decoded.action;
  const diagnostics = validateDialoguePersistentReadPersistence(observation(action), persistence);
  if (!('table' in action) || diagnostics.length) return diagnostics;
  const declared = decodeDialoguePersistence(persistence).persistence!;
  const columns = declared.tables.find(t => t.name === action.table)!.columns.replace(/'(?:[^']|'')*'/g, "''");
  const column = new RegExp('(?:^|,)\\s*"' + action.column + '"\\s+(VARCHAR\\((\\d+)\\)|[A-Z]+)', 'i').exec(columns)!;
  if (action.column === 'PLAYER') return [{ code: 'PERSISTENT_OWNER_MUTATION_FORBIDDEN', property: 'column' }];
  const type = column[1].toUpperCase();
  const scalar = action.kind === 'table-set' ? action.value : action.amount;
  const bounds: Readonly<Record<string, readonly [number, number]>> = { TINYINT: [-128, 127], SMALLINT: [-32768, 32767], INTEGER: [-2147483648, 2147483647], BIGINT: [-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER] };
  let valid: boolean;
  if (scalar === null) valid = action.kind === 'table-set';
  else if (type === 'BOOLEAN') valid = typeof scalar === 'boolean';
  else if (type.startsWith('VARCHAR') || type === 'LONGVARCHAR') valid = typeof scalar === 'string' && (type === 'LONGVARCHAR' || scalar.length <= Number(column[2]));
  else if (Object.hasOwn(bounds, type)) valid = typeof scalar === 'number' && Number.isInteger(scalar) && scalar >= bounds[type][0] && scalar <= bounds[type][1];
  else valid = typeof scalar === 'number'; // Validated REAL/DOUBLE schema; runtime exact readback still applies.
  if (!valid) diagnostics.push({ code: 'PERSISTENT_COLUMN_VALUE_MISMATCH', property: action.kind === 'table-set' ? 'value' : 'amount' });
  return diagnostics;
}

/** Emit one compiler-owned hook; guard arithmetic/readback inside a SQL-only transaction. */
export function createDialoguePersistentMutationHook(value: DialoguePersistentMutation): HookDefinition & { action: DialoguePersistentMutation } {
  const decoded = decodeDialoguePersistentMutation(value);
  if (!decoded.action) throw new Error(decoded.diagnostics[0].code + ': ' + decoded.diagnostics[0].property);
  const action = decoded.action, literal = luaStringLiteral, player = 'player';
  const scalar = (value: DialogueMutationScalar | null) => value === null ? 'nil' : typeof value === 'string' ? literal(value) : String(value);
  const read = compileDialoguePersistentRead(observation(action)).lua!;
  const guarded = (call: string) => ['_dbTransaction(function()', '  local before = ' + read, '  ' + call, '  local after = ' + read, 'end)'];
  let body: string[];
  switch (action.kind) {
    case 'memory-set': body = [`_memSet(${player}, ${literal(action.key)}, ${scalar(action.value)})`]; break;
    case 'memory-increment': body = guarded(`_memIncrement(${player}, ${literal(action.key)}, ${action.amount})`); break;
    case 'flag-set': body = [`_flagSet(${player}, ${literal(action.flagName)}, ${action.value})`]; break;
    case 'reputation-set': body = [`_repSet(${player}, ${literal(action.npcId)}, ${action.value})`]; break;
    case 'reputation-add': body = guarded(`_repAdd(${player}, ${literal(action.npcId)}, ${action.amount})`); break;
    case 'reputation-reset': body = [`_repSet(${player}, ${literal(action.npcId)}, 0)`]; break;
    case 'cooldown-set': body = ['local now = luajava.bindClass("java.lang.System"):currentTimeMillis()',
      `if type(now) ~= "number" or now % 1 ~= 0 or now < 0 or now > ${Number.MAX_SAFE_INTEGER - action.durationMs} then error("PERSISTENT_CLOCK_REQUIRED", 0) end`,
      // Use the same observed clock for validation and binding; never read it twice.
      `_dbExec("MERGE INTO npc_cooldowns AS c USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(255)),CAST(? AS BIGINT))) AS v(p,id,n) ON c.player=v.p AND c.action_id=v.id WHEN MATCHED THEN UPDATE SET expires_at=v.n WHEN NOT MATCHED THEN INSERT(player,action_id,expires_at) VALUES(v.p,v.id,v.n)", ${player}, _moduleKey(${literal(action.actionId)}), now + ${action.durationMs})`]; break;
    case 'cooldown-clear': body = [`_cooldownClear(${player}, ${literal(action.actionId)})`]; break;
    case 'stock-initialize': body = guarded(`_stockInit(${literal(action.shopId)}, ${action.typeId}, ${action.count})`); break;
    case 'stock-add': body = guarded(`_stockAdd(${literal(action.shopId)}, ${action.typeId}, ${action.count})`); break;
    case 'stock-set': body = [`_stockSet(${literal(action.shopId)}, ${action.typeId}, ${action.count})`]; break;
    case 'world-set': body = [`_worldSet(${literal(action.key)}, ${scalar(action.value)})`]; break;
    case 'table-set': {
      const expected = scalar(action.value);
      body = ['_dbTransaction(function()', `_dbUpsert(${literal(action.table)}, "PLAYER", ${player}, ${literal(action.column)}, ${expected})`,
        `local observed = _dbGetPlayerValue(${literal(action.table)}, ${literal(action.column)}, ${player}, nil)`,
        `if observed ~= ${expected} then error("PERSISTENT_WRITE_MISMATCH", 0) end`, 'end)']; break;
    }
    case 'table-increment': body = guarded(`_dbIncrement(${literal(action.table)}, "PLAYER", ${player}, ${literal(action.column)}, ${action.amount})`); break;
  }
  body = [PERSISTENT_MUTATION_MARKER + JSON.stringify(action),
    ...(DIALOGUE_PERSISTENT_MUTATIONS[action.kind].scope === 'player' ? ['local player = _playerKey(dialogObject)'] : []), ...body, 'return 0'];
  let hash = 0;
  for (const character of body.join('\n')) hash = ((hash << 5) - hash + character.charCodeAt(0)) | 0;
  return { funcName: '_npc_store_' + action.kind.replaceAll('-', '_') + '_' + Math.abs(hash), parameterNames: [], body, action };
}

/** Recognize explicit metadata only when complete source/formals/bindings match; never execute imported source. */
export function readDialoguePersistentMutationHook(source: string, parameters: readonly string[], args: readonly string[]): DialoguePersistentMutation | null {
  const lines = source.split(/\r?\n/).map(line => line.trim());
  if (!lines[0].startsWith(PERSISTENT_MUTATION_MARKER)) {
    if (lines.some(line => line.startsWith(PERSISTENT_MUTATION_MARKER))) throw new Error('ALTERED_PERSISTENT_MUTATION_BODY');
    return null;
  }
  let data: unknown;
  try { data = JSON.parse(lines[0].slice(PERSISTENT_MUTATION_MARKER.length)); }
  catch { throw new Error('INVALID_PERSISTENT_MUTATION_METADATA'); }
  const decoded = decodeDialoguePersistentMutation(data);
  if (decoded.action === null) throw new Error('INVALID_PERSISTENT_MUTATION_METADATA');
  const hook = createDialoguePersistentMutationHook(decoded.action);
  if (parameters.length || args.length || lines.join('\n') !== hook.body.map(line => line.trim()).join('\n')) throw new Error('ALTERED_PERSISTENT_MUTATION_BODY');
  return decoded.action;
}
