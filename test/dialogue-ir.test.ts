import assert from 'node:assert/strict';
import { compileDialogue, validateDialogue, type DialogueIR } from '../src/core/DialogueIR.js';
import { DialogNode, ScriptDefinition, LuaEmitter } from '../src/index.js';

const project = (): DialogueIR => ({ version: 1, name: 'shared', root: 'npc/root', nodes: [
  { id: 'npc/root', kind: 'text', text: 'Hello {entity}', duration: 0, choices: [{ label: 'Go', target: 'npc/end' }] },
  { id: 'npc/end', kind: 'text', text: '', duration: 2000, choices: [{ label: 'Back', target: 'npc/root' }] },
] });

describe('Shared navigation IR', () => {
  it('compiles stable non-Lua IDs, back links, empty text and source locations without a browser', () => {
    const result = compileDialogue(project());
    assert.equal(result.diagnostics.length, 0);
    assert.match(result.lua!, /factory:setRootEntry\(entry_1\)/);
    assert.match(result.lua!, /entry_1:add\(entry_0, dialogObject:format\("Go"\)\)/);
    assert.match(result.lua!, /entry_0:add\(entry_1, dialogObject:format\("Back"\)\)/);
    const declarations = result.sourceMap.filter(span => span.property === 'text');
    for (const span of declarations) {
      assert.match(result.lua!.split('\n')[span.line - 1], /local entry_\d = luajava.newInstance/);
      assert.equal(span.property, 'text');
    }
    assert.deepEqual(declarations.map(s => s.nodeId).sort(), ['npc/end', 'npc/root']);
    assert.equal(result.sourceMap.length, 9);
    assert.deepEqual(result.sourceMap.map(span => span.property).sort(), [
      'text', 'text', 'duration', 'duration', 'root',
      'choices.0.label', 'choices.0.target', 'choices.0.label', 'choices.0.target',
    ].sort());
    for (const span of result.sourceMap) {
      assert.ok(project().nodes.some(node => node.id === span.nodeId));
      assert.equal(span.line, span.start.line);
      assert.equal(span.disabled, false);
      assert.equal(span.start.column, 1);
      assert.equal(span.end.column, result.lua!.split('\n')[span.end.line - 1].length + 1);
    }
  });

  it('is deterministic across declaration ordering, isolated and does not mutate inputs', () => {
    const input = project();
    const snapshot = JSON.stringify(input);
    const before = compileDialogue(input);
    assert.deepEqual(compileDialogue({ ...input, nodes: [...input.nodes].reverse() }), before);
    compileDialogue({ version: 1, name: 'other', root: 'x', nodes: [{ id: 'x', kind: 'text', text: 'Other', duration: 1, choices: [] }] });
    assert.deepEqual(compileDialogue(input), before);
    assert.equal(JSON.stringify(input), snapshot);
  });

  it('matches the qualified fluent backend for the same graph and preserves hostile text as data', () => {
    const input = project();
    const script = new ScriptDefinition({ name: input.name });
    const root = new DialogNode('entry_1', input.nodes[0].text, 0);
    const end = new DialogNode('entry_0', '', 2000);
    root.addChoice('Go', end);
    end.addChoice('Back', root);
    script.root = root;
    assert.equal(compileDialogue(input).lua, LuaEmitter.emit(script));
    const hostile = { ...input, root: '__proto__', nodes: [{ id: '__proto__', kind: 'text' as const,
      text: '\"\\nend; os.exit(); --', duration: 0, choices: [] }] };
    assert.match(compileDialogue(hostile).lua!, /os\.exit/);
    assert.equal(compileDialogue(hostile).diagnostics.length, 0);
    const misleadingHeader = { ...input, name: 'Header\n  local entry_0 = luajava.newInstance("fake")\n' };
    const mapped = compileDialogue(misleadingHeader);
    for (const span of mapped.sourceMap) {
      assert.ok(span.line > mapped.lua!.split('\n').findIndex(line => line.startsWith('function create(')) + 1,
        'source locations must identify executable declarations, not header text');
    }
  });

  it('reports invalid version, names, roots and unsupported effects instead of compiling', () => {
    for (const input of [
      { ...project(), version: 2 }, { ...project(), name: '' }, { ...project(), name: 42 }, { ...project(), root: 'missing' },
      { ...project(), nodes: [{ ...project().nodes[0], kind: 'customLua' }] },
    ]) {
      const result = compileDialogue(input as DialogueIR);
      assert.equal(result.lua, null);
      assert.deepEqual(result.sourceMap, []);
      assert.ok(result.diagnostics.length);
      assert.ok(result.diagnostics.every(d => d.severity === 'error'));
    }
  });

  it('diagnoses malformed IDs, duplicate nodes, text, duration, targets and labels precisely', () => {
    const root = project().nodes[0];
    for (const [node, code, property] of [
      [{ ...root, id: '' }, 'INVALID_NODE_ID', 'id'],
      [{ ...root, id: 42 }, 'INVALID_NODE_ID', 'id'],
      [{ ...root, text: 42 }, 'INVALID_TEXT', 'text'],
      [{ ...root, text: '{name}'.repeat(6) }, 'NATIVE_PLACEHOLDER_LIMIT', 'text'],
      [{ ...root, duration: -1 }, 'INVALID_DURATION', 'duration'],
      [{ ...root, duration: NaN }, 'INVALID_DURATION', 'duration'],
      [{ ...root, choices: [{ label: 12, target: 'npc/end' }] }, 'INVALID_CHOICE_LABEL', 'choices.0.label'],
      [{ ...root, choices: [{ label: '{self}'.repeat(6), target: 'npc/end' }] }, 'NATIVE_PLACEHOLDER_LIMIT', 'choices.0.label'],
      [{ ...root, choices: [{ label: 'bad', target: 'absent' }] }, 'UNKNOWN_TARGET', 'choices.0.target'],
    ] as const) {
      const input = { ...project(), nodes: [node, project().nodes[1]] };
      assert.ok(validateDialogue(input as DialogueIR).some(d => d.code === code && d.property === property));
    }
    assert.ok(validateDialogue({ ...project(), nodes: [...project().nodes, root] }).some(d => d.code === 'DUPLICATE_NODE'));
    const unreachable = { ...root, id: 'draft', choices: [] };
    assert.ok(validateDialogue({ ...project(), nodes: [...project().nodes, unreachable] }).some(d => d.code === 'UNREACHABLE_NODE' && d.nodeId === 'draft'));
  });

  it('keeps unsupported engine limits as blocking diagnostics', () => {
    const nodes = Array.from({ length: 197 }, (_, i) => ({ id: String(i), kind: 'text' as const, text: 'x', duration: 0,
      choices: i === 196 ? [] : [{ label: 'Next', target: String(i + 1) }] }));
    const result = compileDialogue({ version: 1, name: 'limit', root: '0', nodes });
    assert.equal(result.lua, null);
    assert.equal(result.diagnostics[0].code, 'NATIVE_CREATE_LOCAL_LIMIT');
    assert.equal(result.diagnostics[0].property, 'nodes');
    const boundary = nodes.slice(0, 196).map((node, i) => ({ ...node, choices: i === 195 ? [] : node.choices }));
    assert.equal(compileDialogue({ version: 1, name: 'boundary', root: '0', nodes: boundary }).diagnostics.length, 0);
  });

  it('rejects unknown effect or metadata fields instead of silently discarding them', () => {
    for (const [input, property] of [
      [{ ...project(), customLua: 'return 0' }, 'customLua'],
      [{ ...project(), nodes: [{ ...project().nodes[0], hook: 'pay' }, project().nodes[1]] }, 'hook'],
      [{ ...project(), nodes: [{ ...project().nodes[0], choices: [{ label: 'Go', target: 'npc/end', price: 500 }] }, project().nodes[1]] }, 'choices.0.price'],
    ] as const) {
      const result = compileDialogue(input);
      assert.equal(result.lua, null);
      assert.ok(result.diagnostics.some(d => d.code === 'UNSUPPORTED_PROPERTY' && d.property === property));
    }
  });
});
