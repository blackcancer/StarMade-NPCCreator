/**
 * @fileoverview Browser-independent navigation IR and deterministic lowering.
 * This incremental IR models text, choices, native actions, predicates and
 * explicitly declared opaque effects. It is not the project file schema or an
 * effect simulator. Unknown node kinds are rejected, never treated as no-ops.
 */
import { isDialogueMenuPresentation, type DialogueMenuKind } from './DialogNode.js';
import { checkDialogGraph, DialogueGraphError } from './GraphContract.js';
import { formatArgs, luaLongComment } from '../emitter/LuaText.js';
import { createDialogueActionHook, type DialogueAction } from './DialogueActions.js';
import type { DialogueCondition } from './DialogueConditions.js';
import type { DialogueWait } from './DialogueWaits.js';
import { createDialogueWaitHook } from './DialogueWaitAuthoring.js';
import type { NativeDialogueProgram, NativeDialogueSourceSpan, DialogueDeclarationSourceSpan } from './NativeDialogueProgram.js';
import { createDialogueCustomEffectHook, DIALOGUE_CUSTOM_EFFECT_BODY_OFFSET, type DialogueCustomEffect } from './DialogueCustomEffects.js';
import { assertCompatibleHookDefinitions } from './HookContract.js';
import type { HookDefinition } from './Hook.js';
import { dialogueDiagnosticOrigin, dialogueDeclarationOrigin, type DialogueCompilationContext } from './DialogueAuthoringContext.js';
import { createDialogueConditionAuthoringHook } from './DialogueConditionAuthoring.js';
import { decodeDialoguePersistence, emitDialoguePersistenceWithSourceMap, dialoguePersistenceProperty, type DialoguePersistence } from '../db/DialoguePersistence.js';
import { DialoguePrefix } from '../emitter/DialoguePrefix.js';
import { sqlIdentifier } from '../db/SqlSchema.js';
import { compileNativeDialogue } from '../emitter/NativeDialogueEmitter.js';
import { createDialogueDisplayHook, type DialogueDisplay } from './DialogueDisplays.js';
import { createDialogueRuntimeReadHook, createDialogueBoundActionHook, decodeDialogueModuleVariables,
  emitDialogueModuleVariables, type DialogueRuntimeRead, type DialogueActionBinding, type DialogueModuleVariable } from './DialogueVariables.js';
import { validateDialogueEntry, validateDialogueDependencies } from './DialogueSemanticValidation.js';
import { decodeDialogueCampaignBundle, validateDialogueCampaignContext, type DialogueCampaignBundle } from './DialogueCampaigns.js';
import { emitCampaignRuntime } from '../db/CampaignRuntime.js';

/** Stable business IDs are independent of emitted Lua variable names. */
export interface DialogueIR {
  readonly version: 1;
  readonly name: string;
  readonly root: string;
  readonly nodes: readonly DialogueIRNode[];
  readonly persistence?: DialoguePersistence;
  readonly variables?: readonly DialogueModuleVariable[];
  readonly campaigns?: DialogueCampaignBundle;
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
  readonly wait?: DialogueWait;
  readonly customEffect?: DialogueCustomEffect;
  readonly display?: DialogueDisplay;
  readonly runtimeRead?: DialogueRuntimeRead;
  readonly bindings?: readonly DialogueActionBinding[];
  readonly reactions?: readonly { readonly code: number; readonly target: string }[];
  readonly marking?: string;
  /** Lossless authoring marker for a non-root, non-effectful menu. */
  readonly menuKind?: DialogueMenuKind;
  /** Lossless objective presentation; actual checks belong to typed conditions. */
  readonly objectiveQuestId?: string;
}

/** A property path is relative to the identified node, or to the whole IR. */
export interface DialogueDiagnostic {
  /** Optional adapter-owned provenance, separate from the semantic node identity. */
  readonly blockId?: string;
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

/** Compiler policy, not serialized business data or authoring provenance. */
export interface DialogueCompilationOptions {
  readonly sqlReads?: 'scalar/v1' | 'batch/v1';
}
/** Explicit editor/CLI policy; immutable and never inferred from imported Lua. */
export const DIALOGUE_SQL_READ_BATCH_OPTIONS = Object.freeze({ sqlReads: 'batch/v1' as const });

/** One symbol plan serves validation and lowering; authored function identities are never rewritten. */
function nativeIds(nodes: readonly DialogueIRNode[]): Map<string, string> {
  // Both callers pass canonical declarations; do not allocate and sort them twice.
  return new Map(nodes.map((node, index) => [node.id, `entry_${index}`]));
}

/** Select the same closed hook factory and exact emitted name on both compiler passes. */
function nativeHook(node: DialogueIRNode, root: string, ids: ReadonlyMap<string, string>): HookDefinition | null {
  const variable = ids.get(node.id)!;
  if (node.wait) return createDialogueWaitHook(node.wait, 'wait_' + variable);
  if (node.runtimeRead) return createDialogueRuntimeReadHook(node.runtimeRead);
  if (node.action) return node.bindings ? createDialogueBoundActionHook(node.action, node.bindings) : createDialogueActionHook(node.action);
  if (node.customEffect) return createDialogueCustomEffectHook(node.customEffect);
  if (node.condition) return node.id === root
    ? createDialogueConditionAuthoringHook(node.condition, 'greeting', 'condition_' + variable)
    : createDialogueConditionAuthoringHook(node.condition, node.condition.kind === 'inventory' ? 'inventory' : 'if', 'condition_' + variable);
  if (node.display) {
    const target = ids.get(node.display.target)!;
    return createDialogueDisplayHook({ ...node.display, target }, target, 'liveValueHook_' + variable);
  }
  return null;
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
  checkFields(ir, ['version', 'name', 'root', 'nodes', 'persistence', 'variables', 'campaigns'], null, '');
  const moduleVariables = decodeDialogueModuleVariables(ir.variables ?? []);
  for (const diagnostic of moduleVariables.diagnostics) report(diagnostic.code, null, 'variables' + (diagnostic.property ? '.' + diagnostic.property : ''));
  let persistence: DialoguePersistence | null = null;
  if (ir.persistence !== undefined) {
    const decoded = decodeDialoguePersistence(ir.persistence);
    persistence = decoded.persistence;
    for (const diagnostic of decoded.diagnostics) report(diagnostic.code, null,
      dialoguePersistenceProperty(diagnostic.property));
  }
  const campaignActions = ir.nodes.flatMap(node => node.action?.kind === 'campaign-transition' ? [{ nodeId: node.id, action: node.action }] : []);
  if (ir.campaigns !== undefined) {
    const decoded = decodeDialogueCampaignBundle(ir.campaigns);
    for (const issue of decoded.diagnostics) report(issue.code, null, 'campaigns' + (issue.property ? '.' + issue.property : ''));
    if (decoded.bundle) for (const issue of validateDialogueCampaignContext(decoded.bundle, persistence, campaignActions)) report(issue.code, issue.nodeId, issue.property);
  } else for (const { nodeId } of campaignActions) report('CAMPAIGN_DECLARATION_REQUIRED', nodeId, 'action.questId');
  if (ir.version !== 1) report('UNSUPPORTED_IR_VERSION', null, 'version');
  if (typeof ir.name !== 'string' || ir.name.length === 0) report('INVALID_SCRIPT_NAME', null, 'name');
  const nodes = new Map<string, DialogueIRNode>();
  const displayTargets = new Set(ir.nodes.filter(node => node.display).map(node => node.display!.target));
  for (const node of ir.nodes) {
    checkFields(node, ['id', 'kind', 'text', 'duration', 'choices', 'action', 'condition', 'wait', 'customEffect', 'display', 'runtimeRead', 'bindings', 'reactions', 'marking', 'menuKind', 'objectiveQuestId'], node.id, '');
    if (typeof node.id !== 'string' || node.id.length === 0) report('INVALID_NODE_ID', null, 'id');
    if (nodes.has(node.id)) report('DUPLICATE_NODE', node.id, 'id');
    nodes.set(node.id, node);
    if (node.kind !== 'text') report('UNSUPPORTED_NODE_KIND', node.id, 'kind');
    if (typeof node.text !== 'string') report('INVALID_TEXT', node.id, 'text');
    else if (!displayTargets.has(node.id)) checkFormat(node.text, node.id, 'text');
    if (!Number.isSafeInteger(node.duration) || node.duration < 0) report('INVALID_DURATION', node.id, 'duration');
    if (node.menuKind !== undefined && !isDialogueMenuPresentation(node.menuKind, node.id === ir.root,
      Boolean(node.action || node.condition || node.wait || node.customEffect || node.display || node.runtimeRead), node.choices.map(choice => choice.label))) {
      report('INVALID_MENU_PRESENTATION', node.id, 'menuKind');
    }
    node.choices.forEach((choice, i) => {
      checkFields(choice, ['label', 'target'], node.id, `choices.${i}.`);
      if (typeof choice.label !== 'string') report('INVALID_CHOICE_LABEL', node.id, `choices.${i}.label`);
      else checkFormat(choice.label, node.id, `choices.${i}.label`);
    });
    if (node.marking !== undefined && typeof node.marking !== 'string') report('INVALID_MARKING', node.id, 'marking');
    if (node.objectiveQuestId !== undefined && (typeof node.objectiveQuestId !== 'string' || node.objectiveQuestId.length > 512))
      report('INVALID_OBJECTIVE_PRESENTATION', node.id, 'objectiveQuestId');
    diagnostics.push(...validateDialogueEntry(node, persistence));
    if (!node.action && !node.condition && !node.wait && !node.customEffect && !node.display && !node.runtimeRead && node.reactions?.length) report('REACTIONS_WITHOUT_ACTION', node.id, 'reactions');
    node.reactions?.forEach((reaction, i) => checkFields(reaction, ['code', 'target'], node.id, `reactions.${i}.`));
  }
  if (!nodes.has(ir.root)) report('UNKNOWN_ROOT', null, 'root');
  for (const node of ir.nodes) node.choices.forEach((choice, i) => {
    if (!nodes.has(choice.target)) report('UNKNOWN_TARGET', node.id, `choices.${i}.target`);
  });
  for (const node of ir.nodes) node.reactions?.forEach((reaction, i) => {
    if (!nodes.has(reaction.target)) report('UNKNOWN_TARGET', node.id, `reactions.${i}.target`);
  });
  const variables = new Set(ir.nodes.filter(node => node.runtimeRead).map(node => node.runtimeRead!.variable));
  const moduleNames = new Set((moduleVariables.variables ?? []).map(variable => variable.name));
  const dependencies = validateDialogueDependencies(ir.nodes, variables, moduleNames);
  diagnostics.push(...dependencies.diagnostics);
  if (diagnostics.length) return diagnostics;
  // Custom source can refer to authored global function names; never silently
  // rename it. Check cross-family collisions before the native emitter runs.
  const definitions = new Map<string, HookDefinition>();
  const declarations = [...ir.nodes].sort((a, b) => a.id < b.id ? -1 : 1);
  const symbols = nativeIds(declarations);
  for (const node of declarations) {
    const hook = nativeHook(node, ir.root, symbols);
    if (hook) {
      if (moduleNames.has(hook.funcName)) report('CONFLICTING_MODULE_NAME', node.id, 'variables');
      const previous = definitions.get(hook.funcName);
      if (previous) {
        try { assertCompatibleHookDefinitions(previous, hook); }
        catch { report('CONFLICTING_HOOK_DEFINITION', node.id,
          node.customEffect ? 'customEffect.name' : node.condition ? 'condition' : node.display ? 'display' : node.runtimeRead ? 'runtimeRead' : 'action'); }
      }
      definitions.set(hook.funcName, hook);
    }
  }
  if (diagnostics.length) return diagnostics;
  // Reuse the qualified integer/cycle/marking checks with compiler-owned names.
  const ids = symbols;
  const graph = checkDialogGraph(ir.nodes.map(node => ({ id: ids.get(node.id)!, text: node.text, duration: node.duration,
      marking: node.marking, hook: node.action?.kind ?? node.condition?.kind ?? node.customEffect?.name ?? (node.wait ? 'bounded-wait' : node.display ? 'live-display' : node.runtimeRead ? 'runtime-read' : undefined),
      choices: node.choices.map(choice => ({ ...choice, target: ids.get(choice.target)! })),
      reactions: (node.reactions ?? []).map(reaction => ({ ...reaction, target: ids.get(reaction.target)! })),
    })), ids.get(ir.root)!);
  if (graph instanceof DialogueGraphError) {
    // Root, IDs and targets were checked above. Every closed graph failure
    // therefore owns one of these compiler symbols, never an arbitrary node.
    const businessIds = new Map([...ids].map(([businessId, nativeId]) => [nativeId, businessId]));
    report(graph.code, businessIds.get(graph.nodeId!)!, graph.property);
    return diagnostics;
  }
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
 * Compile validated IR directly to the shared native lowering model.
 * No fluent authoring objects, duplicate Lua renderer or shared mutable context.
 * @returns Lua or blocking diagnostics, with stable-ID construction source spans.
 * @example compileDialogue({ version: 1, name: 'hello', root: 'greeting', nodes:
 * [{ id: 'greeting', kind: 'text', text: 'Hello', duration: 0, choices: [] }] });
 */
export function compileDialogue(ir: DialogueIR, context: DialogueCompilationContext = {}, options: DialogueCompilationOptions = {}): {
  lua: string | null;
  diagnostics: DialogueDiagnostic[];
  sourceMap: DialogueSourceSpan[];
  declarationSourceMap: DialogueDeclarationSourceSpan[];
} {
  const sqlReads = options.sqlReads === undefined ? 'scalar/v1' : options.sqlReads;
  if (!['scalar/v1', 'batch/v1'].includes(sqlReads)) return { lua: null, sourceMap: [], declarationSourceMap: [],
    diagnostics: [dialogueDiagnosticOrigin({ severity: 'error', code: 'UNSUPPORTED_SQL_READ_PROFILE', nodeId: null, property: 'compilation.sqlReads' }, context)] };
  const diagnostics = validateDialogue(ir).map(diagnostic => dialogueDiagnosticOrigin(diagnostic, context));
  if (diagnostics.length) return { lua: null, diagnostics, sourceMap: [], declarationSourceMap: [] };
  const sorted = [...ir.nodes].sort((a, b) => a.id < b.id ? -1 : 1);
  const ids = nativeIds(sorted);
  const entries = new Map(sorted.map(node => [node.id, node]));
  const hooks = new Map(sorted.map(node => [node.id, nativeHook(node, ir.root, ids)]));
  // Preserve the established root-first traversal and authored choice/result
  // ordering. Symbol allocation alone follows stable business IDs.
  const ordered: DialogueIRNode[] = [], visited = new Set<string>(), pending = [ir.root];
  while (pending.length) {
    const id = pending.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const node = entries.get(id)!; ordered.push(node);
    for (let i = (node.reactions?.length ?? 0) - 1; i >= 0; i--) pending.push(node.reactions![i].target);
    for (let i = node.choices.length - 1; i >= 0; i--) pending.push(node.choices[i].target);
  }
  const declarations = new DialoguePrefix([luaLongComment(`  NPC dialog script: ${ir.name}\n  Generated by StarMade-NPCCreator\n  Script name: ${ir.name}`), '']);
  if (ir.variables?.length) {
    declarations.append(['-- User variables']);
    const variables = decodeDialogueModuleVariables(ir.variables).variables!;
    emitDialogueModuleVariables(variables).forEach((line, index) => {
      const sourceIndex = ir.variables!.findIndex(variable => variable.name === variables[index].name);
      const path = 'variables.' + index;
      declarations.append([line], [path + '.name', path + '.scope', path + '.value'],
        dialogueDeclarationOrigin('variables.' + sourceIndex, context.declarationOrigins));
    });
    declarations.append(['']);
  }
  if (ir.persistence) {
    const storage = emitDialoguePersistenceWithSourceMap(ir.persistence, 'canonical', sqlReads === 'batch/v1');
    const canonical = decodeDialoguePersistence(ir.persistence).persistence!;
    const origins = new Map([...(context.declarationOrigins ?? [])].filter(([path]) =>
      !/^persistence\.(tables|features)\.\d+(?:\.|$)/.test(path)));
    // Canonical map paths remain stable under declaration reordering; source
    // block owners still resolve against the caller's original input positions.
    canonical.tables.forEach((table, index) => {
      const sourceIndex = ir.persistence!.tables.findIndex(raw => sqlIdentifier(raw.name).slice(1, -1) === table.name);
      for (const field of ['name', 'columns']) {
        const owner = dialogueDeclarationOrigin('persistence.tables.' + sourceIndex + '.' + field, context.declarationOrigins);
        if (owner !== undefined) origins.set('persistence.tables.' + index + '.' + field, owner);
      }
    });
    canonical.features.forEach((feature, index) => {
      const owner = dialogueDeclarationOrigin('persistence.features.' + ir.persistence!.features.indexOf(feature), context.declarationOrigins);
      if (owner !== undefined) origins.set('persistence.features.' + index, owner);
    });
    declarations.compose(storage.lines, storage.fragments, origins);
    declarations.append(['']);
  }
  if (ir.campaigns) declarations.append([emitCampaignRuntime(ir.campaigns), ''], ['campaigns'], dialogueDeclarationOrigin('campaigns', context.declarationOrigins));
  const liveTargets = new Set(sorted.filter(node => node.display).map(node => node.display!.target));
  const program: NativeDialogueProgram = { presentation: 'fluent', ...declarations, rootVar: ids.get(ir.root)!,
    runtimeVariables: new Set(sorted.filter(node => node.runtimeRead).map(node => node.runtimeRead!.variable)),
    persistence: ir.persistence, campaigns: ir.campaigns, moduleVariables: new Set((ir.variables ?? []).map(variable => variable.name)),
    validateLiveValues: liveTargets.size > 0,
    hooks: ordered.flatMap(node => {
      const hook = hooks.get(node.id);
      return hook ? [{ ...hook, resultType: 'integer' as const, sourceKind: hook.opaque ? 'opaque' as const : 'generated' as const }] : [];
    }),
    nodes: ordered.map(node => {
      const hook = hooks.get(node.id);
      const origin = context.origins?.get(node.id);
      return { varName: ids.get(node.id)!, text: node.text, ms: node.duration, marking: node.marking ?? null,
        action: hook?.action, condition: hook?.condition, wait: hook?.wait, customEffect: hook?.customEffect,
        display: hook?.display, runtimeRead: hook?.runtimeRead, bindings: hook?.bindings,
        ...(origin ? { blockId: origin.blockId, blockIdAliases: origin.aliases } : {}),
        hook: hook?.funcName, hookArguments: hook?.params,
        ...(node.menuKind === undefined ? {} : { menuKind: node.menuKind }),
        ...(node.objectiveQuestId === undefined ? {} : { objectiveQuestId: node.objectiveQuestId }),
        ...(liveTargets.has(node.id) ? { liveTemplate: node.text } : {}),
        ...(hook?.display === undefined ? {} : { liveDisplay: hook.display.target }),
        reactions: (node.reactions ?? []).map(reaction => ({ code: reaction.code, target: ids.get(reaction.target)! })),
        choices: node.choices.map((choice, index) => ({ label: choice.label, targetVarName: ids.get(choice.target)!,
          ...(origin?.choices?.[index] ? { blockId: origin.choices[index] } : {}) })),
      };
    }),
  };
  const { lua, sourceMap: nativeSpans, declarationSourceMap } = compileNativeDialogue(program);
  const businessIds = new Map(sorted.map(node => [ids.get(node.id)!, node.id]));
  // Positions are recorded during emission, never recovered by parsing authored
  // comments or hook bodies. Only compiler-owned symbols become business IDs.
  const conditionIds = new Set(sorted.filter(node => node.condition).map(node => ids.get(node.id)!));
  const waitIds = new Set(sorted.filter(node => node.wait).map(node => ids.get(node.id)!));
  const customIds = new Set(sorted.filter(node => node.customEffect).map(node => ids.get(node.id)!));
  const displayIds = new Set(sorted.filter(node => node.display).map(node => ids.get(node.id)!));
  const runtimeReadIds = new Set(sorted.filter(node => node.runtimeRead).map(node => ids.get(node.id)!));
  const sourceMap = nativeSpans.map(span => {
    const entry = waitIds.has(span.nodeId) ? 'wait' : conditionIds.has(span.nodeId) ? 'condition' : customIds.has(span.nodeId) ? 'customEffect' : displayIds.has(span.nodeId) ? 'display' : runtimeReadIds.has(span.nodeId) ? 'runtimeRead' : 'action';
    const body = span.property.startsWith('hook.body.') ? Number(span.property.slice('hook.body.'.length)) : null;
    // All conditions use the canonical authoring hook with its one-line marker.
    const offset = customIds.has(span.nodeId) ? DIALOGUE_CUSTOM_EFFECT_BODY_OFFSET : conditionIds.has(span.nodeId) || waitIds.has(span.nodeId) ? 1 : 0;
    return { ...span, nodeId: businessIds.get(span.nodeId)!,
      property: span.property === 'hook' ? entry : body !== null ? body < offset ? entry
        : entry + '.body.' + (body - offset) : span.property, line: span.start.line };
  });
  return { lua, diagnostics, sourceMap, declarationSourceMap };
}
