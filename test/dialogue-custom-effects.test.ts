/** Declared custom effects stay opaque; contracts never sandbox authored Lua. */
import assert from 'node:assert/strict';
import { Hooks, DialogNode, ScriptDefinition, compileDialogue, decodeDialogueInput,
  dialogueFromScript, dialogueFromGenerator, type DialogueIR, type DialogueCustomEffect } from '../src/index.js';
import { decodeDialogueCustomEffect, createDialogueCustomEffectHook, readDialogueCustomEffectHook,
  DIALOGUE_CUSTOM_EFFECT_LIMITS, DIALOGUE_CUSTOM_EFFECT_MARKER } from '../src/core/DialogueCustomEffects.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace, validateAndCompileWorkspace } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { CUSTOM_HOOK_MARKER } from '../src/core/HookContract.js';

function effect(): DialogueCustomEffect {
  return { name: 'notify', body: ['dialogObject:message(label)', 'return 0'],
    parameters: [{ name: 'label', value: 'Welcome "traveler"\n100%' }],
    contract: { effects: [{ resource: 'communication', scope: 'player', access: 'write' }],
      capabilities: ['custom.notification'], completion: 'return-only', retry: 'never',
      results: [{ code: 0, meaning: 'notification-requested', classification: 'success' },
        { code: -1, meaning: 'refused', classification: 'failure' }] } };
}
function input(customEffect = effect()): DialogueIR {
  return { version: 1, name: 'custom-effect', root: 'root', nodes: [
    { id: 'root', kind: 'text', text: 'Action', duration: 0, choices: [], customEffect,
      reactions: [0, -1].map(code => ({ code, target: 'done' })) },
    { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
  ] };
}

describe('Declared custom effect escape hatch', () => {
  it('edits arbitrary result sockets without detaching connected branches and preserves them on reload and Lua import', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace(), restored = new Blockly.Workspace();
    try {
      const root = workspace.newBlock('npc_greeting'), choice = workspace.newBlock('npc_choice');
      const block = workspace.newBlock('npc_custom_hook');
      root.getInput('CHOICES')!.connection!.connect(choice.previousConnection!);
      choice.getInput('ACTIONS')!.connection!.connect(block.previousConnection!);
      block.setFieldValue('routingEffect', 'NAME');
      block.setFieldValue('return 17', 'BODY');
      const declaration = effect(), contract = { ...declaration.contract, results: [
        declaration.contract.results[0], { code: 17, meaning: 'custom-result', classification: 'failure' as const },
      ] };
      const done = workspace.newBlock('npc_say'); done.setFieldValue('Success preserved', 'TEXT');
      block.getInput('SUCCESS')!.connection!.connect(done.previousConnection!);
      block.setFieldValue('declared', 'SOURCE_MODE');
      block.setFieldValue(JSON.stringify(contract), 'EFFECT_CONTRACT');
      assert.deepEqual(block.getResultCodes(), [0, 17]);
      assert.equal(block.getInputTargetBlock('SUCCESS'), done);
      assert.equal(block.getInput('FAIL'), null);
      assert.ok(block.getInput('RESULT_17'));
      assert.throws(() => compileWorkspace(workspace, 'routes'), /MISSING_RESULT_ACTION: 17/);
      const custom = workspace.newBlock('npc_say'); custom.setFieldValue('Custom preserved', 'TEXT');
      block.getInput('RESULT_17')!.connection!.connect(custom.previousConnection!);
      const before = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
      const warnings: unknown[] = []; block.setWarningText = (message: unknown) => { warnings.push(message); };
      block.setFieldValue(JSON.stringify(declaration.contract), 'EFFECT_CONTRACT');
      assert.equal(block.getFieldValue('EFFECT_CONTRACT'), JSON.stringify(contract));
      assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(workspace)), before);
      assert.equal(block.getInputTargetBlock('RESULT_17'), custom);
      assert.match(String(warnings[0]), /CONNECTED_CUSTOM_RESULTS:/);
      const compiled = compileWorkspace(workspace, 'routes'), adapted = dialogueFromGenerator(compiled.state, 'routes');
      assert.deepEqual(adapted.diagnostics, []);
      assert.deepEqual(adapted.ir!.nodes.find(node => node.customEffect)!.reactions!.map(route => route.code), [0, 17]);
      const saved = Blockly.serialization.workspaces.save(workspace);
      for (const state of [saved, parseLuaToBlocklyState(compiled.lua)]) {
        if ('npcImport' in state) assert.deepEqual(state.npcImport.issues, []);
        Blockly.serialization.workspaces.load(state, restored);
        const reloaded = restored.getBlocksByType('npc_custom_hook', false)[0];
        assert.deepEqual(reloaded.getResultCodes(), [0, 17]);
        assert.equal(reloaded.getInputTargetBlock('RESULT_17')!.getFieldValue('TEXT'), 'Custom preserved');
        assert.deepEqual(dialogueFromGenerator(compileWorkspace(restored, 'routes').state, 'routes'), adapted);
        restored.clear();
      }
      custom.previousConnection!.disconnect();
      block.setFieldValue(JSON.stringify(declaration.contract), 'EFFECT_CONTRACT');
      assert.equal(block.getInput('RESULT_17'), null);
      assert.equal(block.getInputTargetBlock('SUCCESS'), done);
      assert.deepEqual(block.getResultCodes(), [0, -1]);
      assert.equal(custom.workspace, workspace);
      assert.equal(custom.getParent(), null);
      assert.equal(warnings.at(-1), null);
    } finally { restored.dispose(); workspace.dispose(); }
  });

  it('edits explicit hook and sequence contracts through real Blockly without inferring old profiles', () => {
    registerAllBlocks(Blockly);
    for (const sequence of [false, true]) {
      const workspace = new Blockly.Workspace(), restored = new Blockly.Workspace();
      try {
        const declaration = effect(), contract = sequence
          ? { ...declaration.contract, results: [declaration.contract.results[0]] } : declaration.contract;
        const type = sequence ? 'npc_auto_sequence' : 'npc_custom_hook';
        const action = { type, fields: { NAME: 'editableEffect', BODY: declaration.body.join('\n'),
          SOURCE_MODE: 'declared', EFFECT_CONTRACT: JSON.stringify(contract),
          PARAMETER_BINDINGS: JSON.stringify(declaration.parameters) },
        ...(sequence ? { next: { block: { type: 'npc_say', fields: { TEXT: 'Next', MS: 0 } } } }
          : { inputs: { SUCCESS: { block: { type: 'npc_say', fields: { TEXT: 'Done', MS: 0 } } },
            FAIL: { block: { type: 'npc_say', fields: { TEXT: 'Refused', MS: 17 } } } } }) };
        Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{
          type: 'npc_greeting', fields: { TEXT: 'Root' }, inputs: { CHOICES: { block: {
            type: 'npc_choice', fields: { LABEL: 'Run' }, inputs: { ACTIONS: { block: action } },
          } } },
        }] } }, workspace);
        const before = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
        const original = compileWorkspace(workspace, 'editable'), adapted = dialogueFromGenerator(original.state, 'editable');
        assert.deepEqual(adapted.diagnostics, []);
        const owned = adapted.ir!.nodes.find(node => node.customEffect)!.customEffect!;
        assert.equal(owned.name, 'editableEffect');
        assert.equal(owned.presentation, sequence ? 'sequence' : undefined);
        const compiled = compileDialogue(adapted.ir!); assert.deepEqual(compiled.diagnostics, []);
        const script = new ScriptDefinition({ name: 'editable' });
        const nodes = new Map(adapted.ir!.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
        for (const node of adapted.ir!.nodes) {
          const target = nodes.get(node.id)!;
          if (node.customEffect) target.setHook(Hooks.customEffect(node.customEffect));
          for (const choice of node.choices) target.addChoice(choice.label, nodes.get(choice.target)!);
          for (const route of node.reactions ?? []) target.addReaction(route.code, nodes.get(route.target)!);
        }
        script.root = nodes.get(adapted.ir!.root)!;
        assert.deepEqual(dialogueFromScript(script), adapted);
        assert.deepEqual(compileDialogue(dialogueFromScript(script).ir!), compiled);
        for (const source of [original.lua, compiled.lua!]) {
          const imported = parseLuaToBlocklyState(source); assert.deepEqual(imported.npcImport.issues, []);
          Blockly.serialization.workspaces.load(imported, restored);
          const block = restored.getBlocksByType(type, false)[0];
          assert.equal(block.getFieldValue('SOURCE_MODE'), 'declared');
          assert.deepEqual(JSON.parse(String(block.getFieldValue('EFFECT_CONTRACT'))), contract);
          assert.deepEqual(JSON.parse(String(block.getFieldValue('PARAMETER_BINDINGS'))), declaration.parameters);
          const recompiled = compileWorkspace(restored, 'editable');
          assert.deepEqual(dialogueFromGenerator(recompiled.state, 'editable'), adapted);
          block.setFieldValue(JSON.stringify([{ name: 'label', value: 'Second "player"\nexecute()' }]), 'PARAMETER_BINDINGS');
          block.setFieldValue('renamedEffect', 'NAME');
          block.setFieldValue(declaration.body.join('\n') + '\n-- edited explicitly', 'BODY');
          const edited = dialogueFromGenerator(compileWorkspace(restored, 'edited').state, 'edited');
          assert.deepEqual(edited.diagnostics, []);
          const changed = edited.ir!.nodes.find(node => node.customEffect)!.customEffect!;
          assert.equal(changed.name, 'renamedEffect');
          assert.equal(changed.parameters[0].value, 'Second "player"\nexecute()');
          assert.match(changed.body.join('\n'), /-- edited explicitly$/);
          restored.clear();
        }
        const suffix = '\nlocal observed=nil\nlocal actor={message=function(_,value) observed=value end}\nassert(editableEffect(actor, "literal execute()")==0)\nassert(observed=="literal execute()")\nprint("LUAJ_CUSTOM_EDITABLE_COMPLETE")';
        const run = (source: string) => spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar', 'lua', '-'],
          { input: source + suffix, encoding: 'utf8', timeout: 15000 });
        const receipt = run(compiled.lua!);
        assert.equal(receipt.error, undefined); assert.equal(receipt.status, 0); assert.equal(receipt.stderr, '');
        assert.match(receipt.stdout, /LUAJ_CUSTOM_EDITABLE_COMPLETE/);
        const wrong = compiled.lua!.replace('return 0\nend', 'return 17\nend');
        assert.notEqual(wrong, compiled.lua);
        const rejected = run(wrong);
        assert.equal(rejected.error, undefined);
        assert.ok(rejected.status !== 0 || rejected.stderr.includes('assertion failed'));
        assert.doesNotMatch(rejected.stdout, /LUAJ_CUSTOM_EDITABLE_COMPLETE/);
        assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(workspace)), before);
        const existing = workspace.getBlocksByType(type, false)[0];
        existing.setFieldValue('legacy', 'SOURCE_MODE');
        assert.equal(dialogueFromGenerator(compileWorkspace(workspace, 'opaque').state, 'opaque').ir, null);
      } finally { restored.dispose(); workspace.dispose(); }
    }
  });

  it('requires complete bounded declaration JSON and refuses invented sequence outcomes', () => {
    const declaration = effect();
    for (const presentation of [null, false, '', 'future']) assert.equal(decodeDialogueCustomEffect({ ...declaration, presentation }).effect, null);
    assert.equal(decodeDialogueCustomEffect({ ...declaration, presentation: 'sequence' }).effect, null);
    const single: DialogueCustomEffect = { ...declaration, presentation: 'sequence',
      contract: { ...declaration.contract, results: [declaration.contract.results[0]] } };
    assert.deepEqual(decodeDialogueCustomEffect(single).diagnostics, []);
    assert.equal(decodeDialogueCustomEffect({ ...single, contract: { ...single.contract,
      results: [{ code: 0, meaning: 'not-success', classification: 'failure' }] } }).effect, null);
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{
        type: 'npc_greeting', fields: { TEXT: 'Root' }, inputs: { CHOICES: { block: {
          type: 'npc_choice', inputs: { ACTIONS: { block: { type: 'npc_auto_sequence', fields: {
            SOURCE_MODE: 'declared', NAME: 'boundedEffect', BODY: 'return 0', PARAMETER_BINDINGS: '[]',
          } } } },
        } } },
      }] } }, workspace);
      const block = workspace.getBlocksByType('npc_auto_sequence', false)[0];
      for (const text of ['', '{', 'x'.repeat(2 * 1024 * 1024 + 1)]) {
        block.setFieldValue(text, 'EFFECT_CONTRACT');
        const failed = validateAndCompileWorkspace(workspace, 'invalid');
        assert.equal(failed.lua, null); assert.equal(failed.state, null);
        assert.ok(failed.diagnostics.some(d => d.blockId === block.id && d.property === 'customEffect.contract'));
      }
      block.setFieldValue(JSON.stringify(single.contract), 'EFFECT_CONTRACT');
      for (const text of ['', 'execute()', '{}', 'null', '[{"name":"value","value":null}]']) {
        block.setFieldValue(text, 'PARAMETER_BINDINGS');
        assert.throws(() => compileWorkspace(workspace, 'invalid-params'), /INVALID_CUSTOM_DECLARATION_JSON|INVALID_DECLARED_CUSTOM_EFFECT/);
      }
      block.setFieldValue('[]', 'PARAMETER_BINDINGS');
      block.setFieldValue(JSON.stringify(declaration.contract), 'EFFECT_CONTRACT');
      assert.throws(() => compileWorkspace(workspace, 'invalid-sequence'), /INVALID_DECLARED_CUSTOM_EFFECT/);
      block.setFieldValue(JSON.stringify(single.contract), 'EFFECT_CONTRACT');
      assert.ok(compileWorkspace(workspace, 'valid-sequence').lua);
    } finally { workspace.dispose(); }
  });

  it('recovers only complete owned declarations and literal attachment bindings', () => {
    const declaration = effect(), hook = createDialogueCustomEffectHook(declaration);
    const source = hook.body.join('\n');
    const read = (body = source, name = hook.funcName, names = hook.parameterNames!, params = hook.params) =>
      readDialogueCustomEffectHook(body, name, names, params);
    assert.deepEqual(read(), declaration);
    assert.deepEqual(read(hook.body.map(chunk => '  ' + chunk).join('\n')), declaration);
    assert.deepEqual(read(CUSTOM_HOOK_MARKER + '\n' + source), declaration);
    assert.equal(read('return 0'), null);
    assert.equal(read(CUSTOM_HOOK_MARKER + '\nreturn 0'), null);
    for (const body of ['injected()\n' + source, source + '\ninjected()', CUSTOM_HOOK_MARKER + '\n' + CUSTOM_HOOK_MARKER + '\n' + source]) {
      assert.throws(() => read(body), /ALTERED_DECLARED_CUSTOM_EFFECT_BODY/);
    }
    assert.throws(() => read(source, 'renamed'), /ALTERED_DECLARED_CUSTOM_EFFECT_SIGNATURE/);
    assert.throws(() => read(source, hook.funcName, ['changed']), /ALTERED_DECLARED_CUSTOM_EFFECT_SIGNATURE/);
    for (const params of [[], ['execute()'], ['nil'], ['0.5']]) {
      assert.throws(() => read(source, hook.funcName, hook.parameterNames!, params), /INVALID_DECLARED_CUSTOM_EFFECT_(BINDINGS|METADATA)/);
    }
    const metadata = JSON.parse(hook.body[1].slice(DIALOGUE_CUSTOM_EFFECT_MARKER.length));
    assert.deepEqual(metadata.parameters, [{ name: 'label' }]);
    assert.equal(JSON.stringify(metadata).includes('Welcome'), false);
    const withMetadata = (data: unknown) => [hook.body[0], DIALOGUE_CUSTOM_EFFECT_MARKER + JSON.stringify(data), ...hook.body.slice(2)].join('\n');
    for (const data of [null, [], {}, { ...metadata, extra: 1 }, { ...metadata, contract: null },
      { ...metadata, parameters: null }, { ...metadata, parameters: Array(17).fill({ name: 'x' }) },
      ...[null, [], { name: false }, { name: 'label', value: 1 }].map(entry => ({ ...metadata, parameters: [entry] }))]) {
      assert.throws(() => read(withMetadata(data)), /INVALID_DECLARED_CUSTOM_EFFECT_(BINDINGS|METADATA)/);
    }
    assert.throws(() => read([hook.body[0], DIALOGUE_CUSTOM_EFFECT_MARKER + '{', ...hook.body.slice(2)].join('\n')), /INVALID_DECLARED_CUSTOM_EFFECT_METADATA/);
    assert.throws(() => read(DIALOGUE_CUSTOM_EFFECT_MARKER.trimEnd()), /INVALID_DECLARED_CUSTOM_EFFECT_METADATA/);
    const second = { ...declaration, parameters: [{ name: 'label', value: 'Second player' }] };
    const secondHook = createDialogueCustomEffectHook(second);
    assert.deepEqual(secondHook.body, hook.body);
    assert.deepEqual(read(source, hook.funcName, hook.parameterNames!, secondHook.params), second);
    const empty = { ...declaration, parameters: [], body: ['return 0'] };
    const emptyHook = createDialogueCustomEffectHook(empty);
    assert.deepEqual(readDialogueCustomEffectHook(emptyHook.body.join('\n'), emptyHook.funcName, [], []), empty);
    const boundary: DialogueCustomEffect = { ...declaration, parameters: [
      { name: 'low', value: -Number.MAX_SAFE_INTEGER }, { name: 'high', value: Number.MAX_SAFE_INTEGER },
      { name: 'yes', value: true }, { name: 'no', value: false }, { name: 'text', value: 'quoted "value"\nnext' }] };
    const boundaryHook = createDialogueCustomEffectHook(boundary);
    assert.deepEqual(readDialogueCustomEffectHook(boundaryHook.body.join('\n'), boundaryHook.funcName, boundaryHook.parameterNames!, boundaryHook.params), boundary);
    const multiline = { ...declaration, body: ['local text = [=[\n  preserved indentation\n]=]', 'return 0'] };
    const multilineHook = createDialogueCustomEffectHook(multiline), indented = multilineHook.body.map(chunk => '  ' + chunk).join('\n');
    assert.deepEqual(readDialogueCustomEffectHook(indented, multilineHook.funcName, multilineHook.parameterNames!, multilineHook.params), multiline);
    assert.throws(() => readDialogueCustomEffectHook(indented.replace('  preserved indentation', 'preserved indentation'), multilineHook.funcName, multilineHook.parameterNames!, multilineHook.params), /ALTERED_DECLARED_CUSTOM_EFFECT_BODY/);
  });

  it('requires complete declarations and typed literal bindings rather than inferring Lua semantics', () => {
    const data = effect(); const snapshot = JSON.stringify(data);
    assert.deepEqual(decodeDialogueCustomEffect(data), { effect: data, diagnostics: [] });
    assert.deepEqual(decodeDialogueInput(input()).ir, input());
    const hook = Hooks.customEffect(data);
    assert.deepEqual(hook.customEffect, data);
    assert.deepEqual(hook.parameterNames, ['label']);
    assert.deepEqual(hook.params, ['"Welcome \\"traveler\\"\\010100%"']);
    assert.equal(hook.opaque, true);
    assert.deepEqual(hook, createDialogueCustomEffectHook(data));
    assert.equal(JSON.stringify(data), snapshot);
    assert.equal(Object.isFrozen(DIALOGUE_CUSTOM_EFFECT_LIMITS), true);
  });

  it('lowers declared visual/API effects through one deterministic source-mapped compiler', () => {
    const generator = createGenerator(); const declaration = effect();
    generator.state.rootVar = generator.processActionBlock({ type: 'npc_custom_hook',
      data: JSON.stringify({ customEffect: declaration }),
      getFieldValue: (key: string) => key === 'NAME' ? declaration.name : key === 'BODY' ? declaration.body.join('\n') : undefined,
      getInputTargetBlock: () => null, getNextBlock: () => null }, null);
    const visual = dialogueFromGenerator(generator.state, 'custom-effect');
    assert.deepEqual(visual.diagnostics, []);
    assert.deepEqual(visual.ir!.nodes.find(node => node.customEffect)!.customEffect, declaration);
    const script = new ScriptDefinition({ name: 'custom-effect' });
    const nodes = new Map(visual.ir!.nodes.map(node => [node.id, new DialogNode(node.id, node.text, node.duration)]));
    for (const node of visual.ir!.nodes) {
      const api = nodes.get(node.id)!;
      if (node.customEffect) api.setHook(Hooks.customEffect(node.customEffect));
      for (const reaction of node.reactions ?? []) api.addReaction(reaction.code, nodes.get(reaction.target)!);
    }
    script.root = nodes.get(visual.ir!.root)!;
    assert.deepEqual(dialogueFromScript(script), visual);
    const compiled = compileDialogue(visual.ir!);
    assert.notEqual(compiled.lua, null);
    assert.deepEqual(compileDialogue(dialogueFromScript(script).ir!), compiled);
    assert.deepEqual(compileDialogue({ ...visual.ir!, nodes: [...visual.ir!.nodes].reverse() }), compiled);
    assert.ok(compiled.sourceMap.some(span => span.property === 'customEffect'));
    assert.ok(compiled.sourceMap.some(span => span.property.startsWith('customEffect.body.')));
    const first = compiled.sourceMap.find(span => span.property === 'customEffect.body.0')!;
    assert.equal(compiled.lua!.split('\n')[first.start.line - 1].trim(), declaration.body[0]);
  });

  it('preserves explicit declarations through real Blockly JSON and owned Lua imports without inferring raw effects', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      const declaration = effect();
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [
        { type: 'npc_greeting', fields: { TEXT: 'Root', PROJECT_ID: 'custom_effect', MODULE_ID: 'main' }, inputs: {
          CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Notify' }, inputs: {
            ACTIONS: { block: { type: 'npc_custom_hook', data: JSON.stringify({ customEffect: declaration }),
              fields: { NAME: declaration.name, BODY: declaration.body.join('\n') } } } } } } } },
      ] } }, workspace);
      const first = compileWorkspace(workspace, 'real-declaration');
      const original = dialogueFromGenerator(first.state, 'real-declaration');
      assert.deepEqual(original.diagnostics, []);
      const saved = Blockly.serialization.workspaces.save(workspace);
      workspace.clear(); Blockly.serialization.workspaces.load(saved, workspace);
      assert.deepEqual(dialogueFromGenerator(compileWorkspace(workspace, 'real-declaration').state, 'real-declaration'), original);
      const block = workspace.getAllBlocks(false).find(block => block.type === 'npc_custom_hook')!;
      block.setFieldValue('return 0', 'BODY');
      assert.throws(() => compileWorkspace(workspace, 'changed'), /INVALID_DECLARED_CUSTOM_EFFECT_SOURCE/);
      workspace.clear(); Blockly.serialization.workspaces.load(parseLuaToBlocklyState(first.lua), workspace);
      const imported = compileWorkspace(workspace, 'real-declaration');
      assert.equal(imported.state.nodes.some(node => node.customEffect), true);
      assert.deepEqual(dialogueFromGenerator(imported.state, 'real-declaration'), original);
      assert.match(imported.lua, /dialogObject:message\(label\)/);
    } finally { workspace.dispose(); }
  });

  it('keeps authored function identity, checks collisions before emitting and isolates attachment literals', () => {
    const declaration = effect();
    const second = { ...declaration, parameters: [{ name: 'label', value: 'Second player' }] };
    const ir: DialogueIR = { version: 1, name: 'shared', root: 'menu', nodes: [
      { id: 'menu', kind: 'text', text: 'Menu', duration: 0, choices: [
        { label: 'First', target: 'a' }, { label: 'Second', target: 'b' }] },
      { id: 'a', kind: 'text', text: 'First', duration: 0, choices: [], customEffect: declaration,
        reactions: [0, -1].map(code => ({ code, target: 'done' })) },
      { id: 'b', kind: 'text', text: 'Second', duration: 0, choices: [], customEffect: second,
        reactions: [0, -1].map(code => ({ code, target: 'done' })) },
      { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
    ] };
    const compiled = compileDialogue(ir);
    assert.deepEqual(compiled.diagnostics, []);
    assert.equal([...compiled.lua!.matchAll(/function notify\(/g)].length, 1);
    assert.match(compiled.lua!, /\{"Second player"\}/);
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(parseLuaToBlocklyState(compiled.lua!), workspace);
      const imported = dialogueFromGenerator(compileWorkspace(workspace, 'shared').state, 'shared');
      assert.deepEqual(imported.diagnostics, []);
      assert.deepEqual(imported.ir!.nodes.filter(node => node.customEffect).map(node => node.customEffect)
        .sort((a, b) => String(a!.parameters[0].value).localeCompare(String(b!.parameters[0].value))),
      [declaration, second].sort((a, b) => String(a.parameters[0].value).localeCompare(String(b.parameters[0].value))));
    } finally { workspace.dispose(); }
    const changed = { ...ir, nodes: ir.nodes.map(node => node.id === 'b' ? {
      ...node, customEffect: { ...second, body: ['return -1'] } } : node) };
    const rejected = compileDialogue(changed);
    assert.equal(rejected.lua, null);
    assert.ok(rejected.diagnostics.some(d => d.code === 'CONFLICTING_HOOK_DEFINITION' && d.nodeId === 'b'));
    for (const kind of ['action', 'condition'] as const) {
      const custom = { ...declaration, name: kind === 'action' ? Hooks.hire().funcName : 'condition_entry_1' };
      const candidate: DialogueIR = { ...ir, nodes: ir.nodes.map(node => node.id === 'a' ? { ...node, customEffect: custom }
        : node.id === 'b' ? { id: node.id, kind: node.kind, text: node.text, duration: node.duration, choices: [],
          ...(kind === 'action' ? { action: { kind: 'hire' as const }, reactions: [0, -2, -3].map(code => ({ code, target: 'done' })) }
            : { condition: { kind: 'constant' as const, value: true }, reactions: [0, -1].map(code => ({ code, target: 'done' })) }) } : node) };
      assert.ok(compileDialogue(candidate).diagnostics.some(d => d.code === 'CONFLICTING_HOOK_DEFINITION'), JSON.stringify(compileDialogue(candidate)));
    }
    const original = input();
    const conflict: DialogueIR = { ...original, nodes: [{ ...original.nodes[0], condition: { kind: 'constant', value: true } }, original.nodes[1]] };
    assert.ok(compileDialogue(conflict).diagnostics.some(d => d.code === 'CONFLICTING_ENTRY_SEMANTICS'));
    const missing = { ...original, nodes: [{ ...original.nodes[0], reactions: undefined }, original.nodes[1]] };
    assert.ok(compileDialogue(missing).diagnostics.some(d => d.code === 'INCOMPLETE_CUSTOM_RESULTS'));
    const hook = Hooks.customEffect(effect()); hook.funcName = 'renamed';
    const script = new ScriptDefinition({ name: 'renamed' });
    script.root = new DialogNode('root', 'Action').setHook(hook);
    assert.equal(dialogueFromScript(script).ir, null);
  });

  it('refuses undeclared source and incomplete, conflicting or invented result contracts', () => {
    const script = new ScriptDefinition({ name: 'undeclared' });
    script.root = new DialogNode('root', 'Action').setHook(Hooks.custom('raw', ['return 0']));
    script.root.addReaction(0, new DialogNode('done', 'Done'));
    assert.equal(dialogueFromScript(script).ir, null);
    for (const codes of [[0], [0, -1, 17]]) {
      const original = input(); const data = { ...original, nodes: [
        { ...original.nodes[0], reactions: codes.map(code => ({ code, target: 'done' })) }, original.nodes[1]] };
      assert.ok(compileDialogue(data).diagnostics.some(d => d.code === 'INCOMPLETE_CUSTOM_RESULTS'));
    }
    const original = input(); const data: DialogueIR = { ...original, nodes: [
      { ...original.nodes[0], action: { kind: 'hire' } }, original.nodes[1]] };
    assert.ok(compileDialogue(data).diagnostics.some(d => d.code === 'CONFLICTING_ENTRY_SEMANTICS'));
    const tampered = Hooks.customEffect(effect()); tampered.body.push('injected()');
    script.root = new DialogNode('root', 'Action').setHook(tampered);
    script.root.addReaction(0, new DialogNode('done', 'Done')).addReaction(-1, new DialogNode('refused', 'Refused'));
    assert.equal(dialogueFromScript(script).ir, null);
  });

  it('bounds every source/declaration collection and reports precise malformed-property diagnostics', () => {
    const reject = (data: unknown, code: string, property: string) => {
      const decoded = decodeDialogueCustomEffect(data);
      assert.equal(decoded.effect, null);
      assert.ok(decoded.diagnostics.some(d => d.code === code && d.property === property), JSON.stringify(decoded.diagnostics));
    };
    for (const data of [null, [], 0]) reject(data, 'EXPECTED_OBJECT', '');
    reject({ ...effect(), extra: 1 }, 'UNSUPPORTED_PROPERTY', 'extra');
    reject({ ...effect(), name: false }, 'EXPECTED_STRING', 'name');
    reject({ ...effect(), name: 'x'.repeat(129) }, 'CUSTOM_EFFECT_LIMIT', 'name');
    for (const name of ['', 'create', 'pcall', 'end', 'a()']) reject({ ...effect(), name }, 'INVALID_CUSTOM_EFFECT', 'name');
    for (const body of [null, [], new Array(513).fill('return 0')]) reject({ ...effect(), body }, body === null ? 'EXPECTED_ARRAY' : 'CUSTOM_EFFECT_LIMIT', 'body');
    reject({ ...effect(), body: [17] }, 'EXPECTED_STRING', 'body.0');
    reject({ ...effect(), body: ['   '] }, 'INVALID_CUSTOM_EFFECT', 'body');
    reject({ ...effect(), body: ['x'.repeat(65537)] }, 'CUSTOM_EFFECT_LIMIT', 'body.0');
    reject({ ...effect(), body: ['x'.repeat(32768), 'x'.repeat(32768)] }, 'CUSTOM_EFFECT_LIMIT', 'body');
    reject({ ...effect(), parameters: null }, 'EXPECTED_ARRAY', 'parameters');
    reject({ ...effect(), parameters: new Array(17).fill({ name: 'x', value: 1 }) }, 'CUSTOM_EFFECT_LIMIT', 'parameters');
    for (const entry of [null, 0, []]) reject({ ...effect(), parameters: [entry] }, 'EXPECTED_OBJECT', 'parameters.0');
    reject({ ...effect(), parameters: [{ name: 'x', value: 1, expression: 'os.exit()' }] }, 'UNSUPPORTED_PROPERTY', 'parameters.0.expression');
    reject({ ...effect(), parameters: [{ name: 'end', value: 1 }] }, 'INVALID_CUSTOM_PARAMETER', 'parameters.0.name');
    reject({ ...effect(), parameters: [{ name: 'dialogObject', value: 1 }] }, 'INVALID_CUSTOM_EFFECT', 'name');
    reject({ ...effect(), parameters: [{ name: 3, value: 1 }] }, 'EXPECTED_STRING', 'parameters.0.name');
    reject({ ...effect(), parameters: [{ name: 'x', value: 'x'.repeat(65537) }] }, 'CUSTOM_EFFECT_LIMIT', 'parameters.0.value');
    for (const value of [null, {}, [], NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      reject({ ...effect(), parameters: [{ name: 'x', value }] }, 'INVALID_CUSTOM_PARAMETER', 'parameters.0.value');
    }
    reject({ ...effect(), parameters: [{ name: 'x', value: 1 }, { name: 'x', value: 2 }] }, 'DUPLICATE_CUSTOM_DECLARATION', 'parameters');
    for (const contract of [null, 0, []]) reject({ ...effect(), contract }, 'EXPECTED_OBJECT', 'contract');
    reject({ ...effect(), contract: { ...effect().contract, transaction: true } }, 'UNSUPPORTED_PROPERTY', 'contract.transaction');
    const contractPatch = (patch: object) => ({ ...effect(), contract: { ...effect().contract, ...patch } });
    for (const [key, limit] of [['effects', 32], ['capabilities', 64], ['results', 64]] as const) {
      reject(contractPatch({ [key]: null }), 'EXPECTED_ARRAY', 'contract.' + key);
      for (const entries of [[], new Array(limit + 1).fill({})]) reject(contractPatch({ [key]: entries }), 'CUSTOM_EFFECT_LIMIT', 'contract.' + key);
    }
    reject(contractPatch({ effects: [null] }), 'EXPECTED_OBJECT', 'contract.effects.0');
    reject(contractPatch({ effects: [{ ...effect().contract.effects[0], extra: true }] }), 'UNSUPPORTED_PROPERTY', 'contract.effects.0.extra');
    for (const field of ['resource', 'scope', 'access']) for (const value of [17, 'unknown']) {
      reject(contractPatch({ effects: [{ ...effect().contract.effects[0], [field]: value }] }), 'INVALID_CUSTOM_EFFECT', 'contract.effects.0.' + field);
    }
    reject(contractPatch({ effects: [effect().contract.effects[0], effect().contract.effects[0]] }), 'DUPLICATE_CUSTOM_DECLARATION', 'contract.effects');
    for (const value of [17, '', 'Custom.X', 'native()']) reject(contractPatch({ capabilities: [value] }), 'INVALID_CUSTOM_EFFECT', 'contract.capabilities.0');
    reject(contractPatch({ capabilities: ['x'.repeat(129)] }), 'CUSTOM_EFFECT_LIMIT', 'contract.capabilities.0');
    reject(contractPatch({ capabilities: ['native.x', 'native.x'] }), 'DUPLICATE_CUSTOM_DECLARATION', 'contract.capabilities');
    reject(contractPatch({ results: [null] }), 'EXPECTED_OBJECT', 'contract.results.0');
    reject(contractPatch({ results: [{ ...effect().contract.results[0], extra: true }] }), 'UNSUPPORTED_PROPERTY', 'contract.results.0.extra');
    for (const code of [null, '0', NaN, Infinity, 0.5, -2147483649, 2147483648]) {
      reject(contractPatch({ results: [{ ...effect().contract.results[0], code }] }), 'INVALID_CUSTOM_RESULT', 'contract.results.0.code');
    }
    for (const meaning of [0, '', '  ']) reject(contractPatch({ results: [{ ...effect().contract.results[0], meaning }] }), 'INVALID_CUSTOM_RESULT', 'contract.results.0.meaning');
    for (const classification of [true, 'unknown']) reject(contractPatch({ results: [{ ...effect().contract.results[0], classification }] }), 'INVALID_CUSTOM_EFFECT', 'contract.results.0.classification');
    reject(contractPatch({ results: [effect().contract.results[0], effect().contract.results[0]] }), 'DUPLICATE_CUSTOM_DECLARATION', 'contract.results');
    for (const completion of [null, 'saved']) reject(contractPatch({ completion }), 'INVALID_CUSTOM_EFFECT', 'contract.completion');
    for (const retry of [null, 'idempotent']) reject(contractPatch({ retry }), 'INVALID_CUSTOM_EFFECT', 'contract.retry');
    const invalid = { ...effect(), name: '' };
    assert.throws(() => createDialogueCustomEffectHook(invalid), /INVALID_DECLARED_CUSTOM_EFFECT/);
    const data = input();
    const badInput = { ...data, nodes: [{ ...data.nodes[0], customEffect: null }, data.nodes[1]] };
    assert.equal(decodeDialogueInput(badInput).ir, null);
    assert.ok(decodeDialogueInput(badInput).diagnostics.some(d => d.property === 'customEffect'));
    const invalidTyped = input();
    Reflect.set(invalidTyped.nodes[0], 'customEffect', null);
    assert.ok(compileDialogue(invalidTyped).diagnostics.some(d => d.property === 'customEffect' && d.code === 'EXPECTED_OBJECT'));
    assert.ok(compileDialogue({ ...data, nodes: [{ ...data.nodes[0], customEffect: invalid }, data.nodes[1]] }).diagnostics.some(d => d.property === 'customEffect.name'));
  });

  it('retains boundary literals and complete declared effects without treating declarations as host capability proofs', () => {
    const declaration: DialogueCustomEffect = { ...effect(), parameters: [
      { name: 'n', value: -Number.MAX_SAFE_INTEGER }, { name: 'p', value: Number.MAX_SAFE_INTEGER },
      { name: 'enabled', value: true }, { name: 'disabled', value: false }, { name: 'text', value: 'os.exit()' }],
      contract: { ...effect().contract, completion: 'request-only',
        effects: [{ resource: 'custom', scope: 'dialog', access: 'read' }, { resource: 'credits', scope: 'player', access: 'write' },
          { resource: 'inventory', scope: 'player', access: 'read' }, { resource: 'persistence', scope: 'npc', access: 'write' },
          { resource: 'world', scope: 'world', access: 'write' }],
        results: [{ code: -2147483648, meaning: 'refused', classification: 'failure' },
          { code: 2147483647, meaning: 'queued', classification: 'pending' }] } };
    assert.deepEqual(decodeDialogueCustomEffect(declaration).effect, declaration);
    assert.deepEqual(createDialogueCustomEffectHook(declaration).params,
      ['-9007199254740991', '9007199254740991', 'true', 'false', '"os.exit()"']);
    assert.deepEqual(decodeDialogueCustomEffect({ ...effect(), parameters: [] }).diagnostics, []);
    assert.deepEqual(decodeDialogueCustomEffect({ ...effect(), body: ['x'.repeat(65536)] }).diagnostics, []);
    assert.deepEqual(decodeDialogueCustomEffect({ ...effect(), body: new Array(512).fill('--') }).diagnostics, []);
    const original = effect();
    const copy = createDialogueCustomEffectHook(original).customEffect!;
    assert.notEqual(copy, original);
    assert.notEqual(copy.body, original.body);
    assert.notEqual(copy.parameters, original.parameters);
    assert.notEqual(copy.contract, original.contract);
    assert.notEqual(copy.contract.effects, original.contract.effects);
    assert.notEqual(copy.contract.results, original.contract.results);
    assert.deepEqual(copy, original);
  });

  it('rejects visual source drift, conflicting declarations and stale bindings while leaving raw hooks opaque', () => {
    const generate = (metadata: object, fields: Record<string, string> = {}) => {
      const generator = createGenerator(); const declaration = effect();
      generator.state.rootVar = generator.processActionBlock({ type: 'npc_custom_hook', data: JSON.stringify(metadata),
        getFieldValue: (key: string) => fields[key] ?? (key === 'NAME' ? declaration.name : key === 'BODY' ? declaration.body.join('\n') : undefined),
        getInputTargetBlock: () => null, getNextBlock: () => null }, null);
      return generator;
    };
    const declared = createDialogueCustomEffectHook(effect());
    const matching = { customEffect: effect(), hookArguments: declared.params, parameterNames: declared.parameterNames };
    assert.equal(dialogueFromGenerator(generate(matching).state, 'matched').ir?.name, 'matched');
    for (const metadata of [{ ...matching, hookArguments: ['999'] }, { ...matching, parameterNames: ['wrong'] }]) {
      assert.throws(() => generate(metadata), /INVALID_DECLARED_CUSTOM_EFFECT_SOURCE/);
    }
    for (const fields of [{ NAME: 'changed' }, { BODY: 'return 0' }]) assert.throws(() => generate(matching, fields), /INVALID_DECLARED_CUSTOM_EFFECT_SOURCE/);
    assert.throws(() => generate({ customEffect: { ...effect(), contract: { ...effect().contract, results: [effect().contract.results[0]] } } }), /INCOMPLETE_CUSTOM_RESULTS/);
    assert.throws(() => generate({ customEffect: { ...effect(), contract: { ...effect().contract, results: [
      ...effect().contract.results, { code: 17, meaning: 'another', classification: 'success' }] } } }), /INCOMPLETE_CUSTOM_RESULTS/);
    assert.equal(dialogueFromGenerator(generate({}).state, 'raw').ir, null);
    const generator = generate(matching);
    const node = generator.state.nodes.find(node => node.customEffect)!;
    const definition = generator.state.hooks.get(node.hook);
    definition.customEffect = effect();
    assert.deepEqual(dialogueFromGenerator(generator.state, 'declared').diagnostics, []);
    definition.customEffect = { ...effect(), name: 'different' };
    assert.ok(dialogueFromGenerator(generator.state, 'drift').diagnostics.some(d => d.property === 'hook.customEffect'));
    definition.customEffect = { ...effect(), name: '' };
    assert.equal(dialogueFromGenerator(generator.state, 'invalid-definition').ir, null);
    definition.customEffect = effect(); node.customEffect = { ...effect(), name: '' };
    assert.equal(dialogueFromGenerator(generator.state, 'invalid-attachment').ir, null);
    node.customEffect = effect(); node.hookArguments = ['999'];
    assert.equal(dialogueFromGenerator(generator.state, 'invalid-binding').ir, null);
    node.hookArguments = declared.params;
    delete node.customEffect;
    assert.deepEqual(dialogueFromGenerator(generator.state, 'definition-only').diagnostics, []);
    node.customEffect = effect(); node.hook = null;
    assert.ok(dialogueFromGenerator(generator.state, 'missing-function').diagnostics.some(d => d.property === 'customEffect'));
    const script = new ScriptDefinition({ name: 'invalid' });
    const hook = Hooks.customEffect(effect()); hook.customEffect = { ...effect(), name: '' };
    script.root = new DialogNode('root', 'Action').setHook(hook);
    assert.equal(dialogueFromScript(script).ir, null);
    const falsy = Hooks.customEffect(effect());
    Reflect.set(falsy, 'condition', false);
    script.root = new DialogNode('root', 'Action').setHook(falsy);
    assert.equal(dialogueFromScript(script).ir, null, 'malformed falsy semantics must not be erased');
    node.hook = declared.funcName; node.hookArguments = declared.params;
    node.condition = null;
    assert.equal(dialogueFromGenerator(generator.state, 'falsy-condition').ir, null);
  });

  it('checks strict public custom declarations without any-cast or skipLibCheck escapes', function () {
    this.timeout(30000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-custom-types-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    try {
      const path = join(scratch, 'custom.mts');
      writeFileSync(path, `import {Hooks, type DialogueCustomEffect} from ${JSON.stringify(join(root, 'src/index.js'))};
        const declaration: DialogueCustomEffect = ${JSON.stringify(effect())};
        Hooks.customEffect(declaration);
        // @ts-expect-error no implicit idempotency
        const retry: DialogueCustomEffect['contract']['retry'] = 'always';
        // @ts-expect-error raw expressions cannot replace named literal parameters
        const params: DialogueCustomEffect['parameters'] = ['price'];
        // @ts-expect-error completion cannot assert atomic save
        const receipt: DialogueCustomEffect['contract']['completion'] = 'saved';
        // @ts-expect-error semantic declaration is required
        Hooks.customEffect({name:'hook',body:['return 0']});
      `);
      const result = spawnSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict',
        '--skipLibCheck', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', path],
        { env: { ...process.env, NODE_V8_COVERAGE: '' }, encoding: 'utf8', timeout: 20000 });
      assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });

  it('runs declared source on native graph/player bindings and rejects intentionally false result and amount contracts', function () {
    this.timeout(60000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-custom-native-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/luaj-jme-3.0.jar:/srv/StarMade/lib/luaj-jse-3.0.jar:/srv/StarMade/lib/hsqldb.jar:/srv/StarMade/lib/junit-4.10.jar';
    try {
      const sources = ['test/contracts/java/NativeHookFixture.java', 'test/runtime/java/NativeEconomyFixture.java',
        'test/runtime/java/NativePlayerSaveFixture.java', 'test/runtime/java/GeneratedLuaTextFixture.java'];
      const compiled = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        ...sources.map(source => join(root, source))], { encoding: 'utf8', timeout: 20000 });
      assert.equal(compiled.error, undefined); assert.equal(compiled.status, 0, compiled.stderr);
      const declaration: DialogueCustomEffect = { name: 'charge', parameters: [
        { name: 'delta', value: -17 }, { name: 'tag', value: 'a "quote"\n100%' }, { name: 'enabled', value: true }],
        body: ['assert(type(charge) == "function", "authored function name lost")',
          'assert(tag == "a \\"quote\\"\\010100%" and enabled == true)',
          'local player = dialogObject:getEntity()', 'if player:getCredits() < -delta then return -1 end',
          'player:setCredits(player:getCredits() + delta)', 'return 0'],
        contract: { ...effect().contract, effects: [{ resource: 'credits', scope: 'player', access: 'write' }] } };
      const original = compileDialogue(input(declaration)).lua!;
      const assertions = `
native:getEntity():setCredits(200)
nativeOther:getEntity():setCredits(900)
local bindings=luajava.newInstance("javax.script.SimpleBindings")
for name,value in pairs(_G) do if type(value)=="function" then bindings:put(name,value) end end
local graph=create(native,bindings)
local Transition=luajava.bindClass("org.schema.schine.ai.stateMachines.Transition")
local action=graph:getFromState():getStateData():getOutput(Transition.NEXT,0):getStateData():getOutput(Transition.NEXT,0)
assert(action:getMessage()[1]=="Action")
local fixture=luajava.bindClass("GeneratedLuaTextFixture")
fixture:enterAndAssert(action,native,0)
assert(native:getEntity():getCredits()==183,"wrong declared amount")
assert(nativeOther:getEntity():getCredits()==900,"other player changed")
native:getEntity():setCredits(16)
fixture:enterAndAssert(action,native,-1)
assert(native:getEntity():getCredits()==16,"overdraft changed balance")
return "ECONOMY_ASSERTIONS_COMPLETE"
`;
      const cases = [
        { source: original, status: 0, diagnostic: null },
        { source: original.replace('  return 0\nend', '  return 17\nend'), status: 1, diagnostic: /HOOK_RESULT_UNMAPPED:charge/ },
        { source: original.replace('  return 0\nend', '  return "0"\nend'), status: 1, diagnostic: /HOOK_RESULT_UNMAPPED:charge/ },
        { source: original.replace('  return 0\nend', '  error("custom refusal")\nend'), status: 1, diagnostic: /HOOK_EXECUTION_FAILED:charge/ },
        { source: original.replace('{-17,', '{17,'), status: 1, diagnostic: /wrong declared amount/ },
      ];
      for (const { source, status, diagnostic } of cases) {
        if (status !== 0) assert.notEqual(source, original);
        const path = join(scratch, 'custom.lua'); writeFileSync(path, source + assertions);
        const result = spawnSync('java', ['-ea', '-cp', scratch + ':' + installed, 'NativeEconomyFixture', path],
          { cwd: scratch, encoding: 'utf8', timeout: 15000 });
        assert.equal(result.error, undefined); assert.equal(result.status, status, result.stderr);
        assert.equal(result.stdout.includes('NATIVE_ECONOMY_FIXTURE_COMPLETE'), status === 0);
        if (diagnostic) assert.match(result.stderr, diagnostic);
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
