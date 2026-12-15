import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectLuaJCompilerProfile } from '../../runtime/compatibility/luaj-runtime-profile.mjs';

const game = '0aaac82a1ffd335d1dbcba9a6b13a08b333441603ad48f739285874a91728f6f';
const current = 'f1053e91cce98f53d801be43eaad09e00d3dcdbf13d5d0a03c6cd16b915060dc';
const jme = '5562b043ca79d81a6be4618387137767dded40b305530374441ac6deaf7735cf';
const original = '884bb8a29c08152530547fb9e2a32e1c9ef02942e0e95c2f9b52ff9832a19e77';
const updated = '5af786ddacc35587eeaf9a82b7639e6d1259bfdaf9718ba2bd7be90601decfa5';
const oldError = 'org.luaj.vm2.LuaError: load generated-text.lua: java.lang.NullPointerException: Cannot invoke "org.luaj.vm2.compiler.LuaC.pushfstring(String)" because "this.L" is null';
const newError = 'org.luaj.vm2.LuaError: load generated-text.lua: java.lang.NullPointerException: Cannot invoke "org.luaj.vm2.compiler.LuaC$CompileState.pushfstring(String)" because "this.L" is null';

test('compiler limit diagnostic belongs to immutable runtime bytes, not a filename or generic failure', () => {
  for (const [gameHash, jse, id, own, other] of [[game, original, 'starmade-0.304.7-luaj-3.0', oldError, newError],
    [game, updated, 'starmade-0.304.7-luaj-3.0.2', newError, oldError],
    [current, updated, 'starmade-0.305.11-luaj-jme-3.0', oldError, newError]]) {
    const profile = selectLuaJCompilerProfile({ game: gameHash, jme, jse });
    assert.equal(profile.id, id);
    assert.equal(Object.isFrozen(profile), true);
    assert.equal(profile.createLocalLimit, 200);
    assert.match(own, profile.excessCreateLocalDiagnostic);
    for (const failure of [other, 'java.lang.NullPointerException', 'LuaError: load generated-text.lua: syntax error',
      newError.replace('generated-text.lua', 'other.lua'), newError.replace('pushfstring(String)', 'other(String)')]) {
      assert.doesNotMatch(failure, profile.excessCreateLocalDiagnostic);
    }
  }
});

test('unknown game, JME or JSE bytes have no accepted compiler diagnostic', () => {
  assert.throws(() => selectLuaJCompilerProfile({ game: current, jme, jse: original }), /UNQUALIFIED_LUAJ_RUNTIME_PROFILE/);
  for (const field of ['game', 'jme', 'jse']) {
    for (const value of ['', 'unknown', undefined, updated.toUpperCase()]) {
      assert.throws(() => selectLuaJCompilerProfile({ game, jme, jse: updated, [field]: value }), /UNQUALIFIED_LUAJ_RUNTIME_PROFILE/);
    }
  }
});
