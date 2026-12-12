import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { compileDialogue } from '../src/core/DialogueIR.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { genDialogAction } from '../ui/src/generator/actions/dialog.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { lowerGeneratorState } from '../ui/src/generator/emitter.js';
import { compileNativeDialogue } from '../src/emitter/NativeDialogueEmitter.js';
import { extractGlobalFunctions } from '../ui/src/parser/lua-functions.js';
import { performanceCorpus } from './performance/corpus.mjs';

registerAllBlocks(Blockly);
const workspaceFor = (state: any) => {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(state, workspace);
  return workspace;
};
const compiled = () => compileDialogue(performanceCorpus(250, 'balanced')).lua!;

describe('Bounded construction consumer contracts', () => {
  it('preserves explicit menu/objective metadata, ordinary choices and player-driven Back references', () => {
    const input = performanceCorpus(250, 'balanced');
    input.nodes[1].menuKind = 'npc_say_menu'; input.nodes[2].objectiveQuestId = 'delivery';
    const source = compileDialogue(input).lua!;
    const parsed = parseLuaToBlocklyState(source);
    assert.deepEqual(parsed.npcImport.issues, []);
    const workspace = workspaceFor(parsed);
    try {
      const metadata = workspace.getAllBlocks(false).filter(block => block.type === 'npc_graph_node')
        .map(block => JSON.parse(block.data));
      assert.equal(metadata.filter(data => data.menuKind === 'npc_say_menu').length, 1);
      assert.equal(metadata.filter(data => data.objectiveQuestId === 'delivery').length, 1);
      const end = workspace.getAllBlocks(false).find(block => block.type === 'npc_graph_node' && block.getInputTargetBlock('CHOICES') === null)!;
      const back = workspace.newBlock('npc_goback'); end.getInput('CHOICES')!.connection!.connect(back.previousConnection!);
      const generated = compileWorkspace(workspace, input.name);
      const endNode = generated.state.nodes.find(node => node.varName === generated.state.blockNodes.get(end))!;
      assert.equal(endNode.choices[0].targetVarName, endNode.varName);
      assert.equal(generated.state.nodes.length, 250);
    } finally { workspace.dispose(); }
  });

  it('retains a disabled linked choice as a draft instead of silently activating it', () => {
    const source = compiled(), line = source.split('\n').find(line => /^\s*__npc_graph\.nodes\.entry_0:add\(/.test(line))!;
    assert.ok(line);
    const changed = source.replace(line, '-- [DISABLED] ' + line.trim());
    const parsed = parseLuaToBlocklyState(changed);
    assert.equal(parsed.npcImport.source, changed);
    const root = parsed.blocks.blocks.find(block => block.type === 'npc_graph_root');
    assert.equal(root.inputs.ENTRY.block.inputs.CHOICES.block.enabled, false);
  });

  it('rejects ambiguous and malformed scope tags in the scaled profile', () => {
    const source = compiled();
    assert.throws(() => parseLuaToBlocklyState('-- NPCC_PERSISTENCE_SCOPE_V1 one main\n-- NPCC_PERSISTENCE_SCOPE_V1 two main\n' + source), /AMBIGUOUS_PERSISTENCE_SCOPE/);
    assert.throws(() => parseLuaToBlocklyState('-- NPCC_PERSISTENCE_SCOPE_V1 one main extra\n' + source), /INVALID_PERSISTENCE_SCOPE/);
  });

  it('refuses missing conditional results and orphaned display arrays without certifying a partial graph', () => {
    const input = performanceCorpus(250, 'conditions'), source = compileDialogue(input).lua!;
    const changed = source.replace('"__npc_result_1"', '"condition_entry_0"')
      .replace(/[^\n]*__npc_graph\.nodes\.entry_0:addReaction\([^\n]+\)\n/g, '');
    assert.notEqual(changed, source);
    assert.throws(() => parseLuaToBlocklyState(changed), /INCOMPLETE_CONDITION_RESULTS/);
    const workspace = workspaceFor(parseLuaToBlocklyState(compiled()));
    try {
      const root = workspace.getAllBlocks(false).find(block => block.type === 'npc_graph_node')!;
      const button = workspace.newBlock('npc_choice'), reader = workspace.newBlock('npc_say_value');
      root.getInputTargetBlock('CHOICES')!.nextConnection!.connect(button.previousConnection!);
      button.getInput('ACTIONS')!.connection!.connect(reader.previousConnection!);
      const generated = compileWorkspace(workspace, 'Orphan display');
      assert.equal(generated.state.nodes.length, 252, 'the counterexample must retain the scaled graph');
      const live = generated.lua;
      const functions = extractGlobalFunctions(live), declaration = functions.find(fn => fn.name.startsWith('liveValueHook_'))!;
      assert.ok(declaration);
      const replaced = live.slice(0, declaration.start) + `function ${declaration.name.replace('liveValueHook_', 'manualRead_')}(dialogObject, textArray)\nreturn 0\nend`
        + live.slice(declaration.end);
      const unknown = replaced.replaceAll(declaration.name, declaration.name.replace('liveValueHook_', 'manualRead_'));
      assert.throws(() => parseLuaToBlocklyState(unknown), /UNREPRESENTED_GRAPH_DISPLAY/);
    } finally { workspace.dispose(); }
  });

  it('contains unsupported root/ref continuations and honors absent duration on the shared generator adapter', () => {
    assert.throws(() => genDialogAction({ type: 'npc_graph_root', getInputTargetBlock: () => ({ type: 'unknown' }) },
      { processActionBlock: () => null }), /UNSUPPORTED_GRAPH_ROOT/);
    const generator = createGenerator();
    const block = { type: 'npc_graph_node', getFieldValue: name => name === 'TEXT' ? 'Default duration' : undefined,
      getInputTargetBlock: () => null, getNextBlock: () => null, isEnabled: () => true };
    const id = generator.processActionBlock(block, null);
    assert.equal(generator.getNode(id).ms, 2000);
    const linked = workspaceFor(parseLuaToBlocklyState(compiled()));
    try {
      const reference = linked.newBlock('npc_graph_ref'), next = linked.newBlock('npc_say');
      // Source adapters must refuse this even though Blockly's normal shape
      // prevents the connection; it is not a second continuation authority.
      reference.getNextBlock = () => next;
      assert.throws(() => createGenerator().processActionBlock(reference, null), /AMBIGUOUS_GRAPH_REFERENCE_CONTINUATION/);
    } finally { linked.dispose(); }
  });

  it('captures scaled display arrays by owned table references alongside runtime-value contexts', () => {
    const workspace = workspaceFor(parseLuaToBlocklyState(compiled()));
    try {
      const root = workspace.getAllBlocks(false).find(block => block.type === 'npc_graph_node')!;
      const choice = workspace.newBlock('npc_choice'), reader = workspace.newBlock('npc_say_value');
      root.getInputTargetBlock('CHOICES')!.nextConnection!.connect(choice.previousConnection!);
      choice.getInput('ACTIONS')!.connection!.connect(reader.previousConnection!);
      const generated = compileWorkspace(workspace, 'Context display');
      generated.state.runtimeVariables.add('probe');
      const result = compileNativeDialogue(lowerGeneratorState(generated.state, 'Context display'));
      assert.match(result.lua, /__npc_values\.bound_\d+ = \{__npc_graph\.messages\.__npc_text_/);
      assert.match(result.lua, /local __npc_values/);
      assert.match(result.lua, /NPCC_ITERATIVE_GRAPH_RUNTIME_V1/);
      assert.equal(generated.state.nodes.length, 252);
    } finally { workspace.dispose(); }
  });
});
