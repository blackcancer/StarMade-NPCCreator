/** Test-only compiler evidence profiles. No game source is a runtime input. */
export function selectLuaJCompilerProfile({ game, jme, jse }) {
  if (game !== '0aaac82a1ffd335d1dbcba9a6b13a08b333441603ad48f739285874a91728f6f' ||
      jme !== '5562b043ca79d81a6be4618387137767dded40b305530374441ac6deaf7735cf') {
    throw new Error('UNQUALIFIED_LUAJ_RUNTIME_PROFILE');
  }
  if (jse === '884bb8a29c08152530547fb9e2a32e1c9ef02942e0e95c2f9b52ff9832a19e77') {
    return Object.freeze({ id: 'starmade-0.304.7-luaj-3.0', createLocalLimit: 200,
      excessCreateLocalDiagnostic: /LuaError: load generated-text\.lua: java\.lang\.NullPointerException: Cannot invoke "org\.luaj\.vm2\.compiler\.LuaC\.pushfstring\(String\)" because "this\.L" is null/ });
  }
  if (jse === '5af786ddacc35587eeaf9a82b7639e6d1259bfdaf9718ba2bd7be90601decfa5') {
    return Object.freeze({ id: 'starmade-0.304.7-luaj-3.0.2', createLocalLimit: 200,
      excessCreateLocalDiagnostic: /LuaError: load generated-text\.lua: java\.lang\.NullPointerException: Cannot invoke "org\.luaj\.vm2\.compiler\.LuaC\$CompileState\.pushfstring\(String\)" because "this\.L" is null/ });
  }
  throw new Error('UNQUALIFIED_LUAJ_RUNTIME_PROFILE');
}
