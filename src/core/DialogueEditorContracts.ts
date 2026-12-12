/**
 * @fileoverview Browser-independent correspondence between editor presentations
 * and closed semantic contracts. Composite stages, historical profiles and
 * opaque/blocked boundaries are explicit; this is not a workspace decoder or
 * proof of native compatibility. Saved projects must not use block IDs as IDs.
 */
import { DIALOGUE_ACTIONS, type DialogueAction } from './DialogueActions.js';
import { DIALOGUE_CONDITIONS, DIALOGUE_CONDITION_ROUTING, type DialogueCondition } from './DialogueConditions.js';
import { DIALOGUE_PERSISTENT_READS, type DialoguePersistentRead } from './DialoguePersistentReads.js';
import { DIALOGUE_PLAYER_READS, DIALOGUE_WORLD_READS } from './DialogueDisplays.js';

export type DialogueEditorContractReference =
  | { readonly family: 'action'; readonly kind: DialogueAction['kind'] }
  | { readonly family: 'condition'; readonly kind: DialogueCondition['kind'] }
  | { readonly family: 'persistent-read'; readonly kind: DialoguePersistentRead['kind'] }
  | { readonly family: 'player-read'; readonly kind: keyof typeof DIALOGUE_PLAYER_READS }
  | { readonly family: 'conversation-read'; readonly kind: 'conversation-state' }
  | { readonly family: 'world-read'; readonly kind: keyof typeof DIALOGUE_WORLD_READS }
  | { readonly family: 'runtime-read'; readonly kind: 'custom-table' };
export type DialogueEditorStageRole = 'action' | 'condition-bridge' | 'boolean-expression' | 'display-read'
  | 'runtime-read' | 'navigation' | 'declaration' | 'reference' | 'custom-effect' | 'opaque-action'
  | 'opaque-condition' | 'bounded-wait' | 'blocked';
export interface DialogueEditorStage {
  readonly role: DialogueEditorStageRole;
  readonly contracts: readonly DialogueEditorContractReference[];
  readonly resultType: 'integer' | 'boolean' | null;
  /** Null means no fixed integer result set; it never means successful no-op. */
  readonly results: readonly number[] | null;
}
export interface DialogueEditorVariant {
  readonly id: string;
  /** Description of the actual adapter selection; not an executable predicate. */
  readonly selection: string;
  readonly stages: readonly DialogueEditorStage[];
}
export interface DialogueEditorProfile {
  readonly property: 'conditionProfile' | 'persistenceProfile' | 'runtimeProfile' | 'inventoryProfile'
    | 'communicationProfile' | 'displayProfile';
  readonly legacy: 'legacy-v1';
  readonly appliesWhen: string;
  readonly absent: 'adapter-default';
}
export interface DialogueEditorArgumentBinding {
  readonly property: 'count' | 'cost' | 'x' | 'y' | 'z';
  readonly field: string;
  readonly socket: string;
}
export interface DialogueEditorUnitConversion {
  readonly field: string;
  readonly property: 'durationMs' | 'cooldownMs';
  readonly conversion: 'decimal-seconds-to-exact-milliseconds';
  readonly appliesWhen: string;
}
export interface DialogueEditorContract {
  readonly block: string;
  readonly policy: 'structural' | 'typed-with-legacy-boundary' | 'opaque' | 'blocked';
  readonly profiles: readonly DialogueEditorProfile[];
  readonly variants: readonly DialogueEditorVariant[];
  /** Native action bindings only; condition/reference trees use their own decoder. */
  readonly actionBindings: readonly DialogueEditorArgumentBinding[];
  readonly unitConversions: readonly DialogueEditorUnitConversion[];
}

const action = (kind: DialogueAction['kind']): DialogueEditorContractReference => ({ family: 'action', kind });
const condition = (kind: DialogueCondition['kind']): DialogueEditorContractReference => ({ family: 'condition', kind });
const read = (kind: DialoguePersistentRead['kind']): DialogueEditorContractReference => ({ family: 'persistent-read', kind });
const player = (kind: keyof typeof DIALOGUE_PLAYER_READS): DialogueEditorContractReference => ({ family: 'player-read', kind });
const conversation: DialogueEditorContractReference = { family: 'conversation-read', kind: 'conversation-state' };
const blockState: DialogueEditorContractReference = { family: 'world-read', kind: 'block-active' };
const allReads: readonly DialogueEditorContractReference[] = [
  ...Object.keys(DIALOGUE_PERSISTENT_READS).map(kind => read(kind as DialoguePersistentRead['kind'])),
  ...Object.keys(DIALOGUE_PLAYER_READS).map(kind => player(kind as keyof typeof DIALOGUE_PLAYER_READS)), conversation, blockState,
];
function stage(role: DialogueEditorStageRole, contracts: readonly DialogueEditorContractReference[] = [],
  results: readonly number[] | null = null): DialogueEditorStage {
  return Object.freeze({ role, contracts: Object.freeze(contracts.map(ref => Object.freeze({ ...ref }))),
    resultType: role === 'boolean-expression' ? 'boolean' : ['action', 'condition-bridge', 'display-read',
      'runtime-read', 'custom-effect', 'opaque-action', 'opaque-condition', 'bounded-wait'].includes(role) ? 'integer' : null,
    results: results === null ? null : Object.freeze([...results]) });
}
const actionStage = (kind: DialogueAction['kind']) => stage('action', [action(kind)], DIALOGUE_ACTIONS[kind].results);
const navigation = stage('navigation');
const variant = (id: string, selection: string, ...stages: DialogueEditorStage[]): DialogueEditorVariant =>
  Object.freeze({ id, selection, stages: Object.freeze(stages) });
const rows: DialogueEditorContract[] = [];
function row(block: string, policy: DialogueEditorContract['policy'], variants: readonly DialogueEditorVariant[],
  profile?: DialogueEditorProfile['property'], appliesWhen = 'active adapter',
  actionBindings: readonly DialogueEditorArgumentBinding[] = [], unitConversions: readonly DialogueEditorUnitConversion[] = []) {
  rows.push(Object.freeze({ block, policy, variants: Object.freeze([...variants]),
    profiles: Object.freeze(profile ? [Object.freeze({ property: profile, legacy: 'legacy-v1' as const,
      appliesWhen, absent: 'adapter-default' as const })] : []),
    actionBindings: Object.freeze(actionBindings.map(binding => Object.freeze({ ...binding }))),
    unitConversions: Object.freeze(unitConversions.map(conversion => Object.freeze({ ...conversion }))) }));
}
const typed = 'typed-with-legacy-boundary' as const;
function branch(block: string, references: readonly DialogueEditorContractReference[], selection = 'closed typed predicate') {
  row(block, typed, [variant('typed', selection, stage('condition-bridge', references, DIALOGUE_CONDITION_ROUTING.results)),
    variant('opaque', 'legacy profile or predicate outside the closed decoder', stage('opaque-condition', [], [0, -1]))], 'conditionProfile');
}
function expression(block: string, references: readonly DialogueEditorContractReference[], selection = 'closed typed predicate') {
  row(block, typed, [variant('typed', selection, stage('boolean-expression', references)),
    variant('opaque', 'predicate outside the closed decoder; handled by owning parent', stage('boolean-expression'))]);
}
const coordinateBindings = ([['X', 'x'], ['Y', 'y'], ['Z', 'z']] as const)
  .map(([field, property]) => ({ field, property, socket: field + '_VAR' }));
const bindings: Readonly<Record<string, readonly DialogueEditorArgumentBinding[]>> = {
  npc_give_type: [{ property: 'count', field: 'COUNT', socket: 'COUNT_VAR' }],
  npc_sell_item: [{ property: 'cost', field: 'PRICE', socket: 'PRICE_VAR' }],
  npc_spawn_crew: [{ property: 'cost', field: 'PRICE', socket: 'PRICE_VAR' }],
  npc_activate_block: coordinateBindings, npc_move_to: coordinateBindings,
};
const milliseconds = (field: string, property: DialogueEditorUnitConversion['property'], appliesWhen = 'active typed adapter'): DialogueEditorUnitConversion =>
  ({ field, property, conversion: 'decimal-seconds-to-exact-milliseconds', appliesWhen });

row('npc_campaign_transition', 'typed-with-legacy-boundary', [variant('typed', 'stable central references; complete project context required', actionStage('campaign-transition'))]);

for (const block of ['npc_graph_root', 'npc_graph_node', 'npc_graph_choice', 'npc_graph_ref', 'npc_greeting', 'npc_say', 'npc_say_menu', 'npc_choice', 'npc_goback', 'npc_confirm', 'npc_quest_objective'])
  row(block, 'structural', [variant('navigation', block === 'npc_quest_objective' ? 'objective marker; no quest transition'
    : 'text/menu/choice/confirmation/backlink; no business hook', navigation)]);
for (const block of ['npc_cond_greeting', 'npc_if_condition']) branch(block,
  Object.keys(DIALOGUE_CONDITIONS).map(kind => condition(kind as DialogueCondition['kind'])), 'connected condition tree');
branch('npc_check_credits', [condition('credits')]);
branch('npc_check_inventory', [condition('inventory')]);
branch('npc_is_at_block', [condition('at-block')]);
for (const block of ['npc_check_player_value', 'npc_cond_player_value']) {
  const refs = [condition('credits'), condition('observed'), ...['health', 'max-health', 'faction-id', 'sector-id'].map(kind => player(kind as keyof typeof DIALOGUE_PLAYER_READS))];
  if (block === 'npc_check_player_value') branch(block, refs, 'VALUE_TYPE credits or other numeric player property');
  else expression(block, refs, 'VALUE_TYPE credits or other numeric player property');
}
for (const block of ['npc_check_flag', 'npc_cond_flag']) {
  const refs = [condition('in-team'), condition('observed'), player('creative')];
  if (block === 'npc_check_flag') branch(block, refs, 'FLAG inTeam or creative');
  else expression(block, refs, 'FLAG inTeam or creative');
}
expression('npc_cond_is_at_block', [condition('at-block')]);
row('npc_cond_block_active', typed, [variant('typed', 'loaded activatable block; literal int32 coordinates and boolean comparison',
  stage('boolean-expression', [condition('observed'), blockState]))]);
expression('npc_cond_conv_state', [condition('observed'), conversation]);
row('npc_cond_custom', typed, [variant('constant', 'EXPR is exactly true or false', stage('boolean-expression', [condition('constant')])),
  variant('opaque', 'other author Lua expression', stage('boolean-expression'))]);
for (const [block, kind] of [['npc_cond_not', 'not'], ['npc_cond_and', 'all'], ['npc_cond_or', 'any']] as const)
  expression(block, [condition(kind)], 'closed connected condition tree; missing child is constant false');

const persistentPredicates: readonly [string, DialoguePersistentRead['kind']][] = [
  ['npc_cond_sqlite_value', 'table-number'], ['npc_cond_sqlite_number', 'table-number'], ['npc_cond_sqlite_text', 'table-text'],
  ['npc_cond_sqlite_exists', 'table-exists'], ['npc_cond_memory_number', 'memory-number'], ['npc_cond_memory_text', 'memory-text'],
  ['npc_cond_memory_exists', 'memory-exists'], ['npc_cond_quest_status', 'quest-status'], ['npc_cond_quest_step', 'quest-step'],
  ['npc_cond_rep', 'reputation'], ['npc_cond_cooldown', 'cooldown-active'], ['npc_cond_cooldown_remaining', 'cooldown-remaining'],
  ['npc_cond_stock', 'stock'], ['npc_cond_flag_db', 'flag'],
];
for (const [block, kind] of persistentPredicates) expression(block, [condition('persistent'), read(kind)]);
expression('npc_cond_world', [condition('persistent'), read('world-number'), read('world-text')], 'OP suffix num or text');
for (const [block, kind] of [['npc_check_rep', 'reputation'], ['npc_check_cooldown', 'cooldown-active'],
  ['npc_check_stock', 'stock'], ['npc_check_flag_db', 'flag'], ['npc_quest_require_status', 'quest-status'],
  ['npc_quest_require_step', 'quest-step']] as const) branch(block, [condition('persistent'), read(kind)]);
branch('npc_check_world', [condition('persistent'), read('world-number'), read('world-text')], 'OP suffix num or text; implicit zero/empty default');

for (const block of ['npc_say_value', 'npc_get_info', 'npc_get_cooldown_remaining', 'npc_get_rep', 'npc_get_stock', 'npc_world_get', 'npc_get_world']) {
  let refs: readonly DialogueEditorContractReference[], selection: string;
  switch (block) {
    case 'npc_get_rep': refs = [read('reputation')]; selection = 'reputation; identity transform'; break;
    case 'npc_get_cooldown_remaining': refs = [read('cooldown-remaining')]; selection = 'remaining milliseconds; ceil-seconds transform'; break;
    case 'npc_get_stock': refs = [read('stock')]; selection = 'stock; identity transform'; break;
    case 'npc_world_get': case 'npc_get_world': refs = [read('world-text')]; selection = 'world text; identity transform'; break;
    case 'npc_get_info': refs = Object.keys(DIALOGUE_PLAYER_READS).map(kind => player(kind as keyof typeof DIALOGUE_PLAYER_READS));
      selection = 'INFO_TYPE player property; health/maxHealth use floor'; break;
    default: refs = Object.keys(DIALOGUE_PLAYER_READS).filter(kind => kind !== 'creative').map(kind => player(kind as keyof typeof DIALOGUE_PLAYER_READS)).concat([conversation]);
      selection = 'READ_MODE preset; VALUE_TYPE player property or convState; health/maxHealth use floor';
  }
  const variants = [variant('preset', selection, stage('display-read', refs, [0]), navigation),
    variant('legacy', 'legacy preset profile, or disabled preset draft without explicit canonical profile', stage('opaque-action', [], [0]), navigation)];
  if (block === 'npc_say_value') variants.push(variant('declared', 'READ_MODE declared; bounded READ_CONTRACT and TRANSFORM data; overrides displayProfile',
    stage('display-read', allReads, [0]), navigation));
  row(block, typed, variants, 'displayProfile', block === 'npc_say_value' ? 'preset mode only; declared mode takes precedence' : 'preset mode');
}

const nativeActions: readonly [string, DialogueAction['kind']][] = [
  ['npc_hire', 'hire'], ['npc_unhire', 'dismiss'], ['npc_spawn_crew', 'spawn-crew'], ['npc_give_credits', 'adjust-credits'],
  ['npc_sell_item', 'grant-equipment'], ['npc_give_type', 'grant-blocks'], ['npc_send_message', 'hud-message'],
  ['npc_give_meta_item', 'grant-meta-item'], ['npc_set_conv_state', 'set-conversation-state'], ['npc_move_to', 'move-to'],
  ['npc_destroy_ship', 'destroy-prefix'], ['npc_give_gravity', 'gravity'],
];
for (const [block, kind] of nativeActions) {
  const profile = ['npc_set_conv_state', 'npc_send_message'].includes(block) ? 'communicationProfile'
    : Object.hasOwn(bindings, block) ? 'runtimeProfile' : undefined;
  const variants = [variant('typed', 'closed literals or supported declared variable bindings', actionStage(kind))];
  if (profile) variants.push(variant('legacy', profile === 'runtimeProfile' ? 'legacy binding path outside the typed action; literal actions remain separate'
    : 'legacy communication body outside the declared semantic contract', stage('opaque-action')));
  row(block, typed, variants, profile,
    profile === 'runtimeProfile' ? 'bound action adaptation only; plain literal native action is separate' : 'active adapter', bindings[block]);
}
row('npc_activate_block', typed, [variant('absolute', 'STATE true or false', actionStage('activate-block')),
  variant('toggle', 'STATE toggle', actionStage('toggle-block')),
  variant('legacy', 'legacy binding path outside the typed action; literal actions remain separate', stage('opaque-action'))],
  'runtimeProfile', 'bound action adaptation only', bindings.npc_activate_block);
row('npc_take_item', typed, [variant('withdrawal', 'QUEST_ID empty', actionStage('withdraw-blocks')),
  variant('handover', 'QUEST_ID nonempty; journaled quest instance', actionStage('quest-handover')),
  variant('legacy', 'QUEST_ID empty and legacy withdrawal profile', stage('opaque-action'))], 'inventoryProfile', 'QUEST_ID empty only');

const mutations: readonly [string, DialogueAction['kind']][] = [
  ['npc_sqlite_set', 'table-set'], ['npc_sqlite_increment', 'table-increment'], ['npc_memory_set', 'memory-set'],
  ['npc_memory_increment', 'memory-increment'], ['npc_flag_set', 'flag-set'], ['npc_rep_add', 'reputation-add'],
  ['npc_rep_set', 'reputation-set'], ['npc_rep_reset', 'reputation-reset'], ['npc_cooldown_set', 'cooldown-set'],
  ['npc_cooldown_clear', 'cooldown-clear'], ['npc_stock_init', 'stock-initialize'], ['npc_stock_add', 'stock-add'],
  ['npc_stock_reset', 'stock-set'], ['npc_world_set', 'world-set'],
];
for (const [block, kind] of mutations) row(block, typed,
  [variant('typed', 'closed literal/reference mutation; generated result-zero continuation', actionStage(kind)),
    variant('legacy', 'legacy mutation body outside semantic IR', stage('opaque-action', [], [0]))], 'persistenceProfile',
  'active non-disabled mutation', [], kind === 'cooldown-set' ? [milliseconds('DURATION_SEC', 'durationMs')] : []);
for (const kind of ['quest-start', 'quest-set-step', 'quest-fail', 'quest-reward', 'quest-complete'] as const)
  row(DIALOGUE_ACTIONS[kind].ui.block, typed, [variant('typed', 'attachment-owned journaled quest operation', actionStage(kind))]);
row('npc_quest_offer', typed, [variant('offer', 'menu choice followed by quest start, not one atomic effect', navigation, actionStage('quest-start'))]);
row('npc_quest_offer_advanced', typed, [variant('offer', 'status routing 0/1/2; accepting menu starts quest in a separate callback',
  actionStage('quest-offer-status'), navigation, actionStage('quest-start')),
  variant('graph-status', 'extraState.graphStatus=true; three explicit references; menu/start own independent identities', actionStage('quest-offer-status'))]);
row('npc_stock_sell', typed, [variant('purchase', 'journaled purchase; optional cooldown', actionStage('stock-purchase'))], undefined,
  'active adapter', [], [milliseconds('COOLDOWN_SEC', 'cooldownMs', 'COOLDOWN_ID nonempty; otherwise duration is zero')]);
row('npc_daily_reward', typed, [variant('reward', 'journaled reward; rolling cooldown, not calendar reset', actionStage('daily-reward'))], undefined,
  'active adapter', [], [milliseconds('DURATION_SEC', 'durationMs')]);
row('npc_paid_activate', typed, [variant('activation', 'result 2 requires unhooked confirmation/Continue destination',
  actionStage('paid-block-activation'), navigation),
  variant('graph-confirmation', 'extraState.graphPending=true; confirmation owns a separate explicit graph identity', actionStage('paid-block-activation'))]);

for (const block of ['npc_sqlite_table', 'npc_lua_var']) row(block, 'structural',
  [variant('declaration', block === 'npc_sqlite_table' ? 'HSQLDB schema declaration; historical block name is not a provider'
    : 'module literal declaration, or preserved legacy expression outside semantic IR', stage('declaration'))]);
row('npc_var_ref', 'structural', [variant('reference', 'module or conversation declaration reference; never an implicit global', stage('reference'))]);
row('npc_sqlite_get', typed, [variant('read', 'declared table/column/default/destination; generated result-zero continuation',
  stage('runtime-read', [{ family: 'runtime-read', kind: 'custom-table' }], [0])),
  variant('legacy', 'legacy SQL read body outside semantic IR', stage('opaque-action', [], [0]))], 'runtimeProfile');
for (const block of ['npc_custom_hook', 'npc_auto_sequence']) row(block, typed,
  [variant('declared', 'SOURCE_MODE declared; bounded contract/bindings JSON, or exact owned imported metadata',
    stage('custom-effect', [], block === 'npc_auto_sequence' ? [0] : null)),
  variant('opaque', 'legacy source without a declared effect; never an automatically simulated no-op',
    stage('opaque-action', [], block === 'npc_auto_sequence' ? [0] : null))]);
row('npc_check_custom_condition', 'opaque', [variant('opaque', 'author boolean source wrapped in immediate integer entry routing',
  stage('opaque-condition', [], [0, -1]))]);
row('npc_wait_until', 'typed-with-legacy-boundary', [
  variant('legacy', 'WAIT_PROFILE absent or legacy-v1; unqualified immediate self-loop draft', stage('blocked')),
  variant('bounded', 'WAIT_PROFILE bounded-v1; typed wait data; pinned neutral native entry and memory-only FIFO callbacks; lifecycle qualification pending',
    stage('boolean-expression', Object.keys(DIALOGUE_CONDITIONS).map(kind => condition(kind as DialogueCondition['kind']))),
    stage('bounded-wait', [], [0, 1, 2, 3]), navigation),
]);
for (const block of ['npc_delayed_followup', 'npc_call_tutorial']) row(block, 'blocked',
  [variant('blocked', 'disabled draft may be preserved; active native export remains refused', stage('blocked'))]);

/** Complete presentation catalogue; profiles describe compatibility, not native admission. */
export const DIALOGUE_EDITOR_CONTRACTS: readonly DialogueEditorContract[] = Object.freeze(rows.sort((a, b) =>
  a.block < b.block ? -1 : 1));
const byBlock = new Map(DIALOGUE_EDITOR_CONTRACTS.map(contract => [contract.block, contract]));

/**
 * Look up one presentation without touching Blockly or evaluating authored data.
 * @param block Exact registered editor type; prototype names are not aliases.
 * @returns Immutable metadata, or null for an unknown/non-string type.
 * @example dialogueEditorContract('npc_activate_block')?.variants;
 */
export function dialogueEditorContract(block: unknown): DialogueEditorContract | null {
  return typeof block === 'string' ? byBlock.get(block) ?? null : null;
}
