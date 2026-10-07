# Automated native-game recipes

The local operator runner replaces repeated manual command/log checks. It does
not emulate StarMade, grant game privileges, or declare a scenario successful
because an input was sent. Unit coverage of the runner is separate from native
acceptance of each recipe.

Run these commands from a development checkout with its development dependencies
installed. The npm distribution intentionally excludes the test runner and
private recipes; installing the library package alone does not provide these
commands. Ordinary editor use and Lua generation do not require this tooling.

## One-command checks

```sh
npm run test:quick           # Covered local feedback after a correction
npm run test:qualification   # Complete sequential pre-publication gate
```

The quick check runs the live runner's unit tests and application coverage with
the same blocking 100% per-file thresholds. It is not release acceptance. Run
the affected native/browser suite as well when changing those boundaries.
The complete command runs the sequential gates declared in `package.json`, stops at the first failure,
and is also invoked by `prepublishOnly`; it does not publish a package or operate
the live server. Live-world acceptance remains the explicit opt-in command below.

Do not restart a running full qualification merely to inspect its progress.
Keep graphical clients stopped during heavy suites. A source change during a
run requires a recorded revision boundary and rechecking the affected suites;
an earlier green report must not be treated as validation of later code.

## Live-world checks

```sh
npm run test:live:unit
npm run test:live -- --allow-live-mutations /private/recipe.json /private/new-report.json
```

The first command is a blocking **100% per-file lines, branches, statements and
functions** gate, also included in `prepublishOnly`. It never operates the game.
The second command is deliberately opt-in and must only target an authorized
test world. It returns nonzero for failed evidence, command failure, timeout,
cleanup failure or report failure. Reports are private files created exclusively;
an existing report prevents execution. A `RUNNING` report is not a pass.

## Trusted local recipe format

Recipes contain `service` (journal unit), positive integer `timeoutMs` and
`pollMs`, `prepare`, `steps`, and `cleanup`. Command lists contain argv arrays,
not implicit shell strings. Each step has a unique `id`, `commands`, nonempty
`allOf` literal log markers and a `noneOf` list of forbidden markers.
An optional positive safe-integer `observeMs`, strictly below `timeoutMs`, keeps
reading the same cursor for that many milliseconds **after** the first matching
native confirmation. Late forbidden markers, disappearing confirmation and the
overall deadline still fail the step. The report records `observedMs` and
`requiredObservationMs`; an early success substring cannot qualify a negative
lifecycle observation window. Commands are still issued exactly once.

These files are executable operator configuration, **not untrusted project or
Lua imports**. Never accept recipes from an editor upload or execute a downloaded
recipe without review. Keep installation paths, players, X11 authentication
paths, logs and native game assets outside the public repository.

Execution proceeds as follows:

1. Validate the entire recipe and prove journal access before effects.
2. Reserve a new private report, then execute preparation once.
3. Capture the initial fresh journal cursor. Later steps atomically drain records
   since the previous accepted read, append them to the previous step and reject
   its late forbidden markers. Use that read's final cursor before the next
   command; gap records cannot satisfy the next step's positive assertions.
4. Require all expected markers and reject forbidden markers. Never resend a
   timed-out effect automatically. Stop subsequent steps on failure.
5. Attempt every cleanup command, even after a preparation or execution failure.
   Cleanup failure makes the overall result fail, even if every assertion passed.
6. Record captured evidence, elapsed step times, `cursor`/`nextCursor` checkpoints
   and errors in the reserved report. Consecutive step checkpoints must connect.

Every command has an execution timeout and a 4 MiB output bound. The step's log
wait is bounded; cleanup commands receive their own timeout. A forcibly killed
runner or host crash cannot guarantee cleanup: inspect a surviving `RUNNING`
report and restore from the private backup before retrying. Do not run a second
recipe concurrently against the same player, NPC, script or report.

## Preparing repeatable scenarios

Use generated scripts with stable, small menus. Configure a fixed client window
size and explicit focus. Allow the pointer to settle before clicking on a slow
software-rendered client. Initial connection/positioning must be part of a
qualified recipe or a documented precondition; this runner does not magically
discover a player, NPC or screen layout.

Require markers scoped to the test player, NPC, operation and phase, including
before/after balances, inventory counts, receipt/lock counts and actual world
state where relevant. A generic `return 0` alone is insufficient. Reject native
Lua/transition errors explicitly. Prefer scenario-specific run IDs for new
operations. Keep committed-replay scenarios pinned to the original intent.

Preparation must preserve and verify the original script. Cleanup must restore
it and verify its hash. Record any deliberate world mutation separately: script
restoration does not undo payments, inventory changes or a world save.

Trading, quest rewards and crew outcomes still require current-engine live
closure. The paid/recovery evidence below is bounded to the recorded scenarios,
not every crash window. Each scenario needs its own reviewed recipe and native
passing report; the runner's green unit gate does not certify these families.
Heavy Java suites and graphical clients must remain sequential after the
observed host memory exhaustion.

## Reversible LuaJ runtime trial

### JVM 21 client bootstrap checkpoint, 2026-10-07

Two new dedicated actors, `SequenceAlice` and `SequenceBob`, have connected and
spawned on the disposable target. The private bootstrap recipe uses the runner
above, a fresh journal cursor per actor, and native player-specific spawn markers;
its report is terminal zero with no cleanup errors. This proves the client/spawn
precondition only, not an NPC interaction or L13 lifecycle acceptance. Existing
actors, balances, scripts, server configuration and whitelist were not reset.

Each client has a private cwd, home, settings and authenticated X11 display.
Copy installed assets/binaries outside the public repository **and include
`version.txt`**; omitting it made the initial client advertise `0.0.0`, which the
server correctly rejected. Preserve failed launch logs instead of overwriting
them. Do not copy server databases, authentication configuration or credentials.
Both accepted clients use the selected JVM 21 and installed build
`0.304.7#20260628_193755`, with an 800×600 software-rendered scene and 64-pixel
textures. No graphical client runs alongside the heavy qualification suites.

The source-backed launch uses the installed main/agent entry points and exactly
the application arguments `-force -uplink 127.0.0.1 4242`, with `PLAY_INTRO=true`
and a distinct `ONLINE_PLAYER_NAME` in each private `settings.cfg`. Do not replace
the host with `localhost`: the inspected uplink path treats that name as a local
world request. Extra application arguments can be interpreted as mod IDs by this
loader. Current source and successful client/server logs establish these selected
launch preconditions, not support for every launcher/version combination.

Native `run_script` uses a background `ScriptThread`. It is not an authorized
game-thread effect bridge: do not use it to inject deletion/ownership flags or
mutate NPCs as a substitute for actual lifecycle events. Keep actor/NPC actions
on the qualified native command/input paths and require corresponding log evidence.
The selected source only adds this thread to `GameServerState.scriptThreads`;
no starting consumer was found. A live read-only probe was acknowledged but
produced no probe marker, and `list_scripts` reported an epoch-sized runtime
(the thread's start time was still zero). This attempted probe is **not qualified
execution**, even for reads; do not use the success acknowledgement as evidence
that a script ran. Native conversation callbacks remain the actual test surface.
Coordinate service lifecycle operations with its existing operational lease;
this bootstrap does not restart the server or overwrite that lease.

The live preparation must use an isolated actor/sector and an explicitly aimed
selection, not an assumed nearest NPC after reconnecting. The first standalone
test character was removed during sector cleanup when both clients stopped.
After reload, nearest selected a pre-existing shop character instead. Its script
was restored through the native command to the exact filename recovered from
the cold shop Tag backup; no world/database rollback was performed. This failed
preparation is not lifecycle acceptance. Verify the UID in the assignment log
before opening the generated conversation, and retain all failed reports/logs.

On a slow software-rendered client, brief key events can be missed. Disable
X11 auto-repeat only on the private test display and keep keydown/keyup separated
long enough for a frame to consume them. Native command receipts, not sent
inputs or screenshots, establish whether the requested command actually ran.
Recheck this after each new client launch: the native graphics initialization
re-enabled X11 repeat in the observed setup. The private input adapter now pins
it off before each action. A script-assignment timeout and accidental opening of
the default conversation were preserved; pinning repeat alone did not establish
successful assignment. Hidden chat/menu layers were still an input precondition
at that failed checkpoint; the later focused-input checkpoint below resolves it.
An acknowledged spawn is also not a confirmed aimed selection. The second
dedicated character was identified by its native UID in the isolated sector
before placement/assignment; no additional spawn was issued to hide the failed
initial selection.

### Native close/timeout checkpoint, 2026-10-07

The isolated dedicated character `NPCC_L13_ISOLATED_20261007`, native UID
`ENTITY_CREATURE_1791380577786_1`, ID 712, ran the public compiler's bounded
constant-false wait for `SequenceAlice` on the selected JVM 21 server. Script
assignment and conversation construction have fresh native receipts naming this
exact character. Temporary actor administration was removed and verified.

The strengthened private `close-v2-report.json` is terminal successful: one
registration, a matching native close notification, 60 consecutive observations,
minimum actual evaluation spacing 1,000 ms and completion at 60,037 ms for a
60,000 ms deadline. The terminal code is 1 (`deadline`), navigation is confirmed,
the owned native queue is empty and one terminal receipt remains. Goodbye/close
is notification-only on this build; the server continues evaluating the wait
and the timeout update can reopen the client presentation. No automatic close
cancellation is claimed.

`test/live/sequence-close-evidence.mjs` qualifies the raw fresh-cursor evidence,
checking exact actor/character/AI/generation correlation, observation counts,
native job `startedAt`/`lastClock`, interval/deadline and drained resources. Private
read-only observer wrappers emit only immediately after native registration,
changed evaluation counts or completion; they neither schedule nor fabricate
outcomes. Server stdout/stderr share one journal socket on the observed process.
The older v1 report only printed observer clocks and is deliberately rejected by
this strengthened qualifier. Native `AssertionError`/`NoSuchMethodError` and Lua
errors also invalidate a report; their negative tests first failed before the
error check was repaired. Both historical failures and reports are preserved.

The automation gate after adding full observation windows passes 49 tests with
100% lines and branches per file. This is a bounded close/timeout checkpoint,
not live disconnect/unload/death/restart or full integrated L13 acceptance.
The private script, client/game assets and raw player logs remain outside the
repository and package. No release or deployment of the editor occurred.

### Native disconnect checkpoint, 2026-10-07

The same actor/character ran a new wait in a fresh native conversation. After
nine genuine observations, the client's normal Exit → Main Menu path produced
player-state removal and completed logout markers for native player-state 341 /
client 4. The next native callback emitted exactly one terminal receipt: code 3,
`owner-lost`, navigation `suppressed`, pending zero, queue size zero and one
receipt. No observation or callback resumed during the subsequent 65,565.8 ms
window, longer than the abandoned 60,000 ms deadline. `SequenceBob` remained in
the isolated sector, separating player disconnect from sector unload.

The private `disconnect-v2-report.json` is terminal successful, with no cleanup
errors. `test/live/sequence-disconnect-evidence.mjs` checks exact native
player-state/client removal, correlated wait ownership, one drained cancellation
after removal, bounded pre-removal evaluation and the runner's completed
post-confirmation window. Ownership is checked before sampling the clock; an
owner-lost terminal receipt can retain the last normal tick's `lastClock`.
The cancellation must follow the native removal marker; it is not required to
wait for the administrative logout handler's final `DONE` message. This recorded
run happened to complete after both. The observation window starts only after
both required logout markers, independently of that callback ordering.
This is not a heap/GC proof or reconnect, NPC-unload/death or restart acceptance.
The updated automation suite has 54 passing tests and per-file 100% lines and
branches; absent cancellation, retained work, wrong navigation, short windows,
late callbacks and mismatched native identities have rejecting counter-tests.
Independent read-only review also reproduced a deadline race between two clock
reads. A red regression preceded the fix: deadline, window and recorded acceptance
now share one clock sample per journal read, preventing an out-of-time success.

The subsequent same-process `Continue last play` reconnect attempt loaded the
actor natively but remained in the client's synchronization screen. It is not
reconnect acceptance. The dedicated client was explicitly terminated after its
private-home/argv/PID identity was checked; native logs and player saves were
preserved. Only after that handle became terminal was a fresh normal client
connection launched. The other client's previous handle had independently
terminated after the disconnect observation window; it was likewise revalidated
as terminal before relaunch. No server restart or world/database rollback occurred.

### Focused native input and soft-unload checkpoint, 2026-10-07

Source inspection distinguishes chat visibility from its text field becoming
active on a subsequent draw. The private adapter now clicks the actual chat
field, clears it only after focus, types the command and submits it. Keydown is
350 ms, shorter than the observed repeat delay; private-display auto-repeat is
disabled before each action. A read-only `/player_info SequenceAlice` probe
produced the expected native non-administrator refusal, proving transport without
changing an NPC. Assignment then succeeded for the exact dedicated character
`ENTITY_CREATURE_1791383225164_2`, name `NPCC_L13_UNLOAD_20261007`, ID 993,
and its native conversation constructed the generated v2 lifecycle script.
The earlier focus/assignment failures remain failures, not replaced receipts.

The private `unload-report.json` is terminal successful with no cleanup errors.
After 13 bounded observations, native `SOFT_DESPAWN` from `SequenceAlice` client
7 acknowledged that exact character and removed it from the loaded collection.
The correlated AI 393479342 / generation
`4c9c4166-5a02-4ea6-ba78-bf130f72769d` emitted one owner-lost cancellation,
suppressed navigation, pending/queue zero and one receipt. No callback resumed
during the complete 65,443.6 ms post-confirmation window. The `.ent` file remained
present and temporary administrator permission was verified removed. This is
recoverable native unload, not permanent deletion, combat death, restart or GC.
Cancellation preceded the final collection-removal log: native volatile deletion
changes ownership before that notification, so requiring the opposite order
would incorrectly reject the actual engine behavior.

`sequence-unload-evidence.mjs` requires the exact client soft-unload request,
matching character acknowledgement, actual removal and drained cancellation.
It rejects permanent `DESTROY_UID` substitution, missing/duplicate effects,
wrong actor/UID/name/ID, short windows, resumed callbacks and administrative
errors even alongside positive markers. Shared owner-loss invariants retain the
same disconnect requirements; both earlier native reports were requalified
unchanged. The red tests preceded implementation. The live-automation gate now
passes 57 tests with 100% lines/branches/functions/statements for each of its
12 files (`/tmp/npcc-l13-unload-oracle-green-20261007.log`). This is not an
integrated application gate or full L13 acceptance. Game assets, original API-only
observer scripts and player logs remain outside the repository/package.

### Actual native combat death checkpoint, 2026-10-07

A separate dedicated character `ENTITY_CREATURE_1791385821652_3`, name
`NPCC_L13_FOLLOWUP_20261007`, ID 1013, was created and its script assignment and
conversation checked natively. A test sniper weapon was granted through the
native administrative inventory command and equipped through the real client.
No NPC health, deletion flag, damage rule or database value was injected.
Alice's native character ID 886 fired while the generated wait was active.

The terminal `death-lifecycle-report.json` requires the native kill by
`PlayerCharacter[(ENTITY_PLAYERCHARACTER_SequenceAlice)(886)]`, removal of that
exact AI character and the correlated terminal wait receipt. AI 39342699 /
generation `513d4525-a438-4882-bf37-36f136f487ee` made four observations before
one code-3 owner-lost cancellation, suppressed navigation, pending/queue zero
and one retained receipt. No callback resumed during the complete 65,291.0 ms
post-confirmation window. The engine deleted this newly created test character's
`.ent` file; Alice remained connected and non-administrator. This deliberate
test death is irreversible, not a soft unload or database rollback. The added
test weapon remains in Alice's inventory at this checkpoint; credits remain
50,000. Native item cleanup must preserve the original hotbar/inventory items.

`sequence-death-evidence.mjs` checks the exact opening, shooter character,
victim name/ID/UID, real removal, correlated cancellation and complete negative
window. Command acknowledgements, another shooter/victim, duplicates, missing
effects, resumed callbacks and native errors are rejected. The red test preceded
implementation; the shared owner-loss checker accepts explicit scenario step
IDs without rewriting evidence or relaxing the disconnect/unload invariants.
The combined automation gate passes 60 tests, all 14 files at 100% lines,
branches, functions and statements
(`/tmp/npcc-l13-death-unload-oracles-green-20261007.log`). This qualifies bounded
live combat death, not command-driven disappearance, restart, retention, physical
movement/arrival/door, or the frozen complete L13/whole-release matrix.

### Permanent disappearance and atomic cursor handoff, 2026-10-07

Another newly created dedicated character `ENTITY_CREATURE_1791386642920_4`, name
`NPCC_L13_REOPEN_20261007`, ID 1014, ran a fresh wait before a native local-console
`DESTROY_UID` targeting only that exact UID. The completed private
`permanent-disappearance-report.json` qualifies the exact request, acknowledgement,
loaded-object removal and AI 998303546 / generation
`e1fb28b1-f188-46ff-9d9e-a3ffb57c4daa`. Two bounded observations preceded one
owner-lost cancellation with suppressed navigation, pending/queue zero and one
receipt; no callback resumed during 65,333.6 ms. The engine deleted the entity
file. This was deliberate irreversible deletion of this newly created test NPC,
not a pre-existing creature, soft unload, combat substitute or database reset.

The first step contains an older invocation's legitimate poll **before** the
new native opening. The common owner-loss checker validates the entire raw
schema/errors, then correlates the newly opened conversation. It must not adopt
that older invocation; old callbacks **after** the opening still fail correlation.
`sequence-removal-evidence.mjs` separately requires the exact local-console UID
request and rejects soft-unload substitution, missing effects and replay.

Before deletion, eight opens/starts/closes completed 24 runner steps. That report
is deliberately **not accepted**: generation
`53083740-30e3-4d71-b8c0-147727f6535f` skips observed count 2 between its enter and
close evidence. The strict consecutive-counter check exits nonzero
(`/tmp/npcc-l13-reopen-gap-rejected-20261007.log`). Successful substring matching
cannot repair this missing evidence, and no coverage oracle was weakened.

Root cause: refreshing a journal cursor between steps skipped entries emitted
since the preceding read. The host now reads evidence **and its final cursor**
atomically with `journalctl --show-cursor`. Before a subsequent command, the
runner drains the gap from that returned cursor, preserves its evidence under
the previous step and rejects late errors. It then starts the next command from
the gap read's cursor, so old positive markers cannot validate a future command.
Observation windows still reread their own fixed cursor and use one clock sample.
Missing/malformed/non-final checkpoints fail closed with cleanup. Red regressions
preceded both the continuity and fresh-command fixes. The initial intermediate
coverage run was nonconforming and retained; the final combined gate passes
67 tests with all 16 files at 100% lines/branches/functions/statements
(`/tmp/npcc-l13-lifecycle-cursor-final-20261007.log`).

Two read-only native `SECTOR_INFO` commands also qualify the actual host's new
checkpoint protocol: each step has one fresh request, both test characters remain
loaded and the consecutive cursor checkpoints connect. All five existing native
lifecycle reports requalify with the current oracles, and entity-file/admin
cleanup checks pass (`/tmp/npcc-l13-five-native-lifecycle-20261007.log`). This does
not retrospectively qualify the rejected eight-open report. Retained-memory
qualification, server restart, physical movement/arrival/door, integrated
application gates and independent whole-lot review remain required. No editor
deployment, version change, commit, tag or publication occurred at this checkpoint.

### Fresh native eight-open cohort, 2026-10-07

A new dedicated character `ENTITY_CREATURE_1791388315554_5`, name
`NPCC_L13_REOPEN_V2_20261007`, ID 1016, received the original lifecycle observer
script through the native creature command. Alice's body/state/client identities
were retained; both graphical clients were confirmed live before execution.
The private `repeat-open-v2-report.json` contains 24 completed native
open/enter/close steps, empty runner/cleanup errors and connected atomic journal
checkpoints. The older failed report was neither overwritten nor reinterpreted.

`test/live/sequence-reopen-evidence.mjs` qualifies exactly eight openings and
matching player close notifications, eight distinct AI identities/generations,
one registration per opening and observation counts `[4,5,4,4,4,4,5,4]`, totalling
34. No observation count is skipped or duplicated. Every evaluation respects
the 1,000 ms minimum interval and 60,000 ms deadline; a poll after each native
notification-only close is required. Old callbacks may occur before the next
server opening, never after it. Each observed owner has pending/queue size one
and zero terminal receipts. The qualifier exited zero with the real report
(`/tmp/npcc-l13-reopen-native-v2-20261007.log`).

Rejecting unit fixtures cover wrong actors, duplicated/replayed registrations,
old callbacks after replacement, missing close effects, malformed checkpoints,
skipped observations, timing/resource corruption and late errors. The combined
gate passes 71 tests with all 18 files at 100% lines/branches/functions/statements
(`/tmp/npcc-l13-reopen-oracle-green-20261007.log`, rechecked in
`/tmp/npcc-l13-reopen-final-20261007.log`). This is a bounded invocation
and queue observation, **not** proof that all old AIs/bindings/classes have been
collected, a server restart, the whole L13 gate or L14's retained-memory budget.
The new NPC remains available for subsequent recipes; the added test weapon
still remains in Alice's inventory. No data rollback or release occurred.

### Physical-sequence preparation, not acceptance, 2026-10-07

Alice created `ENTITY_SHIP_NPCC_L13_MOVEMENT_20261007` (ID 1017) through the
native New Ship dialog in sector `(30,30,30)`. The native spawn, database entry
and loaded entity were observed. The engine attached the exact test NPC above
to that structure with zero gravity, independently logged by its affinity and
gravity handlers. Creation consumed one of Alice's five initial ship cores;
her credits remained 50,000. No existing structure was replaced.

A new original read-only Lua observer records the attachment IDs, NPC relative
coordinates and actual nonempty cells in a small bounded scan. Its first run
failed on a wrong dialog-factory construction call and is preserved in
`inspect-movement-layout-report.json`; it is not accepted. The corrected native
run `inspect-movement-layout-v2-report.json` completed with no runner/cleanup
errors: NPC block position `(17,16,16)`, only the type-1 core at `(16,16,16)`.
This observer only reads; it never writes transforms, blocks or movement state.

One type-122 test door was granted to Alice and swapped into hotbar slot 9;
the previously added sniper was preserved in the inventory. Two native placement
attempts have not established a door: the client reports `CUBE RESULT NOT
AVAILABLE`. The corrected scan after the first attempt contains only the core.
The later `read-movement-layout-final-report.json` failed to open the observer
and timed out with no completed steps; it does not prove a final cell count or
a normal close. This failed receipt is retained and requires restored interaction
preconditions before a fresh observation, not a blind rerun or relaxed markers.
The client reports `[PlayerExternal] nearest: null; (interaction: false)`; the
native activation path reads the ray-selected nearest entity, not just the
previously selected radar target. The final native view has no open conversation.
The client's selected shape was type 588 (Plex Door Wedge) from the type-122
inventory slot. Correct targeting/shape and real placement remain prerequisites;
neither the granted item nor the UI action counts as an activation effect.
The dedicated NPC currently uses `npcc_l13_layout_20261007.lua`, not the wait
script. The new structure/NPC and test items are retained for subsequent setup.
Both test players have no temporary administrator entry after this preparation.
No movement or door sequence, save/restart or retained-memory bound is claimed.

### Live compiled physical graph and effect oracle, 2026-10-07

The earlier two placement failures remain failures. Explicit native window focus
and bounded camera adjustment established a real ray hit; the next normal client
build action placed a type-588 Plex Door Wedge from the type-122 inventory item
at `(15,16,16)`, initially active. A later read-only layout report independently
confirmed that cell and the core. This is a normal player-built structure and
installed catalogue, not the synthetic native fixture or injected segment bits.

Before the physical invocation only, native commands staged Alice at `(0,0,-8)`
and the dedicated NPC at `(0,0,-5.5)`. No transform, path or activation bit was
written after movement submission. The public compiler generated eleven nodes:
entry → native closure → closed-state wait → move → arrival wait → native opening
→ active-state wait → done, with timeout/failure/cancellation routes. Original
private observers read native identities, block/world positions, path contents,
activation queue and wait receipts; they do not schedule or manufacture effects.

`physical-sequence-report.json` completed all three assignment/open/run steps
with empty runner/cleanup errors. The physical invocation took 3,982.4 ms (not a
performance budget). AI 35353845 registered three distinct generations with
receipts `[1,18,1]`. Native closure enqueued exactly one request while the door
remained active; the consuming engine made it inactive before movement. The
native `QUEUING ABSOLUTE (UNSAVE) PATH` request targeted `(19,16,18)` on ship 1017.
The body initially read `(14,16,16)`, while `getPosInAffinity` supplied native
path origin `(14,15,16)`: the existing height offset is preserved, not normalized.

The integer movement return left the body unchanged. Subsequent native frames
had a real path, intermediate world displacement and false arrival while the
door remained inactive. Only real arrival at `(19,16,18)` allowed opening.
Opening enqueued one request without changing the bit synchronously; the engine
then consumed it and the generated active-state observation reached `done`.
Final pending/request counts are zero with three confirmed receipts. The
same strict qualifier passed the real report
(`/tmp/npcc-l13-physical-native-oracle-20261007.log`).

`test/live/sequence-physical-evidence.mjs` rejects substituted identities,
missing/duplicated/reordered effects, return-only movement/opening, fake arrival,
missing path callbacks, gaps/replay in bounded observations, corrupt timing,
foreign callbacks, late native errors and teleport commands after opening. It
requires fresh connected atomic checkpoints and checks independent positions,
queue submission/consumption and per-invocation resources, not generated source
matching alone. Terminal success counts its successful observation in the receipt:
the native synchronous completion can precede the outer poll wrapper's return.
This differs from timeout, which does not count an extra condition observation.
The final combined gate passes 77 tests, all 20 files at 100% lines, branches,
functions and statements (`/tmp/npcc-l13-physical-final-coverage-20261007.log`).

The first actual negative control deliberately returns `-1` without submitting
movement. `physical-without-move-report.json` completes the expected negative
recipe: closure succeeds, the NPC does not reach the target, 269 arrival reads
remain false and the deadline completes after 30,013 ms. The door remains
inactive with no opening request or success route. This negative receipt is not
accepted as positive sequence evidence. Initial assignment attempts for the
second control (return `0` without an opening request) timed out
because input reached a navigation/station naming panel instead of native chat.
Those failed reports are preserved; menus were explicitly closed and CHAT/field
readiness observed before a fresh preparation. No new station creation or data
rollback was used to repair the precondition.

The fresh `physical-without-open-v2-report.json` now completes the expected
negative recipe with empty runner/cleanup errors. Its closure and real movement
have receipts `[1,18]`; AI 1503198207 reaches `(19,16,18)` with a consumed native
path. The deliberately ineffective opening returns `0` while the activation
queue remains empty. All 269 opened-state reads remain false, and the third
generation reaches its deadline after 30,018 ms. The terminal route is timeout,
not done; the door remains inactive with zero requests/pending work and three
receipts. A false integer success cannot qualify this control as an opening.

The read-only cohort driver
`/tmp/npcc-l13-physical-cohort-20261007-Ua04sOxR/qualify.mjs` rechecks the actual
positive report with the current repository physical oracle, rejects both
actual controls as positives, and independently checks their callback counts,
deadlines, physical/request states, exact native identities and connected journal
checkpoints. It exits zero (`/tmp/npcc-l13-physical-cohort-20261007.log`). This is
qualification of deliberately missing effects, not successful negative-script
exports. The current live unit gate again passes 77 tests/20 files at 100% per
file (`/tmp/npcc-l13-live-cohort-final-20261007.log`). Both test players' temporary
administrator entries were confirmed absent after the cohort.

This qualifies a live **zero-gravity** compiled path on the dedicated structure,
not gravity-ground walking, grouped-door collision, heap/GC retention, server
restart or the frozen whole L13/G5 matrix. The dedicated NPC is retained; failed
controls and stateful preparations must not be blindly rerun. No editor deploy,
commit, tag, version bump or publication occurred.

### Live bounded retained-object cohort, 2026-10-07

`retention-v1-report.json` completes 25 correlated native steps: assign a private
original observer, perform eight real opens/entries and seven notification-only
closes, then inspect the active eighth wait. Its distinct AIs/generations have
continuous observation counts `[4,4,4,4,4,5,5,5]` (35 total). No retired generation
produces a callback after the next native opening.

Each actual wait registration adds six `java.lang.ref.WeakReference` objects for
its AI, waiting state, neutral entry hook, invocation handler, native queued
descriptor and generated registry. A single original diagnostic class, created
using installed ByteBuddy/private lookup APIs, holds only the bounded cohort of
weak references and identity strings across native Lua interpreters. No external
Java source, JAR or production package dependency is added; no game object or
WeakReference is cleared to manufacture collection.

On the fifth real observation of the eighth wait, one advisory native JVM GC
collects all 42 retired referents. All six current referents remain alive as the
control, with pending/queue counts one, no receipt and one registry owner. The
diagnostic static field is then cleared, not left as a growing global registry.
The read-only strict cohort driver checks all 48 reference kinds/identities,
eight fresh AIs/generations, native observation order/intervals, connected atomic
journal checkpoints and cleanup. It exits zero
(`/tmp/npcc-l13-retention-native-oracle-20261007.log`).

This qualifies collection of the sampled native generated resources, not a
process-wide heap-size bound, an unbounded number of opens, L14's hardware-specific
retained-memory budget, durable waits or restart behavior. Its active-control
snapshot intentionally retains the eighth pending wait; it does not claim all
live conversations were cancelled. The ordinary generated deadline/lifecycle
protocol still owns that wait. The private observer is not a background scheduler
or a supported deployment artifact.

The active eighth wait subsequently reached its ordinary timeout route. The
dedicated character's original `npcc_l13_lifecycle_v2_20261007.lua` assignment was
restored by a successful native command (`restore-retention-assignment-report.json`,
empty scenario/cleanup errors). Both temporary administrator entries were checked
absent afterwards. An independent reviewer reran the strict retention driver with
read-only privileged access and separately checked the eight identities, 35
observations and 42-collected/six-live control counts. Its first unprivileged
attempt was refused by private-report permissions, not reported as acceptance.

### Authoring review corrections and isolated application gates, 2026-10-07

Independent review reproduced two P2 consumer defects: bounded visual waits lost
the business identity of shared terminal outcomes, and direct generation omitted
typed persistent predicate dependencies. Both principal-developer regressions
first failed, then passed after the shared destination resolver and condition
feature declaration were used by their existing consumers. Independent review
confirmed shared-versus-distinct terminals, single-branch edits and HSQLDB parity.

The first complete post-correction runtime run remains **FAIL**: 1,893 tests passed,
one documented-example TypeScript child exceeded its unchanged 15-second budget,
and coverage was 100%. Both active software-rendered clients together consumed
approximately six CPU cores. After stopping those exact owned clients, the same
TypeScript assertion passed in 6,585 ms. No timeout, assertion or coverage exclusion
was changed. The subsequent complete run passes 1,894 tests with 221 files at 100%
lines, branches, functions and statements (48,144 lines, 14,240 branches, 1,281
functions), terminal exit zero:
`/tmp/npcc-l13-review-runtime-final-r3-20261007.log` and its distinct coverage report.
The failed `r2` report remains available and is not rewritten as PASS.

The rebuilt offline interface also passes 22 browser tests at 100% per-file runner
coverage, including all six locales. Project and simulation gates pass 533 and 74
tests respectively at 100% lines/branches per file. Contract gates pass, including
the shell runner's 159 executable lines, 172 physical lines and 28 branches. Logs
are `/tmp/npcc-l13-{build,browser,projects,simulation,contracts}-final-20261007.log`.
These are scoped application receipts, not a frozen integrated G5/release or a
deployment to the hosted preview. Native restart acceptance remains separate.

The user explicitly confirmed the StarMade-Admin intervention finished and
authorized the disposable-server restart. The exact `service:starmade.service`
lease was transferred under the existing shared mutex to
`StarMade-NPCCreator/root/l13-restart/20261007`; all other lease bytes were preserved.

### Live pending-wait save/restart, 2026-10-07

`restart-before-v1-report.json` is preserved as FAIL: the reloaded test character
was no longer close enough to open. No shutdown was issued by that failed recipe.
After explicitly staging only the dedicated actors, `restart-before-v2-report.json`
passes: native NPC ID 1035/UID `ENTITY_CREATURE_1791388315554_5`, Alice state 1030,
Bob state 1181, 50,000 credits each, and one genuinely pending wait on AI 1084169183,
generation `d0e449a6-e4cb-4ab0-8070-6623e73da560`. Four continuous observations are
captured before the native shutdown command; a fifth is in the continuous shutdown
journal. The wait had not reached its deadline.

The native `/shutdown 1` completes queued writes, database closure, saved server
state and `ServerState.created=false`; actual JVM PID 215137 exits before any
service stop/start. `restart-native-stop-v1-report.json` remains **FAIL**, because
its broad `Exception:` filter also rejects two `java.net.SocketException: Socket
closed` stacks. A distinct `restart-native-save-reviewed-v1-report.json` checks
the complete ordered journal and accepts only those two exact Alice/client9 and
Bob/client10 transport closures after native disconnect and before save completion,
with `ServerProcessor.run:523` stacks. It rejects any other exception or Lua/SQL/
save-I/O/emergency/forced-kill error. Source inspection and independent read-only
review confirm this exact native close path; this is not a general SocketException
allowlist or a rewrite of the initial verdict.

Only after the old JVM exited was the leftover FIFO-pump service settled and
started. `restart-native-start-v1-report.json` passes with the new native update
loop on JVM PID 2478413, actual Java 21 executable and the recorded game/LuaJ
hashes. Two real isolated clients reconnect/spawn. The same NPC UID reloads as ID 7
with the same lifecycle script; Alice/Bob are now state IDs 2/153 and retain both
50,000-credit balances. Preparation changes only their test positions, not SQL,
player progression, world backups or wait outcomes.

`restart-after-v1-report.json` observes 65,001.7 ms with no old callback, then a
fresh native invocation on AI 543019285/generation
`171ea0a5-fdff-4280-bc81-e02aee6b0587`. Its 60 continuous observations reach the
60,024 ms deadline, confirmed timeout navigation, one receipt and zero pending/
queued work. The strict read-only driver
`/tmp/npcc-l13-physical-cohort-20261007-Ua04sOxR/qualify-restart.mjs` exits zero
(`/tmp/npcc-l13-restart-native-oracle-20261007.log`). It checks every actual identity,
native count/interval/deadline, per-step cursor chain and the complete raw journal
from before opening across shutdown/start/reconnect, so no inter-recipe gap can
hide an old generation. This qualifies one native restart, not crash atomicity,
partial-world restoration, durable waits or global G5/L16 acceptance.

Independent review reran the driver and a separate cursor/PID/time-correlated
check. It confirmed both generations, five pre-shutdown observations (four inside
the earlier entry report), the full post-reconnect window and the new terminal
receipt. It also identified that reading through the present made the original
driver sensitive to future legitimate openings. The final oracle now reads the
private immutable `restart-bounded-journal-v1.json`: all 2,534 JSON journal rows
from the original cursor through the exact final after-recipe cursor, with no
omission inside that interval. It correlates callback rows with actual journal
PIDs 215137/2478413 and verifies every old/fresh observation. Terminal exit zero
is recorded in `/tmp/npcc-l13-restart-native-frozen-oracle-20261007.log`. Later
native work cannot change this bounded proof; the historical open-ended run is
retained separately.

The read-only snapshot was evaluated inside our proven native dialogue script.
The current source's console `RUN_SCRIPT` merely adds a `ScriptThread` without
starting it; its success acknowledgement did not produce probe evidence and is
not treated as execution. No replacement scheduler/thread was added. After the
recipe, our ordinary lifecycle script was restored byte-for-byte, SHA-256
`77433ca05a2ec83f7f6247bca87dbcf8c2320150c3e01d4f73ffc113e1685d23`.
Temporary administrator entries remain absent. The unused original console probe
was moved out of the game script directory into the private recoverable fixture
folder, and only our two owned clients were stopped before heavy integrated gates.

The disposable test server now uses an explicitly authorized public LuaJ JSE
3.0.2 trial. Its archive retains the engine manifest's `lib/luaj-jse-3.0.jar`
filename, but has SHA-256
`5af786ddacc35587eeaf9a82b7639e6d1259bfdaf9718ba2bd7be90601decfa5`.
The original JSE hash is
`884bb8a29c08152530547fb9e2a32e1c9ef02942e0e95c2f9b52ff9832a19e77`.
Keep both runtime profiles and their reports distinct. Historical L01 evidence
does not automatically qualify the changed library.

The original JSE backup is private, outside `lib`, the repository and delivered
archives. Stop the server through its native shutdown command and verify queued
writes, database closure and saved state before changing the single JSE file.
Restore the original owner/mode when replacing bytes, then restart and verify
loaded class origins. StarMade's own `LuajavaLib` must still originate in the
game JAR; loading the public library before the game JAR is not an acceptable
substitute. Do not replace the game or JME JAR. Rollback follows the same native
shutdown/verification sequence using the backed-up JSE bytes; do not restore
world database files independently.

An original API-only metadata probe on the restarted server confirmed that
`LuaValue`, `JsePlatform` and `CoerceJavaToLua` originate in the replacement JSE,
`LuajavaLib` originates in StarMade, and the coercion cache is a synchronized
map. This is provenance evidence, not a replacement for semantic recipes. The
complete fresh native suite and blocking per-file coverage remain required;
the complete live-world campaign is not implicitly reaccepted by startup.

## First live qualification

The committed paid-activation replay recipe has run successfully on 0.304.7
after the server restart. It checked Bob's reloaded 62,500 credits, the retained
type-122 inactive door, one committed receipt and zero locks, then required the
same values after replay and result `0`. The first attempt timed out because
the client's initial view was not positioned correctly; cleanup succeeded.
After correcting that precondition, both assertions completed automatically in
about four seconds, excluding preparation/cleanup. This is not a measurement
for the whole acceptance campaign or automatic login/navigation.

The preceding systemd restart used `SIGKILL`, as verified in its journal. These
results must not be described as a clean native shutdown test. They establish
the bounded committed-state replay after that abrupt restart, not every crash
window, a new payment, or a complete release approval.

## Fresh payment and native shutdown follow-up

A second private recipe now executes five steps automatically: verify the
dedicated door, request closure, observe it physically closed with no receipt,
pay 5,000 credits once, then explicitly Continue. Native evidence records
62,500 → 57,500 credits, result `2` with one pending lock, followed by result
`0`, an open type-122 door, one committed receipt and no lock. The confirmation
also records the actual native segment writer. The five steps took about twelve
seconds, excluding preparation/cleanup. The original NPC script was restored
and its hash verified. No duplicate debit was performed on confirmation.

A separate automated shutdown recipe invokes the native `/shutdown` command,
requires completion of queued writes, database closure, saved server state and
`ServerState.created=false`, and rejects emergency shutdown/SQL/I/O errors.
Only then does it restart the service and require the native update loop to
start. Both stages passed in about twelve seconds. This demonstrates the native
save sequence, but reconnecting and checking the newly paid state remains a
separate required scenario; startup alone is not proof of correct recovery.

These recipes have stateful preconditions. The fresh payment intentionally
changed Bob's balance and created a new receipt. Do not rerun the original
62,500-credit baseline recipe or reset SQL to make it pass. Use the recorded
new baseline and committed intent for subsequent replay/recovery checks.

## Reloaded payment and committed replay

After that native save/shutdown/restart, Bob reconnected and the current editor
generated a replay script targeting the fresh payment's original scope and
committed intent. The automated assertions passed: 57,500 credits, an open
type-122 door, exactly one committed receipt and zero locks before and after
replay; the hook returned 0. The two evidence stages took approximately 7.4
seconds, excluding preparation/cleanup. Restoration and the original script
hash check passed.

Two preceding attempts timed out before opening a dialogue and were retained
as failures with successful cleanup. Explicit window focus did not solve the
problem alone: client logs reported `nearest: null` despite a visible NPC label.
Correcting the camera aim allowed the unchanged economic assertions to pass.
Connection, spawn, console positioning and camera aiming were operator-assisted;
this is not yet an end-to-end unattended recovery test.

## Native trading follow-up

The current editor's daily trader example was regenerated for a fresh private
scope, with read-only before/after instrumentation around its original hooks.
The automated four-step recipe passed on 0.304.7: initial 57,500 credits and two
Threns Ore items (native type 488), stock initialization to ten, purchase for
500 credits yielding 57,000 credits / three items / stock nine, then reopening
and rejecting the next purchase through the active cooldown. One committed
receipt and zero locks remained; the refused attempt changed neither credits,
inventory nor stock. The four evidence steps took about 9.4 seconds.

Two further generated variants passed together in about 9.3 seconds: empty
stock and a 60,000-credit price exceeding the player's 57,000 credits. Both
returned purchase result 1, preserved credits and inventory, left no committed
receipt or lock, and preserved the respective stock quantity (zero or ten).
These variants changed authored fields and project scopes, not runtime logic.
All runs restored the original NPC script and verified its hash.

These results do not qualify inventory-full, cooldown expiry, simultaneous
stock contention or every crash window. The successful purchase is stateful:
the player's new baseline is 57,000 credits and three type-488 items; do not
rerun the original purchase baseline or reset persisted data to force success.

## Native delivery quest follow-up

The current delivery example passed two automated recipes on 0.304.7, using
read-only observers around the original generated hooks and a fresh private
project scope. Seven guard stages took about 17.6 seconds: an unstarted delivery
was refused, accepting the offer left all three ores and 57,000 credits intact,
and handing over in sector (2, 2, 2) was refused with the quest still active at
step one.

The operator moved only the dedicated test ship, its NPC and Bob to the authored
destination (1, 2, 3), using native console commands. The source condition was
not replaced. After repositioning the test player and NPC, six automated stages
took about 14.5 seconds: handover removed exactly three type-488 items, advanced
to step two, completed the quest, credited 25,000 and added 15 reputation.
The final state was 82,000 credits, zero ore, complete/step two, four committed
receipts and zero locks. A repeated handover was rejected; revisiting the offer
replayed its loyalty hook without changing credits, reputation or receipt count.
Both recipes restored the original script and verified its hash.

These are real native destination, cargo and reward observations, not full
coverage of quest crash windows, abandonment/reacceptance, insufficient cargo
or two-player isolation. Bob, the dedicated ship and NPC remain in the test
destination; no unrelated entity was deliberately moved. The new player
baseline is 82,000 credits and zero type-488 items. Earlier one-shot recipe
baselines are consumed and must not be rerun unchanged.

## Native crew follow-up

The current crew recruiter example passed a thirteen-stage automated recipe on
0.304.7. With matching neutral factions and an initially empty crew, free hire
added the conversation partner without changing 82,000 credits. Hiring again
returned -2 without adding a duplicate. Cancelling dismissal preserved the
member; confirming removed it without changing credits; dismissing again
returned -1. The complete passing run took approximately 34 seconds.

A separate three-stage paid-creation recipe passed in about 8.4 seconds.
The native hook debited 25,000 (82,000 → 57,000) and returned 0 before the crew
count increased. The recipe then required the native asynchronous creation
event and reopened the dialogue to observe one actual crew member. The
conversation partner itself remained unassigned. This verifies more than the
request's return code, but does not establish crash-safe exactly-once creation.

Earlier recipe attempts remain failures: the confirmation question is
truncated in native transition logs, and the third root choice needs scrolling
in the client window. The final recipes match the actual transition marker and
perform the required scroll. Neither adjustment changes business assertions.
All reports confirm script restoration; the failed paid-navigation attempt
did not call the spawn hook. The player's latest state is 57,000 credits and
one newly created crew member. Capacity and cross-faction refusal still need
current-build live qualification; the duplicate-hire -2 result is not proof
of a full five-member crew.

## Native crew capacity follow-up

A sixteen-stage recipe now qualifies insufficient credits and actual capacity
on 0.304.7. An authored 60,000-credit variant returned -1 with the player's
57,000 credits and one crew member unchanged. A zero-price authored variant
then created four real members sequentially: every request required the native
creation event and a reopened dialogue showing the next roster size.

After observing five members, the recipe restored the original 25,000-credit
example. Hiring the unassigned conversation partner and requesting another
creation both returned -2, preserving 57,000 credits and five members. A final
reopen confirmed no sixth member. The sixteen evidence stages took about 52.1
seconds, excluding preparation/cleanup. The original script was restored and
its hash verified.

The four additional native entities intentionally remain in the authorized
disposable world. No credits or database state were reset to manufacture the
capacity precondition. The latest baseline is 57,000 credits, no type-488 ore,
and five crew members; the recruiter itself remains unassigned. Cross-faction
refusal remains a separate gate: capacity is checked first by the native hire
method, so a full roster cannot prove that branch.

## Native cross-faction follow-up

One recorded test member was dismissed through the native crew manager to
leave four members; its entity was not deleted. The initial console-based
faction setup failed to find the NPC and the recipe correctly failed its
different-faction assertion. No hire was attempted in that failed setup.

A second private recipe sets the actual test creature's faction temporarily
around the unchanged generated hire hook, verifies that the dialog partner
exposes that faction, and restores the original neutral faction through a
protected call even if the hook raises. This is test setup, not a replacement
result or a change to faction validation. With player faction zero, NPC faction
-10000000 and four members, the native hook returned -3, preserving the roster
and 57,000 credits. The same call and a subsequent reopened dialogue confirmed
the NPC's restored faction zero. All three steps and script/hash restoration
passed. The normal private crew script was regenerated without the setup wrapper.

The current baseline is four crew members, 57,000 credits and zero type-488
ore. Crew behavior observations now cover free hire, duplicate refusal, cancel/
confirm dismissal, unassigned dismissal refusal, actual paid creation,
insufficient credits, real capacity and faction mismatch. This does not certify
durable exactly-once asynchronous creation or every engine crash window.

## Missing cargo, abandonment and cooldown expiry

A fresh delivery scope was exercised at the correct native destination with
zero type-488 items. Acceptance left 57,000 credits and zero items unchanged.
Handover returned -1, kept the quest active at step one and did not call either
reward hook. The combined recipe later failed because scrolling selected
Goodbye rather than abandonment; this failed report is retained. A corrected
six-stage continuation passed from the observed active state: confirmed
abandonment changed the status to failed, and a new offer/acceptance restored
active/step one without granting credits, cargo or reputation. No persisted
state was reset. Three committed state-change receipts and zero locks were
observed. This run does not by itself prove stale-instance callback rejection.

A five-stage trader variant with an authored ten-second cooldown also passed.
It bought one ore for 500 credits, observed the naturally expired cooldown
after a twelve-second wait, then bought a second ore. Final native state was
56,000 credits, two type-488 items, stock eight, two committed receipts and zero
locks; the cooldown was active again. Stock initialization on the second visit
preserved nine before the sale rather than resetting it to ten. Neither the
clock nor persisted cooldown was altered. The recipe took approximately 23.5
seconds including its wait, excluding preparation/cleanup.

Both final recipes restored and hash-checked the original NPC script. The
latest player baseline is 56,000 credits, two ores and four crew members.

## Native full-inventory refusal

The inventory-capacity recipe passed on 0.304.7 with the server's existing
capacity policy unchanged. Before calling the original generated purchase
hook, a private setup wrapper added 194,888 test ores through the native grant
method, reaching exactly 2,000/2,000 volume units. The native capacity check
then refused one additional ore. The unmodified purchase hook returned 1:
credits stayed 56,000, reserved stock was restored to ten, no cooldown was
started, no committed purchase receipt remained and there were no locks.

The wrapper removed exactly the added quantity using native inventory
operations, verified the original count of two ores and original volume,
notified the client and saved the restored native player state. A reopened
dialogue independently observed unchanged credits/items/stock. All three
stages passed in approximately 6.2 seconds, with script restoration and hash
verification. This is an actual volume-capacity refusal, not a stubbed return,
an oversized-purchase substitute, a capacity-variable override or a server
configuration change. As with other live setup, forced process termination
during the temporary fill would require inspection rather than blind retry.

## Current-engine two-player economic isolation

Alice and Bob connected to the current server and opened the same trader NPC
under a fresh shared project scope before either purchase. Native identifiers
were distinct. Bob paid 500 (56,000 → 55,500), received one ore (two → three),
and left shared stock nine. Alice then purchased from her already-open
dialogue: her pre-purchase state still had 24,000 credits, two ores, no cooldown
and no receipt, while observing stock nine. Her purchase yielded 23,500 credits,
three ores and stock eight, without resetting the stock.

Reopened dialogues showed each player's own active cooldown and exactly one
committed receipt with zero locks. Each further purchase was refused without
changing either player's economic state. All eight automated stages passed
in approximately 18.9 seconds, and both dialogues were closed before original
script/hash restoration. A prior baseline attempt timed out while Alice was
not aiming at the NPC; no purchase occurred, cleanup succeeded and that failure
was retained. The corrected baseline passed before the economic recipe.

This proves bounded live per-player economic isolation with overlapping open
dialogues and shared stock, not simultaneous worker-thread transactions or
the complete player/NPC/project/module/world identity matrix. Client login,
spawn and initial aiming remain operator-assisted. Heavy native suites must
not overlap these two graphical clients.

## Current-engine second-NPC persistence

On 2026-09-23 a second actual NPC (`ENTITY_CREATURE_1790175763175_5`, distinct
from the first recipe partner) was assigned the same two-player trader scope.
Alice's temporary administrator permission was explicitly authorized for setup
and revoked before all economic assertions; Bob was never made administrator.
The server confirmed the script assignment and the resulting administrator list.

Six fresh-cursor automated stages passed in approximately 17.8 seconds:
retained state, cooldown refusal and reopen without replay for each player.
Every stage required the native partner UID and player identity, not screenshots.
Alice retained 23,500 credits, Bob 55,500; each retained three ores, an active
cooldown, one committed receipt and zero locks. Shared stock remained eight.
Changing NPC therefore did not reset the shared stock or permit another purchase.
No player inventory, SQL state or balance was reset to obtain this result.

The first run passed Alice's state/refusal checks but timed out on reopening:
the client had not finished closing its dialogue. That failed report is retained.
The corrected private input recipe waits two seconds after key actions; economic
assertions are unchanged. The second run passed all six stages with no cleanup
errors. Setup and initial client positioning remain operator-assisted; this is
not a general claim that every live scenario is fully unattended.
