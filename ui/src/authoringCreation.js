/** @fileoverview Recoverable NPC/quest creation controls over explicit core append commands. */
import { appendProjectNpc, appendProjectQuest } from '../../src/project/ProjectCreation.ts';
import { serializeNpcProject } from '../../src/project/NpcProject.ts';
import { authoringMessage as message } from './authoringMessages.js';
import { renderServiceCreation } from './authoringServiceCreation.js';
import { renderTradeCreation } from './authoringTradeCreation.js';

const fields = Object.freeze({ npc: ['name', 'dialogueName', 'text', 'projectId', 'moduleId'], quest: ['name', 'namespaceRef', 'storageKey', 'npcRef'] });
/** Read bounded editor metadata; unsupported drafts are never silently replaced. */
export function projectCreationDraft(project) {
  const value = project.presentation.navigation.creation;
  if (value === undefined) return { version: 1, npc: Object.fromEntries(fields.npc.map(key => [key, ''])), quest: Object.fromEntries(fields.quest.map(key => [key, ''])) };
  const closed = (row, keys) => row !== null && typeof row === 'object' && !Array.isArray(row)
    && Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row, key));
  if (!closed(value, ['version', 'npc', 'quest']) || value.version !== 1
    || Object.entries(fields).some(([kind, keys]) => !closed(value[kind], keys) || keys.some(key => typeof value[kind][key] !== 'string'))) throw new Error('AUTHORING_CREATION_DRAFT');
  return structuredClone(value);
}

/** Creation input is retained in the same JSON draft as other unapplied work. */
export function editProjectCreationDraft(project, kind, key, value) {
  if (!Object.hasOwn(fields, kind) || !fields[kind].includes(key) || typeof value !== 'string') throw new Error('AUTHORING_CREATION_FIELD');
  const next = JSON.parse(serializeNpcProject(project)), draft = projectCreationDraft(next);
  draft[kind][key] = value; next.presentation.navigation.creation = draft;
  return next;
}

/** Explicit creation consumes only its own metadata; it never activates or selects a deployed NPC. */
export function finishProjectCreation(project, kind, allocate) {
  if (!Object.hasOwn(fields, kind)) throw new Error('AUTHORING_CREATION_KIND');
  const next = JSON.parse(serializeNpcProject(project)), draft = projectCreationDraft(next), options = draft[kind];
  const created = kind === 'npc' ? appendProjectNpc(next, { name: options.name, dialogueName: options.dialogueName, text: options.text,
    scope: { projectId: options.projectId, moduleId: options.moduleId } }, allocate) : appendProjectQuest(next, options, allocate);
  draft[kind] = Object.fromEntries(fields[kind].map(key => [key, ''])); created.project.presentation.navigation.creation = draft;
  return created;
}

/** Render recoverable controls; stale forms refuse rather than rebasing an old request. */
export function createProjectCreationUI({ projectUI, document, report }) {
  const container = document.getElementById('authoringCreation');
  let stamp = '', owner = null;
  const node = (tag, text) => { const value = document.createElement(tag); value.textContent = text; return value; };
  function refresh() {
    const identity = projectUI.controller.project()?.project.id ?? null;
    if (identity === null) { container.replaceChildren(node('p', message('noProject'))); owner = null; stamp = ''; return; }
    let draft;
    try { draft = projectUI.businessDraft(); }
    catch (error) { container.replaceChildren(node('p', message('campaignRepair') + ': ' + error.message)); owner = null; stamp = ''; return; }
    if (owner === identity && (stamp === draft.stamp || container.contains(document.activeElement))) return;
    owner = identity; stamp = draft.stamp; container.replaceChildren();
    let state;
    try { state = projectCreationDraft(draft.project); }
    catch (error) { container.append(node('p', message('campaignRepair') + ': ' + error.message)); return; }
    const marker = node('p', message('creationHelp')); container.append(marker);
    const mounted = () => { if (!container.contains(marker)) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT'); };
    const failure = error => report(error);
    for (const [kind, keys] of Object.entries(fields)) {
      const group = node('fieldset', ''); group.append(node('legend', message('create' + kind)));
      for (const key of keys) {
        const label = node('label', message('creation_' + key));
        const choices = key === 'namespaceRef' ? draft.project.semantics.namespaces.map(row => [row.id, row.projectId + '/' + row.moduleId])
          : key === 'npcRef' ? draft.project.semantics.npcs.map(row => [row.id, row.name]) : null;
        const input = node(choices ? 'select' : 'input', ''); input.dataset.creationField = kind + '.' + key;
        input.setAttribute('aria-label', message('creation_' + key));
        if (choices) {
          const values = [['', '—'], ...choices];
          if (!values.some(([id]) => id === state[kind][key])) values.push([state[kind][key], message('unresolved')]);
          for (const [id, name] of values) { const option = node('option', name + ' [' + id + ']'); option.value = id; input.append(option); }
        } else input.type = 'text';
        input.value = state[kind][key];
        input.addEventListener(choices ? 'change' : 'input', () => {
          try { mounted(); draft = projectUI.stageBusinessEdit(editProjectCreationDraft(draft.project, kind, key, input.value), draft.stamp); }
          catch (error) { failure(error); }
        });
        label.append(input); group.append(label);
      }
      const create = node('button', message('create' + kind)); create.type = 'button'; create.dataset.creationSubmit = kind;
      create.addEventListener('click', async () => {
        try {
          mounted();
          const created = finishProjectCreation(draft.project, kind, () => 'business-' + document.defaultView.crypto.randomUUID());
          draft = projectUI.stageBusinessEdit(created.project, draft.stamp);
          if (await projectUI.applyBusinessDraft(draft.stamp)) {
            // Applying creation uses the existing explicit dialogue selection;
            // navigation to the new NPC remains a deliberate protected action.
            owner = null; stamp = ''; refresh();
          }
        } catch (error) { failure(error); }
      });
      group.append(create); container.append(group);
    }
    try { const options = { projectUI, document, container, current: () => draft, mounted, report: failure,
      stage: next => { draft = projectUI.stageBusinessEdit(next, draft.stamp); },
      refresh: () => { owner = null; stamp = ''; refresh(); } };
      renderServiceCreation(options); renderTradeCreation(options); }
    catch (error) { container.append(node('p', message('campaignRepair') + ': ' + error.message)); }
  }
  return { refresh };
}
