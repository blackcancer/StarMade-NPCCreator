/** @fileoverview Workspace compilation with a strict, unambiguous entry point. */
import { createGenerator } from './generator/core.js';
import { getMissingConnectedVariables } from './varSync.js';
import { t } from './i18n.js';
import { getFailedRecovery } from './workspaceImport.js';
import { PERSISTENCE_TABLE_SCHEMAS, sqlIdentifier } from '../../src/db/SqlSchema.ts';
import { runtimeVariableName } from '../../src/emitter/RuntimeVariables.ts';
import { assertImportConversion } from './importConversion.js';

/**
 * Compile a Blockly workspace; invalid graphs throw, never return success text.
 * @param {import('blockly').Workspace} workspace Source workspace.
 * @param {string} scriptName Header name.
 * @returns {{lua:string,state:Object}} Validated Lua and its isolated generation state.
 * @throws {Error} If the entry point, references or generated graph are invalid.
 */
export function compileWorkspace(workspace, scriptName) {
  if (getFailedRecovery(workspace)) {
    throw new Error('WORKSPACE_RECOVERY_REQUIRED: Export the recovery workspace before generating Lua.');
  }
  assertImportConversion(workspace);
  const generator = createGenerator();
  const { state, processActionBlock } = generator;

  const allBlocks = workspace.getAllBlocks(false);

  const roots = workspace.getTopBlocks(false).filter(b =>
    b.type === 'npc_greeting' || b.type === 'npc_cond_greeting');
  const activeRoots = roots.filter(b => b.isEnabled());
  if (activeRoots.length !== 1) {
    throw new Error(activeRoots.length > 1
      ? 'MULTIPLE_ROOTS: Keep exactly one enabled top-level greeting.'
      : 'MISSING_ROOT: Add an enabled top-level greeting.');
  }

  const enabledBlocks = allBlocks.filter(b => b.isEnabled() && !b.getInheritedDisabled());
  for (const b of enabledBlocks) if (b.type === 'npc_sqlite_get') {
    state.runtimeVariables.add(runtimeVariableName(b.getFieldValue('VAR')));
  }
  // Disabled declarations must not satisfy active variable references.
  const missingVars = getMissingConnectedVariables(enabledBlocks);
  if (missingVars.length > 0)
    throw new Error(t('Undefined variable references: {vars}. Add matching Variable block(s).', { vars: missingVars.join(', ') }));

  // Enabled standalone declarations are explicit requests, even without consumers.
  const tableNames = new Set();
  for (const b of enabledBlocks) {
    if (b.type === 'npc_lua_var') {
      const name = String(b.getFieldValue('NAME') || '').trim();
      if (!name) continue;
      if (state.runtimeVariables.has(name)) throw new Error('AMBIGUOUS_RUNTIME_VARIABLE: ' + name);
      state.luaVars.push({
        name,
        mode:  b.getFieldValue('MODE')  || 'raw',
        value: b.getFieldValue('VALUE') || '',
      });
    }
    if (b.type === 'npc_sqlite_table') {
      const name = sqlIdentifier(b.getFieldValue('TABLE')).slice(1, -1);
      if (tableNames.has(name)) throw new Error('DUPLICATE_PERSISTENCE_TABLE: ' + name);
      if (Object.hasOwn(PERSISTENCE_TABLE_SCHEMAS, name)) throw new Error('RESERVED_PERSISTENCE_TABLE: ' + name);
      tableNames.add(name);
      state.dbTables.set(b.getFieldValue('TABLE'), { cols: b.getFieldValue('COLS') });
    }
  }

  processActionBlock(activeRoots[0], null);

  // Use actual dispatch: detached blocks and unsupported successor connections
  // are drafts, not runtime dependencies. Blockly inherited disabling also
  // excludes conditions/actions nested under disabled choices or parents.
  const visited = allBlocks.filter(b => state.visitedBlocks.has(b) && !b.getInheritedDisabled());
  if (visited.some(b => !b.isEnabled() && b.outputConnection)) {
    throw new Error('DISABLED_CONDITION: Enable or disconnect a condition used by an active action.');
  }
  const usedBlocks = visited.filter(b => b.isEnabled());
  const declaredTables = new Set([...state.dbTables.keys()].map(sqlIdentifier));
  for (const b of usedBlocks) {
    if (['npc_sqlite_get','npc_sqlite_set','npc_sqlite_increment','npc_cond_sqlite_value',
      'npc_cond_sqlite_exists','npc_cond_sqlite_number','npc_cond_sqlite_text'].includes(b.type) &&
      !declaredTables.has(sqlIdentifier(b.getFieldValue('TABLE')))) {
      throw new Error('UNDECLARED_PERSISTENCE_TABLE: Add an enabled table declaration for ' + b.getFieldValue('TABLE'));
    }
  }
  const uses = (...types) => usedBlocks.some(b => types.includes(b.type));
  const rewards = usedBlocks.filter(b => b.type === 'npc_quest_reward');
  state.usesPaidActivations = uses('npc_paid_activate');

  state.usesHsqlMemory = uses('npc_memory_set','npc_memory_increment','npc_cond_memory_number','npc_cond_memory_text',
    'npc_cond_memory_exists','npc_flag_set','npc_check_flag_db','npc_cond_flag_db') ||
    rewards.some(b => !!b.getFieldValue('FLAG_NAME'));

  state.usesQuestEffects = uses('npc_quest_start','npc_quest_set_step','npc_quest_complete',
    'npc_quest_fail','npc_quest_offer','npc_quest_offer_advanced','npc_quest_reward') ||
    usedBlocks.some(b => b.type === 'npc_take_item' && !!b.getFieldValue('QUEST_ID'));
  state.usesQuestTable = uses('npc_quest_reward','npc_quest_start','npc_quest_set_step','npc_quest_complete',
           'npc_quest_fail','npc_quest_offer','npc_quest_offer_advanced','npc_quest_require_status',
           'npc_quest_require_step','npc_cond_quest_status','npc_cond_quest_step') || state.usesQuestEffects;

  state.usesReputation = uses('npc_rep_add','npc_rep_set','npc_cond_rep','npc_check_rep','npc_get_rep','npc_rep_reset') ||
    rewards.some(b => !!b.getFieldValue('NPC_ID') && Number(b.getFieldValue('REP_DELTA') || 0) !== 0);

  state.usesCooldowns = uses('npc_cooldown_set','npc_cooldown_clear','npc_cond_cooldown','npc_cond_cooldown_remaining','npc_check_cooldown','npc_get_cooldown_remaining') ||
    usedBlocks.some(b => b.type === 'npc_stock_sell' && !!b.getFieldValue('COOLDOWN_ID'));

  state.usesShopStock = uses('npc_stock_init','npc_stock_sell','npc_stock_add','npc_stock_reset','npc_get_stock','npc_check_stock','npc_cond_stock');
  state.usesStockPurchases = uses('npc_stock_sell');

  state.usesWorldState = uses('npc_world_set','npc_world_get','npc_get_world','npc_check_world','npc_cond_world');
  const lua = generator.emitLua(scriptName, {
    projectId: activeRoots[0].getFieldValue('PROJECT_ID'),
    moduleId: activeRoots[0].getFieldValue('MODULE_ID'),
  });
  return { lua, state };
}

/** Compatibility string API; every call still allocates its own context. */
export function generateWorkspaceLua(workspace, scriptName) {
  return compileWorkspace(workspace, scriptName).lua;
}
