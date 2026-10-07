/** Editor correspondence uses independent registered blocks/routes and actual adapter output, not two generated indices. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { DIALOGUE_EDITOR_CONTRACTS, dialogueEditorContract, type DialogueEditorContract } from '../src/core/DialogueEditorContracts.js';
import { DIALOGUE_REGISTRY, dialogueRegistryBindings } from '../src/core/DialogueRegistry.js';
import { currentBlockContracts } from '../runtime/compatibility/current-block-contracts.mjs';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { EXACT_RESULT_TYPES, nativeResultCodes } from '../ui/src/resultRoutes.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { createState } from '../ui/src/generator/state.js';
import { boundActionFromBlock } from '../ui/src/generator/variables.js';
import { readTypedCondition } from '../ui/src/generator/typedConditions.js';
import { liveValueContract, liveValueDisplay } from '../src/emitter/LiveValue.js';
import { declaredDisplayFromBlock } from '../ui/src/generator/displays.js';

registerAllBlocks(Blockly);
function checkCatalogue(rows: readonly DialogueEditorContract[]) {
  const ids = rows.map(row => row.block).sort();
  assert.equal(ids.length, 101);
  assert.deepEqual(ids, currentBlockContracts.map(contract => contract.id).sort());
  assert.deepEqual(ids, Object.keys(Blockly.Blocks).filter(type => type.startsWith('npc_')).sort());
  const workspace = new Blockly.Workspace();
  try {
    for (const row of rows) {
      const block = workspace.newBlock(row.block);
      const evidence = currentBlockContracts.find(contract => contract.id === row.block)!;
      assert.equal(row.policy === 'blocked', evidence.exportPolicy === 'blocked', row.block);
      for (const binding of row.actionBindings) {
        assert.ok(block.getField(binding.field), row.block + ':' + binding.field);
        assert.ok(block.getInput(binding.socket), row.block + ':' + binding.socket);
      }
      for (const conversion of row.unitConversions) assert.ok(block.getField(conversion.field), row.block + ':' + conversion.field);
      for (const variant of row.variants) for (const stage of variant.stages) {
        if (stage.role === 'condition-bridge') {
          assert.equal(stage.resultType, 'integer'); assert.deepEqual(stage.results, [0, -1]);
        }
        if (stage.role === 'boolean-expression') {
          assert.equal(stage.resultType, 'boolean'); assert.equal(stage.results, null);
        }
        if (stage.role === 'action' && EXACT_RESULT_TYPES.has(row.block)) {
          const codes = nativeResultCodes(row.block, variant.id === 'toggle' ? 'toggle' : 'true');
          assert.deepEqual([...stage.results!].sort((a, b) => a - b), [...codes].sort((a, b) => a - b), row.block + ':' + variant.id);
        }
      }
    }
  } finally { workspace.dispose(); }
}
function contract(block: string) { const result = dialogueEditorContract(block); assert.ok(result); return result; }
function attachedAction(generator: ReturnType<typeof createGenerator>, id: string) {
  const node = generator.getNode(id);
  return node.action ?? generator.state.hooks.get(node.hook)?.action;
}

describe('Complete editor presentation correspondence', () => {
  it('covers all 101 real registered blocks, current export boundaries, sockets and independent native routes', () => {
    checkCatalogue(DIALOGUE_EDITOR_CONTRACTS);
    assert.equal(DIALOGUE_REGISTRY.editorContracts, DIALOGUE_EDITOR_CONTRACTS);
    assert.equal(dialogueEditorContract(null), null); assert.equal(dialogueEditorContract({}), null);
    for (const unknown of ['missing', 'constructor', '__proto__', 'toString']) assert.equal(dialogueEditorContract(unknown), null);
    for (const row of DIALOGUE_EDITOR_CONTRACTS) {
      assert.ok(Object.isFrozen(row)); assert.ok(Object.isFrozen(row.profiles)); assert.ok(Object.isFrozen(row.actionBindings));
      for (const variant of row.variants) {
        assert.ok(Object.isFrozen(variant)); assert.ok(Object.isFrozen(variant.stages));
        for (const stage of variant.stages) { assert.ok(Object.isFrozen(stage)); assert.ok(Object.isFrozen(stage.contracts)); }
      }
    }
  });

  it('detects dropped IDs, promoted blocked capabilities, fabricated result codes and missing argument sockets', () => {
    assert.throws(() => checkCatalogue(DIALOGUE_EDITOR_CONTRACTS.slice(1)));
    for (const change of [
      (row: DialogueEditorContract) => row.block === 'npc_delayed_followup' ? { ...row, policy: 'structural' as const } : row,
      (row: DialogueEditorContract) => row.block === 'npc_move_to' ? { ...row, variants: row.variants.map(v => v.id !== 'typed' ? v
        : { ...v, stages: v.stages.map(s => ({ ...s, results: [0] })) }) } : row,
      (row: DialogueEditorContract) => row.block === 'npc_give_type' ? { ...row, actionBindings: [{ property: 'count', field: 'COUNT', socket: 'INVENTED' }] } : row,
    ]) assert.throws(() => checkCatalogue(DIALOGUE_EDITOR_CONTRACTS.map(change)));
  });

  it('indexes every consumed historical selector, without placing parent profiles on nested expressions', () => {
    const actual = new Map<string, string[]>();
    for (const row of DIALOGUE_EDITOR_CONTRACTS) for (const profile of row.profiles) {
      assert.equal(profile.legacy, 'legacy-v1'); assert.equal(profile.absent, 'adapter-default');
      actual.set(profile.property, [...(actual.get(profile.property) ?? []), row.block]);
    }
    const expected: Record<string, string[]> = {
      conditionProfile: ['npc_cond_greeting', 'npc_if_condition', 'npc_check_credits', 'npc_check_player_value', 'npc_check_flag',
        'npc_is_at_block', 'npc_check_inventory', 'npc_check_rep', 'npc_check_cooldown', 'npc_check_stock', 'npc_check_flag_db',
        'npc_check_world', 'npc_quest_require_status', 'npc_quest_require_step'],
      persistenceProfile: ['npc_sqlite_set', 'npc_sqlite_increment', 'npc_memory_set', 'npc_memory_increment', 'npc_flag_set',
        'npc_rep_add', 'npc_rep_set', 'npc_rep_reset', 'npc_cooldown_set', 'npc_cooldown_clear', 'npc_stock_init', 'npc_stock_add', 'npc_stock_reset', 'npc_world_set'],
      runtimeProfile: ['npc_sqlite_get', 'npc_give_type', 'npc_sell_item', 'npc_spawn_crew', 'npc_activate_block', 'npc_move_to'],
      inventoryProfile: ['npc_take_item'], communicationProfile: ['npc_set_conv_state', 'npc_send_message'],
      displayProfile: ['npc_say_value', 'npc_get_info', 'npc_get_cooldown_remaining', 'npc_get_rep', 'npc_get_stock', 'npc_world_get', 'npc_get_world'],
    };
    assert.deepEqual([...actual.keys()].sort(), Object.keys(expected).sort());
    for (const [property, blocks] of Object.entries(expected)) assert.deepEqual(actual.get(property)!.sort(), blocks.sort(), property);
    assert.match(contract('npc_take_item').profiles[0].appliesWhen, /QUEST_ID empty only/);
    assert.match(contract('npc_say_value').profiles[0].appliesWhen, /declared mode takes precedence/);
    assert.deepEqual(contract('npc_cond_player_value').profiles, []);
  });

  it('matches actual native action variants and keeps free withdrawal distinct from journaled handover', () => {
    const workspace = new Blockly.Workspace();
    try {
      for (const type of ['npc_hire', 'npc_unhire', 'npc_spawn_crew', 'npc_give_credits', 'npc_sell_item', 'npc_give_type',
        'npc_send_message', 'npc_give_meta_item', 'npc_set_conv_state', 'npc_move_to', 'npc_destroy_ship', 'npc_give_gravity']) {
        const block = workspace.newBlock(type), generator = createGenerator();
        const id = generator.processActionBlock(block, null);
        const semantic = attachedAction(generator, id);
        assert.ok(semantic, type);
        const stage = contract(type).variants.find(v => v.id === 'typed')!.stages[0];
        assert.deepEqual(stage.contracts, [{ family: 'action', kind: semantic.kind }], type);
      }
      for (const [state, kind] of [['true', 'activate-block'], ['false', 'activate-block'], ['toggle', 'toggle-block']]) {
        const block = workspace.newBlock('npc_activate_block'); block.setFieldValue(state, 'STATE');
        const generator = createGenerator(), id = generator.processActionBlock(block, null);
        assert.equal(generator.getNode(id).action.kind, kind);
      }
      for (const [quest, kind] of [['', 'withdraw-blocks'], ['delivery', 'quest-handover']]) {
        const block = workspace.newBlock('npc_take_item'); block.setFieldValue(quest, 'QUEST_ID'); block.setFieldValue('cargo', 'OPERATION_ID');
        block.data = JSON.stringify({ inventoryProfile: 'legacy-v1' });
        const generator = createGenerator(), id = generator.processActionBlock(block, null), action = attachedAction(generator, id);
        if (quest === '') assert.equal(action, undefined); else assert.equal(action.kind, kind);
        block.data = null;
        const shared = createGenerator(), sharedId = shared.processActionBlock(block, null);
        assert.equal(attachedAction(shared, sharedId).kind, kind);
      }
    } finally { workspace.dispose(); }
  });

  it('checks every declared native socket against the actual binding adapter and preserves legacy binding boundaries', () => {
    const workspace = new Blockly.Workspace();
    try {
      for (const row of DIALOGUE_EDITOR_CONTRACTS.filter(row => row.actionBindings.length)) for (const binding of row.actionBindings) {
        const block = workspace.newBlock(row.block), variable = workspace.newBlock('npc_var_ref'); variable.setFieldValue('observed', 'NAME');
        block.getInput(binding.socket)!.connection!.connect(variable.outputConnection!);
        const state = createState(); state.runtimeVariables.add('observed');
        const hook = boundActionFromBlock(block, state);
        assert.ok(hook, row.block); assert.deepEqual(hook.bindings, [{ property: binding.property, variable: 'observed' }]);
        block.data = JSON.stringify({ runtimeProfile: 'legacy-v1' });
        assert.equal(boundActionFromBlock(block, state), null);
      }
      assert.deepEqual(contract('npc_give_meta_item').actionBindings, []);
    } finally { workspace.dispose(); }
  });

  it('preserves boolean expression/entry bridge distinctions and aliases in real condition decoding', () => {
    const workspace = new Blockly.Workspace();
    try {
      for (const [blockType, kind] of [['npc_cond_player_value', 'credits'], ['npc_check_credits', 'credits'],
        ['npc_cond_flag', 'in-team'], ['npc_cond_is_at_block', 'at-block'], ['npc_cond_conv_state', 'observed'],
        ['npc_cond_and', 'all'], ['npc_cond_or', 'any'], ['npc_cond_not', 'not']]) {
        const block = workspace.newBlock(blockType);
        if (blockType === 'npc_cond_flag') block.setFieldValue('inTeam', 'FLAG');
        const condition = readTypedCondition(block, createState());
        assert.equal(condition.kind, kind, blockType);
        assert.ok(contract(blockType).variants[0].stages[0].contracts.some(ref => ref.family === 'condition' && ref.kind === kind));
      }
      const alias = workspace.newBlock('npc_cond_sqlite_value');
      assert.equal(readTypedCondition(alias, createState()).read.kind, 'table-number');
      assert.ok(contract(alias.type).variants[0].stages[0].contracts.some(ref => ref.kind === 'table-number'));
      const custom = workspace.newBlock('npc_cond_custom'); custom.setFieldValue('true', 'EXPR');
      assert.deepEqual(readTypedCondition(custom, createState()), { kind: 'constant', value: true });
      custom.setFieldValue('externalBoolean()', 'EXPR'); assert.equal(readTypedCondition(custom, createState()), null);
    } finally { workspace.dispose(); }
  });

  it('keeps display stages, units and all declared read variants distinct from preset limitations', () => {
    const presets = [
      ['npc_get_rep', {}, 'reputation', 'identity'], ['npc_get_stock', { ITEM_TYPE: 424 }, 'stock', 'identity'],
      ['npc_get_cooldown_remaining', {}, 'cooldown-remaining', 'ceil-seconds'],
      ['npc_world_get', {}, 'world-text', 'identity'], ['npc_get_world', {}, 'world-text', 'identity'],
      ['npc_get_info', { INFO_TYPE: 'health' }, 'player-value', 'floor'],
      ['npc_say_value', { VALUE_TYPE: 'convState' }, 'conversation-state', 'identity'],
    ] as const;
    for (const [type, fields, kind, transform] of presets) {
      const spec = liveValueDisplay(liveValueContract(type, fields, 'shared-v1'), 'message')!;
      assert.equal(spec.read.kind, kind); assert.equal(spec.transform, transform);
      assert.deepEqual(contract(type).variants[0].stages.map(stage => stage.role), ['display-read', 'navigation']);
      assert.deepEqual(contract(type).variants[0].stages[0].results, [0]);
    }
    const declared = contract('npc_say_value').variants.find(v => v.id === 'declared')!;
    assert.equal(declared.stages[0].contracts.length, 23);
    const workspace = new Blockly.Workspace();
    try {
      const block = workspace.newBlock('npc_say_value'); block.setFieldValue('declared', 'READ_MODE');
      block.setFieldValue(JSON.stringify({ kind: 'player-value', property: 'creative' }), 'READ_CONTRACT');
      block.data = JSON.stringify({ displayProfile: 'legacy-v1' });
      assert.deepEqual(declaredDisplayFromBlock(block, 'message').read, { kind: 'player-value', property: 'creative' });
      for (const [type, field, expected] of [['npc_cooldown_set', 'DURATION_SEC', 1001], ['npc_daily_reward', 'DURATION_SEC', 1001],
        ['npc_stock_sell', 'COOLDOWN_SEC', 1001]] as const) {
        const block = workspace.newBlock(type); block.setFieldValue('1.001', field);
        if (type === 'npc_stock_sell') block.setFieldValue('daily', 'COOLDOWN_ID');
        const generator = createGenerator(), id = generator.processActionBlock(block, null);
        const property = contract(type).unitConversions[0].property;
        assert.equal(generator.getNode(id).action[property], expected, type);
      }
    } finally { workspace.dispose(); }
  });

  it('exposes composite callback stages and declared versus opaque custom source without inventing capability support', () => {
    assert.deepEqual(contract('npc_quest_offer_advanced').variants[0].stages.map(stage => stage.results), [[0, 1, 2], null, [0]]);
    assert.deepEqual(contract('npc_paid_activate').variants[0].stages[0].results, [0, 1, -1, -2, 2]);
    assert.deepEqual(contract('npc_sqlite_get').variants[0].stages[0].contracts, [{ family: 'runtime-read', kind: 'custom-table' }]);
    for (const type of ['npc_custom_hook', 'npc_auto_sequence']) assert.deepEqual(contract(type).variants.map(v => v.stages[0].role), ['custom-effect', 'opaque-action']);
    assert.deepEqual(contract('npc_check_custom_condition').variants[0].stages[0].results, [0, -1]);
    const bindings = dialogueRegistryBindings();
    assert.ok(bindings.some(binding => binding.block === 'npc_cond_sqlite_value' && binding.kind === 'table-number'));
    assert.ok(bindings.some(binding => binding.block === 'npc_quest_offer' && binding.kind === 'quest-start'));
    assert.ok(bindings.some(binding => binding.block === 'npc_activate_block' && binding.kind === 'toggle-block'));
    assert.equal(contract('npc_wait_until').policy, 'typed-with-legacy-boundary');
    assert.deepEqual(contract('npc_wait_until').variants[0].stages[0].contracts, []);
    const bounded = contract('npc_wait_until').variants.find(variant => variant.id === 'bounded')!;
    assert.deepEqual(bounded.stages.map(stage => stage.resultType), ['boolean', 'integer', null]);
    assert.deepEqual(bounded.stages[1].results, [0, 1, 2, 3]);
    assert.equal(bounded.stages[2].role, 'navigation');
    assert.ok(bindings.some(binding => binding.block === 'npc_wait_until' && binding.kind === 'credits'));
    for (const type of ['npc_delayed_followup', 'npc_call_tutorial']) {
      assert.deepEqual(contract(type).variants[0].stages[0].contracts, []);
      assert.ok(!bindings.some(binding => binding.block === type));
    }
  });
});
