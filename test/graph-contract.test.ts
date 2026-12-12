import assert from 'node:assert/strict';
import { DialogNode } from '../src/core/DialogNode.js';
import { ScriptDefinition } from '../src/core/ScriptDefinition.js';
import { LuaEmitter } from '../src/emitter/LuaEmitter.js';



import { validateCreateLocalCount, validateDialogGraph, DialogueGraphError, type GraphNodeShape } from '../src/core/GraphContract.js';
import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }


const hook = { funcName: 'action', body: ['return 0'] };

describe('Export graph invariants', () => {
  it('preserves exact graph failure node/property provenance for API and editor diagnostics', () => {
    const node: GraphNodeShape = { id: 'root', text: 'Root', duration: 0, reactions: [], choices: [] };
    const cases: { change: Partial<GraphNodeShape>; code: string; property: string }[] = [
      { change: { id: 'end' }, code: 'INVALID_NODE_IDENTIFIER', property: 'id' },
      { change: { id: 'factory' }, code: 'RESERVED_NODE_IDENTIFIER', property: 'id' },
      { change: { duration: -1 }, code: 'INVALID_DURATION', property: 'duration' },
      { change: { hook: 'effect' }, code: 'HOOK_WITHOUT_REACTIONS', property: 'reactions' },
      { change: { choices: [{ label: 'Missing', target: 'absent' }] }, code: 'UNKNOWN_TARGET', property: 'choices.0.target' },
      { change: { hook: 'effect', reactions: [{ code: 0, target: 'absent' }] }, code: 'UNKNOWN_TARGET', property: 'reactions.0.target' },
      { change: { hook: 'effect', reactions: [{ code: 0.5, target: 'root' }] }, code: 'INVALID_REACTION_CODE', property: 'reactions.0.code' },
    ];
    for (const entry of cases) {
      const changed = { ...node, ...entry.change };
      assert.throws(() => validateDialogGraph([changed], changed.id), (error: unknown) => {
        assert.ok(error instanceof DialogueGraphError);
        assert.equal(error.nodeId, changed.id); assert.equal(error.code, entry.code); assert.equal(error.property, entry.property);
        return true;
      });
    }
    assert.throws(() => validateDialogGraph([node, { ...node, id: 'loop', hook: 'effect', reactions: [{ code: 0, target: 'loop' }] }], 'root'),
      (error: unknown) => {
        assert.ok(error instanceof DialogueGraphError); assert.equal(error.nodeId, 'loop');
        assert.equal(error.code, 'UNQUALIFIED_REACTION_CYCLE'); assert.equal(error.property, 'reactions'); return true;
      });
  });
  it('rejects API nodes with duplicate identifiers without silently replacing either node', () => {
    const script = new ScriptDefinition({ name: 'duplicates' });
    script.root = new DialogNode('root', 'Root');
    script.root.addChoice('First', new DialogNode('target', 'First'));
    script.root.addChoice('Second', new DialogNode('target', 'Second'));
    assert.throws(() => LuaEmitter.emit(script), /Duplicate dialog node/);
  });

  it('rejects malformed API node references before traversal', () => {
    for (const target of [null, undefined, 'missing', { varName: 'missing' }]) {
      const script = new ScriptDefinition({ name: 'missing-target' });
      script.root = new DialogNode('root', 'Root').addChoice('Broken', target as DialogNode);
      assert.throws(() => LuaEmitter.emit(script), /Invalid dialog node reference/);
    }
  });

  it('rejects unsafe node identifiers, reserved locals and invalid durations in both emitters', () => {
    for (const name of ['bad-name', 'end', 'dialogObject', 'bindings', 'dSys', 'factory', 'TextEntry', 'HookLua', 'hook_instance_1', '__npc_text_entry2', '__npc_live_instance_1']) {
      const script = new ScriptDefinition({ name: 'names' });
      script.root = new DialogNode(name, 'Root');
      assert.throws(() => LuaEmitter.emit(script), /identifier|reserved/i);
      resetState(); const root = generationContext.getNode(generationContext.makeNode('Root')); root.varName = name; generationContext.state.rootVar = name;
      assert.throws(() => generationContext.emitLua('names'), /identifier|reserved/i);
    }
    for (const ms of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      const script = new ScriptDefinition({ name: 'duration' });
      script.root = new DialogNode('root', 'Root', ms);
      assert.throws(() => LuaEmitter.emit(script), /duration/);
      resetState(); generationContext.state.rootVar = generationContext.makeNode('Root', ms);
      assert.throws(() => generationContext.emitLua('duration'), /duration/);
    }
  });

  it('rejects duplicate markings and invalid or duplicate native integer results', () => {
    const script = new ScriptDefinition({ name: 'markings' });
    const child = new DialogNode('child', 'Child').setMarking('same');
    script.root = new DialogNode('root', 'Root').setMarking('same').addChoice('Child', child);
    assert.throws(() => LuaEmitter.emit(script), /Duplicate dialog marking/);
    child.marking = null;
    script.root.setHook(hook);
    for (const code of [0.5, NaN, Infinity, -2147483649, 2147483648]) {
      script.root.reactions.splice(0, Infinity, { code, target: child });
      assert.throws(() => LuaEmitter.emit(script), /reaction result/);
    }
    script.root.reactions.splice(0, Infinity, { code: 0, target: child }, { code: 0, target: child });
    assert.throws(() => LuaEmitter.emit(script), /Duplicate reaction result/);
  });

  it('rejects UI roots and references that are missing, duplicated or disabled', () => {
    resetState(); assert.throws(() => generationContext.emitLua('empty'), /root/);
    const root = generationContext.getNode(generationContext.makeNode('Root')); generationContext.state.rootVar = 'missing';
    assert.throws(() => generationContext.emitLua('missing-root'), /root/);
    generationContext.state.rootVar = root.varName; root.disabled = true;
    assert.throws(() => generationContext.emitLua('disabled-root'), /Disabled dialog root/);
    root.disabled = false;
    const other = generationContext.getNode(generationContext.makeNode('Other')); other.varName = root.varName;
    assert.throws(() => generationContext.emitLua('duplicates'), /Duplicate dialog node/);
    other.varName = 'other';
    root.choices = [{ label: 'Missing', targetVarName: 'missing' }];
    assert.throws(() => generationContext.emitLua('missing-choice'), /Unknown choice target/);
    root.choices = []; generationContext.registerHook(hook.funcName, hook.body); root.hook = hook.funcName;
    root.reactions = [{ code: 0, target: 'missing' }];
    assert.throws(() => generationContext.emitLua('missing-reaction'), /Unknown reaction target/);
    root.reactions[0].target = other.varName; other.disabled = true;
    assert.throws(() => generationContext.emitLua('disabled-target'), /Disabled reaction target/);
    other.disabled = false; generationContext.state.hooks.get(hook.funcName).disabled = true;
    assert.throws(() => generationContext.emitLua('disabled-hook'), /Disabled hook on active node/);
  });

  it('rejects automatic self-loops and multi-node reaction cycles, but permits player menu back-links', () => {
    const script = new ScriptDefinition({ name: 'cycles' });
    const root = new DialogNode('root', 'Root').setHook(hook);
    const child = new DialogNode('child', 'Child').setHook(hook);
    script.root = root;
    root.addReaction(0, root);
    assert.throws(() => LuaEmitter.emit(script), /UNQUALIFIED_REACTION_CYCLE/);
    root.reactions[0].target = child; child.addReaction(0, root);
    assert.throws(() => LuaEmitter.emit(script), /UNQUALIFIED_REACTION_CYCLE/);
    child.reactions.length = 0; child.hook = null; child.addChoice('Back', root);
    assert.match(LuaEmitter.emit(script), /child:add\(root,/);
    resetState(); const first = generationContext.getNode(generationContext.makeNode('First')); const second = generationContext.getNode(generationContext.makeNode('Second'));
    generationContext.state.rootVar = first.varName; generationContext.registerHook(hook.funcName, hook.body);
    first.hook = hook.funcName; second.hook = hook.funcName;
    first.reactions = [{ code: 0, target: second.varName }]; second.reactions = [{ code: 0, target: first.varName }];
    assert.throws(() => generationContext.emitLua('cycle'), /UNQUALIFIED_REACTION_CYCLE/);
  });

  it('retains polling as an editable draft but blocks enabled and disabled native export', () => {
    resetState(); generationContext.state.rootVar = generationContext.makeNode('Root');
    const fields = { WAIT: 'Wait' };
    const node = generationContext.getNode(generationContext.processActionBlock({ type: 'npc_wait_until', getFieldValue: (key: string) => fields[key], getInputTargetBlock: () => null }, generationContext.state.rootVar));
    assert.throws(() => generationContext.emitLua('polling'), /UNQUALIFIED_POLLING/);
    node.disabled = true;
    assert.throws(() => generationContext.emitLua('disabled-polling'), /UNQUALIFIED_POLLING/);
  });

  it('validates text and marking types without rejecting empty text, zero duration or empty markings', () => {
    const root: GraphNodeShape = { id: 'root', text: '', duration: 0, marking: '', reactions: [], choices: [] };
    const other = { ...root, id: 'other', marking: null };
    assert.equal(validateDialogGraph([root, other], root.id).get('root'), root);
    assert.throws(() => validateDialogGraph([{ ...root, text: 12 as unknown as string }], root.id), /text must be a string/);
    assert.throws(() => validateDialogGraph([{ ...root, marking: false as unknown as string }], root.id), /marking must be a string/);
    assert.throws(() => validateDialogGraph([{ ...root, choices: [{ label: null as unknown as string, target: root.id }] }], root.id), /label must be a string/);
    assert.equal(validateDialogGraph([{ ...root, duration: Number.MAX_SAFE_INTEGER }], root.id).get(root.id)!.duration, Number.MAX_SAFE_INTEGER);
  });

  it('handles shared reaction destinations, disconnected drafts and the complete Java integer range', () => {
    const target: GraphNodeShape = { id: 'target', text: 'Target', duration: 0, reactions: [], choices: [] };
    const root: GraphNodeShape = { id: 'root', text: 'Root', duration: 0, hook: 'action', reactions: [
      { code: -2147483648, target: target.id }, { code: 2147483647, target: target.id },
    ], choices: [{ label: 'Back', target: 'root' }] };
    const disabled = { ...root, id: 'disabled', disabled: true, hookDisabled: true };
    assert.equal(validateDialogGraph([root, target, disabled], root.id).size, 3);
    const cycle = { ...root, id: 'detached', reactions: [{ code: 0, target: 'detached' }] };
    assert.throws(() => validateDialogGraph([root, target, cycle], root.id), /UNQUALIFIED_REACTION_CYCLE/);
  });

  it('validates long acyclic reaction chains iteratively without overflowing the JavaScript stack', () => {
    const nodes: GraphNodeShape[] = Array.from({ length: 20000 }, (_, index) => ({
      id: 'node' + index, text: '', duration: 0, hook: index === 19999 ? undefined : 'action', choices: [],
      reactions: index === 19999 ? [] : [{ code: 0, target: 'node' + (index + 1) }],
    }));
    assert.equal(validateDialogGraph(nodes, 'node0').size, 20000);
    nodes[19999].hook = 'action';
    nodes[19999].reactions = [{ code: 0, target: 'node0' }];
    assert.throws(() => validateDialogGraph(nodes, 'node0'), /UNQUALIFIED_REACTION_CYCLE/);
  });

  it('bounds native create locals through table lowering including hook descriptors and disabled drafts', () => {
    validateCreateLocalCount(200);
    assert.throws(() => validateCreateLocalCount(201), /NATIVE_CREATE_LOCAL_LIMIT.*201/);
    const script = new ScriptDefinition({ name: 'local-boundary' });
    script.root = new DialogNode('root', 'Root');
    for (let index = 1; index < 196; index++) script.root.addChoice(String(index), new DialogNode('node' + index, 'Node'));
    assert.match(LuaEmitter.emit(script), /__npc_graph.nodes.node195 =/);
    script.root.setHook(hook);
    script.root.addReaction(0, script.root.choices[0].target);
    assert.match(LuaEmitter.emit(script), /__npc_graph.hooks.hook_instance_1 =/);
    script.root.choices.pop();
    assert.match(LuaEmitter.emit(script), /__npc_graph.hooks.hook_instance_1 =/);

    resetState(); generationContext.state.rootVar = generationContext.makeNode('Root');
    for (let index = 1; index < 194; index++) generationContext.makeNode('Node');
    assert.match(generationContext.emitLua('ui-local-boundary'), /__npc_graph.nodes.entry194 =/);
    generationContext.registerHook(hook.funcName, hook.body); generationContext.getNode(generationContext.state.rootVar).hook = hook.funcName;
    generationContext.getNode(generationContext.state.rootVar).reactions = [{ code: 0, target: 'entry2' }];
    assert.match(generationContext.emitLua('ui-extra-hook'), /__npc_graph.hooks.hook_instance_1 =/);
    generationContext.getNode('entry194').disabled = true;
    const disabled = generationContext.emitLua('disabled-node-does-not-use-a-local');
    assert.match(disabled, /__npc_graph.hooks.hook_instance_1 =/);
    assert.match(disabled, /-- \[DISABLED\] __npc_graph.nodes.entry194 =/);
  });
});
