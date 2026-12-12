import assert from 'node:assert/strict';
import { compileProjectPreview, installProjectPreviewWorker } from '../ui/src/projectPreviewCompile.js';
import { createProjectPreview } from '../ui/src/projectPreview.js';
import { projectFromDialogue, serializeNpcProject, compileProjectDialogue } from '../src/project/NpcProject.js';
import { performanceCorpus } from './performance/corpus.mjs';
import { hasTranslation, t } from '../ui/src/i18n.js';

const targets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 } as const;
const snapshotFor = (size = 2, topology = 'balanced') => {
  let id = 0;
  const project = projectFromDialogue(performanceCorpus(size, topology), targets, () => 'preview-' + ++id);
  return { project: serializeNpcProject(project), dialogueId: project.semantics.dialogues[0].id };
};
const snapshot = snapshotFor(), request = { version: 1, revision: 1, ...snapshot };
function restoreHost(name: string, descriptor: PropertyDescriptor | undefined) {
  if (descriptor) Object.defineProperty(globalThis, name, descriptor);
  else Reflect.deleteProperty(globalThis, name);
}

describe('Immutable pure project preview', function () {
  this.timeout(180000);
  it('uses the complete canonical project compiler at every fixed size without executing Lua', () => {
    for (const size of [250, 1000, 5000]) {
      const snapshot = snapshotFor(size, 'conditions'), before = JSON.stringify(snapshot);
      const result = compileProjectPreview({ version: 1, revision: size, ...snapshot });
      assert.equal(result.revision, size); assert.equal(result.counts.nodes, size);
      assert.equal(result.counts.hooks, performanceCorpus(size, 'conditions').nodes.filter(node => node.condition).length);
      assert.deepEqual(result.diagnostics, []);
      const canonical = compileProjectDialogue(JSON.parse(snapshot.project), snapshot.dialogueId);
      assert.equal(result.lua, canonical.lua); assert.match(result.lua, /NPCC_ITERATIVE_GRAPH_RUNTIME_V1/);
      assert.equal(JSON.stringify(snapshot), before);
    }
  });
  it('keeps missing-root, invalid documents and unknown selections blocked without synthetic nodes', () => {
    for (const bad of [null, {}, { ...request, version: 2 }, { ...request, revision: 0 }, { ...request, revision: 1.5 },
      { ...request, project: {} }, { ...request, dialogueId: null }]) assert.throws(() => compileProjectPreview(bad), /INVALID_PREVIEW_REQUEST/);
    assert.throws(() => compileProjectPreview({ ...request, project: '{invalid' }), /PROJECT_INVALID_JSON/);
    const wrong = compileProjectPreview({ ...request, dialogueId: 'absent' });
    assert.equal(wrong.lua, null); assert.deepEqual(wrong.counts, { nodes: 0, hooks: 0 });
    assert.ok(wrong.diagnostics.some(issue => issue.code === 'PROJECT_DIALOGUE_NOT_FOUND'));
    const project = JSON.parse(snapshot.project); project.semantics.dialogues[0].rootNodeRef = null;
    const missing = compileProjectPreview({ ...request, project: serializeNpcProject(project) });
    assert.equal(missing.lua, null); assert.deepEqual(missing.counts, { nodes: 0, hooks: 0 });
    assert.ok(missing.diagnostics.some(issue => issue.code === 'PROJECT_ROOT_REQUIRED'));
  });
  it('installs the actual worker entry and reports protocol errors as data, never evaluating imported statements', async () => {
    const oldMessage = Object.getOwnPropertyDescriptor(globalThis, 'onmessage'), oldPost = Object.getOwnPropertyDescriptor(globalThis, 'postMessage');
    const responses: any[] = [];
    Object.defineProperty(globalThis, 'postMessage', { configurable: true, value: (value: unknown) => responses.push(value) });
    try {
      // Start native ESM only after installing the transport host. The fixed
      // expression avoids tsx's CommonJS namespace wrapper for this browser
      // entry; neither the module URL nor evaluated expression is user input.
      const importWorkerEntry = new Function('url', 'return import(url)');
      await importWorkerEntry(new URL('../ui/src/projectPreviewWorker.js', import.meta.url).href);
      globalThis.onmessage({ data: request }); assert.deepEqual(responses.pop(), compileProjectPreview(request));
    } finally {
      restoreHost('onmessage', oldMessage); restoreHost('postMessage', oldPost);
    }
    const host = { postMessage: (value: unknown) => responses.push(value), onmessage: null };
    installProjectPreviewWorker(host);
    host.onmessage({ data: request }); assert.deepEqual(responses.pop(), compileProjectPreview(request));
    host.onmessage({}); assert.deepEqual(responses.pop(), { version: 1, revision: undefined, error: 'INVALID_PREVIEW_REQUEST' });
    host.onmessage({ data: { ...request, project: '{invalid' } }); assert.match(responses.pop().error, /PROJECT_INVALID_JSON/);
  });
  it('localizes pending compilation in all six locales without translating the immutable business snapshot', () => {
    const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), before = JSON.stringify(snapshot);
    try {
      for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
        Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => locale } });
        const key = 'Compiling current project…';
        if (locale === 'en') assert.equal(t(key), key);
        else { assert.ok(hasTranslation(key, locale)); assert.notEqual(t(key), key); }
        assert.equal(JSON.stringify(snapshot), before);
      }
    } finally { restoreHost('localStorage', storage); }
  });
});

describe('Owned preview transport and file-open fallback', () => {
  const setup = () => {
    const workers: any[] = [], revoked: string[] = [], urls: string[] = [], timers: any[] = [], cleared: any[] = [];
    class FakeWorker {
      terminated = 0; messages: any[] = []; onmessage: any; onerror: any; onmessageerror: any;
      constructor(public url: string) { workers.push(this); }
      postMessage(value: unknown) { this.messages.push(value); }
      terminate() { this.terminated++; }
    }
    const browser = { Worker: FakeWorker, Blob,
      setTimeout: (callback: () => void, ms: number) => { assert.equal(ms, 30000); timers.push(callback); return timers.length; },
      clearTimeout: (token: number) => { cleared.push(token); },
      URL: { createObjectURL: (_blob: Blob) => { const url = 'blob:preview-' + urls.length; urls.push(url); return url; },
        revokeObjectURL: (url: string) => revoked.push(url) } };
    return { browser, workers, urls, revoked, timers, cleared };
  };
  it('reuses an idle worker, detaches immutable bytes and revokes every construction URL', async () => {
    const test = setup(), client = createProjectPreview({ browser: test.browser, source: 'pinned bundled compiler' });
    assert.equal(client.mode(), 'worker');
    const mutable = { ...snapshot }, first = client.compile(mutable, 1), worker = test.workers[0];
    mutable.project = '{later edit}'; assert.equal(worker.messages[0].project, snapshot.project); assert.ok(Object.isFrozen(worker.messages[0]));
    worker.onmessage({ data: compileProjectPreview(worker.messages[0]) }); assert.deepEqual(await first, compileProjectPreview(request));
    worker.onerror(); assert.equal(client.mode(), 'worker');
    const unchanged = await client.compile(snapshot, 2);
    assert.equal(unchanged.revision, 2); assert.equal(unchanged.lua, (await first).lua); assert.equal(worker.messages.length, 1);
    const again = client.compile({ ...snapshot, project: snapshot.project + '\n' }, 3); assert.equal(test.workers.length, 1);
    worker.onmessage({ data: { version: 1, revision: 3, error: 'Closed diagnostic' } }); assert.equal((await again).error, 'Closed diagnostic');
    assert.deepEqual(test.urls, test.revoked); client.cancel(); client.dispose(); assert.equal(worker.terminated, 1);
    assert.throws(() => client.compile(snapshot, 3), /PREVIEW_DISPOSED/);
  });
  it('keeps worker-scoped callbacks across completed jobs without retaining an error request', async () => {
    const test = setup(), client = createProjectPreview({ browser: test.browser, source: 'compiler' });
    let message, error, messageError;
    const unreadable = { get data() { assert.fail('An idle or retired callback must not read a reply'); } };
    assert.throws(() => unreadable.data, /must not read a reply/);
    for (let revision = 1; revision <= 20; revision++) {
      const pending = client.compile(snapshot, revision), worker = test.workers[0];
      assert.equal(test.workers.length, 1);
      if (revision === 1) { message = worker.onmessage; error = worker.onerror; messageError = worker.onmessageerror; }
      assert.equal(worker.onmessage, message); assert.equal(worker.onerror, error); assert.equal(worker.onmessageerror, messageError);
      const data = { version: 1, revision, error: 'Closed diagnostic' };
      message({ data }); assert.deepEqual(await pending, data);
      message(unreadable);
      let prevented = 0; const event = { preventDefault() { prevented++; } };
      error(event); messageError(event); assert.equal(prevented, 2); assert.equal(client.mode(), 'worker');
      assert.deepEqual(test.cleared, Array.from({ length: revision }, (_, index) => index + 1));
    }
    client.dispose(); message(unreadable);
    error(); messageError(); assert.equal(test.workers[0].terminated, 1);
  });
  it('invalidates the single cache on selection changes and preserves blocked canonical results', async () => {
    const test = setup(), client = createProjectPreview({ browser: test.browser, source: 'compiler' });
    const first = client.compile(snapshot, 1), worker = test.workers[0]; worker.onmessage({ data: compileProjectPreview(request) }); await first;
    const other = { ...snapshot, dialogueId: 'absent' }, pending = client.compile(other, 2);
    worker.onmessage({ data: compileProjectPreview({ version: 1, revision: 2, ...other }) }); assert.equal((await pending).lua, null);
    const canonical = compileProjectPreview({ version: 1, revision: 3, ...other });
    const borrowed = await pending;
    borrowed.lua = 'forged'; borrowed.counts.nodes = 888; borrowed.diagnostics[0].code = 'forged'; borrowed.diagnostics.push({ code: 'forged' });
    const repeated = await client.compile(other, 3); assert.equal(repeated.lua, null); assert.equal(repeated.revision, 3); assert.equal(worker.messages.length, 2);
    assert.deepEqual(repeated, canonical); assert.ok(Object.isFrozen(repeated.counts)); assert.ok(Object.isFrozen(repeated.diagnostics));
    assert.ok(repeated.diagnostics.every(issue => Object.isFrozen(issue)));
    repeated.lua = 'forged again'; assert.deepEqual(await client.compile(other, 4), { ...canonical, revision: 4 });
    client.dispose();
  });
  it('terminates genuinely busy work; old successes and errors cannot complete a newer request', async () => {
    const test = setup(), client = createProjectPreview({ browser: test.browser, source: 'compiler' });
    const first = client.compile(snapshot, 1), old = test.workers[0], oldSuccess = old.onmessage, oldError = old.onerror;
    const changed = { ...snapshot, project: snapshot.project + '\n' };
    const next = client.compile(changed, 2); assert.equal(await first, null); assert.equal(old.terminated, 1);
    oldSuccess({ data: compileProjectPreview(request) }); oldError();
    const current = test.workers[1]; current.onmessage({ data: compileProjectPreview({ ...request, revision: 2 }) });
    assert.equal((await next).revision, 2); assert.equal(client.mode(), 'worker');
    const pending = client.compile(snapshot, 3); client.dispose(); assert.equal(await pending, null); assert.equal(current.terminated, 1);
    test.timers[0](); assert.equal(client.mode(), 'worker'); assert.deepEqual(test.cleared, [1, 2, 3]);
  });
  it('shares only identical in-flight bytes, retags results, and validates even cached requests', async () => {
    const test = setup(), client = createProjectPreview({ browser: test.browser, source: 'compiler' });
    const first = client.compile(snapshot, 1), adopted = client.compile({ ...snapshot }, 2), worker = test.workers[0];
    assert.equal(worker.messages.length, 1); assert.equal(worker.terminated, 0);
    worker.onmessage({ data: compileProjectPreview(request) });
    assert.equal((await first).revision, 1); assert.equal((await adopted).revision, 2);
    for (const revision of [0, -1, NaN, 1.5, Number.MAX_SAFE_INTEGER + 1])
      assert.throws(() => client.compile(snapshot, revision), /INVALID_PREVIEW_REQUEST/);
    for (const invalid of [null, undefined, {}, { ...snapshot, dialogueId: null }, { ...snapshot, project: 1 }])
      assert.throws(() => client.compile(invalid, 3), /INVALID_PREVIEW_REQUEST/);
    const missing = client.compile({ ...snapshot, dialogueId: 'absent' }, 3);
    const adoptedMissing = client.compile({ ...snapshot, dialogueId: 'absent' }, 4); client.cancel();
    assert.equal(await missing, null); assert.equal(await adoptedMissing, null);
    const resumed = client.compile(snapshot, 5), alsoResumed = client.compile(snapshot, 6);
    test.workers[1].onmessage({ data: { version: 1, revision: 5, error: 'Closed diagnostic' } });
    assert.equal((await resumed).error, 'Closed diagnostic'); assert.equal((await alsoResumed).revision, 6);
    client.dispose();
  });
  it('uses the identical compiler when Worker, Blob/CSP, construction or posting is unavailable', async () => {
    const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window'), oldSource = Object.getOwnPropertyDescriptor(globalThis, '__NPCC_PREVIEW_WORKER__');
    const test = setup();
    Object.defineProperty(globalThis, 'window', { configurable: true, value: test.browser });
    try {
      Reflect.deleteProperty(globalThis, '__NPCC_PREVIEW_WORKER__');
      const empty = createProjectPreview(); assert.deepEqual(await empty.compile(snapshot, 1), compileProjectPreview(request)); empty.dispose();
      Object.defineProperty(globalThis, '__NPCC_PREVIEW_WORKER__', { configurable: true, value: 'pinned' });
      const owned = createProjectPreview(); const pending = owned.compile(snapshot, 1);
      test.workers[0].onmessage({ data: compileProjectPreview(request) }); assert.deepEqual(await pending, compileProjectPreview(request)); owned.dispose();
    } finally {
      restoreHost('window', oldWindow); restoreHost('__NPCC_PREVIEW_WORKER__', oldSource);
    }
    for (const mode of ['absent', 'blob', 'url', 'construct', 'revoke', 'post'] as const) {
      const test = setup();
      if (mode === 'absent') test.browser.Worker = undefined;
      if (mode === 'blob') test.browser.Blob = class { constructor() { throw new Error('CSP denied Blob'); } };
      if (mode === 'url') test.browser.URL.createObjectURL = () => { throw new Error('URL unavailable'); };
      if (mode === 'construct') test.browser.Worker = class { constructor() { throw new Error('CSP denied Worker'); } };
      if (mode === 'revoke') test.browser.URL.revokeObjectURL = () => { throw new Error('Host denial'); };
      if (mode === 'post') test.browser.Worker.prototype.postMessage = () => { throw new Error('Clone rejected'); };
      const client = createProjectPreview({ browser: test.browser, source: 'compiler' });
      assert.deepEqual(await client.compile(snapshot, 1), compileProjectPreview(request)); assert.equal(client.mode(), 'fallback'); client.dispose();
    }
  });
  it('refuses corrupt responses and uses a checked fallback after transport errors', async () => {
    for (const value of [undefined, { version: 2 }, { version: 1, revision: 99 }, { version: 1, revision: 1, lua: 42 },
      { version: 1, revision: 1, lua: 'code', diagnostics: [], counts: { nodes: -1, hooks: 0 } },
      { version: 1, revision: 1, lua: 'code', diagnostics: [], counts: { nodes: 1, hooks: -1 } }, 'error', 'messageerror']) {
      const test = setup(), client = createProjectPreview({ browser: test.browser, source: 'compiler' });
      const pending = client.compile(snapshot, 1), worker = test.workers[0];
      let prevented = 0;
      const event = { preventDefault: () => { prevented++; } };
      if (value === 'error') worker.onerror(event); else if (value === 'messageerror') worker.onmessageerror(event); else worker.onmessage({ data: value });
      assert.equal(prevented, value === 'error' || value === 'messageerror' ? 1 : 0);
      assert.deepEqual(await pending, compileProjectPreview(request)); assert.equal(worker.terminated, 1); client.dispose();
    }
    const client = createProjectPreview({ browser: {}, source: '' });
    const first = client.compile(snapshot, 1); client.cancel(); assert.equal(await first, null);
    const invalid = await client.compile({ ...snapshot, project: '{invalid' }, 2); assert.match(invalid.error, /PROJECT_INVALID_JSON/); client.dispose();
  });
  it('bounds a silent worker and ignores reentrant completion after explicit cancellation', async () => {
    const test = setup(), client = createProjectPreview({ browser: test.browser, source: 'compiler' });
    const pending = client.compile(snapshot, 1); test.timers[0]();
    assert.deepEqual(await pending, compileProjectPreview(request)); assert.equal(client.mode(), 'fallback');
    assert.deepEqual(test.cleared, [1]); client.dispose();
    const reentrant = setup(), other = createProjectPreview({ browser: reentrant.browser, source: 'compiler' });
    const retired = other.compile(snapshot, 1);
    reentrant.workers[0].onmessage({ get data() { other.cancel(); return compileProjectPreview(request); } });
    assert.equal(await retired, null); other.dispose();
  });
  it('restores both existing and absent test host properties exactly', () => {
    const name = '__npcc_preview_test_host', previous = Object.getOwnPropertyDescriptor(globalThis, name);
    try {
      restoreHost(name, { configurable: true, enumerable: true, value: 'owned' });
      assert.equal(globalThis[name], 'owned'); restoreHost(name, undefined); assert.equal(Object.hasOwn(globalThis, name), false);
    } finally { restoreHost(name, previous); }
  });
});
