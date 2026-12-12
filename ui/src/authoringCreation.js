/** @fileoverview Recoverable NPC/quest creation controls over explicit core append commands. */
import { appendProjectNpc, appendProjectQuest } from '../../src/project/ProjectCreation.ts';
import { projectReadView, businessReadView } from './projectReadView.js';
import { serializeNpcProject } from '../../src/project/NpcProject.ts';
import { authoringMessage as message } from './authoringMessages.js';
import { serviceCreationWork } from './authoringServiceCreation.js';
import { tradeCreationWork } from './authoringTradeCreation.js';
import { createCreationOptions, eligibleCreationOwner } from './authoringOptions.js';
import { getLocale } from './i18n.js';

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

/** Complete visible inputs of the creation forms when no merchant preview is configured. */
function reusableFormKey({ semantics, presentation }) {
  if (semantics.nodes.length < 1000) return null;
  const { creation, serviceCreation, tradeCreation } = presentation.navigation;
  // A configured preview displays the complete declared NPC graph. Keep it on
  // the existing rebuild path, including any diagnostics supplied by its codec.
  if (semantics.modules.some(module => module.id === tradeCreation?.fields?.moduleRef)) return null;
  return JSON.stringify([getLocale(), { creation, serviceCreation, tradeCreation },
    semantics.npcs.map(({ id, name }) => [id, name]),
    semantics.dialogues.map(({ id, name, npcRef }) => [id, name, npcRef]),
    semantics.namespaces.map(({ id, projectId, moduleId }) => [id, projectId, moduleId]), semantics.modules,
    semantics.nodes.filter(row => row.enabled).map(row => [row.id, row.dialogueRef, eligibleCreationOwner(row)])]);
}

/** Render recoverable controls; stale forms refuse rather than rebasing an old request. */
export function createProjectCreationUI({ projectUI, document, report }) {
  const container = document.getElementById('authoringCreation');
  const Observer = document.defaultView.MutationObserver;
  let stamp = '', owner = null, preparation = 0, mountedForm = null;
  const node = (tag, text) => { const value = document.createElement(tag); value.textContent = text; return value; };
  const reusable = (identity, key) => {
    const mounted = mountedForm;
    if (owner !== identity || key === null || mounted?.key !== key) return false;
    mounted.changed ||= mounted.observer.takeRecords().length !== 0;
    return !mounted.changed && mounted.inputs.every(([input, value]) => input.value === value);
  };
  const retire = () => { mountedForm?.observer.disconnect(); mountedForm = null; };
  let liveForm = null;
  const clear = (...children) => { retire(); liveForm = null; container.replaceChildren(...children); };
  const install = (identity, key, form, target) => {
    retire(); owner = identity; stamp = form.draft.stamp;
    if (target !== container) container.replaceChildren(target);
    liveForm = form;
    if (key === null || !Observer) return;
    const inputs = Array.from(container.querySelectorAll('input, select, textarea'), input => [input, input.value]);
    const mounted = { key, form, inputs, changed: false, observer: new Observer(() => { mounted.changed = true; }) };
    mounted.observer.observe(container, { attributes: true, childList: true, characterData: true, subtree: true });
    mountedForm = mounted;
  };
  const rebind = draft => { mountedForm.form.draft = draft; stamp = draft.stamp; };
  function refresh() {
    preparation++;
    const identity = projectReadView(projectUI.controller)?.project.id ?? null;
    if (identity === null) { clear(node('p', message('noProject'))); owner = null; stamp = ''; return; }
    let draft;
    try { draft = businessReadView(projectUI); }
    catch (error) { clear(node('p', message('campaignRepair') + ': ' + error.message)); owner = null; stamp = ''; return; }
    if (owner === identity && (stamp === draft.stamp || container.contains(document.activeElement))) return;
    const key = reusableFormKey(draft.project);
    if (reusable(identity, key)) { rebind(draft); return; }
    clear();
    const form = { draft };
    for (const step of controls(form, container)) void step;
    install(identity, key, form, container);
  }
  function* controls(form, target) {
    const current = () => form.draft;
    const stage = candidate => { form.draft = projectUI.stageBusinessEdit(candidate, current().stamp); };
    const refreshControls = () => { owner = null; stamp = ''; refresh(); };
    let state;
    try { state = projectCreationDraft(current().project); }
    catch (error) { target.append(node('p', message('campaignRepair') + ': ' + error.message)); return; }
    const marker = node('p', message('creationHelp')); target.append(marker);
    const mounted = () => { if (liveForm !== form || !container.contains(marker)) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT'); };
    const failure = error => report(error);
    const appendOptions = createCreationOptions(document);
    try {
    for (const [kind, keys] of Object.entries(fields)) {
      const group = node('fieldset', ''); group.append(node('legend', message('create' + kind)));
      for (const key of keys) {
        const label = node('label', message('creation_' + key));
        const choices = key === 'namespaceRef' ? current().project.semantics.namespaces.map(row => [row.id, row.projectId + '/' + row.moduleId])
          : key === 'npcRef' ? current().project.semantics.npcs.map(row => [row.id, row.name]) : null;
        const input = node(choices ? 'select' : 'input', ''); input.dataset.creationField = kind + '.' + key;
        input.setAttribute('aria-label', message('creation_' + key));
        if (choices) {
          appendOptions(input, choices, state[kind][key]);
        } else input.type = 'text';
        input.value = state[kind][key];
        input.addEventListener(choices ? 'change' : 'input', () => {
          try { mounted(); stage(editProjectCreationDraft(current().project, kind, key, input.value)); }
          catch (error) { failure(error); }
        });
        label.append(input); group.append(label);
        yield;
      }
      const create = node('button', message('create' + kind)); create.type = 'button'; create.dataset.creationSubmit = kind;
      create.addEventListener('click', async () => {
        try {
          mounted();
          const created = finishProjectCreation(current().project, kind, () => 'business-' + document.defaultView.crypto.randomUUID());
          stage(created.project);
          if (await projectUI.applyBusinessDraft(current().stamp)) {
            // Applying creation uses the existing explicit dialogue selection;
            // navigation to the new NPC remains a deliberate protected action.
            refreshControls();
          }
        } catch (error) { failure(error); }
      });
      group.append(create); target.append(group);
      yield;
    }
    try { const options = { projectUI, document, container: target, current, mounted, report: failure, appendOptions,
      stage, refresh: refreshControls };
      yield* serviceCreationWork(options); yield* tradeCreationWork(options); }
    catch (error) { target.append(node('p', message('campaignRepair') + ': ' + error.message)); }
    } finally { appendOptions.clear(); }
  }
  return { refresh, dispose() { preparation++; liveForm = null; retire(); },
    /**
     * Prepare all definition forms without replacing the current visible owner.
     * The returned commit repeats the complete live business guard; a prepared
     * stamp is never an edit permission. Focused current controls stay intact.
     * @param {{current:()=>boolean,yieldTask:()=>Promise<void>}} pacing Live owner and host task.
     * @returns {Promise<null|(()=>boolean)>} Null when retired; otherwise guarded publication.
     * @throws {Error} Scheduler refusal or a fresh business refusal at commit.
     * @example const commit = await creation.prepare(pacing); if (commit) commit();
     */
    async prepare({ current, yieldTask }) {
      const token = ++preparation, identity = projectReadView(projectUI.controller)?.project.id ?? null;
      const valid = () => token === preparation && current();
      if (!valid()) return null;
      let draft;
      try { draft = identity === null ? null : businessReadView(projectUI); }
      catch { return () => { if (!valid()) return false; refresh(); return true; }; }
      if (draft === null || owner === identity && (stamp === draft.stamp || container.contains(document.activeElement)))
        return () => {
          if (!valid() || (projectReadView(projectUI.controller)?.project.id ?? null) !== identity
              || draft !== null && businessReadView(projectUI).stamp !== draft.stamp) return false;
          if (!valid()) return false;
          refresh(); return true;
        };
      const key = reusableFormKey(draft.project);
      // Reusing a live form is decided again at commit. If the DOM changes
      // meanwhile, rebuild it with the current draft and the same exact guards.
      if (reusable(identity, key)) return () => {
        if (!valid()) return false;
        const actual = businessReadView(projectUI);
        if (!valid() || projectReadView(projectUI.controller)?.project.id !== identity || actual.stamp !== draft.stamp) return false;
        // A newly focused control may hold input that has not emitted its
        // change event yet. Keep the existing focused draft boundary.
        if (container.contains(document.activeElement)) return true;
        if (reusable(identity, key)) rebind(actual); else refresh();
        return true;
      };
      const form = { draft }, target = document.createDocumentFragment(), work = controls(form, target);
      let complete = false;
      try {
        for (;;) {
          if (!valid()) return null;
          const step = work.next();
          if (step.done) { complete = true; break; }
          await yieldTask();
        }
      } finally { if (!complete) work.return(); }
      if (!valid()) return null;
      return () => {
        if (!valid()) return false;
        // Fresh full business/workspace/control guard immediately before DOM
        // publication, never a stamp accepted as edit/write permission.
        const actual = businessReadView(projectUI);
        if (!valid() || projectReadView(projectUI.controller)?.project.id !== identity || actual.stamp !== draft.stamp) return false;
        if (owner === identity && container.contains(document.activeElement)) return true;
        preparation++; form.draft = actual;
        install(identity, key, form, target); return true;
      };
    },
  };
}
