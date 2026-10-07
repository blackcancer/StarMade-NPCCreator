// blocks/sequences.js — Blockly block definitions
import { appendCustomEffectFields } from './customEffect.js';

export function registerSequencesBlocks(Blockly) {

// ── SEQUENCES ──────────────────────────────────────────────────────────────────

Blockly.Blocks['npc_auto_sequence'] = {
  init() {
    this.appendDummyInput()
      .appendField('▶ Sequence')
      .appendField(new Blockly.FieldTextInput('mySequence'), 'NAME');
    this.appendDummyInput()
      .appendField('Lua body (return 0)')
      .appendField(new Blockly.FieldTextInput('return 0'), 'BODY');
    appendCustomEffectFields(this, Blockly);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#546e7a');
    this.setTooltip('AUTO SEQUENCE\nRun a custom Lua body once, then advance on integer result 0.\nReturn 0 explicitly. Source, strings and comments are preserved; this is not a background scheduler.');
  }
};

Blockly.Blocks['npc_wait_until'] = {
  init() {
    this.appendValueInput('COND').setCheck('npc_condition').appendField('⏳ Wait until');
    this.appendDummyInput().appendField('Wait profile')
      .appendField(new Blockly.FieldDropdown([['Legacy draft — export blocked', 'legacy-v1'], ['Bounded — pinned native profile', 'bounded-v1']]), 'WAIT_PROFILE');
    this.appendDummyInput().appendField('Observation interval (ms)')
      .appendField(new Blockly.FieldTextInput('100'), 'INTERVAL_MS')
      .appendField('Timeout (ms)').appendField(new Blockly.FieldTextInput('30000'), 'TIMEOUT_MS');
    this.appendDummyInput()
      .appendField('Waiting text')
      .appendField(new Blockly.FieldTextInput('Please wait...'), 'WAIT');
    this.appendStatementInput('DONE').setCheck(null).appendField('✅ Done →');
    this.appendStatementInput('TIMEOUT').setCheck(null).appendField('Timeout →');
    this.appendStatementInput('FAILURE').setCheck(null).appendField('Failure →');
    this.appendStatementInput('CANCELLED').setCheck(null).appendField('Cancelled →');
    this.setPreviousStatement(true, null);
    this.setColour('#546e7a');
    this.setTooltip('WAIT UNTIL\nBounded waits require a typed boolean condition, a positive interval and timeout, and four terminal paths.\nCancellation is explicit or caused by owner loss. Closing notification alone does not cancel.\nMemory only: no background or restart continuation. Requires installed ByteBuddy, Java 9+ private class definition and the pinned private ABI; lifecycle qualification is incomplete.\nLegacy drafts stay blocked; their extra terminal paths are not executed.');
  }
};

// ── DELAYED FOLLOW-UP ───────────────────────────────────────────────────────────
// Trigger an action only after an async condition becomes true (e.g. NPC reached position)

Blockly.Blocks['npc_delayed_followup'] = {
  init() {
    this.appendValueInput('CONDITION').setCheck('npc_condition').appendField('⏳ Delayed: when');
    this.appendDummyInput()
      .appendField('then run hook')
      .appendField(new Blockly.FieldTextInput('myFollowUpFunc'), 'FOLLOWUP_HOOK');
    this.appendDummyInput()
      .appendField('Lua body (return int)')
      .appendField(new Blockly.FieldTextInput('return 0'), 'FOLLOWUP_BODY');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#6a0032');
    this.setTooltip(
      'DELAYED FOLLOW-UP\nRegister a hook that fires asynchronously once a condition becomes true.\n\n' +
      'Uses: dialogObject:addDelayedConditionFollowUpHook()\n' +
      'Example: move NPC to position, then trigger a follow-up action once arrived.\n' +
      'The condition is re-evaluated each server tick until true.'
    );
  }
};

}
