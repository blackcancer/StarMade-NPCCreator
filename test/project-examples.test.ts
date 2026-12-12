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
describe('Complete example projects', () => {
  for (const key of Object.keys(sampleNames)) it('compiles, saves and replays ' + key, () => {
    let n = 0;
    const project = buildSample(key, targets, () => 'sample-' + ++n, 'fr');
    const loaded = loadNpcProject(serializeNpcProject(project));
    assert.deepEqual(loaded.diagnostics, []);
    for (const row of loaded.project.semantics.dialogues) {
      const view = projectBlocklyProjection(Blockly, loaded.project, row.id, () => 'view-' + ++n);
      assert.equal(view.editable,true,key + JSON.stringify(view.diagnostics));
    }
    const packed = compileProjectPackage(loaded.project, key === 'frontier' ? 'dialogue-Nova' : project.semantics.dialogues[0].id);
    assert.deepEqual(packed.diagnostics, []);
    assert.equal(packed.package.scripts.length, ({convoy:3,frontier:7,rescue:6})[key] ?? 1);
    for (const script of packed.package.scripts) assert.match(script.lua, /function create\(/);
    assert.ok(project.semantics.scenarios.length);
    for (const scenario of project.semantics.scenarios) {
      const report = createProjectSimulator(project, scenario.id).run();
      assert.equal(report.verdict, 'passed', JSON.stringify(report.assertions.filter(a => !a.passed)));
      assert.ok(report.assertions.length);
      assert.equal(report.stubbed, ['beacon','shift'].includes(key));
    }
    for (const locale of ['en','de','es','ru','ja']) {
      const copy = buildSample(key, targets, () => 'sample-' + ++n, locale);
      assert.deepEqual(loadNpcProject(serializeNpcProject(copy)).diagnostics, []);
      assert.notEqual(copy.project.id, project.project.id);
    }
  });
});
