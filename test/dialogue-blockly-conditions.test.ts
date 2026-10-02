import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace, validateAndCompileWorkspace } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { dialogueFromGenerator, dialogueFromScript, compileDialogue, DialogNode, ScriptDefinition, Hooks, HsqlState,
  LuaEmitter, type DialogueCondition } from '../src/index.js';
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
  it('shares conditional greetings across actual Blockly, canonical IR, fluent API and exact Lua imports', () => {
    registerAllBlocks(Blockly);
    const predicates = [
      { type: 'npc_cond_custom', fields: { EXPR: 'true' } },
      { type: 'npc_cond_custom', fields: { EXPR: 'false' } },
      { type: 'npc_cond_flag', fields: { FLAG: 'inTeam', EXPECT: 'true' } },
      { type: 'npc_cond_player_value', fields: { VALUE_TYPE: 'credits', OP: '>=', VALUE: 0 } },
      { type: 'npc_cond_player_value', fields: { VALUE_TYPE: 'credits', OP: '>=', VALUE: 0 }, inputs: {
        VALUE_VAR: { block: { type: 'npc_var_ref', fields: { NAME: 'minimumCredits' } } },
      } },
      { type: 'npc_cond_and', inputs: {
        A: { block: { type: 'npc_cond_player_value', fields: { VALUE_TYPE: 'health', OP: '>=', VALUE: 10 } } },
        B: { block: { type: 'npc_cond_not', inputs: {
          COND: { block: { type: 'npc_cond_custom', fields: { EXPR: 'false' } } },
        } } },
      } },
      { type: 'npc_cond_memory_exists', fields: { KEY: 'known', EXPECT: 'true' } },
      { type: 'npc_cond_quest_status', fields: { QUEST_ID: 'delivery', STATUS: 'active' } },
    ];
    for (const predicate of predicates) {
      const workspace = new Blockly.Workspace(), restored = new Blockly.Workspace();
      try {
        Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [
          { type: 'npc_lua_var', fields: { NAME: 'minimumCredits', MODE: 'number', VALUE: '5' } },
          { type: 'npc_cond_greeting', fields: {
            TEXT_THEN: '', MS_THEN: 0, TEXT_ELSE: 'Not yet "ready" é', MS_ELSE: 17,
            PROJECT_ID: 'conditional', MODULE_ID: 'entry',
          }, inputs: {
            COND: { block: predicate },
            CHOICES_THEN: { block: { type: 'npc_choice', fields: { LABEL: 'Then choice' }, inputs: {
              ACTIONS: { block: { type: 'npc_say', fields: { TEXT: 'Then result', MS: 0 } } },
            }, next: { block: { type: 'npc_goback', fields: { LABEL: 'Then back' } } } } },
            CHOICES_ELSE: { block: { type: 'npc_choice', fields: { LABEL: 'Else choice' }, inputs: {
              ACTIONS: { block: { type: 'npc_say', fields: { TEXT: 'Else result', MS: 23 } } },
            } } },
          } },
        ] } }, workspace);
        const before = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
        const original = compileWorkspace(workspace, 'conditional');
        const adapted = dialogueFromGenerator(original.state, 'conditional', { projectId: 'conditional', moduleId: 'entry' });
        assert.deepEqual(adapted.diagnostics, []);
        const root = adapted.ir!.nodes.find(node => node.id === adapted.ir!.root)!;
        assert.ok(root.condition); assert.deepEqual(root.reactions!.map(route => route.code), [0, -1]);
        const db = adapted.ir!.persistence ? new HsqlState(adapted.ir!.persistence.scope) : undefined;
        if (db) db.conditionHook(root.condition!);
        const script = new ScriptDefinition({ name: 'conditional', db, variables: adapted.ir!.variables });
        const nodes = new Map(adapted.ir!.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
        for (const node of adapted.ir!.nodes) {
          const native = nodes.get(node.id)!;
          if (node.condition) native.setHook(Hooks.conditionalGreeting(node.condition));
          for (const choice of node.choices) native.addChoice(choice.label, nodes.get(choice.target)!);
          for (const route of node.reactions ?? []) native.addReaction(route.code, nodes.get(route.target)!);
        }
        script.root = nodes.get(adapted.ir!.root)!;
        assert.deepEqual(dialogueFromScript(script), adapted);
        const compiled = compileDialogue(adapted.ir!); assert.deepEqual(compiled.diagnostics, []);
        assert.deepEqual(compileDialogue(dialogueFromScript(script).ir!), compiled);
        assert.equal(original.sourceMap.filter(span => span.nodeId === adapted.ir!.root && span.property === 'hook').length, 1);
        for (const source of [original.lua, compiled.lua!, LuaEmitter.emit(script)]) {
          const imported = parseLuaToBlocklyState(source);
          assert.deepEqual(imported.npcImport.issues, []);
          Blockly.serialization.workspaces.load(imported, restored);
          const greeting = restored.getBlocksByType('npc_cond_greeting', false)[0];
          assert.equal(greeting.getFieldValue('TEXT_THEN'), '');
          assert.equal(greeting.getFieldValue('MS_THEN'), 0);
          assert.equal(greeting.getFieldValue('MS_ELSE'), 17);
          const recompiled = compileWorkspace(restored, 'conditional');
          assert.deepEqual(dialogueFromGenerator(recompiled.state, 'conditional', { projectId: 'conditional', moduleId: 'entry' }), adapted);
          assert.equal(compileWorkspace(restored, 'conditional').lua, recompiled.lua);
          restored.clear();
        }
        assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(workspace)), before);
      } finally { restored.dispose(); workspace.dispose(); }
    }
  });

  it('refuses altered conditional root contracts and branch effects instead of inventing greetings', () => {
    const condition: DialogueCondition = { kind: 'constant', value: true };
    const script = new ScriptDefinition({ name: 'conditional-negative' });
    const yes = new DialogNode('yes', '', 0), no = new DialogNode('no', 'No', 17);
    const root = new DialogNode('root', 'Waiting', 13).setHook(Hooks.conditionalGreeting(condition));
    script.root = root.addReaction(0, yes).addReaction(-1, no);
    assert.deepEqual(parseLuaToBlocklyState(LuaEmitter.emit(script)).npcImport.issues, []);
    const source = LuaEmitter.emit(script);
    assert.throws(() => parseLuaToBlocklyState(source.replace('if true then return 0 end', 'if true then return -1 end')), /ALTERED_TYPED_CONDITION_BODY/);
    root.hook!.parameterNames = ['unused'];
    root.hook!.params = ['1'];
    assert.throws(() => LuaEmitter.emit(script), /INVALID_DECLARED_ENTRY_SEMANTICS/);
    root.hook = null;
    root.setHook(Hooks.conditionalGreeting(condition));
    root.reactions.pop();
    assert.throws(() => parseLuaToBlocklyState(LuaEmitter.emit(script)), /INCOMPLETE_CONDITION_RESULTS/);
    root.addReaction(-1, yes);
    assert.throws(() => parseLuaToBlocklyState(LuaEmitter.emit(script)), /UNSUPPORTED_CONDITIONAL_GREETING_SHAPE/);
    root.reactions.pop(); root.addReaction(-1, no);
    yes.setHook(Hooks.unhire()).addReaction(0, new DialogNode('done', 'Done', 0))
      .addReaction(-1, new DialogNode('failed', 'Failed', 0));
    assert.throws(() => parseLuaToBlocklyState(LuaEmitter.emit(script)), /UNSUPPORTED_CONDITIONAL_GREETING_SHAPE/);
    yes.hook = null; yes.reactions.length = 0;
    yes.setMenuKind('npc_say_menu');
    assert.throws(() => parseLuaToBlocklyState(LuaEmitter.emit(script)), /UNSUPPORTED_CONDITIONAL_GREETING_SHAPE/);
    delete yes.menuKind;
    root.addChoice('Unexpected', new DialogNode('extra', 'Extra'));
    assert.throws(() => parseLuaToBlocklyState(LuaEmitter.emit(script)), /UNSUPPORTED_ROOT_HOOK/);
    const legacy = createGenerator(), branch = adapter('npc_cond_greeting', {}, {
      COND: adapter('npc_cond_custom', { EXPR: 'unknownGlobal()' }),
    });
    legacy.processActionBlock(branch, null);
    assert.equal(dialogueFromGenerator(legacy.state, 'legacy-root').ir, null);
    assert.throws(() => parseLuaToBlocklyState(legacy.emitLua('legacy-root')), /UNSUPPORTED_ROOT_HOOK/);
  });

  it('round trips inventory parent checks and conversation-state expressions through the shared compiler', () => {
    registerAllBlocks(Blockly);
    const cases = [
      { type: 'npc_check_inventory', fields: { ITEM_TYPE: 424, COUNT: 3 } },
      { type: 'npc_if_condition', inputs: { COND: { block: { type: 'npc_cond_conv_state', fields: { STATE: 'ready "state"' } } } } },
    ];
    for (const action of cases) {
      const workspace = new Blockly.Workspace(), restored = new Blockly.Workspace();
      try {
        mounted(workspace, action);
        const visual = compileWorkspace(workspace, 'conditions'), adapted = dialogueFromGenerator(visual.state, 'conditions');
        assert.deepEqual(adapted.diagnostics, []);
        assert.deepEqual(compileDialogue(adapted.ir!).diagnostics, []);
        for (const source of [visual.lua, compileDialogue(adapted.ir!).lua!]) {
          Blockly.serialization.workspaces.load(parseLuaToBlocklyState(source), restored);
          assert.deepEqual(dialogueFromGenerator(compileWorkspace(restored, 'conditions').state, 'conditions'), adapted);
          restored.clear();
        }
      } finally { restored.dispose(); workspace.dispose(); }
    }
    assert.throws(() => typedConditionBlock({ kind: 'inventory', typeId: 424, count: 3 }), /UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE/);
    for (const condition of [{ kind: 'observed', read: { kind: 'conversation-state' }, operator: '~=', value: 'ready' },
      { kind: 'observed', read: { kind: 'conversation-state' }, operator: '==', value: { kind: 'variable', scope: 'module', name: 'state' } }] as const) {
      assert.throws(() => typedConditionBlock(condition), /UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE/);
    }
  });

  it('migrates every native player-value parent and creative flag using the shared observed read contract', () => {
    registerAllBlocks(Blockly);
    const cases = [
      ...['health', 'maxHealth', 'factionId', 'sectorId'].map(property => ({ type: 'npc_check_player_value', fields: { VALUE_TYPE: property, OP: '>=', VALUE: 0 } })),
      { type: 'npc_check_flag', fields: { FLAG: 'creative', EXPECT: 'false' } },
    ];
    for (const item of cases) {
      const workspace = new Blockly.Workspace(), restored = new Blockly.Workspace();
      try {
        mounted(workspace, item);
        const result = compileWorkspace(workspace, 'native read parity');
        const adapted = dialogueFromGenerator(result.state, 'native read parity');
        assert.deepEqual(adapted.diagnostics, []);
        const observed = adapted.ir!.nodes.find(node => node.condition)!.condition!;
        assert.equal(observed.kind, 'observed');
        assert.equal(typedConditionBlock(observed).type, item.type === 'npc_check_flag' ? 'npc_cond_flag' : 'npc_cond_player_value');
        Blockly.serialization.workspaces.load(parseLuaToBlocklyState(result.lua), restored);
        const imported = restored.getAllBlocks(false).find(block => block.type === item.type)!;
        assert.ok(imported);
        for (const [key, value] of Object.entries(item.fields)) assert.equal(String(imported.getFieldValue(key)), String(value));
        assert.deepEqual(dialogueFromGenerator(compileWorkspace(restored, 'native read parity').state, 'native read parity'), adapted);
      } finally { restored.dispose(); workspace.dispose(); }
    }
    assert.deepEqual(typedConditionBlock({ kind: 'observed', read: { kind: 'conversation-state' }, operator: '==', value: 'ready' }),
      { type: 'npc_cond_conv_state', fields: { STATE: 'ready' } });
    assert.throws(() => typedConditionBlock({ kind: 'observed', read: { kind: 'player-value', property: 'creative' }, operator: '~=', value: false }), /UNSUPPORTED_TYPED_CONDITION_EDITOR_SHAPE/);
    assert.throws(() => createDialogueConditionAuthoringHook({ kind: 'observed', read: { kind: 'conversation-state' }, operator: '==', value: 'ready' }, 'player-value'), /INCOMPATIBLE_TYPED_CONDITION_ORIGIN/);
    assert.throws(() => createDialogueConditionAuthoringHook({ kind: 'observed', read: { kind: 'player-value', property: 'health' }, operator: '>', value: 0 }, 'membership'), /INCOMPATIBLE_TYPED_CONDITION_ORIGIN/);
  });
  it('returns structured editor diagnostics and block-owned physical spans without partial failed output', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      mounted(workspace, { type: 'npc_check_player_value', fields: { VALUE_TYPE: 'credits', OP: '>=', VALUE: 10 } });
      const successful = validateAndCompileWorkspace(workspace, 'diagnostics');
      assert.deepEqual(successful.diagnostics, []); assert.notEqual(successful.lua, null);
      const action = workspace.getAllBlocks(false).find(block => block.type === 'npc_check_player_value')!;
      const owner = successful.state.nodes.find(node => node.condition)!;
      const choice = workspace.getAllBlocks(false).find(block => block.type === 'npc_choice')!;
      assert.ok(successful.sourceMap.some(span => span.property === 'choices.0.label' && span.blockId === choice.id));
      assert.equal(owner.blockId, action.id);
      const spans = successful.sourceMap.filter(span => span.nodeId === owner.varName);
      assert.ok(spans.length > 0); assert.ok(spans.every(span => span.blockId === action.id));
      assert.ok(spans.some(span => span.property.startsWith('hook.body.')));
      for (const span of spans) {
        assert.ok(span.start.line > 0); assert.ok(span.end.line >= span.start.line);
        assert.ok(successful.lua.split('\n')[span.start.line - 1].length + 1 >= span.start.column);
      }
      action.setFieldValue('-1', 'VALUE');
      const failed = validateAndCompileWorkspace(workspace, 'diagnostics');
      assert.equal(failed.lua, null); assert.equal(failed.state, null); assert.deepEqual(failed.sourceMap, []);
      assert.deepEqual(failed.declarationSourceMap, []);
      assert.ok(failed.diagnostics.some(d => d.blockId === action.id && d.code === 'INVALID_CONDITION_ARGUMENT' && d.property === 'amount'));
      action.setFieldValue('0', 'VALUE');
      assert.deepEqual(validateAndCompileWorkspace(workspace, 'diagnostics').diagnostics, []);
      workspace.clear();
      assert.deepEqual(validateAndCompileWorkspace(workspace, 'diagnostics'), { lua: null, state: null, sourceMap: [], declarationSourceMap: [],
        diagnostics: [{ severity: 'error', nodeId: null, code: 'MISSING_ROOT', property: '' }] });
      mounted(workspace, { type: 'npc_daily_reward', fields: { ACTION_ID: '', CREDITS: 0, DURATION_SEC: 1 } });
      const reward = workspace.getAllBlocks(false).find(block => block.type === 'npc_daily_reward')!;
      const malformed = validateAndCompileWorkspace(workspace, 'diagnostics');
      assert.equal(malformed.lua, null);
      assert.ok(malformed.diagnostics.some(d => d.code === 'INVALID_ACTION_ARGUMENT' && d.property === 'actionId' && d.blockId === reward.id));
    } finally { workspace.dispose(); }
    for (const error of [null, false, 'opaque failure', new Error('unclassified failure')]) {
      const invalid = { getAllBlocks() { throw error; } };
      const result = validateAndCompileWorkspace(invalid, 'diagnostics');
      assert.deepEqual(result.diagnostics, [{ severity: 'error', nodeId: null, code: 'WORKSPACE_COMPILATION_FAILED', property: '' }]);
      assert.equal(result.lua, null);
    }
    const arbitrary = Object.assign(new Error('failure'), { blockId: '', nodeId: 'owner', diagnostics: [{ code: null, property: null }] });
    assert.deepEqual(validateAndCompileWorkspace({ getAllBlocks() { throw arbitrary; } }, 'diagnostics').diagnostics,
      [{ severity: 'error', nodeId: 'owner', code: 'WORKSPACE_COMPILATION_FAILED', property: '' }]);
    const explicit = Object.assign(new Error('failure'), { code: 'EXPLICIT_FAILURE', property: 'text', diagnostics: [] });
    assert.deepEqual(validateAndCompileWorkspace({ getAllBlocks() { throw explicit; } }, 'diagnostics').diagnostics,
      [{ severity: 'error', nodeId: null, code: 'EXPLICIT_FAILURE', property: 'text' }]);
    const multiOwner = Object.assign(new Error('failure'), { nodeId: 'first', blockId: 'first-block', diagnostics: [
      { code: 'FIRST', nodeId: 'first', property: 'action' },
      { code: 'SECOND', nodeId: 'second', blockId: 'second-block', property: 'display' },
      { code: 'UNOWNED', nodeId: 'third', property: 'condition' },
      { code: 'DOCUMENT', nodeId: null, property: 'variables' },
    ] });
    assert.deepEqual(validateAndCompileWorkspace({ getAllBlocks() { throw multiOwner; } }, 'diagnostics').diagnostics, [
      { severity: 'error', nodeId: 'first', blockId: 'first-block', code: 'FIRST', property: 'action' },
      { severity: 'error', nodeId: 'second', blockId: 'second-block', code: 'SECOND', property: 'display' },
      { severity: 'error', nodeId: 'third', code: 'UNOWNED', property: 'condition' },
      { severity: 'error', nodeId: null, code: 'DOCUMENT', property: 'variables' },
    ]);
    const generator = createGenerator();
    assert.throws(() => generator.processActionBlock(adapter('npc_check_credits', { AMOUNT: -1 }), null), /INVALID_TYPED_CONDITION/);
    const outside = generator.getNode(generator.makeNode('Outside'));
    assert.equal(Object.hasOwn(outside, 'blockId'), false, 'failed nested dispatch must not leak provenance');
    const block = adapter('npc_give_gravity', { STATE: 'true' }); block.id = 'next-block';
    const next = generator.getNode(generator.processActionBlock(block, null));
    assert.equal(next.blockId, 'next-block');
  });
  it('runs fresh/reloaded branches and conditional roots on native long credits and detects reversed results', function () {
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
      for (const conditional of [false, true]) {
        workspace.clear();
        if (conditional) Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{
          type: 'npc_cond_greeting', fields: { TEXT_THEN: 'Enough', MS_THEN: 0, TEXT_ELSE: 'Not enough', MS_ELSE: 17 },
          inputs: { COND: { block: { type: 'npc_cond_player_value', fields: { VALUE_TYPE: 'credits', OP: '>=', VALUE: 2147483648 } } } },
        }] } }, workspace);
        else mounted(workspace, { type: 'npc_check_credits', fields: { AMOUNT: 2147483648 } });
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
          if (conditional && generated === original) {
            const source = readFileSync(path, 'utf8');
            const wrong = source.replace('then return 0 end', 'then return -1 end');
            assert.notEqual(wrong, source);
            writeFileSync(path, wrong);
            const rejected = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path],
              { cwd: scratch, encoding: 'utf8', timeout: 15000 });
            assert.equal(rejected.error, undefined);
            assert.notEqual(rejected.status, 0);
            assert.doesNotMatch(rejected.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
          }
        }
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
      ['inventory', { kind: 'inventory', typeId: 424, count: 3 }],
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

  it('keeps arbitrary source out of IR and diagnoses malformed migrated observations and references', () => {
    const state = { visitedBlocks: new Set(), runtimeVariables: new Set() };
    const variable = adapter('npc_var_ref', { NAME: 'threshold' });
    for (const input of [adapter('npc_cond_custom', { EXPR: 'os.execute("bad")' }), adapter('unsupported'),
      adapter('npc_cond_not', {}, { COND: adapter('unknown') }),
      adapter('npc_cond_and', {}, { A: adapter('unknown') }), adapter('npc_cond_or', {}, { B: adapter('unknown') }),
    ]) assert.equal(readTypedCondition(input, state), null);
    for (const input of [adapter('npc_cond_player_value', { VALUE_TYPE: 'health' }),
      adapter('npc_cond_player_value', { VALUE_TYPE: 'credits' }, { VALUE_VAR: variable }),
      adapter('npc_cond_flag', { FLAG: 'creative' }),
      ...['X_VAR', 'Y_VAR', 'Z_VAR'].map(axis => adapter('npc_cond_is_at_block', {}, { [axis]: variable }))]) {
      assert.throws(() => readTypedCondition(input, state), /INVALID_TYPED_CONDITION/);
    }
    assert.deepEqual(readTypedCondition(adapter('npc_check_credits', { AMOUNT: 10 }, { AMOUNT_VAR: variable }), state),
      { kind: 'credits', operator: '>=', amount: { kind: 'variable', scope: 'module', name: 'threshold' } });
    const undeclared = createGenerator();
    undeclared.state.rootVar = undeclared.processActionBlock(adapter('npc_check_credits', { AMOUNT: 10 }, { AMOUNT_VAR: variable }), null);
    assert.throws(() => undeclared.emitLua('undeclared'), /UNDECLARED_VARIABLE_REFERENCE/);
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
