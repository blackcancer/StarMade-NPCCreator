/** Canonical inventory check for the hash-bound Bash coverage map. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { contractRoot, isCli, loadCoverageMap } from './measure-bash-coverage.mjs';

export function checkBashCoverageMap({ root = contractRoot(), readFile = readFileSync, hash = createHash, log = console.log } = {}) {
  const { sourceHash } = loadCoverageMap({ root, readFile, hash });
  log('BASH_COVERAGE_MAP_CANONICAL ' + sourceHash);
  return sourceHash;
}
if (isCli(import.meta.url, process.argv[1])) checkBashCoverageMap();
