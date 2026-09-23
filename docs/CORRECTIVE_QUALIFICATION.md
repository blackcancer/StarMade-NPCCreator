# Corrective qualification — 2.0.0 stabilization, 2026-09-23

**L06/G2 corrective acceptance completed**, within the evidence and limits in
`RELEASE_2.0.0.md`. That final record supersedes the historical working
checkpoints below. L07–L16 are not certified by this document.
The user's later decisions supersede the plan's old team layout
and SQLite options: principal-developer workflow, HSQLDB only, no external Java
sources shipped, coherent whole-world restores required.

## Evidence boundaries

### Current decision summary

This summary supersedes the chronological checkpoints below. The target is
`0.304.7#20260628_193755`, source `e5a3b49d86943c4d618cea6512e28fa0b95901df`.

| Requirement | Current evidence | Remaining boundary |
| --- | --- | --- |
| Changed application coverage | 853 tests in the latest quick gate; 141 measured files at per-file 100% lines/branches/functions/statements; all 48 changed application files included | Exact generated-Lua coverage is not measured |
| Source and native contracts | Six source anchors requalified; Node, original Java and Bash blocking gates pass | Fork/source evidence alone is not game compatibility |
| Economic recipes and recovery | Six integrated native-example tests pass; actual generated guide recipes and daily process-halt recovery included | World callbacks in physical-effect fixtures remain explicit doubles |
| Integrated native regression | Final 2.0.0 chain passes all 245 tests in 839,727 ms, no skips/failures; Node 4,208 lines/494 branches and original Java 542 lines/110 branches at 100% | Bounded live acceptance complements these fixtures; failed v3 evidence is retained |
| New-engine live recipe | Two-player economic isolation/shared stock; real inventory-capacity refusal; trader expiry; quest delivery/unique rewards/abandonment; all listed crew outcomes; gravity and paid physical activation/recovery | Bounded scenarios, not all inputs or all crash windows; login/aiming remain operator-assisted. See LIVE_AUTOMATION.md for retained failures and exact limits |
| Distribution | Final 2.0.0 71-file tarball installs offline and passes public API/strict TypeScript checks; all files hashed and allowlisted, no game binaries or Java sources | See RELEASE_2.0.0.files.json; npm registry publication is not part of the authorized Git release |

The toolbox was missing from the earlier coverage scope; it is now explicitly
included and tested in all six locales. The expanded gate and changed-file
audit are recorded in `RUNTIME_UPGRADE_03047.md`. Earlier 100% figures do not
retroactively include that file. Previous-build physical-door proofs likewise
do not qualify the updated engine. Heavy native tests and graphical clients
must run sequentially after the observed host out-of-memory incident.

### Integrated candidate execution

The complete `npm run prepublishOnly` script chain finished with exit zero after
closing both graphical test clients; it did not publish a package. All nine
stages passed, including six native-example tests, 245 native regression tests
and the contract gates. Contract Java coverage is 349 lines/62 branches; Bash
coverage is 159 executable lines/28 branches, all 100%. The private execution
checkpoint records the terminal process, log path and hashes.

Subsequent changes added `test:quick` and `test:qualification` command aliases,
two command-wiring tests, and corrected the standalone migration fixture's
LuaJ classpath to JSE before JME. The quick gate passed all 853 application and
35 runner tests with blocking per-file 100% coverage. The full chain predates
these changes: its stage sequence is unchanged. After its completion, the
corrected migration fixture passed a separate native run with all 183 lines,
36 branches and ten functions covered. A comparison of the pre-run source
fingerprints found only these two test files changed, not application code.
Documentation has also changed; the earlier package is not the final artifact.

The audit reread the actual native test assertions, not just their names:
scope tests cover shared progress across NPCs, separated projects/modules/
worlds and disk reopen; separate concurrent LuaJ instances contend for stock
with a mutation control detecting overselling; transaction isolation is
checked across simultaneous callers. Stock tests halt isolated JVMs at thirteen
durability points, cargo tests at three checkpoints, and daily reward fixtures
also use actual process halts. Native player/cargo files and HSQLDB are exercised;
physical world callbacks in isolated fixtures remain explicit doubles. The
live two-player and physical-door/restart recipes complement those fixtures.
Neither source inspection nor these green gates substitute for the remaining
live acceptance and final artifact checks. Unsupported mixed-checkpoint restores remain
outside the user-approved coherent whole-world restore contract.

### Independent targeted review follow-up

A read-only review inspected effect journals, purchases, native saves,
quest/reward handling, paid activation, import fidelity and L06 evidence.
It did not demonstrate a product P0/P1 in those inspected paths, but did not
accept the release or claim an exhaustive audit. It identified two concrete gaps:

- L06-B requires several real NPCs. Current live conversation evidence identifies
  one partner; spawning other crew entities is not a second conversation.
  Exercise a second real NPC with shared scope, both players and replay/state
  assertions. Native scope fixtures do not replace this live requirement.
- The old `capability-matrix.json`/`block-contract-registry.mjs` still labels
  exported, subsequently tested blocks as blocked/NOT_RUN and describes obsolete
  identity/price behavior. Reconcile these development contracts with explicit
  current evidence, preserving unqualified boundaries. Passing their existing
  structural checker does not prove that their capability descriptions are current.

The second gap is now addressed by the explicitly prioritary versioned
`current-block-contracts.mjs` supplement. It enumerates all 97 IDs, recording
guarded versus blocked export, evidence layer, fixture references and limits.
The baseline is labelled historical; no IDs were promoted wholesale to a
native PASS. The integrated structural check rejects missing/duplicate IDs,
missing evidence/limits and any change to the three blocked capabilities.
Its result is deliberately `INDEX_VALID`, not a runtime pass. Follow-up review
corrected module-variable scope, inventory-read validation claims and the paid
activation fixture reference. The updated Node contract gate passes at 100%
per file, including the supplement, verifier and negative tests.

The first gap is now addressed by a distinct live conversation partner,
`ENTITY_CREATURE_1790175763175_5`, using the original two-player project scope.
Six automated stages passed: for each non-admin player, retained state,
cooldown refusal and reopen without replay. Both retained three ores and one
committed receipt with no locks; Alice retained 23,500 credits, Bob 55,500,
and shared stock remained eight. Native logs identify the second partner at
every observation. The failed first attempt (interface close/reopen timing)
is retained, not waived. This qualifies this bounded cross-NPC scenario, not
every identity combination or crash window. Final integrated gates, independent
bounded acceptance and the versioned artifact are recorded in RELEASE_2.0.0.md.

Neither development registry is imported by the application source. This
distinguishes the stale evidence problem from a demonstrated runtime export
failure; it does not waive the release contract requirement.

### Chronological checkpoints (historical statuses)

**Current source and economic follow-up.** The latest chronological evidence is
in `RUNTIME_UPGRADE_03047.md`. The daily bonus and faction-hub guide recipes
have now been corrected; native daily crash/recovery and actual generated
guide quest guards pass their targeted fixtures. The six Java source anchors
have been requalified against the new clean checkout without copying Java text.
At that checkpoint, integrated native and contract coverage runs were pending. Earlier paragraphs
below describing these corrections as absent or the installation update as
ongoing are historical checkpoints, not the current state or release approval.

**Update complete — new target under audit.** The user confirmed completion.
The installation now identifies as `0.304.7#20260628_193755` with source checkout
`e5a3b49d86943c4d618cea6512e28fa0b95901df`. Native reads/probes have resumed;
previous PASS results are not transferred to the new target. See
`RUNTIME_UPGRADE_03047.md` for hashes, source findings and initial isolated
probes. In particular, the tutorial binding is now a documented no-op in the
new source. No server restart or world mutation was performed by this audit.

**Offline work during the installation update.** The documentation tests now
separate TypeScript generation from installed-LuaJ compilation. Both remain in
the normal blocking gate; there is no skip flag or coverage exclusion. A
temporary selected run excluded only the ten explicitly named native compiler
tests and passed 837 offline tests (`/tmp/npcc-offline-during-update.log`). This
is not the full coverage/release gate and does not qualify the new installation.
The API reference now documents journaled quest hook results, stable identities,
objective guards, completion retry and reconciliation boundaries. The examples
guide distinguishes corrected recipes awaiting native acceptance from the still
unsafe daily-bonus and faction-hub recipes (6/10).

**Runtime update in progress — user notice.** The user is updating both
`/srv/StarMade` and `StarMade-Open`. Native tests and reads of those installations
are paused; do not restart or modify the server. Existing native evidence is
bound to the previously qualified build/source pair, not the replacement.
The quest API changes and guide recipes 5/8 are work in progress. The unit run
`/tmp/npcc-api-quests-coverage.log` overlapped this notice and is not acceptance
evidence for the new installation. Once the user confirms completion, record
the installed version/source revision and rerun the affected native gates.

**API paid-gate integration follow-up.** `NodeBuilder.paidActivateBlock` now
requires explicit HSQL state and installs the editor's unchanged payment
journal, confirmation runtime and concrete block adapter. The API guide's
fourth recipe uses it instead of direct credit mutation. Validation rejects
missing storage, negative/invalid prices, nonliteral or out-of-range coordinates
and nonboolean state. The generated pending node points Continue back to the
same hook instance, preserving its UUID intent. Unit/Markdown compilation gate:
835 tests, 29,114 lines and 6,640 branches, all per-file 100%
(`/tmp/npcc-api-paid-coverage.log`); build and compiled public-API smoke pass.
The native fixture run `/tmp/npcc-api-paid-native.log` is still in progress.
It exercises actual credits, player saves and HSQLDB with explicit world
callback doubles, not a new live physical-door acceptance claim. Recipes
5/6/8/10 still require economic corrections; publication remains open.

**Documentation execution follow-up.** A new blocking test executes all ten
TypeScript snippets from `docs/EXAMPLES.md` against the public API and parses
their emitted Lua with the installed LuaJ. The initial regression failed all
ten snippets on nonexistent `.done()` calls. Corrections use `.build()`, avoid
self-referencing the uninitialized hub script, use the valid `BLUEPRINT` enum,
fix player/NPC placeholders, and replace automatic dismissal with explicit
Yes/No choices. Hiring is described as free and crew spawn as a request.
The full unit gate now passes 833 tests at per-file 100%, including the new
test (`/tmp/npcc-documentation-coverage-host.log`). The sandboxed attempt was
stopped after Java timed out; it is not a passing qualification run.
Economic/crash behavior of legacy documentation recipes 4/5/6/8/10 remains
unqualified. Syntax success does not close those remaining corrections.

**Latest integrated checks — 2026-09-23.** The full native regression has
finished: 245 tests passed, zero failures, ending at 09:52:48 UTC
(`coverage/hooks-native-results.json`, `/tmp/npcc-paid-final-native.log`).
Later help and diagnostic-display changes pass 822 unit tests with blocking
per-file 100% coverage (28,977 lines, 6,457 branches, 768 functions).
The latest rebuilt HTML passes all seven browser tests, including six-locale
help-topic assertions (`/tmp/npcc-release-browser.log`). Both executable
TypeScript examples pass their coverage gate; npm audit reports zero
vulnerabilities (`/tmp/npcc-release-examples.log`,
`/tmp/npcc-release-security.log`). These results supersede earlier running
statuses below, not the documented limits of individual live recipes.

The current package dry run lists 67 files and no Java/JAR/class/native-library
files or installed-game directories (`/tmp/npcc-release-pack.json`). This is
only a filename check, not completed provenance or clean-install acceptance.
It exposed a missing `LICENSE` file despite the MIT declaration and
package allowlist. The declared MIT license text has now been added, and an
actual local tarball installation in a fresh consumer directory passes a
public-API smoke check: build a dialogue with HSQL state, emit Lua, and verify
that the UI and license are included. Evidence is under the private temporary
directory `/tmp/npcc-release-package-PzD4Il`; no registry publication occurred.
This smoke check does not execute that generated Lua in StarMade or establish
full documentation correctness. `docs/EXAMPLES.md` still contains unqualified
payment/reward recipes, including a debit followed by an unconfirmed gate
activation. Those documentation recipes remain corrective work, not release
ready merely because the corresponding editor examples have been repaired.

**Persistent ship follow-up passes clean restart and committed replay.** A
player-created ship `ENTITY_SHIP_xxxxxxxxxNPCC_PaidGate_20260923` replaced the
unsuitable shop as the dedicated NPC's affinity. Private setup placed one Plex
Door at the same empty local coordinates and was removed before further use.
The native writer explicitly logged the ship's changed segment on disk.
In the separate `npcc_recipe_paid_gate_v2` scope, Bob paid once (67,500 → 62,500),
received pending `2`, then explicit Continue observed the door open and returned
`0`, leaving one committed receipt and no lock.

After native clean shutdown and fresh server JVM, the engine restored the same
ship affinity. At 09:36:46 UTC the door was still type 122/inactive, Bob had
62,500 credits and SQL retained one receipt/no lock. At 09:37:24–25, a private
test binding replayed the original intent
`658b9c64-b77d-4245-b22b-f8a75dfa1c74`; result `0` left every observed value
unchanged. No SQL edits, refunds or deletion of the failed shop recipe occurred.
The standard crew script was restored; the test ship and its NPC affinity are
retained. Bob's client was closed after the recipe, not the active server.

Server-log evidence: private `paid-ship-live-20260923.log`, SHA-256
`a1cea9c1da0eb23fe23f67882de859083ebb616a6c610412bf03e6f1cf7053a3`.
This proves that bounded clean-restart sequence, not simultaneous live
two-player activation or arbitrary physical crash/power-loss recovery. The
corrected native-example rerun passes three tests at per-file 100%; seven
browser tests also pass. Full native regression subsequently passed as recorded
above; no final integrated release approval yet.

**Restart counterexample supersedes the earlier paid-gate success boundary.**
After a clean native shutdown and fresh server JVM, Bob reloaded 67,500 credits,
two committed receipts and no locks, but the test door was absent (`type=0`).
The installed shop reports `isTouched=false` and `needsTagSave=true`: entity-tag
eligibility is not segment-save eligibility. The paid adapter now additionally
rejects untouched transient structures before payment. A live retry verifies
`PAID_ACTIVATION_TRANSIENT_SEGMENTS` with unchanged credits/receipts/locks.
The structural regression first failed; the corrected unit per-file 100% gate
and build pass. Other integrated gates must be rerun for this new guard.

A private attempt to prepare that shop with `setTouched(true,false)` still
reported false and stopped before placing a replacement door. No success is
claimed for that setup. The next physical recipe must use a persistent
player-built structure; the standard crew recipe script has been restored.
Original test receipts are preserved, not deleted or relabelled as passed.
Logs: private `paid-gate-restart-20260923.log`, indexed in the current manifest.

Live paid-gate follow-up, September 23 at 09:15 UTC: on the disposable server,
the concrete adapter operated an actual Plex Door (122) on the NPC affinity
structure. A private setup guarded by exact player/structure identity placed
one door in the observed empty cell `(10,0,5)`; that setup was removed before
payment. Bob's credits changed from 72,500 to 67,500 once. The initial call
returned pending (`2`) with the door still active. Explicit Continue observed
the door inactive/open, invoked the native segment writer and returned `0`
without a further debit. Reopening the dialogue returned already-satisfied
(`1`), still at 67,500 credits. These are server-log observations, not screenshot
inferences. Disk reload/restart, committed-intent replay after restart and
two-player gate concurrency are not proved by this sequence.

The native example run now passes all three tests and its per-file 100% gate.
Two additional missing paid-block labels were corrected in five locales after
a failing translation regression. The latest unit rerun passes 817 tests,
28,747 lines and 6,406 branches, per-file 100%; build and seven browser tests
also pass. Private evidence and active recipe/client handles are recorded in
`coverage/qualification-handover-wip.json`. The instrumented paid script remains
temporarily assigned via the dedicated crew recipe filename for restart tests;
the standard crew script is retained for restoration. No release/preview update.

Latest integration checkpoint (supersedes the older counts and pending-run
notes below): `npc_paid_activate` is now wired into Blockly, Lua generation,
strict import and the toll example. Its confirmation button returns to the
same bound intent; three export/import cycles preserve that structure.
Malformed calls, result routes and confirmation graphs are rejected. The
parser's global attachment check already rejects reactions without a hook;
the paid confirmation check rejects any attached hook, so its redundant
reaction-presence condition was removed without weakening that invariant.

The integrated unit run `/tmp/npcc-paid-integrated-unit-v2.log` passes 817
tests with per-file 100% lines, branches, functions and statements (28,729
lines, 6,406 branches, 764 functions). Build and all seven browser tests also
pass, including their per-file coverage gates. The native example rerun is
recorded separately; physical affinity/door activation and
segment persistence remain unqualified. No release or preview deployment has
been performed for this integration.

The bidirectional Blockly/contract/source-ledger inventory now contains 97
blocks, including the paid activation's explicit coordinates, price, outcome
codes and unresolved physical-adapter qualification. It retains the blocked
source-only status rather than claiming native support from generator tests.

Full native rerun 1479 has now completed successfully: 245 tests, zero failures,
ending at 08:49:12 UTC, with its blocking Node/Java coverage gates passing.
It predates the paid authoring/import integration and is not a final integrated
release approval. Its report is `coverage/hooks-native-results.json` and its
log is `/tmp/npcc-native-no-clients.log`.

Historical execution update: full native rerun 67051 terminated with code 143 and
no final report; its processes are confirmed absent. The cause is unproven
(no OOM marker in the checked kernel interval). It is not a passed gate.
The two dedicated graphical recipe clients were closed to release resources;
the live server remains running, and its 08:34:08 logout saves retain Alice's
24,000 and Bob's 72,500 credits in sector `(2,2,2)`. Replacement native run
1479 subsequently completed as recorded above. Old client process/display
handles must not be reused blindly.

Follow-up at 08:04 UTC: native run 17455 finished with 243 passes and two
failed mutation controls (`quest semantic regression: save` and `replay`),
despite full Node/Java coverage. This is a failed gate, not a release pass.
Both controls replaced the first matching guard/save statement, now in
`_questTake`, while their assertions exercise `_questReward`. The mutation
scope now starts explicitly at `_questReward` and asserts one exact target.
All four targeted reward mutants subsequently pass; full regression is rerun
in `/tmp/npcc-handover-native-mutants-fixed.log`.

The example driver additionally tests six abrupt JVM termination points,
before/after native saving and during/after the SQL receipt/step commit,
for generated and reimported delivery code. Recovery uses a separate process,
native player files and file-backed HSQLDB. The first completed series passes
all assertions and its 499-line/33-branch/2-function per-file 100% gate.
The final rerun in `/tmp/npcc-handover-crash-native-durable.log` explicitly
preserves production `shutdown=false;hsqldb.write_delay=false` URL parameters
and passes all three tests with the 499-line/33-branch/2-function 100% gate.
Uncommitted handovers retain their reconciliation barrier after restart;
committed ones replay without another withdrawal. These are
isolated actual JVM halts with synthetic catalogue/capacity boundaries, not
termination of the live game server or simulated full hardware power loss.

Current worktree is based on `75a50e2aba30631819982f3605aa62746fb160f7` and
contains uncommitted corrective changes. The final integrated revision has not
been created or qualified. Historical native results are useful evidence, not
a claim that every final gate has passed on that future revision.

The latest unit gate has 811 passes (135 required files, 28,205 lines and
6,318 branches, per-file 100%). The handover correction passes the native-example
gate and seven browser tests; its full-native run is pending in the current checkpoint.
The preceding full native run completed with 245 passes on September 23 at
07:25:34 UTC; its 15 Node files and seven original Java fixtures meet their
per-file 100% line/branch gates. Contract checks also pass. Only the delivery
example and its separate tests/docs changed while that native runtime run was
active; the runtime under that run was unchanged. The example was separately
qualified before/after Lua import. That completed run does not certify the
subsequent journaled-handover change; a new full run is required. Blocking
coverage thresholds are unchanged. These counts
do not measure Lua branch coverage or replace observable in-game assertions.
The preview HTML hash is
`f194f92aa296537bbf9bdf8922e396a2176a66abbc4d7db4d1b76833b4dea821`.

Local manifests under ignored `coverage/qualification-*-wip.json` retain the
chronology and private evidence paths; they are not packaged runtime inputs.
The current checkpoint is `qualification-handover-wip.json`. Private native
logs and installed proprietary dependencies stay outside the repository.

Additional preflight: `npm run test:example` executes both TypeScript examples
and passes their per-file 100% gate. This is not an execution of every Markdown
snippet. The initial package dry run failed on the read-only default npm cache;
its error JSON was not a package manifest. Use a writable temporary cache for
the local package inspection; no npm publication is authorized or attempted.
The successful retry lists 65 package files, including the UI, with no Java,
JAR, class, native-library file or test/coverage/world-data directory. This
filename audit is not a content-level provenance audit or a clean install.

## Pre-final-gate corrective traceability (historical checkpoint)

This table identifies evidence to reuse and checks still needed; a listed test
file is not by itself proof of closure. No row is globally marked complete.

| Item | Existing evidence / implementation to verify at the final gate | Remaining qualification boundary |
| --- | --- | --- |
| A01 | Hook contracts, generated native graph fixture, per-node result wrappers | Rerun integrated graph corpus; do not infer Java object independence from text snapshots. |
| A02 | `persistence.test.ts`, native persistence corpus; two-player daily purchases | Verify the complete player/NPC/scope isolation matrix, not only the two observed balances. |
| A03 | HSQL state/schema tests, JDBC and persistence native corpora | Final schema/dependency combinations; SQLite rejection is intentional, not a missing driver. |
| A04 | Credit/inventory tests; live paid crew, insufficient funds, full crew and full inventory | Check every claimed paid capability against its final effect contract; free hire must stay free. |
| A05 | Position/world-result tests and native contract fixtures; live crew, toll refusal, physical Plex Door opening and native-save/restart committed replay | Bounded physical activation/recovery is observed on 0.304.7; stubbed calls alone still do not certify other world effects. |
| A06 | Hook/parameter collision and generator regressions | Final integrated API and editor corpus. |
| A07 | Lua text and placeholder corpora; installed LuaJ example compilation | Final integrated formatting/escaping corpus; compilation alone does not prove formatting semantics. |
| A08 | Quest effect journal, native fault corpus, live repeated claim and coherent restore | Keep injected exceptions distinct from actual crashes. Resolve applicable composite-action interruption gaps below. |
| A09 | JDBC cleanup/transaction and stock-purchase corpora | Final resource/concurrency corpus; do not treat sequential live purchases as simultaneous execution. |
| A10 | Both generator adapters and import/native regressions | Existing supported semantics must agree now; the shared-core rewrite remains L07, not a corrective prerequisite. |
| A11 | Builder lifecycle and graph contract tests | Final repeated/interleaved construction corpus. |
| A12 | Editor recovery/conversion tests and Chromium preservation checks | Preserve unsupported source and blocking diagnostics; no general Lua round-trip guarantee. |
| A13 | Native Java/LuaJ/HSQLDB fixtures plus two-player live logs | Preserve separate labels for real effects, boundary doubles and structural checks. |
| A14 | Executed examples, build and browser checks | Clean install, executable documentation and candidate-package content audit on final revision. |
| E01 | Native hook/result graphs, empty-text work and observed live transitions | Final start/end/wait and exceptional-transition corpus; no silent success after hook failure. |
| E02 | Graph size guards and matching-runtime boundary corpus | Final boundary/beyond-boundary run; do not substitute generic Lua limits for installed LuaJ evidence. |

## Compatibility and migration report (candidate, not release approval)

| Existing usage | Corrective behavior | Required operator/author action |
| --- | --- | --- |
| SQLite provider | `SqliteState` is a diagnostic-only compatibility stub; construction throws `SQLITE_PROVIDER_REMOVED` | Use HSQLDB world storage; keep old SQLite files separately. No driver, conversion or automatic ownership inference is supplied. |
| Persistence without explicit scope | Project/module IDs are required: 1–48 lowercase letters, digits or underscores, beginning with a letter or digit | Choose stable IDs, independent of NPC display names; changing an ID selects different persisted state. |
| Player identity derived from NPC name | Native player identity is validated as `ENTITY_PLAYERSTATE_` plus player name | Do not attribute old rows by NPC names or homonyms. Account renames need explicit reconciliation. |
| Unscoped legacy HSQLDB rows | Initialization refuses ambiguous existing rows without deleting them | Stop the database owner; back up the coherent world; use the documented offline dry-run/fingerprint/quarantine workflow. Quarantine does not reconcile ownership or replay rewards. |
| Paid native hire or free block gift | Nonzero prices on free native operations are rejected, not silently ignored | Use an explicitly supported paid operation. Native asynchronous crew creation is not a crash-safe exactly-once journal. |
| Independent debit and world activation | Paid activation binds an intent and needs explicit Continue confirmation | Use a persistent target structure; preserve pending state after ambiguous outcomes. Do not blindly repeat an effect or reset its SQL receipt. |
| Built-in tutorial on 0.304.7 | Active export is blocked because the native binding does not start a tutorial | Preserve disabled imported drafts; replace the authored behavior explicitly rather than assuming a successful tutorial. |
| Unsupported or lossy Lua import | Conversion reports/refuses unsupported semantics and preserves source/recovery instead of silently replacing the project | Retain the original Lua and exported workspace backup. No general arbitrary-Lua round-trip guarantee. |
| Partial restoration of player/SQL/world files | Mixed checkpoints are outside the supported restore contract | Restore a coherent complete world. A newer SQL database plus an older player file is not automatically detected/repaired. |

The detailed administrator procedure is in `GUIDE.md`, including the standalone
JSE-first migration classpath. Native game libraries are qualification/deployment
prerequisites, not shipped Java sources or ordinary editor runtime dependencies.
No compatibility row here grants a release pass: final integrated gates,
the corrected migration run, package provenance and acceptance remain required.

## Pre-integrated corrective checklist (historical checkpoint)

1. **Composite interruption semantics.** A journaled sale/reward does not make
   adjacent independent hooks atomic. Daily Trader now commits its cooldown
   inside the sale receipt transaction; live two-player, bypassed-menu refusal
   and short-duration expiration checks pass, as does the full native runtime
   regression (final integrated revision and actual interruption checks remain
   pending). Delivery's missing post-completion loyalty bonus is now reachable
   via an idempotent completed-offer retry; native generated-hook tests cover
   that gap and repeated attempts.
   Delivery now uses a journaled handover with receipt/step committed together
   after native owner save; generated/imported native fixtures cover replay and
   exception windows, actual isolated JVM halts and live replay. The full native
   regression passes before the later paid-block authoring integration; the final
   combined revision still needs qualification. Toll Booth now uses one journaled
   payment/confirmation operation instead of independent debit/refund hooks.
   Player, SQL and world saves still have separate durability boundaries.
   Documentation is not evidence
   of recovery. Qualify relevant interruptions and implement safe resumption or
   an explicit reconciliation barrier where needed; do not declare global
   exactly-once behavior. Native asynchronous crew creation has its own limit.
2. **World effects and live acceptance.** Reuse completed two-player, reward,
   full-inventory, crew/faction, repeated-dialogue and restore evidence. Add
   targeted evidence for effects still claimed but not observed. A failed
   gate activation does not qualify a successful physical opening.
3. **Localization.** Tooltip, static label, dropdown and recovery/report
   translations are tested. All six help panels now include nine authoring
   topics and six safety topics. Four parameterized compiler diagnostics are
   also translated without altering names or technical error codes. Unknown
   external errors remain verbatim; this is not exhaustive linguistic review
   or translation of every engine error. See `LOCALIZATION_AUDIT.md`.
4. **Integrated release checks.** Run unit, Java/LuaJ/SQL, contract, browser,
   documentation and package checks against the same candidate source tree;
   retain per-file 100% line and branch gates and original Java coverage.
   Audit package/commit contents for proprietary Java material. Produce the
   compatibility/migration report and candidate package manifest.
   The ten TypeScript documentation snippets execute and compile, and the six
   integrated native-example tests now pass. Retain those gates, the license
   and clean-install check when rebuilding the final version.
5. **Publication, only after acceptance.** Update README/docs/changelog and
   version together; no `[Unreleased]` heading in the released changelog.
   Commit as `InitSysRev-Agent` and perform the authorized versioned push to
   `main`. The current port-8002 preview is not this release.

## Journaled delivery: live acceptance, 2026-09-23

The private `npcc_recipe_handover` project ran through the normal dialogue on
the installed server, with read-only state logging. The executed script SHA-256
was `94c5f12d4a080b480c9e3c353b2f357d543920f846327e63e2ec1dd17b591a81`.
At 07:48:05 UTC, an attempted handover outside the destination left Bob at
47,500 credits, five type-488 ores, active quest step 1, reputation 0,
zero committed handover receipts and zero locks. Bob and the recipe NPC were
then moved to sector `(1,2,3)` using authorized test administration.

The 07:54:20 pre-handover observation had the same state. At 07:55:18,
after selecting the normal handover option, the observer reported 72,500
credits, two ores, completed quest step 2, reputation 15, one committed
handover receipt and zero locks. Repeating the handover option in a fresh
conversation left every observed value unchanged at 07:55:56.

At 07:58:21 a private variant bypassing only the outer menu guards called the
same handover operation directly and logged return code 0. At 07:58:48 the
state remained 72,500 credits, two ores, completed step 2, reputation 15,
one handover receipt and zero locks. The variant SHA-256 was
`55dbec465de2fbad5aa9209330bc1d5c6f4c53ad1e5d581bd828e0412e9e4585`.
This additionally proves internal receipt replay in a fresh conversation,
not process-crash recovery or concurrent client execution.

The standard crew script was restored with its expected SHA-256
`439c7d53800e651678ae9900ec9d4c46ea31378797a87dd739011c859672aeb2`.
Both sector transfers back to `(2,2,2)` succeeded at 07:59:16; player-list
observations at 07:59:35 confirmed Bob's original position and 72,500 credits,
and Alice's unchanged position and 24,000 credits. Validated economic effects
and their SQL receipts were retained together; no partial rollback was used.

## Latest live observation: gate setup is not yet available

### Blocking toll interruption defect: reproduced, not waived

The private probe `npcc-toll-interruption-probe.mjs` generates the current
Toll Booth example and executes its actual debit hook against the installed
native player implementation. A first isolated JVM starts with 10,000 credits,
debits 5,000, writes a native player checkpoint (a save can occur between
independent dialogue hooks), then halts abruptly with code 73 before activation.
A second JVM loads that player file and executes the generated debit again.
It reaches zero credits; neither process invokes activation.

Observed markers:

```
TOLL_HALTED_BEFORE_ACTIVATION credits=5000
TOLL_RESTART_DOUBLE_DEBIT_CONFIRMED before=10000 after=0 activationCalls=0
```

Evidence is retained outside Git at
`/tmp/user/1000/npcc-toll-interruption-vbumzr/` (Lua, stdout, stderr, native
checkpoint and original API-only fixture classes). The reproduction driver is
also retained in the private coordination directory. No live player was
charged by this probe. Its successful exit means the defect was reproduced,
**not** that the toll passes acceptance. It is not a graphical-client test.

The corrective boundary must cover the debit, activation request and any
refund under one durable intent, with a lock/barrier before the first effect,
native credit-save confirmation, inert replay and explicit handling of
uncertain outcomes. Another ordinary Give Credits hook is not a recovery
strategy. Merely replacing the example's outer credit check cannot close this
gap. Preserve paid access semantics rather than deleting or making the example
free to pass the gate.

Reference-source inspection also distinguishes activation acknowledgement from
its effect: `AICreatureDialogAI.activateBlock` enqueues a request and returns;
`SendableSegmentController.handleActivationsServer` processes it later and can
discard a signal queue on the configured overload limit. The current native
player-save adapter cannot prove physical gate activation or segment-data
durability. Any implementation must qualify these boundaries on the installed
engine, not infer success from an enqueue return or an entity-tag write alone.

### Paid activation protocol: implementation in progress, not wired to the editor

Follow-up crash gate: run 50767 passes all three example tests and the expanded
671-line/40-branch/2-function per-file 100% driver gate. Seven separate abrupt
JVM halts cover credit mutation, debit saving, activation acknowledgement,
world-save entry, refund saving and committed receipt. Separate recovery JVMs
load the same actual native player files and durable HSQLDB files. Pending
intents retain a reconciliation lock and refuse a new conversation's payment;
committed intent replay does not debit or invoke world callbacks again.
World callbacks remain explicit doubles: this is monetary/journal crash
qualification, not proof that a real door or its segments survive a crash.
Log: `/tmp/npcc-paid-crash-native.log`.

Door polarity was also checked using the installed `DoorUnit.activateClient`
and `ElementCollection.isActiveFromActivationIndex` methods. An original
API-only private fixture captures the outgoing request: opening requests
`active=false`, closing requests `active=true`. Network transport, construction
and physical geometry are deliberately bypassed, not declared qualified.
The fixture is retained outside Git as `NativeDoorPolarityProbe.java`, SHA-256
`46d13bb5d447203c22899a41be34980798f0a9f0ff85ea04a98462e239b0683b`.
The example now explicitly targets a Plex Door (installed block ID 122), uses
OFF, and explains this in all six locales. Its new regression failed on the
old ON value before correction. The unit gate passes 815 tests with 28,566
lines, 6,337 branches and 755 functions at per-file 100%; build passes.
This direction correction does not close the composite-payment defect.

`src/db/PaidActivation.ts` now emits a journal-backed protocol with one intent
per operation. A pending in-memory session can confirm the same request without
another debit; losing that session retains the SQL reconciliation barrier.
The first implementation has these explicit results:

| Result | Meaning | Economic state |
| --- | --- | --- |
| `-2` | Insufficient funds before effects | No debit |
| `-1` | Explicit native request refusal | Refund checked and natively saved |
| `2` | Awaiting an observed target state | Debit saved; journal lock retained |
| `1` | Target already satisfied before requesting | No debit or request |
| `0` | Target observed and saved, or committed intent replay | At most one debit for the intent |

Result 2 requires a player-driven confirmation path; it must not create an
automatic reaction loop or server-thread sleep. World observation, request and
target saving are separate trusted adapters. They remain to be implemented and
qualified against the installed engine and a physical gate. The module is not
yet referenced by the editor emitter or the Toll Booth example, so the existing
example defect above is **not fixed** by merely adding this module.

The expanded blocking unit scope includes the new module and its structural
test: 814 tests, 137 files, 28,494 lines, 6,335 branches and 754 functions pass
at per-file 100%. This measures the TypeScript emitter, not Lua branch coverage.
The build also passes. The initial native behavioral run passed the payment
assertions but failed its final Bob-balance isolation assertion: the fixture
had not initialized the expected 70 credits. This was identified at generated
Lua line 964; Bob is now explicitly initialized, not inferred from a different
fixture. Eight injected faults additionally cover journal transitions, native
debit/refund saving, request failure and world-save failure. The corrected run
30937 finished successfully: three tests and the blocking per-file 100% gate
pass in `/tmp/npcc-paid-adapter-native.log`. The eight fault scenarios passed
their balance/lock checks; unresolved cases refused a fresh payment intent.

The concrete affinity adapter is now emitted separately: absolute activation,
UID/type/coordinate/state identity, repeated target checks, and
`Sector.writeSingle` rather than an entity-tag-only write. The installed public
method signature was verified without decompilation. Unit scope now passes
815 tests, 28,563 lines, 6,337 branches and 755 functions at per-file 100%, and
the build passes. The concrete adapter's physical effects are not yet tested.
The behavioral fixture still uses actual credits, native player writes and
HSQLDB with explicitly doubled world adapters. Even a successful result cannot
certify a physical gate, target saving, process crash recovery of this new
protocol, hostile callback interleavings, or completed authoring/import wiring.

### Earlier bounded live gate scan

At 06:46:28 UTC a private read-only probe inspected loaded block coordinates
`0..31` on each axis of the recipe NPC's affinity, `Shop(4)`. It found four
activatable type-94 `Undeathinator` blocks at `(10,9,16)`, `(16,9,10)`,
`(16,9,21)` and `(21,9,16)`, all inactive. None was activated. This bounded
scan does not prove the absence of gates elsewhere in the structure or world.

An earlier probe failed before constructing the dialogue because LuaJ resolves
the public boolean `canActivate` before the same-named method. Reading that
field fixed the private probe; no product change or game action was involved.
The standard crew script was restored and its SHA-256 verified as
`439c7d53800e651678ae9900ec9d4c46ea31378797a87dd739011c859672aeb2`.
