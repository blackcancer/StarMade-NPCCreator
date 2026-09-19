/** @fileoverview Development-only integrity gate for the complete L01 Java source evidence. */
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { isCli } from './measure-bash-coverage.mjs';

const repository = 'https://github.com/blackcancer/StarMade-Open';
const revision = 'decf3a1990f29b9505041f122188bf19489bcf7e';
const packagePath = 'src/main/java/org/schema/game/common/data/player/dialog/';
// These identities and locations are the reviewed L01 source contract. Updating
// evidence must not silently remove an anchor or redirect it to another symbol.
const contracts = {
  "J1": [
    "DialogStateMachineFactoryEntry",
    [
      [
        "class",
        "DialogStateMachineFactoryEntry",
        18,
        "1c515e9a8eb921e6e7ce1937be7738f94c5718f5497ad27d0ce2cd2e7742b1d9"
      ]
    ]
  ],
  "J2": [
    "DialogTextEntryHookLua",
    [
      [
        "class",
        "DialogTextEntryHookLua",
        7,
        "44b06303418456d7e5b6e5bc473f84d562325edbb925d3aac0c89e11b46e13e3"
      ]
    ]
  ],
  "J3": [
    "AICreatureDialogAI",
    [
      [
        "method",
        "updateAIServer",
        50,
        "e13dd4ea1c30fadfd8a3ffa6c5145cc0631b26a22e6bb5fa1a4ae9d1d2bd0ba9"
      ],
      [
        "call",
        "DelayedFollowUpHook.execute",
        56,
        "1c0a49a59507246a073c2732b7f573f9bcadac554862ed927112f1acaa0f0598"
      ],
      [
        "call",
        "delayedFollowUpHooks.remove",
        57,
        "c9ce037b2a7cc12d83a5de2a2d6eb32402a2c977aadc09153a9b1dbdb075b361"
      ],
      [
        "method",
        "format",
        253,
        "a474bd70ff5477d4ded32cbe85300a0b212a93ee631932b0d01dfe8a8d73d35e"
      ],
      [
        "method",
        "addDelayedConditionFollowUpHook",
        484,
        "e92d739927bb5529a4e05badcd397c3de727e424a78eadc4c5f917ea48893c80"
      ]
    ]
  ],
  "J4": [
    "DialogSystem",
    [
      [
        "method",
        "load",
        42,
        "bd9812475db7d5e81addfcb4cc1376d2eb23ddd755407b2e0c117e36442eff74"
      ],
      [
        "call",
        "CoerceLuaToJava.coerce",
        63,
        "5b2548fd48ebe15f2b4a573869dcbba6f7dac7e2d7bfd1f2b12c8a1726b6d8e2"
      ]
    ]
  ],
  "J5": [
    "DialogTextEntryHook",
    [
      [
        "method",
        "handleAsCondition",
        52,
        "8faf26b7aaaf205693fe3d98f77c7c6f60315ee3eb8f2486bfa0abf9089edcb1"
      ],
      [
        "method",
        "handle",
        61,
        "48b13c807e436a91fc04f0a04f1afa4db116633bbfcda1f453212eb9e722ec73"
      ],
      [
        "call",
        "checkint",
        76,
        "7acbc6094b9ccd81b96253847ae7e2a033e2ed2587747c796f254fee88aa8a3b"
      ],
      [
        "call",
        "stateTransition",
        80,
        "e06d3ea17cbe7b5f9fdf6210b06ca592b388ac49fe31d5926999f6bdebe72f4b"
      ],
      [
        "call",
        "System.exit",
        84,
        "e2885679f14579ee02c03b9e3853a86415140dd9cb839e9aa0dba1523db47910"
      ]
    ]
  ],
  "J6": [
    "DelayedFollowUpHook",
    [
      [
        "method",
        "isSatisfied",
        29,
        "cbdd33fecdc25976bd77f777397e07994dbdb3b3ee0944fb304325750a5f5f81"
      ],
      [
        "method",
        "execute",
        33,
        "48aacb6d77ec4e5b43d05e248c2af20bf0c5dd93265996b9d456259e86008257"
      ]
    ]
  ]
};
const exactKeys = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());

/**
 * Verify all six anchors against their reviewed identities and pinned Git bytes.
 * Only a clean checkout with exact source locations can produce the PASS record;
 * this result never qualifies the installed game or a runtime capability.
 * @param {object} [options] Read-only checkout locations and injectable I/O for regression tests.
 * @param {string} [options.root] NPCCreator development checkout.
 * @param {string} [options.sourceRoot] Authorized reference checkout, never a runtime dependency.
 * @param {typeof readFileSync} [options.readFile] Source/ledger reader.
 * @param {typeof realpathSync} [options.realpath] Physical path resolver.
 * @param {typeof spawnSync} [options.spawn] Bounded Git subprocess launcher.
 * @param {typeof createHash} [options.hash] SHA-256 implementation.
 * @param {typeof console.log} [options.log] Completion record sink.
 * @returns {string} The exact completion value `6/6 PASS`.
 * @throws {Error} If provenance, completeness, checkout integrity or any anchor differs.
 * @example verifyJavaSourceLedger({ root: process.cwd(), sourceRoot: '/srv/dev/StarMade-Open' });
 */
export function verifyJavaSourceLedger({ root = resolve(new URL('../..', import.meta.url).pathname), sourceRoot = resolve(process.env.L01_SOURCE_REFERENCE ?? '/srv/dev/StarMade-Open'), readFile = readFileSync, realpath = realpathSync, spawn = spawnSync, hash = createHash, log = console.log } = {}) {
  const ledger = JSON.parse(readFile(resolve(root, 'runtime/compatibility/java-source-ledger.json'), 'utf8'));
  if (!exactKeys(ledger, ['schemaVersion', 'repository', 'revision', 'role', 'anchors']) || ledger.schemaVersion !== 3) throw new Error('invalid Java source ledger schema');
  if (ledger.repository !== repository) throw new Error('unexpected Java source repository');
  if (ledger.revision !== revision) throw new Error('Java source ledger does not identify the pinned revision');
  if (typeof ledger.role !== 'string' || !ledger.role.trim()) throw new Error('invalid Java source evidence role');
  if (!exactKeys(ledger.anchors, Object.keys(contracts))) throw new Error('expected exactly the six Java anchors J1 through J6');
  const physicalRoot = realpath(sourceRoot);
  const git = (args, encoding) => spawn('git', ['--no-replace-objects', '-C', physicalRoot, ...args], { encoding, timeout: 30_000, maxBuffer: 16 * 1024 * 1024 });
  const current = git(['rev-parse', 'HEAD'], 'utf8');
  if (current.error || current.status !== 0 || typeof current.stdout !== 'string' || current.stdout.trim() !== revision) throw new Error('Java source revision does not match ledger');
  const state = git(['status', '--porcelain=v1', '--untracked-files=all'], 'utf8');
  if (state.error || state.status !== 0 || typeof state.stdout !== 'string' || state.stdout.trim() !== '') throw new Error('Java source checkout is dirty');
  for (const [id, [className, entries]] of Object.entries(contracts)) {
    const anchor = ledger.anchors[id];
    if (!exactKeys(anchor, ['path', 'sha256', 'entries'])) throw new Error('invalid ' + id + ' anchor schema');
    if (anchor.path !== packagePath + className + '.java') throw new Error('unsafe or redirected ' + id + ' anchor path');
    if (typeof anchor.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(anchor.sha256)) throw new Error('invalid ' + id + ' anchor hash');
    if (!Array.isArray(anchor.entries) || anchor.entries.length !== entries.length) throw new Error('expected complete entries ' + id);
    for (const [index, entry] of anchor.entries.entries()) {
      if (!exactKeys(entry, ['kind', 'symbol', 'line', 'lineSha256'])) throw new Error('invalid entry ' + id);
      if (JSON.stringify([entry.kind, entry.symbol, entry.line, entry.lineSha256]) !== JSON.stringify(entries[index])) throw new Error('changed entry contract ' + id);
    }
    const path = resolve(physicalRoot, anchor.path);
    if (realpath(path) !== path) throw new Error('unsafe physical anchor path ' + id);
    const bytes = readFile(path);
    if (hash('sha256').update(bytes).digest('hex') !== anchor.sha256) throw new Error('hash mismatch ' + id);
    const blob = git(['show', revision + ':' + anchor.path], null);
    // The reference checkout declares text eol=crlf. Keep its exact raw checksum
    // above, but permit Git's LF/CRLF checkout conversion when comparing blobs.
    // Latin-1 preserves every byte, so no malformed UTF-8 can compare equal.
    if (blob.error || blob.status !== 0 || !Buffer.isBuffer(blob.stdout) || blob.stdout.toString('latin1').replaceAll('\r\n', '\n') !== bytes.toString('latin1').replaceAll('\r\n', '\n')) throw new Error('source differs from pinned blob ' + id);
    // Fingerprints retain source evidence without storing external Java text.
    // Normalize only CRLF: spaces and every other source byte remain significant.
    const lines = bytes.toString('utf8').replaceAll('\r\n', '\n').split('\n');
    for (const entry of anchor.entries) {
      const line = lines[entry.line - 1];
      if (typeof line !== 'string' || hash('sha256').update(line).digest('hex') !== entry.lineSha256) throw new Error('unmatched ' + id + ':' + entry.line);
    }
  }
  const result = Object.keys(ledger.anchors).length + '/6 PASS';
  log('JAVA_SOURCE_LEDGER ' + result);
  return result;
}
if (isCli(import.meta.url, process.argv[1])) verifyJavaSourceLedger();
