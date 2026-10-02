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
const actionOf = (state: any) => state.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
function workspaceFor(action: object) {
  registerAllBlocks(Blockly); const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
    TEXT: 'Root', PROJECT_ID: 'quest_metadata', MODULE_ID: 'main',
  }, inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Run' }, inputs: { ACTIONS: { block: action } } } } } }] } }, workspace);
  return workspace;
}
const node = (id: string) => generationContext.state.nodes.find(entry => entry.varName === id);
const primary = () => node(node(generationContext.state.rootVar).choices[0].targetVarName);
const emitted = () => generationContext.emitLua('metadata', { projectId: 'quest_metadata', moduleId: 'main' });

describe('Quest and linear node metadata fidelity', () => {
  it('uses a successful no-op default sequence and initializes related sequence blocks', () => {
    const workspace = workspaceFor({ type: 'npc_auto_sequence' });
    try {
      const sequence = workspace.getBlocksByType('npc_auto_sequence', false)[0];
      assert.equal(sequence.getFieldValue('BODY'), 'return 0');
      assert.match(sequence.getTooltip(), /Return 0 explicitly/);
      for (const type of ['npc_wait_until', 'npc_delayed_followup']) {
        const block = workspace.newBlock(type);
        assert.equal(block.type, type); assert.ok(block.getTooltip());
      }
      assert.match(generateWorkspaceLua(workspace, 'default-sequence'), /-- NPCC_SEQUENCE_HOOK_V1\n  return 0/);
    } finally { workspace.dispose(); }
  });
  it('keeps escaped identities and rejects empty mutation identities while retaining predicate drafts', () => {
    for (const QUEST_ID of ['', 'delivery"\\é\nnext']) for (const type of ['npc_quest_offer', 'npc_quest_offer_advanced',
      'npc_quest_start', 'npc_quest_set_step', 'npc_quest_complete', 'npc_quest_fail', 'npc_quest_require_status',
      'npc_quest_require_step', 'npc_cond_quest_status', 'npc_cond_quest_step']) {
      const predicate = type.startsWith('npc_cond_');
      const action = predicate ? { type: 'npc_if_condition', inputs: { COND: { block: { type, fields: { QUEST_ID } } } } }
        : { type, fields: { QUEST_ID } };
      const workspace = workspaceFor(action);
      try {
        if (QUEST_ID === '' && (predicate || type.startsWith('npc_quest_require_'))) {
          assert.throws(() => generateWorkspaceLua(workspace, 'empty-typed-read'), /INVALID_PERSISTENT_ARGUMENT/);
          const branch = workspace.getBlocksByType(predicate ? 'npc_if_condition' : type, false)[0];
          branch.data = JSON.stringify({ conditionProfile: 'legacy-v1' });
        }
        if (QUEST_ID === '' && !predicate && !type.startsWith('npc_quest_require_')) {
          assert.throws(() => generateWorkspaceLua(workspace, 'identity'), /QUEST_IDENTITY_REQUIRED/);
          continue;
        }
        const state = parseLuaToBlocklyState(generateWorkspaceLua(workspace, 'identity'));
        const imported = predicate ? actionOf(state).inputs.COND.block : actionOf(state);
        assert.equal(imported.type, type, type); assert.equal(imported.fields.QUEST_ID, QUEST_ID, type);
        workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
        const again = parseLuaToBlocklyState(generateWorkspaceLua(workspace, 'identity-again'));
        const repeated = predicate ? actionOf(again).inputs.COND.block : actionOf(again);
        assert.equal(repeated.fields.QUEST_ID, QUEST_ID, type);
      } finally { workspace.dispose(); }
    }
  });
  it('retains empty offer fields, step zero and internal node metadata through repeated Blockly reloads', () => {
    for (const type of ['npc_quest_offer', 'npc_quest_offer_advanced']) {
      const fields = { QUEST_ID: 'delivery', OFFER_TEXT: '', ACCEPT_LABEL: '', REFUSE_LABEL: '', STEP: 0 };
      const workspace = workspaceFor({ type, fields });
      try {
        generateWorkspaceLua(workspace, 'before');
        const first = primary(), menu = type === 'npc_quest_offer' ? first : node(first.reactions[0].target);
        const start = node(menu.choices[0].targetVarName);
        menu.ms = 17; menu.comment = 'Offer note';
        start.text = 'Custom start'; start.ms = 23; start.comment = 'Start note';
        if (type === 'npc_quest_offer_advanced') { first.text = 'Custom check'; first.ms = 29; first.comment = 'Check note'; }
        let source = emitted();
        for (let pass = 0; pass < 2; pass++) {
          const state = parseLuaToBlocklyState(source);
          assert.deepEqual(actionOf(state).fields, fields);
          workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
          source = generateWorkspaceLua(workspace, 'after');
          const restored = primary(), offer = type === 'npc_quest_offer' ? restored : node(restored.reactions[0].target);
          const accepted = node(offer.choices[0].targetVarName);
          assert.equal(offer.text, ''); assert.equal(offer.ms, 17); assert.equal(offer.comment, 'Offer note');
          assert.deepEqual(offer.choices.map(choice => choice.label), ['', '']);
          assert.deepEqual([accepted.text, accepted.ms, accepted.comment], ['Custom start', 23, 'Start note']);
          if (type === 'npc_quest_offer_advanced') assert.deepEqual([restored.text, restored.ms, restored.comment], ['Custom check', 29, 'Check note']);
        }
      } finally { workspace.dispose(); }
    }
  });

  it('retains objective identity, empty text, duration and its implicit menu ancestry', () => {
    const nested = { type: 'npc_say_menu', fields: { TEXT: 'Nested', MS: 0 }, inputs: { CHOICES: { block: {
      type: 'npc_goback', fields: { LABEL: 'Back to objective' },
    } } } };
    for (const next of [undefined, nested]) {
      const action: any = { type: 'npc_quest_objective', fields: { QUEST_ID: 'quest"\\é', TEXT: '' }, data: '{"nodeMs":0}' };
      if (next) action.next = { block: next };
      const workspace = workspaceFor(action);
      try {
        for (let pass = 0; pass < 2; pass++) {
          const source = generateWorkspaceLua(workspace, 'objective');
          const objective = primary();
          assert.equal(objective.text, ''); assert.equal(objective.ms, 0);
          if (next) assert.equal(node(objective.choices[0].targetVarName).choices[0].targetVarName, objective.varName);
          assert.deepEqual(generationContext.state.menuStack, []);
          const state = parseLuaToBlocklyState(source), restored = actionOf(state);
          assert.equal(restored.type, 'npc_quest_objective');
          assert.deepEqual(restored.fields, action.fields);
          assert.equal(JSON.parse(restored.data).nodeMs, 0);
          if (next) assert.equal(restored.next.block.type, 'npc_say_menu');
          else assert.equal(restored.next, undefined);
          workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
        }
      } finally { workspace.dispose(); }
    }
  });

  it('retains authored wait text and duration for every supported linear action family', () => {
    for (const type of ['npc_sqlite_get', 'npc_sqlite_set', 'npc_sqlite_increment', 'npc_memory_set', 'npc_memory_increment', 'npc_rep_add', 'npc_rep_set', 'npc_rep_reset',
      'npc_cooldown_set', 'npc_cooldown_clear', 'npc_stock_init', 'npc_stock_add', 'npc_stock_reset',
      'npc_flag_set', 'npc_world_set', 'npc_quest_start', 'npc_quest_set_step', 'npc_quest_complete',
      'npc_quest_fail', 'npc_quest_reward', 'npc_send_message', 'npc_set_conv_state', 'npc_auto_sequence']) {
      const workspace = workspaceFor({ type, next: { block: say('Complete') } });
      try {
        if (['npc_stock_init', 'npc_stock_add', 'npc_stock_reset'].includes(type)) {
          workspace.getBlocksByType(type, false)[0].setFieldValue(488, 'ITEM_TYPE');
        }
        if (type === 'npc_quest_reward') {
          const reward = workspace.getBlocksByType(type, false)[0];
          reward.setFieldValue('delivery', 'QUEST_ID'); reward.setFieldValue('delivery_reward', 'OPERATION_ID');
        }
        if (type.startsWith('npc_sqlite_')) {
          const table = workspace.newBlock('npc_sqlite_table');
          table.setFieldValue('CUSTOM', 'TABLE'); table.setFieldValue('player VARCHAR(255) PRIMARY KEY, value INTEGER', 'COLS');
          const action = workspace.getBlocksByType(type, false)[0];
          action.setFieldValue('CUSTOM', 'TABLE'); action.setFieldValue('VALUE', 'COL');
        }
        generateWorkspaceLua(workspace, 'before');
        primary().text = ''; primary().ms = 0;
        let source = emitted();
        for (let pass = 0; pass < 2; pass++) {
          const state = parseLuaToBlocklyState(source);
          assert.equal(actionOf(state).type, type, type);
          workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
          source = generateWorkspaceLua(workspace, 'after');
          assert.equal(primary().text, '', type); assert.equal(primary().ms, 0, type);
          assert.equal(node(primary().reactions[0].target).text, 'Complete', type);
        }
      } finally { workspace.dispose(); }
    }
  });

  it('rejects malformed objective metadata and unsupported objective routes', () => {
    const node = (name: string) => `local ${name} = luajava.newInstance(TextEntry, "${name}", 0)`;
    const wrap = (body: string) => `function create(dialogObject, bindings)\n${node('root')}\nfactory:setRootEntry(root)\n${body}\nend`;
    const marker = '-- NPCC_OBJECTIVE_V1 "delivery"\n';
    const objective = marker + node('objective') + '\nroot:add(objective, "Run")\n';
    const read = (body: string) => parseLuaToBlocklyState(wrap(body));
    for (const value of ['null', '3', '{}', '[]']) assert.throws(() => read('-- NPCC_OBJECTIVE_V1 ' + value), /INVALID_IMPORTED_OBJECTIVE/);
    assert.throws(() => read('-- NPCC_OBJECTIVE_V1 {'), SyntaxError);
    assert.throws(() => read(marker + marker + node('objective')), /INVALID_IMPORTED_OBJECTIVE/);
    assert.throws(() => read(marker), /UNATTACHED_IMPORTED_OBJECTIVE/);
    assert.throws(() => read(marker + '-- NPCC_MENU_V1 npc_say_menu\n' + node('objective')), /CONFLICTING_IMPORTED_NODE_METADATA/);
    assert.throws(() => parseLuaToBlocklyState(wrap('').replace(node('root'), marker + node('root'))), /UNSUPPORTED_ROOT_OBJECTIVE/);
    assert.throws(() => read(objective + 'objective:add(root,"Back")'), /UNREPRESENTABLE_OBJECTIVE_BACK_LINK/);
    assert.throws(() => read(objective + 'objective:add(root,"A")\nobjective:add(root,"B")'), /INVALID_IMPORTED_OBJECTIVE_CHOICES/);
    const hook = 'function effect(dialogObject)\nreturn 0\nend\n';
    assert.throws(() => parseLuaToBlocklyState(hook + wrap(objective + 'local h = luajava.newInstance(HookLua,"effect",{})\nobjective:setHook(h)')), /HOOKED_IMPORTED_OBJECTIVE/);
    const shared = marker + node('objective') + '\n' + node('endNode') + '\nobjective:add(endNode,"Continue")\nroot:add(endNode,"End")\n';
    assert.throws(() => read(shared + Array(5000).fill('root:add(objective,"Run")').join('\n')), /rendered choice limit/);
    const child = { type: 'unknown', getInputTargetBlock: () => null, getFieldValue: () => null };
    assert.throws(() => generationContext.processActionBlock({ type: 'npc_quest_objective', getFieldValue: () => undefined,
      getNextBlock: () => child, getInputTargetBlock: () => null }, 'root'), /UNSUPPORTED_OBJECTIVE_CONTINUATION/);
    assert.deepEqual(generationContext.state.menuStack, []);
  });

  it('preserves objective Continue labels, disabled buttons and editable Say fields', () => {
    const workspace = workspaceFor({ type: 'npc_quest_objective', fields: { QUEST_ID: '' },
      data: '{"continueLabel":"","continueDisabled":true}', next: { block: say('Next') } });
    try {
      const state = parseLuaToBlocklyState(generateWorkspaceLua(workspace, 'disabled-continue'));
      const restored = actionOf(state), metadata = JSON.parse(restored.data);
      assert.equal(metadata.continueLabel, ''); assert.equal(metadata.continueDisabled, true);
      workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
      generateWorkspaceLua(workspace, 'disabled-again');
      assert.equal(primary().choices[0].disabled, true);
      const spoken = workspace.getBlocksByType('npc_say', false)[0];
      spoken.data = '{"waitText":"stale","waitMs":99}'; spoken.setFieldValue('Edited', 'TEXT');
      const child = workspace.newBlock('npc_say'); child.setFieldValue('Final', 'TEXT');
      spoken.nextConnection.connect(child.previousConnection);
      generateWorkspaceLua(workspace, 'edited');
      assert.equal(node(primary().choices[0].targetVarName).text, 'Edited');
    } finally { workspace.dispose(); }
  });

  it('keeps sequence source, literal semicolons, comments and bound arguments in LF/CRLF imports', () => {
    const body = 'local text = "left;right"\nif true then\ntext = text .. "!"\nend\n-- keep this ; comment\nreturn value';
    const workspace = workspaceFor({ type: 'npc_auto_sequence', fields: { NAME: 'literal', BODY: body },
      data: '{"parameterNames":["value"],"hookArguments":["0"]}', next: { block: say('Done') } });
    try {
      const original = generateWorkspaceLua(workspace, 'sequence');
      for (const legacy of [false, true]) for (const lineEnding of ['\n', '\r\n']) {
        const source = (legacy ? original.replace('  -- NPCC_SEQUENCE_HOOK_V1\n', '') : original).replace(/\n/g, lineEnding);
        const state = parseLuaToBlocklyState(source), sequence = actionOf(state);
        assert.equal(sequence.type, 'npc_auto_sequence');
        assert.equal(sequence.fields.BODY.replace(/\r\n/g, '\n'), body);
        assert.deepEqual(JSON.parse(sequence.data).parameterNames, ['value']);
        assert.deepEqual(JSON.parse(sequence.data).hookArguments, ['0']);
        workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
        const regenerated = generateWorkspaceLua(workspace, 'sequence-after');
        assert.match(regenerated, /local text = "left;right"/);
        assert.match(regenerated, /-- keep this ; comment\r?\nreturn value/);
      }
    } finally { workspace.dispose(); }
  });

  it('keeps disabled custom source inside safe comments and restores it without execution', () => {
    const body = 'local text = " ]] ]=] "\n--[[ inner comment ]]\nerror("must stay disabled")\nreturn 0';
    const workspace = workspaceFor({ type: 'npc_auto_sequence', enabled: false, fields: { NAME: 'disabled', BODY: body } });
    try {
      const source = generateWorkspaceLua(workspace, 'disabled-sequence');
      assert.match(source, /--\[==\[ DISABLED/);
      const state = parseLuaToBlocklyState(source), action = actionOf(state);
      assert.equal(action.enabled, false); assert.equal(action.fields.BODY, body);
      workspace.clear(); Blockly.serialization.workspaces.load(state, workspace);
      assert.match(generateWorkspaceLua(workspace, 'disabled-again'), /--\[==\[ DISABLED/);
    } finally { workspace.dispose(); }
  });
});
