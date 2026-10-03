# Shared-foundation qualification checkpoint — 2026-10-03

L07/L08 integrated qualification and independent review receipts. The L09 D/L10
integrated qualification is described below. L11's development/native-representative
scope is qualified by the latest receipt; L12–L16 remain open. This is not feature-release,
live-game or deployment acceptance.
The corrective `v2.0.0` release and hosted preview are unchanged. User decisions
override the historical plan: principal-developer integration, HSQLDB only,
no external Java source distribution, coherent whole-world restores.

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
