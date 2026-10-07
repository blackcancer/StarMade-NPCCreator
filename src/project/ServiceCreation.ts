/** @fileoverview Explicit service publication and complete attachment graphs; no engine or world-state writes. */
import { compileProjectDialogue, loadNpcProject, serializeNpcProject } from './NpcProject.js';
import { projectCreationIdFactory } from './ProjectCreation.js';
import { assertProjectJson, ProjectError } from './ProjectSchema.js';
import { createServiceModule, bindServiceModule, type ServiceModuleCreation } from './ServiceModule.js';
import { dialogueJournaledActionFeatures } from '../core/DialogueJournaledActions.js';
import type { NpcProject, ProjectNode, ProjectObject, ProjectText } from './ProjectTypes.js';
import type { ProjectIdFactory } from './NpcProject.js';
import type { DialoguePersistenceFeature } from '../db/DialoguePersistence.js';

export interface ProjectServiceAttachment {
  readonly name: string; readonly moduleRef: string; readonly dialogueRef: string;
  readonly ownerNodeRef: string; readonly namespaceRef: string; readonly parameters: ProjectObject;
  readonly label: string; readonly text: string; readonly results: Readonly<Record<number, string>>;
  readonly confirmationLabel: string; readonly enablePersistence: boolean;
}
const closed = (value: unknown, keys: readonly string[]): boolean => value !== null && typeof value === 'object'
  && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const text = (value: unknown, maximum = 2097152): boolean => typeof value === 'string' && value.length <= maximum;
function snapshot(source: NpcProject): NpcProject {
  const admitted = loadNpcProject(serializeNpcProject(source));
  if (admitted.diagnostics.length) throw new ProjectError('SERVICE_PROJECT_INVALID', admitted.diagnostics[0].property);
  return admitted.project!;
}

/**
 * Append one closed versioned module, reserving its ID against live and retired identities.
 * @param source Admitted project, including existing pins and recovery records.
 * @param options Explicit ID/version/family/bindings/key scope; no guessed economy values.
 * @returns Caller-owned project and new module ID; existing instances are unchanged.
 * @throws {ProjectError} If options, source or identity reservation are invalid.
 * @example const next = appendProjectService(project, {id:'crew',name:'Crew',version:'1.0.0',service:'recruitment',bindings:{},keyScope:'none'});
 */
export function appendProjectService(source: NpcProject, options: ServiceModuleCreation):
  { readonly project: NpcProject; readonly moduleId: string } {
  const project = snapshot(source), module = createServiceModule(options);
  projectCreationIdFactory(project, () => module.id)();
  return { project: snapshot({ ...project, semantics: { ...project.semantics, modules: [...project.semantics.modules, module] } }), moduleId: module.id };
}

/**
 * Attach a new pinned instance through one explicit menu choice and exhaustive result leaves.
 * The selected unhooked text node keeps its identity, text and existing choices. Toll
 * result 2 owns an unhooked confirmation leaf with one explicit choice back to the
 * same attachment. No existing action is replaced; no result/economy value is guessed.
 * @param source Complete admitted project; namespace must exactly match the chosen dialogue.
 * @param options Closed literal inputs, authored texts for every result and explicit storage consent.
 * @param allocate Fresh IDs, detached from source/options before the first caller callback.
 * @returns Caller-owned project and instance/node/choice IDs; no automatic dialogue selection.
 * @throws {ProjectError} On invalid owners, inputs, result routes, missing storage consent or compilation.
 * @example const next = attachProjectService(project, {name:'Hire',moduleRef:'crew',dialogueRef:'d',ownerNodeRef:'menu',namespaceRef:'ns',parameters:{},label:'Hire',text:'Recruit',results:{0:'Hired',[-2]:'Full',[-3]:'Faction mismatch'},confirmationLabel:'',enablePersistence:false}, allocate);
 */
export function attachProjectService(source: NpcProject, options: ProjectServiceAttachment, allocate: ProjectIdFactory):
  { readonly project: NpcProject; readonly instanceId: string; readonly nodeId: string; readonly choiceId: string } {
  const project = snapshot(source);
  assertProjectJson(options);
  if (!closed(options, ['name', 'moduleRef', 'dialogueRef', 'ownerNodeRef', 'namespaceRef', 'parameters', 'label', 'text', 'results', 'confirmationLabel', 'enablePersistence'])
      || !text(options.name, 1024) || !text(options.label) || !text(options.text) || !text(options.confirmationLabel)
      || typeof options.enablePersistence !== 'boolean') throw new ProjectError('SERVICE_ATTACHMENT_OPTIONS');
  options = structuredClone(options);
  const module = project.semantics.modules.find(row => row.id === options.moduleRef);
  if (!module) throw new ProjectError('SERVICE_MODULE_REFERENCE');
  const dialogue = project.semantics.dialogues.find(row => row.id === options.dialogueRef);
  if (!dialogue) throw new ProjectError('SERVICE_DIALOGUE_REFERENCE');
  if (dialogue.namespaceRef !== options.namespaceRef || !project.semantics.namespaces.some(row => row.id === options.namespaceRef))
    throw new ProjectError('SERVICE_NAMESPACE');
  const owner = project.semantics.nodes.find(row => row.id === options.ownerNodeRef);
  if (!owner || owner.dialogueRef !== dialogue.id || !owner.enabled || owner.kind !== 'text'
      || Object.keys(owner.entry).some(key => key !== 'menuKind')
      || Object.hasOwn(owner.entry, 'menuKind') && owner.entry.menuKind !== 'npc_say_menu' || owner.reactions.length)
    throw new ProjectError('SERVICE_ATTACHMENT_OWNER');
  // Validate literal bindings and routes before invoking any caller allocator.
  const provisional = { id: '0', name: options.name, moduleRef: module.id, version: module.version,
    npcRef: dialogue.npcRef, namespaceRef: options.namespaceRef, parameters: options.parameters };
  const bound = bindServiceModule(module, provisional), codes = bound.contract.results;
  if (!closed(options.results, codes.map(String)) || Object.values(options.results).some(value => !text(value)))
    throw new ProjectError('SERVICE_ATTACHMENT_RESULTS');
  const toll = bound.action.kind === 'paid-block-activation';
  if (toll ? !options.confirmationLabel : options.confirmationLabel !== '') throw new ProjectError('SERVICE_ATTACHMENT_CONFIRMATION');
  const required: readonly DialoguePersistenceFeature[] = bound.action.kind === 'campaign-transition' ? ['campaigns']
    : bound.action.kind === 'stock-purchase' || bound.action.kind === 'paid-block-activation' ? dialogueJournaledActionFeatures(bound.action) : [];
  const missing = required.filter(feature => !dialogue.persistence?.features.includes(feature));
  if (missing.length && !options.enablePersistence) throw new ProjectError('SERVICE_ATTACHMENT_PERSISTENCE_CONSENT');
  const id = projectCreationIdFactory(project, allocate), instanceId = id(), nodeId = id(), choiceId = id();
  const instance = { ...provisional, id: instanceId };
  // The real instance key prefix participates in final UTF-8/SQL key admission.
  bindServiceModule(module, instance);
  const texts: ProjectText[] = [], nodes: ProjectNode[] = [], choices = [...project.semantics.choices];
  const addText = (value: string): string => {
    const textId = id();
    if (project.semantics.texts.some(row => row.key === textId)) throw new ProjectError('SERVICE_ATTACHMENT_TEXT_KEY');
    texts.push({ id: textId, key: textId, values: { [project.semantics.dialogueLocale]: value }, placeholders: [] }); return textId;
  };
  const service: ProjectNode = { id: nodeId, dialogueRef: dialogue.id, enabled: true, kind: 'text', textRef: addText(options.text),
    duration: 0, choiceRefs: [], reactions: [], entry: { serviceInstanceRef: instanceId }, opaqueRef: null };
  const reactions: { code: number; nodeRef: string }[] = [];
  for (const code of codes) {
    const resultId = id(), refs: string[] = [];
    if (toll && code === 2) {
      const confirmationId = id(); refs.push(confirmationId);
      choices.push({ id: confirmationId, ownerNodeRef: resultId, nodeRef: nodeId, textRef: addText(options.confirmationLabel), enabled: true });
    }
    nodes.push({ id: resultId, dialogueRef: dialogue.id, enabled: true, kind: 'text', textRef: addText(options.results[code]),
      duration: 0, choiceRefs: refs, reactions: [], entry: {}, opaqueRef: null });
    reactions.push({ code, nodeRef: resultId });
  }
  choices.push({ id: choiceId, ownerNodeRef: owner.id, nodeRef: nodeId, textRef: addText(options.label), enabled: true });
  const result = snapshot({ ...project, semantics: { ...project.semantics,
    moduleInstances: [...project.semantics.moduleInstances, instance],
    dialogues: project.semantics.dialogues.map(row => row.id !== dialogue.id || !missing.length ? row : { ...row,
      persistence: { profile: 'hsqldb-world/v1', tables: row.persistence?.tables ?? [], features: [...(row.persistence?.features ?? []), ...missing] } }),
    nodes: [...project.semantics.nodes.map(row => row.id === owner.id ? { ...row, choiceRefs: [...row.choiceRefs, choiceId],
      // Non-root choice owners have an explicit menu presentation in the shared
      // IR. Record it now rather than silently introducing it during projection.
      entry: row.id === dialogue.rootNodeRef ? row.entry : { menuKind: 'npc_say_menu' } } : row), { ...service, reactions }, ...nodes],
    choices, texts: [...project.semantics.texts, ...texts],
  }, presentation: { ...project.presentation, workspaces: Object.fromEntries(Object.entries(project.presentation.workspaces).filter(([ref]) => ref !== dialogue.id)) } });
  const compiled = compileProjectDialogue(result, dialogue.id);
  if (compiled.lua === null) throw new ProjectError('SERVICE_ATTACHMENT_INVALID', compiled.diagnostics[0].code);
  return { project: result, instanceId, nodeId, choiceId };
}
