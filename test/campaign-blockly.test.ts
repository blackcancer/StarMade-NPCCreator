/** Independent authoring/compilation assertions on real Blockly reference blocks. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { dialogueFromVisualAuthoring } from '../src/core/DialogueAuthoringContext.js';
import { compileDialogue } from '../src/core/DialogueIR.js';
import { projectDialogueIR } from '../src/project/NpcProject.js';
import { decodeDialogueCampaignBundle } from '../src/core/DialogueCampaigns.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace, validateAndCompileWorkspace, generateWorkspaceLua } from '../ui/src/compileWorkspace.js';
import { createGenerator } from '../ui/src/generator/core.js';
import { lowerGeneratorState } from '../ui/src/generator/emitter.js';
import { nativeResultCodes, resultInput, isDialogueRootBlock } from '../ui/src/resultRoutes.js';
import { TOOLBOX_XML } from '../ui/src/toolbox.js';
import * as i18n from '../ui/src/i18n.js';

registerAllBlocks(Blockly);
function authored(npc = 'recruiter') {
  const workspace = new Blockly.Workspace(), greeting = workspace.newBlock('npc_greeting', 'campaign-greeting');
  greeting.setFieldValue('campaign', 'PROJECT_ID'); greeting.setFieldValue(npc, 'MODULE_ID');
  const choice = workspace.newBlock('npc_choice', 'campaign-choice'); choice.setFieldValue('Apply', 'LABEL');
  greeting.getInput('CHOICES').connection.connect(choice.previousConnection);
  const transition = workspace.newBlock('npc_campaign_transition', 'campaign-action');
  transition.setFieldValue('delivery-quest', 'QUEST_REF');
  transition.setFieldValue({ recruiter: 'accept', trader: 'handover', commander: 'claim-reward' }[npc], 'TRANSITION_REF');
  choice.getInput('ACTIONS').connection.connect(transition.previousConnection);
  return { workspace, greeting, choice, transition };
}

describe('Central campaign Blockly authoring boundary', () => {
  it('requires explicit root mode, round-trips its fields, and refuses malformed, connected, multiple, disabled and nested roots', () => {
    const workspace = new Blockly.Workspace(), project = campaignProjectFixture(), context = { project, dialogueId: 'dialogue-recruiter' };
    const root = workspace.newBlock('npc_campaign_transition');
    try {
      assert.equal(isDialogueRootBlock(root), false); assert.equal(root.saveExtraState(), null);
      assert.throws(() => compileWorkspace(workspace, 'Detached', context), /MISSING_ROOT/);
      for (const campaignRoot of [false, null, 1, 'true']) {
        assert.throws(() => root.loadExtraState({ campaignRoot, resultCodes: [0, 1] }), /INVALID_CAMPAIGN_ROOT_PRESENTATION/);
        assert.equal(isDialogueRootBlock(root), false);
      }
      for (const state of [null, {}, { campaignRoot: true, resultCodes: [0, 0] }]) {
        assert.throws(() => root.loadExtraState(state), /INVALID_RESULT_CODES/);
        assert.equal(isDialogueRootBlock(root), false);
      }
      root.loadExtraState({ campaignRoot: true, resultCodes: [1, 0] });
      assert.equal(isDialogueRootBlock(root), true); assert.equal(root.previousConnection, null);
      root.setFieldValue('Root campaign', 'TEXT'); root.setFieldValue('120', 'MS');
      root.setFieldValue('campaign', 'PROJECT_ID'); root.setFieldValue('recruiter', 'MODULE_ID');
      root.setFieldValue('delivery-quest', 'QUEST_REF'); root.setFieldValue('accept', 'TRANSITION_REF');
      root.loadExtraState({ campaignRoot: true, resultCodes: [0, 1] });
      root.loadExtraState({ resultCodes: [1, 0] });
      assert.equal(root.inputList.filter(input => input.name === 'ROOT_TEXT').length, 1);
      assert.deepEqual(root.saveExtraState(), { campaignRoot: true, resultCodes: [1, 0] });
      for (const input of ['SUCCESS', 'FAIL']) {
        const child = workspace.newBlock('npc_say'); child.setFieldValue(input, 'TEXT');
        root.getInput(input).connection.connect(child.previousConnection);
      }
      const compiled = compileWorkspace(workspace, 'Root', context), node = compiled.state.nodes.find(node => node.action);
      assert.equal(compiled.state.rootVar, node.varName); assert.equal(node.text, 'Root campaign'); assert.equal(node.ms, 120);
      assert.deepEqual(node.reactions.map(reaction => reaction.code), [1, 0]);
      const saved = Blockly.serialization.workspaces.save(workspace), fresh = new Blockly.Workspace();
      try {
        Blockly.serialization.workspaces.load(saved, fresh);
        const restored = fresh.getBlockById(root.id); assert.equal(restored.campaignRoot_, true);
        assert.equal(restored.getFieldValue('TEXT'), 'Root campaign'); assert.equal(restored.getFieldValue('MS'), 120);
        assert.equal(compileWorkspace(fresh, 'Root', context).lua, compiled.lua);
      } finally { fresh.dispose(); }
      root.setEnabled(false); assert.throws(() => compileWorkspace(workspace, 'Disabled', context), /MISSING_ROOT/);
      root.setEnabled(true);
      const greeting = workspace.newBlock('npc_greeting'); assert.throws(() => compileWorkspace(workspace, 'Two roots', context), /MULTIPLE_ROOTS/);
      const choice = workspace.newBlock('npc_choice'); greeting.getInput('CHOICES').connection.connect(choice.previousConnection);
      const nested = workspace.newBlock('npc_campaign_transition'); choice.getInput('ACTIONS').connection.connect(nested.previousConnection);
      assert.throws(() => nested.loadExtraState({ campaignRoot: true, resultCodes: [0, 1] }), /CONNECTED_CAMPAIGN_ROOT/);
      assert.equal(nested.getParent(), choice); assert.notEqual(nested.campaignRoot_, true);
      root.setEnabled(false); nested.campaignRoot_ = true;
      assert.throws(() => compileWorkspace(workspace, 'Forged nested root', context), /NESTED_CAMPAIGN_ROOT/);
      delete nested.campaignRoot_;
    } finally { workspace.dispose(); }
  });
  it('compiles all three actual NPC reference blocks through the same semantic/native contract without copied rules', () => {
    const project = campaignProjectFixture(), original = JSON.stringify(project);
    assert.match(TOOLBOX_XML, /<block type="npc_campaign_transition"><\/block>/);
    assert.deepEqual(nativeResultCodes('npc_campaign_transition'), [0, 1]);
    assert.equal(resultInput('npc_campaign_transition', 0), 'SUCCESS'); assert.equal(resultInput('npc_campaign_transition', 1), 'FAIL');
    for (const npc of ['recruiter', 'trader', 'commander']) {
      const { workspace, transition } = authored(npc);
      try {
        const context = { project, dialogueId: 'dialogue-' + npc }, compiled = compileWorkspace(workspace, 'campaign', context);
        assert.equal(compiled.state.usesCampaigns, true);
        assert.deepEqual(compiled.state.campaigns, projectDialogueIR(project, context.dialogueId).ir.campaigns);
        assert.match(compiled.lua, /shared:delivery/);
        assert.match(compiled.lua, new RegExp('_campaignAttach\\(dialogObject, "' + npc + '"\\)'));
        assert.equal(compiled.lua.match(/local function _campaignTransition\(/g).length, 1);
        const node = compiled.state.nodes.find(n => n.blockId === transition.id && n.action);
        assert.deepEqual(node.action, { kind: 'campaign-transition', questId: 'delivery-quest', transitionId: transition.getFieldValue('TRANSITION_REF') });
        assert.deepEqual(node.reactions.map(r => r.code), [0, 1]);
        const adapted = dialogueFromVisualAuthoring(compiled.state, 'campaign', { projectId: 'campaign', moduleId: npc });
        assert.deepEqual(adapted.diagnostics, []); assert.ok(adapted.ir);
        assert.ok(compileDialogue(adapted.ir, adapted.context).lua);
        assert.ok(compiled.declarationSourceMap.some(span => span.property === 'campaigns' && span.blockId === transition.id));
        assert.equal(generateWorkspaceLua(workspace, 'campaign', context), compiled.lua);
        assert.deepEqual(validateAndCompileWorkspace(workspace, 'campaign', context).diagnostics, []);
        const serialized = Blockly.serialization.blocks.save(transition);
        assert.deepEqual(Object.keys(serialized.fields).sort(), ['QUEST_REF', 'TRANSITION_REF']);
        assert.ok(!JSON.stringify(serialized).includes('objectives'));
      } finally { workspace.dispose(); }
    }
    assert.equal(JSON.stringify(project), original);
  });

  it('requires complete context, validates actor/reference/scope and reports the owning action instead of exporting partial Lua', () => {
    const project = campaignProjectFixture(), { workspace, transition, greeting } = authored();
    const context = { project, dialogueId: 'dialogue-recruiter' };
    try {
      const missing = validateAndCompileWorkspace(workspace, 'campaign');
      assert.equal(missing.lua, null); assert.equal(missing.state, null);
      assert.ok(missing.diagnostics.some(d => d.code === 'WORKSPACE_CAMPAIGN_CONTEXT_REQUIRED' && d.blockId === transition.id));
      const unknownDialogue = validateAndCompileWorkspace(workspace, 'campaign', { project, dialogueId: 'missing' });
      assert.ok(unknownDialogue.diagnostics.some(d => d.code === 'WORKSPACE_UNKNOWN_DIALOGUE'));
      transition.setFieldValue('missing-quest', 'QUEST_REF');
      assert.ok(validateAndCompileWorkspace(workspace, 'campaign', context).diagnostics.some(d => d.code === 'CAMPAIGN_QUEST_REFERENCE'));
      transition.setFieldValue('delivery-quest', 'QUEST_REF'); transition.setFieldValue('missing-transition', 'TRANSITION_REF');
      assert.ok(validateAndCompileWorkspace(workspace, 'campaign', context).diagnostics.some(d => d.code === 'CAMPAIGN_TRANSITION_REFERENCE' && d.blockId === transition.id));
      transition.setFieldValue('handover', 'TRANSITION_REF');
      assert.ok(validateAndCompileWorkspace(workspace, 'campaign', context).diagnostics.some(d => d.code === 'CAMPAIGN_TRANSITION_ACTOR'));
      transition.setFieldValue('accept', 'TRANSITION_REF'); greeting.setFieldValue('another', 'PROJECT_ID');
      assert.ok(validateAndCompileWorkspace(workspace, 'campaign', context).diagnostics.some(d => d.code === 'CAMPAIGN_CROSS_PROJECT'));
      greeting.setFieldValue('campaign', 'PROJECT_ID');
      transition.setFieldValue('', 'QUEST_REF');
      assert.throws(() => compileWorkspace(workspace, 'campaign', context), /INVALID_CAMPAIGN_ACTION/);
    } finally { workspace.dispose(); }
  });

  it('preserves explicitly authored result sockets and treats disabled/detached central references as drafts without dependencies', () => {
    const { workspace, transition, choice } = authored(), project = campaignProjectFixture();
    try {
      transition.loadExtraState({ resultCodes: [1, 0] });
      const success = workspace.newBlock('npc_say'), refusal = workspace.newBlock('npc_say');
      success.setFieldValue('Accepted', 'TEXT'); refusal.setFieldValue('Refused', 'TEXT');
      transition.getInput('SUCCESS').connection.connect(success.previousConnection);
      transition.getInput('FAIL').connection.connect(refusal.previousConnection);
      const compiled = compileWorkspace(workspace, 'campaign', { project, dialogueId: 'dialogue-recruiter' });
      const node = compiled.state.nodes.find(n => n.action);
      assert.deepEqual(node.reactions.map(r => r.code), [1, 0]);
      assert.equal(compiled.state.nodes.find(n => n.varName === node.reactions[0].target).text, 'Refused');
      assert.equal(compiled.state.nodes.find(n => n.varName === node.reactions[1].target).text, 'Accepted');
      choice.setEnabled(false);
      const disabled = compileWorkspace(workspace, 'draft');
      assert.equal(disabled.state.usesCampaigns, false); assert.equal(disabled.state.campaigns, undefined);
      assert.doesNotMatch(disabled.lua, /local function _campaignTransition\(/);
      transition.previousConnection.disconnect(); choice.setEnabled(true);
      const detached = compileWorkspace(workspace, 'draft');
      assert.equal(detached.state.campaigns, undefined); assert.equal(detached.state.usesCampaigns, false);
      assert.throws(() => transition.loadExtraState({ resultCodes: [0] }), /CONNECTED_RESULT_SHAPE/);
      transition.getInput('SUCCESS').connection.disconnect(); transition.getInput('FAIL').connection.disconnect();
      transition.loadExtraState({ resultCodes: [0] });
      choice.getInput('ACTIONS').connection.connect(transition.previousConnection);
      assert.equal(validateAndCompileWorkspace(workspace, 'campaign', { project, dialogueId: 'dialogue-recruiter' }).lua, null);
    } finally { workspace.dispose(); }
  });

  it('refuses malformed visual declarations before helper emission and retains the declaration owner', () => {
    const generator = createGenerator(), origins = new Map([['campaigns', 'central-owner']]);
    for (const campaigns of [null, {}, { version: 2, npcDefinitionId: 'recruiter', campaigns: [] }]) {
      generator.state.campaigns = campaigns;
      assert.equal(decodeDialogueCampaignBundle(campaigns).bundle, null);
      assert.throws(() => lowerGeneratorState(generator.state, 'invalid', undefined, { declarationOrigins: origins }), error => {
        assert.ok(error.cause.diagnostics.every(d => d.blockId === 'central-owner' && d.property.startsWith('campaigns'))); return true;
      });
    }
  });

  it('keeps malformed inherited-disabled references as recoverable drafts without validating or exporting their rules', () => {
    const { workspace, choice, transition } = authored();
    try {
      choice.setEnabled(false);
      for (const [quest, action] of [['', ''], ['bad reference', 'bad transition']]) {
        transition.setFieldValue(quest, 'QUEST_REF'); transition.setFieldValue(action, 'TRANSITION_REF');
        const compiled = validateAndCompileWorkspace(workspace, 'draft');
        assert.deepEqual(compiled.diagnostics, []); assert.ok(compiled.lua);
        assert.equal(compiled.state.usesCampaigns, false); assert.equal(compiled.state.campaigns, undefined);
        assert.doesNotMatch(compiled.lua, /local function _campaignTransition\(/);
        assert.deepEqual({ ...Blockly.serialization.blocks.save(transition).fields }, { QUEST_REF: quest, TRANSITION_REF: action });
      }
      choice.setEnabled(true);
      assert.equal(validateAndCompileWorkspace(workspace, 'active').lua, null);
    } finally { workspace.dispose(); }
  });

  it('translates the complete new block chrome/tooltip in all interface locales without changing business reference fields', () => {
    const previous = globalThis.localStorage;
    const workspace = new Blockly.Workspace(), block = workspace.newBlock('npc_campaign_transition');
    const tooltip = block.getTooltip();
    try {
      const keys = ['Campaign transition', 'Central quest reference', 'Transition reference', 'Committed / replay →',
        'Refused before effects →', 'WORKSPACE_CAMPAIGN_CONTEXT_REQUIRED', tooltip];
      for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
        globalThis.localStorage = { getItem: () => locale };
        for (const key of keys) if (locale !== 'en') { assert.ok(i18n.hasTranslation(key, locale)); assert.notEqual(i18n.t(key), key); }
        const state = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_campaign_transition', fields: { QUEST_REF: 'Campaign transition', TRANSITION_REF: 'Transition reference' } }] } };
        assert.deepEqual(i18n.localizeWorkspaceState(state), state);
      }
    } finally { globalThis.localStorage = previous; workspace.dispose(); }
  });
});
