/**
 * @fileoverview DialogObject API
 *
 * Complete typed interface matching the Java AICreatureDialogAI class
 * exposed as `dialogObject` in StarMade NPC Lua scripts.
 *
 * Source: org.schema.game.common.data.player.dialog.AICreatureDialogAI
 *
 * @author InitSysRev
 * @version 1.0.0
 */

/**
 * All methods available on the `dialogObject` parameter passed to
 * the Lua `create(dialogObject, bindings)` function.
 *
 * Return codes for hook functions:
 *   0   = success
 *  -1   = not enough credits
 *  -2   = inventory full / crew limit reached
 *  -3   = NPC refuses (e.g. not in same faction)
 */
export interface DialogObject {
  // ── NPC identity ────────────────────────────────────────────────────────────

  /** Display name of the NPC character. */
  getConverationParterName(): string;

  /** Faction affinity string of the NPC. */
  getConverationPartnerAffinity(): string;

  /** Faction name the NPC belongs to. */
  getConverationPartnerFactionName(): string;

  /** Name of the NPC's current owner / commander. */
  getConverationPartnerOwnerName(): string;

  /** Conversation partner / NPC name, never a player identity key. */
  getOwnName(): string;

  /** Lua script name used to load this NPC's dialog. */
  getScriptName(): string;

  // ── Conversation state ───────────────────────────────────────────────────────

  /** Store the player's named state on the NPC: 0 for an AIPlayer partner, -1 otherwise; no save receipt. */
  setConversationState(stateName: string): number;

  /** Returns the current conversation state's entryMarking. */
  getConversationState(): string;

  // ── Crew management ──────────────────────────────────────────────────────────

  /** Whether the NPC is already in the player's crew team. */
  isConverationPartnerInTeam(): boolean;

  /**
   * Hire the NPC as crew for free; this method never charges credits.
   * Returns: 0=success, -2=crew full/already in team, -3=faction mismatch.
   */
  hireConverationPartner(): number;

  /**
   * Dismiss the NPC from the player's crew.
   * Returns: 0=success, -1=not in team
   */
  unhireConverationPartner(): number;

  /**
   * Spawn a crew NPC for the given credit price.
   * Returns: 0=success, -1=not enough credits, -2=crew limit reached
   */
  spawnCrew(price: number): number;

  // ── Item / equipment giving ──────────────────────────────────────────────────

  /**
   * Give the player a laser pistol (random color).
   * @param price Credit cost (0 = free)
   * Returns: 0=success, -1=not enough credits, -2=inventory full
   */
  giveLaserWeapon(price: number): number;

  /** Give the player a sniper rifle. */
  giveSniperRifle(price: number): number;

  /** Give the player a rocket launcher. */
  giveRocketLauncher(price: number): number;

  /** Give the player a healing beam tool. */
  giveHealingBeam(price: number): number;

  /** Give the player a power supply beam tool. */
  givePowerSupplyBeam(price: number): number;

  /** Give the player a marker beam. */
  giveMarkerBeam(price: number): number;

  /** Give the player a transporter marker beacon. */
  giveTransporterMarkerBeam(price: number): number;

  /** Give the player a grapple beam. */
  giveGrappleBeam(price: number): number;

  /** Give the player a torch beam tool. */
  giveTorchBeam(price: number): number;

  /** Give the player a build prohibiter tool. */
  giveBuildProhibiter(price: number): number;

  /** Give the player a flashlight. */
  giveFlashLight(price: number): number;

  /** Give the player a space helmet. */
  giveHelmet(price: number): number;

  /**
   * Give the player any item by block type ID and count.
   * @param type  Block/item type ID (short)
   * @param count Number of items
   * Returns: 0=given, -1=inventory full. This operation does not charge credits.
   */
  giveType(type: number, count: number): number;

  /**
   * Give the player a meta item of a specific MetaObjectType.
   *
   * MetaObjectType values (bind with luajava.bindClass):
   *   WEAPON, HELMET, BLUEPRINT, RECIPE, LOG_BOOK,
   *   FLASH_LIGHT, BUILD_PROHIBITER, BLOCK_STORAGE, VIRTUAL_BLUEPRINT
   *
   * Usage in Lua:
   *   local MetaType = luajava.bindClass("org.schema.game.common.data.element.meta.MetaObjectManager$MetaObjectType")
   *   dialogObject:giveMetaItem(MetaType.WEAPON, 0, 1)
   *
   * @param metaType  MetaObjectType enum value
   * @param subType   Item sub-type ID (weapon color, etc.)
   * @param count     Count to give
   * Returns: 0=success, -1=not enough credits, -2=inventory full
   */
  giveMetaItem(metaType: unknown, subType: number, count: number): number;

  // ── Player state access (via getEntity()) ─────────────────────────────────
  // Note: getEntity() returns the PlayerState. These are accessed as:
  //   dialogObject:getEntity():getCredits()
  //   dialogObject:getEntity():getHealth()
  //   etc.
  // The Lua code must call getEntity() first to get the PlayerState reference.
  // These are NOT direct methods on dialogObject — see AIGameEntityState.getEntity()

  // ── World interaction ─────────────────────────────────────────────────────────

  /**
   * Check the conversation partner creature's block coordinate relative to its
   * segment-controller affinity. Invalid native context may return true with
   * assertions disabled; this is not an independently qualified arrival check.
   * @param x Local X
   * @param y Local Y
   * @param z Local Z
   */
  isAtBlock(x: number, y: number, z: number): boolean;

  /**
   * Request a path for the conversation partner creature.
   * The selected source profile always returns -1, including after scheduling.
   * Neither scheduling success nor arrival can be inferred from this result.
   */
  moveTo(x: number, y: number, z: number): number;

  /**
   * Activate or deactivate a block at the given coordinate.
   * @param active true=activate, false=deactivate
   * Returns 0 when queued, 1 when already set, -1 on failure with assertions
   * disabled; invalid contexts can assert instead when assertions are enabled.
   */
  activateBlock(x: number, y: number, z: number, active: boolean): number;

  /** Queue a block toggle: 0 when queued, -1 on failure. */
  activateBlockSwitch(x: number, y: number, z: number): number;

  /**
   * Set or remove gravity for the player.
   * @param enabled true=normal gravity, false=zero-g
   * Returns 0 when scheduled, 1 when already set, -1 on failure.
   */
  giveGravity(enabled: boolean): number;

  /**
   * DANGEROUS: mark the first matching entity in the player's sector for deletion
   * using a UID prefix, not an exact ID. Returns 1 when marked, -1 if not found.
   */
  destroyShip(uniqueId: string): number;

  // ── Tutorial system ───────────────────────────────────────────────────────────

  /**
   * Trigger a tutorial step by name.
   * Returns 0 after the native request; this does not prove tutorial completion.
   */
  callTutorial(tutorialName: string): number;

  // ── Text formatting ───────────────────────────────────────────────────────────

  /**
   * Format a string with NPC-context variable substitution.
   * Supports %s placeholders resolved against player/NPC context.
   * Returns an Object[] suitable for passing to TextEntry constructor.
   */
  format(text: string): unknown[];
  format(text: string, arg1: unknown): unknown[];
  format(text: string, arg1: unknown, arg2: unknown): unknown[];
  format(text: string, arg1: unknown, arg2: unknown, arg3: unknown): unknown[];
  format(text: string, arg1: unknown, arg2: unknown, arg3: unknown, arg4: unknown): unknown[];
  format(text: string, arg1: unknown, arg2: unknown, arg3: unknown, arg4: unknown, arg5: unknown): unknown[];
}

/**
 * Java class names used with luajava.bindClass() and luajava.newInstance().
 */
export const JAVA_CLASSES = {
  DialogSystem:                'org.schema.game.common.data.player.dialog.DialogSystem',
  DialogStateMachineFactory:   'org.schema.game.common.data.player.dialog.DialogStateMachineFactory',
  DialogStateMachineFactoryEntry: 'org.schema.game.common.data.player.dialog.DialogStateMachineFactoryEntry',
  TextEntry:                   'org.schema.game.common.data.player.dialog.TextEntry',
  DialogTextEntryHookLua:      'org.schema.game.common.data.player.dialog.DialogTextEntryHookLua',
} as const;

/**
 * MetaObjectType values for giveMetaItem().
 * Bind with: luajava.bindClass("org.schema.game.common.data.element.meta.MetaObjectManager$MetaObjectType")
 */
export const META_OBJECT_TYPES = [
  'WEAPON',
  'HELMET',
  'BLUEPRINT',
  'RECIPE',
  'LOG_BOOK',
  'FLASH_LIGHT',
  'BUILD_PROHIBITER',
  'BLOCK_STORAGE',
  'VIRTUAL_BLUEPRINT',
] as const;

export type MetaObjectType = typeof META_OBJECT_TYPES[number];

/** Return code constants from dialogObject methods. */
export const HOOK_RESULT = {
  // Generic
  SUCCESS:              0,
  NOT_ENOUGH_CREDITS:  -1,
  INVENTORY_FULL:      -2,
  REFUSED:             -3,

  // destroyShip — returns 1 on success (Java source confirmed)
  DESTROY_SUCCESS:      1,
  NOT_FOUND:           -1,

  // hireConverationPartner — no -1 (credit check removed in Java source)
  CREW_FULL_OR_IN_TEAM:-2,
  FACTION_MISMATCH:    -3,

  // giveGravity
  GRAVITY_ALREADY_SET:  1,
  GRAVITY_FAILED:      -1,

  // giveMetaItem
  META_NO_CREDITS:     -1,
  META_INV_FULL:       -2,
} as const;
