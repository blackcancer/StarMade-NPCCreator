/**
 * @fileoverview Flag and world-state action generators.
 *
 * Handles named flags and persistent world-state values.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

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
export function genWorldStateAction(block, ctx) {
  const {
    getOptionalVarName,
    sanitizeIdentPart,
    hashCode,
    luaStringLiteral,
    registerStorageHook,
    makeNode,
    getNode,
    makeLiveValueAction,
    makeStorageBranchAction: makeBranchAction,
    processActions,
    processActionBlock,
    continueAction,
  } = ctx;

  switch (block.type) {
    case 'npc_flag_set': {
      const flagName = block.getFieldValue('FLAG_NAME');
      const value    = block.getFieldValue('VALUE') === 'true';
      const success  = block.getFieldValue('SUCCESS') || 'Flag updated.';
      let hookFn   = `flagSetHook_${sanitizeIdentPart(flagName)}_${value ? 't' : 'f'}`;
      hookFn = registerStorageHook(hookFn, [
        `local player = _playerKey(dialogObject)`,
        `_flagSet(player, ${luaStringLiteral(flagName)}, ${value})`,
        `return 0`,
      ]);
      const waitVn    = makeNode('Updating flag...');
      const successVn = continueAction(block, waitVn, success);
      const waitNode  = getNode(waitVn);
      waitNode.hook      = hookFn;
      waitNode.reactions = [{ code: 0, target: successVn }];
      return waitVn;
    }

    case 'npc_world_set': {
      const key     = block.getFieldValue('KEY');
      const value   = block.getFieldValue('VALUE');
      const success = block.getFieldValue('SUCCESS') || 'World state updated.';
      let hookFn  = `worldSetHook_${sanitizeIdentPart(key)}`;
      hookFn = registerStorageHook(hookFn, [
        `_worldSet(${luaStringLiteral(key)}, ${luaStringLiteral(value)})`,
        `return 0`,
      ]);
      const waitVn    = makeNode('Updating world state...');
      const successVn = continueAction(block, waitVn, success);
      const waitNode  = getNode(waitVn);
      waitNode.hook      = hookFn;
      waitNode.reactions = [{ code: 0, target: successVn }];
      return waitVn;
    }

    case 'npc_world_get': {
      return makeLiveValueAction(block);
    }

    case 'npc_check_flag_db': {
      const flagName = block.getFieldValue('FLAG_NAME');
      const value    = block.getFieldValue('VALUE') || 'true';
      let hookFn   = `checkFlagDbHook_${sanitizeIdentPart(flagName)}_${value}`;
      return makeBranchAction(hookFn, [
        `local player = _playerKey(dialogObject)`,
        `if _flagGet(player, ${luaStringLiteral(flagName)}) == ${value} then return 0 end`,
        `return -1`,
      ], block, 'Checking flag...');
    }

    case 'npc_check_world': {
      const key    = block.getFieldValue('KEY');
      const op     = block.getFieldValue('OP') || '==text';
      const value  = block.getFieldValue('VALUE') || 'true';
      let hookFn = `checkWorldHook_${sanitizeIdentPart(key)}`;
      let condLine;
      if (op.endsWith('text')) {
        const luaOp = op.replace('text', '').trim();
        condLine = `if _worldGet(${luaStringLiteral(key)}, "") ${luaOp} ${luaStringLiteral(value)} then return 0 end`;
      } else {
        const luaOp = op.replace('num', '').trim();
        condLine = `if _worldGetNumber(${luaStringLiteral(key)}, 0) ${luaOp} ${Number(value)||0} then return 0 end`;
      }
      return makeBranchAction(hookFn, [condLine, `return -1`], block, 'Checking world state...');
    }

    case 'npc_get_world': {
      return makeLiveValueAction(block);
    }
    default:
      return undefined;
  }
}
