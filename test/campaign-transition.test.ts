import assert from 'node:assert/strict';
import { indexProjectCampaigns } from '../src/campaign/CampaignProject.js';
import { planCampaignTransition } from '../src/campaign/CampaignTransition.js';
import { campaignProjectFixture } from './campaign-fixtures.js';

function fixture() {
  const campaign = indexProjectCampaigns(campaignProjectFixture()).campaigns.get('delivery-quest');
  const request = { worldId: 'world', playerId: 'Alice', npcDefinitionId: 'recruiter', projectId: 'campaign', transitionRef: 'accept',
    invocationId: 'conversation-1', decisionId: 'choice-1', attachedInstanceId: null, boundInstanceId: null, proposedInstanceId: 'occurrence-1', clock: 1000, current: null, receipts: [],
    observation: { credits: 100, inventory: new Map([[5, 3]]), rewardInventoryAvailable: true, blockPosition: null,
      questStatuses: new Map(), reputation: new Map() } };
  return { campaign, request };
}
function started() {
  const { campaign, request } = fixture(), start = planCampaignTransition(campaign, request);
  assert.equal(start.kind, 'apply');
  return { campaign, request: { ...request, npcDefinitionId: 'trader', transitionRef: 'handover', current: start.next,
    attachedInstanceId: start.next.instanceId, boundInstanceId: start.next.instanceId, invocationId: 'conversation-2', receipts: [start.receipt] } };
}
function claim() {
  const { campaign, request } = started(), delivered = planCampaignTransition(campaign, request);
  assert.equal(delivered.kind, 'apply');
  return { campaign, request: { ...request, npcDefinitionId: 'commander', transitionRef: 'claim-reward', current: delivered.next,
    invocationId: 'conversation-3', receipts: [...request.receipts, delivered.receipt] } };
}
function refused(campaign, request, reason) {
  const snapshot = structuredClone(request);
  assert.deepEqual(planCampaignTransition(campaign, request), { kind: 'refused', reason });
  assert.deepEqual(request, snapshot, 'refusals cannot mutate business state or observations');
}

describe('Pure campaign transition effect-boundary semantics', () => {
  it('plans the recruiter/trader/commander lifecycle with independent player and world identities', () => {
    const { campaign, request } = fixture(), before = structuredClone(request), first = planCampaignTransition(campaign, request);
    assert.equal(first.kind, 'apply'); assert.deepEqual(request, before);
    assert.equal(first.next.instanceId, 'occurrence-1'); assert.equal(first.next.status, 'active'); assert.equal(first.next.stageRef, 'delivery');
    assert.equal(first.expected, null); assert.deepEqual(first.effects, { withdraw: [], grant: null, credits: 0, reputation: null });
    const second = planCampaignTransition(campaign, { ...request, playerId: 'Bob', proposedInstanceId: 'occurrence-2' });
    const otherWorld = planCampaignTransition(campaign, { ...request, worldId: 'other' });
    assert.equal(second.kind, 'apply'); assert.equal(otherWorld.kind, 'apply');
    assert.notEqual(second.receipt.id, first.receipt.id); assert.notEqual(otherWorld.receipt.id, first.receipt.id);
    const handover = started(), delivered = planCampaignTransition(handover.campaign, handover.request);
    assert.equal(delivered.kind, 'apply'); assert.equal(delivered.next.stageRef, 'claim'); assert.equal(delivered.next.revision, 1);
    assert.deepEqual(delivered.effects.withdraw, [{ typeId: 5, count: 3 }]);
    const command = claim(), reward = planCampaignTransition(command.campaign, command.request);
    assert.equal(reward.kind, 'apply'); assert.equal(reward.next.status, 'complete'); assert.equal(reward.next.stageRef, null);
    assert.equal(reward.next.closedAt, 1000); assert.equal(reward.effects.credits, 25);
    assert.deepEqual(reward.expected, command.request.current); assert.notEqual(reward.expected, command.request.current);
  });

  it('binds every effect claim to the quest occurrence, not the calling NPC or mutable labels', () => {
    const { campaign, request } = claim(), result = planCampaignTransition(campaign, request);
    assert.equal(result.kind, 'apply');
    const saved = structuredClone({ state: result.next, history: [...request.receipts, result.receipt] });
    const replayRequest = { ...request, invocationId: 'another-conversation', receipts: saved.history, current: saved.state };
    assert.deepEqual(planCampaignTransition(campaign, replayRequest), { kind: 'replay', receipt: result.receipt });
    campaign.definition.transitions.find(t => t.id === 'claim-reward').npcRefs.push('alternate-commander');
    // The descriptor is frozen by project admission; adding an actor is a different definition in a real project.
    const sameOwnedOperation = planCampaignTransition(campaign, { ...replayRequest, npcDefinitionId: 'alternate-commander' });
    assert.equal(sameOwnedOperation.kind, 'replay'); assert.equal(sameOwnedOperation.receipt.id, result.receipt.id);
    const conflicting = { ...result.receipt, descriptor: 'old-rules' };
    refused(campaign, { ...request, receipts: [conflicting] }, 'definition-changed');
    refused(campaign, { ...request, receipts: [result.receipt, result.receipt] }, 'ambiguous-receipt');
  });

  it('preserves old invocation receipts after a new occurrence without rebinding stale conversations', () => {
    const { campaign, request } = fixture(), first = planCampaignTransition(campaign, request);
    const stopped = planCampaignTransition(campaign, { ...request, current: first.next, boundInstanceId: first.next.instanceId,
      transitionRef: 'abandon', invocationId: 'stop', receipts: [first.receipt] });
    assert.equal(stopped.kind, 'apply'); assert.equal(stopped.next.status, 'abandoned');
    const repeatRequest = { ...request, invocationId: 'new-conversation', proposedInstanceId: 'new-instance', clock: 2000,
      attachedInstanceId: stopped.next.instanceId, current: stopped.next, receipts: [first.receipt, stopped.receipt] };
    const repeated = planCampaignTransition(campaign, repeatRequest);
    assert.equal(repeated.kind, 'apply'); assert.notEqual(repeated.next.instanceId, first.next.instanceId);
    assert.notEqual(repeated.receipt.id, first.receipt.id);
    assert.deepEqual(planCampaignTransition(campaign, { ...request, current: repeated.next, receipts: [...repeatRequest.receipts, repeated.receipt] }),
      { kind: 'replay', receipt: first.receipt });
    refused(campaign, { ...repeatRequest, boundInstanceId: first.next.instanceId }, 'stale-invocation');
    refused(campaign, { ...repeatRequest, attachedInstanceId: null }, 'stale-attachment');
    refused(campaign, { ...fixture().request, attachedInstanceId: 'nonexistent' }, 'stale-attachment');
    const handover = started();
    refused(handover.campaign, { ...handover.request, boundInstanceId: repeated.next.instanceId }, 'stale-instance');
    refused(handover.campaign, { ...handover.request, current: null }, 'stale-instance');
  });

  it('checks repeatability, cooldown, monotonic terminal time and globally fresh proposed identities', () => {
    const { campaign, request } = claim(), completed = planCampaignTransition(campaign, request);
    const start = { ...fixture().request, current: completed.next, receipts: [...request.receipts, completed.receipt],
      attachedInstanceId: completed.next.instanceId, invocationId: 'repeat', proposedInstanceId: 'second', clock: 2000 };
    refused(campaign, { ...start, clock: 999 }, 'clock-regression');
    refused(campaign, { ...start, clock: 1999 }, 'cooldown');
    refused(campaign, { ...start, proposedInstanceId: completed.next.instanceId }, 'instance-reused');
    refused(campaign, { ...start, receipts: [...start.receipts, { id: 'older', instanceId: 'second', descriptor: campaign.descriptor }] }, 'instance-reused');
    campaign.definition.repeatability = 'never'; refused(campaign, start, 'not-repeatable');
    campaign.definition.repeatability = 'after-complete'; assert.equal(planCampaignTransition(campaign, start).kind, 'apply');
    refused(campaign, { ...start, current: { ...start.current, status: 'failed' } }, 'not-repeatable');
    campaign.definition.repeatability = 'after-terminal'; assert.equal(planCampaignTransition(campaign, { ...start, current: { ...start.current, status: 'failed' } }).kind, 'apply');
    const active = started(); refused(active.campaign, { ...fixture().request, current: active.request.current }, 'already-active');
  });

  it('rejects invalid identity, clock, actor, stage, definition and persisted-state evidence', () => {
    const { campaign, request } = started();
    refused(campaign, { ...request, transitionRef: 'missing' }, 'transition-missing');
    refused(campaign, { ...request, npcDefinitionId: 'game-uid-not-a-business-npc' }, 'actor-not-authorized');
    refused(campaign, { ...request, projectId: 'other' }, 'cross-project');
    refused(campaign, { ...request, worldId: '' }, 'invalid-identity');
    refused(campaign, { ...request, playerId: 'é'.repeat(128) }, 'invalid-identity');
    refused(campaign, { ...request, invocationId: 3 }, 'invalid-identity');
    refused(campaign, { ...request, boundInstanceId: '' }, 'invalid-identity');
    refused(campaign, { ...request, attachedInstanceId: '' }, 'invalid-identity');
    refused(campaign, { ...request, clock: -1 }, 'invalid-clock');
    refused(campaign, { ...request, clock: 0.5 }, 'invalid-clock');
    refused(campaign, { ...request, current: { ...request.current, descriptor: 'other' } }, 'definition-changed');
    for (const update of [{ instanceId: '' }, { revision: -1 }, { closedAt: 0 }, { stageRef: null }, { stageRef: 'missing' },
      { status: 'none' }, { status: 'complete', stageRef: 'delivery' }, { status: 'complete', stageRef: null, closedAt: null },
      { status: 'complete', stageRef: null, closedAt: -1 }]) refused(campaign, { ...request, current: { ...request.current, ...update } }, 'invalid-state');
    refused(campaign, { ...request, current: { ...request.current, revision: Number.MAX_SAFE_INTEGER } }, 'revision-overflow');
    refused(campaign, { ...request, current: { ...request.current, stageRef: 'claim' } }, 'stage-mismatch');
    refused(campaign, { ...request, current: { ...request.current, status: 'failed', stageRef: null, closedAt: 1000 } }, 'stage-mismatch');
    refused(campaign, { ...request, observation: { ...request.observation, credits: NaN } }, 'invalid-observation');
  });

  it('evaluates start prerequisites and all explicit observations at execution rather than menu display time', () => {
    const { campaign, request } = fixture();
    campaign.definition.prerequisites.push({ questRef: 'previous', status: 'complete' });
    refused(campaign, request, 'prerequisite'); request.observation.questStatuses.set('previous', 'complete');
    assert.equal(planCampaignTransition(campaign, request).kind, 'apply');
    const delivery = started(), base = delivery.campaign.definition.objectives[0];
    delivery.campaign.definition.objectives.push({ ...base, id: 'hold', kind: 'hold-items', count: 5 },
      { id: 'money', name: 'Funds', kind: 'credits', stageRef: 'delivery', amount: 100 },
      { id: 'where', name: 'Position', kind: 'at-block', stageRef: 'delivery', x: 1, y: 2, z: 3 },
      { id: 'quest', name: 'Prior quest', kind: 'quest-status', stageRef: 'delivery', questRef: 'previous', status: 'complete' });
    delivery.campaign.definition.transitions[1].objectiveRefs = ['deliver-ore', 'hold', 'money', 'where', 'quest'];
    refused(delivery.campaign, delivery.request, 'position-objective');
    delivery.request.observation.blockPosition = { x: 1, y: 2, z: 4 };
    refused(delivery.campaign, delivery.request, 'position-objective');
    delivery.request.observation.blockPosition.z = 3;
    refused(delivery.campaign, delivery.request, 'quest-objective');
    delivery.request.observation.questStatuses.set('previous', 'complete');
    refused(delivery.campaign, delivery.request, 'inventory-objective');
    delivery.request.observation.inventory.set(5, 5);
    assert.equal(planCampaignTransition(delivery.campaign, delivery.request).kind, 'apply');
    delivery.request.observation.credits = 99; refused(delivery.campaign, delivery.request, 'credits-objective');
    delivery.request.observation.credits = 100;
    delivery.campaign.definition.objectives.push({ id: 'event', name: 'Event', kind: 'extension-event', stageRef: 'delivery', event: 'background', target: 'entity' });
    delivery.campaign.definition.transitions[1].objectiveRefs.push('event');
    refused(delivery.campaign, delivery.request, 'extension-required');
  });

  it('aggregates deliveries before checking inventory, while nonconsuming objectives only observe', () => {
    const { campaign, request } = started(), objective = campaign.definition.objectives[0];
    campaign.definition.objectives.push({ ...objective, id: 'more', count: 2 }, { ...objective, id: 'other-type', typeId: 2, count: 1 });
    campaign.definition.transitions[1].objectiveRefs.push('more', 'other-type');
    refused(campaign, request, 'inventory-objective');
    request.observation.inventory.set(5, 5); refused(campaign, request, 'inventory-objective');
    request.observation.inventory.set(2, 1);
    const result = planCampaignTransition(campaign, request); assert.equal(result.kind, 'apply');
    assert.deepEqual(result.effects.withdraw, [{ typeId: 2, count: 1 }, { typeId: 5, count: 5 }]);
    request.observation.inventory.set(5, -1); refused(campaign, request, 'invalid-observation');
    request.observation.inventory.set(5, 2147483648); refused(campaign, request, 'invalid-observation');
    campaign.definition.objectives[0].count = 2147483647; refused(campaign, request, 'delivery-overflow');
    const held = started(); held.campaign.definition.objectives[0].kind = 'hold-items';
    assert.deepEqual(planCampaignTransition(held.campaign, held.request).effects.withdraw, []);
    assert.deepEqual(planCampaignTransition(held.campaign, { ...held.request, current: held.request.current,
      receipts: [planCampaignTransition(held.campaign, held.request).receipt] }).kind, 'replay');
  });

  it('checks reward admissions and safe numeric bounds before producing any effect', () => {
    const { campaign, request } = claim(), reward = campaign.definition.rewards[0];
    request.observation.credits = Number.MAX_SAFE_INTEGER; refused(campaign, request, 'credits-overflow');
    request.observation.credits = 100; reward.typeId = 7; reward.count = 2;
    request.observation.rewardInventoryAvailable = false; refused(campaign, request, 'reward-inventory-unavailable');
    request.observation.rewardInventoryAvailable = true;
    request.observation.inventory.set(7, -1); refused(campaign, request, 'invalid-observation');
    request.observation.inventory.set(7, 2147483648); refused(campaign, request, 'invalid-observation');
    request.observation.inventory.set(7, 2147483647); refused(campaign, request, 'inventory-overflow');
    request.observation.inventory.delete(7); reward.reputationNpcRef = 'commander'; reward.reputationDelta = 5;
    const result = planCampaignTransition(campaign, request); assert.equal(result.kind, 'apply');
    assert.deepEqual(result.effects.grant, { typeId: 7, count: 2 }); assert.deepEqual(result.effects.reputation, { npcRef: 'commander', delta: 5 });
    request.observation.reputation.set('commander', 2147483647); refused(campaign, request, 'reputation-overflow');
    reward.reputationDelta = -5; request.observation.reputation.set('commander', -2147483648); refused(campaign, request, 'reputation-overflow');
    for (const value of [0.5, -2147483649, 2147483648]) { request.observation.reputation.set('commander', value); refused(campaign, request, 'invalid-observation'); }
    request.observation.reputation.set('commander', 100); assert.equal(planCampaignTransition(campaign, request).kind, 'apply');
  });

  it('exposes failure and abandonment as terminal states with no player effects and replay-safe receipts', () => {
    for (const [transitionRef, npcDefinitionId, status] of [['fail', 'trader', 'failed'], ['abandon', 'recruiter', 'abandoned']]) {
      const { campaign, request } = started(), input = { ...request, transitionRef, npcDefinitionId }, result = planCampaignTransition(campaign, input);
      assert.equal(result.kind, 'apply'); assert.equal(result.next.status, status); assert.equal(result.next.stageRef, null);
      assert.deepEqual(result.effects, { withdraw: [], grant: null, credits: 0, reputation: null });
      assert.equal(planCampaignTransition(campaign, { ...input, current: result.next, receipts: [...input.receipts, result.receipt] }).kind, 'replay');
      refused(campaign, { ...input, current: result.next, invocationId: 'new' }, 'stage-mismatch');
    }
  });

  it('distinguishes a new decision in an allowed effect-free cycle from retrying the same callback', () => {
    const { campaign, request } = started();
    campaign.definition.objectives[0].kind = 'hold-items';
    campaign.definition.transitions.push({ id: 'back', name: 'Back', kind: 'advance', npcRefs: ['trader'], fromStageRef: 'claim',
      toStageRef: 'delivery', objectiveRefs: [], rewardRef: null });
    const first = planCampaignTransition(campaign, request); assert.equal(first.kind, 'apply');
    const back = planCampaignTransition(campaign, { ...request, current: first.next, transitionRef: 'back', decisionId: 'choice-2', receipts: [first.receipt] });
    assert.equal(back.kind, 'apply'); assert.equal(back.next.stageRef, 'delivery');
    const history = [first.receipt, back.receipt];
    assert.equal(planCampaignTransition(campaign, { ...request, current: back.next, receipts: history }).kind, 'replay');
    const next = planCampaignTransition(campaign, { ...request, current: back.next, decisionId: 'choice-3', receipts: history });
    assert.equal(next.kind, 'apply'); assert.equal(next.next.stageRef, 'claim'); assert.equal(next.next.revision, 3);
    assert.notEqual(next.receipt.id, first.receipt.id);
  });
});
