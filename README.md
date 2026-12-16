# <img src="ui/npccreator.svg" width="490" alt="StarMade NPC Creator">

> Visual Lua dialog builder for StarMade NPC scripts.

## Install 3.0.1

Download the [offline editor and checksums](https://github.com/blackcancer/StarMade-NPCCreator/releases/tag/v3.0.1)
and open `ui/index.html` after extraction. Keep the assets folder beside it.
For the TypeScript API and command line, choose one registry.

```sh
# npmjs
npm install starmade-npccreator@3.0.1
# GitHub Packages with an authenticated @blackcancer scope
npm install @blackcancer/starmade-npccreator@3.0.1 --@blackcancer:registry=https://npm.pkg.github.com
```

See the [StarMade 0.305.11 qualification report](docs/QUALIFICATION_030511.md) for tested routes and limits.

Both packages provide `npx starmade-npc --help`. Use the installed package name
in imports. StarMade game files are not included. Back up the entire world
before upgrading scripts. Use [the offline guide](docs/OFFLINE_DISTRIBUTION.md) to verify a
package, compare scripts and review world migration requirements.
The source checkout includes a [three-NPC delivery campaign](examples/projects/delivery.json)
and [migration examples with replay instructions](docs/RELEASE_3.0.0.md).

A dual-interface toolkit for creating NPC dialog trees in StarMade:

- **Visual editor** — drag-and-drop Blockly workspace → live Lua output
- **TypeScript API** — fluent programmatic builder for scripts and tooling

The project JSON textbox uses locally bundled CodeMirror (with native textarea
fallback on unsupported hosts). Its complete editing document remains readable
and exportable even when only the viewport is drawn. Unapplied drafts, full
project admission and live ownership checks are unchanged; no CDN or Java source
is required. Whole-editor L14 responsiveness is still under qualification.

Current L14 work keeps complete project data, Lua, highlighting and native
Blockly geometry. Owned capture/preview/storage Workers have checked fallbacks;
stale revisions, cached-page suspension and terminal disposal withdraw old
publication authority. A lost storage-mutation reply is never automatically
replayed. Browser storage is IndexedDB; game quest storage remains HSQLDB.

Run `npm run build-ui` followed by `npm run test:performance:chromium` to
verify complete editing and record measured latency on the balanced 250-,
1,000- and 5,000-node projects. See [L14 measurements](docs/PERFORMANCE.md#chromium-editing-check--2026-12-12).

Run `npm run test:performance:core` to qualify compilation, strict import
and peak memory across twelve workloads. This benchmark uses a 4 MiB V8
semi-space on Node 24. The editor and CLI keep their default heap settings.
On the StarMade qualification host,
`npm run test:performance:native` checks the same graphs in LuaJ, including
the native file loader, graph attachment, routes and retired object references.
The shipped CLI and browser require no game libraries or Java source.

After `npm run build`, use `npm run test:distribution` to compare two local
archives and verify the extracted command line. To review a change before
installing it, use the same dialogue, locale and SQL options for both commands.

```sh
node dist/cli/main.js project-pack current.json --dialogue dialogue-recruiter --out scripts.json
node dist/cli/main.js project-plan current.json --dialogue dialogue-recruiter --previous prior.json --out review.json
```

Large browser checkpoints use separate IndexedDB entries and keep their
twenty-revision history. See [browser database upgrade and rollback](docs/OFFLINE_DISTRIBUTION.md#restore-boundaries).

For the optional `test:sdk-interop` check, build the sibling StarMade-DB
checkout and its JDBC bridge. With StarMade-DB 2.5.2 use Node 24.15 or
later in the 24.x line. The check compares the installed block catalogue
and reads a disposable HSQLDB database. On the local qualification host run

```sh
HSQLDB_JAR=/srv/StarMade/lib/hsqldb.jar \
LD_LIBRARY_PATH=/opt/starmade-java/jre21/lib/server:/opt/starmade-java/jre21/lib \
npm run test:sdk-interop
```

Complete creation, authoring and translation panels prepare cooperatively before
fresh guarded publication. Private row descriptors retain every DOM dependency;
their owned keys/stamps are computed once, without exposing the plan to builders.
Actual DOM ownership, duplicate occurrences, detachment and foreign rows are
still checked at commit. The inspector now refreshes changed reference labels
without serializing unrelated references. Full business guards, focused unapplied
controls, exact Unicode/byte admission and native parser safety remain unchanged.
Native offscreen SVG paint retains every field, connection and coordinate.
Small Lua edits reuse unchanged highlighted nodes; foreign edits retire the cache.

The raw codec now reuses its own fully admitted, canonicalized and verified
deep-frozen draft read only for the exact original/canonical text and actual
owned model. Foreign DTOs, changed providers/bytes, negative zero and incomplete
freezing decline reuse. Custom loaders and every full live UI guard remain intact.

The same private codec-owned read now reaches complete selected-dialogue
diagnostics and the authoring index; only newly derived diagnostics need another
freeze walk. Actual JSON parser, UTF-8 and canonical-prefix invocations are pinned.
A replaced reflection port cannot fabricate a native parse tree, freeze caller
data or mint new read provenance. Mutable reads and recovery still receive
complete independent admission. Save acknowledgements validate the envelope,
revision and full content. Re-parsing is avoided when the returned content
equals the dispatched, fully admitted revision.

The current scoped correctness checkpoint passes all eleven controls on one
559-file source cohort, including 2,268 runtime and 761 project assertions.
All seven required scopes reach per-file 100% lines, branches, functions and
statements, with zero skips and unchanged blocking thresholds. Earlier failures
remain preserved, not counted as passing results. Complete native comparisons at
all three tiers, strict saves/history/navigation and eight actual interaction
stages match. Counts overlap; this is not whole-release qualification.

The three advanced examples retain their original native workspace, business
data and byte-identical Lua through the explicit compatibility button. Their
custom Lua predicates remain outside the typed project model and simulator;
`PROJECT_OPAQUE_SEMANTICS` now reports that boundary without a misleading
uncaptured-workspace error. Only the selected normalized presentation cache
changes; original sources and existing block identities remain intact.

The historical 5,000-node comparison measured a 497.0 ms pause in a single
edit. L14 benchmarking, L15-A final packaging/version/security and L16
same-revision qualification remain open. The optional connector is deferred.
The current twelve-graph native matrix additionally passes construction/FSM,
maximum-table isolated HSQLDB compatibility and sampled collection after twenty
retired opens with an active/released control. This is not independent hook/table
or whole-heap retention, live-world execution or responsiveness acceptance.
Detailed measurements, rejected trials and source-bound receipts are in
[the performance evidence](docs/PERFORMANCE.md#codec-owned-dialogue-derivation-and-pinned-json-invocation--2026-10-09).

## Historical development checkpoint — 2026-10-08

`Update3.0.0` includes the integrated L12 services/catalogue/localization work and
L13 bounded typed waits across project data, fluent API, Blockly, strict imports,
source maps and the deterministic simulator. `native-conversation/v1` uses the
existing game libraries, not distributed Java sources or a new background bridge.
Legacy generic waits remain blocked; unsupported durable/world-event schedules
are not advertised as native features.

Actual disposable-server logs now qualify close, disconnect, recoverable unload,
combat death, permanent disappearance, fresh reopen replacement, a zero-gravity
movement/arrival/door graph with missing-effect controls, sampled object collection
and one native save/restart. The old pending generation does not resume after
restart; a fresh generation completes normally. Ground walking, grouped doors,
global heap budgets, partial-world restores and crash atomicity are not inferred
from these recipes. See [the bounded sequence contract](docs/SEQUENCES.md) and
[native evidence boundaries](docs/LIVE_AUTOMATION.md).

The post-review application gate passes 1,894 tests/221 files at 100% lines and
branches per file; projects, simulation, offline browser and installed Java 21
sequence/service gates also pass. All twenty package gates now have successful
terminal results across scoped campaigns, including 279 native runtime cases;
independent review accepts the documented L13 development scope. See the
[final development receipt](docs/SHARED_CORE_QUALIFICATION.md#l13-final-development-receipt--2026-10-07).
This is not a single-command or whole-release qualification claim. L14 performance, mandatory L15-A
offline distribution and L16 final native qualification remain open. This current
checkpoint supersedes older incremental statuses below, not their evidence scope.
Package version, `main`, hosted preview and release publication are unchanged.

Large local project opens now create their session directly from complete fresh
paced raw-text admission. Checked recovery uses the same invocation's canonical
snapshot, avoiding redundant synchronous DTO traversal. Public mutable edits,
CAS, independent saved receipts and live service/migration checks remain required.
This mechanism is not a claim that L14's performance budgets pass.

Complete JSON and schema inspection now uses invocation-owned parallel stacks
instead of allocating a wrapper for every visited value. Schema diagnostics use
one callback per invocation. Descriptor safety, all limits, diagnostic/refusal
order and every paced visit remain intact; no new admission cache is introduced.
Measured effects and qualification limits are recorded in
[the performance contract](docs/PERFORMANCE.md).

Initial Blockly documents larger than 64 KiB now migrate in an owned headless
Worker, with the same full local fallback when unavailable. Returned raw text
still receives normal host admission and checked projection before replacement.
Newer imports, edits and retirement cancel obsolete jobs; the editor generation
and actual workspace/JSON controls remain live guards. Large JSON selection is
also cooperative. This does not qualify whole-import responsiveness or release
budgets; complete measurements remain in the performance contract.

Large saved presentations now receive complete off-thread recapture verification
when opening, selecting a dialogue or restoring undo/redo. The host snapshots
before awaiting, admits the returned project and compares all business semantics
and block addresses; a Worker reply is not a validation or edit permission.
Ordinary reconstruction/refusals and the native staged replacement stay intact.
Generation, actual workspace/JSON and retirement guards prevent late publication.
This moves verification work, not the remaining native SVG load, off the UI thread.

Canonical immutable checkpoint preparation is now reserved for startup. Ordinary
storage/history/save receipts still receive full independent admission, but do
not format or freeze an unused session snapshot. Exact envelope ownership and
revision/generation guards are unchanged.

L14's [working performance contract](docs/PERFORMANCE.md) now records fixed
workloads, frozen budgets, before measurements and an integrated bounded compiler/
strict-import foundation. Complete 250/1,000/5,000-node graphs construct and attach
to the installed native FSM in isolated tests; shared displays, quest-status menus
and paid confirmations retain their identities through actual Blockly/project
round trips. The preceding foundation passed 1,946 runtime and 560 project tests
with 100% lines and branches per file. Immutable Worker previews, semantic edit
coalescing, revision cancellation, exact-snapshot caching and a checked file-open
fallback are now integrated. The new runtime/project/browser gates pass
1,963/573/25 tests at 100% per file on the preceding Worker checkpoint.
Typed SQL read batching is now integrated with real HSQLDB before/after
observations: module initialization uses 13/9 connections cold/warm instead of
29/25. Memory/transaction call counts stay unchanged; warm memory p95 increases
in this run. Its 49-test boundary campaign preserves all fixed compiler-byte/
source-map oracles. The final SQL-profile candidate passes 1,971 runtime,
573 project and 25 browser-driver tests with all four coverage metrics at 100%
per file and blocking thresholds. Native counter-tests also verify that custom
callbacks cannot replace the 87 protected private runtime locals and silently
discard writes. Whole-lot performance acceptance remains required; these results
are not a performance or release PASS.

Session reads and graph consumers now use scoped owned snapshots/indexes;
imports, updates and recovery keep their admission checks. Single-sample browser
diagnostics improve the 250/1,000-node cases, but the 5,000-node observation still
times out and main-thread responsiveness remains unqualified. See the
[evidence and remaining bottleneck](docs/PERFORMANCE.md#owned-read-snapshots-and-invocation-indexes--2026-10-08).

Full workspace capture now runs in a second owned Worker, retaining complete
project admission, stable identity/service guards, six-locale labels and checked
local fallbacks. Preview waits for admission; manual exports stay synchronous.
Unchanged autosave receipts no longer rebuild every business panel. Exact real
Worker comparisons cover all twelve fixed graphs and every shipped example in
six locales; this does not qualify the frozen main-thread/performance budgets.
The integrated capture candidate passes 1,992 runtime, 589 project and 27
browser-driver tests at 100% for all four metrics per file with blocking thresholds;
authoring/simulation, four installed native simulation differentials, build and
documentation also pass. Single-sample total edit latency still regresses, and the
5,000-node rendered import observer still times out; L14 remains open.
See [capture boundaries](docs/PERFORMANCE.md#full-asynchronous-capture-and-panel-refresh--2026-10-08).

Business panels now reuse one private exact-byte draft admission result and
compact session-local CAS tokens, while returning detached snapshots and checking
the actual live workspace and unapplied JSON base on every read. Text form/report
refresh shares one guarded snapshot; navigation focus uses local first-occurrence
render maps. Opaque immutable tokens cannot collide across independent editors
of the same project. Projects/authoring gates pass 597/74 tests at 100% for all four metrics
per file; 27 browser recipes and the build also pass. Single-sample 250/1,000-node
edit timings improved in that comparison and the 5,000-node import observer
timed out. This is a scoped view candidate, not a replay of
all runtime/native/release gates or performance acceptance. See
[business view boundaries](docs/PERFORMANCE.md#private-business-views-and-bounded-focus-restoration--2026-10-08).

The next session/render batch reuses only privately admitted candidates at commit,
after complete new admission and normal service/history checks. Public snapshots
remain detached. Explorer/graph rows now retain unchanged complete descriptors,
including ordered duplicate occurrences, without caching business permissions or
truncating the graph. Projects/authoring gates pass 598/79 tests at 100% per file
for all four metrics with blocking thresholds; build and 27 browser recipes also
pass. Sampled edit/admission costs decline but import times increase and the
5,000-node observer still expires. Whole L14 acceptance remains open.
See [session/render boundaries](docs/PERFORMANCE.md#private-session-admission-and-owned-row-updates--2026-10-08).

The current validation/layout batch keeps complete safety/shape admission while
reusing private stateless patterns, inspecting descriptor maps once and avoiding
UTF-8 byte-array allocations when exact UTF-16 bounds already prove the decision.
Panel positions are read before row mutation and restored after the full render.
The single 1,000-node import/edit sample declines to 4,975/3,542 ms, but the primary
5,000-node observer still times out. A targeted complete replay succeeds near
30 seconds with long main-thread pauses; it does not replace that failure or
qualify frozen percentile/resource budgets. Integrated runtime/project/authoring
gates pass 2,012/602/80 tests at 100% for all four metrics per file, with blocking
thresholds and empty exclusions; the build and 27 browser recipes also pass.
Browser coverage is of the Node drivers, not bundle/native coverage by inference.
This is not whole-L14, native-release or offline-package acceptance.
See [validation/layout evidence](docs/PERFORMANCE.md#json-validation-and-grouped-panel-layout--2026-10-08).

Read-only consumers now borrow deeply immutable session/business snapshots tied
to exact admitted bytes. Mutable public copies, actual workspace/JSON-base guards
and normal mutation admission remain intact; older hosts retain live detached
reads. Runtime/projects/authoring/simulation pass 2,019/609/80/75 tests at 100%
for all four metrics per file; the build and 27 browser recipes also pass. Browser
coverage is of the Node drivers, not bundle/native coverage by inference.
The unchanged primary diagnostic now completes all three tiers,
including all 5,000 nodes / 9,999 blocks: 27,635 ms import and 26,234 ms edit in
one profiled sample. Main-thread pauses remain several seconds; no repeatability,
frozen-budget, offline or release acceptance follows from this result.
See [immutable read views](docs/PERFORMANCE.md#deeply-immutable-session-and-business-read-views--2026-10-08).

The next admission batch retains only the normally checked private candidate
after adoption and scans ambiguous all-ASCII strings without allocating UTF-8
buffers. Identical bytes retain read identity but never stale edit authority.
The final single-sample 5,000-node import/edit declines to 24,252/21,601 ms;
1,000-node timings regress slightly, and responsiveness remains unqualified.
Integrated runtime/projects/authoring/simulation pass 2,020/610/80/75 tests at
100% for all four metrics per file; the build and 27 browser recipes also pass.
Browser coverage is of the Node drivers, not native/bundle coverage by inference.
This is not frozen-budget, offline or release acceptance. See
[adoption/ASCII evidence](docs/PERFORMANCE.md#private-adoption-and-exact-ascii-byte-decisions--2026-10-08).

The SVG editor also skips native neighbour searches only when its live workspace
has one connected tree, so no different root can be displaced. Native scheduling
and multi-root bumps remain unchanged; unknown Blockly versions/custom methods
keep their native path. This private hook is pinned to Blockly 10.4.3, not a
general replacement of its collision algorithm. See
[single-tree bump policy](docs/PERFORMANCE.md#native-svg-single-tree-bump-policy--2026-10-08).
The guarded final sample completes 5,000 nodes / 9,999 blocks at 23,003 ms import
and 17,312 ms edit; the small-tier import regresses slightly. Main-thread pauses,
percentile/resource budgets and release qualification remain open.

JSON text decoding now has a private native-origin structural walk. It checks
finite numbers, dangerous keys, object/depth limits and exact compact byte size;
the original transport limit and fresh shape/semantic admission remain in place.
Replaced parser/descriptor primitives keep full inspection and host-failure
propagation. Mutable DTOs never receive this shortcut. See
[native-origin decoding](docs/PERFORMANCE.md#native-origin-json-decoding--2026-10-08).
The same complete 5,000-node observer records 21,876 ms import / 16,240 ms edit
for this sample; several-second pauses still fail responsiveness qualification.

Project control refreshes now preserve unchanged dialogue options and avoid
rewriting identical input, complete project JSON and diagnostic text. Each
refresh compares the actual controls and retains all rows, fresh editability,
unapplied/focused JSON and the full live-workspace guard; previous DOM state is
not an admission cache. This preserves text selection through autosave without
claiming the frozen performance or release budgets are met. See
[project control refreshes](docs/PERFORMANCE.md#actual-project-control-refreshes--2026-10-08).

The browser now paces host capture admission and complete panel rendering across
tasks. It rechecks actual full workspace/owner/generation guards after yielding,
uses an immutable internal capture view and preserves public mutable copies.
Preview completion awaits every authoring, simulation, catalogue and text panel;
cancelled views are rebuilt after BFCache restore even for unchanged projects.
Save readiness includes complete panel/preview publication when reopening known
saved projects, and dirty edits disable simulation execution immediately without
discarding its fixture or report.
No rows, panels or admission checks are omitted. Frozen performance/resource
budgets remain unqualified. See
[complete paced publication](docs/PERFORMANCE.md#complete-paced-project-publication--2026-10-08).

Captured serialized edits now use a session-owned, fully admitted immutable
candidate with fresh generation/service/scope authorization at commit. Complete
Lua rendering preserves exact unchanged DOM ends instead of replacing the entire
visible code view for a local edit. Neither change qualifies the frozen budgets;
see [staged admission and Lua rendering](docs/PERFORMANCE.md#session-owned-staged-admission-and-stable-lua-dom--2026-10-08).

Large raw-text host admission now shares complete tree/schema/semantic/freeze
walkers with the ordinary paths and yields real browser tasks between work
quanta. Parser-owned data stays private until fully admitted; replaced-parser
DTOs are detached before yielding. Session and capture ownership remain live,
and the entire actual workspace is rechecked before adoption. Small documents
retain their existing pre-await behavior. The measured maximum editing pause
improves in one full-corpus diagnostic, but total duration regresses and frozen
budgets remain unqualified. See [cooperative admission](docs/PERFORMANCE.md#cooperative-private-raw-text-admission--2026-10-08).

The translation panel now reconciles its complete actual option list and attaches
changed rows through one fragment. Unchanged options/input selection survive,
and foreign DOM edits are repaired without trusting a previous render. Browser
checkpoint operations keep one private admitted old-project read. Large input,
record and session receipt checks yield through actual browser tasks outside
transactions. The final strict transaction rechecks every actual envelope and
exact current/history byte before its revision-checked write or selection;
new internally built receipts retain fresh envelope bounds. Every input and
previous record still passes full admission, and reads never become reusable
write permissions. See
[publication and storage work](docs/PERFORMANCE.md#complete-translation-options-and-operation-owned-checkpoint-reads--2026-10-08).

The editor selects the optimized profile consistently for previews, Lua downloads
and native packages. Public API/CLI defaults retain the existing scalar output.
Opt in with `compileDialogue(ir, {}, DIALOGUE_SQL_READ_BATCH_OPTIONS)` or the
fourth argument of `compileProjectDialogue`/`compileProjectPackage`.
CLI `compile`, `project-compile`, `project-plan` and `project-pack` accept `--batch-sql-reads`.
Both profiles use the same world-bound HSQLDB schema and fail-closed data checks;
the option is not business data, a migration or permission to replay effects.

## Hosted development preview

The local `Update3.0.0` editor now includes the L09 A–C authoring work:
typed project search, a read-only dialogue overview linked to Blockly, an
inspector using actual block validators/connections, keyboard navigation and
progressive narrow-screen panels. Generated code/help are collapsed on demand;
blocking model and projection diagnostics stay visible. The **Test** tab now
supports isolated deterministic scenarios, step/play/restart, fault injection,
state/delta inspection, source links and protected fixture save/reload. It never
executes imported Lua/Java or contacts a live server. Integrated L09 D/L10
qualification passes the complete sequential gate and is recorded separately;
this does not change the hosted preview. See the
[simulation controls and evidence boundaries](docs/SIMULATION.md),
[authoring qualification boundary](docs/SHARED_CORE_QUALIFICATION.md#l09-ac-authoring-boundary--2026-10-03)
and [editor controls](docs/GUIDE.md#development-authoring-navigation).

L11's development scope is qualified: the branch contains central campaign rules and dependency
checks, shared compiler declarations, a world-bound HSQLDB/journal adapter and
integration with the existing deterministic simulator. Targeted installed-engine
recipes check multi-NPC handoff, two players, replay and coherent disk reopening.
The native corpus now also exercises all three repeatability policies, per-player
prerequisites, aggregate delivery/held-item thresholds, exact credits, four genuine
thread-contention boundaries and thirteen abrupt JVM exits followed by independent
recovery. Replays reassert complete business state, reputation and native files;
ambiguous effects retain the durable player barrier, never an automatic second
reward. Cooldown tests use an explicitly controlled clock, not the live engine
clock. These bounded recipes do not certify valid creature-position objectives,
live gameplay or complete L11 acceptance. See the separate
[native campaign matrix receipt](docs/SHARED_CORE_QUALIFICATION.md#l11-native-lifecycleobjectivesconcurrencycrash-matrix--2026-10-03).
The development Blockly transition block references central quest/transition IDs;
context-aware workspace edits preserve central definitions and other NPCs,
including saved-view reopening, drafts and undo/redo. The central quest inspector
edits stages, prerequisites, every closed objective kind, rewards and transitions
through the existing recoverable JSON draft, independently of Blockly permission.
It keeps IDs/storage owners locked, exposes nested cross-references and requires
explicit application. Creation controls append NPC definitions and central quests
with explicit unused scopes/keys and preserve the selected dialogue. Searchable
actor-bound transition selectors keep IDs stable; new attached transition blocks
stay disabled until explicitly configured and enabled. Cacheless campaign views
now reconstruct both root transitions and choice attachments against the complete
project, with full Lua fidelity and a checked graph bijection. Root transitions
retain both result routes, direct choices and explicit menu returns; no fake
greeting or copied quest rules are introduced. Unrepresentable graphs remain
diagnosed instead of being simplified. Pending Blockly edits count as unsaved
before their asynchronous capture reaches the project store.
The last acknowledged project/dialogue selection is now durable in IndexedDB,
not dependent on an optional `localStorage` hint. The browser database upgrade
adds navigation without rewriting project checkpoints or legacy recovery.
Selection acknowledgement is serialized with saves; storage failures remain
visible and do not count as saved work. Keep external project backups.
Individual project Lua exports now flag non-local declared dependencies in an
appended data-only comment without shifting source maps. `compileProjectPackage`
and `project-pack` export all dialogues in the selected NPC's transitive closure;
the Projects panel offers the same offline JSON script package. Any required
dialogue failure, unavailable module or extension event blocks the entire package.
Portable lowercase-base32 paths avoid case-folded filename collisions. Retained
originals, editor metadata and resource bytes are not included; custom Lua's hidden
dependencies are not inspected. Compiled packages are not deployment receipts.
Standalone dialogue import cannot reconstruct missing NPC dependencies;
arbitrary-Lua import and live-game release qualification remain unqualified.
The [campaign API boundary](docs/API.md#structured-campaign-data--l11-qualified)
keeps this work separate from the frozen L10 acceptance and hosted interface.

L12 is in progress. Its catalog API now joins an authorized `BlockConfig.xml`
snapshot to `BlockTypes.properties`, preserving exact names/IDs, source hashes
and the full build string. Removed, deprecated and unknown entries stay visible
but cannot be selected as usable items. Saved metadata is a private, hashed
project resource, not bundled game XML or textures. Reliable item selection
requires an independently captured source/result fingerprint; a saved catalog's
own declarations do not authenticate it. See the
[catalog import contract](docs/API.md#verified-block-catalogs--l12-worktree).
The property inspector now has a private catalogue panel: import two authorized
local configuration files with an explicit exact build/identities, search by name,
key or numeric ID, inspect availability/provenance, and copy a verified selected
ID. A build mismatch disables selection; changing the project's engine target
requires the separate explicit checkbox. Only derived metadata persists in a
separate content-addressed browser resource store; source XML/properties and
assets are never retained there. Existing project/history/recovery stores remain
untouched. Private-resource backups use `.npc-backup.json` with explicit export
and import consent, including the retained-original export route. Such a backup
restores bytes, not independent catalogue trust: a different browser must reimport
the authorized configuration before selecting an ID. Documents cannot declassify
locally private content, including different paths referring to the same hash.
The folder picker reads the selected installation's version, block definitions,
ID table, matching language packs and local icon sheets. Active override files
require an effective merged configuration with its own ID mapping. Reconnect
the same files to a saved catalogue to restore session details and verify the
exact fingerprint. Favorites are session-local and bound to both ID and key.
Compare an older catalogue against the selected one to find changed properties,
removed IDs and collisions in structured project references. Opaque Lua is
outside this scan. Recipe estimates use direct Consistence inputs at config
prices, excluding manufacturing time and server market adjustments.

Run `npm run test:catalog:decoder` with the pinned Decoder package
and the authorized local installation in `/srv/StarMade` to cross-check block
properties and recipe inputs. The offline editor has no SDK runtime dependency.
See the [quality of life checklist](docs/QOL.md).

### Command ribbon

Use Dialogue, Logic and Test to switch views without changing tools.
### Offline help and guided workflow

Open **? → Help** on the ribbon or press **F1** while the editor has focus.
If the operating system or browser reserves F1, use the menu. F1 follows the
focused panel or selected block. The inspector’s contextual help links to
the selected block’s reference entry. Hover over a command or focus it with
the keyboard for a hint. Escape closes an enlarged screenshot first, then
the manual and returns focus to the editor.

Start with **Tutorial · Your first NPC** to edit the Welcome Kiosk, run
a local test and export the result. The 33 chapters also cover project
history, dialogue graphs, Blockly, quests, catalogues, shops, service
revisions, translation, simulation, diagnostics, deployment and recovery.
Search by topic, field, block ID or diagnostic such as
`INVALID_PERSISTENCE_SCOPE`. The reference follows all 105 registered NPC
blocks. The manual uses the interface language independently of the dialogue
export locale. Select a numbered screenshot to enlarge it.

### Example projects

In **File**, load one of [24 complete projects](docs/EXAMPLES.md#editor-projects-with-recorded-scenarios).
The **Test** tab includes 33 saved scenarios. **Large campaigns** contains
three 12-port projects starting at Orion 1 and [six 16-chapter campaigns](docs/EXAMPLES.md#six-16-chapter-campaigns)
starting at chapter 01. Reopen the conversation after each decision.
In Wreck race, two pilots compete for a single salvage lot at each stop.
In **III** the winner can deploy a real neutral Derelict Alpha in a clear
sector. Both pilots can request its coordinates during the chapter. The
other pilot can still finish by rescuing passengers. The other campaigns
offer [live actions](docs/EXAMPLES.md#live-actions-in-step-iii) including
healing, sector broadcasts, private mail and public drops. Test these
scripts in a disposable world before installing them on a server.

Six short workspace
examples are grouped under **Tutorials**.

Edit the description in **File → Project home**. Add movable workspace notes
with **Insert → Comment**. Both stay in the project file and outside Lua.

Start Frontier at Delta and
export from Nova to include all seven NPCs. Start Last shuttle at Beacon.
The two Java dispatch projects use declared LuaJava hooks with simulated
outcomes in the browser. F1 under Project home explains the workflow.

### Ribbon and workspace

The five ribbon tabs keep commands close to the current task.

| Tab | Commands |
| --- | --- |
| File | Project home, import, export, clear, examples and Lua copy |
| Edit | Navigation history, commands, favourites, references, framing, minimap and groups |
| Insert | Blocks, NPC and quest wizards, project definitions and item catalogue |
| Review | Project checks, next diagnostic, translation grid, dialogue texts and StarMade workshop |
| View | Layout preferences, focus mode and language |

Select the chevron to fold the ribbon. Select any ribbon tab to expand it.
Use the arrow keys on a focused tab to change tools. Insert commands open the
corresponding inspector section and move keyboard focus to it. Close that
section from its heading. In Logic, **Blocks** toggles the toolbox. It starts
collapsed at widths up to 1150 CSS pixels. Search by ID is still available
when the explorer shows only the icon and caption. Open Selection
details in the inspector to read the full identifier.

Navigation and Project Explorer scroll together in the sidebar. Each row
shows a local SVG icon and a single-line caption. Hover to read its type,
full label and identifier. The SVG symbols are embedded in `ui/shell.html`
and need no external fonts, VectorCraft installation or network connection.

The tree groups NPCs, dialogues, nodes and choices by ownership. Shared
destinations and loops remain in the dialogue graph. Quest components are
under their quest. Raw texts are grouped in a collapsed folder. Use the
chevrons or left/right arrow keys to close and open branches. Up/down moves
between visible rows. Home and End reach the first and last visible item.
Search and type filters include hidden descendants. Clearing the filters
restores the tree.
Workspace layout preferences are local to the browser. Drag the side dividers
or bottom grips to resize panels. Focus a divider and press an arrow key to
move one pixel, or hold Shift to move ten. Double-click to restore the default
width or automatic height. The side dividers appear above 800 CSS pixels.
Drag inspector, project and code summaries
or use the up and down arrow keys to reorder them. The layout dialog also
swaps sides, saves named arrangements, selects colors and density, adjusts
three font sizes and opens a synchronized text-only Lua window. Escape exits
focus mode. The status strip includes JavaScript heap usage when exposed by
the browser. It is an estimate for the JS environment, not per-project memory.

Use Ctrl+Shift+P for commands and entity searches. The explorer accepts one
prefix per search, including `type:node`, `npc:`, `quest:`, `item:488`,
`variable:`, `text:`, `error:`, `disabled:` and `unused:`. The latter finds
rows with no declared incoming reference. It cannot infer custom Lua uses.
F8 and Shift+F8 cycle diagnostics. The Edit tab opens the minimap,
fits a selected branch and follows declared incoming references. Dialogue tabs
remember session views.

The Blocks menu, project tree and workspace share local SVG symbols. Each
category pairs its icon with a matching edge marker. High contrast mode uses
white symbols on black. The inspector aligns short fields with their labels
and gives dialogue text a full row. Project actions sit next to the relevant
export, saved project or history controls.

The compact minimap occupies at most 250 × 212 CSS pixels.
In Edit → Minimap, expand the map for labels and hover over a block to read
its caption. Teal marks choices, gold marks the selected block and the pale
frame shows the viewport. Click a block to select it or empty space to center
the workspace. Drag to move the workspace, or Shift-drag to pan the map.
The wheel and +/− zoom only the map. Click the percentage to fit all blocks.
With the map focused, arrow keys move the workspace and Escape closes the map.

Named bookmarks and favorite selections use local
browser storage scoped by project ID and are skipped if their target is gone.

In Add block, search localized tooltips, names and aliases, or choose a socket
and filter compatible types. The toolbox includes favorite and recent block
categories. Insertion needs an occupied next connection. Replacement checks
all connected sockets and refuses to replace progression roots or graph
identities. Use block groups to move detached stacks, align, distribute, color
and collapse named zones. Zones follow the current live blocks. Session fragments
can be pasted into another project as disabled drafts with new block IDs.
Review variable and business references before enabling them. Closing the editor
discards session fragments.

Open Story graph in Dialogue for a layered view of enabled connections.
Selecting a card opens an editor and bubble preview. Text changes use the
central text record. Simple menu owners can receive replies pointing to an
existing or new node. A return through a player choice and a potentially
automatic loop have different markers. These are structural hints. Reading
time assumes 15 characters per second and warns above 180 characters.
Author notes stay in browser storage, outside project exports and Lua.

NPC and quest assistants preview the records added to the current draft.
Profession templates supply editable opening lines. A cloned NPC receives new
module scopes and can share central texts or copy them. External authorizations
are preserved and incompatible links block creation. Cloned structured quests
receive new internal IDs and require an unused storage key. Delivery objectives
can use the selected verified block's direct ingredients. Reward presets and
the scenario library last for the editor session. Personality notes are local.
Scenario rebinding accepts portable actor fixtures. Replay targets, persistent
addresses, custom stubs and node-specific assertions need explicit review.

Project health combines package compilation with advisory analysis of
unreachable nodes, contradictory requirements, unused definitions, repeated
grants and separate payments. The quick fix for a missing locale previews a
copy of the source wording and stages the change for review. Review translations
in the grid, exchange CSV with matching IDs, keys and columns, and preview
literal replacements. The glossary uses one source = translation pair per line.
Marking translations reviewed saves the current source wording locally for
subsequent change detection.

The five service families also have typed bindings, semantic diffs,
append-only revisions and all-or-nothing explicit instance migration. Existing
pins, other NPCs and namespace identities stay unchanged. An exclusive node entry
`{ serviceInstanceRef: 'instance-id' }` resolves the pinned central action through
project compilation and native-package dependencies. Campaign services require
authorized actors and real delivery/reward rules. Checked visual edits retain
the service reference instead of saving an independent action copy; changing
the projected action, disabling a service or an unrepresentable capture is refused
without replacing the project. This is bounded integration, not complete service
authoring/native acceptance. Structured trade authoring and chosen-language
dialogue localization are described below. No hosted-preview update or release occurred.
Lua export also refuses a live Blockly view not yet captured into the business
project, including refused service overrides; reverting the exact view restores
export without rewriting the central service.
The service inspector now supports one-instance literal input edits, recoverable
revision drafts, append-only publication and explicitly selected migrations after
showing the semantic diff and old/new inputs. Its chrome is complete in all six
interface languages. Migration selections/inputs survive project backup/reload,
but approval never does: review is required again. JSON edits and autosave cannot
rewrite a published rule/version, repin an instance without a verified migration,
or reassign its owner/address. Disabled or detached service blocks now retain
their central reference and former node ID as inert authoring drafts; retain the
instance identity rather than delete/recreate it for another NPC. Actual project
history can be restored through a history-bound checked projection, not through
an arbitrary JSON-edit bypass. These controls change authored content only, not
HSQLDB progression or installed scripts. The creation panel now publishes an
initial versioned service and attaches a fresh pinned instance to an explicitly
selected NPC dialogue, menu and namespace. Every result text and toll confirmation
is authored explicitly; adding required persistence features needs explicit
consent. New attachments leave old instances, menus and storage addresses intact.
Malformed form text remains recoverable in the project draft. The toolbox and
persistence tooltips now name HSQLDB in all six locales; legacy `npc_sqlite_*`
block identifiers remain readable without adding a SQLite provider.
Inactive services survive checked cache recovery, project history and reload.
Reactivation must match the current pinned action; stale fields after a parameter
or pin change are explicitly refused until corrected. A disabled root has no
executable entry, and missing/ambiguous service bindings cannot become free actions.
The five-family two-NPC/two-player simulated reuse matrix is executable, including
instance stock isolation and intentionally shared central quest receipts.
`npm run test:services:native` additionally executes installed hooks and native
player saves for recruitment, merchant, delivery and reward reuse. Recruitment
uses two concrete creature UIDs and the installed roster/faction APIs; merchant
and campaign cases use distinct compiled NPC definitions and real effects/SQL.
Both campaign families test old receipts against a fresh occurrence. The physical
toll fixture additionally exercises native activation queues, exact local prices,
explicit confirmation, generated segment saves and read-only disk reopening on
two structures/two players. Its own Java line/branch gate is blocking. It does not
qualify the full server tick, grouped-door physics or live creature/network
lifecycle. Whole-L12 integrated acceptance remains open;
see the bounded evidence in the checkpoint report.

L08 is qualified on `Update3.0.0`: versioned business documents,
stable typed references, original-preserving migration, semantic disabled drafts,
project-keyed recovery, a business-authoritative browser controller and data-only
project CLI commands. The rebuilt local browser now uses the business document
for compilation and project backups. Its open/edit/save/recovery controls have
initial real Chromium receipts. Explicit duplication now chooses shared progression
or other HSQLDB addresses, preserving table/module sharing rather than copying or
resetting world data. The frozen sequential qualification passes 1,489 application
tests, the separate 359-test project gate, all 12 real-browser scenarios, seven
native examples, 248 runtime scenarios and all contracts. Every required file
passes 100% lines, branches, functions and statements; browser/native cases have
no skips. Independent review accepts the migration/security corrections and
duplication boundaries. This closes the shared foundation (L07/L08, G3), not
live-game acceptance or a feature release.
The existing hosted interface is unchanged. See the
[project-format development contract](docs/API.md#durable-project-format--development-worktree).

The `Update3.0.0` branch has completed L07 integrated qualification and independent
review: 1,129 application tests, seven browser tests, seven native examples,
248 native runtime scenarios and the complete contract gates pass. Required
line/branch coverage is 100% per file, including first-party Java and Bash gates.
This receipt supersedes the historical incremental qualification statuses below.
L12–L16, live acceptance of new features and publication remain open; the hosted
preview has not been updated. See the [whole-plan qualification report](docs/SHARED_CORE_QUALIFICATION.md).

The development branch also provides a data-only compiler CLI after
`npm run build-lib`: `node dist/cli/main.js --help`. It validates compilation IR
and exports Lua/source maps without game libraries or source execution; it is
not included in tag `v2.0.0`. Use `scenario-test` to run a declared simulator scenario. See the
[development CLI contract](docs/API.md#data-only-input-and-first-cli--development-branch).

Its shared IR now covers fifteen native, six journaled quest, three journaled economy and fourteen SQL-only action contracts, with closed
bindings owned by each attachment and source maps for shared/opaque hook bodies.
See the [development registry](docs/API.md#migrated-native-action-registry--development-branch)
for exact results and limits. The four subsequent families cover guarded native
credit adjustments, paid crew requests, equipment and meta-items. Costs stay
attachment-owned; these non-idempotent actions do not become SQL transactions
or saved completion receipts. The core/API/CLI also support bounded typed boolean
conditions with explicit true/false routing. Newly authored literal Blockly
branches use the same predicate compiler; imported legacy profiles retain their
old semantics explicitly. Declared custom effects now preserve trusted source,
literal parameters and explicit effect/result contracts, without sandbox,
transaction or retry claims. Their API/CLI and visual tooling port are documented
in the [custom effect contract](docs/API.md#declared-custom-effect-escape-hatch--development-branch).
Owned Lua imports preserve these declarations and each attachment's literal
bindings; raw Lua without a declaration remains opaque. This new import support
is part of the candidate awaiting grouped qualification.
Explicit world-bound HSQLDB scopes, tables and selected helpers now pass through
the same persistence prefix backend in both exporters and canonical IR. See the
[declaration contract](docs/API.md#explicit-hsqldb-declarations--development-branch)
for limits, legacy parity and the distinction between project-shared custom
tables and module-keyed built-in storage. No Java or JDBC is used by compilation.
The six quest lifecycle/handover/reward actions now have explicit typed contracts
in the API, Blockly, data-only CLI and canonical backend, including exact Lua
profile import. See the [quest action contract](docs/API.md#typed-journaled-quest-actions--development-branch).
Fifteen typed persistent observations now share the predicate compiler across
API, Blockly and CLI, including explicit defaults, scoped identities, remaining
cooldown milliseconds and guarded corrupt-data failures. These development
contracts do not extend the published release or complete the shared-core plan.
Fourteen SQL mutation families now share the canonical backend across API,
Blockly and CLI. They preserve zero, false and SQL NULL, validate declared column
types, and guard arithmetic inside SQL-only transactions. They do not imply
whole-world atomicity, journaled game effects or safe automatic retry. See the
[mutation contract](docs/API.md#typed-sql-only-mutations--development-branch).
Stock purchases, daily credit rewards and paid block activation now carry
shared journaled contracts, exact owned import profiles and attachment-owned
intent identities. Pending activation requires explicit confirmation on the
same attachment. The new daily reward block and these integrations await the
grouped L07 qualification campaign. Literal persistent parent branches now
share the predicate compiler, and editor diagnostics/source maps retain block
provenance. Live displays now describe their observations, transforms, targets and
explicit continuation in the shared IR. Module literal initial values, per-conversation
SQL destinations and supported native numeric parameter bindings are also represented.
Predicates now support scoped references for native thresholds/coordinates and
compatible persistent comparisons, mutation scalars and persistent defaults.
Communication/state and inventory check/standalone withdrawal contracts now use
the shared backend as well. Functional checks and import corrections are in
progress; exhaustive coverage work is deferred to qualification,
this is not completion of the shared-core plan or a release.
The current import correction group also preserves nil, boolean and scientific
module values, declaration order and safely escaped text. Numeric editor hints
remain presentation-only: connected variable references own the native values.
On 2026-10-02, the grouped candidate passed the build and all 1,044 functional
tests via npm test. This is not exhaustive coverage, live release acceptance or
publication; the per-file line/branch qualification gates remain unchanged.
The subsequent conditional-greeting migration shares typed root predicates with
both authoring paths and supports owned Lua imports with two plain greeting
targets. Its grouped build and all 1,046 functional tests passed on 2026-10-02,
including native long-credit roots and the reversed-result counter-test.
This subsequent receipt is still not exhaustive coverage or live release acceptance.
See the [condition contract](docs/API.md#typed-boolean-conditions--development-branch).

The next shared-core group exposes explicit custom-effect contracts and literal
bindings in both Blockly custom hooks and sequences. Result sockets preserve
connected branches; owned Lua imports restore editable declarations without
inferring effects from raw source. On 2026-10-02 the build and all 1,050 functional
tests passed, including real Blockly, LuaJ and native false-contract controls.
This receipt is not exhaustive coverage or release qualification and does not
change the qualification gates or the hosted snapshot.

The canonical compiler now lowers semantic IR directly to the shared native
model, without rebuilding a mutable fluent graph. Validation uses the same
emitted function identities, including dynamic displays. Owned display imports
retain their function names and canonical source profile through edits, JSON
reload and disabling. The grouped build and all 1,062 functional tests passed on
2026-10-02; eight pre-removal Lua/source-map digest pairs remain identical.
That receipt describes the preceding candidate, not the pending integrated changes.
The editor now has a structured observation mode on Say With Value: bounded,
data-only JSON preserves every shared read, default, transform and millisecond
duration. The integrated candidate also types advanced quest-offer observations,
preserves objective markers, validates declared hook source at the common native
boundary and provides stable block-owned IR identities with separate provenance.
Detached SQL readers do not create runtime destinations. The integrated build
and all 1,096 functional tests passed on 2026-10-02, including the unchanged
pre-removal Lua/source-map controls. Exhaustive coverage and final L07
qualification remain required. These changes are local, not in the hosted snapshot.
The integrated work shares entry/dependency checks across IR and native
authoring, adds separately owned document declaration maps and records actual
wall-clock action requirements; these changes are included in that grouped receipt.
It also covers the editor correspondence and runtime requirements below, strict
checks of nine shared API examples and installed public admission declarations.
The editor correspondence now covers all 99 registered blocks, including
composite stages, consumed historical selectors, aliases, native argument sockets
and exact seconds-to-milliseconds conversions. Runtime admission metadata separates
declared contracts from builtin dependencies: SQL readbacks, clocks, catalogue
families, journal identities, native checkpoints and paid target observations.
These are explicit declarations, not a qualified host receipt. The durable
project schema, simulator, package admission and full qualification remain open.

The final grouped qualification checkpoint records per-file 100% lines and branches
on 211 required files, passing build/audit/examples and seven real browser tests.
Native harness migrations retain actual engine outcomes and effect assertions.
All seven native examples, 248 runtime scenarios and contract gates pass in the
complete sequential campaign; Node and original-Java fixture coverage are also
per-file 100%. Independent L07 review accepted the unused-variable correction
and its inherited-hook counter-test on the same frozen source. See the
[whole-plan qualification boundaries](docs/SHARED_CORE_QUALIFICATION.md).
No durable project format, simulator, release or hosted update is claimed.

Test the current interface at [https://initsysrev.net:8002/](https://initsysrev.net:8002/).
This is a development snapshot, not the stabilized corrective release. Editing,
imports, Lua generation and draft recovery run in your browser; this static site
does not upload projects or access game saves. Export workspace JSON backups:
browser-local recovery is tied to this address and can be cleared by the browser.

The current L12 worktree also has a central **Dialogue texts and translations**
panel. It previews missing translations and native-bound typed placeholders,
retains malformed form JSON for repair, and applies one shared text without
changing consumer IDs or progression. UI language and dialogue/export language
remain separate; export has no implicit translation fallback. Repeating the
already committed export language (including a native blur event) leaves newer
translation/JSON drafts intact and does not reopen or checkpoint the project. A versioned
six-language welcome sample and live-balance sample are available through
`createLocalizedDialogueSample` and `createLocalizedDisplaySample`, with
executable simulator and installed-runtime fixtures. Dynamic bodies, waiting
texts and explicit continuation labels retain their Blockly projection after
central editing. Complete L12 acceptance is still open. The hosted preview remains unchanged. See the
[text-localization contract](docs/API.md#central-dialogue-translations--development-branch).

The worktree's **structured trade offer** form composes explicit conditions,
insert-if-absent stock preparation, a pinned merchant purchase and authored
refusal consequences. It previews credits paid, item type/count received,
cooldown and scope without executing world effects. Stock preparation never
resets an existing zero row; parameter edits and reviewed repins re-derive both
actions from the same instance. Same-namespace stock sharing is explicit, while
different instances/namespaces have injective key prefixes. Preconditions are
not atomically locked with purchase. Ambiguous effects retain reconciliation
locks, not automatic refunds/retries; result zero can be an inert committed replay.
Six isolated installed-runtime scenarios and independent Sol review qualify
this economic composition, not the full service-template matrix or live lifecycle.
See the [trade contract](docs/API.md#structured-trade-offers--l12-worktree).

## Version 2.0.0 — corrective stabilization

This corrective major version replaces the 1.x SQLite API with explicitly scoped
HSQLDB persistence. Back up legacy projects/databases and follow the
[migration procedure](docs/GUIDE.md) before changing scripts. The planned L07+
shared-core/project-format rewrite is not included. Native hook bindings,
result guards, graph checks, bounded import and transactional editor replacement
have focused qualification. Bounded live economy, two-player isolation and
native save/restart recipes have passed on the current engine, including a
second real NPC retaining shared stock and each player's receipts/cooldown.
Import limitations
remain explicit. Per-file 100% line/branch gates apply to the corrected scope, not yet
the entire legacy application. See the [current limitations](docs/GUIDE.md#hook-result-failure-policy).

The [Node 24 qualification](docs/QUALIFICATION_030511.md) covers **StarMade
0.305.11**, including the six campaigns on two successive graphical client
sessions. Older live results below are specific to **StarMade 0.304.7**. Its legacy
`callTutorial` binding returns without starting a tutorial: active built-in
tutorial exports are rejected explicitly, while imported disabled drafts remain
editable. Qualification is bounded to the documented 0.304.7 scenarios; these
results must not be treated as proof for a replacement engine.

Inventory/crew corrections validate independently bound prices and quantities,
use native meta-item enums and preserve nested result action chains on import.
Native hiring and block gifts are free: nonzero prices on those operations are
explicitly rejected pending qualified payment semantics. Their game effects are
not certified by the stubbed native routing tests. Imports reject legacy paid
block grants instead of turning a purchase into an inventory-removal action.

`Get` values now survive into connected actions in a per-dialog context, including
late-bound quantities/coordinates and typed conditions. Failed or uninitialized
reads stop consumption instead of reusing a stale or another dialog's value.

The editor's **Paid activation** block journals the toll payment and uses an
explicit Continue button to confirm the same operation without another debit.
It requires a persistent target structure; regenerating native shops are not
valid paid-gate supports. On the earlier 0.304.7 target, the real ship/door recipe
covered one payment, explicit confirmation, native save/shutdown, restart and
committed-intent replay without another debit. A separate abrupt-restart replay
also passed. These bounded cases do not prove every crash window, distributed
atomicity or global release approval; see the
[live evidence and limits](docs/LIVE_AUTOMATION.md#reloaded-payment-and-committed-replay)
and [world-effect boundaries](docs/GUIDE.md#world-action-result-routing).

Lua import now retains terminal text, menus after supported action results and
confirmation branches. Back navigates to the parent menu without replaying the
preceding action; imported self/ancestor destinations remain explicit. Node
comments and zero/sub-500ms durations survive real Blockly loading. Native tests
check exact destination identity and detect deliberately broken navigation.
Imported conditions, inventory/crew operations, credit transfers, stock sales,
world actions and custom hooks expose their exact result codes as labeled
branches, including distinct `0`, `1` and `-1` paths. Missing original
edges stay absent; incomplete edited paths block export. Custom bodies and bindings
remain intact instead of being reclassified solely by a matching method name.
Legacy Lua that assigns impossible results to a free block grant is rejected;
it cannot be silently remapped to a different native outcome.

Quest offers retain empty labels, step zero, authored waiting text/durations and
internal menu/start-node metadata. Objectives retain their quest identity and
explicit Continue button; Back returns to the objective without replaying its
preceding action. Sequence bodies retain literal semicolons, comments, bound
arguments and nested Lua blocks. A new sequence defaults to `return 0`; custom
code must return integer zero to advance. Disabled bodies use safe comment
delimiters. These import corrections do not qualify reward replay or scheduling.

**HSQLDB is the sole storage provider**, in both the visual editor and the
TypeScript API (`HsqlState`), using StarMade's installed `lib/hsqldb.jar`.
Both use the same initialization and world directory:
`server-database/<world>/npc_data/npc_state`. No SQLite driver is required.
The removed `SqliteState` constructor now throws an explicit migration error;
old SQLite files are never opened as HSQLDB or converted automatically.
Keeping NPC data under the world directory simplifies world ownership, but does
not by itself qualify live backups or inclusion in every game save operation.
The HSQLDB correction qualifies generated schemas, typed JDBC values, resource
cleanup, native player keys, explicit project/module isolation and conditional
stock updates. Set stable **Persistent project ID** and **module ID** fields on
the greeting before exporting persistent dialogs; script/NPC display names are
not storage IDs. Existing unclassified tables stop initialization and remain
untouched. Only dispatched, enabled storage operations and explicit enabled
table declarations activate persistence; detached and disabled drafts do not.
Success-only storage mutations preserve their authored action chains and terminal
text on Lua import. Custom HSQLDB table declarations also round-trip; duplicate,
reserved or unrepresentable declarations fail explicitly. These checks do not
certify game-effect transactions or conversation restart. Existing value-display
blocks now reread on entry, keep messages separate per dialog instance and wait
for **Continue** before a connected successor. Native LuaJ/formatter tests cover
the generated wiring; bounded live conversation results are recorded separately.
A separate [offline quarantine tool](docs/GUIDE.md#offline-legacy-quarantine-and-recovery)
provides dry-run fingerprints, native backups and a resumable migration journal.
It never infers player/project ownership. Explicit legacy-data reconciliation and
coherent game-save recovery remain subject to the explicit migration/restore
contract; no automatic ownership inference or mixed-checkpoint repair is offered.

Credit adjustments reject insufficient funds before writing and validate exact
integer balances and the resulting write. Missing players return failure;
out-of-range or unconfirmed balances stop execution. Native PlayerState tests
cover these individual adjustments, not atomic purchases, reward replay or
crash recovery across game effects and SQL.

Stock Sell now uses the HSQLDB journal: confirmed full-inventory refusals do not
charge, and repeated callbacks for one native dialog instance do not repeat a
purchase. Uncertain delivery/payment retains a reconciliation barrier. Purchases
currently allow one successful intent per block per dialog instance; see the
[purchase contract and limits](docs/GUIDE.md#journaled-stock-purchases).
Quest rewards now use explicit operation IDs within durable quest instances.
Confirmed inventory refusal leaves the quest active; replay does not grant again.
See the [quest contract and migration limits](docs/GUIDE.md#journaled-quest-rewards).
Concurrent-purchase tests use independent generated instances, JVM threads,
native inventories and real SQL arbitration. The historical 0.304.7
original-runtime gate completed 244 of 245 scenarios, with a concurrent-purchase
failure traced to the original LuaJ coercion cache. Following explicit operator
authorization, public LuaJ JSE 3.0.2 was installed on the disposable server with
rollback available and StarMade's own binding retained. The fresh native gate
passes all 245 scenarios with blocking 100% per-file lines and branches. This
qualifies that explicit runtime corpus, not the complete live-world campaign;
the original failed report remains preserved.
see the [development evidence and limits](docs/API.md#shared-navigation-ir--development-branch).
Native entity saves now precede
purchase/reward confirmation. Actual player-file restart tests pass, including
inert replay and a new purchase without blanket restart approval. Restoration
requires a coherent complete world, including native entities and NPC HSQLDB
files from the same checkpoint. Mixed/partial restores are unsupported: an
executed diagnostic retains evidence that newer SQL success cannot validate an
older player file; the runtime does not automatically detect this mixture.
Cargo regressions also exercise native routing, whole-ship save/reload and
failures between the player file, cargo file and native metadata update.
Their synthetic startup/catalog/voxel boundaries are not live-world acceptance.
Permanent player/cargo writer tests also check that native serialization waits
for the shared file lock before reading the current object. Bypassed locks,
stale duplicate objects and observation timeouts are detected by the test oracle;
this is not cross-process locking or interruption-safe file replacement.
Pending effects retain the documented reconciliation barriers; autosave and
separate files are not a globally atomic transaction. The hosted preview is a
fixed earlier snapshot and does not acquire these changes merely from rebuilding.

The [2.0.0 release evidence](https://github.com/blackcancer/StarMade-NPCCreator/blob/v2.0.0/docs/RELEASE_2.0.0.md) records compatibility,
qualification, artifact contents and limitations. The major version reflects
the persistence API break, not delivery of the later feature roadmap.

---

## Documentation

| Document | Description |
|---|---|
| [docs/API.md](docs/API.md) | Full API reference — DialogBuilder, NodeBuilder, LuaEmitter, Hooks, HOOK_RESULT, HsqlState, DialogObject |
| [docs/GUIDE.md](docs/GUIDE.md) | Developer guide — concepts, patterns, HSQLDB state, best practices |
| [docs/EXAMPLES.md](docs/EXAMPLES.md) | 10 worked examples from minimal NPC to full faction hub |
| [docs/SIMULATION.md](docs/SIMULATION.md) | Local Test panel, headless scenarios and separate native evidence |

---

## Quick start — Visual Editor

Authoring refreshes prepare complete detached navigation rows in paced chunks,
then publish only a current owner. Existing rows remain visible while preparing;
stale project/dialogue navigation buttons cannot select a different owner.
Owned MessageChannel task yields have a timer fallback; neither path authorizes
business data or replaces admission. This candidate still fails L14 input budgets.

Complete authoring-index/diagnostic preparation now uses cooperative raw-byte
reads when the controller supplies its actual private source ownership. No caller
DTO or "already valid" flag enters that path. Panels publish only while the
complete source, selected dialogue, operation and owner remain current; stale
buttons cannot act on a newer business model. Older/foreign presentation hosts
and explicit synchronous controls retain their normal checked read behavior.
This does not qualify the whole-editor performance or release gates.
The grouped read implementation passes all ten correctness gates with 100%
lines/branches per required file; see [measured scope and limits](docs/PERFORMANCE.md).

The current development lifecycle retires project handlers and queued browser
tasks on page teardown. Already-started durable saves can finish, but retired
file reads/captures cannot replace the project or publish into the old DOM.
Test fixtures join their real owners before closing windows; strict rejection
checks remain mandatory. This does not certify L14 heap/input-latency budgets.

Large browser saves retain their owning session/selection and pending status
before yielding to a host task. Closing the interface drains those saves without
reopening retired timers or touching the old DOM. Manual checkpoints are not
coalesced; scheduler failure is not permission for a manual-storage fallback.
Complete project coverage and native interface comparisons pass, but the
[scheduling candidate](docs/PERFORMANCE.md#owned-large-persistence-scheduling--2026-10-09)
has not demonstrated a percentile performance gain or met the L14 input budget.

The isolated native investigation now observes actual hook and invocation-table
owners across all twelve original workloads. Construction containers are released
after construction; active hooks/root callbacks remain alive until their dialogue
is released. Deliberately retained resources must fail the detector. These are
[sampled ownership results](docs/PERFORMANCE.md#direct-native-hook-and-invocation-table-ownership--2026-10-09),
not whole-heap, live-world, fixture-CI-coverage or release qualification; the
application still requires no Java source or installed Java for ordinary editing.

Open `ui/index.html` without a server. Keep the adjacent `ui/assets/blockly/`
directory and `ui/THIRD_PARTY_NOTICES.txt` when copying the editor. The build
embeds pinned Blockly 10.4.3, packages its media locally and uses system font
fallbacks: no CDN or Google Fonts access is required. This is a multi-file
offline browser candidate, not yet complete L15-A package/release qualification.
See [offline distribution and restore boundaries](docs/OFFLINE_DISTRIBUTION.md).

```bash
# Open directly in any browser
open ui/index.html          # macOS
start ui/index.html         # Windows
xdg-open ui/index.html      # Linux
```

Or build from source:

```bash
npm install
node ui/build.mjs           # → ui/index.html
```

### Workflow

1. **Start with a Greeting block** — the required root node.
2. **Add Choice blocks** — each one is a player button.
3. **Attach actions** — quests, crew, items, reputation, cooldowns…
4. **Read the Lua output** on the right — updates live.
5. **Download Lua** and deploy to your StarMade server.

### Import and export safety

JSON/Lua files are bounded to 2 MiB and loaded into a temporary Blockly workspace
before replacing your work. Imports and examples ask before replacing a nonempty
workspace. Invalid input, cancellation and failed loading preserve the current
name, output and undo/redo history. A file read that overlaps later edits is
rejected; import it again when ready. Imported Lua is parsed, never executed.

Lua generation requires exactly one enabled top-level Greeting or Conditional
Greeting. Copy/download refuse invalid generation; deleting the root displays a
diagnostic, and automatic regeneration keeps the active tab. An editable JSON
draft may import successfully but remain unexportable as Lua until fixed.

Successful Lua imports retain the original text in workspace JSON and local
recovery. **Lua import conversion report** identifies unrepresented `create()`
statements (including expanded helpers and extra instructions after recognized
calls), repeated setup, and executable source after `create()`. Complete hook
bodies, module declarations and persistence helpers are also compared with the
reconstructed supported model. Extra effects, omitted functions or referenced
hook names that would disappear produce diagnostics. Such diagnostics
block ordinary Lua copy/download, including after block edits or reload.
**Export original Lua — unvalidated** downloads the unchanged imported text,
without incorporating block edits or claiming that the source is safe to execute.
Clearing/replacing the whole workspace replaces this record; deleting a block
does not. Original source plus blocks must fit the existing workspace size limit.
Diagnostics are recomputed from original source when loading JSON/recovery;
editing their saved list cannot waive a failure. This conservative lexical
comparison is not an arbitrary Lua AST/equivalence proof or an execution-safety
certificate. Unrecognized equivalent syntax can remain blocked; retain the
original source instead of assuming an empty report qualifies arbitrary Lua.

### Local L08 development browser (not released or hosted)

The rebuilt `ui/index.html` uses **Projects** controls for complete business JSON
backups, selected-dialogue editing, explicit checkpoints, history and whole-project
undo/redo. Autosave uses project-keyed IndexedDB revisions; a conflicting tab keeps
its losing draft available for manual export. **Business project JSON** allows
direct data edits: unapplied text survives blur/autosave and must be backed up
before replacing the view. Changing an existing dialogue's HSQLDB namespace through
JSON is refused; it is not an approved progression migration.

Future/corrupt inputs remain exportable as retained originals. Legacy recovery is
read and copied without writing its old store. Unsupported workspace semantics
remain opaque: **Compile retained legacy workspace** is an explicit compatibility
export from retained business source, not typed-IR or simulator admission. Some
business graphs cannot be represented faithfully in Blockly; their model and
originals remain available instead of displaying a silently altered graph.

Persistent storage failure keeps manual project export usable. Replacement then
requires confirmation of a downloaded complete checkpoint; this never claims a
successful local autosave. Keep user-owned backups independently of browser storage.
The project-specific gate passes 359 tests and all four per-file 100% metrics,
alongside the complete frozen browser/native/contracts campaign. This does not
qualify later simulation, deployment, live gameplay or release features.

### Published v2 legacy browser

The unchanged published browser saves the workspace and exact script name in IndexedDB, including
drafts that cannot yet generate Lua. Reload restores the saved draft instead of
an example, even when the saved workspace is empty. The recovery status is
separate from generation status. Open **Recovery** below the output panel:
**Restore saved draft** reloads the latest
checkpoint; **Restore before replacement** recovers the workspace saved before
an import, example or clear. Conflicting tabs cannot silently overwrite each
other's checkpoint. This browser-local store does not change HSQLDB quest storage.

If both replacement and rollback fail, **Export** still downloads the retained
original workspace; the pre-replacement checkpoint also survives page reload.
Lua export and further replacement remain blocked in the damaged editor.
Denied/quota/corrupt storage is reported, not replaced with an example; destructive
replacement requires a successful checkpoint. **Export saved recovery** downloads
the raw recovery envelope even when it cannot be restored. Keep ordinary JSON
exports too: browser data clearing, eviction, private sessions and changing the
browser/origin/file location can make browser-local recovery unavailable.
Unknown Lua/Blockly constructs and conversion fidelity still need remaining
import work; no general Lua round-trip guarantee is claimed.

The isolated browser regression uses the installed Blockly version without network
access; it does not certify offline packaging:

```bash
npm ci
npx playwright install chromium
npm run build
npm run test:coverage:runtime
npm run test:example          # Execute merchant and HSQLDB examples; 100% source coverage
npm run test:browser
npm run test:live:unit       # Live recipe runner; 100% per-file coverage, no game mutation
```

For routine corrections, `npm run test:quick` runs the runner and application
tests with blocking 100% per-file coverage. Before delivery, run
`npm run test:qualification` for the complete sequential gate (also required by
`prepublishOnly`). Neither command publishes a package. A quick pass is not
complete release acceptance.

After client connection and positioning, native-game recipes can run unattended
with fresh journal assertions, bounded
waits, mandatory cleanup attempts and private JSON reports:

```bash
npm run test:live -- --allow-live-mutations /private/recipe.json /private/new-report.json
```

This requires an authorized disposable world and a reviewed **trusted local**
recipe. It is not an upload interface or a replacement for native assertions.
See [live automation](docs/LIVE_AUTOMATION.md) for prerequisites, failure handling
and the distinction between runner coverage and completed in-game scenarios.

### Deploy to StarMade

```
1. Copy your_script.lua  →  StarMade/data/script/your_script.lua
2. Launch StarMade as admin
3. Aim crosshair at the NPC
4. Open chat and run:  /creature_script your_script.lua
```

---

## Quick start — TypeScript API

```bash
npm install starmade-npccreator   # (or use the local build)
```

```ts
import { DialogBuilder, LuaEmitter } from 'starmade-npccreator';

const script = new DialogBuilder({ name: 'trading_npc' })
  .greeting('Welcome, {name}! I am {partner} of {faction}.')
  .addChoice('Hire me (free)', b => b.hire(0))
  .addChoice('Buy a laser (100 000 cr)', b => b.sell('laser', 100_000))
  .addChoice('Goodbye.', b => b.goBack())
  .build();

console.log(LuaEmitter.emit(script));
```

---

## Project structure

```
starmade-npccreator/
├── src/                        TypeScript API (library)
│   ├── core/
│   │   ├── DialogBuilder.ts    Fluent dialog tree builder
│   │   ├── DialogNode.ts       Node model
│   │   ├── DialogObject.ts     dialogObject interface + HOOK_RESULT constants
│   │   ├── Hook.ts             Hook definitions + built-in factory
│   │   └── ScriptDefinition.ts Script container
│   ├── db/
│   │   ├── HsqlState.ts        World-scoped HSQLDB API
│   │   └── HsqlRuntime.ts      Shared editor/API initialization and helpers
│   └── emitter/
│       └── LuaEmitter.ts       Lua code generator
│
├── ui/                         Visual editor (browser, no server)
│   ├── index.html              ← single-file build (deploy this)
│   ├── shell.html              HTML template
│   ├── style.css               Design system
│   ├── build.mjs               esbuild bundler
│   └── src/
│       ├── blocks/             Blockly block definitions (one file per category)
│       ├── examples/           Built-in workspace examples
│       ├── generator/          Lua generation (core, emitter, actions, conditions)
│       └── parser/             Lua → Blockly round-trip parser
│
├── test/                       Test suite (Mocha + Chai)
└── package.json
```

---

## Scripts

Use **Node.js 24** for development and CI. The CLI and library in this
checkout require Node.js 24 or later. Run `nvm use` if you use nvm, then
`npm ci`. Opening the offline editor requires only a browser.

```bash
npm test                     # Run the TypeScript and editor JavaScript tests
npm run build                # Build the library and UI bundle
npm run test:security        # Audit all dependencies; any advisory blocks
npm run test:contracts:all   # L01 qualification in a development checkout/CI
npm run test:contracts:coverage # Per-file 100% Node contract tooling coverage
npm run test:contracts:engine   # Real Java fixtures plus Bash failure controls
npm run test:runtime:native   # Generated Lua/native IO and per-file coverage gates
```

The current per-block evidence index is
`runtime/compatibility/current-block-contracts.mjs`. It supersedes the historical
L01 block classifications, covers all 97 IDs, and separates export behavior from
native proof and live-effect limits. Its structural checker returns `INDEX_VALID`,
not a runtime PASS; qualification of the referenced tests remains mandatory.

The security gate requires registry access and fails on an unavailable audit
service as well as reported advisories; an offline run is not a clean audit.
It is included in the existing prepublication validation pipeline. Passing it
is not a general security certification or authorization to publish a package.

The native runtime suite additionally requires Linux `strace` with syscall fault
injection (qualified tool: 6.14), a JDK, and access to the pinned JaCoCo downloads.
It injects an IO error only for a synthetic player file in its temporary directory;
it never attaches to a running game server. The replacement-failure regression
checks deletion-before-error and both leftover copies, then checks the native
reader in a fresh JVM. An intact-primary control must reject that failure claim.
This diagnoses an engine recovery limitation; it does not repair engine files.

Run heavy native qualification and graphical game acceptance sequentially on a
shared host. Software-rendered clients allocate memory beyond their Java heap.
An observed host OOM terminated a client and coincided with fixture timeouts;
that run failed qualification. Do not increase timeouts, skip cases or reuse its
partial coverage as a pass. Close only owned test clients, verify host resources,
and rerun the complete affected gate before proceeding to live acceptance.

`test:contracts:all` is development/CI qualification, not a consumer or tarball
command. It requires the locally installed `/srv/StarMade` runtime and the
development-only StarMade-Open source reference (`L01_SOURCE_REFERENCE`); neither is imported,
packaged, or required by the published library.
StarMade source implementations, JARs and compiled classes must never be added
to Git or release archives. The qualification ledger stores only provenance,
checksums and symbol locations; project-authored fixtures call external APIs
without redistributing their implementation. Do not vendor or decompile the
installed game to satisfy a test.

The Node gate includes every `.mjs` file under `test/contracts` and
`runtime/compatibility`, including the tests, with blocking 100% line and branch
thresholds per file (also functions and statements). Reports are written to
`coverage/node-contracts`. This is not a coverage claim for the legacy editor or
TypeScript library; their qualification remains separate and incomplete.

The engine campaign runs the normal and retained-build scenarios against the
installed Java libraries. Fault-injection scenarios use explicitly labelled
`L01_CONTROL_DOUBLE` processes and do not constitute runtime qualification.
The real JaCoCo report must contain no missed fixture lines or branches. Bash
coverage uses a dedicated xtrace descriptor, separated from fixture output;
each `if` must have explicit nonempty `then` and `else` arms. The generated,
hash-bound map enumerates all commands and both arm targets. A witness must be
the next event at the same call depth and process, not a later invocation or a
callee. Unsupported control-flow syntax fails the inventory rather than being
silently omitted. Continuation lines are attributed to their executed command.
Raw scenario traces and outputs are retained under `coverage/bash-contracts`;
temporary fixture builds are removed after the campaign.

---

## Requirements

The development capture and preview Workers use transport-owned callbacks rather
than retaining completed request jobs. Real offline Chromium collection tests
retain only the explicit one-snapshot preview cache, releasing it on disposal;
every transport reply is compared with the complete canonical compiler. This is
scoped resource ownership, not a whole-heap, native-runtime or L14 latency pass.
See the [Worker lifetime evidence](docs/PERFORMANCE.md#idle-worker-request-lifetime--2026-10-08).

The development importer closes its own Blockly 10.4.3 text-width cache and SVG
resize phases even when native serialization fails. Borrowed caches and event
context are preserved; custom loaders keep their public delegation. The minified
capture Worker binds its pinned dependency at bootstrap, never through project
data. This resource-ownership correction is not performance or release acceptance;
see the [scoped evidence](docs/PERFORMANCE.md#owned-native-blockly-load-phases--2026-10-08).

- **Node.js** 24+ for the API, CLI and source tools
- Consumers need no StarMade or Java installation. The local StarMade runtime and
  source reference above are qualification-only CI prerequisites.
- The development project importer includes the pinned MIT-licensed `luaparse`
  JavaScript parser. Published v2 has no runtime dependencies. The offline editor embeds Blockly and its assets locally.

---

## License

MIT

### Simulation lab

Select a node in the editor and open Test. Load a fixture, then restart at the selection to use the original player and world state with a recorded `enter-at` command. Run to breakpoint stops before an effect. Step past it to resume. Back rebuilds the simulation without its last command, including both players. Player profiles are session-only and preserve the receiving player's identity. Load the updated draft to activate a profile.

For cargo, list block IDs in the fixture catalogue, select a trusted block from the local installation and enter a capacity. The lab copies unit volumes into the fixture for deterministic replay. Grants check resulting block volume, excluding equipment and metadata items. Missing volume data blocks the operation. The lab lists taken and unvisited enabled replies and reactions in the fixture dialogue. Batch export replays the recorded commands or fixture steps with original inputs, zero credits and offline players. Unasserted runs remain unasserted. These are isolated simulations, independent of code coverage and live server qualification.

### Project home

The home dialog groups local project cards by a server/world/campaign path and shows a compact preview of the first 24 nodes. Open an example, a backup or the template panel there. Named checkpoints in IndexedDB have an annotation and timestamp and are independent of the last 20 ordinary checkpoints. Their resources use existing local hashes. The byte counts cover current documents and named snapshots, excluding binary resources and database overhead. Delete individual named checkpoints only after checking the version.

Compare a checkpoint with the current draft. The trash filter lists deleted business entities. Select earlier entities to stage them with missing references, then inspect the JSON before Apply. Conflicts can require selecting related entities together. This does not roll back HSQLDB progression. On browsers supporting directory selection, opt in to separate timestamped backup files for the active project, including private resources. The permission is used for this session only. Stop folder copies when finished. Browser storage and external copies have independent retention.

### StarMade workshop and deployment

Open **StarMade workshop** next to the translation grid. The editor works offline. A local profile can supply the installed build, block IDs, blueprint grids and an optional anonymous player sample. This input cannot grant catalogue trust. The profile exporter uses **StarMade-Decoder 2.5.2** from the locked development dependencies. No SDK, Java source, world save or block textures are embedded in the editor.

From the source checkout, after building, use authorized local data. Keep the output in a private location outside the repository. The following example reads one installed blueprint and omits the player and mod mapping.

```sh
npm run build
umask 077
node tools/export-profile.mjs /srv/StarMade/version.txt \
  /srv/StarMade/data/config/BlockConfig.xml \
  /srv/StarMade/data/config/BlockTypes.properties - - \
  '/srv/StarMade/blueprints-default/Isanth Type-PNR-25-B' \
  > "$HOME/isanth.npc-server-profile.json"
```

- Replace the first dash with an authorized offline copy of a player state file to include credits, faction and creative mode. No player name, save path, inventory or raw tags are exported. Treat the derived values and geometry as private.
- Use effective merged XML and properties for a modded build. Replace the second dash with the path to a JSON array of target mappings such as `[{"modName":"Example","blockName":"ExampleSwitch","id":1234}]`. Names must match the blueprint SMBMM records unambiguously. Unknown blocks and unresolved namespaces stop generation.
- Append zero or more blueprint directories or `.sment` archives. Attachments have distinct local coordinates. Profiles accept up to 100,000 occupied cells in total. The browser reads up to eight profiles of 8 MiB each per selection. It keeps profiles in memory. Load the intended file again after reopening the editor.
- Rotate or tilt the projected grid, click a block or pick an exact coordinate from the list. Green and amber indicate active and inactive activatable blocks. Grey cells are other blocks. Apply writes literal X/Y/Z fields on the selected Blockly block. Variable-driven coordinates require manual review. Check targets resolves literal activation and observation coordinates against the selected local grid. A match does not establish a loaded in-game structure or NPC affinity.
- Load an isolated test scenario first to stage the selected grid and optional player sample. Review the JSON and load it to run. The scenario includes activatable cells only, with the simulator limit of 10,000 blocks per structure. Reusing an existing structure ID requires resolving the conflict first.
- To build a shop, pick a trusted local catalogue category and narrow the search to 1–24 available shop items. Set stock and review prices. Confirmation stages one persistent merchant offer per item on the active dialogue root. Each offer sells one unit with its own stock and a one-second cooldown. Existing stock is preserved. Apply only after inspecting the draft.
- Locate a selected node in the freshly compiled Lua or enter a one-based Lua line to reveal its mapped node. Unmapped boilerplate has no corresponding block. Log analysis lists up to 500 warnings, errors and Lua lines, with candidate source nodes for the current dialogue. Check the deployed script hash before relying on a candidate.
- For an authorized HSQLDB export, select a UTF-8 comma-separated CSV from one project schema. Use the complete column lists below. Rows are displayed locally with literal values and never executed. No database connection is required. Keep world restores coherent across HSQLDB and player files.

```text
PLAYER,QUEST_ID,STATUS,STEP,STARTED_AT,COMPLETED_AT
PLAYER,NPC_ID,SCORE
PLAYER,QUEST_ID,RULE_VERSION,INSTANCE_ID,STATUS,STAGE_ID,REVISION,CLOSED_AT
```

Inspect deployment, download the review report and export the exact reviewed script package. The report uses the CLI deployment snapshot, including SHA-256, storage scopes and declared dependencies. It lists build, catalogue and sequence warnings separately. Resolve warnings before installation. Custom Lua, engine behaviour and live state still require independent review. Changes to the current draft invalidate the review. For **StarMade-Admin**, confirm export of the selected editable Blockly workspace, limited to 512,000 UTF-8 bytes. Import that JSON in Admin's NPC editor as a draft. Verify that Admin supports the blocks and compare regenerated Lua. This operation never contacts Admin or updates a running server.

Run `npm run test:profile:geometry` after the build to compare Decoder with
**StarMade-3D 1.4.2** on synthetic segments and docked entities. The profile
keeps local game grid coordinates. The 3D inspection grid centres each axis
16 blocks lower. The test converts those positions back before comparing
block IDs and activation bits. The SDKs and Three.js are development tools.

Run `npm run test:profile:decoder` after the build to check the optional adapter with a real blueprint, a generated archive, a synthetic player and mod mapping counterexamples. The checklist and adapter are source-checkout tools.
