#!/usr/bin/env node
/** @fileoverview Opt-in executable adapter; importing the library runs no CLI. */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runDialogueCli, type DialogueCliIO } from './DialogueCommand.js';
import { createNodeCliIO } from './NodeIO.js';

/** Recognize npm bin symlinks without auto-running on normal module imports. */
export function isExecutableEntry(argument: string | undefined, filename: string): boolean {
  if (argument === undefined) return false;
  try { return realpathSync(argument) === filename; }
  catch { return false; }
}

/** Even a broken diagnostic channel cannot make a command appear successful. */
export async function runMain(argv: readonly string[], io: DialogueCliIO = createNodeCliIO()): Promise<number> {
  try { return await runDialogueCli(argv, io); }
  catch { return 2; }
}

if (isExecutableEntry(process.argv[1], fileURLToPath(import.meta.url))) {
  void runMain(process.argv.slice(2)).then(code => { process.exitCode = code; });
}
