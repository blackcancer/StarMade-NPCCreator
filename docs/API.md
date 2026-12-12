# API Reference — StarMade NPC Creator Library

> TypeScript fluent API for generating StarMade NPC Lua dialog scripts.  
> Package: `starmade-npccreator` · Version: `3.0.0-dev.0` (local development build)

---

## Table of contents

- [Durable project format — development worktree](#durable-project-format--development-worktree)
- [Installation](#installation)
- [Shared navigation IR — development branch](#shared-navigation-ir--development-branch)
- [DialogBuilder](#dialogbuilder)
- [NodeBuilder](#nodebuilder)
  - [Dialog flow](#dialog-flow)
  - [Crew actions](#crew-actions)
  - [Item actions](#item-actions)
  - [World actions](#world-actions)
  - [Communication](#communication)
  - [Advanced](#advanced)
- [LuaEmitter](#luaemitter)
- [ScriptDefinition](#scriptdefinition)
- [DialogNode](#dialognode)
- [HookDefinition · Hooks](#hookdefinition--hooks)
- [HOOK\_RESULT](#hook_result)
- [JAVA\_CLASSES](#java_classes)
- [HsqlState](#hsqlstate)
- [DialogObject interface](#dialogobject-interface)

---

## Durable project format — development worktree

L08/G3 is qualified on `Update3.0.0`, not a released API or a hosted interface
update. The local default browser is connected to the project workflow. The
frozen complete qualification passes 1,489 application tests, the separate
359-test project gate, 12 real-browser scenarios, seven native examples, 248
runtime scenarios and all contracts, with every required per-file gate at 100%.
Independent review accepts the final boundaries; L09–L16 and live acceptance
remain open. See the [qualification receipt](SHARED_CORE_QUALIFICATION.md#l08g3-frozen-integrated-qualification--2026-10-03).
The L07 receipt below refers to its committed
frozen sources, not every subsequent worktree change.

`NpcProject` has `format: 'npc-project'`, `schemaVersion: 1`, `project`,
`semantics`, `preservation` and `presentation`. `projectSchema()` exposes its
caller-owned JSON Schema description: modifying it cannot alter validation or
later descriptions. `loadNpcProject(original)` retains the exact input and
returns a decoded editable document plus semantic diagnostics, or read-only
original preservation for malformed/future formats. Structural load is not
runnable admission. `serializeNpcProject` exports invalid semantic drafts
without erasing their references, using compact transport when pretty formatting
would exceed the 32 MiB input ceiling. The bounded decoder additionally checks JSON
object safety, safe integers, ownership, references and resource budgets.

Business collections include namespaces, NPC definitions, dialogues, nodes,
ordered stable choices, quests/stages, scoped variables, localized text,
version-pinned module references, catalogues, scenarios, resource descriptors and
non-executable authoring drafts. Drafts have stable business IDs, an explicit
`blockly-draft/v1` profile and flat block definitions/connections without editor
coordinates or collapse state. Disabled and detached drafts affect semantic
diffs, but never request runtime helpers or execute merely because they are saved.
An NPC definition ID is not a deployed entity ID. Display labels, immutable Lua
symbols and HSQLDB `projectId/moduleId` are distinct. Variable occurrences use
`variableRef`, display destinations use `nodeRef`, and quest occurrences use
`questRef`/`objectiveQuestRef`. Only legacy quest-key profiles currently lower;
module instances and unknown quest profiles block affected compilation until
their owning later lots implement them. Reserved data is not a simulated no-op.
Targets are requested metadata, not proof that a host/runtime has admitted them.

`projectDialogueIR(project, dialogueId, locale?)` resolves business references
and runs the closed L07 decoders. `compileProjectDialogue` uses that complete IR
and the shared native backend; it never consults Blockly layout. Missing text
translations, malformed references, active opaque nodes and unsupported
operations block output. `projectSemanticSnapshot` ignores presentation and
declaration ordering but preserves choice/stage ordering, enabled state and
source content belonging to active/retained opaque nodes.

Conversation variables are destinations of explicit live reads and declare
`initialValue: null`. Non-null conversation initializers are preserved as drafts
with `PROJECT_CONVERSATION_INITIAL_VALUE_UNSUPPORTED`, not silently dropped or
emitted as an unimplemented initializer. Module literal initialization is distinct.

`projectFromDialogue` allocates distinct business IDs and stores an ID migration
map and original backup. The browser `importProjectWorkspace` adapter assigns
missing block IDs before loading, preserves exact original JSON and refuses to
invent contracts for raw Lua. Its repeat-migration receipt reuses an already
migrated original; original export is a separate operation, not an automatic
rollback. A selected-dialogue import retains other NPCs, resources, modules,
catalogues, scenarios and originals. Multi-dialogue imports require explicit
selection. Namespace changes are blocked for explicit progression remapping;
they do not become a rename side effect or a world-data migration.

`forkNpcProject(project, options)` is the separate, explicit whole-document
duplication API. It requires a new `identity: { id, name }`, `acknowledged: true`
and `progression: { mode: 'preserve' }` or
`{ mode: 'remap', namespaces: [{ id, projectId, moduleId }, ...] }`.
IDs inside the document remain stable and project-local: this is **not** an entity
merge API. Source/options are bounded data, the result is independent of its
source, and invalid references or colliding document identities are refused.
Preserve mode intentionally shares the existing world progression, including
opaque source. Remap mode requires exactly one destination for every namespace,
new HSQLDB project IDs outside the source set, and bijections preserving both
project-shared table groups and `(projectId, moduleId)` aliases. It refuses split
or merged groups, arbitrary custom effects, opaque/inactive authoring data and
unimplemented profiles rather than rewriting source or promising equivalence.
Its supported typed dialogues pass the shared IR decoder before remapping.
Originals/migration records stay exact and non-authoritative; stale workspace
caches are discarded. Neither mode connects to HSQLDB, copies or deletes rows,
resets a world, or proves that destination namespaces are unused by another
project. Keep a coherent full-world backup before any separate deployment.

```typescript
const sharedCopy = forkNpcProject(project, {
  identity: { id: 'copied-project', name: 'Copy' },
  acknowledged: true,
  progression: { mode: 'preserve' },
});
// For independent addresses, supply mode: 'remap' and the complete namespace
// mapping; preserve existing sharing groups and use other HSQLDB project IDs.
```

The default browser offers both explicit duplication controls with separate
progression warnings. It generates a new HSQLDB project ID for each old project
group in remap mode, preserving module IDs and aliases. The existing CAS/open
boundary saves a complete pre-replacement checkpoint, refuses saved identity
conflicts, and provides cross-document undo/redo. Cancel/refusal leaves the
authoritative project intact. Storage denial still requires the existing manual
backup acknowledgement; duplication is not permission to overwrite recovery.

`captureProjectWorkspace` is a distinct explicit-edit boundary: it does not treat
an earlier import-source match as an automatic undo. It retains imported originals
and bounds superseded edit receipts separately from session history. Edits keep
business node/choice/draft identities, opaque-node identity, text keys, other
translations and variable display labels. The new v1 schema is still unreleased;
its mandatory `drafts` collection is not a migration of a previously released v1.
`verifiedProjectWorkspace` stages the actual cached workspace and compares its
semantic projection to the business document; it never trusts a stored hash.

`loadWorkspaceSilently` preserves the caller's event group, undo recording and
nested suppression. For the qualified Blockly 10.4.3 loader, it owns the public
serializer sequence: clear in ascending priority, load in descending priority,
close only its acquired text-width cache and SVG resize phases in `finally`, then
construct/fire `FinishedLoading`. Borrowed cache leases remain with their caller.
The installed Node/browser loader is selected by its observed function-body
signature, a code capability, not an integrity check or admission shortcut.
`bindBundledWorkspaceLoading` binds the actual pinned minified capture dependency
before Worker jobs; it accepts no project receipt or validation flag. A replaced
public loader loses that binding and delegates with its original receiver.
Workspace validation, staging, rollback and complete project admission remain
unchanged. This does not provide a generic incremental import or a latency claim.

Stale, unsupported or unavailable caches are refused without modifying the
project. `projectBlocklyProjection` can regenerate supported business graphs
through the owned compiler/parser only after a rooted structural bijection proves
node content, choice order, shared nodes, effects, routes and declarations equivalent.
It restores business IDs in provenance before verifying a subsequent edit capture.
An unrepresentable graph or uncached disabled draft receives a read-only view;
it does not become a silently simplified Blockly graph. Known opaque legacy
workspaces may be displayed from their authoritative original, not stale cache
fields; active opaque content still blocks typed compilation.

`importProjectLua` uses the [luaparse syntax tree](https://github.com/fstirlitz/luaparse)
for a declared Lua 5.2 native text-graph grammar: system/factory lifecycle,
literal text constructors/formatting, choices, markings and root selection.
Unknown actions, arbitrary functions, dynamic expressions and syntax failures
retain their entire original source as blocked opaque data. No Lua or Java is
evaluated.

Literal text/choice labels containing recognized editor placeholders are also
opaque (`LUA_LITERAL_PLACEHOLDER`): a Lua literal `{name}` must not become a
dynamic partner-name read. The check applies after literal `format()` arguments
are rendered too; unknown or differently cased brace text remains literal.
Non-ASCII decimal byte escapes are preserved as `LUA_BYTE_STRING_UNSUPPORTED`:
Lua bytes and Unicode editor strings are different domains. Raw Unicode and
ASCII escapes remain supported; escaped backslashes are not mistaken for bytes.

Workspace import supports broader owned L07 contracts through the
existing authoring adapter, not through guessed Lua grammar. Three actual
advanced examples contain raw custom conditions and are preservation cases,
not silently promoted typed IR. The published legacy editor remains unchanged;
the rebuilt local default editor now uses the unqualified new project workflow.

`createProjectSession` maintains complete project undo/redo, an async generation
token and ordered saves. Its optional third `yieldTask` argument paces large
checkpoint/receipt admission; the browser supplies actual host tasks. Storage
adapters must atomically compare revisions.

`createProjectSessionFromText(original, store, yieldTask?)` performs complete fresh
raw-text admission, canonical formatting and descendant freezing before returning
`{ session, diagnostics }`. Non-string input rejects with `PROJECT_TEXT_REQUIRED`
before coercion, parsing or freezing caller data. Malformed text returns a null session with its actual
diagnostics; scheduler failure rejects without publishing partial state. Only the
private factory passes those same admitted bytes and frozen tree to the session.
No caller-provided project, validation flag, old read or DTO receipt enters this
path. Public `createProjectSession(project, ...)` still checks mutable DTOs through
the ordinary serializer. Large browser opens use the raw-text factory and keep
their existing generation/workspace guards, explicit dialogue selection, service
migrations, namespace checks and independent storage receipt admission.

`start()` refuses divergent saved recovery rather than overwrite a loaded file;
`start(true)` is an explicit restore decision and still rejects intervening
edits. `replace` requires confirmation, saves a pre-replacement checkpoint and
rejects stale work. Manual file export remains usable after storage denial or
quota failure. The browser adapter uses `starmade-npc-projects-v1`, with keys per
business project and 20 explicit history snapshots. Recovery-v1 is untouched.
Opening a project file is the fallback on unavailable/file-URL browser storage;
browser-local autosave is never a user-owned backup or a game save.

The internal checkpoint read boundary returns the fully checked envelope and
its completely parsed current project from one invocation. Ordinary paced reads
do not also format or freeze an unused session snapshot. Startup alone uses a
private prepared read that computes canonical bytes and freezes its own tree.
Session startup adopts that invocation's canonical snapshot without replaying
the generic synchronous mutable-DTO serializer. Navigation uses that
same private operation-local project, rather than parsing its current text twice.
An envelope-only helper checks descriptors, exact fields, revision/history limits
and identity; it is explicitly not project admission or permission to write.
The IndexedDB writer uses it only for a new receipt built internally from the
exact primitive input already fully admitted in that operation and the actual
fully admitted old record/history. No caller-supplied valid flag, DTO receipt,
earlier read or shared cache can enter that path. Public writes and reads remain
fresh, and sessions still fully validate returned storage receipts independently.

`createProjectStore(indexedDB, yieldTask?)` completely admits new primitive input
and a privately read old checkpoint before opening the final strict read/write
transaction. Inputs and stored records above 64 KiB use the shared paced walkers;
small inputs still receive complete synchronous admission. The cutoff selects
scheduling only. No timers/dummy requests keep an IndexedDB transaction alive.
Immediately before `put`, the actual record receives fresh exact envelope checks
and must match the private admission's revision, current string, and every history
string. Absence/insertion/removal or any changed field refuses the operation,
even when a writer retained the same numeric revision. Selection follows the
same rule before writing navigation. Raw/list recovery remains discoverable but
never grants admission or a write permission. `readProjectCheckpointAsync` owns
a detached envelope before yielding, so later caller mutations cannot retarget
its in-flight read. Session recovery/history authorization rechecks generation
after complete receipt admission; save/replace still independently admit storage
receipts and verify exact requested bytes/revision. This does not establish the
frozen responsiveness/resource budgets.

`createProjectSession.prepareUpdate(original, expectedGeneration?)` admits a
complete serialized candidate without changing session authority. Invalid shape
returns `null`; an obsolete generation throws. A successful result is an
immutable handle with a detached, deeply immutable `project` and a session-bound
`commit(migrations?)`. Commit rechecks the originating generation and live service
rules/reviewed migrations before changing history or current bytes; a second commit
is stale. The handle is not a caller-provided validation flag, and calling its
commit with another `this` cannot redirect authority. A replaced host parser never
causes its caller-owned DTOs to be retained or frozen. The existing mutable-object
`update` port retains its ordinary complete admission. Browser capture uses this
prepared candidate across its final task boundary, retaining fresh actual
workspace/export/owner and namespace checks immediately before commit.

`createProjectSession.prepareUpdateAsync(original, yieldTask, expectedGeneration?)`
has the same immutable-candidate/commit contract, but paces complete tree, shape,
business-reference and freeze walks in 2,048-unit quanta. Supply an actual host
task (for example `setTimeout`), not only a resolved microtask, for browser input
responsiveness. Raw text is its only admission input; no caller-supplied DTO or
"already valid" flag is accepted. Native parsed trees remain private, and replaced
parser DTOs undergo full descriptor validation and detachment before any yield.
The session checks generation at each yield and on completion/commit. Large editor
imports and captures use this path above 64 KiB; the cutoff chooses scheduling,
not validation or supported size. Capture checks live ownership during private
work and the exact complete actual workspace again immediately before adoption.
No partial candidate grants authority, and canonical bytes/history/service
migration checks are retained. Native parse/stringify and complex individual
entities can still block: this is not frozen-budget qualification.

The new `createProjectEditor` browser controller connects these boundaries to a
real Blockly workspace and project CAS session. It supports explicit selected
dialogue open, conversion, edit capture, model-only compilation, saved history
and whole-project undo/redo across project identities. Replacement checkpoints
and async generation guards prevent canceled or stale operations from replacing
later edits; invalid/future input remains available for exact original export.
Its asynchronous capture now yields browser tasks before host admission and
before adoption, rechecking the caller predicate, owner, generation, full export
and actual workspace after each boundary. Service/scope/history admission stays
synchronous and fresh at commit. `captureAsync` retains detached mutable result
projects; the internal `captureReadViewAsync` presentation port borrows the
session's deeply immutable project view instead of copying a model the UI does
not mutate. Neither port accepts a caller-provided validation/admission flag.
The default browser awaits all complete authoring/simulation/catalog/text panel
stages before publishing the current preview. A cancelled render is rebuilt on
BFCache restore even when business bytes are unchanged; no hidden panel or row
is dropped from the completion barrier. The browser's save acknowledgement joins
the current preview publication, and pending complete panels or preview work keep
`hasUnsavedWork()` true even when a reopened document already matches storage.
These presentation ports do not change the durable CAS write or authorize manual
backup on a publication failure. Simulation execution controls are invalidated
synchronously before the paced refresh; fixtures and reports remain unchanged.
These development changes do not certify
L14's frozen responsiveness or resource budgets.
Unavailable persistence allows manual file editing/export, without inventing a
successful save. Replacement/undo in that mode requires an injected
`manualCheckpoint({ projectId, current })` port returning the exact `current`
and `confirmed: true` after explicit user-owned backup approval; absent or
unconfirmed backup refuses the replacement. Storage is retried when available,
and divergent/corrupt records or CAS conflicts never qualify for that fallback.
`invalidate()` cancels asynchronous replacement after an unapplied JSON edit
without interpreting that text as admitted business data. Same-project namespace
changes are refused, not treated as an ordinary JSON edit or a game-save migration.
`compileLegacy()` is a separate explicit compatibility path for whole retained
`WORKSPACE_UNSUPPORTED_SEMANTICS` originals. It validates and compiles that owned
workspace source with the shared native backend, never stale presentation fields
or arbitrary Lua. It is not typed IR or simulator admission.

`createProjectUI` connects the default local controls, whole-project export,
raw-original export, saved-project discovery, selected dialogue, checkpoints,
history, undo/redo and JSON edits. Unapplied JSON is not an autosaved business
document: it survives blur/autosave, guards unload, cancels stale imports and
requires a separate downloaded draft backup before replacement. Future/corrupt
saved envelopes can be discovered/exported but never authorize writes. Legacy
recovery is validated and copied without modifying recovery-v1. UI chrome has
English plus five translated catalogues; it is separate from the dialogue export locale.
The browser project database retains its name and upgrades to version 2 with a
separate `navigation` store; it does not rewrite version-1 project checkpoints.
`createProjectStore().remember(projectId, dialogueId)` validates the existing
checkpoint and exact dialogue (or `null` for an empty project), then resolves
only after a strict transaction commits. `navigation()` returns that cursor or
`undefined`; malformed metadata is rejected, never silently replaced. The
default UI prefers this authority to legacy optional localStorage metadata and
refuses a dangling cursor with `PROJECT_NAVIGATION_MISSING_PROJECT`.
`createProjectEditor` has an optional asynchronous
`saveNavigation(projectId, dialogueId)` port. Its complete project/navigation
receipts are serialized in invocation order, with the selected dialogue captured
at invocation. `hasUnsavedWork()` stays true while a receipt is pending or its
navigation commit has failed, even if the project checkpoint already committed.
Retry clears the failure only after a successful receipt. These are two durable
transactions, not an atomic project-plus-selection commit; a crash between them
can retain the prior cursor, without rolling back or deleting either project.
An empty project opens with explicit `null` dialogue selection and remains a
complete exportable/recoverable document; it never fabricates a greeting or admits
Lua output merely to fill the view. Multi-dialogue files require a selection
before replacement, and selected-dialogue edits/history preserve other NPCs.
Three initial Chromium receipts cover committed close/reopen recovery, complete
backups, conflicting tabs, exact unsupported/invalid-UTF-8 originals and refused
writes with explicit manual checkpoints. They do not qualify an OS/browser crash
before transaction completion or establish the full integrated/per-file gate.

`projectBackup`/`validateProjectBundle` handle a data-only JSON/base64 backup,
not ZIP extraction or a deployment package. Admission checks exact paths,
file/directory collisions, canonical encoding, entry/total byte budgets and
SHA-256 content hashes. `PROJECT_LIMITS` keeps documents at 32 MiB, individual
resources at 8 MiB and decoded resources at 24 MiB. `PROJECT_BUNDLE_LIMITS.bytes`
separately bounds JSON quoting, base64 expansion and path/entry overhead; it does
not enlarge any embedded-document or decoded-resource limit. A complete admitted
24 MiB resource set therefore remains re-importable. The JSON-domain utility
`assertProjectJson(value, byteLimit?)` defaults to the document ceiling; only a
codec's explicit bounded envelope budget changes that utility's byte ceiling.
Private resources require explicit boolean `true`, not a truthy string/object. This does
not authorize redistribution of private game resources or provide host
admission. The JavaScript parser is bundled with its MIT notice so the npm CLI
can install offline without undeclared dependencies; no Java source/JAR is shipped.

Validation snapshots the complete admitted envelope before asynchronous hashing,
so caller mutation cannot replace checked paths or later entries while WebCrypto
yields. Digest ports receive separate byte copies and cannot modify the admitted
resource buffers. Explicit legacy export also validates business references and
requires the retained workspace's exact declared progression namespace; missing
references do not bypass the scope check. Invalid drafts remain preservable and
exportable, with blocking reference diagnostics in the browser.
Workspace migration captures the validated greeting scope before compiling
unsupported actions. Error preservation retains that scope and permits later
repair, but never adopts a changed existing scope. A missing/disabled root keeps
the original `MISSING_ROOT` diagnostic rather than inventing a namespace.

```text
starmade-npc project-validate INPUT
starmade-npc project-compile INPUT --dialogue ID [--locale LOCALE] [--batch-sql-reads] [--json] [--out NEW_OUTPUT]
starmade-npc project-pack INPUT --dialogue ID [--locale LOCALE] [--batch-sql-reads] [--out NEW_OUTPUT]
starmade-npc project-plan INPUT --dialogue ID [--previous PROJECT] [--locale LOCALE] [--batch-sql-reads] [--out NEW_REPORT]
```

Project reads have a 32 MiB ceiling; existing IR commands retain 2 MiB. Output
publication remains exclusive and atomic at the file boundary. These commands
do not run simulator scenarios or contact a server. `test:coverage:projects`
includes every project module, browser project adapter and project test under
blocking `--per-file --100 --exclude=''`; the full qualification alias requires
this gate without replacing or weakening existing native/browser/contract gates.

The local authoring UI uses `createAuthoringUI` over this controller, not another
business editor. Typed entity/search/reference records and the read-only overview
are derived from project IDs; only checked node/choice/draft mappings expose
Blockly edits. Cached business/block addresses are recalculated through migration
before an editable view is reused. Model and projection diagnostics are combined
without treating a valid IR as proof that its view is editable. Native validators,
connections and undo/event grouping remain authoritative for keyboard edits.
The separate `test:coverage:authoring` gate covers every `ui/src/authoring*.js`
and `test/authoring-*.test.ts` file at blocking per-file 100%, without exclusions.
The qualification alias now requires it. The working Test view uses the shared
deterministic simulator below; its report is not a native execution receipt or
host capability-admission claim.

### Central dialogue translations — development branch

`projectTextReport(project, ['en', 'fr'])` returns a version-one deterministic
report containing central keys, typed contracts, enabled/draft consumers and
precise missing-translation paths. Omitting the locale list inspects the project
dialogue locale plus every saved translation key. It never invents a fallback.
All reads require an own translation property; inherited JavaScript members
such as `toString` cannot become authored text. Invalid locales/shapes throw
`ProjectError`; unsupported or inconsistent substitutions are diagnostics.

The browser export-locale control is idempotent for its already committed value.
Repeated native change/blur events do not reopen the project or discard a newer
central-text/JSON draft. A different locale still uses complete project admission,
normal backup/scope guards and explicit missing-translation diagnostics.

The browser translation selector compares every actual option's type, value and
label against the complete current text list. Changed lists are built off-DOM
and attached once; unchanged option identity and form selection remain intact.
The full report is still recomputed and foreign report/option mutations repaired.
This presentation optimization does not replace the current business-draft guard.

```ts
import {
  projectTextReport, updateProjectText, compileProjectPackage,
  createLocalizedDialogueSample,
} from 'starmade-npccreator';

let nextId = 0;
const project = createLocalizedDialogueSample({
  engine: 'explicit-target', lua: '5.2', runtimeAbi: 'native/v1',
  provider: 'hsqldb-world/v1', sqlSchema: 1,
}, () => `sample-${++nextId}`, 'fr');
const text = project.semantics.texts[0];
const edited = updateProjectText(project, text.id, {
  key: text.key,
  values: { ...text.values, fr: 'Bonjour {name}, prêt à 100%.' },
  placeholders: [{ name: 'name', type: 'text' }],
});
projectTextReport(edited, ['en', 'fr']);
compileProjectPackage(edited, edited.semantics.dialogues[0].id, 'fr');
```

`updateProjectText` atomically replaces exactly `key`, `values` and
`placeholders`, preserving the stable text identity, all node/choice references,
progression scopes, layout and retained originals. It rejects extra fields,
unknown IDs, malformed bounded JSON and duplicate keys. Missing translations or
semantic placeholder defects remain recoverable authoring data; selected-text
compilation and whole-package export independently block them. Every consuming
dialogue's workspace cache is invalidated, including disabled consumers.

The six supported native tokens are `{name}`, `{partner}`, `{faction}`, `{owner}`,
`{self}` and `{entity}`, all of type `text`. Names follow the actual compiler
tokenizer; unknown undeclared braces remain literal. Ordinary messages/choices
retain the native maximum of five substitution occurrences, including repeats.
An empty legacy placeholder declaration infers its contract from saved native
tokens; a nonempty declaration is authoritative. Every requested translation
must use exactly the declared/inferred names; reordering and repetitions are
allowed within the actual rendering profile's limit.

For an owned dynamic display, `%s` is the slot named `value`, typed by its actual
observation as `number`, `boolean` or `text`. `%%s` stays literal and ordinary
messages do not interpret `%s` as an observation. Mixed ordinary/dynamic uses of
one value-bearing central text, incompatible observation types, unbound custom
slots or wrong declared types are refused. The display's central target text is
the authority for its body in compilation and semantic-cache comparisons;
legacy inline copies do not override it. Read, transform, duration and target
changes remain meaningful and are not hidden by this normalization.

An owned dynamic display also derives its waiting text and continuation label
from the corresponding central node/choice texts. An explicit optional
`DialogueDisplay.labels = { reading, continue }` carries these complete bounded
strings through direct IR/API emission and exact-source import; an omitted
declaration retains the legacy English labels. Graph validation still requires
exact declared text, one success reaction, an unhooked message destination and
at most one explicit player continuation. The native array initially displays
the chosen waiting text and is owned separately by every conversation. Invalid
label declarations are blocked, not normalized into a valid project.

The browser's **Dialogue texts and translations** panel preserves raw form JSON
inside the existing stamped project draft. Its report previews a selected typed
draft (`draftTextRef`) without applying it. Applying uses the existing project
checkpoint/history boundary; stale, refused or failed operations claim no save.
The interface has complete chrome in English, French, German, Spanish, Russian
and Japanese. Interface language does not choose dialogue/export language.

`LOCALIZED_DIALOGUE_SAMPLE` identifies `localized-welcome` version `1.0.0`.
`createLocalizedDialogueSample` provides all six authored translations, explicit
chosen language, a native text placeholder and a complete dialogue path. Its
fixtures assert unchanged two-player credits, the selected localized choice and
completion; `test:texts:native` additionally constructs every chosen-language
package with installed LuaJ/StarMade and checks exact formatted UTF-8 messages.
The conversation name is an explicit first-party fixture value, not a real
player identity. No proprietary Java/configuration is copied or distributed.

`LOCALIZED_DISPLAY_SAMPLE` identifies `localized-balance` version `1.0.0`.
`createLocalizedDisplaySample(targets, allocate, 'fr')` provides an explicit
menu, native credit observation, typed numeric value, translated waiting/continue
controls and terminal text in all six languages. Its simulator fixtures keep
both players at their independent choices until explicitly continued. Native
fixtures invoke installed state hooks and check exact 100/75-credit displays,
literal percent signs, localized authored answers and unchanged first-player
arrays after the second conversation. The native fixture's routing and uninitialized
engine-owned Goodbye localization are explicit test boundaries, not live-server
or engine-client-language acceptance. Source/formatting/graph invariants remain
independently checked; per-player automatic localization is not implemented.

**Remaining L12 work:** integrated physical toll qualification/review and whole-lot
native acceptance. The five-family two-NPC/two-player simulated matrix and inactive
service authoring have bounded development receipts. `test:services:native`
constructs all five families and executes recruitment, merchant, delivery and
reward reuse through installed state hooks. Recruitment uses distinct native
creature UIDs, faction/roster APIs and player-tag reload. The other executed
families retain the inventory-capacity/network boundaries of the owned economy
fixture; they do not claim live deployed NPC/sector or socket lifecycle coverage.
Both central campaign families cross authorized NPC definitions and verify that
old committed callbacks cannot change a fresh occurrence. The driver requires
100% per-file coverage and is part of sequential qualification. The added original
physical toll fixture consumes the installed activation handler, rather than
setting active bits itself; the generated adapter performs the native player and
segment saves. Its oracle reads those files into a new Ship/new segment container,
never saves or copies memory to repair the generated result. The fixture's Java
lines and branches have a dedicated blocking gate in the same service command.
This scope does not include the full Ship tick, grouped-door physics or live
network/scheduler acceptance; consult the checkpoint for actual terminal results.
Structured trade authoring
and its bounded economic/native review are documented below; neither that review
nor localized examples constitute complete L12 or release acceptance.

### Inactive central service authoring — development branch

An inactive service uses the existing `blockly-draft/v1` profile, without making
new fields mandatory for ordinary v1 drafts. Its `id` is the former business node
ID and its flat `definition` optionally contains the reserved closed marker
`serviceReference: {entry: {serviceInstanceRef: 'instance'}}`. Derived stock
initializers instead retain `{serviceStockInstanceRef: 'instance', stockCount: N}`.
The normal service resolver checks the current pin, exact NPC/dialogue/namespace,
family, central quest purpose and stock bounds even while the entry is inert.

Capture requires a unique business/block binding and existing visual migration.
Disabling or detaching never allocates a replacement service identity. A disabled
root sets `rootNodeRef` to null and retains authoring drafts, not an executable
no-op root; native compilation refuses it with `PROJECT_ROOT_REQUIRED`.
Missing blocks, ambiguous bindings, replaced action types and lost/duplicate visual
identity mappings refuse the capture atomically. Existing modules, pins, unrelated
NPCs and original recovery bytes remain unchanged.

The marker is joined from project authority, never adopted from Blockly metadata.
A missing or hostile presentation cache can be recovered from the retained exact
workspace receipt only after full semantic-snapshot and binding recapture checks.
Unproven recovery remains refused. Reserved marker fields are removed before
Blockly loading; exact imported bytes remain inert recovery data.

Activation compares the visual action with the current canonical pinned action
and restores the central reference, not the visual action literal. Pin migration
or local parameter edits may leave old fields in an inert draft. The draft remains
editable when its receipt proves equivalence, but activation of old terms fails
with `SERVICE_AUTHORING_OVERRIDE`; explicitly correct the fields before activation.
No stock initialization, effect execution or world-data migration occurs in this
authoring/recovery path. The inspector indexes draft-to-instance references and
derived campaign references without interpreting arbitrary draft JSON.

Executable checks: `test/project-service-integration.test.ts`,
`test/project-service-matrix.test.ts`, `test/project-trade-offers.test.ts`,
`test/authoring-services.test.ts` and the offline Chromium service scenario.
The matrix asserts effects and replay identities, not only generated text:
recruitment uses concrete NPC identities; stock and local prices are instance
scoped; toll targets belong to each NPC's structure; delivery/reward occurrences
are deliberately player/quest scoped across authorized NPCs. An already committed
campaign transition returns recorded success without adding another receipt/effect.
These simulated authoring checks do not establish complete native/live acceptance.

### Deterministic simulation — development branch

`createProjectSimulator(project, scenarioIdOrFixture)` snapshots a validated
business document and admits a bounded scenario. It projects only required
dialogues, verifies actor/NPC-definition ownership, and maps trace nodes to
available business/Blockly source origins. No Java, SQL connection or authored
Lua executes. Inputs are closed data-only snapshots, not callbacks or live
project references. Invalid projects/scenarios/IR are rejected before execution.

`DialogueSimulator(dialogues, scenario, origins?, owners?)` is the lower-level IR
adapter. `run()` restarts and replays recorded commands; `execute(command)`,
`step(actor)` and `play(actor)` extend the current session. `restart()` resets
ports, clock, seed, invocation identities and trace to the original fixture.
`inspect()`, `record()`, `assertions()` and `report()` return caller-owned data.
Recording preserves independently authored expectations, never observed-output
oracles. Reports distinguish passed/failed/unasserted, mark declared custom
stubs, and always state `nativeQualified: false`, `worldSaveAtomic: false`.

`createIsolatedSimulationScenario(id, dialogueRef, npcDefinitionId, name)` makes
an explicit Alice/Bob demo fixture without expectations or a game catalog.
`decodeSimulationScenario(input)` admits the same durable `ProjectScenario`
envelope with an 8 MiB data budget, at most 64 actors and 4,096 commands;
execution is bounded to 10,000 node transitions. Custom sources require exact
declared data stubs and cannot execute. Unsupported ports/schemas fail closed.

```ts
import { createProjectSimulator } from 'starmade-npccreator';
// project is an already-loaded NpcProject containing an independently authored scenario.
const simulator = createProjectSimulator(project, 'merchant-regression');
const report = simulator.run();
// A simulation pass is not permission to deploy or evidence of native world-save atomicity.
if (report.verdict !== 'passed') throw new Error('Scenario refused or invariant failed');
```

The headless command is `scenario-test PROJECT --scenario ID [--out NEW_REPORT]`.
Exit statuses: 0 asserted simulation pass, 1 invalid/failed/unasserted, 2 usage
or I/O error. Output creation is exclusive. See [simulation documentation](SIMULATION.md)
for Test controls, supported numeric SQL domains and separate qualification gates.

## Installation

```bash
npm install starmade-npccreator
```

```ts
import {
  DialogBuilder,
  LuaEmitter,
  HsqlState,
  Hooks,
  HOOK_RESULT,
  JAVA_CLASSES,
} from 'starmade-npccreator';
```

---

## Shared navigation IR — development branch

This incremental L07 API is not included in the published `v2.0.0` tag. It
models navigation, migrated scalar native actions and typed boolean conditions, not the future
project file format, simulator or complete semantic Blockly adapter. Existing
authoring APIs remain available. Both default exporters now lower their graph
and bindings into one browser-independent native compiler; migration into the
typed semantic IR remains incremental rather than guessing arbitrary Lua effects.

`DialogueIR` contains `version: 1`, a script `name`, a stable `root` node ID and
readonly `nodes`. Each node has a stable `id`, `kind: 'text'`, `text`, millisecond
`duration` and ordered `{ label, target }` choices. IDs are business references,
not Lua identifiers; renaming display text does not require changing them.
Node declaration order is immaterial, while choice order remains meaningful.

```ts
import { compileDialogue, type DialogueIR } from 'starmade-npccreator';

const dialogue: DialogueIR = {
  version: 1, name: 'welcome', root: 'npc/welcome',
  nodes: [{ id: 'npc/welcome', kind: 'text', text: 'Hello {entity}',
    duration: 2000, choices: [] }],
};
const result = compileDialogue(dialogue);
if (result.lua === null) console.error(result.diagnostics);
else console.log(result.lua);
```

`validateDialogue()` returns structured errors with `code`, `nodeId` (or null
for document properties), `property` and `severity`. Unknown node kinds,
duplicate/missing references, unreachable declarations, invalid text/durations,
placeholder overloads and the qualified native local-variable limit block
compilation. No unsupported action is silently executed as a no-op.

`compileDialogue()` returns `{ lua, diagnostics, sourceMap, declarationSourceMap }`; blocked results
have `lua: null` and both maps empty. `DialogueSourceSpan` entries identify
stable business node IDs and construction properties with one-based `start`/`end`
line/column positions, `disabled` and a compatibility `line` equal to `start.line`.
Text/duration, marking, root, action attachment, choices, reactions and indexed
`action.body.<index>` chunks are mapped during emission, not found by reparsing
generated text. Shared functions have one body span per owning business node at
the same physical source position. These are not token-level syntax diagnostics;
optional compilation context supplies Blockly owners. Typed condition, custom,
display and runtime-read bodies retain their corresponding semantic paths. Compilation does
not mutate the input or use DOM, Blockly, JDBC, Java sources or runtime I/O.
It lowers through the same native compiler as the fluent and visual exporters,
not a separate Lua backend. This API accepts typed in-memory values. Use
`decodeDialogueInput` below for bounded compilation IR decoding, or
`loadNpcProject` for multi-NPC business documents.

SQL lowering policy is a separate optional third argument, after source provenance:
`compileDialogue(ir, context, { sqlReads: 'batch/v1' })`. The exported immutable
`DIALOGUE_SQL_READ_BATCH_OPTIONS` supplies that policy. Default `'scalar/v1'`
preserves established canonical bytes/source positions; `'batch/v1'` groups
compiler-owned metadata/contract reads with the same world schema, exact typed
checks, durability and operation-scoped cleanup. Unknown profiles return
`UNSUPPORTED_SQL_READ_PROFILE` with no Lua or source maps. Policy is not an IR or
project field and never implicitly migrates data. Project and package compilation
accept the same options as their fourth argument, after the optional locale.
The editor uses batching consistently for preview and exports; CLI exports opt in
with `--batch-sql-reads`. See [measured scope and limitations](PERFORMANCE.md).

Custom callback names cannot replace private persistence functions or retained
driver/schema/transaction bindings. Conflicting names are export-blocking;
retained originals are not silently renamed. This does not interpret or sandbox
an explicitly authored custom body or certify its declared effects.

`LuaEmitter.emitWithSourceMap(script)` preserves the legacy fluent output and
returns `{ lua, sourceMap, declarationSourceMap }`. Each generated construction statement identifies a
compiler-owned `nodeId`, its `property`, one-based `start`/`end` line and UTF-16
column positions, and whether that statement is disabled. Mapped properties
include text/duration, marking, root, hook attachment, reaction codes/targets and
choice labels/targets and `hook.body.<index>` chunks, including authored opaque
source and safe disabled long comments. A multiline chunk maps its complete
physical range; unused definitions have no owning node span. `disabled` describes
commented emitted source, not whether an individual owner can invoke a shared
enabled function. Token-level syntax diagnostics remain pending. The development
visual adapter now includes optional block IDs as non-executable provenance.
The native lowering model preserves opaque authored
source without evaluating it or claiming simulator/effect semantics.

```ts
import { DialogNode, ScriptDefinition, LuaEmitter } from 'starmade-npccreator';

const script = new ScriptDefinition({ name: 'mapped' });
script.root = new DialogNode('welcome', 'Hello', 0);
const compiled = LuaEmitter.emitWithSourceMap(script);
for (const span of compiled.sourceMap) {
  console.log(span.nodeId, span.property, span.start.line, span.end.column);
}
```

An optional `action: { kind: 'gravity', active: boolean }` attaches the native
gravity effect. It requires explicit `reactions: [{ code, target }, ...]` for
every result: `0` (requested), `1` (already set), `-1` (failed). Missing, extra or
duplicate outcomes and automatic reaction cycles block export. Optional
`marking` preserves native conversation-state labels; duplicates are invalid.

`dialogueActionContract('gravity')` returns a deeply frozen contract: boolean
argument, integer results, failure `-1`, capability `native.gravity`, effect
`player.gravity`, player scope, and visual block/field metadata. Both existing
authoring paths obtain the gravity hook body from this shared definition.
No compiler call performs the game effect. The current native implementation
schedules a gravity change: result `0` is not confirmation of its completion.
Changing it requires a conversation partner with ship affinity; native refusal
remains a real result, not a compile-time guess about the live world.

`dialogueFromScript(script)` and `dialogueFromGenerator(state, name)` return
`{ ir, diagnostics }`. They normalize declaration order without mutating the
source. Unsupported semantics return `ir: null`, never a partially converted
project. They require explicit action metadata and verify the hook body against
the canonical contract; arbitrary Lua that looks similar is not inferred as a
built-in action. The generator input is a read-only structural interface and
does not import Blockly or the browser.

```ts
import { DialogNode, ScriptDefinition, Hooks, dialogueFromScript,
  compileDialogue } from 'starmade-npccreator';

const script = new ScriptDefinition({ name: 'gravity' });
const action = new DialogNode('enable', 'Enabling gravity...', 0)
  .setHook(Hooks.giveGravity(true));
const ready = new DialogNode('ready', 'Gravity change requested or already set.', 2000);
const refused = new DialogNode('refused', 'Could not change gravity.', 2000);
action.addReaction(0, ready).addReaction(1, ready).addReaction(-1, refused);
script.root = action;
const adapted = dialogueFromScript(script);
if (adapted.ir !== null) {
  const compiled = compileDialogue(adapted.ir);
  console.log(compiled.lua);
}
```

The transitional script adapter refuses arbitrary DB initialization, custom descriptions,
preambles, undeclared custom/unmigrated hooks and unused registered definitions. The visual
adapter also refuses comments, disabled drafts, legacy live displays, unmigrated effects,
executable variable declarations and unknown metadata rather than erasing them. Typed
shared displays, literal module values and explicit SQL destinations/native bindings
are now supported on the development branch, pending grouped qualification. Keep other inputs on the
qualified existing export path until their contracts are migrated.

The development visual pipeline now uses explicit compilation contexts.
`compileWorkspace(workspace, name)` in `ui/src/compileWorkspace.js` returns
`{ lua, state, sourceMap, declarationSourceMap }`, with fresh nodes, hooks, counters, variables and visited-block
collections. The existing `generateWorkspaceLua(workspace, name)` remains a
string-returning wrapper but also allocates a fresh context for every call.
Nested compilation and import-fidelity checks cannot replace the caller's state.
The UI publishes its completed graph for counts only after successful compilation.

`validateAndCompileWorkspace(workspace, name)` is the nonthrowing editor boundary.
It returns structured `severity`, `code`, `nodeId`, `property` and, when known,
`blockId` diagnostics. Failure returns `lua: null`, `state: null` and an empty
source map, never a partial export. Successful physical spans carry their
authoring block IDs, including choice owners and every owner of a shared hook.
Block provenance is separate from semantic node IDs and does not change Lua
output or define the future durable project format. Nested generator dispatch
restores provenance on return or failure. These additions await grouped L07
qualification.
An imported shared terminal text stays one native destination when repeated
result sockets retain identical text, duration and editor metadata. Its source
map retains each editor owner. Editing one copy separates the destinations;
effectful subtrees are never deduplicated by text or inferred Lua equivalence.
Functional checks precede the deferred exhaustive coverage qualification; none
of these candidate changes constitute a completed release gate.

`createGenerator()` in `ui/src/generator/core.js` binds action dispatch, condition
expressions, editor metadata and Lua emission to one context. An advanced caller
can pass an explicitly owned state to inspect or extend it; sharing that mutable
state between contexts is a deliberate caller choice, not a global default.
There is no exported `_state`, global reset, global helper dispatcher or temporary
state-swapping inspection API. Old internal callers must use the context methods.
Pure formatting helpers retain their named exports.

Full L07 still requires the remaining action/condition contracts,
complete semantic authoring migration and broader source maps. The
duplicate graph/hook renderers have been removed; visual storage declarations
and fluent preambles remain explicit lowering inputs, not inferred semantics.

The semantic compiler now lowers validated IR directly to `NativeDialogueProgram`
without constructing a mutable `ScriptDefinition`/`DialogNode` authoring graph.
One symbol plan and closed hook selector serve validation and lowering, including
the emitted display function names and conditional-root presentation. This
prevents both missed real collisions and refusals against unused validation-only
names. Native rendering remains the same shared backend; the legacy authoring
adapters still preserve their explicit source and presentation contracts.
Explicit opaque hooks are not classified as live readers from their names or
marker-looking text inside authored Lua. This rule is shared by native emission
and owned Lua import; attempts to assign opaque source to a real display
attachment still fail its ownership contract.
Owned display imports also retain their original function identities and
canonical source profile, including after text edits, JSON reload and disabling.
The fidelity boundary reconstructs the complete owned body/signature before
comparing display semantics and independently checks authored external references.
Unrepresented module initialization still blocks regeneration; no memory read
is silently replaced with a player statistic. The pending integrated candidate
represents all closed shared reads in Blockly using structured observations.
Eight pre-removal Lua/source-map digest pairs protect established output,
alongside isolation and real-versus-unused identity regression tests. The grouped
build and all 1,062 functional tests passed on 2026-10-02, including native
factory/SQL and deliberately false-contract controls. This is not exhaustive
coverage, final L07 qualification or live release acceptance; all qualification
gates remain unchanged. That receipt predates the integrated candidate below.

### Integrated shared-core candidate (qualification pending)

`npc_say_value` retains its standard preset mode for existing projects. Select
`READ_MODE: "declared"` to use `READ_CONTRACT` (a bounded JSON observation),
`TRANSFORM` (`identity`, numeric `floor`, or cooldown `ceil-seconds`), `TEXT`
and `MS`. The preset selector is ignored only in this explicitly selected mode.
JSON is never Lua; incomplete shapes, unknown fields, incompatible transforms,
undeclared default variables and missing storage dependencies block compilation.
All shared player, conversation, memory, flag, quest, reputation, cooldown,
stock, world and custom-table reads are preserved, including their exact defaults
and millisecond durations. An additional action still requires Continue.
Disabled observations do not initialize storage. Owned imports preserve full
source/signatures and original function identities; unrelated initialization
cannot be silently discarded.

Advanced quest offers now declare `quest-offer-status`, an observation with
results 0 (none/failed: offer), 1 (active) and 2 (complete). It requires `quests`,
not the mutation journal, has effect `none`, and is not a game-save receipt.
Objective markers are optional `objectiveQuestId` strings, separate from actual
typed objective predicates. Builder dismissal uses the same `dismiss` contract
as the fluent hook and editor. The common native boundary checks declared hook
source and bindings; explicit opaque legacy source is not inferred as an effect.

`dialogueFromVisualAuthoring(state, name, scope?)` adds stable block-owned IDs to
the existing loss-averse adapter. Synthetic nodes use local ordinals per block;
unrelated insertions cannot renumber existing owners. It returns a separate
`context` for provenance. Pass it to `compileDialogue(result.ir, result.context)`
for exact choice/block source spans and structured diagnostic ownership. This is
an in-memory authoring bridge, not the L08 saved-project format. Existing adapter
IDs and callers of `compileDialogue(ir)` remain supported.

`DIALOGUE_REGISTRY` exposes the existing immutable action, condition and read
descriptors. `dialogueRegistryBindings()` enumerates their editor correspondences;
`dialogueRequiredCapabilities(ir)` returns sorted requirements only for a complete
valid program. Neither metadata nor a custom declaration certifies native behavior.
Time-sensitive action paths also declare `native.wall-clock.read`; purchase
cooldowns require it only when enabled. This inventory is not yet a complete
runtime/package manifest or a closure of every composite native service.

Entry data, persistence requirements, scoped references, confirmation graphs
and observation destinations now use the same data-only validators in semantic
IR and native authoring. Semantic IR still requires exhaustive result routing.
Existing partial native builtin graphs remain fail-closed through their emitted
result guard; invented numeric outcomes are refused before emission. Declared
custom effects always require their complete declared outcomes. Raw legacy
callbacks remain opaque and are never inferred as typed or simulated effects.

Compiler results now include `declarationSourceMap`, separate from the existing
node/body `sourceMap`. Document spans have `nodeId: null`, one-based physical
UTF-16 positions and document property paths. They cover literal module values,
HSQLDB identity/profile, custom-table DDL and selected storage helpers; the
fluent native adapter also maps explicitly opaque preamble chunks. Metadata is
recorded during emission, never recovered by searching Lua. The established
Lua and node/body maps remain unchanged.

`DialogueCompilationContext.declarationOrigins` optionally maps document paths
to editor block IDs. For direct IR calls, origins refer to input declaration
positions; emitted document paths use canonical declaration order. Reordering
input with its corresponding owners therefore preserves both Lua and mapped
ownership. Diagnostics still point to the input positions. The visual native
adapter preserves its authored declaration order and `compileWorkspace`
supplies the actual declaration/greeting owners. These maps are provenance,
not durable project IDs; L08 must keep them separate from business semantics.

The integrated build and all 1,096 functional tests passed on 2026-10-02,
including the pre-removal byte/map controls, owned imports, API/CLI type checks
and native/LuaJ regression fixtures. Full qualification and exhaustive coverage
remain pending; no release, deployment or complete L07 acceptance is claimed.
That receipt includes the shared-validation/declaration-map changes, the complete
editor presentation correspondence, dependency-expanded runtime admission
metadata and strict checks of nine shared API examples and installed public types.
Guarded custom
callbacks in existing examples retain an explicit opaque legacy boundary; they
are not promoted to simulated or typed built-in actions from their source.

### Editor correspondence and runtime admission declarations

`DIALOGUE_REGISTRY.editorContracts` / `DIALOGUE_EDITOR_CONTRACTS` describe all
100 registered editor types without importing Blockly. `dialogueEditorContract(type)`
returns an immutable descriptor or null. Each descriptor distinguishes its policy,
consumed historical profile selectors, variants, callback stages, native action
argument sockets and exact unit conversions. Boolean expressions are not integer
entry bridges; advanced quest status and quest start remain separate callbacks.
Dynamic display reads precede their message/Continue stage. Active tutorial,
polling and delayed drafts remain blocked. Variant selections are descriptions
of adapters, not executable workspace predicates or a new saved-project schema.
`dialogueRegistryBindings()` includes aliases and composite correspondences to
the existing closed descriptors; it is not a native compatibility certificate.

`dialogueRuntimeRequirements(ir)` validates the complete IR and returns either
blocking diagnostics with `requirements: null`, or a frozen JSON-safe snapshot:

- `declaredCapabilities`: the public contract inventory retained by
  `dialogueRequiredCapabilities`, including actual native clock observations;
- `capabilities`: builtin dependencies added to that inventory, including SQL
  arithmetic/scalar readback and optional price, inventory, reputation and flags;
- `services`: deterministic transitive service/profile/policy metadata, with
  world-bound HSQLDB initialization even for a navigation-only SQL project;
- `nodes`: independently owned, stable-ID-ordered inventories and services;
- `persistence`: canonical scope/schema/features, name-based player identity
  limitations and the coherent-whole-world restoration policy;
- `customBoundaries`: declared effect contracts requiring explicit simulation
  stubs and host admission. Source is not interpreted or included in this snapshot.

The snapshot has `profile: 'dialogue-runtime-requirements/v1'` and
`status: 'declared-not-qualified'`. Service profile identifiers version these
protocol declarations; they do not certify a particular installed game build.
No host discovery, Java/JDBC binding, simulation or admission check runs here.
Unknown custom capability names remain declarations, never inferred builtin
implementations, storage providers or successful simulated no-ops.
Builtin dependencies describe the operations actually reused by the selected
hook/helper: stock compensation needs stock-add, offer routing needs the text
quest-status observation, and handover needs the quest-step observation. This
does not import another standalone action's readback wrapper transitively.
Internal SQL finalization remains part of its composite contract, rather than
being mistaken for a separately invoked quest-change action.

```ts
import { dialogueRuntimeRequirements, dialogueEditorContract, type DialogueIR }
  from 'starmade-npccreator';

const ir: DialogueIR = {
  version: 1, name: 'Gravity', root: 'request', nodes: [
    { id: 'request', kind: 'text', text: 'Requesting...', duration: 0, choices: [],
      action: { kind: 'gravity', active: true },
      reactions: [0, 1, -1].map(code => ({ code, target: 'ready' })) },
    { id: 'ready', kind: 'text', text: 'Request returned.', duration: 0, choices: [] },
  ],
};
const { requirements, diagnostics } = dialogueRuntimeRequirements(ir);
if (requirements) console.log(requirements.capabilities); // ['native.gravity']
const activationVariants = dialogueEditorContract('npc_activate_block')?.variants;
```

Catalogue admission distinguishes block IDs, native equipment methods/items and
the actual meta-object enum/subtype pair; numeric bounds alone prove none of
their memberships. Paid activation additionally needs stable affinity/UID/type/
coordinate observations and `canActivate`/`isActive`, not just a queued request.
Its sector segment checkpoint differs from the entity writers used for the player
and optional structure-owned inventory. Intent, lock-owner and quest-instance
UUID roles remain distinct. None of these requirements promises distributed
SQL/game save atomicity, rename-transparent account identity or automatic retry.

Historical downstream preparation while developing L07 (L08 is now qualified
as documented above):

| Consumer | Shared input now available | Work still required in its own lot |
|---|---|---|
| L08 projects | Semantic IR, separate origins and editor profiles | Versioned project schema, durable IDs and safe migrations |
| L09 authoring | Presentation stages, aliases, sockets and diagnostics | Project-aware UX and supported editing workflows |
| L10 simulation | Closed contracts, expanded dependencies and custom stub boundaries | Deterministic executable ports, state and independent replay evidence |
| L12 reusable content | Catalogue-family admission requirements | Verified item data, parameterized services and dialogue locales |
| L15 packaging | Pure JSON-safe runtime requirement declaration | Target admission, deterministic packages and clean offline qualification |

Independent checks compare the presentation catalogue with the real registered
Blockly blocks, result routing and actual adapters. Mutants remove IDs, invent
results/sockets or promote blocked exports. Runtime requirements have separate
expectations for all builtin action kinds, optional branches, SQL readback,
custom isolation, immutable snapshots and strict installed public declarations.
These checks do not replace exhaustive coverage, native/live qualification or
the remaining L07 and L08–L16 acceptance criteria.
The grouped receipts are `/tmp/npcc-l07-registry-runtime-build-complete-20261002.log`
and `/tmp/npcc-l07-registry-runtime-functional-reviewed-20261002.log` (1,096 passed).
The independent compatibility index reports 99/99, bidirectional correspondence
and valid source-ledger entries in
`/tmp/npcc-l07-registry-runtime-index-20261002.log`. Earlier failed fixture/document
count runs are superseded, not qualification evidence. Required coverage gates
include the new source/tests and retain `--per-file --100` with no exclusions.

The final [whole-plan qualification checkpoint](SHARED_CORE_QUALIFICATION.md)
records 211 required files at per-file 100% lines/branches/functions/statements,
passing build/audit/examples and seven real browser tests. Native fixture probes
retain independent effects and actual result contracts. Seven native examples,
248 runtime scenarios and contract gates pass with blocking per-file Node and
original-Java coverage. The single sequential `test:qualification` alias exits
zero on 281 frozen executable files; 1,129 application tests pass. Independent
review accepts L07 on the same source fingerprint, including the unused visual
declaration finding and inherited-hook complement. This final receipt supersedes
the historical incremental pending statuses elsewhere in this document.
All active declarations now receive name/duplicate validation and declaring
block diagnostics; invalid numbers no longer become zero. Explicit unconsumed
raw expressions remain legacy-only, not typed IR values. The checkpoint branch
is `Update3.0.0`; that L07 receipt alone certifies no consumer lot, host admission
or release. The subsequent L08 receipt is separate; L09–L16 remain open.

Development qualification on 2026-09-30: 880 application tests, 35 live-runner
unit tests, 7 browser tests, 6 native-example tests and 245 native runtime
scenarios passed. The application gate enforced 100% lines, branches, statements
and functions per required executable file (152 files; 30,853 lines and 7,015
branches). Native Node fixtures passed their independent per-file gate; required
original Java fixtures recorded 542 covered lines and 110 covered branches with
none missed. Real LuaJ/native factory/HSQLDB assertions remain independent of
compiler/parser agreement; effects explicitly doubled by a fixture are not
claimed as live-game acceptance.

Five legacy-output digests, all 36 example/locale outputs and all 296 generated
native-corpus artifacts preserved their exact Lua bytes. Counter-tests detect
missing native failure edges, unsafe disabled statements, malformed hook source
and incorrect generated positions. Public documentation snippets were strictly
type-checked against the actual API. The test-only serialization dependency was
patched to 7.1.2 with a reproduced HTML-boundary regression and a clean audit.
This verifies the shared native backend increment, not completion of L07 or the
remaining roadmap and not a deployment of the development branch.

### Data-only input and first CLI — development branch

`decodeDialogueInput(value: unknown)` returns `{ ir, diagnostics }` after shape
and semantic validation. Unknown fields, wrong scalar/array types and unsupported
actions block the entire conversion; no partly decoded project is returned.
This accepts compilation IR version 1, not a Blockly workspace or the future
multi-NPC business project schema. It models navigation and the migrated scalar
action families listed below;
other authoring semantics must remain on their qualified adapters until migrated.

```ts
import { decodeDialogueInput, compileDialogue } from 'starmade-npccreator';

const data: unknown = JSON.parse('{"version":1,"name":"hello","root":"greeting",'
  + '"nodes":[{"id":"greeting","kind":"text","text":"Hello","duration":0,"choices":[]}]}');
const decoded = decodeDialogueInput(data);
if (decoded.ir === null) console.error(decoded.diagnostics);
else console.log(compileDialogue(decoded.ir).lua);
```

After `npm run build-lib` in the development checkout:

```sh
node dist/cli/main.js validate dialogue-ir.json
node dist/cli/main.js compile dialogue-ir.json
node dist/cli/main.js compile dialogue-ir.json --json --out new-compilation.json
```

The installed package exposes the same executable as `starmade-npc`. `INPUT`
may be `-` for stdin; `--help` reads nothing. Validation is read-only. Compilation
prints Lua by default, or `{ lua, diagnostics, sourceMap, declarationSourceMap }` with `--json`.
`--out` exclusively publishes a complete NEW artifact using a same-filesystem
hard link; existing files and symlinks, including input aliases, are never
overwritten. There is deliberately no `--force`. An I/O failure can leave a
completed artifact if publication succeeded but temporary cleanup failed; its
exit status still fails. This is atomic publication, not a power-loss durability
or multi-artifact transaction guarantee. No command contacts a game server,
executes imported Lua/Java or requires game/source libraries to run the compiler.

Exit status is `0` for acceptance, `1` for malformed/unsupported input or blocked
compilation, and `2` for invalid invocation or I/O/compiler failure. Structured
errors go to stderr; invalid compilation never prints a Lua error comment or
creates an output artifact. A broken output/diagnostic channel cannot produce a
success status. Temporary files are private and cleanup is non-recursive.

`DIALOGUE_INPUT_LIMITS` bounds source bytes to 2 MiB, nodes to 5,000, edges per
node to 5,000 and total edges to 20,000. Names are at most 128 UTF-16 code units,
identifiers/markings 512 and text/choice labels 65,536. These are decoder resource
limits, not a claim that the current native backend can lower 5,000 nodes: its
qualified 200-local limit remains blocking. UTF-8 must be valid; split code points
are streamed correctly and invalid sequences are not silently repaired.

`runDialogueCli(argv, io, compiler?)` embeds the command protocol using explicit
`DialogueCliIO` ports for bounded input, exclusive artifact publication and
stdout/stderr. It defaults to the canonical compiler; an explicitly supplied
compiler remains responsible for its capability qualification. A refusal from
that compiler stays an error even in JSON mode. The decoder/compiler themselves
perform no I/O. Headless scenario execution uses the separate `scenario-test`
command; compilation commands do not run scenarios or contact a game server.

### Runtime port contracts — development branch

`DialogueRuntimePorts` defines host-owned clock, identity, inventory, credits,
persistence and optional gravity boundaries. These are type-only contracts, not
a shipped native adapter, simulation interpreter or new storage driver.
Compilation does not receive these ports and cannot execute game effects.

Every actor operation carries `{ worldId, npcId, playerId }`; deferred requests
must retain that context instead of consulting global "current player" state.
The host resolves the keys. `worldId` identifies its coherent save, not an
invented native UUID. The qualified identity profile is `playerstate-name/v1`,
which does not promise immutable account identity or automatic rename migration.
Read failures are `unavailable`, never silently converted to a zero balance.

```ts
import type { DialogueRuntimePorts, DialogueActorContext } from 'starmade-npccreator';

async function observedBalance(ports: DialogueRuntimePorts, actor: DialogueActorContext) {
  const resolved = await ports.identities.resolve(actor);
  if (resolved.status === 'unavailable') return { error: resolved.reason };
  const balance = await ports.credits.balance(resolved.value);
  if (balance.status === 'unavailable') return { error: balance.reason };
  return { credits: balance.value, observedAt: ports.clock.epochMs() };
}
```

Epoch time and monotonic elapsed time are separate clock methods. Only epoch
time can represent a persisted date across restarts. Inventory and credits
mutations return `applied`, `pending`, `refused` or `indeterminate` observations;
`applied` is a current-host observation, not confirmation of a native player
save or atomic commit with HSQLDB. Operation IDs correlate requests but do not
create idempotency guarantees. Signed inventory removal must use a qualified
adapter, not assume that a negative `giveType` grant is valid. Adapters must
validate scalar ranges, affordability, identities and ownership at runtime;
TypeScript numbers and strings do not establish those invariants by themselves.

Persistence addresses explicitly include world, project, module, owner and key.
Owners are discriminated `world`, `npc` or `player` records; only the latter two
carry their corresponding ID. The existing HSQLDB project/module ID rules still
apply. Values are scalars, and a missing entry is different from a stored NULL.
The port is bound to the world's HSQLDB; it exposes no raw SQL, Java source,
alternate database or world-save management. Writes/removals do not imply
atomicity across ports or calls. Restore the coherent complete world as required
by the release recovery policy.

The optional gravity port preserves exact integer/status pairs: `0/pending`,
`1/unchanged`, `-1/refused`. A queued native request is not a completed effect.
Absent gravity capability must block an executor. Deterministic test doubles
qualify these public boundaries and their types, not actual engine effects,
HSQLDB persistence or the future L10 simulator.

The subsequent CLI/port increment passed 901 application tests, 35 live-runner
unit tests and 7 browser tests. Its blocking application coverage gate measured
31,856 lines, 7,362 branches and 925 functions across 161 required executable
files, all at 100% per file. Type-only port declarations have no manufactured
runtime coverage: positive implementations, negative public-type combinations
and all five shared-core documentation snippets are strictly compiled with
`skipLibCheck: false`. Fresh offline package installation exercises the actual
bin executable, public library and strictly checked installed declarations.
Targeted LuaJ/native-factory tests accept decoded
CLI actions and reject missing-result-edge mutants; the gravity effect itself
is explicitly doubled. The previous 245-scenario native corpus qualifies the
unchanged canonical emitter, not a new native implementation of these ports.
No native adapter, simulator, deployment or full L07 completion is claimed.

### Migrated native action registry — development branch

`DIALOGUE_ACTIONS` is the frozen, browser-independent registry behind the
discriminated `DialogueAction` union, fluent/visual semantic adapters and bounded
CLI input. Every migrated action declares its native signature, capability,
effect, scope, integer outcomes, failures, constraints and UI metadata. Unknown
or Object-prototype kinds remain unsupported. The public table is synchronized
with the registry by a blocking test; independent native factories and explicit
source-contract matrices remain the semantic oracle, not this generated table.

<!-- DIALOGUE_ACTION_REGISTRY_START -->
| Kind | Native method | Integer results | Scope | Completion boundary |
| --- | --- | --- | --- | --- |
| campaign-transition | _campaignTransition | 0, 1 | player | return-only |
| quest-offer-status | _questStatus | 0, 1, 2 | player | return-only |
| quest-start | _questChange | 0 | player | return-only |
| quest-set-step | _questChange | 0 | player | return-only |
| quest-fail | _questChange | 0 | player | return-only |
| quest-handover | _questTake | 0, -1 | player | return-only |
| quest-complete | _questReward | 0, 1 | player | return-only |
| quest-reward | _questReward | 0, 1 | player | return-only |
| memory-set | _memSet | 0 | player | return-only |
| memory-increment | _memIncrement | 0 | player | return-only |
| flag-set | _flagSet | 0 | player | return-only |
| reputation-set | _repSet | 0 | player | return-only |
| reputation-add | _repAdd | 0 | player | return-only |
| reputation-reset | _repSet | 0 | player | return-only |
| cooldown-set | _dbExec (cooldown upsert) | 0 | player | return-only |
| cooldown-clear | _cooldownClear | 0 | player | return-only |
| stock-initialize | _stockInit | 0 | world | return-only |
| stock-add | _stockAdd | 0 | world | return-only |
| stock-set | _stockSet | 0 | world | return-only |
| world-set | _worldSet | 0 | world | return-only |
| table-set | _dbUpsert | 0 | player | return-only |
| table-increment | _dbIncrement | 0 | player | return-only |
| stock-purchase | _stockPurchase | 0, 1 | player | return-only |
| daily-reward | _dailyReward | 0, 1 | player | return-only |
| paid-block-activation | _paidBlockActivation | 0, 1, -1, -2, 2 | world | return-only |
| gravity | giveGravity | 0, 1, -1 | player | request-only |
| hire | hireConverationPartner | 0, -2, -3 | player | return-only |
| dismiss | unhireConverationPartner | 0, -1 | player | return-only |
| grant-blocks | giveType | 0, -1 | player | return-only |
| activate-block | activateBlock | 0, 1, -1 | world | request-only |
| toggle-block | activateBlockSwitch | 0, -1 | world | request-only |
| move-to | moveTo | -1 | npc | request-only |
| destroy-prefix | destroyShip | 1, -1 | world | request-only |
| adjust-credits | getCredits / setCredits | 0, -1 | player | return-only |
| set-conversation-state | setConversationState | 0, -1 | npc | return-only |
| hud-message | sendServerMessage | 0 | player | request-only |
| withdraw-blocks | decreaseBatch / sendInventoryModification | 0, -1 | player | return-only |
| spawn-crew | spawnCrew | 0, -1, -2 | player | request-only |
| grant-equipment | giveLaserWeapon / giveSniperRifle / giveRocketLauncher / giveHelmet / giveHealingBeam / givePowerSupplyBeam / giveMarkerBeam / giveTransporterMarkerBeam / giveGrappleBeam / giveTorchBeam / giveBuildProhibiter / giveFlashLight | 0, -1, -2 | player | return-only |
| grant-meta-item | giveMetaItem | 0, -1, -2 | player | return-only |
<!-- DIALOGUE_ACTION_REGISTRY_END -->

Hiring is free: `-2` means capacity exceeded or already in the team, and `-3`
means a different faction. Dismissal returns `-1` when not in the team. A free
block grant uses a positive native short type ID (1–32767) and a positive native
int count (1–2147483647); `-1` means full inventory, not insufficient credits.
Catalog membership and world availability are not established by scalar bounds.

The subsequent literal priced/credit families share the same action registry,
data-only decoder, fluent/visual semantic adapters and canonical compiler.
`adjust-credits` takes an exact signed safe-integer `amount`; `Hooks.adjustCredits`
exposes the same guarded adjustment. Result `0` confirms the current native
balance write, not a saved entity or durable SQL receipt. `spawn-crew` takes a
nonnegative Java-int `cost`; `0` means asynchronous creation was requested, not
that a member already exists. `grant-equipment` uses a closed `NativeEquipmentKind`
and nonnegative Java-int `cost`. `grant-meta-item` uses a closed
`NativeMetaItemType`, signed Java-short `subType` and the same cost domain.
Its third native argument is price, never quantity. Equipment and meta-item
results `-1`/`-2` mean insufficient credits/full inventory respectively.
These actions are explicitly non-idempotent; they do not create SQL transactions,
crash-recovery receipts or exactly-once crew creation. Catalog-specific enum
subtypes and live physical effects remain independently qualified boundaries.
Literal values belong to each hook attachment. Dynamic prices retain the existing
qualified export path and refuse semantic IR conversion; they are not silently
frozen to zero or promoted to literal actions. Typed IR requires every declared
outcome and refuses fabricated codes, tampered payloads or renamed formals.

Position actions use signed int32 literal `x`, `y`, `z`; absolute activation also
requires boolean `active`. The boolean denotes native activation state, not a
promise that a door is physically open. Activation returns `0` for a queued
request, `1` for an already matching state and `-1` for refusal. Toggle has only
`0/-1` and no already-set outcome. Movement returns `-1` even after requesting
movement: it is not a generic failure or arrival acknowledgement. Prefix deletion
requires a nonblank `uidPrefix`; it can affect multiple matching entities and
returns `1` for a deletion request, not completed durable deletion. None of these
contracts is a player/world-save receipt or a cross-HSQLDB atomic transaction.

Each action node requires explicit reactions for every declared result, with no
fabricated outcomes. For example, `{ kind: 'grant-blocks', typeId: 5, count: 3 }`
needs `0/-1` routing, while `{ kind: 'hire' }` needs `0/-2/-3`. Unsupported fields,
invalid booleans, numeric expressions, fractions and narrowing are diagnosed at
`action.<property>` and block the entire decoded compilation input.

Bound parameters belong to each attachment, never a shared function definition.
Two grants or activations can share native Lua bodies while retaining different
literal quantities, coordinates and states. Both semantic adapters verify the
canonical body, formal names and exact bound values against explicit action
metadata; they never infer a typed effect from custom Lua. Tampered bindings
block conversion. Literal actions, including the four subsequent priced/credit
families, the six quest actions and the stored/economy actions below,
are migrated; opaque executable variables remain on their qualified existing
export paths until their semantic contracts are migrated. Boolean conditions
are covered by the separate core contract below; integer action outcomes must not
substitute for them. The canonical native emitter and opaque-source preservation are unchanged.

This subsequent registry/body-span increment passed 910 application tests and
35 live-runner unit tests. The blocking application gate measured 32,377 lines,
7,557 branches and 931 functions across 163 required executable files, all at
100% per file. Seven new family matrices accept the generated native factory
arguments/outcomes and reject seven deliberately missing result edges; effect
methods are explicitly doubled. Public discriminated actions, forbidden binding
combinations and readonly descriptors are strictly type-checked.

All 6 native-example tests and 245 native-runtime scenarios passed, with their
original coverage gates unchanged. The 296 native-corpus artifacts retained
their exact pre-migration Lua bytes. The additional body-span mapping changes
positions only, not emitted Lua; five independent legacy digests, exact multiline
and disabled/shared-body assertions, CLI consumer tests and current native
factory counter-tests qualify that boundary separately. Seven browser tests,
the native block registry/proprietary-source ledger and dependency audit passed.
These results do not qualify a simulator, typed boolean conditions, declared
custom-effect contracts, native runtime-port adapters or the complete L07 plan.

### Typed boolean conditions — development branch

`DialogueIRNode.condition` contains a closed `DialogueCondition` tree. It is
mutually exclusive with `action` and requires both integer reaction codes:
`0` routes a true observation, `-1` routes false. The predicate itself returns a
boolean; `Hooks.condition(condition)` supplies the immediate integer entry-hook
bridge required by StarMade. IR lowering assigns compiler-owned unique symbols,
not predicate hashes. For legacy fluent hooks, `Hooks.condition(condition, name?)`
accepts an explicit Lua identifier; default helper hashes are not collision-proof
and conflicting definitions are refused rather than merged. This is not a delayed-condition scheduler, retry
policy or completion receipt. Condition body spans use `condition.body.<index>`.

<!-- DIALOGUE_CONDITION_REGISTRY_START -->
| Kind | Native read | Required capability |
| --- | --- | --- |
| inventory | getOverallQuantity | native.inventory.quantity.read |
| constant | — | — |
| credits | getCredits | native.player.credits.read |
| in-team | isConverationPartnerInTeam | native.crew.membership.read |
| at-block | isAtBlock | native.npc.block-position.read |
| persistent | — | — |
| observed | — | — |
| not | — | — |
| all | — | — |
| any | — | — |
<!-- DIALOGUE_CONDITION_REGISTRY_END -->

Persistent predicates use `kind: 'persistent'`, a complete `DialoguePersistentRead`,
a comparison `operator` and a type-correlated literal or scoped-reference `value`. The fifteen read
kinds cover numeric/text/existence memory, flags, quest status/step, reputation,
cooldown activity/remaining milliseconds, shop stock, numeric/text world state
and declared numeric/text/existence player-table observations. Numeric values
are finite and within the exact safe range; boolean reads permit only `==`/`~=`.
Comparisons and defaults accept only typed literals or explicit
`DialogueVariableReference` values, never authored Lua, SQL or coercion.

`compileDialoguePersistentRead` and `compileDialogueCondition` perform no I/O;
their output lists required storage features and capabilities. `HsqlState.conditionHook`
declares those features automatically; custom tables still require `defineTable`.
IR, CLI and fluent/visual exports validate every nested read dependency before
emitting Lua. Player keys, project/module scopes and UTF-8 storage-key limits are
checked explicitly. Cooldowns use the selected native wall clock at execution,
not the compiler clock. Reputation is player/NPC-definition scoped; shop/world
state is project shared; custom player tables are project shared, not module keyed.

Only absent/SQL-NULL scalar observations use their documented defaults. Existence
checks distinguish a present row with a NULL value from an absent row. Malformed
observed numbers, flags and boolean results raise instead of becoming zero, false
or successful condition results. This is neither an atomic world-save protocol
nor a simulator qualification.

```ts
import { HsqlState, DialogNode, ScriptDefinition, LuaEmitter } from 'starmade-npccreator';
const state = new HsqlState({ projectId: 'guild', moduleId: 'recruiter' });
const script = new ScriptDefinition({ name: 'Returning visitor', db: state });
script.root = new DialogNode('check', 'Checking...', 0).setHook(state.conditionHook({
  kind: 'persistent', read: { kind: 'memory-number', key: 'visits', defaultValue: 0 },
  operator: '>=', value: 1,
}));
script.root.addReaction(0, new DialogNode('returning', 'Welcome back!', 0));
script.root.addReaction(-1, new DialogNode('new', 'Welcome!', 0));
LuaEmitter.emit(script);
```

Literal Blockly expression families use the same predicate compiler and preserve
their fields through owned-metadata/full-body verified Lua import. World reads
retain an explicit default; the remaining-cooldown expression compares milliseconds.
Editor-unrepresentable operators/statuses are refused rather than changed. Legacy
profiles and variable/custom-source conditions remain explicit; no imported source
is executed to recover a read.

Constants require `value: boolean`; membership requires `expected: boolean`;
position requires signed int32 `x`, `y`, `z`. Credits require `operator` from
`==`, `~=`, `<`, `<=`, `>`, `>=` and a nonnegative safe integer `amount`.
StarMade balances are Java longs, not int32: reads above `2^31-1` remain valid,
but values beyond JavaScript/LuaJ's exact integer range (`2^53-1`) raise rather
than silently rounding an observation. `not` owns one `operand`; `all`/`any`
own nonempty ordered `operands`, short-circuiting left to right. No raw source,
runtime-variable binding or integer action may substitute for a predicate.

`decodeDialogueCondition(unknown)` returns a complete owned tree or blocking
diagnostics. Budgets are depth 32, 4,096 visited nodes and 256 operands per
combinator; these do not qualify larger native graphs. `compileDialogueCondition`
returns boolean Lua plus a sorted deduplicated capability list. Compilation
reads no game state and needs no DOM, Blockly, JDBC, Java sources or game JAR.
Both authoring adapters require explicit metadata and exact canonical hook
bodies/bindings; custom Lua is never inferred as a typed condition.

All observations require a stable conversation context during their native
call. Missing/invalid reads and native exceptions propagate as errors, never
false routing. The current engine's `isAtBlock` fallback can return true without
a valid partner/affinity when JVM assertions are disabled. The generated position
predicate therefore checks AIPlayer, creature and SegmentController affinity
before invoking that method. This does not establish an atomic world snapshot
or eliminate concurrent affinity changes.

New literal Blockly branches use this same compiler: Check Credits, Check Player
Value (credits only), Check Flag (in-team only), Is At Block and If Condition.
The latter accepts literal true/false, those three reads and binary AND/OR/NOT.
Both native outcomes are mandatory, including when exact result sockets are
authored explicitly; missing outcomes block export and import. Ordered result
sockets are not silently reordered or filled in. Disabled hook bodies still use
the existing non-executing long-comment profile.

An explicit `NPCC_TYPED_CONDITION_V1` comment carries presentation origin and
owned predicate data. Import verifies it against the complete canonical body
and empty binding signature before reconstructing editable blocks. Altered
code, forged metadata, extra parameters and prefixed effects are rejected, not
inferred as typed data or downgraded to an opaque successful conversion. Fluent
`Hooks.condition` and IR/CLI compilation need no presentation metadata.

Imported unmarked legacy branches persist `conditionProfile: legacy-v1`; their
historical missing-player false routing is not silently upgraded to a strict
error. They remain outside semantic IR conversion. Existing `Hooks.isAtBlock`
retains its parametric compatibility contract; use `Hooks.condition` for the
strict typed position contract. Variable-bound thresholds/coordinates, other
player values/flags, arbitrary custom Lua and delayed/polling conditions are
not migrated. Core conditions with non-binary AND/OR shapes are rejected by this
editor importer rather than silently regrouped or flattened. This
is not the durable project format or a claim of arbitrary source round trips.

Qualification distinguishes installed LuaJ predicate assertions and explicit
fault doubles from native effects. Native PlayerState credit reads cover the
int32 boundary and reject unsafe precision; real native classes cover absent/
wrong partner, creature and affinity. Synthetic native AI/ship transforms also
exercise true/false position geometry, and a real PlayerAiManager crew roster
checks membership, player isolation and UID mismatch. These are query fixtures,
not live movement or recruitment workflows. An independent native entry-hook/factory
fixture checks both integer routes using a doubled player read. Removed-context-
guard and removed-route mutants must fail. These bounded proofs do not qualify
live crew recruitment, multiplayer sessions, delayed execution or a
simulator. Existing release evidence above remains historical, not an automatic
PASS for this increment.

The initial core-only condition increment passed 921 application tests, 35 live-runner unit tests
and 7 browser tests on 2026-09-30. The blocking application gate includes the
new implementation and test file: 165 required executable files, 33,016 lines,
7,765 branches and 948 functions, all 100% per file in all four metrics, with no
coverage exclusions or reduced thresholds. Reports are generated under
`coverage/dialog-runtime/`; the threshold is enforced by `npm run test:quick`.
Build, offline installed CLI/declarations, strict public-type counter-tests,
registry/proprietary-Java ledger, Node/Bash contract gates and dependency audit
(zero vulnerabilities) passed. The real reproduced 32-bit helper-hash collision
now compiles with unique IR-owned symbols; legacy conflicting names still refuse
conversion and can be named explicitly. Native fixtures remain unchanged and
no external Java source or game binary is shipped. These results do not certify
full L07, the remaining roadmap or publication of the development branch.

Blockly migration qualification on 2026-10-01 passed 929 application tests,
35 live-runner unit tests and 7 browser tests. Its blocking application gate
covers 168 required executable files, 33,551 lines, 7,993 branches and 965
functions, all 100% per file in all four metrics. Both new implementation files
and the new visual-condition test file are explicitly included; no exclusion or
threshold was relaxed. Fresh and reloaded visual Lua constructs actual native
graphs and checks native long balances, separate players, unsafe precision and
missing contexts. Build, strict installed public declarations and audit (zero
vulnerabilities) passed. These are application results, not an implicit PASS
for native/contract suites or the remainder of L07. The package dry-run contains
no Java source, game binary or StarMade-Open source.

The subsequent installed-runtime gate completed 245 scenarios with 244 passes
and one failure in simultaneous stock purchases. This is not a native PASS,
even though every required runtime fixture reached its blocking 100% coverage
threshold. An independent diagnostic using only the installed LuaJ library,
without StarMade classes or generated application code, reproduced corruption
of its Java-to-Lua coercion cache: the `String` conversion became a userdata
conversion under concurrent inserts. A private comparison with public LuaJ
3.0.2 preserves the string conversion. At that comparison's revision, this was
diagnostic evidence only and no installed game library had changed. The failed
original report remains archived and is not relabeled as PASS.
A comparison retaining StarMade's own Java/Lua binding also reported
`EFFECT_CLAIM_LOST`: its SQL update count was userdata rather than a Lua number,
despite matching ownership and a successful phase update. StarMade's manifest
can load the installed library before a later classpath candidate, so merely
adding a newer JAR after the game JAR is not an effective library substitution.
Private comparisons must verify loaded origins and preserve the native binding.
The corrected private comparison completed 40 fresh JVM executions of the
original concurrent-purchase recipe without failures. It loaded the newer
coercion code while retaining StarMade's own unmodified binding. The private
public-library archive omits only that library's competing binding classes;
no StarMade implementation is extracted, copied or shipped. This is bounded
diagnostic evidence, not a full native-suite or live-server qualification.
A subsequent private full-suite comparison completed 245 scenarios with 242
passes and three diagnostic-signature failures. All three reject the 201st
local as expected but name `LuaC$CompileState.pushfstring` rather than the
installed profile's `LuaC.pushfstring`. A separate twelve-case comparison used
byte-identical source pairs on both profiles: exactly 200 locals construct the
native graph, and one additional declaration rejects compilation, with exact
profile-specific failure signatures. Every required private Node and original
Java fixture retained 100% per-file lines and branches. Neither failed full-suite
report nor the project's existing assertions was rewritten to manufacture a
PASS; the separate comparison is evidence for a future explicit profile decision.
The operator subsequently authorized the reversible server-library trial on
2026-10-01 UTC. Only public LuaJ JSE was replaced, with its original manifest
filename retained and SHA-256
`5af786ddacc35587eeaf9a82b7639e6d1259bfdaf9718ba2bd7be90601decfa5`.
StarMade and JME bytes are unchanged. Native shutdown completed queued writes,
closed HSQLDB and saved the world before replacement. The service stop also
records SIGKILL for two leftover shell/FIFO workers after native
save completion; this must not be described as a wholly graceful service stop.
The restarted server
reached its update loop; an original API-only metadata probe confirmed the new
JSE class origins, the synchronized coercion cache and StarMade's own unchanged
`LuajavaLib`. The original JSE is backed up privately outside the library search
path and public repository.

The fresh complete native gate finished on 2026-10-01 UTC with **245/245 passing
scenarios**, no failures or pending tests. All 15 required runtime Node files
have 100% per-file lines, branches, statements and functions: 4,262 lines,
503 branches and 81 functions. All seven unchanged original Java fixtures have
100% per-file lines and branches: 542 lines and 110 branches. The archived fresh
report SHA-256 is
`a53569674436ca9254835ece3379951d8ebe182fa089a61bb4e25c711c08a351`.
The complete live-world campaign and remaining roadmap are not thereby accepted.

Compiler-limit diagnostics now select a closed, immutable game/JME/JSE hash profile: each
profile retains its exact observed exception method. Unknown bytes, the other
profile's diagnostic and unrelated failures are refused. The native 200/201
positive/control source pairs, result assertions, concurrency barriers and
blocking per-file coverage thresholds remain required; no production claim or
coercion check was weakened. These changes qualify an explicit new runtime
profile, not an old-profile rerun or general release approval.
Six further controls using the server's Java 21 JVM passed with the identical
fresh TypeScript, Blockly and SQL-context source pairs: 200 locals construct
native graphs, while the only added 201st declaration rejects with the exact
new-profile diagnostic and no completion marker. The complete isolated corpus
uses Java 24.0.2; these bounded Java 21 controls and loaded-origin observations
must not be described as repeating the complete live-world campaign.
The final new-profile application, browser and native-example gates also passed:
929 application tests, 7 browser tests and all 6 native-example tests, including
compilation of every shipped visual example in English and French. Application
coverage retains the same required 168 files and 100% per-file four-metric
thresholds. The native-example runner, Node/Bash contracts, example sources and
live-runner unit gates all retain blocking 100% per-file coverage. Strict type
checks (`skipLibCheck: false`), build and audit passed; the dry-run package
contains no Java source, JAR, compiled class, game checkout or private evidence.

The next grouped action migration, qualified on 2026-10-01 UTC, adds guarded
credit adjustments, paid crew requests, equipment and meta-items. Its fresh
application gate passed **938 tests**, with all 169 required files at 100%
lines, branches, statements and functions: 33,941 lines, 8,111 branches and
968 functions. Nine new contract tests cover API/Blockly/IR parity, attachment
ownership, closed discriminants, numeric boundaries and strict public types.
Native controls use the real graph, descriptors, bindings, enum and result
transitions for all fourteen priced methods; only their physical effects are
doubled. Removing a failure transition is detected. A separate credit control
uses actual native player balances and transitions, refuses overdraft and
unsafe balances, preserves the other player's credits and detects a reversed
signed amount. These are not claims that equipment delivery or asynchronous
crew creation has been observed in a live world.

The full native regression again passed **245/245 scenarios**, with no failures
or pending tests; report SHA-256
`590247d962ece7f587d3b168618697509609a4e5e8cd9129e267bf496fdfc5e8`.
The fifteen Node files and seven unchanged original Java fixtures retain their
blocking per-file 100% gates. Of 433 archived Lua artifacts, all 296 outside the
migration fixture are byte-identical to the preceding accepted run. The 137
migration scripts differ only in their fresh private scratch path and expected
dry-run fingerprints; their original independent native assertions still pass.
Seven browser tests, six native-example tests, both source examples, live-runner
units, Node/Bash/native contracts, strict type checks, build and dependency audit
also pass. The private 99-file package installs offline, accepts strict public
declarations and compiles a priced action through the installed CLI without a
Java executable on its PATH or access to configured game-source locations.
No proprietary Java source or game binary is delivered. Variable-bound semantic
actions, persisted quest/effect contracts, declared custom effects and complete
Blockly diagnostic origins remain pending; L07 and the roadmap are not complete.

### Declared custom effect escape hatch — development branch

`DialogueIRNode.customEffect` and `Hooks.customEffect(declaration)` preserve
trusted custom Lua with an explicit `DialogueCustomEffect` contract. A node can
have exactly one entry semantic: native action, boolean condition or custom
effect. No source matching promotes an existing raw hook to a declared effect.
`decodeDialogueCustomEffect` and the compilation-input decoder reject incomplete
declarations, unknown fields and duplicate declarations with property diagnostics.

A declaration requires `name`, `body` chunks, `parameters` and `contract`.
Each parameter has a valid unique Lua `name` and a literal string, boolean or
safe-integer `value`; strings are quoted, never interpreted as argument source.
The contract requires nonempty `effects`, `capabilities` and `results`, plus
`completion: 'return-only' | 'request-only'` and `retry: 'never'`.
Effects explicitly name a resource (`credits`, `inventory`, `persistence`,
`world`, `communication` or `custom`), scope (`dialog`, `player`, `npc` or
`world`) and `access: 'read' | 'write'`. Each result declares an int32 `code`,
nonempty `meaning` and `classification: 'success' | 'failure' | 'pending'`.
Every declared result requires exactly one graph reaction; fabricated or missing
results block compilation. Existing native guards reject thrown exceptions,
non-numeric returns and undeclared codes before the engine's result coercion.

These are author declarations, not verified effect receipts or a sandbox.
Compilation does not execute Lua or check that a host actually supplies the
named capabilities. Authored source can itself perform arbitrary operations;
only trusted authors may supply it. No transaction, save confirmation,
idempotency, automatic retry or simulator support is implied. Future execution
hosts must qualify capabilities and treat opaque effects as unsupported until
an explicit execution adapter exists, never as a successful simulated no-op.

Limits are public in `DIALOGUE_CUSTOM_EFFECT_LIMITS`: 65,536 total source
characters, 512 body chunks, 16 parameters, 32 effects, 64 capabilities,
64 results, 128-character identifiers/meanings and 65,536-character string
literals. Named capabilities use lowercase dot/underscore/hyphen-separated
identifiers; they are requests, not proof of native method existence.
Source syntax and custom-function VM resource limits still require native
qualification beyond the existing measured `create()` local limit.

Authored global function names are retained rather than renamed without
rewriting their source. Cross-family definition collisions block compilation.
Compatible shared definitions keep independently bound parameter values on
each node. Source maps identify `customEffect` attachments and exact authored
`customEffect.body.<index>` chunks; compiler-only custom markers are not counted
as authored body chunks. The API and visual structural adapters compare source,
formal names and literal bindings with the declaration; stale existing tooling
profiles cannot silently replace it.

Both `npc_custom_hook` and `npc_auto_sequence` expose an explicit **Declared
contract** source profile. Authors supply the complete effect contract as JSON
and literal parameter bindings as a JSON array, alongside `NAME` and `BODY`.
For example, a notification body `dialogObject:message(label)\nreturn 0` can use:

```json
{
  "effects": [{ "resource": "communication", "scope": "player", "access": "write" }],
  "capabilities": ["custom.notification"],
  "results": [{ "code": 0, "meaning": "notification-requested", "classification": "success" }],
  "completion": "return-only",
  "retry": "never"
}
```

Its bindings can be `[{"name":"label","value":"Welcome"}]`. Values are strings,
booleans or safe integers, never expressions. Both JSON fields are bounded to
2 MiB before parsing, then validated against the stricter declaration limits.
Changing visible fields explicitly authors a new declaration; imported original
body-chunk boundaries are retained while the body is unchanged. Custom result
sockets follow the declared ordered integer codes. Removing a connected result
is refused until the author disconnects that branch; surviving branches remain
connected and missing destinations block export.

Declared sequences carry explicit `presentation: "sequence"`, with exactly one
result, code `0` classified as success. They preserve an ordinary next statement,
not polling, timers or scheduling. This presentation is never inferred from a
function name or raw Lua. Old workspaces default to **Existing profile** and do
not acquire a declaration automatically. The sealed tooling port still accepts
`{ customEffect: declaration }` in JSON `block.data`; its `NAME`, `BODY` and any
legacy parameter metadata must match that declaration.

Real Blockly workspace JSON save/reload preserves fields, sockets and metadata. Lua export
now serializes the explicit function-owned signature/effect/result contract in
an owned marker, not the attachment's independently bound literal values. Owned
Lua re-import decodes those literals and verifies the complete source, signature,
function identity and result routes without executing or inferring any effect.
Declarations remain intent, never native capability or completion proofs. Raw
hooks without a declaration remain explicitly opaque. The editable integration
passed the build and all 1,050 functional tests on 2026-10-02, including real
Blockly reload/owned import, connected-branch refusal, editable literal/source
parity and LuaJ false-result controls. This is not exhaustive coverage or final
L07 qualification; per-file qualification gates remain unchanged. Business
project serialization remains part of L08; raw Lua is not that project format.

The 2026-10-02 UTC qualification passed 948 application tests. All 171 required
files, including the new contract and its tests, have blocking per-file 100%
lines, branches, statements and functions: 34,551 lines, 8,375 branches and
975 functions. Ten targeted tests include real Blockly JSON reload/source edits,
opaque Lua reimport, exact API/visual IR parity, deterministic compilation,
shared literal ownership, authored function identity, cross-family collisions,
strict declaration counter-tests and malformed falsy metadata refusal.
Five JVM controls run a declared credit adjustment on actual native player
balances, graph/bindings and transitions: correct debit/refusal/isolation pass;
an undeclared numeric return, numeric-string return, exception and reversed bound
amount are detected. Arbitrary authored effects are not thereby certified.

The complete native corpus passed 245/245 with no failures or pending cases;
report SHA-256
`a21e1dea270de474543abc5342453ba9cc1a583fb04be84b8179f37311eaddb8`.
The 15 runtime Node files and 7 unchanged original API-only Java fixtures retain
their blocking per-file 100% gates. All 296 non-migration Lua artifacts preserve
their exact preceding accepted bytes; 137 migration scripts differ only in
private run paths and expected dry-run fingerprints, with independent assertions
unchanged. The final 7 browser tests, 6 native-example tests, source examples,
35 live-runner units, Node/Bash/native contracts, build, strict types and audit
also pass. The 101-file private archive installs offline and compiles through
its installed CLI without executing custom source or consulting configured game
locations; it contains no Java source, JAR, compiled class or private evidence.
This qualifies the declared escape hatch, not a contract-editing UI, simulator,
business project format, remaining L07 work or a release.

### Typed journaled economy — development branch

The closed `DialogueJournaledAction` union describes `stock-purchase`,
`daily-reward` and `paid-block-activation`. `DIALOGUE_JOURNALED_ACTIONS`
declares their signatures, storage requirements and distinct result meanings.
`HsqlState.journaledActionHook(action)` snapshots literal configuration and
selects the required helpers. Existing `dailyRewardHook` (integer seconds)
and `NodeBuilder.paidActivateBlock` retain their callable authoring layouts
and now carry the same typed metadata.

Stock purchases require `stock` and `stock-purchases`; an optional nonempty
`cooldownId` additionally requires `cooldowns`. An absent policy is exactly
`cooldownId: ''` with `cooldownMs: 0`. Daily rewards require `daily-reward`.
Their durations, and nonempty purchase cooldowns, are integer milliseconds
from 1000 through 2147483647000. Blockly exposes decimal seconds with exact
millisecond conversion. No fractional millisecond is rounded into validity.
The new `npc_daily_reward` block routes 0 to SUCCESS and 1 to FAIL.

Every attachment creates its own native UUID intent. Callback replay does not
debit/deliver again or extend a committed cooldown. Authors cannot select a
repeatable intent ID through the typed contract. IDs, item/count domains,
credit amounts and module-prefixed UTF-8 keys are validated before export.

Paid activation results are 0 = confirmed/replay, 1 = already satisfied without
debit, -1 = refusal with confirmed refund, -2 = insufficient credits before
effects, and 2 = pending. Result 2 must lead to an unhooked node with no
reactions and exactly one explicit choice back to the same action attachment.
Another hook, an automatic reaction loop or a new attachment cannot stand in
for confirmation. Canonical input may distinguish results 0 and 1; the existing
visual paid block intentionally has a shared SUCCESS destination and refuses
imports it cannot represent losslessly.

Lua import recognizes only exact owned canonical, API or visual bodies with
matching formals and literal bindings. Metadata comments cannot authorize
changed effects. Source is never executed during import. Journal confirmation
is not a global atomic world save: uncertain native effects retain the qualified
reconciliation barrier. No automatic retry or partial-world-restore guarantee
is added. This is unqualified development work until the grouped L07 campaign
passes; the existing published release and preview are unchanged.

Literal persistent parent branches (`npc_check_stock`, `npc_check_rep`,
`npc_check_cooldown`, `npc_check_flag_db`, `npc_check_world`,
`npc_quest_require_status`, `npc_quest_require_step`) now use the same typed
read/predicate compiler as nested conditions. Their owned presentation origin
retains the exact editable parent form during import. Unsupported origins,
nonrepresentable defaults and altered body/bindings block conversion. Explicit
legacy imports retain `conditionProfile: 'legacy-v1'`; they are not silently
promoted to a typed observation. Dynamic references remain pending L07 work.

### Typed SQL-only mutations — development branch

`DialoguePersistentMutation` adds fourteen closed actions to `DialogueAction`:
`memory-set`, `memory-increment`, `flag-set`, `reputation-set`, `reputation-add`,
`reputation-reset`, `cooldown-set`, `cooldown-clear`, `stock-initialize`,
`stock-add`, `stock-set`, `world-set`, `table-set` and `table-increment`.
`DIALOGUE_PERSISTENT_MUTATIONS` owns their signatures, required features,
explicit data scopes, UI block IDs and SQL-only failure policy.

Memory and flags use player/module keys; reputation uses player/NPC-definition
keys. Cooldowns use player/module keys and native wall-clock milliseconds.
Stock is project/shop shared; world values are project shared. Custom tables
are project shared with a declared unique `PLAYER VARCHAR(255)` owner column.
The compiler never accepts an authored player identity or arbitrary SQL path.
Custom column names are normalized SQL identifiers; modifying `PLAYER` is
forbidden. Table values must match the declared numeric, text or boolean domain.

`memory-set` and `world-set` accept finite bounded numbers, strings or booleans
(the built-in store persists their text representation). `table-set` additionally
accepts SQL `null`; missing rows and NULL are not false or zero. Increment amounts
may be fractional for DOUBLE/REAL columns and memory; reputation and stock use
their signed/nonnegative int32 domains. Type IDs are positive int16 values, not
claims that a block belongs to the installed catalog. Cooldown duration is an
integer from 0 through 2,147,483,647,000 milliseconds. Text is bounded to 65,536
characters; identities to 255 UTF-8 bytes, including applicable module prefixes.
Blockly displays cooldown durations in seconds: `1.001` seconds round-trips as
exactly `1001` milliseconds. Decimal unit conversion does not round fractional
milliseconds into valid durations; `1.0001` seconds is rejected.

```typescript
import { HsqlState, ScriptDefinition, DialogNode, LuaEmitter } from 'starmade-npccreator';
const db = new HsqlState({ projectId: 'guild', moduleId: 'trader' });
db.defineTable('visits', { player: 'VARCHAR(255) PRIMARY KEY', count: 'DOUBLE' });
const write = new DialogNode('write', 'Recording visit...', 0)
  .setHook(db.mutationHook({ kind: 'table-increment', table: 'visits', column: 'count', amount: 0.5 }));
write.addReaction(0, new DialogNode('done', 'Recorded.', 2000));
const script = new ScriptDefinition({ name: 'visits', db });
script.root = write;
console.log(LuaEmitter.emit(script));
```

`decodeDialoguePersistentMutation` refuses coercion, unknown fields and source
expressions. `validateDialoguePersistentMutationPersistence` checks the scope,
selected helpers and schema without I/O. Hooks created by `db.mutationHook`
select the required features; full compilation checks the complete declaration.
Core/CLI input uses `node.action` and a required `ir.persistence` declaration.
Every successful action has only integer result `0`; missing/extra result edges
are blocking. SQL failures raise rather than route through a success edge.

Arithmetic observes guarded values before/after atomic SQL updates within a
SQL-only transaction. Overflow, corrupt reads, NULL/domain constraints and
failed exact table readback abort and roll back. Cooldown validation and writing
use the same clock observation. An SQL return is not an atomic world-save receipt.
Increments and relative cooldown writes are not idempotent; replay repeats the
operation. There is no operation journal or automatic retry in these actions,
and no game effects are placed inside the transaction. Restore the complete
world coherently; an ambiguous commit/cleanup failure is not proof of no write.

Fresh supported Blockly blocks use this compiler. Memory/world modes distinguish
text, number and raw **literal** scalars; table setters accept a single quoted
Lua string, number, boolean or `nil`, never an expression. Connected runtime
variables in memory/custom-table setters and increments now use explicit scoped
references. Other API-only dynamic shapes are refused on editor import rather
than converted to literal fields. Explicitly imported
`persistenceProfile: 'legacy-v1'` bodies remain outside the semantic adapter.
Import accepts the owned metadata only
when the complete hook source, formals and bindings match, without evaluating
source. SQL NULL, false, empty text and zero survive editable round trips.
These development changes are not in the published v2.0.0 or a completed L07.

### Typed journaled quest actions — development branch

`DialogueQuestAction` is part of the public `DialogueAction` union. Its six
closed kinds are `quest-start`, `quest-set-step`, `quest-fail`, `quest-handover`,
`quest-complete` and `quest-reward`. `DIALOGUE_QUEST_ACTIONS` declares exact
signatures, result sets, failures, UI fields and required persistence helpers.
These operations execute first-party Lua helpers, **not additional Java APIs**.
Start/step/failure return `0`; handover returns `0/-1`; completion/reward returns
`0/1`. Each typed action must route every declared result. Thrown schema,
stale-instance, journal or ambiguous-save failures are not numeric success
results and never authorize an automatic retry.

Every quest action requires an explicit world-bound persistence scope with
`quests` and `quest-effects`. A reward additionally requires `reputation` when
its signed int32 `reputationDelta` is nonzero and `memory` when `flagName` is
nonempty. All reward fields are explicit, including inactive values: empty
reputation/flag identities, zero deltas/items/counts and a real boolean flag.
Credits are nonnegative safe integers; item ID/count must both be zero or both
positive. Handovers use positive native-short item IDs, positive int counts and
positive next steps. Catalog membership remains a separate runtime check.
Quest/operation identities are nonempty strings of at most 255 UTF-8 bytes.
Module-prefixed quest and flag keys must fit the native 255-byte storage limit;
the compiler diagnoses overflow before export, including multibyte identities.

`HsqlState.questActionHook(action)` enables the action's required helpers and
returns an independent metadata-bearing hook. Existing start/handover/completion
methods delegate to that same contract, retaining their old Lua presentations;
`questSetStepHook` and `questFailHook` expose the remaining state changes.
The invocation UUID is captured once per native hook attachment. It is not
authored input, regenerated at each callback, or a compiler-side Java call.

```ts
import { HsqlState, ScriptDefinition, DialogNode,
  dialogueFromScript, compileDialogue } from 'starmade-npccreator';

const db = new HsqlState({ projectId: 'guild', moduleId: 'recruiter' });
const script = new ScriptDefinition({ name: 'Delivery offer', db });
script.root = new DialogNode('start', 'Starting delivery', 0)
  .setHook(db.questActionHook({ kind: 'quest-start', questId: 'delivery', step: 1 }));
script.root.addReaction(0, new DialogNode('accepted', 'Bring three crates to the trader.', 0));
const adapted = dialogueFromScript(script);
if (adapted.ir === null) console.error(adapted.diagnostics);
else console.log(compileDialogue(adapted.ir).lua);
```

API and Blockly adapters require explicit metadata and verify the complete body,
formal names and attachment arguments. Custom code is not promoted by matching
a helper substring. Lua import accepts exact generated canonical/API profiles
with complete literal arguments, as well as the qualified legacy visual format.
It never evaluates imported source; extra callback or module effects remain
blocked and the original source is preserved. Quest offers and all six action
families retain their effects and result routing through actual Blockly JSON and
Lua reimport. Missing runtime features, stale/invalid scopes and unsupported
bindings yield blocking node/property diagnostics.

Non-root, non-effectful menus retain their closed `menuKind` presentation:
`npc_say`, `npc_say_menu` or `npc_confirm`. `DialogNode.setMenuKind` and bounded
IR input preserve the marker through the same backend. Both IR and legacy
compilation enforce its shape: confirmation has two choices, continued speech
has one `Continue` choice, and a plain menu keeps its authored choice list.
Unknown markers, root markers and effectful menu markers are rejected rather
than silently stripped. This is presentation metadata, not a new native effect
or a versioned business-project format.

Native controls compare API/Blockly legacy and shared-IR programs on actual
HSQLDB, player state, graph factories and result transitions. Independent
assertions check two-player isolation, handover quantities, reward replay,
reputation/flags, refusal before delivery and failed quests. Wrong quantities
and invented result codes are counter-tests, not successful scenarios. Only
world selection and a private in-memory database URL are doubled. These tests
do not promise arbitrary mission-objective validation, automatic retry,
cross-database/player atomicity, live-world restart qualification for this
feature increment, completion of L07 or publication. Restore coherent worlds.

### Explicit HSQLDB declarations — development branch

`DialogueIR.persistence` optionally declares the `hsqldb-world/v1` profile,
an explicit `{ projectId, moduleId }` scope, custom `{ name, columns }` tables
and selected runtime `features`. `decodeDialoguePersistence(unknown)` validates
and snapshots these data without executing source or opening JDBC. Unknown
fields, profiles, features, reserved built-in names, case-insensitive duplicate
table names and executable SQL fragments are blocking property diagnostics.
The compiler accepts at most 128 custom tables and the existing restricted
16,384-character schema grammar. Table and feature declaration order is
canonicalized; choice order and custom column order remain meaningful.

```ts
import { HsqlState, ScriptDefinition, DialogNode,
  dialogueFromScript, compileDialogue } from 'starmade-npccreator';

const db = new HsqlState({ projectId: 'welcome', moduleId: 'kiosk' })
  .defineTable('visits', { player: 'VARCHAR(255) PRIMARY KEY', count: 'INTEGER DEFAULT 0' });
const script = new ScriptDefinition({ name: 'Welcome', db });
script.root = new DialogNode('root', 'Welcome', 0);
const adapted = dialogueFromScript(script);
if (adapted.ir === null) console.error(adapted.diagnostics);
else console.log(compileDialogue(adapted.ir).lua);
```

`HsqlState.declaration()` returns an independent snapshot of its validated
tables and required quest/paid-activation/daily-reward helpers.
`dialogueFromGenerator(state, name, scope)` requires the third argument when
visual state requests storage; display names never invent persistence IDs.
Without storage, the scope is unused. Enabled table declarations survive real
Blockly workspace JSON save/reload. API and visual structural adapters produce
equivalent IR and canonical output for equivalent supported inputs.

The closed feature set is `memory`, `quests`, `quest-effects`, `reputation`,
`cooldowns`, `stock`, `stock-purchases`, `paid-activation`, `world-state` and
`daily-reward`. Quest effects require `quests`; stock purchases require `stock`.
Selecting helpers does not turn opaque actions into typed persisted contracts.
The six quest actions, fourteen SQL-only mutations and three journaled economy
actions below have explicit contracts. The new economy integration awaits the
grouped L07 campaign. Unsupported raw
hooks still block structural IR adaptation. Explicit scoped mutation/default
references are part of the unqualified development candidate.

Both legacy authoring exporters and canonical IR now use one HSQLDB prefix
backend. Legacy exports preserve their qualified byte layout and table order,
including projects exceeding the new transport table-count bound; attempting
semantic IR adaptation of those projects refuses rather than truncates tables.
No compiler parameter can override a database URL/path, driver, world identity
or Java source. Only generated Lua resolves the installed world at execution.
Custom tables remain project-shared, not automatically module-private. Built-in
module-keyed storage retains its qualified explicit module scoping; player
identity comes from the engine, not a display name or authored player ID.
New prefix-specific source-map spans and complete Blockly diagnostic origins
remain pending. Existing node spans account for the emitted prefix correctly.

Twelve targeted tests have blocking per-file 100% lines, branches, statements
and functions on both new storage modules and the test file. Independent golden
hashes from qualified commit `7383633` cover eight API feature combinations and
eleven visual selections. Runtime controls use actual HSQLDB, native player
identity, graph factories and hook-result transitions; only world selection and
the private in-memory URL are explicitly doubled. Zero/false/NULL, two players,
project isolation and module memory keys pass, and a deliberately wrong module
key fails an independent SQL assertion. This is not a live-world save/restart
recipe, proof of arbitrary custom effects, full L07 completion or publication.

The integrated declaration increment passed its complete 2026-10-02 UTC
qualification: 960 application tests and all 174 required files at blocking
per-file 100% lines, branches, statements and functions (35,081 lines,
8,552 branches and 982 functions). The native regression passed 245/245,
zero pending/failures, report SHA-256
`48dafdf687b47b6a140047ef97b45d924341fbd29d730f797373fba2f59c6c13`.
All 15 runtime Node files and 7 unchanged original API-only Java fixtures retain
their 100% gates. The 296 non-migration Lua artifacts preserve exact preceding
bytes; 137 migration fixtures differ only in private run paths and expected
dry-run fingerprints. Browser, source/native examples, live-runner units,
Node/Bash/native contracts, strict types, build and dependency audit also pass.
The 105-file private archive installs offline and exercises the installed
declaration API/CLI with no Java source, JAR, class or private evidence packaged.
Prepared quest-action contracts are a separate, not-yet-integrated increment;
this declaration qualification does not claim their public API/Blockly support.

## DialogBuilder

Root entry point. Builds a complete NPC dialog tree.

### Constructor

```ts
new DialogBuilder(options: ScriptOptions)
```

**ScriptOptions**

| Field | Type | Required | Description |
|---|---|---|---|
| `name` | `string` | ✓ | Script identifier used in the Lua file header |
| `description` | `string` | | Human-readable description for the header comment |
| `db` | `HsqlState` | | World-scoped HSQLDB state module (generates DB init Lua) |
| `preamble` | `string[]` | | Raw Lua lines inserted before hook functions |

### Methods

#### `.greeting(text, displayMs?)`

Set the root dialog node text. Must be called before `.addChoice()`.

```ts
builder.greeting("Hello {name}! I am {partner} of {faction}.")
```

**Text placeholders**

| Placeholder | Resolved to |
|---|---|
| `{name}` | `dialogObject:getConverationParterName()` |
| `{partner}` | `dialogObject:getConverationPartnerAffinity()` |
| `{faction}` | `dialogObject:getConverationPartnerFactionName()` |
| `{owner}` | `dialogObject:getConverationPartnerOwnerName()` |
| `{self}` | `dialogObject:getOwnName()` |

#### `.addChoice(label, build?)`

Add a top-level player-visible choice button on the root node.

```ts
builder
  .addChoice("Hire me (free)", b => b.hire(0))
  .addChoice("Buy a laser", b => b.sell('laser', 100_000))
  .addChoice("Goodbye.", b => b.goBack())
```

#### `.build()`

Return the completed `ScriptDefinition`. Throws if `greeting()` was not called.

#### `.done()`

Alias for `.build()`.

---

## NodeBuilder

Returned by every `.addChoice()` callback. All methods return `this` for chaining.

### Dialog flow

#### `.addChoice(label, build)`

Add a sub-choice from this node.

```ts
b.addChoice("Tell me more", sub => {
  sub.addChoice("Go back", s => s.goBack())
})
```

#### `.goBack(label?)`

Add a "go back" choice that returns the player to the parent node.

```ts
b.goBack("Actually, never mind.")
```

#### `.displayMs(ms)`

Override the display duration for this node.

```ts
b.displayMs(3000) // show for 3 seconds
```

Default: `2000` ms.

#### `.mark(name)`

Tag this node with an `entryMarking` for `setConversationState()` jumps.

```ts
b.mark('mission_hub')
```

---

### Crew actions

#### `.hire(price = 0, successText?)`

Hire the NPC as a crew member for free. Native hiring does not charge credits.
Nonzero/invalid prices throw `PAID_HIRE_UNQUALIFIED`; paid hiring is not yet supported.

```ts
b.hire(0, "Welcome aboard, Commander!")
```

**Reactions wired automatically**

| Return code | Constant | Default text |
|---|---|---|
| `0` | `HOOK_RESULT.SUCCESS` | `"I'm honoured to work with you, commander!"` |
| `-2` | `HOOK_RESULT.CREW_FULL_OR_IN_TEAM` | `"Crew full or already in team."` |
| `-3` | `HOOK_RESULT.FACTION_MISMATCH` | `"I'm not doing that."` |

#### `.unhire(successText?, failText?)`

Dismiss the NPC from the crew.

```ts
b.unhire("Yes, commander!", "No, commander!")
```

| Return code | Constant | Meaning |
|---|---|---|
| `0` | `SUCCESS` | Dismissed |
| `-1` | `NOT_ENOUGH_CREDITS` | NPC not in crew |

#### `.spawnCrew(cost, successText?, noCreditsText?, crewFullText?)`

Spawn a new crew NPC at the given credit cost.

```ts
b.spawnCrew(25_000)
```

| Return code | Constant | Meaning |
|---|---|---|
| `0` | `SUCCESS` | Spawned |
| `-1` | `NOT_ENOUGH_CREDITS` | Not enough credits |
| `-2` | `INVENTORY_FULL` | Crew limit reached |

---

### Item actions

#### `.sell(item, price, successText?)`

Sell a built-in item type to the player. Prices are integer credits in
`0..2147483647`; invalid literals fail before export and bound variables are
checked again in Lua before the native effect.

```ts
b.sell('laser', 100_000, "Here is your laser pistol!")
```

**`item` values**

`'laser'` `'sniper'` `'rocket'` `'helmet'` `'healing'` `'power'`  
`'marker'` `'transporter'` `'grapple'` `'torch'` `'prohibiter'` `'flashlight'`

| Return code | Constant | Meaning |
|---|---|---|
| `0` | `SUCCESS` | Sold |
| `-1` | `NOT_ENOUGH_CREDITS` | Not enough credits |
| `-2` | `INVENTORY_FULL` | Inventory full |

#### `.giveType(typeId, count, price?, successText?)`

Give blocks for free: a valid catalog ID in `1..32767` and integer quantity in
`1..2147483647`. Bounds do not prove catalog membership. The compatibility
`price` argument must be zero; nonzero/invalid prices throw
`PAID_BLOCK_GRANT_UNQUALIFIED` instead of being silently ignored.

```ts
b.giveType(424, 5)          // 5× Fatanium Ore, free
```

| Return code | Constant | Meaning |
|---|---|---|
| `0` | `SUCCESS` | Given |
| `-1` | Method-specific result | Inventory full; no credit charge |

#### `.giveMetaItem(metaType, subType, cost, successText?, noCreditsText?, invFullText?)`

Give a meta item (ship blueprint, special entity). Charges `cost` credits.

The generated call resolves a native `MetaObjectType` enum, never a raw Java
string. Subtypes must be signed Java shorts (`-32768..32767`), costs nonnegative
Java ints (`0..2147483647`). Select a subtype valid for the chosen game catalog;
range validation alone does not establish item validity or successful delivery.

> **Note:** the third parameter is the **cost in credits**, not a count — confirmed from Java source.

```ts
b.giveMetaItem('WEAPON', 0, 500_000)
```

| Return code | Meaning |
|---|---|
| `0` | Given |
| `-1` | Not enough credits |
| `-2` | Inventory full |

---

### World actions

#### `.paidActivateBlock(price, x, y, z, active = false)`

Journaled payment and confirmed activation on the NPC's persistent affinity
structure. Supply `db: new HsqlState({ projectId, moduleId })` to the builder.
Uses the same payment, native-save and reconciliation runtime as the editor's
paid-activation block; it does not chain independent debit/refund hooks.

```ts
b.paidActivateBlock(5000, 10, 0, 5, false) // OFF opens a Plex Door (122)
```

The generated branches distinguish confirmed/already-satisfied, explicit
refusal with refund, insufficient credits and pending confirmation. Pending
exposes Continue on the same hook instance and payment intent. Already-satisfied
state is not charged (the initial balance check still applies). Untouched
transient structures are refused before debit. Ambiguous interruption retains
a reconciliation barrier; no timer or distributed atomic save is promised.
Use a player-built ship/station and restore the complete world consistently.

Coordinates are integer Java-int literals, price is nonnegative and exactly
representable, and state is an absolute boolean, never toggle. Invalid inputs
or a missing HSQL scope reject script construction.

#### `.activateBlock(x, y, z, active?)`

Activate or deactivate a block switch at coordinates `(x, y, z)`.

```ts
b.activateBlock(10, 0, 5, true)   // switch ON
b.activateBlock(10, 0, 5, false)  // switch OFF
```

#### `.activateBlockSwitch(x, y, z)`

Toggle the block switch state (equivalent to player right-click).

#### `.moveTo(x, y, z)`

Move the NPC to block coordinates.

```ts
b.moveTo(8, 0, 12)
```

#### `.destroyShip(uid, successText?, failText?)`

Destroy a ship entity by UID.

```ts
b.destroyShip('ENTITY_SHIP_target_01')
```

> **Note:** The native contract uses `1` (not `0`) for `destroyShip` success.
> Routing tests with doubled world effects do not certify actual ship destruction.

| Return code | Constant | Meaning |
|---|---|---|
| `1` | `HOOK_RESULT.DESTROY_SUCCESS` | Destroyed |
| `-1` | `HOOK_RESULT.NOT_FOUND` | Entity not found |

#### `.giveGravity(enabled, successText?, alreadySetText?, failText?)`

Request enabling or disabling personal gravity relative to the NPC's affinity
structure. A successful request is not a permanent gravity override: native
spatial checks can clear it when the player leaves that structure's bounds.
The 0.304.7 enable request uses acceleration `(0, -9.89, 0)`.

```ts
b.giveGravity(true)
b.giveGravity(false, "Gravity disabled.")
```

| Return code | Constant | Meaning |
|---|---|---|
| `0` | `SUCCESS` | Change scheduled; observe the subsequent native state |
| `1` | `GRAVITY_ALREADY_SET` | Already in that state |
| `-1` | `GRAVITY_FAILED` | Failed |

#### `.callTutorial(name, successText?)`

Legacy descriptor only. StarMade 0.304.7 removed tutorial execution and keeps
the native method as a no-op returning `0`. `LuaEmitter.emit()` refuses this
built-in hook with `UNSUPPORTED_NATIVE_TUTORIAL`; a success reaction cannot
turn that no-op into a working tutorial. The editor preserves imported blocks
and their fields, but requires disabling/removing them before validated export.

```ts
b.callTutorial('intro_step_1')
```

---

### Communication

#### `.sendMessage(text, type?)`

Send a server HUD notification to the player. The message persists after the dialog closes.

```ts
b.sendMessage('Quest updated!', 'info')
b.sendMessage('Warning: sector under siege!', 'warn')
```

| `type` | HUD appearance |
|---|---|
| `'info'` (default) | Blue |
| `'warn'` | Yellow |
| `'error'` | Red |

Uses `org.schema.schine.network.server.ServerMessage` — correct package confirmed from Java source.

#### `.isAtBlock(x, y, z, inPositionText?, notThereText?)`

Branch based on whether the player is standing at block coordinates.

```ts
b.isAtBlock(10, 0, 5, "You are in position!", "You need to go to the marker.")
```

| Return code | Meaning |
|---|---|
| `0` | Player is at the block |
| `-1` | Not there |

#### `.setConversationState(state, successText?, failText?)`

Persist a named conversation state on the NPC. Survives dialog close and re-open.

```ts
b.setConversationState('on_mission_step_2')
```

Retrieve in a hook body with `dialogObject:getConversationState()`.

---

### Advanced

#### `.customHook(hook, reactions)`

Attach a raw `HookDefinition` with explicit reaction nodes.

```ts
import { DialogNode } from 'starmade-npccreator';

const success = new DialogNode('entryOk',   'Condition met!');
const fail    = new DialogNode('entryFail', 'Condition not met.');

b.customHook(
  {
    funcName: 'myConditionHook',
    body: [
      'local ps = dialogObject:getEntity()',
      'if ps ~= nil and ps:getCredits() >= 1000 then return 0 end',
      'return -1',
    ],
  },
  { 0: success, [-1]: fail }
)
```

---

## LuaEmitter

Converts a `ScriptDefinition` into a complete StarMade Lua script.

```ts
import { LuaEmitter } from 'starmade-npccreator';

const lua = LuaEmitter.emit(script);
```

### `LuaEmitter.emit(script)`

Returns the full Lua script as a `string`. The output structure:

1. File header comment (`--[[ … --]]`)
2. HSQLDB init block (if `db` was provided in `ScriptOptions`)
3. Preamble lines
4. Hook function definitions
5. `create(dialogObject, bindings)` containing:
   - Hook instance declarations (`luajava.newInstance(DialogTextEntryHookLua, …)`)
   - TextEntry node declarations
   - `factory:setRootEntry()`
   - `setHook()` · `addReaction()` · `:add()` wiring

Throws if `ScriptDefinition.root` is `null`.

### `LuaEmitter.toLua(script)`

Alias for `emit()`.

---

## ScriptDefinition

Container for the complete script. Built by `DialogBuilder.build()`.

```ts
import { ScriptDefinition } from 'starmade-npccreator';
```

| Property | Type | Description |
|---|---|---|
| `name` | `string` | Script identifier |
| `description` | `string` | Header comment text |
| `root` | `DialogNode \| null` | Root dialog node |
| `hooks` | `Map<string, HookDefinition>` | All registered hooks |
| `db` | `HsqlState \| null` | World-scoped HSQLDB state module |
| `preamble` | `string[]` | Pre-`create()` Lua lines |

### `.registerHook(hook)`

Add a `HookDefinition` to the registry (deduplicates by `funcName`). Returns the hook.

---

## DialogNode

A single node in the dialog state machine. Corresponds to Java `TextEntry`.

```ts
import { DialogNode } from 'starmade-npccreator';
```

### Constructor

```ts
new DialogNode(varName: string, text: string, displayMs?: number)
```

| Parameter | Description |
|---|---|
| `varName` | Unique Lua variable name (e.g. `'entry'`, `'entrySuccess'`) |
| `text` | Text displayed to the player. Supports `{name}` `{faction}` etc. |
| `displayMs` | Display duration in ms (default `2000`) |

### Methods

| Method | Description |
|---|---|
| `.addChoice(label, target)` | Add a player-visible choice button |
| `.addReaction(code, target)` | Add a hook reaction by return code |
| `.setHook(hook)` | Attach a `HookDefinition` to this node |
| `.setMarking(name)` | Set `entryMarking` for `setConversationState()` jumps |

---

## HookDefinition · Hooks

### HookDefinition interface

```ts
interface HookDefinition {
  funcName: string;    // globally unique Lua function name
  body:     string[];  // Lua lines (without function declaration)
  params?:  string[];  // extra bound parameters
}
```

The hook function receives `dialogObject` (and any `params`). It must return an
integer code whose meaning is method-specific; the following are common meanings,
not a universal mapping (for example, free `giveType` uses `-1` for inventory full):

| Code | Meaning |
|---|---|
| `0` | Success |
| `-1` | Not enough credits / failure |
| `-2` | Inventory full / crew limit |
| `-3` | NPC refuses (faction mismatch) |
| Any | Custom code for `.customHook()` reactions |

### Hooks factory

```ts
import { Hooks } from 'starmade-npccreator';
```

Costs/quantities are validated and bound per attachment. The table shows the
native call, omitting argument guards and binding declarations.

| Method | Native Lua call (schematic) |
|---|---|
| `Hooks.hire()` | `return dialogObject:hireConverationPartner();` (free) |
| `Hooks.unhire()` | `return dialogObject:unhireConverationPartner();` |
| `Hooks.giveLaser(price)` | `return dialogObject:giveLaserWeapon(price);` |
| `Hooks.giveSniperRifle(price)` | `return dialogObject:giveSniperRifle(price);` |
| `Hooks.giveRocketLauncher(price)` | `return dialogObject:giveRocketLauncher(price);` |
| `Hooks.giveHelmet(price)` | `return dialogObject:giveHelmet(price);` |
| `Hooks.giveHealingBeam(price)` | `return dialogObject:giveHealingBeam(price);` |
| `Hooks.givePowerSupplyBeam(price)` | `return dialogObject:givePowerSupplyBeam(price);` |
| `Hooks.giveMarkerBeam(price)` | `return dialogObject:giveMarkerBeam(price);` |
| `Hooks.giveTransporterBeacon(price)` | `return dialogObject:giveTransporterMarkerBeam(price);` |
| `Hooks.giveGrappleBeam(price)` | `return dialogObject:giveGrappleBeam(price);` |
| `Hooks.giveTorchBeam(price)` | `return dialogObject:giveTorchBeam(price);` |
| `Hooks.giveBuildProhibiter(price)` | `return dialogObject:giveBuildProhibiter(price);` |
| `Hooks.giveFlashLight(price)` | `return dialogObject:giveFlashLight(price);` |
| `Hooks.giveType(typeId, count)` | `return dialogObject:giveType(typeId, count);` |
| `Hooks.giveMetaItem(type, sub, cost)` | `return dialogObject:giveMetaItem(type, sub, cost);` |
| `Hooks.activateBlock(x, y, z, state)` | `return dialogObject:activateBlock(x, y, z, state);` |
| `Hooks.activateBlockSwitch(x, y, z)` | `return dialogObject:activateBlockSwitch(x, y, z);` |
| `Hooks.moveTo(x, y, z)` | `return dialogObject:moveTo(x, y, z);` |
| `Hooks.destroyShip(uid)` | `return dialogObject:destroyShip("uid");` |
| `Hooks.giveGravity(enabled)` | `return dialogObject:giveGravity(enabled);` |
| `Hooks.spawnCrew(cost)` | `return dialogObject:spawnCrew(cost);` |
| `Hooks.sendMessage(text, type)` | ServerMessage instantiation |
| `Hooks.isAtBlock(x, y, z)` | `if dialogObject:isAtBlock(…) then return 0 end; return -1` |
| `Hooks.setConversationState(state)` | `return dialogObject:setConversationState("state");` |
| `Hooks.callTutorial(name)` | `return dialogObject:callTutorial("name");` |

---

## HOOK\_RESULT

Typed constants for hook return codes, sourced from the StarMade Java source  
(`org.schema.game.common.data.player.dialog.AICreatureDialogAI`).

```ts
import { HOOK_RESULT } from 'starmade-npccreator';
```

| Constant | Value | Applies to |
|---|---|---|
| `SUCCESS` | `0` | All actions |
| `NOT_ENOUGH_CREDITS` | `-1` | sell, giveType, giveMetaItem, spawnCrew |
| `INVENTORY_FULL` | `-2` | sell, giveType, giveMetaItem |
| `REFUSED` | `-3` | sell, hire |
| `CREW_FULL_OR_IN_TEAM` | `-2` | hire, spawnCrew |
| `FACTION_MISMATCH` | `-3` | hire |
| `DESTROY_SUCCESS` | `1` | destroyShip native contract — **not 0**; world effects require separate qualification |
| `NOT_FOUND` | `-1` | destroyShip, isAtBlock |
| `GRAVITY_ALREADY_SET` | `1` | giveGravity |
| `GRAVITY_FAILED` | `-1` | giveGravity |
| `META_NO_CREDITS` | `-1` | giveMetaItem |
| `META_INV_FULL` | `-2` | giveMetaItem |

---

## JAVA\_CLASSES

Java class name strings used in generated `luajava.newInstance()` calls.

```ts
import { JAVA_CLASSES } from 'starmade-npccreator';
```

| Constant | Java class |
|---|---|
| `JAVA_CLASSES.TextEntry` | `org.schema.game.common.data.player.dialog.TextEntry` |
| `JAVA_CLASSES.DialogTextEntryHookLua` | `org.schema.game.common.data.player.dialog.DialogTextEntryHookLua` |
| `JAVA_CLASSES.DialogSystem` | `org.schema.game.common.data.player.dialog.DialogSystem` |
| `JAVA_CLASSES.ServerMessage` | `org.schema.schine.network.server.ServerMessage` |

---

## emitLegacyMigration

Generate an **offline administration script**, never a dialog hook. It quarantines
unscoped editor tables in `PUBLIC`, preserving all rows without assigning a
player or project. The standalone script uses installed LuaJ/HSQLDB libraries;
neither StarMade Java source nor `StarMade.jar` is required.

```ts
import { emitLegacyMigration, type LegacyMigrationOptions } from 'starmade-npccreator';

const options: LegacyMigrationOptions = {
  databasePath: '/absolute/offline-copy/npc_state', // no file extension
  backupPath: '/absolute/private-backups/before-migration.tar.gz',
  mode: 'dry-run',
  customTables: ['quest_state'], // explicitly owned editor tables only
};
const dryRunLua = emitLegacyMigration(options);
// Review the JSON report from running dryRunLua. Generate a separate apply script
// only when the caller supplies the actual fingerprint from that report:
const createApplyLua = (reviewedFingerprint: string) => emitLegacyMigration({
  ...options,
  mode: 'apply',
  expectedFingerprint: reviewedFingerprint,
});
```

Pass the actual 64-character lowercase SHA-256 fingerprint to `createApplyLua`,
not a filename or a previous migration's value.
Paths must be absolute, without traversal or JDBC URL options. The backup must
have a `.tar.gz` suffix and an existing owner-only directory (POSIX mode `0700`).
Custom tables use the validated ASCII SQL-identifier grammar, at most 128 table
names; the `NPC_CREATOR_` and `NPC_Q0_` prefixes are reserved. Canonical duplicate
names are deduplicated. The six legacy built-in tables are always included.

The script emits a `NPCC_MIGRATION_REPORT ` line followed by JSON and requires a
`NPCC_MIGRATION_COMPLETE` marker plus exit status zero. The version-1 report
contains the mode, journal status (`new`, `prepared`, `complete`), current
fingerprint, backup path/digest, and source-to-quarantine table mappings with row
counts (`-1` means absent) and pending flags. `ownership` remains `UNRESOLVED` even
after a completed migration. The report contains no player names or row payloads.
Runtime failures emit `NPCC_MIGRATION_FAILED` and exit nonzero; nothing uploads,
starts a server, guesses ownership, deletes a table, or overwrites an archive.

Follow the [offline migration and recovery procedure](GUIDE.md#offline-legacy-quarantine-and-recovery),
including its qualified JVM command and the requirement to keep the owner stopped.

## HsqlState

The sole storage provider for the API and visual editor, using StarMade's
installed HSQLDB JAR and the same world/project identity and JDBC runtime.
No external Java source is needed by the generated program.

### Constructor

```ts
import { HsqlState } from 'starmade-npccreator';
import type { HsqlStateOptions, TableSchema } from 'starmade-npccreator';

const db = new HsqlState({ projectId: 'my_project', moduleId: 'my_npc' });
```

Both stable IDs are required; see [storage scopes](GUIDE.md#editor-quests-hsqldb-remains-the-selected-provider).
The installed `ServerConfig.WORLD:getCurrentState()` selects
`server-database/<world>/npc_data/npc_state`. Invalid/unset world names stop
initialization. Caller-supplied `dbPath`, `driverClass`, `connVar` and other extra
options are rejected. Display names are not storage IDs.
Custom tables live in the project schema and are shared between its modules;
choose distinct table names for separate module data. The module ID does not
silently add a column or change custom table keys.

### `.defineTable(name, schema)`

Snapshot and validate a custom declaration; returns `this` for chaining.
Names are canonical uppercase quoted SQL identifiers. The restricted HSQLDB
column grammar accepts `TEXT` as an alias for `LONGVARCHAR`; it does not accept
arbitrary SQL. Duplicate and reserved built-in table names are rejected.

```ts
db.defineTable('mission_state', {
  player: 'VARCHAR(255) NOT NULL PRIMARY KEY',
  status: "VARCHAR(32) NOT NULL DEFAULT 'none'",
  visits: 'INTEGER NOT NULL DEFAULT 0',
});
```

Convenience readers/writers require a declared `PLAYER` column. Writers require
an explicit single-column `PRIMARY KEY` or `UNIQUE` on that column and cannot
update the player key. These helpers model one row per player, not arbitrary
composite quest keys. No legacy row ownership or missing constraint is invented.

### `.playerKey(receiver?)`

Return `_playerKey(dialogObject)` by default; a different receiver must be a
valid Lua identifier. This uses the native identity adapter. `getOwnName()` is
the NPC's name, not player identity.

### Journaled quest hooks

These methods return `HookDefinition` objects for `NodeBuilder.customHook()`
or `DialogNode.setHook()`. They enable the same versioned quest tables, native
save adapter and effect journal as the editor; pass this `HsqlState` instance
as the script's `db`. Do not replace their bound invocation UUID with a fresh
UUID on every callback or strip their arguments when attaching them.

| Method | Contract and result codes |
| --- | --- |
| `questStartHook(questId, step = 1)` | `0`: active instance created or retained. Explicitly starting a completed/failed quest creates a new instance. |
| `questHandoverHook(questId, operationId, item, count, nextStep)` | `0`: handover receipt confirmed or replayed; `-1`: refused before withdrawal. Saves inventory before committing the receipt and step together. |
| `questCompleteHook(questId, credits = 0, item = 0, count = 0)` | `0`: completion/reward confirmed or replayed; `1`: reward refused before delivery. A known inventory refusal leaves the quest active. |
| `questStatusExpr(questId, receiver = 'dialogObject')` | Trusted Lua expression reading module/player-scoped status, defaulting to `none`. |
| `questStepExpr(questId, receiver = 'dialogObject')` | Trusted Lua expression reading the confirmed step, defaulting to `0`. |

Quest and operation identities must be nonempty strings of at most 255 UTF-8
bytes. A handover requires a positive native item ID/count and next step;
completion accepts either no item `(0, 0)` or a positive item/count pair.
Missing or conflicting legacy quest contracts are not silently migrated.

Mission rules remain explicit: check the required step, sector and other
objectives inside the relevant hook, not merely in a previously displayed
menu. For a one-time mission, prevent a stale acceptance callback from starting
a new instance after completion. The corrected inventory and delivery recipes
in [the examples guide](EXAMPLES.md) show these guards and their extra refusal
routes. A handover's operation ID must stay stable for the quest instance.

The handover and completion are separately journaled operations. If completion
is interrupted, the same handover receipt can lead back to the reward without
withdrawing more items. Uncertain native effects retain a reconciliation
barrier rather than automatically paying again. This does not make HSQLDB,
player files and world files one atomic transaction; restore them coherently.

### `.dailyRewardHook(actionId, credits, seconds = 86400)`

Returns a hook definition for a journaled credit reward scoped to this project's
module and the current player. `actionId` is a nonempty validated identity;
`credits` is a nonnegative safe integer, and `seconds` is an integer from 1 to
2147483647. Validation occurs before enabling the generated runtime.

Map result `0` to a saved reward (including an inert committed replay), and `1`
to an active cooldown or a credit-limit refusal. Other failures throw; they must
not be displayed as successful payments. Each hook attachment binds a stable
intent for its conversation. A new conversation supplies a new intent, but the
player/module cooldown still prevents an early reward. This is a rolling duration,
not a UTC or local calendar-day reset.

The native player checkpoint is saved before the HSQLDB receipt and cooldown
commit together. The shared player effect lock serializes this reward with other
journaled effects. Ambiguous native changes retain a reconciliation barrier;
do not remove it or blindly retry payment. Restore coherent complete-world saves,
not a newer HSQLDB paired with older player files. The native fixture qualification
is separate from the unit coverage and documentation-generation checks.

### `.enablePaidActivations()`

Include the editor's shared payment journal, confirmation protocol and block
adapter in `emitInit()`. `NodeBuilder.paidActivateBlock()` enables this
automatically after validating its arguments; ordinary callers need not call
it separately. Combining paid actions and quests emits the journal only once.

### `.emitInit()`

Return Lua initialization with world validation, installed JDBC driver, identity
and project-schema preflight, declared tables, and operation-scoped
`_dbExec`, `_dbGet`, `_dbUpsert`, `_dbIncrement` helpers. Existing unclassified
legacy tables stop initialization instead of being silently reassigned.
Pass the instance as `db`; the emitter includes initialization once:

```ts
new DialogBuilder({ name: 'my_npc', db });
```

### `.exprGet(table, col, keyExpr, defaultExpr?)`

Return a Lua scalar expression with bound player key. Table and column must be
declared. The default is `nil`; another default expression is evaluated lazily,
only for SQL NULL or a missing row. Stored false, zero and empty strings survive.
Key/value/default expressions are trusted caller Lua, not escaped user input.

```ts
const status = db.exprGet('mission_state', 'status', db.playerKey(), '"none"');
```

### `.linesSet(table, col, valExpr, keyExpr)`

Return Lua lines for an HSQLDB MERGE of one value, preserving other columns in
an existing row. SQL identifiers are validated; runtime values are JDBC-bound.

```ts
const lines = db.linesSet('mission_state', 'status', '"active"', db.playerKey());
```

### `.linesIncrement(table, col, keyExpr, amount?)`

Return Lua lines for one atomic SQL increment; the default delta is 1. The delta
must be a finite safe integer. Column range/type constraints still apply: this
is not a general arbitrary-precision balance or game-payment API.

```ts
const lines = db.linesIncrement('mission_state', 'visits', db.playerKey());
```

### `.bodyCheckAndSet(table, col, successValue, keyExpr)`

Return a compatibility hook body that reads, then sets an encoded plain-text
value if needed. Both an already-matching row and a newly written row return 0.
This is not an atomic claim and cannot make rewards exactly-once. Repeated calls
can still run downstream rewards again.

### Removed SQLite provider

The legacy `SqliteState` export only throws `SQLITE_PROVIDER_REMOVED` with an
actionable migration message. `SqliteStateOptions` is removed. No SQLite driver
is loaded and no SQLite file is opened, renamed or converted. Explicit data
reconciliation is required before transferring old data to HSQLDB.
World-directory placement does not certify hot backups; qualify backup and
restore separately from the synthetic-world shutdown/reopen tests.

---

## DialogObject interface

Full TypeScript interface for `dialogObject` — the parameter passed by StarMade to every NPC hook.

Source: `org.schema.game.common.data.player.dialog.AICreatureDialogAI`

```ts
import type { DialogObject } from 'starmade-npccreator';
```

### NPC identity

| Method | Returns | Description |
|---|---|---|
| `getConverationParterName()` | `string` | NPC display name |
| `getConverationPartnerAffinity()` | `string` | NPC affinity string |
| `getConverationPartnerFactionName()` | `string` | NPC faction name |
| `getConverationPartnerOwnerName()` | `string` | NPC owner/commander name |
| `getOwnName()` | `string` | Conversation partner / NPC name, not player identity |
| `getScriptName()` | `string` | Lua script filename |

### Conversation state

| Method | Returns | Description |
|---|---|---|
| `setConversationState(name)` | `number` | Jump to named state. `0` = ok, `-1` = not found |
| `getConversationState()` | `string` | Current `entryMarking` state |

### Crew

| Method | Returns | Description |
|---|---|---|
| `isConverationPartnerInTeam()` | `boolean` | NPC already in player's crew? |
| `hireConverationPartner()` | `number` | Hire: `0` / `-2` crew full / `-3` faction mismatch |
| `unhireConverationPartner()` | `number` | Dismiss: `0` / `-1` not in crew |
| `spawnCrew(price)` | `number` | Spawn: `0` / `-1` credits / `-2` crew full |

### Items

| Method | Returns | Description |
|---|---|---|
| `giveLaserWeapon(price)` | `number` | Give laser pistol |
| `giveSniperRifle(price)` | `number` | Give sniper rifle |
| `giveRocketLauncher(price)` | `number` | Give rocket launcher |
| `giveHelmet(price)` | `number` | Give space helmet |
| `giveHealingBeam(price)` | `number` | Give healing beam |
| `givePowerSupplyBeam(price)` | `number` | Give power supply beam |
| `giveMarkerBeam(price)` | `number` | Give marker beam |
| `giveTransporterMarkerBeam(price)` | `number` | Give transporter beacon |
| `giveGrappleBeam(price)` | `number` | Give grapple beam |
| `giveTorchBeam(price)` | `number` | Give torch |
| `giveBuildProhibiter(price)` | `number` | Give build prohibiter |
| `giveFlashLight(price)` | `number` | Give flashlight |
| `giveType(typeId, count)` | `number` | Give any block type by ID |
| `giveMetaItem(metaType, subType, cost)` | `number` | Give meta item |

All give/sell methods: `0` = success, `-1` = no credits, `-2` = inventory full, `-3` = refuses.

### World

| Method | Returns | Description |
|---|---|---|
| `activateBlock(x, y, z, state)` | `number` | Set block switch state |
| `activateBlockSwitch(x, y, z)` | `number` | Toggle block switch |
| `moveTo(x, y, z)` | `number` | Move NPC to position |
| `destroyShip(uid)` | `number` | Destroy ship: `1` = done, `-1` = not found |
| `giveGravity(enabled)` | `number` | Toggle gravity: `0` / `1` already set / `-1` failed |
| `isAtBlock(x, y, z)` | `boolean` | Is player at position? |
| `callTutorial(name)` | `number` | Legacy no-op on 0.304.7; built-in export blocked |

### Player entity

Accessed via `dialogObject:getEntity()`.

| Method | Returns | Description |
|---|---|---|
| `getCredits()` | `number` | Current credits |
| `setCredits(n)` | `void` | Set credits |
| `getHealth()` | `number` | Current HP |
| `getMaxHealth()` | `number` | Max HP |
| `getFactionId()` | `number` | Faction ID |
| `getCurrentSectorId()` | `number` | Current sector ID |
| `isCreativeModeEnabled()` | `boolean` | Creative mode active? |
| `getInventory()` | `InventoryProxy` | Inventory access |

### Format

| Method | Returns | Description |
|---|---|---|
| `format(text, ...args)` | `string` | Format dialog text with `%s` substitutions |

## Shared observations and variable scopes — development branch

This candidate is implementation work awaiting the **whole L07 qualification
campaign**. The previous persistent-state coverage/native reports describe
their frozen source revision, not these changes. Tests and negative controls
are prepared alongside the implementation; no current 100% claim is made.

`DialogueDisplay` declares `read`, `transform`, `target`, `text` and `duration`.
Its reader node must say `Reading value...`, have duration zero, no choices and
exactly result 0 targeting an unhooked node with matching text/duration. That
node is either terminal or has one `Continue` choice. No timer-driven successor
is inferred. Each `create()` owns a separate native message array. Reads run
again on entry and fail before changing the message if the observation is
unavailable, malformed or would produce an empty display.

`DialogueValueRead` includes the fifteen persistent reads, six closed native
player properties, conversation state and the L13 `block-active` boolean read.
The latter requires literal int32 `x`, `y`, `z` coordinates and reads a loaded
activatable block on the current AI NPC's attached structure. Missing NPC/body,
structure, buffer or block, and nonactivatable blocks raise; absence does not
mean inactive. It does not require HSQLDB and does not confirm a queued request.
For example, `{kind:'observed',read:{kind:'block-active',x:1,y:2,z:3},operator:'==',value:true}`
waits for an actual observation; boolean comparisons permit only `==` and `~=`.
Blockly exposes `npc_cond_block_active`, including exact canonical Lua import;
structured displays may use the same read with the identity transform.
This is an instantaneous coordinate-based read, not a pinned block identity or
durable activation receipt. Conversation state is **text**, not
a numeric ID. `identity` preserves an observation; `floor` requires numbers;
`ceil-seconds` only accepts remaining-cooldown milliseconds. The existing editor
cooldown display keeps its seconds unit. `%s`, percent escapes and native name
placeholders are rendered without evaluating authored source. Native numeric
observations, booleans and text have explicit type guards. `kind: 'observed'`
conditions share these native reads with type-correlated comparison values.
Persistent conditions retain their existing `kind: 'persistent'` contract.

`Hooks.display(display)` and `HsqlState.displayHook(display)` prepare the same
contract. The storage helper selects the read's dependencies without opening
JDBC. The bounded IR/CLI carries the display declaration and reports body spans
as `display.body.<index>`. Canonical Lua import verifies the entire function,
binding ownership and continuation graph. Editor import refuses observations,
transforms or durations that its fields cannot represent exactly. Explicit
legacy profiles keep old source distinct from newly authored typed displays.

The IR's optional `variables` array contains `{ name, scope: 'module', value }`
literal initial values. Values may be null, boolean, finite bounded number or
text. Declaration order is canonical; duplicate names, engine/compiler names,
underscore helper namespaces and executable expressions are refused. These are
module-scope initial values, **not per-player mutable SQL destinations**. Native
arguments referring to them are captured once when a dialogue is created.
Trusted custom source can still have effects; declarations do not make it a
sandbox or prove immutability after execution.

Lua import preserves the full scalar set, including nil, booleans and
scientific numeric notation. Assignment-shaped text inside long comments or
quoted text is not a declaration. A valid numeric module value may populate a
bound action's masked literal editor field, but the connected reference still
owns the native argument. Invalid numeric hints are never coerced into a count,
price or coordinate.

`DialogueRuntimeRead` declares a HSQLDB `table`, `column`, destination `variable`
and a scalar or explicit scoped-reference `defaultValue`. Table/column/player-key declarations are validated
before export. `Hooks.runtimeRead(read)` or `HsqlState.runtimeReadHook(read)`
produces an integer entry hook with exactly result 0. The destination belongs
to one conversation's `__npc_values` context. A read clears earlier initialization
before JDBC; a failed read cannot expose stale data. SQL NULL/absent rows use the
declared default. Initialized null and false remain different from an unread
destination, which raises `UNINITIALIZED_RUNTIME_VARIABLE`.

`Hooks.boundAction(action, bindings)` and IR node `bindings` declare explicit
`{ property, variable }` references. Supported properties are free-grant `count`,
equipment/crew/meta-item `cost`, and activation/toggle/movement `x/y/z`. The
action retains a valid literal template; only the declared parameters are
overridden. SQL references are resolved on each entry; ordinary arguments,
including operation identities, retain their once-per-create capture. Integer,
short, price and dynamic coordinate guards run before the native call, never
coercing null, false, text, fractions or out-of-range values into valid arguments.
The compiler rejects undeclared/ambiguous variables and incomplete outcomes.
Current editor sockets represent count, equipment/crew cost and coordinates;
meta-item dynamic costs have no matching editor socket and import is refused.

Predicate thresholds, coordinates and comparison values may instead be a
`DialogueVariableReference`: `{ kind: 'variable', scope: 'conversation' | 'module', name }`.
Each predicate observes the explicit owner at entry and checks the expected
number/text/boolean or integer domain without coercion. A conversation reference
must have a declared SQL destination; a module reference must have a literal
module declaration. There is no fallback from one scope to the other. Native
thresholds/coordinates and compatible memory/custom-table comparison sockets
round-trip as explicit variable references. Other editor shapes are refused
when their fields cannot preserve the semantic contract exactly.

Conditional greetings now use this same typed predicate compiler at entry.
The visual conditional root preserves separate THEN/ELSE greeting texts,
durations (including zero), choices and branch-local menu back-links.
Hooks.conditionalGreeting(condition, name?) creates the equivalent owned
presentation for a fluent root: attach both result 0 and result -1 to distinct,
plain unhooked greeting nodes. Canonical root predicates carry this presentation
automatically. Lua import checks the complete owned body and signature; it
refuses competing root choices, missing routes, shared/recursive greeting
targets and branch effects or metadata without an exact editor representation.
Raw custom expressions retain the explicit opaque exporter path and are not
converted into typed predicates. This is immediate entry routing, not a
polling lifecycle, scheduler or per-player completion receipt.
Compiler-owned predicate annotations map to the condition declaration, not to
an executable body statement. Condition body spans start with the actual routing
code and retain their physical Lua positions, including for owned root profiles.

The core performs no JDBC, native effects or browser access while compiling.
Exact owned function bodies, formal parameters and argument bindings are required
for source import; comments alone certify nothing. Dynamic persistent mutations
and read defaults are implemented in the candidate and await the grouped campaign.
No publication, deployment, world-save atomicity,
automatic retry or completed L07 is implied.

Persistent mutation identities (keys, tables, columns, NPC/shop/action IDs and
block types) stay literal. Only mutable scalar values, amounts, quantities and
millisecond durations may reference a declared owner. Each value is observed
once at hook entry and checked against its scalar, boolean, finite-number or
integer domain before writing. Dynamic increments compare the exact expected
value with a typed SQL readback inside the transaction; coercion or overflow
raises and rolls back rather than returning success. A reference never changes
player ownership, adds a journal or permits retry after an ambiguous error.

Typed numeric/text memory, world and custom-table defaults are eagerly observed
before the storage read, including when a stored value exists. Invalid defaults
raise; they do not hide corrupt storage. SQL destination reads clear an earlier
initialization before evaluating a default or calling JDBC, so a failing read
cannot expose stale data. A self-referencing SQL default consequently raises
uninitialized-value error rather than reusing its previous slot. Module initial
values remain literal, not reference graphs. Existing DEFAULT_VAR sockets on
memory/custom-table predicates round-trip; SQL destination/default and display
forms without a matching editor socket refuse import without rewriting source.

### Shared communication and inventory — development candidate

`set-conversation-state` owns literal `state` and routes both `0` (set) and `-1`
(partner is not an AIPlayer). Conversation state is player/NPC scoped, not an
HSQLDB quest receipt or a guaranteed world save. `hud-message` owns literal
`text` and `messageType: 'simple' | 'info' | 'warn' | 'error'`; it preserves native
format placeholders and receiverPlayerId. Its `0` only acknowledges processing:
no player means no send, and network delivery is not confirmed. API helpers and
fresh editor actions use the same bodies. Legacy state exports without a failure
edge keep an explicit profile rather than acquiring invented behavior on import.

The `inventory` predicate owns positive-short `typeId` and positive-int `count`,
reads the selected player's native aggregate and raises on unavailable/corrupt
observations. It is not a reservation. The editor currently represents the
parent check, not an arbitrary nested inventory expression. `withdraw-blocks`
and `Hooks.withdrawBlocks(typeId, count)` perform standalone native withdrawal,
return `-1` before mutation for absent player/inventory or insufficient quantity,
and return `0` only after exact quantity readback and notification. A readback or
notification failure may follow a native mutation: no rollback, save confirmation,
journal or automatic retry is claimed. Quest handover remains a separate journaled
action. These candidate integrations and their prepared two-player/native
counter-tests have not yet passed the grouped L07 qualification campaign.

### Structured campaign data — L11 qualified

The public `CAMPAIGN_PROFILE` is `structured-quest/v1`, distinct from
`legacy-quest-key/v1`. `decodeCampaignDefinition` admits complete bounded data
only: initial stage, prerequisites, typed objectives, explicit transitions,
reward ownership, repeatability and cooldown. `validateCampaignStructure`
checks stage/reference reachability, required outcomes and receipt-safe effect
paths. It does not analyze termination of arbitrary Lua or shop/menu choices.

`indexProjectCampaigns(project)` checks the definition against central project
stages, NPC definitions and owner namespaces. It returns diagnostics and an
all-or-nothing resolved map; invalid drafts remain preserved in the project.
Different dialogue modules may share one campaign owner in the same persistent
project; cross-project references are refused. Stable stage IDs determine
progression, not numeric array positions. Semantic descriptors ignore display
labels and ordering of set-like collections; changed rules or storage identity
must not silently reinterpret existing occurrences or receipts.

`projectCampaignDependencies(project, npcRef)` produces a versioned dependency
manifest with NPC/dialogue references, resolved campaign descriptors, transitive
resources, version-pinned modules and extension-event assumptions. Other NPCs
must be included or explicitly provided by a later exporter. Module entries
currently mark execution `unavailable`; a manifest is neither a deployment
package nor a successful activation receipt. Whole-project validation remains
mandatory in addition to this campaign inspection.

`planCampaignTransition(campaign, request)` is a pure planner over a previously
admitted resolved campaign, executor-owned observations and admitted receipt
history for one world/player/address. It returns `refused`, `replay` or `apply`.
An apply plan carries the expected state, next state, receipt identity and
withdrawal/credit/item/reputation effects. It performs no SQL, game save, random
allocation, clock read or mutation. Observed inventory/credits/position/quest
guards are checked at planning time; extension-event objectives refuse with
`extension-required`. Capacity admission is executor-owned, not a native
geometry guarantee.

The executor must durably bind an invocation to its occurrence, distinguish a
fresh `decisionId` from a retry within that invocation, serialize/CAS the
expected state, journal effects and handle native save/reconciliation before
acknowledging a receipt. Old invocation replays never rebind to a later
occurrence; reward/delivery claims use occurrence + stable operation rather
than NPC identity. These executor responsibilities are **not implemented or
qualified by the pure planner**.

The development compiler now accepts a closed `DialogueIR.campaigns` bundle
(`DialogueCampaignBundle`, version 1): the owning NPC definition and complete
central declarations, each with stable quest reference, owner scope, stage IDs
and admitted rules. An IR action is `{ kind: 'campaign-transition', questId,
transitionId }`; its project entry uses `questRef` and `transitionRef` instead.
Blocks must not copy objectives/rewards or choose storage addresses independently.
The `campaigns` HSQLDB feature is required. `projectDialogueIR` includes transitive
prerequisites/status objectives and preserves the central owner module even when
the exported NPC dialogue has a different module. A standalone `projectFromDialogue`
call refuses a campaign bundle with `PROJECT_CAMPAIGN_CONTEXT_REQUIRED`, before
identity allocation: a single dialogue cannot reconstruct missing NPC dependencies.
The development context-aware form is
`projectFromDialogue(ir, targets, allocate, identity, completeProject)`. It returns
the complete project with only the explicitly selected dialogue replaced. The
identity's project/NPC/dialogue/namespace and exact target profile must agree with
the admitted context. Central bundle rules/storage addresses must match existing
definitions; context remains authority even when imported labels differ. Existing
central definitions, unrelated NPCs, translated text, preserved originals and
owner namespaces survive edits, including removal of the last transition.
Incoming IR text updates the project's current `dialogueLocale`; other locale
values are preserved, not implicitly translated or overwritten.
Shared text IDs remain shared only for identical content; conflicting aliases or
changes to another dialogue's shared text fail explicitly. New allocator collisions
are not deduplicated. Stale legacy key/profile/namespace maps fail rather than
silently retarget an action. Input, context, targets and identity maps are snapshotted
before allocator callbacks. This remains distinct from arbitrary-Lua import.

`projectCampaignBundle(project, dialogueId, questRefs)` snapshots and validates the
complete project, resolves an explicitly selected NPC and exports a deterministic
transitive closure of central prerequisites and quest-status objectives. Duplicate
references are harmless; missing/legacy references and invalid context throw before
returning a partial bundle. The returned declarations do not alias project data.
The development `npc_campaign_transition` Blockly block stores only `QUEST_REF`
and `TRANSITION_REF`, with committed/replay `0` and pre-effect refusal `1` sockets.
Both outcomes are mandatory, including direct native lowering. Workspace compilation
accepts `{ project, dialogueId }` as its third context argument; active references
without that complete authority fail with `WORKSPACE_CAMPAIGN_CONTEXT_REQUIRED`.
Disabled/detached incomplete references remain saved drafts, never active declarations.
Context-aware workspace capture retains central authority, other NPCs/locales and
recoverable sources. Verified saved views reopen through the existing project editor
with stable identities, IndexedDB save/reload and undo/redo. Reference fields are
not translated with interface labels or tooltips. The inspector offers searchable
actor-bound quest/transition pairs and retains missing references. Pair edits use
one real Blockly event group with exact rollback after validator normalization or
exception; they never alter central rules. New inspector-command attachments are
disabled drafts until explicit reference selection and activation. Workspace
capture retains the business project's declared target profile, not host defaults.
A route to a disabled first action remains an inactive draft without changing
the actual choice block or inventing a destination. Explicit activation restores
the route. Dialogue selection saves any regenerated presentation/provenance via
the existing session/store guards.
Lua/parser campaign projection without a saved view and
central arbitrary-Lua import remain unavailable; no simplified editable graph is
manufactured from an unsupported helper.
Same-project JSON editing protects central owner addresses, storage keys and
legacy/structured profile changes independently of dialogue namespace guards;
editing a label is not progression migration authority.

The development central quest inspector exposes all closed stage/prerequisite/
objective/reward/transition fields independently of Blockly view availability.
Its field/add/remove commands operate on a bounded caller-owned project snapshot;
only admitted descriptor paths are editable. New components receive new IDs,
while existing IDs/profile/storage key/namespace remain locked. Removal does not
silently repair incoming references or migrate persisted quest state. The typed
navigation index qualifies nested objective/reward/transition identities by their
owning quest and exposes explicit action/actor/stage/reward dependencies.

The UI stages these edits in its existing project JSON draft and requires explicit
application to the selected dialogue. It rejects stale controls, malformed/foreign
drafts, uncaptured workspace changes and rebasing over a newer business snapshot.
Invalid semantic drafts remain inspectable with complete-project diagnostics,
never executable fallbacks. Unsupported/future rule shapes stay available for
JSON repair without running imported code. All inspector chrome and enum labels
are translated in the six interface locales; stable business IDs are unchanged.
This UI is not a public runtime/store mutation API or an implicit rule migration.

`appendProjectNpc(project, { name, dialogueName, text, scope }, allocate)` returns
`{ project, npcId, dialogueId, namespaceId }`. The explicit scope must be valid and
unused; it appends an NPC definition and storage-free greeting in the current
dialogue locale. `appendProjectQuest(project, { name, namespaceRef, storageKey,
npcRef }, allocate)` returns `{ project, questId }`. Owner/NPC references must be
unambiguous, the NPC must own a dialogue in the same persistent project, and the
storage address must be unused across namespace aliases. The initial quest has
one stage, no effects and explicit start/complete transitions. Both commands
snapshot bounded source/options before callbacks, reject fresh-ID collisions
including retired migration/nested IDs, and preserve existing identities,
collections, caches and recovery receipts. They do not deploy entities, read/reset
world state, execute generated source or certify unrelated semantic drafts.

The creation UI stores typed inputs under `presentation.navigation.creation`
in the existing protected JSON draft. Creation explicitly applies the complete
draft to the selected dialogue and clears only the submitted form. No automatic
NPC selection occurs. Undo/Redo describe applied project snapshots, not a separate
unapplied-keystroke history. Future/malformed creation metadata is retained for
JSON repair instead of normalized away. All creation/reference chrome has six
interface translations; business IDs and authored labels remain unchanged.

The owned Lua adapter captures occurrence attachment at `create` and keeps the
session in a Lua closure, never in Java hook argument arrays. Its versioned campaign
definitions, states and invocations share the existing effect journal/player lock.
Exact withdrawal/grant/credit readback and required native checkpoints precede
the SQL-only state CAS/receipt commit. A confirmed unchanged refusal returns `1`;
committed/replayed transitions return `0`; ambiguous partial effects stop for
reconciliation. Reputation uses the existing `npc_reputation` store keyed by the
stable NPC definition, without renaming legacy records. Rule changes require an
explicit later migration; SQL/player/world saves are not a distributed atomic
transaction, and restoration must be coherent for the whole world.

The existing `DialogueSimulator` uses the same pure planner, fake world and global
player journal; its save observations are not native certification. Targeted
installed-library recipes cover two-player construction, handoff, result guards,
replay, partial notification failure and coherent HSQLDB/player-file reopening
within a process. No complete crash/process/live-world qualification is implied.
Extension objectives and native stage cycles without a qualified fresh-decision
token remain blocked. Ordinary dialogue/menu cycles are unchanged.
An at-block objective observes the NPC, not the player. The runtime refuses an
absent/non-creature/non-structure context before invoking `isAtBlock`, whose
native invalid-context fallback must never confirm an objective. The independent
missing-NPC guard/mutation case passes; complete valid-position qualification
remains open.
Cacheless campaign views reconstruct compiler-owned source with an independently
validated complete project and an explicit dialogue selection. This context reaches
the full Lua fidelity audit: helpers, session actor, callback body, formal arguments
and create-time closure bindings are checked, not admitted by function name alone.
Standalone source receipts do not carry that authority and remain blocked/recoverable.
The final rooted IR bijection and ordinary recapture must preserve business IDs,
shared terminals/texts, owner addresses and unrelated NPCs before editing is enabled.
The complete project is snapshotted before caller-owned ID allocation can run.

A root campaign action uses the existing `npc_campaign_transition` block with explicit
`extraState.campaignRoot: true`, no previous statement connection, root text/duration,
locked scope and direct `CHOICES`, in addition to its exact result sockets. A detached
ordinary transition is not inferred to be a root. Multiple active roots, a nested
root flag, a disabled sole root, malformed mode metadata and connected conversion
are refused. Existing unrepresentable forms, including implicit non-root menus without
their typed marker, remain diagnosed rather than simplified. No 101st block type,
fabricated greeting, helper stripping or copied central rule definition is added.

The UI unsaved-work predicate also compares the current editable workspace against
its admitted presentation cache: asynchronous Blockly events cannot make an uncaptured
edit look durably saved. This is not a claim of crash-safe in-memory draft storage.
### Dependency-aware script exports — working L11 boundary

`compileProjectDialogue(project, dialogueId, locale?)` now returns
`dependencyInspection: 'declared-only'` and `dependencies` alongside its ordinary
Lua/maps/diagnostics. If projection is refused, dependencies are null. Non-local
NPC/module/resource/event requirements are also appended as one
`-- NPCC_PROJECT_DEPENDENCIES_V1` JSON line comment after executable Lua. Neither
source map shifts. The comment is informational: it is not authority to admit an
import, reconstruct missing NPCs, or certify arbitrary custom Lua dependencies.

`compileProjectPackage(project, dialogueId, locale?)` snapshots the entire bounded
business document, resolves the selected NPC's transitive declared closure, and
compiles every dialogue of every required NPC using the same locale. The result is
`{ package, dependencies, diagnostics }`. Any required script failure, unavailable
module or extension-event assumption returns a null package, never partial scripts.
Malformed/over-budget shape throws `ProjectError`; semantic drafts return blocking
diagnostics. No supplied source is evaluated and no external resource is read.

The export-only `npc-native-package` version-one JSON contains `projectRef`,
`selectedDialogueRef`, `locale`, requested `targets`, declared `dependencies`,
`resourcePolicy: 'external-not-included'`, `dependencyInspection: 'declared-only'`
and sorted `scripts`. Each script contains `dialogueRef`, `npcRef`, `path`, native
`lua`, `sourceMap` and `declarationSourceMap`. Paths encode ASCII dialogue IDs using
lowercase base32: they remain injective after case folding and below 255 filename
bytes for admitted IDs. Labels do not name files. Required resources remain
external requirements; bytes, private originals, workspace/history metadata and
Java sources/libraries/classes are not included.

The public CLI `project-pack` emits that JSON to stdout or an exclusively created
`--out` file. It compiles the whole closure before writing; existing outputs remain
untouched. `--dialogue` is mandatory; `--json` is not a package flag. Browser package
export rejects unapplied JSON, uncaptured Blockly changes and legacy compilation,
and displays the exact dependency manifest of its last compile attempt.

`project-plan` emits a version-one `npc-deployment-plan` JSON report for that
same closure. It accepts a prior **project** with the same project ID and
selected dialogue. Both projects must compile. At most one input may use
standard input (`-`). The compiler and SQL options apply to both sides.
Without a locale override each snapshot uses its own default. Without a
baseline the report lists the whole closure as added and requires
`CHECK_EXISTING_WORLD`.

The `previous` and `current` snapshots include requested targets, locale,
profile, package byte length and SHA-256. The package digest covers UTF-8
two-space JSON and a final LF. Per-script hashes cover the exact embedded Lua
string without a CLI newline and the compact JSON pair of node and declaration
maps. Each script includes its persistence namespace and declaration digest
when present. The additional `storage.contractsSha256` hashes resolved node
IDs, objective keys, actions, bindings, conditions, waits, display reads,
runtime reads and variable initializers. A change to a journal operation ID
or reward amount triggers `REVIEW_PERSISTENCE` even with the same SQL schema.
This conservative signal also covers action changes and node reordering.
Localized node text, choice labels and display templates stay outside this
digest. Campaign descriptors, service definitions and parameters are
hashed. Declared resource references include size, privacy flag and expected
digest. No resources are opened. The report omits raw code and private paths.

`changes` groups script IDs into added, removed, changed and unchanged.
`requirements` flags engine, ABI, SQL schema, persistence, campaign, service,
external resource and script reviews independently. A declaration-only change
may require review even when no Lua changed. A serialization-order change can
also prompt a conservative review. No list, including an empty one, certifies
compatibility with deployed files, hidden custom effects or actual world data.
See [offline comparison and rollback](OFFLINE_DISTRIBUTION.md#review-a-project-update).

This script collection is not `npc-project-backup`, an extraction/import format,
an L15 distribution archive, a connector transaction or a deployment receipt.
Targets remain requested metadata. The separate native campaign corpus covers
all three repeatability policies and complete/fail/abandon outcomes, exact
controlled-clock cooldown thresholds, per-player quest prerequisites/status,
aggregate delivery plus held-item/credit thresholds and stable label changes.
Four true thread-contention boundaries and thirteen abrupt JVM exit points are
followed by independent-process HSQLDB/native-player-file recovery. Assertions
check complete occurrence/status/stage/revision/closure and reputation after
replay, not merely a successful callback result. Ambiguous operations remain
behind durable reconciliation locks, while another player progresses independently.
These are explicit fixture boundaries: controlled clocks are not native timing,
and no emitted-Lua/private-engine branch percentage is inferred from template
coverage. The newer position/admission/navigation receipt closes L11's
development/native-representative boundary, including installed creature-position
guards. Live movement/gameplay and L12–L16 remain open. See the separate native
matrix receipt in `docs/SHARED_CORE_QUALIFICATION.md`.

### Verified block catalogs — L12 worktree

`parseBlockCatalog(blockConfig, blockTypes)` joins `BlockConfig.xml` symbolic
`Block type` keys and decoded names to `BlockTypes.properties` numeric IDs. XML
does not contain those numeric IDs. The bounded streaming parser rejects DTDs,
malformed documents, duplicate block keys/properties/IDs, missing mappings,
invalid flags and IDs outside the native positive-short range. Java-properties
comments, separators, escapes and continuations are supported. Each source is
limited to 16 MiB, each catalog to 10,000 mappings, XML depth to 64 and tags to
500,000. No original XML/property contents or assets are retained.

Items contain `key`, `typeId`, `name`, `status` and `inShop`. `status` is `present`
only when a block definition explicitly has `Deprecated=false`; `deprecated`
and `removed` are distinct, while a missing deprecated flag is `unknown`.
Removed mappings retain their numeric ID but have null name/shop data. An absent
shop flag stays null, never a guessed `true`. Names do not replace IDs.

`importProjectBlockCatalog(project, { build, blockConfig, blockTypes },
{ id, resourceId, name, path }, digest?)` returns a detached new `project`, a
base64 `entry`, `targetMatchesProject` and a `fingerprint`. Import appends a
`starmade-blocks/v1` catalog plus a **private** resource containing derived
metadata. It never updates another catalog, changes the project's engine target,
or modifies the caller's project. IDs/paths and all project resource budgets must
remain valid. Both inputs and options are captured before any asynchronous
digest callback; the default digest is WebCrypto SHA-256. The optional digest
port is trusted infrastructure, not an untrusted plugin.

The `fingerprint` is `{ build, blockConfigSha256, blockTypesSha256,
catalogSha256 }`. `build` is the complete version/build string, not an implicit
base-version match. Configuration changes at the same build change the source
fingerprints; modifying derived IDs/availability changes `catalogSha256`.
Keep the fingerprint from a **separate trusted import of the targeted config**
independently of the project/catalog being inspected. This is the selection
authority, not the saved resource's declaration about itself.

`openProjectBlockCatalog(project, catalogId, resourceBytes, digest?)` checks
closed catalog data, declared resource size/SHA-256, version and provenance.
It returns `provenance`, `fingerprint`, `targetMatchesProject`, `search(query)`
and `requireItem(typeId, independentTargetFingerprint, shopOnly=false)`.
Search matches literal IDs, keys and normalized names; results and fingerprints
are caller-owned copies. Reopening proves saved-resource integrity only.
Never pass the inspected catalog's own `fingerprint` to establish authenticity.
`requireItem` compares the independent full fingerprint, including the derived
resource hash, before selecting a present item; `shopOnly=true` additionally
requires an explicit shop flag. Missing IDs, unknown/deprecated/removed items and
target mismatches throw `ProjectError`, with no fallback ID or version guessing.

Use `projectBackup(updatedProject, [...existingEntries, entry])` to retain catalog
bytes. As with other private resources, `validateProjectBundle(backup, true)`
requires an explicit private-resource decision. A raw project JSON contains
metadata, not those bytes; native script packages still exclude all resources.
No game configuration, texture or proprietary Java source is shipped by this API.

`npm run test:catalog:native` reads the authorized installed files and exact build
under `/srv/StarMade` without changing them or executing the engine. It verifies
all property IDs, trusted import, private backup reopening and stable input
hashes. This is a catalog-format receipt, not live gameplay or complete L12
acceptance. Complete reusable templates and dialogue localization remain open.

#### Private browser catalogue and resource-backed backups

The inspector's **Private item catalogue** panel accepts the two authorized
local files, an exact build string, fresh catalogue/resource IDs, a resource path
and a name. Both files are size-checked before reading (16 MiB each), decoded
strictly as UTF-8 and admitted by the same parser/API as the installed-config
recipe. No configuration source, texture, Java source or executable game asset
is retained in browser persistence, exported to Lua or packaged with the program.
The selected File objects exist only in the local page; derived private resource
bytes contain names, literal numeric IDs, availability and provenance.

Import retains the project's existing engine target unless the author explicitly
checks **set this project's engine build to the imported target**. A mismatch is
visible and disables ID selection. Search accepts names, keys and exact numeric
IDs, shows all availability states, and renders at most 100 matches with the
complete match count. Removed/deprecated/unknown entries cannot be selected;
the optional shop filter also requires `inShop === true`. A verified selection
populates a read-only numeric value for the author to copy; it does not silently
rewrite a service rule, stock, native script or game-world state.

`createProjectResources(indexedDB, digest?)` is the browser's private data store,
not a deployment API. Its separate `starmade-npc-resources-v1` database leaves
existing project/navigation/checkpoint and legacy-recovery records unchanged.
Resource bodies are keyed by SHA-256 and checked against the entire admitted
project before storing and again when reading. Closed versioned records retain
their private classification. Same-hash aliases with contradictory private flags
are refused before any write; a document cannot downgrade a locally private hash.
All resource/target puts commit in one strict transaction. Failed/blocked/future
storage and request/transaction failures are refusals, not save acknowledgements.
Content may remain after a cancelled project apply; no garbage collection or
destructive data cleanup is implicit in this workflow.

Only a successful independent source-config import stores a trusted full target
fingerprint. Backup import stores verified bytes but **never** creates that
receipt. An imported catalogue can be searched on another browser without trust,
but selecting an ID requires reimporting the authorized files there. Raw metadata,
matching self-declared source hashes or a valid saved-resource digest do not grant
authenticity. The catalogue API repeats the full target comparison at selection.

For a project with resources, **Export project backup** writes a validated
`npc-project-backup` envelope named `*.npc-backup.json`. Private resources require
explicit consent. The retained-original export route also requests consent for
resource-backup inputs, even if their admission failed or their own metadata
declared them public. Ordinary resource-free document export remains
`*.npc-project.json`. Native script packages still exclude all resource bytes.
Manual replacement checkpoints include resource bodies and refuse replacement
when bytes are unavailable or private-byte export consent is denied.

The existing file-import control accepts the envelope. Large resource envelopes
must have the `.npc-backup.json` suffix; their pre-read transport bound is
`PROJECT_BUNDLE_LIMITS.bytes`. All other files keep `PROJECT_LIMITS.bytes`.
The embedded document/resource size, canonical base64, complete entry count,
paths, closed metadata and actual SHA-256 checks remain unchanged. Private-byte
import consent is separate from project replacement. Missing/corrupt bytes and
stale async reads/hashes/storage refuse replacement and preserve original data.
The public browser `projectUI.export()` remains synchronous for resource-free
documents and returns a `Promise<boolean>` for resource-backed backups; await
either result when coordinating a workflow. A refusal returns `false`.

These controls preserve normal whole-project draft/undo/checkpoint/CAS guards.
If bytes commit but application is refused, the staged project JSON remains
recoverable; retry **Apply edited project JSON**, not the append-only import
command with already-used identities. Interface labels are complete in
English/French/German/Spanish/Russian/Japanese, independently of dialogue text
and script-export locale. This bounded browser functionality is not native
economy/template, two-player live-game or full L12 release qualification.

### Service bindings and revisions — L12 worktree

Bindings and revisions are data-only APIs. The worktree now integrates this
closed profile into project compilation and native packages through exclusive
service references. That bounded implementation is not complete L12 acceptance,
structured offer authoring, a live-game receipt or independent economy approval.

`createServiceModule({ id, name, version, service, bindings, keyScope })` creates
an `npc-service/action/v1` module. `version` is an explicit numeric `major.minor.patch`
string. The five service families bind existing shared actions: `recruitment` →
free `hire`; `merchant` → `stock-purchase`; `toll` → `paid-block-activation`;
`delivery` and `reward-claim` → central `campaign-transition` references. No
debit-plus-hire composition, buyback, fresh reward identity or new native result
code is invented. Scalar binding alone does not prove campaign purpose/ownership;
the project resolver checks the central rules separately.

`bindings` contains every field in the corresponding action's canonical
signature, and no extra fields. Each value is a string/number/boolean literal
or the closed object `{ parameter: 'inputName' }`. Input names are non-reserved
ASCII identifiers, at most 64 characters. Aliases may share an input only when
the canonical field types agree. Unknown fields, expressions, Lua, callbacks,
unsafe properties and prototype-bearing inputs are refused.

`bindServiceModule(module, instance)` requires an exact module ID/version pin,
literal instance inputs and unchanged explicit NPC/namespace references. It
returns `{ action, inputs, contract, npcRef, namespaceRef, operationIdentity }`.
`inputs` lists canonical type labels; the complete bound action is checked with
the existing decoder, including integer/UTF-8 limits and coupled cooldown rules.
Invalid amounts are not coerced. The result is caller-owned and performs no
effects, storage initialization or native-state inspection. Literal legality is
checked at binding; a parameterized declaration alone is not executable admission.
The operation identity remains `attachment-owned`, never an author-supplied UUID.
`describeServiceModule(module)` reads `{ service, keyScope, inputs, contract }`
without supplying fictional instance inputs or executing effects. Returned data
is detached from both the published module and registry. Attached literal inputs
are also validated across the complete project, including unused instances on
other NPCs; invalid input drafts remain serializable but diagnosed/non-executable.

Merchant `keyScope` must explicitly be `instance` or `namespace`; other services
require `none`. Both modes prefix nonempty shop/cooldown keys with a
length-delimited owner ID, including IDs/keys containing colons:
`service:<instance-id-length>:<instance-id>:` or
`namespace:<namespace-id-length>:<namespace-id>:`. Namespace sharing must be an
intentional author decision: instances sharing the same namespace reference
share those keys, while different namespace references cannot accidentally
share a project-global stock row merely through an identical shop literal.
The actual namespace still requires project resolution and the existing native
persistence checks. This option does not change stock/cooldown owner semantics,
set initial stock, or silently enable persistence features.

`diffServiceModules(oldModule, newModule)` returns `{ from, to, changes }`.
Each change contains a definition path plus before/after data; display names and
JSON key ordering are not semantic changes. Missing values use null in the diff,
while null action bindings are not admitted.

`publishServiceModuleRevision(project, oldModuleRef, revision)` appends the
revision under a fresh business ID and strictly increasing version. It returns
`{ project, diff }` and never overwrites the old module or updates its instances.
`migrateServiceModuleInstances(project, request)` accepts only
`{ fromModuleRef, toModuleRef, expectedDiff, instances }`. Each selected row is
`{ instanceRef, expected: { npcRef, namespaceRef, parameters }, parameters }`.
The caller must explicitly inspect/retain the diff and old state, then supply
complete new parameters; no executable/defaulting transform is supported.

Migration compares the exact semantic diff and expected instance state before
changing anything. Every selected binding must validate; duplicate, missing,
stale, already migrated or partially invalid batches throw without returning
a partial update. Other instances remain pinned. NPC/namespace IDs, labels,
central quests and world data are not rewritten. Only affected NPC dialogue view
caches are invalidated. These APIs neither copy/reconcile HSQLDB progression nor
activate generated scripts, and do not establish native service qualification.

A node attaches a service with the exclusive entry
`{ serviceInstanceRef: 'instance-id' }`. Additional action/condition/binding/Lua
fields are refused rather than overriding the pinned module. The instance must
belong to the selected dialogue's exact NPC and namespace. `resolveProjectServiceEntry`
projects an entry of an already shape-admitted project; ordinary entries remain
their existing read-only data. Resolved service entries are new canonical action
data. Delivery services must reference an authorized advance/complete transition
with an actual `deliver-items` objective. Reward services must reference an
authorized complete transition with a reward. Full campaign structure, stages,
scope project identity, persistence features, key limits, complete result routes
and paid-activation confirmation remain mandatory shared checks.

The dependency manifest marks only this implemented profile `native-action`;
unknown profiles stay `unavailable` and block packages. This describes compiler
support, not independent native/target certification. Compiled scripts retain
attachment-owned operation identities, not module-authored receipt UUIDs.
The authoring index links nodes to their central instances and resolved quest/
transition references. Checked Blockly reconstruction retains the same business
reference through unchanged action projection and dialogue-text edits. Changing
the action requires an explicit central revision/instance update, not a visual
override. Ordinary effects need a greeting/choice in the legacy visual form;
unsupported root effects/shared graph shapes are never flattened into editable
duplicates. Pending toll-confirmation choices carry their owning block identity.

Inactive services cannot yet be captured as disabled legacy Blockly drafts.
Such captures, missing roots and unrepresentable source throw a service refusal
before opaque replacement; the previous project, pin and reference remain
unchanged and can be reopened/reactivated. This is an explicit outstanding
authoring requirement, not a silently successful disabled-service save. Trade
conditions/stock setup and chosen-language dialogue localization are implemented
in the sections above/below; the full reusable-template/native acceptance matrix
remains open.
The browser's Lua export additionally refuses `AUTHORING_UNCAPTURED_WORKSPACE`
when an editable live view differs from its captured snapshot. It cannot export
the previous valid business script while implying a refused visual change was
applied. The lower-level controller compiler remains business-authoritative;
exact visual reversal restores browser export without changing the module/pin.

### Service editing, migration and project-history guards — L12 worktree

`assertServiceProjectUpdate(before, after, migrations = [])` checks admitted
whole-project snapshots before editing authority/history/storage. Existing service
module IDs, profiles, numeric versions and definitions are immutable; display-name
changes and JSON key reordering are not rule revisions. New revisions are appended.
Existing service instances are retained even after their nodes are detached: do
not delete/save/recreate their IDs for another NPC or namespace. Instance owner
IDs and the referenced namespace's actual persistent address are protected.
This does not delete, migrate, reconcile or restore saved engine progression.

Changing an old module/version pin requires an explicit `ServiceMigrationRequest`.
The guard recomputes its semantic diff, compares the old owner/inputs, validates
the batch with `migrateServiceModuleInstances`, and compares the exact resulting
candidate pins/inputs. A retained label may be renamed, but no selected migration
may be omitted or rewritten. A batch cannot migrate the same instance twice.
Other instances remain pinned; their explicit local inputs may be edited without
changing the module. New instances still require the ordinary typed admission and
campaign-owner/purpose/native-result checks.

The session `update(candidate, expectedGeneration, migrations)` port enforces
that guard; ordinary `replace` and same-identity browser JSON imports enforce it
too. Refusals precede checkpoints and workspace replacement. The browser's
`migrateServices(request, expectedDraftStamp)` route applies the reviewed batch,
including staged append-only revisions, after verifying the originating complete
draft. Stale controls cannot rebase a previously reviewed request onto new inputs.
This is a content edit, not activation or database migration.

Undo/redo and actual saved history use a separate, snapshot-bound path. A session
`authorizeSavedHistory(snapshot)` reads and validates the real stored checkpoint,
its revision, the originating generation and the particular admitted history
snapshot. It cannot authorize an invented JSON document. `prepareHistoryRestore`
receives the authorized/recorded source and its checked projection and validates
them **before** host workspace mutation. It returns a generation-bound commit.
Business rules, project identity and opaque units must be unchanged; existing
originals/migration receipts must remain an exact prefix. A verified projection
may append view provenance and regenerate presentation. This fixes the cacheless
history case without weakening original preservation or admitting arbitrary rule
replacement. `restoreHistory` handles an exact recorded snapshot directly.
Project history is not a rollback of a StarMade world or HSQLDB save.

Select a service module, instance or attached node in the explorer/inspector.
Published rules, NPC/namespace owners, pins and result/effect contracts are read-only.
Instance forms edit only the local name and typed literal inputs. Semantic-invalid
values remain in the complete draft with diagnostics, not executed/coerced Lua.
Only affected NPC view caches are invalidated. Revision forms retain text, including
malformed binding JSON, in `presentation.navigation.serviceRevisions`; publication
requires a fresh ID and increasing version and shows the complete semantic diff.
Applying that appended revision alone never migrates other NPCs.

Migration forms select a target, each instance and every new literal input
explicitly. Selections/inputs are inert recoverable metadata in
`presentation.navigation.serviceMigrations`, not a second business authority.
Review shows the exact diff, old state and new inputs. Editing selection/inputs
invalidates approval; reload retains text but requires fresh review. Successful
application consumes the pending migration selection only after admission.
The six-locale interface does not translate IDs, parameter names or authored
dialogue text. No form constructs a node lacking its required native result or
paid-confirmation branches. Disabled drafts and the remaining full
L12/native-template acceptance are still open.

### Initial service publication and attachment — L12 worktree

`appendProjectService(project, options)` appends one `ServiceModuleCreation` and
returns `{ project, moduleId }`. The caller supplies the fresh module ID, display
name, numeric semantic version, service family, closed bindings and key scope.
The initial module ID is reserved against all live and retired project identities.
Existing definitions, version pins and instances are unchanged. Use the separate
revision/migration commands to update an existing rule; this command is not an
in-place overwrite or a database operation.

`attachProjectService(project, options, allocate)` returns
`{ project, instanceId, nodeId, choiceId }`. Its closed options are:

| Field | Admission |
| --- | --- |
| `name`, `label`, `text` | Explicit instance label, menu choice text and service entry text |
| `moduleRef` | Existing versioned service module ID; pins are derived from that exact module |
| `dialogueRef`, `ownerNodeRef` | An enabled unhooked text menu in the explicitly chosen dialogue |
| `namespaceRef` | The dialogue's exact declared namespace, never a guessed persistent address |
| `parameters` | Every required typed literal input; no executable expressions or coercion |
| `results` | An authored string for every native integer result code, with no extra codes |
| `confirmationLabel` | Nonempty for tolls; exactly empty for every other family |
| `enablePersistence` | Explicit boolean consent to append required persistence features |

The project and options are detached before invoking `allocate`. Newly allocated
IDs cannot reuse an existing, opaque, migration-retired or text-key identity.
The real instance ID participates in final UTF-8 storage-key admission. Existing
owner text/choices, instances, table declarations and namespace addresses remain
unchanged. A non-root menu records its explicit `npc_say_menu` entry shape so that
the checked inverse does not introduce business metadata later. Only the chosen
dialogue's workspace cache is invalidated; no automatic NPC selection occurs.

Each result owns a fresh text leaf. A toll's pending result `2` owns an unhooked
confirmation leaf with exactly one explicit choice back to the same activation.
Results `0` and `1` may have different authored text. The optional
`ALREADY_ACTIVE` Blockly statement port represents result `1`; an old workspace
without it retains the existing result-0 fallback. This changes presentation,
not the journaled activation, cost, confirmation or recovery contract. Other
result guards remain exhaustive and native action outputs are unchanged.

Missing stock/purchase/cooldown, paid-activation or campaign persistence features
cause `SERVICE_ATTACHMENT_PERSISTENCE_CONSENT` unless consent is true. Consented
features are appended without initializing stock, buying items, claiming rewards,
moving progression or touching the engine. Delivery/reward attachments still need
the central campaign's real transition purpose and authorized actor. Complete
project admission and selected-dialogue compilation precede the returned result;
refusal never mutates the caller's project.

```ts
const published = appendProjectService(project, {
  id: 'crew_service', name: 'Recruitment', version: '1.0.0',
  service: 'recruitment', bindings: {}, keyScope: 'none',
});
const attached = attachProjectService(published.project, {
  name: 'Recruit crew', moduleRef: published.moduleId,
  dialogueRef: 'dialogue-captain', ownerNodeRef: 'menu-captain',
  namespaceRef: 'namespace-captain', parameters: {},
  label: 'Recruit', text: 'Recruitment result',
  results: { 0: 'Recruited', [-2]: 'Crew full', [-3]: 'Different faction' },
  confirmationLabel: '', enablePersistence: false,
}, allocate);
```

The example requires those existing admitted menu/dialogue/namespace IDs; the
command does not create a crew member or execute the script. Its native branches,
project round trip and data-only package are covered by the service-creation tests.

Open **Create project definitions** to publish or attach a service. Both forms
retain inert string drafts under `presentation.navigation.serviceCreation`.
Module bindings, literal parameters and result text maps use explicit JSON inputs;
they are not arbitrary Lua and do not execute. Reload preserves malformed input,
but not permission to apply a stale form. Future/unknown draft versions remain
available with a repair diagnostic. Publication/attachment uses the ordinary
complete-draft apply guard; a refused apply leaves the candidate available without
silently replacing the active controller. Successful apply consumes only the
submitted form. If application is declined or throws, the complete created
candidate stays staged and every input string is restored to its recoverable
metadata. Resume through the ordinary **Apply project draft** route, rather than
pressing **Create** again and requesting a second entity. Export/reconstruction
retains the form and applying the staged candidate preserves its allocated IDs.
Restoration uses the same originating-stamp guard and cannot overwrite a newer
draft. IDs, parameter names and authored dialogue text are not translated.

Checked projections canonicalize only persistence declarations admitted by the
existing decoder: feature/table ordering is immaterial, but different features,
table schemas and persistent scopes are not. Invalid, future or unresolved
declarations remain exact. This comparison never rewrites the source project.
Shared effectful result subgraphs that cannot preserve business identity through
Blockly remain read-only with `PROJECT_PROJECTION_SEMANTIC_MISMATCH`; creation does
not flatten, merge or silently retarget them. Disabled service capture and complete
native/economy template acceptance remain separate outstanding L12 requirements.

### Structured trade offers — L12 worktree

`attachProjectTradeOffer(project, options, allocate)` composes a merchant
attachment from the existing qualified actions. It returns the ordinary service
attachment receipt plus `entryNodeId`, nullable `conditionNodeId`/`stockNodeId`
and `offer`. The project and option data are snapshotted before caller allocation.
The function validates and compiles the resulting dialogue before returning a
caller-owned candidate; it does not install scripts or initialize world stock.

The options are closed, with every field explicit:

| Field | Contract |
| --- | --- |
| `service` | The complete `ProjectServiceAttachment` documented above, referencing a merchant module only; results are exactly `0` and `1` |
| `condition` | `null` or a typed L07 condition, including project variable/quest references; required storage features need explicit consent |
| `stock` | `{ mode: 'existing' }` or `{ mode: 'initialize-if-missing', count }`, with integer count `0..2147483647` |
| `refusal.conditionText` | Explicit terminal text for a false condition |
| `refusal.choice` | `null` or `{ label, nodeRef }` targeting an enabled node in the same dialogue; an explicit player choice, never an automatic retry |

The graph is menu choice → optional condition → optional initializer → purchase.
Conditions select `0` or `-1`. Stock initialization returns `0` only or raises an
error; it inserts an absent row without resetting an existing row, including
stock zero. Purchase result `0` means confirmed **or already committed**, not
necessarily a new delivery; `1` is an ordinary refusal without delivery. Storage
errors and ambiguous native effects raise rather than becoming a normal refusal.
No automatic refund/retry is inserted. The qualified operation journal retains
reconciliation/lock behavior after an ambiguous effect.

The precondition is observed before purchase and is **not atomically locked with
the purchase**. It cannot replace the operation's own balance, capacity, stock
and cooldown checks. Payment is native credits and delivery is the pinned item
type/count; item barter is not a supported alternative in this profile.

The initializer's exclusive central entry is
`{ serviceStockInstanceRef: 'instance-id', stockCount: 3 }`. It resolves the shop
and item from the current pin/inputs on each compilation. An explicit instance
input change or reviewed repin therefore updates both purchase and initializer,
while preserving the authored initial count. Blockly cannot overwrite either
derived action with a flattened copy. Changing a stock key or item **does not
migrate existing HSQLDB world rows**, nor does project undo reset a world.

`describeProjectTradeOffer(project, instanceId)` exposes current planned terms,
pin, credits/item, stock owner, cooldown, namespace, result meanings and explicit
non-atomic/no-auto-retry constraints. Stock is world/project-wide with the owner
prefix described above; cooldown remains player/project/module-scoped and also
uses the owner prefix. `declaredNpcGraph` contains all declared dialogues of the
owning NPC with their nodes/choices/referenced texts. Its interpretation is
`declared-npc-dialogues-not-offer-exclusive`: it is context, not a guessed
exclusive offer graph. The outer interpretation is `planned-offer-not-receipt`;
this description proves neither execution nor an effect on a player.

The six-language creation panel retains inert string inputs in
`presentation.navigation.tradeCreation`, version `1`. It previews the bound
terms, condition, stock preparation, refusals and result meanings. Item IDs/prices
must come from explicit module inputs; the preview invents neither. Refusal
targets are restricted to the selected dialogue, with unresolved selections
retained for correction. Malformed JSON, invalid counts, stale controls and
declined/rejected application retain the complete draft and any created candidate
without silently overwriting a newer form. Apply/undo/redo/reload use the ordinary
project authority and service guards, not world-state operations.

Executable examples and counter-tests are in `test/project-trade-offers.test.ts`
and `test/authoring-trade-creation.test.ts`. `test:trade:native` is mandatory in
the sequential qualification command and executes six isolated scenarios using
installed native hooks, LuaJ and file HSQLDB: last-unit competition/replay/cooldown,
existing-zero stock, false condition, post-effect ambiguity, initializer SQL
failure and same/different namespace reuse. Synthetic fixture item IDs are not
advertised as verified catalogue entries. The raised-failure probes invoke the
canonical Lua callbacks directly; Java error termination and deployed-world
lifecycle remain separate qualification requirements. Independent Sol review
accepts this bounded economic composition, not complete L12/G5 or release.
