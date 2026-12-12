import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { compileDialogue } from '../src/core/DialogueIR.js';
import { normalizeNativeConstruction } from '../src/emitter/NativeConstructionImport.js';
import { emitNativeScaleRuntime } from '../src/emitter/NativeScaleRuntime.js';
import { nativeConstructionIsScaled, nativeConstructionReference } from '../src/emitter/NativeConstructionLayout.js';
import { dialogueFromGenerator } from '../src/core/DialogueAdapters.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { performanceCorpus, PERFORMANCE_TIERS, PERFORMANCE_TOPOLOGIES } from './performance/corpus.mjs';

registerAllBlocks(Blockly);

const definition = (id: string, text: string) => ({ type: 'npc_graph_node', fields: { TEXT: text, MS: 0 }, data: JSON.stringify({ graphNodeId: id }) });
const linkedChoice = (target: string) => ({ type: 'npc_graph_choice', fields: { LABEL: 'Go', TARGET: target } });
const linkedWorkspace = () => {
  const root = { ...definition('start', 'Start'), inputs: { CHOICES: { block: linkedChoice('end') } } };
  const end = { ...definition('end', 'End'), inputs: { CHOICES: { block: linkedChoice('start') } } };
  return { blocks: { languageVersion: 0, blocks: [
    { type: 'npc_graph_root', fields: { PROJECT_ID: 'linked', MODULE_ID: 'main' }, inputs: { ENTRY: { block: root } } }, end,
  ] } };
};

describe('Explicit graph ownership', () => {
  it('retains cyclic identity and keeps derived bookkeeping out of business authority', () => {
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(linkedWorkspace(), workspace);
      const compiled = compileWorkspace(workspace, 'links');
      assert.equal(compiled.state.nodes.length, 2);
      assert.equal(compiled.state.nodes[1].choices[0].targetVarName, compiled.state.rootVar);
      const original = dialogueFromGenerator(compiled.state, 'links');
      assert.deepEqual(original.diagnostics, []);
      const derived = { ...compiled.state, nodeIndex: new Map([['fake', { text: 'Not authoritative' }]]),
        graphDefinitions: new Map(), graphReservations: new Map(), graphPending: [], graphPlaceholders: new Map() };
      assert.deepEqual(dialogueFromGenerator(derived, 'links'), original);
      assert.ok(dialogueFromGenerator({ ...derived, unexpectedFeature: true }, 'links').diagnostics.some(d => d.property === 'unexpectedFeature'));
    } finally { workspace.dispose(); }
  });

  it('rejects unresolved, duplicated, malformed and nested definitions without mutating input', () => {
    for (const kind of ['missing', 'duplicate', 'malformed', 'nested', 'missing-root', 'unsupported'] as const) {
      const state: any = linkedWorkspace();
      const root = state.blocks.blocks[0], end = state.blocks.blocks[1];
      const errors = { missing: /UNKNOWN_GRAPH_TARGET/, duplicate: /INVALID_GRAPH_DEFINITION/, malformed: /INVALID_GRAPH_DEFINITION/,
        nested: /NESTED_GRAPH_DEFINITION/, 'missing-root': /MISSING_GRAPH_ROOT/, unsupported: /UNSUPPORTED_GRAPH_DEFINITION/ };
      switch (kind) {
        case 'missing': root.inputs.ENTRY.block.inputs.CHOICES.block.fields.TARGET = 'missing'; break;
        case 'duplicate': end.data = JSON.stringify({ graphNodeId: 'start' }); break;
        case 'malformed': end.data = JSON.stringify({ graphNodeId: 'bad-name' }); break;
        case 'nested': root.inputs.ENTRY.block.inputs.CHOICES.block = { type: 'npc_choice', inputs: { ACTIONS: { block: end } } }; state.blocks.blocks.pop(); break;
        case 'missing-root': delete root.inputs; break;
        case 'unsupported': state.blocks.blocks[1] = { type: 'npc_lua_var', fields: { NAME: 'draft' }, data: end.data }; break;
      }
      const snapshot = JSON.stringify(state), workspace = new Blockly.Workspace();
      try {
        Blockly.serialization.workspaces.load(state, workspace);
        assert.throws(() => compileWorkspace(workspace, 'invalid link'), errors[kind]);
        assert.equal(JSON.stringify(state), snapshot);
      } finally { workspace.dispose(); }
    }
  });
});

describe('Bounded native construction and shallow graph imports', function () {
  this.timeout(180000);

  for (const size of PERFORMANCE_TIERS) for (const topology of PERFORMANCE_TOPOLOGIES) {
    it(`round-trips every node and ordered edge through real Blockly: ${topology}/${size}`, () => {
      const input = performanceCorpus(size, topology);
      const compiled = compileDialogue(input);
      assert.deepEqual(compiled.diagnostics, []);
      assert.ok(compiled.lua);
      assert.match(compiled.lua, /NPCC_ITERATIVE_GRAPH_RUNTIME_V1/);
      assert.doesNotMatch(normalizeNativeConstruction(compiled.lua), /__npc_graph|__npcScaleFactory|NPCC_ITERATIVE_GRAPH_RUNTIME_V1/);
      const parsed = parseLuaToBlocklyState(compiled.lua);
      assert.equal(parsed.npcImport.source, compiled.lua);
      assert.deepEqual(parsed.npcImport.issues, []);
      const workspace = new Blockly.Workspace();
      try {
        Blockly.serialization.workspaces.load(parsed, workspace);
        const generated = compileWorkspace(workspace, input.name);
        assert.equal(generated.state.nodes.length, size, 'no omitted, synthesized or duplicated business nodes');
        const nodes = new Map(generated.state.nodes.map(node => [node.varName, node]));
        const texts = new Map(generated.state.nodes.map(node => [node.text, node]));
        assert.equal(texts.size, size, 'bijection, not just matching edge counts');
        assert.equal(nodes.get(generated.state.rootVar).text, input.nodes[0].text);
        const original = new Map(input.nodes.map(node => [node.id, node]));
        for (const expected of input.nodes) {
          const actual = texts.get(expected.text);
          assert.equal(actual.ms, expected.duration);
          assert.deepEqual(actual.choices.map(choice => ({ label: choice.label, target: nodes.get(choice.targetVarName).text })),
            expected.choices.map(choice => ({ label: choice.label, target: original.get(choice.target).text })));
          assert.deepEqual(actual.reactions.map(reaction => ({ code: reaction.code, target: nodes.get(reaction.target).text })),
            (expected.reactions ?? []).map(reaction => ({ code: reaction.code, target: original.get(reaction.target).text })));
          assert.deepEqual(actual.condition, expected.condition);
        }
        assert.equal(new Set(generated.sourceMap.map(span => span.nodeId)).size, size);
        const reparsed = parseLuaToBlocklyState(generated.lua);
        assert.deepEqual(reparsed.npcImport.issues, []);
        assert.equal(reparsed.npcImport.source, generated.lua);
      } finally { workspace.dispose(); }
    });
  }
});

describe('Closed scaled-construction inverse', () => {
  const runtime = emitNativeScaleRuntime();
  const declaration = 'local __npc_graph = { nodes = {}, hooks = {}, messages = {} }';
  const adapter = 'factory = __npcScaleFactory(dSys, factory, dialogObject, bindings)';
  const node = '__npc_graph.nodes.a = luajava.newInstance(TextEntry, "__npc_graph.nodes.literal", 0)';
  const source = `${runtime}\nfunction create(dialogObject, bindings)\n${adapter}\n${declaration}\n;(function()\n${node}\nfactory:setRootEntry(__npc_graph.nodes.a)\nend)()\ndSys:add(factory)\nreturn dSys\nend`;

  it('shares the construction boundary and stable references between adapters', () => {
    assert.equal(nativeConstructionIsScaled(122, 0, 0, false, false), false);
    assert.equal(nativeConstructionIsScaled(123, 0, 0, false, false), true);
    assert.equal(nativeConstructionIsScaled(120, 1, 0, true, true), true);
    for (const kind of ['nodes', 'hooks', 'messages'] as const) {
      assert.equal(nativeConstructionReference(kind, 'a', false), 'a');
      assert.equal(nativeConstructionReference(kind, 'a', true), `__npc_graph.${kind}.a`);
    }
  });

  it('accepts CRLF runtime bytes once and preserves user line endings outside it', () => {
    const windows = source.replaceAll('\n', '\r\n');
    assert.equal(normalizeNativeConstruction(windows), normalizeNativeConstruction(source).replaceAll('\n', '\r\n'));
    assert.throws(() => normalizeNativeConstruction(runtime + windows), /INVALID_SCALED_NATIVE_CONSTRUCTION/);
    assert.throws(() => normalizeNativeConstruction(windows.replace('SCALE_UNKNOWN_ROOT_INVOCATION', 'ALTERED')), /INVALID_SCALED_NATIVE_CONSTRUCTION/);
  });

  it('keeps authored strings/comments and ordinary source unchanged', () => {
    assert.equal(normalizeNativeConstruction('function create(dialogObject, bindings) return "plain" end'), 'function create(dialogObject, bindings) return "plain" end');
    const ordinary = 'function create(dialogObject, bindings) return "__npc_graph" end';
    assert.equal(normalizeNativeConstruction(ordinary), ordinary);
    const result = normalizeNativeConstruction(source.replace(node, '-- __npc_graph.nodes.comment\n' + node));
    assert.match(result, /local a = luajava.newInstance\(TextEntry, "__npc_graph.nodes.literal", 0\)/);
    assert.match(result, /-- __npc_graph.nodes.comment/);
    assert.match(result, /factory:setRootEntry\(a\)/);
    assert.doesNotMatch(result, /npccHandler|;\(function/);
    assert.match(normalizeNativeConstruction(source.replace(';(function()', ';\n(function()')), /factory:setRootEntry\(a\)/);
  });

  it('normalizes exact owned captures, message/hook references and post-construction wait binding', () => {
    const additions = [
      '__npc_graph.messages.message = dialogObject:format("Reading")',
      '__npc_values.bound_1 = {__npc_graph.messages.message}',
      'bindings:put("owned", function(dialog) return hook(dialog, __npc_graph.messages.message) end)',
      '__npc_graph.hooks.h = luajava.newInstance(HookLua, "owned", {})',
      '__npc_graph.nodes.a:setHook(__npc_graph.hooks.h)',
      '__npc_graph.nodes.a:addReaction(__npc_graph.hooks.h, 0, __npc_graph.nodes.a)',
      '__npc_graph.nodes.a:add(__npc_graph.nodes.a, "Again")',
      '__npc_graph.nodes.a:setEntryMarking("marked")',
    ].join('\n');
    const changed = source.replace(node, node + '\n' + additions)
      .replace('return dSys', '_npcWaitBindEntry(__npc_graph.nodes.a, bindings, __npc_graph.hooks.h)\nreturn dSys');
    const normalized = normalizeNativeConstruction(changed);
    assert.match(normalized, /local message = dialogObject:format\("Reading"\)/);
    assert.match(normalized, /__npc_values.bound_1 = \{message\}/);
    assert.match(normalized, /return hook\(dialog, message\) end/);
    assert.match(normalized, /a:addReaction\(h, 0, a\)/);
    assert.match(normalized, /_npcWaitBindEntry\(a, bindings, h\)/);
  });

  it('parses disabled payloads without treating their text as executable or altering literals', () => {
    const changed = source.replace(node, node + '\n-- [DISABLED] __npc_graph.nodes.draft = luajava.newInstance(TextEntry, "__npc_graph.nodes.literal", 0)\n-- [DISABLED] __npc_graph.nodes.a:add(__npc_graph.nodes.draft, "Draft")');
    const normalized = normalizeNativeConstruction(changed);
    assert.match(normalized, /-- \[DISABLED\] local draft = luajava.newInstance\(TextEntry, "__npc_graph.nodes.literal", 0\)/);
    assert.match(normalized, /-- \[DISABLED\] a:add\(draft, "Draft"\)/);
    assert.throws(() => normalizeNativeConstruction(source.replace(node, node + '\n-- [DISABLED] a = 1; b = 2')), /INVALID_SCALED_NATIVE_CONSTRUCTION/);
  });

  it('refuses forged runtime boundaries, aliases, adapters and helper statements', () => {
    const mutations = [
      source.replace(runtime, ''), source.replace(runtime, runtime.replace('SCALE_UNKNOWN_ROOT_INVOCATION', 'ALTERED')),
      source.replace(runtime, runtime + '\n' + runtime),
      source.replace(runtime, '--[==[\n' + runtime + '\n]==]'),
      source.replace(runtime, 'local hidden = [==[\n' + runtime + '\n]==]'),
      source + '\nfunction create() end', source.replace('function create(dialogObject, bindings)', 'function other(dialogObject, bindings)'),
      source.replace(declaration, declaration + '\n' + declaration),
      source.replace(declaration, 'local __npc_graph, other = {}, {}'),
      source.replace(declaration, 'local __npc_graph = nil'),
      source.replace(declaration, declaration.replace('hooks = {}', 'hooks = {x = 1}')),
      source.replace(declaration, declaration.replace('messages = {}', 'wrong = {}')),
      source.replace(declaration, declaration.replace('nodes = {},', 'nodes = {}, -- [DISABLED] __npc_graph.nodes.draft = 1\n')),
      source.replace(adapter, ''), source.replace(adapter, adapter + '\n' + adapter),
      source.replace(adapter, adapter.replace('bindings)', 'bindings, 1)')),
      source.replace(adapter, adapter.replace('dSys, factory', 'factory, dSys')),
      source.replace(adapter + '\n' + declaration, declaration + '\n' + adapter),
      source.replace(node, node + '\n' + node), source.replace('function()\n', 'function(parameter)\n'),
      source.replace('end)()', 'end)(1)'), source.replace(node + '\nfactory:setRootEntry(__npc_graph.nodes.a)', ''),
      source.replace(node + '\nfactory:setRootEntry(__npc_graph.nodes.a)', 'return 1'),
      source.replace(node, node + '\n' + Array(32).fill('bindings:put("x", "value")').join('\n')),
      ...['x = 1', 'x, y = 1, 2', '__npc_values.other = {}', '__npc_graph.wrong.a = {}',
        'local extra = 1', 'x()', 'bindings.put("x", "y")', 'bindings:remove("x")',
        'factory:create()', '__npc_graph.nodes.a:unknown()', '__npc_graph.hooks.a:add()', 'unknown:add()']
        .map(statement => source.replace(node, statement)),
    ];
    for (const changed of mutations) assert.throws(() => normalizeNativeConstruction(changed), /INVALID_SCALED_NATIVE_CONSTRUCTION/);
    assert.throws(() => normalizeNativeConstruction('__npc_graph +'), /unexpected|expected/);
    assert.throws(() => normalizeNativeConstruction(source.replace(node, 'x = x + 1\n'.repeat(51000))), /SCALED_NATIVE_AST_LIMIT/);
  });
});
