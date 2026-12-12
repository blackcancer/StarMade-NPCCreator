/**
 * @fileoverview Explicit service revision/input/migration forms over the recoverable JSON draft.
 * Published definitions and scope owners are read-only; no form invokes engine effects.
 */
import { serializeNpcProject } from '../../src/project/NpcProject.ts';
import { businessReadView } from './projectReadView.js';
import { SERVICE_MODULE_PROFILE, createServiceModule, describeServiceModule, diffServiceModules } from '../../src/project/ServiceModule.ts';
import { publishServiceModuleRevision } from '../../src/project/ServiceRevision.ts';
import { assertProjectJson } from '../../src/project/ProjectSchema.ts';
import { authoringMessage as message } from './authoringMessages.js';

const revisionFields = ['id', 'name', 'version', 'service', 'bindings', 'keyScope'];
const clone = project => JSON.parse(serializeNpcProject(project));
const closed = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const scope = (row, module) => row.moduleRef === module.id;
const inputValue = (signature, value) => signature === 'boolean' && ['true', 'false'].includes(value) ? value === 'true'
  : !signature.includes('identity') && signature !== 'boolean' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : value;

/** Describe a module, its attached node or one explicitly selected instance. */
export function serviceSelection(project, entityId) {
  const node = project.semantics.nodes.find(row => row.id === entityId);
  const instance = project.semantics.moduleInstances.find(row => row.id === (node?.entry.serviceInstanceRef ?? node?.entry.serviceStockInstanceRef ?? entityId));
  const module = project.semantics.modules.find(row => row.id === (instance?.moduleRef ?? entityId));
  if (!module || module.profile !== SERVICE_MODULE_PROFILE) throw new Error('AUTHORING_SERVICE_UNAVAILABLE');
  return { module, instance: instance ?? null, ...describeServiceModule(module),
    instances: project.semantics.moduleInstances.filter(row => scope(row, module)) };
}

/** All text inputs, including malformed JSON, remain inert recoverable presentation data. */
export function serviceRevisionDraft(project, moduleId) {
  const { module, service, keyScope } = serviceSelection(project, moduleId);
  const draft = project.presentation.navigation.serviceRevisions?.[moduleId];
  if (draft === undefined) return { id: '', name: module.name, version: '', service, bindings: JSON.stringify(module.definition.bindings, null, 2), keyScope };
  if (!closed(draft, revisionFields) || revisionFields.some(field => typeof draft[field] !== 'string')) throw new Error('AUTHORING_SERVICE_REVISION_DRAFT');
  return structuredClone(draft);
}
export function editServiceRevisionDraft(project, moduleId, field, value) {
  if (!revisionFields.includes(field) || typeof value !== 'string') throw new Error('AUTHORING_SERVICE_REVISION_FIELD');
  const next = clone(project), draft = serviceRevisionDraft(next, moduleId);
  draft[field] = value;
  next.presentation.navigation.serviceRevisions = { ...next.presentation.navigation.serviceRevisions, [moduleId]: draft };
  return next;
}
/** Publish only a fresh revision; all existing pins are retained. Invalid form text is never executed. */
export function publishServiceRevisionDraft(project, moduleId) {
  const draft = serviceRevisionDraft(project, moduleId), revision = createServiceModule({ ...draft, bindings: JSON.parse(draft.bindings) });
  const published = publishServiceModuleRevision(project, moduleId, revision);
  delete published.project.presentation.navigation.serviceRevisions[moduleId];
  return published;
}

/** Local inputs change one instance only. Invalid values remain diagnosed data; owners/pins have no field port. */
export function editServiceInstance(project, instanceId, field, value) {
  if (typeof value !== 'string') throw new Error('AUTHORING_SERVICE_INPUT_VALUE');
  const next = clone(project), selected = serviceSelection(next, instanceId), instance = selected.instance;
  if (!instance) throw new Error('AUTHORING_SERVICE_INSTANCE');
  if (field === 'name') instance.name = value;
  else {
    const parameter = field.startsWith('parameters.') ? field.slice(11) : '';
    if (!Object.hasOwn(selected.inputs, parameter)) throw new Error('AUTHORING_SERVICE_INPUT_FIELD');
    instance.parameters[parameter] = inputValue(selected.inputs[parameter], value);
    const affected = new Set(next.semantics.dialogues.filter(row => row.npcRef === instance.npcRef).map(row => row.id));
    next.presentation.workspaces = Object.fromEntries(Object.entries(next.presentation.workspaces).filter(([id]) => !affected.has(id)));
  }
  return next;
}

/** Recoverable selection/target inputs are inert; reloading never restores approval. */
export function serviceMigrationDraft(project, moduleId) {
  serviceSelection(project, moduleId);
  const value = project.presentation.navigation.serviceMigrations?.[moduleId];
  if (value === undefined) return { targetModuleRef: '', instances: [] };
  if (!closed(value, ['targetModuleRef', 'instances']) || typeof value.targetModuleRef !== 'string' || !Array.isArray(value.instances)
      || value.instances.some(row => !closed(row, ['instanceRef', 'selected', 'parameters']) || typeof row.instanceRef !== 'string'
        || typeof row.selected !== 'boolean' || row.parameters === null || typeof row.parameters !== 'object' || Array.isArray(row.parameters)
        || Object.values(row.parameters).some(input => typeof input !== 'string')))
    throw new Error('AUTHORING_SERVICE_MIGRATION_DRAFT');
  return structuredClone(value);
}
/** Closed controls cannot write a rule, owner or pin; they stage only future review input. */
export function editServiceMigrationDraft(project, moduleId, command) {
  const next = clone(project), selected = serviceSelection(next, moduleId), draft = serviceMigrationDraft(next, moduleId);
  if (closed(command, ['targetModuleRef']) && typeof command.targetModuleRef === 'string') {
    const destination = command.targetModuleRef === '' ? null : serviceSelection(next, command.targetModuleRef);
    draft.targetModuleRef = command.targetModuleRef;
    draft.instances = destination ? selected.instances.map(instance => ({ instanceRef: instance.id, selected: false,
      parameters: Object.fromEntries(Object.keys(destination.inputs).map(key => [key, Object.hasOwn(instance.parameters, key) ? String(instance.parameters[key]) : ''])) })) : [];
  } else {
    const row = draft.instances.find(item => item.instanceRef === command?.instanceRef);
    if (!row) throw new Error('AUTHORING_SERVICE_MIGRATION_INSTANCE');
    if (closed(command, ['instanceRef', 'selected']) && typeof command.selected === 'boolean') row.selected = command.selected;
    else if (closed(command, ['instanceRef', 'parameter', 'value']) && typeof command.value === 'string' && Object.hasOwn(row.parameters, command.parameter))
      row.parameters[command.parameter] = command.value;
    else throw new Error('AUTHORING_SERVICE_MIGRATION_CONTROL');
  }
  next.presentation.navigation.serviceMigrations = { ...next.presentation.navigation.serviceMigrations, [moduleId]: draft };
  return next;
}

/** Exact request construction includes the old owner and inputs, not just a new version label. */
export function serviceMigrationRequest(project, moduleId, targetId, rows) {
  const before = serviceSelection(project, moduleId), after = serviceSelection(project, targetId);
  assertProjectJson(rows);
  if (!Array.isArray(rows) || rows.some(row => !closed(row, ['instanceRef', 'parameters']) || typeof row.instanceRef !== 'string'
      || !closed(row.parameters, Object.keys(after.inputs)) || Object.values(row.parameters).some(value => typeof value !== 'string')))
    throw new Error('AUTHORING_SERVICE_MIGRATION_INPUT');
  return { fromModuleRef: moduleId, toModuleRef: targetId, expectedDiff: diffServiceModules(before.module, after.module),
    instances: rows.map(row => {
      const instance = before.instances.find(item => item.id === row.instanceRef);
      if (!instance) throw new Error('AUTHORING_SERVICE_MIGRATION_INSTANCE');
      return { instanceRef: instance.id, expected: { npcRef: instance.npcRef, namespaceRef: instance.namespaceRef, parameters: structuredClone(instance.parameters) },
        parameters: Object.fromEntries(Object.entries(after.inputs).map(([key, signature]) => [key, inputValue(signature, row.parameters[key])])) };
    }) };
}

/** Render one authority-aware inspector, retaining revisions in the normal JSON backup/export path. */
export function renderServiceInspector({ projectUI, entityId, container, document, report, rebuild }) {
  let draft = businessReadView(projectUI);
  const selected = serviceSelection(draft.project, entityId), { module, instance, contract } = selected;
  const node = (tag, text) => { const result = document.createElement(tag); result.textContent = text; return result; };
  const marker = node('code', module.id + ' / ' + module.version + ' / ' + module.profile);
  const mounted = () => { if (!container.contains(marker)) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT'); };
  const stage = next => { mounted(); draft = projectUI.stageBusinessEdit(next, draft.stamp); };
  const handle = action => (...args) => { try { return action(...args); } catch (error) { report(error); return false; } };
  const input = (owner, label, value, dataset, type = 'input') => {
    const wrap = node('label', label), control = node(type, '');
    control.value = value; control.setAttribute('aria-label', label); Object.assign(control.dataset, dataset);
    wrap.append(control); owner.append(wrap); return control;
  };
  const button = (owner, label, dataset, action) => {
    const control = node('button', message(label)); control.type = 'button'; Object.assign(control.dataset, dataset);
    control.addEventListener('click', handle(action)); owner.append(control); return control;
  };
  container.append(node('p', message('serviceHelp')), marker);
  const native = node('pre', JSON.stringify({ service: selected.service, keyScope: selected.keyScope,
    inputs: selected.inputs, resultType: contract.resultType, results: contract.resultMeanings, effect: contract.effect,
    constraints: contract.constraints }, null, 2)); native.dataset.serviceContract = module.id; container.append(native);
  const issues = node('ul', ''); issues.dataset.serviceDiagnostics = module.id;
  const diagnostics = () => issues.replaceChildren(...draft.diagnostics.map(issue => node('li', issue.code + ': ' + issue.property)));
  container.append(issues); diagnostics();
  if (instance) {
    container.append(node('code', instance.id + ' / ' + instance.npcRef + ' / ' + instance.namespaceRef));
    for (const [field, value] of [['name', instance.name], ...Object.keys(selected.inputs).map(key => ['parameters.' + key, instance.parameters[key]])]) {
      const control = input(container, field, String(value), { serviceInput: field });
      control.addEventListener('input', handle(() => { stage(editServiceInstance(draft.project, instance.id, field, control.value)); diagnostics(); }));
    }
    button(container, 'serviceApplyInputs', { serviceApplyInputs: instance.id }, () => {
      mounted(); void projectUI.applyBusinessDraft(draft.stamp).then(applied => { if (applied) rebuild(); });
    });
  }
  const revision = node('fieldset', ''); revision.append(node('legend', message('serviceRevision'))); container.append(revision);
  const form = serviceRevisionDraft(draft.project, module.id);
  for (const field of revisionFields) {
    const control = input(revision, message('service_' + field), form[field], { serviceRevisionField: field }, field === 'bindings' ? 'textarea' : 'input');
    control.addEventListener('input', handle(() => { stage(editServiceRevisionDraft(draft.project, module.id, field, control.value)); diagnostics(); }));
  }
  const diff = node('pre', ''); diff.dataset.serviceRevisionDiff = module.id; revision.append(diff);
  button(revision, 'servicePublish', { servicePublish: module.id }, () => {
    mounted(); const published = publishServiceRevisionDraft(draft.project, module.id); stage(published.project);
    diff.textContent = JSON.stringify(published.diff, null, 2); diagnostics();
  });
  button(revision, 'serviceApplyRevision', { serviceApplyRevision: module.id }, () => {
    mounted(); void projectUI.applyBusinessDraft(draft.stamp).then(applied => { if (applied) rebuild(); });
  });

  const migration = node('fieldset', ''); migration.append(node('legend', message('serviceMigration')), node('p', message('serviceMigrationHelp'))); container.append(migration);
  const target = input(migration, message('serviceTarget'), '', { serviceTarget: module.id }, 'select');
  const blank = node('option', '—'); blank.value = ''; target.append(blank);
  for (const row of draft.project.semantics.modules.filter(row => row.profile === SERVICE_MODULE_PROFILE && row.id !== module.id)) {
    const option = node('option', row.name + ' [' + row.id + ' / ' + row.version + ']'); option.value = row.id; target.append(option);
  }
  const rows = node('div', ''), preview = node('pre', ''); preview.dataset.serviceMigrationDiff = module.id; migration.append(rows, preview);
  let choices = [], reviewed = null;
  const apply = button(migration, 'serviceMigrate', { serviceMigrate: module.id }, () => {
    mounted();
    if (!reviewed) throw new Error('AUTHORING_SERVICE_MIGRATION_REVIEW_REQUIRED');
    void projectUI.migrateServices(reviewed.request, reviewed.stamp).then(applied => { if (applied) rebuild(); });
  }); apply.disabled = true;
  const populate = () => {
    mounted(); rows.replaceChildren(); choices = []; reviewed = null; apply.disabled = true; preview.textContent = '';
    const state = serviceMigrationDraft(draft.project, module.id);
    if (!state.targetModuleRef) return;
    const destination = serviceSelection(draft.project, state.targetModuleRef);
    for (const current of selected.instances) {
      const saved = state.instances.find(row => row.instanceRef === current.id);
      if (!saved) throw new Error('AUTHORING_SERVICE_MIGRATION_DRAFT');
      const group = node('fieldset', ''), label = node('label', current.name + ' [' + current.id + ' / ' + current.npcRef + ' / ' + current.namespaceRef + ']');
      const checkbox = node('input', ''); checkbox.type = 'checkbox'; checkbox.dataset.serviceMigrateInstance = current.id;
      checkbox.checked = saved.selected;
      checkbox.addEventListener('change', handle(() => {
        stage(editServiceMigrationDraft(draft.project, module.id, { instanceRef: current.id, selected: checkbox.checked })); reviewed = null; apply.disabled = true;
      })); label.append(checkbox); group.append(label);
      const parameters = {};
      for (const key of Object.keys(destination.inputs)) {
        const control = input(group, key + ' [' + destination.inputs[key] + ']', saved.parameters[key],
          { serviceMigrateInput: current.id + '.' + key });
        control.addEventListener('input', handle(() => {
          stage(editServiceMigrationDraft(draft.project, module.id, { instanceRef: current.id, parameter: key, value: control.value })); reviewed = null; apply.disabled = true;
        })); parameters[key] = control;
      }
      rows.append(group); choices.push({ current, checkbox, parameters });
    }
  };
  target.value = serviceMigrationDraft(draft.project, module.id).targetModuleRef; populate();
  target.addEventListener('change', handle(() => { stage(editServiceMigrationDraft(draft.project, module.id, { targetModuleRef: target.value })); populate(); }));
  button(migration, 'serviceReviewMigration', { serviceReviewMigration: module.id }, () => {
    mounted();
    const request = serviceMigrationRequest(draft.project, module.id, target.value, choices.filter(row => row.checkbox.checked).map(row => ({
      instanceRef: row.current.id, parameters: Object.fromEntries(Object.entries(row.parameters).map(([key, control]) => [key, control.value])) })));
    if (!request.instances.length) throw new Error('AUTHORING_SERVICE_MIGRATION_SELECTION');
    // The effect/migration core validates on Apply. The preview is not an
    // execution receipt; its full reviewed request and stale draft token are bound.
    preview.textContent = JSON.stringify(request, null, 2); reviewed = { request, stamp: draft.stamp }; apply.disabled = false;
  });
  // Scope/owner/pin editing is not a Blockly field operation, and no add button
  // manufactures a service node without the required native result branches.
}
