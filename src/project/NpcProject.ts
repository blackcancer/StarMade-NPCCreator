/** Browser-independent business documents, stable references and deterministic compiler projection. */
import { assertProjectJson, PROJECT_LIMITS, ProjectError, projectShapeDiagnostics } from './ProjectSchema.js';
import type { NpcProject, ProjectDiagnostic, ProjectJson, ProjectLoad, ProjectNode, ProjectObject,
  ProjectTargets, ProjectVariable } from './ProjectTypes.js';
import { compileDialogue, type DialogueIR } from '../core/DialogueIR.js';
import { decodeDialogueInput } from '../core/DialogueInput.js';
import { decodeDialoguePersistence } from '../db/DialoguePersistence.js';
import { decodeDialogueModuleVariables } from '../core/DialogueVariables.js';
import { projectWorkspaceSemantics } from './ProjectWorkspaceData.js';
import { indexProjectCampaigns, projectCampaignDependencies } from '../campaign/CampaignProject.js';
import { resolveDialogueCampaign, type DialogueCampaignBundle, type DialogueCampaignDefinition } from '../core/DialogueCampaigns.js';
import { bindServiceModule, SERVICE_MODULE_PROFILE } from './ServiceModule.js';
import { resolveProjectServiceEntry } from './ServiceProject.js';
import { projectServiceAuthoringNodes, projectServiceDraftEntry } from './ServiceDrafts.js';
import { projectTextTranslationIndex } from './ProjectTexts.js';
import { dialogueDisplayLabelDiagnostics } from '../core/DialogueDisplays.js';

export type ProjectIdFactory = () => string;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const collections = ['namespaces', 'npcs', 'dialogues', 'nodes', 'choices', 'quests', 'variables', 'texts',
  'modules', 'moduleInstances', 'catalogs', 'scenarios', 'resources', 'drafts'] as const;
const record = (value: ProjectJson): value is ProjectObject => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Keep malformed or future input verbatim for export, never silently normalize it into executable v1. */
export function loadNpcProject(original: string): ProjectLoad {
  const fail = (code: string, property = ''): ProjectLoad => ({ project: null, original, readOnly: true,
    diagnostics: [{ severity: 'error', code, entityId: null, property }] });
  if (new TextEncoder().encode(original).length > PROJECT_LIMITS.bytes) return fail('PROJECT_BYTE_LIMIT');
  let value: unknown;
  try { value = JSON.parse(original); } catch { return fail('PROJECT_INVALID_JSON'); }
  try { assertProjectJson(value); }
  catch (error) { if (error instanceof ProjectError) return fail(error.code, error.property); throw error; }
  if (!record(value) || value.format !== 'npc-project') return fail('PROJECT_FORMAT');
  if (value.schemaVersion !== 1) return fail('PROJECT_FUTURE_VERSION', 'schemaVersion');
  const diagnostics = projectShapeDiagnostics(value);
  if (diagnostics.length) return { project: null, original, readOnly: true, diagnostics };
  // Runtime schema validation above is the only unknown-to-business type boundary.
  const project = value as unknown as NpcProject;
  return { project, original, readOnly: false, diagnostics: validateNpcProject(project) };
}

export function serializeNpcProject(project: NpcProject): string {
  assertProjectJson(project);
  const diagnostics = projectShapeDiagnostics(project as unknown as ProjectJson);
  if (diagnostics.length) throw new ProjectError('PROJECT_INVALID_SHAPE', diagnostics[0].property);
  const pretty = JSON.stringify(project, null, 2) + '\n';
  // Admission measures compact business data; formatting must never make an
  // admitted document impossible to re-import at the same transport limit.
  return new TextEncoder().encode(pretty).length <= PROJECT_LIMITS.bytes ? pretty : JSON.stringify(project);
}

/** No namespace derived from mutable names, business UUIDs or native instance IDs. */
export function createNpcProject(name: string, targets: ProjectTargets, allocate: ProjectIdFactory): NpcProject {
  const project: NpcProject = { format: 'npc-project', schemaVersion: 1, project: { id: allocate(), name }, semantics: {
    targets: clone(targets), dialogueLocale: 'en', namespaces: [], npcs: [], dialogues: [], nodes: [], choices: [], quests: [],
    variables: [], texts: [], modules: [], moduleInstances: [], catalogs: [], scenarios: [], resources: [], drafts: [],
  }, preservation: { originals: [], opaque: [], migrations: [] },
  presentation: { version: 1, workspaces: {}, bindings: {}, layout: {}, navigation: {} } };
  serializeNpcProject(project);
  return project;
}

/** Safe resource name policy is stricter than platform-specific path normalization. */
export function assertProjectResourcePath(path: string): void {
  if (!path || path.length > 1024 || path.normalize('NFC') !== path || /[\\\x00-\x20\x7f:%?#]/.test(path)
      || path.split('/').some(part => !part || part === '.' || part === '..'
        || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
    throw new ProjectError('PROJECT_RESOURCE_PATH', path);
  }
}

/** Reference/ownership diagnostics do not destroy invalid drafts or claim later-lot capabilities. */
export function validateNpcProject(project: NpcProject): ProjectDiagnostic[] {
  const diagnostics: ProjectDiagnostic[] = [];
  const report = (code: string, entityId: string | null, property: string) => diagnostics.push({ severity: 'error', code, entityId, property });
  const ids = new Map<string, string>([[project.project.id, 'project']]);
  for (const collection of collections) for (const entity of project.semantics[collection]) {
    if (ids.has(entity.id)) report('PROJECT_DUPLICATE_ID', entity.id, collection + '.id');
    else ids.set(entity.id, collection);
  }
  for (const collection of ['originals', 'opaque'] as const) for (const entity of project.preservation[collection]) {
    if (ids.has(entity.id)) report('PROJECT_DUPLICATE_ID', entity.id, 'preservation.' + collection + '.id');
    else ids.set(entity.id, collection);
  }
  for (const quest of project.semantics.quests) for (const stage of quest.stages) {
    if (ids.has(stage.id)) report('PROJECT_DUPLICATE_ID', stage.id, 'quests.stages.id');
    else ids.set(stage.id, 'stages');
  }
  const ref = (id: string | null, kind: string, owner: string, property: string) => {
    if (id !== null && ids.get(id) !== kind) report('PROJECT_INVALID_REFERENCE', owner, property);
  };
  const byId = <T extends { readonly id: string }>(entities: readonly T[]) => new Map(entities.map(entity => [entity.id, entity]));
  const dialogues = byId(project.semantics.dialogues), nodes = byId(project.semantics.nodes), choices = byId(project.semantics.choices);
  const namespaces = byId(project.semantics.namespaces), originals = byId(project.preservation.originals);
  for (const npc of project.semantics.npcs) {
    for (const id of npc.dialogueRefs) {
      ref(id, 'dialogues', npc.id, 'dialogueRefs');
      if (dialogues.has(id) && dialogues.get(id)!.npcRef !== npc.id) report('PROJECT_DIALOGUE_OWNER', npc.id, 'dialogueRefs');
    }
    if (new Set(npc.dialogueRefs).size !== npc.dialogueRefs.length) report('PROJECT_DUPLICATE_REFERENCE', npc.id, 'dialogueRefs');
  }
  for (const dialogue of project.semantics.dialogues) {
    ref(dialogue.npcRef, 'npcs', dialogue.id, 'npcRef'); ref(dialogue.namespaceRef, 'namespaces', dialogue.id, 'namespaceRef');
    ref(dialogue.rootNodeRef, 'nodes', dialogue.id, 'rootNodeRef');
    if (dialogue.rootNodeRef !== null && nodes.has(dialogue.rootNodeRef)
        && nodes.get(dialogue.rootNodeRef)!.dialogueRef !== dialogue.id) report('PROJECT_NODE_OWNER', dialogue.id, 'rootNodeRef');
    const npc = project.semantics.npcs.find(npc => npc.id === dialogue.npcRef);
    if (npc && !npc.dialogueRefs.includes(dialogue.id)) report('PROJECT_DIALOGUE_OWNER', dialogue.id, 'npcRef');
    if (dialogue.persistence !== null) {
      const namespace = namespaces.get(dialogue.namespaceRef!);
      if (!namespace) report('PROJECT_NAMESPACE_REQUIRED', dialogue.id, 'namespaceRef');
      else for (const issue of decodeDialoguePersistence({ ...dialogue.persistence,
        scope: { projectId: namespace.projectId, moduleId: namespace.moduleId } }).diagnostics) report(issue.code, dialogue.id, 'persistence.' + issue.property);
    }
  }
  const owners = new Map<string, number>();
  for (const node of project.semantics.nodes) {
    ref(node.dialogueRef, 'dialogues', node.id, 'dialogueRef'); ref(node.textRef, 'texts', node.id, 'textRef');
    ref(node.opaqueRef, 'opaque', node.id, 'opaqueRef');
    if (node.kind === 'text' && (node.textRef === null || node.opaqueRef !== null)
        || node.kind === 'opaque' && node.opaqueRef === null) report('PROJECT_NODE_CONTENT', node.id, 'kind');
    const entryFields = ['action', 'condition', 'wait', 'customEffect', 'display', 'runtimeRead', 'bindings', 'marking', 'menuKind', 'objectiveQuestRef', 'serviceInstanceRef', 'serviceStockInstanceRef', 'stockCount'];
    for (const field of Object.keys(node.entry)) if (!entryFields.includes(field)) report('PROJECT_ENTRY_PROPERTY', node.id, 'entry.' + field);
    for (const choiceRef of node.choiceRefs) {
      ref(choiceRef, 'choices', node.id, 'choiceRefs'); owners.set(choiceRef, (owners.get(choiceRef) ?? 0) + 1);
      if (choices.has(choiceRef) && choices.get(choiceRef)!.ownerNodeRef !== node.id) report('PROJECT_CHOICE_OWNER', node.id, 'choiceRefs');
    }
    for (const [i, edge] of node.reactions.entries()) {
      ref(edge.nodeRef, 'nodes', node.id, 'reactions.' + i + '.nodeRef');
      if (nodes.has(edge.nodeRef) && nodes.get(edge.nodeRef)!.dialogueRef !== node.dialogueRef) report('PROJECT_CROSS_DIALOGUE_EDGE', node.id, 'reactions.' + i);
    }
    const walk = (value: ProjectJson, path: string) => {
      if (Array.isArray(value)) value.forEach((child, i) => walk(child, path + '.' + i));
      else if (record(value)) for (const [key, child] of Object.entries(value)) {
        const kinds: Record<string, string> = { variableRef: 'variables', nodeRef: 'nodes', questRef: 'quests',
          npcRef: 'npcs', moduleRef: 'modules', resourceRef: 'resources', textRef: 'texts', objectiveQuestRef: 'quests' };
        if (kinds[key]) {
          if (typeof child !== 'string') report('PROJECT_INVALID_REFERENCE', node.id, path + '.' + key);
          else { ref(child, kinds[key], node.id, path + '.' + key);
            if (key === 'variableRef' && project.semantics.variables.some(variable => variable.id === child && variable.dialogueRef !== node.dialogueRef)
                || key === 'nodeRef' && nodes.has(child) && nodes.get(child)!.dialogueRef !== node.dialogueRef) report('PROJECT_REFERENCE_OWNER', node.id, path + '.' + key);
          }
        } else walk(child, path + '.' + key);
      }
    };
    walk(node.entry, 'entry');
    try { resolveProjectServiceEntry(project, node); }
    catch (error) { if (!(error instanceof ProjectError)) throw error; report(error.code, node.id, error.property); }
  }
  for (const choice of project.semantics.choices) {
    ref(choice.ownerNodeRef, 'nodes', choice.id, 'ownerNodeRef'); ref(choice.nodeRef, 'nodes', choice.id, 'nodeRef'); ref(choice.textRef, 'texts', choice.id, 'textRef');
    if (owners.get(choice.id) !== 1) report('PROJECT_CHOICE_OWNER', choice.id, 'ownerNodeRef');
    if (nodes.has(choice.ownerNodeRef) && nodes.has(choice.nodeRef)
        && nodes.get(choice.ownerNodeRef)!.dialogueRef !== nodes.get(choice.nodeRef)!.dialogueRef) report('PROJECT_CROSS_DIALOGUE_EDGE', choice.id, 'nodeRef');
  }
  for (const variable of project.semantics.variables) {
    ref(variable.dialogueRef, 'dialogues', variable.id, 'dialogueRef');
    // Conversation destinations are populated by explicit live reads, not an
    // implemented initializer. Preserve unsupported drafts but block execution.
    if (variable.scope === 'conversation' && variable.initialValue !== null) report('PROJECT_CONVERSATION_INITIAL_VALUE_UNSUPPORTED', variable.id, 'initialValue');
  }
  for (const dialogue of project.semantics.dialogues) {
    const variables = project.semantics.variables.filter(variable => variable.dialogueRef === dialogue.id);
    const symbols = new Set<string>();
    for (const variable of variables) {
      if (symbols.has(variable.scope + ':' + variable.symbol)) report('PROJECT_DUPLICATE_SYMBOL', variable.id, 'symbol');
      symbols.add(variable.scope + ':' + variable.symbol);
    }
    const decoded = decodeDialogueModuleVariables(variables.filter(variable => variable.scope === 'module')
      .map(variable => ({ name: variable.symbol, scope: 'module', value: variable.initialValue })));
    for (const issue of decoded.diagnostics) report(issue.code, dialogue.id, 'variables.' + issue.property);
  }
  const textKeys = new Set<string>();
  for (const text of project.semantics.texts) {
    if (textKeys.has(text.key)) report('PROJECT_DUPLICATE_TEXT_KEY', text.id, 'key'); textKeys.add(text.key);
    if (new Set(text.placeholders.map(item => item.name)).size !== text.placeholders.length) report('PROJECT_DUPLICATE_PLACEHOLDER', text.id, 'placeholders');
  }
  for (const quest of project.semantics.quests) {
    ref(quest.namespaceRef, 'namespaces', quest.id, 'namespaceRef');
    if (new Set(quest.stageRefs).size !== quest.stageRefs.length || quest.stageRefs.length !== quest.stages.length) report('PROJECT_QUEST_STAGE_ORDER', quest.id, 'stageRefs');
    for (const stageRef of quest.stageRefs) if (!quest.stages.some(stage => stage.id === stageRef)) report('PROJECT_QUEST_STAGE_REFERENCE', quest.id, 'stageRefs');
  }
  for (const instance of project.semantics.moduleInstances) {
    ref(instance.moduleRef, 'modules', instance.id, 'moduleRef'); ref(instance.npcRef, 'npcs', instance.id, 'npcRef'); ref(instance.namespaceRef, 'namespaces', instance.id, 'namespaceRef');
    if (project.semantics.modules.some(module => module.id === instance.moduleRef && module.version !== instance.version)) report('PROJECT_MODULE_VERSION', instance.id, 'version');
    const module = project.semantics.modules.find(row => row.id === instance.moduleRef);
    if (module?.profile === SERVICE_MODULE_PROFILE) try { bindServiceModule(module, instance); }
    catch (error) { if (!(error instanceof ProjectError)) throw error; report(error.code, instance.id, error.property); }
  }
  for (const catalog of project.semantics.catalogs) ref(catalog.resourceRef, 'resources', catalog.id, 'resourceRef');
  for (const scenario of project.semantics.scenarios) ref(scenario.dialogueRef, 'dialogues', scenario.id, 'dialogueRef');
  const draftBlocks = new Set<string>();
  for (const draft of project.semantics.drafts) {
    ref(draft.dialogueRef, 'dialogues', draft.id, 'dialogueRef');
    const key = JSON.stringify([draft.dialogueRef, draft.blockId]);
    if (draftBlocks.has(key)) report('PROJECT_DUPLICATE_DRAFT_BLOCK', draft.id, 'blockId');
    draftBlocks.add(key);
    try {
      const entry = projectServiceDraftEntry(draft);
      if (entry) resolveProjectServiceEntry(project, { id: draft.id, dialogueRef: draft.dialogueRef, entry });
    } catch (error) { if (!(error instanceof ProjectError)) throw error; report(error.code, draft.id, error.property); }
  }
  for (const opaque of project.preservation.opaque) {
    ref(opaque.originalRef, 'originals', opaque.id, 'originalRef');
    if (opaque.ownerRef !== null && !ids.has(opaque.ownerRef)) report('PROJECT_INVALID_REFERENCE', opaque.id, 'ownerRef');
    const original = originals.get(opaque.originalRef);
    if (opaque.start > opaque.end || original && opaque.end > original.source.length) report('PROJECT_ORIGINAL_RANGE', opaque.id, 'end');
  }
  for (const migration of project.preservation.migrations) {
    ref(migration.originalRef, 'originals', project.project.id, 'preservation.migrations.originalRef');
    // Historical mapping values may name deleted entities. They are provenance,
    // not live references; retaining them prevents identity reuse on re-import.
  }
  const paths = new Set<string>(), directories = new Set<string>(); let total = 0;
  for (const resource of project.semantics.resources) {
    try { assertProjectResourcePath(resource.path); } catch { report('PROJECT_RESOURCE_PATH', resource.id, 'path'); }
    const canonical = resource.path.toLowerCase();
    if (paths.has(canonical)) report('PROJECT_DUPLICATE_RESOURCE_PATH', resource.id, 'path');
    if (directories.has(canonical)) report('PROJECT_RESOURCE_PATH_COLLISION', resource.id, 'path');
    const parts = canonical.split('/');
    for (let i = 1; i < parts.length; i++) {
      const directory = parts.slice(0, i).join('/');
      if (paths.has(directory)) report('PROJECT_RESOURCE_PATH_COLLISION', resource.id, 'path');
      directories.add(directory);
    }
    paths.add(canonical);
    total += resource.bytes;
    if (resource.bytes > PROJECT_LIMITS.resourceBytes) report('PROJECT_RESOURCE_LIMIT', resource.id, 'bytes');
  }
  if (total > PROJECT_LIMITS.resourcesBytes) report('PROJECT_RESOURCES_LIMIT', null, 'resources');
  for (const [id] of Object.entries(project.presentation.workspaces)) ref(id, 'dialogues', project.project.id, 'presentation.workspaces');
  for (const [id] of Object.entries(project.presentation.bindings)) if (!ids.has(id)) report('PROJECT_INVALID_REFERENCE', id, 'presentation.bindings');
  diagnostics.push(...indexProjectCampaigns(project).diagnostics);
  return diagnostics;
}

/** Resolve business references only, not arbitrary field names or text inside custom Lua. */
function lowerEntry(value: ProjectJson, variables: ReadonlyMap<string, ProjectVariable>, project: NpcProject, namespaceRef: string | null): ProjectJson {
  if (Array.isArray(value)) return value.map(child => lowerEntry(child, variables, project, namespaceRef));
  if (!record(value)) return value;
  if (value.kind === 'campaign-transition') return { kind: 'campaign-transition', questId: value.questRef, transitionId: value.transitionRef };
  const result: Record<string, ProjectJson> = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === 'variableRef') {
      const variable = variables.get(child as string);
      if (!variable) throw new ProjectError('PROJECT_INVALID_REFERENCE', key);
      if (value.kind === 'variable' && value.scope !== variable.scope) throw new ProjectError('PROJECT_VARIABLE_SCOPE', key);
      result[value.kind === 'variable' ? 'name' : 'variable'] = variable.symbol;
    } else if (key === 'nodeRef') result.target = child;
    else if (key === 'questRef' || key === 'objectiveQuestRef') {
      const quest = project.semantics.quests.find(quest => quest.id === child);
      if (!quest || quest.profile !== 'legacy-quest-key/v1') throw new ProjectError('PROJECT_UNSUPPORTED_QUEST_PROFILE', key);
      if (quest.namespaceRef !== namespaceRef) throw new ProjectError('PROJECT_QUEST_NAMESPACE', key);
      result[key === 'questRef' ? 'questId' : 'objectiveQuestId'] = quest.storageKey;
    } else result[key] = lowerEntry(child, variables, project, namespaceRef);
  }
  return result;
}

/** Pure reference lowering for an entry in its exact dialogue; the shared decoder still owns admission. */
export function resolveProjectDialogueEntry(project: NpcProject, dialogueId: string, entry: ProjectObject): ProjectObject {
  const dialogue = project.semantics.dialogues.find(row => row.id === dialogueId);
  if (!dialogue) throw new ProjectError('PROJECT_DIALOGUE_NOT_FOUND', dialogueId);
  const variables = new Map(project.semantics.variables.filter(row => row.dialogueRef === dialogueId).map(row => [row.id, row]));
  return lowerEntry(entry, variables, project, dialogue.namespaceRef) as ProjectObject;
}

/** Produce complete validated IR or diagnostics; opaque draft nodes never become empty text/no-op effects. */
export function projectDialogueIR(project: NpcProject, dialogueId: string, locale = project.semantics.dialogueLocale): {
  ir: DialogueIR | null; diagnostics: readonly ProjectDiagnostic[];
} {
  const diagnostics = validateNpcProject(project);
  const report = (code: string, entityId: string | null, property: string) => diagnostics.push({ severity: 'error', code, entityId, property });
  const dialogue = project.semantics.dialogues.find(item => item.id === dialogueId);
  if (!dialogue) { report('PROJECT_DIALOGUE_NOT_FOUND', dialogueId, ''); return { ir: null, diagnostics }; }
  for (const instance of project.semantics.moduleInstances) if (instance.npcRef === dialogue.npcRef) {
    const module = project.semantics.modules.find(item => item.id === instance.moduleRef);
    if (module?.profile !== SERVICE_MODULE_PROFILE) report('PROJECT_MODULE_IMPLEMENTATION_UNAVAILABLE', instance.id, 'moduleRef');
  }
  const variables = new Map(project.semantics.variables.filter(item => item.dialogueRef === dialogueId).map(item => [item.id, item]));
  let textDiagnostics: ReadonlyMap<string, readonly ProjectDiagnostic[]>;
  try { textDiagnostics = projectTextTranslationIndex(project, locale); }
  catch (error) {
    if (!(error instanceof ProjectError)) throw error;
    report(error.code, dialogueId, 'locale'); return { ir: null, diagnostics };
  }
  const text = (ref: string | null, owner: string) => {
    const translations = project.semantics.texts.find(item => item.id === ref)?.values;
    const value = translations && Object.hasOwn(translations, locale) ? translations[locale] : undefined;
    if (value === undefined) report('PROJECT_MISSING_TRANSLATION', owner, 'textRef');
    else diagnostics.push(...textDiagnostics.get(ref!)!);
    return value ?? '';
  };
  const nodes: ProjectObject[] = [];
  for (const node of project.semantics.nodes.filter(item => item.dialogueRef === dialogueId && item.enabled)) {
    if (node.kind === 'opaque') { report('PROJECT_OPAQUE_SEMANTICS', node.id, 'opaqueRef'); continue; }
    let entry: ProjectJson;
    try { entry = lowerEntry(resolveProjectServiceEntry(project, node), variables, project, dialogue.namespaceRef); }
    catch (error) { if (!(error instanceof ProjectError)) throw error; report(error.code, node.id, error.property); continue; }
    // A live display owns a central target text too. Rebuild its localized
    // template rather than keeping the imported inline language as authority.
    const nodeText = text(node.textRef, node.id);
    const display = (entry as ProjectObject).display;
    if (display && record(display)) {
      const target = project.semantics.nodes.find(item => item.id === display.target);
      if (target && dialogueDisplayLabelDiagnostics(display.labels).length === 0) {
        const route = project.semantics.choices.find(item => target.choiceRefs.includes(item.id) && item.enabled);
        const continueLabel = route ? text(route.textRef, route.id) : 'Continue';
        const localized: Record<string, ProjectJson> = { ...display, text: text(target.textRef, target.id) };
        if (nodeText === 'Reading value...' && continueLabel === 'Continue') delete localized.labels;
        else localized.labels = { reading: nodeText, continue: continueLabel };
        entry = { ...(entry as ProjectObject), display: localized };
      }
    }
    const choices: ProjectObject[] = [];
    for (const choiceRef of node.choiceRefs) {
      const choice = project.semantics.choices.find(item => item.id === choiceRef);
      if (choice?.enabled) choices.push({ label: text(choice.textRef, choice.id), target: choice.nodeRef });
    }
    nodes.push({ ...(entry as ProjectObject), id: node.id, kind: 'text', text: nodeText, duration: node.duration,
      choices, ...(node.reactions.length ? { reactions: node.reactions.map(edge => ({ code: edge.code, target: edge.nodeRef })) } : {}) });
  }
  if (!dialogue.rootNodeRef) report('PROJECT_ROOT_REQUIRED', dialogueId, 'rootNodeRef');
  if (diagnostics.length) return { ir: null, diagnostics };
  const namespace = project.semantics.namespaces.find(item => item.id === dialogue.namespaceRef);
  const campaignIds = nodes.flatMap(node => record(node.action) && node.action.kind === 'campaign-transition' ? [node.action.questId as string] : []);
  const bundle = campaignIds.length ? projectCampaignBundle(project, dialogueId, campaignIds) : undefined;
  const decoded = decodeDialogueInput({ version: 1, name: dialogue.name, root: dialogue.rootNodeRef, nodes,
    ...(bundle ? { campaigns: bundle } : {}),
    variables: [...variables.values()].filter(item => item.scope === 'module').map(item => ({ name: item.symbol, scope: 'module', value: item.initialValue })),
    ...(dialogue.persistence && namespace ? { persistence: { ...dialogue.persistence, scope: { projectId: namespace.projectId, moduleId: namespace.moduleId } } } : {}) });
  for (const issue of decoded.diagnostics) report(issue.code, issue.nodeId, issue.property);
  return { ir: decoded.ir, diagnostics };
}

/**
 * Resolve the closed central declarations required by a selected authoring view.
 * References are business IDs, never display labels or per-dialogue SQL keys.
 * @param project Complete project authority, including all participating NPCs.
 * @param dialogueId Explicit dialogue selection.
 * @param questRefs Referenced central quest IDs; duplicates are harmless.
 * @returns Deterministic transitive bundle with the selected NPC definition ID.
 * @throws {ProjectError} On invalid context, selection or central references.
 * @example const bundle = projectCampaignBundle(project, dialogueId, ['delivery-quest']);
 */
export function projectCampaignBundle(project: NpcProject, dialogueId: string, questRefs: readonly string[]): DialogueCampaignBundle {
  project = JSON.parse(serializeNpcProject(project));
  assertProjectJson(questRefs);
  const diagnostics = validateNpcProject(project);
  if (diagnostics.length) throw new ProjectError('PROJECT_INVALID_CONTEXT', diagnostics[0].property);
  const dialogue = project.semantics.dialogues.find(item => item.id === dialogueId);
  if (!dialogue) throw new ProjectError('WORKSPACE_UNKNOWN_DIALOGUE', 'dialogueId');
  const campaignIndex = indexProjectCampaigns(project).campaigns, campaignIds = [...questRefs];
  const visited = new Set<string>(), campaigns: DialogueCampaignDefinition[] = [];
  while (campaignIds.length) {
    const id = campaignIds.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const campaign = campaignIndex.get(id);
    if (!campaign) throw new ProjectError('CAMPAIGN_QUEST_REFERENCE', 'action.questId');
    campaigns.push({ questRef: campaign.questRef, scope: campaign.scope, stages: campaign.stages, definition: campaign.definition });
    campaignIds.push(...campaign.definition.prerequisites.map(p => p.questRef),
      ...campaign.definition.objectives.filter(o => o.kind === 'quest-status').map(o => o.questRef));
  }
  return { version: 1, npcDefinitionId: dialogue.npcRef, campaigns: campaigns.sort((a, b) => a.questRef < b.questRef ? -1 : 1) };
}

/**
 * Compile one explicitly selected dialogue from business data, never its view cache.
 * Declared transitive requirements accompany the result; external requirements also
 * appear in an appended JSON line comment without shifting either source map.
 * Arbitrary custom Lua dependencies are not inspected, and this is not activation.
 * @param project Validated version-one project; not mutated or evaluated.
 * @param dialogueId Explicit immutable business selection.
 * @param locale Optional authored-text locale, independent of editor chrome.
 * @returns Lua and source maps, or null Lua and blocking diagnostics.
 */
export function compileProjectDialogue(project: NpcProject, dialogueId: string, locale?: string) {
  const projected = projectDialogueIR(project, dialogueId, locale);
  if (!projected.ir) return { lua: null, sourceMap: [], declarationSourceMap: [], diagnostics: projected.diagnostics,
    dependencyInspection: 'declared-only' as const, dependencies: null };
  const dialogue = project.semantics.dialogues.find(dialogue => dialogue.id === dialogueId)!;
  const dependencies = projectCampaignDependencies(project, dialogue.npcRef);
  const compiled = compileDialogue(projected.ir);
  // Append only non-local requirements, after executable code: source maps stay exact.
  // JSON escapes line breaks; this comment is informational, never an import authority.
  const external = dependencies.requiresOtherNpcs || dependencies.modules.length || dependencies.resourceRefs.length || dependencies.extensionEvents.length;
  const lua = compiled.lua !== null && external ? compiled.lua + '\n-- NPCC_PROJECT_DEPENDENCIES_V1 ' + JSON.stringify(dependencies) : compiled.lua;
  return { ...compiled, lua, dependencyInspection: 'declared-only' as const, dependencies,
    diagnostics: compiled.diagnostics.map(issue => ({ severity: issue.severity, code: issue.code,
    entityId: issue.nodeId, property: issue.property })) };
}

/** Declaration order is irrelevant; ordered choices/stages/steps remain ordered. */
export function projectSemanticSnapshot(project: NpcProject): string {
  const semantics = { ...project.semantics, ...Object.fromEntries(collections.map(collection => [collection,
    [...project.semantics[collection]].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)])) };
  // The shared persistence decoder treats feature/table declaration order as
  // immaterial. Compare its admitted canonical value, not a visual generator's
  // discovery order. Malformed/future declarations remain exact data, never
  // acquire a permissive normalization or become executable through this port.
  semantics.dialogues = semantics.dialogues.map(dialogue => {
    const namespace = project.semantics.namespaces.find(row => row.id === dialogue.namespaceRef);
    const decoded = dialogue.persistence && namespace ? decodeDialoguePersistence({ ...dialogue.persistence,
      scope: { projectId: namespace.projectId, moduleId: namespace.moduleId } }).persistence : null;
    if (!decoded) return dialogue;
    const { scope, ...persistence } = decoded;
    return { ...dialogue, persistence };
  });
  // The central target text is display-body authority. Its legacy inline copy
  // is derived exactly as in IR projection; every read/transform/target/duration
  // remains meaningful. Invalid references/missing locales are never normalized.
  semantics.nodes = semantics.nodes.map(node => {
    const display = node.entry.display;
    if (!display || !record(display) || dialogueDisplayLabelDiagnostics(display.labels).length) return node;
    const target = project.semantics.nodes.find(row => row.id === display.nodeRef && row.dialogueRef === node.dialogueRef && row.kind === 'text');
    const values = project.semantics.texts.find(row => row.id === target?.textRef)?.values;
    if (!values || !Object.hasOwn(values, project.semantics.dialogueLocale)) return node;
    const reading = project.semantics.texts.find(row => row.id === node.textRef)?.values;
    const route = project.semantics.choices.find(row => target!.choiceRefs.includes(row.id) && row.enabled);
    const continuation = route ? project.semantics.texts.find(row => row.id === route.textRef)?.values : null;
    if (!reading || !Object.hasOwn(reading, project.semantics.dialogueLocale)
        || route && (!continuation || !Object.hasOwn(continuation, project.semantics.dialogueLocale))) return node;
    const waitText = reading[project.semantics.dialogueLocale], continueLabel = route ? continuation![project.semantics.dialogueLocale] : 'Continue';
    const localized: Record<string, ProjectJson> = { ...display, text: values[project.semantics.dialogueLocale] };
    if (waitText === 'Reading value...' && continueLabel === 'Continue') delete localized.labels;
    else localized.labels = { reading: waitText, continue: continueLabel };
    return { ...node, entry: { ...node.entry, display: localized } };
  });
  const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1).map(([key, child]) => [key, canonical(child)])) : value;
  const opaqueContent = project.preservation.opaque.filter(item => project.semantics.nodes.some(node => node.opaqueRef === item.id))
    .map(item => {
      const original = project.preservation.originals.find(original => original.id === item.originalRef);
      let source: ProjectJson = original?.source.slice(item.start, item.end) ?? null;
      // Only the complete declared workspace profile has layout normalization.
      // Malformed/future/raw Lua bytes remain meaningful opaque source.
      if (original?.kind === 'workspace' && item.code === 'WORKSPACE_UNSUPPORTED_SEMANTICS'
          && item.start === 0 && item.end === original.source.length) {
        try {
          const parsed: unknown = JSON.parse(original.source); assertProjectJson(parsed);
          const blocks = record(parsed) ? parsed.blocks ?? null : null;
          if (record(parsed) && record(blocks) && blocks.languageVersion === 0 && Array.isArray(blocks.blocks)) source = projectWorkspaceSemantics(parsed);
        } catch { /* Exact original bytes already retained above. */ }
      }
      return { id: item.id, code: item.code, ownerRef: item.ownerRef, source };
    })
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return JSON.stringify(canonical({ project: { id: project.project.id }, semantics, opaqueContent }));
}

/** Migrate one already validated IR without making it the project authority. The map is saved once. */
export interface ProjectDialogueMigrationIdentity {
  readonly projectId: string;
  readonly npcId: string;
  readonly dialogueId: string;
  readonly namespaceId: string | null;
  readonly ids: Readonly<Record<string, string>>;
  readonly choiceKeys: Readonly<Record<string, readonly string[]>>;
}
/**
 * Lift a complete dialogue into business references. Central campaigns require
 * an existing complete project and an explicit selected-dialogue identity.
 * That context is immutable authority for rules, owners and unrelated content;
 * imported Lua/IR cannot create or remap central definitions implicitly.
 * @param input Validated semantic dialogue, not executable imported source.
 * @param targets Target profile for a new project, or the context's exact profile.
 * @param allocate Factory used only after input and context admission.
 * @param identity Stable migration identities, required with campaignContext.
 * @param campaignContext Complete existing project for a selected-dialogue edit.
 * @returns New project snapshot; neither input nor context is mutated.
 * @throws {ProjectError} On invalid input, missing/mismatched context or references.
 */
export function projectFromDialogue(input: DialogueIR, targets: ProjectTargets, allocate: ProjectIdFactory,
  identity?: ProjectDialogueMigrationIdentity, campaignContext?: NpcProject): NpcProject {
  const decoded = decodeDialogueInput(input);
  if (!decoded.ir) throw new ProjectError('PROJECT_INVALID_IR', decoded.diagnostics[0].property);
  assertProjectJson(targets);
  if (identity !== undefined) assertProjectJson(identity);
  // A single dialogue does not supply the other NPC dialogues required by a
  // central campaign. Never fabricate them or downgrade its rules to legacy keys.
  if (decoded.ir.campaigns && !campaignContext) throw new ProjectError('PROJECT_CAMPAIGN_CONTEXT_REQUIRED', 'campaigns');
  const context = campaignContext ? admittedDialogueContext(decoded.ir, targets, identity, campaignContext) : undefined;
  const originalSource = JSON.stringify(input);
  // Snapshot before invoking the caller's ID allocator: callbacks cannot change
  // admitted variable bindings or graph content midway through migration.
  const ir = clone(decoded.ir);
  identity = identity ? clone(identity) : undefined;
  targets = clone(targets);
  const project = createNpcProject(ir.name, targets, () => identity?.projectId ?? allocate()),
    npcId = identity?.npcId ?? allocate(), dialogueId = identity?.dialogueId ?? allocate();
  const ids: Record<string, string> = { ...identity?.ids };
  const identify = (key: string) => ids[key] ?? (ids[key] = allocate());
  const choiceKey = (node: string, index: number) => `${node}:${identity?.choiceKeys[node]?.[index] ?? index}`;
  for (const node of ir.nodes) identify('node:' + node.id);
  const variables: ProjectVariable[] = (ir.variables ?? []).map(variable => ({ id: identify('variable:module:' + variable.name),
    name: variable.name, symbol: variable.name, dialogueRef: dialogueId, scope: 'module', initialValue: variable.value }));
  for (const node of ir.nodes) if (node.runtimeRead && !variables.some(variable => variable.scope === 'conversation' && variable.symbol === node.runtimeRead!.variable)) {
    const symbol = node.runtimeRead.variable;
    variables.push({ id: identify('variable:conversation:' + symbol), name: symbol, symbol, dialogueRef: dialogueId, scope: 'conversation', initialValue: null });
  }
  const lift = (value: ProjectJson, path = ''): ProjectJson => {
    if (Array.isArray(value)) return value.map((child, i) => lift(child, path + '.' + i));
    if (!record(value)) return value;
    if (value.kind === 'campaign-transition') return { kind: value.kind, questRef: value.questId, transitionRef: value.transitionId };
    const result: Record<string, ProjectJson> = {};
    for (const [key, child] of Object.entries(value)) {
      if (value.kind === 'variable' && key === 'name' || key === 'variable' && (path === 'runtimeRead' || /^bindings\.\d+$/.test(path))) {
        const scope = value.kind === 'variable' ? value.scope : 'conversation';
        const variable = variables.find(item => item.symbol === child && item.scope === scope);
        // Action bindings use a module or conversation name; valid IR forbids ambiguity.
        const binding = variable ?? variables.find(item => item.symbol === child);
        result.variableRef = binding!.id; // The complete immutable IR was admitted above.
      } else if (key === 'target' && path === 'display') result.nodeRef = identify('node:' + child);
      else if (key === 'questId' || key === 'objectiveQuestId') result[key === 'questId' ? 'questRef' : 'objectiveQuestRef'] = identify('quest:' + child);
      else result[key] = lift(child, path ? path + '.' + key : key);
    }
    return result;
  };
  const texts = ir.nodes.flatMap(node => [{ id: identify('text:' + node.id), key: 'text.' + identify('node:' + node.id),
    values: { en: node.text }, placeholders: [] }, ...node.choices.map((choice, i) => ({ id: identify(`choiceText:${choiceKey(node.id, i)}`),
    key: 'choice.' + identify(`choice:${choiceKey(node.id, i)}`), values: { en: choice.label }, placeholders: [] }))]);
  const choices = ir.nodes.flatMap(node => node.choices.map((choice, i) => ({ id: identify(`choice:${choiceKey(node.id, i)}`),
    ownerNodeRef: identify('node:' + node.id), nodeRef: identify('node:' + choice.target), textRef: identify(`choiceText:${choiceKey(node.id, i)}`), enabled: true })));
  const nodes: ProjectNode[] = ir.nodes.map(node => {
    const { id, kind, text, duration, choices, reactions, ...entry } = node;
    return { id: identify('node:' + id), dialogueRef: dialogueId, kind: 'text', enabled: true, textRef: identify('text:' + id),
      duration, choiceRefs: choices.map((_, i) => identify(`choice:${choiceKey(id, i)}`)), reactions: (reactions ?? []).map(edge => ({ code: edge.code, nodeRef: identify('node:' + edge.target) })),
      entry: lift(clone(entry) as ProjectObject) as ProjectObject, opaqueRef: null };
  });
  const namespaceId = ir.persistence ? identity?.namespaceId ?? allocate() : null;
  const quests = Object.entries(ids).filter(([key]) => key.startsWith('quest:')).map(([key, id]) => ({
    id, name: key.slice(6), storageKey: key.slice(6), profile: 'legacy-quest-key/v1', namespaceRef: namespaceId,
    stages: [], stageRefs: [], definition: {} }));
  const originalId = allocate();
  ids.npc = npcId; ids.dialogue = dialogueId; if (namespaceId) ids.namespace = namespaceId;
  const result: NpcProject = { ...project, semantics: { ...project.semantics,
    namespaces: namespaceId && ir.persistence ? [{ id: namespaceId, ...ir.persistence.scope }] : [],
    npcs: [{ id: npcId, name: ir.name, dialogueRefs: [dialogueId] }],
    dialogues: [{ id: dialogueId, name: ir.name, npcRef: npcId, namespaceRef: namespaceId,
      rootNodeRef: identify('node:' + ir.root), persistence: ir.persistence ? { profile: ir.persistence.profile,
        tables: clone(ir.persistence.tables), features: clone(ir.persistence.features) } : null }], nodes, choices, texts, variables, quests },
    preservation: { originals: [{ id: originalId, kind: 'project', source: originalSource }], opaque: [],
      migrations: [{ version: 1, adapter: 'dialogue-ir/v1', originalRef: originalId, ids }] } };
  const complete = context ? mergeDialogueContext(context, result, dialogueId) : result;
  const receipt = loadNpcProject(serializeNpcProject(complete));
  if (!receipt.project || receipt.diagnostics.length) throw new ProjectError('PROJECT_MIGRATION_FAILED', receipt.diagnostics[0]?.property);
  return complete;
}

/** Context admission precedes all caller callbacks, including ID allocation. */
function admittedDialogueContext(ir: DialogueIR, targets: ProjectTargets, identity: ProjectDialogueMigrationIdentity | undefined,
  project: NpcProject): NpcProject {
  // Serialization admits the exact bounded JSON shape. Validate the immutable
  // snapshot directly, without an unreachable failed reparse of owned JSON.
  const context: NpcProject = JSON.parse(serializeNpcProject(project));
  const diagnostics = validateNpcProject(context);
  if (diagnostics.length) throw new ProjectError('PROJECT_INVALID_CONTEXT', diagnostics[0].property);
  const dialogue = context.semantics.dialogues.find(item => item.id === identity?.dialogueId);
  const namespace = context.semantics.namespaces.find(item => item.id === dialogue?.namespaceRef);
  if (!identity || !dialogue || identity.projectId !== context.project.id || identity.npcId !== dialogue.npcRef
      || identity.namespaceId !== dialogue.namespaceRef || !sameTargets(targets, context.semantics.targets)
      || (ir.campaigns && ir.campaigns.npcDefinitionId !== dialogue.npcRef)) {
    throw new ProjectError('PROJECT_DIALOGUE_CONTEXT_MISMATCH', 'identity');
  }
  if (ir.persistence && (!namespace || ir.persistence.scope.projectId !== namespace.projectId
      || ir.persistence.scope.moduleId !== namespace.moduleId)) throw new ProjectError('WORKSPACE_PERSISTENCE_SCOPE_CHANGED', 'persistence.scope');
  for (const [key, reference] of Object.entries(identity.ids)) if (key.startsWith('quest:')) {
    const existing = context.semantics.quests.find(item => item.id === reference);
    if (existing && (existing.profile !== 'legacy-quest-key/v1' || existing.storageKey !== key.slice(6)
        || existing.namespaceRef !== dialogue.namespaceRef)) throw new ProjectError('PROJECT_LEGACY_QUEST_CONTEXT_MISMATCH', key);
  }
  const campaigns = indexProjectCampaigns(context).campaigns;
  for (const campaign of ir.campaigns?.campaigns ?? []) {
    const existing = campaigns.get(campaign.questRef);
    if (!existing || existing.descriptor !== resolveDialogueCampaign(campaign).descriptor) {
      throw new ProjectError('PROJECT_CAMPAIGN_CONTEXT_MISMATCH', 'campaigns.' + campaign.questRef);
    }
  }
  return context;
}

/** The closed target profile is flat; key order is not a semantic change. */
function sameTargets(a: ProjectTargets, b: ProjectTargets): boolean {
  const sorted = (value: ProjectTargets) => Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

/** Replace only the selected dialogue; retain central owners and recovery receipts. */
function mergeDialogueContext(context: NpcProject, incoming: NpcProject, dialogueId: string): NpcProject {
  const before = context.semantics, after = incoming.semantics;
  const serviceNodes = projectServiceAuthoringNodes(context, dialogueId);
  const removed = new Set([...before.nodes.filter(item => item.dialogueRef === dialogueId).map(item => item.id),
    ...before.drafts.filter(item => item.dialogueRef === dialogueId).map(item => item.id)]);
  const choices = before.choices.filter(item => removed.has(item.ownerNodeRef));
  for (const choice of choices) removed.add(choice.id);
  // Multiple nodes/choices may reference one business text. Keep that identity
  // only for identical content and known context texts; allocator collisions on
  // new identities must still fail, never be normalized into an apparent pass.
  const texts = new Map<string, typeof after.texts[number]>();
  for (const text of after.texts) {
    const previous = texts.get(text.id);
    if (previous) {
      if (!before.texts.some(item => item.id === text.id)) throw new ProjectError('PROJECT_MIGRATION_FAILED', text.id);
      if (previous.values.en !== text.values.en) throw new ProjectError('PROJECT_DIALOGUE_SHARED_TEXT_CHANGED', text.id);
    } else texts.set(text.id, text);
  }
  const sharedTexts = new Set([...before.nodes.filter(item => item.dialogueRef !== dialogueId).map(item => item.textRef),
    ...before.choices.filter(item => !removed.has(item.ownerNodeRef)).map(item => item.textRef)]);
  for (const text of texts.values()) if (sharedTexts.has(text.id)
      && before.texts.find(item => item.id === text.id)!.values[before.dialogueLocale] !== text.values.en) {
    throw new ProjectError('PROJECT_DIALOGUE_SHARED_TEXT_CHANGED', text.id);
  }
  const merge = <T extends { readonly id: string }>(old: readonly T[], next: readonly T[]): T[] =>
    [...old.filter(item => !next.some(other => other.id === item.id)), ...next];
  const workspaces = { ...context.presentation.workspaces }; delete workspaces[dialogueId];
  return { ...context, semantics: { ...before,
    dialogues: before.dialogues.map(item => item.id === dialogueId ? { ...after.dialogues[0], namespaceRef: item.namespaceRef } : item),
    nodes: [...before.nodes.filter(item => item.dialogueRef !== dialogueId), ...after.nodes.map(node => {
      const previous = serviceNodes.find(item => item.id === node.id);
      if (!previous) return node;
      const canonical = (value: ProjectJson): string => record(value)
        ? JSON.stringify(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : JSON.stringify(value);
      if (canonical(node.entry) !== canonical(resolveProjectServiceEntry(context, previous))) throw new ProjectError('SERVICE_AUTHORING_OVERRIDE', node.id);
      return { ...node, entry: clone(previous.entry) };
    })],
    choices: [...before.choices.filter(item => !removed.has(item.ownerNodeRef)), ...after.choices],
    variables: [...before.variables.filter(item => item.dialogueRef !== dialogueId), ...after.variables.map(variable => ({ ...variable,
      name: before.variables.find(item => item.id === variable.id)?.name ?? variable.name }))],
    texts: merge(before.texts, [...texts.values()].map(text => {
      const old = before.texts.find(item => item.id === text.id);
      return { ...text, ...(old ? { key: old.key, placeholders: old.placeholders } : {}),
        values: { ...old?.values, [before.dialogueLocale]: text.values.en } };
    })),
    // Only legacy references newly discovered in the edited dialogue are added.
    // Every existing definition, including its owner namespace, stays authoritative.
    quests: merge(after.quests, before.quests),
    drafts: before.drafts.filter(item => item.dialogueRef !== dialogueId),
  }, preservation: {
    originals: [...context.preservation.originals, ...incoming.preservation.originals],
    migrations: [...context.preservation.migrations, ...incoming.preservation.migrations],
    opaque: context.preservation.opaque.map(item => removed.has(item.ownerRef!) ? { ...item, ownerRef: null } : item),
  }, presentation: { ...context.presentation, workspaces,
    bindings: Object.fromEntries(Object.entries(context.presentation.bindings).filter(([id]) => !removed.has(id))) } };
}
