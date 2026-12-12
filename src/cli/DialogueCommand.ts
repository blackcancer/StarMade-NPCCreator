/** @fileoverview Explicit I/O boundary around data-only compiler commands. */
import { compileDialogue, DIALOGUE_SQL_READ_BATCH_OPTIONS, type DialogueDiagnostic } from '../core/DialogueIR.js';
import { decodeDialogueInput, DIALOGUE_INPUT_LIMITS, DialogueInputError } from '../core/DialogueInput.js';
import { runProjectCli, PROJECT_CLI_USAGE } from './ProjectCommand.js';
import { runSimulationCli, SIMULATION_CLI_USAGE } from './SimulationCommand.js';

/** Host adapters own streams/files; neither compiler nor decoder performs I/O. */
export interface DialogueCliIO {
  readSource(path: string, maximumBytes?: number): Promise<string>;
  /** Publish one complete artifact to a NEW path; never overwrite existing data. */
  writeArtifact(path: string, data: string): Promise<void>;
  stdout(data: string): Promise<void>;
  stderr(data: string): Promise<void>;
}

export const DIALOGUE_CLI_USAGE = 'Usage: starmade-npc validate INPUT\n'
  + '       starmade-npc compile INPUT [--batch-sql-reads] [--json] [--out NEW_OUTPUT]\n'
  + PROJECT_CLI_USAGE
  + SIMULATION_CLI_USAGE
  + 'INPUT may be - for stdin. Compilation IR or versioned business projects; no source execution.\n';

interface Options { command: 'validate' | 'compile'; input: string; json: boolean; batchSqlReads: boolean; output: string | null }

/** Reject ambiguous flags and positional values before reading anything. */
function options(argv: readonly string[]): Options | null {
  const [command, input] = argv;
  if ((command !== 'validate' && command !== 'compile') || !input || input.startsWith('--')) return null;
  let json = false, batchSqlReads = false, output: string | null = null;
  for (let i = 2; i < argv.length; i++) {
    if (command === 'compile' && argv[i] === '--json' && !json) json = true;
    else if (command === 'compile' && argv[i] === '--batch-sql-reads' && !batchSqlReads) batchSqlReads = true;
    else if (command === 'compile' && argv[i] === '--out' && output === null) {
      const path = argv[++i];
      if (!path || path === '-' || path.startsWith('--')) return null;
      output = path;
    } else return null;
  }
  return { command, input, json, batchSqlReads, output };
}

/**
 * Run a compiler command through caller-owned I/O ports.
 * Exit 0: accepted; 1: invalid input/IR; 2: usage or I/O failure. Compilation
 * errors never become Lua comments and never create output artifacts.
 */
export async function runDialogueCli(argv: readonly string[], io: DialogueCliIO,
  compiler: typeof compileDialogue = compileDialogue): Promise<number> {
  if (argv.length === 1 && ['--help', '-h', 'help'].includes(argv[0])) {
    await io.stdout(DIALOGUE_CLI_USAGE); return 0;
  }
  if (argv[0]?.startsWith('project-')) return runProjectCli(argv, io);
  if (argv[0] === 'scenario-test') return runSimulationCli(argv, io);
  const parsed = options(argv);
  if (!parsed) { await io.stderr(DIALOGUE_CLI_USAGE); return 2; }
  const emitDiagnostics = (diagnostics: readonly DialogueDiagnostic[]) => io.stderr(JSON.stringify({ diagnostics }, null, 2) + '\n');
  let compiling = false;
  try {
    const source = await io.readSource(parsed.input);
    if (new TextEncoder().encode(source).byteLength > DIALOGUE_INPUT_LIMITS.bytes) {
      await emitDiagnostics([{ severity: 'error', code: 'INPUT_BYTE_LIMIT', nodeId: null, property: '' }]); return 1;
    }
    let data: unknown;
    try { data = JSON.parse(source); }
    catch { await emitDiagnostics([{ severity: 'error', code: 'INVALID_JSON', nodeId: null, property: '' }]); return 1; }
    const decoded = decodeDialogueInput(data);
    if (decoded.ir === null) { await emitDiagnostics(decoded.diagnostics); return 1; }
    if (parsed.command === 'validate') { await io.stdout('{"diagnostics":[]}\n'); return 0; }
    compiling = true;
    const compiled = compiler(decoded.ir, {}, parsed.batchSqlReads ? DIALOGUE_SQL_READ_BATCH_OPTIONS : {});
    compiling = false;
    if (compiled.lua === null) { await emitDiagnostics(compiled.diagnostics); return 1; }
    const artifact = parsed.json ? JSON.stringify(compiled, null, 2) : compiled.lua;
    if (parsed.output === null) await io.stdout(artifact + '\n');
    else await io.writeArtifact(parsed.output, artifact + '\n');
    return 0;
  } catch (error) {
    if (error instanceof DialogueInputError) {
      await emitDiagnostics([{ severity: 'error', code: error.code, nodeId: null, property: '' }]); return 1;
    }
    const message = error instanceof Error ? error.message : 'Command operation failed';
    await io.stderr(JSON.stringify({ error: { code: compiling ? 'CLI_COMPILER_ERROR' : 'CLI_IO_ERROR', message } }) + '\n');
    return 2;
  }
}
