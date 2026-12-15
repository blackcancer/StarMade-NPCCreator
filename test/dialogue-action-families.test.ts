import assert from 'node:assert/strict';
import { Hooks, DialogNode, ScriptDefinition, compileDialogue, decodeDialogueInput,
  dialogueFromScript, dialogueFromGenerator, dialogueActionContract, type DialogueAction } from '../src/index.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { DIALOGUE_ACTIONS, createDialogueActionHook } from '../src/core/DialogueActions.js';
import { decodeDialogueAction } from '../src/core/DialogueActionInput.js';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { createDialogueCommunicationHook } from '../src/core/DialogueCommunication.js';
import { compileDialogueInventoryQuantity, createDialogueWithdrawalHook, readDialogueWithdrawalHook, DIALOGUE_WITHDRAWAL_MARKER } from '../src/core/DialogueInventory.js';

const families: readonly { action: DialogueAction; hook: () => ReturnType<typeof Hooks.hire>;
  block: string; fields: Record<string, string>; codes: number[] }[] = [
  { action: { kind: 'hire' }, hook: () => Hooks.hire(), block: 'npc_hire', fields: { PRICE: '0' }, codes: [0, -2, -3] },
  { action: { kind: 'dismiss' }, hook: () => Hooks.unhire(), block: 'npc_unhire', fields: {}, codes: [0, -1] },
  { action: { kind: 'grant-blocks', typeId: 5, count: 3 }, hook: () => Hooks.giveType(5, 3), block: 'npc_give_type', fields: { TYPE_ID: '5', COUNT: '3' }, codes: [0, -1] },
  { action: { kind: 'activate-block', x: -1, y: 0, z: 3, active: false }, hook: () => Hooks.activateBlock(-1, 0, 3, false), block: 'npc_activate_block', fields: { X: '-1', Y: '0', Z: '3', STATE: 'false' }, codes: [0, 1, -1] },
  { action: { kind: 'toggle-block', x: -1, y: 0, z: 3 }, hook: () => Hooks.activateBlockSwitch(-1, 0, 3), block: 'npc_activate_block', fields: { X: '-1', Y: '0', Z: '3', STATE: 'toggle' }, codes: [0, -1] },
  { action: { kind: 'move-to', x: -1, y: 0, z: 3 }, hook: () => Hooks.moveTo(-1, 0, 3), block: 'npc_move_to', fields: { X: '-1', Y: '0', Z: '3' }, codes: [-1] },
  { action: { kind: 'destroy-prefix', uidPrefix: 'ENTITY_SHIP_test' }, hook: () => Hooks.destroyShip('ENTITY_SHIP_test'), block: 'npc_destroy_ship', fields: { UID: 'ENTITY_SHIP_test' }, codes: [1, -1] },
  { action: { kind: 'set-conversation-state', state: 'ready' }, hook: () => Hooks.setConversationState('ready'), block: 'npc_set_conv_state', fields: { STATE: 'ready' }, codes: [0, -1] },
  { action: { kind: 'hud-message', text: '100% {self}', messageType: 'warn' }, hook: () => Hooks.sendMessage('100% {self}', 'warn'), block: 'npc_send_message', fields: { TYPE: 'warn', TEXT: '100% {self}' }, codes: [0] },
  { action: { kind: 'withdraw-blocks', typeId: 424, count: 3 }, hook: () => Hooks.withdrawBlocks(424, 3), block: 'npc_take_item', fields: { ITEM_TYPE: '424', COUNT: '3', QUEST_ID: '' }, codes: [0, -1] },
];

describe('Migrated native action families', () => {
  it('uses explicit shared contracts in fluent hooks and supports data-only CLI input', () => {
    for (const family of families) {
      assert.deepEqual(family.hook().action, family.action);
      assert.deepEqual(dialogueActionContract(family.action.kind).results, family.codes);
      const data = { version: 1, name: family.action.kind, root: 'action', nodes: [
        { id: 'action', kind: 'text', text: 'Action', duration: 0, choices: [], action: family.action,
          reactions: family.codes.map(code => ({ code, target: 'done' })) },
        { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
      ] };
      const decoded = decodeDialogueInput(data);
      assert.deepEqual(decoded.diagnostics, []);
      assert.deepEqual(decoded.ir, data);
      assert.deepEqual(compileDialogue(decoded.ir!).diagnostics, []);
    }
  });

  it('normalizes actual visual and fluent attachments without inferring custom Lua', () => {
    for (const family of families) {
      const generator = createGenerator();
      generator.state.rootVar = generator.processActionBlock({ type: family.block,
        getFieldValue: (name: string) => family.fields[name], getInputTargetBlock: () => null, getNextBlock: () => null }, null);
      const visual = dialogueFromGenerator(generator.state, 'parity');
      assert.deepEqual(visual.diagnostics, []);
      assert.deepEqual(visual.ir!.nodes.find(node => node.action)!.action, family.action);
      const script = new ScriptDefinition({ name: 'parity' });
      const byId = new Map(visual.ir!.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
      for (const node of visual.ir!.nodes) {
        const lowered = byId.get(node.id)!;
        if (node.action) lowered.setHook(family.hook());
        for (const reaction of node.reactions ?? []) lowered.addReaction(reaction.code, byId.get(reaction.target)!);
      }
      script.root = byId.get(visual.ir!.root)!;
      const api = dialogueFromScript(script);
      assert.deepEqual(api, visual);
      assert.deepEqual(compileDialogue(api.ir!), compileDialogue(visual.ir!));
      script.root.hook!.opaque = true;
      assert.equal(dialogueFromScript(script).ir, null);
    }
  });

  it('freezes every contract layer and preserves method-specific failures and completion boundaries', () => {
    assert.equal(Object.isFrozen(DIALOGUE_ACTIONS), true);
    assert.deepEqual(Object.keys(DIALOGUE_ACTIONS).sort(), ['gravity', ...families.map(f => f.action.kind),
      'adjust-credits', 'spawn-crew', 'grant-equipment', 'grant-meta-item',
      'memory-set', 'memory-increment', 'flag-set', 'reputation-set', 'reputation-add', 'reputation-reset',
      'cooldown-set', 'cooldown-clear', 'stock-initialize', 'stock-add', 'stock-set', 'world-set', 'table-set', 'table-increment',
      'stock-purchase', 'daily-reward', 'paid-block-activation',
      'campaign-transition',
      'quest-start', 'quest-set-step', 'quest-fail', 'quest-handover', 'quest-complete', 'quest-reward', 'quest-offer-status'].sort());
    for (const contract of Object.values(DIALOGUE_ACTIONS)) {
      for (const layer of [contract, contract.results, contract.failures, contract.resultMeanings, contract.constraints, contract.signature, contract.ui]) {
        assert.equal(Object.isFrozen(layer), true);
        assert.equal(Reflect.set(layer, 'injected', true), false);
      }
      assert.equal(contract.resultType, 'integer');
      assert.ok(contract.results.every(code => Number.isInteger(code)));
    }
    for (const kind of ['grant-blocks', 'activate-block', 'toggle-block', 'move-to', 'destroy-prefix',
      'adjust-credits', 'spawn-crew', 'grant-equipment', 'grant-meta-item', 'set-conversation-state', 'hud-message', 'withdraw-blocks'] as const) {
      assert.equal(Object.isFrozen(dialogueActionContract(kind).ui.fields), true);
    }
    assert.deepEqual(dialogueActionContract('move-to').failures, []);
    assert.equal(dialogueActionContract('move-to').resultMeanings[-1], 'request-returned-arrival-unconfirmed');
    assert.equal(dialogueActionContract('destroy-prefix').constraints.exactEntityIdentity, false);
    assert.equal(dialogueActionContract('activate-block').completion, 'request-only');
    assert.equal(dialogueActionContract('hire').constraints.free, true);
    assert.equal(dialogueActionContract('hud-message').constraints.networkDeliveryConfirmed, false);
    assert.equal(dialogueActionContract('withdraw-blocks').constraints.automaticRetry, false);
    assert.equal(dialogueActionContract('withdraw-blocks').constraints.nativeSaveConfirmed, false);
  });

  it('rejects unknown kinds, fields, expressions, narrowing and invalid scalar arguments without partial models', () => {
    for (const value of [null, undefined, true, 0, '', []]) {
      assert.deepEqual(decodeDialogueAction(value, 512), { action: null, diagnostics: [{ code: 'EXPECTED_OBJECT', property: '' }] });
    }
    for (const kind of ['invented', '__proto__', 'constructor', 1, undefined]) {
      assert.deepEqual(decodeDialogueAction({ kind }, 512), { action: null, diagnostics: [{ code: 'UNSUPPORTED_ACTION', property: 'kind' }] });
    }
    const rejects = (value: unknown, code: string, property: string) => {
      const decoded = decodeDialogueAction(value, 512);
      assert.equal(decoded.action, null);
      assert.ok(decoded.diagnostics.some(d => d.code === code && d.property === property));
    };
    for (const action of [{ kind: 'gravity', active: true }, ...families.map(f => f.action)]) {
      rejects({ ...action, futureEffect: true }, 'UNSUPPORTED_PROPERTY', 'futureEffect');
      const data = { version: 1, name: 'reject', root: 'root', nodes: [
        { id: 'root', kind: 'text', text: '', duration: 0, choices: [], action, reactions: [] },
      ] };
      assert.equal(decodeDialogueInput(data).ir, null, 'complete native outcomes are mandatory');
    }
    for (const [kind, field] of [['grant-blocks', 'typeId'], ['grant-blocks', 'count'],
      ['activate-block', 'x'], ['activate-block', 'y'], ['activate-block', 'z'],
      ['toggle-block', 'x'], ['toggle-block', 'y'], ['toggle-block', 'z']] as const) {
      const base = families.find(f => f.action.kind === kind)!.action;
      rejects({ ...base, [field]: '1; os.exit()' }, 'EXPECTED_NUMBER', field);
      for (const value of [NaN, Infinity, -Infinity, 1.5]) rejects({ ...base, [field]: value }, 'INVALID_ACTION_ARGUMENT', field);
    }
    rejects({ kind: 'gravity', active: 'false' }, 'EXPECTED_BOOLEAN', 'active');
    for (const [kind, field] of [['set-conversation-state', 'state'], ['hud-message', 'text']] as const) {
      const base = kind === 'set-conversation-state' ? { kind, state: '' } : { kind, text: '', messageType: 'info' };
      rejects({ ...base, [field]: 0 }, 'EXPECTED_STRING', field);
      rejects({ ...base, [field]: 'x'.repeat(513) }, 'INPUT_STRING_LIMIT', field);
    }
    rejects({ kind: 'hud-message', text: '', messageType: 'execute()' }, 'INVALID_ACTION_ARGUMENT', 'messageType');
    rejects({ kind: 'hud-message', text: '', messageType: null }, 'EXPECTED_STRING', 'messageType');
    assert.throws(() => createDialogueCommunicationHook(Object.assign({ kind: 'set-conversation-state' as const, state: '' }, { state: 0 })), /INVALID_CONVERSATION_STATE/);
    assert.throws(() => createDialogueCommunicationHook(Object.assign({ kind: 'hud-message' as const, text: '', messageType: 'info' as const }, { text: 0 })), /INVALID_HUD_MESSAGE/);
    assert.throws(() => createDialogueCommunicationHook(Object.assign({ kind: 'hud-message' as const, text: '', messageType: 'info' as const }, { messageType: 'unknown' })), /INVALID_HUD_MESSAGE/);
    assert.match(createDialogueCommunicationHook({ kind: 'hud-message', text: '', messageType: 'simple' }).funcName, /_0$/);
    rejects({ ...families[3].action, active: null }, 'EXPECTED_BOOLEAN', 'active');
    for (const field of ['typeId', 'count']) rejects({ ...families[2].action, [field]: 0 }, 'INVALID_ACTION_ARGUMENT', field);
    rejects({ ...families[2].action, typeId: 32768 }, 'INVALID_ACTION_ARGUMENT', 'typeId');
    rejects({ ...families[2].action, count: 2147483648 }, 'INVALID_ACTION_ARGUMENT', 'count');
    rejects({ ...families[3].action, x: -2147483649 }, 'INVALID_ACTION_ARGUMENT', 'x');
    rejects({ ...families[3].action, x: 2147483648 }, 'INVALID_ACTION_ARGUMENT', 'x');
    rejects({ kind: 'destroy-prefix', uidPrefix: null }, 'EXPECTED_STRING', 'uidPrefix');
    rejects({ kind: 'destroy-prefix', uidPrefix: '  ' }, 'INVALID_ACTION_ARGUMENT', 'uidPrefix');
    rejects({ kind: 'destroy-prefix', uidPrefix: 'x'.repeat(513) }, 'INPUT_STRING_LIMIT', 'uidPrefix');
    assert.deepEqual(decodeDialogueAction({ kind: 'destroy-prefix', uidPrefix: 'x'.repeat(512) }, 512).diagnostics, []);
    assert.deepEqual(decodeDialogueAction({ kind: 'grant-blocks', typeId: 32767, count: 2147483647 }, 512).diagnostics, []);
    assert.deepEqual(decodeDialogueAction({ kind: 'activate-block', x: -2147483648, y: 2147483647, z: 0, active: true }, 512).diagnostics, []);
    assert.throws(() => createDialogueActionHook({ kind: 'destroy-prefix', uidPrefix: '' }), /nonempty UID/);
  });

  it('round trips shared communication and withdrawal actions with exact branches through actual Blockly', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace(), restored = new Blockly.Workspace();
    try {
      for (const family of families.slice(7)) {
        Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [
          { type: 'npc_greeting', fields: { TEXT: 'Root' }, inputs: { CHOICES: { block: {
            type: 'npc_choice', fields: { LABEL: 'Action' }, inputs: { ACTIONS: { block: { type: family.block, fields: family.fields } } },
          } } } },
        ] } }, workspace);
        const visual = compileWorkspace(workspace, 'communication');
        const adapted = dialogueFromGenerator(visual.state, 'communication'); assert.deepEqual(adapted.diagnostics, []);
        assert.deepEqual(adapted.ir!.nodes.find(node => node.action)!.action, family.action);
        for (const source of [visual.lua, compileDialogue(adapted.ir!).lua!]) {
          Blockly.serialization.workspaces.load(parseLuaToBlocklyState(source), restored);
          assert.deepEqual(dialogueFromGenerator(compileWorkspace(restored, 'communication').state, 'communication'), adapted);
          restored.clear();
        }
        workspace.clear();
      }
      const original = Hooks.withdrawBlocks(424, 3);
      assert.deepEqual(readDialogueWithdrawalHook(original.body.join('\n'), [], []), families[9].action);
      assert.equal(readDialogueWithdrawalHook('return 0', [], []), null);
      for (const metadata of ['', '{', 'null', '[]', '{}', '{"kind":"withdraw-blocks","typeId":0,"count":1}',
        '{"kind":"withdraw-blocks","typeId":424,"count":3,"extra":true}']) {
        assert.throws(() => readDialogueWithdrawalHook(DIALOGUE_WITHDRAWAL_MARKER + metadata, [], []), /INVALID_WITHDRAWAL_METADATA/);
      }
      for (const [body, names, args] of [[original.body.join('\n') + '\nexternalEffect()', [], []],
        ['return 0\n' + original.body.join('\n'), [], []], [original.body.join('\n'), ['typeId'], []],
        [original.body.join('\n'), [], ['424']]] as const) {
        assert.throws(() => readDialogueWithdrawalHook(body, names, args), /ALTERED_WITHDRAWAL_BODY/);
      }
      assert.throws(() => createDialogueWithdrawalHook({ kind: 'withdraw-blocks', typeId: 0, count: 1 }), /INVALID_ITEM_TYPE/);
      assert.throws(() => createDialogueWithdrawalHook({ kind: 'withdraw-blocks', typeId: 424, count: 0 }), /INVALID_ITEM_COUNT/);
    } finally { restored.dispose(); workspace.dispose(); }
  });

  it('checks native inventory quantities and independent two-player withdrawal effects without automatic retry', function () {
    this.timeout(60000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-shared-withdrawal-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/hsqldb.jar:/srv/StarMade/lib/junit-4.10.jar';
    try {
      const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        ...['test/contracts/java/NativeHookFixture.java', 'test/runtime/java/NativePlayerSaveFixture.java', 'test/runtime/java/NativeEconomyFixture.java'].map(path => join(root, path))],
        { encoding: 'utf8', timeout: 20000 });
      assert.equal(compiled.error, undefined); assert.equal(compiled.status, 0, compiled.stderr);
      const hook = createDialogueWithdrawalHook({ kind: 'withdraw-blocks', typeId: 424, count: 3 });
      const quantity = compileDialogueInventoryQuantity(424);
      const source = `local function withdraw(dialogObject) ${hook.body.join('\n')} end
local function quantity(dialogObject) return ${quantity} end
assert(native:giveType(424,5)==0); assert(nativeOther:giveType(424,4)==0)
assert(quantity(native)==5 and quantity(nativeOther)==4)
assert(withdraw(native)==0)
assert(quantity(native)==2,"native withdrawal quantity mismatch")
assert(quantity(nativeOther)==4,"native withdrawal changed the other player")
assert(withdraw(native)==-1); assert(quantity(native)==2)
assert(withdraw({getEntity=function() return nil end})==-1)
assert(withdraw({getEntity=function() return {getInventory=function() return nil end} end})==-1)
local function refuses(fn) local ok,err=pcall(fn); assert(not ok and err~=nil) end
local player,inventory
local fake={getEntity=function() return player end}
refuses(function() return quantity(fake) end)
player={getInventory=function() return inventory end}
refuses(function() return quantity(fake) end)
for _,bad in ipairs({false,"5",-1,0.5,9007199254740992,0/0}) do
  inventory={getOverallQuantity=function() return bad end}
  refuses(function() return quantity(fake) end)
  refuses(function() return withdraw(fake) end)
end
inventory={getOverallQuantity=function() return nil end}
refuses(function() return quantity(fake) end)
refuses(function() return withdraw(fake) end)
inventory={getOverallQuantity=function() return 4 end,decreaseBatch=function() end}
refuses(function() return withdraw(fake) end)
nativeOther.boundary.failNotification=true
refuses(function() return withdraw(nativeOther) end)
assert(quantity(nativeOther)==1,"notification failure repeated or reverted the native effect")
assert(quantity(native)==2)
return "ECONOMY_ASSERTIONS_COMPLETE"`;
      const wrong = source.replace('inv:decreaseBatch(424, 3, changed)', 'inv:decreaseBatch(424, 2, changed)')
        .replace('if inv:getOverallQuantity(424) ~= total - 3 then error("ITEM_WITHDRAWAL_UNCONFIRMED", 0) end', '');
      assert.notEqual(wrong, source);
      for (const [program, status] of [[source, 0], [wrong, 1]] as const) {
        const path = join(scratch, 'withdrawal.lua'); writeFileSync(path, program);
        const result = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 15000 });
        assert.equal(result.error, undefined); assert.equal(result.status, status, result.stderr);
        assert.equal(result.stdout.includes('NATIVE_ECONOMY_FIXTURE_COMPLETE'), status === 0);
        if (status !== 0) assert.match(result.stderr, /native withdrawal quantity mismatch/);
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });

  it('keeps literal arguments on each visual attachment when a function is shared, and refuses tampered bindings', () => {
    const generator = createGenerator();
    generator.state.rootVar = generator.makeNode('Root');
    for (const count of [2, 7]) {
      const id = generator.processActionBlock({ type: 'npc_give_type', getFieldValue: (key: string) => ({ TYPE_ID: '5', COUNT: String(count) })[key],
        getInputTargetBlock: () => null, getNextBlock: () => null }, generator.state.rootVar);
      generator.getNode(generator.state.rootVar).choices.push({ label: String(count), targetVarName: id });
    }
    assert.equal(generator.state.hooks.size, 1);
    const converted = dialogueFromGenerator(generator.state, 'bindings');
    assert.deepEqual(converted.diagnostics, []);
    assert.deepEqual(converted.ir!.nodes.flatMap(node => node.action ? [node.action] : []), [
      { kind: 'grant-blocks', typeId: 5, count: 2 }, { kind: 'grant-blocks', typeId: 5, count: 7 },
    ]);
    const script = new ScriptDefinition({ name: 'bindings' });
    const byId = new Map(converted.ir!.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
    for (const node of converted.ir!.nodes) {
      const api = byId.get(node.id)!;
      if (node.action) api.setHook(createDialogueActionHook(node.action));
      for (const reaction of node.reactions ?? []) api.addReaction(reaction.code, byId.get(reaction.target)!);
      for (const choice of node.choices) api.addChoice(choice.label, byId.get(choice.target)!);
    }
    script.root = byId.get(converted.ir!.root)!;
    assert.deepEqual(dialogueFromScript(script), converted);
    const lua = compileDialogue(converted.ir!).lua!;
    assert.match(lua, /\{5, 2\}/); assert.match(lua, /\{5, 7\}/);
    const action = generator.state.nodes.find(node => node.action)!;
    action.hookArguments = ['5', '999'];
    assert.equal(dialogueFromGenerator(generator.state, 'bindings').ir, null);
    action.hookArguments = ['5', '2'];
    generator.state.hooks.get(action.hook).parameterNames = ['first', 'second'];
    assert.equal(dialogueFromGenerator(generator.state, 'bindings').ir, null);
    const orphan = createGenerator(); orphan.state.rootVar = orphan.makeNode('Root');
    orphan.getNode(orphan.state.rootVar).action = { kind: 'hire' };
    assert.ok(dialogueFromGenerator(orphan.state, 'orphan').diagnostics.some(d => d.property === 'action'));
    const duplicate = createGenerator();
    duplicate.state.rootVar = duplicate.processActionBlock({ type: 'npc_hire', getFieldValue: () => '0',
      getInputTargetBlock: () => null, getNextBlock: () => null }, null);
    const node = duplicate.getNode(duplicate.state.rootVar), definition = duplicate.state.hooks.get(node.hook);
    definition.action = { kind: 'hire' };
    assert.deepEqual(dialogueFromGenerator(duplicate.state, 'duplicate').diagnostics, []);
    for (const wrong of [{ kind: 'dismiss' }, { kind: 'hire', unknown: true }]) {
      definition.action = wrong;
      assert.ok(dialogueFromGenerator(duplicate.state, 'conflict').diagnostics.some(d => d.property === 'hook.action'));
    }
    definition.action = { kind: 'hire' };
    node.action = { kind: 'hire', unknown: true };
    assert.ok(dialogueFromGenerator(duplicate.state, 'invalid-attachment').diagnostics.some(d => d.property === 'hook.action'));
  });

  it('executes seven native integer-method families on factories and detects deliberate deletion of a source-declared outcome', function () {
    this.timeout(60000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-action-families-native-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/junit-4.10.jar';
    const methods = ['hireConverationPartner', 'unhireConverationPartner', 'giveType', 'activateBlock', 'activateBlockSwitch', 'moveTo', 'destroyShip'];
    const expected = [[], [], ['5', '3'], ['-1', '0', '3', 'false'], ['-1', '0', '3'], ['-1', '0', '3'], ['"ENTITY_SHIP_test"']];
    try {
      const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        join(root, 'test/contracts/java/NativeHookFixture.java'), join(root, 'test/runtime/java/WorldResultRoutingFixture.java')],
        { encoding: 'utf8', timeout: 15000 });
      assert.equal(compiled.error, undefined); assert.equal(compiled.status, 0, compiled.stderr);
      for (const [i, family] of families.slice(0, methods.length).entries()) {
        const data = { version: 1, name: family.action.kind, root: 'action', nodes: [
          { id: 'action', kind: 'text', text: 'Action', duration: 0, choices: [], action: family.action,
            reactions: family.codes.map(code => ({ code, target: 'done' })) },
          { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
        ] };
        const decoded = decodeDialogueInput(data);
        assert.deepEqual(decoded.diagnostics, []);
        const original = compileDialogue(decoded.ir!).lua!;
        // Only the effect call is STUBBED. LuaJ, factory, arguments, integer
        // transitions and missing-edge failure use the installed native engine.
        const source = original.replace(new RegExp(`return dialogObject:${methods[i]}\\((.*?)\\);`),
          `return ({${methods[i]}=function(self, ...) local args={...}; assert(#args == ${expected[i].length}); `
          + expected[i].map((value, index) => `assert(args[${index + 1}] == ${value});`).join(' ')
          + ` probe_calls = probe_calls + 1; return probe_result end}):${methods[i]}($1);`);
        assert.notEqual(source, original);
        const mutant = source.replace(new RegExp(`^.*:addReaction\\(hook_instance_1, ${family.codes.at(-1)},.*\\n`, 'm'), '');
        assert.notEqual(mutant, source);
        const path = join(scratch, 'action.lua');
        for (const broken of [false, true]) {
          writeFileSync(path, broken ? mutant : source);
          const result = spawnSync('java', ['-cp', scratch + ':' + installed, 'WorldResultRoutingFixture', path, methods[i]],
            { cwd: scratch, encoding: 'utf8', timeout: 10000 });
          assert.equal(result.error, undefined); assert.equal(result.status, broken ? 1 : 0, result.stderr);
          if (broken) assert.match(result.stderr, /FSMException:[\s\S]*DIALOG_HOOK[\s\S]*not found/);
          else assert.match(result.stdout, /WORLD_RESULT_ROUTING_FIXTURE_COMPLETE/);
        }
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });

  it('keeps the published registry table synchronized without making it a native semantic oracle', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const actual = readFileSync(join(root, 'docs/API.md'), 'utf8').split('<!-- DIALOGUE_ACTION_REGISTRY_START -->\n')[1]
      .split('\n<!-- DIALOGUE_ACTION_REGISTRY_END -->')[0];
    const rows = Object.values(DIALOGUE_ACTIONS).map(contract => `| ${contract.kind} | ${contract.nativeMethod} | ${contract.results.join(', ')} | ${contract.scope} | ${contract.completion} |`);
    assert.equal(actual, ['| Kind | Native method | Integer results | Scope | Completion boundary |',
      '| --- | --- | --- | --- | --- |', ...rows].join('\n'));
  });

  it('strictly checks the public discriminated actions and immutable registry without boolean/result or binding escapes', function () {
    this.timeout(30000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-action-family-types-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    try {
      const path = join(scratch, 'actions.mts');
      writeFileSync(path, `import { Hooks, DIALOGUE_ACTIONS, dialogueActionContract, compileDialogue,
        type DialogueAction, type DialogueIR } from ${JSON.stringify(join(root, 'src/index.js'))};
        const hire: DialogueAction = {kind:'hire'};
        const dismiss: DialogueAction = {kind:'dismiss'};
        const grant: DialogueAction = {kind:'grant-blocks',typeId:5,count:3};
        const activate: DialogueAction = {kind:'activate-block',x:1,y:2,z:3,active:false};
        const toggle: DialogueAction = {kind:'toggle-block',x:1,y:2,z:3};
        const move: DialogueAction = {kind:'move-to',x:1,y:2,z:3};
        const destroy: DialogueAction = {kind:'destroy-prefix',uidPrefix:'ENTITY_SHIP_test'};
        const ir: DialogueIR = {version:1,name:'typed',root:'action',nodes:[
          {id:'action',kind:'text',text:'Go',duration:0,choices:[],action:hire,reactions:[0,-2,-3].map(code=>({code,target:'end'}))},
          {id:'end',kind:'text',text:'End',duration:0,choices:[]}]};
        compileDialogue(ir);
        dialogueActionContract('grant-blocks').signature.count;
        // @ts-expect-error hiring is free and has no price argument
        const paidHire: DialogueAction = {kind:'hire',price:100};
        // @ts-expect-error native positions are numeric, not Lua expressions
        const injected: DialogueAction = {kind:'move-to',x:'os.exit()',y:0,z:0};
        // @ts-expect-error boolean state belongs only to absolute activation
        const fakeToggle: DialogueAction = {kind:'toggle-block',x:1,y:2,z:3,active:true};
        // @ts-expect-error grants require a numeric native block ID
        const wrongBlock: DialogueAction = {kind:'grant-blocks',typeId:true,count:1};
        // @ts-expect-error a count variable is not a migrated literal binding
        const dynamicCount: DialogueAction = {kind:'grant-blocks',typeId:5,count:{variable:'quantity'}};
        const state: DialogueAction = {kind:'set-conversation-state',state:'ready'};
        const message: DialogueAction = {kind:'hud-message',text:'100% {self}',messageType:'warn'};
        const withdrawal: DialogueAction = {kind:'withdraw-blocks',typeId:424,count:3};
        Hooks.withdrawBlocks(424,3);
        // @ts-expect-error named conversation state is not executable source or a numeric code
        const invalidState: DialogueAction = {kind:'set-conversation-state',state:1};
        // @ts-expect-error native message types are a closed enum
        const invalidMessage: DialogueAction = {kind:'hud-message',text:'ready',messageType:'success'};
        // @ts-expect-error native withdrawals never accept source as quantity
        const invalidWithdrawal: DialogueAction = {kind:'withdraw-blocks',typeId:424,count:'execute()'};
        // @ts-expect-error prefix deletion is not an exact-UID capability
        const exactDeletion: DialogueAction = {kind:'destroy-prefix',uid:'ship'};
        // @ts-expect-error integer outcomes cannot become boolean conditions
        DIALOGUE_ACTIONS.hire.resultType = 'boolean';
        // @ts-expect-error registry metadata is readonly
        DIALOGUE_ACTIONS.hire.constraints.free = false;
        // @ts-expect-error prototype names are not native capabilities
        dialogueActionContract('constructor');
      `);
      const result = spawnSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict',
        '--skipLibCheck', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', path],
        { env: { ...process.env, NODE_V8_COVERAGE: '' }, encoding: 'utf8', timeout: 15000 });
      assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
