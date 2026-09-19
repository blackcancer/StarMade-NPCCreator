import assert from 'node:assert/strict';
import { LUA_IMPORT_LIMITS, parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';

const root = 'local root = luajava.newInstance(TextEntry, "Root", 2000)';
function script(helpers: string, body: string) {
  return `${helpers}\nfunction create(dialogObject, bindings)\n${root}\n${body}\nfactory:setRootEntry(root)\nend\n`;
}
function greeting(lua: string) { return parseLuaToBlocklyState(lua).blocks.blocks[0]; }

describe('Bounded non-executing Lua helper import', () => {
  it('keeps helper call order and independent local bindings', () => {
    const helpers = `function choices(parent, label)
local child = luajava.newInstance(TextEntry, "child", 10)
parent:add(child, label)
end`;
    const parsed = greeting(script(helpers, 'choices(root, "First")\nchoices(root, "Second")'));
    assert.equal(parsed.inputs.CHOICES.block.fields.LABEL, 'First');
    assert.equal(parsed.inputs.CHOICES.block.next.block.fields.LABEL, 'Second');
    assert.equal(parsed.inputs.CHOICES.block.next.block.next, undefined);
  });

  it('substitutes identifiers once, preserving literals, comments and replacement metacharacters', () => {
    const helpers = `function choices(parent, label)
-- parent label child
local child = luajava.newInstance(TextEntry, "parent label child", 10)
parent:add(child, label)
parent:add(child, "parent label child")
end`;
    const parsed = greeting(script(helpers, 'choices(root, "label $& $1 parent child")'));
    assert.equal(parsed.inputs.CHOICES.block.fields.LABEL, 'label $& $1 parent child');
    assert.equal(parsed.inputs.CHOICES.block.next.block.fields.LABEL, 'parent label child');
  });

  it('expands an indirect helper without reversing declaration or choice order', () => {
    const helpers = `function leaf(parent)
local child = luajava.newInstance(TextEntry, "End", 10)
parent:add(child, "Continue")
end
function outer(parent)
leaf(parent)
end`;
    assert.equal(greeting(script(helpers, 'outer(root)')).inputs.CHOICES.block.fields.LABEL, 'Continue');
  });

  it('rejects missing or excess helper arguments instead of inventing bindings', () => {
    const helpers = 'function choices(parent, label)\nparent:add(parent, label)\nend';
    for (const call of ['choices(root)', 'choices(root, "ok", 3)']) {
      assert.throws(() => greeting(script(helpers, call)), /helper.*arity/i);
    }
  });

  it('detects direct and indirect recursion with a useful call path', () => {
    assert.throws(() => greeting(script('function loop()\nloop()\nend', 'loop()')), /Recursive Lua helper: loop -> loop/);
    const indirect = 'function first()\nsecond()\nend\nfunction second()\nfirst()\nend';
    assert.throws(() => greeting(script(indirect, 'first()')), /first -> second -> first/);
  });

  it('bounds helper depth, accepting exactly the supported maximum', () => {
    const chain = (depth: number) => Array.from({ length: depth }, (_, i) =>
      `function helper${i}()\n${i + 1 === depth ? '-- leaf' : `helper${i + 1}()`}\nend`).join('\n');
    assert.equal(greeting(script(chain(LUA_IMPORT_LIMITS.helperDepth), 'helper0()')).fields.TEXT, 'Root');
    assert.throws(() => greeting(script(chain(LUA_IMPORT_LIMITS.helperDepth + 1), 'helper0()')), /helper depth limit/);
  });

  it('checks source type and size before parsing', () => {
    assert.throws(() => parseLuaToBlocklyState(null), /must be a string/);
    const original = script('', '');
    const padded = original + ' '.repeat(LUA_IMPORT_LIMITS.sourceCharacters - original.length);
    assert.equal(greeting(padded).fields.TEXT, 'Root');
    assert.throws(() => greeting(padded + ' '), /source character limit/);
  });

  it('bounds total processed lines, not just recursion depth', () => {
    const body = '\n'.repeat(LUA_IMPORT_LIMITS.processedLines - 4);
    assert.equal(greeting(script('', body)).fields.TEXT, 'Root');
    assert.throws(() => greeting(script('', body + '\n')), /processed line limit/);
    const helper = 'function twice()\n-- first\n-- second\nend';
    assert.throws(() => greeting(script(helper, 'twice()\n'.repeat(20000))), /processed line limit/);
  });

  it('bounds expanded characters both between lines and during substitution', () => {
    const literalHelper = 'function large()\n-- ' + 'x'.repeat(100000) + '\nend';
    assert.throws(() => greeting(script(literalHelper, 'large()\n'.repeat(90))), /expanded character limit/);
    const substitutionHelper = 'function large(arg)\n' + 'arg '.repeat(100) + '\nend';
    assert.throws(() => greeting(script(substitutionHelper, 'large("' + 'x'.repeat(100000) + '")')), /expanded character limit/);
  });

  it('keeps multiline calls and comments ending in continuation characters separate', () => {
    const source = `function create(dialogObject, bindings)
-- descriptive comment,
-- continued description ..
local root = luajava.newInstance(TextEntry,
  "multiline " ..
  "text", 0)
factory:setRootEntry(root)
end`;
    const rootBlock = greeting(source);
    assert.equal(rootBlock.fields.TEXT, 'multiline text');
    assert.equal(rootBlock.fields.MS, 0);
    assert.throws(() => greeting('function create(dialogObject, bindings)\nunknown(\nend'), /Unterminated Lua statement/);
    assert.throws(() => greeting('function create(dialogObject, bindings)\nunknown())\nend'), /Unexpected Lua closing/);
    assert.throws(() => greeting('not Lua'), /No create/);
    assert.throws(() => greeting('function create(other)\nreturn other\nend'), /No create/);
  });
});
