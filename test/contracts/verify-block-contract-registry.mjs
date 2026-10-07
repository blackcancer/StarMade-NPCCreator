/** Mechanical completeness check for the L01 downstream registry. */
import { blockContracts, requiredContractFields } from '../../runtime/compatibility/block-contract-registry.mjs';
import { verifySourceLedger } from '../../runtime/compatibility/source-ledger.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isCli } from './measure-bash-coverage.mjs';
import { verifyCurrentBlockContracts } from './verify-current-block-contracts.mjs';

export function verifyBlockContractRegistry({ contracts = blockContracts, fields = requiredContractFields, verifyLedger = verifySourceLedger, root = fileURLToPath(new URL('../..', import.meta.url)), readFile = readFileSync, readDirectory = readdirSync, log = console.log } = {}) {
  if (!Array.isArray(contracts)) throw new Error('expected an array of block contracts');
  const ids = contracts.map((contract) => contract?.id);
  if (ids.length !== 101 || new Set(ids).size !== 101) throw new Error('expected 101 unique block contracts, found ' + ids.length + '/' + new Set(ids).size);
  for (const contract of contracts) {
    if (!contract) throw new Error('invalid block contract');
    for (const field of fields) if (!Object.hasOwn(contract, field) || contract[field] === undefined || contract[field] === null || contract[field] === '') throw new Error(contract.id + ' lacks ' + field);
    if (contract.exportBlocked !== true || contract.runtimeStatus !== 'NOT_RUN' || contract.sourceStatus !== 'SOURCE_ONLY') throw new Error(contract.id + ' has an unsafe L01 export status');
  }
  const blocksDirectory = resolve(root, 'ui/src/blocks');
  const sourceEntries = readDirectory(blocksDirectory).filter((name) => name.endsWith('.js')).flatMap((name) => [...readFile(resolve(blocksDirectory, name), 'utf8').matchAll(/Blockly\.Blocks\['(npc_[a-z0-9_]+)'\]\s*=/g)].map((match) => [match[1], `ui/src/blocks/${name}`]));
  const sourceById = new Map(sourceEntries);
  const sourceIds = new Set(sourceById.keys());
  if (sourceEntries.length !== sourceIds.size) throw new Error('duplicate Blockly definitions');
  const differences = [...new Set([...ids, ...sourceIds])].filter((id) => !sourceIds.has(id) || !ids.includes(id));
  if (differences.length) throw new Error('registry/Blockly ID mismatch: ' + differences.join(', '));
  for (const contract of contracts) if (contract.definitionSource !== sourceById.get(contract.id)) throw new Error(`wrong Blockly source for ${contract.id}`);
  const ledger = verifyLedger({ rootPath: root, readFile });
  if (ledger?.entries !== 101 || ledger.status !== 'PASS') throw new Error('source ledger did not pass');
  verifyCurrentBlockContracts();
  log('BLOCK_CONTRACTS_101X1 ' + ids.length + '/' + ids.length);
  log('BLOCK_CONTRACT_REGISTRY_BIDIRECTIONAL PASS');
  log('SOURCE_LEDGER ' + JSON.stringify(ledger));
  return { ids, sourceIds };
}
if (isCli(import.meta.url, process.argv[1])) verifyBlockContractRegistry();
