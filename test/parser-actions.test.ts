import assert from 'node:assert/strict';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';

/** Original Lua import fixture; no execution and no external game source. */
function importAction(body: string, options: { name?: string; formals?: string; args?: string; globals?: string; wait?: string; reactions?: boolean; codes?: number[] } = {}) {
  const { name = 'originalAction', formals = '', args = '', globals = '', wait = 'Action', reactions = true, codes = [0, -1] } = options;
  const lua = `${globals}
function ${name}(dialogObject${formals})
${body}
end
function create(dialogObject, bindings)
local root = luajava.newInstance(TextEntry, dialogObject:format("Root"), 2000)
local action = luajava.newInstance(TextEntry, dialogObject:format("${wait}"), 2000)
local success = luajava.newInstance(TextEntry, dialogObject:format("Success"), 100)
local failure = luajava.newInstance(TextEntry, dialogObject:format("Failure"), 200)
local descriptor = luajava.newInstance(HookLua, "${name}", {${args}})
factory:setRootEntry(root)
root:add(action, dialogObject:format("Action"))
action:setHook(descriptor)
${reactions ? codes.map(code => 'action:addReaction(descriptor, ' + code + ', ' + (code === 0 ? 'success' : 'failure') + ')').join('\n') : ''}
return factory
end
`;
  const blocks = parseLuaToBlocklyState(lua).blocks.blocks;
  return blocks.at(-1).inputs.CHOICES.block.inputs.ACTIONS.block;
}

describe('Import action argument fidelity', () => {
  it('reads inline coordinates and explicit false from action bodies', () => {
    for (const [body, type, fields] of [
      ['return dialogObject:activateBlock(-10, 20, -30, false)', 'npc_activate_block', { X: -10, Y: 20, Z: -30, STATE: 'false' }],
      ['return dialogObject:activateBlockSwitch(-10, 20, -30)', 'npc_activate_block', { X: -10, Y: 20, Z: -30, STATE: 'toggle' }],
      ['return dialogObject:moveTo(-10, 20, -30)', 'npc_move_to', { X: -10, Y: 20, Z: -30 }],
    ] as const) {
      const action = importAction(body, { codes: type === 'npc_move_to' ? [-1] : [0, -1] });
      assert.equal(action.type, type);
      assert.deepEqual(action.fields, fields);
    }
  });

  it('resolves positional bindings in actual call order, not formal-name guesses', () => {
    const action = importAction('return dialogObject:activateBlock(second, third, first, enabled)', {
      formals: ', first, second, third, enabled', args: '30, -10, 20, false',
    });
    assert.deepEqual(action.fields, { X: -10, Y: 20, Z: 30, STATE: 'false' });
  });

  it('retains global coordinate variable references and their numeric values', () => {
    const action = importAction('return dialogObject:moveTo(xPos, yPos, zPos)', {
      globals: 'xPos = -10\nyPos = 20\nzPos = 30',
      codes: [-1],
    });
    assert.deepEqual(action.fields, { X: -10, Y: 20, Z: 30 });
    assert.equal(action.inputs.X_VAR.block.fields.NAME, 'xPos');
    assert.equal(action.inputs.Y_VAR.block.fields.NAME, 'yPos');
    assert.equal(action.inputs.Z_VAR.block.fields.NAME, 'zPos');
  });

  it('keeps the actual gravity value when there are no bound arguments', () => {
    assert.deepEqual(importAction('return dialogObject:giveGravity(false)').fields, { STATE: 'false' });
    assert.deepEqual(importAction('return dialogObject:giveGravity(true)').fields, { STATE: 'true' });
    assert.deepEqual(importAction('return dialogObject:giveGravity(state)', { formals: ', state', args: 'false' }).fields, { STATE: 'false' });
  });

  it('rejects unknown, unbound, non-integer and overflowing position arguments', () => {
    for (const body of [
      'return dialogObject:moveTo(1, 2)',
      'return dialogObject:moveTo(missing, 2, 3)',
      'return dialogObject:moveTo(-2147483649, 2, 3)',
      'return dialogObject:moveTo(2147483648, 2, 3)',
      'return dialogObject:activateBlock(1, 2, 3, 0)',
      'return dialogObject:giveGravity()',
      'return dialogObject:giveGravity(1)',
    ]) assert.throws(() => importAction(body), /imported|Imported/);
    assert.throws(() => importAction('return dialogObject:moveTo(x, 2, 3)', { formals: ', x' }), /argument count/);
    assert.throws(() => importAction('return dialogObject:moveTo(x, 2, 3)', { globals: 'x = 1.5' }), /int range/);
    assert.throws(() => importAction('return dialogObject:moveTo(x, 2, 3)', { globals: 'x = "12"' }), /int range/);
    assert.deepEqual(importAction('return dialogObject:moveTo(-2147483648, 0, 2147483647)', { codes: [-1] }).fields, { X: -2147483648, Y: 0, Z: 2147483647 });
    assert.deepEqual(importAction('return dialogObject:activateBlock(1, 2, 3, true)').fields, { X: 1, Y: 2, Z: 3, STATE: 'true' });
  });

  it('accepts legal Lua names without inheriting JavaScript object properties', () => {
    assert.equal(importAction('return 0', { name: '__proto__' }).fields.NAME, '__proto__');
    const action = importAction('return dialogObject:moveTo(constructor, __proto__, toString)', {
      globals: 'constructor = 1\n__proto__ = 2\ntoString = 3',
      codes: [-1],
    });
    assert.deepEqual(action.fields, { X: 1, Y: 2, Z: 3 });
    assert.equal(action.inputs.X_VAR.block.fields.NAME, 'constructor');
  });

  it('retains quest completion and reward values instead of classifying it as a gift', () => {
    const action = importAction('local player = dialogObject:getOwnName()\n_questSet(player, "delivery", "complete", 4)\ndialogObject:getEntity():setCredits(dialogObject:getEntity():getCredits() + 50)\ndialogObject:giveType(12, 3)\nreturn 0', { codes: [0] });
    assert.equal(action.type, 'npc_quest_complete');
    assert.deepEqual(action.fields, { QUEST_ID: 'delivery', REWARD_CREDITS: 50, REWARD_ITEM: 12, REWARD_COUNT: 3 });
    assert.deepEqual(action.next.block.fields, { TEXT: 'Success', MS: 100 });
  });

  it('rejects a legacy paid block grant instead of converting its purchase into item removal', () => {
    assert.throws(() => importAction('local ps = dialogObject:getEntity()\nps:setCredits(ps:getCredits() - 50)\ndialogObject:giveType(12, 3)\nreturn 0'), /UNSUPPORTED_IMPORTED_PAID_BLOCK_GRANT/);
  });

  const legacyCases: Array<[string, string, Record<string, unknown>]> = [
    ['_memSet(player, "quest:q:status", "active")\n_memSet(player, "quest:q:step", 3)\nreturn 0', 'npc_quest_start', { QUEST_ID: 'q', STEP: 3 }],
    ['_memSet(player, "quest:q:status", "complete")\nreturn 0', 'npc_quest_complete', { QUEST_ID: 'q', REWARD_CREDITS: 0, REWARD_ITEM: 0, REWARD_COUNT: 0 }],
    ['_memSet(player, "quest:q:status", "failed")\nreturn 0', 'npc_quest_fail', { QUEST_ID: 'q' }],
    ['_questSet(player, "q", "active", 3)\nreturn 0', 'npc_quest_start', { QUEST_ID: 'q', STEP: 3 }],
    ['_questSet(player, "q", "complete", 3)\nreturn 0', 'npc_quest_complete', { QUEST_ID: 'q', REWARD_CREDITS: 0, REWARD_ITEM: 0, REWARD_COUNT: 0 }],
    ['_memSet(player, "key", -3.5)\nreturn 0', 'npc_memory_set', { KEY: 'key', MODE: 'number', VALUE: '-3.5' }],
    ['_memSet(player, "key", counter + 1)\nreturn 0', 'npc_memory_set', { KEY: 'key', MODE: 'raw', VALUE: 'counter + 1' }],
    [String.raw`_memSet(player, "key", "a\010b\\n")`, 'npc_memory_set', { KEY: 'key', MODE: 'text', VALUE: 'a\nb\\n' }],
    ['_repAdd(player, "guild", -3)\nreturn 0', 'npc_rep_add', { NPC_ID: 'guild', DELTA: -3 }],
    ['_cooldownSet(player, "daily", 1500)\nreturn 0', 'npc_cooldown_set', { ACTION_ID: 'daily', DURATION_SEC: 1.5 }],
    ['_flagSet(player, "ready", false)\nreturn 0', 'npc_flag_set', { FLAG_NAME: 'ready', VALUE: 'false' }],
    ['local credits = ps:getCredits()\nif credits >= 50 then return 0 end\nreturn -1', 'npc_check_credits', { AMOUNT: 50 }],
    ['local val = ps:getMaxHealth()\nif val < 90 then return 0 end\nreturn -1', 'npc_check_player_value', { VALUE_TYPE: 'maxHealth', OP: '<', VALUE: 90 }],
    ['local ok = dialogObject:isConverationPartnerInTeam()\nif ok == false then return 0 end\nreturn -1', 'npc_check_flag', { FLAG: 'inTeam', EXPECT: 'false' }],
    ['local ok = ps:isCreativeModeEnabled()\nif ok == true then return 0 end\nreturn -1', 'npc_check_flag', { FLAG: 'creative', EXPECT: 'true' }],
    ['ps:setCredits(ps:getCredits() + 37)\nreturn 0', 'npc_give_credits', { AMOUNT: 37 }],
  ];
  for (const [body, type, fields] of legacyCases) {
    it('preserves legacy ' + type + ': ' + body.split('\n')[0], () => {
      const linear = ['npc_quest_start', 'npc_quest_complete', 'npc_quest_fail', 'npc_memory_set', 'npc_rep_add', 'npc_cooldown_set', 'npc_flag_set'].includes(type);
      const action = importAction(body, { codes: linear ? [0] : [0, -1] });
      assert.equal(action.type, type);
      assert.deepEqual(action.fields, fields);
      if (linear) assert.deepEqual(action.next.block.fields, { TEXT: 'Success', MS: 100 });
      if (type.startsWith('npc_check_')) {
        assert.deepEqual(action.inputs.THEN.block.fields, { TEXT: 'Success', MS: 100 });
        assert.deepEqual(action.inputs.ELSE.block.fields, { TEXT: 'Failure', MS: 200 });
      }
    });
  }

  it('distinguishes quest updates from initial starts in both recognized formats', () => {
    for (const body of ['_questSet(player, "q", "active", 2)', '_memSet(player, "quest:q:status", "active")\n_memSet(player, "quest:q:step", 2)']) {
      const action = importAction(body, { wait: 'Updating quest', codes: [0] });
      assert.equal(action.type, 'npc_quest_set_step');
      assert.deepEqual(action.fields, { QUEST_ID: 'q', STEP: 2 });
      assert.deepEqual(action.next.block.fields, { TEXT: 'Success', MS: 100 });
    }
  });

  it('decodes actual string action arguments, including commas, braces and escaped quotes', () => {
    const encoded = String.raw`"part,}a\"b\010c\\n"`;
    for (const [method, type, field] of [
      ['callTutorial', 'npc_call_tutorial', 'NAME'],
      ['destroyShip', 'npc_destroy_ship', 'UID'],
      ['setConversationState', 'npc_set_conv_state', 'STATE'],
    ]) {
      for (const [body, options] of [
        [`local unrelated = "not the argument"\nreturn dialogObject:${method}(${encoded})`, {}],
        [`return dialogObject:${method}(arg)`, { formals: ', arg', args: encoded }],
        [`return dialogObject:${method}(setting)`, { globals: `setting = ${encoded}` }],
      ] as const) {
        const action = importAction(body, { ...options, codes: method === 'destroyShip' ? [1, -1] : [0] });
        assert.equal(action.type, type);
        assert.equal(action.fields[field], 'part,}a"b\nc\\n');
      }
      assert.equal(importAction(`return dialogObject:${method}("")`, { codes: method === 'destroyShip' ? [1, -1] : [0] }).fields[field], '');
      assert.throws(() => importAction(`return dialogObject:${method}()`), /string action arity/);
      assert.throws(() => importAction(`return dialogObject:${method}(unknown)`), /Unsupported dialog text expression/);
      assert.throws(() => importAction(`return dialogObject:${method}(arg)`, { formals: ', arg' }), /argument count/);
      assert.throws(() => importAction(`return dialogObject:${method}(numeric)`, { globals: 'numeric = 42' }), /string/);
    }
  });

  it('does not infer a string action solely from a misleading function name', () => {
    for (const name of ['someTutorial', 'destroyshipStatus']) {
      assert.equal(importAction('return 0', { name }).type, 'npc_custom_hook');
    }
  });

  it('imports native notification types and ordered placeholders without losing escapes', () => {
    for (const [code, type] of [[0, 'simple'], [1, 'info'], [2, 'warn'], [3, 'error']] as const) {
      const body = String.raw`ps:sendServerMessage(luajava.newInstance("org.schema.schine.network.server.ServerMessage", dialogObject:format("100%% %s %s\010\\n", dialogObject:getOwnName(), dialogObject:getOwnName()), CODE, ps:getId()))`.replace('CODE', String(code));
      const imported = importAction(body, { codes: [0] });
      assert.deepEqual(imported.fields, { TYPE: type, TEXT: '100% {self} {self}\n\\n' });
      assert.deepEqual(imported.next.block.fields, { TEXT: 'Success', MS: 100 });
    }
    for (const call of [
      '"org.schema.schine.network.server.ServerMessage", dialogObject:format("x"), 8, ps:getId()',
      '"org.schema.schine.network.server.ServerMessage", dialogObject:format("x"), 1',
      '"org.schema.schine.network.server.ServerMessage", dialogObject:format("x")',
      '"org.schema.schine.network.server.ServerMessage", rawText, 1, ps:getId()',
    ]) assert.throws(() => importAction('ps:sendServerMessage(luajava.newInstance(' + call + '))'), /Unsupported imported server message/);
    assert.throws(() => importAction('ps:sendServerMessage(message)'), /Unsupported imported server message constructor/);
    assert.throws(() => importAction('local message = luajava.newInstance("org.schema.schine.network.server.ServerMessage", dialogObject:format("x"), 1)\nps:sendServerMessage(message)'), /Unsupported imported server message receiver/);
  });

  it('preserves explicit empty display text for imported live-value and sequence blocks', () => {
    for (const [name, body, type] of [
      ['sayAutoHook_empty', 'return 0', 'npc_say'],
      ['sayValueHook_health_empty', 'return 0', 'npc_say_value'],
      ['getInfoHook_health_empty', 'return 0', 'npc_get_info'],
      ['getRepHook_empty', '_repGet(player, "guild")\nreturn 0', 'npc_get_rep'],
      ['getStockHook_empty', '_stockGet("shop", 12)\nreturn 0', 'npc_get_stock'],
      ['getWorldHook_empty', '_worldGet("weather", "sunny")\nreturn 0', 'npc_get_world'],
      ['cooldownRemainingHook_empty', '_cooldownRemaining(player, "daily")\nreturn 0', 'npc_get_cooldown_remaining'],
    ]) {
      const action = importAction(body, { name, wait: '', codes: [0] });
      assert.equal(action.type, type);
      assert.equal(action.fields.TEXT, '');
    }
    assert.equal(importAction('return -1', { name: 'sayAutoHook_nontrivial' }).type, 'npc_custom_hook');
  });

  it('retains the current wait predicate instead of inventing a missing condition', () => {
    const action = importAction('local _c = ready\nif _c then return 0 end\nreturn -1', { name: 'waitUntilHook_current', wait: '' });
    assert.equal(action.type, 'npc_wait_until');
    assert.equal(action.fields.WAIT, '');
    assert.equal(action.inputs.COND.block.fields.EXPR, 'ready');
    assert.throws(() => importAction('return -1', { name: 'waitUntilHook_broken' }), /Unsupported imported wait condition/);
  });

  it('does not create blank world keys or synthetic quest offers from unsupported bodies', () => {
    for (const name of ['worldGetHook_unknown', 'getWorldHook_unknown']) {
      assert.throws(() => importAction('return 0', { name }), /Unsupported imported world lookup/);
    }
    for (const step of ['-1', '1.5']) {
      const action = importAction(`_questSet(player, "delivery", "active", ${step})\nreturn 0`);
      assert.equal(action.type, 'npc_custom_hook');
      assert.ok(action.fields.BODY.includes(step));
    }
  });

  it('retains omitted optional rewards as zero without inventing item, reputation or flag grants', () => {
    const action = importAction('return 0', { name: 'questRewardHook_empty', codes: [0] });
    assert.deepEqual(action.fields, { SUCCESS: 'Success', CREDITS: 0, ITEM: 0, COUNT: 0, NPC_ID: '', REP_DELTA: 0, FLAG_NAME: '', FLAG_VALUE: 'true' });
  });

  it('does not turn unresolved stock identifiers or prices into an empty shop or a free sale', () => {
    for (const [name, body] of [
      ['stockInitHook_raw', '_stockInit(shop, 12, 4)'],
      ['stockSellHook_raw', '_stockTake(shop, 12, 4)'],
      ['stockAddHook_raw', '_stockAdd(shop, 12, 4)'],
      ['checkStockHook_raw', 'if _stockGet(shop, 12) >= 4 then return 0 end\nreturn -1'],
    ]) {
      const action = importAction(body, { name });
      assert.equal(action.type, 'npc_custom_hook');
      assert.equal(action.fields.BODY, body);
    }
    assert.throws(() => importAction('_stockTake("shop", 12, 4)\nreturn 0', { name: 'stockSellHook_raw' }), /Unsupported imported stock price/);
  });

  it('checks both stock reset statements and their complete positional bindings', () => {
    for (const [item, quantity] of [['9007199254740992', '1'], ['1', '9007199254740992']]) {
      assert.throws(() => importAction(`_stockSet("shop", ${item}, ${quantity})`, { name: 'stockResetHook_fixture' }), /stock reset numbers/);
    }
    const insert = '"INSERT INTO npc_shop_stock(shop_id,item_type,quantity) VALUES(?,?,?)", "shop", 12, 10';
    const update = '"UPDATE npc_shop_stock SET quantity=? WHERE shop_id=? AND item_type=?", 10, "shop", 12';
    const reset = (first: string, second: string) => importAction(`_dbExec(${first})\n_dbExec(${second})\nreturn 0`, { name: 'stockResetHook_fixture', codes: [0] });
    assert.deepEqual(reset(insert, update).fields, { SHOP_ID: 'shop', ITEM_TYPE: 12, QTY: 10 });
    assert.deepEqual(reset(insert, update).next.block.fields, { TEXT: 'Success', MS: 100 });
    assert.equal(reset(insert.replace(', 10', ', 0'), update.replace(', 10', ', 0')).fields.QTY, 0);
    assert.throws(() => importAction(`_dbExec(${insert})`, { name: 'stockResetHook_fixture' }), /stock reset calls/);
    for (const [first, second, diagnostic] of [
      [insert + ', 99', update, /stock reset calls/],
      [insert, update + ', 99', /stock reset calls/],
      [insert.replace('INSERT', 'REPLACE'), update, /stock reset SQL/],
      [insert, update.replace('UPDATE', 'REPLACE'), /stock reset SQL/],
      [insert.replace(', 12', ', item'), update, /stock reset numbers/],
      [insert.replace(', 10', ', qty'), update, /stock reset numbers/],
      [insert.replace(', 12', ', 9007199254740992'), update, /stock reset numbers/],
      [insert.replace(', 10', ', 9007199254740992'), update, /stock reset numbers/],
      [insert, update.replace('"shop"', '"different"'), /stock reset bindings/],
      [insert, update.replace(', 12', ', 13'), /stock reset bindings/],
      [insert, update.replace(', 10', ', 11'), /stock reset bindings/],
    ] as const) assert.throws(() => reset(first, second), diagnostic);
  });

  it('decodes escaped shop identifiers in each literal stock operation', () => {
    for (const [name, body] of [
      ['stockInitHook_fixture', String.raw`_stockInit("a\"b", 12, 4)`],
      ['stockSellHook_fixture', String.raw`_stockTake("a\"b", 12, 4); if ps:getCredits() < 10 then return 1 end`],
      ['stockAddHook_fixture', String.raw`_stockAdd("a\"b", 12, 4)`],
      ['checkStockHook_fixture', String.raw`if _stockGet("a\"b", 12) >= 4 then return 0 end`],
    ]) assert.equal(importAction(body, { name, codes: /stockInitHook_|stockAddHook_/.test(name) ? [0] : name === 'stockSellHook_fixture' ? [0, 1] : [0, -1] }).fields.SHOP_ID, 'a"b');
    assert.throws(() => importAction('_stockTake("shop", 12, 4); if ps:getCredits() < 10 then return -1 end', { name: 'stockSellHook_fixture' }), /UNSUPPORTED_NATIVE_RESULT: npc_stock_sell\/-1/);
    assert.throws(() => importAction('_stockTake("shop", 12, 4); if ps:getCredits() < 1.5 then return -1 end', { name: 'stockSellHook_fixture' }), /stock price/);
  });

  it('imports legacy cooldown deletion without losing escaped action IDs', () => {
    const action = importAction(String.raw`_dbExec("DELETE FROM npc_cooldowns WHERE player=? AND action_id=?", player, "daily\"special")`, { name: 'legacyDeletion', codes: [0] });
    assert.equal(action.type, 'npc_cooldown_clear');
    assert.equal(action.fields.ACTION_ID, 'daily"special');
  });
  it('retains absent reaction paths instead of creating synthetic dialog nodes', () => {
    const action = importAction('if _questStatus(player, "q") == "complete" then return 0 end\nreturn -1', { reactions: false });
    assert.equal(action.type, 'npc_quest_require_status');
    assert.equal(action.inputs, undefined);
  });
  it('refuses incompatible result paths for success-only storage actions', () => {
    for (const codes of [[0, -1], [-1]]) {
      assert.throws(() => importAction('_memSet(player, "key", 1)\nreturn 0', { codes }), /UNSUPPORTED_LINEAR_RESULTS/);
    }
    assert.equal(importAction('_memSet(player, "key", 1)\nreturn 0', { reactions: false }).next, undefined);
  });

  it('checks unsupported action signatures rather than inventing fields', () => {
    for (const [name, body, diagnostic] of [
      ['giveTypeHook_invalid', 'return 0', /item grant/],
      ['giveTypeHook_invalid', 'return dialogObject:giveType(12)', /item grant/],
      ['giveTypeHook_invalid', 'return dialogObject:giveType(item, 2)', /item grant/],
      ['checkValueHook_', 'return 0', /player value/],
      ['checkValueHook_unknown_test', 'if val >= 4 then return 0 end', /player value/],
      ['checkFlagHook_invalid', 'if unknown == true then return 0 end', /flag check/],
      ['checkFlagHook_invalid', 'if dialogObject:isConverationPartnerInTeam() then return 0 end', /flag check/],
      ['checkCreditsHook_invalid', 'return 0', /credit check/],
      ['sayValueHook_unknown_test', 'return 0', /live value/],
      ['giveMetaItemHook_invalid', 'return 0', /native item call/],
      ['checkInvHook_invalid', 'if total >= 1 then return 0 end', /inventory check/],
      ['checkInvHook_invalid', 'if inv:getType(i) == 12 then return 0 end', /inventory check/],
      ['sqliteGetHook_invalid', 'local v = (_dbGet("SELECT score FROM players WHERE player=?", player))', /SQLite lookup/],
      ['sqliteGetHook_invalid', 'return (_dbGet("SELECT score FROM players WHERE player=?", player) or 0)', /SQLite lookup/],
      ['cooldownClearHook_invalid', 'return 0', /cooldown deletion/],
    ] as const) assert.throws(() => importAction(body, { name }), diagnostic);
  });

  it('reads current player-value comparisons from the getter, not the guard operator or function name', () => {
    for (const [getter, type] of [['getCredits', 'credits'], ['getHealth', 'health'], ['getMaxHealth', 'maxHealth'], ['getFactionId', 'factionId'], ['getSectorId', 'sectorId']]) {
      const action = importAction(`if (dialogObject:getEntity() ~= nil and dialogObject:getEntity():${getter}() >= 42) then return 0 end\nreturn -1`, { name: 'checkValueHook_fixture' });
      assert.deepEqual(action.fields, { VALUE_TYPE: type, OP: '>=', VALUE: 42 });
      assert.equal(action.inputs.THEN.block.fields.TEXT, 'Success');
      assert.equal(action.inputs.ELSE.block.fields.TEXT, 'Failure');
    }
    const credits = importAction('local ps = dialogObject:getEntity()\nif ps ~= nil and ps:getCredits() >= 42 then return 0 end\nreturn -1', { name: 'checkCreditsHook_fixture' });
    assert.equal(credits.fields.AMOUNT, 42);
    assert.equal(credits.inputs.THEN.block.fields.TEXT, 'Success');
    assert.equal(credits.inputs.ELSE.block.fields.TEXT, 'Failure');
  });

  it('preserves cooldown polarity and rejects opaque reset arguments as specialized resets', () => {
    assert.equal(importAction('if not _cooldownActive(player, "daily") then return 0 end\nreturn -1').fields.STATE, 'expired');
    assert.equal(importAction('if _cooldownActive(player, "daily") then return 0 end\nreturn -1').fields.STATE, 'active');
    assert.equal(importAction('_repSet(player, npc, 0)').type, 'npc_custom_hook');
    const action = importAction('if _worldGetNumber("weather", 0) >= 5 then return 0 end\nreturn -1');
    assert.equal(action.fields.OP, '>= num');
    assert.equal(action.fields.VALUE, '5');
  });

  it('preserves migrated literal families when their imported source explicitly belongs to the legacy profile', () => {
    const cases: readonly [string, string, string, Record<string, unknown>][] = [
      ['repResetHook_guild', '_repSet(player, "guild", 0)\nreturn 0', 'npc_rep_reset', { NPC_ID: 'guild' }],
      ['repSetHook_guild', '_repSet(player, "guild", -2)\nreturn 0', 'npc_rep_set', { NPC_ID: 'guild', VALUE: -2 }],
      ['stockResetHook_shop', '_stockSet("shop", 488, 0)\nreturn 0', 'npc_stock_reset', { SHOP_ID: 'shop', ITEM_TYPE: 488, QTY: 0 }],
      ['worldSetHook_event', '_worldSet("event", "storm")\nreturn 0', 'npc_world_set', { KEY: 'event', VALUE: 'storm' }],
    ];
    for (const [name, body, type, fields] of cases) {
      const action = importAction(body, { name, codes: [0] });
      assert.equal(action.type, type); assert.deepEqual(action.fields, fields);
      assert.equal(JSON.parse(action.data).persistenceProfile, 'legacy-v1');
      assert.equal(action.next.block.fields.TEXT, 'Success');
    }
  });

  it('resolves sale prices and item grants from zero, positional and global bindings', () => {
    for (const [args, price] of [['0', 0], ['42', 42], ['laserPrice', 12]] as const) {
      const sale = importAction('return dialogObject:giveLaserWeapon(cost)', { formals: ', cost', args, globals: 'laserPrice = 12' });
      assert.equal(sale.type, 'npc_sell_item');
      assert.deepEqual(sale.fields, { ITEM: 'laser', PRICE: price });
      if (args === 'laserPrice') assert.equal(sale.inputs.PRICE_VAR.block.fields.NAME, 'laserPrice');
      else assert.equal(sale.inputs.PRICE_VAR, undefined);
      assert.equal(sale.inputs.SOLD.block.fields.TEXT, 'Success');
      assert.equal(sale.inputs.NO_CREDITS.block.fields.TEXT, 'Failure');
    }
    const grant = importAction('return dialogObject:giveType(item, count)', {
      formals: ', count, item', args: '3, itemId', globals: 'itemId = 12',
    });
    assert.deepEqual(grant.fields, { TYPE_ID: 12, COUNT: 3 });
    assert.throws(() => importAction('return dialogObject:moveTo(x, 2, 3)', { formals: ', x, ...' }), /Unbound imported coordinate/);
  });

  it('does not turn a negated position predicate into an affirmative position check', () => {
    const body = 'if not dialogObject:isAtBlock(-1, 2, -3) then return 0 end\nreturn -1';
    const action = importAction(body);
    assert.equal(action.type, 'npc_custom_hook');
    assert.equal(action.fields.BODY, body);
  });
});
