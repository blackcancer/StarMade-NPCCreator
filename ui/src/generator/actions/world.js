/**
 * @fileoverview World action generators.
 *
 * Handles world/NPC/ship actions such as movement, gravity and tutorials.
 * Modules follow the StarMade-DB documentation style: file purpose first,
 * section separators, and small generator functions with explicit dependencies.
 *
 * @author InitSysRev
 * @version 1.0.0
 */
import { createPositionHook, positionCoordinate } from '../../../../src/core/PositionHook.ts';
import { Hooks } from '../../../../src/core/Hook.ts';
import { readBlockData } from '../helpers.js';
import { explicitResultReactions } from '../../resultRoutes.js';
import { creditAmount } from '../../../../src/core/CreditHook.ts';
import { PURCHASE_INTENT_BINDING } from '../../../../src/db/StockPurchase.ts';
import { createDialogueJournaledAuthoringHook } from '../../../../src/core/DialogueJournaledAuthoring.ts';
import { t } from '../../i18n.js';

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
export function genWorldAction(block, ctx) {
  const { state: generatorState } = ctx;
  const {
    getOptionalVarName,
    sanitizeIdentPart,
    luaStringLiteral,
    registerHook,
    registerStorageHook,
    makeNode,
    getNode,
    processActions,
    processActionBlock,
  } = ctx;
  const metadata = readBlockData(block);
  const worldNode = text => makeNode(metadata.waitText ?? text, metadata.waitMs ?? 2000);

  // A next block means immediate continuation after the native call returns,
  // never an implicit wait for path completion or a queued world effect.
  const continuation = (parent, terminalText) => {
    const next = block.getNextBlock();
    if (!next) return makeNode(terminalText);
    const target = processActionBlock(next, parent);
    if (!target) throw new Error('Unsupported world action continuation');
    return target;
  };

  switch (block.type) {
    case 'npc_paid_activate': {
      const price = creditAmount(block.getFieldValue('PRICE'));
      if (price < 0) throw new Error('PAID_ACTIVATION_PRICE');
      const state = block.getFieldValue('STATE');
      if (!['true', 'false'].includes(state)) throw new Error('PAID_ACTIVATION_STATE');
      const coordinates = ['X', 'Y', 'Z'].map(axis => positionCoordinate(block.getFieldValue(axis), ''));
      createPositionHook('activateBlock', coordinates, state === 'true');
      generatorState.usesPaidActivations = true;
      const definition = createDialogueJournaledAuthoringHook({ kind: 'paid-block-activation', price,
        x: coordinates[0], y: coordinates[1], z: coordinates[2], active: state === 'true' }, 'visual');
      const hook = registerStorageHook('paidActivationHook', definition.body, { action: definition.action });
      const wait = worldNode(t('Processing...')), node = getNode(wait);
      node.hook = hook;
      node.hookArguments = [PURCHASE_INTENT_BINDING];
      node.action = definition.action;
      let pending;
      if (block.graphPending_ === true) {
        pending = processActions(block, 'PENDING', wait);
        if (!pending) throw new Error('MISSING_PAID_CONFIRMATION_ACTION');
      } else {
        pending = makeNode(block.getFieldValue('PENDING_TEXT'), metadata.pendingMs ?? 2000);
        getNode(pending).choices.push({ label: block.getFieldValue('CONFIRM_LABEL'), targetVarName: wait, blockId: block.id });
        getNode(pending).comment = metadata.pendingComment;
      }
      const success = processActions(block, 'SUCCESS', wait) || makeNode(t('Activation confirmed.'));
      node.reactions = [
        { code: 0, target: success }, { code: 1, target: processActions(block, 'ALREADY_ACTIVE', wait) || success },
        { code: -1, target: processActions(block, 'REFUSED', wait) || makeNode(t('Activation refused. Payment refunded.')) },
        { code: -2, target: processActions(block, 'NO_CREDITS', wait) || makeNode(t('Not enough credits.')) },
        { code: 2, target: pending },
      ];
      return wait;
    }
    case 'npc_activate_block': {
      const coordinates = ['X', 'Y', 'Z'].map(axis => positionCoordinate(block.getFieldValue(axis), getOptionalVarName(block, axis + '_VAR')));
      const st = block.getFieldValue('STATE');
      if (!['true', 'false', 'toggle'].includes(st)) throw new Error('Invalid block state');
      const definition = st === 'toggle' ? createPositionHook('activateBlockSwitch', coordinates) : createPositionHook('activateBlock', coordinates, st === 'true');
      const hookFn = definition.funcName;
      registerHook(hookFn, definition.body, { parameterNames: definition.parameterNames });
      const waitVn = worldNode('Please wait...');
      const node = getNode(waitVn);
      node.hook = hookFn;
      node.hookArguments = definition.params;
      if (definition.action) node.action = definition.action;
      const explicit = explicitResultReactions(block, waitVn, processActions);
      if (explicit) node.reactions = explicit;
      else {
        const next = continuation(waitVn, 'Activation queued or already set.');
        node.reactions = [{ code: 0, target: next }];
        if (st !== 'toggle') node.reactions.push({ code: 1, target: next });
        node.reactions.push({ code: -1, target: makeNode('Could not change the block activation.') });
      }
      return waitVn;
    }
    case 'npc_move_to': {
      const coordinates = ['X', 'Y', 'Z'].map(axis => positionCoordinate(block.getFieldValue(axis), getOptionalVarName(block, axis + '_VAR')));
      const definition = createPositionHook('moveTo', coordinates);
      const hookFn = definition.funcName;
      registerHook(hookFn, definition.body, { parameterNames: definition.parameterNames });
      const waitVn = worldNode('Moving...');
      const node = getNode(waitVn);
      node.hook = hookFn;
      node.hookArguments = definition.params;
      if (definition.action) node.action = definition.action;
      node.reactions = explicitResultReactions(block, waitVn, processActions) ?? [{ code: -1, target: continuation(waitVn, 'Movement request returned; arrival is unconfirmed.') }];
      return waitVn;
    }
    case 'npc_destroy_ship': {
      const uid    = block.getFieldValue('UID');
      const definition = Hooks.destroyShip(uid);
      const hookFn = definition.funcName;
      registerHook(hookFn, definition.body, { parameterNames: definition.parameterNames });
      const waitVn = worldNode('...');
      const node   = getNode(waitVn);
      node.hook = hookFn;
      node.hookArguments = definition.params;
      node.action = definition.action;
      node.reactions = explicitResultReactions(block, waitVn, processActions) ?? [
        { code: 1,  target: processActions(block, 'SUCCESS', waitVn) || makeNode('Deletion requested for a matching UID prefix.') },
        { code: -1, target: processActions(block, 'FAIL',    waitVn) || makeNode('Entity not found.') },
      ];
      return waitVn;
    }
    case 'npc_give_gravity': {
      const state = block.getFieldValue('STATE') ?? 'true';
      if (!['true', 'false'].includes(state)) throw new Error('Invalid gravity state');
      const hookFn = `gravityHook_${state}`;
      const definition = Hooks.giveGravity(state === 'true');
      registerHook(hookFn, definition.body, { action: definition.action });
      const waitVn = worldNode('...');
      const node = getNode(waitVn);
      node.hook = hookFn;
      const explicit = explicitResultReactions(block, waitVn, processActions);
      if (explicit) node.reactions = explicit;
      else {
        const next = continuation(waitVn, 'Gravity change requested or already set.');
        node.reactions = [{ code: 0, target: next }, { code: 1, target: next }, { code: -1, target: makeNode('Could not change gravity.') }];
      }
      return waitVn;
    }
    case 'npc_call_tutorial': {
      const name = block.getFieldValue('NAME');
      const hookFn = `tutorialHook_${sanitizeIdentPart(name)}`;
      registerHook(hookFn, [`return dialogObject:callTutorial(${luaStringLiteral(name)});`]);
      const waitVn = worldNode('...');
      const node = getNode(waitVn);
      node.hook = hookFn;
      node._unsupportedNative = 'UNSUPPORTED_NATIVE_TUTORIAL: StarMade 0.304.7 no longer runs legacy tutorials.';
      node.reactions = explicitResultReactions(block, waitVn, processActions) ?? [{ code: 0, target: continuation(waitVn, 'Tutorial requested.') }];
      return waitVn;
    }
    default:
      return undefined;
  }
}
