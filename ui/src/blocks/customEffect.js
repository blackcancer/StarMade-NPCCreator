/** @fileoverview Explicit authoring controls; legacy/imported profiles acquire no inferred effects. */
import { resultInput, validateResultCodes } from '../resultRoutes.js';
import { t } from '../i18n.js';

/** Synchronize only validated scalar socket IDs; never detach a connected subtree. */
function syncResultInputs(block, source) {
  if (block.type !== 'npc_custom_hook') return true;
  if (typeof source !== 'string' || source.length > 2 * 1024 * 1024) return true;
  let codes;
  try {
    const data = JSON.parse(source);
    if (!Array.isArray(data?.results) || data.results.length === 0 || data.results.length > 64) return true;
    codes = validateResultCodes(data.results.map(result => result?.code));
  } catch { return true; } // Incomplete forms remain editable, but compilation refuses them.
  const previous = block.getResultCodes?.() ?? [0, -1];
  if (JSON.stringify(previous) === JSON.stringify(codes)) return true;
  const wanted = new Set(codes.map(code => resultInput('npc_custom_hook', code)));
  const removed = block.inputList.filter(input => (input.name === 'SUCCESS' || input.name === 'FAIL' || input.name.startsWith('RESULT_'))
    && !wanted.has(input.name));
  if (removed.some(input => input.connection?.isConnected())) {
    block.setWarningText?.(t('CONNECTED_CUSTOM_RESULTS: Disconnect removed result branches before changing the contract.'));
    return false;
  }
  for (const input of removed) block.removeInput(input.name);
  for (const code of codes) {
    const name = resultInput('npc_custom_hook', code);
    if (!block.getInput(name)) block.appendStatementInput(name).setCheck(null).appendField('Return ' + code + ' →');
  }
  block.explicitResultCodes_ = codes.slice();
  block.setWarningText?.(null);
  return true;
}

/**
 * Append explicit declaration controls without certifying or replacing legacy source.
 * Contract edits never disconnect a connected result subtree automatically.
 * @param {Object} block Custom hook or sequence being initialized.
 * @param {Object} Blockly Blockly field constructors supplied by the editor.
 * @returns {void}
 * @example appendCustomEffectFields(this, Blockly);
 */
export function appendCustomEffectFields(block, Blockly) {
  block.appendDummyInput().appendField('Lua source profile')
    .appendField(new Blockly.FieldDropdown([
      ['Existing profile', 'legacy'], ['Declared contract', 'declared'],
    ], value => value !== 'declared' || syncResultInputs(block, block.getFieldValue('EFFECT_CONTRACT')) ? value : null), 'SOURCE_MODE');
  block.appendDummyInput().appendField('Effect contract (JSON)')
    .appendField(new Blockly.FieldTextInput('', value =>
      block.getFieldValue('SOURCE_MODE') !== 'declared' || syncResultInputs(block, value) ? value : null), 'EFFECT_CONTRACT');
  block.appendDummyInput().appendField('Literal parameter bindings (JSON)')
    .appendField(new Blockly.FieldTextInput('[]'), 'PARAMETER_BINDINGS');
  block.appendDummyInput().appendField('Declarations describe intent, not a sandbox.');
}
