/**
 * @fileoverview Host-owned runtime boundaries, not compiler I/O or a simulator.
 * These declarations perform no operation and import no browser/Java/DB runtime.
 * Native adapters and deterministic simulation remain independently qualified.
 */

/**
 * Host-resolved keys for one conversation. worldId identifies a coherent save;
 * it is not a promised native UUID. playerId follows the identity port's profile,
 * not a display label or an inferred immutable account ID. Never use global
 * "current player" state to resolve a deferred operation.
 */
export interface DialogueActorContext {
  readonly worldId: string;
  readonly npcId: string;
  readonly playerId: string;
}

/** Failure to read is not equivalent to zero, false, an empty inventory or NULL. */
export type DialoguePortRead<T> =
  | { readonly status: 'available'; readonly value: T }
  | { readonly status: 'unavailable'; readonly reason: string };

/**
 * Applied means observed in the current host, NOT atomically saved with HSQLDB.
 * Pending is a known queued request; indeterminate means its outcome is unknown.
 * Neither may be retried as a fresh mutation or assumed to be successful.
 */
export type DialogueMutationObservation<T> =
  | { readonly status: 'applied'; readonly value: T }
  | { readonly status: 'pending' | 'refused' | 'indeterminate'; readonly reason: string };

/** Host correlation token only; a token does not itself guarantee deduplication. */
export interface DialogueOperation {
  readonly operationId: string;
}

export interface DialogueClockPort {
  /** Nonnegative safe-integer UTC milliseconds; suitable for persisted dates. */
  epochMs(): number;
  /** Nonnegative safe-integer elapsed milliseconds, monotonic within this host run.
   * Never persist this value as a cross-restart cooldown or epoch timestamp. */
  monotonicMs(): number;
}

/** The currently qualified native profile is name-based, not rename-transparent. */
export interface DialogueIdentityPort {
  readonly profile: 'playerstate-name/v1';
  /** Verify host keys before access; refusal must not silently rebind ownership. */
  resolve(context: DialogueActorContext): Promise<DialoguePortRead<DialogueActorContext>>;
}

export interface DialogueInventoryPort {
  /** Block IDs and quantities require adapter-side native bounds validation. */
  quantity(context: DialogueActorContext, blockId: number): Promise<DialoguePortRead<number>>;
  /** Signed block delta; removals require a qualified removal adapter, not giveType.
   * The observed value is the resulting quantity, not a Lua hook result code. */
  change(context: DialogueActorContext, request: DialogueOperation & {
    readonly blockId: number; readonly delta: number;
  }): Promise<DialogueMutationObservation<number>>;
}

export interface DialogueCreditsPort {
  balance(context: DialogueActorContext): Promise<DialoguePortRead<number>>;
  /** Signed integral delta; native range, affordability and locking are adapter
   * responsibilities. A successful result does not acknowledge a player save. */
  change(context: DialogueActorContext, request: DialogueOperation & {
    readonly delta: number;
  }): Promise<DialogueMutationObservation<number>>;
}

/** Explicit owner keys; world ownership cannot accidentally carry a player ID. */
export type DialogueDataOwner =
  | { readonly scope: 'world' }
  | { readonly scope: 'npc'; readonly npcId: string }
  | { readonly scope: 'player'; readonly playerId: string };

/** Business address, never raw SQL, a filename or a replacement world-save DB. */
export interface DialoguePersistenceAddress {
  readonly worldId: string;
  /** Same explicit 1–48 character lowercase IDs as the existing HSQLDB scope. */
  readonly projectId: string;
  readonly moduleId: string;
  readonly owner: DialogueDataOwner;
  readonly key: string;
}

/** Supported scalar data only; no executable source or implicit JSON coercion. */
export type DialoguePersistentValue = null | boolean | number | string;
export type DialoguePersistenceEntry =
  | { readonly found: false }
  | { readonly found: true; readonly value: DialoguePersistentValue };

/** Bound to the specified world's HSQLDB. No cross-port/save atomicity is implied. */
export interface DialoguePersistencePort {
  read(address: DialoguePersistenceAddress): Promise<DialoguePortRead<DialoguePersistenceEntry>>;
  write(address: DialoguePersistenceAddress, value: DialoguePersistentValue,
    operation: DialogueOperation): Promise<DialogueMutationObservation<DialoguePersistenceEntry>>;
  remove(address: DialoguePersistenceAddress,
    operation: DialogueOperation): Promise<DialogueMutationObservation<DialoguePersistenceEntry>>;
}

/** Native integer request outcomes, deliberately NOT a boolean completion flag. */
export type DialogueGravityRequestResult =
  | { readonly code: 0; readonly status: 'pending' }
  | { readonly code: 1; readonly status: 'unchanged' }
  | { readonly code: -1; readonly status: 'refused' };

export interface DialogueGravityPort {
  request(context: DialogueActorContext, active: boolean): Promise<DialogueGravityRequestResult>;
}

/**
 * An execution host owns every port and its lifetime. Compilation accepts none
 * of these ports and cannot perform an effect. Missing optional capabilities
 * must block execution, never turn unsupported operations into successful no-ops.
 */
export interface DialogueRuntimePorts {
  readonly clock: DialogueClockPort;
  readonly identities: DialogueIdentityPort;
  readonly inventory: DialogueInventoryPort;
  readonly credits: DialogueCreditsPort;
  readonly persistence: DialoguePersistencePort;
  readonly gravity?: DialogueGravityPort;
}
