/**
 * @fileoverview Closed quest property forms over the single recoverable project draft.
 * Labels are mutable; IDs, storage keys, profiles and existing namespace owners
 * are not inspector fields. Invalid semantic drafts remain data, never Lua.
 */
import { serializeNpcProject } from '../../src/project/NpcProject.ts';
import { businessReadView } from './projectReadView.js';
import { CAMPAIGN_PROFILE, decodeCampaignDefinition } from '../../src/campaign/CampaignDefinition.ts';
import { authoringMessage as message } from './authoringMessages.js';

const statuses = ['none', 'active', 'complete', 'failed', 'abandoned'];
const objectiveKinds = ['deliver-items', 'hold-items', 'credits', 'at-block', 'quest-status', 'extension-event'];
const collections = ['stages', 'prerequisites', 'objectives', 'rewards', 'transitions'];
const clone = project => JSON.parse(serializeNpcProject(project));
/** Navigation keys qualify local rule IDs by owning quest, not by mutable labels. */
export const campaignComponentId = (questId, kind, id) => 'campaign:' + JSON.stringify([questId, kind, id]);

/** Describe all closed fields; malformed/future definitions are retained for JSON repair. */
export function campaignFields(project, questId) {
  const quest = project.semantics.quests.find(item => item.id === questId);
  if (!quest || quest.profile !== CAMPAIGN_PROFILE) throw new Error('AUTHORING_CAMPAIGN_UNAVAILABLE');
  const decoded = decodeCampaignDefinition(quest.definition);
  if (quest.definition.version !== 1 || decoded.diagnostics.some(item =>
    ['CAMPAIGN_OBJECT', 'CAMPAIGN_ARRAY', 'CAMPAIGN_PROPERTY', 'CAMPAIGN_OBJECTIVE_KIND'].includes(item.code))) {
    throw new Error('AUTHORING_CAMPAIGN_SHAPE');
  }
  const definition = quest.definition, sections = [];
  const options = rows => rows.map(row => ({ value: row.id, label: row.name + ' [' + row.id + ']' }));
  const enums = values => values.map(value => ({ value, label: message('campaignEnum_' + value) }));
  const stages = options(quest.stages), npcs = options(project.semantics.npcs);
  const quests = options(project.semantics.quests.filter(item => item.profile === CAMPAIGN_PROFILE));
  const objectives = options(definition.objectives), rewards = options(definition.rewards);
  const section = (kind, index, fields) => sections.push({ kind, index, fields });
  const field = (path, type, choices = []) => ({ path, type, options: choices,
    value: path.split('.').reduce((object, key) => object[key], quest) });
  const named = path => [field(path + '.name', 'text')];
  section('quest', null, [field('name', 'text'), field('definition.initialStageRef', 'select', stages),
    field('definition.repeatability', 'select', enums(['never', 'after-complete', 'after-terminal'])), field('definition.cooldownMs', 'number')]);
  quest.stages.forEach((row, i) => section('stages', i, named('stages.' + i)));
  definition.prerequisites.forEach((row, i) => section('prerequisites', i, [
    field('definition.prerequisites.' + i + '.questRef', 'select', quests), field('definition.prerequisites.' + i + '.status', 'select', enums(statuses))]));
  definition.objectives.forEach((row, i) => {
    const path = 'definition.objectives.' + i, fields = [...named(path), field(path + '.kind', 'select', enums(objectiveKinds)), field(path + '.stageRef', 'select', stages)];
    for (const key of Object.keys(objectiveDefaults(row.kind))) fields.push(field(path + '.' + key,
      key === 'questRef' || key === 'status' ? 'select' : key === 'event' || key === 'target' ? 'text' : 'number',
      key === 'questRef' ? quests : key === 'status' ? enums(statuses) : []));
    section('objectives', i, fields);
  });
  definition.rewards.forEach((row, i) => {
    const path = 'definition.rewards.' + i;
    section('rewards', i, [...named(path), ...['credits', 'typeId', 'count', 'reputationDelta'].map(key => field(path + '.' + key, 'number')),
      field(path + '.reputationNpcRef', 'select', npcs)]);
  });
  definition.transitions.forEach((row, i) => {
    const path = 'definition.transitions.' + i;
    section('transitions', i, [...named(path), field(path + '.kind', 'select', enums(['start', 'advance', 'complete', 'fail', 'abandon'])),
      field(path + '.npcRefs', 'multiple', npcs), field(path + '.fromStageRef', 'select', stages), field(path + '.toStageRef', 'select', stages),
      field(path + '.objectiveRefs', 'multiple', objectives), field(path + '.rewardRef', 'select', rewards)]);
  });
  return { quest, sections };
}

function objectiveDefaults(kind) {
  switch (kind) {
    case 'deliver-items': case 'hold-items': return { typeId: 0, count: 1 };
    case 'credits': return { amount: 0 };
    case 'at-block': return { x: 0, y: 0, z: 0 };
    case 'quest-status': return { questRef: '', status: 'complete' };
    case 'extension-event': return { event: '', target: '' };
    default: throw new Error('AUTHORING_CAMPAIGN_KIND');
  }
}

/**
 * Apply an explicit field/add/remove command to caller-owned data, never to SQL.
 * Removing a referenced component deliberately leaves a blocking dangling ref.
 * @param {object} project Complete project snapshot, including preservation data.
 * @param {string} questId Existing central quest identity.
 * @param {object} command Closed command from the form, not an arbitrary object path.
 * @param {()=>string} allocate Stable IDs for newly created components only.
 * @returns {object} New complete draft; semantic diagnostics are not discarded.
 */
export function editCampaign(project, questId, command, allocate) {
  const next = clone(project), { quest, sections } = campaignFields(next, questId);
  if (command.op === 'field') {
    const descriptor = sections.flatMap(section => section.fields).find(field => field.path === command.path);
    if (!descriptor) throw new Error('AUTHORING_CAMPAIGN_FIELD');
    let value = command.value;
    if (descriptor.type === 'multiple') {
      if (!Array.isArray(value) || value.some(id => !descriptor.options.some(option => option.value === id)
        && !descriptor.value.includes(id))) throw new Error('AUTHORING_CAMPAIGN_REFERENCE');
      value = [...value];
    } else {
      if (typeof value !== 'string') throw new Error('AUTHORING_CAMPAIGN_VALUE');
      if (descriptor.type === 'select') {
        if (value !== '' && !descriptor.options.some(option => option.value === value) && value !== descriptor.value) throw new Error('AUTHORING_CAMPAIGN_REFERENCE');
        if (value === '' && /\.(fromStageRef|toStageRef|rewardRef|reputationNpcRef)$/.test(command.path)) value = null;
      }
      if (descriptor.type === 'number' && value.trim() !== '' && Number.isFinite(Number(value))) value = Number(value);
    }
    const keys = command.path.split('.'), key = keys.pop(), owner = keys.reduce((object, part) => object[part], quest);
    if (command.path.startsWith('definition.objectives.') && key === 'kind') {
      const row = quest.definition.objectives[Number(keys.at(-1))];
      quest.definition.objectives[Number(keys.at(-1))] = { id: row.id, name: row.name, stageRef: row.stageRef, kind: value, ...objectiveDefaults(value) };
    } else owner[key] = value;
  } else {
    if (!collections.includes(command.collection)) throw new Error('AUTHORING_CAMPAIGN_COLLECTION');
    const rows = command.collection === 'stages' ? quest.stages : quest.definition[command.collection];
    if (command.op === 'remove') {
      if (!Number.isInteger(command.index) || command.index < 0 || command.index >= rows.length) throw new Error('AUTHORING_CAMPAIGN_COMPONENT');
      const [removed] = rows.splice(command.index, 1);
      if (command.collection === 'stages') quest.stageRefs = quest.stageRefs.filter(id => id !== removed.id);
    } else if (command.op === 'add') {
      if (command.collection === 'prerequisites') rows.push({ questRef: '', status: 'complete' });
      else {
        const id = allocate();
        if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(id) || JSON.stringify(next).includes(JSON.stringify(id))) throw new Error('AUTHORING_CAMPAIGN_ID');
        switch (command.collection) {
          case 'stages': rows.push({ id, name: 'New stage', legacyStep: null }); quest.stageRefs.push(id); break;
          case 'objectives': rows.push({ id, name: 'New objective', kind: command.kind, stageRef: '', ...objectiveDefaults(command.kind) }); break;
          case 'rewards': rows.push({ id, name: 'New reward', credits: 0, typeId: 0, count: 0, reputationNpcRef: null, reputationDelta: 0 }); break;
          case 'transitions': rows.push({ id, name: 'New transition', kind: 'start', npcRefs: [], fromStageRef: null, toStageRef: quest.definition.initialStageRef, objectiveRefs: [], rewardRef: null }); break;
        }
      }
    } else throw new Error('AUTHORING_CAMPAIGN_COMMAND');
  }
  serializeNpcProject(next);
  return next;
}

/** Mount inert controls; every keystroke is retained in the existing JSON draft. */
export function renderCampaignInspector({ projectUI, questId, container, document, report, rebuild }) {
  let draft = businessReadView(projectUI);
  const { quest, sections } = campaignFields(draft.project, questId);
  const create = (tag, text) => { const node = document.createElement(tag); node.textContent = text; return node; };
  const owner = create('code', quest.id + ' / ' + quest.profile + ' / ' + quest.namespaceRef + ' / ' + quest.storageKey);
  const diagnostics = create('ul', ''); diagnostics.dataset.campaignDiagnostics = questId;
  const showDiagnostics = () => diagnostics.replaceChildren(...draft.diagnostics.map(issue => create('li', issue.code + ': ' + issue.entityId + ' / ' + issue.property)));
  const mounted = () => { if (!container.contains(owner)) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT'); };
  const allocate = () => 'business-' + document.defaultView.crypto.randomUUID();
  const commit = command => {
    try {
      mounted();
      draft = projectUI.stageBusinessEdit(editCampaign(draft.project, questId, command, allocate), draft.stamp);
      showDiagnostics();
      if (command.op !== 'field' || command.path.endsWith('.kind')) rebuild();
    }
    catch (error) { report(error); }
  };
  container.append(create('p', message('campaignHelp')), create('p', message('scopeWarning')),
    owner, diagnostics);
  showDiagnostics();
  for (const section of sections) {
    const group = create('fieldset', ''), title = create('legend', message('campaign' + section.kind));
    group.append(title);
    for (const field of section.fields) {
      const key = field.path.split('.').at(-1), label = create('label', message('campaign_' + key));
      const input = create(field.type === 'select' || field.type === 'multiple' ? 'select' : 'input', '');
      input.dataset.campaignField = field.path; input.setAttribute('aria-label', message('campaign_' + key));
      if (field.type === 'select' || field.type === 'multiple') {
        input.multiple = field.type === 'multiple';
        const selected = input.multiple ? field.value : [field.value];
        const options = [{ value: '', label: '—' }, ...field.options];
        for (const value of selected) if (value !== null && !options.some(option => option.value === value)) options.push({ value, label: message('unresolved') + ': ' + value });
        for (const option of options) {
          const node = create('option', option.label); node.value = option.value; node.selected = selected.includes(option.value); input.append(node);
        }
      } else {
        input.type = 'text'; input.value = field.value;
        if (field.type === 'number') input.inputMode = 'numeric';
      }
      input.addEventListener(field.type === 'select' || field.type === 'multiple' ? 'change' : 'input', () => commit({ op: 'field', path: field.path,
        value: field.type === 'multiple' ? [...input.selectedOptions].map(option => option.value).filter(value => value !== '') : input.value }));
      label.append(input); group.append(label);
    }
    if (section.index !== null) {
      const remove = create('button', message('campaignRemove')); remove.type = 'button';
      remove.dataset.campaignRemove = section.kind + '.' + section.index;
      remove.addEventListener('click', () => commit({ op: 'remove', collection: section.kind, index: section.index })); group.append(remove);
    }
    container.append(group);
  }
  for (const collection of collections) {
    const add = create('button', message('campaignAdd') + ': ' + message('campaign' + collection)); add.type = 'button'; add.dataset.campaignAdd = collection;
    add.addEventListener('click', () => commit({ op: 'add', collection, kind: 'deliver-items' })); container.append(add);
  }
  const apply = create('button', message('campaignApply')); apply.type = 'button'; apply.dataset.campaignApply = questId;
  apply.addEventListener('click', () => {
    try { mounted(); void projectUI.applyBusinessDraft(draft.stamp); } catch (error) { report(error); }
  }); container.append(apply);
}
