/** Project chrome labels are separate from authored dialogue/export locale. */
import { getLocale } from './i18n.js';
import { projectTranslations } from './projectTranslations.js';

export const projectEnglish = Object.freeze({
  projects: 'Projects', dialogue: 'Dialogue', saved: 'Locally saved projects',
  forkPreserve: 'Duplicate and share progression', forkRemap: 'Duplicate with other progression IDs',
  forkPreserveWarning: 'Duplicate this project and SHARE its existing HSQLDB progression? The current project will be checkpointed. No world data is copied or changed.',
  forkRemapWarning: 'Duplicate this project with other HSQLDB project IDs? The current project will be checkpointed. Existing progression is not copied or erased; unused world namespaces are not guaranteed. Unsupported source cannot be remapped.',
  openSaved: 'Open selected saved project', refresh: 'Refresh saved projects',
  export: 'Export project backup', original: 'Export retained original', checkpoint: 'Save checkpoint',
  exportPackage: 'Export native script package', dependencies: 'Last package attempt: declared dependency manifest',
  packageNotice: 'Compiled scripts, not a deployment receipt. Resource bytes are not included; custom Lua dependencies are not inspected.',
  undo: 'Undo project change', redo: 'Redo project change', history: 'Version history',
  restore: 'Restore selected checkpoint', inspect: 'Business project JSON', apply: 'Apply edited project JSON',
  exportLocale: 'Dialogue export locale', compatibility: 'Compile retained legacy workspace',
  compatibilityWarning: 'Legacy compilation from retained business source; not typed IR or simulation admission.',
  readOnly: 'This dialogue cannot be represented safely in Blockly. Its business data and original source remain available.',
  preserved: 'Input retained without replacement. Export the original before repairing or converting it.',
  replace: 'Replace the current project? A complete checkpoint will be kept before replacement.',
  manualBackup: 'Persistent storage is unavailable. Confirm that you will keep the downloaded project backup before replacing this draft.',
  jsonBackup: 'Unapplied JSON is not part of the saved project. Download this draft before replacing the view?',
  manualSaved: 'Manual backup confirmed; browser-local persistence is still unavailable.',
  saving: 'Saving project locally…', stored: 'Project saved locally', unsaved: 'Project changed; save pending',
  failure: 'Action refused; current project retained', noSaved: 'No saved projects',
  selectDialogue: 'Select a dialogue before opening this project', choose: 'Choose…',
  fileLimit: 'Input exceeds the project import budget', invalidUtf8: 'Invalid UTF-8; original file retained for export',
  unavailable: 'Browser storage unavailable; manual project export remains available',
  legacyRecovery: 'Legacy recovery', newProject: 'New empty project',
  empty: 'No dialogue selected. Add a greeting or open a project.',
});

export function projectMessage(key) {
  if (!Object.hasOwn(projectEnglish, key)) throw new Error('PROJECT_UNKNOWN_MESSAGE');
  return projectTranslations[getLocale()]?.[key] ?? projectEnglish[key];
}
