/** Real file-open Worker, revision cancellation and the identical local fallback. */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { compileProjectDialogue, projectFromDialogue, serializeNpcProject, projectSemanticSnapshot } from '../../dist/project/NpcProject.js';
import { performanceCorpus, performanceWorkspace } from '../performance/corpus.mjs';
import { examples } from '../../ui/src/examples/index.js';
import { highlight } from '../../ui/src/highlight.js';

const editor = new URL('../../ui/index.html', import.meta.url).href;
const ready = page => page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork() && window._npcPreview?.status().pending === false');
const current = page => page.locator('#luaOutput').getAttribute('data-preview-state');
const small = JSON.stringify({ blocks: { languageVersion: 0, blocks: [
  { type: 'npc_greeting', fields: { TEXT: 'Worker welcome', PROJECT_ID: 'preview', MODULE_ID: 'main' } },
] } });

test('owned native neighbourhood index preserves every ordered search and BFCache retirement', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const { page, errors } = await open(browser);
    await load(page, JSON.stringify(performanceWorkspace(250)));
    const proof = await page.evaluate(`(async()=>{
      const ws=Blockly.getMainWorkspace(),native=Blockly.ConnectionDB.prototype.getNeighbours;
      await new Promise(resolve=>setTimeout(resolve,300));
      const blocks=ws.getAllBlocks(false),databases=ws.connectionDBList.filter(Boolean);
      const connections=blocks.flatMap(block=>[block.previousConnection,block.nextConnection,block.outputConnection,...block.inputList.map(input=>input.connection)]).filter(Boolean);
      const nativeMove=Blockly.RenderedConnection.prototype.moveTo,moves=connections.map(point=>point.moveTo);
      const ownedMoves=connections.every(point=>Object.hasOwn(point,'moveTo')&&point.moveTo!==nativeMove);
      let points=0,comparisons=0;
      for(const block of blocks)for(const point of [block.previousConnection,block.nextConnection,block.outputConnection,...block.inputList.map(input=>input.connection)].filter(Boolean)){
        points++;
        for(const radius of [0,28,64]){
          const actual=point.dbOpposite.getNeighbours(point,radius),expected=native.call(point.dbOpposite,point,radius);
          if(actual.length!==expected.length||actual.some((connection,index)=>connection!==expected[index]))throw new Error('NATIVE_NEIGHBOUR_ORDER_CHANGED');
          comparisons++;
        }
      }
      const point=blocks.flatMap(block=>[block.previousConnection,block.nextConnection,block.outputConnection,...block.inputList.map(input=>input.connection)]).find(Boolean);
      let reads=0;const dynamic={get x(){return reads++===0?point.x:point.x+500;},y:point.y};
      const expected=native.call(point.dbOpposite,dynamic,28),nativeReads=reads;reads=0;
      const actual=point.dbOpposite.getNeighbours(dynamic,28),dynamicReads=reads;
      const dynamicEquivalent=actual.length===expected.length&&actual.every((connection,index)=>connection===expected[index]);
      const indexed=databases.every(db=>Object.hasOwn(db,'getNeighbours')&&db.getNeighbours!==native);
      const methods=databases.map(db=>db.getNeighbours);
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
      const preserved=databases.every((db,index)=>db.getNeighbours===methods[index])&&connections.every((point,index)=>point.moveTo===moves[index]);
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
      await window._npcPreview.flush();
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false}));
      const retired=databases.every(db=>!Object.hasOwn(db,'getNeighbours')&&!Object.hasOwn(db,'addConnection')&&!Object.hasOwn(db,'removeConnection')&&db.getNeighbours===native)
        &&connections.every(point=>!Object.hasOwn(point,'moveTo')&&point.moveTo===nativeMove);
      return {blocks:blocks.length,points,comparisons,indexed,ownedMoves,preserved,retired,dynamicEquivalent,nativeReads,dynamicReads};
    })()`);
    assert.equal(proof.blocks, 499); assert.equal(proof.points, 1497); assert.equal(proof.comparisons, 4491);
    assert.equal(proof.indexed, true); assert.equal(proof.preserved, true); assert.equal(proof.retired, true);
    assert.equal(proof.ownedMoves, true);
    assert.equal(proof.dynamicEquivalent, true); assert.equal(proof.nativeReads, 1); assert.equal(proof.dynamicReads, 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('owned native relocation releases removed blocks and connections while the workspace stays alive', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const { page, errors } = await open(browser);
    const owned = await page.evaluate(`(()=>{
      const ws=Blockly.getMainWorkspace();Blockly.Events.disable();
      try {
        const block=ws.newBlock('npc_greeting');block.initSvg();block.render();
        const points=block.getConnections_(true),installed=points.every(point=>Object.hasOwn(point,'moveTo'));
        window.__retiredNativeBlock=new WeakRef(block);
        window.__retiredNativeConnections=points.map(point=>new WeakRef(point));
        block.dispose(false,false);
        return {installed,connections:points.length,removed:points.every(point=>!Object.hasOwn(point,'moveTo'))};
      } finally {Blockly.Events.enable();}
    })()`);
    assert.equal(owned.installed, true); assert(owned.connections > 0); assert.equal(owned.removed, true);
    // Native bump timers retain their block until delivery; wait for their
    // actual callback and leave the evaluating job before forcing collection.
    await page.waitForTimeout(400);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('HeapProfiler.collectGarbage');
    const retained = await page.evaluate(`({block:window.__retiredNativeBlock.deref()!==undefined,
      connections:window.__retiredNativeConnections.filter(reference=>reference.deref()!==undefined).length,
      live:Blockly.getMainWorkspace()!==null})`);
    assert.equal(retained.live, true); assert.equal(retained.block, false); assert.equal(retained.connections, 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

async function open(browser, mode = 'worker') {
  const context = await browser.newContext({ offline: true, viewport: { width: 1280, height: 900 } });
  await context.addInitScript(`
    window.__previewWorkers=[]; window.__previewRequests=[]; window.__previewPosted=0; window.__previewTerminated=0; window.__holdPreview=false;
    const NativeWorker=window.Worker;
    window.Worker=class extends NativeWorker {
      constructor(url){ super(url);
        this.addEventListener('message', event=>{ if(this.previewOwned&&window.__holdPreview){this.held=event.data;event.stopImmediatePropagation();} });
      }
      postMessage(data){if(typeof data.project==='string'){if(!this.previewOwned){this.previewOwned=true;window.__previewWorkers.push(this);}window.__previewRequests.push(data);window.__previewPosted++;}super.postMessage(data);}
      terminate(){if(this.previewOwned)window.__previewTerminated++;super.terminate();}
    };
  `);
  if (mode === 'absent') await context.addInitScript('window.Worker=undefined');
  if (mode === 'denied') await context.addInitScript(`
    document.addEventListener('DOMContentLoaded',()=>{ const policy=document.createElement('meta');
      policy.httpEquiv='Content-Security-Policy';policy.content="worker-src 'none'";document.head.append(policy); },{once:true});
  `);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', errors.push.bind(errors)); page.on('dialog', dialog => dialog.accept());
  await page.goto(editor); await ready(page); return { context, page, errors };
}
async function load(page, source = small) {
  const opened = await page.evaluate(`(async source=>{const file=new File([source],'preview.json',{type:'application/json'});
    return await window.onFileLoad({target:{files:[file],value:''}});})(${JSON.stringify(source)})`);
  assert.equal(opened, true, await page.locator('#projectStatus').textContent());
  await ready(page);
}

test('file-open Worker coalesces edits, ignores selection, preserves connections and leaves unchanged highlighted output intact', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const { page, errors } = await open(browser); await load(page);
    assert.equal(await page.evaluate('window._npcPreview.mode()'), 'worker'); assert.equal(await current(page), 'current');
    const baseline = await page.evaluate('({posts:window.__previewPosted,revision:window._npcPreview.status().revision})');
    await page.evaluate(`(()=>{const ws=Blockly.getMainWorkspace(),root=ws.getBlocksByType('npc_greeting',false)[0];
      for(let i=0;i<30;i++)ws.fireChangeListener({type:Blockly.Events.SELECTED,isUiEvent:true,newElementId:root.id});})()`);
    assert.deepEqual(await page.evaluate('({posts:window.__previewPosted,revision:window._npcPreview.status().revision})'), baseline);
    await page.evaluate(`(()=>{const ws=Blockly.getMainWorkspace(),root=ws.getBlocksByType('npc_greeting',false)[0];
      root.setFieldValue('Completed coalesced edit','TEXT');
      for(let i=0;i<30;i++)ws.fireChangeListener({type:'change',isUiEvent:false});})()`);
    await ready(page); assert.match(await page.locator('#luaOutput').textContent(), /Completed coalesced edit/);
    const requests = await page.evaluate('window.__previewRequests.slice(-2)');
    assert.equal(await page.evaluate('window.__previewPosted'), baseline.posts + 2,
      JSON.stringify(requests.map(request => ({ revision: request.revision, project: JSON.parse(request.project) }))));
    assert.equal(requests.filter(request => typeof request.workspace === 'string').length, 1, 'one complete capture');
    assert.equal(requests.filter(request => request.workspace === undefined).length, 1, 'one admitted preview');
    await page.evaluate(`(()=>{window.__firstHighlightedNode=document.getElementById('luaOutput').firstChild;
      document.getElementById('scriptName').dispatchEvent(new Event('input'));})()`);
    await ready(page); assert.equal(await page.evaluate('window.__firstHighlightedNode===document.getElementById("luaOutput").firstChild'), true);
    await page.evaluate(`(()=>{const ws=Blockly.getMainWorkspace(),root=ws.getBlocksByType('npc_greeting',false)[0];
      Blockly.Events.setGroup(true);
      const choice=ws.newBlock('npc_choice'),say=ws.newBlock('npc_say');say.setFieldValue('Connected target','TEXT');
      say.initSvg();say.render();choice.initSvg();choice.render();
      choice.getInput('ACTIONS').connection.connect(say.previousConnection);
      root.getInput('CHOICES').connection.connect(choice.previousConnection);
      ws.fireChangeListener({type:'move',isUiEvent:true,oldParentId:null,newParentId:root.id});Blockly.Events.setGroup(false);})()`);
    await ready(page); assert.match(await page.locator('#luaOutput').textContent(), /Connected target/);
    const project = await page.evaluate('window._npcProject.project()');
    assert.equal(project.semantics.nodes.length, 2); assert.equal(project.semantics.choices.length, 1);
    assert.equal(project.semantics.choices[0].nodeRef, project.semantics.nodes.find(node => node.id !== project.semantics.dialogues[0].rootNodeRef).id);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

function readGroupedLayout(pre) {
  const document = pre.ownerDocument, browser = document.defaultView;
  const groups = Array.from(pre.querySelectorAll(':scope > .lua-layout-group'));
  browser.__luaEdgeGroups = [groups[0], groups.at(-1)];
  const markup = groups.map(group => group.innerHTML).join('');
  const dimensions = [pre.scrollWidth, pre.scrollHeight];
  return { markup, dimensions, groups: groups.length, layout: browser.getComputedStyle(groups[0]).contain };
}

function readGroupedSelection(pre) {
  const document = pre.ownerDocument, groups = [...pre.children];
  const range = document.createRange(); range.selectNodeContents(pre);
  const selection = document.getSelection(); selection.removeAllRanges(); selection.addRange(range);
  const selected = selection.toString(); selection.removeAllRanges();
  const edges = document.defaultView.__luaEdgeGroups;
  return { markup: groups.map(group => group.innerHTML).join(''), selected,
    dimensions: [pre.scrollWidth, pre.scrollHeight], scroll: [pre.scrollTop, pre.scrollLeft],
    sameGroups: groups[0] === edges[0] && groups.at(-1) === edges[1] };
}

function movePreviewScroll(pre) {
  pre.scrollTop = 122222; pre.scrollLeft = 111;
  return [pre.scrollTop, pre.scrollLeft];
}

test('a large Lua preview keeps its complete markup, layout, native selection and live scroll across a grouped update', { timeout: 180000 }, async () => {
  // Verify node-side observer behavior too, including a replaced last group.
  const fixture = new JSDOM('<pre><span class="lua-layout-group" style="contain:layout">a</span><span class="lua-layout-group">b</span></pre>');
  try {
    const pre = fixture.window.document.querySelector('pre');
    assert.deepEqual(readGroupedLayout(pre), { markup: 'ab', dimensions: [0, 0], groups: 2, layout: 'layout' });
    assert.deepEqual(movePreviewScroll(pre), [122222, 111]);
    assert.deepEqual(readGroupedSelection(pre), { markup: 'ab', dimensions: [0, 0], scroll: [122222, 111], selected: 'ab', sameGroups: true });
    pre.lastChild.replaceWith(pre.lastChild.cloneNode(true));
    assert.equal(readGroupedSelection(pre).sameGroups, false);
    pre.firstChild.replaceWith(pre.firstChild.cloneNode(true));
    assert.equal(readGroupedSelection(pre).sameGroups, false);
  } finally { fixture.window.close(); }
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, viewport: { width: 1600, height: 1000 } });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.goto(editor);
    const idle = `window._npcProject?.projectView() && !window._npcPreview.status().pending && !window._npcProject.hasUnsavedWork()`;
    await page.waitForFunction(idle);
    const source = JSON.stringify(performanceWorkspace(5000));
    await page.locator('#projectFile').setInputFiles({ name: 'balanced-5000.json', mimeType: 'application/json', buffer: Buffer.from(source) });
    await page.waitForFunction(`${idle} && window._npcProject.projectView().semantics.nodes.length === 5000`, undefined, { timeout: 90000 });
    await page.locator('#codeTools summary').click();
    const output = page.locator('#luaOutput');
    const original = await output.textContent();
    const before = await output.evaluate(readGroupedLayout);
    assert.ok(before.groups > 100); assert.equal(before.layout, 'layout');
    assert.equal(before.markup, highlight(original));
    const scroll = await output.evaluate(movePreviewScroll);
    assert.deepEqual(scroll, [122222, 111]);
    await page.evaluate(`Blockly.getMainWorkspace().getTopBlocks(false)[0].setFieldValue('PERF_TEST_0','TEXT')`);
    await page.waitForFunction(`${idle} && document.getElementById('luaOutput').textContent.includes('PERF_TEST_0')`);
    const edited = original.replaceAll('"PERF_NODE_0"','"PERF_TEST_0"');
    const after = await output.evaluate(readGroupedSelection);
    assert.ok(after.markup === highlight(edited), 'Complete native highlight HTML');
    assert.equal(after.selected.length, edited.length); assert.ok(after.selected === edited, 'Complete native selection');
    assert.deepEqual(after.dimensions, before.dimensions); assert.deepEqual(after.scroll, scroll); assert.equal(after.sameGroups, true);
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getAllBlocks(false).length'), 9999);
    assert.equal(await page.evaluate('document.getElementById("projectJson").value === window._npcProject.export()'), true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('actual Worker results held across a newer edit cannot overwrite it; cancellation terminates the busy owner', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const { page, errors } = await open(browser); await load(page);
    const initial = await page.evaluate('window.__previewTerminated');
    await page.evaluate(`(()=>{window.__holdPreview=true;const root=Blockly.getMainWorkspace().getBlocksByType('npc_greeting',false)[0];root.setFieldValue('Retired worker value','TEXT');})()`);
    await page.waitForFunction('window.__previewWorkers.some(worker=>worker.held)');
    assert.equal(await current(page), 'pending');
    await page.evaluate(`(()=>{window.__retiredPreviewWorker=window.__previewWorkers.find(worker=>worker.held);
      window.__holdPreview=false;Blockly.getMainWorkspace().getBlocksByType('npc_greeting',false)[0].setFieldValue('Current worker value','TEXT');})()`);
    await ready(page); assert.match(await page.locator('#luaOutput').textContent(), /Current worker value/);
    assert.equal(await page.evaluate('window.__previewTerminated'), initial + 1);
    await page.evaluate(`(()=>{const old=window.__retiredPreviewWorker;
      old.dispatchEvent(new MessageEvent('message',{data:old.held}));old.onerror(new ErrorEvent('error',{message:'Retired transport failure',cancelable:true}));})()`);
    assert.match(await page.locator('#luaOutput').textContent(), /Current worker value/);
    assert.doesNotMatch(await page.locator('#luaOutput').textContent(), /Retired worker value/);
    assert.equal(await page.evaluate('window._npcPreview.mode()'), 'worker'); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('file-open unavailable/CSP-denied Workers use the same complete compiler and never accept opaque Lua as executable semantics', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    let id = 0;
    const project = projectFromDialogue(performanceCorpus(250, 'balanced'),
      { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'offline-preview-' + ++id);
    const expected = compileProjectDialogue(project, project.semantics.dialogues[0].id).lua;
    for (const mode of ['absent', 'denied']) {
      const { page, context, errors } = await open(browser, mode); await load(page, serializeNpcProject(project));
      assert.equal(await page.evaluate('window._npcPreview.mode()'), 'fallback'); assert.equal(await current(page), 'current');
      assert.equal(await page.locator('#luaOutput').textContent(), expected);
      assert.equal(await page.evaluate('window._npcProject.project().semantics.nodes.length'), 250);
      const revision = await page.evaluate('window._npcPreview.status().revision');
      await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_graph_node",false)[0].setFieldValue("Fallback current full edit","TEXT")');
      await page.waitForFunction('window._npcPreview.status().revision>' + revision + ' && !window._npcPreview.status().pending');
      await ready(page); assert.match(await page.locator('#luaOutput').textContent(), /Fallback current full edit/);
      assert.equal(await page.evaluate('window._npcProject.project().semantics.nodes.length'), 250);
      await page.evaluate(`(async()=>{const source=${JSON.stringify('function create(d,b)\n_G.NPCC_EXECUTED=true\nreturn nil\nend')};
        await window.onFileLoad({target:{files:[new File([source],'opaque.lua',{type:'text/plain'})],value:''}});})()`);
      await ready(page); assert.equal(await current(page), 'blocked');
      assert.equal(await page.evaluate('window.NPCC_EXECUTED'), undefined);
      assert.match(await page.locator('#luaOutput').textContent(), /PROJECT_OPAQUE_SEMANTICS/);
      assert.deepEqual(errors, []); await context.close();
    }
  } finally { await browser.close(); }
});

test('bundled capture Worker matches exact admitted capture for all fixed topologies and six-locale examples', { timeout: 180000 }, async () => {
  const directory = fileURLToPath(new URL('../../ui/src/', import.meta.url));
  const worker = await build({ entryPoints: [directory + 'projectCaptureWorker.js'], bundle: true, format: 'iife', platform: 'browser', minify: true, write: false });
  const preparation = await build({ stdin: { resolveDir: directory, contents: `
    import Blockly from 'blockly/core-browser.js';
    import {registerAllBlocks} from './blocks/index.js';
    import {importProjectWorkspace} from './projectWorkspace.js';
    import {projectBlocklyProjection} from './projectProjection.js';
    import {serializeNpcProject} from '../../src/project/NpcProject.ts';
    import {compileProjectCapture} from './projectCaptureCompile.js';
    import {withLocale} from './i18n.js';
    registerAllBlocks(Blockly);
    globalThis.prepareCapture=input=>withLocale(input.locale,()=>{
      Blockly.Events.disable();
      try {
        let next=0;const allocate=()=> 'browser-capture-'+ ++next;
        let project=input.project?JSON.parse(input.project):importProjectWorkspace(Blockly,JSON.stringify(input.workspace),'Capture',input.targets,allocate).project;
        const dialogueId=project.semantics.dialogues[0].id;
        const projected=input.workspace?null:projectBlocklyProjection(Blockly,project,dialogueId,allocate);
        if(projected)project=projected.project;
        const state=input.workspace??projected.state;
        const request={version:1,revision:1,project:serializeNpcProject(project),workspace:JSON.stringify(state),
          name:project.semantics.dialogues[0].name,dialogueId,allocationPrefix:'browser-owned',locale:input.locale};
        return {request,expected:compileProjectCapture(Blockly,request)};
      }finally{Blockly.Events.enable();}
    });` }, bundle: true, format: 'iife', platform: 'browser', minify: true, write: false });
  const targets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
  const cases = [];
  for (const size of [250, 1000, 5000]) for (const topology of ['balanced', 'chain', 'shared', 'conditions']) {
    let next = 0; const project = projectFromDialogue(performanceCorpus(size, topology), targets, () => 'fixed-capture-' + ++next);
    cases.push({ project: serializeNpcProject(project), locale: 'fr', size, topology });
  }
  for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) for (const workspace of Object.values(examples)) cases.push({ workspace, locale, targets });
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage(), errors = []; page.on('pageerror', errors.push.bind(errors));
    await page.addScriptTag({ content: preparation.outputFiles[0].text });
    for (const input of cases) {
      const pair = await page.evaluate('(input=>prepareCapture(input))(' + JSON.stringify(input) + ')');
      const actual = await page.evaluate(`(async ({ code, request }) => {
        const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
        const owner = new Worker(url); URL.revokeObjectURL(url);
        try { return await new Promise((resolve, reject) => {
          owner.onmessage = event => resolve(event.data); owner.onerror = event => reject(new Error(event.message)); owner.postMessage(request);
        }); } finally { owner.terminate(); }
      })(${JSON.stringify({ code: worker.outputFiles[0].text, request: pair.request })})`);
      assert.deepEqual(actual, pair.expected);
      if (input.size) {
        assert.equal(actual.supported, true); assert.deepEqual(actual.diagnostics, []);
        assert.equal(JSON.parse(actual.project).semantics.nodes.length, input.size);
        assert.equal(projectSemanticSnapshot(JSON.parse(actual.project)), projectSemanticSnapshot(JSON.parse(input.project)));
      }
      console.log(JSON.stringify({ captureWorker: 'exact-canonical-match', size: input.size, topology: input.topology, locale: input.locale }));
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('manual export and cached-page restoration supersede a held capture without requiring its release', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const { page, errors } = await open(browser); await load(page);
    await page.evaluate(`(()=>{window.__holdPreview=true;Blockly.getMainWorkspace().getBlocksByType('npc_greeting',false)[0].setFieldValue('Exported newest edit','TEXT');})()`);
    await page.waitForFunction('window.__previewWorkers.some(worker=>worker.held)');
    assert.equal(await current(page), 'pending');
    // The retired message remains held; permit only subsequent live replies.
    await page.evaluate('window.__holdPreview=false');
    const waiting = page.waitForEvent('download'); await page.evaluate('window.exportWorkspace()');
    const file = await waiting; const { readFile } = await import('node:fs/promises');
    const exported = JSON.parse(await readFile(await file.path(), 'utf8'));
    assert.ok(exported.semantics.texts.some(text => text.values.en === 'Exported newest edit'));
    await page.evaluate('window.__holdPreview=false'); await ready(page);
    await page.evaluate(`(()=>{window.__holdPreview=true;Blockly.getMainWorkspace().getBlocksByType('npc_greeting',false)[0].setFieldValue('Restored current edit','TEXT');})()`);
    await page.waitForFunction('window.__previewWorkers.some(worker=>worker.held?.project?.includes("Restored current edit"))');
    await page.evaluate(`(()=>{window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
      window.__holdPreview=false;window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));})()`);
    await ready(page); assert.match(await page.locator('#luaOutput').textContent(), /Restored current edit/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('idle capture and preview Workers release completed requests, retaining only the explicit preview cache', { timeout: 180000 }, async () => {
  const directory = fileURLToPath(new URL('../../ui/src/', import.meta.url));
  const options = { bundle: true, format: 'iife', platform: 'browser', minify: true, write: false };
  const capture = await build({ ...options, entryPoints: [directory + 'projectCaptureWorker.js'] });
  const preview = await build({ ...options, entryPoints: [directory + 'projectPreviewWorker.js'] });
  const entry = await build({ ...options, stdin: { resolveDir: directory, contents: `
    import {createProjectCapture} from './projectCapture.js';
    import {createProjectPreview} from './projectPreview.js';
    import {compileProjectCapture} from './projectCaptureCompile.js';
    import {compileProjectPreview} from './projectPreviewCompile.js';
    window.retentionApi={createProjectCapture,createProjectPreview,compileProjectCapture,compileProjectPreview};
  ` }, define: { 'globalThis.__NPCC_CAPTURE_WORKER__': JSON.stringify(capture.outputFiles[0].text),
    'globalThis.__NPCC_PREVIEW_WORKER__': JSON.stringify(preview.outputFiles[0].text) } });
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true }), page = await context.newPage(), errors = [];
    page.on('pageerror', errors.push.bind(errors)); page.on('dialog', dialog => dialog.accept());
    await page.goto(editor); await ready(page);
    await page.locator('#projectFile').setInputFiles({ name: 'retention-balanced-250.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(performanceWorkspace(250))) });
    await page.waitForFunction('window._npcProject.project().semantics.nodes.length===250 && !window._npcProject.hasUnsavedWork() && !window._npcPreview.status().pending');
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getAllBlocks(false).length'), 499);
    await page.addScriptTag({ content: entry.outputFiles[0].text });
    const cdp = await context.newCDPSession(page);
    for (const type of ['capture', 'preview']) {
      const delivered = await page.evaluate(`(async type => {
        const api=window.retentionApi, workers=[], references=[], urls=[], revoked=[];
        class TrackingWorker extends Worker {
          constructor(url){super(url);workers.push(this);}
          postMessage(request){references.push(new WeakRef(request));return super.postMessage(request);}
        }
        const browser={Worker:TrackingWorker,Blob,setTimeout:window.setTimeout.bind(window),clearTimeout:window.clearTimeout.bind(window),URL:{
          createObjectURL(blob){const url=URL.createObjectURL(blob);urls.push(url);return url;},
          revokeObjectURL(url){revoked.push(url);URL.revokeObjectURL(url);}
        }};
        const client=type==='capture'?api.createProjectCapture({Blockly,browser}):api.createProjectPreview({browser});
        const project=window._npcProject.export(),dialogueId=window._npcProject.dialogueId();
        const base={project,dialogueId,workspace:JSON.stringify(Blockly.serialization.workspaces.save(Blockly.getMainWorkspace())),
          name:'Retention',allocationPrefix:'retention-browser',locale:'en'};
        // Strongly retain both the service and native Worker. Only requests are
        // weak; collecting an abandoned whole service cannot satisfy the test.
        window.retentionState={client,workers,references,base};
        let comparisons=0;
        for(let revision=1;revision<=20;revision++){
          const snapshot={...base,project:revision%2?project+'\\n'.repeat(revision):'{invalid-retention-'+revision};
          const request={...snapshot,version:1,revision};
          const result=await(type==='capture'?client.capture(snapshot,revision):client.compile(snapshot,revision));
          let expected;
          try{expected=type==='capture'?api.compileProjectCapture(Blockly,request):api.compileProjectPreview(request);}
          catch(error){expected={version:1,revision,error:String(error.message)};}
          if(JSON.stringify(result)!==JSON.stringify(expected))throw new Error('COMPLETE_CANONICAL_REPLY_MISMATCH');
          comparisons++;
        }
        return {comparisons,posted:references.length,workers:workers.length,urls,revoked,mode:client.mode()};
      })(${JSON.stringify(type)})`);
      assert.equal(delivered.comparisons, 20); assert.equal(delivered.posted, 20);
      assert.equal(delivered.workers, 1); assert.equal(delivered.mode, 'worker'); assert.deepEqual(delivered.urls, delivered.revoked);
      await cdp.send('HeapProfiler.collectGarbage');
      assert.equal(await page.evaluate('window.retentionState.references.filter(reference=>reference.deref()).length'), 0);
      await page.evaluate(`(async type=>{
        const {client,base}=window.retentionState;
        const result=await(type==='capture'?client.capture(base,21):client.compile(base,21));
        if(typeof result.error==='string')throw new Error('VALID_REQUEST_REFUSED');
      })(${JSON.stringify(type)})`);
      await cdp.send('HeapProfiler.collectGarbage');
      assert.equal(await page.evaluate('window.retentionState.references.filter(reference=>reference.deref()).length'), type === 'capture' ? 0 : 1);
      await page.evaluate('window.retentionState.client.dispose()');
      await cdp.send('HeapProfiler.collectGarbage');
      assert.equal(await page.evaluate('window.retentionState.references.filter(reference=>reference.deref()).length'), 0);
      assert.equal(await page.evaluate('window.retentionState.references.length'), 21);
      await page.evaluate('delete window.retentionState');
    }
    assert.deepEqual(errors, []); await context.close();
  } finally { await browser.close(); }
});
