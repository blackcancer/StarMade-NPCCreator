/** Project CLI uses the same business loader/projection as the browser, with explicit selection. */
import { deploymentPlan, deploymentSnapshot, packageText } from './DeploymentPlan.js';
import type { DialogueCliIO } from './DialogueCommand.js';
import { compileProjectDialogue, loadNpcProject, projectDialogueIR } from '../project/NpcProject.js';
import { PROJECT_LIMITS } from '../project/ProjectSchema.js';
import { compileProjectPackage } from '../project/ProjectPackage.js';
import { DIALOGUE_SQL_READ_BATCH_OPTIONS } from '../core/DialogueIR.js';

export const PROJECT_CLI_USAGE = '       starmade-npc project-validate INPUT\n'
  + '       starmade-npc project-compile INPUT --dialogue ID [--locale LOCALE] [--batch-sql-reads] [--json] [--out NEW_OUTPUT]\n'
  + '       starmade-npc project-plan INPUT --dialogue ID [--previous PROJECT] [--locale LOCALE] [--batch-sql-reads] [--out NEW_REPORT]\n'
  + '       starmade-npc project-pack INPUT --dialogue ID [--locale LOCALE] [--batch-sql-reads] [--out NEW_OUTPUT]\n';

/**
 * Validate, compile, package or compare complete project closures offline.
 * @param argv Command and arguments, without the executable name.
 * @param io Bounded reads, exclusive publication and diagnostic output.
 * @returns Zero on success, one on project rejection, two on usage or I/O errors.
 */
export async function runProjectCli(argv: readonly string[], io: DialogueCliIO): Promise<number> {
  const [command, input] = argv;
  if (!['project-validate', 'project-compile', 'project-pack', 'project-plan'].includes(command) || !input || input.startsWith('--')) {
    await io.stderr(PROJECT_CLI_USAGE); return 2;
  }
  let previous: string | null = null;
  let dialogue: string | null = null, locale: string | undefined, output: string | null = null, json = false, batchSqlReads = false;
  for (let i = 2; i < argv.length; i++) {
    const flag = argv[i];
    if (command !== 'project-validate' && flag === '--batch-sql-reads' && !batchSqlReads) { batchSqlReads = true; continue; }
    if (command === 'project-compile' && flag === '--json' && !json) { json = true; continue; }
    if (command === 'project-validate' || !['--dialogue', '--locale', '--out', '--previous'].includes(flag)) { await io.stderr(PROJECT_CLI_USAGE); return 2; }
    const value = argv[++i];
    if (!value || value.startsWith('--') || flag === '--out' && value === '-') { await io.stderr(PROJECT_CLI_USAGE); return 2; }
    if (flag === '--dialogue' && dialogue === null) dialogue = value;
    else if (flag === '--locale' && locale === undefined) locale = value;
    else if (flag === '--out' && output === null) output = value;
    else if (flag === '--previous' && command === 'project-plan' && previous === null && !(input === '-' && value === '-')) previous = value;
    else { await io.stderr(PROJECT_CLI_USAGE); return 2; }
  }
  if (command !== 'project-validate' && dialogue === null) { await io.stderr(PROJECT_CLI_USAGE); return 2; }
  try {
    const loaded = loadNpcProject(await io.readSource(input, PROJECT_LIMITS.bytes));
    if (!loaded.project || loaded.diagnostics.length) {
      await io.stderr(JSON.stringify({ diagnostics: loaded.diagnostics }) + '\n'); return 1;
    }
    if (command === 'project-validate') {
      const diagnostics = loaded.project.semantics.dialogues.flatMap(dialogue => projectDialogueIR(loaded.project!, dialogue.id).diagnostics);
      if (diagnostics.length) { await io.stderr(JSON.stringify({ diagnostics }) + '\n'); return 1; }
      await io.stdout('{"diagnostics":[]}\n'); return 0;
    }
    const options = batchSqlReads ? DIALOGUE_SQL_READ_BATCH_OPTIONS : {};
    if (command === 'project-pack' || command === 'project-plan') {
      const compiled = compileProjectPackage(loaded.project, dialogue!, locale, options);
      if (!compiled.package) { await io.stderr(JSON.stringify({ diagnostics: compiled.diagnostics }) + '\n'); return 1; }
      let artifact: string;
      if (command === 'project-plan') {
        const current = await deploymentSnapshot(loaded.project, compiled.package, batchSqlReads);
        let baseline = null;
        if (previous !== null) {
          const prior = loadNpcProject(await io.readSource(previous, PROJECT_LIMITS.bytes));
          if (!prior.project || prior.diagnostics.length) { await io.stderr(JSON.stringify({ diagnostics: prior.diagnostics }) + '\n'); return 1; }
          if (prior.project.project.id !== current.projectRef) {
            await io.stderr('{"error":{"code":"PROJECT_DEPLOYMENT_ID_MISMATCH"}}\n'); return 1;
          }
          const old = compileProjectPackage(prior.project, dialogue!, locale, options);
          if (!old.package) { await io.stderr(JSON.stringify({ diagnostics: old.diagnostics }) + '\n'); return 1; }
          baseline = await deploymentSnapshot(prior.project, old.package, batchSqlReads);
        }
        artifact = JSON.stringify(deploymentPlan(current, baseline), null, 2) + '\n';
      } else artifact = packageText(compiled.package);
      if (output === null) await io.stdout(artifact); else await io.writeArtifact(output, artifact);
      return 0;
    }
    const compiled = compileProjectDialogue(loaded.project, dialogue!, locale, options);
    if (compiled.lua === null) { await io.stderr(JSON.stringify({ diagnostics: compiled.diagnostics }) + '\n'); return 1; }
    const artifact = (json ? JSON.stringify(compiled, null, 2) : compiled.lua) + '\n';
    if (output === null) await io.stdout(artifact); else await io.writeArtifact(output, artifact);
    return 0;
  } catch (error) {
    await io.stderr(JSON.stringify({ error: { code: 'PROJECT_CLI_IO_ERROR', message: error instanceof Error ? error.message : 'Project operation failed' } }) + '\n'); return 2;
  }
}
