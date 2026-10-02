import assert from 'node:assert/strict';
import { emitJdbcRuntime } from '../src/db/JdbcRuntime.js';
import { emitIdentityProfileGuard, emitPlayerIdentity } from '../src/db/PersistenceIdentity.js';
import { emitProjectScope, validatePersistenceScope } from '../src/db/PersistenceScope.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { columnDefinition, schemaColumns, sqlIdentifier } from '../src/db/SqlSchema.js';



import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }


describe('Persistent schema and JDBC contracts', () => {
  it('requires explicit canonical project/module IDs without filename or NPC defaults', () => {
    for (const value of [undefined, null, false, '', 7]) assert.throws(() => validatePersistenceScope(value), /PERSISTENCE_SCOPE_REQUIRED/);
    for (const name of ['projectId', 'moduleId']) {
      for (const value of [undefined, false, 7, '', 'Upper', ' padded', 'a-b', 'a.b', '_a', 'é', 'x'.repeat(49)]) {
        assert.throws(() => validatePersistenceScope({ projectId: 'project', moduleId: 'module', [name]: value }), /INVALID_PERSISTENCE_SCOPE/);
      }
    }
    const scope = { projectId: '1' + '_'.repeat(47), moduleId: 'm' };
    assert.deepEqual(validatePersistenceScope(scope), scope);
    assert.notEqual(validatePersistenceScope(scope), scope);
    assert.match(emitProjectScope(scope), /UNVERSIONED_PROJECT_SCHEMA/);
    resetState(); generationContext.state.rootVar = generationContext.makeNode('Root');
    assert.doesNotMatch(generationContext.emitLua('no-storage'), /NPCC_PERSISTENCE_SCOPE/);
    generationContext.state.usesQuestTable = true;
    assert.throws(() => generationContext.emitLua('no-default'), /PERSISTENCE_SCOPE_REQUIRED/);
  });
  it('retains stable scope IDs through Lua imports and rejects ambiguous or invalid metadata', () => {
    resetState(); generationContext.state.rootVar = generationContext.makeNode('Root'); generationContext.state.usesQuestTable = true;
    const lua = generationContext.emitLua('filename-one', { projectId: 'campaign', moduleId: 'chapter_1' });
    const fields = parseLuaToBlocklyState(lua).blocks.blocks[0].fields;
    assert.equal(fields.PROJECT_ID, 'campaign'); assert.equal(fields.MODULE_ID, 'chapter_1');
    assert.equal(generationContext.emitLua('filename-two', { projectId: 'campaign', moduleId: 'chapter_1' }).split('-- HSQLDB')[1], lua.split('-- HSQLDB')[1]);
    assert.throws(() => parseLuaToBlocklyState('-- NPCC_PERSISTENCE_SCOPE_V1 campaign chapter_1\n' + lua), /AMBIGUOUS_PERSISTENCE_SCOPE/);
    for (const marker of ['campaign', 'campaign chapter_1 extra', 'INVALID chapter_1']) {
      assert.throws(() => parseLuaToBlocklyState(lua.replace('NPCC_PERSISTENCE_SCOPE_V1 campaign chapter_1', 'NPCC_PERSISTENCE_SCOPE_V1 ' + marker)), /INVALID_PERSISTENCE_SCOPE/);
    }
  });
  it('uses native player identity without NPC name fallbacks and preserves unclassified legacy rows', () => {
    const identity = emitPlayerIdentity();
    assert.match(identity, /player:getUniqueIdentifier\(\)/);
    assert.doesNotMatch(identity, /getOwnName|getConverationPartner|UUID/);
    const profile = emitIdentityProfileGuard();
    assert.match(profile, /LEGACY_PERSISTENCE_RECONCILIATION_REQUIRED/);
    assert.doesNotMatch(profile, /DROP|DELETE|UPDATE SET/);
    const custom = emitIdentityProfileGuard(['custom', 'CUSTOM', 'npc_quests']);
    assert.equal(custom.split('"CUSTOM"').length - 1, 1);
    assert.equal(custom.split('"NPC_QUESTS"').length - 1, 1);
    assert.throws(() => emitIdentityProfileGuard(['bad.name']), /INVALID_SQL_IDENTIFIER/);
    assert.throws(() => emitIdentityProfileGuard(['NPC_CREATOR_IDENTITY_CONTRACT']), /RESERVED_PERSISTENCE_TABLE/);
  });
  it('quotes identifiers with the existing HSQLDB case-folding contract', () => {
    assert.equal(sqlIdentifier('mixed_Name'), '"MIXED_NAME"');
    assert.equal(sqlIdentifier('_' + 'a'.repeat(127)).length, 130);
    for (const value of [null, 7, '', 'x'.repeat(129), 'a.b', 'x; DROP TABLE quests', '"x"', 'a-b', 'é']) {
      assert.throws(() => sqlIdentifier(value as string), /INVALID_SQL_IDENTIFIER/);
    }
  });
  it('accepts only declarative types and literal defaults', () => {
    for (const value of ['TEXT', 'LONGVARCHAR', 'INTEGER NOT NULL DEFAULT 0', 'BIGINT DEFAULT -42',
      'SMALLINT', 'TINYINT', 'BOOLEAN DEFAULT FALSE', 'BOOLEAN DEFAULT TRUE', 'REAL DEFAULT -1.5',
      'DOUBLE DEFAULT NULL', 'VARCHAR(255) PRIMARY KEY', "VARCHAR(32) DEFAULT 'none'", "TEXT DEFAULT 'it''s, (safe)'", 'TEXT UNIQUE']) {
      const expected = value.replace(/^TEXT\b/, 'LONGVARCHAR').replace('NOT NULL DEFAULT 0', 'DEFAULT 0 NOT NULL');
      assert.equal(columnDefinition(' ' + value + ' '), expected);
    }
    for (const value of [null, '', 'JSON', 'VARCHAR(0)', 'INTEGER); DROP TABLE t; --', 'INTEGER DEFAULT random()', "TEXT DEFAULT 'broken", 'TEXT /* comment */', 'TEXT DEFAULT NULL UNION SELECT 1']) {
      assert.throws(() => columnDefinition(value as string), /INVALID_SQL_COLUMN_DEFINITION/);
    }
  });
  it('parses composite keys, literal commas and SQL escaped quotes without raw SQL interpolation', () => {
    assert.equal(schemaColumns("player VARCHAR(255) NOT NULL, key TEXT DEFAULT 'it''s, (safe)', PRIMARY KEY(player, key)"),
      '"PLAYER" VARCHAR(255) NOT NULL, "KEY" LONGVARCHAR DEFAULT \'it\'\'s, (safe)\', PRIMARY KEY ("PLAYER", "KEY")');
    assert.equal(schemaColumns('id INTEGER PRIMARY KEY'), '"ID" INTEGER PRIMARY KEY');
    assert.equal(schemaColumns("value TEXT DEFAULT ''"), '"VALUE" LONGVARCHAR DEFAULT \'\'');
    for (const value of [null, 'a'.repeat(16385), '', ',', 'name', 'x TEXT,', 'x VARCHAR((20))', 'x TEXT)', 'x VARCHAR(20', "x TEXT DEFAULT 'lost", 'x TEXT, primary key(nope)', 'PRIMARY KEY(x)']) {
      assert.throws(() => schemaColumns(value as string), /INVALID_SQL_/);
    }
    assert.throws(() => schemaColumns('x INTEGER, X TEXT'), /DUPLICATE_SQL_COLUMN/);
  });
  it('accepts its canonical quoted schema output without changing SQL string defaults', () => {
    const source = 'player VARCHAR(255), value TEXT DEFAULT \'say "Hello", it\'\'s (fine)\', PRIMARY KEY(player)';
    const canonical = schemaColumns(source);
    assert.equal(schemaColumns(canonical), canonical);
    for (const invalid of ['"mixed" TEXT', '"X""Y" TEXT', 'x TEXT, PRIMARY KEY("mixed")']) {
      assert.throws(() => schemaColumns(invalid), /INVALID_SQL_/);
    }
  });
  it('restores custom HSQLDB declarations alongside ordered actions during Lua import', () => {
    resetState(); generationContext.state.rootVar = generationContext.makeNode('Root');
    const cols = 'player VARCHAR(255) NOT NULL, score INTEGER DEFAULT 0, note TEXT DEFAULT \'it\'\'s, (safe)\', PRIMARY KEY(player)';
    generationContext.state.dbTables.set('custom', { cols });
    const lua = generationContext.emitLua('custom', { projectId: 'fixture', moduleId: 'main' });
    const imported = parseLuaToBlocklyState(lua).blocks.blocks;
    assert.equal(imported[0].type, 'npc_greeting');
    assert.deepEqual(imported[1].fields, { TABLE: 'CUSTOM', COLS: schemaColumns(cols) });
    assert.equal(imported[1].type, 'npc_sqlite_table');
  });
  it('emits scoped connections, typed nil-aware binding and cleanup in the shared runtime', () => {
    const lua = emitJdbcRuntime('openFixture()');
    assert.match(lua, /return openFixture\(\)/);
    assert.match(lua, /select\("#", \.\.\.\)/);
    assert.doesNotMatch(lua, /ipairs\(args\)|setObject/);
    assert.match(lua, /for i = #resources, 1, -1/);
    assert.match(lua, /return ps:executeUpdate\(\)/);
  });
  it('validates custom schemas before emitting Lua and has a valid quest default', () => {
    resetState();
    generationContext.state.rootVar = generationContext.makeNode('Root');
    generationContext.state.usesQuestTable = true;
    generationContext.state.dbTables.set('custom', { cols: 'player VARCHAR(255) PRIMARY KEY, done BOOLEAN DEFAULT FALSE' });
    const lua = generationContext.emitLua('schema', { projectId: 'fixture', moduleId: 'main' });
    assert.match(lua, /DEFAULT 'none'/);
    assert.doesNotMatch(lua, /DEFAULT ''none''|local _npcDb\s*=|_npcDb:prepareStatement/);
    assert.match(lua, /CREATE CACHED TABLE IF NOT EXISTS \\"CUSTOM\\"/);
    generationContext.state.dbTables.set('custom', { cols: 'x INTEGER); DROP TABLE npc_quests; --' });
    assert.throws(() => generationContext.emitLua('bad-schema', { projectId: 'fixture', moduleId: 'main' }), /INVALID_SQL_SCHEMA/);
    generationContext.state.dbTables.clear();
    generationContext.state.dbTables.set('x"; injected=true --', { cols: 'id INTEGER' });
    assert.throws(() => generationContext.emitLua('bad-name', { projectId: 'fixture', moduleId: 'main' }), /INVALID_SQL_IDENTIFIER/);
  });
});

function block(type: string, fields: Record<string, unknown> = {}, inputs: Record<string, any> = {}, next: any = null): any {
  // This corpus preserves legacy expression/default semantics; typed mutations have an independent native corpus.
  return { type, data: JSON.stringify({ persistenceProfile: 'legacy-v1', conditionProfile: 'legacy-v1', displayProfile: 'legacy-v1' }), getFieldValue: (name: string) => fields[name], getInputTargetBlock: (name: string) => inputs[name],
    getNextBlock: () => next, isEnabled: () => true, getCommentText: () => '' };
}

function action(input: any) {
  resetState();
  generationContext.state.rootVar = generationContext.makeNode('Root');
  const node = generationContext.getNode(generationContext.processActionBlock(input, generationContext.state.rootVar));
  generationContext.getNode(generationContext.state.rootVar).choices.push({ label: 'Action', targetVarName: node.varName });
  const body = [...generationContext.state.hooks.values()].map(hook => hook.body.join('\n')).join('\n');
  assert.doesNotMatch(body, /getOwnName/);
  return { node, body };
}

describe('Player-key propagation through persistence authoring', () => {
  it('uses player keys consistently in every built-in persistent condition, including omitted optional fields', () => {
    for (const [type, expected] of [
      ['npc_cond_sqlite_value', '(_dbGetPlayerValue("quest_state", "done", _playerKey(dialogObject), 0) == 1)'],
      ['npc_cond_sqlite_exists', '(_dbHasPlayerRow("quest_state", _playerKey(dialogObject)) == true)'],
      ['npc_cond_sqlite_number', '(_dbGetPlayerNumber("quest_state", "step", _playerKey(dialogObject), 0) == 0)'],
      ['npc_cond_sqlite_text', '(_dbGetPlayerText("quest_state", "state", _playerKey(dialogObject), "") == "done")'],
      ['npc_cond_memory_number', '(_memGetNumber(_playerKey(dialogObject), "quest_step", 0) == 0)'],
      ['npc_cond_memory_text', '(_memGetText(_playerKey(dialogObject), "quest_state", "") == "done")'],
      ['npc_cond_memory_exists', '(_memHas(_playerKey(dialogObject), "quest_state") == true)'],
      ['npc_cond_quest_status', '(_questStatus(_playerKey(dialogObject), "intro_delivery") == "active")'],
      ['npc_cond_quest_step', '(_questStep(_playerKey(dialogObject), "intro_delivery") == 0)'],
      ['npc_cond_rep', '(_repGet(_playerKey(dialogObject), "trading_guild") >= 0)'],
      ['npc_cond_cooldown', '(_cooldownActive(_playerKey(dialogObject), "daily_delivery") == true)'],
      ['npc_cond_stock', '(_stockGet("guild_shop", 0) >= 1)'],
      ['npc_cond_flag_db', '(_flagGet(_playerKey(dialogObject), "first_visit") == true)'],
      ['npc_cond_world', '(_worldGet("guild_event_active", "") == "true")'],
      ['npc_cond_conv_state', '(dialogObject:getConversationState() == "")'],
      ['npc_cond_custom', '(false)'],
      ['npc_cond_flag', 'false'],
    ]) assert.equal(generationContext.buildConditionExpression(block(type)), expected);
    assert.equal(generationContext.buildConditionExpression(block('npc_cond_quest_status', { STATUS: '' })), '(_questStatus(_playerKey(dialogObject), "intro_delivery") == "none")');
    assert.equal(generationContext.buildConditionExpression(block('npc_cond_sqlite_exists', { EXPECT: 'false' })), '(_dbHasPlayerRow("quest_state", _playerKey(dialogObject)) == false)');
    assert.match(generationContext.buildConditionExpression(block('npc_cond_player_value', { VALUE_TYPE: 'unknown', OP: '==', VALUE: 7 })), /getCredits\(\) == 7/);
    assert.equal(generationContext.buildConditionExpression(block('npc_cond_world', { OP: '==num', VALUE: '0' })), '(_worldGetNumber("guild_event_active", 0) == 0)');
    const reference = block('npc_var_ref', { NAME: 'liveValue' });
    for (const type of ['npc_cond_sqlite_value', 'npc_cond_sqlite_number', 'npc_cond_sqlite_text', 'npc_cond_memory_number', 'npc_cond_memory_text']) {
      const result = generationContext.buildConditionExpression(block(type, {}, { VALUE_VAR: reference, DEFAULT_VAR: reference }));
      assert.match(result, /liveValue\) == liveValue/);
      assert.match(result, /_playerKey\(dialogObject\)/);
    }
  });
  it('retains omitted-field defaults without using an NPC name in action keys', () => {
    const fields = { NPC_ID: 'npc', ACTION_ID: 'daily', SHOP_ID: 'shop', FLAG_NAME: 'flag', KEY: 'key', QUEST_ID: 'quest' };
    for (const [type, expected] of [
      ['npc_rep_add', '_repAdd(player, "npc", 10)'], ['npc_rep_set', '_repSet(player, "npc", 0)'],
      ['npc_check_rep', '_repGet(player, "npc") >= 0'], ['npc_get_rep', '_repGet(player, "npc")'],
      ['npc_rep_reset', '_repSet(player, "npc", 0)'], ['npc_cooldown_set', '_cooldownSet(player, "daily", 86400000)'],
      ['npc_check_cooldown', 'if not _cooldownActive(player, "daily")'],
      ['npc_get_cooldown_remaining', '_cooldownRemaining(player, "daily")'],
      ['npc_cooldown_clear', 'player, "daily")'],
      ['npc_stock_init', '_stockInit("shop", 0, 0)'],
      ['npc_stock_add', '_stockAdd("shop", 0, 1)'], ['npc_check_stock', '_stockGet("shop", 0) >= 1'],
      ['npc_get_stock', '_stockGet("shop", 0)'], ['npc_stock_reset', '"shop", 0, 0)'],
      ['npc_flag_set', '_flagSet(player, "flag", false)'], ['npc_check_flag_db', '_flagGet(player, "flag") == true'],
      ['npc_world_get', '_worldGet("key", "")'], ['npc_get_world', '_worldGet("key", "")'],
      ['npc_check_world', '_worldGet("key", "") == "true"'],
      ['npc_quest_require_status', '_questStatus(player, "quest") == "active"'],
      ['npc_quest_require_step', '_questStep(player, "quest") == 0'],
    ]) assert.ok(action(block(type, fields)).body.includes(expected), type);
    assert.throws(() => action(block('npc_stock_sell', fields)), /INVALID_CREDIT_AMOUNT/);
    assert.match(action(block('npc_stock_sell', { SHOP_ID: 'shop', ITEM_TYPE: 424, COUNT: 1, PRICE: 0 })).body,
      /_stockPurchase\(dialogObject, \(\.\.\.\), "shop", 424, 1, 0\)/);
    assert.match(action(block('npc_rep_add', { NPC_ID: 'npc', DELTA: -5 })).body, /_repAdd\(player, "npc", -5\)/);
    assert.match(action(block('npc_rep_add', { NPC_ID: 'npc', DELTA: 0 })).body, /_repAdd\(player, "npc", 0\)/);
    assert.match(action(block('npc_rep_set', { NPC_ID: 'npc', VALUE: -5 })).body, /_repSet\(player, "npc", -5\)/);
    assert.match(action(block('npc_cooldown_set', { ACTION_ID: 'daily', DURATION_SEC: 0 })).body, /_cooldownSet\(player, "daily", 0\)/);
    assert.match(action(block('npc_stock_add', { SHOP_ID: 'shop', QTY: 0 })).body, /_stockAdd\("shop", 0, 0\)/);
    assert.match(action(block('npc_check_stock', { SHOP_ID: 'shop', VALUE: 0 })).body, /_stockGet\("shop", 0\) >= 0/);
    assert.match(action(block('npc_quest_require_status', { QUEST_ID: 'q', STATUS: 'failed' })).body, /== "failed"/);
    assert.match(action(block('npc_check_world', { KEY: 'key', OP: '>num', VALUE: 3 })).body, /_worldGetNumber\("key", 0\) > 3/);
    assert.match(action(block('npc_check_world', { KEY: 'key', OP: '==num', VALUE: '0' })).body, /== 0/);
    assert.equal(action(block('npc_quest_objective')).node.text, 'Objective updated.');
  });
  it('connects persistent reads to unhooked displays; the separate native corpus checks displayed values', () => {
    for (const type of ['npc_get_rep', 'npc_get_cooldown_remaining', 'npc_get_stock', 'npc_get_world']) {
      const result = action(block(type, { NPC_ID: 'npc', ACTION_ID: 'daily', SHOP_ID: 'shop', KEY: 'key' }));
      assert.equal(generationContext.getNode(result.node.reactions[0].target).hook, null);
      assert.match(result.body, /_message\[1\] = _text/);
      assert.match(generationContext.emitLua('live-value', { projectId: 'fixture', moduleId: 'main' }), /bindings:put\("__npc_live_instance_/);
    }
  });
  it('preserves linear follow-ups across the changed player-key actions', () => {
    for (const type of ['npc_quest_start', 'npc_quest_set_step', 'npc_quest_complete', 'npc_quest_fail', 'npc_quest_reward', 'npc_rep_set', 'npc_cooldown_set']) {
      const result = action(block(type, { QUEST_ID: 'q', OPERATION_ID: 'reward', STEP: 2, NPC_ID: 'npc', ACTION_ID: 'daily' }, {}, block('npc_say', { TEXT: 'Next', MS: 0 })));
      assert.equal(generationContext.getNode(result.node.reactions[0].target).text, 'Next');
    }
    assert.throws(() => action(block('npc_quest_complete', { QUEST_ID: 'q', REWARD_ITEM: 1, REWARD_COUNT: 0 })), /INCOMPLETE_QUEST_ITEM_REWARD/);
    assert.match(action(block('npc_quest_complete', { QUEST_ID: 'q', REWARD_ITEM: 1, REWARD_COUNT: 2 })).body, /_questReward\(dialogObject, \(\.\.\.\), "q", "complete", true, 0, 1, 2/);
  });
  it('does not discard successors after any persistent mutation', () => {
    const fields = { TABLE: 'custom', COL: 'score', VALUE: 3, KEY: 'key', MODE: 'number', AMOUNT: 2,
      NPC_ID: 'guild', ACTION_ID: 'daily', FLAG_NAME: 'flag', SHOP_ID: 'shop', ITEM_TYPE: 12, QTY: 3 };
    for (const type of ['npc_sqlite_set', 'npc_sqlite_increment', 'npc_memory_set', 'npc_memory_increment',
      'npc_rep_reset', 'npc_cooldown_clear', 'npc_stock_init', 'npc_stock_add', 'npc_stock_reset', 'npc_flag_set', 'npc_world_set']) {
      const result = action(block(type, fields, {}, block('npc_say', { TEXT: 'Authored successor', MS: 0 })));
      assert.equal(generationContext.getNode(result.node.reactions[0].target).text, 'Authored successor', type);
    }
    assert.throws(() => action(block('npc_memory_increment', { KEY: 'key', AMOUNT: 1 }, {}, block('unsupported_block'))), /UNSUPPORTED_ACTION_CONTINUATION/);
  });
  it('allows distinct writes to the same storage key without hook-definition collisions', () => {
    const first = block('npc_memory_set', { KEY: 'key', MODE: 'number', VALUE: 1 }, {},
      block('npc_memory_set', { KEY: 'key', MODE: 'number', VALUE: 2 }));
    const result = action(first);
    const successor = generationContext.getNode(result.node.reactions[0].target);
    assert.notEqual(result.node.hook, successor.hook);
    assert.match(result.body, /_memSet\(player, "key", 1\)/);
    assert.match(generationContext.state.hooks.get(successor.hook).body.join('\n'), /_memSet\(player, "key", 2\)/);
  });
  it('imports ordered mutation chains instead of flattening their success reactions', () => {
    const input = block('npc_memory_set', { KEY: 'key', MODE: 'number', VALUE: 1 }, {},
      block('npc_memory_set', { KEY: 'key', MODE: 'number', VALUE: 2 }, {}, block('npc_say', { TEXT: 'Finished', MS: 0 })));
    const result = action(input);
    const root = generationContext.makeNode('Root'); generationContext.state.rootVar = root;
    generationContext.getNode(root).choices.push({ label: 'Run', targetVarName: result.node.varName });
    generationContext.state.usesHsqlMemory = true;
    const lua = generationContext.emitLua('chain', { projectId: 'fixture', moduleId: 'main' });
    const imported = parseLuaToBlocklyState(lua).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
    assert.equal(imported.type, 'npc_memory_set'); assert.equal(imported.fields.VALUE, '1');
    assert.equal(imported.next.block.type, 'npc_memory_set'); assert.equal(imported.next.block.fields.VALUE, '2');
    assert.deepEqual(imported.next.block.next.block.fields, { TEXT: 'Finished', MS: 0 });
    const edge = result.node.varName + ':addReaction(hook_instance_1, 0, ' + result.node.reactions[0].target + ')';
    assert.ok(lua.includes(edge));
    assert.throws(() => parseLuaToBlocklyState(lua.replace(edge, result.node.varName + ':addReaction(hook_instance_1, 0, ' + result.node.varName + ')')), /CYCLIC_ACTION_CONTINUATION/);
  });
  it('bounds action-chain depth and repeated expansion, including terminal nodes', () => {
    const source = (count: number, choices: number, leadingDraft = false) => {
      const nodes = Array.from({ length: count }, (_, i) => `local a${i} = luajava.newInstance(TextEntry, dialogObject:format("Action"), 0)
local h${i} = luajava.newInstance(HookLua, "increment", {})
a${i}:setHook(h${i})`);
      const edges = Array.from({ length: count }, (_, i) => `a${i}:addReaction(h${i}, 0, ${i === count - 1 ? 'done' : 'a' + (i + 1)})`);
      return `function increment(dialogObject)
_memIncrement(player, "counter", 1)
return 0
end
function create(dialogObject, bindings)
local root = luajava.newInstance(TextEntry, dialogObject:format("Root"), 0)
local done = luajava.newInstance(TextEntry, dialogObject:format("Done"), 0)
${nodes.join('\n')}
${edges.join('\n')}
${leadingDraft ? 'local draft = luajava.newInstance(TextEntry, dialogObject:format("Draft"), 0)\ndraft:setHook(h0)\nroot:add(draft, dialogObject:format("Draft"))' : ''}
${Array.from({ length: choices }, (_, i) => `root:add(a0, dialogObject:format("Choice ${i}"))`).join('\n')}
factory:setRootEntry(root)
return factory
end`;
    };
    const accepted = parseLuaToBlocklyState(source(128, 1));
    let action = accepted.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
    let count = 0;
    while (action.next) { count++; action = action.next.block; }
    assert.equal(count, 128); assert.equal(action.fields.TEXT, 'Done');
    assert.throws(() => parseLuaToBlocklyState(source(129, 1)), /action chain limit/);
    assert.throws(() => parseLuaToBlocklyState(source(128, 79)), /rendered action limit/);
    assert.throws(() => parseLuaToBlocklyState(source(1, 5000, true)), /rendered action limit/);
    const noReaction = source(2, 1).replace('a1:addReaction(h1, 0, done)', '');
    assert.equal(parseLuaToBlocklyState(noReaction).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.next.block.next, undefined);
    const menu = source(1, 1).replace('factory:setRootEntry(root)', 'done:add(root, dialogObject:format("Back"))\nfactory:setRootEntry(root)');
    const restoredMenu = parseLuaToBlocklyState(menu).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.next.block;
    assert.equal(restoredMenu.type, 'npc_say_menu');
    assert.equal(restoredMenu.inputs.CHOICES.block.type, 'npc_goback');
    assert.equal(JSON.parse(restoredMenu.inputs.CHOICES.block.data).menuBackDepth, 1);
  });
  it('binds memory values and keeps both raw and explicit variable modes', () => {
    assert.match(action(block('npc_memory_set', { KEY: 'key', MODE: 'number', VALUE: 0 })).body, /_memSet\(player, "key", 0\)/);
    assert.match(action(block('npc_memory_set', { KEY: 'key', MODE: 'raw', VALUE: '' })).body, /_memSet\(player, "key", nil\)/);
    const reference = block('npc_var_ref', { NAME: 'liveValue' });
    assert.match(action(block('npc_memory_set', { KEY: 'key' }, { VALUE_VAR: reference })).body, /_memSet\(player, "key", liveValue\)/);
  });
  it('preserves quest-offer branches for omitted defaults and explicitly authored continuations', () => {
    for (const type of ['npc_quest_offer', 'npc_quest_offer_advanced']) {
      action(block(type, { QUEST_ID: 'q' }));
      assert.ok(generationContext.state.nodes.some(node => node.text === 'Will you take this mission?'));
      assert.ok(generationContext.state.nodes.some(node => node.text === 'Come back if you change your mind.'));
      const inputs = Object.fromEntries(['ACCEPTED', 'REFUSED', 'ALREADY_ACTIVE', 'ALREADY_COMPLETE'].map(name => [name, block('npc_say', { TEXT: name, MS: 2000 })]));
      action(block(type, { QUEST_ID: 'q', OFFER_TEXT: 'Offer', ACCEPT_LABEL: 'Accept', REFUSE_LABEL: 'Refuse', STEP: 3 }, inputs));
      const offer = generationContext.state.nodes.find(node => node.text === 'Offer');
      assert.deepEqual(offer.choices.map(choice => choice.label), ['Accept', 'Refuse']);
      assert.ok(generationContext.state.nodes.some(node => node.text === 'ACCEPTED'));
      assert.ok(generationContext.state.nodes.some(node => node.text === 'REFUSED'));
      assert.ok([...generationContext.state.hooks.values()].some(hook => hook.body.includes('return _questChange(dialogObject, (...), "q", "start", 3)')));
    }
  });
  it('requires reward identities and delegates composite delivery to the journaled adapter', () => {
    assert.throws(() => action(block('npc_quest_reward')), /QUEST_IDENTITY_REQUIRED/);
    const all = action(block('npc_quest_reward', { QUEST_ID: 'q', OPERATION_ID: 'reward', SUCCESS: 'Reward', CREDITS: 7, ITEM: 1, COUNT: 2, NPC_ID: 'npc', REP_DELTA: 3, FLAG_NAME: 'flag', FLAG_VALUE: 'true' }));
    assert.equal(all.body, '-- NPCC_QUEST_REWARD_SUCCESS_V1 "Reward"\nreturn _questReward(dialogObject, (...), "q", "reward", false, 7, 1, 2, "npc", 3, "flag", true)');
    assert.equal(generationContext.getNode(all.node.reactions[0].target).text, 'Reward');
    assert.equal(generationContext.state.usesReputation, true);
    assert.equal(generationContext.state.usesHsqlMemory, true);
    const flagOnly = action(block('npc_quest_reward', { QUEST_ID: 'q', OPERATION_ID: 'flag', FLAG_NAME: 'flag', FLAG_VALUE: 'false', NPC_ID: 'npc', REP_DELTA: 0, ITEM: 0, COUNT: 0 }));
    assert.match(flagOnly.body, /_questReward\(dialogObject, \(\.\.\.\), "q", "flag", false, 0, 0, 0, "npc", 0, "flag", false\)/);
    assert.doesNotMatch(flagOnly.body, /_repAdd|giveType|setCredits/);
    assert.equal(generationContext.state.usesReputation, false);
    assert.equal(generationContext.getNode(flagOnly.node.reactions[0].target).text, 'Reward received!');
  });
});
