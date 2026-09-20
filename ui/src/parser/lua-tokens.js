/** @fileoverview Bounded lexical comparison, never Lua execution or evaluation. */
import { RUNTIME_VALUE_CONTEXT } from '../../../src/emitter/RuntimeVariables.ts';

/** Tokenize code while retaining literal bytes and ignoring only whitespace/comments. */
function scanLua(source) {
  const tokens = [], pattern = /--|["']|\[(=*)\[|[A-Za-z_]\w*|\d+(?:\.\d+)?|\S/g;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    const value = match[0], start = match.index;
    if (value === '--' || match[1] !== undefined) {
      const opening = value === '--' ? /^\[(=*)\[/.exec(source.slice(pattern.lastIndex)) : match;
      if (opening) {
        const closing = ']' + opening[1] + ']';
        const end = source.indexOf(closing, pattern.lastIndex + (value === '--' ? opening[0].length : 0));
        if (end < 0) throw new Error('Unterminated Lua long string or comment');
        pattern.lastIndex = end + closing.length;
      } else if (value === '--') {
        const newline = source.indexOf('\n', pattern.lastIndex);
        pattern.lastIndex = newline < 0 ? source.length : newline + 1;
      }
    } else if (value === '"' || value === "'") {
      let end = pattern.lastIndex;
      while (end < source.length && source[end] !== value) end += source[end] === '\\' ? 2 : 1;
      if (end >= source.length) throw new Error('Unterminated Lua quoted string');
      pattern.lastIndex = end + 1;
    }
    tokens.push({ value: source.slice(start, pattern.lastIndex), start, end: pattern.lastIndex, comment: value === '--' });
  }
  return tokens;
}

export function luaTokens(source) {
  return scanLua(source).filter(token => !token.comment).map(token => token.value);
}

/** Hide ordinary long comments before line parsing, without changing line positions. */
export function maskLuaLongComments(source) {
  let cursor = 0, result = '';
  for (const token of scanLua(source)) {
    if (!token.comment || !/^--\[(=*)\[/.test(token.value) || token.value.startsWith('--[[ DISABLED\n')) continue;
    result += source.slice(cursor, token.start) + token.value.replace(/[^\r\n]/g, ' ');
    cursor = token.end;
  }
  return result + source.slice(cursor);
}

/** Detect executable suffixes after a call that the structural parser recognizes. */
export function isCompleteLuaCall(source) {
  const tokens = luaTokens(source);
  let depth = 0;
  for (let index = tokens.indexOf('('); index >= 0 && index < tokens.length; index++) {
    if (tokens[index] === '(') depth++;
    if (tokens[index] === ')' && --depth === 0) {
      return index === tokens.length - 1 || index === tokens.length - 2 && tokens[index + 1] === ';';
    }
  }
  return false;
}

const setupStatements = [
  'local dSys = luajava.newInstance("org.schema.game.common.data.player.dialog.DialogSystem", dialogObject)',
  'local factory = dSys:getFactory(bindings)',
  'local TextEntry = "org.schema.game.common.data.player.dialog.TextEntry"',
  'local HookLua = "org.schema.game.common.data.player.dialog.DialogTextEntryHookLua"',
  RUNTIME_VALUE_CONTEXT,
  'dSys:add(factory)', 'return dSys', 'return factory',
].map(statement => JSON.stringify(luaTokens(statement)));

/** Only exact known scaffolding can disappear without a conversion diagnostic. */
export function isImportScaffolding(source) {
  const tokens = luaTokens(source);
  if (tokens.at(-1) === ';') tokens.pop();
  return tokens.length === 0 || setupStatements.includes(JSON.stringify(tokens));
}
