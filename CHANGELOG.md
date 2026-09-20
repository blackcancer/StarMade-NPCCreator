# Changelog

All notable changes to StarMade-NPCCreator are documented in this file.

## [Unreleased] — corrective work in progress

### Fixed

- Select HSQLDB as the only editor/API provider. Add `HsqlState` with explicit
  project/module IDs, shared world-scoped initialization, player identity,
  schema/legacy guards and operation-scoped JDBC cleanup. The removed
  `SqliteState` constructor throws an actionable error; no SQLite driver,
  automatic data conversion or caller-supplied path/driver is supported.
- Validate declared API table/column names and explicit unique player keys for
  writes. Preserve false/zero and lazily evaluate read defaults only for SQL NULL
  or absent rows. Check actual HSQLDB values, two players, world isolation and
  file reopen before/after real Blockly import. This does not qualify live backup.
- Refuse underfunded credit adjustments before mutation; reject inexact/out-of-range
  balances and unconfirmed writes. Check native PlayerState balances and failure
  routing before/after import, without promising atomic purchases or reward replay.
- Mark API `Hooks.custom` bodies as opaque on export so Blockly retains all
  statements instead of reducing a custom storage hook to its first operation.
- Replace the obsolete SQLite quest example with an executable HSQLDB state
  example using native player keys and real graph nodes; no reward claim is made.
- Compare complete imported hook bodies, module declarations and persistence
  helpers with the reconstructed supported model in isolated compiler state.
  Report extra effects, omitted definitions and referenced names that would
  disappear; do not reduce a modified hook to one recognized method call.
  Recompute diagnostics from source on JSON/recovery loading so edited or stale
  issue lists cannot bypass the export gate. This remains a conservative lexical
  subset check, not a general Lua AST or dynamic-dependency proof.
- Report extra choice arguments and unknown/legacy native constructor classes
  instead of silently dropping arguments or changing the instantiated class.
- Retain original imported Lua in workspace JSON and browser-local recovery;
  show explicit conversion diagnostics and a separately labelled unvalidated
  original-source download. Block ordinary Lua generation for unrepresented
  create statements/helper effects, call suffixes, repeated setup and module
  tails; preserve the block independently of root edits or reload. Keep ordinary
  long comments inert without hiding following executable code.
- Add browser-local IndexedDB draft/name checkpoints and restoration after
  reload, including empty drafts and edits made during asynchronous startup.
  Keep generation and recovery statuses separate; warn before leaving unsaved work.
- Commit pre-replacement backups before imports, examples or clear. Preserve
  durable recovery after rendered commit/rollback failures, provide explicit
  current/previous restoration and raw recovery export, and keep manual export
  available when storage fails. Do not overwrite corrupt/unknown saved formats.
- Compare revisions inside serialized IndexedDB transactions so stale tabs cannot
  overwrite a newer draft. Refuse edits/replacements that race an asynchronous
  checkpoint. Wait for transaction completion; aborted writes retain old data.
- Keep Lua output current after a successful editor replacement even if its
  subsequent autosave fails; the backup and independent recovery warning remain.
- Preserve simple/advanced quest offers with step zero, empty labels/text,
  escaped/empty quest IDs, internal node comments/durations and custom start
  messages. Preserve wait text/duration for supported linear action families.
- Retain objective identity, text, duration and explicit Continue metadata;
  restore objective menu ancestry so Back does not replay preceding effects.
  Reject malformed objective annotations and unrepresentable continuation edges.
- Preserve raw sequence bodies, bound arguments, literal semicolons and nested
  Lua blocks instead of splitting source or reclassifying it as a built-in action.
  Default new sequences to `return 0` and explain their integer-result contract.
- Locate global function boundaries with a bounded lexical block stack, keeping
  quoted/long strings and ordinary comments opaque. Preserve canonical disabled
  hook drafts with collision-safe comment delimiters; embedded `]]` cannot enable
  a disabled body. This remains a generated-subset importer, not a Lua AST parser.
- Preserve exact conditional, item/crew, credit-transfer, stock-sale, world-action
  and custom-hook result sets through Lua import,
  real Blockly reload and regeneration. Imported blocks expose a labeled socket
  for each original code, retain nested effects and waiting text/duration, and
  do not fabricate missing edges. Reject unsupported native codes, duplicate or
  non-int32 results, missing destinations and ambiguous linear continuations.
- Keep authored custom hook bodies opaque with canonical metadata, even when
  they resemble a built-in action; retain formal names and bound arguments with
  both LF and CRLF source line endings.
  Serialize exact result sockets with Blockly extraState and protect connected
  children against destructive shape changes. Default legacy block shapes remain.
- Reject imported free block grants with impossible legacy result codes instead
  of remapping credit/inventory outcomes. Existing JSON retains its explicit
  migration sockets and blocks export while a legacy credit action is connected.
- Preserve terminal choice text, action-result menus and confirmation YES/NO
  actions through actual Blockly import/regeneration. Track menu ancestry
  separately from action predecessors so Back does not repeat a preceding write.
  Retain explicit self/ancestor links and disabled buttons; distinguish generated
  menus from confirmations using canonical metadata. Reject unrepresentable
  automatic menu reentry and action back-links instead of changing their effects.
- Store imported node comments in Blockly's real comment-icon serialization;
  preserve multiline text and avoid treating generated section labels as comments.
  Retain zero and sub-500ms dialog durations in the actual editor fields.
- Propagate custom HSQLDB reads to connected actions and typed conditions in
  per-dialog contexts. Preserve false/zero/empty/initialized nil; invalidate stale
  values before a read and reject uninitialized consumption. Bind variable native
  quantities/coordinates at invocation, not construction; preserve the full read
  contract, successors and reference sockets through actual Blockly reimport.
- Validate SQL read defaults and identifiers, reject constant/destination name
  collisions, and include the context in the native 200-local compiler budget.
- Preserve nested actions in supported conditional, inventory/crew, quest-offer,
  stock-sale, destruction and custom-hook result sockets. Retain notification,
  conversation-state and sequence successors; share cycle/depth/expansion bounds.
- Preserve terminal comments/disabled metadata and actual world-operator dropdown
  values. Remove invented success/free fields; distinguish inventory removal from
  checks and reject legacy paid grants that cannot be represented as purchases.
- Repair seven existing live-value displays with per-dialog captured messages,
  read-on-entry values, literal-safe interpolation and explicit Continue before
  a successor. Preserve canonical fields, comments and disabled state on import;
  reject altered read/display contracts and shared message/binding ownership.
- Preserve zero Say + Value duration and cooldown duration in real Blockly fields.
  Assign explicit persistence scope IDs to the bundled crew recruiter example.
- Preserve successors after persistent mutations and rebuild ordered action chains
  on Lua import, including terminal text and zero durations. Reject cyclic,
  oversized or unsupported linear result paths instead of flattening them.
- Separate storage hook definitions when values differ for the same key; preserve
  explicit zero reputation deltas, stock quantities and cooldown durations.
- Restore declarative custom HSQLDB tables on import, including quoted canonical
  identifiers, composite keys and literal defaults. Validate reserved built-in
  schemas; reject duplicate/case-aliased declarations and reserved custom names.
- Remove nonexistent success fields from imported linear storage actions; retain
  the actual success text in the following dialog block.
- Keep editor quest storage on HSQLDB and correct documentation that incorrectly
  described the separate legacy `SqliteState` API as an HSQLDB provider.
- Repair generated built-in DDL, reserved identifiers, DEFAULT ordering and
  LuaJ static JDBC/time calls. Validate custom declarative schemas before export.
- Scope JDBC connections/statements/result sets to each operation, close them
  after failures, preserve cleanup diagnostics, and bind NULL/false/zero distinctly.
- Use single-statement merges for persistent writes and affected-row-checked
  conditional stock withdrawals; separate quest and generic-memory dependencies.
- Activate editor storage only for dispatched, enabled actions/conditions and
  explicit enabled table declarations. Detached/disabled drafts do not initialize
  storage; reward reputation/flag dependencies remain independent. Reject disabled
  active expressions and custom-table access without an enabled declaration.
- Replace NPC-name keys in editor persistence actions/conditions with validated
  native PlayerState identifiers. Preserve imports of both condition formats.
- Reject unclassified existing player-keyed rows and unknown identity profiles
  without overwriting or assigning ownership; reserve the identity marker table.
  Ownership reconciliation remains explicit; ambiguous rows are never guessed.
- Require explicit persistent project/module IDs on greetings; preserve them on
  Lua import. Isolate project SQL schemas and module quest/memory/cooldown keys,
  independently of script/NPC labels. Refuse unknown/nonempty unversioned schemas
  without replacing their data. Qualify disk reopening and shared-vs-isolated
  state with independently generated scripts on the installed HSQLDB.
- Scope cooldown deletion and make stock reset a validated single-statement merge;
  retain import support for previous generated action forms.
- Add standalone offline HSQLDB quarantine generation: read-only dry-run reports,
  database/configuration fingerprints, blocking compressed backups verified by
  gzip integrity and SHA-256, durable versioned journals, and resumable table
  renames. Refuse existing archives, public backup directories, active/stale
  locks, symbolic database components and conflicting or altered recovery state.
  Document lossless export/restore and explicit unresolved-ownership procedures.

- Correct free block-grant result routing (`0` given, `-1` inventory full), preserve
  authored failure branches and reject obsolete connected credit handling.
- Share independently bound block, equipment-sale, meta-item and crew-spawn hooks;
  enforce short/int numeric bounds and validate live arguments before effects.
- Resolve real Java meta-item enums instead of passing strings; retain independent
  subtype/cost arguments without value-derived hook-name collisions.
- Stop ignoring hire/block-grant prices: unqualified paid variants fail explicitly;
  free hiring uses only native `0/-2/-3` outcomes and accurate crew-full text.
- Preserve terminal item/crew result texts and zero durations on import; reject
  unsupported result paths instead of flattening them. Align bundled hire examples.
- Reject imports with a hooked native root instead of discarding its initial effect.

- Stage Blockly imports/examples before replacement, require confirmation, preserve
  failed/cancelled edits and undo history, and reject obsolete asynchronous reads.
- Retain an exportable emergency snapshot if rollback also fails; block Lua export
  and further imports until recovery. Browser entry-point operations now also
  commit a durable checkpoint before replacement.
- Reject absent, disabled or ambiguous roots; clear stale generated output, keep
  the active tab, and report copy/download/import failures without false success.
- Pin the Blockly test runtime and add real Chromium import/recovery regression.
- Separate native hook instances and bound arguments for every dialogue node.
- Share validated position-hook definitions between the API and Blockly.
- Guard native hook results per attachment; reject hooks without reactions and
  prevent invalid/missing results or action exceptions from reaching transitions.
- Add explicit notification continuations and preserve intact guards on import.
- Route all source-declared world-action outcomes; movement no longer implies
  arrival, and destruction uses code 1 with a validated, escaped UID prefix.
- Validate graph references, numeric bounds, automatic cycles and the qualified
  native compiler local limit; bound Lua import and preserve text/bindings.

### Qualification and limitations

- Chromium/IndexedDB tests restore exact drafts/names after reload and browser
  restart with a retained test profile, retain empty
  workspaces, reverse imports/clear, reject competing-tab writes and quota faults,
  recover after both render/rollback failures, and export corrupt saved records
  without replacing them. Unit tests add transaction abort/open/version-change,
  staging, racing edits and name/size boundaries. fake-indexeddb 6.2.5 is a pinned
  development-only dependency; browser transaction claims use actual Chromium.
  Local storage is not a portable project format or protection against browser
  data deletion/eviction, private-profile closure or disk failure.
- Quest regression scenarios use native hook dispatch, real PlayerState identity
  and isolated HSQLDB before/after actual Blockly reload. They assert offer/check/
  start/objective durations, step zero, Continue ordering, exact Back identity,
  player isolation and nested raw sequence effects. Step/parent/source mutations
  must fail independently. Disabled dangerous bodies stay inert; these tests do
  not certify game rewards, background scheduling or native empty-message display.
- The nested-branch native corpus asserts the actual emitted result code, SQL
  writes, player isolation and final text before/after real Blockly reimport;
  an inverted predicate is detected. Native menu tests check exact state identity,
  confirmation effects, disabled-button order, terminal text and player isolation;
  wrong-parent and discarded-confirmation mutations are detected. Native
  `State.equals` only compares classes and is not used as a destination oracle.
  The explicit-result corpus covers all six native world methods, item/crew
  method result sets and custom
  int32 limits, actual emitted codes, downstream SQL writes and player isolation;
  wrong-edge and altered-custom-body mutations are detected. World/item/crew
  effect methods remain explicit doubles. Native graph inspection covers each
  singleton result across 23 additional block types and detects an invented edge.
  Real Blockly tests cover every nonempty subset for these types. Remaining
  metadata and opaque conversion reporting still need correction.
  SQL read isolation/default/fault tests
  also cover two dialogs for one player, a second player and three detected
  negative mutations; the grant argument probe uses an explicit delivery double.
- Update and lock Mocha 12.0.2 and tsx 4.23.13; refresh vulnerable transitive
  dependencies without overrides. The complete development dependency audit
  reports zero known advisories at this checkpoint. Add a blocking audit command
  to the prepublication checks; contributor tools require Node 20.19+ or 22.12+.
- Native Java/LuaJ fixtures use locally installed libraries without shipping
  proprietary source, JARs or class files. Coverage gates require 100% lines and
  branches per file in the corrected scope.
- Live display tests exercise native construction/formatting, two-instance
  isolation, refresh, Continue ordering and real Blockly round trips; deliberate
  discarded-text/shared-message mutations fail. Property/error boundary tests
  use explicit player doubles; the full game conversation lifecycle is not certified.
  World effects, economy, remaining provider boundaries, conversion reporting and in-game
  stabilization remain unfinished. No corrective release has been published.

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
