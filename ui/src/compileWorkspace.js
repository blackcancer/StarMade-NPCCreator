/** @fileoverview Workspace compilation with a strict, unambiguous entry point. */
import { resetState, _state } from './generator/state.js';
import { emitLua } from './generator/emitter.js';
import { processActionBlock } from './generator/core.js';
import { getMissingConnectedVariables } from './varSync.js';
import { t } from './i18n.js';
import { getFailedRecovery } from './workspaceImport.js';

/**
 * Compile a Blockly workspace; invalid graphs throw, never return success text.
 * @param {import('blockly').Workspace} workspace Source workspace.
 * @param {string} scriptName Header name.
 * @returns {string} Validated Lua source.
 * @throws {Error} If the entry point, references or generated graph are invalid.
 */
export function generateWorkspaceLua(workspace, scriptName) {
  if (getFailedRecovery(workspace)) {
    throw new Error('WORKSPACE_RECOVERY_REQUIRED: Export the recovery workspace before generating Lua.');
  }
  resetState();

  const allBlocks = workspace.getAllBlocks(false);

  const roots = workspace.getTopBlocks(false).filter(b =>
    b.type === 'npc_greeting' || b.type === 'npc_cond_greeting');
  const activeRoots = roots.filter(b => b.isEnabled());
  if (activeRoots.length !== 1) {
    throw new Error(activeRoots.length > 1
      ? 'MULTIPLE_ROOTS: Keep exactly one enabled top-level greeting.'
      : 'MISSING_ROOT: Add an enabled top-level greeting.');
  }

  // Validate variable references
  const missingVars = getMissingConnectedVariables(allBlocks);
  if (missingVars.length > 0)
    throw new Error(t('Undefined variable references: {vars}. Add matching Variable block(s).', { vars: missingVars.join(', ') }));

  // Collect standalone lua vars + sqlite tables
  for (const b of allBlocks) {
    if (b.type === 'npc_lua_var') {
      const name = String(b.getFieldValue('NAME') || '').trim();
      if (!name) continue;
      _state.luaVars.push({
        name,
        mode:  b.getFieldValue('MODE')  || 'raw',
        value: b.getFieldValue('VALUE') || '',
      });
    }
    if (b.type === 'npc_sqlite_table') {
      _state.dbTables.set(b.getFieldValue('TABLE'), { cols: b.getFieldValue('COLS') });
    }
  }

  // Detect DB subsystems
  const uses = (...types) => allBlocks.some(b => types.includes(b.type));

  if (uses('npc_memory_set','npc_memory_increment','npc_cond_memory_number','npc_cond_memory_text',
           'npc_cond_memory_exists','npc_quest_start','npc_quest_set_step','npc_quest_complete',
           'npc_quest_fail','npc_quest_offer','npc_quest_offer_advanced','npc_quest_require_status',
           'npc_quest_require_step','npc_cond_quest_status','npc_cond_quest_step'))
    { _state.usesHsqlMemory = true; _state.usesQuestTable = true; }

  if (uses('npc_rep_add','npc_rep_set','npc_cond_rep','npc_check_rep','npc_get_rep','npc_rep_reset'))
    _state.usesReputation = true;

  if (uses('npc_cooldown_set','npc_cooldown_clear','npc_cond_cooldown','npc_check_cooldown','npc_get_cooldown_remaining'))
    _state.usesCooldowns = true;

  if (uses('npc_stock_init','npc_stock_sell','npc_stock_add','npc_stock_reset','npc_get_stock','npc_check_stock','npc_cond_stock'))
    _state.usesShopStock = true;

  if (uses('npc_world_set','npc_world_get','npc_get_world','npc_check_world','npc_cond_world'))
    _state.usesWorldState = true;

  if (uses('npc_flag_set','npc_check_flag_db','npc_cond_flag_db'))
    _state.usesHsqlMemory = true;

  processActionBlock(activeRoots[0], null);
  return emitLua(scriptName);
}
