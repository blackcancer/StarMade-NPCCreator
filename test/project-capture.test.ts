import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { importProjectWorkspace, captureProjectWorkspace } from '../ui/src/projectWorkspace.js';
import { compileProjectCapture, installProjectCaptureWorker } from '../ui/src/projectCaptureCompile.js';
import { createProjectCapture } from '../ui/src/projectCapture.js';
import { serializeNpcProject, projectSemanticSnapshot } from '../src/project/NpcProject.js';
import { PROJECT_LIMITS } from '../src/project/ProjectSchema.js';
import { WORKSPACE_LIMITS } from '../ui/src/workspaceImport.js';
import { getAvailableLocales, getLocale, withLocale } from '../ui/src/i18n.js';
import { examples } from '../ui/src/examples/index.js';
import { performanceWorkspace } from './performance/corpus.mjs';

registerAllBlocks(Blockly);
const targets = { engine: '0.304.7', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 };
function requestFor(source = examples.welcome_kiosk, locale = 'en') {
  let next = 0; const workspace = JSON.stringify(source);
  const initial = withLocale(locale, () => importProjectWorkspace(Blockly, workspace, 'Capture', targets, () => 'initial-' + ++next));
  return { version: 1, revision: 1, project: serializeNpcProject(initial.project), workspace, name: 'Capture',
    dialogueId: initial.project.semantics.dialogues[0].id, allocationPrefix: 'capture-owned', locale };
}
const request = requestFor();
function restore(name, previous) {
  if (previous) Object.defineProperty(globalThis, name, previous);
  else Reflect.deleteProperty(globalThis, name);
}

describe('Full immutable workspace capture', function () {
  this.timeout(180000);
  it('matches canonical capture for every example in six locales, preserving originals and preferences', () => {
    const hostLocale = getLocale();
    for (const locale of getAvailableLocales()) for (const [name, source] of Object.entries(examples)) {
      const input = requestFor(source, locale), bytes = JSON.stringify(input); let next = 0;
      const result = compileProjectCapture(Blockly, input);
      const expected = withLocale(locale, () => captureProjectWorkspace(Blockly, input.workspace, input.name, targets,
        () => input.allocationPrefix + '-' + ++next, JSON.parse(input.project), input.dialogueId));
      assert.equal(result.project, serializeNpcProject(expected.project), name + ':' + locale);
      assert.equal(result.supported, expected.supported); assert.deepEqual(result.diagnostics, expected.diagnostics);
      const captured = JSON.parse(result.project), initial = JSON.parse(input.project);
      for (const original of initial.preservation.originals) assert.deepEqual(captured.preservation.originals.find(item => item.id === original.id), original);
      assert.equal(JSON.stringify(input), bytes); assert.equal(getLocale(), hostLocale);
    }
  });
  it('captures complete fixed-size balanced graphs without reducing inputs', () => {
    for (const size of [250, 1000, 5000]) {
      const input = requestFor(performanceWorkspace(size)), result = compileProjectCapture(Blockly, input), captured = JSON.parse(result.project);
      assert.equal(result.supported, true); assert.deepEqual(result.diagnostics, []); assert.equal(captured.semantics.nodes.length, size);
      assert.equal(projectSemanticSnapshot(captured), projectSemanticSnapshot(JSON.parse(input.project)));
    }
  });
  it('rejects malformed and unbounded protocols and restores nested event suppression after refusals', () => {
    const changes = [{ version: 2 }, { revision: 0 }, { revision: 1.5 }, { project: {} }, { project: 'x'.repeat(PROJECT_LIMITS.bytes + 1) },
      { workspace: null }, { workspace: 'x'.repeat(WORKSPACE_LIMITS.bytes + 1) }, { name: null }, { name: 'x'.repeat(1025) },
      { dialogueId: 1 }, { dialogueId: 'x'.repeat(129) }, { allocationPrefix: null }, { allocationPrefix: '' },
      { allocationPrefix: 'x'.repeat(101) }, { allocationPrefix: 'bad.prefix' }, { locale: 'unknown' }];
    for (const bad of [null, {}, ...changes.map(change => ({ ...request, ...change }))]) assert.throws(() => compileProjectCapture(Blockly, bad), /INVALID_CAPTURE_REQUEST/);
    assert.throws(() => compileProjectCapture(Blockly, { ...request, project: '{invalid' }), /PROJECT_INVALID_JSON/);
    assert.throws(() => compileProjectCapture(Blockly, { ...request, dialogueId: 'absent' }), /WORKSPACE_UNKNOWN_DIALOGUE/);
    Blockly.Events.disable();
    try {
      const retained = compileProjectCapture(Blockly, { ...request, workspace: '{invalid' });
      assert.equal(retained.supported, false); assert.ok(retained.diagnostics.length > 0);
      assert.ok(JSON.parse(retained.project).preservation.originals.some(item => item.source === '{invalid'));
      const denied = { ...Blockly, Workspace: class { constructor() { throw new Error('SERVICE_Private workspace denied'); } } };
      assert.throws(() => compileProjectCapture(denied, request), /Private workspace denied/);
      assert.equal(Blockly.Events.isEnabled(), false); compileProjectCapture(Blockly, request); assert.equal(Blockly.Events.isEnabled(), false);
    } finally { Blockly.Events.enable(); }
    assert.equal(Blockly.Events.isEnabled(), true);
  });
  it('installs the real entry and emits protocol errors as data', async () => {
    const responses = [], oldMessage = Object.getOwnPropertyDescriptor(globalThis, 'onmessage'), oldPost = Object.getOwnPropertyDescriptor(globalThis, 'postMessage');
    Object.defineProperty(globalThis, 'postMessage', { configurable: true, value: value => responses.push(value) });
    try {
      const importEntry = new Function('url', 'return import(url)'); await importEntry(new URL('../ui/src/projectCaptureWorker.js', import.meta.url).href);
      globalThis.onmessage({ data: request }); assert.deepEqual(responses.pop(), compileProjectCapture(Blockly, request));
    } finally { restore('onmessage', oldMessage); restore('postMessage', oldPost); }
    const host = { onmessage: null, postMessage: value => responses.push(value) }; installProjectCaptureWorker(host, Blockly);
    host.onmessage({}); assert.deepEqual(responses.pop(), { version: 1, revision: undefined, error: 'INVALID_CAPTURE_REQUEST' });
    host.onmessage({ data: { ...request, project: '{invalid' } }); assert.match(responses.pop().error, /PROJECT_INVALID_JSON/);
    const previous = Object.getOwnPropertyDescriptor(globalThis, '__npcc_capture_test');
    try { restore('__npcc_capture_test', { configurable: true, value: 1 }); assert.equal(globalThis.__npcc_capture_test, 1);
      restore('__npcc_capture_test', undefined); assert.equal(Object.hasOwn(globalThis, '__npcc_capture_test'), false);
    } finally { restore('__npcc_capture_test', previous); }
  });
});

describe('Owned capture transport and identical fallback', () => {
  function setup() {
    const workers = [], urls = [], revoked = [], timers = [], cleared = [];
    class Worker {
      terminated = 0; messages = []; onmessage; onerror; onmessageerror;
      constructor(url) { workers.push(this); }
      terminate() { this.terminated++; }
      postMessage(value) { this.messages.push(value); }
    }
    const browser = { Worker, Blob, URL: { createObjectURL: blob => { assert.ok(blob instanceof Blob); const url = 'blob:capture-' + urls.length; urls.push(url); return url; }, revokeObjectURL: url => revoked.push(url) },
      setTimeout: (callback, ms) => { assert.equal(ms, 30000); timers.push(callback); return timers.length; }, clearTimeout: token => cleared.push(token) };
    return { browser, workers, urls, revoked, timers, cleared };
  }
  it('owns immutable bytes, reuses only idle workers and terminates obsolete jobs', async () => {
    const test = setup(), client = createProjectCapture({ Blockly, browser: test.browser, source: 'pinned' }); assert.equal(client.mode(), 'worker');
    const mutable = { ...request }, first = client.capture(mutable, 1), old = test.workers[0]; mutable.workspace = '{mutated';
    assert.ok(Object.isFrozen(old.messages[0])); assert.equal(old.messages[0].workspace, request.workspace);
    old.onmessage({ data: compileProjectCapture(Blockly, request) }); assert.deepEqual(await first, compileProjectCapture(Blockly, request));
    old.onerror(); assert.equal(client.mode(), 'worker');
    const idle = client.capture({ ...request, workspace: request.workspace + '\n' }, 2); assert.equal(test.workers.length, 1);
    const oldSuccess = old.onmessage, oldError = old.onerror, current = client.capture(request, 3);
    assert.equal(await idle, null); assert.equal(old.terminated, 1);
    oldSuccess({ data: compileProjectCapture(Blockly, { ...request, revision: 2 }) }); oldError();
    test.workers[1].onmessage({ data: { version: 1, revision: 3, error: 'Closed refusal' } }); assert.equal((await current).error, 'Closed refusal');
    const late = client.capture(request, 4); client.dispose(); assert.equal(await late, null); test.timers[0]();
    assert.deepEqual(test.urls, test.revoked); assert.deepEqual(test.cleared, [1, 2, 3, 4]);
    assert.throws(() => client.capture(request, 5), /CAPTURE_DISPOSED/); client.dispose();
  });
  it('uses the identical complete capture after unavailable, denied or broken transports', async () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, '__NPCC_CAPTURE_WORKER__');
    try {
      Reflect.deleteProperty(globalThis, '__NPCC_CAPTURE_WORKER__'); const empty = createProjectCapture({ Blockly, browser: {} });
      assert.deepEqual(await empty.capture(request, 1), compileProjectCapture(Blockly, request)); empty.dispose();
      Object.defineProperty(globalThis, '__NPCC_CAPTURE_WORKER__', { configurable: true, value: 'pinned' });
      const test = setup(), defaults = createProjectCapture({ Blockly, browser: test.browser }); const pending = defaults.capture(request, 1);
      test.workers[0].onmessage({ data: compileProjectCapture(Blockly, request) }); assert.deepEqual(await pending, compileProjectCapture(Blockly, request)); defaults.dispose();
    } finally { restore('__NPCC_CAPTURE_WORKER__', previous); }
    for (const mode of ['absent', 'blob', 'url', 'construct', 'revoke', 'post']) {
      const test = setup();
      if (mode === 'absent') test.browser.Worker = undefined;
      if (mode === 'blob') test.browser.Blob = class { constructor() { throw new Error('Denied Blob'); } };
      if (mode === 'url') test.browser.URL.createObjectURL = () => { throw new Error('Denied URL'); };
      if (mode === 'construct') test.browser.Worker = class { constructor() { throw new Error('Denied Worker'); } };
      if (mode === 'revoke') test.browser.URL.revokeObjectURL = () => { throw new Error('Denied revoke'); };
      if (mode === 'post') test.browser.Worker.prototype.postMessage = () => { throw new Error('Denied post'); };
      const client = createProjectCapture({ Blockly, browser: test.browser, source: 'pinned' });
      assert.deepEqual(await client.capture(request, 1), compileProjectCapture(Blockly, request)); assert.equal(client.mode(), 'fallback'); client.dispose();
    }
  });
  it('refuses corrupt replies and errors before falling back; cancelled fallback never executes', async () => {
    for (const bad of [undefined, { version: 2 }, { version: 1, revision: 99 }, { version: 1, revision: 1, project: 1 },
      { version: 1, revision: 1, project: '{}', supported: 1 }, { version: 1, revision: 1, project: '{}', supported: true, diagnostics: null }, 'error', 'messageerror']) {
      const test = setup(), client = createProjectCapture({ Blockly, browser: test.browser, source: 'pinned' }), pending = client.capture(request, 1), worker = test.workers[0];
      let prevented = 0; const event = { preventDefault: () => { prevented++; } };
      if (bad === 'error') worker.onerror(event); else if (bad === 'messageerror') worker.onmessageerror(event); else worker.onmessage({ data: bad });
      assert.equal(prevented, bad === 'error' || bad === 'messageerror' ? 1 : 0); assert.deepEqual(await pending, compileProjectCapture(Blockly, request));
      assert.equal(worker.terminated, 1); client.dispose();
    }
    const client = createProjectCapture({ Blockly, browser: {}, source: '' }), cancelled = client.capture(request, 1);
    client.cancel(); assert.equal(await cancelled, null);
    assert.match((await client.capture({ ...request, project: '{invalid' }, 2)).error, /PROJECT_INVALID_JSON/); client.dispose();
  });
  it('bounds silent workers and ignores reentrant cancelled deliveries', async () => {
    const test = setup(), client = createProjectCapture({ Blockly, browser: test.browser, source: 'pinned' }), pending = client.capture(request, 1);
    test.timers[0](); assert.deepEqual(await pending, compileProjectCapture(Blockly, request)); assert.equal(client.mode(), 'fallback'); client.dispose();
    const other = setup(), reentrant = createProjectCapture({ Blockly, browser: other.browser, source: 'pinned' }), retired = reentrant.capture(request, 1);
    other.workers[0].onmessage({ get data() { reentrant.cancel(); return compileProjectCapture(Blockly, request); } }); assert.equal(await retired, null); reentrant.dispose();
    const validator = createProjectCapture({ Blockly, browser: {} }); assert.throws(() => validator.capture({}, 1), /INVALID_CAPTURE_REQUEST/); validator.dispose();
  });
  it('shares only identical complete in-flight inputs and retags each subscriber without retaining a cache', async () => {
    const test = setup(), client = createProjectCapture({ Blockly, browser: test.browser, source: 'pinned' });
    const first = client.capture(request, 1), next = client.capture({ ...request, allocationPrefix: 'another-owned-prefix' }, 2);
    assert.equal(test.workers[0].messages.length, 1);
    test.workers[0].onmessage({ data: compileProjectCapture(Blockly, request) });
    assert.equal((await first).revision, 1); assert.equal((await next).revision, 2); assert.equal((await next).project, (await first).project);
    const again = client.capture(request, 3), cancelled = client.capture(request, 4); client.cancel();
    assert.equal(await again, null); assert.equal(await cancelled, null);
    const error = client.capture(request, 5), adopted = client.capture(request, 6);
    test.workers[1].onmessage({ data: { version: 1, revision: 5, error: 'Closed refusal' } });
    assert.equal((await error).error, 'Closed refusal'); assert.equal((await adopted).revision, 6); client.dispose();
  });
  it('binds idle callbacks to the worker rather than retaining completed request jobs', async () => {
    const test = setup(), client = createProjectCapture({ Blockly, browser: test.browser, source: 'pinned' });
    let message, error, messageError;
    const unreadable = { get data() { assert.fail('An idle or retired callback must not read a reply'); } };
    assert.throws(() => unreadable.data, /must not read a reply/);
    for (let revision = 1; revision <= 20; revision++) {
      const pending = client.capture(request, revision), worker = test.workers[0];
      assert.equal(test.workers.length, 1);
      if (revision === 1) { message = worker.onmessage; error = worker.onerror; messageError = worker.onmessageerror; }
      assert.equal(worker.onmessage, message); assert.equal(worker.onerror, error); assert.equal(worker.onmessageerror, messageError);
      const data = { version: 1, revision, error: 'Closed refusal' };
      message({ data }); assert.deepEqual(await pending, data);
      message(unreadable);
      let prevented = 0; const event = { preventDefault() { prevented++; } };
      error(event); messageError(event); assert.equal(prevented, 2); assert.equal(client.mode(), 'worker');
      assert.deepEqual(test.cleared, Array.from({ length: revision }, (_, index) => index + 1));
    }
    client.dispose(); message(unreadable);
    error(); messageError(); assert.equal(test.workers[0].terminated, 1);
  });
});
