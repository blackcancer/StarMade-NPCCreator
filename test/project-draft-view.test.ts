import assert from 'node:assert/strict';
import { createProjectDraftView } from '../ui/src/projectDraftView.js';
import { createNpcProject, loadNpcProject, prepareNpcProjectLoadAsync, serializeNpcProject } from '../src/project/NpcProject.js';

const targets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 } as const;
const rawProject = () => serializeNpcProject(createNpcProject('Draft', targets, () => 'draft-view'));

describe('Private bounded business draft reads', () => {
  it('reuses only an exact codec-owned immutable read and never admits a caller DTO or changed raw source through that path', async () => {
    const project = createNpcProject('Owned codec read', targets, () => 'codec-read');
    project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value, enabled: true }));
    const raw = serializeNpcProject(project), admitted = await prepareNpcProjectLoadAsync(raw, async () => {});
    const owner = createProjectDraftView();
    assert.equal(await owner.prepare(raw, async () => { throw new Error('REDUNDANT_COMPLETE_ADMISSION'); }, admitted.project), true);
    const view = owner.view(raw, ['owned']);
    assert.equal(view.project, admitted.project, 'Only private raw codec provenance can reuse the whole immutable tree');
    assert.deepEqual(view.diagnostics, loadNpcProject(raw).diagnostics);
    assert.equal(Reflect.set(view.project.project, 'name', 'Poison'), false);
    const detached = owner.read(raw, ['owned']); detached.project.project.name = 'Caller edit';
    assert.equal(owner.view(raw, ['owned']).project.project.name, 'Owned codec read');
    for (const candidate of [project, structuredClone(admitted.project), Object.freeze(structuredClone(admitted.project))]) {
      const unrelated = createProjectDraftView(); let tasks = 0;
      assert.equal(await unrelated.prepare(raw, async () => { tasks++; }, candidate), true);
      assert.ok(tasks > 0); assert.notEqual(unrelated.view(raw, []).project, candidate);
      assert.deepEqual(unrelated.view(raw, []).project, loadNpcProject(raw).project);
    }
    const changed = createProjectDraftView(); let changedTasks = 0;
    assert.equal(await changed.prepare(raw + ' ', async () => { changedTasks++; }, admitted.project), true);
    assert.ok(changedTasks > 0); assert.notEqual(changed.view(raw + ' ', []).project, admitted.project);
    let customLoads = 0, custom = createProjectDraftView(source => { customLoads++; return loadNpcProject(source); });
    assert.equal(await custom.prepare(raw, async () => { throw new Error('CUSTOM_LOADER_MUST_NOT_YIELD'); }, admitted.project), true);
    assert.equal(customLoads, 1); assert.notEqual(custom.view(raw, []).project, admitted.project);
    assert.equal(custom.view(raw, []).project.project.name, 'Owned codec read');
  });
  it('prepares complete large raw data cooperatively without publishing a partial view or resurrecting stale preparation', async () => {
    const project = createNpcProject('Prepared draft', targets, () => 'prepared-draft');
    project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value, enabled: true }));
    const raw = serializeNpcProject(project), owner = createProjectDraftView(); let yields = 0;
    assert.equal(await owner.prepare(raw, async () => { yields++; }), true); assert.ok(yields > 0);
    const view = owner.view(raw, ['owned']); assert.deepEqual(view.project, loadNpcProject(raw).project);
    assert.ok(Object.isFrozen(view.project.presentation.navigation.rows[0]));
    assert.equal(await owner.prepare(raw, async () => { throw new Error('UNNECESSARY_YIELD'); }), true);
    const replacing = createProjectDraftView();
    await assert.rejects(replacing.prepare(raw, async () => { replacing.view('{}', ['newer']); }), /PROJECT_DRAFT_VIEW_STALE/);
    assert.equal(replacing.view('{}', ['newer']).project, null);
    const late = createProjectDraftView(), pending = late.prepare(rawProject(), async () => {});
    late.view('{}', ['late replacement']);
    assert.equal(await pending, false); assert.equal(late.view('{}', ['late replacement']).project, null);
    await assert.rejects(replacing.prepare(raw, async () => { throw new Error('PREPARATION_HOST_REFUSED'); }), /PREPARATION_HOST_REFUSED/);
    assert.equal(replacing.view('{}', ['newer']).project, null);
  });
  it('retains exact custom loader behavior when prewarming and continues complete invalid-document diagnostics', async () => {
    let loads = 0; const owner = createProjectDraftView(raw => { loads++; return loadNpcProject(raw); });
    const raw = rawProject(); assert.equal(await owner.prepare(raw, async () => {}), true);
    assert.equal(owner.view(raw, ['custom']).project.project.name, 'Draft'); assert.equal(loads, 1);
    assert.equal(await owner.prepare('{}', async () => {}), true);
    assert.deepEqual(owner.view('{}', []).diagnostics, loadNpcProject('{}').diagnostics); assert.equal(loads, 2);
  });
  it('offers immutable views with live full-key tokens without changing detached mutable reads', () => {
    let loads = 0;
    const owner = createProjectDraftView(raw => { loads++; return loadNpcProject(raw); }), raw = rawProject();
    const first = owner.view(raw, ['first']), second = owner.view(raw, ['first']);
    assert.ok(Object.isFrozen(first)); assert.ok(Object.isFrozen(first.project.project)); assert.ok(Object.isFrozen(first.diagnostics));
    assert.equal(first.project, second.project); assert.equal(first.stamp, second.stamp); assert.equal(loads, 1);
    assert.equal(Reflect.set(first.project.project, 'name', 'poison'), false);
    const mutable = owner.read(raw, ['first']); mutable.project.project.name = 'borrowed'; mutable.diagnostics.push({ code: 'poison' });
    assert.equal(mutable.stamp, first.stamp); assert.equal(owner.view(raw, ['first']).project.project.name, 'Draft');
    const changed = owner.view(raw, ['changed']); assert.notEqual(changed.stamp, first.stamp); assert.equal(changed.project, first.project);
    const invalid = owner.view('{}', ['changed']); assert.equal(invalid.project, null); assert.ok(Object.isFrozen(invalid.diagnostics[0]));
    assert.notEqual(owner.view(raw, ['first']).project, first.project); assert.equal(loads, 3);
  });
  it('never shares CAS identity across independent views even for the same raw document or revision ordinal', () => {
    const raw = rawProject(), first = createProjectDraftView(), second = createProjectDraftView();
    const a = first.read(raw, [1, raw]), b = second.read(raw, [1, raw]);
    assert.notEqual(a.stamp, b.stamp);
    const foreign = createProjectDraftView().read('{}', [1, '{}']);
    assert.notEqual(a.stamp, foreign.stamp);
  });
  it('admits complete exact bytes once, returning detached projects and diagnostics on every read', () => {
    let loads = 0;
    const view = createProjectDraftView(raw => { loads++; return loadNpcProject(raw); });
    const raw = rawProject(), parts = [1, 'dialogue', raw, raw, '{}', false, null, true];
    const first = view.read(raw, parts), second = view.read(raw, [...parts]);
    assert.equal(loads, 1); assert.equal(first.stamp, second.stamp);
    assert.equal(typeof first.stamp, 'object'); assert.ok(Object.isFrozen(first.stamp));
    assert.deepEqual(Object.keys(first.stamp), []); assert.notEqual(structuredClone(first.stamp), first.stamp);
    assert.notEqual(first.project, second.project); assert.notEqual(first.diagnostics, second.diagnostics);
    first.project.project.name = 'Borrower mutation'; first.diagnostics.push({ code: 'forged' });
    parts[0] = 2;
    const third = view.read(raw, parts);
    assert.equal(loads, 1); assert.equal(third.project.project.name, 'Draft'); assert.deepEqual(third.diagnostics, []);
    assert.notEqual(third.stamp, second.stamp, 'caller-owned key arrays cannot mutate the retained key');
  });
  it('invalidates on every full-key component without re-admitting unchanged raw bytes or resurrecting old tokens', () => {
    const view = createProjectDraftView(), raw = rawProject();
    const parts = [1, 'dialogue', raw, raw, '{}', false, null, true];
    const first = view.read(raw, parts);
    for (let index = 0; index < parts.length; index++) {
      const changed = [...parts]; changed[index] = 'changed-' + index;
      const next = view.read(raw, changed);
      assert.notEqual(next.stamp, first.stamp);
      assert.equal(view.read(raw, [...changed]).stamp, next.stamp);
      const restored = view.read(raw, [...parts]);
      assert.notEqual(restored.stamp, first.stamp); assert.notEqual(restored.stamp, next.stamp);
    }
  });
  it('keeps only one raw snapshot, preserves blocking diagnostics and never repairs invalid documents', () => {
    let loads = 0;
    const view = createProjectDraftView(raw => { loads++; return loadNpcProject(raw); });
    const raw = rawProject(), first = view.read(raw, [raw]);
    const candidate = JSON.parse(raw); candidate.semantics.dialogues.push({ id: 'broken', name: 'Broken', npcRef: 'absent', rootNodeRef: 'absent', namespaceRef: 'absent', persistence: null });
    const broken = serializeNpcProject(candidate), expected = loadNpcProject(broken), result = view.read(broken, [broken]);
    assert.ok(result.project); assert.ok(result.diagnostics.length); assert.deepEqual(result.diagnostics, expected.diagnostics);
    assert.equal(view.read(broken, [broken]).stamp, result.stamp); assert.equal(loads, 2);
    for (const invalid of ['{invalid', '{}']) {
      const rejected = view.read(invalid, [invalid]); assert.equal(rejected.project, null); assert.ok(rejected.diagnostics.length);
      assert.deepEqual(view.read(invalid, [invalid]).diagnostics, rejected.diagnostics);
    }
    assert.equal(loads, 4);
    const restored = view.read(raw, [raw]); assert.equal(loads, 5); assert.notEqual(restored.stamp, first.stamp);
    assert.deepEqual(restored.project, first.project);
  });
  it('includes raw bytes and key length even when a caller reuses or shortens its component array', () => {
    const view = createProjectDraftView(), raw = rawProject(), parts = ['same'];
    const first = view.read(raw, parts), next = view.read('{}', parts);
    assert.notEqual(next.stamp, first.stamp); assert.equal(next.project, null);
    const shorter = view.read('{}', []); assert.notEqual(shorter.stamp, next.stamp);
    assert.equal(view.read('{}', []).stamp, shorter.stamp);
  });
});
