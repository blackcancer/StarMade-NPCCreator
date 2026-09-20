import assert from 'node:assert/strict';
import { DialogNode } from '../src/core/DialogNode.js';
import { ScriptDefinition } from '../src/core/ScriptDefinition.js';
import { LuaEmitter } from '../src/emitter/LuaEmitter.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';

function importedCondition(expression: string, marker = '') {
  const script = new ScriptDefinition({ name: 'condition-import' });
  const body = marker
    ? [`-- ${marker}`, `local _cond = ${expression}`, 'if _cond then return 0 end', 'return -1']
    : [`if ${expression} then return 0 end`, 'return -1'];
  const node = new DialogNode('check', 'Waiting').setHook({ funcName: 'ifConditionHook_sample', body });
  node.addReaction(0, new DialogNode('yes', 'Accepted')).addReaction(-1, new DialogNode('no', 'Rejected'));
  script.root = new DialogNode('root', 'Root').addChoice('Check', node);
  return parseLuaToBlocklyState(LuaEmitter.emit(script)).blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
}

const custom = (expression: string) => ({ type: 'npc_cond_custom', fields: { EXPR: expression } });

describe('Condition import preserves the executable predicate', () => {
  const cases: Array<[string, string, Record<string, unknown>]> = [
    ['dialogObject:getEntity():getCredits() >= 10', 'npc_cond_player_value', { VALUE_TYPE: 'credits', OP: '>=', VALUE: 10 }],
    ['dialogObject:getEntity():getHealth() < 12.5', 'npc_cond_player_value', { VALUE_TYPE: 'health', OP: '<', VALUE: 12.5 }],
    ['dialogObject:getEntity():getMaxHealth() == 100', 'npc_cond_player_value', { VALUE_TYPE: 'maxHealth', OP: '==', VALUE: 100 }],
    ['dialogObject:getEntity():getFactionId() ~= -1', 'npc_cond_player_value', { VALUE_TYPE: 'factionId', OP: '~=', VALUE: -1 }],
    ['dialogObject:getEntity():getCurrentSectorId() <= 42', 'npc_cond_player_value', { VALUE_TYPE: 'sectorId', OP: '<=', VALUE: 42 }],
    ['dialogObject:getEntity():isCreativeModeEnabled() == false', 'npc_cond_flag', { FLAG: 'creative', EXPECT: 'false' }],
    ['dialogObject:isConverationPartnerInTeam() == true', 'npc_cond_flag', { FLAG: 'inTeam', EXPECT: 'true' }],
    ['dialogObject:isAtBlock(-1, 2, -3)', 'npc_cond_is_at_block', { X: -1, Y: 2, Z: -3 }],
    ['_dbGetPlayerValue("t", "c", dialogObject:getOwnName(), 7) > 9', 'npc_cond_sqlite_value', { TABLE: 't', COL: 'c', DEFAULT: '7', OP: '>', VALUE: '9' }],
    ['_dbGetPlayerNumber("t", "c", dialogObject:getOwnName(), -2.5) >= 8.5', 'npc_cond_sqlite_number', { TABLE: 't', COL: 'c', DEFAULT: -2.5, OP: '>=', VALUE: 8.5 }],
    ['_dbGetPlayerText("t", "c", dialogObject:getOwnName(), "") ~= "ready"', 'npc_cond_sqlite_text', { TABLE: 't', COL: 'c', DEFAULT: '', OP: '~=', VALUE: 'ready' }],
    ['_dbHasPlayerRow("t", dialogObject:getOwnName()) == false', 'npc_cond_sqlite_exists', { TABLE: 't', EXPECT: 'false' }],
    ['_memGetNumber(dialogObject:getOwnName(), "k", 3) <= 8', 'npc_cond_memory_number', { KEY: 'k', DEFAULT: 3, OP: '<=', VALUE: 8 }],
    ['_memGetText(dialogObject:getOwnName(), "k", "d") == "v"', 'npc_cond_memory_text', { KEY: 'k', DEFAULT: 'd', OP: '==', VALUE: 'v' }],
    ['_memHas(dialogObject:getOwnName(), "k") == true', 'npc_cond_memory_exists', { KEY: 'k', EXPECT: 'true' }],
    ['_questStatus(dialogObject:getOwnName(), "q") == "active"', 'npc_cond_quest_status', { QUEST_ID: 'q', STATUS: 'active' }],
    ['_questStep(dialogObject:getOwnName(), "q") > 3', 'npc_cond_quest_step', { QUEST_ID: 'q', OP: '>', STEP: 3 }],
    ['_memGetText(dialogObject:getOwnName(), "quest:q:status", "") == "complete"', 'npc_cond_quest_status', { QUEST_ID: 'q', STATUS: 'complete' }],
    ['_memGetNumber(dialogObject:getOwnName(), "quest:q:step", 0) == 4', 'npc_cond_quest_step', { QUEST_ID: 'q', OP: '==', STEP: 4 }],
  ];
  for (const [expression, type, fields] of cases) {
    it(expression, () => {
      const action = importedCondition(expression);
      assert.equal(action.type, 'npc_if_condition');
      assert.deepEqual(action.inputs.COND.block, { type, fields });
      assert.equal(action.inputs.THEN.block.fields.TEXT, 'Accepted');
      assert.equal(action.inputs.ELSE.block.fields.TEXT, 'Rejected');
      const current = importedCondition(expression.replaceAll('dialogObject:getOwnName()', '_playerKey(dialogObject)'));
      assert.deepEqual(current.inputs.COND.block, { type, fields });
    });
  }

  it('preserves Lua precedence: not, then and, then or', () => {
    const result = importedCondition('not A and B or C').inputs.COND.block;
    assert.deepEqual(result, {
      type: 'npc_cond_or', inputs: {
        A: { block: { type: 'npc_cond_and', inputs: {
          A: { block: { type: 'npc_cond_not', inputs: { COND: { block: custom('A') } } } }, B: { block: custom('B') },
        } } }, B: { block: custom('C') },
      },
    });
    assert.equal(importedCondition('(A or B) and C').inputs.COND.block.type, 'npc_cond_and');
    assert.equal(importedCondition('A or B and C').inputs.COND.block.inputs.B.block.type, 'npc_cond_and');
  });

  it('does not treat parentheses or boolean operators inside strings as syntax', () => {
    for (const expression of ['value == "( or and )"', 'value == "\\\\"', 'value == "\\\" and literal"', "value == ' or '"]) {
      assert.deepEqual(importedCondition('( ' + expression + ' )').inputs.COND.block, custom(expression));
    }
    assert.equal(importedCondition('(A) and (B)').inputs.COND.block.type, 'npc_cond_and');
    assert.deepEqual(importedCondition('(((true)))').inputs.COND.block, custom('true'));
  });

  it('imports the legacy marked if/wait format without dropping the predicate', () => {
    const markedIf = importedCondition('dialogObject:getEntity() ~= nil and dialogObject:getEntity():getCredits() > 0', 'NPCC_IF_CONDITION');
    assert.equal(markedIf.type, 'npc_if_condition');
    assert.equal(markedIf.inputs.COND.block.type, 'npc_cond_player_value');
    const wait = importedCondition('not false', 'NPCC_WAIT_UNTIL');
    assert.equal(wait.type, 'npc_wait_until');
    assert.equal(wait.inputs.COND.block.type, 'npc_cond_not');
    assert.equal(wait.fields.WAIT, 'Waiting');
  });

  it('rejects empty and excessively nested conditions with explicit errors', () => {
    assert.throws(() => importedCondition('()', 'NPCC_IF_CONDITION'), /Empty imported condition/);
    assert.throws(() => importedCondition('not '.repeat(66) + 'true'), /Condition nesting exceeds 64/);
    assert.equal(importedCondition('not '.repeat(64) + 'true').inputs.COND.block.type, 'npc_cond_not');
  });
});
