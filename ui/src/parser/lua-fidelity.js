/** @fileoverview Inspect complete imported source against its reconstructed model. */
import { compileWorkspace } from '../compileWorkspace.js';
import { luaTokens } from './lua-tokens.js';
import { extractGlobalFunctions } from './lua-functions.js';
import { decodeLuaStringContent } from '../../../src/emitter/LuaText.ts';
import { runtimeValueExpression } from '../../../src/emitter/RuntimeVariables.ts';
import { readDialogueQuestAuthoringHook, matchesDialogueQuestAuthoringHook } from '../../../src/core/DialogueQuestAuthoring.ts';
import { readDialogueJournaledAuthoringHook, matchesDialogueJournaledAuthoringHook } from '../../../src/core/DialogueJournaledAuthoring.ts';
import { readDialogueCustomEffectHook } from '../../../src/core/DialogueCustomEffects.ts';
import { readDialogueDisplayHook } from '../../../src/core/DialogueDisplays.ts';
import { readLiveValueContract, LIVE_VALUE_MARKER } from '../../../src/emitter/LiveValue.ts';
import { CUSTOM_HOOK_MARKER } from '../../../src/core/HookContract.ts';
import { dialoguePersistenceFromVisual, decodeDialoguePersistence, emitDialoguePersistence } from '../../../src/db/DialoguePersistence.ts';
import { isDialogueRootBlock } from '../resultRoutes.js';
import { normalizeNativeConstruction } from '../../../src/emitter/NativeConstructionImport.ts';

export const LUA_FIDELITY_WORK_LIMIT = 8 * 1024 * 1024;

/** Read the parser's own serialized blocks, not arbitrary user-provided objects. */
function auditWorkspace(state) {
  const adapters = new Map(), all = [], roots = state.blocks.blocks;
  // The LIFO traversal must retain declaration order. Reversing module
  // assignments changes their preamble, including executable legacy values.
  const pending = roots.slice().reverse().map(data => [data, null]);
  while (pending.length) {
    const [data, parent] = pending.pop();
    const block = {
      type: data.type, data: data.data,
      campaignRoot_: data.extraState?.campaignRoot === true,
      graphStatus_: data.extraState?.graphStatus === true,
      graphPending_: data.extraState?.graphPending === true,
      getFieldValue: key => data.fields?.[key],
      getParent: () => parent,
      isEnabled: () => data.enabled !== false,
      getInheritedDisabled: () => parent ? !parent.isEnabled() || parent.getInheritedDisabled() : false,
      getCommentText: () => null,
      getResultCodes: () => data.extraState?.resultCodes,
      getNextBlock: () => adapters.get(data.next?.block) || null,
      getInputTargetBlock: key => adapters.get(data.inputs?.[key]?.block) || null,
    };
    adapters.set(data, block); all.push(block);
    for (const input of Object.values(data.inputs || {})) pending.push([input.block, block]);
    if (data.next) pending.push([data.next.block, parent]);
  }
  return { adapters, workspace: { getAllBlocks: () => all, getTopBlocks: () => roots.map(data => adapters.get(data)) } };
}

/** Literal spelling and final empty separators may differ, executable tokens may not. */
function comparable(source, budget, parameters = [], arguments_ = []) {
  const consume = text => {
    budget.remaining -= text.length;
    if (budget.remaining < 0) throw new Error('Lua import exceeds the fidelity work limit');
    return text;
  };
  const bindings = new Map(parameters.map((name, index) => [name, luaTokens(consume(arguments_[index] ?? name))]));
  const tokens = luaTokens(consume(source)).flatMap(token => (bindings.get(token) || [token]).map(consume)).map(token => {
    if (token.startsWith('"') || token.startsWith("'")) return JSON.stringify(decodeLuaStringContent(token.slice(1, -1)));
    return token;
  });
  // Internal semicolons may separate calls from a following parenthesized
  // statement; deleting them indiscriminately would change Lua execution.
  while (tokens.at(-1) === ';') tokens.pop();
  // Parenthesizing an entire if-condition does not change its truth value. Do
  // not strip arbitrary expression/call parentheses: Lua multiple returns differ.
  const closes = new Map(), stack = [], removed = new Set();
  tokens.forEach((token, index) => {
    if (token === '(') stack.push(index);
    if (token === ')') closes.set(stack.pop(), index);
  });
  tokens.forEach((token, index) => {
    if (token !== 'if' || tokens[closes.get(index + 1) + 1] !== 'then') return;
    let start = index + 1, end = closes.get(start);
    while (closes.get(start) === end) { removed.add(start++); removed.add(end--); }
  });
  return JSON.stringify(tokens.filter((token, index) => !removed.has(index)));
}

function preamble(source, functions) {
  const create = functions.find(fn => fn.name === 'create');
  let previous = 0, result = '';
  for (const fn of functions) {
    if (fn.start >= create.start) break;
    result += source.slice(previous, fn.start);
    previous = fn.end;
  }
  return result + source.slice(previous, create.start);
}

/**
 * Compare original executable tokens with the existing compiler's reconstruction.
 * This is a bounded subset check, not a Lua interpreter or arbitrary equivalence proof.
 */
export function auditLuaFidelity(source, state, functions, actions, helpers, guards, context = {}) {
  const issues = [];
  const budget = { remaining: LUA_FIDELITY_WORK_LIMIT };
  const issue = (code, text) => issues.push({ code, statement: 1, text: text.slice(0, 200) });
  let expected;
  try {
    const { adapters, workspace } = auditWorkspace(state);
    const { lua, state: generated } = compileWorkspace(workspace, 'Import fidelity', context);
    expected = { lua: normalizeNativeConstruction(lua), adapters, generated };
  } catch (error) {
    issue('UNQUALIFIED_IMPORT_MODEL', String(error.message));
    return issues;
  }
  const generatedFunctions = extractGlobalFunctions(expected.lua);
  const definitions = new Map(generatedFunctions.map(fn => [fn.name, fn]));
  // Canonical construction calls are not evidence that their runtime exists.
  // Checking only original functions would miss deletion of an emitted helper.
  const originalNames = new Set(functions.map(fn => fn.name));
  for (const fn of generatedFunctions) if (fn.name.startsWith('_npcWait') && !originalNames.has(fn.name))
    issue('MISSING_WAIT_RUNTIME_FUNCTION', fn.name);
  const audited = new Set();
  const attachments = [...actions].flatMap(([block, original]) => [[block, original],
    ...(original.additionalAttachments || []).map(attachment => [block, attachment])]);
  for (const [block, original] of attachments) {
    const id = expected.generated.blockNodes.get(expected.adapters.get(block));
    let node = expected.generated.nodes.find(node => node.varName === id);
    if (original.attachment === 'quest-offer-start') {
      node = expected.generated.nodes.find(entry => entry.varName === node.choices[0].targetVarName);
    }
    if (original.attachment === 'advanced-quest-offer-start') {
      const offer = expected.generated.nodes.find(entry => entry.varName === node.reactions.find(route => route.code === 0).target);
      node = expected.generated.nodes.find(entry => entry.varName === offer.choices[0].targetVarName);
    }
    const hook = expected.generated.hooks.get(node?.hook);
    audited.add(original.name);
    const quest = readDialogueQuestAuthoringHook(original.body, original.parameters, original.arguments);
    const sameQuest = quest && hook?.action && JSON.stringify(quest) === JSON.stringify(hook.action)
      && matchesDialogueQuestAuthoringHook({ ...hook, funcName: node.hook, params: node.hookArguments }, quest);
    const journaled = readDialogueJournaledAuthoringHook(original.body, original.parameters, original.arguments);
    const journaledAction = node?.action ?? hook?.action;
    const sameJournaled = journaled && journaledAction && JSON.stringify(journaled) === JSON.stringify(journaledAction)
      && matchesDialogueJournaledAuthoringHook({ ...hook, funcName: node.hook, params: node.hookArguments }, journaled);
    const custom = readDialogueCustomEffectHook(original.body, original.name, original.parameters, original.arguments);
    const sameCustom = custom && node?.customEffect && JSON.stringify(custom) === JSON.stringify(node.customEffect);
    // Closed display source is reconstructed in full before comparing semantics.
    // Message-array symbols are compiler-owned, while authored function names
    // remain subject to the external-reference check below.
    const opaque = original.body.split(/\r?\n/, 1)[0].trim() === CUSTOM_HOOK_MARKER;
    const display = opaque || original.body.startsWith(LIVE_VALUE_MARKER) ? null : readDialogueDisplayHook(original.body, original.parameters);
    const representedDisplay = node?.display ? (({ target, ...value }) => value)(node.display) : null;
    const sameDisplay = display && representedDisplay && JSON.stringify(display) === JSON.stringify(representedDisplay);
    const legacy = opaque || display ? null : readLiveValueContract(original.name, original.body, original.parameters);
    const regeneratedLegacy = legacy && hook ? readLiveValueContract(node.hook, hook.body.join('\n'), hook.parameterNames) : null;
    const sameLegacy = legacy && regeneratedLegacy
      && comparable(legacy.body.join('\n'), budget) === comparable(regeneratedLegacy.body.join('\n'), budget);
    if (!sameQuest && !sameJournaled && !sameCustom && !sameDisplay && !sameLegacy && (!hook || comparable(original.body, budget, original.parameters, original.arguments)
        !== comparable(hook.body.join('\n'), budget, hook.parameterNames || [], node.hookArguments.map(argument =>
          expected.generated.runtimeVariables.has(argument) ? runtimeValueExpression(argument) : argument)))) {
      issue('UNREPRESENTED_HOOK_BODY', original.name + ': ' + original.body);
    }
  }
  const createStart = functions.find(fn => fn.name === 'create').start;
  const externalReferences = new Set();
  for (const fn of functions) {
    if (fn.name === 'create' || helpers.has(fn.name) || guards.has(fn.name)) continue;
    for (const token of luaTokens(fn.body)) externalReferences.add(token.startsWith('"') || token.startsWith("'")
      ? decodeLuaStringContent(token.slice(1, -1)) : token);
  }
  for (const fn of functions) {
    if (fn.start >= createStart) break;
    if (audited.has(fn.name)) {
      if (!definitions.has(fn.name) && externalReferences.has(fn.name)) issue('UNREPRESENTED_FUNCTION', fn.name + ': referenced function name is not preserved');
      continue;
    }
    if (helpers.has(fn.name) && !externalReferences.has(fn.name) || guards.has(fn.name)) continue;
    const target = definitions.get(fn.name);
    if (!target || comparable(fn.parameters + '\n' + fn.body, budget) !== comparable(target.parameters + '\n' + target.body, budget)) {
      issue('UNREPRESENTED_FUNCTION', fn.name + ': ' + fn.body);
    }
  }
  const originalPreamble = comparable(preamble(source, functions), budget);
  if (originalPreamble !== comparable(preamble(expected.lua, generatedFunctions), budget)) {
    // Canonical batched reads and frozen legacy API/visual declarations have
    // exact qualified preludes. Compare only complete owned reconstructions;
    // never waive unknown module statements or reorder arbitrary user code.
    const root = state.blocks.blocks.find(block => isDialogueRootBlock({ type: block.type, campaignRoot_: block.extraState?.campaignRoot }));
    const declaration = dialoguePersistenceFromVisual(expected.generated, {
      projectId: root.fields.PROJECT_ID, moduleId: root.fields.MODULE_ID,
    });
    const decoded = decodeDialoguePersistence(declaration);
    let represented = false;
    if (decoded.persistence) {
      const visual = emitDialoguePersistence(declaration, 'visual').join('\n');
      const api = emitDialoguePersistence(declaration, 'api').join('\n');
      const canonical = emitDialoguePersistence(decoded.persistence).join('\n');
      represented = [visual, api, canonical].some(prelude => {
        // auditWorkspace uses the frozen visual authoring presentation.
        const reconstructed = expected.lua.replace(visual, prelude);
        return originalPreamble === comparable(preamble(reconstructed, extractGlobalFunctions(reconstructed)), budget);
      });
    }
    if (!represented) {
      issue('UNSUPPORTED_MODULE_PREAMBLE', 'Module-level source is not represented by the reconstructed declarations and persistence helpers.');
    }
  }
  return issues;
}
