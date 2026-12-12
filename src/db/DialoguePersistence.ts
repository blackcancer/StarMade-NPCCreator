/** Explicit world-bound HSQLDB declarations, shared by both authoring adapters. */
import { validatePersistenceScope, type PersistenceScope } from './PersistenceScope.js';
import { PERSISTENCE_TABLE_SCHEMAS, schemaColumns, sqlIdentifier } from './SqlSchema.js';
import { luaStringLiteral } from '../emitter/LuaText.js';
import { emitHsqlConnection, HSQL_STORAGE_HELPERS } from './HsqlRuntime.js';
import { emitQuestStore, QUEST_STATE_HELPERS, emitQuestEffects } from './QuestEffects.js';
import { emitEffectJournal } from './EffectJournal.js';
import { emitPaidActivationRuntime, emitPaidBlockActivationAdapter } from './PaidActivation.js';
import { emitStockPurchaseRuntime } from './StockPurchase.js';
import { emitDailyRewardRuntime } from './DailyReward.js';
import { MEMORY_HELPERS, REP_HELPERS, COOLDOWN_HELPERS, STOCK_HELPERS, WORLD_HELPERS } from './PersistenceHelpers.js';
import type { NativeDeclarationFragment } from '../core/NativeDialogueProgram.js';

export const DIALOGUE_PERSISTENCE_FEATURES = Object.freeze(['memory', 'quests', 'quest-effects',
  'reputation', 'cooldowns', 'stock', 'stock-purchases', 'paid-activation', 'world-state', 'daily-reward', 'campaigns'] as const);
export type DialoguePersistenceFeature = typeof DIALOGUE_PERSISTENCE_FEATURES[number];
export interface DialoguePersistence {
  readonly profile: 'hsqldb-world/v1';
  readonly scope: Readonly<PersistenceScope>;
  readonly tables: readonly { readonly name: string; readonly columns: string }[];
  readonly features: readonly DialoguePersistenceFeature[];
}
export const DIALOGUE_PERSISTENCE_LIMITS = Object.freeze({ tables: 128, schema: 16384 });
export interface DialoguePersistenceDiagnostic { readonly code: string; readonly property: string }

/** One diagnostic path convention for declarations, adapters and compilation input. */
export function dialoguePersistenceProperty(property: string): string {
  return property ? 'persistence.' + property : 'persistence';
}

/** Decode data, never JDBC. Unknown scopes, sources and tables are not guessed. */
export function decodeDialoguePersistence(value: unknown): {
  persistence: DialoguePersistence | null; diagnostics: DialoguePersistenceDiagnostic[];
} {
  return decodeDeclaration(value, DIALOGUE_PERSISTENCE_LIMITS.tables);
}

function decodeDeclaration(value: unknown, tableLimit: number): {
  persistence: DialoguePersistence | null; diagnostics: DialoguePersistenceDiagnostic[];
} {
  const diagnostics: DialoguePersistenceDiagnostic[] = [];
  const report = (code: string, property: string) => { diagnostics.push({ code, property }); };
  const record = (candidate: unknown, names: readonly string[], path: string): Record<string, unknown> => {
    if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) { report('EXPECTED_OBJECT', path); return {}; }
    const data = candidate as Record<string, unknown>;
    for (const key of Object.keys(data)) if (!names.includes(key)) report('UNSUPPORTED_PROPERTY', path ? path + '.' + key : key);
    return data;
  };
  const list = (candidate: unknown, limit: number, path: string): unknown[] => {
    if (!Array.isArray(candidate)) { report('EXPECTED_ARRAY', path); return []; }
    if (candidate.length > limit) { report('PERSISTENCE_DECLARATION_LIMIT', path); return []; }
    return candidate;
  };
  const data = record(value, ['profile', 'scope', 'tables', 'features'], '');
  if (data.profile !== 'hsqldb-world/v1') report('UNSUPPORTED_PERSISTENCE_PROFILE', 'profile');
  const declaredScope = record(data.scope, ['projectId', 'moduleId'], 'scope');
  let scope: PersistenceScope = { projectId: '', moduleId: '' };
  try { scope = validatePersistenceScope(declaredScope); } catch { report('INVALID_PERSISTENCE_SCOPE', 'scope'); }
  const seen = new Set<string>();
  const tables: { name: string; columns: string }[] = [];
  for (const [i, entry] of list(data.tables, tableLimit, 'tables').entries()) {
    const path = `tables.${i}`;
    const table = record(entry, ['name', 'columns'], path);
    try {
      if (typeof table.name !== 'string') throw new Error('identifier');
      const name = sqlIdentifier(table.name).slice(1, -1);
      if (Object.hasOwn(PERSISTENCE_TABLE_SCHEMAS, name) || ['NPC_CREATOR_IDENTITY_CONTRACT', 'NPC_CREATOR_MIGRATIONS'].includes(name)) {
        report('RESERVED_PERSISTENCE_TABLE', path + '.name'); continue;
      }
      if (seen.has(name)) { report('DUPLICATE_PERSISTENCE_TABLE', path + '.name'); continue; }
      seen.add(name);
      if (typeof table.columns !== 'string') throw new Error('schema');
      tables.push({ name, columns: schemaColumns(table.columns) });
    } catch { report('INVALID_PERSISTENCE_TABLE', path); }
  }
  const features: DialoguePersistenceFeature[] = [];
  for (const [i, entry] of list(data.features, DIALOGUE_PERSISTENCE_FEATURES.length, 'features').entries()) {
    if (typeof entry !== 'string' || !(DIALOGUE_PERSISTENCE_FEATURES as readonly string[]).includes(entry)) {
      report('UNSUPPORTED_PERSISTENCE_FEATURE', `features.${i}`); continue;
    }
    const feature = entry as DialoguePersistenceFeature;
    if (features.includes(feature)) report('DUPLICATE_PERSISTENCE_FEATURE', `features.${i}`);
    else features.push(feature);
  }
  for (const [effect, required] of [['quest-effects', 'quests'], ['stock-purchases', 'stock']] as const) {
    if (features.includes(effect) && !features.includes(required)) report('PERSISTENCE_DEPENDENCY_REQUIRED', 'features');
  }
  return { persistence: diagnostics.length ? null : { profile: 'hsqldb-world/v1', scope,
    tables: tables.sort((a, b) => a.name < b.name ? -1 : 1), features: features.sort() }, diagnostics };
}

/** Emit only the selected world's qualified runtime; no path or driver override. */
export function emitDialoguePersistence(value: DialoguePersistence, presentation: 'api' | 'visual' | 'canonical' = 'canonical', batchReads = presentation === 'canonical'): string[] {
  return emitDialoguePersistenceWithSourceMap(value, presentation, batchReads).lines;
}

/** Track declaration/helper ownership while emitting; no JDBC or source parsing. */
export function emitDialoguePersistenceWithSourceMap(value: DialoguePersistence, presentation: 'api' | 'visual' | 'canonical' = 'canonical', batchReads = presentation === 'canonical'): {
  lines: string[]; fragments: NativeDeclarationFragment[];
} {
  if (!['api', 'visual', 'canonical'].includes(presentation)) throw new Error('UNSUPPORTED_PERSISTENCE_PRESENTATION');
  // Existing authoring callers retain their precise SQL validation errors.
  if (presentation !== 'canonical') for (const table of value.tables) {
    sqlIdentifier(table.name); schemaColumns(table.columns);
  }
  const decoded = decodeDeclaration(value, presentation === 'canonical' ? DIALOGUE_PERSISTENCE_LIMITS.tables : Number.MAX_SAFE_INTEGER);
  if (!decoded.persistence) throw new Error(decoded.diagnostics[0].code + ': ' + decoded.diagnostics[0].property);
  const declaration = decoded.persistence;
  const visual = presentation === 'visual';
  const mappedDeclaration = presentation === 'canonical' ? declaration : value;
  // Legacy presentations keep declaration order; canonical IR is deterministic.
  const tables = presentation === 'canonical' ? declaration.tables
    : value.tables.map(raw => declaration.tables.find(table => table.name === sqlIdentifier(raw.name).slice(1, -1))!);
  const has = (feature: DialoguePersistenceFeature) => declaration.features.includes(feature);
  // Compilation selects its explicit SQL read profile. Default legacy
  // presentations retain their independently frozen executable byte contracts.
  const lines = emitHsqlConnection(declaration.scope, tables.map(table => table.name), batchReads);
  const fragments: NativeDeclarationFragment[] = ['persistence.profile', 'persistence.scope.projectId', 'persistence.scope.moduleId']
    .map(property => ({ property, startChunk: 0, endChunk: lines.length }));
  const push = (properties: readonly string[], ...chunks: string[]) => {
    const startChunk = lines.length; lines.push(...chunks);
    for (const property of properties) fragments.push({ property, startChunk, endChunk: lines.length });
  };
  const feature = (name: DialoguePersistenceFeature, ...chunks: string[]) =>
    push(['persistence.features.' + mappedDeclaration.features.indexOf(name)], ...chunks);
  const tableBlock = (name: string, columns: string) => [
    `_dbExec(${luaStringLiteral('CREATE CACHED TABLE IF NOT EXISTS ' + sqlIdentifier(name) + ' (' + schemaColumns(columns) + ')')})`, '',
  ];
  if (visual && has('quests')) feature('quests', emitQuestStore());
  if (visual && has('memory')) feature('memory', ...tableBlock('npc_memory', PERSISTENCE_TABLE_SCHEMAS.NPC_MEMORY));
  for (const table of tables) {
    const index = mappedDeclaration.tables.findIndex(raw => sqlIdentifier(raw.name).slice(1, -1) === table.name);
    push(['persistence.tables.' + index + '.name', 'persistence.tables.' + index + '.columns'], ...tableBlock(table.name, table.columns));
  }
  if (visual && tables.length) lines.push('');
  push(['persistence'], ...HSQL_STORAGE_HELPERS);
  if (visual) lines.push('');
  if (!visual && has('quests')) feature('quests', emitQuestStore());
  if (has('quests')) feature('quests', ...QUEST_STATE_HELPERS);
  if (!visual && has('memory')) feature('memory', ...tableBlock('npc_memory', PERSISTENCE_TABLE_SCHEMAS.NPC_MEMORY));
  if (has('memory')) feature('memory', ...MEMORY_HELPERS);
  if (has('reputation')) feature('reputation', ...tableBlock('npc_reputation', PERSISTENCE_TABLE_SCHEMAS.NPC_REPUTATION), ...REP_HELPERS);
  if (has('cooldowns')) feature('cooldowns', ...tableBlock('npc_cooldowns', PERSISTENCE_TABLE_SCHEMAS.NPC_COOLDOWNS), ...COOLDOWN_HELPERS);
  if (has('stock')) feature('stock', ...tableBlock('npc_shop_stock', PERSISTENCE_TABLE_SCHEMAS.NPC_SHOP_STOCK), ...STOCK_HELPERS);
  const journalFeatures = (['stock-purchases', 'quest-effects', 'paid-activation', 'daily-reward', 'campaigns'] as const).filter(has);
  if (journalFeatures.length) push(journalFeatures.map(name => 'persistence.features.' + mappedDeclaration.features.indexOf(name)), emitEffectJournal());
  if (has('paid-activation')) feature('paid-activation', emitPaidActivationRuntime(), emitPaidBlockActivationAdapter());
  if (has('stock-purchases')) feature('stock-purchases', emitStockPurchaseRuntime());
  if (has('quest-effects')) feature('quest-effects', emitQuestEffects());
  if (has('daily-reward')) feature('daily-reward', emitDailyRewardRuntime());
  if (has('world-state')) feature('world-state', ...tableBlock('npc_world_state', PERSISTENCE_TABLE_SCHEMAS.NPC_WORLD_STATE), ...WORLD_HELPERS);
  return { lines, fragments };
}

const visualFeatures = Object.freeze({ usesHsqlMemory: 'memory', usesQuestTable: 'quests', usesQuestEffects: 'quest-effects',
  usesReputation: 'reputation', usesCooldowns: 'cooldowns', usesShopStock: 'stock', usesStockPurchases: 'stock-purchases',
  usesPaidActivations: 'paid-activation', usesDailyRewards: 'daily-reward', usesWorldState: 'world-state', usesCampaigns: 'campaigns' } as const);
export type DialoguePersistenceVisualSource = {
  readonly dbTables: ReadonlyMap<string, unknown>;
} & { readonly [K in keyof typeof visualFeatures]?: boolean };

/** Collect explicit visual declarations; detached actions cannot enable features. */
export function dialoguePersistenceFromVisual(state: DialoguePersistenceVisualSource, scope: unknown): DialoguePersistence | null {
  const features: DialoguePersistenceFeature[] = [];
  for (const flag of Object.keys(visualFeatures) as (keyof typeof visualFeatures)[]) {
    const value = state[flag];
    if (value !== undefined && typeof value !== 'boolean') throw new Error('INVALID_PERSISTENCE_FEATURE_FLAG: ' + flag);
    if (value) features.push(visualFeatures[flag]);
  }
  if (!features.length && !state.dbTables.size) return null;
  const declaredScope = validatePersistenceScope(scope);
  const suppliedScope = Object.assign({}, scope);
  if (Array.isArray(scope) || Object.keys(suppliedScope).some(key => !['projectId', 'moduleId'].includes(key))) {
    throw new Error('UNSUPPORTED_PERSISTENCE_SCOPE_PROPERTY');
  }
  return { profile: 'hsqldb-world/v1', scope: declaredScope, features,
    tables: [...state.dbTables].map(([name, table]) => {
      if (table === null || typeof table !== 'object' || Array.isArray(table)
          || Object.keys(table).some(key => key !== 'cols') || !('cols' in table) || typeof table.cols !== 'string') {
        throw new Error('INVALID_PERSISTENCE_TABLE_DECLARATION');
      }
      return { name, columns: table.cols };
    }) };
}
