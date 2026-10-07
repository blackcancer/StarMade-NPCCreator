/** @fileoverview Local operator ports; argv commands never use an implicit shell. */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { setTimeout } from 'node:timers/promises';

const checkpoint = stdout => {
  const match = /(?:^|\r?\n)-- cursor: ([^\r\n]+)\r?\n?$/.exec(stdout);
  assert.ok(match, 'journal cursor missing; refuse incomplete evidence');
  return { evidence: stdout.slice(0, match.index), cursor: match[1] };
};

/** Build bounded command/journal ports from an async execFile-compatible function. */
export function createHost(service, execute, timeoutMs) {
  assert.match(service, /^[a-zA-Z0-9_.@-]+$/, 'invalid journal service');
  const command = async (argv, timeout) => execute(argv[0], argv.slice(1), {
    timeout, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8',
  });
  return {
    command,
    now: () => performance.now(),
    sleep: ms => setTimeout(ms),
    cursor: async () => {
      const { stdout } = await command(['journalctl', '-u', service, '-n', '0', '--show-cursor', '--no-pager'], timeoutMs);
      return checkpoint(stdout).cursor;
    },
    read: async cursor => {
      const { stdout } = await command(['journalctl', '-u', service, '--after-cursor', cursor, '--output=cat', '--show-cursor', '--no-pager'], timeoutMs);
      return checkpoint(stdout);
    },
  };
}
