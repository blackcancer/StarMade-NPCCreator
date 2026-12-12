import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { importProjectWorkspace } from '../ui/src/projectWorkspace.js';
import { assertProjectMigrationRequest, compileProjectMigration } from '../ui/src/projectMigration.js';
import { createProjectCapture } from '../ui/src/projectCapture.js';
import { installProjectCaptureWorker } from '../ui/src/projectCaptureCompile.js';
import { serializeNpcProject } from '../src/project/NpcProject.js';
import { getAvailableLocales, getLocale, withLocale } from '../ui/src/i18n.js';
import { WORKSPACE_LIMITS } from '../ui/src/workspaceImport.js';
import { examples } from '../ui/src/examples/index.js';
import { performanceWorkspace } from './performance/corpus.mjs';
registerAllBlocks(Blockly);
const targets={engine:'0.304.7',lua:'5.2',runtimeAbi:'native/v1',provider:'hsqldb-world/v1',sqlSchema:1};
const request={operation:'migration',version:1,revision:1,workspace:JSON.stringify(examples.welcome_kiosk),name:'Migration',targets:JSON.stringify(targets),allocationPrefix:'migration-owned',locale:'fr',exportLocale:'en'};
describe('Complete initial workspace migration protocol',function(){
  this.timeout(30000);
  it('preserves opaque originals when no supported migration provided canonical bytes', () => {
    const result = compileProjectMigration(Blockly, { ...request, workspace: '{broken' });
    assert.equal(result.supported, false);
    assert.equal(JSON.parse(result.project).preservation.originals[0].source, '{broken');
    assert.ok(result.diagnostics.length);
  });
  it('matches complete ordinary migrations in every locale and preserves each original',()=>{
    const localeBefore=getLocale();
    for(const locale of getAvailableLocales())for(const [name,source] of Object.entries(examples)){
      const input={...request,workspace:JSON.stringify(source),name,locale,exportLocale:locale},bytes=JSON.stringify(input);let id=0;
      const result=compileProjectMigration(Blockly,input);
      const expected=withLocale(locale,()=>importProjectWorkspace(Blockly,input.workspace,name,targets,()=>input.allocationPrefix+'-'+ ++id));
      const project=locale==='en'?expected.project:{...expected.project,semantics:{...expected.project.semantics,dialogueLocale:locale,texts:expected.project.semantics.texts.map(text=>({...text,values:{[locale]:text.values.en}}))}};
      assert.equal(result.project,serializeNpcProject(project));assert.equal(result.supported,expected.supported);assert.deepEqual(result.diagnostics,expected.diagnostics);
      assert.ok(JSON.parse(result.project).preservation.originals.some(row=>row.source===input.workspace));
      assert.equal(JSON.stringify(input),bytes);assert.equal(getLocale(),localeBefore);
    }
  });
  it('migrates all frozen balanced tiers without dropping nodes, choices, texts or scope',()=>{
    for(const size of [250,1000,5000]){
      const input={...request,workspace:JSON.stringify(performanceWorkspace(size))},result=compileProjectMigration(Blockly,input),project=JSON.parse(result.project);
      assert.equal(result.supported,true);assert.deepEqual(result.diagnostics,[]);assert.equal(project.semantics.nodes.length,size);
      assert.equal(project.semantics.choices.length,size-1);assert.equal(project.semantics.texts.length,size*2-1);
      assert.equal(project.semantics.namespaces[0].projectId,'performance');assert.equal(project.semantics.namespaces[0].moduleId,'main');
    }
  });
  it('refuses unbounded, unknown and malformed fields and restores nested suppression on real failures',()=>{
    const changes=[{operation:'other'},{version:2},{revision:0},{revision:1.5},{workspace:1},{workspace:'x'.repeat(WORKSPACE_LIMITS.bytes+1)},
      {name:1},{name:'x'.repeat(1025)},{targets:1},{targets:'x'.repeat(4097)},{allocationPrefix:1},{allocationPrefix:''},
      {allocationPrefix:'x'.repeat(101)},{locale:'unknown'},{exportLocale:'unknown'}];
    for(const value of [null,{},...changes.map(change=>({...request,...change}))])assert.throws(()=>compileProjectMigration(Blockly,value),/INVALID_MIGRATION_REQUEST/);
    assert.throws(()=>compileProjectMigration(Blockly,{...request,targets:'{' }),/PROJECT_INVALID_JSON/);
    Blockly.Events.disable();
    try{
      const denied={...Blockly,Workspace:class{constructor(){throw new Error('SERVICE_workspace refused');}}};
      assert.throws(()=>compileProjectMigration(denied,request),/workspace refused/);assert.equal(Blockly.Events.isEnabled(),false);
      compileProjectMigration(Blockly,request);assert.equal(Blockly.Events.isEnabled(),false);
    }finally{Blockly.Events.enable();}
    assert.equal(Blockly.Events.isEnabled(),true);
  });
  it('uses the same dispatch and fallback transport without treating completion as admission',async()=>{
    const responses=[],host={onmessage:null,postMessage:value=>responses.push(value)};installProjectCaptureWorker(host,Blockly);
    host.onmessage({data:request});assert.deepEqual(responses.pop(),compileProjectMigration(Blockly,request));
    host.onmessage({data:{...request,targets:'{'}});assert.match(responses.pop().error,/PROJECT_INVALID_JSON/);
    const fallback=createProjectCapture({Blockly,browser:{},source:'',validate:assertProjectMigrationRequest,compile:compileProjectMigration});
    assert.deepEqual(await fallback.capture(request,1),compileProjectMigration(Blockly,request));
    const pending=fallback.capture(request,2);fallback.dispose();assert.equal(await pending,null);
    assert.throws(()=>fallback.capture(request,3),/CAPTURE_DISPOSED/);
  });
});
