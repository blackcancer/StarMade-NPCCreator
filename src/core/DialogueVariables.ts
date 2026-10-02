/** @fileoverview Closed SQL destinations and entry-time native bindings; no source evaluation or compiler I/O. */
import type { HookDefinition } from './Hook.js';
import type { DialogueAction } from './DialogueActions.js';
import { createDialogueActionHook } from './DialogueActions.js';
import { decodeDialogueAction } from './DialogueActionInput.js';
import { validateDialoguePersistentReadPersistence } from './DialoguePersistentReads.js';
import { runtimeVariableName, runtimeReference, sqlReadContract, runtimeDefault } from '../emitter/RuntimeVariables.js';
import { runtimeValueExpression } from '../emitter/RuntimeVariables.js';
import { luaStringLiteral, decodeLuaStringContent } from '../emitter/LuaText.js';
import { sqlIdentifier } from '../db/SqlSchema.js';

/** SQL NULL/absent rows use a scalar or eagerly observed scoped default; initialized null/false remain distinct from unread. */
export interface DialogueRuntimeRead {
  readonly table: string;
  readonly column: string;
  readonly variable: string;
  readonly defaultValue: null | boolean | number | string | DialogueVariableReference;
}
/** Only explicitly supported numeric native parameters may be overridden at entry time. */
export interface DialogueActionBinding {
  readonly property: 'count' | 'cost' | 'x' | 'y' | 'z';
  readonly variable: string;
}
export interface DialogueVariableDiagnostic { readonly code: string; readonly property: string }
/** Module-owned literal initial values; SQL destinations instead belong to each create/conversation context. */
export interface DialogueModuleVariable {
  readonly name: string;
  readonly scope: 'module';
  readonly value: null | boolean | number | string;
}
/** Scope is explicit: module values are observed globally; SQL values use only the current conversation context. */
export interface DialogueVariableReference {
  readonly kind: 'variable';
  readonly scope: 'conversation' | 'module';
  readonly name: string;
}
export function decodeDialogueVariableReference(value: unknown): { reference: DialogueVariableReference | null; diagnostics: DialogueVariableDiagnostic[] } {
  if (!record(value)) return { reference: null, diagnostics: [{ code: 'EXPECTED_OBJECT', property: '' }] };
  const diagnostics: DialogueVariableDiagnostic[] = [];
  for (const property of Object.keys(value)) if (!['kind', 'scope', 'name'].includes(property)) diagnostics.push({ code: 'UNSUPPORTED_PROPERTY', property });
  if (value.kind !== 'variable') diagnostics.push({ code: 'INVALID_VARIABLE_REFERENCE', property: 'kind' });
  if (value.scope !== 'conversation' && value.scope !== 'module') diagnostics.push({ code: 'INVALID_VARIABLE_SCOPE', property: 'scope' });
  try {
    if (typeof value.name !== 'string' || value.name.length > 128) throw new Error('INVALID_REFERENCE_NAME');
    runtimeVariableName(value.name);
  } catch { diagnostics.push({ code: 'INVALID_RUNTIME_IDENTIFIER', property: 'name' }); }
  return { reference: diagnostics.length ? null : { kind: 'variable', scope: value.scope as DialogueVariableReference['scope'], name: value.name as string }, diagnostics };
}
/** Observe and guard one reference once per entry/evaluation; never coerce false/null/text to a number. */
export function compileDialogueVariableReference(value: DialogueVariableReference,
  domain: 'number' | 'text' | 'boolean' | 'nonnegative-integer' | 'int32' | 'nonnegative-int' | 'duration-ms' | 'scalar' | 'nullable-scalar'): string {
  const decoded = decodeDialogueVariableReference(value);
  if (!decoded.reference) throw new Error('INVALID_VARIABLE_REFERENCE: ' + JSON.stringify(decoded.diagnostics), { cause: { diagnostics: decoded.diagnostics } });
  const ref = decoded.reference;
  const expression = ref.scope === 'conversation' ? runtimeValueExpression(ref.name) : ref.name;
  const scalarGuard = '(type(value) ~= "number" and type(value) ~= "string" and type(value) ~= "boolean"'
    + (domain === 'nullable-scalar' ? ' and value ~= nil' : '') + ')'
    + ' or (type(value) == "number" and (value ~= value or math.abs(value) > 9007199254740991))';
  const guard = domain === 'scalar' || domain === 'nullable-scalar' ? scalarGuard
    : domain === 'text' || domain === 'boolean' ? 'type(value) ~= "' + (domain === 'text' ? 'string' : 'boolean') + '"'
    : 'type(value) ~= "number" or value ~= value or value < -9007199254740991 or value > 9007199254740991'
      + (domain === 'nonnegative-integer' ? ' or value < 0 or value % 1 ~= 0' : domain === 'int32' ? ' or value % 1 ~= 0 or value < -2147483648 or value > 2147483647'
        : domain === 'nonnegative-int' ? ' or value % 1 ~= 0 or value < 0 or value > 2147483647'
          : domain === 'duration-ms' ? ' or value % 1 ~= 0 or value < 0 or value > 2147483647000' : '');
  return '(function() local value = ' + expression + '; if ' + guard + ' then error("INVALID_CONDITION_REFERENCE",0) end; return value end)()';
}
/** One owner-resolution guard shared by actions, reads, displays and predicates. */
export function validateDialogueVariableReferences(references: readonly { reference: DialogueVariableReference; property: string }[],
  conversation: ReadonlySet<string>, module: ReadonlySet<string>): DialogueVariableDiagnostic[] {
  return references.filter(item => !(item.reference.scope === 'conversation' ? conversation : module).has(item.reference.name))
    .map(item => ({ code: 'UNDECLARED_VARIABLE_REFERENCE', property: item.property + '.name' }));
}
export const DIALOGUE_RUNTIME_READ_MARKER = '-- NPCC_RUNTIME_READ_V1 ';
export const DIALOGUE_BOUND_ACTION_MARKER = '-- NPCC_BOUND_ACTION_V1 ';
export const DIALOGUE_BINDABLE_PARAMETERS = Object.freeze({
  'grant-blocks': Object.freeze({ count: 'count' }),
  'spawn-crew': Object.freeze({ cost: 'cost' }),
  'grant-equipment': Object.freeze({ cost: 'cost' }),
  'grant-meta-item': Object.freeze({ cost: 'cost' }),
  'activate-block': Object.freeze({ x: 'x', y: 'y', z: 'z' }),
  'toggle-block': Object.freeze({ x: 'x', y: 'y', z: 'z' }),
  'move-to': Object.freeze({ x: 'x', y: 'y', z: 'z' }),
});

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/** Decode complete module declarations, never arbitrary Lua preambles or executable expressions. */
export function decodeDialogueModuleVariables(value: unknown): { variables: DialogueModuleVariable[] | null; diagnostics: DialogueVariableDiagnostic[] } {
  if (!Array.isArray(value)) return { variables: null, diagnostics: [{ code: 'EXPECTED_ARRAY', property: '' }] };
  if (value.length > 256) return { variables: null, diagnostics: [{ code: 'MODULE_VARIABLE_LIMIT', property: '' }] };
  const diagnostics: DialogueVariableDiagnostic[] = [], variables: DialogueModuleVariable[] = [], names = new Set<string>();
  const reserved = new Set(['create', 'luajava', 'math', 'type', 'tostring', 'tonumber', 'pairs', 'ipairs', 'error', 'table', 'string', 'pcall', 'select', 'unpack',
    'assert', 'print', 'next', 'setmetatable', 'getmetatable', 'rawget', 'rawset', 'getfenv', 'setfenv', 'collectgarbage',
    'load', 'loadstring', 'dofile', 'require', 'package', 'coroutine', 'os', 'io']);
  for (const [index, item] of value.entries()) {
    const prefix = index + '.';
    if (!record(item)) { diagnostics.push({ code: 'EXPECTED_OBJECT', property: String(index) }); continue; }
    for (const property of Object.keys(item)) if (!['name', 'scope', 'value'].includes(property)) diagnostics.push({ code: 'UNSUPPORTED_PROPERTY', property: prefix + property });
    const decoded = decodeDialogueRuntimeRead({ table: 'module', column: 'value', variable: item.name, defaultValue: item.value });
    for (const diagnostic of decoded.diagnostics) diagnostics.push({ code: diagnostic.code, property: prefix + (diagnostic.property === 'variable' ? 'name' : 'value') });
    if (item.scope !== 'module') diagnostics.push({ code: 'INVALID_VARIABLE_SCOPE', property: prefix + 'scope' });
    if (!decoded.read) continue;
    if (decoded.read.defaultValue !== null && typeof decoded.read.defaultValue === 'object') {
      diagnostics.push({ code: 'INVALID_MODULE_INITIAL_VALUE', property: prefix + 'value' }); continue;
    }
    const name = decoded.read.variable;
    if (reserved.has(name) || name.startsWith('_')) {
      diagnostics.push({ code: 'RESERVED_MODULE_VARIABLE', property: prefix + 'name' });
    }
    if (names.has(name)) diagnostics.push({ code: 'DUPLICATE_MODULE_VARIABLE', property: prefix + 'name' });
    names.add(name); variables.push({ name, scope: 'module', value: decoded.read.defaultValue });
  }
  return { variables: diagnostics.length ? null : variables.sort((a, b) => a.name < b.name ? -1 : 1), diagnostics };
}
/** Shared initial-value emission preserves module scope; reference arguments are still captured once at create(). */
export function emitDialogueModuleVariables(value: readonly DialogueModuleVariable[]): string[] {
  const decoded = decodeDialogueModuleVariables(value);
  if (!decoded.variables) throw new Error('INVALID_MODULE_VARIABLES: ' + JSON.stringify(decoded.diagnostics), { cause: { diagnostics: decoded.diagnostics } });
  return decoded.variables.map(variable => variable.name + ' = ' + (variable.value === null ? 'nil'
    : typeof variable.value === 'string' ? luaStringLiteral(variable.value) : String(variable.value)) + ';');
}
/** Parse one editor literal declaration, not an expression; batch ownership/name validation remains mandatory. */
export function dialogueModuleVariableFromVisual(candidate: unknown): DialogueModuleVariable {
  if (!record(candidate) || Object.keys(candidate).some(key => !['name', 'mode', 'value'].includes(key))
      || typeof candidate.name !== 'string' || typeof candidate.value !== 'string') throw new Error('INVALID_MODULE_VARIABLE');
  let value: DialogueModuleVariable['value'];
  if (candidate.mode === 'text') value = candidate.value;
  else {
    if (candidate.mode !== 'number' && candidate.mode !== 'raw') throw new Error('INVALID_MODULE_VARIABLE');
    const source = runtimeDefault(candidate.value);
    value = source === 'nil' ? null : source === 'true' || source === 'false' ? source === 'true'
      : source.startsWith('"') ? decodeLuaStringContent(source.slice(1, -1)) : Number(source);
    if (candidate.mode === 'number' && typeof value !== 'number') throw new Error('INVALID_MODULE_VARIABLE');
  }
  return { name: candidate.name, scope: 'module', value };
}
/** Strict scalar/reference snapshot; Lua/SQL expressions are never defaults or destination names. */
export function decodeDialogueRuntimeRead(value: unknown): { read: DialogueRuntimeRead | null; diagnostics: DialogueVariableDiagnostic[] } {
  const diagnostics: DialogueVariableDiagnostic[] = [];
  if (!record(value)) return { read: null, diagnostics: [{ code: 'EXPECTED_OBJECT', property: '' }] };
  for (const property of Object.keys(value)) if (!['table', 'column', 'variable', 'defaultValue'].includes(property)) diagnostics.push({ code: 'UNSUPPORTED_PROPERTY', property });
  for (const property of ['table', 'column', 'variable']) {
    try {
      const name = value[property];
      if (typeof name !== 'string' || name.length > 128) throw new Error('EXPECTED_BOUNDED_STRING');
      if (property === 'variable') runtimeVariableName(name); else sqlIdentifier(name);
    }
    catch { diagnostics.push({ code: 'INVALID_RUNTIME_IDENTIFIER', property }); }
  }
  let fallback = value.defaultValue;
  if (record(fallback)) {
    const decoded = decodeDialogueVariableReference(fallback);
    for (const diagnostic of decoded.diagnostics) diagnostics.push({ code: diagnostic.code,
      property: 'defaultValue' + (diagnostic.property ? '.' + diagnostic.property : '') });
    fallback = decoded.reference;
  } else if (!(fallback === null || typeof fallback === 'boolean' || typeof fallback === 'string' && fallback.length <= 65536
      || typeof fallback === 'number' && Number.isFinite(fallback) && Math.abs(fallback) <= Number.MAX_SAFE_INTEGER)) {
    diagnostics.push({ code: 'INVALID_RUNTIME_DEFAULT', property: 'defaultValue' });
  }
  if (diagnostics.length) return { read: null, diagnostics };
  return { read: { table: value.table as string, column: value.column as string, variable: value.variable as string,
    defaultValue: fallback as DialogueRuntimeRead['defaultValue'] }, diagnostics };
}

/** A scalar read still needs a declared table and column; its type remains checked by each consumer. */
export function validateDialogueRuntimeReadPersistence(read: DialogueRuntimeRead, persistence: unknown): DialogueVariableDiagnostic[] {
  const decoded = decodeDialogueRuntimeRead(read);
  if (!decoded.read) return decoded.diagnostics;
  return validateDialoguePersistentReadPersistence({ kind: 'table-text', table: decoded.read.table,
    column: decoded.read.column, defaultValue: '' }, persistence);
}

/** Reuse the qualified per-create SQL context; errors clear earlier initialization before JDBC. */
export function createDialogueRuntimeReadHook(value: DialogueRuntimeRead): HookDefinition & { runtimeRead: DialogueRuntimeRead } {
  const decoded = decodeDialogueRuntimeRead(value);
  if (!decoded.read) throw new Error('INVALID_DIALOGUE_RUNTIME_READ: ' + JSON.stringify(decoded.diagnostics), { cause: { diagnostics: decoded.diagnostics } });
  const read = decoded.read, dynamic = read.defaultValue !== null && typeof read.defaultValue === 'object';
  const fallback = read.defaultValue === null || dynamic ? 'nil' : typeof read.defaultValue === 'string'
    ? luaStringLiteral(read.defaultValue) : String(read.defaultValue);
  const contract = sqlReadContract({ TABLE: read.table, COL: read.column, VAR: read.variable, DEFAULT: fallback });
  if (read.defaultValue !== null && typeof read.defaultValue === 'object') {
    // Clear the old destination before evaluating a default, including a self-reference.
    // The SQL read and storage body remain owned by the single runtime contract.
    contract.body.splice(3, 0, 'local __npc_read_fallback = ' + compileDialogueVariableReference(read.defaultValue, 'nullable-scalar'));
    contract.body[5] = 'if _value == nil then _value = __npc_read_fallback end';
  }
  let hash = 0;
  for (const char of JSON.stringify(read)) hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  return { funcName: 'runtimeReadHook_' + Math.abs(hash), parameterNames: [], params: [],
    body: [DIALOGUE_RUNTIME_READ_MARKER + JSON.stringify(read), ...contract.body], runtimeRead: read };
}

/** Destinations and fallback owners are independent; a read may consume another conversation slot. */
export function dialogueRuntimeReadReferences(read: DialogueRuntimeRead): { reference: DialogueVariableReference; property: string }[] {
  const value = decodeDialogueRuntimeRead(read).read?.defaultValue;
  return value !== null && typeof value === 'object' ? [{ reference: value, property: 'defaultValue' }] : [];
}

/** Decode a finite explicit attachment set; duplicate properties and unknown parameters are errors. */
export function decodeDialogueActionBindings(action: DialogueAction, value: unknown): {
  bindings: DialogueActionBinding[] | null; diagnostics: DialogueVariableDiagnostic[];
} {
  const diagnostics: DialogueVariableDiagnostic[] = [];
  if (!Array.isArray(value)) return { bindings: null, diagnostics: [{ code: 'EXPECTED_ARRAY', property: '' }] };
  if (value.length === 0 || value.length > 3) return { bindings: null, diagnostics: [{ code: 'INVALID_BINDING_COUNT', property: '' }] };
  const allowed: unknown = Object.hasOwn(DIALOGUE_BINDABLE_PARAMETERS, action.kind)
    ? Reflect.get(DIALOGUE_BINDABLE_PARAMETERS, action.kind) : null;
  const seen = new Set<string>(), bindings: DialogueActionBinding[] = [];
  for (const [index, binding] of value.entries()) {
    const path = index + '.';
    if (!record(binding)) { diagnostics.push({ code: 'EXPECTED_OBJECT', property: String(index) }); continue; }
    for (const property of Object.keys(binding)) if (!['property', 'variable'].includes(property)) diagnostics.push({ code: 'UNSUPPORTED_PROPERTY', property: path + property });
    if (typeof binding.property !== 'string' || !record(allowed) || !Object.hasOwn(allowed, binding.property)) {
      diagnostics.push({ code: 'UNSUPPORTED_ACTION_BINDING', property: path + 'property' }); continue;
    }
    if (seen.has(binding.property)) diagnostics.push({ code: 'DUPLICATE_ACTION_BINDING', property: path + 'property' });
    seen.add(binding.property);
    try {
      if (typeof binding.variable !== 'string' || binding.variable.length > 128) throw new Error('EXPECTED_BOUNDED_STRING');
      runtimeVariableName(binding.variable);
    }
    catch { diagnostics.push({ code: 'INVALID_RUNTIME_IDENTIFIER', property: path + 'variable' }); continue; }
    bindings.push({ property: binding.property as DialogueActionBinding['property'], variable: binding.variable as string });
  }
  return { bindings: diagnostics.length ? null : bindings.sort((a, b) => a.property < b.property ? -1 : 1), diagnostics };
}

/** Native argument guards run before the call; an initialized SQL NULL/false is not coerced into an integer. */
export function createDialogueBoundActionHook(action: DialogueAction, bindings: readonly DialogueActionBinding[]): HookDefinition & { bindings: DialogueActionBinding[] } {
  const decoded = decodeDialogueAction(action, Number.MAX_SAFE_INTEGER);
  if (!decoded.action) throw new Error('INVALID_BOUND_ACTION: ' + JSON.stringify(decoded.diagnostics), { cause: { diagnostics: decoded.diagnostics } });
  const bound = decodeDialogueActionBindings(decoded.action, bindings);
  if (!bound.bindings) throw new Error('INVALID_ACTION_BINDINGS: ' + JSON.stringify(bound.diagnostics), { cause: { diagnostics: bound.diagnostics } });
  const hook = createDialogueActionHook(decoded.action), params = [...hook.params!], body = [...hook.body];
  for (const binding of bound.bindings) {
    const index = hook.parameterNames!.indexOf(binding.property);
    params[index] = binding.variable;
    if (['x', 'y', 'z'].includes(binding.property)) body.unshift(`if type(${binding.property}) ~= "number" or ${binding.property} % 1 ~= 0 or ${binding.property} < -2147483648 or ${binding.property} > 2147483647 then error("INVALID_BOUND_COORDINATE",0) end`);
  }
  const metadata = JSON.stringify({ action: decoded.action, bindings: bound.bindings });
  let hash = 0;
  for (const char of metadata) hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  return { ...hook, funcName: hook.funcName + '_bound_' + Math.abs(hash), params, body: [DIALOGUE_BOUND_ACTION_MARKER + metadata, ...body],
    bindings: bound.bindings, action: decoded.action };
}

/** Complete owned functions—not their comments alone—permit lossless import. */
export function readDialogueVariableHook(source: string, parameterNames: readonly string[], params: readonly string[]):
  { runtimeRead: DialogueRuntimeRead } | { action: DialogueAction; bindings: DialogueActionBinding[] } | null {
  const lines = source.split(/\r?\n/).map(line => line.trim());
  const markers = [DIALOGUE_RUNTIME_READ_MARKER, DIALOGUE_BOUND_ACTION_MARKER];
  const owned = (line: string) => markers.some(marker => line === marker.trimEnd() || line.startsWith(marker));
  if (!owned(lines[0])) {
    if (lines.some(owned)) throw new Error('ALTERED_DIALOGUE_VARIABLE_BODY');
    return null;
  }
  const isRead = lines[0].startsWith(DIALOGUE_RUNTIME_READ_MARKER);
  let data: unknown;
  try { data = JSON.parse(lines[0].slice((isRead ? DIALOGUE_RUNTIME_READ_MARKER : DIALOGUE_BOUND_ACTION_MARKER).length)); }
  catch { throw new Error('INVALID_DIALOGUE_VARIABLE_METADATA'); }
  let expected: HookDefinition;
  let semantics: NonNullable<ReturnType<typeof readDialogueVariableHook>>;
  if (isRead) {
    const decoded = decodeDialogueRuntimeRead(data);
    if (!decoded.read) throw new Error('INVALID_DIALOGUE_VARIABLE_METADATA');
    expected = createDialogueRuntimeReadHook(decoded.read); semantics = { runtimeRead: decoded.read };
  } else {
    if (!record(data) || Object.keys(data).some(key => !['action', 'bindings'].includes(key))) throw new Error('INVALID_DIALOGUE_VARIABLE_METADATA');
    const decoded = decodeDialogueAction(data.action, Number.MAX_SAFE_INTEGER);
    if (!decoded.action) throw new Error('INVALID_DIALOGUE_VARIABLE_METADATA');
    const bound = decodeDialogueActionBindings(decoded.action, data.bindings);
    if (!bound.bindings) throw new Error('INVALID_DIALOGUE_VARIABLE_METADATA');
    expected = createDialogueBoundActionHook(decoded.action, bound.bindings);
    semantics = { action: decoded.action, bindings: expected.bindings! };
  }
  const actualParams = params.map(param => runtimeReference(param) || param);
  if (lines.join('\n') !== expected.body.join('\n').split('\n').map(line => line.trim()).join('\n')
      || JSON.stringify(parameterNames) !== JSON.stringify(expected.parameterNames)
      || JSON.stringify(actualParams) !== JSON.stringify(expected.params)) throw new Error('ALTERED_DIALOGUE_VARIABLE_BODY');
  return semantics;
}
