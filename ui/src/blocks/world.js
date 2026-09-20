// blocks/world.js — Blockly block definitions
import { resultInputsMixin } from '../resultRoutes.js';

export function registerWorldBlocks(Blockly) {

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
      .appendField('📖 Start Tutorial')
      .appendField(new Blockly.FieldTextInput('intro_tutorial'), 'NAME');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#283593');
    this.setTooltip('CALL TUTORIAL\nTrigger a StarMade tutorial step by name.');
  }
};

}
