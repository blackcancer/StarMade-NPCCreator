/** Project CLI uses the same business loader/projection as the browser, with explicit selection. */
import type { DialogueCliIO } from './DialogueCommand.js';
import { compileProjectDialogue, loadNpcProject, projectDialogueIR } from '../project/NpcProject.js';
import { PROJECT_LIMITS } from '../project/ProjectSchema.js';
import { compileProjectPackage } from '../project/ProjectPackage.js';

export const PROJECT_CLI_USAGE = '       starmade-npc project-validate INPUT\n'
  + '       starmade-npc project-compile INPUT --dialogue ID [--locale LOCALE] [--json] [--out NEW_OUTPUT]\n'
  + '       starmade-npc project-pack INPUT --dialogue ID [--locale LOCALE] [--out NEW_OUTPUT]\n';

export async function runProjectCli(argv: readonly string[], io: DialogueCliIO): Promise<number> {
  const [command, input] = argv;
  if (!['project-validate', 'project-compile', 'project-pack'].includes(command) || !input || input.startsWith('--')) {
    await io.stderr(PROJECT_CLI_USAGE); return 2;
  }
  let dialogue: string | null = null, locale: string | undefined, output: string | null = null, json = false;
  for (let i = 2; i < argv.length; i++) {
    const flag = argv[i];
    if (command === 'project-compile' && flag === '--json' && !json) { json = true; continue; }
    if (command === 'project-validate' || !['--dialogue', '--locale', '--out'].includes(flag)) { await io.stderr(PROJECT_CLI_USAGE); return 2; }
    const value = argv[++i];
    if (!value || value.startsWith('--') || flag === '--out' && value === '-') { await io.stderr(PROJECT_CLI_USAGE); return 2; }
    if (flag === '--dialogue' && dialogue === null) dialogue = value;
    else if (flag === '--locale' && locale === undefined) locale = value;
    else if (flag === '--out' && output === null) output = value;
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
    if (command === 'project-pack') {
      const compiled = compileProjectPackage(loaded.project, dialogue!, locale);
      if (!compiled.package) { await io.stderr(JSON.stringify({ diagnostics: compiled.diagnostics }) + '\n'); return 1; }
      const artifact = JSON.stringify(compiled.package, null, 2) + '\n';
      if (output === null) await io.stdout(artifact); else await io.writeArtifact(output, artifact);
      return 0;
    }
    const compiled = compileProjectDialogue(loaded.project, dialogue!, locale);
    if (compiled.lua === null) { await io.stderr(JSON.stringify({ diagnostics: compiled.diagnostics }) + '\n'); return 1; }
    const artifact = (json ? JSON.stringify(compiled, null, 2) : compiled.lua) + '\n';
    if (output === null) await io.stdout(artifact); else await io.writeArtifact(output, artifact);
    return 0;
  } catch (error) {
    await io.stderr(JSON.stringify({ error: { code: 'PROJECT_CLI_IO_ERROR', message: error instanceof Error ? error.message : 'Project operation failed' } }) + '\n'); return 2;
  }
}
