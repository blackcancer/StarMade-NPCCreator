/** JSON text origin is private; arbitrary DTOs and replaced parsers stay fully checked. */
import assert from 'node:assert/strict';
import { createNpcProject, loadNpcProject, serializeNpcProject } from '../src/project/NpcProject.js';
import { assertProjectJson, decodeProjectJson, ProjectError, PROJECT_LIMITS } from '../src/project/ProjectSchema.js';

const fresh = () => createNpcProject('Native JSON decoder', { engine: 'test', lua: '5.2',
  runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'json-origin');

describe('Private native JSON text origin', () => {
  const outcome = (operation: () => unknown) => {
    try { return { value: operation() }; }
    catch (error) { assert.ok(error instanceof ProjectError); return { code: error.code, property: error.property }; }
  };
  const reference = (source: string, limit: number) => {
    let value: unknown;
    try { value = JSON.parse(source); } catch { throw new ProjectError('PROJECT_INVALID_JSON'); }
    assertProjectJson(value, limit); return value;
  };
  const compare = (source: string, limit = PROJECT_LIMITS.bytes) => {
    assert.deepEqual(outcome(() => decodeProjectJson(source, limit)), outcome(() => reference(source, limit)), source.slice(0, 120));
  };
  it('rejects disappearing and hidden descriptors without invoking authored getters', () => {
    const disappearing = new Proxy({ key: 1 }, { getOwnPropertyDescriptor: () => undefined });
    assert.throws(() => assertProjectJson(disappearing), { code: 'PROJECT_UNSAFE_PROPERTY', property: 'key' });
    let calls = 0;
    const hidden = Object.defineProperty({}, 'hidden', { get() { calls++; return 42; } });
    assert.throws(() => assertProjectJson(hidden), { code: 'PROJECT_UNSAFE_PROPERTY', property: 'hidden' });
    assert.equal(calls, 0);
    assert.equal(Reflect.get(hidden, 'hidden'), 42);
    assert.equal(calls, 1);
  });

  it('only looks up known native descriptors at its guard, retaining full inspection for mutable DTOs and host overrides', () => {
    const project = fresh(), raw = serializeNpcProject(project), native = Object.getOwnPropertyDescriptors;
    const descriptor = Object.getOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptors')!;
    let lookups = 0, maps = 0;
    // Observe retrieval without replacing the intrinsic function: a replacement
    // is an actual host hook and must take the generic path, not this shortcut.
    Object.defineProperty(Object, 'getOwnPropertyDescriptors', { configurable: true, get() { lookups++; return native; } });
    try {
      const loaded = loadNpcProject(raw); assert.deepEqual(loaded.project, project);
      assert.equal(lookups, 1, 'Only the identity guard retrieves the intrinsic; no per-object descriptor walk');
      assertProjectJson(project); assert.ok(lookups > 1, 'Mutable DTOs retain descriptor-based safety');
    } finally { Object.defineProperty(Object, 'getOwnPropertyDescriptors', descriptor); }
    Object.getOwnPropertyDescriptors = value => { maps++; return native(value); };
    try { assert.deepEqual(loadNpcProject(raw).project, project); assert.ok(maps > 0, 'Changed host descriptors retain actual full inspection'); }
    finally { Object.getOwnPropertyDescriptors = native; }
  });

  it('checks every byte/shape/semantic revision without freezing or retaining caller data', () => {
    const project = fresh(), raw = serializeNpcProject(project), first = loadNpcProject(raw), second = loadNpcProject(raw);
    assert.notEqual(first.project, second.project); assert.notEqual(first.project!.semantics, second.project!.semantics);
    first.project!.project.name = 'caller mutation';
    assert.equal(second.project!.project.name, 'Native JSON decoder'); assert.equal(loadNpcProject(raw).project!.project.name, 'Native JSON decoder');
    project.project.id = 'not valid'; assert.equal(loadNpcProject(JSON.stringify(project)).project, null);
    project.project.id = 'json-origin'; project.semantics.npcs.push({ id: 'npc', name: 'NPC', dialogueRefs: ['missing'] });
    assert.ok(loadNpcProject(JSON.stringify(project)).diagnostics.some(issue => issue.code === 'PROJECT_INVALID_REFERENCE'));
  });

  it('matches the complete generic boundary for native scalars, trees, unsafe keys and error order', () => {
    for (const source of ['', 'undefined', '[,1]', '{', 'null', 'true', 'false', '0', '-0', '2.25', '1e400', '-1e400',
      '"text"', '"日本語"', '"\\ud800"', '[]', '{}', '[null,true,false,1,"é",{}]',
      '{"__proto__":1}', '{"constructor":[]}', '{"prototype":null}',
      '[{"child":{"constructor":1}},{"prototype":2}]', '{"first":{"prototype":1},"last":{"constructor":2}}']) compare(source);
    let state = 0x314159;
    const next = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state; };
    for (let i = 0; i < 200; i++) {
      const items = Array.from({ length: next() % 12 }, () => ({ label: 'item-' + next(),
        values: [null, !!(next() % 2), next() / 100, 'é😀\\\"\n'] }));
      compare(JSON.stringify({ items }));
    }
  });

  it('keeps exact native object/depth limits and permits scalars at the last object depth', function () {
    this.timeout(15000);
    for (const depth of [PROJECT_LIMITS.depth, PROJECT_LIMITS.depth + 1, PROJECT_LIMITS.depth + 2])
      compare('['.repeat(depth) + '0' + ']'.repeat(depth));
    for (const objects of [PROJECT_LIMITS.objects - 1, PROJECT_LIMITS.objects])
      compare('[' + Array.from({ length: objects }, () => '{}').join(',') + ']');
    assert.throws(() => decodeProjectJson('[' + Array.from({ length: PROJECT_LIMITS.objects }, () => '{}').join(',') + ']'),
      { code: 'PROJECT_STRUCTURE_LIMIT' });
  });

  it('measures canonical byte growth rather than trusting the already bounded transport string', () => {
    for (const source of ['"é😀"', '"\ud800"', '1e8', '[1e8,1e8]', '{"text":"\\ud800"}', ' [ 0 ] ']) {
      const compact = JSON.stringify(JSON.parse(source)), bytes = new TextEncoder().encode(compact).length;
      for (const limit of [0, bytes - 1, bytes, bytes + 1]) compare(source, limit);
    }
    assert.throws(() => decodeProjectJson('1e8', 3), { code: 'PROJECT_BYTE_LIMIT' });
    assert.throws(() => decodeProjectJson('"\ud800"', 5), { code: 'PROJECT_BYTE_LIMIT' });
    const source = ' '.repeat(PROJECT_LIMITS.bytes) + '{}';
    let calls = 0; const native = JSON.parse; JSON.parse = () => { calls++; return {}; };
    try {
      assert.equal(loadNpcProject(source).diagnostics[0].code, 'PROJECT_BYTE_LIMIT'); assert.equal(calls, 0);
      assert.equal(loadNpcProject('{}').diagnostics[0].code, 'PROJECT_FORMAT'); assert.equal(calls, 1);
    }
    finally { JSON.parse = native; }
    assert.deepEqual(JSON.parse('{}'), {});
  });

  it('uses full descriptor safety for every replaced parser without executing returned getters', () => {
    const native = JSON.parse, raw = serializeNpcProject(fresh()); let reads = 0;
    const getter = () => { reads++; return 1; };
    const accessor = Object.defineProperty({}, 'secret', { enumerable: true, get: getter });
    const repeated = {}, cycle: any = {}; cycle.self = cycle;
    for (const value of [accessor, { first: repeated, second: repeated }, cycle, new Array(2),
      { [Symbol('hidden')]: 1 }, new Date(), Infinity, undefined]) {
      JSON.parse = () => value;
      try {
        const expected = outcome(() => { assertProjectJson(value); return value; });
        assert.deepEqual(outcome(() => decodeProjectJson(raw)), expected);
        assert.equal(loadNpcProject(raw).project, null);
      } finally { JSON.parse = native; }
    }
    assert.equal(reads, 0); assert.equal(Reflect.get(accessor, 'secret'), 1); assert.equal(reads, 1);
    JSON.parse = () => { throw new ProjectError('HOST_PARSER_ERROR'); };
    try { assert.equal(loadNpcProject(raw).diagnostics[0].code, 'PROJECT_INVALID_JSON'); }
    finally { JSON.parse = native; }
    const descriptors = Object.getOwnPropertyDescriptors;
    const candidate = fresh(); JSON.parse = () => candidate;
    Object.getOwnPropertyDescriptors = () => { throw new Error('descriptor host failure'); };
    try { assert.throws(() => loadNpcProject(raw), /descriptor host failure/); }
    finally { JSON.parse = native; Object.getOwnPropertyDescriptors = descriptors; }
    assert.deepEqual(loadNpcProject(raw).project, fresh());
  });

  it('preserves the original JSON receiver and single argument for host parser replacements', () => {
    const native = JSON.parse, project = fresh(), raw = serializeNpcProject(project); let calls = 0;
    JSON.parse = function (source: string, ...rest: unknown[]) {
      assert.equal(this, JSON); assert.equal(source, raw); assert.equal(rest.length, 0); calls++;
      return native(source);
    };
    try { assert.deepEqual(loadNpcProject(raw).project, project); assert.equal(calls, 1); }
    finally { JSON.parse = native; }
  });
});
