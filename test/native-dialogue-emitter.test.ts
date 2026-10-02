import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ScriptDefinition, DialogNode, Hooks, LuaEmitter, HsqlState } from '../src/index.js';
import { compileNativeDialogue } from '../src/emitter/NativeDialogueEmitter.js';
import { lowerScriptDefinition } from '../src/emitter/ScriptDefinitionLowering.js';
import type { NativeDialogueProgram } from '../src/core/NativeDialogueProgram.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { lowerGeneratorState } from '../ui/src/generator/emitter.js';
import { CUSTOM_HOOK_MARKER } from '../src/core/HookContract.js';
import { compileDialogue } from '../src/core/DialogueIR.js';
import { decodeDialoguePersistence, emitDialoguePersistenceWithSourceMap } from '../src/db/DialoguePersistence.js';
import { nativeLoweringFixtures } from './dialogue-ir.test.js';

const digest = (lua: string) => createHash('sha256').update(lua).digest('hex');

/** Captured against the pre-unification emitters, not another compiler adapter. */
export function fluentParityFixture() {
  const db = new HsqlState({ projectId: 'native', moduleId: 'main' });
  db.defineTable('notes', { key: 'VARCHAR(255) PRIMARY KEY', value: 'LONGVARCHAR' });
  const script = new ScriptDefinition({ name: 'canonical', description: 'Authored', db, preamble: ['local authored = 3'] });
  const root = new DialogNode('root', 'Hello {name}', 0).setMarking('origin');
  const action = new DialogNode('action', '...', 100).setHook(Hooks.giveGravity(true));
  const end = new DialogNode('done', 'Done', 0);
  root.addChoice('Gravity', action);
  action.addReaction(0, end).addReaction(1, end).addReaction(-1, end);
  end.addChoice('Back', root);
  script.root = root;
  script.registerHook(action.hook!);
  return script;
}

/** Exercise real visual action lowering, including per-create live/SQL bindings. */
export function visualParityFixture(kind: string) {
  const context = createGenerator();
  context.state.rootVar = context.makeNode('Root {name}', 0);
  const fields: Record<string, string | number> = { STATE: 'true', VALUE_TYPE: 'credits', TEXT: 'Value %s', MS: 0 };
  const node = context.getNode(context.processActionBlock({
    type: kind === 'live' ? 'npc_say_value' : 'npc_give_gravity',
    // Frozen digest controls remain legacy; shared-display parity has its own corpus.
    data: kind === 'live' ? JSON.stringify({ displayProfile: 'legacy-v1' }) : undefined,
    getFieldValue: (name: string) => fields[name], getInputTargetBlock: () => null,
    getNextBlock: () => null, isEnabled: () => kind !== 'disabled', getCommentText: () => 'Authored\nnote',
  }, context.state.rootVar));
  context.getNode(context.state.rootVar).choices.push({ label: 'Choose', targetVarName: node.varName });
  if (kind === 'runtime') {
    context.state.runtimeVariables.add('sqlValue');
    node.hookArguments = ['sqlValue', '12', 'luajava.bindClass("java.util.UUID"):randomUUID():toString()'];
    const hook = context.state.hooks.get(node.hook);
    hook.parameterNames = ['value', 'count', 'operation'];
    // Arbitrary legacy signatures cannot keep an incompatible typed declaration.
    assert.throws(() => compileNativeDialogue(lowerGeneratorState(context.state, 'visual-parity')), /INVALID_DECLARED_ENTRY_SEMANTICS/);
    delete node.action; delete hook.action; hook.opaque = true;
  }
  if (kind === 'disabled') {
    const hook = context.state.hooks.get(node.hook);
    hook.body = [CUSTOM_HOOK_MARKER, 'local source = [=[author\n]] text]=]', 'return 0'];
    hook.parameterNames = [];
  }
  return context;
}

describe('Canonical native graph lowering', () => {
  it('validates explicit dependencies at the shared backend even when adapters are bypassed', () => {
    const generator = createGenerator();
    generator.state.rootVar = generator.makeNode('Root', 0);
    const mutation = generator.getNode(generator.processActionBlock({
      id: 'owned-mutation', type: 'npc_memory_set',
      getFieldValue: (key: string) => ({ KEY: 'seen', VALUE: 'true', MODE: 'raw' } as Record<string, string>)[key],
      getInputTargetBlock: () => null, getNextBlock: () => null, isEnabled: () => true, getCommentText: () => null,
    }, generator.state.rootVar));
    generator.getNode(generator.state.rootVar).choices.push({ label: 'Set', targetVarName: mutation.varName });
    const original = lowerGeneratorState(generator.state, 'dependencies', { projectId: 'shared', moduleId: 'main' });
    assert.ok(compileNativeDialogue(original).lua);
    const broken = { ...original, persistence: undefined };
    assert.throws(() => compileNativeDialogue(broken), (error: Error & { nodeId: string; blockId: string; diagnostics: { code: string }[] }) => {
      assert.equal(error.nodeId, mutation.varName); assert.equal(error.blockId, 'owned-mutation');
      assert.ok(error.diagnostics.some(item => item.code === 'PERSISTENCE_REQUIRED')); return true;
    });
    assert.ok(compileNativeDialogue(original).lua);
  });

  it('preserves fail-closed partial builtin routing but rejects fabricated numeric outcomes', () => {
    const original = lowerScriptDefinition(fluentParityFixture());
    const partial = { ...original, nodes: original.nodes.map(node => node.hook
      ? { ...node, reactions: node.reactions.filter(route => route.code === 0) } : node) };
    assert.match(compileNativeDialogue(partial).lua, /HOOK_RESULT_UNMAPPED/);
    const fabricated = { ...original, nodes: original.nodes.map(node => node.hook
      ? { ...node, reactions: [...node.reactions, { code: 42, target: 'done' }] } : node) };
    assert.throws(() => compileNativeDialogue(fabricated), (error: Error & { diagnostics: { code: string; property: string }[] }) =>
      error.diagnostics.some(item => item.code === 'INCOMPLETE_ACTION_RESULTS' && item.property === 'reactions'));
  });

  it('adds separate document declaration spans without changing frozen node/body maps', () => {
    const input = nativeLoweringFixtures().variables;
    const context = { declarationOrigins: new Map([['variables.0', 'fallback-block'], ['persistence', 'greeting-block'],
      ['persistence.tables.0', 'table-block']]) };
    const original = compileDialogue(input), result = compileDialogue(input, context);
    assert.equal(result.lua, original.lua); assert.deepEqual(result.sourceMap, original.sourceMap);
    const source = result.lua!.split('\n');
    for (const span of result.declarationSourceMap) {
      assert.equal(span.nodeId, null); assert.equal(span.disabled, false);
      assert.equal(span.start.column, 1);
      assert.equal(span.end.column, source[span.end.line - 1].length + 1);
      assert.ok(span.start.line <= span.end.line);
    }
    const variable = result.declarationSourceMap.find(span => span.property === 'variables.0.value')!;
    assert.equal(variable.blockId, 'fallback-block'); assert.equal(source[variable.start.line - 1], 'fallback = 12;');
    const table = result.declarationSourceMap.find(span => span.property === 'persistence.tables.0.columns')!;
    assert.equal(table.blockId, 'table-block'); assert.match(source[table.start.line - 1], /CREATE CACHED TABLE IF NOT EXISTS/);
    const scope = result.declarationSourceMap.find(span => span.property === 'persistence.scope.projectId')!;
    assert.equal(scope.blockId, 'greeting-block'); assert.match(source.slice(scope.start.line - 1, scope.end.line).join('\n'), /lowering/);
    const invalid = compileDialogue({ ...input, variables: [{ name: 'fallback', scope: 'module', value: Infinity }] }, context);
    assert.equal(invalid.lua, null); assert.deepEqual(invalid.declarationSourceMap, []);
    assert.ok(invalid.diagnostics.some(item => item.nodeId === null && item.blockId === 'fallback-block'));
    const variables = [{ name: 'z', scope: 'module' as const, value: 2 }, { name: 'a', scope: 'module' as const, value: 1 }];
    const storage = { ...input.persistence!, tables: [{ name: 'z', columns: 'id INTEGER' }, { name: 'a', columns: 'id INTEGER' }] };
    const navigation = nativeLoweringFixtures().navigation;
    const ordered = { ...navigation, variables, persistence: storage };
    const originalOwners = new Map([['variables.0', 'z-variable'], ['variables.1', 'a-variable'],
      ['persistence.tables.0', 'z-table'], ['persistence.tables.1', 'a-table']]);
    const reversedOwners = new Map([['variables.0', 'a-variable'], ['variables.1', 'z-variable'],
      ['persistence.tables.0', 'a-table'], ['persistence.tables.1', 'z-table']]);
    const mapped = compileDialogue(ordered, { declarationOrigins: originalOwners });
    const reversed = compileDialogue({ ...ordered, variables: [...variables].reverse(),
      persistence: { ...storage, tables: [...storage.tables].reverse() } }, { declarationOrigins: reversedOwners });
    assert.deepEqual(reversed, mapped);
    assert.equal(mapped.declarationSourceMap.find(span => span.property === 'variables.0.value')!.blockId, 'a-variable');
    assert.equal(mapped.declarationSourceMap.find(span => span.property === 'persistence.tables.0.name')!.blockId, 'a-table');
    const partialOwners = compileDialogue(ordered, { declarationOrigins: new Map([['persistence.tables.0', 'z-table']]) });
    assert.equal(partialOwners.declarationSourceMap.find(span => span.property === 'persistence.tables.0.name')!.blockId, undefined);
    assert.equal(partialOwners.declarationSourceMap.find(span => span.property === 'persistence.tables.1.name')!.blockId, 'z-table');
  });

  it('tracks every declared persistence feature, both table presentations and multiline preambles at emission time', () => {
    const declaration = decodeDialoguePersistence({ profile: 'hsqldb-world/v1', scope: { projectId: 'maps', moduleId: 'main' },
      tables: [{ name: 'visits', columns: 'player VARCHAR(255) PRIMARY KEY, value DOUBLE' }],
      features: ['quests', 'quest-effects', 'memory', 'reputation', 'cooldowns', 'stock', 'stock-purchases', 'paid-activation', 'daily-reward', 'world-state'],
    }).persistence!;
    for (const presentation of ['api', 'visual', 'canonical'] as const) {
      const emitted = emitDialoguePersistenceWithSourceMap(declaration, presentation);
      for (const [index] of declaration.features.entries()) assert.ok(emitted.fragments.some(fragment => fragment.property === 'persistence.features.' + index));
      assert.ok(emitted.fragments.every(fragment => fragment.startChunk >= 0 && fragment.startChunk < fragment.endChunk && fragment.endChunk <= emitted.lines.length));
    }
    const script = fluentParityFixture(); script.preamble.push('local unicode = [=[é\nsecond line]=]');
    const compiled = LuaEmitter.emitWithSourceMap(script);
    const span = compiled.declarationSourceMap.find(item => item.property === 'preamble.1')!;
    assert.equal(span.end.line - span.start.line, 1);
    assert.equal(compiled.lua.split('\n')[span.start.line - 1], 'local unicode = [=[é');
    assert.equal(span.end.column, 'second line]=]'.length + 1);
    assert.ok(compiled.declarationSourceMap.some(item => item.property === 'persistence.tables.0.name'));
  });

  it('rejects forged declaration fragment offsets and invalid document owners', () => {
    const base = lowerScriptDefinition(fluentParityFixture());
    for (const fragment of [
      { property: '', startChunk: 0, endChunk: 1 }, { property: 'variables', startChunk: -1, endChunk: 1 },
      { property: 'variables', startChunk: 0.5, endChunk: 1 }, { property: 'variables', startChunk: 1, endChunk: 1 },
      { property: 'variables', startChunk: 0, endChunk: base.prefix.length + 1 },
      { property: 'variables', startChunk: 0, endChunk: 1, blockId: '' },
    ]) assert.throws(() => compileNativeDialogue({ ...base, declarationFragments: [fragment] }), /INVALID_DECLARATION_SOURCE_FRAGMENT/);
  });

  it('does not infer live display semantics from explicit opaque source and still refuses stolen display ownership', () => {
    const original = lowerGeneratorState(visualParityFixture('live').state, 'opaque neighbors');
    const root = original.nodes.find(node => node.varName === original.rootVar)!;
    const program: NativeDialogueProgram = { ...original,
      hooks: [...original.hooks, { funcName: 'liveValueHook_authored', body: [CUSTOM_HOOK_MARKER,
        'local example = "-- NPCC_DISPLAY_V1 {}"', 'return 0'], opaque: true, sourceKind: 'opaque', resultType: 'integer' }],
      nodes: [...original.nodes.map(node => node === root ? { ...node, choices: [...node.choices, { label: 'Custom', targetVarName: 'custom' }] } : node),
        { varName: 'custom', text: 'Custom', ms: 0, hook: 'liveValueHook_authored', choices: [], reactions: [{ code: 0, target: original.rootVar }] }],
    };
    assert.match(compileNativeDialogue(program).lua, /function liveValueHook_authored\(/);
    const stolen: NativeDialogueProgram = { ...original, hooks: original.hooks.map(hook => ({ ...hook, opaque: true, sourceKind: 'opaque' as const })) };
    assert.throws(() => compileNativeDialogue(stolen), /INVALID_LIVE_VALUE_GRAPH/);
  });

  it('maps every owned construction and shared hook body to block provenance without changing generated Lua', () => {
    const context = visualParityFixture('gravity'), base = lowerGeneratorState(context.state, 'provenance');
    const program: NativeDialogueProgram = { ...base, nodes: base.nodes.map((node, index) => ({ ...node, blockId: 'block-' + index })) };
    const plain = compileNativeDialogue(base), sourced = compileNativeDialogue(program);
    assert.equal(sourced.lua, plain.lua);
    assert.equal(sourced.sourceMap.length, plain.sourceMap.length);
    for (const span of sourced.sourceMap) {
      assert.equal(span.blockId, program.nodes.find(node => node.varName === span.nodeId)!.blockId);
      const original = plain.sourceMap.find(other => other.nodeId === span.nodeId && other.property === span.property)!;
      assert.deepEqual(span.start, original.start); assert.deepEqual(span.end, original.end);
    }
    assert.ok(sourced.sourceMap.some(span => span.property.startsWith('hook.body.') && span.blockId));
    assert.ok(plain.sourceMap.every(span => !Object.hasOwn(span, 'blockId')));
    assert.deepEqual(context.emitLuaWithSourceMap('provenance'), plain);
    const choices: NativeDialogueProgram = { ...program, nodes: program.nodes.map(node => ({ ...node,
      choices: node.choices.map(choice => ({ ...choice, blockId: 'choice-block' })) })) };
    const choiceSpans = compileNativeDialogue(choices).sourceMap.filter(span => span.property.startsWith('choices.'));
    assert.ok(choiceSpans.length > 0); assert.ok(choiceSpans.every(span => span.blockId === 'choice-block'));
    for (const value of ['', null, 4, false]) {
      const invalid = structuredClone(program); Reflect.set(invalid.nodes[0], 'blockId', value);
      assert.throws(() => compileNativeDialogue(invalid), /INVALID_AUTHORING_BLOCK_ID/);
      const invalidChoice = structuredClone(choices); Reflect.set(invalidChoice.nodes[0].choices[0], 'blockId', value);
      assert.throws(() => compileNativeDialogue(invalidChoice), /INVALID_AUTHORING_BLOCK_ID/);
    }
    const broken = createGenerator();
    broken.state.rootVar = broken.makeNode('Root');
    const root = broken.getNode(broken.state.rootVar);
    root.blockId = 'root-block'; root.choices = [{ label: 'Missing', targetVarName: 'absent', blockId: 'broken-choice' }];
    assert.throws(() => broken.emitLuaWithSourceMap('provenance'), (error: Error & { nodeId: string; blockId: string; property: string }) => {
      assert.equal(error.nodeId, root.varName); assert.equal(error.blockId, 'broken-choice');
      assert.equal(error.property, 'choices.0.target'); return true;
    });
    delete root.choices[0].blockId;
    assert.throws(() => broken.emitLuaWithSourceMap('provenance'), (error: Error & { blockId: string }) => error.blockId === 'root-block');
    delete root.blockId;
    assert.throws(() => broken.emitLuaWithSourceMap('provenance'), (error: Error & { blockId?: string }) => error.blockId === undefined);
  });
  it('matches the existing fluent output with source, bindings, state and back links preserved', () => {
    const script = fluentParityFixture();
    const before = lowerScriptDefinition(script);
    const program = lowerScriptDefinition(script);
    const result = compileNativeDialogue(program);
    assert.equal(digest(result.lua), '5a0336e0e4524e02cb56f97f88b76a71e7a9f7510207b3189c125e7e184aa85a');
    assert.equal(result.lua, LuaEmitter.emit(script));
    assert.deepEqual(LuaEmitter.emitWithSourceMap(script), result);
    assert.deepEqual(lowerScriptDefinition(script), before);
    for (const span of result.sourceMap) {
      assert.equal(span.start.line, span.end.line);
      const line = result.lua.split('\n')[span.start.line - 1];
      assert.equal(span.end.column, line.length + 1);
      assert.equal(span.disabled, false);
    }
    assert.ok(result.sourceMap.some(span => span.property === 'choices.0.target'));
    assert.ok(result.sourceMap.some(span => span.property === 'reactions.2.code'));
    assert.ok(result.sourceMap.some(span => span.property === 'marking'));
  });

  it('preserves visual metadata and binding output against independent legacy snapshots', () => {
    const references = {
      gravity: 'aeecfbcfe130cb94bf53444a50185ed75e9c4b6ece755485aab658c3e8dfca5b',
      live: '565ae0727d0aa36c10978be600c400c85bdcb039941f20c0fedd09f652772cfd',
      runtime: '77da4f8fa43eff28f512ca140265541b2ce42e10f8db1587968106461e334abb',
      disabled: 'c5f00c638f118768969dbf47e4e8c346d685c57fe5fe6e6b5966bcb13e01ad1d',
    };
    for (const [kind, expected] of Object.entries(references)) {
      const context = visualParityFixture(kind);
      const before = structuredClone(context.state.nodes);
      const program = lowerGeneratorState(context.state, 'visual-parity');
      const result = compileNativeDialogue(program);
      assert.equal(digest(result.lua), expected, kind);
      assert.deepEqual(context.state.nodes, before);
      assert.equal(context.emitLua('visual-parity'), result.lua);
      assert.ok(result.sourceMap.some(span => span.nodeId === context.state.rootVar && span.property === 'root'));
      assert.equal(result.sourceMap.some(span => span.disabled), kind === 'disabled');
      for (const span of result.sourceMap) {
        const line = result.lua.split('\n')[span.start.line - 1];
        if (span.property.startsWith('hook.body.')) {
          const node = context.state.nodes.find(item => item.varName === span.nodeId)!;
          const body = context.state.hooks.get(node.hook).body[Number(span.property.slice('hook.body.'.length))];
          assert.equal(result.lua.split('\n').slice(span.start.line - 1, span.end.line).join('\n'), '  ' + body);
          assert.equal(span.end.column, ('  ' + body).split('\n').at(-1).length + 1);
        } else {
          assert.ok(line.includes(span.nodeId), 'position must identify its construction statement after multiline source');
          assert.equal(span.start.line, span.end.line);
          assert.equal(span.end.column, line.length + 1);
        }
      }
    }
  });

  it('rejects invalid native profiles and explicit callback types rather than guessing', () => {
    const base = lowerScriptDefinition(fluentParityFixture());
    for (const [key, value, error] of [
      ['presentation', 'invented', /UNSUPPORTED_NATIVE_PRESENTATION/],
      ['validateLiveValues', false, /LIVE_VALUES_NOT_ENABLED/],
    ] as const) {
      const program = structuredClone(base);
      Reflect.set(program, key, value);
      if (key === 'validateLiveValues') Reflect.set(program.nodes[0], 'liveTemplate', 'Value');
      assert.throws(() => compileNativeDialogue(program), error);
    }
    for (const [key, value, error] of [
      ['resultType', 'boolean', /INVALID_NATIVE_HOOK_RESULT_TYPE/],
      ['sourceKind', 'inferred', /INVALID_NATIVE_HOOK_SOURCE_KIND/],
    ] as const) {
      const program = structuredClone(base);
      Reflect.set(program.hooks[0], key, value);
      assert.throws(() => compileNativeDialogue(program), error);
    }
  });

  it('keeps malformed legacy arrays invalid during lowering', () => {
    for (const [key, value, error] of [
      ['body', 'return 0', /body must be/],
      ['parameterNames', 'value', /parameterNames must be/],
      ['params', '12', /arguments must be/],
    ] as const) {
      const script = fluentParityFixture();
      Reflect.set(script.root!.choices[0].target.hook!, key, value);
      assert.throws(() => LuaEmitter.emit(script), error);
    }
    for (const body of [undefined, null, false, 12, {}, 'return 0', [], ['return 0', 12]]) {
      const context = visualParityFixture('gravity');
      const hook = context.state.hooks.values().next().value;
      hook.body = body;
      assert.throws(() => context.emitLua('invalid-body'), /Hook body must be a nonempty array/);
    }
  });

  it('records exact multiline spans and never enables disabled marking statements', () => {
    const program: NativeDialogueProgram = { presentation: 'visual', prefix: ['-- prefix\n-- second'],
      rootVar: 'root', runtimeVariables: new Set(), validateLiveValues: true, hooks: [], nodes: [
        { varName: 'root', text: 'Root', ms: 0, reactions: [], choices: [{ label: 'Draft', targetVarName: { varName: 'draft' } }] },
        { varName: 'draft', text: 'Draft', ms: 0, marking: 'draft-origin', disabled: true, reactions: [], choices: [] },
      ] };
    const result = compileNativeDialogue(program);
    const span = result.sourceMap.find(item => item.nodeId === 'draft' && item.property === 'marking')!;
    assert.equal(span.disabled, true);
    assert.equal(result.lua.split('\n')[span.start.line - 1], '  -- [DISABLED] draft:setEntryMarking("draft-origin")');
    assert.ok(result.sourceMap.some(item => item.property === 'choices.0.target' && item.disabled));
    const multiline = structuredClone(program);
    Reflect.set(multiline.nodes[0], 'text', 'first\nsecond');
    assert.ok(compileNativeDialogue(multiline).sourceMap.every(item => item.start.line <= item.end.line));
  });

  it('maps multiline shared, unused, opaque and disabled hook bodies to their exact emitted physical source', () => {
    for (const disabled of [false, true]) {
      const program: NativeDialogueProgram = { presentation: 'fluent', prefix: ['-- misleading header\n-- return 0'],
        rootVar: 'root', runtimeVariables: new Set(), validateLiveValues: false, hooks: [
          { funcName: 'shared', body: ['local message = [=[first\n]] second]=]', 'return 0'], parameterNames: [],
            opaque: true, sourceKind: 'opaque', resultType: 'integer', disabled, comment: 'first\nsecond' },
          { funcName: 'unused', body: ['return -10'], sourceKind: 'generated', resultType: 'integer' },
        ], nodes: [
          { varName: 'root', text: 'Root', ms: 0, reactions: [], choices: [{ label: 'First', targetVarName: 'first' }, { label: 'Second', targetVarName: 'second' }] },
          { varName: 'first', text: '', ms: 0, hook: 'shared', disabled, reactions: [{ code: 0, target: 'finish' }], choices: [] },
          { varName: 'second', text: '', ms: 0, hook: 'shared', disabled, reactions: [{ code: 0, target: 'finish' }], choices: [] },
          { varName: 'finish', text: 'End', ms: 0, reactions: [], choices: [] },
        ] };
      const result = compileNativeDialogue(program);
      const spans = result.sourceMap.filter(span => span.property.startsWith('hook.body.'));
      assert.equal(spans.length, 4);
      for (const span of spans) {
        assert.equal(span.disabled, disabled);
        assert.ok(['first', 'second'].includes(span.nodeId));
        const index = Number(span.property.slice('hook.body.'.length));
        const expected = '  ' + program.hooks[0].body[index];
        assert.equal(result.lua.split('\n').slice(span.start.line - 1, span.end.line).join('\n'), expected);
        assert.equal(span.end.column, expected.split('\n').at(-1)!.length + 1);
        assert.equal(span.start.column, 1);
        assert.ok(span.start.line < result.lua.split('\n').findIndex(line => line.startsWith('function create(')) + 1);
      }
      assert.deepEqual(spans.filter(span => span.nodeId === 'first').map(span => span.start),
        spans.filter(span => span.nodeId === 'second').map(span => span.start));
      assert.equal(spans.filter(span => span.nodeId === 'first')[0].end.line - spans[0].start.line, 1);
      assert.deepEqual(compileNativeDialogue(program), result);
      const reserved = structuredClone(program);
      Reflect.set(reserved.nodes[3], 'varName', 'end');
      assert.throws(() => compileNativeDialogue(reserved), /Invalid Lua identifier: end/);
      if (!disabled) {
        const mixed = structuredClone(program);
        Reflect.set(mixed.nodes[2], 'disabled', true);
        assert.ok(compileNativeDialogue(mixed).sourceMap.filter(span => span.property.startsWith('hook.body.')).every(span => !span.disabled),
          'an enabled shared definition stays enabled even for its disabled owner');
      } else {
        const invalid = structuredClone(program);
        Reflect.set(invalid.nodes[1], 'disabled', false);
        assert.throws(() => compileNativeDialogue(invalid), /Disabled hook on active node/);
      }
    }
  });
});
