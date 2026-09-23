/** Read generated text expressions without evaluating imported Lua. */
import { decodeLuaStringContent, restorePlaceholders } from '../../../src/emitter/LuaText.ts';

const closing = { '(': ')', '[': ']', '{': '}' };
const placeholders = {
  getConverationParterName: '{name}', getConverationPartnerAffinity: '{partner}',
  getConverationPartnerFactionName: '{faction}', getConverationPartnerOwnerName: '{owner}',
  getOwnName: '{self}', getName: '{entity}',
};

/** Read exactly one parenthesized call, excluding later constructor arguments. */
export function readCallArguments(source) {
  if (source[0] !== '(') throw new Error('Expected a Lua call opening parenthesis');
  const stack = [')'];
  const args = [];
  let current = '', quote = '', escaped = false;
  for (const character of source.slice(1)) {
    if (quote) {
      current += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === quote) quote = '';
      continue;
    }
    if (character === '"' || character === "'") quote = character;
    else if (Object.hasOwn(closing, character)) stack.push(closing[character]);
    else if (')]}'.includes(character)) {
      if (stack.pop() !== character) throw new Error('Mismatched Lua call delimiter');
      if (stack.length === 0) {
        if (current.trim() || args.length) args.push(current.trim());
        return args;
      }
    } else if (character === ',' && stack.length === 1) {
      args.push(current.trim());
      current = '';
      continue;
    }
    current += character;
  }
  throw new Error('Unterminated Lua call');
}

/** Accept quoted literals and their concatenations, never executable expressions. */
export function decodeStringExpression(expression) {
  let rest = expression.trim();
  let decoded = '';
  while (true) {
    const literal = /^("(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*')/.exec(rest);
    if (!literal) throw new Error('Unsupported dialog text expression');
    decoded += decodeLuaStringContent(literal[0].slice(1, -1));
    rest = rest.slice(literal[0].length).trim();
    if (!rest) return decoded;
    if (!rest.startsWith('..')) throw new Error('Unsupported dialog text concatenation');
    rest = rest.slice(2).trim();
  }
}

export function extractDialogText(line, constants = {}) {
  const format = /dialogObject:format\s*\(/.exec(line);
  if (format) {
    const args = readCallArguments(line.slice(format.index + format[0].length - 1));
    if (args.length === 0) throw new Error('Native format requires a text argument');
    const text = decodeStringExpression(args[0]);
    if (text === '%s' && args.length === 2 && /^(?:""|'')$/.test(args[1])) return '';
    const substitutions = args.slice(1).map(argument => {
      const getter = /^dialogObject:(?:getEntity\(\):)?(\w+)\(\)$/.exec(argument.replace(/\s/g, ''));
      if (getter && Object.hasOwn(placeholders, getter[1])) return placeholders[getter[1]];
      if (Object.hasOwn(constants, argument)) return String(constants[argument]);
      if (/^-?\d+(?:\.\d+)?$/.test(argument)) return argument;
      throw new Error('Unsupported dialog text argument: ' + argument);
    });
    return restorePlaceholders(text, substitutions);
  }
  const direct = /(?:newInstance|:add)\s*\(/.exec(line);
  if (!direct) return '';
  const args = readCallArguments(line.slice(direct.index + direct[0].length - 1));
  if (args.length < 2) throw new Error('Missing direct dialog text argument');
  return decodeStringExpression(args[1]);
}
