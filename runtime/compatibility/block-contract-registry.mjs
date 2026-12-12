/**
 * @fileoverview Machine-readable L01 contracts for every exposed Blockly block.
 *
 * Historical L01 downstream backlog, not current export policy or a production
 * dependency. Old behavior descriptions are retained as audit history, not
 * claims about current code. current-block-contracts.mjs supersedes this baseline
 * for corrective behavior/evidence. Explicit development additions are separately identified;
 * the original 97 classification entries remain unchanged. No index alone is a runtime PASS.
 */
import matrix from './capability-matrix.json' with { type: 'json' };

const SOURCE_FILES = {
  advanced: ['npc_custom_hook', 'npc_get_info', 'npc_set_conv_state', 'npc_cond_conv_state'],
  branches: ['npc_if_condition', 'npc_check_credits', 'npc_check_player_value', 'npc_check_custom_condition', 'npc_is_at_block'],
  cooldowns: ['npc_cooldown_set', 'npc_cooldown_clear', 'npc_get_cooldown_remaining', 'npc_check_cooldown', 'npc_daily_reward'],
  crew: ['npc_hire', 'npc_unhire', 'npc_spawn_crew'],
  dialog: ['npc_graph_root', 'npc_graph_node', 'npc_graph_choice', 'npc_graph_ref', 'npc_greeting', 'npc_say', 'npc_say_menu', 'npc_choice', 'npc_goback', 'npc_cond_greeting', 'npc_say_value', 'npc_confirm'],
  expressions: ['npc_cond_player_value', 'npc_cond_flag', 'npc_cond_is_at_block', 'npc_cond_custom', 'npc_cond_sqlite_value', 'npc_cond_sqlite_exists', 'npc_cond_sqlite_number', 'npc_cond_sqlite_text', 'npc_cond_memory_number', 'npc_cond_memory_text', 'npc_cond_memory_exists', 'npc_cond_quest_status', 'npc_cond_quest_step', 'npc_cond_rep', 'npc_cond_cooldown', 'npc_cond_cooldown_remaining', 'npc_cond_stock', 'npc_cond_flag_db', 'npc_cond_world', 'npc_cond_and', 'npc_cond_or', 'npc_cond_not'],
  flags: ['npc_flag_set', 'npc_check_flag', 'npc_check_flag_db'],
  items: ['npc_give_credits', 'npc_check_inventory', 'npc_take_item', 'npc_sell_item', 'npc_give_type', 'npc_send_message', 'npc_give_meta_item'],
  persistence: ['npc_sqlite_table', 'npc_sqlite_get', 'npc_sqlite_set', 'npc_sqlite_increment', 'npc_memory_set', 'npc_memory_increment'],
  quests: ['npc_campaign_transition', 'npc_quest_offer_advanced', 'npc_quest_offer', 'npc_quest_start', 'npc_quest_set_step', 'npc_quest_require_status', 'npc_quest_require_step', 'npc_quest_objective', 'npc_quest_reward', 'npc_quest_complete', 'npc_quest_fail'],
  reputation: ['npc_rep_add', 'npc_rep_set', 'npc_rep_reset', 'npc_get_rep', 'npc_check_rep'],
  sequences: ['npc_auto_sequence', 'npc_wait_until', 'npc_delayed_followup'],
  stock: ['npc_stock_init', 'npc_stock_sell', 'npc_stock_add', 'npc_stock_reset', 'npc_get_stock', 'npc_check_stock'],
  variables: ['npc_lua_var', 'npc_var_ref'],
  world: ['npc_activate_block', 'npc_paid_activate', 'npc_move_to', 'npc_destroy_ship', 'npc_give_gravity', 'npc_call_tutorial'],
  worldstate: ['npc_world_set', 'npc_world_get', 'npc_get_world', 'npc_check_world']
};
const sourceById = new Map(Object.entries(SOURCE_FILES).flatMap(([file, ids]) => ids.map((id) => [id, `ui/src/blocks/${file}.js`])));
// L13 addition: keep the 97 historical L01 classifications intact.
sourceById.set('npc_cond_block_active', 'ui/src/blocks/expressions.js');
const classificationById = new Map([...Object.entries(matrix.exposedBuiltinBlocks), ...Object.entries(matrix.developmentBuiltinBlocks)]
  .flatMap(([classification, ids]) => ids.map((id) => [id, classification])));
const exact = {
  ...Object.fromEntries(['npc_graph_root', 'npc_graph_node', 'npc_graph_choice', 'npc_graph_ref'].map(id => [id,
    ['native:dialog.bounded-graph', 'DialogStateMachineFactory | native State/FSM ABI', 'per-dialog graph definitions and explicit local references',
      'closed text/duration/choice/target definition fields; references do not execute Lua',
      'bounded native graph lowering with identity-preserving links; development qualification incomplete',
      'structural navigation; enclosing typed action retains its own integer result contract', ['L14', 'L15', 'L16']]])),
  npc_cond_block_active: ['native:world.block-state-observation', 'SegmentController.getSegmentBuffer | SegmentPiece.isActive | ElementInformation.canActivate',
    'current AIPlayer affinity structure; loaded block at literal int32 coordinates', 'X/Y/Z int32; OP equality/inequality; EXPECT boolean',
    'read-only state observation; missing targets raise, never inactive', 'Lua boolean; not an activation or pathfinding receipt', ['L13', 'L15', 'L16']],
  npc_campaign_transition: ['helper:campaign-provider', 'Owned _campaignTransition | HSQLDB JDBC | native player effects', 'player/world/project; central quest owner independent of NPC module',
    'QUEST_REF and TRANSITION_REF stable business IDs; complete project context required',
    'declared lifecycle/effects through the shared player journal; ambiguous partial effects stop',
    'integer 0 committed/replay | 1 unchanged refusal; full L11 qualification pending', ['L11', 'L12', 'L13', 'L15', 'L16']],
  npc_daily_reward: ['helper:daily-reward-provider', 'PlayerState.setCredits | HSQLDB JDBC', 'player/project/module',
    'ACTION_ID UTF-8 identity; CREDITS nonnegative safe integer; duration 1000..2147483647000 ms',
    'journaled credit reward and rolling cooldown; no world-save atomicity', '0 confirmed/replay | 1 refused before delivery', ['L07']],
  npc_cond_cooldown_remaining: ['helper:cooldown-provider', 'java.lang.System.currentTimeMillis | HSQLDB JDBC',
    'native player identity, project schema and module/action key', 'ACTION_ID identity, literal safe numeric VALUE, closed comparison OP',
    'read remaining milliseconds without writes; malformed observations raise', 'boolean observation; enclosing entry routing 0|-1; no delayed completion', ['L07', 'L10']],
  npc_paid_activate: ['native:effect.world', 'AICreatureDialogAI.activateBlock | PlayerState.setCredits | Sector.writeSingle', 'NPC affinity structure and paying player', 'PRICE nonnegative safe integer; X/Y/Z int32; STATE absolute boolean', 'journaled debit/refund, queued activation, explicit state confirmation and native save', '0 confirmed|1 already satisfied|-1 refunded|-2 insufficient funds|2 pending; physical adapter unqualified', ['L04', 'L06']],
  npc_cond_flag: ['native:player.flags', 'PlayerState.isCreativeModeEnabled | AICreatureDialogAI.isConverationPartnerInTeam', 'PlayerState / dialog AI', 'creative|inTeam and boolean expectation', 'read predicate', 'Lua boolean only', ['L02', 'L03']],
  npc_check_flag: ['native:player.flags', 'PlayerState.isCreativeModeEnabled | AICreatureDialogAI.isConverationPartnerInTeam', 'PlayerState / dialog AI', 'creative|inTeam and boolean expectation', 'read predicate', 'generated 0|-1 only', ['L02', 'L03']],
  npc_check_credits: ['native:player.credits', 'PlayerState.getCredits', 'PlayerState', 'AMOUNT; long range unverified', 'read credits', 'generated 0|-1 only', ['L03', 'L04']],
  npc_give_credits: ['native:player.credits', 'PlayerState.getCredits | PlayerState.setCredits', 'PlayerState', 'AMOUNT; long range/overflow unverified', 'read-modify-write credits', 'generated 0|-1 only; atomicity unverified', ['L03', 'L04']],
  npc_check_inventory: ['native:player.inventory.inspection', 'Inventory.getOverallQuantity', 'Player inventory', 'ITEM_TYPE positive short; COUNT positive int; guarded aggregate observation', 'read native quantity; legacy slot-loop profile explicit', 'generated 0|-1; corrupt/unavailable observations raise; candidate qualification NOT_RUN', ['L04', 'L07']],
  npc_take_item: ['native:player.inventory.removal', 'Inventory.decreaseBatch | getOverallQuantity | sendInventoryModification', 'Player inventory', 'ITEM_TYPE positive short; COUNT positive int', 'standalone decrease/readback/notification; optional journaled quest handover is separate', '0 confirmed quantity decrease|-1 refused before mutation; post-mutation failures never retry; candidate qualification NOT_RUN', ['L04', 'L07']],
  npc_send_message: ['native:player.server-message', 'ServerMessage constructor | PlayerState.sendServerMessage', 'PlayerState', 'formatted text, type 0|1|2|3, receiverPlayerId', 'shared construct/send body; absent player skips send', 'generated 0 processing only; delivery unverified; candidate qualification NOT_RUN', ['L04', 'L07', 'L15']],
  npc_set_conv_state: ['native:identity.conversation', 'AICreatureDialogAI.setConversationState', 'Player/NPC conversation', 'literal string state; native AIPlayer partner required', 'set player-scoped conversation state, not HSQL quest eligibility', '0 state set|-1 partner not AIPlayer; legacy single-edge profile explicit; candidate qualification NOT_RUN', ['L02', 'L03', 'L07']],
  npc_cooldown_set: ['helper:cooldown-provider', 'No qualified native cooldown method', 'generated npc_cooldowns rows; player/action_id scope unverified', 'ACTION_ID; DURATION_SEC converted to milliseconds; range/coercion unverified', 'generated _cooldownSet: insert/update expiry using java.lang.System.currentTimeMillis', 'generated integer 0 only; persistence and clock failures unqualified', ['L02', 'L03', 'L04']],
  npc_cooldown_clear: ['helper:cooldown-provider', 'No qualified native cooldown method', 'generated npc_cooldowns rows; player/action_id scope unverified', 'ACTION_ID; current generator uses getOwnName as player key', 'generated _dbExec: DELETE matching player/action_id rows', 'generated integer 0 only; persistence failures unqualified', ['L02', 'L03', 'L04']],
  npc_get_cooldown_remaining: ['helper:cooldown-provider', 'No qualified native cooldown method', 'generated npc_cooldowns rows; player/action_id scope unverified', 'ACTION_ID and TEXT; current generator uses getOwnName as player key', 'generated _cooldownRemaining: read expiry, subtract clock, round remaining seconds up', 'generated integer 0 only; computed remaining value is not inserted into displayed text', ['L02', 'L03', 'L04']],
  npc_check_cooldown: ['helper:cooldown-provider', 'No qualified native cooldown method', 'generated npc_cooldowns rows; player/action_id scope unverified', 'ACTION_ID and STATE active|expired; scope/coercion unverified', 'generated _cooldownActive: compare stored expiry with clock', 'generated integer 0|-1 only; scope and failure handling unqualified', ['L02', 'L03', 'L04']],
  npc_cond_cooldown: ['helper:cooldown-provider', 'No qualified native cooldown method', 'generated npc_cooldowns rows; player/action_id scope unverified', 'ACTION_ID and STATE active|expired; scope/coercion unverified', 'generated _cooldownActive: compare stored expiry with clock', 'generated Lua boolean only; scope and failure handling unqualified', ['L02', 'L03', 'L04']],
  npc_hire: ['native:effect.inventory-crew', 'AICreatureDialogAI.hireConverationPartner()', 'PlayerState crew / AIPlayer conversation partner', 'no native arguments; Blockly PRICE/PRICE_VAR ignored by current generator', 'add conversation partner to crew; no credit debit', 'source-only integer 0|-2|-3; installed effects unverified', ['L04']],
  npc_unhire: ['native:effect.inventory-crew', 'AICreatureDialogAI.unhireConverationPartner()', 'PlayerState crew / AIPlayer conversation partner', 'no native arguments', 'remove conversation partner from crew', 'source-only integer 0|-1; installed effects unverified', ['L04']],
  npc_spawn_crew: ['native:effect.inventory-crew', 'AICreatureDialogAI.spawnCrew(int cost)', 'PlayerState crew and credits', 'Java int cost; Blockly PRICE/PRICE_VAR; range/coercion and negative price handling unverified', 'spawn crew then debit credits; cross-effect atomicity unverified', 'source-only integer 0|-1|-2; installed effects unverified', ['L04']]
};
export function inferred(id, classification) {
  if (Object.hasOwn(exact, id)) return exact[id];
  if (['npc_custom_hook', 'npc_if_condition'].includes(id)) return ['native:dialog.action.transition', 'DialogTextEntryHook', 'dialog hook', 'Blockly schema only', 'generated Lua hook', 'integer action / boolean condition remains blocked', ['L02']];
  if (['npc_set_conv_state', 'npc_cond_conv_state'].includes(id)) return ['native:identity.conversation', 'AICreatureDialogAI', 'dialog AI', 'Blockly schema only', 'conversation state', 'source-only transient partner state', ['L02', 'L03']];
  if (['npc_greeting', 'npc_say', 'npc_say_menu', 'npc_choice', 'npc_goback', 'npc_cond_greeting', 'npc_say_value', 'npc_confirm'].includes(id)) return ['native:dialog.graph.two-hook', 'DialogStateMachineFactory', 'dialog graph', 'Blockly schema only', 'graph construction', 'graph fixture blocked', ['L02']];
  if (['npc_cond_and', 'npc_cond_or', 'npc_cond_not'].includes(id)) return ['native:dialog.condition.boolean', 'DialogTextEntryHook.handleAsCondition', 'dialog hook', 'Blockly schema only', 'generated boolean expression', 'native condition composition blocked', ['L02']];
  if (['npc_give_type', 'npc_sell_item', 'npc_give_meta_item'].includes(id)) return ['native:effect.inventory-crew', 'AICreatureDialogAI / PlayerState inventory', 'player inventory', 'Blockly schema only', 'source-observed inventory effect', 'operation fixture blocked', ['L04']];
  if (['npc_activate_block', 'npc_move_to', 'npc_destroy_ship', 'npc_give_gravity', 'npc_call_tutorial', 'npc_is_at_block', 'npc_cond_is_at_block'].includes(id)) return ['native:effect.world', 'AICreatureDialogAI', 'world/entity target', 'Blockly schema only', 'source-observed world effect', 'operation fixture blocked', ['L04', 'L13']];
  if (['npc_cond_flag_db', 'npc_check_flag_db'].includes(id)) return ['helper:flag-provider', 'No qualified native symbol', 'external flag provider', 'Blockly schema only', 'provider-defined', 'unverified', ['L03', 'L04']];
  if (['npc_auto_sequence', 'npc_wait_until', 'npc_delayed_followup'].includes(id)) return ['native:delayed.lifecycle', 'AICreatureDialogAI.updateAIServer | DelayedFollowUpHook', 'AICreatureDialogAI queue', 'Blockly fields; boolean condition / integer follow-up source-only', 'FIFO head: execute then remove after return', 'no DIALOG_HOOK; runtime blocked', ['L13']];
  if (classification === 'extension-required') {
    const provider = id.includes('_sqlite_') ? 'sqlite'
      : id.includes('_memory_') ? 'memory'
        : id.includes('_quest_') ? 'quest'
          : id.includes('_rep') ? 'reputation'
            : id.includes('_stock') ? 'stock'
              : id.includes('_world') ? 'world-state'
                : id.startsWith('npc_flag_') ? 'flag'
                : 'unclassified';
    if (provider === 'unclassified') throw new Error(`unclassified extension-required block ${id}`);
    return [`helper:${provider}-provider`, 'No qualified native symbol', 'external helper/provider', 'Blockly schema only', 'provider-defined', 'unverified', ['L03', 'L04']];
  }
  return ['native:none', 'No qualified native symbol', 'unqualified', 'Blockly schema only', 'generator-managed or unqualified', 'unverified', ['L02', 'L04']];
}
export const blockContracts = Object.freeze([...sourceById.keys()].sort().map((id) => {
  const development = ['npc_cond_cooldown_remaining', 'npc_daily_reward', 'npc_campaign_transition', 'npc_cond_block_active'].includes(id);
  const classification = classificationById.get(id);
  const [primitive, javaSymbol, targetEntity, argumentRanges, sideEffects, resultOutcomes, consumerLots] = inferred(id, classification);
  const milestone = id === 'npc_cond_block_active' ? 'L13' : id === 'npc_campaign_transition' ? 'L11' : development ? 'L07' : 'L01';
  return Object.freeze({ id, consumerLots, definitionSource: sourceById.get(id), generatorSource: 'ui/src/generator (anchor verified by source ledger)', primitive, javaSymbol, targetEntity, argumentRanges, sideEffects, resultOutcomes, sourceStatus: 'SOURCE_ONLY', runtimeStatus: 'NOT_RUN', evidence: development ? milestone + ' explicit development addition; owned tests are referenced by the current index; index is not runtime proof' : 'L01 source ledger and fixture slot; no native export proof', fixtureSlot: `${id}: target-specific native adapter fixture`, classification, exportBlocked: true, diagnosticId: `${milestone}-BLOCK-${id.toUpperCase().replaceAll('_', '-')}` });
}));
export const requiredContractFields = Object.freeze(['id', 'consumerLots', 'definitionSource', 'generatorSource', 'primitive', 'javaSymbol', 'targetEntity', 'argumentRanges', 'sideEffects', 'resultOutcomes', 'sourceStatus', 'runtimeStatus', 'evidence', 'fixtureSlot', 'classification', 'exportBlocked', 'diagnosticId']);
