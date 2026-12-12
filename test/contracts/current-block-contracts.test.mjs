import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { currentBlockContracts, currentContractVersion } from '../../runtime/compatibility/current-block-contracts.mjs';
import { verifyCurrentBlockContracts } from './verify-current-block-contracts.mjs';
import matrix from '../../runtime/compatibility/capability-matrix.json' with { type: 'json' };

assert.equal(currentContractVersion, matrix.correctiveSupplement.version);
assert.equal(matrix.correctiveSupplement.registry, 'runtime/compatibility/current-block-contracts.mjs');
assert.match(matrix.correctiveSupplement.precedence, /NOT a blanket native PASS/);
assert.equal(Object.isFrozen(currentBlockContracts), true);
assert.equal(currentBlockContracts.every(Object.isFrozen), true);
assert.equal(currentBlockContracts.every(c => Object.isFrozen(c.evidence)), true);
assert.deepEqual(verifyCurrentBlockContracts(), { entries: 105, status: 'INDEX_VALID', runtimePass: false });
assert.deepEqual(verifyCurrentBlockContracts({ contracts: [...currentBlockContracts].reverse(),
  baseline: currentBlockContracts, readFile: readFileSync, root: fileURLToPath(new URL('../..', import.meta.url)) }),
{ entries: 105, status: 'INDEX_VALID', runtimePass: false });

assert.throws(() => verifyCurrentBlockContracts({ contracts: [] }), /exactly once/);
assert.throws(() => verifyCurrentBlockContracts({ contracts: [...currentBlockContracts, currentBlockContracts[0]] }), /exactly once/);
const corrupt = delta => verifyCurrentBlockContracts({ contracts: currentBlockContracts.with(0, { ...currentBlockContracts[0], ...delta }) });
assert.throws(() => corrupt({ id: 'npc_unknown' }), /exactly once/);
assert.throws(() => corrupt({ version: 'stale' }));
assert.throws(() => corrupt({ exportPolicy: 'PASS' }));
for (const field of ['layer', 'behavior', 'limits']) {
  assert.throws(() => corrupt({ [field]: undefined }));
  assert.throws(() => corrupt({ [field]: '' }));
}
assert.throws(() => corrupt({ evidence: 'not an array' }));
assert.throws(() => corrupt({ evidence: [] }));
assert.throws(() => verifyCurrentBlockContracts({ readFile: () => '' }));
assert.throws(() => verifyCurrentBlockContracts({ contracts: currentBlockContracts.map(c => ({ ...c, exportPolicy: 'guarded' })) }), /must remain blocked/);
assert.throws(() => verifyCurrentBlockContracts({ contracts: currentBlockContracts.map(c => ({ ...c, exportPolicy: 'blocked' })) }), /must remain blocked/);
const corruptWait = delta => verifyCurrentBlockContracts({ contracts: currentBlockContracts.map(c => c.id === 'npc_wait_until' ? { ...c, ...delta } : c) });
assert.throws(() => corruptWait({ layer: 'live-qualified' }));
assert.throws(() => corruptWait({ behavior: 'All waits enabled' }));
assert.throws(() => corruptWait({ limits: 'Complete live lifecycle qualification' }));
assert.throws(() => corruptWait({ evidence: ['test/dialogue-wait-integration.test.ts'] }), /missing compiler-backed/);
const withoutWait = currentBlockContracts.filter(c => c.id !== 'npc_wait_until');
assert.throws(() => verifyCurrentBlockContracts({ contracts: withoutWait, baseline: withoutWait }), /wait profile boundary/);

const contracts = new Map(currentBlockContracts.map(c => [c.id, c]));
assert.match(contracts.get('npc_hire').behavior, /nonzero hire prices are rejected/);
assert.match(contracts.get('npc_spawn_crew').limits, /not crash-safe exactly-once/);
assert.match(contracts.get('npc_cooldown_clear').behavior, /not NPC getOwnName/);
assert.match(contracts.get('npc_get_cooldown_remaining').behavior, /Values read on entry/);
assert.match(contracts.get('npc_sqlite_get').behavior, /HSQLDB only/);
assert.match(contracts.get('npc_auto_sequence').limits, /not a scheduler/);
assert.equal(contracts.get('npc_auto_sequence').exportPolicy, 'guarded');
assert.equal(contracts.get('npc_wait_until').exportPolicy, 'guarded');
assert.match(contracts.get('npc_wait_until').behavior, /legacy drafts still throw UNQUALIFIED_POLLING/);
assert.match(contracts.get('npc_wait_until').limits, /Full live lifecycle and movement qualification remain open/);
assert.match(contracts.get('npc_paid_activate').limits, /No distributed atomicity/);
assert.match(contracts.get('npc_give_type').limits, /stub some game effects/);
assert.match(contracts.get('npc_stock_sell').limits, /sequential/);
assert.match(contracts.get('npc_custom_hook').limits, /not certified, sandboxed or made durable/);
assert.match(contracts.get('npc_lua_var').limits, /not per-dialog/);
assert.match(contracts.get('npc_var_ref').limits, /references to module declarations retain their module scope/);
assert.match(contracts.get('npc_check_inventory').limits, /Does not inherit mutation/);
assert.ok(contracts.get('npc_paid_activate').evidence.includes('test/runtime/examples-native.qualification.mjs'));
console.log('CURRENT_BLOCK_CONTRACT_INDEX_VALID_NOT_RUNTIME_PASS');
