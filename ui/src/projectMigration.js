/** Complete initial migration, with a closed data-only Worker/fallback protocol. */
import { importProjectWorkspace } from './projectWorkspace.js';
import { serializeNpcProject } from '../../src/project/NpcProject.ts';
import { decodeProjectJson } from '../../src/project/ProjectSchema.ts';
import { WORKSPACE_LIMITS } from './workspaceImport.js';
import { getAvailableLocales, withLocale } from './i18n.js';

export function assertProjectMigrationRequest(request) {
  if (!request || request.operation !== 'migration' || request.version !== 1
      || !Number.isSafeInteger(request.revision) || request.revision < 1
      || typeof request.workspace !== 'string' || request.workspace.length > WORKSPACE_LIMITS.bytes
      || typeof request.name !== 'string' || request.name.length > 1024
      || typeof request.targets !== 'string' || request.targets.length > 4096
      || typeof request.allocationPrefix !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(request.allocationPrefix)
      || !getAvailableLocales().includes(request.locale) || !getAvailableLocales().includes(request.exportLocale))
    throw new Error('INVALID_MIGRATION_REQUEST');
}

export function compileProjectMigration(Blockly, request) {
  assertProjectMigrationRequest(request);
  const targets = decodeProjectJson(request.targets, 4096);
  let next = 0;
  // A Worker has no DOM event transport, including during staging disposal.
  Blockly.Events.disable();
  try {
    return withLocale(request.locale, () => {
      const result = importProjectWorkspace(Blockly, request.workspace, request.name, targets,
        () => request.allocationPrefix + '-' + ++next);
      const locale = request.exportLocale;
      const project = locale === 'en' ? result.project : { ...result.project,
        semantics: { ...result.project.semantics, dialogueLocale: locale,
          texts: result.project.semantics.texts.map(text => ({ ...text, values: { [locale]: text.values.en } })) } };
      return { version: 1, revision: request.revision, project: serializeNpcProject(project),
        supported: result.supported, diagnostics: result.diagnostics };
    });
  } finally { Blockly.Events.enable(); }
}
