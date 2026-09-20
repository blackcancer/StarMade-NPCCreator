import assert from 'node:assert/strict';
import { extractGlobalFunctions } from '../ui/src/parser/lua-functions.js';

describe('Bounded lexical Lua function extraction', () => {
  it('keeps nested blocks, strings, comments and closures inside their owning function', () => {
    const body = [
      'local text = "end \\\"function\\\""', "local single = 'until \\\'end\\\''",
      'local long = [=[\nend\nfunction create(fake)\n]=]', '--[[ end function ]]',
      '--[==[ until end ]==]', '-- end function',
      'if true then', 'local f = function() return 0 end', 'else', 'do end', 'end',
      'for i=1,2 do if i==1 then break end end', 'while false do end',
      'repeat text = text until true', 'return text',
    ].join('\n');
    const source = 'function custom(dialogObject)\n' + body + '\nend\nfunction create(dialogObject, bindings) return 1 end\n-- tail';
    const found = extractGlobalFunctions(source);
    assert.deepEqual(found.map(fn => [fn.name, fn.parameters, fn.body]), [
      ['custom', 'dialogObject', body], ['create', 'dialogObject, bindings', 'return 1'],
    ]);
    for (const fn of found) assert.equal(source.slice(fn.start, fn.end), 'function ' + fn.name + '(' + fn.parameters + ')' +
      (fn.name === 'custom' ? '\n' + body + '\nend' : ' return 1 end'));
  });

  it('does not promote indented, nested, local, anonymous or quoted functions', () => {
    assert.deepEqual(extractGlobalFunctions('-- function fake() end\nlocal quoted = "function wrong() end"\n' +
      'local function localOnly() end\n function indented() end\nfunction nested.owner() end\n' +
      'do function inBlock() end end\nreturn function() end'), []);
    assert.deepEqual(extractGlobalFunctions('-- only a comment'), []);
    assert.deepEqual(extractGlobalFunctions('function empty() end'), [{ name: 'empty', parameters: '', body: '', rawBody: ' ', start: 0, end: 20 }]);
    const draft = extractGlobalFunctions('--[[ DISABLED\nfunction draft(dialogObject)\nreturn 0\nend\n--]]');
    assert.equal(draft[0].name, 'draft'); assert.equal(draft[0].body, 'return 0');
    assert.throws(() => extractGlobalFunctions('--[[ DISABLED\nfunction draft() end'), /Unterminated Lua long string or comment/);
  });

  it('fails closed on unfinished literals and mismatched blocks', () => {
    for (const source of ['function f() if true then end', 'function f() for i=1,2 end', 'end', 'until true', 'repeat end']) {
      assert.throws(() => extractGlobalFunctions(source), /Unterminated Lua function|Mismatched Lua block/);
    }
    for (const source of ['"unfinished', "'unfinished", '"escape\\']) {
      assert.throws(() => extractGlobalFunctions(source), /Unterminated Lua quoted string/);
    }
    for (const source of ['[[unfinished', '--[=[unfinished']) {
      assert.throws(() => extractGlobalFunctions(source), /Unterminated Lua long string or comment/);
    }
  });
});
