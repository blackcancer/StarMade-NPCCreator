import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';

import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


const say = (TEXT: string) => ({ type: 'npc_say', fields: { TEXT, MS: 0 } });
const choice = (LABEL: string, action: object) => ({ type: 'npc_choice', fields: { LABEL }, inputs: { ACTIONS: { block: action } } });
const write = (KEY: string, next: object) => ({ type: 'npc_memory_increment', fields: { KEY, AMOUNT: 1 }, next: { block: next } });
const node = (name: string) => `local ${name} = luajava.newInstance(TextEntry, "${name}", 0)`;
const parse = (body: string) => parseLuaToBlocklyState(`function effect(dialogObject)\n_memIncrement(player, "key", 1)\nreturn 0\nend\nfunction create(dialogObject, bindings)\n${body}\nend`);
const actionOf = (state: any) => state.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;

function compile(action: object) {
  registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
    TEXT: 'Root', MS: 0, PROJECT_ID: 'menus', MODULE_ID: 'main',
  }, inputs: { CHOICES: { block: choice('Open', action) } } }] } }, workspace);
  return workspace;
}

describe('Menu and terminal import fidelity', () => {
  it('keeps plain speech behind an explicit Continue across repeated Blockly reloads', () => {
    const workspace = compile({ ...say('Read before writing'), next: { block: write('after_read', say('Done')) } });
    try {
      for (let pass = 0; pass < 3; pass++) {
        const source = generateWorkspaceLua(workspace, 'speech');
        const speech = generationContext.state.nodes.find(node => node.text === 'Read before writing')!;
        assert.equal(speech.hook, null);
        assert.equal(speech.reactions.length, 0);
        assert.equal(speech.choices.length, 1);
        assert.equal(speech.choices[0].label, 'Continue');
        assert.match(source, /NPCC_MENU_V1 npc_say/);
        const parsed = parseLuaToBlocklyState(source);
        const restored = actionOf(parsed);
        assert.equal(restored.type, 'npc_say');
        assert.deepEqual(restored.fields, { TEXT: 'Read before writing', MS: 0 });
        assert.equal(restored.next.block.type, 'npc_memory_increment');
        assert.equal(restored.next.block.next.block.fields.TEXT, 'Done');
        workspace.clear(); Blockly.serialization.workspaces.load(parsed, workspace);
      }
      workspace.getBlocksByType('npc_say', false).find(block => block.getFieldValue('TEXT') === 'Read before writing')!.setEnabled(false);
      const disabled = actionOf(parseLuaToBlocklyState(generateWorkspaceLua(workspace, 'disabled speech')));
      assert.equal(disabled.type, 'npc_say');
      assert.equal(disabled.enabled, false);
      assert.equal(disabled.next.block.fields.KEY, 'after_read');
    } finally { workspace.dispose(); }
  });

  it('rejects malformed explicit speech continuations instead of dropping choices', () => {
    const base = node('root') + '\nfactory:setRootEntry(root)\n-- NPCC_MENU_V1 npc_say\n' + node('speech') + '\n' + node('done') + '\nroot:add(speech, "Read")';
    for (const suffix of ['', '\nspeech:add(done, "Wrong")', '\nspeech:add(done, "Continue")\nspeech:add(root, "Extra")', '\n-- [DISABLED] speech:add(done, "Continue")']) {
      assert.throws(() => parse(base + suffix), /INVALID_IMPORTED_SAY_CONTINUATION/);
    }
  });
  it('retains terminal text, zero durations, comments and disabled metadata through real Blockly loading', () => {
    const workspace = compile(say('Goodbye 100%'));
    try {
      const terminal = workspace.getBlocksByType('npc_say', false)[0];
      terminal.setCommentText('Authored terminal note');
      workspace.getBlocksByType('npc_greeting', false)[0].setCommentText('Dialog nodes\nRoot entry\n"quoted"');
      assert.equal(terminal.getFieldValue('MS'), 0);
      const parsed = parseLuaToBlocklyState(generateWorkspaceLua(workspace, 'terminal'));
      const restored = parsed.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
      assert.equal(restored.type, 'npc_say');
      assert.deepEqual(restored.fields, { TEXT: 'Goodbye 100%', MS: 0 });
      workspace.clear(); Blockly.serialization.workspaces.load(parsed, workspace);
      const loaded = workspace.getBlocksByType('npc_say', false)[0];
      assert.equal(workspace.getBlocksByType('npc_greeting', false)[0].getCommentText(), 'Dialog nodes\nRoot entry\n"quoted"');
      assert.equal(loaded.getCommentText(), 'Authored terminal note');
      assert.equal(loaded.getFieldValue('MS'), 0);
      loaded.setEnabled(false);
      const disabled = parseLuaToBlocklyState(generateWorkspaceLua(workspace, 'disabled'));
      assert.equal(disabled.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.enabled, false);
    } finally { workspace.dispose(); }
  });

  it('retains quest offer menu ancestry on accepted/refused paths and leaves status paths outside it', () => {
    const menu = (TEXT: string) => ({ type: 'npc_say_menu', fields: { TEXT }, inputs: {
      CHOICES: { block: { type: 'npc_goback', fields: { LABEL: 'Back' } } },
    } });
    for (const type of ['npc_quest_offer', 'npc_quest_offer_advanced']) {
      const workspace = compile({ type, fields: { QUEST_ID: 'delivery', OFFER_TEXT: 'Offer' }, inputs: {
        ACCEPTED: { block: write('accepted', menu('Accepted')) }, REFUSED: { block: menu('Refused') },
        ...(type === 'npc_quest_offer_advanced' ? { ALREADY_ACTIVE: { block: menu('Active') }, ALREADY_COMPLETE: { block: menu('Complete') } } : {}),
      } });
      try {
        for (const roundtrip of [false, true]) {
          const source = generateWorkspaceLua(workspace, 'offers');
          const offer = generationContext.state.nodes.find(n => n.text === 'Offer');
          for (const text of ['Accepted', 'Refused']) assert.equal(generationContext.state.nodes.find(n => n.text === text).choices[0].targetVarName, offer.varName);
          if (type === 'npc_quest_offer_advanced') for (const text of ['Active', 'Complete']) assert.equal(generationContext.state.nodes.find(n => n.text === text).choices[0].targetVarName, generationContext.state.rootVar);
          assert.deepEqual(generationContext.state.menuStack, []);
          if (!roundtrip) { workspace.clear(); Blockly.serialization.workspaces.load(parseLuaToBlocklyState(source), workspace); }
        }
      } finally { workspace.dispose(); }
    }
  });

  it('preserves explicit self/ancestor links and disabled buttons without leaking their state', () => {
    const body = [node('root'), node('outer'), node('inner'), 'factory:setRootEntry(root)',
      'root:add(outer, "Open")', 'outer:add(inner, "Nested")',
      '-- [DISABLED] inner:add(inner, "Self draft")', 'inner:add(root, "Home")', 'inner:add(outer, "Parent")'].join('\n');
    const withUnusedFunction = parse(body);
    assert.ok(withUnusedFunction.npcImport.issues.some(issue => issue.code === 'UNREPRESENTED_FUNCTION'));
    const state = parseLuaToBlocklyState('function create(dialogObject, bindings)\n' + body + '\nend');
    assert.deepEqual(state.npcImport.issues, []);
    const menu = actionOf(state).inputs.CHOICES.block.inputs.ACTIONS.block;
    const self = menu.inputs.CHOICES.block, home = self.next.block, parent = home.next.block;
    assert.equal(self.enabled, false); assert.equal(home.enabled, undefined);
    assert.equal(JSON.parse(self.data).menuBackDepth, 0); assert.equal(JSON.parse(home.data).menuBackDepth, 2);
    assert.equal(JSON.parse(parent.data).menuBackDepth, 1);
    const workspace = compile(say('Unused'));
    try {
      workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
      generateWorkspaceLua(workspace, 'links');
      const inner = generationContext.state.nodes.find(n => n.text === 'inner');
      assert.equal(inner.choices[0].targetVarName, inner.varName); assert.equal(inner.choices[0].disabled, true);
      assert.equal(inner.choices[1].targetVarName, generationContext.state.rootVar); assert.equal(inner.choices[1].disabled, false);
      assert.equal(inner.choices[2].targetVarName, generationContext.state.nodes.find(n => n.text === 'outer').varName);
      for (const depth of [-1, 0.5, 3, '1']) {
        workspace.getBlocksByType('npc_goback', false)[0].data = JSON.stringify({ menuBackDepth: depth });
        assert.throws(() => generateWorkspaceLua(workspace, 'invalid'), /INVALID_MENU_BACK_DEPTH/);
        assert.deepEqual(generationContext.state.menuStack, []);
      }
    } finally { workspace.dispose(); }
  });

  it('recognizes empty canonical menus and rejects malformed metadata or unrepresentable routes', () => {
    const start = node('root') + '\nfactory:setRootEntry(root)\n';
    const empty = '-- NPCC_MENU_V1 npc_say_menu\n' + node('menu') + '\nroot:add(menu, "Open")';
    assert.equal(actionOf(parse(start + empty)).type, 'npc_say_menu');
    assert.equal(actionOf(parse(start + empty)).inputs, undefined);
    for (const kind of ['unknown', 'npc_say_menu\n-- NPCC_MENU_V1 npc_confirm']) assert.throws(() => parse(start + '-- NPCC_MENU_V1 ' + kind + '\n' + node('menu')), /INVALID_IMPORTED_MENU_KIND/);
    assert.throws(() => parse(start + '-- NPCC_MENU_V1 npc_confirm'), /UNATTACHED_IMPORTED_MENU_KIND/);
    assert.throws(() => parse(start + '-- NPCC_COMMENT_V1 null\n' + node('menu')), /INVALID_IMPORTED_COMMENT/);
    assert.throws(() => parse(start + '-- NPCC_COMMENT_V1 {\n' + node('menu')), SyntaxError);
    assert.throws(() => parse(start + empty.replace('npc_say_menu', 'npc_confirm')), /INVALID_IMPORTED_CONFIRM_CHOICES/);
    const confirm = empty.replace('npc_say_menu', 'npc_confirm') + '\n' + node('done') + '\nmenu:add(done, "Yes")\nmenu:add(root, "No")';
    assert.throws(() => parse(start + confirm), /UNREPRESENTABLE_CONFIRM_BACK_LINK/);
    assert.throws(() => parse(start + confirm.replace('menu:add(done', '-- [DISABLED] menu:add(done')), /UNREPRESENTABLE_DISABLED_MENU_BUTTON/);
    const descriptor = 'local h = luajava.newInstance(HookLua, "effect", {})\n';
    assert.throws(() => parse(start + descriptor + empty + '\nmenu:setHook(h)'), /HOOKED_IMPORTED_MENU/);
    const action = node('action') + '\naction:setHook(h)\n';
    const menu = node('menu') + '\nroot:add(action, "Run")\naction:addReaction(h, 0, menu)\n';
    assert.throws(() => parse(start + descriptor + action + menu + 'menu:add(action, "Repeat")'), /UNREPRESENTABLE_ACTION_BACK_LINK/);
    assert.throws(() => parse(start + descriptor + action + 'root:add(action, "Run")\naction:addReaction(h, 0, root)'), /UNREPRESENTABLE_MENU_REENTRY/);
  });

  it('bounds menus reached through actions and expanded confirmations independently of declared nodes', () => {
    const prefix = node('root') + '\nfactory:setRootEntry(root)\nlocal h = luajava.newInstance(HookLua, "effect", {})\n';
    const empty = '-- NPCC_MENU_V1 npc_say_menu\n' + node('menu');
    const chain = Array.from({ length: 128 }, (_, i) => node('a' + i) + `\na${i}:setHook(h)\na${i}:addReaction(h, 0, ${i === 127 ? 'menu' : 'a' + (i + 1)})`).join('\n');
    assert.throws(() => parse(prefix + empty + '\n' + chain + '\nroot:add(a0, "Run")'), /graph depth limit/);
    const action = node('action') + '\naction:setHook(h)\naction:addReaction(h, 0, menu)\n';
    assert.throws(() => parse(prefix + empty + '\n' + action + Array(5001).fill('root:add(action, "Run")').join('\n')), /rendered action limit/);
    assert.throws(() => parse(prefix + empty + '\n' + action + node('done') + '\nroot:add(done, "Done")\n' + Array(5000).fill('root:add(action, "Run")').join('\n')), /rendered action limit/);
    const confirm = '-- NPCC_MENU_V1 npc_confirm\n' + node('menu') + '\n' + node('yes') + '\n' + node('no') + '\nmenu:add(yes, "Yes")\nmenu:add(no, "No")\n';
    assert.throws(() => parse(prefix + confirm + Array(3334).fill('root:add(menu, "Open")').join('\n')), /rendered choice limit/);
    const speech = '-- NPCC_MENU_V1 npc_say\n' + node('speech') + '\nspeech:add(yes, "Continue")\n';
    assert.throws(() => parse(prefix + confirm + speech + Array(3333).fill('root:add(menu, "Open")').join('\n') + '\nroot:add(speech, "Read")'), /rendered choice limit/);
  });

  it('keeps a result menu, confirmation children and nested effects through import/regeneration', () => {
    const confirmation = { type: 'npc_confirm', fields: { TEXT: '', MS: 0, YES_LABEL: '', NO_LABEL: 'Cancel' }, inputs: {
      YES: { block: write('accepted', say('Accepted')) }, NO: { block: write('refused', say('Refused')) },
    } };
    const menu = { type: 'npc_say_menu', fields: { TEXT: 'Choose', MS: 0 }, inputs: { CHOICES: { block: {
      ...choice('Confirm', confirmation), next: { block: choice('End', say('Done')) },
    } } } };
    const workspace = compile(write('opened', menu));
    try {
      const parsed = parseLuaToBlocklyState(generateWorkspaceLua(workspace, 'before'));
      const restored = parsed.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.next.block;
      assert.equal(restored.type, 'npc_say_menu'); assert.equal(restored.fields.MS, 0);
      const confirm = restored.inputs.CHOICES.block.inputs.ACTIONS.block;
      assert.equal(confirm.type, 'npc_confirm');
      assert.deepEqual(confirm.fields, { TEXT: '', MS: 0, YES_LABEL: '', NO_LABEL: 'Cancel' });
      assert.equal(confirm.inputs.YES.block.fields.KEY, 'accepted'); assert.equal(confirm.inputs.NO.block.fields.KEY, 'refused');
      workspace.clear(); Blockly.serialization.workspaces.load(parsed, workspace);
      const regenerated = generateWorkspaceLua(workspace, 'after');
      assert.match(regenerated, /_memIncrement\(player, "accepted", 1\)/);
      assert.match(regenerated, /_memIncrement\(player, "refused", 1\)/);
      workspace.getBlocksByType('npc_confirm', false)[0].setEnabled(false);
      const disabled = actionOf(parseLuaToBlocklyState(generateWorkspaceLua(workspace, 'disabled-confirm'))).next.block.inputs.CHOICES.block.inputs.ACTIONS.block;
      assert.equal(disabled.enabled, false);
      assert.equal(disabled.type, 'npc_confirm');
    } finally { workspace.dispose(); }
  });

  it('returns from nested menus to the correct parent without replaying the preceding mutation', () => {
    const back = { type: 'npc_goback', fields: { LABEL: 'Back' } };
    const nested = { type: 'npc_say_menu', fields: { TEXT: 'Nested' }, inputs: { CHOICES: { block: back } } };
    const menu = { type: 'npc_say_menu', fields: { TEXT: 'Outer' }, inputs: { CHOICES: { block: {
      ...choice('Nested', write('nested', nested)), next: { block: back },
    } } } };
    const workspace = compile(write('opened', menu));
    try {
      const before = generateWorkspaceLua(workspace, 'before');
      const root = generationContext.state.nodes.find(n => n.text === 'Root');
      const outer = generationContext.state.nodes.find(n => n.text === 'Outer');
      const inner = generationContext.state.nodes.find(n => n.text === 'Nested');
      assert.equal(outer.choices[1].targetVarName, root.varName);
      assert.equal(inner.choices[0].targetVarName, outer.varName);
      const parsed = parseLuaToBlocklyState(before);
      workspace.clear(); Blockly.serialization.workspaces.load(parsed, workspace);
      generateWorkspaceLua(workspace, 'after');
      const restoredOuter = generationContext.state.nodes.find(n => n.text === 'Outer');
      const restoredInner = generationContext.state.nodes.find(n => n.text === 'Nested');
      assert.equal(restoredOuter.choices[1].targetVarName, generationContext.state.rootVar);
      assert.equal(restoredInner.choices[0].targetVarName, restoredOuter.varName);
    } finally { workspace.dispose(); }
  });
});
