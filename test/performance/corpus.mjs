/** @fileoverview Fixed, data-only graph workloads shared by before/after qualification. */
import { createHash } from 'node:crypto';

export const PERFORMANCE_TIERS = Object.freeze([250, 1000, 5000]);
export const PERFORMANCE_TOPOLOGIES = Object.freeze(['balanced', 'chain', 'shared', 'conditions']);

/**
 * Build exactly the requested number of reachable business nodes, without Lua.
 * Shared workloads retain ancestor back-links; conditional workloads route both
 * boolean outcomes independently. Neither is substituted by an easier star.
 * @param {number} size Node count, also allowing small and boundary controls.
 * @param {string} topology Named closed workload family.
 * @returns {{version:number,name:string,root:string,nodes:object[]}} Detached IR input.
 */
export function performanceCorpus(size, topology) {
  if (!Number.isInteger(size) || size < 2 || size > 5000) throw new Error('INVALID_PERFORMANCE_SIZE');
  if (!PERFORMANCE_TOPOLOGIES.includes(topology)) throw new Error('INVALID_PERFORMANCE_TOPOLOGY');
  const id = index => 'n' + String(index).padStart(5, '0');
  const nodes = Array.from({ length: size }, (_, index) => {
    const children = topology === 'chain' ? [index + 1] : [index * 2 + 1, index * 2 + 2];
    const targets = children.filter(child => child < size);
    const node = { id: id(index), kind: 'text', text: 'PERF_NODE_' + index, duration: index % 7,
      choices: targets.map(target => ({ label: 'Go ' + target, target: id(target) })) };
    if (topology === 'shared' && targets.length === 0) node.choices.push({ label: 'Return', target: id(0) });
    if (topology === 'conditions' && index % 8 === 0 && targets.length === 2) {
      node.choices = [];
      node.condition = { kind: 'constant', value: index % 16 === 0 };
      node.reactions = targets.map((target, ordinal) => ({ code: ordinal === 0 ? 0 : -1, target: id(target) }));
    }
    return node;
  });
  return { version: 1, name: `performance-${topology}-${size}`, root: id(0), nodes };
}

/** Content identity excludes machine metadata, timestamps and measured results. */
export function performanceCorpusIdentity(input) {
  const source = JSON.stringify(input);
  return { sha256: createHash('sha256').update(source).digest('hex'), bytes: Buffer.byteLength(source),
    nodes: input.nodes.length, choices: input.nodes.reduce((sum, node) => sum + node.choices.length, 0),
    reactions: input.nodes.reduce((sum, node) => sum + (node.reactions?.length ?? 0), 0) };
}

/** A directly authored balanced workspace, not a projection of unavailable Lua. */
export function performanceWorkspace(size) {
  const ir = performanceCorpus(size, 'balanced');
  const blocks = new Map();
  for (let index = size - 1; index >= 0; index--) {
    const node = ir.nodes[index], block = { type: index === 0 ? 'npc_greeting' : 'npc_say_menu', id: node.id,
      fields: { TEXT: node.text, MS: node.duration } };
    if (index === 0) Object.assign(block.fields, { PROJECT_ID: 'performance', MODULE_ID: 'main' });
    let first, previous;
    for (const [ordinal, choice] of node.choices.entries()) {
      const button = { type: 'npc_choice', id: node.id + '_choice_' + ordinal, fields: { LABEL: choice.label },
        inputs: { ACTIONS: { block: blocks.get(choice.target) } } };
      if (previous) previous.next = { block: button };
      else first = button;
      previous = button;
    }
    if (first) block.inputs = { CHOICES: { block: first } };
    blocks.set(node.id, block);
  }
  return { blocks: { languageVersion: 0, blocks: [blocks.get(ir.root)] } };
}
