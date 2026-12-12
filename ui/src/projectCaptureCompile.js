/** Closed, data-only capture protocol. The host still admits every returned project. */
import { loadNpcProject, serializeNpcProject } from '../../src/project/NpcProject.ts';
import { PROJECT_LIMITS } from '../../src/project/ProjectSchema.ts';
import { WORKSPACE_LIMITS } from './workspaceImport.js';
import { captureProjectWorkspace } from './projectWorkspace.js';
import { getAvailableLocales, withLocale } from './i18n.js';
import { compileProjectMigration } from './projectMigration.js';

export function assertProjectCaptureRequest(request) {
  if (!request || request.version !== 1 || !Number.isSafeInteger(request.revision) || request.revision < 1
      || typeof request.project !== 'string' || request.project.length > PROJECT_LIMITS.bytes
      || typeof request.workspace !== 'string' || request.workspace.length > WORKSPACE_LIMITS.bytes
      || typeof request.name !== 'string' || request.name.length > 1024
      || typeof request.dialogueId !== 'string' || request.dialogueId.length > 128
      || typeof request.allocationPrefix !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(request.allocationPrefix)
      || !getAvailableLocales().includes(request.locale)) throw new Error('INVALID_CAPTURE_REQUEST');
}

export function compileProjectCapture(Blockly, request) {
  assertProjectCaptureRequest(request);
  const loaded = loadNpcProject(request.project);
  if (!loaded.project) throw new Error(loaded.diagnostics.map(issue => issue.code).join('\n'));
  if (!loaded.project.semantics.dialogues.some(item => item.id === request.dialogueId)) throw new Error('WORKSPACE_UNKNOWN_DIALOGUE');
  let next = 0;
  // A Worker has no DOM transport. Keep events disabled through disposal, not
  // merely through loading; nesting restores the caller's existing event state.
  Blockly.Events.disable();
  try {
    return withLocale(request.locale, () => {
      const result = captureProjectWorkspace(Blockly, request.workspace, request.name, loaded.project.semantics.targets,
        () => request.allocationPrefix + '-' + ++next, loaded.project, request.dialogueId);
      return { version: 1, revision: request.revision, project: serializeNpcProject(result.project),
        supported: result.supported, diagnostics: result.diagnostics };
    });
  } finally { Blockly.Events.enable(); }
}

export function installProjectCaptureWorker(host, Blockly) {
  host.onmessage = event => {
    try { host.postMessage(event.data?.operation === 'migration'
      ? compileProjectMigration(Blockly, event.data) : compileProjectCapture(Blockly, event.data)); }
    catch (error) { host.postMessage({ version: 1, revision: event.data?.revision, error: String(error.message) }); }
  };
}
