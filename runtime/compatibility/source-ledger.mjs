/** @fileoverview Verifiable anchors for the L01 Blockly contract registry. */
import { readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { blockContracts } from './block-contract-registry.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

function sourceAnchor(source, marker) {
  const parsed = ts.createSourceFile('blocks.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  if (parsed.parseDiagnostics.length) throw new Error('invalid Blockly source syntax');
  const definitions = [];
  const findDefinition = (node) => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && node.left.getText(parsed) === marker) definitions.push(node);
    ts.forEachChild(node, findDefinition);
  };
  findDefinition(parsed);
  if (definitions.length !== 1) throw new Error(`expected one Blockly definition for ${marker}, found ${definitions.length}`);
  const definition = definitions[0];
  if (!ts.isObjectLiteralExpression(definition.right)) throw new Error(`invalid Blockly definition for ${marker}`);
  const calls = [];
  const findInputs = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ['appendField', 'appendValueInput', 'appendStatementInput'].includes(node.expression.name.text)) calls.push(node);
    ts.forEachChild(node, findInputs);
  };
  findInputs(definition.right);
  const fields = [];
  const sockets = [];
  for (const call of calls.sort((left, right) => left.expression.name.getStart(parsed) - right.expression.name.getStart(parsed))) {
    const field = call.expression.name.text === 'appendField';
    const argument = call.arguments[field ? 1 : 0];
    if (field && argument === undefined) fields.push('label');
    else {
      if (!argument || !ts.isStringLiteralLike(argument)) throw new Error(`non-literal Blockly input in ${marker}`);
      (field ? fields : sockets).push(argument.text);
    }
  }
  return { line: parsed.getLineAndCharacterOfPosition(definition.getStart(parsed)).line + 1, fields: Object.freeze(fields), sockets: Object.freeze(sockets) };
}

export function fieldsAndSockets(source, marker) {
  const { fields, sockets } = sourceAnchor(source, marker);
  return { fields, sockets };
}
export function buildSourceLedger({ contracts = blockContracts, rootPath = root, readFile = readFileSync } = {}) {
  return Object.freeze(contracts.map(({ id, definitionSource }) => {
    const path = resolve(rootPath, definitionSource);
    const local = relative(rootPath, path);
    if (isAbsolute(definitionSource) || local === '..' || local.startsWith('../')) throw new Error(`unsafe Blockly source path ${definitionSource}`);
    const source = readFile(path, 'utf8');
    const definitionPattern = `Blockly.Blocks['${id}']`;
    return Object.freeze({ id, definitionSource, definitionPattern, ...sourceAnchor(source, definitionPattern) });
  }));
}
export function verifySourceLedger({ ledger, rootPath = root, readFile = readFileSync } = {}) {
  const entries = ledger ?? buildSourceLedger({ rootPath, readFile });
  if (!Array.isArray(entries) || entries.length !== blockContracts.length || new Set(entries.map((entry) => entry?.id)).size !== blockContracts.length) throw new Error('L01 source ledger is not one-to-one');
  const expected = new Map(buildSourceLedger({ rootPath, readFile }).map((entry) => [entry.id, entry]));
  for (const entry of entries) {
    if (!expected.has(entry?.id) || !isDeepStrictEqual(entry, expected.get(entry.id))) throw new Error(`invalid Blockly anchor ${entry?.id}`);
  }
  return { entries: entries.length, status: 'PASS' };
}
