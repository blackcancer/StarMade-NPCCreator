/** @fileoverview Shared exact-source validation of explicitly declared entry semantics; no authoring or runtime I/O. */
import type { HookDefinition } from './Hook.js';
import { createDialogueActionHook, type DialogueAction } from './DialogueActions.js';
import { decodeDialogueAction } from './DialogueActionInput.js';
import { createDialogueConditionHook, decodeDialogueCondition, type DialogueCondition } from './DialogueConditions.js';
import { createDialogueConditionAuthoringHook, readDialogueConditionAuthoringHook } from './DialogueConditionAuthoring.js';
import { createDialogueCustomEffectHook, decodeDialogueCustomEffect, type DialogueCustomEffect } from './DialogueCustomEffects.js';
import { validateHookDefinition, validateHookArguments } from './HookContract.js';
import type { DialogueDiagnostic } from './DialogueIR.js';
import { isDialogueQuestActionKind } from './DialogueQuestActions.js';
import { matchesDialogueQuestAuthoringHook } from './DialogueQuestAuthoring.js';
import { isDialogueJournaledActionKind } from './DialogueJournaledActions.js';
import { matchesDialogueJournaledAuthoringHook } from './DialogueJournaledAuthoring.js';
import { createDialogueDisplayHook, decodeDialogueDisplay, type DialogueDisplay } from './DialogueDisplays.js';
import { readLiveValueContract, liveValueDisplay } from '../emitter/LiveValue.js';
import { createDialogueRuntimeReadHook, createDialogueBoundActionHook, type DialogueRuntimeRead, type DialogueActionBinding } from './DialogueVariables.js';
import { createDialogueWaitHook } from './DialogueWaitAuthoring.js';
import type { DialogueWait } from './DialogueWaits.js';

export interface EntrySemantics {
  wait?: DialogueWait;
  action?: DialogueAction; condition?: DialogueCondition; customEffect?: DialogueCustomEffect; display?: DialogueDisplay;
  runtimeRead?: DialogueRuntimeRead; bindings?: readonly DialogueActionBinding[];
}
function reporter(diagnostics: DialogueDiagnostic[]) {
  return (nodeId: string | null, property: string) => diagnostics.push({ severity: 'error', code: 'UNSUPPORTED_ADAPTER_FEATURE', nodeId, property });
}

/** Require an explicit declaration and check it against the canonical body. */
export function semanticsForHook(hook: HookDefinition, nodeId: string | null, diagnostics: DialogueDiagnostic[]):
  EntrySemantics | undefined {
  const reject = reporter(diagnostics);
  if ([hook.action, hook.condition, hook.customEffect, hook.display, hook.runtimeRead, hook.wait].filter(declaration => declaration !== undefined).length !== 1
      || (hook.opaque && !hook.customEffect) || hook.unsupportedNative) { reject(nodeId, 'hook'); return; }
  try {
    if (hook.wait) {
      if (hook.bindings !== undefined) { reject(nodeId, 'hook.bindings'); return; }
      const expected = createDialogueWaitHook(hook.wait, hook.funcName);
      if (hook.body.join('\n') !== expected.body.join('\n') || JSON.stringify(hook.params ?? []) !== JSON.stringify(expected.params)
          || JSON.stringify(hook.parameterNames ?? []) !== JSON.stringify(expected.parameterNames)) { reject(nodeId, 'hook.wait'); return; }
      validateHookDefinition(hook);
      return { wait: expected.wait! };
    }
    if (hook.runtimeRead || hook.bindings !== undefined) {
      if (hook.runtimeRead && hook.bindings || hook.bindings !== undefined && !hook.action) { reject(nodeId, 'hook.bindings'); return; }
      const expected = hook.runtimeRead ? createDialogueRuntimeReadHook(hook.runtimeRead)
        : createDialogueBoundActionHook(hook.action!, hook.bindings!);
      if (hook.body.join('\n') !== expected.body.join('\n') || JSON.stringify(hook.params ?? []) !== JSON.stringify(expected.params)
          || JSON.stringify(hook.parameterNames ?? []) !== JSON.stringify(expected.parameterNames)) { reject(nodeId, 'hook.runtimeRead'); return; }
      return hook.runtimeRead ? { runtimeRead: expected.runtimeRead! } : { action: expected.action!, bindings: expected.bindings! };
    }
    if (hook.display) {
      const decoded = decodeDialogueDisplay(hook.display);
      if (!decoded.display) { reject(nodeId, 'hook.display'); return; }
      const expected = createDialogueDisplayHook(decoded.display, decoded.display.target, hook.funcName);
      let sameBody = hook.body.join('\n') === expected.body.join('\n');
      if (!sameBody) {
        const authored = readLiveValueContract(hook.funcName, hook.body.join('\n'), hook.parameterNames ?? []);
        const semantics = authored ? liveValueDisplay(authored, decoded.display.target) : null;
        const copy = semantics ? decodeDialogueDisplay(semantics).display : null;
        sameBody = copy !== null && JSON.stringify(copy) === JSON.stringify(decoded.display);
      }
      if (!sameBody || JSON.stringify(hook.params ?? []) !== JSON.stringify(expected.params)
          || JSON.stringify(hook.parameterNames ?? []) !== JSON.stringify(expected.parameterNames)) { reject(nodeId, 'hook.display'); return; }
      return { display: decoded.display };
    }
    validateHookDefinition(hook);
    validateHookArguments(hook, hook.params ?? []);
  } catch { reject(nodeId, 'hook'); return; }
  try {
    if (hook.action && isDialogueQuestActionKind(hook.action.kind)) {
      const decoded = decodeDialogueAction(hook.action, Number.MAX_SAFE_INTEGER);
      if (decoded.action === null || !matchesDialogueQuestAuthoringHook(hook, hook.action)) { reject(nodeId, 'hook.action'); return; }
      return { action: decoded.action };
    }
    if (hook.action && isDialogueJournaledActionKind(hook.action.kind)) {
      const decoded = decodeDialogueAction(hook.action, Number.MAX_SAFE_INTEGER);
      if (decoded.action === null || !matchesDialogueJournaledAuthoringHook(hook, hook.action)) { reject(nodeId, 'hook.action'); return; }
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
