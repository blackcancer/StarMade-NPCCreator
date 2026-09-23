/**
 * @fileoverview Dialog Builder
 *
 * Fluent API for constructing StarMade NPC dialog trees.
 * Produces a ScriptDefinition ready for Lua emission.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

import { DialogNode } from './DialogNode.js';
import { HookDefinition, Hooks } from './Hook.js';
import { ScriptDefinition, ScriptOptions } from './ScriptDefinition.js';
import { HOOK_RESULT, MetaObjectType } from './DialogObject.js';
import { creditAmount } from './CreditHook.js';
import { createPositionHook } from './PositionHook.js';
import { PURCHASE_INTENT_BINDING } from '../db/StockPurchase.js';

// ── Standard reaction nodes (shared) ─────────────────────────────────────────

/** Creates the standard "not enough credits" failure node. */
function makeFailed(script: ScriptDefinition): DialogNode {
  return new DialogNode(script.nextNodeName('entryFailed'), 'You don\'t have enough money!');
}

/** Creates the standard "inventory full" failure node. */
function makeFailed2(script: ScriptDefinition): DialogNode {
  return new DialogNode(script.nextNodeName('entryFailed2'), 'Sorry, your inventory is full!');
}

/** Creates the standard "NPC refuses" failure node. */
function makeFailed3(script: ScriptDefinition): DialogNode {
  return new DialogNode(script.nextNodeName('entryFailed3'), 'I\'m not doing that.');
}

/** Creates the standard "success" confirmation node. */
function makeSuccess(script: ScriptDefinition, text = 'Here you go!'): DialogNode {
  return new DialogNode(script.nextNodeName('entrySuccess'), text);
}

// ── NodeBuilder ───────────────────────────────────────────────────────────────

/**
 * Fluent builder for a single dialog node.
 *
 * Returned by DialogBuilder.addChoice() and DialogBuilder.greeting().
 */
export class NodeBuilder {
  private readonly _node: DialogNode;
  private readonly _script: ScriptDefinition;
  private readonly _parent: DialogBuilder | NodeBuilder | null;

  constructor(
    script: ScriptDefinition,
    varName: string,
    text: string,
    displayMs = 2000,
    parent: DialogBuilder | NodeBuilder | null = null,
  ) {
    this._script = script;
    this._node   = new DialogNode(varName, text, displayMs);
    this._parent = parent;
  }

  get node(): DialogNode { return this._node; }

  /**
   * Add a player-visible choice.
   * @param label  Button label shown to the player
   * @param build  Builder callback that configures the target node
   */
  addChoice(label: string, build: (b: NodeBuilder) => void): this {
    const child = new NodeBuilder(this._script, this._script.nextNodeName(), label, 2000, this);
    build(child);
    this._node.addChoice(label, child.node);
    return this;
  }

  /**
   * Add a "go back" choice that returns to this node's parent.
   * Only works when the parent is a NodeBuilder with a resolved node.
   */
  goBack(label = 'Actually, never mind.'): this {
    if (this._parent instanceof NodeBuilder) {
      this._node.addChoice(label, this._parent.node);
    }
    return this;
  }

  /** Set the display duration in milliseconds. */
  displayMs(ms: number): this {
    (this._node as any).displayMs = ms;
    return this;
  }

  /** Mark this node for setConversationState() jumps. */
  mark(name: string): this {
    this._node.setMarking(name);
    return this;
  }

  // ── Hire / unhire ──────────────────────────────────────────────────────────

  /**
   * Pay once to request and confirm an absolute block activation on the NPC's
   * persistent affinity structure. OFF opens a native door. Pending responses
   * expose a Continue choice which reuses the same bound intent. Ambiguous
   * interrupted operations retain the shared journal's reconciliation barrier.
   * Requires explicit HSQL state; never combines independent debit/refund hooks.
   */
  paidActivateBlock(price: number, x: number, y: number, z: number, active = false): this {
    if (!this._script.db) throw new Error('PAID_ACTIVATION_REQUIRES_HSQL');
    const amount = creditAmount(price);
    if (amount < 0) throw new Error('PAID_ACTIVATION_PRICE');
    if (typeof active !== 'boolean') throw new Error('PAID_ACTIVATION_STATE');
    if ([x, y, z].some(value => typeof value !== 'number')) throw new Error('PAID_ACTIVATION_COORDINATES');
    const position = createPositionHook('activateBlock', [x, y, z], active);
    this._script.db.enablePaidActivations();
    const hook = this._script.registerHook({
      funcName: 'paidActivationApiHook',
      parameterNames: ['intent', 'price', 'x', 'y', 'z', 'active'],
      params: [PURCHASE_INTENT_BINDING, String(amount), ...position.params!],
      body: ['return _paidBlockActivation(dialogObject, intent, price, x, y, z, active)'],
    });
    const success = makeSuccess(this._script, 'Activation confirmed.');
    const pending = new DialogNode(this._script.nextNodeName('entryPaidPending'),
      'Activation requested. Continue to check whether it has completed.');
    pending.addChoice('Continue', this._node);
    this._node.setHook(hook)
      .addReaction(0, success)
      .addReaction(1, success)
      .addReaction(-1, new DialogNode(this._script.nextNodeName('entryPaidRefused'), 'Activation refused. Payment refunded.'))
      .addReaction(-2, new DialogNode(this._script.nextNodeName('entryPaidNoCredits'), 'Not enough credits.'))
      .addReaction(2, pending);
    return this;
  }

  /**
   * Hire the NPC for free. Native hiring does not debit credits.
   * @param price Must be zero until paid recruitment is qualified.
   * @throws Error when a nonzero or invalid price would otherwise be ignored.
   */
  hire(price = 0, successText = 'I\'m honoured to work with you, commander!'): this {
    if (price !== 0) throw new Error('PAID_HIRE_UNQUALIFIED: Native hiring is free; price must be zero.');
    const hook = this._script.registerHook(Hooks.hire());
    const success = makeSuccess(this._script, successText);
    const failed2 = new DialogNode(this._script.nextNodeName(), 'Crew full or already in team.');
    const failed3 = makeFailed3(this._script);

    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.SUCCESS, success)
      .addReaction(HOOK_RESULT.INVENTORY_FULL, failed2)
      .addReaction(HOOK_RESULT.REFUSED, failed3);
    return this;
  }

  /** Dismiss the NPC from the crew. */
  unhire(successText = 'Yes, commander!', failText = 'No, commander!'): this {
    const hook = this._script.registerHook({
      funcName: 'unhireHookFunc',
      body: [`return dialogObject:unhireConverationPartner();`],
    });
    const success = makeSuccess(this._script, successText);
    const failed  = new DialogNode(this._script.nextNodeName('entryUnhireFailed'), failText);

    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.SUCCESS, success)
      .addReaction(HOOK_RESULT.NOT_ENOUGH_CREDITS, failed);
    return this;
  }

  // ── Sell items ─────────────────────────────────────────────────────────────

  /**
   * Sell a built-in item to the player.
   * @param item   Item key (laser, sniper, rocket, helmet, healing, power, marker,
   *               transporter, grapple, torch, prohibiter, flashlight)
   * @param price  Credit cost
   */
  sell(
    item:
      | 'laser' | 'sniper' | 'rocket' | 'helmet' | 'healing' | 'power'
      | 'marker' | 'transporter' | 'grapple' | 'torch' | 'prohibiter' | 'flashlight',
    price: number,
    successText = 'Thank you!',
  ): this {
    const hookMap: Record<string, () => HookDefinition> = {
      laser:       () => Hooks.giveLaser(price),
      sniper:      () => Hooks.giveSniperRifle(price),
      rocket:      () => Hooks.giveRocketLauncher(price),
      helmet:      () => Hooks.giveHelmet(price),
      healing:     () => Hooks.giveHealingBeam(price),
      power:       () => Hooks.givePowerSupplyBeam(price),
      marker:      () => Hooks.giveMarkerBeam(price),
      transporter: () => Hooks.giveTransporterBeacon(price),
      grapple:     () => Hooks.giveGrappleBeam(price),
      torch:       () => Hooks.giveTorchBeam(price),
      prohibiter:  () => Hooks.giveBuildProhibiter(price),
      flashlight:  () => Hooks.giveFlashLight(price),
    };
    const hook = this._script.registerHook(hookMap[item]());
    const success = makeSuccess(this._script, successText);
    const failed  = makeFailed(this._script);
    const failed2 = makeFailed2(this._script);

    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.SUCCESS, success)
      .addReaction(HOOK_RESULT.NOT_ENOUGH_CREDITS, failed)
      .addReaction(HOOK_RESULT.INVENTORY_FULL, failed2);
    return this;
  }

  /**
   * Give blocks for free; native giveType has no payment argument.
   * @param typeId  Block type ID
   * @param count   Count
   * @param price   Must be zero; paid block grants are not yet qualified.
   * @throws Error for a nonzero/invalid price or invalid block ID/count.
   */
  giveType(typeId: number, count: number, price = 0, successText = 'Here you go!'): this {
    if (price !== 0) throw new Error('PAID_BLOCK_GRANT_UNQUALIFIED: giveType supports free grants only; price must be zero.');
    const hook = this._script.registerHook(Hooks.giveType(typeId, count));
    const success = makeSuccess(this._script, successText);
    const failed2 = makeFailed2(this._script);
    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.SUCCESS, success)
      .addReaction(-1, failed2);
    return this;
  }

  // ── World interaction ──────────────────────────────────────────────────────

  /** Request activation; route queued (0), already set (1) and failure (-1). */
  activateBlock(x: number, y: number, z: number, active = true): this {
    const hook = this._script.registerHook(Hooks.activateBlock(x, y, z, active));
    const success = new DialogNode(this._script.nextNodeName(), 'Activation queued.');
    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.SUCCESS, success)
      .addReaction(1, new DialogNode(this._script.nextNodeName(), 'Already in that state.'))
      .addReaction(-1, new DialogNode(this._script.nextNodeName(), 'Could not activate the block.'));
    return this;
  }

  /** Toggle a block state. */
  activateBlockSwitch(x: number, y: number, z: number): this {
    const hook = this._script.registerHook(Hooks.activateBlockSwitch(x, y, z));
    const success = new DialogNode(this._script.nextNodeName(), 'Activation queued.');
    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.SUCCESS, success)
      .addReaction(-1, new DialogNode(this._script.nextNodeName(), 'Could not toggle the block.'));
    return this;
  }

  /**
   * Request a path; the source profile always returns -1, even after scheduling.
   * The terminal acknowledgement does not prove scheduling or arrival.
   */
  moveTo(x: number, y: number, z: number): this {
    const hook = this._script.registerHook(Hooks.moveTo(x, y, z));
    this._node.setHook(hook).addReaction(-1, new DialogNode(this._script.nextNodeName(), 'Movement request returned; arrival is unconfirmed.'));
    return this;
  }

  // ── World actions (new) ─────────────────────────────────────────────────

  /**
   * Destroy an entity by UID prefix.
   * Returns code 1 when marked for deletion, -1 when no match is found.
   * Prefix selection can affect a different entity than an exact-ID lookup.
   */
  destroyShip(
    uid: string,
    successText = 'Deletion requested for a matching UID prefix.',
    failText    = 'Entity not found.',
  ): this {
    const hook    = this._script.registerHook(Hooks.destroyShip(uid));
    const success = new DialogNode(this._script.nextNodeName('entryDestroyed'), successText);
    const fail    = new DialogNode(this._script.nextNodeName('entryDestroyFail'), failText);
    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.DESTROY_SUCCESS, success)   // 1 = success
      .addReaction(HOOK_RESULT.NOT_FOUND, fail);            // -1 = not found
    return this;
  }

  /**
   * Enable or disable player gravity.
   * Returns 0 (success), 1 (already set), -1 (failed).
   */
  giveGravity(
    active: boolean,
    successText = active ? 'Gravity enable requested.' : 'Gravity disable requested.',
    alreadySetText = 'Already in that state.',
    failText = 'Could not change gravity.',
  ): this {
    const hook      = this._script.registerHook(Hooks.giveGravity(active));
    const success   = new DialogNode(this._script.nextNodeName('entryGravOk'),   successText);
    const alreadySet= new DialogNode(this._script.nextNodeName('entryGravSet'),  alreadySetText);
    const fail      = new DialogNode(this._script.nextNodeName('entryGravFail'), failText);
    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.SUCCESS,            success)
      .addReaction(HOOK_RESULT.GRAVITY_ALREADY_SET, alreadySet) // 1
      .addReaction(HOOK_RESULT.GRAVITY_FAILED,      fail);       // -1
    return this;
  }

  /**
   * Start a tutorial sequence.
   * Always returns 0.
   */
  callTutorial(name: string, successText = 'Tutorial requested.'): this {
    const hook    = this._script.registerHook(Hooks.callTutorial(name));
    const success = new DialogNode(this._script.nextNodeName('entryTutorial'), successText);
    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.SUCCESS, success);
    return this;
  }

  /**
   * Spawn a new crew NPC for a credit cost.
   * Returns 0 (success), -1 (no credits), -2 (crew full).
   */
  spawnCrew(
    cost: number,
    successText    = 'Welcome!',
    noCreditsText  = "You don't have enough money!",
    crewFullText   = "You can't have more crew!",
  ): this {
    const hook     = this._script.registerHook(Hooks.spawnCrew(cost));
    const success  = new DialogNode(this._script.nextNodeName('entrySpawnOk'),   successText);
    const noCredit = new DialogNode(this._script.nextNodeName('entrySpawnNoC'),  noCreditsText);
    const crewFull = new DialogNode(this._script.nextNodeName('entrySpawnFull'), crewFullText);
    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.SUCCESS,            success)
      .addReaction(HOOK_RESULT.NOT_ENOUGH_CREDITS, noCredit)
      .addReaction(HOOK_RESULT.INVENTORY_FULL,     crewFull);
    return this;
  }

  /**
   * Give the player a meta-item.
   * @param metaType  MetaObjectType name ('WEAPON', 'HELMET', etc.)
   * @param subType   Sub-type ID
   * @param cost      Credit cost (NOT count — Java API confirmed)
   * Returns 0 (success), -1 (no credits), -2 (inventory full).
   */
  giveMetaItem(
    metaType: MetaObjectType,
    subType: number,
    cost: number,
    successText  = 'Here you go!',
    noCreditsText = "You don't have enough credits.",
    invFullText  = 'Inventory full.',
  ): this {
    const hook     = this._script.registerHook(Hooks.giveMetaItem(metaType, subType, cost));
    const success  = makeSuccess(this._script, successText);
    const noCredit = new DialogNode(this._script.nextNodeName('entryMetaNoC'),  noCreditsText);
    const invFull  = new DialogNode(this._script.nextNodeName('entryMetaFull'), invFullText);
    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.SUCCESS,         success)
      .addReaction(HOOK_RESULT.META_NO_CREDITS, noCredit)
      .addReaction(HOOK_RESULT.META_INV_FULL,   invFull);
    return this;
  }

  /**
   * Send a HUD message to the player (outside the dialog).
   * Uses org.schema.schine.network.server.ServerMessage (correct package).
   * Routes the hook's zero result to a terminal acknowledgement node.
   * This acknowledges processing, not independently verified network delivery.
   */
  sendMessage(
    text: string,
    type: 'simple' | 'info' | 'warn' | 'error' = 'info',
  ): this {
    const hook = this._script.registerHook(Hooks.sendMessage(text, type));
    this._node.setHook(hook).addReaction(0, new DialogNode(this._script.nextNodeName('entryMessageDone'), 'Message processed.'));
    return this;
  }

  /**
   * Store a named conversation state on the NPC (no DB required).
   * Persists between dialog openings. Returns 0 / -1.
   */
  setConversationState(
    state: string,
    successText = 'State set.',
    failText    = 'Could not set state.',
  ): this {
    const hook    = this._script.registerHook(Hooks.setConversationState(state));
    const success = new DialogNode(this._script.nextNodeName('entryConvOk'),   successText);
    const fail    = new DialogNode(this._script.nextNodeName('entryConvFail'), failText);
    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.SUCCESS,   success)
      .addReaction(HOOK_RESULT.NOT_FOUND, fail);
    return this;
  }

  /**
   * Branch based on whether the player is standing at block coordinates.
   * Returns 0 (at block) / -1 (not there).
   */
  isAtBlock(
    x: number,
    y: number,
    z: number,
    inPositionText  = 'You are in position!',
    notThereText    = 'You need to go to the marker.',
  ): this {
    const hook        = this._script.registerHook(Hooks.isAtBlock(x, y, z));
    const inPosition  = new DialogNode(this._script.nextNodeName('entryAtBlock'),  inPositionText);
    const notThere    = new DialogNode(this._script.nextNodeName('entryNotThere'), notThereText);
    this._node
      .setHook(hook)
      .addReaction(HOOK_RESULT.SUCCESS,   inPosition)
      .addReaction(HOOK_RESULT.NOT_FOUND, notThere);
    return this;
  }

  // ── Custom hook ────────────────────────────────────────────────────────────

  /**
   * Attach a fully custom hook to this node.
   *
   * @example
   * ```ts
   * node.customHook(Hooks.custom('myHook', [
   *   'local val = _dbGet("SELECT done FROM quests WHERE player = ?", dialogObject:getOwnName())',
   *   'if val == "1" then return 0 end',
   *   'return -1',
   * ]), {
   *   0:  successNode,
   *   [-1]: failNode,
   * })
   * ```
   */
  customHook(
    hook: HookDefinition,
    reactions: Record<number, DialogNode>,
  ): this {
    this._script.registerHook(hook);
    this._node.setHook(hook);
    for (const [code, target] of Object.entries(reactions)) {
      this._node.addReaction(Number(code), target);
    }
    return this;
  }
}

// ── DialogBuilder ─────────────────────────────────────────────────────────────

/**
 * Root-level fluent builder for a complete NPC dialog script.
 *
 * @example
 * ```ts
 * const script = new DialogBuilder({ name: 'my-merchant' })
 *   .greeting("Hello {name}! I'm {partner}, of {faction}.")
 *   .addChoice("Hire me", b => b.hire(0))
 *   .addChoice("Buy a laser", b => b.sell('laser', 100_000))
 *   .addChoice("Goodbye.")
 *   .build();
 *
 * console.log(LuaEmitter.emit(script));
 * ```
 */
export class DialogBuilder {
  private readonly _script: ScriptDefinition;
  private _root: NodeBuilder | null = null;
  private _built = false;
  private _buildStarted = false;
  private readonly _choices: Array<{ label: string; build: (b: NodeBuilder) => void }> = [];

  constructor(options: ScriptOptions) {
    this._script = new ScriptDefinition(options);
  }

  /**
   * Set the NPC's opening greeting text.
   * Supports placeholders: {name} → NPC name, {partner} → partner name,
   * {faction} → faction name, {owner} → owner name.
   */
  greeting(text: string, displayMs = 2000): this {
    if (this._built) throw new Error('DialogBuilder is already built');
    if (this._buildStarted) throw new Error('DialogBuilder construction already started');
    this._root = new NodeBuilder(this._script, 'entry', text, displayMs, null);
    return this;
  }

  /**
   * Add a top-level player choice from the root node.
   * @param label  Choice button label
   * @param build  Optional builder callback for the target node
   */
  addChoice(label: string, build?: (b: NodeBuilder) => void): this {
    if (this._built) throw new Error('DialogBuilder is already built');
    if (this._buildStarted) throw new Error('DialogBuilder construction already started');
    this._choices.push({ label, build: build ?? (() => {}) });
    return this;
  }

  /**
   * Build once; subsequent calls return the same script without re-running callbacks.
   * Construction locks the builder, including during callbacks and after failure.
   * Failed callbacks are never retried; create a new builder to try again.
   */
  build(): ScriptDefinition {
    if (this._built) return this._script;
    if (this._buildStarted) throw new Error('DialogBuilder construction already started');
    if (!this._root) {
      throw new Error('DialogBuilder: call greeting() before build()');
    }
    this._buildStarted = true;

    // Attach top-level choices to root
    for (const { label, build } of this._choices) {
      const child = new NodeBuilder(
        this._script, this._script.nextNodeName(), `[${label}]`, 2000, this._root
      );
      build(child);
      this._root.node.addChoice(label, child.node);
    }

    this._script.root = this._root.node;
    this._built = true;
    return this._script;
  }
}
