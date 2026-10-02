/** @fileoverview Explicit custom-source authoring, with bounded data-only JSON and no Lua evaluation. */
import { createDialogueCustomEffectHook } from '../../../src/core/DialogueCustomEffects.ts';
import { readBlockData } from './helpers.js';

const JSON_LIMIT = 2 * 1024 * 1024;

/**
 * Decode editable declarations or preserve a complete existing tooling profile.
 * Visible declared fields own author intent; raw Lua never gains inferred effects.
 * @param {Object} block Blockly block or compatible field/data adapter.
 * @param {string} name Authored global function identifier.
 * @param {string} body Authored Lua source, never executed during compilation.
 * @param {boolean} [sequence=false] Require an explicitly declared single-success sequence.
 * @returns {Object|null} Validated hook with literal bindings, or null for undeclared source.
 * @throws {Error} Invalid JSON, incomplete contracts, unknown profiles or stale tooling data.
 * @example declaredCustomEffectFromBlock(block, block.getFieldValue('NAME'), block.getFieldValue('BODY'));
 */
export function declaredCustomEffectFromBlock(block, name, body, sequence = false) {
  const metadata = readBlockData(block), mode = block.getFieldValue('SOURCE_MODE');
  const json = (field, property) => {
    const source = block.getFieldValue(field);
    if (typeof source !== 'string' || !source.trim() || source.length > JSON_LIMIT) {
      const error = new Error('INVALID_CUSTOM_DECLARATION_JSON: ' + field);
      error.property = property; throw error;
    }
    try { return JSON.parse(source); }
    catch {
      const error = new Error('INVALID_CUSTOM_DECLARATION_JSON: ' + field);
      error.property = property; throw error;
    }
  };
  let candidate;
  if (mode === 'declared') {
    const original = metadata.customEffect?.body;
    const chunks = Array.isArray(original) && original.every(chunk => typeof chunk === 'string') && original.join('\n') === body
      ? original : [body];
    candidate = { name, body: chunks, parameters: json('PARAMETER_BINDINGS', 'customEffect.parameters'),
      contract: json('EFFECT_CONTRACT', 'customEffect.contract'),
      ...(sequence ? { presentation: 'sequence' } : {}) };
  } else {
    if (mode !== undefined && mode !== null && mode !== '' && mode !== 'legacy') throw new Error('INVALID_CUSTOM_SOURCE_MODE');
    if (metadata.customEffect === undefined) return null;
    candidate = metadata.customEffect;
  }
  const declared = createDialogueCustomEffectHook(candidate);
  if (name !== declared.funcName || body !== declared.customEffect.body.join('\n')
      || sequence !== (declared.customEffect.presentation === 'sequence')
      || (mode !== 'declared' && ((metadata.parameterNames !== undefined && JSON.stringify(metadata.parameterNames) !== JSON.stringify(declared.parameterNames))
        || (metadata.hookArguments !== undefined && JSON.stringify(metadata.hookArguments) !== JSON.stringify(declared.params))))) {
    throw new Error('INVALID_DECLARED_CUSTOM_EFFECT_SOURCE');
  }
  return declared;
}
