import assert from 'node:assert/strict';
import { runDialogueCli, DIALOGUE_CLI_USAGE, type DialogueCliIO } from '../src/cli/DialogueCommand.js';
import { compileDialogue, type DialogueIR } from '../src/core/DialogueIR.js';
import { DIALOGUE_INPUT_LIMITS, DialogueInputError } from '../src/core/DialogueInput.js';

export const cliInput = (): DialogueIR => ({ version: 1, name: 'cli', root: 'action', nodes: [
  { id: 'action', kind: 'text', text: 'Gravity', duration: 0, choices: [], action: { kind: 'gravity', active: true },
    reactions: [0, 1, -1].map(code => ({ code, target: 'done' })) },
  { id: 'done', kind: 'text', text: 'Done', duration: 0, choices: [] },
] });

export function memoryIO(source = JSON.stringify(cliInput())) {
  const out: string[] = [], err: string[] = [], reads: string[] = [], artifacts = new Map<string, string>();
  const io: DialogueCliIO = {
    readSource: async path => { reads.push(path); return source; },
    writeArtifact: async (path, text) => { assert.equal(artifacts.has(path), false); artifacts.set(path, text); },
    stdout: async text => { out.push(text); }, stderr: async text => { err.push(text); },
  };
  return { io, out, err, reads, artifacts };
}

describe('Shared compiler CLI protocol', () => {
  it('rejects ambiguous invocation before reads, evaluation or publication', async () => {
    const cases = [[], ['compile'], ['invented', 'input'], ['compile', '--json'], ['compile', ''],
      ['compile', 'input', 'other'], ['compile', 'input', '--json', '--json'],
      ['validate', 'input', '--json'], ['validate', 'input', '--out', 'output'],
      ['compile', 'input', '--out'], ['compile', 'input', '--out', ''],
      ['compile', 'input', '--out', '-'], ['compile', 'input', '--out', '--json'],
      ['compile', 'input', '--out', 'a', '--out', 'b'], ['--help', 'extra']];
    for (const argv of cases) {
      const memory = memoryIO();
      assert.equal(await runDialogueCli(argv, memory.io), 2);
      assert.deepEqual(memory.err, [DIALOGUE_CLI_USAGE]);
      assert.deepEqual(memory.reads, []);
      assert.deepEqual(memory.out, []);
      assert.equal(memory.artifacts.size, 0);
    }
    for (const command of ['--help', '-h', 'help']) {
      const memory = memoryIO();
      assert.equal(await runDialogueCli([command], memory.io), 0);
      assert.deepEqual(memory.out, [DIALOGUE_CLI_USAGE]);
      assert.deepEqual(memory.reads, []);
    }
  });

  it('validates read-only and compiles through the real canonical API deterministically', async () => {
    const validation = memoryIO();
    assert.equal(await runDialogueCli(['validate', '-'], validation.io), 0);
    assert.deepEqual(validation.out, ['{"diagnostics":[]}\n']);
    assert.deepEqual(validation.reads, ['-']);
    assert.equal(validation.artifacts.size, 0);
    const expected = compileDialogue(cliInput());
    for (const argv of [
      ['compile', 'input'], ['compile', 'input', '--json'], ['compile', 'input', '--out', 'new.lua'],
      ['compile', 'input', '--json', '--out', 'new.json'], ['compile', 'input', '--out', 'new.json', '--json'],
    ]) {
      const memory = memoryIO();
      assert.equal(await runDialogueCli(argv, memory.io), 0);
      const artifact = argv.includes('--json') ? JSON.stringify(expected, null, 2) : expected.lua;
      if (argv.includes('--out')) {
        assert.deepEqual([...memory.artifacts.values()], [artifact + '\n']);
        assert.deepEqual(memory.out, []);
      } else assert.deepEqual(memory.out, [artifact + '\n']);
      assert.deepEqual(memory.err, []);
    }
  });

  it('reports syntax, shape and semantic errors without exposing source or creating Lua', async () => {
    const cases: [string, string][] = [
      ['private source, not JSON', 'INVALID_JSON'], ['null', 'EXPECTED_OBJECT'],
      [JSON.stringify({ ...cliInput(), root: 'missing' }), 'UNKNOWN_ROOT'],
      [' '.repeat(DIALOGUE_INPUT_LIMITS.bytes + 1), 'INPUT_BYTE_LIMIT'],
      ['é'.repeat(DIALOGUE_INPUT_LIMITS.bytes / 2 + 1), 'INPUT_BYTE_LIMIT'],
    ];
    for (const [source, code] of cases) {
      const memory = memoryIO(source);
      assert.equal(await runDialogueCli(['compile', 'input', '--out', 'new.lua'], memory.io), 1);
      assert.ok(memory.err.join('').includes(code));
      assert.ok(!memory.err.join('').includes('private source'));
      assert.deepEqual(memory.out, []);
      assert.equal(memory.artifacts.size, 0);
    }
  });

  it('never publishes a compiler refusal, including JSON mode, and distinguishes compiler faults', async () => {
    for (const argv of [['compile', 'input'], ['compile', 'input', '--json', '--out', 'new.json']]) {
      const memory = memoryIO();
      assert.equal(await runDialogueCli(argv, memory.io, () => ({ lua: null, sourceMap: [], declarationSourceMap: [], diagnostics: [
        { severity: 'error', code: 'UNAVAILABLE_CAPABILITY', nodeId: 'action', property: 'action' },
      ] })), 1);
      assert.ok(memory.err.join('').includes('UNAVAILABLE_CAPABILITY'));
      assert.deepEqual(memory.out, []);
      assert.equal(memory.artifacts.size, 0);
    }
    const failure = memoryIO();
    assert.equal(await runDialogueCli(['compile', 'input'], failure.io, () => { throw new Error('Compiler failed'); }), 2);
    assert.ok(failure.err.join('').includes('CLI_COMPILER_ERROR'));
  });

  it('preserves failed I/O status and explicit malformed transport data', async () => {
    for (const error of [new Error('Read failed'), 'Read failed', new DialogueInputError('INVALID_UTF8')]) {
      const memory = memoryIO();
      memory.io.readSource = async () => { throw error; };
      assert.equal(await runDialogueCli(['compile', 'input'], memory.io), error instanceof DialogueInputError ? 1 : 2);
      assert.ok(memory.err.join('').includes(error instanceof DialogueInputError ? 'INVALID_UTF8' : 'CLI_IO_ERROR'));
      assert.equal(memory.artifacts.size, 0);
    }
    for (const output of [false, true]) {
      const memory = memoryIO();
      if (output) memory.io.writeArtifact = async () => { throw new Error('Publish failed'); };
      else memory.io.stdout = async () => { throw new Error('Output failed'); };
      assert.equal(await runDialogueCli(output ? ['compile', 'input', '--out', 'new.lua'] : ['compile', 'input'], memory.io), 2);
      assert.ok(memory.err.join('').includes('CLI_IO_ERROR'));
    }
    const broken = memoryIO();
    broken.io.stderr = async () => { throw new Error('Diagnostics unavailable'); };
    await assert.rejects(runDialogueCli(['compile', 'input'], { ...broken.io,
      readSource: async () => { throw new Error('Read failed'); } }), /Diagnostics unavailable/);
  });
});
