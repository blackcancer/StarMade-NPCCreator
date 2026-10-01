import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { dialogueFromGenerator, dialogueFromScript, compileDialogue, DialogNode, ScriptDefinition, type DialogueCondition } from '../src/index.js';
import { createDialogueConditionAuthoringHook, readDialogueConditionAuthoringHook, DIALOGUE_CONDITION_AUTHORING_MARKER,
  assertDialogueConditionResults, type DialogueConditionOrigin } from '../src/core/DialogueConditionAuthoring.js';
import { readTypedCondition, typedConditionBlock } from '../ui/src/generator/typedConditions.js';
import { createGenerator } from '../ui/src/generator/core.js';

function adapter(type: string, fields: Record<string, unknown> = {}, inputs: Record<string, unknown> = {}) {
  return { type, id: 'block-fixture', getFieldValue: (name: string) => fields[name],
    getInputTargetBlock: (name: string) => inputs[name] ?? null, getNextBlock: () => null };
}
function mounted(workspace: Blockly.Workspace, action: unknown) {
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
    TEXT: 'Root', PROJECT_ID: 'conditions', MODULE_ID: 'main',
  }, inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Check' }, inputs: { ACTIONS: { block: action } } } } } }] } }, workspace);
}

describe('Typed Blockly condition migration', () => {
  it('runs fresh and reloaded visual predicates against native long credits and constructs their actual native graphs', function () {
    this.timeout(60000);
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace(), scratch = mkdtempSync(join(tmpdir(), 'npcc-visual-predicate-'));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
    const root = fileURLToPath(new URL('..', import.meta.url));
    try {
      const compilation = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        join(root, 'test/contracts/java/NativeHookFixture.java'), join(root, 'test/runtime/java/NativePlayerSaveFixture.java'),
        join(root, 'test/runtime/java/NativeEconomyFixture.java')], { encoding: 'utf8', timeout: 30000 });
      assert.equal(compilation.error, undefined); assert.equal(compilation.status, 0, compilation.stderr);
      mounted(workspace, { type: 'npc_check_credits', fields: { AMOUNT: 2147483648 } });
      const original = compileWorkspace(workspace, 'native-visual');
      workspace.clear(); Blockly.serialization.workspaces.load(parseLuaToBlocklyState(original.lua), workspace);
      const restored = compileWorkspace(workspace, 'native-visual');
      for (const generated of [original, restored]) {
        const hook = generated.state.nodes.find(node => node.condition).hook;
        const path = join(scratch, 'condition.lua');
        writeFileSync(path, generated.lua + `
          local graph=create(native, luajava.newInstance("javax.script.SimpleBindings"))
          assert(graph:getMainState() ~= nil)
          native:getEntity():setCredits(2147483648)
          nativeOther:getEntity():setCredits(2147483647)
          assert(${hook}(native)==0 and ${hook}(nativeOther)==-1)
          native:getEntity():setCredits(2147483647)
          assert(${hook}(native)==-1)
          native:getEntity():setCredits(9007199254740992)
          local ok,err=pcall(${hook},native)
          assert(not ok and tostring(err):find("CONDITION_CREDITS_REQUIRED",1,true))
          ok,err=pcall(${hook},{getEntity=function() return nil end})
          assert(not ok and tostring(err):find("CONDITION_PLAYER_UNAVAILABLE",1,true))
          return "ECONOMY_ASSERTIONS_COMPLETE"
        `);
        const result = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path],
          { cwd: scratch, encoding: 'utf8', timeout: 15000 });
        assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
      }
    } finally { workspace.dispose(); rmSync(scratch, { recursive: true, force: true }); }
  });

  it('requires both native outcomes for typed exports and imports without changing explicit legacy profiles', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      assert.throws(() => assertDialogueConditionResults([0, -1, 1]), /INCOMPLETE_CONDITION_RESULTS/);
      for (const resultCodes of [[], [0], [-1], [-1, 0]]) {
        mounted(workspace, { type: 'npc_check_credits', fields: { AMOUNT: 100 }, extraState: { resultCodes },
          inputs: Object.fromEntries(resultCodes.map(code => [code === 0 ? 'THEN' : 'ELSE',
            { block: { type: 'npc_say', fields: { TEXT: String(code), MS: 0 } } }])) });
        if (resultCodes.length < 2) assert.throws(() => compileWorkspace(workspace, 'routes'), /INCOMPLETE_CONDITION_RESULTS/);
        else {
          const original = compileWorkspace(workspace, 'routes');
          assert.deepEqual(dialogueFromGenerator(original.state, 'routes').diagnostics, []);
          assert.deepEqual(parseLuaToBlocklyState(original.lua).npcImport.issues, []);
          const incomplete = original.lua.replace(/^.*:addReaction\([^\n]*, -1, [^\n]*\)\n/m, '');
          const unknown = original.lua.replace(/:addReaction\(([^\n]*), -1, /, ':addReaction($1, 1, ');
          for (const malformed of [incomplete, unknown]) {
            assert.throws(() => parseLuaToBlocklyState(malformed), /Invalid imported result guard/);
            assert.throws(() => parseLuaToBlocklyState(malformed.replace('"__npc_result_1", {}', '"typedCondition_entry1", {}')),
              /INCOMPLETE_CONDITION_RESULTS/);
          }
        }
        workspace.clear();
      }
      mounted(workspace, { type: 'npc_check_credits', fields: { AMOUNT: 100 },
        data: JSON.stringify({ conditionProfile: 'legacy-v1' }), extraState: { resultCodes: [0] },
        inputs: { THEN: { block: { type: 'npc_say', fields: { TEXT: 'Legacy', MS: 0 } } } } });
      assert.match(compileWorkspace(workspace, 'legacy').lua, /ps ~= nil/);
    } finally { workspace.dispose(); }
  });

  it('compiles actual Blockly branches to the same semantic IR and preserves both editable paths after import', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
        TEXT: 'Root', PROJECT_ID: 'conditions', MODULE_ID: 'main',
      }, inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Check' }, inputs: { ACTIONS: { block: {
        type: 'npc_check_credits', fields: { AMOUNT: 100 }, inputs: {
          THEN: { block: { type: 'npc_say', fields: { TEXT: 'Yes', MS: 0 } } },
          ELSE: { block: { type: 'npc_say', fields: { TEXT: 'No', MS: 0 } } },
        },
      } } } } } } }] } }, workspace);
      const original = compileWorkspace(workspace, 'typed');
      const converted = dialogueFromGenerator(original.state, 'typed');
      assert.deepEqual(converted.diagnostics, []);
      assert.deepEqual(converted.ir!.nodes.find(node => node.condition)!.condition, { kind: 'credits', operator: '>=', amount: 100 });
      assert.deepEqual(compileDialogue(converted.ir!).diagnostics, []);
      const restored = parseLuaToBlocklyState(original.lua);
      assert.deepEqual(restored.npcImport.issues, []);
      const branch = restored.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
      assert.equal(branch.type, 'npc_check_credits');
      assert.equal(branch.inputs.THEN.block.fields.TEXT, 'Yes');
      assert.equal(branch.inputs.ELSE.block.fields.TEXT, 'No');
      workspace.clear(); Blockly.serialization.workspaces.load(restored, workspace);
      assert.deepEqual(dialogueFromGenerator(compileWorkspace(workspace, 'typed').state, 'typed'), converted);
    } finally { workspace.dispose(); }
  });

  it('migrates every supported origin and compositional kind with exact API/visual IR parity and strict editable round trips', () => {
    registerAllBlocks(Blockly);
    const leaf = { type: 'npc_cond_custom', fields: { EXPR: 'true' } };
    const credits = { type: 'npc_cond_player_value', fields: { VALUE_TYPE: 'credits', OP: '>=', VALUE: 2147483648 } };
    const team = { type: 'npc_cond_flag', fields: { FLAG: 'inTeam', EXPECT: 'false' } };
    const position = { type: 'npc_cond_is_at_block', fields: { X: -1, Y: 0, Z: 3 } };
    const cases = [
      { type: 'npc_check_credits', fields: { AMOUNT: 100 } },
      ...(['==', '~=', '<', '<=', '>', '>='] as const).map(OP => ({ type: 'npc_check_player_value', fields: { VALUE_TYPE: 'credits', OP, VALUE: 10 } })),
      ...['true', 'false'].map(EXPECT => ({ type: 'npc_check_flag', fields: { FLAG: 'inTeam', EXPECT } })),
      { type: 'npc_is_at_block', fields: { X: -1, Y: 0, Z: 3 } },
      { type: 'npc_if_condition' },
      ...[leaf, { ...leaf, fields: { EXPR: 'false' } }, credits, team, position,
        { type: 'npc_cond_not', inputs: { COND: { block: team } } },
        { type: 'npc_cond_and', inputs: { A: { block: credits }, B: { block: position } } },
        { type: 'npc_cond_or', inputs: { A: { block: leaf }, B: { block: team } } },
      ].map(block => ({ type: 'npc_if_condition', inputs: { COND: { block } } })),
    ];
    for (const candidate of cases) {
      const workspace = new Blockly.Workspace();
      try {
        mounted(workspace, { ...candidate, inputs: { ...candidate.inputs,
          THEN: { block: { type: 'npc_say', fields: { TEXT: 'Yes', MS: 0 } } },
          ELSE: { block: { type: 'npc_say', fields: { TEXT: 'No', MS: 0 } } },
        } });
        const original = compileWorkspace(workspace, 'parity');
        const visual = dialogueFromGenerator(original.state, 'parity');
        assert.deepEqual(visual.diagnostics, []);
        const script = new ScriptDefinition({ name: 'parity' });
        const nodes = new Map(visual.ir!.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
        for (const node of visual.ir!.nodes) {
          const lowered = nodes.get(node.id)!;
          if (node.condition) lowered.setHook(createDialogueConditionAuthoringHook(node.condition, 'if'));
          for (const choice of node.choices) lowered.addChoice(choice.label, nodes.get(choice.target)!);
          for (const reaction of node.reactions ?? []) lowered.addReaction(reaction.code, nodes.get(reaction.target)!);
        }
        script.root = nodes.get(visual.ir!.root)!;
        assert.deepEqual(dialogueFromScript(script), visual);
        assert.deepEqual(compileDialogue(dialogueFromScript(script).ir!), compileDialogue(visual.ir!));
        const restored = parseLuaToBlocklyState(original.lua);
        assert.deepEqual(restored.npcImport.issues, []);
        assert.equal(restored.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.type, candidate.type);
        workspace.clear(); Blockly.serialization.workspaces.load(restored, workspace);
        const second = compileWorkspace(workspace, 'parity');
        assert.deepEqual(dialogueFromGenerator(second.state, 'parity'), visual);
        assert.equal(second.lua, compileWorkspace(workspace, 'parity').lua);
      } finally { workspace.dispose(); }
    }
  });

  it('verifies explicit metadata against the complete canonical body and rejects spoofing, altered routes and origin mismatches', () => {
    const conditions: readonly [DialogueConditionOrigin, DialogueCondition][] = [
      ['if', { kind: 'constant', value: true }], ['credits', { kind: 'credits', operator: '>=', amount: 10 }],
      ['player-value', { kind: 'credits', operator: '<', amount: 10 }], ['membership', { kind: 'in-team', expected: true }],
      ['position', { kind: 'at-block', x: 1, y: 2, z: 3 }],
    ];
    assert.equal(readDialogueConditionAuthoringHook('return 0'), null);
    for (const [origin, condition] of conditions) {
      const hook = createDialogueConditionAuthoringHook(condition, origin);
      assert.deepEqual(readDialogueConditionAuthoringHook(hook.body.join('\n')), { origin, condition });
      assert.deepEqual(readDialogueConditionAuthoringHook(hook.body.map(line => '  ' + line).join('\r\n')), { origin, condition });
      assert.throws(() => readDialogueConditionAuthoringHook(hook.body.join('\n').replace('return -1', 'return 0')), /ALTERED_TYPED_CONDITION_BODY/);
      assert.throws(() => readDialogueConditionAuthoringHook('print("EXTRA_EFFECT")\n' + hook.body.join('\n')), /ALTERED_TYPED_CONDITION_BODY/);
      assert.throws(() => readDialogueConditionAuthoringHook('return 0\n' + DIALOGUE_CONDITION_AUTHORING_MARKER.trimEnd()), /ALTERED_TYPED_CONDITION_BODY/);
      const script = new ScriptDefinition({ name: 'condition' });
      script.root = new DialogNode('check', 'Check', 0).setHook(hook);
      script.root.addReaction(0, new DialogNode('yes', 'Yes', 0)).addReaction(-1, new DialogNode('no', 'No', 0));
      assert.deepEqual(dialogueFromScript(script).diagnostics, []);
      hook.condition = { kind: 'constant', value: false };
      assert.equal(dialogueFromScript(script).ir, null);
    }
    for (const payload of ['', '{', 'null', '[]', 'true', '1', '"source"', '{}',
      JSON.stringify({ origin: 'constructor', condition: { kind: 'constant', value: true } }),
      JSON.stringify({ origin: 'if', condition: { kind: 'constant', value: true }, code: 'os.exit()' }),
      JSON.stringify({ origin: 'if', condition: null }),
    ]) assert.throws(() => readDialogueConditionAuthoringHook(DIALOGUE_CONDITION_AUTHORING_MARKER + payload), /INVALID_TYPED_CONDITION_METADATA/);
    assert.throws(() => createDialogueConditionAuthoringHook({ kind: 'constant', value: true }, 'constructor' as DialogueConditionOrigin), /INVALID_TYPED_CONDITION_ORIGIN/);
    for (const origin of ['credits', 'player-value', 'membership', 'position'] as const) {
      assert.throws(() => createDialogueConditionAuthoringHook({ kind: 'constant', value: true }, origin), /INCOMPATIBLE_TYPED_CONDITION_ORIGIN/);
    }
    assert.throws(() => createDialogueConditionAuthoringHook({ kind: 'credits', operator: '<', amount: 1 }, 'credits'), /INCOMPATIBLE_TYPED_CONDITION_ORIGIN/);
  });

  it('keeps unsupported reads, variable bindings and arbitrary custom source out of the typed IR', () => {
    const state = { visitedBlocks: new Set() };
    const variable = adapter('npc_var_ref', { NAME: 'threshold' });
    for (const input of [adapter('npc_cond_custom', { EXPR: 'os.execute("bad")' }), adapter('unsupported'),
      adapter('npc_cond_player_value', { VALUE_TYPE: 'health' }), adapter('npc_cond_player_value', { VALUE_TYPE: 'credits' }, { VALUE_VAR: variable }),
      adapter('npc_check_credits', { AMOUNT: 10 }, { AMOUNT_VAR: variable }), adapter('npc_cond_flag', { FLAG: 'creative' }),
      ...['X_VAR', 'Y_VAR', 'Z_VAR'].map(axis => adapter('npc_cond_is_at_block', {}, { [axis]: variable })),
      adapter('npc_cond_not', {}, { COND: adapter('unknown') }),
      adapter('npc_cond_and', {}, { A: adapter('unknown') }), adapter('npc_cond_or', {}, { B: adapter('unknown') }),
    ]) assert.equal(readTypedCondition(input, state), null);
    assert.deepEqual(readTypedCondition(null, state), { kind: 'constant', value: false });
    for (const [field, value] of [['AMOUNT', 'os.exit()'], ['AMOUNT', ''], ['AMOUNT', -1], ['AMOUNT', 1.5], ['AMOUNT', 9007199254740992]] as const) {
      assert.throws(() => readTypedCondition(adapter('npc_check_credits', { [field]: value }), state),
        (error: { blockId: string; diagnostics: readonly { property: string }[] }) => {
          assert.equal(error.blockId, 'block-fixture'); assert.equal(error.diagnostics[0].property, 'amount'); return true;
        });
    }
    assert.throws(() => readTypedCondition(adapter('npc_cond_flag', { FLAG: 'inTeam', EXPECT: 'invalid' }), state), /EXPECTED_BOOLEAN/);
    assert.deepEqual(readTypedCondition(adapter('npc_cond_flag', { FLAG: 'inTeam', EXPECT: true }), state), { kind: 'in-team', expected: true });
    const withoutId = adapter('npc_check_credits', { AMOUNT: false }); delete withoutId.id;
    assert.throws(() => readTypedCondition(withoutId, state), (error: { blockId: unknown }) => error.blockId === null);
    let chain: ReturnType<typeof adapter> = adapter('npc_cond_custom', { EXPR: 'true' });
    for (let i = 1; i < 32; i++) chain = adapter('npc_cond_not', {}, { COND: chain });
    assert.equal(readTypedCondition(chain, state).kind, 'not');
    assert.throws(() => readTypedCondition(adapter('npc_cond_not', {}, { COND: chain }), state), /TYPED_CONDITION_TREE_LIMIT/);
    let wide = adapter('npc_cond_custom', { EXPR: 'true' });
    for (let i = 0; i < 12; i++) wide = adapter('npc_cond_and', {}, { A: wide, B: wide });
    assert.throws(() => readTypedCondition(wide, state), /TYPED_CONDITION_TREE_LIMIT/);
    const generator = createGenerator();
    const condition = adapter('npc_if_condition', {}, { COND: adapter('npc_cond_custom', { EXPR: 'untyped_condition()' }) });
    generator.state.rootVar = generator.processActionBlock(condition, null);
    assert.equal(dialogueFromGenerator(generator.state, 'untyped').ir, null);
    const delayed = createGenerator();
    delayed.processActionBlock(adapter('npc_delayed_followup', { FOLLOWUP_HOOK: 'later', FOLLOWUP_BODY: 'return 0' },
      { CONDITION: adapter('npc_cond_custom', { EXPR: 'true' }) }), null);
    assert.ok([...delayed.state.hooks.keys()].some(name => name.startsWith('delayedCondHook_')));
    assert.ok(delayed.state.nodes.every(node => node.condition === undefined));
  });

  it('serializes validated condition trees in order without evaluating their imported source', () => {
    const constant: DialogueCondition = { kind: 'constant', value: true };
    assert.throws(() => typedConditionBlock({ kind: 'all', operands: [constant] }), /UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE/);
    const result = typedConditionBlock({ kind: 'any', operands: [{ kind: 'all', operands: [constant, { kind: 'constant', value: false }] }, constant] });
    assert.equal(result.type, 'npc_cond_or');
    assert.equal(result.inputs.A.block.inputs.A.block.fields.EXPR, 'true');
    assert.equal(result.inputs.A.block.inputs.B.block.fields.EXPR, 'false');
    assert.equal(result.inputs.B.block.fields.EXPR, 'true');
    for (const condition of [{ kind: 'all', operands: [constant] },
      { kind: 'any', operands: [constant, { kind: 'constant', value: false }, constant] }] as const) {
      const generator = createGenerator(), hook = createDialogueConditionAuthoringHook(condition, 'if');
      generator.state.rootVar = generator.makeNode('Root');
      const branch = generator.makeBranchAction(hook.funcName, hook.body, adapter('npc_if_condition'), 'Check',
        { condition, parameterNames: hook.parameterNames });
      generator.getNode(generator.state.rootVar).choices.push({ label: 'Check', targetVarName: branch });
      assert.throws(() => parseLuaToBlocklyState(generator.emitLua('nary')), /UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE/,
        'binary editor reshaping must not change a typed semantic tree, even when parentheses are equivalent');
    }
  });

  it('preserves legacy failure semantics explicitly and refuses forged metadata or extra predicate bindings during full Lua import', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      const legacy = adapter('npc_check_credits', { AMOUNT: 100 });
      Object.assign(legacy, { data: JSON.stringify({ conditionProfile: 'legacy-v1' }) });
      const generator = createGenerator(); generator.state.rootVar = generator.makeNode('Root');
      const id = generator.processActionBlock(legacy, generator.state.rootVar);
      generator.getNode(generator.state.rootVar).choices.push({ label: 'Check', targetVarName: id });
      const old = generator.emitLua('legacy');
      assert.match(old, /if ps ~= nil and ps:getCredits\(\) >= 100 then return 0 end/);
      assert.doesNotMatch(old, /CONDITION_PLAYER_UNAVAILABLE/);
      const imported = parseLuaToBlocklyState(old);
      assert.deepEqual(imported.npcImport.issues, []);
      const action = imported.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
      assert.equal(JSON.parse(action.data).conditionProfile, 'legacy-v1');
      Blockly.serialization.workspaces.load(imported, workspace);
      const restored = compileWorkspace(workspace, 'legacy');
      assert.match(restored.lua, /if ps ~= nil and ps:getCredits\(\) >= 100 then return 0 end/);
      assert.equal(dialogueFromGenerator(restored.state, 'legacy').ir, null, 'legacy reads are not falsely typed');
      workspace.clear(); mounted(workspace, { type: 'npc_check_credits', fields: { AMOUNT: 100 } });
      const source = compileWorkspace(workspace, 'strict').lua;
      assert.match(source, /CONDITION_PLAYER_UNAVAILABLE/);
      assert.throws(() => parseLuaToBlocklyState(source.replace('"amount":100', '"amount":101')), /ALTERED_TYPED_CONDITION_BODY/);
      assert.throws(() => parseLuaToBlocklyState(source.replace('return -1\nend', 'return 0\nend')), /ALTERED_TYPED_CONDITION_BODY/);
      const alteredFormals = source.replace('function typedCondition_entry1(dialogObject)', 'function typedCondition_entry1(dialogObject, injected)');
      assert.notEqual(alteredFormals, source);
      assert.throws(() => parseLuaToBlocklyState(alteredFormals), /Imported guarded hook argument count differs from function parameters/);
      const alteredArguments = source.replace(/("__npc_result_1", )\{\}/, '$1{1}');
      assert.notEqual(alteredArguments, source);
      assert.throws(() => parseLuaToBlocklyState(alteredArguments), /Imported guarded hook argument count differs from function parameters/);
      const alteredBoth = alteredFormals.replace(/("__npc_result_1", )\{\}/, '$1{1}');
      assert.throws(() => parseLuaToBlocklyState(alteredBoth), /INVALID_TYPED_CONDITION_BINDINGS/);
      const unguardedFormals = alteredFormals.replace('"__npc_result_1", {}', '"typedCondition_entry1", {}');
      assert.notEqual(unguardedFormals, alteredFormals);
      assert.throws(() => parseLuaToBlocklyState(unguardedFormals), /Imported hook argument count differs from function parameters/);
      const variadic = source.replace('function typedCondition_entry1(dialogObject)', 'function typedCondition_entry1(dialogObject, ...)');
      assert.notEqual(variadic, source);
      assert.throws(() => parseLuaToBlocklyState(variadic), /INVALID_TYPED_CONDITION_BINDINGS/);
    } finally { workspace.dispose(); }
  });
});
