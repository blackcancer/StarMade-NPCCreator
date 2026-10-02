/**
 * @fileoverview Browser-independent navigation IR and deterministic lowering.
 * This incremental IR models text, choices, native actions, predicates and
 * explicitly declared opaque effects. It is not the project file schema or an
 * effect simulator. Unknown node kinds are rejected, never treated as no-ops.
 */
import { DialogNode, isDialogueMenuPresentation, type DialogueMenuKind } from './DialogNode.js';
import { ScriptDefinition } from './ScriptDefinition.js';
import { QUALIFIED_LUA_LOCAL_LIMIT, validateDialogGraph } from './GraphContract.js';
import { formatArgs } from '../emitter/LuaText.js';
import { createDialogueActionHook, dialogueActionContract, type DialogueAction, type DialogueNativeActionContract } from './DialogueActions.js';
import { decodeDialogueAction } from './DialogueActionInput.js';
import { createDialogueConditionHook, decodeDialogueCondition, validateDialogueConditionPersistence, DIALOGUE_CONDITION_ROUTING, type DialogueCondition } from './DialogueConditions.js';
import type { NativeDialogueSourceSpan } from './NativeDialogueProgram.js';
import { createDialogueCustomEffectHook, decodeDialogueCustomEffect, type DialogueCustomEffect } from './DialogueCustomEffects.js';
import { assertCompatibleHookDefinitions } from './HookContract.js';
import type { HookDefinition } from './Hook.js';
import { decodeDialoguePersistence, emitDialoguePersistence, dialoguePersistenceProperty, type DialoguePersistence } from '../db/DialoguePersistence.js';
import { lowerScriptDefinition } from '../emitter/ScriptDefinitionLowering.js';
import { compileNativeDialogue } from '../emitter/NativeDialogueEmitter.js';
import { isDialogueQuestActionKind, decodeDialogueQuestAction, dialogueQuestActionFeatures, validateDialogueQuestActionScope } from './DialogueQuestActions.js';
import { isDialoguePersistentMutationKind, decodeDialoguePersistentMutation, validateDialoguePersistentMutationPersistence } from './DialoguePersistentMutations.js';

/** Stable business IDs are independent of emitted Lua variable names. */
export interface DialogueIR {
  readonly version: 1;
  readonly name: string;
  readonly root: string;
  readonly nodes: readonly DialogueIRNode[];
  readonly persistence?: DialoguePersistence;
}

/** Player choices preserve authored order; declaration order has no meaning. */
export interface DialogueIRNode {
  readonly id: string;
  readonly kind: 'text';
  readonly text: string;
  readonly duration: number;
  readonly choices: readonly { readonly label: string; readonly target: string }[];
  readonly action?: DialogueAction;
  readonly condition?: DialogueCondition;
  readonly customEffect?: DialogueCustomEffect;
  readonly reactions?: readonly { readonly code: number; readonly target: string }[];
  readonly marking?: string;
  /** Lossless authoring marker for a non-root, non-effectful menu. */
  readonly menuKind?: DialogueMenuKind;
}

/** A property path is relative to the identified node, or to the whole IR. */
export interface DialogueDiagnostic {
  readonly severity: 'error';
  readonly code: string;
  readonly nodeId: string | null;
  readonly property: string;
}

/** Stable business ID and property mapped to a generated construction span. */
export interface DialogueSourceSpan extends NativeDialogueSourceSpan {
  /** Compatibility shorthand for start.line. */
  readonly line: number;
}

/**
 * Check a typed in-memory IR without mutation or I/O. JSON decoding belongs to
 * the project adapter; this API does not claim to decode arbitrary unknown data.
 * @returns Blocking diagnostics; an empty list permits qualified compilation.
 */
export function validateDialogue(ir: DialogueIR): DialogueDiagnostic[] {
  const diagnostics: DialogueDiagnostic[] = [];
  const report = (code: string, nodeId: string | null, property: string) => {
    diagnostics.push({ severity: 'error', code, nodeId, property });
  };
  const checkFormat = (text: string, nodeId: string, property: string) => {
    try { formatArgs(text); }
    catch { report('NATIVE_PLACEHOLDER_LIMIT', nodeId, property); }
  };
  const checkFields = (value: object, allowed: readonly string[], nodeId: string | null, prefix: string) => {
    for (const key of Object.keys(value)) if (!allowed.includes(key)) report('UNSUPPORTED_PROPERTY', nodeId, prefix + key);
  };
  checkFields(ir, ['version', 'name', 'root', 'nodes', 'persistence'], null, '');
  let persistence: DialoguePersistence | null = null;
  if (ir.persistence !== undefined) {
    const decoded = decodeDialoguePersistence(ir.persistence);
    persistence = decoded.persistence;
    for (const diagnostic of decoded.diagnostics) report(diagnostic.code, null,
      dialoguePersistenceProperty(diagnostic.property));
  }
  if (ir.version !== 1) report('UNSUPPORTED_IR_VERSION', null, 'version');
  if (typeof ir.name !== 'string' || ir.name.length === 0) report('INVALID_SCRIPT_NAME', null, 'name');
  const nodes = new Map<string, DialogueIRNode>();
  for (const node of ir.nodes) {
    checkFields(node, ['id', 'kind', 'text', 'duration', 'choices', 'action', 'condition', 'customEffect', 'reactions', 'marking', 'menuKind'], node.id, '');
    if (typeof node.id !== 'string' || node.id.length === 0) report('INVALID_NODE_ID', null, 'id');
    if (nodes.has(node.id)) report('DUPLICATE_NODE', node.id, 'id');
    nodes.set(node.id, node);
    if (node.kind !== 'text') report('UNSUPPORTED_NODE_KIND', node.id, 'kind');
    if (typeof node.text !== 'string') report('INVALID_TEXT', node.id, 'text');
    else checkFormat(node.text, node.id, 'text');
    if (!Number.isSafeInteger(node.duration) || node.duration < 0) report('INVALID_DURATION', node.id, 'duration');
    if (node.menuKind !== undefined && !isDialogueMenuPresentation(node.menuKind, node.id === ir.root,
      Boolean(node.action || node.condition || node.customEffect), node.choices.map(choice => choice.label))) {
      report('INVALID_MENU_PRESENTATION', node.id, 'menuKind');
    }
    node.choices.forEach((choice, i) => {
      checkFields(choice, ['label', 'target'], node.id, `choices.${i}.`);
      if (typeof choice.label !== 'string') report('INVALID_CHOICE_LABEL', node.id, `choices.${i}.label`);
      else checkFormat(choice.label, node.id, `choices.${i}.label`);
    });
    if (node.marking !== undefined && typeof node.marking !== 'string') report('INVALID_MARKING', node.id, 'marking');
    if (node.action && node.condition !== undefined) report('CONFLICTING_ENTRY_SEMANTICS', node.id, 'condition');
    if (node.customEffect !== undefined) {
      if (node.action || node.condition !== undefined) report('CONFLICTING_ENTRY_SEMANTICS', node.id, 'customEffect');
      const decoded = decodeDialogueCustomEffect(node.customEffect);
      for (const diagnostic of decoded.diagnostics) report(diagnostic.code, node.id,
        'customEffect' + (diagnostic.property ? '.' + diagnostic.property : ''));
      if (decoded.effect) {
        const expected = decoded.effect.contract.results.map(result => result.code);
        const codes = (node.reactions ?? []).map(reaction => reaction.code);
        if (expected.some(code => !codes.includes(code)) || codes.some(code => !expected.includes(code))) report('INCOMPLETE_CUSTOM_RESULTS', node.id, 'reactions');
      }
    }
    if (node.condition !== undefined) {
      const decoded = decodeDialogueCondition(node.condition);
      for (const diagnostic of decoded.diagnostics) report(diagnostic.code, node.id,
        'condition' + (diagnostic.property ? '.' + diagnostic.property : ''));
      if (decoded.condition !== null) for (const diagnostic of validateDialogueConditionPersistence(decoded.condition, persistence)) {
        report(diagnostic.code, node.id, diagnostic.property.startsWith('persistence') ? diagnostic.property : 'condition.' + diagnostic.property);
      }
      const codes = (node.reactions ?? []).map(reaction => reaction.code);
      if (DIALOGUE_CONDITION_ROUTING.results.some(code => !codes.includes(code))
          || codes.some(code => !DIALOGUE_CONDITION_ROUTING.results.includes(code))) report('INCOMPLETE_CONDITION_RESULTS', node.id, 'reactions');
    }
    if (node.action) {
      const decoded = decodeDialogueAction(node.action, Number.MAX_SAFE_INTEGER);
      for (const diagnostic of decoded.diagnostics) report(diagnostic.code.startsWith('EXPECTED_')
        ? 'INVALID_ACTION_ARGUMENT' : diagnostic.code, node.id, 'action.' + diagnostic.property);
      if (decoded.action && isDialogueQuestActionKind(decoded.action.kind)) {
        const quest = decodeDialogueQuestAction(decoded.action).action!;
        if (!persistence) report('PERSISTENCE_REQUIRED', node.id, 'persistence');
        else {
          for (const feature of dialogueQuestActionFeatures(quest)) if (!persistence.features.includes(feature)) {
            report('PERSISTENCE_FEATURE_REQUIRED', node.id, 'persistence.features');
          }
          for (const diagnostic of validateDialogueQuestActionScope(quest, persistence.scope)) report(diagnostic.code, node.id, 'action.' + diagnostic.property);
        }
      }
      if (decoded.action && isDialoguePersistentMutationKind(decoded.action.kind)) {
        const mutation = decodeDialoguePersistentMutation(decoded.action).action!;
        for (const diagnostic of validateDialoguePersistentMutationPersistence(mutation, persistence)) {
          report(diagnostic.code, node.id, diagnostic.property.startsWith('persistence') ? diagnostic.property : 'action.' + diagnostic.property);
        }
      }
      try {
        const contract: DialogueNativeActionContract = dialogueActionContract(node.action.kind);
        const codes = (node.reactions ?? []).map(reaction => reaction.code);
        if (contract.results.some(code => !codes.includes(code)) || codes.some(code => !contract.results.includes(code))) {
          report('INCOMPLETE_ACTION_RESULTS', node.id, 'reactions');
        }
      } catch { /* the data-only decoder already reports unsupported action kinds */ }
    } else if (!node.condition && !node.customEffect && node.reactions?.length) report('REACTIONS_WITHOUT_ACTION', node.id, 'reactions');
    node.reactions?.forEach((reaction, i) => checkFields(reaction, ['code', 'target'], node.id, `reactions.${i}.`));
  }
  if (!nodes.has(ir.root)) report('UNKNOWN_ROOT', null, 'root');
  for (const node of ir.nodes) node.choices.forEach((choice, i) => {
    if (!nodes.has(choice.target)) report('UNKNOWN_TARGET', node.id, `choices.${i}.target`);
  });
  for (const node of ir.nodes) node.reactions?.forEach((reaction, i) => {
    if (!nodes.has(reaction.target)) report('UNKNOWN_TARGET', node.id, `reactions.${i}.target`);
  });
  if (ir.nodes.length + 4 + ir.nodes.filter(node => node.action || node.condition || node.customEffect).length > QUALIFIED_LUA_LOCAL_LIMIT) report('NATIVE_CREATE_LOCAL_LIMIT', null, 'nodes');
  if (diagnostics.length) return diagnostics;
  // Custom source can refer to authored global function names; never silently
  // rename it. Check cross-family collisions before the native emitter runs.
  const definitions = new Map<string, HookDefinition>();
  const declarations = [...ir.nodes].sort((a, b) => a.id < b.id ? -1 : 1);
  for (const [index, node] of declarations.entries()) {
    const hook = node.customEffect ? createDialogueCustomEffectHook(node.customEffect)
      : node.action ? createDialogueActionHook(node.action)
      : node.condition ? createDialogueConditionHook(node.condition, `condition_entry_${index}`) : null;
    if (hook) {
      const previous = definitions.get(hook.funcName);
      if (previous) {
        try { assertCompatibleHookDefinitions(previous, hook); }
        catch { report('CONFLICTING_HOOK_DEFINITION', node.id,
          node.customEffect ? 'customEffect.name' : node.condition ? 'condition' : 'action'); }
      }
      definitions.set(hook.funcName, hook);
    }
  }
  if (diagnostics.length) return diagnostics;
  // Reuse the qualified integer/cycle/marking checks with compiler-owned names.
  const ids = new Map(ir.nodes.map((node, i) => [node.id, `entry_${i}`]));
  try {
    validateDialogGraph(ir.nodes.map(node => ({ id: ids.get(node.id)!, text: node.text, duration: node.duration,
      marking: node.marking, hook: node.action?.kind ?? node.condition?.kind ?? node.customEffect?.name,
      choices: node.choices.map(choice => ({ ...choice, target: ids.get(choice.target)! })),
      reactions: (node.reactions ?? []).map(reaction => ({ ...reaction, target: ids.get(reaction.target)! })),
    })), ids.get(ir.root)!);
  } catch { report('INVALID_REACTION_GRAPH', null, 'nodes'); return diagnostics; }
  const visited = new Set<string>();
  const pending = [ir.root];
  while (pending.length) {
    const id = pending.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    pending.push(...nodes.get(id)!.choices.map(choice => choice.target));
    pending.push(...(nodes.get(id)!.reactions ?? []).map(reaction => reaction.target));
  }
  for (const node of ir.nodes) if (!visited.has(node.id)) report('UNREACHABLE_NODE', node.id, 'id');
  return diagnostics;
}

/**
 * Compile supported IR through the existing qualified API Lua backend.
 * No duplicate Lua generator or shared mutable compilation context is created.
 * @returns Lua or blocking diagnostics, with stable-ID construction source spans.
 * @example compileDialogue({ version: 1, name: 'hello', root: 'greeting', nodes:
 * [{ id: 'greeting', kind: 'text', text: 'Hello', duration: 0, choices: [] }] });
 */
export function compileDialogue(ir: DialogueIR): {
  lua: string | null;
  diagnostics: DialogueDiagnostic[];
  sourceMap: DialogueSourceSpan[];
} {
  const diagnostics = validateDialogue(ir);
  if (diagnostics.length) return { lua: null, diagnostics, sourceMap: [] };
  const sorted = [...ir.nodes].sort((a, b) => a.id < b.id ? -1 : 1);
  const nodes = new Map(sorted.map((node, i) => [node.id, new DialogNode(`entry_${i}`, node.text, node.duration)]));
  for (const node of sorted) for (const choice of node.choices) {
    nodes.get(node.id)!.addChoice(choice.label, nodes.get(choice.target)!);
  }
  for (const node of sorted) {
    const lowered = nodes.get(node.id)!;
    if (node.action) lowered.setHook(createDialogueActionHook(node.action));
    if (node.condition) lowered.setHook(createDialogueConditionHook(node.condition, 'condition_' + lowered.varName));
    if (node.customEffect) lowered.setHook(createDialogueCustomEffectHook(node.customEffect));
    if (node.marking !== undefined) lowered.setMarking(node.marking);
    if (node.menuKind !== undefined) lowered.setMenuKind(node.menuKind);
    for (const reaction of node.reactions ?? []) lowered.addReaction(reaction.code, nodes.get(reaction.target)!);
  }
  const script = new ScriptDefinition({ name: ir.name });
  script.root = nodes.get(ir.root)!;
  const program = lowerScriptDefinition(script, ir.persistence);
  const { lua, sourceMap: nativeSpans } = compileNativeDialogue(ir.persistence
    ? { ...program, prefix: [...program.prefix, ...emitDialoguePersistence(ir.persistence), ''] } : program);
  const businessIds = new Map(sorted.map(node => [nodes.get(node.id)!.varName, node.id]));
  // Positions are recorded during emission, never recovered by parsing authored
  // comments or hook bodies. Only compiler-owned symbols become business IDs.
  const conditionIds = new Set(sorted.filter(node => node.condition).map(node => nodes.get(node.id)!.varName));
  const customIds = new Set(sorted.filter(node => node.customEffect).map(node => nodes.get(node.id)!.varName));
  const sourceMap = nativeSpans.map(span => {
    const entry = conditionIds.has(span.nodeId) ? 'condition' : customIds.has(span.nodeId) ? 'customEffect' : 'action';
    return { ...span, nodeId: businessIds.get(span.nodeId)!,
      property: span.property === 'hook' ? entry : span.property.startsWith('hook.body.')
        ? customIds.has(span.nodeId) ? Number(span.property.slice('hook.body.'.length)) === 0 ? 'customEffect'
          : 'customEffect.body.' + (Number(span.property.slice('hook.body.'.length)) - 1)
          : span.property.replace('hook.body.', entry + '.body.') : span.property, line: span.start.line };
  });
  return { lua, diagnostics, sourceMap };
}
