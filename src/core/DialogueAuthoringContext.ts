/** @fileoverview Stable editor identities and provenance kept separate from executable business semantics. */
import { dialogueFromGenerator, type DialogueGeneratorInput } from './DialogueAdapters.js';
import type { DialogueDiagnostic, DialogueIR } from './DialogueIR.js';
import type { PersistenceScope } from '../db/PersistenceScope.js';

export interface DialogueNodeOrigin {
  readonly blockId: string;
  readonly aliases?: readonly string[];
  readonly choices?: readonly (string | undefined)[];
}
/** Caller-owned, optional provenance; never serialized as executable IR fields. */
export interface DialogueCompilationContext {
  readonly origins?: ReadonlyMap<string, DialogueNodeOrigin>;
  readonly declarationOrigins?: ReadonlyMap<string, string>;
}

/**
 * Adapt visual semantics with stable block-owned identities, not Lua counters.
 * Synthetic nodes from the same block have local ordinal identities; insertion
 * of a different block cannot renumber them. Inputs without authoring provenance
 * retain explicitly supplied IDs. This is not the durable L08 project schema.
 * @param state Read-only generated editor graph.
 * @param name Authored script name.
 * @param scope Explicit HSQLDB project/module identity when storage is used.
 * @returns Complete semantic IR and its separate source ownership, or errors.
 * @example const result = dialogueFromVisualAuthoring(state, 'kiosk', scope);
 */
export function dialogueFromVisualAuthoring(state: DialogueGeneratorInput, name: string, scope?: PersistenceScope): {
  ir: DialogueIR | null; context: DialogueCompilationContext; diagnostics: DialogueDiagnostic[];
} {
  const adapted = dialogueFromGenerator(state, name, scope);
  if (!adapted.ir) return { ...adapted, context: {} };
  const counts = new Map<string, number>(), ids = new Map<string, string>();
  const origins = new Map<string, DialogueNodeOrigin>();
  for (const node of state.nodes) {
    if (node.blockId) {
      const ordinal = counts.get(node.blockId) ?? 0; counts.set(node.blockId, ordinal + 1);
      const id = 'block:' + node.blockId + '/' + ordinal; ids.set(node.varName, id);
      origins.set(id, { blockId: node.blockId, ...(node.blockIdAliases ? { aliases: [...node.blockIdAliases] } : {}),
        choices: node.choices.map(choice => choice.blockId) });
    } else ids.set(node.varName, 'authored:' + node.varName);
  }
  const ir: DialogueIR = { ...adapted.ir, root: ids.get(adapted.ir.root)!, nodes: adapted.ir.nodes.map(node => ({ ...node,
    id: ids.get(node.id)!, choices: node.choices.map(choice => ({ ...choice, target: ids.get(choice.target)! })),
    ...(node.reactions ? { reactions: node.reactions.map(route => ({ ...route, target: ids.get(route.target)! })) } : {}),
    ...(node.display ? { display: { ...node.display, target: ids.get(node.display.target)! } } : {}),
  })).sort((a, b) => a.id < b.id ? -1 : 1) };
  return { ir, context: { origins }, diagnostics: [] };
}

/** Attach exact choice ownership where available; never change business IDs. */
export function dialogueDiagnosticOrigin(diagnostic: DialogueDiagnostic, context: DialogueCompilationContext): DialogueDiagnostic {
  if (diagnostic.nodeId === null) {
    const blockId = dialogueDeclarationOrigin(diagnostic.property, context.declarationOrigins);
    return blockId === undefined ? diagnostic : { ...diagnostic, blockId };
  }
  const origin = context.origins?.get(diagnostic.nodeId);
  if (!origin) return diagnostic;
  const choice = /^choices\.(\d+)\./.exec(diagnostic.property);
  return { ...diagnostic, blockId: choice ? origin.choices?.[Number(choice[1])] ?? origin.blockId : origin.blockId };
}

/** Nearest explicit document owner; never assign it to a business node. */
export function dialogueDeclarationOrigin(property: string, origins?: ReadonlyMap<string, string>): string | undefined {
  let path = property;
  while (path) {
    const owner = origins?.get(path);
    if (owner !== undefined) return owner;
    const end = path.lastIndexOf('.');
    path = end < 0 ? '' : path.slice(0, end);
  }
  return undefined;
}
