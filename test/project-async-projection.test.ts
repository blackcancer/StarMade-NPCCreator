import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { importProjectWorkspace } from '../ui/src/projectWorkspace.js';
import { projectBlocklyProjection, projectBlocklyProjectionAsync } from '../ui/src/projectProjection.js';
import { compileProjectCapture } from '../ui/src/projectCaptureCompile.js';
import { prepareNpcProjectLoadAsync, projectSemanticSnapshot, serializeNpcProject } from '../src/project/NpcProject.js';
import { performanceWorkspace } from './performance/corpus.mjs';

registerAllBlocks(Blockly);
const targets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
const allocator = () => { let next = 0; return () => 'projection-' + ++next; };
const compute = request => compileProjectCapture(Blockly, { ...request, version: 1, revision: 1,
  allocationPrefix: 'async-receipt', locale: 'en' });
function fixture(size = 250) {
  let next = 0;
  const project = importProjectWorkspace(Blockly, JSON.stringify(performanceWorkspace(size)), 'Projection', targets, () => 'fixture-project-' + ++next).project;
  return { project, dialogue: project.semantics.dialogues[0].id };
}

describe('Complete async presentation verification', function () {
  this.timeout(180000);
  it('preserves canonical Worker input for owned compact reads and detects changed providers during verification', async () => {
    const { project, dialogue } = fixture(8);
    const read = await prepareNpcProjectLoadAsync(JSON.stringify(project), async () => {});
    const expected = serializeNpcProject(project);
    const result = await projectBlocklyProjectionAsync(Blockly, read.project, dialogue, allocator(), request => {
      assert.equal(request.project, expected);
      return compute(request);
    }, async () => {});
    assert.equal(result.project, read.project);
    assert.equal(result.editable, true);
    const parse = JSON.parse;
    try {
      await assert.rejects(projectBlocklyProjectionAsync(Blockly, read.project, dialogue, allocator(), compute, async () => {
        JSON.parse = (...args) => parse(...args);
      }), /PROJECT_EDITOR_STALE_OPERATION/);
    } finally { JSON.parse = parse; }
  });

  it('matches the ordinary complete projection for every frozen balanced tier without changing source or authority', async () => {
    for (const size of [250, 1000, 5000]) {
      const { project, dialogue } = fixture(size), raw = serializeNpcProject(project);
      let jobs = 0, yields = 0;
      const result = await projectBlocklyProjectionAsync(Blockly, project, dialogue, allocator(), request => {
        jobs++; assert.equal(request.project, raw); assert.equal(request.dialogueId, dialogue);
        assert.equal(request.workspace, JSON.stringify(project.presentation.workspaces[dialogue]));
        return compute(request);
      }, async () => { yields++; });
      const reference = projectBlocklyProjection(Blockly, project, dialogue, allocator());
      assert.deepEqual(result, reference); assert.equal(result.project, project);
      assert.equal(result.editable, true); assert.equal(result.project.semantics.nodes.length, size);
      assert.equal(jobs, 1); assert.ok(yields > 0); assert.equal(serializeNpcProject(project), raw);
    }
  });
  it('keeps ordinary reconstruction and read-only refusals when presentation or business admission fails', async () => {
    for (const mode of ['missing', 'stale', 'bindings', 'unsupported', 'invalid']) {
      const { project, dialogue } = fixture();
      if (mode === 'missing') delete project.presentation.workspaces[dialogue];
      if (mode === 'stale') project.presentation.workspaces[dialogue].blocks.blocks[0].fields.TEXT = 'Stale cached text';
      if (mode === 'bindings') project.presentation.bindings[project.semantics.nodes[0].id] = 'unverified-address';
      if (mode === 'invalid') project.semantics.nodes[0].dialogueRef = 'absent';
      const before = projectSemanticSnapshot(project);
      const reference = projectBlocklyProjection(Blockly, project, dialogue, allocator());
      const result = await projectBlocklyProjectionAsync(Blockly, project, dialogue, allocator(), request => {
        const reply = compute(request); return mode === 'unsupported' ? { ...reply, supported: false } : reply;
      }, async () => {});
      assert.equal(result.editable, reference.editable); assert.deepEqual(result.diagnostics, reference.diagnostics);
      assert.equal(projectSemanticSnapshot(result.project), before);
      if (mode === 'missing') { assert.equal(result.editable, true); assert.notEqual(result.project, project); }
    }
  });
  it('never treats transport cancellation, malformed replies or unrelated errors as edit authority', async () => {
    const { project, dialogue } = fixture();
    const invalid = structuredClone(project); invalid.preservation.migrations[0].originalRef = 'absent';
    for (const reply of [null, undefined, 1, { error: 'Owned projection error' }, {}, { project: '{}', supported: true, diagnostics: [] },
      { project: serializeNpcProject(invalid), supported: true, diagnostics: [] },
      { project: serializeNpcProject(project), supported: 1, diagnostics: [] },
      { project: serializeNpcProject(project), supported: true, diagnostics: null }]) {
      const before = serializeNpcProject(project);
      await assert.rejects(projectBlocklyProjectionAsync(Blockly, project, dialogue, allocator(), () => reply, async () => {}),
        /PROJECT_EDITOR_STALE_OPERATION|Owned projection error|INVALID_PROJECTION_CAPTURE/);
      assert.equal(serializeNpcProject(project), before);
    }
    await assert.rejects(projectBlocklyProjectionAsync(Blockly, project, 'absent', allocator(), compute, async () => {}), /WORKSPACE_UNKNOWN_DIALOGUE/);
    await assert.rejects(projectBlocklyProjectionAsync(Blockly, project, dialogue, allocator(), compute,
      async () => { throw new Error('Owned task refused'); }), /Owned task refused/);
  });
  it('rejects mutation of the source project during capture or complete host admission without publishing any candidate', async () => {
    for (const phase of ['capture', 'admission']) {
      const { project, dialogue } = fixture(); let mutated = false;
      const mutate = () => { project.semantics.texts[0].values.en = 'Concurrent business edit'; mutated = true; };
      const pending = projectBlocklyProjectionAsync(Blockly, project, dialogue, allocator(), request => {
        const reply = compute(request); if (phase === 'capture') mutate(); return reply;
      }, async () => { if (phase === 'admission' && !mutated) mutate(); });
      await assert.rejects(pending, /PROJECT_EDITOR_STALE_OPERATION/); assert.equal(mutated, true);
      assert.equal(project.semantics.texts[0].values.en, 'Concurrent business edit');
    }
  });
});
