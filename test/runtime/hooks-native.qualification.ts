/** Real generated-Lua qualification, intentionally outside the Java-free unit glob. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, afterEach, before, describe, it } from 'mocha';
import { DialogNode } from '../../src/core/DialogNode.js';
import { DialogBuilder } from '../../src/core/DialogBuilder.js';
import { ScriptDefinition } from '../../src/core/ScriptDefinition.js';
import { LuaEmitter } from '../../src/emitter/LuaEmitter.js';
import { selectLuaJCompilerProfile } from '../../runtime/compatibility/luaj-runtime-profile.mjs';



import { luaStringLiteral, textExpr } from '../../src/emitter/LuaText.js';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';

import { Hooks } from '../../src/core/Hook.js';
import { emitHsqlConnection } from '../../src/db/HsqlRuntime.js';
import { ITEM_METHODS, META_TYPES } from '../../src/core/NativeItemHook.js';
import type { PositionMethod } from '../../src/core/PositionHook.js';

import { persistenceScript, persistenceScopeScript, jdbcFaultScript, subsystemScript, storageChainScript } from './persistence-corpus.js';
import { qualifyLegacyMigration } from './migration-corpus.js';
import { liveValueScript, liveValueBoundaryScript } from './live-values-corpus.js';
import { branchScript } from './branch-corpus.js';
import { menuScript } from './menu-corpus.js';
import { resultScript, sparseResultScript } from './result-corpus.js';
import { questScript } from './quest-corpus.js';
import { questCargoScript, questCompletionScript, questGuardScript, questRewardFaultScript } from './quest-effects-corpus.js';
import { campaignNativeScript } from './campaign-corpus.js';
import { campaignLifecycleScript, campaignCrashScripts, campaignConcurrencyScript,
  campaignObjectivesScript, campaignPositionScript, campaignAdmissionConcurrencyScripts, campaignConcurrencyRecoveryScript,
  CAMPAIGN_CRASH_POINTS, CAMPAIGN_CONCURRENCY_POINTS, CAMPAIGN_ADMISSION_MODES } from './campaign-qualification-corpus.js';
import { runtimeVariablesScript } from './runtime-variables-corpus.js';
import { hsqlApiScript, creditScript } from './api-persistence-corpus.js';
import { nativeInventoryScript } from './native-economy-corpus.js';
import { jdbcTransactionScript, jdbcConcurrencyScript } from './jdbc-transaction-corpus.js';
import { effectJournalScript } from './effect-journal-corpus.js';
import { contextualPurchaseScript, stockCargoCrashScripts, stockCargoPurchaseScript, stockPurchaseConcurrencyScript, stockPurchaseCrashScripts, stockPurchaseFaultScript, stockPurchaseScript, stockSaveTargetsScript } from './stock-purchase-corpus.js';
import { RUNTIME_VALUE_CONTEXT } from '../../src/emitter/RuntimeVariables.js';
import { createGenerator } from "../../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }


const root = fileURLToPath(new URL('../..', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'starmade-hooks-native-'));
const reports = resolve(root, 'coverage/hooks-native-java');
const dependencies = join(scratch, 'dependencies');
const classes = join(scratch, 'classes');
const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/hsqldb.jar:/srv/StarMade/lib/junit-4.10.jar';
const runtimeHashes = Object.fromEntries([
  ['game', '/srv/StarMade/StarMade.jar'], ['jme', '/srv/StarMade/lib/luaj-jme-3.0.jar'],
  ['jse', '/srv/StarMade/lib/luaj-jse-3.0.jar'],
].map(([name, path]) => [name, createHash('sha256').update(readFileSync(path)).digest('hex')]));
const compilerProfile = selectLuaJCompilerProfile(runtimeHashes);
const classpath = classes + ':' + dependencies + ':' + installed;
const agent = join(scratch, 'jacocoagent.jar');
const cli = join(scratch, 'jacococli.jar');
const executions: string[] = [];
const scripts = new Map<string, string>();
const outcomes: { title: string; state: string | undefined }[] = [];
const body = ['-- native regression: keep this line comment separate', 'probe_seen = value', 'return probe_result'];

function importedScript(lua: string): string {
  // Strict adapter for this corpus: every requested statement input exists.
  function block(data: any): any {
    return { type: data.type, data: data.data, getFieldValue: (key: string) => data.fields[key],
      getInputTargetBlock: (key: string) => block(data.inputs[key].block),
      getNextBlock: () => data.next ? block(data.next.block) : null };
  }
  const greeting = parseLuaToBlocklyState(lua).blocks.blocks[0];
  resetState();
  generationContext.processGreeting(block(greeting));
  return generationContext.emitLua('native-import-regenerated');
}

function messageScript(mutate = false, legacyReceiver = false): string {
  const lines = [
    'local MessageClass = luajava.bindClass("org.schema.schine.network.server.ServerMessage")',
    'local received',
    // Capture delivery at the boundary; the message object and formatter are native.
    // This does not qualify network delivery or the PlayerState lifecycle.
    'local ps = { getId = function() return 73 end, sendServerMessage = function(self, message) received = message end }',
    'local dialogObject = { getEntity = function() return ps end, getOwnName = function() return "SELF" end, format = function(self, ...) return native:format(...) end }',
    'local results = {}',
  ];
  for (const [type, code, constant] of [
    ['simple', 0, 'SIMPLE'], ['info', 1, 'INFO'], ['warn', 2, 'WARNING'], ['error', 3, 'ERROR'],
  ] as const) {
    const text = '100% {self} {self}\n\\n';
    resetState();
    const fields = { TYPE: type, TEXT: text };
    const uiNode = generationContext.getNode(generationContext.processActionBlock({ type: 'npc_send_message', getFieldValue: (key: keyof typeof fields) => fields[key], getNextBlock: () => null }, 'root'));
    for (const definition of [Hooks.sendMessage(text, type), generationContext.state.hooks.get(uiNode.hook)]) {
      let body = definition.body.join('\n');
      if (mutate) body = body.replace(', 2)', ', 1)');
      if (legacyReceiver) body = body.replace(new RegExp(', ' + code + '\\)'), ', ' + code + ', ps:getId())').replace('  message.receiverPlayerId = ps:getId()', '');
      lines.push('do', 'local function send(dialogObject)', body, 'end', 'send(dialogObject)',
        `assert(MessageClass.MESSAGE_TYPE_${constant} == ${code}, "native message constant mismatch")`,
        `assert(received.type == ${code}, "server-message type mismatch")`,
        'assert(received.receiverPlayerId == 73, "server-message receiver mismatch: " .. tostring(received.receiverPlayerId) .. " admin=" .. tostring(received.adminOnly))',
        'assert(received.adminOnly == false, "server-message administrative flag mismatch")',
        `results[#results + 1] = { received:getMessage(), ${luaStringLiteral('100% SELF SELF\n\\n')} }`, 'end');
    }
  }
  lines.push('return results');
  return lines.join('\n');
}

function conditionScript(mutate = false): string {
  // This adapter covers the custom/not/and/or tree used by this truth-table corpus.
  function block(data: any): any {
    return { type: data.type, getFieldValue: (name: string) => data.fields[name],
      getInputTargetBlock: (name: string) => block(data.inputs[name].block) };
  }
  const lines = ['local results = {}'];
  for (const expression of ['not A and B or C', 'A or B and C', 'not (A or B) and C', '(A) and (B)', '(A or B) and C']) {
    const script = new ScriptDefinition({ name: 'native-condition-round-trip' });
    const check = new DialogNode('check', 'Check').setHook({ funcName: 'ifConditionHook_probe', body: [`if ${expression} then return 0 end`, 'return -1'] });
    check.addReaction(0, new DialogNode('yes', 'Yes')).addReaction(-1, new DialogNode('no', 'No'));
    script.root = new DialogNode('root', 'Root').addChoice('Check', check);
    const action = parseLuaToBlocklyState(LuaEmitter.emit(script)).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
    const regenerated = generationContext.buildConditionExpression(block(action.inputs.COND.block));
    for (const a of [false, true]) for (const b of [false, true]) for (const c of [false, true]) {
      lines.push('do', `local A, B, C = ${a}, ${b}, ${c}`, `local expected = (${expression})`,
        `local actual = ${mutate ? 'false' : regenerated}`,
        'results[#results + 1] = { native:format(tostring(actual == expected)), "true" }', 'end');
    }
  }
  lines.push('return results');
  return lines.join('\n');
}

function textScript(): string {
  const hostile = ']]\ninjected = true\n--[[ ]=] ]==]';
  const api = new ScriptDefinition({ name: hostile, description: hostile });
  api.root = new DialogNode('root', 'API "\\\r\n\0😀');
  resetState();
  generationContext.state.rootVar = generationContext.makeNode('UI "\\\r\n\0😀');
  const values = [
    ['100% / %% / %s / %n', '100% / %% / %s / %n'],
    ['100% {name} / %% / %s', '100% NAME / %% / %s'],
    ['{entity}-{name}-{entity}', 'ENTITY-NAME-ENTITY'],
    ['{self}/{owner}/{faction}/{partner}', 'SELF/OWNER/FACTION/PARTNER'],
    ['"quoted"\\folder\r\n\0\u0001123\u007f é漢😀 {unknown}', '"quoted"\\folder\r\n\0\u0001123\u007f é漢😀 {unknown}'],
    ['', ''],
    ...Array.from({ length: 6 }, (_, count) => ['{name}'.repeat(count), 'NAME'.repeat(count)]),
  ];
  return [
    LuaEmitter.emit(api), generationContext.emitLua(hostile),
    'local dialogObject = {',
    '  format = function(self, ...) return native:format(...) end,',
    '  getConverationParterName = function() return "NAME" end,',
    '  getConverationPartnerAffinity = function() return "PARTNER" end,',
    '  getConverationPartnerFactionName = function() return "FACTION" end,',
    '  getConverationPartnerOwnerName = function() return "OWNER" end,',
    '  getOwnName = function() return "SELF" end,',
    '  getEntity = function() return {getName = function() return "ENTITY" end} end,',
    '}', 'return {',
    ...values.map(([source, expected]) => `  { ${textExpr(source)}, ${luaStringLiteral(expected)} },`),
    '}',
  ].join('\n');
}

function typescriptScript(): string {
  const script = new ScriptDefinition({ name: 'native-two-hook-api' });
  const node = (name: string) => new DialogNode(name, 'probe ' + name, 1);
  const rootNode = node('root');
  for (const [name, value] of [['first', '11'], ['second', '22']]) {
    const action = node(name).setHook(script.registerHook({ funcName: 'shared', body, parameterNames: ['value'], params: [value] }));
    action.addReaction(0, node(name + '_yes')).addReaction(-1, node(name + '_no'));
    rootNode.addChoice('choose ' + name, action);
  }
  script.root = rootNode;
  return LuaEmitter.emit(script);
}

function blocklyScript(): string {
  resetState();
  generationContext.registerHook('shared', body, { parameterNames: ['value'] });
  const rootNode = generationContext.getNode(generationContext.makeNode('probe root', 1));
  generationContext.state.rootVar = rootNode.varName;
  for (const [name, value] of [['first', '11'], ['second', '22']]) {
    const action = generationContext.getNode(generationContext.makeNode('probe ' + name, 1));
    action.hook = 'shared';
    action.hookArguments = [value];
    action.reactions = [
      { code: 0, target: generationContext.makeNode('probe ' + name + '_yes', 1) },
      { code: -1, target: generationContext.makeNode('probe ' + name + '_no', 1) }
    ];
    rootNode.choices.push({ label: 'choose ' + name, targetVarName: action.varName });
  }
  return generationContext.emitLua('native-two-hook-blockly');
}

/** Real native result/exception handling; no world effects are simulated here. */
function resultGuardScript(adapter: string): string {
  const definition = ['probe_calls = probe_calls + 1', 'probe_seen = value', 'if probe_error then error("action failed") end', 'return probe_result'];
  const resultSets = [[0, -1], [7, -2147483648, 2147483647]];
  if (adapter === 'typescript') {
    const script = new ScriptDefinition({ name: 'native-result-policy' });
    script.root = new DialogNode('root', 'Root');
    for (let index = 0; index < resultSets.length; index++) {
      const action = new DialogNode('action' + index, 'Action').setHook({ funcName: 'shared', body: definition, parameterNames: ['value'], params: ['11'] });
      for (const code of resultSets[index]) action.addReaction(code, new DialogNode('result_' + index + '_' + String(code).replace('-', 'minus'), 'Result'));
      script.root.addChoice('Action', action);
    }
    return LuaEmitter.emit(script);
  }
  resetState(); generationContext.state.rootVar = generationContext.makeNode('Root');
  generationContext.registerHook('shared', definition, { parameterNames: ['value'] });
  for (const codes of resultSets) {
    const action = generationContext.getNode(generationContext.makeNode('Action')); action.hook = 'shared'; action.hookArguments = ['11'];
    for (const code of codes) action.reactions.push({ code, target: generationContext.makeNode('Result') });
    generationContext.getNode(generationContext.state.rootVar).choices.push({ label: 'Action', targetVarName: action.varName });
  }
  return generationContext.emitLua('native-result-policy');
}

/** Real factory edges and hook dispatch; game effects are STUBBED. */
/** Instrument emitted entry points only after canonical body validation. */
function stubHookEntries(source: string, hooks: readonly string[], capture: readonly string[]): string {
  return source + '\n' + hooks.map(name => `do local original = ${name}
${name} = function(dialogObject, ...)
  local x, y, z = ...
${capture.join('\n')}
  return original(dialogObject, ...)
end end`).join('\n');
}

function worldRoutingScript(adapter: string, method: string): string {
  const capture = ['-- STUBBED game effect, independent native result routing',
    `dialogObject = { ${method} = function() probe_calls = probe_calls + 1; return probe_result end }`];
  if (adapter === 'typescript') {
    const args = { activateBlock: [1, 2, 3, true], activateBlockSwitch: [1, 2, 3], moveTo: [1, 2, 3],
      giveGravity: [true], destroyShip: ['ENTITY_SHIP_fixture'], callTutorial: ['intro'], giveType: [424, 5],
      hireConverationPartner: [0], unhireConverationPartner: [], spawnCrew: [42], giveMetaItem: ['HELMET', -1, 42] };
    const item = Object.entries(ITEM_METHODS).find(([, native]) => native === method);
    const aliases = { hireConverationPartner: 'hire', unhireConverationPartner: 'unhire' };
    const script = new DialogBuilder({ name: 'effect-routing' }).greeting('Root').addChoice('Action', node => {
      if (method === 'callTutorial') {
        // Preserve historical integer dispatch without certifying a removed tutorial.
        assert.throws(() => LuaEmitter.emit(new DialogBuilder({ name: 'unsupported' }).greeting('Root')
          .addChoice('Tutorial', b => b.callTutorial('intro')).build()), /UNSUPPORTED_NATIVE_TUTORIAL/);
        node.customHook({ funcName: 'legacyTutorialNoop', body: ['return dialogObject:callTutorial("intro")'] }, {
          0: new DialogNode('legacyResult', 'Legacy return, not tutorial success'),
        });
      } else if (item) node.sell(item[0] as 'laser', 42);
      else node[aliases[method] ?? method](...args[method]);
    }).build();
    script.root = script.root!.choices[0].target;
    return stubHookEntries(LuaEmitter.emit(script), [script.root.hook!.funcName], capture);
  }
  resetState();
  const types = { activateBlock: 'npc_activate_block', activateBlockSwitch: 'npc_activate_block', moveTo: 'npc_move_to',
    giveGravity: 'npc_give_gravity', destroyShip: 'npc_destroy_ship', callTutorial: 'npc_custom_hook', giveType: 'npc_give_type',
    hireConverationPartner: 'npc_hire', unhireConverationPartner: 'npc_unhire', spawnCrew: 'npc_spawn_crew', giveMetaItem: 'npc_give_meta_item' };
  const item = Object.entries(ITEM_METHODS).find(([, native]) => native === method);
  const fields = { X: 1, Y: 2, Z: 3, STATE: method === 'activateBlockSwitch' ? 'toggle' : 'true', UID: 'ENTITY_SHIP_fixture', NAME: 'intro',
    BODY: 'return dialogObject:callTutorial("intro")',
    TYPE_ID: 424, COUNT: 5, PRICE: method === 'hireConverationPartner' ? 0 : 42, META_TYPE: 'HELMET', SUB_TYPE: -1, COST: 42, ITEM: item?.[0] };
  if (method === 'callTutorial') {
    generationContext.state.rootVar = generationContext.processActionBlock({ type: 'npc_call_tutorial', getFieldValue: () => 'intro',
      getInputTargetBlock: () => null, getNextBlock: () => null }, 'root');
    assert.throws(() => generationContext.emitLua('unsupported-tutorial'), /UNSUPPORTED_NATIVE_TUTORIAL/);
    resetState();
  }
  generationContext.state.rootVar = generationContext.processActionBlock({ type: item ? 'npc_sell_item' : types[method], getFieldValue: (name: string) => fields[name], getInputTargetBlock: () => null, getNextBlock: () => null }, 'root');
  const hook = generationContext.getNode(generationContext.state.rootVar).hook;
  return stubHookEntries(generationContext.emitLua('world-routing'), [hook], capture);
}

/** Real LuaJ execution and Java enum lookup; inventory/crew mutations remain STUBBED. */
function inventoryParameterScript(adapter: string, mutate = false): string {
  const rows: Array<[string, any, string[], string[][]]> = [];
  const badCost = ['nil', 'false', '"1"', '-1', '2147483648', '1.5', '0/0', 'math.huge'];
  const add = (method: string, api: any, type: string, fields: Record<string, unknown>, expected: string[], invalid: string[][]) => {
    resetState();
    const action = generationContext.getNode(generationContext.processActionBlock({ type, getFieldValue: (name: string) => fields[name], getInputTargetBlock: () => null, getNextBlock: () => null }, 'root'));
    const definition = adapter === 'typescript' ? api : { ...generationContext.state.hooks.get(action.hook), params: action.hookArguments };
    rows.push([method, definition, expected, invalid]);
  };
  add('giveType', Hooks.giveType(32767, 2147483647), 'npc_give_type', { TYPE_ID: 32767, COUNT: 2147483647 }, ['32767', '2147483647'], [
    ...['nil', 'false', '"1"', '0', '-1', '32768', '1.5', '0/0', 'math.huge'].map(value => [value, '1']),
    ...['0', ...badCost].map(value => ['1', value]),
  ]);
  const factories = { laser: Hooks.giveLaser, sniper: Hooks.giveSniperRifle, rocket: Hooks.giveRocketLauncher,
    helmet: Hooks.giveHelmet, healing: Hooks.giveHealingBeam, power: Hooks.givePowerSupplyBeam, marker: Hooks.giveMarkerBeam,
    transporter: Hooks.giveTransporterBeacon, grapple: Hooks.giveGrappleBeam, torch: Hooks.giveTorchBeam,
    prohibiter: Hooks.giveBuildProhibiter, flashlight: Hooks.giveFlashLight };
  for (const [item, method] of Object.entries(ITEM_METHODS)) add(method, factories[item](2147483647), 'npc_sell_item',
    { ITEM: item, PRICE: 2147483647 }, ['2147483647'], badCost.map(value => [value]));
  add('spawnCrew', Hooks.spawnCrew(2147483647), 'npc_spawn_crew', { PRICE: 2147483647 }, ['2147483647'], badCost.map(value => [value]));
  for (const meta of META_TYPES) add('giveMetaItem', Hooks.giveMetaItem(meta, -32768, 0), 'npc_give_meta_item',
    { META_TYPE: meta, SUB_TYPE: -32768, COST: 0 }, [luaStringLiteral(meta), '-32768', '0'], [
      ...['nil', 'false', '"entity"', '"WEAPON); injected()"'].map(value => [value, '0', '0']),
      ...['nil', 'false', '"0"', '-32769', '32768', '1.5', '0/0', 'math.huge'].map(value => [luaStringLiteral(meta), value, '0']),
      ...badCost.map(value => [luaStringLiteral(meta), '0', value]),
    ]);
  const lines = ['local cases = {}'];
  for (const [method, definition, expected, invalid] of rows) {
    const body = definition.body.join('\n');
    const guarded = mutate ? body.replace(/if type\([^\n]+ then/g, 'if false then') : body;
    lines.push('do', 'local calls = 0', 'local args', `local receiver = { ${method} = function(self, ...) calls = calls + 1; args = {...}; return 0 end }`,
      `local function effect(dialogObject, ${definition.parameterNames.join(', ')})`, guarded, 'end',
      `assert(effect(receiver, ${definition.params.join(', ')}) == 0, "grant result mismatch")`, 'assert(calls == 1, "grant effect count mismatch")');
    for (const [index, value] of expected.entries()) lines.push(`assert(${method === 'giveMetaItem' && index === 0 ? 'args[1]:name()' : 'args[' + (index + 1) + ']'} == ${value}, "grant argument mismatch")`);
    for (const args of invalid) lines.push(`local ok, err = pcall(effect, receiver, ${args.join(', ')})`,
      'assert(not ok, "invalid grant accepted")', 'assert(string.find(tostring(err), "INVALID_", 1, true), "wrong grant failure")', 'assert(calls == 1, "invalid grant reached effect")');
    lines.push('end');
  }
  lines.push('return { { native:format("item guards and enum bindings checked"), "item guards and enum bindings checked" } }');
  return lines.join('\n');
}

/** Generate the same native graph on either side of the helper threshold. */
function compilerGraph(adapter: string, scaled: boolean): string {
  let source: string;
  if (adapter === 'typescript') {
    const script = new ScriptDefinition({ name: 'native-compiler-boundary' });
    script.root = new DialogNode('root', 'Root');
    for (let index = 1; index < (scaled ? 196 : 122); index++) script.root.addChoice('Choice', new DialogNode('node' + index, 'Node'));
    source = LuaEmitter.emit(script);
  } else {
    resetState(); generationContext.state.rootVar = generationContext.makeNode('Root');
    const contextual = adapter === 'context';
    if (contextual) generationContext.state.runtimeVariables.add('probe');
    const root = generationContext.getNode(generationContext.state.rootVar);
    for (let index = 1; index < (scaled ? 194 : 122) - Number(contextual); index++) root.choices.push({ label: 'Choice', targetVarName: generationContext.makeNode('Node') });
    source = generationContext.emitLua('native-compiler-boundary');
  }
  return source;
}

/** Probe the flat LuaJ limit independently of nested helper scopes. */
function compilerBoundaryScript(adapter: string, mutate: boolean): string {
  const source = compilerGraph(adapter, false);
  assert.doesNotMatch(source, /__npc_graph/);
  const header = 'function create(dialogObject, bindings)';
  const count = (lua: string) => [...lua.slice(lua.indexOf(header)).matchAll(/^  local \w+\s+=/gm)].length + 2;
  assert.equal(count(source), adapter === 'typescript' ? 126 : 128);
  const fill = compilerProfile.createLocalLimit - count(source) + Number(mutate);
  const padding = Array.from({ length: fill }, (_, i) => '  local boundary' + i + ' = 0').join('\n');
  const padded = source.replace('  return dSys', padding + '\n  return dSys');
  assert.equal(count(padded), mutate ? 201 : 200);
  return constructGraph(padded);
}

function constructGraph(source: string): string {
  return source + '\nlocal graph = create(native, luajava.newInstance("javax.script.SimpleBindings"))\nassert(graph:getMainState() ~= nil, "native boundary graph missing")\nreturn { {native:format("boundary graph constructed"), "boundary graph constructed"} }';
}

/** Legacy parametric descriptors and graph; world methods/destinations are STUBBED. */
function positionBindingScript(adapter: string, method: PositionMethod, mutation = ''): string {
  // Execute the real generated call against a recording Lua receiver. No world
  // action is invoked; this qualifies argument marshalling, not game effects.
  const capture = [
    '-- STUBBED world-effect boundary; descriptor invocation remains native',
    'dialogObject = {',
    `  ${method} = function(self, a, b, c, ...)`,
    '    assert(a == x and b == y and c == z, "position argument order mismatch")',
    '    assert(b == -2147483648 and c == 2147483647, "position coordinate payload mismatch")',
    method === 'activateBlock'
      ? '    assert(select("#", ...) == 1 and type((...)) == "boolean" and (...) == (a == -22), "position boolean payload mismatch")'
      : '    assert(select("#", ...) == 0, "position argument count mismatch")',
    '    probe_seen = -a',
    method === 'isAtBlock' ? '    return probe_result == 0' : '    return probe_result',
    '  end',
    '}',
  ];
  let source: string;
  const hooks: string[] = [];
  if (adapter === 'typescript') {
    const script = new ScriptDefinition({ name: 'native-position-bindings' });
    script.root = new DialogNode('root', 'probe root', 1);
    for (const [name, x] of [['first', -11], ['second', -22]] as const) {
      const definition = method === 'activateBlock' ? Hooks.activateBlock(x, -2147483648, 2147483647, x === -22) : Hooks[method](x, -2147483648, 2147483647);
      const action = new DialogNode(name, 'probe ' + name, 1).setHook(script.registerHook(definition));
      hooks.push(definition.funcName);
      if (method !== 'moveTo') {
        const yes = new DialogNode(name + '_yes', 'probe ' + name + '_yes', 1);
        action.addReaction(0, yes);
        if (method === 'activateBlock') action.addReaction(1, yes);
      }
      action.addReaction(-1, new DialogNode(name + '_no', 'probe ' + name + '_no', 1));
      script.root.addChoice(name, action);
    }
    source = LuaEmitter.emit(script);
  } else {
    resetState(); generationContext.state.rootVar = generationContext.makeNode('probe root', 1);
    for (const [name, x] of [['first', -11], ['second', -22]] as const) {
      const fields = { X: x, Y: -2147483648, Z: 2147483647, STATE: method === 'activateBlockSwitch' ? 'toggle' : String(x === -22) };
      const type = method === 'isAtBlock' ? 'npc_is_at_block' : method === 'moveTo' ? 'npc_move_to' : 'npc_activate_block';
      // This independent payload recipe qualifies the retained parametric
      // compatibility profile. Strict typed position reads have native context/
      // geometry counter-tests in dialogue-conditions.test.ts, not this double.
      const action = generationContext.getNode(generationContext.processActionBlock({ type,
        data: JSON.stringify({ conditionProfile: 'legacy-v1' }),
        getFieldValue: (key: string) => fields[key], getInputTargetBlock: () => null, getNextBlock: () => null }, generationContext.state.rootVar));
      action.text = 'probe ' + name;
      hooks.push(action.hook);
      if (method === 'moveTo') {
        assert.deepEqual(action.reactions.map(reaction => reaction.code), [-1]);
        generationContext.getNode(action.reactions[0].target).text = 'probe ' + name + '_no';
        generationContext.getNode(generationContext.state.rootVar).choices.push({ label: name, targetVarName: action.varName });
        continue;
      }
      generationContext.getNode(action.reactions[0].target).text = 'probe ' + name + '_yes';
      const failure = action.reactions.find(reaction => reaction.code === -1 && reaction.target !== action.reactions[0].target);
      assert.ok(failure, 'native position contract must own its distinct refusal target');
      const failureTarget = failure.target;
      generationContext.getNode(failureTarget).text = 'probe ' + name + '_no';
      // Binding-only recipe: normalize its explicitly STUBBED result destinations.
      action.reactions = [{ code: 0, target: action.reactions[0].target }, { code: -1, target: failureTarget }];
      if (method === 'activateBlock') action.reactions.push({ code: 1, target: action.reactions[0].target });
      generationContext.getNode(generationContext.state.rootVar).choices.push({ label: name, targetVarName: action.varName });
    }
    source = generationContext.emitLua('native-position-bindings');
  }
  source = stubHookEntries(source, [...new Set(hooks)], capture);
  if (method === 'moveTo') source += `
-- Movement has only the native -1 result; do not fabricate a success edge.
local bindings = luajava.newInstance("javax.script.SimpleBindings")
for key,value in pairs(_G) do if type(value)=="function" then bindings:put(key,value) end end
local graph = create(native,bindings)
local Transition = luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe = luajava.bindClass("GeneratedLuaTextFixture")
local greeting = graph:getFromState():getStateData():getOutput(Transition.NEXT,0)
local choices = greeting:getStateData():getOutput(Transition.NEXT,0)
Probe:assertIndependentHooks(choices:getStateData():getOutput(Transition.DIALOG_AWNSER,0),
  choices:getStateData():getOutput(Transition.DIALOG_AWNSER,1))
local results = {}
for index,expected in ipairs({11,22}) do
  local action = choices:getStateData():getOutput(Transition.DIALOG_AWNSER,index-1)
  probe_result=-1
  Probe:enterAndAssert(action,native,-1)
  assert(probe_seen==expected,"movement coordinate attachment changed")
  local success,reason=pcall(function() return action:getStateData():getOutput(Transition.DIALOG_HOOK,0) end)
  assert(not success and tostring(reason):find("FSMException",1,true),"movement must not invent a success edge")
  local target=action:getStateData():getOutput(Transition.DIALOG_HOOK,-1)
  results[#results+1]={target:getMessage(), "probe " .. (index==1 and "first" or "second") .. "_no"}
end
return results`;
  if (mutation === 'coordinate') {
    const changed = source.replace('{-11, -2147483648, 2147483647', '{-11, -2147483647, 2147483647');
    assert.notEqual(changed, source); source = changed;
  } else if (mutation === 'boolean') {
    const changed = source.replace('{-11, -2147483648, 2147483647, false}', '{-11, -2147483648, 2147483647, true}');
    assert.notEqual(changed, source); source = changed;
  }
  return source;
}

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { cwd: scratch, encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024 });
  assert.equal(result.error, undefined);
  return result;
}

function runOk(command: string, args: string[]) {
  const result = run(command, args);
  assert.equal(result.status, 0, result.stderr);
  return result;
}

function javaCase(name: string, args: string[], status: number, diagnostic: RegExp,
  fixture = 'GeneratedHookGraphFixture', completion = 'GENERATED_HOOK_GRAPH_FIXTURE_COMPLETE', completes = status === 0, tracer: string[] = []) {
  const execution = join(scratch, name + '.exec');
  executions.push(execution);
  const javaArgs = ['-ea', '-javaagent:' + agent + '=destfile=' + execution + ',append=false', '-cp', classpath, fixture, ...args];
  const result = tracer.length ? run('strace', [...tracer, 'java', ...javaArgs]) : run('java', javaArgs);
  writeFileSync(join(reports, name + '.stdout'), result.stdout);
  writeFileSync(join(reports, name + '.stderr'), result.stderr);
  assert.equal(result.status, status, result.stderr);
  assert.match(result.stdout + result.stderr, diagnostic);
  assert.equal(result.stdout.includes(completion), completes);
}

describe('Generated hooks: installed-JAR qualification', function () {
  this.timeout(180000);
  before(() => {
    for (const directory of [reports, classes, dependencies]) mkdirSync(directory, { recursive: true });
    writeFileSync(join(reports, 'runtime-profile.json'), JSON.stringify({ id: compilerProfile.id, hashes: runtimeHashes,
      createLocalLimit: compilerProfile.createLocalLimit, excessCreateLocalDiagnostic: compilerProfile.excessCreateLocalDiagnostic.source }, null, 2));
    for (const [path, artifact, sha256] of [
      [agent, 'org.jacoco.agent/0.8.13/org.jacoco.agent-0.8.13-runtime.jar', '47e700ccb0fdb9e27c5241353f8161938f4e53c3561dd35e063c5fe88dc3349b'],
      [cli, 'org.jacoco.cli/0.8.13/org.jacoco.cli-0.8.13-nodeps.jar', '8f748683833d4dc4d72cea5d6b43f49344687b831e0582c97bcb9b984e3de0a3']
    ]) {
      runOk('curl', ['--fail', '--silent', '--show-error', '--location', '--max-time', '60', 'https://repo1.maven.org/maven2/org/jacoco/' + artifact, '--output', path]);
      assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), sha256);
    }
    // Legacy support is compiled separately and is NOT part of the new-file report.
    // Its existing contract-runner gate remains independently required.
    runOk('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', dependencies, resolve(root, 'test/contracts/java/NativeHookFixture.java')]);
    runOk('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', dependencies + ':' + installed, '-d', classes,
      resolve(root, 'test/runtime/java/GeneratedHookGraphFixture.java'), resolve(root, 'test/runtime/java/GeneratedLuaTextFixture.java'), resolve(root, 'test/runtime/java/HookResultGuardFixture.java'), resolve(root, 'test/runtime/java/WorldResultRoutingFixture.java'), resolve(root, 'test/runtime/java/NativeEconomyFixture.java'), resolve(root, 'test/runtime/java/NativePlayerSaveFixture.java'), resolve(root, 'test/runtime/java/NativeCargoSaveFixture.java')]);
    scripts.set('typescript', typescriptScript());
    scripts.set('blockly', blocklyScript());
    scripts.set('typescript-roundtrip', importedScript(scripts.get('typescript')!));
    scripts.set('blockly-roundtrip', importedScript(scripts.get('blockly')!));
  });
  after(() => { rmSync(scratch, { recursive: true, force: true }); });
  afterEach(function() {
    outcomes.push({ title: this.currentTest!.fullTitle(), state: this.currentTest!.state });
    // Intermediate outcomes survive a terminated runner; only the final report
    // plus coverage gates can certify completion of the complete suite.
    writeFileSync(join(reports, 'progress.json'), JSON.stringify(outcomes, null, 2));
  });

  for (const fault of ['none', 'notification', 'construction', 'guards', 'services']) {
    it('checks central multi-NPC campaigns, two players, replay, coherent disk reopen and fault=' + fault, () => {
      const name = 'campaign-native-' + fault, path = join(reports, name + '.lua');
      writeFileSync(path, campaignNativeScript(fault));
      javaCase(name, [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
    });
  }

  for (const mode of ['never', 'after-complete', 'after-terminal'] as const) {
    it('qualifies campaign lifecycle matrix and exact controlled-clock thresholds: ' + mode, () => {
      const name = 'campaign-lifecycle-' + mode, path = join(reports, name + '.lua');
      writeFileSync(path, campaignLifecycleScript(mode));
      javaCase(name, [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
    });
  }
  it('rejects unknown campaign qualification modes rather than constructing a vacuous native recipe', () => {
    assert.throws(() => campaignLifecycleScript('unknown' as never), /UNKNOWN_CAMPAIGN_MODE/);
    assert.throws(() => campaignCrashScripts('unknown' as never), /UNKNOWN_CAMPAIGN_CRASH_POINT/);
    assert.throws(() => campaignConcurrencyScript('unknown' as never), /UNKNOWN_CAMPAIGN_CONCURRENCY_POINT/);
    assert.throws(() => campaignConcurrencyRecoveryScript('unknown' as never), /UNKNOWN_CAMPAIGN_CONCURRENCY_POINT/);
    assert.throws(() => campaignAdmissionConcurrencyScripts('unknown' as never), /UNKNOWN_CAMPAIGN_ADMISSION_MODE/);
  });
  it('qualifies campaign per-player prerequisites, objective aggregation, exact thresholds and stable display names', () => {
    const name = 'campaign-objectives', path = join(reports, name + '.lua');
    writeFileSync(path, campaignObjectivesScript());
    javaCase(name, [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
  });
  it('qualifies campaign native partner geometry, rounding thresholds and invalid-context guards', () => {
    const path = join(reports, 'campaign-position.lua'); writeFileSync(path, campaignPositionScript());
    javaCase('campaign-position', [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
  });
  for (const mode of CAMPAIGN_ADMISSION_MODES) {
    it('qualifies campaign genuine racing starts and cross-quest admission: ' + mode, () => {
      const name = 'campaign-admission-' + mode, corpus = campaignAdmissionConcurrencyScripts(mode);
      const path = join(reports, name + '.lua'), recover = join(reports, name + '-recover.lua');
      writeFileSync(path, corpus.run); writeFileSync(recover, corpus.recover);
      javaCase(name, [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
      javaCase(name + '-recover', [recover], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
    });
  }
  for (const point of CAMPAIGN_CONCURRENCY_POINTS) {
    it('qualifies campaign concurrent economic callbacks across two NPCs: ' + point, () => {
      const name = 'campaign-concurrency-' + point, path = join(reports, name + '.lua');
      writeFileSync(path, campaignConcurrencyScript(point));
      javaCase(name, [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
      const recover = join(reports, name + '-recover.lua');
      writeFileSync(recover, campaignConcurrencyRecoveryScript(point));
      javaCase(name + '-recover', [recover], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
    });
  }
  for (const point of CAMPAIGN_CRASH_POINTS) {
    it('qualifies campaign independent JVM crash and recovery: ' + point, () => {
      const name = 'campaign-crash-' + point, crash = join(reports, name + '.lua'), recover = join(reports, name + '-recover.lua');
      const corpus = campaignCrashScripts(point);
      writeFileSync(crash, corpus.interrupt); writeFileSync(recover, corpus.recover);
      const stopped = run('java', ['-ea', '-cp', classpath, 'NativeEconomyFixture', crash]);
      writeFileSync(join(reports, name + '.stdout'), stopped.stdout); writeFileSync(join(reports, name + '.stderr'), stopped.stderr);
      assert.equal(stopped.status, 73, stopped.stderr); assert.match(stopped.stdout, new RegExp('CAMPAIGN_HALT_' + point));
      javaCase(name + '-recover', [recover], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
    });
  }

  for (const roundtrip of [false,true]) for (const fault of ['none','player','cargo','metadata']) {
    it('checks complete cargo checkpoints; roundtrip=' + roundtrip + '; fault=' + fault, () => {
      const name = 'native-cargo-' + roundtrip + '-' + fault, path = join(reports, name + '.lua');
      const directory = join(scratch, name);
      writeFileSync(path, stockCargoPurchaseScript(roundtrip,fault));
      javaCase(name, [path,directory], 0, /NATIVE_CARGO_SAVE_FIXTURE_COMPLETE/, 'NativeCargoSaveFixture', 'NATIVE_CARGO_SAVE_FIXTURE_COMPLETE');
      if (fault==='none') {
        const reloaded = join(reports, name + '-read.lua');
        writeFileSync(reloaded, 'native:restore(); nativeOther:restore(); native:assertSaved(80,2); nativeOther:assertSaved(50,2); assert(native:getEntity():getCredits()==80 and native.cargo:getOverallQuantity(424)==2); return "CARGO_ASSERTIONS_COMPLETE"');
        javaCase(name + '-read', [reloaded,directory], 0, /NATIVE_CARGO_SAVE_FIXTURE_COMPLETE/, 'NativeCargoSaveFixture', 'NATIVE_CARGO_SAVE_FIXTURE_COMPLETE');
      }
    });
  }
  for (const roundtrip of [false,true]) for (const fault of ['none','player','cargo','metadata']) {
    it('checks complete quest cargo checkpoints; roundtrip=' + roundtrip + '; fault=' + fault, () => {
      const name = 'quest-cargo-' + roundtrip + '-' + fault, path = join(reports, name + '.lua');
      writeFileSync(path, questCargoScript(roundtrip,fault));
      javaCase(name, [path,join(scratch,name)], 0, /NATIVE_CARGO_SAVE_FIXTURE_COMPLETE/, 'NativeCargoSaveFixture', 'NATIVE_CARGO_SAVE_FIXTURE_COMPLETE');
    });
  }
  for (const point of ['player','cargo','committed']) {
    it('checks cargo checkpoint process halt: ' + point, () => {
      const name = 'cargo-halt-' + point, directory = join(scratch,name);
      const crashPath = join(reports,name + '.lua'), recoveryPath = join(reports,name + '-recover.lua');
      const scripts = stockCargoCrashScripts(point);
      writeFileSync(crashPath,scripts.crash); writeFileSync(recoveryPath,scripts.recover);
      const stopped = run('java',['-ea','-cp',classpath,'NativeCargoSaveFixture',crashPath,directory]);
      writeFileSync(join(reports,name + '.stdout'),stopped.stdout); writeFileSync(join(reports,name + '.stderr'),stopped.stderr);
      assert.equal(stopped.status,73,stopped.stderr);
      assert.match(stopped.stdout,new RegExp('CARGO_HALT_' + point));
      javaCase(name + '-recover',[recoveryPath,directory],0,/NATIVE_CARGO_SAVE_FIXTURE_COMPLETE/,'NativeCargoSaveFixture','NATIVE_CARGO_SAVE_FIXTURE_COMPLETE');
    });
  }
  for (const [name,before,after] of [
    ['omitted-owner','plan.state:getController():writeEntity(target,true)','if target==plan.entity then plan.state:getController():writeEntity(target,true) end'],
    ['wrong-owner','plan.targets[2] = holder:getSegmentController()','plan.targets[2] = nativeOther.owner'],
  ]) {
    it('detects cargo checkpoint mutation: ' + name, () => {
      const original = stockCargoPurchaseScript(true,'none'), changed = original.replace(before,after);
      assert.notEqual(changed,original);
      const path = join(reports, 'native-cargo-mutant-' + name + '.lua');
      writeFileSync(path, changed);
      javaCase('native-cargo-mutant-' + name, [path,join(scratch, 'cargo-mutant-' + name)], 1,
        /saved cargo quantity expected:<2> but was:<0>/, 'NativeCargoSaveFixture', 'NATIVE_CARGO_SAVE_FIXTURE_COMPLETE');
    });
  }

  it('saves and reloads actual native PlayerState credits and inventory through the engine writer in separate JVMs', () => {
    for (const mode of ['write', 'read']) {
      javaCase('native-player-save-' + mode, [join(scratch, 'native-player-entities'), mode, 'none'], 0, /NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE/,
        'NativePlayerSaveFixture', 'NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE');
    }
  });
  for (const [fault, status, diagnostic] of [
    ['lock', 0, /NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE/],
    ['lock-bypass', 1, /writer bypassed file lock/],
    ['lock-stale', 1, /expected:<80> but was:<100>/],
    ['lock-timeout', 1, /writer lock observation timed out/],
  ] as const) {
    it('checks native writer serialization ordering: ' + fault, () => {
      javaCase('native-writer-' + fault, [join(scratch, 'native-writer-' + fault), 'write', fault], status,
        diagnostic, 'NativePlayerSaveFixture', 'NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE');
    });
  }
  for (const [fault, status, diagnostic] of [
    ['lock', 0, /NATIVE_CARGO_SAVE_FIXTURE_COMPLETE/],
    ['lock-bypass', 1, /writer bypassed file lock/],
    ['lock-stale', 1, /saved cargo quantity expected:<2> but was:<0>/],
    ['lock-timeout', 1, /writer lock observation timed out/],
  ] as const) {
    it('checks cargo writer serialization ordering: ' + fault, () => {
      const name = 'cargo-writer-' + fault, path = join(reports, name + '.lua');
      writeFileSync(path, `native:verifyWriterLock("${fault}"); nativeOther:verifyWriterLock("lock"); native:assertSaved(100,2); nativeOther:assertSaved(70,2); return "CARGO_ASSERTIONS_COMPLETE"`);
      javaCase(name, [path, join(scratch, name)], status, diagnostic,
        'NativeCargoSaveFixture', 'NATIVE_CARGO_SAVE_FIXTURE_COMPLETE');
    });
  }
  it('rejects missing native player metadata instead of weakening the save assertions', () => {
    for (const player of ['SaveAlice', 'SaveBob']) {
      javaCase('native-player-save-metadata-' + player, [join(scratch, 'native-player-metadata-' + player), 'write', player],
        1, new RegExp('java.lang.AssertionError: native metadata missing: ' + player), 'NativePlayerSaveFixture', 'NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE');
    }
  });
  it('preserves the older native player checkpoint when engine file writing fails', () => {
    const directory = join(scratch, 'native-player-write-error');
    javaCase('native-player-save-write-error', [directory, 'write', 'write-error'], 1, /FileNotFoundException:[\s\S]*Not a directory/,
      'NativePlayerSaveFixture', 'NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE');
    javaCase('native-player-save-read-after-error', [directory, 'read', 'write-error'], 0, /NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE/,
      'NativePlayerSaveFixture', 'NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE');
  });
  it('records native replacement EIO without selecting partial copies', () => {
    const directory = join(scratch, 'native-replacement-error');
    const primary = join(directory, 'ENTITY_PLAYERSTATE_SaveAlice.ent');
    javaCase('native-replacement-error', [directory, 'write', 'none'], 1, /EIO.*INJECTED/,
      'NativePlayerSaveFixture', 'NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE', false,
      ['-f', '-qq', '-e', 'trace=openat,unlink,unlinkat', '-P', primary, '-e', 'inject=openat:error=EIO:when=5']);
    const trace = readFileSync(join(reports, 'native-replacement-error.stderr'), 'utf8');
    const deleted = trace.indexOf('unlink("' + primary + '") = 0');
    assert.ok(deleted >= 0, 'fault must follow successful primary deletion');
    assert.ok(trace.indexOf(' = -1 EIO (') > deleted, 'injection must reach the replacement open');
    assert.equal(existsSync(primary), false);
    assert.ok(existsSync(primary + '.old'));
    assert.ok(existsSync(join(directory, 'tmp/ENTITY_PLAYERSTATE_SaveAlice.ent.tmp')));
    javaCase('native-replacement-read', [directory, 'replacement-read', 'none'], 0,
      /NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE/, 'NativePlayerSaveFixture', 'NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE');
  });
  it('rejects a replacement-failure claim when the primary is intact', () => {
    const directory = join(scratch, 'native-replacement-intact');
    javaCase('native-replacement-intact', [directory, 'write', 'none'], 0,
      /NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE/, 'NativePlayerSaveFixture', 'NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE');
    javaCase('native-replacement-intact-oracle', [directory, 'replacement-read', 'none'], 1,
      /native reader unexpectedly accepted primary/, 'NativePlayerSaveFixture', 'NATIVE_PLAYER_SAVE_FIXTURE_COMPLETE');
  });

  it('checks actual native inventory grants, capacity refusals and unchanged credit balances', () => {
    const path = join(reports, 'native-inventory.lua');
    writeFileSync(path, nativeInventoryScript());
    javaCase('native-inventory', [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
  });
  it('checks native checkpoint owners, detached inventories and engine no-write guards', () => {
    const path = join(reports, 'native-save-targets.lua');
    writeFileSync(path, stockSaveTargetsScript());
    javaCase('native-save-targets', [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
  });
  for (const roundtrip of [false,true]) for (const file of [false,true]) {
    it('journals quest completion, refusal and replay; roundtrip=' + roundtrip + '; file=' + file, () => {
      const name = 'quest-completion-' + roundtrip + '-' + file, path = join(reports, name + '.lua');
      writeFileSync(path, questCompletionScript(roundtrip,file));
      javaCase(name, [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
    });
  }
  it('retains durable quest barriers at each injected native and SQL fault boundary', () => {
    const path = join(reports, 'quest-reward-faults.lua');
    writeFileSync(path, questRewardFaultScript());
    javaCase('quest-reward-faults', [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
  });
  it('guards quest identities, numeric boundaries and incomplete/unknown schemas without data loss', () => {
    const path = join(reports, 'quest-guards.lua');
    writeFileSync(path, questGuardScript());
    javaCase('quest-guards', [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
  });
  for (const [name, original, replacement, diagnostic] of [
    ['delivery', 'if delivered ~= 0 or afterCount ~= beforeCount+count then', 'if false then', /quest fault not exercised: 13/],
    ['credit', 'entity:setCredits(beforeCredits+credits)', '-- credit omitted', /QUEST_CREDIT_UNCONFIRMED/],
    ['save', 'local saved = _effectSaveNative(savePlan)', 'local saved = "MUTATED_SAVE_OMITTED"', /NoSuchFileException/],
    ['replay', 'if handle.status == "committed" then return 0 end\n  local phase', 'if handle.status == "committed" then dialogObject:giveType(typeId,count); return 0 end\n  local phase', /completed quest replay must not grant another reward/],
  ] as const) {
    it('rejects a quest semantic regression: ' + name, () => {
      const source = name === 'delivery' ? questRewardFaultScript() : questCompletionScript();
      // Withdrawal and reward now share guards/save calls. Mutate precisely
      // the reward helper exercised by this corpus, never the first text hit.
      const rewardOffset = source.indexOf('local function _questReward(');
      assert.ok(rewardOffset >= 0);
      const prefix = source.slice(0,rewardOffset), reward = source.slice(rewardOffset);
      assert.equal(reward.split(original).length,2,'reward mutation must have one exact target');
      const path = join(reports, 'quest-mutant-' + name + '.lua');
      writeFileSync(path, prefix + reward.replace(original,replacement));
      javaCase('quest-mutant-' + name, [path], 1, diagnostic, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
    });
  }
  it('groups real HSQLDB statements with rollback and explicit ambiguous commit failures', () => {
    const path = join(reports, 'jdbc-transactions.lua');
    writeFileSync(path, jdbcTransactionScript());
    javaCase('jdbc-transactions', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  for (const file of [false,true]) for (const roundtrip of [false,true]) {
    it('executes generated stock purchases against actual native inventory and balances; file=' + file + '; roundtrip=' + roundtrip, () => {
      const name = 'stock-purchases-' + file + '-' + roundtrip;
      const path = join(reports, name + '.lua');
      writeFileSync(path, stockPurchaseScript(file,roundtrip));
      javaCase(name, [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
    });
  }
  it('stops or safely retries every explicit purchase fault boundary with real native effects', () => {
    const path = join(reports, 'stock-purchases-faults.lua');
    writeFileSync(path, stockPurchaseFaultScript());
    javaCase('stock-purchases-faults', [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
  });
  for (const roundtrip of [false,true]) {
    it('retains per-instance purchase intents beside SQL runtime values; roundtrip=' + roundtrip, () => {
      const name = 'stock-purchases-context-' + roundtrip, path = join(reports, name + '.lua');
      writeFileSync(path, contextualPurchaseScript(roundtrip));
      javaCase(name, [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
    });
  }
  for (const [mutation, diagnostic] of [
    ['recreate', /runtime values must not recreate a purchase intent on callback replay/],
    ['shared', /separate hook instances must not share a purchase intent/],
  ] as const) {
    it('rejects contextual purchase argument regression: ' + mutation, () => {
      const name = 'stock-purchases-context-mutant-' + mutation, path = join(reports, name + '.lua');
      const changed = contextualPurchaseScript(false,mutation);
      assert.notEqual(changed, contextualPurchaseScript(false));
      writeFileSync(path, changed);
      javaCase(name, [path], 1, diagnostic, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
    });
  }
  for (const [name, original, replacement, diagnostic] of [
    ['release', '_stockAdd(shopId,typeId,count)', 'return', /full inventory must release reserved stock/],
    ['debit', 'entity:setCredits(beforeCredits-price)', '-- debit omitted', /PURCHASE_DEBIT_UNCONFIRMED/],
    ['save', 'local saved = _effectSaveNative(savePlan)', 'local saved = "MUTATED_SAVE_OMITTED"', /NoSuchFileException/],
    ['replay', 'if handle.status == "committed" then return 0 end', 'if handle.status == "committed" then dialogObject:giveType(typeId,count); return 0 end', /committed purchase replay changed game state/],
  ] as const) {
    it('rejects a purchase semantic regression: ' + name, () => {
      const source = stockPurchaseScript();
      assert.ok(source.includes(original));
      const path = join(reports, 'stock-purchases-mutant-' + name + '.lua');
      writeFileSync(path, source.replace(original, replacement));
      javaCase('stock-purchases-mutant-' + name, [path], 1, diagnostic, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
    });
  }
  it('isolates a SQL transaction from unrelated simultaneous LuaJ callers', () => {
    const path = join(reports, 'jdbc-transactions-concurrent.lua');
    writeFileSync(path, jdbcConcurrencyScript());
    javaCase('jdbc-transactions-concurrent', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('arbitrates simultaneous stock purchases across independent generated instances', () => {
    const path = join(reports, 'stock-purchases-concurrent.lua');
    writeFileSync(path, stockPurchaseConcurrencyScript());
    javaCase('stock-purchases-concurrent', [path], 0, /NATIVE_ECONOMY_FIXTURE_COMPLETE/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
  });
  it('detects concurrent overselling if the conditional stock reservation is removed', () => {
    const source = stockPurchaseConcurrencyScript();
    const changed = source.replace('AND quantity>=?', 'AND ? IS NOT NULL');
    assert.notEqual(changed, source);
    const path = join(reports, 'stock-purchases-concurrent-mutant.lua');
    writeFileSync(path, changed);
    javaCase('stock-purchases-concurrent-mutant', [path], 1, /exactly one final-item purchase must succeed/, 'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
  });
  for (const [point, phase, stock, quantity, credits, recoveredPhase, recoveredStock, nativeCheckpoint = true] of [
    ['prepared', 'prepared', 3, 0, 100],
    ['reservation_uncommitted', 'reserved', 2, 0, 100, 'prepared', 3],
    ['reserved', 'reserved', 2, 0, 100],
    ['inventory_pending', 'inventory_pending', 2, 0, 100],
    ['inventory_applied', 'inventory_pending', 2, 1, 100],
    ['inventory_confirmed', 'inventory_confirmed', 2, 1, 100],
    ['credits_pending', 'credits_pending', 2, 1, 100],
    ['credits_applied', 'credits_pending', 2, 1, 80],
    ['native_save_pending', 'native_save_pending', 2, 1, 80],
    ['native_save_applied', 'native_save_pending', 2, 1, 80],
    ['native_save_confirmed', 'native_save_confirmed', 2, 1, 80],
    ['finish_uncommitted', 'native_save_confirmed', 2, 1, 80, 'native_save_confirmed', 2],
    ['committed', 'native_save_confirmed', 2, 1, 80],
    ['committed', 'native_save_confirmed', 2, 1, 80, 'native_save_confirmed', 2, false],
  ] as const) {
    it((nativeCheckpoint ? 'checks abrupt process halt: ' : 'documents unsupported mixed-checkpoint restore: ') + point, () => {
      const name = 'stock-purchases-crash-' + point + '-' + nativeCheckpoint;
      const scripts = stockPurchaseCrashScripts(point, phase, stock, quantity, credits, recoveredPhase, recoveredStock, nativeCheckpoint);
      const interruptPath = join(reports, name + '-interrupt.lua');
      const recoverPath = join(reports, name + '-recover.lua');
      writeFileSync(interruptPath, scripts.interrupt); writeFileSync(recoverPath, scripts.recover);
      // Runtime.halt deliberately skips JaCoCo's shutdown hook. Recovery is
      // instrumented below; never register a nonexistent crash execution file.
      const halted = run('java', ['-ea', '-cp', classpath, 'NativeEconomyFixture', interruptPath]);
      writeFileSync(join(reports, name + '-interrupt.stdout'), halted.stdout);
      writeFileSync(join(reports, name + '-interrupt.stderr'), halted.stderr);
      assert.equal(halted.status, 73, halted.stderr);
      assert.ok(halted.stdout.includes('PURCHASE_HALT_' + point + ':stock=' + stock + ';quantity=' + quantity + ';credits=' + credits + ';phase=' + phase));
      assert.equal(halted.stdout.includes('NATIVE_ECONOMY_FIXTURE_COMPLETE'), false);
      javaCase(name + '-recover', [recoverPath], 0, nativeCheckpoint ? /NATIVE_ECONOMY_FIXTURE_COMPLETE/ : /UNSUPPORTED_MIXED_CHECKPOINT_DEMONSTRATED/,
        'NativeEconomyFixture', 'NATIVE_ECONOMY_FIXTURE_COMPLETE');
    });
  }
  for (const file of [false,true]) {
    it('journals actual HSQLDB claims, failures, retries and reconciliation; file=' + file, () => {
      const path = join(reports, 'effect-journal-' + file + '.lua');
      writeFileSync(path, effectJournalScript(file));
      javaCase('effect-journal-' + file, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  for (const [name, original, replacement, diagnostic] of [
    ['payload', 'stored ~= nil and stored ~= payload', 'false', /Expected journal refusal: EFFECT_OPERATION_CONFLICT/],
    ['active-lock', 'lockStatus ~= "committed" and lockStatus ~= "failed"', 'false', /active player lock must block another operation/],
  ] as const) {
    it('rejects a durable effect journal regression: ' + name, () => {
      const source = effectJournalScript();
      assert.ok(source.includes(original));
      const path = join(reports, 'effect-journal-mutant-' + name + '.lua');
      writeFileSync(path, source.replace(original, replacement));
      javaCase('effect-journal-mutant-' + name, [path], 1, diagnostic, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  for (const [name, original, replacement, diagnostic] of [
    ['autocommit', 'connection:setAutoCommit(false)', 'connection:setAutoCommit(true)', /callback failure must roll back/],
    ['detached-statements', 'local connection = _dbTransactionContext:get()', 'local connection = nil', /one connection per SQL transaction/],
  ] as const) {
    it('rejects a SQL transaction regression: ' + name, () => {
      const source = jdbcTransactionScript();
      assert.ok(source.includes(original));
      const path = join(reports, 'jdbc-transactions-mutant-' + name + '.lua');
      writeFileSync(path, source.replace(original, replacement));
      javaCase('jdbc-transactions-mutant-' + name, [path], 1, diagnostic, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }

  for (const file of [false, true]) {
    it('executes generated HSQLDB schemas, typed values and atomic helpers in ' + (file ? 'isolated files' : 'memory'), () => {
      const name = 'jdbc-' + (file ? 'file' : 'memory');
      const path = join(reports, name + '.lua');
      writeFileSync(path, persistenceScript(file));
      javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  it('qualifies offline legacy migration backup, dry-run, quarantine and interruption recovery', function () {
    this.timeout(360000);
    qualifyLegacyMigration(reports);
  });
  for (const mutate of [false, true]) {
    it('qualifies required-only HSQLDB subsystem combinations; mutation=' + mutate, () => {
      const name = 'jdbc-subsystems-' + mutate;
      const path = join(reports, name + '.lua');
      writeFileSync(path, subsystemScript(mutate));
      javaCase(name, [path], mutate ? 1 : 0, mutate ? /unexpected subsystem table/ : /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/,
        'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  it('isolates generated HSQLDB projects/modules/worlds and preserves versioned progress across disk reopen', () => {
    const path = join(reports, 'jdbc-scopes.lua');
    writeFileSync(path, persistenceScopeScript());
    javaCase('jdbc-scopes', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('qualifies native message-array identity across TextEntry construction and bound hook arguments', () => {
    const path = join(reports, 'live-message-primitives.lua');
    writeFileSync(path, `local message = native:format("Before")
local other = native:format("Independent")
local firstEntry = luajava.newInstance("org.schema.game.common.data.player.dialog.TextEntry", message, 2000)
local otherEntry = luajava.newInstance("org.schema.game.common.data.player.dialog.TextEntry", other, 2000)
local bindings = luajava.newInstance("javax.script.SimpleBindings")
local firstState = firstEntry:getState(native, nil, bindings)
local otherState = otherEntry:getState(nativeOther, nil, bindings)
local descriptor = luajava.newInstance("org.schema.game.common.data.player.dialog.DialogTextEntryHookLua", "unused", {message})
descriptor:getArguments()[1][1] = "After é 100%"
return {{firstState:getMessage(), "After é 100%"}, {otherState:getMessage(), "Independent"}}`);
    javaCase('live-message-primitives', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  for (const roundtrip of [false, true]) {
    it('preserves native quest metadata, zero steps, objective navigation and opaque sequences; roundtrip=' + roundtrip, () => {
      const name = 'quest-metadata-' + roundtrip;
      const path = join(reports, name + '.lua');
      writeFileSync(path, questScript(roundtrip));
      javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
    it('preserves sparse native result graphs across every mapped family; roundtrip=' + roundtrip, () => {
      const name = 'sparse-results-' + roundtrip;
      const path = join(reports, name + '.lua');
      writeFileSync(path, sparseResultScript(roundtrip));
      javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
    it('preserves every explicit world/item/crew/custom result and downstream SQL effect; roundtrip=' + roundtrip, () => {
      const name = 'explicit-results-' + roundtrip;
      const path = join(reports, name + '.lua');
      writeFileSync(path, resultScript(roundtrip));
      javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
    it('preserves native menu ancestry, confirmations and terminal text; roundtrip=' + roundtrip, () => {
      const name = 'menus-' + roundtrip;
      const path = join(reports, name + '.lua');
      writeFileSync(path, menuScript(roundtrip));
      javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
    it('isolates runtime SQL variables and evaluates scalar arguments on entry; roundtrip=' + roundtrip, () => {
      const name = 'runtime-variables-' + roundtrip;
      const path = join(reports, name + '.lua');
      writeFileSync(path, runtimeVariablesScript(roundtrip));
      javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
    it('executes nested branch actions and records actual native outcomes; roundtrip=' + roundtrip, () => {
      const name = 'nested-branches-' + roundtrip;
      const path = join(reports, name + '.lua');
      writeFileSync(path, branchScript(roundtrip));
      javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  it('detects inverted branch semantics in the native continuation corpus', () => {
    const source = branchScript(true);
    const changed = source.replace('>= 5) then', '< 5) then');
    assert.notEqual(changed, source);
    const path = join(reports, 'nested-branches-mutant.lua');
    writeFileSync(path, changed);
    javaCase('nested-branches-mutant', [path], 1, /wrong native branch result/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  for (const [name, mutate, diagnostic] of [
    ['step', (source: string) => source.replace(/, "start", 0\)/g, ', "start", 1)'), /quest identity or step zero changed/],
    ['parent', (source: string) => source.replace(/:add\(entry\d+, dialogObject:format\("Back to objective"\)\)/, ':add(entry, dialogObject:format("Back to objective"))'), /wrong objective parent/],
    ['sequence', (source: string) => source.replace('local literal = "left;right"', 'local literal = "leftright"'), /sequence source or binding changed/],
  ] as const) {
    it('detects native quest ' + name + ' mutations', () => {
      const source = questScript(true), changed = mutate(source);
      assert.notEqual(changed, source);
      const path = join(reports, 'quest-metadata-mutant-' + name + '.lua');
      writeFileSync(path, changed);
      javaCase('quest-metadata-mutant-' + name, [path], 1, diagnostic, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  it('preserves explicit results and custom source identity after CRLF import', () => {
    const path = join(reports, 'explicit-results-crlf.lua');
    writeFileSync(path, resultScript(true, '\r\n'));
    javaCase('explicit-results-crlf', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('detects a fabricated native result edge in a sparse imported action', () => {
    const source = sparseResultScript(true);
    const changed = source.replace(/(entry\d+):addReaction\((\w+), 0, (\w+)\)/, '$&\\n  $1:addReaction($2, -1, $3)');
    assert.notEqual(changed, source);
    const path = join(reports, 'sparse-results-mutant.lua');
    writeFileSync(path, changed);
    javaCase('sparse-results-mutant', [path], 1, /fabricated or missing native result/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  for (const [name, mutate, diagnostic] of [
    ['edge', (source: string) => {
      const pair = /^  (__npc_graph\.nodes\.entry\d+:addReaction\(__npc_graph\.hooks\.hook_instance_\d+, )0, (__npc_graph\.nodes\.entry\d+)\)\n  \1[1], (__npc_graph\.nodes\.entry\d+)\)$/m.exec(source)!;
      assert.notEqual(pair[2], pair[3]);
      return source.replace(pair[0], pair[0].replace(pair[2] + ')', pair[3] + ')'));
    }, /wrong result effect or player/],
    ['custom', (source: string) => source.replace('return dialogObject:getEntity():getCredits() - 2147483648', 'return -1'), /wrong native branch result/],
  ] as const) {
    it('detects explicit result ' + name + ' mutations', () => {
      const source = resultScript(true), changed = mutate(source);
      assert.notEqual(changed, source);
      const path = join(reports, 'explicit-results-mutant-' + name + '.lua');
      writeFileSync(path, changed);
      javaCase('explicit-results-mutant-' + name, [path], 1, diagnostic, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  for (const [name, mutate, diagnostic] of [
    ['speech-continue', (source: string) => source.replace(/^\s*entry\d+:add\(entry\d+, dialogObject:format\("Continue"\)\).*$/m, ''), /plain speech requires Continue and Goodbye/],
    ['back', (source: string) => source.replace(/:add\(entry\d+, dialogObject:format\("Back to outer"\)\)/, ':add(entry, dialogObject:format("Back to outer"))'), /wrong parent menu/],
    ['confirmation', (source: string) => source.replace('_memIncrement(player, "accepted", 1)', '_memIncrement(player, "accepted", 0)'), /confirmation effect missing/],
  ] as const) {
    it('detects native menu ' + name + ' mutations', () => {
      const source = menuScript(true), changed = mutate(source);
      assert.notEqual(changed, source);
      const path = join(reports, 'menus-mutant-' + name + '.lua');
      writeFileSync(path, changed);
      javaCase('menus-mutant-' + name, [path], 1, diagnostic, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  for (const [name, mutate, diagnostic] of [
    ['shared', (source: string) => source.replace('function create(dialogObject, bindings)', 'local __npc_shared_values = {values={},initialized={}}\nfunction create(dialogObject, bindings)')
      .replace(RUNTIME_VALUE_CONTEXT, 'local __npc_values = __npc_shared_values'), /runtime context leaked/],
    // A valid fixed quantity must reach the recording boundary; zero would only
    // prove the earlier item-count guard instead of the late-binding invariant.
    ['argument', (source: string) => source.replace(/(_contextDialog, __npc_values, __npc_values\.bound_\d+\[1\], )__npc_value\(__npc_values, "quantity"\)/,
      (_match: string, prefix: string) => prefix + '1'), /native scalar argument was captured too early/],
    ['stale', (source: string) => source.replace('__npc_values.initialized["flag"] = nil', ''), /failed read exposed stale value/],
  ] as const) {
    it('detects runtime SQL variable ' + name + ' mutations', () => {
      const source = runtimeVariablesScript(true), changed = mutate(source);
      assert.notEqual(changed, source);
      const path = join(reports, 'runtime-variables-mutant-' + name + '.lua');
      writeFileSync(path, changed);
      javaCase('runtime-variables-mutant-' + name, [path], 1, diagnostic, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  for (const roundtrip of [false, true]) {
    it('displays current native values with isolated messages and explicit Continue; roundtrip=' + roundtrip, () => {
      const name = 'live-values-' + roundtrip;
      const path = join(reports, name + '.lua');
      writeFileSync(path, liveValueScript(roundtrip));
      javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  it('qualifies the installed empty-message entry failure without masking it', () => {
    const path = join(reports, 'empty-message-entry.lua');
    writeFileSync(path, `local entry = luajava.newInstance("org.schema.game.common.data.player.dialog.TextEntry", native:format(""), 0)
local state = entry:getState(native, nil, luajava.newInstance("javax.script.SimpleBindings"))
local ok, failure = pcall(function() state:onEnter() end)
assert(not ok and tostring(failure):find("StringIndexOutOfBoundsException",1,true), "native empty-message contract changed")
return {{native:format("empty-message-failure-confirmed"), "empty-message-failure-confirmed"}}`);
    javaCase('empty-message-entry', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('enters generated empty text without replacing its visible content', () => {
    const path = join(reports, 'generated-empty-message-entry.lua');
    writeFileSync(path, `local message = ${textExpr('', 'native')}
local entry = luajava.newInstance("org.schema.game.common.data.player.dialog.TextEntry", message, 0)
local state = entry:getState(native, nil, luajava.newInstance("javax.script.SimpleBindings"))
assert(state:onEnter(), "generated empty message must enter normally")
assert(state:getDurationInMs()==0, "empty message changed authored duration")
assert(state:onEnter(), "generated empty message must support re-entry")
return {{state:getMessage(), ""}}`);
    javaCase('generated-empty-message-entry', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('checks live-value expression and read-failure boundaries through LuaJ and native formatting', () => {
    const path = join(reports, 'live-value-boundaries.lua');
    writeFileSync(path, liveValueBoundaryScript());
    javaCase('live-value-boundaries', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('checks the shared typed native display profile, conversation strings and exact cooldown seconds against native formatting', () => {
    const path = join(reports, 'shared-live-value-boundaries.lua');
    writeFileSync(path, liveValueBoundaryScript('shared-v1'));
    javaCase('shared-live-value-boundaries', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  for (const [name, before, after] of [
    ['health', 'ps:getHealth()', 'ps:getMaxHealth()'],
    ['conversation', 'dialogObject:getConversationState()', 'dialogObject:getEntity():getCredits()'],
  ]) it('rejects a wrong shared live display native read: ' + name, () => {
    const source = liveValueBoundaryScript('shared-v1'), changed = source.replace(before, after);
    assert.notEqual(changed, source);
    const path = join(reports, 'shared-live-value-mutant-' + name + '.lua');
    writeFileSync(path, changed);
    const diagnostic = name === 'health'
      ? /ComparisonFailure: conversation case 2 expected:<1\[2\]> but was:<1\[00\]>/
      : /INVALID_NATIVE_OBSERVATION/;
    javaCase('shared-live-value-mutant-' + name, [path], 1, diagnostic,
      'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('detects native live-display mutations that discard text or share it between players', () => {
    const source = liveValueScript(false);
    const mutations = [
      ['discarded', source.replaceAll('_message[1] = _text', 'local discarded = _text'), /Alice live message 0/],
      ['shared', source.replace(/local (__npc_text_\w+) = (dialogObject:format\("Reading value\.\.\."\))/g, '$1 = $1 or $2'), /shared live message 0/],
    ] as const;
    for (const [name, changed, diagnostic] of mutations) {
      assert.notEqual(changed, source);
      const path = join(reports, 'live-value-mutant-' + name + '.lua');
      writeFileSync(path, changed);
      javaCase('live-value-mutant-' + name, [path], 1, diagnostic, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    }
  });
  for (const roundtrip of [false, true]) {
    it('executes the complete persistent action chain through native edges; roundtrip=' + roundtrip, () => {
      const name = 'storage-chain-' + roundtrip;
      const path = join(reports, name + '.lua');
      writeFileSync(path, storageChainScript(roundtrip));
      javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  it('bootstraps generated HSQLDB through the native script engine and actual ServerConfig', () => {
    const source = emitHsqlConnection({projectId: 'native_bootstrap', moduleId: 'main'}, []).join('\n') + `
assert(_worldName == "fixture", "wrong native world directory")
assert(_dbGet("SELECT project_id FROM npc_creator_schema WHERE id=1") == "native_bootstrap")
_dbExec("SHUTDOWN")
return "NATIVE_BOOTSTRAP_OK"`;
    const path = join(reports, 'native-script-engine-bootstrap.lua');
    writeFileSync(path, `
local Config = luajava.bindClass("org.schema.game.server.data.ServerConfig")
Config.WORLD:setCurrentState("Fixture")
local Fixture = luajava.bindClass("GeneratedLuaTextFixture")
assert(Fixture:evaluateScriptEngine(${luaStringLiteral(source)}) == "NATIVE_BOOTSTRAP_OK")
return {{native:format("bootstrap"), "bootstrap"}}`);
    javaCase('native-script-engine-bootstrap', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    const original = readFileSync(path, 'utf8');
    const obsoleteGetter = original.replace('WORLD:getCurrentState()', 'WORLD:getString()');
    assert.notEqual(obsoleteGetter, original);
    const mutantPath = join(reports, 'native-script-engine-obsolete-getter.lua');
    writeFileSync(mutantPath, obsoleteGetter);
    javaCase('native-script-engine-obsolete-getter', [mutantPath], 1, /attempt to call nil/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('closes all acquired JDBC resources after every injected failure, preserving primary and cleanup errors', () => {
    const path = join(reports, 'jdbc-faults.lua');
    writeFileSync(path, jdbcFaultScript());
    javaCase('jdbc-faults', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  for (const roundtrip of [false, true]) {
    for (const disk of [false, true]) {
      it('HSQLDB API world storage, player values and reopen; roundtrip=' + roundtrip + ', disk=' + disk, () => {
        const name = 'hsql-api-' + roundtrip + '-' + disk;
        const path = join(reports, name + '.lua');
        writeFileSync(path, hsqlApiScript(roundtrip, disk));
        javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
      });
    }
    it('credit adjustments preserve real PlayerState balances; roundtrip=' + roundtrip, () => {
      const name = 'credit-adjustments-' + roundtrip;
      const path = join(reports, name + '.lua');
      writeFileSync(path, creditScript(roundtrip));
      javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  for (const [name, original, replacement] of [
    ['false-default', 'if _value == nil then return _fallback() end', 'if not _value then return _fallback() end'],
    ['world-directory', 'tostring(_ServerConfig.WORLD:getCurrentState()):lower()', 'tostring(123)'],
  ]) {
    it('rejects the HSQLDB API regression mutant: ' + name, () => {
      const source = hsqlApiScript(false, true, '_mutant_' + name.replaceAll('-', '_'));
      assert.ok(source.includes(original));
      const path = join(reports, 'hsql-api-mutant-' + name + '.lua');
      writeFileSync(path, source.replaceAll(original, replacement));
      javaCase('hsql-api-mutant-' + name, [path], 1, /false lost|API state crossed world directories/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  it('rejects a credit adjustment mutant that charges an underfunded player', () => {
    const source = creditScript(false);
    const original = 'if _creditNext < 0 then return -1 end';
    assert.ok(source.includes(original));
    const path = join(reports, 'credit-adjustments-mutant-overdraft.lua');
    writeFileSync(path, source.replaceAll(original, '-- overdraft guard removed'));
    javaCase('credit-adjustments-mutant-overdraft', [path], 1, /CREDIT_WRITE_UNCONFIRMED/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  for (const [name, original, replacement] of [
    ['module', 'return _moduleId .. ":" .. key', 'return key'],
    ['project', '"NPC_P_" .. _projectId:upper()', '"NPC_P_SHARED"'],
  ]) {
    it('rejects the HSQLDB scope regression mutant: ' + name, () => {
      const source = persistenceScopeScript();
      assert.ok(source.includes(original));
      const path = join(reports, 'jdbc-scope-mutant-' + name + '.lua');
      writeFileSync(path, source.replaceAll(original, replacement));
      javaCase('jdbc-scope-mutant-' + name, [path], 1, /LuaError/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  for (const [name, original, replacement] of [
    ['false-default', 'if value == nil then return fallback end', 'if not value then return fallback end'],
    ['nil-binding', 'for i = 1, count do', 'for i in ipairs(args) do'],
    ['stock-predicate', 'AND quantity>=?', 'AND ? IS NOT NULL'],
    ['shared-player-key', 'return key\nend', 'return "ENTITY_PLAYERSTATE_shared"\nend'],
    ['legacy-ownership', '_dbGet("SELECT COUNT(*) FROM PUBLIC." .. _dbIdentifier(name)) > 0 then', '_dbGet("SELECT COUNT(*) FROM PUBLIC." .. _dbIdentifier(name)) < 0 then'],
  ]) {
    it('rejects the persistence regression mutant: ' + name, () => {
      const path = join(reports, 'jdbc-mutant-' + name + '.lua');
      const source = persistenceScript(false);
      assert.ok(source.includes(original));
      writeFileSync(path, source.replace(original, replacement));
      javaCase('jdbc-mutant-' + name, [path], 1, /LuaError/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  it('rejects a mutant that leaks the JDBC result set on failure', () => {
    const path = join(reports, 'jdbc-mutant-leak.lua');
    writeFileSync(path, jdbcFaultScript().replace('resources[#resources + 1] = rs', '-- result intentionally leaked'));
    javaCase('jdbc-mutant-leak', [path], 1, /cleanup order for next/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });

  for (const name of ['typescript', 'blockly', 'typescript-roundtrip', 'blockly-roundtrip']) {
    it(name + ': preserves the real graph, independent reactions and bound arguments', () => {
      const path = join(reports, name + '.lua');
      writeFileSync(path, scripts.get(name)!);
      javaCase(name, [path], 0, /^GENERATED_HOOK_GRAPH_ASSERTIONS_COMPLETE nodes=7 reactions=4 arguments=11,22 results=0,-1$/m);
    });
    it(name + ': detects an intentionally shared descriptor', () => {
      const path = join(reports, name + '-shared.lua');
      writeFileSync(path, scripts.get(name)!.replaceAll('hook_instance_2', 'hook_instance_1'));
      javaCase(name + '-shared', [path], 1, /AssertionError: expected:<7> but was:<5>/);
    });
    it(name + ': detects an intentionally changed bound argument', () => {
      const path = join(reports, name + '-argument.lua');
      writeFileSync(path, scripts.get(name)!.replace('{22}', '{11}'));
      javaCase(name + '-argument', [path], 1, /AssertionError: expected:<22> but was:<11>/);
    });
  }
  it('rejects a fixture invocation without an input path', () => {
    javaCase('missing-input', [], 1, /IllegalArgumentException: expected one generated Lua path/);
  });
  it('compiles hostile literals and headers and renders text using the installed downstream formatters', () => {
    const path = join(reports, 'text.lua');
    writeFileSync(path, textScript());
    javaCase('text', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('detects intentionally corrupted percent handling', () => {
    const path = join(reports, 'text-percent-mutant.lua');
    writeFileSync(path, textScript().replace('dialogObject:format("100% /', 'dialogObject:format("100%% /'));
    javaCase('text-percent-mutant', [path], 1, /ComparisonFailure: conversation case 1/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('rejects a text fixture invocation without input', () => {
    javaCase('text-missing-input', [], 1, /IllegalArgumentException: expected one generated Lua path/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('rejects an empty text corpus instead of reporting vacuous success', () => {
    const path = join(reports, 'text-empty.lua');
    writeFileSync(path, 'return {}');
    javaCase('text-empty', [path], 1, /AssertionError: the generated text corpus must not be empty/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('preserves condition truth tables after import and regeneration in real LuaJ', () => {
    const path = join(reports, 'conditions.lua');
    writeFileSync(path, conditionScript());
    javaCase('conditions', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('detects a mutation changing regenerated conditions to false', () => {
    const path = join(reports, 'conditions-mutant.lua');
    writeFileSync(path, conditionScript(true));
    javaCase('conditions-mutant', [path], 1, /ComparisonFailure: conversation case/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('constructs native notifications with verified type, receiver and formatted text for both generators', () => {
    const path = join(reports, 'messages.lua');
    writeFileSync(path, messageScript());
    javaCase('messages', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('detects the historical mutation using INFO for a warning', () => {
    const path = join(reports, 'messages-mutant.lua');
    writeFileSync(path, messageScript(true));
    javaCase('messages-mutant', [path], 1, /server-message type mismatch/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('detects the historical overloaded constructor losing the receiver and selecting admin-only', () => {
    const path = join(reports, 'messages-receiver-mutant.lua');
    writeFileSync(path, messageScript(false, true));
    javaCase('messages-receiver-mutant', [path], 1, /server-message receiver mismatch: 0 admin=true/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  for (const adapter of ['typescript', 'blockly']) {
    for (const method of ['activateBlock', 'activateBlockSwitch', 'moveTo', 'giveGravity', 'destroyShip', 'callTutorial',
      'giveType', 'hireConverationPartner', 'unhireConverationPartner', 'spawnCrew', 'giveMetaItem', ...Object.values(ITEM_METHODS)]) {
      it(adapter + ': native graph routes every ' + method + ' result with STUBBED game effects', () => {
        const path = join(reports, adapter + '-world-' + method + '.lua');
        writeFileSync(path, worldRoutingScript(adapter, method));
        javaCase(adapter + '-world-' + method, [path, method], 0, /WORLD_RESULT_ROUTING_FIXTURE_COMPLETE/, 'WorldResultRoutingFixture', 'WORLD_RESULT_ROUTING_FIXTURE_COMPLETE');
      });
    }
    it(adapter + ': checks item argument guards and native enums without game effects', () => {
      const path = join(reports, adapter + '-item-parameters.lua');
      writeFileSync(path, inventoryParameterScript(adapter));
      javaCase(adapter + '-item-parameters', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
    it(adapter + ': detects removed item guards before an invalid grant', () => {
      const path = join(reports, adapter + '-item-parameters-mutant.lua');
      writeFileSync(path, inventoryParameterScript(adapter, true));
      javaCase(adapter + '-item-parameters-mutant', [path], 1, /invalid grant accepted/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
    it(adapter + ': detects the historical inventory-full result -2 mutation', () => {
      const path = join(reports, adapter + '-grant-result-mutant.lua');
      const source = worldRoutingScript(adapter, 'giveType');
      const mutant = source.replace(':addReaction(hook_instance_1, -1,', ':addReaction(hook_instance_1, -2,');
      assert.notEqual(mutant, source); writeFileSync(path, mutant);
      javaCase(adapter + '-grant-result-mutant', [path, 'giveType'], 1, /FSMException:[\s\S]*DIALOG_HOOK[\s\S]*not found/, 'WorldResultRoutingFixture', 'WORLD_RESULT_ROUTING_FIXTURE_COMPLETE');
    });
    it(adapter + ': detects the historical destroy-success code 0 mutation', () => {
      const path = join(reports, adapter + '-world-destroy-mutant.lua');
      const source = worldRoutingScript(adapter, 'destroyShip');
      const mutant = source.replace(':addReaction(hook_instance_1, 1,', ':addReaction(hook_instance_1, 0,');
      assert.notEqual(mutant, source); writeFileSync(path, mutant);
      javaCase(adapter + '-world-destroy-mutant', [path, 'destroyShip'], 1, /FSMException:[\s\S]*DIALOG_HOOK[\s\S]*not found/, 'WorldResultRoutingFixture', 'WORLD_RESULT_ROUTING_FIXTURE_COMPLETE');
    });
    it(adapter + ': accepts mapped int32 results and prevents native transitions for invalid results and exceptions', () => {
      const path = join(reports, adapter + '-result-guard.lua');
      writeFileSync(path, resultGuardScript(adapter));
      javaCase(adapter + '-result-guard', [path], 0, /HOOK_RESULT_UNMAPPED:shared/, 'HookResultGuardFixture', 'HOOK_RESULT_GUARD_FIXTURE_COMPLETE');
      assert.match(readFileSync(join(reports, adapter + '-result-guard.stderr'), 'utf8'), /HOOK_EXECUTION_FAILED:shared/);
    });
    it(adapter + ': detects a removed result check by the real premature zero-exit path', () => {
      const path = join(reports, adapter + '-result-guard-mutant.lua');
      const source = resultGuardScript(adapter);
      const mutant = source.replace(/if type\(_result\)[^\n]+ then/g, 'if false then');
      assert.notEqual(mutant, source);
      writeFileSync(path, mutant);
      javaCase(adapter + '-result-guard-mutant', [path], 0, /L01_NATIVE_MISSING_TRANSITION_THROWN/, 'HookResultGuardFixture', 'HOOK_RESULT_GUARD_FIXTURE_COMPLETE', false);
    });
    for (const method of ['activateBlock', 'activateBlockSwitch', 'moveTo', 'isAtBlock'] as const) {
      it(adapter + ': native position bindings for ' + method + ' with STUBBED world methods', () => {
        const name = adapter + '-position-' + method;
        const path = join(reports, name + '.lua');
        writeFileSync(path, positionBindingScript(adapter, method));
        if (method === 'moveTo') javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/,
          'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
        else javaCase(name, [path], 0, /GENERATED_HOOK_GRAPH_ASSERTIONS_COMPLETE nodes=7 reactions=4 arguments=11,22 results=0,-1/);
      });
    }
    for (const mutation of ['coordinate', 'boolean']) {
      it(adapter + ': detects mutated position ' + mutation + ' bindings', () => {
        const name = adapter + '-position-' + mutation + '-mutant';
        const path = join(reports, name + '.lua');
        writeFileSync(path, positionBindingScript(adapter, 'activateBlock', mutation));
        javaCase(name, [path], 1, new RegExp('position ' + mutation + ' payload mismatch'));
      });
    }
    it(adapter + ': compiles and constructs the boundary graph with exactly 200 create locals', () => {
      const path = join(reports, adapter + '-compiler-boundary.lua');
      writeFileSync(path, compilerBoundaryScript(adapter, false));
      javaCase(adapter + '-compiler-boundary', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
    it(adapter + ': native compiler rejects a mutation adding the 201st create local', () => {
      const path = join(reports, adapter + '-compiler-excess.lua');
      writeFileSync(path, compilerBoundaryScript(adapter, true));
      // Each immutable LuaJ profile throws its own exact limit diagnostic.
      // The pair differs by one verified local; generic runtime failures do not pass.
      javaCase(adapter + '-compiler-excess', [path], 1, compilerProfile.excessCreateLocalDiagnostic, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  for (const adapter of ['typescript', 'blockly', 'context']) {
    it(adapter + ': constructs the original large graph through unmodified generated helpers', () => {
      const source = compilerGraph(adapter, true);
      assert.match(source, /local __npc_graph = /);
      const name = adapter + '-compiler-scaled';
      const path = join(reports, name + '.lua');
      writeFileSync(path, constructGraph(source));
      javaCase(name, [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  it('rejects a guard fixture invocation without input', () => {
    javaCase('result-guard-missing-input', [], 1, /IllegalArgumentException: expected one guarded Lua path/, 'HookResultGuardFixture', 'HOOK_RESULT_GUARD_FIXTURE_COMPLETE');
  });
  for (const mutate of [false, true]) {
    it('counts the runtime SQL context in the native create-local boundary; excess=' + mutate, () => {
      const name = 'runtime-variables-locals-' + mutate;
      const path = join(reports, name + '.lua');
      writeFileSync(path, compilerBoundaryScript('context', mutate));
      javaCase(name, [path], mutate ? 1 : 0,
        mutate ? compilerProfile.excessCreateLocalDiagnostic : /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/,
        'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
    });
  }
  it('rejects invalid world fixture invocations', () => {
    javaCase('world-missing-input', [], 1, /IllegalArgumentException: expected Lua path and world method/, 'WorldResultRoutingFixture', 'WORLD_RESULT_ROUTING_FIXTURE_COMPLETE');
    javaCase('world-invalid-method', ['unused.lua', 'unknown'], 1, /IllegalArgumentException: unknown fixture world method/, 'WorldResultRoutingFixture', 'WORLD_RESULT_ROUTING_FIXTURE_COMPLETE');
  });
  it('qualifies actual move/toggle failure returns without a conversation partner or world effects', () => {
    const path = join(reports, 'world-no-partner.lua');
    writeFileSync(path, 'return { { native:format(tostring(native:moveTo(-1, 0, 1))), "-1" }, { native:format(tostring(native:activateBlockSwitch(-1, 0, 1))), "-1" } }');
    javaCase('world-no-partner', [path], 0, /GENERATED_LUA_TEXT_FIXTURE_COMPLETE/, 'GeneratedLuaTextFixture', 'GENERATED_LUA_TEXT_FIXTURE_COMPLETE');
  });
  it('requires 100% lines and branches on every shared Java fixture; physical toll has its mandatory service gate', () => {
    const merged = join(scratch, 'merged.exec');
    const xml = join(reports, 'jacoco.xml');
    runOk('java', ['-jar', cli, 'merge', ...executions, '--destfile', merged]);
    runOk('java', ['-jar', cli, 'report', merged, '--classfiles', classes, '--sourcefiles', resolve(root, 'test/runtime/java'), '--xml', xml]);
    const report = readFileSync(xml, 'utf8');
    assert.equal([...report.matchAll(/<sourcefile name=/g)].length, 7);
    for (const file of ['GeneratedHookGraphFixture.java', 'GeneratedLuaTextFixture.java', 'HookResultGuardFixture.java', 'WorldResultRoutingFixture.java', 'NativeEconomyFixture.java', 'NativePlayerSaveFixture.java', 'NativeCargoSaveFixture.java']) {
      const source = new RegExp('<sourcefile name="' + file + '">([\\s\\S]*?)<\\/sourcefile>').exec(report);
      assert.ok(source, 'new Java fixture must appear in the coverage denominator');
      for (const type of ['LINE', 'BRANCH']) {
      const counter = new RegExp('<counter type="' + type + '" missed="(\\d+)" covered="(\\d+)"/>').exec(source[1]);
      assert.ok(counter, 'missing ' + type + ' counter');
      assert.equal(Number(counter[1]), 0, type + ' coverage must be 100%');
      assert.ok(Number(counter[2]) > 0, type + ' coverage denominator must be positive');
        console.log(file + '_' + type + '_100_PERCENT ' + counter[2] + '/' + counter[2]);
      }
    }
  });
});
