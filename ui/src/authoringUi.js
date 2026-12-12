/**
 * @fileoverview Task-oriented navigation and inspector over the single project authority.
 * The overview is read-only; field/connection edits use real Blockly events.
 * Test is enabled only when the host supplies the admitted simulation panel.
 */
import { AUTHORING_KINDS, authoringIndex, prepareAuthoringIndexAsync, searchAuthoring, authoringReferences } from './authoringModel.js';
import { catalogMessage } from './projectCatalogMessages.js';
import { getLocale, withLocale } from './i18n.js';
import { projectReadView } from './projectReadView.js';
import { authoringBlockFields, authoringBlockPorts, editAuthoringField, addAuthoringBlock } from './authoringBlocks.js';
import { authoringMessage as message } from './authoringMessages.js';
import { renderCampaignInspector } from './authoringCampaigns.js';
import { createProjectCreationUI } from './authoringCreation.js';
import { renderCampaignReference } from './authoringCampaignReferences.js';
import { renderServiceInspector } from './authoringServices.js';
import { SERVICE_MODULE_PROFILE } from '../../src/project/ServiceModule.ts';
import { installTree, treeIcon, treeOrder } from './authoringTree.js';
import { createAuthoringRows } from './authoringRows.js';
import { createAuthoringBumpPolicy } from './authoringBumpPolicy.js';
import { createAuthoringViewport } from './authoringViewport.js';

const NAVIGATION_KEY = 'starmade-npc-authoring.view-v1';

/** Attach accessible authoring controls; all rendering uses inert DOM text. */
export function createAuthoringUI({ Blockly, workspace, projectUI, document, browser = document.defaultView, resize = () => {}, simulationAvailable = false, onSelection = () => {} }) {
  const element = id => document.getElementById(id), controller = projectUI.controller;
  const bumpPolicy = createAuthoringBumpPolicy(Blockly, workspace);
  const viewport = createAuthoringViewport(Blockly, workspace);
  let index = authoringIndex(null, null), projectId = null, selected = null, blockId = null, activeView = 'logic', token = 0;
  let diagnosticStamp = '', inspectorStamp = '', inspectorOwner = '';
  let inspectorBlock = null;
  let panelRevision = 0, disposed = false;
  let indexRevision = 0, indexOwner = null, indexDialogue = null;
  const indexIsCurrent = () => indexOwner === null || typeof controller.authoringSnapshot === 'function'
    && controller.authoringSnapshot()?.project === indexOwner && controller.dialogueId() === indexDialogue;
  const explorerRows = createAuthoringRows(), graphRows = createAuthoringRows();
  const create = (tag, text, attributes = {}) => {
    const node = document.createElement(tag);
    if (text !== null) node.textContent = text;
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    return node;
  };
  const caption = record => record.label ?? message('missingText');
  const describe = record => message(record.kind) + ': ' + caption(record) + ' [' + record.id + ']';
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
  const restoreFocus = (container, before, targets) => {
    if (before.id) targets.get(before.id)?.focus({ preventScroll: true });
    container.scrollTop = before.top; container.scrollLeft = before.left;
  };
  const entityPanels = ['explorerResults', 'dialogueOverview', 'authoringDiagnostics', 'authoringReferences'].map(element);
  const tree = installTree(document, entityPanels[0]);
  const entityButtons = new WeakMap();
  // Only fully published panels can be updated in place. A foreign DOM edit
  // or interrupted paired render requires the normal reconciliation path.
  let selectionView = null;
  const observer = new browser.MutationObserver(() => { selectionView = null; });
  const panels = entityPanels.slice(0, 3);
  const watch = () => {
    for (const panel of panels) observer.observe(panel, { childList: true, subtree: true, attributes: true, characterData: true });
  };
  const viewKey = () => JSON.stringify([getLocale(), element('authoringSearch').value, element('authoringKind').value]);
  const published = () => {
    onSelection(index, selected, projectId, indexDialogue, blockId);
    if (indexOwner && index.graph.nodes.length >= 64 && !disposed) {
      selectionView = { selected, key: viewKey(), operation: controller.authoringSnapshot().operation };
      watch();
    }
  };
  const activateEntity = event => {
    const target = event.target;
    const button = (target instanceof browser.Element ? target : target.parentElement)?.closest('button');
    if (!button || button.disabled) return;
    const binding = entityButtons.get(button);
    if (!binding || binding.panel !== event.currentTarget || binding.projectId !== projectId
        || binding.dialogue !== controller.dialogueId() || !indexIsCurrent()) return;
    void selectEntity(binding.id);
  };
  for (const panel of entityPanels) panel.addEventListener('click', activateEntity);
  const entityButton = (panel, record, label, targets, extra) => {
    const button = create('button', label, { type: 'button', 'data-entity-id': record.id, title: record.id });
    // First DOM occurrence wins, including graph targets repeated as headings.
    // The map lives only for this render; arbitrary IDs never become selectors.
    if (targets) {
      if (!targets.has(record.id)) targets.set(record.id, button);
      else extra?.push([record.id, button]);
    }
    button.disabled = index.lookup(record.id) === null;
    button.setAttribute('aria-pressed', String(selected === record.id));
    // The immutable binding preserves the authored action even when markup is
    // changed. A cloned or moved button cannot act from another panel.
    entityButtons.set(button, { panel, projectId, dialogue: controller.dialogueId(), id: record.id });
    return button;
  };
  const renderRows = (renderer, container, models, build, before, restore, pacing) => {
    const publish = (result, focus) => {
      if (result === null) return false;
      if (renderer === explorerRows) tree.publish(projectId, selected, result.targets);
      if (result.changed) restore(container, focus, result.targets);
      return true;
    };
    const owner = JSON.stringify([projectId, controller.dialogueId()]);
    if (pacing) return renderer.prepare(container, owner, models, build, pacing)
      .then(commit => commit === null ? null : focus => publish(commit(), focus));
    return publish(renderer.render(container, owner, models, build), before);
  };
  const renderExplorer = (before = rememberFocus(element('explorerResults')), restore = restoreFocus, pacing = null) => {
    const container = element('explorerResults'), rows = searchAuthoring(index, element('authoringSearch').value, element('authoringKind').value);
    // Only actual DOM dependencies enter detached row descriptors. The full
    // records/references stay in the live index; this is no admission shortcut.
    const filtered = element('authoringSearch').value.trim() !== '' || element('authoringKind').value !== 'all';
    const models = rows.length ? treeOrder(rows, index, filtered).map(({ record, depth, count }) => record
      ? { key: record.id, id: record.id, label: describe(record), icon: treeIcon(record, workspace),
        caption: caption(record), depth, count, pressed: selected === record.id, disabled: index.lookup(record.id) === null }
      : { key: null, folder: true, caption: message('treeTexts'), icon: 'folder', depth, count })
      : [{ key: 'empty', empty: message(projectReadView(controller) ? 'noResults' : 'noProject') }];
    return renderRows(explorerRows, container, models, model => {
      const targets = new Map();
      if (model.empty) return { node: create('p', model.empty), targets };
      const node = create('li', null, { role: 'none' });
      const button = model.folder ? create('div', null, { tabindex: 0 }) : entityButton(container, model, model.label, targets);
      button.title = model.label ?? model.caption;
      button.setAttribute('aria-label', button.title);
      button.setAttribute('role', 'treeitem');
      if (!model.folder) button.setAttribute('aria-selected', String(model.pressed));
      button.setAttribute('aria-level', model.depth);
      button.style.setProperty('--depth', model.depth - 1);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const use = document.createElementNS(svg.namespaceURI, 'use');
      use.setAttribute('href', '#icon-' + model.icon);
      svg.setAttribute('class', 'glyph'); svg.setAttribute('aria-hidden', 'true'); svg.append(use);
      button.dataset.icon = model.icon;
      button.replaceChildren(create('i', null, { class: 'treeArrow', 'aria-hidden': 'true' }), svg, create('span', model.caption));
      if (model.count) {
        button.setAttribute('aria-expanded', 'true');
        button.append(create('small', model.count));
      }
      node.append(button);
      return { node, targets };
    }, before, restore, pacing);
  };
  const renderGraph = (before, restore, pacing = null) => {
    const container = element('dialogueOverview');
    const outgoing = new Map();
    for (const edge of index.graph.edges) {
      if (!outgoing.has(edge.from)) outgoing.set(edge.from, []);
      outgoing.get(edge.from).push(edge);
    }
    const chrome = ['root', 'disabled', 'opaque', 'unresolved', 'missingText'].map(message);
    const models = index.graph.nodes.map(record => ({ key: record.id, id: record.id, enabled: record.enabled,
      contentKind: record.contentKind, label: caption(record), root: record.id === index.graph.root,
      pressed: selected === record.id, disabled: index.lookup(record.id) === null, chrome,
      edges: (outgoing.get(record.id) ?? []).map(edge => {
        const target = index.lookup(edge.to);
        return { to: edge.to, enabled: edge.enabled, resolved: edge.resolved, edgeLabel: edge.label,
          targetId: target?.id ?? null, label: target ? caption(target) : null, pressed: selected === edge.to };
      }) }));
    if (!models.length) models.push({ key: 'empty', empty: message('noSelection') });
    return renderRows(graphRows, container, models, model => {
      const targets = new Map();
      if (model.empty) return { node: create('p', model.empty), targets };
      const record = model, extra = [];
      const item = create('li', null, { 'data-node-id': record.id }), title = create('h3', null);
      title.append(entityButton(container, record, model.label, targets)); item.append(title);
      if (model.root) item.append(create('p', message('root')));
      if (!record.enabled) item.append(create('p', message('disabled')));
      if (record.contentKind === 'opaque') item.append(create('p', message('opaque')));
      const edges = create('ul', null);
      for (const edge of model.edges) {
        const line = create('li', null, { 'data-edge-target': edge.to });
        line.append(create('span', (edge.edgeLabel ?? message('missingText')) + ' → '));
        if (edge.resolved && edge.targetId !== null) line.append(entityButton(container, { id: edge.targetId }, edge.label, targets, extra));
        else line.append(create('span', message('unresolved') + ': ' + edge.to));
        if (!edge.enabled) line.append(create('span', ' (' + message('disabled') + ')'));
        edges.append(line);
      }
      item.append(edges); return { node: item, targets, extra };
    }, before, restore, pacing);
  };
  const renderDiagnostics = (before, restore) => {
    const stamp = JSON.stringify([index.diagnostics, index.diagnostics.length ? selected : null]);
    if (stamp === diagnosticStamp) return;
    diagnosticStamp = stamp;
    const container = element('authoringDiagnostics'), fragment = document.createDocumentFragment(), targets = new Map();
    for (const diagnostic of index.diagnostics) {
      const line = create('li', null), record = index.lookup(diagnostic.entityId);
      const text = diagnostic.code + (diagnostic.property ? ': ' + diagnostic.property : '');
      if (record) line.append(entityButton(container, record, text, targets)); else line.append(create('span', text));
      fragment.append(line);
    }
    if (!index.diagnostics.length) fragment.append(create('li', message('noDiagnostics')));
    container.replaceChildren(fragment); restore(container, before, targets);
    container.hidden = !index.diagnostics.length;
    element('authoringDiagnosticCount').textContent = message('diagnostics') + ': ' + index.diagnostics.length;
  };
  // Read every panel's focus/scroll before changing any of their DOM. Restoring
  // after the complete render avoids forcing a large synchronous layout between
  // the explorer, graph, diagnostics and inspector. No row/data is omitted.
  const renderPanels = (after, pacing = null) => {
    observer.disconnect(); selectionView = null;
    const revision = ++panelRevision;
    explorerRows.cancel(); graphRows.cancel();
    const ids = ['explorerResults', 'dialogueOverview', 'authoringDiagnostics'];
    const before = ids.map(id => rememberFocus(element(id)));
    const deferred = [], restore = (...args) => deferred.push(args);
    if (pacing) {
      const owned = { yieldTask: pacing.yieldTask,
        current: () => !disposed && revision === panelRevision && pacing.current() };
      return (async () => {
        const explorer = await renderExplorer(before[0], restore, owned);
        if (explorer === null) return false;
        const graph = await renderGraph(before[1], restore, owned);
        if (graph === null || !owned.current()) return false;
        const creationCommit = await creation.prepare(owned);
        if (creationCommit === null || !owned.current()) return false;
        // Read current focus/scroll together, immediately before full publication.
        // Preparing detached rows cannot rewind a user's intervening scroll.
        const latest = ids.map(id => rememberFocus(element(id)));
        if (!creationCommit()) return false;
        if (!explorer(latest[0]) || !graph(latest[1])) return false;
        renderDiagnostics(latest[2], restore); renderInspector(); published(); after();
        for (const [container, position, targets] of deferred) {
          // A panel at the origin with no focus to repair can stay there via
          // native layout. Writing zeroes synchronously lays out all new rows.
          if (position.id || position.top !== 0 || position.left !== 0) restoreFocus(container, position, targets);
        }
        return true;
      })();
    }
    renderExplorer(before[0], restore); renderGraph(before[1], restore); renderDiagnostics(before[2], restore); renderInspector();
    published(); after();
    for (const args of deferred) restoreFocus(...args);
  };
  const referencePresentation = () => {
    const references = authoringReferences(index, selected);
    return Object.fromEntries(['incoming', 'outgoing'].map(direction => [direction, references[direction].map(reference => {
      const id = direction === 'incoming' ? reference.sourceId : reference.targetId, record = index.lookup(id);
      const navigable = Boolean(record && reference.resolved);
      return { id, property: reference.property, navigable, label: navigable ? describe(record) : null };
    })]));
  };
  const renderReferences = references => {
    const container = element('authoringReferences');
    container.replaceChildren();
    for (const direction of ['incoming', 'outgoing']) {
      container.append(create('h4', message(direction)));
      const list = create('ul', null);
      for (const reference of references[direction]) {
        const item = create('li', null);
        item.append(create('span', reference.property + ': '));
        if (reference.navigable) item.append(entityButton(container, { id: reference.id }, reference.label));
        else item.append(create('span', message('unresolved') + ': ' + reference.id));
        list.append(item);
      }
      container.append(list);
    }
  };
  const renderInspector = () => {
    const container = element('authoringFields'), block = workspace.getBlockById(blockId);
    const fields = authoringBlockFields(Blockly, workspace, blockId), record = index.lookup(selected);
    const questId = record?.kind === 'quest' ? record.id : record?.campaignRef;
    const project = projectReadView(controller), quest = project?.semantics.quests.find(item => item.id === questId);
    const central = quest?.profile === 'structured-quest/v1';
    const service = project && (record?.kind === 'moduleInstance'
      || record?.kind === 'module' && project.semantics.modules.some(row => row.id === record.id && row.profile === SERVICE_MODULE_PROFILE)
      || index.isServiceNode(selected));
    // Only complete displayed reference dependencies enter this presentation
    // stamp, including labels and duplicate/unresolved navigation. Business
    // guards and selected native block identity are still checked independently.
    const references = referencePresentation(), description = record ? describe(record) : null;
    const stamp = JSON.stringify([projectId, selected, blockId, fields, controller.editable(), block?.isEnabled(), references, description,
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
      renderReferences(references); return;
    }
    if (central) {
      element('authoringPermission').textContent = message('campaignDraft');
      element('authoringContextHelp').textContent = message('campaignHelp');
      element('authoringPort').replaceChildren(); element('authoringAdd').disabled = true;
      try { renderCampaignInspector({ projectUI, questId, container, document, report: failure,
        rebuild: () => { inspectorOwner = ''; renderInspector(); } }); }
      catch (error) { failure(error); container.append(create('p', message('campaignRepair'))); }
      renderReferences(references); return;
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
      if (field.type === 'number' && ['ITEM_TYPE', 'TYPE_ID', 'ITEM', 'REWARD_ITEM'].includes(field.name)) {
        const pick = create('button', catalogMessage('catalogue'), { type: 'button' });
        pick.disabled = input.disabled;
        pick.onclick = () => input.dispatchEvent(new document.defaultView.Event('catalog-pick', { bubbles: true }));
        container.append(pick);
      }
    }
    renderReferences(references);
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
      if (!element('split-right') && typeof saved.width === 'string' && /^\d{3}$/.test(saved.width) && Number(saved.width) >= 240 && Number(saved.width) <= 600) element('inspectorWidth').value = saved.width;
    } catch { /* Untrusted optional navigation hints cannot select a project or execute source. */ }
  };
  const updateSelection = () => {
    const view = selectionView;
    if (!view || !indexIsCurrent() || projectReadView(controller) !== indexOwner
        || view.operation !== controller.authoringSnapshot().operation || view.key !== viewKey() || observer.takeRecords().length) return false;
    selectionView = null;
    observer.disconnect();
    for (const rows of [explorerRows, graphRows]) rows.select(view.selected, selected);
    tree.reveal(selected);
    if (index.diagnostics.length) renderDiagnostics(rememberFocus(panels[2]), restoreFocus);
    withLocale(getLocale(), renderInspector);
    published(); navigation();
    return true;
  };
  const selectEntity = run(async (id, showLogic = false) => {
    if (!indexIsCurrent()) refresh();
    const record = index.lookup(id), before = projectReadView(controller)?.project.id, operation = ++token;
    if (!record) throw new Error('AUTHORING_ENTITY_UNAVAILABLE');
    if (record.dialogueId !== null && record.dialogueId !== controller.dialogueId()) {
      if (!await projectUI.selectDialogue(record.dialogueId)) return false;
    }
    if (operation !== token || before !== projectReadView(controller)?.project.id) throw new Error('AUTHORING_STALE_SELECTION');
    selected = id; blockId = index.lookup(id)?.blockId ?? null;
    const block = workspace.getBlockById(blockId);
    if (block?.select) block.select();
    if (showLogic) showView('logic');
    if (showLogic && block && workspace.centerOnBlock) workspace.centerOnBlock(block.id);
    if (!updateSelection()) { refresh(); navigation(); }
    return true;
  });
  const presentIndex = (project, nextIndex, owned, pacing) => {
    const nextId = project?.project.id ?? null;
    index = nextIndex; indexOwner = owned; indexDialogue = controller.dialogueId();
    const diagnostics = new Map([...index.diagnostics, ...controller.diagnostics()].map(issue =>
      [JSON.stringify([issue.severity, issue.code, issue.entityId, issue.property]), issue]));
    index.diagnostics = [...diagnostics.values()];
    if (nextId !== projectId) { projectId = nextId; selected = null; blockId = null; restoreNavigation(); }
    let record = index.lookup(selected);
    if (!record && workspace.getBlockById(blockId)) {
      record = index.lookupBlock(blockId);
      selected = record?.id ?? null;
    }
    if (!record || record.dialogueId !== null && record.dialogueId !== controller.dialogueId()) {
      if (record || !workspace.getBlockById(blockId)) {
        selected = index.lookup(index.graph.root)?.id ?? null; blockId = index.lookup(selected)?.blockId ?? null;
      }
    } else if (!workspace.getBlockById(blockId)) blockId = record.blockId;
    const dialogue = index.lookup(controller.dialogueId());
    element('authoringBreadcrumb').textContent = project ? project.project.name + ' / ' + (dialogue ? describe(dialogue) : message('noSelection')) : message('noProject');
    return renderPanels(() => {
      if (!pacing) creation.refresh();
      // Preserve the current tab through compilation; only the user changes it.
      for (const view of ['dialogue', 'logic', 'test']) {
        element('workspace' + view).hidden = view !== activeView;
        element('workspaceTab' + view).setAttribute('aria-selected', String(view === activeView));
        element('workspaceTab' + view).tabIndex = view === activeView ? 0 : -1;
      }
      const style = document.documentElement.style, width = element('inspectorWidth').value + 'px';
      // Compare the actual value and priority, not a remembered width. Avoid
      // no-op root style writes while still repairing a foreign declaration.
      if (style.getPropertyValue('--inspector-width') !== width || style.getPropertyPriority('--inspector-width') !== '')
        style.setProperty('--inspector-width', width);
    }, pacing);
  };
  const refresh = (pacing = null) => {
    selectionView = null;
    const revision = ++indexRevision;
    panelRevision++; explorerRows.cancel(); graphRows.cancel();
    bumpPolicy.refresh();
    const project = projectReadView(controller), dialogueId = controller.dialogueId();
    const snapshotPort = controller.authoringSnapshot;
    const source = typeof snapshotPort === 'function' ? Reflect.apply(snapshotPort, controller, []) : null;
    const owned = project && source?.project === project && source.dialogueId === dialogueId;
    // Foreign/older presentation hosts keep their synchronous contract. Merely
    // freezing a caller object is not provenance for asynchronous admission.
    if (!pacing || !owned) return presentIndex(project, authoringIndex(project, dialogueId), owned ? project : null, pacing);
    const current = () => {
      if (disposed || revision !== indexRevision || !pacing.current() || controller.authoringSnapshot !== snapshotPort
          || projectReadView(controller) !== project || controller.export() !== source.original) return false;
      const actual = Reflect.apply(snapshotPort, controller, []);
      return actual?.project === project && actual.original === source.original
        && actual.dialogueId === dialogueId && actual.operation === source.operation && controller.dialogueId() === dialogueId;
    };
    const stale = new Error('AUTHORING_STALE_READ');
    const guarded = { current, yieldTask: async () => {
      if (!current()) throw stale;
      await pacing.yieldTask();
      if (!current()) throw stale;
    } };
    return (async () => {
      if (!current()) return false;
      try {
        const prepared = await prepareAuthoringIndexAsync(source.original, dialogueId, guarded.yieldTask, project);
        if (!current()) return false;
        // Detached panel/form work can retire at a later host yield. Join that
        // promise inside this boundary so only this owner's exact stale marker
        // becomes a normal cancellation; foreign failures still propagate.
        return await presentIndex(project, prepared, project, guarded);
      } catch (error) { if (error === stale) return false; throw error; }
    })();
  };
  document.querySelectorAll('[data-authoring-message]').forEach(node => { node.textContent = message(node.dataset.authoringMessage); });
  const kinds = element('authoringKind');
  for (const kind of ['all', ...Object.values(AUTHORING_KINDS), 'stage', 'objective', 'reward', 'transition', 'original', 'opaque']) kinds.append(create('option', message(kind), { value: kind }));
  const types = element('authoringBlockType');
  for (const type of Object.keys(Blockly.Blocks).sort()) types.append(create('option', type, { value: type }));
  // A filter can supersede a pending paired preparation after the business
  // index changes. Publish both current panels, not a new explorer/old graph.
  const filterExplorer = () => {
    indexRevision++;
    // If authority changed during a read, never filter/publish an old index as
    // current. Explicit synchronous controls retain their checked read contract.
    if (!indexIsCurrent()) return refresh();
    return renderPanels(navigation);
  };
  element('authoringSearch').placeholder = message('ribFind');
  element('authoringSearch').addEventListener('input', filterExplorer);
  kinds.addEventListener('change', filterExplorer);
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
    bumpPolicy.refresh();
    blockId = block.id; selected = null;
    if (block.select) block.select();
    showView('logic'); renderInspector(); return true;
  }));
  refresh();
  return { refresh, selectEntity, showView, dispose() {
    for (const panel of entityPanels) panel.removeEventListener('click', activateEntity);
    observer.disconnect(); selectionView = null;
    tree.dispose(); disposed = true; indexRevision++; indexOwner = null; panelRevision++; explorerRows.cancel(); graphRows.cancel(); creation.dispose(); bumpPolicy.dispose(); viewport.dispose();
  },
    selection: () => ({ projectId, dialogueId: controller.dialogueId(), entityId: selected, blockId, view: activeView }),
    handleBlocklyEvent(event) {
      bumpPolicy.refresh();
      if (event?.type !== Blockly.Events.SELECTED) return;
      if (!indexIsCurrent()) refresh();
      blockId = event.newElementId ?? null;
      selected = blockId === null ? null : index.lookupBlock(blockId)?.id ?? null;
      if (!updateSelection()) renderPanels(navigation);
    },
  };
}
