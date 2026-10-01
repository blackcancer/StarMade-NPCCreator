/**
 * @fileoverview Crew action generators.
 *
 * Handles hire, dismiss and spawn crew action blocks.
 * Modules follow the StarMade-DB documentation style: file purpose first,
 * section separators, and small generator functions with explicit dependencies.
 *
 * @author InitSysRev
 * @version 1.0.0
 */
import { createPricedHook, itemNumberField } from '../../../../src/core/NativeItemHook.ts';
import { Hooks } from '../../../../src/core/Hook.ts';

import { explicitResultReactions, makeResultNode } from '../../resultRoutes.js';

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
export function genCrewAction(block, ctx) {
  const {
    getOptionalVarName,
    registerHook,
    makeNode,
    getNode,
    processActions,
  } = ctx;

  switch (block.type) {
    case 'npc_hire': {
      if (getOptionalVarName(block, 'PRICE_VAR') || itemNumberField(block.getFieldValue('PRICE'), 'COST') !== 0) {
        throw new Error('PAID_HIRE_UNQUALIFIED: Native hiring is free; remove the price variable and use price zero.');
      }
      const definition = Hooks.hire();
      const hookFn = definition.funcName;
      registerHook(hookFn, definition.body);
      const waitVn  = makeResultNode(block, 'Please wait...', makeNode);
      const node    = getNode(waitVn);
      node.hook     = hookFn;
      node.action = definition.action;
      node.reactions = explicitResultReactions(block, waitVn, processActions) ?? [
        { code:  0, target: processActions(block, 'HIRED',     waitVn) || makeNode("I'm honoured!") },
        { code: -2, target: processActions(block, 'CREW_FULL', waitVn) || makeNode('Crew full or already in team.') },
        { code: -3, target: processActions(block, 'REFUSED',   waitVn) || makeNode("Different faction — I won't follow you.") },
      ];
      return waitVn;
    }
    case 'npc_unhire': {
      const definition = Hooks.unhire();
      registerHook(definition.funcName, definition.body);
      const waitVn = makeResultNode(block, 'Please wait...', makeNode);
      const node   = getNode(waitVn);
      node.hook    = 'unhireHookFunc';
      node.action = definition.action;
      node.reactions = explicitResultReactions(block, waitVn, processActions) ?? [
        { code:  0, target: processActions(block, 'SUCCESS', waitVn) || makeNode('Yes, commander!') },
        { code: -1, target: processActions(block, 'FAIL',    waitVn) || makeNode('No, commander!') },
      ];
      return waitVn;
    }
    case 'npc_spawn_crew': {
      const variable = getOptionalVarName(block, 'PRICE_VAR');
      const definition = createPricedHook('spawnCrew', variable ? 0 : itemNumberField(block.getFieldValue('PRICE'), 'COST'), variable);
      registerHook(definition.funcName, definition.body, { parameterNames: definition.parameterNames });
      const waitVn = makeResultNode(block, 'Please wait...', makeNode);
      const node   = getNode(waitVn);
      node.hook    = definition.funcName;
      node.hookArguments = definition.params;
      if (definition.action) node.action = definition.action;
      node.reactions = explicitResultReactions(block, waitVn, processActions) ?? [
        { code:  0, target: processActions(block, 'SUCCESS',    waitVn) || makeNode('Welcome!') },
        { code: -1, target: processActions(block, 'NO_CREDITS', waitVn) || makeNode("You don't have enough money!") },
        { code: -2, target: processActions(block, 'CREW_FULL',  waitVn) || makeNode("You can't have more crew!") },
      ];
      return waitVn;
    }
    default:
      return undefined;
  }
}
