# Deterministic simulation — development branch

The local `Update3.0.0` editor provides a functional **Test** panel, shared
interpreter and headless scenario command. No release, main-branch change or
hosted-preview update accompanies this work. Integrated acceptance is recorded
separately in [the qualification report](SHARED_CORE_QUALIFICATION.md); passing
a simulation scenario is never native-game or deployment acceptance.

## Current execution boundary

`DialogueSimulator` admits bounded, data-only scenario input and validated
dialogue IR. `createProjectSimulator` loads a separate business-project snapshot,
projects the scenario's required dialogues, verifies NPC-definition ownership,
and attaches available business-node / Blockly-block origins to the trace.
Changes to the original project, scenario, report or inspected state cannot
modify an existing session.

Execution uses isolated fake ports only. It does not evaluate authored Lua,
load Java, connect to SQL or contact a game server. The fake inventory-full
switch and fixture catalog are explicit test inputs, not a model of native
inventory volume or a redistributed StarMade catalog. No StarMade source or
library is included.

The durable scenario envelope matches `ProjectScenario`: version, stable ID,
name, dialogue reference, seed, epoch clock, actors, initial ports, steps,
declared custom stubs and independently authored expectations. Its nested
objects now have closed simulation admission, byte/collection budgets and
identity-conflict checks. Actor contexts distinguish coherent world, SQL player
key, native numeric player identity, NPC definition and deployed NPC instance.

Commands are `enter`, `step`, `play`, `choose`, `replay`, `advance`, `inject` and
`observe-block`, `observe-position`, `poll-wait`, `cancel-wait`, `notify-close`
and `detach`. A new conversation requires a fresh invocation identity;
explicit callback replay retains the original attachment identity. Play stops
at a choice, terminal node, error or unsupported operation. It does not invent
choices, elapsed time, arrival, background scheduler ticks or retries. Restart
resets the complete simulation to the admitted initial state; it is not a
native world-save/restart qualification.

Ordinary SQL increments remain non-idempotent. Journaled purchases/rewards
retain payloads, terminal receipts and unresolved-player barriers. Paid
activation distinguishes request acknowledgement from an explicitly observed
target state and player-triggered confirmation. Quest callbacks bind to their
instance; operation receipts prevent duplicate reward or handover effects.
The L11 development adapter also executes central `structured-quest/v1`
transitions across NPC dialogues/modules. Conversation creation captures the
occurrence, including terminal occurrences; stale conversations cannot attach
themselves lazily to a newer quest. Definitions have one central owner namespace
and immutable rule descriptor. Replays retain their own receipts, held-item and
credit objectives do not consume inventory, and failure/abandonment have no player
reward effects. It reuses the same fake world and player-wide journal barrier:
a partial delivery stays blocked even if the changed inventory would now fail
an ordinary quantity guard. Stored reputation is shared with existing typed reads.
Snapshot reopening is still a fake interpreter restart, not a native process-crash
proof. Native-unavailable extension objectives/stage cycles stay unavailable here
as well; complete L11 authoring and native acceptance remain open.
Selected protocols have independent installed-runtime differential comparisons;
the remaining adapters are explicit simulation models, not universal native
qualification or independent proof of HSQLDB/player-save atomicity. A pending
duplicate commits its reconciliation marker before reporting a refusal. Only
terminal stale player locks may be cleaned; unresolved locks are not replayed.

Persistent addresses are logical world/project/module/owner keys, not copied
native SQL rows or portable native save files. Numeric reads/conversions use the
installed LuaJ/HSQLDB grammars (surrounding ASCII spaces only; no JavaScript
binary/octal syntax). LuaJ hex reads do not imply SQL hex-number acceptance.
Generic table writes support only a declared two-column schema: quoted `PLAYER`
VARCHAR of at least 255 characters with PRIMARY KEY, plus the requested quoted
numeric column, SMALLINT/INTEGER/BIGINT/DOUBLE, optionally NOT NULL. Constraints,
extra columns, text columns, defaults and fractional-to-integer rounding stop as
unsupported. Out-of-range writes fail before mutation. This is deliberately not
an arbitrary HSQLDB DDL interpreter. Memory increments use SQL numeric conversion,
not JavaScript Number coercion. Queued movement, gravity, activation, crew spawning,
HUD and tutorial requests are not observations of completed game effects.

Custom source is never executed. A stub must match the complete admitted
declaration, return only declared result codes and mutate only its declared
player-write credit/inventory resources. Stubbed traces remain explicitly marked
and reports always contain `nativeQualified: false` and
`worldSaveAtomic: false`. A scenario without expectations is `unasserted`, not
passed. Recorded sessions retain the original expected values; they are never
automatically replaced with observed simulator output.

## Local editor controls

Select a project dialogue, then **Test**. Create an isolated fixture or load a
bounded scenario JSON, select the actor, and use Start / Step / Play / Restart.
The default Alice/Bob fixture has 100 credits each, empty inventories, no game
catalog, no structure or position observation and no expectations: it is
`unasserted`. To test catalog-dependent actions, explicitly declare fixture IDs
and port observations; defaults never guess installed block IDs or native volume.

Run executes the fixture's recorded commands from its initial snapshot. Clock
advance, fault injection, choices and callback replay are explicit commands;
pending block activation requires `observe-block` in the admitted fixture rather
than an invented automatic response. State, pending requests, results, assertions
and deltas remain inspectable. Trace source links select the owning dialogue and
checked business node/Blockly block. No imported Lua or Java is evaluated.

Record/export retains independently authored expectations and the initial state.
Save uses the ordinary protected project transaction, recovery and undo history;
it does not bypass unapplied JSON, legacy authority or a changed project. Saving
or editing semantics invalidates the old session. Stale reports remain exportable
with an explicit marker, but execution, replay and source links are disabled.
Replacing an unsaved scenario requires confirmation and offers a backup first.
The controls and diagnostics are available in English, French, German, Spanish,
Russian and Japanese; this is interface localization, not dialogue localization.

The **Simulated world observations** controls record position, attachment or block
state explicitly. `observe-position` carries an actor, a nullable structure ID and
a nullable `{x,y,z}` position with literal int32 coordinates. A named structure
must already belong to that actor's world in the admitted fixture. Detachment
records null attachment and position. Observations never drain movement or
activation requests, teleport native entities or manufacture engine receipts.
Active waits retain the exact loaded attachment object; removing it, replacing it
under the same ID or switching attachment cancels without navigation. Invalid
entry ownership takes the declared cancellation route without queuing a job.

`block-active` reads the current fixture's loaded activatable block. Missing,
nonactivatable or unavailable targets raise instead of becoming false. The
movement/arrival/door corpus asserts explicit observations, interval boundaries,
deadline priority, cancellation, two actors and deterministic replay. These
remain fake-port assertions, not proof of physical pathfinding or native arrival.

## Headless command

```sh
npm run build-lib
node dist/cli/main.js scenario-test project.npc-project.json --scenario SCENARIO_ID
node dist/cli/main.js scenario-test project.npc-project.json --scenario SCENARIO_ID --out NEW_REPORT.json
```

The selected scenario must already exist in the project. Output paths use the
existing exclusive artifact writer and cannot overwrite a report. Exit status
is 0 for an asserted simulation pass, 1 for invalid/failing/unasserted input, and
2 for usage or host I/O errors. Successful fake-port execution is not a native
or publication verdict.

## Qualification commands and evidence boundaries

The blocking simulation and selected installed-runtime commands are:

```sh
npm run test:coverage:simulation
npm run test:simulation:native
```

The simulation gate includes every simulation source and scenario assertion-driver file, plus
the headless command, with 100% per-file lines/branches/functions/statements and
no exclusion. The native gate covers its own complete Node assertion driver at
the same threshold; it is not a Java/Lua coverage claim. Both are mandatory in
the sequential `npm run test:qualification` chain, alongside project, authoring,
real-browser, generated-example, runtime and contract gates.

`coverage/simulation/` records simulator/UI coverage. The differential gate checks
immutable installed game/LuaJ hashes before invoking first-party fixture classes
in temporary worlds. `coverage/simulation-native-observations.json` records the
selected native/simulation comparisons: payments, block delivery/refusal/partial
effects, withdrawals, INTEGER SQL overflow, strict numeric reads, two players,
daily cooldown/receipt/player-save behavior, terminal stale locks and pending
replay barriers. Expectations are independent of either implementation. Installed
Java/LuaJ/HSQLDB/player-writer methods execute; capacity, notification and world
configuration boundaries remain explicitly identified doubles. No external
Java/JAR/class is copied into the package or committed. Native world-save
atomicity remains false, and no active server/player data is touched.

The real-browser gate covers Test controls and recorded project save/reload in
all six locales, including source selection, keyboard focus and stale-session
refusal. Browser-driver coverage is separate from production UI coverage. Full
update-plan completion, L11–L16, live acceptance and publication remain open.
