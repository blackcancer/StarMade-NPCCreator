/** @fileoverview Restricted HSQLDB schema grammar; raw SQL is not a schema definition. */

/** Journal names are reserved even in projects that do not activate purchases. */
export const EFFECT_JOURNAL_SCHEMAS = Object.freeze({
  NPC_EFFECT_CONTRACT: 'id INTEGER PRIMARY KEY, version INTEGER NOT NULL',
  NPC_EFFECT_OPERATIONS: 'player VARCHAR(255) NOT NULL, operation_id VARCHAR(1024) NOT NULL, payload LONGVARCHAR NOT NULL, owner VARCHAR(255) NOT NULL, status VARCHAR(32) NOT NULL, phase VARCHAR(64) NOT NULL, PRIMARY KEY(player,operation_id)',
  NPC_EFFECT_LOCKS: 'player VARCHAR(255) PRIMARY KEY, operation_id VARCHAR(1024) NOT NULL, owner VARCHAR(255) NOT NULL',
  NPC_EFFECT_EVENTS: 'player VARCHAR(255) NOT NULL, operation_id VARCHAR(1024) NOT NULL, event_no INTEGER NOT NULL, owner VARCHAR(255) NOT NULL, phase VARCHAR(64) NOT NULL, evidence LONGVARCHAR NOT NULL, PRIMARY KEY(player,operation_id,event_no)',
});

/** Immutable callback bindings keep old dialogue callbacks on their original run. */
export const QUEST_EFFECT_SCHEMAS = Object.freeze({
  NPC_QUEST_CONTRACT: 'id INTEGER PRIMARY KEY, version INTEGER NOT NULL',
  NPC_QUEST_INSTANCES: 'player VARCHAR(255) NOT NULL, quest_id VARCHAR(255) NOT NULL, instance_id VARCHAR(64) NOT NULL, PRIMARY KEY(player,quest_id)',
  NPC_QUEST_INVOCATIONS: 'player VARCHAR(255) NOT NULL, invocation_id VARCHAR(200) NOT NULL, quest_id VARCHAR(255) NOT NULL, instance_id VARCHAR(64) NOT NULL, PRIMARY KEY(player,invocation_id)',
});

/** Structured campaigns are a separate versioned store; legacy step rows are never reinterpreted. */
export const CAMPAIGN_SCHEMAS = Object.freeze({
  NPC_CAMPAIGN_CONTRACT: 'id INTEGER PRIMARY KEY, version INTEGER NOT NULL',
  NPC_CAMPAIGN_DEFINITIONS: 'quest_id VARCHAR(255) PRIMARY KEY, rule_version VARCHAR(64) NOT NULL, descriptor LONGVARCHAR NOT NULL',
  NPC_CAMPAIGN_STATES: 'player VARCHAR(255) NOT NULL, quest_id VARCHAR(255) NOT NULL, rule_version VARCHAR(64) NOT NULL, instance_id VARCHAR(64) NOT NULL, status VARCHAR(32) NOT NULL, stage_id VARCHAR(128), revision BIGINT NOT NULL, closed_at BIGINT, PRIMARY KEY(player,quest_id)',
  NPC_CAMPAIGN_INVOCATIONS: 'player VARCHAR(255) NOT NULL, invocation_id VARCHAR(64) NOT NULL, quest_id VARCHAR(255) NOT NULL, npc_definition_id VARCHAR(128) NOT NULL, attached_instance VARCHAR(64), started_instance VARCHAR(64), PRIMARY KEY(player,invocation_id,quest_id)',
});

/** Reserved built-in tables share one declaration contract with the Lua importer. */
export const PERSISTENCE_TABLE_SCHEMAS = Object.freeze({
  ...EFFECT_JOURNAL_SCHEMAS,
  ...QUEST_EFFECT_SCHEMAS,
  ...CAMPAIGN_SCHEMAS,
  NPC_CREATOR_SCHEMA: 'id INTEGER PRIMARY KEY, version INTEGER NOT NULL, project_id VARCHAR(48) NOT NULL',
  NPC_QUESTS: 'player VARCHAR(255) NOT NULL, quest_id VARCHAR(255) NOT NULL, status VARCHAR(32) NOT NULL DEFAULT \'none\', step INTEGER NOT NULL DEFAULT 0, started_at BIGINT NOT NULL DEFAULT 0, completed_at BIGINT NOT NULL DEFAULT 0, PRIMARY KEY (player, quest_id)',
  NPC_MEMORY: 'player VARCHAR(255) NOT NULL, k VARCHAR(255) NOT NULL, v LONGVARCHAR, PRIMARY KEY(player, k)',
  NPC_REPUTATION: 'player VARCHAR(255) NOT NULL, npc_id VARCHAR(255) NOT NULL, score INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player, npc_id)',
  NPC_COOLDOWNS: 'player VARCHAR(255) NOT NULL, action_id VARCHAR(255) NOT NULL, expires_at BIGINT NOT NULL DEFAULT 0, PRIMARY KEY (player, action_id)',
  NPC_SHOP_STOCK: 'shop_id VARCHAR(255) NOT NULL, item_type INTEGER NOT NULL, quantity INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (shop_id, item_type)',
  NPC_WORLD_STATE: 'key VARCHAR(255) PRIMARY KEY, value LONGVARCHAR',
});

/** Normalize and quote one ASCII identifier; reject qualified names and SQL fragments. */
export function sqlIdentifier(value: string): string {
  if (typeof value !== 'string' || value.length > 128 || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new Error('INVALID_SQL_IDENTIFIER: ' + String(value));
  }
  // Preserve the identity of existing unquoted HSQLDB names.
  return '"' + value.toUpperCase() + '"';
}

/** Accept canonical quoted names, without case-folding a distinct quoted identifier. */
function schemaIdentifier(value: string): string {
  return sqlIdentifier(value.replace(/^"([A-Z_][A-Z0-9_]*)"$/, '$1'));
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
      const refs = primary[1].split(',').map(name => schemaIdentifier(name.trim()));
      keys.push(...refs);
      return 'PRIMARY KEY (' + refs.join(', ') + ')';
    }
    const column = /^\s*("[A-Z_][A-Z0-9_]*"|[A-Za-z_][A-Za-z0-9_]*)\s+(.+?)\s*$/s.exec(part);
    if (!column) throw new Error('INVALID_SQL_SCHEMA');
    const name = schemaIdentifier(column[1]);
    if (names.has(name)) throw new Error('DUPLICATE_SQL_COLUMN');
    names.add(name);
    return name + ' ' + columnDefinition(column[2]);
  });
  if (names.size === 0 || keys.some(key => !names.has(key))) throw new Error('INVALID_SQL_PRIMARY_KEY');
  return columns.join(', ');
}
