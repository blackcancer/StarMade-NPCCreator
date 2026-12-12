/**
 * @fileoverview Deterministic, data-only native script closure exports.
 * This is neither a project backup nor a deployment/compatibility certificate.
 * Resource bytes, retained originals and editor metadata are never packaged.
 */
import { compileProjectDialogue, loadNpcProject, serializeNpcProject } from './NpcProject.js';
import type { NpcProject, ProjectDiagnostic, ProjectTargets } from './ProjectTypes.js';
import { projectCampaignDependencies, type CampaignDependencyManifest } from '../campaign/CampaignProject.js';
import type { DialogueCompilationOptions } from '../core/DialogueIR.js';

type CompiledProjectDialogue = ReturnType<typeof compileProjectDialogue>;
export interface ProjectPackageScript {
  readonly dialogueRef: string;
  readonly npcRef: string;
  /** Injective ASCII business-ID encoding, independent of labels and platform filenames. */
  readonly path: string;
  readonly lua: string;
  readonly sourceMap: CompiledProjectDialogue['sourceMap'];
  readonly declarationSourceMap: CompiledProjectDialogue['declarationSourceMap'];
}
export interface ProjectNativePackage {
  readonly format: 'npc-native-package';
  readonly version: 1;
  readonly projectRef: string;
  readonly selectedDialogueRef: string;
  readonly locale: string;
  readonly targets: ProjectTargets;
  /** Arbitrary custom Lua is not interpreted to discover hidden dependencies. */
  readonly dependencyInspection: 'declared-only';
  readonly resourcePolicy: 'external-not-included';
  readonly dependencies: CampaignDependencyManifest;
  readonly scripts: readonly ProjectPackageScript[];
}
export interface ProjectPackageCompilation {
  readonly package: ProjectNativePackage | null;
  readonly dependencies: CampaignDependencyManifest | null;
  readonly diagnostics: readonly ProjectDiagnostic[];
}

/** Lowercase base32 remains injective even on case-insensitive filesystems. */
function scriptPath(dialogueRef: string): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
  let bits = 0, value = 0, encoded = '';
  for (const character of dialogueRef) {
    value = (value << 8) | character.charCodeAt(0); bits += 8;
    while (bits >= 5) {
      bits -= 5; encoded += alphabet[(value >>> bits) & 31];
    }
  }
  if (bits) encoded += alphabet[(value << (5 - bits)) & 31];
  return 'scripts/d' + encoded + '.lua';
}

/**
 * Compile all dialogues of every NPC in the selected NPC's transitive closure.
 * All scripts use one detached snapshot and locale. Any required compilation
 * failure, unavailable module or extension event refuses the entire package.
 * No I/O, authored Lua evaluation, resource copying or activation occurs.
 * @param project Closed version-one business document; never mutated.
 * @param dialogueId Explicit business dialogue ID, not a label or filename.
 * @param locale Optional authored-text locale; defaults to the snapshot's locale.
 * @returns Complete scripts or blocking diagnostics, never a partial package.
 * @throws {ProjectError} On malformed/over-budget business input.
 * @example
 * const exported = compileProjectPackage(project, 'dialogue-recruiter', 'en');
 * if (exported.package) JSON.stringify(exported.package);
 */
export function compileProjectPackage(project: NpcProject, dialogueId: string, locale?: string, options: DialogueCompilationOptions = {}): ProjectPackageCompilation {
  const loaded = loadNpcProject(serializeNpcProject(project));
  // Serialization already admits shape/transport; semantic drafts remain data, not scripts.
  const snapshot = loaded.project!;
  if (loaded.diagnostics.length) return { package: null, dependencies: null, diagnostics: loaded.diagnostics };
  const selected = snapshot.semantics.dialogues.find(dialogue => dialogue.id === dialogueId);
  if (!selected) return { package: null, dependencies: null, diagnostics: [
    { severity: 'error', code: 'PROJECT_DIALOGUE_NOT_FOUND', entityId: dialogueId, property: '' },
  ] };
  const dependencies = projectCampaignDependencies(snapshot, selected.npcRef);
  const diagnostics: ProjectDiagnostic[] = [...dependencies.diagnostics];
  for (const module of dependencies.modules) if (module.execution === 'unavailable') diagnostics.push({ severity: 'error', code: 'PROJECT_MODULE_IMPLEMENTATION_UNAVAILABLE',
    entityId: module.moduleRef, property: 'moduleRef' });
  for (const event of dependencies.extensionEvents) diagnostics.push({ severity: 'error', code: 'PROJECT_EXTENSION_EVENT_UNAVAILABLE',
    entityId: event.objectiveRef, property: 'event' });
  const selectedLocale = locale ?? snapshot.semantics.dialogueLocale, scripts: ProjectPackageScript[] = [];
  for (const dialogueRef of dependencies.dialogueRefs) {
    const compiled = compileProjectDialogue(snapshot, dialogueRef, selectedLocale, options);
    diagnostics.push(...compiled.diagnostics);
    if (compiled.lua === null) continue;
    const dialogue = snapshot.semantics.dialogues.find(dialogue => dialogue.id === dialogueRef)!;
    // Project IDs are admitted ASCII (128 bytes maximum); filenames stay below 255 bytes.
    scripts.push({ dialogueRef, npcRef: dialogue.npcRef, path: scriptPath(dialogueRef),
      lua: compiled.lua, sourceMap: compiled.sourceMap, declarationSourceMap: compiled.declarationSourceMap });
  }
  if (diagnostics.length) return { package: null, dependencies, diagnostics };
  return { package: { format: 'npc-native-package', version: 1, projectRef: snapshot.project.id,
    selectedDialogueRef: dialogueId, locale: selectedLocale, targets: snapshot.semantics.targets,
    dependencyInspection: 'declared-only', resourcePolicy: 'external-not-included', dependencies, scripts },
    dependencies, diagnostics };
}
