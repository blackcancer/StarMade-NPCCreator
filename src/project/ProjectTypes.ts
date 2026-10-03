/** Durable authoring data. Generated IR/Lua and Blockly layout are not its authority. */
import type { DialoguePersistence } from '../db/DialoguePersistence.js';

export type ProjectJson = null | boolean | number | string | readonly ProjectJson[] | ProjectObject;
export interface ProjectObject { readonly [key: string]: ProjectJson }
export interface ProjectEntity { readonly id: string; readonly name: string }
export interface ProjectTargets {
  readonly engine: string;
  readonly lua: '5.2';
  readonly runtimeAbi: string;
  readonly provider: 'hsqldb-world/v1';
  readonly sqlSchema: number;
}
export interface ProjectNamespace { readonly id: string; readonly projectId: string; readonly moduleId: string }
export interface ProjectNpc extends ProjectEntity { readonly dialogueRefs: readonly string[] }
export interface ProjectDialogue extends ProjectEntity {
  readonly npcRef: string;
  readonly namespaceRef: string | null;
  readonly rootNodeRef: string | null;
  readonly persistence: Omit<DialoguePersistence, 'scope'> | null;
}
export interface ProjectNode {
  readonly id: string;
  readonly dialogueRef: string;
  readonly enabled: boolean;
  readonly kind: 'text' | 'opaque';
  readonly textRef: string | null;
  readonly duration: number;
  readonly choiceRefs: readonly string[];
  readonly reactions: readonly { readonly code: number; readonly nodeRef: string }[];
  /** Closed L07 entry fields; variable occurrences use variableRef, not labels/symbols. */
  readonly entry: ProjectObject;
  readonly opaqueRef: string | null;
}
export interface ProjectChoice {
  readonly id: string;
  readonly ownerNodeRef: string;
  readonly nodeRef: string;
  readonly textRef: string;
  readonly enabled: boolean;
}
export interface ProjectVariable extends ProjectEntity {
  readonly dialogueRef: string;
  /** Immutable compatibility symbol; renaming the display label does not rewrite custom Lua. */
  readonly symbol: string;
  readonly scope: 'module' | 'conversation';
  /** Module literal initializer; conversation read destinations must declare null. */
  readonly initialValue: null | boolean | number | string;
}
export interface ProjectText {
  readonly id: string;
  readonly key: string;
  readonly values: { readonly [locale: string]: string };
  readonly placeholders: readonly { readonly name: string; readonly type: 'text' | 'number' | 'boolean' }[];
}
export interface ProjectQuest extends ProjectEntity {
  readonly profile: string;
  readonly namespaceRef: string | null;
  readonly storageKey: string;
  readonly stages: readonly { readonly id: string; readonly name: string; readonly legacyStep: number | null }[];
  readonly stageRefs: readonly string[];
  readonly definition: ProjectObject;
}
export interface ProjectModule extends ProjectEntity {
  readonly version: string;
  readonly profile: string;
  readonly definition: ProjectObject;
}
export interface ProjectModuleInstance extends ProjectEntity {
  readonly moduleRef: string;
  readonly version: string;
  readonly npcRef: string;
  readonly namespaceRef: string;
  readonly parameters: ProjectObject;
}
export interface ProjectCatalog extends ProjectEntity {
  readonly target: string;
  readonly version: string;
  readonly resourceRef: string;
  readonly provenance: string;
}
export interface ProjectScenario extends ProjectEntity {
  readonly version: 1;
  readonly dialogueRef: string;
  readonly seed: number;
  readonly clock: number;
  readonly actors: ProjectObject;
  readonly steps: readonly ProjectObject[];
  readonly ports: ProjectObject;
  readonly customStubs: ProjectObject;
  readonly expected: readonly ProjectObject[];
}
export interface ProjectResource {
  readonly id: string;
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly private: boolean;
}
/** Retained, non-executable authoring data; enabling it requires a fresh typed migration. */
export interface ProjectDraft {
  readonly id: string;
  readonly dialogueRef: string;
  readonly profile: 'blockly-draft/v1';
  readonly blockId: string;
  readonly definition: ProjectObject;
}
export interface ProjectOriginal {
  readonly id: string;
  readonly kind: 'workspace' | 'lua' | 'project';
  readonly source: string;
}
export interface ProjectOpaque {
  readonly id: string;
  readonly originalRef: string;
  readonly code: string;
  readonly start: number;
  readonly end: number;
  readonly ownerRef: string | null;
}
export interface NpcProject {
  readonly format: 'npc-project';
  readonly schemaVersion: 1;
  readonly project: ProjectEntity;
  readonly semantics: {
    readonly targets: ProjectTargets;
    readonly dialogueLocale: string;
    readonly namespaces: readonly ProjectNamespace[];
    readonly npcs: readonly ProjectNpc[];
    readonly dialogues: readonly ProjectDialogue[];
    readonly nodes: readonly ProjectNode[];
    readonly choices: readonly ProjectChoice[];
    readonly quests: readonly ProjectQuest[];
    readonly variables: readonly ProjectVariable[];
    readonly texts: readonly ProjectText[];
    readonly modules: readonly ProjectModule[];
    readonly moduleInstances: readonly ProjectModuleInstance[];
    readonly catalogs: readonly ProjectCatalog[];
    readonly scenarios: readonly ProjectScenario[];
    readonly resources: readonly ProjectResource[];
    readonly drafts: readonly ProjectDraft[];
  };
  readonly preservation: {
    readonly originals: readonly ProjectOriginal[];
    readonly opaque: readonly ProjectOpaque[];
    readonly migrations: readonly { readonly version: 1; readonly originalRef: string;
      readonly adapter: string; readonly ids: { readonly [key: string]: string } }[];
  };
  readonly presentation: {
    readonly version: 1;
    readonly workspaces: { readonly [dialogueId: string]: ProjectObject };
    readonly bindings: { readonly [businessId: string]: string };
    readonly layout: ProjectObject;
    readonly navigation: ProjectObject;
  };
}
export interface ProjectDiagnostic {
  readonly severity: 'error';
  readonly code: string;
  readonly entityId: string | null;
  readonly property: string;
}
export interface ProjectLoad {
  readonly project: NpcProject | null;
  readonly original: string;
  readonly readOnly: boolean;
  readonly diagnostics: readonly ProjectDiagnostic[];
}
