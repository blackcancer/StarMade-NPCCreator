/** @fileoverview Data-only scalar action decoding from the shared registry. */
import { dialogueActionContract, isDialogueActionKind, type DialogueAction } from './DialogueActions.js';
import { ITEM_METHODS, META_TYPES, type NativeEquipmentKind } from './NativeItemHook.js';
import { isDialogueQuestActionKind, decodeDialogueQuestAction } from './DialogueQuestActions.js';
import { isDialoguePersistentMutationKind, decodeDialoguePersistentMutation } from './DialoguePersistentMutations.js';
import { isDialogueJournaledActionKind, decodeDialogueJournaledAction } from './DialogueJournaledActions.js';
import { DIALOGUE_MESSAGE_TYPES } from './DialogueCommunication.js';
import { decodeDialogueCampaignAction } from './DialogueCampaigns.js';

export interface DialogueActionDiagnostic { readonly code: string; readonly property: string }

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reject unknown fields, numeric narrowing and expressions; construct a complete
 * typed action only. The caller owns document byte/node budgets. The string
 * bound is explicit so trusted in-memory validation need not impose JSON limits.
 */
export function decodeDialogueAction(value: unknown, stringLimit: number): {
  action: DialogueAction | null; diagnostics: DialogueActionDiagnostic[];
} {
  const diagnostics: DialogueActionDiagnostic[] = [];
  const report = (code: string, property: string) => diagnostics.push({ code, property });
  if (!record(value)) {
    report('EXPECTED_OBJECT', ''); return { action: null, diagnostics };
  }
  const data = value;
  if (!isDialogueActionKind(data.kind)) {
    report('UNSUPPORTED_ACTION', 'kind'); return { action: null, diagnostics };
  }
  if (data.kind === 'campaign-transition' || isDialogueQuestActionKind(data.kind) || isDialoguePersistentMutationKind(data.kind) || isDialogueJournaledActionKind(data.kind)) {
    const decoded = data.kind === 'campaign-transition' ? decodeDialogueCampaignAction(data)
      : isDialogueQuestActionKind(data.kind) ? decodeDialogueQuestAction(data)
      : isDialoguePersistentMutationKind(data.kind) ? decodeDialoguePersistentMutation(data) : decodeDialogueJournaledAction(data);
    for (const name of Object.keys(dialogueActionContract(data.kind).signature)) {
      if (typeof data[name] === 'string' && data[name].length > stringLimit) decoded.diagnostics.push({ code: 'INPUT_STRING_LIMIT', property: name });
    }
    return { action: decoded.diagnostics.length ? null : decoded.action, diagnostics: decoded.diagnostics };
  }
  const allowed = ['kind', ...Object.keys(dialogueActionContract(data.kind).signature)];
  for (const key of Object.keys(data)) if (!allowed.includes(key)) report('UNSUPPORTED_PROPERTY', key);
  const number = (name: string, minimum: number, maximum: number): number | null => {
    const v = data[name];
    if (typeof v !== 'number') { report('EXPECTED_NUMBER', name); return null; }
    if (!Number.isInteger(v) || v < minimum || v > maximum) { report('INVALID_ACTION_ARGUMENT', name); return null; }
    return v;
  };
  const boolean = (name: string): boolean | null => {
    const v = data[name];
    if (typeof v !== 'boolean') { report('EXPECTED_BOOLEAN', name); return null; }
    return v;
  };
  const enumeration = <T extends string>(name: string, values: readonly T[]): T | null => {
    const v = data[name];
    if (typeof v !== 'string') { report('EXPECTED_STRING', name); return null; }
    if (!values.includes(v as T)) { report('INVALID_ACTION_ARGUMENT', name); return null; }
    return v as T;
  };
  let action: DialogueAction | null = null;
  switch (data.kind) {
    case 'set-conversation-state': case 'hud-message': {
      const field = data.kind === 'set-conversation-state' ? 'state' : 'text';
      const value = data[field];
      if (typeof value !== 'string') report('EXPECTED_STRING', field);
      else if (value.length > stringLimit) report('INPUT_STRING_LIMIT', field);
      if (data.kind === 'set-conversation-state') {
        if (typeof value === 'string') action = { kind: data.kind, state: value };
      } else {
        const type = enumeration('messageType', Object.keys(DIALOGUE_MESSAGE_TYPES) as (keyof typeof DIALOGUE_MESSAGE_TYPES)[]);
        if (typeof value === 'string' && type !== null) action = { kind: data.kind, text: value, messageType: type };
      }
      break;
    }
    case 'hire': case 'dismiss': action = { kind: data.kind }; break;
    case 'gravity': {
      const active = boolean('active');
      if (active !== null) action = { kind: 'gravity', active };
      break;
    }
    case 'grant-blocks': case 'withdraw-blocks': {
      const typeId = number('typeId', 1, 32767), count = number('count', 1, 2147483647);
      if (typeId !== null && count !== null) action = { kind: data.kind, typeId, count };
      break;
    }
    case 'activate-block': case 'toggle-block': case 'move-to': {
      const x = number('x', -2147483648, 2147483647), y = number('y', -2147483648, 2147483647), z = number('z', -2147483648, 2147483647);
      if (data.kind === 'activate-block') {
        const active = boolean('active');
        if (x !== null && y !== null && z !== null && active !== null) action = { kind: 'activate-block', x, y, z, active };
      } else if (x !== null && y !== null && z !== null) action = { kind: data.kind, x, y, z };
      break;
    }
    case 'destroy-prefix': {
      const uidPrefix = data.uidPrefix;
      if (typeof uidPrefix !== 'string') report('EXPECTED_STRING', 'uidPrefix');
      else if (uidPrefix.trim() === '') report('INVALID_ACTION_ARGUMENT', 'uidPrefix');
      else if (uidPrefix.length > stringLimit) report('INPUT_STRING_LIMIT', 'uidPrefix');
      else action = { kind: 'destroy-prefix', uidPrefix };
      break;
    }
    case 'adjust-credits': {
      const amount = number('amount', -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
      if (amount !== null) action = { kind: 'adjust-credits', amount };
      break;
    }
    case 'spawn-crew': {
      const cost = number('cost', 0, 2147483647);
      if (cost !== null) action = { kind: 'spawn-crew', cost };
      break;
    }
    case 'grant-equipment': {
      const equipment = enumeration('equipment', Object.keys(ITEM_METHODS) as NativeEquipmentKind[]), cost = number('cost', 0, 2147483647);
      if (equipment !== null && cost !== null) action = { kind: 'grant-equipment', equipment, cost };
      break;
    }
    case 'grant-meta-item': {
      const metaType = enumeration('metaType', META_TYPES), subType = number('subType', -32768, 32767), cost = number('cost', 0, 2147483647);
      if (metaType !== null && subType !== null && cost !== null) action = { kind: 'grant-meta-item', metaType, subType, cost };
      break;
    }
  }
  return { action: diagnostics.length ? null : action, diagnostics };
}
