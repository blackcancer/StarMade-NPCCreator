/** Bounded lexical construction scopes, independent of semantic node identity. */
export const NATIVE_CONSTRUCTION_LOCAL_TARGET = 128;
export const NATIVE_CONSTRUCTION_HELPER_STATEMENTS = 32;

/** The same threshold is used for both authoring presentations and import. */
export function nativeConstructionIsScaled(nodes: number, hooks: number, messages: number, context: boolean, campaign: boolean): boolean {
  return nodes + hooks + messages + Number(context) + Number(campaign) + 6 > NATIVE_CONSTRUCTION_LOCAL_TARGET;
}

/** Stable identifier fields require no expression rewriting or global caches. */
export function nativeConstructionReference(kind: 'nodes' | 'hooks' | 'messages', identifier: string, scaled: boolean): string {
  return scaled ? `__npc_graph.${kind}.${identifier}` : identifier;
}
