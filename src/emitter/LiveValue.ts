/** Pure contract for existing editor value displays; no Java source dependency. */
import { formatArgs, luaStringLiteral } from './LuaText.js';
import { createDialogueDisplayHook, readDialogueDisplayHook, type DialogueValueRead, type DialogueDisplayTransform } from '../core/DialogueDisplays.js';

export const LIVE_VALUE_DEFAULTS = Object.freeze({
  npc_get_rep: { NPC_ID: 'trading_guild', TEXT: 'Your reputation: %s' },
  npc_get_cooldown_remaining: { ACTION_ID: 'daily_deal', TEXT: 'Come back in %s seconds.' },
  npc_get_stock: { SHOP_ID: 'shop', ITEM_TYPE: 0, TEXT: 'Available stock: %s' },
  npc_get_world: { KEY: 'guild_event_active', DEFAULT: '', TEXT: 'Current event: %s' },
  npc_world_get: { KEY: 'guild_event_active', DEFAULT: '', SUCCESS: 'Current event: %s' },
  npc_get_info: { INFO_TYPE: 'credits', TEXT: '%s' },
  npc_say_value: { VALUE_TYPE: 'credits', TEXT: '%s', MS: 2000 },
});
export type LiveValueType = keyof typeof LIVE_VALUE_DEFAULTS;
export interface LiveValueSpec { type: LiveValueType; fields: Record<string, string | number> }
export const LIVE_VALUE_MARKER = '-- NPCC_LIVE_VALUE_V1 ';

/** Compile replacements once; the final native message has one literal element. */
function liveTextExpression(text: string): string {
  const pieces: string[] = [];
  let cursor = 0;
  for (const match of text.matchAll(/%%|%s|\{(?:name|partner|faction|owner|self|entity)\}/g)) {
    pieces.push(luaStringLiteral(text.slice(cursor, match.index)));
    pieces.push(match[0] === '%%' ? luaStringLiteral('%')
      : match[0] === '%s' ? 'tostring(_value)' : 'tostring(' + formatArgs(match[0])[0] + ')');
    cursor = match.index! + match[0].length;
  }
  pieces.push(luaStringLiteral(text.slice(cursor)));
  return '(' + pieces.join(' .. ') + ')';
}

/** Validate and reconstruct the entire canonical read/display body during import. */
function legacyLiveValueContract(type: string, values: Record<string, unknown>) {
  if (!Object.hasOwn(LIVE_VALUE_DEFAULTS, type)) throw new Error('UNSUPPORTED_LIVE_VALUE_TYPE: ' + type);
  if (values === null || typeof values !== 'object' || Array.isArray(values)) throw new Error('INVALID_LIVE_VALUE_FIELDS');
  const defaults = LIVE_VALUE_DEFAULTS[type as LiveValueType];
  if (Object.keys(values).some(key => !Object.hasOwn(defaults, key))) throw new Error('UNKNOWN_LIVE_VALUE_FIELD');
  const fields: Record<string, string | number> = {};
  for (const [key, fallback] of Object.entries(defaults)) {
    const value = values[key] ?? fallback;
    if (typeof fallback === 'number') {
      if ((typeof value !== 'number' && typeof value !== 'string') || !/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value))) throw new Error('INVALID_LIVE_VALUE_NUMBER: ' + key);
      fields[key] = Number(value);
      if (key === 'ITEM_TYPE' && Number(value) > 32767) throw new Error('INVALID_LIVE_VALUE_ITEM_TYPE');
    } else {
      if (typeof value !== 'string') throw new Error('INVALID_LIVE_VALUE_STRING: ' + key);
      fields[key] = value;
    }
  }
  const spec: LiveValueSpec = { type: type as LiveValueType, fields };
  const text = type === 'npc_world_get' ? String(fields.SUCCESS).replaceAll('{world_val}', '%s') : String(fields.TEXT);
  const ms = Number(fields.MS ?? 2000);
  const body = [LIVE_VALUE_MARKER + JSON.stringify(spec)];
  switch (type) {
    case 'npc_get_rep':
      body.push('local player = _playerKey(dialogObject)', 'local _value = _repGet(player, ' + luaStringLiteral(fields.NPC_ID) + ')'); break;
    case 'npc_get_cooldown_remaining':
      body.push('local player = _playerKey(dialogObject)', 'local _value = math.ceil(_cooldownRemaining(player, ' + luaStringLiteral(fields.ACTION_ID) + ') / 1000)'); break;
    case 'npc_get_stock':
      body.push('local _value = _stockGet(' + luaStringLiteral(fields.SHOP_ID) + ', ' + fields.ITEM_TYPE + ')'); break;
    case 'npc_get_world':
    case 'npc_world_get':
      body.push('local _value = _worldGet(' + luaStringLiteral(fields.KEY) + ', ' + luaStringLiteral(fields.DEFAULT) + ')'); break;
    default: {
      const property = String(fields.INFO_TYPE ?? fields.VALUE_TYPE);
      const expressions = { credits: 'ps:getCredits()', health: 'math.floor(ps:getHealth())', maxHealth: 'math.floor(ps:getMaxHealth())',
        factionId: 'ps:getFactionId()', sectorId: 'ps:getCurrentSectorId()', creative: 'ps:isCreativeModeEnabled()', convState: 'dialogObject:getConversationState()' };
      if (!Object.hasOwn(expressions, property) || (type === 'npc_get_info' && property === 'convState') || (type === 'npc_say_value' && property === 'creative')) throw new Error('Unsupported player information type: ' + property);
      if (property !== 'convState') body.push('local ps = dialogObject:getEntity()', 'if ps == nil then error("LIVE_VALUE_PLAYER_UNAVAILABLE", 0) end');
      body.push('local _value = ' + expressions[property as keyof typeof expressions]);
    }
  }
  body.push('local _text = ' + liveTextExpression(text),
    'if _text == "" then error("EMPTY_LIVE_VALUE_MESSAGE", 0) end',
    '_message[1] = _text', 'return 0');
  return { spec, text, ms, body, parameterNames: ['_message'] };
}

/** Existing editor forms lower into shared typed observations; legacy imports select their exact old body explicitly. */
export function liveValueContract(type: string, values: Record<string, unknown>, profile: 'legacy-v1' | 'shared-v1' = 'legacy-v1') {
  const legacy = legacyLiveValueContract(type, values);
  if (profile === 'legacy-v1') return legacy;
  if (profile !== 'shared-v1') throw new Error('UNSUPPORTED_DISPLAY_PROFILE');
  const fields = legacy.spec.fields;
  let read: DialogueValueRead, transform: DialogueDisplayTransform = 'identity';
  switch (type) {
    case 'npc_get_rep': read = { kind: 'reputation', npcId: String(fields.NPC_ID) }; break;
    case 'npc_get_cooldown_remaining': read = { kind: 'cooldown-remaining', actionId: String(fields.ACTION_ID) }; transform = 'ceil-seconds'; break;
    case 'npc_get_stock': read = { kind: 'stock', shopId: String(fields.SHOP_ID), typeId: Number(fields.ITEM_TYPE) }; break;
    case 'npc_get_world': case 'npc_world_get': read = { kind: 'world-text', key: String(fields.KEY), defaultValue: String(fields.DEFAULT) }; break;
    default: {
      const property = String(fields.INFO_TYPE ?? fields.VALUE_TYPE);
      const names = { credits: 'credits', health: 'health', maxHealth: 'max-health', factionId: 'faction-id', sectorId: 'sector-id', creative: 'creative' } as const;
      read = property === 'convState' ? { kind: 'conversation-state' } : { kind: 'player-value', property: names[property as keyof typeof names] };
      if (property === 'health' || property === 'maxHealth') transform = 'floor';
    }
  }
  const hook = createDialogueDisplayHook({ read, transform, target: 'display_target', text: legacy.text, duration: legacy.ms });
  return { ...legacy, body: [legacy.body[0], ...hook.body] };
}

/** Recover shared semantics only from a completely owned editor profile. */
export function liveValueDisplay(contract: ReturnType<typeof liveValueContract>, target: string) {
  const spec = readDialogueDisplayHook(contract.body.slice(1).join('\n'), contract.parameterNames);
  return spec ? { ...spec, target } : null;
}

/** Recognize only an intact generated read/display contract, never execute it. */
export function readLiveValueContract(name: string, body: string, parameters: string[]) {
  if (!name.startsWith('liveValueHook_')) return undefined;
  if (!body.startsWith(LIVE_VALUE_MARKER)) throw new Error('INVALID_IMPORTED_LIVE_VALUE_CONTRACT');
  const spec = JSON.parse(body.split('\n')[0].slice(LIVE_VALUE_MARKER.length));
  if (spec === null || typeof spec !== 'object' || Array.isArray(spec) || Object.keys(spec).length !== 2) throw new Error('INVALID_IMPORTED_LIVE_VALUE_CONTRACT');
  const profile = body.split('\n')[1]?.trim().startsWith('-- NPCC_DISPLAY_V1') ? 'shared-v1' : 'legacy-v1';
  const contract = liveValueContract(spec.type, spec.fields, profile);
  if (JSON.stringify(parameters) !== JSON.stringify(contract.parameterNames)
      || body.split('\n').map(line => line.trim()).join('\n') !== contract.body.join('\n')) throw new Error('MODIFIED_IMPORTED_LIVE_VALUE_CONTRACT');
  return contract;
}
