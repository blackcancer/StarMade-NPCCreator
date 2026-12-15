# Examples — StarMade NPC Creator Library

## Editor projects with recorded scenarios

Open **File → Projects with test scenarios** or use the project home selector.
Save pending edits before switching. Select **Test**, pick a saved scenario,
load it and replay it. Compare each assertion with the recorded result.
The 24 projects contain 162 NPC scripts and 33 scenarios. **Tutorials** groups
the original Kiosk (18 blocks), Toll (11), Recruiter (19), Delivery (26),
Shop (33) and Guild (54). For the last three, retain the original workspace
and use the explicit compatibility export.

**File → Project home** saves a project description and displays it on recent
cards. **Insert → Comment** adds a movable, resizable note to the current
editable dialogue. Edit its text directly. Save the project to keep the notes.
Descriptions and comments do not appear in generated Lua.

| Project | What to try |
| --- | --- |
| Multilingual reception | Change the export locale and follow the translated reply. |
| Live balance | Compare two accounts. Continue after reading the amount. |
| Station guide | Visit both branches and return to the same menu. |
| Entry check | Present at least 50 credits and one grey standard armor block (ID 5). Neither is consumed. |
| Wait | Compare a balance of 100 to a five-second timeout. The poll interval is 250 ms. |
| Daily bonus | Claim 25 credits and retry. The cooldown lasts 24 hours per player. |
| Visit log | Increment the player's visit count and port reputation. |
| Recruitment | Deploy both scripts on different recruitable NPCs. Match faction and allow crew space. |
| Shops | Deploy both sellers. Each has three units of block 5. Prices are 25 and 40, with separate stock. |
| Airlock | Place an activatable block at local (1, 2, 3) on the NPC's structure. Pay 25 and verify after activation. A player with only 10 is refused even when the block is active. |
| Delivery | Recruiter → trader → commander. Visiting the trader hands over three blocks of type 5. Claim 25 credits. Bob has only two blocks. |

### Large campaigns

#### Six 16-chapter campaigns

Choose **File → Large campaigns**. Start at **01**. For a full package,
export from **16**, whose prerequisites include all preceding stops. Deploy
the sixteen scripts to their respective NPCs in one world. Use a fresh world
copy for a new race. Reloading an example leaves the world state intact.

The six projects share a four-act structure. Each chapter has its own NPC,
main quest, aid quest, preparation menu (+), logbook and Blockly note. Speak
again after each action. Start in I, prepare with +, commit to A or B in II,
resolve in III and collect exactly once in IV. A pays 30 to 44 credits, then
250 at the finale. B pays 15 and one grey standard armor block (ID 5).
The final choice selects the epilogue.

At stops 04, 08 and 12 finish ★ before advancing. Start the aid quest,
donate the requested armor or show it to escort the crew, then collect
the matching reward. A donation consumes the blocks for 10 credits each.
An escort keeps them and earns one more block and one credit. Aid remains
available at other stops. The recorded pilots start with 100 credits and
40 blocks each, and take the escort at all three checkpoints.

| Campaign | Start → finish | Blockly blocks | Decisions and consequences |
| --- | --- | ---: | --- |
| Parliament of Exiles | Iona → Juno | 2,326 | Pledge, then hold one to three hearings to reach the listed trust threshold. Keep at least one point with the preceding delegate. Local autonomy costs armor. Trust is saved per player and delegate in project HSQLDB. Juno offers optional faction diplomacy before the treaty reward. |
| Drowned clocks | Nautilus → Atlantis | 3,440 | Wind the 90-second timer and fill the air reserve. The timer must still be active in III. Wind it again or build a dry crossing with armor. The optional health check waits up to five seconds. |
| Beacon choir | Do → Echo | 3,322 | Broadcast the current and preceding tones. Another player may mute a relay. A private echo bypasses interference. A pilot can also take B directly. |
| Library of the missing | Ada → Jude | 3,584 | Sign at the current desk and transcribe until your cumulative fragment count reaches the chapter number. Sealing the record unlocks B and blocks restoration until the seal is cleared. |
| Glass caravan | Seed → Eden | 3,120 | Each depot sells three blocks to the whole world. Prices rise from 8 to 23 credits. Bring one to three blocks for reinforcement or take the detour. The local relief fund pays 25 credits per player every 24 hours. |
| Wreck race · PvP / PvE | Keel → Haven | 3,392 | Open the depot. The first buyer spends 5 credits and gets one block and access to A. Hand in one block in III. Others choose B, use + → B to rescue two to four passengers, show one block in III and return to III to land. |

The counts total **19,184 Blockly blocks** across 96 editable workspaces,
excluding notes. They include shared menus, graph references and repeated
quest patterns. The six opening workspaces together use 43 block types.

#### Live actions in step III

Choose A in II, reopen the chapter and use the extra option in III
**before** handing in the objective. This optional action appears in
all sixteen chapters of each campaign below. It runs on the server.
The saved simulator routes still exercise the economic and quest paths.

| Campaign | Action | Limit per chapter |
| --- | --- | --- |
| Wreck race | The salvage winner requests a neutral Derelict Alpha station marked as scrap. Use the same option to recall the sector and local XYZ while the chapter is active, including on the rescue route. | One station per world |
| Drowned clocks | Recover up to 25 HP during the 90-second dive with air. Full health, death or spawn protection blocks treatment. | Once per pilot |
| Beacon choir | Transmit the tuned note and pilot name to other pilots in the sector. A muted relay or an empty audience blocks transmission. | Once per world |
| Library of the missing | Receive a private StarMade message containing the current delegate and act text. Sealing the record blocks delivery. | Once per pilot |
| Glass caravan | Release one to three grey armor blocks as a single public pickup two units ahead. Any nearby pilot can take it. | Once per world |

Use a clear, unprotected sector for wrecks. The server needs its own
`blueprints-npc/neutral/stations/Derelict Alpha`. The hook checks sixteen
locations around the sector against loaded objects and refuses a busy
spawn queue. Existing installations and sector sizes can leave no room.
Keep a backup and budget for large structures. The requested coordinates
identify the deployment site. They do not track later movement or removal.
The race rewards the purchase and hand-in. Salvaging the station is optional.
Rescues remain dialogue actions and kills are not counted.

Open the logbook and inspect the action to check its reservation.
Before dispatch the project reserves a unique HSQLDB key in world state
for shared actions or in the pilot's chapter memory for private ones. A reservation prevents repeated rewards, including after
restart. A failure after reservation can consume the action. Inspect the
world and server log before attempting recovery. The server queue and the
quest database do not share an atomic commit. Restore a coherent world.

#### Live action checks on 2026-12-12

Two graphical StarMade 0.304.7 clients joined an isolated loopback world.
The tests used the opening chapters and continued the race through Wake.
The game loaded Keel as neutral scrap with 186,253 blocks at local
(1500, 0, 0) in sector (30, 30, 30). After a clean save and restart the
same wreck was still present and a second deployment was blocked.
Wake used a different location near (1061, 0, 1061). The pilot who lost
the lot and chose rescue received the same coordinates as the winner.

A fresh run with the logbook enabled verified 40 conversations including
the five reservation checks. The server disconnected the second client
during the rescue choice with a network framing error. Reconnecting that
client to the same world allowed the choice to complete. Both pilots
received Keel's coordinates and only one station was created. No Lua error
was logged. The cause of the network disconnect remains undetermined.

The second client received Do's signal. Ada sent a private in-game message.
Seed created a type 5 pickup in the sector. Nautilus declined treatment
during spawn protection. With a test pilot prepared at 50 HP outside that
protection, treatment raised health to 75. A repeat was blocked. These
checks cover representative live actions. They do not establish crash
atomicity, simultaneous dispatch or salvage of the entire station.

#### Juno and native faction relations

Assign Juno to the target faction. Finish step III of chapter 16 on route A,
then open **IV → Faction diplomacy** before claiming the reward. A member
with diplomatic permission can negotiate peace during war or propose an
alliance while neutral. The relation affects both entire factions. The
reward remains available even if negotiations fail.

In Blockly, edit **Literal parameter bindings (JSON)** on
`parliament_peace` and `parliament_alliance` independently. The defaults are

```json
[{"name":"decision","value":"reputation"},{"name":"threshold","value":3}]
```

| Decision | Behaviour for a StarMade NPC faction |
| --- | --- |
| `reputation` | Request the change when the pilot's saved trust with Juno reaches the integer threshold. Hold another hearing to gain one point. |
| `force` | Request the change regardless of trust. The mandate and permissions still apply. |
| `refuse` | Reject the proposal without sending it. |
| `native` | Send a regular StarMade offer and leave the outcome to the engine. |

Player factions always receive regular offers. An outstanding offer in
either direction blocks another proposal. Check the relationship after
the server processes the request. The dialogue reports submission and
confirmed alliance separately. Test world changes on a dedicated save.
The recorded simulator route skips this optional menu.

#### Three 12-port campaigns

Each project contains 12 linked ports with four contracts per port. Each
dialogue opens separately in Logic. The counts below sum the actual Blockly
blocks loaded across all twelve workspaces, excluding workspace comments.
These projects use a common contract generator. The two economic campaigns
share a decision tree and use different requirements and resource flows.

| Project | Blocks | Decision |
| --- | ---: | --- |
| Quarantine protocol | 2,616 | Compare two records and issue a verdict. |
| The last tug | 3,384 | Trade cargo for credits or recover armor for later jobs. |
| The mechanic’s debt | 3,384 | Deliver armor or demonstrate solvency without spending credits. |

Start with **Orion 1**. Confirm the mission, then speak to the NPC again
after each action. Each port unlocks contracts in order. Contract 4 also
requires contract 1 at the next port, with Aquila linking back to Orion.
The opening menu shows the prerequisites. Follow the note above the root
block for the local route. Deploy all twelve scripts together. Each player
has independent progress. Jobs can be replayed after a 60-second cooldown.

* **Quarantine** — Select Continue and read either record. Return to Continue
  and choose the other record marked with an arrow from the first. In the
  verdict menu seal the dock only if the codes differ. A wrong verdict fails
  the job. At Orion 1 the codes are 102 and 103. The correct decision pays 45
  credits. Dock closure is a story outcome with no physical switch.
* **Tug** — Select Continue, choose convoy or shuttle and confirm. Return to
  the offer and deliver the listed armor. The convoy pays more and consumes
  one to six blocks. A shuttle takes one block and returns two. An escort can
  switch to rescue before handover. The reverse route is closed.
* **Debt** — Select Continue and accept repairs. Deliver the listed armor or
  switch to a guarantee before delivery. A guarantee checks 80 to 151 credits
  and leaves the balance intact. It pays 20 credits less than repairs.
  The two economic projects pay at handover. Use Close contract to close
  the contract and unlock the next one. Closing does not pay a second time.

Each saved replay challenges the second contract before and after the first,
then checks both credit balances and armor counts. The replay covers Orion.
Compilation and projection cover the entire network.

### Frontier

Export from **Nova** to include both quests and all seven scripts. Delta's
package includes the five actors required by the first quest. Assign each
script to its matching NPC. Both players begin at Delta. Confirming at Atlas
consumes three blocks and opens Vega's 90-credit reward. Confirming at Mira
requires two blocks, leaves them in inventory and opens Sol's 25-credit reward.
The first successful choice closes the other route. Only a completed route
unlocks Nova. Echo takes two blocks for 50 credits. Each payout also grants
two reputation points with the paying NPC. Starting with 100 credits and five
or two blocks respectively, Alice finishes at 240 and Bob at 175, both with
zero blocks. A recorded success can be returned again without another payment.

### Last shuttle

Export from Beacon. Confirm with Pax to prove a reserve of 100 credits. Iris
takes three blocks to repair the shuttle. Ray awards 120 credits, one block
and two reputation points. A player can abandon with Lux before Pax, or
report failure to Ash after Pax and before repair. All terminal paths have
a one-minute cooldown. The two replays cover a premature claim, completion,
a duplicate claim, missing cargo, failure, abandonment and immediate retries.

### Java dispatch examples

Open **Logic** and inspect the declared custom hook body and result sockets.
The UTC patrol reads Java time and rotates through three posts every 20 minutes.
The pilot assignment uses the native player identifier, Java's string hash
and the UTC epoch day. A renamed player can receive a different assignment.
These examples issue instructions only. They do not monitor patrol completion.
Codes 0, 1 and 2 select east, west and central posts. Code -1 reports an
unavailable dispatcher. Four explicit stubs per project exercise navigation
offline. Only the installed LuaJ test and game execute the Java calls.

### Deployment and evidence

Each load creates a new editor document. Example progression addresses remain
stable across reloads. Use an isolated world or remap progression before reuse.
Deploy every required script in the same world, with the expected catalog.
Back up players and the HSQLDB world together. Geometry, server policies and
other mods can affect results.

Run `npm run test:examples:native` in a development checkout with Java 21
and the installed game at `/srv/StarMade`. The project tests execute generated
French Lua with the installed dialogue graph, player, inventory, clock and
HSQLDB classes in disposable JVMs. The fixtures provide isolated actors,
a minimal catalog and controlled activation ticks. The tests check block 5
against the installed properties. Browser playback and native API tests are
distinct from a networked session with two clients.

### Two-client check on 2026-12-12

Two graphical clients connected to the same isolated local StarMade server.
The test used a ship NPC with scripts assigned in sequence, two distinct
recruitable NPCs and a switch remapped to the test ship. Test setup supplied
the initial balances and armor. Server dialogue selections, hook results
and player balances provided the observations. Both clients opened and
closed all six tutorials. That check covers entry and exit only.

For the projects, the two clients exercised both Frontier routes (240 and
175 credits), evacuation including failure and cancellation, and the shorter
examples. Java dispatch used the real clock plus separate test copies with
controlled times and an invalid zone. A second pilot received success when
recruiting a previously hired NPC. Do not rely on exclusive recruitment.

For each 12-port campaign both pilots tried Orion 2 before Orion 1. In
Quarantine one sealed the dock and the other incorrectly opened the corridor.
The two economic projects yielded 145 and 125 credits each, starting at 100.
After correcting the second record display, both clients repeated the
investigation in opposite reading orders. The successful pilot earned an
additional 45 credits. Economic menu labels were clarified after the live run.

After clean shutdown a read-only check on a copy of the world found 11
campaign rows across the three schemas and no outstanding effect locks.
Orion 1 was complete for both players in both economic projects. Quarantine
recorded one completion and one failure. Only the successful pilot had an
active Orion 2 investigation. The saved players had 190 and 125 credits,
with two and one armor blocks respectively. This check covers the first
contract and access to the second at Orion. The other ports and later
contracts still need live playthroughs.

#### Six new campaigns on the isolated server

Two graphical clients used the same ship NPC with a different chapter 01
script for each campaign. Setup gave each player 100 credits and three
blocks of type 5. The server recorded the first purchase at Keel and refused
the second purchase after the other player reopened the depot. The second
player also tried the shortcut without a pass, then rescued two passengers
and landed them. The balances were 125 and 115 after the two completions.

At Iona and Nautilus the second pilot failed the first pilot’s readiness
checks. At Do the second pilot received the public tone, muted it, failed
the check and recovered with a private echo. At Ada the first pilot signed
and transcribed a fragment. The second failed the check and sealed the record.
At Seed both bought one block for 8. The second claimed relief once and
received a refusal on the immediate retry.

After clean shutdown a read-only HSQLDB copy showed two different players
complete at Keel, zero lots there and one block left at Seed. Neither trade
schema retained an effect lock. The copy also contained one reputation point,
a dive timer, a muted transmitter and one fragment. StarMade-Decoder read
117 and 132 credits and four and five armor blocks from the saved players.
This initial network check covered chapter 01.

#### Juno diplomacy replay on 2026-12-12

A separate run on an isolated StarMade 0.304.7 world used two graphical
clients and 142 verified conversations, including 20 diplomacy checks.
Alice completed route A from Iona to Juno. Test setup assigned Juno to
each target faction in turn. The test switched between generated scripts
with different author settings and checked the server result and client
message at each step.

- Traders stayed neutral after refusal and became allies under `force`
  with one trust point.
- Scavengers remained below the acceptance threshold at two points.
  A third hearing brought trust to three and the server confirmed alliance.
- Bob's player faction received one offer. A repeat was blocked while
  pending. Bob refused, then accepted a new proposal. Both pilots' factions
  became allies.
- Test setup placed the Outcasts at war with Alice's faction. An alliance
  was blocked. A peace request restored neutrality. Collecting the final
  reward closed the mandate.

The run verified the live relation after each change. It did not check
later AI decisions or reload the diplomatic state after restart.

#### StarMade 0.305.11 replay on 2026-12-15

The [Node 24 report](QUALIFICATION_030511.md) covers all six routes through
chapter 16 for both pilots, with separate client sessions in one world.

#### Full two-client replay on 2026-12-12

On editor revision `0b4a2aa`, two graphical StarMade 0.304.7 clients joined
an isolated loopback server on a fresh world copy. A local test driver used
the clients’ conversation controls. One ship NPC hosted the 96 generated
French scripts in sequence. For each campaign, test setup gave each pilot
100 credits and 40 grey standard armor blocks on first entry. Alice took A
through chapter 16, then Bob took B in the same world. Both escorted at
04, 08 and 12. The balances below are credits and armor at the epilogue.

| Campaign | Conversations | Alice (A) | Bob (B) |
| --- | ---: | ---: | ---: |
| Parliament of Exiles | 193 | 908 / 43 | 343 / 28 |
| Drowned clocks | 178 | 908 / 43 | 343 / 28 |
| Beacon choir | 178 | 908 / 43 | 343 / 59 |
| Library of the missing | 194 | 908 / 43 | 343 / 59 |
| Glass caravan | 178 | 660 / 28 | 343 / 59 |
| Wreck race | 273 | 828 / 43 | 343 / 59 |

The 1,194 conversations produced 4,688 selections including exits and
1,370 hook results. All terminal messages and final balances matched the
recorded routes. Bob received all 16 expected purchase refusals and reached
Haven via rescue. The server recorded no Lua errors during the final run.

After clean shutdown a read-only copy of HSQLDB confirmed 192 completed
main quests and 36 completed aid quests across the two pilots, with no
unfinished quest rows or outstanding effect locks. Each Glass depot retained
two blocks and each Wreck depot was empty. StarMade-Decoder confirmed the
last row of the table in the saved player files.

Earlier attempts exposed a client exception in AICreature.updateLocal when
the dialogue partner had died to pirates, and a driver closing an intermediate
message too early. The full replay protected both test players from damage
and waited for terminal messages. Combat survival, simultaneous purchases,
travel between separate NPCs, mixed routes and all optional branches remain
outside this replay.

## TypeScript examples

> Worked examples using the TypeScript `DialogBuilder` / `NodeBuilder` API.

These patterns illustrate Lua generation; they are not all qualified deployment
recipes. The gate (4) uses shared journaled activation; quests (5, 8 and 10)
use shared journaled handover/completion. Their actual generated objective
guards, receipts, player saves and one-time rewards pass isolated native tests.
The journaled daily reward API used in (6) and (10) also passes isolated replay,
cooldown and six abrupt-JVM-halt/recovery cases. The extended full coverage gate
and live qualification remain separate requirements. These fixtures register
their own ore definition; they are not proof of a live world's configuration,
multiplayer dialogue lifecycle or every other feature shown in the hub.
The executable `examples/quest-npc-hsqldb.ts` instead demonstrates
player-scoped state without rewards; `npm run test:example` executes it and the
simple merchant with blocking per-file 100% line/branch coverage.

All ten TypeScript snippets below are executed against the public API by
`test/documentation.test.ts`, and their generated Lua is syntax-checked with
the installed StarMade LuaJ. That test is included in the blocking
`npm run test:coverage:runtime` gate. Generation and syntax checks do not
execute the economic effects and do not qualify the unsafe recipes listed
above. No filesystem writes from the Markdown snippets occur during this test.

HSQLDB is the only provider. Examples use explicit project/module IDs and the
active world directory, with no caller-supplied database path. Custom tables are
project-shared. Generic custom-table examples use one row per player and are
not a quest-instance implementation. The corrected quest recipes instead use
the built-in, versioned quest-instance and receipt tables.

---

## Table of contents

- [1 — Minimal NPC](#1--minimal-npc)
- [2 — Merchant with weapons and gear](#2--merchant-with-weapons-and-gear)
- [3 — Crew recruiter with confirm](#3--crew-recruiter-with-confirm)
- [4 — Credit-gated gate guard](#4--credit-gated-gate-guard)
- [5 — Inventory quest (take item, give reward)](#5--inventory-quest-take-item-give-reward)
- [6 — Daily reward with HsqlState cooldown](#6--daily-reward-with-hsqlstate-cooldown)
- [7 — Multi-code reputation check](#7--multi-code-reputation-check)
- [8 — Quest tracker (multi-step, HsqlState)](#8--quest-tracker-multi-step-hsqlstate)
- [9 — Dynamic shop from data](#9--dynamic-shop-from-data)
- [10 — Full faction hub (all features)](#10--full-faction-hub-all-features)

---

## 1 — Minimal NPC

The smallest valid script: one greeting, one hire, one goodbye.

```ts
import { DialogBuilder, LuaEmitter } from 'starmade-npccreator';

const script = new DialogBuilder({ name: 'minimal_npc' })
  .greeting("Hello {entity}! I am {name} of {faction}.")
  .addChoice("Hire me (free)", b => b.hire(0))
  .addChoice("Goodbye.",            b => b.goBack("Safe travels!"))
  .build();

const lua = LuaEmitter.emit(script);
process.stdout.write(lua);
```

**Generated structure:**

```
entry → "Hello …"
  [Hire me] → hireHookFunc
                0  → "I'm honoured!"
                -2 → "Crew full."
                -3 → "I won't."
  [Goodbye] → "Safe travels!"
```

---

## 2 — Merchant with weapons and gear

Nested sub-menus for weapons and gear categories.

```ts
import { DialogBuilder, LuaEmitter } from 'starmade-npccreator';

const script = new DialogBuilder({ name: 'weapon_merchant' })
  .greeting("Welcome to my shop, {entity}! I carry fine equipment.")
  .addChoice("Browse weapons", outer => {
    outer
      .addChoice("Laser pistol (100 000 cr)",    b => b.sell('laser',  100_000))
      .addChoice("Sniper rifle (150 000 cr)",     b => b.sell('sniper', 150_000))
      .addChoice("Rocket launcher (200 000 cr)", b => b.sell('rocket', 200_000))
      .addChoice("Back.",                         b => b.goBack())
  })
  .addChoice("Browse gear", outer => {
    outer
      .addChoice("Space helmet (50 000 cr)",      b => b.sell('helmet',  50_000))
      .addChoice("Healing beam (75 000 cr)",      b => b.sell('healing', 75_000))
      .addChoice("Back.",                         b => b.goBack())
  })
  .addChoice("Give me ore (5× free)", b => b.giveType(424, 5))
  .addChoice("Goodbye.",              b => b.goBack("Come back soon!"))
  .build();

const lua = LuaEmitter.emit(script);
```

---

## 3 — Crew recruiter with confirm

A crew management NPC: hire, dismiss (with confirmation), spawn.

Hiring the existing NPC is free. Dismissal requires an explicit Yes choice;
selecting No does not invoke the native dismissal hook. Paid spawning requests
asynchronous creation nearby, not guaranteed placement aboard a ship.

```ts
import { DialogBuilder, LuaEmitter } from 'starmade-npccreator';

const script = new DialogBuilder({ name: 'crew_recruiter' })
  .greeting("Greetings {entity}! I'm {name}, crew recruitment officer.")
  .addChoice("Hire you (free)", b => b.hire(0, "Welcome aboard, Commander!"))
  .addChoice("Dismiss you — are you sure?", b => {
    b.addChoice("Yes, dismiss.", yes => yes.unhire("You have been dismissed.", "Dismissal refused."))
     .addChoice("No, keep the crew member.", no => no.goBack("No dismissal requested."));
  })
  .addChoice("Spawn new crew (25 000 cr)", b => {
    b.spawnCrew(25_000, "Creation requested nearby. Check your crew list.");
  })
  .addChoice("Goodbye.", b => b.goBack())
  .build();

const lua = LuaEmitter.emit(script);
```

> **Tip:** For a simpler confirm pattern without raw nodes, use two nested choices: `"Are you sure?" → Yes / No`.

---

## 4 — Credit-gated gate guard

Requests a Plex Door opening at local coordinates (10, 0, 5) for 5 000
credits, then confirms the observed state and saves the target before success.
Install block 122 on the NPC's persistent player-built affinity ship/station;
OFF opens the door. Untouched transient shops are refused before payment.

The same journaled runtime is used by the editor's Toll Booth. A pending
result displays Continue and reuses the original payment intent, rather than
charging again. Explicit native refusal refunds the payment; an ambiguous
interruption retains a reconciliation barrier. SQL, player and world saves
are not a distributed atomic transaction. Restore the complete world together.

```ts
import { DialogBuilder, LuaEmitter, HsqlState } from 'starmade-npccreator';

const db = new HsqlState({ projectId: 'toll_gate', moduleId: 'main' });
const script = new DialogBuilder({ name: 'toll_gate', db })
  .greeting("Access costs 5 000 credits. An already-open door is free.")
  .addChoice("Pay and open the door", b => b.paidActivateBlock(5000, 10, 0, 5, false))
  .addChoice("Farewell.", b => b.goBack())
  .build();

const lua = LuaEmitter.emit(script);
```

---

## 5 — Inventory quest (take item, give reward)

A one-time mission: hand over 5 Threns Ore (block 488), then receive
10,000 credits. Acceptance starts at step 1; the journaled withdrawal saves
inventory and advances to step 2 together with its receipt. Completion checks
that step and journals the reward. Reopening the handover retries the same
operation without taking more ore if its receipt already exists. An ambiguous
native save retains a reconciliation barrier; it is not silently replayed.

```ts
import { DialogBuilder, LuaEmitter, HsqlState, DialogNode } from 'starmade-npccreator';

const db = new HsqlState({ projectId: 'ore_collection', moduleId: 'main' });
const quest = 'ore_collection';
const status = db.questStatusExpr(quest);
const start = db.questStartHook(quest);
// Also check inside the start callback: an old open menu must not restart a
// completed one-time mission.
start.body = [`if ${status} == "complete" then return 1 end`, ...start.body];
// Guarded source is an explicit opaque legacy hook, not the unchanged typed action.
delete start.action; start.opaque = true;
const handover = db.questHandoverHook(quest, 'ore_handover', 488, 5, 2);
const complete = db.questCompleteHook(quest, 10000);
complete.body = [`if ${db.questStepExpr(quest)} < 2 then return 2 end`, ...complete.body];
delete complete.action; complete.opaque = true;

const reward = new DialogNode('rewarding', 'Confirming the reward...').setHook(complete);
reward.addReaction(0, new DialogNode('rewardSaved', 'Mission complete. Reward saved.'))
  .addReaction(1, new DialogNode('rewardRefused', 'Reward refused before delivery. Retry later.'))
  .addReaction(2, new DialogNode('notDelivered', 'Hand over the ore before claiming the reward.'));
const take = new DialogNode('taking', 'Checking the handover...').setHook(handover);
take.addReaction(0, reward)
  .addReaction(-1, new DialogNode('missingOre', 'You need 5 Threns Ore (block 488).'));

const script = new DialogBuilder({ name: 'ore_collection', db })
  .greeting('Greetings {entity}! I need 5 Threns Ore.')
  .addChoice('Accept the mission.', b => b.customHook(start, {
    0: new DialogNode('accepted', 'Mission active. Collect 5 Threns Ore.'),
    1: new DialogNode('alreadyCompleted', 'This one-time mission is already complete.'),
  }))
  .addChoice('Hand over the ore / retry the reward.', b => b.customHook({
    funcName: 'checkMission', body: [
      `local status = ${status}`,
      'if status == "complete" then return 1 end',
      'if status == "active" then return 0 end',
      'return -1',
    ],
  }, {
    0: take,
    1: new DialogNode('missionDone', 'You have already completed this mission.'),
    [-1]: new DialogNode('notAccepted', 'Accept the mission first.'),
  }))
  .addChoice('Goodbye.', b => b.goBack())
  .build();

const lua = LuaEmitter.emit(script);
```

---

## 6 — Daily reward with HsqlState cooldown

Uses HSQLDB to gate a credit bonus behind a rolling 24-hour cooldown, not a
calendar-day reset. The native player checkpoint precedes the atomic SQL receipt
and cooldown. A repeated committed intent never pays again or extends the timer;
after expiry, open a new conversation to obtain a fresh intent. Ambiguous native
effects require reconciliation rather than an automatic second payout.

```ts
import { DialogBuilder, LuaEmitter, HsqlState, DialogNode } from 'starmade-npccreator';

const db = new HsqlState({ projectId: 'daily_example', moduleId: 'main' });

const script = new DialogBuilder({
  name: 'daily_npc',
  db,
  description: 'Daily bonus NPC',
})
  .greeting("Hello {entity}! Come back every day for your loyalty bonus.")
  .addChoice("Claim my daily bonus", b => b.customHook(db.dailyRewardHook('daily_bonus', 10000), {
    0: new DialogNode('entryBonus', 'Bonus saved! +10 000 credits.'),
    1: new DialogNode('entryWait', 'Bonus unavailable: wait 24 hours after the last claim, or check your credit limit.'),
  }))
  .addChoice("Goodbye.", b => b.goBack())
  .build();

const lua = LuaEmitter.emit(script);
```

---

## 7 — Multi-code reputation check

Returns a different branch based on the player's reputation level.

```ts
import { DialogBuilder, LuaEmitter, HsqlState, DialogNode } from 'starmade-npccreator';

const db = new HsqlState({ projectId: 'reputation_example', moduleId: 'main' });

db.defineTable('reputation', {
  player: 'VARCHAR(255) NOT NULL PRIMARY KEY',
  score:  'INTEGER NOT NULL DEFAULT 0',
});

const script = new DialogBuilder({ name: 'guildmaster', db })
  .greeting("Welcome, {entity}. Your standing determines what I offer you.")
  .addChoice("What can you offer me?", b => {
    b.customHook(
      {
        funcName: 'repBranchHook',
        body: [
          `local player = ${db.playerKey()}`,
          `local rep    = ${db.exprGet('reputation', 'score', 'player', '0')}`,
          `rep = tonumber(rep) or 0`,
          `if rep >= 200 then return 2 end`,
          `if rep >= 50  then return 1 end`,
          `return 0`,
        ],
      },
      {
        0: new DialogNode('entryStranger',
              "You are unknown to us. Complete public missions to earn reputation."),
        1: new DialogNode('entryMember',
              "Welcome, member. I can offer you daily missions and basic supplies."),
        2: new DialogNode('entryCommander',
              "Welcome, Commander. The full arsenal and the faction vault are open to you."),
      }
    )
  })
  .addChoice("Goodbye.", b => b.goBack())
  .build();

const lua = LuaEmitter.emit(script);
```

---

## 8 — Quest tracker (multi-step, HsqlState)

A one-time mission: hand over 3 Threns Ore (block 488) in sector (1, 2, 3), then receive
25,000 credits. Acceptance starts at step 1; the journaled withdrawal saves
inventory and advances to step 2 together with its receipt. Completion checks
that step and journals the reward. Reopening the handover retries the same
operation without taking more ore if its receipt already exists. An ambiguous
native save retains a reconciliation barrier; it is not silently replayed.

```ts
import { DialogBuilder, LuaEmitter, HsqlState, DialogNode } from 'starmade-npccreator';

const db = new HsqlState({ projectId: 'ore_delivery', moduleId: 'main' });
const quest = 'ore_delivery';
const status = db.questStatusExpr(quest);
const start = db.questStartHook(quest);
// Also check inside the start callback: an old open menu must not restart a
// completed one-time mission.
start.body = [`if ${status} == "complete" then return 1 end`, ...start.body];
// Preserve the qualified guarded legacy callback without lying about its typed action.
delete start.action; start.opaque = true;
const handover = db.questHandoverHook(quest, 'ore_handover', 488, 3, 2);
handover.body = [
  'local sector = dialogObject:getEntity():getCurrentSector()',
  'if sector == nil or sector.x ~= 1 or sector.y ~= 2 or sector.z ~= 3 then return -2 end',
  ...handover.body,
];
delete handover.action; handover.opaque = true;
const complete = db.questCompleteHook(quest, 25000);
complete.body = [`if ${db.questStepExpr(quest)} < 2 then return 2 end`, ...complete.body];
delete complete.action; complete.opaque = true;

const reward = new DialogNode('rewarding', 'Confirming the reward...').setHook(complete);
reward.addReaction(0, new DialogNode('rewardSaved', 'Mission complete. Reward saved.'))
  .addReaction(1, new DialogNode('rewardRefused', 'Reward refused before delivery. Retry later.'))
  .addReaction(2, new DialogNode('notDelivered', 'Hand over the ore before claiming the reward.'));
const take = new DialogNode('taking', 'Checking the handover...').setHook(handover);
take.addReaction(0, reward)
  .addReaction(-1, new DialogNode('missingOre', 'You need 3 Threns Ore (block 488).'));
take.addReaction(-2, new DialogNode('wrongSector', 'Travel to sector (1, 2, 3) first.'));

const script = new DialogBuilder({ name: 'ore_delivery', db })
  .greeting('Greetings {entity}! I need 3 Threns Ore delivered in sector (1, 2, 3).')
  .addChoice('Accept the mission.', b => b.customHook(start, {
    0: new DialogNode('accepted', 'Mission active. Collect 3 Threns Ore and travel to sector (1, 2, 3).'),
    1: new DialogNode('alreadyCompleted', 'This one-time mission is already complete.'),
  }))
  .addChoice('Hand over the ore / retry the reward.', b => b.customHook({
    funcName: 'checkMission', body: [
      `local status = ${status}`,
      'if status == "complete" then return 1 end',
      'if status == "active" then return 0 end',
      'return -1',
    ],
  }, {
    0: take,
    1: new DialogNode('missionDone', 'You have already completed this mission.'),
    [-1]: new DialogNode('notAccepted', 'Accept the mission first.'),
  }))
  .addChoice('Goodbye.', b => b.goBack())
  .build();

const lua = LuaEmitter.emit(script);
```

---

## 9 — Dynamic shop from data

Build scripts from configuration arrays — useful for tooling or automated generation.

```ts
import { DialogBuilder, LuaEmitter } from 'starmade-npccreator';
import type { NodeBuilder } from 'starmade-npccreator';

type WeaponKey = Parameters<NodeBuilder['sell']>[0];

interface ShopItem {
  label: string;
  item:  WeaponKey;
  price: number;
}

interface ShopConfig {
  scriptName: string;
  greeting:   string;
  items:      ShopItem[];
}

function buildShopScript(config: ShopConfig): string {
  const builder = new DialogBuilder({ name: config.scriptName })
    .greeting(config.greeting);

  for (const { label, item, price } of config.items) {
    builder.addChoice(label, b => b.sell(item, price));
  }
  builder.addChoice('Goodbye.', b => b.goBack('Come back soon!'));

  return LuaEmitter.emit(builder.build());
}

// Usage
const lua = buildShopScript({
  scriptName: 'weapon_shop_alpha',
  greeting:   'Welcome to Alpha Station Armory, {entity}!',
  items: [
    { label: 'Laser pistol (100 000 cr)',    item: 'laser',  price: 100_000 },
    { label: 'Sniper rifle (150 000 cr)',     item: 'sniper', price: 150_000 },
    { label: 'Rocket launcher (200 000 cr)', item: 'rocket', price: 200_000 },
    { label: 'Space helmet (50 000 cr)',      item: 'helmet', price:  50_000 },
  ],
});

import { writeFileSync } from 'fs';
writeFileSync('weapon_shop_alpha.lua', lua, 'utf8');
```

---

## 10 — Full faction hub (all features)

A comprehensive faction hub NPC combining: hire, sell, giveType, sendMessage, HsqlState cooldown, reputation check, quest with multi-step tracking, meta item in vault, and conversation state.

The mission requires three Threns Ore (block 488) handed over in sector
(1, 2, 4), then pays 15,000 credits once. This replaces the former fictitious
scan objective, which had no engine-backed completion check. Conversation state
is only a presentation hint; the journaled quest determines eligibility.

```ts
import {
  DialogBuilder, LuaEmitter, HsqlState, DialogNode, Hooks, HOOK_RESULT
} from 'starmade-npccreator';
import { writeFileSync } from 'fs';

// ── Database setup ────────────────────────────────────────────────────────────
const db = new HsqlState({ projectId: 'hub_example', moduleId: 'main' });

db.defineTable('reputation', {
  player: 'VARCHAR(255) NOT NULL PRIMARY KEY',
  score:  'INTEGER NOT NULL DEFAULT 0',
});

const quest = 'guild_ore_delivery';
const status = db.questStatusExpr(quest);
const start = db.questStartHook(quest);
start.body = [`if ${status} == "complete" then return 1 end`, ...start.body];
// Additional guards change the contract; these callbacks retain their explicit legacy boundary.
delete start.action; start.opaque = true;
const handover = db.questHandoverHook(quest, 'ore_handover', 488, 3, 2);
handover.body = [
  'local sector = dialogObject:getEntity():getCurrentSector()',
  'if sector == nil or sector.x ~= 1 or sector.y ~= 2 or sector.z ~= 4 then return -2 end',
  ...handover.body,
];
delete handover.action; handover.opaque = true;
const complete = db.questCompleteHook(quest, 15000);
complete.body = [`if ${db.questStepExpr(quest)} < 2 then return 2 end`, ...complete.body];
delete complete.action; complete.opaque = true;
const accepted = new DialogNode('entryQuestAccepted', 'Updating conversation...')
  .setHook(Hooks.setConversationState('on_ore_delivery'));
accepted.addReaction(0, new DialogNode('entryQuestInstructions',
  'Collect 3 Threns Ore (block 488) and hand them over in sector (1, 2, 4).'));
const done = new DialogNode('entryQuestDone', 'Updating conversation...')
  .setHook(Hooks.setConversationState('none'));
done.addReaction(0, new DialogNode('entryQuestSaved', 'Delivery complete. Reward saved: 15 000 credits.'));
const reward = new DialogNode('entryQuestReward', 'Confirming reward...').setHook(complete);
reward.addReaction(0, done)
  .addReaction(1, new DialogNode('entryQuestRefused', 'Reward refused before delivery. Retry later.'))
  .addReaction(2, new DialogNode('entryQuestMissingStep', 'Hand over the ore first.'));
const take = new DialogNode('entryQuestTake', 'Checking handover...').setHook(handover);
take.addReaction(0, reward)
  .addReaction(-1, new DialogNode('entryQuestMissingOre', 'You need 3 Threns Ore (block 488).'))
  .addReaction(-2, new DialogNode('entryQuestWrongSector', 'Travel to sector (1, 2, 4) first.'));

// ── Script ────────────────────────────────────────────────────────────────────
const script = new DialogBuilder({
  name:        'guild_faction_hub',
  description: 'Guild faction hub — demo of all NodeBuilder features',
  db,
})
  .greeting("Welcome, {entity}. I am {name}, hub officer for {faction}.")

  // ── Hire ─────────────────────────────────────────────────────────────────
  .addChoice("Hire you (free)", b => {
    b.hire(0, "Welcome aboard, Commander! You now have guild crew.")
  })

  // ── Sell items ───────────────────────────────────────────────────────────
  .addChoice("Browse the armory", outer => {
    outer
      .addChoice("Laser pistol (100 000 cr)", b => b.sell('laser', 100_000))
      .addChoice("Sniper rifle (200 000 cr)", b => b.sell('sniper', 200_000))
      .addChoice("Free ore sample",           b => b.giveType(424, 1))
      .addChoice("Back.",                     b => b.goBack())
  })

  // ── Daily bonus ──────────────────────────────────────────────────────────
  .addChoice("[Daily] Collect bonus", b => b.customHook(db.dailyRewardHook('daily_bonus', 10000), {
    0: new DialogNode('entryBonus', 'Daily bonus saved: +10 000 credits!'),
    1: new DialogNode('entryWait', 'Bonus unavailable: wait 24 hours after the last claim, or check your credit limit.'),
  }))

  // ── Quest ────────────────────────────────────────────────────────────────
  .addChoice("Accept the ore delivery mission", b => b.customHook(start, {
    0: accepted,
    1: new DialogNode('entryQuestAlreadyDone', 'This one-time delivery is already complete.'),
  }))
  .addChoice("Hand over ore / retry reward", b => b.customHook({
    funcName: 'oreQuestHook', body: [
      `local status = ${status}`,
      'if status == "complete" then return 1 end',
      'if status == "active" then return 0 end',
      'return -1',
    ],
  }, {
    0: take,
    1: done,
    [-1]: new DialogNode('entryQuestNotAccepted', 'Accept the mission first.'),
  }))

  // ── Vault (reputation-gated + meta item) ─────────────────────────────────
  .addChoice("Access the vault", b => {
    b.customHook(
      {
        funcName: 'vaultGateHook',
        body: [
          `local player = ${db.playerKey()}`,
          `local rep    = ${db.exprGet('reputation', 'score', 'player', '0')}`,
          `rep = tonumber(rep) or 0`,
          `if rep < 200 then return -1 end`,
          `return 0`,
        ],
      },
      {
        0: (() => {
          const vaultNode = new DialogNode('entryVault', 'The vault is open to you, Commander.');
          vaultNode.addChoice('Buy Meta Blueprint (1 000 000 cr)',
            (() => {
              const buyNode = new DialogNode('entryMetaBuy', 'Please wait...');
              buyNode.setHook(Hooks.giveMetaItem('BLUEPRINT', 0, 1_000_000));
              buyNode.addReaction(HOOK_RESULT.SUCCESS,
                new DialogNode('entryMetaOk', 'Blueprint acquired!'));
              buyNode.addReaction(HOOK_RESULT.META_NO_CREDITS,
                new DialogNode('entryMetaNoCr', 'You need 1 000 000 credits.'));
              buyNode.addReaction(HOOK_RESULT.META_INV_FULL,
                new DialogNode('entryMetaFull', 'Your inventory is full.'));
              return buyNode;
            })()
          );
          vaultNode.addChoice('Leave vault.', new DialogNode('entryVaultBack', "Come back when you're ready."));
          return vaultNode;
        })(),
        [-1]: new DialogNode('entryVaultDenied',
          'The vault requires 200 reputation. You have not yet proven yourself.'),
      }
    )
  })

  // ── World state event notification ────────────────────────────────────────
  .addChoice("Send sector alert", b => {
    b.sendMessage("WARNING: Sector 7 is under siege! All ships report to dock immediately.", 'warn')
  })

  // ── Activate gate ─────────────────────────────────────────────────────────
  .addChoice("Open the supply gate", b => {
    b.activateBlock(10, 0, 5, false)
  })

  // ── Position check ────────────────────────────────────────────────────────
  .addChoice("Am I at the marker?", b => {
    b.isAtBlock(10, 0, 5, "You are at the marker!", "You are not at the marker yet.")
  })

  .addChoice("Goodbye.", b => b.goBack("Safe travels, Commander!"))

  .build();

const lua = LuaEmitter.emit(script);
writeFileSync('guild_faction_hub.lua', lua, 'utf8');
console.log(`Generated: guild_faction_hub.lua (${lua.split('\n').length} lines)`);
```
