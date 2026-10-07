/**
 * @fileoverview Task-oriented navigation and inspector over the single project authority.
 * The overview is read-only; field/connection edits use real Blockly events.
 * Test is enabled only when the host supplies the admitted simulation panel.
 */
import { AUTHORING_KINDS, authoringIndex, searchAuthoring, authoringReferences } from './authoringModel.js';
import { authoringBlockFields, authoringBlockPorts, editAuthoringField, addAuthoringBlock } from './authoringBlocks.js';
import { authoringMessage as message } from './authoringMessages.js';
import { renderCampaignInspector } from './authoringCampaigns.js';
import { createProjectCreationUI } from './authoringCreation.js';
import { renderCampaignReference } from './authoringCampaignReferences.js';
import { renderServiceInspector } from './authoringServices.js';
import { SERVICE_MODULE_PROFILE } from '../../src/project/ServiceModule.ts';
import { isProjectServiceEntry } from '../../src/project/ServiceProject.ts';

const NAVIGATION_KEY = 'starmade-npc-authoring.view-v1';

/** Attach accessible authoring controls; all rendering uses inert DOM text. */
export function createAuthoringUI({ Blockly, workspace, projectUI, document, browser = document.defaultView, resize = () => {}, simulationAvailable = false }) {
  const element = id => document.getElementById(id), controller = projectUI.controller;
  let index = authoringIndex(null, null), projectId = null, selected = null, blockId = null, activeView = 'logic', token = 0;
  let explorerStamp = '', graphStamp = '', diagnosticStamp = '', inspectorStamp = '', inspectorOwner = '';
  let inspectorBlock = null;
  const create = (tag, text, attributes = {}) => {
    const node = document.createElement(tag);
    if (text !== null) node.textContent = text;
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    return node;
  };
  const describe = record => message(record.kind) + ': ' + (record.label ?? message('missingText')) + ' [' + record.id + ']';
  const status = text => { element('authoringStatus').textContent = text; };
  const failure = error => status(message('failure') + ': ' + String(error.message));
  const creation = createProjectCreationUI({ projectUI, document, report: failure });
  const run = action => async (...args) => { try { return await action(...args); } catch (error) { failure(error); return false; } };
  const navigation = () => {
    // Startup Blockly selection events have no project owner yet; never erase the last project's recovery hint.
    if (projectId === null) return;
    try { browser.localStorage.setItem(NAVIGATION_KEY, JSON.stringify({ version: 1, projectId,
      dialogueId: controller.dialogueId(), selected, view: activeView, width: element('inspectorWidth').value })); }
    catch { /* Optional presentation hints are never an autosave or backup. */ }
  };
  const rememberFocus = container => {
    const active = document.activeElement, id = container.contains(active) ? active.dataset.entityId : null;
    return { id, top: container.scrollTop, left: container.scrollLeft };
  };
  const restoreFocus = (container, before) => {
    if (before.id) [...container.querySelectorAll('[data-entity-id]')].find(button => button.dataset.entityId === before.id)?.focus({ preventScroll: true });
    container.scrollTop = before.top; container.scrollLeft = before.left;
  };
  const entityButton = (record, label = describe(record)) => {
    const button = create('button', label, { type: 'button', 'data-entity-id': record.id });
    button.disabled = index.lookup(record.id) === null;
    button.setAttribute('aria-pressed', String(selected === record.id));
    button.addEventListener('click', () => void selectEntity(record.id));
    return button;
  };
  const renderExplorer = () => {
    const container = element('explorerResults'), rows = searchAuthoring(index, element('authoringSearch').value, element('authoringKind').value);
    const stamp = JSON.stringify([rows, selected]);
    if (stamp === explorerStamp) return;
    explorerStamp = stamp;
    const before = rememberFocus(container), fragment = document.createDocumentFragment();
    if (!rows.length) fragment.append(create('p', message(controller.project() ? 'noResults' : 'noProject')));
    for (const record of rows) {
      const item = create('li', null);
      item.append(entityButton(record)); fragment.append(item);
    }
    container.replaceChildren(fragment); restoreFocus(container, before);
  };
  const renderGraph = () => {
    const container = element('dialogueOverview'), stamp = JSON.stringify([index.graph, selected]);
    if (stamp === graphStamp) return;
    graphStamp = stamp;
    const before = rememberFocus(container), fragment = document.createDocumentFragment();
    for (const record of index.graph.nodes) {
      const item = create('li', null, { 'data-node-id': record.id }), title = create('h3', null);
      title.append(entityButton(record)); item.append(title);
      if (record.id === index.graph.root) item.append(create('p', message('root')));
      if (!record.enabled) item.append(create('p', message('disabled')));
      if (record.contentKind === 'opaque') item.append(create('p', message('opaque')));
      const edges = create('ul', null);
      for (const edge of index.graph.edges.filter(edge => edge.from === record.id)) {
        const line = create('li', null, { 'data-edge-target': edge.to });
        line.append(create('span', (edge.label ?? message('missingText')) + ' → '));
        const target = index.lookup(edge.to);
        if (edge.resolved && target) line.append(entityButton(target));
        else line.append(create('span', message('unresolved') + ': ' + edge.to));
        if (!edge.enabled) line.append(create('span', ' (' + message('disabled') + ')'));
        edges.append(line);
      }
      item.append(edges); fragment.append(item);
    }
    if (!index.graph.nodes.length) fragment.append(create('p', message('noSelection')));
    container.replaceChildren(fragment); restoreFocus(container, before);
  };
  const renderDiagnostics = () => {
    const stamp = JSON.stringify(index.diagnostics);
    if (stamp === diagnosticStamp) return;
    diagnosticStamp = stamp;
    const container = element('authoringDiagnostics'), before = rememberFocus(container), fragment = document.createDocumentFragment();
    for (const diagnostic of index.diagnostics) {
      const line = create('li', null), record = index.lookup(diagnostic.entityId);
      const text = diagnostic.code + (diagnostic.property ? ': ' + diagnostic.property : '');
      if (record) line.append(entityButton(record, text)); else line.append(create('span', text));
      fragment.append(line);
    }
    if (!index.diagnostics.length) fragment.append(create('li', message('noDiagnostics')));
    container.replaceChildren(fragment); restoreFocus(container, before);
    element('authoringDiagnosticCount').textContent = message('diagnostics') + ': ' + index.diagnostics.length;
  };
  const renderReferences = () => {
    const container = element('authoringReferences'), references = authoringReferences(index, selected);
    container.replaceChildren();
    for (const direction of ['incoming', 'outgoing']) {
      container.append(create('h4', message(direction)));
      const list = create('ul', null);
      for (const reference of references[direction]) {
        const id = direction === 'incoming' ? reference.sourceId : reference.targetId, record = index.lookup(id);
        const item = create('li', null);
        item.append(create('span', reference.property + ': '));
        if (record && reference.resolved) item.append(entityButton(record));
        else item.append(create('span', message('unresolved') + ': ' + id));
        list.append(item);
      }
      container.append(list);
    }
  };
  const renderInspector = () => {
    const container = element('authoringFields'), block = workspace.getBlockById(blockId);
    const fields = authoringBlockFields(Blockly, workspace, blockId), record = index.lookup(selected);
    const questId = record?.kind === 'quest' ? record.id : record?.campaignRef;
    const quest = controller.project()?.semantics.quests.find(item => item.id === questId);
    const central = quest?.profile === 'structured-quest/v1';
    const project = controller.project(), service = project && (record?.kind === 'moduleInstance'
      || record?.kind === 'module' && project.semantics.modules.some(row => row.id === record.id && row.profile === SERVICE_MODULE_PROFILE)
      || project.semantics.nodes.some(row => row.id === selected && isProjectServiceEntry(row.entry)));
    const stamp = JSON.stringify([projectId, selected, blockId, fields, controller.editable(), block?.isEnabled(), index.references,
      central ? quest : null, central || service ? document.getElementById('projectJson').value : null]);
    // A refresh is not permission to erase an uncommitted field edit or focus.
    const owner = JSON.stringify([projectId, controller.dialogueId(), selected, blockId]);
    if (block === inspectorBlock && (stamp === inspectorStamp || owner === inspectorOwner && container.contains(document.activeElement))) return;
    if (block !== inspectorBlock && owner === inspectorOwner && container.contains(document.activeElement)) {
      // Replacement/undo may reuse IDs, but it cannot acknowledge an old draft
      // as an edit of the new block instance. Keep its text available to copy.
      failure(new Error('AUTHORING_STALE_FIELD: ' + document.activeElement.value));
    }
    inspectorStamp = stamp; inspectorOwner = owner; inspectorBlock = block;
    container.replaceChildren();
    element('authoringSelection').textContent = record ? describe(record) : block ? message('workspaceBlock') + ': ' + block.type : message('noSelection');
    element('authoringPermission').textContent = !controller.editable() ? message('readOnly') : !block ? message('noMapping') : '';
    element('authoringContextHelp').textContent = block ? block.getTooltip() : '';
    element('authoringEnabled').disabled = !block || !controller.editable();
    element('authoringEnabled').checked = Boolean(block?.isEnabled());
    if (service) {
      element('authoringPermission').textContent = message('serviceHelp');
      element('authoringContextHelp').textContent = message('serviceHelp');
      element('authoringEnabled').disabled = true;
      element('authoringPort').replaceChildren(); element('authoringAdd').disabled = true;
      try { renderServiceInspector({ projectUI, entityId: selected, container, document, report: failure,
        rebuild: () => { inspectorOwner = ''; renderInspector(); } }); }
      catch (error) { failure(error); container.append(create('p', message('campaignRepair'))); }
      renderReferences(); return;
    }
    if (central) {
      element('authoringPermission').textContent = message('campaignDraft');
      element('authoringContextHelp').textContent = message('campaignHelp');
      element('authoringPort').replaceChildren(); element('authoringAdd').disabled = true;
      try { renderCampaignInspector({ projectUI, questId, container, document, report: failure,
        rebuild: () => { inspectorOwner = ''; renderInspector(); } }); }
      catch (error) { failure(error); container.append(create('p', message('campaignRepair'))); }
      renderReferences(); return;
    }
    const fieldProjectId = projectId, fieldDialogueId = controller.dialogueId();
    if (block?.type === 'npc_campaign_transition') renderCampaignReference({ Blockly, workspace, block, projectUI, container, document, report: failure });
    for (const field of fields) {
      if (block.type === 'npc_campaign_transition' && ['QUEST_REF', 'TRANSITION_REF'].includes(field.name)) continue;
      const label = create('label', field.name), input = create(field.type === 'select' ? 'select' : 'input', null,
        { 'data-field-name': field.name, 'aria-label': field.name });
      if (field.type === 'select') {
        for (const option of field.options) input.append(create('option', option.label, { value: option.value }));
      } else {
        input.type = field.type;
        if (field.type === 'number') {
          if (field.minimum !== null) input.min = String(field.minimum);
          if (field.maximum !== null) input.max = String(field.maximum);
          input.step = field.precision > 0 ? String(field.precision) : 'any';
        }
      }
      if (field.type === 'checkbox') input.checked = field.value === 'TRUE'; else input.value = String(field.value);
      input.disabled = field.locked || !controller.editable();
      input.addEventListener('change', run(() => {
        // Resolve the currently selected block, not a field closure from an old project.
        if (workspace.getBlockById(blockId) !== block || fieldProjectId !== projectId || fieldDialogueId !== controller.dialogueId()) throw new Error('AUTHORING_STALE_FIELD');
        const result = editAuthoringField(workspace, controller.editable(), blockId, field.name,
          field.type === 'checkbox' ? input.checked ? 'TRUE' : 'FALSE' : input.value);
        if (!result.accepted) status(message('fieldRefused'));
        if (field.type === 'checkbox') input.checked = result.value === 'TRUE'; else input.value = String(result.value);
        return result.accepted;
      }));
      label.append(input); container.append(label);
    }
    renderReferences();
    const ports = element('authoringPort'); ports.replaceChildren(create('option', message('detached'), { value: '' }));
    for (const port of authoringBlockPorts(workspace, blockId)) {
      const option = create('option', port.name + (port.check ? ' [' + port.check.join(', ') + ']' : ''), { value: port.name });
      option.disabled = port.targetId !== null; ports.append(option);
    }
    element('authoringAdd').disabled = !controller.editable() || Boolean(record && record.dialogueId === null);
  };
  const showView = view => {
    if (!['dialogue', 'logic', ...(simulationAvailable ? ['test'] : [])].includes(view)) { status(message('simulationUnavailable')); return false; }
    activeView = view;
    for (const name of ['dialogue', 'logic', 'test']) {
      const tab = element('workspaceTab' + name), panel = element('workspace' + name);
      tab.setAttribute('aria-selected', String(name === view)); tab.tabIndex = name === view ? 0 : -1;
      panel.hidden = name !== view;
    }
    if (view === 'logic') resize();
    navigation(); return true;
  };
  const restoreNavigation = () => {
    try {
      const raw = browser.localStorage.getItem(NAVIGATION_KEY);
      if (raw === null || raw.length > 4096) return;
      const saved = JSON.parse(raw);
      if (saved?.version !== 1 || saved.projectId !== projectId || saved.dialogueId !== controller.dialogueId()) return;
      if (index.lookup(saved.selected)) selected = saved.selected;
      if (['dialogue', 'logic', ...(simulationAvailable ? ['test'] : [])].includes(saved.view)) activeView = saved.view;
      if (typeof saved.width === 'string' && /^\d{3}$/.test(saved.width) && Number(saved.width) >= 240 && Number(saved.width) <= 600) element('inspectorWidth').value = saved.width;
    } catch { /* Untrusted optional navigation hints cannot select a project or execute source. */ }
  };
  const selectEntity = run(async (id, showLogic = false) => {
    const record = index.lookup(id), before = controller.project()?.project.id, operation = ++token;
    if (!record) throw new Error('AUTHORING_ENTITY_UNAVAILABLE');
    if (record.dialogueId !== null && record.dialogueId !== controller.dialogueId()) {
      if (!await projectUI.selectDialogue(record.dialogueId)) return false;
    }
    if (operation !== token || before !== controller.project()?.project.id) throw new Error('AUTHORING_STALE_SELECTION');
    selected = id; blockId = index.lookup(id)?.blockId ?? null;
    const block = workspace.getBlockById(blockId);
    if (block?.select) block.select();
    if (showLogic) showView('logic');
    if (showLogic && block && workspace.centerOnBlock) workspace.centerOnBlock(block.id);
    refresh(); navigation(); return true;
  });
  const refresh = () => {
    const project = controller.project(), nextId = project?.project.id ?? null;
    index = authoringIndex(project, controller.dialogueId());
    const diagnostics = new Map([...index.diagnostics, ...controller.diagnostics()].map(issue =>
      [JSON.stringify([issue.severity, issue.code, issue.entityId, issue.property]), issue]));
    index.diagnostics = [...diagnostics.values()];
    if (nextId !== projectId) { projectId = nextId; selected = null; blockId = null; restoreNavigation(); }
    let record = index.lookup(selected);
    if (!record && workspace.getBlockById(blockId)) {
      record = index.records.find(item => item.blockId === blockId && item.dialogueId === controller.dialogueId());
      selected = record?.id ?? null;
    }
    if (!record || record.dialogueId !== null && record.dialogueId !== controller.dialogueId()) {
      if (record || !workspace.getBlockById(blockId)) {
        selected = index.lookup(index.graph.root)?.id ?? null; blockId = index.lookup(selected)?.blockId ?? null;
      }
    } else if (!workspace.getBlockById(blockId)) blockId = record.blockId;
    const dialogue = index.lookup(controller.dialogueId());
    element('authoringBreadcrumb').textContent = project ? project.project.name + ' / ' + (dialogue ? describe(dialogue) : message('noSelection')) : message('noProject');
    renderExplorer(); renderGraph(); renderDiagnostics(); renderInspector();
    creation.refresh();
    // Preserve the current tab through compilation; only the user changes it.
    for (const view of ['dialogue', 'logic', 'test']) {
      element('workspace' + view).hidden = view !== activeView;
      element('workspaceTab' + view).setAttribute('aria-selected', String(view === activeView));
      element('workspaceTab' + view).tabIndex = view === activeView ? 0 : -1;
    }
    document.documentElement.style.setProperty('--inspector-width', element('inspectorWidth').value + 'px');
  };
  document.querySelectorAll('[data-authoring-message]').forEach(node => { node.textContent = message(node.dataset.authoringMessage); });
  const kinds = element('authoringKind');
  for (const kind of ['all', ...Object.values(AUTHORING_KINDS), 'stage', 'objective', 'reward', 'transition', 'original', 'opaque']) kinds.append(create('option', message(kind), { value: kind }));
  const types = element('authoringBlockType');
  for (const type of Object.keys(Blockly.Blocks).sort()) types.append(create('option', type, { value: type }));
  element('authoringSearch').addEventListener('input', renderExplorer);
  kinds.addEventListener('change', renderExplorer);
  element('workspaceTabtest').disabled = !simulationAvailable;
  element('workspaceTabtest').setAttribute('aria-disabled', String(!simulationAvailable));
  for (const view of ['dialogue', 'logic', ...(simulationAvailable ? ['test'] : [])]) element('workspaceTab' + view).addEventListener('click', () => showView(view));
  element('workspaceTabs').addEventListener('keydown', event => {
    const tabs = ['dialogue', 'logic', ...(simulationAvailable ? ['test'] : [])].map(name => element('workspaceTab' + name));
    if (!tabs.includes(document.activeElement) || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1)
      : tabs[(tabs.indexOf(document.activeElement) + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    event.preventDefault(); showView(next.dataset.authoringView); next.focus();
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault(); element('projectExplorer').open = true; element('authoringSearch').focus();
    } else if (event.altKey && ['1', '2'].includes(event.key)) {
      event.preventDefault(); showView(event.key === '1' ? 'dialogue' : 'logic');
      element('workspaceTab' + activeView).focus();
    }
  });
  element('authoringShowLogic').addEventListener('click', () => {
    if (selected !== null) void selectEntity(selected, true);
    else showView('logic');
  });
  element('inspectorWidth').addEventListener('input', () => {
    document.documentElement.style.setProperty('--inspector-width', element('inspectorWidth').value + 'px'); resize(); navigation();
  });
  element('authoringEnabled').addEventListener('change', run(() => {
    const block = workspace.getBlockById(blockId);
    if (!block || !controller.editable()) throw new Error('AUTHORING_READ_ONLY');
    block.setEnabled(element('authoringEnabled').checked); return true;
  }));
  element('authoringAdd').addEventListener('click', run(() => {
    if (selected !== null && index.lookup(selected)?.dialogueId === null) throw new Error('AUTHORING_PORT_UNAVAILABLE');
    const port = element('authoringPort').value;
    const block = addAuthoringBlock(Blockly, workspace, controller.editable(), types.value, port ? { blockId, port } : null);
    blockId = block.id; selected = null;
    if (block.select) block.select();
    showView('logic'); renderInspector(); return true;
  }));
  refresh();
  return { refresh, selectEntity, showView,
    selection: () => ({ projectId, dialogueId: controller.dialogueId(), entityId: selected, blockId, view: activeView }),
    handleBlocklyEvent(event) {
      if (event?.type !== Blockly.Events.SELECTED) return;
      blockId = event.newElementId ?? null;
      selected = blockId === null ? null : index.records.find(record => record.blockId === blockId && record.dialogueId === controller.dialogueId())?.id ?? null;
      renderExplorer(); renderGraph(); renderInspector(); navigation();
    },
  };
}
