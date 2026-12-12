/** @fileoverview Offline review of freshly compiled closures. No project-provided paths are opened. */
import { projectDialogueIR } from '../project/NpcProject.js';
import { projectDigest } from '../project/ProjectBundle.js';
import type { NpcProject } from '../project/ProjectTypes.js';
import type { ProjectNativePackage } from '../project/ProjectPackage.js';
import { decodeDialoguePersistence } from '../db/DialoguePersistence.js';

const utf8 = new TextEncoder();
const sha256 = (text: string) => projectDigest(utf8.encode(text));
const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

/** Match project-pack and the browser download, including the final newline. */
export function packageText(pack: ProjectNativePackage): string {
  return JSON.stringify(pack, null, 2) + '\n';
}

/** Only accepts the admitted project and its own complete compiler result. */
export async function deploymentSnapshot(project: NpcProject, pack: ProjectNativePackage, batch: boolean) {
  const serialized = utf8.encode(packageText(pack));
  const model = project.semantics;
  const dialogues = new Map(model.dialogues.map(row => [row.id, row]));
  const namespaces = new Map(model.namespaces.map(row => [row.id, row]));
  const modules = new Map(model.modules.map(row => [row.id, row]));
  const instances = new Map(model.moduleInstances.map(row => [row.id, row]));
  const resources = new Map(model.resources.map(row => [row.id, row]));
  const actors = new Set(pack.dependencies.npcRefs);
  const scripts = [];
  for (const script of pack.scripts) {
    const { dialogueRef, npcRef, path, lua, sourceMap, declarationSourceMap } = script;
    const dialogue = dialogues.get(dialogueRef)!;
    let storage = null;
    if (dialogue.persistence) {
      const { projectId, moduleId } = namespaces.get(dialogue.namespaceRef!)!;
      const declaration = decodeDialoguePersistence({ ...dialogue.persistence, scope: { projectId, moduleId } }).persistence!;
      // Use resolved business entries, including service parameters and legacy
      // quest storage keys. Preserve journal payloads and variable initializers.
      // Keep localized labels, node text, layout and opaque Lua out of this digest.
      const ir = projectDialogueIR(project, dialogueRef, pack.locale).ir!;
      const entries = ir.nodes.map(({ id, objectiveQuestId, action, bindings, condition, wait, display, runtimeRead }) =>
        [id, objectiveQuestId, action, bindings, condition, wait, display?.read, runtimeRead]);
      const contractsSha256 = await sha256(JSON.stringify([ir.variables, entries]));
      storage = { projectId, moduleId, declarationSha256: await sha256(JSON.stringify(declaration)), contractsSha256 };
    }
    const bytes = utf8.encode(lua);
    scripts.push({ dialogueRef, npcRef, path, bytes: bytes.byteLength, luaSha256: await projectDigest(bytes),
      sourceMapSha256: await sha256(JSON.stringify([sourceMap, declarationSourceMap])), storage });
  }
  const campaigns = [];
  for (const { questRef, descriptor } of pack.dependencies.campaigns) {
    campaigns.push({ questRef, sha256: await sha256(descriptor) });
  }
  const services = [];
  for (const instanceRef of [...instances.keys()].sort().filter(id => actors.has(instances.get(id)!.npcRef))) {
    const { moduleRef, version, npcRef, namespaceRef, parameters } = instances.get(instanceRef)!;
    const { projectId, moduleId } = namespaces.get(namespaceRef)!;
    services.push({ instanceRef, moduleRef, version, npcRef, namespaceRef, projectId, moduleId,
      sha256: await sha256(JSON.stringify([modules.get(moduleRef)!.definition, parameters])) });
  }
  const externalResources = pack.dependencies.resourceRefs.map(resourceRef => {
    const { bytes, sha256, private: restricted } = resources.get(resourceRef)!;
    return { resourceRef, bytes, sha256, private: restricted };
  });
  return { projectRef: pack.projectRef, projectSchema: project.schemaVersion, selectedDialogueRef: pack.selectedDialogueRef,
    locale: pack.locale, sqlReads: batch ? 'batch/v1' : 'scalar/v1', targets: pack.targets,
    packageSha256: await projectDigest(serialized), packageBytes: serialized.byteLength, scripts, campaigns, services,
    externalResources };
}

type Snapshot = Awaited<ReturnType<typeof deploymentSnapshot>>;

/** State review is conservative. Hidden custom Lua effects always need human inspection. */
export function deploymentPlan(current: Snapshot, previous: Snapshot | null) {
  const before = new Map(previous?.scripts.map(script => [script.dialogueRef, script]));
  const after = new Map(current.scripts.map(script => [script.dialogueRef, script]));
  const added: string[] = [], changed: string[] = [], unchanged: string[] = [];
  const removed = [...before.keys()].filter(id => !after.has(id));
  for (const [id, script] of after) {
    if (!before.has(id)) added.push(id);
    else if (same(before.get(id), script)) unchanged.push(id);
    else changed.push(id);
  }
  const requirements: string[] = [];
  const storage = (snapshot: Snapshot) => snapshot.scripts.filter(row => row.storage).map(row => [row.dialogueRef, row.storage]);
  if (previous) {
    if (previous.targets.engine !== current.targets.engine) requirements.push('REQUALIFY_ENGINE');
    if (previous.targets.runtimeAbi !== current.targets.runtimeAbi) requirements.push('REQUALIFY_RUNTIME');
    if (previous.targets.sqlSchema !== current.targets.sqlSchema) requirements.push('REVIEW_SQL_SCHEMA');
    if (!same(storage(previous), storage(current))) requirements.push('REVIEW_PERSISTENCE');
    if (!same(previous.campaigns, current.campaigns)) requirements.push('REVIEW_CAMPAIGNS');
    if (!same(previous.services, current.services)) requirements.push('REVIEW_SERVICES');
    if (!same(previous.externalResources, current.externalResources)) requirements.push('REVIEW_EXTERNAL_RESOURCES');
    if (added.length || removed.length || changed.length) requirements.push('REVIEW_SCRIPT_EFFECTS');
  } else requirements.push('CHECK_EXISTING_WORLD');
  return { format: 'npc-deployment-plan', version: 1, inspection: 'declared-only', comparison: 'recompiled-projects',
    previous, current, changes: { added, changed, removed, unchanged }, requirements };
}
