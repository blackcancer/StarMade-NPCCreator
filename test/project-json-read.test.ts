/** Exact native JSON reads never admit a project or supply edit authority. */
import assert from 'node:assert/strict';
import { createJsonByteRead, readPrettyJsonText } from '../src/project/ProjectJsonRead.js';
import { assertProjectJson, decodeProjectJson, decodeProjectJsonAsync, PROJECT_LIMITS } from '../src/project/ProjectSchema.js';
import { createNpcProject, prepareNpcProjectAsync, serializeNpcProject } from '../src/project/NpcProject.js';

describe('Complete native JSON byte and canonical text reads', () => {
  it('keeps native byte counts and complete prefix comparison exact when the mutable reflection port fabricates their results', async () => {
    const value = { text: '雪☃', array: [1, null, true] }, source = JSON.stringify(value, null, 2) + '\n';
    const apply = Reflect.apply, encode = TextEncoder.prototype.encode, prefix = String.prototype.startsWith;
    let calls = 0, exact, mismatch, bytes;
    try {
      Reflect.apply = (fn, receiver, args) => {
        if (fn === encode) { calls++; return new Uint8Array(1); }
        if (fn === prefix) { calls++; return true; }
        return apply(fn, receiver, args);
      };
      const read = createJsonByteRead();
      read.container(false, ['text', 'array']); read.scalar(value.text);
      read.container(true, ['0', '1', '2']); for (const scalar of value.array) read.scalar(scalar);
      bytes = read.finish();
      exact = await readPrettyJsonText(value, source, async () => {});
      mismatch = await readPrettyJsonText(value, source.replace('雪', '異'), async () => {});
      assert.equal(calls, 0);
      assert.equal(Reflect.apply(encode, new TextEncoder(), ['雪']).length, 1);
      assert.equal(Reflect.apply(prefix, 'different', ['source']), true);
      assert.equal(Reflect.apply(Math.max, null, [1, 2]), 2); assert.equal(calls, 2);
    } finally { Reflect.apply = apply; }
    assert.equal(bytes, new TextEncoder().encode(JSON.stringify(value)).length);
    assert.equal(exact, source); assert.equal(mismatch, null);
  });
  it('loads without a host TextEncoder and refuses shortcuts without replacing the ordinary path', async () => {
    // Exercise both native ESM and the bundler's CommonJS namespace through
    // the same isolated loader; tsx must preserve both actual module shapes.
    const load = (specifier: string) => import(specifier);
    const bundler = await load('esbuild'); assert.equal(typeof bundler.build, 'function');
    const Encoder = globalThis.TextEncoder;
    try {
      globalThis.TextEncoder = undefined as any;
      const isolatedPath = '../src/project/ProjectJsonRead.js?without-host-encoder';
      const isolated = await load(isolatedPath);
      const read = isolated.createJsonByteRead(); read.scalar('ascii'); read.container(false, ['key']);
      assert.equal(read.finish(), null);
      assert.equal(await isolated.readPrettyJsonText({}, '{}\n', async () => {}), null);
      assert.equal(decodeProjectJson('{"key":"ascii"}').key, 'ascii');
    } finally { globalThis.TextEncoder = Encoder; }
  });

  it('counts every scalar, key, delimiter and UTF-8 escape exactly without whole-tree encoding', () => {
    const scalar = [null, true, false, 0, -0, 1e20, 1e-8, '', 'text', 'é😀', '\ud800', '\udc00', '"\\\n', '\u007f'];
    for (const value of scalar) { const read = createJsonByteRead(); read.scalar(value); assert.equal(read.finish(), new TextEncoder().encode(JSON.stringify(value)).length); }
    for (const value of [[], {}, [null, true, 'é'], { 'é😀': false, quoted: '"' }]) {
      const read = createJsonByteRead(), keys = Object.keys(value); read.container(Array.isArray(value), keys);
      for (const key of keys) read.scalar(value[key]);
      assert.equal(read.finish(), new TextEncoder().encode(JSON.stringify(value)).length);
    }
  });

  it('matches exact pretty formatting, key order, array ordering, escapes and terminal newline', async () => {
    for (const value of [null, false, true, 0, -0, 'é🚀', '\ud800', [], {},
      { z: [], a: { 'é"': [null, true, false, 'line\n', 1e20, -0] }, '12': 3, '2': 4 }]) {
      const text = JSON.stringify(value, null, 2) + '\n';
      assert.equal(await readPrettyJsonText(value, text, async () => {}), text);
      for (const bad of [text.slice(0, -1), text + ' ', ' ' + text, text.replace('\n', '\r\n'), JSON.stringify(value)])
        assert.equal(await readPrettyJsonText(value, bad, async () => {}), null);
    }
    assert.equal(await readPrettyJsonText(undefined as any, 'null\n', async () => {}), null);
    assert.equal(await readPrettyJsonText({}, undefined as any, async () => {}), null);
    const tree = { outer: [{ 'quoted"key': 'teXt', child: { enabled: false } }, []] }, text = JSON.stringify(tree, null, 2) + '\n';
    for (let index = 0; index < text.length; index++) {
      const changed = text.slice(0, index) + (text[index] === 'X' ? 'Y' : 'X') + text.slice(index + 1);
      assert.equal(await readPrettyJsonText(tree, changed, async () => {}), null, String(index));
    }
  });

  it('paces complete immutable reads, propagates scheduler failures and refuses changed host providers', async () => {
    const value = Array.from({ length: 6000 }, (_, index) => ({ index, label: 'row-' + index }));
    const text = JSON.stringify(value, null, 2) + '\n'; let yields = 0;
    assert.equal(await readPrettyJsonText(value, text, async () => { yields++; }), text); assert.ok(yields > 0);
    await assert.rejects(readPrettyJsonText(value, text, async () => { throw new Error('Read scheduler refused'); }), /Read scheduler refused/);
    const native = JSON.stringify;
    try {
      assert.equal(await readPrettyJsonText(value, text, async () => { JSON.stringify = () => 'foreign'; }), null);
      assert.equal(JSON.stringify(value), 'foreign');
    } finally { JSON.stringify = native; }
    const read = createJsonByteRead(); read.scalar('text');
    try { JSON.stringify = () => 'foreign'; assert.equal(read.finish(), null); assert.equal(await readPrettyJsonText({}, '{}\n', async () => {}), null); assert.equal(JSON.stringify({}), 'foreign'); }
    finally { JSON.stringify = native; }
  });

  it('uses original whole-tree host encoding when the native shortcut is unavailable', async () => {
    const stringify = JSON.stringify, encode = TextEncoder.prototype.encode, keys = Object.keys,
      isArray = Array.isArray, descriptor = Object.getOwnPropertyDescriptor, Encoder = TextEncoder;
    const readWithHost = () => { const read = createJsonByteRead(); read.scalar('é'); read.container(false, ['x']); assert.equal(read.finish(), null); };
    try { JSON.stringify = (...args) => Reflect.apply(stringify, JSON, args); readWithHost(); assertProjectJson({ x: 'é' }); }
    finally { JSON.stringify = stringify; }
    try { TextEncoder.prototype.encode = (...args) => Reflect.apply(encode, new Encoder(), args); readWithHost(); assertProjectJson({ x: 'é' }, 12); }
    finally { TextEncoder.prototype.encode = encode; }
    try { Object.keys = value => keys(value); readWithHost(); assertProjectJson({ x: 'é' }); }
    finally { Object.keys = keys; }
    try { Array.isArray = value => isArray(value); readWithHost(); assertProjectJson({ x: 'é' }); }
    finally { Array.isArray = isArray; }
    try { Object.getOwnPropertyDescriptor = (...args) => Reflect.apply(descriptor, Object, args); readWithHost(); assert.equal(Object.getOwnPropertyDescriptor({ x: 1 }, 'x').value, 1); }
    finally { Object.getOwnPropertyDescriptor = descriptor; }
    try { globalThis.TextEncoder = class extends Encoder {}; readWithHost(); assertProjectJson({ x: 'é' }, 12); }
    finally { globalThis.TextEncoder = Encoder; }
    try { Object.defineProperty(Object.prototype, 'toJSON', { configurable: true, value() { return 'host'; } }); readWithHost(); assertProjectJson({ x: 'é' }); }
    finally { Reflect.deleteProperty(Object.prototype, 'toJSON'); }
    try { Object.defineProperty(Array.prototype, 'toJSON', { configurable: true, value() { return 'host'; } }); readWithHost(); assertProjectJson(['é']); }
    finally { Reflect.deleteProperty(Array.prototype, 'toJSON'); }
    assert.equal(decodeProjectJson('{"x":"é"}').x, 'é');
    const source = JSON.stringify(Array.from({ length: 6000 }, (_, index) => ({ index }))); let calls = 0;
    try {
      const actual = await decodeProjectJsonAsync(source, async () => {
        JSON.stringify = (...args) => { calls++; return Reflect.apply(stringify, JSON, args); };
      });
      assert.deepEqual(actual, JSON.parse(source)); assert.equal(calls, 1, 'A changed host still encodes the complete tree exactly once');
    } finally { JSON.stringify = stringify; }
  });

  it('keeps actual whole-tree byte inspection for arbitrary mutable DTOs and dynamic proxy reads', () => {
    const dto = new Proxy({ x: 'small' }, { get(target, key) { return key === 'x' ? 'x'.repeat(1000) : Reflect.get(target, key); } });
    assert.throws(() => assertProjectJson(dto, 100), { code: 'PROJECT_BYTE_LIMIT' });
    assert.equal(JSON.stringify(dto).length, 1008);
    assert.equal(decodeProjectJson('null', '4' as any), null);
    assert.equal(decodeProjectJson('null', NaN), null);
  });

  it('retains complete admission, immutable outputs and exact canonical bytes for both canonical and noncanonical input', async () => {
    const project = createNpcProject('Canonical read', { engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'canonical-read');
    project.presentation.navigation.rows = Array.from({ length: 6000 }, (_, index) => ({ index }));
    const expected = serializeNpcProject(project);
    for (const source of [expected, JSON.stringify(project), ' \n' + expected + ' ']) {
      const prepared = await prepareNpcProjectAsync(source, async () => {});
      assert.equal(prepared!.canonical, expected); assert.deepEqual(prepared!.project, project);
      assert.equal(Object.isFrozen(prepared), true); assert.equal(Object.isFrozen(prepared!.project.presentation.navigation.rows), true);
      assert.equal(prepared!.original, source);
    }
    assert.equal(await prepareNpcProjectAsync('{"format":"npc-project","schemaVersion":2}', async () => {}), null);
    assert.throws(() => decodeProjectJson('{"bad":{"prototype":1},"last":"' + 'x'.repeat(200) + '"}', 1), { code: 'PROJECT_UNSAFE_PROPERTY' });
    assert.equal(PROJECT_LIMITS.bytes, 32 * 1024 * 1024);
  });
});
