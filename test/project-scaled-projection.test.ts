import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { compileDialogue, type DialogueIR, type DialogueIRNode } from '../src/core/DialogueIR.js';
import { dialogueFromGenerator } from '../src/core/DialogueAdapters.js';
import { decodeDialoguePersistence } from '../src/db/DialoguePersistence.js';
import { projectFromDialogue, projectSemanticSnapshot, loadNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';
import type { ProjectTargets } from '../src/project/ProjectTypes.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { extractGlobalFunctions } from '../ui/src/parser/lua-functions.js';
import { projectBlocklyProjection, matchProjectProjection } from '../ui/src/projectProjection.js';
import { captureProjectWorkspace } from '../ui/src/projectWorkspace.js';
import { hasTranslation, t, setLocale } from '../ui/src/i18n.js';
import { performanceCorpus } from './performance/corpus.mjs';

registerAllBlocks(Blockly);
const targets: ProjectTargets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
const allocator = () => { let next = 0; return () => 'rich-' + ++next; };
function restoreStorage(descriptor: PropertyDescriptor | undefined) {
  if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
  else Reflect.deleteProperty(globalThis, 'localStorage');
}
const plain = (id: string, text: string, choices: DialogueIRNode['choices'] = []): DialogueIRNode => ({ id, kind: 'text', text, duration: 0, choices });
function displayGraph(readerFirst: boolean, continuation: boolean, localized: boolean): DialogueIR {
  const tail = performanceCorpus(247, 'chain');
  const labels = localized ? { reading: 'Lecture…', continue: 'Continuer' } : undefined;
  const choices = [{ label: 'Read balance', target: 'reader' }, { label: 'Show cached balance', target: 'display' }];
  if (!readerFirst) choices.reverse();
  return { version: 1, name: 'Rich graph', root: 'root', nodes: [
    plain('root', 'Root', [...choices, { label: 'Other path', target: tail.root }]),
    { ...plain('reader', labels?.reading ?? 'Reading value...'), display: { read: { kind: 'player-value', property: 'credits' },
      transform: 'identity', text: 'Balance %s', duration: 17, target: 'display', ...(labels ? { labels } : {}) },
      reactions: [{ code: 0, target: 'display' }] },
    { ...plain('display', 'Balance %s', continuation ? [{ label: labels?.continue ?? 'Continue', target: tail.root }] : []), duration: 17 },
    ...tail.nodes,
  ] };
}
function offerGraph(): DialogueIR {
  const tail = performanceCorpus(244, 'chain');
  const persistence = decodeDialoguePersistence({ profile: 'hsqldb-world/v1', scope: { projectId: 'rich_graph', moduleId: 'main' },
    features: ['quests', 'quest-effects'], tables: [] }).persistence!;
  return { version: 1, name: 'Rich graph', root: 'root', persistence, nodes: [
    plain('root', 'Root', [{ label: 'Check quest', target: 'check' }, { label: 'Preview offer', target: 'offer' }, { label: 'Start quest', target: 'start' }]),
    { ...plain('check', 'Checking quest...'), action: { kind: 'quest-offer-status', questId: 'delivery' },
      reactions: [{ code: 0, target: 'offer' }, { code: 1, target: 'active' }, { code: 2, target: 'complete' }] },
    plain('offer', 'Will you take the mission?', [{ label: 'Accept', target: 'start' }, { label: 'Refuse', target: tail.root }]),
    { ...plain('start', 'Starting quest...'), action: { kind: 'quest-start', questId: 'delivery', step: 3 }, reactions: [{ code: 0, target: tail.root }] },
    plain('active', 'Already active', [{ label: 'Check again', target: 'check' }]),
    plain('complete', 'Already complete', [{ label: 'Back', target: 'root' }]),
    ...tail.nodes,
  ] };
}
function paidGraph(): DialogueIR {
  const tail = performanceCorpus(247, 'chain');
  const persistence = decodeDialoguePersistence({ profile: 'hsqldb-world/v1', scope: { projectId: 'rich_graph', moduleId: 'paid' },
    features: ['paid-activation'], tables: [] }).persistence!;
  return { version: 1, name: 'Rich graph', root: 'root', persistence, nodes: [
    plain('root', 'Root', [{ label: 'Show confirmation', target: 'pending' }, { label: 'Activate', target: 'action' }]),
    { ...plain('action', 'Processing...'), action: { kind: 'paid-block-activation', price: 12, x: 1, y: 2, z: 3, active: false },
      reactions: [0, 1, -1, -2].map(code => ({ code, target: tail.root })).concat({ code: 2, target: 'pending' }) },
    plain('pending', 'Activation pending', [{ label: 'Check again', target: 'action' }]), ...tail.nodes,
  ] };
}
function withWorkspace(state: any, action: (workspace: Blockly.Workspace) => void) {
  const workspace = new Blockly.Workspace();
  try { Blockly.serialization.workspaces.load(state, workspace); action(workspace); }
  finally { workspace.dispose(); }
}

describe('Complete rich linked-graph projection', function () {
  this.timeout(180000);
  const cases = [displayGraph(true, true, false), displayGraph(false, true, true), displayGraph(true, false, false), offerGraph(), paidGraph()];
  for (const [index, ir] of cases.entries()) it(`keeps shared native identities through actual Blockly and business projection: ${index}`, () => {
    const original = JSON.stringify(ir), compiled = compileDialogue(ir);
    assert.ok(compiled.lua, JSON.stringify(compiled.diagnostics));
    assert.match(compiled.lua, /NPCC_ITERATIVE_GRAPH_RUNTIME_V1/);
    const state = parseLuaToBlocklyState(compiled.lua);
    assert.deepEqual(state.npcImport.issues, []); assert.equal(state.npcImport.source, compiled.lua);
    withWorkspace(state, workspace => {
      const generated = compileWorkspace(workspace, ir.name);
      const actual = dialogueFromGenerator(generated.state, ir.name, ir.persistence?.scope);
      assert.deepEqual(actual.diagnostics, []); assert.ok(actual.ir);
      const bijection = matchProjectProjection(ir, actual.ir);
      assert.ok(bijection); assert.equal(bijection.size, 250);
      assert.equal(generated.state.nodes.length, 250, 'no repeated display, menu or start node');
      const checked = parseLuaToBlocklyState(generated.lua);
      assert.deepEqual(checked.npcImport.issues, []);
      if (index < 3) {
        const reader = workspace.getAllBlocks(false).find(block => block.type === 'npc_say_value')!;
        const display = JSON.parse(reader.data).graphDisplayTarget;
        const destination = workspace.getAllBlocks(false).find(block => JSON.parse(block.data || '{}').graphNodeId === display)!;
        assert.equal(destination.getFieldValue('TEXT'), 'Balance %s');
        assert.notEqual(generated.state.blockNodes.get(reader), generated.state.blockNodes.get(destination), 'reader provenance must not be overwritten by its target');
        assert.equal(reader.getNextBlock(), null, 'continuation belongs to the display definition');
      } else if (index === 3) {
        const status = workspace.getAllBlocks(false).find(block => block.type === 'npc_quest_offer_advanced')!;
        assert.deepEqual(status.saveExtraState(), { graphStatus: true });
        assert.equal(status.getField('STEP'), null);
        assert.equal(status.getInput('ACCEPTED'), null);
        for (const input of ['OFFER', 'ALREADY_ACTIVE', 'ALREADY_COMPLETE']) assert.equal(status.getInputTargetBlock(input)!.type, 'npc_graph_ref');
      } else {
        const activation = workspace.getAllBlocks(false).find(block => block.type === 'npc_paid_activate')!;
        assert.deepEqual(activation.saveExtraState(), { graphPending: true });
        assert.equal(activation.getField('PENDING_TEXT'), null);
        assert.equal(activation.getInputTargetBlock('PENDING')!.type, 'npc_graph_ref');
      }
    });

    const allocate = allocator(), project = projectFromDialogue(ir, targets, allocate), dialogue = project.semantics.dialogues[0].id;
    const before = projectSemanticSnapshot(project);
    const projection = projectBlocklyProjection(Blockly, project, dialogue, allocate);
    assert.equal(projection.editable, true, JSON.stringify(projection.diagnostics));
    assert.equal(projectSemanticSnapshot(projection.project), before);
    withWorkspace(projection.state, workspace => {
      const captured = captureProjectWorkspace(Blockly, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), ir.name,
        targets, allocate, projection.project, dialogue);
      assert.equal(captured.supported, true, JSON.stringify(captured.diagnostics));
      assert.equal(projectSemanticSnapshot(captured.project), before);
      const loaded = loadNpcProject(serializeNpcProject(captured.project));
      assert.deepEqual(loaded.diagnostics, []); assert.ok(loaded.project);
      const regenerated = projectBlocklyProjection(Blockly, { ...loaded.project, presentation: { ...loaded.project.presentation, workspaces: {} } }, dialogue, allocate);
      assert.equal(regenerated.editable, true, JSON.stringify(regenerated.diagnostics));
      assert.equal(projectSemanticSnapshot(regenerated.project), before);
    });
    assert.equal(JSON.stringify(ir), original, 'imports and allocators never mutate the admitted graph');
  });

  it('blocks ambiguous reader continuations and unresolved/changed display references', () => {
    const source = compileDialogue(displayGraph(true, true, false)).lua!;
    for (const kind of ['missing', 'next', 'text', 'duration'] as const) {
      const state = parseLuaToBlocklyState(source);
      withWorkspace(state, workspace => {
        const reader = workspace.getAllBlocks(false).find(block => block.type === 'npc_say_value')!;
        const metadata = JSON.parse(reader.data), destination = workspace.getAllBlocks(false).find(block => JSON.parse(block.data || '{}').graphNodeId === metadata.graphDisplayTarget)!;
        if (kind === 'missing') reader.data = JSON.stringify({ ...metadata, graphDisplayTarget: 'missing' });
        else if (kind === 'next') {
          const next = workspace.newBlock('npc_say');
          reader.nextConnection!.connect(next.previousConnection!);
        } else destination.setFieldValue(kind === 'text' ? 'Changed display' : 18, kind === 'text' ? 'TEXT' : 'MS');
        const errors = { missing: /UNKNOWN_GRAPH_TARGET/, next: /AMBIGUOUS_GRAPH_DISPLAY_CONTINUATION/,
          text: /INVALID_DISPLAY_GRAPH/, duration: /INVALID_LIVE_VALUE_GRAPH/ };
        assert.throws(() => compileWorkspace(workspace, 'Refused'), errors[kind]);
      });
    }
    assert.throws(() => parseLuaToBlocklyState(source.replace('"Continue"', '"Unexpected"')), /UNSUPPORTED_IMPORTED_LIVE_VALUE_CONTINUATION/);
  });

  it('bounds status-only shape changes and never fabricates missing result destinations', () => {
    const workspace = new Blockly.Workspace();
    try {
      const status = workspace.newBlock('npc_quest_offer_advanced');
      assert.equal(status.saveExtraState(), null);
      for (const state of [null, {}, { graphStatus: false }, { graphStatus: true, extra: true }]) assert.throws(() => status.loadExtraState(state), /INVALID_QUEST_STATUS_PRESENTATION/);
      const child = workspace.newBlock('npc_say');
      status.getInput('ACCEPTED')!.connection!.connect(child.previousConnection!);
      assert.throws(() => status.loadExtraState({ graphStatus: true }), /CONNECTED_QUEST_STATUS_PRESENTATION/);
      child.unplug();
      status.loadExtraState({ graphStatus: true }); status.loadExtraState({ graphStatus: true });
      assert.deepEqual(status.saveExtraState(), { graphStatus: true });
    } finally { workspace.dispose(); }
    const source = compileDialogue(offerGraph()).lua!;
    const declaration = extractGlobalFunctions(source).find(fn => fn.name === '_npc_quest_offer_status')!;
    assert.ok(declaration);
    const incomplete = source.replace('"__npc_result_1"', '"' + declaration.name + '"')
      .replace(/[^\n]*__npc_graph\.nodes\.entry_\d+:addReaction\([^\n]+, 2, [^\n]+\)\n/g, '');
    assert.notEqual(incomplete, source);
    assert.throws(() => parseLuaToBlocklyState(incomplete), /Incomplete imported advanced quest offer/);
    for (const input of ['OFFER', 'ALREADY_ACTIVE', 'ALREADY_COMPLETE']) withWorkspace(parseLuaToBlocklyState(source), workspace => {
      const status = workspace.getAllBlocks(false).find(block => block.type === 'npc_quest_offer_advanced')!;
      status.getInputTargetBlock(input)!.dispose(false);
      assert.throws(() => compileWorkspace(workspace, 'Refused'), /MISSING_QUEST_STATUS_ACTION/);
    });
  });

  it('provides every new status-only label and tooltip in all interface languages', () => {
    const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), workspace = new Blockly.Workspace();
    let locale = 'en';
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      getItem: () => locale, setItem: (_key: string, value: string) => { locale = value; },
    } });
    try {
      const status = workspace.newBlock('npc_quest_offer_advanced'); status.loadExtraState({ graphStatus: true });
      const tooltip = status.tooltip as string;
      for (const language of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
        setLocale(language);
        for (const key of ['Offer →', tooltip]) {
          assert.ok(t(key));
          if (language !== 'en') { assert.equal(hasTranslation(key), true); assert.notEqual(t(key), key); }
        }
      }
    } finally {
      restoreStorage(storage);
      workspace.dispose();
    }
  });

  it('bounds linked confirmation shape changes and refuses an absent confirmation', () => {
    const workspace = new Blockly.Workspace();
    try {
      const activation = workspace.newBlock('npc_paid_activate'); assert.equal(activation.saveExtraState(), null);
      for (const state of [null, {}, { graphPending: false }, { graphPending: true, extra: true }]) assert.throws(() => activation.loadExtraState(state), /INVALID_PAID_CONFIRMATION_PRESENTATION/);
      const child = workspace.newBlock('npc_say'); activation.getInput('SUCCESS')!.connection!.connect(child.previousConnection!);
      assert.throws(() => activation.loadExtraState({ graphPending: true }), /CONNECTED_PAID_CONFIRMATION_PRESENTATION/);
      child.unplug(); activation.loadExtraState({ graphPending: true }); activation.loadExtraState({ graphPending: true });
      assert.deepEqual(activation.saveExtraState(), { graphPending: true });
    } finally { workspace.dispose(); }
    withWorkspace(parseLuaToBlocklyState(compileDialogue(paidGraph()).lua!), workspace => {
      workspace.getAllBlocks(false).find(block => block.type === 'npc_paid_activate')!.getInputTargetBlock('PENDING')!.dispose(false);
      assert.throws(() => compileWorkspace(workspace, 'Refused'), /MISSING_PAID_CONFIRMATION_ACTION/);
    });
  });

  it('restores both absent and existing host locale storage without evaluating it', () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    try {
      restoreStorage(undefined); assert.equal(Object.hasOwn(globalThis, 'localStorage'), false);
      const owned = { configurable: true, get: () => { throw new Error('Do not evaluate host storage'); } };
      restoreStorage(owned); assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), { ...owned, enumerable: false, set: undefined });
    } finally { restoreStorage(previous); }
  });
});
