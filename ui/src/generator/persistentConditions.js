/** @fileoverview Literal persistent Blockly observations; no authored Lua or SQL is evaluated. */

/** Numeric UI literals remain invalid values when they contain expressions or coercible junk. */
export function persistentNumber(value) {
  return typeof value === 'string' && /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) ? Number(value) : value;
}
const boolean = value => value === 'true' ? true : value === 'false' ? false : value;

const persistentParents = {
  npc_check_stock: ['npc_cond_stock', 'stock'], npc_check_rep: ['npc_cond_rep', 'reputation'],
  npc_check_cooldown: ['npc_cond_cooldown', 'cooldown'], npc_check_flag_db: ['npc_cond_flag_db', 'flag-db'],
  npc_check_world: ['npc_cond_world', 'world'], npc_quest_require_status: ['npc_cond_quest_status', 'quest-status'],
  npc_quest_require_step: ['npc_cond_quest_step', 'quest-step'],
};
export const PERSISTENT_BRANCH_BLOCKS = new Set(Object.keys(persistentParents));

/** Parent branches and nested expressions share the same closed read decoder. */
export function readPersistentBranchBlock(block) {
  if (!Object.hasOwn(persistentParents, block.type)) return null;
  const [type, origin] = persistentParents[block.type];
  const condition = readPersistentConditionBlock({ type,
    getInputTargetBlock: name => block.getInputTargetBlock(name),
    getFieldValue: name => {
      const value = block.getFieldValue(name);
      if (name === 'OP' && block.type === 'npc_check_world') return typeof value === 'string'
        ? value.replace(/\s*(text|num)$/, ' $1') : value;
      if (name === 'DEFAULT') return type === 'npc_cond_world' && String(block.getFieldValue('OP')).endsWith('text') ? '' : 0;
      return value;
    },
  });
  return condition === null ? null : { condition, origin };
}

/** Recover exact parent fields; unsupported operator/default shapes remain opaque. */
export function persistentBranchBlock(condition, origin) {
  const entry = Object.entries(persistentParents).find(([, pair]) => pair[1] === origin);
  if (!entry) throw new Error('UNSUPPORTED_PERSISTENT_BRANCH_ORIGIN');
  const expression = persistentConditionBlock(condition);
  if (expression.type !== entry[1][0]) throw new Error('UNSUPPORTED_PERSISTENT_BRANCH_SHAPE');
  const fields = { ...expression.fields };
  if (typeof fields.OP === 'string') fields.OP = fields.OP.trim();
  delete fields.DEFAULT;
  return { type: entry[0], fields };
}

/** Read only literal configurations. Connected variables retain their explicit legacy profile. */
export function readPersistentConditionBlock(block) {
  const field = name => block.getFieldValue(name), input = name => block.getInputTargetBlock(name);
  const types = new Set(['npc_cond_memory_number', 'npc_cond_memory_text', 'npc_cond_memory_exists',
    'npc_cond_sqlite_value', 'npc_cond_sqlite_number', 'npc_cond_sqlite_text', 'npc_cond_sqlite_exists',
    'npc_cond_flag_db', 'npc_cond_quest_status', 'npc_cond_quest_step', 'npc_cond_rep',
    'npc_cond_cooldown', 'npc_cond_cooldown_remaining', 'npc_cond_stock', 'npc_cond_world']);
  if (!types.has(block.type) || input('VALUE_VAR') || input('DEFAULT_VAR')) return null;
  const rawOperator = field('OP');
  let read, operator = typeof rawOperator === 'string' ? rawOperator.trim() : rawOperator, value = field('VALUE');
  switch (block.type) {
    case 'npc_cond_memory_number':
      read = { kind: 'memory-number', key: field('KEY'), defaultValue: persistentNumber(field('DEFAULT')) }; value = persistentNumber(value); break;
    case 'npc_cond_memory_text':
      read = { kind: 'memory-text', key: field('KEY'), defaultValue: field('DEFAULT') }; break;
    case 'npc_cond_memory_exists':
      read = { kind: 'memory-exists', key: field('KEY') }; operator = '=='; value = boolean(field('EXPECT')); break;
    case 'npc_cond_sqlite_number': case 'npc_cond_sqlite_value':
      read = { kind: 'table-number', table: field('TABLE'), column: field('COL'), defaultValue: persistentNumber(field('DEFAULT')) }; value = persistentNumber(value); break;
    case 'npc_cond_sqlite_text':
      read = { kind: 'table-text', table: field('TABLE'), column: field('COL'), defaultValue: field('DEFAULT') }; break;
    case 'npc_cond_sqlite_exists':
      read = { kind: 'table-exists', table: field('TABLE') }; operator = '=='; value = boolean(field('EXPECT')); break;
    case 'npc_cond_flag_db':
      read = { kind: 'flag', flagName: field('FLAG_NAME') }; operator = '=='; value = boolean(value); break;
    case 'npc_cond_quest_status':
      read = { kind: 'quest-status', questId: field('QUEST_ID') }; operator = '=='; value = field('STATUS'); break;
    case 'npc_cond_quest_step':
      read = { kind: 'quest-step', questId: field('QUEST_ID') }; value = persistentNumber(field('STEP')); break;
    case 'npc_cond_rep':
      read = { kind: 'reputation', npcId: field('NPC_ID') }; value = persistentNumber(value); break;
    case 'npc_cond_cooldown':
      read = { kind: 'cooldown-active', actionId: field('ACTION_ID') }; operator = '==';
      value = field('STATE') === 'active' ? true : field('STATE') === 'expired' ? false : field('STATE'); break;
    case 'npc_cond_cooldown_remaining':
      read = { kind: 'cooldown-remaining', actionId: field('ACTION_ID') }; value = persistentNumber(value); break;
    case 'npc_cond_stock':
      read = { kind: 'stock', shopId: field('SHOP_ID'), typeId: persistentNumber(field('ITEM_TYPE')) }; value = persistentNumber(value); break;
    case 'npc_cond_world': {
      const op = field('OP');
      if (typeof op !== 'string' || !/^\S+ (?:text|num)$/.test(op)) throw new Error('INVALID_PERSISTENT_WORLD_OPERATOR');
      const text = op.endsWith('text'); operator = op.split(' ')[0];
      read = { kind: text ? 'world-text' : 'world-number', key: field('KEY'),
        defaultValue: text ? field('DEFAULT') ?? '' : persistentNumber(field('DEFAULT') || 0) };
      value = text ? value : persistentNumber(value); break;
    }
  }
  return { kind: 'persistent', read, operator, value };
}

/** Convert exact editor-representable shapes only; unsupported operators/statuses never silently change. */
export function persistentConditionBlock(condition) {
  const { read, operator, value } = condition;
  const numeric = (type, fields) => {
    const allowed = type === 'npc_cond_memory_number' || type === 'npc_cond_sqlite_number' || type === 'npc_cond_cooldown_remaining'
      ? ['==', '~=', '<', '<=', '>', '>='] : ['==', '<', '<=', '>', '>='];
    if (!allowed.includes(operator)) throw new Error('UNSUPPORTED_PERSISTENT_CONDITION_EDITOR_SHAPE');
    return { type, fields: { ...fields, OP: operator === '>' ? ' >' : operator, VALUE: value } };
  };
  const text = (type, fields) => {
    if (operator !== '==' && operator !== '~=') throw new Error('UNSUPPORTED_PERSISTENT_CONDITION_EDITOR_SHAPE');
    return { type, fields: { ...fields, OP: operator, VALUE: value } };
  };
  const equality = () => {
    if (operator !== '==') throw new Error('UNSUPPORTED_PERSISTENT_CONDITION_EDITOR_SHAPE');
  };
  switch (read.kind) {
    case 'memory-number': return numeric('npc_cond_memory_number', { KEY: read.key, DEFAULT: read.defaultValue });
    case 'memory-text': return text('npc_cond_memory_text', { KEY: read.key, DEFAULT: read.defaultValue });
    case 'memory-exists': equality(); return { type: 'npc_cond_memory_exists', fields: { KEY: read.key, EXPECT: String(value) } };
    case 'flag': equality(); return { type: 'npc_cond_flag_db', fields: { FLAG_NAME: read.flagName, VALUE: String(value) } };
    case 'quest-status':
      equality(); if (!['none', 'active', 'complete', 'failed'].includes(value)) throw new Error('UNSUPPORTED_PERSISTENT_CONDITION_EDITOR_SHAPE');
      return { type: 'npc_cond_quest_status', fields: { QUEST_ID: read.questId, STATUS: value } };
    case 'quest-step': {
      const result = numeric('npc_cond_quest_step', { QUEST_ID: read.questId });
      result.fields.STEP = result.fields.VALUE; delete result.fields.VALUE; return result;
    }
    case 'reputation': return numeric('npc_cond_rep', { NPC_ID: read.npcId });
    case 'cooldown-active': equality(); return { type: 'npc_cond_cooldown', fields: { ACTION_ID: read.actionId, STATE: value ? 'active' : 'expired' } };
    case 'cooldown-remaining': return numeric('npc_cond_cooldown_remaining', { ACTION_ID: read.actionId });
    case 'stock': return numeric('npc_cond_stock', { SHOP_ID: read.shopId, ITEM_TYPE: read.typeId });
    case 'world-number': case 'world-text': {
      const suffix = read.kind === 'world-number' ? 'num' : 'text';
      if (!(suffix === 'num' ? ['==', '>=', '>'] : ['==', '~=']).includes(operator)) throw new Error('UNSUPPORTED_PERSISTENT_CONDITION_EDITOR_SHAPE');
      return { type: 'npc_cond_world', fields: { KEY: read.key, DEFAULT: String(read.defaultValue), OP: operator + ' ' + suffix, VALUE: String(value) } };
    }
    case 'table-number': return numeric('npc_cond_sqlite_number', { TABLE: read.table, COL: read.column, DEFAULT: read.defaultValue });
    case 'table-text': return text('npc_cond_sqlite_text', { TABLE: read.table, COL: read.column, DEFAULT: read.defaultValue });
    case 'table-exists': equality(); return { type: 'npc_cond_sqlite_exists', fields: { TABLE: read.table, EXPECT: String(value) } };
  }
}
