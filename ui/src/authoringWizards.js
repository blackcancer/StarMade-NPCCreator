/** Append-only authoring commands. No world data, SQL operations or runtime permissions. */
import { validatePersistenceScope } from '../../src/db/PersistenceScope.ts';
import { appendProjectNpc, appendProjectQuest, projectCreationIdFactory } from '../../src/project/ProjectCreation.ts';
import { serializeNpcProject, validateNpcProject, compileProjectDialogue } from '../../src/project/NpcProject.ts';
import { decodeSimulationScenario } from '../../src/simulation/ScenarioInput.ts';
import { authoringMessage as message } from './authoringMessages.js';
import { authoringIndex } from './authoringModel.js';

function checked(project) {
  serializeNpcProject(project);
  const issue = validateNpcProject(project)[0];
  if (issue) throw new Error(issue.code);
  return project;
}
function find(rows, id) {
  const match = rows.find(row => row.id === id);
  if (!match) throw new Error('PROJECT_CREATION_REFERENCE');
  return match;
}
function cloneNpc(source, options, allocate) {
  const project = structuredClone(source), s = project.semantics;
  const original = find(s.npcs, options.npcRef), next = projectCreationIdFactory(project, allocate);
  const ids = new Map(), fresh = id => {
    if (!ids.has(id)) ids.set(id, next());
    return ids.get(id);
  };
  const npc = { id: fresh(original.id), name: options.name, dialogueRefs: original.dialogueRefs.map(fresh) };
  s.npcs.push(npc);
  const texts = new Set(), owners = new Set(original.dialogueRefs);
  const nodes = s.nodes.filter(row => owners.has(row.dialogueRef));
  const owned = new Set(nodes.map(row => row.id));
  const choices = s.choices.filter(row => owned.has(row.ownerNodeRef));
  const variables = s.variables.filter(row => owners.has(row.dialogueRef));
  const instances = s.moduleInstances.filter(row => row.npcRef === original.id);
  for (const row of [...nodes, ...choices, ...variables, ...instances]) fresh(row.id);
  const text = id => {
    if (options.shareTexts) return id;
    if (!texts.has(id)) {
      const row = find(s.texts, id);
      s.texts.push({ ...structuredClone(row), id: fresh(id), key: fresh(id) }); texts.add(id);
    }
    return fresh(id);
  };
  for (const [i, id] of original.dialogueRefs.entries()) {
    const row = find(s.dialogues, id);
    const moduleId = i ? options.moduleId + '_' + i : options.moduleId;
    const namespace = { id: next(), ...validatePersistenceScope({ projectId: options.projectId, moduleId }) };
    if (s.namespaces.some(scope => scope.projectId === namespace.projectId && scope.moduleId === moduleId))
      throw new Error('PROJECT_CREATION_SCOPE_REUSED');
    s.namespaces.push(namespace);
    if (row.namespaceRef) ids.set(row.namespaceRef, namespace.id);
    s.dialogues.push({ ...structuredClone(row), id: fresh(id), npcRef: npc.id, namespaceRef: namespace.id,
      rootNodeRef: fresh(row.rootNodeRef) });
  }
  const rebind = object => {
    for (const [key, value] of Object.entries(object)) {
      if (value && typeof value === 'object') rebind(value);
      else if (key === 'textRef') object[key] = text(value);
      else if (key.endsWith('Ref') && ids.has(value)) object[key] = ids.get(value);
    }
  };
  for (const sourceNode of nodes) {
    if (sourceNode.kind !== 'text') throw new Error('PROJECT_OPAQUE_SOURCE');
    const row = structuredClone(sourceNode); rebind(row.entry);
    s.nodes.push({ ...row, id: fresh(row.id), dialogueRef: fresh(row.dialogueRef), textRef: text(row.textRef),
      choiceRefs: row.choiceRefs.map(fresh), reactions: row.reactions.map(edge => ({ ...edge, nodeRef: fresh(edge.nodeRef) })) });
  }
  for (const row of choices) s.choices.push({ ...row, id: fresh(row.id), ownerNodeRef: fresh(row.ownerNodeRef), nodeRef: fresh(row.nodeRef), textRef: text(row.textRef) });
  for (const row of variables) s.variables.push({ ...row, id: fresh(row.id), dialogueRef: fresh(row.dialogueRef) });
  for (const instance of instances) {
    const row = structuredClone(instance); rebind(row);
    if (instance.namespaceRef === row.namespaceRef) throw new Error('PROJECT_CREATION_REFERENCE');
    s.moduleInstances.push({ ...row, id: fresh(instance.id) });
  }
  for (const id of npc.dialogueRefs) {
    const result = compileProjectDialogue(project, id);
    if (result.lua === null) throw new Error(result.diagnostics[0].code);
  }
  return checked(project);
}
function cloneQuest(source, options, allocate) {
  const original = find(source.semantics.quests, options.questRef);
  if (original.profile !== 'structured-quest/v1') throw new Error('AUTHORING_CREATION_KIND');
  const created = appendProjectQuest(source, { name: options.name, storageKey: options.storageKey,
    namespaceRef: original.namespaceRef, npcRef: original.definition.transitions[0].npcRefs[0] }, allocate);
  const project = created.project, next = projectCreationIdFactory(project, allocate), quest = structuredClone(original);
  const definition = quest.definition, ids = new Map([[original.id, created.questId]]);
  for (const row of [...quest.stages, ...definition.transitions, ...definition.objectives, ...definition.rewards]) ids.set(row.id, next());
  const rebind = value => {
    for (const [key, child] of Object.entries(value)) {
      if (key === 'stageRefs' || key === 'objectiveRefs') value[key] = child.map(id => ids.get(id));
      else if (child && typeof child === 'object') rebind(child);
      else if ((key === 'id' || key.endsWith('Ref')) && ids.has(child)) value[key] = ids.get(child);
    }
  };
  rebind(quest); quest.name = options.name; quest.storageKey = options.storageKey;
  project.semantics.quests[project.semantics.quests.length - 1] = quest;
  return checked(project);
}

function delivery(source, options, allocate) {
  const result = appendProjectQuest(source, { name: options.name, namespaceRef: options.namespaceRef,
    storageKey: options.storageKey, npcRef: options.npcRef }, allocate);
  const project = result.project, quest = project.semantics.quests.at(-1), definition = quest.definition;
  const next = projectCreationIdFactory(project, allocate), finish = definition.transitions[1];
  for (const item of options.items) {
    const id = next();
    definition.objectives.push({ id, name: item.name, stageRef: quest.stageRefs[0], kind: 'deliver-items', typeId: item.typeId, count: item.count });
    finish.objectiveRefs.push(id);
  }
  if (options.reward) {
    const id = next();
    definition.rewards.push({ ...options.reward, id, name: options.name });
    finish.rewardRef = id;
  }
  return checked(project);
}

function rebindScenario(source, options, allocate) {
  const project = structuredClone(source), s = project.semantics, dialogue = find(s.dialogues, options.dialogueRef);
  const row = structuredClone(decodeSimulationScenario(options.scenario));
  if (row.ports.persistent.length || Object.keys(row.customStubs).length || row.expected.some(item => ['persistent', 'result'].includes(item.kind))
    || row.steps.some(step => step.kind === 'enter-at' || step.kind === 'replay' || step.kind === 'enter' && step.dialogueRef !== row.dialogueRef))
    throw new Error('SCENARIO_REBIND_REQUIRED');
  row.id = projectCreationIdFactory(project, allocate)(); row.name = options.name; row.dialogueRef = dialogue.id;
  for (const actor of Object.values(row.actors)) actor.npcDefinitionId = dialogue.npcRef;
  for (const npc of row.ports.npcs) npc.definitionId = dialogue.npcRef;
  for (const step of row.steps) if (step.kind === 'enter') step.dialogueRef = dialogue.id;
  s.scenarios.push(decodeSimulationScenario(row)); return checked(project);
}

export function wizardProject(source, kind, options, allocate) {
  if (!options.name.trim()) throw new Error('PROJECT_CREATION_OPTIONS');
  if (kind === 'wizardNpc') return appendProjectNpc(source, { name: options.name, dialogueName: options.name,
    text: options.text, scope: { projectId: options.projectId, moduleId: options.moduleId } }, allocate).project;
  if (kind === 'wizardNpcCopy') return cloneNpc(source, options, allocate);
  if (kind === 'wizardQuestCopy') return cloneQuest(source, options, allocate);
  if (kind === 'wizardScenario') return rebindScenario(source, options, allocate);
  return delivery(source, options, allocate);
}

export function dependencyReport(project, dialogue) {
  const index = authoringIndex(project, dialogue);
  const lines = [];
  for (const row of index.records) {
    if (['npc', 'dialogue', 'node', 'moduleInstance', 'quest', 'transition'].includes(row.kind)) {
      const links = index.links(row.id).outgoing.filter(edge => !['textRef', 'dialogueRef'].includes(edge.property));
      if (links.length) lines.push(row.id + ' → ' + links.map(edge => edge.property + ' · ' + edge.targetId).join(', '));
    }
  }
  for (const quest of project.semantics.quests) {
    if (quest.profile !== 'structured-quest/v1') continue;
    const names = new Map(quest.stages.map(stage => [stage.id, stage.name]));
    lines.push('\n' + quest.name + ' · ' + quest.storageKey);
    for (const transition of quest.definition.transitions) lines.push((names.get(transition.fromStageRef) ?? '○') + ' → ' + transition.name +
      ' → ' + (names.get(transition.toStageRef) ?? '●') + ' · ' + transition.objectiveRefs.join(', ') + ' · ' + (transition.rewardRef ?? '—'));
  }
  return lines.join('\n');
}

export function installWizards(browser, projectUI, catalog) {
  const { document } = browser, el = id => document.getElementById(id);
  const controls = el('wizardControls'), report = el('wizardReport'), status = el('wizardStatus');
  const rewards = new Map(), library = new Map();
  let stamp, candidate;
  function invalidate() { candidate = null; apply.disabled = true; report.textContent = ''; }
  function guard(fn) {
    return async () => {
      status.textContent = '';
      try { await fn(); } catch (error) { invalidate(); status.textContent = String(error.message); }
    };
  }
  function button(key, fn) {
    const node = document.createElement('button'); node.id = key; node.type = 'button'; node.className = 'btn btn-secondary';
    node.textContent = message(key); node.onclick = guard(fn); controls.append(node); return node;
  }
  function field(key, label, type, choices = []) {
    const wrapper = document.createElement('label'), node = document.createElement(type);
    wrapper.textContent = message(label); node.id = 'wizard-' + key;
    for (const choice of choices) node.add(new browser.Option(message(choice), choice));
    wrapper.append(node); controls.append(wrapper); return node;
  }
  const kind = field('kind', 'wizardTitle', 'select', ['wizardNpc', 'wizardNpcCopy', 'wizardQuest', 'wizardQuestCopy', 'wizardScenario']);
  const name = field('name', 'creation_name', 'input'), npc = field('npc', 'npc', 'select');
  const profile = field('profile', 'wizardProfile', 'textarea');
  const role = field('role', 'wizardPreset', 'select', ['wizardGuide', 'wizardTrader', 'wizardCourier']);
  const text = field('text', 'creation_text', 'textarea');
  role.onchange = () => { text.value = message(role.value + 'Text'); }; role.onchange();
  const projectId = field('projectId', 'creation_projectId', 'input'), moduleId = field('moduleId', 'creation_moduleId', 'input');
  const share = field('share', 'wizardShare', 'input'); share.type = 'checkbox';
  const quest = field('quest', 'quest', 'select'), storage = field('storage', 'creation_storageKey', 'input');
  const scope = field('namespace', 'creation_namespaceRef', 'select');
  const recipe = field('recipe', 'wizardRecipe', 'input'); recipe.type = 'checkbox';
  const item = field('item', 'campaign_typeId', 'input'), count = field('count', 'campaign_count', 'input');
  const credits = field('credits', 'campaign_credits', 'input'), rewardType = field('reward', 'campaign_typeId', 'input');
  const quantity = field('quantity', 'campaign_count', 'input');
  for (const input of [item, count, credits, rewardType, quantity]) { input.type = 'number'; input.min = '0'; input.value = '0'; }
  count.value = '1';
  const presets = field('presets', 'campaignrewards', 'select');
  const reward = () => ({ credits: +credits.value, typeId: +rewardType.value, count: +quantity.value, reputationDelta: 0, reputationNpcRef: null });
  button('wizardRewards', () => {
    if (!name.value.trim()) throw new Error('PROJECT_CREATION_OPTIONS');
    rewards.set(name.value, reward()); presets.replaceChildren();
    for (const key of rewards.keys()) presets.add(new browser.Option(key, key));
    presets.value = name.value;
  });
  presets.onchange = () => {
    const value = rewards.get(presets.value);
    credits.value = value.credits; rewardType.value = value.typeId; quantity.value = value.count;
  };
  const dialogue = field('dialogue', 'dialogue', 'select'), scenarios = field('library', 'wizardLibrary', 'select');
  const scenario = field('scenario', 'scenario', 'textarea');
  scenarios.onchange = () => { scenario.value = JSON.stringify(library.get(scenarios.value)); };
  const read = () => projectUI.businessDraft();
  const note = () => 'npc.profile.' + JSON.stringify([read().project.project.id, npc.value]);
  npc.onchange = guard(() => { profile.value = browser.localStorage.getItem(note()) ?? ''; });
  profile.oninput = guard(() => browser.localStorage.setItem(note(), profile.value));
  button('wizardMap', () => {
    invalidate(); report.textContent = dependencyReport(read().project, projectUI.controller.dialogueId());
  });
  button('wizardReview', () => {
    invalidate();
    const draft = read(), options = { name: name.value, npcRef: npc.value, questRef: quest.value, namespaceRef: scope.value,
      storageKey: storage.value, projectId: projectId.value, moduleId: moduleId.value, text: text.value, shareTexts: share.checked,
      dialogueRef: dialogue.value, items: [], reward: reward() };
    if (kind.value === 'wizardQuest') {
      options.items = recipe.checked ? catalog.recipe() : [{ name: name.value, typeId: +item.value, count: +count.value }];
      if (!options.reward.count && !options.reward.credits && !options.reward.typeId) options.reward = null;
    }
    if (kind.value === 'wizardScenario') options.scenario = JSON.parse(scenario.value);
    candidate = wizardProject(draft.project, kind.value, options, () => 'wizard-' + browser.crypto.randomUUID());
    stamp = draft.stamp;
    const differences = {};
    for (const [key, rows] of Object.entries(candidate.semantics)) {
      if (Array.isArray(rows) && rows.length > draft.project.semantics[key].length) differences[key] = rows.slice(draft.project.semantics[key].length);
    }
    report.textContent = JSON.stringify(differences, null, 2); apply.disabled = false;
  });
  const apply = button('wizardApply', async () => {
    const staged = projectUI.stageBusinessEdit(candidate, stamp);
    invalidate();
    if (await projectUI.applyBusinessDraft(staged.stamp)) refresh();
    else status.textContent = message('storyStaged');
  });
  const show = () => {
    const visible = {
      wizardNpc: ['role', 'text', 'projectId', 'moduleId'],
      wizardNpcCopy: ['npc', 'profile', 'projectId', 'moduleId', 'share'],
      wizardQuest: ['npc', 'profile', 'namespace', 'storage', 'recipe', 'item', 'count', 'credits', 'reward', 'quantity', 'presets'],
      wizardQuestCopy: ['quest', 'storage'], wizardScenario: ['dialogue', 'scenario', 'library']
    }[kind.value];
    for (const node of controls.querySelectorAll('label')) {
      const key = node.firstElementChild.id.slice(7);
      node.hidden = !['kind', 'name', ...visible].includes(key);
    }
    el('wizardRewards').hidden = kind.value !== 'wizardQuest';
    invalidate();
  };
  function refresh() {
    const s = read().project.semantics;
    for (const [node, rows] of [[npc, s.npcs], [quest, s.quests], [scope, s.namespaces], [dialogue, s.dialogues]]) {
      const previous = node.value; node.replaceChildren();
      for (const row of rows) node.add(new browser.Option((row.name ?? row.moduleId) + ' · ' + row.id, row.id));
      if (rows.some(row => row.id === previous)) node.value = previous;
    }
    for (const row of s.scenarios) library.set(row.id, row);
    scenarios.replaceChildren();
    for (const row of library.values()) scenarios.add(new browser.Option(row.name + ' · ' + row.id, row.id));
    npc.onchange(); show();
  }
  controls.addEventListener('input', invalidate); controls.addEventListener('change', invalidate);
  kind.onchange = show;
  el('wizardPanel').ontoggle = guard(refresh);
  show();
}
