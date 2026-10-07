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

These files are executable operator configuration, **not untrusted project or
Lua imports**. Never accept recipes from an editor upload or execute a downloaded
recipe without review. Keep installation paths, players, X11 authentication
paths, logs and native game assets outside the public repository.

Execution proceeds as follows:

1. Validate the entire recipe and prove journal access before effects.
2. Reserve a new private report, then execute preparation once.
3. Capture a fresh journal cursor before each step's commands. Poll only evidence
   newer than that cursor; old passing logs cannot satisfy the step.
4. Require all expected markers and reject forbidden markers. Never resend a
   timed-out effect automatically. Stop subsequent steps on failure.
5. Attempt every cleanup command, even after a preparation or execution failure.
   Cleanup failure makes the overall result fail, even if every assertion passed.
6. Record captured evidence, elapsed step times and errors in the reserved report.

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
