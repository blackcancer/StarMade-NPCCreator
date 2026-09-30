/**
 * @fileoverview Native-target lowering model, separate from semantic DialogueIR.
 * This compiler boundary preserves editor metadata and explicit bindings. It is
 * not a project schema or simulator input: source bodies are never evaluated by
 * the compiler and do not acquire inferred effect semantics.
 */
import type { HookFunctionShape } from './HookContract.js';

export interface NativeDialogueHook extends HookFunctionShape {
  /** Entry callbacks use integer results; boolean delayed conditions are separate. */
  readonly resultType: 'integer';
  readonly sourceKind: 'generated' | 'opaque';
  readonly disabled?: boolean;
  readonly comment?: string | null;
  readonly unsupportedNative?: string;
}

export interface NativeDialogueNode {
  /** Compiler-owned Lua symbol, not the future business project's stable ID. */
  readonly varName: string;
  readonly text: string;
  readonly ms: number;
  readonly hook?: string | null;
  readonly hookArguments?: readonly string[];
  readonly reactions: readonly { readonly code: number; readonly target: string | { readonly varName: string } }[];
  readonly choices: readonly { readonly label: string; readonly targetVarName: string | { readonly varName: string }; readonly disabled?: boolean }[];
  readonly marking?: string | null;
  readonly disabled?: boolean;
  readonly comment?: string | null;
  readonly menuKind?: string;
  readonly objectiveQuestId?: string;
  readonly liveTemplate?: string;
  readonly liveDisplay?: string;
  readonly _unsupportedNative?: string;
  readonly _delayedFollowup?: boolean;
  readonly _unqualifiedPolling?: boolean;
}

export interface NativeDialogueProgram {
  /** Formatting only: aliases and legacy section comments, not action semantics. */
  readonly presentation: 'fluent' | 'visual';
  readonly prefix: readonly string[];
  readonly rootVar: string;
  readonly nodes: readonly NativeDialogueNode[];
  readonly hooks: readonly NativeDialogueHook[];
  readonly runtimeVariables: ReadonlySet<string>;
  /** Existing fluent raw hooks do not opt into the visual live-reader protocol. */
  readonly validateLiveValues: boolean;
}

/** Generated statement/body-chunk span; columns count one-based UTF-16 units.
 * A shared hook body has one span per owning node at the same physical position.
 * disabled describes commented emitted source, not whether an owner can run it. */
export interface NativeDialogueSourceSpan {
  readonly nodeId: string;
  readonly property: string;
  readonly start: { readonly line: number; readonly column: number };
  readonly end: { readonly line: number; readonly column: number };
  readonly disabled: boolean;
}
