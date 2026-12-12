/** One executable schema drives decoding and its distributable JSON-schema description. */
import type { ProjectDiagnostic, ProjectJson, ProjectObject } from './ProjectTypes.js';
import { finishProjectWork, paceProjectWork, PROJECT_PACED_BYTES } from './ProjectWork.js';
import { createJsonByteRead } from './ProjectJsonRead.js';

export const PROJECT_LIMITS = Object.freeze({ bytes: 32 * 1024 * 1024, objects: 200000, depth: 512,
  entities: 10000, texts: 20000, resourceBytes: 8 * 1024 * 1024, resourcesBytes: 24 * 1024 * 1024 });
export class ProjectError extends Error {
  constructor(readonly code: string, readonly property = '') { super(code + (property ? ': ' + property : '')); }
}
const nativeJsonParse = JSON.parse;
// A replaced invocation helper must not fabricate caller-owned data while the
// selected parser is still native. Actual custom parsers keep the full generic
// descriptor check and pre-yield detachment below, with their original receiver.
const invokeProvider = Reflect.apply;
const nativeOwnDescriptors = Object.getOwnPropertyDescriptors;
const nativeKeys = Object.keys, ownNames = Object.getOwnPropertyNames, ownDescriptor = Object.getOwnPropertyDescriptor;

/** Exact UTF-8 budget decision, without allocating bytes when bounds or ASCII suffice. */
export function exceedsProjectByteBudget(text: string, byteLimit: number): boolean {
  // Each UTF-16 code unit contributes at least one and at most three UTF-8
  // bytes. A surrogate pair is four bytes for two units; a lone surrogate is
  // replaced by three. Only the ambiguous interval needs actual encoding.
  // Non-string JS callers retain TextEncoder's original coercion behavior.
  if (typeof text === 'string') {
    if (text.length > byteLimit) return true;
    if (text.length * 3 <= byteLimit) return false;
    // Pure ASCII is exactly one byte per code unit, including control bytes.
    // Check the complete run; the lower bound already proved ASCII fits.
    // This lookahead explicitly requires actual EOF. Unflagged ECMAScript
    // `$` also requires input end; neither accepts a final non-ASCII separator.
    // Measured equivalent matchers did not improve full-input cost.
    if (/^[\x00-\x7f]*(?![\s\S])/.test(text)) return false;
  }
  return new TextEncoder().encode(text).length > byteLimit;
}

/** Reject unsafe JSON before serialization; codecs supply their own bounded envelope budget. */
export function assertProjectJson(value: unknown, byteLimit = PROJECT_LIMITS.bytes): asserts value is ProjectJson {
  // Parallel LIFO stacks retain the complete traversal/error order without
  // allocating a wrapper object for every scalar and descendant.
  const values: unknown[] = [value], depths = [0], seen = new Set<object>();
  while (values.length) {
    const current = values.pop(), depth = depths.pop()!;
    if (current === null || typeof current === 'string' || typeof current === 'boolean') continue;
    if (typeof current === 'number' && Number.isFinite(current)) continue;
    if (typeof current !== 'object') throw new ProjectError('PROJECT_NOT_JSON');
    if (seen.has(current)) throw new ProjectError('PROJECT_REPEATED_OBJECT');
    seen.add(current);
    if (seen.size > PROJECT_LIMITS.objects || depth > PROJECT_LIMITS.depth) throw new ProjectError('PROJECT_STRUCTURE_LIMIT');
    const array = Array.isArray(current);
    if (!array && ![Object.prototype, null].includes(Object.getPrototypeOf(current))) throw new ProjectError('PROJECT_NOT_JSON');
    // Inspect every string key including non-enumerable properties. Reading
    // individual descriptors avoids building a second large keyed object for
    // bindings and migration maps. Preserve custom host descriptor providers.
    const inspect = Object.getOwnPropertyDescriptors;
    const descriptors = inspect === nativeOwnDescriptors && Object.keys === nativeKeys
      ? null : invokeProvider(inspect, Object, [current]);
    const keys = descriptors ? Object.keys(descriptors) : ownNames(current);
    for (const key of keys) {
      const descriptor = descriptors ? descriptors[key] : ownDescriptor(current, key);
      if (array && key === 'length') continue;
      if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable
          || ['__proto__', 'constructor', 'prototype'].includes(key)) throw new ProjectError('PROJECT_UNSAFE_PROPERTY', key);
      if (array && !/^(0|[1-9][0-9]*)$/.test(key)) throw new ProjectError('PROJECT_NOT_JSON', key);
      values.push(descriptor.value); depths.push(depth + 1);
    }
    // The key list includes every own property, even non-enumerable
    // entries already refused above. An array has exactly one extra descriptor
    // for length; no second traversal of the authored object is necessary.
    if (array && keys.length !== current.length + 1) throw new ProjectError('PROJECT_SPARSE_ARRAY');
    if (Object.getOwnPropertySymbols(current).length) throw new ProjectError('PROJECT_NOT_JSON');
  }
  if (exceedsProjectByteBudget(JSON.stringify(value), byteLimit)) throw new ProjectError('PROJECT_BYTE_LIMIT');
}

/**
 * Decode text, never a caller-supplied "already parsed/valid" object or flag.
 * The enclosing codec still checks its original transport bytes. Canonical
 * bytes, finite numbers, object/depth limits and dangerous keys are checked here.
 */
export function decodeProjectJson(source: string, byteLimit = PROJECT_LIMITS.bytes): ProjectJson {
  const parse = JSON.parse;
  let value: unknown;
  try { value = invokeProvider(parse, JSON, [source]); } catch { throw new ProjectError('PROJECT_INVALID_JSON'); }
  if (parse === nativeJsonParse && Object.getOwnPropertyDescriptors === nativeOwnDescriptors) assertNativeDecodedJson(value, byteLimit);
  else assertProjectJson(value, byteLimit);
  return value;
}

/** Only the local native parse invocation above can produce this walk's input. */
function assertNativeDecodedJson(value: unknown, byteLimit: number): asserts value is ProjectJson {
  finishProjectWork(nativeDecodedWork(value, byteLimit));
}

/** Private parser-owned values only; no caller receipt can enter this walk. */
function* nativeDecodedWork(value: unknown, byteLimit: number): Generator<void, void> {
  const values: unknown[] = [value], depths = [0];
  let objects = 0; const byteRead = createJsonByteRead();
  while (values.length) {
    yield;
    const current = values.pop(), depth = depths.pop()!;
    if (current === null || typeof current === 'string' || typeof current === 'boolean') { byteRead.scalar(current); continue; }
    if (typeof current === 'number') {
      // JSON.parse("1e400") is Infinity, despite being syntactically valid JSON.
      if (!Number.isFinite(current)) throw new ProjectError('PROJECT_NOT_JSON');
      byteRead.scalar(current);
      continue;
    }
    if (++objects > PROJECT_LIMITS.objects || depth > PROJECT_LIMITS.depth) throw new ProjectError('PROJECT_STRUCTURE_LIMIT');
    // Genuine native JSON trees have no aliases, symbols, accessors, sparse
    // arrays or non-enumerable authored fields. A replaced parser never reaches
    // this path. Keep the original traversal/error order for its actual keys.
    const keys = Object.keys(current as object);
    for (const key of keys) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new ProjectError('PROJECT_UNSAFE_PROPERTY', key);
      values.push((current as Record<string, unknown>)[key]); depths.push(depth + 1);
    }
    byteRead.container(Array.isArray(current), keys);
  }
  // Compact encoding can grow relative to source (exponents/lone surrogates).
  // The original transport check alone is not a canonical-byte proof.
  const bytes = byteRead.finish();
  if (bytes === null || typeof byteLimit !== 'number'
    ? exceedsProjectByteBudget(JSON.stringify(value), byteLimit) : bytes > byteLimit) throw new ProjectError('PROJECT_BYTE_LIMIT');
}

/** Own every parsed object before an await; replaced parsers keep full descriptor safety. */
export async function decodeProjectJsonAsync(source: string, yieldTask: () => Promise<void>): Promise<ProjectJson> {
  const parse = JSON.parse;
  let value: unknown;
  try { value = invokeProvider(parse, JSON, [source]); } catch { throw new ProjectError('PROJECT_INVALID_JSON'); }
  if (parse === nativeJsonParse && Object.getOwnPropertyDescriptors === nativeOwnDescriptors) {
    // The native parse already owns every descendant. Separate its complete
    // synchronous parse from the safety walk, never yielding a host-owned DTO.
    if (typeof source === 'string' && source.length > PROJECT_PACED_BYTES) await yieldTask();
    await paceProjectWork(nativeDecodedWork(value, PROJECT_LIMITS.bytes), yieldTask);
  } else {
    assertProjectJson(value);
    // Host parser results can alias caller data. Detach before the first yield;
    // the generic check above rejects accessors without evaluating them.
    value = structuredClone(value);
  }
  return value as ProjectJson;
}

interface Shape { readonly type?: string; readonly const?: ProjectJson; readonly enum?: readonly ProjectJson[];
  readonly properties?: Readonly<Record<string, Shape>>; readonly required?: readonly string[];
  readonly additionalProperties?: boolean | Shape; readonly items?: Shape; readonly maxItems?: number;
  readonly maxLength?: number; readonly minLength?: number; readonly pattern?: string; readonly minimum?: number }
// Only executable, module-private shapes own these stateless patterns. This is
// not an admission cache: every value and every diagnostic is checked afresh.
// Public schema descriptions are detached and cannot modify these owners.
const patterns = new WeakMap<Shape, RegExp>();
const string = { type: 'string', maxLength: 2097152 } as const;
const label = { type: 'string', maxLength: 1024 } as const;
const id = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$' } as const;
const nullableId = { type: 'nullable-id' } as const;
const jsonObject = { type: 'object' } as const;
const bool = { type: 'boolean' } as const;
const integer = { type: 'integer', minimum: 0 } as const;
const list = (items: Shape, maxItems: number = PROJECT_LIMITS.entities): Shape => ({ type: 'array', items, maxItems });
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
    // Nodes and choices each own an independently editable localized text. The
    // text capacity is their combined capacity, not a deduplication of labels.
    // Byte, object, depth and every other collection limit remain unchanged.
    texts: list(object({ id, key: { ...label, minLength: 1 }, values: map(string),
      placeholders: list(object({ name: label, type: { enum: ['text', 'number', 'boolean'] } })) }), PROJECT_LIMITS.texts),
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
  return finishProjectWork(projectShapeWork(value));
}

/** The caller must own the complete parsed tree throughout paced inspection. */
export function projectShapeDiagnosticsAsync(value: ProjectJson, yieldTask: () => Promise<void>): Promise<ProjectDiagnostic[]> {
  return paceProjectWork(projectShapeWork(value), yieldTask);
}

function* projectShapeWork(value: ProjectJson): Generator<void, ProjectDiagnostic[]> {
  const diagnostics: ProjectDiagnostic[] = [];
  const values: ProjectJson[] = [value], shapes: (Shape | null)[] = [description], properties = [''];
  const report = (code: string, property: string) => diagnostics.push({ severity: 'error', code, entityId: null, property });
  while (values.length) {
    yield;
    const value = values.pop()!, shape = shapes.pop()!, property = properties.pop()!;
    if (shape === null) { report('PROJECT_UNKNOWN_PROPERTY', property); continue; }
    if ('const' in shape && value !== shape.const) report('PROJECT_CONSTANT', property);
    if (shape.enum && !shape.enum.includes(value)) report('PROJECT_ENUM', property);
    const type = shape.type;
    if (!type) continue;
    if ((type === 'nullable-id' || type === 'nullable-object' || type === 'nullable-integer') && value === null) continue;
    if (type === 'scalar') { if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) report('PROJECT_SCALAR', property); continue; }
    if (type === 'object' || type === 'nullable-object') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) { report('PROJECT_OBJECT', property); continue; }
      for (const key of shape.required ?? []) if (!Object.hasOwn(value, key)) report('PROJECT_REQUIRED', property + '.' + key);
      for (const [key, child] of Object.entries(value).reverse()) {
        const subshape = shape.properties?.[key] ?? (typeof shape.additionalProperties === 'object' ? shape.additionalProperties : null);
        if (subshape || shape.additionalProperties === false) {
          values.push(child); shapes.push(subshape); properties.push(property ? property + '.' + key : key);
        }
      }
    } else if (type === 'array') {
      if (!Array.isArray(value)) { report('PROJECT_ARRAY', property); continue; }
      if (value.length > shape.maxItems!) report('PROJECT_COLLECTION_LIMIT', property);
      for (let i = value.length - 1; i >= 0; i--) {
        values.push(value[i]); shapes.push(shape.items!); properties.push(property + '.' + i);
      }
    } else if (type === 'string' || type === 'nullable-id') {
      if (typeof value !== 'string') { report('PROJECT_STRING', property); continue; }
      let pattern = patterns.get(shape);
      if (!pattern) {
        pattern = new RegExp(shape.pattern ?? (type === 'nullable-id' ? id.pattern : '[\\s\\S]*'));
        patterns.set(shape, pattern);
      }
      if (shape.minLength !== undefined && value.length < shape.minLength
          || shape.maxLength !== undefined && value.length > shape.maxLength
          || !pattern.test(value)) report('PROJECT_STRING_CONSTRAINT', property);
    } else if (type === 'integer' || type === 'nullable-integer') {
      if (!Number.isSafeInteger(value) || shape.minimum !== undefined && (value as number) < shape.minimum) report('PROJECT_INTEGER', property);
    } else if (typeof value !== type) report('PROJECT_TYPE', property);
  }
  return diagnostics;
}
