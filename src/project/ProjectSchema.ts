/** One executable schema drives decoding and its distributable JSON-schema description. */
import type { ProjectDiagnostic, ProjectJson, ProjectObject } from './ProjectTypes.js';

export const PROJECT_LIMITS = Object.freeze({ bytes: 32 * 1024 * 1024, objects: 200000, depth: 512,
  entities: 10000, resourceBytes: 8 * 1024 * 1024, resourcesBytes: 24 * 1024 * 1024 });
export class ProjectError extends Error {
  constructor(readonly code: string, readonly property = '') { super(code + (property ? ': ' + property : '')); }
}

/** Reject unsafe JSON before serialization; codecs supply their own bounded envelope budget. */
export function assertProjectJson(value: unknown, byteLimit = PROJECT_LIMITS.bytes): asserts value is ProjectJson {
  const pending: { value: unknown; depth: number }[] = [{ value, depth: 0 }], seen = new Set<object>();
  while (pending.length) {
    const item = pending.pop()!, current = item.value;
    if (current === null || typeof current === 'string' || typeof current === 'boolean') continue;
    if (typeof current === 'number' && Number.isFinite(current)) continue;
    if (typeof current !== 'object') throw new ProjectError('PROJECT_NOT_JSON');
    if (seen.has(current)) throw new ProjectError('PROJECT_REPEATED_OBJECT');
    seen.add(current);
    if (seen.size > PROJECT_LIMITS.objects || item.depth > PROJECT_LIMITS.depth) throw new ProjectError('PROJECT_STRUCTURE_LIMIT');
    if (!Array.isArray(current) && ![Object.prototype, null].includes(Object.getPrototypeOf(current))) throw new ProjectError('PROJECT_NOT_JSON');
    const descriptors = Object.getOwnPropertyDescriptors(current);
    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (Array.isArray(current) && key === 'length') continue;
      if (!Object.hasOwn(descriptor, 'value') || !descriptor.enumerable
          || ['__proto__', 'constructor', 'prototype'].includes(key)) throw new ProjectError('PROJECT_UNSAFE_PROPERTY', key);
      if (Array.isArray(current) && !/^(0|[1-9][0-9]*)$/.test(key)) throw new ProjectError('PROJECT_NOT_JSON', key);
      pending.push({ value: descriptor.value, depth: item.depth + 1 });
    }
    if (Array.isArray(current) && Object.keys(current).length !== current.length) throw new ProjectError('PROJECT_SPARSE_ARRAY');
    if (Object.getOwnPropertySymbols(current).length) throw new ProjectError('PROJECT_NOT_JSON');
  }
  if (new TextEncoder().encode(JSON.stringify(value)).length > byteLimit) throw new ProjectError('PROJECT_BYTE_LIMIT');
}

interface Shape { readonly type?: string; readonly const?: ProjectJson; readonly enum?: readonly ProjectJson[];
  readonly properties?: Readonly<Record<string, Shape>>; readonly required?: readonly string[];
  readonly additionalProperties?: boolean | Shape; readonly items?: Shape; readonly maxItems?: number;
  readonly maxLength?: number; readonly minLength?: number; readonly pattern?: string; readonly minimum?: number }
const string = { type: 'string', maxLength: 2097152 } as const;
const label = { type: 'string', maxLength: 1024 } as const;
const id = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$' } as const;
const nullableId = { type: 'nullable-id' } as const;
const jsonObject = { type: 'object' } as const;
const bool = { type: 'boolean' } as const;
const integer = { type: 'integer', minimum: 0 } as const;
const list = (items: Shape): Shape => ({ type: 'array', items, maxItems: PROJECT_LIMITS.entities });
const map = (items: Shape): Shape => ({ type: 'object', additionalProperties: items });
const object = (properties: Readonly<Record<string, Shape>>): Shape => ({ type: 'object', properties,
  required: Object.keys(properties), additionalProperties: false });
const named = { id, name: label };
const namespace = { type: 'string', pattern: '^[a-z0-9][a-z0-9_]{0,47}$' } as const;

/** Public description uses standard JSON Schema nullable types, no custom validation keywords. */
const description = object({
  format: { const: 'npc-project' }, schemaVersion: { const: 1 }, project: object(named),
  semantics: object({
    targets: object({ engine: label, lua: { const: '5.2' }, runtimeAbi: label,
      provider: { const: 'hsqldb-world/v1' }, sqlSchema: integer }),
    dialogueLocale: { type: 'string', minLength: 1, maxLength: 64 },
    namespaces: list(object({ id, projectId: namespace, moduleId: namespace })),
    npcs: list(object({ ...named, dialogueRefs: list(id) })),
    dialogues: list(object({ ...named, npcRef: id, namespaceRef: nullableId, rootNodeRef: nullableId,
      persistence: { type: 'nullable-object' } })),
    nodes: list(object({ id, dialogueRef: id, enabled: bool, kind: { enum: ['text', 'opaque'] },
      textRef: nullableId, duration: integer, choiceRefs: list(id),
      reactions: list(object({ code: { type: 'integer' }, nodeRef: id })), entry: jsonObject, opaqueRef: nullableId })),
    choices: list(object({ id, ownerNodeRef: id, nodeRef: id, textRef: id, enabled: bool })),
    quests: list(object({ ...named, profile: label, namespaceRef: nullableId, storageKey: label,
      stages: list(object({ id, name: label, legacyStep: { type: 'nullable-integer', minimum: 0 } })),
      stageRefs: list(id), definition: jsonObject })),
    variables: list(object({ ...named, dialogueRef: id, symbol: { ...label, minLength: 1 },
      scope: { enum: ['module', 'conversation'] }, initialValue: { type: 'scalar' } })),
    texts: list(object({ id, key: { ...label, minLength: 1 }, values: map(string),
      placeholders: list(object({ name: label, type: { enum: ['text', 'number', 'boolean'] } })) })),
    modules: list(object({ ...named, version: label, profile: label, definition: jsonObject })),
    moduleInstances: list(object({ ...named, moduleRef: id, version: label, npcRef: id,
      namespaceRef: id, parameters: jsonObject })),
    catalogs: list(object({ ...named, target: label, version: label, resourceRef: id, provenance: label })),
    scenarios: list(object({ ...named, version: { const: 1 }, dialogueRef: id, seed: integer,
      clock: integer, actors: jsonObject, steps: list(jsonObject), ports: jsonObject,
      customStubs: jsonObject, expected: list(jsonObject) })),
    resources: list(object({ id, path: label, bytes: integer,
      sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' }, private: bool })),
    drafts: list(object({ id, dialogueRef: id, profile: { const: 'blockly-draft/v1' },
      blockId: { ...label, minLength: 1 }, definition: jsonObject })),
  }),
  preservation: object({
    originals: list(object({ id, kind: { enum: ['workspace', 'lua', 'project'] }, source: string })),
    opaque: list(object({ id, originalRef: id, code: label, start: integer, end: integer, ownerRef: nullableId })),
    migrations: list(object({ version: { const: 1 }, originalRef: id, adapter: label, ids: map(id) })),
  }),
  presentation: object({ version: { const: 1 }, workspaces: map(jsonObject), bindings: map(string), layout: jsonObject, navigation: jsonObject }),
});

export function projectSchema(): ProjectObject {
  const normalize = (shape: Shape): ProjectObject => {
    const result: Record<string, ProjectJson> = {};
    for (const [key, value] of Object.entries(shape)) {
      if (key === 'type') result.type = value === 'nullable-id' ? ['string', 'null']
        : value === 'nullable-integer' ? ['integer', 'null']
        : value === 'nullable-object' ? ['object', 'null'] : value === 'scalar' ? ['string', 'number', 'boolean', 'null'] : value;
      else if (key === 'properties') result.properties = Object.fromEntries(Object.entries(shape.properties!).map(([name, child]) => [name, normalize(child)]));
      else if (key === 'items' || key === 'additionalProperties' && typeof value === 'object') result[key] = normalize(value);
      // The public description is caller-owned; its required/enum arrays must
      // never expose references to the executable validator's internal schema.
      else result[key] = structuredClone(value);
    }
    if (shape.type === 'nullable-id') result.pattern = id.pattern;
    return result;
  };
  return { $schema: 'https://json-schema.org/draft/2020-12/schema', $id: 'urn:starmade-npccreator:project:v1', ...normalize(description) };
}

export function projectShapeDiagnostics(value: ProjectJson): ProjectDiagnostic[] {
  const diagnostics: ProjectDiagnostic[] = [];
  const visit = (value: ProjectJson, shape: Shape, property: string) => {
    const report = (code: string, path = property) => diagnostics.push({ severity: 'error', code, entityId: null, property: path });
    if ('const' in shape && value !== shape.const) report('PROJECT_CONSTANT');
    if (shape.enum && !shape.enum.includes(value)) report('PROJECT_ENUM');
    const type = shape.type;
    if (!type) return;
    if ((type === 'nullable-id' || type === 'nullable-object' || type === 'nullable-integer') && value === null) return;
    if (type === 'scalar') { if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) report('PROJECT_SCALAR'); return; }
    if (type === 'object' || type === 'nullable-object') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) { report('PROJECT_OBJECT'); return; }
      for (const key of shape.required ?? []) if (!Object.hasOwn(value, key)) report('PROJECT_REQUIRED', property + '.' + key);
      for (const [key, child] of Object.entries(value)) {
        const subshape = shape.properties?.[key] ?? (typeof shape.additionalProperties === 'object' ? shape.additionalProperties : null);
        if (subshape) visit(child, subshape, property ? property + '.' + key : key);
        else if (shape.additionalProperties === false) report('PROJECT_UNKNOWN_PROPERTY', property ? property + '.' + key : key);
      }
    } else if (type === 'array') {
      if (!Array.isArray(value)) { report('PROJECT_ARRAY'); return; }
      if (value.length > shape.maxItems!) report('PROJECT_COLLECTION_LIMIT');
      value.forEach((child, i) => visit(child, shape.items!, property + '.' + i));
    } else if (type === 'string' || type === 'nullable-id') {
      if (typeof value !== 'string') { report('PROJECT_STRING'); return; }
      if (shape.minLength !== undefined && value.length < shape.minLength
          || shape.maxLength !== undefined && value.length > shape.maxLength
          || !new RegExp(shape.pattern ?? (type === 'nullable-id' ? id.pattern : '[\\s\\S]*')).test(value)) report('PROJECT_STRING_CONSTRAINT');
    } else if (type === 'integer' || type === 'nullable-integer') {
      if (!Number.isSafeInteger(value) || shape.minimum !== undefined && (value as number) < shape.minimum) report('PROJECT_INTEGER');
    } else if (typeof value !== type) report('PROJECT_TYPE');
  };
  visit(value, description, '');
  return diagnostics;
}
