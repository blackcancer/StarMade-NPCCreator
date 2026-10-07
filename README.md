# StarMade NPC Creator

> Visual Lua dialog builder for StarMade NPC scripts.

A dual-interface toolkit for creating NPC dialog trees in StarMade:

- **Visual editor** — drag-and-drop Blockly workspace → live Lua output
- **TypeScript API** — fluent programmatic builder for scripts and tooling

## Current development checkpoint — 2026-10-07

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
not included in tag `v2.0.0` and does not yet run simulator scenarios. See the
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
remain separate; export has no implicit translation fallback. A versioned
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

The current qualification target is **StarMade 0.304.7**. Its legacy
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
valid paid-gate supports. On the current 0.304.7 target, the real ship/door recipe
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
native inventories and real SQL arbitration. The current development branch's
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

The editor opens as a single HTML file without a server. The current build still
loads Blockly 10.4.3 from a CDN, so it is not yet a fully offline distribution.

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

Contributor tooling requires Node **20.19+ within 20.x, or 22.12+** (Mocha 12's
supported range); this checkout is qualified on Node 20.20.2. Use `npm ci` to
install the locked test/build dependencies. The library retains
its declared Node 20+ runtime requirement; these tools are development-only.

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

- **Node.js** 20+
- Consumers need no StarMade or Java installation. The local StarMade runtime and
  source reference above are qualification-only CI prerequisites.
- The development project importer includes the pinned MIT-licensed `luaparse`
  JavaScript parser. Published v2 has no runtime dependencies. Blockly loads from
  CDN unless supplied locally; neither version requires Java for ordinary use.

---

## License

MIT
