# Changelog

## [3.0.1] - 2026-12-16

- Use Node.js 24 for development, builds and GitHub Actions. Keep the
  browser editor self-contained and the CLI independent of game libraries.
- Check block catalogs and profile geometry against StarMade-Decoder 2.5.2
  and StarMade-3D 1.4.2, including segment boundaries and docked entities.
- Recognize the StarMade 0.305.11 LuaJ compiler profile in native tests.
  Verify the JME and JSE class origins and the 200-local compiler boundary.
- Update the development dependency semver to 7.8.6 for GHSA-rfgr-cjwv-66j6.
- Make strict TypeScript checks reliable under coverage and verify backup
  directory permissions even when the test runner uses a restrictive umask.
- Document the [qualification results](docs/QUALIFICATION_030511.md),
  including all six campaigns through chapter 16 in two successive player
  sessions. Record Node 24 memory settings for the performance benchmark.

## [3.0.0] - 2026-12-12

- Keep the first minimap wheel zoom when a selection redraw is pending.
- Use the NPC block and speech bubble in the editor and README. The offline build embeds the full logo and a square favicon.
- Add server actions to all 80 chapters of the five other campaigns.
  Deploy shared derelicts with coordinates, release public cargo, relay
  sector signals, send private archive mail and treat injured divers.
- Let Juno negotiate peace and alliances in Parliament of Exiles. Authors
  can set an NPC faction to accept, require trust, refuse or use native
  diplomacy. Player factions retain control over their response.
- Keep the block palette at its opening size when zooming the design canvas.
- Add 24 editable projects with 33 recorded scenarios, including six new
  16-chapter campaigns and two LuaJava dispatch scripts. Add installed-game API checks
  for generated dialogue states and outcomes in isolated worlds.
- Let two pilots race for shared stock in Wreck race. Add a rescue route for
  pilots without the lot. Replay both routes through each campaign finale.
- Index simulated persistence reads and accept repeated canonical reputation
  and cooldown declarations when importing combined HSQLDB runtimes.
- Separate six tutorials from the project library. Add Quarantine protocol,
  The last tug and The mechanic’s debt with 48 contracts per campaign.
  Save project summaries and movable Blockly comments with the document.
- Complete File icons and separate project and save status, Lua generation
  and diagnostics across the responsive status bar.
- Open contextual help with F1 or the offline manual from the ? menu.
  Search 33 chapters and 105 block entries, enlarge annotated screenshots
  and read command hints on hover or keyboard focus in six languages.
  Correct the Say tooltip to explain the Continue button.
- Match block and category icons to the project tree, pair category markers
  with icon colors and simplify block outlines. Reduce the minimap footprint
  and group inspector fields and project actions in the right sidebar.
- Browse project ownership in a collapsible tree with single-line labels,
  keyboard navigation and locally embedded SVG icons shared with the ribbon.
- Expand and zoom the Blockly minimap, follow connections, read block labels,
  select blocks and drag the viewport.
- Resize panels directly with the pointer or arrow keys. Double-click a
  divider to reset it. Match native and Blockly scrollbars to the selected theme.
- Group commands in a collapsible five-tab ribbon. Give the canvas more room
  with a folding toolbox and move entity IDs into selection details.
- Add workspace layouts, navigation, block grouping, an interactive story graph,
  NPC and quest creation tools, project preflight and translation review.
- Add a reversible simulation lab with player profiles, branch observations,
  repeatable batches and block volume checks. Add annotated snapshots,
  selective recovery and opt-in private directory backups.
- Add local catalogue details, shop creation, blueprint grids, server checks,
  private player samples, HSQLDB CSV and log inspection. Export reviewed
  deployment packages and optional Admin drafts without network access.
- Reduce large workspace import time by sharing verified project reads
  across file selection, session creation and Blockly projection. Avoid
  re-encoding unchanged migration and capture results.
- Speed up selection in large dialogues by indexing block bindings and
  references and updating all affected buttons in place. Preserve native
  geometry checks after pointer interaction, dragging and edits.
- Import large generated Lua scripts with Windows line endings while
  preserving authored text and rejecting mixed duplicate runtime segments.
- Add `project-plan` to compare multi-NPC exports offline, including script
  and source-map hashes, storage scope, campaign, service and resource changes.
- Flag changed legacy quest keys, journal identities and reward payloads
  for persistence review even when the SQL declaration is unchanged.
- Include six migrated v2 projects and an executable two-player delivery
  scenario in the source checkout.
- Check reproducible npm archives, their contents and the extracted CLI.
  Keep game libraries and test fixtures outside the distribution.
- Automate cold and warm compilation, strict import and native dialogue
  construction across four graph shapes at 250, 1,000 and 5,000 nodes.
  Check actual file loading, graph transitions and resource release.
- Run browser test files sequentially. Record editing latency for comparison
  while retaining edit, persistence, recovery and coverage checks.
- Refresh the development dependency lock and serialization regression test.
  The production database provider remains world-bound HSQLDB.

### Development notes — Chromium responsiveness, 2026-12-11

- Index workspace blocks by type during variable synchronization and preserve
  binding and block order. Dispatch large captured projects in their own host
  task and refuse captures whose editor ownership expired before dispatch.
- Store exact undo/redo bytes in editor history and re-admit a snapshot when
  restoring it. Previous editor history entries no longer hold parsed trees.
- Avoid a repeated draft read when refreshing a catalogue without a selection.
  Preserve focused or displaced authoring panel views during paced refresh.
- Share navigation click handlers at the authoring panel level. Each button
  keeps its original entity, dialogue and project binding.
- Find changed Lua preview nodes from the nearer sibling boundary and keep
  unchanged highlighted nodes without a separate array of DOM references.
- Share exact in-memory history snapshots between the editor and project
  session. Prepare large revisions in bounded chunks and reuse unchanged
  chunks across adjacent revisions.
- Check the full project between preparation tasks and at publication for the
  authoring explorer and graph. Check renderer generation for each detached row.
- Preserve the admitted project view and exact source when recovery loads the
  same bytes, so each view read does not compare the full project again.
- Store large browser histories in separate IndexedDB entries. Checkpoint
  writes retain the twenty-entry history and reject competing revisions.
- Transfer large browser checkpoints through ordered Worker messages so that
  every history entry retains its original content during recovery.
- Preserve unchanged creation controls in large projects while rebinding them
  to the latest checked draft. Rebuild when choices, draft inputs or the DOM change.
- Recolor an isolated Lua string edit after checking the exact surrounding
  source. Retain the complete syntax markup and ordinary lexer fallback.
- Isolate the browser layout of large Lua previews in groups of complete lines.
  Preserve full source and syntax highlighting during incremental updates.
- Reuse the exact project JSON text for the CodeMirror document installed by
  the editor. Read user edits and replacement documents in full.
- Reuse unchanged CodeMirror text ranges for large equal-length publications
  with a few changed ranges while resetting selection and undo history.
- Validate the envelope and exact bytes of a save receipt against its
  dispatched, fully admitted project. Independently admit other receipts.
- Add `npm run test:performance:chromium` to measure the frozen balanced
  workloads in offline Chromium. Release qualification requires the
  functional checks and coverage. Timing results are recorded for comparison.

### Development notes — SDK interoperability, 2026-12-11

- Add a local qualification command for Decoder 2.3.0 catalogue parity and
  StarMade-DB 2.1.0 read-only inspection of disposable NPC Creator HSQLDB data.
  The fixture exercises generated scalar and batched Lua under installed LuaJ
  and checks committed player data and transaction rollback after reopening.
- Include warmup outcomes in compiler and import qualification. Rejected or
  non-deterministic warmups invalidate a run. Warmup times stay outside the
  reported warm percentiles.

### Development notes — bounded scale and SQL profiles, 2026-10-09

- Observe actual native hooks and per-invocation tables directly on every one of
  the twelve original graph workloads: 252 complete opens, original independent
  graph/FSM checks, live-owner control and explicit release. Construction tables
  and factory owners collect while the dialogue remains live; actual native
  hooks and root invocation owners collect only after release. Three deliberate
  blind/pinned-resource controls are refused. Original Lua is byte-identical;
  this external investigation fixture does not add a Java/source dependency to
  the application or constitute global-heap, CI-coverage or performance acceptance.

- Separate large browser persistence jobs from their committing UI task after
  retaining session, selection and pending-save ownership. Preserve every manual
  checkpoint, complete storage/receipt admission and retirement drain; scheduler
  refusal never grants manual-storage permission. All 765 project assertions and
  101 required files pass the original per-file 100% coverage gate. Complete
  three-tier native comparisons, eight interaction stages and six advanced
  examples match C7. This is correctness qualification, not a proven performance
  gain: single diagnostics remain above the frozen responsiveness budget.

- Requalify all twelve original graph tiers/topologies against the installed
  native constructors/FSM and isolated HSQLDB maximum-table batch profile.
  Every topology/tier collects twenty retired per-open cohorts and preserves
  an active owner before explicit release. All 37 controls pass, including the
  unchanged 22 LuaJ limit outcomes. These are sampled-owner and compatibility
  results, not independent hook/table/global-heap, live-world or latency proof.
  Reject two new layout trials; preserve complete native disclosure metrics.
  Correct the ASCII anchor explanation without changing executable code:
  equivalent full-input matchers show no meaningful primitive median gain.

- Pass the actual codec-owned read into complete dialogue diagnostics and the
  authoring index without repeating raw admission or freezing old descendants.
  Pin JSON parser, UTF-8 and canonical-prefix invocations after reproducing a
  mutable `Reflect.apply` counterexample that fabricated native provenance.
  Keep foreign data unfrozen, complete fallbacks and all publication guards.
  All eleven final correctness controls pass on the 559-file cohort: 2,268
  runtime, 761 project and 128 authoring assertions; all seven required coverage
  scopes are 100% per file with zero skips. Preserve the interrupted security
  campaign and original authoring coverage FAIL; strengthen the actual pre-yield
  graph test, not the program, oracle, timeout or exclusions. Complete native
  tiers, eight interaction stages and six advanced locale cases match. Seven
  current-build offline screenshots are captured. The 5,000-node comparison
  pauses for 497.0 ms; a separate full traced sample pauses for 479.8 ms. Neither
  qualifies p95, responsiveness, packaging or release.

- Reuse a complete immutable draft read only through private raw-codec provenance
  and exact original/canonical bytes. Retain complete admission after changed
  providers or source, for foreign DTOs/custom loaders and JSON-normalized negative
  zero; reject incomplete host freezing. Keep all live workspace/business guards.
  All eleven correctness controls pass on the final 559-file cohort, including
  2,259 runtime and 754 project assertions, with all seven required coverage scopes
  at 100% per file and zero skips. Preserve the first test-only coverage failure;
  strengthen actual positive controls without changing product code or oracles.
  Full native tiers, eight interaction stages and six advanced locale cases match.
  The 5,000-node single-sample pause is 523.5 ms; exact-source profiling retains
  full native equality but does not qualify p95, L14, packaging or release.

- Discover simulation controls from the complete live Test panel and avoid
  redundant disabled/stale/style writes while repairing actual foreign changes.
  Own large primitive capture input before its separate admission task; retain
  accessor/inherited ports and every live business/workspace guard. Normalize
  advanced-example presentation through native Blockly without changing original
  sources, business data, retained block identities or explicit compatibility Lua.
  Keep custom Lua outside typed compilation/simulation. Strengthen cancellation
  assertions at the actual admission quantum. All eleven final correctness
  controls pass, including 2,248 runtime and 743 project assertions; all seven
  required coverage scopes are 100% per file with zero skips. Complete native
  tiers, eight interaction stages and six advanced-example locale cases pass.
  Earlier identity and coverage failures remain preserved. The 5,000-node single
  sample still pauses for 498 ms; no p95, L14 or release admission is claimed.

- Own complete row keys/stamps during paced preparation instead of serializing
  them again at publication. Keep private descriptors separate from retained
  builder arguments; still repair actual detached/foreign DOM and duplicate
  occurrence order. Stamp all displayed inspector references, including changed
  labels, without encoding unrelated global references. Fix stale renamed-choice
  labels and retain native/focused-control/business guards. Complete native and
  eight-stage interaction comparisons pass. Nine correctness controls pass;
  the full unchanged runtime repeat passes 2,238 assertions after one preserved
  original 10-second English-example timeout. Required per-file coverage is 100%.
  The 5,000-node single-sample pause remains 564 ms, not significant speedup,
  p95, timing-stability, L14, package or release admission. Consolidate the README
  status; retain detailed historical measurements in the performance evidence.

- Use strict complete-run ASCII transport checks without sampling or a permissive
  trailing-line-separator anchor; preserve exact Unicode encoding and refusal
  order. Join optional owned asynchronous preview preparation before fresh full
  business reads and compilation; synchronous hosts retain their existing API.
  Reject both non-improving CSS-containment trials. All original complete native
  and eight-stage interaction oracles match. Nine original correctness controls
  pass; the full runtime control passes on an unchanged repeat after one original
  10-second example-test timeout, whose failure remains preserved. Required
  per-file coverage is 100%. The 5,000-node sample still pauses for 536 ms;
  timing stability, L14, packaging and release are not qualified.

- Pace complete text refreshes through owned preparation, detached option/field
  publication and full reporting phases, retaining every full live business
  guard. Join asynchronous Lua rendering and its two owned frames; read current
  scroll only at the unchanged synchronous renderer. Retire old frame tasks and
  publication authority on cached-page suspend and terminal disposal. All ten
  current correctness controls pass at unchanged per-file 100% coverage. Native
  comparisons now additionally assert the entire changed text-panel HTML and
  actual control values at all three original tiers and eight real interaction
  stages. The 5,000-node single-sample pause remains 544 ms, not a demonstrated
  responsiveness improvement, p95, L14, package or release acceptance.

- Separate large private native JSON parsing from its complete safety walk only
  after parser selection and complete tree ownership. Retain the original loader,
  immediate refusals and changed-provider detachment; reject the earlier pre-parse
  pacing regression without changing the existing recovery oracle. Narrow private
  explorer/graph descriptors to all actual DOM dependencies, not business indexes
  or visible content. Reuse weak function fingerprints only with the unchanged
  intrinsic source reader while retaining fresh effective-provider checks. All ten
  current correctness controls pass at unchanged per-file 100% coverage. Complete
  native data, all authoring HTML, acknowledged saves/history and eight actual
  interaction stages match. The 5,000-node single-sample pause remains 566 ms,
  above 100 ms, not percentile, L14, package or release acceptance.

- Prepare every NPC/quest/service/trade creation form off-DOM and repeat the
  full live business guard before paired-panel publication. Preserve focused
  controls, stale-form refusal and invalid JSON recovery. Join late publication
  cancellation inside its exact private-marker boundary; foreign same-message
  errors still propagate. Release serial storage results while retaining native
  receipts and caller-held values. Reject the regressing frozen-row experiment
  and retain the original renderer. All ten grouped correctness controls pass
  with unchanged per-file 100% coverage; complete native data/control oracles and
  real pointer interactions match. The 5,000-node sample still pauses for 592 ms,
  not a demonstrated speedup, L14 or release acceptance. Two local 2.0.0 archives
  match byte-for-byte and their extracted CLI passes the three corpus tiers and
  an asserted two-player simulated scenario; this is L15-A preparation only.

- Move browser project IndexedDB operations into one owned offline Worker,
  preserving the existing database/schema, strict transaction completion,
  revision CAS, checkpoint history and acknowledged navigation. Fresh host
  admission still checks receipts and input; startup refusal and modified host
  storage keep the original port. Never automatically replay an uncertain
  mutation. Drain already-owned saves before UI transport retirement. All ten
  grouped correctness gates and unchanged per-file 100% coverage controls pass;
  complete native checkpoints and real pointer interactions match. The complete
  5,000-node single-sample pause falls from 806 to 652 ms, still above the fixed
  responsiveness target. This is not L14, integrated or release acceptance.

- Read exact compact JSON byte counts only inside the complete private native
  parser walk; compare every canonical pretty-text token before the unchanged
  whole-tree encoding fallback. Keep mutable DTO encoding, admission/error
  ordering, pacing, provider refusal and frozen publication unchanged. Load
  without requiring TextEncoder in minimal hosts. Clip admissible offscreen
  descendants beneath explicit native display without changing inline priority.
  Qualify all ten grouped correctness gates on the same 555-file cohort at
  unchanged per-file 100% coverage. Complete native/project/Lua/HTML and actual
  pointer-drag oracles match. The separate 5,000-node sample pauses for 559 ms;
  L14 responsiveness, offline release and integrated qualification remain open.

- Own maximal offscreen native SVG painting through scoped attributes, without
  changing native models, geometry, inline visibility/collapse or serialization.
  Restore complete SVG before native pointer handling and throughout real drag;
  release hooks/rules on retirement and withdraw for changed/custom providers.
  Qualify all ten grouped correctness gates at unchanged per-file 100% coverage,
  complete native/project/Lua/HTML oracles and actual pointer-drag parity.
  The 5,000-node single-sample pause falls from 1,090 to 586 ms but remains above
  the frozen responsiveness target; L14 and release qualification remain open.

- Share one controller-owned initial native workspace read across changed-only
  asynchronous capture and its complete no-op check; retain both fresh actual
  workspace publication checks and synchronous unchanged-event behavior.
  Register the complete job before computation, including reentrant UI retirement.
  Build identical ordered creation options once per render batch with native
  clones and release templates afterward; preserve fresh controls, unresolved
  references, exact native text and stale-form refusal. All ten grouped
  correctness gates pass at unchanged per-file 100% coverage. Full native,
  JSON, Lua, highlighted HTML and creation-control oracles match; single-sample
  latencies remain above the frozen responsiveness budget, not L14 acceptance.

- Prepare complete authoring indexes and selected-dialogue diagnostics through
  owned cooperative raw-byte reads. Bind publication to actual private controller
  ownership, complete source bytes, selection and operation; retire stale reads,
  panels and buttons without replacing normal checked synchronous controls or
  legacy host behavior. Keep the public synchronous compiler and all native
  geometry, serialization and persistence contracts unchanged. All ten grouped
  correctness gates pass with unchanged per-file 100% coverage requirements;
  whole-editor responsiveness and integrated release remain unqualified.

- Prewarm complete raw-byte draft admission with the existing cooperative
  loader before rendering panels. Retain full live JSON/workspace/owner guards
  and custom-host behavior. Derive translation reports from the private admitted
  snapshot, without another unused mutable clone; public mutable DTO reports
  and updates keep complete admission. Whole-editor oracles match; L14 remains
  open. All nine grouped correctness gates pass with unchanged per-file 100%
  coverage requirements; this is not frozen-budget performance acceptance.

- Record and reject two cooperative JSON-encoding trials: complete native byte
  oracles pass, but the integrated 5,000-node editor remains slower. Preserve
  their evidence and restore the preceding qualified implementation without
  claiming a component-only responsiveness gain as L14 acceptance.

- Publish complete Lua previews incrementally, retaining unchanged highlighted
  nodes and avoiding full-output parsing on small edits. Preserve exact legacy
  highlighting, parser normalization/errors, foreign-mutation invalidation,
  BFCache ownership and terminal observer retirement. Add a mandatory per-file
  100% coverage gate for the renderer, unchanged colorizer and assertions.
  Complete native/project/Lua/HTML oracles remain identical; L14 remains open.

- Avoid unused mutable whole-project copies for catalogue reads and
  package/staging/apply guards. Recheck the complete live JSON/workspace and
  ownership at every boundary; retain independent mutable public edit DTOs.
  Verify complete keyboard replacement against the native textarea, including
  full-document selection at virtualized viewport boundaries. L14 remains open.

- Use a locally bundled CodeMirror plaintext textbox for complete readable
  project JSON, retaining native textarea fallback. Read the current complete
  immutable editing document, preserve unapplied/focused drafts and unchanged
  selection, reset obsolete snapshot history and retire the view/cache together.
  This presentation change does not admit project data or qualify L14 budgets.
- Preserve native ordered connection databases without reinserting identical
  tracked coordinates when their Y position has no tie. Own only qualified
  rendered instances; delegate changed/accessor/exceptional providers and
  membership failures. Retire methods on removal/disposal and prove collection
  of removed blocks/connections while the actual workspace remains alive.
  Whole-editor responsiveness remains separately unqualified.
- Index pinned native Blockly neighbourhood searches per workspace, retaining
  every candidate and the native tie/traversal order. Invalidate before all
  native insertions/removals; preserve foreign providers and retire derived
  indexes on page disposal while retaining BFCache ownership. Whole-editor
  responsiveness and integrated release qualification remain open.
  Delegate accessor/inherited coordinates without extra getter evaluation;
  preserve native results and side-effect counts for dynamic providers.
- Bind capture and preview Worker callbacks to their transport instead of the
  last completed job. Preserve immutable requests, complete protocol checks,
  revision/cancellation guards, idle Worker reuse, identical fallback and the
  one explicit preview cache. Verify request collection with actual Chromium
  Workers and canonical replies; disposal releases the preview cache as well.
- Verify large saved Blockly presentations through the complete owned capture
  Worker in open, selection and undo/redo. Snapshot before awaiting, admit the
  returned project completely on the host and compare every business semantic
  and block binding before using the original view. Keep ordinary reconstruction,
  opaque/service-draft refusals, actual workspace/JSON ownership, staged native
  replacement and persistence unchanged; cancel verification with UI retirement.
- Migrate large initial Blockly imports in the owned headless Worker, retaining
  the identical complete local fallback. Bind pre-admission work to the live UI
  and editor generation; retire it on newer imports, edits and disposal. Admit
  returned raw projects normally and preserve exact authored-source recovery,
  semantic projection, service/persistence guards and durable save boundaries.
- Pace large JSON project selection with fresh complete admission and live
  ownership checks. Retain actual workspace/JSON checks at publication boundaries
  without repeatedly serializing the rendered workspace at every work quantum.
- Reduce temporary allocations in complete JSON/tree/schema inspection with
  invocation-owned parallel stacks and one schema diagnostic callback per walk.
  Preserve descriptor safety, full limits, traversal/refusal order and paced
  inspection of every value; no validation receipt or permission cache is added.
- Prepare complete authoring panels in paced detached chunks with guarded
  publication, unchanged row identities and current focus/scroll preservation.
  Retire stale preparations and bind navigation buttons to their actual
  project/dialogue owner. Use owned MessageChannel task yields with a timer
  fallback and exact port/callback cleanup. Frozen responsiveness remains open.
- Retire project UI listeners, queued yields, file reads and captures together.
  Join already-started saves without late DOM publication, retaining successful
  durable writes. Cancel owned view tasks without waiting for a closed scheduler;
  preserve the synchronous view-disposal contract. Require strict unhandled-
  rejection checks in runtime/project/authoring/simulation qualification.
- Embed pinned public Blockly in the browser build; package its media and
  third-party notices locally, remove external font/CDN loading and disable
  editor sounds. Qualify fresh offline file opening and Worker/storage fallbacks
  separately; deterministic CLI/archive and integrated release remain open.
- Reserve canonical immutable checkpoint preparation for session startup. Keep
  full independent ordinary receipt admission without formatting/freezing an
  unused session snapshot; preserve exact envelope ownership and CAS guards.
- Create large browser sessions from fresh complete raw-text admission and its
  privately frozen canonical snapshot. Restore checked checkpoints from that
  invocation's canonical bytes, without replaying synchronous mutable-DTO checks.
  Keep public DTO serialization, saved receipts, CAS and live migration checks.
- Close application-owned Blockly 10.4.3 text-width cache and resize phases on
  serializer failures, preserving borrowed caches and the caller's event context.
  Bind the pinned minified capture Worker dependency before jobs; custom public
  loaders remain delegated. This corrects resource ownership, not L14 latency.
- Stage serialized capture candidates in their owning session, with full fresh
  admission, detached immutable data and generation-bound commits. Recheck live
  service rules, reviewed migrations and editor namespaces before adoption;
  preserve mutable public updates, exact history and durable CAS receipts.
- Reconcile complete highlighted Lua against actual DOM nodes, retaining exact
  unchanged prefix/suffix nodes during local edits. Keep large replacements as
  one DOM operation and avoid live NodeLists during mutation. Full output,
  escaping, diagnostics and scroll preservation remain required; no L14 budget
  acceptance is inferred from this implementation.
- Reconcile the complete actual translation option list and attach changed rows
  once through an off-DOM fragment. Preserve unchanged option identities, input
  selection and report text; repair foreign DOM mutations without render stamps.
- Pace large storage input, checkpoint reads and session receipt checks outside
  IndexedDB transactions. Recheck every actual envelope field/current/history
  byte plus revision in the final strict transaction before write or navigation.
  No transaction keep-alive, caller receipt or cross-operation permission cache;
  complete admission and independently validated session receipts remain required.
- Pace complete large raw-text admission with shared tree, schema, semantic and
  freeze walkers. Keep private parser ownership, exact canonical bytes and live
  session/service migration authorization; cancel changed capture ownership and
  verify the actual full workspace before adoption. Small documents retain the
  existing synchronous pre-await contract. Input budgets remain unqualified.
- Ignore an export-locale change when it already equals the committed locale.
  A repeated native blur event must not reopen the project, create a checkpoint
  or replace a newer central-text/JSON draft. Real locale changes retain the
  ordinary project admission and missing-translation diagnostics.
- Pace host capture admission and complete project-panel refreshes with browser
  tasks. Recheck live owners, generation, full bytes and actual workspace before
  adoption; preserve ordinary service/history admission. Internal rendering uses
  an immutable capture view while public results remain detached. Await every
  panel before preview completion and rebuild cancelled views after BFCache
  restoration, including unchanged business bytes. Keep save readiness pending
  through complete preview/panel publication, including reopening known saved
  projects; do not grant manual storage backup on publication failure. Disable
  stale simulation execution immediately without replacing fixtures or reports.
  Frozen L14 gates remain open.
- Keep complete dialogue option DOM identities and avoid unchanged input,
  project JSON and diagnostic text writes on autosave acknowledgement. Compare
  actual controls on each refresh, repair foreign rows and preserve selection,
  unapplied JSON, fresh editability and the complete live-workspace view guard.
  This does not qualify the frozen performance or release budgets.
- Decode normally bounded JSON text through a private native-origin walk,
  preserving finite numbers, unsafe keys, object/depth limits and compact-byte
  checks without per-object descriptor maps. Mutable DTOs and replaced parser
  or descriptor primitives retain full generic inspection, host errors and the
  original parser receiver. Shape/semantic admission stays fresh on every load.
- Avoid impossible different-tree neighbour searches on an actual single-tree
  Blockly SVG workspace. Keep native bump timers, event groups, pending IDs and
  multi-root displacement. The private hook is strictly pinned to Blockly 10.4.3;
  custom/unknown engines retain native behaviour and teardown releases ownership.
  Audit current descendant methods before skipping recursion, preserving custom
  child callbacks and accessors without treating prior registration as permission.
- Retain the privately parsed and normally checked candidate as the immutable
  current session snapshot after canonical adoption. Identical bytes preserve
  read-view identity, but every update still admits its candidate and advances
  edit authority. Mutable public copies remain detached.
- Avoid ambiguous UTF-8 buffer allocations for wholly ASCII documents, scanning
  the complete string including control characters. Non-ASCII and non-string
  callers retain the exact encoder path; project byte budgets are unchanged.
- Offer deeply immutable exact-byte session/business views to read-only editor,
  authoring, text/catalog and simulation consumers. Keep mutable detached public
  copies, fresh live workspace/JSON-base guards and ordinary edit admission;
  borrowed views cannot become edit tokens or reusable permissions. Legacy hosts
  retain their live detached-read fallback.
- Reuse module-private stateless schema patterns and inspect each complete own
  descriptor map once. Keep fresh value checks, exact diagnostic paths and all
  unsafe-property, object/depth and byte-budget refusals.
- Decide project UTF-8 budgets from exact UTF-16 lower/upper bounds when possible;
  encode the ambiguous interval as before. Unicode, lone surrogates and compact
  export fallback keep the same byte-limit decision without a byte-array cache.
- Capture all authoring-panel focus/scroll positions before changing their rows,
  and restore them after the complete render. Preserve all rows, navigation and
  live edit guards; the frozen performance/release gates remain open.
- Reuse privately admitted session candidates at commit, retaining complete new
  admission, service/history authorization and generation/identity checks. Public
  snapshots stay detached; imports, recovery and store receipts remain checked.
- Update complete explorer/graph row descriptors incrementally, preserving owner,
  order, duplicate occurrences and first-focus targets. Unchanged rows avoid DOM
  replacement; foreign/detached rows and failed partial renders cannot be reused.
- Reuse one private exact-byte business-draft admission result, with detached
  projects/diagnostics and compact session-local CAS tokens. Keep actual live
  workspace, identity, draft-base and normal edit/service authorization checks.
  Use immutable reference identities, not colliding cross-editor ordinals.
- Refresh text forms and reports from one guarded snapshot; restore navigation
  focus through first-occurrence render maps without scanning large DOM lists.
  These view optimizations do not qualify frozen performance or release budgets.
- Move full workspace capture to a separately owned, locally embedded Blockly
  Worker. Retain host admission, namespace/service guards, history and six-locale
  synthetic labels; blocked transports use the same checked local capture.
- Await current capture before preview, supersede it for synchronous exports and
  recapture on cached-page restoration. Share only identical in-flight complete
  inputs, and skip unchanged autosave panel refreshes without replacing admission.
- Compare exact real Worker capture on all twelve fixed graphs and all shipped
  six-locale examples. Whole-lot performance and release gates remain open.
- Reuse one session-owned read snapshot for exact serialized bytes, returning
  detached public copies; keep import/update/recovery admission unchanged.
- Index workspace/context merges, projection references, display comparisons,
  overview edges and privately admitted simulator nodes without changing
  collection order, business authority or mutable world lifecycle checks.
- Record single-sample browser diagnostics with unchanged complete workloads;
  the 5,000-node observation still times out and the 100-ms interaction budget
  remains unqualified. These are development changes, not release acceptance.

- Integrate bounded native construction and strict complete graph imports above
  the former LuaJ local-variable boundary. Retain shared display/quest/paid-route
  identities through real Blockly/project round trips; unknown source stays blocked.
- Add immutable Worker previews, semantic edit coalescing, revision cancellation,
  an exact-snapshot owned cache and checked local/file-open fallbacks. Main-thread
  capture/projection and the frozen input-response budget still require acceptance.
- Add explicit typed JDBC read batches while preserving default public compiler,
  project/package and direct API/visual byte/source-map contracts. The editor opts
  in consistently; CLI exports use `--batch-sql-reads`. Recheck world-bound identity,
  schema and legacy data on every open, without shared caches or effect replay.
- Protect private persistence function/driver/schema/transaction names against
  custom-hook replacement. Retain incompatible originals with blocking diagnostics,
  not silently renamed code. Native HSQLDB write-loss counterexamples qualify the guard.
- Record same-environment SQL before/after counts and the observed warm-memory
  latency regression. Combine all twelve complete tier/topology graphs with the
  maximum 128 custom tables in actual LuaJ/native FSM checks. These scoped results
  do not close L14, offline packaging, final native qualification or publication.

### Development notes — bounded sequences, 2026-10-07

- Integrate the L13 typed bounded-wait contract across shared IR/input, fluent
  authoring, project data, Blockly, strict Lua import, source maps and FIFO
  simulation. Keep legacy unbounded drafts and unsupported background/durable
  schedules export-blocked; native output uses the installed game libraries only.
- Preserve the native on-entry state and each generation's owned queue/receipt.
  Qualify actual close/disconnect/unload/death/disappearance/reopen, zero-gravity
  movement/arrival/door effects and real missing-effect controls with correlated
  native logs. Sampled weak-reference collection does not claim a global heap bound.
- Qualify a real pending-wait native save/restart: no old-generation continuation,
  preserved NPC script and both player balances, then a new bounded timeout.
  Preserve failed preparation/transport-sensitive reports and freeze the complete
  successful evidence between exact journal cursors.
- Correct independently reproduced authoring defects: retain shared terminal
  identities when editing wait outcomes, and declare persistent predicate storage
  dependencies in the direct generator as well as workspace compilation.
- Post-review runtime: 1,894 passing tests, 221 files, required 100% lines/branches.
  Complete all twenty package gates in scoped campaigns, including 279 native
  runtime cases, and independently accept the documented L13 development scope.
  This is not a reconstructed single-command qualification, versioned release
  or hosted deployment. L14–L16 and the optional connector remain separate.

All notable changes to StarMade-NPCCreator are documented in this file.

### Development notes — shared core

- Add mandatory `test:services:native`: five-family installed graph construction
  with distinct hooks for two NPC definitions/two players, exact native merchant
  prices/stocks/cooldowns/replays/reopen, crossed delivery/reward receipts and
  old callbacks against fresh occurrences. Execute actual recruitment with two
  creature UIDs, installed faction/roster APIs, refusal/duplicate/full outcomes
  and native player-tag save/reload. Detect a deliberately wrong price through
  the independent saved-balance oracle. Add an original physical toll fixture for
  actual queue consumption, explicit confirmation, generated segment saves and
  read-only disk reopening, with its own blocking Java line/branch gate and a
  suppressed-writer counter-test. Integrated qualification and live lifecycle
  acceptance remain open; no test double is claimed as the native world effect.
- Preserve disabled/detached central services as inert v1 authoring drafts under
  the former node ID, including derived stock initializers. Require unique visual
  bindings and retained migration identities; reject missing/replaced/ambiguous
  blocks and forged marker metadata. Recover lost/hostile caches only through
  semantic and binding recapture proofs. Keep disabled roots non-executable and
  refuse stale action fields after explicit parameter/pin changes until corrected.
  Index inert references in the inspector and exercise actual offline
  disable/undo/redo/reload/reactivate events. Add an executable simulated reuse
  matrix for all five service families over two NPCs/two players, preserving
  intentionally shared central quest receipts without repeated effects.
- Add structured merchant offers: explicit typed conditions, current-binding
  insert-if-absent stock preparation, pinned purchases and distinct authored
  refusal leaves with optional same-dialogue player choices. Keep existing zero
  stock, committed replays and ambiguous-effect reconciliation semantics; no
  automatic refund/retry or implicit world-data migration. Prefix namespace keys
  as well as instance keys so identical shop literals cannot leak stock across
  distinct namespaces. Preconditions remain explicitly non-atomic with purchase.
- Add six-language trade creation, complete planned-term previews and recoverable
  malformed/stale/refused forms. Retain both central service references through
  genuine Blockly projection, edits, history and reload. Emit canonical typed
  condition markers consistently, preserving semantic source-map offsets.
- Require `test:trade:native` in sequential qualification. Six isolated native
  hook/LuaJ/file-HSQLDB scenarios cover last-unit competition, replay/cooldown,
  stock zero, false conditions, post-effect ambiguity, SQL failures and namespace
  sharing/isolation. Independent Sol review approves this bounded composition,
  not full L12/G5, live lifecycle, release or engine-source coverage.

- Add central dialogue text editing and version-one translation reports, with
  explicit chosen export language, native placeholder/type/arity checks and no
  fallback or inherited-property translation lookup. Invalid forms/semantic
  translations remain repairable project drafts and cannot silently compile.
- Preserve shared consumer IDs and invalidate all affected caches. Dynamic
  target text now controls both emission and semantic-cache comparison; read,
  transform, duration and target changes remain meaningful. Give the synthetic
  dynamic Continue choice its owning block origin so complete displays recapture.
- Add a first-party `localized-welcome` 1.0.0 sample in six languages, executable
  simulation fixtures and `test:texts:native` in the sequential release gate.
  Add the `localized-balance` 1.0.0 sample with translated waiting/continuation
  controls, typed native credits, independent two-player native message arrays
  and offline browser edit/reload coverage. Complete L12/L16 acceptance remains open.

Current branch: `Update3.0.0`. L07 integrated qualification and independent review
are accepted on the frozen candidate. The complete sequential gate passes 1,129
application tests, seven browser tests, seven native examples, 248 runtime
scenarios and all contracts, with required per-file 100% lines and branches.
This final receipt supersedes the incremental pending statuses retained below.
L08 now closes G3 on a frozen integrated candidate: 1,489 application tests,
the separate 359-test project gate, 12 real-browser scenarios, seven native
examples, 248 runtime scenarios and all contracts pass, with all required
per-file metrics at 100% and no browser/native skips. Independent review accepts
the final migration/security boundaries. The historical intermediate receipts
below do not supersede this final result. L09 D/L10 are qualified by the newer
receipt below. L11's development/native-representative scope is now qualified:
1,699 application tests, 410 project tests, 18 browser recipes repeated three
times and 278 native runtime scenarios pass with required per-file 100% metrics.
The navigation migration and complete save-receipt ordering are independently
reviewed. L12–L16, new-feature live acceptance
and publication remain open; the package version and hosted interface are unchanged.

- Begin the L12 resource-backed catalog API. Join authorized XML block keys to
  Java-properties numeric IDs with bounded parsing and explicit duplicate/missing
  mapping refusals. Retain full build/config fingerprints and distinguish present,
  deprecated, removed and unclassified entries. Persist only derived private
  metadata through the existing project backup resources; never copy configuration
  sources, textures or Java. Item selection requires an independently captured
  derived-resource fingerprint as well as both source hashes, preventing forged
  IDs and promoted availability after a saved resource is rewritten. Add synthetic
  fixtures and read-only installed-config qualification. L12 services/authoring/
  localization and overall lot acceptance remain open.

- Add the private catalogue inspector, explicit authorized local file/build
  import, inert name/key/numeric-ID search, availability/shop filtering and
  independently verified ID selection. Persist derived bytes and independent
  source-import receipts in a separate content-addressed IndexedDB store without
  rewriting existing project/navigation/history/recovery databases. Keep engine
  mismatches visible; target changes require an explicit checkbox. Add complete
  resource-backed `.npc-backup.json` import/export and private-byte consent,
  including lossless retained-original export and manual replacement checkpoints.
  A restored backup cannot grant itself source trust. Refuse corrupt/missing
  resources, asynchronous stale operations, stored privacy downgrades and
  contradictory same-hash aliases before partial writes. Provide all catalogue
  labels in the six existing interface languages and synthetic modded-catalogue,
  storage/refusal/race and real offline Chromium recipes. This is not complete
  L12/native/live or release acceptance.

- Add the data-only binding/revision foundation for recruitment, merchant, toll,
  delivery and reward-claim services. Derive typed inputs/results/effects from the
  existing action registry and reject executable inputs. Merchant instance keys
  use an injective prefix; namespace sharing is explicit. Publish revisions under
  fresh IDs/increasing versions without modifying existing pins, and migrate only
  explicitly selected unchanged instances after exact semantic-diff comparison.
  Preserve NPC/scope identities, reject stale or partially invalid batches and
  invalidate only affected authoring caches. Integrate exclusive central service
  references with project compilation, campaign-purpose/actor/scope checks,
  native-package dependency closure and checked Blockly editing. Retain pins and
  references rather than saving flattened action copies; retain inactive services
  as central drafts and refuse unrepresentable captures before opaque replacement. Include service/quest/
  transition inspector references and owning-block provenance for pending toll
  choices. Add a two-player installed-runtime delivery/reward service recipe.
  Refuse browser Lua export from an uncaptured visual edit, with an offline
  two-NPC service/reversal/reload/package-download counter-test.
  Add service input/revision/migration inspectors in all six interface languages.
  Retain malformed revision text and future migration inputs in the recoverable
  project draft, while requiring fresh review after reload. Guard whole-project
  JSON/session/controller edits against published-rule replacement, unreviewed
  repinning and owner/address reassignment. Preserve retired instance identities
  to prevent delete/save/recreate reuse. Validate actual saved-history projections
  before Blockly replacement, allowing appended view receipts but never changed
  business rules or rewritten originals. Add real browser selective-version
  migration, cacheless restoration, stale/forged history and atomic-refusal tests.
  Add initial module publication and complete service attachment forms in all
  six locales, with explicit NPC/dialogue/menu/namespace ownership, typed literal
  inputs, exhaustive authored result leaves and persistence-feature consent.
  Preserve malformed form text and old pins; create only fresh identities without
  executing world effects or initializing stock. Separate paid activation's
  result-1 text through an optional Blockly port; old workspaces retain their
  result-0 fallback, while explicit confirmation/result guards stay enforced.
  Compare admitted persistence declarations in their decoder's canonical order;
  never ignore feature, schema or scope changes. Retain read-only protection for
  shared effectful graphs that cannot be represented bijectively. Name HSQLDB
  consistently in toolbox labels and persistence tooltips, preserving historical
  block IDs. Strengthen the browser field-edit acknowledgement without changing
  expected dialogue text or native outcomes.
  Disabled-service drafts and full native/template acceptance remain open;
  structured offers and dialogue localization are covered by the newer entries
  above. This does not close L12.

- Preserve the exact project/dialogue selection in a strict IndexedDB navigation
  transaction instead of relying solely on localStorage. Upgrade browser storage
  without rewriting existing checkpoints/history or legacy recovery. Serialize
  complete save/navigation receipts; refuse malformed or dangling cursors and
  retain unsaved status on navigation failure. Add migration, pending/failure,
  stale-receipt and six-locale reload regressions with deliberately lost hints.
  A standalone Chromium fixture reproduces hint loss while IndexedDB survives;
  no timeout, expected business result or coverage threshold is relaxed.

- Extend the native campaign qualification corpus as one lifecycle/objective/
  concurrency/crash group. Assert all repeatability policies and exact controlled
  cooldown thresholds, per-player prerequisites, aggregate item withdrawals,
  held-item and credit thresholds, stable display-name changes and inert replay.
  Exercise real Java threads at four durable journal boundaries and thirteen
  abrupt JVM exits, then reopen HSQLDB and native player files in independent
  processes. Reassert the complete progression/reputation/economy tuple and
  durable reconciliation locks; an ambiguous operation never grants a second
  reward automatically. Add actual partner/affinity geometry, rotated/translated
  ships, rounding thresholds and invalid-context refusals, plus duplicate/fresh
  racing starts and cross-quest admission with independent reopening. Keep live-
  game acceptance explicitly separate. No engine Java source is copied or distributed.

- Connect central dependency manifests to individual project Lua exports and
  add all-or-nothing `compileProjectPackage` / `project-pack` / offline browser
  script collection exports. Compile every required NPC dialogue from one snapshot
  and locale; refuse unavailable modules/events and partial output. Preserve both
  source maps and existing CLI files. Use case-folding-safe lowercase-base32 script
  paths. Never include original backups, view metadata or resource bytes; explicitly
  limit inspection to declared dependencies. Add six-language package chrome and
  real download/CLI/installed-LuaJ syntax assertions. Not a deployment receipt,
  L15 distribution archive or complete L11 native qualification.

- Begin L11 with closed versioned campaign rules, explicit stages/objectives/
  transitions, project-wide shared quest addresses and NPC-definition ownership.
  Diagnose unreachable/terminal-free graphs, effect receipt cycles, broken
  references, ambiguous addresses and prerequisite cycles without remapping
  legacy quests. Add dependency manifests for other NPCs, pinned modules,
  resources and extension events. Add pure effect-boundary plans with occurrence,
  invocation and decision identities, replay/refusal guards, abandonment,
  repeatability and cooldowns. The new per-file 100% campaign gate is mandatory;
  pure plans remain data-only. Connect central declarations and typed transition
  references to the shared IR/compiler, world-bound HSQLDB, the existing player
  effect journal and native checkpoints. Reuse the existing simulator world and
  journal rather than create a second interpreter. Preserve stable NPC reputation
  reads and create-time occurrence attachment, refuse silent rule migrations and
  keep ambiguous partial effects behind the common player barrier. Targeted
  installed-engine recipes check construction, two players, cross-module handoff,
  refusal/replay, lifecycle guards and coherent disk reopen. Native stage cycles
  remain blocked without a qualified fresh-decision identity. A standalone
  dialogue cannot invent missing campaign NPCs or legacy definitions.
  Context-aware IR migration preserves central owners and other NPCs, retains
  identical shared text identities, rejects conflicting aliases/inter-NPC text
  changes and stale legacy reference maps, and snapshots input before allocators.
  Mandatory same-project editing guards also protect quest owner addresses, keys and
  legacy/structured profiles independently of dialogue namespaces. Per-file
  campaign/runtime coverage gates supplement the existing gates. Add the
  development Blockly central-transition reference block, shared project context,
  all six interface translations, saved-view editing/reopening and undo/redo.
  Keep invalid disabled references as recoverable drafts without runtime rules,
  retain opaque recovery sources after repair and require both central outcomes
  even at the native backend boundary. Add the central quest inspector for all
  closed stage, prerequisite, objective, reward and transition properties, with
  inert localized controls, qualified nested cross-references, explicit application
  and shared recoverable JSON drafts. Reject detached/stale controls, uncaptured
  Blockly changes and implicit draft rebasing without losing the current JSON.
  Existing storage identities remain immutable; deleting components leaves visible
  blocking references instead of rewriting progression. Add explicit append-only
  NPC/quest commands and recoverable creation forms, with unused scopes/keys,
  actor-scope checks and fresh stable identities. Searchable central reference
  selectors change both attachment fields as one Blockly group, restore exact
  values after validator refusal/exception and retain unresolved drafts. New
  attached central blocks stay disabled until deliberately configured/enabled.
  Capture retains the imported project's target profile, not the host defaults.
  Regenerate cacheless central campaign views with complete independent project
  authority, exact callback/session admission, full-source fidelity and preserved
  business identities. Root transitions retain direct choices, result routes and
  explicit menu returns through capture and reload. Snapshot the complete project
  before invoking caller-owned ID allocators. Report uncaptured Blockly edits as
  unsaved immediately, rather than acknowledging only the clean stored model.
  Unrepresentable graphs remain diagnosed; complete L11 acceptance remains open.

- Add the L10 shared deterministic interpreter, closed durable scenario admission,
  explicit fake ports/clock, journal/quest receipts, scoped two-player contexts,
  declared custom stubs, source-mapped traces and headless `scenario-test` command.
  Connect L09 D's local Test panel with step/play/restart, choices, fault injection,
  state/delta/assertion inspection, recording/export, protected scenario save/reload
  and stale-project refusal in all six locales. Preserve independent expectations;
  unasserted or stubbed execution is never native certification. Qualify selected
  installed LuaJ/HSQLDB/player-save differentials independently, including partial
  delivery, INTEGER overflow and committed reconciliation barriers. Add blocking
  per-file simulation and native-driver gates without weakening existing gates.
  SQL/world-save atomicity, live acceptance, L11–L16 and publication remain separate.
  No game Java sources, JARs or classes are redistributed; main and hosted preview
  are unchanged. The frozen complete sequential gate passes 1,573 application
  tests, the project/authoring/simulation gates, all 16 browser tests, seven native
  examples, four differentials, 248 runtime scenarios and all contracts at every
  required per-file 100% threshold. See [simulation boundaries](docs/SIMULATION.md)
  and [the separate qualification receipt](docs/SHARED_CORE_QUALIFICATION.md).

- Add L09 A–C local project explorer, typed reference search, read-only dialogue
  overview, keyboard authoring through real Blockly fields/connections, collapsible
  inspector/code panels and responsive primary diagnostics in six languages.
  Verify business/block bindings, reject stale same-ID block controls and include
  projection refusals in the primary diagnostic summary. Add a blocking per-file
  authoring coverage gate and real-browser merchant/branch/reference, focus/scroll,
  view recovery and 1280/768/320 px receipts. L09 D and L10 remain open; the disabled
  Test tab is explicitly not a working simulator. No release or hosted update.

- Begin L08 durable business documents with independent identity, namespace,
  dialogue/text/choice/variable/quest references and versioned preservation.
  Add real AST text-graph import, lossless unsupported-source retention,
  project-keyed CAS recovery, whole-project undo/history, safe backup admission
  and explicit project CLI commands. Preserve unrelated multi-NPC collections
  during selected-dialogue migration and refuse implicit progression remapping.
  Resolve `_ENV` shadowing, file/directory collisions and the 8 MiB base64 parser
  boundary with active counter-tests. Preserve disabled/detached semantic drafts,
  bound edit receipts independently of imported originals, reject stale Blockly
  caches and add model-only browser session compilation with cross-project
  replacement undo/redo. Connect the local default browser to business-authoritative
  compilation and project backups, explicit dialogue/history controls, retained
  original export and diagnosed read-only projections. Protect unapplied JSON,
  reject implicit same-project HSQLDB namespace remapping and retain invalid
  legacy/future storage envelopes without overwrite. Add explicit compatibility
  export from retained legacy business source and translated project controls.
  Three initial real Chromium scenarios pass (close recovery, conflicting tabs,
  refused writes/manual checkpoints), with 100% coverage on their new driver.
  Fix near-limit project exports, independent checkpoint/history transport
  budgets, allocator-time source mutation, opaque display-name edits and
  missing-opaque-reference drafts with stale caches. Isolate the public JSON
  Schema from internal validation, and allow backups containing the full declared
  24 MiB resource budget without enlarging decoded limits. Grouped project
  initial qualification passed 341 tests with 100% lines, branches, functions and
  statements per included file before the subsequent fixes below. Preserve Blockly's live event/undo
  context through failing staging loads, using the same protected load boundary
  as legacy replacement. Add actual renderer-crash-before-commit recovery and
  adapt the complete historical browser regression to project authority.
  Add explicit whole-project duplication with acknowledged shared/remapped
  progression, independent document identity and stable project-local IDs.
  Preserve both native project-table sharing and module aliases, refuse unsafe
  remapping of unsupported/inactive content, retain exact originals, invalidate
  stale caches and connect checkpointed/undoable browser controls in all six
  locales. Do not copy, reset or claim unused world progression. These subsequent
  changes require renewed integrated qualification. Fix independently reproduced
  literal-placeholder Lua migration, hash-time bundle mutation and legacy export
  through broken namespace references. Preserve invalid drafts with blocking
  diagnostics, and refuse unimplemented conversation initializers rather than
  silently dropping their values. The current project gate passes all 357 tests
  with every per-file metric at 100%; complete integrated qualification is pending.
  Retain validated scopes before unsupported-action compilation so later repair
  does not lose progression addresses, while disabled/missing roots retain their
  original blocking diagnostic. Preserve non-ASCII Lua byte-string escapes rather
  than corrupt Unicode text; the installed LuaJ counter-control confirms the
  original byte meaning. The subsequent project receipt passes 359 tests with
  per-file 100%; private bundle inclusion requires explicit boolean approval.

- Correct the independent-review finding on unused visual declarations: validate
  reserved/duplicate names and hook collisions for every active declaration,
  preserve declaring-block diagnostics, and reject invalid numeric values
  instead of replacing them with zero. Explicit unconsumed raw expressions stay
  legacy-only. Reject typed consumption through inherited hook bindings too.
  Complete integrated requalification and independent review pass.

- Qualify semantic ownership, graph diagnostics, malformed references and parser
  admission together. Correct inherited hook action/binding validation and exact
  historical cooldown milliseconds. Pass per-file 100% on 211 application files,
  build/audit/examples and seven browser tests. Migrate native fixture probes
  without loosening engine outcomes or effects. Pass seven native examples,
  248 runtime scenarios and contract gates with Node/original-Java per-file 100%.
  Complete integrated L07 review returns ACCEPT. Record transitive boundaries in
  `docs/SHARED_CORE_QUALIFICATION.md`.
  No release or hosted update is claimed.

- Add an immutable correspondence catalogue for all 99 editor blocks, with
  explicit composite stages, aliases, consumed historical profiles, native
  argument sockets and exact unit conversions. Add pure, dependency-expanded
  runtime admission declarations for downstream projects, simulation and
  packaging: SQL readback, clocks, distinct catalogues, journal UUID roles,
  native checkpoints and paid block observations. Preserve custom source as
  an explicit boundary requiring stubs/admission, not a simulated no-op.
  The integrated build and 1,096 functional tests pass, including strict public
  types and nine shared API snippets; the independent compatibility index reports
  99/99. Required per-file 100% gates include the additions and are not relaxed.
  These declarations are not host qualification, a project format or a release;
  exhaustive coverage and final L07/native/live qualification remain pending.
- Share entry/dependency validation between semantic IR and the native backend:
  closed literals, storage features, scoped references, confirmations and
  observation graph ownership. Keep exhaustive IR outcomes and fail-closed
  partial native builtin routing distinct; refuse fabricated native outcomes.
  Add separate document declaration maps with canonical IR paths, real editor
  owners and emission-time physical positions, without changing established
  Lua/node/body maps. Declare actual wall-clock action dependencies, including
  optional purchase cooldowns. The build and all 1,078 functional tests pass,
  including unchanged pre-removal Lua/node-map controls. Coverage, profile/index
  coherence and full-plan qualification remain required; no publication is claimed.
- Integrate structured data-only observations for every shared read, preserving
  defaults, transforms, durations, dependencies and owned imports. Type advanced
  quest-offer status routing and builder dismissal; retain objective markers.
  Share exact-source validation of declared entry hooks at the native boundary,
  preserve structured graph/declaration diagnostics and menu choice provenance,
  isolate detached SQL destinations, and expose stable authoring IDs, separate
  source ownership and the common descriptor/capability inventory. Update guarded
  examples to preserve their explicit legacy boundary without stale typed metadata.
  The integrated build and all 1,071 functional tests pass, including unchanged
  pre-removal Lua/source-map controls. Full L07 qualification and exhaustive
  coverage remain pending; no gates are relaxed and no deployment is claimed.
- Lower semantic IR directly to the shared native model, removing the fluent
  authoring intermediate. Share emitted hook identities between validation and
  lowering; detect real display/module collisions without refusing unused names.
  Preserve explicit opaque hooks with display-looking names on emission/import,
  without bypassing real display ownership or complete source checks.
  Retain owned display function names and canonical source profiles through
  visual edits, reloads and disabling; audit complete owned bodies and references.
  Preserve established ordering, Lua bytes and semantic maps with pre-removal
  controls. The grouped build and all 1,062 functional tests pass, including
  eight unchanged Lua/source-map digest pairs. Exhaustive coverage and final
  qualification remain pending; qualification gates are unchanged.
- Expose explicit custom-effect JSON contracts and literal bindings in Blockly
  hooks and single-success sequences. Preserve their owned Lua import presentation
  and original body chunks until edited. Synchronize declared result sockets
  without detaching connected branches. Keep existing profiles explicit, with
  no inferred effects, sandbox or scheduler. The grouped build and 1,050
  functional tests pass; exhaustive coverage and final shared-core qualification
  remain pending, with unchanged gates.
- Migrate conditional greeting predicates to the shared compiler. Add an owned
  API presentation and import both plain greeting branches with their texts,
  durations, choices and menu back-links. Refuse extra root actions, altered
  source/signatures, incomplete routes and unrepresentable branch metadata.
  Raw custom expressions remain opaque; no polling or scheduler is introduced.
- Preserve module scalar imports, including nil, booleans and scientific
  numbers. Keep declaration order during import-fidelity reconstruction and
  safely encode control characters in textual initial values. Restore valid
  masked numeric hints without replacing explicit native variable bindings.
  Functional verification proceeds as a grouped correction campaign; exhaustive
  line/branch coverage remains required at qualification, with unchanged gates.
- Preserve declared custom-effect intent through owned Lua imports, with complete
  source/signature checks and independently decoded literal attachment bindings.
  Keep shared definitions compatible with different bindings and preserve interior
  multiline-string whitespace. Raw Lua remains opaque; declarations are not effect
  proofs or sandboxes. This candidate import support awaits grouped qualification.
- Integrate scoped persistent mutation/default references, eager guarded fallbacks
  and exact transactional increment readback. Clear SQL destinations before
  evaluating defaults, with no global fallback or stale read reuse. Share HUD
  messages, conversation-state changes and inventory checks/standalone withdrawals
  across authoring paths. Preserve explicit legacy profiles and native failure
  branches, without delivery/save/retry guarantees. The whole candidate remains
  unqualified until the grouped L07 campaign completes.
- Add shared live-display reads and correlated native value predicates. Preserve
  conversation-state strings, displayed cooldown seconds, isolated message arrays
  and explicit Continue. Add literal module declarations, per-conversation SQL
  destinations and guarded native argument bindings with exact-source import
  profiles. New parity and native wrong-contract controls are prepared; the
  candidate has not yet run the grouped qualification campaign.
- Implement shared typed stock-purchase, daily-reward and paid-block-activation
  contracts across the canonical compiler and authoring adapters. Preserve
  attachment-owned intents, exact import profiles and explicit paid confirmation.
  Add the daily reward block and its translations. Grouped L07 qualification
  remains pending; this entry is not a release or deployment claim.
- Route literal stock/reputation/cooldown/flag/world/quest parent branches
  through the same persistent predicate compiler as nested expressions.
  Preserve explicit legacy import profiles and exact editable origins.
- Add editor block provenance to construction/body source maps, structured
  graph node/property failures and a nonthrowing workspace compilation API.
  Keep provenance outside executable Lua and the future project schema.
- Add bounded compilation IR, deterministic Lua/source maps, lossless semantic
  adapters, runtime-port contracts and a data-only validation/compilation CLI.
- Share twelve literal native actions and typed boolean conditions across the
  API, Blockly and canonical compiler, with complete result routing and explicit
  custom-effect contracts. Add explicit scoped predicate references; dynamic
  persistent mutations/defaults and communication/inventory authoring are now
  implemented in the unqualified candidate.
- Unify world-bound HSQLDB declarations and integrate six typed journaled quest
  actions, attachment-owned invocation identities, required helpers and UTF-8
  storage-key limits. Retain qualified legacy export presentations.
- Import exact canonical/API quest profiles without evaluating source; preserve
  quest offers and closed speech/menu/confirmation presentations. Reject extra
  callback/module effects and malformed menu shapes rather than losing them.
- Integrate fifteen typed persistent read families into shared predicates, API,
  Blockly and CLI. Validate declared schemas/scopes/features before export;
  retain explicit defaults and raise on malformed observations. Preserve exact
  editable imports, world-read defaults and remaining-cooldown milliseconds.
- Integrate fourteen literal SQL-only mutation families across the canonical
  compiler, API, Blockly and CLI, with exact scalar/NULL imports, declared column
  domains and explicit owners. Check arithmetic before/after SQL updates within
  transactions; propagate write/readback/overflow failures without success or
  automatic retry. Observe the native clock once for each cooldown write.
- Preserve millisecond cooldowns through Blockly's seconds field by shifting
  decimal units rather than multiplying binary floating-point values; reject
  sub-millisecond values without rounding. Qualify exact SQL expiry separately.
- Add actual Blockly JSON/Lua round trips, strict public-type counterexamples,
  independent two-player native effect/replay checks and blocking per-file 100%
  coverage requirements for the added contracts and tests. The complete plan,
  current feature qualification and publication remain separate acceptance gates.

## [2.0.0] - 2026-09-23

Corrective stabilization for StarMade 0.304.7. This major version reflects public
API and persistence incompatibilities; it does not include the planned L07+
shared-core/project-format rewrite.

### Breaking changes and migration

- HSQLDB is the only persistence provider. `SqliteState` now rejects construction
  with `SQLITE_PROVIDER_REMOVED`; no SQLite driver or automatic conversion is
  supplied. Keep legacy databases and exported projects backed up.
- Persistence requires stable explicit project/module IDs and native player
  identity. Ambiguous legacy rows are refused without deletion. Follow the
  offline dry-run, fingerprint and quarantine procedure in the guide.
- Reject nonzero prices for native free hiring/block gifts, unsupported built-in
  tutorial exports on 0.304.7, and imports whose semantics cannot be preserved.
  Disabled drafts and original source remain available for explicit correction.
- Require coherent whole-world restores. Mixed player/SQL checkpoints are not
  automatically repaired, and game/SQL/world saves are not globally atomic.

### Fixed

- Correct hook result routing, independent callback bindings, graph validation,
  empty text, placeholders, dynamic values and explicit Continue transitions.
- Preserve supported Lua menus, terminal text, quest metadata, custom bodies,
  variables and failure branches through real Blockly reloads. Reject lossy
  conversion and preserve original source and recoverable editor drafts.
- Validate persistence identities, SQL schema ownership, quantities, prices,
  coordinates and runtime value types before effects.
- Journal stock purchases, cooldowns, quest handovers/rewards and daily bonuses;
  save native effects before committing receipts, retain ambiguous operations
  for reconciliation and prevent replayed debits, deliveries or rewards.
- Add journaled paid activation with explicit confirmation, persistent targets
  and refund on an explicit activation failure. Correct Plex Door polarity.
- Repair bundled examples: stable scopes, Threns Ore delivery, finite stock,
  actual sector checks, crew behavior and reachable idempotent quest rewards.
- Complete missing tooltips, controls, diagnostics and recovery guidance across
  English, French, German, Spanish, Russian and Japanese.
- Correct browser recovery assertions to wait for committed IndexedDB data.

### Qualification and distribution

- Add blocking per-file 100% line/branch coverage for the required corrected
  scope, native Java/LuaJ/HSQLDB contracts, browser checks, executable guide
  examples, concurrency controls and process-halt recovery fixtures.
- Automate live recipes using fresh log cursors, bounded actions, assertions and
  cleanup. Qualify two players, two distinct NPCs, shared stock, independent
  receipts/cooldowns, inventory refusal, quests, crew and paid-door recovery.
- Add `test:quick` and sequential `test:qualification` commands; retain failed
  attempts and distinguish native effects, explicit fixture doubles and limits.
- Package only first-party editor/API artifacts and documentation, including
  the existing MIT license. No proprietary Java source, game binaries, saves or
  runtime npm dependency is distributed.

See `docs/CORRECTIVE_QUALIFICATION.md`, `docs/LIVE_AUTOMATION.md` and the guide
for exact evidence and limits. Exact generated-Lua coverage, all legacy files,
all crash windows and arbitrary Lua round trips are not certified.

## [1.0.1] - 2026-05-12

### Added

- Added runtime UI localization system.
- Added full French localization.
- Added German, Spanish, Russian, and Japanese locale support.
- Added language selector with persisted locale preference.
- Localized Blockly labels, toolbox categories, dropdowns, tooltips, default text, example dialogs, status messages, and help panel.

### Fixed

- Fixed localization of toolbox category names containing escaped HTML entities, such as `Flags & World`.

### Validation

- `npm run build-ui` passes.
- `npm test` passes: 406 tests.
- CDP smoke test passed for French, German, Spanish, Russian, and Japanese with no serious runtime errors.

## [1.0.0] - 2026-05-09

### Added

- Initial public release of StarMade-NPCCreator.
- Visual Blockly editor for StarMade NPC Lua dialog scripts.
- TypeScript fluent API and standalone UI build.
- Lua generation, import/export workflow, examples, and documentation.
