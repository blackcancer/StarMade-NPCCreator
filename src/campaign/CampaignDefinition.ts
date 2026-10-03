/** @fileoverview Closed, versioned quest rules shared by project authoring, compilation and simulation. */
import { assertProjectJson, ProjectError } from '../project/ProjectSchema.js';

export const CAMPAIGN_PROFILE = 'structured-quest/v1' as const;
export const CAMPAIGN_LIMITS = Object.freeze({ bytes: 512 * 1024, objectives: 512, transitions: 512, rewards: 256, prerequisites: 128, actors: 64 });
export type CampaignStatus = 'none' | 'active' | 'complete' | 'failed' | 'abandoned';
export interface CampaignDiagnostic { readonly code: string; readonly property: string }
export interface CampaignPrerequisite { readonly questRef: string; readonly status: CampaignStatus }
interface Named { readonly id: string; readonly name: string }
interface Objective extends Named { readonly stageRef: string }
export type CampaignObjective =
  | (Objective & { readonly kind: 'deliver-items' | 'hold-items'; readonly typeId: number; readonly count: number })
  | (Objective & { readonly kind: 'credits'; readonly amount: number })
  | (Objective & { readonly kind: 'at-block'; readonly x: number; readonly y: number; readonly z: number })
  | (Objective & { readonly kind: 'quest-status'; readonly questRef: string; readonly status: CampaignStatus })
  | (Objective & { readonly kind: 'extension-event'; readonly event: string; readonly target: string });
export interface CampaignReward extends Named {
  readonly credits: number; readonly typeId: number; readonly count: number;
  readonly reputationNpcRef: string | null; readonly reputationDelta: number;
}
export interface CampaignTransition extends Named {
  readonly kind: 'start' | 'advance' | 'complete' | 'fail' | 'abandon';
  readonly npcRefs: readonly string[];
  readonly fromStageRef: string | null; readonly toStageRef: string | null;
  readonly objectiveRefs: readonly string[]; readonly rewardRef: string | null;
}
export interface CampaignDefinition {
  readonly version: 1; readonly initialStageRef: string;
  readonly repeatability: 'never' | 'after-complete' | 'after-terminal'; readonly cooldownMs: number;
  readonly prerequisites: readonly CampaignPrerequisite[];
  readonly objectives: readonly CampaignObjective[]; readonly rewards: readonly CampaignReward[];
  readonly transitions: readonly CampaignTransition[];
}

type Shape = { kind: 'id' | 'name' | 'nullable-id' }
  | { kind: 'number'; minimum: number; maximum: number }
  | { kind: 'enum'; values: readonly (string | number)[] }
  | { kind: 'object'; fields: Readonly<Record<string, Shape>> }
  | { kind: 'array'; item: Shape; maximum: number; minimum: number }
  | { kind: 'union'; variants: Readonly<Record<string, Shape>> };
const id: Shape = { kind: 'id' }, name: Shape = { kind: 'name' }, nullable: Shape = { kind: 'nullable-id' };
const number = (minimum = 0, maximum = Number.MAX_SAFE_INTEGER): Shape => ({ kind: 'number', minimum, maximum });
const enumeration = (...values: (string | number)[]): Shape => ({ kind: 'enum', values });
const object = (fields: Record<string, Shape>): Shape => ({ kind: 'object', fields });
const array = (item: Shape, maximum: number, minimum = 0): Shape => ({ kind: 'array', item, maximum, minimum });
const status = enumeration('none', 'active', 'complete', 'failed', 'abandoned');
const objective = (kind: string, extra: Record<string, Shape>) => object({ id, name, kind: enumeration(kind), stageRef: id, ...extra });
const integer = number(-2147483648, 2147483647);
const schema = object({ version: enumeration(1), initialStageRef: id, repeatability: enumeration('never', 'after-complete', 'after-terminal'),
  cooldownMs: number(0, 2147483647000),
  prerequisites: array(object({ questRef: id, status }), CAMPAIGN_LIMITS.prerequisites),
  objectives: array({ kind: 'union', variants: {
    'deliver-items': objective('deliver-items', { typeId: number(1, 32767), count: number(1, 2147483647) }),
    'hold-items': objective('hold-items', { typeId: number(1, 32767), count: number(1, 2147483647) }),
    credits: objective('credits', { amount: number() }),
    'at-block': objective('at-block', { x: integer, y: integer, z: integer }),
    'quest-status': objective('quest-status', { questRef: id, status }),
    'extension-event': objective('extension-event', { event: id, target: name }),
  } }, CAMPAIGN_LIMITS.objectives),
  rewards: array(object({ id, name, credits: number(), typeId: number(0, 32767), count: number(0, 2147483647),
    reputationNpcRef: nullable, reputationDelta: integer }), CAMPAIGN_LIMITS.rewards),
  transitions: array(object({ id, name, kind: enumeration('start', 'advance', 'complete', 'fail', 'abandon'),
    npcRefs: array(id, CAMPAIGN_LIMITS.actors, 1), fromStageRef: nullable, toStageRef: nullable,
    objectiveRefs: array(id, CAMPAIGN_LIMITS.objectives), rewardRef: nullable }), CAMPAIGN_LIMITS.transitions, 1),
});

/**
 * Decode bounded data without executing imported source, getters or arbitrary conditions.
 * @param value Untrusted definition, separate from mutable labels and native deployed identities.
 * @returns A caller-owned complete definition or blocking diagnostics, never a partial rule set.
 */
export function decodeCampaignDefinition(value: unknown): { definition: CampaignDefinition | null; diagnostics: CampaignDiagnostic[] } {
  const diagnostics: CampaignDiagnostic[] = [];
  const report = (code: string, property: string) => diagnostics.push({ code, property });
  try { assertProjectJson(value, CAMPAIGN_LIMITS.bytes); }
  catch (error) { return { definition: null, diagnostics: [{ code: error instanceof ProjectError ? error.code : 'CAMPAIGN_INVALID_JSON', property: '' }] }; }
  const visit = (value: unknown, shape: Shape, path: string): void => {
    switch (shape.kind) {
      case 'nullable-id': if (value === null) return;
      case 'id':
        if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)) report('CAMPAIGN_ID', path);
        return;
      case 'name': if (typeof value !== 'string' || value.length > 1024) report('CAMPAIGN_LABEL', path); return;
      case 'number':
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < shape.minimum || value > shape.maximum) report('CAMPAIGN_NUMBER', path);
        return;
      case 'enum': if (!shape.values.includes(value as string | number)) report('CAMPAIGN_ENUM', path); return;
      case 'array':
        if (!Array.isArray(value)) { report('CAMPAIGN_ARRAY', path); return; }
        if (value.length < shape.minimum || value.length > shape.maximum) { report('CAMPAIGN_COLLECTION_LIMIT', path); return; }
        value.forEach((item, index) => visit(item, shape.item, path + '.' + index)); return;
      case 'union': case 'object': {
        if (value === null || typeof value !== 'object' || Array.isArray(value)) { report('CAMPAIGN_OBJECT', path); return; }
        const data = value as Record<string, unknown>;
        if (shape.kind === 'union') {
          if (typeof data.kind !== 'string' || !Object.hasOwn(shape.variants, data.kind)) { report('CAMPAIGN_OBJECTIVE_KIND', path + '.kind'); return; }
          visit(data, shape.variants[data.kind], path); return;
        }
        for (const key of Object.keys(data)) if (!Object.hasOwn(shape.fields, key)) report('CAMPAIGN_PROPERTY', path + '.' + key);
        for (const [key, field] of Object.entries(shape.fields)) visit(data[key], field, path ? path + '.' + key : key);
      }
    }
  };
  visit(value, schema, '');
  if (diagnostics.length) return { definition: null, diagnostics };
  const definition = structuredClone(value) as unknown as CampaignDefinition;
  const unique = (values: readonly string[], path: string) => {
    if (new Set(values).size !== values.length) report('CAMPAIGN_DUPLICATE_ID', path);
  };
  unique([...definition.objectives, ...definition.rewards, ...definition.transitions].map(item => item.id), 'components');
  unique(definition.prerequisites.map(item => item.questRef), 'prerequisites');
  for (const [i, reward] of definition.rewards.entries()) {
    if ((reward.typeId === 0) !== (reward.count === 0)) report('CAMPAIGN_ITEM_REWARD', 'rewards.' + i);
    if ((reward.reputationNpcRef === null) !== (reward.reputationDelta === 0)) report('CAMPAIGN_REPUTATION_REWARD', 'rewards.' + i);
  }
  for (const [i, transition] of definition.transitions.entries()) {
    unique(transition.npcRefs, 'transitions.' + i + '.npcRefs'); unique(transition.objectiveRefs, 'transitions.' + i + '.objectiveRefs');
  }
  return { definition: diagnostics.length ? null : definition, diagnostics };
}

/**
 * Check explicit business stages and references without deriving step numbers from array order.
 * @param definition An admitted version-one definition.
 * @param stages Stable stage IDs from the owning ProjectQuest; labels are not progression keys.
 * @returns Graph/rule diagnostics; extension-event declarations remain data, never native capabilities.
 */
export function validateCampaignStructure(definition: CampaignDefinition, stages: readonly string[]): CampaignDiagnostic[] {
  const diagnostics: CampaignDiagnostic[] = [], stageIds = new Set(stages);
  const report = (code: string, property: string) => diagnostics.push({ code, property });
  const stage = (id: string | null, property: string) => {
    if (id !== null && !stageIds.has(id)) report('CAMPAIGN_STAGE_REFERENCE', property);
  };
  stage(definition.initialStageRef, 'initialStageRef');
  const objectives = new Map(definition.objectives.map(item => [item.id, item])), rewards = new Set(definition.rewards.map(item => item.id));
  const objectiveUse = new Set<string>(), rewardUse = new Set<string>();
  for (const [i, objective] of definition.objectives.entries()) stage(objective.stageRef, 'objectives.' + i + '.stageRef');
  const adjacency = new Map<string, string[]>(); let starts = 0;
  for (const [i, transition] of definition.transitions.entries()) {
    const path = 'transitions.' + i;
    stage(transition.fromStageRef, path + '.fromStageRef'); stage(transition.toStageRef, path + '.toStageRef');
    if (transition.kind === 'start') {
      starts++;
      if (transition.fromStageRef !== null || transition.toStageRef !== definition.initialStageRef || transition.objectiveRefs.length || transition.rewardRef !== null)
        report('CAMPAIGN_START_RULE', path);
    } else {
      if (transition.fromStageRef === null) report('CAMPAIGN_SOURCE_STAGE', path + '.fromStageRef');
      if (transition.kind === 'advance' ? transition.toStageRef === null : transition.toStageRef !== null) report('CAMPAIGN_TARGET_STAGE', path + '.toStageRef');
      if (transition.kind === 'fail' || transition.kind === 'abandon') {
        if (transition.objectiveRefs.length || transition.rewardRef !== null) report('CAMPAIGN_TERMINAL_EFFECT', path);
      }
    }
    for (const [j, id] of transition.objectiveRefs.entries()) {
      const objective = objectives.get(id); objectiveUse.add(id);
      if (!objective) report('CAMPAIGN_OBJECTIVE_REFERENCE', path + '.objectiveRefs.' + j);
      else if (objective.stageRef !== transition.fromStageRef) report('CAMPAIGN_OBJECTIVE_STAGE', path + '.objectiveRefs.' + j);
    }
    if (transition.rewardRef !== null) {
      if (!rewards.has(transition.rewardRef)) report('CAMPAIGN_REWARD_REFERENCE', path + '.rewardRef');
      if (rewardUse.has(transition.rewardRef)) report('CAMPAIGN_REWARD_OWNER', path + '.rewardRef');
      rewardUse.add(transition.rewardRef);
    }
    if (transition.fromStageRef !== null && transition.toStageRef !== null) {
      const next = adjacency.get(transition.fromStageRef) ?? []; next.push(transition.toStageRef); adjacency.set(transition.fromStageRef, next);
    }
  }
  if (starts === 0) report('CAMPAIGN_START_REQUIRED', 'transitions');
  const reached = new Set<string>(), pending = [definition.initialStageRef];
  while (pending.length) {
    const id = pending.pop()!; if (reached.has(id)) continue;
    reached.add(id); pending.push(...(adjacency.get(id) ?? []));
  }
  for (const id of stages) {
    if (!reached.has(id)) report('CAMPAIGN_STAGE_UNREACHABLE', 'stages.' + id);
    if (!definition.transitions.some(t => t.fromStageRef === id)) report('CAMPAIGN_OUTCOME_REQUIRED', 'stages.' + id);
  }
  const exits = new Set(definition.transitions.filter(t => t.kind === 'complete' || t.kind === 'fail' || t.kind === 'abandon').map(t => t.fromStageRef));
  const canReach = (source: string, targets: ReadonlySet<string | null>): boolean => {
    const seen = new Set<string>(), pending = [source];
    while (pending.length) {
      const id = pending.pop()!;
      if (targets.has(id)) return true;
      if (seen.has(id)) continue;
      seen.add(id); pending.push(...(adjacency.get(id) ?? []));
    }
    return false;
  };
  for (const id of stages) if (!canReach(id, exits)) report('CAMPAIGN_TERMINAL_UNREACHABLE', 'stages.' + id);
  // One claim per stable operation/occurrence. Repeated deliveries need distinct
  // objectives or a new occurrence, not a cycle that silently reuses a receipt.
  for (const [i, transition] of definition.transitions.entries()) {
    const deliveries = new Map<number, number>();
    for (const id of transition.objectiveRefs) {
      const objective = objectives.get(id);
      if (objective?.kind === 'deliver-items') deliveries.set(objective.typeId, (deliveries.get(objective.typeId) ?? 0) + objective.count);
    }
    if ([...deliveries.values()].some(count => count > 2147483647)) report('CAMPAIGN_DELIVERY_OVERFLOW', 'transitions.' + i);
    if ((deliveries.size || transition.rewardRef !== null) && transition.fromStageRef !== null && transition.toStageRef !== null
      && canReach(transition.toStageRef, new Set([transition.fromStageRef]))) report('CAMPAIGN_EFFECT_CYCLE', 'transitions.' + i);
  }
  for (const objective of definition.objectives) if (!objectiveUse.has(objective.id)) report('CAMPAIGN_OBJECTIVE_UNUSED', 'objectives.' + objective.id);
  for (const reward of definition.rewards) if (!rewardUse.has(reward.id)) report('CAMPAIGN_REWARD_UNUSED', 'rewards.' + reward.id);
  return diagnostics;
}

/** Immutable rule descriptor for storage/version conflict checks; display-only renames never remap progression. */
export function campaignSemanticDescriptor(definition: CampaignDefinition): string {
  const canonical = (value: unknown): string => {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    // All arrays in this closed schema are sets of stable references/components.
    // Inspector sorting is presentation, not an implicit storage migration.
    if (Array.isArray(value)) return '[' + value.map(canonical).sort().join(',') + ']';
    const data = value as Record<string, unknown>;
    return '{' + Object.keys(data).filter(key => key !== 'name').sort().map(key => JSON.stringify(key) + ':' + canonical(data[key])).join(',') + '}';
  };
  return canonical(definition);
}
