/** Complete raw-byte dialogue-read admission, never a caller DTO permission. */
import assert from 'node:assert/strict';
import * as projects from '../src/project/NpcProject.js';
import { performanceCorpus } from './performance/corpus.mjs';

const targets = { engine: '0.304.7', lua: '5.2' as const, runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1' as const, sqlSchema: 1 };
describe('Owned paced dialogue reads', function () {
  this.timeout(30000);
  it('derives full dialogue diagnostics from an exact codec-owned read without re-admitting or freezing unrelated presentation data', async () => {
    let id = 0;
    const project = projects.projectFromDialogue(performanceCorpus(2, 'balanced'), targets, () => 'owned-dialogue-' + ++id);
    project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
    const original = JSON.stringify(project), prepared = await projects.prepareNpcProjectLoadAsync(original, async () => {});
    const dialogue = project.semantics.dialogues[0].id;
    let tasks = 0;
    const yieldTask = async () => { tasks++; };
    for (const raw of [original, prepared.canonical]) for (const selected of [dialogue, 'absent']) {
      const before = tasks;
      const read = await projects.readProjectDialogueAsync(raw, selected, yieldTask, prepared.project);
      assert.equal(read.project, prepared.project);
      assert.deepEqual(read.project, project);
      assert.deepEqual(read.diagnostics, projects.projectDialogueIR(project, selected).diagnostics);
      assert.equal(tasks, before, 'Already-admitted unrelated presentation is not walked again');
      assert.ok(Object.isFrozen(read)); assert.ok(Object.isFrozen(read.diagnostics));
      assert.equal(Reflect.set(read.project.presentation.navigation.rows[0], 'value', -1), false);
      if (read.diagnostics.length) assert.equal(Reflect.set(read.diagnostics[0], 'code', 'FORGED'), false);
    }
    const fallback = await projects.readProjectDialogueAsync(original + ' ', dialogue, yieldTask, prepared.project);
    assert.notEqual(fallback.project, prepared.project); assert.deepEqual(fallback.project, project);
    assert.ok(tasks > 0, 'The same scheduler actually executes for changed-byte admission');
  });
  it('keeps foreign hints, changed bytes/providers and negative zero on full raw admission without reading a proxy or trusting its fields', async () => {
    let id = 0;
    const project = projects.projectFromDialogue(performanceCorpus(2, 'balanced'), targets, () => 'refused-dialogue-' + ++id);
    const raw = JSON.stringify(project), prepared = await projects.prepareNpcProjectLoadAsync(raw, async () => {});
    const dialogue = project.semantics.dialogues[0].id;
    let propertyReads = 0;
    const proxy = new Proxy(prepared.project, { get() { propertyReads++; throw new Error('FOREIGN_HINT_PROPERTY'); } });
    for (const hint of [undefined, null, project, structuredClone(prepared.project), Object.freeze(structuredClone(prepared.project)), proxy]) {
      const read = await projects.readProjectDialogueAsync(raw, dialogue, async () => {}, hint);
      assert.notEqual(read.project, prepared.project); assert.deepEqual(read.project, project);
      assert.deepEqual(read.diagnostics, projects.projectDialogueIR(project, dialogue).diagnostics);
    }
    assert.equal(propertyReads, 0); assert.throws(() => proxy.project, /FOREIGN_HINT_PROPERTY/); assert.equal(propertyReads, 1);
    const changed = structuredClone(project); changed.semantics.texts[0].values.en = 'New exact source';
    const changedRead = await projects.readProjectDialogueAsync(JSON.stringify(changed), dialogue, async () => {}, prepared.project);
    assert.notEqual(changedRead.project, prepared.project); assert.deepEqual(changedRead.project, changed);
    const parse = JSON.parse; let calls = 0, replaced;
    try {
      JSON.parse = (...args) => { calls++; return Reflect.apply(parse, JSON, args); };
      replaced = await projects.readProjectDialogueAsync(raw, dialogue, async () => {}, prepared.project);
    } finally { JSON.parse = parse; }
    assert.equal(calls, 1); assert.notEqual(replaced.project, prepared.project); assert.deepEqual(replaced.project, project);
    assert.equal((await projects.readProjectDialogueAsync(raw, dialogue, async () => {}, prepared.project)).project, prepared.project);
    project.presentation.navigation.zero = 0;
    const signed = JSON.stringify(project).replace('"zero":0', '"zero":-0');
    const negative = await projects.prepareNpcProjectLoadAsync(signed, async () => {});
    const negativeRead = await projects.readProjectDialogueAsync(signed, dialogue, async () => {}, negative.project);
    assert.notEqual(negativeRead.project, negative.project);
    assert.equal(Object.is(negativeRead.project.presentation.navigation.zero, -0), true);
    const refused = await projects.readProjectDialogueAsync('{}', dialogue, async () => {}, prepared.project);
    assert.equal(refused.project, null); assert.deepEqual(refused.diagnostics, projects.loadNpcProject('{}').diagnostics);
  });
  it('retains complete semantic-draft diagnostics and host cancellation on the owned derivation', async () => {
    let id = 0;
    const project = projects.projectFromDialogue(performanceCorpus(2500, 'conditions'), targets, () => 'owned-draft-' + ++id);
    project.semantics.nodes[1].dialogueRef = 'missing';
    const raw = JSON.stringify(project), prepared = await projects.prepareNpcProjectLoadAsync(raw, async () => {});
    const dialogue = project.semantics.dialogues[0].id;
    let tasks = 0;
    const yieldTask = async () => { tasks++; };
    const read = await projects.readProjectDialogueAsync(raw, dialogue, yieldTask, prepared.project);
    assert.equal(read.project, prepared.project);
    assert.deepEqual(read.diagnostics, projects.projectDialogueIR(project, dialogue).diagnostics);
    assert.ok(read.diagnostics.length > 0); assert.ok(read.diagnostics.every(Object.isFrozen));
    project.semantics.nodes[1].dialogueRef = dialogue;
    const validRaw = JSON.stringify(project), valid = await projects.prepareNpcProjectLoadAsync(validRaw, async () => {});
    const complete = await projects.readProjectDialogueAsync(validRaw, dialogue, yieldTask, valid.project);
    assert.equal(complete.project, valid.project); assert.ok(tasks > 0);
    assert.deepEqual(complete.diagnostics, projects.projectDialogueIR(project, dialogue).diagnostics);
    const failure = new Error('Retired owned derivation');
    await assert.rejects(projects.readProjectDialogueAsync(validRaw, dialogue, async () => { throw failure; }, valid.project), error => error === failure);
    await assert.rejects(projects.readProjectDialogueAsync(null, dialogue, async () => {}, prepared.project), /PROJECT_TEXT_REQUIRED/);
  });
  it('performs complete raw admission and preserves synchronous IR diagnostics on every topology', async () => {
    for (const topology of ['balanced', 'chain', 'shared', 'conditions']) {
      let id = 0;
      const project = projects.projectFromDialogue(performanceCorpus(250, topology), targets, () => 'read-' + ++id);
      const raw = projects.serializeNpcProject(project), dialogue = project.semantics.dialogues[0].id;
      let yields = 0;
      const result = await projects.readProjectDialogueAsync(raw, dialogue, async () => { yields++; });
      assert.ok(yields > 0); assert.deepEqual(result.project, project);
      assert.deepEqual(result.diagnostics, projects.projectDialogueIR(project, dialogue).diagnostics);
      assert.ok(Object.isFrozen(result)); assert.ok(Object.isFrozen(result.project.semantics.nodes[0].entry));
      assert.ok(Object.isFrozen(result.diagnostics)); assert.equal(projects.serializeNpcProject(project), raw);
      assert.deepEqual((await projects.readProjectDialogueAsync(raw, 'absent', async () => {})).diagnostics,
        projects.projectDialogueIR(project, 'absent').diagnostics);
    }
  });
  it('keeps malformed/future and semantic drafts as complete normal diagnostics', async () => {
    for (const raw of ['not JSON', '{}', '{"format":"npc-project","schemaVersion":99}', '{"format":"npc-project","schemaVersion":1}']) {
      const result = await projects.readProjectDialogueAsync(raw, 'absent', async () => {});
      assert.equal(result.project, null); assert.deepEqual(result.diagnostics, projects.loadNpcProject(raw).diagnostics);
    }
    let id = 0;
    const project = projects.projectFromDialogue(performanceCorpus(250, 'balanced'), targets, () => 'draft-' + ++id);
    project.semantics.nodes[1].dialogueRef = 'missing';
    const raw = projects.serializeNpcProject(project), dialogue = project.semantics.dialogues[0].id;
    const result = await projects.readProjectDialogueAsync(raw, dialogue, async () => {});
    assert.deepEqual(result.project, project); assert.deepEqual(result.diagnostics, projects.projectDialogueIR(project, dialogue).diagnostics);
    assert.ok(result.diagnostics.length > 0);
    await assert.rejects(projects.readProjectDialogueAsync(null, dialogue, async () => {}), /PROJECT_TEXT_REQUIRED/);
    const failure = new Error('Owned host refused');
    await assert.rejects(projects.readProjectDialogueAsync(raw, dialogue, async () => { throw failure; }), error => error === failure);
  });
});
