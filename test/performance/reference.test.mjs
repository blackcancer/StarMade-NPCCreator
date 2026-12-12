/** Reference-harness assertions explicitly reject false fast-PASS and changed semantics. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measureCoreReference, serializedBlockCount } from './reference.mjs';
import { performanceCorpus } from './corpus.mjs';

test('reference measurement audits genuine output, nested blocks and stable signatures', () => {
  const state = { blocks: { blocks: [{ inputs: { BODY: { block: {} } }, next: { block: {} } }] }, npcImport: { issues: [] } };
  assert.equal(serializedBlockCount(state), 3);
  assert.equal(serializedBlockCount({ blocks: { blocks: [] } }), 0);
  const graph = performanceCorpus(2, 'balanced'), before = structuredClone(graph);
  const compile = snapshot => { snapshot.nodes[0].text = 'changed detached'; return { lua: 'return 1', sourceMap: [], diagnostics: [] }; };
  const result = measureCoreReference(graph, { compile, importLua: () => state }, { samples: 2, warmups: 0 });
  assert.equal(result.allAccepted, true); assert.equal(result.compile.cold.result.luaCharacters, 8);
  assert.equal(result.import.status, 'ACCEPTED'); assert.equal(result.import.cold.result.blocks, 3);
  assert.equal(result.import.cold.result.thrown, false); assert.equal(result.compile.rejectionLatency, null);
  assert.deepEqual(graph, before);
});

test('reference measurement preserves absent/unsupported output and parser exceptions as non-PASS', () => {
  const graph = performanceCorpus(2, 'chain');
  const forbiddenImport = () => { throw new Error('MUST_NOT_IMPORT_ABSENT_OUTPUT'); };
  assert.throws(forbiddenImport, /MUST_NOT_IMPORT_ABSENT_OUTPUT/);
  const rejected = measureCoreReference(graph, { compile: () => ({ lua: null, sourceMap: [], diagnostics: [{ code: 'NATIVE_CREATE_LOCAL_LIMIT' }] }),
    importLua: forbiddenImport }, { samples: 2, warmups: 0 });
  assert.equal(rejected.allAccepted, false); assert.equal(rejected.compile.successLatency, null);
  assert.deepEqual(rejected.compile.cold.result.diagnostics, ['NATIVE_CREATE_LOCAL_LIMIT']);
  assert.equal(rejected.import.status, 'BLOCKED_NO_NATIVE_OUTPUT');
  const compile = () => ({ lua: 'return 1', sourceMap: [], diagnostics: [] });
  const issues = measureCoreReference(graph, { compile, importLua: () => ({ blocks: { blocks: [{}] }, npcImport: { issues: [{ code: 'UNREPRESENTED_HOOK_BODY' }] } }) });
  assert.equal(issues.allAccepted, false); assert.equal(issues.import.status, 'REJECTED'); assert.equal(issues.import.successLatency, null);
  assert.deepEqual(issues.import.cold.result.issues, ['UNREPRESENTED_HOOK_BODY']);
  const failed = measureCoreReference(graph, { compile, importLua() { throw new Error('DEPTH_LIMIT'); } }, { samples: 2, warmups: 0 });
  assert.equal(failed.allAccepted, false); assert.equal(failed.import.cold.result.thrown, true); assert.equal(failed.import.cold.result.message, 'DEPTH_LIMIT');
  let calls = 0;
  assert.throws(() => measureCoreReference(graph, { compile: () => ({ lua: 'return ' + ++calls, sourceMap: [], diagnostics: [] }) },
    { samples: 2, warmups: 0 }), /NON_DETERMINISTIC_COMPILATION/);
  assert.throws(() => measureCoreReference(graph, { compile() { throw new Error('COMPILER_FAILURE'); } }, { samples: 2 }), /COMPILER_FAILURE/);
});

test('a rejected or changed warmup invalidates the reference run', () => {
  const graph = performanceCorpus(2, 'balanced');
  let compileCalls = 0;
  const compile = () => ({ lua: 'return ' + (++compileCalls === 2 ? 2 : 1), sourceMap: [], diagnostics: [] });
  const state = { blocks: { blocks: [{}] }, npcImport: { issues: [] } };
  let importCalls = 0;
  const importLua = () => {
    if (++importCalls === 2) throw new Error('WARMUP_IMPORT_FAILURE');
    return state;
  };
  assert.throws(() => measureCoreReference(graph, { compile, importLua }, { samples: 2, warmups: 1 }),
    /NON_DETERMINISTIC_COMPILATION/);
  assert.equal(importCalls, 0);
  const result = measureCoreReference(graph, { compile, importLua }, { samples: 2, warmups: 1 });
  assert.equal(result.allAccepted, false);
  assert.equal(result.import.status, 'REJECTED');
  assert.deepEqual(result.import.warmups.map(sample => sample.result.message), ['WARMUP_IMPORT_FAILURE']);
  assert.equal(result.import.successLatency.samples, 2);
});
