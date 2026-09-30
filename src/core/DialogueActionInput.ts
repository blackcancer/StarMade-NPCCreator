/** @fileoverview Data-only scalar action decoding from the shared registry. */
import { dialogueActionContract, isDialogueActionKind, type DialogueAction } from './DialogueActions.js';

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
  let action: DialogueAction | null = null;
  switch (data.kind) {
    case 'hire': case 'dismiss': action = { kind: data.kind }; break;
    case 'gravity': {
      const active = boolean('active');
      if (active !== null) action = { kind: 'gravity', active };
      break;
    }
    case 'grant-blocks': {
      const typeId = number('typeId', 1, 32767), count = number('count', 1, 2147483647);
      if (typeId !== null && count !== null) action = { kind: 'grant-blocks', typeId, count };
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
  }
  return { action: diagnostics.length ? null : action, diagnostics };
}
