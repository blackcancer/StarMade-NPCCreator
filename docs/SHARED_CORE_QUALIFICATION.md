# Shared-foundation qualification checkpoint — 2026-10-03

L07/L08 integrated qualification and independent review receipts. The L09 D/L10
integrated qualification is described below; L11–L16 remain open. This is not feature-release,
live-game or deployment acceptance.
The corrective `v2.0.0` release and hosted preview are unchanged. User decisions
override the historical plan: principal-developer integration, HSQLDB only,
no external Java source distribution, coherent whole-world restores.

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
