/** @fileoverview Loss-averse adapters for the incrementally supported IR subset. */
import { DialogNode } from './DialogNode.js';
import type { ScriptDefinition } from './ScriptDefinition.js';
import type { HookDefinition } from './Hook.js';
import { createDialogueActionHook, type DialogueAction } from './DialogueActions.js';
import { decodeDialogueAction } from './DialogueActionInput.js';
import { createDialogueConditionHook, decodeDialogueCondition, type DialogueCondition } from './DialogueConditions.js';
import { createDialogueConditionAuthoringHook, readDialogueConditionAuthoringHook } from './DialogueConditionAuthoring.js';
import { createDialogueCustomEffectHook, decodeDialogueCustomEffect, type DialogueCustomEffect } from './DialogueCustomEffects.js';
import { assertCompatibleHookDefinitions, validateHookDefinition, validateHookArguments } from './HookContract.js';
import { validateDialogue, type DialogueIR, type DialogueIRNode, type DialogueDiagnostic } from './DialogueIR.js';
import { decodeDialoguePersistence, dialoguePersistenceFromVisual, dialoguePersistenceProperty, type DialoguePersistence } from '../db/DialoguePersistence.js';
import type { PersistenceScope } from '../db/PersistenceScope.js';
import { isDialogueQuestActionKind } from './DialogueQuestActions.js';
import { matchesDialogueQuestAuthoringHook } from './DialogueQuestAuthoring.js';

interface VisualHook {
  readonly body: readonly string[];
  readonly parameterNames?: readonly string[];
  readonly action?: DialogueAction;
  readonly condition?: DialogueCondition;
  readonly customEffect?: DialogueCustomEffect;
  readonly disabled?: boolean;
  readonly comment?: string | null;
}
interface VisualNode {
  readonly menuKind?: DialogueIRNode['menuKind'];
  readonly varName: string;
  readonly text: string;
  readonly ms: number;
  readonly hook: string | null;
  readonly hookArguments?: readonly string[];
  /** Attachment-owned semantics; shared function definitions cannot own literals. */
  readonly action?: DialogueAction;
  readonly condition?: DialogueCondition;
  readonly customEffect?: DialogueCustomEffect;
  readonly choices: readonly { label: string; targetVarName: string; disabled?: boolean }[];
  readonly reactions: readonly { code: number; target: string }[];
  readonly comment?: string | null;
  readonly disabled?: boolean;
}
/** Read-only structural port; importing this adapter needs neither DOM nor Blockly. */
export interface DialogueGeneratorInput {
  readonly rootVar: string;
  readonly nodes: readonly VisualNode[];
  readonly hooks: ReadonlyMap<string, VisualHook | readonly string[]>;
  readonly dbTables: ReadonlyMap<string, unknown>;
  readonly luaVars: readonly unknown[];
  readonly runtimeVariables: ReadonlySet<string>;
  readonly usesHsqlMemory?: boolean;
  readonly usesQuestTable?: boolean;
  readonly usesQuestEffects?: boolean;
  readonly usesReputation?: boolean;
  readonly usesCooldowns?: boolean;
  readonly usesShopStock?: boolean;
  readonly usesStockPurchases?: boolean;
  readonly usesPaidActivations?: boolean;
  readonly usesWorldState?: boolean;
}
export interface DialogueAdapterResult {
  readonly ir: DialogueIR | null;
  readonly diagnostics: DialogueDiagnostic[];
}

function reporter(diagnostics: DialogueDiagnostic[]) {
  return (nodeId: string | null, property: string) => diagnostics.push({
    severity: 'error', code: 'UNSUPPORTED_ADAPTER_FEATURE', nodeId, property,
  });
}

/** Require an explicit declaration and check it against the canonical body. */
function semanticsForHook(hook: HookDefinition, nodeId: string | null, diagnostics: DialogueDiagnostic[]):
  { action?: DialogueAction; condition?: DialogueCondition; customEffect?: DialogueCustomEffect } | undefined {
  const reject = reporter(diagnostics);
  if ([hook.action, hook.condition, hook.customEffect].filter(declaration => declaration !== undefined).length !== 1
      || (hook.opaque && !hook.customEffect) || hook.unsupportedNative) { reject(nodeId, 'hook'); return; }
  try {
    validateHookDefinition(hook);
    validateHookArguments(hook, hook.params ?? []);
  } catch { reject(nodeId, 'hook'); return; }
  try {
    if (hook.action && isDialogueQuestActionKind(hook.action.kind)) {
      const decoded = decodeDialogueAction(hook.action, Number.MAX_SAFE_INTEGER);
      if (decoded.action === null || !matchesDialogueQuestAuthoringHook(hook, hook.action)) { reject(nodeId, 'hook.action'); return; }
      return { action: decoded.action };
    }
    const authored = hook.condition ? readDialogueConditionAuthoringHook(hook.body.join('\n')) : null;
    const expected = hook.customEffect ? createDialogueCustomEffectHook(hook.customEffect)
      : hook.condition ? authored ? createDialogueConditionAuthoringHook(hook.condition, authored.origin)
      : createDialogueConditionHook(hook.condition) : createDialogueActionHook(hook.action!);
    if ((hook.customEffect && hook.funcName !== expected.funcName) || hook.body.join('\n') !== expected.body.join('\n')
        || JSON.stringify(hook.params ?? []) !== JSON.stringify(expected.params ?? [])
        || JSON.stringify(hook.parameterNames ?? []) !== JSON.stringify(expected.parameterNames ?? [])) {
      reject(nodeId, 'hook'); return;
    }
    return hook.customEffect ? { customEffect: expected.customEffect! }
      : hook.condition ? { condition: expected.condition! } : { action: { ...hook.action! } };
  } catch { reject(nodeId, hook.customEffect ? 'hook.customEffect' : hook.condition ? 'hook.condition' : 'hook.action'); return; }
}

function finish(ir: DialogueIR, diagnostics: DialogueDiagnostic[]): DialogueAdapterResult {
  diagnostics.push(...validateDialogue(ir));
  return { ir: diagnostics.length ? null : { ...ir, nodes: [...ir.nodes].sort((a, b) => a.id < b.id ? -1 : 1) }, diagnostics };
}

/** Convert the supported fluent graph, refusing unmodelled custom/DB semantics. */
export function dialogueFromScript(script: ScriptDefinition): DialogueAdapterResult {
  const diagnostics: DialogueDiagnostic[] = [];
  const reject = reporter(diagnostics);
  let persistence: DialoguePersistence | undefined;
  if (script.db) {
    const decoded = decodeDialoguePersistence(script.db.declaration());
    for (const diagnostic of decoded.diagnostics) diagnostics.push({ severity: 'error', code: diagnostic.code,
      nodeId: null, property: dialoguePersistenceProperty(diagnostic.property) });
    if (decoded.persistence) persistence = decoded.persistence;
  }
  if (script.preamble.length) reject(null, 'preamble');
  if (script.description !== `NPC dialog script: ${script.name}`) reject(null, 'description');
  const nodes: DialogueIRNode[] = [];
  const visited = new Set<DialogNode>();
  const usedHooks = new Map<string, HookDefinition>();
  const pending = script.root ? [script.root] : [];
  while (pending.length) {
    const node = pending.pop()!;
    if (!(node instanceof DialogNode)) { reject(null, 'nodes'); continue; }
    if (visited.has(node)) continue;
    visited.add(node);
    const semantics = node.hook ? semanticsForHook(node.hook, node.varName, diagnostics) : undefined;
    if (node.hook) {
      const previous = usedHooks.get(node.hook.funcName);
      if (previous) {
        try { assertCompatibleHookDefinitions(previous, node.hook); }
        catch { reject(node.varName, 'hook.definition'); }
      }
      usedHooks.set(node.hook.funcName, node.hook);
    }
    nodes.push({ id: node.varName, kind: 'text', text: node.text, duration: node.displayMs,
      choices: node.choices.map(choice => ({ label: choice.label, target: choice.target.varName })),
      ...(semantics ? { ...semantics, reactions: node.reactions.map(reaction => ({ code: reaction.code, target: reaction.target.varName })) } : {}),
      ...(node.marking !== null ? { marking: node.marking } : {}),
      ...(node.menuKind === undefined ? {} : { menuKind: node.menuKind }),
    });
    if (!semantics && node.reactions.length) reject(node.varName, 'reactions');
    pending.push(...node.choices.map(choice => choice.target), ...node.reactions.map(reaction => reaction.target));
  }
  for (const [name, hook] of script.hooks) {
    if (!usedHooks.has(name)) reject(null, 'hooks.' + name);
    else {
      semanticsForHook(hook, null, diagnostics);
      try { assertCompatibleHookDefinitions(usedHooks.get(name)!, hook); }
      catch { reject(null, 'hooks.' + name); }
    }
  }
  return finish({ version: 1, name: script.name, root: script.root?.varName ?? '', nodes,
    ...(persistence === undefined ? {} : { persistence }) }, diagnostics);
}

/**
 * Convert a generated visual graph, never silently losing editor-only data.
 * Unsupported input remains on the legacy exporter until its family is migrated.
 * This is a transitional in-memory adapter, not a saved-project JSON decoder.
 */
export function dialogueFromGenerator(state: DialogueGeneratorInput, name: string, scope?: PersistenceScope): DialogueAdapterResult {
  const diagnostics: DialogueDiagnostic[] = [];
  const reject = reporter(diagnostics);
  let persistence: DialoguePersistence | undefined;
  try {
    const declaration = dialoguePersistenceFromVisual(state, scope);
    if (declaration) {
      const decoded = decodeDialoguePersistence(declaration);
      for (const diagnostic of decoded.diagnostics) diagnostics.push({ severity: 'error', code: diagnostic.code,
        nodeId: null, property: dialoguePersistenceProperty(diagnostic.property) });
      if (decoded.persistence) persistence = decoded.persistence;
    }
  } catch { reject(null, 'persistence'); }
  if (state.luaVars.length) reject(null, 'luaVars');
  if (state.runtimeVariables.size) reject(null, 'runtimeVariables');
  for (const key of Object.keys(state)) {
    if (!['nodeCounter', 'hooks', 'nodes', 'rootVar', 'dbTables', 'luaVars', 'runtimeVariables',
      'menuStack', 'visitedBlocks', 'blockNodes', 'usesHsqlMemory', 'usesQuestTable', 'usesQuestEffects',
      'usesReputation', 'usesCooldowns', 'usesShopStock', 'usesStockPurchases', 'usesPaidActivations', 'usesWorldState'].includes(key)) reject(null, key);
  }
  const usedHooks = new Set<string>();
  const nodes = state.nodes.map(node => {
    for (const key of Object.keys(node)) {
      if (!['varName', 'text', 'ms', 'hook', 'hookArguments', 'action', 'condition', 'customEffect', 'choices', 'reactions', 'comment', 'disabled', 'menuKind'].includes(key)) reject(node.varName, key);
    }
    if (node.disabled) reject(node.varName, 'disabled');
    if (node.comment) reject(node.varName, 'comment');
    let semantics: { action?: DialogueAction; condition?: DialogueCondition; customEffect?: DialogueCustomEffect } | undefined;
    if (node.hook) {
      usedHooks.add(node.hook);
      const hook = state.hooks.get(node.hook);
      if (!hook || !('body' in hook)) reject(node.varName, 'hook');
      else {
        const definition = hook;
        for (const key of Object.keys(definition)) {
          if (!['body', 'parameterNames', 'action', 'condition', 'customEffect', 'disabled', 'comment'].includes(key)) reject(node.varName, 'hook.' + key);
        }
        if (definition.disabled || definition.comment) reject(node.varName, 'hook.metadata');
        if (node.action && definition.action) {
          const attachment = decodeDialogueAction(node.action, Number.MAX_SAFE_INTEGER);
          const declaration = decodeDialogueAction(definition.action, Number.MAX_SAFE_INTEGER);
          if (attachment.action === null || declaration.action === null
              || JSON.stringify(attachment.action) !== JSON.stringify(declaration.action)) reject(node.varName, 'hook.action');
        }
        if (node.condition && definition.condition) {
          const attachment = decodeDialogueCondition(node.condition);
          const declaration = decodeDialogueCondition(definition.condition);
          if (attachment.condition === null || declaration.condition === null
              || JSON.stringify(attachment.condition) !== JSON.stringify(declaration.condition)) reject(node.varName, 'hook.condition');
        }
        if (node.customEffect && definition.customEffect) {
          const attachment = decodeDialogueCustomEffect(node.customEffect);
          const declaration = decodeDialogueCustomEffect(definition.customEffect);
          if (attachment.effect === null || declaration.effect === null
              || JSON.stringify(attachment.effect) !== JSON.stringify(declaration.effect)) reject(node.varName, 'hook.customEffect');
        }
        semantics = semanticsForHook({ funcName: node.hook, body: [...definition.body], params: [...(node.hookArguments ?? [])],
          parameterNames: definition.parameterNames?.slice(), action: node.action === undefined ? definition.action : node.action,
          condition: node.condition === undefined ? definition.condition : node.condition,
          customEffect: node.customEffect === undefined ? definition.customEffect : node.customEffect }, node.varName, diagnostics);
      }
    } else {
      if (node.hookArguments?.length) reject(node.varName, 'hookArguments');
      if (node.action) reject(node.varName, 'action');
      if (node.condition) reject(node.varName, 'condition');
      if (node.customEffect) reject(node.varName, 'customEffect');
    }
    if (!semantics && node.reactions.length) reject(node.varName, 'reactions');
    return { id: node.varName, kind: 'text' as const, text: node.text, duration: node.ms,
      ...(node.menuKind === undefined ? {} : { menuKind: node.menuKind }),
      choices: node.choices.map(choice => {
        for (const key of Object.keys(choice)) if (!['label', 'targetVarName', 'disabled'].includes(key)) reject(node.varName, 'choices.' + key);
        if (choice.disabled) reject(node.varName, 'choices.disabled');
        return { label: choice.label, target: choice.targetVarName };
      }),
      ...(semantics ? { ...semantics, reactions: node.reactions.map(reaction => ({ ...reaction })) } : {}),
    };
  });
  for (const hook of state.hooks.keys()) if (!usedHooks.has(hook)) reject(null, 'hooks.' + hook);
  return finish({ version: 1, name, root: state.rootVar, nodes,
    ...(persistence === undefined ? {} : { persistence }) }, diagnostics);
}
