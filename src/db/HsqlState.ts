/** @fileoverview HSQLDB-only API storage using the editor's qualified runtime profile. */
import { luaStringLiteral } from '../emitter/LuaText.js';
import { validateLuaIdentifier } from '../core/HookContract.js';
import { PERSISTENCE_TABLE_SCHEMAS, schemaColumns, sqlIdentifier } from './SqlSchema.js';
import { validatePersistenceScope, type PersistenceScope } from './PersistenceScope.js';
import { QUEST_INVOCATION_BINDING,
  questIdentity, questInteger, questRewardAmounts } from './QuestEffects.js';
import type { HookDefinition } from '../core/Hook.js';
import { emitDialoguePersistence, emitDialoguePersistenceWithSourceMap, type DialoguePersistence, type DialoguePersistenceFeature } from './DialoguePersistence.js';
import { createDialogueConditionHook, compileDialogueCondition, type DialogueCondition } from '../core/DialogueConditions.js';
import { createDialogueQuestAuthoringHook } from '../core/DialogueQuestAuthoring.js';
import { dialogueQuestActionFeatures, type DialogueQuestAction } from '../core/DialogueQuestActions.js';
import { createDialoguePersistentMutationHook, DIALOGUE_PERSISTENT_MUTATIONS, type DialoguePersistentMutation } from '../core/DialoguePersistentMutations.js';
import { createDialogueJournaledActionHook, dialogueJournaledActionFeatures, type DialogueJournaledAction } from '../core/DialogueJournaledActions.js';
import { createDialogueJournaledAuthoringHook } from '../core/DialogueJournaledAuthoring.js';
import { createDialogueDisplayHook, compileDialogueValueRead, type DialogueDisplay } from '../core/DialogueDisplays.js';
import { createDialogueRuntimeReadHook, type DialogueRuntimeRead } from '../core/DialogueVariables.js';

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
  /** Prepare an explicit SQL destination, validated against this world's schema at compilation. */
  runtimeReadHook(read: DialogueRuntimeRead): HookDefinition {
    return createDialogueRuntimeReadHook(read);
  }
  private readonly scope: PersistenceScope;
  private readonly tables = new Map<string, { columns: Map<string, string>; sql: string }>();
  private paidActivations = false;
  private questEffects = false;
  private dailyRewards = false;
  private questMemory = false;
  private questReputation = false;
  private readonly conditionFeatures = new Set<DialoguePersistenceFeature>();

  /** Select a live read's helpers without executing it; result 0 must lead to the declared unhooked message node. */
  displayHook(display: DialogueDisplay): HookDefinition {
    const hook = createDialogueDisplayHook(display);
    for (const feature of compileDialogueValueRead(hook.display.read).features) this.conditionFeatures.add(feature);
    return hook;
  }

  /**
   * Prepare a typed journaled economy action without executing effects or opening JDBC.
   * @param action Complete literal purchase, daily credit reward or paid activation.
   * @returns Owned hook metadata and one intent expression per native attachment.
   * @throws For invalid arguments; full compilation also validates the declared scope.
   * Ambiguous effects retain reconciliation barriers, never automatic retry.
   * @example db.journaledActionHook({ kind: 'daily-reward', actionId: 'bonus', credits: 100, durationMs: 86400000 });
   */
  journaledActionHook(action: DialogueJournaledAction): HookDefinition {
    const hook = createDialogueJournaledActionHook(action);
    for (const feature of dialogueJournaledActionFeatures(hook.action)) this.conditionFeatures.add(feature);
    return hook;
  }

  /** Prepare a literal SQL-only mutation and select its helpers; schema validation occurs at compilation. */
  mutationHook(action: DialoguePersistentMutation): HookDefinition {
    const hook = createDialoguePersistentMutationHook(action);
    for (const feature of DIALOGUE_PERSISTENT_MUTATIONS[hook.action.kind].features) this.conditionFeatures.add(feature);
    return hook;
  }

  /** Prepare a typed predicate and declare its required storage helpers; no read or JDBC I/O occurs. */
  conditionHook(condition: DialogueCondition, name?: string): HookDefinition {
    const hook = createDialogueConditionHook(condition, name);
    for (const feature of compileDialogueCondition(hook.condition!).features) this.conditionFeatures.add(feature);
    return hook;
  }

  /** Journal a credit bonus and rolling cooldown; repeated bound intents do not pay again. */
  dailyRewardHook(actionId: string, credits: number, seconds = 86400): HookDefinition {
    const id = questIdentity(actionId);
    const amount = questInteger(credits, 0, Number.MAX_SAFE_INTEGER);
    const duration = questInteger(seconds, 1, 2147483647) * 1000;
    this.dailyRewards = true;
    return createDialogueJournaledAuthoringHook({ kind: 'daily-reward', actionId: id, credits: amount, durationMs: duration }, 'api');
  }

  /**
   * Prepare a typed quest operation and select its required SQL helpers.
   * @param action Complete literal state, handover, completion or reward contract.
   * @returns An independent hook with explicit business metadata and owned bindings.
   * @throws For missing fields, invalid scalars or unsupported action properties.
   * No database is opened. Journal confirmation is not an atomic world save.
   * @example
   * const db = new HsqlState({ projectId: 'guild', moduleId: 'trader' });
   * const hook = db.questActionHook({ kind: 'quest-start', questId: 'delivery', step: 1 });
   */
  questActionHook(action: DialogueQuestAction): HookDefinition {
    const hook = createDialogueQuestAuthoringHook(action, 'api');
    if (action.kind !== 'quest-offer-status') this.questEffects = true;
    const features = dialogueQuestActionFeatures(hook.action);
    if (features.includes('quests')) this.conditionFeatures.add('quests');
    if (features.includes('memory')) this.questMemory = true;
    if (features.includes('reputation')) this.questReputation = true;
    return hook;
  }

  /** Start/resume a quest; explicitly starting a completed quest creates a new instance. */
  questStartHook(questId: string, step = 1): HookDefinition {
    return this.questActionHook({ kind: 'quest-start', questId: questIdentity(questId), step: questInteger(step, 0, 2147483647) });
  }

  /** Journal an explicit active quest step; no implicit objective validation. */
  questSetStepHook(questId: string, step: number): HookDefinition {
    return this.questActionHook({ kind: 'quest-set-step', questId: questIdentity(questId), step: questInteger(step, 0, 2147483647) });
  }

  /** Fail an active quest instance without delivering a reward. */
  questFailHook(questId: string): HookDefinition {
    return this.questActionHook({ kind: 'quest-fail', questId: questIdentity(questId) });
  }

  /** Save one inventory handover and its next step under one quest-instance receipt. */
  questHandoverHook(questId: string, operationId: string, item: number, count: number, nextStep: number): HookDefinition {
    return this.questActionHook({ kind: 'quest-handover', questId: questIdentity(questId), operationId: questIdentity(operationId),
      typeId: questInteger(item, 1, 32767), count: questInteger(count, 1, 2147483647), nextStep: questInteger(nextStep, 1, 2147483647) });
  }

  /** Journal completion and its reward; the caller must check mission objectives first. */
  questCompleteHook(questId: string, credits = 0, item = 0, count = 0): HookDefinition {
    const id = questIdentity(questId);
    const reward = questRewardAmounts(credits, item, count);
    return this.questActionHook({ kind: 'quest-complete', questId: id, credits: reward.credits, typeId: reward.item, count: reward.count });
  }

  /** Read module/player-scoped quest status; no implicit start or reward. */
  questStatusExpr(questId: string, receiver = 'dialogObject'): string {
    const id = luaStringLiteral(questIdentity(questId));
    const player = this.playerKey(receiver);
    this.questEffects = true;
    return `_questStatus(${player}, ${id})`;
  }

  /** Read the confirmed quest step, including journaled handovers. */
  questStepExpr(questId: string, receiver = 'dialogObject'): string {
    const id = luaStringLiteral(questIdentity(questId));
    const player = this.playerKey(receiver);
    this.questEffects = true;
    return `_questStep(${player}, ${id})`;
  }

  /** Include the shared payment/confirmation journal once for API paid world actions. */
  enablePaidActivations(): void {
    this.paidActivations = true;
  }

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
    return emitDialoguePersistence(this.declarationInput(), 'api').join('\n');
  }

  /** Declaration-owned chunks in authored table order; does not open a database. */
  emitInitWithSourceMap() {
    return emitDialoguePersistenceWithSourceMap(this.declarationInput(), 'api');
  }

  /** Snapshot validated configuration without opening JDBC or exposing mutable state. */
  declaration(): DialoguePersistence {
    const input = this.declarationInput();
    return { ...input, scope: { ...input.scope },
      tables: [...input.tables].sort((a, b) => a.name < b.name ? -1 : 1), features: [...input.features].sort() };
  }

  private declarationInput(): DialoguePersistence {
    return { profile: 'hsqldb-world/v1', scope: this.scope,
      tables: [...this.tables].map(([name, table]) => ({ name, columns: table.sql })),
      features: [...new Set([...(this.questEffects ? ['quests', 'quest-effects'] as const : []),
        ...(this.paidActivations ? ['paid-activation'] as const : []), ...(this.dailyRewards ? ['daily-reward'] as const : []),
        ...(this.questMemory ? ['memory'] as const : []), ...(this.questReputation ? ['reputation'] as const : []), ...this.conditionFeatures])] };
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
