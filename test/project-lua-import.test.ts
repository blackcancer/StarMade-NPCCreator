import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import luaparse from 'luaparse';
import { importProjectLua, projectFromOpaqueSource } from '../src/project/ProjectLuaImport.js';
import { compileProjectDialogue, loadNpcProject, projectDialogueIR, serializeNpcProject } from '../src/project/NpcProject.js';
import { ProjectError } from '../src/project/ProjectSchema.js';
import type { ProjectTargets } from '../src/project/ProjectTypes.js';

const targets: ProjectTargets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
const system = 'local dSys = luajava.newInstance("org.schema.game.common.data.player.dialog.DialogSystem", dialogObject)';
const factory = 'local factory = dSys:getFactory(bindings)';
const alias = 'local TextEntry = "org.schema.game.common.data.player.dialog.TextEntry"';
const root = 'local root = luajava.newInstance(TextEntry, "Hello", 0)';
const leaf = 'local leaf = luajava.newInstance(TextEntry, "Bye", 150)';
const choice = 'root:add(leaf, "Leave")';
const setRoot = 'factory:setRootEntry(root)';
const addFactory = 'dSys:add(factory)';
const returnSystem = 'return dSys';
const prefix = [system, factory, alias];
const complete = [...prefix, root, leaf, choice, setRoot, addFactory, returnSystem];
const allocate = () => { let index = 0; return () => 'lua-import-' + ++index; };
const program = (body: readonly string[], header = 'function create(dialogObject, bindings)') =>
  header + '\n  ' + body.join('\n  ') + '\nend\n';
const imported = (source: string) => importProjectLua(source, 'AST import', targets, allocate());

function assertBlocked(source: string, code: string) {
  const result = imported(source);
  assert.equal(result.supported, false, 'unsupported source must not become a partial successful graph');
  assert.equal(result.diagnostics.length, 1);
  assert.equal(result.diagnostics[0].code, code);
  const project = result.project, node = project.semantics.nodes[0], original = project.preservation.originals[0];
  assert.equal(project.semantics.nodes.length, 1);
  assert.equal(node.kind, 'opaque'); assert.equal(node.enabled, true);
  assert.equal(original.kind, 'lua'); assert.equal(original.source, source);
  assert.equal(project.preservation.opaque[0].originalRef, original.id);
  assert.equal(project.preservation.opaque[0].ownerRef, node.id);
  assert.equal(project.preservation.opaque[0].code, code);
  assert.equal(project.preservation.opaque[0].start, 0);
  assert.equal(project.preservation.opaque[0].end, source.length);
  const reloaded = loadNpcProject(serializeNpcProject(project));
  assert.ok(reloaded.project); assert.deepEqual(reloaded.diagnostics, []);
  assert.equal(reloaded.project.preservation.originals[0].source, source);
  const compiled = compileProjectDialogue(reloaded.project, reloaded.project.semantics.dialogues[0].id);
  assert.equal(compiled.lua, null);
  assert.ok(compiled.diagnostics.some(issue => issue.code === 'PROJECT_OPAQUE_SEMANTICS'));
  return result;
}

describe('Closed Lua 5.2 AST project import', () => {
  it('preserves non-ASCII decimal byte escapes instead of converting UTF-8 bytes into different Unicode text', () => {
    const native = spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar', 'lua', '-e', String.raw`print("\195\169")`],
      { encoding: 'utf8', timeout: 30000 });
    assert.equal(native.error, undefined); assert.equal(native.status, 0); assert.equal(native.stdout.trim(), 'é');
    for (const encoded of [String.raw`"\195\169"`, String.raw`"\255"`, String.raw`dialogObject:format("%s", "\195\169")`]) {
      assertBlocked(program([...prefix, 'local root = luajava.newInstance(TextEntry, ' + encoded + ', 0)',
        setRoot, addFactory, returnSystem]), 'LUA_BYTE_STRING_UNSUPPORTED');
      assertBlocked(program([...prefix, root, leaf, 'root:add(leaf, ' + encoded + ')',
        setRoot, addFactory, returnSystem]), 'LUA_BYTE_STRING_UNSUPPORTED');
    }
    const harmless = program([...prefix, String.raw`local root = luajava.newInstance(TextEntry, "é \\195\010", 0)`, setRoot, addFactory, returnSystem]);
    const result = imported(harmless); assert.equal(result.supported, true);
    assert.equal(projectDialogueIR(result.project, result.project.semantics.dialogues[0].id).ir!.nodes[0].text, 'é \\195\n');
  });
  it('retains literal placeholder-shaped text instead of inventing dynamic getter semantics', () => {
    for (const name of ['name', 'partner', 'faction', 'owner', 'self', 'entity']) {
      const value = 'Literal {' + name + '}';
      for (const expression of [JSON.stringify(value), 'dialogObject:format(' + JSON.stringify(value) + ')',
        'dialogObject:format("%s", ' + JSON.stringify(value) + ')', 'dialogObject:format("{%s}", ' + JSON.stringify(name) + ')']) {
        assertBlocked(program([...prefix, 'local root = luajava.newInstance(TextEntry, ' + expression + ', 0)',
          setRoot, addFactory, returnSystem]), 'LUA_LITERAL_PLACEHOLDER');
        assertBlocked(program([...prefix, root, leaf, 'root:add(leaf, ' + expression + ')',
          setRoot, addFactory, returnSystem]), 'LUA_LITERAL_PLACEHOLDER');
      }
    }
    assertBlocked(program([...prefix, 'local root = luajava.newInstance(TextEntry, "{name}".."suffix", 0)',
      setRoot, addFactory, returnSystem]), 'LUA_DYNAMIC_TEXT');
    assertBlocked(program([...prefix, 'local root = luajava.newInstance(TextEntry, "{name}{name}{name}{name}{name}{name}", 0)',
      setRoot, addFactory, returnSystem]), 'LUA_LITERAL_PLACEHOLDER');
    const harmless = program([...prefix, 'local root = luajava.newInstance(TextEntry, "{unknown} {Name} 100%", 0)',
      setRoot, addFactory, returnSystem]);
    const result = imported(harmless); assert.equal(result.supported, true);
    assert.equal(projectDialogueIR(result.project, result.project.semantics.dialogues[0].id).ir!.nodes[0].text, '{unknown} {Name} 100%');
    assert.doesNotMatch(compileProjectDialogue(result.project, result.project.semantics.dialogues[0].id).lua!, /getConverationParterName/);
  });
  it('imports ordered choices, literal text, marking and factory lifecycle with independent expected values', () => {
    const source = program([...prefix, root, leaf, 'local other = luajava.newInstance(TextEntry, "Other", 250)',
      'leaf:setEntryMarking("exit")', choice, 'root:add(other, "Another choice")', setRoot, addFactory, returnSystem]);
    const result = imported(source); assert.equal(result.supported, true); assert.deepEqual(result.diagnostics, []);
    const project = result.project, ids = project.preservation.migrations[0].ids;
    const expectedRoot = ids['node:root'], expectedLeaf = ids['node:leaf'], expectedOther = ids['node:other'];
    const ir = projectDialogueIR(project, project.semantics.dialogues[0].id).ir!;
    assert.equal(ir.root, expectedRoot);
    assert.deepEqual(ir.nodes, [
      { id: expectedRoot, kind: 'text', text: 'Hello', duration: 0,
        choices: [{ label: 'Leave', target: expectedLeaf }, { label: 'Another choice', target: expectedOther }] },
      { id: expectedLeaf, kind: 'text', text: 'Bye', duration: 150, choices: [], marking: 'exit' },
      { id: expectedOther, kind: 'text', text: 'Other', duration: 250, choices: [] },
    ]);
    assert.ok(project.preservation.originals.some(original => original.kind === 'lua' && original.source === source));
    assert.equal(project.semantics.choices[0].id, ids['choice:root:0']);
    assert.equal(project.semantics.choices[1].id, ids['choice:root:1']);
    assert.match(compileProjectDialogue(project, project.semantics.dialogues[0].id).lua!, /Another choice/);
  });

  it('decodes real quoted and long literals while ignoring constructor-shaped source comments', () => {
    const source = '-- local malicious = luajava.newInstance(TextEntry, "wrong", 0)\n' + program([
      system.replace(/"/g, "'"), factory, alias,
      String.raw`local root = luajava.newInstance(TextEntry, 'Hello\010guest\092literal', 0)`,
      'local leaf = luajava.newInstance("org.schema.game.common.data.player.dialog.TextEntry", [==[\r\nSecond\r\nline ]=] remains literal]==], 150)',
      'root:add(leaf, [[Leave]])', 'leaf:setEntryMarking([=[exit]=])', setRoot, addFactory, returnSystem,
    ]);
    const result = imported(source); assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
    const ir = projectDialogueIR(result.project, result.project.semantics.dialogues[0].id).ir!;
    assert.equal(ir.nodes[0].text, 'Hello\nguest\\literal');
    assert.equal(ir.nodes[1].text, 'Second\nline ]=] remains literal');
    assert.equal(ir.nodes[0].choices[0].label, 'Leave'); assert.equal(ir.nodes[1].marking, 'exit');
    assert.ok(result.project.preservation.originals.some(original => original.source === source));
  });

  it('decodes declared literal format arguments without evaluating native getters or Lua', () => {
    const source = program([...prefix,
      'local HookLua = "org.schema.game.common.data.player.dialog.DialogTextEntryHookLua"',
      'local root = luajava.newInstance(TextEntry, dialogObject:format("Hi %s %% %s", "guest", "again"), 0)',
      leaf, 'root:add(leaf, dialogObject:format("%s", "Leave"))', setRoot, addFactory, returnSystem]);
    const result = imported(source); assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
    const ir = projectDialogueIR(result.project, result.project.semantics.dialogues[0].id).ir!;
    assert.equal(ir.nodes[0].text, 'Hi guest % again'); assert.equal(ir.nodes[0].choices[0].label, 'Leave');
  });

  const invalidPrograms: { name: string; body?: readonly string[]; source?: string; header?: string; code: string }[] = [
    { name: 'empty module', source: '-- comment only\n', code: 'LUA_UNSUPPORTED_TOP_LEVEL' },
    { name: 'nonfunction top level', source: 'local module = 1\n', code: 'LUA_UNSUPPORTED_TOP_LEVEL' },
    { name: 'extra module hook', source: program(complete) + 'function effect() os.execute("must not execute") end\n', code: 'LUA_UNSUPPORTED_TOP_LEVEL' },
    { name: 'local factory function', header: 'local function create(dialogObject, bindings)', body: complete, code: 'LUA_UNSUPPORTED_CREATE' },
    { name: 'different factory name', header: 'function wrong(dialogObject, bindings)', body: complete, code: 'LUA_UNSUPPORTED_CREATE' },
    { name: 'member factory function', header: 'function module.create(dialogObject, bindings)', body: complete, code: 'LUA_UNSUPPORTED_CREATE' },
    { name: 'missing parameter', header: 'function create(dialogObject)', body: complete, code: 'LUA_UNSUPPORTED_CREATE' },
    { name: 'variadic parameter', header: 'function create(dialogObject, ...)', body: complete, code: 'LUA_UNSUPPORTED_CREATE' },
    { name: 'wrong first parameter', header: 'function create(player, bindings)', body: complete, code: 'LUA_UNSUPPORTED_CREATE' },
    { name: 'wrong second parameter', header: 'function create(dialogObject, other)', body: complete, code: 'LUA_UNSUPPORTED_CREATE' },
    { name: 'multi-variable declaration', body: ['local a, b = 1, 2'], code: 'LUA_MULTI_DECLARATION' },
    { name: 'uninitialized local', body: ['local a'], code: 'LUA_MULTI_DECLARATION' },
    { name: 'multi-value initialization', body: ['local a = 1, 2'], code: 'LUA_MULTI_DECLARATION' },
    { name: 'duplicate declaration', body: [...prefix, root, root], code: 'LUA_SHADOWED_DECLARATION' },
    ...['dialogObject', 'bindings', 'luajava', '_ENV'].map(name => ({ name: 'reserved declaration ' + name,
      body: ['local ' + name + ' = true'], code: 'LUA_SHADOWED_DECLARATION' })),
    { name: 'system literal instead of call', body: ['local dSys = true'], code: 'LUA_UNSUPPORTED_SYSTEM' },
    { name: 'wrong system receiver', body: ['local dSys = other.newInstance("class", dialogObject)'], code: 'LUA_UNSUPPORTED_SYSTEM' },
    { name: 'wrong system method', body: ['local dSys = luajava.other("class", dialogObject)'], code: 'LUA_UNSUPPORTED_SYSTEM' },
    { name: 'wrong system indexer', body: ['local dSys = luajava:newInstance("class", dialogObject)'], code: 'LUA_UNSUPPORTED_SYSTEM' },
    { name: 'system missing argument', body: ['local dSys = luajava.newInstance("class")'], code: 'LUA_UNSUPPORTED_SYSTEM' },
    { name: 'wrong system class', body: ['local dSys = luajava.newInstance("other.Class", dialogObject)'], code: 'LUA_UNSUPPORTED_SYSTEM' },
    { name: 'nonliteral system class', body: ['local dSys = luajava.newInstance(true, dialogObject)'], code: 'LUA_NONLITERAL_TEXT' },
    { name: 'wrong system actor', body: [system.replace(', dialogObject)', ', bindings)')], code: 'LUA_UNSUPPORTED_SYSTEM' },
    { name: 'factory before system', body: [factory], code: 'LUA_UNSUPPORTED_FACTORY' },
    { name: 'wrong factory receiver', body: [system, 'local factory = other:getFactory(bindings)'], code: 'LUA_UNSUPPORTED_FACTORY' },
    { name: 'factory missing argument', body: [system, 'local factory = dSys:getFactory()'], code: 'LUA_UNSUPPORTED_FACTORY' },
    { name: 'wrong factory binding', body: [system, 'local factory = dSys:getFactory(dialogObject)'], code: 'LUA_UNSUPPORTED_FACTORY' },
    { name: 'wrong text alias', body: ['local TextEntry = "other.Class"'], code: 'LUA_UNSUPPORTED_ALIAS' },
    { name: 'wrong hook alias', body: ['local HookLua = "other.Class"'], code: 'LUA_UNSUPPORTED_ALIAS' },
    { name: 'nonliteral alias', body: ['local TextEntry = true'], code: 'LUA_NONLITERAL_TEXT' },
    { name: 'node before factory', body: [alias, root], code: 'LUA_UNSUPPORTED_NODE' },
    { name: 'node literal instead of constructor', body: [...prefix, 'local root = true'], code: 'LUA_UNSUPPORTED_NODE' },
    { name: 'node unknown class alias', body: [...prefix, 'local root = luajava.newInstance(OtherEntry, "Hello", 0)'], code: 'LUA_UNSUPPORTED_NODE' },
    { name: 'node wrong class', body: [...prefix, 'local root = luajava.newInstance("other.Class", "Hello", 0)'], code: 'LUA_UNSUPPORTED_NODE' },
    { name: 'node missing duration', body: [...prefix, 'local root = luajava.newInstance(TextEntry, "Hello")'], code: 'LUA_UNSUPPORTED_NODE' },
    { name: 'node string duration', body: [...prefix, 'local root = luajava.newInstance(TextEntry, "Hello", "0")'], code: 'LUA_UNSUPPORTED_NODE' },
    { name: 'node calculated duration', body: [...prefix, 'local root = luajava.newInstance(TextEntry, "Hello", 1 + 1)'], code: 'LUA_UNSUPPORTED_NODE' },
    { name: 'node dynamic text', body: [...prefix, 'local root = luajava.newInstance(TextEntry, os.execute("never run"), 0)'], code: 'LUA_DYNAMIC_TEXT' },
    { name: 'node nonliteral expression', body: [...prefix, 'local root = luajava.newInstance(TextEntry, true, 0)'], code: 'LUA_DYNAMIC_TEXT' },
    { name: 'format missing template', body: [...prefix, 'local root = luajava.newInstance(TextEntry, dialogObject:format(), 0)'], code: 'LUA_DYNAMIC_TEXT' },
    { name: 'format nonliteral template', body: [...prefix, 'local root = luajava.newInstance(TextEntry, dialogObject:format(true), 0)'], code: 'LUA_NONLITERAL_TEXT' },
    { name: 'format dynamic argument', body: [...prefix, 'local root = luajava.newInstance(TextEntry, dialogObject:format("%s", dialogObject:getOwnName()), 0)'], code: 'LUA_NONLITERAL_TEXT' },
    { name: 'format unmatched conversion', body: [...prefix, 'local root = luajava.newInstance(TextEntry, dialogObject:format("%s %s", "one"), 0)'], code: 'LUA_SYNTAX_OR_LITERAL_UNSUPPORTED' },
    { name: 'format unused argument', body: [...prefix, 'local root = luajava.newInstance(TextEntry, dialogObject:format("literal", "unused"), 0)'], code: 'LUA_SYNTAX_OR_LITERAL_UNSUPPORTED' },
    { name: 'unqualified numeric duration', body: [...prefix, root.replace('"Hello", 0)', '"Hello", 0.5)'), setRoot, addFactory, returnSystem], code: 'LUA_INVALID_GRAPH' },
    { name: 'unreachable declared node', body: [...prefix, root, leaf, setRoot, addFactory, returnSystem], code: 'LUA_INVALID_GRAPH' },
    { name: 'return before attachment', body: [...prefix, root, returnSystem], code: 'LUA_UNSUPPORTED_RETURN' },
    { name: 'return wrong value', body: [...complete.slice(0, -1), 'return factory'], code: 'LUA_UNSUPPORTED_RETURN' },
    { name: 'return multiple values', body: [...complete.slice(0, -1), 'return dSys, factory'], code: 'LUA_UNSUPPORTED_RETURN' },
    { name: 'return no value', body: [...complete.slice(0, -1), 'return'], code: 'LUA_UNSUPPORTED_RETURN' },
    { name: 'missing return', body: complete.slice(0, -1), code: 'LUA_INCOMPLETE_FACTORY' },
    { name: 'empty create body', body: [], code: 'LUA_INCOMPLETE_FACTORY' },
    { name: 'assignment inside create', body: [...prefix, root, 'root = true'], code: 'LUA_UNSUPPORTED_STATEMENT' },
    { name: 'conditional inside create', body: ['if true then print("never run") end'], code: 'LUA_UNSUPPORTED_STATEMENT' },
    { name: 'table-call statement', body: ['print {"never run"}'], code: 'LUA_UNSUPPORTED_STATEMENT' },
    { name: 'string-call statement', body: ['print "never run"'], code: 'LUA_UNSUPPORTED_STATEMENT' },
    { name: 'function call without member', body: ['dangerous()'], code: 'LUA_UNSUPPORTED_CALL' },
    { name: 'dot-member call instead of method', body: ['module.dangerous()'], code: 'LUA_UNSUPPORTED_CALL' },
    { name: 'nonidentifier method owner', body: ['("literal"):dangerous()'], code: 'LUA_UNSUPPORTED_CALL' },
    { name: 'unknown method owner', body: [...prefix, root, 'missing:add(root, "x")'], code: 'LUA_UNKNOWN_NODE' },
    { name: 'root is not a node identifier', body: [...prefix, root, 'factory:setRootEntry("root")'], code: 'LUA_UNKNOWN_NODE' },
    { name: 'root identifier not declared', body: [...prefix, root, 'factory:setRootEntry(missing)'], code: 'LUA_UNKNOWN_NODE' },
    { name: 'duplicate root', body: [...prefix, root, setRoot, setRoot], code: 'LUA_DUPLICATE_ROOT' },
    { name: 'root wrong arity', body: [...prefix, root, 'factory:setRootEntry()'], code: 'LUA_DUPLICATE_ROOT' },
    { name: 'attachment before root', body: [...prefix, root, addFactory], code: 'LUA_UNSUPPORTED_ADD_FACTORY' },
    { name: 'duplicate attachment', body: [...complete.slice(0, -1), addFactory], code: 'LUA_UNSUPPORTED_ADD_FACTORY' },
    { name: 'attachment wrong arity', body: [...prefix, root, setRoot, 'dSys:add()'], code: 'LUA_UNSUPPORTED_ADD_FACTORY' },
    { name: 'attachment wrong factory', body: [...prefix, root, setRoot, 'dSys:add(root)'], code: 'LUA_UNSUPPORTED_ADD_FACTORY' },
    { name: 'choice target is not identifier', body: [...prefix, root, leaf, 'root:add("leaf", "Leave")'], code: 'LUA_UNKNOWN_NODE' },
    { name: 'choice target missing', body: [...prefix, root, 'root:add(missing, "Leave")'], code: 'LUA_UNKNOWN_NODE' },
    { name: 'choice wrong arity', body: [...prefix, root, leaf, 'root:add(leaf)'], code: 'LUA_UNSUPPORTED_CALL' },
    { name: 'marking wrong arity', body: [...prefix, root, 'root:setEntryMarking()'], code: 'LUA_UNSUPPORTED_CALL' },
    { name: 'marking nonliteral', body: [...prefix, root, 'root:setEntryMarking(true)'], code: 'LUA_NONLITERAL_TEXT' },
    { name: 'duplicate marking', body: [...prefix, root, 'root:setEntryMarking("first")', 'root:setEntryMarking("second")'], code: 'LUA_DUPLICATE_MARKING' },
    { name: 'unqualified hook attachment', body: [...prefix, root, 'root:setHook(hook)'], code: 'LUA_UNSUPPORTED_CALL' },
    { name: 'syntax-invalid source', source: 'function create(dialogObject, bindings) local root = "unterminated\n', code: 'LUA_SYNTAX_OR_LITERAL_UNSUPPORTED' },
    { name: 'Lua 5.3-only bitwise syntax', body: ['local value = 1 & 2'], code: 'LUA_SYNTAX_OR_LITERAL_UNSUPPORTED' },
  ];
  for (const fixture of invalidPrograms) it('preserves and blocks ' + fixture.name, () => {
    const source = fixture.source ?? program(fixture.body!, fixture.header);
    assertBlocked(source, fixture.code);
  });

  it('uses an actual statement range for a closed-profile failure, never a truncated source substitute', () => {
    const offending = 'root:setHook(unknownHook)', source = program([...prefix, root, offending]);
    const result = assertBlocked(source, 'LUA_UNSUPPORTED_CALL');
    const range = /^original\[(\d+):(\d+)\]$/.exec(result.diagnostics[0].property); assert.ok(range);
    assert.equal(source.slice(Number(range[1]), Number(range[2])), offending);
  });

  it('rejects statements after return at the real Lua parser boundary and preserves their entire source', () => {
    const source = program([...complete, 'root:setEntryMarking("after return")']);
    assert.throws(() => luaparse.parse(source, { luaVersion: '5.2' }), SyntaxError);
    const result = assertBlocked(source, 'LUA_SYNTAX_OR_LITERAL_UNSUPPORTED');
    assert.equal(result.diagnostics[0].property, 'original');
  });

  it('preserves exact source bytes, Unicode, trailing comments and final newlines in opaque documents', () => {
    const source = '\ufeff-- café 😀\r\nfunction unsupported() return "é" end\r\n-- final comment\r\n';
    const result = imported(source); assert.equal(result.supported, false);
    assert.equal(result.project.preservation.originals[0].source, source);
    assert.equal(loadNpcProject(serializeNpcProject(result.project)).project?.preservation.originals[0].source, source);
    const preserved = projectFromOpaqueSource(source, 'project', 'Original project', targets, allocate(), 'FUTURE_PROFILE');
    assert.equal(preserved.preservation.originals[0].kind, 'project');
    assert.equal(preserved.preservation.originals[0].source, source);
    assert.equal(preserved.preservation.opaque[0].end, source.length);
  });

  it('enforces actual UTF-8 source budgets before AST parsing or opaque allocation', () => {
    const source = 'é'.repeat(1048577); let allocations = 0;
    const next = () => 'budget-probe-' + ++allocations;
    assert.throws(() => importProjectLua(source, 'Oversized', targets, next),
      (error: unknown) => error instanceof ProjectError && error.code === 'PROJECT_ORIGINAL_LIMIT');
    assert.throws(() => projectFromOpaqueSource(source, 'lua', 'Oversized', targets, next, 'UNSUPPORTED'),
      (error: unknown) => error instanceof ProjectError && error.code === 'PROJECT_ORIGINAL_LIMIT');
    assert.equal(allocations, 0);
    const bounded = projectFromOpaqueSource('bounded source', 'lua', 'Within budget', targets, next, 'UNSUPPORTED');
    assert.equal(bounded.preservation.originals[0].source, 'bounded source');
    assert.equal(allocations, 6, 'a refused input must not consume identities needed by a later valid draft');
  });

  it('bounds real AST object growth without excluding valid-sized hostile source from preservation', function () {
    this.timeout(10000);
    const source = program(Array.from({ length: 70000 }, () => 'a = a'));
    const result = assertBlocked(source, 'LUA_AST_LIMIT');
    assert.equal(result.diagnostics[0].property, 'original');
  });

  it('contains a real parser recursion overflow as an unsupported original-bearing draft', function () {
    this.timeout(10000);
    const source = program(['local value = ' + 'not '.repeat(20000) + 'true']);
    const result = assertBlocked(source, 'LUA_AST_LIMIT');
    assert.equal(result.diagnostics[0].property, 'original');
  });
});
