/** Structural emitter contract; native behavioral evidence is a separate gate. */
import assert from 'node:assert/strict';
import { emitPaidActivationRuntime, emitPaidBlockActivationAdapter } from '../src/db/PaidActivation.js';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';



import { DialogBuilder, HsqlState, LuaEmitter } from '../src/index.js';
import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


describe('Public API paid activation', () => {
  it('requires explicit HSQL scope and validates every authored native argument', () => {
    const build = (db, args) => new DialogBuilder({ name: 'api_paid', db }).greeting('Gate')
      .addChoice('Pay', b => b.paidActivateBlock(...args)).build();
    assert.throws(() => build(undefined, [5000, 10, 0, 5]), /PAID_ACTIVATION_REQUIRES_HSQL/);
    for (const args of [[-1, 10, 0, 5], [NaN, 10, 0, 5], [1, 2147483648, 0, 5],
      [1, 10, 0, 5, 'toggle'], [1, 10, 0, 5, null], [1, { variable: 'x' }, 0, 5]]) {
      const db = new HsqlState({ projectId: 'api_paid', moduleId: 'main' });
      assert.throws(() => build(db, args));
      assert.doesNotMatch(db.emitInit(), /local function _paidActivation/);
    }
  });

  it('shares the editor runtime and keeps confirmation on the same hook instance', () => {
    const db = new HsqlState({ projectId: 'api_paid', moduleId: 'main' });
    const script = new DialogBuilder({ name: 'api_paid', db }).greeting('Gate')
      .addChoice('Open', b => b.paidActivateBlock(5000, 10, 0, 5))
      .addChoice('Close', b => b.paidActivateBlock(0, 10, 0, 5, true))
      .build();
    const lua = LuaEmitter.emit(script);
    assert.ok(lua.includes(emitPaidActivationRuntime()));
    assert.ok(lua.includes(emitPaidBlockActivationAdapter()));
    assert.equal(lua.match(/local function _paidActivation\(/g)?.length, 1);
    assert.equal(lua.match(/randomUUID\(\)\), 5000, 10, 0, 5, false/g)?.length, 1);
    assert.equal(lua.match(/randomUUID\(\)\), 0, 10, 0, 5, true/g)?.length, 1);
    for (const { target } of script.root!.choices) {
      const outcomes = new Map(target.reactions.map(r => [r.code, r.target]));
      assert.deepEqual([...outcomes.keys()].sort((a,b) => a-b), [-2, -1, 0, 1, 2]);
      assert.equal(outcomes.get(0), outcomes.get(1));
      const pending = outcomes.get(2)!;
      assert.equal(pending.hook, null);
      assert.deepEqual(pending.choices.map(c => c.target), [target]);
      assert.equal(pending.choices[0].label, 'Continue');
      assert.match(outcomes.get(-1)!.text, /refunded/);
      assert.match(outcomes.get(-2)!.text, /credits/);
    }
  });
});

describe('Paid activation protocol emission', () => {
  it('rejects incomplete or substituted native result sets even when their compiler guards are internally consistent', () => {
    const script = new DialogBuilder({ name: 'paid_import', db: new HsqlState({ projectId: 'paid_import', moduleId: 'main' }) })
      .greeting('Gate').addChoice('Pay', builder => builder.paidActivateBlock(10, 0, 0, 0)).build();
    const lua = LuaEmitter.emit(script);
    assert.equal(parseLuaToBlocklyState(lua).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.type, 'npc_paid_activate');
    const incomplete = lua.replace(/^.*:addReaction\([^\n]+, 2, [^\n]+\)\n/m, '').replace(' or _result == 2', '');
    const substituted = lua.replace(/:addReaction\(([^\n]+), -2, /, ':addReaction($1, -3, ').replace('_result == -2', '_result == -3');
    for (const source of [incomplete, substituted]) {
      assert.notEqual(source, lua);
      assert.throws(() => parseLuaToBlocklyState(source), /^Error: UNSUPPORTED_PAID_ACTIVATION_RESULTS$/);
    }
  });

  it('rejects malformed authoring and imported confirmation graphs rather than inventing a new intent', () => {
    const fields = { PRICE: 10, STATE: 'true', X: 0, Y: 0, Z: 0, PENDING_TEXT: 'Waiting', CONFIRM_LABEL: 'Check' };
    for (const [key, value, error] of [['PRICE', -1, /PAID_ACTIVATION_PRICE/], ['STATE', 'toggle', /PAID_ACTIVATION_STATE/]] as const) {
      const fake = { type: 'npc_paid_activate', getFieldValue: (name: string) => name === key ? value : fields[name],
        getInputTargetBlock: () => null, getNextBlock: () => null };
      assert.throws(() => generationContext.processActionBlock(fake, 'root'), error);
    }
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      const greeting = workspace.newBlock('npc_greeting');
      greeting.setFieldValue('paid_test', 'PROJECT_ID'); greeting.setFieldValue('main', 'MODULE_ID');
      const choice = workspace.newBlock('npc_choice'), paid = workspace.newBlock('npc_paid_activate');
      greeting.getInput('CHOICES')!.connection!.connect(choice.previousConnection!);
      choice.getInput('ACTIONS')!.connection!.connect(paid.previousConnection!);
      const mutations = [
        (node, pending) => { generationContext.state.hooks.get(node.hook)!.body = ['return _paidBlockActivation(dialogObject, (...), 1)']; },
        (node, pending) => { generationContext.state.hooks.get(node.hook)!.body = ['return _paidBlockActivation(other, (...), 10, 0, 0, 0, true)']; },
        (node, pending) => { generationContext.state.hooks.get(node.hook)!.body = ['return _paidBlockActivation(dialogObject, intent, 10, 0, 0, 0, true)']; },
        (node, pending) => { generationContext.state.hooks.get(node.hook)!.body = ['return _paidBlockActivation(dialogObject, (...), 10, 0, 0, 0, toggle)']; },
        (node, pending) => { node.reactions.pop(); },
        (node, pending) => { node.reactions.find(r => r.code === -2).code = -3; },
        (node, pending) => { pending.choices.push({ label: 'Ambiguous confirmation', targetVarName: node.varName }); },
        (node, pending) => { pending.choices = []; },
        (node, pending) => { pending.choices[0].targetVarName = generationContext.state.rootVar; },
        (node, pending) => {
          pending.hook = node.hook; pending.hookArguments = node.hookArguments;
          pending.reactions = [{ code: 0, target: node.reactions[0].target }];
        },
        (node, pending) => { node.disabled = true; },
      ];
      for (const mutate of mutations) {
        generateWorkspaceLua(workspace, 'paid-negative');
        const node = generationContext.state.nodes.find(n => n.hook?.startsWith('paidActivationHook_'))!;
        const pending = generationContext.state.nodes.find(n => n.varName === node.reactions.find(r => r.code === 2)!.target)!;
        mutate(node, pending);
        // Invalid confirmation graphs can be rejected before emission. Altered
        // opaque bodies must still be rejected on import; neither path succeeds.
        assert.throws(() => parseLuaToBlocklyState(generationContext.emitLua('paid-negative',
          { projectId: 'paid_test', moduleId: 'main' })),
        /UNSUPPORTED_PAID_ACTIVATION|PAID_CONFIRMATION_REQUIRED|INVALID_DIALOGUE_JOURNALED_PERSISTENCE|INVALID_DECLARED_ENTRY_SEMANTICS|INCOMPLETE_ACTION_RESULTS/);
      }
    } finally { workspace.dispose(); }
  });
  it('keeps one native intent and explicit confirmation across Blockly/Lua round trips', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{
        type: 'npc_greeting', fields: { PROJECT_ID: 'paid_gate', MODULE_ID: 'main' },
        inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Pay' },
          inputs: { ACTIONS: { block: { type: 'npc_paid_activate', fields: {
            PRICE: 5000, X: 10, Y: 0, Z: 5, STATE: 'false',
          } } } } } } },
      }] } }, workspace);
      for (let cycle = 0; cycle < 3; cycle++) {
        const lua = generateWorkspaceLua(workspace, 'paid-gate');
        assert.match(lua, /local function _paidBlockActivation\(/);
        assert.match(lua, /CREATE CACHED TABLE IF NOT EXISTS npc_effect_operations/);
        const node = generationContext.state.nodes.find(n => n.hook?.startsWith('paidActivationHook_'))!;
        assert.equal(node.hookArguments.length, 1);
        assert.match(node.hookArguments[0], /randomUUID/);
        const waiting = generationContext.state.nodes.find(n => n.varName === node.reactions.find(r => r.code === 2)!.target)!;
        assert.deepEqual(waiting.choices.map(c => c.targetVarName), [node.varName]);
        const imported = parseLuaToBlocklyState(lua);
        workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
        const action = workspace.getBlocksByType('npc_paid_activate', false)[0];
        assert.equal(action.getFieldValue('PRICE'), 5000);
        assert.equal(action.getFieldValue('STATE'), 'false');
      }
    } finally { workspace.dispose(); }
  });
  it('pins world confirmation and segment saving to the same absolute target', () => {
    const source = emitPaidBlockActivationAdapter();
    assert.match(source, /local function _paidBlockActivation\(/);
    assert.match(source, /coordinate < -2147483648 or coordinate > 2147483647/);
    assert.match(source, /current ~= target or current:getUniqueIdentifier\(\) ~= uid or currentPiece:getType\(\) ~= blockType/);
    assert.match(source, /return currentPiece:isActive\(\) == desired/);
    assert.match(source, /activateBlock\(x,y,z,desired\)/);
    assert.doesNotMatch(source, /activateBlockSwitch/);
    assert.match(source, /Sector"\):writeSingle\(current:getState\(\),current\)/);
    assert.match(source, /if not info.canActivate then/);
    assert.match(source, /TransientSegmentController/);
    assert.match(source, /not target:isTouched\(\) then error\("PAID_ACTIVATION_TRANSIENT_SEGMENTS",0\)/);
  });
  it('separates request acknowledgement, confirmation and durable completion', () => {
    const source = emitPaidActivationRuntime();
    assert.match(source, /local function _paidActivation\(/);
    assert.ok(source.indexOf('stage("credits_pending"') < source.indexOf('entity:setCredits(before-price)'));
    assert.ok(source.indexOf('local saved = _effectSaveNative') < source.indexOf('local requested = request()'));
    assert.match(source, /if not observed\(\) then return 2 end/);
    assert.ok(source.indexOf('local evidence = _effectText(saveTarget()') < source.indexOf('_effectFinish(handle,session.phase,"committed",evidence)'));
    assert.match(source, /PAID_ACTIVATION_REFUND_UNCONFIRMED/);
    assert.match(source, /pcall\(_effectReconcile/);
    assert.match(source, /if handle.status == "committed" then return 0 end/);
  });
});
