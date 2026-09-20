/**
 * @fileoverview Shared pre-export dialogue graph invariants.
 *
 * Validates the graph represented by either authoring adapter. Choice back-links
 * are player-driven; reaction-only cycles are unqualified automatic execution.
 * This does not infer a hook's possible return values from arbitrary Lua source.
 */
import { validateLuaIdentifier } from './HookContract.js';

export interface GraphNodeShape {
  id: string;
  text: string;
  duration: number;
  marking?: string | null;
  disabled?: boolean;
  hook?: string | null;
  hookDisabled?: boolean;
  reactions: readonly { code: number; target: string }[];
  choices: readonly { label: string; target: string; disabled?: boolean }[];
}

const compilerLocals = new Set(['dialogObject', 'bindings', 'dSys', 'factory', 'TextEntry', 'HookLua']);

/** Measured by the installed LuaJ local-variable boundary fixture. */
export const QUALIFIED_LUA_LOCAL_LIMIT = 200;

/**
 * Reject a create() declaration above the qualified LuaJ local-variable limit.
 * Counts include formal parameters, compiler setup and every active descriptor.
 * This is not a qualification of register, constant, bytecode or custom-body limits.
 * @param locals Exact simultaneously scoped local count computed by the adapter.
 * @throws Error when scalable lowering is required before native export.
 */
export function validateCreateLocalCount(locals: number): void {
  if (locals > QUALIFIED_LUA_LOCAL_LIMIT) throw new Error(`NATIVE_CREATE_LOCAL_LIMIT: ${locals} locals exceed the qualified limit ${QUALIFIED_LUA_LOCAL_LIMIT}`);
}

/**
 * Validate identifiers, numeric bounds, references and automatic graph cycles.
 * @param nodes Complete node declarations, including disabled editor drafts.
 * @param rootId Declared, enabled native entry point.
 * @returns A fresh node index for emission after all invariants pass.
 * @throws Error for invalid graphs; no Lua or adapter state is mutated.
 * @example validateDialogGraph([{ id: 'root', text: '', duration: 0, reactions: [], choices: [] }], 'root');
 */
export function validateDialogGraph(nodes: readonly GraphNodeShape[], rootId: string): ReadonlyMap<string, GraphNodeShape> {
  const byId = new Map<string, GraphNodeShape>();
  const markings = new Set<string>();
  for (const node of nodes) {
    validateLuaIdentifier(node.id);
    if (compilerLocals.has(node.id) || /^(?:hook_instance_\d+$|__npc_(?:live_instance_|context_instance_|values$|text_))/.test(node.id)) throw new Error('Dialog identifier is reserved by the compiler: ' + node.id);
    if (byId.has(node.id)) throw new Error('Duplicate dialog node: ' + node.id);
    if (typeof node.text !== 'string') throw new Error('Dialog text must be a string: ' + node.id);
    if (!Number.isSafeInteger(node.duration) || node.duration < 0) throw new Error('Invalid dialog duration: ' + node.id);
    if (node.marking !== undefined && node.marking !== null) {
      if (typeof node.marking !== 'string') throw new Error('Dialog marking must be a string: ' + node.id);
      if (node.marking !== '') {
        if (markings.has(node.marking)) throw new Error('Duplicate dialog marking: ' + node.marking);
        markings.add(node.marking);
      }
    }
    byId.set(node.id, node);
  }
  const root = byId.get(rootId);
  if (!root) throw new Error('Unknown dialog root: ' + rootId);
  if (root.disabled) throw new Error('Disabled dialog root: ' + rootId);

  const incoming = new Map(nodes.map(node => [node.id, 0]));
  for (const node of nodes) {
    if (node.reactions.length && !node.hook) throw new Error('Reactions require an attached hook: ' + node.id);
    if (!node.disabled && node.hookDisabled) throw new Error('Disabled hook on active node: ' + node.id);
    if (!node.disabled && node.hook && node.reactions.length === 0) throw new Error('HOOK_WITHOUT_REACTIONS: ' + node.id);
    const results = new Set<number>();
    for (const reaction of node.reactions) {
      if (!Number.isInteger(reaction.code) || reaction.code < -2147483648 || reaction.code > 2147483647) throw new Error('Invalid reaction result: ' + node.id);
      if (results.has(reaction.code)) throw new Error('Duplicate reaction result: ' + node.id + '/' + reaction.code);
      results.add(reaction.code);
      const target = byId.get(reaction.target);
      if (!target) throw new Error('Unknown reaction target: ' + reaction.target);
      if (!node.disabled) {
        if (target.disabled) throw new Error('Disabled reaction target: ' + reaction.target);
        incoming.set(target.id, incoming.get(target.id)! + 1);
      }
    }
    for (const choice of node.choices) {
      if (!byId.has(choice.target)) throw new Error('Unknown choice target: ' + choice.target);
      if (typeof choice.label !== 'string') throw new Error('Choice label must be a string: ' + node.id);
    }
  }

  // Kahn's algorithm checks every declared component, with O(V + E) work and no
  // recursive JS calls. Parallel result edges are counted independently.
  const ready = nodes.filter(node => incoming.get(node.id) === 0);
  for (let cursor = 0; cursor < ready.length; cursor++) {
    const node = ready[cursor];
    if (node.disabled) continue;
    for (const reaction of node.reactions) {
      const remaining = incoming.get(reaction.target)! - 1;
      incoming.set(reaction.target, remaining);
      if (remaining === 0) ready.push(byId.get(reaction.target)!);
    }
  }
  if (ready.length !== nodes.length) throw new Error('UNQUALIFIED_REACTION_CYCLE: automatic hook cycles require a qualified scheduler');
  return byId;
}
