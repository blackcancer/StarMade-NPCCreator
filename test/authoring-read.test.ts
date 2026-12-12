/** Complete index equivalence across raw-byte admission and host scheduling. */
import assert from 'node:assert/strict';
import * as models from '../ui/src/authoringModel.js';
import { projectFromDialogue, serializeNpcProject, prepareNpcProjectLoadAsync } from '../src/project/NpcProject.js';
import { performanceCorpus } from './performance/corpus.mjs';

const targets = { engine: '0.304.7', lua: '5.2' as const, runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1' as const, sqlSchema: 1 };
describe('Complete paced authoring indexes', function () {
  this.timeout(30000);
  it('reuses only the raw codec owned read while deriving every record, reference and diagnostic', async () => {
    let id = 0;
    const project = projectFromDialogue(performanceCorpus(2, 'balanced'), targets, () => 'owned-index-' + ++id);
    project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
    const raw = JSON.stringify(project), prepared = await prepareNpcProjectLoadAsync(raw, async () => {});
    const dialogue = project.semantics.dialogues[0].id, expected = models.authoringIndex(project, dialogue);
    let tasks = 0;
    const yieldTask = async () => { tasks++; };
    const actual = await models.prepareAuthoringIndexAsync(raw, dialogue, yieldTask, prepared.project);
    const data = index => ({ records: index.records, references: index.references, graph: index.graph, diagnostics: index.diagnostics });
    assert.deepEqual(data(actual), data(expected));
    for (const record of expected.records) assert.deepEqual(actual.lookup(record.id), expected.lookup(record.id));
    assert.equal(tasks, 0, 'No second whole raw/project/freeze traversal for an exact owned read');
    const foreign = structuredClone(prepared.project); foreign.semantics.texts[0].values.en = 'Foreign hint';
    const fallback = await models.prepareAuthoringIndexAsync(raw, dialogue, yieldTask, foreign);
    assert.deepEqual(data(fallback), data(expected)); assert.ok(tasks > 0);
  });
  it('matches every ordered record, reference, graph edge, diagnostic and lookup without omitting any entity', async () => {
    for (const topology of ['balanced', 'chain', 'shared', 'conditions']) {
      let id = 0;
      const project = projectFromDialogue(performanceCorpus(250, topology), targets, () => 'index-' + ++id);
      const dialogue = project.semantics.dialogues[0].id, raw = serializeNpcProject(project);
      let yields = 0;
      const actual = await models.prepareAuthoringIndexAsync(raw, dialogue, async () => { yields++; });
      const expected = models.authoringIndex(project, dialogue);
      const data = index => ({ records: index.records, references: index.references, graph: index.graph, diagnostics: index.diagnostics });
      assert.ok(yields > 0); assert.deepEqual(data(actual), data(expected));
      for (const record of expected.records) assert.deepEqual(actual.lookup(record.id), expected.lookup(record.id));
      assert.equal(actual.lookup('absent'), null); assert.equal(serializeNpcProject(project), raw);
    }
  });
  it('preserves ambiguous IDs and complete refusals, and propagates host failures without returning partial indexes', async () => {
    let id = 0;
    const project = projectFromDialogue(performanceCorpus(250, 'balanced'), targets, () => 'ambiguous-' + ++id);
    const node = project.semantics.nodes[0]; project.semantics.nodes.push(structuredClone(node));
    const raw = serializeNpcProject(project), dialogue = project.semantics.dialogues[0].id;
    const actual = await models.prepareAuthoringIndexAsync(raw, dialogue, async () => {}), expected = models.authoringIndex(project, dialogue);
    assert.equal(actual.lookup(node.id), null); assert.deepEqual(actual.diagnostics, expected.diagnostics);
    const empty = await models.prepareAuthoringIndexAsync('{}', null, async () => {});
    assert.deepEqual(empty.records, []); assert.ok(empty.diagnostics.length > 0);
    const failure = new Error('Retired owned index');
    await assert.rejects(models.prepareAuthoringIndexAsync(raw, dialogue, async () => { throw failure; }), e => e === failure);
  });
});
