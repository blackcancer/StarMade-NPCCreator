/**
 * @fileoverview Dialog Node
 *
 * Represents a single TextEntry node in the NPC dialog tree.
 * A node has a text message, optional hook, reactions, and child choices.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

import { HookDefinition } from './Hook.js';

/** Editable menu presentation; not a new native effect or business node kind. */
export type DialogueMenuKind = 'npc_say' | 'npc_say_menu' | 'npc_confirm';

/** Closed generated presentation markers; unknown names must be preserved opaque. */
export function isDialogueMenuKind(value: unknown): value is DialogueMenuKind {
  return typeof value === 'string' && ['npc_say', 'npc_say_menu', 'npc_confirm'].includes(value);
}

/** One lossless marker/shape rule for both IR and legacy native compilation. */
export function isDialogueMenuPresentation(kind: unknown, root: boolean, effectful: boolean, labels: readonly string[]): boolean {
  return isDialogueMenuKind(kind) && !root && !effectful
    && (kind !== 'npc_confirm' || labels.length === 2)
    && (kind !== 'npc_say' || labels.length === 1 && labels[0] === 'Continue');
}

/** A named reaction: hook result code → destination node */
export interface Reaction {
  code: number;
  target: DialogNode;
}

/**
 * A single node in the dialog state machine.
 *
 * Corresponds to Java `TextEntry` + its `add()` and `addReaction()` calls.
 */
export class DialogNode {
  /** Variable name used in generated Lua code (e.g. `entry`, `entry1`, `entryCrewSuccess`). */
  readonly varName: string;

  /** Text displayed to the player. Supports {name}, {faction}, {owner} placeholders. */
  readonly text: string;

  /** Display duration in milliseconds (default 2000). */
  readonly displayMs: number;

  /** Optional hook attached to this node (called when the node is entered). */
  hook: HookDefinition | null = null;

  /** Reactions: hook result code → next node. */
  readonly reactions: Reaction[] = [];

  /**
   * Choices presented to the player.
   * Each entry is { label, target } — corresponds to entry:add(target, label).
   */
  readonly choices: Array<{ label: string; target: DialogNode }> = [];

  /** Optional entryMarking for setConversationState() jumps. */
  marking: string | null = null;

  /** Optional authoring presentation, retained through canonical Lua/import. */
  menuKind?: DialogueMenuKind;

  /** Optional quest-objective authoring marker; never substitutes a predicate. */
  objectiveQuestId?: string;

  constructor(varName: string, text: string, displayMs = 2000) {
    this.varName = varName;
    this.text = text;
    this.displayMs = displayMs;
  }

  /** Add a player-visible choice that transitions to `target`. */
  addChoice(label: string, target: DialogNode): this {
    this.choices.push({ label, target });
    return this;
  }

  /** Add a hook reaction: when the hook returns `code`, go to `target`. */
  addReaction(code: number, target: DialogNode): this {
    this.reactions.push({ code, target });
    return this;
  }

  /** Attach a hook to this node. */
  setHook(hook: HookDefinition): this {
    if (this.hook && this.hook !== hook) throw new Error('Dialog node already has a hook; use a separate action node');
    this.hook = hook;
    return this;
  }

  /** Mark this node with a name for setConversationState() jumps. */
  setMarking(name: string): this {
    this.marking = name;
    return this;
  }

  /** Set an explicit menu presentation; graph shape is checked during compilation. */
  setMenuKind(kind: DialogueMenuKind): this {
    if (!isDialogueMenuKind(kind)) throw new Error('INVALID_MENU_PRESENTATION');
    this.menuKind = kind;
    return this;
  }
}
