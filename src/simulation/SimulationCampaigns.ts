/** Structured campaigns use the same fake world and global journal as existing dialogue effects; no native certification. */
import { resolveDialogueCampaign, type DialogueCampaignAction } from '../core/DialogueCampaigns.js';
import { campaignReceiptId, planCampaignTransition, type CampaignState, type CampaignReceipt } from '../campaign/CampaignTransition.js';
import type { ResolvedCampaign } from '../campaign/CampaignProject.js';
import type { CampaignStatus } from '../campaign/CampaignDefinition.js';
import { SimulationWorld, type SimulationEvaluationContext } from './SimulationWorld.js';
import { SimulationEconomy } from './SimulationEconomy.js';
import { SimulationError } from './SimulationTypes.js';

export class SimulationCampaigns {
  constructor(private readonly world: SimulationWorld, private readonly economy: SimulationEconomy, private readonly freshId: () => string) {}
  private owner(context: SimulationEvaluationContext, campaign: ResolvedCampaign): SimulationEvaluationContext {
    return { ...context, ir: { ...context.ir, persistence: { ...context.ir.persistence!,
      scope: { projectId: campaign.scope.projectId, moduleId: campaign.scope.moduleId } } } };
  }
  private read<T>(context: SimulationEvaluationContext, campaign: ResolvedCampaign, area: string, keys: string[], fallback: T): T {
    const value = this.world.stored(this.owner(context, campaign), area, [campaign.scope.key, ...keys], null);
    if (value === null) return fallback;
    if (typeof value !== 'string') throw new SimulationError('SIMULATION_CAMPAIGN_DATA_REQUIRED');
    try { return JSON.parse(value) as T; }
    catch { throw new SimulationError('SIMULATION_CAMPAIGN_DATA_REQUIRED'); }
  }
  private write(context: SimulationEvaluationContext, campaign: ResolvedCampaign, area: string, keys: string[], value: unknown): void {
    this.world.write(context, this.world.address(this.owner(context, campaign), area, campaign.scope.key, ...keys), JSON.stringify(value));
  }
  /** Capture even a terminal instance before any callback; an old conversation cannot bind itself lazily. */
  attach(context: SimulationEvaluationContext, invocation: string): void {
    if (context.actor.npcDefinitionId !== context.ir.campaigns!.npcDefinitionId
      || this.world.npc(context).definitionId !== context.actor.npcDefinitionId) throw new SimulationError('SIMULATION_DIALOGUE_ACTOR_OWNER');
    this.world.sql(() => {
      for (const declaration of context.ir.campaigns!.campaigns) {
        const campaign = resolveDialogueCampaign(declaration), owner = this.owner(context, campaign);
        const address = { ...this.world.address(owner, 'campaign-definition', campaign.scope.key), owner: { scope: 'world' as const } };
        const previous = this.world.entry(owner, address);
        if (previous.found && previous.value !== campaign.descriptor) throw new SimulationError('SIMULATION_CAMPAIGN_RULE_MIGRATION_REQUIRED');
        if (!previous.found) this.world.write(owner, address, campaign.descriptor);
        if (this.read(context, campaign, 'campaign-binding', [invocation], null) !== null) throw new SimulationError('SIMULATION_DUPLICATE_INVOCATION');
        const state = this.read<CampaignState | null>(context, campaign, 'campaign-state', [], null);
        this.write(context, campaign, 'campaign-binding', [invocation], { attached: state?.instanceId ?? null, started: null });
      }
    });
  }
  transition(action: DialogueCampaignAction, context: SimulationEvaluationContext, invocation: string, decisionId: string): number {
    const campaign = resolveDialogueCampaign(context.ir.campaigns!.campaigns.find(c => c.questRef === action.questId)!);
    const binding = this.read<{ attached: string | null; started: string | null } | null>(context, campaign, 'campaign-binding', [invocation], null);
    if (binding === null) throw new SimulationError('SIMULATION_CAMPAIGN_ATTACHMENT_REQUIRED');
    const transition = campaign.definition.transitions.find(t => t.id === action.transitionId)!;
    const identity = { worldId: context.actor.worldId, playerId: context.actor.playerId, invocationId: invocation, decisionId,
      boundInstanceId: transition.kind === 'start' ? binding.started : binding.started ?? binding.attached };
    const handle = this.economy.claim(context, campaignReceiptId(campaign, transition, identity), campaign.descriptor);
    if (handle === null) return 0;
    try {
    const current = this.read<CampaignState | null>(context, campaign, 'campaign-state', [], null);
    const receipts = this.read<CampaignReceipt[]>(context, campaign, 'campaign-receipts', [], []);
    let proposedInstanceId = this.freshId();
    while (proposedInstanceId === current?.instanceId || receipts.some(receipt => receipt.instanceId === proposedInstanceId)) proposedInstanceId = this.freshId();
    const statuses = new Map<string, CampaignStatus>();
    for (const declaration of context.ir.campaigns!.campaigns) {
      const target = resolveDialogueCampaign(declaration);
      statuses.set(target.questRef, this.read<CampaignState | null>(context, target, 'campaign-state', [], null)?.status ?? 'none');
    }
    const player = this.world.player(context), reputation = new Map<string, number>();
    for (const reward of campaign.definition.rewards) if (reward.reputationNpcRef !== null)
      reputation.set(reward.reputationNpcRef, this.world.stored(context, 'reputation', [reward.reputationNpcRef], 0) as number);
    const plan = planCampaignTransition(campaign, {
      ...identity, npcDefinitionId: context.actor.npcDefinitionId,
      projectId: context.ir.persistence!.scope.projectId, transitionRef: action.transitionId,
      attachedInstanceId: binding.attached, proposedInstanceId, clock: this.world.epochMs, current, receipts,
      observation: { credits: this.world.read({ kind: 'player-value', property: 'credits' }, context) as number,
        inventory: new Map(Object.entries(player.inventory).map(([type, count]) => [Number(type), count])),
        rewardInventoryAvailable: player.inventoryAvailable && !player.inventoryFull && !this.world.fault(context.actorName, 'inventory'),
        blockPosition: this.world.npc(context).position, questStatuses: statuses, reputation },
    });
    if (plan.kind === 'refused') { this.economy.finish(handle, 'failed'); return 1; }
      if (plan.kind === 'replay') throw new SimulationError('SIMULATION_CAMPAIGN_RECEIPT_CONFLICT');
      const effects = plan.effects;
      const itemTypes = campaign.definition.objectives.filter(o => transition.objectiveRefs.includes(o.id))
        .flatMap(o => o.kind === 'deliver-items' || o.kind === 'hold-items' ? [o.typeId] : []);
      if (effects.grant !== null) itemTypes.push(effects.grant.typeId);
      for (const typeId of itemTypes) if (!this.world.ports.catalog.blockIds.includes(typeId)) throw new SimulationError('SIMULATION_CATALOG_BLOCK_UNAVAILABLE');
      for (const withdrawal of effects.withdraw) {
        this.economy.stage(handle, 'inventory_pending');
        if (!this.world.changeInventory(context, withdrawal.typeId, -withdrawal.count)) throw new SimulationError('SIMULATION_CAMPAIGN_WITHDRAWAL_UNCONFIRMED');
        this.economy.stage(handle, 'inventory_confirmed');
      }
      if (effects.grant !== null) {
        this.economy.stage(handle, 'inventory_pending');
        const beforeQuantity = this.world.quantity(context, effects.grant.typeId), beforeCredits = this.world.player(context).credits;
        if (!this.world.changeInventory(context, effects.grant.typeId, effects.grant.count)) {
          if (!effects.withdraw.length && this.world.quantity(context, effects.grant.typeId) === beforeQuantity
            && this.world.player(context).credits === beforeCredits) { this.economy.finish(handle, 'failed'); return 1; }
          throw new SimulationError('SIMULATION_CAMPAIGN_DELIVERY_UNCONFIRMED');
        }
        this.economy.stage(handle, 'inventory_confirmed');
      }
      if (effects.credits > 0) {
        this.economy.stage(handle, 'credits_pending');
        if (!this.world.credits(context, effects.credits)) throw new SimulationError('SIMULATION_CREDIT_UNCONFIRMED');
      }
      if (effects.withdraw.length || effects.grant !== null || effects.credits > 0) this.economy.save(handle);
      this.economy.finish(handle, 'committed', () => {
        const before = this.read<CampaignState | null>(context, campaign, 'campaign-state', [], null);
        if (JSON.stringify(before) !== JSON.stringify(plan.expected)) throw new SimulationError('SIMULATION_CAMPAIGN_CAS_LOST');
        this.write(context, campaign, 'campaign-state', [], plan.next);
        this.write(context, campaign, 'campaign-receipts', [], [...receipts, plan.receipt]);
        if (transition.kind === 'start') this.write(context, campaign, 'campaign-binding', [invocation], { ...binding, started: plan.next.instanceId });
        if (effects.reputation !== null) this.world.write(context, this.world.address(context, 'reputation', effects.reputation.npcRef),
          reputation.get(effects.reputation.npcRef)! + effects.reputation.delta);
      });
      return 0;
    } catch (error) { return this.economy.fail(handle, error); }
  }
}
