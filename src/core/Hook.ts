/**
 * @fileoverview Hook Definition
 *
 * Defines Lua hook functions (DialogTextEntryHookLua) and the callback
 * body that executes when the hook is triggered by the game engine.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

import { luaStringLiteral } from '../emitter/LuaText.js';
import { createPositionHook } from './PositionHook.js';
import { createBlockGrantHook } from './BlockGrantHook.js';
import { createPricedHook, createMetaItemHook } from './NativeItemHook.js';
import { createDialogueActionHook, type DialogueAction } from './DialogueActions.js';
import { createDialogueConditionHook, type DialogueCondition } from './DialogueConditions.js';
import { createDialogueConditionAuthoringHook } from './DialogueConditionAuthoring.js';
import { createDialogueCustomEffectHook, type DialogueCustomEffect } from './DialogueCustomEffects.js';
import { createDialogueDisplayHook, type DialogueDisplay } from './DialogueDisplays.js';
import { createDialogueRuntimeReadHook, createDialogueBoundActionHook, type DialogueRuntimeRead, type DialogueActionBinding } from './DialogueVariables.js';
import { createDialogueCommunicationHook, DIALOGUE_MESSAGE_TYPES } from './DialogueCommunication.js';
import { createDialogueWaitHook } from './DialogueWaitAuthoring.js';
import type { DialogueWait } from './DialogueWaits.js';

/**
 * A hook is a Lua function + a DialogTextEntryHookLua Java object.
 *
 * When the game calls the hook, it passes `dialogObject` and any
 * bound parameters. The function must return an integer code:
 * Result meanings are method-specific: for example, giveType -1 means inventory
 * full, while priced equipment -1 means insufficient credits. Do not infer a
 * universal result map from the numeric value alone.
 *
 * Custom codes (e.g. -10, -20) are also supported for custom logic.
 */
export interface HookDefinition {
  /** Bounded wait draft; native export requires a qualified entry-state adapter. */
  wait?: DialogueWait;
  /** Lua function name (must be globally unique in the script). */
  funcName: string;

  /**
   * Lua function body lines (without `function` declaration).
   * Parameters start with dialogObject, followed by parameterNames when declared
   * or a variadic tail when parameterNames is omitted.
   * Must end with a `return <int>` statement.
   *
   * @example
   * ```ts
   * body: ['return dialogObject:hireConverationPartner();']
   * ```
   */
  body: string[];

  /**
   * Extra bound parameters passed to the hook (Lua table literal).
   * Defaults to `{}`.
   * @example `['price', '50000']` → `{price, 50000}` bound parameters
   */
  params?: string[];

  /**
   * Formal names after dialogObject, separate from the bound params expressions.
   * Omit to emit a variadic function; use [] to declare no extra arguments.
   * When supplied, every attachment must bind exactly this many arguments.
   */
  parameterNames?: string[];

  /** Preserve an explicitly authored custom body as opaque code on editor import. */
  opaque?: boolean;
  /** Keep legacy descriptors inspectable while refusing unsupported native exports. */
  unsupportedNative?: string;
  /** Explicit migrated semantic contract; never inferred from custom Lua. */
  action?: DialogueAction;
  /** Explicit boolean predicate; its native entry bridge returns 0/-1, not boolean. */
  condition?: DialogueCondition;
  /** Explicit trusted custom source and declared effects; never inferred or sandboxed. */
  customEffect?: DialogueCustomEffect;
  /** Entry-time read with an isolated unhooked display target and explicit continuation. */
  display?: DialogueDisplay;
  /** Explicit per-conversation SQL destination; native consumers validate observed scalars. */
  runtimeRead?: DialogueRuntimeRead;
  /** Entry-time references overriding only supported parameters of action. */
  bindings?: DialogueActionBinding[];
}

/** Built-in hooks for common dialogObject actions. */
export const Hooks = {
  /** Declare bounded polling with four explicit outcomes; native admission remains separate. */
  wait(wait: DialogueWait): HookDefinition {
    return createDialogueWaitHook(wait);
  },
  /** Read a declared HSQLDB column at hook entry; unread, initialized null and false stay distinct. */
  runtimeRead(read: DialogueRuntimeRead): HookDefinition {
    return createDialogueRuntimeReadHook(read);
  },
  /** Capture normal action arguments once, but resolve explicit SQL references on each entry. */
  boundAction(action: DialogueAction, bindings: readonly DialogueActionBinding[]): HookDefinition {
    return createDialogueBoundActionHook(action, bindings);
  },
  /** Prepare one live message binding. Connect result 0 to display.target; subsequent work requires Continue. */
  display(display: DialogueDisplay): HookDefinition {
    return createDialogueDisplayHook(display);
  },
  /** Preserve declared custom Lua, with literal bindings and no retry guarantee. */
  customEffect(effect: DialogueCustomEffect): HookDefinition {
    return createDialogueCustomEffectHook(effect);
  },
  /** Immediate typed predicate routing; not a delayed-condition scheduler. */
  condition(condition: DialogueCondition, name?: string): HookDefinition {
    return createDialogueConditionHook(condition, name);
  },
  /** Typed root predicate with owned greeting presentation; wire both 0/-1 plain greeting targets. */
  conditionalGreeting(condition: DialogueCondition, name?: string): HookDefinition {
    return createDialogueConditionAuthoringHook(condition, 'greeting', name);
  },
  /**
   * Adjust a native balance by an exact signed integer, refusing overdraft.
   * This is non-idempotent and confirms the write, not an entity save or SQL receipt.
   * @throws Error for amounts outside the safe-integer domain.
   * @example Hooks.adjustCredits(-500);
   */
  adjustCredits(amount: number): HookDefinition {
    return createDialogueActionHook({ kind: 'adjust-credits', amount });
  },
  /** Hire the conversation partner as crew. */
  hire(): HookDefinition {
    return createDialogueActionHook({ kind: 'hire' });
  },

  /** Dismiss the conversation partner from the crew. */
  unhire(): HookDefinition {
    return createDialogueActionHook({ kind: 'dismiss' });
  },

  /** Spawn a crew member for a given price. */
  spawnCrew(price: number): HookDefinition {
    return createPricedHook('spawnCrew', price);
  },

  /** Give the player a laser weapon at a given price. */
  giveLaser(price: number): HookDefinition {
    return createPricedHook('giveLaserWeapon', price);
  },

  giveSniperRifle(price: number): HookDefinition {
    return createPricedHook('giveSniperRifle', price);
  },
  giveRocketLauncher(price: number): HookDefinition {
    return createPricedHook('giveRocketLauncher', price);
  },
  giveHealingBeam(price: number): HookDefinition {
    return createPricedHook('giveHealingBeam', price);
  },
  givePowerSupplyBeam(price: number): HookDefinition {
    return createPricedHook('givePowerSupplyBeam', price);
  },
  giveMarkerBeam(price: number): HookDefinition {
    return createPricedHook('giveMarkerBeam', price);
  },
  giveTransporterBeacon(price: number): HookDefinition {
    return createPricedHook('giveTransporterMarkerBeam', price);
  },
  giveGrappleBeam(price: number): HookDefinition {
    return createPricedHook('giveGrappleBeam', price);
  },
  giveTorchBeam(price: number): HookDefinition {
    return createPricedHook('giveTorchBeam', price);
  },
  giveBuildProhibiter(price: number): HookDefinition {
    return createPricedHook('giveBuildProhibiter', price);
  },
  giveFlashLight(price: number): HookDefinition {
    return createPricedHook('giveFlashLight', price);
  },
  giveHelmet(price: number): HookDefinition {
    return createPricedHook('giveHelmet', price);
  },

  /** Give any block type by ID. */
  giveType(typeId: number, count: number): HookDefinition {
    return createBlockGrantHook(typeId, count);
  },
  /** Standalone withdrawal; a failed post-mutation notification must never trigger automatic retry. */
  withdrawBlocks(typeId: number, count: number): HookDefinition {
    return createDialogueActionHook({ kind: 'withdraw-blocks', typeId, count });
  },

  /**
   * Activate a block using independently bound int32 coordinates and a boolean.
   * @returns A reusable function definition with attachment-specific arguments.
   * @throws Error for non-integer/out-of-range coordinates or non-boolean state.
   */
  activateBlock(x: number, y: number, z: number, active: boolean): HookDefinition {
    return createPositionHook('activateBlock', [x, y, z], active);
  },

  /**
   * Toggle a block; coordinates are bound arguments, never parts of its name.
   * @returns A reusable definition with three signed Java int arguments.
   * @throws Error for non-integer or out-of-range coordinates.
   */
  activateBlockSwitch(x: number, y: number, z: number): HookDefinition {
    return createPositionHook('activateBlockSwitch', [x, y, z]);
  },

  /**
   * Request native movement; completion is not established by this definition.
   * @returns A reusable definition with three signed Java int arguments.
   * @throws Error for non-integer or out-of-range coordinates.
   */
  moveTo(x: number, y: number, z: number): HookDefinition {
    return createPositionHook('moveTo', [x, y, z]);
  },

  /** Legacy descriptor only: StarMade 0.304.7 removed tutorial execution. */
  callTutorial(name: string): HookDefinition {
    return {
      unsupportedNative: 'UNSUPPORTED_NATIVE_TUTORIAL: StarMade 0.304.7 no longer runs legacy tutorials.',
      funcName: `callTutorialHookFunc_${name.replace(/\W/g, '_')}`,
      body: [`return dialogObject:callTutorial(${luaStringLiteral(name)});`],
    };
  },

  /** Store the player's named state on the NPC; the caller routes both native 0/-1 outcomes. */
  setConversationState(stateName: string): HookDefinition {
    return createDialogueCommunicationHook({ kind: 'set-conversation-state', state: stateName });
  },

  /**
   * Custom hook — write arbitrary Lua body lines.
   * Always end with a `return <int>` statement.
   *
   * @example
   * ```ts
   * Hooks.custom('checkQuestHook', [
   *   'local player = _playerKey(dialogObject)',
   *   'if _dbGet("SELECT done FROM quests WHERE player=?", player) == 1 then return 0 end',
   *   'return -1',
   * ])
   * ```
   */
  custom(funcName: string, body: string[]): HookDefinition {
    return { funcName, body, opaque: true };
  },

  // ── World actions ──────────────────────────────────────────────────────────────────

  /**
   * Destroy an entity by UID prefix.
   * Returns 1 on success (Java source confirmed — NOT 0), -1 if not found.
   */
  destroyShip(uid: string): HookDefinition {
    return createDialogueActionHook({ kind: 'destroy-prefix', uidPrefix: uid });
  },

  /**
   * Enable or disable gravity for the player.
   * Returns 0 (success), 1 (already in target state), -1 (failed).
   */
  giveGravity(active: boolean): HookDefinition {
    return createDialogueActionHook({ kind: 'gravity', active });
  },

  /**
   * Trigger a named tutorial sequence. Returns 0 always.
   * (duplicate removed — kept original at line ~148)
   */

  /**
   * Spawn a new crew NPC for a credit cost.
   * Returns 0 (success), -1 (not enough credits), -2 (crew full).
   * The reusable definition binds the cost independently on each attachment.
   */

  /**
   * Give the player a meta-item (non-block item) at a credit cost.
   * @param metaType  MetaObjectType enum name (e.g. 'WEAPON', 'HELMET')
   * @param subType   Sub-type ID
   * @param cost      Credit cost (3rd param is cost, NOT count — Java API confirmed)
   * Returns 0 (success), -1 (not enough credits), -2 (inventory full).
   */
  giveMetaItem(metaType: string, subType: number, cost: number): HookDefinition {
    return createMetaItemHook(metaType, subType, cost);
  },

  /**
   * Send a HUD message to the player.
   * Uses org.schema.schine.network.server.ServerMessage (correct package).
   * Type: 0=simple, 1=info, 2=warning, 3=error.
   * Always returns 0.
   */
  sendMessage(
    text: string,
    type: 'simple' | 'info' | 'warn' | 'error' = 'info',
  ): HookDefinition {
    // Preserve the legacy API's unknown-type fallback without admitting it to typed IR.
    const hook = createDialogueCommunicationHook({ kind: 'hud-message', text,
      messageType: Object.hasOwn(DIALOGUE_MESSAGE_TYPES, type) ? type : 'info' });
    return { ...hook, funcName: hook.funcName.replace(/^sendMsgHook_[a-z]+_/, 'sendMsgHook_' + type + '_') };
  },

  /**
   * Store a named conversation state on the NPC.
   * Uses dialogObject:setConversationState(name).
   * Returns 0 (success), -1 (NPC is not an AIPlayer).
   * (duplicate removed — kept original at line ~156)
   */

  /**
   * Check if the player is standing at block coordinates.
   * Returns 0 if at block, -1 if not.
   * Note: isAtBlock() returns boolean in Java; we convert to int.
   * @returns A reusable predicate with independently bound int32 coordinates.
   * @throws Error for non-integer or out-of-range coordinates.
   */
  isAtBlock(x: number, y: number, z: number): HookDefinition {
    return createPositionHook('isAtBlock', [x, y, z]);
  },

};
