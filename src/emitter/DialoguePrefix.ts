/** @fileoverview Prefix chunk ownership, kept separate from executable IR and node maps. */
import type { NativeDeclarationFragment } from '../core/NativeDialogueProgram.js';
import { dialogueDeclarationOrigin } from '../core/DialogueAuthoringContext.js';

/** Composition-time offsets; never search generated Lua for authored declarations. */
export class DialoguePrefix {
  readonly prefix: string[];
  readonly declarationFragments: NativeDeclarationFragment[] = [];
  constructor(chunks: readonly string[] = []) { this.prefix = [...chunks]; }
  append(chunks: readonly string[], properties: readonly string[] = [], blockId?: string): void {
    const startChunk = this.prefix.length;
    this.prefix.push(...chunks);
    if (chunks.length) for (const property of properties) this.declarationFragments.push({
      property, startChunk, endChunk: this.prefix.length, ...(blockId === undefined ? {} : { blockId }),
    });
  }
  compose(chunks: readonly string[], fragments: readonly NativeDeclarationFragment[],
    origins?: ReadonlyMap<string, string>): void {
    const offset = this.prefix.length;
    this.prefix.push(...chunks);
    for (const fragment of fragments) {
      const blockId = dialogueDeclarationOrigin(fragment.property, origins) ?? fragment.blockId;
      this.declarationFragments.push({ ...fragment, startChunk: fragment.startChunk + offset,
        endChunk: fragment.endChunk + offset, ...(blockId === undefined ? {} : { blockId }) });
    }
  }
}
