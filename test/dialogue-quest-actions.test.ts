/** Literal quest contracts with independent two-player native effect assertions. */
import assert from 'node:assert/strict';
import { decodeDialogueQuestAction, createDialogueQuestActionHook, dialogueQuestActionFeatures,
  isDialogueQuestActionKind, validateDialogueQuestActionScope, DIALOGUE_QUEST_ACTIONS,
  dialogueQuestActionContract, type DialogueQuestAction } from '../src/core/DialogueQuestActions.js';
import { QUEST_INVOCATION_BINDING } from '../src/db/QuestEffects.js';
import * as questContracts from '../src/core/DialogueQuestActions.js';
import { DialogNode, ScriptDefinition, HsqlState, dialogueFromScript, compileDialogue } from '../src/index.js';
import { lowerScriptDefinition } from '../src/emitter/ScriptDefinitionLowering.js';
import { compileNativeDialogue } from '../src/emitter/NativeDialogueEmitter.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { dialogueFromGenerator } from '../src/core/DialogueAdapters.js';

const actions: DialogueQuestAction[] = [
  { kind: 'quest-start', questId: 'delivery', step: 1 },
  { kind: 'quest-set-step', questId: 'delivery', step: 2 },
  { kind: 'quest-fail', questId: 'delivery' },
  { kind: 'quest-handover', questId: 'delivery', operationId: 'three_crates', typeId: 488, count: 3, nextStep: 2 },
  { kind: 'quest-complete', questId: 'delivery', credits: 25000, typeId: 0, count: 0 },
  { kind: 'quest-reward', questId: 'delivery', operationId: 'loyalty', credits: 0, typeId: 0, count: 0,
    reputationNpcId: 'guild', reputationDelta: 15, flagName: 'delivered', flagValue: true },
];

describe('Literal quest contracts', () => {
  it('publishes owned helper descriptors rather than assuming universal native result meanings', () => {
    assert.equal(Object.hasOwn(questContracts, 'DIALOGUE_QUEST_ACTIONS'), true);
    assert.deepEqual(Object.keys(DIALOGUE_QUEST_ACTIONS), ['quest-offer-status', ...actions.map(action => action.kind)]);
    assert.equal(Object.isFrozen(DIALOGUE_QUEST_ACTIONS), true);
    for (const action of actions) {
      const contract = dialogueQuestActionContract(action.kind);
      assert.equal(contract, DIALOGUE_QUEST_ACTIONS[action.kind]);
      assert.equal(contract.execution, 'qualified-lua-helper');
      assert.equal(contract.constraints.worldSaveAtomic, false);
      assert.equal(contract.constraints.automaticRetry, false);
      for (const value of [contract, contract.results, contract.failures, contract.signature, contract.resultMeanings,
        contract.constraints, contract.requiredPersistenceFeatures, contract.ui, contract.ui.fields]) assert.equal(Object.isFrozen(value), true);
      assert.deepEqual(Object.keys(contract.signature).sort(), Object.keys(action).filter(key => key !== 'kind').sort());
    }
    assert.deepEqual(DIALOGUE_QUEST_ACTIONS['quest-start'].results, [0]);
    assert.deepEqual(DIALOGUE_QUEST_ACTIONS['quest-handover'].results, [0, -1]);
    assert.deepEqual(DIALOGUE_QUEST_ACTIONS['quest-complete'].results, [0, 1]);
    const invalid = { kind: 'constructor' }; Reflect.set(invalid, 'kind', 'future');
    assert.throws(() => dialogueQuestActionContract(Reflect.get(invalid, 'kind')), /Unsupported quest action: future/);
  });
  it('decodes every qualified helper family with owned literal bindings and no source execution', () => {
    for (const action of actions) {
      assert.equal(isDialogueQuestActionKind(action.kind), true);
      assert.deepEqual(decodeDialogueQuestAction(action), { action, diagnostics: [] });
      const source = JSON.stringify(action); const hook = createDialogueQuestActionHook(action);
      assert.equal(JSON.stringify(action), source);
      assert.equal(hook.params![0], QUEST_INVOCATION_BINDING);
      assert.equal(hook.params![1], '"delivery"');
      assert.equal(hook.parameterNames!.length, hook.params!.length);
      assert.deepEqual(validateDialogueQuestActionScope(action, { projectId: 'guild', moduleId: 'npc' }), []);
      assert.deepEqual(createDialogueQuestActionHook(action), hook);
      assert.match(hook.body[0], /^return _quest(?:Change|Take|Reward)\(dialogObject, invocation, questId,/);
    }
    const start = createDialogueQuestActionHook(actions[0]); const step = createDialogueQuestActionHook(actions[1]);
    assert.equal(start.body[0], 'return _questChange(dialogObject, invocation, questId, "start", step)');
    assert.equal(step.body[0], 'return _questChange(dialogObject, invocation, questId, "step", step)');
    assert.deepEqual(createDialogueQuestActionHook(actions[3]).params, [QUEST_INVOCATION_BINDING, '"delivery"', '"three_crates"', '488', '3', '2']);
    assert.equal(createDialogueQuestActionHook(actions[4]).params![2], '25000');
    assert.equal(createDialogueQuestActionHook(actions[5]).params!.at(-1), 'true');
  });

  it('refuses unknown shapes, coercion, raw expressions and partial actions without a fallback model', () => {
    const rejected = (value: unknown, code: string, property: string) => {
      const result = decodeDialogueQuestAction(value);
      assert.equal(result.action, null);
      assert.ok(result.diagnostics.some(d => d.code === code && d.property === property), JSON.stringify(result));
    };
    for (const value of [null, undefined, [], false, 'source']) rejected(value, 'EXPECTED_OBJECT', '');
    for (const kind of [undefined, 1, null, 'constructor', 'toString', 'future']) {
      assert.equal(isDialogueQuestActionKind(kind), false);
      rejected({ kind }, 'UNSUPPORTED_ACTION', 'kind');
    }
    for (const action of actions) {
      rejected({ ...action, invocation: 'authored' }, 'UNSUPPORTED_PROPERTY', 'invocation');
      for (const questId of [false, null, 1]) rejected({ ...action, questId }, 'EXPECTED_STRING', 'questId');
      for (const questId of ['', 'a'.repeat(256), '漢'.repeat(86)]) rejected({ ...action, questId }, 'INVALID_ACTION_ARGUMENT', 'questId');
    }
    for (const kind of ['quest-start', 'quest-set-step']) {
      for (const step of ['1', null, false]) rejected({ kind, questId: 'q', step }, 'EXPECTED_NUMBER', 'step');
      for (const step of [-1, 0.1, NaN, Infinity, 2147483648]) rejected({ kind, questId: 'q', step }, 'INVALID_ACTION_ARGUMENT', 'step');
    }
    const handover = actions[3];
    for (const [field, invalid] of [['operationId', ''], ['typeId', 0], ['typeId', 32768], ['count', 0], ['count', 2147483648], ['nextStep', 0]] as const) {
      rejected({ ...handover, [field]: invalid }, 'INVALID_ACTION_ARGUMENT', field);
    }
    for (const kind of ['quest-complete', 'quest-reward']) {
      const reward = { ...actions[5], kind };
      for (const [field, invalid] of [['credits', -1], ['credits', Number.MAX_SAFE_INTEGER + 1], ['typeId', -1], ['count', -1]] as const) {
        rejected({ ...reward, [field]: invalid }, 'INVALID_ACTION_ARGUMENT', field);
      }
      for (const [typeId, count] of [[0, 1], [1, 0]]) rejected({ ...reward, typeId, count }, 'INCOMPLETE_QUEST_ITEM_REWARD', 'count');
    }
    rejected({ ...actions[5], flagValue: 'false' }, 'EXPECTED_BOOLEAN', 'flagValue');
    rejected({ ...actions[5], reputationNpcId: '' }, 'INVALID_ACTION_ARGUMENT', 'reputationNpcId');
    const malformed = { ...actions[0] }; Reflect.set(malformed, 'step', 'error("execute")');
    assert.throws(() => createDialogueQuestActionHook(malformed), /EXPECTED_NUMBER: step/);
  });

  it('preserves boundary scalars, literal escaping, dependency selection and module UTF-8 key budgets', () => {
    for (const step of [0, 2147483647]) assert.deepEqual(decodeDialogueQuestAction({ kind: 'quest-start', questId: 'q', step }).diagnostics, []);
    const reward: DialogueQuestAction = { kind: 'quest-reward', questId: 'a "quote"\n漢', operationId: 'op', credits: Number.MAX_SAFE_INTEGER,
      typeId: 32767, count: 2147483647, reputationNpcId: '', reputationDelta: 0, flagName: '', flagValue: false };
    assert.deepEqual(decodeDialogueQuestAction(reward), { action: reward, diagnostics: [] });
    assert.match(createDialogueQuestActionHook(reward).params![1], /\\"quote\\"\\010漢/);
    assert.equal(createDialogueQuestActionHook(reward).params!.at(-1), 'false');
    for (const action of actions.slice(0, 5)) assert.deepEqual(dialogueQuestActionFeatures(action), ['quests', 'quest-effects']);
    assert.deepEqual(dialogueQuestActionFeatures(reward), ['quests', 'quest-effects']);
    assert.deepEqual(dialogueQuestActionFeatures(actions[5]), ['quests', 'quest-effects', 'reputation', 'memory']);
    const scope = { projectId: 'guild', moduleId: 'npc' };
    assert.deepEqual(validateDialogueQuestActionScope({ kind: 'quest-fail', questId: 'a'.repeat(251) }, scope), []);
    assert.deepEqual(validateDialogueQuestActionScope({ kind: 'quest-fail', questId: 'a'.repeat(252) }, scope), [{ code: 'PERSISTENCE_KEY_LIMIT', property: 'questId' }]);
    assert.deepEqual(validateDialogueQuestActionScope({ ...reward, flagName: 'a'.repeat(246) }, scope), []);
    assert.deepEqual(validateDialogueQuestActionScope({ ...reward, flagName: 'a'.repeat(247) }, scope), [{ code: 'PERSISTENCE_KEY_LIMIT', property: 'flagName' }]);
    assert.deepEqual(validateDialogueQuestActionScope({ ...reward, questId: '漢'.repeat(84) }, scope), [{ code: 'PERSISTENCE_KEY_LIMIT', property: 'questId' }]);
    const first = dialogueQuestActionFeatures(reward); Reflect.set(first, '0', 'changed');
    assert.deepEqual(dialogueQuestActionFeatures(reward), ['quests', 'quest-effects']);
  });

  it('executes prepared helper bindings on real HSQLDB/native graphs and detects reversed amounts and invented returns', function () {
    this.timeout(90000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-quest-actions-native-'));
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    const root = fileURLToPath(new URL('..', import.meta.url));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/hsqldb.jar:/srv/StarMade/lib/junit-4.10.jar';
    try {
      const java = ['test/contracts/java/NativeHookFixture.java', 'test/runtime/java/NativeEconomyFixture.java',
        'test/runtime/java/NativePlayerSaveFixture.java', 'test/runtime/java/GeneratedLuaTextFixture.java'];
      const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        ...java.map(path => join(root, path))], { encoding: 'utf8', timeout: 20000 });
      assert.equal(compiled.error, undefined); assert.equal(compiled.status, 0, compiled.stderr);
      const liveActions: DialogueQuestAction[] = [
        actions[0], actions[1], { ...actions[3], kind: 'quest-handover', questId: 'delivery', operationId: 'three_crates', typeId: 424, count: 3, nextStep: 3 },
        { kind: 'quest-reward', questId: 'delivery', operationId: 'loyalty', credits: 0, typeId: 0, count: 0,
          reputationNpcId: 'guild', reputationDelta: 15, flagName: 'delivered', flagValue: true },
        { kind: 'quest-complete', questId: 'delivery', credits: 17, typeId: 424, count: 1 },
        { kind: 'quest-start', questId: 'abandon', step: 1 }, { kind: 'quest-fail', questId: 'abandon' },
      ];
      const db = new HsqlState({ projectId: 'prepared', moduleId: 'npc' });
      const script = new ScriptDefinition({ name: 'prepared-quest-actions', db });
      script.root = new DialogNode('menu', 'Quest controls', 0);
      for (const [index, action] of liveActions.entries()) {
        const entry = new DialogNode('action_' + index, action.kind, 0).setHook(db.questActionHook(action));
        for (const code of dialogueQuestActionContract(action.kind).results) entry.addReaction(code, new DialogNode('result_' + index + '_' + Math.abs(code), 'result ' + code, 0));
        script.root.addChoice('Action ' + index, entry);
      }
      const program = lowerScriptDefinition(script);
      const adapted = dialogueFromScript(script);
      assert.deepEqual(adapted.diagnostics, []);
      const canonical = compileDialogue(adapted.ir!);
      assert.deepEqual(canonical.diagnostics, []);
      const isolate = (lua: string) => lua
        .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "SYNTHETIC" end}}')
        .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl = "jdbc:hsqldb:mem:prepared_quests"');
      const source = isolate(canonical.lua!);
      const blocks = [
        { type: 'npc_quest_start', fields: { QUEST_ID: 'delivery', STEP: 1 } },
        { type: 'npc_quest_set_step', fields: { QUEST_ID: 'delivery', STEP: 2 } },
        { type: 'npc_take_item', fields: { QUEST_ID: 'delivery', OPERATION_ID: 'three_crates', ITEM_TYPE: 424, COUNT: 3, STEP: 3 } },
        { type: 'npc_quest_reward', fields: { QUEST_ID: 'delivery', OPERATION_ID: 'loyalty', CREDITS: 0, ITEM: 0, COUNT: 0,
          NPC_ID: 'guild', REP_DELTA: 15, FLAG_NAME: 'delivered', FLAG_VALUE: 'true' } },
        { type: 'npc_quest_complete', fields: { QUEST_ID: 'delivery', REWARD_CREDITS: 17, REWARD_ITEM: 424, REWARD_COUNT: 1 } },
        { type: 'npc_quest_start', fields: { QUEST_ID: 'abandon', STEP: 1 } },
        { type: 'npc_quest_fail', fields: { QUEST_ID: 'abandon' } },
      ];
      const choices = blocks.reduceRight<unknown>((next, block, index) => ({ type: 'npc_choice', fields: { LABEL: 'Action ' + index },
        inputs: { ACTIONS: { block } }, ...(next ? { next: { block: next } } : {}) }), null);
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting',
        fields: { TEXT: 'Quest controls', PROJECT_ID: 'prepared', MODULE_ID: 'npc' }, inputs: { CHOICES: { block: choices } } }] } }, workspace);
      const visual = compileWorkspace(workspace, 'native-visual-quests');
      const visualIr = dialogueFromGenerator(visual.state, 'native-visual-quests', { projectId: 'prepared', moduleId: 'npc' });
      assert.deepEqual(visualIr.diagnostics, []);
      const visualCanonical = compileDialogue(visualIr.ir!);
      assert.deepEqual(visualCanonical.diagnostics, []);
      const checks = `
native:getEntity():setCredits(100)
nativeOther:getEntity():setCredits(50)
native:getEntity():getInventory():incExistingOrNextFreeSlot(424,6)
nativeOther:getEntity():getInventory():incExistingOrNextFreeSlot(424,2)
local T=luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local Probe=luajava.bindClass("GeneratedLuaTextFixture")
local function graph(ai)
  local bindings=luajava.newInstance("javax.script.SimpleBindings")
  for name,value in pairs(_G) do if type(value)=="function" then bindings:put(name,value) end end
  return create(ai,bindings):getFromState():getStateData():getOutput(T.NEXT,0):getStateData():getOutput(T.NEXT,0)
end
local first,second=graph(native),graph(nativeOther)
local function perform(menu,ai,index,code) Probe:enterAndAssert(menu:getStateData():getOutput(T.DIALOG_AWNSER,index),ai,code) end
local alice,bob=_playerKey(native),_playerKey(nativeOther)
perform(first,native,0,0)
local instance=_dbGet("SELECT instance_id FROM npc_quest_instances WHERE player=? AND quest_id=?",alice,"npc:delivery")
perform(first,native,0,0)
assert(_dbGet("SELECT instance_id FROM npc_quest_instances WHERE player=? AND quest_id=?",alice,"npc:delivery")==instance,"same start attachment created a new instance")
perform(second,nativeOther,0,0)
perform(first,native,1,0)
assert(_questStep(alice,"delivery")==2 and _questStep(bob,"delivery")==1)
perform(first,native,2,0)
assert(native:getEntity():getInventory():getOverallQuantity(424)==3,"handover amount mismatch")
assert(_questStep(alice,"delivery")==3 and native:getEntity():getCredits()==100)
perform(first,native,2,0)
local reopened=graph(native)
perform(reopened,native,2,0)
assert(native:getEntity():getInventory():getOverallQuantity(424)==3,"handover receipt paid twice")
perform(second,nativeOther,2,-1)
assert(nativeOther:getEntity():getInventory():getOverallQuantity(424)==2 and _questStep(bob,"delivery")==1)
perform(first,native,3,0)
perform(first,native,3,0)
assert(_repGet(alice,"guild")==15 and _flagGet(alice,"delivered"))
assert(_repGet(bob,"guild")==0 and not _flagGet(bob,"delivered"))
perform(first,native,4,0)
perform(first,native,4,0)
assert(_questStatus(alice,"delivery")=="complete" and native:getEntity():getCredits()==117)
assert(native:getEntity():getInventory():getOverallQuantity(424)==4,"completion reward mismatch")
assert(nativeOther:getEntity():getCredits()==50 and _questStatus(bob,"delivery")=="active")
nativeOther:getEntity():setCredits(9007199254740991)
perform(second,nativeOther,4,1)
assert(nativeOther:getEntity():getCredits()==9007199254740991 and nativeOther:getEntity():getInventory():getOverallQuantity(424)==2)
assert(_questStatus(bob,"delivery")=="active","refused completion changed quest status")
_repSet(bob,"guild",2147483647)
perform(second,nativeOther,3,1)
assert(_repGet(bob,"guild")==2147483647 and not _flagGet(bob,"delivered"),"refused loyalty changed SQL effects")
perform(first,native,5,0)
perform(first,native,6,0)
assert(_questStatus(alice,"abandon")=="failed")
assert(_dbGet("SELECT COUNT(*) FROM npc_effect_operations WHERE player=? AND status<>'committed'",alice)==0)
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
      const variants = [
        { source: isolate(compileNativeDialogue(program).lua), status: 0, diagnostic: null },
        { source: isolate(visual.lua), status: 0, diagnostic: null },
        { source: isolate(visualCanonical.lua!), status: 0, diagnostic: null },
        { source, status: 0, diagnostic: null },
        { source: source.replace('"three_crates", 424, 3, 3', '"three_crates", 424, 2, 3'), status: 1, diagnostic: /handover amount mismatch/ },
        { source: source.replace('return _questTake(dialogObject, invocation, questId, operationId, typeId, count, nextStep)', 'return 7'),
          status: 1, diagnostic: /HOOK_RESULT_UNMAPPED:_npc_quest_handover/ },
      ];
      for (const variant of variants) {
        if (variant.status !== 0) assert.notEqual(variant.source, source);
        const path = join(scratch, 'quests.lua'); writeFileSync(path, variant.source + checks);
        const result = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path],
          { cwd: scratch, encoding: 'utf8', timeout: 15000 });
        assert.equal(result.error, undefined); assert.equal(result.status, variant.status, result.stderr);
        assert.equal(result.stdout.includes('NATIVE_ECONOMY_FIXTURE_COMPLETE'), variant.status === 0);
        if (variant.diagnostic) assert.match(result.stderr, variant.diagnostic);
      }
    } finally { workspace.dispose(); rmSync(scratch, { recursive: true, force: true }); }
  });
});
