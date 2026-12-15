/** @fileoverview Shared priced/native-credit contracts, independent of raw Lua inference. */
import assert from 'node:assert/strict';
import { Hooks, DialogNode, ScriptDefinition, compileDialogue, decodeDialogueInput,
  dialogueFromScript, dialogueFromGenerator, dialogueActionContract, type DialogueAction, type DialogueIR } from '../src/index.js';
import { createDialogueActionHook } from '../src/core/DialogueActions.js';
import { decodeDialogueAction } from '../src/core/DialogueActionInput.js';
import { createPricedHook, createMetaItemHook, ITEM_METHODS, META_TYPES } from '../src/core/NativeItemHook.js';
import { createCreditHook } from '../src/core/CreditHook.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const families = [
  { action: { kind: 'adjust-credits', amount: -17 }, hook: () => createCreditHook(-17), block: 'npc_give_credits', fields: { AMOUNT: '-17' }, codes: [0, -1] },
  { action: { kind: 'spawn-crew', cost: 25 }, hook: () => Hooks.spawnCrew(25), block: 'npc_spawn_crew', fields: { PRICE: '25' }, codes: [0, -1, -2] },
  { action: { kind: 'grant-equipment', equipment: 'laser', cost: 30 }, hook: () => Hooks.giveLaser(30), block: 'npc_sell_item', fields: { ITEM: 'laser', PRICE: '30' }, codes: [0, -1, -2] },
  { action: { kind: 'grant-meta-item', metaType: 'HELMET', subType: -1, cost: 40 }, hook: () => Hooks.giveMetaItem('HELMET', -1, 40), block: 'npc_give_meta_item', fields: { META_TYPE: 'HELMET', SUB_TYPE: '-1', COST: '40' }, codes: [0, -1, -2] },
] as const;

function input(action: DialogueAction, codes: readonly number[]): DialogueIR {
  return { version: 1, name: 'priced-parity', root: 'action', nodes: [
    { id: 'action', kind: 'text', text: 'Action', duration: 0, choices: [], action, reactions: codes.map(code => ({ code, target: 'done' })) },
    { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
  ] };
}

describe('Shared priced/native-credit action families', () => {
  it('declares literal hooks and closed data-only contracts with distinct completion meanings', () => {
    for (const family of families) {
      assert.deepEqual(family.hook().action, family.action);
      const contract = dialogueActionContract(family.action.kind);
      assert.deepEqual(contract.results, family.codes);
      assert.equal(contract.constraints.nonIdempotent, true);
      const data = input(family.action, family.codes);
      assert.deepEqual(decodeDialogueInput(data).ir, data);
      assert.deepEqual(compileDialogue(data).diagnostics, []);
      for (const layer of [contract, contract.signature, contract.constraints]) assert.equal(Object.isFrozen(layer), true);
    }
    assert.equal(dialogueActionContract('spawn-crew').completion, 'request-only');
    assert.equal(dialogueActionContract('spawn-crew').resultMeanings[0], 'creation-requested');
    assert.equal(dialogueActionContract('adjust-credits').constraints.nativeSaveConfirmed, false);
    assert.equal(dialogueActionContract('grant-equipment').constraints.sqlTransaction, false);
    assert.deepEqual(Hooks.adjustCredits(-17), createCreditHook(-17));
  });

  it('normalizes real visual and fluent attachments to one canonical compiler without mutation', () => {
    for (const family of families) {
      const generator = createGenerator();
      generator.state.rootVar = generator.processActionBlock({ type: family.block,
        getFieldValue: (key: string) => Reflect.get(family.fields, key), getInputTargetBlock: () => null, getNextBlock: () => null }, null);
      const snapshot = JSON.stringify(generator.state);
      const visual = dialogueFromGenerator(generator.state, 'priced-parity');
      assert.deepEqual(visual.diagnostics, []);
      assert.deepEqual(visual.ir!.nodes.find(node => node.action)!.action, family.action);
      const script = new ScriptDefinition({ name: 'priced-parity' });
      const byId = new Map(visual.ir!.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
      for (const node of visual.ir!.nodes) {
        const api = byId.get(node.id)!;
        if (node.action) api.setHook(createDialogueActionHook(node.action));
        for (const reaction of node.reactions ?? []) api.addReaction(reaction.code, byId.get(reaction.target)!);
      }
      script.root = byId.get(visual.ir!.root)!;
      assert.deepEqual(dialogueFromScript(script), visual);
      const first = compileDialogue(visual.ir!);
      assert.deepEqual(compileDialogue(dialogueFromScript(script).ir!), first);
      assert.deepEqual(compileDialogue(visual.ir!), first);
      assert.equal(JSON.stringify(generator.state), snapshot);
      for (const span of first.sourceMap.filter(span => span.property.startsWith('action.body.'))) {
        assert.ok(first.lua!.split('\n')[span.start.line - 1].slice(span.start.column - 1).length > 0);
      }
    }
  });

  it('preserves every closed equipment method and enum binding rather than conflating price with quantity', () => {
    for (const [equipment, method] of Object.entries(ITEM_METHODS)) {
      const action = { kind: 'grant-equipment', equipment, cost: 2147483647 };
      const decoded = decodeDialogueAction(action, 512);
      assert.deepEqual(decoded.action, action);
      const expected = createPricedHook(method, 2147483647);
      assert.deepEqual(expected.action, action);
      assert.deepEqual(createDialogueActionHook(decoded.action!), expected);
      assert.match(expected.body.at(-1)!, new RegExp(':' + method + '\\(cost\\)'));
      assert.deepEqual(expected.params, ['2147483647']);
    }
    for (const metaType of META_TYPES) for (const subType of [-32768, 32767]) {
      const action = { kind: 'grant-meta-item', metaType, subType, cost: 0 };
      const decoded = decodeDialogueAction(action, 512);
      assert.deepEqual(decoded.action, action);
      assert.deepEqual(createDialogueActionHook(decoded.action!), createMetaItemHook(metaType, subType, 0));
    }
    for (const amount of [-Number.MAX_SAFE_INTEGER, 0, Number.MAX_SAFE_INTEGER]) {
      assert.deepEqual(decodeDialogueAction({ kind: 'adjust-credits', amount }, 512).action, { kind: 'adjust-credits', amount });
      assert.deepEqual(createDialogueActionHook({ kind: 'adjust-credits', amount }), createCreditHook(amount));
    }
  });

  it('rejects lossy amounts, invalid catalog discriminants, missing fields and executable expressions', () => {
    const rejects = (value: unknown, code: string, property: string) => {
      const result = decodeDialogueAction(value, 512);
      assert.equal(result.action, null);
      assert.ok(result.diagnostics.some(d => d.code === code && d.property === property), JSON.stringify(result));
    };
    for (const kind of ['spawn-crew', 'grant-equipment', 'grant-meta-item']) {
      const base = families.find(family => family.action.kind === kind)!.action;
      for (const cost of [null, true, '17', undefined]) rejects({ ...base, cost }, 'EXPECTED_NUMBER', 'cost');
      for (const cost of [-1, 2147483648, NaN, Infinity, 0.5]) rejects({ ...base, cost }, 'INVALID_ACTION_ARGUMENT', 'cost');
    }
    for (const amount of ['17', null, false, undefined]) rejects({ kind: 'adjust-credits', amount }, 'EXPECTED_NUMBER', 'amount');
    for (const amount of [Number.MAX_SAFE_INTEGER + 1, -Number.MAX_SAFE_INTEGER - 1, NaN, Infinity, 0.5]) {
      rejects({ kind: 'adjust-credits', amount }, 'INVALID_ACTION_ARGUMENT', 'amount');
    }
    for (const subType of [null, '0']) rejects({ ...families[3].action, subType }, 'EXPECTED_NUMBER', 'subType');
    for (const subType of [-32769, 32768, 0.5]) rejects({ ...families[3].action, subType }, 'INVALID_ACTION_ARGUMENT', 'subType');
    for (const [field, base] of [['equipment', families[2].action], ['metaType', families[3].action]] as const) {
      for (const value of [null, 0]) rejects({ ...base, [field]: value }, 'EXPECTED_STRING', field);
      for (const value of ['', 'constructor', '__proto__', 'os.exit()', 'unknown']) rejects({ ...base, [field]: value }, 'INVALID_ACTION_ARGUMENT', field);
    }
    for (const family of families) rejects({ ...family.action, expression: 'os.exit()' }, 'UNSUPPORTED_PROPERTY', 'expression');
    assert.throws(() => createDialogueActionHook({ kind: 'grant-equipment', equipment: 'constructor', cost: 0 } as unknown as DialogueAction), /INVALID_EQUIPMENT/);
    assert.throws(() => createDialogueActionHook({ kind: 'adjust-credits', amount: '17' } as unknown as DialogueAction), /INVALID_CREDIT_AMOUNT/);
  });

  it('refuses tampered attachments and incomplete or fabricated native outcomes', () => {
    for (const family of families) {
      const data = input(family.action, family.codes);
      for (const codes of [family.codes.slice(1), [...family.codes, -999]]) {
        const wrong = { ...data, nodes: data.nodes.map(node => node.action ? { ...node, reactions: codes.map(code => ({ code, target: 'done' })) } : node) };
        assert.ok(compileDialogue(wrong).diagnostics.some(d => d.code === 'INCOMPLETE_ACTION_RESULTS'));
      }
      const script = new ScriptDefinition({ name: 'tampered' });
      const hook = family.hook();
      hook.body.push('injected()');
      script.root = new DialogNode('root', 'Action').setHook(hook);
      for (const code of family.codes) script.root.addReaction(code, new DialogNode('done' + Math.abs(code), 'Done'));
      assert.equal(dialogueFromScript(script).ir, null);
    }
    assert.equal(createPricedHook('spawnCrew', 0, 'price').action, undefined);
    assert.equal(createPricedHook('giveLaserWeapon', 0, 'price').action, undefined);
  });

  it('keeps costs and enum/subtype values on independent shared-function attachments, rejecting variable and forged bindings', () => {
    for (const family of families.slice(1)) {
      const generator = createGenerator();
      generator.state.rootVar = generator.makeNode('Root');
      for (const cost of [11, 77]) {
        const fields = { ...family.fields, PRICE: String(cost), COST: String(cost) };
        const id = generator.processActionBlock({ type: family.block, getFieldValue: (key: string) => Reflect.get(fields, key),
          getInputTargetBlock: () => null, getNextBlock: () => null }, generator.state.rootVar);
        generator.getNode(generator.state.rootVar).choices.push({ label: String(cost), targetVarName: id });
      }
      const result = dialogueFromGenerator(generator.state, 'two-costs');
      assert.deepEqual(result.diagnostics, []);
      assert.deepEqual(result.ir!.nodes.flatMap(node => node.action ? [node.action] : []), [
        { ...family.action, cost: 11 }, { ...family.action, cost: 77 },
      ]);
      assert.equal(generator.state.hooks.size, 1);
      const action = generator.state.nodes.find(node => node.action)!;
      const argumentsBefore = [...action.hookArguments];
      action.hookArguments = action.hookArguments.map(() => '999');
      assert.equal(dialogueFromGenerator(generator.state, 'tampered').ir, null);
      action.hookArguments = argumentsBefore;
      generator.state.hooks.get(action.hook).parameterNames = ['forged'];
      assert.equal(dialogueFromGenerator(generator.state, 'renamed').ir, null);
    }
    for (const family of families.slice(1, 3)) {
      const generator = createGenerator();
      generator.state.rootVar = generator.processActionBlock({ type: family.block,
        getFieldValue: (key: string) => Reflect.get(family.fields, key),
        getInputTargetBlock: (key: string) => key === 'PRICE_VAR' ? { type: 'npc_var_ref', getFieldValue: () => 'price' } : null,
        getNextBlock: () => null }, null);
      assert.equal(generator.state.nodes.some(node => node.action), false);
      assert.equal(dialogueFromGenerator(generator.state, 'dynamic-price').ir, null);
    }
  });

  it('strictly checks new public discriminants, closed catalogs and price/quantity distinctions', function () {
    this.timeout(30000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-priced-types-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    try {
      const path = join(scratch, 'priced.mts');
      writeFileSync(path, `import {Hooks, type DialogueAction, type NativeEquipmentKind, type NativeMetaItemType}
        from ${JSON.stringify(join(root, 'src/index.js'))};
        const crew: DialogueAction = {kind:'spawn-crew',cost:50};
        const equipment: DialogueAction = {kind:'grant-equipment',equipment:'laser',cost:10};
        const meta: DialogueAction = {kind:'grant-meta-item',metaType:'HELMET',subType:-1,cost:0};
        const credits: DialogueAction = {kind:'adjust-credits',amount:-20};
        const key: NativeEquipmentKind = 'torch';
        const enumKey: NativeMetaItemType = 'LOG_BOOK';
        Hooks.adjustCredits(20);
        // @ts-expect-error cost is not a free-grant count
        const count: DialogueAction = {kind:'grant-equipment',equipment:'laser',count:10};
        // @ts-expect-error executable expressions are not literal costs
        const expression: DialogueAction = {kind:'spawn-crew',cost:'price'};
        // @ts-expect-error catalog discriminant is closed
        const unknown: NativeEquipmentKind = 'unknown';
        // @ts-expect-error enum discriminant is closed
        const invented: NativeMetaItemType = 'constructor';
        // @ts-expect-error amount is numeric, not an executable expression
        Hooks.adjustCredits('price');
      `);
      const result = spawnSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict',
        '--skipLibCheck', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', path],
        { env: { ...process.env, NODE_V8_COVERAGE: '' }, encoding: 'utf8', timeout: 20000 });
      assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });

  it('uses native factories for all priced methods, enum/subtype bindings and wrong-source-outcome controls', function () {
    this.timeout(120000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-priced-factories-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/junit-4.10.jar';
    const cases: { action: DialogueAction; method: string; expected: string[] }[] = [
      { action: { kind: 'spawn-crew', cost: 37 }, method: 'spawnCrew', expected: ['37'] },
      { action: { kind: 'grant-meta-item', metaType: 'HELMET', subType: -1, cost: 43 }, method: 'giveMetaItem',
        expected: ['luajava.bindClass("org.schema.game.common.data.element.meta.MetaObjectManager$MetaObjectType").HELMET', '-1', '43'] },
      ...Object.entries(ITEM_METHODS).map(([equipment, method]) => ({
        action: decodeDialogueAction({ kind: 'grant-equipment', equipment, cost: 31 }, 512).action!, method, expected: ['31'],
      })),
    ];
    try {
      const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        join(root, 'test/contracts/java/NativeHookFixture.java'), join(root, 'test/runtime/java/WorldResultRoutingFixture.java')],
        { encoding: 'utf8', timeout: 20000 });
      assert.equal(compiled.error, undefined); assert.equal(compiled.status, 0, compiled.stderr);
      for (const { action, method, expected } of cases) {
        const original = compileDialogue(input(action, [0, -1, -2])).lua!;
        // Only the effect is doubled: installed enum, bindings, graph, descriptors
        // and transitions are real. This does not certify world creation/delivery.
        const source = original.replace(new RegExp('return dialogObject:' + method + '\\((.*?)\\);'),
          `return ({${method}=function(self, ...) local args={...}; assert(#args == ${expected.length}); `
          + expected.map((value, index) => `assert(args[${index + 1}] == ${value}, "wrong priced payload");`).join(' ')
          + ` probe_calls=probe_calls+1; return probe_result end}):${method}($1);`);
        assert.notEqual(source, original);
        const mutant = source.replace(/^.*:addReaction\(hook_instance_1, -2,.*\n/m, '');
        assert.notEqual(mutant, source);
        const path = join(scratch, 'priced.lua');
        for (const broken of [false, true]) {
          writeFileSync(path, broken ? mutant : source);
          const result = spawnSync('java', ['-cp', scratch + ':' + installed, 'WorldResultRoutingFixture', path, method],
            { cwd: scratch, encoding: 'utf8', timeout: 15000 });
          assert.equal(result.error, undefined); assert.equal(result.status, broken ? 1 : 0, result.stderr);
          assert.equal(result.stdout.includes('WORLD_RESULT_ROUTING_FIXTURE_COMPLETE'), !broken);
          if (broken) assert.match(result.stderr, /FSMException:[\s\S]*DIALOG_HOOK[\s\S]*not found/);
        }
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });

  it('executes core credit lowering on actual native long balances and detects a wrong signed amount', function () {
    this.timeout(60000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-core-credits-native-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/hsqldb.jar:/srv/StarMade/lib/junit-4.10.jar';
    try {
      const sources = ['test/contracts/java/NativeHookFixture.java', 'test/runtime/java/NativeEconomyFixture.java',
        'test/runtime/java/NativePlayerSaveFixture.java', 'test/runtime/java/GeneratedLuaTextFixture.java'];
      const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        ...sources.map(source => join(root, source))], { encoding: 'utf8', timeout: 20000 });
      assert.equal(compiled.error, undefined); assert.equal(compiled.status, 0, compiled.stderr);
      const original = compileDialogue(input({ kind: 'adjust-credits', amount: -17 }, [0, -1])).lua!;
      const assertions = `
native:getEntity():setCredits(2147483700)
nativeOther:getEntity():setCredits(900)
local bindings=luajava.newInstance("javax.script.SimpleBindings")
for name,value in pairs(_G) do if type(value)=="function" then bindings:put(name,value) end end
local graph=create(native, bindings)
assert(graph:getMainState() ~= nil)
local Transition=luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local action=graph:getFromState():getStateData():getOutput(Transition.NEXT,0):getStateData():getOutput(Transition.NEXT,0)
assert(action:getMessage()[1]=="Action", "wrong native root")
local fixture=luajava.bindClass("GeneratedLuaTextFixture")
fixture:enterAndAssert(action,native,0)
assert(native:getEntity():getCredits()==2147483683, "core amount changed")
assert(nativeOther:getEntity():getCredits()==900, "other player was charged")
native:getEntity():setCredits(16)
fixture:enterAndAssert(action,native,-1)
assert(native:getEntity():getCredits()==16, "overdraft changed balance")
assert(giveCreditsHook_n17({getEntity=function() return nil end})==-1)
native:getEntity():setCredits(9007199254740992)
local ok,err=pcall(giveCreditsHook_n17,native)
assert(not ok and tostring(err):find("CREDIT_BALANCE_RANGE",1,true))
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
      const path = join(scratch, 'credits.lua');
      const mutant = original.replace('local _creditDelta = -17', 'local _creditDelta = 17');
      assert.notEqual(mutant, original);
      for (const broken of [false, true]) {
        writeFileSync(path, (broken ? mutant : original) + assertions);
        const result = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path],
          { cwd: scratch, encoding: 'utf8', timeout: 30000 });
        assert.equal(result.error, undefined); assert.equal(result.status, broken ? 1 : 0, result.stderr);
        assert.equal(result.stdout.includes('NATIVE_ECONOMY_FIXTURE_COMPLETE'), !broken);
        if (broken) assert.match(result.stderr, /core amount changed/);
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
