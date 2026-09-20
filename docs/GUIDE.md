# Developer Guide — StarMade NPC Creator Library

> How to use the TypeScript `DialogBuilder` / `NodeBuilder` API to generate StarMade NPC Lua scripts programmatically.

---

## Table of contents

- [Installation and setup](#installation-and-setup)
- [Core concepts](#core-concepts)
- [Building a dialog tree](#building-a-dialog-tree)
- [Reactions and branching](#reactions-and-branching)
- [Custom hooks](#custom-hooks)
- [Persistent state with SqliteState](#persistent-state-with-sqlitestate)
- [Working with HOOK_RESULT codes](#working-with-hook_result-codes)
- [Emitting Lua](#emitting-lua)
- [Low-level API: DialogNode and ScriptDefinition](#low-level-api-dialognode-and-scriptdefinition)
- [Patterns and best practices](#patterns-and-best-practices)

---

## Installation and setup

```bash
npm install starmade-npccreator
```

The library is pure TypeScript with no runtime dependencies. It generates Lua strings — it does not execute Lua or connect to any game server.

For a source checkout, the development test toolchain requires Node
`^20.19.0 || >=22.12.0`; install it with `npm ci`. This is separate from the
dependency-free library's Node 20+ runtime contract. Before release qualification,
run `npm run test:security` as well as the coverage, browser, native and contract
gates. The audit includes development dependencies and requires registry access;
it does not inspect custom Lua or certify live game behavior.

### Lua import limits

The browser importer recognizes a subset of generated dialogue Lua; it is not a
general Lua interpreter or a lossless arbitrary-source converter. It never runs
imported Lua to discover its graph. Native qualification is a separate developer
test using locally installed game libraries, not a product dependency.

The importer rejects inputs above 2,097,152 UTF-16 code units, helper expansion
above 8,388,608 accumulated code units, or more than 50,000 processing lines.
Helper recursion is rejected; helper nesting is limited to 64 calls. Graphs are
limited to 10,000 node declarations, 10,000 materialized choices, and 128 levels
including the root. The choice limit also bounds duplication of shared subgraphs.
These are safety limits, not a throughput or browser responsiveness guarantee.

Duplicate declarations, duplicate reaction results, missing nodes or hook
functions, mismatched hook bindings and unresolved graph references are errors.
Straight-line declaration helpers preserve call order, scoped local identifiers,
short-string contents and positional arguments. Unsupported executable content
and complete editor recovery are not yet qualified; keep the original Lua file
and export a workspace backup before using import.

Recognized text entries require an explicit nonnegative safe-integer duration.
Literal brackets and empty text are preserved. Recognized stock reset operations
must contain matching insert/update bindings; malformed prices, item grants and
typed checks produce diagnostics instead of guessed values. These checks do not
qualify the underlying economy or persistence operations.

Imported custom hooks retain their body, formal parameters, per-attachment
arguments and supported success/failure paths. This is not a guarantee of
lossless conversion of arbitrary Lua control flow or all native result codes.

### Inventory and crew correction boundaries

Free block grants use native results `0 = given`, `-1 = inventory full`. Their
Blockly legacy credit socket remains visible to preserve saved work; a connected
credit branch blocks export until the author moves/removes it. Legacy Lua with
both `-1` and `-2` branches retains the old sockets for explicit migration.

Equipment sales, meta-item grants and crew spawning bind prices independently
from their shared hook definitions. Prices are integer credits in `0..2147483647`.
Block IDs/quantities and meta-item subtypes have explicit short/int bounds;
runtime checks reject invalid live arguments before calling the game. Meta-items
use the actual native enum. Valid numeric ranges do not prove catalog membership.

Hiring itself is free in the native profile. Nonzero API/Blockly hire prices,
hire price-variable sockets and nonzero API block-grant prices are export-blocked
pending qualified payment semantics; they are no longer ignored. Set zero only
when a free action is intended, not as a workaround for a required payment.

Imports preserve terminal item/crew result texts and durations. Unsupported
result codes or hooked/menu continuations are rejected instead of silently
flattened; keep the original Lua. General opaque conversion reporting is pending.
Hooks on the native root are also rejected (`UNSUPPORTED_ROOT_HOOK`): importing
them as an ordinary greeting would lose the initial action and its reactions.

The native corpus checks real graph construction, result dispatch, Lua guards
and Java enum lookup. Its inventory/crew/world effects are explicitly **STUBBED**;
successful balances, deliveries, recruitment, crash recovery and idempotency still
need game-state qualification. SQL and game effects are not one transaction.

The merchant example compiles with free recruitment. The crew-recruiter workspace
retains its existing reputation-display draft, which remains export-blocked by
`HOOK_WITHOUT_REACTIONS`; it is not an accepted deployable example. This corrective
checkpoint does not certify all bundled examples or the legacy persistence paths.

### Graph validation before native export

Both emitters reject duplicate node IDs, invalid Lua node identifiers, compiler
local-name collisions, missing references, invalid durations and reaction codes,
duplicate reaction codes, and reactions without hooks. Explicit API markings must
be unique. The native entry point must exist and be enabled; an active reaction
must not target a disabled node or depend on a disabled hook. Re-enable or repair
such a chain before exporting it.

Player-selected menu back-links remain supported. Automatic reaction cycles and
polling waits are rejected (`UNQUALIFIED_REACTION_CYCLE`, `UNQUALIFIED_POLLING`)
until their scheduler/lifecycle is qualified. Polling and delayed-follow-up drafts
remain editable but cannot bypass the export guard by being disabled.

The current flat `create()` layout is limited to 200 simultaneous Lua locals on
the qualified installed LuaJ profile. This includes its two formal parameters,
compiler setup, active node declarations and active hook descriptors. Overflow
produces `NATIVE_CREATE_LOCAL_LIMIT`; disabled commented declarations do not
consume locals. Native boundary tests compile and construct each emitter's
200-local graph and reject a one-local mutation at 201. On the selected JAR, the
compiler itself throws while formatting its overflow diagnostic. Larger graphs
need the planned scalable lowering; they are not silently truncated.

These checks do not yet infer arbitrary hook return sets or qualify every custom
Lua body, register/constant limit, game effect, or follow-up lifecycle.

### Hook result failure policy

Each active hook attachment must have at least one reaction. Otherwise export
fails with `HOOK_WITHOUT_REACTIONS`, before the action can execute. Each native
descriptor invokes its own generated `__npc_result_*` wrapper, which calls the
original action once. Only a numeric value exactly equal to one of that node's
declared int32 reaction codes can reach the native transition mechanism.
Nil, booleans, numeric strings, fractions, non-finite values, out-of-range values
and unmapped integers fail with `HOOK_RESULT_UNMAPPED`. Action exceptions fail
with `HOOK_EXECUTION_FAILED`, retaining the original diagnostic. Neither case
is converted into success or automatically retried.

The installed native handler catches these Lua errors before its transition and
end-state assignment. Its start-state assignment still occurs. Effects already
performed by the action are **not** rolled back; repeating a dialogue may repeat
them. Economy/reward reconciliation remains separate work. These guards are not
a sandbox for arbitrary custom Lua or preamble code, nor a proof that the chosen
success/failure codes match every built-in operation's semantics.

Import recognizes only intact generated guards matching the actual attachment's
reaction set, then restores the original function and bound arguments. A modified
guard is rejected, not silently downgraded to an unguarded action.

The legacy live-value blocks `npc_get_info`, `npc_say_value`, `npc_get_rep`,
`npc_get_cooldown_remaining`, `npc_get_stock` and `npc_get_world` still lack a
qualified display/continuation implementation. Their unconnected drafts now fail
export instead of producing a hook with no transition. Parser-only fixtures do
not qualify these features. They remain corrective work, not completed features.

### Position hook bindings

`activateBlock`, `activateBlockSwitch`, `moveTo` and `isAtBlock` share their
definition logic between the TypeScript API and Blockly. Each method has a stable
function name, while each node binds its own coordinates and optional boolean.
Negative coordinates and opposite activation states therefore do not introduce
invalid identifiers or conflicting bodies. Generated function names are compiler
details and should not be hard-coded by external scripts.

Literal coordinates must be integers in `[-2147483648, 2147483647]`. Blockly
accepts decimal numeric fields or an explicit variable-reference socket, not an
arbitrary expression in a numeric field. The importer resolves the actual bound
arguments and preserves variable-reference sockets. A negated position predicate
is retained as custom Lua rather than silently converted to a positive check.

The binding recipe invokes real native descriptors, including signed boundary
values and both booleans, with **STUBBED world methods** and explicit fixture
result destinations. It does not certify world effects, movement completion,
native position quirks or the complete built-in result routing. Variable runtime
values also require their separate declaration/runtime validation.

### World action result routing

Both adapters now wire the source-profile results below. Native graph fixtures
construct the actual descriptors and result edges, but **STUB the world effect**;
they qualify routing, not in-game completion or destructive-action safety.

| Method | Result destinations |
| --- | --- |
| `activateBlock` | `0`: queued; `1`: already set; `-1`: failure |
| `activateBlockSwitch` | `0`: queued; `-1`: failure |
| `giveGravity` | `0`: requested; `1`: already set; `-1`: failure |
| `destroyShip` | `1`: marked for deletion; `-1`: no match |
| `moveTo` | `-1`: call returned; scheduling and arrival remain unconfirmed |
| `callTutorial` | `0`: call returned; tutorial completion remains unconfirmed |

Blockly continues after `0`/`1` for activation/gravity but keeps failures off the
next-action path. Movement continues immediately after `-1`; it does **not** wait
for arrival. Its native method returns the same code whether it schedules a path
or does nothing. A real no-partner fixture confirms `-1` for move/toggle only;
successful world effects still require an isolated in-game recipe.

Destruction selects the first matching **UID prefix** in the player's sector,
not an exact ship ID. Empty/whitespace-only prefixes are rejected; the API and UI
share an escaped, separately bound prefix argument. The editor explicitly marks
this action dangerous. This does not qualify target authorization, live-world
effects or recovery. Gravity fields require actual booleans in the API and the
exact `true`/`false` dropdown values in Blockly.

### Native notification qualification

Both generators use the installed `ServerMessage` codes: simple `0`, info `1`,
warning `2`, error `3`. Construction uses the two-argument Java constructor and
an explicit `receiverPlayerId` assignment: the legacy overloaded constructor
was observed to select its boolean admin-only variant through LuaJ.

The isolated native tests verify construction, type, receiver and text formatting
for both generators, including regression mutations. They do not certify network
delivery or the real player lifecycle. Native tests use local game JARs; neither
those libraries nor their source implementations are included in the package.

Notification hooks now have a zero-result continuation: the API supplies a
terminal acknowledgement; Blockly uses the next supported action or a terminal
acknowledgement. "Message processed" does not certify network delivery.

```ts
import { DialogBuilder, LuaEmitter } from 'starmade-npccreator';

const script = new DialogBuilder({ name: 'my_npc' })
  .greeting('Hello {name}!')
  .addChoice('Hire me', b => b.hire(0))
  .addChoice('Goodbye.', b => b.goBack())
  .build();

const lua = LuaEmitter.emit(script);
// Write lua to a file, send it via SSH, or log it for copy-paste.
```

---

## Core concepts

### The dialog state machine

StarMade NPC dialogs are **state machines**. Each state is a `TextEntry` node:

- It displays text to the player for a configurable duration.
- If it has a **hook** (`DialogTextEntryHookLua`), the hook runs on entry and returns an integer code.
- The code routes the player to a different node via **reactions** (`addReaction`).
- If it has no hook, it presents **choices** (`add`) the player can click.

### What the library builds

```
DialogBuilder
  → ScriptDefinition (tree of DialogNodes + HookDefinitions)
    → LuaEmitter.emit()
      → Lua string
```

`DialogBuilder` is the high-level fluent API. `ScriptDefinition` and `DialogNode` are the model. `LuaEmitter` converts the model to a Lua string.

### Hook return codes

Every hook function must return an integer. The library provides `HOOK_RESULT` constants matching the StarMade Java source:

```ts
import { HOOK_RESULT } from 'starmade-npccreator';

HOOK_RESULT.SUCCESS             //  0
HOOK_RESULT.NOT_ENOUGH_CREDITS  // -1
HOOK_RESULT.INVENTORY_FULL      // -2
HOOK_RESULT.REFUSED             // -3
HOOK_RESULT.DESTROY_SUCCESS     //  1  ← destroyShip returns 1, not 0
```

---

## Building a dialog tree

### Minimal script

```ts
import { DialogBuilder, LuaEmitter } from 'starmade-npccreator';

const script = new DialogBuilder({ name: 'simple_merchant' })
  .greeting("Greetings {name}! I am {partner} of {faction}.")
  .addChoice("Hire me (free)", b => b.hire(0))
  .addChoice("Buy a laser (100 000 cr)", b => b.sell('laser', 100_000))
  .addChoice("Goodbye.", b => b.goBack("Safe travels!"))
  .build();

process.stdout.write(LuaEmitter.emit(script));
```

### Nested choices (sub-menus)

Use `.addChoice()` inside a node builder callback to create sub-menus:

```ts
builder.addChoice("What do you sell?", outer => {
  outer
    .addChoice("Weapons", weapons => {
      weapons
        .addChoice("Laser pistol (100 000 cr)", b => b.sell('laser', 100_000))
        .addChoice("Sniper rifle (150 000 cr)", b => b.sell('sniper', 150_000))
        .addChoice("Back.", b => b.goBack())
    })
    .addChoice("Gear", gear => {
      gear
        .addChoice("Helmet (50 000 cr)", b => b.sell('helmet', 50_000))
        .addChoice("Back.", b => b.goBack())
    })
    .addChoice("Back.", b => b.goBack())
})
```

### Conversation state markers

Tag a node with `.mark(name)` for `setConversationState()` jumps from other dialog scripts or from hooks:

```ts
outer.mark('weapon_shop')
```

Generates `entry:setEntryMarking("weapon_shop")` in Lua.

---

## Reactions and branching

Most `NodeBuilder` action methods wire reactions automatically. Free `.hire()` creates three reaction nodes internally:

```
hired (0)           → "I'm honoured to work with you!"
crew full (-2)      → "Crew full or already in team."
refused (-3)        → "I'm not doing that."
```

To customise the reaction texts, pass them as parameters:

```ts
b.hire(0, "Welcome to the team, Commander!")
```

For full control, use `.customHook()` with explicit `DialogNode` targets:

```ts
import { DialogNode, HOOK_RESULT } from 'starmade-npccreator';

const success  = new DialogNode('entryHired', 'Great, you are now crew!');
const crewFull = new DialogNode('entryCFull', 'My ship is full. Come back later.');
const refused  = new DialogNode('entryRef',   'I will not serve a rival faction.');

b.customHook(
  {
    funcName: 'hireHookFunc',
    body: ['return dialogObject:hireConverationPartner();'],
  },
  {
    [HOOK_RESULT.SUCCESS]:            success,
    [HOOK_RESULT.CREW_FULL_OR_IN_TEAM]: crewFull,
    [HOOK_RESULT.FACTION_MISMATCH]:   refused,
  }
)
```

---

## Custom hooks

### Simple custom hook

```ts
b.customHook(
  {
    funcName: 'openGateHook',
    body: [
      'local ok = dialogObject:activateBlock(10, 0, 5, true)',
      'if ok == 0 then return 0 end',
      'return -1',
    ],
  },
  {
    0:  new DialogNode('entryGateOpen', 'The gate is now open.'),
    [-1]: new DialogNode('entryGateFail', 'Gate could not be opened.'),
  }
)
```

### Using the Hooks factory directly

```ts
import { Hooks, HOOK_RESULT } from 'starmade-npccreator';

b.customHook(
  Hooks.destroyShip('ENTITY_SHIP_hostile_01'),
  {
    [HOOK_RESULT.DESTROY_SUCCESS]: new DialogNode('entryDone', 'Target destroyed!'),
    [HOOK_RESULT.NOT_FOUND]:       new DialogNode('entryMiss', 'Target not found.'),
  }
)
```

### Multi-code hook (custom quest logic)

```ts
b.customHook(
  {
    funcName: 'questStatusCheck',
    body: [
      'local player = dialogObject:getOwnName()',
      'local val = (_dbGet("SELECT status FROM npc_quests WHERE player=?", player) or "none")',
      'if val == "complete" then return 2 end',
      'if val == "active"   then return 1 end',
      'return 0',
    ],
  },
  {
    0: new DialogNode('entryOffer',    'Will you take this mission?'),
    1: new DialogNode('entryActive',   'You already have this quest active.'),
    2: new DialogNode('entryComplete', 'You have already completed this mission.'),
  }
)
```

---

## Persistent state with SqliteState

StarMade ships with HSQLDB (`lib/hsqldb.jar`) — no external JDBC driver is needed.

### Setup

```ts
import { DialogBuilder, LuaEmitter, SqliteState } from 'starmade-npccreator';

const db = new SqliteState({
  dbPath: './server-database/world1/npc_data/npc_state',
  // driverClass defaults to 'org.hsqldb.jdbc.JDBCDriver'
  // connVar defaults to '_npcDb'
});

db.defineTable('npc_quests', {
  player:   'VARCHAR(255) NOT NULL',
  quest_id: 'VARCHAR(255) NOT NULL',
  status:   "VARCHAR(32) NOT NULL DEFAULT 'none'",
  step:     'INTEGER NOT NULL DEFAULT 0',
});

const script = new DialogBuilder({
  name:     'quest_npc',
  db,                         // injects db.emitInit() as preamble automatically
  description: 'Quest giver',
})
```

### Reading state in hook bodies

Use `db.exprGet()` to embed a DB read inside a hook body:

```ts
b.customHook(
  {
    funcName: 'checkQuestHook',
    body: [
      'local player = dialogObject:getOwnName()',
      `local status = ${db.exprGet('npc_quests', 'status', 'player', '"none"')}`,
      'if status == "complete" then return 1 end',
      'if status == "active"   then return 2 end',
      'return 0',
    ],
  },
  { /* reactions */ }
)
```

### Writing state in hook bodies

Use `db.linesSet()` to embed DB writes:

```ts
body: [
  'local player = dialogObject:getOwnName()',
  ...db.linesSet('npc_quests', 'status', '"active"', 'player'),
  ...db.linesSet('npc_quests', 'step', '1', 'player'),
  'return 0',
]
```

### One-time interactions

`db.bodyCheckAndSet()` generates a complete idempotent hook body — reads, checks, sets:

```ts
body: db.bodyCheckAndSet('npc_quests', 'status', 'complete', 'dialogObject:getOwnName()')
```

### Incrementing counters

```ts
body: [
  'local player = dialogObject:getOwnName()',
  ...db.linesIncrement('interactions', 'count', 'player'),
  'return 0',
]
```

### Raw preamble (without db option)

If you prefer managing the DB init yourself:

```ts
const script = new DialogBuilder({
  name:     'my_npc',
  preamble: [db.emitInit()],
})
```

---

## Working with HOOK_RESULT codes

Always use `HOOK_RESULT` constants instead of magic numbers. This protects against StarMade API quirks:

```ts
import { HOOK_RESULT } from 'starmade-npccreator';

// WRONG — destroyShip returns 1 on success, not 0
node.addReaction(0, successNode)

// CORRECT
node.addReaction(HOOK_RESULT.DESTROY_SUCCESS, successNode)  // 1
node.addReaction(HOOK_RESULT.NOT_FOUND, failNode)            // -1
```

Full list of confirmed codes — see [API.md → HOOK_RESULT](./API.md#hook_result).

---

## Emitting Lua

```ts
import { LuaEmitter } from 'starmade-npccreator';

const lua = LuaEmitter.emit(script);

// Write to file
import { writeFileSync } from 'fs';
writeFileSync('my_npc.lua', lua, 'utf8');
```

### Generated Lua structure

```lua
--[[
  NPC dialog script: my_npc
  Generated by StarMade-NPCCreator
--]]

-- (preamble / HSQLDB init if db was provided)

-- Hook functions
function hireHookFunc(dialogObject)
  return dialogObject:hireConverationPartner();
end

function create(dialogObject, bindings)

  local dSys    = luajava.newInstance("...DialogSystem", dialogObject)
  local factory = dSys:getFactory(bindings)

  -- Hook instances
  local hook_hireHookFunc = luajava.newInstance("...DialogTextEntryHookLua", "hireHookFunc", {})

  -- Dialog nodes
  local entry        = luajava.newInstance("...TextEntry", dialogObject:format("Hello!"), 2000)
  local entryHired   = luajava.newInstance("...TextEntry", dialogObject:format("Welcome aboard!"), 2000)
  -- …

  -- Root entry
  factory:setRootEntry(entry)

  -- Attach hooks
  entry:setHook(hook_hireHookFunc)

  -- Hook reactions
  entry:addReaction(hook_hireHookFunc, 0, entryHired)

  -- Player choices
  entry:add(entryHired, dialogObject:format("Hire me"))

  dSys:add(factory)
  return dSys

end
```

---

## Low-level API: DialogNode and ScriptDefinition

For advanced cases where the `DialogBuilder` fluent API is too constraining, build the tree directly.

### Building nodes manually

```ts
import { DialogNode, ScriptDefinition, LuaEmitter } from 'starmade-npccreator';

const script = new ScriptDefinition({ name: 'manual_npc' });

const root = new DialogNode('entry', "Hello {name}! What can I do for you?");

const hireNode    = new DialogNode('entryHire',    'Please wait...');
const successNode = new DialogNode('entrySuccess', 'Welcome aboard!');
const failNode    = new DialogNode('entryFail',    'Could not hire you.');

const hireHook = script.registerHook({
  funcName: 'hireHookFunc',
  body: ['return dialogObject:hireConverationPartner();'],
});

hireNode.setHook(hireHook);
hireNode.addReaction(0,  successNode);
hireNode.addReaction(-2, failNode);
hireNode.addReaction(-3, failNode);

root.addChoice('Hire me (free)', hireNode);
root.addChoice('Goodbye.',             new DialogNode('entryBye', 'Safe travels!'));

script.root = root;

const lua = LuaEmitter.emit(script);
```

### Shared nodes (back-links)

```ts
// entryRoot is reused as the "go back" target for sub-menus
const entryRoot = new DialogNode('entry', 'What else do you need?');
entryRoot.addChoice('Back to top', entryRoot); // self-reference allowed
```

The emitter deduplicates nodes by `varName` during the DFS walk.

---

## Patterns and best practices

### Pattern: credit-gated action

```ts
b.customHook(
  {
    funcName: 'creditGate5000',
    body: [
      'local ps = dialogObject:getEntity()',
      'if ps == nil then return -1 end',
      'if ps:getCredits() < 5000 then return -1 end',
      'ps:setCredits(ps:getCredits() - 5000)',
      'return 0',
    ],
  },
  {
    0:   new DialogNode('entryAccess', 'Gate opened. Access granted.'),
    [-1]: new DialogNode('entryDeny',  'You need 5 000 credits for access.'),
  }
)
```

### Pattern: one-time quest flag (with SqliteState)

```ts
body: [
  'local player = dialogObject:getOwnName()',
  `local done = ${db.exprGet('flags', 'value', 'player', '"0"')}`,
  'if done == "1" then return 1 end',
  ...db.linesSet('flags', 'value', '"1"', 'player'),
  'return 0',
]
// Reactions: 0 = first time, 1 = already done
```

### Pattern: daily cooldown (raw Lua in preamble)

```ts
const preamble = [
  db.emitInit(),
  '',
  'local function _isCooldownExpired(player, action, durationMs)',
  '  local now = luajava.bindClass("java.lang.System").currentTimeMillis()',
  `  local last = ${db.exprGet('cooldowns', 'last_time', 'player', '0')}`,
  '  return (now - (tonumber(last) or 0)) >= durationMs',
  'end',
];
```

### Pattern: custom hook with multiple result codes

```ts
b.customHook(
  {
    funcName: 'repCheck',
    body: [
      'local player = dialogObject:getOwnName()',
      `local rep = ${db.exprGet('reputation', 'score', 'player', '0')}`,
      'rep = tonumber(rep) or 0',
      'if rep >= 200 then return 2 end',
      'if rep >= 50  then return 1 end',
      'return 0',
    ],
  },
  {
    0: new DialogNode('entryStranger', 'You are unknown to us.'),
    1: new DialogNode('entryMember',   'Welcome, member.'),
    2: new DialogNode('entryCommander','Welcome, Commander. The vault is open.'),
  }
)
```

### Pattern: chaining actions

Actions that always succeed (return `0`) can be chained by nesting builders:

```ts
b.addChoice("Pay and open gate", outer => {
  outer.customHook(
    {
      funcName: 'deductAndOpen',
      body: [
        'local ps = dialogObject:getEntity()',
        'if ps:getCredits() < 5000 then return -1 end',
        'ps:setCredits(ps:getCredits() - 5000)',
        'dialogObject:activateBlock(10, 0, 5, true)',
        'return 0',
      ],
    },
    {
      0:   outer._node, // stay on same node after action
      [-1]: new DialogNode('entryNoCr', "You don't have enough credits."),
    }
  )
})
```

### Pattern: generate and write to file (Node.js)

```ts
import { DialogBuilder, LuaEmitter } from 'starmade-npccreator';
import { writeFileSync, mkdirSync } from 'fs';

function buildScript(): string {
  const script = new DialogBuilder({ name: 'trading_npc' })
    .greeting('Hello {name}!')
    .addChoice('Hire me', b => b.hire(0))
    .addChoice('Goodbye.', b => b.goBack())
    .build();

  return LuaEmitter.emit(script);
}

mkdirSync('dist', { recursive: true });
writeFileSync('dist/trading_npc.lua', buildScript(), 'utf8');
console.log('Generated: dist/trading_npc.lua');
```

### Pattern: building scripts from data

```ts
interface ShopItem {
  label: string;
  item:  Parameters<NodeBuilder['sell']>[0];
  price: number;
}

function buildShopScript(name: string, greeting: string, items: ShopItem[]): string {
  const builder = new DialogBuilder({ name }).greeting(greeting);

  for (const { label, item, price } of items) {
    builder.addChoice(label, b => b.sell(item, price));
  }
  builder.addChoice('Goodbye.', b => b.goBack());

  return LuaEmitter.emit(builder.build());
}

const lua = buildShopScript(
  'weapon_shop',
  'Welcome to the weapon shop, {name}!',
  [
    { label: 'Buy laser pistol (100 000 cr)', item: 'laser',  price: 100_000 },
    { label: 'Buy sniper rifle (150 000 cr)', item: 'sniper', price: 150_000 },
    { label: 'Buy helmet (50 000 cr)',         item: 'helmet', price:  50_000 },
  ]
);
```
## Editor replacement and recovery

The editor validates JSON structure and stages Blockly loading in a temporary
workspace before asking to replace existing blocks. Lua imports use the bounded
parser and never execute the imported script. File text is limited to 2 MiB;
serialized state is limited to 50,000 objects and 512 nesting levels. These are
resource limits, not a promise that every accepted graph can compile natively.

Cancellation, parse failures and staging failures leave the current project
untouched. A failed final load restores the previous serialized workspace with
the existing undo/redo context. If rollback itself fails, **Export** saves the
retained original JSON snapshot; reload the editor only after saving it. This
snapshot is memory-only. Further replacement and Lua generation are blocked
until reload to avoid overwriting the last recovery copy.

Slow file reads are rejected when the workspace or script name has changed in the
meantime. A newer import or a confirmed clear supersedes older pending reads.
Successful replacement starts a fresh undo history. Editable JSON drafts may be
loaded without a valid greeting, but validated Lua copy/download require exactly
one enabled top-level greeting and successful graph validation.

Regeneration preserves the selected help/output tab and shows a diagnostic after
root deletion. Copy reports success only after clipboard acceptance; the fallback
also checks the browser result. Download resources are released on browser errors.

Run `npm run test:coverage:runtime` for per-file 100% lines/branches on the corrected
scope and `npm run test:browser` for real Chromium regression. The latter checks
failed/cancelled imports, commit-time rollback, usable undo, successful import,
disabled-root rejection, root deletion and retained help context. Its pinned
Blockly CDN request is fulfilled from the local dependency with networking off;
this is not certification of the still-unfinished offline distribution.

Durable editing checkpoints, complete opaque conversion reporting, all imported
field/schema semantics and full application-wide legacy coverage remain open.
