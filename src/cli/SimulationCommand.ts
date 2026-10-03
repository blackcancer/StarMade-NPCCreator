/** Explicit headless scenario adapter. Imports perform no I/O; reports never claim native qualification. */
import type { DialogueCliIO } from './DialogueCommand.js';
import { loadNpcProject } from '../project/NpcProject.js';
import { PROJECT_LIMITS } from '../project/ProjectSchema.js';
import { createProjectSimulator } from '../simulation/ProjectSimulation.js';
import { SimulationError } from '../simulation/SimulationTypes.js';
import { ProjectError } from '../project/ProjectSchema.js';

export const SIMULATION_CLI_USAGE = '       starmade-npc scenario-test INPUT --scenario ID [--out NEW_REPORT]\n';

/** Exit 0: asserted fake-port scenario passed; 1: invalid/failing/unasserted; 2: usage or host I/O failure. */
export async function runSimulationCli(argv: readonly string[], io: DialogueCliIO): Promise<number> {
  const [command, input] = argv;
  let scenario: string | null = null, output: string | null = null;
  if (command !== 'scenario-test' || !input || input.startsWith('--')) { await io.stderr(SIMULATION_CLI_USAGE); return 2; }
  for (let i = 2; i < argv.length; i++) {
    const flag = argv[i], value = argv[++i];
    if (!value || value.startsWith('--') || flag === '--out' && value === '-') { await io.stderr(SIMULATION_CLI_USAGE); return 2; }
    if (flag === '--scenario' && scenario === null) scenario = value;
    else if (flag === '--out' && output === null) output = value;
    else { await io.stderr(SIMULATION_CLI_USAGE); return 2; }
  }
  if (scenario === null) { await io.stderr(SIMULATION_CLI_USAGE); return 2; }
  try {
    const loaded = loadNpcProject(await io.readSource(input, PROJECT_LIMITS.bytes));
    if (!loaded.project || loaded.diagnostics.length) { await io.stderr(JSON.stringify({ diagnostics: loaded.diagnostics }) + '\n'); return 1; }
    const report = createProjectSimulator(loaded.project, scenario).run();
    const artifact = JSON.stringify(report, null, 2) + '\n';
    if (output === null) await io.stdout(artifact); else await io.writeArtifact(output, artifact);
    return report.verdict === 'passed' ? 0 : 1;
  } catch (error) {
    const invalid = error instanceof SimulationError || error instanceof ProjectError;
    await io.stderr(JSON.stringify({ error: { code: invalid ? error.code : 'SIMULATION_CLI_IO_ERROR',
      message: error instanceof Error ? error.message : 'Simulation operation failed' } }) + '\n');
    return invalid ? 1 : 2;
  }
}
