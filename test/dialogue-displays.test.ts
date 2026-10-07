/** Shared live-display contracts: data-only decoding, exact-source imports and authoring parity. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { compileDialogue, validateDialogue, decodeDialogueInput, dialogueFromScript, dialogueFromGenerator,
  DialogNode, HsqlState, Hooks, ScriptDefinition, LuaEmitter, type DialogueIR, type DialogueDisplay,
  type DialogueValueRead, type DialoguePersistence, decodeDialoguePersistence } from '../src/index.js';
import { DIALOGUE_DISPLAY_MARKER, DIALOGUE_PLAYER_READS, compileDialogueValueRead, decodeDialogueValueRead,
  decodeDialogueDisplay, createDialogueDisplayHook, readDialogueDisplayHook, dialogueDisplayText,
  validateDialogueDisplayPersistence, validateDialogueDisplayGraph, type DialogueDisplayNode } from '../src/core/DialogueDisplays.js';
import { LIVE_VALUE_MARKER, LIVE_VALUE_DEFAULTS, liveValueContract, liveValueDisplay, readLiveValueContract } from '../src/emitter/LiveValue.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace, validateAndCompileWorkspace } from '../ui/src/compileWorkspace.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { dialogueDisplayBlock } from '../ui/src/generator/displays.js';
import { runDialogueCli } from '../src/cli/DialogueCommand.js';
import { spawnSync } from 'node:child_process';

const persistence: DialoguePersistence = decodeDialoguePersistence({ profile: 'hsqldb-world/v1', scope: { projectId: 'display', moduleId: 'npc' },
  features: ['memory', 'quests', 'reputation', 'cooldowns', 'stock', 'world-state'],
  tables: [{ name: 'visits', columns: 'player VARCHAR(255) PRIMARY KEY, count DOUBLE, name LONGVARCHAR' }] }).persistence!;
const reads: DialogueValueRead[] = [
  ...Object.keys(DIALOGUE_PLAYER_READS).map(property => ({ kind: 'player-value' as const, property: property as keyof typeof DIALOGUE_PLAYER_READS })),
  { kind: 'conversation-state' }, { kind: 'memory-number', key: 'visits', defaultValue: 0 },
  { kind: 'memory-text', key: 'name', defaultValue: '' }, { kind: 'memory-exists', key: 'seen' },
  { kind: 'flag', flagName: 'done' }, { kind: 'quest-status', questId: 'delivery' }, { kind: 'quest-step', questId: 'delivery' },
  { kind: 'reputation', npcId: 'guild' }, { kind: 'cooldown-active', actionId: 'daily' },
  { kind: 'cooldown-remaining', actionId: 'daily' }, { kind: 'stock', shopId: 'shop', typeId: 424 },
  { kind: 'world-number', key: 'weather', defaultValue: 0 }, { kind: 'world-text', key: 'event', defaultValue: '' },
  { kind: 'table-number', table: 'VISITS', column: 'COUNT', defaultValue: 0 },
  { kind: 'table-text', table: 'VISITS', column: 'NAME', defaultValue: '' }, { kind: 'table-exists', table: 'VISITS' },
];
function display(read: DialogueValueRead = reads[0]): DialogueDisplay {
  return { read, transform: 'identity', target: 'message', text: 'Value %s / %s, 100%% {name} {partner} {owner} {self} {faction} {entity}', duration: 0 };
}
function project(value = display()): DialogueIR {
  return { version: 1, name: 'display parity', root: 'reader', persistence, nodes: [
    { id: 'reader', kind: 'text', text: 'Reading value...', duration: 0, choices: [], display: value,
      reactions: [{ code: 0, target: 'message' }] },
    { id: 'message', kind: 'text', text: value.text, duration: value.duration, choices: [{ label: 'Continue', target: 'after' }] },
    { id: 'after', kind: 'text', text: 'After', duration: 0, choices: [] },
  ] };
}
function graph(value = display()): Map<string, DialogueDisplayNode> {
  return new Map(project(value).nodes.map(node => [node.id, { text: node.text, duration: node.duration,
    hooked: Boolean(node.display), choices: node.choices, reactions: node.reactions ?? [] }]));
}
function scriptFromIR(ir: DialogueIR): ScriptDefinition {
  const db = new HsqlState(persistence.scope);
  const script = new ScriptDefinition({ name: ir.name, db });
  const nodes = new Map(ir.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
  for (const node of ir.nodes) {
    const native = nodes.get(node.id)!;
    if (node.display) native.setHook(db.displayHook(node.display));
    for (const route of node.reactions ?? []) native.addReaction(route.code, nodes.get(route.target)!);
    for (const choice of node.choices) native.addChoice(choice.label, nodes.get(choice.target)!);
  }
  script.root = nodes.get(ir.root)!;
  return script;
}

describe('Shared entry-time live displays', () => {
  it('admits explicit localized control labels only as a complete bounded declaration and retains exact graph/import checks', () => {
    const labels = { reading: 'Lecture de la valeur…', continue: 'Continuer' };
    const value = { ...display(), labels };
    const decoded = decodeDialogueDisplay(value);
    assert.deepEqual(decoded.diagnostics, []); assert.deepEqual(decoded.display!.labels, labels);
    assert.notEqual(decoded.display!.labels, labels);
    const ir = project(value);
    ir.nodes[0] = { ...ir.nodes[0], text: labels.reading };
    ir.nodes[1] = { ...ir.nodes[1], choices: [{ label: labels.continue, target: 'after' }] };
    const editable = { ...ir, persistence: undefined, root: 'menu', nodes: [{ id: 'menu', kind: 'text' as const, text: 'Balance', duration: 0,
      choices: [{ label: 'Read balance', target: 'reader' }] }, ...ir.nodes] };
    assert.deepEqual(validateDialogue(ir), []);
    const compiled = compileDialogue(editable); assert.ok(compiled.lua, JSON.stringify(compiled.diagnostics));
    const imported = parseLuaToBlocklyState(compiled.lua!);
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(imported, workspace);
      const reconstructed = dialogueFromGenerator(compileWorkspace(workspace, 'display parity').state, 'display parity', persistence.scope);
      assert.ok(reconstructed.ir, JSON.stringify(reconstructed.diagnostics));
      const shown = reconstructed.ir!.nodes.find(node => node.display)!;
      assert.equal(shown.text, labels.reading); assert.deepEqual(shown.display!.labels, labels);
      assert.equal(reconstructed.ir!.nodes.find(node => node.id === shown.display!.target)!.choices[0].label, labels.continue);
      assert.throws(() => parseLuaToBlocklyState(compiled.lua!.replace('Lecture de la valeur…', 'Other reading')), /ALTERED_DIALOGUE_DISPLAY_BODY|INVALID_IMPORTED_LIVE_VALUE_DISPLAY/);
    } finally { workspace.dispose(); }
    for (const invalid of [null, [], {}, { reading: labels.reading }, { reading: labels.reading, continue: labels.continue, extra: true },
      { reading: 1, continue: labels.continue }, { reading: '', continue: labels.continue },
      { reading: labels.reading, continue: 'x'.repeat(65537) }]) {
      assert.equal(decodeDialogueDisplay({ ...display(), labels: invalid }).display, null);
    }
    const hook = createDialogueDisplayHook(value);
    assert.deepEqual(readDialogueDisplayHook(hook.body.join('\n'), hook.parameterNames)!.labels, labels);
    assert.ok(validateDialogueDisplayGraph(value, 'reader', graph()).length, 'labels are not permission to change the actual graph');
  });
  it('authors every closed read and compatible transform in real Blockly with API, JSON and owned Lua parity', () => {
    registerAllBlocks(Blockly);
    const variants = reads.flatMap(read => [{ read, transform: 'identity' as const },
      ...(compileDialogueValueRead(read).valueType === 'number' ? [{ read, transform: 'floor' as const }] : []),
      ...(read.kind === 'cooldown-remaining' ? [{ read, transform: 'ceil-seconds' as const }] : [])]);
    for (const value of variants) {
      const workspace = new Blockly.Workspace(), restored = new Blockly.Workspace();
      try {
        const root = workspace.newBlock('npc_greeting'), choice = workspace.newBlock('npc_choice');
        const block = workspace.newBlock('npc_say_value'), after = workspace.newBlock('npc_say'), table = workspace.newBlock('npc_sqlite_table');
        root.setFieldValue('display', 'PROJECT_ID'); root.setFieldValue('npc', 'MODULE_ID');
        table.setFieldValue('visits', 'TABLE'); table.setFieldValue('player VARCHAR(255) PRIMARY KEY, count DOUBLE, name LONGVARCHAR', 'COLS');
        root.getInput('CHOICES')!.connection!.connect(choice.previousConnection!);
        choice.getInput('ACTIONS')!.connection!.connect(block.previousConnection!); block.nextConnection!.connect(after.previousConnection!);
        block.setFieldValue('declared', 'READ_MODE'); block.setFieldValue(JSON.stringify(value.read), 'READ_CONTRACT');
        block.setFieldValue(value.transform, 'TRANSFORM'); block.setFieldValue('Observed %s / 100%%', 'TEXT'); block.setFieldValue('1001', 'MS');
        const before = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
        const original = compileWorkspace(workspace, 'structured display');
        const adapted = dialogueFromGenerator(original.state, 'structured display', persistence.scope); assert.deepEqual(adapted.diagnostics, []);
        const semantic = adapted.ir!.nodes.find(node => node.display)!.display!;
        assert.deepEqual(semantic.read, decodeDialogueValueRead(value.read).read);
        assert.equal(semantic.transform, value.transform); assert.equal(semantic.duration, 1001);
        assert.equal(semantic.text, 'Observed %s / 100%%');
        assert.ok(original.sourceMap.some(span => span.blockId === block.id && span.property.startsWith('hook.body.')));
        const db = new HsqlState(persistence.scope); db.defineTable('visits', { player: 'VARCHAR(255) PRIMARY KEY', count: 'DOUBLE', name: 'LONGVARCHAR' });
        const script = new ScriptDefinition({ name: adapted.ir!.name, db });
        const nodes = new Map(adapted.ir!.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
        for (const node of adapted.ir!.nodes) {
          const target = nodes.get(node.id)!;
          if (node.display) target.setHook(db.displayHook(node.display));
          for (const route of node.reactions ?? []) target.addReaction(route.code, nodes.get(route.target)!);
          for (const route of node.choices) target.addChoice(route.label, nodes.get(route.target)!);
        }
        script.root = nodes.get(adapted.ir!.root)!;
        assert.deepEqual(dialogueFromScript(script), adapted);
        const core = compileDialogue(adapted.ir!); assert.deepEqual(core.diagnostics, []);
        assert.deepEqual(compileDialogue(dialogueFromScript(script).ir!), core);
        assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(workspace)), before);
        for (const state of [Blockly.serialization.workspaces.save(workspace), parseLuaToBlocklyState(original.lua), parseLuaToBlocklyState(core.lua!)]) {
          if ('npcImport' in state) assert.deepEqual(state.npcImport.issues, []);
          Blockly.serialization.workspaces.load(state, restored);
          const reader = restored.getBlocksByType('npc_say_value', false)[0];
          assert.equal(reader.getFieldValue('READ_MODE'), 'declared');
          assert.deepEqual(JSON.parse(String(reader.getFieldValue('READ_CONTRACT'))), semantic.read);
          assert.equal(reader.getFieldValue('TRANSFORM'), semantic.transform); assert.equal(reader.getFieldValue('MS'), 1001);
          const rebuilt = dialogueFromGenerator(compileWorkspace(restored, 'structured display').state, 'structured display', persistence.scope);
          assert.deepEqual(rebuilt.diagnostics, []);
          const displayed = rebuilt.ir!.nodes.find(node => node.display)!.display!;
          assert.deepEqual({ ...displayed, target: semantic.target }, semantic);
          assert.ok(rebuilt.ir!.nodes.find(node => node.id === displayed.target)!.choices.some(route => route.label === 'Continue'));
          restored.clear();
        }
      } finally { restored.dispose(); workspace.dispose(); }
    }
  });

  it('keeps structured defaults scoped, rejects incomplete/executable JSON and excludes disabled observation dependencies', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      const root = workspace.newBlock('npc_greeting'), choice = workspace.newBlock('npc_choice'), block = workspace.newBlock('npc_say_value');
      root.setFieldValue('display', 'PROJECT_ID'); root.setFieldValue('npc', 'MODULE_ID');
      root.getInput('CHOICES')!.connection!.connect(choice.previousConnection!); choice.getInput('ACTIONS')!.connection!.connect(block.previousConnection!);
      block.setFieldValue('declared', 'READ_MODE');
      for (const text of ['', '{', 'execute()', 'x'.repeat(2 * 1024 * 1024 + 1), 'null', '[]', '{"kind":"future"}',
        '{"kind":"player-value","property":"credits","execute":"os.exit()"}']) {
        block.setFieldValue(text, 'READ_CONTRACT');
        const result = validateAndCompileWorkspace(workspace, 'invalid read');
        assert.equal(result.lua, null); assert.equal(result.state, null);
        assert.ok(result.diagnostics.some(d => d.blockId === block.id && d.property.startsWith('display.read')));
      }
      block.setFieldValue(JSON.stringify({ kind: 'player-value', property: 'creative' }), 'READ_CONTRACT');
      block.setFieldValue('floor', 'TRANSFORM');
      assert.ok(validateAndCompileWorkspace(workspace, 'invalid transform').diagnostics.some(d => d.code === 'INCOMPATIBLE_DISPLAY_TRANSFORM'));
      block.setFieldValue('standard', 'READ_MODE'); block.setFieldValue('execute()', 'READ_CONTRACT');
      assert.ok(compileWorkspace(workspace, 'standard ignores JSON').lua);
      block.setFieldValue('declared', 'READ_MODE'); block.setFieldValue('identity', 'TRANSFORM');
      const read: DialogueValueRead = { kind: 'memory-number', key: 'count', defaultValue: { kind: 'variable', scope: 'module', name: 'fallback' } };
      block.setFieldValue(JSON.stringify(read), 'READ_CONTRACT');
      assert.ok(validateAndCompileWorkspace(workspace, 'missing default').diagnostics.some(d => d.code === 'UNDECLARED_VARIABLE_REFERENCE'));
      const variable = workspace.newBlock('npc_lua_var'); variable.setFieldValue('fallback', 'NAME');
      variable.setFieldValue('number', 'MODE'); variable.setFieldValue('12.25', 'VALUE');
      const compiled = compileWorkspace(workspace, 'scoped default');
      assert.equal(compiled.state.usesHsqlMemory, true); assert.match(compiled.lua, /NPCC_PERSISTENCE_SCOPE_V1 display npc/);
      const imported = parseLuaToBlocklyState(compiled.lua); assert.deepEqual(imported.npcImport.issues, []);
      const restored = new Blockly.Workspace();
      try {
        Blockly.serialization.workspaces.load(imported, restored);
        const reader = restored.getBlocksByType('npc_say_value', false)[0];
        assert.deepEqual(JSON.parse(String(reader.getFieldValue('READ_CONTRACT'))), read);
        assert.deepEqual(dialogueFromGenerator(compileWorkspace(restored, 'scoped default').state, 'scoped default', persistence.scope),
          dialogueFromGenerator(compiled.state, 'scoped default', persistence.scope));
      } finally { restored.dispose(); }
      block.setEnabled(false);
      const disabled = compileWorkspace(workspace, 'disabled memory');
      assert.equal(disabled.state.usesHsqlMemory, false); assert.doesNotMatch(disabled.lua, /NPCC_PERSISTENCE_SCOPE_V1/);
      block.setEnabled(true); variable.setEnabled(false);
      assert.equal(validateAndCompileWorkspace(workspace, 'disabled default').lua, null);
    } finally { workspace.dispose(); }
  });

  it('runs the actual structured Blockly output in installed LuaJ and detects a false transform without sharing message arrays', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      const root = workspace.newBlock('npc_greeting'), choice = workspace.newBlock('npc_choice'), block = workspace.newBlock('npc_say_value');
      root.getInput('CHOICES')!.connection!.connect(choice.previousConnection!); choice.getInput('ACTIONS')!.connection!.connect(block.previousConnection!);
      block.setFieldValue('declared', 'READ_MODE'); block.setFieldValue('{"kind":"player-value","property":"health"}', 'READ_CONTRACT');
      block.setFieldValue('floor', 'TRANSFORM'); block.setFieldValue('HP %s / 100%%', 'TEXT'); block.setFieldValue('1001', 'MS');
      const compiled = compileWorkspace(workspace, 'structured native'), name = compiled.state.nodes.find(node => node.display)!.hook;
      const suffix = `\nlocal value=35.75\nlocal actor={getEntity=function() return {getHealth=function() return value end} end}\nlocal first={}\nassert(${name}(actor,first)==0)\nassert(first[1]=="HP 35 / 100%")\nvalue=7.2\nlocal second={}\nassert(${name}(actor,second)==0)\nassert(second[1]=="HP 7 / 100%" and first[1]=="HP 35 / 100%")\nvalue="wrong"\nassert(not pcall(${name},actor,{}))\nprint("LUAJ_STRUCTURED_DISPLAY_COMPLETE")`;
      const execute = (source: string) => spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar', 'lua', '-'], { input: source + suffix, encoding: 'utf8', timeout: 15000 });
      const correct = execute(compiled.lua); assert.equal(correct.error, undefined); assert.equal(correct.status, 0); assert.equal(correct.stderr, '');
      assert.match(correct.stdout, /LUAJ_STRUCTURED_DISPLAY_COMPLETE/);
      const changed = compiled.lua.replace('_value = math.floor(_value)', '_value = math.ceil(_value)'); assert.notEqual(changed, compiled.lua);
      const wrong = execute(changed); assert.equal(wrong.error, undefined);
      assert.ok(wrong.status !== 0 || wrong.stderr.includes('assertion failed')); assert.doesNotMatch(wrong.stdout, /LUAJ_STRUCTURED_DISPLAY_COMPLETE/);
    } finally { workspace.dispose(); }
  });

  it('decodes every observed type without executable input or mutable aliases', () => {
    for (const read of reads) {
      const source = display(read), decoded = decodeDialogueDisplay(source);
      assert.deepEqual(decoded.diagnostics, []); assert.deepEqual(decoded.display, source);
      assert.notEqual(decoded.display!.read, source.read);
      const compiled = compileDialogueValueRead(read);
      assert.ok(compiled.capabilities.length > 0);
      assert.equal(compiled.valueType === 'boolean', ['creative', 'memory-exists', 'flag', 'cooldown-active', 'table-exists'].includes(
        read.kind === 'player-value' ? read.property : read.kind));
      const hook = createDialogueDisplayHook(source);
      const { target, ...snapshot } = decoded.display!;
      assert.deepEqual(readDialogueDisplayHook(hook.body.join('\n'), hook.parameterNames), snapshot);
      assert.match(hook.body.join('\n'), /_message\[1\] = _text/);
      assert.doesNotMatch(hook.body.join('\n'), /string\.format|gsub/);
    }
    assert.equal(compileDialogueValueRead({ kind: 'conversation-state' }).valueType, 'text');
    assert.match(compileDialogueValueRead({ kind: 'conversation-state' }).lua, /type\(value\) ~= "string"/);
    assert.doesNotMatch(compileDialogueValueRead({ kind: 'conversation-state' }).lua, /getEntity/);
    assert.match(compileDialogueValueRead(reads[0]).lua, /LIVE_VALUE_PLAYER_UNAVAILABLE/);
    assert.match(compileDialogueValueRead(reads[0]).lua, /value ~= value/);
    assert.match(compileDialogueValueRead({ kind: 'player-value', property: 'creative' }).lua, /type\(value\) ~= "boolean"/);
    assert.equal(decodeDialogueValueRead({ kind: 'player-value', property: '__proto__' }).read, null);
    assert.deepEqual(decodeDialogueValueRead({ kind: 'conversation-state', extra: true }).diagnostics,
      [{ code: 'UNSUPPORTED_PROPERTY', property: 'extra' }]);
    for (const value of [null, false, 1, '', [], undefined]) {
      assert.equal(decodeDialogueValueRead(value).read, null); assert.equal(decodeDialogueDisplay(value).display, null);
    }
    const malformed = { ...reads[0] }; Reflect.set(malformed, 'property', 'execute()');
    assert.throws(() => compileDialogueValueRead(malformed), /INVALID_DIALOGUE_READ/);
  });

  it('rejects every malformed field, coercion and incompatible transform with precise paths', () => {
    const has = (input: unknown, code: string, property: string) => {
      const result = decodeDialogueDisplay(input); assert.equal(result.display, null);
      assert.ok(result.diagnostics.some(d => d.code === code && d.property === property), JSON.stringify(result));
    };
    has({ ...display(), extra: true }, 'UNSUPPORTED_PROPERTY', 'extra');
    has({ ...display(), read: { kind: 'future' } }, 'UNSUPPORTED_PERSISTENT_READ', 'read.kind');
    has({ ...display(), read: null }, 'EXPECTED_OBJECT', 'read');
    for (const target of ['', 1, 'a'.repeat(513)]) has({ ...display(), target }, 'INVALID_DISPLAY_TARGET', 'target');
    has({ ...display(), text: 1 }, 'EXPECTED_STRING', 'text');
    has({ ...display(), text: 'a'.repeat(65537) }, 'DISPLAY_TEXT_LIMIT', 'text');
    for (const duration of [-1, 0.1, '0', NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) has({ ...display(), duration }, 'INVALID_DURATION', 'duration');
    for (const transform of ['execute()', null, { toString: () => 'identity' }]) has({ ...display(), transform }, 'INVALID_DISPLAY_TRANSFORM', 'transform');
    for (const read of [{ kind: 'conversation-state' }, { kind: 'player-value', property: 'creative' }, reads[8]]) {
      has({ ...display(), read, transform: 'floor' }, 'INCOMPATIBLE_DISPLAY_TRANSFORM', 'transform');
    }
    has({ ...display(), transform: 'ceil-seconds' }, 'INCOMPATIBLE_DISPLAY_TRANSFORM', 'transform');
    assert.deepEqual(decodeDialogueDisplay({ ...display(), transform: 'floor' }).diagnostics, []);
    assert.deepEqual(decodeDialogueDisplay({ ...display({ kind: 'cooldown-remaining', actionId: 'daily' }), transform: 'ceil-seconds' }).diagnostics, []);
    assert.throws(() => createDialogueDisplayHook(Object.assign(display(), { duration: -1 })), /INVALID_DIALOGUE_DISPLAY/);
    assert.throws(() => createDialogueDisplayHook(display(), 'invalid-name'), /Invalid Lua identifier/);
    assert.throws(() => createDialogueDisplayHook(display(), 'message', 'invalid-name'), /Invalid Lua identifier/);
    assert.equal(dialogueDisplayText(''), '("")');
    assert.match(dialogueDisplayText('A\n"é" %% %s {name} {partner} {faction} {owner} {self} {entity}'), /tostring\(_value\)/);
  });

  it('recognizes owned metadata only with intact bodies and exact formal parameters', () => {
    const hook = createDialogueDisplayHook(display()), body = hook.body.join('\n');
    assert.equal(readDialogueDisplayHook('return 0', []), null);
    assert.throws(() => readDialogueDisplayHook('return 0\n' + body, ['_message']), /ALTERED_DIALOGUE_DISPLAY_BODY/);
    for (const json of ['', '{', 'null', '[]', '1', '"text"', '{}', '{"extra":true}']) {
      assert.throws(() => readDialogueDisplayHook(DIALOGUE_DISPLAY_MARKER + json, ['_message']), /INVALID_DIALOGUE_DISPLAY_METADATA/);
    }
    assert.throws(() => readDialogueDisplayHook(DIALOGUE_DISPLAY_MARKER.trimEnd(), []), /INVALID_DIALOGUE_DISPLAY_METADATA/);
    for (const [source, names] of [[body + '\nreturn 1', ['_message']], [body, []],
      [body.replace('_message[1] = _text', '_message[1] = "wrong"'), ['_message']]] as const) {
      assert.throws(() => readDialogueDisplayHook(source, names), /ALTERED_DIALOGUE_DISPLAY_BODY/);
    }
    assert.ok(readDialogueDisplayHook(body.split('\n').map(line => '  ' + line).join('\r\n'), ['_message']));
    assert.match(createDialogueDisplayHook({ ...display(), transform: 'floor' }).body.join('\n'), /math\.floor\(_value\)/);
    assert.match(createDialogueDisplayHook({ ...display({ kind: 'cooldown-remaining', actionId: 'daily' }), transform: 'ceil-seconds' }).body.join('\n'), /math\.ceil\(_value \/ 1000\)/);
  });

  it('requires declared storage only for persistent observations and preserves failure diagnostics', () => {
    for (const read of reads.slice(0, 7)) assert.deepEqual(validateDialogueDisplayPersistence(display(read), undefined), []);
    for (const read of reads.slice(7)) {
      assert.deepEqual(validateDialogueDisplayPersistence(display(read), persistence), []);
      assert.ok(validateDialogueDisplayPersistence(display(read), undefined).some(d => d.code === 'PERSISTENCE_REQUIRED'));
    }
    assert.ok(validateDialogueDisplayPersistence(Object.assign(display(), { read: null }), persistence).length);
    assert.ok(validateDialogueDisplayPersistence(display({ kind: 'stock', shopId: 'shop', typeId: 424 }),
      { ...persistence, features: [] }).some(d => d.code === 'PERSISTENCE_FEATURE_REQUIRED'));
    assert.ok(validateDialogueDisplayPersistence(display({ kind: 'table-text', table: 'missing', column: 'name', defaultValue: '' }), persistence).length);
  });

  it('requires a unique unhooked target and an explicit optional Continue, never an automatic effect', () => {
    assert.deepEqual(validateDialogueDisplayGraph(display(), 'reader', graph()), []);
    const terminal = graph(); terminal.set('message', { ...terminal.get('message')!, choices: [] });
    assert.deepEqual(validateDialogueDisplayGraph(display(), 'reader', terminal), []);
    const mutate: ((nodes: Map<string, DialogueDisplayNode>) => void)[] = [
      n => { n.delete('reader'); }, n => { n.delete('message'); },
      n => { n.set('reader', { ...n.get('reader')!, hooked: false }); },
      n => { n.set('reader', { ...n.get('reader')!, text: 'Changed' }); },
      n => { n.set('reader', { ...n.get('reader')!, duration: 1 }); },
      n => { n.set('reader', { ...n.get('reader')!, choices: [{ label: 'Skip', target: 'after' }] }); },
      n => { n.set('reader', { ...n.get('reader')!, reactions: [] }); },
      n => { n.set('reader', { ...n.get('reader')!, reactions: [{ code: 1, target: 'message' }] }); },
      n => { n.set('reader', { ...n.get('reader')!, reactions: [{ code: 0, target: 'after' }] }); },
      n => { n.set('message', { ...n.get('message')!, hooked: true }); },
      n => { n.set('message', { ...n.get('message')!, reactions: [{ code: 0, target: 'after' }] }); },
      n => { n.set('message', { ...n.get('message')!, text: 'Changed' }); },
      n => { n.set('message', { ...n.get('message')!, duration: 1 }); },
      n => { n.set('message', { ...n.get('message')!, choices: [{ label: 'Continue', target: 'after' }, { label: 'Other', target: 'after' }] }); },
      n => { n.set('message', { ...n.get('message')!, choices: [{ label: 'Skip', target: 'after' }] }); },
    ];
    for (const change of mutate) { const nodes = graph(); change(nodes); assert.ok(validateDialogueDisplayGraph(display(), 'reader', nodes).length); }
    assert.ok(validateDialogueDisplayGraph(Object.assign(display(), { text: null }), 'reader', graph()).length);
    const shared = project();
    const second = { ...shared.nodes[0], id: 'second' };
    assert.ok(validateDialogue({ ...shared, nodes: [...shared.nodes, second] }).some(d => d.code === 'SHARED_DISPLAY_TARGET'));
    assert.ok(validateDialogue({ ...shared, nodes: shared.nodes.map((n, i) => i === 0 ? { ...n, action: { kind: 'gravity', active: true } } : n) }).some(d => d.code === 'CONFLICTING_ENTRY_SEMANTICS'));
  });

  it('compiles all reads through bounded JSON and CLI with stable source maps and deterministic isolation', async () => {
    for (const read of reads) {
      const input = project(display(read)), decoded = decodeDialogueInput(input);
      assert.deepEqual(decoded.diagnostics, []); assert.deepEqual(decoded.ir, input);
      const compiled = compileDialogue(input); assert.deepEqual(compiled.diagnostics, []);
      assert.ok(compiled.sourceMap.some(span => span.nodeId === 'reader' && span.property.startsWith('display.body.')));
      assert.ok(compiled.sourceMap.some(span => span.nodeId === 'message' && span.property === 'text'));
      assert.deepEqual(compileDialogue({ ...input, nodes: [...input.nodes].reverse() }), compiled);
      compileDialogue(project({ ...display(), text: 'Other %s' })); assert.deepEqual(compileDialogue(input), compiled);
      const output: string[] = [];
      assert.equal(await runDialogueCli(['compile', '-'], { readSource: async () => JSON.stringify(input),
        writeArtifact: async () => { throw new Error('Unexpected write'); }, stdout: async text => { output.push(text); },
        stderr: async () => { throw new Error('Unexpected diagnostic'); } }), 0);
      assert.equal(output.join(''), compiled.lua + '\n');
    }
    const bad = { ...project(display({ kind: 'stock', shopId: 'shop', typeId: 424 })), persistence: undefined };
    const result = compileDialogue(bad); assert.equal(result.lua, null); assert.deepEqual(result.sourceMap, []);
    assert.equal(decodeDialogueInput(bad).ir, null);
    assert.ok(decodeDialogueInput({ ...project(), nodes: project().nodes.map((n, i) => i === 0 ? { ...n, display: null } : n) }).diagnostics.length);
    const output: string[] = [];
    assert.equal(await runDialogueCli(['compile', '-'], { readSource: async () => JSON.stringify(bad),
      stdout: async () => { throw new Error('Unsafe artifact'); }, writeArtifact: async () => { throw new Error('Unsafe write'); },
      stderr: async text => { output.push(text); } }), 1);
    assert.match(output.join(''), /PERSISTENCE_REQUIRED/);
  });

  it('shares fresh real Blockly reads with fluent declarations and round-trips exact editable fields', () => {
    registerAllBlocks(Blockly);
    const cases = [
      { type: 'npc_get_rep', fields: { NPC_ID: 'guild', TEXT: 'Reputation %s' } },
      { type: 'npc_get_cooldown_remaining', fields: { ACTION_ID: 'daily', TEXT: '%s seconds' } },
      { type: 'npc_get_stock', fields: { SHOP_ID: 'shop', ITEM_TYPE: 424, TEXT: 'Stock %s' } },
      { type: 'npc_get_world', fields: { KEY: 'event', DEFAULT: '', TEXT: 'Event %s' } },
      { type: 'npc_world_get', fields: { KEY: 'event', DEFAULT: 'storm', SUCCESS: 'Event {world_val}' } },
      ...['credits', 'health', 'maxHealth', 'factionId', 'sectorId', 'creative'].map(property => ({ type: 'npc_get_info', fields: { INFO_TYPE: property, TEXT: '%s 100%%' } })),
      ...['credits', 'health', 'maxHealth', 'factionId', 'sectorId', 'convState'].map(property => ({ type: 'npc_say_value', fields: { VALUE_TYPE: property, TEXT: '%s 100%%', MS: 0 } })),
    ];
    for (const entry of cases) {
      const workspace = new Blockly.Workspace(), restored = new Blockly.Workspace();
      try {
        const root = workspace.newBlock('npc_greeting'), choice = workspace.newBlock('npc_choice'), action = workspace.newBlock(entry.type), after = workspace.newBlock('npc_say');
        root.setFieldValue('display', 'PROJECT_ID'); root.setFieldValue('npc', 'MODULE_ID');
        root.getInput('CHOICES')!.connection!.connect(choice.previousConnection!);
        choice.getInput('ACTIONS')!.connection!.connect(action.previousConnection!);
        action.nextConnection!.connect(after.previousConnection!);
        for (const [name, value] of Object.entries(entry.fields)) action.setFieldValue(String(value), name);
        const compiled = compileWorkspace(workspace, 'display parity');
        assert.match(compiled.lua, /NPCC_DISPLAY_V1/);
        assert.ok(compiled.sourceMap.some(span => span.blockId === action.id && span.property.startsWith('hook.body.')));
        const adapted = dialogueFromGenerator(compiled.state, 'display parity', persistence.scope);
        assert.deepEqual(adapted.diagnostics, []);
        const semantic = adapted.ir!.nodes.find(node => node.display)!.display!;
        const script = new ScriptDefinition({ name: adapted.ir!.name,
          ...(adapted.ir!.persistence ? { db: new HsqlState(persistence.scope) } : {}) });
        const nodes = new Map(adapted.ir!.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
        for (const node of adapted.ir!.nodes) {
          const native = nodes.get(node.id)!;
          if (node.display) native.setHook(script.db ? script.db.displayHook(node.display) : Hooks.display(node.display));
          for (const route of node.reactions ?? []) native.addReaction(route.code, nodes.get(route.target)!);
          for (const choice of node.choices) native.addChoice(choice.label, nodes.get(choice.target)!);
        }
        script.root = nodes.get(adapted.ir!.root)!;
        assert.deepEqual(dialogueFromScript(script), adapted);
        assert.deepEqual(compileDialogue(dialogueFromScript(script).ir!), compileDialogue(adapted.ir!));
        assert.match(LuaEmitter.emit(script), /NPCC_DISPLAY_V1/);
        Blockly.serialization.workspaces.load(parseLuaToBlocklyState(compiled.lua), restored);
        const imported = restored.getAllBlocks(false).find(block => block.type === entry.type)!;
        assert.ok(imported);
        for (const name of Object.keys(entry.fields)) assert.equal(imported.getFieldValue(name), action.getFieldValue(name));
        assert.deepEqual(dialogueFromGenerator(compileWorkspace(restored, 'display parity').state, 'display parity', persistence.scope), adapted);
        assert.equal(dialogueDisplayBlock(semantic).fields.TEXT, semantic.text);
        const canonical = compileDialogue(adapted.ir!).lua!;
        const canonicalState = parseLuaToBlocklyState(canonical);
        assert.ok(JSON.stringify(canonicalState).includes('npc_say'));
      } finally { restored.dispose(); workspace.dispose(); }
    }
    const direct = createGenerator(); direct.state.rootVar = direct.makeNode('Root');
    direct.processActionBlock({ type: 'npc_get_rep', getFieldValue: (key: string) => ({ NPC_ID: 'guild', TEXT: '%s' })[key], getNextBlock: () => null }, direct.state.rootVar);
    assert.equal(direct.state.usesReputation, true);
    const directStock = createGenerator(); directStock.state.rootVar = directStock.makeNode('Root');
    directStock.processActionBlock({ type: 'npc_get_stock', getFieldValue: (key: string) => ({ SHOP_ID: 'shop', ITEM_TYPE: 424, TEXT: '%s' })[key], getNextBlock: () => null }, directStock.state.rootVar);
    assert.equal(directStock.state.usesShopStock, true);
  });

  it('preserves legacy origins and represents structured observations without changing units', () => {
    for (const type of Object.keys(LIVE_VALUE_DEFAULTS)) {
      const fields = type === 'npc_get_stock' ? { ITEM_TYPE: 424 } : {};
      const legacy = liveValueContract(type, fields), shared = liveValueContract(type, fields, 'shared-v1');
      assert.equal(liveValueDisplay(legacy, 'message'), null);
      assert.ok(liveValueDisplay(shared, 'message'));
      assert.deepEqual(readLiveValueContract('liveValueHook_test', shared.body.join('\n'), ['_message']), shared);
      assert.match(shared.body[0], /NPCC_LIVE_VALUE_V1/); assert.match(shared.body[1], /NPCC_DISPLAY_V1/);
      assert.throws(() => readLiveValueContract('liveValueHook_test', shared.body.join('\n') + '\nreturn 1', ['_message']), /MODIFIED_IMPORTED_LIVE_VALUE_CONTRACT/);
    }
    assert.throws(() => liveValueContract('npc_get_rep', {}, Reflect.get({ invalid: 'invalid' }, 'invalid')), /UNSUPPORTED_DISPLAY_PROFILE/);
    for (const value of [display({ kind: 'memory-number', key: 'visits', defaultValue: 0 }),
      { ...display({ kind: 'reputation', npcId: 'guild' }), duration: 2000, transform: 'floor' },
      { ...display({ kind: 'reputation', npcId: 'guild' }), duration: 1 },
      display({ kind: 'player-value', property: 'health' }),
      display({ kind: 'player-value', property: 'creative' }),
      { ...display({ kind: 'cooldown-remaining', actionId: 'daily' }), duration: 2000 }]) {
      const block = dialogueDisplayBlock(value);
      assert.equal(block.fields.READ_MODE, 'declared');
      assert.deepEqual(JSON.parse(block.fields.READ_CONTRACT), value.read);
      assert.equal(block.fields.TRANSFORM, value.transform);
      assert.equal(block.fields.TEXT, value.text);
      assert.equal(block.fields.MS, value.duration);
    }
    assert.throws(() => dialogueDisplayBlock({ ...display({ kind: 'player-value', property: 'creative' }), transform: 'floor' }), /INVALID_EDITOR_DISPLAY/);
    assert.throws(() => dialogueDisplayBlock({ ...display(), duration: -1 }), /INVALID_EDITOR_DISPLAY/);
    assert.equal(dialogueDisplayBlock({ ...display({ kind: 'conversation-state' }), duration: 0 }).type, 'npc_say_value');
    const native = scriptFromIR(project());
    assert.ok(dialogueFromScript(native).ir);
    native.root!.hook!.body.push('return 1'); assert.equal(dialogueFromScript(native).ir, null);
    assert.throws(() => LuaEmitter.emit(native), /ALTERED_DIALOGUE_DISPLAY_BODY/);
    const workspace = new Blockly.Workspace();
    try { assert.equal(validateAndCompileWorkspace(workspace, 'missing').lua, null); }
    finally { workspace.dispose(); }
  });
});
