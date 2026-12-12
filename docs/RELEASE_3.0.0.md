# Native 3.0 development qualification

This is a development checkpoint. Full qualification on one revision,
live two-player testing and independent approval remain open. The optional
connector is deferred. No release or platform certification is implied.

## Replay the delivery campaign

From the repository root with Node 20 and the locked dependencies installed,
use a new output directory for each run.

```sh
set -eu
npm run build
out=$(mktemp -d)
project=examples/projects/delivery.json
cli=dist/cli/main.js
node "$cli" project-validate "$project"
node "$cli" scenario-test "$project" --scenario two-players > "$out/result.json"
node "$cli" project-plan "$project" --dialogue dialogue-recruiter --batch-sql-reads > "$out/plan.json"
node "$cli" project-pack "$project" --dialogue dialogue-recruiter --batch-sql-reads > "$out/scripts.json"
echo "$out"
```

The recruiter starts the quest. The trader collects three blocks of type 5.
The commander grants 25 credits. Alice starts with three blocks and ends
with zero and 125 credits. Bob retains two blocks and 100 credits. Check all
ten assertions. The simulator uses deterministic ports. A simulator pass
does not establish native effects or atomic world saves.

## Before assigning scripts

Review the [offline runbook](OFFLINE_DISTRIBUTION.md) and
[deployment report](API.md). This sample uses the fixed project ID
`npcc_l16_delivery`. Use a disposable world. Compare prior projects and
actual installed script hashes before replacing any assignment. Retain the
previous scripts, project files and a complete consistent world backup.
A code rollback leaves existing player progression in place. Never combine
player files and HSQLDB from different save points.

## World and project upgrade rehearsal

Development evidence from 2026-12-12 UTC. Source tag v2.0.0 resolves to
90786daa0f3d322e8b1f731d9546f5cf815780fc. The current compiler is based on
9abcab27e38a59c27becb393bb8b72035da2a584 with the deployment comparison
fix under test. Target StarMade 0.304.7#20260628_193755 uses Java 21,
installed LuaJ 3.0 and HSQLDB 2.3.4.

## Project migration

All six tagged workspaces preserve their exact original JSON bytes, explicit
project and module IDs and round-trip through the version-one project codec.
The kiosk, toll booth and recruiter produce typed packages with source maps.
The delivery quest, reputation shop and guild faction hub retain opaque
semantics. Typed packaging refuses them. Explicit compatibility export from
the reopened project succeeds. The [migrated projects](../examples/projects/v2/) and
[regression tests](../test/project-upgrade.test.ts) are in the source checkout.
The tests pin the SHA-256 of each original serialized workspace from the tag.

## Save migration and code rollback

Two copies of the untouched snapshot were used. Each test opens the HSQLDB
with ifexists=true, initializes scripts using LuaJ from separate working
directories, reads all user tables, hashes sorted length-prefixed JDBC values
with distinct SQL NULL markers, closes HSQLDB and checks player file hashes.
Each row of the table below starts in a fresh JVM. No dialogue or player
callbacks were invoked. The first copy had also been used to check the
database connection and debug the hashing code. The second started from
the complete snapshot. The extra Java security module opening belongs
only to the test digest helper.

| Stage | Tables | Rows | Unchanged player files |
| --- | ---: | ---: | ---: |
| Recovered copy before scripts | 134 | 314 | 12 |
| Six v2.0.0 scripts | 159 | 321 | 12 |
| Six migrated scripts and three campaign scripts | 169 | 325 | 12 |
| Six v2.0.0 scripts again | 169 | 325 | 12 |
| Independent reopen | 169 | 325 | 12 |

Every table present before a stage has the same row count and digest after
it. Code rollback does not delete the new definitions. The only inter-copy
difference is the new campaign definition UUID. A separate read-only query
verified two valid distinct UUIDs, identical quest keys and equal descriptor
SHA-256 matching the actual deployment report
f5242ffe8830b010b0fcbe566a14eb226243d1a441f506930284b70b4e74d9c2.
This is a startup
and code rollback rehearsal. Live assignment, interaction and progression
checks remain separate. Do not copy the private world or raw database reports
into the distribution.
