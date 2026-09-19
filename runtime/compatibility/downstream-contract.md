# L01 downstream capability handoff

Contract version `L01-2026-09-12`.  This file and the adjacent capability
matrix are repository data for downstream development.  They are **not** an
application dependency: a packaged program neither reads the source checkout
nor ships it.  `SOURCE_ONLY` means the pinned fork was read during development;
it never means the installed JAR has been qualified.

## Stable primitives and lifecycle

| Primitive | Evidence | Contract / consumer boundary |
| --- | --- | --- |
| `dialog.action.transition` | `RUNTIME_PASS`, `NativeHookFixture` | Set conversation start before Lua invocation. A normal integer result selects `DIALOG_HOOK(result)`. A wrong result is caught after start and before end. Non-fatal exceptions are swallowed. Cancel and delayed-follow-up suppress normal `DIALOG_HOOK`; end remains observable. |
| `dialog.condition.boolean` | `RUNTIME_PASS`, `EngineContractFixture` | Only Lua boolean is a condition result. Do not infer strict integer validation from action coercion: `checkint(1)` accepts `1.9` and string `"1"` as integer `1`. |
| `dialog.missing-transition.zero-exit` | `RUNTIME_PASS`, `MissingTransitionNativeProbe` | Zero exit is not success. Require entered marker and exact FSM marker; forbid the immediately-post-call real sentinel, while requiring the paired same-caller control sentinel. |
| `dialog.graph.two-hook` | `BLOCKED`, fixture slot | L02 fixture must call installed `factory.create()` with two nodes sharing a function and distinct success/failure destinations; assert root/child/reaction topology, duplicate/dangling/cycle behavior and repeated construction. No graph claim is currently exportable. |
| `format.arity-1-to-6` | `SOURCE_ONLY` J3 `AICreatureDialogAI.format:253-284`, fixture slot | Exactly overloads 1–6 Objects are observed. L02/L12 must bound/lower arity. Runtime fixture must cover 1–6, overflow, repeated/reordered placeholders and literal `%`; until then blocked. |
| `identity.conversation` | `SOURCE_ONLY` J3 + `AIGameEntityState.getEntity`, fixture slot | `getEntity()` is PlayerState. `getOwnName()` and `getConverationParterName()` both yield partner/NPC name: neither is player identity. AIPlayer holds conversation state keyed by PlayerState; missing state is `"none"`; `setConversationState` returns 0 only for AIPlayer partner, else -1. Candidate PlayerState accessors: name, UID, dbId, id; stability and Lua accessibility are unqualified. L03 must choose no durable key from this packet without its own profile. |
| `delayed.lifecycle` | `SOURCE_ONLY` J3/J5/J6, fixture slot | In-memory FIFO, poll index 0 only; retain head on false condition; on true execute the integer follow-up and remove index 0 only after `execute` returns; no normal action transition. A non-returning or uncaught follow-up can retain the head. No timeout/cancel/restart persistence was observed. |
| `effect.inventory-crew` | `SOURCE_ONLY` J3, fixture slot | `giveType(short,int)` => 0/-1 with inventory sync. `giveMetaItem(enum,short,int)` => 0/-1/-2 and charges after insertion. `spawnCrew(int)` => 0/-1/-2. Hire => 0/-2/-3 and native price is ignored; unhire => 0/-1. UI-string-to-enum coercion, atomicity and network behavior remain unproven. |
| `effect.world` | `SOURCE_ONLY` J3, fixture slot | activate/gravity => 0/1/-1; destroyShip => 1 for prefix match/same-sector deletion else -1; `moveTo` may schedule but always returns -1; invalid `isAtBlock` can fall back true with assertions disabled; tutorial => 0. L04/L13 must treat these as safety hazards, not success contracts. |
| `native.loader` | `SOURCE_ONLY` J4, fixture slot | Read `./<dataPath>/script/<scriptName>`, obtain LuaJ, evaluate bindings, invoke `create(dialogObject, bindings)`, coerce to DialogSystem. Installed runtime package/assignment remains blocked. |
| `jdbc.hsqldb.mem` | `RUNTIME_PASS`, `HsqldbContractFixture` | Memory URL only; CREATE/INSERT/SELECT, INTEGER/VARCHAR/NULL and close. File URL, CACHED, BIGINT/LONGVARCHAR/BOOLEAN, nil/false/zero, MERGE, conditional update, reinit/failure and SQLite separation are `NOT_RUN`. |
| `compiler.local-variable-boundary` | `RUNTIME_PASS`, `LuaJContractFixture` | Only generated local corpus: 200 succeeds, 201 fails. Registers, upvalues, constants, function/code size, nesting and large graphs are `NOT_RUN`. |

## 96 explicit block projections

Each record has an independent export decision. `native:none` is deliberate:
it is not a missing value and cannot be promoted by a category-level policy.
`helper:*` denotes a generator/provider requirement, not a StarMade native
feature. A helper may be embedded in generated Lua; the projection alone does
not imply an external server extension. Cooldown helpers are currently emitted
with HSQLDB access and a `java.lang.System.currentTimeMillis()` clock dependency,
neither of which qualifies their identity, persistence or failure contract.

| Blocks | Projection | status / diagnostic |
| --- | --- | --- |
| `npc_custom_hook`, `npc_if_condition` | `native:dialog.action.transition` / `native:dialog.condition.boolean`; Java `DialogTextEntryHook` | `BLOCKED`: generated Lua is not a qualified built-in action/condition ABI. |
| `npc_set_conv_state`, `npc_cond_conv_state` | `native:identity.conversation`; Java `AICreatureDialogAI` | `SOURCE_ONLY`, `BLOCKED`: partner-keyed transient state; no durable player identity. |
| `npc_greeting`, `npc_say`, `npc_say_menu`, `npc_choice`, `npc_goback`, `npc_cond_greeting`, `npc_say_value`, `npc_confirm` | `native:dialog.graph.two-hook`, `native:format.arity-1-to-6`; Java `DialogStateMachineFactory` / `AICreatureDialogAI.format` | `BLOCKED`: graph and formatter fixture slots. |
| `npc_cooldown_set`, `npc_cooldown_clear`, `npc_get_cooldown_remaining`, `npc_check_cooldown`, `npc_cond_cooldown` | `helper:cooldown-provider` | `BLOCKED`: generator-managed provider, scope/replay/failure unspecified. |
| `npc_auto_sequence`, `npc_wait_until`, `npc_delayed_followup` | `native:delayed.lifecycle` | `SOURCE_ONLY`, `BLOCKED`: FIFO source observation only. |
| `npc_cond_sqlite_value`, `npc_cond_sqlite_exists`, `npc_cond_sqlite_number`, `npc_cond_sqlite_text`, `npc_sqlite_table`, `npc_sqlite_get`, `npc_sqlite_set`, `npc_sqlite_increment` | `helper:sqlite-provider` | `BLOCKED`: separate from `jdbc.hsqldb.mem`; file/lifecycle/coercion unqualified. |
| `npc_cond_memory_number`, `npc_cond_memory_text`, `npc_cond_memory_exists`, `npc_memory_set`, `npc_memory_increment` | `helper:memory-provider` | `BLOCKED`: scope/lifecycle/replay contract required. |
| `npc_cond_quest_status`, `npc_cond_quest_step`, `npc_quest_offer_advanced`, `npc_quest_offer`, `npc_quest_start`, `npc_quest_set_step`, `npc_quest_require_status`, `npc_quest_require_step`, `npc_quest_objective`, `npc_quest_reward`, `npc_quest_complete`, `npc_quest_fail` | `helper:quest-provider` | `BLOCKED`: no native quest contract. |
| `npc_cond_rep`, `npc_rep_add`, `npc_rep_set`, `npc_rep_reset`, `npc_get_rep`, `npc_check_rep` | `helper:reputation-provider` | `BLOCKED`: provider scope/result/failure/replay required. |
| `npc_cond_stock`, `npc_stock_init`, `npc_stock_sell`, `npc_stock_add`, `npc_stock_reset`, `npc_get_stock`, `npc_check_stock` | `helper:stock-provider` | `BLOCKED`: provider scope/result/failure/replay required. |
| `npc_cond_world`, `npc_world_set`, `npc_world_get`, `npc_get_world`, `npc_check_world` | `helper:world-state-provider` | `BLOCKED`: provider scope/result/failure/replay required. |
| `npc_flag_set`, `npc_cond_flag_db`, `npc_check_flag_db` | `helper:flag-provider` | `BLOCKED`: memory/DB scope is not native identity scope. |
| `npc_cond_flag`, `npc_check_flag` | `native:player.flags`; Java `PlayerState.isCreativeModeEnabled` / `AICreatureDialogAI.isConverationPartnerInTeam` | `SOURCE_ONLY`, `BLOCKED`: the generator selects creative/team predicates; target/coercion/result remain unqualified. |
| `npc_check_credits`, `npc_give_credits` | `native:player.credits`; Java `PlayerState.getCredits` / `setCredits` | `SOURCE_ONLY`, `BLOCKED`: generated amount uses an unqualified numeric field; long range, overflow, atomicity and native result are not proven. |
| `npc_check_inventory` | `native:player.inventory.inspection`; Java `Inventory.getActiveSlotsMax/getType/getCount` | `SOURCE_ONLY`, `BLOCKED`: slot iteration, type/count coercion and synchronisation require an operation fixture. |
| `npc_take_item` | `native:player.inventory.removal`; Java `Inventory.decrementOrUpdateSlot` plus inspection methods | `SOURCE_ONLY`, `BLOCKED`: partial removal, synchronisation and failure/replay contract are unproved. |
| `npc_send_message` | `native:player.server-message`; Java `ServerMessage` / `PlayerState.sendServerMessage` | `SOURCE_ONLY`, `BLOCKED`: message constructor/type/cible/delivery failure are unqualified. |
| `npc_get_info`, `npc_check_player_value`, `npc_cond_player_value`, `npc_check_custom_condition`, `npc_cond_custom`, `npc_lua_var`, `npc_var_ref` | `native:none` | `BLOCKED`: target, coercion and result contract unqualified. |
| `npc_cond_and`, `npc_cond_or`, `npc_cond_not` | `native:dialog.condition.boolean` | `BLOCKED`: generator expression semantics are not a separately qualified native condition contract. |
| `npc_is_at_block`, `npc_cond_is_at_block` | `native:effect.world`; Java `AICreatureDialogAI.isAtBlock` | `SOURCE_ONLY`, `BLOCKED`: assertion-disabled true fallback. |
| `npc_hire`, `npc_unhire`, `npc_spawn_crew` | `native:effect.inventory-crew`; Java `AICreatureDialogAI` | `SOURCE_ONLY`, `BLOCKED`: observed result sets; hire price ignored. |
| `npc_sell_item`, `npc_give_type`, `npc_give_meta_item` | `native:effect.inventory-crew`; Java `PlayerState`/Inventory | `SOURCE_ONLY`, `BLOCKED`: representative effect fixture required; enum/UI coercion unproven. |
| `npc_activate_block`, `npc_move_to`, `npc_destroy_ship`, `npc_give_gravity`, `npc_call_tutorial` | `native:effect.world`; Java `AICreatureDialogAI` | `SOURCE_ONLY`, `BLOCKED`: observed source quirks above; no installed effect proof. |

The table is lossless with the 96 IDs in `capability-matrix.json`: each ID occurs
once, and the mapping is intentionally one-to-many where the Blockly surface
shares a primitive/provider. Consumers use the individual ID as the stable
capability key plus this projection; no later build reads coordination evidence.
