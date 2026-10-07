/** Project-wide campaign admission and dependency inspection, independent of Blockly and Java sources. */
import type { NpcProject, ProjectDiagnostic, ProjectJson, ProjectObject, ProjectQuest } from '../project/ProjectTypes.js';
import { validatePersistenceScope } from '../db/PersistenceScope.js';
import { CAMPAIGN_PROFILE, decodeCampaignDefinition, validateCampaignStructure, campaignSemanticDescriptor,
  type CampaignDefinition } from './CampaignDefinition.js';
import { SERVICE_MODULE_PROFILE } from '../project/ServiceModule.js';
import { resolveProjectServiceEntry } from '../project/ServiceProject.js';
import { ProjectError } from '../project/ProjectSchema.js';

export interface ResolvedCampaign {
  readonly questRef: string;
  readonly scope: { readonly projectId: string; readonly moduleId: string; readonly key: string };
  readonly stages: readonly string[];
  readonly definition: CampaignDefinition;
  /** Includes immutable storage identity and stage identities, never translated display labels. */
  readonly descriptor: string;
}
export interface CampaignProjectIndex {
  readonly campaigns: ReadonlyMap<string, ResolvedCampaign>;
  readonly diagnostics: readonly ProjectDiagnostic[];
}

/** Inspect an already shape-admitted project. Invalid definitions remain preserved but are never executable. */
export function indexProjectCampaigns(project: NpcProject): CampaignProjectIndex {
  const diagnostics: ProjectDiagnostic[] = [];
  const report = (code: string, owner: string, property: string) => diagnostics.push({ severity: 'error', code, entityId: owner, property });
  const quests = new Map(project.semantics.quests.map(quest => [quest.id, quest]));
  const namespaces = new Map(project.semantics.namespaces.map(scope => [scope.id, scope]));
  const npcs = new Map(project.semantics.npcs.map(npc => [npc.id, npc]));
  const dialogues = new Map(project.semantics.dialogues.map(dialogue => [dialogue.id, dialogue]));
  const ids = new Set([project.project.id, ...Object.values(project.semantics).filter(Array.isArray).flat().map(entity => entity.id),
    ...project.semantics.quests.flatMap(quest => quest.stages.map(stage => stage.id)),
    ...project.preservation.originals.map(item => item.id), ...project.preservation.opaque.map(item => item.id)]);
  const campaigns = new Map<string, ResolvedCampaign>(), addresses = new Set<string>();
  const admitted = new Map<string, CampaignDefinition>();
  for (const quest of project.semantics.quests) {
    if (quest.profile !== CAMPAIGN_PROFILE) continue;
    const decoded = decodeCampaignDefinition(quest.definition);
    for (const issue of decoded.diagnostics) report(issue.code, quest.id, 'definition.' + issue.property);
    if (!decoded.definition) continue;
    const definition = decoded.definition; admitted.set(quest.id, definition);
    for (const issue of validateCampaignStructure(definition, quest.stageRefs)) report(issue.code, quest.id, 'definition.' + issue.property);
    for (const stage of quest.stages) if (stage.legacyStep !== null) report('CAMPAIGN_LEGACY_STAGE', quest.id, 'stages.' + stage.id);
    for (const component of [...definition.objectives, ...definition.rewards, ...definition.transitions]) {
      if (ids.has(component.id)) report('PROJECT_DUPLICATE_ID', quest.id, 'definition.' + component.id);
      ids.add(component.id);
    }
    const namespace = namespaces.get(quest.namespaceRef!);
    if (!namespace) { report('CAMPAIGN_NAMESPACE_REQUIRED', quest.id, 'namespaceRef'); continue; }
    let scope;
    try { scope = validatePersistenceScope(namespace); }
    catch { report('CAMPAIGN_NAMESPACE_INVALID', quest.id, 'namespaceRef'); continue; }
    if (!quest.storageKey || new TextEncoder().encode(quest.storageKey).length + scope.moduleId.length + 1 > 255) {
      report('CAMPAIGN_STORAGE_KEY', quest.id, 'storageKey'); continue;
    }
    const address = JSON.stringify([scope.projectId, scope.moduleId, quest.storageKey]);
    if (addresses.has(address)) report('CAMPAIGN_STORAGE_COLLISION', quest.id, 'storageKey');
    addresses.add(address);
    const stages = [...quest.stageRefs].sort();
    const resolved: ResolvedCampaign = { questRef: quest.id, scope: { ...scope, key: quest.storageKey }, stages, definition,
      descriptor: JSON.stringify({ profile: CAMPAIGN_PROFILE, questRef: quest.id, scope: { ...scope, key: quest.storageKey }, stages,
        rules: campaignSemanticDescriptor(definition) }) };
    campaigns.set(quest.id, resolved);
  }
  const questReference = (quest: ProjectQuest, id: string, path: string) => {
    const target = quests.get(id);
    if (!target || target.profile !== CAMPAIGN_PROFILE) { report('CAMPAIGN_QUEST_REFERENCE', quest.id, path); return; }
    const own = namespaces.get(quest.namespaceRef!), other = namespaces.get(target.namespaceRef!);
    if (!own || !other || own.projectId !== other.projectId) report('CAMPAIGN_CROSS_PROJECT', quest.id, path);
  };
  const ordering = new Map<string, string[]>();
  for (const [questId, definition] of admitted) {
    const quest = quests.get(questId)!;
    const own = namespaces.get(quest.namespaceRef!);
    ordering.set(questId, definition.prerequisites.filter(item => item.status !== 'none').map(item => item.questRef));
    for (const [i, prerequisite] of definition.prerequisites.entries()) {
      questReference(quest, prerequisite.questRef, 'definition.prerequisites.' + i + '.questRef');
      if (prerequisite.questRef === questId) report('CAMPAIGN_SELF_PREREQUISITE', questId, 'definition.prerequisites.' + i);
    }
    for (const [i, objective] of definition.objectives.entries()) if (objective.kind === 'quest-status')
      questReference(quest, objective.questRef, 'definition.objectives.' + i + '.questRef');
    for (const [i, reward] of definition.rewards.entries()) if (reward.reputationNpcRef !== null && !npcs.has(reward.reputationNpcRef))
      report('CAMPAIGN_NPC_REFERENCE', questId, 'definition.rewards.' + i + '.reputationNpcRef');
    for (const [i, transition] of definition.transitions.entries()) for (const [j, npcRef] of transition.npcRefs.entries()) {
      const npc = npcs.get(npcRef), path = 'definition.transitions.' + i + '.npcRefs.' + j;
      if (!npc) { report('CAMPAIGN_NPC_REFERENCE', questId, path); continue; }
      if (!npc.dialogueRefs.some(id => {
        const dialogue = dialogues.get(id), scope = namespaces.get(dialogue?.namespaceRef!);
        return dialogue?.npcRef === npcRef && own && scope?.projectId === own.projectId;
      })) report('CAMPAIGN_ACTOR_SCOPE', questId, path);
    }
  }
  // Iterative DFS stays bounded for long prerequisite chains and permits stage/menu cycles.
  const done = new Set<string>(), active = new Set<string>();
  for (const questId of ordering.keys()) {
    if (done.has(questId)) continue;
    const stack = [{ id: questId, exit: false }];
    while (stack.length) {
      const frame = stack.pop()!;
      if (frame.exit) { active.delete(frame.id); done.add(frame.id); continue; }
      if (active.has(frame.id)) { report('CAMPAIGN_PREREQUISITE_CYCLE', frame.id, 'definition.prerequisites'); continue; }
      if (done.has(frame.id)) continue;
      active.add(frame.id); stack.push({ id: frame.id, exit: true });
      for (const id of [...(ordering.get(frame.id) ?? [])].reverse()) stack.push({ id, exit: false });
    }
  }
  for (const node of project.semantics.nodes) {
    let entry: ProjectObject;
    try { entry = resolveProjectServiceEntry(project, node); }
    catch (error) { if (!(error instanceof ProjectError)) throw error; report(error.code, node.id, error.property); continue; }
    const value = entry.action;
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const action = value as ProjectObject;
    if (action.kind !== 'campaign-transition') continue;
    for (const key of Object.keys(action)) if (!['kind', 'questRef', 'transitionRef'].includes(key)) report('CAMPAIGN_ACTION_PROPERTY', node.id, 'entry.action.' + key);
    const questRef = action.questRef, transitionRef = action.transitionRef;
    const campaign = typeof questRef === 'string' ? campaigns.get(questRef) : undefined;
    if (!campaign) { report('CAMPAIGN_QUEST_REFERENCE', node.id, 'entry.action.questRef'); continue; }
    const transition = campaign.definition.transitions.find(item => item.id === transitionRef);
    if (!transition) { report('CAMPAIGN_TRANSITION_REFERENCE', node.id, 'entry.action.transitionRef'); continue; }
    const dialogue = dialogues.get(node.dialogueRef), scope = namespaces.get(dialogue?.namespaceRef!);
    if (!dialogue || !transition.npcRefs.includes(dialogue.npcRef)) report('CAMPAIGN_TRANSITION_ACTOR', node.id, 'entry.action.transitionRef');
    if (scope?.projectId !== campaign.scope.projectId) report('CAMPAIGN_CROSS_PROJECT', node.id, 'entry.action.questRef');
  }
  // A caller cannot accidentally execute a broken draft by ignoring diagnostics.
  // Inspectors retain the original ProjectQuest data; the resolved execution index is all-or-nothing.
  return { campaigns: diagnostics.length ? new Map() : campaigns, diagnostics };
}

export interface CampaignDependencyManifest {
  readonly version: 1;
  readonly rootNpcRef: string;
  readonly npcRefs: readonly string[];
  readonly dialogueRefs: readonly string[];
  readonly campaigns: readonly { readonly questRef: string; readonly descriptor: string }[];
  readonly modules: readonly { readonly moduleRef: string; readonly version: string; readonly profile: string; readonly execution: 'unavailable' | 'native-action' }[];
  readonly resourceRefs: readonly string[];
  readonly extensionEvents: readonly { readonly questRef: string; readonly objectiveRef: string; readonly event: string; readonly target: string }[];
  /** Other NPCs must be included or explicitly supplied; this manifest is not a deployment receipt. */
  readonly requiresOtherNpcs: boolean;
  readonly diagnostics: readonly ProjectDiagnostic[];
}

/** Transitive NPC/campaign/resource closure for the inspector and later offline packaging. */
export function projectCampaignDependencies(project: NpcProject, rootNpcRef: string): CampaignDependencyManifest {
  const index = indexProjectCampaigns(project), diagnostics = [...index.diagnostics];
  const npcIds = new Set<string>(), dialogueIds = new Set<string>(), questIds = new Set<string>(), resources = new Set<string>();
  const modules = new Map(project.semantics.modules.map(module => [module.id, module])), moduleIds = new Set<string>();
  const pendingNpcs = [rootNpcRef], pendingQuests: string[] = [], pendingModules: string[] = [];
  const visit = (value: ProjectJson): void => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (key === 'questRef' || key === 'objectiveQuestRef') { if (typeof child === 'string') pendingQuests.push(child); }
      else if (key === 'resourceRef') { if (typeof child === 'string') resources.add(child); }
      else if (key === 'moduleRef') { if (typeof child === 'string') pendingModules.push(child); }
      else visit(child);
    }
  };
  while (pendingNpcs.length || pendingQuests.length || pendingModules.length) {
    while (pendingNpcs.length) {
      const id = pendingNpcs.pop()!;
      if (npcIds.has(id)) continue;
      npcIds.add(id);
      const npc = project.semantics.npcs.find(item => item.id === id);
      if (!npc) { diagnostics.push({ severity: 'error', code: 'CAMPAIGN_NPC_REFERENCE', entityId: id, property: 'rootNpcRef' }); continue; }
      for (const dialogueRef of npc.dialogueRefs) {
        dialogueIds.add(dialogueRef);
        if (!project.semantics.dialogues.some(dialogue => dialogue.id === dialogueRef && dialogue.npcRef === id))
          diagnostics.push({ severity: 'error', code: 'PROJECT_INVALID_REFERENCE', entityId: id, property: 'dialogueRefs' });
        for (const node of project.semantics.nodes) if (node.dialogueRef === dialogueRef && node.enabled) {
          try { visit(resolveProjectServiceEntry(project, node)); }
          catch (error) { if (!(error instanceof ProjectError)) throw error;
            diagnostics.push({ severity: 'error', code: error.code, entityId: node.id, property: error.property }); }
        }
      }
      for (const instance of project.semantics.moduleInstances) if (instance.npcRef === id) {
        pendingModules.push(instance.moduleRef); visit(instance.parameters);
        if (modules.has(instance.moduleRef) && modules.get(instance.moduleRef)!.version !== instance.version)
          diagnostics.push({ severity: 'error', code: 'PROJECT_MODULE_VERSION', entityId: instance.id, property: 'version' });
      }
      for (const [questRef, campaign] of index.campaigns) if (campaign.definition.transitions.some(t => t.npcRefs.includes(id))) pendingQuests.push(questRef);
    }
    while (pendingQuests.length) {
      const id = pendingQuests.pop()!;
      if (questIds.has(id)) continue;
      const campaign = index.campaigns.get(id);
      if (!campaign) continue; // Legacy references remain owned by the legacy exporter.
      questIds.add(id);
      for (const transition of campaign.definition.transitions) pendingNpcs.push(...transition.npcRefs);
      for (const prerequisite of campaign.definition.prerequisites) pendingQuests.push(prerequisite.questRef);
      for (const objective of campaign.definition.objectives) if (objective.kind === 'quest-status') pendingQuests.push(objective.questRef);
      for (const reward of campaign.definition.rewards) if (reward.reputationNpcRef !== null) pendingNpcs.push(reward.reputationNpcRef);
    }
    while (pendingModules.length) {
      const id = pendingModules.pop()!;
      if (moduleIds.has(id)) continue;
      moduleIds.add(id);
      const module = modules.get(id);
      if (!module) { diagnostics.push({ severity: 'error', code: 'PROJECT_INVALID_REFERENCE', entityId: id, property: 'moduleRef' }); continue; }
      visit(module.definition);
    }
  }
  const sortedQuests = [...questIds].sort();
  for (const id of resources) if (!project.semantics.resources.some(resource => resource.id === id))
    diagnostics.push({ severity: 'error', code: 'PROJECT_INVALID_REFERENCE', entityId: id, property: 'resourceRef' });
  return { version: 1, rootNpcRef, npcRefs: [...npcIds].sort(), dialogueRefs: [...dialogueIds].sort(),
    campaigns: sortedQuests.map(questRef => ({ questRef, descriptor: index.campaigns.get(questRef)!.descriptor })),
    modules: [...moduleIds].sort().filter(id => modules.has(id)).map(moduleRef => ({ moduleRef, version: modules.get(moduleRef)!.version,
      profile: modules.get(moduleRef)!.profile, execution: modules.get(moduleRef)!.profile === SERVICE_MODULE_PROFILE ? 'native-action' : 'unavailable' })),
    resourceRefs: [...resources].sort(), requiresOtherNpcs: npcIds.size > 1,
    extensionEvents: sortedQuests.flatMap(questRef => index.campaigns.get(questRef)!.definition.objectives
      .filter(objective => objective.kind === 'extension-event').map(objective => ({ questRef, objectiveRef: objective.id, event: objective.event, target: objective.target }))),
    diagnostics };
}
