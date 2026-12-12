/** Structured merchant composition shares the existing stamped business draft, Apply and history. */
import { attachProjectTradeOffer, describeProjectTradeOffer } from '../../src/project/TradeOffer.ts';
import { SERVICE_MODULE_PROFILE, describeServiceModule } from '../../src/project/ServiceModule.ts';
import { serializeNpcProject } from '../../src/project/NpcProject.ts';
import { authoringMessage as message } from './authoringMessages.js';
import { createCreationOptions, eligibleCreationOwner } from './authoringOptions.js';

const fields = ['name', 'moduleRef', 'dialogueRef', 'ownerNodeRef', 'namespaceRef', 'parameters', 'label', 'text', 'enablePersistence',
  'successText', 'purchaseRefusalText', 'condition', 'conditionText', 'stockMode', 'stockCount', 'refusalLabel', 'refusalNodeRef'];
const defaults = () => Object.fromEntries(fields.map(key => [key, key === 'enablePersistence' ? 'false' : key === 'condition' ? 'null' : key === 'stockMode' ? 'existing' : '']));

/** Versioned inert form strings survive cancellation, invalid JSON and refused Apply. */
export function tradeCreationDraft(project) {
  const value = project.presentation.navigation.tradeCreation;
  if (value === undefined) return { version: 1, fields: defaults() };
  const closed = (row, keys) => row !== null && typeof row === 'object' && !Array.isArray(row)
    && Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row, key));
  if (!closed(value, ['version', 'fields']) || value.version !== 1 || !closed(value.fields, fields)
      || fields.some(key => typeof value.fields[key] !== 'string')) throw new Error('AUTHORING_TRADE_CREATION_DRAFT');
  return structuredClone(value);
}
export function editTradeCreationDraft(project, key, value) {
  if (!fields.includes(key) || typeof value !== 'string') throw new Error('AUTHORING_TRADE_CREATION_FIELD');
  const next = JSON.parse(serializeNpcProject(project)), draft = tradeCreationDraft(next);
  draft.fields[key] = value; next.presentation.navigation.tradeCreation = draft; return next;
}
function serviceOptions(options) {
  if (!['true', 'false'].includes(options.enablePersistence)) throw new Error('AUTHORING_TRADE_CREATION_CONSENT');
  return { name: options.name, moduleRef: options.moduleRef, dialogueRef: options.dialogueRef, ownerNodeRef: options.ownerNodeRef,
    namespaceRef: options.namespaceRef, parameters: JSON.parse(options.parameters), label: options.label, text: options.text,
    results: { 0: options.successText, 1: options.purchaseRefusalText }, confirmationLabel: '', enablePersistence: options.enablePersistence === 'true' };
}
function tradeOptions(options) {
  if (!['existing', 'initialize-if-missing'].includes(options.stockMode)
      || options.stockMode === 'initialize-if-missing' && !/^(0|[1-9][0-9]*)$/.test(options.stockCount)) throw new Error('AUTHORING_TRADE_CREATION_STOCK');
  if (options.refusalNodeRef === '' && options.refusalLabel !== '') throw new Error('AUTHORING_TRADE_CREATION_REFUSAL');
  return { service: serviceOptions(options), condition: JSON.parse(options.condition),
    stock: options.stockMode === 'existing' ? { mode: 'existing' } : { mode: 'initialize-if-missing', count: Number(options.stockCount) },
    refusal: { conditionText: options.conditionText, choice: options.refusalNodeRef === '' ? null : { label: options.refusalLabel, nodeRef: options.refusalNodeRef } } };
}
export function finishTradeCreation(project, allocate) {
  const created = attachProjectTradeOffer(project, tradeOptions(tradeCreationDraft(project).fields), allocate);
  created.project.presentation.navigation.tradeCreation = { version: 1, fields: defaults() }; return created;
}

/** Rebuild never discards input or invents bindings; preview terms are explicitly not receipts. */
export function renderTradeCreation({ projectUI, document, container, current, stage, mounted, refresh, report, appendOptions = createCreationOptions(document) }) {
  for (const step of tradeCreationWork({ projectUI, document, container, current, stage, mounted, refresh, report, appendOptions })) void step;
}

/** Yield only between inert control constructions; public rendering stays synchronous. */
/**
 * Construct every trade field in order without executing its edit handlers.
 * Caller-owned pacing may drain a detached target; mounted/stamp guards remain
 * mandatory when the actual controls later request changes.
 * @param {object} options Same owner/DOM/edit ports as renderTradeCreation, with appendOptions supplied.
 * @returns {Generator<void,void>} One step after each complete field append.
 * @throws {Error} Invalid draft metadata or a failed native DOM operation.
 * @example for (const step of tradeCreationWork(options)) void step;
 */
export function* tradeCreationWork({ projectUI, document, container, current, stage, mounted, refresh, report, appendOptions }) {
  const state = tradeCreationDraft(current().project).fields, project = current().project;
  const node = (tag, text) => { const value = document.createElement(tag); value.textContent = text; return value; };
  const handle = action => async () => { try { mounted(); await action(); } catch (error) { report(error); } };
  const group = node('fieldset', ''); group.dataset.tradeCreation = ''; group.append(node('legend', message('tradeCreate')), node('p', message('tradeHelp')));
  const preview = node('pre', ''); preview.dataset.tradePreview = '';
  const updatePreview = () => {
    try {
      const project = current().project, options = tradeCreationDraft(project).fields;
      const module = project.semantics.modules.find(row => row.id === options.moduleRef);
      if (!module) { preview.textContent = ''; return; }
      const service = serviceOptions(options);
      const dialogue = project.semantics.dialogues.find(row => row.id === service.dialogueRef);
      if (!dialogue) { preview.textContent = ''; return; }
      let previewId = 'preview-only', sequence = 0;
      while (project.semantics.moduleInstances.some(row => row.id === previewId)) previewId = 'preview-only-' + ++sequence;
      const instance = { id: previewId, name: service.name, moduleRef: module.id, version: module.version,
        npcRef: dialogue.npcRef, namespaceRef: service.namespaceRef, parameters: service.parameters };
      // Preserve existing instances so their graph references remain resolvable.
      const terms = describeProjectTradeOffer({ ...project, semantics: { ...project.semantics, moduleInstances: [...project.semantics.moduleInstances, instance] } }, instance.id);
      const configured = tradeOptions(options);
      preview.textContent = JSON.stringify({ ...terms, condition: configured.condition, stockPreparation: configured.stock,
        refusal: configured.refusal, purchaseResults: configured.service.results }, null, 2);
    } catch (error) { preview.textContent = error.message; }
  };
  for (const key of fields) {
    const choices = key === 'stockMode' ? [['existing', message('trade_existing')], ['initialize-if-missing', message('trade_initialize')]]
      : key === 'enablePersistence' ? ['false', 'true'].map(id => [id, message('serviceConsent_' + id)])
      : key === 'moduleRef' ? project.semantics.modules.filter(row => row.profile === SERVICE_MODULE_PROFILE && describeServiceModule(row).service === 'merchant').map(row => [row.id, row.name + ' / ' + row.version])
      : key === 'dialogueRef' ? project.semantics.dialogues.map(row => [row.id, row.name + ' / ' + row.npcRef])
      : key === 'namespaceRef' ? project.semantics.namespaces.map(row => [row.id, row.projectId + '/' + row.moduleId])
      : key === 'ownerNodeRef' ? project.semantics.nodes.filter(eligibleCreationOwner).map(row => [row.id, row.dialogueRef + ' / ' + row.id])
      : key === 'refusalNodeRef' ? project.semantics.nodes.filter(row => row.enabled && row.dialogueRef === state.dialogueRef).map(row => [row.id, row.dialogueRef + ' / ' + row.id]) : null;
    const caption = fields.indexOf(key) < 9 ? message(key === 'name' ? 'service_name' : 'serviceCreation_' + key) : message('trade_' + key);
    const label = node('label', caption), input = node(choices ? 'select' : ['parameters', 'condition'].includes(key) ? 'textarea' : 'input', '');
    input.dataset.tradeField = key; input.setAttribute('aria-label', caption);
    if (choices) {
      appendOptions(input, choices, state[key]);
    }
    input.value = state[key]; input.addEventListener(choices ? 'change' : 'input', handle(() => {
      stage(editTradeCreationDraft(current().project, key, input.value));
      if (key === 'dialogueRef') {
        const options = tradeCreationDraft(current().project).fields, selector = group.querySelector('[data-trade-field="refusalNodeRef"]');
        const values = [['', '—'], ...current().project.semantics.nodes.filter(row => row.enabled && row.dialogueRef === options.dialogueRef).map(row => [row.id, row.id])];
        if (!values.some(([id]) => id === options.refusalNodeRef)) values.push([options.refusalNodeRef, message('unresolved')]);
        selector.replaceChildren();
        for (const [id, name] of values) { const option = node('option', name + ' [' + id + ']'); option.value = id; selector.append(option); }
        selector.value = options.refusalNodeRef;
      }
      updatePreview();
    })); label.append(input); group.append(label);
    yield;
  }
  group.append(node('p', message('tradePreview')), preview); updatePreview();
  const create = node('button', message('tradeCreate')); create.type = 'button'; create.dataset.tradeSubmit = '';
  create.addEventListener('click', handle(async () => {
    create.focus(); const retained = tradeCreationDraft(current().project);
    const created = finishTradeCreation(current().project, () => 'business-' + document.defaultView.crypto.randomUUID());
    stage(created.project); const submittedStamp = current().stamp;
    const retain = () => {
      mounted(); if (current().stamp !== submittedStamp) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
      created.project.presentation.navigation.tradeCreation = retained; stage(created.project);
    };
    let applied;
    try { applied = await projectUI.applyBusinessDraft(submittedStamp); }
    catch (error) { retain(); throw error; }
    if (applied) refresh(); else retain();
  })); group.append(create); container.append(group);
}
