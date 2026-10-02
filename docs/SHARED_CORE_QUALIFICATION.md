# Shared-core qualification checkpoint — 2026-10-02

L07 integrated qualification and independent review receipt. L08–L16 remain
open; this is not feature-release, live-game or deployment acceptance.
The corrective `v2.0.0` release and hosted preview are unchanged. User decisions
override the historical plan: principal-developer integration, HSQLDB only,
no external Java source distribution, coherent whole-world restores.

## Whole-plan boundaries

| Consumer | Current shared contract | Work remaining in that lot |
| --- | --- | --- |
| L01/L06 native correctness | Independent native outcomes and LuaJ/HSQLDB assertions | Requalify affected behavior; doubles are not live effects |
| L08 projects | Compilation IR, stable authored IDs, separate origins | Durable versioned business schema, migrations, conflict-safe storage |
| L09 authoring | All 99 editor blocks, historical profiles, sockets, owned diagnostics | Project-aware navigation, workflows and accessibility |
| L10 simulation | Closed semantic contracts, ports, clocks, explicit custom boundaries | Deterministic execution, declared stubs, independent traces |
| L11/L12 scenarios/content | Scopes, quest contracts, distinct catalogue requirements | Multi-NPC ownership, reusable services, verified content, dialogue locales |
| L13/L14 sequences/performance | Declared custom sequences, isolated compilation | Qualified sequence capabilities and measured optimization |
| L15/L16 packaging/release | Runtime requirement declarations, CLI, source maps | Actual admission, offline packages, integrated review, release qualification |

IR version 1 is not the L08 durable project schema. Runtime requirements remain
`declared-not-qualified`, not successful host admission. Custom Lua is neither
executed by the compiler nor assumed successful in future simulation. Compilation
does not make SQL and native game saves atomic.

### L08 integration constraints prepared before implementation

The business document must not be merely an IR/workspace envelope. These are
downstream requirements, not implemented L08 features or an accepted schema:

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
