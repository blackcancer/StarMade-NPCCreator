import assert from 'node:assert/strict';
import { decodeDialogueInput, DIALOGUE_INPUT_LIMITS } from '../src/core/DialogueInput.js';
import { compileDialogue } from '../src/core/DialogueIR.js';

const input = () => ({ version: 1, name: 'input', root: 'root', nodes: [
  { id: 'root', kind: 'text', text: 'Hello', duration: 0, choices: [] },
] });
const reject = (value: unknown, code: string, property: string) => {
  const result = decodeDialogueInput(value);
  assert.equal(result.ir, null);
  assert.ok(result.diagnostics.some(d => d.code === code && d.property === property), code + ': ' + property);
};

describe('Data-only compiler input boundary', () => {
  it('copies valid data without coercion, browser dependencies or source execution', () => {
    const data = input();
    const decoded = decodeDialogueInput(data);
    assert.deepEqual(decoded.diagnostics, []);
    assert.deepEqual(decoded.ir, data);
    assert.notEqual(decoded.ir, data);
    data.nodes[0].text = 'Changed';
    assert.equal(decoded.ir!.nodes[0].text, 'Hello');
    assert.match(compileDialogue(decoded.ir!).lua!, /Hello/);
    reject(JSON.parse('{"version":1,"name":"x","root":"root","nodes":[],"__proto__":{}}'), 'UNSUPPORTED_PROPERTY', '__proto__');
  });

  it('rejects malformed document, node and edge shapes with exact properties', () => {
    for (const value of [null, undefined, false, 1, '', []]) reject(value, 'EXPECTED_OBJECT', '');
    reject({ ...input(), name: 1 }, 'EXPECTED_STRING', 'name');
    reject({ ...input(), root: false }, 'EXPECTED_STRING', 'root');
    reject({ ...input(), version: 2 }, 'UNSUPPORTED_IR_VERSION', 'version');
    reject({ ...input(), nodes: {} }, 'EXPECTED_ARRAY', 'nodes');
    reject({ ...input(), nodes: [null] }, 'EXPECTED_OBJECT', 'nodes.0');
    const node = input().nodes[0];
    for (const [patch, code, property] of [
      [{ id: false }, 'EXPECTED_STRING', 'id'], [{ kind: 'custom' }, 'UNSUPPORTED_NODE_KIND', 'kind'],
      [{ text: 1 }, 'EXPECTED_STRING', 'text'], [{ duration: '0' }, 'EXPECTED_NUMBER', 'duration'],
      [{ choices: false }, 'EXPECTED_ARRAY', 'choices'], [{ choices: [false] }, 'EXPECTED_OBJECT', 'choices.0'],
      [{ choices: [{ label: false, target: 'root' }] }, 'EXPECTED_STRING', 'choices.0.label'],
      [{ choices: [{ label: 'Back', target: false }] }, 'EXPECTED_STRING', 'choices.0.target'],
      [{ choices: [{ label: 'Back', target: 'root', code: 0 }] }, 'UNSUPPORTED_PROPERTY', 'choices.0.code'],
      [{ reactions: {} }, 'EXPECTED_ARRAY', 'reactions'], [{ reactions: [null] }, 'EXPECTED_OBJECT', 'reactions.0'],
      [{ reactions: [{ code: '0', target: 'root' }] }, 'EXPECTED_NUMBER', 'reactions.0.code'],
      [{ reactions: [{ code: 0, target: 1 }] }, 'EXPECTED_STRING', 'reactions.0.target'],
      [{ reactions: [{ code: 0, target: 'root', extra: true }] }, 'UNSUPPORTED_PROPERTY', 'reactions.0.extra'],
      [{ action: null }, 'EXPECTED_OBJECT', 'action'],
      [{ action: { kind: 'invented', active: true } }, 'UNSUPPORTED_ACTION', 'action.kind'],
      [{ action: { kind: 'gravity', active: 'true' } }, 'EXPECTED_BOOLEAN', 'action.active'],
      [{ action: { kind: 'gravity', active: true, price: 1 } }, 'UNSUPPORTED_PROPERTY', 'action.price'],
      [{ marking: null }, 'EXPECTED_STRING', 'marking'], [{ unknown: true }, 'UNSUPPORTED_PROPERTY', 'unknown'],
    ] as const) reject({ ...input(), nodes: [{ ...node, ...patch }] }, code, property);
  });

  it('bounds arrays and strings before unbounded construction or native lowering', () => {
    const node = input().nodes[0];
    reject({ ...input(), name: 'x'.repeat(DIALOGUE_INPUT_LIMITS.name + 1) }, 'INPUT_STRING_LIMIT', 'name');
    reject({ ...input(), root: 'x'.repeat(DIALOGUE_INPUT_LIMITS.identifier + 1) }, 'INPUT_STRING_LIMIT', 'root');
    reject({ ...input(), nodes: new Array(DIALOGUE_INPUT_LIMITS.nodes + 1) }, 'INPUT_ARRAY_LIMIT', 'nodes');
    for (const [patch, property] of [
      [{ id: 'x'.repeat(513) }, 'id'], [{ text: 'x'.repeat(65537) }, 'text'],
      [{ marking: 'x'.repeat(513) }, 'marking'],
      [{ choices: [{ label: 'x'.repeat(65537), target: 'root' }] }, 'choices.0.label'],
      [{ choices: [{ label: 'Back', target: 'x'.repeat(513) }] }, 'choices.0.target'],
    ] as const) reject({ ...input(), nodes: [{ ...node, ...patch }] }, 'INPUT_STRING_LIMIT', property);
    for (const key of ['choices', 'reactions']) reject({ ...input(), nodes: [{ ...node,
      [key]: new Array(DIALOGUE_INPUT_LIMITS.edgesPerNode + 1) }] }, 'INPUT_ARRAY_LIMIT', key);
    const manyChoices = Array.from({ length: 5000 }, () => ({ label: 'Back', target: 'root' }));
    reject({ ...input(), nodes: Array.from({ length: 5 }, (_, i) => ({ ...node, id: String(i), choices: manyChoices })) },
      'INPUT_EDGE_LIMIT', 'choices');
    const boundary = { ...input(), name: 'x'.repeat(128), root: 'x'.repeat(512), nodes: [
      { ...node, id: 'x'.repeat(512), text: 'x'.repeat(65536), marking: '' },
    ] };
    assert.deepEqual(decodeDialogueInput(boundary).diagnostics, []);
  });

  it('retains complete gravity contracts and native semantic failures after shape validation', () => {
    const data = { ...input(), nodes: [
      { ...input().nodes[0], action: { kind: 'gravity', active: false }, marking: 'origin',
        reactions: [0, 1, -1].map(code => ({ code, target: 'done' })) },
      { ...input().nodes[0], id: 'done' },
    ] };
    const decoded = decodeDialogueInput(data);
    assert.deepEqual(decoded.ir, data);
    assert.deepEqual(decoded.diagnostics, []);
    reject({ ...input(), nodes: [{ ...input().nodes[0], duration: -1 }] }, 'INVALID_DURATION', 'duration');
    reject({ ...input(), nodes: [{ ...input().nodes[0], choices: [{ label: 'Go', target: 'missing' }] }] }, 'UNKNOWN_TARGET', 'choices.0.target');
    reject({ ...data, nodes: [{ ...data.nodes[0], reactions: [{ code: 0, target: 'done' }] }, data.nodes[1]] }, 'INCOMPLETE_ACTION_RESULTS', 'reactions');
    assert.equal(decodeDialogueInput({ ...input(), name: '' }).ir, null);
  });
});
