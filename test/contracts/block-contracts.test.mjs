import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blockContracts, inferred, requiredContractFields } from '../../runtime/compatibility/block-contract-registry.mjs';
import { buildSourceLedger, fieldsAndSockets, verifySourceLedger } from '../../runtime/compatibility/source-ledger.mjs';
import { verifyBlockContractRegistry } from './verify-block-contract-registry.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const marker = "Blockly.Blocks['x']";
const source = `// Blockly.Blocks['x'] = { fake: true };
Blockly.Blocks['x'] = { init() {
  helper();
  const unrelated = 1 + 2;
  this.appendDummyInput()
    .appendField('A label')
    .appendField(new Blockly.FieldTextInput('a comma, a bracket )'), 'TEXT')
    .appendField(new Blockly.FieldNumber(5, 0, 10), 'COUNT')
    .appendField(new Blockly.FieldDropdown([['A', 'a'], ['B', 'b']]), 'CHOICE');
  this.appendValueInput('VALUE').setCheck(null);
  this.appendStatementInput('BODY');
  this.appendField('literal', \`BACKTICK\`);
} };
Blockly.Blocks['next'] = { init() { this.appendValueInput('OTHER'); } };`;
assert.deepEqual(fieldsAndSockets(source, marker), { fields: ['label', 'TEXT', 'COUNT', 'CHOICE', 'BACKTICK'], sockets: ['VALUE', 'BODY'] });
assert.deepEqual(fieldsAndSockets("Blockly.Blocks['x'] = {};", marker), { fields: [], sockets: [] });
assert.throws(() => fieldsAndSockets('const = ;', marker), /source syntax/);
assert.throws(() => fieldsAndSockets('// ' + marker + ' = {};', marker), /found 0/);
assert.throws(() => fieldsAndSockets("const text = \"Blockly.Blocks['x'] = {}\";", marker), /found 0/);
assert.throws(() => fieldsAndSockets("Blockly.Blocks['x'] = {}; Blockly.Blocks['x'] = {};", marker), /found 2/);
assert.throws(() => fieldsAndSockets("Blockly.Blocks['x'] = []", marker), /invalid Blockly definition/);
assert.throws(() => fieldsAndSockets("Blockly.Blocks['x'] = { init() { this.appendValueInput(); } };", marker), /non-literal/);
assert.throws(() => fieldsAndSockets("Blockly.Blocks['x'] = { init() { this.appendValueInput(name); } };", marker), /non-literal/);
assert.throws(() => fieldsAndSockets("Blockly.Blocks['x'] = { init() { this.appendField('label', name); } };", marker), /non-literal/);

const single = buildSourceLedger({ contracts: [{ id: 'x', definitionSource: 'blocks.js' }], rootPath: '/fixture', readFile: () => source });
assert.equal(single[0].line, 2);
assert.deepEqual(single[0].fields, ['label', 'TEXT', 'COUNT', 'CHOICE', 'BACKTICK']);
assert.equal(Object.isFrozen(single), true);
assert.equal(Object.isFrozen(single[0]), true);
assert.equal(Object.isFrozen(single[0].fields), true);
assert.equal(Object.isFrozen(single[0].sockets), true);
const unsafe = (definitionSource) => buildSourceLedger({ contracts: [{ id: 'x', definitionSource }], rootPath: '/fixture', readFile: () => source });
assert.throws(() => unsafe('/outside.js'), /unsafe Blockly source/);
assert.throws(() => unsafe('..'), /unsafe Blockly source/);
assert.throws(() => unsafe('../outside.js'), /unsafe Blockly source/);
assert.equal(unsafe('..safe.js')[0].line, 2);

const ledger = buildSourceLedger();
assert.equal(ledger.length, 105);
assert.deepEqual(verifySourceLedger(), { entries: 105, status: 'PASS' });
assert.deepEqual(verifySourceLedger({ ledger: [...ledger].reverse(), rootPath: root, readFile: readFileSync }), { entries: 105, status: 'PASS' });
assert.deepEqual(ledger.find(({ id }) => id === 'npc_greeting').fields, ['label', 'TEXT', 'label', 'MS', 'label', 'label', 'PROJECT_ID', 'label', 'MODULE_ID']);
assert.deepEqual(ledger.find(({ id }) => id === 'npc_greeting').sockets, ['CHOICES']);
assert.deepEqual(ledger.find(({ id }) => id === 'npc_cond_greeting').fields.slice(-4), ['label', 'PROJECT_ID', 'label', 'MODULE_ID']);
assert.throws(() => verifySourceLedger({ ledger: {} }), /one-to-one/);
assert.throws(() => verifySourceLedger({ ledger: [] }), /one-to-one/);
assert.throws(() => verifySourceLedger({ ledger: Array(99).fill(ledger[0]) }), /one-to-one/);
const corruptLedger = (delta) => verifySourceLedger({ ledger: ledger.with(0, { ...ledger[0], ...delta }) });
assert.throws(() => corruptLedger({ id: 'npc_invented' }), /invalid Blockly anchor/);
assert.throws(() => corruptLedger({ definitionSource: '../outside.js' }), /invalid Blockly anchor/);
assert.throws(() => corruptLedger({ definitionPattern: "Blockly.Blocks['wrong']" }), /invalid Blockly anchor/);
assert.throws(() => corruptLedger({ line: ledger[0].line + 1 }), /invalid Blockly anchor/);
assert.throws(() => corruptLedger({ line: 0.5 }), /invalid Blockly anchor/);
assert.throws(() => corruptLedger({ fields: ['FAKE'] }), /invalid Blockly anchor/);
assert.throws(() => corruptLedger({ sockets: ['FAKE'] }), /invalid Blockly anchor/);
assert.throws(() => corruptLedger({ extra: true }), /invalid Blockly anchor/);
assert.throws(() => verifySourceLedger({ ledger: ledger.with(0, null) }), /invalid Blockly anchor/);
assert.throws(() => verifySourceLedger({ ledger: ledger.with(0, undefined) }), /invalid Blockly anchor/);

assert.equal(blockContracts.length, 105);
assert.equal(Object.isFrozen(blockContracts), true);
assert.equal(blockContracts.every(Object.isFrozen), true);
assert.equal(Object.isFrozen(requiredContractFields), true);
assert.equal(blockContracts.every((contract) => requiredContractFields.every((field) => Object.hasOwn(contract, field))), true);
assert.equal(blockContracts.every((contract) => contract.exportBlocked === true), true);
const projections = new Map(blockContracts.map((contract) => [contract.id, contract.primitive]));
assert.equal(projections.get('npc_give_credits'), 'native:player.credits');
assert.equal(projections.get('npc_cond_flag'), 'native:player.flags');
assert.equal(projections.get('npc_cond_not'), 'native:dialog.condition.boolean');
assert.equal(projections.get('npc_auto_sequence'), 'native:delayed.lifecycle');
assert.equal(projections.get('npc_cond_sqlite_value'), 'helper:sqlite-provider');
assert.equal(projections.get('npc_memory_set'), 'helper:memory-provider');
assert.equal(projections.get('npc_quest_start'), 'helper:quest-provider');
assert.equal(projections.get('npc_rep_add'), 'helper:reputation-provider');
assert.equal(projections.get('npc_get_stock'), 'helper:stock-provider');
assert.equal(projections.get('npc_check_world'), 'helper:world-state-provider');
assert.equal(projections.get('npc_flag_set'), 'helper:flag-provider');
assert.equal(projections.get('npc_get_info'), 'native:none');
const contractsById = new Map(blockContracts.map((contract) => [contract.id, contract]));
for (const id of ['npc_cooldown_set', 'npc_cooldown_clear', 'npc_get_cooldown_remaining', 'npc_check_cooldown', 'npc_cond_cooldown']) {
  const contract = contractsById.get(id);
  assert.deepEqual([contract.primitive, contract.classification, contract.consumerLots], ['helper:cooldown-provider', 'unverifiedGeneratorManaged', ['L02', 'L03', 'L04']]);
  assert.equal(contract.javaSymbol, 'No qualified native cooldown method');
  assert.equal(contract.targetEntity, 'generated npc_cooldowns rows; player/action_id scope unverified');
  assert.deepEqual([contract.sourceStatus, contract.runtimeStatus, contract.exportBlocked], ['SOURCE_ONLY', 'NOT_RUN', true]);
}
assert.match(contractsById.get('npc_cooldown_set').argumentRanges, /DURATION_SEC converted to milliseconds/);
assert.match(contractsById.get('npc_cooldown_set').sideEffects, /_cooldownSet.*insert\/update.*currentTimeMillis/);
assert.match(contractsById.get('npc_cooldown_clear').sideEffects, /_dbExec.*DELETE/);
assert.match(contractsById.get('npc_get_cooldown_remaining').sideEffects, /_cooldownRemaining/);
assert.match(contractsById.get('npc_get_cooldown_remaining').resultOutcomes, /not inserted into displayed text/);
assert.match(contractsById.get('npc_check_cooldown').resultOutcomes, /integer 0\|-1/);
assert.match(contractsById.get('npc_cond_cooldown').resultOutcomes, /Lua boolean/);
for (const [id, method, outcomes] of [
  ['npc_hire', 'hireConverationPartner()', 'source-only integer 0|-2|-3; installed effects unverified'],
  ['npc_unhire', 'unhireConverationPartner()', 'source-only integer 0|-1; installed effects unverified'],
  ['npc_spawn_crew', 'spawnCrew(int cost)', 'source-only integer 0|-1|-2; installed effects unverified']
]) {
  const contract = contractsById.get(id);
  assert.deepEqual([contract.primitive, contract.classification, contract.consumerLots], ['native:effect.inventory-crew', 'unverified', ['L04']]);
  assert.equal(contract.javaSymbol, 'AICreatureDialogAI.' + method);
  assert.equal(contract.resultOutcomes, outcomes);
  assert.deepEqual([contract.sourceStatus, contract.runtimeStatus, contract.exportBlocked], ['SOURCE_ONLY', 'NOT_RUN', true]);
}
assert.equal(contractsById.get('npc_hire').targetEntity, 'PlayerState crew / AIPlayer conversation partner');
assert.match(contractsById.get('npc_hire').argumentRanges, /PRICE\/PRICE_VAR ignored/);
assert.match(contractsById.get('npc_hire').sideEffects, /no credit debit/);
assert.equal(contractsById.get('npc_unhire').targetEntity, 'PlayerState crew / AIPlayer conversation partner');
assert.equal(contractsById.get('npc_unhire').argumentRanges, 'no native arguments');
assert.match(contractsById.get('npc_unhire').sideEffects, /remove conversation partner/);
assert.equal(contractsById.get('npc_spawn_crew').targetEntity, 'PlayerState crew and credits');
assert.match(contractsById.get('npc_spawn_crew').argumentRanges, /int cost.*negative price.*unverified/);
assert.match(contractsById.get('npc_spawn_crew').sideEffects, /spawn crew then debit credits/);
assert.throws(() => inferred('npc_unknown', 'extension-required'), /unclassified extension-required block/);
assert.throws(() => inferred('constructor', 'extension-required'), /unclassified extension-required block/);
assert.equal(inferred('toString', 'unverified')[0], 'native:none');

const quiet = () => {};
const verify = (options) => verifyBlockContractRegistry({ log: quiet, ...options });
const result = verify({ root, readFile: readFileSync, readDirectory: readdirSync });
assert.equal(result.ids.length, 105);
assert.equal(result.sourceIds.size, 105);
assert.deepEqual(new Set(result.ids), result.sourceIds);
assert.throws(() => verify({ contracts: {} }), /array of block contracts/);
assert.throws(() => verify({ contracts: [] }), /105 unique/);
assert.throws(() => verify({ contracts: Array(105).fill(blockContracts[0]) }), /105 unique/);
assert.throws(() => verify({ contracts: blockContracts.with(0, null) }), /invalid block contract/);
const corruptContract = (delta) => verify({ contracts: blockContracts.with(0, { ...blockContracts[0], ...delta }) });
assert.throws(() => corruptContract({ evidence: undefined }), /lacks evidence/);
assert.throws(() => corruptContract({ evidence: null }), /lacks evidence/);
assert.throws(() => corruptContract({ evidence: '' }), /lacks evidence/);
const { evidence, ...missingField } = blockContracts[0];
assert.equal(typeof evidence, 'string');
assert.throws(() => verify({ contracts: blockContracts.with(0, missingField) }), /lacks evidence/);
assert.throws(() => verify({ contracts: blockContracts.with(0, Object.assign(Object.create({ evidence }), missingField)) }), /lacks evidence/);
assert.throws(() => corruptContract({ exportBlocked: false }), /unsafe L01 export status/);
assert.throws(() => corruptContract({ exportBlocked: 'true' }), /unsafe L01 export status/);
assert.throws(() => corruptContract({ runtimeStatus: 'PASS' }), /unsafe L01 export status/);
assert.throws(() => corruptContract({ sourceStatus: 'PASS' }), /unsafe L01 export status/);
assert.throws(() => verify({ readDirectory: () => [] }), /ID mismatch/);
assert.throws(() => verify({ readDirectory: () => ['dialog.js', 'dialog.js'] }), /duplicate Blockly definitions/);
assert.throws(() => verify({ readDirectory: () => ['extra.js'], readFile: () => "Blockly.Blocks['npc_unknown'] = {};" }), /ID mismatch/);
assert.throws(() => corruptContract({ definitionSource: 'ui/src/blocks/wrong.js' }), /wrong Blockly source/);
assert.throws(() => verify({ verifyLedger: () => undefined }), /source ledger did not pass/);
assert.throws(() => verify({ verifyLedger: () => ({ entries: 95, status: 'PASS' }) }), /source ledger did not pass/);
assert.throws(() => verify({ verifyLedger: () => ({ entries: 99, status: 'FAIL' }) }), /source ledger did not pass/);
const logs = [];
const contractDirectory = resolve(root, 'ui/src/blocks');
verifyBlockContractRegistry({ readDirectory: () => [...readdirSync(contractDirectory), 'README.md'], log: (message) => logs.push(message), verifyLedger: (options) => {
  assert.equal(options.rootPath, root);
  assert.equal(options.readFile, readFileSync);
  return { entries: 105, status: 'PASS' };
} });
assert.deepEqual(logs, ['BLOCK_CONTRACTS_105X1 105/105', 'BLOCK_CONTRACT_REGISTRY_BIDIRECTIONAL PASS', 'SOURCE_LEDGER {"entries":105,"status":"PASS"}']);
const cli = spawnSync(process.execPath, ['test/contracts/verify-block-contract-registry.mjs'], { cwd: root, encoding: 'utf8' });
assert.equal(cli.error, undefined);
assert.equal(cli.signal, null);
assert.equal(cli.status, 0, cli.stderr);
assert.match(cli.stdout, /BLOCK_CONTRACT_REGISTRY_BIDIRECTIONAL PASS/);
console.log('BLOCK_CONTRACT_TESTS PASS');
