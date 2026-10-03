/** Closed compilation declarations for central structured campaigns; no project/UI/Java-source dependency. */
import { CAMPAIGN_PROFILE, decodeCampaignDefinition, validateCampaignStructure, campaignSemanticDescriptor,
  type CampaignDefinition } from '../campaign/CampaignDefinition.js';
import { assertProjectJson, ProjectError } from '../project/ProjectSchema.js';
import { validatePersistenceScope } from '../db/PersistenceScope.js';
import type { DialoguePersistence } from '../db/DialoguePersistence.js';
import type { ResolvedCampaign } from '../campaign/CampaignProject.js';
import { luaStringLiteral, decodeLuaStringContent } from '../emitter/LuaText.js';
import type { HookDefinition } from './Hook.js';

export interface DialogueCampaignDefinition {
  readonly questRef: string;
  readonly scope: { readonly projectId: string; readonly moduleId: string; readonly key: string };
  readonly stages: readonly string[];
  readonly definition: CampaignDefinition;
}
export interface DialogueCampaignBundle {
  readonly version: 1;
  readonly npcDefinitionId: string;
  readonly campaigns: readonly DialogueCampaignDefinition[];
}
export interface DialogueCampaignAction { readonly kind: 'campaign-transition'; readonly questId: string; readonly transitionId: string }
export interface DialogueCampaignDiagnostic { readonly code: string; readonly property: string }
export const DIALOGUE_CAMPAIGN_LIMITS = Object.freeze({ bytes: 2 * 1024 * 1024, campaigns: 512, stages: 512 });
export const DIALOGUE_CAMPAIGN_SESSION = '__npc_campaign_session';
const validId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);

/** Admission does not trust a supplied rule descriptor; it derives storage semantics from complete rules. */
export function decodeDialogueCampaignBundle(value: unknown): { bundle: DialogueCampaignBundle | null; diagnostics: DialogueCampaignDiagnostic[] } {
  const diagnostics: DialogueCampaignDiagnostic[] = [];
  const report = (code: string, property: string) => diagnostics.push({ code, property });
  try { assertProjectJson(value, DIALOGUE_CAMPAIGN_LIMITS.bytes); }
  catch (error) { return { bundle: null, diagnostics: [{ code: error instanceof ProjectError ? error.code : 'CAMPAIGN_INVALID_JSON', property: '' }] }; }
  const record = (value: unknown, keys: readonly string[], path: string): Record<string, unknown> => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) { report('CAMPAIGN_OBJECT', path); return {}; }
    const data = value as Record<string, unknown>;
    for (const key of Object.keys(data)) if (!keys.includes(key)) report('CAMPAIGN_PROPERTY', path + '.' + key);
    return data;
  };
  const list = (value: unknown, maximum: number, path: string): unknown[] => {
    if (!Array.isArray(value)) { report('CAMPAIGN_ARRAY', path); return []; }
    if (value.length > maximum) { report('CAMPAIGN_COLLECTION_LIMIT', path); return []; }
    return value;
  };
  const data = record(value, ['version', 'npcDefinitionId', 'campaigns'], '');
  if (data.version !== 1) report('CAMPAIGN_ENUM', 'version');
  if (!validId(data.npcDefinitionId)) report('CAMPAIGN_ID', 'npcDefinitionId');
  const campaigns: DialogueCampaignDefinition[] = [], ids = new Set<string>(), addresses = new Set<string>();
  for (const [i, value] of list(data.campaigns, DIALOGUE_CAMPAIGN_LIMITS.campaigns, 'campaigns').entries()) {
    const path = 'campaigns.' + i, item = record(value, ['questRef', 'scope', 'stages', 'definition'], path);
    if (!validId(item.questRef)) report('CAMPAIGN_ID', path + '.questRef');
    const stages = list(item.stages, DIALOGUE_CAMPAIGN_LIMITS.stages, path + '.stages');
    for (const [j, stage] of stages.entries()) if (!validId(stage)) report('CAMPAIGN_ID', path + '.stages.' + j);
    if (new Set(stages).size !== stages.length) report('CAMPAIGN_DUPLICATE_ID', path + '.stages');
    const rawScope = record(item.scope, ['projectId', 'moduleId', 'key'], path + '.scope');
    let scope;
    try { scope = validatePersistenceScope(rawScope); }
    catch { report('CAMPAIGN_NAMESPACE_INVALID', path + '.scope'); continue; }
    if (typeof rawScope.key !== 'string' || !rawScope.key || new TextEncoder().encode(rawScope.key).length + scope.moduleId.length + 1 > 255) {
      report('CAMPAIGN_STORAGE_KEY', path + '.scope.key'); continue;
    }
    const decoded = decodeCampaignDefinition(item.definition);
    for (const issue of decoded.diagnostics) report(issue.code, path + '.definition.' + issue.property);
    if (!decoded.definition) continue;
    const definition = decoded.definition;
    for (const issue of validateCampaignStructure(definition, stages as string[])) report(issue.code, path + '.definition.' + issue.property);
    const address = JSON.stringify([scope.projectId, scope.moduleId, rawScope.key]);
    if (addresses.has(address)) report('CAMPAIGN_STORAGE_COLLISION', path + '.scope');
    addresses.add(address);
    for (const id of [item.questRef, ...stages, ...definition.objectives.map(o => o.id), ...definition.rewards.map(r => r.id), ...definition.transitions.map(t => t.id)]) {
      if (ids.has(id as string)) report('CAMPAIGN_DUPLICATE_ID', path);
      ids.add(id as string);
    }
    campaigns.push({ questRef: item.questRef as string, scope: { ...scope, key: rawScope.key }, stages: stages as string[], definition });
  }
  const byId = new Map(campaigns.map(c => [c.questRef, c]));
  for (const [i, campaign] of campaigns.entries()) {
    for (const [j, prerequisite] of campaign.definition.prerequisites.entries()) if (prerequisite.questRef === campaign.questRef)
      report('CAMPAIGN_SELF_PREREQUISITE', 'campaigns.' + i + '.definition.prerequisites.' + j);
    const references = [...campaign.definition.prerequisites.map(p => p.questRef),
      ...campaign.definition.objectives.filter(o => o.kind === 'quest-status').map(o => o.questRef)];
    for (const id of references) {
      const target = byId.get(id);
      if (!target) report('CAMPAIGN_QUEST_REFERENCE', 'campaigns.' + i + '.definition');
      else if (target.scope.projectId !== campaign.scope.projectId) report('CAMPAIGN_CROSS_PROJECT', 'campaigns.' + i + '.scope');
    }
  }
  const done = new Set<string>(), active = new Set<string>();
  for (const campaign of campaigns) {
    if (done.has(campaign.questRef)) continue;
    const stack = [{ id: campaign.questRef, exit: false }];
    while (stack.length) {
      const frame = stack.pop()!;
      if (frame.exit) { active.delete(frame.id); done.add(frame.id); continue; }
      if (active.has(frame.id)) { report('CAMPAIGN_PREREQUISITE_CYCLE', 'campaigns'); continue; }
      if (done.has(frame.id)) continue;
      active.add(frame.id); stack.push({ id: frame.id, exit: true });
      for (const prerequisite of [...(byId.get(frame.id)?.definition.prerequisites ?? [])].reverse())
        if (prerequisite.status !== 'none') stack.push({ id: prerequisite.questRef, exit: false });
    }
  }
  return { bundle: diagnostics.length ? null : { version: 1, npcDefinitionId: data.npcDefinitionId as string,
    campaigns: campaigns.sort((a, b) => a.questRef < b.questRef ? -1 : 1) }, diagnostics };
}

/** Reuse the central identity/descriptor recipe instead of trusting transport-generated descriptors. */
export function resolveDialogueCampaign(campaign: DialogueCampaignDefinition): ResolvedCampaign {
  const stages = [...campaign.stages].sort();
  const scope = { projectId: campaign.scope.projectId, moduleId: campaign.scope.moduleId, key: campaign.scope.key };
  return { ...campaign, scope, stages, descriptor: JSON.stringify({ profile: CAMPAIGN_PROFILE, questRef: campaign.questRef, scope,
    stages, rules: campaignSemanticDescriptor(campaign.definition) }) };
}

/** No numeric rules live on action blocks: only stable central references. */
export function decodeDialogueCampaignAction(value: unknown): { action: DialogueCampaignAction | null; diagnostics: DialogueCampaignDiagnostic[] } {
  const diagnostics: DialogueCampaignDiagnostic[] = [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { action: null, diagnostics: [{ code: 'EXPECTED_OBJECT', property: '' }] };
  const data = value as Record<string, unknown>;
  for (const key of Object.keys(data)) if (!['kind', 'questId', 'transitionId'].includes(key)) diagnostics.push({ code: 'UNSUPPORTED_PROPERTY', property: key });
  if (data.kind !== 'campaign-transition') diagnostics.push({ code: 'UNSUPPORTED_ACTION', property: 'kind' });
  for (const key of ['questId', 'transitionId']) if (!validId(data[key])) diagnostics.push({ code: 'INVALID_ACTION_ARGUMENT', property: key });
  return { action: diagnostics.length ? null : { kind: 'campaign-transition', questId: data.questId as string, transitionId: data.transitionId as string }, diagnostics };
}

export const DIALOGUE_CAMPAIGN_ACTIONS = Object.freeze({ 'campaign-transition': Object.freeze({
  kind: 'campaign-transition' as const, capability: 'persistence.campaign.transition', nativeMethod: '_campaignTransition',
  execution: 'owned-lua-helper-not-yet-qualified', effect: 'player.campaign-and-declared-effects', scope: 'player' as const,
  completion: 'return-only' as const, resultType: 'integer' as const, results: Object.freeze([0, 1]),
  resultMeanings: Object.freeze({ 0: 'journal-confirmed-or-already-committed', 1: 'guard-refused-before-effects' }), failures: Object.freeze([1]),
  constraints: Object.freeze({ requiresWorldBoundHsql: true, journaled: true, worldSaveAtomic: false, automaticRetry: false, centralRulesOnly: true }),
  signature: Object.freeze({ questId: 'utf8-identity' as const, transitionId: 'utf8-identity' as const }),
  ui: Object.freeze({ block: 'npc_campaign_transition', fields: Object.freeze(['QUEST_REF', 'TRANSITION_REF']) }),
}) });

/** Integer callback, with the shared conversation attachment captured by compiler-owned create code. */
export function createDialogueCampaignHook(action: DialogueCampaignAction): HookDefinition {
  const decoded = decodeDialogueCampaignAction(action);
  if (!decoded.action) throw new Error('INVALID_CAMPAIGN_ACTION');
  return { funcName: 'campaignTransitionHook', parameterNames: ['session', 'questRef', 'transitionRef'],
    params: [DIALOGUE_CAMPAIGN_SESSION, luaStringLiteral(action.questId), luaStringLiteral(action.transitionId)],
    body: ['return _campaignTransition(dialogObject, session, questRef, transitionRef);'], action: { ...decoded.action } };
}

/**
 * Read only the compiler-owned attachment shape, without trusting a hook name.
 * Rules and actor authority must still come from a complete project context.
 * @param body Complete callback body; unrelated source returns null.
 * @param parameters Exact formal arguments after dialog/context parameters.
 * @param arguments_ Create-time session reference and two literal business IDs.
 * @returns Closed reference, never copied SQL rules or executable source.
 * @throws {Error} On a recognized callback with malformed/unbound data.
 * @example readDialogueCampaignHook('return _campaignTransition(dialogObject, session, questRef, transitionRef);', ['session','questRef','transitionRef'], ['__npc_campaign_session','"quest"','"start"']);
 */
export function readDialogueCampaignHook(body: string, parameters: readonly string[], arguments_: readonly string[]): DialogueCampaignAction | null {
  if (body.trim() !== 'return _campaignTransition(dialogObject, session, questRef, transitionRef);'
      || JSON.stringify(parameters) !== '["session","questRef","transitionRef"]') return null;
  if (arguments_.length !== 3 || arguments_[0] !== DIALOGUE_CAMPAIGN_SESSION
      || arguments_.slice(1).some(value => !/^"(?:[^"\\]|\\.)*"$/.test(value))) throw new Error('INVALID_IMPORTED_CAMPAIGN_BINDING');
  const decoded = decodeDialogueCampaignAction({ kind: 'campaign-transition',
    questId: decodeLuaStringContent(arguments_[1].slice(1, -1)), transitionId: decodeLuaStringContent(arguments_[2].slice(1, -1)) });
  if (!decoded.action) throw new Error('INVALID_IMPORTED_CAMPAIGN_BINDING');
  return decoded.action;
}

/** Context checks keep event assumptions and unqualified lifecycle distinctions out of native execution. */
export function validateDialogueCampaignContext(bundle: DialogueCampaignBundle, persistence: DialoguePersistence | null,
  actions: readonly { readonly nodeId: string; readonly action: DialogueCampaignAction }[]): (DialogueCampaignDiagnostic & { readonly nodeId: string | null })[] {
  const diagnostics: (DialogueCampaignDiagnostic & { nodeId: string | null })[] = [];
  const report = (code: string, property: string, nodeId: string | null = null) => diagnostics.push({ code, property, nodeId });
  if (!persistence) report('PERSISTENCE_REQUIRED', 'persistence');
  else if (!persistence.features.includes('campaigns')) report('PERSISTENCE_FEATURE_REQUIRED', 'persistence.features');
  const campaigns = new Map(bundle.campaigns.map(c => [c.questRef, c]));
  for (const [i, campaign] of bundle.campaigns.entries()) {
    if (persistence && campaign.scope.projectId !== persistence.scope.projectId) report('CAMPAIGN_CROSS_PROJECT', 'campaigns.campaigns.' + i + '.scope');
    if (campaign.definition.objectives.some(o => o.kind === 'extension-event')) report('CAMPAIGN_EXTENSION_REQUIRED', 'campaigns.campaigns.' + i + '.definition.objectives');
    // The native hook has no proven fresh-choice token. Business/simulator
    // decisions can cycle, but native stage cycles cannot acquire guessed IDs.
    const edges = campaign.definition.transitions.filter(t => t.fromStageRef !== null && t.toStageRef !== null);
    for (const stage of campaign.stages) {
      const seen = new Set<string>(), pending = edges.filter(t => t.fromStageRef === stage).map(t => t.toStageRef!);
      while (pending.length) {
        const target = pending.pop()!;
        if (target === stage) { report('CAMPAIGN_NATIVE_DECISION_ID_UNAVAILABLE', 'campaigns.campaigns.' + i + '.definition.transitions'); break; }
        if (seen.has(target)) continue;
        seen.add(target); pending.push(...edges.filter(t => t.fromStageRef === target).map(t => t.toStageRef!));
      }
    }
  }
  for (const { action, nodeId } of actions) {
    const campaign = campaigns.get(action.questId);
    if (!campaign) { report('CAMPAIGN_QUEST_REFERENCE', 'action.questId', nodeId); continue; }
    const transition = campaign.definition.transitions.find(t => t.id === action.transitionId);
    if (!transition) report('CAMPAIGN_TRANSITION_REFERENCE', 'action.transitionId', nodeId);
    else if (!transition.npcRefs.includes(bundle.npcDefinitionId)) report('CAMPAIGN_TRANSITION_ACTOR', 'action.transitionId', nodeId);
  }
  return diagnostics;
}
