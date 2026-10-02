/** @fileoverview Closed SQL mutations use the shared compiler; legacy source remains explicitly separate. */
import { createDialoguePersistentMutationHook, decodeDialoguePersistentMutation, DIALOGUE_PERSISTENT_MUTATIONS } from '../../../src/core/DialoguePersistentMutations.ts';
import { luaStringLiteral, decodeLuaStringContent } from '../../../src/emitter/LuaText.ts';
import { readBlockData, attachVarRefInput } from './helpers.js';
import { persistentNumber } from './persistentConditions.js';

const byBlock = new Map(Object.values(DIALOGUE_PERSISTENT_MUTATIONS).map(row => [row.ui.block, row.kind]));
export const PERSISTENT_MUTATION_BLOCKS = new Set(byBlock.keys());

/** Parse exactly one literal, never an expression, function call or executable chunk. */
export function mutationLiteral(value) {
  if (value === 'nil') return null;
  if (value === 'true' || value === 'false') return value === 'true';
  const number = persistentNumber(value);
  if (typeof number === 'number') return number;
  if (typeof value === 'string' && /^(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')$/s.test(value)) return decodeLuaStringContent(value.slice(1, -1));
  throw new Error('PERSISTENT_LITERAL_REQUIRED');
}

/** Convert the displayed decimal seconds exactly; never round away sub-millisecond input. */
export function cooldownMilliseconds(value) {
  const seconds = persistentNumber(value);
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return seconds;
  const [mantissa, exponent = '0'] = String(seconds).toLowerCase().split('e');
  // Shift the decimal exponent, not the binary floating-point significand.
  // The shared decoder still rejects fractional, infinite and out-of-range milliseconds.
  return Number(`${mantissa}e${Number(exponent) + 3}`);
}

/** Field modes are explicit; connected runtime values are not mistaken for constants. */
export function readPersistentMutationBlock(block, state) {
  const kind = byBlock.get(block.type);
  if (!kind || readBlockData(block).persistenceProfile === 'legacy-v1') return null;
  const reference = socket => {
    const child = block.getInputTargetBlock(socket);
    if (!child) return undefined;
    if (!state || child.type !== 'npc_var_ref') throw new Error('PERSISTENT_VARIABLE_REFERENCE_REQUIRED');
    state.visitedBlocks.add(child);
    const name = String(child.getFieldValue('NAME') ?? '').trim();
    return { kind: 'variable', name, scope: state.runtimeVariables.has(name) ? 'conversation' : 'module' };
  };
  const field = name => block.getFieldValue(name), number = name => persistentNumber(field(name));
  let action;
  switch (kind) {
    case 'memory-set': case 'world-set': {
      const bound = kind === 'memory-set' ? reference('VALUE_VAR') : undefined;
      if (bound) { action = { kind, key: field('KEY'), value: bound }; break; }
      const mode = field('MODE') ?? 'text';
      if (!['text', 'number', 'raw'].includes(mode)) throw new Error('INVALID_PERSISTENT_VALUE_MODE');
      const value = mode === 'text' ? field('VALUE') : mode === 'number' ? number('VALUE') : mutationLiteral(field('VALUE'));
      if (mode === 'number' && typeof value !== 'number') throw new Error('INVALID_PERSISTENT_MUTATION: EXPECTED_NUMBER');
      action = { kind, key: field('KEY'), value }; break;
    }
    case 'memory-increment': action = { kind, key: field('KEY'), amount: reference('AMOUNT_VAR') ?? number('AMOUNT') }; break;
    case 'flag-set': action = { kind, flagName: field('FLAG_NAME'), value: field('VALUE') === 'true' ? true : field('VALUE') === 'false' ? false : field('VALUE') }; break;
    case 'reputation-set': action = { kind, npcId: field('NPC_ID'), value: number('VALUE') }; break;
    case 'reputation-add': action = { kind, npcId: field('NPC_ID'), amount: number('DELTA') }; break;
    case 'reputation-reset': action = { kind, npcId: field('NPC_ID') }; break;
    case 'cooldown-set': action = { kind, actionId: field('ACTION_ID'), durationMs: cooldownMilliseconds(field('DURATION_SEC')) }; break;
    case 'cooldown-clear': action = { kind, actionId: field('ACTION_ID') }; break;
    case 'stock-initialize': case 'stock-add': case 'stock-set': action = { kind, shopId: field('SHOP_ID'), typeId: number('ITEM_TYPE'), count: number('QTY') }; break;
    case 'table-set': action = { kind, table: field('TABLE'), column: field('COL'), value: reference('VALUE_VAR') ?? mutationLiteral(field('VALUE')) }; break;
    case 'table-increment': action = { kind, table: field('TABLE'), column: field('COL'), amount: reference('AMOUNT_VAR') ?? number('AMOUNT') }; break;
  }
  const decoded = decodeDialoguePersistentMutation(action);
  if (!decoded.action) throw new Error('INVALID_PERSISTENT_MUTATION: ' + JSON.stringify(decoded.diagnostics), { cause: { diagnostics: decoded.diagnostics } });
  return decoded.action;
}

/** Render the complete semantic scalar, including SQL NULL and false, as editable fields. */
export function persistentMutationBlock(action) {
  const decoded = decodeDialoguePersistentMutation(action);
  if (!decoded.action) throw new Error('INVALID_PERSISTENT_MUTATION');
  action = decoded.action;
  const property = 'value' in action ? 'value' : 'amount' in action ? 'amount' : 'count' in action ? 'count' : 'durationMs' in action ? 'durationMs' : null;
  if (property && action[property] !== null && typeof action[property] === 'object') {
    const socket = { 'memory-set': 'VALUE_VAR', 'memory-increment': 'AMOUNT_VAR', 'table-set': 'VALUE_VAR', 'table-increment': 'AMOUNT_VAR' }[action.kind];
    if (!socket) throw new Error('UNSUPPORTED_EDITOR_MUTATION_REFERENCE');
    const reference = action[property];
    return attachVarRefInput(persistentMutationBlock({ ...action, [property]: 0 }), socket, reference.name);
  }
  const literal = value => value === null ? 'nil' : typeof value === 'string' ? luaStringLiteral(value) : String(value);
  let fields;
  switch (action.kind) {
    case 'memory-set': case 'world-set': fields = { KEY: action.key, MODE: typeof action.value === 'string' ? 'text' : typeof action.value === 'number' ? 'number' : 'raw', VALUE: typeof action.value === 'string' ? action.value : String(action.value) }; break;
    case 'memory-increment': fields = { KEY: action.key, AMOUNT: action.amount }; break;
    case 'flag-set': fields = { FLAG_NAME: action.flagName, VALUE: String(action.value) }; break;
    case 'reputation-set': fields = { NPC_ID: action.npcId, VALUE: action.value }; break;
    case 'reputation-add': fields = { NPC_ID: action.npcId, DELTA: action.amount }; break;
    case 'reputation-reset': fields = { NPC_ID: action.npcId }; break;
    case 'cooldown-set': fields = { ACTION_ID: action.actionId, DURATION_SEC: action.durationMs / 1000 }; break;
    case 'cooldown-clear': fields = { ACTION_ID: action.actionId }; break;
    case 'stock-initialize': case 'stock-add': case 'stock-set': fields = { SHOP_ID: action.shopId, ITEM_TYPE: action.typeId, QTY: action.count }; break;
    case 'table-set': fields = { TABLE: action.table, COL: action.column, VALUE: literal(action.value) }; break;
    case 'table-increment': fields = { TABLE: action.table, COL: action.column, AMOUNT: action.amount }; break;
  }
  return { type: DIALOGUE_PERSISTENT_MUTATIONS[action.kind].ui.block, fields };
}

const captions = {
  'memory-set': ['Saving memory...', 'Memory updated.'], 'memory-increment': ['Updating memory...', 'Memory counter updated.'],
  'flag-set': ['Updating flag...', 'Flag updated.'], 'reputation-set': ['Setting reputation...', 'Reputation set.'],
  'reputation-add': ['Updating reputation...', 'Reputation updated.'], 'reputation-reset': ['Resetting reputation...', 'Reputation reset.'],
  'cooldown-set': ['Starting cooldown...', 'Cooldown started.'], 'cooldown-clear': ['Clearing cooldown...', 'Cooldown cleared.'],
  'stock-initialize': ['Initializing stock...', 'Stock initialized.'], 'stock-add': ['Restocking...', 'Stock restocked.'],
  'stock-set': ['Resetting stock...', 'Stock reset.'], 'world-set': ['Updating world state...', 'World state updated.'],
  'table-set': ['Saving...', 'Saved!'], 'table-increment': ['...', 'Done!'],
};

/** Register owned source and semantic metadata in the caller's compilation state. */
export function genPersistentMutation(block, ctx) {
  // Disabled drafts retain the original commented rendering, without semantic execution.
  if (ctx.disabled) return undefined;
  const action = readPersistentMutationBlock(block, ctx.state);
  if (!action) return undefined;
  const hook = createDialoguePersistentMutationHook(action);
  const flags = { memory: 'usesHsqlMemory', reputation: 'usesReputation', cooldowns: 'usesCooldowns', stock: 'usesShopStock', 'world-state': 'usesWorldState' };
  for (const feature of DIALOGUE_PERSISTENT_MUTATIONS[action.kind].features) ctx.state[flags[feature]] = true;
  ctx.registerHook(hook.funcName, hook.body, { action: hook.action, parameterNames: [] });
  const [wait, success] = captions[action.kind], vn = ctx.makeNode(wait), node = ctx.getNode(vn);
  node.hook = hook.funcName;
  node.action = hook.action;
  node.reactions = [{ code: 0, target: ctx.continueAction(block, vn, block.getFieldValue('SUCCESS') || success) }];
  return vn;
}
