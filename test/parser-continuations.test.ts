import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { generateWorkspaceLua } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';

const say = (text: string) => ({ type: 'npc_say', fields: { TEXT: text, MS: 2000 } });
const memory = (key: string, next: any) => ({ type: 'npc_memory_set', fields: { KEY: key, MODE: 'number', VALUE: '7' }, next: { block: next } });

function roundtrip(action: any) {
  registerAllBlocks(Blockly);
  const workspace = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
      TEXT: 'Root', PROJECT_ID: 'branches', MODULE_ID: 'main',
    }, inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Run' }, inputs: { ACTIONS: { block: action } } } } } }] } }, workspace);
    const source = generateWorkspaceLua(workspace, 'before');
    const parsed = parseLuaToBlocklyState(source);
    const restored = parsed.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
    workspace.clear(); Blockly.serialization.workspaces.load(parsed, workspace);
    const pending = [[parsed.blocks.blocks[0], workspace.getBlocksByType('npc_greeting', false)[0]]];
    while (pending.length) {
      const [expected, loaded] = pending.pop()!;
      assert.equal(loaded.type, expected.type);
      for (const [field, value] of Object.entries(expected.fields ?? {})) {
        assert.ok(loaded.getField(field), 'unknown imported field: ' + expected.type + '.' + field);
        assert.equal(String(loaded.getFieldValue(field)), String(value), 'changed imported value: ' + field);
      }
      for (const [name, input] of Object.entries(expected.inputs ?? {}) as [string, any][]) pending.push([input.block, loaded.getInputTargetBlock(name)]);
      if (expected.next) pending.push([expected.next.block, loaded.getNextBlock()]);
    }
    const regenerated = generateWorkspaceLua(workspace, 'after');
    return { restored, source, regenerated };
  } finally { workspace.dispose(); }
}

describe('Compositional action import', () => {
  it('preserves nested conditional effects, typed reads and terminal texts through real Blockly', () => {
    const action = { type: 'npc_check_rep', fields: { NPC_ID: 'guild', OP: '>=', VALUE: 0 }, inputs: {
      THEN: { block: memory('accepted', { type: 'npc_check_credits', fields: { AMOUNT: 10 }, inputs: {
        THEN: { block: { type: 'npc_get_rep', fields: { NPC_ID: 'guild', TEXT: 'Rep %s' }, next: { block: memory('continued', say('Complete')) } } },
        ELSE: { block: memory('poor', say('Not enough credits')) },
      } }) },
      ELSE: { block: memory('refused', say('Rejected')) },
    } };
    const { restored } = roundtrip(action);
    assert.equal(restored.inputs.THEN.block.type, 'npc_memory_set');
    const credits = restored.inputs.THEN.block.next.block;
    assert.equal(credits.type, 'npc_check_credits');
    assert.equal(credits.inputs.THEN.block.type, 'npc_get_rep');
    assert.equal(credits.inputs.THEN.block.next.block.fields.KEY, 'continued');
    assert.equal(credits.inputs.THEN.block.next.block.next.block.fields.TEXT, 'Complete');
    assert.equal(credits.inputs.ELSE.block.fields.KEY, 'poor');
    assert.equal(restored.inputs.ELSE.block.next.block.fields.TEXT, 'Rejected');
  });

  it('preserves effects in every explicit inventory and crew result socket', () => {
    for (const [type, fields, inputs] of [
      ['npc_give_type', { TYPE_ID: 12, COUNT: 1 }, ['GIVEN', 'INV_FULL']],
      ['npc_sell_item', { ITEM: 'laser', PRICE: 1 }, ['SOLD', 'NO_CREDITS', 'INV_FULL']],
      ['npc_hire', { PRICE: 0 }, ['HIRED', 'CREW_FULL', 'REFUSED']],
      ['npc_unhire', {}, ['SUCCESS', 'FAIL']],
      ['npc_spawn_crew', { PRICE: 0 }, ['SUCCESS', 'NO_CREDITS', 'CREW_FULL']],
      ['npc_give_meta_item', { META_TYPE: 'WEAPON', SUB_TYPE: 0, COST: 0 }, ['GIVEN', 'NO_CREDITS', 'INV_FULL']],
    ] as const) {
      const { restored } = roundtrip({ type, fields, inputs: Object.fromEntries(inputs.map(input => [input, { block: memory(input, say(input)) }])) });
      assert.equal(restored.type, type);
      for (const input of inputs) {
        assert.equal(restored.inputs[input].block.type, 'npc_memory_set');
        assert.equal(restored.inputs[input].block.next.block.fields.TEXT, input);
      }
    }
  });

  it('reconstructs both sockets for every existing binary condition family', () => {
    for (const type of ['npc_if_condition', 'npc_check_credits', 'npc_check_player_value', 'npc_check_flag',
      'npc_check_custom_condition', 'npc_is_at_block', 'npc_check_inventory', 'npc_take_item',
      'npc_quest_require_status', 'npc_quest_require_step', 'npc_check_rep', 'npc_check_cooldown',
      'npc_check_stock', 'npc_check_flag_db', 'npc_check_world']) {
      const { restored } = roundtrip({ type, inputs: {
        THEN: { block: memory('yes', say('Yes')) }, ELSE: { block: memory('no', say('No')) },
      } });
      assert.equal(restored.type, type);
      assert.equal(restored.inputs.THEN.block.fields.KEY, 'yes');
      assert.equal(restored.inputs.ELSE.block.next.block.fields.TEXT, 'No');
    }
  });

  it('preserves quest offer, stock sale, destruction and custom-hook result actions', () => {
    for (const [type, fields, inputs] of [
      ['npc_quest_offer', {}, ['ACCEPTED', 'REFUSED']],
      ['npc_quest_offer_advanced', {}, ['ACCEPTED', 'REFUSED', 'ALREADY_ACTIVE', 'ALREADY_COMPLETE']],
      ['npc_stock_sell', {}, ['SOLD', 'FAIL']],
      ['npc_destroy_ship', { UID: 'fixture_' }, ['SUCCESS', 'FAIL']],
      ['npc_custom_hook', { NAME: 'customBranch', BODY: 'return 0' }, ['SUCCESS', 'FAIL']],
    ] as const) {
      const { restored } = roundtrip({ type, fields, inputs: Object.fromEntries(inputs.map(input => [input, { block: memory(input, say(input)) }])) });
      assert.equal(restored.type, type);
      for (const input of inputs) assert.equal(restored.inputs[input].block.next.block.fields.TEXT, input);
    }
  });

  it('retains world comparison operators and structured condition inputs in real Blockly', () => {
    for (const OP of ['== text', '~= text', '== num', '>= num', '> num']) {
      const { restored } = roundtrip({ type: 'npc_check_world', fields: { KEY: 'phase', OP, VALUE: '3' }, inputs: {
        THEN: { block: memory('yes', say('Yes')) }, ELSE: { block: memory('no', say('No')) },
      } });
      assert.equal(restored.fields.OP, OP);
    }
    const { restored } = roundtrip({ type: 'npc_if_condition', inputs: {
      COND: { block: { type: 'npc_cond_not', inputs: { COND: { block: { type: 'npc_cond_custom', fields: { EXPR: 'false' } } } } } },
      THEN: { block: memory('yes', say('Yes')) }, ELSE: { block: say('No') },
    } });
    assert.equal(restored.inputs.COND.block.type, 'npc_cond_not');
    assert.equal(restored.inputs.THEN.block.fields.KEY, 'yes');
  });

  it('bounds nested branches, cycles and shared-subgraph expansion including terminal nodes', () => {
    const source = (count: number, shared = false) => {
      const declarations = Array.from({ length: count }, (_, i) => `local n${i} = luajava.newInstance(TextEntry, "Checking", 0)\nn${i}:setHook(h)`);
      const edges = Array.from({ length: count }, (_, i) => {
        const next = i === count - 1 ? 'done' : 'n' + (i + 1);
        return `n${i}:addReaction(h, 0, ${next})\nn${i}:addReaction(h, -1, ${shared ? next : 'done'})`;
      });
      return `function checkCreditsHook_fixture(dialogObject)
if dialogObject:getEntity():getCredits() >= 1 then return 0 end
return -1
end
function create(dialogObject, bindings)
local root = luajava.newInstance(TextEntry, "Root", 0)
local done = luajava.newInstance(TextEntry, "Done", 0)
local h = luajava.newInstance(HookLua, "checkCreditsHook_fixture", {})
${declarations.join('\n')}
${edges.join('\n')}
factory:setRootEntry(root)
root:add(n0, "Run")
end`;
    };
    const read = (lua: string) => parseLuaToBlocklyState(lua).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
    let action = read(source(128));
    for (let i = 0; i < 128; i++) { assert.equal(action.type, 'npc_check_credits'); action = action.inputs.THEN.block; }
    assert.equal(action.fields.TEXT, 'Done');
    assert.throws(() => read(source(129)), /action chain limit/);
    assert.throws(() => read(source(16, true)), /rendered action limit/);
    assert.throws(() => read(source(1).replace('root:add(n0, "Run")', Array(3334).fill('root:add(n0, "Run")').join('\n'))), /rendered action limit/);
    assert.throws(() => read(source(2).replace('n0:addReaction(h, 0, n1)', 'n0:addReaction(h, 0, n0)')), /CYCLIC_ACTION_CONTINUATION/);
    assert.throws(() => read(source(1).replace('n0:addReaction(h, 0, done)', 'n0:addReaction(h, 7, done)')), /UNSUPPORTED_NATIVE_RESULT: npc_check_credits\/7/);
    const missing = source(2).replace('n1:addReaction(h, 0, done)\nn1:addReaction(h, -1, done)', '');
    assert.equal(read(missing).inputs.THEN.block.inputs, undefined);
    const metadata = source(1).replace('local done =', '-- Preserved terminal comment\n-- [DISABLED] local done =');
    const terminal = read(metadata).inputs.THEN.block;
    assert.equal(terminal.enabled, false);
    assert.equal(terminal.icons.comment.text, 'Preserved terminal comment');
  });
});
