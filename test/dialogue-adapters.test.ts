import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DialogNode, ScriptDefinition, Hooks, HsqlState, compileDialogue, validateDialogue, type DialogueIR, type DialogueAction } from '../src/index.js';
import { dialogueFromScript, dialogueFromGenerator } from '../src/core/DialogueAdapters.js';
import { dialogueActionContract, createDialogueActionHook } from '../src/core/DialogueActions.js';
import { createState } from "../ui/src/generator/state.js";

import { createGenerator } from "../ui/src/generator/core.js";
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace, validateAndCompileWorkspace } from '../ui/src/compileWorkspace.js';
import { dialogueFromVisualAuthoring } from '../src/core/DialogueAuthoringContext.js';
import { LuaEmitter } from '../src/index.js';
import { DIALOGUE_REGISTRY, dialogueRegistryBindings, dialogueRequiredCapabilities } from '../src/core/DialogueRegistry.js';
import { currentBlockContracts } from '../runtime/compatibility/current-block-contracts.mjs';
import { nativeLoweringFixtures } from './dialogue-ir.test.js';
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }

describe('Integrated semantic ownership', () => {
  it('keeps document declaration owners separate from stable semantic nodes', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      const root = workspace.newBlock('npc_greeting');
      root.setFieldValue('maps', 'PROJECT_ID'); root.setFieldValue('main', 'MODULE_ID');
      const variable = workspace.newBlock('npc_lua_var'); variable.setFieldValue('fallback', 'NAME');
      variable.setFieldValue('text', 'MODE'); variable.setFieldValue('é\nsecond', 'VALUE');
      const table = workspace.newBlock('npc_sqlite_table'); table.setFieldValue('visits', 'TABLE');
      table.setFieldValue('player VARCHAR(255) PRIMARY KEY, value DOUBLE', 'COLS');
      const result = compileWorkspace(workspace, 'declarations');
      const vars = result.declarationSourceMap.filter(span => span.property.startsWith('variables.'));
      assert.equal(vars.length, 3); assert.ok(vars.every(span => span.nodeId === null && span.blockId === variable.id));
      const schema = result.declarationSourceMap.filter(span => span.property.startsWith('persistence.tables.'));
      assert.equal(schema.length, 2); assert.ok(schema.every(span => span.nodeId === null && span.blockId === table.id));
      assert.ok(result.declarationSourceMap.some(span => span.property === 'persistence.scope.projectId' && span.blockId === root.id));
      assert.ok(result.sourceMap.every(span => span.nodeId !== null && span.blockId !== variable.id && span.blockId !== table.id));
      const before = result.lua; const reloaded = compileWorkspace(workspace, 'declarations');
      assert.equal(reloaded.lua, before); assert.deepEqual(reloaded.declarationSourceMap, result.declarationSourceMap);
    } finally { workspace.dispose(); }
  });

  it('includes wall-clock dependencies for real time-sensitive paths, not every persistence action', () => {
    const fixtures = nativeLoweringFixtures();
    assert.deepEqual(dialogueRequiredCapabilities(fixtures.journaled).capabilities, ['native.wall-clock.read', 'persistence.daily-reward']);
    assert.deepEqual(dialogueRequiredCapabilities(fixtures.mutation).capabilities, ['persistence.memory-set']);
    const input = fixtures.journaled;
    const stock = (cooldownId: string) => ({ ...input, persistence: { ...input.persistence!, features: ['stock', 'stock-purchases', 'cooldowns'] as const },
      nodes: input.nodes.map(node => node.action ? { ...node, action: { kind: 'stock-purchase' as const, shopId: 'shop',
        typeId: 424, count: 1, price: 5, cooldownId, cooldownMs: cooldownId === '' ? 0 : 1000 } } : node) });
    assert.deepEqual(dialogueRequiredCapabilities(stock('')).capabilities, ['persistence.stock-purchase']);
    assert.deepEqual(dialogueRequiredCapabilities(stock('once')).capabilities, ['native.wall-clock.read', 'persistence.stock-purchase']);
  });

  it('shares immutable registry descriptors and checks block correspondence without treating it as native certification', () => {
    const ids = new Set(currentBlockContracts.map(contract => contract.id));
    for (const binding of dialogueRegistryBindings()) assert.ok(ids.has(binding.block), JSON.stringify(binding));
    assert.equal(Object.isFrozen(DIALOGUE_REGISTRY), true);
    assert.deepEqual(DIALOGUE_REGISTRY.actions.dismiss.signature, {});
    assert.deepEqual(DIALOGUE_REGISTRY.actions.dismiss.results, [0, -1]);
    assert.equal(DIALOGUE_REGISTRY.actions.dismiss.capability, 'native.crew.dismiss');
    assert.equal(DIALOGUE_REGISTRY.actions['quest-offer-status'].effect, 'none');
    const input = dialogueFromScript(gravityScript()).ir!;
    assert.deepEqual(dialogueRequiredCapabilities(input), { capabilities: ['native.gravity'], diagnostics: [] });
    assert.deepEqual(dialogueRequiredCapabilities({ ...input, nodes: input.nodes.map(node => node.action ? { ...node, reactions: [] } : node) }).capabilities, []);
    assert.deepEqual(dialogueRegistryBindings(), dialogueRegistryBindings());
  });

  it('preserves stable visual identities and exact choice provenance across an unrelated insertion', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      const root = workspace.newBlock('npc_greeting'), choice = workspace.newBlock('npc_choice'), menu = workspace.newBlock('npc_say_menu');
      const inner = workspace.newBlock('npc_choice'), speech = workspace.newBlock('npc_say');
      root.getInput('CHOICES')!.connection!.connect(choice.previousConnection!);
      choice.getInput('ACTIONS')!.connection!.connect(menu.previousConnection!);
      menu.getInput('CHOICES')!.connection!.connect(inner.previousConnection!);
      inner.getInput('ACTIONS')!.connection!.connect(speech.previousConnection!);
      const compile = () => dialogueFromVisualAuthoring(compileWorkspace(workspace, 'stable').state, 'stable');
      const before = compile(); assert.deepEqual(before.diagnostics, []);
      const ids = before.ir!.nodes.map(node => node.id); const snapshot = JSON.stringify(before.ir);
      const compiled = compileDialogue(before.ir!, before.context); assert.deepEqual(compiled.diagnostics, []);
      assert.ok(compiled.sourceMap.some(span => span.blockId === inner.id && span.property === 'choices.0.target'));
      const extra = workspace.newBlock('npc_choice'), message = workspace.newBlock('npc_say');
      choice.nextConnection!.connect(extra.previousConnection!); extra.getInput('ACTIONS')!.connection!.connect(message.previousConnection!);
      const after = compile(); assert.deepEqual(after.diagnostics, []);
      for (const id of ids) assert.ok(after.ir!.nodes.some(node => node.id === id));
      assert.deepEqual(compile(), after); assert.equal(JSON.stringify(before.ir), snapshot);
      const invalid = { ...before.ir!, nodes: before.ir!.nodes.map(node => node.id === before.ir!.root
        ? { ...node, marking: 'same' } : { ...node, marking: 'same' }) };
      const rejected = compileDialogue(invalid, before.context);
      assert.equal(rejected.lua, null); assert.deepEqual(rejected.sourceMap, []);
      assert.ok(rejected.diagnostics.some(d => d.code === 'DUPLICATE_MARKING' && d.nodeId !== null && d.blockId && d.property === 'marking'));
    } finally { workspace.dispose(); }
  });

  it('ignores detached SQL destinations while retaining owned declaration failures', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      workspace.newBlock('npc_greeting');
      const before = compileWorkspace(workspace, 'draft');
      const reader = workspace.newBlock('npc_sqlite_get'); reader.setFieldValue('invalid name', 'VAR');
      const after = compileWorkspace(workspace, 'draft');
      assert.equal(after.lua, before.lua); assert.equal(after.state.runtimeVariables.size, 0);
      assert.deepEqual(dialogueFromGenerator(after.state, 'draft').diagnostics, []);
      const variable = workspace.newBlock('npc_lua_var'); variable.setFieldValue('observed', 'NAME');
      variable.setFieldValue('number', 'MODE'); variable.setFieldValue('17', 'VALUE');
      reader.setFieldValue('observed', 'VAR'); assert.ok(compileWorkspace(workspace, 'draft').lua);
      const first = workspace.newBlock('npc_sqlite_table'), second = workspace.newBlock('npc_sqlite_table');
      first.setFieldValue('visits', 'TABLE'); second.setFieldValue('visits', 'TABLE');
      const rejected = validateAndCompileWorkspace(workspace, 'tables');
      assert.equal(rejected.lua, null); assert.equal(rejected.state, null);
      assert.ok(rejected.diagnostics.some(d => d.code === 'DUPLICATE_PERSISTENCE_TABLE' && d.blockId === second.id && d.property === 'persistence.tables'));
    } finally { workspace.dispose(); }
  });

  it('types builder dismissal and rejects altered declared bodies at the shared native boundary', () => {
    const script = new ScriptDefinition({ name: 'declared' });
    script.root = new DialogNode('root', 'Dismiss', 0).setHook(Hooks.unhire());
    script.root.addReaction(0, new DialogNode('done', 'Done', 0)).addReaction(-1, new DialogNode('refused', 'No', 0));
    assert.deepEqual(dialogueFromScript(script).diagnostics, []); assert.ok(LuaEmitter.emit(script));
    script.root.hook!.body.push('externalEffect()');
    assert.equal(dialogueFromScript(script).ir, null);
    assert.throws(() => LuaEmitter.emit(script), /INVALID_DECLARED_ENTRY_SEMANTICS/);
    const generator = createGenerator(); generator.state.rootVar = generator.processActionBlock({ type: 'npc_unhire',
      getFieldValue: () => undefined, getInputTargetBlock: () => null, getNextBlock: () => null }, null);
    const hook = generator.state.hooks.values().next().value!; hook.body.push('externalEffect()');
    assert.equal(dialogueFromGenerator(generator.state, 'declared').ir, null);
    assert.throws(() => generator.emitLua('declared'), /INVALID_DECLARED_ENTRY_SEMANTICS/);
  });
});


function gravityScript(active = true) {
  const script = new ScriptDefinition({ name: 'gravity' });
  const action = new DialogNode('action', '...', 0).setHook(Hooks.giveGravity(active));
  const end = new DialogNode('end', 'Done', 0);
  action.addReaction(0, end).addReaction(1, end).addReaction(-1, end);
  script.root = action;
  return script;
}
function visualState() {
  const state = createState();
  state.rootVar = 'root';
  state.nodes = [{ varName: 'root', text: 'Root', ms: 0, hook: null, choices: [], reactions: [] }];
  return state;
}
function assertRefused(result: ReturnType<typeof dialogueFromScript>, property: string) {
  assert.equal(result.ir, null);
  assert.ok(result.diagnostics.some(d => d.property === property), 'expected diagnostic at ' + property);
}

describe('Shared authoring adapters', () => {
  it('lowers equivalent API and visual gravity graphs into the same canonical IR and Lua', () => {
    const script = new ScriptDefinition({ name: 'gravity' });
    const root = new DialogNode('root', 'Gravity?', 0);
    const action = new DialogNode('action', '...', 2000).setHook(Hooks.giveGravity(true));
    const ok = new DialogNode('ok', 'Ready', 2000);
    const fail = new DialogNode('fail', 'Refused', 2000);
    root.addChoice('Enable', action);
    action.addReaction(0, ok).addReaction(1, ok).addReaction(-1, fail);
    script.root = root;
    const state = createState();
    state.rootVar = 'root';
    state.hooks.set(action.hook!.funcName, { body: action.hook!.body, action: action.hook!.action });
    state.nodes = [root, action, ok, fail].map(node => ({ varName: node.varName, text: node.text, ms: node.displayMs,
      hook: node.hook?.funcName ?? null, hookArguments: [], disabled: false, comment: null,
      choices: node.choices.map(choice => ({ label: choice.label, targetVarName: choice.target.varName })),
      reactions: node.reactions.map(reaction => ({ code: reaction.code, target: reaction.target.varName })) }));
    const api = dialogueFromScript(script);
    const visual = dialogueFromGenerator(state, script.name);
    assert.deepEqual(visual, api);
    assert.equal(api.diagnostics.length, 0);
    const compiled = compileDialogue(api.ir!);
    assert.equal(compiled.diagnostics.length, 0);
    assert.equal(compiled.lua, compileDialogue(visual.ir!).lua);
    assert.match(compiled.lua!, /giveGravity\(true\)/);
    assert.match(compiled.lua!, /:addReaction\(hook_instance_1, -1,/);
    const actionSpans = compiled.sourceMap.filter(span => span.nodeId === 'action');
    assert.deepEqual(actionSpans.map(span => span.property).sort(), [
      'text', 'duration', 'action', 'reactions.0.code', 'reactions.0.target',
      'action.body.0',
      'reactions.1.code', 'reactions.1.target', 'reactions.2.code', 'reactions.2.target',
    ].sort());
    for (const span of actionSpans) {
      const expected = span.property === 'action.body.0' ? '  return dialogObject:giveGravity(true);' : 'entry_0';
      assert.ok(compiled.lua!.split('\n')[span.start.line - 1].includes(expected));
    }
    assert.deepEqual(dialogueActionContract('gravity').results, [0, 1, -1]);
    assert.equal(dialogueActionContract('gravity').completion, 'request-only');
    assert.equal(dialogueActionContract('gravity').resultMeanings[0], 'requested');
  });

  it('refuses unsupported API semantics without returning a partial project', () => {
    const script = new ScriptDefinition({ name: 'custom', preamble: ['userCode()'] });
    script.root = new DialogNode('root', 'Hi');
    const result = dialogueFromScript(script);
    assert.equal(result.ir, null);
    assert.ok(result.diagnostics.some(d => d.property === 'preamble'));
  });

  it('shares the actual Blockly gravity dispatch contract and preserves input state across compilation', () => {
    for (const active of [true, false]) {
      resetState();
      generationContext.state.rootVar = generationContext.processActionBlock({ type: 'npc_give_gravity', getFieldValue: () => String(active),
        getInputTargetBlock: () => null, getNextBlock: () => null }, null);
      const snapshot = JSON.stringify([...generationContext.state.hooks]);
      const visual = dialogueFromGenerator(generationContext.state, 'real-visual');
      assert.equal(visual.diagnostics.length, 0);
      const action = visual.ir!.nodes.find(node => node.action)!;
      assert.deepEqual(action.action, { kind: 'gravity', active });
      assert.match(compileDialogue(visual.ir!).lua!, new RegExp(`giveGravity\\(${active}\\)`));
      assert.equal(JSON.stringify([...generationContext.state.hooks]), snapshot);
      assert.deepEqual(dialogueFromGenerator(generationContext.state, 'real-visual'), visual);
    }
    const script = gravityScript(false);
    script.root!.setMarking('gravity/start');
    script.registerHook(script.root!.hook!);
    assert.match(compileDialogue(dialogueFromScript(script).ir!).lua!, /setEntryMarking\("gravity\/start"\)/);
    const cycle = new ScriptDefinition({ name: 'back' });
    cycle.root = new DialogNode('root', 'Back', 0);
    cycle.root.addChoice('Back', cycle.root);
    assert.equal(dialogueFromScript(cycle).diagnostics.length, 0);
  });

  it('refuses missing, opaque, tampered, unsupported and conflicting API hooks', () => {
    assertRefused(dialogueFromScript(new ScriptDefinition({ name: 'empty' })), 'root');
    const db = new ScriptDefinition({ name: 'db', db: new HsqlState({ projectId: 'test', moduleId: 'main' }), description: 'Custom' });
    db.root = new DialogNode('root', 'Root');
    assert.equal(dialogueFromScript(db).diagnostics.some(diagnostic => diagnostic.property === 'db'), false);
    assertRefused(dialogueFromScript(db), 'description');
    for (const mutate of [
      (script: ScriptDefinition) => { delete script.root!.hook!.action; },
      (script: ScriptDefinition) => { script.root!.hook!.opaque = true; },
      (script: ScriptDefinition) => { script.root!.hook!.unsupportedNative = 'blocked'; },
      (script: ScriptDefinition) => { script.root!.hook!.funcName = 'create'; },
      (script: ScriptDefinition) => { script.root!.hook!.body.push('extra()'); },
      (script: ScriptDefinition) => { script.root!.hook!.params = ['1']; },
      (script: ScriptDefinition) => { script.root!.hook!.parameterNames = ['x']; },
      (script: ScriptDefinition) => { script.root!.hook!.parameterNames = ['x']; script.root!.hook!.params = ['1']; },
    ]) {
      const script = gravityScript(); mutate(script);
      assertRefused(dialogueFromScript(script), 'hook');
    }
    const malformed = gravityScript();
    malformed.root!.hook!.action = { kind: 'gravity', active: 'true' } as unknown as DialogueAction;
    assertRefused(dialogueFromScript(malformed), 'hook.action');
    const unrelated = gravityScript();
    unrelated.registerHook(Hooks.giveGravity(false));
    assertRefused(dialogueFromScript(unrelated), 'hooks.giveGravityHook_off');
    const conflicting = gravityScript();
    const off = Hooks.giveGravity(false); off.funcName = conflicting.root!.hook!.funcName;
    conflicting.registerHook(off);
    assertRefused(dialogueFromScript(conflicting), 'hooks.giveGravityHook_on');
    const multiple = gravityScript();
    const other = new DialogNode('other', 'Other').setHook(off);
    other.addReaction(0, multiple.root!.reactions[0].target).addReaction(1, multiple.root!.reactions[0].target).addReaction(-1, multiple.root!.reactions[0].target);
    multiple.root!.addChoice('Other', other);
    assertRefused(dialogueFromScript(multiple), 'hook.definition');
    const invalidRef = new ScriptDefinition({ name: 'invalid-reference' });
    invalidRef.root = { varName: 'fake' } as DialogNode;
    assertRefused(dialogueFromScript(invalidRef), 'nodes');
    const noHook = gravityScript(); noHook.root!.hook = null;
    assertRefused(dialogueFromScript(noHook), 'reactions');
  });

  it('rejects all unmodelled visual context and metadata without mutating the source', () => {
    for (const [mutate, property] of [
      [(state: ReturnType<typeof createState>) => state.dbTables.set('x', {}), 'persistence'],
      [(state: ReturnType<typeof createState>) => state.luaVars.push({ name: 'x' }), 'luaVars'],
      [(state: ReturnType<typeof createState>) => state.runtimeVariables.add('x'), 'runtimeVariables'],
      [(state: ReturnType<typeof createState>) => { state.usesQuestEffects = true; }, 'persistence'],
      [(state: ReturnType<typeof createState>) => { Object.assign(state, { futureFeature: true }); }, 'futureFeature'],
      [(state: ReturnType<typeof createState>) => { Object.assign(state, { usesFutureFeature: false }); }, 'usesFutureFeature'],
      [(state: ReturnType<typeof createState>) => { state.nodes[0].disabled = true; }, 'disabled'],
      [(state: ReturnType<typeof createState>) => { state.nodes[0].comment = 'Retain me'; }, 'comment'],
      [(state: ReturnType<typeof createState>) => { state.nodes[0].liveTemplate = 'Live'; }, 'liveTemplate'],
      [(state: ReturnType<typeof createState>) => { state.nodes[0].hookArguments = ['1']; }, 'hookArguments'],
      [(state: ReturnType<typeof createState>) => { state.nodes[0].reactions = [{ code: 0, target: 'root' }]; }, 'reactions'],
      [(state: ReturnType<typeof createState>) => { state.nodes[0].choices = [{ label: 'Back', targetVarName: 'root', disabled: true }]; }, 'choices.disabled'],
      [(state: ReturnType<typeof createState>) => { state.nodes[0].choices = [{ label: 'Back', targetVarName: 'root', future: 1 }]; }, 'choices.future'],
    ] as const) {
      const state = visualState(); mutate(state);
      const snapshot = JSON.stringify(state.nodes);
      assertRefused(dialogueFromGenerator(state, 'visual'), property);
      assert.equal(JSON.stringify(state.nodes), snapshot);
    }
    const unused = visualState(); unused.hooks.set('unused', ['return 0']);
    assertRefused(dialogueFromGenerator(unused, 'visual'), 'hooks.unused');
    for (const definition of [undefined, ['return 0'], { body: ['return 0'] }]) {
      const state = visualState(); state.nodes[0].hook = 'effect';
      if (definition) state.hooks.set('effect', definition);
      assertRefused(dialogueFromGenerator(state, 'visual'), 'hook');
    }
    for (const [metadata, property] of [[{ disabled: true }, 'hook.metadata'], [{ comment: 'Keep me' }, 'hook.metadata'], [{ opaque: true }, 'hook.opaque']] as const) {
      const state = visualState(); state.nodes[0].hook = 'effect';
      const hook = Hooks.giveGravity(true);
      state.hooks.set('effect', { body: hook.body, action: hook.action, ...metadata });
      assertRefused(dialogueFromGenerator(state, 'visual'), property);
    }
    const formalNames = visualState(); formalNames.nodes[0].hook = 'effect';
    formalNames.hooks.set('effect', { ...Hooks.giveGravity(true), parameterNames: ['x'] });
    assertRefused(dialogueFromGenerator(formalNames, 'visual'), 'hook');
  });

  it('requires complete native outcomes and forbids fabricated results, reaction cycles and duplicate markings', () => {
    const ir = dialogueFromScript(gravityScript()).ir!;
    const action = ir.nodes.find(node => node.action)!;
    const replace = (patch: object): DialogueIR => ({ ...ir, nodes: ir.nodes.map(node => node.id === action.id ? { ...node, ...patch } : node) });
    for (const [patch, code, property] of [
      [{ action: { kind: 'future', active: true } }, 'UNSUPPORTED_ACTION', 'action.kind'],
      [{ action: { kind: 'gravity', active: 1 } }, 'INVALID_ACTION_ARGUMENT', 'action.active'],
      [{ action: { kind: 'gravity', active: true, cost: 1 } }, 'UNSUPPORTED_PROPERTY', 'action.cost'],
      [{ reactions: [] }, 'INCOMPLETE_ACTION_RESULTS', 'reactions'],
      [{ reactions: undefined }, 'INCOMPLETE_ACTION_RESULTS', 'reactions'],
      [{ reactions: [...action.reactions!, { code: 2, target: 'end' }] }, 'INCOMPLETE_ACTION_RESULTS', 'reactions'],
      [{ reactions: [...action.reactions!, action.reactions![0]] }, 'DUPLICATE_REACTION_CODE', 'reactions.3.code'],
      [{ reactions: action.reactions!.map(reaction => ({ ...reaction, target: 'action' })) }, 'UNQUALIFIED_REACTION_CYCLE', 'reactions'],
      [{ reactions: [{ code: 0, target: 'missing' }, ...action.reactions!.slice(1)] }, 'UNKNOWN_TARGET', 'reactions.0.target'],
      [{ reactions: [{ code: 0, target: 'end', extra: true }, ...action.reactions!.slice(1)] }, 'UNSUPPORTED_PROPERTY', 'reactions.0.extra'],
      [{ action: undefined }, 'REACTIONS_WITHOUT_ACTION', 'reactions'],
      [{ marking: 1 }, 'INVALID_MARKING', 'marking'],
    ] as const) {
      const result = compileDialogue(replace(patch));
      assert.equal(result.lua, null);
      assert.ok(result.diagnostics.some(d => d.code === code && d.property === property), code);
    }
    assert.ok(validateDialogue({ ...ir, nodes: ir.nodes.map(node => ({ ...node, marking: 'duplicate' })) }).some(d => d.code === 'DUPLICATE_MARKING' && d.property === 'marking' && d.nodeId !== null));
    assert.throws(() => dialogueActionContract('future' as 'gravity'), /Unsupported dialogue action/);
    assert.throws(() => createDialogueActionHook({ kind: 'gravity', active: 'false' } as unknown as Parameters<typeof createDialogueActionHook>[0]), /boolean/);
    assert.throws(() => Object.assign(dialogueActionContract('gravity'), { resultType: 'boolean' }), TypeError);
    assert.throws(() => (dialogueActionContract('gravity').results as number[]).push(2), TypeError);
  });

  it('executes canonical graphs on installed LuaJ/native factories and detects a removed failure edge', function () {
    this.timeout(60000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-shared-ir-native-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/junit-4.10.jar';
    const classpath = scratch + ':' + installed;
    try {
      const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        join(root, 'test/contracts/java/NativeHookFixture.java'), join(root, 'test/runtime/java/WorldResultRoutingFixture.java')], { encoding: 'utf8', timeout: 30000 });
      assert.equal(compiled.error, undefined);
      assert.equal(compiled.status, 0, compiled.stderr);
      for (const active of [true, false]) {
        const api = dialogueFromScript(gravityScript(active));
        resetState();
        generationContext.state.rootVar = generationContext.processActionBlock({ type: 'npc_give_gravity', getFieldValue: () => String(active),
          getInputTargetBlock: () => null, getNextBlock: () => null }, null);
        const visual = dialogueFromGenerator(generationContext.state, 'gravity');
        for (const input of [api, visual]) {
          assert.deepEqual(input.diagnostics, []);
          const original = compileDialogue(input.ir!).lua!;
          // Game gravity effects are STUBBED; the LuaJ hook/factory/transition is native.
          const source = original.replace(`return dialogObject:giveGravity(${active});`,
            `return ({giveGravity=function(self, enabled) assert(enabled == ${active}); probe_calls = probe_calls + 1; return probe_result end}):giveGravity(${active});`);
          assert.notEqual(source, original, 'the game-effect double must replace the native call');
          for (const mutant of [false, true]) {
            const path = join(scratch, 'graph.lua');
            const mutated = source.replace(/^.*:addReaction\(hook_instance_1, -1,.*\n/m, '');
            assert.notEqual(mutated, source, 'the semantic mutant must actually remove the failure edge');
            writeFileSync(path, mutant ? mutated : source);
            const result = spawnSync('java', ['-cp', classpath, 'WorldResultRoutingFixture', path, 'giveGravity'], { encoding: 'utf8', timeout: 15000 });
            assert.equal(result.error, undefined);
            assert.equal(result.status, mutant ? 1 : 0, result.stderr);
            if (mutant) assert.match(result.stderr, /FSMException:[\s\S]*DIALOG_HOOK[\s\S]*not found/);
            else assert.match(result.stdout, /WORLD_RESULT_ROUTING_FIXTURE_COMPLETE/);
          }
        }
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });

  it('strictly type-checks all documented shared-compiler examples against the actual public source', function () {
    this.timeout(30000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-shared-ir-types-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    try {
      const section = readFileSync(join(root, 'docs/API.md'), 'utf8').split('## Shared navigation IR — development branch')[1].split('## DialogBuilder')[0];
      const examples = [...section.matchAll(/^```ts\n([\s\S]*?)^```/gm)].map(match => match[1]);
      assert.equal(examples.length, 9);
      const paths: string[] = [];
      for (const [index, example] of examples.entries()) {
        const path = join(scratch, 'example-' + index + '.mts');
        writeFileSync(path, example.replaceAll("'starmade-npccreator'", JSON.stringify(join(root, 'src/index.js'))));
        paths.push(path);
      }
      // Separate .mts modules retain every snippet's independent scope while
      // one compiler invocation shares type-library parsing and resolution.
      const result = spawnSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict',
        '--skipLibCheck', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', ...paths],
        { env: { ...process.env, NODE_V8_COVERAGE: '' }, encoding: 'utf8', timeout: 15000 });
      assert.equal(result.error, undefined);
      assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
