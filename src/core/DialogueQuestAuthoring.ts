/** @fileoverview Exact legacy quest presentations backed by one typed action contract. */
import type { HookDefinition } from './Hook.js';
import { createDialogueQuestActionHook, decodeDialogueQuestAction, type DialogueQuestAction } from './DialogueQuestActions.js';
import { QUEST_INVOCATION_BINDING } from '../db/QuestEffects.js';
import { luaStringLiteral, decodeLuaStringContent } from '../emitter/LuaText.js';

/** Preserve authoring byte layouts; business semantics never come from body matching. */
export function createDialogueQuestAuthoringHook(value: DialogueQuestAction, presentation: 'api' | 'visual', rewardTitle = 'Reward received!'):
  HookDefinition & { action: DialogueQuestAction } {
  const decoded = decodeDialogueQuestAction(value);
  if (!decoded.action) throw new Error(decoded.diagnostics[0].code + ': ' + decoded.diagnostics[0].property);
  if (!['api', 'visual'].includes(presentation)) throw new Error('UNSUPPORTED_QUEST_PRESENTATION');
  const action = decoded.action;
  if (presentation === 'api') {
    const canonical = createDialogueQuestActionHook(action);
    switch (action.kind) {
      case 'quest-offer-status': return { ...canonical, funcName: 'apiQuestOfferStatus', action };
      case 'quest-start': return { ...canonical, funcName: 'apiQuestStart', action };
      case 'quest-set-step': return { ...canonical, funcName: 'apiQuestSetStep', action };
      case 'quest-fail': return { ...canonical, funcName: 'apiQuestFail', action };
      case 'quest-handover': return { ...canonical, funcName: 'apiQuestHandover', action,
        parameterNames: ['invocation', 'questId', 'operationId', 'item', 'count', 'nextStep'],
        body: ['return _questTake(dialogObject, invocation, questId, operationId, item, count, nextStep)'] };
      case 'quest-complete': return { ...canonical, funcName: 'apiQuestComplete', action,
        parameterNames: ['invocation', 'questId', 'credits', 'item', 'count'],
        body: ['return _questReward(dialogObject, invocation, questId, "complete", true, credits, item, count, "", 0, "", true)'] };
      case 'quest-reward': return { ...canonical, funcName: 'apiQuestReward', action };
    }
  }
  const questId = luaStringLiteral(action.questId);
  const base = { funcName: '_npc_' + action.kind.replaceAll('-', '_'), params: [QUEST_INVOCATION_BINDING], action };
  switch (action.kind) {
    case 'quest-offer-status': return { ...base, params: [], body: [
      'local player = _playerKey(dialogObject)', 'local status = _questStatus(player, ' + questId + ')',
      'if status == "complete" then return 2 end', 'if status == "active" then return 1 end', 'return 0'] };
    case 'quest-start': case 'quest-set-step':
      return { ...base, body: [`return _questChange(dialogObject, (...), ${questId}, "${action.kind === 'quest-start' ? 'start' : 'step'}", ${action.step})`] };
    case 'quest-fail': return { ...base, body: [`return _questChange(dialogObject, (...), ${questId}, "fail", 0)`] };
    case 'quest-handover': return { ...base, body: [`return _questTake(dialogObject, (...), ${questId}, ${luaStringLiteral(action.operationId)}, ${action.typeId}, ${action.count}, ${action.nextStep})`] };
    case 'quest-complete': return { ...base, body: [`return _questReward(dialogObject, (...), ${questId}, "complete", true, ${action.credits}, ${action.typeId}, ${action.count}, "", 0, "", true)`] };
    case 'quest-reward': return { ...base, body: ['-- NPCC_QUEST_REWARD_SUCCESS_V1 ' + luaStringLiteral(rewardTitle),
      `return _questReward(dialogObject, (...), ${questId}, ${luaStringLiteral(action.operationId)}, false, ${action.credits}, ${action.typeId}, ${action.count}, ${luaStringLiteral(action.reputationNpcId)}, ${action.reputationDelta}, ${luaStringLiteral(action.flagName)}, ${action.flagValue})`] };
  }
}

/** Check a declaration's entire source/bindings; never infer its effects from Lua. */
export function matchesDialogueQuestAuthoringHook(hook: HookDefinition, action: unknown): boolean {
  const decoded = decodeDialogueQuestAction(action);
  if (!decoded.action) return false;
  const matches = (expected: HookDefinition) => hook.body.join('\n') === expected.body.join('\n')
    && JSON.stringify(hook.params) === JSON.stringify(expected.params)
    && JSON.stringify(hook.parameterNames ?? []) === JSON.stringify(expected.parameterNames ?? []);
  if (matches(createDialogueQuestActionHook(decoded.action)) || matches(createDialogueQuestAuthoringHook(decoded.action, 'api'))) return true;
  let title = 'Reward received!';
  if (decoded.action.kind === 'quest-reward') {
    const marker = /^-- NPCC_QUEST_REWARD_SUCCESS_V1 "((?:[^"\\]|\\.)*)"$/.exec(hook.body[0]);
    if (!marker) return false;
    title = decodeLuaStringContent(marker[1]);
  }
  return matches(createDialogueQuestAuthoringHook(decoded.action, 'visual', title));
}

const importSeeds: readonly DialogueQuestAction[] = [
  { kind: 'quest-offer-status', questId: 'q' },
  { kind: 'quest-start', questId: 'q', step: 0 },
  { kind: 'quest-set-step', questId: 'q', step: 0 },
  { kind: 'quest-fail', questId: 'q' },
  { kind: 'quest-handover', questId: 'q', operationId: 'op', typeId: 1, count: 1, nextStep: 1 },
  { kind: 'quest-complete', questId: 'q', credits: 0, typeId: 0, count: 0 },
  { kind: 'quest-reward', questId: 'q', operationId: 'op', credits: 0, typeId: 0, count: 0,
    reputationNpcId: '', reputationDelta: 0, flagName: '', flagValue: false },
];

/**
 * Read only complete first-party canonical/API quest profiles for Lua import.
 * Exact bodies, formal names, attachment-owned UUIDs and literal bindings are
 * required. Unknown source is never evaluated or promoted to a typed action.
 * @returns A validated action, or null when preserving opaque source is required.
 */
export function readDialogueQuestAuthoringHook(body: string, parameterNames: readonly string[], params: readonly string[]): DialogueQuestAction | null {
  for (const seed of importSeeds) {
    for (const template of [createDialogueQuestActionHook(seed), createDialogueQuestAuthoringHook(seed, 'api')]) {
      const invocation = seed.kind !== 'quest-offer-status';
      const expectedBody = template.body.join('\n');
      const renderedBody = template.body.map((line, index) => index ? '  ' + line : line).join('\n');
      if ((body !== expectedBody && body !== renderedBody) || JSON.stringify(parameterNames) !== JSON.stringify(template.parameterNames)
          || params.length !== parameterNames.length || (invocation && params[0] !== QUEST_INVOCATION_BINDING)) continue;
      const data: Record<string, unknown> = { kind: seed.kind };
      for (let index = invocation ? 1 : 0; index < params.length; index++) {
        const token = params[index];
        const name = parameterNames[index] === 'item' ? 'typeId' : parameterNames[index];
        data[name] = /^"(?:[^"\\]|\\.)*"$/.test(token) ? decodeLuaStringContent(token.slice(1, -1))
          : token === 'true' ? true : token === 'false' ? false : /^-?(?:0|[1-9]\d*)$/.test(token) ? Number(token) : undefined;
      }
      const decoded = decodeDialogueQuestAction(data);
      if (decoded.action && matchesDialogueQuestAuthoringHook({ funcName: template.funcName, body: [expectedBody],
        parameterNames: [...parameterNames], params: [...params] }, decoded.action)) return decoded.action;
    }
  }
  return null;
}
