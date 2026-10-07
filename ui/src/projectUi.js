/** Durable project workflow for the default browser; no game/network/Java execution. */
import { createProjectEditor } from './projectEditor.js';
import { createProjectStore } from './projectStore.js';
import { createProjectResources } from './projectResources.js';
import { createRecoveryStore, validateRecoveryRecord } from './recoveryStore.js';
import { importProjectWorkspace } from './projectWorkspace.js';
import { importProjectLua } from '../../src/project/ProjectLuaImport.ts';
import { loadNpcProject, serializeNpcProject, projectDialogueIR, projectSemanticSnapshot } from '../../src/project/NpcProject.ts';
import { compileProjectPackage } from '../../src/project/ProjectPackage.ts';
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

const LAST_PROJECT = 'starmade-npc-project.last-v1';
const targets = Object.freeze({ engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 });

export function createProjectUI({ Blockly, workspace, regenerate, browser = window, document = browser.document, onView = () => {} }) {
  const element = id => document.getElementById(id);
  const allocate = () => 'business-' + browser.crypto.randomUUID();
  const store = createProjectStore(browser.indexedDB), legacyStore = createRecoveryStore(browser.indexedDB);
  const resources = createProjectResources(browser.indexedDB);
  const privateOriginals = new WeakSet();
  let epoch = 0, fileToken = 0, legacy = false, pending = null, originals = null, history = [], savedRows = [], jsonDirty = false;
  let jsonBase = null;
  const name = () => element('scriptName').value || 'my-npc';
  const status = key => { element('projectStatus').textContent = message(key); };
  const failure = error => { element('projectStatus').textContent = message('failure') + ': ' + localizeDiagnostic(String(error.message)); };
  const download = (contents, filename, type = 'application/json') => {
    const url = browser.URL.createObjectURL(contents instanceof browser.Blob ? contents : new browser.Blob([contents], { type }));
    try { const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); }
    finally { browser.URL.revokeObjectURL(url); }
  };
  const confirmation = () => browser.confirm(message('replace'));
  const retainCheckpoint = (record, projectId) => {
    try { validateProjectCheckpoint(record, projectId); }
    catch (error) {
      // Unknown envelopes still have the bounded raw-export path. A validated
      // history envelope is not a single project: each snapshot has its own budget.
      assertProjectJson(record);
      originals = new browser.Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
      throw error;
    }
    originals = new browser.Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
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
  const controller = createProjectEditor({ Blockly, workspace, store, targets, allocate,
    saveNavigation: (projectId, dialogueId) => store.remember(projectId, dialogueId),
    manualCheckpoint: async snapshot => {
      if (!browser.confirm(message('manualBackup'))) return { current: snapshot.current, confirmed: false };
      if (!await downloadBackup(snapshot.current, snapshot.projectId + '.manual-backup')) return { current: snapshot.current, confirmed: false };
      status('manualSaved'); return { current: snapshot.current, confirmed: true };
    }, report: state => {
      if (state) {
        element('projectStatus').textContent = state.problem ? message('unavailable') + ': ' + String(state.problem.message)
          : message(state.unsaved ? 'unsaved' : 'stored');
      }
    } });

  const options = (select, entries, selected) => {
    select.replaceChildren();
    for (const [value, label] of entries) {
      const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option);
    }
    if (selected !== undefined) select.value = selected;
  };
  const refreshView = (resetJson = false) => {
    const project = controller.project();
    if (!project) return;
    const selected = controller.dialogueId();
    options(element('projectDialogue'), project.semantics.dialogues.map(dialogue => [dialogue.id, dialogue.name]), selected);
    element('scriptName').value = project.semantics.dialogues.find(dialogue => dialogue.id === selected)?.name ?? project.project.name;
    element('projectExportLocale').value = project.semantics.dialogueLocale;
    // Never erase an in-progress JSON edit just because autosave/compile finished.
    if (resetJson || (!jsonDirty && document.activeElement !== element('projectJson'))) element('projectJson').value = controller.export();
    element('projectViewWarning').hidden = controller.editable();
    element('blocklyDiv').setAttribute('aria-disabled', String(!controller.editable()));
    element('blocklyDiv').style.pointerEvents = controller.editable() ? '' : 'none';
    element('projectDiagnostics').textContent = JSON.stringify(controller.diagnostics(), null, 2);
    try { browser.localStorage.setItem(LAST_PROJECT, JSON.stringify({ projectId: project.project.id, dialogueId: selected })); }
    catch { /* Metadata is optional; the authoritative project export remains usable. */ }
    onView();
  };
  const save = async checkpoint => { status('saving'); try { await controller.save(checkpoint); } finally { refreshView(); } };
  const finish = async result => {
    if (result.opened) { jsonDirty = false; legacy = false; pending = null; element('pendingProject').hidden = true; epoch++; refreshView(true); regenerate(); await save(false).catch(failure); }
    else if (result.readOnly) { status('preserved'); element('projectDiagnostics').textContent = JSON.stringify(result.diagnostics, null, 2); }
    return result.opened;
  };
  const open = async (raw, selected, confirm = confirmation, restore = false, originalBlob, migrations = [], restoreHistory = false) => {
    originals = originalBlob ?? new browser.Blob([raw], { type: 'application/json' });
    if (jsonDirty && raw !== element('projectJson').value && !protectJson()) return false;
    return finish(await controller.open(raw, selected, confirm, restore, migrations, restoreHistory));
  };
  const chooseProject = async (raw, originalBlob = new browser.Blob([raw], { type: 'application/json' })) => {
    const loaded = loadNpcProject(raw);
    if (!loaded.project) return open(raw, '', confirmation, false, originalBlob);
    const dialogues = loaded.project.semantics.dialogues;
    if (dialogues.length <= 1) return open(raw, dialogues[0]?.id ?? null, confirmation, false, originalBlob);
    pending = { raw, originalBlob }; originals = originalBlob;
    options(element('pendingDialogue'), [['', message('choose')], ...dialogues.map(dialogue => [dialogue.id, dialogue.name])], '');
    element('pendingProject').hidden = false; status('selectDialogue'); return false;
  };
  const fromWorkspace = async (raw, displayName, confirm = confirmation, locale = 'en', originalBlob = new browser.Blob([raw], { type: 'application/json' })) => {
    const migrated = importProjectWorkspace(Blockly, raw, displayName, targets, allocate);
    const project = locale === 'en' ? migrated.project : { ...migrated.project, semantics: { ...migrated.project.semantics, dialogueLocale: locale,
      texts: migrated.project.semantics.texts.map(text => ({ ...text, values: { [locale]: text.values.en } })) } };
    return open(serializeNpcProject(project), project.semantics.dialogues[0].id, confirm, false, originalBlob);
  };
  const loadExample = async (key, confirm = confirmation) => {
    if (!Object.hasOwn(examples, key)) throw new Error('PROJECT_UNKNOWN_EXAMPLE');
    const state = localizeWorkspaceState(examples[key]);
    return fromWorkspace(JSON.stringify(state), key, confirm, getLocale());
  };
  const refreshSaved = async () => {
    savedRows = await store.list();
    options(element('savedProjects'), savedRows.map((row, index) => {
      const loaded = typeof row.record?.current === 'string' ? loadNpcProject(row.record.current) : null;
      return [String(index), loaded?.project?.project.name ?? String(row.key)];
    }));
    if (!savedRows.length) status('noSaved');
  };
  const run = action => async (...args) => { try { return await action(...args); } catch (error) { failure(error); return false; } };
  // One selection route for explorer, graph, references and the legacy selector.
  const selectDialogue = run(async dialogueId => {
    if (!protectJson()) { element('projectDialogue').value = controller.dialogueId(); return false; }
    await controller.select(dialogueId); jsonDirty = false; legacy = false; epoch++; refreshView(true); regenerate();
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
      download(originals, 'retained-original'); return true;
    }
    const project = controller.project(), original = project?.preservation.originals[0];
    if (!original) throw new Error('PROJECT_NO_ORIGINAL');
    download(original.source, project.project.id + '.original.' + (original.kind === 'lua' ? 'lua' : 'json'), 'text/plain'); return true;
  };
  const exportProject = () => {
    const raw = controller.export(), project = controller.project();
    if (!project.semantics.resources.length) { download(raw, project.project.id + '.npc-project.json'); return true; }
    const before = epoch;
    return downloadBackup(raw, project.project.id, () => {
      if (epoch !== before || controller.export() !== raw) throw new Error('PROJECT_EDITOR_STALE_OPERATION');
    });
  };
  const exportPackage = run(() => {
    element('projectDependencies').textContent = '';
    if (jsonDirty) throw new Error('PROJECT_PACKAGE_UNAPPLIED_JSON');
    const draft = businessDraft(), result = compileProjectPackage(draft.project, controller.dialogueId());
    element('projectDependencies').textContent = JSON.stringify(result.dependencies, null, 2);
    element('projectDiagnostics').textContent = JSON.stringify(result.diagnostics, null, 2);
    if (!result.package) throw new Error('PROJECT_PACKAGE_BLOCKED');
    download(JSON.stringify(result.package, null, 2) + '\n', 'npc-scripts.native-package.json');
    status('packageNotice'); return true;
  });
  const duplicate = run(async mode => {
    const project = controller.project();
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

  element('projectFile').addEventListener('change', event => void onFileLoad(event));
  element('projectDialogue').addEventListener('change', () => void selectDialogue(element('projectDialogue').value));
  element('pendingOpen').addEventListener('click', run(async () => {
    if (!pending || !element('pendingDialogue').value) throw new Error('PROJECT_EDITOR_DIALOGUE_SELECTION_REQUIRED');
    if (await open(pending.raw, element('pendingDialogue').value, confirmation, false, pending.originalBlob)) element('pendingProject').hidden = true;
  }));
  element('projectExport').addEventListener('click', run(exportProject));
  element('projectExportPackage').addEventListener('click', exportPackage);
  element('projectOriginal').addEventListener('click', run(exportOriginal));
  element('projectCheckpoint').addEventListener('click', run(() => save(true)));
  element('projectForkPreserve').addEventListener('click', () => void duplicate('preserve'));
  element('projectForkRemap').addEventListener('click', () => void duplicate('remap'));
  for (const direction of ['undo', 'redo']) element('project' + (direction === 'undo' ? 'Undo' : 'Redo')).addEventListener('click', run(async () => {
    if (!protectJson()) return;
    if (await controller[direction]()) { jsonDirty = false; epoch++; legacy = false; refreshView(true); regenerate(); await save(false); }
  }));
  element('projectRefresh').addEventListener('click', run(refreshSaved));
  element('projectOpenSaved').addEventListener('click', run(async () => {
    const row = savedRows[Number(element('savedProjects').value)];
    if (!row) throw new Error('PROJECT_NO_SAVED_SELECTION');
    const record = await store.readRaw(row.key);
    retainCheckpoint(record, row.key);
    await chooseProject(record.current, originals);
  }));
  element('projectHistoryLoad').addEventListener('click', run(async () => {
    const record = await controller.history(); history = record?.history ?? [];
    options(element('projectHistory'), history.map((raw, index) => [String(index), String(index + 1)]));
  }));
  element('projectHistoryRestore').addEventListener('click', run(async () => {
    const raw = history[Number(element('projectHistory').value)];
    if (typeof raw !== 'string') throw new Error('PROJECT_NO_HISTORY_SELECTION');
    await open(raw, controller.dialogueId(), confirmation, false, undefined, [], true);
  }));
  element('projectJsonApply').addEventListener('click', run(() => chooseProject(element('projectJson').value)));
  element('projectJson').addEventListener('input', () => {
    if (!jsonDirty) jsonBase = controller.project() ? controller.export() : null;
    jsonDirty = true; epoch++; controller.invalidate(); onView();
  });
  element('projectExportLocale').addEventListener('change', run(async () => {
    const project = controller.project(), next = { ...project, semantics: { ...project.semantics, dialogueLocale: element('projectExportLocale').value } };
    await open(serializeNpcProject(next), controller.dialogueId());
  }));
  element('projectCompatibility').addEventListener('click', run(() => {
    controller.compileLegacy(); legacy = true; status('compatibilityWarning'); onView(); regenerate();
  }));

  async function onFileLoad(event) {
    const file = event.target.files?.[0];
    if (!file) return false;
    // Release the selection before asynchronous I/O so selecting the same file
    // again emits a change even while its earlier read is still pending.
    event.target.value = '';
    const token = ++fileToken, before = epoch;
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
  const businessDraft = () => {
    const current = controller.project();
    if (!current || legacy) throw new Error('AUTHORING_BUSINESS_UNAVAILABLE');
    const view = Blockly.serialization.workspaces.save(workspace);
    if (controller.editable() && JSON.stringify(current.presentation.workspaces[controller.dialogueId()]) !== JSON.stringify(view))
      throw new Error('AUTHORING_UNCAPTURED_WORKSPACE');
    if (jsonDirty && jsonBase !== controller.export()) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
    const raw = jsonDirty ? element('projectJson').value : controller.export();
    const loaded = loadNpcProject(raw);
    if (!loaded.project || loaded.project.project.id !== current.project.id) throw new Error('AUTHORING_INVALID_BUSINESS_DRAFT');
    return { project: loaded.project, diagnostics: loaded.diagnostics, dirty: jsonDirty, stamp: JSON.stringify([epoch, controller.dialogueId(),
      controller.export(), raw, view]) };
  };

  return {
    duplicate, selectDialogue, exportPackage, resources,
    businessDraft,
    /** Stage complete bounded data; stale controls never overwrite a newer draft. */
    stageBusinessEdit(candidate, expectedStamp) {
      const draft = businessDraft();
      if (draft.stamp !== expectedStamp || candidate.project.id !== draft.project.project.id) throw new Error('AUTHORING_STALE_BUSINESS_DRAFT');
      element('projectJson').value = serializeNpcProject(candidate);
      element('projectJson').dispatchEvent(new browser.Event('input', { bubbles: true }));
      return businessDraft();
    },
    /** Apply to the explicitly selected dialogue, with the normal scope/backup guards. */
    applyBusinessDraft: run(async expectedStamp => {
      const draft = businessDraft();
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
      const project = controller.project(), scenario = decodeSimulationScenario(candidate);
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
    changed() {
      epoch++;
      if (!controller.project() || !controller.editable()) return;
      try {
        const project = controller.project(), selected = controller.dialogueId();
        // Grouped Blockly events observe the same completed user edit. Compare
        // against the verified business cache, not an async-refresh fingerprint
        // that could acknowledge an edit before it reached the business model.
        if (project.semantics.dialogues.find(dialogue => dialogue.id === selected).name === name()
            && JSON.stringify(project.presentation.workspaces[selected]) === JSON.stringify(Blockly.serialization.workspaces.save(workspace))) return;
        legacy = false;
        controller.capture(name()); refreshView(); void save(false).catch(failure);
      }
      catch (error) { failure(error); }
    },
    compile() {
      if (legacy) {
        const compiled = controller.compileLegacy(); browser._npcState = compiled.state; return compiled.lua;
      }
      const compiled = controller.compile();
      if (compiled.lua === null) throw new Error([...controller.diagnostics(), ...compiled.diagnostics]
        .map(issue => issue.code + (issue.property ? ': ' + issue.property : '')).join('\n'));
      if (controller.editable() && JSON.stringify(controller.project().presentation.workspaces[controller.dialogueId()])
          !== JSON.stringify(Blockly.serialization.workspaces.save(workspace))) throw new Error('AUTHORING_UNCAPTURED_WORKSPACE');
      const project = controller.project(), ir = projectDialogueIR(project, controller.dialogueId()).ir;
      browser._npcState = { nodes: ir.nodes, hooks: new Set(ir.nodes.filter(node => node.action || node.condition || node.customEffect || node.display || node.runtimeRead).map(node => node.id)) };
      return compiled.lua;
    },
    hasUnsavedWork() {
      if (jsonDirty || controller.hasUnsavedWork()) return true;
      if (!controller.editable()) return false;
      // Blockly dispatches changes asynchronously. A clean stored project is
      // not an acknowledgement of a newer live workspace still awaiting capture.
      const project = controller.project();
      return JSON.stringify(project.presentation.workspaces[controller.dialogueId()])
        !== JSON.stringify(Blockly.serialization.workspaces.save(workspace));
    },
    async startup() {
      if (controller.project()) return false;
      const before = epoch;
      try {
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
    },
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
