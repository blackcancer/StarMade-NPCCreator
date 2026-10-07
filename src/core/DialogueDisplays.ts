/** @fileoverview Closed entry-time observations and explicit player-driven live displays; compilation performs no I/O. */
import type { DialoguePersistentRead } from './DialoguePersistentReads.js';
import { decodeDialoguePersistentRead, compileDialoguePersistentRead, validateDialoguePersistentReadPersistence, dialoguePersistentReadReferences } from './DialoguePersistentReads.js';
import type { HookDefinition } from './Hook.js';
import { validateLuaIdentifier } from './HookContract.js';
import { luaStringLiteral, formatArgs } from '../emitter/LuaText.js';

/** Native reads name an operation, never executable author source. */
export type DialogueValueRead = DialoguePersistentRead
  | { readonly kind: 'player-value'; readonly property: 'credits' | 'health' | 'max-health' | 'faction-id' | 'sector-id' | 'creative' }
  | { readonly kind: 'block-active'; readonly x: number; readonly y: number; readonly z: number }
  | { readonly kind: 'conversation-state' };
export type DialogueDisplayTransform = 'identity' | 'floor' | 'ceil-seconds';
/** The target owns an unhooked native message array; text/duration must agree with that node. */
export interface DialogueDisplay {
  readonly read: DialogueValueRead;
  readonly transform: DialogueDisplayTransform;
  readonly target: string;
  readonly text: string;
  readonly duration: number;
  /** Explicit localized control text; omitted descriptions retain the legacy English graph. */
  readonly labels?: { readonly reading: string; readonly continue: string };
}
export interface DialogueDisplayDiagnostic { readonly code: string; readonly property: string }

/**
 * Validate optional control labels without interpreting observations or normalizing malformed imports.
 * @param labels Omitted legacy labels or an inert complete reading/continue record.
 * @returns Precise closed-shape/bounded-string diagnostics; no coercion or default invention.
 * @example dialogueDisplayLabelDiagnostics({reading:'Lecture…',continue:'Continuer'});
 */
export function dialogueDisplayLabelDiagnostics(labels: unknown): DialogueDisplayDiagnostic[] {
  if (labels === undefined) return [];
  if (!labels || typeof labels !== 'object' || Array.isArray(labels)
      || Object.keys(labels).sort().join(',') !== 'continue,reading') return [{ code: 'INVALID_DISPLAY_LABELS', property: 'labels' }];
  return (['reading', 'continue'] as const).flatMap(key => {
    const value = (labels as Record<string, unknown>)[key];
    return typeof value !== 'string' || value.length === 0 || value.length > 65536
      ? [{ code: 'INVALID_DISPLAY_LABEL', property: 'labels.' + key }] : [];
  });
}
export const DIALOGUE_DISPLAY_MARKER = '-- NPCC_DISPLAY_V1 ';
const displayTextPattern = /%%|%s|\{(?:name|partner|faction|owner|self|entity)\}/g;

/** Inspect the same tokens used by display emission; %%s is literal, not a value slot. */
export function dialogueDisplayPlaceholders(text: string): string[] {
  return [...text.matchAll(displayTextPattern)].flatMap(match => match[0] === '%%' ? []
    : [match[0] === '%s' ? 'value' : match[0].slice(1, -1)]);
}
export const DIALOGUE_PLAYER_READS = Object.freeze({
  credits: Object.freeze({ method: 'getCredits', valueType: 'number' as const, capability: 'native.player.credits.read' }),
  health: Object.freeze({ method: 'getHealth', valueType: 'number' as const, capability: 'native.player.health.read' }),
  'max-health': Object.freeze({ method: 'getMaxHealth', valueType: 'number' as const, capability: 'native.player.max-health.read' }),
  'faction-id': Object.freeze({ method: 'getFactionId', valueType: 'number' as const, capability: 'native.player.faction.read' }),
  'sector-id': Object.freeze({ method: 'getCurrentSectorId', valueType: 'number' as const, capability: 'native.player.sector.read' }),
  creative: Object.freeze({ method: 'isCreativeModeEnabled', valueType: 'boolean' as const, capability: 'native.player.creative.read' }),
});
/** Loaded block state is an observation, not an activation acknowledgement or durable receipt. */
export const DIALOGUE_WORLD_READS = Object.freeze({
  'block-active': Object.freeze({ kind: 'block-active', valueType: 'boolean' as const,
    capability: 'native.world.block-active.read', coordinates: 'literal-int32', target: 'current-npc-affinity-loaded-activatable-block' }),
});

/** Decode a snapshot with precise paths; no coercion, default invention or expression evaluation. */
export function decodeDialogueValueRead(value: unknown): { read: DialogueValueRead | null; diagnostics: DialogueDisplayDiagnostic[] } {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { read: null, diagnostics: [{ code: 'EXPECTED_OBJECT', property: '' }] };
  const data = value as Record<string, unknown>;
  if (data.kind !== 'player-value' && data.kind !== 'conversation-state' && data.kind !== 'block-active') {
    const decoded = decodeDialoguePersistentRead(value);
    return { read: decoded.read, diagnostics: decoded.diagnostics };
  }
  const diagnostics: DialogueDisplayDiagnostic[] = [];
  const allowed = data.kind === 'player-value' ? ['kind', 'property'] : data.kind === 'block-active' ? ['kind', 'x', 'y', 'z'] : ['kind'];
  for (const name of Object.keys(data)) if (!allowed.includes(name)) diagnostics.push({ code: 'UNSUPPORTED_PROPERTY', property: name });
  let read: DialogueValueRead;
  if (data.kind === 'block-active') {
    for (const axis of ['x', 'y', 'z']) {
      const coordinate = data[axis];
      if (typeof coordinate !== 'number' || !Number.isInteger(coordinate) || coordinate < -2147483648 || coordinate > 2147483647)
        diagnostics.push({ code: 'INVALID_BLOCK_OBSERVATION_COORDINATE', property: axis });
    }
    read = { kind: data.kind, x: data.x as number, y: data.y as number, z: data.z as number };
  } else if (data.kind === 'conversation-state') read = { kind: data.kind };
  else {
    if (typeof data.property !== 'string' || !Object.hasOwn(DIALOGUE_PLAYER_READS, data.property)) return { read: null,
      diagnostics: [...diagnostics, { code: 'INVALID_PLAYER_VALUE', property: 'property' }] };
    read = { kind: data.kind, property: data.property as keyof typeof DIALOGUE_PLAYER_READS };
  }
  return { read: diagnostics.length ? null : read, diagnostics };
}

/** Pure lowering of an observation; returned source is not evaluated by the compiler. */
export function compileDialogueValueRead(value: DialogueValueRead) {
  const decoded = decodeDialogueValueRead(value);
  if (!decoded.read) throw new Error('INVALID_DIALOGUE_READ: ' + JSON.stringify(decoded.diagnostics), { cause: { diagnostics: decoded.diagnostics } });
  const read = decoded.read;
  if (read.kind === 'block-active') {
    // This observes a loaded, activatable block, not completion of an earlier
    // activation request. Missing targets must never masquerade as inactive.
    const lua = '(function() local classes = luajava.bindClass("java.lang.Class"); local partner = dialogObject:getConverationPartner(); '
      + 'if partner == nil or not classes.isInstance(classes:forName("org.schema.game.common.data.creature.AIPlayer"), partner) then error("BLOCK_OBSERVATION_NPC_UNAVAILABLE",0) end; '
      + 'local creature = partner:getCreature(); if creature == nil then error("BLOCK_OBSERVATION_CREATURE_UNAVAILABLE",0) end; local affinity = creature:getAffinity(); '
      + 'if affinity == nil or not classes.isInstance(classes:forName("org.schema.game.common.controller.SegmentController"), affinity) then error("BLOCK_OBSERVATION_AFFINITY_UNAVAILABLE",0) end; '
      + 'local buffer = affinity:getSegmentBuffer(); if buffer == nil then error("BLOCK_OBSERVATION_BUFFER_UNAVAILABLE",0) end; '
      + 'local point = luajava.newInstance("org.schema.common.util.linAlg.Vector3i",' + [read.x, read.y, read.z].join(',') + '); '
      + 'local piece = buffer:getPointUnsave(point); if piece == nil or piece:getType() == 0 then error("BLOCK_OBSERVATION_TARGET_UNAVAILABLE",0) end; '
      + 'local info = luajava.bindClass("org.schema.game.common.data.element.ElementKeyMap"):getInfo(piece:getType()); '
      + 'if info == nil or not info.canActivate then error("BLOCK_OBSERVATION_TARGET_UNAVAILABLE",0) end; '
      + 'local value = piece:isActive(); if type(value) ~= "boolean" then error("INVALID_NATIVE_OBSERVATION",0) end; return value end)()';
    return { lua, valueType: 'boolean' as const, features: [] as const, capabilities: [DIALOGUE_WORLD_READS['block-active'].capability] };
  }
  if (read.kind !== 'player-value' && read.kind !== 'conversation-state') return compileDialoguePersistentRead(read);
  const descriptor = read.kind === 'player-value' ? DIALOGUE_PLAYER_READS[read.property] : null;
  const valueType = descriptor === null ? 'text' as const : descriptor.valueType;
  const call = descriptor === null ? 'dialogObject:getConversationState()' : 'ps:' + descriptor.method + '()';
  const guard = valueType === 'boolean' ? 'if type(value) ~= "boolean" then error("INVALID_NATIVE_OBSERVATION",0) end'
    : valueType === 'text' ? 'if type(value) ~= "string" then error("INVALID_NATIVE_OBSERVATION",0) end'
    : 'if type(value) ~= "number" or value ~= value or value < -9007199254740991 or value > 9007199254740991 then error("INVALID_NATIVE_OBSERVATION",0) end';
  const lua = '(function() '
    + (descriptor === null ? '' : 'local ps = dialogObject:getEntity(); if ps == nil then error("LIVE_VALUE_PLAYER_UNAVAILABLE",0) end; ')
    + 'local value = ' + call + '; ' + guard + '; return value end)()';
  return { lua, valueType, features: [] as const, capabilities: [descriptor === null ? 'native.dialog.conversation-state.read' : descriptor.capability] };
}

/** Validate the complete display description without requiring its graph or any host libraries. */
export function decodeDialogueDisplay(value: unknown): { display: DialogueDisplay | null; diagnostics: DialogueDisplayDiagnostic[] } {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { display: null, diagnostics: [{ code: 'EXPECTED_OBJECT', property: '' }] };
  const data = value as Record<string, unknown>, diagnostics: DialogueDisplayDiagnostic[] = [];
  for (const name of Object.keys(data)) if (!['read', 'transform', 'target', 'text', 'duration', 'labels'].includes(name)) diagnostics.push({ code: 'UNSUPPORTED_PROPERTY', property: name });
  diagnostics.push(...dialogueDisplayLabelDiagnostics(data.labels));
  const decoded = decodeDialogueValueRead(data.read);
  diagnostics.push(...decoded.diagnostics.map(d => ({ code: d.code, property: 'read' + (d.property ? '.' + d.property : '') })));
  if (typeof data.target !== 'string' || data.target === '' || data.target.length > 512) diagnostics.push({ code: 'INVALID_DISPLAY_TARGET', property: 'target' });
  if (typeof data.text !== 'string') diagnostics.push({ code: 'EXPECTED_STRING', property: 'text' });
  else if (data.text.length > 65536) diagnostics.push({ code: 'DISPLAY_TEXT_LIMIT', property: 'text' });
  if (typeof data.duration !== 'number' || !Number.isSafeInteger(data.duration) || data.duration < 0) diagnostics.push({ code: 'INVALID_DURATION', property: 'duration' });
  if (typeof data.transform !== 'string' || !['identity', 'floor', 'ceil-seconds'].includes(data.transform)) diagnostics.push({ code: 'INVALID_DISPLAY_TRANSFORM', property: 'transform' });
  else if (decoded.read) {
    const compiled = compileDialogueValueRead(decoded.read);
    if ((data.transform !== 'identity' && compiled.valueType !== 'number')
        || (data.transform === 'ceil-seconds' && decoded.read.kind !== 'cooldown-remaining')) diagnostics.push({ code: 'INCOMPATIBLE_DISPLAY_TRANSFORM', property: 'transform' });
  }
  if (diagnostics.length) return { display: null, diagnostics };
  return { display: { read: decoded.read!, transform: data.transform as DialogueDisplayTransform,
    target: data.target as string, text: data.text as string, duration: data.duration as number,
    ...(data.labels === undefined ? {} : { labels: { ...(data.labels as NonNullable<DialogueDisplay['labels']>) } }) }, diagnostics };
}

/** Preserve fallback ownership through the display adapter. */
export function dialogueDisplayReferences(display: DialogueDisplay) {
  const read = decodeDialogueDisplay(display).display?.read;
  if (!read || read.kind === 'player-value' || read.kind === 'conversation-state' || read.kind === 'block-active') return [];
  return dialoguePersistentReadReferences(read).map(item => ({ ...item, property: 'read.' + item.property }));
}

/** Storage is required only by persistent reads, and only at compilation—not at entry to this function. */
export function validateDialogueDisplayPersistence(display: DialogueDisplay, persistence: unknown): DialogueDisplayDiagnostic[] {
  const decoded = decodeDialogueDisplay(display);
  if (!decoded.display) return decoded.diagnostics;
  const read = decoded.display.read;
  if (read.kind === 'player-value' || read.kind === 'conversation-state' || read.kind === 'block-active') return [];
  return validateDialoguePersistentReadPersistence(read, persistence).map(d => ({ code: d.code, property: 'read.' + d.property }));
}

/** Small immutable graph port shared by semantic and authoring adapters. */
export interface DialogueDisplayNode {
  readonly text: string;
  readonly duration: number;
  readonly hooked: boolean;
  readonly reactions: readonly { readonly code: number; readonly target: string }[];
  readonly choices: readonly { readonly label: string; readonly target: string }[];
}

/** Reading must finish before an unhooked display; continuation is an explicit player choice. */
export function validateDialogueDisplayGraph(display: DialogueDisplay, source: string,
  nodes: ReadonlyMap<string, DialogueDisplayNode>): DialogueDisplayDiagnostic[] {
  const decoded = decodeDialogueDisplay(display);
  if (!decoded.display) return decoded.diagnostics;
  const wait = nodes.get(source), target = nodes.get(display.target);
  if (!wait || !target || !wait.hooked || wait.text !== (decoded.display.labels?.reading ?? 'Reading value...') || wait.duration !== 0 || wait.choices.length !== 0
      || wait.reactions.length !== 1 || wait.reactions[0].code !== 0 || wait.reactions[0].target !== display.target
      || target.hooked || target.reactions.length !== 0 || target.text !== display.text || target.duration !== display.duration
      || target.choices.length > 1 || (target.choices.length === 1 && target.choices[0].label !== (decoded.display.labels?.continue ?? 'Continue'))) {
    return [{ code: 'INVALID_DISPLAY_GRAPH', property: 'target' }];
  }
  return [];
}

/** Render placeholders from one entry-time value, retaining literal text and percent escapes. */
export function dialogueDisplayText(text: string): string {
  const pieces: string[] = [];
  let cursor = 0;
  for (const match of text.matchAll(displayTextPattern)) {
    pieces.push(luaStringLiteral(text.slice(cursor, match.index)));
    pieces.push(match[0] === '%%' ? luaStringLiteral('%') : match[0] === '%s' ? 'tostring(_value)' : 'tostring(' + formatArgs(match[0])[0] + ')');
    cursor = match.index! + match[0].length;
  }
  pieces.push(luaStringLiteral(text.slice(cursor)));
  return '(' + pieces.join(' .. ') + ')';
}

/** Compile a snapshot and an isolated message binding; no native message array is shared across conversations. */
export function createDialogueDisplayHook(value: DialogueDisplay, targetVariable = value.target, name = 'liveValueHook_' + targetVariable): HookDefinition & { display: DialogueDisplay } {
  const decoded = decodeDialogueDisplay(value);
  if (!decoded.display) throw new Error('INVALID_DIALOGUE_DISPLAY: ' + JSON.stringify(decoded.diagnostics), { cause: { diagnostics: decoded.diagnostics } });
  validateLuaIdentifier(targetVariable); validateLuaIdentifier(name);
  const display = decoded.display, compiled = compileDialogueValueRead(display.read);
  const body = [DIALOGUE_DISPLAY_MARKER + JSON.stringify({ read: display.read, transform: display.transform, text: display.text, duration: display.duration,
    ...(display.labels === undefined ? {} : { labels: display.labels }) }),
    'local _value = ' + compiled.lua];
  if (display.transform === 'floor') body.push('_value = math.floor(_value)');
  if (display.transform === 'ceil-seconds') body.push('_value = math.ceil(_value / 1000)');
  body.push('local _text = ' + dialogueDisplayText(display.text), 'if _text == "" then error("EMPTY_LIVE_VALUE_MESSAGE", 0) end', '_message[1] = _text', 'return 0');
  return { funcName: name, body, parameterNames: ['_message'], params: ['__npc_text_' + targetVariable], display };
}

/** Markers certify nothing by themselves: the complete source and formals must match reconstruction. */
export function readDialogueDisplayHook(body: string, names: readonly string[]): Omit<DialogueDisplay, 'target'> | null {
  const lines = body.split(/\r?\n/).map(line => line.trim());
  const owned = (line: string) => line === DIALOGUE_DISPLAY_MARKER.trimEnd() || line.startsWith(DIALOGUE_DISPLAY_MARKER);
  if (!owned(lines[0])) {
    if (lines.some(owned)) throw new Error('ALTERED_DIALOGUE_DISPLAY_BODY');
    return null;
  }
  let value: unknown;
  try { value = JSON.parse(lines[0].slice(DIALOGUE_DISPLAY_MARKER.length)); }
  catch { throw new Error('INVALID_DIALOGUE_DISPLAY_METADATA'); }
  if (value === null || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).some(name => !['read', 'transform', 'text', 'duration', 'labels'].includes(name))) throw new Error('INVALID_DIALOGUE_DISPLAY_METADATA');
  const decoded = decodeDialogueDisplay({ ...value, target: 'display_target' });
  if (!decoded.display) throw new Error('INVALID_DIALOGUE_DISPLAY_METADATA');
  const expected = createDialogueDisplayHook(decoded.display);
  if (lines.join('\n') !== expected.body.join('\n').split(/\r?\n/).map(line => line.trim()).join('\n')
      || JSON.stringify(names) !== JSON.stringify(expected.parameterNames)) throw new Error('ALTERED_DIALOGUE_DISPLAY_BODY');
  const { target, ...spec } = decoded.display;
  return spec;
}
