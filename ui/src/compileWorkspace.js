/** @fileoverview Workspace compilation with a strict, unambiguous entry point. */
import { createGenerator } from './generator/core.js';
import { getMissingConnectedVariables } from './varSync.js';
import { t } from './i18n.js';
import { getFailedRecovery } from './workspaceImport.js';
import { PERSISTENCE_TABLE_SCHEMAS, sqlIdentifier } from '../../src/db/SqlSchema.ts';
import { runtimeVariableName } from '../../src/emitter/RuntimeVariables.ts';
import { assertImportConversion } from './importConversion.js';
import { compileDialogueValueRead } from '../../src/core/DialogueDisplays.ts';
import { projectCampaignBundle } from '../../src/project/NpcProject.ts';
import { isDialogueRootBlock } from './resultRoutes.js';
import { readBlockData } from './generator/helpers.js';

/**
 * Compile a Blockly workspace; invalid graphs throw, never return success text.
 * @param {import('blockly').Workspace} workspace Source workspace.
 * @param {string} scriptName Header name.
 * @param {{project?:import('../../src/project/ProjectTypes.ts').NpcProject,dialogueId?:string}} [context] Complete business authority and explicit dialogue selection for central quest references.
 * @returns {{lua:string,state:Object,sourceMap:Array,declarationSourceMap:Array}} Validated Lua, isolated state and separate node/document source spans.
 * @throws {Error} If the entry point, references or generated graph are invalid.
 */
export function compileWorkspace(workspace, scriptName, context = {}) {
  if (getFailedRecovery(workspace)) {
    throw new Error('WORKSPACE_RECOVERY_REQUIRED: Export the recovery workspace before generating Lua.');
  }
  assertImportConversion(workspace);
  let generator = createGenerator();
  let { state, processActionBlock } = generator;

  const allBlocks = workspace.getAllBlocks(false);

  const roots = workspace.getTopBlocks(false).filter(isDialogueRootBlock);
  const activeRoots = roots.filter(b => b.isEnabled());
  if (activeRoots.length !== 1) {
    throw new Error(activeRoots.length > 1
      ? 'MULTIPLE_ROOTS: Keep exactly one enabled top-level greeting.'
      : 'MISSING_ROOT: Add an enabled top-level greeting.');
  }

  const enabledBlocks = allBlocks.filter(b => b.isEnabled() && !b.getInheritedDisabled());
  const configureGraph = current => {
    for (const block of allBlocks) {
      const id = readBlockData(block).graphNodeId;
      if (id === undefined) continue;
      if (typeof id !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(id) || current.graphDefinitions.has(id)) throw new Error('INVALID_GRAPH_DEFINITION');
      if (block.getParent() && block.getParent().type !== 'npc_graph_root') throw new Error('NESTED_GRAPH_DEFINITION');
      current.graphDefinitions.set(id, block);
    }
  };
  configureGraph(state);
  const dispatchGraph = () => {
    processActionBlock(activeRoots[0], null);
    for (let cursor = 0; cursor < state.graphPending.length; cursor++) {
      const block = state.graphPending[cursor], reserved = state.blockNodes.get(block);
      const actual = processActionBlock(block, null);
      if (actual !== reserved || state.graphReservations.has(block)) throw new Error('UNSUPPORTED_GRAPH_DEFINITION');
      state.graphPlaceholders.delete(reserved);
    }
  };
  const declarationError = (error, block, property) => {
    Object.assign(error, { blockId: block.id, property }); throw error;
  };
  for (const block of enabledBlocks) if (block.type === 'npc_campaign_transition' && isDialogueRootBlock(block) && block.getParent()) {
    declarationError(new Error('NESTED_CAMPAIGN_ROOT'), block, 'campaignRoot');
  }
  const rootOf = block => {
    let root = block;
    while (root.getParent()) root = root.getParent();
    return root;
  };
  for (const b of enabledBlocks) if (b.type === 'npc_sqlite_get' && rootOf(b) === activeRoots[0]) {
    try { state.runtimeVariables.add(runtimeVariableName(b.getFieldValue('VAR'))); }
    catch (error) { declarationError(error, b, 'runtimeRead.variable'); }
  }

  // Enabled standalone declarations are explicit requests, even without consumers.
  const tableNames = new Set();
  for (const b of enabledBlocks) {
    if (b.type === 'npc_lua_var') {
      const name = String(b.getFieldValue('NAME') || '').trim();
      if (!name) continue;
      state.luaVars.push({
        name,
        mode:  b.getFieldValue('MODE')  || 'raw',
        value: b.getFieldValue('VALUE') || '',
      });
    }
    if (b.type === 'npc_sqlite_table') {
      try {
        const name = sqlIdentifier(b.getFieldValue('TABLE')).slice(1, -1);
        if (tableNames.has(name)) throw new Error('DUPLICATE_PERSISTENCE_TABLE: ' + name);
        if (Object.hasOwn(PERSISTENCE_TABLE_SCHEMAS, name)) throw new Error('RESERVED_PERSISTENCE_TABLE: ' + name);
        tableNames.add(name);
        state.dbTables.set(b.getFieldValue('TABLE'), { cols: b.getFieldValue('COLS') });
      } catch (error) { declarationError(error, b, 'persistence.tables'); }
    }
  }

  dispatchGraph();

  // An unsupported successor is a draft even when physically connected. If
  // tentative destinations included such a reader, rebuild with actual dispatch
  // ownership so earlier bindings cannot accidentally read that draft's slot.
  const destinations = new Set(enabledBlocks.filter(b => b.type === 'npc_sqlite_get' && state.visitedBlocks.has(b))
    .map(b => runtimeVariableName(b.getFieldValue('VAR'))));
  if (state.runtimeVariables.size !== destinations.size || [...state.runtimeVariables].some(name => !destinations.has(name))) {
    const previous = state;
    generator = createGenerator(); ({ state, processActionBlock } = generator);
    state.luaVars = previous.luaVars; state.dbTables = previous.dbTables; state.runtimeVariables = destinations;
    configureGraph(state); dispatchGraph();
  }
  for (const b of enabledBlocks) if (b.type === 'npc_lua_var' && state.runtimeVariables.has(String(b.getFieldValue('NAME') || '').trim()))
    declarationError(new Error('AMBIGUOUS_RUNTIME_VARIABLE: ' + b.getFieldValue('NAME')), b, 'variables.name');

  // Use actual dispatch: detached blocks and unsupported successor connections
  // are drafts, not runtime dependencies. Blockly inherited disabling also
  // excludes conditions/actions nested under disabled choices or parents.
  const visited = allBlocks.filter(b => state.visitedBlocks.has(b) && !b.getInheritedDisabled());
  if (visited.some(b => !b.isEnabled() && b.outputConnection)) {
    throw new Error('DISABLED_CONDITION: Enable or disconnect a condition used by an active action.');
  }
  const usedBlocks = visited.filter(b => b.isEnabled());
  const references = enabledBlocks.filter(b => b.type === 'npc_var_ref' && state.visitedBlocks.has(b.getParent()));
  const missingVars = getMissingConnectedVariables([...usedBlocks, ...references, ...enabledBlocks.filter(b => b.type === 'npc_lua_var')]);
  if (missingVars.length > 0) {
    const owner = references.find(b => missingVars.includes(String(b.getFieldValue('NAME') || '').trim()));
    declarationError(new Error(t('Undefined variable references: {vars}. Add matching Variable block(s).', { vars: missingVars.join(', ') })), owner, 'variable.name');
  }
  const declaredTables = new Set([...state.dbTables.keys()].map(sqlIdentifier));
  for (const b of usedBlocks) {
    if (['npc_sqlite_get','npc_sqlite_set','npc_sqlite_increment','npc_cond_sqlite_value',
      'npc_cond_sqlite_exists','npc_cond_sqlite_number','npc_cond_sqlite_text'].includes(b.type) &&
      !declaredTables.has(sqlIdentifier(b.getFieldValue('TABLE')))) {
      declarationError(new Error('UNDECLARED_PERSISTENCE_TABLE: Add an enabled table declaration for ' + b.getFieldValue('TABLE')), b, 'persistence.tables');
    }
  }
  const uses = (...types) => usedBlocks.some(b => types.includes(b.type));
  const rewards = usedBlocks.filter(b => b.type === 'npc_quest_reward');
  state.usesPaidActivations = uses('npc_paid_activate');
  state.usesDailyRewards = uses('npc_daily_reward');
  const campaignBlocks = usedBlocks.filter(block => block.type === 'npc_campaign_transition');
  state.usesCampaigns = campaignBlocks.length > 0;
  if (state.usesCampaigns) {
    try {
      if (!context.project) throw new Error('WORKSPACE_CAMPAIGN_CONTEXT_REQUIRED');
      state.campaigns = projectCampaignBundle(context.project, context.dialogueId, campaignBlocks.map(block => block.getFieldValue('QUEST_REF')));
    } catch (error) { declarationError(error, campaignBlocks[0], 'action.questId'); }
  }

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
  // Structured displays own their dependencies; a preset block type cannot
  // stand in for their read contract. Disabled drafts request no helpers.
  const displayFlags = { memory: 'usesHsqlMemory', quests: 'usesQuestTable', reputation: 'usesReputation',
    cooldowns: 'usesCooldowns', stock: 'usesShopStock', 'world-state': 'usesWorldState' };
  for (const node of state.nodes) if (!node.disabled && node.display) {
    for (const feature of compileDialogueValueRead(node.display.read).features) state[displayFlags[feature]] = true;
  }
  const declarationOrigins = new Map([['persistence', activeRoots[0].id]]);
  if (state.usesCampaigns) declarationOrigins.set('campaigns', campaignBlocks[0].id);
  let variableIndex = 0, tableIndex = 0;
  for (const block of enabledBlocks) {
    if (block.type === 'npc_lua_var' && String(block.getFieldValue('NAME') || '').trim()) {
      declarationOrigins.set('variables.' + variableIndex++, block.id);
    }
    if (block.type === 'npc_sqlite_table') declarationOrigins.set('persistence.tables.' + tableIndex++, block.id);
  }
  const { lua, sourceMap, declarationSourceMap } = generator.emitLuaWithSourceMap(scriptName, {
    projectId: activeRoots[0].getFieldValue('PROJECT_ID'),
    moduleId: activeRoots[0].getFieldValue('MODULE_ID'),
  }, { declarationOrigins });
  return { lua, state, sourceMap, declarationSourceMap };
}

/**
 * Nonthrowing editor boundary with structured block/node/property diagnostics.
 * No partial Lua, generation state or source map is returned on failure.
 * Source block IDs are editor provenance, not the durable project schema.
 * @returns {{lua:string|null,state:Object|null,sourceMap:Array,declarationSourceMap:Array,diagnostics:Array}}
 */
export function validateAndCompileWorkspace(workspace, scriptName, context = {}) {
  try { return { ...compileWorkspace(workspace, scriptName, context), diagnostics: [] }; }
  catch (error) {
    const nodeId = typeof error?.nodeId === 'string' ? error.nodeId : null;
    const origin = typeof error?.blockId === 'string' && error.blockId !== '' ? { blockId: error.blockId } : {};
    const reported = error?.diagnostics ?? error?.cause?.diagnostics;
    const entries = Array.isArray(reported) && reported.length ? reported : [{
      code: typeof error?.code === 'string' ? error.code : typeof error?.message === 'string' && /^[A-Z][A-Z0-9_]+(?=:|$)/.test(error.message)
        ? /^[A-Z][A-Z0-9_]+/.exec(error.message)[0] : 'WORKSPACE_COMPILATION_FAILED',
      property: typeof error?.property === 'string' ? error.property : '',
    }];
    const diagnostics = entries.map(entry => ({ severity: 'error', nodeId: typeof entry?.nodeId === 'string' || entry?.nodeId === null ? entry.nodeId : nodeId,
      ...(!Object.hasOwn(entry, 'nodeId') || entry.nodeId === nodeId ? origin : {}),
      ...(typeof entry?.blockId === 'string' && entry.blockId !== '' ? { blockId: entry.blockId } : {}),
      code: typeof entry?.code === 'string' ? entry.code : 'WORKSPACE_COMPILATION_FAILED',
      property: typeof entry?.property === 'string' ? entry.property : '',
    }));
    return { lua: null, state: null, sourceMap: [], declarationSourceMap: [], diagnostics };
  }
}

/** Compatibility string API; every call still allocates its own context. */
export function generateWorkspaceLua(workspace, scriptName, context = {}) {
  return compileWorkspace(workspace, scriptName, context).lua;
}
