/** @fileoverview Restricted HSQLDB schema grammar; raw SQL is not a schema definition. */

/** Normalize and quote one ASCII identifier; reject qualified names and SQL fragments. */
export function sqlIdentifier(value: string): string {
  if (typeof value !== 'string' || value.length > 128 || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new Error('INVALID_SQL_IDENTIFIER: ' + String(value));
  }
  // Preserve the identity of existing unquoted HSQLDB names.
  return '"' + value.toUpperCase() + '"';
}

/** Validate one supported type/constraint list and normalize HSQLDB DEFAULT ordering. */
export function columnDefinition(value: string): string {
  const match = /^(TEXT|LONGVARCHAR|INTEGER|BIGINT|SMALLINT|TINYINT|BOOLEAN|REAL|DOUBLE|VARCHAR\([1-9][0-9]{0,5}\))(\s+(?:NOT NULL|PRIMARY KEY|UNIQUE|DEFAULT\s+(?:NULL|TRUE|FALSE|-?\d+(?:\.\d+)?|'(?:[^']|'')*')))*$/i;
  if (typeof value !== 'string' || !match.test(value.trim())) throw new Error('INVALID_SQL_COLUMN_DEFINITION');
  const definition = value.trim().replace(/^TEXT\b/i, 'LONGVARCHAR');
  const literal = /DEFAULT\s+(?:NULL|TRUE|FALSE|-?\d+(?:\.\d+)?|'(?:[^']|'')*')/i.exec(definition);
  if (!literal) return definition;
  const withoutDefault = definition.replace(literal[0], '').trim().replace(/\s+/g, ' ');
  const [type, ...constraints] = withoutDefault.split(' ');
  // The installed HSQLDB requires DEFAULT before NOT NULL / key constraints.
  return [type, literal[0], ...constraints].join(' ');
}

/** Parse commas only outside SQL string literals and size/key parentheses. */
export function schemaColumns(source: string): string {
  if (typeof source !== 'string' || source.length > 16384) throw new Error('INVALID_SQL_SCHEMA');
  const parts: string[] = [];
  let start = 0, depth = 0, quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === "'") {
      if (quoted && source[i + 1] === "'") i++;
      else quoted = !quoted;
    } else if (!quoted) {
      if (char === '(') depth++;
      if (char === ')') depth--;
      if (depth < 0 || depth > 1) throw new Error('INVALID_SQL_SCHEMA');
      if (char === ',' && depth === 0) { parts.push(source.slice(start, i)); start = i + 1; }
    }
  }
  if (quoted || depth !== 0) throw new Error('INVALID_SQL_SCHEMA');
  parts.push(source.slice(start));
  const names = new Set<string>();
  const keys: string[] = [];
  const columns = parts.map(part => {
    const primary = /^\s*PRIMARY KEY\s*\(([^)]+)\)\s*$/i.exec(part);
    if (primary) {
      const refs = primary[1].split(',').map(name => sqlIdentifier(name.trim()));
      keys.push(...refs);
      return 'PRIMARY KEY (' + refs.join(', ') + ')';
    }
    const column = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s+(.+?)\s*$/s.exec(part);
    if (!column) throw new Error('INVALID_SQL_SCHEMA');
    const name = sqlIdentifier(column[1]);
    if (names.has(name)) throw new Error('DUPLICATE_SQL_COLUMN');
    names.add(name);
    return name + ' ' + columnDefinition(column[2]);
  });
  if (names.size === 0 || keys.some(key => !names.has(key))) throw new Error('INVALID_SQL_PRIMARY_KEY');
  return columns.join(', ');
}
