import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createHost } from './host.mjs';
import { runFile } from './command.mjs';

describe('Local live ports', () => {
  it('returns native evidence and its own atomic final journal cursor', async () => {
    const host = createHost('starmade', async () => ({ stdout: 'native=ok\n-- cursor: next\n' }), 10);
    assert.deepEqual(await host.read('before'), { evidence: 'native=ok', cursor: 'next' });
    const empty = createHost('starmade', async () => ({ stdout: '-- cursor: unchanged\n' }), 10);
    assert.deepEqual(await empty.read('unchanged'), { evidence: '', cursor: 'unchanged' });
  });
  it('rejects missing or non-final journal checkpoints rather than dropping evidence', async () => {
    for (const stdout of ['native=ok', '-- cursor: earlier\nnative=ok', '-- cursor: \n']) {
      await assert.rejects(createHost('starmade', async () => ({ stdout }), 10).read('before'), /cursor missing/);
    }
  });
  it('uses bounded argv commands and a strict fresh journal cursor', async () => {
    const calls = [];
    const execute = async (...args) => { calls.push(args); return { stdout: calls.length === 1 ? '-- cursor: s=123\n' : 'native result\n-- cursor: s=124\n' }; };
    const host = createHost('starmade.service', execute, 30);
    assert.equal(await host.cursor(), 's=123');
    assert.deepEqual(await host.read('s=123'), { evidence: 'native result', cursor: 's=124' });
    await host.command(['echo', 'a; not shell'], 5);
    assert.deepEqual(calls[2], ['echo', ['a; not shell'], { timeout: 5, maxBuffer: 4194304, encoding: 'utf8' }]);
    assert.deepEqual(calls[1][1], ['-u', 'starmade.service', '--after-cursor', 's=123', '--output=cat', '--show-cursor', '--no-pager']);
    const before = host.now(); await host.sleep(1); assert.ok(host.now() >= before);
  });
  it('rejects missing cursor and unsafe service names', async () => {
    assert.throws(() => createHost('bad service', async () => {}, 10));
    await assert.rejects(createHost('starmade', async () => ({ stdout: '' }), 10).cursor(), /cursor missing/);
  });
});

describe('Live command entry point', () => {
  const recipe = { service: 'starmade', timeoutMs: 10, pollMs: 1, prepare: [], cleanup: [], steps: [
    { id: 'proof', commands: [['act']], allOf: ['native=ok'], noneOf: ['ERROR'] },
  ] };
  function fixture(output) {
    const writes = [], commands = [];
    return { writes, commands, io: {
      readFile: async (path, encoding) => { assert.equal(path, 'recipe'); assert.equal(encoding, 'utf8'); return JSON.stringify(recipe); },
      writeFile: async (...args) => { writes.push(args); },
      execute: async (file, args) => { commands.push(file); return { stdout: args.includes('--after-cursor') ? output + '\n-- cursor: accepted' : '-- cursor: fresh' }; },
    } };
  }
  it('requires opt-in before reading or executing anything', async () => {
    await assert.rejects(runFile([], {}), /usage/);
    await assert.rejects(runFile(['--yes', 'recipe', 'report'], {}), /opt-in/);
  });
  for (const [output, status] of [['native=ok', 0], ['ERROR', 1]]) {
    it(`writes private exclusive evidence and returns status ${status}`, async () => {
      const { io, writes, commands } = fixture(output);
      assert.equal(await runFile(['--allow-live-mutations', 'recipe', 'report'], io), status);
      assert.equal(writes[0][0], 'report');
      assert.deepEqual(writes[0][2], { flag: 'wx', mode: 0o600 });
      assert.equal(JSON.parse(writes[0][1]).status, 'RUNNING');
      assert.equal(JSON.parse(writes[1][1]).passed, status === 0);
      assert.deepEqual(writes[1][2], { flag: 'w', mode: 0o600 });
      assert.equal(commands[0], 'journalctl');
    });
  }
  it('does not execute a recipe if journal preflight fails', async () => {
    const { io, writes } = fixture('');
    io.execute = async () => { throw new Error('journal unavailable'); };
    await assert.rejects(runFile(['--allow-live-mutations', 'recipe', 'report'], io), /journal unavailable/);
    assert.deepEqual(writes, []);
  });
  it('propagates report-write failure instead of declaring success', async () => {
    const { io, commands } = fixture('native=ok');
    io.writeFile = async () => { throw new Error('report exists'); };
    await assert.rejects(runFile(['--allow-live-mutations', 'recipe', 'report'], io), /report exists/);
    assert.deepEqual(commands, ['journalctl']);
  });
});
