# Localization corrective audit — 2026-09-22

## Follow-up correction (supersedes the missing-key counts below)

2026-09-23, help and parameterized diagnostics: all six locales now contain
nine authoring topics (dialogue, logic, variables, placeholders, quests,
persistence, comments, disabled blocks and import), in addition to the six
safety topics. Tests check every topic, native storage names and placeholder
tokens. The French shared-state explanation now names `npc_world_state`, not
an unsupported `world:` prefix; delayed scheduling is not presented as qualified.
Four parameterized compiler errors (ambiguous variable, duplicate table,
reserved table and undeclared table) now localize their surrounding prose while
preserving the supplied name and error code. Rendering remains inert and raw
exceptions unchanged; unknown external errors intentionally remain verbatim.

Latest unit gate: 822 tests, 28,977 lines, 6,457 branches and 768 functions,
all at blocking per-file 100%. The rebuilt interface passes seven Chromium
tests (`/tmp/npcc-release-browser.log`). Unit/build evidence:
`/tmp/npcc-help-diagnostics-unit.log`, `/tmp/npcc-help-diagnostics-build.log`.
This closes the missing authoring-topic gap, not a word-for-word translation
or exhaustive linguistic quality review. The public preview is still older.

2026-09-23, block-label and paid-output audit: all 97 registered NPC blocks are
now checked for static descriptive labels and dropdown options in every
non-English locale, alongside the existing exhaustive tooltip check. Symbols,
coordinate axes, SI seconds and Lua boolean tokens are intentionally invariant;
authored values are not treated as interface labels. Regressions exposed missing
Continue/Success/expired keys and untranslated generated paid-action defaults.
Translations and default generation are corrected; a six-locale generated-output
test also proves that authored confirmation text/button labels are preserved.

The toll setup instructions now explicitly require a persistent player-built
ship/station and explain pre-payment refusal of regenerated shops, in all six
languages. The unit gate passes 820 tests, 28,833 lines, 6,441 branches and 767
functions at per-file 100%, with no threshold changes. Actual Chromium checks
also inspect the new block's translated static labels and confirmation field.
Logs are indexed in `coverage/qualification-handover-wip.json`; no preview update.
This closes these block-label omissions, not the broader help/diagnostic audit.

2026-09-23, compiler display correction: six exact known compiler diagnostics
now have translations in all five non-English locales, including both
`INVALID_PERSISTENCE_SCOPE` identifier fields, missing/multiple roots, disabled
conditions and recovery required before generation. The Lua output now uses
the same display translator as the status bar; raw exceptions are unchanged.
Unknown external text remains verbatim and inert, not interpreted as HTML.
813 unit tests pass with the blocking per-file 100% gate: 28,374 lines,
6,331 branches and 752 functions. All seven Chromium tests pass with the
per-file 100% gate in `/tmp/npcc-compiler-locales-browser.log`. In each locale,
an actual invalid project ID produces translated output/status, blocks copy
and download without replacing the invalid value, then compiles after repair.
This is not a claim that all compiler or runtime diagnostics are localized.

2026-09-23, help safety correction: all six help panels now include the same
six localized safety topics: stable persistence IDs and their bounds, coherent
whole-world restoration, journaled quest handover, purchase cooldown placement,
reconciliation without deleting evidence, and source-preserving import and
deployment. English/French help no longer promises timer-driven speech
progression or conversion of arbitrary Lua into custom hooks. Generated quest
objective metadata is distinguished from arbitrary unsupported source.

A regression first failed because the safety section was absent. DOM tests now
check every locale, six distinct explanations, technical tokens and ID bounds;
812 unit tests pass with per-file 100% coverage (28,294 lines, 6,323 branches,
751 functions). The bundle builds successfully. All seven actual browser tests
pass with the per-file 100% gate in `/tmp/npcc-help-safety-browser.log`, including
the six safety sections in the compiled UI; this is not yet deployed.
The other abbreviated foreign help sections and detailed compiler/runtime
diagnostics remain open. These checks do not constitute independent linguistic
review of every translated paragraph.

2026-09-23, diagnostic follow-up: 21 known recovery/import/clipboard messages and
the recovery-failure wrapper now have translations in all five non-English
locales (110 entries). Translation occurs only at the UI boundary; thrown
exceptions and diagnostic codes retain their original technical contract.
Unknown external/browser errors are deliberately retained verbatim. The unit
gate passes 804 tests with per-file 100% lines, branches, functions and statements.
This does not cover all compiler/runtime diagnostics or complete the shortened
foreign help panels.
Chromium additionally checks localized invalid-file rejection without replacing
the retained source, and the real recovery store/controller/display path after
an injected blocked-open event in all six locales. This injection is not a real
storage-lock qualification. The first browser run passed all assertions but
failed the coverage gate because three injected-fixture lines ran only in the
browser. The fixture now has an independent Node-side event-order assertion;
no coverage exclusion or reduced threshold was introduced.
The final browser run passes all seven tests and the per-file 100% gate.
Preview content was verified publicly against SHA-256
`8c6e76c02c2aca71c86625909a40f0cfb35fe6a37a5af61fc72067a21fbfe0ab`.

2026-09-23: connected-variable warnings and conversion report summaries now
use localization in all six supported locales (30 new translations). Diagnostic
codes, source excerpts and user variable names remain unchanged. Unit/DOM tests
exercise both report branches, retained source, blocking generation, and inert
HTML-like input in every locale. The blocking per-file line/branch/function/
statement gate passes with 803 tests. Detailed runtime/recovery errors and
shortened foreign help remain open; this is not full localization completion.
The rebuilt bundle also passes all seven Chromium tests, including localized
conversion reports in six real browser contexts, source retention, inert
HTML-like text and blocked validated export. The preview bundle SHA-256 is
`6845750e85fc3d65939370dddcb26228591ca5690def388dd22ee8d4bd4445bf`.

Further delivered scope: the seven import/recovery shell texts now use
localization attributes, and the four normal recovery progress statuses are
translated at the display boundary. Added 55 translations across five locales.
Browser tests assert the actual recovery heading and saved status in all six
locale contexts. Latest validation: 799 unit tests, seven browser tests, blocking
per-file 100% coverage. Public French controls/status checked on the served
bundle `a66cb6b9a366682afb33d5f3c89f4df7e7f6840fac29c684ff94bcce174441d2`.
Dynamic conversion reports, error details, variable warnings and shortened
foreign help still need correction; this is not full localization completion.

Recovery test follow-up: the intermittent failure recorded below was reproduced
on repetition 15, then traced to an invalid asynchronous test barrier.
Playwright 1.63.0 treats the returned Promise as truthy before its resolution;
the counter-test `waitForFunction('Promise.resolve(false)')` returns false rather
than continuing to poll. The corrected test polls a synchronous flag set after
a completed IndexedDB read of the actual root TEXT field. It first proves the
old draft does not satisfy that flag, then makes the edit and waits for durable
readback before reload. No recovery implementation change was made. This
explains this particular failure, not all possible browser persistence risks.

Added the 76 missing German/Spanish/Russian/Japanese tooltips and all 100
translations of the 20 additional user-facing keys. Every one of the 96 NPC
block types now has a tooltip translation in each supported non-English locale.
Unit tests require translation presence and preservation of `{...}` and `%s`
placeholders. Browser tests instantiate the actual blocks in all six locales.
Technical boolean tokens and dropdown values remain unchanged.

Replaced obsolete SQLite category names with HSQLDB in all six help panels.
The English explanation that legacy `sqlite` block IDs do not select a SQLite
driver is intentionally retained. Shortened foreign help and unlocalized
recovery/import/variable diagnostics remain open; dictionary presence is not
a linguistic quality certification.

Latest validation: 798 unit tests and 7 Chromium tests pass; blocking per-file
100% line/branch/function/statement coverage passes. The earlier intermittent
opaque-draft restoration failure remains recorded below, not waived by a rerun.
The new preview HTML SHA-256 is
`aafc601f94132727ee01647df2cbd6ad99d05e852a0d8ecf6908469f40868c06`.

## Initial audit and French correction (historical)

## Delivered scope

All 96 registered NPC block types have a French tooltip. Added the 19 missing
exact English keys introduced by earlier runtime corrections. A permanent unit
test checks every registered tooltip; Chromium compares all English/French
tooltips in the built editor. This does not certify other UI text or languages.

Localization helpers and their tests now belong to the blocking per-file 100%
line, branch, function and statement coverage gate. Latest unit run: 797 tests,
135 files, 27,278 lines and 6,207 branches, all covered. Browser run: 7 tests,
per-file 100%. An earlier browser run intermittently failed the existing opaque
draft restoration assertion; the unchanged rerun passed. Keep that intermittent
failure visible as a separate recovery qualification concern.

Preview https://initsysrev.net:8002/ serves the tested HTML, SHA-256
`ca44c3f43b2294e75c8c29848b35e008093aeced2b2bdc5aafc4c1016bb9e5c0`.
Public Chromium verified HTTP 200, French locale and the changed quest, stock
and Continue tooltips. No release, commit or push was performed.

## Remaining translation gaps

Read-only audit found the same 19 tooltip keys missing in each of German,
Spanish, Russian and Japanese: 76 missing translations. French has none in
this tooltip scope. Counts do not establish linguistic quality of existing text.

Twenty additional user-facing keys are absent in all five non-English
dictionaries:

- Blockly labels (11): Persistent project ID; module ID; 🤝 Hire Crew — legacy
  price; ⚠ Legacy credit branch — move/remove →; 🚶 Request NPC movement X;
  💥 DANGER: Delete Entity UID Prefix; Lua body (return 0); Quest ID;
  Reward operation ID; ❌ Reward refused →;
  ❌ No credits / no stock / inventory full →.
- Notification labels (4): Info, Warning, Error, Simple.
- Language names (4): German, Spanish, Russian, Japanese.
- Confirmation (1): Replace the current workspace? Export it first to keep a copy.

Technical boolean tokens `true` and `false` are separately untranslated; do not
blindly translate them where executable values are expected. `expired` is not
a confirmed missing key: Blockly can strip the shared prefix from the already
translated source options `is expired` / `is active`.

Further uncovered surface: recovery/import shell text without localization
attributes, generated import/recovery reports, and variable warnings. German,
Spanish, Russian and Japanese help still mention SQLite and have less content
than English/French. This conflicts with the HSQLDB-only policy and remains
corrective work. This audit is not an exhaustive quality review of every prose
paragraph or a claim of complete multilingual support. English/French help
category titles also retain SQLite mentions (`help.js`, lines 97 and 292);
the equivalent foreign categories are at lines 367, 374, 381 and 388.

## Paid activation follow-up — 2026-09-23

The new paid activation block has a translated tooltip and confirmation texts
in all five non-English locales. A further regression exposed two missing
insufficient-credit labels; both now have translations. The latest unit run
passes 817 tests at per-file 100% lines/branches/functions/statements, and the
rebuilt interface passes all seven browser tests at their blocking coverage
threshold. Logs: `/tmp/npcc-paid-labels-unit.log` and
`/tmp/npcc-paid-labels-browser.log`. This does not close the broader diagnostic
and shortened-help limitations recorded above. No new preview deployment.
