import assert from 'node:assert/strict';
import { readCallArguments, decodeStringExpression, extractDialogText } from '../ui/src/parser/lua-text.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';



import { textExpr } from '../src/emitter/LuaText.js';
import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }


describe('Generated Lua text import', () => {
  it('isolates format arguments from outer constructor duration and choice syntax', () => {
    assert.deepEqual(readCallArguments('( )'), []);
    assert.deepEqual(readCallArguments('(a, fn(1, 2), {x, y}, t[2]) trailing'), ['a', 'fn(1, 2)', '{x, y}', 't[2]']);
    assert.deepEqual(readCallArguments(String.raw`("a\"),b", 'x\'y', "\\",)`), [String.raw`"a\"),b"`, String.raw`'x\'y'`, String.raw`"\\"`, '']);
    assert.throws(() => readCallArguments('not a call'), /opening/);
    assert.throws(() => readCallArguments('(]'), /Mismatched/);
    for (const source of ['(', '(a', '("x', '(fn()']) assert.throws(() => readCallArguments(source), /Unterminated/);
    assert.equal(extractDialogText('local entry = luajava.newInstance(TextEntry, dialogObject:format("%s %% %n"), 2000)'), '%s %% %n');
  });

  it('decodes literals and literal concatenations without evaluating expressions', () => {
    assert.equal(decodeStringExpression(String.raw` "a\010" .. 'b\"' .. "\\n" `), 'a\nb"\\n');
    for (const expression of ['dangerous()', '"safe" .. dangerous()', '"safe" + "unsafe"', '']) assert.throws(() => decodeStringExpression(expression), /Unsupported/);
    assert.equal(extractDialogText('local entry = luajava.newInstance(TextEntry, "direct\\010text", 2000)'), 'direct\ntext');
    assert.equal(extractDialogText("entry:add(target, 'raw label')"), 'raw label');
    assert.throws(() => extractDialogText('entry:add(target)'), /Missing direct dialog text/);
    assert.equal(extractDialogText('unrecognized'), '');
  });

  it('restores every getter, repetitions, constants and literal percent signs', () => {
    assert.equal(extractDialogText('dialogObject:format("%s", "")'), '');
    assert.equal(extractDialogText("dialogObject:format('%s', '')"), '');
    assert.throws(() => extractDialogText('dialogObject:format("%s", "", 1)'), /Unsupported dialog text argument/);
    for (const text of ['{name}', '{partner}', '{faction}', '{owner}', '{self}', '{entity}', '{entity} {name} {entity}', '100% %s {name} %%']) {
      assert.equal(extractDialogText(textExpr(text)), text);
    }
    assert.equal(extractDialogText('dialogObject:format("%s %s", price, -2.5)', { price: 42 }), '42 -2.5');
    assert.throws(() => extractDialogText('dialogObject:format()'), /text argument/);
    for (const expression of ['dialogObject:unknown()', 'missing', 'os.execute("unsafe")']) {
      assert.throws(() => extractDialogText('dialogObject:format("%s", ' + expression + ')'), /Unsupported dialog text argument/);
    }
  });

  it('preserves real generated greeting text and choice labels after import', () => {
    for (const text of ['', '100% %s %n', '100% {entity} {name} {entity}', '"quotes"\\n\\path\r\n\0\u0001123\u007f 漢😀', 'unbalanced ( -- literal comment', 'unbalanced ) and \\"quote"']) {
      resetState();
      generationContext.state.rootVar = generationContext.makeNode(text, 2000);
      const target = generationContext.makeNode('Target', 2000);
      generationContext.getNode(generationContext.state.rootVar).choices.push({ targetVarName: target, label: text });
      const parsed = parseLuaToBlocklyState(generationContext.emitLua('text-round-trip')).blocks.blocks[0];
      assert.equal(parsed.fields.TEXT, text);
      assert.equal(parsed.inputs.CHOICES.block.fields.LABEL, text);
    }
  });
});
