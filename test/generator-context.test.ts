import assert from 'node:assert/strict';
import { compileWorkspace, generateWorkspaceLua } from '../ui/src/compileWorkspace.js';
import { createGenerator } from '../ui/src/generator/core.js';

function greeting(text: string, read: () => void = () => {}) {
  const root = {
    type: 'npc_greeting',
    isEnabled: () => true,
    getInheritedDisabled: () => false,
    getCommentText: () => null,
    getInputTargetBlock: () => null,
    getNextBlock: () => null,
    getFieldValue(name: string) {
      if (name === 'TEXT') { read(); return text; }
      return name === 'MS' ? 0 : 'fixture';
    },
  };
  return { getAllBlocks: () => [root], getTopBlocks: () => [root] };
}

describe('Per-compilation generator context', () => {
  it('keeps exact output when a field adapter compiles another project reentrantly', () => {
    const expected = generateWorkspaceLua(greeting('Outer'), 'outer');
    let nested = '';
    const actual = generateWorkspaceLua(greeting('Outer', () => {
      nested = generateWorkspaceLua(greeting('Inner'), 'inner');
    }), 'outer');
    assert.equal(actual, expected);
    assert.match(nested, /Inner/);
    assert.doesNotMatch(actual, /Inner/);
  });

  it('returns caller-owned graphs whose counters, definitions and variables remain independent', () => {
    const first = compileWorkspace(greeting('First'), 'first');
    const snapshot = JSON.stringify(first.state.nodes);
    const second = compileWorkspace(greeting('Second'), 'second');
    assert.notEqual(first.state, second.state);
    assert.equal(JSON.stringify(first.state.nodes), snapshot);
    const left = createGenerator(first.state), right = createGenerator(second.state);
    assert.equal(left.makeNode('A'), 'entry1');
    assert.equal(right.makeNode('B'), 'entry1');
    left.registerHook('same', ['return 0']); right.registerHook('same', ['return -1']);
    assert.deepEqual(left.state.hooks.get('same').body, ['return 0']);
    assert.deepEqual(right.state.hooks.get('same').body, ['return -1']);
    left.state.runtimeVariables.add('sqlValue');
    const field = { getInputTargetBlock: () => ({ type: 'npc_var_ref', getFieldValue: () => 'sqlValue' }) };
    assert.equal(left.helpers.getOptionalVarExpression(field, 'VAR'), '__npc_value(__npc_values, "sqlValue")');
    assert.equal(right.helpers.getOptionalVarExpression(field, 'VAR'), 'sqlValue');
  });

  it('keeps pending comments and disabled metadata local during nested action dispatch', () => {
    const left = createGenerator(), right = createGenerator();
    const inner = { type: 'npc_give_gravity', isEnabled: () => true, getCommentText: () => 'Inner',
      getFieldValue: () => 'false', getInputTargetBlock: () => null, getNextBlock: () => null };
    const outer = { ...inner, isEnabled: () => false, getCommentText: () => 'Outer',
      getFieldValue() { right.processActionBlock(inner, null); return 'true'; } };
    const node = left.getNode(left.processActionBlock(outer, null));
    assert.deepEqual([node.comment, node.disabled], ['Outer', true]);
    const innerNode = right.state.nodes.find(candidate => candidate.hook);
    assert.deepEqual([innerNode.comment, innerNode.disabled], ['Inner', false]);
    assert.deepEqual(left.state.hooks.get(node.hook).action, { kind: 'gravity', active: true });
    assert.deepEqual(right.state.hooks.get(innerNode.hook).action, { kind: 'gravity', active: false });
  });

  it('does not poison an outer generation when an independent nested generation fails', () => {
    const expected = generateWorkspaceLua(greeting('Outer'), 'outer');
    const actual = generateWorkspaceLua(greeting('Outer', () => {
      assert.throws(() => generateWorkspaceLua(greeting('Broken', () => { throw new Error('bad field'); }), 'broken'), /bad field/);
    }), 'outer');
    assert.equal(actual, expected);
  });
});
