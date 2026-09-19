/** Generate or check the complete, mechanically-derived Bash coverage map. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { contractRoot, isCli, scenarioStatuses, structuralInventory } from './measure-bash-coverage.mjs';

export function generateBashCoverageMap({ option, root = contractRoot(), readFile = readFileSync, writeFile = writeFileSync, hash = createHash, log = console.log } = {}) {
  if (option !== '--write' && option !== '--check') throw new Error('usage: generate-bash-coverage-map.mjs --check|--write');
  const runnerPath = resolve(root, 'test/contracts/run-engine-contract-fixtures.sh'), mapPath = resolve(root, 'test/contracts/bash-coverage-map.json');
  const runner = readFile(runnerPath), inventory = structuralInventory(runner.toString('utf8'));
  const generated = {
    format: 3,
    source: 'test/contracts/run-engine-contract-fixtures.sh',
    sourceSha256: hash('sha256').update(runner).digest('hex'),
    commandLines: inventory.commandLines,
    continuations: inventory.continuations,
    branches: inventory.branches,
    scenarios: Object.keys(scenarioStatuses)
  };
  if (option === '--write') writeFile(mapPath, JSON.stringify(generated, null, 2) + '\n');
  else {
    const map = JSON.parse(readFile(mapPath, 'utf8'));
    if (JSON.stringify(map) !== JSON.stringify(generated)) throw new Error('Bash coverage map is not canonical; run generate-bash-coverage-map.mjs --write');
  }
  log('BASH_COVERAGE_MAP_GENERATED ' + generated.sourceSha256);
  return generated;
}
if (isCli(import.meta.url, process.argv[1])) generateBashCoverageMap({ option: process.argv[2] });
