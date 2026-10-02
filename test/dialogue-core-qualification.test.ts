/** Qualification of shared boundaries across API, IR, visual metadata and native lowering. */
import assert from 'node:assert/strict';
import { DialogNode, ScriptDefinition, Hooks, compileDialogue, validateDialogue, decodeDialogueInput,
  dialogueFromScript, dialogueFromGenerator, type DialogueIR, type DialogueIRNode,
  type DialogueDisplay, type DialogueRuntimeRead, type DialoguePersistence } from '../src/index.js';
import type { DialogueGeneratorInput } from '../src/core/DialogueAdapters.js';
import { dialogueFromVisualAuthoring, dialogueDiagnosticOrigin } from '../src/core/DialogueAuthoringContext.js';
import { semanticsForHook } from '../src/core/DialogueHookSemantics.js';
import { createDialogueDisplayHook } from '../src/core/DialogueDisplays.js';
import { createDialogueRuntimeReadHook, createDialogueBoundActionHook, decodeDialogueActionBindings,
  decodeDialogueRuntimeRead } from '../src/core/DialogueVariables.js';
import { decodeDialogueCondition } from '../src/core/DialogueConditions.js';
import { createDialogueConditionAuthoringHook } from '../src/core/DialogueConditionAuthoring.js';
import { decodeDialoguePersistentRead } from '../src/core/DialoguePersistentReads.js';
import { createDialogueJournaledAuthoringHook, matchesDialogueJournaledAuthoringHook } from '../src/core/DialogueJournaledAuthoring.js';
import { validateDialogueEntry, validateDialogueDependencies } from '../src/core/DialogueSemanticValidation.js';
import { compileNativeDialogue } from '../src/emitter/NativeDialogueEmitter.js';
import { lowerScriptDefinition } from '../src/emitter/ScriptDefinitionLowering.js';
import { liveValueContract } from '../src/emitter/LiveValue.js';
import type { HookDefinition } from '../src/core/Hook.js';

const read: DialogueRuntimeRead = { table: 'visits', column: 'value', variable: 'amount', defaultValue: 0 };
const display: DialogueDisplay = { read: { kind: 'memory-number', key: 'visits', defaultValue: 0 },
  transform: 'identity', target: 'message', text: 'Visits %s', duration: 0 };
const action = { kind: 'grant-blocks', typeId: 424, count: 1 } as const;
const bindings = [{ property: 'count', variable: 'amount' }] as const;
const persistence: DialoguePersistence = { profile: 'hsqldb-world/v1', scope: { projectId: 'qualification', moduleId: 'main' },
  features: ['memory'], tables: [{ name: 'visits', columns: 'player VARCHAR(255) PRIMARY KEY, value DOUBLE' }] };
const leaf: DialogueIRNode = { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] };
function navigation(): DialogueIR {
  return { version: 1, name: 'qualification', root: 'root', nodes: [
    { id: 'root', kind: 'text', text: 'Root', duration: 0, choices: [{ label: 'Continue', target: 'done' }] }, leaf,
  ] };
}
function visual(kind: 'read' | 'display' | 'bound'): DialogueGeneratorInput {
  const hook = kind === 'read' ? createDialogueRuntimeReadHook(read)
    : kind === 'display' ? createDialogueDisplayHook(display) : createDialogueBoundActionHook(action, bindings);
  const semantics = kind === 'read' ? { runtimeRead: read } : kind === 'display' ? { display } : { action, bindings };
  return { rootVar: 'entry', nodes: [
    { varName: 'entry', blockId: 'source-block', text: kind === 'display' ? 'Reading value...' : 'Entry', ms: 0,
      choices: [], hook: hook.funcName, hookArguments: hook.params, ...semantics,
      reactions: kind === 'bound' ? [{ code: 0, target: 'done' }, { code: -1, target: 'done' }]
        : [{ code: 0, target: kind === 'display' ? 'message' : 'done' }] },
    ...(kind === 'display' ? [{ varName: 'message', blockId: 'display-block', text: display.text, liveTemplate: display.text,
      ms: display.duration, hook: null, choices: [{ label: 'Continue', targetVarName: 'done', blockId: 'continue-block' }], reactions: [] }] : []),
    { varName: 'done', text: 'Done', ms: 0, hook: null, choices: [], reactions: [] },
  ], hooks: new Map([[hook.funcName, { ...semantics, body: hook.body, parameterNames: hook.parameterNames }]]),
  dbTables: new Map([['visits', { cols: persistence.tables[0].columns }]]), luaVars: kind === 'bound'
    ? [{ name: 'amount', mode: 'number', value: '1' }] : [], runtimeVariables: new Set(kind === 'read' ? ['amount'] : []),
  ...(kind === 'display' ? { usesHsqlMemory: true } : {}) };
}
function adapted(state: DialogueGeneratorInput) { return dialogueFromGenerator(state, 'qualification', persistence.scope); }
function diagnostics(hook: HookDefinition) {
  const errors: Parameters<typeof semanticsForHook>[2] = [];
  const semantics = semanticsForHook(hook, 'entry', errors);
  return { semantics, errors };
}

describe('Whole shared-core qualification boundaries', () => {
  it('preserves objective presentation through JSON, semantic, fluent and visual adapters', () => {
    const original = navigation();
    const input = { ...original, nodes: original.nodes.map(node => ({ ...node, objectiveQuestId: 'delivery' })) };
    assert.deepEqual(decodeDialogueInput(input).ir, input);
    const compiled = compileDialogue(input); assert.deepEqual(compiled.diagnostics, []);
    assert.match(compiled.lua!, /delivery/);
    const script = new ScriptDefinition({ name: input.name });
    script.root = new DialogNode('root', 'Root', 0);
    script.root.objectiveQuestId = 'delivery';
    const done = new DialogNode('done', 'Done', 0); done.objectiveQuestId = 'delivery';
    script.root.addChoice('Continue', done);
    assert.deepEqual(dialogueFromScript(script).diagnostics, []);
    assert.ok(dialogueFromScript(script).ir!.nodes.every(node => node.objectiveQuestId === 'delivery'));
    assert.ok(lowerScriptDefinition(script).nodes.every(node => node.objectiveQuestId === 'delivery'));
    const state = visual('read'); Reflect.set(state.nodes[1], 'objectiveQuestId', 'delivery');
    assert.equal(adapted(state).ir!.nodes.find(node => node.id === 'done')!.objectiveQuestId, 'delivery');
    for (const value of [false, 7, 'x'.repeat(513)]) {
      const invalid = structuredClone(input); Reflect.set(invalid.nodes[0], 'objectiveQuestId', value);
      assert.equal(decodeDialogueInput(invalid).ir, null);
      assert.ok(validateDialogue(invalid).some(item => item.code === 'INVALID_OBJECTIVE_PRESENTATION'));
    }
  });

  it('refuses root-shape decoding failures with exact public property paths and no partial IR', () => {
    const input = navigation();
    for (const [property, value, code] of [
      ['variables', {}, 'EXPECTED_ARRAY'], ['runtimeRead', null, 'EXPECTED_OBJECT'],
      ['display', null, 'EXPECTED_OBJECT'], ['bindings', {}, 'EXPECTED_ARRAY'],
    ] as const) {
      const invalid = structuredClone(input);
      if (property === 'variables') Reflect.set(invalid, property, value);
      else {
        Reflect.set(invalid.nodes[0], property, value);
        if (property === 'bindings') Reflect.set(invalid.nodes[0], 'action', action);
      }
      const decoded = decodeDialogueInput(invalid); assert.equal(decoded.ir, null);
      assert.ok(decoded.diagnostics.some(item => item.code === code && item.property === property));
    }
    const invalid = structuredClone(input); Reflect.set(invalid, 'variables', {});
    assert.ok(validateDialogue(invalid).some(item => item.code === 'EXPECTED_ARRAY' && item.property === 'variables'));
    const tooMany = Array.from({ length: 257 }, (_, index) => ({ name: 'v' + index, mode: 'number', value: '0' }));
    const state = { ...visual('read'), luaVars: tooMany };
    const rejected = adapted(state); assert.equal(rejected.ir, null);
    assert.ok(rejected.diagnostics.some(item => item.code === 'MODULE_VARIABLE_LIMIT' && item.nodeId === null && item.property === 'variables'));
    for (const [property, value, path] of [
      ['runtimeRead', { ...read, variable: '' }, 'runtimeRead.variable'],
      ['display', { ...display, target: '' }, 'display.target'],
      ['bindings', [{ property: 'count', variable: null }], 'bindings.0.variable'],
    ] as const) {
      const invalid = structuredClone(input); Reflect.set(invalid.nodes[0], property, value);
      if (property === 'bindings') Reflect.set(invalid.nodes[0], 'action', action);
      const decoded = decodeDialogueInput(invalid); assert.equal(decoded.ir, null);
      assert.ok(decoded.diagnostics.some(item => item.property === path));
      const entry = { id: 'entry', text: '', duration: 0, choices: [] }; Reflect.set(entry, property, value);
      if (property === 'bindings') Reflect.set(entry, 'action', action);
      assert.ok(validateDialogueEntry(entry, null).some(item => item.property === path));
    }
    const invalidModule = { ...input, variables: [{ name: 'amount', scope: 'world', value: 0 }] };
    assert.ok(decodeDialogueInput(invalidModule).diagnostics.some(item => item.property === 'variables.0.scope'));
    const invalidVisualModule = { ...visual('read'), luaVars: [{ name: '', mode: 'number', value: '0' }] };
    assert.ok(adapted(invalidVisualModule).diagnostics.some(item => item.property === 'variables.0.name'));
  });

  it('checks both declarations before attachment ownership can override display/read/binding metadata', () => {
    for (const kind of ['read', 'display', 'bound'] as const) {
      const state = visual(kind); assert.deepEqual(adapted(state).diagnostics, []);
      const key = kind === 'read' ? 'runtimeRead' : kind === 'display' ? 'display' : 'bindings';
      const hook = state.hooks.get(state.nodes[0].hook!)!;
      const changed = kind === 'read' ? { ...read, defaultValue: 9 } : kind === 'display'
        ? { ...display, text: 'Changed %s' } : [{ property: 'count', variable: 'different' }];
      Reflect.set(hook, key, changed);
      assert.ok(adapted(state).diagnostics.some(item => item.property === 'hook.' + key && item.blockId === 'source-block'));
      for (const candidate of [state.nodes[0], hook]) {
        const pristine = visual(kind), target = candidate === hook ? pristine.hooks.get(pristine.nodes[0].hook!)! : pristine.nodes[0];
        Reflect.set(target, key, kind === 'bound' ? [{ property: 'count', variable: null }] : {});
        assert.equal(adapted(pristine).ir, null);
        assert.ok(adapted(pristine).diagnostics.some(item => item.property === 'hook.' + key));
      }
    }
    const inheritedAction = visual('bound'); Reflect.deleteProperty(inheritedAction.nodes[0], 'action');
    assert.deepEqual(adapted(inheritedAction), adapted(visual('bound')));
    const missingAction = visual('bound'); Reflect.deleteProperty(missingAction.nodes[0], 'action');
    Reflect.deleteProperty(missingAction.hooks.get(missingAction.nodes[0].hook!)!, 'action');
    assert.ok(adapted(missingAction).diagnostics.some(item => item.property === 'hook.bindings'));
    for (const kind of ['read', 'display', 'bound'] as const) {
      const state = visual(kind); Reflect.set(state.nodes[0], 'hook', null);
      const property = kind === 'read' ? 'runtimeRead' : kind === 'display' ? 'display' : 'bindings';
      assert.ok(adapted(state).diagnostics.some(item => item.property === property));
    }
    const definedOnly = visual('bound'); Reflect.deleteProperty(definedOnly.nodes[0], 'bindings');
    assert.deepEqual(adapted(definedOnly).diagnostics, []);
    assert.deepEqual(adapted(definedOnly).ir!.nodes.find(node => node.id === 'entry')!.bindings, bindings);
  });

  it('refuses invalid aliases, missing live targets, orphan templates and invalid choice ownership', () => {
    for (const aliases of [false, Array(10001).fill('id'), [null], ['']]) {
      const state = visual('read'); Reflect.set(state.nodes[0], 'blockIdAliases', aliases);
      assert.ok(adapted(state).diagnostics.some(item => item.property === 'blockIdAliases'));
    }
    const state = visual('display'); Reflect.set(state.nodes[0], 'display', { ...display, target: 'absent' });
    assert.ok(adapted(state).diagnostics.some(item => item.property === 'display.target'));
    const orphan = visual('read'); Reflect.set(orphan.nodes[1], 'liveTemplate', 'Done');
    assert.ok(adapted(orphan).diagnostics.some(item => item.property === 'liveTemplate'));
    const changedText = visual('display'); Reflect.set(changedText.nodes[1], 'liveTemplate', 'Changed');
    assert.ok(adapted(changedText).diagnostics.some(item => item.property === 'liveTemplate'));
    for (const value of ['', 0]) {
      const invalid = visual('display'); Reflect.set(invalid.nodes[1].choices[0], 'blockId', value);
      assert.ok(adapted(invalid).diagnostics.some(item => item.property === 'choices.blockId'));
    }
    const extra = visual('read'); Reflect.set(extra.nodes[0], 'unmodeled', true);
    assert.ok(adapted(extra).diagnostics.some(item => item.property === 'unmodeled'));
    const unownedDisplay = visual('read'); Reflect.set(unownedDisplay.nodes[0], 'liveDisplay', 'message');
    assert.ok(adapted(unownedDisplay).diagnostics.some(item => item.property === 'liveDisplay'));
  });

  it('keeps block identities stable with mixed authored IDs, aliases and exact/fallback choice ownership', () => {
    const state = visual('display'); Reflect.set(state.nodes[0], 'blockIdAliases', ['imported-copy']);
    const result = dialogueFromVisualAuthoring(state, 'qualification', persistence.scope);
    assert.deepEqual(result.diagnostics, []);
    assert.equal(result.ir!.root, 'block:source-block/0');
    assert.ok(result.ir!.nodes.some(node => node.id === 'authored:done'));
    assert.equal(result.ir!.nodes.find(node => node.id === result.ir!.root)!.display!.target, 'block:display-block/0');
    assert.deepEqual(result.context.origins!.get(result.ir!.root)!.aliases, ['imported-copy']);
    assert.equal(compileDialogue(result.ir!, result.context).diagnostics.length, 0);
    const diagnostic = { severity: 'error' as const, code: 'UNKNOWN_TARGET', nodeId: 'block:display-block/0', property: 'choices.0.target' };
    assert.equal(dialogueDiagnosticOrigin(diagnostic, result.context).blockId, 'continue-block');
    for (const choices of [undefined, [undefined]]) {
      const origins = new Map([[diagnostic.nodeId, { blockId: 'parent', choices }]]);
      assert.equal(dialogueDiagnosticOrigin(diagnostic, { origins }).blockId, 'parent');
    }
    const missing = visual('read'); Reflect.set(missing.nodes[0], 'hook', 'missing');
    const rejected = dialogueFromVisualAuthoring(missing, 'qualification', persistence.scope);
    assert.equal(rejected.ir, null); assert.deepEqual(rejected.context, {});
    const minimal: DialogueGeneratorInput = { rootVar: 'a', nodes: [
      { varName: 'a', blockId: 'a', text: 'Root', ms: 0, hook: null, choices: [{ label: 'Next', targetVarName: 'z' }], reactions: [] },
      { varName: 'z', blockId: 'z', text: 'Done', ms: 0, hook: null, choices: [], reactions: [] },
    ], hooks: new Map(), dbTables: new Map(), luaVars: [], runtimeVariables: new Set() };
    const before = dialogueFromVisualAuthoring(minimal, 'qualification');
    assert.deepEqual(dialogueFromVisualAuthoring({ ...minimal, nodes: [...minimal.nodes].reverse() }, 'qualification').ir, before.ir);
  });

  it('does not erase malformed reference paths or allow scoped values in narrower editor presentations', () => {
    const reference = { kind: 'variable' as const, scope: 'module' as const, name: 'amount', '': true };
    assert.equal(decodeDialogueRuntimeRead({ ...read, defaultValue: reference }).read, null);
    assert.ok(decodeDialogueRuntimeRead({ ...read, defaultValue: reference }).diagnostics.some(item => item.property === 'defaultValue'));
    const predicate = { kind: 'credits', operator: '>=', amount: reference };
    assert.ok(decodeDialogueCondition(predicate).diagnostics.some(item => item.property === 'amount'));
    assert.ok(decodeDialogueCondition({ kind: 'observed', read: null, operator: '>=', value: 0 }).diagnostics.some(item => item.property === 'read'));
    assert.ok(decodeDialogueCondition({ kind: 'observed', read: { kind: 'player-value', property: 'absent' }, operator: '>=', value: 0 })
      .diagnostics.some(item => item.property === 'read.property'));
    for (const defaultValue of [[], reference]) {
      assert.ok(decodeDialoguePersistentRead({ kind: 'memory-number', key: 'count', defaultValue }).diagnostics.some(item => item.property === 'defaultValue'));
    }
    assert.throws(() => createDialogueConditionAuthoringHook({ kind: 'persistent', read: { kind: 'reputation', npcId: 'guild' },
      operator: '>=', value: { kind: 'variable', scope: 'module', name: 'amount' } }, 'reputation'), /INCOMPATIBLE_TYPED_CONDITION_ORIGIN/);
    for (const variable of [null, 'a'.repeat(129)]) {
      assert.ok(decodeDialogueActionBindings(action, [{ property: 'count', variable }]).diagnostics.some(item => item.property === '0.variable'));
    }
  });

  it('qualifies runtime-read public hooks and refuses altered/defaulted signatures before native execution', () => {
    const hook = Hooks.runtimeRead(read); assert.deepEqual(hook, createDialogueRuntimeReadHook(read));
    assert.deepEqual(diagnostics(hook), { semantics: { runtimeRead: read }, errors: [] });
    const optionalEmpty = { ...hook }; delete optionalEmpty.params; delete optionalEmpty.parameterNames;
    assert.deepEqual(diagnostics(optionalEmpty), { semantics: { runtimeRead: read }, errors: [] });
    assert.throws(() => Hooks.runtimeRead({ ...read, variable: '' }), /INVALID_DIALOGUE_RUNTIME_READ/);
    const bound = createDialogueBoundActionHook(action, bindings);
    for (const property of ['params', 'parameterNames'] as const) {
      const invalid = { ...bound }; delete invalid[property];
      assert.ok(diagnostics(invalid).errors.some(item => item.property === 'hook.runtimeRead'));
    }
    const condition = Hooks.condition({ kind: 'constant', value: true }); condition.bindings = [];
    assert.ok(diagnostics(condition).errors.some(item => item.property === 'hook.bindings'));
    const reward = { kind: 'daily-reward', actionId: 'daily', credits: 1, durationMs: 1000 } as const;
    const journaled = createDialogueJournaledAuthoringHook(reward, 'visual');
    delete journaled.params; assert.equal(matchesDialogueJournaledAuthoringHook(journaled, reward), false);
  });

  it('refuses fake display bodies and legacy profiles that declare incompatible shared semantics', () => {
    const canonical = createDialogueDisplayHook(display);
    const invalidMetadata = { ...canonical }; Reflect.set(invalidMetadata, 'display', {});
    assert.ok(diagnostics(invalidMetadata).errors.some(item => item.property === 'hook.display'));
    assert.ok(diagnostics({ ...canonical, funcName: 'unowned', body: ['return 0'] }).errors.some(item => item.property === 'hook.display'));
    for (const property of ['params', 'parameterNames'] as const) {
      const invalid = { ...canonical }; delete invalid[property];
      assert.ok(diagnostics(invalid).errors.some(item => item.property === 'hook.display'));
    }
    const legacy = liveValueContract('npc_get_info', { INFO_TYPE: 'credits', TEXT: 'Credits %s' }, 'legacy-v1');
    const declaration: DialogueDisplay = { read: { kind: 'player-value', property: 'credits' }, transform: 'identity',
      target: 'message', text: 'Credits %s', duration: 2000 };
    const borrowed = { ...createDialogueDisplayHook(declaration), funcName: 'liveValueHook_legacy', body: legacy.body };
    assert.ok(diagnostics(borrowed).errors.some(item => item.property === 'hook.display'));
    const missingNames = { ...borrowed }; delete missingNames.parameterNames;
    assert.ok(diagnostics(missingNames).errors.some(item => item.property === 'hook'));
  });

  it('validates dependencies independently of adapter presence, preserving no-hook and missing-provider failures', () => {
    const entry = { id: 'entry', text: 'Entry', duration: 0, choices: [] };
    for (const property of ['runtimeRead', 'display'] as const) {
      const invalid = { ...entry }; Reflect.set(invalid, property, null);
      assert.ok(validateDialogueEntry(invalid, null).some(item => item.code === 'EXPECTED_OBJECT' && item.property === property));
    }
    assert.ok(validateDialogueEntry({ ...entry, runtimeRead: read }, null).some(item => item.code === 'PERSISTENCE_REQUIRED'));
    assert.ok(validateDialogueEntry({ ...entry, runtimeRead: read }, { ...persistence, tables: [] }).some(item => item.property.startsWith('runtimeRead.')));
    assert.ok(validateDialogueEntry({ ...entry, bindings }, null).some(item => item.code === 'ACTION_BINDINGS_REQUIRE_ACTION'));
    const malformedBindings = { ...entry, action }; Reflect.set(malformedBindings, 'bindings', null);
    assert.ok(validateDialogueEntry(malformedBindings, null).some(item => item.property === 'bindings' && item.code === 'EXPECTED_ARRAY'));
    assert.ok(validateDialogueEntry({ ...entry, display }, null).some(item => item.property === 'display.read.persistence' && item.code === 'PERSISTENCE_REQUIRED'));
    assert.ok(validateDialogueEntry({ ...entry, action: { kind: 'hud-message', messageType: 'info', text: '{name}{partner}{faction}{owner}{self}{entity}' } }, null)
      .some(item => item.code === 'NATIVE_PLACEHOLDER_LIMIT' && item.property === 'action.text'));
    const paid = { kind: 'paid-block-activation', price: 1, x: 0, y: 0, z: 0, active: true } as const;
    assert.ok(validateDialogueDependencies([{ ...entry, action: paid }], new Set(), new Set()).diagnostics.some(item => item.code.includes('CONFIRMATION')));
    const malformedDisplay = { ...entry }; Reflect.set(malformedDisplay, 'display', { ...display, target: '' });
    assert.ok(validateDialogueDependencies([malformedDisplay], new Set(), new Set()).diagnostics.some(item => item.property.startsWith('display.')));
  });

  it('refuses native declarations without an attachment and preserves owner/error metadata', () => {
    const script = new ScriptDefinition({ name: 'native' }); script.root = new DialogNode('root', 'Root', 0);
    const program = lowerScriptDefinition(script);
    for (const blockId of [undefined, 'source-block']) {
      const malformed = { ...program, nodes: [{ ...program.nodes[0], action, blockId }] };
      assert.throws(() => compileNativeDialogue(malformed), (error: Error & { code: string; nodeId: string; property: string; blockId?: string }) => {
        assert.equal(error.code, 'DECLARED_ENTRY_WITHOUT_HOOK'); assert.equal(error.nodeId, 'root');
        assert.equal(error.property, 'hook'); assert.equal(error.blockId, blockId); return true;
      });
    }
    for (const aliases of [false, Array(10001).fill('id'), [null], ['']]) {
      const malformed = structuredClone(program); Reflect.set(malformed.nodes[0], 'blockIdAliases', aliases);
      assert.throws(() => compileNativeDialogue(malformed), /INVALID_AUTHORING_BLOCK_ID/);
    }
    script.root.setHook(Hooks.giveGravity(true)).addReaction(0, new DialogNode('done', 'Done', 0));
    const hooked = lowerScriptDefinition(script);
    assert.throws(() => compileNativeDialogue({ ...hooked, moduleVariables: new Set([hooked.hooks[0].funcName]) }), /CONFLICTING_MODULE_NAME/);
    const objectTargets = { ...hooked, moduleVariables: undefined, nodes: hooked.nodes.map(node => ({ ...node,
      reactions: node.reactions.map(route => ({ ...route, target: { varName: String(route.target) } })) })) };
    assert.equal(compileNativeDialogue(objectTargets).lua, compileNativeDialogue(hooked).lua);
    const variadic = { ...hooked, runtimeVariables: new Set(['legacySlot']), hooks: [{ funcName: 'variadic', body: ['return 0'],
      resultType: 'integer' as const, sourceKind: 'opaque' as const }], nodes: hooked.nodes.map(node => node.hook ? { ...node,
      hook: 'variadic', hookArguments: [], action: undefined } : node) };
    assert.match(compileNativeDialogue(variadic).lua, /function variadic\(dialogObject, __npc_values, \.\.\.\)/);
  });

  it('refuses fluent read/display provider omissions and module collisions before lowering can hide them', () => {
    for (const hook of [createDialogueRuntimeReadHook(read), createDialogueDisplayHook(display)]) {
      const script = new ScriptDefinition({ name: 'missing' }); script.root = new DialogNode('entry', 'Entry', 0).setHook(hook);
      assert.throws(() => lowerScriptDefinition(script), /INVALID_DIALOGUE_(RUNTIME|DISPLAY)_PERSISTENCE/);
    }
    const conflict = createDialogueRuntimeReadHook(read); conflict.condition = { kind: 'constant', value: true };
    const script = new ScriptDefinition({ name: 'conflict' }); script.root = new DialogNode('entry', 'Entry', 0).setHook(conflict);
    assert.throws(() => lowerScriptDefinition(script, persistence), /CONFLICTING_ENTRY_SEMANTICS/);
    const gravity = Hooks.giveGravity(true);
    const collision = new ScriptDefinition({ name: 'collision', variables: [{ name: gravity.funcName, scope: 'module', value: 0 }] });
    collision.root = new DialogNode('entry', 'Entry', 0).setHook(gravity);
    assert.throws(() => lowerScriptDefinition(collision), /CONFLICTING_MODULE_NAME/);
  });

  it('detects same-function conflicts independent of family and declaration order', () => {
    const custom = { name: 'owned', body: ['return 0'], parameters: [], contract: {
      effects: [{ resource: 'custom', scope: 'dialog', access: 'read' }], capabilities: ['custom.read'],
      results: [{ code: 0, meaning: 'read', classification: 'success' }], completion: 'return-only', retry: 'never' } } as const;
    for (const family of ['display', 'condition'] as const) {
      const reader: DialogueIRNode = family === 'display' ? { id: 'b-reader', kind: 'text', text: 'Reading value...',
        duration: 0, choices: [], display, reactions: [{ code: 0, target: 'message' }] }
        : { id: 'b-reader', kind: 'text', text: 'Check', duration: 0, choices: [], condition: { kind: 'constant', value: true },
          reactions: [{ code: 0, target: 'done' }, { code: -1, target: 'done' }] };
      const input: DialogueIR = { version: 1, name: 'collision', root: 'z-root', persistence, nodes: [
        { id: 'z-root', kind: 'text', text: 'Root', duration: 0,
          choices: [{ label: 'Custom', target: 'a-custom' }, { label: 'Read', target: 'b-reader' }] },
        { id: 'a-custom', kind: 'text', text: 'Custom', duration: 0, choices: [],
          customEffect: { ...custom, name: family === 'display' ? 'liveValueHook_entry_1' : 'condition_entry_1' }, reactions: [{ code: 0, target: 'done' }] },
        reader, leaf, ...(family === 'display' ? [{ id: 'message', kind: 'text' as const, text: display.text, duration: 0,
          choices: [{ label: 'Continue', target: 'done' }] }] : []),
      ] };
      const result = compileDialogue(input); assert.equal(result.lua, null);
      assert.ok(result.diagnostics.some(item => item.code === 'CONFLICTING_HOOK_DEFINITION' && item.nodeId === 'b-reader' && item.property === family));
      assert.deepEqual(compileDialogue({ ...input, nodes: [...input.nodes].reverse() }), result);
    }
    // The read name uses a 31-based hash: Aa/BB collide without malformed source or fake getters.
    const first = { ...read, defaultValue: 'Aa' }, second = { ...read, defaultValue: 'BB' };
    assert.equal(createDialogueRuntimeReadHook(first).funcName, createDialogueRuntimeReadHook(second).funcName);
    const input: DialogueIR = { version: 1, name: 'collision', root: 'a-read', persistence, nodes: [
      { id: 'a-read', kind: 'text', text: 'First', duration: 0, choices: [], runtimeRead: first, reactions: [{ code: 0, target: 'b-read' }] },
      { id: 'b-read', kind: 'text', text: 'Second', duration: 0, choices: [], runtimeRead: second, reactions: [{ code: 0, target: 'done' }] }, leaf,
    ] };
    const result = compileDialogue(input); assert.equal(result.lua, null);
    assert.ok(result.diagnostics.some(item => item.code === 'CONFLICTING_HOOK_DEFINITION' && item.property === 'runtimeRead'));
  });

  it('maps each closed graph failure to a real business node while retaining the public throwing validator', () => {
    const duplicateMarking = { ...navigation(), nodes: navigation().nodes.map(node => ({ ...node, marking: 'same' })) };
    const result = compileDialogue(duplicateMarking); assert.equal(result.lua, null);
    assert.ok(result.diagnostics.some(item => item.code === 'DUPLICATE_MARKING' && item.nodeId === 'done' && item.property === 'marking'));
    const input: DialogueIR = { version: 1, name: 'duplicates', root: 'check', nodes: [
      { id: 'check', kind: 'text', text: 'Check', duration: 0, choices: [], condition: { kind: 'constant', value: true },
        reactions: [{ code: 0, target: 'done' }, { code: -1, target: 'done' }, { code: 0, target: 'done' }] }, leaf,
    ] };
    const duplicate = compileDialogue(input); assert.equal(duplicate.lua, null);
    assert.ok(duplicate.diagnostics.some(item => item.code === 'DUPLICATE_REACTION_CODE' && item.nodeId === 'check' && item.property === 'reactions.2.code'));
  });
});
