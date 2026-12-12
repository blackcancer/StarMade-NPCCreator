/**
 * Corrective evidence index, superseding the L01 baseline's export decisions.
 * Export policy is observed generator behavior, NOT a blanket native PASS.
 * Fixture references must be run on the bound candidate; live evidence is bounded.
 */
export const currentContractVersion = 'L06-0.304.7-2026-09-23';

const groups = [
  {
    ids: ['npc_graph_root', 'npc_graph_node', 'npc_graph_choice', 'npc_graph_ref'], exportPolicy: 'guarded', layer: 'development-bounded-graph',
    behavior: 'L14 explicit shallow graph definitions retain shared destinations and player-driven cycles without recursive Blockly duplication. Native construction uses per-dialog tables and bounded helpers.',
    evidence: ['test/parser-scaled-construction.test.ts', 'src/emitter/NativeScaleRuntime.ts', 'src/emitter/NativeConstructionImport.ts'],
    limits: 'L14 development is incomplete. Pinned native/private ABI and ByteBuddy are required for scaled output; no Java source dependency. Performance, ABI refusal, lifecycle, full coverage and release acceptance remain unqualified.',
  },
  {
    ids: ['npc_cond_block_active'], exportPolicy: 'guarded', layer: 'development-native-block-observation',
    behavior: 'L13 typed boolean observation of a loaded activatable block on the current NPC affinity, with literal int32 coordinates and equality/inequality. Missing targets raise, never mean inactive.',
    evidence: ['test/dialogue-block-observation.test.ts', 'test/simulation-sequences.test.ts'],
    limits: 'Read-only instantaneous observation, not a queued activation acknowledgement or durable receipt. Wait ownership pins attachment identity, not a particular block replacement. Live movement and lifecycle qualification remain open.',
  },
  {
    ids: ['npc_campaign_transition'], exportPolicy: 'guarded', layer: 'development-central-campaign',
    behavior: 'L11 reference-only transition with complete project context, central owner scope and typed 0/1 routes; no copied SQL rules on blocks.',
    evidence: ['test/campaign-compiler.test.ts', 'test/project-campaigns.test.ts', 'test/runtime/campaign-corpus.ts'],
    limits: 'L11 is incomplete. Native stage cycles and extension events remain blocked. A lone workspace/Lua file cannot recreate other NPC dependencies. Targeted harness recipes are not full live/crash qualification.',
  },
  {
    ids: ['npc_daily_reward'], exportPolicy: 'guarded', layer: 'development-journaled-economy',
    behavior: 'L07 addition: typed attachment-owned credit reward with rolling per-player/module cooldown, literal milliseconds and exact replay semantics.',
    evidence: ['test/dialogue-journaled-actions.test.ts', 'test/daily-reward.test.ts'],
    limits: 'Development addition, not a released feature or a whole-world atomic save. Interrupted effects retain the shared reconciliation barrier.',
  },
  {
    ids: ['npc_cond_cooldown_remaining'], exportPolicy: 'guarded', layer: 'development-typed-hsqldb-condition',
    behavior: 'L07 addition: literal remaining-millisecond observation through the shared compiler with explicit player/module/clock requirements and validated boolean comparison.',
    evidence: ['test/dialogue-persistent-reads.test.ts', 'test/dialogue-persistent-conditions.test.ts'],
    limits: 'Development addition, not part of the v2.0.0 corrective release. Private native graph/HSQLDB fixtures are not a live-world campaign or an automatic retry/scheduler protocol.',
  },
  {
    ids: ['npc_greeting', 'npc_say', 'npc_say_menu', 'npc_choice', 'npc_goback', 'npc_cond_greeting', 'npc_confirm'],
    exportPolicy: 'guarded', layer: 'native-graph',
    behavior: 'Independent hook descriptors; native menus, confirmations, parent navigation and terminal text.',
    evidence: ['test/runtime/menu-corpus.ts', 'test/runtime/hooks-native.qualification.ts', 'test/graph-contract.test.ts'],
    limits: 'Only supported graphs; reaction-only cycles are refused. Native graph assertions do not prove arbitrary world effects.',
  },
  {
    ids: ['npc_say_value', 'npc_get_info', 'npc_get_cooldown_remaining', 'npc_get_rep', 'npc_get_stock', 'npc_world_get', 'npc_get_world'],
    exportPolicy: 'guarded', layer: 'native-format-and-sql',
    behavior: 'Values read on entry, isolated native message arrays, explicit Continue before a connected action. Say + Value also exposes the full closed observation contract as bounded data-only JSON, with exact transforms, defaults and milliseconds.',
    evidence: ['test/runtime/live-values-corpus.ts', 'test/runtime/hooks-native.qualification.ts', 'test/live-values.test.ts', 'test/dialogue-displays.test.ts'],
    limits: 'Read failures stop progression. No timed automatic continuation is claimed.',
  },
  {
    ids: ['npc_custom_hook', 'npc_auto_sequence', 'npc_check_custom_condition', 'npc_cond_custom'],
    exportPolicy: 'guarded', layer: 'native-hook-boundary',
    behavior: 'Preserves custom source and arguments; actions require mapped integer results, conditions boolean results.',
    evidence: ['test/runtime/result-corpus.ts', 'test/runtime/quest-corpus.ts', 'test/hook-results.test.ts'],
    limits: 'Arbitrary author Lua is not certified, sandboxed or made durable; auto sequence is one synchronous hook, not a scheduler.',
  },
  {
    ids: ['npc_wait_until'],
    exportPolicy: 'guarded', layer: 'installed-fsm-not-live',
    behavior: 'Bounded typed waits emit neutral factory bindings, compiler-owned pending edges and four terminal routes; legacy drafts still throw UNQUALIFIED_POLLING.',
    evidence: ['src/emitter/NativeWaitEntry.ts', 'test/runtime/sequences-native.qualification.mjs', 'test/dialogue-wait-integration.test.ts'],
    limits: 'Pinned installed ByteBuddy/private ABI and Java 9+ privateLookupIn; one owned adapter class per engine loader. Notification does not cancel; memory-only, no background or restart continuation. Full live lifecycle and movement qualification remain open.',
  },
  {
    ids: ['npc_delayed_followup'],
    exportPolicy: 'blocked', layer: 'negative-export',
    behavior: 'Legacy delayed follow-ups throw UNQUALIFIED_DELAYED_FOLLOWUP.',
    evidence: ['ui/src/generator/emitter.js', 'test/hooks-ui-helpers-coverage.test.ts', 'test/graph-contract.test.ts', 'test/dialogue-wait-integration.test.ts'],
    limits: 'Unqualified delayed lifecycle; preserving a disabled draft is not native export support.',
  },
  {
    ids: ['npc_call_tutorial'],
    exportPolicy: 'blocked', layer: 'negative-export',
    behavior: 'Active built-in tutorial export is refused on 0.304.7; disabled imported drafts remain inspectable.',
    evidence: ['src/core/Hook.ts', 'src/core/HookContract.ts', 'test/world-results.test.ts', 'test/runtime/result-corpus.ts'],
    limits: 'Native binding returns without starting a tutorial; no replacement tutorial capability is asserted.',
  },
  {
    ids: ['npc_set_conv_state', 'npc_cond_conv_state'],
    exportPolicy: 'guarded', layer: 'native-graph',
    behavior: 'Candidate shares typed state changes with 0/-1 routing and string predicates. Conversation state is player/NPC scoped, not durable quest eligibility.',
    evidence: ['test/runtime/branch-corpus.ts', 'test/runtime/result-corpus.ts', 'test/runtime/quest-corpus.ts'],
    limits: 'Candidate grouped L07 qualification NOT_RUN. No durable state or cross-restart guarantee; legacy single-edge state profiles stay explicit.',
  },
  {
    ids: ['npc_if_condition', 'npc_check_player_value', 'npc_cond_player_value', 'npc_cond_and', 'npc_cond_or', 'npc_cond_not', 'npc_cond_flag', 'npc_check_flag'],
    exportPolicy: 'guarded', layer: 'native-condition',
    behavior: 'Typed predicates and boolean composition; branch continuations preserve native outcomes.',
    evidence: ['test/runtime/branch-corpus.ts', 'test/runtime/hooks-native.qualification.ts', 'test/hooks-ui.test.ts'],
    limits: 'Finite truth-table and branch corpus, not arbitrary user predicates or all live player states.',
  },
  {
    ids: ['npc_check_credits', 'npc_give_credits'],
    exportPolicy: 'guarded', layer: 'native-player',
    behavior: 'Safe-integer balance/delta guards; insufficient funds return -1; failed writes throw.',
    evidence: ['test/credit-hooks.test.ts', 'test/runtime/api-persistence-corpus.ts', 'test/runtime/hooks-native.qualification.ts'],
    limits: 'A standalone adjustment is not atomic with adjacent SQL, cargo or world hooks.',
  },
  {
    ids: ['npc_hire', 'npc_unhire', 'npc_spawn_crew'],
    exportPolicy: 'guarded', layer: 'native-routing-and-bounded-live',
    behavior: 'Hire/unhire are free; nonzero hire prices are rejected. Native paid spawn uses its own cost and asynchronous creation.',
    evidence: ['test/parser-items.test.ts', 'test/runtime/result-corpus.ts', 'docs/LIVE_AUTOMATION.md'],
    limits: 'Live free/duplicate/dismiss/faction/full-roster/paid-spawn cases passed; asynchronous creation is not crash-safe exactly-once.',
  },
  {
    ids: ['npc_check_inventory'],
    exportPolicy: 'guarded', layer: 'native-routing',
    behavior: 'Candidate typed parent checks use guarded native aggregate quantity and positive-short/positive-int literals; legacy slot-loop profiles remain explicit.',
    evidence: ['test/runtime/branch-corpus.ts', 'test/hooks-ui.test.ts'],
    limits: 'Candidate grouped L07 qualification NOT_RUN. Unavailable or malformed observations raise; read-only predicate, not an inventory reservation. Does not inherit mutation or withdrawal qualification.',
  },
  {
    ids: ['npc_take_item', 'npc_sell_item', 'npc_give_type', 'npc_give_meta_item'],
    exportPolicy: 'guarded', layer: 'native-routing',
    behavior: 'Validated type/count/price and native result mappings; free block grants reject nonzero prices.',
    evidence: ['test/inventory-grant.test.ts', 'test/parser-items.test.ts', 'test/runtime/result-corpus.ts', 'test/runtime/hooks-native.qualification.ts'],
    limits: 'Routing fixtures stub some game effects. Live stock/quest inventory evidence is not blanket proof of every item operation or meta-item.',
  },
  {
    ids: ['npc_send_message'],
    exportPolicy: 'guarded', layer: 'native-constructor',
    behavior: 'Constructs ServerMessage with explicit type, receiver and formatted text.',
    evidence: ['test/runtime/hooks-native.qualification.ts', 'test/world-results.test.ts'],
    limits: 'Constructor/routing assertions are not proof of network delivery to every client.',
  },
  {
    ids: ['npc_activate_block', 'npc_move_to', 'npc_destroy_ship', 'npc_give_gravity', 'npc_is_at_block', 'npc_cond_is_at_block'],
    exportPolicy: 'guarded', layer: 'native-routing-and-bounded-live',
    behavior: 'Per-method target/signature/result guards. Position arguments retain their own native meanings.',
    evidence: ['test/position-hooks.test.ts', 'test/world-results.test.ts', 'test/runtime/hooks-native.qualification.ts', 'docs/LIVE_AUTOMATION.md'],
    limits: 'World routing uses explicit doubles; live door/gravity observations do not certify every move/destroy outcome or persistent gravity.',
  },
  {
    ids: ['npc_paid_activate'],
    exportPolicy: 'guarded', layer: 'journal-and-bounded-live',
    behavior: 'Stable intent, journaled payment, explicit Continue, physical confirmation and native save; replay does not debit again.',
    evidence: ['test/paid-activation.test.ts', 'test/runtime/examples-native.qualification.mjs', 'docs/LIVE_AUTOMATION.md'],
    limits: 'Persistent structures only. Separate player/SQL/world durability boundaries; ambiguous state keeps a barrier. No distributed atomicity.',
  },
  {
    ids: ['npc_lua_var'],
    exportPolicy: 'guarded', layer: 'generated-module',
    behavior: 'Declares an authored variable at Lua module level, with validated literal encoding.',
    evidence: ['test/runtime-variables.test.ts', 'test/hooks-ui-helpers-coverage.test.ts'],
    limits: 'Module declarations are not per-dialog runtime storage; custom code can mutate their shared value.',
  },
  {
    ids: ['npc_var_ref'],
    exportPolicy: 'guarded', layer: 'native-context',
    behavior: 'References authored module variables or typed late-bound runtime reads; the latter use per-dialog context and reject failed/absent reads.',
    evidence: ['test/runtime-variables.test.ts', 'test/runtime/runtime-variables-corpus.ts'],
    limits: 'Only runtime-read slots have per-dialog isolation; references to module declarations retain their module scope. Arbitrary custom-source access is outside the typed guarantee.',
  },
  {
    ids: ['npc_cond_sqlite_value', 'npc_cond_sqlite_exists', 'npc_cond_sqlite_number', 'npc_cond_sqlite_text', 'npc_cond_memory_number', 'npc_cond_memory_text', 'npc_cond_memory_exists', 'npc_sqlite_table', 'npc_sqlite_get', 'npc_sqlite_set', 'npc_sqlite_increment', 'npc_memory_set', 'npc_memory_increment'],
    exportPolicy: 'guarded', layer: 'native-hsqldb',
    behavior: 'HSQLDB only, scoped project/module keys and validated native player identity; sqlite block IDs are legacy compatibility names.',
    evidence: ['test/persistence.test.ts', 'test/runtime/persistence-corpus.ts', 'test/runtime/runtime-variables-corpus.ts'],
    limits: 'Ambiguous legacy rows are refused, not migrated automatically. Standalone SQL writes are not atomic with game effects.',
  },
  {
    ids: ['npc_cooldown_set', 'npc_cooldown_clear', 'npc_check_cooldown', 'npc_cond_cooldown'],
    exportPolicy: 'guarded', layer: 'native-hsqldb',
    behavior: 'Scoped HSQLDB expiry using validated player key and module key, not NPC getOwnName. Purchase cooldown commits with its sale receipt.',
    evidence: ['test/runtime/persistence-corpus.ts', 'test/runtime/stock-purchase-corpus.ts', 'docs/LIVE_AUTOMATION.md'],
    limits: 'Standalone cooldown writes do not make adjacent hooks atomic. Live expiry used natural elapsed time, not a clock change.',
  },
  {
    ids: ['npc_flag_set', 'npc_cond_flag_db', 'npc_check_flag_db', 'npc_cond_rep', 'npc_rep_add', 'npc_rep_set', 'npc_rep_reset', 'npc_check_rep', 'npc_cond_world', 'npc_world_set', 'npc_check_world'],
    exportPolicy: 'guarded', layer: 'native-hsqldb',
    behavior: 'Typed flags/reputation/world values with explicit player/project/module scope and bounded JDBC resources.',
    evidence: ['test/runtime/persistence-corpus.ts', 'test/runtime/api-persistence-corpus.ts', 'test/runtime/hooks-native.qualification.ts'],
    limits: 'World values are authored SQL state, not observations or atomic mutations of physical world entities.',
  },
  {
    ids: ['npc_cond_quest_status', 'npc_cond_quest_step', 'npc_quest_offer_advanced', 'npc_quest_offer', 'npc_quest_start', 'npc_quest_set_step', 'npc_quest_require_status', 'npc_quest_require_step', 'npc_quest_objective', 'npc_quest_reward', 'npc_quest_complete', 'npc_quest_fail'],
    exportPolicy: 'guarded', layer: 'journal-and-bounded-live',
    behavior: 'Instance-bound quest transitions and journaled handover/reward; repeated claims guarded; objective metadata preserved.',
    evidence: ['test/quest-effects.test.ts', 'test/runtime/quest-effects-corpus.ts', 'test/runtime/quest-corpus.ts', 'docs/LIVE_AUTOMATION.md'],
    limits: 'Adjacent independent hooks are not a composite transaction. Require coherent world restores; unsupported old ownership remains quarantined.',
  },
  {
    ids: ['npc_stock_init', 'npc_stock_sell', 'npc_stock_add', 'npc_stock_reset', 'npc_cond_stock', 'npc_check_stock'],
    exportPolicy: 'guarded', layer: 'journal-and-bounded-live',
    behavior: 'Conditional stock reservation, journaled purchase and optional atomic cooldown; native inventory/player save before finalization.',
    evidence: ['test/stock-purchase.test.ts', 'test/runtime/stock-purchase-corpus.ts', 'test/runtime/hooks-native.qualification.ts', 'docs/LIVE_AUTOMATION.md'],
    limits: 'Live shared stock purchases were sequential; simultaneous contention uses isolated native instances. Mixed-checkpoint restoration unsupported.',
  },
];

export const currentBlockContracts = Object.freeze(groups.flatMap(({ ids, ...contract }) =>
  ids.map(id => Object.freeze({ id, version: currentContractVersion, ...contract, evidence: Object.freeze([...contract.evidence]) }))));
