/** Quest semantics need explicit world-bound declarations and exact authoring parity. */
import assert from 'node:assert/strict';
import { compileDialogue, decodeDialogueInput, dialogueFromScript, dialogueFromGenerator,
  HsqlState, DialogNode, ScriptDefinition, type DialogueIR } from '../src/index.js';
import { LuaEmitter } from '../src/index.js';
import { DIALOGUE_QUEST_ACTIONS, dialogueQuestActionFeatures, type DialogueQuestAction } from '../src/core/DialogueQuestActions.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { createDialogueQuestActionHook } from '../src/core/DialogueQuestActions.js';
import { createDialogueQuestAuthoringHook, matchesDialogueQuestAuthoringHook, readDialogueQuestAuthoringHook } from '../src/core/DialogueQuestAuthoring.js';
import { decodeDialogueAction } from '../src/core/DialogueActionInput.js';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { QUEST_INVOCATION_BINDING } from '../src/db/QuestEffects.js';
import { runDialogueCli } from '../src/cli/DialogueCommand.js';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDialogueMenuKind } from '../src/core/DialogNode.js';

const scope = { projectId: 'guild', moduleId: 'npc' };
const actions: DialogueQuestAction[] = [
  { kind: 'quest-start', questId: 'delivery', step: 1 },
  { kind: 'quest-set-step', questId: 'delivery', step: 2 },
  { kind: 'quest-fail', questId: 'delivery' },
  { kind: 'quest-handover', questId: 'delivery', operationId: 'crates', typeId: 488, count: 3, nextStep: 2 },
  { kind: 'quest-complete', questId: 'delivery', credits: 25000, typeId: 0, count: 0 },
  { kind: 'quest-reward', questId: 'delivery', operationId: 'loyalty', credits: 0, typeId: 0, count: 0,
    reputationNpcId: 'guild', reputationDelta: 15, flagName: 'delivered', flagValue: true },
];
function raw(action: DialogueQuestAction) {
  return { version: 1, name: 'quest', root: 'action', persistence: { profile: 'hsqldb-world/v1', scope, tables: [],
    features: dialogueQuestActionFeatures(action) }, nodes: [
    { id: 'action', kind: 'text', text: 'Quest', duration: 0, choices: [], action: { ...action },
      reactions: DIALOGUE_QUEST_ACTIONS[action.kind].results.map(code => ({ code, target: 'done' })) },
    { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
  ] };
}
const visualFields = [
  { QUEST_ID: 'delivery', STEP: 1 }, { QUEST_ID: 'delivery', STEP: 2 }, { QUEST_ID: 'delivery' },
  { QUEST_ID: 'delivery', OPERATION_ID: 'crates', ITEM_TYPE: 488, COUNT: 3, STEP: 2 },
  { QUEST_ID: 'delivery', REWARD_CREDITS: 25000, REWARD_ITEM: 0, REWARD_COUNT: 0 },
  { QUEST_ID: 'delivery', OPERATION_ID: 'loyalty', SUCCESS: 'Loyalty confirmed', CREDITS: 0, ITEM: 0, COUNT: 0,
    NPC_ID: 'guild', REP_DELTA: 15, FLAG_NAME: 'delivered', FLAG_VALUE: 'true' },
];
function mount(workspace: Blockly.Workspace, action: unknown) {
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
    TEXT: 'Quest controls', PROJECT_ID: scope.projectId, MODULE_ID: scope.moduleId,
  }, inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Act' }, inputs: { ACTIONS: { block: action } } } } } }] } }, workspace);
}

describe('Integrated world-bound quest actions', () => {
  it('models the advanced offer status as a read-only three-result observation and preserves owned Lua import', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace(), restored = new Blockly.Workspace();
    try {
      mount(workspace, { type: 'npc_quest_offer_advanced', fields: { QUEST_ID: 'delivery', STEP: 1 } });
      const visual = compileWorkspace(workspace, 'offer');
      const adapted = dialogueFromGenerator(visual.state, 'offer', scope); assert.deepEqual(adapted.diagnostics, []);
      const check = adapted.ir!.nodes.find(node => node.action?.kind === 'quest-offer-status')!;
      assert.deepEqual(check.action, { kind: 'quest-offer-status', questId: 'delivery' });
      assert.deepEqual(check.reactions!.map(route => route.code), [0, 1, 2]);
      assert.equal(DIALOGUE_QUEST_ACTIONS['quest-offer-status'].effect, 'none');
      assert.equal(DIALOGUE_QUEST_ACTIONS['quest-offer-status'].constraints.journaled, false);
      assert.deepEqual(dialogueQuestActionFeatures(check.action as DialogueQuestAction), ['quests']);
      const compiled = compileDialogue(adapted.ir!); assert.deepEqual(compiled.diagnostics, []);
      const imported = parseLuaToBlocklyState(compiled.lua!); assert.deepEqual(imported.npcImport.issues, []);
      Blockly.serialization.workspaces.load(imported, restored);
      assert.equal(restored.getBlocksByType('npc_quest_offer_advanced', false)[0].getFieldValue('QUEST_ID'), 'delivery');
      assert.deepEqual(dialogueFromGenerator(compileWorkspace(restored, 'offer').state, 'offer', scope).diagnostics, []);
      const db = new HsqlState(scope); const hook = db.questActionHook({ kind: 'quest-offer-status', questId: 'delivery' });
      assert.deepEqual(db.declaration().features, ['quests']);
      assert.deepEqual(readDialogueQuestAuthoringHook(hook.body.join('\n'), hook.parameterNames!, hook.params!), check.action);
      hook.body.push('return 9'); assert.equal(readDialogueQuestAuthoringHook(hook.body.join('\n'), hook.parameterNames!, hook.params!), null);
    } finally { restored.dispose(); workspace.dispose(); }
  });
  it('accepts all six typed helper contracts in bounded input and compiles through the canonical backend', () => {
    for (const action of actions) {
      const decoded = decodeDialogueInput(raw(action));
      assert.deepEqual(decoded.diagnostics, []);
      const compiled = compileDialogue(decoded.ir!);
      assert.deepEqual(compiled.diagnostics, []);
      assert.match(compiled.lua!, /NPCC_PERSISTENCE_SCOPE_V1 guild npc/);
      assert.ok(compiled.sourceMap.some(span => span.property === 'action'));
      assert.deepEqual(compileDialogue(decoded.ir!), compiled);
    }
  });

  it('rejects missing runtime features and module-key overflow rather than exporting an undefined helper', () => {
    const without = { ...raw(actions[0]), persistence: undefined };
    assert.ok(decodeDialogueInput(without).diagnostics.some(d => d.code === 'PERSISTENCE_REQUIRED' && d.nodeId === 'action'));
    const empty = { ...raw(actions[0]), persistence: { ...raw(actions[0]).persistence, features: [] } };
    assert.ok(decodeDialogueInput(empty).diagnostics.some(d => d.code === 'PERSISTENCE_FEATURE_REQUIRED'));
    const long = { kind: 'quest-fail' as const, questId: 'a'.repeat(252) };
    assert.ok(decodeDialogueInput(raw(long)).diagnostics.some(d => d.code === 'PERSISTENCE_KEY_LIMIT' && d.property === 'action.questId'));
  });

  it('adapts the existing fluent quest API without guessing semantics from its body', () => {
    const db = new HsqlState(scope); const hook = db.questStartHook('delivery', 1);
    const script = new ScriptDefinition({ name: 'quest', db });
    script.root = new DialogNode('action', 'Quest', 0).setHook(hook);
    script.root.addReaction(0, new DialogNode('done', 'Done', 0));
    const adapted = dialogueFromScript(script);
    assert.deepEqual(adapted.diagnostics, []);
    assert.deepEqual(adapted.ir!.nodes.find(node => node.id === 'action')!.action, actions[0]);
    hook.body.push('externalEffect()');
    assert.equal(dialogueFromScript(script).ir, null);
  });

  it('adapts an actual visual quest action to the same business metadata with an explicit scope', () => {
    const generator = createGenerator();
    generator.state.rootVar = generator.processActionBlock({ type: 'npc_quest_start',
      getFieldValue: (name: string) => name === 'QUEST_ID' ? 'delivery' : 1,
      getInputTargetBlock: () => null, getNextBlock: () => null }, null);
    const result = dialogueFromGenerator(generator.state, 'quest', scope);
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.ir!.nodes.find(node => node.action)!.action, actions[0]);
    assert.match(compileDialogue(result.ir!).lua!, /_questChange/);
    const absent = dialogueFromGenerator(generator.state, 'quest');
    assert.equal(absent.ir, null);
  });

  it('retains all six actions through actual Blockly JSON, both Lua profiles and equivalent fluent IR', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      for (const [index, action] of actions.entries()) {
        workspace.clear();
        mount(workspace, { type: DIALOGUE_QUEST_ACTIONS[action.kind].ui.block, fields: visualFields[index] });
        const original = compileWorkspace(workspace, 'quest-parity');
        const visual = dialogueFromGenerator(original.state, 'quest-parity', scope);
        assert.deepEqual(visual.diagnostics, []);
        assert.deepEqual(visual.ir!.nodes.find(node => node.action)!.action, action);
        const db = new HsqlState(scope), script = new ScriptDefinition({ name: 'quest-parity', db });
        const nodes = new Map(visual.ir!.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
        for (const node of visual.ir!.nodes) {
          const current = nodes.get(node.id)!;
          if (node.action) current.setHook(db.questActionHook(action));
          for (const choice of node.choices) current.addChoice(choice.label, nodes.get(choice.target)!);
          for (const reaction of node.reactions ?? []) current.addReaction(reaction.code, nodes.get(reaction.target)!);
        }
        script.root = nodes.get(visual.ir!.root)!;
        const api = dialogueFromScript(script);
        assert.deepEqual(api, visual);
        assert.deepEqual(compileDialogue(api.ir!), compileDialogue(visual.ir!));
        const json = Blockly.serialization.workspaces.save(workspace);
        workspace.clear(); Blockly.serialization.workspaces.load(json, workspace);
        assert.deepEqual(dialogueFromGenerator(compileWorkspace(workspace, 'quest-parity').state, 'quest-parity', scope), visual);
        for (const lua of [original.lua, compileDialogue(visual.ir!).lua!]) {
          const parsed = parseLuaToBlocklyState(lua);
          assert.deepEqual(parsed.npcImport.issues, [], action.kind + ': ' + JSON.stringify(parsed.npcImport.issues));
          workspace.clear(); Blockly.serialization.workspaces.load(parsed, workspace);
          const restored = compileWorkspace(workspace, 'quest-parity');
          const ir = dialogueFromGenerator(restored.state, 'quest-parity', scope);
          assert.deepEqual(ir.diagnostics, []);
          assert.deepEqual(ir.ir!.nodes.find(node => node.action)!.action, action);
          assert.deepEqual(ir.ir!.nodes.filter(node => node.action).map(node => node.reactions!.map(r => r.code)),
            [DIALOGUE_QUEST_ACTIONS[action.kind].results]);
          assert.ok(restored.state.nodes.some(node => node.text === 'Quest controls'));
        }
      }
    } finally { workspace.dispose(); }
  });

  it('reads only complete canonical/API profiles and refuses injected bodies, expressions and renamed bindings', () => {
    for (const action of actions) {
      for (const hook of [createDialogueQuestActionHook(action), createDialogueQuestAuthoringHook(action, 'api')]) {
        assert.deepEqual(readDialogueQuestAuthoringHook(hook.body.join('\n'), hook.parameterNames!, hook.params!), action);
        assert.equal(readDialogueQuestAuthoringHook(hook.body.join('\n') + '\nexternalEffect()', hook.parameterNames!, hook.params!), null);
        assert.equal(readDialogueQuestAuthoringHook(hook.body.join('\n'), ['renamed', ...hook.parameterNames!.slice(1)], hook.params!), null);
        assert.equal(readDialogueQuestAuthoringHook(hook.body.join('\n'), hook.parameterNames!, []), null);
        assert.equal(readDialogueQuestAuthoringHook(hook.body.join('\n'), hook.parameterNames!, ['"fixed"', ...hook.params!.slice(1)]), null);
        for (const value of ['readQuest()', 'nil', 'true', 'false', '""', '"other"', '1', '01', '1.5', '"delivery" .. "x"']) {
          const args = [...hook.params!]; args[1] = value;
          const result = readDialogueQuestAuthoringHook(hook.body.join('\n'), hook.parameterNames!, args);
          // A different complete string literal is a distinct, still valid quest.
          if (value === '"other"') assert.equal(result!.questId, 'other');
          else assert.equal(result, null, value);
        }
      }
      const legacy = createDialogueQuestAuthoringHook(action, 'visual', 'A "quote"\n漢');
      assert.equal(matchesDialogueQuestAuthoringHook(legacy, action), true);
      assert.equal(matchesDialogueQuestAuthoringHook({ ...legacy, params: undefined }, action), false);
      assert.equal(matchesDialogueQuestAuthoringHook({ ...legacy, body: [...legacy.body, 'externalEffect()'] }, action), false);
      assert.equal(matchesDialogueQuestAuthoringHook(legacy, { ...action, questId: 'another' }), false);
    }
    const reward = createDialogueQuestAuthoringHook(actions[5], 'visual');
    assert.equal(matchesDialogueQuestAuthoringHook({ ...reward, body: reward.body.slice(1) }, actions[5]), false);
    assert.equal(matchesDialogueQuestAuthoringHook(reward, { kind: 'future' }), false);
    assert.equal(matchesDialogueQuestAuthoringHook({ funcName: 'empty', body: [] }, actions[0]), false);
    assert.throws(() => createDialogueQuestAuthoringHook(actions[0], Reflect.get({ value: 'future' }, 'value')), /UNSUPPORTED_QUEST_PRESENTATION/);
    const invalid = { ...actions[0] }; Reflect.set(invalid, 'questId', '');
    assert.throws(() => createDialogueQuestAuthoringHook(invalid, 'api'), /INVALID_ACTION_ARGUMENT/);
    const falseReward: DialogueQuestAction = { kind: 'quest-reward', questId: 'delivery', operationId: 'extra', credits: 1,
      typeId: 488, count: 2, reputationNpcId: '', reputationDelta: 0, flagName: '', flagValue: false };
    const falseHook = createDialogueQuestActionHook(falseReward);
    assert.deepEqual(readDialogueQuestAuthoringHook(falseHook.body[0], falseHook.parameterNames!, falseHook.params!), falseReward);
    assert.equal(falseHook.params![0], QUEST_INVOCATION_BINDING);
  });

  it('requires optional reward helpers, valid native key budgets and every declared result edge', () => {
    for (const feature of ['reputation', 'memory']) {
      const input = raw(actions[5]); input.persistence.features = input.persistence.features.filter(value => value !== feature);
      assert.ok(decodeDialogueInput(input).diagnostics.some(d => d.code === 'PERSISTENCE_FEATURE_REQUIRED' && d.property === 'persistence.features'));
    }
    const reward = { ...actions[5], flagName: '漢'.repeat(83) };
    assert.ok(decodeDialogueInput(raw(reward)).diagnostics.some(d => d.code === 'PERSISTENCE_KEY_LIMIT' && d.property === 'action.flagName'));
    for (const action of actions) {
      const input = raw(action); input.nodes[0].reactions = [];
      assert.equal(decodeDialogueInput(input).ir, null);
      const extra = raw(action); extra.nodes[0].reactions.push({ code: 999, target: 'done' });
      assert.equal(decodeDialogueInput(extra).ir, null);
    }
    const invalid = raw(actions[0]); Reflect.set(invalid.persistence, 'scope', false);
    assert.equal(decodeDialogueInput(invalid).ir, null);
    const malformed = raw(actions[0]); Reflect.set(malformed.nodes[0].action, 'step', 'expression()');
    assert.equal(decodeDialogueInput(malformed).ir, null);
    assert.equal(decodeDialogueAction({ kind: 'quest-fail', questId: 'long' }, 3).action, null);
  });

  it('gives fluent state/failure hooks exact metadata and keeps each attachment independent', () => {
    const db = new HsqlState(scope);
    assert.deepEqual(db.questSetStepHook('delivery', 2).action, actions[1]);
    assert.deepEqual(db.questFailHook('delivery').action, actions[2]);
    const first = db.questActionHook(actions[5]); first.params![1] = '"tampered"';
    assert.deepEqual(db.questActionHook(actions[5]).action, actions[5]);
    assert.equal(db.questActionHook(actions[5]).params![1], '"delivery"');
    const reward = { ...actions[5] }; Reflect.set(reward, 'flagValue', 'false');
    assert.throws(() => db.questActionHook(reward), /EXPECTED_BOOLEAN/);
  });

  it('preserves a canonical quest offer and blocks unrepresented callbacks and initialization effects', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      mount(workspace, { type: 'npc_quest_offer', fields: { QUEST_ID: 'delivery', STEP: 0,
        OFFER_TEXT: 'Deliver three crates?', ACCEPT_LABEL: '', REFUSE_LABEL: 'Later' } });
      const original = compileWorkspace(workspace, 'offer');
      const adapted = dialogueFromGenerator(original.state, 'offer', scope);
      assert.deepEqual(adapted.diagnostics, []);
      const canonical = compileDialogue(adapted.ir!).lua!;
      const parsed = parseLuaToBlocklyState(canonical);
      assert.deepEqual(parsed.npcImport.issues, []);
      workspace.clear(); Blockly.serialization.workspaces.load(parsed, workspace);
      const restored = dialogueFromGenerator(compileWorkspace(workspace, 'offer').state, 'offer', scope);
      assert.deepEqual(restored.diagnostics, []);
      assert.deepEqual(restored.ir!.nodes.find(node => node.action)!.action, { kind: 'quest-start', questId: 'delivery', step: 0 });
      assert.ok(restored.ir!.nodes.some(node => node.choices.some(choice => choice.label === '') && node.text === 'Deliver three crates?'));
      // Two choices alone never turn a step/failure callback into an offer.
      for (const action of [actions[1], actions[2]]) {
        const alternative: DialogueIR = { ...adapted.ir!, nodes: adapted.ir!.nodes.map(node => node.action ? { ...node, action } : node) };
        const parsedAlternative = parseLuaToBlocklyState(compileDialogue(alternative).lua!);
        assert.deepEqual(parsedAlternative.npcImport.issues, []);
        workspace.clear(); Blockly.serialization.workspaces.load(parsedAlternative, workspace);
        const rebuilt = dialogueFromGenerator(compileWorkspace(workspace, 'alternative').state, 'alternative', scope);
        assert.deepEqual(rebuilt.diagnostics, []);
        assert.deepEqual(rebuilt.ir!.nodes.find(node => node.action)!.action, action);
      }
      const injected = canonical.replace('function create(dialogObject, bindings)', '_dbExec("DELETE FROM npc_quests")\nfunction create(dialogObject, bindings)');
      assert.ok(parseLuaToBlocklyState(injected).npcImport.issues.some(issue => issue.code === 'UNSUPPORTED_MODULE_PREAMBLE'));
      const extra = canonical.replace('return _questChange(dialogObject, invocation, questId, "start", step)',
        'externalEffect()\nreturn _questChange(dialogObject, invocation, questId, "start", step)');
      assert.throws(() => parseLuaToBlocklyState(extra), /UNSUPPORTED_QUEST_INVOCATION/);
    } finally { workspace.dispose(); }
  });

  it('compiles all quest families through the CLI without consulting game, storage or Java ports', async () => {
    for (const action of actions) {
      const decoded = decodeDialogueInput(raw(action));
      const outputs: string[] = [], errors: string[] = [];
      const io = {
        readSource: async (path: string) => { assert.equal(path, '-'); return JSON.stringify(raw(action)); },
        writeArtifact: async () => { throw new Error('Unexpected file publication'); },
        stdout: async (value: string) => { outputs.push(value); }, stderr: async (value: string) => { errors.push(value); },
      };
      assert.equal(await runDialogueCli(['compile', '-', '--json'], io), 0);
      assert.equal(outputs[0], JSON.stringify(compileDialogue(decoded.ir!), null, 2) + '\n');
      assert.deepEqual(errors, []);
      assert.equal(await runDialogueCli(['compile', '-', '--out', 'never.lua'], io), 2);
      assert.equal(outputs.length, 1);
      assert.match(errors[0], /CLI_IO_ERROR.*Unexpected file publication/);
    }
  });

  it('retains each closed non-effectful menu presentation through bounded input, API and actual Blockly reimport', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    const fixture = (menuKind: 'npc_say' | 'npc_say_menu' | 'npc_confirm'): DialogueIR => ({ version: 1,
      name: 'presented-menu', root: 'root', nodes: [
        { id: 'root', kind: 'text', text: 'Root', duration: 0, choices: [{ label: 'Open', target: 'menu' }] },
        { id: 'menu', kind: 'text', text: 'Menu', duration: 0, menuKind, choices: menuKind === 'npc_say'
          ? [{ label: 'Continue', target: 'one' }] : [{ label: 'One', target: 'one' }, { label: 'Two', target: 'one' }] },
        { id: 'one', kind: 'text', text: 'End', duration: 0, choices: [] },
      ] });
    try {
      for (const kind of ['npc_say', 'npc_say_menu', 'npc_confirm'] as const) {
        const ir = fixture(kind), decoded = decodeDialogueInput(ir);
        assert.deepEqual(decoded.diagnostics, []); assert.deepEqual(decoded.ir, ir);
        const script = new ScriptDefinition({ name: ir.name });
        const root = new DialogNode('root', 'Root', 0), menu = new DialogNode('menu', 'Menu', 0).setMenuKind(kind);
        const end = new DialogNode('one', 'End', 0);
        root.addChoice('Open', menu);
        for (const choice of ir.nodes[1].choices) menu.addChoice(choice.label, end);
        script.root = root;
        const api = dialogueFromScript(script);
        assert.deepEqual(api.diagnostics, []);
        assert.equal(api.ir!.nodes.find(node => node.id === 'menu')!.menuKind, kind);
        const compiled = compileDialogue(api.ir!);
        assert.match(compiled.lua!, new RegExp('-- NPCC_MENU_V1 ' + kind));
        const imported = parseLuaToBlocklyState(compiled.lua!);
        assert.deepEqual(imported.npcImport.issues, []);
        workspace.clear(); Blockly.serialization.workspaces.load(imported, workspace);
        const visual = dialogueFromGenerator(compileWorkspace(workspace, ir.name).state, ir.name);
        assert.deepEqual(visual.diagnostics, []);
        assert.equal(visual.ir!.nodes.find(node => node.menuKind)!.menuKind, kind);
        assert.deepEqual(visual.ir!.nodes.find(node => node.menuKind)!.choices.map(choice => choice.label), ir.nodes[1].choices.map(choice => choice.label));
      }
      for (const value of [null, false, 1, '', 'custom-menu']) {
        const invalid = fixture('npc_say_menu'); Reflect.set(invalid.nodes[1], 'menuKind', value);
        assert.equal(decodeDialogueInput(invalid).ir, null);
        assert.ok(compileDialogue(invalid).diagnostics.some(d => d.code === 'INVALID_MENU_PRESENTATION'));
        assert.equal(isDialogueMenuKind(value), false);
        assert.throws(() => new DialogNode('menu', 'Menu').setMenuKind(Reflect.get({ value }, 'value')), /INVALID_MENU_PRESENTATION/);
      }
      for (const mutation of ['root', 'action', 'condition', 'customEffect', 'confirm-count', 'say-count', 'say-label']) {
        const invalid = fixture(mutation.startsWith('say') ? 'npc_say' : 'npc_confirm');
        if (mutation === 'root') Reflect.set(invalid, 'root', 'menu');
        else if (mutation === 'action') Reflect.set(invalid.nodes[1], 'action', { kind: 'gravity', active: true });
        else if (mutation === 'condition') Reflect.set(invalid.nodes[1], 'condition', { kind: 'membership', expected: true });
        else if (mutation === 'customEffect') Reflect.set(invalid.nodes[1], 'customEffect', {});
        else if (mutation === 'say-label') Reflect.set(invalid.nodes[1].choices[0], 'label', 'Next');
        else Reflect.set(invalid.nodes[1], 'choices', []);
        assert.ok(compileDialogue(invalid).diagnostics.some(d => d.code === 'INVALID_MENU_PRESENTATION'), mutation);
      }
      const invalidApi = new ScriptDefinition({ name: 'invalid-menu' });
      invalidApi.root = new DialogNode('root', 'Root').setMenuKind('npc_say_menu');
      assert.throws(() => LuaEmitter.emit(invalidApi), /INVALID_MENU_PRESENTATION/);
    } finally { workspace.dispose(); }
  });

  it('strictly checks complete public quest actions, immutable contracts and forbidden invocation/source arguments', function () {
    this.timeout(20000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-quest-public-types-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    try {
      const path = join(scratch, 'quests.mts');
      writeFileSync(path, `
        import { HsqlState, DIALOGUE_ACTIONS, DIALOGUE_QUEST_ACTIONS, decodeDialogueQuestAction,
          DialogNode, type DialogueAction, type DialogueQuestAction, type DialogueMenuKind } from ${JSON.stringify(join(root, 'src/index.js'))};
        const db = new HsqlState({projectId:'guild',moduleId:'npc'});
        const quest: DialogueQuestAction = {kind:'quest-reward',questId:'delivery',operationId:'claim',
          credits:0,typeId:0,count:0,reputationNpcId:'',reputationDelta:0,flagName:'',flagValue:false};
        const action: DialogueAction = quest;
        db.questActionHook(action); db.questSetStepHook('delivery', 2); db.questFailHook('delivery');
        decodeDialogueQuestAction(quest); DIALOGUE_ACTIONS['quest-reward'].signature.credits;
        const presentation: DialogueMenuKind = 'npc_say_menu';
        new DialogNode('menu','Choose').setMenuKind(presentation);
        // @ts-expect-error menu presentations are closed authoring metadata
        const unknownMenu: DialogueMenuKind = 'custom-menu';
        // @ts-expect-error player invocation identity belongs to the native attachment
        const authored: DialogueQuestAction = {kind:'quest-start',questId:'q',step:1,invocation:'own'};
        // @ts-expect-error reward fields must be complete, including inactive SQL effects
        const partial: DialogueQuestAction = {kind:'quest-reward',questId:'q',operationId:'op',credits:1,typeId:0,count:0};
        // @ts-expect-error numeric helper arguments cannot be Lua expressions
        const source: DialogueAction = {kind:'quest-handover',questId:'q',operationId:'op',typeId:1,count:'read()',nextStep:1};
        // @ts-expect-error flagValue is an actual boolean, not authored source
        const stringFlag: DialogueQuestAction = {...quest,flagValue:'false'};
        // @ts-expect-error state failure does not carry a reward
        const paidFailure: DialogueAction = {kind:'quest-fail',questId:'q',credits:1};
        // @ts-expect-error immutable qualification metadata cannot promise world atomicity
        DIALOGUE_QUEST_ACTIONS['quest-start'].constraints.worldSaveAtomic = true;
        // @ts-expect-error quest metadata never becomes a direct native Java method
        DIALOGUE_QUEST_ACTIONS['quest-handover'].execution = 'java';
      `);
      const result = spawnSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict',
        '--skipLibCheck', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', path],
        { env: { ...process.env, NODE_V8_COVERAGE: '' }, encoding: 'utf8', timeout: 15000 });
      assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
