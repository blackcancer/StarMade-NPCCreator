import assert from 'node:assert/strict';
import { loadNpcProject, projectFromDialogue, projectDialogueIR, serializeNpcProject } from '../src/project/NpcProject.js';

describe('Project host-failure propagation', () => {
  it('does not misclassify descriptor host failure as invalid imported data', () => {
    const original = Object.getOwnPropertyDescriptors, failure = new Error('Descriptor host failure');
    Object.getOwnPropertyDescriptors = function (value) {
      if (value.format === 'npc-project') throw failure;
      return original(value);
    };
    try {
      assert.equal(loadNpcProject('{"format":"other"}').diagnostics[0].code, 'PROJECT_FORMAT');
      assert.throws(() => loadNpcProject('{"format":"npc-project","schemaVersion":1}'), error => error === failure);
    } finally { Object.getOwnPropertyDescriptors = original; }
    assert.equal(Object.getOwnPropertyDescriptors, original);
  });

  it('propagates lowering host failure instead of emitting a partial business graph or fabricated semantic diagnostic', () => {
    let id = 0;
    const project = projectFromDialogue({ version: 1, name: 'Host boundary', root: 'root', nodes: [
      { id: 'root', kind: 'text', text: 'Stable original', duration: 0, choices: [] },
    ] }, { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'host-' + ++id);
    const entry = project.semantics.nodes[0].entry, original = Object.entries, before = serializeNpcProject(project), failure = new Error('Lowering host failure');
    let visits = 0;
    Object.entries = function (value) {
      if (value === entry && ++visits === 2) throw failure;
      return original(value);
    };
    try { assert.throws(() => projectDialogueIR(project, project.semantics.dialogues[0].id), error => error === failure); }
    finally { Object.entries = original; }
    assert.equal(visits, 2); assert.equal(serializeNpcProject(project), before);
    assert.equal(projectDialogueIR(project, project.semantics.dialogues[0].id).ir!.nodes[0].text, 'Stable original');
  });
});
