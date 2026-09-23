# StarMade 0.304.7 — corrective qualification reset

The user completed an installation/source update on 2026-09-23 and flagged
major AI-dialogue changes. The earlier native evidence does not certify this
replacement. No server restart or world migration was performed by this audit.

## Observed identity

- Installed version: `0.304.7#20260628_193755`.
- `StarMade.jar` SHA-256:
  `0aaac82a1ffd335d1dbcba9a6b13a08b333441603ad48f739285874a91728f6f`.
- Source checkout: `e5a3b49d86943c4d618cea6512e28fa0b95901df`, clean when inspected.
- HSQLDB SHA-256:
  `05d9db29e690dc84d4d359690a55eddd7cbbcc245334bccc9cc0d380e969f837`.
- LuaJ JSE SHA-256:
  `884bb8a29c08152530547fb9e2a32e1c9ef02942e0e95c2f9b52ff9832a19e77`.

The latter two dependencies retain the previously recorded hashes. Matching
library hashes do not prove that the entire runtime classpath or game API is
unchanged. The source revision is not assumed to be the exact binary provenance.

## First findings, not an exhaustive compatibility decision

The source comparison uses the previously reviewed
`decf3a1990f29b9505041f122188bf19489bcf7e` revision, not a decompiled JAR.
Public JAR signatures were read with `javap -public` only.

- `AICreatureDialogAI.callTutorial(String)` still exists, but the new source
  defines it as a compatibility no-op returning zero. A success code can no
  longer mean a tutorial was started. The generator's tutorial capability and
  its text require correction or explicit unsupported-export handling.
- Gravity handling now uses acceleration length and changes the requested
  gravity value. Existing signatures do not establish equivalent behavior.
- The dialogue package changes span 18 files. The FSM factory moves out of the
  removed tutorial subsystem; conversation management, cancellation, updates
  and state construction also change. Requalify real graph transitions and
  repeated conversation lifecycle, not only signature presence.
- The public dialogue methods used by the generator are still listed in the
  installed `AICreatureDialogAI` signature dump. This does not prove effects,
  callback timing, inventory ownership or persistence semantics.

The capability matrix and six-anchor Java source ledger have now been requalified
as described below. Runtime hashes were not replaced until the corresponding
contract suite passed on the new installation. A new evidence
set must cover the changed target. Private signature/probe logs are under
`/tmp/npcc-new-aicreature-public-api.txt` and `/tmp/npcc-03047-contract-compile.log`.
No external Java source, game JAR or class file is added to the project.

## Initial isolated probes

The unchanged first-party `EngineContractFixture` and `NativeHookFixture`
compile against the new installation. Their normal runs return zero and emit
their completion markers (`/tmp/npcc-03047-engine-probe.log`,
`/tmp/npcc-03047-hooks-probe.log`). This checks the bounded descriptor/argument,
condition and hook-transition corpus, not full Lua graphs, the native economic
fixtures, real conversations, gravity, tutorials or save/restart behavior.
These probes do not replace the blocking Java coverage suite.

A separate original probe confirms the tutorial compatibility return on the
installed JAR using the existing isolated hook fixture: a nonexistent tutorial
name returns `0` without a live player/server (`TUTORIAL_NOOP_FIXTURE_COMPLETE`,
`/tmp/npcc-03047-tutorial-noop-v2.log`). Together with the inspected source this
confirms that zero is not evidence of starting a tutorial. An initial attempt
with a null constructor argument failed in the AI superclass before invoking
the method; `/tmp/npcc-03047-tutorial-noop.log` is retained as a failed setup,
not behavioral evidence.

The application coverage gate passes 849 tests, 29,345 lines and 6,538 branches
at per-file 100% on the updated installation
(`/tmp/npcc-03047-unit-coverage.log`). This includes Lua syntax compilation,
not native economic execution of every generated helper. The full native
regression completed successfully on 2026-09-23 at 10:47:23 UTC:
245 tests passed, with no failures or pending tests, in 917 seconds
(`/tmp/npcc-03047-native-regression.log`, `coverage/hooks-native-results.json`).
Its first-party TypeScript driver/corpus and instrumented Java fixture files
pass their blocking per-file 100% line and branch gates. This is not an exact
Lua coverage claim, nor coverage of proprietary engine implementation.
The later tutorial export correction is recorded below; this native suite
started before that correction and is not final integrated acceptance.
Live conversation lifecycle, gravity behavior and the latest quest/daily API
additions still require their applicable qualification on the new target.

## Tutorial export correction

Known API tutorial descriptors remain inspectable but are refused by the Lua
emitter. Active editor tutorial blocks are likewise refused with
`UNSUPPORTED_NATIVE_TUTORIAL`. Imported fields and authored result routes are
preserved. Disabling the block or its parent subtree permits a draft export
without executing the obsolete action; re-enabling it restores the refusal.
The block label, tooltip and diagnostic are translated in all six locales.
Custom Lua remains explicitly authored source, not a certified tutorial adapter.

The updated unit gate passes 850 tests with blocking per-file 100% coverage
(`/tmp/npcc-tutorial-policy-coverage.log`). Seven browser tests pass with their
blocking coverage gate (`/tmp/npcc-tutorial-policy-browser.log`), exercising
localized errors, blocked copy/download and preserved disabled fields in every
locale. The result-dispatch fixture retains a raw custom legacy call to test
its historical integer return route without claiming a functioning tutorial.

## Economic API follow-up

The native examples gate completed successfully after adding the daily reward
API fixture (`/tmp/npcc-daily-api-native-v2.log`, three tests, blocking 100%
driver coverage). It checks actual player balances/files and HSQLDB cooldowns,
two-player isolation, committed replay, conflicting payloads, expiry, credit
limits, and injected stage/transaction failures. These failures are caught
exceptions, not abrupt process halts or live multiplayer evidence.

A subsequent targeted public quest API test passed
(`/tmp/npcc-quest-api-native-targeted.log`): actual native withdrawal and reward
checkpoints, completed receipts, retries without duplicate effects and player
isolation. Its registered fixture ore is 424; this does not certify production
block 488 or the guide's destination guards. The targeted invocation skipped
other tests and is not a full coverage gate. The full four-test examples gate
and integrated 245-case regression are now running separately in
`/tmp/npcc-daily-quest-examples-integrated.log` and
`/tmp/npcc-03047-integrated-native-v2.log`; neither is declared passed yet.

All ten corrected guide snippets pass execution and installed-LuaJ syntax checks
in the 850-test application gate (`/tmp/npcc-hub-doc-coverage.log`, per-file 100%
lines and branches). Economic safety is not inferred from these syntax checks.

Two later targeted tests pass, with other cases explicitly skipped (not a full
coverage result):

- `/tmp/npcc-daily-crash-targeted.log`: six actual JVM halts, followed by separate
  recovery JVMs reading file-backed HSQLDB and native player files. The points
  span pending credits, pending/applied/confirmed native save, uncommitted
  cooldown and committed receipt. No ambiguous payment is replayed; a confirmed
  receipt replays inertly and its cooldown rejects a fresh early claim.
- `/tmp/npcc-guide-quests-targeted.log`: executes the actual Markdown snippets
  5, 8 and 10, then their generated quest hooks. Checks early reward refusal,
  missing ore, every destination axis and absent sector where applicable,
  native withdrawal/reward saves, replay, stale acceptance and player isolation.
  Block 488 is registered with a fixture definition; live configuration is not
  inferred. Conversation hints are not used as durable eligibility.

The examples gate must be rerun with all six top-level tests after these
additions; the earlier four-test run is not their integrated coverage evidence.

## Source-anchor requalification

The six referenced source files were compared between the old and new revisions.
Every anchored declaration/call still has exactly one identical normalized line;
the full file hashes and shifted line numbers now bind to the clean new checkout.
The verifier keeps its independent pinned revision and complete symbol list.
No Java text was copied into the project. This is source provenance, not native
behavioral acceptance. The capability matrix's runtime target is not promoted
by this change alone.

The old pin first failed as expected. After reanchoring, the host verification
reports `JAVA_SOURCE_LEDGER 6/6 PASS`. The sandbox invocation additionally exposed
`spawnSync git EPERM`; it is not counted as a successful gate. The first host
unit run identified the corruption test's stale `J1:18` expectation; it now
requires the reviewed `J1:17` location. Full Node/Java/Bash contracts are being
rerun in `/tmp/npcc-03047-contracts-all.log` without exclusions or lower thresholds.

That run passed the Node contract coverage at per-file 100%, but failed the
native class-origin assertion: `Varargs` now resolves from `luaj-jse-3.0.jar`,
not JME. Inspection of the installed manifest confirms JSE precedes JME; both
files still exist. The fixture now strictly expects JSE for `Varargs` and
`LuaValue`, as already required for `JsePlatform`; the classpath is unchanged.
The runner comment and its generated coverage-map hash were updated. The
complete rerun is `/tmp/npcc-03047-contracts-all-v3.log`; the intermediate v2
attempt failed because the map generator required an explicit `--write`.

## Integrated results and remaining regression

- The six economic tests pass together, with no skips and blocking per-file
  100% driver coverage (`/tmp/npcc-economic-six-integrated.log`).
- Full source/Node/Java/Bash contracts pass
  (`/tmp/npcc-03047-contracts-all-v3.log`): Node per-file 100%, original Java
  fixture coverage 349 lines/62 branches, Bash 159 executable lines/28 branches.
  The matrix now binds to the new build/hash/source and observed JSE origins.
  Existing unverified capabilities are not promoted; legacy tutorials are
  explicitly unsupported. The post-matrix Node coverage gate also passes
  (`/tmp/npcc-03047-matrix-coverage.log`).
- The integrated hook regression v2 ended with 243 passes and two failures:
  both old routing fixtures attempted the now-forbidden built-in tutorial export.
  Coverage alone did not make that run successful. The fixtures now assert the
  export refusal and separately retain historical integer dispatch through
  explicit custom Lua. Both targeted cases pass
  (`/tmp/npcc-tutorial-routing-targeted.log`). The full v3 rerun is pending in
  `/tmp/npcc-03047-integrated-native-v3.log`; no case was removed.
- Build, executable examples (per-file 100%) and dependency audit pass; the audit
  reports zero vulnerabilities. A dry-run package inventory contains 70 files
  and no Java/JAR/class/native-binary extensions. This filename check is not a
  full content-provenance audit, package publication or release approval.

## Live preparation and resource incident

Two private 0.304.7/Java21 clients connected locally and spawned using the existing
test players. Native logs confirmed Alice at 24,000 credits and Bob at 62,500.
Bob opened the existing crew dialogue, received its end message, then reopened
the same script successfully. This is only basic conversation lifecycle evidence,
not action effects, simultaneous conversations or gravity acceptance.

The host ran out of memory at 11:37:43 UTC; the kernel killed Alice's client.
Bob was subsequently closed to free resources. No unrelated process or server
was stopped. Thus the later Bob reopen must not be described as a concurrent
two-player test. Private kernel and game logs retain this boundary.

The integrated v3 run ended with 241 passes and four failures: migration and
two HSQL subsystem cases exceeded their unchanged deadlines, and the Java gate
then lacked one interrupted execution's coverage file. Both tutorial routing
cases passed. This is an unsuccessful run, not waived because of host load.
A targeted replay of the three timed-out cases without graphical clients is
running in `/tmp/npcc-native-resource-recheck.log`; a complete gate is still
required afterward. Future live and heavy fixture campaigns must be sequenced
to avoid this overlap.

## Coverage scope audit follow-up

The resource-isolated targeted replay completed successfully (three tests,
unchanged assertions and deadlines). The full v4 native gate is running in
`/tmp/npcc-03047-integrated-native-v4.log`; it is not yet a complete pass.

The changed-file audit found that `ui/src/toolbox.js` was absent from the earlier
runtime coverage gate. It is now explicitly included, with a test constructing
the actual toolbox in all six locales, checking the paid activation block,
localized category, block count and independent DOM ownership.

The expanded runtime gate passes 851 tests: 141 files, 29,627 lines and 6,560
branches, all at 100% per file (also statements and functions). All 48 modified
or added application files under `src` and `ui/src` appear in that report and
meet the threshold. Evidence: `/tmp/npcc-toolbox-complete-coverage.log` and
`coverage/dialog-runtime/coverage-summary.json`. This corrects the earlier
scope omission; it does not establish exact Lua coverage or live acceptance.

## Resource-isolated native gate completed

The v4 integrated run completed at 12:01:09 UTC with exit code zero: all 245
tests pass, none pending or failing, in 857,894 ms. Node driver coverage is
100% per file (4,208 lines, 494 branches, 73 functions); the suite's final
per-file original-Java JaCoCo gate also passes. The earlier v3 resource failures
remain recorded, not reclassified as passes. Evidence:
`coverage/hooks-native-results.json`, `coverage/hooks-native-node/coverage-summary.json`,
`coverage/hooks-native-java/jacoco.xml`, and
`/tmp/npcc-03047-integrated-native-v4.log`.

With heavy native tests finished, the two private clients are being restarted
at 1280×720 and a 30 FPS cap for live qualification. No new live acceptance is
implied by launching clients.

## Bounded two-player dialogue on the new engine

Both private clients spawned. Alice was positioned beside the recipe NPC using
the authorized server console; neither player received additional privileges.
The unchanged crew script was created for Bob at 12:13:23 UTC and Alice at
12:13:49 on the same NPC. Server logs then show each independently selecting
the reputation branch from the greeting, receiving hook result `0` and reaching
the dynamic text: Bob at 12:14:28, Alice at 12:14:54. Bob ended at 12:15:27;
Alice still selected the end option from her own dynamic-text state at 12:15:36.

Private evidence: `clients-03047-DEAVMi/two-player-dialogue.log` and both
`client-03047-lowres.log` files under the coordination directory. Screenshots
were navigation aids only. An earlier stale-hover click selected Goodbye
instead of reputation and is retained as a navigation error, not a Lua failure.
Client end notifications alone are not used as proof of state isolation.

This qualifies the bounded simultaneous dialogue/transition sequence, not
economic effects, physical gravity, restart recovery, every NPC or general
resource stability. Software rendering remains slow; clients stay separate
from heavy qualification suites.

## Bounded physical gravity observation

A private script generated by the current public API requested gravity on/off
for Bob. At 12:19:31 UTC the enable hook returned `0`, then the native server
processed the scheduled change relative to the persistent recipe ship and
reported acceleration `(0, -9.89, 0)`. At 12:19:34 it returned to zero. Client
logs explicitly report a failed spatial bounding-box test against that ship;
the current `GravityState` source contains the corresponding out-of-bounds
reset. This is not evidence of a permanently active gravity field.

After returning Bob to his original recipe position, the disable hook returned
`1` at 12:21:59: gravity was already off. The API documentation now distinguishes
a scheduled change from a durable state. The active-to-disabled `0` branch and
the enabled-already `1` branch still need their physical live setup; this bounded
observation does not replace them or the remaining economic/restart recipe.

Private evidence: `clients-03047-DEAVMi/gravity-live.log` and Bob's low-resolution
client log. The original NPC script was restored and SHA-256 verified as
`439c7d53800e651678ae9900ec9d4c46ea31378797a87dd739011c859672aeb2`.
Alice's previous client session was found terminated with code 143 on resumption;
the cause was not established. Bob remains running. This does not invalidate
the earlier timestamped two-player sequence or prove later concurrency.
