/** @fileoverview Loss-averse adapters for the incrementally supported IR subset. */
import { DialogNode } from './DialogNode.js';
import { semanticsForHook, type EntrySemantics } from './DialogueHookSemantics.js';
import type { ScriptDefinition } from './ScriptDefinition.js';
import type { HookDefinition } from './Hook.js';
import type { DialogueAction } from './DialogueActions.js';
import { decodeDialogueAction } from './DialogueActionInput.js';
import { decodeDialogueCondition, type DialogueCondition } from './DialogueConditions.js';
import { decodeDialogueWait, type DialogueWait } from './DialogueWaits.js';
import { decodeDialogueCustomEffect, type DialogueCustomEffect } from './DialogueCustomEffects.js';
import { assertCompatibleHookDefinitions } from './HookContract.js';
import { validateDialogue, type DialogueIR, type DialogueIRNode, type DialogueDiagnostic } from './DialogueIR.js';
import { decodeDialoguePersistence, dialoguePersistenceFromVisual, dialoguePersistenceProperty, type DialoguePersistence } from '../db/DialoguePersistence.js';
import type { PersistenceScope } from '../db/PersistenceScope.js';
import type { DialogueCampaignBundle } from './DialogueCampaigns.js';
import { decodeDialogueDisplay, type DialogueDisplay } from './DialogueDisplays.js';
import { decodeDialogueRuntimeRead,
  decodeDialogueActionBindings, decodeDialogueModuleVariables, dialogueModuleVariableFromVisual, type DialogueRuntimeRead, type DialogueActionBinding } from './DialogueVariables.js';

interface VisualHook {
  readonly wait?: DialogueWait;
  readonly runtimeRead?: DialogueRuntimeRead;
  readonly bindings?: readonly DialogueActionBinding[];
  readonly display?: DialogueDisplay;
  readonly body: readonly string[];
  readonly parameterNames?: readonly string[];
  readonly action?: DialogueAction;
  readonly condition?: DialogueCondition;
  readonly customEffect?: DialogueCustomEffect;
  readonly disabled?: boolean;
  readonly comment?: string | null;
}
interface VisualNode {
  readonly wait?: DialogueWait;
  readonly runtimeRead?: DialogueRuntimeRead;
  readonly bindings?: readonly DialogueActionBinding[];
  readonly display?: DialogueDisplay;
  readonly liveDisplay?: string;
  readonly liveTemplate?: string;
  readonly blockId?: string;
  readonly blockIdAliases?: readonly string[];
  readonly menuKind?: DialogueIRNode['menuKind'];
  readonly objectiveQuestId?: string;
  readonly varName: string;
  readonly text: string;
  readonly ms: number;
  readonly hook: string | null;
  readonly hookArguments?: readonly string[];
  /** Attachment-owned semantics; shared function definitions cannot own literals. */
  readonly action?: DialogueAction;
  readonly condition?: DialogueCondition;
  readonly customEffect?: DialogueCustomEffect;
  readonly choices: readonly { label: string; targetVarName: string; disabled?: boolean; blockId?: string }[];
  readonly reactions: readonly { code: number; target: string }[];
  readonly comment?: string | null;
  readonly disabled?: boolean;
}
/** Read-only structural port; importing this adapter needs neither DOM nor Blockly. */
export interface DialogueGeneratorInput {
  readonly campaigns?: DialogueCampaignBundle;
  readonly usesCampaigns?: boolean;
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
  readonly usesDailyRewards?: boolean;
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
      ...(node.objectiveQuestId === undefined ? {} : { objectiveQuestId: node.objectiveQuestId }),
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
    ...(script.variables.length ? { variables: script.variables } : {}),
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
  const variables = [];
  for (const candidate of state.luaVars) {
    try { variables.push(dialogueModuleVariableFromVisual(candidate)); }
    catch { reject(null, 'luaVars'); }
  }
  const moduleVariables = decodeDialogueModuleVariables(variables);
  for (const diagnostic of moduleVariables.diagnostics) diagnostics.push({ severity: 'error', code: diagnostic.code, nodeId: null,
    property: 'variables' + (diagnostic.property ? '.' + diagnostic.property : '') });
  const declaredRuntimeVariables = new Set(state.nodes.filter(node => node.runtimeRead).map(node => node.runtimeRead!.variable));
  if (state.runtimeVariables.size !== declaredRuntimeVariables.size || [...state.runtimeVariables].some(name => !declaredRuntimeVariables.has(name))) reject(null, 'runtimeVariables');
  for (const key of Object.keys(state)) {
    if (!['nodeCounter', 'hooks', 'nodes', 'rootVar', 'dbTables', 'luaVars', 'runtimeVariables',
      // Generator bookkeeping is never read as semantic authority. The node
      // list, attachments and full hook declarations are still checked below.
      'menuStack', 'visitedBlocks', 'blockNodes', 'nodeIndex', 'graphDefinitions', 'graphReservations', 'graphPending', 'graphPlaceholders', 'usesHsqlMemory', 'usesQuestTable', 'usesQuestEffects',
      'usesReputation', 'usesCooldowns', 'usesShopStock', 'usesStockPurchases', 'usesPaidActivations', 'usesDailyRewards', 'usesWorldState', 'usesCampaigns', 'campaigns'].includes(key)) reject(null, key);
  }
  const usedHooks = new Set<string>();
  const visualNodes = new Map([...state.nodes].reverse().map(node => [node.varName, node]));
  const displayTargets = new Set(state.nodes.map(node => node.display?.target));
  const nodes = state.nodes.map(node => {
    for (const key of Object.keys(node)) {
      if (!['varName', 'blockId', 'blockIdAliases', 'text', 'ms', 'hook', 'hookArguments', 'action', 'condition', 'wait', 'customEffect', 'display', 'runtimeRead', 'bindings', 'liveDisplay', 'liveTemplate', 'choices', 'reactions', 'comment', 'disabled', 'menuKind', 'objectiveQuestId'].includes(key)) reject(node.varName, key);
    }
    if (node.blockId !== undefined && (typeof node.blockId !== 'string' || node.blockId === '')) reject(node.varName, 'blockId');
    if (node.blockIdAliases !== undefined && (!Array.isArray(node.blockIdAliases) || node.blockIdAliases.length > 10000
        || node.blockIdAliases.some(id => typeof id !== 'string' || id === ''))) reject(node.varName, 'blockIdAliases');
    if (node.disabled) reject(node.varName, 'disabled');
    if (node.comment) reject(node.varName, 'comment');
    if (node.liveDisplay !== undefined && node.display?.target !== node.liveDisplay) reject(node.varName, 'liveDisplay');
    if (node.display && visualNodes.get(node.display.target)?.liveTemplate !== node.display.text) reject(node.varName, 'display.target');
    if (node.liveTemplate !== undefined && (!displayTargets.has(node.varName) || node.liveTemplate !== node.text)) reject(node.varName, 'liveTemplate');
    let semantics: EntrySemantics | undefined;
    if (node.hook) {
      usedHooks.add(node.hook);
      const hook = state.hooks.get(node.hook);
      if (!hook || !('body' in hook)) reject(node.varName, 'hook');
      else {
        const definition = hook;
        for (const key of Object.keys(definition)) {
          if (!['body', 'parameterNames', 'action', 'condition', 'wait', 'customEffect', 'display', 'runtimeRead', 'bindings', 'disabled', 'comment'].includes(key)) reject(node.varName, 'hook.' + key);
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
        if (node.wait && definition.wait) {
          const attachment = decodeDialogueWait(node.wait), declaration = decodeDialogueWait(definition.wait);
          if (!attachment.wait || !declaration.wait || JSON.stringify(attachment.wait) !== JSON.stringify(declaration.wait)) reject(node.varName, 'hook.wait');
        }
        if (node.customEffect && definition.customEffect) {
          const attachment = decodeDialogueCustomEffect(node.customEffect);
          const declaration = decodeDialogueCustomEffect(definition.customEffect);
          if (attachment.effect === null || declaration.effect === null
              || JSON.stringify(attachment.effect) !== JSON.stringify(declaration.effect)) reject(node.varName, 'hook.customEffect');
        }
        if (node.display && definition.display) {
          const attachment = decodeDialogueDisplay(node.display), declaration = decodeDialogueDisplay(definition.display);
          if (attachment.display === null || declaration.display === null || JSON.stringify(attachment.display) !== JSON.stringify(declaration.display)) reject(node.varName, 'hook.display');
        }
        if (node.runtimeRead && definition.runtimeRead) {
          const attachment = decodeDialogueRuntimeRead(node.runtimeRead), declaration = decodeDialogueRuntimeRead(definition.runtimeRead);
          if (!attachment.read || !declaration.read || JSON.stringify(attachment.read) !== JSON.stringify(declaration.read)) reject(node.varName, 'hook.runtimeRead');
        }
        if (node.bindings && definition.bindings) {
          const effectiveAction = node.action ?? definition.action;
          if (!effectiveAction) reject(node.varName, 'hook.bindings');
          else {
            const attachment = decodeDialogueActionBindings(effectiveAction, node.bindings), declaration = decodeDialogueActionBindings(effectiveAction, definition.bindings);
            if (!attachment.bindings || !declaration.bindings || JSON.stringify(attachment.bindings) !== JSON.stringify(declaration.bindings)) reject(node.varName, 'hook.bindings');
          }
        }
        const effectiveBindings = node.bindings ?? definition.bindings ?? [];
        semantics = semanticsForHook({ funcName: node.hook, body: [...definition.body], params: [...(node.hookArguments ?? [])],
          parameterNames: definition.parameterNames?.slice(), action: node.action === undefined ? definition.action : node.action,
          condition: node.condition === undefined ? definition.condition : node.condition,
          wait: node.wait === undefined ? definition.wait : node.wait,
          display: node.display === undefined ? definition.display : node.display,
          runtimeRead: node.runtimeRead === undefined ? definition.runtimeRead : node.runtimeRead,
          bindings: effectiveBindings.length ? [...effectiveBindings] : undefined,
          customEffect: node.customEffect === undefined ? definition.customEffect : node.customEffect }, node.varName, diagnostics);
      }
    } else {
      if (node.hookArguments?.length) reject(node.varName, 'hookArguments');
      if (node.action) reject(node.varName, 'action');
      if (node.condition) reject(node.varName, 'condition');
      if (node.wait) reject(node.varName, 'wait');
      if (node.customEffect) reject(node.varName, 'customEffect');
      if (node.display) reject(node.varName, 'display');
      if (node.runtimeRead) reject(node.varName, 'runtimeRead');
      if (node.bindings) reject(node.varName, 'bindings');
    }
    if (!semantics && node.reactions.length) reject(node.varName, 'reactions');
    return { id: node.varName, kind: 'text' as const, text: node.text, duration: node.ms,
      ...(node.menuKind === undefined ? {} : { menuKind: node.menuKind }),
      ...(node.objectiveQuestId === undefined ? {} : { objectiveQuestId: node.objectiveQuestId }),
      choices: node.choices.map(choice => {
        for (const key of Object.keys(choice)) if (!['label', 'targetVarName', 'disabled', 'blockId'].includes(key)) reject(node.varName, 'choices.' + key);
        if (choice.blockId !== undefined && (typeof choice.blockId !== 'string' || choice.blockId === '')) reject(node.varName, 'choices.blockId');
        if (choice.disabled) reject(node.varName, 'choices.disabled');
        return { label: choice.label, target: choice.targetVarName };
      }),
      ...(semantics ? { ...semantics, reactions: node.reactions.map(reaction => ({ ...reaction })) } : {}),
    };
  });
  for (const hook of state.hooks.keys()) if (!usedHooks.has(hook)) reject(null, 'hooks.' + hook);
  const result = finish({ version: 1, name, root: state.rootVar, nodes,
    ...(state.campaigns === undefined ? {} : { campaigns: state.campaigns }),
    ...(moduleVariables.variables?.length ? { variables: moduleVariables.variables } : {}),
    ...(persistence === undefined ? {} : { persistence }) }, diagnostics);
  const blocks = new Map(state.nodes.filter(node => typeof node.blockId === 'string' && node.blockId !== '')
    .map(node => [node.varName, node.blockId!]));
  return { ...result, diagnostics: result.diagnostics.map(d => d.nodeId !== null && blocks.has(d.nodeId)
    ? { ...d, blockId: blocks.get(d.nodeId)! } : d) };
}
