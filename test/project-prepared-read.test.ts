/** Private codec provenance is a read optimization, never admission or edit authority. */
import assert from 'node:assert/strict';
import { createNpcProject, loadNpcProject, prepareNpcProjectLoadAsync, readPreparedProjectLoad } from '../src/project/NpcProject.js';

const fresh = () => createNpcProject('Codec provenance', {
  engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1,
}, () => 'codec-provenance');

describe('Private raw-codec immutable read provenance', () => {
  it('never freezes fabricated reflection data or registers new provenance under changed invocation ports', async () => {
    const raw = JSON.stringify(fresh()), foreign = fresh(); foreign.project.id = 'foreign-invocation';
    const apply = Reflect.apply, parse = JSON.parse;
    let calls = 0, admitted;
    try {
      Reflect.apply = (fn, receiver, args) => {
        if (fn === parse) { calls++; return foreign; }
        return apply(fn, receiver, args);
      };
      admitted = await prepareNpcProjectLoadAsync(raw, async () => {});
      assert.equal(calls, 0); assert.notEqual(admitted.project, foreign);
      assert.deepEqual(admitted.project, fresh());
      assert.equal(Reflect.apply(parse, JSON, [raw]), foreign); assert.equal(calls, 1);
      assert.equal(Reflect.apply(Math.max, null, [1, 2]), 2, 'Positive control exercises ordinary invocation fallback');
    } finally { Reflect.apply = apply; }
    assert.equal(Object.isFrozen(foreign), false);
    assert.equal(readPreparedProjectLoad(admitted.project, raw), null);
    const reflect = Object.getOwnPropertyDescriptor(globalThis, 'Reflect'), method = Object.getOwnPropertyDescriptor(Reflect, 'apply');
    const host = Reflect, define = Object.defineProperty;
    let getterCalls = 0;
    for (const [owner, key, saved] of [[globalThis, 'Reflect', reflect], [host, 'apply', method]]) {
      const before = getterCalls;
      define(owner, key, { configurable: true, get() { getterCalls++; return saved.value; } });
      let read;
      try {
        read = await prepareNpcProjectLoadAsync(raw, async () => {});
        assert.equal(getterCalls, before, 'Codec observation and pinned invocation do not retrieve accessor ports');
        assert.equal(owner[key], saved.value, 'Positive control retrieves the actual installed getter');
        assert.equal(getterCalls, before + 1);
      }
      finally { define(owner, key, saved); }
      assert.equal(readPreparedProjectLoad(read.project, raw), null); assert.deepEqual(read.project, fresh());
    }
    assert.equal(getterCalls, 2, 'Only the two explicit positive controls retrieve the installed getters');
    for (const [owner, key, saved] of [[globalThis, 'Reflect', reflect], [host, 'apply', method]]) {
      assert.equal(Reflect.deleteProperty(owner, key), true);
      let read;
      try { read = await prepareNpcProjectLoadAsync(raw, async () => {}); }
      finally { define(owner, key, saved); }
      assert.equal(readPreparedProjectLoad(read.project, raw), null); assert.deepEqual(read.project, fresh());
    }
    const recovered = await prepareNpcProjectLoadAsync(raw, async () => {});
    assert.equal(readPreparedProjectLoad(recovered.project, raw).project, recovered.project);
  });
  it('withdraws new provenance after reflection changes at a real preparation task even when restored before completion', async () => {
    const project = fresh(); project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
    const raw = JSON.stringify(project), apply = Reflect.apply;
    let tasks = 0, calls = 0, prepared;
    try {
      prepared = await prepareNpcProjectLoadAsync(raw, async () => {
        if (++tasks === 1) {
          Reflect.apply = (...args) => { calls++; return apply(...args); };
          assert.equal(Reflect.apply(Math.max, null, [1, 2]), 2);
        }
        if (tasks === 2) Reflect.apply = apply;
      });
    } finally { Reflect.apply = apply; }
    assert.ok(tasks > 2); assert.equal(calls, 1, 'Only the explicit positive control used mutable host reflection');
    assert.deepEqual(prepared.project, project);
    assert.equal(readPreparedProjectLoad(prepared.project, raw), null);
    assert.equal(readPreparedProjectLoad(prepared.project, prepared.canonical), null);
    const recovered = await prepareNpcProjectLoadAsync(raw, async () => {});
    assert.equal(readPreparedProjectLoad(recovered.project, raw).project, recovered.project);
  });
  it('does not treat JSON-normalized negative zero as an exact canonical read', async () => {
    const project = fresh(); project.presentation.navigation.zero = 0;
    const raw = JSON.stringify(project).replace('"zero":0', '"zero":-0');
    const admitted = await prepareNpcProjectLoadAsync(raw, async () => {});
    assert.equal(Object.is(admitted.project.presentation.navigation.zero, -0), true);
    assert.equal(Object.is(loadNpcProject(admitted.canonical).project.presentation.navigation.zero, -0), false);
    assert.equal(readPreparedProjectLoad(admitted.project, admitted.canonical), null);
    assert.equal(readPreparedProjectLoad(admitted.project, raw), null);
    assert.equal(loadNpcProject(raw).project.presentation.navigation.zero, -0);
  });
  it('loads in an encoder-free host and retains ordinary bounded ASCII admission', async () => {
    const load = (specifier: string) => import(specifier), Encoder = globalThis.TextEncoder;
    const bundler = await load('esbuild');
    assert.equal(typeof bundler.build, 'function', 'Both CommonJS and ESM loader namespaces remain usable');
    const raw = JSON.stringify(fresh());
    try {
      globalThis.TextEncoder = undefined;
      const isolated = await load('../src/project/NpcProject.js?codec-without-host-encoder');
      const admitted = await isolated.prepareNpcProjectLoadAsync(raw, async () => {});
      const read = isolated.readPreparedProjectLoad(admitted.project, raw);
      assert.ok(read); assert.equal(read.project, admitted.project); assert.equal(read.original, raw);
      assert.deepEqual(read, loadNpcProject(raw));
    } finally { globalThis.TextEncoder = Encoder; }
  });
  it('declines changed providers and accessor/deleted slots without calling them or minting serialization provenance', async () => {
    const raw = JSON.stringify(fresh()), admitted = await prepareNpcProjectLoadAsync(raw, async () => {});
    const providers = [[JSON, 'parse'], [JSON, 'stringify'], [Object, 'getOwnPropertyDescriptor'],
      [Object, 'getOwnPropertyDescriptors'], [Object, 'keys'], [Object, 'values'], [Object, 'entries'],
      [Object, 'getPrototypeOf'], [Object, 'getOwnPropertySymbols'], [Object, 'freeze'], [Object, 'isFrozen'], [Object, 'is'],
      [Array, 'isArray'], [Number, 'isFinite'], [RegExp.prototype, 'test'], [RegExp.prototype, 'exec'],
      [globalThis, 'TextEncoder'], [TextEncoder.prototype, 'encode']];
    const descriptor = Object.getOwnPropertyDescriptor, define = Object.defineProperty;
    for (const [owner, key] of providers) {
      const saved = descriptor(owner, key); let calls = 0, result;
      define(owner, key, { configurable: true, value: () => { calls++; throw new Error('REPLACED_PROVIDER'); } });
      try { result = readPreparedProjectLoad(admitted.project, raw); }
      finally { define(owner, key, saved); }
      assert.equal(result, null); assert.equal(calls, 0);
    }
    const parse = descriptor(JSON, 'parse'); let getterCalls = 0;
    define(JSON, 'parse', { configurable: true, get() { getterCalls++; return parse.value; } });
    try {
      assert.equal(readPreparedProjectLoad(admitted.project, raw), null); assert.equal(getterCalls, 0);
      assert.deepEqual(JSON.parse(raw), admitted.project); assert.equal(getterCalls, 1);
      const unregistered = await prepareNpcProjectLoadAsync(raw, async () => {});
      assert.equal(readPreparedProjectLoad(unregistered.project, raw), null);
      assert.equal(getterCalls, 2, 'Only the real decoder retrieves an accessor parser');
    } finally { define(JSON, 'parse', parse); }
    assert.equal(Reflect.deleteProperty(JSON, 'parse'), true);
    try { assert.equal(readPreparedProjectLoad(admitted.project, raw), null); }
    finally { define(JSON, 'parse', parse); }
    for (const prototype of [Object.prototype, Array.prototype]) {
      define(prototype, 'toJSON', { configurable: true, value: () => ({ substituted: true }) });
      try { assert.equal(readPreparedProjectLoad(admitted.project, raw), null); }
      finally { Reflect.deleteProperty(prototype, 'toJSON'); }
    }
    assert.equal(readPreparedProjectLoad(admitted.project, raw).project, admitted.project);
  });

  it('never registers canonical bytes substituted by a serialization provider, even after the provider is restored', async () => {
    const original = fresh(), foreign = fresh(); foreign.project.id = 'foreign-codec'; foreign.project.name = 'Other bytes';
    const stringify = JSON.stringify, raw = stringify(original), substituted = stringify(foreign);
    let admitted;
    try {
      JSON.stringify = function(value, ...rest) {
        return value?.format === 'npc-project' ? substituted : Reflect.apply(stringify, JSON, [value, ...rest]);
      };
      assert.equal(JSON.stringify(null), 'null');
      assert.equal(JSON.stringify({ probe: true }), stringify({ probe: true }));
      admitted = await prepareNpcProjectLoadAsync(raw, async () => {});
    } finally { JSON.stringify = stringify; }
    assert.notEqual(admitted.project.project.id, loadNpcProject(admitted.canonical).project.project.id);
    assert.equal(readPreparedProjectLoad(admitted.project, admitted.canonical), null);
    assert.equal(readPreparedProjectLoad(admitted.project, raw), null);
  });

  it('withdraws registration when a provider changes at a real preparation task, even if restored before completion', async () => {
    const project = fresh(); project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, value) => ({ value }));
    const raw = JSON.stringify(project), stringify = JSON.stringify; let tasks = 0, admitted;
    try {
      admitted = await prepareNpcProjectLoadAsync(raw, async () => {
        if (++tasks === 1) {
          JSON.stringify = (...args) => Reflect.apply(stringify, JSON, args);
          assert.equal(JSON.stringify({ probe: true }), '{"probe":true}');
        }
        if (tasks === 2) JSON.stringify = stringify;
      });
    } finally { JSON.stringify = stringify; }
    assert.ok(tasks > 2); assert.deepEqual(admitted.project, project);
    assert.equal(readPreparedProjectLoad(admitted.project, raw), null);
    assert.equal(readPreparedProjectLoad(admitted.project, admitted.canonical), null);
    const recovered = await prepareNpcProjectLoadAsync(raw, async () => {});
    assert.equal(readPreparedProjectLoad(recovered.project, raw).project, recovered.project);
  });
  it('binds complete frozen diagnostics and data to the exact original and canonical bytes only', async () => {
    const candidate = fresh(); candidate.semantics.npcs.push({ id: 'npc', name: 'NPC', dialogueRefs: ['missing'] });
    const raw = JSON.stringify(candidate), admitted = await prepareNpcProjectLoadAsync(raw, async () => {});
    assert.notEqual(admitted.canonical, raw); assert.ok(admitted.diagnostics.length > 0);
    for (const source of [raw, admitted.canonical]) {
      const read = readPreparedProjectLoad(admitted.project, source);
      assert.ok(read); assert.equal(read.project, admitted.project); assert.equal(read.original, source);
      assert.equal(read.readOnly, false); assert.equal(read.diagnostics, admitted.diagnostics);
      assert.deepEqual(read, loadNpcProject(source));
      assert.ok(Object.isFrozen(read)); assert.ok(Object.isFrozen(read.diagnostics[0]));
      assert.equal(Reflect.set(read.project.project, 'name', 'Foreign write'), false);
      assert.equal(Reflect.set(read.diagnostics[0], 'code', 'FORGED'), false);
    }
    assert.equal(readPreparedProjectLoad(admitted.project, raw + ' '), null);
    assert.equal(readPreparedProjectLoad(admitted.project, admitted.canonical + ' '), null);
    assert.equal(readPreparedProjectLoad(admitted.project, '{}'), null);
  });

  it('declines null, primitives, frozen clones, proxies and forged tokens without reading their properties or coercing source', async () => {
    const raw = JSON.stringify(fresh()), admitted = await prepareNpcProjectLoadAsync(raw, async () => {});
    let reads = 0;
    const foreign = new Proxy(admitted.project, { get() { reads++; throw new Error('FOREIGN_PROPERTY_READ'); } });
    for (const value of [null, undefined, 0, 'project', fresh(), structuredClone(admitted.project),
      Object.freeze(structuredClone(admitted.project)), foreign, Object.freeze({ project: admitted.project, valid: true })])
      assert.equal(readPreparedProjectLoad(value, raw), null);
    const coercible = { toString() { reads++; return raw; } };
    for (const source of [null, undefined, 0, coercible]) assert.equal(readPreparedProjectLoad(admitted.project, source), null);
    assert.equal(reads, 0); assert.equal(String(coercible), raw); assert.equal(reads, 1);
    assert.throws(() => foreign.project, /FOREIGN_PROPERTY_READ/); assert.equal(reads, 2);
    const refused = await prepareNpcProjectLoadAsync('{}', async () => {});
    assert.equal(refused.project, null); assert.equal(readPreparedProjectLoad(refused.project, '{}'), null);
  });

  it('keeps the actual private map inaccessible to replaced WeakMap methods or Reflect.apply', async () => {
    const raw = JSON.stringify(fresh()), admitted = await prepareNpcProjectLoadAsync(raw, async () => {});
    const unregistered = fresh();
    const get = WeakMap.prototype.get, set = WeakMap.prototype.set, apply = Reflect.apply;
    let calls = 0, callsBeforeControls, borrowed, declined, directGet, directApply;
    try {
      WeakMap.prototype.get = () => { calls++; return admitted; };
      WeakMap.prototype.set = function () { calls++; return this; };
      Reflect.apply = () => { calls++; return admitted; };
      borrowed = readPreparedProjectLoad(admitted.project, raw);
      declined = readPreparedProjectLoad(unregistered, raw);
      callsBeforeControls = calls;
      directGet = new WeakMap().get(unregistered);
      directApply = Reflect.apply(Math.max, null, [1]);
      new WeakMap().set(unregistered, 1);
    } finally { WeakMap.prototype.get = get; WeakMap.prototype.set = set; Reflect.apply = apply; }
    assert.equal(callsBeforeControls, 0); assert.equal(calls, 3);
    assert.equal(directGet, admitted); assert.equal(directApply, admitted);
    assert.equal(borrowed.project, admitted.project); assert.equal(declined, null);
    get.call(new WeakMap(), {}); assert.equal(readPreparedProjectLoad(admitted.project, raw).project, admitted.project);
  });

  it('never registers a partial read when a replaced host freeze leaves any descendant mutable', async () => {
    const raw = JSON.stringify(fresh()), freeze = Object.freeze, isFrozen = Object.isFrozen;
    let exposed;
    Object.freeze = value => {
      if (value?.project?.format === 'npc-project') exposed = value.project;
      return value === exposed ? value : freeze(value);
    };
    Object.isFrozen = () => true;
    try {
      assert.equal(Object.isFrozen({ writable: true }), true, 'Positive control invokes the counterfeit freeze predicate');
      await assert.rejects(prepareNpcProjectLoadAsync(raw, async () => {}), /PROJECT_READ_FREEZE_FAILED/);
    }
    finally { Object.freeze = freeze; Object.isFrozen = isFrozen; }
    assert.ok(exposed); assert.equal(isFrozen(exposed), false);
    assert.equal(readPreparedProjectLoad(exposed, raw), null);
    exposed.project.name = 'Mutable refusal'; assert.equal(exposed.project.name, 'Mutable refusal');
    const recovered = await prepareNpcProjectLoadAsync(raw, async () => {});
    assert.equal(readPreparedProjectLoad(recovered.project, raw).project.project.name, 'Codec provenance');
  });
});
