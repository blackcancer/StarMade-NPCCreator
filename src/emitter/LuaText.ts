/**
 * @fileoverview Shared Lua literals and StarMade dialog text expressions.
 *
 * Editor text is plain text with six recognized placeholder names. Literal
 * percent signs are protected from the native Java formatter; generated `%s`
 * conversions correspond one-to-one with placeholder occurrences. No Java
 * checkout or installed runtime is required to use this module.
 */
import { validateLuaIdentifier } from '../core/HookContract.js';

const placeholderGetters = {
  name: 'getConverationParterName()',
  partner: 'getConverationPartnerAffinity()',
  faction: 'getConverationPartnerFactionName()',
  owner: 'getConverationPartnerOwnerName()',
  self: 'getOwnName()',
  entity: 'getEntity():getName()',
} as const;
export type PlaceholderName = keyof typeof placeholderGetters;
interface TextTokens { format: string; placeholders: PlaceholderName[] }
const nativeTextPattern = /%|\{(name|partner|faction|owner|self|entity)\}/g;

/** Inspect native substitution occurrences without applying the formatter's arity limit. */
export function nativeTextPlaceholders(text: string): PlaceholderName[] {
  if (typeof text !== 'string') throw new TypeError('Dialog text must be a string');
  return [...text.matchAll(nativeTextPattern)].flatMap(match => match[1] ? [match[1] as PlaceholderName] : []);
}

// Native overloads accept one through six Objects, including the format text.
const maximumPlaceholderValues = 5;

/** Tokenize once so format conversions and arguments cannot disagree. */
function tokenize(text: string): TextTokens {
  if (typeof text !== 'string') throw new TypeError('Dialog text must be a string');
  const placeholders: PlaceholderName[] = [];
  const format = text.replace(nativeTextPattern, (token, name: PlaceholderName) => {
    if (token === '%') return '%%';
    placeholders.push(name);
    if (placeholders.length > maximumPlaceholderValues) {
      throw new RangeError('StarMade format accepts at most 5 placeholder values after the text argument');
    }
    return '%s';
  });
  // A one-element native message bypasses String.format entirely.
  return { format: placeholders.length === 0 ? text : format, placeholders };
}

/** Keep receiver substitution separate from user text and placeholder syntax. */
function argumentsFor(placeholders: PlaceholderName[], receiver: string): string[] {
  return placeholders.map((name) => `${receiver}:${placeholderGetters[name]}`);
}

/**
 * Encode a value as one double-quoted Lua literal.
 *
 * Null and undefined become the empty string; other values use String(value).
 * C0 controls and DEL use exactly three decimal digits, preventing following
 * digits from extending an escape. Unicode text is otherwise preserved.
 * @param value Value to encode; never interpreted as Lua source.
 * @returns A quoted literal with no raw ASCII control characters.
 * @throws If caller-provided string conversion throws.
 * @example luaStringLiteral('line\n2') // '"line\\0102"'
 */
export function luaStringLiteral(value: unknown): string {
  const escaped = String(value ?? '').replace(/[\\"\x00-\x1f\x7f]/g, (character) => {
    if (character === '\\') return '\\\\';
    if (character === '"') return '\\"';
    return '\\' + character.charCodeAt(0).toString(10).padStart(3, '0');
  });
  return `"${escaped}"`;
}

/**
 * Convert supported placeholders into ordered Java `%s` conversions.
 * Unknown placeholders remain literal. Percent signs are doubled only when
 * substitutions trigger the native formatter; plain messages pass through.
 * @param text Plain editor text, with at most five recognized occurrences.
 * @returns Unquoted native format text; use luaStringLiteral before Lua emission.
 * @throws {TypeError} For non-string text.
 * @throws {RangeError} When more than five placeholder values are required.
 * @example resolvePlaceholders('100% {name} {name}') // '100%% %s %s'
 */
export function resolvePlaceholders(text: string): string {
  return tokenize(text).format;
}

/**
 * Build getter expressions in occurrence order, retaining repeated placeholders.
 * @param text Plain editor text, with at most five recognized occurrences.
 * @returns New argument array using the default `dialogObject` receiver.
 * @throws {TypeError} For non-string text.
 * @throws {RangeError} When the native overload limit would be exceeded.
 * @example formatArgs('{self}') // ['dialogObject:getOwnName()']
 */
export function formatArgs(text: string): string[] {
  return argumentsFor(tokenize(text).placeholders, 'dialogObject');
}

/**
 * Emit one native format call with a safely quoted template and ordered getters.
 * @param text Plain editor text; raw Java formatting directives stay literal.
 * @param receiver Lua identifier used for both format() and placeholder getters.
 * @returns A Lua expression that supplies the text and zero through five values.
 * @throws {TypeError} For non-string text.
 * @throws {RangeError} When the native overload limit would be exceeded.
 * @throws {Error} If receiver is not a valid, non-keyword Lua identifier.
 * @example textExpr('{self}', 'npc') // 'npc:format("%s", npc:getOwnName())'
 */
export function textExpr(text: string, receiver = 'dialogObject'): string {
  validateLuaIdentifier(receiver);
  // Native TextEntry logging crashes on a raw empty template. A nonempty
  // format with one empty argument renders exactly empty without that crash.
  if (text === '') return `${receiver}:format("%s", "")`;
  const tokens = tokenize(text);
  const args = argumentsFor(tokens.placeholders, receiver);
  const argumentsSuffix = args.length === 0 ? '' : ', ' + args.join(', ');
  return `${receiver}:format(${luaStringLiteral(tokens.format)}${argumentsSuffix})`;
}

/** Preserve comment text using a delimiter that cannot be closed by its content. */
export function luaLongComment(content: string): string {
  let equals = '';
  while (content.includes(']' + equals + ']')) equals += '=';
  return `--[${equals}[\n${content}\n--]${equals}]`;
}

/** Decode short-string content in one pass, preserving escaped backslashes. */
export function decodeLuaStringContent(content: string): string {
  const escapes: Record<string, string> = {
    a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v',
    '\\': '\\', '"': '"', "'": "'", '\n': '\n', '\r': '\n', '\r\n': '\n',
  };
  return content.replace(/\\(\d{1,3}|\r\n|[\s\S])|\\$/g, (_token, escape: string | undefined) => {
    if (escape === undefined) throw new Error('Unterminated Lua string escape');
    if (/^\d/.test(escape)) {
      const code = Number(escape);
      if (code > 255) throw new Error('Lua decimal escape is outside the byte range');
      return String.fromCharCode(code);
    }
    if (!Object.hasOwn(escapes, escape)) throw new Error('Unsupported Lua string escape: ' + escape);
    return escapes[escape];
  });
}

/** Restore generated placeholders without confusing literal %%s with a slot. */
export function restorePlaceholders(format: string, substitutions: readonly string[]): string {
  if (substitutions.length === 0) return format;
  if (substitutions.length > maximumPlaceholderValues) throw new RangeError('Too many native format arguments');
  let index = 0;
  const text = format.replace(/%([\s\S])|%$/g, (_token, conversion: string | undefined) => {
    if (conversion === '%') return '%';
    if (conversion !== 's' || index >= substitutions.length) throw new Error('Unsupported or unbound native format conversion');
    return substitutions[index++];
  });
  if (index !== substitutions.length) throw new Error('Unused native format arguments');
  return text;
}
