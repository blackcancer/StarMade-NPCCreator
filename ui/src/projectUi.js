import { authoringMessage } from './authoringMessages.js';
import { buildSample, sampleNames } from './projectExamples.js';
/** Durable project workflow for the default browser; no game/network/Java execution. */
import { createProjectEditor } from './projectEditor.js';
import { createBrowserProjectStore } from './projectBrowserStore.js';
import { createProjectResources } from './projectResources.js';
import { createRecoveryStore, validateRecoveryRecord } from './recoveryStore.js';
import { importProjectWorkspace } from './projectWorkspace.js';
import { importProjectLua } from '../../src/project/ProjectLuaImport.ts';
import { loadNpcProject, prepareNpcProjectLoadAsync, serializeNpcProject, projectDialogueIR, projectSemanticSnapshot } from '../../src/project/NpcProject.ts';
import { compileProjectPackage } from '../../src/project/ProjectPackage.ts';
import { DIALOGUE_SQL_READ_BATCH_OPTIONS } from '../../src/core/DialogueIR.ts';
import { decodeSimulationScenario } from '../../src/simulation/ScenarioInput.ts';
import { forkNpcProject } from '../../src/project/ProjectFork.ts';
import { PROJECT_LIMITS, assertProjectJson } from '../../src/project/ProjectSchema.ts';
import { validateProjectCheckpoint } from '../../src/project/ProjectSession.ts';
import { migrateServiceModuleInstances } from '../../src/project/ServiceRevision.ts';
import { projectBackup, validateProjectBundle, PROJECT_BUNDLE_LIMITS } from '../../src/project/ProjectBundle.ts';
import { examples } from './examples/index.js';
import { localizeWorkspaceState, localizeDiagnostic, getLocale } from './i18n.js';
import { projectMessage as message } from './projectMessages.js';
import { catalogMessage } from './projectCatalogMessages.js';
import { createProjectCapture } from './projectCapture.js';
import { assertProjectMigrationRequest, compileProjectMigration } from './projectMigration.js';
import { projectBlocklyProjectionAsync } from './projectProjection.js';
import { PROJECT_PACED_BYTES } from '../../src/project/ProjectWork.ts';
import { createProjectDraftView } from './projectDraftView.js';
import { projectTextReportFromAdmitted, updateProjectText } from '../../src/project/ProjectTexts.ts';
import { createProjectUiLifetime } from './projectUiLifetime.js';
import { createProjectTaskScheduling } from './projectTasks.js';
import { installProjectJsonEditor } from './projectJsonEditor.js';

const LAST_PROJECT = 'starmade-npc-project.last-v1';
const targets = Object.freeze({ engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 });

export function createProjectUI({ Blockly, workspace, regenerate, browser = window, document = browser.document, onView = () => {}, settlePublication = async () => {}, publicationPending = () => false, jsonEditorView }) {
  const tasks = createProjectTaskScheduling(browser);
  const lifetime = createProjectUiLifetime({ schedule: tasks.schedule, cancel: tasks.cancel });
  const jsonEditor = installProjectJsonEditor(browser, document, jsonEditorView);
  const element = id => { lifetime.assertActive(); return document.getElementById(id); };
  const listen = (id, type, handler) => lifetime.listen(element(id), type, handler);
  const allocate = () => 'business-' + browser.crypto.randomUUID();
  const yieldTask = lifetime.yieldTask;
  const store = createBrowserProjectStore({ browser, indexedDB: browser.indexedDB, yieldTask }), legacyStore = createRecoveryStore(browser.indexedDB);
  const resources = createProjectResources(browser.indexedDB);
  const captureService = createProjectCapture({ Blockly, browser });
  const migrationService = createProjectCapture({ Blockly, browser,
    validate: assertProjectMigrationRequest, compile: compileProjectMigration });
  const projectionService = createProjectCapture({ Blockly, browser });
  let importRevision = 0, projectionRevision = 0, storeRetirement = null;
  const retireImports = () => { importRevision++; migrationService.cancel(); projectionService.cancel(); };
  const draftView = createProjectDraftView();
  const privateOriginals = new WeakSet();
  let epoch = 0, fileToken = 0, legacy = false, pending = null, originals = null, history = [], savedRows = [], jsonDirty = false;
  let jsonBase = null, lastView = null, pendingCapture = null;
  const name = () => element('scriptName').value || 'my-npc';
  const status = key => { element('projectStatus').textContent = message(key); };
  const failure = error => { if (lifetime.active()) element('projectStatus').textContent = message('failure') + ': ' + localizeDiagnostic(String(error.message)); };
  const download = (contents, filename, type = 'application/json') => {
    lifetime.assertActive();
    const url = browser.URL.createObjectURL(contents instanceof browser.Blob ? contents : new browser.Blob([contents], { type }));
    try { const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); }
    finally { browser.URL.revokeObjectURL(url); }
  };
  const confirmation = () => browser.confirm(message('replace'));
  const retainCheckpoint = (record, projectId) => {
    lifetime.assertActive();
    try { validateProjectCheckpoint(record, projectId); }
    catch (error) {
      // Unknown envelopes still have the bounded raw-export path. A validated
      // history envelope is not a single project: each snapshot has its own budget.
      assertProjectJson(record);
      originals = new browser.Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
      throw error;
    }
    // Retain the checked snapshots for on-demand export. A 20-entry envelope
    // can exceed the JS string limit even though every entry fits individually.
    const { history, ...fields } = record;
    originals = () => {
      const entries = Object.entries(fields).map(([key, value]) => '  ' + JSON.stringify(key) + ': ' + JSON.stringify(value));
      const parts = ['{\n', entries.join(',\n'), ',\n  "history": ['];
      history.forEach((source, index) => {
        parts.push(index === 0 ? '\n    ' : ',\n    ', JSON.stringify(source));
      });
      parts.push(history.length === 0 ? ']\n}' : '\n  ]\n}');
      return new browser.Blob(parts, { type: 'application/json' });
    };
  };
  const protectJson = () => {
    if (!jsonDirty) return true;
    if (!browser.confirm(message('jsonBackup'))) return false;
    download(element('projectJson').value, 'unapplied-project-draft.json');
    return true;
  };
  const downloadBackup = async (raw, filename, guard = () => {}) => {
    const loaded = loadNpcProject(raw);
    if (!loaded.project) throw new Error('PROJECT_RESOURCE_DOCUMENT_INVALID');
    const project = loaded.project;
    if (!project.semantics.resources.length) { download(raw, filename + '.npc-project.json'); return true; }
    if (project.semantics.resources.some(row => row.private) && !browser.confirm(catalogMessage('privateExport'))) return false;
    const entries = await resources.entries(project);
    guard();
    download(JSON.stringify(projectBackup(project, entries)), filename + '.npc-backup.json'); return true;
  };
  const controller = createProjectEditor({ Blockly, workspace, store, targets, allocate, settlePublication, publicationPending,
    yieldTask,
    projectProjection: (project, dialogueId, allocate, guardedYield) => {
      const before = epoch, file = fileToken, owner = controller.operationToken(), json = element('projectJson').value;
      const current = () => {
        lifetime.assertActive();
        if (epoch !== before || fileToken !== file || controller.operationToken() !== owner || element('projectJson').value !== json)
          throw new Error('PROJECT_EDITOR_STALE_OPERATION');
      };
      return projectBlocklyProjectionAsync(Blockly, project, dialogueId, allocate, request => {
        current(); const allocationPrefix = allocate(); current();
        return projectionService.capture({ ...request, allocationPrefix, locale: getLocale() }, ++projectionRevision);
      }, async () => { await guardedYield(); current(); });
    },
    saveNavigation: (projectId, dialogueId) => store.remember(projectId, dialogueId),
    manualCheckpoint: async snapshot => {
      if (!browser.confirm(message('manualBackup'))) return { current: snapshot.current, confirmed: false };
      if (!await downloadBackup(snapshot.current, snapshot.projectId + '.manual-backup')) return { current: snapshot.current, confirmed: false };
      status('manualSaved'); return { current: snapshot.current, confirmed: true };
    }, report: state => {
      if (state && lifetime.active()) {
        element('projectStatus').textContent = state.problem ? message('unavailable') + ': ' + String(state.problem.message)
          : message(state.unsaved ? 'unsaved' : 'stored');
      }
    } });

  const options = (select, entries, selected) => {
    // Inspect the actual complete control, not a remembered render fingerprint.
    // Preserve DOM identity when autosave acknowledges unchanged business rows.
    const current = select.children;
    if (current.length !== entries.length || entries.some(([value, label], index) =>
      current[index].tagName !== 'OPTION' || current[index].value !== value || current[index].textContent !== label)) {
      select.replaceChildren();
      for (const [value, label] of entries) {
        const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option);
      }
    }
    if (selected !== undefined && select.value !== selected) select.value = selected;
  };
  const updateValue = (input, value) => { if (input.value !== value) input.value = value; };
  const refreshView = (resetJson = false) => {
    if (!lifetime.active()) return;
    const project = controller.projectView();
    if (!project) return;
    const selected = controller.dialogueId(), raw = controller.export();
    const editable = controller.editable(), diagnostics = controller.diagnostics();
    options(element('projectDialogue'), project.semantics.dialogues.map(dialogue => [dialogue.id, dialogue.name]), selected);
    if (pendingCapture === null) updateValue(element('scriptName'), project.semantics.dialogues.find(dialogue => dialogue.id === selected)?.name ?? project.project.name);
    updateValue(element('projectExportLocale'), project.semantics.dialogueLocale);
    // Never erase an in-progress JSON edit just because autosave/compile finished.
    if (resetJson || (!jsonDirty && document.activeElement !== element('projectJson'))) updateValue(element('projectJson'), raw);
    element('projectViewWarning').hidden = editable;
    element('blocklyDiv').setAttribute('aria-disabled', String(!editable));
    element('blocklyDiv').style.pointerEvents = editable ? '' : 'none';
    const diagnosticText = JSON.stringify(diagnostics, null, 2), diagnosticElement = element('projectDiagnostics');
    if (diagnosticElement.textContent !== diagnosticText) diagnosticElement.textContent = diagnosticText;
    try { browser.localStorage.setItem(LAST_PROJECT, JSON.stringify({ projectId: project.project.id, dialogueId: selected })); }
    catch { /* Metadata is optional; the authoritative project export remains usable. */ }
    // Autosave acknowledgement is not a new business/view snapshot. Compare
    // complete bytes and the actual workspace, including unapplied JSON state;
    // never replace the admission guard with a partial dependency fingerprint.
    const stamp = [epoch, selected, raw, jsonDirty, jsonBase, element('projectJson').value,
      legacy, JSON.stringify(Blockly.serialization.workspaces.save(workspace)), JSON.stringify(diagnostics)];
    if (lastView === null || stamp.some((value, index) => value !== lastView[index])) { lastView = stamp; return onView(); }
  };
  const save = checkpoint => lifetime.track(async () => { status('saving'); try { await controller.save(checkpoint); document.dispatchEvent(new browser.Event("npc-saved")); } finally { await refreshView(); } });
  const finish = async result => {
    lifetime.assertActive();
    if (result.opened) { jsonDirty = false; legacy = false; pending = null; element('pendingProject').hidden = true; epoch++; await refreshView(true); regenerate(); await save(false).catch(failure); }
    else if (result.readOnly) { status('preserved'); element('projectDiagnostics').textContent = JSON.stringify(result.diagnostics, null, 2); }
    return result.opened;
  };
  const open = async (raw, selected, confirm = confirmation, restore = false, originalBlob, migrations = [], restoreHistory = false, ownedRead) => {
    lifetime.assertActive();
    retireImports();
    originals = originalBlob ?? new browser.Blob([raw], { type: 'application/json' });
    if (jsonDirty && raw !== element('projectJson').value && !protectJson()) return false;
    pendingCapture = null; captureService.cancel();
    return finish(await controller.open(raw, selected, confirm, restore, migrations, restoreHistory, ownedRead));
  };
  const chooseProject = async (raw, originalBlob = new browser.Blob([raw], { type: 'application/json' })) => {
    lifetime.assertActive();
    retireImports();
    const revision = importRevision, before = epoch, file = fileToken, owner = controller.operationToken();
    const view = JSON.stringify(Blockly.serialization.workspaces.save(workspace)), json = element('projectJson').value;
    const owns = () => {
      lifetime.assertActive();
      if (revision !== importRevision || epoch !== before || fileToken !== file || controller.operationToken() !== owner)
        throw new Error('PROJECT_EDITOR_STALE_OPERATION');
    };
    const current = () => {
      owns();
      if (element('projectJson').value !== json || JSON.stringify(Blockly.serialization.workspaces.save(workspace)) !== view)
        throw new Error('PROJECT_EDITOR_STALE_OPERATION');
    };
    const loaded = typeof raw === 'string' && raw.length > PROJECT_PACED_BYTES
      ? await prepareNpcProjectLoadAsync(raw, async () => { await yieldTask(); owns(); }) : loadNpcProject(raw);
    current();
    if (!loaded.project) return open(raw, '', confirmation, false, originalBlob);
    const dialogues = loaded.project.semantics.dialogues;
    if (dialogues.length <= 1) return open(raw, dialogues[0]?.id ?? null, confirmation, false, originalBlob, [], false, loaded.project);
    pending = { raw, originalBlob, ownedRead: loaded.project }; originals = originalBlob;
    options(element('pendingDialogue'), [['', message('choose')], ...dialogues.map(dialogue => [dialogue.id, dialogue.name])], '');
    element('pendingProject').hidden = false; status('selectDialogue'); return false;
  };
  const fromWorkspace = async (raw, displayName, confirm = confirmation, locale = 'en', originalBlob = new browser.Blob([raw], { type: 'application/json' }), summary = '') => {
    lifetime.assertActive();
    retireImports();
    if (raw.length > PROJECT_PACED_BYTES) {
      const revision = importRevision, before = epoch, file = fileToken, owner = controller.operationToken();
      const view = JSON.stringify(Blockly.serialization.workspaces.save(workspace)), json = element('projectJson').value;
      const owns = () => {
        lifetime.assertActive();
        if (revision !== importRevision || epoch !== before || fileToken !== file || controller.operationToken() !== owner)
          throw new Error('PROJECT_EDITOR_STALE_OPERATION');
      };
      const current = () => {
        owns();
        if (element('projectJson').value !== json
            || JSON.stringify(Blockly.serialization.workspaces.save(workspace)) !== view)
          throw new Error('PROJECT_EDITOR_STALE_OPERATION');
      };
      const request = { operation: 'migration', workspace: raw, name: displayName,
        targets: JSON.stringify(targets), allocationPrefix: allocate(), locale: getLocale(), exportLocale: locale };
      current();
      const result = await migrationService.capture(request, revision);
      if (result === null) return false;
      current();
      if (result.error) throw new Error(result.error);
      const loaded = await prepareNpcProjectLoadAsync(result.project, async () => { await yieldTask(); owns(); });
      current();
      // Transport completion is not admission. Retain the exact authored source
      // before the normal editor semantic/projection/service/storage boundaries.
      if (!loaded.project || !loaded.project.preservation.originals.some(row => row.kind === 'workspace' && row.source === raw))
        throw new Error('INVALID_MIGRATION_RESULT');
      return open(result.project, loaded.project.semantics.dialogues[0].id, confirm, false, originalBlob, [], false, loaded.project);
    }
    const migrated = importProjectWorkspace(Blockly, raw, displayName, targets, allocate);
    const project = locale === 'en' ? migrated.project : { ...migrated.project, semantics: { ...migrated.project.semantics, dialogueLocale: locale,
      texts: migrated.project.semantics.texts.map(text => ({ ...text, values: { [locale]: text.values.en } })) } };
    if (summary) project.presentation.navigation.description = summary;
    return open(serializeNpcProject(project), project.semantics.dialogues[0].id, confirm, false, originalBlob);
  };
  const loadExample = async (key, confirm = confirmation) => {
    if (Object.hasOwn(sampleNames, key)) {
      const project = buildSample(key, targets, allocate, getLocale());
      return open(serializeNpcProject(project), project.semantics.dialogues[0].id, confirm);
    }
    if (!Object.hasOwn(examples, key)) throw new Error('PROJECT_UNKNOWN_EXAMPLE');
    const state = localizeWorkspaceState(examples[key]);
    return fromWorkspace(JSON.stringify(state), key, confirm, getLocale(), undefined, state.blocks.blocks[0].fields.TEXT ?? authoringMessage('guildSummary'));
  };
  const refreshSaved = async () => {
    const rows = await store.list(); lifetime.assertActive(); savedRows = rows.map(row => row.key);
    options(element('savedProjects'), rows.map((row, index) => {
      const loaded = typeof row.record?.current === 'string' ? loadNpcProject(row.record.current) : null;
      return [String(index), loaded?.project?.project.name ?? String(row.key)];
    }));
    if (!savedRows.length) status('noSaved');
    return rows;
  };
  const run = action => async (...args) => { try { return await lifetime.track(() => action(...args)); } catch (error) { failure(error); return false; } };
  const onFileLoad = run(readFileEvent);
  // One selection route for explorer, graph, references and the legacy selector.
  const selectDialogue = run(async dialogueId => {
    if (!protectJson()) { element('projectDialogue').value = controller.dialogueId(); return false; }
    captureService.cancel();
    await controller.select(dialogueId); jsonDirty = false; legacy = false; epoch++; await refreshView(true); regenerate();
    // Regenerating a verified view can append presentation/provenance. Persist
    // that authority through the normal guarded store, not only its next edit.
    await save(false).catch(failure);
    return true;
  });
  const exportOriginal = () => {
    if (jsonDirty) { download(element('projectJson').value, 'unapplied-project-draft.json'); return true; }
    if (originals) {
      // A retained backup can contain private bytes even when admission failed
      // or its untrusted metadata declares them public. Do not bypass consent
      // through the lossless original-export route.
      if (privateOriginals.has(originals) && !browser.confirm(catalogMessage('privateExport'))) return false;
      download(typeof originals === 'function' ? originals() : originals, 'retained-original'); return true;
    }
    const project = controller.projectView(), original = project?.preservation.originals[0];
    if (!original) throw new Error('PROJECT_NO_ORIGINAL');
    download(original.source, project.project.id + '.original.' + (original.kind === 'lua' ? 'lua' : 'json'), 'text/plain'); return true;
  };
  const exportProject = () => {
    const raw = controller.export(), project = controller.projectView();
    if (!project.semantics.resources.length) { download(raw, project.project.id + '.npc-project.json'); return true; }
    const before = epoch;
    return downloadBackup(raw, project.project.id, () => {
      if (epoch !== before || controller.export() !== raw) throw new Error('PROJECT_EDITOR_STALE_OPERATION');
    });
  };
  const exportPackage = run(() => {
    element('projectDependencies').textContent = '';
    if (jsonDirty) throw new Error('PROJECT_PACKAGE_UNAPPLIED_JSON');
    const draft = businessDraft(true), result = compileProjectPackage(draft.project, controller.dialogueId(), undefined, DIALOGUE_SQL_READ_BATCH_OPTIONS);
    element('projectDependencies').textContent = JSON.stringify(result.dependencies, null, 2);
    element('projectDiagnostics').textContent = JSON.stringify(result.diagnostics, null, 2);
    if (!result.package) throw new Error('PROJECT_PACKAGE_BLOCKED');
    download(JSON.stringify(result.package, null, 2) + '\n', 'npc-scripts.native-package.json');
    status('packageNotice'); return true;
  });
  const duplicate = run(async mode => {
    const project = controller.projectView();
    if (!project) throw new Error('PROJECT_EDITOR_NO_PROJECT');
    if (!browser.confirm(message(mode === 'preserve' ? 'forkPreserveWarning' : 'forkRemapWarning'))) return false;
    const projectIds = new Map();
    const progression = mode === 'preserve' ? { mode } : { mode, namespaces: project.semantics.namespaces.map(item => {
      if (!projectIds.has(item.projectId)) projectIds.set(item.projectId, 'npc_' + browser.crypto.randomUUID().replaceAll('-', ''));
      return { ...item, projectId: projectIds.get(item.projectId) };
    }) };
    const copy = forkNpcProject(project, { identity: { id: allocate(), name: project.project.name }, acknowledged: true, progression });
    return open(serializeNpcProject(copy), controller.dialogueId(), () => true);
  });

  listen('projectFile', 'change', event => void onFileLoad(event));
  listen('projectDialogue', 'change', () => void selectDialogue(element('projectDialogue').value));
  listen('pendingOpen', 'click', run(async () => {
    if (!pending || !element('pendingDialogue').value) throw new Error('PROJECT_EDITOR_DIALOGUE_SELECTION_REQUIRED');
    if (await open(pending.raw, element('pendingDialogue').value, confirmation, false, pending.originalBlob, [], false, pending.ownedRead)) element('pendingProject').hidden = true;
  }));
  listen('projectExport', 'click', run(exportProject));
  listen('projectExportPackage', 'click', exportPackage);
  listen('projectOriginal', 'click', run(exportOriginal));
  listen('projectCheckpoint', 'click', run(() => save(true)));
  listen('projectForkPreserve', 'click', () => void duplicate('preserve'));
  listen('projectForkRemap', 'click', () => void duplicate('remap'));
  for (const direction of ['undo', 'redo']) listen('project' + (direction === 'undo' ? 'Undo' : 'Redo'), 'click', run(async () => {
    if (!protectJson()) return;
    captureService.cancel();
    if (await controller[direction]()) { jsonDirty = false; epoch++; legacy = false; await refreshView(true); regenerate(); await save(false); }
  }));
  listen('projectRefresh', 'click', run(refreshSaved));
  listen('projectOpenSaved', 'click', run(async () => {
    const key = savedRows[Number(element('savedProjects').value)];
    if (key === undefined) throw new Error('PROJECT_NO_SAVED_SELECTION');
    const record = await store.readRaw(key);
    retainCheckpoint(record, key);
    await chooseProject(record.current, originals);
  }));
  listen('projectHistoryLoad', 'click', run(async () => {
    const record = await controller.history(); history = record?.history ?? [];
    options(element('projectHistory'), history.map((raw, index) => [String(index), String(index + 1)]));
  }));
  listen('projectHistoryRestore', 'click', run(async () => {
    const raw = history[Number(element('projectHistory').value)];
    if (typeof raw !== 'string') throw new Error('PROJECT_NO_HISTORY_SELECTION');
    await open(raw, controller.dialogueId(), confirmation, false, undefined, [], true);
  }));
  listen('projectJsonApply', 'click', run(() => chooseProject(element('projectJson').value)));
  listen('projectJson', 'input', () => {
    if (!jsonDirty) jsonBase = controller.projectView() ? controller.export() : null;
    jsonDirty = true; epoch++; controller.invalidate(); captureService.cancel(); retireImports(); onView();
  });
  listen('projectExportLocale', 'change', run(async () => {
    const project = controller.projectView(), locale = element('projectExportLocale').value;
    // Native blur can repeat an already applied change. Reopening the same
    // locale would discard a newer inspector draft and create a false edit.
    if (locale === project.semantics.dialogueLocale) return;
    const next = { ...project, semantics: { ...project.semantics, dialogueLocale: locale } };
    await open(serializeNpcProject(next), controller.dialogueId());
  }));
  listen('projectCompatibility', 'click', run(() => {
    controller.compileLegacy(); legacy = true; status('compatibilityWarning'); onView(); regenerate();
  }));

  async function readFileEvent(event) {
    const file = event.target.files?.[0];
    if (!file) return false;
    // Release the selection before asynchronous I/O so selecting the same file
    // again emits a change even while its earlier read is still pending.
    event.target.value = '';
    const token = ++fileToken, before = epoch;
    retireImports();
    try {
      // Larger resource envelopes have an explicit suffix. Ordinary document,
      // workspace and Lua files retain their original, smaller import budget.
      const backupFile = /\.npc-backup\.json$/i.test(file.name);
      if (file.size > (backupFile ? PROJECT_BUNDLE_LIMITS.bytes : PROJECT_LIMITS.bytes)) throw new Error(message('fileLimit'));
      const bytes = await file.arrayBuffer();
      if (token !== fileToken || epoch !== before) throw new Error('PROJECT_EDITOR_STALE_OPERATION');
      originals = new browser.Blob([bytes], { type: file.type });
      if (backupFile) privateOriginals.add(originals);
      let raw;
      try { raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
      catch { throw new Error(message('invalidUtf8')); }
      let value;
      try { value = JSON.parse(raw); } catch { /* Lua or invalid JSON is retained below. */ }
      if (value?.format === 'npc-project-backup') privateOriginals.add(originals);
      if (/\.lua$/i.test(file.name)) {
        const imported = importProjectLua(raw, file.name, targets, allocate);
        return await open(serializeNpcProject(imported.project), imported.project.semantics.dialogues[0].id, confirmation, false, originals);
      }
      if (!/\.json$/i.test(file.name)) throw new Error('IMPORT_TYPE: Select a Lua or JSON file.');
      if (backupFile && value?.format !== 'npc-project-backup') throw new Error('PROJECT_INVALID_BUNDLE');
      if (value?.format === 'npc-project-backup') {
        const loaded = loadNpcProject(value.document);
        if (!loaded.project) throw new Error('PROJECT_INVALID_BUNDLE_DOCUMENT');
        const includePrivate = !loaded.project.semantics.resources.some(row => row.private) || browser.confirm(catalogMessage('privateImport'));
        if (!includePrivate) return false;
        const admitted = await validateProjectBundle(value, includePrivate);
        if (token !== fileToken || epoch !== before) throw new Error('PROJECT_EDITOR_STALE_OPERATION');
        await resources.save(admitted.project, value.entries, includePrivate);
        if (token !== fileToken || epoch !== before) throw new Error('PROJECT_EDITOR_STALE_OPERATION');
        // Resource import deliberately does not persist a trusted catalogue
        // fingerprint. Only an independent source-config import does that.
        return await chooseProject(serializeNpcProject(admitted.project), originals);
      }
      if (value?.format === 'npc-project' || !value?.blocks) return await chooseProject(raw, originals);
      return await fromWorkspace(raw, file.name, confirmation, 'en', originals);
    } catch (error) { failure(error); return false; }
  }

  // Inspector edits share the existing recoverable JSON draft, not a second
  // business store. Include the actual workspace to reject edits before capture.
  const businessDraftSource = () => {
    lifetime.assertActive();
    const current = controller.projectView();
    if (!current || legacy) throw new Error('AUTHORING_BUSINESS_UNAVAILABLE');
    const selected = controller.dialogueId(), editable = controller.editable();
    const view = JSON.stringify(Blockly.serialization.workspaces.save(workspace));
    if (editable && JSON.stringify(current.presentation.workspaces[selected]) !== view)
      throw new Error('AUTHORING_UNCAPTURED_WORKSPACE');
    const currentRaw = controller.export();
    if (jsonDirty && jsonBase !== currentRaw) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
    const raw = jsonDirty ? element('projectJson').value : currentRaw;
    const parts = [epoch, selected, currentRaw, raw, view, jsonDirty, jsonBase, editable];
    return { current, raw, parts };
  };
  const businessDraft = (readOnly = false) => {
    const { current, raw, parts } = businessDraftSource();
    const loaded = readOnly ? draftView.view(raw, parts) : draftView.read(raw, parts);
    if (!loaded.project || loaded.project.project.id !== current.project.id) throw new Error('AUTHORING_INVALID_BUSINESS_DRAFT');
    return { project: loaded.project, diagnostics: loaded.diagnostics, dirty: jsonDirty, stamp: loaded.stamp };
  };

  return {
    duplicate, selectDialogue, exportPackage, resources, homeRows: refreshSaved, homeIndex: key => savedRows.indexOf(key),
    businessDraft,
    /** Prewarm complete exact-byte admission only; every actual read still uses all live guards. */
    async prepareBusinessView(pacing) {
      try {
        const source = businessDraftSource(), owner = controller.operationToken(), file = fileToken;
        const actualJson = element('projectJson').value;
        const current = () => {
          lifetime.assertActive();
          if (!pacing.current() || epoch !== source.parts[0] || fileToken !== file
              || controller.operationToken() !== owner || controller.export() !== source.parts[2]
              || element('projectJson').value !== actualJson) throw new Error('PROJECT_EDITOR_STALE_OPERATION');
        };
        current();
        // The complete initial workspace/control read and large raw admission
        // are distinct owned tasks. Prewarming grants no edit authority; the
        // unchanged full actual guard still brackets the finished preparation.
        if (typeof source.raw === 'string' && source.raw.length > PROJECT_PACED_BYTES) {
          await pacing.yieldTask(); current();
        }
        const prepared = await draftView.prepare(source.raw, async () => { await pacing.yieldTask(); current(); }, source.current);
        current();
        // Full actual workspace/JSON guards bracket preparation. No repeated
        // workspace serialization at each scheduler yield replaces admission.
        const after = businessDraftSource();
        return prepared && after.parts.every((value, index) => value === source.parts[index]);
      } catch { return false; } // Normal panel reads retain/display the actual refusal.
    },
    /** Borrow only privately admitted data; caller DTO/report arguments never seed the cache. */
    reportBusinessTexts(expectedStamp, textRef, replacement, requested) {
      const draft = businessDraft(true);
      if (draft.stamp !== expectedStamp) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
      const project = textRef ? updateProjectText(draft.project, textRef, replacement) : draft.project;
      return projectTextReportFromAdmitted(project, requested);
    },
    /** Same live authority guard, with an immutable render-only DTO. */
    businessView: () => Object.freeze(businessDraft(true)),
    /** Stage complete bounded data; stale controls never overwrite a newer draft. */
    stageBusinessEdit(candidate, expectedStamp) {
      // Only the guard is immutable; the public return remains an independent
      // mutable edit DTO. Full source/workspace checks and admission are intact.
      const draft = businessDraft(true);
      if (draft.stamp !== expectedStamp || candidate.project.id !== draft.project.project.id) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
      element('projectJson').value = serializeNpcProject(candidate);
      element('projectJson').dispatchEvent(new browser.Event('input', { bubbles: true }));
      return businessDraft();
    },
    /** Apply to the explicitly selected dialogue, with the normal scope/backup guards. */
    applyBusinessDraft: run(async expectedStamp => {
      const draft = businessDraft(true);
      if (draft.stamp !== expectedStamp) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
      return open(serializeNpcProject(draft.project), controller.dialogueId(), () => true);
    }),
    /** Apply an explicitly reviewed migration, including staged append-only revisions. */
    migrateServices: run(async (request, expectedStamp) => {
      const draft = businessDraft();
      if (draft.stamp !== expectedStamp) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
      const next = migrateServiceModuleInstances(draft.project, request);
      if (next.presentation.navigation.serviceMigrations) delete next.presentation.navigation.serviceMigrations[request.fromModuleRef];
      return open(serializeNpcProject(next), controller.dialogueId(), () => true, false, undefined, [request]);
    }),
    simulationInputState: () => ({ jsonDirty, legacy }),
    saveScenario: run(async (candidate, expectedStamp) => {
      const project = controller.projectView(), scenario = decodeSimulationScenario(candidate);
      if (!project || jsonDirty || legacy || JSON.stringify([controller.dialogueId(), projectSemanticSnapshot(project)]) !== expectedStamp)
        throw new Error('SIMULATION_STALE_SESSION');
      const rows = project.semantics.scenarios, exists = rows.some(row => row.id === scenario.id);
      const next = { ...project, semantics: { ...project.semantics, scenarios: exists
        ? rows.map(row => row.id === scenario.id ? scenario : row) : [...rows, scenario] } };
      const raw = serializeNpcProject(next), loaded = loadNpcProject(raw);
      if (loaded.diagnostics.length) throw new Error('SIMULATION_INVALID_PROJECT: ' + JSON.stringify(loaded.diagnostics));
      return open(raw, controller.dialogueId(), () => true);
    }),
    controller, loadExample: run(() => loadExample(element('exampleSelect').value)),
    loadNamedExample: key => run(() => loadExample(key))(),
    import: () => element('projectFile').click(), onFileLoad,
    export: () => { try {
      const result = exportProject();
      return result instanceof Promise ? result.catch(error => { failure(error); return false; }) : result;
    } catch (error) { failure(error); return false; } },
    exportOriginal: run(exportOriginal),
    clear: run(async () => {
      const source = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: '', PROJECT_ID: 'npc_' + browser.crypto.randomUUID().replaceAll('-', ''), MODULE_ID: 'main' } }] } };
      await fromWorkspace(JSON.stringify(source), 'my-npc');
    }),
    changed(background = false) {
      if (!lifetime.active()) return;
      const token = ++epoch;
      retireImports();
      if (!controller.projectView() || !controller.editable()) return;
      try {
        if (background) {
          const capturedName = name();
          const captured = controller.captureChangedReadViewAsync(capturedName, snapshot => captureService.capture(snapshot, token), getLocale(), () => epoch === token && name() === capturedName, operation => {
            legacy = false; pendingCapture = token;
            return lifetime.track(() => operation()
              .then(async result => { if (pendingCapture === token) pendingCapture = null;
                if (result === null) return null;
                lifetime.assertActive();
                const rendered = refreshView(); void save(false).catch(failure); await rendered; return result; })
              .catch(error => { if (pendingCapture === token) pendingCapture = null; if (epoch === token) failure(error); throw error; }));
          });
          return captured === null ? undefined : captured;
        }
        const project = controller.projectView(), selected = controller.dialogueId();
        // Synchronous callers retain their pre-await no-op contract. The async
        // path performs the same full comparison inside the owning controller.
        if (project.semantics.dialogues.find(dialogue => dialogue.id === selected).name === name()
            && JSON.stringify(project.presentation.workspaces[selected]) === JSON.stringify(Blockly.serialization.workspaces.save(workspace))) return;
        legacy = false;
        pendingCapture = null;
        captureService.cancel(); controller.capture(name()); refreshView(); void save(false).catch(failure);
      }
      catch (error) { failure(error); }
    },
    /** Edits invalidate delayed replacement before their coalesced capture. */
    invalidate() { if (lifetime.active()) { epoch++; controller.invalidate(); retireImports(); } },
    cancelCapture: captureService.cancel,
    dispose() {
      const active = lifetime.active(), retirement = lifetime.dispose();
      if (active) { epoch++; fileToken++; pendingCapture = null; controller.invalidate(); captureService.dispose(); migrationService.dispose(); projectionService.dispose(); tasks.dispose(); jsonEditor?.dispose(); }
      // Already-owned saves may finish durably while the retired UI stays inert.
      // Drain those jobs before terminating their storage transport.
      if (!storeRetirement) storeRetirement = retirement.then(() => store.dispose());
      return storeRetirement;
    },
    /** Detached immutable bytes, not Blockly objects or a mutable project alias. */
    previewSnapshot() {
      lifetime.assertActive();
      if (legacy) return { legacy: true };
      if (!controller.projectView()) throw new Error('PROJECT_EDITOR_NO_PROJECT');
      if (controller.editable() && JSON.stringify(controller.projectView().presentation.workspaces[controller.dialogueId()])
          !== JSON.stringify(Blockly.serialization.workspaces.save(workspace))) throw new Error('AUTHORING_UNCAPTURED_WORKSPACE');
      return Object.freeze({ project: controller.export(), dialogueId: controller.dialogueId() ?? '' });
    },
    compile() {
      lifetime.assertActive();
      if (legacy) {
        const compiled = controller.compileLegacy(); browser._npcState = compiled.state; return compiled.lua;
      }
      const compiled = controller.compile();
      if (compiled.lua === null) throw new Error([...controller.diagnostics(), ...compiled.diagnostics]
        .map(issue => issue.code + (issue.property ? ': ' + issue.property : '')).join('\n'));
      if (controller.editable() && JSON.stringify(controller.projectView().presentation.workspaces[controller.dialogueId()])
          !== JSON.stringify(Blockly.serialization.workspaces.save(workspace))) throw new Error('AUTHORING_UNCAPTURED_WORKSPACE');
      const project = controller.projectView(), ir = projectDialogueIR(project, controller.dialogueId()).ir;
      browser._npcState = { nodes: ir.nodes, hooks: new Set(ir.nodes.filter(node => node.action || node.condition || node.customEffect || node.display || node.runtimeRead).map(node => node.id)) };
      return compiled.lua;
    },
    hasUnsavedWork() {
      if (!lifetime.active()) return false;
      if (jsonDirty || controller.hasUnsavedWork()) return true;
      if (!controller.editable()) return false;
      // Blockly dispatches changes asynchronously. A clean stored project is
      // not an acknowledgement of a newer live workspace still awaiting capture.
      const project = controller.projectView();
      return project.semantics.dialogues.find(dialogue => dialogue.id === controller.dialogueId()).name !== name()
        || JSON.stringify(project.presentation.workspaces[controller.dialogueId()])
        !== JSON.stringify(Blockly.serialization.workspaces.save(workspace));
    },
    startup: run(async () => {
      if (controller.projectView()) return false;
      const before = epoch;
      try {
        // No storage exists to recover. Keep the project explicitly unsaved,
        // with the normal manual-backup guards, rather than an empty editor.
        if (!browser.indexedDB) {
          if (workspace.getAllBlocks(false).length) return false;
          return await loadExample('welcome_kiosk', () => true);
        }
        const navigation = await store.navigation();
        let last = navigation;
        if (epoch !== before || workspace.getAllBlocks(false).length) return false;
        if (last === undefined) {
          try { last = JSON.parse(browser.localStorage.getItem(LAST_PROJECT)); } catch { /* Old optional navigation hint. */ }
        }
        if (last?.projectId && Object.hasOwn(last, 'dialogueId')) {
          const record = await store.readRaw(last.projectId);
          if (epoch !== before || workspace.getAllBlocks(false).length) return false;
          if (record !== undefined) {
            retainCheckpoint(record, last.projectId);
            return await open(record.current, last.dialogueId, () => true, false, originals);
          }
          if (navigation !== undefined) throw new Error('PROJECT_NAVIGATION_MISSING_PROJECT');
        }
        // Legacy recovery is read and copied, never modified by the new workflow.
        const record = await legacyStore.read();
        if (epoch !== before || workspace.getAllBlocks(false).length) return false;
        if (record !== undefined) {
          assertProjectJson(record);
          originals = new browser.Blob([JSON.stringify(record, null, 2)]);
          validateRecoveryRecord(record);
          const previous = JSON.parse(record.current);
          return await fromWorkspace(JSON.stringify(previous.state), previous.name, () => true, 'en', originals);
        }
        return await loadExample('welcome_kiosk', () => true);
      } catch (error) { failure(error); return false; }
    }),
    restoreLegacy: run(async previous => {
      const record = await legacyStore.read(); assertProjectJson(record);
      originals = new browser.Blob([JSON.stringify(record, null, 2)]);
      validateRecoveryRecord(record);
      const raw = previous ? record.previous : record.current;
      if (typeof raw !== 'string') throw new Error('RECOVERY_NO_PREVIOUS');
      const decoded = JSON.parse(raw); await fromWorkspace(JSON.stringify(decoded.state), decoded.name);
    }),
    exportLegacyRecovery: run(async () => { const record = await legacyStore.read(); assertProjectJson(record); download(JSON.stringify(record, null, 2), 'legacy-recovery.json'); }),
  };
}
