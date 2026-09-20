import assert from 'node:assert/strict';
import { LUA_IMPORT_LIMITS, parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';

const node = (id: string, text = id, duration = 100) => `local ${id} = luajava.newInstance(TextEntry, "${text}", ${duration})`;
function parse(body: string) {
  return parseLuaToBlocklyState(`\nfunction action(dialogObject)\nreturn 0\nend\nfunction create(dialogObject, bindings)\n${body}\nend\n`).blocks.blocks[0];
}
const descriptor = 'local descriptor = luajava.newInstance(HookLua, "action", {})';

describe('Imported dialogue graph integrity', () => {
  it('rejects missing roots, duplicate declarations and unresolved references', () => {
    for (const [body, error] of [
      ['', /setRootEntry/],
      ['factory:setRootEntry(missing)', /Unknown.*root/i],
      [node('root') + '\n' + node('root'), /Duplicate/],
      [node('root') + '\n' + descriptor + '\n' + descriptor, /Duplicate/],
      [descriptor + '\n' + node('descriptor'), /Duplicate/],
      [node('descriptor') + '\n' + descriptor, /Duplicate/],
      [node('root') + '\n' + node('other') + '\nfactory:setRootEntry(root)\nfactory:setRootEntry(other)', /Multiple.*root/i],
      [node('root') + '\nfactory:setRootEntry(root)\nroot:add(missing, "Bad")', /Unknown.*choice/i],
      [node('root') + '\nfactory:setRootEntry(root)\nmissing:add(root, "Bad")', /Unknown.*choice/i],
      [node('root') + '\nfactory:setRootEntry(root)\nroot:setHook(missing)', /Unknown.*hook/i],
      [node('root') + '\nfactory:setRootEntry(root)\n' + descriptor + '\nmissing:setHook(descriptor)', /Unknown.*hook/i],
      [node('root') + '\nfactory:setRootEntry(root)\n' + descriptor + '\nroot:setHook(descriptor)\nroot:setHook(descriptor)', /Duplicate.*hook/i],
      [node('root') + '\nfactory:setRootEntry(root)\n' + descriptor + '\nmissing:addReaction(descriptor, 0, root)', /Unknown.*reaction/i],
      [node('root') + '\nfactory:setRootEntry(root)\n' + descriptor + '\nroot:setHook(descriptor)\nroot:addReaction(descriptor, 0, missing)', /Unknown.*reaction/i],
      [node('root') + '\nfactory:setRootEntry(root)\n' + descriptor + '\nroot:addReaction(descriptor, 0, root)', /Unattached.*reaction/i],
      [node('root') + '\nfactory:setRootEntry(root)\n' + descriptor + '\nroot:setHook(descriptor)\nroot:addReaction(descriptor, 0, root)\nroot:addReaction(descriptor, 0, root)', /Duplicate.*reaction/i],
    ] as const) assert.throws(() => parse(body), error);
  });

  it('does not mistake a legal hook_ node prefix for a descriptor', () => {
    assert.equal(parse(node('hook_root', 'Welcome') + '\nfactory:setRootEntry(hook_root)').fields.TEXT, 'Welcome');
  });

  it('requires an explicit nonnegative, precisely representable TextEntry duration', () => {
    for (const argumentsList of ['TextEntry, "Root"', 'TextEntry, "Root", -1', 'TextEntry, "Root", 1.5', 'TextEntry, "Root", NaN', 'TextEntry, "Root", 9007199254740992']) {
      assert.throws(() => parse(`local root = luajava.newInstance(${argumentsList})\nfactory:setRootEntry(root)`), /imported TextEntry duration/);
    }
    assert.equal(parse(node('root', 'Root', Number.MAX_SAFE_INTEGER) + '\nfactory:setRootEntry(root)').fields.MS, Number.MAX_SAFE_INTEGER);
  });

  it('validates hook descriptors without splitting quoted or nested expressions', () => {
    const base = node('root') + '\nfactory:setRootEntry(root)\n';
    for (const [suffix, error] of [
      ['local hook = luajava.newInstance(HookLua, "action")', /constructor arity/],
      ['local hook = luajava.newInstance(HookLua, "bad-name", {})', /Invalid Lua identifier/],
      ['local hook = luajava.newInstance(HookLua, "action", dynamic)', /literal table/],
      ['local hook = luajava.newInstance(HookLua, "action", {,1})', /Empty imported hook argument/],
      ['local hook = luajava.newInstance(HookLua, "missing", {})', /Unknown imported hook function/],
      ['local hook = luajava.newInstance(HookLua, "action", {1})', /argument count/],
    ] as const) assert.throws(() => parse(base + suffix), error);
    assert.equal(parse(base + 'local hook = luajava.newInstance(HookLua, "action", {})').fields.TEXT, 'root');
    const variadic = '\nfunction action(dialogObject, ...)\nreturn 0\nend\n';
    const source = variadic + 'function create(dialogObject, bindings)\n' + base +
      'local hook = luajava.newInstance(HookLua, "action", {{1, 2}, f(1, "a,b}"), "escaped\\\"",})\nend';
    assert.equal(parseLuaToBlocklyState(source).blocks.blocks[0].fields.TEXT, 'root');
  });

  it('preserves empty text and zero durations in nested menus', () => {
    const greeting = parse([node('root'), node('menu', '', 0), node('exitNode'),
      'factory:setRootEntry(root)', 'root:add(menu, "Menu")', 'menu:add(exitNode, "")'].join('\n'));
    const menu = greeting.inputs.CHOICES.block.inputs.ACTIONS.block;
    assert.deepEqual(menu.fields, { TEXT: '', MS: 0 });
    assert.equal(menu.inputs.CHOICES.block.fields.LABEL, '');
  });

  it('allows back-links without confusing a shared sibling target with an ancestor', () => {
    const greeting = parse([node('root'), node('menu'), node('exitNode'), 'factory:setRootEntry(root)',
      'root:add(menu, "First")', 'root:add(menu, "Second")', 'menu:add(root, "")'].join('\n'));
    const first = greeting.inputs.CHOICES.block;
    assert.equal(first.next.block.type, 'npc_choice');
    assert.equal(first.next.block.inputs.ACTIONS.block.type, 'npc_say_menu');
    assert.deepEqual(first.inputs.ACTIONS.block.inputs.CHOICES.block, { type: 'npc_goback', fields: { LABEL: '' }, data: '{"menuBackDepth":1}' });
  });

  it('bounds node declarations at the documented maximum', () => {
    const nodes = Array.from({ length: LUA_IMPORT_LIMITS.graphNodes }, (_, i) => node('n' + i));
    const body = nodes.join('\n') + '\nfactory:setRootEntry(n0)';
    assert.equal(parse(body).fields.TEXT, 'n0');
    assert.throws(() => parse(body + '\n' + node('extra')), /graph node limit/);
  });

  it('uses iteration for wide choice lists and limits the materialized workspace', () => {
    const body = node('root') + '\nfactory:setRootEntry(root)\n' + 'root:add(root, "Back")\n'.repeat(LUA_IMPORT_LIMITS.renderedChoices);
    const greeting = parse(body);
    let count = 0;
    for (let cursor = greeting.inputs.CHOICES.block; cursor; cursor = cursor.next?.block) {
      assert.equal(cursor.type, 'npc_goback');
      count++;
    }
    assert.equal(count, LUA_IMPORT_LIMITS.renderedChoices);
    assert.throws(() => parse(body + 'root:add(root, "Excess")'), /rendered choice limit/);
  });

  it('bounds graph nesting with an explicit error rather than exhausting the JS stack', () => {
    const nested = (depth: number) => {
      const lines = Array.from({ length: depth }, (_, i) => node('n' + i));
      for (let i = 0; i < depth - 1; i++) lines.push(`n${i}:add(n${i + 1}, "Next")`);
      return lines.join('\n') + '\nfactory:setRootEntry(n0)';
    };
    assert.equal(parse(nested(LUA_IMPORT_LIMITS.graphDepth)).fields.TEXT, 'n0');
    assert.throws(() => parse(nested(LUA_IMPORT_LIMITS.graphDepth + 1)), /graph depth limit/);
  });

  it('bounds duplicated DAG rendering as well as the input node count', () => {
    const lines = Array.from({ length: 20 }, (_, i) => node('n' + i));
    for (let i = 0; i < 19; i++) {
      lines.push(`n${i}:add(n${i + 1}, "First")`, `n${i}:add(n${i + 1}, "Second")`);
    }
    assert.throws(() => parse(lines.join('\n') + '\nfactory:setRootEntry(n0)'), /rendered choice limit/);
  });

  it('retains disabled-node metadata and multiline comments from legacy wrappers', () => {
    const greeting = parse([node('root'), descriptor, 'factory:setRootEntry(root)',
      '--[[ DISABLED', '-- first line', '-- second line', node('disabledAction'), '--]]',
      'disabledAction:setHook(descriptor)', 'root:add(disabledAction, "[Action]")'].join('\n'));
    const choice = greeting.inputs.CHOICES.block;
    assert.equal(choice.fields.LABEL, '[Action]');
    assert.equal(choice.inputs.ACTIONS.block.enabled, false);
    assert.equal(choice.inputs.ACTIONS.block.icons.comment.text, 'first line\nsecond line');
    const literal = parse(node('root', '[unfinished') + '\nfactory:setRootEntry(root)\n--]]');
    assert.equal(literal.fields.TEXT, '[unfinished');
  });
});
