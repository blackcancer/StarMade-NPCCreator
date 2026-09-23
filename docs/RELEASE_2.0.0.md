# 2.0.0 corrective release evidence

Release date: 2026-09-23. The complete sequential `npm run test:qualification`
chain finished with exit zero on the 2.0.0 candidate. Corrective L06/G2 is
accepted for the documented supported capability set, not the later roadmap.

## Final integrated qualification

| Gate | Terminal result |
| --- | --- |
| Live recipe runner | 35 tests; 5 files, 290 lines/135 branches, 100% per file |
| Application and authoring tests | 853 tests; 141 files, 29,644 lines/6,564 branches, 100% per file |
| Browser | 7 tests; 2 driver files, 519 lines/42 branches, 100% per file |
| Native examples | 6 tests; 1 driver file, 1,005 lines/69 branches, 100% |
| Integrated native regression | 245 passed, zero failed/pending, 839,727 ms; 15 driver files, 4,208 lines/494 branches, 100% per file |
| Original native Java | JaCoCo: 542 lines/110 branches, no misses |
| Node contracts | 14 files, 1,522 lines/652 branches, 100% per file |
| Contract Java | JaCoCo: 349 lines/62 branches, no misses |
| Bash contract harness | 159 executable lines/28 branches, 100%; 172 physical lines checked |
| Example entry points | 2 files, 83 lines/14 branches, 100% per file |

The same chain passed the dependency security audit, TypeScript/UI build,
source-ledger checks and blocking coverage thresholds. JS statements/functions
also satisfy the per-file 100% thresholds. No gate or oracle was removed.
Native and browser stages ran sequentially, with graphical clients stopped.
Final release-note edits did not change the tested application/test sources.

## Compatibility decision

This is a major version because the functional SQLite API in v1.0.1 is replaced
by explicit diagnostic refusal and HSQLDB with mandatory project/module scope.
Legacy files are not automatically converted. See GUIDE.md for backup, offline
migration/quarantine and coherent complete-world restoration. This delivery
does not implement the planned L07+ shared-core/project-format rewrite.

The qualified engine is StarMade `0.304.7#20260628_193755`, JAR SHA-256
`0aaac82a1ffd335d1dbcba9a6b13a08b333441603ad48f739285874a91728f6f`.
Read-only source-reference revision: `e5a3b49d86943c4d618cea6512e28fa0b95901df`.
Neither the source checkout nor game libraries are distributed.

## Independent acceptance and live evidence

The bounded independent corrective review accepted the corrected semantics and
evidence after both findings were closed: the 97-entry current contract index
and a second real live conversation partner. No additional applicable product
P0/P1 was demonstrated in the inspected paths; this is not an exhaustive audit.

The second-NPC report requires native UID, player identity and economic state
at each of six stages. Alice retained 23,500 credits, Bob 55,500; each retained
three ores, one committed receipt, active cooldown and zero locks. Stock stayed
eight. Both attempts to purchase were refused; reopening replayed no effects.
Temporary Alice-only setup privileges were revoked before assertions.
Report SHA-256: `f883841cba1eab991c3772e082b49197bd10422795b01fabec304ab5eba5c09b`.
Earlier failed input-timing evidence is retained, not reclassified as success.
Other bounded live cases and recovery limits are in LIVE_AUTOMATION.md.

## Artifact and provenance

`RELEASE_2.0.0.files.json` records all 71 archive entries with sizes and hashes.
The tarball installed offline in a new consumer, without lifecycle scripts or
runtime npm dependencies. Public API generation, SQLite/tutorial refusal and
strict TypeScript consumption passed. The changelog has no Unreleased section.

The repository's Java files are original API-only test fixtures, not external
engine sources. A local comparison against 5,154 reference Java files found no
matching twelve-line implementation body in the 14 first-party fixtures.
The source/package audits also reject game binaries, saves, external Java
package declarations and private runtime checkout paths in shipped code.
This overlap check is a safeguard, not a general copyright-provenance proof.

## Explicit limits

- Required corrected files have blocking per-file coverage gates; no claim of
  100% across all legacy code or exact generated-Lua line/branch measurement.
- Fixture world callbacks/catalog boundaries remain identified doubles.
- Game, SQL and world writes are not one atomic transaction; ambiguous effects
  retain reconciliation barriers. Mixed partial restores are unsupported.
- Native asynchronous crew creation is not an exactly-once crash-safe journal.
- Unsupported tutorial, delayed follow-up and wait-until exports remain blocked.
- Arbitrary Lua round trips, all possible crashes and replacement engine builds
  are not certified. L07+ remains outside this corrective delivery.

Publication scope is the user's authorized versioned push to Git main. No npm
registry publication is implied. The hosted preview is a separate deployment.
