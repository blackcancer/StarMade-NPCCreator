/** @fileoverview Pure reference harness shared by cold/warm compiler and strict-import measurements. */
import { createHash } from 'node:crypto';
import { measureOperation } from './measure.mjs';
import { performanceCorpusIdentity } from './corpus.mjs';

const sha256 = text => createHash('sha256').update(text).digest('hex');

/** Count serialized Blockly blocks without recursion, mutation or materialization. */
export function serializedBlockCount(state) {
  let count = 0;
  const pending = [...state.blocks.blocks];
  while (pending.length) {
    const block = pending.pop(); count++;
    for (const input of Object.values(block.inputs ?? {})) pending.push(input.block);
    if (block.next) pending.push(block.next.block);
  }
  return count;
}

const compact = measurement => ({ cold: measurement.cold,
  warmups: measurement.warmups,
  warm: measurement.warm.map(sample => ({ accepted: sample.accepted, elapsedMs: sample.elapsedMs })),
  successLatency: measurement.successLatency, rejectionLatency: measurement.rejectionLatency, allAccepted: measurement.allAccepted });

/**
 * Measure actual compilation and independently audited import without retaining
 * dozens of large Lua/maps. A missing Lua artifact blocks import, not skips it.
 * Ports permit independent rejecting/determinism tests without fake wall clocks.
 * @param {object} graph Closed data-only workload.
 * @param {{compile:Function,importLua:Function}} ports Actual compiler/importer.
 * @param {object} options Measurement sample/warmup/clock options.
 * @returns {object} Content identity, distinct phases and explicit limitations.
 */
export function measureCoreReference(graph, ports, options = {}) {
  let originalLua;
  const compilation = measureOperation(graph, snapshot => {
    const result = ports.compile(snapshot);
    const signature = { exported: result.lua !== null, diagnostics: result.diagnostics.map(issue => issue.code),
      luaSha256: result.lua === null ? null : sha256(result.lua), luaCharacters: result.lua?.length ?? 0,
      sourceMapSha256: sha256(JSON.stringify(result.sourceMap)) };
    if (originalLua === undefined) originalLua = result.lua;
    return signature;
  }, result => result.exported, options);
  for (const sample of [...compilation.warmups, ...compilation.warm]) {
    if (JSON.stringify(sample.result) !== JSON.stringify(compilation.cold.result)) throw new Error('NON_DETERMINISTIC_COMPILATION');
  }
  const identity = performanceCorpusIdentity(graph);
  if (originalLua === null) return { identity, compile: compact(compilation),
    import: { status: 'BLOCKED_NO_NATIVE_OUTPUT', successLatency: null }, allAccepted: false };
  const importing = measureOperation(originalLua, source => {
    try {
      const state = ports.importLua(source);
      return { issues: state.npcImport.issues.map(issue => issue.code), blocks: serializedBlockCount(state), thrown: false };
    } catch (error) {
      return { issues: ['IMPORT_REJECTED'], blocks: 0, thrown: true, message: String(error.message) };
    }
  }, result => result.issues.length === 0, options);
  return { identity, compile: compact(compilation), import: { status: importing.allAccepted ? 'ACCEPTED' : 'REJECTED', ...compact(importing) },
    allAccepted: compilation.allAccepted && importing.allAccepted };
}
