/** Independent bounded wait authoring, admission and ownership regressions. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { createDialogueWaitHook, readDialogueWaitHook, DIALOGUE_WAIT_MARKER } from '../src/core/DialogueWaitAuthoring.js';
import { semanticsForHook } from '../src/core/DialogueHookSemantics.js';
import { Hooks, type HookDefinition } from '../src/core/Hook.js';
import { DialogNode } from '../src/core/DialogNode.js';
import { ScriptDefinition } from '../src/core/ScriptDefinition.js';
import { LuaEmitter } from '../src/emitter/LuaEmitter.js';
import { compileNativeDialogue } from '../src/emitter/NativeDialogueEmitter.js';
import { lowerScriptDefinition } from '../src/emitter/ScriptDefinitionLowering.js';
import { dialogueFromScript, dialogueFromGenerator, type DialogueGeneratorInput } from '../src/core/DialogueAdapters.js';
import { genSequenceAction } from '../ui/src/generator/actions/sequences.js';
import { emitNativeWaitEntryRuntime } from '../src/emitter/NativeWaitEntry.js';
import { compileDialogue, validateDialogue, type DialogueIR, type DialogueDiagnostic } from '../src/core/DialogueIR.js';
import { decodeDialogueInput } from '../src/core/DialogueInput.js';
import { validateDialogueEntry, validateDialogueDependencies } from '../src/core/DialogueSemanticValidation.js';
import { dialogueRuntimeRequirements } from '../src/core/DialogueRuntimeRequirements.js';
import { validateHookDefinition } from '../src/core/HookContract.js';
import { projectFromDialogue, projectDialogueIR, serializeNpcProject, loadNpcProject } from '../src/project/NpcProject.js';
import { type DialogueWait } from '../src/core/DialogueWaits.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { projectBlocklyProjection } from '../ui/src/projectProjection.js';
import { extractGlobalFunctions } from '../ui/src/parser/lua-functions.js';

registerAllBlocks(Blockly);
const wait: DialogueWait = { condition: { kind: 'credits', operator: '>=', amount: 100 }, intervalMs: 100,
  timeoutMs: 500, profile: 'native-conversation/v1', cancellation: 'owner-or-explicit' };
function ir(): DialogueIR {
  return { version: 1, name: 'bounded_wait', root: 'wait', nodes: [
    { id: 'wait', kind: 'text', text: 'Waiting', duration: 0, choices: [], wait,
      reactions: [0, 1, 2, 3].map(code => ({ code, target: 'outcome-' + code })) },
    ...[0, 1, 2, 3].map(code => ({ id: 'outcome-' + code, kind: 'text' as const, text: 'Outcome ' + code, duration: 0, choices: [] })),
  ] };
}
describe('bounded wait declarations across shared consumers', () => {
  it('rejects player-choice escapes in fluent and native waits while preserving disabled choices', () => {
    const root = new DialogNode('waiting', 'Waiting', 0).setHook(Hooks.wait(wait));
    const done = new DialogNode('done', 'Done', 0);
    for (const code of [0, 1, 2, 3]) root.addReaction(code, done);
    root.addChoice('Skip the wait', done);
    const script = new ScriptDefinition({ name: 'wait_choices' }); script.root = root;
    assert.ok(dialogueFromScript(script).diagnostics.some(issue => issue.code === 'INVALID_WAIT_ENTRY_PRESENTATION'));
    const rejected = (error: unknown) => {
      const failure = error as Error & { code: string; nodeId: string; property: string; blockId?: string };
      assert.equal(failure.code, 'INVALID_WAIT_ENTRY_PRESENTATION');
      assert.equal(failure.nodeId, 'waiting'); assert.equal(failure.property, 'wait');
      return true;
    };
    assert.throws(() => LuaEmitter.emit(script), rejected);
    const lowered = lowerScriptDefinition(script);
    for (const targetVarName of ['done', { varName: 'done' }]) {
      for (const disabled of [undefined, false, true]) {
        const input = { ...lowered, nodes: lowered.nodes.map(node => node.varName === 'waiting'
          ? { ...node, blockId: 'wait-block', choices: [{ label: 'Skip the wait', targetVarName, disabled }] } : node) };
        if (disabled) {
          const result = compileNativeDialogue(input);
          assert.match(result.lua, /_npcWaitBindEntry/);
          assert.doesNotMatch(result.lua, /^\s*waiting:add\(done,.*Skip the wait/m);
        } else {
          assert.throws(() => compileNativeDialogue(input), error => {
            rejected(error);
            assert.equal((error as { blockId: string }).blockId, 'wait-block');
            return true;
          });
        }
      }
    }
  });

  it('owns metadata, uses per-entry generations and refuses altered or displaced markers', () => {
    assert.match(emitNativeWaitEntryRuntime(), /NPCC_NEUTRAL_WAIT_ENTRY_V1/);
    const input = structuredClone(wait), hook = createDialogueWaitHook(input), source = hook.body.join('\n');
    assert.deepEqual(readDialogueWaitHook(source), wait);
    assert.deepEqual(readDialogueWaitHook(hook.body.map(line => '  ' + line).join('\r\n')), wait);
    assert.equal(readDialogueWaitHook('return 0'), null);
    assert.match(source, /function\(dialogObject\)/);
    assert.match(source, /java.util.UUID/);
    assert.deepEqual(hook.parameterNames, []); assert.deepEqual(hook.params, []);
    assert.equal(createDialogueWaitHook(wait, 'customWait').funcName, 'customWait');
    assert.notEqual(createDialogueWaitHook({ ...wait, timeoutMs: 501 }).funcName, hook.funcName);
    Object.assign(input.condition, { amount: 0 }); assert.deepEqual(hook.wait, wait);
    assert.deepEqual(Hooks.wait(wait), hook);
    for (const source of [DIALOGUE_WAIT_MARKER, DIALOGUE_WAIT_MARKER + '{', DIALOGUE_WAIT_MARKER + '{}'])
      assert.throws(() => readDialogueWaitHook(source), /INVALID_WAIT_METADATA/);
    for (const altered of [source + '\nreturn 0', source.replace('randomUUID()', 'randomUUIDx()'), 'return 0\n' + source])
      assert.throws(() => readDialogueWaitHook(altered), /ALTERED_WAIT_BODY/);
    assert.throws(() => readDialogueWaitHook('return 0\n' + DIALOGUE_WAIT_MARKER.trimEnd()), /ALTERED_WAIT_BODY/);
    assert.throws(() => createDialogueWaitHook({ ...wait, intervalMs: 0 }), /INVALID_WAIT_DECLARATION/);
    assert.throws(() => createDialogueWaitHook(wait, 'end'), /Invalid Lua identifier/);
  });

  it('accepts exactly one matching declaration and rejects bindings, opaque source and runtime helper collisions', () => {
    const hook = createDialogueWaitHook(wait);
    const diagnostics: DialogueDiagnostic[] = [];
    assert.deepEqual(semanticsForHook(hook, 'wait', diagnostics), { wait }); assert.deepEqual(diagnostics, []);
    for (const altered of [
      { ...hook, bindings: [] }, { ...hook, condition: wait.condition }, { ...hook, opaque: true },
      { ...hook, unsupportedNative: 'blocked' }, { ...hook, body: ['return 0'] },
      { ...hook, params: ['1'] }, { ...hook, parameterNames: ['x'] },
      { ...hook, wait: { ...wait, timeoutMs: 0 } }, { ...hook, funcName: '_npcWaitStart' },
    ]) {
      const rejected: DialogueDiagnostic[] = [];
      assert.equal(semanticsForHook(altered as HookDefinition, 'wait', rejected), undefined);
      assert.ok(rejected.length);
    }
    const legacyNoArrays = { ...hook, params: undefined, parameterNames: undefined };
    assert.deepEqual(semanticsForHook(legacyNoArrays, 'wait', []), { wait });
    for (const funcName of ['_npcWaitStart', '_npcWaitPoll', '_npcWaitComplete', '_npcWaitCancel', '_npcWaitInspect', '_npcWaitBindState', '_npcWaitBindEntry', '__npc_waitOther'])
      assert.throws(() => validateHookDefinition({ funcName, body: ['return 0'] }), /reserved/);
  });

  it('validates four complete outcomes, timing, presentation, conflicts and nested dependencies without native execution', () => {
    assert.deepEqual(validateDialogue(ir()), []);
    assert.deepEqual(decodeDialogueInput(ir()).ir, ir());
    for (const update of [
      { wait: { ...wait, timeoutMs: 0 } }, { wait: { ...wait, extra: true } },
      { reactions: [{ code: 0, target: 'outcome-0' }] }, { reactions: [{ code: -1, target: 'wait' }] },
      { action: { kind: 'adjust-credits', amount: 1 } }, { condition: wait.condition },
      { runtimeRead: {} }, { display: {} }, { customEffect: {} }, { bindings: [] },
      { duration: 1 }, { choices: [{ label: 'Skip', target: 'outcome-0' }] },
    ]) {
      const changed = structuredClone(ir()); Object.assign(changed.nodes[0], update);
      assert.equal(decodeDialogueInput(changed).ir, null);
    }
    const node = ir().nodes[0];
    assert.ok(validateDialogueEntry({ ...node, wait: { ...wait, condition: { kind: 'persistent', read: { kind: 'stock', shopId: 'shop', typeId: 5 }, operator: '>=', value: 1 } } }, null)
      .some(issue => issue.code === 'PERSISTENCE_REQUIRED'));
    const variableWait = { ...wait, condition: { kind: 'credits' as const, operator: '>=' as const,
      amount: { kind: 'variable' as const, name: 'minimum', scope: 'module' as const } } };
    const variable = { ...node, wait: variableWait };
    assert.ok(validateDialogueDependencies([variable], new Set(), new Set()).diagnostics.some(issue => issue.property === 'wait.condition.amount.name'));
    assert.deepEqual(validateDialogueDependencies([variable], new Set(), new Set(['minimum'])).diagnostics, []);
    const requirements = dialogueRuntimeRequirements(ir()).requirements!;
    assert.equal(requirements.status, 'declared-not-qualified');
    assert.ok(requirements.capabilities.includes('native.conversation.bounded-wait'));
    assert.ok(requirements.capabilities.includes('native.player.credits.read'));
    assert.match(requirements.services.find(service => service.id === 'bounded-conversation-wait')!.policy, /neutral-entry-adapter.*lifecycle-qualification-required/);
    assert.match(requirements.services.find(service => service.id === 'bounded-conversation-wait')!.policy, /Java-9\+-privateLookupIn; one-owned-class-per-engine-loader/);
  });

  it('preserves durable project semantics and maps neutral construction to stable business/block ownership', () => {
    let counter = 0;
    const project = projectFromDialogue(ir(), { engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'wait-' + ++counter);
    const restored = loadNpcProject(serializeNpcProject(project)).project!;
    const projected = projectDialogueIR(restored, restored.semantics.dialogues[0].id);
    assert.deepEqual(projected.diagnostics, []);
    assert.deepEqual(projected.ir!.nodes.find(node => node.wait)!.wait, wait);
    const result = compileDialogue(ir(), { origins: new Map([['wait', { blockId: 'editor-wait' }]]) });
    assert.deepEqual(result.diagnostics, []); assert.equal(typeof result.lua, 'string');
    assert.match(result.lua!, /NPCC_NEUTRAL_WAIT_ENTRY_V1/);
    assert.match(result.lua!, /dSys:add\(factory\)\n  _npcWaitBindEntry\(entry_4, bindings, hook_instance_1\)/);
    assert.match(result.lua!, /entry_4:addReaction\(hook_instance_1, -1, entry_4\)/);
    for (const property of ['wait', 'wait.pending', 'wait.profile', 'wait.cancellation', 'wait.condition', 'wait.intervalMs', 'wait.timeoutMs',
      'wait.body.0', 'wait.body.1', 'wait.body.2']) {
      const span = result.sourceMap.find(span => span.nodeId === 'wait' && span.property === property)!;
      assert.ok(span, property); assert.equal(span.blockId, 'editor-wait');
      assert.ok(result.lua!.split('\n')[span.start.line - 1].trim());
    }
    assert.deepEqual(ir().nodes[0].reactions!.map(route => route.code), [0, 1, 2, 3]);
    const root = new DialogNode('wait', 'Waiting', 0).setHook(Hooks.wait(wait));
    for (const code of [0, 1, 2, 3]) root.addReaction(code, new DialogNode('outcome_' + code, String(code), 0));
    const script = new ScriptDefinition({ name: 'bounded_wait' }); script.root = root;
    assert.deepEqual(dialogueFromScript(script).diagnostics, []);
    assert.match(LuaEmitter.emit(script), /_npcWaitBindEntry/);
  });

  it('rejects mismatched visual wait declarations and never loses an unattached wait', () => {
    const hook = createDialogueWaitHook(wait);
    const state = (): DialogueGeneratorInput => ({ ...createGenerator().state, rootVar: 'wait',
      nodes: ir().nodes.map(node => ({ varName: node.id, text: node.text, ms: node.duration,
        choices: [], reactions: node.reactions ?? [], hook: node.id === 'wait' ? hook.funcName : null,
        ...(node.wait ? { wait: node.wait } : {}) })),
      hooks: new Map([[hook.funcName, { body: hook.body, parameterNames: [], wait }]]) });
    assert.deepEqual(dialogueFromGenerator(state(), 'bounded_wait').diagnostics, []);
    for (const [attachment, declaration] of [
      [{ ...wait, intervalMs: 0 }, wait], [wait, { ...wait, timeoutMs: 0 }],
      [wait, { ...wait, timeoutMs: 501 }],
    ]) {
      const input = state();
      const changed = { ...input, nodes: input.nodes.map(node => node.varName === 'wait' ? { ...node, wait: attachment } : node),
        hooks: new Map([[hook.funcName, { body: hook.body, parameterNames: [], wait: declaration }]]) };
      const result = dialogueFromGenerator(changed, 'bounded_wait');
      assert.equal(result.ir, null);
      assert.ok(result.diagnostics.some(issue => issue.property === 'hook.wait' && issue.nodeId === 'wait'));
    }
    const input = state();
    const definitionOnly = { ...input, nodes: input.nodes.map(node => ({ ...node, wait: undefined })) };
    assert.deepEqual(dialogueFromGenerator(definitionOnly, 'bounded_wait').ir!.nodes.find(node => node.wait)!.wait, wait);
    const orphan = { ...input, nodes: input.nodes.map(node => ({ ...node, hook: null })), hooks: new Map() };
    const rejected = dialogueFromGenerator(orphan, 'bounded_wait');
    assert.equal(rejected.ir, null);
    assert.ok(rejected.diagnostics.some(issue => issue.property === 'wait' && issue.nodeId === 'wait'));
  });

  it('keeps whole-object, nested persistence and absent-route diagnostics explicit', () => {
    const node = ir().nodes[0];
    const invalid = { ...node, wait: null as unknown as DialogueWait };
    assert.ok(decodeDialogueInput({ ...ir(), nodes: [invalid] }).diagnostics.some(issue => issue.code === 'EXPECTED_OBJECT' && issue.property === 'wait'));
    assert.ok(validateDialogueEntry(invalid, null).some(issue => issue.code === 'EXPECTED_OBJECT' && issue.property === 'wait'));
    assert.ok(validateDialogueEntry({ ...node, wait: { ...wait, timeoutMs: 0 } }, null)
      .some(issue => issue.code === 'INVALID_WAIT_TIMING' && issue.property === 'wait.timeoutMs'));
    assert.ok(validateDialogueEntry({ ...node, reactions: undefined }, null, 'guarded-native')
      .some(issue => issue.code === 'INCOMPLETE_WAIT_RESULTS'));
    const persistentWait: DialogueWait = { ...wait, condition: { kind: 'persistent',
      read: { kind: 'memory-number', key: 'x'.repeat(255), defaultValue: 0 }, operator: '>=', value: 1 } };
    const issues = validateDialogueEntry({ ...node, wait: persistentWait }, {
      profile: 'hsqldb-world/v1', scope: { projectId: 'wait_test', moduleId: 'main' }, tables: [], features: ['memory'],
    });
    assert.ok(issues.some(issue => issue.code === 'PERSISTENCE_KEY_LIMIT' && issue.property === 'wait.condition.read.key'));
  });

  it('creates all four fallback paths and rejects invalid profiles or nonnumeric timing without coercion', () => {
    const workspace = new Blockly.Workspace();
    try {
      const block = workspace.newBlock('npc_wait_until');
      block.setFieldValue('bounded-v1', 'WAIT_PROFILE'); block.setFieldValue('', 'WAIT');
      const condition = workspace.newBlock('npc_cond_custom'); condition.setFieldValue('false', 'EXPR');
      block.getInput('COND')!.connection!.connect(condition.outputConnection!);
      const generator = createGenerator(), root = generator.processActionBlock(block, null);
      generator.state.rootVar = root;
      const result = dialogueFromGenerator(generator.state, 'fallback_wait');
      assert.deepEqual(result.diagnostics, []);
      const node = result.ir!.nodes.find(node => node.wait)!;
      assert.equal(node.text, 'Please wait...');
      assert.deepEqual(node.reactions!.map(route => result.ir!.nodes.find(target => target.id === route.target)!.text),
        ['Done!', 'Wait timed out.', 'Wait failed.', 'Wait cancelled.']);
      // A foreign/future serialized field is tested at the generator port;
      // Blockly's dropdown itself refuses loading values outside its options.
      const fields = { WAIT_PROFILE: 'future-v9' };
      const foreign = { type: 'npc_wait_until', getFieldValue: (name: string) => fields[name as keyof typeof fields] };
      assert.throws(() => genSequenceAction(foreign, {}), /INVALID_WAIT_AUTHORING_PROFILE/);
      block.setFieldValue('1e2', 'INTERVAL_MS');
      assert.throws(() => generator.processActionBlock(block, null), /INVALID_WAIT_DECLARATION/);
    } finally { workspace.dispose(); }
  });

  it('adapts real Blockly bounded drafts, keeps old workspaces legacy and rejects custom Lua predicates', () => {
    const workspace = new Blockly.Workspace();
    try {
      const source = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Hello' }, inputs: {
        CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Wait' }, inputs: { ACTIONS: { block: {
          type: 'npc_wait_until', id: 'wait-block', fields: { WAIT_PROFILE: 'bounded-v1', WAIT: 'Waiting', INTERVAL_MS: '100', TIMEOUT_MS: '500' },
          inputs: { COND: { block: { type: 'npc_cond_player_value', fields: { VALUE_TYPE: 'credits', OP: '>=', VALUE: '100' } } },
            ...Object.fromEntries(['DONE', 'TIMEOUT', 'FAILURE', 'CANCELLED'].map(socket => [socket, { block: { type: 'npc_say', fields: { TEXT: socket, MS: 0 } } }])) },
        } } } } },
      } }] } };
      Blockly.serialization.workspaces.load(source, workspace);
      const before = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
      const generator = createGenerator(); generator.processActionBlock(workspace.getTopBlocks(false)[0], null);
      const adapted = dialogueFromGenerator(generator.state, 'bounded_wait');
      assert.deepEqual(adapted.diagnostics, []);
      const node = adapted.ir!.nodes.find(node => node.wait)!;
      assert.deepEqual(node.wait, wait); assert.equal(node.duration, 0);
      assert.deepEqual(node.reactions!.map(route => route.code), [0, 1, 2, 3]);
      const compiled = compileWorkspace(workspace, 'bounded_wait');
      const imported = parseLuaToBlocklyState(compiled.lua);
      assert.deepEqual(imported.npcImport.issues, []);
      const restored = new Blockly.Workspace();
      try {
        Blockly.serialization.workspaces.load(imported, restored);
        const again = dialogueFromGenerator(compileWorkspace(restored, 'bounded_wait').state, 'bounded_wait');
        assert.deepEqual(again.diagnostics, []);
        assert.deepEqual(again.ir!.nodes.find(node => node.wait)!.wait, wait);
      } finally { restored.dispose(); }
      assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(workspace)), before);
      const block = workspace.getBlockById('wait-block')!;
      block.setFieldValue('0', 'TIMEOUT_MS');
      assert.throws(() => compileWorkspace(workspace, 'bounded_wait'), /INVALID_WAIT_DECLARATION/);
      block.setFieldValue('500', 'TIMEOUT_MS');
      block.getInputTargetBlock('COND')!.dispose();
      assert.throws(() => compileWorkspace(workspace, 'bounded_wait'), /WAIT_CONDITION_REQUIRED/);
      const condition = workspace.newBlock('npc_cond_custom'); condition.setFieldValue('untrustedLua()', 'EXPR');
      block.getInput('COND')!.connection!.connect(condition.outputConnection!);
      assert.throws(() => compileWorkspace(workspace, 'bounded_wait'), /UNSUPPORTED_WAIT_CONDITION/);
      block.setFieldValue('legacy-v1', 'WAIT_PROFILE');
      assert.throws(() => compileWorkspace(workspace, 'bounded_wait'), /UNQUALIFIED_POLLING/);
    } finally { workspace.dispose(); }
  });

  it('rejects incomplete, reassigned, reordered or altered native wait protocols without evaluating Lua', () => {
    const input = ir(); input.root = 'greeting';
    input.nodes.unshift({ id: 'greeting', kind: 'text', text: 'Hello', duration: 0,
      choices: [{ label: 'Wait', target: 'wait' }] });
    const source = compileDialogue(input).lua!;
    assert.deepEqual(parseLuaToBlocklyState(source).npcImport.issues, []);
    const binder = /  _npcWaitBindEntry\((\w+), bindings, (\w+)\)/.exec(source)!;
    const [line, node, hook] = binder;
    const pending = `  ${node}:addReaction(${hook}, -1, ${node})`;
    const name = /function (wait_entry_\d+)\(dialogObject\)/.exec(source)![1];
    const declaration = new RegExp('local ' + node + ' = [^\\n]+').exec(source)![0];
    for (const altered of [
      source.replace(line, ''), source.replace(line, line + '\n' + line),
      source.replace(line, '').replace('  dSys:add(factory)', line + '\n  dSys:add(factory)'),
      source.replace(line, '').replace('  return dSys', '  return dSys\n' + line),
      source.replace(line, line.replace(hook, 'unknown_hook')),
      source.replace(line, line.replace(node, 'unknown_node')),
      source.replace('  return dSys', ''), source.replace(pending, ''),
      source.replace(pending, pending.replace(`-1, ${node}`, '-1, entry_0')),
      source.replace(line, line + '\n  ' + node + ':setEntryMarking("changed")'),
      source.replace(line, line + '\n  _npcWaitBindEntry(entry_0, bindings, ' + hook + ')'),
      source.replace(declaration, '-- [DISABLED] ' + declaration),
      source.replace(declaration, declaration.replace(', 0)', ', 1)')),
      source.replace(`"__npc_result_1", {}`, `"${name}", {}`),
      source.replace(`"__npc_result_1", {}`, `"${name}", {}`)
        .replace(new RegExp('  ' + node + ':addReaction\\([^\\n]+\\)\\n', 'g'), ''),
      source.replace(`function ${name}(dialogObject)`, `function ${name}(dialogObject, x)`)
        .replace('"__npc_result_1", {}', '"__npc_result_1", {1}'),
      source.replace(pending, pending + '\n  ' + node + ':add(entry_0, "Skip")'),
      source.replace('_result == 3', '_result == 4').replace(`${hook}, 3,`, `${hook}, 4,`),
      source.replace('  dSys:add(factory)\n', '').replace('  -- Dialog nodes', '  dSys:add(factory)\n  -- Dialog nodes'),
      source.replace('  dSys:add(factory)', '  -- [DISABLED] dSys:add(factory)'),
      source.replace('randomUUID()', 'randomUUIDx()'),
    ]) assert.throws(() => parseLuaToBlocklyState(altered), /WAIT|guard|ALTERED_WAIT/);
    for (const altered of [
      source.replace('stateHook:setAccessible(true)', 'stateHook:setAccessible(false)'),
      source.replace('factoryState:setAccessible(true)', 'factoryState:setAccessible(false)'),
    ]) {
      assert.notEqual(altered, source);
      assert.ok(parseLuaToBlocklyState(altered).npcImport.issues.length > 0);
    }
    for (const fn of extractGlobalFunctions(source).filter(fn => fn.name.startsWith('_npcWait'))) {
      const altered = source.slice(0, fn.start) + source.slice(fn.end);
      assert.ok(parseLuaToBlocklyState(altered).npcImport.issues.some(issue => issue.code === 'MISSING_WAIT_RUNTIME_FUNCTION'), fn.name);
    }
  });

  it('projects a saved wait into actual Blockly without exposing the native pending edge or changing business IDs', () => {
    const input = ir(); input.root = 'greeting';
    input.nodes.unshift({ id: 'greeting', kind: 'text', text: 'Hello', duration: 0,
      choices: [{ label: 'Wait', target: 'wait' }] });
    let next = 0; const allocate = () => 'projection-wait-' + ++next;
    const original = projectFromDialogue(input, { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, allocate);
    const result = projectBlocklyProjection(Blockly, original, original.semantics.dialogues[0].id, allocate);
    assert.equal(result.editable, true, JSON.stringify(result.diagnostics));
    assert.deepEqual(result.project.semantics, original.semantics);
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(result.state, workspace);
      const block = workspace.getAllBlocks(false).find(block => block.type === 'npc_wait_until')!;
      assert.equal(block.getFieldValue('WAIT_PROFILE'), 'bounded-v1');
      assert.equal(block.getFieldValue('TIMEOUT_MS'), '500');
      for (const socket of ['COND', 'DONE', 'TIMEOUT', 'FAILURE', 'CANCELLED']) assert.ok(block.getInputTargetBlock(socket));
      const compilation = compileWorkspace(workspace, 'project_wait');
      assert.deepEqual(compilation.state.nodes.find(node => node.wait).reactions.map(route => route.code), [0, 1, 2, 3]);
      const cached = projectBlocklyProjection(Blockly, result.project, original.semantics.dialogues[0].id,
        () => { throw new Error('The verified workspace must preserve block IDs'); });
      assert.equal(cached.editable, true);
    } finally { workspace.dispose(); }
  });

  it('retains module thresholds and distinct wait owners without duplicating the native runtime', () => {
    const base = ir();
    const input: DialogueIR = { ...base, root: 'greeting', variables: [{ name: 'minimum', scope: 'module', value: 100 }],
      nodes: [{ id: 'greeting', kind: 'text', text: 'Hello', duration: 0,
        choices: [{ label: 'First', target: 'wait' }, { label: 'Second', target: 'second' }] },
      ...base.nodes.map(node => node.wait ? { ...node, wait: { ...wait, condition: { kind: 'credits' as const,
        operator: '>=' as const, amount: { kind: 'variable' as const, scope: 'module' as const, name: 'minimum' } } } } : node),
      { id: 'second', kind: 'text', text: 'Other wait', duration: 0, choices: [], wait: { ...wait, timeoutMs: 1000 },
        reactions: [0, 1, 2, 3].map(code => ({ code, target: 'second-outcome-' + code })) },
      ...[0, 1, 2, 3].map(code => ({ id: 'second-outcome-' + code, kind: 'text' as const, text: 'Second ' + code, duration: 0, choices: [] })),
    ] };
    const emitted = compileDialogue(input); assert.deepEqual(emitted.diagnostics, []);
    assert.equal(emitted.lua!.match(/-- NPCC_NEUTRAL_WAIT_ENTRY_V1/g)!.length, 1);
    assert.equal(emitted.lua!.match(/  _npcWaitBindEntry\(/g)!.length, 2);
    const imported = parseLuaToBlocklyState(emitted.lua!); assert.deepEqual(imported.npcImport.issues, []);
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(imported, workspace);
      const again = dialogueFromGenerator(compileWorkspace(workspace, 'threshold_waits').state, 'threshold_waits');
      assert.deepEqual(again.diagnostics, []); assert.deepEqual(again.ir!.variables, input.variables);
      assert.deepEqual(again.ir!.nodes.filter(node => node.wait).map(node => node.wait), input.nodes.filter(node => node.wait).map(node => node.wait));
    } finally { workspace.dispose(); }
  });

  it('preserves imported shared terminal outcomes without merging distinct equal-text destinations', () => {
    for (const targets of [['common','common','common','common'], ['success','common','common','common'],
      ['first','second','third','fourth']]) {
      const input = ir(); input.root = 'greeting';
      input.nodes = [{ id:'greeting',kind:'text',text:'Hello',duration:0,choices:[{label:'Wait',target:'wait'}] },
        { ...input.nodes[0],reactions:targets.map((target,code)=>({code,target})) },
        ...[...new Set(targets)].map(id=>({id,kind:'text' as const,text:'Same terminal text',duration:0,choices:[]}))];
      let next = 0; const allocate = () => 'shared-wait-' + ++next;
      const project = projectFromDialogue(input, {engine:'fixture',lua:'5.2',runtimeAbi:'native/v1',provider:'hsqldb-world/v1',sqlSchema:1},allocate);
      const projected = projectBlocklyProjection(Blockly,project,project.semantics.dialogues[0].id,allocate);
      assert.equal(projected.editable,true,JSON.stringify(projected.diagnostics));
      assert.deepEqual(projected.project.semantics,project.semantics);
      const workspace = new Blockly.Workspace();
      try {
        Blockly.serialization.workspaces.load(projected.state,workspace);
        const compiled = compileWorkspace(workspace,'shared_wait');
        const reactions = compiled.state.nodes.find(node=>node.wait).reactions;
        assert.equal(new Set(reactions.map(route=>route.target)).size,new Set(targets).size);
        const block = workspace.getAllBlocks(false).find(block=>block.type==='npc_wait_until')!;
        const done = block.getInputTargetBlock('DONE')!, timeout = block.getInputTargetBlock('TIMEOUT')!;
        if (targets[0] === targets[1]) {
          assert.equal(compiled.state.blockNodes.get(done),compiled.state.blockNodes.get(timeout));
          assert.ok(compiled.state.nodes.find(node=>node.varName===reactions[0].target).blockIdAliases.includes(timeout.id));
          timeout.setFieldValue('Edited timeout','TEXT');
          const edited = compileWorkspace(workspace,'edited_shared_wait');
          const routes = edited.state.nodes.find(node=>node.wait).reactions;
          assert.notEqual(routes[0].target,routes[1].target);
          assert.equal(routes[0].target,routes[2].target);
          assert.equal(routes[2].target,routes[3].target);
        }
      } finally { workspace.dispose(); }
    }
  });

  it('declares HSQLDB predicate dependencies in the direct generator as well as workspace compilation', () => {
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load({blocks:{languageVersion:0,blocks:[{type:'npc_greeting',fields:{TEXT:'Hello',PROJECT_ID:'wait_test',MODULE_ID:'main'},inputs:{
        CHOICES:{block:{type:'npc_choice',fields:{LABEL:'Wait'},inputs:{ACTIONS:{block:{type:'npc_wait_until',
          fields:{WAIT_PROFILE:'bounded-v1',WAIT:'Waiting',INTERVAL_MS:'100',TIMEOUT_MS:'500'},
          inputs:{COND:{block:{type:'npc_cond_memory_exists',fields:{KEY:'ready',EXPECT:'true'}}}}
        }}}}}
      }}]}},workspace);
      const generator = createGenerator(); generator.processActionBlock(workspace.getTopBlocks(false)[0],null);
      assert.equal(generator.state.usesHsqlMemory,true);
      const lua = generator.emitLua('persistent_wait',{projectId:'wait_test',moduleId:'main'});
      assert.match(lua,/jdbc:hsqldb/); assert.match(lua,/_memHas/);
      const compilation = compileWorkspace(workspace,'persistent_wait');
      assert.equal(compilation.state.usesHsqlMemory,true);
      const scope = {projectId:'wait_test',moduleId:'main'};
      assert.deepEqual(dialogueFromGenerator(generator.state,'persistent_wait',scope).ir,
        dialogueFromGenerator(compilation.state,'persistent_wait',scope).ir);
    } finally { workspace.dispose(); }
  });
});
