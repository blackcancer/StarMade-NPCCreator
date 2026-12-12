import assert from 'node:assert/strict';
import { compileDialogue, validateDialogue, type DialogueIR } from '../src/core/DialogueIR.js';
import { DialogNode, ScriptDefinition, LuaEmitter } from '../src/index.js';
import { createHash } from 'node:crypto';
import { decodeDialoguePersistence } from '../src/db/DialoguePersistence.js';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';

/** Independent pre-removal byte/map controls across the canonical lowering families. */
export function nativeLoweringFixtures(): Record<string, DialogueIR> {
  const persistence = decodeDialoguePersistence({ profile: 'hsqldb-world/v1', scope: { projectId: 'lowering', moduleId: 'npc' },
    features: ['memory', 'daily-reward'], tables: [{ name: 'visits', columns: 'player VARCHAR(255) PRIMARY KEY, value DOUBLE' }] }).persistence!;
  const routes = (codes: number[], target = 'done') => codes.map(code => ({ code, target }));
  const done = { id: 'done', kind: 'text' as const, text: 'Done "quoted"\n{self}', duration: 17, choices: [] };
  const custom = { name: 'sharedCustom', body: ['local literal = [=[unchanged\n  indentation]=]', 'return 0'],
    parameters: [{ name: 'amount', value: 0 }], contract: {
      effects: [{ resource: 'custom' as const, scope: 'dialog' as const, access: 'read' as const }], capabilities: ['custom.literal'],
      results: [{ code: 0, meaning: 'completed', classification: 'success' as const }], completion: 'return-only' as const, retry: 'never' as const } };
  return {
    navigation: project(),
    native: { version: 1, name: 'native lowering', root: 'root', nodes: [
      { id: 'root', kind: 'text', text: 'Root', duration: 0, choices: [{ label: 'Second', target: 'z' }, { label: 'First', target: 'a' }] },
      { id: 'a', kind: 'text', text: '...', duration: 0, choices: [], action: { kind: 'gravity', active: true }, reactions: routes([0, 1, -1]) },
      { id: 'z', kind: 'text', text: '...', duration: 1, choices: [], action: { kind: 'gravity', active: false }, reactions: routes([-1, 1, 0]) }, done,
    ] },
    greeting: { version: 1, name: 'greeting lowering', root: 'root', nodes: [
      { id: 'root', kind: 'text', text: 'Select', duration: 0, choices: [], condition: { kind: 'constant', value: true },
        reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] },
      { id: 'yes', kind: 'text', text: 'Yes', duration: 0, choices: [{ label: 'Next', target: 'done' }] },
      { id: 'no', kind: 'text', text: 'No', duration: 42, choices: [{ label: 'Next', target: 'done' }] }, done,
    ] },
    custom: { version: 1, name: 'custom lowering', root: 'root', nodes: [
      { id: 'root', kind: 'text', text: 'Root', duration: 0, choices: [{ label: 'First', target: 'a' }, { label: 'Second', target: 'b' }] },
      { id: 'a', kind: 'text', text: '...', duration: 0, choices: [], customEffect: custom, reactions: routes([0]) },
      { id: 'b', kind: 'text', text: '...', duration: 0, choices: [], customEffect: { ...custom,
        parameters: [{ name: 'amount', value: 17 }] }, reactions: routes([0]) }, done,
    ] },
    display: { version: 1, name: 'display lowering', root: 'reader', persistence, nodes: [
      { id: 'reader', kind: 'text', text: 'Reading value...', duration: 0, choices: [], display: { read: { kind: 'memory-number', key: 'visits', defaultValue: 0 },
        transform: 'identity', target: 'message', text: 'Count %s, 100%%', duration: 0 }, reactions: [{ code: 0, target: 'message' }] },
      { id: 'message', kind: 'text', text: 'Count %s, 100%%', duration: 0, choices: [{ label: 'Continue', target: 'done' }] }, done,
    ] },
    variables: { version: 1, name: 'variables lowering', root: 'read', persistence,
      variables: [{ name: 'fallback', scope: 'module', value: 12 }, { name: 'nilValue', scope: 'module', value: null }], nodes: [
        { id: 'read', kind: 'text', text: 'Read', duration: 0, choices: [], runtimeRead: { table: 'VISITS', column: 'VALUE', variable: 'observed',
          defaultValue: { kind: 'variable', scope: 'module', name: 'fallback' } }, reactions: [{ code: 0, target: 'grant' }] },
        { id: 'grant', kind: 'text', text: 'Grant', duration: 0, choices: [], action: { kind: 'grant-blocks', typeId: 424, count: 1 },
          bindings: [{ property: 'count', variable: 'observed' }], reactions: routes([0, -1]) }, done,
      ] },
    mutation: { version: 1, name: 'mutation lowering', root: 'mutate', persistence, nodes: [
      { id: 'mutate', kind: 'text', text: 'Mutate', duration: 0, choices: [], action: { kind: 'memory-set', key: 'seen', value: false }, reactions: routes([0]) }, done,
    ] },
    journaled: { version: 1, name: 'journaled lowering', root: 'reward', persistence, nodes: [
      { id: 'reward', kind: 'text', text: 'Reward', duration: 0, choices: [], action: { kind: 'daily-reward', actionId: 'daily', credits: 5, durationMs: 1001 }, reactions: routes([0, 1]) }, done,
    ] },
  };
}

const project = (): DialogueIR => ({ version: 1, name: 'shared', root: 'npc/root', nodes: [
  { id: 'npc/root', kind: 'text', text: 'Hello {entity}', duration: 0, choices: [{ label: 'Go', target: 'npc/end' }] },
  { id: 'npc/end', kind: 'text', text: '', duration: 2000, choices: [{ label: 'Back', target: 'npc/root' }] },
] });

function displayCollision(name: string): DialogueIR {
  const original = nativeLoweringFixtures().display;
  const source = nativeLoweringFixtures().custom.nodes.find(node => node.customEffect)!.customEffect!;
  return { ...original, root: 'root', nodes: [
    { id: 'root', kind: 'text', text: 'Root', duration: 0, choices: [{ label: 'Read', target: 'a-display' }, { label: 'Custom', target: 'b-custom' }] },
    ...original.nodes.map(node => node.id === 'reader' ? { ...node, id: 'a-display' } : node),
    { id: 'b-custom', kind: 'text', text: 'Custom', duration: 0, choices: [], customEffect: { ...source, name }, reactions: [{ code: 0, target: 'done' }] },
  ] };
}

describe('Direct semantic IR lowering', () => {
  // Captured before removing the mutable fluent intermediate; never regenerated from the new path.
  const references = {
    navigation: ['fcc2729ee50705d2f433dd2a909e1bcbbcbf908366877aa2a21d16b939f8503f', '5a5422bf1a282e93c316143fd733d9eba2e2b6d0ddde5f43de891b368226a7f9'],
    native: ['5bc2119e13d2ce7b100f6983d90e7912736c43e2ca0f45f438f8dac3127d92f7', 'd45f7d44b010430825600b045c8eedbc602a4747d96f42a398175457e33768fc'],
    greeting: ['591b3ae6cc94f3ee52382042c6c2d175a4935b937febc5e81632e66c61a1f043', '93c6c8178b1691796bbd691bdfc976a36d0bd13621d5794d1c0c49a0d5271642'],
    custom: ['6d927db2434e59f41463170d24664ab28ec81812d84a5730064013db90251799', '229b0bb6417f0082a66a5ac90e3e5c8ce9439dedf2a4a862d8166140440cbd52'],
    display: ['963cbb28c2492d2df5c7e9c0b6e438f19e5137cdfd1227d73bba19b31fb6f146', '292fb2eb127c5fe90396ce734b52446762de828ae013e267694a8ed6cd9a6a6b'],
    variables: ['8047bac2d250de6fe4fb4ea63fa52114b2ffb090ffd5991c96b3293ce5c283f7', 'a21f627ff2cebff45d8163a9843a59558b81b2cb76065342a7942e208ea945ab'],
    mutation: ['b3f196687260300347c277e84078d41e27e1236d7b97b45d0b9b7a45b206766e', 'b404223a16f31af0984f4d81e3c8026ac30e817fbb81fd6931494ed258081b1a'],
    journaled: ['edf1d60e33a2d59cc2fe17cbdd3eb755b46a8112ef674d7f11d6407d53ea3e11', 'd3e9c7f916d3c6fc5f8d7f3e7b14aeb11468d8a2a8a522955299ae3928fefa59'],
  };
  for (const [name, input] of Object.entries(nativeLoweringFixtures())) it('preserves pre-removal Lua and exact semantic source maps for ' + name, () => {
    const before = JSON.stringify(input), result = compileDialogue(input);
    assert.deepEqual(result.diagnostics, []); assert.ok(result.lua);
    const digest = (value: string) => createHash('sha256').update(value).digest('hex');
    assert.deepEqual([digest(result.lua!), digest(JSON.stringify(result.sourceMap))], references[name as keyof typeof references]);
    assert.deepEqual(compileDialogue({ ...input, nodes: [...input.nodes].reverse() }), result);
    assert.equal(JSON.stringify(input), before);
  });

  it('compiles every fixture without allocating or mutating a fluent authoring graph', () => {
    const methods = ['addChoice', 'addReaction', 'setHook', 'setMarking', 'setMenuKind'] as const;
    const originals = methods.map(name => Object.getOwnPropertyDescriptor(DialogNode.prototype, name)!);
    try {
      for (const name of methods) Object.defineProperty(DialogNode.prototype, name, { configurable: true,
        value() { throw new Error('FLUENT_AUTHORING_MUST_NOT_RUN'); } });
      // Qualify the tripwire itself: a broken replacement must not yield a false parity pass.
      for (const name of methods) assert.throws(() => Reflect.get(DialogNode.prototype, name).call(null), /FLUENT_AUTHORING_MUST_NOT_RUN/);
      for (const input of Object.values(nativeLoweringFixtures())) assert.deepEqual(compileDialogue(input).diagnostics, []);
    } finally { methods.forEach((name, index) => Object.defineProperty(DialogNode.prototype, name, originals[index])); }
  });

  it('checks emitted display identities rather than unused validation-only names', () => {
    const real = compileDialogue(displayCollision('liveValueHook_entry_0'));
    assert.equal(real.lua, null); assert.deepEqual(real.sourceMap, []);
    assert.ok(real.diagnostics.some(d => d.code === 'CONFLICTING_HOOK_DEFINITION' && d.nodeId === 'b-custom' && d.property === 'customEffect.name'));
    const unrelated = compileDialogue(displayCollision('liveValueHook_display_0'));
    assert.deepEqual(unrelated.diagnostics, []);
    assert.match(unrelated.lua!, /function liveValueHook_entry_0\(/);
    assert.match(unrelated.lua!, /function liveValueHook_display_0\(/);
    const module = displayCollision('unrelated');
    assert.ok(compileDialogue({ ...module, variables: [{ name: 'liveValueHook_entry_0', scope: 'module', value: 0 }] })
      .diagnostics.some(d => d.code === 'CONFLICTING_MODULE_NAME' && d.nodeId === 'a-display'));
  });

  it('preserves declared source with display-looking names and text through real Blockly import', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      const input = displayCollision('liveValueHook_display_0');
      const authored = { ...input, nodes: input.nodes.map(node => node.customEffect ? { ...node, customEffect: { ...node.customEffect,
        body: ['local sample = "-- NPCC_DISPLAY_V1 {}"', 'return 0'] } } : node) };
      // Structured observations are lossless; unrelated initialization must
      // still be refused instead of silently removed by an import.
      const unsupported = compileDialogue(authored); assert.deepEqual(unsupported.diagnostics, []);
      assert.ok(parseLuaToBlocklyState(unsupported.lua!).npcImport.issues.some(issue => issue.code === 'UNSUPPORTED_MODULE_PREAMBLE'));
      const memoryOnly = compileDialogue({ ...authored, persistence: { ...authored.persistence!, features: ['memory'] } });
      assert.deepEqual(memoryOnly.diagnostics, []);
      const memoryImport = parseLuaToBlocklyState(memoryOnly.lua!); assert.deepEqual(memoryImport.npcImport.issues, []);
      Blockly.serialization.workspaces.load(memoryImport, workspace);
      const memoryReader = workspace.getBlocksByType('npc_say_value', false)[0];
      assert.equal(memoryReader.getFieldValue('READ_MODE'), 'declared');
      assert.deepEqual(JSON.parse(String(memoryReader.getFieldValue('READ_CONTRACT'))),
        { kind: 'memory-number', key: 'visits', defaultValue: 0 });
      assert.ok(compileWorkspace(workspace, 'memory import').lua);
      workspace.clear();
      const visual: DialogueIR = { ...authored, persistence: undefined, nodes: authored.nodes.map(node => node.display ? { ...node,
        display: { ...node.display, read: { kind: 'player-value', property: 'credits' } } } : node) };
      const compiled = compileDialogue(visual); assert.deepEqual(compiled.diagnostics, []);
      const imported = parseLuaToBlocklyState(compiled.lua!); assert.deepEqual(imported.npcImport.issues, []);
      Blockly.serialization.workspaces.load(imported, workspace);
      const block = workspace.getBlocksByType('npc_custom_hook', false)[0];
      assert.equal(block.getFieldValue('NAME'), 'liveValueHook_display_0');
      assert.equal(block.getFieldValue('BODY'), 'local sample = "-- NPCC_DISPLAY_V1 {}"\nreturn 0');
      assert.equal(block.getFieldValue('SOURCE_MODE'), 'declared');
      const reader = workspace.getBlocksByType('npc_say_value', false)[0];
      assert.equal(JSON.parse(reader.data!).displayHookName, 'liveValueHook_entry_0');
      assert.equal(JSON.parse(reader.data!).displayProfile, 'canonical-v1');
      const rebuilt = compileWorkspace(workspace, 'opaque collision');
      assert.match(rebuilt.lua, /function liveValueHook_display_0\(/);
      assert.match(rebuilt.lua, /function liveValueHook_entry_0\(/);
      assert.ok(rebuilt.state.nodes.some(node => node.customEffect?.name === 'liveValueHook_display_0'));
      const metadata = JSON.parse(reader.data!);
      for (const value of ['', null, false, 17]) {
        reader.data = JSON.stringify({ ...metadata, displayHookName: value });
        assert.throws(() => compileWorkspace(workspace, 'invalid display identity'), /Invalid Lua identifier/);
      }
      reader.data = JSON.stringify(metadata);
      reader.setFieldValue('Edited %s', 'TEXT');
      const edited = compileWorkspace(workspace, 'edited display');
      assert.match(edited.lua, /function liveValueHook_entry_0\(/);
      assert.equal(edited.state.nodes.find(node => node.display)!.display.text, 'Edited %s');
      reader.setEnabled(false);
      const disabled = compileWorkspace(workspace, 'disabled display');
      assert.match(disabled.lua, /DISABLED/);
      assert.ok(disabled.state.hooks.get('liveValueHook_entry_0').body[0].startsWith('-- NPCC_DISPLAY_V1 '));
      const saved = Blockly.serialization.workspaces.save(workspace);
      workspace.clear(); Blockly.serialization.workspaces.load(saved, workspace);
      assert.equal(JSON.parse(workspace.getBlocksByType('npc_say_value', false)[0].data!).displayHookName, metadata.displayHookName);
      assert.equal(compileWorkspace(workspace, 'disabled display').lua, disabled.lua);
      // Authored Lua may call an owned display by name; preserve that actual
      // namespace instead of accepting a renamed but superficially similar read.
      const dependent: DialogueIR = { ...visual, nodes: visual.nodes.map(node => node.customEffect ? { ...node,
        customEffect: { ...node.customEffect, body: ['return liveValueHook_entry_0(dialogObject, {})'] } } : node) };
      const dependencySource = compileDialogue(dependent); assert.deepEqual(dependencySource.diagnostics, []);
      const dependencyImport = parseLuaToBlocklyState(dependencySource.lua!); assert.deepEqual(dependencyImport.npcImport.issues, []);
      workspace.clear(); Blockly.serialization.workspaces.load(dependencyImport, workspace);
      const dependencyOutput = compileWorkspace(workspace, 'referenced display').lua;
      assert.match(dependencyOutput, /function liveValueHook_entry_0\(/);
      assert.match(dependencyOutput, /return liveValueHook_entry_0\(dialogObject, \{\}\)/);
      const altered = compiled.lua!.replace('local sample = "-- NPCC_DISPLAY_V1 {}"', 'local sample = "altered"');
      assert.notEqual(altered, compiled.lua);
      assert.throws(() => parseLuaToBlocklyState(altered), /ALTERED_DECLARED_CUSTOM_EFFECT_BODY/);
      const unowned = compiled.lua!.replaceAll('  -- NPCC_CUSTOM_HOOK_V1\n', '  -- NPCC_CUSTOM_HOOK_V1_unowned\n');
      assert.notEqual(unowned, compiled.lua);
      assert.throws(() => parseLuaToBlocklyState(unowned), /IMPORTED_LIVE_VALUE_REQUIRES_CLOSURE/);
    } finally { workspace.dispose(); }
  });
});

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

  it('uses bounded construction beyond the old simultaneous-local boundary without dropping nodes', () => {
    const nodes = Array.from({ length: 197 }, (_, i) => ({ id: String(i), kind: 'text' as const, text: 'x', duration: 0,
      choices: i === 196 ? [] : [{ label: 'Next', target: String(i + 1) }] }));
    const result = compileDialogue({ version: 1, name: 'limit', root: '0', nodes });
    assert.deepEqual(result.diagnostics, []);
    assert.ok(result.lua);
    assert.match(result.lua, /NPCC_ITERATIVE_GRAPH_RUNTIME_V1/);
    assert.equal(new Set(result.sourceMap.map(span => span.nodeId)).size, 197);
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
