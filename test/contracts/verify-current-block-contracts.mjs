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
    ['npc_call_tutorial', 'npc_delayed_followup', 'npc_wait_until'], 'active unsupported capabilities must remain blocked');
  return { entries: contracts.length, status: 'INDEX_VALID', runtimePass: false };
}
