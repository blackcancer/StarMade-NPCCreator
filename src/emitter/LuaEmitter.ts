/** @fileoverview Fluent adapter for the canonical native Lua compiler. */
import type { ScriptDefinition } from '../core/ScriptDefinition.js';
import { compileNativeDialogue } from './NativeDialogueEmitter.js';
import { lowerScriptDefinition } from './ScriptDefinitionLowering.js';

export class LuaEmitter {
  /** Emit a complete native script without mutating its authoring graph. */
  static emit(script: ScriptDefinition): string {
    return LuaEmitter.emitWithSourceMap(script).lua;
  }

  /** Compile Lua with generated node/property statement spans, without I/O. */
  static emitWithSourceMap(script: ScriptDefinition) {
    return compileNativeDialogue(lowerScriptDefinition(script));
  }

  /** Alias for emit(). */
  static toLua(script: ScriptDefinition): string {
    return LuaEmitter.emit(script);
  }
}
