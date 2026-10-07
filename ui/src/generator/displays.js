/** @fileoverview Lossless editor representations of shared live-display contracts; never infer an arbitrary Lua read. */
import { decodeDialogueDisplay } from '../../../src/core/DialogueDisplays.ts';
import { readBlockData, enrichSerializedBlock } from './helpers.js';

/**
 * Decode the explicit structured observation fields without evaluating Lua/JSON values.
 * @param {Object} block Blockly field adapter in declared observation mode.
 * @param {string} target Compiler-owned destination symbol.
 * @returns {Object} Independently decoded shared display description.
 * @throws {Error} Invalid/bounded JSON or a closed display-contract violation.
 * @example declaredDisplayFromBlock(block, 'entry_message');
 */
export function declaredDisplayFromBlock(block, target) {
  const source = block.getFieldValue('READ_CONTRACT');
  let read;
  try {
    if (typeof source !== 'string' || !source.trim() || source.length > 2 * 1024 * 1024) throw new Error();
    read = JSON.parse(source);
  } catch {
    const error = new Error('INVALID_DISPLAY_READ_JSON: Supply a complete bounded JSON observation.');
    error.property = 'display.read'; throw error;
  }
  const decoded = decodeDialogueDisplay({ read, transform: block.getFieldValue('TRANSFORM'),
    text: block.getFieldValue('TEXT'), duration: block.getFieldValue('MS'), target,
    ...(readBlockData(block).displayLabels === undefined ? {} : { labels: readBlockData(block).displayLabels }) });
  if (!decoded.display) throw new Error('INVALID_DECLARED_DISPLAY: ' + decoded.diagnostics[0].property,
    { cause: { diagnostics: decoded.diagnostics.map(d => ({ ...d, property: 'display.' + d.property })) } });
  return decoded.display;
}

/** Serialize every valid shared observation without substituting a preset or changing its units. */
export function dialogueDisplayBlock(spec) {
  const decoded = decodeDialogueDisplay({ ...spec, target: 'display_target' });
  if (!decoded.display) throw new Error('INVALID_EDITOR_DISPLAY: ' + decoded.diagnostics[0].property);
  const { read, transform, text, duration, labels } = decoded.display;
  const block = { type: 'npc_say_value', fields: { READ_MODE: 'declared',
    READ_CONTRACT: JSON.stringify(read), TRANSFORM: transform, TEXT: text, MS: duration } };
  return labels === undefined ? block : enrichSerializedBlock(block, { displayLabels: labels });
}
