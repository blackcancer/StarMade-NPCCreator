import assert from 'node:assert/strict';
import luaparse from 'luaparse';
import { compileDialogue, type DialogueIR } from '../src/core/DialogueIR.js';
import { createDialogueConditionAuthoringHook } from '../src/core/DialogueConditionAuthoring.js';
import { emitResultGuard } from '../src/emitter/HookResultGuard.js';
import { importProjectLua } from '../src/project/ProjectLuaImport.js';
import { projectLuaConditions } from '../src/project/ProjectLuaConditions.js';
import { loadNpcProject, projectDialogueIR, serializeNpcProject } from '../src/project/NpcProject.js';
import { PROJECT_LIMITS, projectSchema, projectShapeDiagnostics } from '../src/project/ProjectSchema.js';
import type { ProjectTargets } from '../src/project/ProjectTypes.js';
import { performanceCorpus, PERFORMANCE_TIERS, PERFORMANCE_TOPOLOGIES } from './performance/corpus.mjs';

const targets: ProjectTargets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
const importSource = (source: string) => {
  let next = 0;
  return importProjectLua(source, 'Scale import', targets, () => 'scaled-' + ++next);
};
const small: DialogueIR = { version: 1, name: 'Condition import', root: 'root', nodes: [
  { id: 'root', kind: 'text', text: 'Root', duration: 0, choices: [], condition: { kind: 'constant', value: true },
    reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] },
  { id: 'yes', kind: 'text', text: 'Yes', duration: 1, choices: [] },
  { id: 'no', kind: 'text', text: 'No', duration: 2, choices: [] },
] };

function compareGraph(expected: DialogueIR, actual: DialogueIR) {
  const original = new Map(expected.nodes.map(node => [node.id, node]));
  const nodes = new Map(actual.nodes.map(node => [node.id, node]));
  const texts = new Map(actual.nodes.map(node => [node.text, node]));
  assert.equal(actual.nodes.length, expected.nodes.length);
  assert.equal(texts.size, expected.nodes.length);
  assert.equal(nodes.get(actual.root)!.text, original.get(expected.root)!.text);
  for (const expectedNode of expected.nodes) {
    const node = texts.get(expectedNode.text)!;
    assert.equal(node.duration, expectedNode.duration);
    assert.deepEqual(node.condition, expectedNode.condition);
    assert.deepEqual(node.choices.map(choice => ({ label: choice.label, target: nodes.get(choice.target)!.text })),
      expectedNode.choices.map(choice => ({ label: choice.label, target: original.get(choice.target)!.text })));
    assert.deepEqual((node.reactions ?? []).map(edge => ({ code: edge.code, target: nodes.get(edge.target)!.text })),
      (expectedNode.reactions ?? []).map(edge => ({ code: edge.code, target: original.get(edge.target)!.text })));
  }
}

describe('Complete bounded graph project admission', function () {
  this.timeout(180000);
  for (const size of PERFORMANCE_TIERS) for (const topology of PERFORMANCE_TOPOLOGIES) {
    it(`preserves the whole project and its independent text identities: ${topology}/${size}`, () => {
      const expected = performanceCorpus(size, topology), compiled = compileDialogue(expected);
      assert.deepEqual(compiled.diagnostics, []); assert.ok(compiled.lua);
      const result = importSource(compiled.lua);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
      assert.deepEqual(result.diagnostics, []);
      const project = result.project, dialogue = project.semantics.dialogues[0].id;
      compareGraph(expected, projectDialogueIR(project, dialogue).ir!);
      const choiceCount = expected.nodes.reduce((sum, node) => sum + node.choices.length, 0);
      assert.equal(project.semantics.choices.length, choiceCount);
      assert.equal(project.semantics.texts.length, size + choiceCount);
      assert.equal(new Set(project.semantics.texts.map(value => value.id)).size, size + choiceCount);
      const restored = loadNpcProject(serializeNpcProject(project));
      assert.deepEqual(restored.diagnostics, []); assert.ok(restored.project);
      compareGraph(expected, projectDialogueIR(restored.project, dialogue).ir!);
      assert.equal(restored.project.preservation.originals.at(-1)!.source, compiled.lua);
      if (topology === 'shared') {
        const choices = project.semantics.choices.filter(choice => project.semantics.texts.find(value => value.id === choice.textRef)!.values.en === 'Return');
        assert.equal(choices.length, Math.ceil(size / 2));
        assert.equal(new Set(choices.map(choice => choice.textRef)).size, choices.length, 'equal labels do not merge their ownership');
      }
    });
  }

  it('admits only complete canonical condition functions and their matching result guards', () => {
    const source = compileDialogue(small).lua!;
    compareGraph(small, projectDialogueIR(importSource(source).project, 'scaled-3').ir!);
    const mutants = [
      source.replace('if true then return 0 end', 'if true then return -1 end'),
      source.replace('function condition_entry_1(dialogObject)', 'function condition_entry_1(other)'),
      source.replace('if not _ok then error(', 'if false then error('),
      source.replace('_result == -1', '_result == -2'),
      source.replace('pcall(condition_', 'pcall(missing_'),
      source.replace(/(hook_instance_\d+ = luajava.newInstance\([^\n]+), \{\}\)/, '$1, {1})'),
      source.replace(/(:setHook\([^\n]+\))/, '$1\n  missing:setHook(unknown)'),
      source.replace(/(:addReaction\([^,]+), -1,/, '$1, 0.5,'),
      source.replace(/(:addReaction\([^,]+), -1,/, '$1, "no",'),
      source.replace(/(:addReaction\([^,]+), -1,/, '$1, -2147483649,'),
      source.replace(/:addReaction\(hook_instance_\d+,/, ':addReaction(unknown,'),
      source.replace(/([^\n]+:setHook\([^\n]+\))/, '$1\n$1'),
      source.replace(/[^\n]+:addReaction\([^\n]+, -1,[^\n]+\)\n/, ''),
      source.replace(/[^\n]+:setHook\([^\n]+\)\n/, ''),
      source.replace(/[^\n]+:addReaction\([^\n]+\)\n/g, ''),
      source.replace('return dSys', 'local unused = luajava.newInstance("org.schema.game.common.data.player.dialog.DialogTextEntryHookLua", "__npc_result_0", {})\n return dSys'),
      source + '\nfunction extra(dialogObject) os.execute("never") end\n',
      source.replace('function create(dialogObject, bindings)', 'function other(dialogObject, bindings)'),
      source + '\nfunction create(dialogObject, bindings) end\n',
    ];
    for (const mutant of mutants) {
      assert.notEqual(mutant, source, 'every mutation must change actual emitted source');
      const result = importSource(mutant);
      assert.equal(result.supported, false, mutant);
      assert.equal(result.project.preservation.originals[0].source, mutant);
      assert.equal(result.project.semantics.nodes[0].kind, 'opaque');
    }
  });

  it('keeps collection admission finite without changing unrelated budgets or deduplicating texts', () => {
    const schema: any = projectSchema();
    assert.equal(schema.properties.semantics.properties.texts.maxItems, 2 * PROJECT_LIMITS.entities);
    assert.equal(schema.properties.semantics.properties.nodes.maxItems, PROJECT_LIMITS.entities);
    assert.equal(schema.properties.semantics.properties.choices.maxItems, PROJECT_LIMITS.entities);
    const project: any = structuredClone(importSource(compileDialogue(small).lua!).project);
    project.semantics.texts = Array.from({ length: PROJECT_LIMITS.texts }, (_, index) => ({
      id: 'text-' + index, key: 'text-' + index, values: { en: 'Equal label' }, placeholders: [],
    }));
    assert.deepEqual(projectShapeDiagnostics(project), []);
    project.semantics.texts.push({ id: 'too-many', key: 'too-many', values: { en: '' }, placeholders: [] });
    assert.ok(projectShapeDiagnostics(project).some(issue => issue.code === 'PROJECT_COLLECTION_LIMIT' && issue.property === 'semantics.texts'));
    assert.equal(PROJECT_LIMITS.bytes, 32 * 1024 * 1024);
    assert.equal(PROJECT_LIMITS.objects, 200000); assert.equal(PROJECT_LIMITS.depth, 512);
  });

  it('does not trust a scale marker in comments for diagnostic source coordinates', () => {
    const source = '-- NPCC_ITERATIVE_GRAPH_RUNTIME_V1\nfunction create(dialogObject, bindings)\n local a = 1\nend';
    const result = importSource(source);
    assert.equal(result.supported, false);
    const range = /^original\[(\d+):(\d+)\]$/.exec(result.diagnostics[0].property)!;
    assert.ok(range); assert.equal(source.slice(Number(range[1]), Number(range[2])), 'local a = 1');
  });
});

describe('Canonical condition function ownership', () => {
  const predicate = ['function predicate(dialogObject)', ...createDialogueConditionAuthoringHook({ kind: 'constant', value: false }, 'if').body, 'end'].join('\n');
  const guard = emitResultGuard('__npc_result_0', 'predicate', [0, -1]).join('\n');
  const registry = (source: string) => projectLuaConditions(luaparse.parse(source, { luaVersion: '5.2', ranges: true }).body as any, source);
  it('requires every canonical declaration to be used, and resolves only intact guarded conditions', () => {
    const reader = registry(predicate + '\n' + guard);
    assert.throws(() => reader.finish(), /LUA_UNUSED_FUNCTION/);
    assert.deepEqual(reader.resolve('__npc_result_0', [0, -1]), { kind: 'constant', value: false });
    reader.finish();
    assert.throws(() => reader.resolve('unknown', [0, -1]), /LUA_UNSUPPORTED_CONDITION_GUARD/);
    assert.throws(() => registry(guard).resolve('__npc_result_0', [0, -1]), /LUA_UNKNOWN_CONDITION/);
  });
  it('rejects forged, local, duplicate, differently owned and unused functions', () => {
    for (const source of [
      predicate.replace('function predicate', 'local function predicate'),
      predicate.replace('function predicate', 'function module.predicate'),
      predicate.replace('function predicate', 'function create'),
      predicate + '\n' + predicate,
      guard + '\n' + guard,
      predicate.replace('predicate(dialogObject)', 'predicate(other)'),
      predicate.replace('\nend', '\n-- injected\nend'),
      'function untyped(dialogObject)\n return 0\nend',
      'function __npc_result_0(dialogObject, ...)\n return 0\nend',
      'function __npc_result_0(dialogObject, ...)\n local result = false\nend',
      'function __npc_result_0(dialogObject, ...)\n local result = pcall()\nend',
      'function __npc_result_0(dialogObject, ...)\n local result = pcall("predicate")\nend',
      'function __npc_result_0(dialogObject, ...)\n local result = other.pcall(predicate)\nend',
    ]) assert.throws(() => registry(source), /LUA_UNSUPPORTED_TOP_LEVEL/);
  });
});
