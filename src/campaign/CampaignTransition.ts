/** Pure lifecycle/effect plans; applying one requires a serialized, durable runtime journal, NOT a fake save receipt. */
import type { CampaignStatus, CampaignTransition } from './CampaignDefinition.js';
import type { ResolvedCampaign } from './CampaignProject.js';

export interface CampaignState {
  readonly instanceId: string;
  readonly descriptor: string;
  readonly status: Exclude<CampaignStatus, 'none'>;
  readonly stageRef: string | null;
  readonly revision: number;
  readonly closedAt: number | null;
}
export interface CampaignReceipt {
  readonly id: string;
  readonly descriptor: string;
  readonly instanceId: string;
}
export interface CampaignObservation {
  readonly credits: number;
  readonly inventory: ReadonlyMap<number, number>;
  /** Executor-owned admission observation, not a claim about native inventory geometry. */
  readonly rewardInventoryAvailable: boolean;
  readonly blockPosition: { readonly x: number; readonly y: number; readonly z: number } | null;
  readonly questStatuses: ReadonlyMap<string, CampaignStatus>;
  readonly reputation: ReadonlyMap<string, number>;
}
export interface CampaignTransitionRequest {
  readonly worldId: string;
  readonly playerId: string;
  readonly npcDefinitionId: string;
  readonly projectId: string;
  readonly transitionRef: string;
  readonly invocationId: string;
  /** Durable decision identity: a fresh choice is distinct from retrying the same callback, even within a conversation cycle. */
  readonly decisionId: string;
  /** Snapshot captured at conversation creation, including an already terminal occurrence. */
  readonly attachedInstanceId: string | null;
  /** Current binding: attachment, or the instance started by this same conversation. */
  readonly boundInstanceId: string | null;
  /** Fresh executor-proposed identity, used only for an admitted start. */
  readonly proposedInstanceId: string;
  readonly clock: number;
  readonly current: CampaignState | null;
  /** Full admitted history for this address/player, including old occurrences. */
  readonly receipts: readonly CampaignReceipt[];
  readonly observation: CampaignObservation;
}
export interface CampaignEffectPlan {
  readonly withdraw: readonly { readonly typeId: number; readonly count: number }[];
  readonly grant: { readonly typeId: number; readonly count: number } | null;
  readonly credits: number;
  readonly reputation: { readonly npcRef: string; readonly delta: number } | null;
}
export type CampaignTransitionPlan =
  | { readonly kind: 'refused'; readonly reason: string }
  | { readonly kind: 'replay'; readonly receipt: CampaignReceipt }
  | { readonly kind: 'apply'; readonly expected: CampaignState | null; readonly next: CampaignState;
      readonly receipt: CampaignReceipt; readonly effects: CampaignEffectPlan };

const refusal = (reason: string): CampaignTransitionPlan => ({ kind: 'refused', reason });
const nonnegative = (value: number) => Number.isSafeInteger(value) && value >= 0;
const identity = (value: string) => typeof value === 'string' && value.length > 0 && new TextEncoder().encode(value).length <= 255;

/** Canonical claim identity, available before observations so pending journal barriers cannot be bypassed by a now-failing guard. */
export function campaignReceiptId(campaign: ResolvedCampaign, transition: CampaignTransition,
  request: Pick<CampaignTransitionRequest, 'worldId' | 'playerId' | 'invocationId' | 'decisionId' | 'boundInstanceId'>): string {
  const hasEffects = transition.rewardRef !== null || campaign.definition.objectives.some(item =>
    transition.objectiveRefs.includes(item.id) && item.kind === 'deliver-items');
  return JSON.stringify([request.worldId, request.playerId, campaign.scope.projectId, campaign.scope.moduleId, campaign.scope.key,
    transition.kind === 'start' ? 'invocation' : hasEffects ? 'instance' : 'decision',
    transition.kind === 'start' ? request.invocationId : hasEffects ? request.boundInstanceId : [request.invocationId, request.decisionId], transition.id]);
}

/**
 * Recheck every guard at the effect boundary. Dialogue visibility alone never authorizes a reward.
 * Definitions must have passed indexProjectCampaigns; observations and journal history belong to this world/player/address.
 * Returns data only: no Java calls, SQL changes, clock reads, random IDs or in-memory mutation.
 */
export function planCampaignTransition(campaign: ResolvedCampaign, request: CampaignTransitionRequest): CampaignTransitionPlan {
  const transition = campaign.definition.transitions.find(item => item.id === request.transitionRef);
  if (!transition) return refusal('transition-missing');
  if (!transition.npcRefs.includes(request.npcDefinitionId)) return refusal('actor-not-authorized');
  if (request.projectId !== campaign.scope.projectId) return refusal('cross-project');
  if (![request.worldId, request.playerId, request.invocationId, request.decisionId, request.proposedInstanceId].every(identity)
    || request.boundInstanceId !== null && !identity(request.boundInstanceId)
    || request.attachedInstanceId !== null && !identity(request.attachedInstanceId)) return refusal('invalid-identity');
  if (!nonnegative(request.clock)) return refusal('invalid-clock');
  const objectiveIds = new Set(transition.objectiveRefs);
  const objectives = campaign.definition.objectives.filter(item => objectiveIds.has(item.id));
  const receiptId = campaignReceiptId(campaign, transition, request);
  const receipts = request.receipts.filter(receipt => receipt.id === receiptId);
  if (receipts.length > 1) return refusal('ambiguous-receipt');
  if (receipts.length) {
    const receipt = receipts[0];
    if (receipt.descriptor !== campaign.descriptor) return refusal('definition-changed');
    return { kind: 'replay', receipt: { ...receipt } };
  }
  const current = request.current;
  if (current !== null) {
    if (current.descriptor !== campaign.descriptor) return refusal('definition-changed');
    if (!identity(current.instanceId) || !nonnegative(current.revision)
      || (current.status === 'active' ? current.closedAt !== null || current.stageRef === null || !campaign.stages.includes(current.stageRef)
        : !['complete', 'failed', 'abandoned'].includes(current.status) || current.stageRef !== null || current.closedAt === null || !nonnegative(current.closedAt)))
      return refusal('invalid-state');
  }
  if (transition.kind === 'start') {
    if (request.boundInstanceId !== null) return refusal('stale-invocation');
    if (current !== null) {
      if (current.status === 'active') return refusal('already-active');
      if (campaign.definition.repeatability === 'never'
        || campaign.definition.repeatability === 'after-complete' && current.status !== 'complete') return refusal('not-repeatable');
      if (request.clock < current.closedAt!) return refusal('clock-regression');
      if (request.clock - current.closedAt! < campaign.definition.cooldownMs) return refusal('cooldown');
    }
    if (request.attachedInstanceId !== (current?.instanceId ?? null)) return refusal('stale-attachment');
    if (request.proposedInstanceId === current?.instanceId || request.receipts.some(receipt => receipt.instanceId === request.proposedInstanceId))
      return refusal('instance-reused');
    for (const prerequisite of campaign.definition.prerequisites) if ((request.observation.questStatuses.get(prerequisite.questRef) ?? 'none') !== prerequisite.status)
      return refusal('prerequisite');
  } else {
    if (current === null || request.boundInstanceId !== current.instanceId) return refusal('stale-instance');
    if (current.status !== 'active' || current.stageRef !== transition.fromStageRef) return refusal('stage-mismatch');
    if (current.revision === Number.MAX_SAFE_INTEGER) return refusal('revision-overflow');
  }
  const observation = request.observation;
  if (!nonnegative(observation.credits)) return refusal('invalid-observation');
  const withdrawal = new Map<number, number>(), requirements = new Map<number, number>();
  for (const objective of objectives) {
    switch (objective.kind) {
      case 'deliver-items': withdrawal.set(objective.typeId, (withdrawal.get(objective.typeId) ?? 0) + objective.count); break;
      case 'hold-items': requirements.set(objective.typeId, Math.max(requirements.get(objective.typeId) ?? 0, objective.count)); break;
      case 'credits': if (observation.credits < objective.amount) return refusal('credits-objective'); break;
      case 'at-block':
        if (!observation.blockPosition || ['x', 'y', 'z'].some(axis => observation.blockPosition![axis as 'x' | 'y' | 'z'] !== objective[axis as 'x' | 'y' | 'z']))
          return refusal('position-objective');
        break;
      case 'quest-status': if ((observation.questStatuses.get(objective.questRef) ?? 'none') !== objective.status) return refusal('quest-objective'); break;
      case 'extension-event': return refusal('extension-required');
    }
  }
  for (const [typeId, count] of withdrawal) {
    if (count > 2147483647) return refusal('delivery-overflow');
    requirements.set(typeId, Math.max(requirements.get(typeId) ?? 0, count));
  }
  for (const [typeId, count] of requirements) {
    const available = observation.inventory.get(typeId) ?? 0;
    if (!nonnegative(available) || available > 2147483647) return refusal('invalid-observation');
    if (available < count) return refusal('inventory-objective');
  }
  const reward = campaign.definition.rewards.find(item => item.id === transition.rewardRef);
  if (reward) {
    if (!Number.isSafeInteger(observation.credits + reward.credits)) return refusal('credits-overflow');
    if (reward.count > 0) {
      if (!observation.rewardInventoryAvailable) return refusal('reward-inventory-unavailable');
      const available = observation.inventory.get(reward.typeId) ?? 0;
      if (!nonnegative(available) || available > 2147483647) return refusal('invalid-observation');
      if (available - (withdrawal.get(reward.typeId) ?? 0) + reward.count > 2147483647) return refusal('inventory-overflow');
    }
    if (reward.reputationNpcRef !== null) {
      const value = observation.reputation.get(reward.reputationNpcRef) ?? 0, next = value + reward.reputationDelta;
      if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) return refusal('invalid-observation');
      if (next < -2147483648 || next > 2147483647) return refusal('reputation-overflow');
    }
  }
  const status = transition.kind === 'complete' ? 'complete' : transition.kind === 'fail' ? 'failed' : transition.kind === 'abandon' ? 'abandoned' : 'active';
  const instanceId = transition.kind === 'start' ? request.proposedInstanceId : current!.instanceId;
  return { kind: 'apply', expected: current === null ? null : { ...current },
    next: { instanceId, descriptor: campaign.descriptor, status, stageRef: transition.toStageRef,
      revision: transition.kind === 'start' ? 0 : current!.revision + 1, closedAt: status === 'active' ? null : request.clock },
    receipt: { id: receiptId, descriptor: campaign.descriptor, instanceId },
    effects: { withdraw: [...withdrawal].sort(([a], [b]) => a - b).map(([typeId, count]) => ({ typeId, count })),
      grant: reward && reward.count > 0 ? { typeId: reward.typeId, count: reward.count } : null,
      credits: reward?.credits ?? 0, reputation: reward && reward.reputationNpcRef !== null ? { npcRef: reward.reputationNpcRef, delta: reward.reputationDelta } : null } };
}
