/** Resolve pinned project services without executable input or duplicated native semantics. */
import type { NpcProject, ProjectNode, ProjectObject } from './ProjectTypes.js';
import { ProjectError } from './ProjectSchema.js';
import { bindServiceModule, SERVICE_MODULE_PROFILE } from './ServiceModule.js';
import { CAMPAIGN_PROFILE, decodeCampaignDefinition, validateCampaignStructure } from '../campaign/CampaignDefinition.js';
import { decodeDialoguePersistentMutation } from '../core/DialoguePersistentMutations.js';

function fail(code: string, property: string): never { throw new ProjectError(code, property); }

/** Includes derived stock initializers: both entries must retain their binding on recapture. */
export function isProjectServiceEntry(entry: ProjectObject): boolean {
  return Object.hasOwn(entry, 'serviceInstanceRef') || Object.hasOwn(entry, 'serviceStockInstanceRef');
}

/**
 * Resolve an entry of an already shape-admitted project. The exclusive reference
 * owns the entire action: no per-node action, condition, variable binding or Lua
 * override can silently change a versioned service. Campaign references retain
 * central IDs rather than being rewritten into legacy dialogue-local SQL keys.
 * Persistent feature/result-route admission remains the shared IR compiler's job.
 * This pure projection neither executes effects nor changes world progression.
 */
export function resolveProjectServiceEntry(project: NpcProject, node: Pick<ProjectNode, 'id' | 'dialogueRef' | 'entry'>): ProjectObject {
  if (!isProjectServiceEntry(node.entry)) return node.entry;
  const initialize = Object.hasOwn(node.entry, 'serviceStockInstanceRef');
  const field = initialize ? 'serviceStockInstanceRef' : 'serviceInstanceRef';
  const keys = initialize ? [field, 'stockCount'] : [field];
  if (Object.keys(node.entry).length !== keys.length || keys.some(key => !Object.hasOwn(node.entry, key))) fail('SERVICE_ENTRY_OVERRIDE', 'entry');
  const reference = node.entry[field];
  const instance = typeof reference === 'string' ? project.semantics.moduleInstances.find(item => item.id === reference) : undefined;
  if (!instance) fail('SERVICE_REFERENCE', 'entry.' + field);
  const module = project.semantics.modules.find(item => item.id === instance.moduleRef);
  if (!module) fail('SERVICE_MODULE_REFERENCE', 'moduleRef');
  if (module.profile !== SERVICE_MODULE_PROFILE) fail('PROJECT_MODULE_IMPLEMENTATION_UNAVAILABLE', 'moduleRef');
  const bound = bindServiceModule(module, instance);
  const dialogue = project.semantics.dialogues.find(item => item.id === node.dialogueRef);
  if (!dialogue) fail('SERVICE_DIALOGUE_REFERENCE', 'dialogueRef');
  if (bound.npcRef !== dialogue.npcRef) fail('SERVICE_OWNER', 'npcRef');
  const scope = project.semantics.namespaces.find(item => item.id === dialogue.namespaceRef);
  if (!scope || bound.namespaceRef !== scope.id) fail('SERVICE_NAMESPACE', 'namespaceRef');
  const action = bound.action;
  if (initialize) {
    if (action.kind !== 'stock-purchase') fail('SERVICE_STOCK_MERCHANT_REQUIRED', 'entry.' + field);
    const decoded = decodeDialoguePersistentMutation({ kind: 'stock-initialize', shopId: action.shopId, typeId: action.typeId, count: node.entry.stockCount });
    if (!decoded.action) fail('SERVICE_STOCK_INVALID', 'entry.stockCount');
    return { action: { ...decoded.action } as unknown as ProjectObject };
  }
  // The canonical action decoder admitted literal JSON. Its public union also
  // describes unrelated reference-bearing actions, whose interfaces deliberately
  // lack a JSON index signature; no such action can arise from this closed profile.
  if (action.kind !== 'campaign-transition') return { action: { ...action } as unknown as ProjectObject };
  const quest = project.semantics.quests.find(item => item.id === action.questId);
  if (!quest || quest.profile !== CAMPAIGN_PROFILE) fail('SERVICE_CAMPAIGN_REFERENCE', 'action.questId');
  const decoded = decodeCampaignDefinition(quest.definition);
  if (!decoded.definition || validateCampaignStructure(decoded.definition, quest.stageRefs).length) fail('SERVICE_CAMPAIGN_DEFINITION', 'definition');
  const definition = decoded.definition;
  const transition = definition.transitions.find(item => item.id === action.transitionId);
  if (!transition) fail('SERVICE_CAMPAIGN_TRANSITION', 'action.transitionId');
  if (!transition.npcRefs.includes(dialogue.npcRef)) fail('SERVICE_CAMPAIGN_ACTOR', 'action.transitionId');
  if (project.semantics.namespaces.find(item => item.id === quest.namespaceRef)?.projectId !== scope.projectId) fail('SERVICE_CAMPAIGN_SCOPE', 'action.questId');
  const service = module.definition.service;
  const valid = service === 'delivery'
    ? ['advance', 'complete'].includes(transition.kind) && definition.objectives.some(item => item.kind === 'deliver-items' && transition.objectiveRefs.includes(item.id))
    : transition.kind === 'complete' && transition.rewardRef !== null;
  if (!valid) fail('SERVICE_PURPOSE', 'action.transitionId');
  return { action: { kind: action.kind, questRef: action.questId, transitionRef: action.transitionId } };
}
