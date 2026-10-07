/**
 * @fileoverview Read-only authoring projections over the durable business model.
 * IDs and declared references, not labels/positions, own navigation. Reserved
 * collections remain data: this module neither executes Lua nor implements them.
 */
import { projectDialogueIR } from '../../src/project/NpcProject.ts';
import { decodeCampaignDefinition, CAMPAIGN_PROFILE } from '../../src/campaign/CampaignDefinition.ts';
import { campaignComponentId } from './authoringCampaigns.js';
import { resolveProjectServiceEntry } from '../../src/project/ServiceProject.ts';
import { projectServiceDraftEntry } from '../../src/project/ServiceDrafts.ts';
import { ProjectError } from '../../src/project/ProjectSchema.ts';

export const AUTHORING_KINDS = Object.freeze({
  npcs: 'npc', dialogues: 'dialogue', nodes: 'node', choices: 'choice', variables: 'variable',
  texts: 'text', quests: 'quest', namespaces: 'namespace', modules: 'module',
  moduleInstances: 'moduleInstance', catalogs: 'catalog', scenarios: 'scenario',
  resources: 'resource', drafts: 'draft',
});
const entryReferences = Object.freeze({ variableRef: 'variable', nodeRef: 'node', questRef: 'quest',
  objectiveQuestRef: 'quest', npcRef: 'npc', moduleRef: 'module', resourceRef: 'resource', textRef: 'text', serviceInstanceRef: 'moduleInstance', serviceStockInstanceRef: 'moduleInstance' });

/**
 * Derive searchable records, explicit references and the selected dialogue graph.
 * @param {import('../../src/project/ProjectTypes.ts').NpcProject|null} project Admitted structure; invalid semantic drafts are allowed.
 * @param {string|null} dialogueId Explicit selection; no first-dialogue heuristic.
 * @returns {{records:object[], references:object[], diagnostics:object[], graph:object, lookup:(id:string)=>object|null}}
 */
export function authoringIndex(project, dialogueId) {
  const records = [], references = [], byId = new Map();
  const graph = { root: null, nodes: [], edges: [] };
  const lookup = id => byId.get(id) ?? null;
  if (!project) return { records, references, diagnostics: [], graph, lookup };
  const { semantics, preservation, presentation } = project;
  const nodes = new Map(semantics.nodes.map(node => [node.id, node]));
  const choices = new Map(semantics.choices.map(choice => [choice.id, choice]));
  const texts = new Map(semantics.texts.map(text => [text.id, text]));
  const value = textId => texts.get(textId)?.values[semantics.dialogueLocale] ?? null;
  const add = record => {
    records.push(record);
    // Invalid drafts with duplicate IDs remain inspectable but not navigable.
    byId.set(record.id, byId.has(record.id) ? null : record);
  };
  const ref = (sourceId, property, targetId, targetKind) => {
    if (targetId !== null) references.push({ sourceId, property, targetId, targetKind });
  };
  for (const [collection, kind] of Object.entries(AUTHORING_KINDS)) {
    for (const entity of semantics[collection]) {
      const owner = kind === 'dialogue' ? entity.id : kind === 'choice'
        ? nodes.get(entity.ownerNodeRef)?.dialogueRef ?? null : entity.dialogueRef ?? null;
      const label = kind === 'node' || kind === 'choice' ? value(entity.textRef)
        : kind === 'text' ? value(entity.id) : kind === 'namespace' ? entity.projectId + '/' + entity.moduleId
          : entity.name ?? entity.path ?? entity.blockId;
      const mapped = kind === 'choice' || kind === 'draft' || kind === 'node' && entity.kind !== 'opaque';
      add({ id: entity.id, kind, label, dialogueId: owner, blockId: mapped ? presentation.bindings[entity.id] ?? null : null,
        enabled: entity.enabled ?? true, contentKind: kind === 'node' ? entity.kind : null,
        search: [label, entity.id, entity.symbol, entity.storageKey].filter(item => typeof item === 'string').join(' ') });
    }
  }
  for (const original of preservation.originals) add({ id: original.id, kind: 'original', label: original.kind,
    dialogueId: null, blockId: null, enabled: false, contentKind: null, search: original.id + ' ' + original.kind });
  for (const opaque of preservation.opaque) {
    add({ id: opaque.id, kind: 'opaque', label: opaque.code, dialogueId: lookup(opaque.ownerRef)?.dialogueId ?? null,
      blockId: null, enabled: false, contentKind: null, search: opaque.id + ' ' + opaque.code });
    ref(opaque.id, 'originalRef', opaque.originalRef, 'original'); ref(opaque.id, 'ownerRef', opaque.ownerRef, 'any');
  }
  for (const npc of semantics.npcs) npc.dialogueRefs.forEach((id, index) => ref(npc.id, 'dialogueRefs.' + index, id, 'dialogue'));
  for (const dialogue of semantics.dialogues) {
    ref(dialogue.id, 'npcRef', dialogue.npcRef, 'npc'); ref(dialogue.id, 'namespaceRef', dialogue.namespaceRef, 'namespace');
    ref(dialogue.id, 'rootNodeRef', dialogue.rootNodeRef, 'node');
  }
  for (const node of semantics.nodes) {
    ref(node.id, 'dialogueRef', node.dialogueRef, 'dialogue'); ref(node.id, 'textRef', node.textRef, 'text');
    ref(node.id, 'opaqueRef', node.opaqueRef, 'opaque');
    node.choiceRefs.forEach((id, index) => ref(node.id, 'choiceRefs.' + index, id, 'choice'));
    node.reactions.forEach((edge, index) => ref(node.id, 'reactions.' + index + '.nodeRef', edge.nodeRef, 'node'));
    const queue = [[node.entry, 'entry']];
    while (queue.length) {
      const [object, path] = queue.pop();
      // entry is an admitted ProjectObject; only non-null object children enter this queue.
      for (const [key, child] of Object.entries(object)) {
        if (Object.hasOwn(entryReferences, key) && typeof child === 'string') ref(node.id, path + '.' + key, child, entryReferences[key]);
        else if (child !== null && typeof child === 'object') queue.push([child, path + '.' + key]);
      }
    }
  }
  for (const choice of semantics.choices) {
    ref(choice.id, 'ownerNodeRef', choice.ownerNodeRef, 'node'); ref(choice.id, 'nodeRef', choice.nodeRef, 'node');
    ref(choice.id, 'textRef', choice.textRef, 'text');
  }
  for (const variable of semantics.variables) ref(variable.id, 'dialogueRef', variable.dialogueRef, 'dialogue');
  const serviceDrafts = [];
  for (const draft of semantics.drafts) {
    ref(draft.id, 'dialogueRef', draft.dialogueRef, 'dialogue');
    try {
      const entry = projectServiceDraftEntry(draft);
      if (entry) {
        const field = Object.hasOwn(entry, 'serviceInstanceRef') ? 'serviceInstanceRef' : 'serviceStockInstanceRef';
        if (typeof entry[field] === 'string') ref(draft.id, 'definition.serviceReference.entry.' + field, entry[field], 'moduleInstance');
        serviceDrafts.push({ id: draft.id, dialogueRef: draft.dialogueRef, entry });
      }
    } catch (error) { if (!(error instanceof ProjectError)) throw error; }
  }
  for (const quest of semantics.quests) {
    ref(quest.id, 'namespaceRef', quest.namespaceRef, 'namespace');
    for (const stage of quest.stages) add({ id: stage.id, kind: 'stage', label: stage.name, dialogueId: null, campaignRef: quest.id,
      blockId: null, enabled: false, contentKind: null, search: stage.id + ' ' + stage.name });
    quest.stageRefs.forEach((id, index) => ref(quest.id, 'stageRefs.' + index, id, 'stage'));
    if (quest.profile !== CAMPAIGN_PROFILE) continue;
    const definition = decodeCampaignDefinition(quest.definition).definition;
    if (!definition) continue;
    ref(quest.id, 'definition.initialStageRef', definition.initialStageRef, 'stage');
    definition.prerequisites.forEach((row, i) => ref(quest.id, 'definition.prerequisites.' + i + '.questRef', row.questRef, 'quest'));
    for (const [collection, kind] of [['objectives', 'objective'], ['rewards', 'reward'], ['transitions', 'transition']]) {
      for (const row of definition[collection]) {
        const id = campaignComponentId(quest.id, kind, row.id);
        add({ id, kind, label: row.name, dialogueId: null, campaignRef: quest.id, blockId: null,
          enabled: true, contentKind: null, search: row.id + ' ' + row.name + ' ' + quest.id });
        ref(quest.id, 'definition.' + collection, id, kind);
        ref(id, 'questRef', quest.id, 'quest');
        if (kind === 'objective') {
          ref(id, 'stageRef', row.stageRef, 'stage');
          if (row.kind === 'quest-status') ref(id, 'questRef', row.questRef, 'quest');
        } else if (kind === 'reward') ref(id, 'reputationNpcRef', row.reputationNpcRef, 'npc');
        else {
          row.npcRefs.forEach((target, i) => ref(id, 'npcRefs.' + i, target, 'npc'));
          ref(id, 'fromStageRef', row.fromStageRef, 'stage'); ref(id, 'toStageRef', row.toStageRef, 'stage');
          row.objectiveRefs.forEach((target, i) => ref(id, 'objectiveRefs.' + i, campaignComponentId(quest.id, 'objective', target), 'objective'));
          if (row.rewardRef !== null) ref(id, 'rewardRef', campaignComponentId(quest.id, 'reward', row.rewardRef), 'reward');
        }
      }
    }
  }
  for (const node of semantics.nodes) if (node.entry.action?.kind === 'campaign-transition'
    && typeof node.entry.action.questRef === 'string' && typeof node.entry.action.transitionRef === 'string') {
    ref(node.id, 'entry.action.transitionRef', campaignComponentId(node.entry.action.questRef, 'transition', node.entry.action.transitionRef), 'transition');
  }
  for (const instance of semantics.moduleInstances) {
    ref(instance.id, 'moduleRef', instance.moduleRef, 'module'); ref(instance.id, 'npcRef', instance.npcRef, 'npc');
    ref(instance.id, 'namespaceRef', instance.namespaceRef, 'namespace');
  }
  for (const node of [...semantics.nodes, ...serviceDrafts]) if (Object.hasOwn(node.entry, 'serviceInstanceRef')) {
    try {
      const action = resolveProjectServiceEntry(project, node).action;
      if (action.kind === 'campaign-transition') {
        const path = serviceDrafts.includes(node) ? 'definition.serviceReference.entry' : 'entry';
        ref(node.id, path + '.serviceInstanceRef.questRef', action.questRef, 'quest');
        ref(node.id, path + '.serviceInstanceRef.transitionRef', campaignComponentId(action.questRef, 'transition', action.transitionRef), 'transition');
      }
    } catch (error) {
      // Invalid semantic drafts remain inspectable; the compilation diagnostics
      // below retain the refusal. Host errors must not become missing references.
      if (!(error instanceof ProjectError)) throw error;
    }
  }
  for (const catalog of semantics.catalogs) ref(catalog.id, 'resourceRef', catalog.resourceRef, 'resource');
  for (const scenario of semantics.scenarios) ref(scenario.id, 'dialogueRef', scenario.dialogueRef, 'dialogue');
  for (const reference of references) {
    const target = lookup(reference.targetId);
    reference.resolved = Boolean(target && (reference.targetKind === 'any' || target.kind === reference.targetKind));
    const source = lookup(reference.sourceId);
    if (source) source.search += ' ' + reference.targetId;
  }
  const dialogue = semantics.dialogues.find(item => item.id === dialogueId);
  if (dialogue) {
    graph.root = dialogue.rootNodeRef;
    graph.nodes = records.filter(record => record.kind === 'node' && record.dialogueId === dialogueId);
    for (const node of semantics.nodes.filter(item => item.dialogueRef === dialogueId)) {
      for (const id of node.choiceRefs) {
        const choice = choices.get(id);
        if (choice) graph.edges.push({ from: node.id, to: choice.nodeRef, kind: 'choice', entityId: choice.id,
          label: value(choice.textRef), enabled: node.enabled && choice.enabled,
          resolved: choice.ownerNodeRef === node.id && lookup(choice.nodeRef)?.dialogueId === dialogueId });
      }
      for (const edge of node.reactions) graph.edges.push({ from: node.id, to: edge.nodeRef, kind: 'reaction', entityId: node.id,
        label: String(edge.code), enabled: node.enabled, resolved: lookup(edge.nodeRef)?.dialogueId === dialogueId });
      if (typeof node.entry.display?.nodeRef === 'string') graph.edges.push({ from: node.id, to: node.entry.display.nodeRef,
        kind: 'display', entityId: node.id, label: 'nodeRef', enabled: node.enabled,
        resolved: lookup(node.entry.display.nodeRef)?.dialogueId === dialogueId });
    }
  }
  return { records, references, graph, lookup, diagnostics: projectDialogueIR(project, dialogueId).diagnostics };
}

/** Typed search matches authored text/IDs/references without changing locale or project. */
export function searchAuthoring(index, query, kind = 'all') {
  const needle = query.trim().toLowerCase();
  return index.records.filter(record => (kind === 'all' || record.kind === kind) && record.search.toLowerCase().includes(needle));
}

/** Declared cross-references only; arbitrary module/custom-source strings are not interpreted. */
export function authoringReferences(index, entityId) {
  return { incoming: index.references.filter(reference => reference.targetId === entityId),
    outgoing: index.references.filter(reference => reference.sourceId === entityId) };
}
