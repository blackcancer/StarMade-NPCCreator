// generator/emitter.js — Generate the full Lua script from _state

import { _state } from './state.js';
import { readLiveValueContract } from '../../../src/emitter/LiveValue.ts';
import { RUNTIME_VALUE_CONTEXT, RUNTIME_VALUE_HELPER, runtimeValueExpression } from '../../../src/emitter/RuntimeVariables.ts';
import { textExpr, luaStringLiteral } from './helpers.js';
import { validateHookDefinition, validateHookArguments } from '../../../src/core/HookContract.ts';
import { luaLongComment } from '../../../src/emitter/LuaText.ts';
import { validateCreateLocalCount, validateDialogGraph } from '../../../src/core/GraphContract.ts';
import { emitResultGuard, RESULT_GUARD_PREFIX } from '../../../src/emitter/HookResultGuard.ts';
import { emitJdbcRuntime } from '../../../src/db/JdbcRuntime.ts';
import { PERSISTENCE_TABLE_SCHEMAS, sqlIdentifier, schemaColumns } from '../../../src/db/SqlSchema.ts';
import { emitPlayerIdentity, emitIdentityProfileGuard } from '../../../src/db/PersistenceIdentity.ts';
import { emitProjectScope } from '../../../src/db/PersistenceScope.ts';

/**
 * Emit the complete Lua script for the current generator state.
 *
 * @param {string} scriptName Human-readable script name for the header.
 * @param {{projectId:string,moduleId:string}} [persistenceScope] Required for persistent scripts.
 * @returns {string} Full Lua script.
 */
export function emitLua(scriptName, persistenceScope) {
  if (_state.nodes.some(node => node._delayedFollowup)) {
    throw new Error('UNQUALIFIED_DELAYED_FOLLOWUP: installed queue lifecycle is not qualified; draft metadata cannot be exported');
  }
  if (_state.nodes.some(node => node._unqualifiedPolling)) {
    throw new Error('UNQUALIFIED_POLLING: draft waits require a qualified scheduler before native export');
  }
  const definitions = new Map();
  const runtimeValues = _state.runtimeVariables.size > 0;
  for (const [funcName, hook] of _state.hooks) {
    const definition = { ...(Array.isArray(hook) ? { body: hook } : hook), funcName };
    validateHookDefinition(definition);
    if (runtimeValues && definition.parameterNames?.includes('__npc_values')) throw new Error('RESERVED_RUNTIME_CONTEXT_PARAMETER');
    definitions.set(funcName, definition);
  }
  const nodesWithHooks = _state.nodes.filter(node => node.hook);
  const liveNodes = _state.nodes.filter(node => node.liveTemplate !== undefined);
  const liveOwners = new Map(liveNodes.map(node => [node.varName, 0]));
  const attachments = new Map();
  for (const node of nodesWithHooks) {
    const definition = definitions.get(node.hook);
    if (!definition) throw new Error(`UI hook attachment references missing definition ${node.hook}`);
    const args = node.hookArguments === undefined ? [] : node.hookArguments;
    validateHookArguments(definition, args);
    const contract = readLiveValueContract(node.hook, definition.body.join('\n'), definition.parameterNames);
    if (contract || node.liveDisplay !== undefined) {
      const display = _state.nodes.find(candidate => candidate.varName === node.liveDisplay);
      if (!contract || !display || display.liveTemplate !== contract.text || display.ms !== contract.ms
          || display.hook || display.disabled !== node.disabled || node.text !== 'Reading value...' || node.ms !== 0
          || args[0] !== '__npc_text_' + display.varName
          || node.reactions.length !== 1 || node.reactions[0].code !== 0 || node.reactions[0].target !== display.varName
          || node.choices.length || display.choices.length > 1
          || (display.choices.length === 1 && display.choices[0].label !== 'Continue')) throw new Error('INVALID_LIVE_VALUE_GRAPH');
      liveOwners.set(display.varName, liveOwners.get(display.varName) + 1);
    }
    attachments.set(node, { name: `hook_instance_${attachments.size + 1}`, guard: RESULT_GUARD_PREFIX + (attachments.size + 1),
      binding: `__npc_live_instance_${attachments.size + 1}`, args });
  }
  for (const count of liveOwners.values()) if (count !== 1) throw new Error('SHARED_OR_UNUSED_LIVE_MESSAGE');
  const targetId = (target, kind) => {
    const id = typeof target === 'string' ? target : target?.varName;
    if (typeof id !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) throw new Error('Invalid UI ' + kind + ' target');
    return id;
  };
  const graph = validateDialogGraph(_state.nodes.map(node => ({
    id: node.varName, text: node.text, duration: node.ms, disabled: node.disabled,
    hook: node.hook, hookDisabled: node.hook ? !!definitions.get(node.hook).disabled : false,
    reactions: node.reactions.map(reaction => ({ code: reaction.code, target: targetId(reaction.target, 'reaction') })),
    choices: node.choices.map(choice => ({ label: choice.label, disabled: choice.disabled, target: targetId(choice.targetVarName, 'choice') })),
  })), _state.rootVar);
  // Two parameters plus dSys/factory/TextEntry/HookLua; comments allocate no locals.
  validateCreateLocalCount(6 + _state.nodes.filter(node => !node.disabled).length
    + nodesWithHooks.filter(node => !node.disabled).length + liveNodes.filter(node => !node.disabled).length + Number(runtimeValues));
  const lines = [];

  lines.push(luaLongComment(`  NPC Dialog Script: ${scriptName}\n  Generated by StarMade NPC Creator`));
  lines.push('');

  // User variables
  if (_state.luaVars.length > 0) {
    lines.push('-- User variables');
    for (const v of _state.luaVars) {
      lines.push(`${v.name} = ${luaVarLiteral(v.mode, v.value)};`);
    }
    lines.push('');
  }

  // HSQLDB persistent state
  const needsHsql = _state.usesHsqlMemory || _state.usesQuestTable || _state.usesReputation ||
                    _state.usesCooldowns  || _state.usesShopStock  || _state.usesWorldState ||
                    _state.dbTables.size > 0;

  if (needsHsql) {
    const scopeSource = emitProjectScope(persistenceScope);
    lines.push('-- HSQLDB persistent state (world-aware, auto-creates DB and tables)');
    lines.push('local _ServerConfig  = luajava.bindClass("org.schema.game.server.data.ServerConfig")');
    lines.push('local _worldName     = tostring(_ServerConfig.WORLD:getString()):lower()');
    lines.push('if not _worldName:match("^[a-z0-9_-]+$") or _worldName == "unset" then error("INVALID_DATABASE_WORLD", 0) end');
    lines.push('local _npcDbUrl      = "jdbc:hsqldb:file:./server-database/" .. _worldName .. "/npc_data/npc_state;shutdown=false;hsqldb.write_delay=false"');
    lines.push('luajava.bindClass("org.hsqldb.jdbc.JDBCDriver")');
    lines.push('local _DriverManager = luajava.bindClass("java.sql.DriverManager")');
    lines.push('local _dbSchema = "PUBLIC"');
    lines.push(emitJdbcRuntime('_DriverManager:getConnection(_npcDbUrl, "SA", "")', '_dbSchema'));
    lines.push(emitPlayerIdentity());
    lines.push(emitIdentityProfileGuard([..._state.dbTables.keys()]));
    lines.push(scopeSource);
    lines.push('');

    if (_state.usesQuestTable)  lines.push(...tableBlock('npc_quests', PERSISTENCE_TABLE_SCHEMAS.NPC_QUESTS));

    if (_state.usesHsqlMemory)  lines.push(...tableBlock('npc_memory', PERSISTENCE_TABLE_SCHEMAS.NPC_MEMORY));

    for (const [tbl, { cols }] of _state.dbTables.entries())
      lines.push(...tableBlock(tbl, cols));

    if (_state.dbTables.size > 0) lines.push('');

    // Generic DB helpers
    lines.push(...DB_HELPERS);
    lines.push('');

    if (_state.usesQuestTable)  lines.push(...QUEST_HELPERS);
    if (_state.usesHsqlMemory)  lines.push(...MEMORY_HELPERS);
    if (_state.usesReputation)  lines.push(...repTable(), ...REP_HELPERS);
    if (_state.usesCooldowns)   lines.push(...cooldownTable(), ...COOLDOWN_HELPERS);
    if (_state.usesShopStock)   lines.push(...stockTable(), ...STOCK_HELPERS);
    if (_state.usesWorldState)  lines.push(...worldTable(), ...WORLD_HELPERS);
  }

  // Hook functions
  if (runtimeValues) lines.push(RUNTIME_VALUE_HELPER, '');
  if (_state.hooks.size > 0) {
    lines.push('-- Hook functions');
    for (const [fn, hook] of definitions) {
      const { body, disabled, comment } = hook;
      const parameterNames = hook.parameterNames === undefined ? ['...'] : hook.parameterNames;
      const parameters = ['dialogObject', ...(runtimeValues ? ['__npc_values'] : []), ...parameterNames].join(', ');

      if (comment) {
        // Emit block comment above the hook function
        for (const cline of comment.split('\n')) {
          lines.push(`-- ${cline}`);
        }
      }

      if (disabled) {
        // A literal closing delimiter in custom source must not enable the hook.
        const source = [`function ${fn}(${parameters})`, ...body.map(line => `  ${line}`), 'end'].join('\n');
        lines.push(luaLongComment(source).replace(/\[\n/, '[ DISABLED\n'));
      } else {
        lines.push(`function ${fn}(${parameters})`);
        for (const l of body) lines.push(`  ${l}`);
        lines.push('end');
      }
      lines.push('');
    }
  }

  for (const node of nodesWithHooks) {
    if (!node.disabled) lines.push(...emitResultGuard(attachments.get(node).guard, node.hook, node.reactions.map(reaction => reaction.code)));
  }

  // create()
  lines.push('function create(dialogObject, bindings)');
  lines.push('');
  if (runtimeValues) lines.push('  ' + RUNTIME_VALUE_CONTEXT);
  lines.push('  local dSys = luajava.newInstance("org.schema.game.common.data.player.dialog.DialogSystem", dialogObject)');
  lines.push('  local factory = dSys:getFactory(bindings)');
  lines.push('  local TextEntry = "org.schema.game.common.data.player.dialog.TextEntry"');
  lines.push('  local HookLua   = "org.schema.game.common.data.player.dialog.DialogTextEntryHookLua"');
  lines.push('');

  const isHookDisabled = (fn) => !!definitions.get(fn).disabled;
  const disabledLine = (line) => `  -- [DISABLED] ${line.trim()}`;

  // The native TextEntry and read hook share one message array per create call.
  for (const node of liveNodes) {
    const line = `local __npc_text_${node.varName} = dialogObject:format("Reading value...")`;
    lines.push(node.disabled ? disabledLine(line) : `  ${line}`);
  }

  // Hook instances — keep disabled ones as commented Lua, not silently removed
  if (nodesWithHooks.length > 0) {
    lines.push('  -- Hook instances');
    for (const node of nodesWithHooks) {
      const attachment = attachments.get(node);
      const target = node.disabled ? node.hook : attachment.guard;
      const live = node.liveDisplay !== undefined;
      const contextual = runtimeValues;
      const bindingName = contextual ? `__npc_context_instance_${attachment.name.slice('hook_instance_'.length)}` : attachment.binding;
      if (contextual) {
        const args = attachment.args.map(arg => _state.runtimeVariables.has(arg) ? runtimeValueExpression(arg) : arg);
        const binding = `bindings:put("${bindingName}", function(_contextDialog) return ${target}(_contextDialog, __npc_values${args.length ? ', ' + args.join(', ') : ''}) end)`;
        lines.push(node.disabled ? disabledLine(binding) : `  ${binding}`);
      } else if (live) {
        // Native hook arguments accept scalars only. The bound Lua closure owns
        // the message reference; constructing another dialog cannot replace it.
        const binding = `bindings:put("${attachment.binding}", function(_liveDialog) return ${target}(_liveDialog, ${attachment.args.join(', ')}) end)`;
        lines.push(node.disabled ? disabledLine(binding) : `  ${binding}`);
      }
      const captured = live || contextual;
      const line = `local ${attachment.name} = luajava.newInstance(HookLua, "${captured ? bindingName : target}", {${captured ? '' : attachment.args.join(', ')}})`;
      if (node.disabled || isHookDisabled(node.hook)) lines.push(disabledLine(line));
      else lines.push(`  ${line}`);
    }
    lines.push('');
  }

  // Node declarations
  lines.push('  -- Dialog nodes');
  for (const node of _state.nodes) {
    if (node.menuKind) lines.push('  -- NPCC_MENU_V1 ' + node.menuKind);
    if (node.objectiveQuestId !== undefined) lines.push('  -- NPCC_OBJECTIVE_V1 ' + JSON.stringify(node.objectiveQuestId));
    if (node.comment) {
      // One JSON marker preserves exact multiline text without section ambiguity.
      lines.push('  -- NPCC_COMMENT_V1 ' + JSON.stringify(node.comment));
    }
    const message = node.liveTemplate === undefined ? textExpr(node.text) : '__npc_text_' + node.varName;
    const line = `local ${node.varName} = luajava.newInstance(TextEntry, ${message}, ${node.ms})`;
    if (node.disabled) {
      // Disabled node: preserve exact generated Lua as a comment
      lines.push(disabledLine(line));
    } else {
      lines.push(`  ${line}`);
    }
  }
  lines.push('');

  // Root
  const rootLine = `factory:setRootEntry(${_state.rootVar})`;
  lines.push(`  ${rootLine}`);
  lines.push('');

  // Hooks — disabled node/hook wiring is preserved as commented Lua
  if (nodesWithHooks.length > 0) {
    lines.push('  -- Attach hooks');
    for (const n of nodesWithHooks) {
      const line = `${n.varName}:setHook(${attachments.get(n).name})`;
      if (n.disabled || isHookDisabled(n.hook)) lines.push(disabledLine(line));
      else lines.push(`  ${line}`);
    }
    lines.push('');
  }

  // Reactions — disabled source/target wiring is preserved as commented Lua
  const nodesWithReactions = _state.nodes.filter(n => n.reactions.length > 0);
  if (nodesWithReactions.length > 0) {
    lines.push('  -- Hook reactions');
    for (const n of nodesWithReactions) {
      for (const r of graph.get(n.varName).reactions) {
        const line = `${n.varName}:addReaction(${attachments.get(n).name}, ${r.code}, ${r.target})`;
        if (n.disabled) lines.push(disabledLine(line));
        else lines.push(`  ${line}`);
      }
    }
    lines.push('');
  }

  // Choices — choices leading to disabled nodes, or disabled themselves, are preserved as commented Lua
  const nodesWithChoices = _state.nodes.filter(n => n.choices.length > 0);
  if (nodesWithChoices.length > 0) {
    lines.push('  -- Player choices');
    for (const n of nodesWithChoices) {
      for (const c of graph.get(n.varName).choices) {
        const targetNode = graph.get(c.target);
        const line = `${n.varName}:add(${c.target}, ${textExpr(c.label)})`;
        if (n.disabled || c.disabled || targetNode.disabled) lines.push(disabledLine(line));
        else lines.push(`  ${line}`);
      }
    }
    lines.push('');
  }

  lines.push('  dSys:add(factory)');
  lines.push('  return dSys');
  lines.push('');
  lines.push('end');

  return lines.join('\n');
}

// ── Helpers ────────────────────────────────────────────────────────────────────

/** Convert a user variable value into Lua source text. */
function luaVarLiteral(mode, value) {
  if (mode === 'text')   return `"${String(value || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  if (mode === 'number') return String(Number(value) || 0);
  return String(value || 'nil');
}

/** Emit a helper block that creates an HSQLDB table if missing. */
function tableBlock(name, colsDef) {
  return [
    `_dbExec(${luaStringLiteral('CREATE CACHED TABLE IF NOT EXISTS ' + sqlIdentifier(name) + ' (' + schemaColumns(colsDef) + ')')})`,
    '',
  ];
}

/** Emit the reputation table definition. */
function repTable() {
  return tableBlock('npc_reputation', PERSISTENCE_TABLE_SCHEMAS.NPC_REPUTATION);
}

/** Emit the cooldown table definition. */
function cooldownTable() {
  return tableBlock('npc_cooldowns', PERSISTENCE_TABLE_SCHEMAS.NPC_COOLDOWNS);
}

/** Emit the shop stock table definition. */
function stockTable() {
  return tableBlock('npc_shop_stock', PERSISTENCE_TABLE_SCHEMAS.NPC_SHOP_STOCK);
}

/** Emit the world-state table definition. */
function worldTable() {
  return tableBlock('npc_world_state', PERSISTENCE_TABLE_SCHEMAS.NPC_WORLD_STATE);
}

// ── Lua helper code blocks ────────────────────────────────────────────────────

const DB_HELPERS = [
  'local function _dbUpsert(t, kc, kv, col, val)',
  '  t, kc, col = _dbIdentifier(t), _dbIdentifier(kc), _dbIdentifier(col)',
  '  _dbExec("MERGE INTO "..t.." AS tgt USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS LONGVARCHAR))) AS src(k,v) ON tgt."..kc.."=src.k WHEN MATCHED THEN UPDATE SET "..col.."=src.v WHEN NOT MATCHED THEN INSERT ("..kc..","..col..") VALUES(src.k,src.v)", kv, val)',
  'end',
  'local function _dbIncrement(t, kc, kv, col, n)',
  '  n = n or 1',
  '  t, kc, col = _dbIdentifier(t), _dbIdentifier(kc), _dbIdentifier(col)',
  '  _dbExec("MERGE INTO "..t.." AS tgt USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS DOUBLE))) AS src(k,v) ON tgt."..kc.."=src.k WHEN MATCHED THEN UPDATE SET "..col.."=COALESCE(tgt."..col..",0)+src.v WHEN NOT MATCHED THEN INSERT ("..kc..","..col..") VALUES(src.k,src.v)", kv, n)',
  'end',
];

const QUEST_HELPERS = [
  '-- Quest helpers (npc_quests)',
  'local function _questSet(player, qid, status, step)',
  '  qid = _moduleKey(qid)',
  '  local now = luajava.bindClass("java.lang.System"):currentTimeMillis()',
  '  local ca = (status == "complete" or status == "failed") and now or 0',
  '  _dbExec("MERGE INTO npc_quests AS q USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(32)),CAST(? AS INTEGER),CAST(? AS BIGINT),CAST(? AS BIGINT))) AS v(p,id,s,step,started,completed) ON q.player=v.p AND q.quest_id=v.id WHEN MATCHED THEN UPDATE SET status=v.s,step=v.step,completed_at=v.completed WHEN NOT MATCHED THEN INSERT(player,quest_id,status,step,started_at,completed_at) VALUES(v.p,v.id,v.s,v.step,v.started,v.completed)", player, qid, status, step, now, ca)',
  'end',
  'local function _questStatus(player, qid)',
  '  qid = _moduleKey(qid)',
  '  local v = _dbGet("SELECT status FROM npc_quests WHERE player=? AND quest_id=?", player, qid)',
  '  return v ~= nil and tostring(v) or "none"',
  'end',
  'local function _questStep(player, qid)',
  '  qid = _moduleKey(qid)',
  '  local v = _dbGet("SELECT step FROM npc_quests WHERE player=? AND quest_id=?", player, qid)',
  '  return v ~= nil and tonumber(v) or 0',
  'end',
  '',
];

const MEMORY_HELPERS = [
  '-- Generic memory helpers (npc_memory)',
  'local function _memSet(player, key, val)',
  '  key = _moduleKey(key)',
  '  _dbExec("MERGE INTO npc_memory AS m USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(255)),CAST(? AS LONGVARCHAR))) AS v(p,k,vv) ON m.player=v.p AND m.k=v.k WHEN MATCHED THEN UPDATE SET v=v.vv WHEN NOT MATCHED THEN INSERT(player,k,v) VALUES(v.p,v.k,v.vv)", player, key, tostring(val))',
  'end',
  'local function _memGetText(player, key, def)',
  '  key = _moduleKey(key)',
  '  local v = _dbGet("SELECT v FROM npc_memory WHERE player=? AND k=?", player, key)',
  '  return v ~= nil and tostring(v) or tostring(def or "")',
  'end',
  'local function _memGetNumber(player, key, def)',
  '  local n = tonumber(_memGetText(player, key, tostring(def)))',
  '  return n ~= nil and n or (tonumber(def) or 0)',
  'end',
  'local function _memHas(player, key)',
  '  key = _moduleKey(key)',
  '  return _dbGet("SELECT 1 FROM npc_memory WHERE player=? AND k=?", player, key) ~= nil',
  'end',
  'local function _memIncrement(player, key, n)',
  '  key = _moduleKey(key)',
  '  _dbExec("MERGE INTO npc_memory AS m USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(255)),CAST(? AS DOUBLE))) AS src(p,k,n) ON m.player=src.p AND m.k=src.k WHEN MATCHED THEN UPDATE SET v=CAST(CAST(COALESCE(m.v,\'0\') AS DOUBLE)+src.n AS LONGVARCHAR) WHEN NOT MATCHED THEN INSERT(player,k,v) VALUES(src.p,src.k,CAST(src.n AS LONGVARCHAR))", player, key, n or 1)',
  'end',
  'local function _flagSet(player, flagName, value)',
  '  _memSet(player, "flag:"..flagName, value and "1" or "0")',
  'end',
  'local function _flagGet(player, flagName)',
  '  return _memGetText(player, "flag:"..flagName, "0") == "1"',
  'end',
  '',
];

const REP_HELPERS = [
  'local function _repGet(player, npcId)',
  '  local v = _dbGet("SELECT score FROM npc_reputation WHERE player=? AND npc_id=?", player, npcId)',
  '  return v ~= nil and tonumber(v) or 0',
  'end',
  'local function _repAdd(player, npcId, delta)',
  '  _dbExec("MERGE INTO npc_reputation AS r USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(255)),CAST(? AS INTEGER))) AS v(p,id,n) ON r.player=v.p AND r.npc_id=v.id WHEN MATCHED THEN UPDATE SET score=r.score+v.n WHEN NOT MATCHED THEN INSERT(player,npc_id,score) VALUES(v.p,v.id,v.n)", player, npcId, delta)',
  'end',
  'local function _repSet(player, npcId, value)',
  '  _dbExec("MERGE INTO npc_reputation AS r USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(255)),CAST(? AS INTEGER))) AS v(p,id,n) ON r.player=v.p AND r.npc_id=v.id WHEN MATCHED THEN UPDATE SET score=v.n WHEN NOT MATCHED THEN INSERT(player,npc_id,score) VALUES(v.p,v.id,v.n)", player, npcId, value)',
  'end',
  '',
];

const COOLDOWN_HELPERS = [
  'local function _cooldownSet(player, actionId, durationMs)',
  '  actionId = _moduleKey(actionId)',
  '  local now = luajava.bindClass("java.lang.System"):currentTimeMillis()',
  '  local exp = now + durationMs',
  '  _dbExec("MERGE INTO npc_cooldowns AS c USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS VARCHAR(255)),CAST(? AS BIGINT))) AS v(p,id,n) ON c.player=v.p AND c.action_id=v.id WHEN MATCHED THEN UPDATE SET expires_at=v.n WHEN NOT MATCHED THEN INSERT(player,action_id,expires_at) VALUES(v.p,v.id,v.n)", player, actionId, exp)',
  'end',
  'local function _cooldownActive(player, actionId)',
  '  actionId = _moduleKey(actionId)',
  '  local now = luajava.bindClass("java.lang.System"):currentTimeMillis()',
  '  local exp = _dbGet("SELECT expires_at FROM npc_cooldowns WHERE player=? AND action_id=?", player, actionId)',
  '  return exp ~= nil and tonumber(exp) > now',
  'end',
  'local function _cooldownRemaining(player, actionId)',
  '  actionId = _moduleKey(actionId)',
  '  local now = luajava.bindClass("java.lang.System"):currentTimeMillis()',
  '  local exp = _dbGet("SELECT expires_at FROM npc_cooldowns WHERE player=? AND action_id=?", player, actionId)',
  '  if exp == nil then return 0 end',
  '  local r = tonumber(exp) - now; return r > 0 and r or 0',
  'end',
  'local function _cooldownClear(player, actionId)',
  '  actionId = _moduleKey(actionId)',
  '  _dbExec("DELETE FROM npc_cooldowns WHERE player=? AND action_id=?", player, actionId)',
  'end',
  '',
];

const STOCK_HELPERS = [
  'local function _stockGet(shopId, itemType)',
  '  local v = _dbGet("SELECT quantity FROM npc_shop_stock WHERE shop_id=? AND item_type=?", shopId, itemType)',
  '  return v ~= nil and tonumber(v) or 0',
  'end',
  'local function _stockInit(shopId, itemType, qty)',
  '  if type(qty) ~= "number" or qty ~= math.floor(qty) or qty < 0 or qty > 2147483647 then error("INVALID_STOCK_QUANTITY", 0) end',
  '  _dbExec("MERGE INTO npc_shop_stock AS s USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS INTEGER),CAST(? AS INTEGER))) AS v(id,item,n) ON s.shop_id=v.id AND s.item_type=v.item WHEN NOT MATCHED THEN INSERT(shop_id,item_type,quantity) VALUES(v.id,v.item,v.n)", shopId, itemType, qty)',
  'end',
  'local function _stockTake(shopId, itemType, qty)',
  '  if type(qty) ~= "number" or qty ~= math.floor(qty) or qty < 1 or qty > 2147483647 then error("INVALID_STOCK_QUANTITY", 0) end',
  '  return _dbExec("UPDATE npc_shop_stock SET quantity=quantity-? WHERE shop_id=? AND item_type=? AND quantity>=?", qty, shopId, itemType, qty) == 1',
  'end',
  'local function _stockAdd(shopId, itemType, qty)',
  '  if type(qty) ~= "number" or qty ~= math.floor(qty) or qty < 0 or qty > 2147483647 then error("INVALID_STOCK_QUANTITY", 0) end',
  '  _dbExec("MERGE INTO npc_shop_stock AS s USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS INTEGER),CAST(? AS INTEGER))) AS v(id,item,n) ON s.shop_id=v.id AND s.item_type=v.item WHEN MATCHED THEN UPDATE SET quantity=s.quantity+v.n WHEN NOT MATCHED THEN INSERT(shop_id,item_type,quantity) VALUES(v.id,v.item,v.n)", shopId, itemType, qty)',
  'end',
  'local function _stockSet(shopId, itemType, qty)',
  '  if type(qty) ~= "number" or qty ~= math.floor(qty) or qty < 0 or qty > 2147483647 then error("INVALID_STOCK_QUANTITY", 0) end',
  '  _dbExec("MERGE INTO npc_shop_stock AS s USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS INTEGER),CAST(? AS INTEGER))) AS v(id,item,n) ON s.shop_id=v.id AND s.item_type=v.item WHEN MATCHED THEN UPDATE SET quantity=v.n WHEN NOT MATCHED THEN INSERT(shop_id,item_type,quantity) VALUES(v.id,v.item,v.n)", shopId, itemType, qty)',
  'end',
  '',
];

const WORLD_HELPERS = [
  'local function _worldGet(key, def)',
  '  local v = _dbGet(\'SELECT "VALUE" FROM npc_world_state WHERE "KEY"=?\', key)',
  '  return v ~= nil and tostring(v) or tostring(def or "")',
  'end',
  'local function _worldGetNumber(key, def)',
  '  local n = tonumber(_worldGet(key, tostring(def)))',
  '  return n ~= nil and n or (tonumber(def) or 0)',
  'end',
  'local function _worldSet(key, value)',
  '  _dbExec(\'MERGE INTO npc_world_state AS w USING (VALUES(CAST(? AS VARCHAR(255)),CAST(? AS LONGVARCHAR))) AS v(k,vv) ON w."KEY"=v.k WHEN MATCHED THEN UPDATE SET "VALUE"=v.vv WHEN NOT MATCHED THEN INSERT("KEY","VALUE") VALUES(v.k,v.vv)\', key, tostring(value))',
  'end',
  '',
];
