import assert from 'node:assert/strict';
import { createNpcProject, serializeNpcProject, loadNpcProject, projectFromDialogue, projectDialogueIR } from '../src/project/NpcProject.js';
import { PROJECT_LIMITS } from '../src/project/ProjectSchema.js';

describe('Project serializer transport fidelity', () => {
  it('snapshots admitted IR before the public allocator can mutate its source', () => {
    const input = { version: 1 as const, name: 'Before allocation', root: 'root', nodes: [
      { id: 'root', kind: 'text' as const, text: 'Original text', duration: 0, choices: [] },
    ] };
    const original = JSON.stringify(input);
    let id = 0;
    const project = projectFromDialogue(input, { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => {
      input.name = 'Allocator mutation'; input.nodes[0].text = 'Changed after validation';
      return 'snapshot-' + ++id;
    });
    const restored = projectDialogueIR(project, project.semantics.dialogues[0].id);
    assert.equal(project.project.name, 'Before allocation');
    assert.equal(restored.ir!.nodes[0].text, 'Original text');
    assert.equal(input.nodes[0].text, 'Changed after validation');
    assert.equal(project.preservation.originals[0].source, original);
  });
  it('keeps an admitted exact-budget document re-importable when formatting alone exceeds the byte ceiling', function () {
    this.timeout(10000);
    const base = createNpcProject('Exact transport budget', { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'budget-project');
    const empty = { ...base, presentation: { ...base.presentation, layout: { padding: '' } } };
    const overhead = new TextEncoder().encode(JSON.stringify(empty)).length;
    const project = { ...empty, presentation: { ...empty.presentation, layout: { padding: 'x'.repeat(PROJECT_LIMITS.bytes - overhead) } } };
    assert.equal(new TextEncoder().encode(JSON.stringify(project)).length, PROJECT_LIMITS.bytes);
    assert.ok(new TextEncoder().encode(JSON.stringify(project, null, 2) + '\n').length > PROJECT_LIMITS.bytes);
    const exported = serializeNpcProject(project);
    assert.equal(new TextEncoder().encode(exported).length, PROJECT_LIMITS.bytes);
    assert.equal(exported.endsWith('\n'), false);
    const loaded = loadNpcProject(exported);
    assert.equal(loaded.readOnly, false); assert.deepEqual(loaded.diagnostics, []);
    assert.equal(loaded.project!.presentation.layout.padding, project.presentation.layout.padding);
    assert.equal(serializeNpcProject(loaded.project!), exported);
  });
});
