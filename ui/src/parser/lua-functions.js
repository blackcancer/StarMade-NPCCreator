/**
 * @fileoverview Locate generated global functions without interpreting Lua.
 * Quoted strings, long strings and ordinary comments are opaque. Canonical
 * column-zero DISABLED hook wrappers retain their editable declarations.
 * A lexical block stack
 * distinguishes nested ends; this is not a general Lua syntax validator.
 */

/**
 * Extract column-zero named global functions and their original body slices.
 * The caller enforces its source-size budget before scanning. Each character is
 * visited a bounded number of times, and imported code is never executed.
 * @param {string} source Bounded Lua source.
 * @param {boolean} [includeLocal=false] Include top-level local declarations when inspecting module constants.
 * @returns {Array<{name:string, parameters:string, body:string, rawBody:string, start:number, end:number}>}
 * @throws {Error} On unfinished literals/comments or mismatched lexical blocks.
 */
export function extractGlobalFunctions(source, includeLocal = false) {
  const tokens = /--|["']|\[(=*)\[|[A-Za-z_]\w*/g;
  const functions = [], stack = [];
  const longEnd = (start, equals, openingLength) => {
    const closing = ']' + equals + ']';
    const end = source.indexOf(closing, start + openingLength);
    if (end < 0) throw new Error('Unterminated Lua long string or comment');
    return end + closing.length;
  };
  let match;
  while ((match = tokens.exec(source)) !== null) {
    const word = match[0], start = match.index;
    if (word === '--') {
      const disabled = stack.length === 0 && (start === 0 || source[start - 1] === '\n')
        && /^--\[(=*)\[ DISABLED\r?\n/.exec(source.slice(start));
      if (disabled) {
        longEnd(start, disabled[1], disabled[0].length);
        tokens.lastIndex = start + disabled[0].length;
        continue;
      }
      const long = /^\[(=*)\[/.exec(source.slice(tokens.lastIndex));
      const newline = source.indexOf('\n', tokens.lastIndex);
      tokens.lastIndex = long ? longEnd(tokens.lastIndex, long[1], long[0].length)
        : newline < 0 ? source.length : newline + 1;
      continue;
    }
    if (word === '"' || word === "'") {
      let cursor = tokens.lastIndex;
      while (cursor < source.length && source[cursor] !== word) {
        cursor += source[cursor] === '\\' ? 2 : 1;
      }
      if (cursor >= source.length) throw new Error('Unterminated Lua quoted string');
      tokens.lastIndex = cursor + 1;
      continue;
    }
    if (word.startsWith('[')) {
      tokens.lastIndex = longEnd(start, match[1], word.length);
      continue;
    }
    if (word === 'function') {
      const lineStart = source.lastIndexOf('\n', start - 1) + 1;
      const local = includeLocal && /^\s*local\s+$/.test(source.slice(lineStart, start));
      const headerStart = local ? lineStart : start;
      const header = stack.length === 0 && (start === 0 || source[start - 1] === '\n' || local)
        ? /^(?:\s*local\s+)?function\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/.exec(source.slice(headerStart)) : null;
      const declaration = header ? { name: header[1], parameters: header[2], start: headerStart, bodyStart: headerStart + header[0].length } : null;
      stack.push({ close: 'end', declaration });
    } else if (word === 'for' || word === 'while') {
      stack.push({ close: 'do' });
    } else if (word === 'do' && stack.at(-1)?.close === 'do') {
      stack.at(-1).close = 'end';
    } else if (word === 'if' || word === 'do' || word === 'repeat') {
      stack.push({ close: word === 'repeat' ? 'until' : 'end' });
    } else if (word === 'end' || word === 'until') {
      const frame = stack.pop();
      if (!frame || frame.close !== word) throw new Error('Mismatched Lua block terminator: ' + word);
      if (frame.declaration) {
        const { name, parameters, start: begin, bodyStart } = frame.declaration;
        const rawBody = source.slice(bodyStart, start);
        functions.push({ name, parameters, start: begin, end: tokens.lastIndex, body: rawBody.trim(), rawBody });
      }
    }
  }
  if (stack.length) throw new Error('Unterminated Lua function or block');
  return functions;
}
