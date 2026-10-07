/**
 * @fileoverview Deterministic runtime admission requirements, never a runtime probe.
 * Builtin dependencies are closed explicitly. Custom Lua is an author-declared
 * boundary, not analyzed source, a sandbox or an automatically simulated effect.
 */
import { validateDialogue, type DialogueIR, type DialogueDiagnostic } from './DialogueIR.js';
import { dialogueActionContract, type DialogueAction } from './DialogueActions.js';
import { compileDialogueCondition } from './DialogueConditions.js';
import { compileDialogueValueRead } from './DialogueDisplays.js';
import type { DialogueCustomEffect } from './DialogueCustomEffects.js';
import { decodeDialoguePersistence, type DialoguePersistence } from '../db/DialoguePersistence.js';

export type DialogueRuntimeServiceId = 'native-dialogue' | 'world-hsqldb' | 'player-identity' | 'project-schema'
  | 'wall-clock' | 'invocation-identity' | 'effect-journal' | 'native-player-save' | 'native-structure-save'
  | 'element-catalog' | 'equipment-catalog' | 'meta-item-catalog' | 'native-block-observation' | 'custom-bindings' | 'bounded-conversation-wait';
export interface DialogueRuntimeService {
  readonly id: DialogueRuntimeServiceId;
  readonly profile: string;
  readonly dependencies: readonly DialogueRuntimeServiceId[];
  readonly policy: string;
}
function service(id: DialogueRuntimeServiceId, profile: string, dependencies: readonly DialogueRuntimeServiceId[],
  policy: string): DialogueRuntimeService {
  return Object.freeze({ id, profile, dependencies: Object.freeze([...dependencies]), policy });
}
/** Protocol metadata, not proof that an installed host implements these services. */
export const DIALOGUE_RUNTIME_SERVICES: Readonly<Record<DialogueRuntimeServiceId, DialogueRuntimeService>> = Object.freeze({
  'native-dialogue': service('native-dialogue', 'native-dialogue/v1', [], 'integer-entry-results; unmapped-results-raise'),
  'bounded-conversation-wait': service('bounded-conversation-wait', 'native-conversation/v1', ['native-dialogue'],
    'neutral-entry-adapter; installed-ByteBuddy; Java-9+-privateLookupIn; one-owned-class-per-engine-loader; monotonic-clock; private-owner-and-owned-head-ABI; engine-thread-only; memory-only; no-background-events; lifecycle-qualification-required'),
  'world-hsqldb': service('world-hsqldb', 'hsqldb-world/v1', ['player-identity', 'project-schema'],
    'installed-world-bound-jdbc; operation-scoped-connections; no-driver-or-path-override'),
  'player-identity': service('player-identity', 'playerstate-name/v1', [], 'name-based-native-key; no-rename-transparent-account-UUID'),
  'project-schema': service('project-schema', 'project-schema/v1', [], 'explicit-project-module; version-checked; no-automatic-legacy-migration'),
  'wall-clock': service('wall-clock', 'epoch-milliseconds/v1', [], 'nonnegative-safe-integer-UTC; not-monotonic-tick-time'),
  'invocation-identity': service('invocation-identity', 'attachment-owned-uuid/v1', [],
    'attachment-intent; fresh-lock-owner; fresh-quest-instance; distinct-UUID-roles; not-player-identity'),
  'effect-journal': service('effect-journal', 'effect-journal/v1', ['world-hsqldb'],
    'SQL-phase-locks; no-distributed-world-save-atomicity; no-fresh-intent-automatic-retry'),
  'native-player-save': service('native-player-save', 'native-entity-writer/v1', [],
    'player-and-optional-inventory-owner-entity-writers-return; routing-and-owner-rechecked; coherent-whole-world-restore-required'),
  'native-structure-save': service('native-structure-save', 'native-sector-writer/v1', [],
    'same-target-block-observation-and-sector-writer-return; not-an-activation-queue-receipt'),
  'element-catalog': service('element-catalog', 'native-element-catalog/v1', [],
    'admission-and-where-emitted-ElementKeyMap-binding; native-short-IDs; catalog-membership-is-not-implied-by-bounds'),
  'equipment-catalog': service('equipment-catalog', 'native-equipment-catalog/v1', [],
    'admit-native-equipment-methods-and-their-items; not-a-block-ID-membership-proof'),
  'meta-item-catalog': service('meta-item-catalog', 'native-meta-item-catalog/v1', [],
    'native-MetaObjectType-enum-binding-and-metaType-subType-admission; short-bounds-do-not-prove-subType-existence'),
  'native-block-observation': service('native-block-observation', 'native-affinity-block-observation/v1', ['element-catalog'],
    'loaded-affinity-block-coordinates; canActivate-and-isActive-observation; paid-activation-pins-affinity-UID-type; activation-request-is-not-confirmation'),
  'custom-bindings': service('custom-bindings', 'declared-custom-boundary/v1', [], 'explicit-host-admission; simulation-requires-an-explicit-stub'),
});

export interface DialogueNodeRuntimeRequirements {
  readonly nodeId: string;
  readonly declaredCapabilities: readonly string[];
  readonly capabilities: readonly string[];
  readonly services: readonly DialogueRuntimeServiceId[];
}
export interface DialogueCustomRuntimeBoundary {
  readonly nodeId: string;
  readonly name: string;
  readonly contract: DialogueCustomEffect['contract'];
  readonly simulation: 'requires-explicit-stub';
}
export interface DialogueRuntimeRequirements {
  readonly version: 1;
  readonly profile: 'dialogue-runtime-requirements/v1';
  readonly status: 'declared-not-qualified';
  /** Public contract inventory retained separately from dependency-expanded capabilities. */
  readonly declaredCapabilities: readonly string[];
  readonly capabilities: readonly string[];
  readonly services: readonly DialogueRuntimeService[];
  readonly persistence: (DialoguePersistence & { readonly identityProfile: 'playerstate-name/v1';
    readonly restoration: 'coherent-whole-world' }) | null;
  readonly nodes: readonly DialogueNodeRuntimeRequirements[];
  readonly customBoundaries: readonly DialogueCustomRuntimeBoundary[];
}
type AddCapability = (...capabilities: string[]) => void;
type AddService = (...services: DialogueRuntimeServiceId[]) => void;

/** A non-undefined completion value makes strict TypeScript reject any unhandled action variant. */
function actionDependencies(action: DialogueAction, capability: AddCapability, use: AddService, ir: DialogueIR): null {
  const journal = () => use('effect-journal', 'invocation-identity');
  const inventory = () => capability('native.inventory.quantity.read');
  const credits = () => capability('native.player.credits.read');
  const grant = () => { inventory(); capability('native.inventory.grant-blocks'); use('element-catalog'); };
  const checkpoint = () => use('native-player-save');
  switch (action.kind) {
    case 'campaign-transition': {
      journal(); credits(); capability('native.wall-clock.read'); use('wall-clock');
      const campaign = ir.campaigns!.campaigns.find(c => c.questRef === action.questId)!;
      const transition = campaign.definition.transitions.find(t => t.id === action.transitionId)!;
      const reward = campaign.definition.rewards.find(r => r.id === transition.rewardRef);
      for (const objective of campaign.definition.objectives.filter(o => transition.objectiveRefs.includes(o.id))) {
        switch (objective.kind) {
          case 'deliver-items': inventory(); credits(); capability('native.inventory.withdraw'); use('element-catalog'); checkpoint(); break;
          case 'hold-items': inventory(); use('element-catalog'); break;
          case 'credits': credits(); break;
          case 'at-block': capability('native.npc.block-position.read'); break;
          case 'quest-status': capability('persistence.campaign.status.read'); break;
        }
        // Extension objectives are rejected by dialogue admission before this
        // manifest is computed; they have no executable dependency branch.
      }
      if (reward) {
        credits();
        if (reward.credits > 0) { capability('native.player.credits.adjust'); checkpoint(); }
        if (reward.count > 0) { grant(); checkpoint(); }
        if (reward.reputationNpcRef !== null) capability('persistence.reputation.read', 'persistence.reputation-add');
      }
      return null;
    }
    case 'gravity': case 'hire': case 'dismiss': case 'activate-block': case 'toggle-block': case 'move-to':
    case 'destroy-prefix': case 'set-conversation-state': case 'hud-message': return null;
    case 'adjust-credits': credits(); return null;
    case 'spawn-crew': credits(); return null;
    case 'grant-equipment': credits(); use('equipment-catalog'); return null;
    case 'grant-meta-item': credits(); use('meta-item-catalog'); return null;
    case 'grant-blocks': use('element-catalog'); return null;
    case 'withdraw-blocks': inventory(); return null;
    case 'memory-set': case 'flag-set': case 'reputation-set': case 'reputation-reset': case 'cooldown-clear':
    case 'stock-set': case 'world-set': return null;
    case 'memory-increment': capability('persistence.memory-number.read'); return null;
    case 'reputation-add': capability('persistence.reputation.read'); return null;
    case 'stock-initialize': case 'stock-add': capability('persistence.stock.read'); return null;
    case 'table-set': capability('persistence.custom-table.read'); return null;
    case 'table-increment': capability('persistence.table-number.read'); return null;
    case 'cooldown-set': capability('native.wall-clock.read'); use('wall-clock'); return null;
    case 'quest-offer-status': capability('persistence.quest-status.read'); return null;
    case 'quest-start': case 'quest-set-step': case 'quest-fail':
      journal(); capability('native.wall-clock.read'); use('wall-clock'); return null;
    case 'quest-handover':
      journal(); inventory(); credits(); capability('native.inventory.withdraw', 'persistence.quest-step.read'); use('element-catalog'); checkpoint(); return null;
    case 'quest-complete': case 'quest-reward':
      journal(); credits();
      if (action.credits > 0) capability('native.player.credits.adjust');
      if (action.count > 0) grant();
      if (action.credits > 0 || action.count > 0) checkpoint();
      if (action.kind === 'quest-complete') { capability('native.wall-clock.read'); use('wall-clock'); }
      if (action.kind === 'quest-reward') {
        if (action.reputationDelta !== 0) capability('persistence.reputation-add', 'persistence.reputation.read');
        if (action.flagName !== '') capability('persistence.flag-set');
      }
      return null;
    case 'stock-purchase':
      journal(); grant(); credits(); capability('persistence.stock-add'); checkpoint();
      if (action.price > 0) capability('native.player.credits.adjust');
      if (action.cooldownId !== '') { capability('native.wall-clock.read', 'persistence.cooldown-active.read', 'persistence.cooldown-set'); use('wall-clock'); }
      return null;
    case 'daily-reward':
      journal(); credits(); capability('native.player.credits.adjust', 'native.wall-clock.read'); use('wall-clock'); checkpoint(); return null;
    case 'paid-block-activation':
      journal(); credits(); capability('native.player.credits.adjust', 'native.world.activation');
      use('native-player-save', 'native-structure-save', 'native-block-observation'); return null;
  }
}

function sorted(values: Iterable<string>): string[] { return [...new Set(values)].sort(); }
function serviceClosure(ids: Iterable<DialogueRuntimeServiceId>): DialogueRuntimeServiceId[] {
  const result = new Set<DialogueRuntimeServiceId>();
  const visit = (id: DialogueRuntimeServiceId) => {
    if (result.has(id)) return;
    result.add(id);
    for (const dependency of DIALOGUE_RUNTIME_SERVICES[id].dependencies) visit(dependency);
  };
  for (const id of ids) visit(id);
  return [...result].sort();
}
function snapshotCustom(nodeId: string, effect: DialogueCustomEffect): DialogueCustomRuntimeBoundary {
  return Object.freeze({ nodeId, name: effect.name, simulation: 'requires-explicit-stub',
    contract: Object.freeze({ ...effect.contract,
      capabilities: Object.freeze([...effect.contract.capabilities]),
      effects: Object.freeze(effect.contract.effects.map(item => Object.freeze({ ...item }))),
      results: Object.freeze(effect.contract.results.map(item => Object.freeze({ ...item }))),
    }) });
}

/**
 * Close builtin dependencies for a valid semantic program, without invoking host
 * services, inspecting Java/Lua source or treating declarations as qualification.
 * Custom boundaries remain explicit and cannot become simulated no-ops.
 * @returns An immutable JSON-safe admission snapshot, or diagnostics and no partial manifest.
 * @example const manifest = dialogueRuntimeRequirements(ir).requirements;
 */
export function dialogueRuntimeRequirements(ir: DialogueIR): {
  requirements: DialogueRuntimeRequirements | null; diagnostics: readonly DialogueDiagnostic[];
} {
  const diagnostics = validateDialogue(ir);
  if (diagnostics.length) return { requirements: null, diagnostics };
  const declared = new Set<string>(), expanded = new Set<string>(), services = new Set<DialogueRuntimeServiceId>(['native-dialogue']);
  const nodes: DialogueNodeRuntimeRequirements[] = [], customBoundaries: DialogueCustomRuntimeBoundary[] = [];
  if (ir.persistence) {
    services.add('world-hsqldb');
    if (ir.persistence.features.some(feature => ['quest-effects', 'stock-purchases', 'paid-activation', 'daily-reward', 'campaigns'].includes(feature))) services.add('effect-journal');
  }
  for (const node of [...ir.nodes].sort((a, b) => a.id < b.id ? -1 : 1)) {
    const owned = new Set<string>(), dependencies = new Set<string>(), ownedServices = new Set<DialogueRuntimeServiceId>();
    const capability = (...names: string[]) => { for (const name of names) dependencies.add(name); };
    const use = (...ids: DialogueRuntimeServiceId[]) => { for (const id of ids) ownedServices.add(id); };
    if (node.action) {
      owned.add(dialogueActionContract(node.action.kind).capability);
      actionDependencies(node.action, capability, use, ir);
      if (dependencies.has('native.wall-clock.read')) owned.add('native.wall-clock.read');
    }
    if (node.condition) for (const name of compileDialogueCondition(node.condition).capabilities) owned.add(name);
    if (node.wait) {
      for (const name of compileDialogueCondition(node.wait.condition).capabilities) owned.add(name);
      owned.add('native.conversation.bounded-wait'); use('bounded-conversation-wait');
    }
    if (node.display) for (const name of compileDialogueValueRead(node.display.read).capabilities) owned.add(name);
    if (node.runtimeRead) owned.add('persistence.custom-table.read');
    if (node.customEffect) {
      for (const name of node.customEffect.contract.capabilities) owned.add(name);
      use('custom-bindings'); customBoundaries.push(snapshotCustom(node.id, node.customEffect));
    }
    for (const name of owned) {
      dependencies.add(name); declared.add(name);
      // Only closed builtin reads/operations imply provider requirements.
      if (!node.customEffect && name.startsWith('persistence.')) use('world-hsqldb');
      if (!node.customEffect && name === 'native.wall-clock.read') use('wall-clock');
      if (!node.customEffect && name === 'native.world.block-active.read') use('native-block-observation');
    }
    const closure = serviceClosure(ownedServices);
    for (const id of closure) services.add(id);
    for (const name of dependencies) expanded.add(name);
    nodes.push(Object.freeze({ nodeId: node.id, declaredCapabilities: Object.freeze(sorted(owned)),
      capabilities: Object.freeze(sorted(dependencies)), services: Object.freeze(closure) }));
  }
  const persistence = ir.persistence ? decodeDialoguePersistence(ir.persistence).persistence! : null;
  const storage = persistence === null ? null : Object.freeze({ ...persistence,
    scope: Object.freeze({ ...persistence.scope }), features: Object.freeze([...persistence.features]),
    tables: Object.freeze(persistence.tables.map(table => Object.freeze({ ...table }))),
    identityProfile: 'playerstate-name/v1' as const, restoration: 'coherent-whole-world' as const });
  return { requirements: Object.freeze({ version: 1, profile: 'dialogue-runtime-requirements/v1', status: 'declared-not-qualified',
    declaredCapabilities: Object.freeze(sorted(declared)), capabilities: Object.freeze(sorted(expanded)),
    services: Object.freeze(serviceClosure(services).map(id => DIALOGUE_RUNTIME_SERVICES[id])),
    persistence: storage, nodes: Object.freeze(nodes), customBoundaries: Object.freeze(customBoundaries) }), diagnostics: [] };
}
