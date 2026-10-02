# Examples — StarMade NPC Creator Library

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
