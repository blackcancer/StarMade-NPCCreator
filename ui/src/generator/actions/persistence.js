/**
 * @fileoverview Persistence action generators.
 *
 * Handles generated HSQLDB/SQLite-style memory and table helper actions.
 * Modules follow the StarMade-DB documentation style: file purpose first,
 * section separators, and small generator functions with explicit dependencies.
 *
 * @author InitSysRev
 * @version 1.0.0
 */
import { sqlReadContract } from '../../../../src/emitter/RuntimeVariables.ts';
import { sqlIdentifier } from '../../../../src/db/SqlSchema.ts';
import { createDialogueRuntimeReadHook } from '../../../../src/core/DialogueVariables.ts';
import { runtimeDefault } from '../../../../src/emitter/RuntimeVariables.ts';
import { mutationLiteral } from '../persistentMutations.js';
import { readBlockData } from '../helpers.js';

// =============================================================================
// ACTION GENERATOR
// =============================================================================

/**
 * Try to generate Lua state for a block owned by this category.
 *
 * @param {Object} block Blockly block instance.
 * @param {Object} ctx Explicit generator dependencies from core.js.
 * @returns {string|undefined} Root node variable name when handled; undefined otherwise.
 */
export function genPersistenceAction(block, ctx) {
  const { state: generatorState } = ctx;
  const {
    getOptionalVarExpression: getOptionalVarName,
    luaStringLiteral,
    registerStorageHook,
    makeNode,
    getNode,
    continueAction,
  } = ctx;

  switch (block.type) {
    case 'npc_sqlite_get': {
      const contract = sqlReadContract(Object.fromEntries(['TABLE', 'COL', 'DEFAULT', 'VAR'].map(name => [name, block.getFieldValue(name)])));
      const { TABLE: table, COL: col, VAR: varN } = contract.fields;
      generatorState.runtimeVariables.add(varN);
      const typed = ctx.disabled || readBlockData(block).runtimeProfile === 'legacy-v1' ? null
        : createDialogueRuntimeReadHook({ table, column: col, variable: varN,
          defaultValue: mutationLiteral(runtimeDefault(contract.fields.DEFAULT)) });
      const hookFn = registerStorageHook(`sqliteGetHook_${table}_${col}`, typed ? typed.body : contract.body,
        { parameterNames: typed ? [] : undefined });
      const waitVn = makeNode('...');
      const successVn = continueAction(block, waitVn, `Read: ${varN}`);
      const waitNode = getNode(waitVn);
      waitNode.hook = hookFn;
      if (typed) waitNode.runtimeRead = typed.runtimeRead;
      waitNode.reactions = [{ code: 0, target: successVn }];
      return waitVn;
    }
    case 'npc_sqlite_set': {
      const table = block.getFieldValue('TABLE');
      const col   = block.getFieldValue('COL');
      sqlIdentifier(table); sqlIdentifier(col);
      const value = getOptionalVarName(block, 'VALUE_VAR') || block.getFieldValue('VALUE');
      let hookFn = `sqliteSetHook_${table}_${col}`;
      hookFn = registerStorageHook(hookFn, [
        `local player = _playerKey(dialogObject)`,
        `_dbUpsert(${luaStringLiteral(table)}, "player", player, ${luaStringLiteral(col)}, ${value})`,
        `return 0`,
      ]);
      const waitVn = makeNode('Saving...');
      const successVn = continueAction(block, waitVn, 'Saved!');
      const waitNode = getNode(waitVn);
      waitNode.hook = hookFn;
      waitNode.reactions = [{ code: 0, target: successVn }];
      return waitVn;
    }
    case 'npc_sqlite_increment': {
      const table  = block.getFieldValue('TABLE');
      const col    = block.getFieldValue('COL');
      sqlIdentifier(table); sqlIdentifier(col);
      const amount = getOptionalVarName(block, 'AMOUNT_VAR') || block.getFieldValue('AMOUNT');
      let hookFn = `sqliteIncrHook_${table}_${col}`;
      hookFn = registerStorageHook(hookFn, [
        `local player = _playerKey(dialogObject)`,
        `_dbIncrement(${luaStringLiteral(table)}, "player", player, ${luaStringLiteral(col)}, ${amount})`,
        `return 0`,
      ]);
      const waitVn = makeNode('...');
      const successVn = continueAction(block, waitVn, 'Done!');
      const waitNode = getNode(waitVn);
      waitNode.hook = hookFn;
      waitNode.reactions = [{ code: 0, target: successVn }];
      return waitVn;
    }
    case 'npc_memory_set': {
      const key   = block.getFieldValue('KEY');
      const mode  = block.getFieldValue('MODE');
      const variable = getOptionalVarName(block, 'VALUE_VAR');
      const value = block.getFieldValue('VALUE');
      let hookFn = `memorySetHook_${String(key).replace(/\W/g,'_')}`;
      const luaVal = variable ? variable
                   : mode === 'text' ? luaStringLiteral(value)
                   : mode === 'number' ? String(Number(value) || 0)
                   : String(value || 'nil');
      hookFn = registerStorageHook(hookFn, [
        `local player = _playerKey(dialogObject)`,
        `_memSet(player, ${luaStringLiteral(key)}, ${luaVal})`,
        `return 0`,
      ]);
      const waitVn = makeNode('Saving memory...');
      const successVn = continueAction(block, waitVn, 'Memory updated.');
      const waitNode = getNode(waitVn);
      waitNode.hook = hookFn;
      waitNode.reactions = [{ code: 0, target: successVn }];
      return waitVn;
    }
    case 'npc_memory_increment': {
      const key    = block.getFieldValue('KEY');
      const amount = getOptionalVarName(block, 'AMOUNT_VAR') || block.getFieldValue('AMOUNT');
      let hookFn = `memoryIncrHook_${String(key).replace(/\W/g,'_')}`;
      hookFn = registerStorageHook(hookFn, [
        `local player = _playerKey(dialogObject)`,
        `_memIncrement(player, ${luaStringLiteral(key)}, ${amount})`,
        `return 0`,
      ]);
      const waitVn = makeNode('Updating memory...');
      const successVn = continueAction(block, waitVn, 'Memory counter updated.');
      const waitNode = getNode(waitVn);
      waitNode.hook = hookFn;
      waitNode.reactions = [{ code: 0, target: successVn }];
      return waitVn;
    }
    default:
      return undefined;
  }
}
