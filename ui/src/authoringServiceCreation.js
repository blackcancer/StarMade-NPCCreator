/** @fileoverview Recoverable service creation/attachment forms; explicit literal inputs, scopes and result texts. */
import { appendProjectService, attachProjectService } from '../../src/project/ServiceCreation.ts';
import { SERVICE_MODULE_PROFILE, describeServiceModule } from '../../src/project/ServiceModule.ts';
import { serializeNpcProject } from '../../src/project/NpcProject.ts';
import { authoringMessage as message } from './authoringMessages.js';
import { createCreationOptions, eligibleCreationOwner } from './authoringOptions.js';

const fields = Object.freeze({ module: ['id', 'name', 'version', 'service', 'bindings', 'keyScope'],
  attachment: ['name', 'moduleRef', 'dialogueRef', 'ownerNodeRef', 'namespaceRef', 'parameters', 'label', 'text', 'results', 'confirmationLabel', 'enablePersistence'] });
const closed = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const defaults = kind => Object.fromEntries(fields[kind].map(key => [key, key === 'enablePersistence' ? 'false' : '']));

/** Stored form text is inert and versioned separately from the existing NPC/quest creation schema. */
export function serviceCreationDraft(project) {
  const value = project.presentation.navigation.serviceCreation;
  if (value === undefined) return { version: 1, module: defaults('module'), attachment: defaults('attachment') };
  if (!closed(value, ['version', 'module', 'attachment']) || value.version !== 1
      || Object.entries(fields).some(([kind, keys]) => !closed(value[kind], keys) || keys.some(key => typeof value[kind][key] !== 'string')))
    throw new Error('AUTHORING_SERVICE_CREATION_DRAFT');
  return structuredClone(value);
}
/** Closed field edits stage only recoverable metadata, never executable Lua or business entities. */
export function editServiceCreationDraft(project, kind, key, value) {
  if (!Object.hasOwn(fields, kind) || !fields[kind].includes(key) || typeof value !== 'string') throw new Error('AUTHORING_SERVICE_CREATION_FIELD');
  const next = JSON.parse(serializeNpcProject(project)), draft = serviceCreationDraft(next);
  draft[kind][key] = value; next.presentation.navigation.serviceCreation = draft; return next;
}
/** Consume one admitted form only; rejected partial JSON/inputs stay recoverable in the caller's draft. */
export function finishServiceCreation(project, kind, allocate) {
  if (!Object.hasOwn(fields, kind)) throw new Error('AUTHORING_SERVICE_CREATION_KIND');
  const draft = serviceCreationDraft(project), options = draft[kind];
  if (kind === 'attachment' && !['true', 'false'].includes(options.enablePersistence)) throw new Error('AUTHORING_SERVICE_CREATION_CONSENT');
  const created = kind === 'module' ? appendProjectService(project, { ...options, bindings: JSON.parse(options.bindings) })
    : attachProjectService(project, { ...options, parameters: JSON.parse(options.parameters), results: JSON.parse(options.results),
      enablePersistence: options.enablePersistence === 'true' }, allocate);
  draft[kind] = defaults(kind); created.project.presentation.navigation.serviceCreation = draft; return created;
}

/** Render into the existing creation panel, sharing its stale-draft token and host apply boundary. */
export function renderServiceCreation({ projectUI, document, container, current, stage, mounted, refresh, report, appendOptions = createCreationOptions(document) }) {
  for (const step of serviceCreationWork({ projectUI, document, container, current, stage, mounted, refresh, report, appendOptions })) void step;
}

/** Same complete controls, with inert construction steps for detached preparation. */
/**
 * Construct every service field in order, yielding after complete field/group
 * append operations. Only event handlers stage/apply changes; construction
 * retains ordinary draft checks and never writes the project.
 * @param {object} options Same owner/DOM/edit ports as renderServiceCreation, with appendOptions supplied.
 * @returns {Generator<void,void>} Drain synchronously or pace detached construction.
 * @throws {Error} Invalid draft metadata or a failed native DOM operation.
 * @example for (const step of serviceCreationWork(options)) void step;
 */
export function* serviceCreationWork({ projectUI, document, container, current, stage, mounted, refresh, report, appendOptions }) {
  const state = serviceCreationDraft(current().project);
  const node = (tag, text) => { const value = document.createElement(tag); value.textContent = text; return value; };
  const handle = action => async () => { try { mounted(); await action(); } catch (error) { report(error); } };
  for (const [kind, keys] of Object.entries(fields)) {
    const group = node('fieldset', ''); group.append(node('legend', message('serviceCreate_' + kind)), node('p', message('serviceCreationHelp')));
    const project = current().project;
    for (const key of keys) {
      const choices = key === 'service' ? ['recruitment', 'merchant', 'toll', 'delivery', 'reward-claim'].map(id => [id, message('serviceFamily_' + id)])
        : key === 'keyScope' ? ['none', 'instance', 'namespace'].map(id => [id, message('serviceScope_' + id)])
        : key === 'enablePersistence' ? ['false', 'true'].map(id => [id, message('serviceConsent_' + id)])
        : key === 'moduleRef' ? project.semantics.modules.filter(row => row.profile === SERVICE_MODULE_PROFILE).map(row => [row.id, row.name + ' / ' + row.version])
        : key === 'dialogueRef' ? project.semantics.dialogues.map(row => [row.id, row.name + ' / ' + row.npcRef])
        : key === 'namespaceRef' ? project.semantics.namespaces.map(row => [row.id, row.projectId + '/' + row.moduleId])
        : key === 'ownerNodeRef' ? project.semantics.nodes.filter(eligibleCreationOwner)
          .map(row => [row.id, row.dialogueRef + ' / ' + row.id]) : null;
      const json = ['bindings', 'parameters', 'results'].includes(key), label = node('label', message(kind === 'module' || key === 'name' ? 'service_' + key : 'serviceCreation_' + key));
      const input = node(choices ? 'select' : json ? 'textarea' : 'input', '');
      input.dataset.serviceCreationField = kind + '.' + key; input.setAttribute('aria-label', label.textContent);
      if (choices) {
        appendOptions(input, choices, state[kind][key]);
      }
      input.value = state[kind][key];
      input.addEventListener(choices ? 'change' : 'input', handle(() => stage(editServiceCreationDraft(current().project, kind, key, input.value))));
      label.append(input); group.append(label);
      yield;
    }
    if (kind === 'attachment') {
      const preview = node('pre', ''); preview.dataset.serviceCreationContract = ''; group.append(preview);
      const selected = project.semantics.modules.find(row => row.id === state.attachment.moduleRef && row.profile === SERVICE_MODULE_PROFILE);
      if (selected) preview.textContent = JSON.stringify(describeServiceModule(selected), null, 2);
      const selector = group.querySelector('[data-service-creation-field="attachment.moduleRef"]');
      selector.addEventListener('change', handle(() => {
        const selected = current().project.semantics.modules.find(row => row.id === selector.value && row.profile === SERVICE_MODULE_PROFILE);
        preview.textContent = selected ? JSON.stringify(describeServiceModule(selected), null, 2) : '';
      }));
    }
    const create = node('button', message('serviceCreate_' + kind)); create.type = 'button'; create.dataset.serviceCreationSubmit = kind;
    create.addEventListener('click', handle(async () => {
      // Programmatic/keyboard activation has the same focus-preservation
      // boundary as a pointer click before synchronous draft notifications.
      create.focus();
      const retained = serviceCreationDraft(current().project);
      const created = finishServiceCreation(current().project, kind, () => 'business-' + document.defaultView.crypto.randomUUID());
      stage(created.project);
      const submittedStamp = current().stamp;
      let applied = false;
      try { applied = await projectUI.applyBusinessDraft(submittedStamp); }
      finally {
        // The complete candidate stays available for the ordinary Apply route,
        // but a refused/throwing host must not consume recoverable input text.
        // Stage retains its original stamp guard; never overwrite a newer draft.
        if (!applied) {
          mounted();
          if (current().stamp !== submittedStamp) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
          created.project.presentation.navigation.serviceCreation = retained;
          stage(created.project);
        }
      }
      if (applied) refresh();
    })); group.append(create); container.append(group);
    yield;
  }
}
