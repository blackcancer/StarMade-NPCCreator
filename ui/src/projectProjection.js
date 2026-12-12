/** Regenerate a checked authoring view from business IR, never from stale cached fields. */
import { projectDialogueIR, compileProjectDialogue, loadNpcProject, serializeNpcProject, preparedProjectRead, validateNpcProject } from '../../src/project/NpcProject.ts';
import { parseLuaToBlocklyState } from './parser/lua-to-blocks.js';
import { compileWorkspace } from './compileWorkspace.js';
import { dialogueFromVisualAuthoring } from '../../src/core/DialogueAuthoringContext.ts';
import { verifiedProjectWorkspace, verifiedProjectWorkspaceAsync, retainedServiceDraftWorkspace } from './projectWorkspace.js';
import { validateWorkspaceState, loadWorkspaceSilently } from './workspaceImport.js';
import { projectWorkspaceSemantics } from '../../src/project/ProjectWorkspaceData.ts';
import { isDialogueRootBlock } from './resultRoutes.js';
import { ProjectError } from '../../src/project/ProjectSchema.ts';
export { projectWorkspaceSemantics } from '../../src/project/ProjectWorkspaceData.ts';

const canonical = value => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, canonical(child)])) : value;
const equal = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

function opaqueProjection(Blockly, project, dialogueId, allocate) {
  // Opaque source has the same caller-owned allocation boundary as typed IR.
  project = structuredClone(project);
  const dialogue = project.semantics.dialogues.find(item => item.id === dialogueId);
  const node = project.semantics.nodes.find(item => item.id === dialogue.rootNodeRef);
  const unit = project.preservation.opaque.find(item => item.id === node?.opaqueRef);
  const original = project.preservation.originals.find(item => item.id === unit?.originalRef);
  if (node?.kind !== 'opaque' || unit?.ownerRef !== node.id || original?.kind !== 'workspace'
      || unit.start !== 0 || unit.end !== original.source.length) return null;
  const source = JSON.parse(original.source);
  validateWorkspaceState(Blockly, source);
  const identify = value => {
    if (!value || typeof value !== 'object') return;
    if (!Array.isArray(value) && typeof value.type === 'string' && Blockly.Blocks[value.type] && !value.id) value.id = allocate();
    Object.values(value).forEach(identify);
  };
  const staging = new Blockly.Workspace();
  let state;
  try {
    // Blockly adds real defaults and closed serializer state during loading.
    // Compare the cache to that complete source projection, not sparse import
    // bytes. Exact original bytes remain untouched in their opaque receipt.
    loadWorkspaceSilently(Blockly, source, staging);
    const normalized = Blockly.serialization.workspaces.save(staging);
    const cached = project.presentation.workspaces[dialogueId];
    // Either the exact sparse source or its complete native projection can
    // prove a cache. Never normalize the cache to hide changed metadata, and
    // never allocate throwaway business IDs during this read-only comparison.
    state = structuredClone(cached && (equal(projectWorkspaceSemantics(cached), projectWorkspaceSemantics(source))
      || equal(projectWorkspaceSemantics(cached), projectWorkspaceSemantics(normalized))) ? cached : source);
    identify(state);
    loadWorkspaceSilently(Blockly, state, staging);
    state = JSON.parse(JSON.stringify(Blockly.serialization.workspaces.save(staging)));
  }
  finally { staging.dispose(); }
  return { project: { ...project, presentation: { ...project.presentation,
    workspaces: { ...project.presentation.workspaces, [dialogueId]: state } } },
    state, editable: true, diagnostics: [{ severity: 'error', code: 'PROJECT_OPAQUE_SEMANTICS', entityId: node.id, property: 'opaqueRef' }] };
}

/** A rooted bijection refuses shared-node duplication, merging and lost routes. */
export function matchProjectProjection(expected, actual) {
  const before = new Map(expected.nodes.map(node => [node.id, node])), after = new Map(actual.nodes.map(node => [node.id, node]));
  const forward = new Map(), reverse = new Map(), pending = [[expected.root, actual.root]];
  const reject = () => { throw new Error('PROJECT_PROJECTION_SEMANTIC_MISMATCH'); };
  while (pending.length) {
    const [businessId, viewId] = pending.pop();
    if (forward.has(businessId) || reverse.has(viewId)) {
      if (forward.get(businessId) !== viewId || reverse.get(viewId) !== businessId) reject();
      continue;
    }
    const business = before.get(businessId), view = after.get(viewId);
    if (!business || !view) reject();
    forward.set(businessId, viewId); reverse.set(viewId, businessId);
    const content = node => {
      const { id, choices, reactions, display, ...rest } = node;
      return { ...rest, ...(display ? { display: { ...display, target: null } } : {}) };
    };
    if (!equal(content(business), content(view)) || business.choices.length !== view.choices.length) reject();
    business.choices.forEach((choice, index) => {
      if (choice.label !== view.choices[index].label) reject();
      pending.push([choice.target, view.choices[index].target]);
    });
    const routes = node => [...(node.reactions ?? [])].sort((a, b) => a.code - b.code);
    const businessRoutes = routes(business), viewRoutes = routes(view);
    if (businessRoutes.length !== viewRoutes.length) reject();
    businessRoutes.forEach((route, index) => {
      if (route.code !== viewRoutes[index].code) reject();
      pending.push([route.target, viewRoutes[index].target]);
    });
    if (business.display) pending.push([business.display.target, view.display.target]);
  }
  if (forward.size !== before.size || reverse.size !== after.size) reject();
  const document = ir => {
    const { nodes, root, persistence, variables, ...rest } = ir;
    return { ...rest, variables: [...(variables ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
      ...(persistence ? { persistence: { ...persistence, features: [...persistence.features].sort(),
        tables: [...persistence.tables].sort((a, b) => a.name.localeCompare(b.name)) } } : {}) };
  };
  if (!equal(document(expected), document(actual))) reject();
  return reverse;
}

/**
 * Complete off-thread recapture with ordinary host admission and fallback.
 * Snapshot before the first await; no caller mutation or cancelled transport
 * can publish a view. The returned business object is the original only when
 * all its actual bytes still match the privately admitted snapshot.
 * @param {object} Blockly Host Blockly runtime.
 * @param {object} project Complete admitted business document.
 * @param {string|null} dialogueId Explicit selected dialogue.
 * @param {() => string} allocate Host-owned business identity allocator.
 * @param {(request: object) => Promise<object|null>} compute Owned capture port.
 * @param {() => Promise<void>} yieldTask Host task with fresh ownership guards.
 * @returns {Promise<object>} Complete checked projection, never a partial view.
 * @throws {Error} Transport, scheduling, protocol or concurrent-owner failure.
 */
export async function projectBlocklyProjectionAsync(Blockly, project, dialogueId, allocate, compute, yieldTask) {
  const owned = preparedProjectRead(project);
  const snapshot = owned ? project : JSON.parse(serializeNpcProject(project));
  const before = owned ? null : JSON.stringify(snapshot);
  const finish = result => {
    if (owned ? preparedProjectRead(project) !== owned : JSON.stringify(project) !== before) throw new Error('PROJECT_EDITOR_STALE_OPERATION');
    return result.project === snapshot ? { ...result, project } : result;
  };
  const invalid = validateNpcProject(snapshot);
  if (invalid.length) return finish({ project: snapshot, state: { blocks: { languageVersion: 0, blocks: [] } }, editable: false, diagnostics: invalid });
  try {
    const state = await verifiedProjectWorkspaceAsync(Blockly, snapshot, dialogueId, compute, yieldTask);
    return finish({ project: snapshot, state, editable: true, diagnostics: [] });
  } catch (error) {
    if (!error.message.startsWith('SERVICE_')
        && !['WORKSPACE_STALE_PRESENTATION', 'WORKSPACE_PROJECT_PROJECTION_UNAVAILABLE'].some(code => error.message.startsWith(code))) throw error;
  }
  // Ordinary reconstruction still proves inverse semantics, retained drafts,
  // opaque units and provenance. No Worker failure invents an editable cache.
  return finish(projectBlocklyProjection(Blockly, snapshot, dialogueId, allocate));
}

/** Return updated presentation/provenance only after the inverse projection proves equivalence. */
export function projectBlocklyProjection(Blockly, project, dialogueId, allocate) {
  const invalid = validateNpcProject(project);
  if (invalid.length) return { project, state: { blocks: { languageVersion: 0, blocks: [] } }, editable: false, diagnostics: invalid };
  try { return { project, state: verifiedProjectWorkspace(Blockly, project, dialogueId), editable: true, diagnostics: [] }; }
  catch (error) {
    if (!(error instanceof ProjectError && error.code.startsWith('SERVICE_'))
        && !['WORKSPACE_STALE_PRESENTATION', 'WORKSPACE_PROJECT_PROJECTION_UNAVAILABLE'].some(code => error.message.startsWith(code))) throw error;
  }
  const inputProject = project;
  const refused = diagnostics => ({ project: inputProject, state: { blocks: { languageVersion: 0, blocks: [] } }, editable: false, diagnostics });
  try {
    const state = retainedServiceDraftWorkspace(Blockly, project, dialogueId);
    if (state) return { project: { ...project, presentation: { ...project.presentation,
      workspaces: { ...project.presentation.workspaces, [dialogueId]: state } } }, state, editable: true, diagnostics: [] };
  } catch (error) {
    return refused([{ severity: 'error', code: error.message.split(':')[0], entityId: dialogueId, property: 'drafts' }]);
  }
  const projected = projectDialogueIR(project, dialogueId), compiled = compileProjectDialogue(project, dialogueId);
  if (!projected.ir || compiled.lua === null) {
    try { return opaqueProjection(Blockly, project, dialogueId, allocate) ?? refused(compiled.diagnostics); }
    catch { return refused(compiled.diagnostics); }
  }
  // Disabled nodes/drafts have their own business data. This renderer cannot
  // claim to preserve them by looking only at the active Lua graph.
  if (project.semantics.drafts.some(item => item.dialogueRef === dialogueId)
      || project.semantics.nodes.some(item => item.dialogueRef === dialogueId && !item.enabled)
      || project.semantics.choices.some(item => !item.enabled && project.semantics.nodes.some(node => node.dialogueRef === dialogueId && node.id === item.ownerNodeRef))) {
    return refused([{ severity: 'error', code: 'PROJECT_DRAFT_PROJECTION_UNAVAILABLE', entityId: dialogueId, property: 'drafts' }]);
  }
  let workspace, result;
  // The allocator is caller-owned. Detach all business/presentation/recovery
  // authority before its first invocation, not only the selected dialogue IR.
  project = structuredClone(project);
  try {
    const state = parseLuaToBlocklyState(compiled.lua, { project, dialogueId });
    if (state.npcImport.issues.length) throw new Error('PROJECT_PROJECTION_UNREPRESENTED_SOURCE');
    // This is generated owned source, not a new arbitrary-Lua import receipt.
    delete state.npcImport;
    const identify = value => {
      if (!value || typeof value !== 'object') return;
      if (!Array.isArray(value) && typeof value.type === 'string' && Blockly.Blocks[value.type]) value.id = allocate();
      Object.values(value).forEach(identify);
    };
    identify(state);
    const dialogue = project.semantics.dialogues.find(item => item.id === dialogueId);
    const namespace = project.semantics.namespaces.find(item => item.id === dialogue.namespaceRef);
    const greeting = state.blocks.blocks.find(block => isDialogueRootBlock({ type: block.type, campaignRoot_: block.extraState?.campaignRoot }));
    const hint = project.presentation.navigation.hints?.[dialogueId];
    if (typeof hint === 'string') {
      state.npcnotes = [{id:allocate(),text:hint,x:24,y:12,width:480,height:130}];
      greeting.y = 170;
    }
    if (namespace) Object.assign(greeting.fields, { PROJECT_ID: namespace.projectId, MODULE_ID: namespace.moduleId });
    workspace = new Blockly.Workspace(); loadWorkspaceSilently(Blockly, state, workspace);
    const visual = compileWorkspace(workspace, dialogue.name, { project, dialogueId });
    const adapted = dialogueFromVisualAuthoring(visual.state, dialogue.name,
      namespace ? { projectId: namespace.projectId, moduleId: namespace.moduleId } : undefined);
    if (!adapted.ir) throw new Error('PROJECT_PROJECTION_UNSUPPORTED_PROFILE');
    const mapping = matchProjectProjection(projected.ir, adapted.ir), ids = { npc: dialogue.npcRef, dialogue: dialogueId }, bindings = {};
    if (namespace) ids.namespace = namespace.id;
    const businessNodes = new Map(project.semantics.nodes.map(item => [item.id, item]));
    const businessChoices = new Map(project.semantics.choices.map(item => [item.id, item]));
    for (const node of adapted.ir.nodes) {
      const businessId = mapping.get(node.id), business = businessNodes.get(businessId), origin = adapted.context.origins.get(node.id);
      // This adapter receives only a real loaded Blockly workspace: each
      // generated node carries its active block ID, which the visual adapter
      // uses to create the matching origin (including synthetic node ordinals).
      ids['node:' + node.id] = businessId; ids['text:' + node.id] = business.textRef; bindings[businessId] = origin.blockId;
      node.choices.forEach((choice, index) => {
        const businessChoice = businessChoices.get(business.choiceRefs[index]), blockId = origin.choices[index];
        if (!blockId) throw new Error('PROJECT_PROJECTION_MISSING_ORIGIN');
        ids[`choice:${node.id}:${blockId}`] = businessChoice.id; ids[`choiceText:${node.id}:${blockId}`] = businessChoice.textRef;
        bindings[businessChoice.id] = blockId;
      });
    }
    for (const variable of project.semantics.variables.filter(item => item.dialogueRef === dialogueId)) ids[`variable:${variable.scope}:${variable.symbol}`] = variable.id;
    for (const quest of project.semantics.quests) if (quest.profile === 'legacy-quest-key/v1' && quest.namespaceRef === dialogue.namespaceRef) ids['quest:' + quest.storageKey] = quest.id;
    const originalId = allocate(), next = { ...project,
      preservation: { ...project.preservation, originals: [...project.preservation.originals, { id: originalId, kind: 'project', source: JSON.stringify(projected.ir) }],
        migrations: [...project.preservation.migrations, { version: 1, adapter: 'blockly-authoring/v1', originalRef: originalId, ids }] },
      presentation: { ...project.presentation, workspaces: { ...project.presentation.workspaces, [dialogueId]: Blockly.serialization.workspaces.save(workspace) },
        bindings: { ...project.presentation.bindings, ...bindings } } };
    const loaded = loadNpcProject(serializeNpcProject(next));
    if (!loaded.project || loaded.diagnostics.length) throw new Error('PROJECT_PROJECTION_INVALID_REFERENCES');
    // The ordinary edit boundary must now retain all identities/semantics too.
    const verified = verifiedProjectWorkspace(Blockly, loaded.project, dialogueId);
    result = { project: loaded.project, state: verified, editable: true, diagnostics: [] };
  } catch (error) {
    result = refused([{ severity: 'error', code: error.message.split(':')[0], entityId: dialogueId, property: 'presentation' }]);
  } finally { workspace?.dispose(); }
  return result;
}
