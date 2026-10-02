/**
 * Explicit, bounded custom-source contracts. Authored Lua is trusted executable
 * source, never evaluated by this compiler, sandboxed or inferred as a built-in.
 * Declarations describe intent; native effects and host capabilities need their
 * own qualification. Complete integer result routing is enforced independently.
 */
import type { HookDefinition } from './Hook.js';
import { CUSTOM_HOOK_MARKER, validateHookDefinition, validateLuaIdentifier } from './HookContract.js';
import { luaStringLiteral } from '../emitter/LuaText.js';

export interface DialogueCustomEffect {
  readonly name: string;
  readonly body: readonly string[];
  readonly parameters: readonly { readonly name: string; readonly value: string | number | boolean }[];
  readonly contract: {
    readonly effects: readonly {
      readonly resource: 'credits' | 'inventory' | 'persistence' | 'world' | 'communication' | 'custom';
      readonly scope: 'dialog' | 'player' | 'npc' | 'world';
      readonly access: 'read' | 'write';
    }[];
    readonly capabilities: readonly string[];
    readonly results: readonly {
      readonly code: number;
      readonly meaning: string;
      readonly classification: 'success' | 'failure' | 'pending';
    }[];
    readonly completion: 'return-only' | 'request-only';
    /** No idempotency or automatic retry is inferred for arbitrary source. */
    readonly retry: 'never';
  };
}

export const DIALOGUE_CUSTOM_EFFECT_LIMITS = Object.freeze({ source: 65536, bodyChunks: 512,
  parameters: 16, effects: 32, capabilities: 64, results: 64, identifier: 128, literal: 65536 });
export interface DialogueCustomEffectDiagnostic { readonly code: string; readonly property: string }

/** Decode a complete custom declaration; reject unknown data rather than erase it. */
export function decodeDialogueCustomEffect(value: unknown): {
  effect: DialogueCustomEffect | null; diagnostics: DialogueCustomEffectDiagnostic[];
} {
  const diagnostics: DialogueCustomEffectDiagnostic[] = [];
  const report = (code: string, property: string) => { diagnostics.push({ code, property }); };
  const record = (candidate: unknown, allowed: readonly string[], path: string): Record<string, unknown> => {
    if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
      report('EXPECTED_OBJECT', path); return {};
    }
    const data = candidate as Record<string, unknown>;
    for (const key of Object.keys(data)) if (!allowed.includes(key)) report('UNSUPPORTED_PROPERTY', path ? path + '.' + key : key);
    return data;
  };
  const text = (candidate: unknown, path: string, limit: number): string => {
    if (typeof candidate !== 'string') { report('EXPECTED_STRING', path); return ''; }
    if (candidate.length > limit) report('CUSTOM_EFFECT_LIMIT', path);
    return candidate;
  };
  const list = (candidate: unknown, path: string, limit: number, empty = false): unknown[] => {
    if (!Array.isArray(candidate)) { report('EXPECTED_ARRAY', path); return []; }
    if (candidate.length > limit || (!empty && candidate.length === 0)) { report('CUSTOM_EFFECT_LIMIT', path); return []; }
    return candidate;
  };
  const choice = <T extends string>(candidate: unknown, path: string, values: readonly T[]): T => {
    if (typeof candidate !== 'string' || !values.includes(candidate as T)) {
      report('INVALID_CUSTOM_EFFECT', path); return values[0];
    }
    return candidate as T;
  };
  const unique = (values: readonly (string | number)[], path: string) => {
    if (new Set(values).size !== values.length) report('DUPLICATE_CUSTOM_DECLARATION', path);
  };
  const data = record(value, ['name', 'body', 'parameters', 'contract'], '');
  const name = text(data.name, 'name', DIALOGUE_CUSTOM_EFFECT_LIMITS.identifier);
  const body = list(data.body, 'body', DIALOGUE_CUSTOM_EFFECT_LIMITS.bodyChunks)
    .map((chunk, i) => text(chunk, `body.${i}`, DIALOGUE_CUSTOM_EFFECT_LIMITS.source));
  const source = body.join('\n');
  if (!source.trim()) report('INVALID_CUSTOM_EFFECT', 'body');
  if (source.length > DIALOGUE_CUSTOM_EFFECT_LIMITS.source) report('CUSTOM_EFFECT_LIMIT', 'body');
  const parameters = list(data.parameters, 'parameters', DIALOGUE_CUSTOM_EFFECT_LIMITS.parameters, true).map((entry, i) => {
    const path = `parameters.${i}`;
    const parameter = record(entry, ['name', 'value'], path);
    const parameterName = text(parameter.name, path + '.name', DIALOGUE_CUSTOM_EFFECT_LIMITS.identifier);
    try { validateLuaIdentifier(parameterName); } catch { report('INVALID_CUSTOM_PARAMETER', path + '.name'); }
    let literal: string | number | boolean = '';
    if (typeof parameter.value === 'string') literal = text(parameter.value, path + '.value', DIALOGUE_CUSTOM_EFFECT_LIMITS.literal);
    else if (typeof parameter.value === 'boolean') literal = parameter.value;
    else if (typeof parameter.value === 'number' && Number.isSafeInteger(parameter.value)) literal = parameter.value;
    else report('INVALID_CUSTOM_PARAMETER', path + '.value');
    return { name: parameterName, value: literal };
  });
  unique(parameters.map(parameter => parameter.name), 'parameters');
  try { validateHookDefinition({ funcName: name, body, parameterNames: parameters.map(parameter => parameter.name), opaque: true }); }
  catch { report('INVALID_CUSTOM_EFFECT', 'name'); }
  const declared = record(data.contract, ['effects', 'capabilities', 'results', 'completion', 'retry'], 'contract');
  const effects = list(declared.effects, 'contract.effects', DIALOGUE_CUSTOM_EFFECT_LIMITS.effects).map((entry, i) => {
    const path = `contract.effects.${i}`;
    const declaration = record(entry, ['resource', 'scope', 'access'], path);
    return { resource: choice(declaration.resource, path + '.resource', ['credits', 'inventory', 'persistence', 'world', 'communication', 'custom'] as const),
      scope: choice(declaration.scope, path + '.scope', ['dialog', 'player', 'npc', 'world'] as const),
      access: choice(declaration.access, path + '.access', ['read', 'write'] as const) };
  });
  unique(effects.map(effect => `${effect.resource}/${effect.scope}/${effect.access}`), 'contract.effects');
  const capabilities = list(declared.capabilities, 'contract.capabilities', DIALOGUE_CUSTOM_EFFECT_LIMITS.capabilities).map((entry, i) => {
    const capability = text(entry, `contract.capabilities.${i}`, DIALOGUE_CUSTOM_EFFECT_LIMITS.identifier);
    if (!/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/.test(capability)) report('INVALID_CUSTOM_EFFECT', `contract.capabilities.${i}`);
    return capability;
  });
  unique(capabilities, 'contract.capabilities');
  const results = list(declared.results, 'contract.results', DIALOGUE_CUSTOM_EFFECT_LIMITS.results).map((entry, i) => {
    const path = `contract.results.${i}`;
    const result = record(entry, ['code', 'meaning', 'classification'], path);
    const code = typeof result.code === 'number' && Number.isInteger(result.code) && result.code >= -2147483648 && result.code <= 2147483647
      ? result.code : (report('INVALID_CUSTOM_RESULT', path + '.code'), 0);
    const meaning = text(result.meaning, path + '.meaning', DIALOGUE_CUSTOM_EFFECT_LIMITS.identifier);
    if (!meaning.trim()) report('INVALID_CUSTOM_RESULT', path + '.meaning');
    return { code, meaning, classification: choice(result.classification, path + '.classification', ['success', 'failure', 'pending'] as const) };
  });
  unique(results.map(result => result.code), 'contract.results');
  const effect: DialogueCustomEffect = { name, body, parameters, contract: { effects, capabilities, results,
    completion: choice(declared.completion, 'contract.completion', ['return-only', 'request-only'] as const),
    retry: choice(declared.retry, 'contract.retry', ['never'] as const) } };
  return { effect: diagnostics.length ? null : effect, diagnostics };
}

/**
 * Preserve explicitly declared source with literal, attachment-owned bindings.
 * @throws Error for incomplete or invalid declarations; does not parse/run Lua.
 * @example createDialogueCustomEffectHook(effect);
 */
export function createDialogueCustomEffectHook(effect: DialogueCustomEffect): HookDefinition {
  const decoded = decodeDialogueCustomEffect(effect);
  if (!decoded.effect) throw new Error('INVALID_DECLARED_CUSTOM_EFFECT: ' + decoded.diagnostics[0].property);
  const copy = decoded.effect;
  const hook: HookDefinition = { funcName: copy.name, body: [CUSTOM_HOOK_MARKER, ...copy.body],
    parameterNames: copy.parameters.map(parameter => parameter.name),
    params: copy.parameters.map(parameter => typeof parameter.value === 'string' ? luaStringLiteral(parameter.value) : String(parameter.value)),
    opaque: true, customEffect: copy };
  validateHookDefinition(hook);
  return hook;
}
