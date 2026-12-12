/** Explicit projection boundary: Blockly edits become business data; original legacy bytes remain recoverable. */
import { compileWorkspace } from './compileWorkspace.js';
import { validateWorkspaceState, loadWorkspaceSilently } from './workspaceImport.js';
import { dialogueFromVisualAuthoring } from '../../src/core/DialogueAuthoringContext.ts';
import { projectFromDialogue, preparedProjectRead, serializeNpcProject, loadNpcProject, loadNpcProjectAsync, projectSemanticSnapshot } from '../../src/project/NpcProject.ts';
import { projectFromOpaqueSource } from '../../src/project/ProjectLuaImport.ts';
import { validatePersistenceScope } from '../../src/db/PersistenceScope.ts';
import { isDialogueRootBlock } from './resultRoutes.js';
import { ProjectError } from '../../src/project/ProjectSchema.ts';
import { resolveProjectServiceEntry } from '../../src/project/ServiceProject.ts';
import { projectServiceAuthoringNodes } from '../../src/project/ServiceDrafts.ts';
import { dialogueEditorContract } from '../../src/core/DialogueEditorContracts.ts';

/** IDs are allocated before Blockly can invent IDs, then saved with the migration. */
function identifiedWorkspace(Blockly, parsed, allocate) {
  const state = structuredClone(parsed);
  const walk = value => {
    if (!value || typeof value !== 'object') return;
    if (!Array.isArray(value) && typeof value.type === 'string' && Blockly.Blocks[value.type]) {
      // Reserved business metadata is joined from the project, never loaded
      // from authored/imported Blockly bytes as a second source of authority.
      delete value.serviceReference;
      if (!value.id) value.id = allocate();
    }
    Object.values(value).forEach(walk);
  };
  walk(state);
  validateWorkspaceState(Blockly, state);
  return state;
}

/**
 * The saved migration is repeatable and reversible to exact original bytes.
 * Unknown/raw semantics retain the complete workspace and a blocking opaque node,
 * never an invented typed effect contract or a partial successful graph.
 */
export function importProjectWorkspace(Blockly, original, name, targets, allocate, previous, selectedDialogueId) {
  const { encoded, ...result } = migrateWorkspace(Blockly, original, name, targets, allocate, previous, selectedDialogueId, true);
  return result;
}

/** The initial migration has already serialized and reloaded a supported
 * workspace. Keep those bytes private to this operation, before any edits. */
export function initialWorkspaceText(Blockly, original, name, targets, allocate, locale) {
  const result = migrateWorkspace(Blockly, original, name, targets, allocate, undefined, undefined, true);
  const { project, supported, diagnostics, encoded } = result;
  if (locale === 'en') return { project: encoded ?? serializeNpcProject(project), supported, diagnostics };
  const localized = { ...project, semantics: { ...project.semantics, dialogueLocale: locale,
    texts: project.semantics.texts.map(text => ({ ...text, values: { [locale]: text.values.en } })) } };
  return { project: serializeNpcProject(localized), supported, diagnostics };
}

/** Edits are not imports: a past source match must never silently undo a user's new content. */
export function captureProjectWorkspace(Blockly, original, name, targets, allocate, previous, selectedDialogueId) {
  const result = captureProjectText(Blockly, original, name, targets, allocate, previous, selectedDialogueId);
  return { ...result, project: loadNpcProject(result.project).project };
}

/** Return the exact checked transport directly to the Worker. Only object
 * consumers need to decode the newly serialized edit into a detached tree. */
export function captureProjectText(Blockly, original, name, targets, allocate, previous, selectedDialogueId) {
  if (!previous) throw new Error('WORKSPACE_PROJECT_REQUIRED');
  const { encoded, ...result } = migrateWorkspace(Blockly, original, name, targets, allocate, previous, selectedDialogueId, false);
  const dialogueId = selectedDialogueId ?? previous.semantics.dialogues[0].id;
  const previousEdits = previous.preservation.migrations.filter(item => item.adapter === 'blockly-authoring/v1' && item.ids.dialogue === dialogueId);
  const latest = result.project.preservation.migrations.at(-1);
  const discarded = new Set(previousEdits.map(item => item.originalRef));
  const migrations = result.project.preservation.migrations.filter(item => !discarded.has(item.originalRef))
    .map(item => item === latest ? { ...item, adapter: 'blockly-authoring/v1' } : item);
  // Explicit imported originals remain immutable. Only superseded autosave edit receipts
  // are removed; any receipt still owning an opaque unit remains recoverable.
  // Repairing an opaque node or draft can leave its retained unit unowned.
  // That unit still needs its exact source for recovery; only sources with no
  // remaining migration or opaque unit may be pruned as superseded autosaves.
  const opaque = result.project.preservation.opaque;
  const retained = new Set([...migrations.map(item => item.originalRef), ...opaque.map(item => item.originalRef)]);
  const originals = result.project.preservation.originals.filter(item => !discarded.has(item.id) || retained.has(item.id));
  const project = serializeNpcProject({ ...result.project, preservation: { ...result.project.preservation, originals, opaque, migrations } });
  return { ...result, project };
}

/** A presentation cache is reusable only when its actual semantic projection still matches. */
function verificationInputs(project, selectedDialogueId) {
  const dialogue = project.semantics.dialogues.find(item => item.id === selectedDialogueId);
  if (!dialogue) throw new Error('WORKSPACE_UNKNOWN_DIALOGUE');
  const source = project.presentation.workspaces[selectedDialogueId];
  if (!source) throw new Error('WORKSPACE_PROJECT_PROJECTION_UNAVAILABLE');
  // New receipt IDs exist only in staging. Any new business identity or changed
  // field/profile/connection/draft fails the actual semantic comparison below.
  const used = new Set([project.project.id, ...Object.values(project.semantics).filter(Array.isArray).flat().map(item => item.id),
    ...project.preservation.originals.map(item => item.id), ...project.preservation.opaque.map(item => item.id),
    ...project.preservation.migrations.flatMap(item => Object.values(item.ids)), ...project.semantics.quests.flatMap(item => item.stages.map(stage => stage.id))]);
  let next = 0;
  const allocate = () => {
    let id;
    do { id = 'projection-verification-' + ++next; } while (used.has(id));
    used.add(id); return id;
  };
  return { dialogue, source, allocate };
}

function finishWorkspaceVerification(Blockly, project, selectedDialogueId, candidate, source, allocate) {
  if (!candidate.supported || projectSemanticSnapshot(candidate.project) !== projectSemanticSnapshot(project)) {
    throw new Error('WORKSPACE_STALE_PRESENTATION: The project remains unchanged; this cache cannot become the business document.');
  }
  // A matching graph alone does not prove the presentation's business/block
  // addresses. Recompute those addresses through the same checked migration.
  const owners = new Set(project.semantics.nodes.filter(node => node.dialogueRef === selectedDialogueId).map(node => node.id));
  const bound = [...owners, ...project.semantics.choices.filter(choice => owners.has(choice.ownerNodeRef)).map(choice => choice.id),
    ...project.semantics.drafts.filter(draft => draft.dialogueRef === selectedDialogueId).map(draft => draft.id)];
  if (bound.some(id => candidate.project.presentation.bindings[id] !== project.presentation.bindings[id])) {
    throw new Error('WORKSPACE_STALE_PRESENTATION: Unverified business/block addresses cannot enable editing.');
  }
  return identifiedWorkspace(Blockly, source, allocate);
}

/** A presentation cache is reusable only after complete recapture and binding comparison. */
export function verifiedProjectWorkspace(Blockly, project, selectedDialogueId) {
  const { dialogue, source, allocate } = verificationInputs(project, selectedDialogueId);
  const candidate = captureProjectWorkspace(Blockly, JSON.stringify(source), dialogue.name, project.semantics.targets,
    allocate, project, selectedDialogueId);
  return finishWorkspaceVerification(Blockly, project, selectedDialogueId, candidate, source, allocate);
}

/**
 * Verify one private admitted snapshot using the ordinary complete capture port.
 * Worker success is not authority: host admission, all semantics and business/
 * block addresses are compared afresh before identifying the actual source view.
 * @internal The caller owns snapshot immutability and every scheduling guard.
 */
export async function verifiedProjectWorkspaceAsync(Blockly, project, selectedDialogueId, compute, yieldTask) {
  const { dialogue, source, allocate } = verificationInputs(project, selectedDialogueId);
  const raw = preparedProjectRead(project)?.canonical ?? serializeNpcProject(project);
  const result = await compute(Object.freeze({ project: raw, workspace: JSON.stringify(source),
    name: dialogue.name, dialogueId: selectedDialogueId }));
  await yieldTask();
  if (result === null) throw new Error('PROJECT_EDITOR_STALE_OPERATION');
  if (!result || typeof result !== 'object') throw new Error('INVALID_PROJECTION_CAPTURE');
  if (typeof result.error === 'string') throw new Error(result.error);
  if (typeof result.project !== 'string' || typeof result.supported !== 'boolean' || !Array.isArray(result.diagnostics))
    throw new Error('INVALID_PROJECTION_CAPTURE');
  const loaded = await loadNpcProjectAsync(result.project, yieldTask);
  if (!loaded.project || loaded.diagnostics.length) throw new Error('INVALID_PROJECTION_CAPTURE');
  return finishWorkspaceVerification(Blockly, project, selectedDialogueId, { project: loaded.project, supported: result.supported }, source, allocate);
}

/**
 * Recover inert service authoring from a retained receipt only after a full
 * semantic/binding recapture proof. This neither activates drafts nor revives
 * old action literals after an explicit pin/input change.
 * @internal
 */
export function retainedServiceDraftWorkspace(Blockly, project, dialogueId) {
  if (!project.semantics.drafts.some(draft => draft.dialogueRef === dialogueId
      && Object.hasOwn(draft.definition, 'serviceReference'))) return null;
  const receipt = project.preservation.migrations.filter(row => ['legacy-workspace/v1', 'blockly-authoring/v1'].includes(row.adapter)
    && row.ids.dialogue === dialogueId).at(-1);
  const original = project.preservation.originals.find(row => row.id === receipt?.originalRef && row.kind === 'workspace');
  if (!original) throw new ProjectError('SERVICE_DRAFT_RECOVERY_UNAVAILABLE', dialogueId);
  const staging = { ...project, presentation: { ...project.presentation,
    workspaces: { ...project.presentation.workspaces, [dialogueId]: JSON.parse(original.source) } } };
  return verifiedProjectWorkspace(Blockly, staging, dialogueId);
}

/** A service/block and its stable visual migration must have exactly one owner. */
function verifyServiceBlocks(project, serviceNodes, workspace, migration) {
  const blocks = new Set();
  for (const node of serviceNodes) {
    if (typeof node.blockId !== 'string' || !node.blockId || blocks.has(node.blockId)
        || project.presentation.bindings[node.id] !== node.blockId) throw new ProjectError('SERVICE_AUTHORING_BINDING', node.id);
    blocks.add(node.blockId);
    const block = workspace.getBlockById(node.blockId);
    if (!block) throw new ProjectError('SERVICE_AUTHORING_UNREPRESENTED', node.id);
    const keys = Object.entries(migration?.ids ?? {}).filter(([key, id]) => key.startsWith('node:block:' + block.id + '/') && id === node.id);
    if (keys.length !== 1) throw new ProjectError('SERVICE_AUTHORING_IDENTITY', node.id);
    const kind = resolveProjectServiceEntry(project, node).action.kind;
    const contract = dialogueEditorContract(block.type);
    if (!contract?.variants.some(variant => variant.stages.some(stage => stage.contracts.some(reference =>
      reference.family === 'action' && reference.kind === kind)))) throw new ProjectError('SERVICE_AUTHORING_OVERRIDE', node.id);
  }
}

function migrateWorkspace(Blockly, original, name, targets, allocate, previous, selectedDialogueId, repeat) {
  // Receipt allocation is caller-owned too: it cannot change service authority
  // or unrelated dialogues while an inert graph is being staged.
  previous = previous && structuredClone(previous);
  if (previous && previous.semantics.dialogues.length !== 1 && !selectedDialogueId) throw new Error('WORKSPACE_DIALOGUE_SELECTION_REQUIRED: Use an explicitly selected project dialogue; no multi-NPC document is replaced implicitly.');
  const oldDialogue = previous?.semantics.dialogues.find(dialogue => dialogue.id === selectedDialogueId) ?? previous?.semantics.dialogues[0];
  if (previous && (!oldDialogue || selectedDialogueId && selectedDialogueId !== oldDialogue.id)) throw new Error('WORKSPACE_UNKNOWN_DIALOGUE');
  const nameOf = previous?.project.name ?? name;
  const serviceNodes = previous ? projectServiceAuthoringNodes(previous, oldDialogue.id) : [];
  const oldMigration = previous?.preservation.migrations.filter(item => ['legacy-workspace/v1', 'blockly-authoring/v1'].includes(item.adapter) && item.ids.dialogue === oldDialogue.id).at(-1);
  const previousOriginal = previous?.preservation.originals.find(item => item.kind === 'workspace' && item.source === original);
  if (repeat && previousOriginal && previous.preservation.migrations.some(item => item.originalRef === previousOriginal.id && item.adapter === 'legacy-workspace/v1' && item.ids.dialogue === oldDialogue.id)) {
    const loaded = loadNpcProject(serializeNpcProject(previous));
    return { project: loaded.project, supported: !previous.semantics.nodes.some(node => node.enabled && node.kind === 'opaque'), diagnostics: loaded.diagnostics };
  }
  let state, workspace, compiled, result, scope;
  try {
    state = identifiedWorkspace(Blockly, JSON.parse(original), allocate);
    workspace = new Blockly.Workspace();
    loadWorkspaceSilently(Blockly, state, workspace);
    verifyServiceBlocks(previous, serviceNodes, workspace, oldMigration);
    const root = workspace.getTopBlocks(false).find(block => isDialogueRootBlock(block) && block.isEnabled());
    if (root) {
      const declaredScope = previous && oldDialogue.namespaceRef === null ? undefined
        : validatePersistenceScope({ projectId: root.getFieldValue('PROJECT_ID'), moduleId: root.getFieldValue('MODULE_ID') });
      const oldNamespace = previous?.semantics.namespaces.find(namespace => namespace.id === oldDialogue.namespaceRef);
      if (oldNamespace && (oldNamespace.projectId !== declaredScope.projectId || oldNamespace.moduleId !== declaredScope.moduleId)) throw new Error('WORKSPACE_PERSISTENCE_SCOPE_CHANGED: Remap progression explicitly before importing another namespace.');
      // Preserve an explicitly validated scope even when a later action cannot
      // compile. Never adopt a changed old scope on an error-preservation path.
      scope = declaredScope;
    }
    const roots = workspace.getTopBlocks(false).filter(isDialogueRootBlock);
    if (!root && roots.length === 1 && !roots[0].isEnabled() && serviceNodes.length) {
      return dormantServiceDialogue(previous, oldDialogue, original, workspace,
        { nodes: [], visitedBlocks: new Set() }, oldMigration, serviceNodes, allocate, Blockly);
    }
    compiled = compileWorkspace(workspace, name, previous ? { project: previous, dialogueId: oldDialogue.id } : undefined);
    // The L07 adapter intentionally refuses editor-only disabled/comment data.
    // L08 retains drafts separately before projecting only the runtime-active
    // graph; it never relabels an active unsupported hook as a typed effect.
    const enabledNodes = compiled.state.nodes.filter(node => !node.disabled
      && (!node.blockId || workspace.getBlockById(node.blockId).isEnabled() && !workspace.getBlockById(node.blockId).getInheritedDisabled()));
    const enabledIds = new Set(enabledNodes.map(node => node.varName));
    // Composite actions can own more than one synthetic node. A menu choice
    // to any disabled stage is inert too; fixed action-result routes are not
    // dropped and still must satisfy the ordinary complete-outcome compiler.
    const activeNodes = enabledNodes.map(node => ({ ...node, comment: null,
      choices: node.choices.filter(choice => !choice.disabled && enabledIds.has(choice.targetVarName)) }));
    const usedHooks = new Set(activeNodes.map(node => node.hook).filter(Boolean));
    const activeState = { ...compiled.state, nodes: activeNodes,
      hooks: new Map([...compiled.state.hooks].filter(([key]) => usedHooks.has(key)).map(([key, hook]) => [key, { ...hook, comment: null }])) };
    const adapted = dialogueFromVisualAuthoring(activeState, name, scope);
    if (!adapted.ir) {
      if (serviceNodes.length) throw Object.assign(new ProjectError('SERVICE_AUTHORING_UNREPRESENTED', oldDialogue.id), { diagnostics: adapted.diagnostics });
      const project = mergePrevious(previous, oldDialogue, opaqueWorkspace(original, name, targets, allocate, state, 'WORKSPACE_UNSUPPORTED_SEMANTICS', scope, oldDialogue?.namespaceRef));
      return { project, supported: false, diagnostics: adapted.diagnostics };
    }
    // A missing business scope was passed as undefined above. The shared
    // adapter already refuses every persistent feature in that case.
    const oldNpc = previous?.semantics.npcs.find(npc => npc.id === oldDialogue?.npcRef);
    const choiceKeys = Object.fromEntries([...adapted.context.origins].map(([id, origin]) => [id, origin.choices.map((blockId, i) => blockId ?? 'ordinal-' + i)]));
    const identity = oldDialogue && oldNpc ? { projectId: previous.project.id, npcId: oldNpc.id, dialogueId: oldDialogue.id,
      namespaceId: oldDialogue.namespaceRef, ids: oldMigration?.ids ?? {}, choiceKeys }
      : { projectId: allocate(), npcId: allocate(), dialogueId: allocate(), namespaceId: allocate(),
        ids: {}, choiceKeys };
    // Even the first migration uses choice-block identities, not mutable choice order.
    const centralContext = previous?.semantics.quests.some(quest => quest.profile === 'structured-quest/v1')
      || serviceNodes.length > 0;
    const draft = projectFromDialogue(adapted.ir, targets, allocate, identity, centralContext ? previous : undefined);
    const dialogue = draft.semantics.dialogues.find(item => item.id === identity.dialogueId), ids = draft.preservation.migrations.at(-1).ids, bindings = {};
    for (const [oldId, origin] of adapted.context.origins) {
      const businessId = ids['node:' + oldId]; bindings[businessId] = origin.blockId;
      origin.choices.forEach((blockId, index) => {
        const key = identity.choiceKeys[oldId][index];
        if (blockId) bindings[ids[`choice:${oldId}:${key}`]] = blockId;
      });
    }
    const drafts = workspaceDrafts(Blockly, workspace, { ...compiled.state, nodes: activeNodes }, dialogue.id, ids, allocate, serviceNodes);
    for (const draft of drafts) bindings[draft.id] = draft.blockId;
    const originalId = allocate();
    const receipt = { originals: [{ id: originalId, kind: 'workspace', source: original }], opaque: [],
      migrations: [{ version: 1, adapter: 'legacy-workspace/v1', originalRef: originalId, ids }] };
    const project = centralContext ? { ...draft, semantics: { ...draft.semantics,
      drafts: [...draft.semantics.drafts, ...drafts] },
      // Replace only the just-created internal IR receipt by the exact authored
      // workspace. Earlier recovery sources remain immutable.
      preservation: { ...draft.preservation, originals: [...draft.preservation.originals.slice(0, -1), ...receipt.originals],
        migrations: [...draft.preservation.migrations.slice(0, -1), ...receipt.migrations] },
      presentation: { ...draft.presentation, workspaces: { ...draft.presentation.workspaces, [dialogue.id]: Blockly.serialization.workspaces.save(workspace) },
        bindings: { ...draft.presentation.bindings, ...bindings } },
    } : mergePrevious(previous, oldDialogue, { ...draft, project: { ...draft.project, name: nameOf },
      semantics: { ...draft.semantics, namespaces: identity.namespaceId ? [{ id: identity.namespaceId, ...scope }] : [],
        drafts,
        quests: draft.semantics.quests.map(quest => ({ ...quest, namespaceRef: identity.namespaceId })),
        dialogues: draft.semantics.dialogues.map(dialogue => ({ ...dialogue, namespaceRef: identity.namespaceId })) },
      preservation: receipt,
      presentation: { ...draft.presentation, workspaces: { [dialogue.id]: Blockly.serialization.workspaces.save(workspace) }, bindings } });
    const encoded = serializeNpcProject(project);
    const loaded = loadNpcProject(encoded);
    if (loaded.diagnostics.length) throw new Error('WORKSPACE_PROJECT_MIGRATION_FAILED: ' + JSON.stringify(loaded.diagnostics));
    result = { project: loaded.project, encoded, supported: true, diagnostics: [] };
  } catch (error) {
    const code = typeof error.message === 'string' ? error.message.split(':')[0] : 'WORKSPACE_INVALID_LEGACY';
    // A versioned service cannot be detached by an edit to its projected action.
    // Propagate the refusal so the caller retains the existing business document.
    if (code.startsWith('SERVICE_')) throw error;
    if (serviceNodes.length) throw new ProjectError('SERVICE_AUTHORING_UNREPRESENTED', code);
    result = { project: mergePrevious(previous, oldDialogue, opaqueWorkspace(original, name, targets, allocate, state, code, scope, oldDialogue?.namespaceRef)), supported: false,
      diagnostics: [{ severity: 'error', code, entityId: null, property: 'original' }] };
  } finally { workspace?.dispose(); }
  return result;
}

/** A selected-dialogue import cannot delete unrelated NPCs, catalogues, scenarios or preserved originals. */
function mergePrevious(previous, oldDialogue, incoming) {
  if (!previous) return incoming;
  const beforeRoot = previous.semantics.nodes.find(item => item.id === oldDialogue.rootNodeRef);
  const incomingRoot = incoming.semantics.nodes[0];
  if (beforeRoot?.kind === 'opaque' && beforeRoot.opaqueRef !== null && incomingRoot?.kind === 'opaque') {
    // An opaque edit changes content, not the identity of its retained business
    // node. Exact earlier imported sources remain available as originals.
    incoming = { ...incoming, semantics: { ...incoming.semantics,
      dialogues: incoming.semantics.dialogues.map(item => ({ ...item, rootNodeRef: beforeRoot.id })),
      nodes: incoming.semantics.nodes.map(item => ({ ...item, id: beforeRoot.id, opaqueRef: beforeRoot.opaqueRef })) },
    preservation: { ...incoming.preservation,
      opaque: incoming.preservation.opaque.map(item => ({ ...item, id: beforeRoot.opaqueRef, ownerRef: beforeRoot.id })),
      migrations: incoming.preservation.migrations.map(item => ({ ...item, ids: { ...item.ids, node: beforeRoot.id, opaque: beforeRoot.opaqueRef } })) } };
  }
  const newDialogue = incoming.semantics.dialogues[0], oldNodeIds = new Set(previous.semantics.nodes.filter(node => node.dialogueRef === oldDialogue.id).map(node => node.id));
  const oldChoiceIds = new Set(previous.semantics.choices.filter(choice => oldNodeIds.has(choice.ownerNodeRef)).map(choice => choice.id));
  const removed = new Set([...oldNodeIds, ...oldChoiceIds, ...previous.semantics.drafts.filter(item => item.dialogueRef === oldDialogue.id).map(item => item.id)]);
  const merge = (before, after) => {
    const replacements = new Set(after.map(item => item.id));
    return [...before.filter(item => !replacements.has(item.id)), ...after];
  };
  // Invocation-owned indexes retain Array.find's first declaration semantics.
  const oldVariables = new Map([...previous.semantics.variables].reverse().map(item => [item.id, item]));
  const oldTexts = new Map([...previous.semantics.texts].reverse().map(item => [item.id, item]));
  const nodes = incoming.semantics.nodes.map(node => ({ ...node, dialogueRef: oldDialogue.id }));
  const namespaceRef = newDialogue.namespaceRef ?? oldDialogue.namespaceRef;
  const result = { ...previous, semantics: { ...previous.semantics,
    namespaces: merge(previous.semantics.namespaces, incoming.semantics.namespaces),
    dialogues: previous.semantics.dialogues.map(dialogue => dialogue.id === oldDialogue.id
      ? { ...newDialogue, id: oldDialogue.id, npcRef: oldDialogue.npcRef, namespaceRef } : dialogue),
    nodes: [...previous.semantics.nodes.filter(node => node.dialogueRef !== oldDialogue.id), ...nodes],
    choices: [...previous.semantics.choices.filter(choice => !oldNodeIds.has(choice.ownerNodeRef)), ...incoming.semantics.choices],
    variables: [...previous.semantics.variables.filter(variable => variable.dialogueRef !== oldDialogue.id),
      ...incoming.semantics.variables.map(variable => ({ ...variable, dialogueRef: oldDialogue.id,
        name: oldVariables.get(variable.id)?.name ?? variable.name }))],
    drafts: [...previous.semantics.drafts.filter(item => item.dialogueRef !== oldDialogue.id),
      ...incoming.semantics.drafts.map(item => ({ ...item, dialogueRef: oldDialogue.id }))],
    texts: merge(previous.semantics.texts, incoming.semantics.texts.map(text => {
      const old = oldTexts.get(text.id);
      return { ...text, ...(old ? { key: old.key, placeholders: old.placeholders } : {}),
        values: { ...old?.values, [previous.semantics.dialogueLocale]: text.values.en } };
    })),
    // Existing versioned definitions are never silently downgraded to legacy-key metadata.
    quests: merge(incoming.semantics.quests, previous.semantics.quests),
  }, preservation: { originals: [...previous.preservation.originals, ...incoming.preservation.originals],
    opaque: merge(previous.preservation.opaque.map(unit => removed.has(unit.ownerRef) ? { ...unit, ownerRef: null } : unit), incoming.preservation.opaque),
    migrations: [...previous.preservation.migrations, ...incoming.preservation.migrations.map(migration => ({ ...migration,
      ids: { ...previous.preservation.migrations.filter(item => item.ids.dialogue === oldDialogue.id).at(-1)?.ids,
        ...migration.ids, npc: oldDialogue.npcRef, dialogue: oldDialogue.id } }))] },
  presentation: { ...previous.presentation,
    workspaces: { ...previous.presentation.workspaces, [oldDialogue.id]: incoming.presentation.workspaces[newDialogue.id] },
    bindings: { ...Object.fromEntries(Object.entries(previous.presentation.bindings).filter(([id]) => !removed.has(id))), ...incoming.presentation.bindings },
  } };
  if (result.presentation.workspaces[oldDialogue.id] === undefined) delete result.presentation.workspaces[oldDialogue.id];
  return result;
}

/** Flat descriptors avoid quadratic subtree serialization and contain no editor coordinates. */
function workspaceDrafts(Blockly, workspace, state, dialogueRef, ids, allocate, serviceNodes) {
  const activeChoices = new Set(state.nodes.filter(node => !node.disabled).flatMap(node => node.choices.filter(choice => !choice.disabled).map(choice => choice.blockId)));
  return workspace.getAllBlocks(false).filter(block => !block.isEnabled() || block.getInheritedDisabled()
    || !state.visitedBlocks.has(block) && !activeChoices.has(block.id)
      && !(block.type === 'npc_var_ref' && state.visitedBlocks.has(block.getParent()))
      && !['npc_lua_var', 'npc_sqlite_table'].includes(block.type))
    .map(block => {
      const service = serviceNodes.find(node => node.blockId === block.id);
      const key = 'draft:' + block.id, id = service ? service.id : ids[key] ?? allocate();
      ids[key] = id;
      const definition = Blockly.serialization.blocks.save(block, { addCoordinates: false, addInputBlocks: false, addNextBlocks: false });
      for (const field of ['id', 'collapsed', 'icons']) delete definition[field];
      definition.parent = block.getParent()?.id ?? null;
      definition.next = block.getNextBlock()?.id ?? null;
      definition.inheritedDisabled = Boolean(block.getInheritedDisabled());
      definition.connections = Object.fromEntries(block.inputList.filter(input => input.connection)
        .map(input => [input.name, input.connection.targetBlock()?.id ?? null]));
      if (service) definition.serviceReference = { entry: structuredClone(service.entry) };
      return { id, dialogueRef, profile: 'blockly-draft/v1', blockId: block.id, definition };
    });
}

/** A disabled root is authoring data, never an invented executable no-op root. */
function dormantServiceDialogue(previous, dialogue, original, workspace, state, oldMigration, serviceNodes, allocate, Blockly) {
  const ids = { ...oldMigration?.ids, npc: dialogue.npcRef, dialogue: dialogue.id };
  const drafts = workspaceDrafts(Blockly, workspace, state, dialogue.id, ids, allocate, serviceNodes);
  const removed = new Set([...previous.semantics.nodes.filter(row => row.dialogueRef === dialogue.id).map(row => row.id),
    ...previous.semantics.drafts.filter(row => row.dialogueRef === dialogue.id).map(row => row.id)]);
  for (const choice of previous.semantics.choices) if (removed.has(choice.ownerNodeRef)) removed.add(choice.id);
  const originalId = allocate();
  const project = { ...previous, semantics: { ...previous.semantics,
    dialogues: previous.semantics.dialogues.map(row => row.id === dialogue.id ? { ...row, rootNodeRef: null } : row),
    nodes: previous.semantics.nodes.filter(row => row.dialogueRef !== dialogue.id),
    choices: previous.semantics.choices.filter(row => !removed.has(row.ownerNodeRef)),
    drafts: [...previous.semantics.drafts.filter(row => row.dialogueRef !== dialogue.id), ...drafts] },
    preservation: { ...previous.preservation,
      originals: [...previous.preservation.originals, { id: originalId, kind: 'workspace', source: original }],
      opaque: previous.preservation.opaque.map(row => removed.has(row.ownerRef) ? { ...row, ownerRef: null } : row),
      migrations: [...previous.preservation.migrations, { version: 1, adapter: 'legacy-workspace/v1', originalRef: originalId, ids }] },
    presentation: { ...previous.presentation,
      bindings: { ...Object.fromEntries(Object.entries(previous.presentation.bindings).filter(([id]) => !removed.has(id))),
        ...Object.fromEntries(drafts.map(row => [row.id, row.blockId])) },
      workspaces: { ...previous.presentation.workspaces, [dialogue.id]: Blockly.serialization.workspaces.save(workspace) } } };
  const loaded = loadNpcProject(serializeNpcProject(project));
  if (loaded.diagnostics.length) throw new ProjectError('SERVICE_DRAFT_INVALID', loaded.diagnostics[0].property);
  return { project: loaded.project, supported: true, diagnostics: [] };
}

function opaqueWorkspace(original, name, targets, allocate, state, code, scope, namespaceRef) {
  const project = projectFromOpaqueSource(original, 'workspace', name, targets, allocate, code), dialogue = project.semantics.dialogues[0];
  const namespaceId = scope ? namespaceRef ?? allocate() : null;
  return { ...project, semantics: { ...project.semantics,
    namespaces: namespaceId ? [{ id: namespaceId, ...scope }] : [],
    dialogues: [{ ...dialogue, namespaceRef: namespaceId }] },
    presentation: { ...project.presentation, workspaces: state ? { [dialogue.id]: state } : {} },
    preservation: { ...project.preservation, migrations: project.preservation.migrations.map(migration => ({ ...migration, adapter: 'legacy-workspace/v1' })) } };
}

/** Exact original export is distinct from a derived workspace or runnable Lua. */
export function originalProjectWorkspace(project) {
  const migration = project.preservation.migrations.find(item => item.adapter === 'legacy-workspace/v1');
  const original = project.preservation.originals.find(item => item.id === migration?.originalRef && item.kind === 'workspace');
  if (!original) throw new Error('PROJECT_NO_LEGACY_WORKSPACE');
  return original.source;
}
