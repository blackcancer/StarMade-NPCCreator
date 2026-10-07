/**
 * @fileoverview Shared data-only entry and dependency checks for semantic IR and native authoring.
 * Native result guards may reject an unmapped builtin outcome; semantic IR still
 * requires exhaustive routing. Declared custom effects and central campaign
 * transitions always require all results, including native authoring.
 * Opaque legacy callbacks supply graph shape only and never gain inferred semantics.
 */
import type { EntrySemantics } from './DialogueHookSemantics.js';
import { decodeDialogueWait, DIALOGUE_WAIT_CONTRACT } from './DialogueWaits.js';
import type { DialogueDiagnostic } from './DialogueIR.js';
import { formatArgs } from '../emitter/LuaText.js';
import { dialogueActionContract, type DialogueNativeActionContract } from './DialogueActions.js';
import { decodeDialogueAction } from './DialogueActionInput.js';
import { decodeDialogueCondition, validateDialogueConditionPersistence, validateDialogueConditionVariables, DIALOGUE_CONDITION_ROUTING } from './DialogueConditions.js';
import { decodeDialogueCustomEffect } from './DialogueCustomEffects.js';
import type { DialoguePersistence } from '../db/DialoguePersistence.js';
import { isDialogueQuestActionKind, decodeDialogueQuestAction, dialogueQuestActionFeatures, validateDialogueQuestActionScope } from './DialogueQuestActions.js';
import { isDialoguePersistentMutationKind, decodeDialoguePersistentMutation, validateDialoguePersistentMutationPersistence, dialoguePersistentMutationReferences } from './DialoguePersistentMutations.js';
import { isDialogueJournaledActionKind, decodeDialogueJournaledAction, validateDialogueJournaledActionPersistence, validateDialogueJournaledConfirmation } from './DialogueJournaledActions.js';
import { decodeDialogueDisplay, validateDialogueDisplayPersistence, dialogueDisplayReferences, validateDialogueDisplayGraph } from './DialogueDisplays.js';
import { decodeDialogueRuntimeRead, validateDialogueRuntimeReadPersistence, decodeDialogueActionBindings, validateDialogueVariableReferences, dialogueRuntimeReadReferences } from './DialogueVariables.js';

export interface DialogueSemanticNode extends EntrySemantics {
  readonly id: string;
  readonly text: string;
  readonly duration: number;
  readonly choices: readonly { readonly label: string; readonly target: string }[];
  readonly reactions?: readonly { readonly code: number; readonly target: string }[];
  /** Actual native attachment, including explicitly opaque legacy callbacks. */
  readonly hooked?: boolean;
}

function reporter(diagnostics: DialogueDiagnostic[]) {
  return (code: string, nodeId: string | null, property: string) =>
    diagnostics.push({ severity: 'error', code, nodeId, property });
}

/** Closed declaration, persistence and outcome validation; no source evaluation. */
export function validateDialogueEntry(node: DialogueSemanticNode, persistence: DialoguePersistence | null,
  routing: 'complete' | 'guarded-native' = 'complete'): DialogueDiagnostic[] {
  const diagnostics: DialogueDiagnostic[] = [];
  const report = reporter(diagnostics);
  const checkFormat = (text: string, nodeId: string, property: string) => {
    try { formatArgs(text); } catch { report('NATIVE_PLACEHOLDER_LIMIT', nodeId, property); }
  };
    if (node.wait !== undefined) {
      if (node.action || node.condition || node.customEffect || node.display || node.runtimeRead || node.bindings)
        report('CONFLICTING_ENTRY_SEMANTICS', node.id, 'wait');
      const decoded = decodeDialogueWait(node.wait);
      for (const issue of decoded.diagnostics) report(issue.code, node.id, 'wait' + (issue.property ? '.' + issue.property : ''));
      if (decoded.wait) for (const issue of validateDialogueConditionPersistence(decoded.wait.condition, persistence)) {
        report(issue.code, node.id, issue.property.startsWith('persistence') ? issue.property : 'wait.condition.' + issue.property);
      }
      const codes = (node.reactions ?? []).map(reaction => reaction.code);
      if (DIALOGUE_WAIT_CONTRACT.results.some(code => !codes.includes(code)) || codes.some(code => !DIALOGUE_WAIT_CONTRACT.results.includes(code as 0 | 1 | 2 | 3)))
        report('INCOMPLETE_WAIT_RESULTS', node.id, 'reactions');
      if (node.choices.length || node.duration !== 0) report('INVALID_WAIT_ENTRY_PRESENTATION', node.id, 'wait');
    }
    if (node.runtimeRead !== undefined) {
      if (node.action || node.condition || node.customEffect || node.display || node.bindings) report('CONFLICTING_ENTRY_SEMANTICS', node.id, 'runtimeRead');
      const decoded = decodeDialogueRuntimeRead(node.runtimeRead);
      for (const diagnostic of decoded.diagnostics) report(diagnostic.code, node.id, 'runtimeRead' + (diagnostic.property ? '.' + diagnostic.property : ''));
      if (decoded.read) for (const diagnostic of validateDialogueRuntimeReadPersistence(decoded.read, persistence)) report(diagnostic.code, node.id,
        diagnostic.property.startsWith('persistence') ? diagnostic.property : 'runtimeRead.' + diagnostic.property);
      const codes = (node.reactions ?? []).map(reaction => reaction.code);
      if (codes.length !== 1 || codes[0] !== 0) report('INCOMPLETE_RUNTIME_READ_RESULTS', node.id, 'reactions');
    }
    if (node.bindings !== undefined) {
      if (!node.action) report('ACTION_BINDINGS_REQUIRE_ACTION', node.id, 'bindings');
      else for (const diagnostic of decodeDialogueActionBindings(node.action, node.bindings).diagnostics) report(diagnostic.code, node.id, 'bindings' + (diagnostic.property ? '.' + diagnostic.property : ''));
    }
    if (node.display !== undefined) {
      if (node.action || node.condition !== undefined || node.customEffect !== undefined) report('CONFLICTING_ENTRY_SEMANTICS', node.id, 'display');
      const decoded = decodeDialogueDisplay(node.display);
      for (const diagnostic of decoded.diagnostics) report(diagnostic.code, node.id, 'display' + (diagnostic.property ? '.' + diagnostic.property : ''));
      if (decoded.display) for (const diagnostic of validateDialogueDisplayPersistence(decoded.display, persistence)) report(diagnostic.code, node.id, 'display.' + diagnostic.property);
    }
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
      if ((routing === 'complete' && DIALOGUE_CONDITION_ROUTING.results.some(code => !codes.includes(code)))
          || codes.some(code => !DIALOGUE_CONDITION_ROUTING.results.includes(code))) report('INCOMPLETE_CONDITION_RESULTS', node.id, 'reactions');
    }
    if (node.action) {
      if (node.action.kind === 'hud-message' && typeof node.action.text === 'string') checkFormat(node.action.text, node.id, 'action.text');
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
      if (decoded.action && isDialogueJournaledActionKind(decoded.action.kind)) {
        const action = decodeDialogueJournaledAction(decoded.action).action!;
        for (const diagnostic of validateDialogueJournaledActionPersistence(action, persistence)) {
          report(diagnostic.code, node.id, diagnostic.property.startsWith('persistence') ? diagnostic.property : 'action.' + diagnostic.property);
        }
      }
      try {
        const contract: DialogueNativeActionContract = dialogueActionContract(node.action.kind);
        const codes = (node.reactions ?? []).map(reaction => reaction.code);
        if (((routing === 'complete' || node.action.kind === 'campaign-transition') && contract.results.some(code => !codes.includes(code)))
            || codes.some(code => !contract.results.includes(code))) {
          report('INCOMPLETE_ACTION_RESULTS', node.id, 'reactions');
        }
      } catch { /* the data-only decoder already reports unsupported action kinds */ }
    }

  return diagnostics;
}

/** Shared reference, confirmation and observation graph checks; scopes stay distinct. */
export function validateDialogueDependencies(nodes: readonly DialogueSemanticNode[],
  variables: ReadonlySet<string>, moduleNames: ReadonlySet<string>): {
  diagnostics: DialogueDiagnostic[]; displayOwnerCount: number;
} {
  const diagnostics: DialogueDiagnostic[] = [];
  const report = reporter(diagnostics);
  for (const node of nodes) {
    const references = [
      ...(node.action && isDialoguePersistentMutationKind(node.action.kind) ? dialoguePersistentMutationReferences(node.action).map(item => ({ ...item, property: 'action.' + item.property })) : []),
      ...(node.display ? dialogueDisplayReferences(node.display).map(item => ({ ...item, property: 'display.' + item.property })) : []),
      ...(node.runtimeRead ? dialogueRuntimeReadReferences(node.runtimeRead).map(item => ({ ...item, property: 'runtimeRead.' + item.property })) : []),
    ];
    for (const diagnostic of validateDialogueVariableReferences(references, variables, moduleNames)) report(diagnostic.code, node.id, diagnostic.property);
  }
  for (const node of nodes) if (node.condition) for (const diagnostic of validateDialogueConditionVariables(node.condition, variables, moduleNames)) {
    report(diagnostic.code, node.id, 'condition.' + diagnostic.property);
  }
  for (const node of nodes) if (node.wait) for (const diagnostic of validateDialogueConditionVariables(node.wait.condition, variables, moduleNames)) {
    report(diagnostic.code, node.id, 'wait.condition.' + diagnostic.property);
  }
  for (const name of variables) if (moduleNames.has(name)) report('AMBIGUOUS_RUNTIME_VARIABLE', null, 'variables');
  for (const node of nodes) for (const [index, binding] of (node.bindings ?? []).entries()) {
    if (!variables.has(binding.variable) && !moduleNames.has(binding.variable)) report('UNDECLARED_RUNTIME_VARIABLE', node.id, 'bindings.' + index + '.variable');
  }
  const confirmationNodes = new Map(nodes.map(node => [node.id, { hooked: node.hooked ?? !!(node.action || node.condition || node.wait || node.customEffect || node.display || node.runtimeRead),
    reactions: node.reactions ?? [], choices: node.choices }]));
  for (const node of nodes) if (node.action && isDialogueJournaledActionKind(node.action.kind)) {
    const action = decodeDialogueJournaledAction(node.action).action;
    if (action !== null) for (const diagnostic of validateDialogueJournaledConfirmation(action, node.id, node.reactions ?? [], confirmationNodes)) {
      report(diagnostic.code, node.id, diagnostic.property);
    }
  }
  const displayNodes = new Map(nodes.map(node => [node.id, { text: node.text, duration: node.duration,
    hooked: node.hooked ?? !!(node.action || node.condition || node.wait || node.customEffect || node.display || node.runtimeRead), reactions: node.reactions ?? [], choices: node.choices }]));
  const owners = new Map<string, number>();
  for (const node of nodes) if (node.display) {
    for (const diagnostic of validateDialogueDisplayGraph(node.display, node.id, displayNodes)) report(diagnostic.code, node.id, 'display.' + diagnostic.property);
    owners.set(node.display.target, (owners.get(node.display.target) ?? 0) + 1);
  }
  for (const node of nodes) if (node.display && owners.get(node.display.target)! > 1) report('SHARED_DISPLAY_TARGET', node.id, 'display.target');
  return { diagnostics, displayOwnerCount: owners.size };
}
