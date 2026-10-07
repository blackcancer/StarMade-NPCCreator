/** Validate the corrective index, not the outcome of the referenced runtime tests. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blockContracts } from '../../runtime/compatibility/block-contract-registry.mjs';
import { currentBlockContracts, currentContractVersion } from '../../runtime/compatibility/current-block-contracts.mjs';

export function verifyCurrentBlockContracts({ contracts = currentBlockContracts, baseline = blockContracts,
  readFile = readFileSync, root = fileURLToPath(new URL('../..', import.meta.url)) } = {}) {
  assert.deepEqual(contracts.map(c => c.id).sort(), baseline.map(c => c.id).sort(), 'current index must cover each baseline ID exactly once');
  for (const contract of contracts) {
    assert.equal(contract.version, currentContractVersion);
    assert.ok(['guarded', 'blocked'].includes(contract.exportPolicy));
    for (const field of ['layer', 'behavior', 'limits']) {
      assert.equal(typeof contract[field], 'string');
      assert.notEqual(contract[field], '');
    }
    assert.ok(Array.isArray(contract.evidence));
    assert.notEqual(contract.evidence.length, 0);
    for (const file of contract.evidence) assert.notEqual(readFile(resolve(root, file), 'utf8').length, 0);
  }
  assert.deepEqual(contracts.filter(c => c.exportPolicy === 'blocked').map(c => c.id).sort(),
    ['npc_call_tutorial', 'npc_delayed_followup'], 'active unsupported capabilities must remain blocked');
  // The bounded profile has complete installed-compiler evidence, not a blanket
  // promotion of the legacy wait or live lifecycle. Preserve those boundaries.
  const wait = contracts.find(contract => contract.id === 'npc_wait_until');
  assert.ok(wait, 'the wait profile boundary must be indexed');
  assert.equal(wait.exportPolicy, 'guarded');
  assert.equal(wait.layer, 'installed-fsm-not-live');
  assert.match(wait.behavior, /UNQUALIFIED_POLLING/);
  assert.match(wait.limits, /Full live lifecycle and movement qualification remain open/);
  for (const proof of ['src/emitter/NativeWaitEntry.ts', 'test/runtime/sequences-native.qualification.mjs', 'test/dialogue-wait-integration.test.ts'])
    assert.ok(wait.evidence.includes(proof), 'missing compiler-backed wait evidence: ' + proof);
  return { entries: contracts.length, status: 'INDEX_VALID', runtimePass: false };
}
