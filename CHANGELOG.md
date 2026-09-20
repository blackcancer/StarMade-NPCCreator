# Changelog

All notable changes to StarMade-NPCCreator are documented in this file.

## [Unreleased] — corrective work in progress

### Fixed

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
  and further imports until recovery. This is not durable autosave.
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

- Update and lock Mocha 12.0.2 and tsx 4.23.13; refresh vulnerable transitive
  dependencies without overrides. The complete development dependency audit
  reports zero known advisories at this checkpoint. Add a blocking audit command
  to the prepublication checks; contributor tools require Node 20.19+ or 22.12+.
- Native Java/LuaJ fixtures use locally installed libraries without shipping
  proprietary source, JARs or class files. Coverage gates require 100% lines and
  branches per file in the corrected scope.
- Incomplete legacy live-value drafts are export-blocked, not certified working.
  World effects, economy, persistence, durable recovery/conversion reporting and in-game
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
