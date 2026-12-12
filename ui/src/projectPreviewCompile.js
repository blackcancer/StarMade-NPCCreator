/** Pure preview protocol: data-only projects, no Blockly/DOM/Java/game execution. */
import { loadNpcProject, compileProjectDialogue, projectDialogueIR } from '../../src/project/NpcProject.ts';
import { DIALOGUE_SQL_READ_BATCH_OPTIONS } from '../../src/core/DialogueIR.ts';

export function assertProjectPreviewRequest(request) {
  if (!request || request.version !== 1 || !Number.isSafeInteger(request.revision) || request.revision < 1
      || typeof request.project !== 'string' || typeof request.dialogueId !== 'string') throw new Error('INVALID_PREVIEW_REQUEST');
}

export function compileProjectPreview(request) {
  assertProjectPreviewRequest(request);
  const loaded = loadNpcProject(request.project);
  if (!loaded.project) throw new Error(loaded.diagnostics.map(issue => issue.code).join('\n'));
  const compiled = compileProjectDialogue(loaded.project, request.dialogueId, undefined, DIALOGUE_SQL_READ_BATCH_OPTIONS);
  const ir = projectDialogueIR(loaded.project, request.dialogueId).ir;
  return { version: 1, revision: request.revision, lua: compiled.lua, diagnostics: compiled.diagnostics,
    counts: { nodes: ir?.nodes.length ?? 0,
      hooks: ir?.nodes.filter(node => node.action || node.condition || node.customEffect || node.display || node.runtimeRead).length ?? 0 } };
}

/** Install one transport handler; malformed input never becomes executable code. */
export function installProjectPreviewWorker(host) {
  host.onmessage = event => {
    try { host.postMessage(compileProjectPreview(event.data)); }
    catch (error) { host.postMessage({ version: 1, revision: event.data?.revision, error: String(error.message) }); }
  };
}
