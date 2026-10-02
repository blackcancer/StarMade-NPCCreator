/**
 * @fileoverview Bounded, data-only boolean predicates and explicit native routing.
 * Compilation performs no reads or effects. Generated predicates read only their
 * captured conversation context; unavailable/invalid reads raise, never mean false.
 */
import type { HookDefinition } from './Hook.js';
import { validateLuaIdentifier } from './HookContract.js';
import { compileDialoguePersistentRead, decodeDialoguePersistentRead, validateDialoguePersistentReadPersistence,
  type DialoguePersistentRead } from './DialoguePersistentReads.js';
import { luaStringLiteral } from '../emitter/LuaText.js';
import type { DialoguePersistenceFeature } from '../db/DialoguePersistence.js';

type NumberRead = Extract<DialoguePersistentRead, { kind: 'memory-number' | 'quest-step' | 'reputation' | 'cooldown-remaining' | 'stock' | 'world-number' | 'table-number' }>;
type TextRead = Extract<DialoguePersistentRead, { kind: 'memory-text' | 'quest-status' | 'world-text' | 'table-text' }>;
type BooleanRead = Extract<DialoguePersistentRead, { kind: 'memory-exists' | 'flag' | 'cooldown-active' | 'table-exists' }>;
/** Comparison values are literal and type-correlated with their observed read. */
export type DialoguePersistentCondition =
  | { readonly kind: 'persistent'; readonly read: NumberRead; readonly operator: DialogueComparison; readonly value: number }
  | { readonly kind: 'persistent'; readonly read: TextRead; readonly operator: DialogueComparison; readonly value: string }
  | { readonly kind: 'persistent'; readonly read: BooleanRead; readonly operator: '==' | '~='; readonly value: boolean };

export type DialogueComparison = '==' | '~=' | '<' | '<=' | '>' | '>=';
export type DialogueCondition =
  | DialoguePersistentCondition
  | { readonly kind: 'constant'; readonly value: boolean }
  | { readonly kind: 'credits'; readonly operator: DialogueComparison; readonly amount: number }
  | { readonly kind: 'in-team'; readonly expected: boolean }
  | { readonly kind: 'at-block'; readonly x: number; readonly y: number; readonly z: number }
  | { readonly kind: 'not'; readonly operand: DialogueCondition }
  | { readonly kind: 'all' | 'any'; readonly operands: readonly DialogueCondition[] };

/** These are tree budgets, not native graph-size or scheduler qualification. */
export const DIALOGUE_CONDITION_LIMITS = Object.freeze({ depth: 32, nodes: 4096, operands: 256 });
/** Owned literal metadata must still match the entire generated body on import. */
export const DIALOGUE_CONDITION_AUTHORING_MARKER = '-- NPCC_TYPED_CONDITION_V1 ';
const comparisons = Object.freeze(['==', '~=', '<', '<=', '>', '>=']);

function descriptor<T extends { kind: DialogueCondition['kind']; capability: string | null;
  nativeMethod: string | null; signature: Record<string, string>; uiBlock: string | null }>(value: T) {
  const { signature, ...metadata } = value;
  return Object.freeze({ ...metadata, signature: Object.freeze(signature), resultType: 'boolean' as const,
    effect: 'none' as const, failurePolicy: 'raise-not-false' as const, requiresStableConversationContext: true });
}

/** Boolean observations are separate from the integer entry-hook bridge below. */
export const DIALOGUE_CONDITIONS = Object.freeze({
  constant: descriptor({ kind: 'constant', capability: null, nativeMethod: null, signature: { value: 'boolean' }, uiBlock: null }),
  credits: descriptor({ kind: 'credits', capability: 'native.player.credits.read', nativeMethod: 'getCredits',
    signature: { operator: 'comparison', amount: 'nonnegative-safe-integer' }, uiBlock: 'npc_cond_player_value' }),
  'in-team': descriptor({ kind: 'in-team', capability: 'native.crew.membership.read', nativeMethod: 'isConverationPartnerInTeam',
    signature: { expected: 'boolean' }, uiBlock: 'npc_cond_flag' }),
  'at-block': descriptor({ kind: 'at-block', capability: 'native.npc.block-position.read', nativeMethod: 'isAtBlock',
    signature: { x: 'int32', y: 'int32', z: 'int32' }, uiBlock: 'npc_cond_is_at_block' }),
  persistent: descriptor({ kind: 'persistent', capability: null, nativeMethod: null,
    signature: { read: 'persistent-read', operator: 'typed-comparison', value: 'typed-literal' }, uiBlock: null }),
  not: descriptor({ kind: 'not', capability: null, nativeMethod: null, signature: { operand: 'condition' }, uiBlock: 'npc_cond_not' }),
  all: descriptor({ kind: 'all', capability: null, nativeMethod: null, signature: { operands: 'conditions' }, uiBlock: 'npc_cond_and' }),
  any: descriptor({ kind: 'any', capability: null, nativeMethod: null, signature: { operands: 'conditions' }, uiBlock: 'npc_cond_or' }),
});

/** Immediate entry routing only: not a delayed-condition or completion protocol. */
export const DIALOGUE_CONDITION_ROUTING = Object.freeze({ resultType: 'integer' as const,
  results: Object.freeze([0, -1]), resultMeanings: Object.freeze({ 0: 'true', '-1': 'false' }) });

export interface DialogueConditionDiagnostic { readonly code: string; readonly property: string }
export interface DialogueConditionInputResult {
  readonly condition: DialogueCondition | null;
  readonly diagnostics: readonly DialogueConditionDiagnostic[];
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function comparison(value: unknown): value is DialogueComparison {
  return typeof value === 'string' && comparisons.includes(value);
}
function conditionKind(value: unknown): value is DialogueCondition['kind'] {
  return typeof value === 'string' && Object.hasOwn(DIALOGUE_CONDITIONS, value);
}

/** Decode complete owned trees; no coercion, eval, raw Lua or partial success. */
export function decodeDialogueCondition(value: unknown): DialogueConditionInputResult {
  const diagnostics: DialogueConditionDiagnostic[] = [];
  const report = (code: string, property: string) => diagnostics.push({ code, property });
  let count = 0;
  const integer = (value: unknown, minimum: number, maximum: number, property: string): number | null => {
    if (typeof value !== 'number') { report('EXPECTED_NUMBER', property); return null; }
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum) { report('INVALID_CONDITION_ARGUMENT', property); return null; }
    return value;
  };
  const boolean = (value: unknown, property: string): boolean | null => {
    if (typeof value !== 'boolean') { report('EXPECTED_BOOLEAN', property); return null; }
    return value;
  };
  const visit = (input: unknown, path: string, depth: number): DialogueCondition | null => {
    if (depth > DIALOGUE_CONDITION_LIMITS.depth) { report('CONDITION_DEPTH_LIMIT', path); return null; }
    if (++count > DIALOGUE_CONDITION_LIMITS.nodes) { report('CONDITION_NODE_LIMIT', path); return null; }
    if (!record(input)) { report('EXPECTED_OBJECT', path); return null; }
    if (!conditionKind(input.kind)) {
      report('UNSUPPORTED_CONDITION', path + 'kind'); return null;
    }
    // Only the closed switch constructs typed values; registry signatures are
    // documentation/allowed-field metadata, never a cast from unknown to a model.
    const allowed = Object.keys(DIALOGUE_CONDITIONS[input.kind].signature);
    for (const key of Object.keys(input)) if (key !== 'kind' && !allowed.includes(key)) report('UNSUPPORTED_PROPERTY', path + key);
    switch (input.kind) {
      case 'constant': {
        const v = boolean(input.value, path + 'value');
        return v === null ? null : { kind: 'constant', value: v };
      }
      case 'credits': {
        const amount = integer(input.amount, 0, Number.MAX_SAFE_INTEGER, path + 'amount');
        if (!comparison(input.operator)) { report('INVALID_CONDITION_OPERATOR', path + 'operator'); return null; }
        return amount === null ? null : { kind: 'credits', operator: input.operator, amount };
      }
      case 'in-team': {
        const expected = boolean(input.expected, path + 'expected');
        return expected === null ? null : { kind: 'in-team', expected };
      }
      case 'at-block': {
        const x = integer(input.x, -2147483648, 2147483647, path + 'x'), y = integer(input.y, -2147483648, 2147483647, path + 'y'), z = integer(input.z, -2147483648, 2147483647, path + 'z');
        return x === null || y === null || z === null ? null : { kind: 'at-block', x, y, z };
      }
      case 'persistent': {
        const decoded = decodeDialoguePersistentRead(input.read);
        for (const diagnostic of decoded.diagnostics) report(diagnostic.code, path + 'read' + (diagnostic.property ? '.' + diagnostic.property : ''));
        if (!comparison(input.operator)) { report('INVALID_CONDITION_OPERATOR', path + 'operator'); return null; }
        const read = decoded.read;
        if (read === null) return null;
        const value = input.value;
        // Exhaustive leaf narrowing constructs a correlated union without any-casts.
        switch (read.kind) {
          case 'memory-number': case 'quest-step': case 'reputation': case 'cooldown-remaining': case 'stock': case 'world-number': case 'table-number':
            if (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER) {
              return { kind: 'persistent', read, operator: input.operator, value };
            }
            break;
          case 'memory-text': case 'quest-status': case 'world-text': case 'table-text':
            if (typeof value === 'string' && value.length <= 65536) return { kind: 'persistent', read, operator: input.operator, value };
            break;
          case 'memory-exists': case 'flag': case 'cooldown-active': case 'table-exists':
            if (input.operator !== '==' && input.operator !== '~=') { report('INVALID_CONDITION_OPERATOR', path + 'operator'); return null; }
            if (typeof value === 'boolean') return { kind: 'persistent', read, operator: input.operator, value };
            break;
        }
        report('INVALID_PERSISTENT_COMPARISON_VALUE', path + 'value'); return null;
      }
      case 'not': {
        const operand = visit(input.operand, path + 'operand.', depth + 1);
        return operand === null ? null : { kind: 'not', operand };
      }
      case 'all': case 'any': {
        if (!Array.isArray(input.operands)) { report('EXPECTED_ARRAY', path + 'operands'); return null; }
        if (input.operands.length === 0 || input.operands.length > DIALOGUE_CONDITION_LIMITS.operands) {
          report('CONDITION_OPERAND_LIMIT', path + 'operands'); return null;
        }
        const operands: DialogueCondition[] = [];
        for (const [index, child] of input.operands.entries()) {
          const decoded = visit(child, path + 'operands.' + index + '.', depth + 1);
          if (decoded !== null) operands.push(decoded);
        }
        return { kind: input.kind, operands };
      }
    }
  };
  const condition = visit(value, '', 1);
  return { condition: diagnostics.length ? null : condition, diagnostics };
}

/** Compile validated predicates to boolean Lua; all runtime failures propagate. */
export function compileDialogueCondition(input: DialogueCondition): {
  lua: string | null; diagnostics: readonly DialogueConditionDiagnostic[]; capabilities: readonly string[];
  features: readonly DialoguePersistenceFeature[];
} {
  const decoded = decodeDialogueCondition(input);
  if (decoded.condition === null) return { lua: null, diagnostics: decoded.diagnostics, capabilities: [], features: [] };
  const capabilities = new Set<string>();
  const features = new Set<DialoguePersistenceFeature>();
  const booleanRead = (call: string) => 'local observed = ' + call + '; '
    + 'if type(observed) ~= "boolean" then error("CONDITION_BOOLEAN_REQUIRED", 0) end; ';
  const emit = (condition: DialogueCondition): string => {
    const capability = DIALOGUE_CONDITIONS[condition.kind].capability;
    if (capability !== null) capabilities.add(capability);
    switch (condition.kind) {
      case 'constant': return String(condition.value);
      case 'persistent': {
        const compiled = compileDialoguePersistentRead(condition.read);
        for (const capability of compiled.capabilities) capabilities.add(capability);
        for (const feature of compiled.features) features.add(feature);
        return '(' + compiled.lua! + ' ' + condition.operator + ' '
          + (typeof condition.value === 'string' ? luaStringLiteral(condition.value) : String(condition.value)) + ')';
      }
      case 'credits': return '(function() local player = dialogObject:getEntity(); '
        + 'if player == nil then error("CONDITION_PLAYER_UNAVAILABLE", 0) end; local observed = player:getCredits(); '
        + 'if type(observed) ~= "number" or observed % 1 ~= 0 or observed < 0 or observed > 9007199254740991 then error("CONDITION_CREDITS_REQUIRED", 0) end; '
        + 'return observed ' + condition.operator + ' ' + condition.amount + ' end)()';
      case 'in-team': return '(function() ' + booleanRead('dialogObject:isConverationPartnerInTeam()')
        + 'return observed == ' + condition.expected + ' end)()';
      case 'at-block': return '(function() local classes = luajava.bindClass("java.lang.Class"); local partner = dialogObject:getConverationPartner(); '
        + 'if partner == nil or not classes.isInstance(classes:forName("org.schema.game.common.data.creature.AIPlayer"), partner) then error("CONDITION_NPC_UNAVAILABLE", 0) end; '
        + 'local creature = partner:getCreature(); if creature == nil then error("CONDITION_CREATURE_UNAVAILABLE", 0) end; local affinity = creature:getAffinity(); '
        + 'if affinity == nil or not classes.isInstance(classes:forName("org.schema.game.common.controller.SegmentController"), affinity) then error("CONDITION_AFFINITY_UNAVAILABLE", 0) end; '
        + booleanRead(`dialogObject:isAtBlock(${condition.x}, ${condition.y}, ${condition.z})`) + 'return observed end)()';
      case 'not': return '(not (' + emit(condition.operand) + '))';
      case 'all': case 'any': return '(' + condition.operands.map(child => '(' + emit(child) + ')').join(condition.kind === 'all' ? ' and ' : ' or ') + ')';
    }
  };
  const lua = emit(decoded.condition);
  return { lua, diagnostics: [], capabilities: [...capabilities].sort(), features: [...features].sort() };
}

/** Require every nested persistent dependency before lowering; native-only trees need no storage. */
export function validateDialogueConditionPersistence(input: DialogueCondition, persistence: unknown): DialogueConditionDiagnostic[] {
  const decoded = decodeDialogueCondition(input);
  if (decoded.condition === null) return [...decoded.diagnostics];
  const diagnostics: DialogueConditionDiagnostic[] = [];
  const visit = (condition: DialogueCondition, path: string) => {
    if (condition.kind === 'persistent') {
      for (const diagnostic of validateDialoguePersistentReadPersistence(condition.read, persistence)) {
        diagnostics.push({ code: diagnostic.code, property: diagnostic.property.startsWith('persistence') ? diagnostic.property
          : path + 'read.' + diagnostic.property });
      }
    } else if (condition.kind === 'not') visit(condition.operand, path + 'operand.');
    else if (condition.kind === 'all' || condition.kind === 'any') condition.operands.forEach((child, i) => visit(child, path + 'operands.' + i + '.'));
  };
  visit(decoded.condition, ''); return diagnostics;
}

/**
 * Bridge a boolean observation to immediate native integer entry routing only.
 * An unavailable context raises; it must not be represented by the false edge.
 */
export function createDialogueConditionHook(condition: DialogueCondition, name?: string): HookDefinition {
  const compiled = compileDialogueCondition(condition);
  if (compiled.lua === null) throw new Error('INVALID_DIALOGUE_CONDITION: ' + JSON.stringify(compiled.diagnostics));
  let hash = 0;
  for (let i = 0; i < compiled.lua.length; i++) hash = ((hash << 5) - hash + compiled.lua.charCodeAt(i)) | 0;
  const funcName = name ?? 'conditionHook_' + Math.abs(hash);
  validateLuaIdentifier(funcName);
  // Own the declaration as well as its body: caller mutation must not change the
  // semantic metadata later consumed by the loss-averse authoring adapter.
  const owned = decodeDialogueCondition(condition).condition!;
  const metadata = compiled.capabilities.some(capability => capability.startsWith('persistence.'))
    ? [DIALOGUE_CONDITION_AUTHORING_MARKER + JSON.stringify({ origin: 'if', condition: owned })] : [];
  return { funcName, parameterNames: [], body: [...metadata, 'if ' + compiled.lua + ' then return 0 end', 'return -1'], condition: owned };
}
