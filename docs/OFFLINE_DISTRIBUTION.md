# Offline browser candidate

The local `3.0.0-dev.0` build is for qualification. Integrated native
acceptance, an independent review and live rollback still remain open.
The optional connector is deferred. This build cannot activate it.

## Build and copy

Use the locked development installation and Node.js 20 or newer:

```sh
npm ci
npm run build
npm run test:coverage:offline-build
npm run test:distribution
npm run test:browser
```

`npm ci` is the online development-install step, not an offline end-user
requirement. The resulting browser distribution contains:

- The editor embeds both `ui/npccreator.svg` (also used in the README) and `ui/favicon.svg` for the browser tab.
- `ui/index.html`: embedded pinned Blockly 10.4.3, business core and the capture,
  preview and storage Workers. The illustrated manual and its localized WebP
  screenshots are embedded in the same file.
- `ui/assets/blockly/`: the exact public dependency media files.
- `ui/THIRD_PARTY_NOTICES.txt`: public dependency license notices.

Copy all three together. Open `index.html` through `file://` or serve this
directory through an ordinary static server. Preserve relative media paths; do
not copy the HTML alone. No external script, Google Fonts or game Java sources
are needed. System fonts replace remote fonts; editor sounds are disabled.

The existing npm package file allowlist includes these browser artifacts. No
build command publishes, contacts a game server or changes a live world.

## Verify an archive

On the Linux qualification host, `npm run test:distribution` uses GNU tar
and npm in offline mode. It packs twice, checks the exact file list against
authored sources and shipping assets, rejects links and unsafe or duplicate
paths, and compares extracted bytes against the build. Each member is limited
to 8 MiB and the expanded package to 16 MiB. The production dependency tree
has a pinned content digest. An obsolete generated module in `dist` fails
qualification. Preserve local changes and build into a fresh checkout if
your output directory contains old generated modules.

The command validates, packs and compares a three-NPC fixture outside the
checkout. It also checks exclusive report creation. Keep
`coverage/distribution-manifest.json` with the build. It identifies the npm
archive, each file and the fixture package by SHA-256. To retain an archive,
run `npm pack --offline --ignore-scripts` and verify its SHA-256 against the
manifest. Copy the complete verified archive to the offline host and extract
it into an empty directory. From its `package` directory, use
`node dist/cli/main.js --help` or open `ui/index.html`. Neither operation
requires an npm install, a running game or Java.

## Browser behavior and evidence

The offline browser recipe uses a fresh Chromium context with networking
disabled and **no route that substitutes a CDN response**. It opens, edits,
exports a complete admitted project and downloads exactly its compiled Lua.
It checks native Worker operation and a second context with both Workers and
IndexedDB absent. It requires zero external dependency requests and page errors;
positive controls prove those observers detect deliberate attempts/errors after
the application assertions. Normal storage additionally restores the edited
project after reload.

When IndexedDB is absent, startup opens the default project only if the
workspace is empty. The draft stays unsaved and retains the normal explicit
manual-backup guards. JSON/Lua exports remain available. Never interpret this
fallback as persistent storage or promise recovery after closing the page.
Storage corruption or a denied existing recovery store is not silently replaced
by a new project. Other browser versions/origin policies remain unqualified.

The build rejects a changed Blockly version/license and absent or duplicated
HTML injection markers. Compiler or missing-media failures occur before output
publication. Tests compare repeated actual HTML builds byte-for-byte and every
distributed media file with the locked dependency. The coverage gate includes
both build modules and their tests with 100% per-file thresholds and no exclusion.
This is not yet a complete deterministic archive/resource/security receipt.

The 2026-10-08 local candidate passes eight build tests at 100% per-file coverage,
657 project tests/85 files and 29 real browser recipes/11 files, with all four
coverage metrics at 100% under blocking gates. All browser recipes now open
the actual embedded dependency without any CDN substitution; the 48 exact
canonical capture comparisons remain required. An earlier browser gate correctly
failed coverage on three obsolete CDN-route lines despite its 29 assertions
passing; those dependency substitutions are removed, not excluded from coverage.
The additional build gate is mandatory in the sequential release command.
The same release command also runs `npm run test:performance:chromium`
after the functional browser suite. The command checks project integrity on
every edit at 250, 1,000 and 5,000 nodes and records the p95 for comparison.
Release qualification requires the functional assertions and driver coverage.
These are scoped candidate results, not an integrated release receipt.

The historical archive/CLI samples below predate the change to
`3.0.0-dev.0` on `Update3.0.0`. They are not the version-3 release
artifact and must not be published as one. Final release versioning, signed-off
manifest/migration diff and rollback qualification remain open.

A local L15-A preparation pass on 2026-12-11 built two byte-identical
`2.0.0` npm archives from the history-compaction candidate. SHA-256 is
`6ad9419b247d833dc3bdddfbf9565d6b0980d2acf6deb10455bdcbf206d27f1c`.
The 293 entries have unique relative paths and ordinary file types. The
archive contains the bundled CLI dependencies and local browser assets.
The extracted CLI validates the multi-NPC campaign fixture and exports three
scripts with source maps. Installed LuaJ parses all three successfully. The
offline build test confirms byte-identical HTML and exact installed media.
The extracted browser package also passes the offline Chromium recipe with
native Workers and with both Workers and IndexedDB disabled. Both modes open,
edit and export the project and exact Lua without loading a remote dependency.
Native storage in the extracted build also restores the edit after a reload.
These are local artifacts under `/srv/dev/npcc-l14-history-9jLwwf4y`, pending
the version-3 package and integrated qualification.

A separate local smoke test builds two identical `2.0.0` archives containing
the production segmented checkpoint transport and extracts one. The archive SHA-256 is
`4b6cb7b261db227aa07f19f148bb5149db8d4fdfeb974a289ab0adf708a359a1`.
The archive's 293 entries match the expected relative path and file type
checks, with no external Java artifacts. The extracted editor passes the
offline native and fallback checks. The extracted CLI validates the campaign
fixture and emits three source-mapped scripts. Installed LuaJ compiles all
three. See `/srv/dev/npcc-l14-durable-5oo1HkxA` for this development sample.

Two local archives built again after the recovery fix are identical, with
SHA-256 `a06a81cce424108b72b7cc7dfe8889170d0716d4448996c62fbf7b75be596b40`.
The 293 files still qualify under the same archive checks. Their extracted CLI
exports are byte-identical to the first local candidate, and the same two
offline Chromium modes pass against the rebuilt archive.

On 2026-12-12, two local archives of the combined save-receipt and JSON
editor build were identical again. The SHA-256 was
`6cacec3aab32a8a4a5a2cd4183bc39c44f510c3c0ee5d870f3e3fbf1f4b47dfc`.
All 293 entries were regular files with unique package-relative paths. The
extracted editor passed the two offline modes. The extracted CLI validated
the campaign fixture and generated the same three scripts and source maps
as the prior candidate. Installed LuaJ compiled all three. This archive
precedes the installation notes below and retains development version
`2.0.0`. Evidence is in `/srv/dev/npcc-chromium-measurements-pWBQkNsC`.

## Review a project update

Keep both business projects and the exact installed scripts. In a separate
staging directory, choose an existing dialogue ID from both projects.
The following example uses the English campaign and the editor's batched
SQL profile. Omit `--batch-sql-reads` for scalar output.

```sh
node dist/cli/main.js project-validate current.json
node dist/cli/main.js project-pack current.json --dialogue dialogue-recruiter --locale en --batch-sql-reads --out scripts.json
node dist/cli/main.js project-plan current.json --previous prior.json --dialogue dialogue-recruiter --locale en --batch-sql-reads --out review.json
sha256sum scripts.json
```

Compare the digest with `current.packageSha256`. Review the affected NPCs,
script paths, source maps and each migration requirement in the
[report format](API.md). The previous snapshot is recompiled with today's
compiler. Check archived script bytes independently. For a first installation,
omit `--previous` and inspect the existing world before assigning scripts.

Confirm engine and runtime compatibility. Compare each namespace with the
world save, check campaign progress and verify service instance keys. Treat
a changed namespace as a potential loss of access to prior progress. Resolve
schema and state differences on a copy of the complete world before rollout.
Check private resources locally, including their expected byte lengths and
hashes, and inspect any custom Lua effects manually. The report performs no
activation, database connection, data migration or rollback.

## Stage and assign a native dialogue

The StarMade-Open source profile at `e5a3b49d8` provides the in-game
administrator command `/creature_script <filename.lua>`. It uses the
administrator's selected AI creature. The native handler checks for a file
under `data/script/` relative to the game server's working directory, then
sets that creature's conversation script. Use a simple filename and verify
the selected creature before assignment. A remote command issued without
the in-game selection has no verified assignment path.

1. Validate the project and export its Lua and source maps. Retain the exact
   export and its hash with the target engine and project revision.
2. On the disposable qualification server, record the target creature and
   its existing script name. Keep a copy of the existing script. Stage the
   candidate under a fresh filename in the server's `data/script/` directory.
3. Select the intended creature as an administrator and issue
   `/creature_script candidate.lua`. Check the server's confirmation for that
   creature and filename. In a fresh conversation, verify that the generated
   dialogue loads and that the expected choices and effects run.
4. To roll back the assignment, select the same creature and reassign the
   recorded previous filename. Open a fresh conversation to verify it. Use
   the whole-world procedure below for a separate, explicitly authorized
   data restore.

The procedure follows the source contract. Qualification of the version-3
candidate still requires its own live receipt and rollback rehearsal.

## Restore boundaries

Back up/export browser projects before replacing application files. Code rollback
means restoring the previous browser files or native Lua scripts, not deleting
IndexedDB or HSQLDB data. Keep business project backups separately from the code.

This development candidate opens the browser project database at version 3
and adds a `history` store. It reads version-1 and version-2 databases and keeps
their existing project records intact during upgrade. A later write moves a
large history into separate records in one transaction. When rolling back to
an editor that opens database version 2, test the older editor in a separate
browser profile and import exported project files. Keep the upgraded profile
for access to its full checkpoint history.

Native world progress remains in the world's HSQLDB. Restoring game data requires
a coherent whole-world backup, including player data; do not combine an old
player save with a newer database. Replacing this browser build does not migrate
or restore a world. Native installation/assignment and final rollback rehearsal
still use the separately qualified game contracts and remain L16 work.


### Updating the illustrated manual

After a layout change, build the editor with `node ui/build.mjs`, run
`node tools/capture-manual.mjs` with the project Playwright Chromium installed,
then rebuild. The capture tool opens fresh offline contexts for all six
locales. It uses only the bundled Welcome Kiosk, measures two controls per
crop and writes `ui/src/manualScreens.json`. Inspect the crops and position
of the arrows before committing. The editor never captures a user's project.
Run `node --test test/browser/manual.qualification.mjs` to check the embedded
images, chapter navigation, reference entries and unchanged draft and Lua.
