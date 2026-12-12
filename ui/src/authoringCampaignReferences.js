/** @fileoverview Searchable central attachments; one real Blockly event group changes both stable references. */
import { indexProjectCampaigns } from '../../src/campaign/CampaignProject.ts';
import { projectReadView } from './projectReadView.js';
import { authoringMessage as message } from './authoringMessages.js';

/** Only admitted central transitions authorized for the explicitly selected NPC are offered. */
export function campaignReferenceOptions(project, dialogueId) {
  const dialogue = project.semantics.dialogues.find(row => row.id === dialogueId);
  const index = indexProjectCampaigns(project);
  if (!dialogue || index.diagnostics.length) return [];
  return [...index.campaigns].flatMap(([questRef, campaign]) => campaign.definition.transitions
    .filter(transition => transition.npcRefs.includes(dialogue.npcRef))
    .map(transition => ({ questRef, transitionRef: transition.id, value: JSON.stringify([questRef, transition.id]),
      label: project.semantics.quests.find(row => row.id === questRef).name + ' / ' + transition.name + ' [' + questRef + ' / ' + transition.id + ']' })));
}

/** Ignore presentation/captured node edits, but bind ownership, rules and the current attachment values. */
export function campaignReferenceStamp(project, dialogueId, block) {
  const dialogue = project.semantics.dialogues.find(row => row.id === dialogueId);
  return JSON.stringify([project.project.id, dialogueId, dialogue?.npcRef, dialogue?.namespaceRef,
    project.semantics.namespaces, project.semantics.npcs, project.semantics.quests,
    block.getFieldValue('QUEST_REF'), block.getFieldValue('TRANSITION_REF')]);
}

/** Reject stale/unowned attachments; preserve the caller's existing event grouping even on validator failure. */
export function editCampaignReference(Blockly, workspace, block, projectUI, expectedStamp, value) {
  const current = projectReadView(projectUI.controller), selected = projectUI.controller.dialogueId();
  if (!projectUI.controller.editable() || projectUI.simulationInputState().jsonDirty || workspace.getBlockById(block.id) !== block
    || campaignReferenceStamp(current, selected, block) !== expectedStamp) throw new Error('AUTHORING_STALE_CAMPAIGN_REFERENCE');
  const option = campaignReferenceOptions(current, selected).find(row => row.value === value);
  if (!option || block.type !== 'npc_campaign_transition') throw new Error('AUTHORING_CAMPAIGN_REFERENCE');
  const before = [block.getFieldValue('QUEST_REF'), block.getFieldValue('TRANSITION_REF')], group = Blockly.Events.getGroup();
  Blockly.Events.setGroup(true);
  try {
    block.setFieldValue(option.questRef, 'QUEST_REF'); block.setFieldValue(option.transitionRef, 'TRANSITION_REF');
    if (block.getFieldValue('QUEST_REF') !== option.questRef || block.getFieldValue('TRANSITION_REF') !== option.transitionRef) {
      throw new Error('AUTHORING_CAMPAIGN_REFERENCE_VALIDATOR');
    }
  } catch (error) {
    // Restoring through the failing caller validator would throw again. Restore
    // exact previously admitted values without that validator, then reinstate it.
    const fields = ['QUEST_REF', 'TRANSITION_REF'].map(name => block.getField(name)), validators = fields.map(field => field.getValidator());
    fields.forEach(field => field.setValidator(null));
    try { block.setFieldValue(before[0], 'QUEST_REF'); block.setFieldValue(before[1], 'TRANSITION_REF'); }
    finally { fields.forEach((field, i) => field.setValidator(validators[i])); }
    throw error;
  } finally { Blockly.Events.setGroup(group); }
}

/** Inert search filters option labels/IDs; search itself is not a business edit. */
export function renderCampaignReference({ Blockly, workspace, block, projectUI, container, document, report }) {
  const project = projectReadView(projectUI.controller), dialogueId = projectUI.controller.dialogueId();
  const options = campaignReferenceOptions(project, dialogueId);
  let expectedStamp = campaignReferenceStamp(project, dialogueId, block);
  const create = (tag, label) => { const value = document.createElement(tag); value.textContent = label; return value; };
  const searchLabel = create('label', message('campaignReferenceSearch')), search = create('input', ''); search.type = 'search';
  search.dataset.campaignReferenceSearch = block.id; search.setAttribute('aria-label', message('campaignReferenceSearch'));
  const label = create('label', message('campaignReference')), select = create('select', '');
  select.dataset.campaignReference = block.id; select.setAttribute('aria-label', message('campaignReference'));
  select.disabled = !projectUI.controller.editable() || projectUI.simulationInputState().jsonDirty;
  let selected = JSON.stringify([block.getFieldValue('QUEST_REF'), block.getFieldValue('TRANSITION_REF')]);
  const render = () => {
    const needle = search.value.trim().toLowerCase(), shown = options.filter(row => row.value === selected || row.label.toLowerCase().includes(needle));
    select.replaceChildren();
    if (!shown.some(row => row.value === selected)) {
      const missing = create('option', message('unresolved') + ': ' + selected); missing.value = selected; missing.disabled = true; select.append(missing);
    }
    for (const row of shown) { const option = create('option', row.label); option.value = row.value; select.append(option); }
    select.value = selected;
  };
  search.addEventListener('input', render);
  select.addEventListener('change', () => {
    try {
      if (!container.contains(select)) throw new Error('AUTHORING_STALE_CAMPAIGN_REFERENCE');
      editCampaignReference(Blockly, workspace, block, projectUI, expectedStamp, select.value);
      selected = select.value; expectedStamp = campaignReferenceStamp(projectReadView(projectUI.controller), projectUI.controller.dialogueId(), block);
    } catch (error) { report(error); }
  });
  searchLabel.append(search); label.append(select); container.append(searchLabel, label); render();
}
