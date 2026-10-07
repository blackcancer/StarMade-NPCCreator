# Shared-foundation qualification checkpoint — 2026-10-07

L07/L08 integrated qualification and independent review receipts. The L09 D/L10
integrated qualification is described below. L11's development/native-representative
scope is qualified by the latest receipt; L12 and L13 now have qualified development
receipts. L14–L16 remain open. This is not feature-release,
live-game or deployment acceptance.
The corrective `v2.0.0` release and hosted preview are unchanged. User decisions
override the historical plan: principal-developer integration, HSQLDB only,
no external Java source distribution, coherent whole-world restores.

## L13 final development receipt — 2026-10-07

Independent read-only review finds no remaining functional A–D criterion in the
documented native scope. Its acceptance condition is now satisfied: all twenty
scripts in the unchanged package qualification chain have terminal status **0**.
They ran in scoped campaigns, **not** as one `npm run test:qualification` process;
no single-command exit or pre-run whole-campaign freeze is reconstructed.
The last twelve sequential gates have their actual terminal receipt at
`/tmp/npcc-l13-final-remaining-gates-20261007.json`. The consolidated evidence,
including log/report hashes and earlier observed terminal statuses, is
`/tmp/npcc-l13-development-final-receipt-20261007.json`, SHA-256
`131dc8c704d6041b007d02cff225f646044d305f41413329a9416cae6f42ce57`.

Final verification preserves the **461-file** executable/fixture/API-example
cohort `ddca89af8656633cad9c0fc5f3144e9b396d35e5b544ef3e878bf5432668302c`
and all six pre-existing untracked user files. The principal developer remains
the sole source writer. Application coverage passes **1,894 tests / 221 files**,
48,144/48,144 lines and 14,240/14,240 branches. Projects pass 533 tests,
authoring 73, simulation 74, both campaign gates 58 each, offline browser 22,
native examples seven, native simulation four, native runtime **279**, catalogue
one, native texts two, services five and sequences two. Counts overlap and must
not be added as unique scenarios. All **17** required Node coverage reports have
100% lines/branches/statements/functions per file. All ten original Java fixtures
are accounted for with zero missed LINE/BRANCH counters across their four reports;
the sequence fixtures cover **598/598 lines, 79/79 branches** and **113/113 lines,
22/22 branches**. Bash retains its blocking 159 executable-line / 172 physical-line
/ 28-branch gate. These are declared qualification scopes, not a claim that every
legacy UI file or unsupported profile is covered.

Native lifecycle evidence now covers close, disconnect, soft unload, combat death,
permanent removal, replacement/reopen, physical zero-gravity movement/arrival/door
with missing-effect controls, sampled weak-reference collection and native save/
restart. The immutable restart oracle checks all **2,534** journal rows between
exact cursors: no retired callback during 65,001.7 ms, then a fresh 60-observation
timeout at 60,024 ms, one receipt and empty owned queue. NPC UID/script and both
50,000-credit balances reload. The original stop report remains failed; precisely
two source-correlated native socket closures are accepted in a distinct reviewed
save receipt, not through a generic exception allowlist. The source observer and
temporary admins are removed and the owned graphical clients are stopped.

The explicit sequence matrix and real server use Java 21. Other unchanged native
drivers use the host JVM; their results must not be relabelled as a whole-matrix
Java 21 certification. Package dry-run contains 254 files and no Java/JAR/class or
private game artifact. Production needs installed game libraries, never external
Java sources. See [SEQUENCES.md](SEQUENCES.md),
[LIVE_AUTOMATION.md](LIVE_AUTOMATION.md) and [L13_CHECKPOINT.json](L13_CHECKPOINT.json).

This accepts **L13 development scope only**, not G5 or a release. L14 global heap/
performance budgets, L15-A packaging and L16 exact-revision sequential/live/migration/
rollback qualification remain open, as does the historical-example executable
inventory gap recorded under L12. Ground walking, grouped-door contact, partial
world restores and durable/background world scheduling are not inferred. The
optional connector remains DEFERRED_OPTIONAL. Failed r2 application timeout and
restart preparation/stop receipts are retained without weakened gates. No main
push, hosted-preview change, release version or publication accompanies this receipt.

## L12 integrated development receipt — 2026-10-07

The complete sequential `npm run test:qualification` ended at status **0**, without
a signal, from 06:09:00 to 06:43:19 UTC. Its durable receipt is
`/tmp/npcc-l12-integrated-20261007.receipt.json`; the matching log is
`/tmp/npcc-l12-integrated-20261007.log`. Before and after the entire run, the same
**432-file** executable/fixture cohort has SHA-256
`c11694f631f20e0e8cce3fd1086d5ffc55a0598ef772637bf7fe150381055de3`.
No executable source was changed during that campaign.
The reviewed executable cohort was subsequently integrated as
`2f540b47643d077023ba7f05223f1052588b30f0` on `Update3.0.0`, authored by
`InitSysRev-Agent`. Six pre-existing untracked user files were excluded and their
hashes preserved. This commit neither pushes nor publishes the candidate.

The independently reviewed development boundary covers L12 A–D: five typed
service families and explicit selected-instance migrations; structured commerce
with scoped stock/cooldown/refusal and reconciliation; verified catalogue formats,
literal IDs and target provenance; centralized typed placeholders, chosen export
locales and the two versioned samples. Earlier scoped economic review remains
applicable to the unchanged implementation; the final read-only requirement review
found no remaining blocking defect inside this representative development scope.

The integrated receipts include 1,858 application tests, 533 project tests,
73 authoring tests, 64 simulation tests, 58 campaign tests, 58 campaign-runtime
tests, 22 browser cases, seven native-example cases, four differential simulation
cases, **279 native runtime cases**, one catalogue case, two native text cases,
one trade driver and five service cases. All mandatory per-file coverage gates
passed at **100% lines and branches** (also statements/functions for Node).
Shared Java JaCoCo has seven original fixtures with zero missed LINE/BRANCH
counters, including cargo **125/125 lines, 14/14 branches**; the dedicated physical
toll fixture has **84/84 lines, 6/6 branches**. Bash has **159/159 executable lines,
172/172 physical lines and 28/28 branches**. Test counts overlap across gates and
must not be summed as unique scenarios.

This is not full live-game, G5 or release acceptance. The two new localized
samples have executable six-locale scenarios, and five service families have
simulated/native representative matrices. The eleven historical UI examples
have mandatory EN/FR compilation inventory; a complete executable scenario
inventory for each historical file has **not** been established by this review.
That acceptance gap remains explicit, not a global PASS. Full Ship ticks,
grouped-door physics, network lifecycle, L13–L16 and same-revision live release
qualification remain open. Main, the hosted preview and the release version are
unchanged; no release artifact is published by this gate.

## L12 physical toll — bounded development receipt

Principal-developer changes remain on `Update3.0.0`, after unchanged L11 HEAD
`862bc9e901fda3183fe0a8862ade07365418a15d`. No commit, push, tag, release,
hosted-preview change or active-world mutation accompanies this receipt.

The mandatory service driver now has five tests. The added original first-party
`NativeTollFixture.java` uses installed APIs only; no proprietary Java source is
copied, compiled into the project or distributed. Production artifacts do not
require any Java source. The shared cargo bootstrap initializes a private native
IO buffer, world write map and segment directory for generated saves.

Two concrete affinity structures contain an actual installed door cell, type
122. Alice and Bob enter separately compiled, pinned toll instances through real
`State:onEnter` hooks with prices 25/40 and exact saved credits 75/60. Pending
confirmation is the native `DIALOG_AWNSER,0` edge to the same Java hook identity;
repeat callbacks do not repeat debit or enqueue. The installed consuming handler
processes the actual encoded activation queues, after which the generated adapter
alone saves the target. The disk oracle constructs a new Ship and blank segment
container, reads the native files and checks exact type/active state. It never
writes, repairs missing saves or copies in-memory active bits.

Cross-player/structure calls preserve balances and leave four committed receipts
without locks. File HSQLDB is shut down and reopened. After a later real native
deactivation, old callbacks cannot debit or enqueue; memory stays inactive while
the read-only disk oracle still sees the earlier generated active save. This is
not grouped-door physics, a complete Ship tick, creature spawning, socket delivery,
server scheduling or live two-player acceptance.

Independent negatives run in separate fresh worlds: suppressing only the generated
target writer must fail with `generated adapter did not save target tag`; clock
zero must fail the unchanged strict positive-clock assertion; missing main args
must fail with the argument diagnostic. All terminate nonzero as expected, without
`System.exit` or an oracle-created save. Cleanup closes only the decoder executor
actually opened on the fixture worker; it does not initialize new engine workers
from main after an early failure.

Evidence: `/tmp/npcc-l12-physical-toll-fifth-20261007.log`, observed terminal 0,
five tests, zero skipped/cancelled, Node four metrics 100% per file. Dedicated
JaCoCo: **84/84 lines, 6/6 branches** for the new Java fixture. Every other owned
Java fixture remains in the unchanged mandatory shared gate; an inventory test
accounts for all eight files. `/tmp/npcc-l12-physical-toll-docs-native-20261007.log`
is terminal 0 with 31 assertions. Independent read-only review accepts this
bounded physical toll scope without a remaining finding, not L12 global/live/G5.

The current source/fixture cohort is **432 files**, SHA-256
`c11694f631f20e0e8cce3fd1086d5ffc55a0598ef772637bf7fe150381055de3`, using the
path/NUL/file-SHA256/LF convention below. The full sequential gate passed on that
exact cohort, as recorded above. Its terminal receipt establishes integrated
development qualification, not L12 global/live/release closure.

Failed attempts remain failures: an incorrect all-transitions confirmation oracle,
early cleanup initializing an otherwise-unused engine thread, and one uncovered
positive-clock rejection branch. The fifth run supersedes them with the exact
native response edge, owned resource cleanup and a genuine negative clock case;
no coverage threshold or expected engine result was weakened.

The previous 431-file integrated log reached the final Bash gate, but its original
process handle was missing at this reprise, so no reconstructed process exit is
claimed. `test:contracts:all` was separately replayed at terminal 0 in
`/tmp/npcc-l12-services-contracts-recheck-20261007.log`: Node per-file 100%, Bash
159/159 executable lines, 172/172 physical lines and 28/28 branches. Those receipts
do not replace the current cohort's integrated gate. L13–L16 remain open.

## L13 delayed adapter investigation — not feature acceptance

### Wait replay/resource correction, 2026-10-07 — still not L13 acceptance

The actual retired native descriptor replay reproduced a `NONE` overwrite and
is now corrected: a missing-generation callback returns false and drains only
its own weakly identified FIFO head. It cannot execute the ordinary follow-up,
observe again or consume a newer wait. The full compiled-script GC test also
exposed retained per-script wrapper classes/loaders in LuaJ's strong caches.
The adapter now defines one original versioned class per engine loader, using
installed ByteBuddy `UsingLookup`/Java 9+ `privateLookupIn`, not instrumentation,
cache mutation, a distributed JAR or a Java-source dependency. Exact shared-class
ABI is checked; handlers remain per invocation, never static. That single class
has intentional engine-loader lifetime, not per-load growth or hot replacement.

Native r27 (`/tmp/npcc-l13-replay-retention-20261007-r27.log`, session 4052,
terminal 0) covers real FIFO replay, twelve abandoned owner contexts, three fresh
public-script environments, collection of their handlers/bindings and a retained
live control. Six independent mutations are rejected. Java: 404/404 lines,
32/32 branches; Node driver per-file 100% on all four metrics. These are installed
engine calls with synthetic registered objects, not 100% coverage of game/Lua
code or live lifecycle qualification. r23/r24 record the classloader leak; r25/r26
record failed intermediate gates. Do not replace those failures with a PASS.

The affected application gate now passes at terminal 0 (session 32123,
`/tmp/npcc-l13-replay-retention-runtime-20261007.log`): 1,881 tests, 220 required
files at per-file 100%, 47,830 lines/14,149 branches. Build also terminates at zero
(session 43832), producing local HTML with all six updated wait tooltip locales.
The earlier missing-generation helper oracle was updated using the actual native
overwrite reproduction, not weakened to obtain coverage. Additional admission
probes remain separate; the installed manifest re-adds ByteBuddy when only its
explicit classpath entry is removed. See [SEQUENCES.md](SEQUENCES.md) for failed
probe receipts and the test-only denied-class loader. The final r30 admission
gate also ends at zero (session 71133): Java 419/419 lines and 36/36 branches,
Node driver per-file 100% on all four metrics. It rejects actual ByteBuddy class
loading denial and a wrong immutable shared-class ABI marker without a native
state-writing fallback. The denial VM has no JaCoCo agent because custom system
loader bootstrap cannot append it; the entire original loader is separately
exercised in the instrumented normal VM. This is not an instrumentation exclusion
or a measurement of third-party engine code. Live lifecycle, movement,
permission/resource cases, independent review and L14–L16 remain open.

Final consumer checks are terminal zero: browser 22/22 with no skips and nine
files at 100% (1,454 lines/220 branches), contracts sixteen files at 100%
(1,631 lines/688 branches), documentation 31 tests. The package dry-run contains
254 files, including both sequence/optional-bridge contracts, and no Java source,
class, JAR or world data. Logs:
`/tmp/npcc-l13-replay-retention-{browser,contracts,docs}-20261007.log` and
`/tmp/npcc-l13-replay-retention-package-20261007.json` (sessions
96933/95990/79592/98372). Source/test/package inventory: 442 files, SHA-256
`80b1a58f929d5c71119945b9136df1bc3da08e925ddbb0e4a2a143f9e78b535a`
under the existing sorted path/NUL/hash recipe. All processes started for this
correction are terminal; no commit, deployment, archive or release occurred.
These scope-specific receipts are not a complete sequential release gate.

### JVM 21, native lifecycle and review correction, 2026-10-07

`npm run test:sequences:native`, session 88145, terminal **0**, completes both
recipes without failures/skips. Log:
`/tmp/npcc-l13-jvm21-whole-native-20261007-r3.log`.

| Original source | Lines | Branches |
| --- | ---: | ---: |
| `test/runtime/sequences-native.qualification.mjs` | 355/355 | 29/29 |
| `NativeBoundedWaitFixture.java` | 598/598 | 79/79 |
| `NativeMovementSequenceFixture.java` | 113/113 | 22/22 |

Node statements/functions also reach 100%; every original file retains a blocking
per-file gate. These counters measure owned fixtures/driver, not third-party Java
or coverage of emitted Lua. Both report directories contain `jvm-profile.json`:
runtime Temurin 21.0.12.1+1; host compiler OpenJDK 24.0.2; original fixtures target
class-file major 65 using `--source 21 --target 21 --system` with the selected JRE's
modules. Compiler/runtime binaries, releases and system modules are hashed.
No private Java source is compiled or shipped.

Actual isolated-JVM `Field.setAccessible` permission denial makes registration
fail without a pending job, observation or progression mutation. Restoring the
permission admits the unchanged invocation; it does not replay an effect. The
test-only SecurityManager is explicitly enabled on JVM 21 after bootstrap.
The policy can deny a LuaJ public-field binding before a particular private field;
this is actual Field-access denial, not certification of every individual private
access site. A fabricated return code without any JVM denial is rejected by the
unchanged oracle. Three separate private-field-type mismatch controls remain.

The real `AICharacter` owner starts at 300 health. Native damage 501 traverses
destruction/permanent mark and `Sector.removeEntity`, removing only the NPC and
cancelling its pending callback without navigation or another observation.
Replacing only damage with zero fails the same oracle. Surrounding Sector/Universe
membership is synthetic; the body is explicitly still network-registered. This
does not certify full unload/network disappearance or live server cleanup.

Native Goodbye selection produces `ConversationUpdateServerEnd`, leaves the
server conversation attached, and subsequent real manager ticks still poll and
complete the wait. The completed presentation is natively serialized and another
update is queued. Positive lifecycle stderr must contain no absorbed exceptions.
This is server-side selection/ticking, not client/socket delivery.

The installed default language pack fails its own strict original-text assertion
on an escaped build-mode entry (`r2`, terminal **1**). It is neither edited nor
qualified here. The synthetic scene bootstraps English fields from the installed
runtime's public language annotations, not injected test titles; Java assertions
remain enabled. Earlier compile/bootstrap/coverage failures are retained, not PASS.

Independent review found a fluent/backend validation divergence: wait entries
could emit active player choices because entry validation received `choices: []`.
The backend now validates actual enabled choices. Fluent and direct-native tests
reject the escape with `INVALID_WAIT_ENTRY_PRESENTATION`, preserve block provenance,
cover string/object targets and retain commented disabled choices. The new test
failed before the fix; the affected 47-test group then completed terminal **0**.

Live disconnect/unload/disappearance/restart, live resource retention, whole-lot
qualification and L14–L16 remain open. Other native suites' historical JVM 24
receipts are not automatically upgraded to JVM 21 by this bounded checkpoint.

The renewed complete application gate (99741) terminates **0** with 1,892 tests:
221 files, 48,067 lines, 14,227 branches and 1,279 functions, all 100% per file.
Log: `/tmp/npcc-l13-review-application-20261007-final.log`. The preceding parallel
run remains **FAIL** (a 15-second TypeScript subprocess timeout); its 100% coverage
does not erase that failed assertion. No timeout or threshold was increased.
The documentation-only sandbox attempt also timed out on its ten LuaJ subprocesses;
the renewed application run includes those same examples successfully.

Renewed project (55664, 533 tests), simulation (41087, 74), browser (83336, 22,
no skips) and complete contracts (82583) gates are terminal **0**. Their per-file
coverage reports have no nonconforming file. Logs use the
`/tmp/npcc-l13-review-{projects,simulation,browser,contracts}-20261007.log` prefix.
Build and package dry-run are also terminal zero. The latter contains 254 entries,
no Java/JAR/class, game configuration, credentials or world database:
`/tmp/npcc-l13-review-package-20261007.json`. No package is published.

The unchanged final executable/fixture/package cohort contains 445 files, SHA-256
`0ba7e34f6aba4f4c2f2a7a448abc26d448b1d3d10c8d1c7f6a1653846e7c6bee`,
using the sorted path/NUL/content-hash recipe below. Documentation prose is outside
this cohort. The read-only reviewer confirms the initial choice finding is fixed
and the new bounded receipt states its actual limits. This is not a full sequential
release gate or whole-lot acceptance.

### Installed physical sequence and loaded-owner matrix, 2026-10-07

Historical checkpoint: this run used the host's default JVM 24. It does not by
itself qualify execution on the selected server's JVM 21. The explicit JVM 21
checkpoint below supersedes it for the bounded installed-engine recipes only.

The public compiler's complete move → arrival wait → door activation → loaded
block-state wait → terminal graph now runs against installed LuaJ/native APIs in
an isolated synthetic scene. This checkpoint changes the earlier physical-movement
gap; it is not whole-lot or live-server acceptance.

`npm run test:sequences:native`, session 59033, terminal **0**, has two recipes,
zero failures and zero skips. Log:
`/tmp/npcc-l13-lifecycle-and-physical-native-20261007-r7.log`.
Blocking coverage measured independently per original source file:

| Source | Lines | Branches |
| --- | ---: | ---: |
| `test/runtime/sequences-native.qualification.mjs` | 286/286 | 27/27 |
| `NativeBoundedWaitFixture.java` | 493/493 | 53/53 |
| `NativeMovementSequenceFixture.java` | 113/113 | 22/22 |

The Node file also has 100% statements/functions. Java reports are
`coverage/sequences-native-java/jacoco.xml` and
`coverage/sequences-movement-java/jacoco.xml`. They instrument original fixtures,
not proprietary engine implementation or emitted Lua. The sequential release
chain already includes this gate; the strict fixture inventory now explicitly
requires the new physical fixture and its independent blocking Java counters.

The movement receipt is the actual queued native `SegmentPathRequest` with
from `(16,16,16)`, to `(19,16,16)`, exact attachment and AI callback. No `-1`
return is treated as proof. The native pathfinder delivers the path, the creature
MOVE FSM selects its target, and `moveToTarget` plus a real Bullet character action
advance the position. No path or post-initialization coordinate is injected.
`isAtBlock` becomes true at frame 24 with origin `(2.6000004,.465,0)`, about
116 ms into this run's frame loop. The first wait receipt records 25 observations.
The activation remains only a request until the real consuming handler runs;
the second receipt records 15 observations and final confirmed navigation.
These are bounded scene measurements, not responsiveness or scheduling budgets.

Seven independent negative controls reject a missing path worker, disabled
physics, removed movement request, fabricated arrival, fabricated door state,
removed activation and a falsified inspection observation count. All use the
same physical/queue/receipt assertions. The initial attempt reached/opened the
door but failed on an uninitialized fixture credit balance; that setup was fixed
without changing the expected balance. Later failed coverage gates retained their
failures; the missing observation-counter failure path was explicitly exercised,
with no exclusion or threshold/oracle relaxation.

The loaded-owner matrix tests player/body replacement with equal numeric IDs,
body/affinity deletion flags, cleared/changed/replaced/unregistered affinity,
sector removal and affinity acquisition after nil-affinity registration. It
checks no later observation, exact callback drain, cancellation receipt,
suppressed navigation and unchanged progression. Removing either the attachment
registration guard or sector-existence guard is independently rejected. Three
private-field-type admission controls return failure before registration/effects.
Permanent flags/membership are synthetic inputs, not complete unload/delete flows.

Limits remain explicit: no-gravity movement in a synthetic scene; no ground/contact
or grouped-door collision, live sockets/full server scheduling, actual disconnect,
unload or restart workflow, reflection-permission denial, live open/close retention
or independent frozen whole-lot review. The existing original toll bootstrap fills
unrelated legacy catalog entries; it does not certify an unmodified complete game
catalog/world. L13 stays IN_PROGRESS; L14–L16 remain open.

The package dry-run
`/tmp/npcc-l13-lifecycle-physical-package-20261007.json` contains 254 files, with
no Java/JAR/class, game configuration or world data. No commit, deployment,
restart of the active server, push or release occurred during this checkpoint.
Before the documentary inventory update, the native-tested source/test/package
inventory was 445 files with SHA-256
`f7694ebbc3b24079b562bf787a6f2c95a179a17fd94a2ce8776598b6cb9efb96`
using the sorted path/NUL/content-hash format below. Updating the inventory test
requires a new source-cohort receipt; earlier integrated receipts are not silently
promoted to that revision.

### Earlier movement observations and loaded block read checkpoint, 2026-10-07

The current L13 worktree adds `block-active` as a closed literal-int32,
boolean-valued native read and `npc_cond_block_active` as an independent editor
expression. Native/IR/fluent/display, registry/runtime admission, canonical Lua
import and simulation consumers share that contract. The registry has 101 entries:
97 untouched historical classifications and four separately declared development
additions. A missing target raises, never means inactive. The read observes current
coordinates, not the identity of a replaced block or a durable activation receipt.

`observe-position` and the six-language Test controls provide explicit fake
position/attachment observations. Active waits pin the exact loaded attachment;
replacement/removal cancels without navigating another owner. Invalid entry
ownership takes the cancellation route before queuing. The movement/arrival/door
corpus asserts no automatic movement/activation, interval/deadline precedence,
two actors, cancellation, unavailable positions, atomic input refusal and recorded
replay. These observations do not acknowledge or drain pending requests.

Bounded current receipts, all terminal zero:

| Gate | Measured scope |
| --- | --- |
| Application, session 41173 | 1,889 tests; 221 required files; 48,011/48,011 lines and 14,209/14,209 branches, all four metrics per-file 100% |
| Simulation final, session 57881 | 74 tests; 26 required files; 3,765/3,765 lines and 1,717/1,717 branches, all four metrics per-file 100% |
| Offline browser, session 19529 | 22/22, no skips; nine driver files, 1,454 lines/221 branches, per-file 100% |
| Node contracts, session 48888 | 16 required files, 1,642 lines/690 branches, per-file 100% |
| Source correspondence, session 75444 | 101/101 registered definitions, exact fields/sockets and bidirectional current index |
| Build/documentation, sessions 83032/24306 | Local library/HTML build; 31 executable-documentation checks |
| Installed block read/services final, session 80999 | Five native recipes; complete original Node driver 488 lines/90 branches and existing toll Java fixture 84 lines/6 branches, per-file 100% |

The installed recipe evaluates the **publicly generated read** against actual
AI NPC/body/affinity, `SegmentPiece`, catalog metadata and activation queues.
It observes false before and after enqueue, true only after the native consumer,
independent states for two structures and false after later deactivation. It also
rejects missing/wrong NPC, missing body, null/non-structure affinity, missing
buffer and unloaded block without changing the real door state. Two deliberate
mutations fabricate active=true or turn a missing target into false; both are
rejected by their independent assertions. Existing native save/reopen and
missing-writer controls remain in that same gate. This does **not** exercise the
complete movement/arrival/door graph or qualify physical pathfinding/live ticks.

Logs are `/tmp/npcc-l13-block-observation-{runtime,simulation-final,browser,contracts,docs,source-contracts,services-native-final}-20261007.log`.
The first simulation coverage gate intentionally failed on two unexercised
unavailable-block branches; their independent assertions were added without an
exclusion or reduced threshold. The final gate above passes those paths.
The package dry-run `/tmp/npcc-l13-block-observation-package-20261007.json` lists
254 files and no game Java/JAR/class/world data. No archive/publication occurred.
Current source/test/package inventory: 444 files, SHA-256
`12b4cf366aa19ed63f32954c6c956241bf914bd2c8e59374a57285512548e569`
under sorted `path + NUL + SHA256(bytes)` rows joined with LF and no final LF.
Documentation is outside that inventory. Prior source hashes remain historical,
not qualifications of this new reader. L13 physical movement and live lifecycle,
independent whole-lot review, L14 performance, L15 packaging and L16 integrated
release acceptance remain open. No commit, push, release or deployment occurred.

### Compiler-backed wait checkpoint, 2026-10-07 (historical before replay/resource correction)

The public fluent/IR/Blockly compiler now installs the original neutral hook
on actual factory-created states after construction. Its `-1` pending edge is
compiler-owned, while authored models and editor sockets keep exactly four
terminal routes. Generated helpers are emitted once. Wait/predicate/timing and
native construction spans retain business/block provenance. Strict inverse import
checks complete guards, binder ownership/order, pending identity and terminal
routes before removing the internal edge. Missing/altered runtime helpers are
refused without evaluating Lua. Real Blockly/project round trips preserve wait
metadata and business IDs; module thresholds and multiple wait owners are tested.

Eleven focused integration cases pass. The renewed native gate
`/tmp/npcc-l13-compiler-native-20261007-r20.log`, session 91314, terminates at zero:
128/128 driver lines, 10/10 branches, 330/330 original fixture lines and 20/20
branches. It evaluates public compiler output with the actual native
Compilable/SimpleBindings/factory/FSM path, including both Void startup states,
two constructed instances, authored markings and non-default progression at entry
and completion. An independent mutation removing only compiler installation
reproduces `NONE` and is rejected. No source/JAR/class from the game is distributed.

Earlier r17/r18 fixture-startup failures and r4 application coverage refusal are
not PASS receipts. Current complete application/project/browser gates must be
read at terminal state and matched to the final source. Live lifecycle,
ABI/access/classloading failure cases, GC/retention, movement/arrival/door,
independent whole-lot review and integrated release qualification remain open.
Neither this checkpoint nor an exportable working-tree implementation closes
L13–L16 or authorizes a deployment/release.

Renewed bounded receipts, all terminal zero:

| Gate | Exact scope |
| --- | --- |
| Application r6, session 67145 | 1,881 tests; 220 required files; 47,799 lines / 14,148 branches, per-file 100% |
| Projects final, session 45714 | 533 tests; 66 files; 12,613 lines / 5,556 branches, per-file 100% |
| Authoring, session 60429 | 73 tests; 27 files; 3,889 lines / 1,914 branches, per-file 100% |
| Simulation, session 39758 | 69 tests; 25 files; 3,527 lines / 1,642 branches, per-file 100% |
| Offline browser, session 69513 | 22/22, zero skips; nine driver files; 1,454 lines / 220 branches, per-file 100% |
| Contracts, session 49530 | 16 files; 1,631 lines / 688 branches, per-file 100%; bidirectional registry 100/100 |
| Build / documentation | Library plus local HTML build exit 0; 31 executable-documentation checks |
| Package dry-run | 252 entries; no game Java source/JAR/class/world data; no archive published |

Logs are `/tmp/npcc-l13-compiler-runtime-20261007-r6.log`,
`/tmp/npcc-l13-compiler-{projects-final,authoring,simulation,browser,contracts-final}-20261007.log`
and `/tmp/npcc-l13-compiler-build-final-20261007.log`. All four required per-file
coverage metrics pass where measured. The preceding r5 still records one
uncovered importer branch; its new counter-test removes both guard and routes,
not an exclusion or altered oracle. Contract verification now also rejects
promotion of the legacy profile, missing compiler evidence and live-qualified
claims; `runtimePass: false` remains explicit.

Source/test fingerprint at that checkpoint (442 files, sorted path/NUL/hash recipe,
LF joins without final LF) is
`085474e607621fb788b412f2430e8430cc1fc29bf38b1aee3d4d1f09f370973a`.
These focused/stage receipts are not a whole sequential release gate. Retired
callback replay was still a hypothesis at that checkpoint; the current section
above records its independent FIFO reproduction and correction.
Final unchanged native confirmation is
`/tmp/npcc-l13-compiler-native-final-20261007-r21.log`, session 61608, terminal 0:
330/330 Java lines, 20/20 branches and 128/128 driver lines, 10/10 branches.
The final 31-case documentation check also terminates at zero. No live test
handle is left for this bounded checkpoint.

### Previous transversal model and neutral-entry checkpoint, 2026-10-07 (historical)

The working tree now carries bounded wait declarations through shared IR/input,
fluent/visual adapters, closed validation, durable projects, registry/requirements,
Blockly's explicit legacy/bounded profiles, six-language labels and deterministic
FIFO simulation. Four terminal routes are mandatory. Unknown/mismatched/altered
declarations fail closed; raw custom Lua cannot become a typed polling predicate.
The new Test controls distinguish polling, explicit cancellation, notification
and detachment; clock advancement alone executes no callback.

The ordinary engine entry/follow-up overwrites are now independently reproduced.
The original `NativeWaitEntry.ts` adapter avoids them with an in-memory hook
subclass using only installed ByteBuddy/LuaJava. Exact native onEnter still owns
each fresh generation. No Java source or JAR is copied, compiled into the product
or added as a distribution dependency. Completion bypasses the native follow-up
wrapper inside the owned boolean callback. The handler uses an instance field,
weak state reference and a WRAPPER classloader, not global instrumentation.
GC/classloader retention is still unqualified, not inferred from that structure.

| Current bounded receipt | Result and scope |
| --- | --- |
| `/tmp/npcc-l13-projects-coverage-20261007.log`, session 52988 | Terminal 0; 533 tests, per-file 100% lines/branches; 12,613 lines/5,556 branches |
| `/tmp/npcc-l13-authoring-coverage-20261007.log`, session 11657 | Terminal 0; 73 tests, per-file 100% lines/branches; 3,889 lines/1,914 branches |
| `/tmp/npcc-l13-simulation-coverage-20261007-r3.log`, session 98668 | Terminal 0; 69 tests, per-file 100% lines/branches; 3,527 lines/1,642 branches |
| `/tmp/npcc-l13-sequences-native-20261007-r16.log`, session 67528 | Terminal 0; driver 110/110 lines, 8/8 branches; original Java fixture 296/296 lines, 18/18 branches |
| `/tmp/npcc-l13-runtime-coverage-20261007-r3.log`, session 50935 | Terminal 0; 1,878 tests, 220 required files at 100% lines/branches; 47,592 lines/14,049 branches, including new wait declarations/adapter generator |
| `/tmp/npcc-l13-neutral-entry-build-20261007.log`, session 26789 | Terminal 0; TypeScript and generated local browser UI |

The installed fixture verifies non-default progression at entry, changes while
waiting, native factory-created states, fresh reentry, two actors, integer/boolean
separation, error/timeout/cancellation, FIFO isolation and distinct completion/
navigation evidence. Mutations disabling stale cleanup or neutral entry dispatch
are independently rejected; neither is counted as successful feature execution.
The actual JVM is OpenJDK 24.0.2. ByteBuddy 1.9.10's InvocationHandlerAdapter
assumes one declared interface method and fails here; explicit MethodCall dispatch
was executed successfully instead. No guessed source API or added library hides
that compatibility difference.

Application coverage initially refused four changed files after 1,874 passing
tests; the first rerun had only one missing diagnostic branch. Additional
assertions cover mismatched attachments, unattached waits, whole-object and nested
persistence errors, absent routes, all four fallback messages and invalid profiles/
timing. The renewed complete application gate then terminated at zero on this
application scope. The native driver/fixture were extended while it ran; their
separate newer terminal-zero receipt above is not a frozen whole-cohort release
run. No global release PASS is reconstructed from these bounded receipts.

Native export still reports `UNQUALIFIED_WAIT_ENTRY_STATE`: production compiler
installation/target admission is not yet wired to the tested neutral protocol.
Lossless Lua-backed Blockly projection/source maps, ABI/access/classloading
failure, actual disconnect/unload/restart/resource workflows, physical movement/
arrival/door and frozen integrated qualification remain required. The optional
bridge contract is documented as DEFERRED_OPTIONAL, without an implemented
endpoint, scheduler or guessed inventory event. L13–L16 are not closed; no commit,
push, deployment or release was made for this checkpoint.

### Historical kernel/queue checkpoint, 2026-10-07 — not whole-lot closure

The principal developer has added `DialogueWaits.ts`, `BoundedWait.ts`,
`dialogue-waits.test.ts`, the original `NativeBoundedWaitFixture.java` and
`sequences-native.qualification.mjs`; no game Java source was copied or compiled.
The new native gate is required by `test:qualification`, and the complete owned
Java inventory test includes its separate blocking JaCoCo gate.

Latest receipts: `/tmp/npcc-l13-core-qualified-20261007-r5.log` (session 96002)
and `/tmp/npcc-l13-generations-qualified-20261007-r9.log` (session 16217), both
terminal 0; docs/examples `/tmp/npcc-l13-docs-qualified-20261007.log`
(session 72071), terminal 0, 31 tests. Kernel/assertions/runtime-generator scopes
have per-file 100% lines/branches. Native driver: 90/90 lines, 8/8 branches;
original Java fixture: 220/220 lines, 10/10 branches. Reports live under
`coverage/sequences-core`, `coverage/sequences-native` and
`coverage/sequences-native-java`. This is not whole-cohort/G5/live qualification
or a claim about instrumented emitted-Lua/game-source coverage.

Actual FSM entry/updateOnActive now verifies generation-bound FIFO callbacks,
interval/two-actor isolation, A→B and same-State reentry, protected owner errors,
four outcomes, retained route-failure evidence, inert replay and 64-pending/
32-receipt bounds. Manager notification-only close still permits completion;
detachment stops manager ticking and a later stale callback is suppressed.
Deletion/health/registered-body guards and the actual nanoTime callback are
tested with synthetic context, not a live logout, unload or restart workflow.

The exact conversation/AI link is not publicly readable. The adapter declares
read-only private manager/conversation field dependencies, type-checked and
fail-closed. It also needs pinned private queue access to remove only its exact
owned head: native follow-up handling writes conversation state before the Lua
guard. The same-NPC replacement test preserves `replacement-progress`, and a
mutation removing only that cleanup is rejected by the independent state oracle.
No observer replacement or arbitrary queue clearing is used. LuaJ selected the
wrong `remove` overload in an earlier attempt; the actual size oracle caught it,
and the qualified adapter uses `removeElements(0,1)` with acknowledgement.

IR/input/fluent/registry/Blockly/import/projects/CLI/requirements/source maps and
simulator wiring remain undelivered. Affinity/ABI/permission cases, physical
movement/arrival/door, real lifecycle/resource workflows and normal owned-hook
start/end state effects also remain to qualify. Generic wait/delayed export is
still blocked. These are pending worktree changes after L12 HEAD `2f540b4`, not
a commit, push, deployment, version bump or L13–L16 acceptance.

### Earlier private investigation (historical)

The whole-lot consumer/lifecycle contract is now prepared in `SEQUENCES.md`.
A further original private prototype ended at terminal 0 in
`/tmp/npcc-l13-installed-sequence-b7lXilaJ/bounded-wait-counterexamples.log`
(session 67899), through actual `DialogTextState.onEnter`, installed delayed
hooks and a real FSM. Controlled-clock cases exercise interval boundaries,
duplicate registration, two actors, exact deadline precedence, throwing and
non-boolean observations, backward clock, explicit cancellation and stale
callbacks after manager removal. The clock binding itself uses the installed
`System.nanoTime`; controlled timing assertions do not qualify server scheduling.
Weak AI keys plus weak state/player/partner references are structurally asserted,
not a garbage-collection or retained-resource acceptance.

**The prototype is not production-ready.** Independent read-only inspection
identified three new counterexamples, then root reproduced them against the
installed queue/FSM in that same log: an AI-only registry strands a second wait
entered before the old job polls; same-State reentry adopts an old invocation;
an unprotected owner read throws and retains the FIFO head. Their
`COUNTEREXAMPLE_*` markers establish failures of the prototype, not feature PASS.
The implementation must bind generation tokens to individual native callbacks,
remove only the completing token, protect ownership/clock as well as observation,
and preserve a terminal receipt when navigation fails. The written contract was
corrected accordingly. Generic wait/delayed export remains blocked; no production
runtime capability, mandatory fixture coverage, live lifecycle or L13 closure
is claimed.

Installed API/source review rejects a network-observer wrapper as a general
close adapter: no public observer getter/CAS, outgoing-buffer callbacks do not
cover every lifecycle event, and end notifications lack invocation generations.
No observer is replaced. Movement `-1` is only a method return; it can occur
without a path submission on an invalid partner/affinity, so the movement/arrival
scenario requires separate preflight and submission evidence.

An original temporary API-only probe against the installed binaries completed
with terminal 0 in `/tmp/npcc-l13-installed-sequence-b7lXilaJ/probe.log` and
`probe-resume-initialized.log`. It reuses only owned bootstrap fixtures, never
compiles or copies game Java source, and changes no repository executable file,
game world or deployment. This is investigation, not an integrated fixture's
coverage receipt or a delivered native sequence capability.

Observed installed behavior:

- Two delayed jobs on one AI are FIFO; a false head prevents evaluating the
  second. After the first becomes true, only that first job executes/removes on
  that tick; the second waits for another tick. Another AI's queue is independent.
- A condition returning a number rather than boolean throws. A condition raising
  a Lua error also throws; in either case the head remains queued.
- A follow-up raising a Lua error or returning boolean instead of integer is
  caught by the installed hook. Its queue entry is nevertheless removed. Queue
  disappearance therefore does not establish successful effect execution.
- A normal integer follow-up does not itself issue `DIALOG_HOOK`. Explicitly
  issuing a declared transition from a follow-up **does** move a real
  `DialogStateMachine` from the waiting to the completed `DialogTextState`, using
  the real program/FSM and native PlayerState; the next machine update enters the
  completed state. No transition recorder substitutes for this last assertion.
- A subsequent original lifecycle probe completed at terminal 0 in
  `/tmp/npcc-l13-installed-sequence-b7lXilaJ/probe-lifecycle-ready.log`. The real
  `PlayerConversationManager.cancelCurrentConversationOnServer` enqueues one
  native end notification but retains partner ownership and the pending AI job.
  Its next real manager tick still executes that follow-up. Calling the real
  `removeConversation` detaches the conversation and prevents the next manager
  tick from executing another queued job; the old AI's queue itself is not
  explicitly cleared. The outgoing buffer is observed, not transmitted. The
  probe holds the already-displayed state equal to the actual FSM state, so it
  does not qualify native text rendering, translation startup or client closure.

The first resume probe failed because it reused an Unsafe-allocated player in a
real logging path; the next failed a missing element-category bootstrap. These
are fixture initialization failures, not successful navigation evidence. The
terminal initialized probe constructs the real player/catalog context and keeps
those earlier failed logs. It has no physical conversation partner and does not
prove lifecycle cleanup, pathfinding, timing bounds or live navigation.

Consequences for the whole L13 implementation: retain one typed contract for
action results versus boolean observations, interval/deadline, invocation owner
and success/timeout/failure/cancel outcomes across IR/project/Blockly/import/CLI,
native emission, simulator and package capabilities. Capture condition/follow-up
failures explicitly instead of trusting queue removal. Qualify an explicit
completion transition, including owner/state identity and complete declared
edges, before enabling native export. Source inspection also shows `State.equals`
compares classes, not object identity: owner-state checks must use Java identity,
as the L12 oracles do. Existing generic waits remain blocked until qualified.
Native restart continuation/durable background events remain unproven; the
optional bridge needs actual lifecycle/threading/permission evidence in L15-B.
Native end-notification and script-requested cancellation must remain distinct
in the authoring/runtime/simulator contracts. Do not infer automatic cancellation
from a native goodbye notification, or silently wrap/replace network observers
to manufacture an unqualified close event. A close-cancelling profile cannot be
advertised before such a surface is actually verified.
L14 measurements must count evaluation rate, FIFO depth and retained jobs before
optimization. None of L13–L16 is marked complete by these probes.

## Historical L12 installed service reuse — 2026-10-04 native-effect checkpoint

Principal-developer implementation on `Update3.0.0` after unchanged L11 HEAD
`862bc9e901fda3183fe0a8862ade07365418a15d`. This is concrete progress beyond the
simulated matrix below, **not** complete L12, physical toll, live-game, G5 or
release acceptance. No code commit, push, tag or active-world change occurred.

`test/runtime/services-native.qualification.mjs` constructs an actual project
with one versioned definition per family and two pinned instances, distinct
NPC/dialogue/node IDs and deliberately equal display labels. Four native hook
descriptors per family are independently checked, with all declared routes to
non-self destinations. Java identity is checked through `IdentityHashMap`, not
LuaJ userdata equality. Each script receives its own environment and bindings;
compiler hooks are neither renamed nor replaced by the last loaded script.

Executed cases use the installed graph's `State:onEnter` and recorded native
`DIALOG_HOOK` result, not a test-chosen transition:

- Merchant: real credits, inventory arithmetic, player file saves and file
  HSQLDB; prices 25/40 give exact saved balances, two instance stocks are separate
  but shared by players, four player/offer cooldown rows, callbacks replay without
  effects, empty stock stays empty after reopen. A generated price mutation
  40→25 in a separate fresh database must fail the saved 35/observed 50 oracle.
- Recruitment: two original synthetic `AICharacter`/`AICharacterPlayer` pairs
  with distinct UIDs, native conversation partners and native outgoing network
  queue observers. No `hireConverationPartner` or `PlayerAiManager` override.
  Installed code mutates exact crossed Alice/Bob rosters; wrong faction returns
  -3, repeated hire and a full roster with an absent candidate return -2 without
  insertion. Credits/inventory stay unchanged. Native player tags restore exact
  rosters after deliberate in-memory clearing. Creature spawn/persistence and
  outgoing packet delivery are not exercised.
- Delivery/reward: two authorized NPC definitions cross Alice A→B and Bob B→A.
  One player's confirmed receipt cannot repeat an effect through another NPC or
  change the other player's inventory/balance/occurrence. File HSQLDB reopen and
  player checkpoints preserve receipts/occurrence IDs. Both families complete
  Alice's old occurrence, start a fresh one and prove the old committed callback
  leaves its delivery stage/economy intact; a fresh invalid action refuses.

All generated input and output stays in owned fresh temporary directories; only
installed binary APIs/libraries are read. No Java source was added or copied.
Inventory capacity/notification remain the explicit existing economy-fixture
boundaries. Merchant/campaign cases use compiled NPC definitions, not registered
physical creatures. The toll case proves graph construction/routing only: no
activatable voxel, native request processing or segment save/reload yet.

Evidence: `/tmp/npcc-l12-services-native-symmetric.log`, terminal 0, four tests,
zero skipped/cancelled, all driver metrics 100% per file. The gate is mandatory
in `test:qualification`; `test/documentation.test.ts` checks that wiring and the
unchanged blocking threshold. Its focused run passes 30 cases. The source/fixture
cohort is 431 files, SHA-256
`d0eaf9ee7c0369a095c5288cd12a62151c14f26ecc4b04609ad54a463a7783e4`
with the path/NUL/file-SHA256/LF convention below. Whole sequential qualification
has not yet completed for this cohort. The exact sequential command is now
running in `/tmp/npcc-l12-services-qualification-frozen.log`; its native observer
confirmed the live process while the applicative-runtime phase was progressing.
Earlier live-runner unit/security/build stages completed, and the rebuilt source
cohort retained the same fingerprint. No downstream result or full PASS is
inferred before the corresponding terminal/footer evidence.

The reused independent read-only reviewer executed the preceding four-case
driver personally: terminal 0 and all per-file metrics 100%, no blocking finding
in the bounded four-family effect/graph scope. The reviewer then reread the exact
symmetric delivery/reward change and terminal receipt, and explicitly closed the
delivery reserve and price-mutant isolation/oracle check. Approval remains bounded
to those graph/four-family effects, not toll, live, L12 global or G5.
The first graph run failed an invalid LuaJ userdata-identity oracle; the first
recruitment run failed missing native network-buffer observers. Both remain
failed attempts, superseded by actual API initialization/identity assertions,
not disabled engine assertions or stubbed effects. The initial broad price-mutant
failure check was replaced with a fresh database and the exact balance mismatch.

Remaining native L12 closure: a physical toll fixture with distinct affinity
structures, actual queue/observation/segment persistence and the whole integrated
qualification/review. L13–L16 and same-revision live/release acceptance remain
open. These results do not certify the game implementation's own coverage.

## L12 inactive services and executed reuse matrix — bounded development acceptance

Principal-developer work on `Update3.0.0`, after L11 HEAD
`862bc9e901fda3183fe0a8862ade07365418a15d`; no L12 commit or release.
This receipt supersedes the earlier unsupported-inactive-authoring limitation,
not the remaining native/live/release gates. User-supplied planning files remain
untouched. The unavailable installed workflow pack was not represented as loaded;
direct development and one reused independent read-only reviewer were used.

Implemented and exercised: all five families retain the former service node ID
as an inert `blockly-draft/v1` row, including derived stock initializers. Closed
reserved metadata comes only from admitted project authority and resolves against
the current pin/owner/scope/family. Blockly bytes cannot invent that reference.
Binding uniqueness, actual block presence/type and existing visual identity
migration are required before capture. A disabled root has `rootNodeRef:null`
and no executable nodes; export refuses it rather than inventing a no-op root.

Disabled composite-action descendants and menu routes are retained as drafts,
not leaked into an active graph. Checked retained-receipt recovery proves the
complete semantic snapshot and bindings, including after cache loss/corruption.
Reactivation compares current canonical terms and restores the central reference;
old fields after a pin/input change fail `SERVICE_AUTHORING_OVERRIDE` until
explicitly corrected. No effects, SQL initialization or world-data migration are
performed during authoring/recovery. Draft-to-instance/campaign inspector links
and actual offline disable/undo/redo/IndexedDB/reload/reactivate events are tested.

The executed simulated reuse matrix covers recruitment, merchant, toll, delivery
and reward claims across two NPC definitions/deployed test identities and two
players. Identical labels do not merge ownership. It asserts independent crew,
instance stocks/prices/cooldowns, NPC-affinity structures and per-player progress.
Central delivery/reward receipts intentionally share player/occurrence/transition
identity across authorized NPCs: recorded success never adds an economic effect.
This is isolated fake-port simulation, **not** a complete native/live matrix.

Independent read-only review of this bounded scope found no blocking defect:
33 current targeted cases passed independently, followed by confirmed terminal
projects 533/533 and all per-file metrics 100%. Approval covers only inert
central-reference preservation/reactivation, not full L12, native economy
acceptance, G5, release or live lifecycle.

Current component evidence:

- Projects: `/tmp/npcc-l12-dormant-projects-complete.log`, exit 0, 533 assertions,
  every required file at 100% instructions/lines/functions/branches, including the
  forged-metadata case. The preceding 526-pass run failed five branch thresholds
  and remains a failure; its omissions were closed by real counter-tests.
- Authoring: `/tmp/npcc-l12-dormant-authoring.log`, exit 0, 73 assertions and all
  required per-file metrics 100%.
- Offline Chromium: `/tmp/npcc-l12-dormant-browser.log`, exit 0, 22 cases,
  zero skipped/cancelled, all nine driver files at 100%.
- Build: `/tmp/npcc-l12-dormant-build-final.log`, exit 0, strict TypeScript and
  browser bundle. Initial type-check failures are superseded, not PASS.
- Installed catalogue/text/trade sequence: terminal 0; catalogue one case,
  texts two cases over six languages, and trade one driver/six isolated modes;
  each driver keeps its per-file 100% gate. Trade log:
  `/tmp/npcc-l12-dormant-trade-native.log`. Catalogue/text outputs were captured
  by the terminal tool, not redirected into that trade-only log.

The source/fixture cohort is 430 files, SHA-256
`4a84fe5d3dd94983c4360398e006761d3d4a8447da031a68408b9e7d73ad84b0`,
using sorted unique tracked/untracked paths under `src`, `ui`, `test`, `runtime`,
`examples` and the three package/TS manifests, then path/NUL/file-SHA256/LF.
The applicative runtime gate `/tmp/npcc-l12-dormant-runtime.log` completed with
terminal 0: 1,856 tests; 214 required files, 46,538 lines, 13,730 branches and
1,259 functions, all metrics 100% per file. Dry package inspection completed
with 242 entries and no `.java`, `.jar`, `.class` or private game artifacts.
These are receipts for this earlier cohort, not later command/test changes.
The whole sequential qualification has not completed for this cohort.

Game/LuaJ fingerprints were reread and remain the values recorded below. No new
Java source was added; installed libraries and source references remain external,
read-only and excluded from the product. No commit, push, tag, version bump,
deployment or active-world mutation occurred. L12 remains open for complete
native template/reuse/scoping evidence and whole-lot acceptance; L13–L16 remain
open for waits/lifecycle, measured performance, offline deployment/rollback and
same-revision final live/release acceptance.

## Historical L12 catalogue and initial central service integration — IN_PROGRESS

Root-owned worktree after L11 commit
`862bc9e901fda3183fe0a8862ade07365418a15d`, on `Update3.0.0`.
This is a bounded development receipt, not complete L12/G5, live gameplay,
independent economy approval, publication or a same-SHA final release campaign.
No L12 commit, main update, tag, hosted-preview update or game-world mutation
has occurred. User-supplied untracked planning files remain untouched.

Implemented: private derived catalogue import/open/search/selection with exact
source and derived-result fingerprints; strict source/installed-consumer XML
runtime type port; all five closed service families with typed literal bindings,
append-only revisions and explicit atomic instance migrations. Exclusive node
service references now resolve through project validation/IR/compilation,
campaign dependencies, native packages and authoring navigation. Actor, exact
instance namespace and central delivery/reward purpose are checked; existing
persistence/result/confirmation guards remain mandatory. Checked visual edits
retain the original reference and pin, not a flattened independent action.
Pending toll choices now carry their owning block's authoring identity.

The independent read-only review reproduced a real P1: disable a service root,
capture it as opaque, then repair it, and the service reference disappeared.
Root now refuses inactive/unrepresentable service capture before opaque
replacement. Real Blockly counter-tests exercise refusal, unchanged project
serialization/reopening, reactivation and retained references; missing roots,
raw/unrepresentable editing and action overrides are also refused. The reviewer
accepts this bounded closure. Disabled-service draft capture remains unsupported
and **open**, not a successful save or full authoring acceptance.

Historical component receipts before the new edit/history/inspector integration
below. The final export-guard application run did **not** pass: it reported 1,733
passing / one failing in `editor-safety.test.mjs`, where an old assertion expected
the saved kiosk's Lua after an uncaptured clear. Its corrected counter-test now
asserts refusal plus unchanged controller authority and explicit view recovery;
all 33 editor-safety tests pass. The current whole-application rerun is separately
recorded below, never inferred from this historical receipt.

| Gate | Result | Required coverage boundary |
| --- | --- | --- |
| `test:coverage:runtime` | 1,733 passing | 214 files; 46,421 lines / 13,661 branches / 1,256 functions, all four metrics 100% per file |
| `test:coverage:projects` | 440 passing | 45 files; 8,962 lines / 3,957 branches / 450 functions, all four metrics 100% per file |
| `test:coverage:authoring` | 48 passing | 18 files; 2,466 lines / 1,220 branches / 117 functions, all four metrics 100% per file |
| `test:coverage:campaigns` | 57 passing | 12 files; 1,956 lines / 901 branches / 100 functions, all four metrics 100% per file |
| `test:runtime:native` | 279 passing, zero pending/failures | 17 TypeScript drivers; 5,172 lines / 611 branches / 94 functions, all four metrics 100% per file; unchanged owned Java fixtures retain their blocking line/branch gates |
| `build` | Exit zero | Strict TypeScript and browser bundle |
| `test:security` | Zero vulnerabilities | Audit threshold remains low |
| `npm pack --dry-run --json` | Exit zero | 230 entries; no `.java`, `.jar` or `.class` artifacts; no publication |

The preceding project guard receipt is
`/tmp/npcc-l12-service-integration-projects-complete.log`; its rebuilt browser
comes from `/tmp/npcc-l12-service-integration-build-complete.log`. A real browser
service counter-test exposed another cross-cutting refusal gap: the visual edit
was rejected, but the export button could still compile the previous business
snapshot while showing changed blocks. UI export now refuses an uncaptured
workspace; the pure controller compiler still reads the unchanged business
authority. Assertions retain that separation, preserve the previous saved
project on refusal and accept an exact visual undo. Invalid/opaque business
diagnostics still take precedence over the visual guard.

The preceding unchanged complete Chromium rerun passes 19 recipes, zero skips, with all
four metrics 100% per driver in
`/tmp/npcc-l12-service-integration-browser-rerun.log`. Its new offline service
recipe imports one merchant module on two NPCs sharing a declared SQL namespace,
asserts distinct instance-prefixed shop keys, refuses a projected-price override
and Lua download, then checks reversal, reload/navigation, retained central
references and dependency-aware native-package download. No native economy is
executed by that browser test.

Two earlier browser receipts are not global PASS: the initial new service test
exposed the stale export behavior; after correction, the service recipe passed
but an existing focused-field/view-recovery recipe reopened the `logic` rather
than `dialogue` tab once. The unchanged isolated view recipe and unchanged full
rerun pass, but that does not establish a cause or a fix for the intermittent
optional authoring-view hint. It remains a recorded qualification risk for L16,
not an assertion waived, timeout extended or silent successful failing run.

Logs: `/tmp/npcc-l12-service-integration-{runtime,projects-qualified,authoring,
campaigns,native,build,security}.log`; dry-run manifest
`/tmp/npcc-l12-service-integration-package.json`. Reports remain in the existing
gate-specific `coverage/` directories. No exclusion or coverage threshold changed.
The type declaration is non-executable; its strict source-consumer fixture
requires `--skipLibCheck false` and tests the actual unchanged XML parser port.

The added installed-runtime `fault=services` recipe constructs independent
delivery and reward graph hooks for native player objects, asserts real inventory,
credit/reputation effects and full-capacity refusal, checks replay isolation and
reopens native checkpoints with HSQLDB. Existing controlled network/clock/world
configuration boundaries remain explicit; no active server/client interaction,
background event capability or private-engine branch percentage is inferred.
The later toll provenance-only visual fix is covered by the fresh application/
project gates; this is not a frozen same-SHA final-native acceptance receipt.

The catalogue's separate read-only installed-config recipe passes on
`0.304.7#20260628_193755`: 1,653 mappings, including 1,501 present, 15 deprecated
and 137 removed entries. It independently joins all actual numeric IDs and checks
source hashes before/after inspection. It neither executes the engine nor copies
XML, assets or proprietary source into the repository. The independently captured
derived-resource digest also refuses forged IDs/promoted availability after a
saved catalogue is rewritten. The receipt is
`/tmp/npcc-l12-catalog-runtime-port-native.log`; parser pilot metrics are 100%.

Earlier failed receipts remain failures: initial missing-module TDD runs, the
upstream strict XML declaration errors, incomplete paid-confirmation fixture,
service-reference loss and unsupported visual root/shared graph shapes. The
corrected fixtures use the existing explicit greeting/effect/result form; strict
semantic bijection and unsupported-shape refusals are not waived. Valid malformed
service/host-failure paths remain asserted rather than excluded.

### Service editing/version/history integration — preceding bounded receipt

The root developer added typed one-instance input forms, inert recoverable
revision/migration inputs, semantic-diff preview and explicit selected-instance
application. All six interface locales have the full service chrome; authored
IDs/parameters/dialogue text remain untouched. New revisions leave old pins alone.
Reload preserves migration input, never approval. The current Chromium recipe
edits one merchant's local price, publishes a new input signature, reviews and
migrates only that merchant, then reloads and exports its native dependency package;
the other merchant remains on its original version/price and the central node
reference is retained. It does not execute native commerce or change the game world.

Whole-project/session/controller edits now reject published rule/version rewrites,
unreviewed pins and owner/address reassignment. Independent read-only review
reproduced two P1s: deleting an instance then recreating its ID for another owner,
and a real cacheless saved-history restore that changed Blockly before rejecting
the projected authority. Root corrected both in the same integration: retain
retired instance IDs; prevalidate the recorded source and checked projection before
replacement. Project rules/opaque data are unchanged, existing original/migration
records remain exact prefixes, and only view receipts/presentation may be added.
The review accepts these bounded corrections, not all L12/native economy.

Terminal gates at that preceding checkpoint, unchanged blocking thresholds/exclusions:

| Gate | Result | Per-file coverage |
| --- | --- | --- |
| `test:coverage:projects` | 449 passing | 47 files, 9,367 lines / 4,132 branches / 486 functions; all four metrics 100% |
| `test:coverage:authoring` | 58 passing | 21 files, 3,063 lines / 1,487 branches / 148 functions; all four metrics 100% |
| `test:browser` | 19 passing, zero skips/failures | Seven drivers, 1,191 lines / 181 branches / 30 functions; all four metrics 100% |
| `build` | Exit zero | Strict TypeScript and rebuilt browser |
| `test:coverage:runtime` | 1,753 passing, zero failures | 214 files, 46,426 lines / 13,661 branches / 1,256 functions; all four metrics 100% |
| `test:coverage:campaigns` | 57 passing | 12 files, 1,956 lines / 901 branches / 100 functions; all four metrics 100% |
| `test:coverage:campaign-runtime` | 57 passing | 12 files, 1,922 lines / 638 branches / 109 functions; all four metrics 100% |
| `test:coverage:simulation` | 64 passing | 23 files, 3,215 lines / 1,525 branches / 164 functions; all four metrics 100% |
| `test:security` | Exit zero, zero vulnerabilities | Unchanged low audit threshold |
| `npm pack --dry-run --json` | Exit zero | 232 entries; no `.java`, `.jar`, `.class`, `.properties` or `BlockConfig.xml`; no publication |

Receipts: `/tmp/npcc-l12-service-workflow-{projects-rerun,authoring-rerun,
browser,build,runtime,security,campaigns,campaign-runtime,simulation}.log`; manifest
`/tmp/npcc-l12-service-workflow-package.json`. The application/security/package
chain and consumer reruns are terminal with exit zero. The old global startup
failure is now closed by the full 1,753-test receipt, not only an isolated run.
The resulting source/fixture cohort contains 401 files with SHA-256
`9661a7fbc16621189a69c9eabe910b644712dff37588bc79d04f8fb3654cb687`:
sorted unique `git ls-files --cached --others --exclude-standard` paths under
`src`, `ui`, `test`, `runtime`, `examples`, plus `package.json`,
`package-lock.json` and `tsconfig.json`; hash each file, then hash
`path + NUL + file-SHA256 + LF`. Prose-only documentation is outside that cohort.
Earlier failed TDD/coverage receipts remain
failures; no expected native result, skip or coverage threshold was relaxed.
The historical optional view-recovery intermittence remains a qualification risk
despite this full browser pass; no causal fix for that separate issue is claimed.
The 279-case installed-runtime receipt above predates the new edit/history guard,
not a frozen final release receipt. No commit/publication/hosted deployment occurred.

Outstanding at that checkpoint: inactive service draft representation;
service/template creation/attachment and full executable reuse/scoping matrix; structured offers with
conditions, stock initialization, cooldown/scope and failure consequences;
catalogue UI/private-resource persistence and remaining modded-format admission;
dialogue text/placeholder contracts, locale validation/export and versioned
executable localized samples; final independent economy/native acceptance.
L13 sequences, L14 measurements/scale, mandatory L15-A offline distribution and
L16 live two-player/migration/rollback/release qualification remain open. The
optional connector is a separately gated track, not a native-release dependency.

### Initial service creation/attachment — preceding worktree qualification

Root implemented the closed `appendProjectService` and `attachProjectService`
commands, integrated six-locale recoverable forms, and added core/DOM/browser
counter-tests. All five service families are checked through project admission,
compilation, strict visual projection and dependency-aware packages. IDs are
reserved against live/retired identities, typed parameters and every result text
are explicit, and the selected menu/dialogue/namespace is never inferred.
Missing persistence features require explicit consent; no stock initialization,
engine operation or world/database migration occurs during creation.

Non-root choice owners now record their explicit menu shape at attachment time,
not implicitly during the inverse projection. Paid activation has an optional
result-1 statement port so that success and already-active text remain distinct;
old workspaces retain their existing fallback. Pending tolls still require exactly
one explicit confirmation choice. Admitted HSQLDB declarations compare in the
existing decoder's canonical order; differing features, schemas and scopes still
refuse, while future/invalid declarations stay exact. Shared effectful graphs that
cannot preserve identity remain read-only; the counter-test asserts unchanged
business references and successful core compilation, not a flattened editable view.
The persistence toolbox, table labels and four persistence tooltips name HSQLDB
in all six interface locales. Historical `npc_sqlite_*` serialization IDs remain
unchanged; no SQLite runtime/provider was introduced.

The real-browser recipe publishes a recruitment service and toll, attaches them
to different NPCs, preserves two existing merchant instances and selection, checks
the separate toll result port, reloads pins and exports the selected dependency
closure. It executes no native economy. The original browser failures remain
failed receipts: undeclared non-root menu shape; semantic cache comparison of
HSQLDB feature order; an incorrect `id` instead of `moduleRef` manifest assertion;
and a field recipe observing its clean previous model before blur reached Blockly.
The field recipe now acknowledges the actual field and then the captured project;
its expected dialogue text/native result assertions are unchanged. A partially
rebuilt locale dictionary also failed the full-tooltip recipe; all six dictionaries
were completed and the browser rebuilt before the later pass.

Independent read-only review accepted the bounded core/native-branch/projection
contracts and found P2 recoverability loss after declined application: displayed
form values remained, but stored metadata had already been cleared. Root restored
the full form in the same guarded staged candidate after false/throwing apply.
New tests exercise export, reconstruction and explicit ordinary draft application,
preserving the already-allocated instance/module rather than creating another.
Success still consumes only its submitted form. This is not whole-L12 approval.
The reviewer then reproduced a pending-Apply race: restoring through a mutable
form stamp overwrote a newer name. Root now captures the submitted candidate's
stamp, passes it to Apply, and verifies that exact stamp plus the mounted form
before restoration. A deferred real-component counter-test asserts unchanged
complete serialization, stamp, newer visible/saved name and controller. The
independent reviewer accepts this bounded correction, not whole-lot qualification.

Verified component receipts for that preceding creation cohort:

| Gate | Terminal result | Per-file coverage |
| --- | --- | --- |
| `test:coverage:projects` | 459 passing | 49 files; 9,743 lines / 4,329 branches / 509 functions, all four metrics 100% |
| `test:coverage:authoring` | 65 passing | 24 files; 3,469 lines / 1,678 branches / 169 functions, all four metrics 100% |
| `test:browser` | 19 passing, no skips/failures | Seven drivers; 1,241 lines / 199 branches / 31 functions, all four metrics 100% |
| `test:coverage:campaigns` | 57 passing | All four metrics 100% per file |
| `test:coverage:campaign-runtime` | 57 passing | All four metrics 100% per file |
| `test:coverage:simulation` | 64 passing | All four metrics 100% per file |
| `build` | Exit zero | Strict TypeScript and latest rebuilt browser |
| `test:coverage:runtime` | 1,771 passing, zero failures | 214 files; 46,450 lines / 13,667 branches / 1,256 functions, all four metrics 100% |
| `test:security` | Exit zero, zero vulnerabilities | Unchanged low audit threshold |
| `test:live:unit` | 35 passing | All four metrics 100% per driver; not an active-server recipe |
| `test:contracts:all` | Exit zero | Source/registry checks, seven JS cases with per-file 100%, Bash 159/159 executable lines and 28/28 branches (172/172 physical lines) |
| `npm pack --dry-run --json` | Exit zero | 234 entries; no `.java`, `.jar`, `.class`, `.properties` or `BlockConfig.xml`; no publication |
| `test:runtime:native` | 279 passing, zero pending/failures | 17 TypeScript drivers; 5,172 lines / 611 branches / 94 functions, all four metrics 100%; seven owned Java fixtures retain blocking 100% lines/branches |
| `test:catalog:native` | One passing, zero skips/failures | One driver; 44 lines / 16 branches / two functions, all four metrics 100%; installed configuration read-only |

Logs: `/tmp/npcc-l12-creation-{projects-complete,authoring-stale,
browser-stale,campaigns,campaign-runtime,simulation,build-stale,security,
live-runner,contracts}.log`.
The preceding whole-application run has 1,769 passing assertions but exits one:
the paid-result import refusal branch lacked coverage. It is **not** global PASS.
New source-only counter-examples remove result 2 or substitute -3 for -2 and
adjust their compiler guard consistently; both must still refuse with
`UNSUPPORTED_PAID_ACTIVATION_RESULTS`. The parser/invariant is unchanged.
The subsequent whole-application run is terminal with exit zero and all required
per-file metrics 100% in `/tmp/npcc-l12-creation-runtime-complete.log`.
The inspected dry-run manifest is `/tmp/npcc-l12-creation-package-final.json`.
The complete installed-native/catalogue chain is terminal with exit zero in
`/tmp/npcc-l12-creation-{native-qualified,catalog-qualified}.log`.
`coverage/hooks-native-results.json` records 279 passes, no failures/pending;
the seven owned Java fixtures each pass their blocking line/branch checks
(549 executable lines and 110 branches in total). No StarMade/private-engine
source coverage percentage is inferred. The read-only installed catalogue still
matches `0.304.7#20260628_193755`: 1,653 entries, 1,501 present, 15 deprecated and
137 removed, with the exact unchanged configuration hashes recorded in its log.
These are isolated native/library boundaries, not active-server/two-client or
the complete newly created five-template acceptance matrix. Examples/native
simulation retain their preceding receipts; no fresh final sequential
`test:qualification` or L16 release acceptance is claimed by this checkpoint.
The preceding 401-file cohort is
historical, not the current creation worktree or a final same-SHA release receipt.
That preceding source/fixture cohort contains 406 files with SHA-256
`755990a4b8d14429eb17e1dd50ff4d5a6652c314f8d2c00dbe7f70af05331da8`,
using the same sorted-path/file-digest procedure documented above. Documentation
and screenshots are outside that cohort. This is a bounded development cohort,
not L16 same-SHA live-game/release acceptance.
No coverage exclusion, blocking threshold or expected native result was relaxed.
The optional-view recovery risk recorded above remains separate and open.

Still required at that checkpoint for L12: inactive service draft representation; complete executable
template/reuse/scoping matrix; structured trade conditions, stock initialization,
cooldown/scope and failure consequences; catalogue UI/private resource persistence
and remaining modded-format qualification; dialogue placeholder/locale contracts
and versioned executable localized samples; final independent economy/native
acceptance. L13–L16 and the separately gated optional connector are unchanged.
No L12 commit, push, release, hosted-preview update or active-world mutation occurred.

### Private catalogue UI and resource-backed backup integration — bounded qualification

The root developer implemented the catalogue panel with explicit local source
files/build/identities, inert name/key/exact-ID search, availability/shop filtering
and a read-only verified selected ID. Engine mismatches are visible and refuse
selection; target changes require the separate explicit checkbox. UTF-8 decoding
preserves an XML BOM so provenance hashes bind the actual source bytes. Synthetic
modded-catalogue tests preserve a configured ID of 30001 without treating it as an
installed-game ID. Removed/deprecated/unknown entries remain visible but unusable.
The read-only installed-config control separately verifies real game IDs.

Private derived bodies persist in the separate content-addressed
`starmade-npc-resources-v1` database. It does not upgrade/rewrite the existing
project/history/navigation/recovery stores. SHA-256, sizes, closed records,
base64 transport and aggregate resource admission are verified before writes and
again on reads. Resource bytes and independently captured import fingerprints
commit atomically. A backup stores resource bytes but never grants its catalogue
independent source trust; another browser must reimport the authorized config.

Private-byte export/import requires explicit consent. Complete resource backups
use `.npc-backup.json`; only that suffix admits the larger pre-read envelope
budget. Native packages still exclude resource bytes. Manual replacement
checkpoints include all private bodies and refuse replacement if consent is
denied or bytes are unavailable. Even a failed/untrusted backup's retained-original
export asks for private-byte consent. Async reads, hashes, resource commits and
exports retain immutable project/query stamps; older completions cannot overwrite
a newer draft/query. Source configuration, textures, Java and game-world data are
neither persisted nor modified by this functionality.

The independent read-only review reproduced two real P2s: metadata-only import
could declassify an already private hash; and differently classified aliases of
one hash could race their queued reads/puts in one transaction. Root retains the
local private classification, refuses implicit downgrade on reads/writes, and
prevalidates/aggregates aliases by hash before any request. Contradictory aliases
are refused; consistent aliases have one write. Counter-tests cover both orders,
absent/previously-public hashes, malformed/future records and partial transaction
failure. The focused reviewer accepts those closures, not all L12/native/release.

The initial 19-case catalogue/resource pilot exposed a fixture using unsupported
Italian/Portuguese UI locale names; production dictionaries and their completeness
test now use the existing English/French/German/Spanish/Russian/Japanese set.
The intermediate manual-clear test expected a boolean from an API that returns
void on success; the qualified test asserts actual replacement only after the
complete admitted backup, unchanged business authority on refusal, the exact
private resource bytes and the resulting empty project. No economy assertion,
coverage exclusion or threshold was relaxed.

All relevant renewed development gates are terminal. The final complete project
gate passes **483 cases**, and the complete application gate passes **1,795 cases**.
The rebuilt Chromium campaign passes **20 cases, no skips or failures**; it adds
actual file import, literal mod ID selection, reload, declined/accepted private
export and a fresh-browser backup restore that cannot select an untrusted ID.
The provenance display remains inside the inspector without hiding its hashes.
All six catalogue dictionaries and private-input/export notices are checked.

| Gate | Terminal result | Required coverage |
| --- | --- | --- |
| `test:coverage:projects` | 483 passing | 55 files; 10,692 lines / 4,704 branches / 574 functions; all four metrics 100% per file |
| `test:coverage:runtime` | 1,795 passing | 214 files; 46,452 lines / 13,667 branches / 1,256 functions; all four metrics 100% per file |
| `test:coverage:authoring` | 65 passing | 24 files; 3,469 lines / 1,678 branches / 169 functions; all four metrics 100% per file |
| `test:coverage:simulation` | 64 passing | 23 files; 3,215 lines / 1,525 branches / 164 functions; all four metrics 100% per file |
| `test:browser` | 20 passing, zero skips/failures | Eight drivers; 1,320 lines / 206 branches / 31 functions; all four metrics 100% per file |
| `build` | Exit zero | Strict TypeScript and final rebuilt browser |
| Documentation | 28 passing | Executable snippets and unchanged contract assertions |
| `test:security` | Exit zero | Zero vulnerabilities at the unchanged low threshold |
| `test:catalog:native` | One passing, zero skips/failures | Driver 44 lines / 16 branches / two functions, all four metrics 100%; installed inputs read-only |
| `npm pack --dry-run --json` | Exit zero | 234 entries, version remains 2.0.0; no `.java`, `.jar`, `.class`, `.properties` or `BlockConfig.xml`; no publication |

Logs: `/tmp/npcc-l12-catalog-ui-{projects-qualified,runtime-qualified,
authoring,simulation,build-qualified,browser-qualified,docs,security,installed}.log`;
dry-run manifest `/tmp/npcc-l12-catalog-ui-package.json`. Per-file reports remain
in the normal gate-specific coverage directories. The earlier focused browser
pilot passed only its new driver; the later full 20-case campaign is the integrated
browser evidence. Earlier incomplete/failing fixture/coverage attempts remain
failures, not mixed into a global passing claim. No coverage exclusion or blocking
threshold changed. The inherited optional-view recovery intermittence remains
recorded for L16 despite this fresh whole-browser pass.

The final source/fixture cohort has **413 files**, SHA-256
`2e0f5d9ca516e8c903494fff7995ca2dc48e1d8750ee6e07ad7694fbf1ffefbc`,
using sorted unique source paths and `path + NUL + file-SHA256 + LF` as above.
Documentation/screenshot prose is outside that cohort. The original 406-file
creation/native cohort is historical, not a frozen final-release receipt for
these added catalogue/storage controls. The native effect/economy matrix,
campaigns, examples and full native simulation retain the preceding receipts;
they were not requalified by a browser catalogue test. No final sequential
`test:qualification`, actual two-client acceptance or L16 release is claimed.

The read-only installed catalogue and actual local UI capture agree on
`0.304.7#20260628_193755`, 1,653 mappings (1,501 present, 15 deprecated,
137 removed, zero unknown), with unchanged XML/properties hashes. The captured
selected ID is the installed `GREY_HULL=598`, not the synthetic mod ID.
The screenshot/metadata log is `/tmp/npcc-l12-catalog-ui-preview-qualified.log`;
sources were not copied and the game world was not touched. The owned-source
diff check is clean; generated HTML retains the bundler's significant upstream
template-literal whitespace, not hand-trimmed parser input tokens.

L12 remains open for inactive service
drafts, structured trade conditions/stock/cooldown/scope/failure consequences,
the complete executable five-template reuse/scoping matrix, dialogue placeholder/
locale contracts and versioned executable localized samples, and final independent
economy/native acceptance. L13–L16 remain open. No commit, push, tag, version bump,
hosted-preview update or active-world mutation occurred.

### Central translations and localized live displays — bounded development qualification

The root developer completed the central text API, typed placeholder inspection,
missing-translation report and stamped recoverable editor. The UI locale never
selects the authored export locale; there is no silent fallback or automatic
per-player localization. Central text changes invalidate every consumer's cached
workspace without changing graph IDs, data scopes, layout or retained originals.
Malformed JSON, missing languages and semantic defects remain recoverable drafts,
but selected-language compilation independently blocks invalid output.

The report uses the actual emitter token grammars, including repeated native
tokens, the native five-occurrence limit and literal `%%s` versus dynamic `%s`.
Dynamic values use the admitted observation's number/boolean/text type. Inert
usage inspection includes unused and disabled consumers without executing them.
All six supported interface dictionaries are complete.

Dynamic waiting/continuation text now uses the central node/choice translations.
Direct IR may carry a closed optional `labels` declaration; omitted labels retain
the legacy English graph. The forward emitter, native array initialization,
exact-source inverse parser and real Blockly reconstruction preserve the chosen
labels. The graph still requires one successful read reaction, an unhooked target
and at most one explicit player continuation. Malformed label declarations are
not canonicalized into executable content. Read, transform, duration and target
changes remain meaningful in semantic-cache comparisons.

Independent focused review reproduced and then accepted closure of three defects:
inherited locale properties could enter reporting/compilation; a changed dynamic
body could make its Blockly view read-only; and a disabled choice preceding the
active continuation could select the wrong label. Root fixes use own-property
reads, central-derived body/label snapshots and active-choice selection. A fourth
integration regression, missing origin on the synthetic Continue choice, is fixed
with the owning block ID. Counter-tests exercise both locales, actual projection
and recapture, malformed/missing references, altered observations/graph fields,
disabled choices before/after the active choice and refusal of two active choices.
Review acceptance is scoped to texts/labels/cache/import, not all L12 or economy.

First-party samples `localized-welcome` and `localized-balance`, each version
1.0.0, retain all six authored languages. Their complete simulator scenarios
assert unchanged independent player credits, explicit choices and completion.
Native tests build twelve chosen-language packages with installed LuaJ/StarMade;
they inspect exact formatted UTF-8 messages and invoke installed state hooks for
100/75-credit balances, localized authored answers and independent message arrays.
Routing remains the existing API fixture boundary. Its engine-owned Goodbye
language table is not initialized, so that client-global answer is not claimed
qualified. No native source implementation is copied, instrumented or packaged.

Intermediate coverage failures, inverse-parser/fixture failures and the first
whole-browser run's missing TS loader remain failures, not global PASS. The final
browser driver imports the built distributed JS sample API, requiring no TS
loader in ordinary browser qualification. The native fixture pilot's uninitialized
Goodbye assertion was replaced by inspection of every authored answer, explicitly
leaving engine-client localization outside this API fixture's claim. UI busy-state
cleanup remains tested on accepted/refused/rejected commits and failing status
reporting; no coverage exclusion, oracle for economy/native results or blocking
threshold was relaxed.

The source/fixture cohort contains **422 files**, SHA-256
`d9b60cd8a09d66ba283b822f204d5626580da3063c33cfbbb34c6a63d97fbae9`,
using the preceding sorted-path/file-digest procedure. The preceding 413-file
catalogue cohort is historical. Documentation and screenshot artifacts are outside
the cohort. The complete application renewal is terminal with exit zero; the
source/fixture digest is unchanged before and after the final renewal. These are
bounded development gates, not a final integrated commit or L16 release receipt.

| Gate | Terminal result | Required coverage |
| --- | --- | --- |
| `test:coverage:runtime` | 1,822 passing | 214 files; 46,531 lines / 13,730 branches / 1,259 functions; all four metrics 100% per file |
| `test:coverage:projects` | 509 passing | 62 files; 11,608 lines / 5,111 branches / 621 functions; all four metrics 100% per file |
| `test:coverage:authoring` | 65 passing | 24 files; all four metrics 100% per file |
| `test:coverage:simulation` | 64 passing | 23 files; all four metrics 100% per file |
| `test:browser` | 22 passing, zero skips/failures | Nine drivers; 1,409 lines / 217 branches / 31 functions; all four metrics 100% per file |
| `test:texts:native` | Two passing, zero skips/failures | Driver 134 lines / 11 branches / two functions; all four metrics 100% |
| `test:catalog:native` | One passing, zero skips/failures | Existing driver and read-only installed configuration |
| `build` | Exit zero | Strict TypeScript and final browser bundle |
| Documentation | 28 passing | Executable API/guide snippets and unchanged contract assertions |
| `test:security` | Exit zero | Zero vulnerabilities at the unchanged low threshold |
| `npm pack --dry-run --json` | Exit zero | 238 entries, version 2.0.0; no `.java`, `.jar`, `.class`, `.properties`, `BlockConfig.xml` or external-source path |

Logs: `/tmp/npcc-l12-controls-{projects-final,browser-second-full,authoring,
simulation,native-final,catalog-final,build-final,docs,security}.log`; dry-run
manifest `/tmp/npcc-l12-controls-package.json`. The complete terminal runtime renewal is
`/tmp/npcc-l12-controls-runtime-final.log`; its preceding diagnostic run passes
1,821 cases with required per-file metrics 100%, but predates the final disabled
choice counter-test and is historical, not the final renewal's receipt.

Installed build is `0.304.7#20260628_193755`. Read-only installed SHA-256 values are
game `0aaac82a1ffd335d1dbcba9a6b13a08b333441603ad48f739285874a91728f6f`,
LuaJ JSE `5af786ddacc35587eeaf9a82b7639e6d1259bfdaf9718ba2bd7be90601decfa5`
and JME `5562b043ca79d81a6be4618387137767dded40b305530374441ac6deaf7735cf`.
No engine-source coverage percentage is inferred from owned fixture coverage.

L12 remains open for inactive service drafts, structured trade authoring,
complete executable five-template reuse/scoping scenarios and independent
economy/native acceptance. L13–L16, actual two-client/live lifecycle acceptance,
performance, offline deployment/rollback and final sequential release gates
remain separate and open. No commit, push, tag, version bump, hosted-preview
deployment or active-world mutation occurred.

## L12 structured trade composition — bounded economic review accepted

Root is the sole implementation writer. The independent Sol economic reviewer
accepts the structured-offer composition, not complete L12/G5, engine-source
coverage or live lifecycle. The worktree remains based on
`862bc9e901fda3183fe0a8862ade07365418a15d`, branch `Update3.0.0`.
Earlier L12 receipts are historical cohorts, not an integrated release verdict.

`attachProjectTradeOffer` composes an explicit menu choice, optional full typed
condition, optional insert-if-absent stock initializer and the current pinned
merchant purchase. Price/item/count/result/effect contracts come from the
qualified service/action registry. Storage consent is explicit. Condition-false
and ordinary purchase refusal retain distinct authored terminal text and optional
enabled same-dialogue player choices. Storage/native ambiguity raises; no
automatic refund/retry or guessed SQL refusal route is generated. Preconditions
are explicitly observed before, not atomically locked with, purchase.

The initializer is a central `serviceStockInstanceRef` plus authored count,
not a copied shop/item action. Parameter edits and reviewed repins resolve both
actions through the current instance. An existing stock row, including zero, is
never reset. Saved world data is not implicitly migrated when keys/items change.
The planned description includes terms, scope, pin, result meanings and the
owning NPC's declared graph, expressly marked nonexclusive and not a receipt.

Review found a scope leak: stock helpers are project-global, so raw namespace-mode
shop literals could share rows across distinct namespaces. Root introduced
injective `namespace:<length>:<namespace-id>:` prefixes, alongside existing
`service:<length>:<instance-id>:` prefixes. Same namespace sharing remains
deliberate; different references isolate identical shop literals. Native cooldown
remains player/project/module-scoped with the selected owner prefix.

The six-language trade form uses the existing stamped project draft/apply and
history guards. It previews conditions, stock preparation, payment/delivery,
refusals/results and preserves malformed JSON, unresolved targets, pending or
declined application and newer drafts. Preview-only IDs avoid existing instances
without allocating business IDs. Genuine Blockly edits/reload/undo retain both
central references; altered derived initializer actions are refused.

The compiler now gives every typed condition its canonical authoring marker,
using the inventory-specific presentation where required. Exact inverse bodies
remain checked, and semantic source-map offsets account for the single marker
line. The dead marker-absent offset branch was removed, not excluded from coverage.
The campaign dependency tests now distinguish resolver failure during indexing
from failure during traversal and include derived merchant stock preparation.

The installed-native trade driver executes six distinct scratch file-HSQLDB worlds:
last-unit two-player purchase, committed replay/fresh cooldown; existing-zero
stock; false condition without preparation/journal; notification failure after
native inventory mutation with reconciliation and fresh busy refusal; initializer
SQL rollback; and two NPCs sharing a namespace versus a third isolated namespace.
Native successful/ordinary-refusal paths assert real hook transition codes and
final balances/inventories. Raised failures use canonical Lua callbacks directly;
Java error termination and deployed-world lifecycle are separate requirements.
Synthetic item IDs belong to the owned fixture registry, not shipped catalogues.

The initial runtime renewal failed on the outdated qualification-chain assertion
and a TypeScript subprocess timeout; those are failures, not PASS. The chain
assertion now requires the trade-native gate and its unweakened per-file coverage.
The timeout was not enlarged or ignored. A subsequent terminal runtime pass
has 1,842 tests and all required per-file metrics at 100%, but precedes the final
campaign counter-test/build and is historical. An initial campaign gate passed
57 assertions but failed its branch threshold; the traversal counter-test fixes
that gap. The renewed campaign and campaign-runtime gates each pass 58 assertions
with all required metrics at 100%; simulation passes 64 with the same thresholds.

Focused review evidence: projects
`/tmp/npcc-l12-trade-projects-final.log` (100% per file, including TradeOffer
136/136 lines and 105/105 branches at that checkpoint); authoring
`/tmp/npcc-l12-trade-authoring-second.log` (100% per file); native
`/tmp/npcc-l12-trade-native-second.log` (one driver/six modes, no skips,
100% driver coverage); targeted projection/trade 34/34; and the actual browser
merchant scenario in `/tmp/npcc-l12-trade-browser.log`. These checkpoint logs do
not substitute for the integrated renewal below. Public API JSDoc was subsequently
expanded without changing the reviewed economic implementation.

The historical source/fixture cohort was **428 files**, SHA-256
`179efcca585b08472d62d7ec043ad9db032aed4ececc0d9b39300083a7d356d8`,
using the sorted path/NUL/file-SHA256/LF procedure above. `test:qualification`
was explicitly stopped before the inactive-service source changes, terminal
exit 143, in `/tmp/npcc-l12-trade-qualification-frozen.log`. Completed components
remain historical evidence; the interrupted runtime-native and downstream gates
are not full-chain PASS. Its initial
security gate reports zero vulnerabilities. Strict library/browser build passes.
Dry-run package version remains 2.0.0 with 240 entries and no `.java`, `.jar`,
`.class`, `.properties`, `BlockConfig.xml` or external game-source/install path.

Read-only reference source is `e5a3b49d86943c4d618cea6512e28fa0b95901df`;
the installed game/LuaJ fingerprints remain
`0aaac82a1ffd335d1dbcba9a6b13a08b333441603ad48f739285874a91728f6f` and
`5af786ddacc35587eeaf9a82b7639e6d1259bfdaf9718ba2bd7be90601decfa5`.
No proprietary implementation was copied, decompiled, committed or packaged.

L12 remains open for inactive service drafts, the complete executable five-family
template/reuse/scoping matrix and whole-lot native acceptance. L13–L16 remain
open, including waits/lifecycle, measured performance, offline deployment/rollback
and final live/integrated release acceptance. No commit, push, tag, version bump,
hosted-preview update or active-world mutation occurred in this checkpoint.

## L11 structured-campaign integration — IN_PROGRESS

This is the historical initial checkpoint. The final L11 scope acceptance is
recorded in the position/admission/navigation receipt below.

This working change follows L10 commit
`e3b20c3f90024290241341cfe8402c4b9f269f99` on `Update3.0.0`.
It does not supersede the frozen L10 receipt or close L11/G5.

Implemented scope: closed `structured-quest/v1` rules, stable lifecycle/objective/
reward references, central owner namespaces, project admission and dependency
closure; pure effect plans; shared IR/native compiler declarations; versioned
world-bound HSQLDB definition/state/invocation tables; existing player journal,
state CAS and native checkpoints; existing simulator/world/trace integration.
Labels and declared-set ordering do not change storage semantics. Invalid drafts
remain serializable without a resolved execution index. Legacy projections and
records are not silently remapped. The action owns references only, never a
second copy of objectives/rewards or an independently selected storage address.

Create-time attachments capture even terminal occurrences; old unopened
conversations cannot attach themselves lazily to new occurrences. Committed
callbacks confirm their own receipt without consuming or rewarding again.
Partial effects retain the existing global player reconciliation barrier, checked
before a changed inventory can hide it behind an ordinary refusal. Reputation
uses the same `npc_reputation` store as existing typed reads. This is not atomic
SQL/player/world saving or permission to retry uncertain effects automatically.

Targeted read-only review found and corrected three integration defects: passing
a Lua session table to native Java hook arguments (now captured in a Lua closure),
a separate reputation store invisible to existing reads, and nondeterministic
withdrawal order. The pure planner distinguishes fresh durable decision IDs from
retries. Native stage cycles remain explicitly blocked until that distinction has
a qualified engine token; ordinary menu/shop cycles are unchanged. Extension
objectives remain unavailable, and module dependencies still report unavailable
execution rather than claim L12 implementation.

Earlier bounded coverage receipts, preceding the visual-reference integration
below, with all four metrics at 100% **per file**, no exclusions or relaxed thresholds:

| Gate | Asserted cases | Required source/assertion scope |
| --- | --- | --- |
| `test:coverage:campaigns` | 41 | Nine files; 1,609 lines / 789 branches / 92 functions |
| `test:coverage:campaign-runtime` | 41 | Nine files; 1,564 lines / 536 branches / 100 functions |
| `test:coverage:projects` | 370 | 32 files; 6,318 lines / 2,768 branches / 286 functions |
| `test:coverage:simulation` | 64 | 23 files; 3,215 lines / 1,525 branches / 164 functions |

Reports are `coverage/{campaigns,campaign-runtime,projects,simulation}/coverage-final.json`
and `coverage-summary.json`. Campaign/runtime gates supplement the sequential
qualification command; no former gate was removed. TypeScript/browser build
passes. Earlier incomplete application/project coverage results remain nonzero
and are superseded only by a successful complete rerun, not by selected tests.
The earlier 1,612-case functional rerun is superseded by the complete 1,617-case
application coverage rerun described below, not by selected tests.

Same-project JSON editing now protects a central quest's owner address, storage
key and profile independently of all dialogue namespaces. Changing labels remains
permitted; deleting a definition does not read/delete/reset native progression.
Refused remaps preserve the current model, workspace and stored checkpoint. The
counter-tests also refuse implicit legacy/structured profile conversion. This
guard does not provide a rule/data migration implementation or a working quest
inspector. The Chromium regression passes 16 cases with no skips and all four
per-file metrics at 100% on its five complete drivers (889 lines, 133 branches,
28 functions), including the rebuilt editor after this JSON guard.

Four targeted installed-LuaJ/real-HSQLDB recipes pass: recruiter/trader/commander
handoff with two independent players, committed replays and coherent native
player-file/HSQLDB reopening; partial notification failure after real withdrawal;
native conversation construction with independent Lua session closures; explicit
lifecycle/stage/credit/held-item guards, unchanged refusals and terminal replays.
The latest four-case rerun also checks a missing positioned NPC: the adapter
refuses before calling the native `isAtBlock` invalid-context true/assert fallback.
Removing that guard is detected by an independently expected native failure,
with unchanged stage, credits and inventory. This does not qualify the complete
valid NPC/creature/affinity/position matrix.
The Node recipe uses original API-only Java fixtures. Capacity/network/world-config
boundaries remain explicit doubles. Reopening occurs within one process, not an
independent crash-process or live-server test. c8's 100% on the TypeScript runtime
template does **not** mean every emitted Lua branch or proprietary engine branch
has been covered. A complete native harness run passed 252 cases and all required
metrics at 100% on its 16 Node files and seven original Java assertion fixtures;
it precedes the added position guard, whose affected four campaign cases were
rerun separately. The earlier complete application rerun passed 1,617 cases and
all per-file metrics (213 files, 46,103 lines / 13,523 branches / 1,252 functions)
at 100%, followed sequentially by the 16-case Chromium gate. It supersedes the
prior TypeScript subprocess-timeout failure without changing its 15-second
limit/oracle. After the position guard, the complete application gate again passes
1,617 cases and all four per-file metrics at 100%. The latest Chromium rerun also
passes 16/16 with every required metric at 100%; an intervening authoring run
failed before the keyboard merchant scenario finished (15/16). That intermittent
browser observation remains a qualification follow-up, not a waived assertion.
There is no complete same-candidate L11 qualification receipt yet. Case counts
overlap across campaign/project/simulation/application gates and must not be added.

Authorized source-ledger verification passes 6/6 at
`e5a3b49d86943c4d618cea6512e28fa0b95901df`; the bidirectional block registry passes
99/99. A current distribution dry-run lists 193 entries and zero `.java`, `.jar`
or `.class` files. It creates no tarball, commit, publication or hosted update.
Private game libraries/sources remain read-only development references.

**At this earlier checkpoint, still open:** quest inspector and searchable central selectors; initial visual
projection without a saved workspace, arbitrary-Lua import and dependency packaging;
full native lifecycle/repeat/prerequisite/migration/concurrency/crash matrix and
L11 acceptance review. `projectFromDialogue` currently refuses a standalone
campaign before allocation (`PROJECT_CAMPAIGN_CONTEXT_REQUIRED`), instead of
inventing absent NPC dialogues or downgrading central rules to legacy metadata.
Use the complete business project until contextual authoring is qualified.
The context-aware IR API now accepts an explicitly selected migration identity
and the complete admitted project as its fifth argument. It preserves central
rules/owners, unrelated NPCs, translations and recovery receipts, and invalidates
only selected presentation. Shared text aliases are deduplicated only for known
identical business texts; divergent aliases/inter-NPC changes and fresh identity
collisions fail. Legacy identity maps must match their existing profile, storage
key and namespace before allocation. The independent targeted review requested
two corrections (shared text IDs and silent legacy retargeting); both are fixed
and accepted for this boundary, not for L11. At that earlier checkpoint, browser
Blockly/parser consumers did not yet supply complete context; that receipt alone
does not claim a visual roundtrip. The integration below supersedes that limitation
for verified saved workspaces, not for initial Lua/parser projection.
The reviewed context candidate passes the complete project gate (370 assertions,
32 files, all four per-file metrics at 100%) and application gate (1,624 assertions,
213 files, 46,103 lines / 13,523 branches / 1,252 functions, all four per-file
metrics at 100%). Counts overlap and must not be summed. TypeScript/browser build
and the 193-entry package dry-run pass, with zero Java/JAR/class artifacts.
These receipts supersede the failed/incomplete incremental context runs, without
changing thresholds or removing assertions. No fresh complete native or browser
campaign was run for the context API; earlier receipts remain historical.
The isolated documentation rerun passes 27 checks, including all ten installed
LuaJ compilation examples, with authorized subprocess execution. Its restricted
sandbox attempt failed all ten Java spawns with `ETIMEDOUT` after the original
30-second limit; that attempt remains failed. The identical authorized rerun
passes in two seconds, without fixture, assertion or timeout changes.
Earlier context working-tree evidence inventory: the 358 nonignored files returned by
`rg --files src ui test examples package.json package-lock.json tsconfig.json`,
sorted by relative path and hashed as `path + NUL + file SHA-256 + LF`, produce
`994897fdd3db7e07998d4d5cb7aa9793416ab03ea7d63d31bc1dd64fde27c143`.
This identifies that earlier reviewed/tested working candidate, not the later
visual-reference candidate or a release commit.
No complete L11/G5, live-world acceptance, release, main change or hosted-preview
update is claimed. L11–L16 remain open; no proprietary Java artifacts are added.

### Central Blockly reference integration — working candidate

The development `npc_campaign_transition` block stores stable quest/transition IDs
only. The compiler receives the complete project and explicitly selected dialogue,
uses `projectCampaignBundle` for transitive declarations, and emits the same owned
native helper. Scope, missing references and unauthorized actors block export.
Workspace capture preserves central owners, other NPCs, translations, previous
recovery sources and unrelated presentation. Verified saved workspaces support
edit/reopen and undo/redo; the source without a saved view still fails closed on
the unavailable campaign Lua/parser projection. Reference fields remain unchanged
by all six interface locales; every new label/tooltip is translated.

The actual Blockly/project tests detected generated active fallback nodes under
disabled choices and lost opaque source after repair. Root fixed these paths;
disabled/incomplete central references now remain drafts without executable rules.
Read-only review also reproduced malformed disabled-reference admission, which
root fixed before validation/hook creation and the reviewer accepted on reinspection.
An additional connected-socket test found that the native `guarded-native` policy
permitted an isolated central result. The shared validator now requires both `0`
and `1` for campaigns, while preserving historical partial native contracts.
Direct backend and actual Blockly JSON reload counter-tests cover both isolated
results; independent read-only review accepts this bounded correction, not L11.

The new five project tests use real headless Blockly and `fake-indexeddb`. They
exercise all three NPCs, edits/locales/layout, saved-view verification, disabled
draft identity, recovery/repair, real store protocol save/reload and undo/redo.
They do not prove Chromium storage/crash or live StarMade execution. The generic
historical partial-result loop retains its old action assertions and adds explicit
central missing-context/import-unavailable/partial-result refusals, rather than
silently excluding the new block. The first whole runtime gate failed those two
outdated historical tests and their dependent coverage; it remains a failed run,
not a PASS inferred from the successful focused rerun. The final whole runtime
rerun passes 1,636 cases (four minutes), including the unchanged historical
assertions and new central counter-tests; all four required metrics are 100% per
file on 213 files (46,221 lines / 13,557 branches / 1,253 functions). The log is
`/tmp/npcc-l11-blockly-runtime.log`; reports remain in `coverage/dialog-runtime`.

Other current bounded receipts, also 100% on every required metric per file:

| Gate | Cases | Required source/assertion scope |
| --- | --- | --- |
| Campaign domain | 47 | 10 files; 1,769 lines / 827 branches / 94 functions |
| Campaign runtime | 47 | 10 files; 1,724 lines / 574 branches / 102 functions |
| Projects | 376 | 33 files; 6,556 lines / 2,826 branches / 289 functions |
| Contracts Node | 7 | 16 files; 1,604 lines / 675 branches / 101 functions |
| Chromium regression | 16, no skips | Five drivers; 889 lines / 132 branches / 28 functions |
| Targeted native campaign | Four, no skips | Owned recipe: 171 lines / five branches / two functions |

The Chromium suite includes every block tooltip in all six locales, but does not
yet exercise the complete new central authoring task. The native rerun exercises
the existing IR-based four campaign recipes on installed LuaJ/HSQLDB/player APIs;
it is not a new visual-output or live-world qualification. Its structured results
are `coverage/campaign-native-results.json`. Coverage on the owned Node recipe
does not measure emitted Lua branches or proprietary Java.
The bidirectional registry passes 100/100, the authorized source ledger 6/6 and
the Bash map check passes unchanged. TypeScript/browser build passes. The package
dry-run lists 193 entries with no `.java`, `.jar` or `.class` files; the current
modified/untracked paths also contain no such files. No tarball or publication
is created. Counts overlap between gates and must not be summed.
The final project rerun uses the same candidate and original blocking thresholds;
its log is `/tmp/npcc-l11-blockly-projects.log` and its reports are in `coverage/projects`.
The source inventory algorithm described above now measures 360 files with digest
`28ea5315f266c8389222bde8c6bf9dbef61af074bfeda627897394f65b956564`.
It identifies that earlier candidate, superseded by the inspector receipt below,
not a commit or complete L11 acceptance.

At that checkpoint no initial central projection, searchable selector, quest inspector, dependency
package, complete native lifecycle matrix, live acceptance or release is claimed.
Changes remain uncommitted on `Update3.0.0`; `InitSysRev-Agent` is the configured
commit identity. Main and the hosted preview are unchanged.

### Central quest inspector — working candidate

Root implemented a structured inspector over the existing project JSON draft,
not a second store or Blockly-owned quest copy. It exposes stages, prerequisites,
all six objective variants, credit/item/reputation rewards and all lifecycle
transition properties. Fields/references are closed; existing IDs, profile, key
and owner namespace are not editable. Kind changes explicitly replace only the
inactive objective variant fields. Removing a component leaves dangling references
visible rather than silently migrating progression. Native unsupported extension
events remain data with blocking export diagnostics.

The central form works when Blockly projection is unavailable. Every admitted
input is staged in the existing protected JSON editor; empty/invalid numbers
remain diagnosable data, never implicit zeroes. Explicit application reuses the
selected-dialogue project scope/backup/CAS/undo workflow. JSON parse/shape failures,
foreign documents, orphaned/stale controls, uncaptured workspace changes and
implicit rebasing over newer captured business data refuse without overwriting
the draft. The explorer now indexes qualified nested components and references
from dialogue actions, actors, prerequisites, objectives, stages and rewards.
Cross-references describe the applied authority; inline diagnostics describe the
complete staged project. All new chrome and enum labels have six translations.

Independent read-only review accepts these bounded editing/data boundaries; it
does not certify native effects, gate execution or complete L11. Root's new DOM
assertions exercise invalid numeric drafts, all component/kind operations, locked
scope/identities, cross-reference navigation, malformed JSON, rejected navigation,
orphaned controls, stale captures, preservation and actual controller undo/redo.
The initial authoring run failed on a minimum-one transition actor collection:
the inspector wrongly classified an incomplete semantic draft as an unavailable
shape. Root corrected it without relaxing the central export validator. The
project gate also initially lacked an input-before-project coverage case; the
counter-test was added, not excluded. Failed logs remain separate.

The Chromium task runs in all six locales at 320px, edits a central quest with
no cached Blockly view, verifies inert localized controls/unchanged identities,
explicit apply/IndexedDB reload, whole-project preservation, actual beforeunload
draft protection and invalid JSON retention. Its first attempts used the saved
controller's unsaved flag instead of the UI's separate JSON guard and attempted
to edit/open a collapsed JSON panel. Those failed driver runs were retained;
the corrected driver tests the real guard and normal visible panel route.
It does not claim recovery of an unapplied memory draft after process death.

Historical inspector receipts, original blocking thresholds and no exclusions
(superseded by the creation/reference receipt below):

| Gate | Cases | Required source/assertion scope |
| --- | --- | --- |
| Whole application regression | 1,647 | 213 files; 46,221 lines / 13,557 branches / 1,253 functions |
| Projects | 378 | 33 files; 6,639 lines / 2,865 branches / 291 functions |
| Authoring | 36 | 12 files; 1,902 lines / 949 branches / 84 functions |
| Chromium | 17, zero skips | Six drivers; 977 lines / 149 branches / 29 functions |

All four required metrics are 100% **per required file**, not merely aggregate.
Logs: `/tmp/npcc-l11-inspector-runtime.log`,
`/tmp/npcc-l11-inspector-projects-final.log`,
`/tmp/npcc-l11-inspector-authoring-final.log`,
`/tmp/npcc-l11-inspector-browser-v3.log`. Reports are in the corresponding
`coverage/dialog-runtime`, `projects`, `authoring` and `editor-browser-node`
directories. Case counts overlap and must not be summed. TypeScript/browser
build passes; the package dry-run lists 193 entries at unchanged version 2.0.0,
with zero `.java`, `.jar` or `.class` files. No archive/publication is created.

At that checkpoint the sorted source-inventory algorithm measured 364 files with digest
`2918e614b3591a35e772ec92e3bd62e4e50a779ffbd55022aa6e0f72de8e3148`.
This identifies the uncommitted working candidate after `e3b20c3`, not a release.
Searchable central block selectors, NPC/quest creation controls, initial no-cache
campaign projection, dependency packaging, complete native lifecycle matrix and
live acceptance remain open. L11–L16 are not complete. No main/hosted-preview
change, Java artifact addition, new commit or deployment is claimed.

### Explicit NPC/quest creation and central attachment — historical working checkpoint

Root added shared append-only `appendProjectNpc`/`appendProjectQuest` APIs and
creation forms over the same protected JSON draft. Labels never derive scopes,
owner addresses or storage keys. Fresh identities cannot reuse nested or retained
migration IDs. NPCs begin with a storage-free greeting; central quests begin with
one stage and no-effect start/complete transitions, with an explicit authorized
NPC in the same persistent project. The owner/key must be unused across namespace
aliases. Existing business collections, caches, localization and recovery receipts
stay intact. Unrelated invalid semantic drafts remain invalid, not global PASS.

Inputs are stored under `presentation.navigation.creation`; unsupported metadata
remains available for JSON repair. Creation applies the complete staged project to
the explicitly selected dialogue through its normal guards/store. It does not
deploy an entity or select the new NPC automatically. Undo restores the prior
applied document; Redo restores the complete created definition. No separate
unapplied-keystroke history or memory-draft crash recovery is claimed.

Central block selectors search labels/IDs and offer only transitions authorized
for the selected NPC. They retain unresolved values, refuse JSON-dirty/stale
contexts and edit both real Blockly fields in one event group. A throwing or
normalizing validator restores the exact previous pair without reusing the
failing validators, then restores validators and the caller's event group.
New inspector-command central blocks are disabled drafts until deliberately
configured/enabled; choosing a pair never implicitly activates them.

The actual Chromium creation task exposed two additional transverse defects:
capture used the host's default target profile instead of the imported project's
profile, and generated presentation was not saved after dialogue selection.
Root corrected both through the existing business/store boundaries. A newly
disabled action also exposed an enabled route to a nonexistent active target;
the generator now retains that route and destination as two recoverable inactive
drafts, without modifying the actual choice block or inventing a no-op. Explicit
activation restores the route. The real workspace counter-test proves both
states; historical native menu/back-reference behavior is not changed.

Independent read-only review accepts the bounded creation/reference, rollback,
profile-retention, inactive-route and selection-save corrections. It does not
claim test execution, full native behavior or complete L11 acceptance. Failed
browser/authoring attempts remain separate logs; assertions were not excluded or
weakened to hide failures. The initial integration fixture deliberately uses a
target profile different from browser defaults and now preserves it through
field events, capture and full project export.

The offline Chromium task runs all six locales at 320px through explicit NPC
and quest creation, protected selected-dialogue retention, new greeting view,
typed connected draft, reference search, deliberate activation, second transition
selection, stable action identity, unchanged central rules and full IndexedDB
reloading. All creation/reference chrome is checked against explicit translation
catalogs. It executes no imported source, native Lua or world mutation.

Current bounded gates retain their original per-file 100% requirements, all four
metrics and no exclusions:

| Gate | Cases | Required source/assertion scope |
| --- | --- | --- |
| Whole application regression | 1,664 | 213 files; 46,226 lines / 13,559 branches / 1,253 functions |
| Projects | 385 | 35 files; 6,873 lines / 2,972 branches / 296 functions |
| Authoring | 46 | 17 files; 2,403 lines / 1,192 branches / 113 functions |
| Chromium | 18, zero skips | Six drivers; 1,045 lines / 159 branches / 29 functions |

Logs: `/tmp/npcc-l11-creation-runtime-final.log`,
`/tmp/npcc-l11-creation-projects-final.log`,
`/tmp/npcc-l11-creation-authoring-final.log`,
`/tmp/npcc-l11-creation-browser-final.log`. Reports remain in `coverage/projects`,
`dialog-runtime`, `authoring` and `editor-browser-node`; counts overlap and must
not be summed. The earlier `/tmp/npcc-l11-creation-runtime.log` passes 1,663 cases
but predates the final inactive-route correction; it is superseded, not current
qualification. Both central campaign gates also pass at 100% per file: 10 files,
1,769 lines / 827 branches / 94 functions for the pure campaign scope; 10 files,
1,724 lines / 574 branches / 102 functions for campaign adapters/assertions.
`test:contracts:all` passes its unchanged blocking thresholds, bidirectional
registry/source ledger and installed-engine Bash runner (159/159 logical lines,
172/172 physical lines, 28/28 branches). These are contract/library observations,
not a completed live-world campaign matrix. TypeScript/browser build passes.
The package dry-run
lists 195 entries at unchanged version 2.0.0, with zero `.java`, `.jar` or `.class`
files and no archive/publication. Its first attempt lacked writable npm log/cache
access; the successful dry-run uses an explicit temporary cache, not a dependency
or package-content change.

At that checkpoint the sorted source inventory measured 371 files with digest
`980adf85dae340c537bd3b1cacce2c8bd814210b732a5db537076c4aa12b2f06`.
This identifies the uncommitted working source candidate after `e3b20c3` on
`Update3.0.0`, not a release. Initial no-cache campaign projection, dependency
packaging, complete native lifecycle/concurrency/crash matrix and live acceptance
remain open. L11–L16 are not complete. Main, hosted preview and package version
are unchanged; no new commit, push, deployment or Java artifact is included.

### Cacheless campaign projection and uncaptured edits — historical working checkpoint

The supported central views now reconstruct from the complete independent business
project without an existing Blockly cache. The exact owned callback, actor/session
attachment and closure arguments are admitted only with that context. Full-source
fidelity still compares all helpers, declarations and executable statements. The
ordinary rooted IR bijection and verified recapture remain mandatory; no helper is
stripped and no fictitious greeting or separate block type is introduced.

The existing central transition block has explicit `campaignRoot: true` presentation
mode, root text/duration/locked scope and direct choices alongside its result sockets.
Tests preserve both outcomes, shared terminals/text resources, ordered choices,
explicit menu/self returns, business identities, unrelated NPCs and recovery source.
Edits retain locale/scope/targets and work through project undo/redo and real IndexedDB
reopening. Detached transitions do not become roots; connected conversion, nested or
multiple active roots, malformed mode data and a disabled sole root remain blocked.
Unrepresentable graphs, including unmarked implicit non-root menus, are not simplified
or reported editable. Standalone Lua import cannot obtain its own campaign authority.

Targeted independent read-only review accepted the context/fidelity/root/bijection
boundary and direct-choice extension. It then found the opaque allocator path lacked
the typed path's snapshot. A retained RED test reproduced changes to name, target and
original bytes; both paths now detach complete authority before their first allocation.
The new opaque test also verifies the exact original source survives. This finding is
closed by code review and assertions, not by replacing an oracle with the observed result.

The browser regression exposed a real acknowledgement gap: queued Blockly changes
could leave `hasUnsavedWork()` false while the live workspace was newer than the stored
model. A RED DOM fixture disables Blockly events to reproduce it deterministically.
The predicate now compares live editable workspace/cache before claiming no unsaved
work. The same fixture verifies subsequent capture and normal persistence. No timeout,
required assertion, exclusion or gate threshold was relaxed. The frozen Chromium
rerun passes all 18 recipes with zero failures/skips; its complete six drivers have
all four metrics at 100% per file (1,049 lines, 158 branches, 29 functions).

Bounded receipts on that earlier frozen working source (superseded for current
export qualification by the checkpoint below):

| Gate | Asserted cases | Required per-file source/assertion scope |
| --- | --- | --- |
| `test:coverage:runtime` | 1,675 | 214 files; 46,394 lines / 13,637 branches / 1,256 functions; all four metrics 100% |
| `test:coverage:projects` | 392 | 35 files; 7,059 lines / 3,013 branches / 296 functions; all four metrics 100% |
| `test:coverage:authoring` | 46 | 17 files; 2,409 lines / 1,195 branches / 113 functions; all four metrics 100% |
| `test:coverage:campaigns` | 49 | 10 files; 1,835 lines / 845 branches / 94 functions; all four metrics 100% |
| `test:coverage:campaign-runtime` | 49 | 10 files; 1,811 lines / 601 branches / 103 functions; all four metrics 100% |
| `test:browser` | 18, zero skips | Six complete drivers; all four metrics 100% |

The frozen complete application regression passes. The preceding 1,673-case run
also reached all four metrics at 100% per file, but predates the final opaque
snapshot/pending-work corrections and is historical, not the current receipt.
Reports are `coverage/{projects,authoring,campaigns,campaign-runtime,dialog-runtime,editor-browser-node}`.
Logs are `/tmp/npcc-l11-projection-{projects,campaigns,runtime,browser}-frozen.log`,
`/tmp/npcc-l11-projection-authoring-complete.log` and
`/tmp/npcc-l11-projection-campaign-runtime.log`. Counts overlap
and must not be added into a native or whole-plan PASS.

`test:contracts:all` passes unchanged: the registry/source-ledger Node assertions,
all four per-file metrics and installed-engine Bash coverage (159/159 logical lines,
172/172 physical lines, 28/28 branches). TypeScript/browser build and all 27
executable documentation assertions pass.
The npm dry-run enumerates 195 version-2.0.0 entries with zero `.java`, `.jar` or
`.class` files and creates no archive/publication. Package version is unchanged.

The sorted 372-file source inventory digest is
`b056fc3c7bebc71e261f339adcb39a2d0719293bd64a9bfcc4cf23cb774b010e`.
It identifies the working candidate after `e3b20c3` on `Update3.0.0`, not a commit
or release. Full native lifecycle/concurrency/crash qualification, valid-position
qualification, live acceptance and dependency packaging remain open. L11–L16 remain
open; main, hosted preview and user project data are unchanged. No new commit, push,
deployment or proprietary Java artifact is included.

### Dependency-aware offline script exports — current working checkpoint

The L11 A export boundary now wires central requirements into API, CLI and browser
exports. Individual project Lua carries non-local declared requirements in a JSON
line comment appended after executable code, preserving both source maps. The
`npc-native-package` version-one export compiles every dialogue in the selected
NPC's transitive closure from one detached snapshot and locale. A failed required
dialogue, unavailable module or extension event refuses the entire package.
`project-pack` uses the existing exclusive/atomic file boundary and refuses
ambiguous flags before input I/O. The browser refuses unapplied JSON, uncaptured
Blockly changes and legacy compilation; its displayed requirements come from the
exact last package attempt. All six chrome languages have complete package labels.

Packages contain compiled scripts/maps, stable IDs, requested targets and declared
requirements, not preserved original sources, view/history metadata or resource
bytes. Resource requirements remain external; arbitrary custom Lua is not inspected
for hidden dependencies. This is neither a project backup nor an L15 extraction,
distribution, connector or activation certificate.

Independent read-only review found a case-folded Base64URL filename collision:
`AAG` and `AAa` produced `QUFH` and `QUFh`. The correction uses lowercase base32,
tested against independent system-base32 vectors and this exact collision pair.
Admitted 128-byte ASCII IDs produce at most 210 filename bytes. Fixed prefixes and
the alphabet avoid separators/device names. The reviewer accepts this bounded
correction, not full native qualification or the remaining roadmap.

Current source assertions and blocking coverage receipts:

| Gate | Asserted cases | Required per-file source/assertion scope |
| --- | --- | --- |
| `test:coverage:runtime` | 1,685 | 214 files; 46,405 lines / 13,659 branches / 1,256 functions; all four metrics 100% |
| `test:coverage:projects` | 402 | 37 files; 7,421 lines / 3,101 branches / 302 functions; all four metrics 100% |
| `test:coverage:authoring` | 46 | 17 files; 2,409 lines / 1,195 branches / 113 functions; all four metrics 100% |
| `test:coverage:campaigns` | 49 | 10 files; 1,835 lines / 844 branches / 94 functions; all four metrics 100% |
| `test:coverage:campaign-runtime` | 49 | 10 files; 1,811 lines / 601 branches / 103 functions; all four metrics 100% |
| `test:browser` | 18, zero skips | Six complete drivers; 1,064 lines / 162 branches / 29 functions; all four metrics 100% |

The true CLI package is compared to the API result. Every exported campaign script
passes installed LuaJ syntax compilation, and a pre-existing CLI file remains byte
exact after refusal. Chromium downloads and parses the actual artifact in all six
locales, with stable authored export locale, complete NPC closure and the exact
displayed manifest. Early RED probes and failed gates are retained in
`/tmp/npcc-l11-export-{red,ui-red,paths,projects-first,projects-native,browser}.log`.
The expanded project panel exposed ambiguous old browser selectors; these now
address the JSON inspector explicitly, without removing assertions or increasing
timeouts. The complete final browser run is isolated from concurrent UI rebuilds.

Four affected installed-LuaJ/real-HSQLDB campaign recipes also pass with the new
export comment (two players, handoff/replay/coherent reopening, notification fault,
native construction and guards). This rerun is targeted, not the full runtime
coverage harness, independent crash-process matrix or live-world acceptance.
Results: `/tmp/npcc-l11-export-native-campaign-results.json` (4 passes, zero pending
or failures). Complete lifecycle/concurrency/crash and valid-position qualification
remain open; emitted Lua branch coverage is not inferred from template coverage.

Final logs are `/tmp/npcc-l11-export-{projects,runtime}-qualified.log`,
`/tmp/npcc-l11-export-browser-final.log`,
`/tmp/npcc-l11-export-{authoring,campaigns,campaign-runtime,contracts,documentation}.log`.
Reports are `coverage/{projects,dialog-runtime,authoring,campaigns,campaign-runtime,editor-browser-node}`.
Contracts pass unchanged, including 100% original Bash runner coverage (159 logical
lines / 172 physical lines / 28 branches). Build and all 27 executable documentation
assertions pass. The npm dry-run lists 197 version-2.0.0 entries, including the public
package module/types, and zero `.java`, `.jar` or `.class` artifacts; no archive is
created or published (`/tmp/npcc-l11-export-package.json`).

The sorted 374-file source inventory digest (same path/NUL/file-SHA/LF recipe as the
preceding checkpoint) is
`bd7e897811c4ab8c39a024389cdb97ff651bc22b38500f8991018954c4f44708`.
This is a working source after `e3b20c3` on `Update3.0.0`, not a new commit, tag or
release. Counts overlap and must not be added into a whole-plan/native PASS.
L11/G5 remains open; L12–L16 are not started or accepted by this receipt. Main,
hosted preview, package version and user-supplied untracked project files remain
unchanged. No proprietary StarMade source or library is copied into distribution.

## L11 native lifecycle/objectives/concurrency/crash matrix — 2026-10-03

**Bounded native PASS, not complete L11 acceptance.** Root added one coherent
original test corpus, without changing production campaign rules, native Java
fixtures, timeout thresholds or exclusions. Independent read-only review found
two proof gaps: concurrency barriers needed independent-process reopening, and
replays needed complete progression/reputation assertions. Both are corrected
and accepted on code review; that review did not execute or certify the gates.

The corpus executes the generated shared compiler output in installed LuaJ,
real world-bound HSQLDB and engine inventory/credit/player-file APIs:

- All three repeatability policies exercise complete/fail/abandon, missing and
  wrong-stage refusal, receipt replay, distinct next occurrences and old receipts
  that cannot close a new occurrence. Clock regression, one millisecond before
  cooldown and its exact threshold have independent expected outcomes. The clock
  is explicitly controlled, not a live engine timing claim.
- Two players independently satisfy quest prerequisites/status, held inventory
  and exact credit thresholds. Multiple deliveries of the same item aggregate
  to three withdrawn units; a separate two-unit reward yields four final units.
  Display-name changes preserve rule identity, instances and progression.
- Four true Java-thread/CountDownLatch contention points pause an owner after a
  durable journal boundary. A different NPC callback retains the reconciliation
  barrier; Bob progresses independently. A second JVM reloads both native files
  and HSQLDB and reasserts the durable lock and complete unchanged Alice state.
- Thirteen abrupt `Runtime.halt(73)` points cover prepared, inventory pending/
  mutation/confirmation, reward pending/mutation, credits pending/mutation,
  native save pending/applied/confirmed, uncommitted SQL finish and committed
  finish. Recovery is a new JVM with actual saved player files and a session
  identity read from HSQLDB, not a re-created in-memory closure. Independent
  expected durable values distinguish unsaved effects from real native saves.
  Replays assert occurrence, status, stage, revision, closure and reputation;
  ambiguous effects remain locked rather than automatically repeating rewards.

The final complete `test:runtime:native` exits zero: **274 passes, zero failures
or pending cases**, 1,072,463 ms, UTC 14:11:36.957–14:29:29.420. All 17 required
Node corpus/driver files pass all four per-file metrics at 100%: 4,919 lines,
594 branches and 92 functions. The seven unchanged first-party Java fixtures
pass 549/549 lines and 110/110 branches. These denominators do not include the
private engine or imply emitted-Lua branch coverage. Reports are
`coverage/hooks-native-results.json`, `coverage/hooks-native-node/coverage-summary.json`
and `coverage/hooks-native-java/jacoco.xml`; transcript:
`/tmp/npcc-l11-native-matrix-qualified.log`.

Renewed source/assertion gates on the same executable candidate:

| Gate | Asserted cases | Required per-file scope, all four metrics 100% |
| --- | --- | --- |
| Application | 1,689 | 214 files; 46,405 lines / 13,659 branches / 1,256 functions |
| Projects | 402 | 37 files; 7,421 lines / 3,101 branches / 302 functions |
| Authoring | 46 | 17 files; 2,409 lines / 1,194 branches / 113 functions |
| Simulation | 64 | 23 files; 3,215 lines / 1,525 branches / 164 functions |
| Campaign definitions/planner | 53 | 11 files; 1,880 lines / 862 branches / 94 functions |
| Campaign runtime | 53 | 11 files; 1,856 lines / 614 branches / 103 functions |

Counts overlap; do not add them into a distinct-test total. Logs are
`/tmp/npcc-l11-native-matrix-{runtime,projects,authoring,simulation,campaigns-final,campaign-runtime-final}.log`.
All contracts pass, including unchanged Bash coverage (159 logical/172 physical
lines and 28 branches), in `/tmp/npcc-l11-native-matrix-contracts.log`.
All 27 executable documentation checks pass in
`/tmp/npcc-l11-native-matrix-documentation.log`.

Historical construction probes are retained, including the valid rejection of
a fixture that reused one reward owner for two transitions; the fixture now
declares a separate reward, without weakening that rule. The earlier targeted
20-pass receipt predates objective and strengthened replay/reopen assertions.
The first full run was intentionally stopped after review changed its source;
`/tmp/npcc-l11-native-matrix-full.log` is interrupted and is not a PASS.

The renewed complete browser attempt is **FAIL (16/18, no skips)**:
`/tmp/npcc-l11-native-matrix-browser.log`. Both central campaign recipes time out
on post-reload saved-state expectations. Their complete unchanged isolated
diagnostic replay passes 2/2 across six locales
(`/tmp/npcc-l11-native-matrix-browser-reload-diagnostic.log`), but that does not
erase the failed full gate or establish its cause. Browser diagnosis and renewed
complete execution remain required; no timeout or assertion is relaxed.
The subsequent unmodified complete attempt is **FAIL (17/18)** at the blocked-
storage expectation after reload in the six-locale editor recipe
(`/tmp/npcc-l11-native-matrix-browser-isolated.log`). A complete temporary
instrumented diagnostic then passes 18/18
(`/tmp/npcc-l11-native-matrix-browser-full-diagnostic.log`), without establishing
a root cause. Neither diagnostic substitutes for the required c8 gate.
Bounded repeated instrumentation subsequently reproduces the failure
(`/tmp/npcc-l11-native-matrix-browser-repeat-diagnostic.log`, second passage,
17/18): the visible page has executed about 1,800 animation callbacks and shows
a saved default project, not the expected two-quest campaign. This is not a
demonstrated slow-render timeout. Navigation instrumentation also reproduces
the six-locale blocked-storage failure
(`/tmp/npcc-l11-native-matrix-browser-navigation-diagnostic.log`, second passage,
17/18): the initial navigation hint is null and startup correctly reports the
legacy `RECOVERY_BLOCKED` path instead of the expected project-storage path.
No root cause or product correction is claimed yet. Existing IndexedDB data must
be inspected alongside the pre-reload and initial hints before choosing a fix;
the post-startup default has already overwritten the navigation pointer.

The new package dry-run still lists 197 version-2.0.0 entries and no `.java`,
`.jar` or `.class` artifacts (`/tmp/npcc-l11-native-matrix-package.json`).
No archive is created or published; compilation and authoring require no Java
installation or StarMade source checkout.

The executable candidate has 376 source files under the same sorted path/NUL/
file-SHA/LF-including-final-LF recipe as the preceding export checkpoint, digest
`3726fe945e794b6dbb3d65d96d855fa9df483d0b28b4df0db5b71c33ec4a4c49`.
It is uncommitted work after `e3b20c3` on `Update3.0.0`, not a complete sequential
release qualification. Positive creature/affinity/block-position cases, remaining
cross-quest/racing-start contention and live-world acceptance are still open;
L11/G5 and L12–L16 remain open. Main, hosted preview and package version are
unchanged. No proprietary Java source/library/class is copied or distributed.

## L11 native position/admission and durable browser navigation — 2026-10-03

**L11 scope PASS, not G5 or live-game/release acceptance.** The next
original native corpus executes the actual installed `isAtBlock` method using
real partner/creature/ship transforms. Independently expected translated and
rotated positions, both sides of a rounding boundary and invalid partner,
creature and affinity contexts are asserted. Invalid contexts refuse before the
engine's unsafe fallback, without progression or effects. Replaying a committed
position receipt is inert after the partner moves. This does not qualify live
movement, physics scheduling, sectors or player arrival.

Three true thread/latch admission recipes distinguish a duplicate invocation,
a fresh racing start and a different quest sharing the same player's journal
barrier. Bob remains independent. A second JVM reopens the saved native players
and HSQLDB and checks complete progression/economy/reputation tuples, distinct
quest instances, inert receipts and durable reconciliation locks. The initial
duplicate recipe incorrectly paused the duplicate's nonpending claim as well
as the owner. Its observer now pauses only the pending owner; expected campaign
results and timeouts are unchanged. Both failed and final targeted receipts are
retained under `/tmp/npcc-l11-{position-admission,admission-synchronization}-*`.

The complete final native gate exits zero: **278 passes, zero failures/pending**,
1,065,084 ms, UTC 15:21:51.376–15:39:36.460, transcript
`/tmp/npcc-l11-position-admission-full-native.log`. All 17 required Node files
have all four metrics at 100%: 5,132 lines / 608 branches / 94 functions.
All seven unchanged owned Java fixtures retain 549/549 lines and 110/110
branches. Native inputs were stable throughout; the independent browser fix
below does not change campaign production rules or those native corpus inputs.
These are not engine-source or generated-Lua branch-coverage percentages.

Browser diagnosis obtained an application-independent reproduction with
Chromium 153.0.8010.12: 3 of 250 `file://` reloads lose a freshly read-back
localStorage key while preserving the value in a strictly committed IndexedDB
transaction. The CDP storage key remains `file:///`. Original local recipe and
receipt: `/tmp/npcc-review-storage-repro.mjs` and
`/tmp/npcc-review-storage-idb-repro.log`. The internal Chromium cause is not
identified; an init-script-order or slow-render explanation is not claimed.

Root therefore implemented durable project/dialogue selection in IndexedDB.
The named project database upgrades internally from 1 to 2 by adding only a
navigation store, without rewriting valid, corrupt or future project envelopes,
checkpoint revisions/history or the separate legacy recovery archive. A
selection must reference an admitted checkpoint and exact dialogue. Invalid or
dangling durable cursors block startup rather than create a replacement default.
Legacy localStorage is used only when no durable cursor exists. Complete
project/navigation receipts are serialized with the dialogue captured at the
call; pending or failed navigation is not acknowledged as saved work. Project
and selection commits remain separate transactions, not an atomic crash promise.

Independent review reproduced an older receipt overwriting a newer selection.
The whole-receipt queue and a controlled delayed-receipt counter-test correct
that race. The reviewer accepts this bounded change and the database-version/
legacy-fixture adaptations, not all L11 or release acceptance. No timeout,
business oracle, exclusion or coverage threshold is relaxed. Browser recovery
still checks original backups, corrupt envelopes, conflicting tabs, quota
refusal and legacy preservation. The campaign recipe now deliberately removes
the localStorage pointer before reload in all six locales and checks the exact
restored dialogue.

Verified final gates so far:

| Gate | Asserted cases | Required per-file scope, all four metrics 100% |
| --- | --- | --- |
| Projects | 410 | 37 files; 7,644 lines / 3,200 branches / 321 functions |
| Application, isolated final rerun | 1,699 | 214 files; 46,405 lines / 13,659 branches / 1,256 functions |
| Authoring | 46 | 17 files; 2,409 lines / 1,195 branches / 113 functions |
| Simulation | 64 | 23 files; 3,215 lines / 1,525 branches / 164 functions |
| Campaign definitions/planner | 55 | 11 files; 1,894 lines / 866 branches / 94 functions |
| Campaign runtime | 55 | 11 files; 1,870 lines / 619 branches / 103 functions |
| Complete browser | 18, repeated three times | 6 drivers; 1,075 lines / 161 branches / 29 functions |

Project log: `/tmp/npcc-l11-navigation-projects-qualified.log`. Browser logs:
`/tmp/npcc-l11-navigation-browser.log` and
`/tmp/npcc-l11-navigation-browser-repeat-{one,two}.log`, each zero exit/failures/
skips. The preceding failed browser receipts remain historical evidence; the
standalone loss reproduction and product regression establish the correction,
not retries alone. Campaign logs:
`/tmp/npcc-l11-position-admission-{campaigns,campaign-runtime}.log`. Counts
overlap and must not be summed into a distinct-test or whole-plan total.

Build and 27 executable documentation checks pass. The package dry-run lists
197 version-2.0.0 entries, with zero `.java`, `.jar` or `.class` artifacts
(`/tmp/npcc-l11-navigation-package.json`). No release archive, deployment,
release, package-version change or proprietary engine-source copy is made.
Temporary npm archives are exercised and cleaned by the offline-install test;
integration is confined to the development branch.
The 376-file sorted path/NUL/file-SHA/final-LF source fingerprint is
`e6e3c42ade77afd03312af73f722a17deac673454be0ade8d5d8818092bd6694`.
The isolated final application/authoring/simulation/contract/documentation chain
exits zero: `/tmp/npcc-l11-navigation-runtime-isolated.log`,
`/tmp/npcc-l11-navigation-{authoring,simulation,contracts,docs-final}.log`.
Contracts retain 100% unchanged Bash coverage (159 logical/172 physical lines,
28 branches), and documentation has 27 passes. These individual receipts are
not a complete sequential release qualification. The first application rerun
fails 1/1,699 at the offline-package
build-lib subprocess timeout (`/tmp/npcc-l11-navigation-runtime-qualified.log`),
after its process group was briefly suspended to separate it from browser
rebuilds. This observation is not a PASS or a demonstrated product defect; an
unchanged isolated rerun above succeeds. Independent final L11 scope review
finds no missing functionality in A–D or their acceptance criteria: multi-NPC
identity/export closure, lifecycle/replay matrices, central inspector/diagnostics
and representative two-player native save/restart are demonstrated. It does
not convert representative fixture execution into live-game acceptance.
New-campaign live-world acceptance and the remaining L12–L16
work remain open. Main, preview and user-supplied untracked planning files are
unchanged; commits remain assigned to `Update3.0.0`/`InitSysRev-Agent`.

The remaining regression chain also exits zero:
`/tmp/npcc-l11-final-{security,live-runner,examples,native-examples,native-simulation}.log`.
This checks the existing runner, not a new live-world campaign. Native example
and simulator driver coverage retain per-file 100% metrics without exclusions.
Together with the unchanged-input source/native/browser receipts above and
independent final requirement review, this closes L11 A–D at the documented
representative native boundary. The next ready work is L12 reusable services,
catalogue import and dialogue localization, followed by L13–L16. No later lot
or release gate is accepted by this L11 record.

## L09 D / L10 deterministic simulation qualification — 2026-10-03

The working local Test panel supersedes the historical disabled-tab boundary in
the L09 A–C receipt below. The candidate follows `789111a27be46a8bd53b569e23530acf424fba21`
on `Update3.0.0`, without changing main, package version or hosted preview.

Scope: closed data-only scenario admission, typed-IR interpreter, isolated fake
world/ports/clock/seed, journal/quest receipts, scoped multi-player state,
declared custom stubs, independent assertions, source-mapped trace/deltas,
recording/project save/reload and headless `scenario-test`. The Test panel
supports choices, step/play/restart/recorded run, callback replay, time/fault
injection and stale-project refusal in all six interface languages. It never
evaluates authored Lua/Java or contacts an active server. See [simulation
boundaries](SIMULATION.md) for intentionally unsupported numeric DDL and explicit
observations instead of invented world-effect completion.

Independent targeted review reproduced and resolved incorrect INTEGER overflow
acceptance, post-write equipment failure, JavaScript-only numeric coercion and
Record→Run replay of the old immutable fixture. Active counter-tests retain
their independent resource/trace assertions. Record→Run now reconstructs from
the displayed admitted fixture; two consecutive JSDOM runs and all six Chromium
locales assert the payment/identity trace without an intervening Save/Load.
Final independent review accepts L09 D/L10 within these boundaries after reading
the last SQL conversions, active native counter-tests and complete frozen
receipts. It confirms no remaining concrete blocker in the reviewed scope;
it does not claim a new independently executed live campaign.

The separate simulation gate passes 53 tests and all required per-file metrics
at 100%, without exclusions. Four selected installed-runtime differential cases
pass with 100% on their complete Node assertion driver: payments/block
delivery/refusal/partial effects/withdrawal, INTEGER overflow/strict LuaJ numbers,
daily receipts/cooldowns/two saved players, stale terminal locks and committed
pending-replay barriers. Native expectations are independent; installed methods
execute in temporary isolated worlds, while capacity/notification/world-config
boundaries remain explicit doubles. This is not universal Java/Lua coverage or
atomic HSQLDB/world/player-save certification. Profile hashes and comparisons
are recorded in `coverage/simulation-native-observations.json`.

The complete sequential `npm run test:qualification` now exits zero on the frozen
candidate. New mandatory simulation and differential gates supplement existing
project/authoring/browser/native/contract gates; no gate was removed or relaxed.

| Gate | Final receipt | Required scope |
| --- | --- | --- |
| Automated live-runner unit tests | PASS, 35 tests | Five driver files, all four per-file metrics 100%; not a live-world run |
| Dependency audit / build | PASS | Zero reported vulnerabilities; TypeScript and browser bundle |
| Application regression | PASS, 1,573 tests | 213 files, 46,000 lines / 13,458 branches / 1,252 functions, all four per-file metrics 100% |
| Project authority | PASS, 361 tests | 31 files, 5,914 lines / 2,555 branches / 270 functions, all four metrics 100% |
| Authoring | PASS, 27 tests | Nine files, 1,304 lines / 657 branches / 59 functions, all four metrics 100% |
| Simulation / Test / CLI | PASS, 53 tests | 21 files, 2,820 lines / 1,343 branches / 148 functions, all four metrics 100% |
| Generated TypeScript examples | PASS | Both assertion-driver files at all four metrics 100% |
| Real offline Chromium | PASS, 16 tests, no skips | Five complete drivers at all four metrics 100%; Test payment/identity/recorded replay in all six locales |
| Installed native examples | PASS, seven tests, no skips | Complete Node driver at all four metrics 100%; explicit doubles remain identified |
| Selected simulation/native differential | PASS, four tests, no skips | Complete 252-line / 34-branch / four-function Node driver, all four metrics 100% |
| Native hook/checkpoint/SQL harness | PASS, 248 tests, no skips | 15 Node files at all four metrics 100%; all seven original Java fixture files at JaCoCo 100% lines and branches |
| Contract integrity / compatibility | PASS, seven tests, no skips | Block registry and authorized source ledger; all 16 Node files at all four metrics 100% |
| Bash engine driver | PASS | 159/159 logical lines, 172/172 physical lines, 28/28 branches |
| Distribution dry-run | PASS | 181 entries; simulation documentation included; zero Java/JAR/class files |

The source inventory remains **351** unique files under
`src/ui/test/runtime/examples`, plus `package.json`, `package-lock.json` and
`tsconfig.json`. SHA256 of sorted relative path + NUL + file-content SHA256 + LF
for every entry, including the terminal LF (unlike the historical L08 recipe):
`9ebccf85bd06408ce19a71b09ec454bd2a03a565b3998ba4a32fb45b99038108`.
Documentation prose is outside this executable inventory. Build output was
regenerated before testing; no code changed during the successful sequential run.
Local logs preserve the interrupted earlier candidate as well as successful
receipts. The targeted project/authoring/simulation tests also run inside the
application campaign; their counts must not be added as distinct tests.

Installed differential profile: `starmade-0.304.7-luaj-3.0.2`, with immutable
game/LuaJ hashes checked before execution. Authorized source-ledger revision:
`e5a3b49d86943c4d618cea6512e28fa0b95901df`. Libraries and authorized Java sources
remain development-only read references, never package content. Fixture coverage
is not coverage of the proprietary game or all generated Lua. Stubbed hook-routing
cases, real installed methods, fake simulation and live-game acceptance remain
separate evidence categories. Neither report certifies atomic world/player/SQL
saves or a completed asynchronous world effect. This closes L09 D/L10 and G4's
local authoring/deterministic-replay acceptance, not live-game or deployment
acceptance. L11–L16, new-feature live-game
acceptance and publication remain open; package version/main/hosted preview are
unchanged.

## L09 A–C authoring boundary — 2026-10-03

This local authoring increment follows accepted L08 commit
`1fa60daf7114938b14881745f4d3893bc69bf114` on `Update3.0.0`. It does not close
L09 D, L10, G4, live-game acceptance or publication. The Test tab is disabled
with an explicit translated unavailable notice; no simulator/custom-source/game
execution is hidden behind it. Package version/main/hosted preview remain unchanged.

Scope: typed explorer and declared-reference search; read-only narrative overview;
single protected dialogue-selection route; actual Blockly validator/connection
inspector and grouped add command; keyboard tabs/search/view shortcuts; narrow
progressive panels; focused input, code-scroll and selected-view preservation;
combined model/projection diagnostics and all six UI languages. Reserved project
collections remain unsupported data, not invented L11/L12 implementations.

Three independently reproduced cross-boundary defects now have active regressions:
falsified presentation bindings are recalculated before enabling edits; a replaced
block instance cannot reuse an old same-ID field handler (pending text stays
available to copy); valid IR cannot hide a refused authoring projection. Ordinary
autosave never acknowledges an uncommitted field. HSQLDB namespace controls remain
locked and existing explicit backup/duplication/remapping authority is unchanged.

| Gate | Current receipt | Boundary |
| --- | --- | --- |
| TypeScript + browser bundle | PASS | Real build, no new runtime dependency |
| New authoring modules and assertion drivers | PASS | 26 assertions, 9 files, 1,285 lines/638 branches/59 functions, all four per-file metrics 100% |
| Project authority regression | PASS | 360 assertions, 31 files, 5,856 lines/2,531 branches/269 functions, all four per-file metrics 100% |
| Real offline Chromium | PASS | 15/15, 0 skipped; 4 drivers, 814 lines/125 branches/28 functions, all four per-file metrics 100% |
| Complete application regression | PASS | 1,517 assertions, 212 files, 45,935 lines/13,417 branches/1,250 functions, all four per-file metrics 100% |
| Documentation examples/commands | PASS | 25 assertions, including installed LuaJ compilation |
| Distribution inspection | PASS | 162 expected entries, bundled parser license, no Java/JAR/class or release/version change |
| Independent review | ACCEPT for A–C | Three reproduced defects resolved; required integrated application/project/authoring/browser gates now pass |
| L09 D / L10 deterministic replay | OPEN | Disabled Test view is not an accepted working simulator |
| Fresh full native/contract campaign | NOT RUN for this increment | L08 frozen receipts below remain historical; L16 requires a fresh same-SHA full campaign |

The final rebuilt working source fingerprint is **328** unique files under the
same `src/ui/test/runtime/examples/package/lock/tsconfig` inventory used by L08:
`7142e1650b5a8d4c575dd79c14a2b6dea6e539d6cc778d30764092903ab15b82`.
Documentation prose is outside this hash. Local logs retain initial failures
as well as the new successful receipts; no failing stage is relabeled PASS.
The first application gate correctly refused two uncovered paths despite passing
assertions; its replacement now exits zero. Restricted-process Java attempts
are environment failures, not successful native receipts; the documentation and
project gates were rerun with the required local process permission. The 360
project and 26 authoring assertions also run inside the 1,517-test application
campaign; separate gate counts must not be added as distinct tests.
The authoring gate is now mandatory in the sequential qualification alias and
has no excludes or reduced threshold. Browser-driver coverage is not production
JavaScript coverage, and simulator/native/world-save evidence remains separate.

## Whole-plan boundaries

| Consumer | Current shared contract | Work remaining in that lot |
| --- | --- | --- |
| L01/L06 native correctness | Independent native outcomes and LuaJ/HSQLDB assertions | Requalify affected behavior; doubles are not live effects |
| L08 projects | Qualified durable business schema, stable IDs, original-backed migrations and conflict-safe storage | No L08 acceptance gap; later authoring/simulation/content semantics remain separate |
| L09 authoring | Typed explorer/overview, verified Blockly inspector, keyboard controls, responsive diagnostics and functional Test panel | A–C receipt below; D qualified above; later scenario/content authoring is separate |
| L10 simulation | Deterministic execution, declared stubs, independent source-mapped traces and selected native differential | Frozen integrated acceptance above; no live-game or atomic-save claim |
| L11/L12 scenarios/content | Scopes, quest contracts, distinct catalogue requirements | Multi-NPC ownership, reusable services, verified content, dialogue locales |
| L13/L14 sequences/performance | Declared custom sequences, isolated compilation | Qualified sequence capabilities and measured optimization |
| L15/L16 packaging/release | Runtime requirement declarations, CLI, source maps | Actual admission, offline packages, integrated review, release qualification |

IR version 1 is not the L08 durable project schema. Runtime requirements remain
`declared-not-qualified`, not successful host admission. Custom Lua is neither
executed by the compiler nor assumed successful in future simulation. Compilation
does not make SQL and native game saves atomic.

### L08 integration constraints prepared before implementation

The business document must not be merely an IR/workspace envelope. These were
the frozen downstream requirements before L08 implementation; its separate final
receipt below qualifies the project boundary, not later reserved-field behavior:

- Business IDs identify NPC definitions, dialogues/nodes/choices, quests,
  variables, texts and module instances. Labels, Blockly IDs, native deployed
  entities and Lua symbols remain separate. Renames preserve business IDs and
  HSQLDB `projectId/moduleId`; duplication must explicitly preserve or remap
  progression namespaces. Ordered choices/stages remain semantically ordered.
- Project-format, IR, legacy semantic profile, runtime ABI/provider, SQL schema
  and recovery revisions are distinct versions. Missing historical selectors
  retain their historical meaning, not future defaults. Saved requirements are
  recalculated; they are not trusted host-admission receipts (L12/L15/L16).
- Loading/preserving a draft is distinct from validating or compiling it.
  Preserve original workspace/Lua before conversion, opaque content and an ID
  migration map; unknown versions cannot be silently normalized. A repeatable
  migration has an original backup and an explicit reversibility limit.
- L09 selection/diagnostics and L10 traces share business-to-presentation
  correspondence. Scenarios use stable choice IDs, explicit actors/scopes,
  seed/clock, port replies/failures and independent expected effects. Custom
  stubs are declared data, not evaluated Lua/Java or assumed success.
- Preserve the collections required for L11/L12: quests, pinned reusable module
  references, dialogue-localized text/placeholder contracts and versioned
  catalogue provenance. Do not imply those later behaviors are implemented.
  UI language and exported dialogue language remain independent.
- Project snapshots include recoverable presentation but semantic diffs ignore
  layout and save metadata. Transactional revision checks and snapshot tokens
  prevent multi-tab/stale asynchronous writes, including future L14 Workers.
  Existing recovery-v1 data is backed up, never discarded during migration.
  Replacement undo covers the whole project; file export remains independent
  of autosave and browser quota/permission availability.
- Resource paths, archive entry/total budgets, duplicates and hashes are checked
  without loading private assets or credentials. NPC deployment requires its
  dependency closure; project backups and deployable packages remain distinct.
  Code rollback is not world-data rollback (L15).

Qualification must exercise rename/reorder stability, repeated legacy migration
and opaque preservation, semantic round trips, canceled/undoable replacement,
recovery/quota/conflicting tabs and hostile bundles. L10–L16 still require their
own executable acceptance, not just reserved project fields.

The integration shape to implement is a business document with separate
`format/schemaVersion`, `project`, `semantics`, `preservation` and `presentation`
sections. Semantics owns targets, persistence namespaces, NPC definitions,
dialogues, nodes, stable choices, quests, variables, texts, module definitions
and pinned instances, catalogues, scenarios and resource descriptors. References
use consistently named typed fields (`nodeRef`, `textRef`, etc.), not ambiguous
untyped IDs. Generated Lua, IR, source maps and calculated requirements are
derived outputs, not the editable authority. This is a design constraint, not
an already implemented/public project-format API.

Actions and predicates reuse the closed L07 contracts after resolving business
references. Integer action outcomes and boolean predicate outcomes remain
distinct. Definition identity, deployed entity identity and operation/replay
identity cannot be conflated. Unsupported future module/quest/scenario profiles
are preserved with explicit diagnostics; reserved collections do not authorize
executing unimplemented behavior.

Presentation owns positions, collapse, comments and navigation. **Execution
enabling/disabling and historical behavior profiles are semantic**, even when
Blockly stores their original flags in its presentation snapshot. A semantic
diff must therefore detect an action being disabled, while ignoring a move or
collapse. Migration preserves the original complete workspace and its binding
map, but new business identity must survive later editor reorganization.

An import preserves progression namespaces by default; a clone/remap is a
separate explicit operation with a progression warning, not a side effect of
renaming. Recovery snapshots are project-keyed CAS records with complete
semantic/presentation/preservation state. Unknown future formats open only for
original preservation/export, never as a silently downgraded runnable project.
Lua import must use a real syntax tree for supported structural conversion,
with bounded original source retained even on parsing failure; regex similarity
and self-round-trip agreement are not admission proofs.

Preparation was checked against the six actual built-in examples, without
modifying candidate sources. Their existing visual Lua survives Blockly
save/reload unchanged. Welcome kiosk (9 nodes), toll booth (8) and crew recruiter
(18) convert to the supported IR. Delivery quest (33), reputation shop (28) and
guild faction hub (59) deliberately contain `npc_check_custom_condition` raw Lua
(sector coordinates or an administrator expression), so the semantic adapter
refuses complete IR conversion. An explicit raw-variable fixture is refused too.
These are preservation cases, not permission to infer a no-effect contract,
replace raw code with null, or silently drop the surrounding graph. This check
prepares migration; it does not independently qualify arbitrary custom Lua.

The six original example-content hashes and their emitted-Lua hashes are stable
across repeated preparation runs; normalized workspace hashes are not, because examples without authored
block IDs acquire fresh Blockly IDs during load. L08 must allocate and persist
business IDs/migration mappings itself rather than use those fresh IDs as its
identity authority. The receipt is local:
`/tmp/npcc-l08-migration-baseline-detail-20261002.json`; preparation script:
`/tmp/npcc-l08-migration-baseline-20261002.mjs`.

## Grouped corrections and evidence

Inherited hook-owned actions now validate attachment bindings consistently;
bindings without any owned action still fail. Historical stock cooldowns preserve
exact milliseconds, including 1,001 ms, without weakening the integer-seconds
legacy API. Expected graph diagnostics retain real business IDs and the public
throwing validator; unexpected JavaScript failures propagate after restoring the
generator context. New tests exercise ownership, collisions, malformed references,
missing providers, legacy profiles, objective markers and real Blockly reloads.

Native probes select semantic owners, not obsolete names. Boundary doubles are
installed after canonical body validation, preserving the compiled scalar guards.
The movement payload recipe checks only the native result `-1` and independently
refuses an invented `0` edge and checks independent native descriptor identities;
activation preserves its `1` edge. Economic,
identity, rollback, replay and native-save assertions are not removed.

All coverage gates retain blocking `--per-file --100 --exclude=''` checks.
Independent review of the preceding baseline found that unused visual variables
bypassed shared namespace validation: `math = 0` could compile through Blockly
while IR rejected it. That finding and its inherited-hook complement are resolved
and independently accepted on the final frozen candidate. Current
corrections validate every active declaration before emission, reject invalid
numeric values rather than substituting zero, and retain exact declaration
origins. Explicit unconsumed raw expressions remain legacy source; they receive
name/duplicate validation but are not admitted to the typed IR.

The correction also inspects contracts owned by attached hooks, so inherited
bindings cannot bypass raw-value admission. The focused declaration group passes
37 tests in `/tmp/npcc-l07-declarations-focused-complete-20261002.log`. An earlier
application run passed 1,129 tests and all per-file coverage gates before that
inheritance counter-test was added; it is not the final integrated receipt.
The complete sequential `npm run test:qualification` campaign exited zero at
`/tmp/npcc-l07-integrated-declarations-20261002.log` on 281 frozen executable files,
digest `e3e3ae38deabf04a6ef596977ba814099ad8464c5729bb34bcdbf7df95589fb8`.
Independent integrated review returned ACCEPT on that same fingerprint after
checking the final raw receipts and both finding resolutions. These results
qualify L07, not L08–L16, host admission or publication. The integration branch
is `Update3.0.0`, with commits under `InitSysRev-Agent`; no push, release or
preview update is part of this receipt.

| Gate | State | Evidence / limit |
| --- | --- | --- |
| Live-runner unit gate | PASS | 35 tests; per-file 100%; not live gameplay |
| Dependency audit | PASS | Zero vulnerabilities at the low threshold |
| Build | PASS | TypeScript and rebuilt browser bundle |
| Application gate | PASS | 1,129 tests; 211 files; 45,833 lines, 13,360 branches, 1,249 functions; none missed/skipped |
| Executable documentation/examples | PASS | Actual API snippets and example per-file 100% gate |
| Browser gate | PASS | Seven real browser tests; harness per-file 100% |
| Daily native example | PASS (focused) | Original/imported effects, two-player state and failure controls |
| Native harness migrations | PASS (focused) | 58 routing/argument/variable cases; both movement cases with native descriptor identity |
| Complete native examples | PASS | Seven tests, no skips; per-file 100% gate |
| Superseded runtime receipt | FAIL (history) | 245/248 passed; three stale mutant probes, one uncovered harness branch; not acceptance |
| Corrected mutant/position group | PASS (focused) | Twelve cases; exact inverted predicate, valid wrong quantity and wrong getter assertions |
| Complete contracts | PASS | 99/99 registry, 6/6 Java reference ledger; Node 16 files/1,593 lines/673 branches; Java 349 lines/62 branches; Bash 159 lines/28 branches, all required per-file 100% |
| Final complete native runtime | PASS | 248/248, no skips; 15 Node files, 4,346 lines/521 branches/82 functions at per-file 100% |
| Original native Java fixtures | PASS | Seven files; 549 lines/110 branches, none missed, per-file blocking checks |
| Candidate live-game acceptance | NOT_RUN | Corrective live receipts do not certify new semantics |
| L07 integrated acceptance | ACCEPT | Full sequential gate exited zero; independent review accepted the same frozen source fingerprint |

Application evidence is in `coverage/dialog-runtime/coverage-summary.json` and
`coverage-final.json`; runner/examples/browser summaries are in their corresponding
coverage directories. The authoritative complete transcript is
`/tmp/npcc-l07-integrated-declarations-20261002.log`. Earlier focused logs and
`/tmp/npcc-l07-native-remaining-qualified-20261002.log` are historical. Failed/interrupted or
mixed-snapshot campaigns are retained but superseded, not acceptance evidence.

Integrated campaign executable-source digest: 281 unique tracked/nonignored files
under `src/`, `ui/src/`, `test/`, `runtime/`, `examples/`, plus package manifests,
`tsconfig.json`, `ui/build.mjs`. SHA-256 of sorted
`relativePath + NUL + fileSHA256 + LF`:
`e3e3ae38deabf04a6ef596977ba814099ad8464c5729bb34bcdbf7df95589fb8`.
Documentation/generated output are outside this digest. Source edits are frozen
during the entire integrated campaign. The superseded failed runtime receipt is summarized in
`/tmp/npcc-l07-native-runtime-failed-summary-20261002.json` and the local transcript; it does not waive
the gate. Its three counter-tests pass in the final complete runtime campaign,
which also passes every required native coverage threshold. The final runner
record is `coverage/hooks-native-results.json`, with 248 passes, zero failures
and zero pending cases (855,427 ms). Node coverage is in
`coverage/hooks-native-node/`; independent original-Java counters are in
`coverage/hooks-native-java/jacoco.xml`. Contract Node coverage records 16 files,
1,593 lines and 673 branches, all per-file 100%. Original contract-Java evidence
is `coverage/bash-contracts/jacoco-real.xml` (349 lines/62 branches, none missed).
Every required automated stage passed in the single sequential qualification
alias on the frozen candidate. Receipts remain local, not game-source artifacts.

Package privacy check: `npm pack --dry-run --ignore-scripts --json`, using a
temporary npm cache, enumerated 139 package entries and no `.java`, `.jar` or
`.class` entries. No tarball was created or published. The changed Java fixture
is first-party test code using native API references, not copied game
implementation. This does not authorize distributing StarMade libraries/sources.
All 71 changed executable production files are present at 100% in the application
report. The remaining changed production file, `NativeDialogueProgram.ts`, has
only type imports/interfaces and transpiles to `export {};`: no executable
statement was excluded or made untested to satisfy this check.

## Historical L08 implementation and intermediate receipts

The accepted L07 sources are committed at
`97622627a60c96a0aa22b6824b094368c7df70c2` on `Update3.0.0`, author/committer
`InitSysRev-Agent <initsysrev-agent@local.invalid>`. The committed 281-file digest
was verified byte-for-byte against the accepted fingerprint. Unrelated user
planning files and `luac.out` were not staged. No push or preview update occurred.

The following records describe the subsequent root-developed L08 worktree
before final integrated acceptance. The changes implement the business
schema and reference projection, original-backed IR/workspace/AST migrations,
project CAS sessions, whole-document history, backup/resource admission and CLI.
A focused test helper wrote only the adversarial project test; the principal
developer wrote sources and corrected its three reproduced findings together.
Selected-dialogue tests verify preservation of other NPCs, quests/modules,
scenarios/catalogues/resources and prior originals, and refuse implicit namespace
reset. Added node/choice IDs survive subsequent edits, not merely the first import.

Current functional receipt: 110 project tests plus 24 executable-documentation/
qualification-command tests pass in the grouped transcript
`/tmp/npcc-l08-authoring-controller-final-20261002.log`, including explicit startup restore
instead of overwriting a divergent newly opened document. Nine existing CLI tests also pass
in `/tmp/npcc-l08-offline-cli-20261002.log`, including actual offline package
installation, native construction and the removed-failure-edge counter-test.
Those are bounded functional receipts, not the L08 exhaustive coverage gate.
New authoring/controller tests cover disabled and detached semantic drafts,
bounded edit receipts, preserved translations, stable opaque identities, actual
stale-cache rejection, model-only compilation, full-project replacement undo/redo
across identities, stale opens, concurrent-tab save refusal and manual-file
fallback. They use real headless Blockly and IndexedDB, not live browser crash
receipts. Those receipts predate the subsequent default-browser integration below.
The application functional alias also passed 1,237 tests in
`/tmp/npcc-l08-application-functional-20261002.log` before the final manual-mode
correction. A targeted read-only helper identified that unavailable persistence
blocked subsequent replacement/undo. The principal developer added actual
storage retry and an explicitly confirmed exact manual-backup port; the final
134-test receipt includes its two active counter-tests. Divergent recovery and
CAS conflicts are not eligible for that fallback. Neither receipt is exhaustive
per-file coverage or a frozen integrated L08 acceptance.
Earlier failing receipts retain the three reproduced safety findings and the
incorrect first Blockly fixture input; they are superseded, not accepted results.

On 2026-10-03 the principal developer connected the local default browser to the
business controller, pure compilation, complete backup/export, selected dialogues,
saved projects, history and whole-project undo/redo. Inverse projections use a
structural graph bijection and a second actual capture check; an unsafe view stays
read-only with the model retained. Opaque legacy compatibility export is separate
and reads authoritative retained workspace source. Unapplied JSON survives
blur/autosave and requires a downloaded draft before view replacement. Same-project
namespace edits, stale reads, corrupt/future recovery and invalid UTF-8 do not
overwrite the current project or stored record. A focused helper wrote project
catalogue and pure-workspace-normalization tests; root reviewed them and corrected
unknown falsy/array icon preservation instead of treating it as layout metadata.

The grouped functional receipt `/tmp/npcc-l08-functional-group-20261003.log` passes
160 tests (editor safety and project tests); the subsequent controller receipt
`/tmp/npcc-l08-legacy-repair-20261003.log` passes all 11 controller tests, adding
invalid-draft repair with stable IDs and explicit advanced-example compatibility.
Three real offline Chromium scenarios pass in
`/tmp/npcc-l08-browser-projects-covered-20261003.log`, including committed page-close
recovery, complete file downloads, stale-tab CAS refusal and injected actual
IndexedDB write denial/manual checkpoints. Their driver passes unchanged per-file
100% lines/branches/functions/statements. These are initial browser receipts,
not a crash-before-commit or complete integrated-browser acceptance.

The subsequent `/tmp/npcc-l08-ui-final-functional-20261003.log` passes 25 tests
for the final UI/controller/normalizer sources, including explicit multi-NPC
dialogue selection, history restore and empty-project open/reload/undo without
fabricated dialogues. The normalization module and its test independently pass
all four per-file 100% metrics in `/tmp/npcc-l08-normalization-final-20261003.log`.
The final selection counter-test also keeps a pending multi-dialogue file paired
with its own original after a later future-format input is rejected. Its 25-test
receipt was rerun after that correction. The rebuilt bundle's three Chromium
receipts, including empty-project reload, pass with all driver metrics at 100% in
`/tmp/npcc-l08-browser-projects-current-20261003.log` before this final pairing fix;
they are bounded receipts rather than frozen worktree acceptance.
The complete application functional alias passes 1,263 tests in
`/tmp/npcc-l08-application-functional-native-20261003.log`; it started before
the final empty-project/history cases were added, so it is not a frozen final
worktree receipt. Its first sandbox run was interrupted after a targeted
`spawnSync /usr/bin/node EPERM` reproduction; the outside-sandbox rerun executed
the actual TypeScript/LuaJ/native fixtures. No assertion was relaxed for that
environmental refusal.

The new project coverage baseline is intentionally **FAIL**, recorded in
`/tmp/npcc-l08-project-coverage-baseline-20261003.log`. Its functional tests pass,
but multiple new files do not yet reach required per-file 100% lines/branches.
The catalogue pair has targeted 100% evidence; that does not convert the lot
or its remaining coverage debt into a global PASS.
The later grouped progress receipts pass 303 tests
(`/tmp/npcc-l08-project-coverage-current-20261003.log`) and 329 tests
(`/tmp/npcc-l08-project-coverage-transverse-20261003.log`), while still failing
the required per-file coverage thresholds. Those failures were retained; no
source exclusion or threshold change concealed the outstanding paths.

The subsequent project-specific gate
`/tmp/npcc-l08-project-coverage-integrated-20261003.log` passes **340 tests** and
**100% lines, branches, functions and statements on every included file**.
Actual boundary cases cover compact documents at 32 MiB, large valid checkpoint
history envelopes, real Lua parser object/recursion limits, complete resource
budgets, native IndexedDB transaction/version events, read-only semantic drafts,
independent locale/export behavior and whole-project navigation refusal.
Root fixed two independently reproduced production findings: caller mutation of
the public schema could change internal `required`/`enum` validation; and legal
24 MiB resource backups exceeded the single-document transport ceiling. Schema
descriptions are now isolated; backup transport has a separate bounded envelope,
without relaxing document or decoded-resource limits. Both have retained public
counter-tests. The opaque-reference/cache failure also has an independent
counter-test, now passing without substituting authoritative data.

Private redundant guards were simplified only with direct contract evidence:
serialized admitted v1 shapes cannot decode to a missing document; the shared
adapter refuses persistence without a business scope; real loaded Blockly nodes
carry block-owned provenance; canonical own-property keys are unique; and the
pinned real Lua parser rejects invalid string delimiters/statements after return
before its AST exists. Public negative controls, unsupported-profile refusals,
choice-origin checks and migration semantic-diagnostic checks remain covered.
No parser AST or production receipt was fabricated to exercise an impossible
branch. Production and test functions retain their unchanged blocking gates.
The rebuilt bundle passes `/tmp/npcc-l08-build-integrated-boundaries-20261003.log`.
These are project-specific receipts, not frozen complete L08 acceptance.

The subsequent integrated application attempt
`/tmp/npcc-l08-application-coverage-integrated-20261003.log` was **FAIL**:
1,469/1,470 functional tests passed, and the new CLI's non-Error host failure
branch was still uncovered. The unchanged legacy undo oracle exposed leaked
Blockly event grouping after a failing project staging load. Root reused the
existing protected load boundary in every project adapter, retained that oracle,
and added an explicit live-group/enabled/undo-context counter-test. The grouped
project plus legacy-safety receipt passes 374 tests
(`/tmp/npcc-l08-staging-global-context-20261003.log`). The subsequent project
gate passes **341 tests and all four per-file 100% metrics**
(`/tmp/npcc-l08-project-coverage-staging-context-20261003.log`); the CLI fallback
also has an actual untyped host-failure test, with no published output.

Real Chromium's renderer-crash-before-commit receipt passes its targeted scenario
(`/tmp/npcc-l08-browser-renderer-crash-final-20261003.log`, explicitly three other
tests skipped by the name filter): a genuine pending readwrite transaction is
held by read requests, its renderer is crashed, and reopening restores only the
previous completed business checkpoint. The full four-scenario driver still
requires the final complete browser gate. Independent historical-browser
adaptation passes all seven scenarios with no skipped tests and 100% on every
driver file (`/tmp/npcc-l08-historical-browser-5-20261003.log`). It retains
namespace/error codes, translated tooltips/controls and actual translated import
errors; structured project diagnostics no longer display the legacy exporter's
full explanatory phrases. Those phrases are not falsely reported as tested.

The package dry-run contains 160 files and the bundled Lua parser's MIT notice,
and contains no `.java`, `.class` or `.jar` files. No proprietary source has been
added to the working changes. The rebuilt bundle passes
`/tmp/npcc-l08-build-staging-context-20261003.log`. The complete prescribed
sequential alias completed successfully in
`/tmp/npcc-l08-qualification-sequential-staging-20261003.log`. Sources changed
after its application/browser stages, so it is not a frozen current-candidate
receipt; changes have not been staged, committed or published.
Its completed stages pass 35 live-runner tests, the zero-vulnerability audit,
build, **1,471 application tests** (212 files, 45,908 lines/13,413 branches),
**341 project tests** (29 files, 5,344 lines/2,325 branches), the two executable
examples and **all 11 real-browser scenarios** (three drivers, 600 lines/87
branches). Every included application/project/browser file passes unchanged
100% lines, branches, functions and statements. The real crash case is now
included with **zero skipped browser tests**. All seven native examples and
248 runtime scenarios also pass, followed by the complete contract gates.
Native Node/first-party Java and Bash coverage is per-file 100%. The prescribed
campaign's real command exits zero; this is not approval of later changed inputs.

Those stages preceded the subsequent explicit duplication implementation and
are historical input-specific receipts, not a frozen current-source PASS.
`ProjectFork.ts` now implements acknowledged preserve/remap decisions with a new
document identity and stable internal project-local IDs (not collection merge).
An independent contract review identified project-shared custom tables; root
therefore preserves bijections for both project IDs and full module scopes,
with every destination project ID outside the old set. No HSQLDB data is read,
copied or reset, and unused world destinations are not promised. Unsupported,
opaque, inactive or custom-code data cannot be remapped. Exact originals stay
preserved, remap caches are invalidated and CAS/whole-project checkpoints remain
the browser replacement authority. Both controls and warnings have all six
locale translations. Independent focused review found no further concrete
fork-boundary defect; it is not global L08 or release approval.
The first renewed project run passes 352 functional tests and 100% production
metrics but is **FAIL** on an intentionally uncalled owned test getter's function
coverage (`/tmp/npcc-l08-project-coverage-fork-20261003.log`). Root replaced that
sentinel with the existing native-Map accessor safety pattern and an actual
incompatible-receiver control; no exclusion or production oracle was changed.
The corrected fork receipt passes 352 tests and every unchanged per-file gate
(`/tmp/npcc-l08-project-coverage-fork-final-20261003.log`). The rebuilt browser
also passes all 12 scenarios with no skipped tests and per-file 100% on all three
drivers (`/tmp/npcc-l08-browser-fork-20261003.log`); it includes actual file-URL
duplication, cancellation, shared/remapped scopes, undo/redo, reload and backup.

The final independent migration/security review was **REWORK**, with three real
P1 counterexamples: imported literal placeholders became dynamic engine reads;
an entry path could change during real WebCrypto hashing; and explicit legacy
export bypassed a missing business namespace. The retained negative receipts are
`/tmp/npcc-l08-independent-import-bundle-negative-20261003.log` and
`/tmp/npcc-l08-independent-legacy-negative-20261003.log`. Root corrected the whole
boundary group: literal-placeholder results are preserved opaque; full bundle
metadata is copied before any await and digest buffers are isolated; legacy
export validates all business references and requires exact declared scope.
Invalid-reference views retain their data and report blocking diagnostics.
Non-null conversation initializers, previously ignored, now receive an explicit
unsupported diagnostic; declared live-read destinations retain null initial state.
The renewed project gate passes **357 tests, all 31 files at 100% lines, branches,
functions and statements** (`/tmp/npcc-l08-project-coverage-reviewed-complete-20261003.log`).
The unchanged legacy refusal oracles remain intact. Final browser/regression and
independent fix acceptance on this rebuilt source are still required.

The rebuilt browser attempt `/tmp/npcc-l08-browser-reviewed-complete-20261003.log`
was **FAIL (9/12)**. The new fail-closed export exposed scopes lost when legacy
compilation failed before migration recorded them; root now validates/preserves
the greeting scope before compiling an unsupported action, assigning it only
after unchanged-old-scope checks. Missing/disabled roots still reach the original
`MISSING_ROOT` compiler diagnostic. The later repair can reach complete typed IR:
the browser reward oracle retains exact quest/operation/amount/item/count/namespace
and failure routes, checking native hook arguments instead of assuming a legacy
inline-call spelling. A collapsed-panel fixture was corrected by explicitly
opening it after reload. Neither change permits namespace-less legacy export.

The installed LuaJ byte control confirms that decimal escapes 195/169 render
`é`; mapping those bytes individually into Unicode would change the text. The
AST importer now preserves non-ASCII decimal byte strings opaque, leaving raw
Unicode, ASCII escapes and escaped backslashes supported. Its first sandboxed
attempt failed on JVM spawn permission, not the text oracle
(`/tmp/npcc-l08-byte-literal-negative-20261003.log`); the actual installed-library
control and complete gate run with scoped test permissions. The renewed receipt
`/tmp/npcc-l08-project-coverage-final-candidate-20261003.log` passes **359 tests,
all 31 files and all four per-file 100% metrics**. Explicit private-resource
inclusion has an additional strict-boolean counter-test. Final integrated
qualification/independent review on this complete source remain required.

The required new executable scope is all `src/project/*.ts`, `src/cli/ProjectCommand.ts`,
`ui/src/project*.js` and `test/project-*.test.ts`, plus the existing changed-file
application gate covering public exports, CLI I/O/dispatch and documentation.
The new blocking `test:coverage:projects` stage is required by the complete
qualification alias. No exclusion or gate threshold was weakened.

Those intermediate open items are closed by the separate final receipt below,
not by treating a historical or mixed-snapshot run as acceptance.

## L08/G3 frozen integrated qualification — 2026-10-03

**ACCEPT:** the complete prescribed sequential `npm run test:qualification`
exited zero on the frozen `Update3.0.0` candidate. Independent code review accepts
the final migration, duplication, storage and security boundaries; its conditional
gate requirement is now fulfilled on the same inputs. A final focused review also
accepts the repaired quest-browser oracle. This qualifies L08 and the L07/L08
shared foundation (G3), not L09–L16, live gameplay, host admission or publication.

The authoritative transcript is
`/tmp/npcc-l08-qualification-frozen-provenance-20261003.log`. The preceding
`/tmp/npcc-l08-qualification-final-frozen-20261003.log` remains **FAIL (11/12 browser)**:
its oracle wrongly required deletion of historical opaque provenance after
repair. The final test instead requires the active typed root, exact native
reward identities/values/namespace and backup/refusal routes, plus the exact
unowned rejected-import receipt and original. It does not erase data or weaken
economic assertions. The targeted check had one pass/four name-filter skips;
only the subsequent complete 12/12 run, with zero skips, is integrated evidence.

| Gate | State | Frozen receipt |
| --- | --- | --- |
| Live-runner unit gate | PASS | 35 tests; five files, 290 lines/135 branches; not live gameplay |
| Dependency audit / build | PASS | Zero vulnerabilities at the low threshold; TypeScript and local browser bundle |
| Application | PASS | 1,489 tests; 212 files, 45,910 lines/13,414 branches/1,248 functions |
| Separate project gate | PASS | 359 tests; 31 files, 5,821 lines/2,518 branches/268 functions; overlaps the application corpus, not an additional 359 distinct tests |
| Executable examples | PASS | Two source examples; 83 lines/14 branches |
| Real browser | PASS | 12 scenarios, no skips; three drivers, 677 lines/98 branches/20 functions |
| Native examples | PASS | Seven cases, no skips; driver 1,054 lines/84 branches |
| Native runtime | PASS | 248/248, no failures/pending; 851,794 ms; 15 Node files, 4,346 lines/521 branches/82 functions |
| Original native Java fixtures | PASS | Seven first-party files, 549 lines/110 branches; private engine code is not a coverage denominator |
| Contracts | PASS | Bidirectional 99/99 registry, 6/6 source ledger; 16 Node files, 1,593 lines/673 branches |
| Contract Java / Bash | PASS | Java 349 lines/62 branches; Bash 159 logical/172 physical lines and 28 branches |
| New-feature live gameplay / deployment / release | NOT_RUN | Unchanged hosted v2; no new-feature live acceptance or publication |

Every required file passes the unchanged blocking 100% lines, branches,
functions and statements gates where applicable. No exclusion was added to
hide owned executable behavior. All 21 changed executable production files are
present at 100% in application/project reports. `ProjectTypes.ts` contains only
types and emits `export {};`; it has no excluded executable instruction.
Reports are in the corresponding `coverage/*/coverage-summary.json`,
`coverage/hooks-native-results.json`, `coverage/hooks-native-java/jacoco.xml`
and `coverage/bash-contracts/jacoco-real.xml`.

The frozen fingerprint contains **318** unique tracked/nonignored files under
`src/`, `ui/`, `test/`, `runtime/`, `examples/`, plus `package.json`,
`package-lock.json` and `tsconfig.json`. Unlike the historical L07 recipe it also
includes generated HTML, shell and CSS. Sort the relative paths, map each to
`relativePath + NUL + SHA256(fileBytes)`, join with LF **without a final LF**, then
SHA-256 the UTF-8 aggregate:
`ba38980649add23decffa3d3c253bbe59ea8f7c75babb79bb8a057d65d3c0883`.
The fingerprint was rechecked unchanged after every stage completed. Documentation
prose is outside this source fingerprint; final receipt prose changes no API
snippet or executable example. The post-receipt documentation check passes all
24 cases in `/tmp/npcc-l08-documentation-qualified-20261003.log`.

The read-only StarMade-Open reference is
`blackcancer/StarMade-Open@e5a3b49d86943c4d618cea6512e28fa0b95901df`;
native qualification uses installed `/srv/StarMade` artifacts in temporary
isolated fixtures. No proprietary Java sources, libraries or class files are
copied into this change or its distribution. The package dry-run contains 162
entries, including the pinned Lua parser's MIT license and the project API,
and no `.java`, `.jar` or `.class` entries
(`/tmp/npcc-l08-package-qualified-20261003.json`). Consumers require no Java installation
or game sources. No tarball is published; no push, tag, version bump, main or
hosted-preview update is part of this checkpoint. Commits use `InitSysRev-Agent`.

Next: L09 task-oriented authoring and L10 deterministic simulation, with their
shared selection/source-map/scenario contracts prepared before implementation.
L11 waits for both. Later campaigns, reusable content/dialogue localization,
sequences, performance, native packaging and release remain L11–L16. Reserved
schema collections are not implementation or acceptance of those later lots.
