/**
 * @fileoverview Structured offers compose qualified conditions, insert-if-absent
 * stock and journaled purchases without executing or migrating world state.
 */
import { compileProjectDialogue, loadNpcProject, resolveProjectDialogueEntry, serializeNpcProject } from './NpcProject.js';
import { attachProjectService, type ProjectServiceAttachment } from './ServiceCreation.js';
import { bindServiceModule, describeServiceModule } from './ServiceModule.js';
import { projectCreationIdFactory } from './ProjectCreation.js';
import { resolveProjectServiceEntry } from './ServiceProject.js';
import { assertProjectJson, ProjectError } from './ProjectSchema.js';
import { compileDialogueCondition, decodeDialogueCondition } from '../core/DialogueConditions.js';
import type { NpcProject, ProjectNode, ProjectObject, ProjectText } from './ProjectTypes.js';
import type { ProjectIdFactory } from './NpcProject.js';

export interface ProjectTradeAttachment {
  readonly service: ProjectServiceAttachment;
  /** L07 condition with project references. Observed before the purchase, not locked with it. */
  readonly condition: ProjectObject | null;
  readonly stock: { readonly mode: 'existing' } | { readonly mode: 'initialize-if-missing'; readonly count: number };
  readonly refusal: { readonly conditionText: string;
    readonly choice: { readonly label: string; readonly nodeRef: string } | null };
}
const closed = (value: unknown, keys: readonly string[]): value is Record<string, unknown> => value !== null && typeof value === 'object'
  && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const authoredText = (value: unknown): boolean => typeof value === 'string' && value.length <= 2097152;

/**
 * Planned terms from the current immutable module pin and local inputs; never an execution receipt.
 * @param project Shape-admitted business project, independent of presentation caches.
 * @param instanceId Existing merchant attachment identity.
 * @returns Detached planned terms and the owning NPC's declared, nonexclusive graph.
 * @throws {ProjectError} Missing pin/owner references, wrong service family or invalid binding.
 */
export function describeProjectTradeOffer(project: NpcProject, instanceId: string) {
  const instance = project.semantics.moduleInstances.find(row => row.id === instanceId);
  if (!instance) throw new ProjectError('SERVICE_REFERENCE', instanceId);
  const module = project.semantics.modules.find(row => row.id === instance.moduleRef);
  if (!module) throw new ProjectError('SERVICE_MODULE_REFERENCE', instance.moduleRef);
  const bound = bindServiceModule(module, instance), action = bound.action;
  if (action.kind !== 'stock-purchase') throw new ProjectError('TRADE_MERCHANT_REQUIRED');
  const namespace = project.semantics.namespaces.find(row => row.id === instance.namespaceRef);
  if (!namespace) throw new ProjectError('SERVICE_NAMESPACE', instance.namespaceRef);
  const dialogueRefs = project.semantics.dialogues.filter(row => row.npcRef === instance.npcRef).map(row => row.id);
  // Include the declared graph rather than guessing which authored condition
  // is a locked transaction guard. Text keys, explicit choices and every
  // initializer remain visible even in shared/cyclic refusal continuations.
  const graphNodes = project.semantics.nodes.filter(row => dialogueRefs.includes(row.dialogueRef));
  const graphChoices = project.semantics.choices.filter(row => graphNodes.some(node => node.id === row.ownerNodeRef));
  const graphTextRefs = new Set([...graphNodes.map(row => row.textRef), ...graphChoices.map(row => row.textRef)]);
  const declaredNpcGraph = { interpretation: 'declared-npc-dialogues-not-offer-exclusive' as const, dialogueRefs, nodes: graphNodes.map(row => ({
    id: row.id, enabled: row.enabled, textRef: row.textRef, entry: structuredClone(resolveProjectServiceEntry(project, row)),
    reactions: row.reactions.map(edge => ({ ...edge })), choiceRefs: [...row.choiceRefs] })),
    choices: graphChoices.map(row => ({ ...row })),
    texts: project.semantics.texts.filter(row => graphTextRefs.has(row.id)).map(row => structuredClone(row)) };
  return { interpretation: 'planned-offer-not-receipt' as const, instanceId,
    pin: { moduleRef: module.id, version: module.version }, playerPays: { credits: action.price },
    playerReceives: { typeId: action.typeId, count: action.count },
    stock: { shopId: action.shopId, typeId: action.typeId, scope: 'world-project-prefixed-owner' as const },
    cooldown: { actionId: action.cooldownId, milliseconds: action.cooldownMs, scope: 'player-project-module' as const },
    namespace: { ...namespace }, keyScope: describeServiceModule(module).keyScope,
    results: { 0: 'confirmed-or-already-committed', 1: 'refused-without-delivery' },
    operationIdentity: bound.operationIdentity, conditionAtomicWithPurchase: false, automaticRetry: false, declaredNpcGraph };
}

/**
 * Attach one offer through an explicit choice. All optional refusals have distinct terminal texts,
 * optionally followed by an explicit user choice to an enabled same-dialogue node. Raised storage/
 * economy errors are not translated into ordinary refusals and no refund/retry is generated.
 * Stock is never reset: its initializer resolves keys from the current instance on every compilation.
 * Changing a pin/key does not migrate persisted world data. Full project/options snapshots precede
 * caller ID allocation; compilation is required before returning the caller-owned candidate.
 * @param source Admitted business project with an existing merchant module and explicit owners.
 * @param options Closed merchant attachment, condition, stock preparation and refusal choices.
 * @param allocate Caller ID factory; no default IDs or addresses are inferred from labels.
 * @returns Compiled caller-owned project, attachment identities and planned terms, not a world receipt.
 * @throws {ProjectError} Invalid project/options/owners/conditions, allocation or compilation failure.
 * @example
 * // service is an explicitly authored ProjectServiceAttachment for an existing merchant.
 * const created = attachProjectTradeOffer(project, { service, condition: null,
 *   stock: { mode: 'existing' }, refusal: { conditionText: '', choice: null } }, allocate);
 * const lua = compileProjectDialogue(created.project, service.dialogueRef).lua;
 */
export function attachProjectTradeOffer(source: NpcProject, options: ProjectTradeAttachment, allocate: ProjectIdFactory) {
  const admitted = loadNpcProject(serializeNpcProject(source));
  if (admitted.diagnostics.length) throw new ProjectError('SERVICE_PROJECT_INVALID', admitted.diagnostics[0].property);
  let project = admitted.project!;
  assertProjectJson(options);
  if (!closed(options, ['service', 'condition', 'stock', 'refusal'])
      || !closed(options.refusal, ['conditionText', 'choice'])
      || !authoredText(options.refusal.conditionText)
      || options.refusal.choice !== null && (!closed(options.refusal.choice, ['label', 'nodeRef']) || !authoredText(options.refusal.choice.label))
      || !(closed(options.stock, ['mode']) && options.stock.mode === 'existing'
        || closed(options.stock, ['mode', 'count']) && options.stock.mode === 'initialize-if-missing'
          && typeof options.stock.count === 'number' && Number.isInteger(options.stock.count) && options.stock.count >= 0 && options.stock.count <= 2147483647)
      || options.condition !== null && (!options.condition || typeof options.condition !== 'object' || Array.isArray(options.condition)))
    throw new ProjectError('TRADE_ATTACHMENT_OPTIONS');
  options = structuredClone(options);
  const service = options.service;
  // The generic attachment remains responsible for its complete closed schema/owner/result admission.
  if (!service || typeof service !== 'object') throw new ProjectError('SERVICE_ATTACHMENT_OPTIONS');
  const module = project.semantics.modules.find(row => row.id === service.moduleRef);
  if (!module) throw new ProjectError('SERVICE_MODULE_REFERENCE');
  if (describeServiceModule(module).service !== 'merchant') throw new ProjectError('TRADE_MERCHANT_REQUIRED');
  const refusal = options.refusal.choice;
  if (refusal !== null && !project.semantics.nodes.some(row => row.id === refusal.nodeRef && row.enabled
      && row.dialogueRef === service.dialogueRef)) throw new ProjectError('TRADE_REFUSAL_TARGET');
  if (options.condition !== null) {
    const lowered = resolveProjectDialogueEntry(project, service.dialogueRef, { condition: options.condition }).condition;
    const decoded = decodeDialogueCondition(lowered);
    if (!decoded.condition) throw new ProjectError('TRADE_CONDITION_INVALID', decoded.diagnostics[0].property);
    const features = compileDialogueCondition(decoded.condition).features;
    const dialogue = project.semantics.dialogues.find(row => row.id === service.dialogueRef)!;
    const missing = features.filter(feature => !dialogue.persistence?.features.includes(feature));
    if (missing.length) {
      if (!service.enablePersistence) throw new ProjectError('SERVICE_ATTACHMENT_PERSISTENCE_CONSENT');
      project = { ...project, semantics: { ...project.semantics, dialogues: project.semantics.dialogues.map(row => row.id === dialogue.id
        ? { ...row, persistence: { profile: 'hsqldb-world/v1', tables: row.persistence?.tables ?? [], features: [...(row.persistence?.features ?? []), ...missing] } } : row) } };
    }
  }
  const attached = attachProjectService(project, service, allocate);
  project = attached.project;
  const id = projectCreationIdFactory(project, allocate), texts: ProjectText[] = [], nodes: ProjectNode[] = [], choices = [...project.semantics.choices];
  const purchase = project.semantics.nodes.find(row => row.id === attached.nodeId)!;
  const addText = (value: string): string => {
    const textId = id();
    if (project.semantics.texts.some(row => row.key === textId)) throw new ProjectError('SERVICE_ATTACHMENT_TEXT_KEY');
    texts.push({ id: textId, key: textId, values: { [project.semantics.dialogueLocale]: value }, placeholders: [] }); return textId;
  };
  const consequence = (node: ProjectNode): ProjectNode => {
    if (refusal === null) return node;
    const choiceId = id(); choices.push({ id: choiceId, ownerNodeRef: node.id, nodeRef: refusal.nodeRef, textRef: addText(refusal.label), enabled: true });
    return { ...node, entry: { menuKind: 'npc_say_menu' }, choiceRefs: [choiceId] };
  };
  const refused = (value: string): string => {
    const nodeId = id(); nodes.push(consequence({ id: nodeId, dialogueRef: service.dialogueRef, enabled: true, kind: 'text', textRef: addText(value),
      duration: 0, entry: {}, choiceRefs: [], reactions: [], opaqueRef: null })); return nodeId;
  };
  let entryNodeId = purchase.id, stockNodeId: string | null = null, conditionNodeId: string | null = null;
  if (options.stock.mode === 'initialize-if-missing') {
    stockNodeId = id(); nodes.push({ ...purchase, id: stockNodeId, choiceRefs: [], entry: { serviceStockInstanceRef: attached.instanceId, stockCount: options.stock.count },
      reactions: [{ code: 0, nodeRef: entryNodeId }] }); entryNodeId = stockNodeId;
  }
  if (options.condition !== null) {
    conditionNodeId = id(); nodes.push({ ...purchase, id: conditionNodeId, choiceRefs: [], entry: { condition: options.condition },
      reactions: [{ code: 0, nodeRef: entryNodeId }, { code: -1, nodeRef: refused(options.refusal.conditionText) }] }); entryNodeId = conditionNodeId;
  }
  const purchaseRefusalId = purchase.reactions.find(row => row.code === 1)!.nodeRef;
  const candidate: NpcProject = { ...project, semantics: { ...project.semantics,
    nodes: [...project.semantics.nodes.map(row => row.id === purchaseRefusalId ? consequence(row) : row), ...nodes],
    choices: choices.map(row => row.id === attached.choiceId ? { ...row, nodeRef: entryNodeId } : row), texts: [...project.semantics.texts, ...texts] } };
  const compiled = compileProjectDialogue(candidate, service.dialogueRef);
  if (compiled.lua === null) throw new ProjectError('TRADE_ATTACHMENT_INVALID', compiled.diagnostics[0].code);
  return { ...attached, project: candidate, entryNodeId, stockNodeId, conditionNodeId,
    offer: describeProjectTradeOffer(candidate, attached.instanceId) };
}
