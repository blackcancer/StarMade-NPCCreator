/** Cooperative admission checks the same complete bytes; scheduling never grants authority. */
import assert from 'node:assert/strict';
import * as projectApi from '../src/project/NpcProject.js';
import { createProjectSession } from '../src/project/ProjectSession.js';
import { IDBFactory } from 'fake-indexeddb';
import { createProjectStore } from '../ui/src/projectStore.js';
import { PROJECT_LIMITS } from '../src/project/ProjectSchema.js';
import { decodeProjectJsonAsync } from '../src/project/ProjectSchema.js';
import { performanceCorpus } from './performance/corpus.mjs';

const fresh = () => projectApi.createNpcProject('Cooperative admission', {
  engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1,
}, () => 'cooperative');
const microtask = async () => {};
const large = () => {
  const project = fresh();
  project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, i) => ({ value: i, enabled: true }));
  return project;
};
describe('Cooperative whole-project admission', () => {
  it('invokes the actual selected parser without allowing replaced reflection to fabricate native owned data', async () => {
    const project = fresh(), raw = JSON.stringify(project), foreign = fresh(); foreign.project.id = 'foreign-reflect';
    const apply = Reflect.apply, parse = JSON.parse;
    let calls = 0, synchronous, asynchronous, direct;
    try {
      Reflect.apply = (fn, receiver, args) => {
        if (fn === parse) { calls++; return foreign; }
        return apply(fn, receiver, args);
      };
      synchronous = projectApi.loadNpcProject(raw);
      asynchronous = await projectApi.loadNpcProjectAsync(raw, async () => {});
      assert.equal(calls, 0); assert.deepEqual(synchronous.project, project); assert.deepEqual(asynchronous.project, project);
      direct = Reflect.apply(parse, JSON, [raw]);
      assert.equal(calls, 1); assert.equal(direct, foreign);
      assert.equal(Reflect.apply(Math.max, null, [1, 2]), 2, 'Positive control exercises the invocation wrapper fallback');
    } finally { Reflect.apply = apply; }
    assert.equal(Object.isFrozen(foreign), false); assert.equal(foreign.project.id, 'foreign-reflect');
    assert.deepEqual(synchronous, asynchronous); assert.deepEqual(synchronous, projectApi.loadNpcProject(raw));
  });
  it('separates private native parse and safety work without delaying original transport/parser selection', async () => {
    const raw = projectApi.serializeNpcProject(large()), native = JSON.parse;
    let tasks = 0;
    const expected = projectApi.loadNpcProject(raw);
    assert.deepEqual(await projectApi.loadNpcProjectAsync(raw, async () => { tasks++; }), expected);
    assert.ok(tasks > 3, 'Privately owned native parse and complete walkers remain paced');
    const invalid = ' '.repeat(70000) + '{'; tasks = 0;
    assert.deepEqual(await projectApi.loadNpcProjectAsync(invalid, async () => { tasks++; }), projectApi.loadNpcProject(invalid));
    assert.equal(tasks, 0, 'A transport/parser refusal precedes any partial ownership or task');
    assert.equal((await projectApi.loadNpcProjectAsync(' '.repeat(PROJECT_LIMITS.bytes + 1), assert.fail)).diagnostics[0].code, 'PROJECT_BYTE_LIMIT');
    for (const source of [null, undefined, 12]) {
      const input = source as unknown as string;
      assert.deepEqual(await projectApi.loadNpcProjectAsync(input, async () => {}), projectApi.loadNpcProject(input));
    }
    const shared = large(); let parsed = false, sourceTasks = 0;
    try {
      const loaded = await projectApi.loadNpcProjectAsync(raw, async () => {
        if (++sourceTasks === 1) JSON.parse = function (source) {
          assert.equal(this, JSON); assert.equal(source, raw); parsed = true;
          queueMicrotask(() => { shared.project.name = 'Late external mutation'; });
          return shared;
        };
      });
      assert.equal(parsed, false, 'A later host parser cannot replace the already selected private native tree');
      assert.equal(loaded.project!.project.name, 'Cooperative admission');
      assert.equal(JSON.parse(raw), shared, 'Positive control actually invokes the replacement parser');
      assert.equal(parsed, true); await Promise.resolve();
      assert.equal(shared.project.name, 'Late external mutation'); assert.equal(Object.isFrozen(shared), false);
    } finally { JSON.parse = native; }
    const descriptor = Object.getOwnPropertyDescriptor(JSON, 'parse')!; let reads = 0;
    Object.defineProperty(JSON, 'parse', { configurable: true, get() { reads++; return native; } });
    try {
      const loaded = await projectApi.loadNpcProjectAsync(raw, async () => { assert.equal(reads, 1); });
      assert.equal(reads, 1, 'Only actual parsing retrieves an accessor provider'); assert.deepEqual(loaded, expected);
    } finally { Object.defineProperty(JSON, 'parse', descriptor); }
    const failure = new Error('Source task refused');
    await assert.rejects(projectApi.loadNpcProjectAsync(raw, async () => { throw failure; }), error => error === failure);
  });

  it('owns the complete native parsed tree before yielding its first safety-walk task', async () => {
    const raw = JSON.stringify({ padding: 'x'.repeat(70000), marker: 'Native value' }), native = JSON.parse;
    let tasks = 0;
    try {
      const value = await decodeProjectJsonAsync(raw, async () => {
        tasks++; JSON.parse = () => { throw new Error('Late parser must not replace the owned native tree'); };
      });
      assert.deepEqual(value, native(raw)); assert.equal(tasks, 1);
      assert.throws(() => JSON.parse(raw), /Late parser must not replace the owned native tree/,
        'Positive control proves the replaced parser would refuse a later invocation');
    } finally { JSON.parse = native; }
  });

  it('paces full byte/tree/shape/semantic admission without changing the result or exposing a partial candidate', async () => {
    const raw = projectApi.serializeNpcProject(large()); let yields = 0;
    const loaded = await projectApi.loadNpcProjectAsync(raw, async () => { yields++; });
    assert.deepEqual(loaded, projectApi.loadNpcProject(raw)); assert.ok(yields > 5);
    const before = loaded.project!.project.name; loaded.project!.project.name = 'Detached caller';
    assert.equal((await projectApi.loadNpcProjectAsync(raw, microtask)).project!.project.name, before);
  });
  it('returns the exact ordinary diagnostics for transport, parser, format, shape and semantic defects', async () => {
    const project = fresh(); project.semantics.npcs.push({ id: 'npc', name: 'NPC', dialogueRefs: ['missing'] });
    const sources = ['{', 'null', '{}', '1e400', '{"format":"npc-project","schemaVersion":2}',
      '{"format":"npc-project","schemaVersion":1}', JSON.stringify(project),
      '{"__proto__":1}', ' '.repeat(32 * 1024 * 1024) + '{}'];
    for (const raw of sources) assert.deepEqual(await projectApi.loadNpcProjectAsync(raw, microtask), projectApi.loadNpcProject(raw));
  });
  it('retains recursive shape diagnostic ordering through the iterative paced traversal', async () => {
    const project: any = fresh(); project.project.id = 'not valid'; project.project.name = 3; project.project.extra = true;
    const loaded = await projectApi.loadNpcProjectAsync(JSON.stringify(project), microtask);
    assert.equal(loaded.project, null);
    assert.deepEqual(loaded.diagnostics.map(issue => [issue.code, issue.property]), [
      ['PROJECT_STRING_CONSTRAINT', 'project.id'], ['PROJECT_STRING', 'project.name'], ['PROJECT_UNKNOWN_PROPERTY', 'project.extra'],
    ]);
  });
  it('detaches replaced-parser DTOs before any yield and refuses unsafe descriptors without invoking getters', async () => {
    const native = JSON.parse, shared = large(), session = createProjectSession(fresh(), createProjectStore(new IDBFactory()));
    const raw = projectApi.serializeNpcProject(shared); let parseCalls = 0, yields = 0;
    JSON.parse = function (source, ...rest) { assert.equal(this, JSON); assert.equal(source, raw); assert.equal(rest.length, 0); parseCalls++; return shared; };
    const preparing = session.prepareUpdateAsync(raw, async () => { yields++; shared.project.name = 'Foreign mutation'; });
    JSON.parse = native;
    const prepared = await preparing;
    assert.equal(parseCalls, 1); assert.ok(yields > 0);
    assert.equal(prepared!.project.project.name, 'Cooperative admission');
    assert.equal(Object.isFrozen(shared), false); assert.equal(Object.isFrozen(shared.presentation.navigation.rows), false);
    let getters = 0;
    const value = Object.defineProperty({}, 'secret', { enumerable: true, get() { getters++; return 1; } });
    JSON.parse = () => value;
    try {
      assert.equal((await projectApi.loadNpcProjectAsync(raw, microtask)).diagnostics[0].code, 'PROJECT_UNSAFE_PROPERTY');
      assert.equal(getters, 0);
    } finally { JSON.parse = native; }
    assert.equal(Reflect.get(value, 'secret'), 1); assert.equal(getters, 1);
    const descriptors = Object.getOwnPropertyDescriptors;
    Object.getOwnPropertyDescriptors = () => { throw new Error('Descriptor host refused'); };
    try { await assert.rejects(projectApi.loadNpcProjectAsync(raw, microtask), /Descriptor host refused/); }
    finally { Object.getOwnPropertyDescriptors = descriptors; }
  });
  it('uses compact canonical bytes when admitted transport fits but pretty formatting exceeds the fixed limit', async function () {
    this.timeout(15000);
    const project = fresh(); project.presentation.navigation.padding = '';
    const compact = JSON.stringify(project);
    project.presentation.navigation.padding = 'a'.repeat(PROJECT_LIMITS.bytes - compact.length);
    const raw = JSON.stringify(project), prepared = await projectApi.prepareNpcProjectAsync(raw, microtask);
    assert.equal(raw.length, PROJECT_LIMITS.bytes); assert.equal(prepared!.canonical, raw);
    assert.deepEqual(projectApi.loadNpcProject(prepared!.canonical).diagnostics, []);
  });
  it('paces complete business validation on the actual frozen 5000-node graph without replacing its topology', async function () {
    this.timeout(15000);
    let next = 0, yields = 0;
    const project = projectApi.projectFromDialogue(performanceCorpus(5000, 'balanced'), fresh().semantics.targets, () => 'paced-' + ++next);
    const raw = projectApi.serializeNpcProject(project);
    const loaded = await projectApi.loadNpcProjectAsync(raw, async () => { yields++; });
    assert.deepEqual(loaded, projectApi.loadNpcProject(raw)); assert.ok(yields > 20);
    assert.equal(loaded.project!.semantics.nodes.length, 5000);
    assert.equal(loaded.project!.semantics.choices.length, 4999);
    assert.equal(loaded.project!.semantics.texts.length, 9999);
  });
  it('admits a private immutable session candidate and only commits against its live generation', async () => {
    const session = createProjectSession(fresh(), createProjectStore(new IDBFactory())), next = large();
    next.project.name = 'Prepared cooperatively'; const raw = projectApi.serializeNpcProject(next), before = session.export();
    let yields = 0;
    const prepared = await session.prepareUpdateAsync(raw, async () => { yields++; assert.equal(session.export(), before); });
    assert.ok(yields > 5); assert.ok(Object.isFrozen(prepared!.project.presentation.navigation.rows));
    assert.equal(Reflect.set(prepared!.project.project, 'name', 'Poison'), false);
    prepared!.commit(); assert.equal(session.export(), raw);
    assert.throws(() => prepared!.commit(), /PROJECT_STALE_UPDATE/);
    assert.equal(session.undo(), true); assert.equal(session.export(), before);
    assert.equal(session.redo(), true); assert.equal(session.export(), raw);
    const foreign = large(); foreign.project.id = 'other-owner';
    const wrongOwner = await session.prepareUpdateAsync(projectApi.serializeNpcProject(foreign), microtask);
    assert.throws(() => wrongOwner!.commit(), /PROJECT_SESSION_IDENTITY/);
    assert.equal(session.export(), raw);
    assert.equal(await session.prepareUpdateAsync('{}', microtask), null);
  });
  it('rejects changed generations during an actual yield and propagates scheduler failures without adopting partial work', async () => {
    const session = createProjectSession(fresh(), createProjectStore(new IDBFactory())), raw = projectApi.serializeNpcProject(large());
    const newer = fresh(); newer.project.name = 'New authority';
    let changed = false;
    await assert.rejects(session.prepareUpdateAsync(raw, async () => {
      if (!changed) { changed = true; session.update(newer); }
    }), /PROJECT_STALE_UPDATE/);
    assert.equal(session.projectView().project.name, 'New authority');
    await assert.rejects(session.prepareUpdateAsync(raw, microtask, 0), /PROJECT_STALE_UPDATE/);
    const before = session.export();
    await assert.rejects(session.prepareUpdateAsync(raw, async () => { throw new Error('Scheduler refused'); }), /Scheduler refused/);
    assert.equal(session.export(), before);
  });
});
