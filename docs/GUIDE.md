# Developer Guide — StarMade NPC Creator Library

> How to use the TypeScript `DialogBuilder` / `NodeBuilder` API to generate StarMade NPC Lua scripts programmatically.

---

## Table of contents

- [Installation and setup](#installation-and-setup)
- [Core concepts](#core-concepts)
- [Building a dialog tree](#building-a-dialog-tree)
- [Reactions and branching](#reactions-and-branching)
- [Custom hooks](#custom-hooks)
- [Persistent state: HSQLDB](#persistent-state-hsqldb)
- [Working with HOOK_RESULT codes](#working-with-hook_result-codes)
- [Emitting Lua](#emitting-lua)
- [Low-level API: DialogNode and ScriptDefinition](#low-level-api-dialognode-and-scriptdefinition)
- [Patterns and best practices](#patterns-and-best-practices)

---

## Installation and setup

```bash
npm install starmade-npccreator
```

The library generates Lua strings; it does not execute Lua or connect to a game
server. Published v2 has no runtime dependencies. The `Update3.0.0` development
project importer adds the pinned, MIT-licensed `luaparse` JavaScript parser,
bundled with its license. Neither profile requires Java or StarMade sources for use.

For a source checkout, the development test toolchain requires Node
`^20.19.0 || >=22.12.0`; install it with `npm ci`. This is separate from the
library's Node 20+ runtime contract. Before release qualification,
run `npm run test:security` as well as the coverage, browser, native and contract
gates. The audit includes development dependencies and requires registry access;
it does not inspect custom Lua or certify live game behavior.

### Lua import limits

#### Development project workflow (`Update3.0.0`, not released)

The rebuilt local browser uses versioned business projects, not Blockly layout,
as the compilation authority. Its Lua file importer uses a real Lua 5.2 AST for
the declared native text-graph subset. Unknown statements/actions are retained
as blocked opaque original source, not inferred or executed.

Literal recognized placeholder text and non-ASCII decimal byte escapes also
remain opaque when safe Unicode/rendering equivalence is unqualified. Raw
Unicode/ASCII escapes are supported; import never invents partner-name getters.

The legacy workspace
importer and its limits below remain a separate compatibility boundary. See the
[project API contract](API.md#durable-project-format--development-worktree).

Use **Export project backup** for a user-owned complete project file; local
autosave is not that backup. The last acknowledged project and selected dialogue
are saved in IndexedDB. Losing or denying the optional localStorage navigation
hint does not select a new default project over that committed selection. The
browser database `starmade-npc-projects-v1` upgrades internally to version 2 by
adding a navigation store; existing project envelopes, history and legacy
recovery are not rewritten. An invalid cursor or missing referenced checkpoint
blocks automatic reopening rather than guessing another project. Storage remains
browser/profile-local and can still be erased by the browser or user.
**Duplicate and share progression** explicitly keeps
the same HSQLDB addresses. **Duplicate with other progression IDs** generates
other project addresses while preserving project-shared custom tables and
module aliases. Confirm the relevant warning: neither option copies, erases or
resets world progression, and other addresses are not guaranteed unused in the
world. Unsupported/opaque/inactive content is refused by remap, remains intact,
and can still be copied with shared progression. Both operations retain a full
checkpoint before replacement and allow project undo/redo. Display-name edits
are never progression migration. Programmatic tools use `forkNpcProject` with
an explicit identity, mode and acknowledgement; internal IDs remain project-local,
so do not merge the two documents by concatenating their collections.

#### Development authoring navigation

The local `Update3.0.0` interface adds a searchable typed project explorer,
**Dialogue** overview, **Logic** workspace and property inspector. The overview
is read-only: select a business entity there or in the explorer to inspect its
owning dialogue and verified Blockly block. Selecting an NPC definition is not
selecting a deployed game entity. Closed `structured-quest/v1` definitions have
the central inspector below. Other reserved profiles/modules/catalogs remain
retained data; listing them does not implement their future runtime.

Use Ctrl+K (Cmd+K on macOS) to search names, stable IDs and declared references;
Alt+1/Alt+2 select Dialogue/Logic. Primary tabs support arrow keys, Home and End.
The inspector edits native Blockly fields with their existing validators and
options; normal Blockly events capture the edit into the business document.
**Add block** attaches only to an explicitly selected empty socket or creates
a detached draft; it never replaces an occupied child. HSQLDB progression
addresses are locked here: duplication/remapping remains a separate acknowledged
workflow. No catalog or arbitrary source is interpreted to invent commands.

Select a structured quest, its stage, objective, reward or transition in the
explorer to edit the complete central rule set. This inspector is available even
when no verified Blockly projection exists. It edits labels, stages, prerequisites,
all six objective kinds, reward fields and all lifecycle transition fields.
Reference selectors show stable IDs alongside labels, and retain missing references
as explicit unresolved options. IDs, profile, storage key and existing namespace
owner are read-only; changing a label is not a progression migration.

Quest inputs stage the **existing Business project JSON draft**, not a second
autosave authority. Empty/invalid numbers remain diagnosable data rather than
being coerced to zero; item-type defaults require an explicitly verified game
catalog ID. Extension-event objectives remain unsupported on the native profile.
Component removal leaves dangling references visible until deliberately repaired.
**Apply quest draft** applies the complete draft to the explicitly selected dialogue
through the normal project scope/backup/CAS workflow, with project undo/redo.
Cross-reference navigation shows the applied project; draft diagnostics show the
whole staged project. Neither view executes imported source or native effects.

Campaign projects do not need a previously saved Blockly cache to open supported
central transition views. The editor reconstructs them from the complete business
project and checks the entire generated source and inverse graph before enabling
editing. A campaign action at the dialogue root keeps its text, duration, locked
scope, both outcomes and direct choices; an ordinary detached action never becomes
a root automatically. Shared terminals and stable IDs survive capture and reload.
Unrepresentable shapes remain diagnosed, with the business document retained for
repair, rather than being converted into a simplified graph. An uncaptured Blockly
edit is reported as unsaved immediately, even before its queued change event runs.

Do not combine an unapplied quest/JSON draft with independent Blockly edits: the
inspector refuses uncaptured workspace changes and implicit rebasing over a newer
business snapshot. Keep or export the JSON draft before replacing/navigating.
Malformed/future definitions are retained for repair in the JSON editor rather
than reconstructed as a different executable quest. No-cache campaign projection
and complete native L11 acceptance remain unqualified development work.

In **Projects**, **Export native script package** downloads one offline JSON
collection containing every dialogue required by the selected NPC's declared
campaign closure. A failed required dialogue, unavailable module or extension
event blocks the whole download. Apply JSON drafts and capture pending Blockly
edits first; legacy compilation is not a typed package export. **Last package
attempt: declared dependency manifest** shows the exact attempt's requirements,
not a live deployment state. Script paths are case-insensitive-safe and stable
business-ID encodings. Individual Lua export also flags non-local dependencies.
Backups remain separate: script packages contain no retained originals, resource
bytes, editor history or Java artifacts. They do not inspect custom Lua's hidden
dependencies, activate NPCs or certify native compatibility.

Native campaign regression recipes use disposable world-bound HSQLDB files and
actual engine inventory, credits and player saves. Their restart checks launch a
different JVM, not merely a new Lua closure. A committed callback can acknowledge
its old receipt without changing a newer quest occurrence. An interrupted or
concurrent ambiguous economic callback retains the shared player reconciliation
barrier; do not retry it as a fresh reward or restore only one player's file.
Restore the complete coherent world, including its HSQLDB and player files.
Controlled-clock cooldown tests and fixture network boundaries are explicit test
ports, not proof of live timing/network behavior. Positive partner/affinity position
and L11's representative native corpus are qualified; live L16 acceptance remains
open. Consult the qualification receipt before
treating these development scripts as release-qualified.

Expand **Create project definitions** to append an NPC or central quest. NPC
creation requires explicit persistent project and unused module IDs, plus greeting
text; it creates a definition, not a recruited crew member or deployed game entity.
The greeting is initially storage-free. Quest creation requires an existing owner
namespace, unused storage key and an NPC with a dialogue in the same persistent
project. It starts with one stage and no-effect start/complete transitions; use
the central inspector to add the actual objectives and rewards. Existing world
progress is never copied or reset. Labels do not determine storage addresses.

Each input shares the protected JSON draft. **Create** applies the whole draft
to the currently selected dialogue, saves normally and clears only its own form.
It does not select the new NPC automatically. Project Undo restores the prior
applied document; Redo restores the complete created definition, not a separate
history of unapplied input keystrokes. Navigation/replacement retains the normal
draft backup/cancel guard. Unapplied memory drafts are not crash-recovery claims.

Select a central transition block to search quest/transition labels and IDs in
the inspector. Only transitions authorized for the selected NPC are offered;
missing references remain visible. Choosing a pair changes both real Blockly
fields in one event group, without rewriting the central rules. New blocks added
through the inspector command start disabled, even when connected: choose an
admitted pair, then explicitly enable the block. A reference edit never implicitly
activates a draft. Invalid JSON, stale controls or unavailable projections refuse
the operation. A choice leading to a disabled first action remains an inactive
recoverable route until that action is enabled; no substitute action is invented.
Editing an imported project retains its declared target profile. A regenerated
view is saved through the normal project store when selecting its dialogue.

Expand cross-references, contextual help and generated code only when needed.
The inspector can be collapsed/resized. Narrow screens stack the overview/logic,
explorer and inspector; blocking model/projection diagnostics remain in the
primary workspace. Compilation does not change the active tab or acknowledge
uncommitted inspector text. A replaced block instance invalidates its old field
controls even when its ID is reused; the refused pending text remains visible
in the authoring status for copying. Cross-dialogue navigation protects unapplied
project JSON through the same explicit backup/cancel route as the selector.

**Test now runs isolated deterministic scenarios.** See [simulation controls](SIMULATION.md#local-editor-controls)
for initial fixtures, assertions, command recording and protected project save/reload.
Its reports never certify native execution or world-save atomicity. The interface executes
neither imported Lua/Java nor live game effects. The authoring gate is
`npm run test:coverage:authoring` (all new modules and their assertion drivers,
blocking per-file 100% lines/branches/functions/statements). Browser task/layout
receipts do not replace independent native effect qualification.

#### Legacy workspace importer

The browser importer recognizes a subset of generated dialogue Lua; it is not a
general Lua interpreter or a lossless arbitrary-source converter. It never runs
imported Lua to discover its graph. Native qualification is a separate developer
test using locally installed game libraries, not a product dependency.

The importer rejects inputs above 2,097,152 UTF-16 code units, helper expansion
above 8,388,608 accumulated code units, or more than 50,000 processing lines.
Helper recursion is rejected; helper nesting is limited to 64 calls. Graphs are
limited to 10,000 node declarations, 10,000 materialized choices, and 128 levels
including the root. The choice limit also bounds duplication of shared subgraphs.
These are safety limits, not a throughput or browser responsiveness guarantee.

Duplicate declarations, duplicate reaction results, missing nodes or hook
functions, mismatched hook bindings and unresolved graph references are errors.
Straight-line declaration helpers preserve call order, scoped local identifiers,
short-string contents and positional arguments. Successful imports keep exact
original text in the `npcImport` workspace section, including through JSON and
browser-local recovery. Unrepresented `create()` statements, helper-expanded
operations, executable suffixes on recognized calls, repeated setup and module
tails produce blocking conversion diagnostics. Ordinary long comments remain
inert; text that follows a long comment is still inspected. Diagnostics show up
to 100 excerpts (200 characters each); workspace JSON retains the complete list
and source. Statement numbers refer to expanded logical statements, not original
file line numbers; function/model diagnostics use a summary rather than a source
position. The source is never evaluated by these checks.
Extra choice arguments and unqualified constructor classes (including legacy
`CancelDialogEntry`, which is not silently replaced by `TextEntry`) are reported
as unrepresented create statements.

The importer also reconstructs the supported block model in an isolated compiler
state, then compares complete hook bodies with their corresponding generated
actions (including bound/runtime arguments), module declarations and persistence
implementations. Additional effects, dropped functions, renamed hooks still
referenced elsewhere, and expanded helpers still called by opaque hooks block
validated export. Compilation failures during inspection are explicit
`UNQUALIFIED_IMPORT_MODEL` diagnostics. Comments, literal quote spelling, final
semicolons and enclosing if-condition parentheses may differ; arbitrary internal
semicolons or call parentheses are not discarded. Unknown syntax may be blocked
conservatively even if its author knows it is equivalent. This is a lexical
supported-subset check, not an arbitrary Lua AST or dynamic dependency analysis.
Inspection restores the caller's generator state even on error.
Comparison work, including repeated bound-argument expansion, is limited to
8,388,608 processed characters. Oversized comparisons fail before allocating
their full expanded token representation; normal non-destructive import handling
retains the previous workspace.

Use **Lua import conversion report → Export original Lua — unvalidated** to
download original text without block edits or an execution-safety claim. Blocking
records survive deleting/replacing individual blocks; only replacing the entire
workspace discards them (with the normal confirmation and recovery checkpoint).
The complete workspace, including original source, must fit the 2 MiB JSON budget.
Saved diagnostics are not trusted proof: loading JSON or recovery recomputes them
from the retained source. Removing the saved issue list cannot authorize a lossy
export. No authenticity guarantee is made for hand-edited files that remove or
replace the entire source record. An empty report is not a general equivalence
or execution-safety guarantee. Keep an external source backup. Browser-local
recovery is described below.

Recognized text entries require an explicit nonnegative safe-integer duration.
Literal brackets and empty text are preserved. Recognized stock reset operations
must contain matching insert/update bindings; malformed prices, item grants and
typed checks produce diagnostics instead of guessed values. These checks do not
qualify the underlying economy or persistence operations.

Imported custom hooks retain their body, formal parameters, per-attachment
arguments and supported success/failure paths. This is not a guarantee of
lossless conversion of arbitrary Lua control flow or all native result codes.

### Inventory and crew correction boundaries

Free block grants use native results `0 = given`, `-1 = inventory full`. Their
Blockly legacy credit socket remains visible to preserve saved work; a connected
credit branch blocks export until the author moves/removes it. Legacy Lua with
an impossible `-2` grant result is rejected with `UNSUPPORTED_NATIVE_RESULT`;
preserve the original source and reconcile its intended behavior explicitly.

Equipment sales, meta-item grants and crew spawning bind prices independently
from their shared hook definitions. Prices are integer credits in `0..2147483647`.
Block IDs/quantities and meta-item subtypes have explicit short/int bounds;
runtime checks reject invalid live arguments before calling the game. Meta-items
use the actual native enum. Valid numeric ranges do not prove catalog membership.

Hiring itself is free in the native profile. Nonzero API/Blockly hire prices,
hire price-variable sockets and nonzero API block-grant prices are export-blocked
pending qualified payment semantics; they are no longer ignored. Set zero only
when a free action is intended, not as a workaround for a required payment.

Imports preserve item/crew result action chains and menus as well as terminal text
and duration. Unsupported result codes are rejected instead of silently flattened;
keep the original Lua. A legacy paid block grant
is explicitly rejected: converting a purchase into `npc_take_item` would remove
inventory instead of delivering it. General opaque conversion reporting is pending.
Hooks on the native root are also rejected (`UNSUPPORTED_ROOT_HOOK`): importing
them as an ordinary greeting would lose the initial action and its reactions.

The routing corpus checks real graph construction, result dispatch, Lua guards
and Java enum lookup; its inventory/crew/world boundaries remain **STUBBED**.
A separate stock-purchase corpus executes installed inventory and credit methods
over real HSQLDB, with explicit capacity/network and injected-failure boundaries.
Neither corpus qualifies live recruitment, complete conversation lifecycle or
coherent game-save recovery. SQL and game effects are not one transaction.

All bundled Blockly examples carry explicit project IDs and the `main` module ID.
Welcome Kiosk uses `welcome_kiosk`; loading an example does not derive its identity
from the script filename or translated labels. Keep these identifiers stable for
an existing deployment, and change them deliberately for an independent project.
Example loading and Lua generation are tested in English and French, including
the crew recruiter's reputation display. This is export qualification, not live
game acceptance of every example or a recovery guarantee for multi-action rewards.

The delivery example uses three Threns Ore blocks (`THRENS_ORE_RAW`, ID `488`
in the qualified installation). Its destination is sector coordinates
`(1, 2, 3)`; adapt these explicit coordinates to your test world. Native
`getCurrentSectorId()` is a transient loaded-sector ID, not a database ID;
it must not be used as a restart-stable destination. The example instead checks
the three components returned by `getCurrentSector()`.
Acceptance leaves the quest at step 1. Handover checks the sector, then uses
the Take Item block's explicit quest `guild_delivery`, operation `ore_handover`
and target step `2`. This operation is journaled once per quest instance:
validate quantity/progression, record the pending withdrawal, remove and notify,
save the actual native inventory owner, then commit the receipt and step in one
HSQLDB transaction. Payment follows only after success. Reopening the same
handover cannot remove the ore twice, including after quest completion.
An already reached step without this receipt is refused instead of withdrawing.

The native withdrawal and SQL commit are **not one transaction**. A confirmed
receipt replays without effects; a failure before effects can be retried. An
ambiguous withdrawal/save/commit retains a reconciliation lock and stops later
effects. Fault tests surround the actual native calls and SQL commit, including
notification failures, lost commit acknowledgement and step/status races; these
are injected exceptions, not a claim that every real crash has been tested.
World restores must still be coherent. A blank quest ID keeps an ordinary,
non-journaled withdrawal; standalone withdrawal plus Set Step is not equivalent.
Old authored graphs are not automatically fused. Item IDs must be positive
Java shorts and quantities positive Java ints; invalid generated-Lua imports
are rejected before Blockly can clamp them to different values.
The completed-offer branch retries the same `loyalty_reward` operation before
showing the already-completed message. Thus, if payment/completion succeeded
but execution stopped before the reputation/flag bonus, reopening the offer can
deliver that missing bonus. Its quest-instance journal prevents repeat bonuses
and this retry never pays the 25,000 credits again. This does not reconstruct
arbitrary interrupted game saves. Tests model the bonus gap by stopping between
the actual generated hooks, not by crashing the game process.

The live two-client recipe observed the corrected delivery on the installed
server: acceptance at step 1, refusal in the wrong sector or without ore,
withdrawal of three blocks, completion, a 25,000-credit payment and 15 reputation.
A second claim was refused without changing the balance; the other player could
not claim the first player's mission. After a clean server shutdown and restart,
both balances and the consumed inventory were preserved; the actual conversation
recognized the completed quest and refused another claim. The native clients
required a fresh launch after a reconnect-time shader error. The NPC reloaded
beside its affinity station in the original sector and was moved back for this
check; moving an NPC between sectors did not qualify persistent reassignment.
A complete stopped-world archive was also restored after adding an inventory
marker: the extra ore disappeared, both archived balances returned, the dialogue
recognized completion, and another claim was refused without payment. The
pre-restore world was retained separately for rollback. This qualifies that
coherent delivery checkpoint, not interrupted handover or all economic scenarios.

`npm run test:examples:native` compiles all eleven Blockly examples in English
and French using the installed LuaJ parser, without executing game actions.
It also checks a deliberately invalid script: this LuaJ CLI returns zero even
on syntax errors, so successful validation requires empty diagnostic output as
well as a successful process exit. The driver has a blocking per-file 100% gate.
It also executes the generated item-withdrawal hook against native inventory
arithmetic, before and after Lua import. Cases cover insufficient/exact/partial
quantities, multiple slots, player isolation and holder notification failure.
Capacity/network boundaries remain explicit fixture doubles. Withdrawals use
the installed `decreaseBatch` API and verify the remaining quantity before
notifying the holder; no nonexistent slot-decrement method is generated.

The daily trader sells one Threns Ore (`488`) for 500 credits from an initial
shared stock of ten. Only a successful journaled sale sets the player's 24-hour
cooldown; refusal does not consume that cooldown. Opening the shop does not
replenish stock. The sale block's optional `COOLDOWN_ID` and `COOLDOWN_SEC`
policy checks the deadline under the player's effect-journal lock and writes
the deadline in the same HSQLDB transaction as the committed receipt. A blank
ID retains ordinary purchase behavior. A nonblank ID requires an integer
duration of 1–2,147,483,647 seconds. The standalone cooldown block remains
independent; connecting one after an ordinary sale is not equivalent.
SQL and game saves are still not one transaction: ambiguous saved effects
remain blocked for reconciliation. A committed-intent replay returns its
existing result without extending the deadline; a fresh intent from a stale
dialogue is refused while the deadline is active.
The native example qualification executes its emitted hooks before and after Lua
import with real HSQLDB, native inventory arithmetic and the native player writer.
It checks successful sale, same-intent replay, insufficient funds, full-capacity
refusal, sold-out refusal, retained stock, player-specific cooldowns, expired
deadlines, stale-dialogue refusal and rollback after an injected cooldown-write
failure inside the receipt transaction. The latter is an exception test, not an
actual machine crash. Catalogue,
capacity and network boundaries are explicit fixture substitutes.
The live two-client recipe also observed both players buy one ore for 500 credits,
the shared stock decrease from ten to eight, and Alice's repeated purchase refuse
without another debit or item. Bob's purchase remained independent of Alice's
cooldown. The integrated policy was subsequently tested live in a separate
recipe scope: both players bought independently, and a private menu variant
that bypassed the outer cooldown check still reached refusal inside the sale,
without changing credits, inventory or stock. A separate three-second policy
was observed active immediately after commit, expired after real elapsed time,
and allowed a second paid purchase without replenishing stock. This does not
stand in for waiting 24 hours or for an abrupt-crash test. Live interruption
checks remain open; the separate full-inventory refusal recipe has passed.

The reputation shop stocks Cannon Computers (`6`) and Shield Capacitors (`3`),
both defined in the installed block catalogue. Its connected initialization
creates stock only when absent; opening the catalogue does not replenish sales.
Restocking checks the player's native admin status and requires a nonempty
configured admin registry. This deliberately refuses the engine's permissive
empty-admin-list fallback. Qualification uses real native permission checks and
isolated HSQLDB, including revocation and repeated initialization.

The guild's survey is a sample report: carry at least one Threns Ore (`488`)
while reporting from sector coordinates `(1, 2, 4)`, then reopen the conversation to
claim the recorded reward. The sample is not consumed. This example does not
detect a scanner event; its text and checks describe the actual sample-report
objective. Adapt the sample's sector coordinates to the chosen test world.

### Graph validation before native export

Both emitters reject duplicate node IDs, invalid Lua node identifiers, compiler
local-name collisions, missing references, invalid durations and reaction codes,
duplicate reaction codes, and reactions without hooks. Explicit API markings must
be unique. The native entry point must exist and be enabled; an active reaction
must not target a disabled node or depend on a disabled hook. Re-enable or repair
such a chain before exporting it.

Player-selected menu back-links remain supported. Automatic reaction cycles and
polling waits are rejected (`UNQUALIFIED_REACTION_CYCLE`, `UNQUALIFIED_POLLING`)
until their scheduler/lifecycle is qualified. Polling and delayed-follow-up drafts
remain editable but cannot bypass the export guard by being disabled.

The current flat `create()` layout is limited to 200 simultaneous Lua locals on
the qualified installed LuaJ profile. This includes its two formal parameters,
compiler setup, active node declarations and active hook descriptors. Overflow
produces `NATIVE_CREATE_LOCAL_LIMIT`; disabled commented declarations do not
consume locals. Native boundary tests compile and construct each emitter's
200-local graph and reject a one-local mutation at 201. On the selected JAR, the
compiler itself throws while formatting its overflow diagnostic. Larger graphs
need the planned scalable lowering; they are not silently truncated.

These checks do not yet infer arbitrary hook return sets or qualify every custom
Lua body, register/constant limit, game effect, or follow-up lifecycle.

### Hook result failure policy

Each active hook attachment must have at least one reaction. Otherwise export
fails with `HOOK_WITHOUT_REACTIONS`, before the action can execute. Each native
descriptor invokes its own generated `__npc_result_*` wrapper, which calls the
original action once. Only a numeric value exactly equal to one of that node's
declared int32 reaction codes can reach the native transition mechanism.
Nil, booleans, numeric strings, fractions, non-finite values, out-of-range values
and unmapped integers fail with `HOOK_RESULT_UNMAPPED`. Action exceptions fail
with `HOOK_EXECUTION_FAILED`, retaining the original diagnostic. Neither case
is converted into success or automatically retried.

The installed native handler catches these Lua errors before its transition and
end-state assignment. Its start-state assignment still occurs. Effects already
performed by the action are **not** rolled back; repeating a dialogue may repeat
them. Economy/reward reconciliation remains separate work. These guards are not
a sandbox for arbitrary custom Lua or preamble code, nor a proof that the chosen
success/failure codes match every built-in operation's semantics.

Import recognizes only intact generated guards matching the actual attachment's
reaction set, then restores the original function and bound arguments. A modified
guard is rejected, not silently downgraded to an unguarded action.

The existing value displays `npc_get_info`, `npc_say_value`, `npc_get_rep`,
`npc_get_cooldown_remaining`, `npc_get_stock`, `npc_get_world` and legacy
`npc_world_get` now read on entry, then transition to a separate, unhooked text
node. Each `create()` call owns its message array, captured by a Lua closure:
native hook arguments accept scalars, not message arrays. A connected successor
requires the player to select **Continue**; duration does not imply automatic
progression. `npc_say_value` preserves zero milliseconds, and a zero-second
cooldown expires immediately rather than being clamped to one second in Blockly.

Every `%s` inserts the current value. `%%` produces a literal percent, `%%s`
produces literal `%s`, and the six ordinary text placeholders are supported.
Inserted values are never interpreted again as format strings. Legacy
`npc_world_get` also accepts `{world_val}`. Empty final messages and failed reads
stop the action without replacing the display with invented text; native empty
text entry currently fails. Import validates the complete read body, binding,
single-owner message, display and Continue wiring before restoring authored
fields, comments, disabled state and the next action. Altered contracts reject.

The native corpus checks two dialog instances, persistent/player values,
message isolation, rereading, Continue ordering and real Blockly round trips.
Negative mutations must detect discarded text and cross-player message sharing.
Property/format/error boundary tests use explicit player doubles and the real
LuaJ/native formatters. The game-state recorder is still stubbed: these tests do
not certify network delivery, in-game timing or the full conversation lifecycle.

### Position hook bindings

`activateBlock`, `activateBlockSwitch`, `moveTo` and `isAtBlock` share their
definition logic between the TypeScript API and Blockly. Each method has a stable
function name, while each node binds its own coordinates and optional boolean.
Negative coordinates and opposite activation states therefore do not introduce
invalid identifiers or conflicting bodies. Generated function names are compiler
details and should not be hard-coded by external scripts.

Literal coordinates must be integers in `[-2147483648, 2147483647]`. Blockly
accepts decimal numeric fields or an explicit variable-reference socket, not an
arbitrary expression in a numeric field. The importer resolves the actual bound
arguments and preserves variable-reference sockets. A negated position predicate
is retained as custom Lua rather than silently converted to a positive check.

The binding recipe invokes real native descriptors, including signed boundary
values and both booleans, with **STUBBED world methods** and explicit fixture
result destinations. It does not certify world effects, movement completion,
native position quirks or the complete built-in result routing. Variable runtime
values also require their separate declaration/runtime validation.

### World action result routing

Both adapters now wire the source-profile results below. Native graph fixtures
construct the actual descriptors and result edges, but **STUB the world effect**;
they qualify routing, not in-game completion or destructive-action safety.

| Method | Result destinations |
| --- | --- |
| `activateBlock` | `0`: queued; `1`: already set; `-1`: failure |
| `activateBlockSwitch` | `0`: queued; `-1`: failure |
| `giveGravity` | `0`: requested; `1`: already set; `-1`: failure |
| `destroyShip` | `1`: marked for deletion; `-1`: no match |
| `moveTo` | `-1`: call returned; scheduling and arrival remain unconfirmed |
| `callTutorial` | Legacy no-op on 0.304.7; active built-in export is blocked with `UNSUPPORTED_NATIVE_TUTORIAL` |

Blockly continues after `0`/`1` for activation/gravity but keeps failures off the
next-action path. Movement continues immediately after `-1`; it does **not** wait
for arrival. Its native method returns the same code whether it schedules a path
or does nothing. A real no-partner fixture confirms `-1` for move/toggle only;
successful world effects still require an isolated in-game recipe.

The Toll Booth example uses **Paid activation**, a composite journaled operation,
not independent debit/activation/refund hooks. Install a Plex Door (block 122)
at local `(10, 0, 5)` on the NPC's persistent affinity structure; these are not
sector coordinates. Native doors open with **OFF** (`false`). Use a persistent
player-built ship/station. Untouched transient structures, including the native
shop tested during qualification, are refused before payment even when their
entity tags can be saved: tag persistence does not imply block persistence.

The 5,000-credit payment is saved before requesting activation. Result `2`
displays the confirmation text; **Continue** checks the same intent without a
second debit. Result `0` requires the desired block state to be observed and the
native segment writer to return successfully. Result `1` means the target was
already satisfied and no debit was needed. Explicit refusal `-1` follows a
verified native refund/save, while `-2` means insufficient funds with no debit.
These are the composite block's results, not the raw `activateBlock` codes above.

SQL, player and structure saves are still **not one atomic transaction**. Losing
an uncertain in-progress operation requires explicit reconciliation rather than
blindly repeating payment or guessing a refund. Keep receipts and restore the
whole world coherently. The live ship recipe verifies a clean restart and replay
of a committed intent without another debit; injected/isolated JVM crash tests
do not certify every physical-world interruption or hardware power-loss window.

Destruction selects the first matching **UID prefix** in the player's sector,
not an exact ship ID. Empty/whitespace-only prefixes are rejected; the API and UI
share an escaped, separately bound prefix argument. The editor explicitly marks
this action dangerous. This does not qualify target authorization, live-world
effects or recovery. Gravity fields require actual booleans in the API and the
exact `true`/`false` dropdown values in Blockly.

### Native notification qualification

Both generators use the installed `ServerMessage` codes: simple `0`, info `1`,
warning `2`, error `3`. Construction uses the two-argument Java constructor and
an explicit `receiverPlayerId` assignment: the legacy overloaded constructor
was observed to select its boolean admin-only variant through LuaJ.

The isolated native tests verify construction, type, receiver and text formatting
for both generators, including regression mutations. They do not certify network
delivery or the real player lifecycle. Native tests use local game JARs; neither
those libraries nor their source implementations are included in the package.

Notification hooks now have a zero-result continuation: the API supplies a
terminal acknowledgement; Blockly uses the next supported action or a terminal
acknowledgement. "Message processed" does not certify network delivery.

```ts
import { DialogBuilder, LuaEmitter } from 'starmade-npccreator';

const script = new DialogBuilder({ name: 'my_npc' })
  .greeting('Hello {name}!')
  .addChoice('Hire me', b => b.hire(0))
  .addChoice('Goodbye.', b => b.goBack())
  .build();

const lua = LuaEmitter.emit(script);
// Write lua to a file, send it via SSH, or log it for copy-paste.
```

---

## Core concepts

### The dialog state machine

StarMade NPC dialogs are **state machines**. Each state is a `TextEntry` node:

- It displays text to the player for a configurable duration.
- If it has a **hook** (`DialogTextEntryHookLua`), the hook runs on entry and returns an integer code.
- The code routes the player to a different node via **reactions** (`addReaction`).
- If it has no hook, it presents **choices** (`add`) the player can click.

### What the library builds

```
DialogBuilder
  → ScriptDefinition (tree of DialogNodes + HookDefinitions)
    → LuaEmitter.emit()
      → Lua string
```

`DialogBuilder` is the high-level fluent API. `ScriptDefinition` and `DialogNode` are the model. `LuaEmitter` converts the model to a Lua string.

### Hook return codes

Every hook function must return an integer. The library provides `HOOK_RESULT` constants matching the StarMade Java source:

```ts
import { HOOK_RESULT } from 'starmade-npccreator';

HOOK_RESULT.SUCCESS             //  0
HOOK_RESULT.NOT_ENOUGH_CREDITS  // -1
HOOK_RESULT.INVENTORY_FULL      // -2
HOOK_RESULT.REFUSED             // -3
HOOK_RESULT.DESTROY_SUCCESS     //  1  ← destroyShip returns 1, not 0
```

---

## Building a dialog tree

### Minimal script

```ts
import { DialogBuilder, LuaEmitter } from 'starmade-npccreator';

const script = new DialogBuilder({ name: 'simple_merchant' })
  .greeting("Greetings {name}! I am {partner} of {faction}.")
  .addChoice("Hire me (free)", b => b.hire(0))
  .addChoice("Buy a laser (100 000 cr)", b => b.sell('laser', 100_000))
  .addChoice("Goodbye.", b => b.goBack("Safe travels!"))
  .build();

process.stdout.write(LuaEmitter.emit(script));
```

### Nested choices (sub-menus)

Use `.addChoice()` inside a node builder callback to create sub-menus:

```ts
builder.addChoice("What do you sell?", outer => {
  outer
    .addChoice("Weapons", weapons => {
      weapons
        .addChoice("Laser pistol (100 000 cr)", b => b.sell('laser', 100_000))
        .addChoice("Sniper rifle (150 000 cr)", b => b.sell('sniper', 150_000))
        .addChoice("Back.", b => b.goBack())
    })
    .addChoice("Gear", gear => {
      gear
        .addChoice("Helmet (50 000 cr)", b => b.sell('helmet', 50_000))
        .addChoice("Back.", b => b.goBack())
    })
    .addChoice("Back.", b => b.goBack())
})
```

### Conversation state markers

Tag a node with `.mark(name)` for `setConversationState()` jumps from other dialog scripts or from hooks:

```ts
outer.mark('weapon_shop')
```

Generates `entry:setEntryMarking("weapon_shop")` in Lua.

---

## Reactions and branching

Most `NodeBuilder` action methods wire reactions automatically. Free `.hire()` creates three reaction nodes internally:

```
hired (0)           → "I'm honoured to work with you!"
crew full (-2)      → "Crew full or already in team."
refused (-3)        → "I'm not doing that."
```

To customise the reaction texts, pass them as parameters:

```ts
b.hire(0, "Welcome to the team, Commander!")
```

For full control, use `.customHook()` with explicit `DialogNode` targets:

```ts
import { DialogNode, HOOK_RESULT } from 'starmade-npccreator';

const success  = new DialogNode('entryHired', 'Great, you are now crew!');
const crewFull = new DialogNode('entryCFull', 'My ship is full. Come back later.');
const refused  = new DialogNode('entryRef',   'I will not serve a rival faction.');

b.customHook(
  {
    funcName: 'hireHookFunc',
    body: ['return dialogObject:hireConverationPartner();'],
  },
  {
    [HOOK_RESULT.SUCCESS]:            success,
    [HOOK_RESULT.CREW_FULL_OR_IN_TEAM]: crewFull,
    [HOOK_RESULT.FACTION_MISMATCH]:   refused,
  }
)
```

---

## Custom hooks

### Simple custom hook

```ts
b.customHook(
  {
    funcName: 'openGateHook',
    body: [
      'local ok = dialogObject:activateBlock(10, 0, 5, true)',
      'if ok == 0 then return 0 end',
      'return -1',
    ],
  },
  {
    0:  new DialogNode('entryGateOpen', 'The gate is now open.'),
    [-1]: new DialogNode('entryGateFail', 'Gate could not be opened.'),
  }
)
```

### Using the Hooks factory directly

```ts
import { Hooks, HOOK_RESULT } from 'starmade-npccreator';

b.customHook(
  Hooks.destroyShip('ENTITY_SHIP_hostile_01'),
  {
    [HOOK_RESULT.DESTROY_SUCCESS]: new DialogNode('entryDone', 'Target destroyed!'),
    [HOOK_RESULT.NOT_FOUND]:       new DialogNode('entryMiss', 'Target not found.'),
  }
)
```

### Multi-code hook (custom quest logic)

```ts
b.customHook(
  {
    funcName: 'questStatusCheck',
    body: [
      'local player = dialogObject:getOwnName()',
      'local val = (_dbGet("SELECT status FROM npc_quests WHERE player=?", player) or "none")',
      'if val == "complete" then return 2 end',
      'if val == "active"   then return 1 end',
      'return 0',
    ],
  },
  {
    0: new DialogNode('entryOffer',    'Will you take this mission?'),
    1: new DialogNode('entryActive',   'You already have this quest active.'),
    2: new DialogNode('entryComplete', 'You have already completed this mission.'),
  }
)
```

---

## Persistent state: HSQLDB

### Editor quests: HSQLDB remains the selected provider

The visual editor stores quests in `npc_quests` using StarMade's installed
`lib/hsqldb.jar`. Its generated URL is
`jdbc:hsqldb:file:./server-database/<world>/npc_data/npc_state`; this is not a
native game table. The world name is lowercased and currently restricted to
ASCII letters, digits, underscores and hyphens; empty, unset and unsafe paths
are rejected before any connection opens.

The installed build reads the world through
`ServerConfig.WORLD:getCurrentState()`. The pinned reference fork also has a
`getString()` convenience method, but that method is absent from the installed
build. A permanent regression evaluates the generated bootstrap with the real
ServerConfig and LuaJ JSR-223 compiled-script bindings; replacing ServerConfig
with a fixture is not sufficient evidence for this boundary.

Generated DDL quotes identifiers with HSQLDB's uppercase name convention and
places literal defaults before constraints. Custom declarations accept a
restricted type/constraint grammar, not arbitrary SQL. `TEXT` normalizes to
`LONGVARCHAR`; composite primary keys must reference declared columns.
Canonical uppercase quoted identifiers are accepted on reimport without altering
quotes, commas or parentheses inside SQL string defaults. Lua imports recover
standalone custom table declarations; duplicate/case-aliased declarations,
modified built-in schemas and unrepresentable DDL are rejected. Custom tables
cannot use reserved built-in table names.
Quest and generic-memory blocks no longer automatically initialize each other's
subsystem. Dependencies come from actions and conditions actually dispatched
from the active greeting, not all blocks present in the workspace. Detached
drafts and disabled subtrees do not create storage. Enabled standalone table
declarations remain explicit initialization requests; custom-table readers and
writers must have a matching enabled declaration (case-insensitive SQL names).
An active expression containing a disabled condition blocks export: enable or
disconnect it explicitly. Reward reputation/flag options activate only their
respective reputation/memory dependencies, not the quest table.

The native subsystem corpus checks all 64 built-in combinations, including a
second initialization and detached/disabled drafts, against actual HSQLDB table
metadata. A separate native corpus follows a 19-action chain through the actual
factory entry/answer/reaction edges, before and after real Blockly reimport.
It verifies ordered memory, reputation, cooldown, stock, flag, world, quest and
custom-table writes, SQL defaults and a separate player's unchanged memory.
This does not qualify the full game conversation lifecycle or reward
delivery/replay semantics; the fixture's game-state recorder remains stubbed.

Success-only persistent mutations now retain their connected successors. Imports
reconstruct these linear chains and their final text/duration, with explicit
cycle, depth and total-expansion limits. The supported condition, inventory/crew,
quest-offer, stock-sale, destruction and custom-hook result sockets retain nested
actions, including further conditions and canonical value-display/Continue chains.
Notifications, conversation-state setters and explicit sequences retain their
successors. Native tests assert the actual emitted branch code before following
its edge, then check two players' SQL writes and final messages before and after
real Blockly reimport. An inverted predicate must fail that native oracle.

Custom SQL `Get` declares its `VAR` destination in the current dialog instance.
Connect a Var Reference to a following action or typed condition; no floating
constant with the same name is needed or permitted. Repeated reads of the same
name replace that dialog's value. Another dialog, even for the same player,
cannot replace it. Quantities and coordinates are evaluated when their native
hook runs, not when the dialog is created. The editor does not copy an unknown
runtime value into the literal fallback field.

`DEFAULT` accepts `nil`, booleans, finite numbers or double-quoted Lua string
literals. It applies only to a missing row or SQL NULL, not false, zero or an
empty string. Read failure invalidates the previous value; consumption before
a successful read reports `UNINITIALIZED_RUNTIME_VARIABLE`. SQL table/column
identifiers and the Lua destination name are validated before export. Canonical
read bodies, context closures, successor chains and typed reference sockets are
preserved on import. Native tests interleave two dialogs for Alice and one for
Bob, qualify JDBC types/defaults/errors and detect context-sharing, discarded
argument and stale-value mutations. Inventory delivery in this particular
corpus is an explicit boundary double, not a game-effect qualification.

Hookless menus reached through supported action results or linear successors are
preserved, including confirmation YES/NO action children. A terminal choice now
becomes a Choice followed by Say with the actual target text, not an invented Back.
Plain Say blocks with a following action also require an explicit **Continue**
button. Entering the text does not execute that action, even when its duration
is zero. The `NPCC_MENU_V1 npc_say` marker preserves the original Say block and
its next connection during Lua import; modified, missing or extra continuation
buttons are rejected rather than silently discarded. An active Say cannot lead
to a disabled successor. This does not change the low-level API's explicit hooks.

Empty text remains empty. Export uses a nonempty native format template with an
empty argument to avoid the installed engine's exception when logging a raw
empty TextEntry. Lua import restores the empty authored text, not a space or a
placeholder. Native qualification checks entry, re-entry, duration and both
native message formatters. Its machine-readable test outcomes are retained in
`coverage/hooks-native-results.json`, separately from coverage measurements.

Generated Say + Menu and Confirmation nodes carry `NPCC_MENU_V1` metadata so a
two-button menu is not misidentified as a confirmation. Unknown, duplicate,
unattached or hooked menu markers fail explicitly.

Back uses lexical menu ancestry, not the last action node. Its default destination
is the parent menu (the root points to itself); imported self and higher-ancestor
links retain an explicit depth in block data. Invalid depths block export. This
also applies to confirmation and quest-offer descendants. Native tests traverse
real answer edges, assert object identity rather than `State.equals`, and verify
that returning does not repeat a prior SQL write. Deliberately wrong destinations
and discarded confirmation writes must fail those tests.

Imported node comments use Blockly's comment icon rather than ignored `extraState`.
Canonical `NPCC_COMMENT_V1` JSON comments retain multiline text and quoted content;
generated section headings are not user comments. Disabled menu buttons remain
disabled without contaminating the next button. Zero and sub-500ms durations are
retained by the real fields. Preserving an empty text does not qualify native
display of it: the installed empty-message entry failure remains recorded.

Automatic reentry into an ancestor menu, links back to an ancestor action, and
individually disabled buttons in canonical confirmations/offers cannot currently
be reconstructed faithfully and reject; preserve the original Lua. Complete
result-set/metadata reconstruction across all block families remains corrective
work; there is no general Lua round-trip guarantee. Import also keeps
world comparison operator values valid for their actual Blockly dropdown and
does not fabricate nonexistent success/free fields.

Conditions, inventory/crew actions, credit transfers, stock sales, world actions
and custom hooks imported from Lua carry an exact `resultCodes`
array in Blockly `extraState`. They expose one labeled statement socket per code,
retaining order, distinct destinations, nested effects and waiting text/duration.
The imported mode has no implicit next connection and invents no absent result.
Every declared result needs a connected action; deleting one blocks Lua export.
An action with no declared results remains an editable draft, not a valid export.
Existing JSON without this metadata keeps the previous default block shape and
default paths. Changing an imported activation to Toggle while retaining a code-1
path blocks export rather than silently removing that path.

Native allowed sets are activation/gravity `0,1,-1`, toggle `0,-1`, movement `-1`,
destruction `1,-1`, and legacy tutorial `0` (preserved on import, active export
blocked on 0.304.7). A subset is preserved exactly; an unexpected
native result is rejected. Custom hooks retain arbitrary distinct signed-int32
codes, including both extrema, their raw body, formal parameters and bound values.
The canonical `NPCC_CUSTOM_HOOK_V1` comment prevents new authored custom hooks
from being misclassified as built-in actions, with LF or CRLF source line endings.
Imported Lua is still never executed
to infer behavior. Result arrays are bounded and validated before block shaping;
reshaping refuses to detach an already connected child.

The native result corpus executes generated guards and installed hook dispatch
before traversing the corresponding edge and asserting isolated HSQLDB effects.
Two player fixtures and before/after real Blockly reloads exercise every listed
code. The custom hook computes the full signed-int32 range from native positive
credit inputs (PlayerState clamps negative credits); this is not a payment test.
World/item/crew effect methods are explicit doubles. Wrong-edge and modified-custom-body
mutations fail. A separate native graph corpus inspects every singleton result
for the 15 binary checks and eight item/crew/stock/credit blocks, verifies that all
other native result edges are absent, and detects an invented edge. Real Blockly
tests cover every nonempty subset, repeated reloads, and empty/zero wait metadata.
This qualifies graph preservation, not payment, inventory delivery or recruitment.
Simple and advanced quest offers retain step zero, empty labels/text, escaped or
empty quest IDs, and the offer/start nodes' comments and durations. Advanced
check and other supported linear actions retain their waiting text and duration;
editable Say fields remain authoritative. Objective annotations retain the quest
ID even for a terminal objective. A connected successor requires an explicit
Continue button; its label and disabled state survive import. Back in that
successor's submenu returns to the objective without repeating the earlier action.
Malformed objective annotations and unrepresentable routing are rejected.

Sequences use `NPCC_SEQUENCE_HOOK_V1` to preserve their identity even when the
body calls a built-in method. Source is not split at semicolons; literal strings,
comments, nested blocks and bound parameters survive canonical reimport. A new
sequence defaults to `return 0`. Authored code must explicitly return integer zero
to advance; a missing/invalid result fails the existing guard. This is a one-shot
hook, not a durable scheduler. Global function extraction tracks lexical blocks
and skips quoted/long strings and ordinary comments, so an internal `end` does
not truncate a sequence. Canonical disabled bodies use collision-safe comments
and remain editable without executing them.

Native quest tests check real hook dispatch and durations, independent quest IDs,
step zero, two-player HSQLDB isolation, Continue ordering and exact state identity,
before/after actual Blockly reload. They detect altered steps, wrong parent edges
and modified sequence literals. Empty-text metadata is covered in Blockly;
empty native message display and the in-game conversation lifecycle remain
unqualified. General opaque conversion reporting is still unfinished; none of
these checks provides a general Lua round-trip guarantee.

Persistent dialogs require explicit **Persistent project ID** and **module ID**
fields on their greeting (including conditional greetings). Each ID contains
1–48 lowercase ASCII letters, digits or underscores, starting with a letter or
digit. There is no automatic ID derived from a filename, display label or NPC
name. Existing imported dialogs without IDs must be assigned them explicitly;
Lua exported with scope metadata preserves the IDs on import.

Within each world database, project `campaign` uses schema `NPC_P_CAMPAIGN`.
Every JDBC operation selects that schema. A version-1 `NPC_CREATOR_SCHEMA`
marker records the project ID; unknown versions, mismatching identities and
nonempty unversioned schemas stop initialization without replacing data.
Changing either ID selects another namespace; it does **not** migrate progress.
Keep IDs stable when renaming scripts or NPC display labels.

| Data | Sharing boundary within one world |
| --- | --- |
| Quests, memory, flags, cooldowns | Project + module + native player key + authored key |
| Reputation | Project + native player key + explicit `NPC_ID` |
| Shop stock | Project + explicit `SHOP_ID` + item type |
| World values | Project + authored key, shared by players and modules |
| Custom tables | Project + the declared primary key; player helpers use the native player key |

Use the same project and module IDs only when cross-NPC progress is intended.
Distinct modules can intentionally share reputation/shops/world values through
the explicit IDs above. A module prefix plus its quest/memory/cooldown key may
occupy at most 255 UTF-8 bytes; longer or empty keys fail instead of truncating.

Connections, prepared statements and result sets are operation-scoped and closed
in reverse order, including error paths. Binding counts include nil arguments;
booleans, numbers and strings use typed JDBC setters. Reads distinguish SQL NULL,
false and zero. Numbers outside Lua's exact integer range are rejected.
Generated stock withdrawals use a conditional UPDATE and affected-row count;
other built-in updates use single-statement MERGE operations.

Internal SQL-only transaction callbacks reuse one connection, commit only after
the callback succeeds, and attempt rollback and cleanup on failure. Their context
is JVM-thread-local: an unrelated simultaneous LuaJ caller cannot join another
caller's transaction. Nested transactions on the same thread are rejected. A
commit or connection-close exception does not prove that the write was undone;
do not automatically retry a game effect in response to that exception.

The editor's Stock Sell and quest mutation actions use a project-local effect journal with immutable
operation payloads, player locks, append-only attempt evidence and
pending/committed/failed/reconciliation-required states. Journal tables are
reserved in both authoring interfaces. Unknown versions, missing journal tables
and unclassified public-schema journal rows stop initialization without recreating
lost evidence. The native adapters have separate purchase and quest contracts
below; SQL and game-save atomicity remains unqualified.

### Journaled quest rewards

Quest Start/Offer creates a durable UUID for a new run. An already active run is
retained, including its current step. A previously committed start callback is
inert even after completion; a fresh start intent can create a new run after a
completed/failed one. Start, step and failure writes share the player's
project-wide economic lock with purchases and rewards.

Each native action attachment captures one scalar callback UUID during `create()`.
On its first invocation, a step/failure/reward callback records the current quest
instance. Replaying that callback cannot attach it to a later instance. A callback
never invoked before has no previously observed run; its first invocation binds
the then-current run. SQL Read contexts preserve this capture lifetime.

Quest Reward requires both `QUEST_ID` and `OPERATION_ID`. The operation ID names
one authored reward within one quest instance; changing a label or layout does
not create another reward. Reopening or visiting another NPC with the same
project/module/quest/operation identity reuses the claim. Reusing an operation
with different amounts or flags is a payload conflict, not an implicit upgrade.
Quest Complete uses a separate reserved completion operation. A standalone
reward may follow completion in the same instance; inline completion rewards and
standalone rewards are distinct, so configure each intended grant only once.

Item rewards are either `(0,0)` or a positive catalog item/quantity pair. Credits
must be nonnegative exact integers, inventory totals must fit a Java int, and
reputation must remain within signed-int bounds. The adapter records snapshots,
verifies native delivery, then verifies credit addition. Reputation, flags and
quest completion are finalized together in SQL only after confirmed effects.
Result `0` follows the normal successor; `1` follows **Reward refused** and means
no reward was delivered (capacity or numeric limits). A full inventory leaves the
quest active and the failed claim retryable. Exceptions stop execution; they are
not successful or ordinary refusal outcomes.

Notification failures can happen after inventory changes. Ambiguous delivery,
credit writes or finalization retain `reconciliation_required` and the player
lock. A different callback or quest cannot bypass that lock. Do not delete these
records or replay uncertain effects automatically. Native tests cover two player
identities, actual hook transitions, callback/reopen behavior, file-backed HSQLDB
shutdown/reopen, 28 injected fault boundaries and deliberately broken adapters.
Those injected-fault tests alone do not establish process-crash behavior or a
coordinated game-save/database commit. The additional native-file process-halt
tests and bounded live delivery/reward recipes are documented below and in
`LIVE_AUTOMATION.md`; their limits remain explicit.

`NPC_QUEST_CONTRACT`, `NPC_QUEST_INSTANCES` and `NPC_QUEST_INVOCATIONS` are reserved
versioned tables. Read-only quest dialogs also check their integrity before
creating tables, so a missing progress/identity table cannot be silently rebuilt.
Old progress without a run identity requires explicit reconciliation, not an
inferred quest instance. Legacy reward blocks have empty new identity fields;
authors must supply them. Legacy unjournaled Lua is preserved as an unvalidated
import with diagnostics, never silently certified under the new semantics.

### Journaled stock purchases

Each Stock Sell hook instance binds a fresh UUID when `create()` constructs the
native dialog. Repeated callbacks for that instance reuse the same intent; a
confirmed purchase returns its previous result without another grant or debit.
This currently allows one successful purchase per block per dialog instance;
reopening a conversation is the intended way to create another purchase. Native
descriptor tests prove distinct IDs across two `create()` calls. The bounded
live hail/close, two-player and second-NPC checks are recorded in
`LIVE_AUTOMATION.md`; cooldowns still apply to newly opened conversations.

Enabling a SQL Read block does not change this lifetime. Ordinary hook arguments,
including the purchase UUID, are captured once in attachment-specific slots in
the dialog context; only explicit SQL-value references are evaluated at callback
entry. Native transition tests exercise repeated purchases with SQL reads, two
players, two dialog instances and separate sale attachments before/after import.
Older context bindings that recompute expressions at each callback are not
silently upgraded; preserve their original Lua and inspect the conversion issue.

Shop IDs are nonempty and at most 255 UTF-8 bytes. Item IDs are positive Java
shorts and must exist in the installed catalog; counts are positive Java ints.
Prices are nonnegative exact integers up to `Number.MAX_SAFE_INTEGER`. The
current inventory count plus the grant must also fit a Java int.

The purchase claims the player's project-wide economic lock, records balance and
quantity snapshots, and reserves stock in the same SQL transaction as its journal
phase. Item delivery happens next, outside SQL. A confirmed full-inventory refusal
releases the reservation without charging. A successful grant must have the
expected quantity before any debit; the balance must still match the snapshot,
and the debit is read back before finalizing the journal. Zero-priced purchases
do not write credits. Result `0` means confirmed or already confirmed; `1` means
insufficient credits/stock/inventory capacity. Errors are not successful branches.

An exception can occur **after** the native grant changed inventory, including
during network notification. An unconfirmed delivery/debit, interrupted later
phase or duplicate pending attempt therefore retains a reconciliation barrier,
including across HSQLDB file reopen. It also prevents another economic operation
for that player/project. Do not clear locks, delete journal rows or automatically
repeat effects to bypass this barrier. Automatic reconciliation tooling is not
provided. Back up and restore a coherent complete world as described below;
restoring isolated older player files beside newer SQL is unsupported.

A `committed` journal record confirms the effects observed by the callback; it
does not establish that the game's own player/inventory save was flushed in the
same atomic unit. No exactly-once or coordinated-save guarantee is claimed.
Stock edits by external code and game-state writers outside these helpers are
not serialized by the project journal.

The concurrent-purchase corpus runs separate generated runtime instances on
real JVM threads. Latches force contention over the last stock item, the same
player's first claims, an already pending purchase and a duplicate callback.
It checks final stock, balances, inventory, journal rows and retained locks;
another player can finish while the first purchase is paused outside SQL.
Removing the conditional stock reservation must fail this corpus. A conflicting
first claim can raise a JDBC uniqueness error before effects; it is not silently
reported as a successful purchase.

The crash corpus uses `Runtime.halt` in disposable JVMs, without SQL shutdown or
Java shutdown hooks, then opens the actual files in a fresh JVM. It covers claim,
reservation, delivery, debit and finalization boundaries, including interrupted
SQL transactions. All thirteen required interruption cases save and reload actual
native player files in separate JVMs, from claim through finalization. A committed purchase
survives that process restart, replays without effects and permits another
purchase without general administrator approval. Interrupted pending operations
remain locked even when their native checkpoint contains the effects: a balance
comparison is not sufficient proof for automatic journal finalization.
One additional diagnostic deliberately restores an actual older player file
beside newer SQL data. This remains executable evidence of an unsupported
mixed restore, not a successful recovery assertion. Neither corpus is live
StarMade world-save acceptance. No live world or player data is accessed.

**Restore contract — owner decision, 2026-09-20:** restore a coherent complete
world, including NPC HSQLDB data and all native player/cargo/entity data from the
same checkpoint. Do not copy individual files from an active world, mix backup
generations, or restore only player files beside newer NPC SQL. Use a stopped,
cleanly saved world for backup/restore; live snapshot coordination is not qualified.
The runtime does not detect every incoherent partial restore. The diagnostic
demonstrates the limitation: with an older player file and a newer committed
SQL record, the replay returns `0` without proving that the older file contains
the effect. Its previous release-blocking expectation of automatic mismatch
detection was changed only after the owner explicitly selected coherent complete
world restores instead. This is an unsupported case, not a repaired detection
feature or an exactly-once claim. Required crash tests now all reload actual
native files; their no-duplication and pending-reconciliation assertions remain.
Autosave synchronization, ambiguous-operation handling and live acceptance still
need qualification before the economic release. The cargo fixture below adds
whole-owner serialization evidence, not a full running-world acceptance claim.

#### Engine-assisted recovery investigation

The owner requested investigation of automatic engine-assisted recovery before
introducing mandatory administrator approval after restart. No blanket restart
fence has been implemented. The original investigation used StarMade-Open at
`decf3a1990f29b9505041f122188bf19489bcf7e`; installed API signatures were checked
without disassembling method bodies or copying external implementation code.
The current 0.304.7 qualification uses source revision
`e5a3b49d86943c4d618cea6512e28fa0b95901df`. This change of reference does not
transfer earlier live-world acceptance to the new engine; the historical
observations below retain their original scope until independently rechecked.

| Native path | Observed boundary |
|---|---|
| `PlayerState.updateDatabase()` / `PlayerTable.updateOrInsertPlayer()` | Identity, faction and permission metadata; not a credit/inventory flush. |
| `GameServerController.writeEntity(DiskWritable, boolean)` | Delegates the entity file write. Player serialization includes credits and personal inventory. Volatile entities and some untouched transient entities can return without a tag write; return alone is not a universal persistence receipt. |
| `EntityFileTools.write(...)` | Serializes a temporary file and replaces the entity file under a per-file lock. The inspected source uses copy/delete operations, not one SQL/file commit. A normal synthetic write/read/replace probe succeeded against the installed class. |
| `AIPlayer.setConversationState(...)` | The inspected conversation-state map is absent from its serialized tag; it cannot serve as a durable purchase receipt. |

The current corrective runtime now calls the native writer before SQL
finalization. This is a tested boundary, **not yet an accepted recovery fix**.
The journal records `native_save_pending`, then `native_save_confirmed` only
after the writer returns for all selected entities. The latter phase records
writer completion, not a power-loss-safe receipt. SQL-only quest effects do not
force an unrelated player save. Native writes remain outside SQL transactions.
A crash after that save but before journal finalization still
requires a durable way to distinguish an applied operation from an unapplied
one. Balance/count equality alone is insufficient because other gameplay can
change them. An entity-file replacement failure, autosave concurrency, external
game-state writers and restoring mismatched backups also need qualification.
`NativePlayerSaveFixture` now exercises actual `PlayerState.toTagStructure()` and
`fromTagStructure()` through the installed `GameServerController.writeEntity()`.
The write is invoked by LuaJ through the actual player/state/controller chain,
not by a replacement save callback. An obstructed synthetic temp directory makes
the native writer throw; another JVM confirms that the earlier checkpoint is
still readable. Deliberately removed metadata rows are detected independently
for each player, so passing file assertions cannot hide missing SQL metadata.
Two player files retain independent credits/personal-inventory values, unsaved
memory changes leave the old checkpoint intact, and a second JVM reloads the
updated values without retaining the first JVM's objects or metadata database.
The fixture bypasses server startup and supplies isolated HSQLDB metadata and an
empty faction registry; it does not run a live world. The earlier synthetic
`DiskWritable` probe is retained as historical exploratory evidence only.

An important target distinction remains: `PlayerState.getInventory()` can select
personal cargo, creative or virtual inventory instead of personal inventory.
The player tag saves personal inventory, while cargo belongs to its container.
A player-file save alone must therefore **not** be advertised as persisting every
native `giveType()` destination. The save plan now resolves a cargo inventory
through its native manager and selects both the player and the cargo owner. It
rejects detached inventories, unavailable/volatile/virtual targets and transient
targets whose writer can skip the tag. It rechecks destination/owner identity
before writing; unsupported inventory destinations are refused before effects,
never redirected to personal inventory.

The cargo regression uses genuine `Ship` and `PlayerState` constructors, native
personal-cargo selection, `giveType()`, capacity calculation and network-buffer
enqueue. Whole-ship tags pass through the actual controller writer, file reader
and `Ship.fromTagStructure()`; no fixture replaces the cargo serializer. Tests
check purchases and quest completion/rewards for two players with separate cargo
owners, unchanged personal inventories, exact queued notification counts, inert
committed replay, and file reload in a second JVM, before and after Blockly
import/regeneration. Omitting the cargo owner or substituting the other player's
owner must fail the saved-quantity assertions.

Write-error cases obstruct only disposable temporary files: failure before the
player write retains both older checkpoints; failure before the cargo write
leaves the saved debit but the older cargo; native metadata failure after both
files were written still retains reconciliation. Each case preserves stock
reservation and the player lock, refuses repeat/new purchases and does not
compensate or replay an ambiguous native effect automatically.

Three further disposable process-halt cases stop after the player write, after
the cargo write, and after SQL commit. Recovery opens the actual HSQLDB and
native files in a new JVM: partial/pending operations remain locked without
repeating effects; the committed case replays inertly and permits a new purchase.
These are process-crash windows, not a power-loss or coordinated world-save proof.

Permanent writer-ordering tests cover both player files and complete cargo-owner
files. After an initial native save, the fixture holds the engine's actual
per-file lock and starts a competing native writer. A latch and bounded thread
state inspection establish that it is blocked on that exact lock. The existing
file is still readable with its old values; the fixture then mutates the live
object, releases the lock and reloads the new file to check the updated values.
Cargo cases retain separate owners and unchanged personal inventories. Removing
the lock registration, substituting a stale duplicate object, or expiring the
observation deadline must fail this oracle. In particular, the native lock does
not itself prevent a caller from writing a stale duplicate object after acquiring
it. These tests do not certify cross-process writers, autosave lifecycle ordering,
power-loss durability or interruption during native file replacement.

An installed-JAR fault injection confirms a replacement hazard:
after the writer has copied the old primary file and deleted it, failure to
open the replacement can leave the primary `.ent` absent. The `.old` file and
pending `.tmp` file remain readable but contain different credits/items. A fresh
JVM's direct `GameServerController.readEntity()` call rejects the missing primary
instead of selecting either copy automatically. No recovery was performed in
this test, and full server login/startup was not exercised. The permanent
regression uses path-filtered `strace` IO-error injection and verifies that an
intact primary fails the missing-primary oracle. Do not choose a copy
independently of the NPC SQL state; retain the coherent complete-world restore
requirement. Native writer ordering is not a claim of atomic file replacement.

This original API-only fixture bypasses server startup and voxel refresh. Its
catalog fills legacy IDs missing from the installed XML and permits synthetic
module connections. Actual block layout, live network delivery, installed
configuration compatibility and the autosave/world lifecycle remain unqualified.
Installed binaries, the native library and configuration are read-only test
inputs, not sources or files bundled into the editor.
Actual obstructed-directory write errors now run inside both purchase and quest
fault matrices (26 and 28 cases respectively): the journal remains unresolved,
the older native checkpoint survives, and replay grants nothing again. Omitting
the native save is detected by separate purchase/reward mutation tests.
A durable operation/snapshot receipt, recovery of ambiguous pending operations,
autosave synchronization and coherent backup restoration remain open. No
power-loss or exactly-once recovery guarantee follows from these fixtures.

New Lua exports/imports preserve the complete purchase fields and per-instance
intent binding. A substituted static or missing intent binding is rejected.
Legacy stock-sale Lua retains its original source and cannot silently convert
its old unjournaled body into a qualified purchase. Rebuild the sale in the
editor after inspecting the conversion report; existing recovery remains available.

These SQL guarantees do **not** make credits, inventory and SQL one transaction.
Editor persistence now obtains the player key from
`dialogObject:getEntity():getUniqueIdentifier()` and validates it against the
native PlayerState name. The identifier is name-based, not an account UUID:
renaming the account requires explicit reconciliation. Renaming an NPC or its
display label does not change the player key.

Before project initialization, the `PUBLIC` identity marker must match
`playerstate-name/v1`. Nonempty unscoped legacy tables cause
`LEGACY_PERSISTENCE_RECONCILIATION_REQUIRED`; their rows are left untouched and
no missing identity marker is written. This check also applies when an identity
marker already exists: it cannot establish which project owns old rows. Stock,
world values and declared custom tables are checked as well as player progress.
Unknown or malformed identity markers also stop initialization. These runtime
guards never migrate rows automatically; the separate offline tool below is an
explicit administrator operation.

Legacy ownership reconciliation remains unfinished: quarantine does not make
old quest drafts safe to deploy. Isolated native tests exercise two player
identities, separate project/module/world script instances, shared state within
an explicit scope, invalid schema markers, and disk shutdown/reopening. They do
not by themselves qualify actual server restart/reward delivery in a running
game. Separate opt-in recipes on the authorized disposable server now cover
bounded reward, two-player and paid-door save/restart/replay behavior; see
[live qualification](LIVE_AUTOMATION.md). Those recipes deliberately mutate
test-world state. Offline migration fixtures only create their own temporary
databases, and runtime initialization never performs an automatic migration.

### Offline legacy quarantine and recovery

`emitLegacyMigration` generates a separate administrator Lua script. It moves
legacy editor tables from their original `PUBLIC` names to deterministic
`NPC_Q0_...` names and records a version-1 `PUBLIC.NPC_CREATOR_MIGRATIONS` journal.
It does not modify native game tables or assign old NPC-keyed rows to players.
Only the six built-in legacy tables and explicitly listed editor-owned custom
tables are selected. Other tables and existing project schemas remain in place.

The qualified administration profile is **Linux/POSIX, OpenJDK 24.0.2, the
installed LuaJ 3.0 libraries and HSQLDB 2.3.4**. There is no Java source/compiler
dependency. This is not a claim of portability to all JVM or database versions.

1. Stop the database owner and keep it stopped throughout inspection and apply.
   Begin with a complete offline copy of the editor's `npc_state` files, not the
   native game database. The tool refuses missing databases and existing `.lck`
   files; it never removes a lock. A stale lock requires owner/process checks,
   not blind deletion. Preserve the original copy and its permissions.
2. Prepare an existing private backup directory with mode `0700`, use a new
   `.tar.gz` name, and list all selected custom tables explicitly. The archive
   contains the **entire editor database**, including private progress and any
   other schemas. Protect it as private data; never commit or upload it.
3. Generate a `dry-run` script using the [API](API.md#emitlegacymigration), save it
   to a private file, and run it with the installed libraries:

   ```sh
   java --add-opens=java.base/java.security=ALL-UNNAMED \
     -cp '/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/hsqldb.jar' \
     lua migration-dry.lua
   ```

   The module option is specific to this offline process: the installed LuaJ
   reflects on the JDK's `MessageDigest` implementation. Do not add it to the game
   server's configuration. File hashing stays inside Java streams; LuaJ converts
   byte arrays to Lua strings, so writable Lua byte buffers are not used.
4. Require exit status zero, `NPCC_MIGRATION_COMPLETE`, and review the JSON report.
   Dry-run connections use `readonly=true;files_readonly=true`; tests compare
   database filenames, SHA-256 contents and modification times before/after.
   Review every mapping/count and the permanent `ownership: UNRESOLVED` warning.
5. Generate a separate `apply` script with identical paths/table list and the
   fresh report's fingerprint. Run it with the same command. Changed database
   bytes or configuration invalidate the fingerprint. Keep the owner stopped:
   this preflight is not protection against an administrator concurrently
   replacing files. The apply connection holds HSQLDB's file lock until closure.
6. Apply first creates a native **blocking** backup, reads the gzip stream through
   its integrity check, and records the archive SHA-256. A checkpoint makes the
   prepared journal durable **before** any rename. Renames preserve rows, NULLs,
   types and large objects; a final checkpoint persists completion. Existing
   archives, conflicting targets, altered backup digests or inconsistent
   journals/row counts stop the operation instead of being overwritten.

The backup is also the lossless export of the pre-migration database. To inspect
or restore it, verify its recorded SHA-256, inspect archive entry paths, and
extract only into a **new private empty directory**. Never unpack it over a
running database. Open that restored copy with the matching HSQLDB driver and
verify the original table names, counts and payloads. Native tests perform this
restore and compare the original data, including CLOBs and existing project rows.
Database rollback and Lua-script rollback are separate operations.

For interruption recovery:

- After a durable journal exists, run a fresh dry-run with the **same** archive
  and table list, then apply its new fingerprint. Already renamed tables remain
  untouched; remaining sources are renamed. Repeating a completed migration
  preserves the archive and data.
- If the archive exists but no populated journal was committed, source tables
  have not been renamed. Preserve that archive and select a **new** backup name,
  then repeat dry-run/apply. An empty interrupted journal can be initialized.
- After an actual process crash, verify the old process is terminal and preserve
  a complete recovery copy, including logs and the stale lock. Have the owner
  perform normal HSQLDB recovery and clean closure **on that copy** before taking
  a fresh dry-run. The tool intentionally does not remove locks or silently
  perform writable recovery during dry-run. Hard-stop tests preserve the stale
  fixture lock, recover the owned copy with the installed driver, and then resume.
- Never edit a journal, delete a quarantine table, or replace its archive to make
  a diagnostic disappear. Preserve conflicting copies for explicit review.

Completion means **quarantine completed**, not ownership reconciled. Use the
report to inspect the quarantine tables or restored export. Build an explicit
mapping from original rows to independently verified player identity, project,
module and authored key; keep evidence for each attribution. NPC homonyms and
previously conflated rows cannot be separated from their names alone. Leave
unresolvable rows in quarantine. Any approved reconciliation must be performed
on a backed-up copy, preserve the original archive, respect `module:key` keys,
and verify counts and values before deployment. No automatic reconciliation or
reward replay is implemented by this tool.

### TypeScript API: the same HSQLDB world profile

Use `new HsqlState({ projectId: 'my_project', moduleId: 'my_npc' })` and pass it
as the builder's `db` option. The API and editor share initialization, schema
guards, JDBC cleanup and the installed HSQLDB driver. There is no configurable
database path or alternate provider. Custom tables belong to the project schema
and are deliberately shared between its modules; use distinct table names when
module separation is required. See the [API reference](API.md#hsqlstate).

Use `db.playerKey()` inside hooks for native player identity.
`dialogObject:getOwnName()` is the conversation partner/NPC's name and must not
be used as the player key. No engine UUID or reassignment of old rows is assumed.
The removed `SqliteState` export only throws `SQLITE_PROVIDER_REMOVED`; old files
need separate, explicit reconciliation. Never rename a SQLite file to the HSQLDB
path. Legacy `npc_sqlite_*` Blockly IDs are compatibility names, not a provider.

The NPC database follows the active world's directory, without maintaining a
separate editor-side world/save registry. Qualification checks isolated world
files, shutdown/reopen and player isolation. It does not establish that a live
world backup includes a coherent copy of these files; qualify the game's backup
operation separately and use the stopped-owner procedure for offline maintenance.

### Credit adjustments and persistence are separate effects

The credit block validates integer deltas and existing balances within Lua's
exact-integer range. An unavailable player or insufficient funds returns `-1`
without changing the balance. Invalid/range-losing balances throw
`CREDIT_BALANCE_RANGE`; a setter that does not produce the intended balance throws
`CREDIT_WRITE_UNCONFIRMED`. Neither failure may be silently retried as a payment.
These guards qualify one adjustment, not a transaction with inventory, world
actions or SQL. Composite rewards, simultaneous payments and crash reconciliation
remain separate acceptance requirements.

---

## Working with HOOK_RESULT codes

Always use `HOOK_RESULT` constants instead of magic numbers. This protects against StarMade API quirks:

```ts
import { HOOK_RESULT } from 'starmade-npccreator';

// WRONG — destroyShip returns 1 on success, not 0
node.addReaction(0, successNode)

// CORRECT
node.addReaction(HOOK_RESULT.DESTROY_SUCCESS, successNode)  // 1
node.addReaction(HOOK_RESULT.NOT_FOUND, failNode)            // -1
```

Full list of confirmed codes — see [API.md → HOOK_RESULT](./API.md#hook_result).

---

## Emitting Lua

```ts
import { LuaEmitter } from 'starmade-npccreator';

const lua = LuaEmitter.emit(script);

// Write to file
import { writeFileSync } from 'fs';
writeFileSync('my_npc.lua', lua, 'utf8');
```

### Generated Lua structure

```lua
--[[
  NPC dialog script: my_npc
  Generated by StarMade-NPCCreator
--]]

-- (preamble / HSQLDB init if db was provided)

-- Hook functions
function hireHookFunc(dialogObject)
  return dialogObject:hireConverationPartner();
end

function create(dialogObject, bindings)

  local dSys    = luajava.newInstance("...DialogSystem", dialogObject)
  local factory = dSys:getFactory(bindings)

  -- Hook instances
  local hook_hireHookFunc = luajava.newInstance("...DialogTextEntryHookLua", "hireHookFunc", {})

  -- Dialog nodes
  local entry        = luajava.newInstance("...TextEntry", dialogObject:format("Hello!"), 2000)
  local entryHired   = luajava.newInstance("...TextEntry", dialogObject:format("Welcome aboard!"), 2000)
  -- …

  -- Root entry
  factory:setRootEntry(entry)

  -- Attach hooks
  entry:setHook(hook_hireHookFunc)

  -- Hook reactions
  entry:addReaction(hook_hireHookFunc, 0, entryHired)

  -- Player choices
  entry:add(entryHired, dialogObject:format("Hire me"))

  dSys:add(factory)
  return dSys

end
```

---

## Low-level API: DialogNode and ScriptDefinition

For advanced cases where the `DialogBuilder` fluent API is too constraining, build the tree directly.

### Building nodes manually

```ts
import { DialogNode, ScriptDefinition, LuaEmitter } from 'starmade-npccreator';

const script = new ScriptDefinition({ name: 'manual_npc' });

const root = new DialogNode('entry', "Hello {name}! What can I do for you?");

const hireNode    = new DialogNode('entryHire',    'Please wait...');
const successNode = new DialogNode('entrySuccess', 'Welcome aboard!');
const failNode    = new DialogNode('entryFail',    'Could not hire you.');

const hireHook = script.registerHook({
  funcName: 'hireHookFunc',
  body: ['return dialogObject:hireConverationPartner();'],
});

hireNode.setHook(hireHook);
hireNode.addReaction(0,  successNode);
hireNode.addReaction(-2, failNode);
hireNode.addReaction(-3, failNode);

root.addChoice('Hire me (free)', hireNode);
root.addChoice('Goodbye.',             new DialogNode('entryBye', 'Safe travels!'));

script.root = root;

const lua = LuaEmitter.emit(script);
```

### Shared nodes (back-links)

```ts
// entryRoot is reused as the "go back" target for sub-menus
const entryRoot = new DialogNode('entry', 'What else do you need?');
entryRoot.addChoice('Back to top', entryRoot); // self-reference allowed
```

The emitter deduplicates nodes by `varName` during the DFS walk.

---

## Patterns and best practices

### Pattern: credit-gated action

```ts
b.customHook(
  {
    funcName: 'creditGate5000',
    body: [
      'local ps = dialogObject:getEntity()',
      'if ps == nil then return -1 end',
      'if ps:getCredits() < 5000 then return -1 end',
      'ps:setCredits(ps:getCredits() - 5000)',
      'return 0',
    ],
  },
  {
    0:   new DialogNode('entryAccess', 'Gate opened. Access granted.'),
    [-1]: new DialogNode('entryDeny',  'You need 5 000 credits for access.'),
  }
)
```

### Legacy pattern: non-atomic quest flag (not a reward claim)

This historical read/check/write sequence is not race-safe or crash-safe.
`playerKey` must be supplied by a qualified identity adapter; an NPC display name
is not a valid substitute. Do not use this pattern to authorize one-time rewards.

```ts
body: [
  'local player = playerKey',
  `local done = ${db.exprGet('flags', 'value', 'player', '"0"')}`,
  'if done == "1" then return 1 end',
  ...db.linesSet('flags', 'value', '"1"', 'player'),
  'return 0',
]
// Local observation only: 0 = flag written, 1 = flag already observed.
```

### Pattern: daily cooldown (raw Lua in preamble)

```ts
const preamble = [
  db.emitInit(),
  '',
  'local function _isCooldownExpired(player, action, durationMs)',
  '  local now = luajava.bindClass("java.lang.System"):currentTimeMillis()',
  `  local last = ${db.exprGet('cooldowns', 'last_time', 'player', '0')}`,
  '  return (now - (tonumber(last) or 0)) >= durationMs',
  'end',
];
```

### Pattern: custom hook with multiple result codes

```ts
b.customHook(
  {
    funcName: 'repCheck',
    body: [
      'local player = dialogObject:getOwnName()',
      `local rep = ${db.exprGet('reputation', 'score', 'player', '0')}`,
      'rep = tonumber(rep) or 0',
      'if rep >= 200 then return 2 end',
      'if rep >= 50  then return 1 end',
      'return 0',
    ],
  },
  {
    0: new DialogNode('entryStranger', 'You are unknown to us.'),
    1: new DialogNode('entryMember',   'Welcome, member.'),
    2: new DialogNode('entryCommander','Welcome, Commander. The vault is open.'),
  }
)
```

### Pattern: chaining actions

Actions that always succeed (return `0`) can be chained by nesting builders:

```ts
b.addChoice("Pay and open gate", outer => {
  outer.customHook(
    {
      funcName: 'deductAndOpen',
      body: [
        'local ps = dialogObject:getEntity()',
        'if ps:getCredits() < 5000 then return -1 end',
        'ps:setCredits(ps:getCredits() - 5000)',
        'dialogObject:activateBlock(10, 0, 5, true)',
        'return 0',
      ],
    },
    {
      0:   outer._node, // stay on same node after action
      [-1]: new DialogNode('entryNoCr', "You don't have enough credits."),
    }
  )
})
```

### Pattern: generate and write to file (Node.js)

```ts
import { DialogBuilder, LuaEmitter } from 'starmade-npccreator';
import { writeFileSync, mkdirSync } from 'fs';

function buildScript(): string {
  const script = new DialogBuilder({ name: 'trading_npc' })
    .greeting('Hello {name}!')
    .addChoice('Hire me', b => b.hire(0))
    .addChoice('Goodbye.', b => b.goBack())
    .build();

  return LuaEmitter.emit(script);
}

mkdirSync('dist', { recursive: true });
writeFileSync('dist/trading_npc.lua', buildScript(), 'utf8');
console.log('Generated: dist/trading_npc.lua');
```

### Pattern: building scripts from data

```ts
interface ShopItem {
  label: string;
  item:  Parameters<NodeBuilder['sell']>[0];
  price: number;
}

function buildShopScript(name: string, greeting: string, items: ShopItem[]): string {
  const builder = new DialogBuilder({ name }).greeting(greeting);

  for (const { label, item, price } of items) {
    builder.addChoice(label, b => b.sell(item, price));
  }
  builder.addChoice('Goodbye.', b => b.goBack());

  return LuaEmitter.emit(builder.build());
}

const lua = buildShopScript(
  'weapon_shop',
  'Welcome to the weapon shop, {name}!',
  [
    { label: 'Buy laser pistol (100 000 cr)', item: 'laser',  price: 100_000 },
    { label: 'Buy sniper rifle (150 000 cr)', item: 'sniper', price: 150_000 },
    { label: 'Buy helmet (50 000 cr)',         item: 'helmet', price:  50_000 },
  ]
);
```
## Editor replacement and recovery

The editor validates JSON structure and stages Blockly loading in a temporary
workspace before asking to replace existing blocks. Lua imports use the bounded
parser and never execute the imported script. File text is limited to 2 MiB;
serialized state is limited to 50,000 objects and 512 nesting levels. These are
resource limits, not a promise that every accepted graph can compile natively.

Cancellation, parse failures and staging failures leave the current project
untouched. A failed final load restores the previous serialized workspace with
the existing undo/redo context. If rollback itself fails, **Export** saves the
retained original JSON snapshot. The browser entry point also commits a durable
pre-replacement checkpoint before changing the editor. Further replacement and
Lua generation are blocked until reload to avoid overwriting the recovery copy.

The browser-local IndexedDB database `starmade-npc-editor-recovery-v1` stores one
current draft and one pre-replacement draft, including the exact script name.
This is editor recovery, not the portable project format planned for later and
not the game's HSQLDB quest database. Drafts need not compile as Lua to be saved.
Reload restores the current draft, including an intentionally empty workspace;
the startup example must not overwrite it or edits made while storage was read.
Names are bounded to 1024 characters and saved workspaces keep the import limits.

Open **Recovery** below the output panel for these controls:

- **Restore saved draft** restores the latest saved editor state after confirmation.
- **Restore before replacement** restores the checkpoint before an import, example
  or clear. The replaced editor becomes the previous checkpoint, so restoration
  itself is reversible. Ordinary autosaves do not replace this checkpoint.
- **Export saved recovery** downloads the raw versioned recovery envelope, even
  when corrupt/unsupported data cannot be restored. It is an inspection/repair
  artifact, not an ordinary workspace import: valid `current` and `previous`
  strings contain JSON objects with `name` and Blockly `state` fields.
  Use ordinary **Export** for a directly importable `.workspace.json` file.

Each read/write transaction compares its expected revision with the saved
revision before writing. A stale tab fails with `RECOVERY_CONFLICT`; its live
workspace remains available for export. Export that work before explicitly
restoring another tab's saved draft. The transaction also rechecks a newer writer
during explicit recovery; there is no silent last-writer-wins fallback. See the
[IndexedDB transaction scheduling contract](https://www.w3.org/TR/IndexedDB-3/#transaction-scheduling).

The recovery status is independent of generation success. Writes report success
only after transaction completion, with strict durability requested. Denied,
blocked, quota-exhausted or corrupt storage is reported without discarding the
saved record or substituting the startup example. Import/example/clear fail
before changing the editor if their required checkpoint cannot be committed.
If only the later autosave fails, the already-loaded workspace stays visible with
updated Lua and a recovery warning; the durable previous draft remains intact.
An unsaved/pending/error state requests the browser's unload warning.

Keep external JSON backups: IndexedDB remains scoped to the browser profile and
origin, and can be removed by browser data clearing, eviction, private-session
closure or disk failure. Moving the HTML or changing browser/origin can expose a
different store. Chromium's tested file-URL behavior is not a promise for every
browser. No operating-system power-loss or cross-browser migration guarantee is
claimed, and undo history is not persisted across reloads.

Slow file reads are rejected when the workspace or script name has changed in the
meantime. A newer import or a confirmed clear supersedes older pending reads.
Successful replacement starts a fresh undo history. Editable JSON drafts may be
loaded without a valid greeting, but validated Lua copy/download require exactly
one enabled top-level greeting and successful graph validation.

Regeneration preserves the selected help/output tab and shows a diagnostic after
root deletion. Copy reports success only after clipboard acceptance; the fallback
also checks the browser result. Download resources are released on browser errors.

Run `npm run test:coverage:runtime` for per-file 100% lines/branches on the corrected
scope and `npm run test:browser` for real Chromium regression. The latter checks
failed/cancelled imports, commit-time rollback, usable undo, successful import,
disabled-root rejection, root deletion and retained help context. Recovery tests
also exercise actual IndexedDB reload and browser restart with a retained test
profile, names/empty drafts, pre-replacement backup,
competing tabs, quota failure, double render/rollback failure and corrupt-record
export. The pinned
Blockly CDN request is fulfilled from the local dependency with networking off;
this is not certification of the still-unfinished offline distribution.

Complete opaque conversion reporting, all imported
field/schema semantics and full application-wide legacy coverage remain open.
