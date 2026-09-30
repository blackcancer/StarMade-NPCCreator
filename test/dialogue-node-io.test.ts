import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Writable } from 'node:stream';
import { readUtf8Source, writeAtomicNewArtifact, createNodeCliIO, type ArtifactFiles } from '../src/cli/NodeIO.js';
import { DIALOGUE_INPUT_LIMITS, DialogueInputError } from '../src/core/DialogueInput.js';

async function* chunks(...values: (string | Uint8Array)[]) { yield* values; }

function fileDouble() {
  const events: string[] = [];
  const files: ArtifactFiles = {
    temporary: async path => { events.push('temporary:' + path); return '/private/owned'; },
    write: async (path, value) => { events.push('write:' + path + ':' + value); },
    publish: async (source, target) => { events.push('publish:' + source + ':' + target); },
    removeFile: async path => { events.push('unlink:' + path); },
    removeDirectory: async path => { events.push('rmdir:' + path); },
  };
  return { files, events };
}

describe('Node compiler I/O boundaries', () => {
  it('streams UTF-8 across chunk boundaries and enforces byte limits without repair', async () => {
    assert.equal(await readUtf8Source('-', chunks(new Uint8Array([0xc3]), new Uint8Array([0xa9]), ' next')), 'é next');
    assert.equal(await readUtf8Source('-', chunks()), '');
    assert.equal((await readUtf8Source('-', chunks('x'.repeat(DIALOGUE_INPUT_LIMITS.bytes)))).length, DIALOGUE_INPUT_LIMITS.bytes);
    await assert.rejects(readUtf8Source('-', chunks('é'.repeat(DIALOGUE_INPUT_LIMITS.bytes / 2 + 1))),
      error => error instanceof DialogueInputError && error.code === 'INPUT_BYTE_LIMIT');
    for (const data of [new Uint8Array([0xff]), new Uint8Array([0xc3])]) {
      await assert.rejects(readUtf8Source('-', chunks(data)), error => error instanceof DialogueInputError && error.code === 'INVALID_UTF8');
    }
    let closed = false;
    async function* sequence(size: number) {
      try { yield 'x'.repeat(size); yield 'second chunk'; }
      finally { closed = true; }
    }
    await assert.rejects(readUtf8Source('-', sequence(DIALOGUE_INPUT_LIMITS.bytes + 1)), /INPUT_BYTE_LIMIT/);
    assert.equal(closed, true);
    closed = false;
    assert.equal(await readUtf8Source('-', sequence(1)), 'xsecond chunk');
    assert.equal(closed, true);
  });

  it('publishes only completed new files and preserves existing targets, input aliases and symlinks', async () => {
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-cli-files-'));
    try {
      const input = join(scratch, 'input.json');
      writeFileSync(input, 'existing input é');
      assert.equal(await readUtf8Source(input), 'existing input é');
      await assert.rejects(readUtf8Source(join(scratch, 'missing')), /ENOENT/);
      const output = join(scratch, 'new.lua');
      await writeAtomicNewArtifact(output, 'complete Lua');
      assert.equal(readFileSync(output, 'utf8'), 'complete Lua');
      for (const path of [input, output]) await assert.rejects(writeAtomicNewArtifact(path, 'replacement'), /EEXIST/);
      const alias = join(scratch, 'alias');
      symlinkSync(input, alias);
      await assert.rejects(writeAtomicNewArtifact(alias, 'replacement'), /EEXIST/);
      assert.equal(readFileSync(input, 'utf8'), 'existing input é');
      assert.equal(readFileSync(output, 'utf8'), 'complete Lua');
      assert.deepEqual(readdirSync(scratch).sort(), ['alias', 'input.json', 'new.lua']);
      const messages: string[] = [];
      const io = createNodeCliIO(new Writable({ write(data, _encoding, callback) { messages.push(data.toString()); callback(); } }),
        new Writable({ write(data, _encoding, callback) { messages.push(data.toString()); callback(); } }));
      await io.stdout('output'); await io.stderr('diagnostic');
      assert.deepEqual(messages, ['output', 'diagnostic']);
      assert.equal(await io.readSource(input), 'existing input é');
      await io.writeArtifact(join(scratch, 'port.lua'), 'port output');
      assert.equal(readFileSync(join(scratch, 'port.lua'), 'utf8'), 'port output');
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });

  it('never publishes after failed writes and cleans only its allocated directory', async () => {
    const double = fileDouble();
    await writeAtomicNewArtifact('/parent/result.lua', 'complete', double.files);
    assert.deepEqual(double.events, ['temporary:/parent/.npc-compile-', 'write:/private/owned/dialogue-output:complete',
      'publish:/private/owned/dialogue-output:/parent/result.lua', 'unlink:/private/owned/dialogue-output', 'rmdir:/private/owned']);
    for (const phase of ['temporary', 'write', 'publish'] as const) {
      const failure = fileDouble();
      failure.files[phase] = async () => { throw new Error(phase + ' failed'); };
      await assert.rejects(writeAtomicNewArtifact('result.lua', 'data', failure.files), new RegExp(phase + ' failed'));
      assert.equal(failure.events.some(event => event.startsWith('publish:')), false);
      assert.equal(failure.events.some(event => event.startsWith('unlink:')), phase !== 'temporary');
    }
    const absent = fileDouble();
    absent.files.write = async () => { throw new Error('Write failed before creation'); };
    absent.files.removeFile = async () => { throw Object.assign(new Error('Absent'), { code: 'ENOENT' }); };
    await assert.rejects(writeAtomicNewArtifact('result.lua', '', absent.files), /Write failed before creation/);
    assert.ok(absent.events.includes('rmdir:/private/owned'));
    for (const error of [null, 'failed', {}, { code: 'EIO' }]) {
      const failure = fileDouble();
      failure.files.removeFile = async () => { throw error; };
      await assert.rejects(writeAtomicNewArtifact('result.lua', '', failure.files), actual => {
        assert.equal(actual, error); return true;
      });
      assert.equal(failure.events.some(event => event.startsWith('rmdir:')), false);
    }
    const directory = fileDouble();
    directory.files.removeDirectory = async () => { throw new Error('Directory cleanup failed'); };
    await assert.rejects(writeAtomicNewArtifact('result.lua', '', directory.files), /Directory cleanup failed/);
  });

  it('awaits output callbacks and reports EPIPE instead of a successful write', async () => {
    const output: string[] = [];
    const stream = new Writable({ write(data, _encoding, callback) { output.push(data.toString()); callback(); } });
    const io = createNodeCliIO(stream, stream);
    await io.stdout('stdout'); await io.stderr('stderr');
    assert.deepEqual(output, ['stdout', 'stderr']);
    const broken = new Writable({ write(_data, _encoding, callback) { callback(new Error('EPIPE')); } });
    const failure = createNodeCliIO(broken, broken);
    await assert.rejects(failure.stdout('message'), /EPIPE/);
    await assert.rejects(failure.stderr('diagnostic'), /EPIPE|destroyed/);
    await new Promise(resolve => setImmediate(resolve));
  });
});
