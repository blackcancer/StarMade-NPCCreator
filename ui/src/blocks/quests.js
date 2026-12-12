// blocks/quests.js — Blockly block definitions
import { resultInputsMixin } from '../resultRoutes.js';

export function registerQuestsBlocks(Blockly) {

Blockly.Blocks['npc_campaign_transition'] = {
  ...resultInputsMixin,
  saveExtraState() {
    const state = resultInputsMixin.saveExtraState.call(this);
    return this.campaignRoot_ === true ? { ...state, campaignRoot: true } : state;
  },
  loadExtraState(state) {
    if (state?.campaignRoot !== undefined && state.campaignRoot !== true) throw new Error('INVALID_CAMPAIGN_ROOT_PRESENTATION');
    if (state?.campaignRoot === true && this.previousConnection?.isConnected()) throw new Error('CONNECTED_CAMPAIGN_ROOT');
    resultInputsMixin.loadExtraState.call(this, state);
    if (state.campaignRoot === true && this.campaignRoot_ !== true) {
      this.setPreviousStatement(false);
      this.appendDummyInput('ROOT_TEXT').appendField('💬 Greeting').appendField(new Blockly.FieldTextInput(''), 'TEXT');
      this.appendDummyInput('ROOT_DURATION').appendField('Show for (ms)').appendField(new Blockly.FieldNumber(0, 0, Number.MAX_SAFE_INTEGER, 1), 'MS');
      this.appendDummyInput('ROOT_SCOPE').appendField('Persistent project ID').appendField(new Blockly.FieldTextInput(''), 'PROJECT_ID')
        .appendField('module ID').appendField(new Blockly.FieldTextInput(''), 'MODULE_ID');
      this.appendStatementInput('CHOICES').setCheck(['npc_choice', 'npc_goback']).appendField('Choices');
      this.campaignRoot_ = true;
    }
  },
  init() {
    this.appendDummyInput().appendField('Campaign transition');
    this.appendDummyInput().appendField('Central quest reference')
      .appendField(new Blockly.FieldTextInput('quest-reference'), 'QUEST_REF');
    this.appendDummyInput().appendField('Transition reference')
      .appendField(new Blockly.FieldTextInput('transition-reference'), 'TRANSITION_REF');
    this.appendStatementInput('SUCCESS').setCheck(null).appendField('Committed / replay →');
    this.appendStatementInput('FAIL').setCheck(null).appendField('Refused before effects →');
    this.setPreviousStatement(true, null);
    this.setColour('#b71c1c');
    this.setTooltip('CAMPAIGN TRANSITION\nReferences a central quest and transition by stable ID. Requires the complete business project.\n0 = committed or replay; 1 = refused before effects. Ambiguous effects stop for reconciliation.\nRules and storage owners are defined once in the central project, not copied into this block.');
  }
};

// ── QUESTS — mix simple + multi-result ─────────────────────────────────────────

Blockly.Blocks['npc_quest_offer_advanced'] = {
  saveExtraState() { return this.graphStatus_ === true ? { graphStatus: true } : null; },
  loadExtraState(state) {
    if (!state || state.graphStatus !== true || Object.keys(state).length !== 1) throw new Error('INVALID_QUEST_STATUS_PRESENTATION');
    if (this.graphStatus_ === true) return;
    if (this.inputList.some(input => input.connection?.isConnected())) throw new Error('CONNECTED_QUEST_STATUS_PRESENTATION');
    for (const name of ['OFFER_TEXT', 'ACCEPT_LABEL', 'REFUSE_LABEL', 'STEP', 'ACCEPTED', 'REFUSED']) this.removeInput(name);
    this.appendStatementInput('OFFER').setCheck(null).appendField('Offer →');
    this.graphStatus_ = true;
    this.setTooltip('QUEST STATUS ROUTING\nReads persistent quest status only: 0 = offer, 1 = active, 2 = complete.\nThe referenced menu and quest-start action remain separate editable graph nodes.');
  },
  init() {
    this.appendDummyInput()
      .appendField('📜 Advanced Quest Offer')
      .appendField(new Blockly.FieldTextInput('intro_delivery'), 'QUEST_ID');
    this.appendDummyInput('OFFER_TEXT')
      .appendField('Offer text')
      .appendField(new Blockly.FieldTextInput('Will you take this mission?'), 'OFFER_TEXT');
    this.appendDummyInput('ACCEPT_LABEL')
      .appendField('Accept label')
      .appendField(new Blockly.FieldTextInput('Yes, I will do it!'), 'ACCEPT_LABEL');
    this.appendDummyInput('REFUSE_LABEL')
      .appendField('Refuse label')
      .appendField(new Blockly.FieldTextInput('Not now.'), 'REFUSE_LABEL');
    this.appendDummyInput('STEP')
      .appendField('Initial step')
      .appendField(new Blockly.FieldNumber(1, 0, 2147483647, 1), 'STEP');
    this.appendStatementInput('ACCEPTED').setCheck(null).appendField('✅ Accepted →');
    this.appendStatementInput('REFUSED').setCheck(null).appendField('❌ Refused →');
    this.appendStatementInput('ALREADY_ACTIVE').setCheck(null).appendField('⏳ Already active →');
    this.appendStatementInput('ALREADY_COMPLETE').setCheck(null).appendField('🏁 Already complete →');
    this.setPreviousStatement(true, null);
    this.setColour('#b71c1c');
    this.setTooltip('ADVANCED QUEST OFFER\nChecks the persistent quest state before offering.\nRoutes: none = offer, active = already active branch, complete = already complete branch.\nAccept and Refuse labels customizable.');
  }
};

Blockly.Blocks['npc_quest_offer'] = {
  init() {
    this.appendDummyInput()
      .appendField('📜 Quest Offer')
      .appendField(new Blockly.FieldTextInput('intro_delivery'), 'QUEST_ID');
    this.appendDummyInput()
      .appendField('Offer text')
      .appendField(new Blockly.FieldTextInput('Will you take this mission?'), 'OFFER_TEXT');
    this.appendDummyInput()
      .appendField('Accept label')
      .appendField(new Blockly.FieldTextInput('Yes, I will do it!'), 'ACCEPT_LABEL');
    this.appendDummyInput()
      .appendField('Refuse label')
      .appendField(new Blockly.FieldTextInput('Not now.'), 'REFUSE_LABEL');
    this.appendDummyInput()
      .appendField('Initial step')
      .appendField(new Blockly.FieldNumber(1, 0, 2147483647, 1), 'STEP');
    this.appendStatementInput('ACCEPTED').setCheck(null).appendField('✅ Accepted →');
    this.appendStatementInput('REFUSED') .setCheck(null).appendField('❌ Refused →');
    this.setPreviousStatement(true, null);
    this.setColour('#b71c1c');
    this.setTooltip('QUEST OFFER\nPresent a quest to the player with Accept / Refuse choices.\nSets quest status to active when accepted.');
  }
};

// Quest mutations continue only after a confirmed state update.
Blockly.Blocks['npc_quest_start'] = {
  init() {
    this.appendDummyInput()
      .appendField('📜 Quest Start')
      .appendField(new Blockly.FieldTextInput('intro_delivery'), 'QUEST_ID')
      .appendField('step')
      .appendField(new Blockly.FieldNumber(1, 0, 2147483647, 1), 'STEP');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#b71c1c');
    this.setTooltip('QUEST START\nStart a new persistent quest instance, or retain the current active one.\nRepeated callbacks do not restart the quest. Does NOT offer a choice.');
  }
};

Blockly.Blocks['npc_quest_set_step'] = {
  init() {
    this.appendDummyInput()
      .appendField('📜 Quest Set Step')
      .appendField(new Blockly.FieldTextInput('intro_delivery'), 'QUEST_ID')
      .appendField('step')
      .appendField(new Blockly.FieldNumber(2, 0, 2147483647, 1), 'STEP');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#b71c1c');
    this.setTooltip('QUEST SET STEP\nAdvance an active quest to a specific step number.');
  }
};

Blockly.Blocks['npc_quest_require_status'] = {
  ...resultInputsMixin,
  init() {
    this.appendDummyInput()
      .appendField('📜 Require Quest Status')
      .appendField(new Blockly.FieldTextInput('intro_delivery'), 'QUEST_ID')
      .appendField('is')
      .appendField(new Blockly.FieldDropdown([
        ['none', 'none'], ['active', 'active'], ['complete', 'complete'], ['failed', 'failed'],
      ]), 'STATUS');
    this.appendStatementInput('THEN').setCheck(null).appendField('✅ Then →');
    this.appendStatementInput('ELSE').setCheck(null).appendField('❌ Else →');
    this.setPreviousStatement(true, null);
    this.setColour('#b71c1c');
    this.setTooltip('QUEST REQUIRE STATUS\nBranch based on the current persistent quest status.\nStatuses: none, active, complete, failed.');
  }
};

Blockly.Blocks['npc_quest_require_step'] = {
  ...resultInputsMixin,
  init() {
    this.appendDummyInput()
      .appendField('📜 Require Quest Step')
      .appendField(new Blockly.FieldTextInput('intro_delivery'), 'QUEST_ID')
      .appendField('step')
      .appendField(new Blockly.FieldDropdown([['=', '=='], ['≥', '>='], ['>', '>'], ['≤', '<='], ['<', '<']]), 'OP')
      .appendField(new Blockly.FieldNumber(1), 'STEP');
    this.appendStatementInput('THEN').setCheck(null).appendField('✅ Then →');
    this.appendStatementInput('ELSE').setCheck(null).appendField('❌ Else →');
    this.setPreviousStatement(true, null);
    this.setColour('#b71c1c');
    this.setTooltip('QUEST REQUIRE STEP\nBranch based on the persistent quest step number.\nOperators: = >= > <= <');
  }
};

Blockly.Blocks['npc_quest_objective'] = {
  init() {
    this.appendDummyInput()
      .appendField('📜 Quest Objective')
      .appendField(new Blockly.FieldTextInput('intro_delivery'), 'QUEST_ID');
    this.appendDummyInput()
      .appendField('Text')
      .appendField(new Blockly.FieldTextInput('Objective updated: deliver the cargo.'), 'TEXT');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#b71c1c');
    this.setTooltip('QUEST OBJECTIVE\nShow an objective / journal text to the player and continue.\nNo persistent state is written — purely informational.');
  }
};

Blockly.Blocks['npc_quest_reward'] = {
  init() {
    this.appendDummyInput()
      .appendField('Quest ID')
      .appendField(new Blockly.FieldTextInput(''), 'QUEST_ID')
      .appendField('Reward operation ID')
      .appendField(new Blockly.FieldTextInput(''), 'OPERATION_ID');
    this.appendDummyInput()
      .appendField('🎁 Quest Reward')
      .appendField(new Blockly.FieldTextInput('Reward received!'), 'SUCCESS');
    this.appendDummyInput()
      .appendField('Credits')
      .appendField(new Blockly.FieldNumber(0, 0, Number.MAX_SAFE_INTEGER, 1), 'CREDITS');
    this.appendDummyInput()
      .appendField('Item type')
      .appendField(new Blockly.FieldNumber(0, 0, 32767, 1), 'ITEM')
      .appendField('×')
      .appendField(new Blockly.FieldNumber(0, 0, 2147483647, 1), 'COUNT');
    this.appendDummyInput()
      .appendField('Reputation NPC')
      .appendField(new Blockly.FieldTextInput('guild'), 'NPC_ID')
      .appendField('delta')
      .appendField(new Blockly.FieldNumber(0, -2147483648, 2147483647, 1), 'REP_DELTA');
    this.appendDummyInput()
      .appendField('Set flag')
      .appendField(new Blockly.FieldTextInput(''), 'FLAG_NAME')
      .appendField(new Blockly.FieldDropdown([['true', 'true'], ['false', 'false']]), 'FLAG_VALUE');
    this.appendStatementInput('FAIL').setCheck(null).appendField('❌ Reward refused →');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#b71c1c');
    this.setTooltip('QUEST REWARD\nRequires explicit quest and reward operation IDs. Once per quest instance, including after reopening.\nCredits, items, reputation and flags commit only after confirmed delivery.\nFull inventory follows Refused; ambiguous delivery stops for reconciliation.');
  }
};

Blockly.Blocks['npc_quest_complete'] = {
  init() {
    this.appendDummyInput()
      .appendField('📜 Quest Complete')
      .appendField(new Blockly.FieldTextInput('intro_delivery'), 'QUEST_ID');
    this.appendDummyInput()
      .appendField('Reward credits')
      .appendField(new Blockly.FieldNumber(0, 0, Number.MAX_SAFE_INTEGER, 1), 'REWARD_CREDITS');
    this.appendDummyInput()
      .appendField('Reward item type')
      .appendField(new Blockly.FieldNumber(0, 0, 32767, 1), 'REWARD_ITEM')
      .appendField('×')
      .appendField(new Blockly.FieldNumber(0, 0, 2147483647, 1), 'REWARD_COUNT');
    this.appendStatementInput('FAIL').setCheck(null).appendField('❌ Reward refused →');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#b71c1c');
    this.setTooltip('QUEST COMPLETE\nComplete the current instance only after confirming its optional reward.\nRepeated callbacks and reopening cannot grant again.\nFull inventory leaves the quest active; ambiguous effects require reconciliation.');
  }
};

Blockly.Blocks['npc_quest_fail'] = {
  init() {
    this.appendDummyInput()
      .appendField('📜 Quest Fail')
      .appendField(new Blockly.FieldTextInput('intro_delivery'), 'QUEST_ID');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour('#b71c1c');
    this.setTooltip('QUEST FAIL\nMark the quest as failed in the HSQLDB table.');
  }
};

}
