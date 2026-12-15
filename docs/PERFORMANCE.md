# L14 measured performance — working contract

See the [2026-12-12 measurements](#reproducible-scale-and-package-checks--2026-12-12)
for the current development checkpoint and the [editing policy](#chromium-editing-check--2026-12-12)
for the current Chromium checks. Historical targets and verdicts below describe
the rules at the time of each observation.

Status on 2026-10-09: **IN_PROGRESS, NOT QUALIFIED**. These observations are not
a speedup, supported-size increase, G5 acceptance or release receipt. Production
compiler/import now have an integrated bounded-construction foundation, described
below. Worker scheduling is integrated with passing runtime/project/browser
candidate gates and targeted ownership evidence. Canonical JDBC read batching is
integrated with actual HSQLDB before/after observations and native failure controls;
its complete candidate gates are recorded separately below. Owned session reads
and immutable simulator nodes now have scoped caches/indexes. Full workspace
capture now has a separately owned Worker, with ordinary host-side project
admission. Main-thread admission/projection, complete rich-profile rendering and whole-lot acceptance
remain unfinished. The baseline source revision is
`762a0a813ffc6f1ef2c030a27fd14512ee0d9efa` on `Update3.0.0`.

## Fixed workloads and gates

`test/performance/corpus.mjs` builds exactly 250, 1,000 and 5,000 reachable
business nodes in balanced, chain, shared-with-root-backlinks and conditional
topologies. Each content identity includes SHA-256, bytes and edge counts. The
balanced directly authored workspace has **2N−1 physical Blockly blocks**;
business nodes and rendered blocks are reported separately. Easier star graphs,
truncation and rejected operations cannot stand in for successful workloads.

`test/performance/budgets.json` freezes interaction, successful compilation,
import, native construction and Node peak-RSS targets before production
optimization. Targets are not yet qualified. They cannot be adjusted to turn
an observed regression into PASS. The runner keeps successful and rejected
latencies separate and detects non-deterministic compilation.

`npm run test:coverage:performance` is mandatory in the sequential qualification
chain and requires 100% lines, branches, functions and statements **per file**,
including the assertions, without exclusions. Its current six tests pass for
all six JavaScript files in that scope. This is harness coverage, not complete
L14 correctness, performance acceptance or whole-application coverage.

## Named reference environment

`initsysrev-haswell-8cpu-node20-chromium-jvm21-20261007`:

- Intel Haswell/no-TSX, eight reported processors, 22.913 GiB RAM;
- Linux 6.14.0-37-generic/x64, Node v20.20.2;
- Chromium 153.0.8010.12; installed Eclipse Adoptium Java 21.0.12.1;
- installed game JAR SHA-256
  `0aaac82a1ffd335d1dbcba9a6b13a08b333441603ad48f739285874a91728f6f`;
- loaded LuaJ classes originate from `/srv/StarMade/lib/luaj-jse-3.0.jar`, SHA-256
  `5af786ddacc35587eeaf9a82b7639e6d1259bfdaf9718ba2bd7be90601decfa5`.

The actual cgroup CPU quota is not established. The disposable game server
remains running; measurements are isolated processes/contexts, not a claim of
a completely idle host. Browser tests route the pinned installed Blockly file
locally; that is **not** qualification of a standalone offline distributable.

## Before: compiler and strict Lua import

The private receipt `baseline-core.json` covers 15 cases: the twelve required
tier/topology combinations and 64-balanced, 196-balanced and 197-chain controls.
Each has 21 cold fresh-process samples; the first process also measures 21 warm
samples after three warmups. Process/module startup and cloning are excluded
from the operation timer. Peak RSS covers the complete process, not retained
heap or only compilation.

Only 64-balanced passes both compilation and import. Its cold compilation
p50/p95 is 11.898/13.085 ms, warm 2.425/4.027 ms; cold import is
33.271/37.362 ms, warm 5.832/8.306 ms. Peak process RSS is 126.859 MiB.

196-balanced compiles but strict import rejects it with
`UNQUALIFIED_IMPORT_MODEL`. 197-chain and all twelve required tier cases reject
compilation with `NATIVE_CREATE_LOCAL_LIMIT`; their import is explicitly blocked
for lack of native output. Their refusal times do not satisfy performance
budgets. The compile/import mismatch is a consumer defect to resolve jointly
with lowering, not a reason to relax strict import fidelity.

Receipt SHA-256:
`162dd09818121285f9ced68ff3105887f457a11c878d2257b5baea2538975967`.
Measured source-cohort SHA-256:
`7a39ad5ce2fcf777d7a9eece9b2779b168941529d6886a5948639ce075e08ba2`.
Budget SHA-256:
`7cc02fed102bc1ae2e98cc783d2ca11c7cd02b614af461da1c610e2bef834a59`.

## Before: real rendered UI

The corrected browser observer awaits the unchanged public `onFileLoad` route,
then two animation frames. Clearing the file selector is deliberately done
**before** asynchronous import and is not a completion signal. The initial
`baseline-browser.json` observation is invalid for completion/acceptance and is
retained as a failed instrumentation attempt, not an application refusal.

The revision-2 driver measures 21 fresh contexts per balanced tier and 21 real
root-field edits after three warmups in the first imported context. Completed
64/250/1,000/5,000-node cohorts all import with their full
127/499/1,999/9,999 rendered blocks. Native output remains rejected at every
required tier. All 84 import samples have no page errors; all 84 measured edits
preserve their requested field values.

| Business nodes | Successful import p50/p95, ms | Warm edit p50/p95, ms | Warm 10-ms timer-gap p95, ms |
| --- | --- | --- | --- |
| 64 control | 653.0 / 715.2 | 329.7 / 474.4 | 420.1 |
| 250 | 880.1 / 943.9 | 402.2 / 500.6 | 431.8 |
| 1,000 | 3,367.5 / 3,453.0 | 2,048.8 / 2,992.5 | 2,815.7 |
| 5,000 | 19,540.2 / 20,056.6 | 17,305.0 / 22,624.9 | 15,608.4 |

The complete revision-2 receipt is `baseline-browser-v2.json`, SHA-256
`90a59ca86cb1234bf806be07ecae2bdc9b7b932a3d548785e4a916ec3fcb07ff`.
It ran from 19:47:09.979Z to 20:06:14.093Z. The browser heap sample is Chromium's
approximate JS-heap value, not OS RSS or a retained-object proof. Field mutation
timing includes queued Blockly event handling and rendering; timer gaps are a
separate main-thread responsiveness observation, not hardware input latency.

## Before: actual world-profile HSQLDB

The forwarding JDBC observer redirects only the compiler-owned connection-open
expression to isolated private file databases. All identity/schema checks,
cached-table DDL, query parameters, transaction helpers and reverse cleanup
remain in the generated script. Actual installed HSQLDB executes every observed
call with `hsqldb.write_delay=false`. The game world is never modified.

Twenty-one fresh JVM/database samples and 21 warm samples after three warmups
pass their value, SQL-only commit/rollback and zero-retained-resource assertions.
The memory-enabled module profile is measured; effect-journal performance and
native dialogue-load latency are not inferred.

| Operation | Cold p50/p95, ms | Warm p50/p95, ms | Connection opens / SQL calls |
| --- | --- | --- | --- |
| Full module initialization | 538.986 / 600.403 | 22.898 / 34.571 | cold 29 / 29; warm 25 / 25 |
| Set, increment, verified read | 11.682 / 14.668 | 2.947 / 3.875 | 3 / 3 |
| Commit, rollback, verified read | 10.646 / 12.938 | 4.214 / 6.244 | 3 / 5 |

Every acquired connection, prepared statement and result set closes. Counts
must be compared against the identical instrumentation/workload after changes;
do not remove ownership, durability, CAS, journal or reconciliation guarantees.
Receipt SHA-256:
`30aa235bf6fa739d0360900119d63b6ff7e181f85b1ef6358a5850d0744eb4b9`.

## After: compiler-owned SQL read batches — limited development evidence

The editor explicitly selects `NPCC_JDBC_READ_BATCH_V1` for its Worker, local
fallback, synchronous Lua export and native package export. Public compiler,
project and package API defaults retain the scalar profile and its independent
byte/source-map oracles; callers opt into batching with
`DIALOGUE_SQL_READ_BATCH_OPTIONS` as the third `compileDialogue` argument or
fourth `compileProjectDialogue`/`compileProjectPackage` argument. CLI
`compile`, `project-compile` and `project-pack` select that same profile only
with `--batch-sql-reads`; validation and duplicate flags refuse it before reads.
The lowering policy is not serialized business data, a storage-schema migration
or authoring provenance. Unknown SQL profiles block native output.
Frozen direct API/visual presentations also keep their independent executable-byte
oracles unchanged. The strict inverse accepts only complete owned reconstructions
of these profiles; altering a query, identity guard, cursor bound, NULL check or
helper still refuses the import. This is not a waiver for arbitrary module code.

The optimization groups PUBLIC legacy-table metadata, project-schema counts and
identity/version tuples. Exact typed Lua comparisons remain: SQL collation or
trailing-space equality must not weaken the stored identity/project contract.
Every module reopening rechecks actual data without a shared metadata cache.
The internal cursor helpers are bounded to 32 columns/256 rows and retain SQL
NULL holes, boolean false and numeric zero. The canonical maximum of 128 custom
tables plus 13 built-ins fits that bound without truncation. Nonempty legacy
tables, altered or missing markers and unversioned schemas fail closed without
assigning owners, deleting rows or silently reconciling them.

The identical original forwarding observer and workload suffix now measure 21
fresh JVM/database samples and 21 warm samples after three warmups. Connection
opening is the only redirected compiler expression; all real installed HSQLDB
operations and assertions remain in place. The source hash of the Java observer
matches the baseline. Every sample passes value, commit/rollback and zero-retained
resource assertions with the same world-profile durability setting.

| Operation | Cold p50/p95, ms | Warm p50/p95, ms | Connection opens / SQL calls |
| --- | --- | --- | --- |
| Full module initialization | 471.902 / 528.488 | 8.943 / 13.962 | cold 13 / 13; warm 9 / 9 |
| Set, increment, verified read | 9.340 / 10.921 | 3.363 / 4.978 | 3 / 3 |
| Commit, rollback, verified read | 9.228 / 12.274 | 4.563 / 5.706 | 3 / 5 |

Initialization reduces observed opens/SQL calls from 29/29 to 13/13 cold and
25/25 to 9/9 warm. Memory and transaction counts are unchanged. **Warm memory
p95 increases from 3.875 to 4.978 ms**: this run does not establish that every
operation is faster, nor does it establish the cause of that regression.
No ownership, ThreadLocal transaction, autocommit/schema, cleanup, CAS, journal,
reconciliation, durability or game-thread guarantees are removed. Effect-journal,
combined dialogue-load performance and whole-L14 budgets remain unqualified.

The eight `jdbc-batch` tests use project-owned existing Java fixtures and installed
libraries. They exercise real HSQLDB typed results/NULLs, rollback, exact identity
and schema mismatches, reopened data and all 141 PUBLIC table names at the maximum
canonical declaration bound. Explicit Lua resource doubles cover acquisition,
binding, cursor and cleanup failures, malformed bounds and unsafe numbers;
NULL/cleanup mutants must fail. Double coverage is not native-driver failure
exhaustiveness or generated-Lua branch coverage. Explicit policy tests check
IR/project/Worker/controller/package/actual CLI consistency, source-map shifts,
immutable inputs and refusal of unknown profiles. The initial full campaign
remains FAIL: four fixed canonical byte/source-map references changed and one
unnecessary fidelity branch was uncovered. Scalar defaults restore the original
contracts without changing their hashes/assertions; the visual audit now uses
its actual frozen presentation. The following broad gate requalifies that fix.
The subsequent 1,970/573/25 runtime/project/browser gates pass at 100% per file,
but a final cross-scope namespace check identifies an additional defect: Lua's
`function name(...)` can replace a same-named enclosing local. The shared hook
validator now protects all 87 private locals emitted by the complete persistence
profile, including four new batch helpers, driver/schema/transaction bindings
and existing storage helpers. Both scalar and batch compilation refuse conflicting
custom names at their owning `customEffect.name`; unrelated underscore-prefixed
callbacks remain allowed. Originals are retained, never silently renamed.
An independent actual-HSQLDB write/count oracle detects four deliberate helper
replacements when compiler admission is bypassed. Its eight-test owned campaign
passes all four coverage metrics at 100% with empty exclusions. The final
sequential candidate campaign also passes after this namespace correction:

| Gate | Passing tests | Files | Lines / branches / functions | Per-file coverage |
| --- | ---: | ---: | --- | --- |
| Application runtime | 1,971 | 229 | 49,713 / 14,822 / 1,336 | All four metrics 100% |
| Projects | 573 | 73 | 13,440 / 5,939 / 716 | All four metrics 100% |
| Browser Node drivers | 25 | 10 | 1,586 / 236 / 35 | All four metrics 100% |
| Performance harness | 6 | 6 | 333 / 199 / 34 | All four metrics 100% |

Each coverage gate keeps its blocking per-file 100% threshold and empty
exclusions. Browser-driver coverage does not imply coverage of the browser
bundle, and harness coverage is not acceptance of performance budgets. The
contract campaign also exits successfully, including Bash 159/159 logical
lines, 172/172 physical lines and 28/28 branches. The production build passes.
The runtime/project/browser summary SHA-256 values are respectively
`d96afa81fe811eead1d14e20412f327acb967ad20db80182e1e05838556848fd`,
`56d41ea9e3e097f2b08753105ab2e53699e121371d3b50efa97d9205614073ea`
and `cf36c0010aa608114aac6a07d41dae6e125511c02bbd189d5e773995615edee5`.
These receipts qualify the SQL-profile development candidate, not the whole
L14 lot, release, native-driver failure exhaustiveness or live-world behavior.

Private measured receipt: `after-jdbc-GHWXqC/results.json`, SHA-256
`59889161cabe4200268eea92c3f673d51da847d8a953a493a3c5ca7e3408dcb7`.
Its status is `OBSERVED_SQL_PROFILE_NOT_FULL_L14_QUALIFICATION`; no server/world
mutation, Java-source/JAR distribution, commit or publication accompanies it.

An additional installed-LuaJ/native compatibility campaign combines **all twelve**
unchanged 250/1,000/5,000-node balanced/chain/shared/conditional graphs with 128
custom table declarations and the explicit batch profile. Independent original
complete graph and real FSM-attachment oracles pass in every JVM. Only native
world URL resolution is redirected to isolated memory HSQLDB; graph input and
native assertions are unchanged. This is combined compatibility, not a new
performance workload, visual import acceptance, active-world lifecycle test or
retention measurement. `scaled-sql-g8lGSK/results.json` SHA-256:
`d2e73a7329e44fe448ebaf46ebe70fb9bb487436c473584fb1b16f3c3db33f11`.

## Actual LuaJ and native scaling investigations

Twenty-two original Lua probes execute on the selected installed LuaJ. Both
JSE-only and the game/full-library classpaths resolve the relevant classes to
the same JSE JAR and produce matching outcomes. Nested-function 198 locals
pass, 200/201 reject; this does not contradict or replace the separately
qualified flat native `create` boundary. Call-register, upvalue, constant and
syntax-depth probes are independent; a local-limit failure in an upvalue probe
does not establish an upvalue ceiling. Bounded helpers with 250/1,000/5,000
assignments compile and execute. These are limit probes, not native performance
acceptance or production exports.

An original table/32-statement-helper prototype preserves complete fixed graph
edges. The unmodified native factory passes 11/12 cases but overflows its stack
for the 5,000-node chain. Native FSM attachment has two additional recursive
walks, so construction alone is insufficient.

The next private prototype uses two original in-memory subclasses, with no new
JAR or proprietary Java distribution: factory construction and the initial
VoidState's FSM walks use explicit DFS frames. Native state construction,
`simpleAdd`/`hookAdd`, structural factory transitions and ordinary TextEntry/
DialogTextState classes remain native. Eight 250/5,000-node topology cases pass
their independent graph and real FSM-attachment oracles, including the chain.
Four 250-node differentials pass identity-bijection checks of **all** transition
maps/arguments, native durations/answer order/Goodbye, all 250 direct markings,
machine initialization/ownership and independence of two invocations.

These original prototype results are **not production qualification**. The later
actual-compiler wait and admission controls are recorded separately below;
adversarial topology cases and complete semantic consumer integration remain
required. The first retention control uses a single still-live compiled
script across all loads and fails with two surviving weak samples out of 100,240:
the last retired load's SimpleBindings and create LuaClosure. This failed
shared-owner experiment remains separate and must not be relabeled PASS.

The actual `DialogSystem.load` path creates an engine/compiled script for each
load. With that ownership, both 5,000-node chain and conditional probes pass:
20 retired loads collect all 100,240 weak samples, a live owner keeps all 5,012
samples alive, and explicit release collects that live cohort as well. Every
native state plus system/machine/AI/bindings/create closure is sampled. This is
isolated sampled collection, not a live-server lifecycle or global heap bound;
it gives no permission to add a process-wide compiled-script cache.

## Integrated compiler/import foundation — development evidence only

The actual emitter now selects the same bounded-construction threshold for API
and visual authoring: at most 128 calculated simultaneous locals before switching
to per-create node/hook/message tables and at most 32 construction statements per
anonymous helper. This does not increase the measured 200-local LuaJ guard or
permit arbitrary custom functions to exceed native register/bytecode limits.
Node and declaration source maps continue to refer to physical generated lines.
The two original Lua-only factory/root adapters validate owned fields and reused
generated classes against the installed native ABI. No Java source or added JAR
is required by the distributed program.

The strict AST inverse admits only the complete exact emitted runtime at actual
top-level AST boundaries and the closed table/helper grammar. Authored strings,
ordinary comments and retained originals are not rewritten. The separate bounded
AST budget is 250,000: measured 5,000-node shared/conditional output requires
230,113/210,926 nodes. Source-byte, business-node and helper-size bounds remain
unchanged. Disabled single-line draft payloads use the same closed grammar.
Unknown executable statements still produce refusal or conversion issues.

Scaled imports now use `npc_graph_root`, `npc_graph_node`, `npc_graph_choice`
and `npc_graph_ref`: each definition is unique, choice/action targets are explicit
local references, and target identities are not derived from Blockly block IDs.
The registry, source ledger and editor contracts cover all **105** current blocks;
the original 97 historical classifications remain unchanged. Derived generator
indexes/queues do not replace node/attachment/hook checks in the semantic adapter.

`test/parser-scaled-construction.test.ts` round-trips all twelve fixed workloads
through real headless Blockly. Each initial 250/1,000/5,000-node case passes full
node identity, root, duration, ordered choice/reaction and typed-condition
assertions, followed by strict reimport of regenerated Lua. These are correctness
checks, not rendered-browser latency or complete project workflow qualification.

Private `integration-5ZYFnl/results.json` records all twelve **actual compiler**
outputs passing the independent native graph and real FSM-attachment oracles on
the selected JVM 21. The earlier `integration-x3Tu4X/results.json` is a failed
ABI integration attempt (wrong `StateInterface` package); it remains separate,
not relabeled PASS. Reference sources confirmed the installed contract uses
`org.schema.schine.network.StateInterface`.

Private `production-retention-0plGzh/results.json` applies the unchanged ownership
oracle to actual compiler output for chain/conditional 5,000-node cases. Each
passes 21 opens, collection of all 100,240 retired weak samples, preservation of
5,012 live-control samples and their collection after explicit release. This
does not qualify waits, arbitrary author Lua, whole-process heap budgets, live
server lifecycle or a shared compiled-script cache.

The earlier integration receipt also records two unsuccessful project consumers:
typed-condition source was preserved/blocked by the text-only Lua project grammar,
and the 5,000-node shared workload exceeded its 10,000-entry text collection.
Those historical refusals remain failures, not successful or truncated imports.
The subsequent `test/project-scaled-import.test.ts` campaign now admits all twelve
complete workloads, serializes/reloads them, and independently checks every node,
ordered edge, predicate, root and text identity. Predicate import proves the full
canonical function and result guard; forged bodies, arguments and attachments
remain blocked without executing Lua. The importer uses node indexes rather than
repeated linear node lookup. This is not full rich editor projection qualification.

Project collections still cap nodes and choices separately at 10,000. Localized
texts have an explicit 20,000-entry limit, their combined capacity: every node and
choice keeps an independently editable text, even when labels are identical.
The 32 MiB document, 200,000-object and 512-depth limits are unchanged. This schema
admission correction is separate from the frozen latency/RSS performance budgets;
none of those performance acceptance thresholds is raised.
The earlier complete project gate subsequently passed **550 tests** and 100% lines,
branches, statements and functions per file across **68 files** (12,865 lines,
5,679 branches), with the existing empty exclusion set and blocking `--100`.
Receipt: `coverage/projects/coverage-summary.json`, SHA-256
`c4f6732ce988f123655569f1c3b5e675e95a7a69ee03ad949c6cebf81cbe3c58`.
The first campaign passed its assertions but failed at 97.86% importer branches;
four additional counter-cases close those gaps without changing the threshold.
`npm run build` and the 32 documentation tests also pass. This is project-scope
qualification of that earlier source cohort, not the complete L14 release gate.
The first global runtime coverage campaign was interrupted after exposing the
common generator-bookkeeping regression, before all tests completed. Its partial
coverage report is **not** current qualification. The later completed candidate
campaign below supersedes it for runtime/project coverage, not for release acceptance.

A subsequent focused campaign completes **160 assertions/tests** and reaches
100% statements, branches, functions and lines per file for the three new
`NativeConstructionImport`, `NativeConstructionLayout` and `NativeScaleRuntime`
TypeScript components, with `--all`, an empty exclusion set and a blocking
`--per-file --100` check. Its report is
`coverage/scaled-construction-development/coverage-summary.json`. This does not
certify Lua branches merely because the Lua template's TypeScript function is
covered, or replace coverage of existing emitter/parser/UI paths and native
collision/access/wait assertions.

## Rich linked consumers and native admission — preceding foundation receipt

`test/project-scaled-projection.test.ts` exercises five complete 250-node graphs
through actual Blockly, full business-graph bijection, capture, serialization/
reload and cacheless reconstruction. A dynamic display is independently reachable,
whether its reader or destination is visited first; its optional localized
Continue belongs to the display definition. The reader keeps distinct provenance.
Quest status routes reference a separate offer menu and quest-start action rather
than duplicating their subtrees. Paid activation references its explicit pending
confirmation, including shared success/already-active destinations. Each graph
keeps all 250 nodes; incomplete references and ambiguous continuations are refused.
Status-only labels/tooltips are checked in all six interface languages.

`test/parser-scaled-consumers.test.ts` adds menu/objective metadata, disabled
choices, scope ambiguity, unsupported continuations, missing condition routes,
orphaned display arrays and contextual message captures. The orphan counterexample
retains **252 nodes**: removing the old choices would accidentally shrink it into
the legacy profile and would not test the intended scaled refusal.

On the unchanged integrated source cohort, `npm run build` succeeds and both
blocking, empty-exclusion, per-file `--100` campaigns terminate with exit 0:

| Scope | Passing tests | Files | Lines | Branches | Functions |
| --- | --- | --- | --- | --- | --- |
| `test:coverage:runtime` | 1,946 | 226 | 49,139/49,139 | 14,633/14,633 | 1,305/1,305 |
| `test:coverage:projects` | 560 | 69 | 13,087/13,087 | 5,755/5,755 | 685/685 |

Every file also has 100% statements/functions. Report SHA-256 values:
`coverage/dialog-runtime/coverage-summary.json` =
`1caccc972ef4e71ddc2fe7c68dfae5a3c4632d1e7e8fef87d38b6d0df43b8edf`;
`coverage/projects/coverage-summary.json` =
`e85e2464a64204cd2826bf2cbfcb8bd0a5d2d28f1b70d9ee6f5322597ed1b2f9`.
The preceding completed runtime attempt remains **FAIL** (1,935 passing, three
failed assertions): two expected the previous generator/compiler behavior and one
expected a diagnostic at a later validation phase. Their corrected assertions
retain state shape, exact native node/attachment counts and specific refusal codes;
no coverage threshold, exclusion, truncation or semantic oracle was weakened.

Private `scaled-waits-jWOUZ7/results.json` checks the actual compiler on
250/1,000/5,000-node chains containing a typed wait and all four outcome routes.
An independent complete graph oracle checks every native node/edge and real FSM
attachment. The unchanged original L13 wait fixture additionally checks native
entry/completion, two actors, lifecycle guards and sampled abandoned script/
handler collection on each output. All six JVM runs exit 0. This is isolated
synthetic membership, not live-world acceptance, all-object heap bounds or a
performance measurement. Receipt SHA-256:
`c69abc0533e58d9920fad586b7a2daabecfb59187cc6dd5467ad1556b03700e3`.

Private `scaled-admission-ZSPqKM/results.json` retains four expected negative
JVM exits for native field type/modifier mismatches and incompatible factory/root
class markers; no graph-completion marker may escape. A fifth case uses the
selected JVM's actual field-access permission denial: admission fails before a
callable `create` is installed, and restoring permissions admits the unchanged
script. These five controls pass. They are not exhaustive ABI collision,
missing-dependency or adversarial topology qualification. Receipt SHA-256:
`5c1e9562c7533b82e7c17b33c6e4553780c41f3d77b64281b44a25ef408607c3`.

Original game Java sources/libraries remain outside repository artifacts. The
isolated Java fixtures are project-owned test code referencing the installed
libraries; the exported program still needs no Java source. No server restart,
world mutation, commit, hosted-preview update or publication accompanies this receipt.

## Owned read snapshots and invocation indexes — 2026-10-08

A Chromium CPU diagnostic identifies repeated admission of the same session
bytes as a main-thread cost: the 1,000-node edit profile attributes about
1.88 seconds of self time to `assertProjectJson` and 1.52 seconds to UTF-8
encoding. These are sampled diagnostic costs, not percentile qualification.

The session now holds one internal parsed snapshot keyed by its exact owned
serialized bytes. Each public read returns a fresh detached clone. A changed
byte string replaces the cached snapshot on the next read; a new session owns
an independent cache. Imports, updates, checkpoint validation, saved recovery,
history and service-authorization checks still use their admission paths.
Invalid business drafts are not silently repaired. A red/green read-count
counter-test verifies reuse, borrowed-object isolation and refresh after edits,
undo and redo; the previous implementation reparsed every unchanged read.

Workspace/context merges index existing texts, variables and service owners
locally, while replacement-ID sets preserve the original collection order.
Projection indexes nodes and choices only after admission and detachment from
the caller-owned allocator. Semantic comparison indexes display targets,
texts, namespace and opaque owners; first-declaration semantics and the
existing collection-order continuation rule are retained even for invalid
drafts. Visual display checks use local target indexes. The authoring overview
groups outgoing edges once without reordering or dropping unresolved edges.
Simulator node lookups are indexed per privately decoded dialogue, not merely
by node ID; overlapping IDs, borrowed-input mutations and restart are tested.
Mutable world ports, pending wait jobs and lifecycle membership remain checked
against their actual owners, never served from these indexes.

The same original balanced workspace hashes, 2N−1 physical Blockly blocks,
French locale, file-open route, viewport and CPU-profiler observer were used
for one diagnostic sample before/after. Completion waits for the current
preview revision, not merely an empty file input. The 30-second observer limit
is unchanged. This campaign is **not** the required 21 cold/21 warm runs with
three warmups, and CPU profiling adds overhead:

| Nodes / physical blocks | Import before / after, ms | Edit before / after, ms | Edit maximum timer gap before / after, ms |
| --- | --- | --- | --- |
| 250 / 499 | 2,617.3 / 2,027.2 | 1,630.9 / 1,190.8 | 1,418.5 / 930.4 |
| 1,000 / 1,999 | 10,824.8 / 7,822.0 | 6,928.5 / 4,986.7 | 6,141.5 / 4,346.2 |
| 5,000 / 9,999 | Observer timeout before and after | Not observed | Not observed |

Both smaller tiers retain all business nodes, rendered blocks and native
output with no browser errors. Both 5,000-node attempts exit nonzero while
waiting for import/preview completion; their logs remain failed evidence,
not accepted timings or proof that the graph cannot execute. No p50/p95,
100-ms input responsiveness, whole-L14 budget or universal speedup is claimed.
Capture/projection still block the main thread and require further work.
Private diagnostic directory: `/tmp/npcc-l14-indexing-20261008-ewEQMzs4`.

The integrated candidate campaigns terminate successfully:

| Gate | Passing tests | Files | Per-file coverage |
| --- | ---: | ---: | --- |
| Application runtime | 1,974 | 229 | All four metrics 100% |
| Projects | 575 | 73 | All four metrics 100% |
| Simulation | 75 | 26 | All four metrics 100% |
| Authoring | 73 | 27 | All four metrics 100% |
| Browser Node drivers | 25 | 10 | All four metrics 100% |
| Installed native simulation differentials | 4 | 1 driver | All four driver metrics 100% |
| Performance harness | 6 | 6 | All four metrics 100% |

These scopes keep empty exclusions and unchanged blocking per-file thresholds.
The application summary SHA-256 is
`507ac7045e273e5480e8c9eb251ae13b240b6edba32b663f24055ca766b92f25`;
projects/simulation/authoring summary hashes are respectively
`fbc696d2b3e92f5083ac99cbd1c8459d0cd8d01ab55d86ac44ea2064c6fa2089`,
`d80d18119af999e25d51e3774e45228bcde7a4b5dae971faa533d6bd0c828d80`
and `c7a334a3000249d54f1dd621ac1f5f4807a3d5afe612dd5314fffa4d882d9879`.
The four native comparisons retain independent payment, inventory, numeric,
receipt, saved-player and replay-barrier oracles. They use isolated installed
methods and explicit failure/capacity boundaries, not an active-world test or
atomic-save certificate. Driver coverage is not generated-Lua/native-library
coverage. The production build passes; older SQL/Worker receipts remain historical.
No whole-L14 performance or release qualification is inferred from these gates.

## Full asynchronous capture and panel refresh — 2026-10-08

The next integrated batch moves the complete private Blockly workspace capture
to an embedded, pinned browser-core Worker. It receives immutable serialized
project/workspace bytes, the explicit dialogue, script name, exact UI locale and
a host-allocated identity prefix. It runs the existing capture adapter, never
authored Lua, Java or a reduced graph. Events stay disabled through workspace
disposal: the initial real Worker attempt otherwise required a DOM event transport
(`createElementNS`) at disposal. The quiet-lifetime probe preserves exact semantics
at 250, 1,000 and 5,000 balanced nodes, without inventing a DOM implementation.

Returned data still goes through normal host project admission, project/dialogue
identity checks, stable namespace protection, session service authorization,
history and ordinary durable storage. The host verifies the actual live workspace
and originating owner/generation before committing. Reentrant publication guards,
new edits, selection, history, manual captures and cancellation cannot admit an
obsolete result. Scoped synchronous localization preserves all six synthetic
label languages without changing stored user preferences.

Each capture client owns one Worker/job and no completed business-result cache.
Another event can adopt an in-flight result only for identical complete project,
workspace, name, dialogue and locale bytes. Both identity prefixes were allocated
by the same host; adoption retains the first job's fresh identities, not foreign
authority. Changed inputs terminate busy work. Missing/CSP-denied Workers, failed
construction/posting, malformed replies, transport errors and a 30-second silent
bound use the identical checked capture locally. Actual browser tests cover
unavailable and denied Workers during full 250-node edits, not only file opening.

Preview preparation waits for capture admission. Pending edits are shown as
pending immediately; refused service edits retain the authoritative uncaptured
workspace guard and do not publish an old script as current. Top-bar Lua/project
exports synchronously supersede pending capture. Cached-page restoration recaptures
the live workspace before preview. Unchanged autosave acknowledgements avoid
rebuilding all four panels: the view stamp includes complete business bytes,
actual workspace, selection, diagnostics and unapplied JSON state. It is a view
refresh guard, not a business/admission cache.

The real Worker differential checks all twelve fixed tier/topology combinations
and every shipped example in all six locales against exact serialized canonical
capture, with complete graph identity comparison for the fixed corpus. Independent
service override, private originals, blocked opaque input, stale result, manual
export and cached-page browser recipes remain required. These are scoped
correctness checks, not native-library coverage, 21 cold/21 warm performance
acceptance, an offline release or whole-L14 qualification. The private candidate
logs and failed attempts are under `/tmp/npcc-l14-capture-20261008-Demu1c0y`.

The exact preceding CPU observer is replayed with only its private output directory
changed. Complete balanced inputs, French locale, current-preview completion,
viewport and 30-second bound are unchanged. This remains one profiled sample per
tier, not the frozen percentile campaign:

| Nodes / physical blocks | Import preceding / capture batch, ms | Edit preceding / capture batch, ms | Edit maximum timer gap preceding / capture batch, ms |
| --- | --- | --- | --- |
| 250 / 499 | 2,027.2 / 1,707.9 | 1,190.8 / 1,487.0 | 930.4 / 755.9 |
| 1,000 / 1,999 | 7,822.0 / 6,662.7 | 4,986.7 / 6,013.5 | 4,346.2 / 3,467.7 |
| 5,000 / 9,999 | Observer timeout in both batches | Not observed | Not observed |

The smaller imports preserve all nodes/blocks and native output, both edits
preserve their requested field, and no page errors are observed. Total edit
latency **regresses in these samples**, even though the largest observed timer
gaps decline. Neither the 100-ms input budget nor a universal speedup is claimed.
The 5,000-node timeout is failed observation evidence, not an accepted timing or
proof that the headless graph cannot execute. The initial data-URL observer loader
also fails before measurement; its log is retained separately.

The 1,000-node sampled main-thread profile attributes about 982 ms to host
`captureAsync` work (including about 661 ms to ordinary session update), and
2,117 ms to `refreshView` (about 1,978 ms in the four-panel callback). Five
`businessDraft` calls still check actual workspace and re-admit/serialize full
business context; their sampled self costs are roughly 105–123 ms each. These
remaining host admission/view costs, large import/render work and exact workload
measurements still require joint treatment. Worker time is not presented as
main-thread CPU. The raw profiles and sampled analysis are retained with the logs.

The integrated candidate gates finish with terminal exit 0:

| Gate | Passing tests | Files | Per-file coverage |
| --- | ---: | ---: | --- |
| Application runtime | 1,992 | 229 | All four metrics 100% |
| Projects, including capture adapters | 589 | 77 | All four metrics 100% |
| Simulation | 75 | 26 | All four metrics 100% |
| Authoring | 73 | 27 | All four metrics 100% |
| Browser Node drivers | 27 | 10 | All four metrics 100% |
| Installed native simulation differentials | 4 | 1 driver | All four driver metrics 100% |
| Performance harness | 6 | 6 | All four metrics 100% |

The production build and 32 documentation tests also pass. Runtime/project
summary SHA-256 values are respectively
`3060bb4646ea0d47252c1c4b9ba77de0e25ee8742af65d3284dd2d7ef7367586`
and `086ac49b01a586bd23af7cc2165cf309e560487ce66e75427d8e4db4b200a146`;
the browser-driver summary is
`a1e6cf40eec8e122fc18d66d772d5cfb2e09346e3041bc90924dbf4a9ef9bc09`.
Empty exclusions, blocking thresholds, native oracles, fixed corpora and budgets
are unchanged. The native comparisons use isolated installed methods with actual
payment/inventory/number/receipt/save/replay-boundary observations, not the active
world or an atomic-save certificate. Node driver coverage is not Java-library or
generated-Lua coverage.

Earlier failed attempts remain explicit: two scheduler RED cases preceded the
async implementation; malformed workspace input retains a blocking opaque
original rather than throwing; a new test accidentally reused a project identity
for its opaque fixture and was corrected. The real browser exposed duplicate
in-flight capture and a preview-guard regression, both corrected without relaxing
the service oracle. Its fallback edit observer now awaits the new preview revision,
not a previously clean state before Blockly dispatch. The first full runtime run
has 1,992 passing tests but fails the per-file function threshold for unexercised
`main.captureNow`; the actual entry-point manual capture closes that gap, then the
complete replay exits 0. No test timeout, exclusion, budget or reference assertion
is changed to classify those earlier attempts as passing. Six protected user files,
installed library hashes and the branch HEAD remain unchanged. No commit, hosted
deployment or active-server/world mutation is performed in this batch.

## Private business views and bounded focus restoration — 2026-10-08

The next view batch addresses the five repeated full business reads seen in the
preceding CPU sample. One UI-owned cache retains only the last raw JSON admission
result, keyed by the complete exact byte string. Changed bytes still use ordinary
`loadNpcProject` shape and semantic admission, including unapplied JSON. Invalid
documents and semantic diagnostics are retained as refusals/diagnostics, never
repaired into a valid project. Every returned project and diagnostic array is a
fresh detached copy; this is not a second business store or an edit authority.

Business controls still check the actual live Blockly workspace before every
read, even before asynchronous event dispatch, plus current identity, legacy
availability and the unapplied JSON base. The CAS key compares complete primitive
components: epoch, explicit dialogue, complete current/draft JSON, actual complete
workspace JSON, dirty/base state and editability. Compact immutable opaque tokens
replace the former giant JSON token containing repeated whole-project strings.
Tokens have private reference identity, not a serialized revision ordinal: two
independent editors, clones and reloads cannot supply each other's CAS token.
Returning to an older observed key cannot resurrect its old token.
Import/update/checkpoint/recovery/service authorization is unchanged.

The text panel refresh renders its form and full report from one guarded detached
snapshot; explicit checks still obtain the current snapshot. Explorer, graph and
diagnostic rendering collect local first-occurrence entity maps as they create
buttons, restoring focus and scroll without scanning every rendered DOM button or
turning arbitrary entity IDs into CSS selectors. Duplicate graph destinations and
filtered-out focus remain tested. Inspector rendering takes one current owned
project snapshot instead of requesting the same clone twice.

Counter-tests exercise exact-byte read reuse, borrowed-object isolation, complete
key changes/reversion/length, blocking malformed and semantic drafts, live edits
before event dispatch, one text-report read and duplicate/missing focus targets.
The initial two read-count tests fail against the old implementation. A new
semantic-error fixture initially lacks the required `npcRef` field; its shape is
corrected while preserving missing references and their diagnostics. The first
whole projects campaign passes assertions but fails 100% function coverage for
the new parse-counter port, which cached reads no longer call. Explicitly arming
that counter fixes the test itself; no threshold or exclusion changes. Both failed
logs are retained under `/tmp/npcc-l14-business-20261008-vThbtAlU`.

The initial browser campaign passes 26/27 assertions but fails the restored
winning-tab Lua assertion: its reload observer waits for committed project data,
not asynchronous preview completion, and reads the initial placeholder output.
Recovery now uses the same completed/current-preview readiness boundary as the
other browser drivers. Winning/losing content, exact durable records, quota and
rollback assertions and original timeouts remain unchanged. The two recovery
recipes pass their targeted replay; the first failed full browser log and coverage
remain evidence, not a candidate PASS.

A final owner counter-test then reproduces two RED failures: string revision
ordinals collide across independent caches and across two real editors of the
same project identity with different data. The preceding scoped gate receipt is
therefore not an acceptable final candidate after that audit. Immutable opaque
reference tokens now replace ordinal strings; foreign editors and cloned tokens
cannot supply the originating view's identity. The final scoped replay and its
fresh CPU observations are under
`/tmp/npcc-l14-business-owned-20261008-4Al039b5`; the owner RED logs remain in the
preceding directory. No source/admission guard or service oracle is weakened.

The current projects and authoring gates terminate successfully at 100% lines,
branches, functions and statements per file, with empty exclusions and unchanged
blocking thresholds: 597 tests/79 files and 74 tests/27 files respectively. The
production build passes. These are scoped view candidate gates, not a replay of
all application/native/release campaigns. The complete browser replay also exits
0: 27 tests/10 Node driver files at 100% for all four metrics per file. Its 48 real
capture Worker comparisons retain all twelve fixed graphs and six examples in six
locales with exact canonical serialization. Driver coverage is not generated-Lua
or installed-Java-library coverage. No performance PASS is inferred from these
read-count or coverage checks. L14, L15-A and L16 remain open.

The exact preceding CPU observer is replayed with only its private output
directory changed: identical complete balanced inputs, French locale, viewport,
current-preview completion and 30-second limit. One profiled sample per tier gives:

| Nodes / physical blocks | Import capture / view batch, ms | Edit capture / view batch, ms | Edit maximum timer gap capture / view batch, ms |
| --- | --- | --- | --- |
| 250 / 499 | 1,707.9 / 1,466.4 | 1,487.0 / 1,289.8 | 755.9 / 608.7 |
| 1,000 / 1,999 | 6,662.7 / 5,590.3 | 6,013.5 / 5,065.6 | 3,467.7 / 2,590.5 |
| 5,000 / 9,999 | No accepted complete observation | Edit/preview observer timeout | Not observed |

The completed tiers retain every node/block, accepted native output, requested
edited field and zero browser errors. The final 5,000-node observer reaches the
edit stage, then exits 1 waiting for its current preview. The original driver does
not archive import metrics before the later edit failure; its import CPU profile
proves that stage was reached, not a validated import timing/count receipt. A
separate single-tier replay adds immediate import-metric logging without changing
workload or timeouts, but expires at the import/preview wait before producing those
metrics. Both attempts remain FAIL; no accepted 5,000-node time/count or edit result
is reconstructed from a partial profile. The extra replay's `before` argument is
only an isolated output-file label, not a before-source baseline. These are
CPU-profiled single samples, not 21 cold/21 warm runs with three warmups or p50/p95
acceptance. The 100-ms target remains exceeded; no universal speedup is claimed.

The sampled 1,000-node profile attributes about 1,187 ms to `refreshView` and
1,054 ms to its four-panel callback, compared with 2,117/1,978 ms in the preceding
sample. Host `captureAsync`/ordinary session update remain about 1,019/687 ms.
Focus restoration still has about 209 ms sampled self time despite removing DOM
collection scans; its scroll/layout work is not qualified as faster. Large render,
host admission and complete performance/resource recipes remain necessary. Raw
profiles and `after-profile-analysis.json` are retained in the private directory.

Current projects/authoring/browser-driver summary SHA-256 values are respectively
`a9d0747c7cff5c7f3ec0e3028a6f2bcfc80cc11354f53748ee38bcbab1f61365`,
`3de0b5cdbe535af592cca39d92b780ba74b45df1af632983840846bd24616883`
and `96a642d0f1a4e1967b45f2de188c27657c2f69db37ec341a7550a6594b6344d3`.
The 32 documentation tests and whitespace check pass. Whole-runtime/native
campaigns above remain their historical receipts, not replayed candidate gates.
No game restart, world mutation, external Java source inclusion, commit, hosted
deployment or release accompanies this scoped view batch.

## Private session admission and owned row updates — 2026-10-08

The preceding 1,000-node sample identifies about 687 ms in ordinary session update
and 209 ms in focus/layout restoration. This batch removes repeated admission of
the same private candidate within that invocation. New update bytes still pass
the complete serializer and `loadNpcProject` shape/semantic boundary. The source
comes only from the session-owned exact-current-byte read snapshot, which is never
exposed directly. Public reads remain fresh detached clones. The existing pure
service authorization still runs against both admitted snapshots. Identity,
generation, history bounds, canonical serialization, receipt validation and
normal storage/recovery ports are unchanged.

The private commit helper can receive the candidate it just admitted; no public
"already valid" flag or Worker-supplied certificate can bypass validation. Prepared
history and replacement also keep their existing full admission/authorization and
post-await generation checks, using only their private admitted candidate at
commit. Undo/redo and raw recovery still use normal admission. The old public-read
counter oracle is unchanged; a new RED/green counter proves that a warm-source
update parses exactly its complete new candidate once, without re-admitting the
source or candidate at commit. Caller mutations cannot poison that candidate.

The full authoring index and diagnostics are still computed on each refresh.
Only inert DOM rendering uses a cache: complete rendered row descriptors, owner
(project/dialogue/container), occurrence-keyed IDs, and actual owned node parents.
Unchanged rows remain attached instead of rebuilding every graph/explorer item.
Changed rows are replaced; genuine order changes move the correct owned row;
retired rows are removed. Duplicate invalid IDs keep distinct occurrence slots,
not a last-ID-wins map or truncated list. First rendered focus targets, selection,
missing/opaque/disabled flags, all edges and localized chrome remain represented.

No business edit, service permission or navigation admission is cached by a DOM
signature. Event handlers still select through the current index and guarded
dialogue route. New owners/containers rebuild their rows; detached/foreign DOM
and partially rendered failures cannot acknowledge an old row as current. The
cache holds only the current row set, not retired projects/history or world data.
Stable renders perform no DOM mutations or unnecessary scroll/focus writes.

Initial counter-tests fail for repeated admission and full DOM replacement. The
new candidate-mutation fixture initially shares the original presentation through
a shallow rename; cloning that fixture corrects its oracle without changing the
existing tests. Positional row reuse initially fails because real capture can
change node order: occurrence-keyed reuse fixes that case while preserving every
ordered duplicate. Four renderer tests cover complete updates, reorders, deletion,
duplicates/arbitrary keys, owner/container isolation, detached/foreign DOM and
partial build failure. Real editor integration covers edits, selection, focus and
foreign-project ownership. Logs and source receipts are under
`/tmp/npcc-l14-render-admission-20261008-Xuqsu3Sv`; the initial RED log is
`/tmp/npcc-l14-render-admission-red.log`.

The complete projects and authoring gates terminate with exit 0: 598 tests/79 files
and 79 tests/29 files, respectively, at 100% lines, branches, functions and statements
per file, with unchanged blocking thresholds and empty exclusions. These scoped
gates are not whole-runtime, native-library, frozen-performance or release PASS.
L14, mandatory L15-A offline distribution and L16 remain open.

The production build and complete browser campaign also terminate with exit 0:
27 tests/10 Node driver files, 100% lines, branches, functions and statements per
file. All 48 real capture Worker comparisons remain exact on twelve fixed graphs
and six examples in six locales. Those driver/capture checks do not qualify native
library coverage or performance percentiles. The first grouped command is rejected
by an automatic permission-review deadline before process creation; retrying the
authoring gate alone succeeds. No missing/running test process is restarted.

The exact preceding CPU observer, changed only in its private output directory,
uses the same complete balanced inputs, French locale, viewport, current-preview
completion and 30-second limits. One profiled sample per tier gives:

| Nodes / physical blocks | Import preceding / batch, ms | Edit preceding / batch, ms | Edit maximum timer gap preceding / batch, ms |
| --- | --- | --- | --- |
| 250 / 499 | 1,466.4 / 1,520.3 | 1,289.8 / 1,242.9 | 608.7 / 526.2 |
| 1,000 / 1,999 | 5,590.3 / 5,916.9 | 5,065.6 / 4,791.8 | 2,590.5 / 2,077.5 |
| 5,000 / 9,999 | Current import/preview wait times out | No complete accepted measurement | Not observed |

Both completed tiers retain all nodes/blocks, accepted native output, edited fields
and zero browser errors. Imports regress in these samples even though edit elapsed
times and timer gaps decline. The 5,000-node observer exits 1 at its import/preview
wait; no successful time/count receipt is reconstructed from that failure. This is
not 21 cold/21 warm runs with three warmups or a p50/p95 acceptance campaign.
The frozen 100-ms target is still exceeded; no universal speedup is claimed.

The sampled 1,000-node main thread attributes about 787 ms to host `captureAsync`
and 452 ms to ordinary session update, compared with 1,019/687 ms previously.
`refreshView`/its four-panel callback are about 946/801 ms versus 1,187/1,054 ms.
Large import/projection, remaining admission/serialization, full highlighting,
layout, native recipes and retained-resource budgets still need qualification.
Raw profiles and `after-profile-analysis.json` remain with the candidate logs.

Projects/authoring/browser-driver summary SHA-256 values are respectively
`942000946b74c7c5e444b8cd4da2f4f040fa49d9cb0a4823ab68a31a366a1286`,
`966b71c0814d4d60d4007e47142937f7cd895ba40aba347b2d43e26014d5d73f`
and `55b44c5424ac84c79c85bcfd17463f61c1bc96b34ca081408f015328c3571d4e`.
Whole-runtime/native campaigns remain their historical evidence, not current
replayed gates. No active game restart/world mutation, external Java source,
commit, hosted deployment or versioned release accompanies this scoped batch.

## JSON validation and grouped panel layout — 2026-10-08

The import CPU profile still identifies repeated JSON safety/shape admission,
UTF-8 byte-array construction and layout between authoring panels as substantial
main-thread costs. This batch changes those paths without removing admission,
normalizing invalid drafts or reducing the complete workload:

- `assertProjectJson` reads the complete own descriptor map once, retains every
  accessor/non-enumerable/unsafe-key/symbol/prototype refusal and checks array
  density against its own descriptors, including the required length descriptor.
- Shape validation reuses stateless regular expressions owned only by its
  module-private executable shapes. Every incoming value is checked afresh;
  public schema copies and project DTOs cannot become cache owners.
- UTF-8 transport/JSON/pretty-export budgets first use the exact lower/upper
  bounds of one/three bytes per UTF-16 code unit. A surrogate pair contributes
  four bytes for two units; an unpaired surrogate contributes three replacement
  bytes. Only the ambiguous interval needs the original `TextEncoder` decision.
  No buffer or admission result is retained, and the actual byte limit is unchanged.
- Full authoring refresh captures all panel positions before row mutation, then
  restores focus/scroll after the graph, explorer, diagnostics and inspector are
  rendered. Search-only refresh retains the immediate restoration path. No row,
  duplicate occurrence, graph edge or permission check is omitted.

New counter-tests check cold/private pattern ownership independently of suite
order, alternating accepted/refused values, hidden array accessors without any
getter execution, exact Unicode boundary decisions and actual encoder calls in
the ambiguous interval. The DOM test observes real replacement and insertion
through connected Blockly edits, asserting reads-before-writes and restoration
after all row writes while keeping the original focus/scroll and navigation
assertions. The initial pattern counter-test fails before optimization (48 new
patterns instead of zero). Initial broader gates also reveal a test cold-owner
assumption and an unexercised insertion counter; these are corrected by a fresh
private owner and a real connected branch, not changed production oracles.

Private investigation receipts are under
`/tmp/npcc-l14-json-validation-20261008-y5k19tHN`. The unchanged primary diagnostic
observer, with only its output directory changed, gives the following single
profiled observations on the integrated UTF-8 variant:

| Business nodes / physical blocks | Previous import/edit, ms | Current import/edit, ms | Current edit timer gap, ms |
| --- | --- | --- | --- |
| 250 / 499 | 1,520.3 / 1,242.9 | 1,351.2 / 992.6 | 390.8 |
| 1,000 / 1,999 | 5,916.9 / 4,791.8 | 4,975.0 / 3,542.0 | 1,756.5 |
| 5,000 / 9,999 | Import observer timed out | Import observer timed out | Not accepted |

The original 30-second observer timeout remains a failure, not a fabricated
duration/count. A separate diagnostic replay of **only** the complete 5,000-node
case subsequently finishes with accepted import/output/count/field oracles:
30,012.8 ms import, 29,574.6 ms edit, and 13,627.1/12,632.1 ms import/edit timer
gaps. That replay retains the fixed input SHA-256 and original timeout but changes
the loop to the single target and archives the CPU profile on failure. Its
successful result does not replace the failed primary run or establish a p95,
repeatability, retained-resource or frozen-budget PASS. It was launched to retain
a failure profile, but succeeds in this one observation; the receipt describes
the actual outcome rather than the intended one.

The complete import CPU profile from that targeted replay attributes 7,603 ms
inclusive to project loading, 4,851 ms to JSON safety traversal, 4,707 ms to real
Blockly loads and 5,490 ms to the four business-panel refreshes. These overlapping
inclusive times must not be summed. Remaining encodings, full projection and
layout are still substantial; the 100-ms interaction target is not qualified.
`5000-profile-analysis.json` and the raw profiles retain the evidence.

Integrated candidate gates now complete at exit 0 on the final source variant:

| Scope | Passing tests | Files | Per-file lines/branches/functions/statements |
| --- | --- | --- | --- |
| Runtime | 2,012 | 229 | 100% / 100% / 100% / 100% |
| Projects | 602 | 79 | 100% / 100% / 100% / 100% |
| Authoring | 80 | 29 | 100% / 100% / 100% / 100% |
| Browser qualification drivers | 27 | 10 | 100% / 100% / 100% / 100% |

The original blocking thresholds and empty exclusion sets remain unchanged;
assertions stay in scope. Browser coverage measures the Node drivers, not the
browser bundle, Java or generated Lua. The 48 real capture-Worker canonical
comparisons retain all twelve fixed tier/topology cases and all six shipped
examples in each of the six locales. Build and 32 documentation assertions pass.
The preliminary runtime run before the UTF-8 change is retained separately;
only `final/runtime.log` qualifies the integrated variant.

These gates do not replay the complete separately named native qualification
campaigns or prove the frozen percentile/resource budgets. Protected user files,
installed Java libraries, HEAD and budget file are unchanged. No external Java
source, game restart/world mutation, commit, deployment or release accompanies
this batch. L14/L15-A/L16 remain open.

## Deeply immutable session and business read views — 2026-10-08

The preceding accepted targeted 5,000-node profile attributes 2,402 ms of self
time to detached session reads and 804 ms to detached business reads. These are
presentation copies, not a reason to omit admission or cache business permission.
This batch changes their consumers together:

- A session's new `projectView()` exposes one deeply frozen privately owned
  project parsed from its exact current bytes. Every byte change replaces the
  snapshot; old borrowed views stay immutable. Existing `project()` still returns
  a fresh mutable detached DTO. Imports, checkpoint recovery, updates, service
  history and generation guards retain their ordinary admission paths.
- `businessView()` exposes frozen project/diagnostic data, but executes the same
  live identity, selected-dialogue, actual Blockly workspace, unapplied JSON base
  and draft checks on every invocation. Opaque owner-local stamp identity is
  unchanged. The snapshot is not an edit token or reusable permission.
- Editor history/read paths, authoring panels, initial catalogue/text refreshes
  and simulation metadata use those read views. Edit staging, explicit checks,
  asynchronous capture results and public mutable-copy APIs retain detached
  data and their actual commit/current-view guards. Compatibility helpers invoke
  older hosts' detached ports afresh rather than caching their results.
- Deep freezing traverses only privately owned admitted plain data; it is not
  an admission validator and never freezes the original session caller's model.
  No mutable game/simulation port is retained in a read-view cache.

Counter-tests cover nested mutation refusal, shallow-frozen ancestors, duplicate
references, exact-byte replacement, independent owners, undo/redo and actual
Blockly captures. Real business-UI tests preserve detached editing and stamp
authority, malformed/stale drafts and unreported live workspace refusals.
Initial authoring/project runs fail because test injections target the retired
presentation read paths, not the new consumed ports. Moving those injections to
the actual immutable ports restores the original stale-selection, unavailable-
business and complete-report assertions. Explicit checks still demonstrably
obtain their own fresh guarded detached draft; no assertion or threshold is
removed. The original failed logs are kept separately.

Private receipts are under `/tmp/npcc-l14-immutable-views-20261008-zFjB9kDL`.
The unchanged primary diagnostic, with only its output directory changed, now
completes all three complete balanced tiers at exit 0. Input hashes, French
locale, 1,600 × 1,000 viewport, local pinned Blockly, public file-open completion,
exact preview revision, two animation frames, CPU profiling and original
30-second waits are unchanged:

| Business nodes / physical blocks | Previous primary import/edit, ms | Current import/edit, ms | Current import/edit timer gap, ms |
| --- | --- | --- | --- |
| 250 / 499 | 1,351.2 / 992.6 | 1,259.1 / 946.4 | 562.2 / 349.1 |
| 1,000 / 1,999 | 4,975.0 / 3,542.0 | 4,691.7 / 3,059.8 | 2,246.0 / 1,218.6 |
| 5,000 / 9,999 | Import observer timed out | 27,634.6 / 26,234.4 | 11,236.5 / 9,389.3 |

Every current tier passes complete accepted import/node/block/output and edited-
field oracles with no page errors. The older primary timeout remains a failure;
it is not converted into a duration. The older separately targeted 5,000 replay
(30,012.8/29,574.6 ms) is not the primary baseline. Single observations do not
establish p50/p95, cold/warm repeatability, resource retention or frozen-budget
acceptance. Despite lower total timings here, 250/1,000-node **import timer gaps
increase**; this is not a universal responsiveness improvement. The 100-ms target
remains unmet and several-second main-thread pauses still block L14 acceptance.

The grouped complete current import profile still assigns 4,493 ms of self time
to JSON safety traversal and 3,277 ms to encoding. Detached session/business
reads now account for 146/246 ms in this sample; freezing/read-view ownership
does not remove the remaining admission, real Blockly or layout work. These
sample-dependent attributions are diagnostic, not a controlled percentile claim.
Raw import/edit profiles and `5000-profile-grouped-analysis.json` preserve their
frame locations and prefixes; inclusive times overlap and must not be summed.

Current completed scoped gates, with unchanged blocking `--per-file --100`,
empty exclusions and assertions in scope:

| Scope | Passing tests | Files | Per-file lines/branches/functions/statements |
| --- | --- | --- | --- |
| Runtime | 2,019 | 229 | 100% / 100% / 100% / 100% |
| Projects | 609 | 82 | 100% / 100% / 100% / 100% |
| Authoring | 80 | 29 | 100% / 100% / 100% / 100% |
| Simulation | 75 | 26 | 100% / 100% / 100% / 100% |
| Browser qualification drivers | 27 | 10 | 100% / 100% / 100% / 100% |

The current build and integrated runtime/browser replay complete at exit 0.
Browser coverage measures the Node qualification drivers, not browser-bundle,
Java or generated-Lua coverage by inference. All 48 real capture-Worker canonical
comparisons retain the twelve full tier/topology cases and the six shipped
examples in each of six locales. Complete separately named native qualification
campaigns and frozen percentile/resource budgets remain unqualified. Protected
user files, installed Java libraries, HEAD and frozen budgets are unchanged.
No external Java source, game restart, world mutation, commit, deployment or
release accompanies this batch. L14/L15-A/L16 remain open.

## Private adoption and exact ASCII byte decisions — 2026-10-08

This batch addresses repeated source admission at session adoption and UTF-8
buffer allocation without adding an unchecked import port or caching edit
permission. A new candidate is still serialized and fully loaded through the
normal JSON/shape/semantic boundary, then checked against current service/history
authority. Adoption canonically serializes that privately owned parsed candidate
and freezes it before borrowing it as the current read snapshot. The caller's
mutable DTO is not retained or frozen. Same current bytes keep the existing
read-view identity, but candidate admission and generation advancement still
occur; immutable presentation identity cannot retain stale edit authority.

For text in the ambiguous UTF-16 interval, a complete ASCII scan now proves the
one-byte-per-unit budget decision without allocating an encoded buffer. Control
characters are also one byte; the first non-ASCII code unit returns to the exact
encoder. There is no character sampling, byte/admission cache or changed limit.
Unicode, surrogate pairs, lone surrogates and non-string JS coercion retain the
original decision.

Three new strengthened assertions initially fail on duplicate candidate parsing
and encoded ASCII allocation. A separate fourth counterexample reveals unstable
read-view identity on an identical-byte adoption; the conditional private-cache
replacement fixes it while its generation assertion stays intact. All 53 focused
schema/session/editor/draft assertions now pass. The old post-adoption parse
counter moves its check to the actual candidate boundary (one required parse)
and adds a zero-extra-read assertion; admission is not removed to reduce a number.

Private receipts are under `/tmp/npcc-l14-adoption-ascii-20261008-0vPPLQey`.
Only `final/` diagnostic profiles qualify the current owner-stability variant;
earlier successful samples/gates before that refinement are retained separately.
The primary observer is unchanged except for its output directory, including
the original 30-second waits, fixed input hashes and full functional oracles:

| Business nodes / physical blocks | Previous import/edit, ms | Current import/edit, ms | Current import/edit timer gap, ms |
| --- | --- | --- | --- |
| 250 / 499 | 1,259.1 / 946.4 | 1,256.7 / 934.9 | 559.1 / 346.7 |
| 1,000 / 1,999 | 4,691.7 / 3,059.8 | 4,726.8 / 3,209.7 | 2,332.8 / 1,196.0 |
| 5,000 / 9,999 | 27,634.6 / 26,234.4 | 24,252.2 / 21,601.2 | 10,494.2 / 7,604.2 |

All current tiers have accepted imports, complete node/block counts, preserved
edited fields, non-refused native output and no page errors. The 1,000-node total
timings and import timer gap **regress**; no universal responsiveness improvement
is claimed. The earlier provisional 5,000 sample (24,996.5/20,923.1 ms) is not the
final source's receipt or a repeated same-cohort percentile. Frozen 21-sample
cold/warm and resource acceptance remain unqualified, as does the 100-ms target.

The complete final import profile still attributes 4,443 ms of self time to JSON
safety, 1,333 ms to shape checks and 942 ms to the full ASCII scan. Real Blockly
text-width work accounts for 1,700 ms. GC self time in the final edit sample is
2,757 ms, versus 926 ms in the preceding sample: lower total time is not proof
of bounded resource retention. Raw profiles and grouped frame locations/prefixes
remain available; inclusive attribution overlaps and must not be summed.

Integrated final-source gates complete at exit 0, retaining blocking per-file
thresholds, empty exclusions and assertions in scope:

| Scope | Passing tests | Files | Per-file lines/branches/functions/statements |
| --- | --- | --- | --- |
| Runtime | 2,020 | 229 | 100% / 100% / 100% / 100% |
| Projects | 610 | 82 | 100% / 100% / 100% / 100% |
| Authoring | 80 | 29 | 100% / 100% / 100% / 100% |
| Simulation | 75 | 26 | 100% / 100% / 100% / 100% |
| Browser qualification drivers | 27 | 10 | 100% / 100% / 100% / 100% |

The current build and 53 focused assertions also complete at exit 0. Browser
coverage measures the Node qualification drivers, not bundle/Java/generated-Lua
coverage by inference. All 48 real capture-Worker canonical comparisons retain
the twelve full tier/topology graphs and all six shipped examples in six locales.
Complete separately named native qualification, frozen budgets, offline delivery
and release remain open. Protected user files, installed Java libraries, HEAD and
frozen budgets are unchanged. No game restart/world mutation, external Java copy,
commit, deployment or release accompanies this batch. L14/L15-A/L16 remain open.

## Native SVG single-tree bump policy — 2026-10-08

The preceding main-page edit profile's Blockly `c` frame at 607:435 is
`connectionDB.getNeighbours`, not workspace disposal. Native
`bumpNeighboursInternal` recursively visits connected blocks before checking
nearby connections against different roots. With exactly one actual tree there
is no different root to displace; skipping that search does not reduce the
graph, change fields or avoid compilation/admission.

`authoringBumpPolicy.js` wraps only registered root instances on the actual
rendered owner. At execution, it checks the live owner/receiver/identity, current
method and fresh root list. A fresh linear block audit also verifies all
descendant implementations, without invoking custom accessors; native recursion
may call custom child hooks even when no other tree can be bumped. Unknown
versions, headless workspaces, custom
methods, failed installation, changed prototypes and multiple/foreign/missing
roots retain native delegation. This is a private Blockly 10.4.3 hook, not a
portable public API: that exact version guard and real-engine tests are part of
its contract. Public timers, event groups and pending IDs are unchanged; a
second root added after scheduling must still be bumped.

Registration uses a WeakMap, not a strong history of retired workspaces/blocks.
Disposal releases the owner before restoring current blocks' exact descriptors,
including former roots now connected elsewhere. Foreign replacements/accessors
are not overwritten/invoked. Non-persisted page exit disposes the hook; persisted
navigation retains it with the editor owner. Graph/output retention is an
asserted functional property, not proof of the still-open resource budgets.

Private evidence is under `/tmp/npcc-l14-bump-20261008-6ffqFlCt`. The real SVG
single-tree RED assertion measured six native searches instead of zero. Native
multi-root displacement is compared against the original method with identical
geometry and deterministic random input; the initial geometry/random oracle
setup failures are retained, not classified as the production counterexample.
Eleven added authoring cases cover actual timers, roots changed before execution,
connected/shadow/collapsed graphs, receiver/identity/prototype changes, exact
descriptor restoration and foreign cleanup. The first coverage gate refused a
missing own-descriptor branch; its native-delegation assertion now covers it.
The connected custom-child counterexample initially fails (zero callbacks instead
of one). Its added assertion and native delegation audit cover own methods,
accessors, different prototypes, missing/foreign children and removed wrappers.
The complete authoring gate passes 91 assertions with all four metrics at 100%
per file. All 28 Chromium recipes and the 33 focused actual-entry assertions pass;
the build succeeds. Browser-driver coverage remains distinct from bundle/native
coverage. Its 48 actual capture-Worker comparisons keep the twelve full tier /
topology graphs and six shipped examples in all six locales.

The final primary observer (only its output directory differs) completes all
three full balanced graphs with the descendant audit included. Earlier samples
in the directory root precede that audit and are not the final source's receipts:

| Business nodes / physical blocks | Previous import/edit, ms | Current import/edit, ms | Current import/edit timer gap, ms |
| --- | --- | --- | --- |
| 250 / 499 | 1,256.7 / 934.9 | 1,295.0 / 847.2 | 578.3 / 296.5 |
| 1,000 / 1,999 | 4,726.8 / 3,209.7 | 4,295.5 / 2,889.5 | 2,041.1 / 1,035.0 |
| 5,000 / 9,999 | 24,252.2 / 21,601.2 | 23,003.2 / 17,311.9 | 10,127.5 / 7,127.2 |

Imports are accepted, counts are complete, edited fields survive, native output
is not refused and page errors are empty. This is one profiled diagnostic sample,
not 21 cold/warm samples or percentile acceptance. The 250 import duration and
timer gap **regress** slightly; no universal speedup is claimed. Remaining pauses
still greatly exceed the 100-ms budget. The actual final edit profile no longer
attributes sampled self time to the previous Blockly neighbour-search frame;
JSON safety still accounts for 2,273 ms, versus 2,299 ms previously. GC self time
increases from 2,757 to 2,818 ms; lower total latency is not a retention proof.
No business admission was removed. Raw six profiles and grouped frame prefixes
are retained under `final/`; inclusive attributions overlap and cannot be summed.
The final integrated gates finish at exit 0: runtime 2,031 / 229 files, projects
610 / 82, authoring 91 / 31, simulation 75 / 26 and browser drivers 28 / 10.
All four metrics remain 100% for every included file, with unchanged blocking
thresholds and empty exclusions. The build, 33 actual-entry assertions and 32
documentation assertions also pass. Native campaign matrices were not replayed
by inference from these gates. The private checkpoint checks exact source hashes,
unchanged HEAD, frozen budgets, installed libraries and protected user files.
No game restart/world mutation, external Java copy, commit or deployment is part
of this batch.
Frozen percentile/resource budgets, L14 native recipes, offline delivery and
L16 release remain open.

## Native-origin JSON decoding — 2026-10-08

`loadNpcProject` keeps its original transport byte check and fresh schema /
semantic diagnostics. Its new `decodeProjectJson` owns the actual parser
invocation; it never takes a caller-supplied parsed object, trust flag or retained
admission result. Only a captured native parser with unchanged descriptor
inspection can use the specialized walk. Genuine native trees cannot introduce
symbols, property accessors, sparse slots, exotic prototypes or shared objects.
Their actual keys, finite numbers (including the `1e400` counterexample), object
count and object-depth limits are still checked in the original traversal order.
Canonical compact JSON bytes are still measured: exponents and lone surrogates
can grow beyond the already checked source's byte size.

A changed parser or `Object.getOwnPropertyDescriptors` keeps complete generic
inspection. The unchanged `project-host.test.ts` revealed that its deliberate
descriptor failure must propagate, not disappear or become invalid imported
data. `Reflect.apply` retains the original JSON receiver and single argument;
the separate receiver RED reproduced a compatibility defect before its fix.
Parser exceptions remain `PROJECT_INVALID_JSON`; unexpected inspection failures
remain host exceptions. Serializing arbitrary mutable DTOs keeps the original
complete descriptor/shape boundary. Loads stay detached and do not freeze or
retain caller-owned objects, even when their bytes are identical.

Private evidence is under `/tmp/npcc-l14-json-decode-20261008-uH7sQ88c`. The initial
observer counted 27 descriptor maps for a small project. A replaced counting
function is itself a host override and must now delegate, so the final fixture
observes retrieval of the same native intrinsic: exactly one lookup for the
identity guard, versus per-object inspection in the unchanged generic path.
It additionally requires actual full map creation for a genuine replacement.
The host-error oracle was not weakened or excluded to obtain coverage. The
initial TypeScript unknown/JSON assignment was corrected by the verified JSON
return type, without casts or skipped library checks. Preliminary failure logs
are kept separately from successful final gates.

The 56 focused assertions and 617 project assertions pass with all four metrics
at 100% per included file. Differential tests include 200 deterministic trees,
exact 200,000-object / 512-depth boundaries, unsafe-key error order, non-finite
numbers, canonical UTF-8 growth and replaced-parser accessors, cycles, aliases,
sparse arrays and symbols. The build and all 28 browser recipes also pass;
its 48 capture-Worker comparisons retain every full graph and example/locale.
Browser-driver coverage is not bundle/Java/generated-Lua coverage by inference.
The unchanged primary observer completes all tiers on the current source:

| Business nodes / physical blocks | Previous import/edit, ms | Current import/edit, ms | Current import/edit timer gap, ms |
| --- | --- | --- | --- |
| 250 / 499 | 1,295.0 / 847.2 | 1,123.5 / 808.0 | 519.7 / 276.7 |
| 1,000 / 1,999 | 4,295.5 / 2,889.5 | 4,185.5 / 2,603.7 | 2,032.7 / 997.6 |
| 5,000 / 9,999 | 23,003.2 / 17,311.9 | 21,875.6 / 16,239.7 | 10,019.6 / 6,944.7 |

Input hashes, complete counts, acceptance, edited fields and non-refused output
are preserved, with empty page errors. This is one profiled diagnostic sample,
not 21 cold/warm samples or percentile/budget acceptance. The 100-ms input target
is still not met. Main-page import self time splits into 1,712 ms generic safety
and 1,259 ms native-origin safety, versus 4,210 ms generic safety previously.
Edit splits into 805/755 ms, versus 2,273 ms. These distinct self frames can be
combined; overlapping inclusive attribution cannot. Native text-width work still
accounts for 1,566 ms on import and shape checks for 1,227 ms. Edit GC declines
from 2,818 to 2,224 ms in this sample, but the project-UI render frame increases
from 523 to 613 ms; neither repeatability nor bounded retention follows.
Integrated terminal gates pass at exit 0: runtime 2,038 / 229 files, projects
617 / 83, authoring 91 / 31, simulation 75 / 26 and browser drivers 28 / 10.
All four metrics remain 100% per file with unchanged blocking thresholds and
empty exclusions. The build, 56 focused assertions and 32 documentation assertions
also pass. Separate native campaign matrices are not inferred from these gates.
The checkpoint compares the seven changed source/artifact/doc files with the
preceding SVG checkpoint and verifies protected user files, Java libraries,
frozen budgets and HEAD. No game restart/world mutation, Java source/JAR copy,
commit, deployment or release accompanies this batch.
L14 frozen percentile/resource and native recipes, L15-A offline and L16 release
remain open.

## Immutable preview and editor scheduling — preceding development batch

The editor ignores selection/navigation events, but retains connection-changing
move events even when marked UI-only. It coalesces semantic capture on an animation
frame and invalidates delayed project replacement immediately. The authoritative
project remains the business source; Workers receive only frozen serialized bytes
and a dialogue identity, never Blockly objects, Java objects or executable Lua.
At this preceding checkpoint business workspace capture and strict project
projection still run on the main thread. Moving the Lua preview alone does not
establish the frozen 100-ms input response target. The later capture batch above
does not remove host-side admission/projection from required whole-lot measurements.

The build embeds the pinned pure compiler in a Blob Worker. Each editor owns one
Worker, one pending request and at most one complete snapshot/result cache.
Different bytes or selections terminate busy work. Identical in-flight snapshots
share the computation with separately checked revision tokens; completed identical
snapshots reuse the owned result. Cached counts and flat diagnostics are detached
and frozen, so changing a borrowed response cannot alter a subsequent preview.
Requests are validated before either cache path, including invalid revisions.
Stale successes, failures, reentrant responses and abandoned timers cannot publish.

Missing Workers, Blob/construction/post failures, malformed responses, transport
errors and a 30-second silent-Worker bound use the same pure compiler locally.
Actual Chromium file-open tests exercise both unavailable Workers and a real
`worker-src 'none'` policy. Neither mode executes imported Lua; opaque input stays
preserved and blocked. Unchanged Lua keeps its highlighted DOM nodes, while
changed/error output retains the active tab and scroll position. Pending/current/
blocked state is explicit, with the pending label checked in all six languages.

An initial browser run exposed duplicate posts for two identical complete
snapshots (revisions 33/34). Adoption of in-flight work fixes that defect; the
one-post assertion is unchanged. Broader recipes also exposed premature checks
against a clean *previous* business project. They now await actual workspace
capture and preview completion before checking data, output and restored tabs;
their original assertions remain intact. The native ESM entry test avoids tsx's
CommonJS namespace wrapper, as the existing main-entry test already does; the
real Worker entry and all coverage thresholds remain in scope.

The preceding focused preview protocol/transport campaign passes **12 tests**, with all four
metrics at **100% per file** for its four files and an empty exclusion set.
This includes the complete 250/1,000/5,000-node conditional compiler corpus,
cache-tampering counterexamples and six-language pending text. It is not a
whole-project/runtime gate, measured speedup, standalone offline package or L14
acceptance. Its complete gates finish with exit 0 on the earlier Worker checkpoint,
before SQL read batching; these historical receipts do not qualify later edits:

| Scope | Passing tests | Files | Lines | Branches | Functions |
| --- | --- | --- | --- | --- | --- |
| `test:coverage:runtime` | 1,963 | 228 | 49,314/49,314 | 14,727/14,727 | 1,335/1,335 |
| `test:coverage:projects` | 573 | 73 | 13,436/13,436 | 5,939/5,939 | 716/716 |
| `test:browser` | 25 | 10 | 1,586/1,586 | 236/236 | 35/35 |

Every file also has 100% statements/functions, with the existing empty exclusion
set and blocking `--per-file --100`. Browser coverage is of the Node qualification
drivers, not browser-bundle coverage by inference. Report SHA-256 values:
the Worker checkpoint's `coverage/dialog-runtime/coverage-summary.json` =
`4c687203e469ec6f2c561f25b14b2f6f2b3710916bb8156ee8a11baeeec703cc`;
`coverage/projects/coverage-summary.json` =
`a68458c8e49fbd53c1b88bf42ee92f1343af7ee29c5329dd85d975f1a8d8f43e`;
`coverage/editor-browser-node/coverage-summary.json` =
`cf36c0010aa608114aac6a07d41dae6e125511c02bbd189d5e773995615edee5`.
The six performance-harness tests and all contract gates also pass unchanged;
Bash remains 159/159 logical lines, 172/172 physical lines and 28/28 branches.
The 32 documentation tests pass. The first completed runtime attempt remains
FAIL (1,960 passing/two failed type-check subprocesses expired at their unchanged
15-second bound; main-entry diagnostic formatting also lacked one branch).
A real empty project closes that diagnostic branch without manufacturing a
response. Replaying the type checks alone succeeds, then the full sequential
runtime campaign above exits 0 in six minutes. No timeout, coverage threshold,
exclusion or assertion is relaxed; the earlier failed logs remain separate.

## Remaining work

Finish exhaustive native ABI/dependency/adversarial gates and remaining strict
project/simulation profiles together. Improve linked-definition identification/
navigation; authored markings remain explicitly unrepresentable in the visual
inverse, not silently accepted. Measure the integrated preview and remaining
main-thread phases against the frozen budgets. Optimize only measured
safe SQL paths. Finish native ABI/resource oracles and actual dialogue-load
measurements, then run same-environment before/after and mutation/failure gates
for the complete lot, including the unchanged memory/transaction SQL workloads
and observed warm-memory regression. L14, L15-A and L16 remain open; no publication is authorized
by these observations.

All private originals and receipts for this checkpoint are under
`/tmp/npcc-l14-reference-20261007-hCq4Li5Q`. They are local investigation evidence,
not packaged runtime dependencies. No external Java source or installed library
is included in this repository change.

## Actual project control refreshes — 2026-10-08

Project refreshes no longer replace an unchanged complete dialogue selector or
rewrite identical input, project JSON and diagnostic text. The comparison reads
the actual ordered children, option types, values and labels on every refresh.
Foreign controls are repaired, not treated as proof of a previously rendered
snapshot. All dialogue rows remain visible; changing only the selection does
not replace their DOM identities. Export bytes, diagnostics and editability are
read once within a synchronous refresh, never retained as business permission.

Focused or unapplied JSON still cannot be overwritten by autosave. The complete
view stamp still includes the actual current workspace, full project bytes,
selection, ownership epoch and JSON draft/base state. A fresh changed capture
updates the complete JSON once; an unchanged autosave receipt preserves the
textarea selection instead of assigning the same large value again.

Both added assertions fail against the previous implementation: two textarea
writes instead of one and a replaced option identity. The unchanged assertions
then pass with the fix; actual foreign values, labels, child types, row counts
and selection are repaired. The existing two-dialogue history/navigation test
now also checks complete option order and stable identities through capture.
The full projects gate exits zero: 619 tests, 83 files, all four metrics at 100%
per file with the unchanged blocking threshold. Build and 44 focused tests pass.
Real-browser qualification exits zero: 28 driver tests across 10 files at 100%
for all four metrics per file, including 48 actual canonical capture-Worker
comparisons (12 complete fixed graphs and six examples in six locales).
Documentation assertions also pass (32). Other scope/native gates are not
inferred from these results or replayed by rebuilding the interface.

The unchanged primary diagnostic retains 30-second waits, full balanced graphs,
French UI, the same local Blockly 10.4.3 route, offline 1600-by-1000 viewport,
exact current preview completion and two final animation frames. One profiled
sample per tier records:

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1159.7 | 812.0 | 536.5 / 274.4 |
| 1000 / 1999 | 4429.1 | 2614.6 | 2346.8 / 1028.5 |
| 5000 / 9999 | 22171.1 | 16604.0 | 10617.2 / 8363.9 |

Every import is accepted with exact node/block counts; the edited field survives,
native output is not refused and page errors remain empty. Overall timings are
slightly worse than the previous JSON-decoding sample, not a demonstrated latency
win. This fixes unnecessary writes and selection loss, not the large synchronous
admission/Blockly/panel rendering cost. Single samples cannot establish cold/warm
percentiles, retention or frozen-budget acceptance; the 100-ms input target still
fails. L14 performance/native resources, L15-A offline delivery and L16 final
release remain open. Earlier runtime/authoring/simulation/native reports are
historical references, not newly replayed gates for this cohort.

Private test logs, original counterexamples, six raw CPU profiles and the exact
observer are retained under `/tmp/npcc-l14-view-render-20261008-XNFPDDql`.
No game restart/world mutation, external Java copy, commit or deployment occurs
in this batch. Frozen budgets and protected user files remain unchanged.

## Complete paced project publication — 2026-10-08

The browser now yields task boundaries before admitting a captured result and
before adopting it. After each boundary the caller predicate runs before fresh
private owner, generation, full export and actual complete workspace checks.
Namespace, service, schema, semantic and history checks are not cached or removed;
ordinary synchronous session admission still follows the final scope checks.
The internal capture consumer borrows the deeply immutable session project view.
The existing public `captureAsync` result remains a detached mutable project.

Every complete authoring, simulation, catalogue and text refresh runs in its own
browser task. Preview completion awaits the complete panel barrier, not merely
the arrival of Worker output or an IndexedDB acknowledgement. The scheduler
checks ownership both before and after a stage, cancels superseded/disposed jobs
and rebuilds interrupted views on BFCache restore even if the project/workspace
bytes are unchanged. All panels/rows remain in the workload; no inactive-panel
shortcut, truncated graph or weakened completion oracle is used.

Tests cover both admission boundaries with actual undispatched workspace edits,
generation invalidation and reentrant publication predicates; scheduling failures
cannot admit a capture. Read results stay frozen while public copies stay mutable.
The real entry-point test cancels an admission task and checks unchanged authority.
The UI test holds complete rendering while autosave succeeds: background capture
still cannot finish before the render barrier is released. Scheduler tests cover
pending work sharing, supersession, active-stage cancellation, disposal, failures
and unchanged-byte BFCache rebuild. The first focused cohort has 118 passing
assertions and a successful build; it predates the publication fixes below and
is not qualification of the current source cohort.
The first runtime run has 2,048 passing assertions but exits one: two callbacks
inside the scheduler test fixture were never invoked, leaving its function
coverage at 92.59%. Complete positive controls now execute the formerly cancelled
second stage and the empty-list scheduling port in a non-empty control. Empty-list
and cancellation assertions remain intact; no file or metric is excluded.
The original failed log is retained. The subsequent runtime (2,048 tests),
project (623), authoring (91) and simulation (75) scopes reach 100% in all four
per-file metrics. Browser qualification then fails three unchanged assertions:
old Lua remains visible after a quest repair or a central text edit, and a dirty
project JSON draft does not disable simulation immediately. These results are
historical, not a current-cohort PASS.

The correction joins preview publication in the complete save receipt and adds
an explicit presentation-pending query, including complete panel work, to avoid
false readiness when a known saved project is reopened. Publication failures are
not reclassified as unavailable storage. A first partial repair passes seven of
eight focused browser recipes but still exposes the saved-project reopening
race. Both failed logs are retained. Simulation invalidation now disables controls
synchronously without rewriting the fixture or report. Added tests hold the
publication receipt, reject storage-named publication failures, reopen a known
saved project and check immediate invalidation with and without a loaded scenario.
The complete corrected-cohort qualification below is now terminal.

The corrected-cohort build and 128 focused tests pass, as do all eight focused
offline Chromium recipes (including the three original browser failures and the
saved-project restoration counterexample), with their assertions unchanged.
The complete integrated coverage/browser pipeline subsequently exits zero. Its
unchanged blocking reports certify every file at 100% lines, branches, functions
and statements:

| Scope | Passing tests | Covered files |
| --- | ---: | ---: |
| Runtime | 2052 | 229 |
| Projects | 626 | 83 |
| Authoring | 91 | 31 |
| Simulation | 76 | 26 |
| Browser qualification drivers | 28 | 10 |

The browser run includes 48 exact canonical capture-Worker comparisons: twelve
complete graphs across all four topologies and thirty-six examples across six
locales. Documentation assertions pass (32), and `git diff --check` is clean.
These are scoped integrated application gates, not native/resource/performance
or release acceptance. Their reports do not replace the remaining L14 recipes.

The primary profiled diagnostic **before the publication fixes above**, including
exact preview completion and two final animation frames, records one sample per tier:

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1208.3 | 870.2 | 506.5 / 154.2 |
| 1000 / 1999 | 4260.4 | 2853.7 | 1906.6 / 691.6 |
| 5000 / 9999 | 23317.5 | 17158.2 | 9254.3 / 4613.7 |

Every import is accepted with exact node/block counts, the edited field survives,
native output is not refused and page errors remain empty. Compared with the
previous actual-control sample, the 5,000-node edit's longest observed timer gap
declines from 8,363.9 to 4,613.7 ms, but total edit duration rises from 16,604.0
to 17,158.2 ms; import also regresses. This is a profiled single-sample observation,
not a percentile or general speedup claim. All tiers still exceed the frozen
100-ms input target. Full admission and per-panel rendering remain synchronous
inside each stage and need further work; L14 is not accepted.

The same unchanged observer rerun on the corrected publication cohort records:

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1244.4 | 968.7 | 502.7 / 253.5 |
| 1000 / 1999 | 4263.8 | 3035.8 | 1866.7 / 601.9 |
| 5000 / 9999 | 22789.2 | 17734.5 | 9350.6 / 4805.5 |

Acceptance, exact full node/block counts, preserved edit, non-refused output and
empty page errors hold for all three tiers. One sample per tier still does not
establish percentiles, a general speedup or retention. At 5,000 nodes the total
edit and longest edit gap are worse than the preceding paced sample; the frozen
100-ms input target remains failed. Current raw profiles and the unchanged
observer are under `/tmp/npcc-l14-pipeline-20261008-Stxty2Iy/receipt`.

The preliminary profile in the private root predates the unchanged-byte
BFCache fix; neither historical profile qualifies the later publication fixes. Raw CPU
profiles and the unmodified observer (output directory only) are under
`/tmp/npcc-l14-pipeline-20261008-Stxty2Iy/final`. Test logs and original RED import
failure are retained in its parent directory. No native campaign/resource gate
is inferred from rebuilding or application tests. Frozen percentile/resource
budgets, remaining L14 native recipes, L15-A offline packaging and L16 release
remain open. No game writes/restart, Java copies, commit or deployment occur.

## Session-owned staged admission and stable Lua DOM — 2026-10-08

The editor's serialized capture now enters `prepareUpdate` on its actual owning
session. Full bounded load, shape/semantic checks and canonical serialization run
before returning a detached, deeply frozen candidate and immutable commit handle.
The candidate is not adopted yet. After the existing final browser task boundary,
the caller predicate, actual complete workspace, full export, generation, owner,
selected dialogue and namespace ownership are checked again. The commit closure
is bound to its session/generation and rechecks live service rules and reviewed
migrations immediately before updating history/current bytes. It cannot be
redirected by a foreign `this`, reused after commit or manufactured from a mutable
caller DTO. Replaced host parsers retain generic admission, and their returned
objects are detached before any freeze. Public mutable-object updates retain their
ordinary full admission; no shared validation/permission cache is added.

Complete highlighted Lua is parsed into an inert template using the unchanged
colorizer. Exact actual DOM prefix/suffix nodes survive when equal; the full
different middle is replaced. Large differences use one complete replacement,
not thousands of separate live mutations. Node snapshots use sibling links,
not live NodeLists that may be refreshed during every mutation. No output text,
highlighting, escaping or scroll guard is omitted. Tests compare the entire
result with the old colorizer and check prefix/suffix identities, changed strings,
insertion/deletion, empty output and diagnostic/refusal paths.

Two initial session counter-tests fail because `prepareUpdate` is absent; the
DOM counter-test fails because every node is replaced. The first complete DOM
implementation then times out both unchanged shipped-example tests at their
existing ten-second limit. A one-operation replacement alone is insufficient;
avoiding live NodeLists during mutation restores the same example assertions
and timeouts. The stable build and 134 focused tests pass. Original failures are
retained. The integrated runtime (2,057 tests / 229 files), projects (630 / 83),
authoring (91 / 31) and simulation (76 / 26) gates complete at 100% in all four
metrics per file. Browser qualification then stops with 27 passing and one
30-second timeout while applying the Japanese live-display translation, before
reload. Its blocking driver coverage also fails because subsequent assertions
are not reached. This cohort is not browser-qualified. The timeout reproduces
once in isolation; six later isolated diagnostic repetitions pass without a
source, oracle or timeout change. Its cause is unresolved, not dismissed as an
environmental flake. A full-load reproduction with two additional diagnostic
recipes has 29 passes and one failure in the original recipe; the diagnostic
copy passes. A subsequent original-file in-memory loader adds observation only
after its unchanged assertion times out: that instrumented run has 28 passes,
but supplies no failure state. The cause remains unresolved; neither result
replaces the failed mandatory browser gate or establishes a fix.

The primary observer is unchanged except for its output directory. Its full
fixed balanced corpora, French offline UI, physical block counts, exact current
preview completion, thirty-second waits and two final animation frames remain
the completion workload. One corrected-cohort profiled observation per tier:

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1232.9 | 837.1 | 514.8 / 108.5 |
| 1000 / 1999 | 4352.3 | 3119.0 | 1891.7 / 502.1 |
| 5000 / 9999 | 24487.1 | 16976.8 | 10072.5 / 3105.6 |

All imports are accepted with exact node/block counts, preserved edited fields,
non-refused output and empty page-error arrays. Compared with the previous same
observer sample, the 5,000-node edit gap drops from 4,805.5 to 3,105.6 ms and total
edit from 17,734.5 to 16,976.8 ms; import regresses from 22,789.2 to 24,487.1 ms.
The 1,000-node total edit also regresses. These single observations do not establish
percentiles or a general speedup. The frozen 100-ms input target remains failed.
Fresh admission, native Blockly/layout and complete panel rendering still require
further work; L14 is not accepted.

Proofs and failed test logs are private under
`/tmp/npcc-l14-staged-20261008-Bq4qR012`; current raw CPU profiles and the exact
observer are in its `final` subdirectory. The preliminary root profile accidentally
ran after a failed test prevented reconstruction; it measured the preceding
bundle and is historical only, never corrected-cohort qualification. No native
resource/retention or release PASS follows from these UI observations. L14's
remaining budgets/native recipes, L15-A offline delivery and L16 remain open.
No game mutation/restart, external Java addition, commit or deployment occurs.

## Duplicate locale change and central-text draft preservation — 2026-10-08

Private diagnostic traces of the original live-display browser recipe show two
export-locale `change` events: the explicit event and a later native blur event.
The second event can reopen the already committed locale while the next text
interaction is starting. The diagnosis does not rely on screenshots or changing
the original thirty-second wait. An isolated traced recipe passes, as does one
full minimal-observation repetition (28 recipes); these are observations, not a
replacement for the earlier mandatory browser failure. A second repetition is
deliberately interrupted after the deterministic defect is established and is
not counted as a pass or failure.

A real project/IndexedDB counter-test stages central-text metadata, then dispatches
the unchanged locale. Before the fix it observes an unwanted actual `open` and
fails (one reopen instead of zero). The handler now returns only when the
requested locale equals the committed locale. The same test requires no reopen,
backup or model replacement, unchanged full draft bytes/stamp, and a subsequent
successful normal apply. Different locale changes retain ordinary full admission;
no stale guard, backup, translation diagnostic, test oracle or timeout is removed.
All 57 project-UI/central-text focused tests pass. Original diagnostic and RED
logs are retained under `/tmp/npcc-text-race-20261008-cSl9AiBv`.

The rebuilt corrected bundle completes the original mandatory browser gate:
28 recipes, 10 driver files, all four coverage metrics at 100% per file and
terminal exit zero. Its 48 actual Worker/canonical comparisons remain complete,
including all twelve 250/1,000/5,000-node topologies and 36 six-locale examples.
The same corrected source completes runtime (2,058 tests / 229 files), projects
(631 / 83), authoring (91 / 31) and simulation (76 / 26), with all four metrics
at 100% per file and exit zero. Build, 32 documentation assertions and diff checks
pass. The seven-file change against the preceding partial checkpoint preserves
all six protected user files, runtime-library hashes and frozen budget bytes.
The private `checkpoint.json` records this source/browser cohort only; earlier
performance samples use a different bundle and remain historical, not evidence
that this corrected bundle meets L14 budgets.

This corrects a demonstrated draft-replacement mechanism, not the frozen L14
performance budgets. Percentile/resource/native retention acceptance, L15-A
offline delivery and L16 release remain open. No game restart, deployment,
external Java addition or commit occurs in this correction.

## Cooperative private raw-text admission — 2026-10-08

Large host imports/captures now use complete cooperative admission instead of
placing only a task before and after a monolithic load. Native text-origin tree
inspection, iterative shape traversal, business-reference validation and deep
freezing share executable walkers with their synchronous counterparts. The host
paces work in 2,048-unit quanta; browser callers supply actual `setTimeout` tasks.
No caller-provided parsed/valid object enters this boundary. Replaced parser DTOs
retain full descriptor inspection (without invoking getters) and are detached
before the first await. Diagnostic traversal order remains depth-first, including
unknown properties. Byte, depth, object, collection and semantic limits remain.

The private admitted candidate is encoded canonically before escaping, avoiding
a second generic inspection of a tree whose text-origin ownership is retained.
Pretty output still falls back to compact encoding at the fixed 32-MiB boundary.
The session checks generation at every actual yield and at completion/commit;
live service rules and reviewed migration requests are checked at commit, not
remembered as permissions from admission. Capture cancellation checks ownership
during private work; full actual workspace bytes and namespace ownership are
rechecked before the atomic adoption. Re-serializing all native blocks at every
private work quantum is deliberately avoided: it grants no additional mutation
authority and would monopolize browser input itself.

Documents at or below the private 64-KiB scheduling threshold keep their existing
synchronous pre-await contract. Both paths perform complete admission. The first
complete implementation has 74 focused passes and three unchanged controller-test
failures because even tiny documents move their existing pre-await boundary;
the scheduling cutoff restores these same assertions without changing their
oracles or timeouts. The actual cooperative RED has four missing-API failures;
an earlier test-loader failure from an incorrect fixture import is retained but
is not treated as a meaningful RED. Subsequent focused cohorts pass, including
84 project/session/schema/parser/service/cancellation tests. Counter-tests cover
the complete fixed 5,000-node/4,999-choice/9,999-text corpus, replaced-parser
aliasing/getters/errors, exact diagnostics, stale generation, foreign identity,
internal task failure, actual edits during admission, full compact-byte boundary
and reviewed migrations. These assertions do not qualify native resource limits.

The original primary observer changes only its output directory. Full fixed
balanced corpora, physical counts, French offline UI, complete current preview,
thirty-second waits and final animation frames remain unchanged. One profiled
diagnostic per tier on the corrected bundle:

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1284.5 | 901.6 | 506.9 / 88.4 |
| 1000 / 1999 | 4770.5 | 3363.0 | 2009.8 / 300.2 |
| 5000 / 9999 | 25871.1 | 18803.7 | 6878.4 / 1733.5 |

All imports are accepted, exact counts retained, edited fields preserved, output
non-refused and page-error arrays empty. Compared with the preceding same-observer
cohort, the 5,000-node maximum edit pause drops from 3,105.6 to 1,733.5 ms and
import pause from 10,072.5 to 6,878.4 ms. Total import and edit regress from
24,487.1/16,976.8 to 25,871.1/18,803.7 ms. This is a mixed single-sample result,
not a percentile or general speedup claim. The frozen 100-ms input target remains
failed. Native Blockly load/layout, complete panel work and storage checks remain
important; parse/stringify and a complex individual entity are still atomic.

Logs, the unchanged observer and six raw CPU profiles are private under
`/tmp/npcc-l14-cooperative-20261008-jRU4JMj0`. The final projects gate completes
642 tests / 85 files at 100% in all four metrics per file (exit zero). Its first
run retains a real branch-threshold failure: 642 assertions pass, but editor
branches are 99.13% because internal-generation cancellation was not exercised.
Adding that actual concurrent-generation scenario restores the blocking gate;
no source exclusion or oracle weakening occurs. Runtime (2,069 tests / 229 files),
authoring (91 / 31), simulation (76 / 26) and original browser (28 / 10) also
complete at per-file four-metric 100% with exit zero. Browser retains 48 exact
Worker/canonical comparisons. Runtime loaded an earlier variant of the new
project-editor counter-test before that generation scenario was added; this
file is outside runtime's coverage scope and is fully covered by the final
projects gate. Production source is unchanged during these gates, but these
receipts are not a claim of one final integrated current-harness release run.
No previous cohort's coverage or native evidence is silently relabelled as current.
L14 percentile/resource/native acceptance, L15-A offline
distribution and L16 integrated release remain open. No game mutation/restart,
external Java addition, commit or deployment occurs.

## Complete translation options and operation-owned checkpoint reads — 2026-10-08

The translation panel inspects every actual option type, value and label against
the complete current text list. It never trusts a retained render fingerprint.
Changed options are built in a private document fragment and attached once,
avoiding repeated insertion into the live native select collection. Unchanged
options remain the same DOM nodes; unchanged form values preserve selection.
Complete text diagnostics/report generation remains fresh, while unchanged report
text is not rewritten. Foreign option/report edits are repaired explicitly. No
rows, text consumers, diagnostics, locales or business-draft guards are omitted.

The checkpoint boundary now separates envelope checks from one complete current
project admission. Its operation-local read contains both the checked record and
the project parsed from its actual current bytes. Selection uses this exact same
read. A write still completely admits its immutable primitive input before I/O,
and fully admits the actual previous stored record in the transaction before CAS.
The new receipt is a literal constructed internally from these exact private
values, then receives fresh descriptor/identity/revision/history envelope checks
before `put`; it is not parsed a second time. Returned session receipts still
receive their normal complete independent validation. No parsed DTO, earlier read,
validation flag or shared permission cache authorizes a later write. Malformed
input, corrupt/future records, false revision/identity, sparse/accessor history,
missing selections, conflicts and failed transactions remain refused.

Actual RED: unchanged option identity is replaced and a new write parses its input
twice instead of once (two failing assertions, one passing repair counter-test).
The complete focused project/text/session/service cohort then has 86 passes and
build succeeds. Additional counters require one full-list attachment, actual DOM
repair, complete report equality, unchanged caret range, fresh changed-byte refusal,
rejected DTO receipts and preservation of the existing stored project after refusal.
Historical correctness/failure oracles and timeouts are unchanged.

The original primary observer changes only its output directory. Complete fixed
balanced corpora, French offline UI, exact physical blocks, current preview,
thirty-second waits and final animation frames remain the measured workload.
One profiled sample per tier:

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1248.0 | 863.8 | 502.2 / 81.9 |
| 1000 / 1999 | 4295.3 | 3080.0 | 1745.2 / 268.0 |
| 5000 / 9999 | 25197.3 | 18259.8 | 9891.8 / 2141.4 |

All imports are accepted, full counts retained, edited fields preserved, output
non-refused and errors empty. Compared with the preceding cooperative diagnostic,
5,000-node total import/edit improve from 25,871.1/18,803.7 to 25,197.3/18,259.8 ms,
but maximum import/edit pauses regress from 6,878.4/1,733.5 to 9,891.8/2,141.4 ms.
This is a mixed single-sample observation, not percentile or general speedup proof.
The frozen 100-ms input target still fails. Native Blockly loading/layout is not
fixed by this change; its installed serializer already batches resize/render work.

Private logs, observer and six raw CPU profiles are under
`/tmp/npcc-l14-publication-20261008-0igSUKul`. Projects completes 647 tests / 85
files, runtime 2,074 / 229, authoring 91 / 31, simulation 76 / 26 and the original
browser suite 28 / 10. All five blocking scope gates finish with exit zero and
100% lines, branches, functions and statements per covered file, with no source
exclusions or weakened historical oracles. Projects then the remaining gates run
on the same frozen implementation and complete test harness; browser preserves
all 48 exact Worker/canonical comparisons. Build and documentation (32 tests)
also pass. These are implementation scope receipts, not a release qualification.

A separate isolated browser diagnostic of installed Blockly 10.4.3 measures the
same SVG text twice: native canvas measurement is called twice initially, but
only once for a different text after a serialization load rejects an unknown
block type. This indicates a retained native text-width cache on that error path;
it does not establish a heap leak or satisfy resource/performance acceptance.
The probe closes its private browser and restores its measurement observer.
No production fix is made: a future error-path correction must first establish
cache/phase ownership rather than blindly decrementing after any load failure.
Its script and JSON observation are archived with the current private logs.

L14 native/resource/percentile
acceptance, L15-A offline distribution and L16 final integrated release remain
open. No game mutation/restart, external Java addition, commit or deployment occurs.

## Cooperative storage admission and owned receipts — 2026-10-08

Large new storage input, stored checkpoint reads and independent session receipt
admission now use the complete paced project walkers. All checkpoint envelopes
are detached before any await, including small custom-store receipts. Native
parser trees remain private; replaced-parser DTOs receive the existing descriptor
checks and detachment. The browser supplies real host tasks to storage and session
ports. The 64-KiB new-input cutoff changes scheduling only, not validation or limits.

No IndexedDB transaction is kept alive across a host task. The privately admitted
old record comes from a completed read transaction. A subsequent strict write
transaction freshly validates the actual envelope and compares exact revision,
current bytes, history length and each history string before its CAS write or
navigation selection. An inserted/removed/corrupt/changed record is refused, even
when a writer retains the revision or history length. New receipts are constructed
internally from these checked values with fresh envelope limits before `put`.
No caller-supplied parsed DTO, old read or shared validation cache grants a write.
Small replacements still fully admit a large old record cooperatively. Session
recovery/history authorization rechecks generation after receipt admission; save
and replace independently verify requested bytes and the next revision.

Initial RED proves missing input yields. The first new concurrency fixture was
below the scheduling cutoff; its corrected version then replaced JSON.parse,
which deliberately forces synchronous host-DTO detachment before any yield.
The final fixture keeps the native parser and observes actual IndexedDB reads,
then changes storage during its own old-record admission. Both write and selection
refuse changed current/history/revision, removal and malformed envelopes; a
same-length changed history also refuses. Historical oracles/timeouts are unchanged.

A further actual RED catches a small-receipt alias across two microtasks: admitted
revision 1 becomes 18 before the session adopts the receipt. The earlier chain is
deliberately stopped (terminal 143), not treated as a passing or timed-out run.
Owning the envelope and parsed tree before yielding fixes this regression. The
final frozen implementation/harness passes focus 116, projects 652 / 85 files,
runtime 2,079 / 229, authoring 91 / 31, simulation 76 / 26 and browser 28 / 10.
All five blocking gates finish with exit zero and four-metric 100% per covered
file, with no exclusions or oracle weakening. All 48 exact Worker/canonical
comparisons remain. Build succeeds; final documentation checks are recorded in
the private receipt. An earlier build's concurrent diagnostic stays archived as
superseded, not relabelled as final evidence.

The unchanged original observer runs after the five gates finish, with the same
full fixed corpus, French offline UI, physical counts, current preview, original
thirty-second waits and final animation frames. One profiled diagnostic per tier:

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1343.8 | 817.4 | 530.7 / 78.5 |
| 1000 / 1999 | 4975.6 | 2748.1 | 1846.5 / 279.1 |
| 5000 / 9999 | 27050.0 | 15626.1 | 9632.7 / 1957.4 |

All imports are accepted, exact full counts retained, edited fields preserved,
output non-refused and page errors empty. Against the preceding publication
sample, 5,000-node edit duration falls from 18,259.8 to 15,626.1 ms, but import
duration rises from 25,197.3 to 27,050.0 ms. Maximum pauses change from
9,891.8/2,141.4 to 9,632.7/1,957.4 ms. This mixed single-sample result is not a
general speedup or percentile proof. The frozen 100-ms target still fails;
native Blockly loading/layout, synchronous public DTO/canonical operations and
remaining panel work still need attention. No retained-resource or native
acceptance is inferred from storage correctness/coverage.

Logs are under `/tmp/npcc-l14-storage-20261008-F5Hr2nXo`; final observer, JSON
and six raw profiles are in its `final` directory. L14 percentile/resource/native
acceptance, L15-A offline distribution and L16 release remain open. No game
mutation/restart, external Java addition, commit or deployment occurs.

## Owned native Blockly load phases — 2026-10-08

The application now closes its own text-width cache and SVG resize phases when
the qualified Blockly 10.4.3 native serializer fails. Public serializer ordering
and completion semantics remain intact; the caller's event context and borrowed
cache lease are preserved. Unknown/custom public loaders delegate unchanged.
The observed Node/browser function signature selects a code capability only,
never project permission or admission. Minification changes that signature, so
the actual pinned capture Worker dependency is bound at static bootstrap before
jobs; subsequent provider replacement loses the binding.

Two actual RED regressions precede the correction: a failed native load retains
a cache lease (one Canvas measurement where two are required), including the
real bundled/minified Worker. The final targeted suite passes 95 tests. The
rendered probe uses actual Chromium, installed Blockly and native SVG workspaces:
twenty failed loads must each leave two measurements; a separately borrowed
cache retains one until its owner closes it. Twenty-one failures must acquire
and close exactly twenty-one resize pairs, preserving event context. Disposal is
observed separately. The initial probe incorrectly included disposal in its
aliased resize array and failed; that observation is retained, not called PASS.
These counters do not prove heap retention, latency or full L14 acceptance.

The final unchanged production/test cohort passes runtime 2,081 tests/229 files,
projects 652/85, authoring 91/31, simulation 76/26 and browser 28/10. All four
coverage metrics are 100% per file with blocking thresholds; the real Worker
bootstrap is covered directly by the project gate. Browser receipts include 48
exact canonical capture comparisons across six locales and full fixed tiers.
The rebuilt offline editor, scoped SVG probe and 32 documentation checks pass.
Documentation is updated and checked separately after the application gates.
No historical oracle, timeout, exclusion, input tier or acceptance budget changes.

A private public-API incremental append/connect prototype is rejected, not
integrated. Complete 250/499 and 1000/1999 node/block attempts preserve canonical
serialization but take 2,716.7 and 49,517.8 ms, with maximum timer gaps of 32.2 and
241.7 ms. The 5,000-node attempt is deliberately stopped after the demonstrated
regression (terminal 143); no complete result is inferred. No vendor/internal
renderer replacement or sampled/reduced workload is integrated.

Artifacts are under `/tmp/npcc-l14-blockly-20261008-lR5jlYvC`. Earlier latency
profiles above remain evidence for their own source cohorts, not this rebuilt
bundle. Frozen percentile/resource/native recipes, mandatory L15-A offline
delivery and L16 release remain open; no game mutation, restart, proprietary
Java addition, commit or deployment accompanies this correction.

## Owned raw-text session construction and recovery — 2026-10-08

Large browser opens previously admitted complete raw text cooperatively, then
replayed synchronous public mutable-DTO serialization to construct the session.
Startup similarly serialized an independently admitted checkpoint a second time.
The new raw-text factory performs fresh schema/tree/semantic checks, canonical
formatting and complete private freezing, then passes only its own invocation's
bytes/tree into a private session constructor. The paced checkpoint boundary
returns its own canonical snapshot for startup. Public mutable-DTO construction,
updates, storage writes and every returned receipt retain independent checks;
no caller receipt, supplied validation flag, old read or permission cache enters
the owned construction path. Native JSON parsing and formatting remain atomic.

The new restoration regression is RED before implementation: one generic root
descriptor traversal occurs after native paced admission where none is required.
Its positive control verifies the observer actually detects that traversal.
The factory regression also precedes the new API. Tests exercise replaced-parser
ownership, exact canonical bytes, immutable/private versus mutable public data,
default/refused schedulers, fresh large-editor identity and malformed-input
diagnostics. The initial new replaced-parser fixture yielded five times, not the
required more than five; a second field on each of its unchanged 6,000 rows
provides the complete intended work. No historical oracle/timeout or fixed
performance tier is changed. The final targeted suite passes 68 tests and the
TypeScript/browser build passes. This is not a percentile or resource receipt.

Review adds an explicit primitive-string guard on the new prepared raw admission
boundary. Its RED regression shows that a caller object with `toString` was
coerced instead of refused. Non-string input now rejects before invoking coercion
or freezing foreign data; the counter has its own positive control. Earlier
scope logs are preserved separately as `pre-text-guard`, not final qualification.

The final frozen production/test cohort passes projects 655 tests/85 files,
runtime 2,084/229, authoring 91/31, simulation 76/26 and browser 28/10, with all
four coverage metrics at 100% per file and unchanged blocking thresholds.
Browser receipts retain 48 exact canonical capture comparisons. The final
diagnostic then runs alone, using the unchanged complete fixed-workload observer
and final animation frames, offline French UI and actual native Blockly. These
are scoped gates, not the twenty-gate integrated release qualification.

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1319.7 | 877.3 | 452.8 / 77.3 |
| 1000 / 1999 | 5350.8 | 2842.5 | 1851.2 / 275.4 |
| 5000 / 9999 | 29271.4 | 16503.1 | 9564.4 / 2380.6 |

All imports are accepted with exact full node/block counts, edited fields remain
intact, output is non-refused and page errors are empty. Compared with the prior
storage cohort's single profiled observation, 5,000-node import increases from
27,050.0 to 29,271.4 ms and edit from 15,626.1 to 16,503.1 ms. Input pauses still
far exceed the unchanged 100-ms target. This correction does not demonstrate a
speedup; the slower diagnostic is retained, not relabelled as performance PASS.
The source cohorts differ by this session batch and the preceding native-cache
correction, so these single samples do not isolate one causal contribution.
Native loading/layout and remaining atomic/panel operations still require work.

Artifacts are under `/tmp/npcc-l14-session-20261008-it8SKVIx`.
L14 responsiveness/percentile/resource/native recipes, mandatory L15-A offline
distribution and L16 final integrated qualification remain open.

## Receipt preparation ownership and rendered-load experiments — 2026-10-08

The preceding session batch prepared canonical immutable data for every paced
checkpoint receipt although only startup consumed that representation. The
current correction separates ordinary complete admission from private startup
preparation, sharing the same pre-await detached envelope. Storage reads/writes,
navigation, saved-history authorization, save and replacement still independently
admit complete actual bytes; exact CAS and generation checks remain required.
Startup still computes its own canonical snapshot without replaying generic
mutable-DTO serialization. No admission or permission flag is added.

A real RED observes an unused pretty-formatting call on the ordinary read.
Counters also require no project freezing on this path; positive controls test
the counters themselves. Regressions retain identity refusal for malformed and
foreign prepared startup documents, ownership of caller/store/parser objects,
full scheduling and mutable detached receipt reads.

Private rendered-load experiments are not integrated. Public model creation
followed by delayed SVG initialization fails when a queued native draw reaches
an uninitialized field. Initializing SVG before fields preserves full canonical
serialization at 250/499 and 1000/1999 nodes/blocks but takes 2,011.7 and
44,287.7 ms, with maximum timer gaps 31.7 and 171.1 ms. The 5,000-node attempt is
deliberately stopped after this regression (terminal 143), not for an observation
timeout. No complete result is inferred. A further public custom-renderer probe
will separately test deferring redundant drawing during flat assembly; it is
not a vendor patch, generic importer or application acceptance. Its initial
driver incorrectly referenced `blocks` before initialization; that harness error
is archived separately and does not establish a renderer limitation. After
correction, full 250/499 and 1000/1999 graphs retain canonical state and measured,
connected SVG blocks, but take 4,363.0 and 212,784.8 ms, with gaps 161.8 and
1,958.9 ms. The 5,000 attempt is deliberately stopped (143). Deferring only the
renderer does not stop the SDK's post-render child tightening; it is rejected.

A separate public flat-creation then leaves-to-root connection probe completes
all fixed tiers: 250/499 in 971.0 ms (gap 116.8), 1000/1999 in 5,148.8 ms
(gap 367.3), 5000/9999 in 61,271.7 ms (gap 2,550.2). State matches the native
reference, every block is measured and connected in SVG, and page errors are
empty. The SDK's public append immediately triggers its queued renders. This
ordering improves the smaller isolated trials but still fails the large workload
and input target; no generic or application integration follows. These probes
exclude reference admission and teardown from their assembly timer and cannot
replace the end-to-end application diagnostic.

The final application cohort passes 69 targeted tests/build, projects 656/85,
runtime 2,085/229, authoring 91/31, simulation 76/26 and browser 28/10, with all
four coverage metrics 100% per file under the unchanged blocking gates. Browser
receipts include all 48 exact canonical capture comparisons. The unchanged
application diagnostic runs alone after the gates, not alongside these prototypes:

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1325.4 | 829.1 | 523.1 / 80.9 |
| 1000 / 1999 | 4997.4 | 2835.6 | 1874.2 / 272.2 |
| 5000 / 9999 | 28388.9 | 15347.3 | 9930.1 / 1929.4 |

Every full import is accepted, counts and edited fields are preserved, output
is non-refused and page errors are empty. Against the preceding session cohort,
5,000 import/edit durations fall from 29,271.4/16,503.1 to 28,388.9/15,347.3 ms,
but the import gap rises from 9,564.4 to 9,930.1 ms; edit gap falls from 2,380.6
to 1,929.4 ms. These single profiled samples are mixed, not p50/p95 or a general
speedup. Native loading/layout and remaining synchronous validation/panel work
still violate the frozen 100-ms target. No heap/native/release PASS is inferred.

Artifacts are under `/tmp/npcc-l14-owned-load-20261008-QngRP0Xz`. L14 native,
resource and percentile acceptance, mandatory L15-A and L16 remain open.

## Public phased model probe — 2026-10-08

A further isolated probe creates every model, initializes all SVG fields,
draws unconnected blocks through public queued rendering, then connects the
complete graph leaves-to-root. The installed 10.4.3 `render()` does not accept
a bubble-control argument; `render(false)` does not suppress propagation.
All three fixed balanced tiers preserve native canonical state and every
measured, connected SVG block, without page errors. Assembly takes 973.2,
6,394.4 and 81,379.1 ms for 250/499, 1000/1999 and 5000/9999 nodes/blocks;
maximum timer gaps are 95.6, 379.1 and 2,642.4 ms. Reference admission and
teardown are excluded. The complete JSON exists and the process is no longer
running; its original terminal exit receipt was lost during output truncation,
so no exit code is inferred. This ordering is rejected and is not integrated.
Artifacts: `/tmp/npcc-l14-render-mode-20261008-XHF5lvaD/public-phased-model-probe.json`.
L14 remains open; independent offline browser preparation does not waive it.

The initial offline build tests used `node:test` inside the existing Mocha
runtime glob. This accidental mixed-runner integration exposed ten late
`TypeError: Cannot set properties of null (setting 'textContent')` rejections
after DOM fixture teardown. The build tests now use the same Mocha runner as
other root unit tests; their dedicated coverage gate remains 100%. Changing
the runner does not establish that pending UI/save work has been drained on
disposal. That asynchronous ownership observation remains nonconforming resource
debt for L14 until a targeted lifetime assertion and fix qualify it. A clean
scoped coverage report is not a global resource/release PASS.

## Project UI and panel lifetime correction — 2026-10-08

The next batch owns all project DOM listeners and asynchronous UI jobs, including
save publication, startup, file reads and capture. Retirement invalidates editor
and file generations, removes listeners, resolves/cancels only its queued yields
and joins in-flight jobs. A successful already-started save is still durable;
its late feedback does not access the retired DOM. This is not a data-admission
cache, a swallowed persistence failure or a claim that a missing backup was saved.

The new regressions first fail on the former void disposer, accepted retired
commands and a late file replacement. They check exact persisted success versus
failure, positive controls for DOM/file/save observers, detached handlers and
pending admission cancellation without waking the old scheduler. Pure ownership
tests include synchronous effects/errors, async failure, reentrant retirement,
host scheduling refusal and exact listener removal. Panel scheduling uses the
same timer ownership, but keeps its established synchronous `dispose` contract;
returning its drain Promise from a stage would incorrectly self-await. That
intermediate timeout remains archived rather than changing the old timeout.

Fixtures across project, authoring, simulation, catalogue and text consumers now
join the real UI retirement before disposing workspaces/windows. Runtime,
project, authoring and simulation gates use strict unhandled-rejection mode;
runtime coverage adds the shared lifetime module, without removing existing
files or lowering thresholds. The original late DOM-error debt is not considered
qualified until these strict complete scopes and browser recipes pass. Heap,
percentile, large-graph responsiveness and native resource acceptance remain
separate L14 requirements even if this lifecycle subset qualifies.

## Exact current-bundle CPU attribution — 2026-10-08

After the strict UI-lifetime scope qualification, a private esbuild source map
is matched byte-for-byte to the actual embedded application (3,929,999 bytes).
The current HTML SHA-256 is
`ac9ea07679cde28959dfd3587af9781084ea2f4e4e13d68eb17a1afecf84fd25`.
The unchanged primary diagnostic uses the full frozen balanced corpora, French
UI, offline contexts, a 1600-by-1000 viewport and the existing 30-second waits.
It no longer substitutes a CDN dependency because the current build embeds it.
Each tier is one CPU-profiled sample, not a cold/warm percentile qualification.

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1294.2 | 814.6 | 504.7 / 87.0 |
| 1000 / 1999 | 4783.6 | 2797.1 | 1742.4 / 275.5 |
| 5000 / 9999 | 27837.4 | 16098.9 | 9849.1 / 1755.0 |

All imports are accepted with exact node/block counts, native output is not
refused, edited fields survive and page-error lists are empty. The driver and
final mapping processes terminate at zero. These observations still fail the
frozen 100-ms responsiveness target and do not demonstrate a latency win.

The matched map attributes sampled self time for the 5,000-node import to
`assertProjectJson` (1,428.0 ms), `projectShapeWork` (1,071.9 ms),
`nativeDecodedWork` (1,067.0 ms), authoring `entityButton` (901.9 ms) and
`serializeNpcProject` (868.4 ms), in addition to Blockly text measurement
(1,792.2 ms). The edit attributes 435.7 ms to `refreshView`, 291.9 ms to the
native decoded walk and 275.4 ms to detached draft reads; native connection
removal/addition account for 454.6/435.9 ms. These are sampled self costs,
not invocation counts, inclusive stage timings or additive wall-clock claims.
They justify examining complete project admission/encoding and presentation
work alongside native SVG costs, rather than assuming all remaining pauses
originate in the vendor renderer. Fresh validation, complete data ownership,
exact DOM/workspace guards and the frozen corpus must remain intact.

Private source-map/profile artifacts are under
`/tmp/npcc-l14-mapped-profile-20261008-jGPgqXFz`; no profiling instrumentation,
source map or dependency replacement is integrated into the application.
L14 percentile/native/resource acceptance, L15-A final distribution and L16
remain open. This diagnostic makes no heap, release or whole-lot PASS claim.

## Paced complete authoring panels and owned host tasks — 2026-10-08

The next integrated candidate prepares detached explorer and dialogue rows in
64-row chunks, owning structured-cloneable descriptors before the first await.
Old visible rows remain in place until a complete guarded panel commit. Every
commit rechecks actual DOM ownership through the existing occurrence-keyed
renderer; duplicate IDs, ordering, unchanged identities and detached-row repair
remain intact. A new render, filter or retirement invalidates older preparations.
Filters publish both current panels, preventing a newer explorer/older graph
pair after a cancelled preparation. Buttons retain their project/dialogue owner;
old visible controls cannot navigate into a different owner during preparation.
Focus and scroll are read together immediately before complete publication.
The established synchronous rendering route remains available.

The view scheduler supplies its live revision guard and owned task yields to
each stage. Project admission and view pacing use owned MessageChannel tasks
when available, with the existing timer path as a tested fallback. Opaque handle
identity, not an imported key, owns cancellation. Delivery/refusal/cancellation
remove callback references; retirement closes both ports and suppresses late
delivery. BFCache-preserved pages keep their owners, as before. These are task
and presentation lifetimes, not permission or data-admission shortcuts.

The first intermediate candidate, paced through the existing timers, completes
250/1,000-node imports but fails the unchanged 30-second wait at 5,000 nodes.
That failed primary log remains under the batch root; no complete receipt or
performance PASS is inferred from its two successful tiers.
After owned host-task integration, the unchanged primary driver terminates zero:

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1263.3 | 851.1 | 407.3 / 73.9 |
| 1000 / 1999 | 4354.2 | 2659.4 | 1420.4 / 266.2 |
| 5000 / 9999 | 23957.5 | 16418.3 | 7508.7 / 2135.7 |

These are one CPU-profiled complete sample per tier, with the same frozen input
hashes, French offline browser, viewport, completion guard and 30-second waits.
All imports are accepted, exact node/block counts survive, edited fields are
preserved, native output is not refused and page errors are empty. Import is
shorter than the prior 27,837.4-ms 5,000-node sample, but edit latency and its
maximum gap regress. No general speedup, p95, heap or frozen-budget PASS follows;
the 100-ms responsiveness target still fails. Qualification of the complete
changed code/assertion scopes is required separately.

Private artifacts are under `/tmp/npcc-l14-paced-panels-20261008-dZWqFZef`,
with final complete profiles in `final/`. L14 responsiveness/percentiles/native
resources, L15-A final packaging and L16 integrated release remain open.

## Invocation-owned validation stacks — 2026-10-08

Complete generic JSON safety, native-origin decoding and structural schema
inspection now use parallel LIFO stacks. Values, depths, executable shapes and
diagnostic paths remain invocation-owned, with the same push/pop order and one
paced visit per previously visited value. Generic descriptors, dangerous keys,
symbols, aliases, sparse arrays, finite numbers, object/depth/byte limits and
all fresh schema/semantic checks are retained. The schema reporter is allocated
once per invocation rather than once per value. No caller receipt, retained
validation result or new permission cache is introduced.

The production-JavaScript diagnostic compares the actual `dist` module with
the prior source emitted by the installed TypeScript compiler. Emission options
are checked by requiring the same transformation of the current source to equal
the actual distributed module byte for byte. Old/new operation order alternates
in one process, with three warmups and 21 samples per tier and operation. Both
versions inspect the same complete balanced project; exact result equality and
canonical input identities are recorded. Schema operation timings are:

| Nodes | Before p50 / p95 ms | After p50 / p95 ms |
| --- | ---: | ---: |
| 250 | 2.406 / 2.937 | 2.365 / 2.418 |
| 1000 | 10.718 / 11.536 | 9.837 / 10.590 |
| 5000 | 64.674 / 72.498 | 58.767 / 65.440 |

The separate `tsx` development diagnostic reports a much larger 5,000-node
schema change, 176.055 to 57.443 ms p50. It is **not** the production CLI
speedup: the development transformation adds a named-function wrapper to each
old per-value diagnostic closure. Production compilation does not. Generic and
native-decoder p95 results also vary; no across-the-board percentile win follows
from a lower schema median. These are warm Node operation diagnostics, not
whole compilation/import budgets, browser percentiles or retained-memory proof.
The game server remains running; no idle-host claim is made.

The unchanged complete primary browser diagnostic terminates zero with:

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1217.5 | 863.1 | 395.4 / 72.4 |
| 1000 / 1999 | 4381.4 | 2712.9 | 1468.4 / 285.1 |
| 5000 / 9999 | 24027.9 | 17058.7 | 7291.2 / 2069.4 |

All imports are accepted with exact counts, edited fields survive, native output
is not refused and page-error lists are empty. The frozen corpus, French offline
context, viewport, completion guard and 30-second waits remain unchanged. This
single CPU-profiled sample does **not** establish an overall latency win versus
the prior 23,957.5 / 16,418.3-ms 5,000-node sample. Responsiveness still fails the
100-ms budget. The source map is byte-matched to this exact built application;
sampled schema self time remains material (1,068.3 ms on the 5,000-node import),
alongside generic descriptor safety (1,533.4 ms) and native decoding (1,059.1 ms).
These samples are not invocation counts or inclusive stage timings.

Runtime/project qualification passes 2,119/672 cases with all four metrics at
100% per required file. The two new independent ordering controls verify mixed
descriptor/descendant refusal order and all 1,280 ordered diagnostics from 256
malformed nodes. Existing boundary, parser/host replacement, cooperative and
full-size topology tests remain unchanged. All 30 browser cases, including 48
exact canonical capture comparisons, and eight offline-build cases pass at
100% per required driver/build file. Browser coverage remains Node-driver
coverage, not Chrome application-source coverage by inference.

Artifacts are under `/tmp/npcc-l14-walker-20261008-14dv6Ndz`. The first paired
observer stopped before measurement because its private baseline directory
lacked ESM metadata; that failed log is preserved. Only the observer metadata
was corrected, with no source, input, timeout or oracle change. This scope is
qualified separately from still-open L14 responsiveness/percentiles/native
resources, L15-A final packaging and L16 integrated release.

## Private whole-migration Worker experiment — 2026-10-08

The legacy-workspace import route still calls `importProjectWorkspace` and
`serializeNpcProject` on the UI thread before cooperative project admission.
A private prototype executes these **same complete operations** in an actual
Worker using the locked public browser Blockly core. Its headless workspaces
retain nested event suppression through disposal. The prototype is not an
application change and grants no admission, edit or persistence permission.

Thirty-nine direct/Worker comparisons produce identical canonical project
bytes, supported flags and complete diagnostics: six built-in examples in all
six locales, followed by the frozen balanced 250/1,000/5,000-node inputs. The
18 unsupported outcomes are the same documented typed-migration boundary for
`delivery_quest`, `reputation_shop` and `guild_faction_hub`, not successes or new
Worker support. Their explicit retained-source legacy-export route is a separate
contract. All three large inputs remain fully supported, with N nodes, N−1
choices, 2N−1 texts, exact original workspace bytes, unchanged persistence
namespace and successful ordinary host-side Lua compilation. The actual UI
workspace is checked unchanged after every experiment.

The final observer measures operation completion consistently in both routes;
both exclude the later 25-ms diagnostic settling period. One sample per case:

| Nodes | Direct migration ms / UI maximum timer gap ms | Worker round-trip ms / UI maximum timer gap ms |
| --- | ---: | ---: |
| 250 | 138.6 / 138.9 | 115.9 / 10.3 |
| 1000 | 478.9 / 479.8 | 496.7 / 37.2 |
| 5000 | 2579.1 / 2586.6 | 2562.4 / 43.8 |

The Worker moves a measured synchronous pause off the UI thread; it does not
establish a total-operation speedup. This is a private operation-level experiment
in the real offline French 1600×1000 browser, not an integrated import or p95
acceptance result. Ordinary host admission, checked semantic projection, native
SVG replacement, autosave and complete panel/preview publication are not timed
as part of this table. The running game server prevents an idle-host claim.

Both observer revisions terminate zero and their canonical identities agree.
The first revision retained the same correctness/timer-gap evidence but included
the settling delay only in the Worker duration. It is preserved separately and
is not used for symmetric wall-time comparisons. Current artifacts are under
`/tmp/npcc-l14-migration-probe-20261008-cepfsr3d/results-v2.json`.

The next integration must preserve ownership before the first asynchronous
boundary, invalidate obsolete imports, admit complete returned raw text through
the normal host checks, keep actual-workspace and service/persistence guards,
and qualify the identical fallback. No Worker transport success may substitute
for those checks. L14 whole-import responsiveness, percentiles and resources,
L15-A final packaging and L16 integrated release remain open.

## Integrated initial migration and paced JSON selection — 2026-10-08

The UI now sends initial Blockly documents larger than the existing 64-KiB
scheduling threshold to the owned headless project Worker. A closed
`operation: migration` request carries only bounded primitive fields, including
target-profile JSON and separate UI/export locales. The same complete processor
runs in the established fallback. Event suppression covers headless loading and
disposal; locale state is restored. The ordinary short synchronous route and its
allocation behavior remain unchanged.

Pre-admission UI work owns a private import revision, the actual UI/file epoch
and the editor's read-only operation generation before its first await.
New imports, normal edits and disposal cancel obsolete migration jobs; direct
editor invalidation is detected independently. Actual workspace and unapplied
JSON bytes are checked before starting and after complete work. Paced admission
checks ownership at each host task, but does not reserialize the whole rendered
workspace at every work quantum. A returned project must pass ordinary complete
host admission and retain the exact authored workspace source. Normal editor
admission, semantic projection, service/persistence rules, replacement staging,
checkpoint/CAS and durable saves still follow. Transport success never grants an
edit or storage permission. Large JSON project selection now uses the same
complete cooperative admission with equivalent live ownership/DOM guards.

New functional controls exercise complete six-locale migration equivalence,
all unchanged frozen balanced tiers, protocol bounds and nested event cleanup,
identical fallback, held actual job cancellation, disposal, silent workspace/JSON
edits, direct editor invalidation, allocation reentrancy, returned errors,
malformed projects and unrelated recovery sources. Additional real-host-yield
tests refuse stale JSON selection. The first coverage run passed its assertions
but stopped at 99.53% UI branches; the missing chooser refusals were exercised
without changing limits, exclusions, historical assertions or timeouts. The final
project scope passes 679 tests at 100% for all four metrics per required file.

The unchanged primary observer completes all tiers on the integrated build:

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1303.0 | 875.0 | 420.2 / 69.6 |
| 1000 / 1999 | 5018.3 | 2897.2 | 1604.5 / 273.5 |
| 5000 / 9999 | 24551.6 | 16513.3 | 7377.1 / 2104.9 |

Exact source hashes, counts, edited fields, non-refused Lua and zero page errors
are retained. These are one profiled sample per tier, with unchanged input,
offline French viewport, completion guard and 30-second waits. Import regresses
against the preceding 24,027.9-ms 5,000-node sample; editing is shorter than
17,058.7 ms, but no overall speedup or percentile win is established. Moving the
migration phase off-thread does not remove subsequent synchronous projection
and native SVG costs. Whole-import pauses still fail the frozen 100-ms budget.
The private prototype's 43.8-ms migration gap is not the integrated import gap.

Artifacts are under `/tmp/npcc-l14-migration-integrated-20261008-vjE6IqKG`.
The terminal scope gates pass projects 679/91 required files, runtime 2126/231,
browser 31/11 and offline build 8/3, with all four coverage metrics at 100% per
required file. The actual browser observes a completed migration reply and the
identical Worker-disabled route; 48 existing capture comparisons remain exact.
Build and documentation checks also pass. These functional results are not a
complete candidate, native/resource, L14 or release PASS. L14 responsiveness/
percentiles/native resources, mandatory L15-A packaging and L16 release remain
open.

## Complete Worker presentation verification — 2026-10-08

Large saved views now use complete capture in a separately owned Worker for
opening, dialogue selection and both undo/redo directions. The host snapshots
the complete admitted project before the first await. It admits the returned
project through the ordinary paced raw-text loader, rejects malformed or
diagnosed candidates, compares all business semantics and every selected
node/choice/draft binding, then identifies the actual original view. The captured
candidate is never adopted as business data. The original business object is
reused only when its complete current bytes still match the private snapshot.
No proof, fingerprint or caller DTO becomes a cross-operation admission cache.

Missing/stale presentation and known service refusals still use the ordinary
complete reconstruction, inverse-projection proof and opaque/service-draft
rules. Small and empty projects retain their ordinary route. Native headless
staging, actual-workspace fingerprints, replacement/rollback, checkpoints,
service/persistence rules and CAS remain unchanged. All async editor entry
points bind generation before awaiting and refuse silent workspace edits.
The UI independently guards epoch, file owner and actual unapplied JSON across
projection admission; allocation reentrancy is checked before sending a job.
UI retirement cancels/disposes the dedicated transport along with existing jobs.

New controls compare the ordinary projection against every unchanged frozen
balanced tier (250/1,000/5,000), retain complete authority/source bytes, prove
successful reconstruction and read-only refusals, reject cancellation/corrupt
replies/task failure, and detect mutation during capture and host admission.
Held actual controller jobs exercise open/select/undo/redo under workspace edits,
invalidation and task refusal. Held UI jobs independently exercise silent JSON,
new files, disposal and prefix reentrancy. The actual offline browser observes
both a migration reply and a separate completed verification reply; its
Worker-disabled route retains all 400 nodes, 799 blocks and exact source/Lua.

The first strict project gate passed 686 assertions but refused the new
projection file at 99.38% branches. The new reconstruction fixture had reused a
business identity prefix, so it exercised refusal rather than a fresh successful
projection. A distinct fixture-owned prefix and explicit successful-reconstruction
assertion cover the missing outcome. No historical oracle, threshold, input
corpus, exclusion or timeout changes. The final project gate passes 686 tests
over 92 required files with all four metrics at 100% per file.

The unchanged complete primary observer gives the following diagnostic samples:

| Nodes / physical blocks | Import ms | Edit ms | Import / edit maximum timer gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1517.5 | 781.8 | 425.9 / 67.8 |
| 1000 / 1999 | 5298.7 | 2714.6 | 1508.3 / 259.7 |
| 5000 / 9999 | 27415.4 | 15819.1 | 7520.4 / 2063.7 |

All tiers retain frozen input hashes, complete counts, edited fields, non-refused
Lua and zero page errors. These remain one CPU-profiled sample per tier, not
percentiles or native/resource acceptance. Import regresses against the preceding
24,551.6-ms sample at 5,000 nodes; its maximum pause also increases from 7,377.1 ms.
The shorter edit sample does not establish a speedup: edit capture is not changed
by this projection route. No integrated responsiveness gain is demonstrated.
Moving verification does not remove the remaining synchronous native staging/SVG
load. Exactly byte-matched source attribution still shows substantial native
text measurement and DOM costs, alongside host admission and panel work.

Artifacts are under `/tmp/npcc-l14-text-measure-20261008-B48wSjYh` (the name records
the initial text-measurement investigation, not a shipped text-rendering change).
Terminal scope gates pass runtime 2,133/231 required files, browser 31/11 and
offline build 8/3, all four metrics at 100% per required file, alongside projects
686/92. The final receipt also records build and documentation checks. Functional
coverage is not complete candidate or L14 performance PASS;
frozen responsiveness/percentile/native-resource gates, L15-A packaging and L16
remain open. The next required work is the complete native staged-rendering
boundary, not another attempt to infer whole-import success from Worker timing.

A separate private Canvas primitive probe uses all 10,001 string fields from
the unchanged 5,000-node input, with the actual Blockly font, a second valid font
and an ignored invalid font specification. Replacing repeated identical native
font assignments with a scoped getter-checked assignment filter preserves all
30,003 measured widths exactly (SHA-256
`12de2577d2151f58c5a5c655879f41fe0380176af84713685212ba5883bc6f1b`).
Three alternated pairs give control/filter times 213.1/137.0, 176.7/238.3 and
227.1/204.0 ms. The middle pair regresses despite reducing assignments from
30,003 to three. This disconnected Canvas primitive, without an idle-host
assertion, establishes neither a repeatable timing win nor
complete Blockly field geometry, DOM invalidation cost or editor improvement.
No font filter is integrated. It does not explain away the much larger native
text-measurement and DOM costs in the actual rendered import; whole native
staging/rendering still requires direct investigation.
The initial probe metadata incorrectly assumed concurrent runtime qualification;
the runtime log completed before probe creation. The original metadata is retained
and the final receipt corrects this condition without changing any measured sample.

## Idle Worker request lifetime — 2026-10-08

The capture and preview transports previously installed callbacks inside
`start(job)`. An idle Worker therefore retained the last completed job and its
immutable request. An actual V8 collection probe held the service and Worker
strongly, posted 20 canonical validated 250-node requests using real timers and
a transport test double, then collected between host turns. Before the correction
each transport retained one request both while idle and after disposal. The
unchanged probe fails its zero-retention assertion; its RED receipt is preserved.
After correction the same probe observes zero in both conditions.

Callbacks are now installed once per constructed Worker, in a separate lexical
scope without a job parameter. They select the current pending job only during
delivery and require the same active Worker identity. Finished and retired
callbacks do not read late reply data. Request validation, complete response
protocol, stale revision handling, cancellation, timeout, URL cleanup, idle reuse
and the identical checked fallback are unchanged. Preview alone deliberately
owns one complete successful request/result cache, cleared on changed input and
disposal. Transport callbacks do not introduce another implicit cache.

The integrated offline Chromium regression imports the unchanged 250-node/499-
block balanced corpus and uses both actual bundled Worker compilers. For each
transport it compares all 20 alternating valid/malformed-project replies against
the full host canonical compiler, not a synthetic response. With service and
native Worker strongly retained, CDP collection finds zero request objects after
the final error. A subsequent successful request leaves zero capture requests and
exactly one preview request (the deliberate cache); disposal leaves zero for both.
Each service owns one Worker and revokes its single construction URL. The private
reproduction passes with no page errors. The regression is maintained in
`test/browser/preview.qualification.mjs`; unit tests additionally check callback
identity over 20 jobs, completed/retired read sentinels, errors, timer cleanup and
the unchanged complete transport/fallback matrix.

The first private browser run failed before posting: the probe supplied native
Window timers without their Window receiver, forcing fallback. Its receipt is
not a Worker PASS. The corrected probe binds the real timers to Window, requires
`mode === 'worker'`, 20 actual posts and complete canonical comparisons. The
first project gate passed 688 assertions but correctly failed function coverage
of unused failure sentinels. The test now first verifies that the same sentinel
throws, then supplies it to every idle/retired delivery. No production exclusion,
business oracle or coverage threshold changes.

Artifacts: `/tmp/npcc-l14-worker-retention-20261008-AAxWViVC` (`red.json`,
`green.json`, `browser-results.json` and terminal qualification logs). This proves
host request-object ownership, not whole-browser heap/RSS bounds, JVM resources,
native repeated opens, p50/p95 or whole-L14 acceptance. No latency gain, commit,
deployment or release is inferred. Frozen performance/native resource gates,
mandatory L15-A packaging and L16 remain open.

Two earlier private native-load samples are also retained under
`/tmp/npcc-l14-canvas-isolation-20261008-Hma69YJ6`. Temporarily detaching the native
measurement Canvas or complete block SVG group preserves every block, field,
connection, geometry row, semantic model and Lua at all three balanced tiers.
At 5,000 nodes the respective control/variant samples are 5,523.3/5,038.7 ms
and 5,117.8/4,896.3 ms. Each still blocks the host for several seconds; neither
single-sample experiment is integrated or establishes responsiveness/p95.
The CSS containment experiment failed exact absent-style-attribute restoration;
its failure is retained, not accepted by equating absent and empty attributes.

## Native neighbourhood search — 2026-10-08

A Chrome timeline restricted to an isolated native 5,000-node edit interval attributes
4,761.3 ms of a 5,448.1-ms sample to the delayed native neighbour bump. Sampled
stacks identify `ConnectionDB.getNeighbours`, rather than the changed field's
rendering, as this isolated pause's principal JavaScript cost. The scratch
workspace does not install the existing single-tree authoring bump policy.
That policy already avoids this search on the actual editor's audited sole
tree; the grid targets remaining native searches, including multiple-root
interaction. This isolated result is not a newly removed bottleneck in the
primary balanced editor corpus. Two animation frames do
not establish completion of the independently delayed native bump. The private
comparison now waits for every pending bump before editing and before recording
completion, on both paths. Earlier small-tier samples without that barrier
remain retained and are not complete bump timings.

The application installs a disposable 64-unit XY grid only on unmodified
databases whose methods match the pinned public Blockly 10.4.3. Exact native
distance, pivot, equal-Y boundary behavior and candidate order are retained.
Insertion and removal invalidate before mutation, including failure; unusual
numeric inputs, excessive search radii and foreign providers are delegated.
Retirement clears derived references and removes only still-owned methods.
No global prototype, connection ordering, serializer or drag policy changes.

Private full-geometry/control comparisons retain every physical block, field,
connection coordinate, tracking state, actual ordered database, complete business
semantics and generated Lua. At 5,000 nodes, the settled XY-grid sample is
4,274.5/664.2 ms control/candidate; maximum timer gaps are 3,680.8/532.3 ms.
There are 29,997 searches and 54,897 tested grid candidates. The previous X-only
index tested 47,767,860 candidates and still paused for 1,689.9 ms; it is not
shipped. Earlier identical-coordinate/index and SVG-attribute filters did not
establish a timing win and are not shipped either. Paced whole-SVG attachment
regressed to 51,918.9 ms and is rejected, despite exact output preservation.

Artifacts: `/tmp/npcc-l14-connection-index-20261008-5shJtNUq` (control edit trace,
analysis, spatial/grid comparisons and native ordered-search oracles), and
`/tmp/npcc-l14-preconnect-render-20261008-4yImEGGo` (rejected staged rendering).
These are single-sample component diagnostics, not whole-editor p95, memory,
native game or release acceptance. The 100-ms frozen responsiveness gate still
fails; no budget, reference corpus or correctness oracle has been relaxed.

The complete offline editor diagnostic, using the original CPU-profiled runner
and unchanged corpus/viewport/locale/30-second completion wait, gives:

| Nodes / physical blocks | Import ms | Edit ms | Maximum import / edit gap ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 1522.0 | 793.0 | 422.3 / 67.3 |
| 1000 / 1999 | 5703.3 | 2745.6 | 1816.5 / 253.1 |
| 5000 / 9999 | 27988.8 | 17683.6 | 7531.7 / 2160.4 |

Every complete input is accepted, all physical/business counts are preserved,
the edited field survives, output is not refused and page errors are empty.
At 5,000 nodes these total timings regress against the preceding 27,415.4-ms
import and 15,819.1-ms edit diagnostic. This is neither evidence of an integrated
speedup nor proof that the new grid caused that variation. The component search
win must not be substituted for whole-editor latency/percentile acceptance.
CPU profiles and `after-browser.json` are retained with the comparison artifacts.

The preceding frozen development cohort (542 files, SHA-256
`0942c70b14e564f78fd5d7652aa89ec2db15986d4075a9765df1d1441593e507`)
passes eight sequential terminal-zero gates: build, runtime, projects, browser,
offline build, documentation, whitespace checks and unchanged-cohort checks.
Counts are runtime 2,141/233 required files, projects 688/92, browser 33/11 and
offline 8/3, with all four metrics at 100% for each included file. Documentation
passes 34 assertions. The maintained real-browser index recipe compares all
4,491 ordered searches on 499 physical blocks and verifies BFCache preservation
and terminal method retirement. Browser-driver coverage is not full bundle or
native-game coverage. The original mixed-source exploratory runtime failure is
preserved separately, not relabeled PASS. The final receipt is
`checkpoint-final.json` in the comparison directory.

A subsequent actual-editor timeline at 5,000 nodes observes exactly one wrapped
root and zero neighbour queries. Import/edit take 28,642.1/17,633.2 ms, with
maximum timer gaps of 7,865.6/2,290.6 ms. Every physical/business count, edited
field and accepted output is preserved, with zero page errors. An edit starts
with a 966.2-ms native render animation frame, then substantial SVG/document
prepaint, paint and layer work. Import includes separate 824.2/618.6-ms layout
events and a 614.9-ms style update. These nested events must not be summed as
independent elapsed work; the timeline categories do not provide a complete
JavaScript task attribution. Trace/CPU profiles are under
`/tmp/npcc-l14-editor-timeline-20261008-YqulF1j7`. This directs the next work to
complete native rendering and host publication, not another neighbour-search
optimization or a claim that the renderer is generically incapable of scaling.
That preceding addition documents the already-qualified executable cohort; it does
not change application code or establish L14/resource/percentile/release PASS.

A subsequent coordinate-provider counterexample exposes a separate compatibility
defect: a dynamic X getter is read once by native lookup but seven times by the
index, changing the selected neighbour. The preserved RED is
`coordinate-provider-red.log`. The correction indexes only own data-coordinate
properties; accessor/inherited providers on either the query or indexed rows
delegate without extra getter evaluation. Internal coordinate mutations still
follow native movement/tracking/database methods, not external replacement of
private fields. Added getter-count, inherited/missing/primitive/callable-provider
and native-error tests retain the native ordered oracle. This is newer application
code than the eight-gate cohort described above; its fresh qualification must be
reported separately, not inferred from that preceding PASS.

That coordinate-provider correction is now independently qualified on a fresh
542-file cohort, SHA-256
`5e76dce875b0b7f1c71be7ff208f4762019c111d150cbe3a3e3b5a8248204baa`.
All eight sequential gates terminate at zero: runtime 2,142/233 required files,
projects 688/92, browser 33/11, offline 8/3 and documentation 34 assertions,
with build, whitespace and unchanged-cohort checks. Every required file has
100% lines, branches, statements and functions, with no skipped coverage.
The real-browser ordered-search recipe also checks a dynamic getter's exact
native results and one-read count. The receipt is
`/tmp/npcc-l14-coordinate-provider-20261008-rTtxwjlB/checkpoint-final.json`,
SHA-256 `00bd833c2ef5cde6152121ea9ee336a2eb8ef7e57f7b530ccddd9c158c9a3933`.
The six protected user files, branch/head and frozen performance budgets are
rechecked there. This is development correctness qualification, not L14/G5 or
release acceptance.

### Actual-editor connection relocation diagnostic

A separate private comparison now isolates the actual native render frame's
component-location update. One complete public project per tier is migrated and
frozen before both control and candidate imports. Both imports must reconstruct
the exact complete native workspace; post-edit geometry, every field, connection
coordinates/offsets/tracking, ordered database arrays, serialization, business
semantics and generated Lua must match without removing identities from the
oracle. The initial independently migrated comparison fails because business
IDs legitimately differ; its failure and both complete snapshots remain under
`/tmp/npcc-l14-native-relocation-20261008-IXfZAAug` and are not labeled qualified.

The candidate skips a native connection move only for identical finite X/Y,
tracked membership and no adjacent equal-Y tie in the actual database. Ties and
other cases retain native removal/insertion. This disposable-browser experiment
does change a prototype and is **not shipped**: integration would require owned
per-instance methods, provider/coordinate/failure guards and lifecycle evidence.
It does not skip icon/field callbacks, omit physical blocks or hide SVG content.

| Nodes / physical blocks | Component update control / candidate ms | Complete edit control / candidate ms | Maximum edit gap control / candidate ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 6.1 / 2.8 | 877.0 / 885.3 | 72.2 / 71.5 |
| 1000 / 1999 | 60.5 / 5.8 | 2536.6 / 2610.7 | 308.2 / 260.6 |
| 5000 / 9999 | 898.3 / 22.9 | 16092.8 / 15187.3 | 1620.9 / 1597.3 |

There are 1,497/5,997/29,997 skipped identical moves and no tied/delegated move
in these three balanced edit samples. The root renderer itself takes only
0.7–1.5 ms: the large native-frame JavaScript cost is the recursive component
update/database relocation, not drawing the changed root. All complete oracles
pass and page errors are empty. Artifacts and input/project/snapshot hashes are
under `/tmp/npcc-l14-native-relocation-frozen-20261008-OvZaSUWP`.
Concurrent qualification activity is explicit; these are not idle-host or p95
samples. Small-tier total times do not improve and the 5,000-node timer gap
still approaches 1.6 seconds. The component result therefore supplies a guarded
integration candidate, not a responsiveness PASS or a general causal speedup.

### Owned native relocation integration

The relocation candidate is now integrated into the existing workspace owner,
not a global prototype. Each qualified native rendered member owns its move
method only while enrolled in its actual database. Exact pinned move/index
providers, own data-coordinate descriptors, writable assignments, live tracking,
unchanged database providers/array identity and complete native membership are
checked before an unchanged move can be skipped. Exceptional Y insertion is
not enrolled: native insertion precedes assignment, so its actual new Y argument
must be checked rather than the previous coordinate. Equal-Y ties, getters,
foreign/changed providers, tracking/membership failures and signed-zero changes
retain the original native path. Icon/field callbacks and rendering remain native.

Removal retires the actual receiver's member before mutation, including borrowed
calls and failure. Owner retirement clears every membership record, restores
only still-owned configurable methods and preserves a newer/foreign instance
method. A subsequently nonconfigurable owned method delegates natively after
retirement rather than making cleanup throw. Fifteen independent native tests
reach 100% lines, branches, statements and functions for the two required files.
The focused real-browser recipes verify retained BFCache method identity,
terminal retirement and actual GC of a removed block and all its connections
while the owning workspace remains alive. Their 2 PASS/6 SKIP count is focused
evidence, not a complete browser-suite PASS.

The complete production comparison reuses the preceding public project bytes
and compares both live complete snapshots, including optional undefined fields,
as well as every byte of the preceding persisted native snapshot. No prototype
changes are made. The control selects the exact original SDK move per instance;
the candidate uses all production guards without instrumentation of the moves.

| Nodes / physical blocks | Component update control / production ms | Complete edit control / production ms | Maximum edit gap control / production ms |
| --- | ---: | ---: | ---: |
| 250 / 499 | 7.3 / 5.1 | 831.9 / 843.7 | 76.9 / 72.4 |
| 1000 / 1999 | 45.4 / 13.0 | 2661.2 / 2688.8 | 244.9 / 265.9 |
| 5000 / 9999 | 983.5 / 56.9 | 16219.6 / 15328.2 | 1749.9 / 1581.8 |

All three exact geometry/field/coordinate/tracking/database-order/serialization/
business/Lua oracles pass, including the preceding native references. Artifacts
are under `/tmp/npcc-l14-owned-relocation-production-20261008-GXKTvKfh`.
The first driver attempt under `/tmp/npcc-l14-owned-relocation-20261008-nIAk5ao2`
fails by comparing a live object's undefined-valued keys against their absence
in the historical JSON representation. Both persisted snapshots are independently
confirmed byte-identical; the corrected driver compares that historical JSON
representation without weakening the separate live control/candidate oracle.
The failed attempt remains retained, not relabeled qualified.

These are single diagnostic samples, not idle-host/p95, import or full resource
qualification. The main-frame responsiveness target still fails by over an order
of magnitude. The next work remains native/DOM publication pacing and measured
browser painting, not further search tuning on the already-skipped sole-tree bump.
Fresh full-cohort correctness gates for this integration now pass independently.
The 542-file cohort is
`b28c22cd036a7d994eec65734223935e1a3822e2964a09564f760fc7ae0e6813`.
All eight terminal gates are zero: runtime 2,150/233 required files, projects
688/92, browser 34/11 with no skips, offline 8/3, documentation 34, build,
whitespace and unchanged-cohort verification. All four metrics are 100% for
every required file. Six protected user files and the original frozen budgets
are unchanged. The qualified generated HTML matches the measured production
comparison exactly. Receipt:
`/tmp/npcc-l14-owned-relocation-20261008-nIAk5ao2/checkpoint-final.json`,
SHA-256 `94ebe8f90b3da73f3e3a72824f4d712e43df28539317f9358ed1fe1b308ee708`.
This is not a full browser-bundle/native-game coverage or L14/G5/release PASS.

### Remaining presentation diagnostics

Private offscreen-paint comparisons keep every physical block and its complete
native geometry, fields, connections, ordered database, serialization, business
semantics and Lua. Only root-group visibility is changed outside the current
viewport, with 100-unit overscan; nothing is removed from the workload. Both
paths retain production relocation. At 5,000 nodes, the direct native-position
variant samples 15,803.1/14,084.0 ms total edit and 1,536.7/1,247.1-ms maximum
gaps; its component frame grows from 61.8 to 325.0 ms. A subsequent ephemeral
DOM-relative cache preserves native child-to-parent floating-point addition
order and independently verifies each computed position against the actual
native API. It still samples 16,765.9/25,830.3-ms total edit and
1,805.7/1,897.6-ms maximum gaps at 5,000 nodes; component work is 66.9/376.0 ms.
All three tiers pass the complete correctness oracles in both experiments.
These do not establish a stable responsiveness win and are **not integrated**;
scroll, selection, drag and retirement behavior are also unqualified. Concurrent
qualification activity is explicit, so these are not idle-host or percentile
results. Artifacts: `/tmp/npcc-l14-viewport-paint-20261008-FJaurG58` and
`/tmp/npcc-l14-viewport-cached-paint-20261008-Bzz4CZqF`.

A separate same-parent cloned-native-textarea probe identifies another remaining
host cost without touching the real editor's value or format. The complete
5,000-node public project has 28,819,676 pretty-printed characters and 332,565
lines; its native value assignment takes 361.9 ms with soft wrapping and
300.7 ms with wrapping disabled. The same complete JSON value encoded compactly
has 9,579,897 characters and assigns in 29.1/25.9 ms. Every literal assigned value
and parsed business document is checked. This is a setter microbenchmark, not
a whole-editor result or a decision to remove readable JSON. Disabling wrapping
alone does not remove the oversized single-task setter cost. The next editor
work must preserve complete content, user drafts, public admission guards and
readable editing while addressing this publication path. Artifact:
`/tmp/npcc-l14-json-control-20261008-7Gc0VXIV`. No production presentation code,
formatting or responsiveness budget is changed by these diagnostics.

### Complete JSON textbox publication — development candidate

The project JSON control now uses pinned, locally bundled CodeMirror state/view
and standard plaintext commands/history. Its complete immutable editing document,
not its virtualized viewport, supplies the authoring value. One serialization is
owned by that actual document identity. This is an explicit textbox adapter, not
a native textarea getter returning an unrelated hidden payload. Full admission,
live value/ownership checks, focused/unapplied drafts and the original canonical
two-space formatting remain unchanged. Unsupported hosts keep the real native
textarea. Unchanged publication preserves document/selection identity; replacement
resets obsolete undo history without dispatching an artificial edit. User typing,
clipboard paste and undo/redo publish the actual current editing document.

The earlier handwritten contenteditable/chunk prototype is rejected. Closed
publication was fast, but native multiline insertion and boundary/placeholder
semantics failed literal comparison with a real textarea. Its failed oracles and
private source copies remain under
`/tmp/npcc-l14-json-publication-20261008-r3aRb0CO`; no prototype code is shipped.
The specialized adapter's native keyboard/clipboard/replacement/undo oracles and
project apply/draft/BFCache/fallback recipes pass. Targeted adapter assertions
reach 100% lines, branches, statements and functions per required file. Complete
cohort qualification and final-bundle diagnostics are recorded below.

The first complete three-tier diagnostic preserves every previous native
geometry/field/coordinate/tracking/database-order/serialization/business/Lua
snapshot and verifies every displayed canonical JSON byte against the controller.
Both paths retain production relocation. At 5,000 nodes/9,999 physical blocks,
native-textarea/CodeMirror publication samples 471.2/91.8 ms; complete edits sample
15,577.3/14,766.6 ms and maximum gaps 1,458.9/1,408.3 ms. These are single concurrent
diagnostics, not idle-host or percentile acceptance. They precede the additional
terminal cleanup below; final-source observations require the final bundle.

Retirement clears the actual document/history through the public state API before
destroying the view and releases the adapter's document/string/DOM/view references.
Real Chromium GC collects twenty replaced complete 28,819,676-character documents
while the view remains alive, and the final document even when an external caller
retains the detached content DOM. The initial empty-view GC assertion failed;
a private heap snapshot identified a Blink layout/OOF-fragment chain through the
remaining adapter-owned container. Disposal now removes that container, without
deleting private SDK/prototype/engine references. A fresh production probe collects
both document and view after releasing the external DOM holder, two frames and a
native layout read. Its twenty replacement checks and terminal assertions pass;
the original stronger view-GC assertion while externally retaining the SDK DOM
still fails and remains a documented limitation, not a relabeled PASS.
The scoped production receipt is `retention-owned/retention-results.json` under
`/tmp/npcc-l14-json-qualified-20261008-nLdANJ3p`. This is not whole-editor retention,
peak-memory or percentile qualification. The caret uses the actual foreground
color on the dark theme, verified in both the custom and native fallback textbox.
Whole-editor/native retention and the frozen 100-ms target remain open, together
with L14, L15-A, L16 and G5. No game restart, deployment, commit or push accompanies
this candidate; all added dependencies and notices are public JavaScript, not
external StarMade Java source.

The final frozen 545-file cohort is
`9c0a7b224361fdc6490e64e68ba3274f898f9ded373217ee157a69b0e23c6145`.
All eight terminal gates pass: build, runtime, projects, browser, offline,
documentation, diff and cohort verification. Actual counts are 2,154 runtime,
692 project, 36 browser, eight offline and 34 documentation assertions/recipes;
there are no skipped tests. Required per-file coverage gates reach 100% lines,
branches, statements and functions across 233 runtime, 94 project, 12 browser-test
and three offline files. Browser-test coverage is Node-side recipe coverage,
not whole-browser-bundle, vendor or native-game coverage. The receipt, logs and
snapshots are under `/tmp/npcc-l14-json-final-20261008-iLcAE7hM`.

The final bundle's complete three-tier differential again matches all native
geometry, fields, connection coordinates/tracking/database ordering,
serialization, business data and Lua, and every canonical textbox byte. At 5,000
nodes/9,999 physical blocks, native-textarea/CodeMirror publication samples
453.4/77.3 ms; complete edits sample 15,681.6/13,529.7 ms and maximum timer gaps
1,496.4/1,379.6 ms. These single concurrent observations are not percentile or
idle-host qualification: the unchanged 100-ms L14 budget remains failed. This
documentation-only addendum follows the frozen code campaign; it receives its
own documentation/diff checks and a cohort comparison requiring this file to be
the sole changed file.

### Read-only guard ownership — development candidate

A fresh exact-build 5,000-node Chromium trace again observes the unchanged sole
native tree and zero neighbour queries. Import/edit sample 26,409.5/14,030.3 ms;
maximum timer gaps are 7,426.5/1,342.8 ms, with no page errors or lost nodes/blocks.
The edit includes 304.6/283.3-ms layerization events, 197.3-ms document painting,
174.4-ms SVG painting, a 182.4-ms scheduling callback and a 402.3-ms message task.
These nested events must not be summed as independent elapsed work. Profiling
also attributes 224.3 ms of sampled self time to detached draft DTO reads.
Artifacts: `/tmp/npcc-l14-current-timeline-20261008-9ROEgC0w`. Profiling overhead,
single observations and current host activity preclude percentile acceptance.

Four private outer-SVG isolation variants preserve every complete native
geometry/field/connection/database-order/serialization/business/Lua oracle.
Their maximum edit gaps are 1,214.0 ms (control), 1,133.1 ms (layer hint),
1,283.0 ms (layout/paint containment) and 1,030.1 ms (both). None meets the unchanged
100-ms target, and no stable gain or interaction/resource qualification is
established. No variant is integrated. Artifacts:
`/tmp/npcc-l14-paint-isolation-20261008-MhrLWdjN`.

Catalogue search and its asynchronous/selection stamp checks now obtain the
complete immutable business read view, rather than an unused editable clone.
Native-package export, staging admission checks and explicit apply guards also
use the private read-only path. Every invocation still rechecks the actual JSON,
workspace, project/dialogue ownership, editability and complete stamp; no partial
fingerprint, permission cache or skipped admission is introduced. The public
`businessDraft()` and successful staging return remain independent mutable DTOs;
catalogue import and other mutation consumers keep their existing ownership.
Older hosts retain the detached-read fallback. Explicit text-editor checks are
unchanged. New assertions exercise literal invalid drafts, uncaptured workspace
changes, frozen complete catalogue data, editable staging returns and retained
old immutable snapshots. The initial focused run passes 73 assertions; complete
qualification and three-tier diagnostics are recorded under
`/tmp/npcc-l14-readonly-guards-20261008-XEl7pkHp`. This is not an L14/G5 or release
acceptance claim, and does not change any frozen budget.

The complete three-tier differential preserves all preceding native snapshots
and canonical textbox bytes. At 5,000 nodes, complete edit samples are
13,033.1/12,999.9 ms and maximum gaps 1,306.7/1,274.9 ms before/after. No stable
whole-editor speedup follows from these single concurrent observations. The
driver's all-zero copy counters used the wrong `canonical` discriminator instead
of `ProjectLoad.original` and are invalid attribution, not evidence of zero
copies. Separate native query events on the complete 5,000-node project, with
no catalogue selected, verify one full mutable DTO copy before and zero after.
Copy samples are 228.9–244.3 ms before; complete guarded events sample
272.3–291.8/41.0–42.5 ms. Project and Lua bytes remain identical. This measures the
live guard before the empty-selection return, not populated-catalogue resource
opening/search performance. Receipt: `clone-ownership.json` in the group directory.
The first exploratory import setup times out before establishing acceptance;
its original source/log remain non-qualified. The corrected attribution recipe
explicitly joins and asserts the existing import callback, without certifying
native file-event wiring.

The first full frozen campaign passes runtime, build, offline, documentation,
diff and cohort checks, but blocks on an unused test trap function and a browser
replacement oracle that selects only the virtualized DOM. Its two failed gates
are retained, not relabeled PASS. The read-only catalogue fixture now exposes no
editable DTO port, preserving the same search/frozen-data/live-refusal assertions.
The replacement recipe uses actual Control+A, independently asserts selection
from zero to the full document length, then inserts text and compares every byte
with the native textarea. It does not drop the boundary/replacement case or
replace the document with viewport content. Two focused keyboard recipes pass.
The closing campaign reruns the complete affected project/browser suites and
documentation/diff/cohort checks; reuse of other results requires identical
application sources and unchanged required coverage inputs. Qualification is
reported in its separate closing receipt, not inferred from the first campaign.

The test-only closing campaign now passes all five rerun gates: projects,
browser, documentation, diff and unchanged-cohort verification. Actual counts
are 694 project assertions, 36 browser recipes and 34 documentation assertions,
with no test skips. Required project/browser files reach 100% lines, branches,
statements and functions. Runtime 2,156/233 required files, offline 8/3 and build
retain their preceding successful results only after checking every required
coverage input hash and all unchanged application sources; the changed executable
fixtures are fully rerun in their own suites. This is not an all-zero relabeling
of the original failed campaign. Closing receipt:
`/tmp/npcc-l14-readonly-closing-20261009-XFysenKD/checkpoint-final.json`, SHA-256
`debde2db4f58e239814425ba880f205f84c3d5082dc60ef2bae4a7735127e877`.
The frozen 545-file closing cohort is
`f84b440e568fa46fa8b4d10db4674d0ab0b8f2d95b3d2a29ef01b20ae9b36186`.
This final results/changelog addendum changes documentation only and receives
separate documentation/diff/cohort checks. No performance budget, protected
user file, Java dependency/source, game state, branch/head or publication status
is changed. L14, L15-A, L16 and G5 remain open.

## Complete Lua presentation and isolated subtree experiment — 2026-10-09

The principal developer replaces the preview's repeated whole-template parsing
with an owned complete lexical/DOM presentation. Small changes reuse exact
unchanged prefix/suffix nodes; substantial replacements still use the unchanged
minimal colorizer and native HTML parser. No Lua, business data, physical block,
validation, route or connection is omitted. Parser-normalized characters and
malformed UTF-16 retain the original host parsing/error behavior. Native DOM
mutation observation invalidates foreign changes, including unchanged-source
calls; the host's preview-state attribute is not document content. The single
current presentation retires before mutation/failure and on terminal pagehide,
while persisted pages retain their owner. This is not an admission/cache shortcut.

The separate mandatory `test:coverage:lua-preview` covers the new renderer,
unchanged colorizer and assertions at 100% lines, branches, functions and
statements per file, without exclusions. Deterministic lexical cases compare
with the unchanged colorizer and actual host parser, including host errors.
Failed exploratory cases remain recorded: malformed surrogate sampling exposes
the reference JSDOM parser's `Invalid code point 1706562`; a subsequent renderer
test exposes accidental invalidation by the host's own preview-state attribute.
Both behaviors now have explicit positive/negative or ownership assertions.
The first full campaign also retains a real release-chain contract failure:
the strict expected chain had not yet included the new mandatory gate. Its
runtime/documentation rows remain FAIL, not retrospectively renamed PASS. The
corrected contract retains every original gate and asserts the new renderer/
colorizer/test scope and blocking thresholds. Closing qualification is separate.

Private evidence directory:
`/tmp/npcc-l14-subtree-paint-20261009-81kcr73J`.
The detached Chromium microdiagnostic checks 10,014 literal lexer oracles and
24 complete HTML/text updates of the 1,402,833-character generated Lua. After
three warmups, its 21 detached updates have p95 256.2/25.9 ms before/after. This
is detached presentation cost, not whole-editor input p95 or L14 acceptance.

The actual production differential retains the preceding frozen public projects,
all 499/1,999/9,999 physical blocks, native fields/geometry/ordered connection
databases, serialization, business semantics and Lua. Complete native snapshots
also match the earlier persisted native reference; actual editor JSON equals
controller export, and complete highlighted HTML is byte-identical across sides.

| Business nodes | Complete edit before/after, ms | Maximum timer gap before/after, ms |
| --- | --- | --- |
| 250 | 836.8 / 772.1 | 76.9 / 69.5 |
| 1,000 | 2,347.9 / 2,381.0 | 243.2 / 253.7 |
| 5,000 | 13,100.4 / 13,847.1 | 1,219.1 / 1,331.1 |

These are single samples on an active host with concurrent qualification, not
an idle-host or stable whole-editor speedup claim. Separate complete 5,000-node
attribution delegates actual native document/output methods: one complete
highlight template before, zero after, with one incremental insertion and no
whole replacement. Its full native/HTML oracles pass; timer gaps still sample
1,203.6/1,170.2 ms. No hidden/truncated code output makes these results faster.

Twenty actual default-project root-field edits each preserve full highlighted
HTML. Native Chromium collection retains zero of the 19 replaced string nodes
while the current node remains live. BFCache pagehide keeps one active observer
without disconnecting it; terminal pagehide disconnects the final observer.
This is sampled DOM ownership, not a whole-heap/native-game retention PASS.

A different, non-shipped experiment computes complete descendant bounds and
hides only maximal offscreen SVG subtrees. All 9,999 native blocks/DOM nodes and
complete native/model/Lua oracles remain; 12 hidden subtree roots leave 23
visible ancestors/blocks. Samples decrease the maximum gap from 1,261.1 to
895.0 ms, still failing the frozen 100-ms input budget. Offscreen editing,
scroll/selection/drag and disposal remain unqualified, so this variant is not
integrated. The whole-editor performance gate, L15-A, L16 and G5 remain open.
No game restart/mutation, external Java copy, commit, push or deployment command
is part of this step. The user's L13 restart authorization was already exercised
and qualified on 2026-10-07; `docs/L13_CHECKPOINT.json` records the native proof.

The separate closing campaign now terminates zero for all seven rerun gates:
build, complete Lua presentation, complete runtime, offline build, documentation,
diff and cohort. Counts are 2,162 runtime tests, five presentation tests, eight
offline tests and 35 documentation assertions; every required file reaches all
four 100% coverage metrics with zero skips. The 694-test/94-file project result
and 36-recipe/12-file browser result are reused only after independently checking
every covered input and every application-source hash. The only package-script
change extends presentation coverage to its unchanged colorizer; all other
scripts and every non-script package/dependency field are identical. This does
not relabel the original failed runtime/documentation campaign. The qualified
547-file source cohort is
`7d940c8656ad15d850cf409f3ec70a7aa7062ddd017978eb068798be21329b97`.
Receipt: `/tmp/npcc-l14-lua-closing-20261009-rvPDEn4n/checkpoint-final.json`,
SHA-256 `c419e9bb4802904a2cba217975463e06883efb735d741c843e7a90eb22eff4e3`.
This final documentation-only addendum receives its own documentation/diff/
cohort checks; it does not change qualified application or fixture code.

A fresh complete 5,000-node timeline on the unchanged qualified editor remains
diagnostic, with profiling overhead and an active host. Import completes in
25,796.0 ms (maximum gap 7,497.8 ms); the real root edit completes in 13,159.6 ms
(gap 1,333.3 ms), with 5,000 business nodes/9,999 physical blocks, requested field
preserved, native Lua accepted and no page errors. Paired trace intervals include
Layerize 298.5/273.4 ms, document Paint 189.6 ms, nested SVG Paint 171.4 ms,
PrePaint 162.5 ms, HandlePostMessage 204.1 ms and Layout 143.4 ms. Nested events
are not summed as independent work. Evidence:
`/tmp/npcc-l14-lua-timeline-20261009-XZMYJqwh/analysis-complete.json`.
Sampled CPU/source mapping still identifies complete JSON inspection/schema
walks, canonical `prepareNpcProjectLoadAsync` stringification, independent public
project cloning, authoring-row publication and native layout work. This motivates
further paced publication/rendering analysis, not weaker admission or a smaller
corpus; it does not assign all remaining latency to the Lua colorizer.

Another non-shipped control/candidate experiment delegates every native SVG
attribute setter except one identical primitive transform write. Complete native
and HTML oracles remain identical, but maximum gaps sample 1,188.2/1,344.5 ms;
there is no demonstrated whole-editor gain. Mutation-observer side effects,
dynamic providers and retirement are unqualified. Do not repeat or integrate
this variant on the strength of its unchanged geometry alone. Evidence:
`/tmp/npcc-l14-svg-noop-20261009-qkLSaT4O/production-results.json`.

## Cooperative JSON encoding trials — 2026-10-09, REJECTED

Both prototypes are removed from production. They preserve complete native
bytes, but the integrated editor is slower and still fails the frozen 100-ms
input-responsiveness budget. Source-only microbenchmarks do not override that
result. The original two source files and complete browser build are restored
byte-identically to the preceding qualified Lua-renderer checkpoint; all other
application sources, required test inputs and protected files must match that
checkpoint before its passing correctness gates can be reused.

The first prototype emits every JSON token cooperatively after the full
native-origin/depth/unsafe-key walk. Public mutable DTO serialization, generic
parser descriptor checks and full 32-MiB UTF-8 admission are unchanged. Native
ordering, numbers, escaping, empty containers and pretty formatting remain exact;
bounded quoting preserves paired and lone surrogates. Native hook/host fallback
ports and actual compact growth have complete native-byte oracles.

The first real nine-gate campaign is terminal FAIL: runtime has 2,166 passing
and three failing assertions (projection wait and both example-load deadlines);
projects has 700 passing and one projection-wait failure. Runtime coverage alone
is 100%, not a functional PASS. The other seven rows are exit 0, and none
replaces the failed rows. The integrated 5,000-node edit takes 12,513.9 ms in
the exact baseline versus 17,841.9 ms in the prototype, with timer gaps
1,220.8/1,248.2 ms. Complete native/JSON/Lua/highlighted-HTML oracles still match;
that does not make the regression acceptable.

The second prototype groups bounded native subtrees after a complete paced
size index. Its invocation-local WeakMap holds conservative encoding bounds,
not validation or permission. Long keys/scalars remain bounded; pretty global
indentation and every byte are exact. Descriptor guards check host serializers,
key providers and inherited JSON hooks after every host yield. Changed hosts
discard private partial work and receive the complete original value once;
serializer getters are evaluated once, foreign key-provider getters are not
evaluated by encoding. No partial result is published.

The unchanged project-UI/example/writer focused suite passes (100 tests).
The final nine writer tests and complete helper achieve 100% lines, branches,
functions and statements per file, with no exclusions. The first targeted
coverage attempt remains FAIL for a missing multi-element pretty case and an
unexercised fixture getter. Stronger assertions exercise both formats and
independently demonstrate that the getter fixture is observable.

Private component measurements use the same full public projects, three warmups
and 21 samples per compact/pretty/control/candidate. At 5,000 nodes, pretty
encoding p95 is native/cooperative 180.7/811.0 ms, with timer-gap p95
181.1/32.8 ms and identical complete bytes in every sample. The first observer
could clear its interval before delivering an overdue native timer; its zero
control gaps are not responsiveness evidence. The corrected observer waits two
actual frames on both paths. These are isolated component results, not
whole-editor acceptance.

The full second browser comparison preserves all 499/1,999/9,999 native blocks,
geometry, fields, transforms, connection coordinates/tracking/ordered database
arrays, complete serialization, semantics, Lua, and actual highlighted HTML.
Canonical textbox JSON equals controller export on both paths. Both snapshots
also match the preceding persisted native reference.

| Nodes | Baseline / grouped total edit ms | Baseline / grouped maximum timer gap ms |
| ---: | ---: | ---: |
| 250 | 741.9 / 824.5 | 62.0 / 83.5 |
| 1,000 | 2,261.3 / 2,408.5 | 225.5 / 203.1 |
| 5,000 | 11,937.5 / 13,580.7 | 1,187.6 / 1,309.0 |

These are one-shot whole-editor measurements, not p95 or a stable gain claim.
The grouped prototype is also rejected. Its sources, nine-case assertions,
reports, complete browser artifact and byte-identical reconstruction proof are
retained outside the worktree; its full nine-gate acceptance is not claimed.

First evidence: `/tmp/npcc-l14-json-writing-20261009-Oo99cUJb`.
Second evidence/restoration: `/tmp/npcc-l14-json-batched-20261009-cmb2nEhc`.
The restored HTML SHA-256 is
`b16dc06634763b60dcd5fde868de08dbf17c31c223a34b40ff7efa2c1047d80c`.
No threshold, corpus, oracle, native movement/read guard, Java source, deployment
command, game world, server process, commit or release is changed by these trials.
L14 and L15-A/L16/G5 remain OPEN/NOT QUALIFIED. Follow-up must address complete
editor costs (including native layout/paint and remaining full-read work), not
ship the rejected encoder or claim that JSON alone causes the whole timer gap.

## Complete panel admission and translation-report reads — 2026-10-09

Fresh private timing preserves the 5,000-node public corpus and 9,999 physical
native blocks. Whole native/JSON/Lua/highlighted-HTML oracles match the preceding
uninstrumented reference. The first guarded business read takes 540.9 ms; later
reads take 37.5–42.6 ms. The translation refresh takes 611.8 ms, and the initial
authoring refresh's synchronous part takes 381.1 ms. Nested wrapper durations
must not be added together or mistaken for CPU-only/p95 measurements.
Evidence: `/tmp/npcc-l14-panel-admission-20261009-tFa03UFY/diagnostic-results.json`.

The principal developer implements the related panel paths as one group:

- Before complete panels render, prewarm raw-byte draft admission through the
  existing cooperative loader and deep-freezer. Only complete exact raw strings
  are cached, never caller DTOs or an "already valid" token. Invalid bytes retain
  their complete normal diagnostics. Synchronous custom-loader behavior remains.
- Cancel obsolete preparation on a newer read/prepare; failures never publish
  partial data. Recheck current owner, epoch, file, canonical bytes and actual
  JSON controls after every host yield. Full actual workspace/business checks
  bracket preparation and still run on every ordinary read/edit boundary.
- Derive translation reports from the private admitted business read after the
  live complete stamp guard. The already-admitted helper is analogous to the
  existing compiler translation index, not a mutable DTO admission path. Public
  `projectTextReport` still performs its entire descriptor/schema/snapshot checks,
  and text replacements still use the unchanged checked update API. Legacy hosts
  without the internal report port retain the full public-report fallback.

Initial focused integration has 93 passing assertions; strengthened fixtures
exercise complete preparation, stale owners/epochs/export providers, changed
controls/files/workspaces, noneditable views, rejected schedulers, retirement,
custom loader ports, immutable/full-byte reads, foreign stamps and old hosts.
The first targeted coverage campaign has 95 passing tests, but remains FAIL
because its narrow fixture set does not cover all existing `projectUi.js` paths
(96.14% lines/96.71% branches). Other targeted files reach all four metrics at
100%; no exclusions or threshold changes are introduced. Full project/runtime
gates, not this partial campaign, determine final correctness qualification.

Whole-editor one-shot comparison uses the exact qualified
`b16dc06634763b60dcd5fde868de08dbf17c31c223a34b40ff7efa2c1047d80c`
baseline and candidate `b05024ee7bcb49c00188756c7859dcbe457d7a4020f58d628d5499b7947b35c1`.
Every native field/geometry/transform, connection coordinate/tracking/ordered DB
entry, full serialization/semantics/Lua and highlighted HTML remains identical.
Both paths preserve the full canonical textbox value equal to controller export.

| Nodes | Baseline / panel total edit ms | Baseline / panel maximum timer gap ms |
| ---: | ---: | ---: |
| 250 | 790.7 / 780.4 | 57.3 / 53.3 |
| 1,000 | 2,156.5 / 2,182.3 | 212.5 / 144.3 |
| 5,000 | 12,140.8 / 12,641.5 | 1,128.5 / 740.2 |

The 5,000-node maximum pause improves, while total time is slightly longer. This
is not a stable p95 claim, 100-ms responsiveness PASS, full memory qualification,
native-game/release PASS, or permission to weaken the frozen corpus/budgets.
The reused diagnostic template's first result incorrectly describes the new
candidate as cooperative JSON *encoding*. Its scope addendum binds the original
artifact/result hashes and corrects that description: encoding is unchanged;
the measured changes are complete panel admission and private report derivation.
Evidence/qualification: `/tmp/npcc-l14-panel-complete-20261009-yaAInEYt`.
Grouped correctness qualification is complete on one unchanged 547-file cohort
`53732f4df90511db924e74430d8e5a2128ce4799067d52e645229867e731d0d5`.
All nine actual terminal gates exit 0. Runtime has 2,166 passing tests/233 covered
files; projects 698/94; browser 36/12; Lua presentation 5/3; offline build 8/3;
documentation 35. Every required covered file reaches 100% lines, branches,
functions and statements, with zero skipped coverage. The failed narrow campaign
is retained as FAIL. The current whole HTML still matches the measured candidate.
Receipt: `checkpoint-final.json` in the second evidence directory, SHA-256
`efd32200e6204ca749703c573e58cb675394d72f07443b76e40734087458c1ab`.
This closes only the complete panel-read correctness scope. It does not certify
legacy/global coverage, frozen performance p95/RSS, live-game changes or release.
L14/L15-A/L16/G5 remain open. This final documentation-only addendum must retain
all application/test hashes and pass its own documentation/diff/cohort controls.

## Complete owned authoring-index reads — 2026-10-09

The principal developer treats complete dialogue diagnostics, reference/index
derivation, native selection and panel publication as one related group. A
raw-only internal read performs the existing full JSON/schema/semantic admission,
then the same selected-dialogue lowering and decoder. Both synchronous public
compilation and the paced internal read share the lowering walker; the public
compiler still performs its complete validation. Only privately parsed complete
projects and final diagnostics are frozen/published. No caller DTO, trusted
validation flag, reduced diagnostic set or edit permission is introduced.

The browser controller binds presentation reads to its actual private immutable
project, full raw bytes, selected dialogue and operation. Authoring rejects
retirement before/after host tasks and again before complete index publication.
Older/foreign providers keep synchronous presentation behavior. A stale button
cannot select against a newer private owner; explicit selection, filtering and
native selection events refresh the complete current model instead. Every row,
reference and graph edge remains in the final paired panel preparation.

Initial TDD has four missing-entry-point failures. Functional tests cover all
four frozen graph topologies, malformed/future raw input, semantic drafts,
duplicate identities, full ordered indexes/diagnostics/lookups, host failure,
private provenance, actual owner/operation/source/provider/dialogue retirement,
pre-yield and late no-yield cancellation, real native selection, filters and
legacy hosts. The first coverage attempts remain FAIL in the evidence directory:
the first authoring attempt lacks new retirement/interactions; the second exposes
an absent native selection target in an oversized typed fixture; the third has
an unnecessary defensive test-fixture branch. The final interaction fixture
requires a real native target independently of the unchanged large paced-index
fixture, and cancellation now asserts that no second host yield occurs. The
first build/project campaign fails the readonly diagnostic-array TypeScript
assignment; a private array copy corrects it without changing diagnostics.
Final grouped gates, not these preliminary attempts, determine qualification.
Evidence: `/tmp/npcc-l14-authoring-read-20261009-eB9A7ziD`.

Final grouped correctness qualification passes all ten actual terminal gates on
one unchanged 549-file cohort
`8ea3cfa8d7d061a0dd65d235bd8ce6d5d1f505dbe57b4c20ebee80b07d7e3491`.
Runtime has 2,175 passing tests/233 covered files; projects 701/95; authoring
103/32; browser 36/12; Lua presentation 5/3; offline build 8/3; documentation 35.
Every required file reaches 100% lines, branches, functions and statements, with
zero skipped coverage and no exclusions. The final receipt is
`checkpoint-final.json`, SHA-256
`3017b2eb29a8191659599fd1dbf5209c71ac5f72249528787b73b23f167dd380`.
The earlier failed campaigns remain FAIL; no native-game, whole-legacy or release
coverage is inferred from these development scopes.

Whole production comparison uses the exact preceding qualified panel HTML
`b05024ee7bcb49c00188756c7859dcbe457d7a4020f58d628d5499b7947b35c1`
and candidate `4ab7dd4dc5608456ad6704708a1ef069961ec84346a0984da6b6e84bb2a24051`.
The full physical native graph, every field/transform/connection DB entry,
serialization, semantics, Lua and highlighted HTML match both sides and the
preceding persisted native reference. The complete textbox equals canonical
controller export. No JSON encoder or production viewport policy changes.

| Nodes | Baseline / owned-read total edit ms | Baseline / owned-read maximum timer gap ms |
| ---: | ---: | ---: |
| 250 | 749.0 / 830.9 | 43.0 / 46.9 |
| 1,000 | 2,255.2 / 2,494.1 | 143.0 / 160.4 |
| 5,000 | 13,042.1 / 14,417.1 | 1,098.2 / 796.7 |

The largest maximum pause decreases but total time grows, and the smaller-tier
one-shot timings do not improve. This is not stable p95 performance gain or
100-ms acceptance. All diagnostics, rows and raw bytes still participate.

A separate private maximal offscreen-SVG-subtree trial on the preceding qualified
panel build keeps every physical block and complete native/JSON/Lua/highlighted
HTML oracle. Single 250/1,000/5,000-node edit timer gaps are respectively
48.3/245.1/1,206.5 ms for control and 51.5/131.7/611.8 ms with the private policy.
Totals are 782.9/2,636.6/13,316.3 ms versus 732.7/2,104.3/12,014.6 ms. The largest
case has all 9,999 native blocks, with only 12 maximal SVG subtrees hidden.
Explicit-refresh differential tests on the complete 1,000-node public project
preserve all native field/geometry/connection DB/serialization/semantic/JSON/Lua/
HTML snapshots through hidden-field edit, select/center, zoom, view switch,
unplug/move, origin scroll, restoration and disposal. The initial comparison
fails because structural edits allocate different random business IDs; a rerun
freezes the actual allocation input before actions, without normalizing outputs.
These are explicit diagnostic refreshes, NOT a qualified automatic viewport,
pointer-drag or lifecycle implementation. No SVG culling is shipped in this
group. Evidence: `/tmp/npcc-l14-panel-subtrees-20261009-lwuzildx`.

A later equally traced private combination on the new owned-read build again
preserves all 9,999 native blocks and complete oracles. The control edit is
14,209.1 ms/max gap 1,115.6 ms; the private combination is 13,549.5 ms/max gap
605.4 ms. Attribution uses the actual diagnostic interval's single install/remove
boundaries, excluding initial culling, final snapshot transfer and import work;
native X and paired B/E spans are retained without summing nested events.
Control SVG painting/layerization takes 168.3/291.0 ms. With private culling,
the remaining main-thread panels have a 321.5-ms message interval including a
157.9-ms layout; initial editor capture is 160.0 ms, an IndexedDB callback
157.9 ms, and native prepaint 125.1 ms. The callback's source is the actual
request success/write path, not proof that its envelope validator alone is
slow. Next work must address full capture/publication/storage boundaries and
automatic viewport/interaction ownership, not repeat a JSON encoder trial or
claim that asynchronous index derivation alone resolves native rendering cost.
Evidence: `combined-results.json` and `combined-attribution.json` in the owned-read
directory. These equally traced one-shot samples are not uninstrumented p95.

Neither a one-shot private paint result nor complete read correctness is L14
input-p95/RSS/native-resource acceptance. The original corpus, topology set,
21 samples/3 warmups, 100-ms input target, SQL and retention requirements remain
unchanged. L14, mandatory L15-A, L16 and G5 remain open; no release, server
restart, external Java artifact copy, commit or deployment command accompanies
this group. The hosted preview may serve the local generated HTML directly.
The final documentation-only addendum must prove that every non-documentation
application/test hash remains identical and rerun documentation/diff controls.

## Owned single-read capture and complete option batches — 2026-10-09

Status: **correctness scope qualified; L14 responsiveness NOT qualified**.
This integrated group changes capture ownership/scheduling and the three
creation renderers together. No compiler, JSON encoder, native movement,
viewport policy, persistence schema, SQL or game-server contract changes.

The controller reads the actual complete native workspace once for its full
changed-only comparison and immutable capture request. This private snapshot
cannot be supplied by a caller. Ordinary asynchronous capture retains its
existing contract, and unchanged grouped UI events still return synchronously.
Both fresh complete workspace checks remain before adoption, together with
actual private owner, source, generation, scope, service and history checks.
The UI registers the complete operation with its lifetime before computation
can reenter or retire it; a native read that retires the UI starts no computation.

Creation renders share exact ordered option templates only within one batch.
Native DOM cloning preserves every value, duplicate, label and control character,
including unresolved saved references, without HTML parsing or live option-node
sharing. NPC/quest, service and trade forms still receive new controls, handlers
and mounted markers on rebuild; focused-draft preservation and stale-control
refusal remain unchanged. Templates are cleared in the creation render's
`finally` path. Dynamic refusal selection retains its existing fresh rendering.
There is no cross-operation option cache or old-form permission rebase.

The first new tests fail for absent capture/option entrypoints. The first
implementation also fails the existing immediate-return assertion for unchanged
events; production is corrected without changing that oracle. A later native
retirement reproduction confirms an extra computation after disposal (2 rather
than 1). Its corrected implementation preserves lifetime registration before
compute. One newly added status assertion initially expects a disposal error in
the retired UI; the pre-existing `failure` handler expressly prohibits late DOM
publication. The corrected new assertion requires the exact previous status,
alongside unchanged project bytes and zero additional computation. Existing
regression assertions are retained. Failed and interrupted campaigns remain
preserved, not counted as successful qualification.

Evidence root:
`/tmp/npcc-l14-capture-option-batch-20261009-NGrKHnC0`.
The final integrated campaign and all qualified artifacts are in `qualification/`.
Its frozen 551-file cohort is
`00eb55685bcb9ce41934bc23af3c9060fded81cdf0078f3635beff4db17290df`.
Actual terminal results are zero for all ten gates: build, Lua presentation,
runtime, projects, authoring, browser, offline build, documentation, diff and
whole-cohort integrity. Runtime has 2,179 tests/233 covered files; projects
704/95; authoring 104/34; browser 36/12; Lua presentation 5/3; offline build 8/3;
documentation 35. Every required covered file reaches 100% lines, branches,
functions and statements, with zero skips and no exclusions. A supplemental
59-case run also verifies 100% coverage of the UI assertion file. These are
scoped correctness results, not global legacy, native-game or release coverage.

The final complete browser comparison uses the preceding qualified HTML
`4ab7dd4dc5608456ad6704708a1ef069961ec84346a0984da6b6e84bb2a24051`
and final candidate
`2fd67f342059897fbfafcfa8af3059bd1d6e95f8df123bcae618f115e1c7d027`.
Every physical native block, field, transform, ordered connection database,
serialization, business semantic, Lua and highlighted HTML matches both sides
and the older persisted native reference. All creation-control/option HTML and
actual values match. The complete JSON textbox equals canonical controller export.

| Nodes | Baseline / candidate total edit ms | Baseline / candidate maximum timer gap ms | Native option constructions, baseline / candidate |
| ---: | ---: | ---: | ---: |
| 250 | 798.7 / 827.0 | 48.5 / 44.8 | 540 / 278 |
| 1,000 | 2,600.4 / 2,578.8 | 151.3 / 219.5 | 2,040 / 1,028 |
| 5,000 | 15,424.5 / 14,684.3 | 1,281.5 / 1,254.5 | 10,040 / 5,028 |

Each complete edit uses 13 native workspace saves instead of 14. The reduced
construction/read counts do not establish a stable whole-editor latency gain:
the 250-node total and 1,000-node gap regress in this one-shot comparison, and
the 5,000-node maximum remains about 1.25 seconds versus the frozen 100-ms target.
Earlier complete comparisons are preserved separately, not mixed with the final
candidate. A supplemental assertion-coverage process ran while the browser
diagnostic was live; these are not idle-host measurements or the required
21-sample/3-warmup p95 campaign. No easier topology or reduced input replaces
the frozen corpus. L14, L15-A, L16 and G5 remain open. Automatic native viewport
ownership and remaining publication/layout/storage costs still need qualification.

No server restart, deployment command, release, commit or external Java artifact
copy accompanies this group. The hosted preview may serve the generated local
HTML directly. The documentation-only addendum checks all 551 files and reruns
documentation/diff controls without borrowing coverage for changed application
or assertion inputs.

## Owned native SVG viewport painting — 2026-10-09

Status: **paint correctness scope qualified; L14 responsiveness NOT qualified**.
The actual production policy owns a separate SVG stylesheet and private scoped
attributes on maximal wholly offscreen subtrees. Every native block, field,
connection, coordinate, render flag, serialized value and business identity
remains live. The policy does not write inline `display`, change collapse state,
remove blocks or replace geometry with estimates. Native inline visibility keeps
its normal priority over the private rule. Computed-style measurements confirm
real clipping, not just the presence of attributes.

The policy is bound to the locked public Blockly 10.4.3 provider. Native function
signatures, actual workspace/block prototypes, data descriptors, metrics, SVG
ownership and the complete descendant geometry are checked afresh. Changed or
unknown providers, invalid geometry and native dragging withdraw clipping.
Instance-owned hooks retain native results, borrowed-call behavior and failures
for viewport, root render/movement, structure and disposal; global prototypes
are not modified. Root hooks are released when roots are removed. Pointer
capture restores the complete SVG before native handlers can read DOM rectangles;
native drag remains fully displayed. Retirement removes owned listeners, hooks,
attributes and rules without replacing later foreign methods/styles/attributes.

The ten new tests use actual injected native BlockSvg objects, including RTL,
structural removal, zoom, collapsed children, unsupported/custom providers,
invalid data/accessors, real native failures, non-configurable replacements and
native workspace disposal. Only canvas font measurement is substituted in the
JSDOM fixture; browser interaction checks use actual Chromium geometry.
Early new fixtures incorrectly assumed that native scrollbars leave a lone
offscreen root outside the view and that RTL serialization ignores viewport
width. A visible anchor and before/after-retirement native snapshots correct
those fixture assumptions. A missing-provider fixture now calls the actual
factory directly instead of selecting the helper's default provider. Original
business, geometry, corpus and regression assertions are retained.

Evidence root:
`/tmp/npcc-l14-native-viewport-20261009-Rygbj5gK`.
The final campaign is in `qualification/`. Its frozen 553-file cohort is
`a0f2a05c6b558f4606806b07c01ea396ab613038e7eb757fb56f163f5bef8939`;
the qualified HTML is
`2709ebb1ca4e0f117ca512f34179fbf5b38f0defeb1e1803e6b55f63b7c3dfa7`.
Actual terminal statuses are zero for build, Lua presentation, runtime, projects,
authoring, browser, offline build, documentation, diff and whole-cohort integrity.
Runtime has 2,189 tests/233 covered files; projects 704/95; authoring 114/36;
browser 36/12; Lua presentation 5/3; offline build 8/3; documentation 35.
Every required covered file reaches 100% lines, branches, functions and statements,
with zero skips, empty exclusions and unchanged blocking thresholds. This is
scoped correctness, not global legacy/native-game/performance/release coverage.
The final checkpoint SHA-256 is
`61bf453260c4dea16b0894549ed34bf263f4741c77668535d596c9eec352bb39`.

`actual-interactions-results.json` compares the automatic production policy with
the preceding qualified HTML on the entire 1,000-node/1,999-block project. Stages
cover the initial state, hidden Unicode field resizing, selection/centering,
zoom, dialogue/logic switching, unplug/move, origin scroll and a real user-pointer
drag. Every complete native field/geometry/ordered connection database,
serialization, semantic, canonical JSON/textbox, Lua/highlighted HTML and workspace
metric snapshot matches. Identical allocation inputs precede structural edits;
no output IDs are normalized. Computed CSS confirms hidden and revealed targets;
the real drag is active with zero clipped blocks. Disposal releases all paint
resources before native SVG disposal. No diagnostic policy or manual refresh
is injected. An initial new pointer assertion incorrectly measured after an
asynchronous selection event could repaint: the final oracle observes the actual
SVG capture phase and independently checks native dragging. Its failed log is
preserved separately, not relabeled as PASS.

The final full-edit comparison is
`qualification/final-production-native-display/production-results.json`.
Baseline HTML is
`2fd67f342059897fbfafcfa8af3059bd1d6e95f8df123bcae618f115e1c7d027`.
All native geometry/fields/ordered databases/serialization/semantics/Lua match
both sides and the older frozen native reference. All actual creation-control
HTML, ordered options, values and native inline display values/priorities match.

| Nodes | Baseline / candidate total edit ms | Baseline / candidate maximum timer gap ms | Actual computed clipped roots |
| ---: | ---: | ---: | ---: |
| 250 | 909.4 / 779.6 | 53.7 / 41.3 | 6 |
| 1,000 | 2,670.0 / 2,269.1 | 166.8 / 129.6 | 7 |
| 5,000 | 14,545.1 / 12,622.3 | 1,089.6 / 585.6 | 11 |

At 1,000 and 5,000 nodes, one additional marked subtree retains its native inline
`display:block`, exactly as in the baseline. An initial new diagnostic incorrectly
expected every mark to override inline visibility. The final check proves actual
clipping and native-priority preservation, while retaining all prior complete
oracles; the failed diagnostic remains in `qualification/final-production/`.
The earlier preliminary comparison predates final pointer/provider guards and is
not substituted for this final HTML. Runtime/scoped qualification processes were
live during these single samples; this is not an idle-host campaign or the
required 21-sample/3-warmup p95. No reduced topology replaces the frozen corpus.
The remaining 585.6-ms pause still exceeds the unchanged 100-ms target.

L14, L15-A, L16 and G5 remain open. No JSON encoder, persistence/schema/SQL/world
change, Java artifact/source copy, server restart, release, commit or push
accompanies this group. Current French interface screenshots and their exact
build receipt are in `/srv/dev/npcc-interface-preview-20261009-9xrpRLhx`; these
are local previews, not game qualification. The documentation-only addendum
checks all 553 files and reruns documentation/diff controls, without borrowing
coverage for changed application or assertion inputs.

## Complete private JSON reads and explicit-display descendant painting — 2026-10-09

Evidence: `/srv/dev/npcc-l14-publication-profile-20261009-9GD3kOie`.
Final editor SHA-256:
`5cc387468a2e3e90b9534aeb350370f1e0d73a4e4cdab5fa21d02ca5dbc1bd9c`.
The exact qualified baseline is
`2709ebb1ca4e0f117ca512f34179fbf5b38f0defeb1e1803e6b55f63b7c3dfa7`;
its archived HTML matches the preceding qualification byte for byte.
The final frozen 555-file cohort is
`0a7660de4e77586e6ff7138c0dfa67b20d767ebead7d87851e21548b7d1299ea`.

Actual baseline tracing (`trace.json`, `cpu-profile.json`, `attribution.json`)
retains every public project/native block and confirms complete canonical
encoding, paired panel publication, native layout and IndexedDB callbacks as
remaining main-thread costs. Nested trace spans are not additive budgets. A
private byte-counter microbenchmark excludes native parse on its candidate side;
it is not an integrated speedup claim. The JSON-only preliminary editor also
does not establish a stable overall gain. Both preliminary reports are preserved.

`ProjectJsonRead.ts` counts exact compact bytes during the existing complete
private native-parser walk, including scalar escaping, UTF-8, keys and delimiters.
Unsafe keys, nonfinite values, depth/object limits and original diagnostic order
remain checked before the byte result. Unknown/changed providers and nonnumeric
host limits retain the original whole-tree encoding path. Arbitrary mutable DTOs,
including dynamic Proxy reads, still use the original descriptor walk and full
actual host encoding; this counter never supplies an admission receipt.

After complete owned raw-text admission, canonical presentation compares every
native two-space pretty-JSON token, key/array order and terminal newline against
the entire existing string. Reads yield real host tasks and retain private
ownership until full completion. Only exact equality with unchanged providers
returns that original string; all other cases retain the original native encoder
and compact-overflow fallback. There is no alternate encoder, caller valid flag,
business cache, public mutable-DTO shortcut or persistence-format change.

The viewport policy now traverses offscreen branches whose root has explicit
native display, marking only admissible maximal descendants. Native `none`
already hides a subtree; explicit `block`/priority remains untouched. All physical
models, geometry, native fields, connections and inline values/priorities remain
live. Pointer capture still restores complete native SVG before native handlers;
real drag, viewport changes, foreign-provider withdrawal and disposal stay owned.

The first grouped campaign exposed an unchanged historical bundled-loader VM
failure: eager TextEncoder capture broke module loading in a minimal host.
`qualification-missing-host-encoder-failed/` preserves that failed campaign,
which was stopped rather than counted as PASS. The source now loads without an
encoder and refuses its shortcuts. Seven new tests cover exact byte/text reads,
all foreign/missing providers, scheduler refusal, immutable publication, Proxy
encoding and real isolated ESM/CommonJS loader paths. All four coverage metrics
reach 100% for source and assertions. The unchanged historical editor tests also
pass. Earlier new-fixture/coverage failures remain preserved, not relabeled.

Final correctness status:
`PRIVATE_CANONICAL_JSON_READ_AND_NATIVE_DESCENDANT_PAINT_CORRECTNESS_QUALIFIED_NOT_L14_PASS`.
All ten terminal gates pass in `qualification/`: build, Lua presentation,
runtime, projects, authoring, browser, offline build, documentation, diff and
whole-cohort integrity. Runtime: 2,197 cases/233 required covered files; projects:
711/97; authoring: 115/36; browser: 36/12; Lua presentation: 5/3; offline: 8/3;
documentation: 35 cases. Every required covered file reaches 100% lines, branches,
functions and statements, zero skips and empty exclusions; thresholds are not
relaxed. The final checkpoint SHA-256 is
`173495a68be0b2cfdcc92709f06af1e0a4cd714dfdf8f6108257b3812286e4d1`.
This qualifies the development scope, not global legacy/native-game/release debt.

`final-interactions/actual-interactions-results.json` proves complete equality
through all eight automatic production states on 1,000 nodes/1,999 blocks:
initial, hidden-field edit, centering, zoom, view switch, unplug/move, origin
scroll and actual native pointer drag. Every field/geometry/ordered database,
serialization, semantic/canonical JSON/textbox, Lua/highlighted HTML and native
workspace metric matches. Positive computed CSS proves actual hide/reveal;
native drag has zero clips, and retirement releases every owned resource.

The reused fixture initially expected a pre-paint baseline, but both actual
builds already paint offscreen trees. Both now require actual computed clipping.
Sequential fixture UUIDs also let discarded/no-op reads shift allocation inputs:
the only decoded differences were the final archived-original ID and its matching
migration reference. Final matching edits receive distinct fixed operation
prefixes before native inputs; generated output IDs are never normalized or
removed. Complete old output/geometry/pointer oracles remain intact. Both failed
captures/logs are preserved. Stale reused-runner scope metadata in the preliminary
production report is corrected explicitly; its original report is retained and
all numerical/oracle data are unchanged.

`final-production/production-results.json` retains complete comparisons at every
original tier and against the older frozen native snapshot, including every
creation-control/option HTML/value and native inline display priority:

| Nodes | Baseline / candidate total edit ms | Baseline / candidate maximum timer gap ms | Actual candidate clipped roots |
| ---: | ---: | ---: | ---: |
| 250 | 850.6 / 862.0 | 43.5 / 41.8 | 6 |
| 1,000 | 2,503.4 / 2,330.1 | 117.0 / 99.8 | 8 |
| 5,000 | 12,872.9 / 13,678.6 | 655.2 / 1,501.3 | 12 |

These single samples had concurrent qualification/browser activity. The large
candidate regresses in this diagnostic, so it is not presented as an improvement.
Every candidate paint mark now actually hides its subtree without overriding
native inline display; the preceding baseline had one ineffective inline-display
mark at the two larger tiers.

After every qualification process terminated, `idle-production-5000/` repeats
the complete original 5,000-node/9,999-block comparison without owned concurrent
tests. Full native/project/Lua/HTML/style oracles still match. Total edit time is
12,355.7/11,694.3 ms and maximum timer gap 576.5/558.7 ms, baseline/candidate.
This removes that observed concurrent-load regression in one sample, not a
stable p95 proof or a host-wide idle guarantee. It does not replace the full
frozen corpus, 21 samples/three warmups or unchanged 100-ms responsiveness target.

L14 responsiveness, L15-A, L16 and G5 remain open. No persistence/schema/SQL/world
change, source/JAR/class copy from StarMade, server restart, deployment, release,
commit or push accompanies this group. The documentation-only addendum checks
all 555 files and reruns documentation/diff, with no application/assertion input
changes after the final campaign. L13 restart authorization was already exercised
and qualified on 2026-10-07; no redundant restart was performed here.

## Owned browser storage Worker — 2026-10-09

This whole browser-storage group leaves game persistence exclusively on HSQLDB.
It moves the existing six project IndexedDB operations to one owned offline
Worker, without changing `starmade-npc-projects-v1`, version 2, strict durability,
transaction-completion acknowledgement, revision CAS, twenty-entry history or
acknowledged selection. The original port executes inside the Worker, not an
alternative CAS implementation. A real offline `file://` probe first established
that the Worker reads the exact same native record as the window.

Fresh host input/receipt admission remains required. Opaque corrupt/future raw
records retain their native clone types and stay independently discoverable and
exportable. Missing/denied startup falls back before sending any operation.
Modified host storage methods withdraw the transport, including modifications
during admission yields. Transport loss after dispatch rejects a mutation as
uncertain: it never automatically replays that mutation on the original port.
Later explicit operations still face the actual native revision conflict. Pending
startup, queued commands, stale/duplicate replies and disposal have bounded owned
cleanup. UI disposal first joins its already-owned saves, keeping their durable
success while retired callbacks cannot touch the DOM, then retires the transport.
This is scoped correctness, not a whole-heap or arbitrary-provider security claim.

Evidence root:
`/srv/dev/npcc-l14-publication-profile-current-20261009-PapTiAR3`.
Final application HTML is
`9fa4d539c10b3d3c9eed54e465f4926748dc26d0bb86601747eb32b6a023bff0`;
the final required 558-file source cohort before documentation is
`5e94d6a87ac4387cbd79f8231177766b922c32e2d061a067c9218485435381fe`.
`qualification/checkpoint-final.json` admits scoped correctness only:
`OWNED_BROWSER_STORAGE_WORKER_CORRECTNESS_QUALIFIED_NOT_L14_PASS`.

All ten terminal controls pass: build, Lua preview, runtime, projects, authoring,
browser, offline build, documentation, diff and cohort. Assertions are 2,215
runtime / 233 covered files, 729 projects / 100, 115 authoring / 36, 38 browser /
12, five Lua preview / three, eight offline build / three, and 35 documentation.
Every required file reaches 100% lines, branches, functions and statements, with
zero skips and unchanged empty exclusions. The eighteen new storage cases use
the real strict IndexedDB port, including lost acknowledgements, actual committed
writes, later native CAS conflict, native clone types, refusal, retirement and
fresh admission. Real Chromium tests also compare exact persisted bytes and
selection after edit/reload, with native Workers and the ordinary fallback.

The first full browser campaign failed because its preview observer counted
unrelated new storage messages; it also exposed uncovered driver-only native
probe lines. Its original cohort, logs and coverage are preserved in
`qualification-before-browser-correction/`. Only two browser drivers changed:
the observer now tracks its actual project capture/preview jobs, preserving the
exact two-message coalescing assertion, and the same native probe also executes
with real IndexedDB transactions in Node, including native errors/abort and exact
host-descriptor restoration. No assertion or exclusion was relaxed and no probe
was hidden inside an unmeasured string. `terminal-gates.json` records the exact
two-file correction lineage; all application and nonbrowser gate inputs remain
byte-identical. The whole browser scope, documentation, diff and cohort were
rerun successfully before final native comparisons. Earlier source fixes retain
the existing denied-write, crash-before-commit and durable-retirement oracles.

`final-production/production-results.json` compares the full original
250/1,000/5,000-node public projects with the preceding qualified `5cc387` HTML.
Both sides retain every physical native block, geometry, field, connection,
ordered connection database, native serialization, semantic value, Lua byte,
highlighted/creation HTML, control value and inline display/priority; complete
native oracles also match the older frozen reference. Exact native checkpoint
envelopes, current bytes, history and navigation match, with equal allocation
inputs and no generated-output normalization. Both timers now wait for actual
acknowledged autosave, avoiding a false gain from stopping before Worker I/O.

| Nodes | Total edit ms, baseline / candidate | Maximum timer gap ms, baseline / candidate |
| --- | ---: | ---: |
| 250 | 755.3 / 718.0 | 53.3 / 37.2 |
| 1,000 | 2,220.2 / 2,014.9 | 116.5 / 108.0 |
| 5,000 | 11,840.2 / 10,881.3 | 805.9 / 651.8 |

All owned qualification processes had terminated before these samples, but
host-wide idleness is not asserted. They are one-shot diagnostics, not p95 or a
replacement for the frozen four topologies, 21 samples/three warmups or 100-ms
target. `final-interactions/actual-interactions-results.json` also proves all
eight complete native stages, true pointer drag and retirement remain identical,
without injected refresh or normalization of output IDs.

Earlier diagnostics are retained, not shipped as unqualified shortcuts:
`trace.json`, `cpu-profile.json`, `mapped-profile.json` and `attribution.json`
attribute the preceding 5cc387 build's pauses, including native IndexedDB
callbacks, coupled authoring publication, native render/prepaint and receipt
handling. `svg-attribute-trial/` finds only one redundant transform write and no
gain; no transform adapter was added. `panel-containment-trial/` preserves the
full native and panel-box oracles, but shows only modest single-sample effects;
its stylesheet was not integrated. These diagnostics are not measurements of
the final Worker candidate.

L14 responsiveness, L15-A, L16 and G5 remain open. This group introduces no game
schema/SQL/world change, StarMade source/JAR/class copy, restart, deployment,
release, commit or push. Mnemos was unavailable; the exact local artifacts are
the operational evidence. A documentation-only addendum validates the final
cohort and documentation/diff without changing any qualified application or
assertion input.

## Complete creation forms and storage-result release — 2026-10-09

Complete NPC, quest, service and trade forms prepare off-DOM, yielding only
between complete fields/groups. Publication repeats the full live business and
workspace guard before committing creation controls and the paired panels.
Focused controls, invalid JSON recovery, stale-form refusal and the synchronous
public renderers retain their original behavior. The asynchronous publication is
joined inside its exact private cancellation boundary: foreign errors, including
errors with the same message, still propagate. The original row renderer remains
unchanged; the regressing frozen-row trial was rejected, not shipped.

The serial storage queue no longer retains the idle owner's last completed
result. Real native collection checks retain both storage service and Worker,
collect eighteen completed results and every request, and keep a caller-held
result alive until explicitly released. Both Worker and fallback paths retain
strict native current data, history and navigation. This is scoped lifetime
correctness, not a whole-heap, crash-atomicity or security certification. Browser
IndexedDB remains distinct from HSQLDB game persistence.

Evidence root: `/srv/dev/npcc-l14-publication-batch-20261009-5f3TKPIM`.
Application HTML SHA-256:
`16a3c31e66c3fa06098f58047a9a08145c5546b6eded50c6490e6ce1e9db1641`.
The frozen 558-file pre-documentation source cohort is
`ca18de228562fb9e28c5c5cfa02f04944ff6e372261b89b7b047f6ec6278438d`.
`qualification/checkpoint-final.json` has SHA-256
`c7fe613cbd617f1eff42f45bc163f0c6670ea82f14a4fd1d07d16932c458a1b3`
and status
`COMPLETE_AUTHORING_PUBLICATION_AND_STORAGE_RETENTION_CORRECTNESS_QUALIFIED_NOT_L14_PASS`.

All ten controls have actual terminal status zero: build, Lua preview, runtime,
projects, authoring, browser, offline build, documentation, diff and cohort.
The fresh whole campaign passes 2,220 runtime assertions / 233 covered files,
729 projects / 100, 120 authoring / 36, 39 browser / 12, five Lua preview / three,
eight offline build / three, and 35 documentation assertions. Counts overlap;
they are not a unique-test total. Every required covered file reaches 100%
lines, branches, functions and statements, with zero skips and unchanged empty
exclusions. These are the declared scopes, not a global legacy or native-release
PASS. The preceding failed campaign is preserved in
`qualification-before-late-cancellation-correction/`: the new invalid-JSON
assertion used the wrong event chronology, and late publication cancellation
escaped an unjoined promise. The full fresh campaign follows the correction;
no existing assertion, failure boundary or coverage requirement was weakened.

`final-production/production-results.json`, SHA-256
`f7fa41b151f55197d1ce9d02a668765d79cc589e3dd5330eb1e130b67174017f`,
compares the complete original 250/1,000/5,000-node public projects against the
preceding qualified browser-storage build. They contain 499/1,999/9,999 physical
native blocks, not reduced fixtures. Both sides and the older frozen reference
retain full geometry, fields, ordered connections, serialization, semantic JSON,
Lua, highlighted and creation HTML, actual control values and native inline
display/priority. Complete strict native checkpoint envelopes, current bytes,
history and navigation match. Allocation input prefixes are equal, no generated
output is normalized, and both timers wait for actual acknowledged autosave.

| Nodes | Total edit ms, baseline / candidate | Maximum timer gap ms, baseline / candidate |
| --- | ---: | ---: |
| 250 | 736.9 / 700.3 | 40.4 / 40.2 |
| 1,000 | 2,169.1 / 2,173.4 | 103.8 / 99.3 |
| 5,000 | 10,692.1 / 10,703.1 | 564.5 / 591.7 |

Owned qualification processes had terminated before these samples; host-wide
idleness is not asserted. These are single balanced-project samples, not p95.
They demonstrate no significant whole large-project speedup, and the 592-ms
pause remains above 100 ms. The frozen four topologies, 21 samples, three warmups
and responsiveness budget remain unchanged and unqualified.

`final-interactions/actual-interactions-results.json`, SHA-256
`e4ce0d9cdacbcf48b1f6bebfb8eb202f5ed294fd2edda76dac28dbc0b803febb`,
proves all eight complete native stages on the original 1,000-node project:
initial load, hidden-field edit, selection/centering, zoom/centering, view switch,
unplug/move, scroll-to-origin and real pointer drag. Both sides match, with no
page errors, injected refresh or generated-output normalization. This is not
timing or native-game acceptance.

`rejected-frozen-rows/` preserves the rejected source/tests and native comparison:
5,000-node total time regressed from 10,940.6 to 12,210.3 ms and maximum timer
gap from 613.2 to 1,333.7 ms despite equal complete oracles. Its separate mapped
profile observes substantial garbage collection; it is neither causal proof nor
source attribution for the current HTML. The original row source/tests remain
byte-identical to their preceding qualified version.

`screenshots-final/receipt.json` binds four actual local French editor views to
the current HTML: blocks, campaign, creation and the entered/played simulator
with its real trace. These are not mockups, a hosted deployment or native-game
qualification; authored fixture text is distinct from UI translations.

`package-audit/receipt.json`, SHA-256
`3779dcfb7b105b164cf56f53f92acb9a4fc8279eea22de1c7d49032b4a3a0ccd`,
records `LOCAL_ARCHIVE_AND_OFFLINE_CLI_PREPARATION_NOT_L15_PASS`. Two actual
local `npm pack --ignore-scripts` archives are byte-identical: 291 files,
2,000,377 bytes, SHA-256
`9d98c308a97d2ac977e9fa75f3c452d748cc0ff3b7570cecce2f5ec76eda1407`.
They contain the required bundled dependencies and no Java source/JAR/class or
administrative/protected paths. Filename/content-set checks are not a complete
secret, security or rollback audit. The extracted HTML matches the current one.
Ordinary Node in a fresh extracted directory, with empty NODE_PATH/NODE_OPTIONS,
passes fourteen commands with empty stderr and no installation or source loader:
help, validation/compilation and two identical packs at every original tier,
plus an independently asserted simulated two-player scenario (Alice 100 to 75;
Bob remains 100). This is not a real-game purchase/recovery recipe. The first
audit's malformed owned fixture and failure log remain preserved; adding its
required explicit dialogue reference corrected the fixture, not the product.
These pre-documentation archives are still version 2.0.0; their bytes do not
include this addendum and do not constitute a final 3.0.0 release artifact.

A strict documentation-only addendum checks that only README, CHANGELOG and
this document changed within the entire cohort, joins the final checkpoint, and
reruns all 35 documentation assertions and whitespace checks. All qualified
application and required covered inputs remain unchanged. L14 responsiveness,
L15-A, L16 and G5 remain open; the optional connector track remains deferred.
This group introduces no game schema/SQL/world change, external Java copy,
restart, deployment, release, commit or push. Mnemos was unavailable; exact local
artifacts are the operational evidence.

## Private native parsing and complete DOM descriptors — 2026-10-09

The native asynchronous JSON decoder owns the full parsed tree and selects its
original safety path before the first task. For large source it then separates
the complete native parse from the complete paced safety walk. Transport byte
checks and native parsing are **not** separated: the original `NpcProject`
loader is byte-identical to the preceding qualified version. Changed parsers
retain full descriptor checks and detachment before yielding, immediate malformed
source refusals remain immediate, and the selected parser is not retrieved again
after a host task. Shape, byte, depth and business admission remain complete.

Only private explorer/graph presentation descriptors stop copying fields not
used by their DOM builders. Every actual label, ID, state and edge dependency
remains; complete business indexes, search, references and all rows are unchanged.
The generic row renderer and its tests are byte-identical to the preceding
qualified version. A weak function-identity cache holds only numeric source
fingerprints, conditional on the unchanged intrinsic source reader/call provider.
Every effective method, descriptor and owner check still runs. Foreign readers,
accessors and changed methods retain the original source-check path; the
object-only geometry reader is not broadened to accept function owners. This is
scoped provider correctness, not arbitrary-host security or whole-heap proof.

Evidence root: `/srv/dev/npcc-l14-current-profile-20261009-mhtjPa3g`.
Current HTML SHA-256:
`ba029c8521b71540d60df7e1b8cf14c70475e9180250267be895dc19c4236df7`.
Frozen 558-file source cohort:
`61bc92fcf1bd16f7424ff7240c05c965de2dc5cb56c2859b9270be037500447a`.
`qualification/checkpoint-final.json`, SHA-256
`d899e790ed53a7c4fe00a71cc0d5a424ed80bd3e12b8aa4c3d5424762df5c9d1`,
admits `SOURCE_OPERATION_AND_PANEL_DESCRIPTOR_CORRECTNESS_QUALIFIED_NOT_L14_PASS`.
All ten controls actually terminate with status zero: build, Lua preview,
runtime, projects, authoring, browser, offline, documentation, diff and cohort.
The fresh campaign passes 2,223 runtime assertions / 233 covered files,
731 projects / 100, 121 authoring / 36, 39 browser / 12, five Lua preview / three,
eight offline build / three and 35 documentation assertions. Counts overlap.
Every required covered file reaches 100% lines, branches, functions and
statements, zero skips and unchanged empty exclusions; no global legacy or
native-release coverage qualification is inferred.

The first whole experiment is preserved in
`qualification-before-native-source-boundary-correction/` and
`rejected-pre-parse-source/`, not admitted as passing. Its pre-parse yield let a
host task change descriptor-provider selection before native tree ownership,
breaking the original recovery oracle: one generic traversal instead of zero.
Runtime/projects failed, despite runtime coverage reaching 100%. Its initial
fingerprint cache also used an object-only reader on `Function.prototype`, which
is a function, so the shortcut never activated. New parser/translate positive
controls had not actually been called. The corrected candidate restores the
original loader, introduces a separate function-owner descriptor reader and
executes the real positive controls. Existing recovery/error/cancellation
assertions are unchanged. The entire fresh campaign follows these corrections.

`final-production/production-results.json`, SHA-256
`b1abb4503dbf64307cf6467a6b74f00ced296ae05feb514862d7b11385e630a3`,
compares the original full 250/1,000/5,000-node projects against qualified
`16a3c31e66c3fa06098f58047a9a08145c5546b6eded50c6490e6ce1e9db1641`.
The projects contain 499/1,999/9,999 physical native blocks. Complete geometry,
fields, ordered connections/databases, serialization, semantic JSON and Lua
match both sides and the older frozen native reference. Every actual explorer,
graph, diagnostic, inspector, reference, creation and highlighted HTML byte
matches. Control values, inline display/priority, strict native current data,
history and navigation match. Allocation inputs are equal; generated outputs are
not normalized. Timers wait for acknowledged autosave on both sides.
The raw receipt's scope string still mentions source-budget/parse separation
from the rejected design; the checkpoint explicitly corrects that wording without
altering any raw timing, snapshot or assertion. Only post-private-parse task
separation is implemented.

| Nodes | Total edit ms, baseline / candidate | Maximum timer gap ms, baseline / candidate |
| --- | ---: | ---: |
| 250 | 789.7 / 730.0 | 41.4 / 36.7 |
| 1,000 | 2,231.5 / 2,156.5 | 114.7 / 119.0 |
| 5,000 | 10,950.2 / 10,588.5 | 596.0 / 566.1 |

Owned qualification jobs had terminated before these samples; host-wide idleness
is not asserted. These balanced-project single samples do not establish a
statistically significant speedup or p95. The 566-ms pause remains above the
fixed 100-ms target; all four original topologies, three tiers, 21 samples and
three warmups remain unchanged and unqualified. The exact preceding-build
profile in `receipt.json` and `mapped-profile.json` belongs only to `16a3c3`, not
to the current HTML; its source attribution is not transferred to this candidate.

`final-interactions/actual-interactions-results.json`, SHA-256
`4282ea463e455b8af426691475421b2ded9cb5223e38e4d1135891b1de01643f`,
proves all eight complete native stages on the original 1,000-node project:
initial, hidden-field edit, selection/centering, zoom/centering, view switch,
unplug/move, scroll-to-origin and actual pointer drag. Complete native and
authoring HTML snapshots match at every stage, with no page errors, injected
refresh or generated-output normalization. This is not native-game acceptance.

The strict documentation-only addendum permits only README, CHANGELOG and this
document to change within the 558-file cohort and reruns all 35 documentation
assertions plus whitespace checks. Application and required covered inputs remain
unchanged. The preceding 2.0.0 archive/CLI audit belongs only to the previous
HTML, not this candidate. L14 responsiveness, L15-A, L16 and G5 remain open;
the optional connector remains deferred. No schema/SQL/world change, external
Java copy, server restart, deployment, release, commit or push occurs in this
group. Mnemos was unavailable; local immutable artifacts provide the evidence.

## Complete text phases and owned preview publication — 2026-10-09

The principal developer implements one complete publication batch across the
editor scheduler, main UI integration, Lua renderer and text panel. Asynchronous
renders are joined before completion and checked against their actual revision.
Publication tasks belong to the existing UI lifetime: terminal disposal resolves
dead tasks, and cached-page suspend retires the old lifetime and revision before
later edits use a fresh owner. Cached DOM/project data remain intact. Lua waits
two guarded animation frames before invoking its unchanged synchronous renderer;
the final renderer reads the latest actual scroll position and publishes complete
Lua and highlighting. Obsolete owners never publish partial output or errors.

One text-refresh generator serves both the original synchronous interface and
the paced view. Complete native draft admission precedes option inspection;
changed options build detached in bounded 64-item chunks. Every option, text
field, locale and report remains present. Unchanged actual option nodes and
selections remain owned. Fresh complete business stamps precede publication,
and reporting retains the full live guard, including the legacy fallback's fresh
draft. Synchronous refresh/check/staging withdraw obsolete phased authority.
The original synchronous refresh still returns undefined. Source parsing,
transport byte/tree safety, the authoring row renderer, native geometry and
SQL/schema/world persistence are unchanged; game storage remains HSQLDB.

Evidence root: `/srv/dev/npcc-l14-publication-phases-20261009-HY01lb6n`.
Current HTML SHA-256:
`23098ad313b6bb638687c1645c5c8b6446a68f58d7aa2dd252f37fce167e8c51`.
Frozen 558-file source cohort:
`7a5cde77b147b7f34891b5ae4336227489402d73a4afa8d5c90344bedeeb8bba`.
`qualification/checkpoint-final.json`, SHA-256
`b0f0104e389e1bddab51c745f6f60be4f6d0e1b145bfc14e7165a8e85b532014`,
admits `COMPLETE_TEXT_AND_OWNED_PREVIEW_PUBLICATION_CORRECTNESS_QUALIFIED_NOT_L14_PASS`.
All ten controls terminate with status zero: build, Lua preview, runtime,
projects, authoring, browser, offline, documentation, diff and cohort. The fresh
campaign passes 2,231 runtime assertions / 233 covered files, 735 projects / 100,
121 authoring / 36, 39 browser / 12, five Lua preview / three, eight offline build
/ three and 35 documentation assertions. Counts overlap. Every required covered
file reaches 100% lines, branches, functions and statements, with zero skips,
unchanged empty exclusions and blocking thresholds. This is not global legacy,
native-game, package or release qualification.

Preserved TDD and first targeted coverage failures are not admitted as passing.
The initial large owned text fixture accidentally shared nested arrays; each
complete fixture text is now independently cloned. The existing fake animation
frame scheduler needed to deliver newly owned callbacks and support cancellation;
its existing functional assertions remain. A new phase assertion now reflects
the actual chronology: fields can be fully published before reporting. New tests
exercise actual default/late-provider, fallback, retirement and cancellation
branches. The original conversion suite is included for its original UI paths,
not removed from the coverage perimeter. The corrected 86-assertion targeted
report precedes final comments and restoring the synchronous undefined return;
the fresh entire frozen-cohort campaign, not that earlier report, admits the
final sources. No existing recovery, failure or coverage oracle is weakened.

The first comparison scripts inherited the preceding panel scope and did not
assert the newly changed text panel. Those receipts remain in `final-production/`
and `final-interactions/`; they do not establish complete text-presentation
parity. The strengthened drivers preserve every original assertion and add exact
full text-panel innerHTML and each actual input/select/textarea's ID, tag, value,
disabled state and selection. Neither actual generated output nor control values
are normalized. Expanded final receipts are separate, never overwritten.

`final-production-complete-panels/production-results.json`, SHA-256
`4e93f59c2afb7164419e188db965bba36853719cf48ddba0519cfa2a2f0b01fc`,
compares qualified
`ba029c8521b71540d60df7e1b8cf14c70475e9180250267be895dc19c4236df7`
with this candidate at the original full 250/1,000/5,000-node tiers, containing
499/1,999/9,999 physical blocks. Complete native geometry, fields, ordered
connections/databases, serialization, semantic JSON, Lua, highlighted output,
authoring/creation/text HTML and actual controls match. Strict native current
data, history and navigation match after acknowledged autosave on both sides.

| Nodes | Total edit ms, baseline / candidate | Maximum timer gap ms, baseline / candidate |
| --- | ---: | ---: |
| 250 | 771.0 / 807.0 | 38.8 / 38.9 |
| 1,000 | 2,232.1 / 2,196.0 | 97.9 / 86.4 |
| 5,000 | 10,970.2 / 10,575.7 | 509.7 / 544.1 |

Owned qualification jobs had terminated before these expanded timing samples;
host-wide idleness is not asserted. These balanced-project single samples are
not p95 or statistically significant speedup evidence. The candidate's largest
pause is worse than its baseline at 5,000 nodes and exceeds 100 ms. Phasing
correctness is qualified; a responsiveness improvement is not demonstrated.
All four original topologies, three tiers, 21 samples and three warmups remain
required, with the unchanged frozen budget SHA-256
`7cc02fed102bc1ae2e98cc783d2ca11c7cd02b614af461da1c610e2bef834a59`.
The exact preceding-build source profile in
`/srv/dev/npcc-l14-measured-current-20261009-b5h4KGgj` belongs to `ba029c8`, not
to this HTML; its attribution is not transferred to this candidate.

`final-interactions-complete-panels/actual-interactions-results.json`, SHA-256
`adb3097281bda754f3afc4774dcf96ceda02836dfb79800dc64c9e275baaa9a5`,
asserts all eight complete native stages on the original 1,000-node project:
initial, hidden-field edit, selection/centering, zoom/centering, view switch,
unplug/move, scroll-to-origin and actual pointer drag. All complete native and
panel/control snapshots and actual drag results match, with no page errors;
retirement releases owned presentation hooks and disconnected blocks. The receipt
is written after those assertions and context closure. Its original terminal
session handle was lost during conversation compaction; the receipt and absence
of the exact native process were verified, but its host exit status is not
invented. The independent final checkpoint terminates with status zero while
rechecking the entire source cohort and both expanded receipts. These are browser
observations, not native-game or whole-heap acceptance.

A strict documentation-only addendum permits only README, CHANGELOG and this
document to change within the 558-file cohort, joins this checkpoint and reruns
all 35 documentation assertions plus whitespace checks. Application and required
covered inputs remain unchanged. Historical 2.0.0 archive/CLI evidence is not
admission of this HTML or a final 3.0.0 package. L14 responsiveness, L15-A, L16
and G5 remain open; the optional connector is deferred. No schema/SQL/world
change, external Java copy, restart, deployment, release, commit or push occurs
in this group. Mnemos was unavailable; local immutable artifacts preserve the
observations without claiming a shared-memory write.

## Exact ASCII admission and owned preview preparation — 2026-10-09

The complete ASCII transport scan matches the entire run and requires actual
EOF. Ordinary `$` alone would also accept a final U+2028/U+2029; those values,
all other Unicode and paired/unpaired surrogates retain the exact encoder path.
Byte budgets, JavaScript coercion behavior, refusal order, selected native parser
and full shape/tree/business safety remain unchanged. No sampling or caller
validation flag is introduced.

An explicit optional `prepareAsync` port joins its actual complete outcome under
the editor's owned publication lifetime. Compilation rechecks revision authority
after preparation, including reentrancy; null declines publication. Cached-page
suspend and terminal retirement release dead owned tasks. Older hosts retain
synchronous preparation/capture. Production uses one owned frame between the last
complete panel report and a fresh full business preview read/Worker request.
The two existing guarded frames before Lua publication remain. No authoring row
renderer, native geometry, storage schema, SQL or world behavior changes.

Evidence root: `/srv/dev/npcc-l14-admission-layout-20261009-NXDzS0AH`.
Current HTML: `655a4a37c5b782c892e47c110d690fa146ad9a97f3eb056e23f6a10568e2e180`.
Frozen 558-file cohort: `3873c903ee0d44bcff727737645e558cf57f0c79e295d5d8d662f442b8babb21`.
`qualification/checkpoint-final.json`, SHA-256
`beaf271d754cc76ca499ef18b03481969cdfb5e9ba91a0f36288a9522e6e885f`,
admits correctness on an unchanged whole-runtime repeat, **not** L14 or release.

Nine original controls terminate with zero status/null signal. Original runtime
has 2,233 passes and one failure: its existing all-English-examples test exceeds
the unchanged 10,000-ms Mocha deadline. French takes 9,928 ms. All required
coverage still reaches 100%, but that original control remains a FAIL in its
immutable `qualification/terminal-gates.json`; coverage does not erase failure.
After every other owned job terminates, the exact entire command
`npm run test:coverage:runtime` is repeated, with no source, test, deadline,
oracle or threshold change and full cohort checks before/after. It terminates
zero with 2,234 passes, no failures; English/French take 9,273/9,487 ms.
`runtime-repeat-receipt.json`, SHA-256
`5971ed466623f46eb0bdab0a7cde77b4c45ccc48a43639a678b0979bbec12f10`,
binds that actual later result, not a selected test or rewritten first status.
The first timeout's cause is unproven and timing stability is not qualified.

The joined controls cover 2,234 runtime assertions / 233 files, 736 projects / 100,
121 authoring / 36, 39 browser / 12, five Lua preview / three, eight offline build
/ three and 35 documentation assertions. Counts overlap. Every required file
has 100% lines, branches, functions and statements, zero skips and unchanged
empty exclusions/blocking thresholds. Earlier targeted subsets omit old schema
fallback branches; their failures remain preserved, not substituted for complete
project/runtime results. New negative preparation sentinels are actually invoked
positively. No existing functional assertion is weakened.

`final-production/production-results.json`, SHA-256
`e0e6d4e332dec59de30582cae6b155320cfcc8d0f9d4ae4226b0d146ee68a330`,
compares complete original tiers against qualified `23098ad3`. All previous
native geometry, fields, ordered connections/databases, serialization, semantic
JSON, Lua/highlight, creation/authoring/text HTML, actual controls, strict current
data/history/navigation and acknowledged-save assertions match. Equal allocation
inputs are used; actual output is not normalized.

| Nodes | Total edit ms, baseline / candidate | Maximum timer gap ms, baseline / candidate |
| --- | ---: | ---: |
| 250 | 819.1 / 792.4 | 41.6 / 39.0 |
| 1,000 | 2,339.5 / 2,290.2 | 96.0 / 135.5 |
| 5,000 | 11,588.8 / 10,338.6 | 591.1 / 536.5 |

These balanced-project single samples run without concurrent owned qualification
jobs; host-wide idleness is not asserted. They are not p95 or significant speedup
proof: the middle tier's largest pause is worse and the largest tier exceeds
100 ms. Four original topologies, three tiers, 21 samples and three warmups remain
required; frozen budgets SHA-256 remains
`7cc02fed102bc1ae2e98cc783d2ca11c7cd02b614af461da1c610e2bef834a59`.
No preceding-build source profile is attributed to this candidate.

`final-interactions/actual-interactions-results.json`, SHA-256
`d5d577add979981c2c06fcf1b52e58cdf87750f931ffd14da993a9df75ad58e4`,
terminates zero with matching complete native/panel/control snapshots across
all eight original stages, real pointer movement and retirement, no page errors.

Two separately recorded, deliberately injected CSS experiments on the preceding
exact `23098ad3` build are not production admission. Layout-only containment
retains a 161-ms document-root layout/563-ms timer gap; size/layout containment
retains a 172-ms layout and regresses to 898 ms. Both retain all 9,999 native
block oracles, but neither isolates the 313,320-object document layout. Their raw
receipts remain in `containment-trial/` and `sized-containment-trial/`; **no CSS
containment change is integrated**. The original row renderer is also retained.

The strict three-document addendum joins this checkpoint, reruns all 35
documentation assertions/whitespace checks and verifies every application and
covered input unchanged. Historical 2.0.0 package evidence is not admission of
this HTML or a final 3.0.0 artifact. L14 responsiveness, L15-A, L16 and G5 remain
open; the optional connector is deferred. No external Java copy, world/schema
change, restart, deployment, release, commit or push occurs. Mnemos remains
unavailable; local source-bound artifacts preserve the results and failed trials.

## Owned descriptor plans and complete inspector dependencies — 2026-10-09

The principal developer implemented the complete presentation batch before its
grouped checks. Paced rows now compute owned occurrence keys and full descriptor
stamps once. Separate copies protect the private plan from retained DOM-builder
arguments. Publication still checks actual owner/container/parents/order,
repairs detached or foreign DOM and retains first-occurrence focus targets.
The inspector stamps its complete displayed incoming/outgoing references,
properties, resolution, labels and entity description, rather than the entire
global reference list. All references remain in the index; native block identity,
focused unapplied controls and fresh business guards are unchanged. This also
fixes a renamed player-choice label remaining stale in the selected inspector.

Evidence root: `/srv/dev/npcc-l14-owned-presentation-20261009-7N7VpuBP`.
HTML SHA-256: `58cf12647dddafa12f3483ac64fead67751eb50926d99e47324dbbd7fd2dc3d2`.
The 558-file application/test cohort is
`47f374b2559510e5e6251999d42e4edf95d574e22539bc1e6df7576068978907`;
only the two presentation modules, their two test files and built HTML change
over the preceding documentation cohort. The scoped checkpoint SHA-256 is
`9856ef0f10d98acb582ee1906f866dd5b0ac019f0bfba59bd912d33da5eb027b`.

The exact preceding `655a4a37` build was profiled before changes: its complete
5,000-node/9,999-block edit had a 535-ms timer gap, a 289-ms paired-panel task
and a 238-ms Lua task including 182-ms layout. Source-attributed samples include
81-ms row rendering and 31-ms inspector work; nested samples are not additive.
Raw proof remains in `/srv/dev/npcc-l14-current-profile-20261009-9fKYQHko`.
These timings are not attributed to the new candidate or treated as p95.

Final regressions retain all existing assertions and actively arm the forbidden
commit-time serialization port. Actual DOM identity is checked explicitly;
equal-looking nodes alone do not prove reuse. Preserved preceding-source runs
demonstrate the repeated serialization, stale label and unrelated-reference
rebuild defects. The native label assertion passed on a later preceding-source
run; its timing/state-dependent repeatability is not claimed. Initial new-test
wording mistakes and failed trials remain preserved, not counted as product bugs.

The original complete ten-control table, SHA-256
`773c3a0c9b15811d192855e52d5a3029a27771af7bdb20034f8f50d7525a5147`,
records nine controls zero and runtime one: 2,237 passing tests, one original
10-second English-example deadline failure. The identical whole runtime command
then passes 2,238 tests, zero failures, on the same cohort with no other owned
jobs live; host-wide idleness is not asserted. Its receipt SHA-256 is
`671fcab93169a2b1d6ac15cfad690450c0dc9210f6394ddc1779f4f8d1d3522e`.
English/French times are 8,948/9,147 ms. The first FAIL stays immutable; its cause
and timing stability remain unproven. The checkpoint transparently joins the
actual repeat, never rewrites the original table or borrows older qualification.

Required per-file coverage is 100% lines, branches, functions and statements,
zero skips, unchanged thresholds/exclusions: runtime 233 files, projects 100,
authoring 36, browser 12, Lua preview three and offline build three. Other joined
counts are 736 projects, 125 authoring, 39 browser, five Lua preview, eight offline
and 35 documentation assertions. Counts overlap.

The complete native comparison, SHA-256
`d3afdc666ba2888e81fe4319283524485f8f076860b769d50a1a5993a30a686e`,
matches every original geometry/field/connection/database/serialization,
semantic JSON, Lua/highlight, authoring/creation/text HTML/control and strict
acknowledged save/history/navigation oracle against exact `655a4a37`.

| Nodes | Total edit ms, baseline / candidate | Maximum timer gap ms, baseline / candidate |
| --- | ---: | ---: |
| 250 | 795.1 / 772.9 | 38.8 / 35.0 |
| 1,000 | 2,237.0 / 2,231.2 | 97.5 / 132.1 |
| 5,000 | 10,962.6 / 11,303.9 | 588.8 / 563.8 |

These single balanced samples run before other owned qualification jobs;
host-wide idleness is not asserted. The middle pause and largest total duration
are worse. No significant overall speedup or percentile admission is established.
The eight actual interaction stages, native pointer drag and retirement also
match, no page errors; receipt SHA-256
`61e0e3df920b9f1d2a0bc6e97b490c908e840d29b6fc668205c65a85278c9fad`.

The README consolidates current status; historical rejected trials remain here.
The strict three-doc addendum admits only README/CHANGELOG/PERFORMANCE changes
and reruns 35 documentation assertions/whitespace checks, keeping all covered
inputs unchanged. Original four topologies, three tiers, 21 samples, three
warmups and 100-ms budgets remain frozen. L14 responsiveness, final L15-A
version/security/migration/rollback, L16 and G5 are open; connector deferred.
No private game Java copy, schema/world change, restart, deployment, release,
commit or push occurs. Mnemos is unavailable; local proofs retain observations.

## Live publication ownership and normalized opaque projection — 2026-10-09

Current offline HTML SHA-256 is
`b2e769304a7a364b4fc302afa112e8bf12f8266b124ce112175ee303454f56aa`.
The final 558-file cohort is
`28ee81a490563d6f32677798c7dde2bdc4c14a2407a2a0b2e0b4d7588cf9c19f`.
Local evidence root is
`/srv/dev/npcc-l14-publication-ownership-20261009-mkGn7VJO`;
`qualification-v3/checkpoint-final.json` SHA-256 is
`ead0de4c5ce02c420776a6d1637a854b2b3aef98da6e1451c8edf282489b483f`.
All eleven controls finish zero, without a runtime repeat. Counts are 2,248
runtime, 743 projects, 126 authoring, 78 simulation, 39 browser, five Lua preview,
eight offline and 35 documentation assertions. Counts overlap. Required files
are respectively 233/100/36/26/12/3/3: every file reaches 100% lines, branches,
functions and statements, zero skips, unchanged exclusions and blocking gates.

The preceding v2 whole campaign remains a FAIL: projectEditor branch coverage
was 98.91%, with three real cancellation paths missing. Only
`test/project-editor.test.ts` changes between the v2 and v3 source cohorts.
Existing assertions now intervene at the actual first owned admission quantum,
not the new pre-admission task. New accessor/inherited cancellation checks retain
the entire exported project and live workspace. The full project control passes
743 assertions before the entire eleven-control campaign is rerun unchanged.

Simulation publication discovers every control from the current Test panel,
including replaced/new controls, and checks actual disabled/stale state before
writing. Inspector width checks actual value and priority, repairing foreign
changes. Large primitive capture data is owned before a separate admission task;
accessor/inherited ports keep their original reads and refusal/cancellation
paths. Full source, workspace, JSON, file, generation and business guards remain.

Actual screenshots exposed a sparse/native presentation-cache mismatch on the
advanced examples. Complete native normalization now updates only the selected
opaque presentation cache. A cached layout/identity is reused only after full
semantic equality with the original or complete normalized original; foreign
metadata is never normalized away for acceptance. Original source bytes,
business data, other views and existing native IDs remain intact. The first
native comparison caught an ID regression, whose FAIL and correcting red test
remain preserved. All three advanced examples in en/fr now match complete
native workspaces, semantics, preserved sources and byte-identical explicit
legacy Lua against the pre-correction baseline. Custom predicates still refuse
typed compilation with `PROJECT_OPAQUE_SEMANTICS`; simulator support is not
invented. Opaque receipt SHA-256:
`3cb82b3bf8195135091c90e781c3d8f8bf73feb6ec146087e42151e7e8b8a2f1`.

The final complete native comparison uses preceding `58cf1264` HTML and preserves
all original geometry/fields/connections/databases, complete serialization,
semantic JSON, Lua/highlight, complete panel HTML/control values and strict
acknowledged saves/history/navigation. Receipt SHA-256:
`6421238d0882bfad7c4e53cfa966f590a78db0988d435b2afa701ae49085aad1`.

| Nodes | Total edit ms, baseline / candidate | Maximum timer gap ms, baseline / candidate |
| --- | ---: | ---: |
| 250 | 845.8 / 867.8 | 51.2 / 40.6 |
| 1,000 | 2,237.8 / 2,124.8 | 125.6 / 123.7 |
| 5,000 | 11,293.0 / 10,714.9 | 536.7 / 498.0 |

These are single balanced samples, not p95 or significant overall speedup.
All eight real interaction stages, actual pointer drag and retirement match;
receipt SHA-256
`9d3a9d743b09cb9f5a70901660d479375c3a29baa12e4076ef40c86b567f5344`.

After all controls terminate, a separate traced 5,000-node/9,999-block sample
retains every frozen native oracle, complete JSON/Lua and zero page errors:
11,155.3-ms total edit, 588.8-ms maximum timer gap. Trace overhead makes it
distinct from the preceding untraced sample. The 322.4-ms decoder task includes
sampled GC/parse/byte-check work; the 203.6-ms paired publication includes
focus/scroll restoration; the 193.2-ms Lua publication includes native layout.
Nested spans are not additive or causal/p95 proof. The exact-source map and
interval attribution retain the next investigation boundary, without speculative
production changes. Root:
`/srv/dev/npcc-l14-final-publication-profile-20261009-vAuPX1J9`;
profile receipt SHA-256
`290afff379fa685d189ebc1f302a2f96018cdf93933586c2be65a542f3a32c10`;
interval receipt SHA-256
`f7fabc9a15f1c9048d5536af697ee72666def80870155f839a0cf638b6d22996`.

Seven actual 1920×1080 French-interface screenshots of the corrected local build
are retained in `/srv/dev/npcc-ui-preview-current-20261009-dSffBFr6`, including
the intentional opaque diagnostic and successful explicit compatibility output.
The old defect screenshot is preserved separately. These are offline editor
observations, not hosted deployment or native-game execution. No game Java
source/JAR/class is copied. Budgets, world/schema, version, branch and release
state are unchanged. L14 responsiveness, final L15-A, L16 and G5 remain open;
connector deferred. L13 restart was already qualified on October 7, not repeated.
Mnemos remains unavailable; local receipts preserve this checkpoint.

## Codec-owned complete draft read — 2026-10-09

The complete batch reuses a read only when the raw codec privately owns the
actual model after full raw admission, canonical formatting and verified deep
freezing. A weak map cannot be populated by a caller DTO, proxy, validation flag
or session token. Complete original/canonical byte identity remains required;
changed providers or source and custom loaders retain ordinary full admission.
Native provider slots are checked without invoking accessors at every actual
preparation task. JSON-normalized negative zero withdraws canonical provenance;
every frozen descendant is checked with the owned intrinsic. UI workspace, JSON,
owner, dialogue, operation and final business guards remain unchanged.

Source/test scope: `NpcProject.ts`, `ProjectReadSnapshot.ts`, `projectDraftView.js`,
`projectUi.js`, the dedicated prepared-read/draft-read/read-view assertions and the
generated offline HTML. Original redundant-admission, substituted serializer and
negative-zero counterexamples fail before their fixes; the final grouped campaign
passes 94 assertions. The first full eleven-control campaign finishes with ten
successes and a projects **FAIL**: 754 functional assertions pass, but two test
files miss function/branch coverage. All product metrics are already 100%.
That failure remains in `qualification-v3/terminal-gates.json`, never a global PASS.
Actually execute the installed fake-provider predicates/wrapper and the real
CommonJS loader namespace as positive controls, retaining the original refusal
assertions. Only `test/project-prepared-read.test.ts` and
`test/project-read-view.test.ts` change before the whole repeat; no product/native
HTML, threshold, exclusion, timeout or oracle changes. The complete projects
repeat passes 754 assertions/101 files with all four coverage metrics 100%.

Root: `/srv/dev/npcc-l14-codec-owned-draft-20261009-z6JopHuN`.
The final complete eleven-control campaign and `qualification-v4/checkpoint-final.json`
pass on one 559-file cohort
`de74f4416320c9be00e69424228239d3faec681d807ddc6dc1a00f0ca60efbb1`.
Checkpoint SHA-256:
`d43054892888339761a79ed55c412053d1ac3a2a91853bfb4fc3b3612d841cef`.
Editor SHA-256:
`3bff9cb73bd6171fc85c29f272f13acf2e3d1903c5891bf234512ae3ecb3aa03`.

| Complete control | Assertions | Covered files |
| --- | ---: | ---: |
| Runtime | 2,259 | 233 |
| Projects | 754 | 101 |
| Authoring | 126 | 36 |
| Simulation | 78 | 26 |
| Browser | 39 | 12 |
| Lua preview | 5 | 3 |
| Offline build | 8 | 3 |
| Documentation | 35 | — |

All seven required scopes are 100% lines, branches, functions and statements
**per file**, zero skips and unchanged blocking gates. Build, diff and full cohort
integrity also pass. Assertion counts overlap; not whole-release qualification.

All original complete native geometry/fields/connections/database/serialization,
business data, Lua/highlight, full authoring/creation/text HTML and actual controls
match the frozen oracles at 250/1,000/5,000 nodes. Native acknowledged storage,
history and navigation remain exact. Current HTML is unchanged across the two
test-only cohort corrections, so the three completed native campaigns remain
bound to the exact same application/corpus inputs. Production receipt SHA-256:
`68c160b2561e3c131ca027d807cd180aafd485b8f650157449e38d3ebb91fcdc`.

| Nodes | Total edit ms, baseline / candidate | Maximum timer gap ms, baseline / candidate |
| --- | ---: | ---: |
| 250 | 808.0 / 780.6 | 62.6 / 38.5 |
| 1,000 | 2,296.5 / 2,153.6 | 85.4 / 116.2 |
| 5,000 | 10,836.1 / 10,882.9 | 545.1 / 523.5 |

These are single balanced samples, **not p95 or significant overall speedup**;
the largest candidate total increases and its pause remains above the frozen
100-ms target. All eight actual interaction stages, pointer drag and retirement
match complete snapshots; receipt SHA-256
`1511ce9c79c3e85fdb26353b52c1e311948640baf0a755990ef406655bd79433`.
All six English/French advanced cases retain complete sources, business data,
native block identity/workspace and explicit compatibility Lua; typed opaque
compilation remains deliberately refused. Receipt SHA-256:
`b41d938c196c46827bd8d60919ccb84ce938488548f6335265c0072ba38ffa15`.

After all eleven controls terminate, an exact-source Chromium 153 trace preserves
the complete frozen 5,000-node/9,999-block snapshot and zero page errors:
10,398.1-ms edit, 525.6-ms timer gap. Local attribution reconstructs byte-identical
HTML without repository writes. Native parse/byte-check/GC remains in 278.8-ms
and 209.3-ms tasks; paired authoring publication takes 186.6 ms including sampled
64.7-ms focus/scroll restoration; Lua publication includes a 141.0-ms native
layout. Nested spans and sampled self time are not additive, causal or percentile
proof. Next investigation retains complete native guards, geometry, content and
scroll/focus semantics; no speculative provider trust or DOM detachment added.
Root: `/srv/dev/npcc-l14-codec-profile-20261009-waDYRY4j`.
Profile receipt SHA-256:
`8f432e8c62f1ca5efc1df0ee8fc072916e65d7a73c4420b96bc4cddfcdfd1d17`;
interval attribution SHA-256:
`623cb58370e9e834015c8ccc77aa0ba8f7fa48bd6b024e9804e0991db95480a5`.

The slower negative-character ASCII-search trial remains rejected in the local
receipt; the existing strict complete-run/actual-EOF guard is unchanged. Frozen
budget hash remains
`7cc02fed102bc1ae2e98cc783d2ca11c7cd02b614af461da1c610e2bef834a59`.
No game Java source/JAR/class added or distributed, world restart, deployment,
version change, commit or push. L14 responsiveness, final L15-A, L16 and G5 remain
open; optional connector deferred. Mnemos remains unavailable; these source-bound
local receipts preserve the current results, original failures and limitations.

## Codec-owned dialogue derivation and pinned JSON invocation — 2026-10-09

The complete codec-to-dialogue-to-index-to-UI batch passes the actual model only
as a hint. Private codec provenance, complete original/canonical bytes and current
providers remain required. All selected-dialogue diagnostics, ordered index
records, references, graph edges, ambiguous IDs and lookups are derived freshly.
Only new diagnostics require another freeze walk; the borrowed project already
has every descendant verified immutable. Foreign DTOs/proxies, changed bytes or
providers and negative zero retain full raw admission. UI owner, source, native
workspace, operation, dialogue, filter and retirement guards remain unchanged.

An actual counterexample then replaced mutable `Reflect.apply` while leaving
the selected native parser unchanged. It returned a foreign project, froze caller
data and registered false provenance for the original raw bytes. Preserve its
red receipt and deliberately stop the first qualification campaign with SIGTERM
(exit 143), without touching StarMade. Pin parser invocation in both decoders and
UTF-8/prefix invocations in the JSON read helper. Observe reflection ports during
new preparation, including changes restored at real host tasks. Already-owned
pinned-map reads keep their original contract. The unchanged counterexample
passes after correction: zero fake-parser calls, exact original project and caller
data unfrozen. All original pre-first-yield refusals remain; no pre-parse yield.

Root: `/srv/dev/npcc-l14-owned-dialogue-index-20261009-bG7QhQa8`.
Final grouped assertions: 81 passing. The complete v2 campaign then passes all
functional assertions but fails authoring-only coverage on the pre-yield retired
operation branch: 2,764 of 2,765 branches covered. That original FAIL remains in
`qualification-v2/terminal-gates.json` and its copied report. Only
`test/authoring-ui.test.ts` changes: use a real 250-node graph instead of 65 nodes
to reach the actual paced derivation quantum; keep the small read, exact retirement
and recovery assertions. No product, native HTML, corpus, timeout, oracle or
coverage exclusion changes. The scoped authoring repeat passes 128 assertions,
36 files and all four metrics 100%; a fresh whole campaign follows.

All eleven v3 controls terminate zero on one 559-file cohort:
`9082ff9c303b746bd8565a1669776b5ce2644839ad5114dd2d85019675c85b90`.
Final checkpoint `qualification-v3/checkpoint-final.json`, SHA-256:
`96e34bb1d6cfde41d79f531b86a4e3afbcfa4d4cd9ad8ef29769734854eecfd0`.
Current editor SHA-256:
`c7be4e10e8e645a7f851e8a5ba835545711bf12662670a010cc4e4139c8f0f3d`.

| Complete control | Assertions | Covered files |
| --- | ---: | ---: |
| Runtime | 2,268 | 233 |
| Projects | 761 | 101 |
| Authoring | 128 | 36 |
| Simulation | 78 | 26 |
| Browser | 39 | 12 |
| Lua preview | 5 | 3 |
| Offline build | 8 | 3 |
| Documentation | 35 | — |

All seven required scopes pass 100% lines, branches, functions and statements
per file, zero skips and unchanged blocking gates. Build, diff and full cohort
integrity also pass. Counts overlap; this is scoped correctness, not a release
or general security certification. Prior passing coverage did not prove the
previously untested reflection boundary; the real counterexample is retained.

Complete native comparisons preserve geometry, fields, connections/database,
serialization, project/Lua/highlight, all authoring/creation/text panel HTML and
control values, acknowledged storage, history and navigation. Original workload
and budget hashes are unchanged. The test-only correction leaves every native
application/corpus input byte-identical, so current C7 receipts remain valid.
Production receipt `production-v2/production-results.json`, SHA-256:
`eb0b511a77a7e97edb20ad3a4ba857973dc4fea0dcba47e25f289891f6232f50`.
Baseline editor is the preceding qualified `3bff9cb7…` build, not an injected mode.

| Nodes | Total edit ms, baseline / candidate | Maximum timer gap ms, baseline / candidate |
| --- | ---: | ---: |
| 250 | 757.5 / 738.2 | 32.7 / 32.8 |
| 1,000 | 2,138.8 / 1,834.4 | 77.0 / 115.5 |
| 5,000 | 10,504.6 / 10,237.3 | 525.6 / 497.0 |

Single balanced diagnostics are not p95 or significant speedup; the candidate
still exceeds the frozen 100-ms responsiveness target. All eight actual
interaction stages, pointer drag and retirement match complete snapshots;
`interactions-v2/actual-interactions-results.json`, SHA-256:
`fe6d413f3e05725962ca4b88da37b453d868a25ab2768bf9705706224073eed9`.
All six English/French advanced cases preserve complete source/business/native
view identity and byte-identical explicit compatibility Lua. Typed opaque
compilation remains deliberately refused. `opaque-v2/native-examples-results.json`,
SHA-256: `b32236f4fb298409f7192a89a31c11bab94247c5798378869088d772d8b59bdb`.

After all controls terminate, an actual Chromium 153.0.8010.12 trace verifies
the complete frozen 5,000-node/9,999-block snapshot and zero page errors against
this exact 559-file cohort before and after. Traced edit: 10,179.0 ms; timer gap:
479.8 ms. Attribution reconstruction produces byte-identical HTML without
repository writes. Trace intervals include a 306.2-ms decode/editor/native-guard
task, a 222.2-ms authoring publication and a 194.1-ms Lua publication containing
141.0-ms native layout. CPU sampling suggests focus/scroll restoration and full
native/business reads still contribute. The raw CPU stream has 929 negative time
deltas among 12,106 samples (minimum -2,769 microseconds); retain it unchanged.
Derived CPU positions/self sums are tentative localization, not independent
precise timing. Nested spans are not additive, causal or percentile evidence.
No Worker/storage admission, focus/scroll or geometry guard is weakened.
Profile root: `/srv/dev/npcc-l14-invocation-profile-20261009-nqilJYW8`.
Receipt SHA-256:
`74bad66bae3958c3ed8a6ee117e694670bea2edfb6102a0804ef90b42358b449`;
interval attribution SHA-256:
`b4a2a778eb1aee59e370240289f7fe5da839f88985ae579f3cb9bbd911d1f024`.

Seven real local/offline 1920×1080 French-interface captures use the same C7
HTML with zero page errors; the kiosque compiles without a Lua error. Advanced
custom Lua uses the explicit compatibility path, not typed simulation. Captures
and receipt: `/srv/dev/npcc-ui-preview-validated-20261009-z57yNiu2`.
They are not a deployment, game-runtime recipe or release artifact.

Frozen budgets remain
`7cc02fed102bc1ae2e98cc783d2ca11c7cd02b614af461da1c610e2bef834a59`.
No proprietary game Java source/JAR/class added, world restart, deployment,
version change, commit or push. L13 restart remains the qualified October 7
recipe, not repeated. L14 responsiveness/resources, final L15-A, L16 and G5 stay
open; optional connector deferred. Mnemos remains unavailable; the source-bound
local receipts preserve current results, original failures and limitations.

## Complete native ownership matrix and rejected layout probes — 2026-10-09

Work root: `/srv/dev/npcc-l14-layout-byte-20261009-OCoF5Fui`.
Before all probes, the exact 559-file post-documentation cohort is
`3986348df7638b059c461467b93012147021e9a7824282d698c4137a50af2755`;
current executable C7 HTML and frozen budgets are unchanged throughout.

Two injected Chromium styles are deliberately kept outside production. Explicit
`display:none` on CLOSED code tabs fails native disclosure metrics: baseline
retains scroll 123/7 and dimensions 322,445×1,939 while closed; the trial returns
zero for all four readings. Reopening alone restores the position, but ordinary
regeneration would read the false zero position. Preserve the terminal exit-1
receipt and original comparison; do not redefine native scroll as zero.
Single-line keyword/number inline-block atoms retain every original full graph,
Lua/highlight, authoring/creation/text control, save/history/navigation and
disclosure oracle, but the single timer gap rises from 415.8 to 523.1 ms. Its
terminal-zero correctness result is not performance acceptance. Neither style
is integrated; no viewport-only data or changed oracle is accepted.

The complete 28,819,677-character frozen input is checked with four chunk widths
over 21 interleaved Node samples/three warmups. Median costs stay around 19.6–20.1
ms; no convincing gain justifies a source change. A second diagnostic checks all
65,536 UTF-16 units at two endpoints and compares the unchanged complete input:
lookahead p50/p95 19.685/21.060 ms, unflagged-dollar 19.675/21.814 ms.
These are primitive Node diagnostics, not browser p95 or L14 acceptance.

Correction to an earlier explanation: an ECMAScript `$` assertion without the
multiline flag requires actual input end, not a position before a final line
separator. The standard states this in
[CompileAssertion](https://tc39.es/ecma262/multipage/text-processing.html#sec-compileassertion).
The selected Node engine and exhaustive endpoints agree; U+2028/U+2029 remain
non-ASCII. The existing explicit-EOF lookahead is already correct and unchanged.
Only its inaccurate source comment is corrected; historical evidence is retained.

The grouped isolated JVM campaign compiles current scalar and batch outputs for
all twelve unchanged 250/1,000/5,000 balanced/chain/shared/conditional graphs.
Independent original TSV graph assertions and actual FSM attachment pass for
each scalar output. Every explicit batch output with 128 custom declarations
passes the same graph/FSM assertions using actual installed HSQLDB; only native
world URL resolution is redirected to a fresh in-memory database with
`hsqldb.write_delay=false`. No active-world URL or service is touched.

All twelve current scalar outputs then use the original per-open ownership
fixture: 20 retired loads, one still-active control, and explicit control release.
Each retired sampled cohort collects; all active samples remain alive until
release and then collect. Per topology, 250-node cases collect 5,240 retired/262
released-control samples; 1,000-node cases 20,240/1,012; 5,000-node cases
100,240/5,012. Samples cover reachable native states, system, machine, fixture AI,
bindings and create closure. The AI is a test double; hooks and invocation-owned
tables are **not independently sampled**, nor is the whole heap bounded. These
remaining distinctions must not be turned into a whole-L14 retention PASS.

The installed full-game-classpath LuaJ probe preserves all 22 original acceptance
and deliberate-refusal outcomes, including 250/1,000/5,000 bounded helpers.
There are 37 terminal controls: 12 construction, 12 sampled retention, 12 SQL
compatibility and one 22-case limit matrix. All terminate zero with required
markers and assertions. Source cohort, installed JAR inputs, fixture artifacts
and frozen budgets are checked before and after; no timeout, oracle or corpus
is relaxed. Receipt: `native-matrix/results.json`, SHA-256
`c5ce5317baa3672ae4774415503c25c81446591f1d9fc7b72c69ee331a73304e`.
That first campaign used a uniform 768-MiB JVM heap; preserve it as a different
environment, not as an original-heap comparison. A fresh complete campaign
restores 512 MiB for construction, retention and limits, and the original
768 MiB for SQL compatibility. All 37 controls pass again, including all 22
original limit outcomes, with unchanged timeouts and assertions. Its exact
559-file cohort is
`1d30ea9cc80918fd8df57a8a5559ff7dc649a4eda50509fac41d00d0ac737f49`;
source, runtime inputs and budgets are verified before and after. Receipt:
`native-original-heaps/results.json`, SHA-256
`ee2f10d89053eb6ae19b25232f617709438e50c79913a94495c80325cec31095`.
The comment-only source correction preserves the complete executable TypeScript
AST, line count and generated C7 HTML. A fresh complete project coverage run
passes 761 assertions with all 101 required files at 100% lines, branches,
functions and statements, zero skipped counts and the original blocking gate.
No new timing/SQL-call, native effect or live-server evidence is inferred.

Actual C7 CPU call stacks locate the remaining decoders in session preparation,
fresh storage-write admission and independent checkpoint-receipt admission,
not the now-borrowed authoring-index path. Clock anomalies still prevent precise
sample timing. Subsequent work must preserve these three independent boundaries
and investigate their UI/autosave task grouping, not repeat a pre-parse yield
that would break immediate refusals and parser ownership. Speculative input
string caching, weaker business guards and changed hidden-panel geometry are
not implemented. L14 responsiveness/complete resource qualification, final
L15-A, L16 and G5 remain open; optional connector deferred. Mnemos remains
unavailable; source-bound local receipts preserve current evidence.

## Owned large persistence scheduling — 2026-10-09

Work root: `/srv/dev/npcc-l14-owned-save-task-20261009-YNDPkJVy`.
Exact qualified C7 control HTML:
`c7be4e10e8e645a7f851e8a5ba835545711bf12662670a010cc4e4139c8f0f3d`;
candidate HTML:
`3c3a1434ed6e980204987e5801a463ce8c9d63f9dbe1d5f398fdf54a404796a9`.
All native comparisons verify the exact 559-file cohort before and after:
`45d5694d9d2c38e89a61828f1ecf5c58c9a680ab4566e849d1e890196239992d`.

The large persistence queue captures its session, complete exported size and
navigation selection and registers pending ownership before a host-task boundary.
Fresh storage-write and independent receipt admission remain unchanged. Small
documents retain their existing scheduling. Every manual checkpoint stays queued;
no save is coalesced or dropped. Session saves retain their existing latest-session
snapshot semantics when selection adds a checked presentation before execution.
Replacement still waits for protection of the old session. Retirement releases
owned task waits and drains durable saves without accessing the retired DOM.
Scheduler denial lies outside the manual-storage fallback boundary; actual
storage denial still requires an explicit, exact user-owned backup receipt.
No decoder pre-parse yield, source cache, altered CSS or weaker guard is added.

Three new controller scenarios and one actual UI retirement scenario supplement
all unchanged original tests. Initial counter-tests fail against the old queue.
The first whole project gate passes all 765 assertions and reaches 100% lines and
branches, but correctly fails functions: the new zero-DOM-access observer has
not itself been called. Preserve `coverage-initial-failure` and its terminal exit 1.
One positive pre-retirement access proves the observer works, then resets its
counter; the zero-access-after-retirement assertion stays unchanged. A fresh
complete project run passes all 765 assertions, all four metrics at 100% per each
of 101 required files and zero skipped counts under the original blocking gate.
This test-only positive control and subsequent documentation changes do not alter
the native campaign's executable application or corpus inputs.

All original complete three-tier native geometry, fields, connection tracking,
serialization, business data, Lua/highlight, creation/authoring/text controls and
strict actual storage/CAS/history/navigation oracles match C7 without normalization.
Receipt `production-results.json`, SHA-256:
`4af2266a8a55c5b2b3ad245ab6abc4b6978b06463f86482183e65b21b062c7cc`.

| Nodes | Total edit ms, C7 / candidate | Maximum timer gap ms, C7 / candidate |
| --- | ---: | ---: |
| 250 | 764.7 / 761.5 | 46.5 / 33.3 |
| 1,000 | 2,086.1 / 2,100.8 | 104.1 / 128.8 |
| 5,000 | 9,704.5 / 10,408.6 | 482.6 / 454.8 |

These are single diagnostics, not p95 or a significant gain. Total time rises at
5,000 nodes, and the frozen 100-ms responsiveness target remains unmet. The
scheduling change is correctness-qualified but not performance-accepted; do not
advertise a proven optimization or relax the frozen budgets.

All eight actual interaction stages, real pointer drag and retirement preserve
complete native snapshots against C7; `interactions/actual-interactions-results.json`,
SHA-256: `a9b9ab24cb4edd4f436fb9d93c20e58e9152397b344588383a1c11b194a6e6cf`.
All six English/French advanced cases preserve the complete project/view/diagnostic
snapshot and byte-identical explicit compatibility Lua. The C7 control already
normalizes opaque views: both sides correctly refuse typed opaque compilation,
unlike the historical pre-correction control. This is a current-control assertion,
not permission to discard an original source or weaken a business guard.
Receipt `opaque/native-examples-results.json`, SHA-256:
`e8e980a2e9309d9e831933a87c35ad64cc5b9c1d3126b0f5ce65940bec91a24c`.
Both native campaigns report zero page errors and verify the full source cohort.

The six other retained per-file coverage scopes have byte-identical covered
inputs, but are preceding receipts, not a fresh integrated same-revision release
qualification. Native emitter and game-runtime inputs are unchanged; the preceding
37-control original-heap matrix is not relabeled as a new campaign. L14 complete
responsiveness/resources, final L15-A, L16 and G5 remain open. No server restart,
deployment, version change, commit, push or proprietary Java/JAR/class addition.
Mnemos remains unavailable; source-bound local receipts retain failures and scope.

## Direct native hook and invocation-table ownership — 2026-10-09

Work root: `/srv/dev/npcc-l14-native-owned-resources-20261009-lUNV9VLG`.
Before/after source cohort: 559 files,
`ce49a4fce1cd80004f8d630f0e17c8f7e9ab5fc5271866f97574a7602161ada9`.
Current generated browser HTML remains
`3c3a1434ed6e980204987e5801a463ce8c9d63f9dbe1d5f398fdf54a404796a9`.
This campaign closes an observation gap in the earlier state-only retention
fixtures; it does not relabel those historical observations as direct hook/table
measurements or claim whole-L14 acceptance.

The original first-party investigation fixture compiles with the existing host
JDK 24 profile `--source 21 --target 21 --system /opt/starmade-java/jre21`, then
runs only on the selected JRE 21, original 512-MiB heap and 120-second timeout.
Every game/library JAR and all selected nested reference/probe class artifacts
are hashed before/after; none is copied into the application. Existing native
graph/AI/retention fixtures are reused in place. The AI remains a test double.
Metadata inspection first establishes the installed LuaJ signatures and real
ScriptEngine closure environment; no proprietary implementation is decompiled.
StarMade-Open reference commit: `e5a3b49d86943c4d618cea6512e28fa0b95901df`.
Its `DialogTextState`, `DialogTextEntryHook` and `DialogSystem` sources explain
the hook fields/lifecycle, and exact runtime field types are checked independently.
Source/reference checksums are retained separately, not source implementations.

The observer uses LuaJ's public `onCall`/`onInstruction`/`onReturn` callbacks,
whose design is described by upstream
[DebugLib](https://github.com/luaj/luaj/blob/master/src/core/org/luaj/vm2/lib/DebugLib.java).
Actual installed signatures and the native witness, not that upstream branch,
determine compatibility. The standard debug observer is enabled only in the
isolated test environment after compilation; production Lua bytes and authored
graphs are unmodified. Callback stacks are balanced and empty after construction
and actual conditional guard execution. These instrumented runs are not native
performance measurements or the game's ordinary no-debug environment.

At the actual final instruction of `create`, the observer reads the original
invocation's `__npc_graph` and all three nodes/hooks/messages tables. Every native
construction entry and hook descriptor is sampled separately. The original
factory, its Java invocation proxy/handler and real Lua invocation table/closure
are also sampled. These transient owners must collect even while the dialogue
control stays alive. Actual `DialogTextEntryHook` objects/functions, root proxy
and Lua invocation table/closure, module closures/Globals, bindings and original
native states/system/machine/fixture AI must remain alive for that live control;
they must collect after its explicit release. A temporary hook descriptor is not
misclassified as a live runtime hook, and metadata classes are not mistaken for
per-dialogue objects that should unload.

All twelve unchanged balanced/chain/shared/conditional workloads at
250/1,000/5,000 nodes pass with 20 retired opens and one live/released control
each: 252 complete opens. Every opening checks the original independent full TSV
edges, actual native FSM attachment and node/hook counts. Conditional guards are
actually invoked and checked against both original outcomes. Complete emitted
Lua matches the preceding original-heap inputs byte-for-byte, not a surrogate
workload or an instrumented source rewrite.

| Nodes | Actual conditional hooks/open | Retired samples, nonconditional / conditional | Live-control samples, nonconditional / conditional |
| --- | ---: | ---: | ---: |
| 250 | 16 | 10,540 / 12,140 | 268 / 332 |
| 1,000 | 63 | 40,540 / 46,840 | 1,018 / 1,270 |
| 5,000 | 313 | 200,540 / 231,840 | 5,018 / 6,270 |

Counts are weak-reference samples, not distinct whole-heap allocation counts;
nonconditional topologies have no native conditional hooks. All four construction
tables are directly observed per opening; transient factory/proxy ownership and
live root-proxy ownership have their own lifetime checks. Three additional
counter-controls must terminate exit 1: no installed observer, a deliberately
pinned actual construction table, and a deliberately pinned actual native hook.
The latter two require the original collector's retained-resource diagnostic and
the actual pinned class, not just an arbitrary process failure. All three are
refused as expected; the twelve normal controls terminate zero.

Receipt `results.json`, SHA-256:
`54eb8329a02c0568c4f4f08850607a4818eb2321112ef517422e674fc658b5c2`.
There are 15 terminal controls. Source, runtime inputs and frozen budgets are
verified before and after. Initial API/compilation investigation failures and
the first successful 250-node witness are retained; they are not release gates.

Limitations remain explicit: this external original investigation fixture has
not yet been integrated into the mandatory CI/JaCoCo per-file qualification.
No 100% coverage claim is made for its Java source. It samples the actual original
workload owners, not every possible live-display/runtime-value/wait context,
JDBC resource or the global heap. No p95, live-world or release PASS follows.
Application/covered inputs are unchanged from the preceding qualified checkpoint;
only this documentation addendum changes the repository. L14 full responsiveness,
resource/instrumentation qualification and final L15-A/L16/G5 remain open.
No world restart, deployment, version change, commit, push or proprietary
Java/JAR/class addition. Mnemos remains unavailable; local source-bound evidence
retains the result and its limits.

## Local SDK interoperability — 2026-12-11

`npm run test:sdk-interop` adds a local development check using the built sibling
checkouts `../StarMade-Decoder` (2.3.0, `839b5c9`) and `../StarMade-DB`
(2.1.0, `25d5788`; checkout `00d8ae2` changes documentation and a source comment).
Prepare both SDKs with their documented build commands and
use the locally built JDBC bridge. Run from NPC Creator with the installed
driver and the JVM library path for the bridge:

```sh
HSQLDB_JAR=/srv/StarMade/lib/hsqldb.jar \
LD_LIBRARY_PATH=/opt/starmade-java/jre21/lib/server:/opt/starmade-java/jre21/lib \
npm run test:sdk-interop
```

Decoder opens the installed XML with independently read property mappings.
The two parsers agree on 1,516 block definitions and 137 removed IDs, including
names and explicitly authored shop/deprecation flags. A reduced Decoder input
budget must return `E_LIMIT`. Both config files are rechecked byte for byte.

Two JVM subprocesses run the generated hooks for scalar and batched profiles.
Only the fixture world lookup and the two player identities are supplied by the
test. Both subprocesses use the installed LuaJ and HSQLDB and shut down their
temporary `npc_data/npc_state` database. StarMade-DB reopens that database with
`ifexists=true` and `readonly=true`. Its scalar and batched read paths must
return the exact two player rows in each project schema after the forced
rollback, including Unicode, zero, scoped keys and the identity/version
markers. Attempted deletion must fail. The command keeps a 100% per-file c8
gate on the new fixture and reports to `coverage/sdk-interop`.

This command requires the local SDKs only for development. The browser and
published package use their existing dependencies. The world fixture supplies
player identities in Lua and checks SQL durability across processes; the
whole-game acceptance and performance budgets are tracked separately in L14
and L16.

## Compiler and strict Lua import after resuming L14 — 2026-12-11

The measurement harness now retains warmup outcomes. A failed warmup marks
the run rejected, and an inconsistent compiler signature rejects the campaign.
Only measured warm samples contribute to p50 and p95. The regression test and
the other five files in the harness pass the blocking c8 gate with zero skipped
coverage entries.

All twelve fixed workloads completed with three warmups and 21 measured warm
samples. Each workload also ran once before its warmups in the same process.
The run used Node 20.20.2 on Haswell with eight reported processors and Linux
6.17.0-41-generic. The October reference used Linux 6.14.0-37-generic. These
observations support the warm compiler and import phases on the current host.
Comparable fresh-process samples, browser responsiveness, peak RSS and native
construction latency remain to be qualified.

| Nodes | Highest warm compile p95 across topologies | Highest warm strict import p95 across topologies |
| ---: | ---: | ---: |
| 250 | 19.1 ms | 99.4 ms |
| 1,000 | 75.2 ms | 296.1 ms |
| 5,000 | 354.3 ms | 1,856.3 ms |

The run verified 559 source files before and after against the same content
hashes. The receipt is `warm-core-receipt.json` in
`/srv/dev/npcc-l14-sdk-resume-20261211-7IPBBD8P`, SHA-256
`76f223021dfb4d0d15b59b72c76f99970c4f5591cd0ff1f808ac2956c743a0ce`.
The preceding attempt finished the workloads but failed the integrity check
because a coverage test changed during the run. The table uses only the
second run on stable inputs. In a separate run, all 25 scaled parser/consumer
tests passed, including exact graph round trips through Blockly at every tier.

## Chromium edit responsiveness after capture pacing — 2026-12-11

The variable synchronization pass indexes blocks once, preserving binding
order and workspace order within each type. Changed-only capture owns the
workspace serialization before scheduling the dispatch of a large project.
It rechecks project identity, bytes, generation and current ownership before
sending that snapshot. The existing full native workspace and candidate checks
still guard adoption. The main thread can service other work between the
serialization and the Worker message dispatch.

Run the dedicated gate on the built offline bundle:

```sh
npm run build-ui
npm run test:performance:chromium
```

The command runs isolated, sequential Chromium contexts on the three fixed
balanced projects. Each performs three warmup edits and 21 measured edits of
the root Blockly field. A 10 ms timer runs until preview, save and pending
native rendering settle, followed by two frames. Each edit checks the exact
nodes, choices, translations, Lua and canonical JSON control, the retained
original workspace source and the actual block count. The nearest-rank p95 of
the largest timer gap per edit must meet the 100 ms tier budget. This covers
the balanced edit path. The other fixed topologies and other user interactions
require their own measurements.

A traced 5,000-node diagnostic with Chromium 153.0.8010.12 observed a maximum
timer gap of 646.2 ms before and 521.0 ms after the change. Total edit time was
13,255.0 ms before and 13,654.7 ms after. Lua, highlighted HTML and serialized
Blockly workspace matched byte for byte. Project identifiers were independently
allocated in each browser context. These single traced observations are useful
for attribution and leave the full responsiveness result to the automated gate.
The source map of the baseline identifies native Blockly layout and painting,
host decoding and GC, authoring panel restoration, and Lua output layout.

The project coverage gate passed 766 tests across 101 files. The focused
variable synchronization suite passed 14 tests. Both reports have 100% lines,
branches, statements and functions per file with zero skipped entries.
Trace and test evidence is in `/srv/dev/npcc-l14-chromium-7XBHZ22h`.

The first full gate after capture pacing finished with exit 1. All 24 edits
completed at each tier, and the fixture reached 100% c8 lines, branches,
functions and statements. Timings are p95 of the 21 largest-gap observations
after three warmups:

| Balanced graph nodes | Timer-gap p95 | 100 ms gate |
| ---: | ---: | --- |
| 250 | 39.8 ms | Pass |
| 1,000 | 270.4 ms | Fail |
| 5,000 | 1,740.1 ms | Fail |

The 5,000-node series exposed much longer interruptions during repeated edits
than the first trace alone. Editor undo/redo now retains the exact project
string, dialogue ID and session. A restore reads the stored bytes through the
normal loader and still checks the current workspace, ownership, history and
service projection before replacing the rendered workspace. This keeps the
same history depth and avoids retaining a separately parsed tree for every
snapshot. The capture-only table above remains the preceding result before this
history change.

A second full gate used the same fixture, sample counts and target on the
history candidate with HTML SHA-256
`03733dc6ab40ef065d35e7c8b2ac146d993723fa6c1483e6074d8aca7cf9764d`.
It also finished with exit 1, all 72 functional edit observations completed
and driver coverage at 100% in all four metrics. The 250-node p95 was
36.9 ms. The 1,000-node p95 was 128.7 ms and the 5,000-node p95 was 1,683.4 ms.
These are two separate campaigns, without a claim about host-wide load or a
single causal attribution for the change in p95. The great majority of the
remaining 5,000-node latency cannot be addressed by capture dispatch and
editor-history tree retention alone. The traced host admissions and native
rendering and layout paths remain candidates for redesign. See
`chromium-gate.log` and `chromium-history-gate.log` in the evidence directory.

The final history candidate passes all 767 project tests and the blocking c8
gate on all 101 project files. All four metrics are 100% with zero skipped
entries. The preceding run passed those functional tests but missed a branch
in the new rejection test. The final run exercises that test's normal parser
delegate as well as the history-read failure.

A separate traced edit on the history candidate, after eight full warm edits,
recorded a 434.7 ms timer gap. It captured 342 ms of combined workspace
guard/GC work, 148 ms of capture admission, 120 ms of storage-write admission,
178 ms of receipt admission, a 246 ms authoring publication task and 286 ms of
native layout nested in Lua publication. Nested durations are not additive.
The exact-source trace is `history-repeated-attribution.json`. The traced edit
did not capture the worst samples in the untraced gate.

### Repeated panel and JSON publication work — 2026-12-11

The paced authoring publication skips scroll writes for panels at the origin
without an entity focus to restore. Displaced panels and focused entity buttons
still use explicit restoration. A catalogue refresh with an empty selection
clears the result and status after one complete business draft read. Queries
with a selected catalogue still read and validate the current draft. The
CodeMirror adapter reuses the normalized text for the exact document it built
and installed. A document with a different identity is serialized in full.
The focused regressions exercise displaced panels, empty catalogue refreshes,
and both owned and replaced complete CodeMirror documents.

An isolated Lua preview candidate dropped writes of zero scroll offsets. The
ninth balanced edit at 5,000 nodes, under profiling, took 12,479.0 ms with a
596.1 ms largest timer gap, versus 10,812.6 ms and 434.7 ms in a separate
control trace. Lua, highlighted HTML and serialized Blockly input were equal.
Both traces still contain long native layout work. The candidate was removed.
The observations are in `origin-scroll-5000-metrics.json` and
`history-repeated-5000-metrics.json` in the preceding Chromium evidence directory.

The panel-and-catalogue build, before the CodeMirror change, has HTML SHA-256
`139567f47f24608c4e46cf8605504c578a04c81ce1e79c34d4293540e4c63367`.
Chromium 153.0.8010.12 evaluated all 72 functional samples. The nearest-rank
p95 was 46.8 ms at 250 nodes, 170.7 ms at 1,000, and 1,740.1 ms at 5,000.
The latter two timing assertions failed. Driver coverage was 100% in all four
metrics. The regular command sandbox blocked the browser launch, and the
recorded measurement used a local Chromium context with offline mode enabled.
Evidence is in `/srv/dev/npcc-l14-lua-layout-i95B5Y1H/chromium-panel-catalog-host.log`.

The build with the CodeMirror change has HTML SHA-256
`aa43987d462fa9e25da31d8f32bc72f87535eefe1632687e95b0ee4ca9aeb926`.
It also completed all 72 functional samples on the same Chromium version and
the unchanged gate. The source and budget files retained their previous hashes.

| Balanced graph nodes | Timer-gap p95 | 100 ms gate |
| ---: | ---: | --- |
| 250 | 40.4 ms | Pass |
| 1,000 | 116.2 ms | Fail |
| 5,000 | 1,716.9 ms | Fail |

The largest measured 5,000-node gap was 2,474 ms. The two large-tier timing
assertions returned exit 1. The driver reaches 100% in all four coverage
metrics with zero skipped entries. See `chromium-json-widget-host.log` in the
same evidence directory. The p95 comparison uses distinct campaigns and leaves
the cause of changes in aggregate timing open.

A separate Chromium trace retained the first measured balanced 5,000-node edit
whose largest timer gap exceeded one second. It was the seventh complete edit,
including three warmups. The 1,995.6 ms gap began 5,440.6 ms after the edit.
Chromium reports a 1,948 ms major collection on the renderer main thread inside
that gap, including 1,795 ms in the V8 embedder tracing epilogue. Its reported
used JS heap falls from 655,724,444 to 373,966,064 bytes in that collection.
This associates one observed outlier with garbage collection. It leaves the
allocation and retained-object attribution open. Later tasks in the same edit
contain over 200 ms each in JSON processing, editor publication, and receipt
admission. The independent functional assertions for all seven edits pass.
The exact-bundle trace, profile and source attribution are `json-repeated-5000-*`
and `json-repeated-attribution.json` in the preceding Chromium evidence directory.

A separate counter diagnostic ran nine complete edits and collected garbage on
the isolated page after the last edit. Chromium reported 578,200 DOM nodes and
624,415,992 bytes of used JS heap at the last settled edit, then 487,255 nodes
and 469,989,176 bytes after collection. The embedder heap fell from 591,462,576
to 527,442,112 bytes. These are renderer-wide counters, including native DOM
objects outside the visible viewport. They establish the size of one observed
live page. Retainers and the allocation split by view still require measurement.
See `chromium-heap-trend.log` in the evidence directory.

The final project suite passed 769 tests. All 101 scoped files reached 100%
lines, branches, statements and functions per file with zero skipped entries.
Its confined attempt hit `EPERM` spawning Node and Java, and the unchanged
suite passed on the host with the installed StarMade JRE 21. The authoring suite
passed 129 tests and all 36 files. The eight affected Chromium scenarios passed
with the same blocking coverage over their three drivers, covering the real
JSON keyboard, clipboard, focus and apply paths, catalogue and authoring tabs.
The 35 documentation tests passed on the host using the same installed JRE and
LuaJ. Logs and summary hashes are recorded in the evidence directory.

### DOM attribution and authoring navigation — 2026-12-11

Two isolated Chromium 153.0.8010.12 contexts opened the complete balanced
5,000-node project and completed the same root-field edit and publication.
Both preserved 9,999 physical Blockly blocks, project textbox equality and all
generated Lua. These diagnostics collect garbage before counting and leave the
frozen asynchronous timing gate to a separate run. A single walk attributes
each connected node to its closest relevant panel.

| Connected subtree | DOM nodes |
| --- | ---: |
| Blockly | 175,226 |
| Lua output | 77,835 |
| Entity explorer | 60,010 |
| Dialogue graph | 49,998 |
| Creation controls | 20,239 |
| Text controls | 20,040 |
| Whole connected document | 405,136 |

These counts are equal across the two builds. The Chromium renderer-wide DOM
counter is 487,255 in both cases. Centralizing entity-button click handlers
over the four authoring panels reduces the renderer JS event-listener count
from 230,254 to 200,249. A private weak binding preserves the authored entity,
dialogue and project per button. The listener checks the actual owning panel,
button availability and current index before invoking ordinary selection.
Focus restoration, native button keyboard activation, duplicate entity
occurrences and exact panel markup continue to use their existing paths.
An automated regression exercises forged and moved controls, disabled clicks,
nested text targets and listener retirement. The authoring suite passes 130
tests with all 36 files at 100% in all four metrics and zero skips.

Evidence is in `/srv/dev/npcc-l14-dom-attribution-V0GBvlgj`. The control and
candidate counters are `delivery-baseline.json` and `shared-listeners.json`.
The candidate HTML SHA-256 is
`093d5fb1e9fa623e66a71d7d3a53c54e7287e2a8fea19365f3cfd3005caa6246`.

The unchanged balanced Chromium gate completed all 72 functional samples on
this candidate and reached 100% in all four driver coverage metrics. Its p95
was 32.4 ms at 250 nodes, 129.5 ms at 1,000 and 1,728.2 ms at 5,000. The
two larger assertions returned exit 1. This campaign establishes the current
gate status. It does not attribute the p95 differences to listener count.
See `chromium-shared-navigation.log` in the same evidence directory.
All five existing browser authoring scenarios pass on this build, including
native keyboard navigation, focus and scroll, and complete asynchronous row
publication. The driver has 100% in all four coverage metrics with zero skips.

A separate local Worker transport diagnostic echoed all 32,016,567 characters
of the same captured project 12 times for each of four alternating strategies.
It checked exact string equality on every reply. The whole-string maximum
dispatch was 34.6 ms and typical round trip was about 125 ms. Splitting the
same string into 1 Mi-code-unit chunks with task boundaries reduced the longest
measured send to 6.4 ms. Its typical round trip rose to about 146 ms. Encoding
or constructing a `Blob` synchronously raised maximum dispatch to 260.0 and
237.9 ms respectively. The diagnostic includes full copy-back and excludes
project parsing and rendering. The alternatives remain exploratory. See
`transport.json` for the individual observations.

### Lua preview structure and retained wrappers — 2026-12-11

A private CSS Custom Highlight prototype converted the existing keyword,
string and number spans to static ranges and left italic comments as spans.
It retained all 1,402,823 Lua characters and native full-document selection.
In Chromium 153.0.8010.12, direct child count fell from 51,885 to 10,016
with the same scroll dimensions and six measured scroll positions. Three
of the six screenshot pairs differed at the relative line height, with 99,
2,076 and 98 different pixels. An integer line-height control also differs.
The experiment was kept out of the application. See `current-line-height.jsonl`
and `exact-line-height.jsonl` in `/srv/dev/npcc-l14-lua-ranges-LpVyaFpc`.
The mechanism is described by the [CSS Custom Highlight draft](https://www.w3.org/TR/css-highlight-api-1/).

The layout-preserving candidate retains the same complete lexical model and
highlighted HTML. It locates the changed node range from the nearer sibling
edge and releases its former long-lived array of DOM references. The existing
observer still invalidates foreign mutations. Regression tests exercise actual
full markup, unchanged nodes, foreign and failed publication, and a preview
with over 20,000 child nodes. All six tests pass with blocking 100% lines,
branches, statements and functions in the three covered files, with no skips.

An isolated after-collection sample on the complete editor preserves 487,255
renderer DOM nodes, 200,249 event listeners, 77,835 connected nodes in the Lua
subtree, all 9,999 Blockly blocks and the exact Lua and project-text equality
checks. Used JS heap is 202,098,896 bytes, compared with 203,190,204 in the
preceding candidate. This is a single comparison between fresh contexts.
The new HTML SHA-256 is
`7567151209410919d5f0191cffc58d71bd781ca598f2ed6188f97716191df07e`.

The unchanged offline Chromium gate completes all 72 functional samples and
100% driver coverage, with an overall exit of 1. Its balanced p95 results are
36.1 ms at 250 nodes, 121.5 ms at 1,000 and 877.1 ms at 5,000. The last two
still exceed 100 ms. Variation across independent campaigns leaves the cause
of the measured p95 difference open. See `chromium-preview-retention.log`.

A separate complete 5,000-node recipe opens the visible preview and scrolls
both axes before editing. The full highlighted HTML agrees with the existing
colorizer before and after the edit. The complete native range yields the
exact 1,402,825-byte output and the first and last nodes remain identical.
Offsets 122,222 and 111 and dimensions 1,939 by 322,445 match before and after.
The first recipe included visible selection and was stopped after more than two
minutes without phase markers. The staged retry proves full native range
extraction and exact scroll preservation. Full visible application selection
remains unqualified at this tier. The `wholeNativeSelection` field in the retry
receipt records range extraction. See `full-preview-oracle.json` and its progress log.

All 13 browser authoring/preview scenarios pass with blocking 100% in all four
metrics across both drivers and no skips. This includes exact capture against
the 12 topology/tier combinations, the six-locale examples, worker fallback and
retirement, and modified/unchanged preview publication. Only the balanced gate
above measures Chromium input latency. See `browser.log`.

A local byte-only history diagnostic derives four controlled variants from a
complete captured project. The edit marker occurs in three strings, including
the retained workspace source, typed text and selected workspace field. Gzip
level 1 and Brotli quality 1 demonstrate exact round trips at about 1.30 and
1.03 MB per derived 32.02 MB snapshot. Synchronous compression in this Node
sample takes over 100 ms in the initial run. Fixed 4,096-unit comparisons
leave roughly 27.8 million units unmatched when an edit shifts offsets. A
single exact prefix/suffix replacement still carries 8.88 million units.
See `history-footprint.json`. These measurements use derived bytes and do
not qualify native edits, browser latency or a changed history implementation.

### Memory retained by editor history — 2026-12-11

The exact preceding build and a separate copy that omits recording both
in-memory undo stacks complete nine full balanced 5,000-node edits using
alternating field lengths. The ordinary Blockly capture, project equality,
preview, and save completion assertions run on both. After explicit Chromium
collection, the control retained 458,970,372 bytes of used JS heap and the
diagnostic copy 170,515,860 bytes. The renderer DOM count was 487,255 in both
contexts, with 200,249 event listeners. Largest observed timer gaps were
1,787.8 ms and 774.2 ms respectively. The diagnostic copy lacks usable undo
history for the edits and stays outside the application. These nine edits and
the forced collection establish a targeted memory comparison, not a p95 gate.
See `/srv/dev/npcc-l14-history-9jLwwf4y/ordinary.log` and `without-history.log`.

Lossless experiments on synthetic variations of the same captured bytes found
that 256-line chunks share most data across edits of different lengths. Nine
inputs totaling 288,149,175 UTF-16 units use 42,247,151 distinct chunk units
in the unbounded private Node probe. A separate Chromium streaming compression
probe restored every byte of 18 full inputs. With 64 Ki-unit scheduling, the
maximum timer gap was 55.2 ms and the upper middle elapsed result was 415.1 ms.
Compression, decompression and their queues remain outside application logic.
See `line-strategies.jsonl` and `stream-probe.json` in the same directory.

The development candidate gives each exact session revision one history text
owner that both in-memory stacks reference. The paced update of a large project
detaches at most 64 Ki UTF-16 units per chunk, using line boundaries when
available and yielding by processed units. Equal full chunks share contents
with the preceding stored revision. Restores read the complete text and use the
existing load, service and projection checks. Persistent checkpoint formats,
the 20-entry depth, export, storage receipts and generation checks remain in
their existing paths. Small revisions retain their complete string.

A first compact candidate with HTML SHA-256
`e2d4a77aca7850cca9e874f47fb425113c6e43d1ad3ace4336088b36e6504550` completed
the same nine-edit diagnostic. The used JS heap after explicit collection was
228,280,896 bytes. Its DOM and listener counts match the ordinary control.
That sample ran alongside project tests. It establishes a useful reduction
in observed durable allocation and does not qualify edit latency. The final
build captures the codec helpers used across tasks and exposes only a read
function to the editor. Its HTML SHA-256 is
`8f93de9389c395894060b93086043be4727c05c2a0003866db548b3aecd5ac11`.

The final project suite passes 774 tests with 100% lines, branches, statements
and functions in each of the 103 scoped files, with no skipped entries.
See `projects-final-coverage.log` in the same directory.

The first history-compaction HTML completes all 72 functional samples in the unchanged offline
Chromium responsiveness gate, with 100% in all four driver coverage metrics.
Its 250-, 1,000- and 5,000-node balanced p95 results are 39.1, 102.8 and
1,479.8 ms respectively. The two large assertions fail and the gate exits 1.
The p95 in the biggest tier remains variable across campaigns. The retained
heap improvement is supported by a separate nine-edit observation and does not
establish a p95 improvement. See `chromium-final.log` in the same directory.

A local Chromium recipe on the final HTML opens a balanced project whose JSON
exceeds the compaction threshold, edits the native root to two different-length
values, then activates undo twice and redo twice. It verifies the complete
authored semantics, retained original source, opaque records, and equality of
the complete JSON control and export before reloading the saved project.
The 500-node version of this recipe passes. See `browser-recovery.json`.
At 5,000 nodes, the reloaded view fails to finish in the 30-second diagnostic
or its 60-second repeat. The browser has an active project with all 5,000 nodes,
displays that saving is pending and has yet to start the preview. The initial
large recipe passed stringified arrow expressions to Playwright where it needed
callable predicates. Its four in-memory observations do not qualify successive
durable undo/redo actions. A separate instrumented reproduction reaches the
authoring refresh stage during reload and does not complete it within 60 seconds.
See `browser-recovery-5000-retry.log` and `recovery-trace-driver.log`.

A finer local trace confirms that the authoring index completes and the
explorer is still preparing rows. Chromium CPU samples from that interval
spend about 11.4 seconds in the nested per-row ownership guard, including the
comparison of complete project strings. This scales poorly when reload has
admitted separate but equal string instances. See `recovery-trace-detail-driver.log`
and `recovery-reload-explorer.cpuprofile` in the same directory.

Row preparation now checks the renderer generation per row and runs its full
project guard before preparation, on each resumed batch of 64 rows, and before
full publication. Reentrant renderer cancellation still stops the next row,
and a changed project cannot publish the prepared batch. Tests check the full
guard count across real yields, detached-row integrity and cancellation during
row construction. The combined build `c5aa8e1c006798ca84713fa085691b47b0094c4e2faf786f54b9ed5cb3783c81`
passes 130 authoring tests with 100% in all four metrics for the 36 scoped files.
See `reload-fix-authoring.log`.

The combined build completes all 72 functional samples in the unchanged
Chromium gate. It fails the 100 ms p95 budget at 1,000 and 5,000 nodes.

| Balanced graph nodes | Timer-gap p95 | 100 ms gate |
| ---: | ---: | --- |
| 250 | 40.0 ms | Pass |
| 1,000 | 103.0 ms | Fail |
| 5,000 | 622.3 ms | Fail |

Increasingly large input pauses remain observable. Separate recovery probes ran
during this campaign, and the p95 comparison is between separate runs. The
driver reaches 100% in all four coverage metrics with zero skipped entries.
See `chromium-after-row-guard.log`. The combined build also passes the eight
offline build checks with 100% per-file coverage and all 35 documentation tests.

A stronger 5,000-node recipe waits for the real button handler promise, a new
settled preview and the save status. With the row fix, both text edits and the
first undo save successfully. Chromium rejects the next durable checkpoint with
`size=160083143 bytes, max=133169152 bytes`. The store puts the current JSON and
the retained history in a single IndexedDB value. The error stops replacement
and leaves the current project in place. The complete 20-checkpoint contract
needs a storage representation that respects the observed value limit, preserves
the existing snapshots, and retains atomic revision checks. See
`reload-fix-durable.log`.

A separate repeat reloads after the first successful undo. The explicit
IndexedDB read before navigation matches the complete exported snapshot. After
navigation all 5,000 nodes become available, but authoring/preview publication
still has not settled at 60 seconds. This is a separate open issue from the
next-checkpoint size rejection. See `reload-fix-one-undo.log`.

In independent local IndexedDB trials, a synthetic aggregate of six large
history strings was refused without creating a record. A single strict
transaction accepted the corresponding six Blob entries, and all entries
round-tripped including lone surrogate code units. A second trial using six
derived real project snapshots round-tripped 384,199,092 bytes of UTF-16LE
Blob history in a strict transaction. Binary encoding, write and read incurred
maximum timer gaps of 185.7, 172.4 and 155.3 ms in this diagnostic. The trial
performed a full read of all six entries. These are storage-format feasibility
tests only. The application still uses its existing format. See
`indexeddb-blob-probe.log` and `indexeddb-history-options.log`.

A separate local storage trial keeps the complete current JSON and ordered
history references in a manifest and puts each snapshot in its own IndexedDB
value. Twenty derived snapshots totaling 640,331,430 UTF-16 code units all
round-trip exactly. The prototype confirms one winning competing revision,
twenty retained checkpoints after pruning, and rollback of both the manifest
and the new slot on abort. Twenty strict commits take 8,624.5 ms in aggregate,
and the independent reads of each complete old value take 2,563.1 ms in
aggregate. This trial uses an isolated database and does not qualify existing
record compatibility, application recovery, disk quotas, or editing p95. See
`indexeddb-secondary-records.log`.

A follow-up profile of reload after the first durable undo attributes its
remaining wait to the session's immutable view accessor. Recovery can leave
two equal large primitive strings from separate reads in the session. The
accessor was comparing them during every authoring guard and test poll.
The session now checks byte equality once when it adopts a fully admitted
revision, preserving both the exact source and its immutable view when they
are still current. Recovering a changed revision installs its new view as
part of the existing commit. See `recovery-after-guard.cpuprofile` and
`recovery-after-guard-profile.log`.

The build with this change has SHA-256
`0cb8e938f6eb52cf486359d88a0f7e0fbfb46421484542d1b1fbe4f077c759ea`.
It passes the real 5,000-node reload after one durable undo. The recipe waits
for the actual undo handler and a settled current preview, independently
matches the IndexedDB value against the full canonical JSON, and then checks
complete byte equality after the editor starts in a fresh document. This
single reload takes 38,975 ms on a host also running other tests. It does not
remove the separate 20-checkpoint size limitation. The blocking project suite
passes 775 tests and 100% in all four metrics on 103 files with no skipped
coverage entries. See `session-view-5000.log` and `session-view-projects.log`.

The same case is now in `test/browser/recovery.qualification.mjs`. The first
driver run timed out during reload while its readiness observer requested a
fresh mutable copy of the full project on every animation frame. The final
observer reads the immutable view, matching the gate's read port. The final
run passes all three recovery cases, with 100% in all four metrics on this
driver and no skipped entries. See `session-view-recovery-driver-final.log`.

On that exact HTML, all 72 functional Chromium edit samples complete in the
unchanged gate. The p95 is 67.8 ms at 250 nodes, 127.9 ms at 1,000 and
1,805.0 ms at 5,000. The last two assertions fail, and the gate exits 1 with
100% lines, branches, statements and functions on the driver. This run
overlaps the project and browser recovery suites. The 5,000-node result is
higher than the preceding run. These campaigns do not isolate the cause of the
difference. See `chromium-session-view.log`.

A separate diagnostic traces the ninth complete 5,000-node edit on the same
HTML. The edit takes 12,003.3 ms and its largest timer gap is 505.8 ms. The
longest 444.7 ms renderer task occurs during input admission after capture.
Chromium CPU samples in that task attribute approximately 262 ms to garbage
collection, 147 ms to native JSON parsing and 34 ms to the byte-budget check.
Later Lua publication has a 209.8 ms animation-frame task containing 177.6 ms
of native layout. These durations are nested. The trace did not capture the
worst stalls from the percentile campaign. See `session-view-edit-intervals.json`
and `session-view-edit-longest-attribution.json` in the same directory.

### Durable browser checkpoint storage — 2026-12-11

The application upgrades the IndexedDB schema to version 3 and creates an
independent history store. Existing inline envelopes remain readable. Writes
that reach the aggregate history limit convert the envelope into a manifest
with one value per retained snapshot. The current text, revision, new history,
and pruning are atomic in a strict transaction. Selection and subsequent
writes still compare the complete contents of the actual previous checkpoint.
The public checkpoint envelope remains version 1. Browser exports assemble
individual exact JSON values in a Blob on demand and avoid building an
aggregate JSON string on the startup path.

The project suite passes 778 tests with 100% in all four coverage metrics on
all 103 scoped files and no skipped entries. The campaign uses a separate
directory for the raw V8 reports after an overlapping earlier run mixed
coverage from different edits. See `projects-clean.log` in
`/srv/dev/npcc-l14-durable-5oo1HkxA`. The directly affected store suite passes
its 11 tests with the same per-file threshold. Tests include v1/v2 upgrade,
inline-to-split migration, full twenty-entry retention, exact reads, competing
revisions, malformed records and atomic abort after staging new entries.

The storage candidate HTML (`9ec0a9153ba19669188f0f2a7df491dcfde4f580d3a4f64319541e5b97f6d0a5`)
passes 12 offline Chromium project/recovery scenarios with 100% coverage in
both drivers. The 5,000-node fixture completes two saved undos, two saved redos
and a reload with exact persisted JSON. See `browser-final.log` in the same
directory.

The unchanged 100 ms responsiveness gate completes its 72 functional samples
on that build. The balanced timer-gap p95 is 52.3 ms at 250 nodes, 134.6 ms at
1,000 and 1,576.4 ms at 5,000. The last two assertions fail. The driver reaches
100% lines, branches, statements and functions. See `chromium-final.log`.

An independent Chromium fixture writes twenty 32-million-unit checkpoints
through the application storage Worker and verifies all 640,331,430 UTF-16
units by reading each native IndexedDB history slot independently. On a
separate full `read` test with the same data, the renderer crashes after the
twentieth committed write when reading the aggregate receipt. This rules
out declaring full recovery for a maximally populated large history. An
isolated Worker transfer trial delivers the same twenty values in ordered
messages without the crash. The storage and transfer receipts are in
`twenty-independent.log`, `twenty-checkpoints.log`, `broadcast-checkpoints.log`
and `twenty-instrumented.log`.

The Worker candidate switches large checkpoint responses to ordered string
messages with one acknowledgement per part. Small responses still use a
single reply. The receiver reconstructs the ordinary envelope before the
existing admission checks. Protocol failures retire the Worker and a lost
committing reply remains uncertain. The 32 focused tests pass with blocking
100% coverage on the native port and both endpoints. A staged Chromium
experiment verifies the full, exact twenty-entry read in the production Worker
after all writes. The renderer then crashes when that document retains the
entire read result and starts competing writes with a second port in the same
document. A separate two-tab recipe on the production Worker releases the
original reader and starts two competing writes in fresh documents. Exactly
one tab acknowledges revision 21. The other receives `PROJECT_STORAGE_CONFLICT`.
A new reader confirms the exact replacement and pruning, with twenty retained
checkpoints. See `transport-unit.log`, `twenty-production-staged.log` and
`twenty-production-tabs.log`.

The build with segmented replies has HTML SHA-256
`900a40c47ae56022d2a6cfdd15ba34ca1f4e415b82fae9963699a4885731d15e`.
The full project suite passes 781 tests and reaches the blocking 100% threshold
in all four metrics on every one of the 103 scoped files, with no skipped
coverage entries. All 12 targeted offline browser project and recovery tests
pass with the same per-file threshold in both drivers. The eight offline build
tests pass with the original blocking coverage and the 35 documentation tests
pass using installed LuaJ. The first sandboxed project and build runs hit
subprocess `EPERM`; equivalent host runs passed. See `projects-transport-host.log`,
`browser-transport.log`, `offline-transport-host.log` and `docs-transport-host.log`.

Two preliminary parser diagnostics compare complete 32,016,567-unit project
content. A Worker that parses then clones back the whole tree incurs a 166.2 ms
timer gap in the first observation. Pacing a scan between top-level native
parse calls still incurs 111.6 to 179.7 ms gaps in four later observations.
These are component trials with no change to admissions or to the 100 ms
qualification gate. See `json-parts-probe.log` and `span-parser.log`.

A separate native-parse probe alternates pretty and compact representations
of the same captured project for 12 pairs, comparing the entire parsed output
after every observation. The input shrinks from 32,016,567 to 12,536,680 UTF-16
units. The compact maximum timer gap is 82.1 ms, compared with 214.5 ms for the
pretty representation. Individual parse calls take 53.8–81.9 ms and 92.1–151.5 ms
respectively. This excludes validation, canonical formatting and rendering.
The production editor still exports the same pretty JSON. The probe leaves
open whether a distinct compact internal transport can preserve total latency
and exact canonical output without an extra serialization. See
`compact-admission-probe.log`.

A source-mapped trace on the segmented-reply build captures the seventh
complete 5,000-node edit, including three warmups. The 1,527.2 ms timer gap
contains a 1,490 ms renderer major collection, with 1,370 ms in the nested
embedder tracing epilogue. Later tasks include 255 ms during full Blockly
serialization, 329 ms during project admission and 236 ms during Lua
publication. The trace and exact workload assertions are separate from the
percentile gate. See `profile-worst.log` and `transport-worst-attribution.log`.

The final segmented-reply build completes all 72 functional samples in the
unchanged Chromium gate. It passes the 100 ms p95 check at 250 and 1,000 nodes.
It fails at 5,000 nodes. The driver reaches 100% in all four coverage metrics
with zero skips. The 5,000-node portion overlaps the diagnostic trace, and
the two campaigns do not isolate the effect of the storage change on latency.
See `chromium-transport.log` in the same evidence directory.

| Balanced graph nodes | Timer-gap p95 | 100 ms gate |
| ---: | ---: | --- |
| 250 | 43.4 ms | Pass |
| 1,000 | 95.0 ms | Pass |
| 5,000 | 1,856.4 ms | Fail |

### Reuse of large creation forms — 2026-12-11

The authoring editor keeps the complete mounted NPC, quest, service and trade
forms when a project of at least 1,000 nodes has identical form metadata,
locale and option dependencies. It binds existing handlers to the newly
checked draft on publication. Their existing stage and apply calls still
check full live ownership. A configured merchant preview displays the
declared NPC graph and takes the ordinary rebuild path. The current native
input values and the actual subtree must still agree. Focused controls keep
their existing unpublished input. Supersession and retirement withdraw a
prepared publication and old controls retain their refusal behavior.

The final HTML SHA-256 is
`37a39be063ee430e93365ddd0e9c63e3116991348face8ad2ccd3f90232aca5f`.
The authoring gate passes 131 tests and blocking 100% in all four coverage
metrics per file. Nine targeted Chromium authoring, campaign and service
tests pass with the same coverage over the three drivers. The new browser
case edits the root of a 1,000-node project, checks every native creation control and
exact Lua and markup, then uses a retained form to stage an edit in the
current draft. See `authoring-final.log` and `browser-final.log` in
`/srv/dev/npcc-l14-render-allocation-JyNNHqU8`.

A separate Chromium comparison completes eight ordinary edits per build at
5,000 nodes with 5,001 native options in the service owner field. Each baseline
edit replaces all six top-level creation elements. Each candidate edit keeps
all six elements and the entire visible form markup. The last measurement in
each browser also verifies that a newly staged draft includes the last edited
dialogue text. The measured timer gaps range from 384.2 to 2,275.1 ms in the
baseline and 408.2 to 707.2 ms in the candidate. These short sequential campaigns
overlap other browser tests, and establish the avoided DOM replacement rather
than a change in the latency distribution. See `browser-baseline.json` and
`browser-candidate.json`.

A local workspace comparison uses real Chromium and all 9,999 live Blockly
blocks. The installed complete serializer and a prototype shallow per-block
comparison agree on ten unchanged inputs and both detect a changed root
field. On unchanged inputs the native full comparison takes 36.7–65.2 ms,
compared with 53.2–75.4 ms for the shallow prototype. The latter refuses the
early root difference in 0.2 ms, but its unchanged path costs more and has
yet to be compared on other authored shapes. It is not integrated. See
`workspace-compare.log` in the same directory.

The unchanged Chromium 100 ms p95 gate completes all 72 functional edits
and reaches 100% in all four driver coverage metrics. Two timing assertions
fail. The measured 5,000-node p95 is lower than in the preceding campaign,
and the 1,000-node p95 is higher. The campaigns overlap different diagnostic
and test work and do not isolate the effect of this change. See `chromium.log`.

| Balanced graph nodes | Timer-gap p95 | 100 ms gate |
| ---: | ---: | --- |
| 250 | 48.4 ms | Pass |
| 1,000 | 118.9 ms | Fail |
| 5,000 | 670.7 ms | Fail |

All 35 documentation tests pass using installed LuaJ. Both local SDK
interoperability tests pass with blocking coverage on their driver, using
Decoder `839b5c9` and StarMade-DB `00d8ae2` and a temporary HSQLDB world.
See `documentation.log` and `sdk.log`.

### Single-token Lua publication — 2026-12-11

Lua publication can now reuse its existing lexical rows when the first changed
token is a double-quoted string. The renderer verifies every preceding byte,
the new string's actual closing boundary and the complete unchanged suffix.
It also verifies the replacement's UTF-16 and HTML-parser requirements. Other
edits use the complete lexer or the existing HTML parser. A retired or foreign
DOM cannot use the saved lexical rows.

An isolated Chromium 153.0.8010.12 comparison runs 24 edits per build with
three warmups on the complete captured output of 1,402,824 UTF-16 units. Both
produce the same highlighted HTML and retain all 25,943 spans except the
replaced token. The p95 renderer call takes 35.0 ms in the control and 12.8 ms
with the change. The subsequent forced layout is still 322.1 and 291.2 ms p95,
respectively. This separate layout cost limits what the lexical optimization
can achieve. See `compare.json` in `/srv/dev/npcc-l14-lua-publication-xy7zwTqU`.

An independent 12-edit diagnostic of the visible preview confirms the same
final markup and scroll geometry when directly updating the affected text
node. The update itself finishes within 0.1 ms, while subsequent layout reaches
386.6 ms. Layout and paint containment reaches 388.2 ms. A fully hidden
control incurs at most 0.1 ms of layout. The application preserves the existing
visible preview and these diagnostic variants stay outside its renderer.
See `layout.json` in the same directory.

A separate prototype groups the same complete highlighted output into 124
block formatting contexts. Group widths follow their intrinsic text width.
It preserves the original 1,907 × 322,417 scroll dimensions, exact text from
selection and all six pixel comparisons. With the default fixed group width,
horizontal scroll disappears and all six pictures differ. In the successful
intrinsic-width variant, the longest observed layout after 12 isolated token
updates is 2.8 ms, compared with 245.9 ms for the ordinary preview. A second
run alternates a very long multiline string and the ordinary short label.
It checks native range and selection output on every edit and matches all
12 sets of scroll dimensions and positions against the ordinary preview.
Longest layout in that run is 3.2 ms versus 311.4 ms. This is a private
presentation experiment. It does not yet verify selection and editing at
group boundaries in the integrated editor. See `group-layout-width.json`
and `group-layout-stress.json`. The focused preview also copies all 1,402,823
characters through the actual Chromium keyboard selection and clipboard in
both variants. See `group-layout-clipboard.json`.

The seven Lua presentation tests pass with blocking 100% in all four coverage
metrics on the three scoped files. The actual editor at 5,000 nodes, built
with SHA-256 `560082f37bef49c887d742085eae9c2a8705f384cd0a6503934b379ac6332a83`,
keeps full highlighted markup, both scroll axes and the first and last nodes
after a root edit. A native range extracts the complete 1,402,825-byte Lua
output. All 9,999 Blockly blocks and the exact project JSON view are present.
See `lua.log` and `visible.json`.

Fourteen offline Chromium authoring and preview scenarios pass, including
all 48 capture Worker comparisons and stale-result retirement. The two drivers
reach 100% in all four coverage metrics with zero skipped entries. The
combined editor safety and documentation suite passes 72 tests using the
installed LuaJ. See `browser.log` and `editor-doc.log`.

The unchanged three-tier Chromium gate completes all 72 functional edits
and reaches 100% in all four driver coverage metrics. The 100 ms p95 check
fails at 1,000 and 5,000 nodes, so L14 remains open. Overlapping diagnostic
and qualification work limits comparison across campaigns. See `chromium.log`.

| Balanced graph nodes | Timer-gap p95 | 100 ms gate |
| ---: | ---: | --- |
| 250 | 51.9 ms | Pass |
| 1,000 | 121.4 ms | Fail |
| 5,000 | 1,653.2 ms | Fail |

### Grouped Lua layout — 2026-12-11

The large Lua preview divides its complete highlighted source into layout
groups at existing newlines outside colored tokens. Each group uses its
intrinsic width and independent layout. A verified isolated string edit
replaces just its token, retaining its group. Other changes preserve source-
equal groups at either end and publish the changed interval. The parser-based
path remains available for small previews, missing CSS support and input that
requires HTML-parser normalization. The existing observer invalidates foreign
markup before it can reuse an obsolete group.

The bundle SHA-256 is
`bc688c749ef2540029dfa46a7e8754f104908e5190af04eb7e2ce113009e8c9d`.
Eight Lua presentation tests pass with blocking 100% in all four coverage
metrics on the three scoped files. The new browser case at 5,000 nodes joins
all native groups to compare the complete highlight markup, checks both axes,
and confirms the selected text and the retained groups after a root edit.
The first attempt found an existing browser selection. Clearing that selection
before installing the exact native range corrected the driver, without changing
its expected Lua or scroll assertions. See `lua-final.log`, `browser.log` and
`grouped-browser-focused.log` in `/srv/dev/npcc-l14-lua-groups-qAsDicUK`.

The final combined offline Chromium campaign passes all 15 scenarios with
blocking 100% in all four coverage metrics on both drivers and no skipped
entries. The group observer functions run against a local DOM as well as in
Chromium, so the Node coverage process observes the assertions executed
across both environments. See `browser-joined.log` and
`browser-joined/coverage-summary.json`.

A local component comparison runs the exact production renderer with and
without layout grouping in a visible scroll box. Both runs keep the full
Lua and dimension/scroll assertions across 24 edits, alternating long
multiline and short values. The ordinary and grouped layout p95s are
419.4 and 3.3 ms after three warmups. The JavaScript publication p95s are
14.3 and 15.3 ms. This observes the resulting forced layout in isolation.
It does not attribute whole-editor timing to the Lua preview. See
`production-layout.json`.

A comparison of the two complete offline editors at 5,000 nodes passes all
six pixel-identical captures, full highlight markup, full native range text
and exact scroll geometry. After a root edit both builds retain vertical and
horizontal positions of 300,000 and 111 and dimensions of 1,939 × 322,445.
The keyboard clipboard diagnostic on both builds did not establish equivalent
end-to-end clipboard results. The first attempt failed on the reference and
the second was stopped on that reference while Chromium was busy. The final
comparison uses the native range directly and returns all 1,402,833 characters.
A separate full-window keyboard-copy retest stayed busy on the reference
and was stopped after more than two minutes. It yielded no clipboard result.
See `compare-editor-range.json` and the clipboard attempt logs.

The unchanged three-tier Chromium gate completes all 72 functional edits
and reaches 100% in all four driver coverage metrics. Two timing assertions
still fail. Separate diagnostic browser sessions overlapped the campaign.
See `chromium.log`.

| Balanced graph nodes | Timer-gap p95 | 100 ms gate |
| ---: | ---: | --- |
| 250 | 50.5 ms | Pass |
| 1,000 | 110.3 ms | Fail |
| 5,000 | 787.7 ms | Fail |

Eight offline build checks pass with blocking per-file coverage and two
byte-identical fresh bundles. The editor safety and documentation suites pass
72 tests using installed LuaJ. See `offline.log` and `editor-doc.log`.

A separate Chromium trace records one 5,000-node edit after three priming
edits on the same bundle. Its 514.0 ms maximum timer gap covers the initial
205 ms Blockly render frame, 74 ms of SVG pre-paint and an 81 ms capture
frame. Samples in the render frame include connection relocation, viewport
geometry and garbage collection. A later receipt callback takes 193 ms,
with CPU samples in the native parse and byte-budget check. The trace
contains no Lua layout event of 60 ms or more and does not sample the
worst case from the percentile campaign. See `grouped-layout-5000-*.json`
and `grouped-layout-attribution.json` in
`/srv/dev/npcc-l14-chromium-7XBHZ22h`.

### Blockly viewport geometry traversal trial — 2026-12-11

The trial viewport scan uses one row per block for traversal and bounds, with the
bounds map also detecting repeated blocks. Folding children into their
parents avoids a second edge lookup. Geometry, ownership checks, traversal
order and inline visibility decisions still use the same native data.

The trial bundle SHA-256 is
`b2e4891be728c8d40b4f7f7d24be617ec8f79b6c6be02528654eb27b01ebabc3`.
All 131 authoring tests pass with blocking 100% in all four coverage metrics
per file, including the native viewport tests. All eight offline build
checks pass with 100% in all four coverage metrics and two byte-identical
fresh builds. A first offline run could not spawn the build in the sandbox
and remains recorded separately.

The offline Chromium comparison on 5,000 nodes matches all 9,999 blocks,
native geometry, computed SVG visibility, ordered connections, serialization,
canonical JSON, full Lua and highlight markup across all three snapshots:
initial, after alternating native translations and after a root edit.
Median translation time is 29.2 ms before and 25.8 ms after the change,
with p95s of 34.8 and 35.0 ms across 21 samples after three warmups. The
comparison overlaps part of the threshold campaign and establishes geometry
parity. It does not show a reduction in translation p95. See
`viewport-compare.json`, `viewport-authoring-dfs.log`, and
`viewport-offline-retry.log` in
`/srv/dev/npcc-l14-lua-groups-qAsDicUK`.

The trial completes all 72 functional samples and reaches 100% in all four
metrics on the unchanged Chromium driver. Its 250/1,000/5,000-node timer-gap
p95s are 65.1, 107.7 and 1,586.1 ms. The two large tiers fail. The
campaign overlapped part of the component comparison and offline build
checks. These measurements do not isolate the effect of this change.
The trial offered no demonstrated p95 gain and was removed. Its source and
HTML are retained with `viewport-chromium.log`. The current build was
reconstructed byte-identically to the grouped Lua layout build above.

### Save receipts and large JSON publication — 2026-12-11

The session takes the dispatched revision's private view before awaiting a
write. When the codec vouches for that view and the returned current text
matches the entire dispatched string, the receipt uses that admission.
Envelope, identity and next revision are still checked. Changed documents,
changed parser providers and views without codec provenance use the complete
independent receipt reader. Recovery and saved-history authorization continue
to admit their own content. An intervening edit remains unsaved until its own
revision commits.

The JSON textbox compares all text in 32 Ki-unit intervals when replacing an
owned document of at least one Mi-unit with a same-length value. Up to eight
changed ranges replace text through CodeMirror's immutable tree. Replacement
ranges detach their strings from the whole source. Other writes rebuild the
complete document. Both routes reset editor state and undo history, and any
foreign or user-edited document still gets read in full.

Both changes are in HTML SHA-256
`86cf7ecfff3b1f88e28652a1be1511ab9c0daa2d91537a94b3939354db47a66e`.
The 783 project tests pass with blocking per-file 100% in all four coverage
metrics on 103 files and no skipped coverage. The sandboxed attempt could not
launch the subprocesses used for LuaJ and CLI tests. The same suite passes
outside that sandbox using the installed libraries. Three offline Chromium
JSON scenarios and eight offline build checks also pass with blocking 100%
on their respective scopes. The initial new JSON browser case evaluated an
element getter in the wrong Playwright realm. Its corrected oracle compares
the complete text in the page realm and exercises editing and undo across a
surrogate pair split by a replacement boundary.

A separate Node comparison runs 24 same-length publications on a complete
32,016,567-unit captured document. The observed CodeMirror construction p95
is 158.3 ms for full construction and 53.9 ms with exact range reuse and
the bounded replacement-string copy. Both produce the exact complete text
every time. A separate local receipt probe uses the same complete project,
checks nine matching write
acknowledgements and fully parses each independently for comparison. Median
end-to-end acknowledgement with a copied returned string is 91.9 ms and the
independent receipt read takes 685.0 ms median. These are component timings.

The receipt-only build SHA-256
`3b2273b076ab2eab1fbcc2baf9dce5da5be1799186eff5483d67e804d4e9fdd5`
passes all three real Chromium recovery scenarios with blocking 100% in
all four metrics on the driver. This includes two undos, two redos and
exact reload of the durable split checkpoint at 5,000 nodes, plus
competing tabs and a separate browser restart. See `browser-recovery.log`.
The same three scenarios pass on the combined build with the same per-file
coverage. See `recovery-combined.log`.
The receipt-only responsiveness campaign completes 72 functional samples
with blocking 100% driver coverage. Timer-gap p95 is 37.0, 147.7 and
854.6 ms at 250, 1,000 and 5,000 nodes. The two large tiers fail. Other
qualification work overlapped this run, and the isolated receipt result
does not establish an editor-wide latency gain. See `chromium.log`.

The combined build's post-change trace records one 5,000-node edit after
three priming edits. An actual browser save response no longer enters the
receipt JSON parser in this trace. The longest gap is 1,715.8 ms and overlaps
a 1,678.3 ms major collection. Within that collection the V8 embedder
tracing epilogue takes about 1,551 ms. A later Blockly serialization guard
with nested collection takes 537 ms. Candidate JSON admission and the
independent storage-write admission still appear in the trace. The first
JSON publication after priming takes 179 ms and samples full construction,
consistent with the edit changing the length of the document. These nested
durations are not additive. Qualification sessions overlapped this trace.
See `combined-5000-*.json` and `combined-attribution.json`.

The combined build completes all 72 functional samples in the frozen
Chromium responsiveness gate, with 100% in all four driver coverage
metrics and zero skipped coverage. The overall exit status is 1. This
campaign overlaps the receipt-only campaign and the browser recovery
suite. See `chromium-combined.log`.

| Balanced graph nodes | Timer-gap p95 | 100 ms gate |
| ---: | ---: | --- |
| 250 | 59.7 ms | Pass |
| 1,000 | 170.1 ms | Fail |
| 5,000 | 2,062.9 ms | Fail |

The standard release qualification now runs this same blocking command
after the functional browser suite. The 35 documentation tests pass with
blocking 100% in all four metrics, including the sequential release command
check and compilation of the ten documented examples under installed LuaJ.
See `docs.log`.

Evidence: `/srv/dev/npcc-l14-save-receipt-QpzpF2Em`, including
`projects-host.log`, `json-browser-verified.log`, `offline.log`,
`receipt-component.json` and `codemirror-chunks-detached.json`.

### Chromium editing check — 2026-12-12

The project owner withdrew the 100 ms Chromium input target. Earlier timing
verdicts in this report apply to the historical acceptance rule in effect
when those runs were recorded.

`npm run test:performance:chromium` still runs after the browser suite in
`npm run test:qualification`. It performs the same three warmup and 21 measured
edits per tier with exact project, original input, Blockly block count and
Lua assertions. The command records the p95 and validates timer observations.
Functional assertions, driver coverage and test timeouts determine its exit
status. Other L14 criteria and resource budgets remain in force.

On HTML SHA-256
`86cf7ecfff3b1f88e28652a1be1511ab9c0daa2d91537a94b3939354db47a66e`,
all 72 edits pass in Chromium 153.0.8010.12. Timer-gap p95 is 32.5 ms at
250 nodes, 79.1 ms at 1,000 and 500.1 ms at 5,000. The command exits zero
with blocking 100% in all four driver coverage metrics and zero skips.
The performance helper and documentation suites also reach 100% per file.
See `chromium.log`, `performance-unit.log` and `docs.log` in
`/srv/dev/npcc-chromium-measurements-pWBQkNsC`.

The local development distribution with the source-based installation and
script rollback notes was packed twice with identical output, SHA-256
`6d78da2e1f493b377cb120a82c06a67c0761c2f20eeaf2b239a88d2f7ed7ba22`.
It contains 293 regular files and retains version `2.0.0`. The extracted
browser passes both offline modes, and the extracted CLI validates and
emits the same three source-mapped scripts as the previous development
archive. Installed LuaJ compiles all three. No version-3 artifact or native
rollback receipt is claimed. See `offline-final.log` and
`package-final-scripts.json` in `/srv/dev/npcc-chromium-measurements-pWBQkNsC`.

## Reproducible scale and package checks — 2026-12-12

Development observations on the Update3.0.0 worktree based on
`762a0a813ffc6f1ef2c030a27fd14512ee0d9efa`. Node 20.20.2, eight reported
Haswell CPUs, Linux 6.17.0-41-generic, Temurin 21.0.12.1, StarMade
0.304.7#20260628_193755 and the installed LuaJ JSE. The kernel differs
from the historical reference. Browser and JVM work overlapped on this host.
Use these results for functional and budget checks only. They do not measure
an improvement against the October host.

- `npm run test:performance:core` runs each topology in 21 fresh processes.
  The first process also performs three warmups and 21 measured repetitions.
  The compilation timer includes Lua and map hashing. The import timer includes
  counting the serialized blocks. Both paths check complete results, including
  diagnostics, exact node coverage, counts and deterministic hashes. Maximum
  RSS covers the whole child. No failed samples are discarded.
- `npm run test:performance:native` runs 21 fresh JVMs per graph with a
  512 MiB heap and the same repetition schedule. Each pair constructs the
  actual LuaJ dialogue directly and then loads the staged file through
  `DialogSystem.load`. The latter runs after the direct call, even on the first
  pair. Its figures are first/repeated loads, not independent cold starts.
  Machine attachment is timed separately. The installed AI receives a test
  entity in an isolated directory. No world or game server is involved.
- Each open checks the root, all authored messages, durations, labels, hook
  outcomes, destinations, absence of extra authored routes and native state
  ownership. Weak references must survive collection while owned and clear
  after release. These samples cover dialogue objects, states, handlers,
  hooks and functions. They do not measure every table, the full heap or
  live-world unloads. The separate table observations above still apply.
  Negative controls change a route, an answer and a condition result. The
  JaCoCo run is separate from timed JVMs and checks the original project
  fixture, including its nested AI class.

All timing columns below show nearest-rank p95 in milliseconds, first /
repeated. Memory is the highest Node RSS in MiB. Raw samples, p50, p95 and
hashes are retained in the development evidence directory.

| Nodes | Graph | Compile | Strict import | RSS | Native construction | File load |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 250 | balanced | 41.0 / 13.1 | 255.5 / 70.6 | 216.1 | 260.0 / 29.2 | 173.6 / 45.3 |
| 250 | chain | 45.3 / 18.3 | 222.9 / 98.6 | 212.6 | 255.7 / 28.1 | 181.7 / 37.9 |
| 250 | shared | 48.6 / 20.3 | 232.7 / 110.8 | 188.2 | 205.0 / 34.7 | 164.7 / 79.6 |
| 250 | conditions | 53.2 / 20.7 | 252.2 / 102.1 | 217.1 | 171.5 / 34.1 | 117.2 / 51.3 |
| 1000 | balanced | 190.1 / 66.4 | 816.0 / 274.5 | 257.9 | 321.9 / 52.6 | 167.7 / 63.5 |
| 1000 | chain | 142.1 / 95.2 | 606.1 / 359.8 | 282.3 | 301.4 / 64.8 | 204.0 / 109.9 |
| 1000 | shared | 221.3 / 47.2 | 819.7 / 328.9 | 266.7 | 286.4 / 86.3 | 215.3 / 100.3 |
| 1000 | conditions | 402.3 / 145.3 | 1646.7 / 915.2 | 284.8 | 335.1 / 64.4 | 238.2 / 80.2 |
| 5000 | balanced | 641.8 / 1049.7 | 2865.4 / 3475.5 | 494.1 | 1007.7 / 181.9 | 646.7 / 235.6 |
| 5000 | chain | 404.3 / 270.7 | 2132.1 / 2674.7 | 529.2 | 881.7 / 162.1 | 844.7 / 238.5 |
| 5000 | shared | 753.8 / 287.0 | 3127.1 / 1822.1 | 563.1 | 1139.2 / 196.3 | 1254.2 / 328.3 |
| 5000 | conditions | 610.5 / 509.6 | 2674.1 / 2135.5 | 567.6 | 1027.5 / 215.8 | 862.4 / 308.6 |

All 12 pairs pass the frozen compilation, import, native construction and
memory budgets on this host. The 252 fresh Node processes and 252 timed JVMs
cover 540 direct constructions and 540 staged loads. Every Lua digest matches
the corresponding October original-heap file. Measurements ran in isolated
copies while the CLI and package documentation were being completed.
Only the CLI, deployment report and version comment in the API entry point
differ in the application source manifest. None is imported by either probe.

The two core test files reach 88/88 lines and 17/17 branches. The native
driver reaches 139/139 and 32/32. The Java fixture reaches 105/105 and
32/32. All use blocking per-file checks. The unchanged script comparison
and percentile recomputation are in `combined.json`, SHA-256
`56b8131566f3f8d4ce6e48b76494350174edee2bfc4d109428baa582965dc9d7`.
The raw logs are `core-host.log` and `scale2.log` in the same evidence directory.

### Development archive and contracts

`npm run test:distribution` passes with complete driver coverage. Two local
archives and a third retained copy match. The 293 regular files of
`starmade-npccreator-3.0.0-dev.0.tgz` have archive SHA-256
`c4542bea8b89f1a85fc45fe1cbf539291973797793a42806acd1fcb37a69b4e2`.
The extracted editor passes with Workers and persistence enabled and with
both unavailable. The extracted CLI verifies an offline three-script
comparison and refuses an existing output. The 47 targeted CLI and
documentation checks cover all 639 lines and 210 branches of five files.
The package includes neither native test fixtures nor Java artifacts.

The original working-tree build directory contained two obsolete
`ProjectJsonWriting` outputs. They were set aside before the build. The new
archive check derives JavaScript and declaration paths from current sources.
The original development audit reported nine vulnerabilities. The refreshed
development lock passed `npm audit --audit-level=low` with zero findings
on this date. Both SDK checks pass using the documented JRE 21 library
path. The contract check covers 105 blocks, six Java anchors and the complete
Bash runner (159 executable lines, 172 physical lines and 28 branches).

The first integrated attempt stopped at browser recovery during parallel
execution. The original 60-second wait for the first 5,000-node checkpoint
expired. The suite now runs test files sequentially with unchanged assertions
and timeouts. The underlying cause of that timeout was not isolated.

The sequential rerun passes 43/43 scenarios, with 48 exact capture Worker
comparisons. The 5,000-node recovery case takes 316.56 seconds end to end
and confirms the exact persisted project after two undos, two redos and
reload. All 12 browser drivers reach 2,409/2,409 lines and 344/344 branches.
Across the separate development runs, coverage reports account for each
of the 176 changed JS/TS files at 100% lines and branches. The fixture
report above is separate. This does not certify the entire application,
generated Lua coverage, an individual integrated revision or live gameplay.

Local evidence directory: `/srv/dev/npcc-g5-xL2KT1Xg`. See
`browser-serial.log`, `contracts2.log`, `interop.log`, `plan-expanded.log`,
`verify-dist.log`, `coverage-paths.json` and `archive/distribution-manifest.json`.
The original failed run is retained as `updated.log`. The external connector
remains deferred. The full qualification command, live acceptance and
independent review are separate release requirements.

## Selection in large dialogue graphs — 2026-12-12

The baseline is the checked-in offline editor at `8f332c6`. The updated
bundle SHA-256 is
`9d5ae0eaa665ebe8f1301676400aa49d01704b23e59e4f2842379e0301e6f756`.
Both open the complete balanced workspace from
`test/performance/corpus.mjs` with 5,000 nodes and 9,999 Blockly blocks.

The editor indexes the first binding in the active dialogue, ordered
incoming and outgoing references, and service nodes during each complete
index build. The extra storage is linear in records and references. Each
reference query copies just the two matching lists. Shared targets still
require one update per visible occurrence. Small dialogues keep their
existing focus and row replacement behavior. Starting at 64 nodes, the
editor updates the old and new selections in the published panels, checks
the current project, dialogue, operation, locale, filters and observed DOM
changes, and retains full reconciliation as a fallback. Pointer restoration
invalidates viewport clipping before native geometry reads.

### Ordered reference lookup

Node 20.20.2, balanced graph, times in microseconds per lookup. Each row
reports the median of seven rounds after two warmup rounds. Both methods
used the same complete index. Construction and rendering are outside this
measurement.

| Nodes | References | Two array scans | Indexed copies | Ratio |
| ---: | ---: | ---: | ---: | ---: |
| 250 | 1,499 | 27.70 | 0.114 | 243× |
| 1,000 | 5,999 | 89.08 | 0.196 | 454× |
| 5,000 | 29,999 | 757.56 | 0.658 | 1,151× |

To reproduce, use `node --import tsx/esm` with the project factory and
targets from `test/authoring-read.test.ts`, the balanced corpus and IDs
`owned-view-1` onward. Visit node IDs in semantic order with index
`(i * 337) % size`. Time one full pass with both `index.references.filter`
calls (target ID then source ID), then 50 passes with
`authoringReferences(index, id)`. Sum both array lengths per call and
check equal totals per pass. Divide each elapsed time by its call count.
The test also checks ordering, defensive array copies and binding identity
for synchronous and paced indexes on a shared graph.

### Chromium selection

Playwright Chromium ran offline at 1600 × 1000. Each build started in a
fresh browser. After import the driver waited for all graph rows, clean
project state and idle preview, then allowed 1.4 seconds to settle. It
selected 15 different nodes, in order `(i * 337 + 78) % 5000`, checking
the returned result, current entity and pressed buttons in both panels.
The table reports the median of the final 13 selections. The second clock
ends at the second requestAnimationFrame callback after the selection
promise resolves. This includes scheduling and an opportunity to paint.
It does not measure physical input or display hardware.

| Measurement | 8f332c6 | Updated | Ratio |
| --- | ---: | ---: | ---: |
| Selection promise | 533.6 ms | 1.2 ms | 445× |
| Selection through two animation frames | 836.7 ms | 82.3 ms | 10.2× |
| Initial import, one observation per build | 29.353 s | 29.626 s | 0.99× |

Before adding layout containment to the scrolling explorer, the two-frame
median was 127.3 ms. An isolated CSS comparison in the same loaded page
preserved the bounds of all three columns, the Blockly host and its SVG.
Initial import remains expensive. The results are local observations
subject to host load, with no demonstrated speedup for opening the project.

Run `node --test test/browser/authoring.qualification.mjs` after
`npm run build` for the automated 1,000-node regression. It checks every
published explorer and graph button after each selection and verifies a
subsequent edit. Its reported elapsed time also includes Playwright calls.
The blocking authoring gate is `npm run test:coverage:authoring`.
Local measurement scripts and logs are in `/srv/dev/npcc-speed-jzyeHKP3`
(`pair.mjs`, `paired.log`, `editor.log`, `styles.log`, `bench.mjs`,
`newbench.log`). Use the first run in `paired.log` for the baseline and
`editor.log` for the final build.

## Opening large workspaces — 2026-12-12

The browser now passes the privately admitted, deep-frozen project from
file selection or migration into session construction. Reuse requires
the same codec-owned object, the original or canonical bytes and compatible
host providers. A clone, changed file or unrecognized object goes through
complete admission. Projection still checks the returned workspace against
the business graph and every relevant block binding. The session still
checks the stored revision before activation.

The migration Worker can return the exact JSON it has already serialized
and checked for English output. Localized and opaque imports still encode
their own complete document. Capture sends the serialized edit directly
to the host for admission. Object consumers still receive detached data.
The generic JSON walker checks individual descriptors without allocating
a second descriptor map for each object. Tests cover hidden accessors,
disappearing keys, changed providers and forged reads.

### Method

Compare the offline editor at `134eb76` with bundle SHA-256
`5078f20320f10fb51b5d04be5b9fd059cb77523a98c397c1afa56aff831da296`.
Use a fresh offline headless Chromium process at 1600 × 1000 per run.
After the initial project is saved and its preview is idle, import
`JSON.stringify(performanceWorkspace(5000))` as `large.json` through
`#projectFile`. Time from preparing the upload to the first observation
of 5,000 project nodes, 5,000 graph rows, no unsaved work and idle preview.
The subsequent geometry and output checks are outside the timed interval.

The independent Worker check uses fixed allocation prefixes. Both revisions
produced identical migration and capture bytes on the balanced fixture.

| Operation | JSON length | SHA-256 |
| --- | ---: | --- |
| Migration | 27,199,581 | `96db86b7c09a2fa84eee9888bb4eba1ccfc956f500624bcf7f15b2ad34cfd4d1` |
| Capture | 30,036,446 | `97ef70b76778cdf03b7e7327e0b57de24594ccf254c8a7a3ab254fde533f8400` |

### Regression checks

The blocking project suite passed 803 cases across 105 measured files,
with 19,977 covered lines and 8,668 covered branches. Both Chromium
drivers passed 15 scenarios with 695 covered lines and 123 covered
branches. These include Worker and fallback migration, recovery after a
renderer crash, stale tabs, storage denial and complete backups. Each
measured file reached 100% in all four c8 metrics. The offline build and
distribution suites also passed all eight and two cases respectively.

The measurement scripts, hashes and logs are under
`/srv/dev/npcc-speed-jzyeHKP3`. See `compare.mjs`, `paired-open.sh`,
`opening-pairs.log`, `worker.mjs`, `work.log`, `worker3.log`,
`projects2.log` and `opening-validation.log`.

### Paired results

| Offline build | Pair 1 | Pair 2 | Pair 3 | Median |
| --- | ---: | ---: | ---: | ---: |
| 134eb76 | 27.455 s | 27.496 s | 28.698 s | 27.496 s |
| Updated | 22.371 s | 22.251 s | 23.830 s | 22.371 s |

Run order was baseline first in pairs 1 and 3, updated first in pair 2.
Median time fell by 5.125 seconds (18.6%). All six imports retained the
same source, 5,000 nodes, 4,999 choices, 9,999 texts and 9,999 physical
blocks. Each live workspace matched the saved presentation and each JSON
control matched the complete session export. Block geometry and field
measurements had identical hashes across all runs. So did the 1,402,817
characters of generated Lua. Three pairs characterize this local workload
only. Native rendering and panel publication remain substantial costs.

## Node 24 and SDK compatibility — 2026-12-15

Local checks used Node 24.24.0, npm 11.21.3, StarMade-Decoder 2.5.2,
StarMade-3D 1.4.2, Three.js 0.164.1 and the sibling StarMade-DB 2.5.2
build. The installed files came from StarMade 0.305.11#20261012_094029.
The SDKs are development dependencies or local test inputs.

After `npm ci` and `npm run build`, these c8 checks reached 100% lines
and branches per file with `--per-file --100`.

| npm script | Verified result |
| --- | --- |
| `test:profile:geometry` | Negative coordinates, adjacent segments and separate entity grids agree after adding 16 to each centred inspection axis. |
| `test:profile:decoder` | Isanth Type-PNR-25-B matches 3D by local position, type and activation bit. Directory and archive exports agree. Both profile tools are covered. |
| `test:catalog:decoder` | 1,515 installed definitions checked against Decoder, including recipe inputs and physical metadata. |
| `test:sdk-interop` | 1,515 populated and 137 removed IDs. Scalar and batched HSQLDB reads agree after LuaJ writes and rollback. Use the driver and JVM paths in the README. |
| `test:distribution` | Two matching archives and an isolated CLI run. |
| `test:coverage:offline-build` | Rebuilt offline assets match the tracked files. |

The documentation suite passed all 37 tests with 100% lines and branches
in its test file. The Chromium workspace layout and reload check passed.
These checks cover the toolchain migration. The [follow-up qualification](QUALIFICATION_030511.md) records the full
automated gate set and campaign replay on 0.305.11.
