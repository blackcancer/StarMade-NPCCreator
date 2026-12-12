import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { createProjectUI } from '../ui/src/projectUi.js';
import { createProjectStore, PROJECT_DATABASE, PROJECT_DATABASE_VERSION } from '../ui/src/projectStore.js';
import { createRecoveryStore, RECOVERY_DATABASE } from '../ui/src/recoveryStore.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { serializeNpcProject, projectFromDialogue, createNpcProject, projectSemanticSnapshot } from '../src/project/NpcProject.js';
import { createIsolatedSimulationScenario } from '../src/simulation/SimulationDefaults.js';
import { projectFromOpaqueSource } from '../src/project/ProjectLuaImport.js';
import { PROJECT_LIMITS } from '../src/project/ProjectSchema.js';
import { setLocale } from '../ui/src/i18n.js';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { compileProjectCapture } from '../ui/src/projectCaptureCompile.js';
import { compileProjectMigration } from '../ui/src/projectMigration.js';
import { performanceWorkspace } from './performance/corpus.mjs';
import { examples } from '../ui/src/examples/index.js';

registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
const lastKey = 'starmade-npc-project.last-v1';
function restoreCaptureSource(descriptor) {
  if (descriptor) Object.defineProperty(globalThis, '__NPCC_CAPTURE_WORKER__', descriptor);
  else Reflect.deleteProperty(globalThis, '__NPCC_CAPTURE_WORKER__');
}
const workspaceSource = (text = 'Hello') => JSON.stringify({ blocks: { languageVersion: 0, blocks: [
  { type: 'npc_greeting', fields: { TEXT: text, PROJECT_ID: 'ui_test', MODULE_ID: 'main' } },
] } });

describe('Default durable project browser workflow', () => {
  it('opens complete project examples through confirmation without replacing a cancelled draft', async () => {
    const test = setup();
    assert.equal(await test.ui.loadNamedExample('balance'), true);
    await settle(() => !test.ui.hasUnsavedWork());
    const before = test.ui.controller.export();
    assert.equal(test.ui.controller.project().semantics.scenarios.length, 1);
    test.accept(false);
    assert.equal(await test.ui.loadNamedExample('convoy'), false);
    assert.equal(test.ui.controller.export(), before);
    test.accept(true);
    assert.equal(await test.ui.loadNamedExample('convoy'), true);
    assert.equal(test.ui.controller.project().semantics.dialogues.length, 3);
    assert.equal(test.ui.controller.dialogueId(), 'dialogue-recruiter');
  });

  it('publishes complete normalized opaque example views while retaining originals and requiring explicit compatibility export', async () => {
    for (const name of ['delivery_quest', 'reputation_shop', 'guild_faction_hub']) {
      const test = setup();
      assert.equal(await test.ui.loadNamedExample(name), true);
      await settle(() => !test.ui.hasUnsavedWork());
      const project = test.ui.controller.project(), dialogue = test.ui.controller.dialogueId();
      assert.equal(JSON.stringify(project.presentation.workspaces[dialogue]), JSON.stringify(Blockly.serialization.workspaces.save(test.workspace)));
      assert.equal(test.ui.previewSnapshot().project, test.ui.controller.export());
      assert.equal(test.ui.controller.compile().lua, null);
      assert.throws(() => test.ui.compile(), /PROJECT_OPAQUE_SEMANTICS/);
      assert.equal(project.semantics.nodes[0].kind, 'opaque');
      assert.deepEqual(JSON.parse(project.preservation.originals[0].source), examples[name]);
      const before = test.ui.controller.export();
      await test.ui.controller.select(dialogue);
      assert.equal(JSON.stringify(test.ui.controller.project().presentation.workspaces[dialogue]), JSON.stringify(Blockly.serialization.workspaces.save(test.workspace)));
      test.element('projectCompatibility').click();
      await settle(() => test.outputs.some(output => output.includes('factory:setRootEntry(')));
      assert.match(test.ui.compile(), /factory:setRootEntry\(/);
      assert.equal(test.ui.controller.export(), before, 'explicit compatibility compilation does not replace opaque business data');
    }
  });
  it('prewarms complete draft bytes while rejecting changed owners, real controls, workspace mutations and retirement', async () => {
    for (const mode of ['success', 'owner', 'epoch', 'export', 'json', 'file', 'workspace', 'noneditable', 'scheduler', 'dispose']) {
      const test = setup(); await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
      const draft = test.ui.businessDraft(), candidate = draft.project;
      candidate.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value, enabled: true }));
      test.element('projectJson').value = serializeNpcProject(candidate);
      test.element('projectJson').dispatchEvent(new test.browser.Event('input', { bubbles: true }));
      const actualRaw = test.element('projectJson').value, before = test.ui.controller.export(), exporter = test.ui.controller.export; let yields = 0;
      if (mode === 'noneditable') test.ui.controller.editable = () => false;
      const prepared = await test.ui.prepareBusinessView({ current: () => true, yieldTask: async () => {
        if (++yields !== 1) return;
        if (mode === 'owner') test.ui.controller.invalidate();
        if (mode === 'epoch') test.element('projectJson').dispatchEvent(new test.browser.Event('input', { bubbles: true }));
        if (mode === 'export') test.ui.controller.export = () => before + ' ';
        if (mode === 'json') test.element('projectJson').value = '{ malformed foreign control';
        if (mode === 'file') await test.ui.onFileLoad({ target: { value: '', files: [{ name: 'bad.json', size: 2, arrayBuffer: async () => new TextEncoder().encode('{}') }] } });
        if (mode === 'workspace' || mode === 'noneditable') test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Unannounced workspace mutation', 'TEXT');
        if (mode === 'scheduler') throw new Error('PREWARM_SCHEDULER_REFUSED');
        if (mode === 'dispose') await test.ui.dispose();
      } });
      test.ui.controller.export = exporter;
      assert.ok(yields > 0); assert.equal(prepared, mode === 'success');
      assert.equal(test.ui.controller.export(), before, 'prewarming never adopts business data or saves');
      if (mode === 'success') {
        assert.equal(test.element('projectJson').value, actualRaw);
        assert.deepEqual(test.ui.businessView().project, candidate);
        assert.equal(await test.ui.prepareBusinessView({ current: () => false, yieldTask: async () => {} }), false);
      }
    }
    const absent = setup(); assert.equal(await absent.ui.prepareBusinessView({ current: () => true, yieldTask: async () => {} }), false);
  });
  it('separates full initial business guards from large private admission before parsing and rechecks live ownership', async () => {
    for (const mode of ['complete', 'cancel', 'control', 'scheduler']) {
      const test = setup(); await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
      const candidate = test.ui.businessDraft().project;
      candidate.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
      test.element('projectJson').value = serializeNpcProject(candidate);
      test.element('projectJson').dispatchEvent(new test.browser.Event('input', { bubbles: true }));
      const before = test.ui.controller.export(), parse = JSON.parse;
      let parses = 0, tasks = 0, active = true;
      JSON.parse = function (...args) { parses++; return Reflect.apply(parse, this, args); };
      try {
        const prepared = await test.ui.prepareBusinessView({ current: () => active, yieldTask: async () => {
          if (++tasks === 1) {
            assert.equal(parses, 0, 'The complete initial guard must release the host before raw admission starts');
            if (mode === 'cancel') active = false;
            if (mode === 'control') test.element('projectJson').value = '{}';
            if (mode === 'scheduler') throw new Error('Preparation host refused');
          }
        } });
        assert.equal(tasks > 0, true); assert.equal(prepared, mode === 'complete');
        assert.equal(parses > 0, mode === 'complete'); assert.equal(test.ui.controller.export(), before);
        if (mode === 'complete') assert.deepEqual(test.ui.businessView().project, candidate);
      } finally { JSON.parse = parse; }
    }
  });
  it('keeps a foreign non-string control value on the original private refusal path, never as an admitted business view', async () => {
    const test = setup(); await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
    const before = test.ui.controller.export(), input = test.element('projectJson');
    input.value = '{}'; input.dispatchEvent(new test.browser.Event('input', { bubbles: true }));
    Object.defineProperty(input, 'value', { configurable: true, get: () => null });
    assert.equal(await test.ui.prepareBusinessView({ current: () => true, yieldTask: assert.fail }), true);
    assert.throws(() => test.ui.businessView(), /AUTHORING_INVALID_BUSINESS_DRAFT/);
    assert.equal(test.ui.controller.export(), before);
  });
  it('uses immutable staging guards while returning the complete independent mutable edit DTO', async () => {
    const test = setup(); await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
    const before = test.ui.controller.export(), view = test.ui.businessView(), candidate = JSON.parse(serializeNpcProject(view.project));
    candidate.project.name = 'Independent staged name';
    const clone = globalThis.structuredClone; let copies = 0, staged;
    globalThis.structuredClone = (...args) => { copies++; return clone(...args); };
    try { staged = test.ui.stageBusinessEdit(candidate, view.stamp); }
    finally { globalThis.structuredClone = clone; }
    assert.equal(copies, 1, 'only the returned editable DTO is cloned; the full live guard still runs');
    assert.equal(Object.isFrozen(staged.project), false); assert.equal(Object.isFrozen(view.project), true);
    assert.equal(test.ui.controller.export(), before);
    const raw = test.element('projectJson').value;
    staged.project.project.name = 'Foreign returned DTO mutation';
    assert.equal(test.element('projectJson').value, raw); assert.equal(test.ui.businessView().project.project.name, 'Independent staged name');
    assert.equal(await test.ui.applyBusinessDraft(staged.stamp), true);
    assert.equal(test.ui.controller.project().project.name, 'Independent staged name');
    assert.equal(serializeNpcProject(view.project), before, 'the retained old immutable snapshot never changes during apply');
  });

  it('owns the full-document textbox backend and retires it with the project UI', async () => {
    let backend;
    class View {
      state; contentDOM; destroyed = 0;
      constructor({state,parent}) { this.state=state;this.contentDOM=parent.ownerDocument.createElement('div');this.contentDOM.tabIndex=0;parent.append(this.contentDOM);backend=this; }
      setState(state) { this.state=state; }
      focus() { this.contentDOM.focus(); }
      destroy() { this.destroyed++; }
    }
    const test=setup(new IDBFactory(),browser=>{browser.ResizeObserver=class {};},()=>{},View);
    await test.file(workspaceSource());await settle(()=>!test.ui.hasUnsavedWork());
    const input=test.element('projectJson') as any;assert.equal(input.tagName,'DIV');
    assert.equal(input.value,test.ui.controller.export());
    test.element('projectJsonLabel').click();assert.equal(test.document.activeElement,input);
    input.value='{ malformed current full document';input.dispatchEvent(new test.browser.Event('input',{bubbles:true}));
    assert.throws(()=>test.ui.businessDraft(),/AUTHORING_INVALID_BUSINESS_DRAFT/);
    await test.ui.dispose();assert.equal(backend.destroyed,1);assert.equal(backend.state.doc.toString(),'');assert.equal(Object.hasOwn(input,'value'),false);
  });
  it('keeps full projection jobs separate and refuses late results after workspace/JSON/owner changes, replacement, disposal or prefix reentrancy', async function () {
    this.timeout(30000);
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, '__NPCC_CAPTURE_WORKER__');
    Object.defineProperty(globalThis, '__NPCC_CAPTURE_WORKER__', { configurable: true, value: 'owned projection fixture' });
    try {
      for (const mode of ['success', 'workspace', 'json', 'owner', 'replace', 'dispose', 'prefix']) {
        const workers = [];
        const test = setup(new IDBFactory(), browser => { browser.Worker = class {
          request; onmessage; onerror; onmessageerror; terminated = 0;
          constructor() { workers.push(this); }
          postMessage(request) {
            this.request = request;
            if (request.operation === 'migration') queueMicrotask(() => this.onmessage({ data: compileProjectMigration(Blockly, request) }));
          }
          terminate() { this.terminated++; }
        }; });
        await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
        const before = test.ui.controller.export(), native = test.browser.crypto.randomUUID;
        let prefixes = 0;
        if (mode === 'prefix') test.browser.crypto.randomUUID = () => {
          if (++prefixes === 2) test.ui.controller.invalidate(); return native.call(test.browser.crypto);
        };
        const pending = test.file(JSON.stringify(performanceWorkspace(400)));
        if (mode === 'prefix') {
          assert.equal(await pending, false); assert.equal(prefixes, 2); assert.equal(workers.length, 1);
          assert.equal(test.ui.controller.export(), before); test.browser.crypto.randomUUID = native; continue;
        }
        await settle(() => workers.some(worker => worker.request.operation !== 'migration'));
        const worker = workers.find(worker => worker.request.operation !== 'migration');
        assert.equal(test.ui.controller.export(), before, 'complete projection is not yet admitted or published');
        const reply = compileProjectCapture(Blockly, worker.request);
        if (mode === 'workspace') test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Unannounced projection edit', 'TEXT');
        if (mode === 'json') test.element('projectJson').value = 'Unannounced projection JSON edit';
        if (mode === 'owner') test.ui.controller.invalidate();
        if (mode === 'replace') await test.file(workspaceSource('Newer file during projection'));
        if (mode === 'dispose') { await test.ui.dispose(); assert.equal(await pending, false); assert.equal(worker.terminated, 1); continue; }
        worker.onmessage({ data: reply });
        assert.equal(await pending, mode === 'success');
        if (mode === 'success') { assert.equal(test.ui.controller.projectView().semantics.nodes.length, 400); await settle(() => !test.ui.hasUnsavedWork()); }
        else if (mode === 'replace') { assert.match(test.ui.controller.export(), /Newer file during projection/); assert.equal(worker.terminated, 1); }
        else { assert.equal(test.ui.controller.export(), before); assert.match(test.element('projectStatus').textContent, /PROJECT_EDITOR_STALE_OPERATION/); }
      }
    } finally { restoreCaptureSource(descriptor); }
  });
  it('refuses async JSON selection when ownership or actual controls change during a real host yield',async()=>{
    for(const mode of ['owner','json']){
      const test=setup();await test.file(workspaceSource());await settle(()=>!test.ui.hasUnsavedWork());
      const before=test.ui.controller.export(),project=test.ui.controller.project();
      project.presentation.navigation.rows=Array.from({length:6000},(_,value)=>({value,enabled:true}));
      const raw=serializeNpcProject(project);assert(raw.length>64*1024);
      const native=test.browser.setTimeout.bind(test.browser);let armed=true;
      test.browser.setTimeout=(callback,ms,...args)=>native(()=>{
        if(armed&&ms===0){armed=false;if(mode==='owner')test.ui.controller.invalidate();else test.element('projectJson').value='Unannounced chooser edit';}
        callback(...args);
      },ms);
      assert.equal(await test.file(raw,'project.json'),false);assert.equal(armed,false);
      assert.equal(test.ui.controller.export(),before);assert.match(test.element('projectStatus').textContent,/PROJECT_EDITOR_STALE_OPERATION/);
    }
  });
  it('admits large initial migrations through normal host checks and supports the identical fallback', async function () {
    this.timeout(15000);
    const raw=JSON.stringify(performanceWorkspace(400)),test=setup();
    assert(raw.length>64*1024);
    assert.equal(await test.file(raw),true);assert.equal(test.ui.controller.project().semantics.nodes.length,400);
    assert.equal(test.ui.controller.project().preservation.originals[0].source,raw);assert.match(test.ui.compile(),/PERF_NODE_399/);
    await settle(()=>!test.ui.hasUnsavedWork());assert.equal(await test.file(test.ui.controller.export(),'project.json'),true);
    assert.equal(test.ui.controller.project().semantics.nodes.length,400);
  });
  it('owns migration workers before awaiting them and refuses obsolete, corrupt or unrelated returned data',async function(){
    this.timeout(30000);
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,'__NPCC_CAPTURE_WORKER__');
    Object.defineProperty(globalThis,'__NPCC_CAPTURE_WORKER__',{configurable:true,value:'migration test'});
    const raw=JSON.stringify(performanceWorkspace(400));
    try{
      for(const mode of ['success','cancel','dispose','workspace','json','owner','error','invalid','original','prefix']){
        const workers=[];
        const test=setup(new IDBFactory(),browser=>{browser.Worker=class{
          request;onmessage;onerror;onmessageerror;terminated=0;
          constructor(url){workers.push(this);}
          postMessage(request){this.request=request;if(request.operation!=='migration')queueMicrotask(()=>this.onmessage({data:compileProjectCapture(Blockly,request)}));}
          terminate(){this.terminated++;}
        };});
        await test.file(workspaceSource());await settle(()=>!test.ui.hasUnsavedWork());
        const before=test.ui.controller.export();
        if(mode==='prefix'){
          const native=test.browser.crypto.randomUUID;
          test.browser.crypto.randomUUID=()=>{test.ui.controller.invalidate();return native.call(test.browser.crypto);};
          assert.equal(await test.file(raw),false);assert.equal(workers.length,0);test.browser.crypto.randomUUID=native;continue;
        }
        const pending=test.file(raw);await settle(()=>workers.length>0);const worker=workers[0];
        assert.equal(worker.request.operation,'migration');assert.equal(test.ui.controller.export(),before);
        if(mode==='cancel')await test.file(workspaceSource('New file wins'));
        if(mode==='dispose'){await test.ui.dispose();assert.equal(await pending,false);assert.equal(worker.terminated,1);continue;}
        if(mode==='workspace')test.workspace.getBlocksByType('npc_greeting',false)[0].setFieldValue('Unannounced edit','TEXT');
        if(mode==='json')test.element('projectJson').value='Unannounced JSON';
        if(mode==='owner')test.ui.controller.invalidate();
        let result=compileProjectMigration(Blockly,worker.request);
        if(mode==='error')result={version:1,revision:worker.request.revision,error:'Migration current refusal'};
        if(mode==='invalid')result={...result,project:'{}'};
        if(mode==='original'){const project=JSON.parse(result.project);project.preservation.originals[0].source='Different authored source';result={...result,project:JSON.stringify(project)};}
        worker.onmessage({data:result});
        assert.equal(await pending,mode==='success');
        if(mode==='success'){assert.equal(test.ui.controller.project().semantics.nodes.length,400);await settle(()=>!test.ui.hasUnsavedWork());}
        else if(mode==='cancel'){assert.match(test.ui.controller.export(),/New file wins/);assert.equal(worker.terminated,1);}
        else{assert.equal(test.ui.controller.export(),before);if(mode==='error')assert.match(test.element('projectStatus').textContent,/Migration current refusal/);}
      }
    }finally{restoreCaptureSource(descriptor);}
  });
  it('does not finish background capture before the complete async view barrier, even when autosave finishes first', async () => {
    let hold = false, release: () => void;
    const test = setup(new IDBFactory(), browser => {}, () => {
      if (hold) return new Promise<void>(resolve => { release = resolve; });
    });
    await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
    hold = true; let complete = false;
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Full view barrier', 'TEXT');
    const pending = test.ui.changed(true).then(result => { complete = true; return result; });
    await settle(() => typeof release === 'function'); await settle(() => !test.ui.hasUnsavedWork());
    assert.equal(complete, false); assert.match(test.ui.controller.export(), /Full view barrier/);
    release(); assert.equal((await pending).supported, true); assert.equal(complete, true);
    test.ui.dispose();
  });
  it('keeps unchanged dialogue options and avoids rewriting the complete JSON on autosave acknowledgement', async () => {
    const test = setup(); await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
    const json = test.element('projectJson'), select = test.element('projectDialogue'), option = select.firstElementChild;
    const descriptor = Object.getOwnPropertyDescriptor(test.browser.HTMLTextAreaElement.prototype, 'value');
    let writes = 0;
    Object.defineProperty(json, 'value', { configurable: true,
      get() { return descriptor.get.call(this); },
      set(value) { writes++; descriptor.set.call(this, value); } });
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('One complete refresh', 'TEXT');
    assert.equal((await test.ui.changed(true)).supported, true);
    json.setSelectionRange(3, 12);
    await settle(() => !test.ui.hasUnsavedWork()); await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(json.value, test.ui.controller.export()); assert.equal(writes, 1);
    assert.equal(json.selectionStart, 3); assert.equal(json.selectionEnd, 12);
    assert.equal(select.firstElementChild, option); assert.equal(select.value, test.ui.controller.dialogueId());
    test.ui.dispose();
  });
  it('repairs actual control mutations without trusting a previous render or hiding dialogue rows', async () => {
    const test = setup(); await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
    const select = test.element('projectDialogue'), json = test.element('projectJson');
    const selected = test.ui.controller.dialogueId(), label = select.firstElementChild.textContent;
    const edit = async (text: string) => {
      test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue(text, 'TEXT');
      assert.equal((await test.ui.changed(true)).supported, true);
      await settle(() => !test.ui.hasUnsavedWork());
      assert.equal(select.children.length, 1); assert.equal(select.firstElementChild.tagName, 'OPTION');
      assert.equal(select.firstElementChild.value, selected); assert.equal(select.firstElementChild.textContent, label);
      assert.equal(select.value, selected); assert.equal(json.value, test.ui.controller.export());
      assert.equal(test.element('projectDiagnostics').textContent, '[]');
    };
    select.firstElementChild.value = 'foreign'; select.value = ''; json.value = 'foreign JSON';
    test.element('projectDiagnostics').textContent = 'foreign diagnostics'; await edit('Repair values');
    select.firstElementChild.textContent = 'foreign label'; await edit('Repair labels');
    const foreign = test.document.createElement('div'); foreign.value = selected; foreign.textContent = label;
    select.replaceChildren(foreign); await edit('Repair type');
    select.append(test.document.createElement('option')); await edit('Repair length');
    const option = select.firstElementChild; select.value = ''; await edit('Repair selection');
    assert.equal(select.firstElementChild, option); test.ui.dispose();
  });
  it('borrows immutable business snapshots without replacing detached edits or live workspace guards', async () => {
    const test = setup(); await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
    const first = test.ui.businessView(), second = test.ui.businessView(), detached = test.ui.businessDraft();
    assert.ok(Object.isFrozen(first)); assert.ok(Object.isFrozen(first.project));
    assert.ok(Object.isFrozen(first.project.project)); assert.ok(Object.isFrozen(first.project.semantics.nodes));
    assert.ok(Object.isFrozen(first.diagnostics)); assert.equal(first.project, second.project);
    assert.equal(first.stamp, second.stamp); assert.equal(detached.stamp, first.stamp);
    assert.notEqual(detached.project, first.project); assert.equal(Object.isFrozen(detached.project), false);
    assert.equal(Reflect.set(first.project.project, 'name', 'Borrowed poison'), false);
    detached.project.project.name = 'Detached edit';
    assert.notEqual(test.ui.businessView().project.project.name, 'Detached edit');
    const staged = test.ui.stageBusinessEdit(detached.project, detached.stamp), dirty = test.ui.businessView();
    assert.equal(dirty.dirty, true); assert.equal(dirty.project.project.name, 'Detached edit');
    assert.equal(dirty.stamp, staged.stamp); assert.notEqual(dirty.project, first.project);
    assert.notEqual(first.project.project.name, 'Detached edit');
    assert.equal(await test.ui.applyBusinessDraft(dirty.stamp), true);
    await settle(() => !test.ui.hasUnsavedWork());
    assert.equal(test.ui.controller.projectView().project.name, 'Detached edit');
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Before event dispatch', 'TEXT');
    assert.throws(() => test.ui.businessView(), /AUTHORING_UNCAPTURED_WORKSPACE/);
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_UNCAPTURED_WORKSPACE/);
  });
  it('refuses a foreign editor token even when both independent editors own the same project identity', async () => {
    const first = setup(); await first.file(workspaceSource()); await settle(() => !first.ui.hasUnsavedWork());
    const draft = first.ui.businessDraft(), second = setup(); await second.file(first.ui.controller.export());
    second.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Newer independent owner', 'TEXT');
    second.ui.changed(); await settle(() => !second.ui.hasUnsavedWork());
    const current = second.ui.businessDraft(), raw = second.ui.controller.export();
    assert.equal(current.project.project.id, draft.project.project.id); assert.notEqual(current.stamp, draft.stamp);
    assert.throws(() => second.ui.stageBusinessEdit(draft.project, draft.stamp), /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.equal(await second.ui.applyBusinessDraft(draft.stamp), false);
    assert.equal(second.ui.controller.export(), raw); assert.match(raw, /Newer independent owner/);
  });
  it('reuses exact admitted business bytes without sharing borrowed models or ignoring live workspace edits', async () => {
    const test = setup(); await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
    const raw = test.ui.controller.export(), first = test.ui.businessDraft(), parse = JSON.parse;
    let parses = 0;
    JSON.parse = (...args: Parameters<typeof JSON.parse>) => { if (args[0] === raw) parses++; return parse(...args); };
    try {
      assert.deepEqual(JSON.parse(raw).project, first.project.project); assert.equal(parses, 1, 'the parse counter is armed'); parses = 0;
      first.project.project.name = 'Borrowed poison'; first.diagnostics.push({ code: 'Borrowed poison' });
      const second = test.ui.businessDraft(), third = test.ui.businessDraft();
      assert.equal(parses, 0, 'unchanged complete bytes are not re-admitted by every panel');
      assert.equal(second.stamp, third.stamp); assert.ok(Object.isFrozen(second.stamp)); assert.deepEqual(Object.keys(second.stamp), []);
      assert.notEqual(second.project, third.project); assert.deepEqual(second.diagnostics, []);
      assert.notEqual(second.project.project.name, 'Borrowed poison');
      test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Before event dispatch', 'TEXT');
      assert.throws(() => test.ui.businessDraft(), /AUTHORING_UNCAPTURED_WORKSPACE/);
      assert.throws(() => test.ui.stageBusinessEdit(second.project, second.stamp), /AUTHORING_UNCAPTURED_WORKSPACE/);
    } finally { JSON.parse = parse; }
  });
  it('awaits full asynchronous capture and refreshes panels once, not again for an unchanged autosave receipt', async () => {
    const test = setup(); await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
    const before = test.views.length;
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Async full edit', 'TEXT');
    test.element('scriptName').value = 'Async name';
    const result = await test.ui.changed(true); assert.equal(result.supported, true);
    await settle(() => !test.ui.hasUnsavedWork());
    assert.match(test.ui.compile(), /Async full edit/); assert.equal(test.element('scriptName').value, 'Async name');
    assert.equal(test.views.length, before + 1);
    assert.equal(test.ui.changed(true), undefined, 'unchanged grouped events do not recapture');
    test.ui.cancelCapture(); test.ui.dispose();
  });
  it('does not start capture after its initial native read retires the owning UI', async () => {
    const test = setup(); await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
    const capture = test.ui.controller.captureChangedReadViewAsync, save = Blockly.serialization.workspaces.save;
    let computations = 0, retirement;
    test.ui.controller.captureChangedReadViewAsync = (name, compute, ...args) => capture(name, request => {
      computations++; return compute(request);
    }, ...args);
    const root = test.workspace.getBlocksByType('npc_greeting', false)[0];
    root.setFieldValue('First tracked edit', 'TEXT'); await test.ui.changed(true); await settle(() => !test.ui.hasUnsavedWork());
    assert.equal(computations, 1); const before = test.ui.controller.export(), status = test.element('projectStatus').textContent;
    root.setFieldValue('Retired native edit', 'TEXT');
    Blockly.serialization.workspaces.save = (...args) => {
      const result = save(...args);
      if (args[0] === test.workspace) retirement = test.ui.dispose();
      return result;
    };
    try {
      assert.equal(test.ui.changed(true), undefined); await retirement;
      assert.equal(computations, 1, 'A retired owner must not start another computation');
      assert.equal(test.ui.controller.export(), before);
      assert.equal(test.element('projectStatus').textContent, status, 'Retirement also forbids late status publication');
    } finally { Blockly.serialization.workspaces.save = save; }
  });
  it('ignores held captures across later edits and synchronous exports, retaining current transport failures', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, '__NPCC_CAPTURE_WORKER__'), workers = [];
    Object.defineProperty(globalThis, '__NPCC_CAPTURE_WORKER__', { configurable: true, value: 'pinned capture' });
    const pinned = Object.getOwnPropertyDescriptor(globalThis, '__NPCC_CAPTURE_WORKER__');
    try {
      restoreCaptureSource(pinned); assert.equal(globalThis.__NPCC_CAPTURE_WORKER__, 'pinned capture');
      const test = setup(new IDBFactory(), browser => { browser.Worker = class {
        onmessage; onerror; onmessageerror; request; terminated = 0;
        constructor(url) { workers.push(this); }
        postMessage(value) { this.request = value; }
        terminate() { this.terminated++; }
      }; });
      await test.file(workspaceSource()); await settle(() => !test.ui.hasUnsavedWork());
      const root = test.workspace.getBlocksByType('npc_greeting', false)[0];
      root.setFieldValue('Old captured edit', 'TEXT'); const retired = test.ui.changed(true), old = workers[0];
      root.setFieldValue('Current edit', 'TEXT'); test.ui.invalidate(); const current = test.ui.changed(true);
      old.onmessage({ data: compileProjectCapture(Blockly, old.request) }); assert.equal(await retired, null);
      workers[1].onmessage({ data: compileProjectCapture(Blockly, workers[1].request) }); assert.equal((await current).supported, true);
      await settle(() => !test.ui.hasUnsavedWork()); assert.match(test.ui.compile(), /Current edit/); assert.doesNotMatch(test.ui.compile(), /Old captured edit/);
      root.setFieldValue('Manual export wins', 'TEXT'); const background = test.ui.changed(true); test.ui.changed();
      assert.equal(await background, null); assert.match(test.ui.compile(), /Manual export wins/);
      root.setFieldValue('Transport refusal', 'TEXT'); const refused = test.ui.changed(true);
      workers.at(-1).onmessage({ data: { version: 1, revision: workers.at(-1).request.revision, error: 'Current capture refused' } });
      await assert.rejects(refused, /Current capture refused/); assert.match(test.element('projectStatus').textContent, /Current capture refused/);
      // A pending older autosave must not overwrite a newly typed name while
      // its full capture is held in the Worker.
      test.ui.changed();
      test.element('scriptName').value = 'Pending newer name'; const renamed = test.ui.changed(true);
      await test.ui.controller.save(); await new Promise(resolve => test.browser.setTimeout(resolve, 0));
      assert.equal(test.element('scriptName').value, 'Pending newer name');
      const held = workers.at(-1); held.onmessage({ data: compileProjectCapture(Blockly, held.request) });
      assert.equal((await renamed).supported, true);
      const allocate = test.browser.crypto.randomUUID;
      test.browser.crypto.randomUUID = () => { throw new Error('Obsolete capture refusal'); };
      test.element('scriptName').value = 'New uncaptured name';
      const stale = test.ui.changed(true); test.ui.invalidate(); await assert.rejects(stale, /Obsolete capture refusal/);
      assert.doesNotMatch(test.element('projectStatus').textContent, /Obsolete capture refusal/); test.browser.crypto.randomUUID = allocate;
      test.ui.dispose();
    } finally {
      restoreCaptureSource(descriptor);
    }
  });
  it('detaches preview bytes, blocks uncaptured edits, preserves legacy opt-in and reports queued renames as unsaved', async () => {
    const test = setup(); assert.throws(() => test.ui.previewSnapshot(), /PROJECT_EDITOR_NO_PROJECT/);
    test.ui.invalidate(); await test.file(workspaceSource());
    const preview = test.ui.previewSnapshot(); assert.ok(Object.isFrozen(preview));
    assert.equal(preview.project, test.ui.controller.export()); assert.equal(preview.dialogueId, test.ui.controller.dialogueId());
    test.element('scriptName').value = 'Queued rename'; assert.equal(test.ui.hasUnsavedWork(), true);
    test.ui.changed(); await settle(() => !test.ui.hasUnsavedWork());
    assert.match(test.ui.previewSnapshot().project, /Queued rename/); assert.doesNotMatch(preview.project, /Queued rename/);
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Pending edit', 'TEXT');
    assert.throws(() => test.ui.previewSnapshot(), /AUTHORING_UNCAPTURED_WORKSPACE/);
    test.ui.changed(); await settle(() => !test.ui.hasUnsavedWork());
    await test.ui.loadNamedExample('delivery_quest'); test.element('projectCompatibility').click();
    await settle(() => test.ui.simulationInputState().legacy); assert.deepEqual(test.ui.previewSnapshot(), { legacy: true });
    const empty = createNpcProject('Empty preview', test.ui.controller.project().semantics.targets, () => 'empty-preview-project');
    await test.file(serializeNpcProject(empty)); assert.equal(test.ui.previewSnapshot().dialogueId, '');
  });
  it('restores the exact last project and dialogue after localStorage navigation is lost', async () => {
    const indexedDB = new IDBFactory(), first = setup(indexedDB);
    await first.file(serializeNpcProject(campaignProjectFixture()));
    first.element('pendingDialogue').value = 'dialogue-trader'; first.element('pendingOpen').click();
    await settle(() => first.ui.controller.dialogueId() === 'dialogue-trader' && !first.ui.hasUnsavedWork());
    await first.ui.selectDialogue('dialogue-commander');
    const expected = first.ui.controller.export(), reopened = setup(indexedDB);
    assert.equal(reopened.browser.localStorage.getItem(lastKey), null);
    assert.equal(await reopened.ui.startup(), true);
    assert.equal(reopened.ui.controller.export(), expected);
    assert.equal(reopened.ui.controller.dialogueId(), 'dialogue-commander');
    assert.equal(reopened.ui.hasUnsavedWork(), false);
  });
  it('does not let a stale localStorage hint replace the committed navigation or manufacture a missing saved project', async () => {
    const indexedDB = new IDBFactory(), first = setup(indexedDB);
    await first.file(workspaceSource('Restore this authority'));
    const expected = first.ui.controller.export(), project = first.ui.controller.project();
    const reopened = setup(indexedDB);
    reopened.browser.localStorage.setItem(lastKey, JSON.stringify({ projectId: 'stale', dialogueId: 'stale' }));
    assert.equal(await reopened.ui.startup(), true); assert.equal(reopened.ui.controller.export(), expected);
    await new Promise<void>(resolve => {
      const opening = indexedDB.open(PROJECT_DATABASE, PROJECT_DATABASE_VERSION);
      opening.onsuccess = () => {
        const db = opening.result, tx = db.transaction('projects', 'readwrite'); tx.objectStore('projects').delete(project.project.id);
        tx.oncomplete = () => { db.close(); resolve(); };
      };
    });
    const missing = setup(indexedDB); assert.equal(await missing.ui.startup(), false);
    assert.equal(missing.ui.controller.project(), null); assert.equal(missing.workspace.getAllBlocks(false).length, 0);
    assert.match(missing.element('projectStatus').textContent, /PROJECT_NAVIGATION_MISSING_PROJECT/);
    assert.equal((await createProjectStore(indexedDB).list()).length, 0, 'no welcome project may overwrite a dangling durable cursor');
  });
  it('downloads one complete native script snapshot and refuses unapplied or uncaptured edits', async () => {
    const test = setup();
    assert.equal(await test.ui.exportPackage(), false);
    assert.equal(test.downloads.length, 0);
    const project = campaignProjectFixture();
    await test.file(serializeNpcProject(project));
    test.element('pendingDialogue').value = 'dialogue-recruiter'; test.element('pendingOpen').click();
    await settle(() => test.ui.controller.dialogueId() === 'dialogue-recruiter');
    await test.ui.controller.save();
    const before = test.ui.controller.export();
    test.element('projectExportPackage').click();
    await settle(() => test.downloads.length === 1);
    const pack = JSON.parse(await test.downloads[0].text());
    assert.equal(pack.scripts.length, 3); assert.equal(pack.selectedDialogueRef, 'dialogue-recruiter');
    assert.deepEqual(JSON.parse(test.element('projectDependencies').textContent), pack.dependencies);
    assert.equal(test.ui.controller.export(), before); assert.equal(test.element('projectDependencies').childElementCount, 0);
    test.element('projectJson').value = '{unapplied'; test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    assert.equal(await test.ui.exportPackage(), false); assert.equal(test.downloads.length, 1);
    assert.match(test.element('projectStatus').textContent, /PROJECT_PACKAGE_UNAPPLIED_JSON/);
    assert.equal(test.element('projectJson').value, '{unapplied');
    const other = setup(); await other.file(workspaceSource());
    other.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Not captured', 'TEXT');
    assert.equal(await other.ui.exportPackage(), false); assert.equal(other.downloads.length, 0);
    assert.match(other.element('projectStatus').textContent, /AUTHORING_UNCAPTURED_WORKSPACE/);
    other.ui.changed(); await other.ui.controller.save();
    assert.equal(await other.ui.exportPackage(), true);
    assert.match(JSON.parse(await other.downloads[0].text()).scripts[0].lua, /Not captured/);
    assert.equal(await other.ui.loadNamedExample('delivery_quest'), true);
    other.element('projectCompatibility').click(); await settle(() => other.ui.simulationInputState().legacy);
    assert.equal(await other.ui.exportPackage(), false); assert.equal(other.downloads.length, 1);
    assert.match(other.element('projectStatus').textContent, /AUTHORING_BUSINESS_UNAVAILABLE/);
  });

  it('shows the failed dependency manifest without downloading a partly compilable package', async () => {
    const test = setup(), project = campaignProjectFixture();
    project.semantics.dialogues[2].rootNodeRef = null;
    await test.file(serializeNpcProject(project));
    test.element('pendingDialogue').value = 'dialogue-recruiter'; test.element('pendingOpen').click();
    await settle(() => test.ui.controller.dialogueId() === 'dialogue-recruiter');
    assert.equal(await test.ui.exportPackage(), false); assert.equal(test.downloads.length, 0);
    assert.deepEqual(JSON.parse(test.element('projectDependencies').textContent).npcRefs, ['commander', 'recruiter', 'trader']);
    assert.match(test.element('projectDiagnostics').textContent, /PROJECT_ROOT_REQUIRED/);
  });
  it('reports an uncaptured Blockly edit as unsaved before its queued event reaches the project store', async () => {
    const test = setup(); await test.file(workspaceSource());
    assert.equal(test.ui.hasUnsavedWork(), false);
    const before = test.ui.controller.export(), root = test.workspace.getBlocksByType('npc_greeting', false)[0];
    root.setFieldValue('Queued edit must not be lost', 'TEXT');
    assert.equal(test.ui.controller.export(), before, 'Blockly events are deliberately disabled in this fixture');
    assert.equal(test.ui.hasUnsavedWork(), true, 'a clean stored model does not prove the live workspace is captured');
    test.ui.changed(); await settle(() => !test.ui.hasUnsavedWork());
    assert.match(test.ui.controller.export(), /Queued edit must not be lost/);
    assert.equal(test.ui.hasUnsavedWork(), false);
  });
  const openWindows: JSDOM[] = [], workspaces: Blockly.Workspace[] = [], interfaces = [];
  beforeEach(() => Blockly.Events.disable());
  afterEach(async () => {
    await Promise.all(interfaces.splice(0).map(ui => ui.dispose()));
    for (const workspace of workspaces.splice(0)) workspace.dispose();
    for (const dom of openWindows.splice(0)) dom.window.close();
    Blockly.Events.enable();
  });

  function setup(indexedDB: IDBFactory | undefined = new IDBFactory(), configure = browser => {}, render: () => unknown = () => {}, jsonEditorView = undefined) {
    const dom = new JSDOM(shell, { url: 'https://project.test/' }); openWindows.push(dom);
    const browser = dom.window, document = browser.document, downloads: Blob[] = [], confirmations: string[] = [];
    Object.defineProperty(browser, 'indexedDB', { value: indexedDB, configurable: true });
    Object.defineProperty(browser, 'Blob', { value: Blob });
    browser.HTMLAnchorElement.prototype.click = () => {};
    browser.URL.createObjectURL = blob => { downloads.push(blob); return 'blob:owned-test'; };
    browser.URL.revokeObjectURL = () => {};
    let accept = true;
    browser.confirm = text => { confirmations.push(text); return accept; };
    const workspace = new Blockly.Workspace(); workspaces.push(workspace);
    configure(browser);
    let ui;
    const views = [];
    const outputs: string[] = [];
    ui = createProjectUI({ Blockly, workspace, browser, jsonEditorView, onView: () => { views.push('refreshed'); return render(); }, regenerate: () => {
      try { outputs.push(ui.compile()); } catch (error) { outputs.push(String(error.message)); }
    } });
    interfaces.push(ui);
    const element = (id: string) => document.getElementById(id);
    const file = async (source: string | Uint8Array, name = 'legacy.json') => {
      const bytes = typeof source === 'string' ? new TextEncoder().encode(source) : source;
      const event = { target: { value: 'selected', files: [{ name, size: bytes.byteLength, type: 'application/octet-stream', arrayBuffer: async () => bytes }] } };
      const result = await ui.onFileLoad(event); assert.equal(event.target.value, ''); return result;
    };
    return { ui, browser, document, workspace, downloads, outputs, views, confirmations, element, file, accept: (value: boolean) => { accept = value; } };
  }
  async function settle(condition: () => boolean) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.fail('Project UI action did not reach its asserted state');
  }
  async function seed(indexedDB: IDBFactory, database: string, storeName: string, key: string, record: unknown, version?: number) {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(database, version);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, transaction = db.transaction(storeName, 'readwrite');
        transaction.objectStore(storeName).put(record, key);
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    });
  }

  it('autosaves the complete authoritative model, reloads stable identities and leaves recovery-v1 untouched', async () => {
    const indexedDB = new IDBFactory(), first = setup(indexedDB);
    assert.equal(await first.file(workspaceSource()), true);
    const original = first.ui.controller.export(), project = first.ui.controller.project();
    assert.equal(first.ui.hasUnsavedWork(), false);
    first.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Uncaptured view', 'TEXT');
    assert.throws(() => first.ui.compile(), /AUTHORING_UNCAPTURED_WORKSPACE/);
    assert.match(first.ui.controller.compile().lua!, /Hello/); assert.doesNotMatch(first.ui.controller.compile().lua!, /Uncaptured/);
    first.ui.changed(); await first.ui.controller.save();
    assert.match(first.ui.compile(), /Uncaptured view/);
    const saved = first.ui.controller.export();
    assert.deepEqual(first.ui.controller.project().semantics.nodes.map(node => node.id), project.semantics.nodes.map(node => node.id));
    assert.notEqual(saved, original);
    assert.equal((await createProjectStore(indexedDB).read(project.project.id)).current, saved);
    assert.equal(await createRecoveryStore(indexedDB).read(), undefined);
    assert.equal(first.ui.export(), true);
    assert.equal(await first.downloads.at(-1).text(), saved);
    const second = setup(indexedDB);
    second.browser.localStorage.setItem(lastKey, first.browser.localStorage.getItem(lastKey));
    assert.equal(await second.ui.startup(), true);
    assert.equal(second.ui.controller.export(), saved); assert.equal(second.ui.hasUnsavedWork(), false);
    assert.match(second.ui.compile(), /Uncaptured view/);
    assert.equal(await second.ui.exportOriginal(), true);
    assert.deepEqual(JSON.parse(await second.downloads.at(-1).text()), await createProjectStore(indexedDB).read(project.project.id));
    assert.equal(await second.ui.startup(), false);
  });

  it('shares inspector edits with the recoverable JSON draft and refuses stale, foreign and malformed replacements', async () => {
    const test = setup();
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_BUSINESS_UNAVAILABLE/);
    assert.throws(() => test.ui.businessView(), /AUTHORING_BUSINESS_UNAVAILABLE/);
    test.element('projectJson').value = '{initial-draft'; test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_BUSINESS_UNAVAILABLE/);
    await test.file(workspaceSource());
    const before = test.ui.controller.export(), draft = test.ui.businessDraft();
    assert.equal(draft.dirty, false); assert.deepEqual(draft.diagnostics, []);
    const next = structuredClone(draft.project); next.project.name = 'Draft name';
    const staged = test.ui.stageBusinessEdit(next, draft.stamp);
    assert.equal(staged.dirty, true); assert.equal(staged.project.project.name, 'Draft name');
    assert.equal(test.ui.controller.export(), before); assert.equal(test.ui.hasUnsavedWork(), true);
    assert.throws(() => test.ui.stageBusinessEdit(next, draft.stamp), /AUTHORING_STALE_BUSINESS_DRAFT/);
    const foreign = structuredClone(next); foreign.project.id = 'foreign';
    assert.throws(() => test.ui.stageBusinessEdit(foreign, staged.stamp), /AUTHORING_STALE_BUSINESS_DRAFT/);
    const invalid = structuredClone(next); invalid.semantics.dialogues = 'wrong';
    assert.throws(() => test.ui.stageBusinessEdit(invalid, staged.stamp), /PROJECT_INVALID_SHAPE/);
    assert.equal(test.ui.businessDraft().project.project.name, 'Draft name');
    assert.equal(await test.ui.applyBusinessDraft(draft.stamp), false); assert.match(test.element('projectStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.equal(await test.ui.applyBusinessDraft(staged.stamp), true); assert.equal(test.ui.hasUnsavedWork(), false);
    assert.equal(test.ui.controller.project().project.name, 'Draft name');
    const saved = test.ui.controller.export(), stamp = test.ui.businessDraft();
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Uncaptured', 'TEXT');
    assert.throws(() => test.ui.stageBusinessEdit(stamp.project, stamp.stamp), /AUTHORING_UNCAPTURED_WORKSPACE/);
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_UNCAPTURED_WORKSPACE/);
    assert.equal(test.ui.controller.export(), saved);
    test.ui.changed(); await test.ui.controller.save();
    test.element('projectJson').value = '{malformed'; test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_INVALID_BUSINESS_DRAFT/);
    assert.throws(() => test.ui.businessView(), /AUTHORING_INVALID_BUSINESS_DRAFT/);
    assert.equal(test.element('projectJson').value, '{malformed'); assert.match(test.ui.controller.export(), /Uncaptured/);
    test.element('projectJson').value = serializeNpcProject(foreign); test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_INVALID_BUSINESS_DRAFT/);
    assert.equal(test.element('projectJson').value, serializeNpcProject(foreign));
  });

  it('refuses inspector rebasing after a Blockly capture or legacy switch while keeping exact unapplied JSON', async () => {
    const test = setup(); await test.file(workspaceSource());
    const draft = test.ui.businessDraft(); draft.project.project.name = 'JSON draft';
    test.ui.stageBusinessEdit(draft.project, draft.stamp);
    const retained = test.element('projectJson').value;
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Newer Blockly', 'TEXT'); test.ui.changed(); await test.ui.controller.save();
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.throws(() => test.ui.businessView(), /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.equal(test.element('projectJson').value, retained); assert.match(test.ui.controller.export(), /Newer Blockly/);
    assert.equal(await test.ui.loadNamedExample('delivery_quest'), true);
    test.element('projectCompatibility').click(); await settle(() => test.ui.simulationInputState().legacy);
    assert.throws(() => test.ui.businessDraft(), /AUTHORING_BUSINESS_UNAVAILABLE/);
    assert.throws(() => test.ui.businessView(), /AUTHORING_BUSINESS_UNAVAILABLE/);
  });

  it('preserves unapplied JSON after blur/autosave, warns on unload and requires a draft backup before replacement', async () => {
    const test = setup(); await test.file(workspaceSource());
    const beforeId = test.ui.controller.project().project.id, draft = '{"unfinished":';
    test.element('projectJson').value = draft;
    test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    test.element('projectJson').blur(); test.ui.changed(); await test.ui.controller.save();
    assert.equal(test.element('projectJson').value, draft); assert.equal(test.ui.hasUnsavedWork(), true);
    assert.equal(await test.ui.exportOriginal(), true); assert.equal(await test.downloads.at(-1).text(), draft);
    test.accept(false); await test.ui.clear();
    assert.equal(test.ui.controller.project().project.id, beforeId); assert.equal(test.element('projectJson').value, draft);
    test.accept(true); await test.ui.clear();
    assert.notEqual(test.ui.controller.project().project.id, beforeId);
    assert.equal(await test.downloads.at(-1).text(), draft);
    assert.equal(test.element('projectJson').value, test.ui.controller.export());
    assert.equal(test.ui.hasUnsavedWork(), false);
    assert.ok(test.confirmations.some(text => text.includes('Unapplied JSON')));
  });

  it('applies complete business JSON and undoes/redoes replacement without importing stale presentation fields', async () => {
    const test = setup(); await test.file(workspaceSource());
    const before = test.ui.controller.export(), project = test.ui.controller.project();
    const changed = { ...project, semantics: { ...project.semantics,
      texts: project.semantics.texts.map(text => ({ ...text, values: { en: 'Business JSON edit' } })) } };
    test.element('projectJson').value = serializeNpcProject(changed);
    test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    test.element('projectJsonApply').click();
    await settle(() => test.ui.controller.project().semantics.texts[0].values.en === 'Business JSON edit' && !test.ui.hasUnsavedWork());
    assert.match(test.ui.compile(), /Business JSON edit/);
    assert.equal(test.workspace.getBlocksByType('npc_greeting', false)[0].getFieldValue('TEXT'), 'Business JSON edit');
    test.element('projectUndo').click(); await settle(() => test.ui.controller.export() === before && !test.ui.hasUnsavedWork());
    test.element('projectRedo').click(); await settle(() => /Business JSON edit/.test(test.ui.compile()) && !test.ui.hasUnsavedWork());
  });

  it('rejects implicit HSQLDB progression remapping in same-project JSON without changing model or stored checkpoint', async () => {
    const test = setup(); await test.file(workspaceSource());
    const before = test.ui.controller.export(), project = test.ui.controller.project();
    const next = { ...project, semantics: { ...project.semantics, namespaces: project.semantics.namespaces.map(namespace => ({ ...namespace, projectId: 'another_scope' })) } };
    assert.equal(await test.file(serializeNpcProject(next), 'edited.npc-project.json'), false);
    assert.match(test.element('projectStatus').textContent, /WORKSPACE_PERSISTENCE_SCOPE_CHANGED/);
    assert.equal(test.ui.controller.export(), before);
    assert.equal((await createProjectStore(test.browser.indexedDB).read(project.project.id)).current, before);
  });

  it('duplicates explicitly with shared or remapped progression, complete checkpoints and identity undo', async () => {
    const test = setup(); await test.file(workspaceSource());
    const initial = test.ui.controller.project();
    const scoped = { ...initial, semantics: { ...initial.semantics, namespaces: [
      { id: 'fork-namespace', projectId: 'shared', moduleId: 'main' },
      { id: 'fork-alias', projectId: 'shared', moduleId: 'main' },
      { id: 'fork-other-module', projectId: 'shared', moduleId: 'other' },
      { id: 'fork-other-project', projectId: 'another', moduleId: 'main' },
    ], dialogues: initial.semantics.dialogues.map(dialogue => ({ ...dialogue, namespaceRef: 'fork-namespace',
      persistence: { profile: 'hsqldb-world/v1', tables: [], features: ['memory'] } })) } };
    // A new document identity is the explicit import boundary for this fixture.
    const imported = { ...scoped, project: { ...scoped.project, id: 'fork-ui-original' } };
    assert.equal(await test.file(serializeNpcProject(imported), 'scoped.json'), true);
    const before = test.ui.controller.export(), source = test.ui.controller.project(), sourceId = source.project.id;
    test.accept(false); test.element('projectForkPreserve').click();
    await settle(() => test.confirmations.some(text => text.includes('SHARE')));
    assert.equal(test.ui.controller.export(), before);
    test.accept(true); test.element('projectForkPreserve').click();
    await settle(() => test.ui.controller.project().project.id !== sourceId && !test.ui.hasUnsavedWork());
    const shared = test.ui.controller.project(), sharedId = shared.project.id;
    assert.deepEqual(shared.semantics.namespaces, source.semantics.namespaces);
    assert.deepEqual(shared.semantics.nodes.map(node => node.id), source.semantics.nodes.map(node => node.id));
    assert.match(test.ui.compile(), /NPCC_PERSISTENCE_SCOPE_V1 shared main/);
    const storedSource = await createProjectStore(test.browser.indexedDB).read(sourceId);
    assert.equal(storedSource.current, before); assert.equal(storedSource.history.at(-1), before);
    test.element('projectForkRemap').click();
    await settle(() => test.ui.controller.project().project.id !== sharedId && !test.ui.hasUnsavedWork());
    const remapped = test.ui.controller.project(), namespaces = remapped.semantics.namespaces;
    assert.equal(namespaces[0].projectId, namespaces[1].projectId);
    assert.equal(namespaces[0].projectId, namespaces[2].projectId);
    assert.notEqual(namespaces[0].projectId, namespaces[3].projectId);
    assert.ok(namespaces.every(item => !['shared', 'another'].includes(item.projectId)));
    assert.match(test.ui.compile(), new RegExp('NPCC_PERSISTENCE_SCOPE_V1 ' + namespaces[0].projectId + ' main'));
    assert.ok(test.confirmations.some(text => text.includes('unused world namespaces are not guaranteed')));
    test.element('projectUndo').click(); await settle(() => test.ui.controller.project().project.id === sharedId && !test.ui.hasUnsavedWork());
    assert.match(test.ui.compile(), /NPCC_PERSISTENCE_SCOPE_V1 shared main/);
    test.element('projectRedo').click(); await settle(() => test.ui.controller.project().project.id === remapped.project.id && !test.ui.hasUnsavedWork());
    assert.match(test.ui.compile(), new RegExp('NPCC_PERSISTENCE_SCOPE_V1 ' + namespaces[0].projectId + ' main'));
  });

  it('retains model and original on unsupported remapping or absent project, without pretending world data was reset', async () => {
    const test = setup();
    assert.equal(await test.ui.duplicate('preserve'), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_EDITOR_NO_PROJECT/);
    assert.equal(await test.ui.loadNamedExample('delivery_quest'), true);
    const before = test.ui.controller.export();
    assert.equal(await test.ui.duplicate('remap'), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_FORK_REMAP_UNSUPPORTED/);
    assert.equal(test.ui.controller.export(), before);
    assert.equal(await test.ui.duplicate('unknown'), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_FORK_OPTIONS/);
    assert.equal(test.ui.controller.export(), before);
    assert.equal(await test.ui.duplicate('preserve'), true);
    assert.deepEqual(test.ui.controller.project().preservation, JSON.parse(before).preservation);
  });

  it('requires explicit dialogue selection and preserves unrelated NPCs through switching, checkpoints and history restore', async () => {
    const test = setup(); await test.file(workspaceSource());
    const first = test.ui.controller.project(), firstDialogue = test.ui.controller.dialogueId();
    let allocated = 0;
    const second = projectFromDialogue({ version: 1, name: 'Other NPC', root: 'root', nodes: [
      { id: 'root', kind: 'text', text: 'Second dialogue', duration: 0, choices: [] },
    ] }, first.semantics.targets, () => 'other-npc-' + ++allocated);
    const combined = { ...first, semantics: { ...first.semantics,
      npcs: [...first.semantics.npcs, ...second.semantics.npcs], dialogues: [...first.semantics.dialogues, ...second.semantics.dialogues],
      nodes: [...first.semantics.nodes, ...second.semantics.nodes], texts: [...first.semantics.texts, ...second.semantics.texts] } };
    assert.equal(await test.file(serializeNpcProject(combined), 'multiple.json'), false);
    assert.equal(test.ui.controller.project().semantics.dialogues.length, 1);
    assert.equal(test.element('pendingProject').hidden, false);
    const unknown = '{"format":"npc-project","schemaVersion":999}';
    assert.equal(await test.file(unknown, 'future.json'), false);
    assert.equal(await test.ui.exportOriginal(), true);
    assert.equal(await test.downloads.at(-1).text(), unknown);
    const secondDialogue = second.semantics.dialogues[0].id;
    test.element('pendingDialogue').value = secondDialogue; test.element('pendingOpen').click();
    await settle(() => test.ui.controller.dialogueId() === secondDialogue && !test.ui.hasUnsavedWork());
    assert.match(test.ui.compile(), /Second dialogue/);
    assert.equal(await test.ui.exportOriginal(), true);
    assert.equal(await test.downloads.at(-1).text(), serializeNpcProject(combined), 'pending selection retains its own original, not a later rejected file');
    assert.equal(test.ui.controller.project().semantics.npcs.length, 2);
    test.element('projectDialogue').value = firstDialogue;
    test.element('projectDialogue').dispatchEvent(new test.browser.Event('change'));
    await settle(() => test.ui.controller.dialogueId() === firstDialogue);
    const checkpoint = test.ui.controller.export();
    test.element('projectCheckpoint').click(); await settle(() => test.element('projectStatus').textContent === 'Project saved locally');
    const dialogueOptions = Array.from(test.element('projectDialogue').children);
    assert.deepEqual(dialogueOptions.map(option => option.value), combined.semantics.dialogues.map(dialogue => dialogue.id));
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Edit after checkpoint', 'TEXT');
    test.ui.changed(); await test.ui.controller.save();
    assert.deepEqual(Array.from(test.element('projectDialogue').children), dialogueOptions);
    assert.equal(test.element('projectDialogue').value, firstDialogue);
    test.element('projectHistoryLoad').click(); await settle(() => test.element('projectHistory').options.length === 2);
    test.element('projectHistory').value = '1'; test.element('projectHistoryRestore').click();
    await settle(() => test.ui.controller.export() === checkpoint && !test.ui.hasUnsavedWork());
    assert.equal(test.ui.controller.project().semantics.npcs.length, 2);
    assert.ok(test.ui.controller.project().semantics.texts.some(text => text.values.en === 'Second dialogue'));
    test.element('projectRefresh').click(); await settle(() => test.element('savedProjects').options.length === 1);
    assert.equal(test.ui.homeIndex(test.ui.controller.project().project.id), 0);
    assert.equal(test.ui.homeIndex("missing-project"), -1);
    test.element('projectOpenSaved').click(); await settle(() => !test.element('pendingProject').hidden);
    test.element('pendingDialogue').value = firstDialogue; test.element('pendingOpen').click();
    await settle(() => test.element('pendingProject').hidden && !test.ui.hasUnsavedWork());
    assert.equal(test.ui.controller.export(), checkpoint);
  });

  it('opens, backs up, reloads and undoes an empty business project without fabricating a dialogue', async () => {
    const indexedDB = new IDBFactory(), test = setup(indexedDB); await test.file(workspaceSource());
    const before = test.ui.controller.export(), empty = createNpcProject('Empty business project', test.ui.controller.project().semantics.targets, () => 'empty-ui-project');
    assert.equal(await test.file(serializeNpcProject(empty), 'empty.npc-project.json'), true);
    assert.equal(test.ui.controller.dialogueId(), null);
    assert.equal(test.ui.controller.editable(), false); assert.equal(test.workspace.getAllBlocks(false).length, 0);
    assert.equal(test.ui.controller.project().semantics.dialogues.length, 0);
    assert.equal(test.ui.controller.export(), serializeNpcProject(empty));
    assert.throws(() => test.ui.compile(), /PROJECT_DIALOGUE_NOT_FOUND/);
    assert.throws(() => test.ui.controller.compileLegacy(), /PROJECT_LEGACY_EXPORT_UNAVAILABLE/);
    const reopened = setup(indexedDB);
    reopened.browser.localStorage.setItem(lastKey, test.browser.localStorage.getItem(lastKey));
    assert.equal(await reopened.ui.startup(), true); assert.equal(reopened.ui.controller.export(), serializeNpcProject(empty));
    assert.equal(await test.ui.controller.undo(), true); assert.equal(test.ui.controller.export(), before);
    assert.equal(await test.ui.controller.redo(), true); assert.equal(test.ui.controller.export(), serializeNpcProject(empty));
  });

  it('retains future project files, invalid UTF-8 and unknown Lua byte-for-byte without replacing the current project', async () => {
    const test = setup(); await test.file(workspaceSource()); const before = test.ui.controller.export();
    const future = '{ "format": "npc-project", "schemaVersion": 999, "data": "exact" }';
    assert.equal(await test.file(future, 'future.json'), false);
    assert.equal(test.ui.controller.export(), before); assert.equal(await test.ui.exportOriginal(), true);
    assert.equal(await test.downloads.at(-1).text(), future);
    const invalid = new Uint8Array([0xef, 0xbb, 0xbf, 0xff, 0x00]);
    assert.equal(await test.file(invalid), false); assert.equal(test.ui.controller.export(), before);
    await test.ui.exportOriginal(); assert.deepEqual(new Uint8Array(await test.downloads.at(-1).arrayBuffer()), invalid);
    const lua = 'local arbitrary = function() error("DO NOT EXECUTE") end\n';
    assert.equal(await test.file(lua, 'opaque.lua'), true);
    assert.equal(test.ui.controller.editable(), false);
    assert.throws(() => test.ui.compile(), /PROJECT_OPAQUE_SEMANTICS/);
    assert.throws(() => test.ui.controller.compileLegacy(), /PROJECT_LEGACY_EXPORT_UNAVAILABLE/);
    await test.ui.exportOriginal(); assert.equal(await test.downloads.at(-1).text(), lua);
  });

  it('reads and copies valid legacy recovery but retains malformed/future envelopes without migration or writes', async () => {
    const indexedDB = new IDBFactory(), current = JSON.stringify({ state: JSON.parse(workspaceSource('Legacy recovery')), name: 'Recovered' });
    const record = { version: 1, revision: 4, current, previous: null };
    await seed(indexedDB, RECOVERY_DATABASE, 'checkpoints', 'editor', record);
    const valid = setup(indexedDB); assert.equal(await valid.ui.startup(), true);
    assert.match(valid.ui.compile(), /Legacy recovery/);
    assert.deepEqual(await createRecoveryStore(indexedDB).read(), record);
    const corruptDB = new IDBFactory(), future = { ...record, version: 99 };
    await seed(corruptDB, RECOVERY_DATABASE, 'checkpoints', 'editor', future);
    const corrupt = setup(corruptDB); assert.equal(await corrupt.ui.startup(), false);
    assert.equal(corrupt.ui.controller.project(), null); assert.equal(corrupt.workspace.getAllBlocks(false).length, 0);
    assert.match(corrupt.element('projectStatus').textContent, /RECOVERY_INVALID_RECORD/);
    await corrupt.ui.exportOriginal(); assert.deepEqual(JSON.parse(await corrupt.downloads.at(-1).text()), future);
    assert.deepEqual(await createRecoveryStore(corruptDB).read(), future);
  });

  it('discovers corrupt saved projects and exports their envelopes instead of overwriting them on startup', async () => {
    const indexedDB = new IDBFactory(), invalid = { version: 999, current: 'exact retained bytes', history: [], revision: 4 };
    await seed(indexedDB, PROJECT_DATABASE, 'projects', 'old-project', invalid);
    const test = setup(indexedDB);
    test.browser.localStorage.setItem(lastKey, JSON.stringify({ projectId: 'old-project', dialogueId: 'dialogue' }));
    assert.equal(await test.ui.startup(), false);
    assert.equal(test.ui.controller.project(), null);
    assert.match(test.element('projectStatus').textContent, /PROJECT_INVALID_CHECKPOINT/);
    await test.ui.exportOriginal(); assert.deepEqual(JSON.parse(await test.downloads.at(-1).text()), invalid);
    assert.deepEqual(await createProjectStore(indexedDB).list(), [{ key: 'old-project', record: invalid }]);
    assert.deepEqual(await createProjectStore(indexedDB).readRaw('old-project'), invalid);
    await assert.rejects(createProjectStore(indexedDB).read('old-project'), /PROJECT_INVALID_CHECKPOINT/);
  });

  it('reloads an admitted large project with independent history budgets instead of treating the whole envelope as one input file', async function () {
    this.timeout(15000);
    const indexedDB = new IDBFactory(), initial = setup(indexedDB); await initial.file(workspaceSource());
    const project = initial.ui.controller.project(), expanded = { ...project,
      presentation: { ...project.presentation, layout: { padding: 'x'.repeat(12 * 1024 * 1024) } } };
    const current = serializeNpcProject(expanded), record = { version: 1, projectId: project.project.id, revision: 4, current, history: [current, current] };
    assert.ok(new TextEncoder().encode(JSON.stringify(record)).length > 32 * 1024 * 1024);
    await seed(indexedDB, PROJECT_DATABASE, 'projects', project.project.id, record);
    const reopened = setup(indexedDB); reopened.browser.localStorage.setItem(lastKey, initial.browser.localStorage.getItem(lastKey));
    assert.equal(await reopened.ui.startup(), true);
    assert.equal(reopened.ui.controller.export(), current);
    assert.equal(reopened.ui.hasUnsavedWork(), false);
    assert.match(reopened.ui.compile(), /Hello/);
    assert.equal(await reopened.ui.exportOriginal(), true);
    assert.deepEqual(JSON.parse(await reopened.downloads.at(-1).text()), record);
    assert.deepEqual(await createProjectStore(indexedDB).read(project.project.id), record);
  });

  it('cancels file reads after JSON edits and leaves both the draft and business model intact', async () => {
    const test = setup(); await test.file(workspaceSource()); const before = test.ui.controller.export();
    let release;
    const reading = test.ui.onFileLoad({ target: { value: 'selected', files: [{ name: 'new.json', size: 20,
      arrayBuffer: () => new Promise(resolve => { release = resolve; }) }] } });
    test.element('projectJson').value = 'unapplied draft';
    test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    release(new TextEncoder().encode(workspaceSource('Late input')));
    assert.equal(await reading, false); assert.equal(test.ui.controller.export(), before);
    assert.equal(test.element('projectJson').value, 'unapplied draft');
    assert.match(test.element('projectStatus').textContent, /PROJECT_EDITOR_STALE_OPERATION/);
  });

  it('keeps pre-open commands non-destructive and exposes explicit errors for empty selections', async () => {
    const test = setup(); test.ui.changed();
    assert.equal(test.ui.hasUnsavedWork(), false);
    assert.equal(test.ui.export(), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_EDITOR_NO_PROJECT/);
    assert.equal(await test.ui.exportOriginal(), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_NO_ORIGINAL/);
    for (const [id, code] of [['projectCheckpoint', 'PROJECT_EDITOR_NO_PROJECT'], ['projectHistoryLoad', 'PROJECT_EDITOR_NO_PROJECT'],
      ['projectHistoryRestore', 'PROJECT_NO_HISTORY_SELECTION'], ['projectOpenSaved', 'PROJECT_NO_SAVED_SELECTION'],
      ['pendingOpen', 'PROJECT_EDITOR_DIALOGUE_SELECTION_REQUIRED']]) {
      test.element(id).click(); await settle(() => test.element('projectStatus').textContent.includes(code));
      assert.equal(test.ui.controller.project(), null);
    }
    test.element('projectUndo').click(); test.element('projectRedo').click();
    test.element('projectRefresh').click(); await settle(() => test.element('projectStatus').textContent === 'No saved projects');
    test.element('exampleSelect').value = '';
    assert.equal(await test.ui.loadExample(), false); assert.equal(await test.ui.loadNamedExample('constructor'), false);
    assert.match(test.element('projectStatus').textContent, /PROJECT_UNKNOWN_EXAMPLE/);
  });

  it('separates explicit legacy Lua export from typed compilation and never executes retained source', async () => {
    const test = setup(); assert.equal(await test.ui.loadNamedExample('delivery_quest'), true);
    assert.throws(() => test.ui.compile(), /PROJECT_OPAQUE_SEMANTICS/);
    test.element('projectCompatibility').click();
    await settle(() => test.element('projectStatus').textContent.includes('not typed IR'));
    assert.match(test.ui.compile(), /function create/);
    assert.equal(test.browser._npcState.nodes.length > 0, true);
    test.element('scriptName').value = ''; test.ui.changed(); await test.ui.controller.save();
    assert.equal(test.ui.controller.project().semantics.dialogues[0].name, 'my-npc');
    assert.throws(() => test.ui.compile(), /PROJECT_OPAQUE_SEMANTICS/);
    const raw = 'local opaque = "never execute this"', targets = test.ui.controller.project().semantics.targets;
    let next = 0;
    const opaque = projectFromOpaqueSource(raw, 'lua', 'Opaque business', targets, () => 'opaque-business-' + ++next, 'LUA_UNSUPPORTED_SOURCE');
    const direct = setup(); await direct.ui.controller.open(serializeNpcProject(opaque), opaque.semantics.dialogues[0].id);
    assert.equal(await direct.ui.exportOriginal(), true); assert.equal(await direct.downloads.at(-1).text(), raw);
    assert.equal(direct.ui.changed(), undefined); assert.equal(direct.workspace.getAllBlocks(false).length, 0);
    const workspaceOriginal = { ...opaque, preservation: { ...opaque.preservation,
      originals: opaque.preservation.originals.map(original => ({ ...original, kind: 'workspace' as const })) } };
    const other = setup(); await other.ui.controller.open(serializeNpcProject(workspaceOriginal), opaque.semantics.dialogues[0].id);
    assert.equal(await other.ui.exportOriginal(), true); assert.equal(await other.downloads.at(-1).text(), raw);
  });

  it('ignores duplicate export-locale changes without reopening or erasing a staged central-text edit', async () => {
    const test = setup(); await test.file(workspaceSource());
    await settle(() => !test.ui.hasUnsavedWork());
    const before = test.ui.controller.export(), draft = test.ui.businessDraft();
    draft.project.presentation.navigation.textEditing = { version: 1,
      textRef: draft.project.semantics.texts[0].id, key: draft.project.semantics.texts[0].key,
      values: JSON.stringify({ en: 'A pending translation' }), placeholders: '[]', locales: '' };
    const staged = test.ui.stageBusinessEdit(draft.project, draft.stamp);
    const raw = test.element('projectJson').value;
    const original = test.ui.controller.open; let opens = 0, pending = Promise.resolve();
    test.ui.controller.open = (...args) => { opens++; return pending = original(...args); };
    test.element('projectExportLocale').dispatchEvent(new test.browser.Event('change'));
    await pending;
    assert.equal(opens, 0, 'a blur event for the already committed locale must not replace the project');
    assert.equal(test.downloads.length, 0, 'no backup prompt or checkpoint is needed for an unchanged locale');
    assert.equal(test.ui.controller.export(), before);
    assert.equal(test.element('projectJson').value, raw);
    assert.equal(test.ui.businessDraft().stamp, staged.stamp);
    assert.equal(test.ui.businessDraft().dirty, true);
    assert.equal(await test.ui.applyBusinessDraft(staged.stamp), true);
    assert.equal(test.ui.controller.projectView().presentation.navigation.textEditing.values,
      JSON.stringify({ en: 'A pending translation' }));
    test.ui.dispose();
  });

  it('treats the export locale as business data, retaining UI-independent translations and missing-translation diagnostics', async () => {
    const test = setup(); await test.file(workspaceSource());
    const project = test.ui.controller.project(), translated = { ...project, semantics: { ...project.semantics,
      texts: project.semantics.texts.map(text => ({ ...text, values: { en: text.values.en, fr: 'Bonjour le joueur' } })) } };
    await test.file(serializeNpcProject(translated), 'translated.json');
    test.element('projectExportLocale').value = 'fr'; test.element('projectExportLocale').dispatchEvent(new test.browser.Event('change'));
    await settle(() => test.ui.controller.project().semantics.dialogueLocale === 'fr' && !test.ui.hasUnsavedWork());
    assert.match(test.ui.compile(), /Bonjour le joueur/);
    assert.equal(test.ui.controller.project().semantics.texts[0].values.en, 'Hello');
    test.element('projectExportLocale').value = 'ja'; test.element('projectExportLocale').dispatchEvent(new test.browser.Event('change'));
    await settle(() => test.ui.controller.project().semantics.dialogueLocale === 'ja' && !test.ui.hasUnsavedWork());
    assert.throws(() => test.ui.compile(), /PROJECT_MISSING_TRANSLATION/);
    assert.equal(test.ui.controller.project().semantics.texts[0].values.fr, 'Bonjour le joueur');
  });

  it('refuses oversized, unsupported and canceled inputs without touching current business data', async () => {
    const test = setup(); await test.file(workspaceSource()); const before = test.ui.controller.export();
    let reads = 0;
    const oversized = { target: { value: 'selected', files: [{ name: 'huge.json', size: PROJECT_LIMITS.bytes + 1, arrayBuffer: async () => { reads++; return new ArrayBuffer(0); } }] } };
    assert.equal(await test.ui.onFileLoad(oversized), false); assert.equal(reads, 0); assert.equal(oversized.target.value, '');
    assert.equal(await test.file('unsupported raw bytes', 'note.txt'), false);
    assert.match(test.element('projectStatus').textContent, /IMPORT_TYPE/);
    assert.equal(await test.ui.exportOriginal(), true); assert.equal(await test.downloads.at(-1).text(), 'unsupported raw bytes');
    assert.equal(await test.ui.onFileLoad({ target: { files: [] } }), false);
    assert.equal(await test.ui.onFileLoad({ target: {} }), false);
    test.accept(false); assert.equal(await test.file(workspaceSource('Canceled import')), false);
    assert.equal(test.ui.controller.export(), before);
    const directFailure = { target: { value: 'selected', files: [{ name: 'failure.json', size: 1, arrayBuffer: async () => { throw new Error('Read permission failure'); } }] } };
    assert.equal(await test.ui.onFileLoad(directFailure), false); assert.equal(test.ui.controller.export(), before);
    assert.match(test.element('projectStatus').textContent, /Read permission failure/);
    test.browser.URL.createObjectURL = () => { throw new Error('Download unavailable'); };
    assert.equal(test.ui.export(), false); assert.match(test.element('projectStatus').textContent, /Download unavailable/);
    assert.equal(test.ui.controller.export(), before);
  });

  it('copies legacy current/previous recovery deliberately and preserves raw envelopes for independent export', async () => {
    const indexedDB = new IDBFactory(), previous = JSON.stringify({ state: JSON.parse(workspaceSource('Before legacy replacement')), name: 'Previous' }),
      current = JSON.stringify({ state: JSON.parse(workspaceSource('Current legacy checkpoint')), name: 'Current' });
    const record = { version: 1, revision: 2, previous, current };
    await seed(indexedDB, RECOVERY_DATABASE, 'checkpoints', 'editor', record);
    const test = setup(indexedDB); await test.file(workspaceSource());
    await test.ui.restoreLegacy(true); assert.match(test.ui.compile(), /Before legacy replacement/);
    await test.ui.restoreLegacy(false); assert.match(test.ui.compile(), /Current legacy checkpoint/);
    await test.ui.exportLegacyRecovery(); assert.deepEqual(JSON.parse(await test.downloads.at(-1).text()), record);
    assert.deepEqual(await createRecoveryStore(indexedDB).read(), record);
    await seed(indexedDB, RECOVERY_DATABASE, 'checkpoints', 'editor', { ...record, previous: null });
    assert.equal(await test.ui.restoreLegacy(true), false); assert.match(test.element('projectStatus').textContent, /RECOVERY_NO_PREVIOUS/);
    assert.match(test.ui.compile(), /Current legacy checkpoint/);
  });

  it('drains a large autosave already owned at its host-task boundary without waking retired timers or accessing the DOM', async () => {
    const indexedDB = new IDBFactory(), test = setup(indexedDB);
    await test.file(workspaceSource());
    const project = test.ui.controller.project();
    project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, index) => ({ index }));
    await test.file(serializeNpcProject(project), 'large-project.json');
    await settle(() => !test.ui.hasUnsavedWork());
    const store = createProjectStore(indexedDB), previous = await store.read(project.project.id);
    const scheduled = [], cancelled = [];
    const originalSchedule = test.browser.setTimeout, originalCancel = test.browser.clearTimeout;
    test.browser.setTimeout = callback => { scheduled.push(callback); return 73; };
    test.browser.clearTimeout = handle => { cancelled.push(handle); };
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Owned before retirement', 'TEXT');
    test.ui.changed(); const expected = test.ui.controller.export();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(scheduled.length, 1); assert.equal(test.ui.hasUnsavedWork(), true);
    assert.deepEqual(await store.read(project.project.id), previous);
    const viewCount = test.views.length, originalElement = test.document.getElementById.bind(test.document);
    let reads = 0;
    test.document.getElementById = id => { reads++; return originalElement(id); };
    test.document.getElementById('projectStatus'); assert.equal(reads, 1); reads = 0;
    try {
      await test.ui.dispose();
      assert.equal(reads, 0); assert.equal(test.views.length, viewCount);
      assert.deepEqual(cancelled, [73]); assert.equal(scheduled.length, 1);
      const record = await store.read(project.project.id);
      assert.equal(record.current, expected); assert.equal(record.revision, previous.revision + 1);
      assert.deepEqual(record.history, previous.history);
    } finally {
      test.document.getElementById = originalElement;
      test.browser.setTimeout = originalSchedule; test.browser.clearTimeout = originalCancel;
    }
  });
  it('retires pending autosave success and failure without rendering after disposal, while keeping durable success', async () => {
    for (const refuses of [false, true]) {
      const indexedDB = new IDBFactory(), test = setup(indexedDB);
      await test.file(workspaceSource());
      const originalSave = test.ui.controller.save;
      let release;
      const waiting = new Promise<void>(resolve => { release = resolve; });
      let completed;
      const completion = new Promise<void>(resolve => { completed = resolve; });
      test.ui.controller.save = async (...args) => {
        await waiting;
        try { if (refuses) throw new Error('Delayed storage refusal'); return await originalSave(...args); }
        finally { completed(); }
      };
      test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Retired durable edit', 'TEXT');
      test.ui.changed();
      const viewCount = test.views.length, originalElement = test.document.getElementById.bind(test.document);
      let reads = 0;
      test.document.getElementById = id => { reads++; return originalElement(id); };
      test.document.getElementById('projectStatus'); assert.equal(reads, 1); reads = 0;
      const retirement = test.ui.dispose(); release();
      await completion; await retirement; await new Promise(resolve => setImmediate(resolve));
      assert.ok(retirement instanceof Promise, 'disposal must join owned work');
      assert.equal(reads, 0, 'retired callbacks must not access the DOM');
      assert.equal(test.views.length, viewCount);
      const record = await createProjectStore(indexedDB).read(test.ui.controller.project().project.id);
      assert.equal(record.current.includes('Retired durable edit'), !refuses);
      test.document.getElementById = originalElement;
    }
  });

  it('detaches handlers and refuses new operations on a retired interface', async () => {
    const test = setup(); await test.file(workspaceSource());
    const before = test.ui.controller.export(), checkpoint = test.element('projectCheckpoint');
    let saves = 0, reads = 0;
    test.ui.controller.save = async () => { saves++; };
    await test.ui.controller.save(); assert.equal(saves, 1); saves = 0;
    await test.ui.dispose(); await test.ui.dispose();
    checkpoint.click();
    assert.equal(await test.ui.loadNamedExample('welcome_kiosk'), false);
    const file = { name: 'retired.json', size: 1, arrayBuffer: async () => { reads++; return new ArrayBuffer(0); } };
    await file.arrayBuffer(); assert.equal(reads, 1); reads = 0;
    assert.equal(await test.ui.onFileLoad({ target: { files: [file] } }), false);
    test.ui.changed();
    test.ui.invalidate(); assert.equal(test.ui.hasUnsavedWork(), false);
    assert.throws(() => test.ui.previewSnapshot(), /PROJECT_UI_DISPOSED/);
    assert.throws(() => test.ui.compile(), /PROJECT_UI_DISPOSED/);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(saves, 0); assert.equal(reads, 0); assert.equal(test.ui.controller.export(), before);
  });

  it('retires an in-flight file read without replacing the project or touching its DOM', async () => {
    const test = setup(); await test.file(workspaceSource());
    const before = test.ui.controller.export(); let release;
    const bytes = new TextEncoder().encode(workspaceSource('Retired file replacement'));
    const pending = test.ui.onFileLoad({ target: { value: 'selection', files: [{ name: 'retired.json', size: bytes.length,
      arrayBuffer: () => new Promise(resolve => { release = resolve; }) }] } });
    let reads = 0; const original = test.document.getElementById.bind(test.document);
    test.document.getElementById = id => { reads++; return original(id); };
    test.document.getElementById('projectStatus'); assert.equal(reads, 1); reads = 0;
    const retirement = test.ui.dispose(); release(bytes);
    assert.equal(await pending, false); await retirement;
    assert.equal(reads, 0); assert.equal(test.ui.controller.export(), before);
    test.document.getElementById = original;
  });

  it('releases its pending admission yield on retirement without waking the old scheduler or adopting capture', async () => {
    const test = setup(); await test.file(workspaceSource());
    const before = test.ui.controller.export(), scheduled = [], cancelled = [];
    const nativeSchedule = test.browser.setTimeout, nativeCancel = test.browser.clearTimeout;
    test.browser.setTimeout = callback => { scheduled.push(callback); return 73; };
    test.browser.clearTimeout = handle => { cancelled.push(handle); };
    try {
      test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Closed admission', 'TEXT');
      const pending = test.ui.changed(true);
      for (let turn = 0; turn < 10; turn++) await Promise.resolve();
      assert.equal(scheduled.length, 1);
      const retired = test.ui.dispose();
      assert.equal(await pending, null); await retired;
      assert.deepEqual(cancelled, [73]); assert.equal(test.ui.controller.export(), before);
    } finally { test.browser.setTimeout = nativeSchedule; test.browser.clearTimeout = nativeCancel; }
  });

  it('starts a complete unsaved offline project when IndexedDB is absent without overwriting existing blocks', async () => {
    const noStore = setup(null);
    assert.equal(await noStore.ui.startup(), true);
    assert.ok(noStore.ui.controller.project());
    assert.match(noStore.ui.compile(), /welcome_kiosk/);
    assert.equal(noStore.ui.hasUnsavedWork(), true);
    assert.match(noStore.element('projectStatus').textContent, /PROJECT_STORAGE_UNAVAILABLE/);
    const before = noStore.ui.controller.export();
    assert.equal(await noStore.ui.startup(), false);
    assert.equal(noStore.ui.controller.export(), before);
    const occupied = setup(null); occupied.workspace.newBlock('npc_greeting');
    const state = JSON.stringify(Blockly.serialization.workspaces.save(occupied.workspace));
    assert.equal(await occupied.ui.startup(), false);
    assert.equal(occupied.ui.controller.project(), null);
    assert.equal(JSON.stringify(Blockly.serialization.workspaces.save(occupied.workspace)), state);
  });

  it('requires explicit manual backup after storage denial, without claiming the draft was persisted', async () => {
    const noStore = setup(null);
    await noStore.file(workspaceSource()); const before = noStore.ui.controller.export(), id = noStore.ui.controller.project().project.id;
    assert.equal(noStore.ui.hasUnsavedWork(), true); assert.match(noStore.element('projectStatus').textContent, /PROJECT_STORAGE_UNAVAILABLE/);
    noStore.browser.confirm = text => !text.includes('Persistent storage is unavailable');
    await noStore.ui.clear(); assert.equal(noStore.ui.controller.export(), before);
    assert.match(noStore.element('projectStatus').textContent, /PROJECT_EDITOR_MANUAL_BACKUP_UNCONFIRMED/);
    noStore.browser.confirm = () => true; await noStore.ui.clear();
    assert.notEqual(noStore.ui.controller.project().project.id, id);
    assert.equal(await noStore.downloads.at(-1).text(), before);
    assert.equal(noStore.ui.hasUnsavedWork(), true);
  });

  it('treats denied navigation storage as optional while keeping authoritative IndexedDB recovery', async () => {
    const test = setup();
    Object.defineProperty(test.browser, 'localStorage', { value: {
      getItem: () => { throw new DOMException('Navigation denied', 'SecurityError'); },
      setItem: () => { throw new DOMException('Navigation denied', 'SecurityError'); },
    } });
    assert.equal(await test.ui.startup(), true);
    assert.equal(test.ui.hasUnsavedWork(), false);
    assert.ok(test.ui.controller.project()); assert.match(test.ui.compile(), /function create/);
  });

  it('retains drafts across refused navigation and keeps a pending multi-dialogue selection when replacement is canceled', async () => {
    const test = setup(); await test.file(workspaceSource());
    const before = test.ui.controller.export(), project = test.ui.controller.project(), id = test.ui.controller.dialogueId();
    const combined = { ...project, semantics: { ...project.semantics,
      dialogues: [...project.semantics.dialogues, { ...project.semantics.dialogues[0], id: 'second-dialogue', rootNodeRef: null }],
      npcs: project.semantics.npcs.map(npc => ({ ...npc, dialogueRefs: [...npc.dialogueRefs, 'second-dialogue'] })) } };
    await test.file(serializeNpcProject(combined), 'combined.json');
    test.element('pendingDialogue').value = 'second-dialogue'; test.accept(false); test.element('pendingOpen').click();
    await settle(() => test.confirmations.length > 1);
    assert.equal(test.element('pendingProject').hidden, false); assert.equal(test.ui.controller.export(), before);
    test.element('projectJson').value = '{"draft":'; test.element('projectJson').dispatchEvent(new test.browser.Event('input'));
    test.element('projectDialogue').value = id; test.element('projectDialogue').dispatchEvent(new test.browser.Event('change'));
    await settle(() => test.confirmations.some(text => text.includes('Unapplied JSON')));
    assert.equal(test.element('projectDialogue').value, id); assert.equal(test.ui.controller.export(), before);
    const count = test.confirmations.length; test.element('projectUndo').click();
    await settle(() => test.confirmations.length > count);
    assert.equal(test.ui.controller.export(), before); assert.equal(test.element('projectJson').value, '{"draft":');
    test.ui.import(); assert.equal(test.element('projectFile').type, 'file');
  });

  it('labels unreadable saved rows by key, preserves their raw envelope and treats missing history as empty', async () => {
    const factory = new IDBFactory(); await seed(factory, PROJECT_DATABASE, 'projects', 'unreadable', { version: 99, extra: 'Keep exact' });
    const test = setup(factory); await test.file(workspaceSource());
    test.element('projectRefresh').click(); await settle(() => test.element('savedProjects').options.length === 2);
    const row = [...test.element('savedProjects').options].find(option => option.textContent === 'unreadable'); assert.ok(row);
    test.element('savedProjects').value = row.value; const before = test.ui.controller.export();
    test.element('projectOpenSaved').click(); await settle(() => /PROJECT_INVALID_CHECKPOINT/.test(test.element('projectStatus').textContent));
    assert.equal(test.ui.controller.export(), before); await test.ui.exportOriginal();
    assert.deepEqual(JSON.parse(await test.downloads.at(-1).text()), { version: 99, extra: 'Keep exact' });
    const emptyFactory = new IDBFactory(), unsaved = setup(emptyFactory);
    const project = test.ui.controller.project(); await unsaved.ui.controller.open(before, project.semantics.dialogues[0].id);
    unsaved.element('projectHistoryLoad').click(); await settle(() => unsaved.element('projectHistory').options.length === 0);
    assert.equal(await createProjectStore(emptyFactory).read(project.project.id), undefined);
  });

  it('captures storage fixture failures and restores the host after actual open and transaction errors', async () => {
    const factory = new IDBFactory();
    const future = await new Promise<IDBDatabase>(resolve => { const request = factory.open(PROJECT_DATABASE, PROJECT_DATABASE_VERSION + 1); request.onsuccess = () => resolve(request.result); });
    future.close(); await assert.rejects(seed(factory, PROJECT_DATABASE, 'projects', 'bad', {}, 1), { name: 'VersionError' });
    const other = new IDBFactory(), interrupted = { open(database, version) {
      const request = other.open(database, version);
      request.addEventListener('success', () => {
        const db = request.result, original = db.transaction.bind(db);
        db.transaction = (...args) => { const transaction = original(...args); queueMicrotask(() => transaction.abort()); return transaction; };
      });
      return request;
    } };
    await assert.rejects(seed(interrupted, PROJECT_DATABASE, 'projects', 'bad', {}));
    assert.equal(await createProjectStore(other).readRaw('bad'), undefined);
  });

  it('imports localized examples as business text independently of the subsequent UI language', async () => {
    const test = setup();
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: test.browser.localStorage, configurable: true });
    try {
      setLocale('fr'); test.element('exampleSelect').value = 'welcome_kiosk'; assert.equal(await test.ui.loadExample(), true);
      const project = test.ui.controller.project(); assert.equal(project.semantics.dialogueLocale, 'fr');
      assert.ok(project.semantics.texts.every(text => typeof text.values.fr === 'string' && text.values.en === undefined));
      const before = test.ui.compile(); setLocale('en'); assert.equal(test.ui.compile(), before);
      test.element('scriptName').value = ''; test.ui.changed(); await test.ui.controller.save();
      assert.equal(test.ui.controller.project().semantics.dialogues[0].name, 'my-npc');
    } finally {
      setLocale('en'); Reflect.deleteProperty(globalThis, 'localStorage');
      Object.defineProperties(globalThis, Object.fromEntries([['localStorage', previous]].filter(([, descriptor]) => descriptor)));
    }
  });

  it('abandons startup recovery when a real workspace edit or a newer file read arrives first', async () => {
    const factory = new IDBFactory(), test = setup(factory);
    test.browser.localStorage.setItem(lastKey, JSON.stringify({ projectId: 'missing', dialogueId: 'missing' }));
    const startup = test.ui.startup(); test.workspace.newBlock('npc_greeting');
    assert.equal(await startup, false); assert.equal(test.ui.controller.project(), null);
    const empty = setup(factory); const booting = empty.ui.startup(); empty.ui.changed();
    assert.equal(await booting, false); assert.equal(empty.ui.controller.project(), null);
    const files = setup(); let release;
    const slow = { target: { value: 'selected', files: [{ name: 'slow.json', size: 1, type: '', arrayBuffer: () => new Promise(resolve => { release = resolve; }) }] } };
    const reading = files.ui.onFileLoad(slow); assert.equal(slow.target.value, ''); await files.file(workspaceSource('Later file'));
    const saved = files.ui.controller.export(); release(new TextEncoder().encode(workspaceSource('Slow file')));
    assert.equal(await reading, false); assert.equal(files.ui.controller.export(), saved);
    assert.match(files.ui.compile(), /Later file/); assert.match(files.element('projectStatus').textContent, /PROJECT_EDITOR_STALE_OPERATION/);
  });
  it('also abandons recovery when a user edit arrives during the project or legacy record read', async () => {
    for (const phase of ['project', 'legacy']) for (const mutation of ['workspace', 'epoch']) {
      const factory = new IDBFactory();
      if (phase === 'project') {
        const first = setup(factory); await first.file(workspaceSource('Preserve saved authority'));
      } else {
        await seed(factory, RECOVERY_DATABASE, 'checkpoints', 'editor', { version: 1, revision: 1,
          current: JSON.stringify({ state: JSON.parse(workspaceSource('Preserve legacy archive')), name: 'Archive' }), previous: null });
      }
      const store = createProjectStore(factory), before = await store.list();
      let test, projectOpens = 0, interrupted = false;
      const host = { open(database, version) {
        const request = factory.open(database, version);
        request.addEventListener('success', () => {
          if (database === PROJECT_DATABASE) projectOpens++;
          if (phase === 'project' && projectOpens === 2 || phase === 'legacy' && database === RECOVERY_DATABASE) {
            interrupted = true;
            if (mutation === 'workspace') test.workspace.newBlock('npc_greeting');
            else test.ui.changed();
          }
        });
        return request;
      } };
      test = setup(host); assert.equal(await test.ui.startup(), false); assert.equal(interrupted, true);
      assert.equal(test.ui.controller.project(), null); assert.deepEqual(await store.list(), before);
      assert.equal(test.workspace.getAllBlocks(false).length, mutation === 'workspace' ? 1 : 0);
    }
  });

  it('admits isolated scenarios through project history without duplicate authority or loss of stale drafts', async () => {
    const test = setup();
    const empty = createIsolatedSimulationScenario('fixture-a', 'dialogue-a', 'npc-a', 'Fixture');
    assert.equal(await test.ui.saveScenario(empty, ''), false);
    assert.equal(await test.ui.saveScenario({}, ''), false);
    await test.file(workspaceSource());
    const stamp = () => JSON.stringify([test.ui.controller.dialogueId(), projectSemanticSnapshot(test.ui.controller.project())]);
    const document = test.ui.controller.project(), dialogue = document.semantics.dialogues[0];
    const fixture = createIsolatedSimulationScenario('fixture-a', dialogue.id, dialogue.npcRef, 'Fixture');
    const before = test.ui.controller.export(), origin = stamp();
    assert.deepEqual(test.ui.simulationInputState(), { jsonDirty: false, legacy: false });
    assert.equal(await test.ui.saveScenario(fixture, origin), true);
    assert.equal(test.ui.controller.project().semantics.scenarios.length, 1);
    assert.equal(await test.ui.saveScenario({ ...fixture, name: 'Updated' }, stamp()), true);
    assert.equal(test.ui.controller.project().semantics.scenarios.length, 1);
    assert.equal(test.ui.controller.project().semantics.scenarios[0].name, 'Updated');
    assert.equal(await test.ui.saveScenario({ ...fixture, id: 'fixture-b' }, stamp()), true);
    assert.equal(await test.ui.saveScenario({ ...fixture, name: 'Updated again' }, stamp()), true);
    assert.deepEqual(test.ui.controller.project().semantics.scenarios.map(row => row.id), ['fixture-a', 'fixture-b']);
    const saved = test.ui.controller.export();
    assert.equal(await test.ui.saveScenario(fixture, origin), false); assert.equal(test.ui.controller.export(), saved);
    assert.equal(await test.ui.saveScenario({ ...fixture, id: dialogue.id }, stamp()), false);
    assert.match(test.element('projectStatus').textContent, /SIMULATION_INVALID_PROJECT/);
    assert.equal(test.ui.controller.export(), saved);
    test.element('projectUndo').click(); await settle(() => test.ui.controller.project().semantics.scenarios[0].name === 'Updated');
    test.element('projectUndo').click(); await settle(() => test.ui.controller.project().semantics.scenarios.length === 1);
    test.element('projectUndo').click(); await settle(() => test.ui.controller.project().semantics.scenarios[0].name === 'Fixture');
    test.element('projectUndo').click(); await settle(() => test.ui.controller.export() === before);
    test.element('projectRedo').click(); await settle(() => test.ui.controller.project().semantics.scenarios.length === 1);
    assert.equal(await test.ui.loadNamedExample('delivery_quest'), true);
    test.element('projectCompatibility').click(); await settle(() => test.ui.simulationInputState().legacy);
    const legacyDialogue = test.ui.controller.project().semantics.dialogues[0];
    const legacyFixture = createIsolatedSimulationScenario('legacy-fixture', legacyDialogue.id, legacyDialogue.npcRef, 'Not typed');
    assert.equal(await test.ui.saveScenario(legacyFixture, stamp()), false);
    assert.equal(await test.ui.saveScenario(fixture, stamp()), false);
    const reloaded = setup(); assert.equal(await reloaded.file(saved), true);
    const reloadedStamp = JSON.stringify([reloaded.ui.controller.dialogueId(), projectSemanticSnapshot(reloaded.ui.controller.project())]);
    reloaded.element('projectJson').value = 'Unapplied project draft'; reloaded.element('projectJson').dispatchEvent(new reloaded.browser.Event('input'));
    assert.equal(reloaded.ui.simulationInputState().jsonDirty, true);
    assert.equal(await reloaded.ui.saveScenario(fixture, reloadedStamp), false);
    assert.equal(reloaded.element('projectJson').value, 'Unapplied project draft');
    assert.equal(reloaded.ui.controller.export(), saved);
  });

  it('reports actual identity allocation denial without partially adopting the edited workspace', async () => {
    const test = setup(); await test.file(workspaceSource());
    const before = test.ui.controller.export(), id = test.ui.controller.project().project.id, uuid = test.browser.crypto.randomUUID;
    test.workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Retry this view', 'TEXT');
    try {
      test.browser.crypto.randomUUID = () => { throw new DOMException('Identity allocation denied', 'SecurityError'); };
      test.ui.changed(); assert.match(test.element('projectStatus').textContent, /Identity allocation denied/);
      assert.equal(test.ui.controller.export(), before);
      assert.equal((await createProjectStore(test.browser.indexedDB).read(id)).current, before);
      assert.equal(test.workspace.getBlocksByType('npc_greeting', false)[0].getFieldValue('TEXT'), 'Retry this view');
      assert.throws(() => test.ui.compile(), /AUTHORING_UNCAPTURED_WORKSPACE/);
    } finally { test.browser.crypto.randomUUID = uuid; }
    test.ui.changed(); await test.ui.controller.save(); assert.match(test.ui.compile(), /Retry this view/);
  });

  it('refuses export from a newer live workspace before capture, and accepts an exact visual undo without mutating the project', async () => {
    const test = setup(); await test.file(workspaceSource('Applied authority'));
    const before = test.ui.controller.export(), block = test.workspace.getBlocksByType('npc_greeting', false)[0];
    block.setFieldValue('Unapplied visual change', 'TEXT');
    assert.equal(test.ui.hasUnsavedWork(), true);
    assert.throws(() => test.ui.compile(), /AUTHORING_UNCAPTURED_WORKSPACE/);
    assert.equal(test.ui.controller.export(), before);
    block.setFieldValue('Applied authority', 'TEXT');
    assert.equal(test.ui.hasUnsavedWork(), false);
    assert.match(test.ui.compile(), /Applied authority/);
    assert.equal(test.ui.controller.export(), before);
  });
});
