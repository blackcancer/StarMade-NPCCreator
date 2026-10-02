/** @fileoverview Shared communication/state bodies; return observations are not delivery or save receipts. */
import type { HookDefinition } from './Hook.js';
import { luaStringLiteral, textExpr } from '../emitter/LuaText.js';

export type DialogueCommunicationAction =
  | { readonly kind: 'set-conversation-state'; readonly state: string }
  | { readonly kind: 'hud-message'; readonly text: string; readonly messageType: 'simple' | 'info' | 'warn' | 'error' };
export const DIALOGUE_MESSAGE_TYPES = Object.freeze({ simple: 0, info: 1, warn: 2, error: 3 });

/** Literal identities/text only; neither formatting nor emission executes an effect. */
export function createDialogueCommunicationHook(action: DialogueCommunicationAction): HookDefinition & { action: DialogueCommunicationAction } {
  if (action.kind === 'set-conversation-state') {
    if (typeof action.state !== 'string') throw new Error('INVALID_CONVERSATION_STATE');
    return { funcName: 'setStateHookFunc_' + action.state.replace(/\W/g, '_'),
      body: ['return dialogObject:setConversationState(' + luaStringLiteral(action.state) + ');'], action: { ...action } };
  }
  if (typeof action.text !== 'string' || !Object.hasOwn(DIALOGUE_MESSAGE_TYPES, action.messageType)) throw new Error('INVALID_HUD_MESSAGE');
  let hash = 0;
  for (const char of action.text.split('')) hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  return { funcName: 'sendMsgHook_' + action.messageType + '_' + Math.abs(hash), body: [
    'local ps = dialogObject:getEntity()',
    'if ps ~= nil then',
    '  local message = luajava.newInstance("org.schema.schine.network.server.ServerMessage", ' + textExpr(action.text) + ', ' + DIALOGUE_MESSAGE_TYPES[action.messageType] + ')',
    '  message.receiverPlayerId = ps:getId()',
    '  ps:sendServerMessage(message)',
    'end',
    'return 0',
  ], action: { ...action } };
}
