/**
 * @fileoverview Exact imported result sockets shared by Blockly and the compiler.
 * Legacy blocks omit extraState; imported blocks own their ordered int32 set.
 * No native result code is translated, and an absent destination is never made up.
 */
import { readBlockData } from './generator/helpers.js';
export { CUSTOM_HOOK_MARKER } from '../../src/core/HookContract.ts';
export const SEQUENCE_HOOK_MARKER = '-- NPCC_SEQUENCE_HOOK_V1';
export const WORLD_RESULT_TYPES = new Set(['npc_activate_block', 'npc_move_to', 'npc_give_gravity', 'npc_destroy_ship', 'npc_call_tutorial']);
export const BINARY_RESULT_TYPES = new Set([
  'npc_if_condition', 'npc_check_credits', 'npc_check_player_value', 'npc_check_flag',
  'npc_check_custom_condition', 'npc_is_at_block', 'npc_check_inventory', 'npc_take_item',
  'npc_quest_require_status', 'npc_quest_require_step', 'npc_check_rep', 'npc_check_cooldown',
  'npc_check_stock', 'npc_check_flag_db', 'npc_check_world',
]);
const MAPPED_RESULT_INPUTS = {
  npc_campaign_transition: { 0: 'SUCCESS', 1: 'FAIL' },
  ...Object.fromEntries([...BINARY_RESULT_TYPES].map(type => [type, { 0: 'THEN', '-1': 'ELSE' }])),
  npc_give_type: { 0: 'GIVEN', '-1': 'INV_FULL' },
  npc_give_meta_item: { 0: 'GIVEN', '-1': 'NO_CREDITS', '-2': 'INV_FULL' },
  npc_sell_item: { 0: 'SOLD', '-1': 'NO_CREDITS', '-2': 'INV_FULL' },
  npc_hire: { 0: 'HIRED', '-2': 'CREW_FULL', '-3': 'REFUSED' },
  npc_unhire: { 0: 'SUCCESS', '-1': 'FAIL' },
  npc_spawn_crew: { 0: 'SUCCESS', '-1': 'NO_CREDITS', '-2': 'CREW_FULL' },
  npc_stock_sell: { 0: 'SOLD', 1: 'FAIL' },
  npc_daily_reward: { 0: 'SUCCESS', 1: 'FAIL' },
  npc_give_credits: { 0: 'SUCCESS', '-1': 'FAIL' },
  npc_set_conv_state: { 0: 'SUCCESS', '-1': 'FAIL' },
};
export const EXACT_RESULT_TYPES = new Set([...WORLD_RESULT_TYPES, ...Object.keys(MAPPED_RESULT_INPUTS), 'npc_custom_hook']);

/** Root campaign mode is explicit presentation, never inferred from a detached action. */
export function isDialogueRootBlock(block) {
  return block.type === 'npc_greeting' || block.type === 'npc_cond_greeting' || block.type === 'npc_graph_root'
    || block.type === 'npc_campaign_transition' && block.campaignRoot_ === true;
}

/**
 * Validate and clone a bounded ordered set. Empty sets are editable, not exportable.
 * @param {unknown} value Serialized result codes.
 * @returns {number[]} An independently owned array.
 * @throws {Error} INVALID_RESULT_CODES for duplicates, bounds or type violations.
 * @example validateResultCodes([0, -1]); // [0, -1]
 */
export function validateResultCodes(value) {
  if (!Array.isArray(value) || value.length > 10000) throw new Error('INVALID_RESULT_CODES');
  const seen = new Set();
  for (const code of value) {
    if (!Number.isInteger(code) || code < -2147483648 || code > 2147483647 || seen.has(code)) throw new Error('INVALID_RESULT_CODES');
    seen.add(code);
  }
  return value.slice();
}

/**
 * @param {string} type Blockly action type.
 * @param {string} [state] Activation mode; toggle has no code-1 result.
 * @returns {number[]|null} Allowed native results; null means author-defined int32.
 * @throws {Error} UNKNOWN_RESULT_ACTION for an unregistered action.
 */
export function nativeResultCodes(type, state) {
  if (type === 'npc_custom_hook') return null;
  if (Object.hasOwn(MAPPED_RESULT_INPUTS, type)) return Object.keys(MAPPED_RESULT_INPUTS[type]).map(Number);
  if (type === 'npc_activate_block') return state === 'toggle' ? [0, -1] : [0, 1, -1];
  const codes = { npc_move_to: [-1], npc_give_gravity: [0, 1, -1], npc_destroy_ship: [1, -1], npc_call_tutorial: [0] };
  if (!Object.hasOwn(codes, type)) throw new Error('UNKNOWN_RESULT_ACTION');
  return codes[type];
}

/** @returns {string} Stable statement socket name for an action/result pair. */
export function resultInput(type, code) {
  if (Object.hasOwn(MAPPED_RESULT_INPUTS, type) && Object.hasOwn(MAPPED_RESULT_INPUTS[type], code)) return MAPPED_RESULT_INPUTS[type][code];
  if ((type === 'npc_custom_hook' && code === 0) || (type === 'npc_destroy_ship' && code === 1)) return 'SUCCESS';
  if ((type === 'npc_custom_hook' || type === 'npc_destroy_ship') && code === -1) return 'FAIL';
  return 'RESULT_' + code;
}

const RESULT_INPUT_NAMES = new Set(['SUCCESS', 'FAIL', ...Object.values(MAPPED_RESULT_INPUTS).flatMap(Object.values)]);
const isResultInput = name => RESULT_INPUT_NAMES.has(name) || name.startsWith('RESULT_');

/**
 * Preserve authored waiting text, including empty text and zero duration.
 * @param {Object} block Blockly block or generator adapter with optional data.
 * @param {string} fallback Default waiting text for newly authored blocks.
 * @param {Function} makeNode Generator node allocator.
 * @returns {string} Allocated node identifier.
 */
export function makeResultNode(block, fallback, makeNode) {
  const metadata = readBlockData(block);
  return makeNode(metadata.waitText ?? fallback, metadata.waitMs ?? 2000);
}

/** Default blocks retain their legacy shape. Imported blocks own exact sockets. */
export const resultInputsMixin = {
  getResultCodes() { return this.explicitResultCodes_?.slice(); },
  saveExtraState() {
    return this.explicitResultCodes_ === undefined ? null : { resultCodes: this.explicitResultCodes_.slice() };
  },
  loadExtraState(state) {
    const codes = validateResultCodes(state?.resultCodes);
    if (this.nextConnection?.isConnected() || this.inputList.some(input => isResultInput(input.name) && input.connection.isConnected())) {
      throw new Error('CONNECTED_RESULT_SHAPE: preserve the existing children before changing result sockets');
    }
    for (const input of this.inputList.slice()) if (isResultInput(input.name)) this.removeInput(input.name);
    if (this.nextConnection) this.setNextStatement(false);
    for (const code of codes) this.appendStatementInput(resultInput(this.type, code)).setCheck(null).appendField('Return ' + code + ' →');
    this.explicitResultCodes_ = codes;
  },
};

/**
 * Compile only explicitly owned paths; legacy default behavior is caller-owned.
 * @param {Object} block Blockly block or legacy generator adapter.
 * @param {string} parent Owning hook node identifier.
 * @param {Function} processActions Compile the connected statement subtree.
 * @returns {Array<{code:number,target:string}>|undefined} Exact edges or legacy mode.
 * @throws {Error} Invalid codes, next-connection ambiguity or missing actions.
 */
export function explicitResultReactions(block, parent, processActions) {
  const codes = block.getResultCodes?.();
  if (codes === undefined) return undefined;
  validateResultCodes(codes);
  if (block.getNextBlock()) throw new Error('AMBIGUOUS_RESULT_CONTINUATION');
  const allowed = nativeResultCodes(block.type, block.getFieldValue('STATE'));
  const resolve = createResultTargetResolver(block, parent, processActions);
  return codes.map(code => {
    if (allowed && !allowed.includes(code)) throw new Error('UNSUPPORTED_NATIVE_RESULT: ' + block.type + '/' + code);
    const target = resolve(code, resultInput(block.type, code));
    if (!target) throw new Error('MISSING_RESULT_ACTION: ' + code);
    return { code, target };
  });
}

/**
 * Preserve explicitly imported terminal identity across one owner's result paths.
 * Equal authored text alone never creates shared identity; edited or effectful
 * destinations remain independently compiled. Missing paths stay caller-owned.
 * @param {Object} block Owning Blockly action, with optional imported reactions.
 * @param {string} parent Owning generated node identifier.
 * @param {Function} processActions Statement compiler with optional terminal reuse.
 * @returns {Function} Resolve (integer result code, statement socket) to a node or null.
 */
export function createResultTargetResolver(block, parent, processActions) {
  const imported = readBlockData(block).reactions;
  const shared = new Map();
  return (code, input) => {
    const child = block.getInputTargetBlock?.(input);
    const origin = Array.isArray(imported) ? imported.find(reaction => reaction.code === code)?.targetVar : undefined;
    // Repeated imported terminal destinations must remain one native node.
    // Edited text/duration/metadata splits them again; effectful subtrees never
    // acquire inferred identity or deduplication from similar source/text.
    const terminal = typeof origin === 'string' && child?.type === 'npc_say' && !child.getNextBlock()
      && typeof processActions.reuseTerminalTarget === 'function';
    const signature = terminal ? JSON.stringify([child.getFieldValue('TEXT'), child.getFieldValue('MS'),
      child.data, child.isEnabled?.(), child.getInheritedDisabled?.(), child.getCommentText?.()]) : null;
    const identity = terminal ? JSON.stringify([origin, signature]) : null;
    const previous = terminal ? shared.get(identity) : null;
    const target = previous ? processActions.reuseTerminalTarget(previous, child) : processActions(block, input, parent);
    if (terminal) shared.set(identity, target);
    return target;
  };
}
