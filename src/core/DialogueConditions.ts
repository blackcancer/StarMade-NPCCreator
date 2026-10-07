/**
 * @fileoverview Bounded, data-only boolean predicates and explicit native routing.
 * Compilation performs no reads or effects. Generated predicates read only their
 * captured conversation context; unavailable/invalid reads raise, never mean false.
 */
import type { HookDefinition } from './Hook.js';
import { validateLuaIdentifier } from './HookContract.js';
import { compileDialoguePersistentRead, decodeDialoguePersistentRead, validateDialoguePersistentReadPersistence,
  dialoguePersistentReadReferences, type DialoguePersistentRead } from './DialoguePersistentReads.js';
import { luaStringLiteral } from '../emitter/LuaText.js';
import type { DialoguePersistenceFeature } from '../db/DialoguePersistence.js';
import { decodeDialogueValueRead, compileDialogueValueRead, type DialogueValueRead } from './DialogueDisplays.js';
import { decodeDialogueVariableReference, compileDialogueVariableReference, type DialogueVariableReference } from './DialogueVariables.js';
import { compileDialogueInventoryQuantity } from './DialogueInventory.js';

/** Correlated native observations reuse the same closed read contract as live displays. */
export type DialogueNativeCondition =
  | { readonly kind: 'observed'; readonly read: { readonly kind: 'player-value'; readonly property: Exclude<Extract<DialogueValueRead, { kind: 'player-value' }>['property'], 'creative'> }; readonly operator: DialogueComparison; readonly value: number | DialogueVariableReference }
  | { readonly kind: 'observed'; readonly read: { readonly kind: 'player-value'; readonly property: 'creative' }; readonly operator: '==' | '~='; readonly value: boolean | DialogueVariableReference }
  | { readonly kind: 'observed'; readonly read: Extract<DialogueValueRead, { kind: 'block-active' }>; readonly operator: '==' | '~='; readonly value: boolean | DialogueVariableReference }
  | { readonly kind: 'observed'; readonly read: { readonly kind: 'conversation-state' }; readonly operator: DialogueComparison; readonly value: string | DialogueVariableReference };

type NumberRead = Extract<DialoguePersistentRead, { kind: 'memory-number' | 'quest-step' | 'reputation' | 'cooldown-remaining' | 'stock' | 'world-number' | 'table-number' }>;
type TextRead = Extract<DialoguePersistentRead, { kind: 'memory-text' | 'quest-status' | 'world-text' | 'table-text' }>;
type BooleanRead = Extract<DialoguePersistentRead, { kind: 'memory-exists' | 'flag' | 'cooldown-active' | 'table-exists' }>;
/** Comparison values are literal and type-correlated with their observed read. */
export type DialoguePersistentCondition =
  | { readonly kind: 'persistent'; readonly read: NumberRead; readonly operator: DialogueComparison; readonly value: number | DialogueVariableReference }
  | { readonly kind: 'persistent'; readonly read: TextRead; readonly operator: DialogueComparison; readonly value: string | DialogueVariableReference }
  | { readonly kind: 'persistent'; readonly read: BooleanRead; readonly operator: '==' | '~='; readonly value: boolean | DialogueVariableReference };

export type DialogueComparison = '==' | '~=' | '<' | '<=' | '>' | '>=';
export type DialogueCondition =
  | { readonly kind: 'inventory'; readonly typeId: number; readonly count: number }
  | DialoguePersistentCondition
  | DialogueNativeCondition
  | { readonly kind: 'constant'; readonly value: boolean }
  | { readonly kind: 'credits'; readonly operator: DialogueComparison; readonly amount: number | DialogueVariableReference }
  | { readonly kind: 'in-team'; readonly expected: boolean }
  | { readonly kind: 'at-block'; readonly x: number | DialogueVariableReference; readonly y: number | DialogueVariableReference; readonly z: number | DialogueVariableReference }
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
  inventory: descriptor({ kind: 'inventory', capability: 'native.inventory.quantity.read', nativeMethod: 'getOverallQuantity',
    signature: { typeId: 'positive-short', count: 'positive-int' }, uiBlock: 'npc_check_inventory' }),
  constant: descriptor({ kind: 'constant', capability: null, nativeMethod: null, signature: { value: 'boolean' }, uiBlock: null }),
  credits: descriptor({ kind: 'credits', capability: 'native.player.credits.read', nativeMethod: 'getCredits',
    signature: { operator: 'comparison', amount: 'nonnegative-safe-integer-or-reference' }, uiBlock: 'npc_cond_player_value' }),
  'in-team': descriptor({ kind: 'in-team', capability: 'native.crew.membership.read', nativeMethod: 'isConverationPartnerInTeam',
    signature: { expected: 'boolean' }, uiBlock: 'npc_cond_flag' }),
  'at-block': descriptor({ kind: 'at-block', capability: 'native.npc.block-position.read', nativeMethod: 'isAtBlock',
    signature: { x: 'int32-or-reference', y: 'int32-or-reference', z: 'int32-or-reference' }, uiBlock: 'npc_cond_is_at_block' }),
  persistent: descriptor({ kind: 'persistent', capability: null, nativeMethod: null,
    signature: { read: 'persistent-read', operator: 'typed-comparison', value: 'typed-literal-or-reference' }, uiBlock: null }),
  observed: descriptor({ kind: 'observed', capability: null, nativeMethod: null,
    signature: { read: 'native-read', operator: 'typed-comparison', value: 'typed-literal-or-reference' }, uiBlock: null }),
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
  const reference = (value: unknown, property: string): DialogueVariableReference | null => {
    if (!record(value)) return null;
    const decoded = decodeDialogueVariableReference(value);
    for (const diagnostic of decoded.diagnostics) report(diagnostic.code, property + (diagnostic.property ? '.' + diagnostic.property : ''));
    return decoded.reference;
  };
  const integer = (value: unknown, minimum: number, maximum: number, property: string): number | DialogueVariableReference | null => {
    if (record(value)) return reference(value, property);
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
      case 'inventory': {
        const typeId = integer(input.typeId, 1, 32767, path + 'typeId'), quantity = integer(input.count, 1, 2147483647, path + 'count');
        if (typeId !== null && typeof typeId === 'object') report('INVENTORY_LITERAL_REQUIRED', path + 'typeId');
        if (quantity !== null && typeof quantity === 'object') report('INVENTORY_LITERAL_REQUIRED', path + 'count');
        return typeof typeId === 'number' && typeof quantity === 'number' ? { kind: 'inventory', typeId, count: quantity } : null;
      }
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
        const ref = reference(value, path + 'value');
        // Exhaustive leaf narrowing constructs a correlated union without any-casts.
        switch (read.kind) {
          case 'memory-number': case 'quest-step': case 'reputation': case 'cooldown-remaining': case 'stock': case 'world-number': case 'table-number':
            if (ref || typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER) {
              return { kind: 'persistent', read, operator: input.operator, value: ref ?? value as number };
            }
            break;
          case 'memory-text': case 'quest-status': case 'world-text': case 'table-text':
            if (ref || typeof value === 'string' && value.length <= 65536) return { kind: 'persistent', read, operator: input.operator, value: ref ?? value as string };
            break;
          case 'memory-exists': case 'flag': case 'cooldown-active': case 'table-exists':
            if (input.operator !== '==' && input.operator !== '~=') { report('INVALID_CONDITION_OPERATOR', path + 'operator'); return null; }
            if (ref || typeof value === 'boolean') return { kind: 'persistent', read, operator: input.operator, value: ref ?? value as boolean };
            break;
        }
        report('INVALID_PERSISTENT_COMPARISON_VALUE', path + 'value'); return null;
      }
      case 'observed': {
        const decoded = decodeDialogueValueRead(input.read);
        for (const diagnostic of decoded.diagnostics) report(diagnostic.code, path + 'read' + (diagnostic.property ? '.' + diagnostic.property : ''));
        if (!comparison(input.operator)) { report('INVALID_CONDITION_OPERATOR', path + 'operator'); return null; }
        const read = decoded.read;
        if (read === null) return null;
        const ref = reference(input.value, path + 'value');
        if (read.kind === 'conversation-state') {
          if (ref || typeof input.value === 'string' && input.value.length <= 65536) return { kind: 'observed', read, operator: input.operator, value: ref ?? input.value as string };
        } else if (read.kind === 'block-active') {
          if (input.operator !== '==' && input.operator !== '~=') { report('INVALID_CONDITION_OPERATOR', path + 'operator'); return null; }
          if (ref || typeof input.value === 'boolean') return { kind: 'observed', read, operator: input.operator, value: ref ?? input.value as boolean };
        } else if (read.kind === 'player-value') {
          if (read.property === 'creative') {
            if (input.operator !== '==' && input.operator !== '~=') { report('INVALID_CONDITION_OPERATOR', path + 'operator'); return null; }
            if (ref || typeof input.value === 'boolean') return { kind: 'observed', read: { kind: read.kind, property: read.property }, operator: input.operator, value: ref ?? input.value as boolean };
          } else if (ref || typeof input.value === 'number' && Number.isFinite(input.value) && Math.abs(input.value) <= Number.MAX_SAFE_INTEGER) {
            return { kind: 'observed', read: { kind: read.kind, property: read.property }, operator: input.operator, value: ref ?? input.value as number };
          }
        } else { report('EXPECTED_NATIVE_READ', path + 'read.kind'); return null; }
        report('INVALID_NATIVE_COMPARISON_VALUE', path + 'value'); return null;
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
      case 'inventory': return '(' + compileDialogueInventoryQuantity(condition.typeId) + ' >= ' + condition.count + ')';
      case 'constant': return String(condition.value);
      case 'persistent': {
        const compiled = compileDialoguePersistentRead(condition.read);
        for (const capability of compiled.capabilities) capabilities.add(capability);
        for (const feature of compiled.features) features.add(feature);
        return '(' + compiled.lua! + ' ' + condition.operator + ' '
          + (typeof condition.value === 'object' ? compileDialogueVariableReference(condition.value, compiled.valueType!)
            : typeof condition.value === 'string' ? luaStringLiteral(condition.value) : String(condition.value)) + ')';
      }
      case 'observed': {
        const compiled = compileDialogueValueRead(condition.read);
        for (const capability of compiled.capabilities) capabilities.add(capability);
        return '(' + compiled.lua + ' ' + condition.operator + ' '
          + (typeof condition.value === 'object' ? compileDialogueVariableReference(condition.value, compiled.valueType!)
            : typeof condition.value === 'string' ? luaStringLiteral(condition.value) : String(condition.value)) + ')';
      }
      case 'credits': return '(function() local player = dialogObject:getEntity(); '
        + 'if player == nil then error("CONDITION_PLAYER_UNAVAILABLE", 0) end; local observed = player:getCredits(); '
        + 'if type(observed) ~= "number" or observed % 1 ~= 0 or observed < 0 or observed > 9007199254740991 then error("CONDITION_CREDITS_REQUIRED", 0) end; '
        + 'return observed ' + condition.operator + ' ' + (typeof condition.amount === 'object'
          ? compileDialogueVariableReference(condition.amount, 'nonnegative-integer') : condition.amount) + ' end)()';
      case 'in-team': return '(function() ' + booleanRead('dialogObject:isConverationPartnerInTeam()')
        + 'return observed == ' + condition.expected + ' end)()';
      case 'at-block': return '(function() local classes = luajava.bindClass("java.lang.Class"); local partner = dialogObject:getConverationPartner(); '
        + 'if partner == nil or not classes.isInstance(classes:forName("org.schema.game.common.data.creature.AIPlayer"), partner) then error("CONDITION_NPC_UNAVAILABLE", 0) end; '
        + 'local creature = partner:getCreature(); if creature == nil then error("CONDITION_CREATURE_UNAVAILABLE", 0) end; local affinity = creature:getAffinity(); '
        + 'if affinity == nil or not classes.isInstance(classes:forName("org.schema.game.common.controller.SegmentController"), affinity) then error("CONDITION_AFFINITY_UNAVAILABLE", 0) end; '
        + booleanRead('dialogObject:isAtBlock(' + [condition.x, condition.y, condition.z].map(value => typeof value === 'object'
          ? compileDialogueVariableReference(value, 'int32') : String(value)).join(', ') + ')') + 'return observed end)()';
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

/** Enumerate declared references with their semantic paths; untyped/malformed predicates are not partially traversed. */
export function dialogueConditionReferences(input: DialogueCondition): { reference: DialogueVariableReference; property: string }[] {
  const decoded = decodeDialogueCondition(input);
  if (!decoded.condition) return [];
  const result: { reference: DialogueVariableReference; property: string }[] = [];
  const visit = (condition: DialogueCondition, path: string) => {
    const add = (value: number | boolean | string | DialogueVariableReference, property: string) => {
      if (typeof value === 'object') result.push({ reference: value, property: path + property });
    };
    switch (condition.kind) {
      case 'credits': add(condition.amount, 'amount'); break;
      case 'at-block': add(condition.x, 'x'); add(condition.y, 'y'); add(condition.z, 'z'); break;
      case 'persistent':
        result.push(...dialoguePersistentReadReferences(condition.read).map(item => ({ ...item, property: path + 'read.' + item.property })));
        add(condition.value, 'value'); break;
      case 'observed': add(condition.value, 'value'); break;
      case 'not': visit(condition.operand, path + 'operand.'); break;
      case 'all': case 'any': condition.operands.forEach((child, index) => visit(child, path + 'operands.' + index + '.')); break;
      default: break;
    }
  };
  visit(decoded.condition, ''); return result;
}

/** Resolve declared scopes before lowering; missing destinations do not become global fallbacks or false results. */
export function validateDialogueConditionVariables(input: DialogueCondition, conversation: ReadonlySet<string>, module: ReadonlySet<string>): DialogueConditionDiagnostic[] {
  return dialogueConditionReferences(input).filter(item => !(item.reference.scope === 'conversation' ? conversation : module).has(item.reference.name))
    .map(item => ({ code: 'UNDECLARED_VARIABLE_REFERENCE', property: item.property + '.name' }));
}

/**
 * Bridge a boolean observation to immediate native integer entry routing only.
 * An unavailable context raises; it must not be represented by the false edge.
 */
export function createDialogueConditionHook(condition: DialogueCondition, name?: string): HookDefinition {
  const compiled = compileDialogueCondition(condition);
  if (compiled.lua === null) throw new Error('INVALID_DIALOGUE_CONDITION: ' + JSON.stringify(compiled.diagnostics), { cause: { diagnostics: compiled.diagnostics } });
  let hash = 0;
  for (let i = 0; i < compiled.lua.length; i++) hash = ((hash << 5) - hash + compiled.lua.charCodeAt(i)) | 0;
  const funcName = name ?? 'conditionHook_' + Math.abs(hash);
  validateLuaIdentifier(funcName);
  // Own the declaration as well as its body: caller mutation must not change the
  // semantic metadata later consumed by the loss-averse authoring adapter.
  const owned = decodeDialogueCondition(condition).condition!;
  const containsObserved = (value: DialogueCondition): boolean => value.kind === 'observed' || value.kind === 'inventory'
    || (value.kind === 'not' && containsObserved(value.operand))
    || ((value.kind === 'all' || value.kind === 'any') && value.operands.some(containsObserved));
  const metadata = (dialogueConditionReferences(owned).length > 0 || containsObserved(owned) || compiled.capabilities.some(capability => capability.startsWith('persistence.')))
    ? [DIALOGUE_CONDITION_AUTHORING_MARKER + JSON.stringify({ origin: owned.kind === 'inventory' ? 'inventory' : 'if', condition: owned })] : [];
  return { funcName, parameterNames: [], body: [...metadata, 'if ' + compiled.lua + ' then return 0 end', 'return -1'], condition: owned };
}
