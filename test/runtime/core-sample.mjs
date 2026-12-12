/** @fileoverview One fresh Node process for one cold pair and optional same-process warm samples. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { performanceCorpus, performanceCorpusIdentity } from '../performance/corpus.mjs';
import { serializedBlockCount } from '../performance/reference.mjs';
import { compileDialogue } from '../../src/core/DialogueIR.ts';
import { parseLuaToBlocklyState } from '../../ui/src/parser/lua-to-blocks.js';

const [size, topology, repetitions] = process.argv.slice(2);
const graph = performanceCorpus(Number(size), topology);
const identity = performanceCorpusIdentity(graph);
const hash = text => createHash('sha256').update(text).digest('hex');
const compileMs = [], importMs = [];
let lua, signature;
for (let i = 0; i < Number(repetitions); i++) {
  const snapshot = structuredClone(graph);
  const started = performance.now();
  const result = compileDialogue(snapshot);
  const sample = { luaSha256: hash(result.lua), sourceMapSha256: hash(JSON.stringify(result.sourceMap)) };
  compileMs.push(performance.now() - started);
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(new Set(result.sourceMap.map(span => span.nodeId)), new Set(graph.nodes.map(row => row.id)));
  signature ??= sample;
  lua ??= result.lua;
  assert.deepEqual(sample, signature);
}
for (let i = 0; i < Number(repetitions); i++) {
  const source = structuredClone(lua);
  const started = performance.now();
  const state = parseLuaToBlocklyState(source);
  const count = serializedBlockCount(state);
  importMs.push(performance.now() - started);
  assert.deepEqual(state.npcImport.issues, []);
  assert.equal(state.blocks.blocks.length, identity.nodes);
  assert.equal(count, identity.nodes + identity.choices + 1 + identity.reactions * 1.5);
}
console.log(JSON.stringify({ identity, signature, compileMs, importMs, peakRssMiB: process.resourceUsage().maxRSS / 1024 }));
