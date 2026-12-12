import assert from 'node:assert/strict';




import { LIVE_VALUE_DEFAULTS, LIVE_VALUE_MARKER, liveValueContract, readLiveValueContract } from '../src/emitter/LiveValue.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }


function adapter(data: any): any {
  return { type: data.type, data: data.data, getFieldValue: (key: string) => data.fields?.[key],
    getNextBlock: () => data.next ? adapter(data.next.block) : null,
    getInputTargetBlock: (key: string) => data.inputs?.[key] ? adapter(data.inputs[key].block) : null,
    isEnabled: () => data.enabled !== false, getCommentText: () => data.icons?.comment.text ?? '' };
}
function fixture(next = false, disabled = false) {
  resetState();
  const action: any = { type: 'npc_say_value', fields: { VALUE_TYPE: 'credits', TEXT: 'Value %s %%s', MS: 0 },
    // Preserve the independently qualified legacy protocol and its mutation oracles.
    data: JSON.stringify({ displayProfile: 'legacy-v1' }),
    enabled: !disabled, icons: { comment: { text: 'Authored note' } } };
  if (next) action.next = { block: { type: 'npc_say', fields: { TEXT: 'After', MS: 2000 } } };
  generationContext.processGreeting(adapter({ type: 'npc_greeting', fields: { TEXT: 'Root' }, inputs: { CHOICES: { block: {
    type: 'npc_choice', fields: { LABEL: 'Read' }, inputs: { ACTIONS: { block: action } },
  } } } }));
  const reader = generationContext.state.nodes.find(node => node.liveDisplay);
  return { lua: generationContext.emitLua('live-fixture'), reader, display: generationContext.getNode(reader.liveDisplay) };
}
function imported(lua: string) { return parseLuaToBlocklyState(lua).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block; }

describe('Native live-value display generation', () => {
  it('routes reads to a separate display message, bound per create instance', () => {
    for (const type of ['npc_get_rep', 'npc_get_cooldown_remaining', 'npc_get_stock', 'npc_get_world', 'npc_world_get', 'npc_get_info', 'npc_say_value']) {
      resetState(); generationContext.state.rootVar = generationContext.makeNode('Root');
      const fields = { NPC_ID: 'guild', ACTION_ID: 'daily', SHOP_ID: 'shop', ITEM_TYPE: 12, KEY: 'phase', DEFAULT: '',
        TEXT: 'Value: %s', SUCCESS: 'Value: %s', VALUE_TYPE: 'credits', INFO_TYPE: 'credits', MS: 0 };
      const source = generationContext.getNode(generationContext.processActionBlock({ type, data: JSON.stringify({ displayProfile: 'legacy-v1' }), getFieldValue: name => fields[name], getNextBlock: () => null }, generationContext.state.rootVar));
      generationContext.getNode(generationContext.state.rootVar).choices.push({ label: type, targetVarName: source.varName });
      assert.equal(source.reactions.length, 1, type + ' must route the read result');
      const display = generationContext.getNode(source.reactions[0].target);
      assert.equal(display.hook, null, 'the display must not immediately transition away through a hook');
      assert.equal(display.liveTemplate, 'Value: %s');
      assert.deepEqual(source.hookArguments, ['__npc_text_' + display.varName]);
      const lua = generationContext.emitLua('live-display');
      assert.match(lua, /_message\[1\] = _text/);
      assert.match(lua, /local __npc_text_entry\d+ = dialogObject:format\("Reading value\.\.\."\)/);
    }
  });

  it('validates every field before producing a canonical executable body', () => {
    resetState();
    generationContext.processGreeting(adapter({ type: 'npc_greeting', fields: { TEXT: 'No choices' } }));
    assert.equal(generationContext.getNode(generationContext.state.rootVar).choices.length, 0);
    const defaults = generationContext.getNode(generationContext.processActionBlock(adapter({ type: 'npc_say_value' }), 'root'));
    assert.equal(generationContext.getNode(defaults.liveDisplay).liveTemplate, '%s');
    for (const type of Object.keys(LIVE_VALUE_DEFAULTS)) {
      const contract = liveValueContract(type, {});
      assert.deepEqual(readLiveValueContract('liveValueHook_test', contract.body.join('\n'), ['_message']), contract);
      assert.equal(contract.ms, 2000);
    }
    assert.throws(() => liveValueContract('invented', {}), /UNSUPPORTED_LIVE_VALUE_TYPE/);
    for (const fields of [null, false, 1, '', [], undefined]) assert.throws(() => liveValueContract('npc_get_rep', fields as any), /INVALID_LIVE_VALUE_FIELDS/);
    assert.throws(() => liveValueContract('npc_get_rep', { unknown: 1 }), /UNKNOWN_LIVE_VALUE_FIELD/);
    assert.throws(() => liveValueContract('npc_get_rep', { TEXT: 1 }), /INVALID_LIVE_VALUE_STRING/);
    for (const MS of [false, {}, -1, 0.5, NaN, Infinity, '', '1e2', Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => liveValueContract('npc_say_value', { MS }), /INVALID_LIVE_VALUE_NUMBER/);
    }
    assert.equal(liveValueContract('npc_say_value', { MS: '0' }).ms, 0);
    assert.equal(liveValueContract('npc_get_stock', { ITEM_TYPE: 32767 }).spec.fields.ITEM_TYPE, 32767);
    assert.throws(() => liveValueContract('npc_get_stock', { ITEM_TYPE: 32768 }), /INVALID_LIVE_VALUE_ITEM_TYPE/);
    for (const [type, fields] of [['npc_get_info', { INFO_TYPE: 'convState' }], ['npc_say_value', { VALUE_TYPE: 'creative' }], ['npc_get_info', { INFO_TYPE: 'invented' }]] as const) {
      assert.throws(() => liveValueContract(type, fields), /Unsupported player information type/);
    }
    const tokens = liveValueContract('npc_get_world', { TEXT: '%% %s {name} {partner} {owner} {self} {faction} {entity}\n"é"', DEFAULT: '%s' });
    assert.match(tokens.body.join('\n'), /getConverationParterName/);
    assert.match(tokens.body.join('\n'), /getEntity\(\):getName/);
    assert.match(tokens.body.join('\n'), /\\010/);
    assert.doesNotMatch(tokens.body.join('\n'), /string\.format|gsub/);
  });

  it('rejects altered contracts and malformed metadata without executing imported code', () => {
    assert.equal(readLiveValueContract('custom', 'return 0', []), undefined);
    assert.throws(() => readLiveValueContract('liveValueHook_a', 'return 0', []), /INVALID_IMPORTED_LIVE_VALUE_CONTRACT/);
    for (const data of ['null', '[]', '1', '"text"', '{}', '{"type":"npc_get_rep","fields":{},"extra":1}']) {
      assert.throws(() => readLiveValueContract('liveValueHook_a', LIVE_VALUE_MARKER + data, []), /INVALID_IMPORTED_LIVE_VALUE_CONTRACT/);
    }
    assert.throws(() => readLiveValueContract('liveValueHook_a', LIVE_VALUE_MARKER + '{', []), SyntaxError);
    const contract = liveValueContract('npc_get_info', {});
    for (const [body, args] of [[contract.body.join('\n'), []], [contract.body.join('\n') + '\nreturn 1', ['_message']]] as const) {
      assert.throws(() => readLiveValueContract('liveValueHook_a', body, [...args]), /MODIFIED_IMPORTED_LIVE_VALUE_CONTRACT/);
    }
  });

  it('preserves authored fields, comments, disabled drafts and explicit Continue on import', () => {
    for (const next of [false, true]) for (const disabled of [false, true]) {
      const { lua, display } = fixture(next, disabled);
      const action = imported(lua);
      assert.deepEqual(action.fields, { VALUE_TYPE: 'credits', TEXT: 'Value %s %%s', MS: 0 });
      assert.equal(action.icons.comment.text, 'Authored note');
      assert.equal(action.enabled !== false, !disabled);
      assert.equal(display.disabled, disabled);
      assert.equal(action.next?.block.fields.TEXT, next ? 'After' : undefined);
      assert.equal(display.choices.length, next ? 1 : 0);
      if (disabled) {
        assert.match(lua, /-- \[DISABLED\] local __npc_text_/);
        assert.match(lua, /-- \[DISABLED\] bindings:put/);
      }
    }
  });

  it('moves live message arrays into per-create storage beyond the old local limit', () => {
    fixture();
    for (let i = 0; i < 189; i++) generationContext.makeNode('Extra');
    assert.match(generationContext.emitLua('limit-200'), /function create/);
    const extra = generationContext.getNode(generationContext.makeNode('One too many'));
    const scaled = generationContext.emitLua('limit-201');
    assert.match(scaled, /local __npc_graph =/);
    assert.match(scaled, /__npc_graph.messages.__npc_text_/);
    assert.match(scaled, /__npc_graph.nodes.entry\d+ = luajava.newInstance\(TextEntry, dialogObject:format\("One too many"\)/);
    extra.disabled = true;
    assert.match(generationContext.emitLua('disabled-extra'), /-- \[DISABLED\] __npc_graph.nodes.entry\d+ = luajava.newInstance\(TextEntry, dialogObject:format\("One too many"\)/);
  });

  it('rejects inconsistent live display graphs before generating native code', () => {
    const mutations = [
      (r, d) => { r.hook = 'custom'; generationContext.state.hooks.set('custom', { body: ['return 0'], parameterNames: ['_message'] }); },
      r => { r.liveDisplay = 'missing'; },
      (r, d) => { d.liveTemplate = 'Changed'; }, (r, d) => { d.ms = 1; },
      (r, d) => { d.hook = r.hook; }, (r, d) => { d.disabled = true; },
      r => { r.text = 'Changed'; }, r => { r.ms = 1; }, r => { r.hookArguments = ['wrong']; },
      r => { r.reactions = []; }, r => { r.reactions[0].code = 1; }, r => { r.reactions[0].target = generationContext.state.rootVar; },
      r => { r.choices = [{ label: 'Skip', targetVarName: generationContext.state.rootVar }]; },
      (r, d) => { d.choices = [{ label: 'Continue', targetVarName: generationContext.state.rootVar }, { label: 'Other', targetVarName: generationContext.state.rootVar }]; },
      (r, d) => { d.choices = [{ label: 'Changed', targetVarName: generationContext.state.rootVar }]; },
    ];
    for (const mutate of mutations) {
      const { reader, display } = fixture(); mutate(reader, display);
      assert.throws(() => generationContext.emitLua('mutated'), /INVALID_LIVE_VALUE_GRAPH/);
    }
    fixture(); generationContext.getNode(generationContext.makeNode('Orphan')).liveTemplate = 'Unused';
    assert.throws(() => generationContext.emitLua('orphan'), /SHARED_OR_UNUSED_LIVE_MESSAGE/);
    const { reader } = fixture();
    generationContext.state.nodes.push({ ...reader, varName: 'secondRead' });
    assert.throws(() => generationContext.emitLua('shared'), /SHARED_OR_UNUSED_LIVE_MESSAGE/);
  });

  it('uses real Blockly fields without silently clamping zero durations', () => {
    registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
    try {
      for (const type of ['npc_cooldown_set', 'npc_cooldown_clear', 'npc_get_cooldown_remaining', 'npc_check_cooldown']) {
        assert.equal(workspace.newBlock(type).type, type);
      }
      const cooldown = workspace.getBlocksByType('npc_cooldown_set', false)[0];
      cooldown.setFieldValue('0', 'DURATION_SEC'); assert.equal(cooldown.getFieldValue('DURATION_SEC'), 0);
      const say = workspace.newBlock('npc_say_value'); say.setFieldValue('0', 'MS'); assert.equal(say.getFieldValue('MS'), 0);
    } finally { workspace.dispose(); }
  });

  it('rejects mutated bindings, ownership, routing and Continue labels on import', () => {
    const { lua } = fixture(true);
    const message = 'local __npc_text_entry2 = dialogObject:format("Reading value...")';
    const binding = 'bindings:put("__npc_live_instance_1", function(_liveDialog) return __npc_result_1(_liveDialog, __npc_text_entry2) end)';
    const hook = 'local hook_instance_1 = luajava.newInstance(HookLua, "__npc_live_instance_1", {})';
    const display = 'local entry2 = luajava.newInstance(TextEntry, __npc_text_entry2, 0)';
    const reaction = 'entry1:addReaction(hook_instance_1, 0, entry2)';
    const continueLine = 'entry2:add(entry3, dialogObject:format("Continue"))';
    const mutations: [string, string, RegExp][] = [
      [message, message + '\n' + message, /Duplicate imported live message/],
      [message, 'local __npc_text_entry2 = luajava.newInstance(TextEntry, "Collision", 1)\n' + message, /Duplicate imported live message/],
      [message, 'local __npc_text_entry2 = luajava.newInstance(HookLua, "__npc_result_1", {})\n' + message, /Duplicate imported live message/],
      [message, message + '\nlocal __npc_text_unused = dialogObject:format("Reading value...")', /SHARED_OR_UNUSED_IMPORTED_LIVE_MESSAGE/],
      [binding, binding + '\n' + binding, /Duplicate imported live binding/],
      [binding, binding.replace('__npc_text_entry2', '__npc_text_missing'), /Unknown imported live binding target/],
      [binding, binding.replace('__npc_result_1', 'missing'), /Unknown imported live binding target/],
      [binding, binding + '\n' + binding.replace('__npc_live_instance_1', '__npc_live_instance_2'), /SHARED_OR_UNUSED_IMPORTED_LIVE_BINDING/],
      [hook, hook + '\n' + hook.replace('local hook_instance_1', 'local another'), /SHARED_OR_UNUSED_IMPORTED_LIVE_BINDING/],
      [hook, hook.replace('{}', '{1}'), /Imported live binding must not have native arguments/],
      [hook, hook.replace('local hook_instance_1', 'local __npc_text_entry2'), /Duplicate imported declaration/],
      [hook, hook.replace('"__npc_live_instance_1", {}', '"liveValueHook_entry1", {__npc_text_entry2}'), /IMPORTED_LIVE_VALUE_REQUIRES_CLOSURE/],
      [display, display.replace('local entry2', 'local __npc_text_entry2'), /Duplicate imported declaration/],
      [display, display + '\nlocal entry4 = luajava.newInstance(TextEntry, __npc_text_entry2, 0)', /SHARED_OR_UNUSED_IMPORTED_LIVE_MESSAGE/],
      [display, display.replace(', 0)', ', 1)'), /INVALID_IMPORTED_LIVE_VALUE_DISPLAY/],
      [display, '-- [DISABLED] ' + display, /INVALID_IMPORTED_LIVE_VALUE_DISPLAY/],
      ['dialogObject:format("Reading value..."), 0)', 'dialogObject:format("Reading value..."), 1)', /INVALID_IMPORTED_LIVE_VALUE_DISPLAY/],
      ['dialogObject:format("Reading value..."), 0)', 'dialogObject:format("Changed"), 0)', /INVALID_IMPORTED_LIVE_VALUE_DISPLAY/],
      [continueLine, continueLine + '\nentry1:add(entry3, "Skip")', /INVALID_IMPORTED_LIVE_VALUE_DISPLAY/],
      [continueLine, continueLine + '\nentry2:add(entry3, "Other")', /UNSUPPORTED_IMPORTED_LIVE_VALUE_CONTINUATION/],
      [continueLine, continueLine.replace('Continue', 'Changed'), /UNSUPPORTED_IMPORTED_LIVE_VALUE_CONTINUATION/],
    ];
    for (const [before, after, error] of mutations) {
      assert.ok(lua.includes(before), before);
      assert.throws(() => imported(lua.replace(before, after)), error, after);
    }
    const menu = imported(lua.replace(continueLine, continueLine + '\nentry3:add(entry, "Menu")')).next.block;
    assert.equal(menu.type, 'npc_say_menu');
    assert.equal(menu.inputs.CHOICES.block.type, 'npc_goback');
    assert.equal(JSON.parse(menu.inputs.CHOICES.block.data).menuBackDepth, 1);
    assert.throws(() => imported('function __npc_live_instance_1(dialogObject)\nreturn 0\nend\n' + lua), /Duplicate imported live binding/);
    // Remove only the result guard indirection to independently test graph validation.
    const direct = lua.replace('return __npc_result_1(_liveDialog', 'return liveValueHook_entry1(_liveDialog');
    for (const [replacement, error] of [
      ['', /INVALID_IMPORTED_LIVE_VALUE_ROUTING/],
      [reaction.replace(', 0,', ', 1,'), /INVALID_IMPORTED_LIVE_VALUE_ROUTING/],
      [reaction + '\n' + reaction.replace(', 0,', ', 1,'), /INVALID_IMPORTED_LIVE_VALUE_ROUTING/],
      [reaction.replace(', entry2)', ', entry)'), /INVALID_IMPORTED_LIVE_VALUE_DISPLAY/],
    ] as const) assert.throws(() => imported(direct.replace(reaction, replacement)), error);
    const displayHook = 'function probe(dialogObject)\nreturn 0\nend\n' + direct.replace(continueLine,
      continueLine + '\nlocal probeHook = luajava.newInstance(HookLua, "probe", {})\nentry2:setHook(probeHook)');
    assert.throws(() => imported(displayHook), /INVALID_IMPORTED_LIVE_VALUE_DISPLAY/);
    const cycle = direct.replace(continueLine, continueLine.replace('entry3', 'entry1'));
    assert.throws(() => imported(cycle), /CYCLIC_ACTION_CONTINUATION/);
  });

  it('retains recognized legacy world-get fields without claiming the old code displayed its value', () => {
    const lua = `function worldGetHook_legacy(dialogObject)
local val = _worldGet("phase", "fallback")
return 0
end
function create(dialogObject, bindings)
local root = luajava.newInstance(TextEntry, "Root", 2000)
local action = luajava.newInstance(TextEntry, "Read", 0)
local display = luajava.newInstance(TextEntry, "World {world_val}", 2000)
local hook = luajava.newInstance(HookLua, "worldGetHook_legacy", {})
factory:setRootEntry(root)
root:add(action, "Read")
action:setHook(hook)
action:addReaction(hook, 0, display)
end`;
    const action = imported(lua);
    assert.equal(action.type, 'npc_world_get');
    assert.equal(action.fields.KEY, 'phase'); assert.equal(action.fields.DEFAULT, 'fallback');
    assert.equal(action.fields.SUCCESS, 'World {world_val}');
    assert.throws(() => imported(lua.replace('local val = _worldGet("phase", "fallback")', 'local val = 0')), /Unsupported imported world lookup/);
  });
});
