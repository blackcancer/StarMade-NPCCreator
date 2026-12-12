import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { projectBlocklyProjection } from '../ui/src/projectProjection.js';
registerAllBlocks(Blockly);
import assert from 'node:assert/strict';
import { compileProjectPackage } from '../src/project/ProjectPackage.js';
import { createProjectSimulator } from '../src/simulation/ProjectSimulation.js';
import { loadNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';
import { buildSample, sampleNames } from '../ui/src/projectExamples.js';

const targets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
describe('Complete example projects', function () {
  this.timeout(240000);
  for (const key of Object.keys(sampleNames)) it('compiles, saves and replays ' + key, () => {
    let n = 0;
    const project = buildSample(key, targets, () => 'sample-' + ++n, 'fr');
    if (key === 'cordon') {
      const lines = new Map(project.semantics.texts.map(row=>[row.id,row.values.fr]));
      assert.match(lines.get('txt-ok-act-Orion1-cross0'),/^Scanner 103 \/ Manifeste 102/);
      assert.match(lines.get('txt-ok-act-Orion1-cross1'),/^Manifeste 102 \/ Scanner 103/);
      assert.match(lines.get('txt-ok-act-Orion2-cross0'),/^Scanner 103 \/ Manifeste 103/);
    }
    const loaded = loadNpcProject(serializeNpcProject(project));
    assert.deepEqual(loaded.diagnostics, []);
    assert.ok(project.presentation.navigation.description);
    const long = ['senate','tides','choir','archiveRun','glass','derby'].includes(key);
    let blocks = 0;
    const types = new Set<string>();
    for (const row of loaded.project.semantics.dialogues) {
      const view = projectBlocklyProjection(Blockly, loaded.project, row.id, () => 'view-' + ++n);
      assert.equal(view.editable,true,key + JSON.stringify(view.diagnostics));
      const workspace = new Blockly.Workspace();
      Blockly.serialization.workspaces.load(view.state,workspace);
      for (const block of workspace.getAllBlocks(false)) types.add(block.type);
      blocks += workspace.getAllBlocks(false).length;
      if (project.presentation.navigation.hints) assert.equal(workspace.getTopComments().length,1);
      workspace.dispose();
    }
    if (long || ['cordon','tug','debt'].includes(key)) {
      console.log(key,blocks,'Blockly blocks',types.size,'types');
      assert.ok(blocks >= 2000);
    }
    const packed = compileProjectPackage(loaded.project, key === 'frontier' ? 'dialogue-Nova' : project.semantics.dialogues.at(long?-1:0)!.id);
    assert.deepEqual(packed.diagnostics, []);
    assert.equal(packed.package.scripts.length, long ? 16 : ({convoy:3,frontier:7,rescue:6,cordon:12,tug:12,debt:12})[key] ?? 1);
    for (const script of packed.package.scripts) assert.match(script.lua, /function create\(/);
    assert.ok(project.semantics.scenarios.length);
    for (const scenario of project.semantics.scenarios) {
      const report = createProjectSimulator(project, scenario.id).run();
      assert.equal(report.verdict, 'passed', JSON.stringify(report.assertions.filter(a => !a.passed)));
      assert.ok(report.assertions.length);
      if (long) {
        assert.equal(project.semantics.quests.length,32);
        assert.equal(report.assertions.filter(a => a.expected.kind==='result' && /-(gold|silver)$/.test(a.expected.nodeId)).length,32);
        assert.ok(types.size >= 13);
        const balances = report.inspection.ports.players.map(p => [p.credits,p.inventory[5]]);
        const expected = {
          senate:[[908,43],[343,28]], tides:[[908,43],[343,28]], choir:[[908,43],[343,59]],
          archiveRun:[[908,43],[343,59]], glass:[[660,28],[343,59]], derby:[[828,43],[343,59]]
        };
        assert.deepEqual(balances,expected[key]);
        if (key === 'derby') {
          const purchases = report.assertions.filter(a => a.expected.kind==='result' && a.expected.nodeId.endsWith('-buy'));
          assert.equal(purchases.length,16);
          assert.ok(purchases.every(a => a.actual === 1));
        }
      }
      assert.equal(report.stubbed, ['beacon','shift'].includes(key));
    }
    for (const locale of ['en','de','es','ru','ja']) {
      const copy = buildSample(key, targets, () => 'sample-' + ++n, locale);
      assert.deepEqual(loadNpcProject(serializeNpcProject(copy)).diagnostics, []);
      assert.notEqual(copy.project.id, project.project.id);
    }
  });
  it('refuses a premature shortcut and a rescue without passengers', () => {
    let n=0;
    const project=buildSample('derby',targets,()=> 'early-'+ ++n,'fr');
    const fixture=project.semantics.scenarios[0];
    const actor='pilot-0-Keel';
    fixture.steps=[];
    fixture.expected=[];
    for (const [visit,path] of [[0,0,0],[0,1,1],[0,1,2],[0,2,1]].entries()) {
      fixture.steps.push({kind:'enter',actor,dialogueRef:'radio-Keel',invocationId:'early-'+visit},{kind:'play',actor});
      for (const index of path) fixture.steps.push({kind:'choose',actor,index},{kind:'play',actor});
    }
    for (const [nodeId,code] of [['Keel-start',0],['Keel-guard-first',-1],['Keel-second',0],['Keel-guard-rescue',-1]]) {
      fixture.expected.push({kind:'result',actor,nodeId,code});
    }
    fixture.expected.push({kind:'inventory',actor,typeId:5,value:40},{kind:'credits',actor,value:100});
    const report=createProjectSimulator(project,fixture.id).run();
    assert.equal(report.verdict,'passed');
    assert.equal(report.assertions.length,6);
  });
});
