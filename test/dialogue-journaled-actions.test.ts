/** @fileoverview Closed economy contracts own literals and attachment intents, never native save atomicity. */
import assert from 'node:assert/strict';
import { DIALOGUE_JOURNALED_ACTIONS, decodeDialogueJournaledAction, createDialogueJournaledActionHook,
  readDialogueJournaledActionHook, validateDialogueJournaledActionPersistence, dialogueJournaledActionFeatures,
  isDialogueJournaledActionKind, validateDialogueJournaledConfirmation, type DialogueJournaledAction } from '../src/core/DialogueJournaledActions.js';
import { PURCHASE_INTENT_BINDING } from '../src/db/StockPurchase.js';
import { compileDialogue, decodeDialogueInput, dialogueFromScript, DialogNode, HsqlState, ScriptDefinition,
  LuaEmitter, runDialogueCli, type DialogueIR, type DialoguePersistence } from '../src/index.js';
import { decodeDialogueAction } from '../src/core/DialogueActionInput.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createDialogueJournaledAuthoringHook, readDialogueJournaledAuthoringHook,
  matchesDialogueJournaledAuthoringHook, JOURNALED_AUTHORING_MARKER } from '../src/core/DialogueJournaledAuthoring.js';
import { dialogueFromGenerator } from '../src/core/DialogueAdapters.js';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { createGenerator } from '../ui/src/generator/core.js';

const actions = [
  { kind: 'stock-purchase', shopId: 'trader', typeId: 488, count: 1, price: 100, cooldownId: '', cooldownMs: 0 },
  { kind: 'daily-reward', actionId: 'bonus', credits: 100, durationMs: 86400000 },
  { kind: 'paid-block-activation', price: 100, x: -1, y: 0, z: 1, active: false },
] as const satisfies readonly DialogueJournaledAction[];
const persistence = { profile: 'hsqldb-world/v1', scope: { projectId: 'guild', moduleId: 'npc' }, tables: [],
  features: ['stock', 'stock-purchases', 'daily-reward', 'paid-activation', 'cooldowns'] };

describe('Journaled economy action contracts', () => {
  it('recognizes exact API/visual presentations and rejects metadata, intent, body and binding tampering', () => {
    const variants: DialogueJournaledAction[] = [...actions,
      { ...actions[0], cooldownId: 'sale', cooldownMs: 1001 }, { ...actions[2], active: true }];
    for (const action of variants) for (const presentation of ['api', 'visual'] as const) {
      const hook = createDialogueJournaledAuthoringHook(action, presentation);
      assert.deepEqual(hook.action, action); assert.notEqual(hook.action, action);
      assert.equal(matchesDialogueJournaledAuthoringHook(hook, action), true);
      assert.deepEqual(readDialogueJournaledAuthoringHook(hook.body.join('\n'), hook.parameterNames ?? ['...'], hook.params!), action);
      assert.equal(matchesDialogueJournaledAuthoringHook({ ...hook, body: [...hook.body, 'return 0'] }, action), false);
      assert.equal(matchesDialogueJournaledAuthoringHook({ ...hook, params: [] }, action), false);
      assert.equal(matchesDialogueJournaledAuthoringHook({ ...hook, parameterNames: ['invented'] }, action), false);
      const changed = { ...hook, params: ['"author_selected_intent"', ...hook.params!.slice(1)] };
      assert.equal(matchesDialogueJournaledAuthoringHook(changed, action), false);
      assert.throws(() => readDialogueJournaledAuthoringHook(changed.body.join('\n'), changed.parameterNames ?? [], changed.params), /ALTERED_JOURNALED/);
    }
    assert.throws(() => createDialogueJournaledAuthoringHook({ ...actions[1], credits: -1 }, 'visual'), /INVALID_ACTION_ARGUMENT/);
    assert.throws(() => Reflect.apply(createDialogueJournaledAuthoringHook, null, [actions[1], 'future']), /UNSUPPORTED_JOURNALED_PRESENTATION/);
    assert.equal(matchesDialogueJournaledAuthoringHook({ funcName: 'opaque', body: [] }, { kind: 'future' }), false);
    assert.equal(matchesDialogueJournaledAuthoringHook({ funcName: 'opaque', body: [] }, actions[1]), false);
    assert.equal(readDialogueJournaledAuthoringHook('return unrelated()', [], []), null);
    const visual = createDialogueJournaledAuthoringHook(actions[1], 'visual');
    for (const body of [JOURNALED_AUTHORING_MARKER.trimEnd(), JOURNALED_AUTHORING_MARKER + '{', JOURNALED_AUTHORING_MARKER + '{"kind":"future"}']) {
      assert.throws(() => readDialogueJournaledAuthoringHook(body, [], []), /INVALID_JOURNALED_AUTHORING_METADATA/);
    }
    for (const body of ['return 0\n' + visual.body.join('\n'), visual.body.join('\n') + '\nreturn 0',
      visual.body.join('\n').replace('_dailyReward', '_stockPurchase')]) {
      assert.throws(() => readDialogueJournaledAuthoringHook(body, [], visual.params!), /ALTERED_JOURNALED_AUTHORING_BODY/);
    }
    const canonical = createDialogueJournaledActionHook(actions[1]);
    assert.deepEqual(readDialogueJournaledAuthoringHook(canonical.body.join('\n'), canonical.parameterNames!, canonical.params!), actions[1]);
    assert.equal(matchesDialogueJournaledAuthoringHook(canonical, actions[1]), true);
    const api = createDialogueJournaledAuthoringHook(actions[1], 'api');
    assert.equal(readDialogueJournaledAuthoringHook(api.body.join('\n'), ['other'], api.params!), null);
    assert.throws(() => readDialogueJournaledAuthoringHook(api.body.join('\n'), api.parameterNames!, []), /ALTERED_JOURNALED_ACTION_BODY/);
    assert.throws(() => readDialogueJournaledAuthoringHook('-- NPCC_JOURNALED_ACTION_V1', [], []), /INVALID_JOURNALED_ACTION_METADATA/);
    assert.throws(() => readDialogueJournaledAuthoringHook('return 0\n-- NPCC_JOURNALED_ACTION_V1', [], []), /ALTERED_JOURNALED_ACTION_BODY/);
    assert.throws(() => readDialogueJournaledAuthoringHook('return 0\n' + JOURNALED_AUTHORING_MARKER.trimEnd(), [], []), /ALTERED_JOURNALED_AUTHORING_BODY/);
  });

  it('blocks visual scope/feature/corruption and confirmation mutants with exact owning node/block diagnostics', () => {
    const generator = createGenerator();
    const fields: Record<string, unknown> = { ACTION_ID: 'bonus', CREDITS: 0, DURATION_SEC: 1.001 };
    const id = generator.processActionBlock({ type: 'npc_daily_reward', id: 'reward-block', getFieldValue: (key: string) => fields[key],
      getInputTargetBlock: () => null, getNextBlock: () => null }, null);
    generator.state.rootVar = id;
    assert.match(generator.emitLua('daily', persistence.scope), /_dailyReward/);
    generator.state.usesDailyRewards = false;
    assert.throws(() => generator.emitLuaWithSourceMap('daily', persistence.scope), (error: Error & { nodeId: string; blockId: string; diagnostics: { code: string }[] }) => {
      assert.equal(error.nodeId, id); assert.equal(error.blockId, 'reward-block');
      assert.ok(error.diagnostics.some(d => d.code === 'PERSISTENCE_REQUIRED')); return true;
    });
    generator.state.usesDailyRewards = true;
    const node = generator.getNode(id), valid = node.action;
    node.action = { ...valid, credits: -1 };
    assert.throws(() => generator.emitLua('daily', persistence.scope), /INVALID_ACTION_ARGUMENT/);
    node.action = valid;
    assert.throws(() => generator.emitLua('daily', { ...persistence.scope, moduleId: 'm'.repeat(255) }), /INVALID_PERSISTENCE_SCOPE/);
    node.action = { ...valid, actionId: 'b'.repeat(255) };
    assert.throws(() => generator.emitLua('daily', persistence.scope), /PERSISTENCE_KEY_LIMIT/);
    node.action = valid;
    const result = dialogueFromGenerator(generator.state, 'daily', persistence.scope);
    assert.deepEqual(result.diagnostics, []);
    node.action = { ...valid, credits: -1 };
    const refused = dialogueFromGenerator(generator.state, 'daily', persistence.scope);
    assert.equal(refused.ir, null); assert.ok(refused.diagnostics.some(d => d.blockId === 'reward-block' && d.nodeId === id));
    node.action = valid;
    node.blockId = '';
    assert.equal(dialogueFromGenerator(generator.state, 'daily', persistence.scope).ir, null);
    delete node.blockId;
    assert.deepEqual(dialogueFromGenerator(generator.state, 'daily', persistence.scope).diagnostics, []);
  });

  it('preserves actual Blockly/API/canonical/Lua-import economy contracts and exact milliseconds', () => {
    registerAllBlocks(Blockly);
    const cases = [
      { action: actions[0], block: 'npc_stock_sell', fields: { SHOP_ID: 'trader', ITEM_TYPE: 488, COUNT: 1, PRICE: 100, COOLDOWN_ID: '' } },
      { action: { ...actions[0], cooldownId: 'sale', cooldownMs: 1001 }, block: 'npc_stock_sell',
        fields: { SHOP_ID: 'trader', ITEM_TYPE: 488, COUNT: 1, PRICE: 100, COOLDOWN_ID: 'sale', COOLDOWN_SEC: 1.001 } },
      { action: { ...actions[1], durationMs: 1001 }, block: 'npc_daily_reward', fields: { ACTION_ID: 'bonus', CREDITS: 100, DURATION_SEC: 1.001 } },
      { action: actions[2], block: 'npc_paid_activate', fields: { PRICE: 100, X: -1, Y: 0, Z: 1, STATE: 'false' } },
    ] satisfies { action: DialogueJournaledAction; block: string; fields: Record<string, string | number> }[];
    for (const entry of cases) {
      const workspace = new Blockly.Workspace(), restored = new Blockly.Workspace();
      try {
        const root = workspace.newBlock('npc_greeting'), choice = workspace.newBlock('npc_choice'), action = workspace.newBlock(entry.block);
        root.setFieldValue('guild', 'PROJECT_ID'); root.setFieldValue('npc', 'MODULE_ID');
        root.getInput('CHOICES')!.connection!.connect(choice.previousConnection!);
        choice.getInput('ACTIONS')!.connection!.connect(action.previousConnection!);
        for (const [name, value] of Object.entries(entry.fields)) action.setFieldValue(String(value), name);
        const generated = compileWorkspace(workspace, 'economy parity');
        const visual = dialogueFromGenerator(generated.state, 'economy parity', persistence.scope);
        assert.deepEqual(visual.diagnostics, []);
        assert.deepEqual(visual.ir!.nodes.find(node => node.action)!.action, entry.action);
        const db = new HsqlState(persistence.scope); db.journaledActionHook(entry.action);
        const script = new ScriptDefinition({ name: 'economy parity', db });
        const nodes = new Map(visual.ir!.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
        for (const node of visual.ir!.nodes) {
          const native = nodes.get(node.id)!;
          if (node.action) native.setHook(createDialogueJournaledAuthoringHook(entry.action, 'api'));
          for (const choice of node.choices) native.addChoice(choice.label, nodes.get(choice.target)!);
          for (const reaction of node.reactions ?? []) native.addReaction(reaction.code, nodes.get(reaction.target)!);
        }
        script.root = nodes.get(visual.ir!.root)!;
        const api = dialogueFromScript(script);
        assert.deepEqual(api, visual); assert.deepEqual(compileDialogue(api.ir!), compileDialogue(visual.ir!));
        for (const lua of [generated.lua, LuaEmitter.emit(script), compileDialogue(visual.ir!).lua!]) {
          const imported = parseLuaToBlocklyState(lua);
          Blockly.serialization.workspaces.load(imported, restored);
          const regenerated = compileWorkspace(restored, 'economy parity');
          const roundTrip = dialogueFromGenerator(regenerated.state, 'economy parity', persistence.scope);
          assert.deepEqual(roundTrip.diagnostics, []);
          assert.deepEqual(roundTrip.ir!.nodes.find(node => node.action)!.action, entry.action);
          const pending = regenerated.state.nodes.find(node => node.action?.kind === 'paid-block-activation');
          if (pending) {
            const confirmation = regenerated.state.nodes.find(node => node.varName === pending.reactions.find(r => r.code === 2)!.target)!;
            assert.equal(confirmation.hook, null); assert.equal(confirmation.reactions.length, 0);
            assert.deepEqual(confirmation.choices.map(choice => choice.targetVarName), [pending.varName]);
          }
          restored.clear();
        }
      } finally { restored.dispose(); workspace.dispose(); }
    }
  });
  it('freezes distinct result meanings and explicitly refuses global atomicity and automatic retries', () => {
    assert.deepEqual(Object.keys(DIALOGUE_JOURNALED_ACTIONS), actions.map(a => a.kind));
    for (const action of actions) {
      const contract = DIALOGUE_JOURNALED_ACTIONS[action.kind];
      for (const layer of [contract, contract.results, contract.failures, contract.resultMeanings, contract.constraints,
        contract.signature, contract.ui, contract.requiredPersistenceFeatures]) assert.ok(Object.isFrozen(layer));
      assert.equal(contract.constraints.worldSaveAtomic, false); assert.equal(contract.constraints.automaticRetry, false);
      assert.equal(contract.constraints.journaled, true); assert.equal(contract.constraints.attachmentOwnedIntent, true);
      assert.ok(contract.results.every(Number.isInteger)); assert.ok(contract.failures.every(code => contract.results.includes(code)));
      assert.ok(isDialogueJournaledActionKind(action.kind));
    }
    assert.deepEqual(DIALOGUE_JOURNALED_ACTIONS['stock-purchase'].results, [0, 1]);
    assert.deepEqual(DIALOGUE_JOURNALED_ACTIONS['daily-reward'].results, [0, 1]);
    assert.deepEqual(DIALOGUE_JOURNALED_ACTIONS['paid-block-activation'].results, [0, 1, -1, -2, 2]);
    assert.match(DIALOGUE_JOURNALED_ACTIONS['paid-block-activation'].resultMeanings[2], /explicit-confirmation/);
    for (const kind of ['constructor', '__proto__', 'future', null, 0]) assert.equal(isDialogueJournaledActionKind(kind), false);
  });

  it('decodes complete snapshots and refuses coercion, invented intents, invalid domains and incomplete cooldown policies', () => {
    for (const action of actions) {
      const snapshot = structuredClone(action), decoded = decodeDialogueJournaledAction(snapshot);
      assert.deepEqual(decoded, { action, diagnostics: [] }); assert.notEqual(decoded.action, snapshot);
      const missing: Record<string, unknown> = { ...action }; delete missing[Object.keys(action)[1]];
      assert.equal(decodeDialogueJournaledAction(missing).action, null);
      assert.equal(decodeDialogueJournaledAction({ ...action, intent: 'repeatable-author-id' }).action, null);
    }
    const refuses = (value: unknown, property: string) => {
      const result = decodeDialogueJournaledAction(value); assert.equal(result.action, null);
      assert.ok(result.diagnostics.some(d => d.property === property), JSON.stringify(result));
    };
    for (const value of [null, [], false, 'source']) refuses(value, '');
    for (const kind of ['future', '__proto__', 0]) refuses({ kind }, 'kind');
    for (const shopId of ['', '漢'.repeat(86), false]) refuses({ ...actions[0], shopId }, 'shopId');
    for (const typeId of [0, 32768, 1.5, '488', NaN]) refuses({ ...actions[0], typeId }, 'typeId');
    for (const count of [0, -1, 2147483648, Infinity]) refuses({ ...actions[0], count }, 'count');
    for (const price of [-1, Number.MAX_SAFE_INTEGER + 1, 0.5, false]) refuses({ ...actions[0], price }, 'price');
    refuses({ ...actions[0], cooldownMs: 1000 }, 'cooldownMs');
    for (const cooldownMs of [0, 999, 1000.5, 2147483647001]) refuses({ ...actions[0], cooldownId: 'daily', cooldownMs }, 'cooldownMs');
    refuses({ ...actions[0], cooldownId: null }, 'cooldownId');
    assert.deepEqual(decodeDialogueJournaledAction({ ...actions[0], cooldownId: 'daily', cooldownMs: 1001 }).diagnostics, []);
    for (const durationMs of [0, 999, -1, 2147483647001]) refuses({ ...actions[1], durationMs }, 'durationMs');
    for (const credits of [-1, '100', Infinity]) refuses({ ...actions[1], credits }, 'credits');
    for (const axis of ['x', 'y', 'z']) for (const value of [-2147483649, 2147483648, 0.5, '0']) refuses({ ...actions[2], [axis]: value }, axis);
    refuses({ ...actions[2], active: 'false' }, 'active');
    assert.deepEqual(decodeDialogueJournaledAction({ ...actions[2], active: true, price: Number.MAX_SAFE_INTEGER }).diagnostics, []);
  });

  it('validates world-bound dependencies and every module-key budget before emitting effects', () => {
    for (const action of actions) {
      assert.deepEqual(validateDialogueJournaledActionPersistence(action, persistence), []);
      assert.equal(validateDialogueJournaledActionPersistence(action, undefined)[0].code, 'PERSISTENCE_REQUIRED');
      assert.equal(validateDialogueJournaledActionPersistence(action, null)[0].code, 'PERSISTENCE_REQUIRED');
      assert.ok(validateDialogueJournaledActionPersistence(action, { ...persistence, features: [] }).some(d => d.code === 'PERSISTENCE_FEATURE_REQUIRED'));
      assert.ok(validateDialogueJournaledActionPersistence(action, { ...persistence, profile: 'sqlite' }).some(d => d.property.startsWith('persistence')));
    }
    const bad: DialogueJournaledAction = { ...actions[0], typeId: 0 };
    assert.equal(validateDialogueJournaledActionPersistence(bad, persistence)[0].property, 'typeId');
    const sale: DialogueJournaledAction = { ...actions[0], cooldownId: '漢'.repeat(84), cooldownMs: 1001 };
    assert.ok(validateDialogueJournaledActionPersistence(sale, persistence).some(d => d.property === 'cooldownId'));
    assert.ok(validateDialogueJournaledActionPersistence({ ...actions[1], actionId: '漢'.repeat(84) }, persistence).some(d => d.property === 'actionId'));
    assert.deepEqual(dialogueJournaledActionFeatures(actions[0]), ['stock', 'stock-purchases']);
    assert.deepEqual(dialogueJournaledActionFeatures({ ...actions[0], cooldownId: 'daily', cooldownMs: 1001 }), ['stock', 'stock-purchases', 'cooldowns']);
    assert.deepEqual(dialogueJournaledActionFeatures(actions[1]), ['daily-reward']);
    assert.deepEqual(dialogueJournaledActionFeatures(actions[2]), ['paid-activation']);
  });

  it('owns the entire first-party source, formals and attachment bindings without evaluating imported expressions', () => {
    for (const action of [...actions, { ...actions[0], cooldownId: 'daily', cooldownMs: 1001 }, { ...actions[2], active: true }]) {
      const hook = createDialogueJournaledActionHook(action);
      assert.equal(hook.params![0], PURCHASE_INTENT_BINDING);
      assert.deepEqual(hook.action, action);
      assert.deepEqual(readDialogueJournaledActionHook(hook.body.join('\n'), hook.parameterNames!, hook.params!), action);
      assert.throws(() => readDialogueJournaledActionHook(hook.body.join('\n') + '\nexternalEffect()', hook.parameterNames!, hook.params!), /ALTERED_JOURNALED_ACTION_BODY/);
      assert.throws(() => readDialogueJournaledActionHook(hook.body.join('\n'), ['renamed'], hook.params!), /ALTERED_JOURNALED_ACTION_BODY/);
      assert.throws(() => readDialogueJournaledActionHook(hook.body.join('\n'), hook.parameterNames!, hook.params!.slice(1)), /ALTERED_JOURNALED_ACTION_BODY/);
      assert.throws(() => readDialogueJournaledActionHook(hook.body.join('\n'), hook.parameterNames!, ['"authored"', ...hook.params!.slice(1)]), /ALTERED_JOURNALED_ACTION_BODY/);
      assert.throws(() => readDialogueJournaledActionHook(hook.body.join('\n'), hook.parameterNames!, [hook.params![0], 'execute()', ...hook.params!.slice(2)]), /INVALID_JOURNALED_ACTION_METADATA/);
      const snapshot = { ...action }, constructed = createDialogueJournaledActionHook(snapshot);
      Reflect.set(snapshot, Object.keys(DIALOGUE_JOURNALED_ACTIONS[action.kind].signature)[0], 'mutated');
      assert.deepEqual(constructed.action, action);
    }
    const paid = createDialogueJournaledActionHook(actions[2]);
    assert.throws(() => readDialogueJournaledActionHook(paid.body.join('\n'), paid.parameterNames!, [...paid.params!.slice(0, -1), 'true or execute()']), /INVALID_JOURNALED_ACTION_METADATA/);
    const daily = createDialogueJournaledActionHook(actions[1]);
    assert.throws(() => readDialogueJournaledActionHook(daily.body.join('\n'), daily.parameterNames!, [daily.params![0], '"\\098onus"', ...daily.params!.slice(2)]), /ALTERED_JOURNALED_ACTION_BINDINGS/);
    assert.throws(() => readDialogueJournaledActionHook(daily.body.join('\n'), daily.parameterNames!, [daily.params![0], '"\\q"', ...daily.params!.slice(2)]), /INVALID_JOURNALED_ACTION_METADATA/);
    const malformed: DialogueJournaledAction = { ...actions[0], price: -1 };
    assert.throws(() => createDialogueJournaledActionHook(malformed), /INVALID_ACTION_ARGUMENT/);
    assert.equal(readDialogueJournaledActionHook('return 0', [], []), null);
    assert.throws(() => readDialogueJournaledActionHook('return 0\n' + paid.body.join('\n'), [], []), /ALTERED_JOURNALED_ACTION_BODY/);
    assert.throws(() => readDialogueJournaledActionHook('-- NPCC_JOURNALED_ACTION_V1 future', [], []), /INVALID_JOURNALED_ACTION_METADATA/);
  });

  it('shares all three actions through IR, data-only CLI and fluent metadata without accepting missing persistence or outcomes', async () => {
    for (const action of actions) {
      const db = new HsqlState({ projectId: 'guild', moduleId: 'npc' });
      const hook = db.journaledActionHook(action), script = new ScriptDefinition({ name: 'economy', db });
      const write = new DialogNode('write', 'Processing...', 0), done = new DialogNode('done', 'Done', 0);
      script.root = write.setHook(hook);
      const pending = new DialogNode('pending', 'Continue to confirm', 0).addChoice('Continue', write);
      for (const code of DIALOGUE_JOURNALED_ACTIONS[action.kind].results) write.addReaction(code, code === 2 ? pending : done);
      assert.match(LuaEmitter.emit(script), /NPCC_JOURNALED_ACTION_V1/);
      const adapted = dialogueFromScript(script); assert.deepEqual(adapted.diagnostics, []);
      const input: DialogueIR = adapted.ir!, compiled = compileDialogue(input);
      assert.deepEqual(compiled.diagnostics, []); assert.deepEqual(decodeDialogueInput(input).diagnostics, []);
      assert.deepEqual(input.nodes.find(n => n.action)!.action, action);
      const output: string[] = [];
      assert.equal(await runDialogueCli(['compile', '-'], { readSource: async () => JSON.stringify(input),
        stdout: async text => { output.push(text); }, stderr: async () => { throw new Error('Unexpected diagnostic'); },
        writeArtifact: async () => { throw new Error('Unexpected artifact'); } }), 0);
      assert.equal(output.join('').trimEnd(), compiled.lua!.trimEnd());
      assert.equal(compileDialogue({ ...input, persistence: undefined }).lua, null);
      const missing: DialogueIR = { ...input, nodes: input.nodes.map(n => n.action ? { ...n, reactions: n.reactions!.slice(1) } : n) };
      assert.ok(compileDialogue(missing).diagnostics.some(d => d.code === 'INCOMPLETE_ACTION_RESULTS'));
      const undeclared: DialoguePersistence = { ...input.persistence!, features: [] };
      assert.ok(compileDialogue({ ...input, persistence: undeclared }).diagnostics.some(d => d.code === 'PERSISTENCE_FEATURE_REQUIRED'));
      const limited = decodeDialogueAction(action, 1); assert.equal(limited.action === null, action.kind !== 'paid-block-activation');
    }
    const sale: DialogueJournaledAction = { ...actions[0], cooldownId: '漢'.repeat(84), cooldownMs: 1001 };
    const input: DialogueIR = { version: 1, name: 'scope', root: 'write', persistence: persistence as DialoguePersistence, nodes: [
      { id: 'write', kind: 'text', text: 'Write', duration: 0, choices: [], action: sale, reactions: [{ code: 0, target: 'done' }, { code: 1, target: 'done' }] },
      { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
    ] };
    assert.ok(compileDialogue(input).diagnostics.some(d => d.nodeId === 'write' && d.property === 'action.cooldownId'));
    const malformed: DialogueIR = { ...input, nodes: input.nodes.map(n => n.action ? { ...n, action: { ...sale, count: 0 } } : n) };
    assert.ok(compileDialogue(malformed).diagnostics.some(d => d.nodeId === 'write' && d.property === 'action.count'));
    const bare = new ScriptDefinition({ name: 'bare' });
    bare.root = new DialogNode('write', 'Write', 0).setHook(createDialogueJournaledActionHook(actions[0]));
    assert.throws(() => LuaEmitter.emit(bare), /PERSISTENCE_REQUIRED/);
    Reflect.set(bare.root.hook!.action!, 'count', 0);
    assert.throws(() => LuaEmitter.emit(bare), /INVALID_ACTION_ARGUMENT/);
  });

  it('requires player-driven confirmation on the same bound paid attachment rather than a fresh or automatic retry', () => {
    const valid = { hooked: false, reactions: [], choices: [{ target: 'write' }] };
    const routes = [{ code: 2, target: 'pending' }], nodes = new Map([['pending', valid]]);
    assert.deepEqual(validateDialogueJournaledConfirmation(actions[0], 'write', [], new Map()), []);
    assert.deepEqual(validateDialogueJournaledConfirmation(actions[2], 'write', routes, nodes), []);
    for (const reactions of [[], [{ code: 2, target: 'missing' }]]) {
      assert.equal(validateDialogueJournaledConfirmation(actions[2], 'write', reactions, nodes)[0].code, 'PAID_CONFIRMATION_REQUIRED');
    }
    for (const pending of [{ ...valid, hooked: true }, { ...valid, reactions: [0] }, { ...valid, choices: [] },
      { ...valid, choices: [{ target: 'other-attachment' }] }, { ...valid, choices: [{ target: 'write' }, { target: 'cancel' }] }]) {
      assert.equal(validateDialogueJournaledConfirmation(actions[2], 'write', routes, new Map([['pending', pending]]))[0].code, 'PAID_CONFIRMATION_REQUIRED');
    }
    const db = new HsqlState({ projectId: 'guild', moduleId: 'npc' }), script = new ScriptDefinition({ name: 'invalid-paid', db });
    const write = new DialogNode('write', 'Pay', 0).setHook(db.journaledActionHook(actions[2]));
    script.root = write;
    const done = new DialogNode('done', 'Done', 0);
    for (const code of DIALOGUE_JOURNALED_ACTIONS['paid-block-activation'].results) write.addReaction(code, done);
    assert.throws(() => LuaEmitter.emit(script), /PAID_CONFIRMATION_REQUIRED/);
    const adapted = dialogueFromScript(script); assert.equal(adapted.ir, null);
    assert.ok(adapted.diagnostics.some(d => d.nodeId === 'write' && d.code === 'PAID_CONFIRMATION_REQUIRED'));
  });

  it('executes stock and daily receipts with native players and detects wrong binding effects; paid world delivery is explicitly stubbed', function () {
    this.timeout(60000);
    const root = fileURLToPath(new URL('..', import.meta.url)), scratch = mkdtempSync(join(tmpdir(), 'npcc-journaled-actions-'));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/hsqldb.jar:/srv/StarMade/lib/junit-4.10.jar';
    try {
      const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        ...['test/contracts/java/NativeHookFixture.java', 'test/runtime/java/NativePlayerSaveFixture.java', 'test/runtime/java/NativeEconomyFixture.java'].map(p => join(root, p))], { encoding: 'utf8', timeout: 20000 });
      assert.equal(compiled.error, undefined); assert.equal(compiled.status, 0, compiled.stderr);
      const sale: DialogueJournaledAction = { ...actions[0], typeId: 424, cooldownId: 'sale', cooldownMs: 120000 };
      const reward: DialogueJournaledAction = { ...actions[1], credits: 20, durationMs: 120000 };
      const selected = [sale, reward, actions[2]], hooks = selected.map(createDialogueJournaledActionHook);
      const ir: DialogueIR = { version: 1, name: 'native-economy-actions', root: 'root', persistence: persistence as DialoguePersistence, nodes: [
        { id: 'root', kind: 'text', text: 'Root', duration: 0, choices: selected.map((_, i) => ({ label: String(i), target: 'write_' + i })) },
        ...selected.map((action, i) => ({ id: 'write_' + i, kind: 'text' as const, text: 'Processing...', duration: 0, choices: [], action,
          reactions: DIALOGUE_JOURNALED_ACTIONS[action.kind].results.map(code => ({ code, target: code === 2 ? 'pending' : 'done' })) })),
        { id: 'pending', kind: 'text', text: 'Continue to confirm', duration: 0, choices: [{ label: 'Continue', target: 'write_2' }] },
        { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
      ] };
      const result = compileDialogue(ir); assert.deepEqual(result.diagnostics, []);
      const call = (i: number, player: string, intent: string) => hooks[i].funcName + '(' + player + ',"' + intent + '",' + hooks[i].params!.slice(1).join(',') + ')';
      const firstPurchase = call(0, 'native', 'purchase');
      const program = result.lua!
        .replace('luajava.bindClass("org.schema.game.server.data.ServerConfig")', '{WORLD={getCurrentState=function() return "SYNTHETIC" end}}')
        .replace(/local _npcDbUrl[^\n]+/, 'local _npcDbUrl="jdbc:hsqldb:mem:journaled_actions"') + `
local alice,bob=native:getEntity(),nativeOther:getEntity()
local aliceKey,bobKey=_playerKey(native),_playerKey(nativeOther)
alice:setCredits(500); bob:setCredits(500)
_stockInit("trader",424,5)
local graph=create(native,luajava.newInstance("javax.script.SimpleBindings"))
assert(graph:getMainState()~=nil)
assert(${firstPurchase}==0)
assert(alice:getCredits()==400,"journaled purchase debit mismatch")
assert(alice:getInventory():getOverallQuantity(424)==1 and _stockGet("trader",424)==4)
assert(${firstPurchase}==0)
assert(alice:getCredits()==400 and alice:getInventory():getOverallQuantity(424)==1 and _stockGet("trader",424)==4,"replay duplicated purchase")
assert(${call(0, 'native', 'new-intent')}==1,"fresh intent bypassed cooldown")
assert(${call(0, 'nativeOther', 'purchase')}==0)
assert(bob:getCredits()==400 and bob:getInventory():getOverallQuantity(424)==1 and _stockGet("trader",424)==3,"players did not own separate receipts")
assert(${call(1, 'native', 'bonus')}==0)
assert(alice:getCredits()==420)
local expiry=_dbGet("SELECT expires_at FROM npc_cooldowns WHERE player=? AND action_id=?",aliceKey,_moduleKey("bonus"))
assert(expiry~=nil and expiry>luajava.bindClass("java.lang.System"):currentTimeMillis())
assert(${call(1, 'native', 'bonus')}==0 and alice:getCredits()==420,"bonus replay paid twice")
assert(_dbGet("SELECT expires_at FROM npc_cooldowns WHERE player=? AND action_id=?",aliceKey,_moduleKey("bonus"))==expiry,"replay extended bonus cooldown")
assert(${call(1, 'native', 'other-bonus')}==1 and alice:getCredits()==420)
assert(${call(1, 'nativeOther', 'bonus')}==0 and bob:getCredits()==420)
assert(_dbGet("SELECT expires_at FROM npc_cooldowns WHERE player=? AND action_id=?",bobKey,_moduleKey("bonus"))~=nil)
-- STUBBED paid world adapter: qualify exact attachment arguments and integer routing,
-- not structure observation, segment saving or a live world operation.
local attempts=0
_paidBlockActivation=function(dialogObject,intent,price,x,y,z,active)
  assert(dialogObject==native and intent=="gate" and price==100 and x==-1 and y==0 and z==1 and active==false,"paid attachment binding mismatch")
  attempts=attempts+1
  if attempts==1 then return 2 end
  return 0
end
assert(${call(2, 'native', 'gate')}==2)
assert(${call(2, 'native', 'gate')}==0 and attempts==2)
_dbExec("SHUTDOWN")
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
      const wrongBindings = program.replace(firstPurchase, firstPurchase.replace(',424,1,100,', ',424,1,0,'));
      assert.notEqual(wrongBindings, program);
      for (const [source, status] of [[program, 0], [wrongBindings, 1]] as const) {
        const path = join(scratch, 'journaled-actions.lua'); writeFileSync(path, source);
        const native = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 15000 });
        assert.equal(native.error, undefined); assert.equal(native.status, status, native.stderr);
        assert.equal(native.stdout.includes('NATIVE_ECONOMY_FIXTURE_COMPLETE'), status === 0);
        if (status !== 0) assert.match(native.stderr, /journaled purchase debit mismatch/);
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
