/** @fileoverview Inert central service references retained inside flat authoring drafts. */
import type { NpcProject, ProjectDraft, ProjectObject } from './ProjectTypes.js';
import { ProjectError } from './ProjectSchema.js';
import { isProjectServiceEntry } from './ServiceProject.js';

/** @internal A draft keeps the former node identity; it never invents a second retired-node ID. */
export function projectServiceDraftEntry(draft: ProjectDraft): ProjectObject | null {
  if (!Object.hasOwn(draft.definition, 'serviceReference')) return null;
  const reference = draft.definition.serviceReference;
  if (!reference || typeof reference !== 'object' || Array.isArray(reference)
      || Object.keys(reference).length !== 1 || !Object.hasOwn(reference, 'entry')) throw new ProjectError('SERVICE_DRAFT_REFERENCE', draft.id);
  const entry = (reference as ProjectObject).entry;
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) || !isProjectServiceEntry(entry as ProjectObject)) throw new ProjectError('SERVICE_DRAFT_REFERENCE', draft.id);
  return entry as ProjectObject;
}

/** @internal Selected-dialogue references, whether active nodes or inert drafts; no effects or cache trust. */
export function projectServiceAuthoringNodes(project: NpcProject, dialogueId: string) {
  const nodes = project.semantics.nodes.filter(node => node.dialogueRef === dialogueId && isProjectServiceEntry(node.entry))
    .map(node => ({ id: node.id, dialogueRef: dialogueId, entry: node.entry, blockId: project.presentation.bindings[node.id] }));
  for (const draft of project.semantics.drafts.filter(row => row.dialogueRef === dialogueId)) {
    const entry = projectServiceDraftEntry(draft);
    if (entry) nodes.push({ id: draft.id, dialogueRef: dialogueId, entry, blockId: draft.blockId });
  }
  return nodes;
}
