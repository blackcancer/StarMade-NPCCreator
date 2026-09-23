/** @fileoverview Independent cases for Lua literals and native dialog text formatting. */
import assert from 'node:assert/strict';
import { luaStringLiteral, resolvePlaceholders, formatArgs, textExpr, luaLongComment, decodeLuaStringContent, restorePlaceholders } from '../src/emitter/LuaText.js';

describe('Shared Lua string literals', () => {
  it('coerces ordinary values while preserving zero, false and Unicode', () => {
    for (const [value, expected] of [
      [undefined, '""'], [null, '""'], ['', '""'], [0, '"0"'], [false, '"false"'],
      [42n, '"42"'], [Symbol('label'), '"Symbol(label)"'],
      ['é漢字😀e\u0301\u0085', '"é漢字😀e\u0301\u0085"'],
    ] as const) assert.equal(luaStringLiteral(value), expected);
    assert.equal(luaStringLiteral({ toString: () => 'custom' }), '"custom"');
  });

  it('quotes backslashes and double quotes while keeping ordinary punctuation literal', () => {
    assert.equal(luaStringLiteral('a\\b"c'), String.raw`"a\\b\"c"`);
    assert.equal(luaStringLiteral("' ]] ]=] -- % {unknown}"), '"\' ]] ]=] -- % {unknown}"');
    assert.equal(luaStringLiteral('\\n\\013'), String.raw`"\\n\\013"`);
  });

  it('encodes ASCII controls with exactly three decimal digits', () => {
    assert.equal(luaStringLiteral('\0\b\t\n\v\f\r\u001b\u001f\u007f'), String.raw`"\000\008\009\010\011\012\013\027\031\127"`);
    assert.equal(luaStringLiteral('\0' + '123\n9\r01'), String.raw`"\000123\0109\01301"`);
    const controls = Array.from({ length: 32 }, (_, code) => String.fromCharCode(code)).join('') + '\u007f';
    const encoded = luaStringLiteral(controls);
    assert.doesNotMatch(encoded, /[\x00-\x1f\x7f]/);
    assert.match(encoded, /^"(?:\\\d{3}){33}"$/);
    const decodedCodes = [...encoded.matchAll(/\\(\d{3})/g)].map((match) => Number(match[1]));
    assert.deepEqual(decodedCodes, [...Array.from({ length: 32 }, (_, code) => code), 127]);
  });

  it('does not suppress exceptions from caller-provided string conversion', () => {
    const error = new Error('conversion refused');
    assert.throws(() => luaStringLiteral({ toString: () => { throw error; } }), (actual) => actual === error);
  });

  it('chooses a long-comment delimiter absent from all user content', () => {
    assert.equal(luaLongComment('ordinary'), '--[[\nordinary\n--]]');
    assert.equal(luaLongComment(']]\n]=]\r]==]'), '--[===[\n]]\n]=]\r]==]\n--]===]');
  });
});

describe('Native dialog placeholder expressions', () => {
  it('maps every supported placeholder to its existing dialog getter', () => {
    const cases = [
      ['name', 'getConverationParterName()'], ['partner', 'getConverationPartnerAffinity()'],
      ['faction', 'getConverationPartnerFactionName()'], ['owner', 'getConverationPartnerOwnerName()'],
      ['self', 'getOwnName()'], ['entity', 'getEntity():getName()'],
    ];
    for (const [name, getter] of cases) {
      assert.equal(resolvePlaceholders('{' + name + '}'), '%s');
      assert.deepEqual(formatArgs('{' + name + '}'), ['dialogObject:' + getter]);
      assert.equal(textExpr('{' + name + '}'), 'dialogObject:format("%s", dialogObject:' + getter + ')');
    }
  });

  it('retains occurrence order and repeated references without deduplication', () => {
    const text = '{entity}/{name}/{entity}/{owner}/{name}';
    assert.equal(resolvePlaceholders(text), '%s/%s/%s/%s/%s');
    assert.deepEqual(formatArgs(text), [
      'dialogObject:getEntity():getName()', 'dialogObject:getConverationParterName()',
      'dialogObject:getEntity():getName()', 'dialogObject:getConverationPartnerOwnerName()',
      'dialogObject:getConverationParterName()',
    ]);
    assert.equal(textExpr('{name}-{name}'), 'dialogObject:format("%s-%s", dialogObject:getConverationParterName(), dialogObject:getConverationParterName())');
  });

  it('preserves unknown, differently cased and incomplete placeholders', () => {
    const text = '{unknown} {NAME} { name } {name {selfish} {}';
    assert.equal(resolvePlaceholders(text), text);
    assert.deepEqual(formatArgs(text), []);
    assert.equal(textExpr(text), 'dialogObject:format("' + text + '")');
    assert.equal(resolvePlaceholders('{{name}}'), '{%s}');
    assert.deepEqual(formatArgs('{{name}}'), ['dialogObject:getConverationParterName()']);
  });

  it('escapes editor percent signs as literals for the native Java formatter', () => {
    assert.equal(resolvePlaceholders('100% / %% / %s / %1$s / %n'), '100% / %% / %s / %1$s / %n');
    assert.deepEqual(formatArgs('100% %s %n'), []);
    assert.equal(textExpr('100%'), 'dialogObject:format("100%")');
    assert.equal(textExpr('%% {name} %s'), 'dialogObject:format("%%%% %s %%s", dialogObject:getConverationParterName())');
    assert.equal(textExpr('%{name}%'), 'dialogObject:format("%%%s%%", dialogObject:getConverationParterName())');
  });

  it('uses the same requested receiver for formatting and every placeholder getter', () => {
    assert.equal(textExpr('{entity} {self}', 'npc'), 'npc:format("%s %s", npc:getEntity():getName(), npc:getOwnName())');
    assert.equal(textExpr('plain', '_dialog'), '_dialog:format("plain")');
    for (const receiver of ['', 'end', 'npc); dangerous() --']) assert.throws(() => textExpr('plain', receiver), /Invalid Lua identifier/);
  });

  it('uses the shared literal encoder for controls, quotes, backslashes and Unicode', () => {
    assert.equal(textExpr('"quote"\\path\r\n\0😀 {name}'), String.raw`dialogObject:format("\"quote\"\\path\013\010\000😀 %s", dialogObject:getConverationParterName())`);
    assert.equal(textExpr(''), 'dialogObject:format("%s", "")');
  });

  it('supports one through six native arguments including the text argument', () => {
    for (let count = 0; count <= 5; count += 1) {
      const text = '{name}'.repeat(count);
      assert.equal(resolvePlaceholders(text), '%s'.repeat(count));
      assert.equal(formatArgs(text).length, count);
      assert.equal([...textExpr(text).matchAll(/getConverationParterName\(\)/g)].length, count);
    }
  });

  it('rejects overflow in every entry point instead of dropping or reordering values', () => {
    for (const text of ['{name}'.repeat(6), '{name}{partner}{faction}{owner}{self}{entity}', '{entity}'.repeat(100)]) {
      for (const operation of [resolvePlaceholders, formatArgs, textExpr]) {
        assert.throws(() => operation(text), /at most 5 placeholder values/);
      }
    }
  });

  it('rejects non-string dialog text explicitly', () => {
    for (const value of [null, undefined, 0, false, {}]) {
      for (const operation of [resolvePlaceholders, formatArgs, textExpr]) {
        assert.throws(() => operation(value as string), /Dialog text must be a string/);
      }
    }
  });
});

describe('Literal and placeholder import codec', () => {
  it('decodes generated literals without reinterpreting already escaped backslashes', () => {
    for (const text of ['', '\\n\\010', '\r\n\0\u007f1"\\', 'Unicode 漢字😀', ']] ]=]']) {
      assert.equal(decodeLuaStringContent(luaStringLiteral(text).slice(1, -1)), text);
    }
    assert.equal(decodeLuaStringContent(String.raw`\a\b\f\n\r\t\v\'\"\\`), '\x07\b\f\n\r\t\v\'"\\');
    assert.equal(decodeLuaStringContent('\\\n\\\r\\\r\n'), '\n\n\n');
    assert.equal(decodeLuaStringContent(String.raw`\1\12\1234\255`), '\x01\x0c{4\xff');
    assert.throws(() => decodeLuaStringContent('trailing\\'), /Unterminated/);
    assert.throws(() => decodeLuaStringContent(String.raw`\256`), /byte range/);
    assert.throws(() => decodeLuaStringContent(String.raw`\q`), /Unsupported/);
  });

  it('restores ordered placeholders and literal percents independently', () => {
    assert.equal(restorePlaceholders('100% %%s %n', []), '100% %%s %n');
    assert.equal(restorePlaceholders('100%% %%s %s %s', ['{entity}', '{name}']), '100% %s {entity} {name}');
    assert.equal(restorePlaceholders('%s %s', ['{name}', '{name}']), '{name} {name}');
    assert.throws(() => restorePlaceholders('%s', Array(6).fill('x')), /Too many/);
    for (const format of ['%n', '%', '%s %s']) assert.throws(() => restorePlaceholders(format, ['x']), /Unsupported or unbound/);
    assert.throws(() => restorePlaceholders('literal', ['x']), /Unused/);
  });
});
