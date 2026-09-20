/** @fileoverview Recover typed condition sockets from explicit per-dialog value reads. */
import { runtimeReference } from '../../../src/emitter/RuntimeVariables.ts';
import { decodeStringExpression, readCallArguments } from './lua-text.js';

/** Decode a typed dynamic condition; unrelated/custom expressions remain untouched. */
export function buildRuntimeCondition(expression) {
  if (!expression.includes('__npc_value(')) return undefined;
  const input = (block, field, token, mode) => {
    const reference = runtimeReference(token);
    if (reference) {
      block.fields[field] = mode === 'number' ? 0 : '';
      block.inputs = block.inputs || {};
      block.inputs[field + '_VAR'] = { block: { type: 'npc_var_ref', fields: { NAME: reference } } };
    } else if (mode === 'number') {
      if (!/^-?\d+(?:\.\d+)?$/.test(token)) throw new Error('Unsupported imported runtime numeric condition');
      block.fields[field] = Number(token);
    } else block.fields[field] = mode === 'text' ? decodeStringExpression(token) : token;
  };
  const player = /^dialogObject:getEntity\(\):(getCredits|getHealth|getMaxHealth|getFactionId|getCurrentSectorId)\(\)\s*(>=|<=|==|~=|>|<)\s*(.+)$/.exec(expression);
  if (player) {
    const types = { getCredits: 'credits', getHealth: 'health', getMaxHealth: 'maxHealth', getFactionId: 'factionId', getCurrentSectorId: 'sectorId' };
    const block = { type: 'npc_cond_player_value', fields: { VALUE_TYPE: types[player[1]], OP: player[2] } };
    input(block, 'VALUE', player[3], 'number');
    return block;
  }
  if (expression.startsWith('dialogObject:isAtBlock(')) {
    const args = readCallArguments(expression.slice('dialogObject:isAtBlock'.length));
    if (args.length !== 3) throw new Error('Unsupported imported runtime position condition');
    const block = { type: 'npc_cond_is_at_block', fields: {} };
    ['X', 'Y', 'Z'].forEach((field, i) => input(block, field, args[i], 'number'));
    return block;
  }
  const storage = /^(_dbGetPlayerValue|_dbGetPlayerNumber|_dbGetPlayerText|_memGetNumber|_memGetText)\((.*)\)\s*(>=|<=|==|~=|>|<)\s*(.+)$/.exec(expression);
  if (!storage) return undefined;
  const args = readCallArguments('(' + storage[2] + ')');
  const sql = storage[1].startsWith('_db');
  if (args.length !== (sql ? 4 : 3) || args[sql ? 2 : 0] !== '_playerKey(dialogObject)') throw new Error('Unsupported imported runtime storage condition');
  const mode = storage[1].endsWith('Number') ? 'number' : storage[1].endsWith('Text') ? 'text' : 'raw';
  const type = mode === 'raw' ? 'value' : mode;
  const block = { type: 'npc_cond_' + (sql ? 'sqlite_' : 'memory_') + type,
    fields: { OP: storage[3] } };
  if (sql) { block.fields.TABLE = decodeStringExpression(args[0]); block.fields.COL = decodeStringExpression(args[1]); }
  else block.fields.KEY = decodeStringExpression(args[1]);
  input(block, 'DEFAULT', args.at(-1), mode);
  input(block, 'VALUE', storage[4], mode);
  return block;
}
