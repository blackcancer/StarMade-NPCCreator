# Changelog

All notable changes to StarMade-NPCCreator are documented in this file.

## Development branch — shared core (not released)

- Add bounded compilation IR, deterministic Lua/source maps, lossless semantic
  adapters, runtime-port contracts and a data-only validation/compilation CLI.
- Share twelve literal native actions and typed boolean conditions across the
  API, Blockly and canonical compiler, with complete result routing and explicit
  custom-effect contracts. Dynamic semantic bindings remain pending.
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
