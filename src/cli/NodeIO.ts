/** @fileoverview Node-only bounded streams and exclusive atomic publication. */
import { createReadStream } from 'node:fs';
import { mkdtemp, writeFile, link, unlink, rmdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Writable } from 'node:stream';
import { DIALOGUE_INPUT_LIMITS, DialogueInputError } from '../core/DialogueInput.js';
import type { DialogueCliIO } from './DialogueCommand.js';

/** Read at most the declared byte budget; UTF-8 must not be silently repaired. */
export async function readUtf8Source(path: string,
  stdin: AsyncIterable<Uint8Array | string> = process.stdin,
  maximumBytes = DIALOGUE_INPUT_LIMITS.bytes): Promise<string> {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes < 1 || maximumBytes > 32 * 1024 * 1024) throw new DialogueInputError('INVALID_INPUT_BUDGET');
  const stream = path === '-' ? stdin : createReadStream(path);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const decode = (data: Uint8Array | undefined, stream: boolean) => {
    try { return decoder.decode(data, { stream }); }
    catch { throw new DialogueInputError('INVALID_UTF8'); }
  };
  const chunks: string[] = [];
  let bytes = 0;
  for await (const chunk of stream) {
    const data = typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk;
    bytes += data.byteLength;
    if (bytes > maximumBytes) throw new DialogueInputError('INPUT_BYTE_LIMIT');
    chunks.push(decode(data, true));
  }
  chunks.push(decode(undefined, false));
  return chunks.join('');
}

/** Filesystem boundary used to fault-test publication without changing the host. */
export interface ArtifactFiles {
  temporary(prefix: string): Promise<string>;
  write(path: string, data: string): Promise<void>;
  publish(source: string, target: string): Promise<void>;
  removeFile(path: string): Promise<void>;
  removeDirectory(path: string): Promise<void>;
}
const files: ArtifactFiles = {
  temporary: prefix => mkdtemp(prefix),
  write: (path, data) => writeFile(path, data, { flag: 'wx', mode: 0o600 }),
  publish: (source, target) => link(source, target),
  removeFile: path => unlink(path),
  removeDirectory: path => rmdir(path),
};

/**
 * Publish a completed file via an exclusive same-filesystem hard link. Existing
 * paths (including symlinks) are never overwritten. Only a newly allocated
 * private temporary directory and its known file are cleaned up; no recursion.
 */
export async function writeAtomicNewArtifact(path: string, data: string, io: ArtifactFiles = files): Promise<void> {
  const directory = await io.temporary(join(dirname(path), '.npc-compile-'));
  const temporary = join(directory, 'dialogue-output');
  try {
    await io.write(temporary, data);
    await io.publish(temporary, path);
  } finally {
    try { await io.removeFile(temporary); }
    catch (error) {
      if (!(typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT')) throw error;
    }
    await io.removeDirectory(directory);
  }
}

/** Writable callbacks carry failure; the error event must not crash the process. */
function streamWriter(stream: Writable): (text: string) => Promise<void> {
  stream.on('error', () => { /* write callback rejects; do not turn EPIPE into success */ });
  return text => new Promise<void>((resolve, reject) => {
    stream.write(text, error => { if (error) reject(error); else resolve(); });
  });
}

/** Dedicated CLI-process ports, not a browser/core/global generator dependency. */
export function createNodeCliIO(stdout: Writable = process.stdout, stderr: Writable = process.stderr): DialogueCliIO {
  return { readSource: (path, maximumBytes) => readUtf8Source(path, process.stdin, maximumBytes), writeArtifact: (path, data) => writeAtomicNewArtifact(path, data),
    stdout: streamWriter(stdout), stderr: streamWriter(stderr) };
}
