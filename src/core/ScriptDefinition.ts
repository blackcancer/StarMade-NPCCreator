/**
 * @fileoverview Script Definition
 *
 * Top-level container for an NPC Lua script.
 * Holds the root dialog node, all hook definitions, optional HSQLDB state,
 * and optional arbitrary Lua preamble.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

import { DialogNode } from './DialogNode.js';
import { HookDefinition } from './Hook.js';
import { HsqlState } from '../db/HsqlState.js';
import { assertCompatibleHookDefinitions, validateHookDefinition } from './HookContract.js';
import { decodeDialogueModuleVariables, type DialogueModuleVariable } from './DialogueVariables.js';

export interface ScriptOptions {
  /** Literal module initial values; arbitrary trusted source still belongs to preamble/custom effects. */
  variables?: readonly DialogueModuleVariable[];
  /**
   * The script name (used as file name without extension).
   * Must match the name in npcConfig.xml.
   */
  name: string;

  /** Optional description / JSDoc for the generated file. */
  description?: string;

  /** Optional HSQLDB state module. If provided, generates the DB init block. */
  db?: HsqlState;

  /**
   * Optional Lua lines added at the top of the file (after DB init),
   * before any hook functions. Useful for global constants and utilities.
   */
  preamble?: string[];
}

/**
 * A complete NPC Lua script definition.
 *
 * Use DialogBuilder to construct one, then call toLua() to emit the script.
 */
export class ScriptDefinition {
  readonly variables: readonly DialogueModuleVariable[];
  readonly name: string;
  readonly description: string;
  readonly db: HsqlState | null;
  readonly preamble: string[];

  /** Root dialog node. */
  root: DialogNode | null = null;

  /** All hook definitions collected during build. */
  readonly hooks = new Map<string, HookDefinition>();
  private nodeCounter = 0;

  /** Allocate identifiers within this script, independently of other builders. */
  nextNodeName(prefix = 'entry'): string {
    return `${prefix}${++this.nodeCounter}`;
  }

  constructor(options: ScriptOptions) {
    const decoded = decodeDialogueModuleVariables(options.variables ?? []);
    if (!decoded.variables) throw new Error('INVALID_MODULE_VARIABLES: ' + JSON.stringify(decoded.diagnostics), { cause: { diagnostics: decoded.diagnostics } });
    this.variables = decoded.variables;
    this.name = options.name;
    this.description = options.description ?? `NPC dialog script: ${options.name}`;
    this.db = options.db ?? null;
    this.preamble = options.preamble ?? [];
  }

  /**
   * Share only identical function definitions, not attachment arguments.
   * Conflicting bodies or formal names are rejected instead of overwritten.
   * Returns the incoming attachment so its bound arguments stay independent.
   */
  registerHook(hook: HookDefinition): HookDefinition {
    validateHookDefinition(hook);
    const existing = this.hooks.get(hook.funcName);
    if (existing) {
      assertCompatibleHookDefinitions(existing, hook);
    } else {
      this.hooks.set(hook.funcName, hook);
    }
    return hook;
  }
}
