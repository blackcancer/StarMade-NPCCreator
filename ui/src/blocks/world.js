// blocks/world.js — Blockly block definitions
import { resultInputsMixin } from '../resultRoutes.js';

export function registerWorldBlocks(Blockly) {

Blockly.Blocks['npc_paid_activate'] = {
  saveExtraState() { return this.graphPending_ === true ? { graphPending: true } : null; },
  loadExtraState(state) {
    if (!state || state.graphPending !== true || Object.keys(state).length !== 1) throw new Error('INVALID_PAID_CONFIRMATION_PRESENTATION');
    if (this.graphPending_ === true) return;
    if (this.inputList.some(input => input.connection?.isConnected())) throw new Error('CONNECTED_PAID_CONFIRMATION_PRESENTATION');
    this.removeInput('PENDING_TEXT'); this.removeInput('CONFIRM_LABEL');
    this.appendStatementInput('PENDING').setCheck(null).appendField('Confirmation text');
    this.graphPending_ = true;
  },
  init() {
    this.appendDummyInput().appendField('Paid activation')
      .appendField(new Blockly.FieldNumber(5000, 0, Number.MAX_SAFE_INTEGER, 1), 'PRICE');
    this.appendDummyInput().appendField('X').appendField(new Blockly.FieldNumber(0, -2147483648, 2147483647, 1), 'X')
      .appendField('Y').appendField(new Blockly.FieldNumber(0, -2147483648, 2147483647, 1), 'Y')
      .appendField('Z').appendField(new Blockly.FieldNumber(0, -2147483648, 2147483647, 1), 'Z')
      .appendField(new Blockly.FieldDropdown([['ON', 'true'], ['OFF', 'false']]), 'STATE');
    this.appendDummyInput('PENDING_TEXT').appendField('Confirmation text')
      .appendField(new Blockly.FieldTextInput('Activation pending. Continue to check again; no additional payment.'), 'PENDING_TEXT');
    this.appendDummyInput('CONFIRM_LABEL').appendField('Continue')
      .appendField(new Blockly.FieldTextInput('Continue'), 'CONFIRM_LABEL');
    this.appendStatementInput('SUCCESS').appendField('✅ Success →');
    this.appendStatementInput('ALREADY_ACTIVE').appendField('Return 1 (optional) →');
    this.appendStatementInput('REFUSED').appendField('❌ Refunded →');
    this.appendStatementInput('NO_CREDITS').appendField('❌ Not enough credits →');
    this.setPreviousStatement(true, null);
    this.setColour('#283593');
    this.setTooltip('PAID ACTIVATION\nJournal one payment and confirm the target state before completion.\nContinue checks the same operation without another debit. Uncertain effects require reconciliation. Native doors open with OFF.');
  }
};

// ── WORLD — simple actions ─────────────────────────────────────────────────────

Blockly.Blocks['npc_activate_block'] = {
  ...resultInputsMixin,
  init() {
    this.appendDummyInput()
      .appendField('⚡ Activate Block X')
      .appendField(new Blockly.FieldNumber(0), 'X')
      .appendField('Y').appendField(new Blockly.FieldNumber(0), 'Y')
      .appendField('Z').appendField(new Blockly.FieldNumber(0), 'Z')
      .appendField(new Blockly.FieldDropdown([
        ['ON', 'true'], ['OFF', 'false'], ['Toggle', 'toggle'],
      ]), 'STATE');
    this.appendValueInput('X_VAR').setCheck(null).appendField('X var');
    this.appendValueInput('Y_VAR').setCheck(null).appendField('Y var');
    this.appendValueInput('Z_VAR').setCheck(null).appendField('Z var');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#283593');
    this.setTooltip('ACTIVATE BLOCK\nToggle or set a block switch at coordinates X, Y, Z.\nUse Lua variable blocks to pass dynamic coordinates.');
  }
};

Blockly.Blocks['npc_move_to'] = {
  ...resultInputsMixin,
  init() {
    this.appendDummyInput()
      .appendField('🚶 Request NPC movement X')
      .appendField(new Blockly.FieldNumber(0), 'X')
      .appendField('Y').appendField(new Blockly.FieldNumber(0), 'Y')
      .appendField('Z').appendField(new Blockly.FieldNumber(0), 'Z');
    this.appendValueInput('X_VAR').setCheck(null).appendField('X var');
    this.appendValueInput('Y_VAR').setCheck(null).appendField('Y var');
    this.appendValueInput('Z_VAR').setCheck(null).appendField('Z var');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#283593');
    this.setTooltip('REQUEST NPC MOVEMENT\nRequest a path to block coordinates X, Y, Z.\nThe native method returns -1 even after scheduling. The next action runs immediately; arrival is not confirmed.');
  }
};

Blockly.Blocks['npc_destroy_ship'] = {
  ...resultInputsMixin,
  init() {
    this.appendDummyInput()
      .appendField('💥 DANGER: Delete Entity UID Prefix')
      .appendField(new Blockly.FieldTextInput('ENTITY_SHIP_target'), 'UID');
    this.appendStatementInput('SUCCESS').setCheck(null).appendField('✅ Destroyed →');
    this.appendStatementInput('FAIL')   .setCheck(null).appendField('❌ Not found →');
    this.setPreviousStatement(true, null);
    this.setColour('#283593');
    this.setTooltip('DANGEROUS PREFIX DELETION\nRequest permanent deletion of the first matching entity in the player sector.\nThe selector is a nonempty UID prefix, NOT an exact ID. A successful return is 1, not 0.');
  }
};

Blockly.Blocks['npc_give_gravity'] = {
  ...resultInputsMixin,
  init() {
    this.appendDummyInput()
      .appendField('🌍 Set Player Gravity')
      .appendField(new Blockly.FieldDropdown([['ON', 'true'], ['OFF', 'false']]), 'STATE');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#283593');
    this.setTooltip('GIVE GRAVITY\nEnable or disable personal gravity for the player.');
  }
};

Blockly.Blocks['npc_call_tutorial'] = {
  ...resultInputsMixin,
  init() {
    this.appendDummyInput()
      .appendField('📖 Legacy Tutorial (unsupported)')
      .appendField(new Blockly.FieldTextInput('intro_tutorial'), 'NAME');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#283593');
    this.setTooltip('LEGACY TUTORIAL\nStarMade 0.304.7 no longer runs legacy tutorials. Active export is blocked; disabled blocks remain editable.');
  }
};

}
