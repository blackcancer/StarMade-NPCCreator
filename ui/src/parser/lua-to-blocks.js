// parser/lua-to-blocks.js — Parse generated Lua back to Blockly workspace state
import { enrichSerializedBlock, reactionText, attachVarRefInput, resolveLuaNumeric } from '../generator/core.js';
import { decodeLuaStringContent } from '../../../src/emitter/LuaText.ts';
import { validateLuaIdentifier } from '../../../src/core/HookContract.ts';
import { resultGuardBody, RESULT_GUARD_PREFIX } from '../../../src/emitter/HookResultGuard.ts';
import { blockGrantField } from '../../../src/core/BlockGrantHook.ts';
import { createMetaItemHook, itemNumberField } from '../../../src/core/NativeItemHook.ts';
import { decodeStringExpression, extractDialogText, readCallArguments } from './lua-text.js';
import { validatePersistenceScope } from '../../../src/db/PersistenceScope.ts';
import { PURCHASE_INTENT_BINDING, stockPurchaseFields } from '../../../src/db/StockPurchase.ts';
import { QUEST_INVOCATION_BINDING, questIdentity, questInteger, questRewardAmounts } from '../../../src/db/QuestEffects.ts';
import { importCustomTables } from './lua-schema.js';
import { readLiveValueContract } from '../../../src/emitter/LiveValue.ts';
import { readDialogueDisplayHook, DIALOGUE_DISPLAY_MARKER } from '../../../src/core/DialogueDisplays.ts';
import { dialogueDisplayBlock } from '../generator/displays.js';
import { buildRuntimeCondition } from './runtime-values.js';
import { RUNTIME_VALUE_CONTEXT, RUNTIME_VALUE_HELPER, runtimeReference, readSqlReadContract } from '../../../src/emitter/RuntimeVariables.ts';
import { CUSTOM_HOOK_MARKER, SEQUENCE_HOOK_MARKER, BINARY_RESULT_TYPES, EXACT_RESULT_TYPES, nativeResultCodes, resultInput, validateResultCodes } from '../resultRoutes.js';
import { readBlockData } from '../generator/helpers.js';
import { readDialogueCustomEffectHook } from '../../../src/core/DialogueCustomEffects.ts';
import { extractGlobalFunctions } from './lua-functions.js';
import { isCompleteLuaCall, isImportScaffolding, maskLuaLongComments, luaTokens } from './lua-tokens.js';
import { auditLuaFidelity } from './lua-fidelity.js';
import { readDialogueConditionAuthoringHook, DIALOGUE_CONDITION_AUTHORING_MARKER, assertDialogueConditionResults } from '../../../src/core/DialogueConditionAuthoring.ts';
import { typedConditionBlock } from '../generator/typedConditions.js';
import { readDialogueQuestAuthoringHook } from '../../../src/core/DialogueQuestAuthoring.ts';
import { readDialogueJournaledAuthoringHook } from '../../../src/core/DialogueJournaledAuthoring.ts';
import { decodeDialogueJournaledAction } from '../../../src/core/DialogueJournaledActions.ts';
import { persistentBranchBlock, PERSISTENT_BRANCH_BLOCKS } from '../generator/persistentConditions.js';
import { readDialoguePersistentMutationHook, PERSISTENT_MUTATION_MARKER } from '../../../src/core/DialoguePersistentMutations.ts';
import { PERSISTENT_MUTATION_BLOCKS, persistentMutationBlock } from '../generator/persistentMutations.js';
import { DIALOGUE_WITHDRAWAL_MARKER, readDialogueWithdrawalHook } from '../../../src/core/DialogueInventory.ts';
import { readDialogueVariableHook, DIALOGUE_BOUND_ACTION_MARKER } from '../../../src/core/DialogueVariables.ts';
import { boundActionBlock } from '../generator/variables.js';
import { readDialogueCampaignHook } from '../../../src/core/DialogueCampaigns.ts';
import { projectCampaignBundle } from '../../../src/project/NpcProject.ts';
import { readDialogueWaitHook } from '../../../src/core/DialogueWaitAuthoring.ts';
import { normalizeNativeConstruction } from '../../../src/emitter/NativeConstructionImport.ts';


export const LUA_IMPORT_LIMITS = Object.freeze({
  sourceCharacters: 2 * 1024 * 1024,
  expandedCharacters: 8 * 1024 * 1024,
  processedLines: 50000,
  helperDepth: 64,
  graphNodes: 10000,
  renderedChoices: 10000,
  graphDepth: 128,
});

function parseLuaToBlocklyState(lua, context = {}) {
  if (typeof lua !== 'string') throw new Error('Lua import must be a string');
  if (lua.length > LUA_IMPORT_LIMITS.sourceCharacters) throw new Error('Lua import exceeds the source character limit');
  const originalSource = lua;
  lua = normalizeNativeConstruction(lua);

  // ── Step 1: Extract global function bodies + constants ─────────────────────
  const hookBodies  = Object.create(null);  // funcName → body string
  const hookArgDefs = Object.create(null);  // funcName → extra param names
  const fnBodies    = Object.create(null);  // any pre-create function body
  const fnArgDefs   = Object.create(null);  // any pre-create function arg names
  const constVals   = Object.create(null);  // priceLaser → 100000
  const globalVars  = [];  // standalone global vars before create()
  const contextualHooks = new Set();
  const importedActions = new Map(), expandedHelpers = new Set(), validatedGuards = new Set();

  const functions = extractGlobalFunctions(lua);
  const create = functions.find(fn => fn.name === 'create');
  if (!create || !/^dialogObject,\s*bindings$/.test(create.parameters)) throw new Error('No create() function found.');
  const beforeCreate = lua.slice(0, create.start);
  for (const fn of functions.filter(fn => fn.start < create.start)) {
    const fnName = fn.name;
    const argDefs = fn.parameters.split(',').map(s => s.trim()).filter(Boolean);
    const body = fn.body;
    fnBodies[fnName] = body;
    fnArgDefs[fnName] = argDefs;
    if (argDefs[0] === 'dialogObject') {
      hookBodies[fnName] = body;
      const contextual = argDefs[1] === '__npc_values';
      if (contextual) contextualHooks.add(fnName);
      hookArgDefs[fnName] = argDefs.slice(contextual ? 2 : 1);
    }
  }

  // Local runtime-helper assignments are not module globals or authored constants.
  let beforeCreateNoFns = '', previousEnd = 0;
  for (const fn of extractGlobalFunctions(lua, true)) {
    if (fn.start >= create.start) break;
    beforeCreateNoFns += lua.slice(previousEnd, fn.start);
    previousEnd = fn.end;
  }
  beforeCreateNoFns += lua.slice(previousEnd, create.start);

  // Match complete scalar assignments only, never an expression or source in
  // a long comment. All emitted module scalar spellings remain editable.
  beforeCreateNoFns = maskLuaLongComments(beforeCreateNoFns);
  const literalPattern = /(?:nil|true|false|-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|"(?:[^"\\]|\\.)*")/.source;
  const scalar = raw => /^"/.test(raw) ? decodeLuaStringContent(raw.slice(1, -1))
    : raw === 'nil' ? null : raw === 'true' || raw === 'false' ? raw === 'true' : Number(raw);
  const constRe = new RegExp('^\\s*(?:local\\s+)?(\\w+)\\s*=\\s*(' + literalPattern + ')\\s*;?\\s*$', 'gm');
  let cm;
  while ((cm = constRe.exec(beforeCreateNoFns)) !== null) {
    constVals[cm[1]] = scalar(cm[2]);
  }
  const globalVarRe = new RegExp('^\\s*(\\w+)\\s*=\\s*(' + literalPattern + ')\\s*;?\\s*$', 'gm');
  let gv;
  while ((gv = globalVarRe.exec(beforeCreateNoFns)) !== null) {
    const rawVal = gv[2];
    globalVars.push({
      type: 'npc_lua_var',
      x: 30,
      y: 40 + (globalVars.length * 88),
      fields: {
        NAME: gv[1],
        MODE: /^"/.test(rawVal) ? 'text' : /^(?:nil|true|false)$/.test(rawVal) ? 'raw' : 'number',
        VALUE: /^"/.test(rawVal)
          ? decodeLuaStringContent(rawVal.slice(1, -1))
          : String(rawVal),
      }
    });
  }

  // ── Step 2: Extract create() body ─────────────────────────────────────────
  const createBody = create.rawBody.replace(/^\r?\n/, '');
  const contexts = createBody.split('\n').filter(line => line.trim() === RUNTIME_VALUE_CONTEXT);
  if (contextualHooks.size && (contexts.length !== 1 || !beforeCreate.includes(RUNTIME_VALUE_HELPER))) throw new Error('INVALID_IMPORTED_RUNTIME_CONTEXT');

  // ── Step 3: Parse all declarations and wiring calls ───────────────────────
  const nodes       = Object.create(null); // varName → { text, ms }
  const hookInsts   = Object.create(null); // hookVarName → { funcName, params[] }
  const hookOf      = Object.create(null); // nodeVarName → hookVarName
  const reactionMap = Object.create(null); // nodeVarName → reactions[]
  const addCalls    = []; // { fromVar, targetVar, label }
  const liveMessages = new Map();
  const liveBindings = new Map();
  const capturedArguments = new Map();
  let   rootVar     = null;
  let declaredNodes = 0;
  let campaignSession = false;

  function toLogicalLines(body) {
    const lines = [];
    const rawLines = maskLuaLongComments(body).split(/\r?\n/);
    if (rawLines.length > LUA_IMPORT_LIMITS.processedLines) throw new Error('Lua import exceeds the processed line limit');
    let current = [];
    let balance = 0;
    let continuation = false;
    for (const rawLine of rawLines) {
      current.push(rawLine);
      const syntax = maskLuaStrings(rawLine).replace(/--[^\n]*/g, '').trimEnd();
      balance += countOpen(syntax);
      if (balance < 0) throw new Error('Unexpected Lua closing parenthesis');
      if (syntax.trim()) continuation = syntax.endsWith('..') || syntax.endsWith(',');
      if (balance === 0 && !continuation) {
        lines.push(current.join('\n'));
        current = [];
      }
    }
    if (current.length) throw new Error('Unterminated Lua statement');
    return lines;
  }

  const logicalLines = [];
  const pendingLines = toLogicalLines(createBody).map(line => ({ line, ancestors: [] })).reverse();
  let helperSeq = 0;
  let processedLines = 0;
  let expandedCharacters = createBody.length;
  while (pendingLines.length > 0) {
    processedLines++;
    const { line, ancestors } = pendingLines.pop();
    const trimmed = line.trim();
    const callM = trimmed.match(/^(\w+)\s*\((.*)\)\s*;?$/s);
    if (callM && callM[1] !== '_npcWaitBindEntry' && Object.hasOwn(fnBodies, callM[1]) && isCompleteLuaCall(trimmed)) {
      const fnName = callM[1];
      expandedHelpers.add(fnName);
      if (ancestors.includes(fnName)) throw new Error('Recursive Lua helper: ' + [...ancestors, fnName].join(' -> '));
      if (ancestors.length >= LUA_IMPORT_LIMITS.helperDepth) throw new Error('Lua import exceeds the helper depth limit');
      const body = fnBodies[fnName];
      const params = fnArgDefs[fnName];
      const args = readCallArguments('(' + callM[2] + ')');
      if (args.length !== params.length) throw new Error('Invalid Lua helper arity: ' + fnName);
      const helperLines = toLogicalLines(body);
      if (processedLines + pendingLines.length + helperLines.length > LUA_IMPORT_LIMITS.processedLines) throw new Error('Lua import exceeds the processed line limit');
      const locals = Array.from(new Set(Array.from(body.matchAll(/(?:^|\r?\n)\s*(?:local\s+)?(\w+)\s*=/g), match => match[1])
        .filter(v => !params.includes(v))));
      const prefix = `__${fnName}_${++helperSeq}_`;
      const replacements = new Map(locals.map(name => [name, prefix + name]));
      params.forEach((param, i) => replacements.set(param, args[i]));
      const expanded = helperLines.map(src => {
        let characters = src.length;
        if (expandedCharacters + characters > LUA_IMPORT_LIMITS.expandedCharacters) throw new Error('Lua import exceeds the expanded character limit');
        // Consume literals/comments as whole tokens; replacements are not rescanned.
        const line = src.replace(/"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'|(?:--)?\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*|\b[A-Za-z_]\w*\b/g,
          token => {
            const replacement = replacements.has(token) ? replacements.get(token) : token;
            characters += replacement.length - token.length;
            if (expandedCharacters + characters > LUA_IMPORT_LIMITS.expandedCharacters) throw new Error('Lua import exceeds the expanded character limit');
            return replacement;
          });
        expandedCharacters += characters;
        return { line, ancestors: [...ancestors, fnName] };
      });
      pendingLines.push(...expanded.reverse());
      continue;
    }
    logicalLines.push(line);
  }

  // Track comments and disabled state from preceding lines
  let _pendingComment = null;
  let _pendingDisabled = false;
  let _pendingMenuKind;
  let _pendingObjectiveId;
  // Also store per-hook and per-node disabled/comment info
  let _inDisabledBlock = false; // inside --[[ DISABLED ... --]]
  const issues = [];
  const moduleTail = lua.slice(create.end);
  if (luaTokens(moduleTail).some(token => token !== ';')) issues.push({
    code: 'UNSUPPORTED_MODULE_TAIL', statement: 1, text: moduleTail.trim().slice(0, 200),
  });
  const scaffolding = new Set();
  const waitBindings = new Map();
  let factoryConstructed = false, constructionReturned = false, postFactoryMutation = false;
  let statement = 0;
  const unrepresented = line => issues.push({ code: 'UNSUPPORTED_CREATE_STATEMENT', statement, text: line.slice(0, 200) });
  const auditCall = line => { if (!isCompleteLuaCall(line)) unrepresented(line); };

  for (const rawLine of logicalLines) {
    statement++;
    let line = rawLine.trim();

    // Disabled generated lines are emitted as comments, e.g.
    //   -- [DISABLED] local entry1 = ...
    // Parse the payload as normal Lua while carrying the disabled flag.
    const disabledCodeM = line.match(/^--\s*\[DISABLED\]\s+(.+)$/);
    _pendingDisabled = !!disabledCodeM;
    if (disabledCodeM) {
      _pendingDisabled = true;
      line = disabledCodeM[1].trim();
    }

    // ── Detect --[[ DISABLED block start / end ────────────────────────────────
    if (line === '--[[ DISABLED') { _inDisabledBlock = true; continue; }
    if (line === '--]]' && _inDisabledBlock) { _inDisabledBlock = false; continue; }

    if (line.startsWith('-- NPCC_OBJECTIVE_V1 ')) {
      const id = JSON.parse(line.slice('-- NPCC_OBJECTIVE_V1 '.length));
      if (_pendingObjectiveId !== undefined || typeof id !== 'string') throw new Error('INVALID_IMPORTED_OBJECTIVE');
      _pendingObjectiveId = id;
      continue;
    }

    // Do not expand/evaluate the native adapter. Its complete helper source is
    // checked by fidelity, and each attachment is checked against the graph.
    const waitBinding = /^_npcWaitBindEntry\(\s*(\w+)\s*,\s*bindings\s*,\s*(\w+)\s*\)\s*;?$/.exec(line);
    if (waitBinding) {
      if (!factoryConstructed || constructionReturned || _pendingDisabled || _inDisabledBlock
          || waitBindings.has(waitBinding[1])) throw new Error('INVALID_IMPORTED_WAIT_BINDING_ORDER');
      waitBindings.set(waitBinding[1], waitBinding[2]);
      continue;
    }
    if (factoryConstructed && line && !line.startsWith('--') && line !== 'return dSys') {
      postFactoryMutation = true;
      if (waitBindings.size) throw new Error('INVALID_IMPORTED_WAIT_BINDING_ORDER');
    }
    if (line === 'dSys:add(factory)' && !_pendingDisabled && !_inDisabledBlock) factoryConstructed = true;
    if (line === 'return dSys') constructionReturned = true;
    if (line.startsWith('-- NPCC_MENU_V1 ')) {
      const kind = line.slice('-- NPCC_MENU_V1 '.length);
      if (_pendingMenuKind || !['npc_say_menu', 'npc_confirm', 'npc_say'].includes(kind)) throw new Error('INVALID_IMPORTED_MENU_KIND');
      _pendingMenuKind = kind;
      continue;
    }
    if (line.startsWith('-- NPCC_COMMENT_V1 ')) {
      const comment = JSON.parse(line.slice('-- NPCC_COMMENT_V1 '.length));
      if (typeof comment !== 'string') throw new Error('INVALID_IMPORTED_COMMENT');
      _pendingComment = comment;
      continue;
    }
    if (/^-- (Dialog nodes|Hook instances|Root entry|Attach hooks|Hook reactions|Player choices)$/.test(line)) {
      _pendingComment = null;
      continue;
    }

    // ── Detect regular comments (potential block comments) ────────────────────
    if (line.startsWith('--') && !line.startsWith('--[[') && !line.startsWith('-- [DISABLED]')) {
      const commentText = line.replace(/^--\s*/, '').trim();
      // Accumulate multi-line comments
      if (_pendingComment) _pendingComment += '\n' + commentText;
      else _pendingComment = commentText;
      continue;
    }

    if (!line) { _pendingComment = null; _pendingDisabled = false; continue; }

    const liveMessage = /^local (__npc_text_\w+) = dialogObject:format\([\s\S]*\)$/.exec(line);
    if (liveMessage) {
      if (liveMessages.has(liveMessage[1]) || Object.hasOwn(nodes, liveMessage[1]) || Object.hasOwn(hookInsts, liveMessage[1])) throw new Error('Duplicate imported live message');
      liveMessages.set(liveMessage[1], extractDialogText(line, constVals));
      _pendingComment = null; _pendingDisabled = false;
      continue;
    }

    const session = /^local __npc_campaign_session = _campaignAttach\(([\s\S]*)\)$/.exec(line);
    if (session) {
      if (!context.project) throw new Error('WORKSPACE_CAMPAIGN_CONTEXT_REQUIRED');
      const authority = projectCampaignBundle(context.project, context.dialogueId, []), args = readCallArguments('(' + session[1] + ')');
      if (campaignSession || args.length !== 2 || args[0] !== 'dialogObject'
          || args[1] !== JSON.stringify(authority.npcDefinitionId)) throw new Error('INVALID_IMPORTED_CAMPAIGN_SESSION');
      campaignSession = true; _pendingComment = null; _pendingDisabled = false; continue;
    }
    const campaignBinding = /^bindings:put\("(__npc_live_instance_\d+)", function\(_liveDialog\) return (\w+)\(_liveDialog, (__npc_campaign_session, [\s\S]*)\) end\)$/.exec(line);
    if (campaignBinding) {
      if (!campaignSession || liveBindings.has(campaignBinding[1]) || Object.hasOwn(hookBodies, campaignBinding[1])
          || !Object.hasOwn(hookBodies, campaignBinding[2])) throw new Error('INVALID_IMPORTED_CAMPAIGN_BINDING');
      liveBindings.set(campaignBinding[1], { funcName: campaignBinding[2], params: readCallArguments('(' + campaignBinding[3] + ')'), contextual: false });
      _pendingComment = null; _pendingDisabled = false; continue;
    }
    const liveBinding = /^bindings:put\("(__npc_live_instance_\d+)", function\(_liveDialog\) return (\w+)\(_liveDialog, (__npc_text_\w+)\) end\)$/.exec(line);
    if (liveBinding) {
      if (liveBindings.has(liveBinding[1]) || Object.hasOwn(hookBodies, liveBinding[1])) throw new Error('Duplicate imported live binding');
      if (!liveMessages.has(liveBinding[3]) || !Object.hasOwn(hookBodies, liveBinding[2])) throw new Error('Unknown imported live binding target');
      liveBindings.set(liveBinding[1], { funcName: liveBinding[2], params: [liveBinding[3]], contextual: false });
      _pendingComment = null; _pendingDisabled = false;
      continue;
    }

    const capture = /^__npc_values\.bound_([1-9]\d*) = \{([\s\S]*)\}$/.exec(line);
    if (capture) {
      if (contexts.length !== 1 || !scaffolding.has(JSON.stringify(luaTokens(RUNTIME_VALUE_CONTEXT)))
          || capturedArguments.has(capture[1]) || liveBindings.has('__npc_context_instance_' + capture[1])) throw new Error('INVALID_IMPORTED_CONTEXT_CAPTURE');
      const values = readCallArguments('(' + capture[2] + ')');
      if (!values.length || values.some(value => !value || runtimeReference(value))) throw new Error('INVALID_IMPORTED_CONTEXT_CAPTURE');
      capturedArguments.set(capture[1], { values, disabled: _pendingDisabled || _inDisabledBlock });
      _pendingComment = null; _pendingDisabled = false;
      continue;
    }
    const contextBinding = /^bindings:put\("(__npc_context_instance_\d+)", function\(_contextDialog\) return (\w+)\(_contextDialog, __npc_values(.*?)\) end\)$/.exec(line);
    if (contextBinding) {
      if (contexts.length !== 1 || !beforeCreate.includes(RUNTIME_VALUE_HELPER)) throw new Error('INVALID_IMPORTED_RUNTIME_CONTEXT');
      if (liveBindings.has(contextBinding[1]) || Object.hasOwn(hookBodies, contextBinding[1])) throw new Error('Duplicate imported context binding');
      if (!Object.hasOwn(hookBodies, contextBinding[2])) throw new Error('Unknown imported context binding target');
      const suffix = contextBinding[3];
      if (suffix && !suffix.startsWith(', ')) throw new Error('INVALID_IMPORTED_CONTEXT_ARGUMENTS');
      const index = contextBinding[1].slice('__npc_context_instance_'.length);
      const capture = capturedArguments.get(index);
      if (capture && capture.disabled !== (_pendingDisabled || _inDisabledBlock)) throw new Error('INVALID_IMPORTED_CONTEXT_CAPTURE');
      const captured = capture?.values;
      let consumed = 0;
      const params = (suffix ? readCallArguments('(' + suffix.slice(2) + ')') : []).map(argument => {
        const reference = /^__npc_values\.bound_([1-9]\d*)\[([1-9]\d*)\]$/.exec(argument);
        if (reference) {
          if (!captured || reference[1] !== index || Number(reference[2]) !== ++consumed || consumed > captured.length) throw new Error('INVALID_IMPORTED_CONTEXT_CAPTURE_REFERENCE');
          return captured[consumed - 1];
        }
        // Older literal-only bindings are equivalent; expressions that used to
        // run at every callback must not silently become instance-bound values.
        if (runtimeReference(argument) || !captured && (liveMessages.has(argument)
            || /^(?:nil|true|false|-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')$/.test(argument))) return argument;
        throw new Error('UNCAPTURED_CONTEXT_ARGUMENT: preserve the original Lua');
      });
      if (captured && consumed !== captured.length) throw new Error('UNUSED_IMPORTED_CONTEXT_CAPTURE');
      liveBindings.set(contextBinding[1], { funcName: contextBinding[2], params, contextual: true });
      _pendingComment = null; _pendingDisabled = false;
      continue;
    }

    // ── Hook instance declaration (MUST come before TextEntry check) ─────────────
    // Both `local hook_FUNC =` and `hookVarName =` (vanilla)
    const hookInstM2 = line.match(/^(?:local\s+)?(\w+)\s*=\s*luajava\.newInstance\s*(\([^,]*(?:DialogTextEntryHookLua|HookLua)[^,]*,)/);
    if (hookInstM2) {
      auditCall(line);
      const varName = hookInstM2[1];
      const args = readCallArguments(line.slice(line.indexOf('(', line.indexOf('luajava.newInstance'))));
      if (args.length !== 3) throw new Error('Invalid imported hook constructor arity');
      if (!['HookLua', '"org.schema.game.common.data.player.dialog.DialogTextEntryHookLua"',
        "'org.schema.game.common.data.player.dialog.DialogTextEntryHookLua'"].includes(args[0])) unrepresented(line);
      let funcName = decodeStringExpression(args[1]);
      validateLuaIdentifier(funcName);
      if (!args[2].startsWith('{') || !args[2].endsWith('}')) throw new Error('Imported hook arguments must be a literal table');
      if (Object.hasOwn(nodes, varName) || Object.hasOwn(hookInsts, varName) || liveMessages.has(varName)) throw new Error('Duplicate imported declaration: ' + varName);
      let params = readCallArguments('(' + args[2].slice(1, -1) + ')');
      // Lua permits a trailing table separator, but not missing positional values.
      if (params.at(-1) === '') params.pop();
      if (params.some(param => !param)) throw new Error('Empty imported hook argument');
      const liveBindingName = liveBindings.has(funcName) ? funcName : undefined;
      if (liveBindings.has(funcName)) {
        if (params.length !== 0) throw new Error('Imported live binding must not have native arguments');
        const binding = liveBindings.get(funcName);
        funcName = binding.funcName; params = binding.params;
      }
      if (!Object.hasOwn(hookBodies, funcName)) throw new Error('Unknown imported hook function: ' + funcName);
      if (!hookArgDefs[funcName].includes('...') && hookArgDefs[funcName].length !== params.length) throw new Error('Imported hook argument count differs from function parameters');
      hookInsts[varName] = { funcName, params, liveBindingName };
      _pendingComment = null; _pendingDisabled = false;
      continue;
    }

    // ── TextEntry node declaration ───────────────────────────────────────────
    // Both `local VAR =` (NPCCreator) and `VAR =` (vanilla) are supported
    // CancelDialogEntry and TextEntry both create dialog nodes
    const nodeM = line.match(/^(?:local\s+)?(\w+)\s*=\s*luajava\.newInstance\s*\(\s*(?:"[^"]*(?:TextEntry|CancelDialogEntry)[^"]*"|TextEntry|CancelDialogEntry)\s*,\s*/);
    if (nodeM) {
      auditCall(line);
      const varName = nodeM[1];
      if (Object.hasOwn(nodes, varName) || Object.hasOwn(hookInsts, varName) || liveMessages.has(varName)) throw new Error('Duplicate imported declaration: ' + varName);
      if (++declaredNodes > LUA_IMPORT_LIMITS.graphNodes) throw new Error('Lua import exceeds the graph node limit');
      const args = readCallArguments(line.slice(line.indexOf('(', line.indexOf('luajava.newInstance'))));
      if (!['TextEntry', '"org.schema.game.common.data.player.dialog.TextEntry"',
        "'org.schema.game.common.data.player.dialog.TextEntry'"].includes(args[0])) unrepresented(line);
      const messageArray = liveMessages.has(args[1]) ? args[1] : undefined;
      const text = messageArray === undefined ? extractDialogText(line, constVals) : liveMessages.get(messageArray);
      const duration = Number(args[2]);
      if (args.length !== 3 || !/^\d+$/.test(args[2]) || !Number.isSafeInteger(duration)) throw new Error('Invalid imported TextEntry duration');
      nodes[varName] = {
        text,
        messageArray,
        ms: duration,
        disabled: _pendingDisabled || _inDisabledBlock,
        comment: _pendingComment,
        menuKind: _pendingMenuKind,
        objectiveQuestId: _pendingObjectiveId,
      };
      if (_pendingMenuKind && _pendingObjectiveId !== undefined) throw new Error('CONFLICTING_IMPORTED_NODE_METADATA');
      _pendingMenuKind = undefined;
      _pendingObjectiveId = undefined;
      _pendingComment = null; _pendingDisabled = false;
      continue;
    }

    // (hookInstM check moved to top of loop)

    // ── setRootEntry ──────────────────────────────────────────────────────────
    const rootM = line.match(/^factory:setRootEntry\s*\(\s*(\w+)\s*\)/);
    if (rootM) {
      auditCall(line);
      if (rootVar !== null) throw new Error('Multiple imported root declarations');
      rootVar = rootM[1]; continue;
    }

    // ── setHook ───────────────────────────────────────────────────────────────
    const hookM = line.match(/^(\w+):setHook\s*\(\s*(\w+)\s*\)/);
    if (hookM) {
      auditCall(line);
      if (Object.hasOwn(hookOf, hookM[1])) throw new Error('Duplicate imported hook attachment: ' + hookM[1]);
      hookOf[hookM[1]] = hookM[2]; continue;
    }

    const reactM = line.match(/^(\w+):addReaction\s*\(\s*(\w+)\s*,\s*(-?\d+)\s*,\s*(\w+)\s*\)/);
    if (reactM) {
      auditCall(line);
      if (!reactionMap[reactM[1]]) reactionMap[reactM[1]] = [];
      reactionMap[reactM[1]].push({ hookVar: reactM[2], code: Number(reactM[3]), targetVar: reactM[4] });
      continue;
    }

    // ── add() choice wiring ───────────────────────────────────────────────────
    // VAR:add(TARGET, "label") or VAR:add(TARGET, dialogObject:format("label"...))
    const addM = line.match(/^(\w+):add\s*\(\s*(\w+)\s*,/);
    if (addM) {
      auditCall(line);
      if (readCallArguments(line.slice(line.indexOf('('))).length !== 2) unrepresented(line);
      const label = extractDialogText(line, constVals);
      addCalls.push({ fromVar: addM[1], targetVar: addM[2], label, disabled: _pendingDisabled || _inDisabledBlock });
      continue;
    }
    const scaffold = JSON.stringify(luaTokens(line).filter(token => token !== ';'));
    if (!isImportScaffolding(line) || scaffolding.has(scaffold)) unrepresented(line);
    else scaffolding.add(scaffold);
  }

  if (_pendingMenuKind) throw new Error('UNATTACHED_IMPORTED_MENU_KIND');
  if (_pendingObjectiveId !== undefined) throw new Error('UNATTACHED_IMPORTED_OBJECTIVE');
  for (const index of capturedArguments.keys()) {
    if (!liveBindings.has('__npc_context_instance_' + index)) throw new Error('UNUSED_IMPORTED_CONTEXT_CAPTURE');
  }
  if (!rootVar) throw new Error('No factory:setRootEntry() found.');
  if (!Object.hasOwn(nodes, rootVar)) throw new Error('Unknown imported root node: ' + rootVar);
  if (nodes[rootVar].objectiveQuestId !== undefined) throw new Error('UNSUPPORTED_ROOT_OBJECTIVE');
  for (const { fromVar, targetVar } of addCalls) {
    if (!Object.hasOwn(nodes, fromVar) || !Object.hasOwn(nodes, targetVar)) throw new Error('Unknown imported choice node');
  }
  for (const [node, hook] of Object.entries(hookOf)) {
    if (!Object.hasOwn(nodes, node) || !Object.hasOwn(hookInsts, hook)) throw new Error('Unknown imported hook attachment');
    if (nodes[node].menuKind) throw new Error('HOOKED_IMPORTED_MENU');
    if (nodes[node].objectiveQuestId !== undefined) throw new Error('HOOKED_IMPORTED_OBJECTIVE');
  }
  for (const [node, reactions] of Object.entries(reactionMap)) {
    const codes = new Set();
    for (const reaction of reactions) {
      if (!Object.hasOwn(nodes, node) || !Object.hasOwn(nodes, reaction.targetVar)) throw new Error('Unknown imported reaction node');
      if (hookOf[node] !== reaction.hookVar) throw new Error('Unattached imported reaction hook');
      if (codes.has(reaction.code)) throw new Error('Duplicate imported reaction result: ' + reaction.code);
      codes.add(reaction.code);
    }
  }

  // Unwrap only canonical compiler guards matching this attachment's reactions.
  // Modified guards must never silently turn into an unguarded custom action.
  const unwrapped = new Map();
  for (const [node, hook] of Object.entries(hookOf)) {
    const instance = hookInsts[hook];
    if (!instance.funcName.startsWith(RESULT_GUARD_PREFIX)) continue;
    const body = hookBodies[instance.funcName];
    const original = /^local _ok, _result = pcall\((\w+), dialogObject, \.\.\.\)/.exec(body)?.[1];
    const codes = (reactionMap[node] || []).map(reaction => reaction.code);
    if (!original || original.startsWith(RESULT_GUARD_PREFIX) || !Object.hasOwn(hookBodies, original) || codes.length === 0
        || JSON.stringify(hookArgDefs[instance.funcName]) !== '["..."]'
        || body.split('\n').map(line => line.trim()).join('\n') !== resultGuardBody(original, codes).map(line => line.trim()).join('\n')) {
      throw new Error('Invalid imported result guard: ' + instance.funcName);
    }
    if (!hookArgDefs[original].includes('...') && hookArgDefs[original].length !== instance.params.length) throw new Error('Imported guarded hook argument count differs from function parameters');
    unwrapped.set(hook, { ...instance, funcName: original });
    validatedGuards.add(instance.funcName);
  }
  for (const [hook, instance] of unwrapped) hookInsts[hook] = instance;

  // Strip only the compiler-owned pending self-edge after checking its guard,
  // binder and all four authored outcomes. Imported mutations remain errors.
  for (const [node, hook] of Object.entries(hookOf)) {
    const instance = hookInsts[hook];
    const source = hookBodies[instance.funcName];
    const wait = isCustomSourceProfile(source) ? null : readDialogueWaitHook(source);
    if (!wait) continue;
    const routes = reactionMap[node] || [];
    if (postFactoryMutation || !constructionReturned || waitBindings.get(node) !== hook || !unwrapped.has(hook) || nodes[node].disabled
        || nodes[node].ms !== 0 || instance.params.length
        || addCalls.some(choice => choice.fromVar === node) || routes.length !== 5
        || !routes.some(route => route.code === -1 && route.targetVar === node)
        || [0, 1, 2, 3].some(code => !routes.some(route => route.code === code))) {
      throw new Error('INVALID_IMPORTED_WAIT_PROTOCOL');
    }
    waitBindings.delete(node);
    reactionMap[node] = routes.filter(route => route.code !== -1);
  }
  if (waitBindings.size) throw new Error('UNATTACHED_IMPORTED_WAIT_BINDING');

  const bindingOwners = new Map([...liveBindings.keys()].map(name => [name, 0]));
  for (const hook of Object.values(hookInsts)) {
    if (hook.liveBindingName !== undefined) bindingOwners.set(hook.liveBindingName, bindingOwners.get(hook.liveBindingName) + 1);
    if (hook.funcName.startsWith('liveValueHook_') && !isCustomSourceProfile(hookBodies[hook.funcName])
        && hook.liveBindingName === undefined) throw new Error('IMPORTED_LIVE_VALUE_REQUIRES_CLOSURE');
    if (contextualHooks.has(hook.funcName) !== !!liveBindings.get(hook.liveBindingName)?.contextual) throw new Error('IMPORTED_CONTEXT_REQUIRES_CLOSURE');
    if (readDialogueCampaignHook(hookBodies[hook.funcName], hookArgDefs[hook.funcName], hook.params)
        && (!campaignSession || hook.liveBindingName === undefined)) throw new Error('IMPORTED_CAMPAIGN_REQUIRES_CLOSURE');
  }
  for (const count of bindingOwners.values()) if (count !== 1) throw new Error('SHARED_OR_UNUSED_IMPORTED_LIVE_BINDING');

  // A display array belongs to exactly one native text node and one read hook.
  const liveOwnership = new Map([...liveMessages.keys()].map(message => [message, { displays: 0, readers: 0 }]));
  for (const node of Object.values(nodes)) if (node.messageArray !== undefined) liveOwnership.get(node.messageArray).displays++;
  for (const hook of Object.values(hookOf)) for (const param of hookInsts[hook].params) {
    if (liveOwnership.has(param)) liveOwnership.get(param).readers++;
  }
  for (const owner of liveOwnership.values()) if (owner.displays !== 1 || owner.readers !== 1) throw new Error('SHARED_OR_UNUSED_IMPORTED_LIVE_MESSAGE');

  // ── Step 4: Build choice map ───────────────────────────────────────────────
  const choiceMap = Object.create(null);
  for (const c of addCalls) {
    if (!choiceMap[c.fromVar]) choiceMap[c.fromVar] = [];
    choiceMap[c.fromVar].push(c);
  }

  // ── Step 5: Build Blockly state ───────────────────────────────────────────
  if (originalSource !== lua) {
    const graphReference = target => ({ type: 'npc_graph_ref', fields: { TARGET: target } });
    const budget = { choices: 0, actions: 0, menus: [], importedActions, graphResolver: graphReference, graphDisplays: new Map() };
    const definitions = new Map();
    // Validate readers before rendering text definitions. A display remains an
    // independently addressable node, including when a choice reaches it first.
    for (const [id, node] of Object.entries(nodes)) {
      const instance = hookInsts[hookOf[id]];
      if (!instance) continue;
      const block = buildActionBlock(instance.funcName, hookBodies[instance.funcName], instance.params,
        hookArgDefs[instance.funcName], constVals, reactionMap[id] || [], nodes, id, choiceMap,
        hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap, budget);
      applyNodeMetadata(block, node);
      enrichSerializedBlock(block, { ...readBlockData(block), graphNodeId: id });
      definitions.set(id, block);
    }
    for (const [id, node] of Object.entries(nodes)) {
      if (definitions.has(id)) continue;
      const display = budget.graphDisplays.get(id);
      if (node.messageArray !== undefined && !display) throw new Error('UNREPRESENTED_GRAPH_DISPLAY');
      const block = { type: 'npc_graph_node', fields: { TEXT: display ? display.text : node.text, MS: node.ms } };
      let first, previous;
      for (const choice of choiceMap[id] || []) {
        const button = { type: 'npc_graph_choice', fields: { LABEL: choice.label, TARGET: choice.targetVar } };
        if (choice.disabled) button.enabled = false;
        if (previous) previous.next = { block: button }; else first = button;
        previous = button;
      }
      if (first) attachStatementInput(block, 'CHOICES', first);
      applyNodeMetadata(block, node);
      enrichSerializedBlock(block, { ...readBlockData(block), graphNodeId: id,
        ...(node.menuKind === undefined ? {} : { menuKind: node.menuKind }),
        ...(node.objectiveQuestId === undefined ? {} : { objectiveQuestId: node.objectiveQuestId }) });
      definitions.set(id, block);
    }
    const root = { type: 'npc_graph_root', x: 30, y: 40, fields: {}, inputs: { ENTRY: { block: definitions.get(rootVar) } } };
    const scopes = [...beforeCreate.matchAll(/^-- NPCC_PERSISTENCE_SCOPE_V1 ([^\r\n]*)$/gm)];
    if (scopes.length > 1) throw new Error('AMBIGUOUS_PERSISTENCE_SCOPE');
    if (scopes.length) {
      const [projectId, moduleId, extra] = scopes[0][1].split(' ');
      if (extra !== undefined) throw new Error('INVALID_PERSISTENCE_SCOPE');
      const scope = validatePersistenceScope({ projectId, moduleId });
      Object.assign(root.fields, { PROJECT_ID: scope.projectId, MODULE_ID: scope.moduleId });
    }
    const detached = [...definitions].filter(([id]) => id !== rootVar).map(([, block], index) =>
      Object.assign(block, { x: 700 + Math.floor(index / 32) * 600, y: 40 + (index % 32) * 240 }));
    const state = { blocks: { languageVersion: 0, blocks: [...globalVars, root, ...detached, ...importCustomTables(beforeCreateNoFns)] } };
    issues.push(...auditLuaFidelity(lua, state, functions, importedActions, expandedHelpers, validatedGuards, context));
    return { npcImport: { version: 1, source: originalSource, issues }, ...state };
  }
  const rootNode = nodes[rootVar];
  let greetingBlock = {
    type: 'npc_greeting', x: 30, y: 40 + (globalVars.length * 88) + (globalVars.length ? 40 : 0),
    fields: { TEXT: rootNode.text, MS: rootNode.ms }
  };
  if (hookOf[rootVar]) {
    const instance = hookInsts[hookOf[rootVar]];
    const source = hookBodies[instance.funcName], parameters = hookArgDefs[instance.funcName];
    const campaign = readDialogueCampaignHook(source, parameters, instance.params);
    if (campaign) {
      greetingBlock = buildActionBlock(instance.funcName, source, instance.params, parameters, constVals,
        reactionMap[rootVar] || [], nodes, rootVar, choiceMap, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap,
        { choices: 0, actions: 0, menus: [], importedActions });
      greetingBlock.extraState.campaignRoot = true;
      Object.assign(greetingBlock, { x: 30, y: 40 });
      Object.assign(greetingBlock.fields, { TEXT: rootNode.text, MS: rootNode.ms });
    } else {
      const typed = readDialogueConditionAuthoringHook(source);
      if (!typed || typed.origin !== 'greeting' || parameters.length || instance.params.length
          || choiceMap[rootVar]?.length || rootNode.messageArray !== undefined) {
        throw new Error('UNSUPPORTED_ROOT_HOOK: A greeting cannot preserve this root action; keep the original Lua.');
      }
      const routes = reactionMap[rootVar] || [];
      assertDialogueConditionResults(routes.map(route => route.code));
      const thenVar = routes.find(route => route.code === 0).targetVar;
      const elseVar = routes.find(route => route.code === -1).targetVar;
      const branches = [thenVar, elseVar];
      if (thenVar === elseVar || branches.includes(rootVar) || branches.some(id => hookOf[id]
          || nodes[id].messageArray !== undefined || nodes[id].menuKind
          || nodes[id].objectiveQuestId !== undefined || nodes[id].comment || nodes[id].disabled)) {
        throw new Error('UNSUPPORTED_CONDITIONAL_GREETING_SHAPE: preserve the original Lua.');
      }
      greetingBlock = enrichSerializedBlock({ ...greetingBlock, type: 'npc_cond_greeting', fields: {
        TEXT_THEN: nodes[thenVar].text, MS_THEN: nodes[thenVar].ms,
        TEXT_ELSE: nodes[elseVar].text, MS_ELSE: nodes[elseVar].ms,
      }, inputs: { COND: { block: typedConditionBlock(typed.condition) } } }, {
        waitText: rootNode.text, waitMs: rootNode.ms,
      });
      const budget = { choices: 0, actions: 0, menus: [], importedActions };
      for (const [index, id] of branches.entries()) {
        const choices = choiceMap[id] || [];
        if (choices.length) greetingBlock.inputs[index === 0 ? 'CHOICES_THEN' : 'CHOICES_ELSE'] = { block:
          buildChoiceChain(choices, nodes, hookOf, hookInsts, hookBodies, hookArgDefs, choiceMap, reactionMap,
            new Set([rootVar, id]), constVals, budget) };
      }
      importedActions.set(greetingBlock, { name: instance.funcName, body: source, parameters, arguments: instance.params });
    }
  }
  applyNodeMetadata(greetingBlock, rootNode);
  const scopes = [...beforeCreate.matchAll(/^-- NPCC_PERSISTENCE_SCOPE_V1 ([^\r\n]*)$/gm)];
  if (scopes.length > 1) throw new Error('AMBIGUOUS_PERSISTENCE_SCOPE');
  if (scopes.length === 1) {
    const [projectId, moduleId, extra] = scopes[0][1].split(' ');
    if (extra !== undefined) throw new Error('INVALID_PERSISTENCE_SCOPE');
    const scope = validatePersistenceScope({ projectId, moduleId });
    greetingBlock.fields.PROJECT_ID = scope.projectId;
    greetingBlock.fields.MODULE_ID = scope.moduleId;
  }

  const rootChoices = choiceMap[rootVar] || [];
  if (rootChoices.length > 0) {
    const chain = buildChoiceChain(rootChoices, nodes, hookOf, hookInsts, hookBodies, hookArgDefs, choiceMap, reactionMap, new Set([rootVar]), constVals, { choices: 0, actions: 0, menus: [], importedActions });
    greetingBlock.inputs = { ...greetingBlock.inputs, CHOICES: { block: chain } };
  }

  const state = { blocks: { languageVersion: 0, blocks: [...globalVars, greetingBlock, ...importCustomTables(beforeCreateNoFns)] } };
  issues.push(...auditLuaFidelity(lua, state, functions, importedActions, expandedHelpers, validatedGuards, context));
  return { npcImport: { version: 1, source: originalSource, issues }, ...state };
}

// ── Count unbalanced open parens (for continuation detection) ────────────────
function countOpen(code) {
  let n = 0;
  for (const c of code) { if (c === '(') n++; else if (c === ')') n--; }
  return n;
}

/** Resolve a parsed TextEntry variable into plain Blockly text. */
function nodeText(varName, nodes) {
  return nodes[varName].text;
}

/** Convert a parsed TextEntry variable into a serialized npc_say block. */
function textNodeAsSay(varName, nodes) {
  const block = {
    type: 'npc_say',
    fields: {
      TEXT: nodeText(varName, nodes),
      MS: nodes[varName].ms,
    }
  };
  return applyNodeMetadata(block, nodes[varName]);
}

/** Use Blockly's real icon serialization rather than ignored custom extraState. */
function applyNodeMetadata(block, node) {
  if (node.disabled) block.enabled = false;
  if (node.comment) block.icons = { comment: { text: node.comment, pinned: false, height: 80, width: 160 } };
  return block;
}

/** Retain secondary nodes that have no separate editable Blockly block. */
function nodeMetadata(node) {
  return { text: node.text, ms: node.ms, comment: node.comment, disabled: node.disabled };
}

/** Attach a serialized statement input to a block when a child exists. */
function attachStatementInput(block, inputName, child) {
  if (!child) return block;
  block.inputs = block.inputs || {};
  block.inputs[inputName] = { block: child };
  return block;
}

function maskLuaStrings(expression) {
  return expression.replace(/"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'/g, literal => ' '.repeat(literal.length));
}

function stripOuterParensExpr(expr) {
  expr = expr.trim();
  while (expr.startsWith('(') && expr.endsWith(')')) {
    const syntax = maskLuaStrings(expr);
    let depth = 0;
    let wraps = true;
    for (let i = 0; i < expr.length; i++) {
      const ch = syntax[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (depth === 0 && i < expr.length - 1) { wraps = false; break; }
    }
    if (!wraps) break;
    expr = expr.slice(1, -1).trim();
  }
  return expr;
}

function splitTopLevelBool(expr, op) {
  let depth = 0;
  const syntax = maskLuaStrings(expr);
  for (let i = 0; i < expr.length; i++) {
    const ch = syntax[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (depth === 0 && syntax.slice(i, i + op.length + 2) === ` ${op} `) {
      return [expr.slice(0, i).trim(), expr.slice(i + op.length + 2).trim()];
    }
  }
  return null;
}

function numericInput(token) {
  if (runtimeReference(token)) return 0;
  if (!/^-?\d+(?:\.\d+)?$/.test(token)) throw new Error('Unsupported imported numeric input');
  return Number(token);
}

function attachRuntimeInput(block, field, token, mode) {
  const name = runtimeReference(token);
  if (name) {
    block.fields[field] = mode === 'number' ? 0 : '';
    attachVarRefInput(block, field + '_VAR', name);
  }
}

function buildConditionBlockFromExpression(expr, depth = 0) {
  if (depth > 64) throw new Error('Condition nesting exceeds 64 levels');
  expr = stripOuterParensExpr(expr);
  if (!expr) throw new Error('Empty imported condition');

  let m = expr.match(/^dialogObject:getEntity\(\)\s*~=\s*nil\s+and\s+(.+)$/);
  if (m) return buildConditionBlockFromExpression(m[1], depth + 1);

  // Split the lowest precedence operator first; Lua evaluates not > and > or.
  const orParts = splitTopLevelBool(expr, 'or');
  if (orParts) {
    return {
      type: 'npc_cond_or',
      inputs: {
        A: { block: buildConditionBlockFromExpression(orParts[0], depth + 1) },
        B: { block: buildConditionBlockFromExpression(orParts[1], depth + 1) },
      }
    };
  }

  const andParts = splitTopLevelBool(expr, 'and');
  if (andParts) {
    return {
      type: 'npc_cond_and',
      inputs: {
        A: { block: buildConditionBlockFromExpression(andParts[0], depth + 1) },
        B: { block: buildConditionBlockFromExpression(andParts[1], depth + 1) },
      }
    };
  }

  if (expr.startsWith('not ')) {
    return {
      type: 'npc_cond_not',
      inputs: { COND: { block: buildConditionBlockFromExpression(expr.slice(4).trim(), depth + 1) } }
    };
  }

  const runtimeCondition = buildRuntimeCondition(expr);
  if (runtimeCondition) return runtimeCondition;

  m = expr.match(/^dialogObject:getEntity\(\):(getCredits|getHealth|getMaxHealth|getFactionId|getCurrentSectorId)\(\)\s*(>=|<=|==|~=|>|<)\s*(-?\d+(?:\.\d+)?)$/);
  if (m) {
    const methodToType = {
      getCredits: 'credits',
      getHealth: 'health',
      getMaxHealth: 'maxHealth',
      getFactionId: 'factionId',
      getCurrentSectorId: 'sectorId',
    };
    return {
      type: 'npc_cond_player_value',
      fields: {
        VALUE_TYPE: methodToType[m[1]],
        OP: m[2],
        VALUE: Number(m[3]),
      }
    };
  }

  m = expr.match(/^dialogObject:getEntity\(\):isCreativeModeEnabled\(\)\s*==\s*(true|false)$/);
  if (m) {
    return { type: 'npc_cond_flag', fields: { FLAG: 'creative', EXPECT: m[1] } };
  }

  m = expr.match(/^dialogObject:isConverationPartnerInTeam\(\)\s*==\s*(true|false)$/);
  if (m) {
    return { type: 'npc_cond_flag', fields: { FLAG: 'inTeam', EXPECT: m[1] } };
  }

  m = expr.match(/^dialogObject:isAtBlock\(\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*\)$/);
  if (m) {
    return {
      type: 'npc_cond_is_at_block',
      fields: { X: parseInt(m[1]), Y: parseInt(m[2]), Z: parseInt(m[3]) }
    };
  }

  m = expr.match(/^_dbGetPlayerValue\("([^"]+)",\s*"([^"]+)",\s*(?:dialogObject:getOwnName\(\)|_playerKey\(dialogObject\)),\s*(.+?)\)\s*(>=|<=|==|~=|>|<)\s*(.+)$/);
  if (m) {
    return {
      type: 'npc_cond_sqlite_value',
      fields: {
        TABLE: m[1],
        COL: m[2],
        DEFAULT: m[3].trim(),
        OP: m[4],
        VALUE: m[5].trim(),
      }
    };
  }

  m = expr.match(/^_dbGetPlayerNumber\("([^"]+)",\s*"([^"]+)",\s*(?:dialogObject:getOwnName\(\)|_playerKey\(dialogObject\)),\s*(-?\d+(?:\.\d+)?)\)\s*(>=|<=|==|~=|>|<)\s*(-?\d+(?:\.\d+)?)$/);
  if (m) {
    return {
      type: 'npc_cond_sqlite_number',
      fields: {
        TABLE: m[1],
        COL: m[2],
        DEFAULT: Number(m[3]),
        OP: m[4],
        VALUE: Number(m[5]),
      }
    };
  }

  m = expr.match(/^_dbGetPlayerText\("([^"]+)",\s*"([^"]+)",\s*(?:dialogObject:getOwnName\(\)|_playerKey\(dialogObject\)),\s*"([^"]*)"\)\s*(==|~=)\s*"([^"]*)"$/);
  if (m) {
    return {
      type: 'npc_cond_sqlite_text',
      fields: {
        TABLE: m[1],
        COL: m[2],
        DEFAULT: m[3],
        OP: m[4],
        VALUE: m[5],
      }
    };
  }

  m = expr.match(/^_dbHasPlayerRow\("([^"]+)",\s*(?:dialogObject:getOwnName\(\)|_playerKey\(dialogObject\))\)\s*==\s*(true|false)$/);
  if (m) {
    return {
      type: 'npc_cond_sqlite_exists',
      fields: {
        TABLE: m[1],
        EXPECT: m[2],
      }
    };
  }

  // Quest-specific legacy keys must be recognized before generic memory keys.
  m = expr.match(/^_questStatus\((?:dialogObject:getOwnName\(\)|_playerKey\(dialogObject\)),\s*"((?:[^"\\]|\\.)*)"\)\s*==\s*"([^"]*)"$/) ||
       expr.match(/^_memGetText\((?:dialogObject:getOwnName\(\)|_playerKey\(dialogObject\)),\s*"quest:([^":]+):status",\s*""\)\s*==\s*"([^"]*)"$/);
  if (m) return { type: 'npc_cond_quest_status', fields: { QUEST_ID: decodeLuaStringContent(m[1]), STATUS: m[2] } };

  m = expr.match(/^_questStep\((?:dialogObject:getOwnName\(\)|_playerKey\(dialogObject\)),\s*"((?:[^"\\]|\\.)*)"\)\s*(>=|<=|==|~=|>|<)\s*(-?\d+(?:\.\d+)?)$/) ||
       expr.match(/^_memGetNumber\((?:dialogObject:getOwnName\(\)|_playerKey\(dialogObject\)),\s*"quest:([^":]+):step",\s*0\)\s*(>=|<=|==|~=|>|<)\s*(-?\d+(?:\.\d+)?)$/);
  if (m) return { type: 'npc_cond_quest_step', fields: { QUEST_ID: decodeLuaStringContent(m[1]), OP: m[2], STEP: Number(m[3]) } };

  m = expr.match(/^_memGetNumber\((?:dialogObject:getOwnName\(\)|_playerKey\(dialogObject\)),\s*"([^"]+)",\s*(-?\d+(?:\.\d+)?)\)\s*(>=|<=|==|~=|>|<)\s*(-?\d+(?:\.\d+)?)$/);
  if (m) {
    return {
      type: 'npc_cond_memory_number',
      fields: {
        KEY: m[1],
        DEFAULT: Number(m[2]),
        OP: m[3],
        VALUE: Number(m[4]),
      }
    };
  }

  m = expr.match(/^_memGetText\((?:dialogObject:getOwnName\(\)|_playerKey\(dialogObject\)),\s*"([^"]+)",\s*"([^"]*)"\)\s*(==|~=)\s*"([^"]*)"$/);
  if (m) {
    return {
      type: 'npc_cond_memory_text',
      fields: {
        KEY: m[1],
        DEFAULT: m[2],
        OP: m[3],
        VALUE: m[4],
      }
    };
  }

  m = expr.match(/^_memHas\((?:dialogObject:getOwnName\(\)|_playerKey\(dialogObject\)),\s*"([^"]+)"\)\s*==\s*(true|false)$/);
  if (m) {
    return {
      type: 'npc_cond_memory_exists',
      fields: {
        KEY: m[1],
        EXPECT: m[2],
      }
    };
  }

  return { type: 'npc_cond_custom', fields: { EXPR: expr } };
}

/** Journaled callbacks must retain their instance-bound scalar invocation ID. */
function questInvocation(params) {
  if (params.length !== 1 || luaTokens(params[0]).join(' ') !== luaTokens(QUEST_INVOCATION_BINDING).join(' ')) {
    throw new Error('UNSUPPORTED_QUEST_INVOCATION: preserve the original Lua');
  }
}

function questLiteral(token) {
  if (!/^"(?:[^"\\]|\\.)*"$/.test(token)) throw new Error('UNSUPPORTED_QUEST_LITERAL');
  return decodeLuaStringContent(token.slice(1, -1));
}

function readQuestChange(body, params, argDefs) {
  const call = /_questChange\s*\(/.exec(body);
  if (!call) return null;
  const typed = readDialogueQuestAuthoringHook(body, argDefs, params);
  if (typed) return { questId: typed.questId, action: { 'quest-start': 'start', 'quest-set-step': 'step', 'quest-fail': 'fail' }[typed.kind],
    step: typed.kind === 'quest-fail' ? 0 : typed.step };
  questInvocation(params);
  const args = readCallArguments(body.slice(call.index + call[0].length - 1));
  if (args.length !== 5 || args[0] !== 'dialogObject' || args[1] !== '(...)') throw new Error('UNSUPPORTED_QUEST_CHANGE');
  const action = questLiteral(args[3]);
  if (!['start', 'step', 'fail'].includes(action)) throw new Error('UNSUPPORTED_QUEST_CHANGE');
  return { questId: questIdentity(questLiteral(args[2])), action, step: questInteger(args[4], 0, 2147483647) };
}

/** Recognize the exact two-choice offer shape without inventing missing data. */
function readQuestOffer(choices, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap) {
  if (choices.length !== 2) return null;
  const [accept, refuse] = choices;
  const hook = hookInsts[hookOf[accept.targetVar]];
  if (!hook) return null;
  const change = readQuestChange(hookBodies[hook.funcName], hook.params, hookArgDefs[hook.funcName]);
  const quest = hookBodies[hook.funcName].match(/_questSet\(player,\s*"((?:[^"\\]|\\.)*)",\s*"active",\s*(\d+)\)/);
  if (!quest && (!change || change.action !== 'start')) return null;
  const reactions = reactionMap[accept.targetVar] || [];
  if (reactions.length !== 1 || reactions[0].code !== 0) return null;
  return { accept, refuse, questId: change ? change.questId : decodeLuaStringContent(quest[1]),
    step: change ? change.step : Number(quest[2]), acceptedVar: reactions[0].targetVar };
}

// ── Build a linked chain of choice blocks ─────────────────────────────────────
function buildChoiceChain(list, nodes, hookOf, hookInsts, hookBodies, hookArgDefs, choiceMap, reactionMap, visited, constVals, budget) {
  let head, previous;
  budget.menus.push(list[0].fromVar);
  try {
    for (const choice of list) {
      if (++budget.choices > LUA_IMPORT_LIMITS.renderedChoices) throw new Error('Lua import exceeds the rendered choice limit');
      const block = buildSingleChoice(choice, nodes, hookOf, hookInsts, hookBodies, hookArgDefs, choiceMap, reactionMap, new Set(visited), constVals, budget);
      if (choice.disabled) block.enabled = false;
      if (previous) previous.next = { block };
      else head = block;
      previous = block;
    }
    return head;
  } finally { budget.menus.pop(); }
}

/** A terminal button says its target text; only an actual menu back-link navigates. */
function buildSingleChoice(choice, nodes, hookOf, hookInsts, hookBodies, hookArgDefs, choiceMap, reactionMap, visited, constVals, budget) {
  const { targetVar, label } = choice;
  if (visited.has(targetVar)) {
    const index = budget.menus.lastIndexOf(targetVar);
    if (index < 0) throw new Error('UNREPRESENTABLE_ACTION_BACK_LINK: preserve the original Lua');
    return enrichSerializedBlock({ type: 'npc_goback', fields: { LABEL: label } }, { menuBackDepth: budget.menus.length - 1 - index });
  }
  if (visited.size >= LUA_IMPORT_LIMITS.graphDepth) throw new Error('Lua import exceeds the graph depth limit');
  const action = buildContinuationTarget(targetVar, nodes, choiceMap, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap, constVals, budget, visited);
  return enrichSerializedBlock({ type: 'npc_choice', fields: { LABEL: label }, inputs: { ACTIONS: { block: action } } },
    { nodeText: nodes[targetVar].text, nodeMs: nodes[targetVar].ms });
}

/** Reconstruct a hookless menu without discarding its button destinations. */
function buildMenuTarget(targetVar, nodes, choiceMap, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap, constVals, budget, ancestors) {
  if (ancestors.has(targetVar)) throw new Error('UNREPRESENTABLE_MENU_REENTRY: preserve the original Lua');
  if (ancestors.size >= LUA_IMPORT_LIMITS.graphDepth) throw new Error('Lua import exceeds the graph depth limit');
  if (++budget.actions > LUA_IMPORT_LIMITS.graphNodes) throw new Error('Lua import exceeds the rendered action limit');
  const visited = new Set(ancestors); visited.add(targetVar);
  const node = nodes[targetVar], subChoices = choiceMap[targetVar] || [];
  const continuation = child => buildContinuationTarget(child, nodes, choiceMap, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap, constVals, budget, visited);
  if (node.menuKind === 'npc_say') {
    if (subChoices.length !== 1 || subChoices[0].label !== 'Continue' || (subChoices[0].disabled && !node.disabled)) throw new Error('INVALID_IMPORTED_SAY_CONTINUATION');
    if (++budget.choices > LUA_IMPORT_LIMITS.renderedChoices) throw new Error('Lua import exceeds the rendered choice limit');
    const spoken = textNodeAsSay(targetVar, nodes);
    spoken.next = { block: continuation(subChoices[0].targetVar) };
    return spoken;
  }
  if (node.objectiveQuestId !== undefined) {
    if (subChoices.length > 1) throw new Error('INVALID_IMPORTED_OBJECTIVE_CHOICES');
    const objective = enrichSerializedBlock({ type: 'npc_quest_objective', fields: {
      QUEST_ID: node.objectiveQuestId, TEXT: node.text,
    } }, { nodeMs: node.ms, continueLabel: subChoices[0]?.label, continueDisabled: subChoices[0]?.disabled });
    if (subChoices.length) {
      if (++budget.choices > LUA_IMPORT_LIMITS.renderedChoices) throw new Error('Lua import exceeds the rendered choice limit');
      if (visited.has(subChoices[0].targetVar)) throw new Error('UNREPRESENTABLE_OBJECTIVE_BACK_LINK');
      budget.menus.push(targetVar);
      try { objective.next = { block: continuation(subChoices[0].targetVar) }; }
      finally { budget.menus.pop(); }
    }
    return applyNodeMetadata(objective, node);
  }
  const offer = node.menuKind === undefined ? readQuestOffer(subChoices, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap) : null;
  const confirm = node.menuKind === 'npc_confirm' || (node.menuKind === undefined && subChoices.length === 2
    && subChoices.every(choice => !visited.has(choice.targetVar) && !hookOf[choice.targetVar] && !choiceMap[choice.targetVar]?.length));
  if (offer || confirm) {
    if (subChoices.length !== 2) throw new Error('INVALID_IMPORTED_CONFIRM_CHOICES');
    if (subChoices.some(choice => choice.disabled && !node.disabled)) throw new Error('UNREPRESENTABLE_DISABLED_MENU_BUTTON');
    budget.choices += 2;
    if (budget.choices > LUA_IMPORT_LIMITS.renderedChoices) throw new Error('Lua import exceeds the rendered choice limit');
    budget.menus.push(targetVar);
    try {
      const block = offer ? { type: 'npc_quest_offer', fields: { QUEST_ID: offer.questId, OFFER_TEXT: node.text,
        ACCEPT_LABEL: offer.accept.label, REFUSE_LABEL: offer.refuse.label, STEP: offer.step } }
        : { type: 'npc_confirm', fields: { TEXT: node.text, MS: node.ms, YES_LABEL: subChoices[0].label, NO_LABEL: subChoices[1].label } };
      if (offer) {
        const start = hookInsts[hookOf[offer.accept.targetVar]];
        budget.importedActions.set(block, { name: start.funcName, body: hookBodies[start.funcName],
          parameters: hookArgDefs[start.funcName], arguments: start.params, attachment: 'quest-offer-start' });
        enrichSerializedBlock(block, { offerNode: nodeMetadata(node), startNode: nodeMetadata(nodes[offer.accept.targetVar]) });
        attachStatementInput(block, 'ACCEPTED', continuation(offer.acceptedVar));
        attachStatementInput(block, 'REFUSED', continuation(offer.refuse.targetVar));
      } else {
        // Confirmation action sockets cannot represent a direct ancestor-menu link.
        if (subChoices.some(choice => visited.has(choice.targetVar))) throw new Error('UNREPRESENTABLE_CONFIRM_BACK_LINK');
        attachStatementInput(block, 'YES', continuation(subChoices[0].targetVar));
        attachStatementInput(block, 'NO', continuation(subChoices[1].targetVar));
      }
      return applyNodeMetadata(block, node);
    } finally { budget.menus.pop(); }
  }
  const menu = { type: 'npc_say_menu', fields: { TEXT: node.text, MS: node.ms } };
  if (subChoices.length) attachStatementInput(menu, 'CHOICES', buildChoiceChain(subChoices, nodes, hookOf, hookInsts, hookBodies, hookArgDefs, choiceMap, reactionMap, visited, constVals, budget));
  return applyNodeMetadata(menu, node);
}

// Success-only actions can preserve a linear chain through their next socket.
const LINEAR_STORAGE_ACTIONS = new Set([
  'npc_sqlite_get',
  'npc_sqlite_set', 'npc_sqlite_increment', 'npc_memory_set', 'npc_memory_increment',
  'npc_rep_add', 'npc_rep_set', 'npc_rep_reset', 'npc_cooldown_set', 'npc_cooldown_clear',
  'npc_stock_init', 'npc_stock_add', 'npc_stock_reset', 'npc_flag_set', 'npc_world_set',
  'npc_quest_start', 'npc_quest_set_step', 'npc_quest_complete', 'npc_quest_fail', 'npc_quest_reward',
  'npc_send_message', 'npc_set_conv_state', 'npc_auto_sequence', 'npc_say',
]);

/** Resolve an action result without flattening a hook into its waiting text. */
function buildContinuationTarget(child, nodes, choiceMap, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap, constVals, budget, seen) {
  if (child === undefined) return undefined;
  if (budget.graphResolver) return budget.graphResolver(child);
  const instance = hookInsts[hookOf[child]];
  if (instance) return buildActionBlock(instance.funcName, hookBodies[instance.funcName], instance.params,
    hookArgDefs[instance.funcName], constVals, reactionMap[child] || [], nodes, child,
    choiceMap, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap, budget, seen);
  if (choiceMap[child]?.length || nodes[child].menuKind || nodes[child].objectiveQuestId !== undefined) return buildMenuTarget(child, nodes, choiceMap, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap, constVals, budget, seen);
  if (++budget.actions > LUA_IMPORT_LIMITS.graphNodes) throw new Error('Lua import exceeds the rendered action limit');
  return textNodeAsSay(child, nodes);
}

/** Rebuild successive actions iteratively, retaining terminal text and rejecting cycles. */
function buildActionBlock(funcName, body, boundParams, argDefs, constVals, reactions, nodes, targetVar, choiceMap, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap, budget, ancestors = new Set()) {
  let head, previous;
  const seen = new Set(ancestors);
  const buildContinuation = (child, menuVar) => {
    if (menuVar === undefined) return buildContinuationTarget(child, nodes, choiceMap, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap, constVals, budget, seen);
    const menuAncestors = new Set(seen); menuAncestors.add(menuVar);
    budget.menus.push(menuVar);
    try { return buildContinuationTarget(child, nodes, choiceMap, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap, constVals, budget, menuAncestors); }
    finally { budget.menus.pop(); }
  };
  while (true) {
    if (seen.has(targetVar)) throw new Error('CYCLIC_ACTION_CONTINUATION');
    if ([...seen].filter(ancestor => hookOf[ancestor]).length >= LUA_IMPORT_LIMITS.graphDepth) throw new Error('Lua import exceeds the action chain limit');
    if (++budget.actions > LUA_IMPORT_LIMITS.graphNodes) throw new Error('Lua import exceeds the rendered action limit');
    seen.add(targetVar);
    const shared = body.startsWith(DIALOGUE_DISPLAY_MARKER) || body.split('\n')[0] === DIALOGUE_DISPLAY_MARKER.trimEnd()
      ? readDialogueDisplayHook(body, argDefs) : null;
    // The explicit custom-source profile owns its body even when the author's
    // function name resembles a generated live reader. Full declaration checks
    // still run in decodeActionBlock; no marker becomes an effect certificate.
    const legacy = shared || isCustomSourceProfile(body) ? null : readLiveValueContract(funcName, body, argDefs);
    const live = shared ? { text: shared.text, ms: shared.duration } : legacy;
    const action = shared ? dialogueDisplayBlock(shared) : legacy ? { type: legacy.spec.type, fields: legacy.spec.fields }
      : decodeActionBlock(funcName, body, boundParams, argDefs, constVals, reactions, nodes, targetVar, choiceMap, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap, buildContinuation, Boolean(budget.graphResolver));
    if (live) enrichSerializedBlock(action, { ...readBlockData(action), displayHookName: funcName,
      ...(shared ? { displayProfile: 'canonical-v1' } : {}) });
    if (legacy && !body.split('\n')[1]?.trim().startsWith('-- NPCC_DISPLAY_V1')) {
      enrichSerializedBlock(action, { ...readBlockData(action), displayProfile: 'legacy-v1' });
    }
    if (action.type === 'npc_set_conv_state' && !reactions.some(reaction => reaction.code === -1)) {
      enrichSerializedBlock(action, { ...readBlockData(action), communicationProfile: 'legacy-v1' });
    }
    if (action.type === 'npc_take_item' && !action.fields?.QUEST_ID && !body.startsWith(DIALOGUE_WITHDRAWAL_MARKER)) {
      enrichSerializedBlock(action, { ...readBlockData(action), inventoryProfile: 'legacy-v1' });
    }
    if (!body.startsWith(DIALOGUE_BOUND_ACTION_MARKER)
        && boundParams.some(value => runtimeReference(value) || Object.hasOwn(constVals, value))) {
      enrichSerializedBlock(action, { ...readBlockData(action), runtimeProfile: 'legacy-v1' });
    }
    const additionalAttachments = [];
    if (action.type === 'npc_quest_offer_advanced' && action.extraState?.graphStatus !== true) {
      const offerVar = reactions.find(route => route.code === 0).targetVar;
      const acceptedVar = choiceMap[offerVar][0].targetVar;
      const start = hookInsts[hookOf[acceptedVar]];
      additionalAttachments.push({ name: start.funcName, body: hookBodies[start.funcName],
        parameters: hookArgDefs[start.funcName], arguments: start.params, attachment: 'advanced-quest-offer-start' });
    }
    budget.importedActions.set(action, { name: funcName, body, parameters: argDefs, arguments: boundParams, additionalAttachments });
    if (PERSISTENT_MUTATION_BLOCKS.has(action.type) && !body.startsWith(PERSISTENT_MUTATION_MARKER)) {
      enrichSerializedBlock(action, { ...readBlockData(action), persistenceProfile: 'legacy-v1' });
    }
    if ((['npc_check_credits', 'npc_check_player_value', 'npc_check_flag', 'npc_is_at_block', 'npc_if_condition', 'npc_check_inventory'].includes(action.type)
        || PERSISTENT_BRANCH_BLOCKS.has(action.type))
        && !body.startsWith(DIALOGUE_CONDITION_AUTHORING_MARKER)) {
      enrichSerializedBlock(action, { ...readBlockData(action), conditionProfile: 'legacy-v1' });
    }
    if (EXACT_RESULT_TYPES.has(action.type)
        && !(action.type === 'npc_set_conv_state' && reactions.length === 1 && reactions[0].code === 0)) {
      if (BINARY_RESULT_TYPES.has(action.type)) {
        delete action.fields.SUCCESS; delete action.fields.FAIL;
      }
      const allowed = nativeResultCodes(action.type, action.fields.STATE);
      action.extraState = { resultCodes: validateResultCodes(reactions.map(reaction => reaction.code)) };
      for (const reaction of reactions) {
        if (allowed && !allowed.includes(reaction.code)) throw new Error('UNSUPPORTED_NATIVE_RESULT: ' + action.type + '/' + reaction.code);
        const input = resultInput(action.type, reaction.code);
        if (!action.inputs?.[input]) attachStatementInput(action, input, buildContinuation(reaction.targetVar));
      }
    }
    if (!live && action.type !== 'npc_say') enrichSerializedBlock(action, { ...readBlockData(action),
      waitText: nodes[targetVar].text, waitMs: nodes[targetVar].ms,
      reactions: reactions.map(reaction => ({ code: reaction.code, text: nodes[reaction.targetVar].text, targetVar: reaction.targetVar })) });
    applyNodeMetadata(action, nodes[targetVar]);
    if (previous) previous.next = { block: action };
    else head = action;
    // Exact result sockets already own their complete continuations. They are
    // not a second linear next-chain, even if their block also has a legacy form.
    if (action.extraState?.resultCodes !== undefined) return head;
    if (live) {
      if (reactions.length !== 1 || reactions[0].code !== 0) throw new Error('INVALID_IMPORTED_LIVE_VALUE_ROUTING');
      const displayVar = reactions[0].targetVar, display = nodes[displayVar];
      if (display.messageArray !== boundParams[0] || display.text !== (shared?.labels?.reading ?? 'Reading value...') || hookOf[displayVar] || display.ms !== live.ms || display.disabled !== nodes[targetVar].disabled
          || nodes[targetVar].ms !== 0 || nodes[targetVar].text !== (shared?.labels?.reading ?? 'Reading value...') || choiceMap[targetVar]?.length) throw new Error('INVALID_IMPORTED_LIVE_VALUE_DISPLAY');
      const choices = choiceMap[displayVar] || [];
      if (choices.length > 1 || choices.length === 1 && choices[0].label !== (shared?.labels?.continue ?? 'Continue')) throw new Error('UNSUPPORTED_IMPORTED_LIVE_VALUE_CONTINUATION');
      if (budget.graphResolver) {
        budget.graphDisplays.set(displayVar, live);
        enrichSerializedBlock(action, { ...readBlockData(action), graphDisplayTarget: displayVar });
        return head;
      }
      if (choices.length === 0) return head;
      targetVar = choices[0].targetVar;
    } else {
      if (!LINEAR_STORAGE_ACTIONS.has(action.type) || reactions.length === 0) return head;
      if (['npc_quest_complete', 'npc_quest_reward'].includes(action.type) && /_questReward\s*\(/.test(body)) {
        if (reactions.length !== 2 || !reactions.some(r => r.code === 0) || !reactions.some(r => r.code === 1)) throw new Error('UNSUPPORTED_QUEST_RESULTS');
        attachStatementInput(action, 'FAIL', buildContinuation(reactions.find(r => r.code === 1).targetVar));
        targetVar = reactions.find(r => r.code === 0).targetVar;
      } else {
        if (reactions.length !== 1 || reactions[0].code !== 0) throw new Error('UNSUPPORTED_LINEAR_RESULTS: preserve the original Lua');
        targetVar = reactions[0].targetVar;
      }
    }
    if (budget.graphResolver) {
      action.next = { block: buildContinuation(targetVar) };
      return head;
    }
    const instance = hookInsts[hookOf[targetVar]];
    if (!instance) {
      action.next = { block: buildContinuation(targetVar) };
      return head;
    }
    previous = action;
    funcName = instance.funcName; body = hookBodies[funcName]; boundParams = instance.params; argDefs = hookArgDefs[funcName];
    reactions = reactionMap[targetVar] || [];
  }
}

// ── Map hook body + bound params to a Blockly action block ───────────────────
/** Exact source-profile marker, not a capability or declaration-body certificate. */
function isCustomSourceProfile(body) {
  return typeof body === 'string' && body.split(/\r?\n/, 1)[0].trim() === CUSTOM_HOOK_MARKER;
}

function decodeActionBlock(funcName, body, boundParams, argDefs, constVals, reactions, nodes, targetVar, choiceMap, hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap, buildContinuation, graphMode = false) {
  const wait = isCustomSourceProfile(body) ? null : readDialogueWaitHook(body);
  if (wait) {
    const block = { type: 'npc_wait_until', fields: { WAIT_PROFILE: 'bounded-v1', WAIT: nodes[targetVar].text,
      INTERVAL_MS: String(wait.intervalMs), TIMEOUT_MS: String(wait.timeoutMs) },
      inputs: { COND: { block: typedConditionBlock(wait.condition) } } };
    for (const [code, socket] of ['DONE', 'TIMEOUT', 'FAILURE', 'CANCELLED'].entries())
      attachStatementInput(block, socket, buildContinuation(reactions.find(route => route.code === code).targetVar));
    return block;
  }
  const campaign = readDialogueCampaignHook(body, argDefs, boundParams);
  if (campaign) return { type: 'npc_campaign_transition', fields: { QUEST_REF: campaign.questId, TRANSITION_REF: campaign.transitionId } };
  const declared = readDialogueCustomEffectHook(body, funcName, argDefs, boundParams);
  if (declared) return enrichSerializedBlock({ type: declared.presentation === 'sequence' ? 'npc_auto_sequence' : 'npc_custom_hook', fields: {
    NAME: declared.name, BODY: declared.body.join('\n'), SOURCE_MODE: 'declared',
    EFFECT_CONTRACT: JSON.stringify(declared.contract), PARAMETER_BINDINGS: JSON.stringify(declared.parameters),
  } },
    { customEffect: declared, parameterNames: declared.parameters.map(parameter => parameter.name) });
  if (body.split(/\r?\n/)[0] === CUSTOM_HOOK_MARKER) return customHookBlock(funcName, body.slice(CUSTOM_HOOK_MARKER.length).trimStart(), boundParams, argDefs);
  const withdrawal = readDialogueWithdrawalHook(body, argDefs, boundParams);
  if (withdrawal) return { type: 'npc_take_item', fields: { ITEM_TYPE: withdrawal.typeId, COUNT: withdrawal.count, QUEST_ID: '' } };
  const variable = readDialogueVariableHook(body, argDefs, boundParams);
  if (variable) {
    if ('runtimeRead' in variable) {
      const read = variable.runtimeRead;
      if (read.defaultValue !== null && typeof read.defaultValue === 'object') throw new Error('UNSUPPORTED_EDITOR_RUNTIME_DEFAULT');
      return { type: 'npc_sqlite_get', fields: { TABLE: read.table, COL: read.column, VAR: read.variable,
        DEFAULT: read.defaultValue === null ? 'nil' : typeof read.defaultValue === 'string' ? JSON.stringify(read.defaultValue) : String(read.defaultValue) } };
    }
    return boundActionBlock(variable.action, variable.bindings, constVals);
  }
  const journaled = readDialogueJournaledAuthoringHook(body, argDefs, boundParams);
  if (journaled?.kind === 'stock-purchase') return { type: 'npc_stock_sell', fields: {
    SHOP_ID: journaled.shopId, ITEM_TYPE: journaled.typeId, COUNT: journaled.count, PRICE: journaled.price,
    COOLDOWN_ID: journaled.cooldownId, COOLDOWN_SEC: journaled.cooldownMs === 0 ? 86400 : journaled.cooldownMs / 1000,
  } };
  if (journaled?.kind === 'daily-reward') return { type: 'npc_daily_reward', fields: {
    ACTION_ID: journaled.actionId, CREDITS: journaled.credits, DURATION_SEC: journaled.durationMs / 1000,
  } };
  const mutation = readDialoguePersistentMutationHook(body, argDefs, boundParams);
  if (mutation) return persistentMutationBlock(mutation);
  const typed = readDialogueConditionAuthoringHook(body);
  if (typed) {
    if (boundParams.length || argDefs.length) throw new Error('INVALID_TYPED_CONDITION_BINDINGS');
    assertDialogueConditionResults(reactions.map(reaction => reaction.code));
    const condition = typed.condition;
    let block = { type: 'npc_if_condition', fields: {}, inputs: {} };
    switch (typed.origin) {
      case 'credits':
        block = { type: 'npc_check_credits', fields: { AMOUNT: typeof condition.amount === 'object' ? 0 : condition.amount } };
        if (typeof condition.amount === 'object') attachVarRefInput(block, 'AMOUNT_VAR', condition.amount.name);
        break;
      case 'player-value': {
        block = { ...typedConditionBlock(condition), type: 'npc_check_player_value' };
        break;
      }
      case 'membership': block = condition.kind === 'in-team' ? { type: 'npc_check_flag', fields: { FLAG: 'inTeam', EXPECT: String(condition.expected) } }
        : { ...typedConditionBlock(condition), type: 'npc_check_flag' }; break;
      case 'position': block = { ...typedConditionBlock(condition), type: 'npc_is_at_block' }; break;
      case 'inventory': block = { type: 'npc_check_inventory', fields: { ITEM_TYPE: condition.typeId, COUNT: condition.count } }; break;
      case 'greeting': case 'if': block.inputs.COND = { block: typedConditionBlock(condition) }; break;
      default: block = persistentBranchBlock(condition, typed.origin); break;
    }
    attachStatementInput(block, 'THEN', buildContinuation(reactions.find(r => Number(r.code) === 0)?.targetVar));
    attachStatementInput(block, 'ELSE', buildContinuation(reactions.find(r => Number(r.code) === -1)?.targetVar));
    return block;
  }
  const sequence = body.split(/\r?\n/)[0] === SEQUENCE_HOOK_MARKER;
  if (sequence || /^sequenceHook_/.test(funcName)) {
    const block = customHookBlock(funcName, sequence ? body.slice(SEQUENCE_HOOK_MARKER.length).trimStart() : body, boundParams, argDefs);
    block.type = 'npc_auto_sequence';
    block.fields.NAME = funcName.replace(/^sequenceHook_/, '');
    return block;
  }
  const sqlRead = readSqlReadContract(body);
  if (sqlRead) return enrichSerializedBlock({ type: 'npc_sqlite_get', fields: sqlRead.fields }, { runtimeProfile: 'legacy-v1' });
  const questAction = readDialogueQuestAuthoringHook(body, argDefs, boundParams);
  if (questAction) {
    const fields = { QUEST_ID: questAction.questId };
    switch (questAction.kind) {
      case 'quest-start': case 'quest-set-step':
        return { type: questAction.kind === 'quest-start' ? 'npc_quest_start' : 'npc_quest_set_step', fields: { ...fields, STEP: questAction.step } };
      case 'quest-fail': return { type: 'npc_quest_fail', fields };
      case 'quest-handover': return { type: 'npc_take_item', fields: { ...fields, OPERATION_ID: questAction.operationId,
        ITEM_TYPE: questAction.typeId, COUNT: questAction.count, STEP: questAction.nextStep } };
      case 'quest-complete': return { type: 'npc_quest_complete', fields: { ...fields, REWARD_CREDITS: questAction.credits,
        REWARD_ITEM: questAction.typeId, REWARD_COUNT: questAction.count } };
      case 'quest-reward': return { type: 'npc_quest_reward', fields: { ...fields, OPERATION_ID: questAction.operationId,
        SUCCESS: nodeText(reactions.find(reaction => reaction.code === 0)?.targetVar, nodes, 'Reward received!'),
        CREDITS: questAction.credits, ITEM: questAction.typeId, COUNT: questAction.count,
        NPC_ID: questAction.reputationNpcId, REP_DELTA: questAction.reputationDelta,
        FLAG_NAME: questAction.flagName, FLAG_VALUE: String(questAction.flagValue) } };
    }
  }
  // Resolve bound parameter values into named args
  // argDefs = ['x','y','z'] from function signature (if any)
  // boundParams = ['8','9','9','true'] from hook instance
  const namedArgs = Object.create(null);
  for (let i = 0; i < argDefs.length; i++) {
    namedArgs[argDefs[i]] = boundParams[i];
  }
  const boundToken = token => Object.hasOwn(namedArgs, token) ? namedArgs[token] : token;
  const nativeArguments = (method, arity) => {
    const call = new RegExp('dialogObject:' + method + '\\s*\\(').exec(body);
    if (!call) throw new Error('Unsupported imported native item call: ' + method);
    const args = readCallArguments(body.slice(call.index + call[0].length - 1));
    if (args.length !== arity) throw new Error('Unsupported imported native item arity: ' + method);
    return args.map(boundToken);
  };
  // The placeholder is never a runtime value: the connected reference owns it.
  const numericToken = token => runtimeReference(token) ? 1 : Object.hasOwn(constVals, token) ? constVals[token] : /^-?\d+$/.test(token) ? Number(token) : NaN;
  const referenceToken = token => runtimeReference(token) || (Object.hasOwn(constVals, token) ? token : '');
  const resultInputs = (block, mapping) => {
    for (const reaction of reactions) {
      if (!Object.hasOwn(mapping, reaction.code)) throw new Error('Unsupported imported item/crew result');
      attachStatementInput(block, mapping[reaction.code], buildContinuation(reaction.targetVar));
    }
    return enrichSerializedBlock(block, reactionMeta);
  };
  const firstCallArg = (body.match(/\(\s*([A-Za-z_]\w*|-?\d+(?:\.\d+)?)\s*\)/) || [])[1] || '';
  let price = resolveLuaNumeric(firstCallArg, body, constVals);
  // Hire hook body has no price argument; generated function name carries it.
  const hirePriceM = funcName.match(/^hireHookFunc_(\d+)/);
  if (hirePriceM && !firstCallArg) price = Number(hirePriceM[1]);
  const priceVarName = (firstCallArg && constVals && Object.prototype.hasOwnProperty.call(constVals, firstCallArg)) ? firstCallArg : '';
  const reactionMeta = {
    waitText: nodes[targetVar].text,
    waitMs: nodes[targetVar].ms,
    reactions: reactions.map(r => ({
      code: r.code,
      text: nodes[r.targetVar].text,
      targetVar: r.targetVar,
    })),
  };

  const paidCall = /_paidBlockActivation\s*\(/.exec(body);
  if (paidCall) {
    if (!journaled) questInvocation(boundParams);
    const args = journaled?.kind === 'paid-block-activation'
      ? ['dialogObject', '(...)', String(journaled.price), String(journaled.x), String(journaled.y), String(journaled.z), String(journaled.active)]
      : readCallArguments(body.slice(paidCall.index + paidCall[0].length - 1));
    if (args.length !== 7 || args[0] !== 'dialogObject' || args[1] !== '(...)' || !['true', 'false'].includes(args[6])) throw new Error('UNSUPPORTED_PAID_ACTIVATION');
    const fields = {
      PRICE: questInteger(args[2], 0, Number.MAX_SAFE_INTEGER),
      X: questInteger(args[3], -2147483648, 2147483647),
      Y: questInteger(args[4], -2147483648, 2147483647),
      Z: questInteger(args[5], -2147483648, 2147483647), STATE: args[6],
    };
    const routes = new Map(reactions.map(r => [r.code, r.targetVar]));
    if (reactions.length !== 5 || [0, 1, -1, -2, 2].some(code => !routes.has(code))) throw new Error('UNSUPPORTED_PAID_ACTIVATION_RESULTS');
    const pendingVar = routes.get(2), pending = nodes[pendingVar], choices = choiceMap[pendingVar] || [];
    // Global reaction validation already requires an attached hook. Rejecting
    // a hook here therefore also rules out reactions on the confirmation node.
    if (hookOf[pendingVar] || pending.disabled !== nodes[targetVar].disabled
        || choices.length !== 1 || choices[0].targetVar !== targetVar) throw new Error('UNSUPPORTED_PAID_ACTIVATION_CONFIRMATION');
    if (!graphMode) {
      fields.PENDING_TEXT = pending.text;
      fields.CONFIRM_LABEL = choices[0].label;
    }
    const block = { type: 'npc_paid_activate', fields };
    for (const [code, input] of [[0, 'SUCCESS'], [-1, 'REFUSED'], [-2, 'NO_CREDITS']]) {
      attachStatementInput(block, input, buildContinuation(routes.get(code)));
    }
    if (graphMode || routes.get(1) !== routes.get(0)) attachStatementInput(block, 'ALREADY_ACTIVE', buildContinuation(routes.get(1)));
    if (graphMode) {
      block.extraState = { graphPending: true };
      attachStatementInput(block, 'PENDING', buildContinuation(pendingVar));
    }
    return enrichSerializedBlock(block, { ...reactionMeta, pendingMs: pending.ms, pendingComment: pending.comment });
  }

  // ── Advanced quest offer ──────────────────────────────────────────────────
  const advOfferM = body.match(/local\s+status\s*=\s*_questStatus\(player,\s*"((?:[^"\\]|\\.)*)"\)[\s\S]*?status\s*==\s*"complete"\s+then\s+return\s+2\s+end[\s\S]*?status\s*==\s*"active"\s+then\s+return\s+1\s+end[\s\S]*?return\s+0/);
  if (advOfferM || questAction?.kind === 'quest-offer-status') {
    const observedQuestId = questAction?.kind === 'quest-offer-status' ? questAction.questId : decodeLuaStringContent(advOfferM[1]);
    const offerVar    = reactions.find(r => Number(r.code) === 0)?.targetVar;
    const activeVar   = reactions.find(r => Number(r.code) === 1)?.targetVar;
    const completeVar = reactions.find(r => Number(r.code) === 2)?.targetVar;
    // Explicit references own the menu/start nodes separately. Preserve a typed
    // status predicate instead of duplicating a composite offer subtree.
    if (graphMode) {
      if (!offerVar || !activeVar || !completeVar || reactions.length !== 3) throw new Error('Incomplete imported advanced quest offer');
      const block = { type: 'npc_quest_offer_advanced', fields: { QUEST_ID: observedQuestId }, extraState: { graphStatus: true } };
      attachStatementInput(block, 'OFFER', buildContinuation(offerVar));
      attachStatementInput(block, 'ALREADY_ACTIVE', buildContinuation(activeVar));
      attachStatementInput(block, 'ALREADY_COMPLETE', buildContinuation(completeVar));
      return enrichSerializedBlock(block, reactionMeta);
    }
    const offer = readQuestOffer(choiceMap[offerVar] || [], hookOf, hookInsts, hookBodies, hookArgDefs, reactionMap);
    if (!offer || !activeVar || !completeVar || reactions.length !== 3 || offer.questId !== observedQuestId) throw new Error('Incomplete imported advanced quest offer');
    const block = {
      type: 'npc_quest_offer_advanced',
      fields: {
        QUEST_ID: observedQuestId,
        OFFER_TEXT: nodeText(offerVar, nodes, 'Will you take this mission?'),
        ACCEPT_LABEL: offer.accept.label,
        REFUSE_LABEL: offer.refuse.label,
        STEP: offer.step,
      }
    };
    attachStatementInput(block, 'ACCEPTED', buildContinuation(offer.acceptedVar, offerVar));
    attachStatementInput(block, 'REFUSED', buildContinuation(offer.refuse.targetVar, offerVar));
    attachStatementInput(block, 'ALREADY_ACTIVE', buildContinuation(activeVar));
    attachStatementInput(block, 'ALREADY_COMPLETE', buildContinuation(completeVar));
    return enrichSerializedBlock(block, { ...reactionMeta,
      offerNode: nodeMetadata(nodes[offerVar]), startNode: nodeMetadata(nodes[offer.accept.targetVar]) });
  }

  const questChange = readQuestChange(body, boundParams, argDefs);
  if (questChange) return { type: { start: 'npc_quest_start', step: 'npc_quest_set_step', fail: 'npc_quest_fail' }[questChange.action],
    fields: { QUEST_ID: questChange.questId, ...(questChange.action === 'fail' ? {} : { STEP: questChange.step }) } };

  const questTake = /_questTake\s*\(/.exec(body);
  if (questTake) {
    questInvocation(boundParams);
    const args = readCallArguments(body.slice(questTake.index + questTake[0].length - 1));
    if (args.length !== 7 || args[0] !== 'dialogObject' || args[1] !== '(...)') throw new Error('UNSUPPORTED_QUEST_HANDOVER');
    return enrichSerializedBlock({ type: 'npc_take_item', fields: {
      QUEST_ID: questIdentity(questLiteral(args[2])), OPERATION_ID: questIdentity(questLiteral(args[3])),
      ITEM_TYPE: blockGrantField(args[4], 'TYPE'), COUNT: blockGrantField(args[5], 'COUNT'),
      STEP: questInteger(args[6], 1, 2147483647),
    } }, reactionMeta);
  }
  const questReward = /_questReward\s*\(/.exec(body);
  if (questReward) {
    questInvocation(boundParams);
    const args = readCallArguments(body.slice(questReward.index + questReward[0].length - 1));
    if (args.length !== 12 || args[0] !== 'dialogObject' || args[1] !== '(...)' ||
        !['true', 'false'].includes(args[4]) || !['true', 'false'].includes(args[11])) throw new Error('UNSUPPORTED_QUEST_REWARD');
    const questId = questIdentity(questLiteral(args[2])), operationId = questIdentity(questLiteral(args[3]));
    const { credits, item, count } = questRewardAmounts(args[5], args[6], args[7]);
    const npcId = questLiteral(args[8]), delta = questInteger(args[9], -2147483648, 2147483647), flag = questLiteral(args[10]);
    if (args[4] === 'true') {
      if (operationId !== 'complete' || npcId !== '' || delta !== 0 || flag !== '' || args[11] !== 'true') throw new Error('UNSUPPORTED_QUEST_COMPLETION');
      return { type: 'npc_quest_complete', fields: { QUEST_ID: questId, REWARD_CREDITS: credits, REWARD_ITEM: item, REWARD_COUNT: count } };
    }
    const success = /^\s*-- NPCC_QUEST_REWARD_SUCCESS_V1 (.+)$/m.exec(body);
    if (!success) throw new Error('UNSUPPORTED_QUEST_REWARD_TITLE');
    return { type: 'npc_quest_reward', fields: { QUEST_ID: questId, OPERATION_ID: operationId,
      SUCCESS: questLiteral(success[1]), CREDITS: credits, ITEM: item, COUNT: count,
      NPC_ID: npcId, REP_DELTA: delta, FLAG_NAME: flag, FLAG_VALUE: args[11] } };
  }

  // Legacy rewards remain visible, but cannot acquire fabricated identities.
  if (/^questRewardHook_/.test(funcName)) {
    const credsM = body.match(/getCredits\(\)\s*\+\s*(-?\d+(?:\.\d+)?)/);
    const itemM  = body.match(/giveType\s*\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)/);
    const repM   = body.match(/_repAdd\(player,\s*"([^"]+)",\s*(-?\d+(?:\.\d+)?)\)/);
    const flagM  = body.match(/_flagSet\(player,\s*"([^"]+)",\s*(true|false)\)/);
    return enrichSerializedBlock({
      type: 'npc_quest_reward',
      fields: {
        SUCCESS: reactionText(reactionMeta, 0, 'Reward received!'),
        CREDITS: credsM ? Number(credsM[1]) : 0,
        ITEM: itemM ? Number(itemM[1]) : 0,
        COUNT: itemM ? Number(itemM[2]) : 0,
        NPC_ID: repM ? repM[1] : '',
        REP_DELTA: repM ? Number(repM[2]) : 0,
        FLAG_NAME: flagM ? flagM[1] : '',
        FLAG_VALUE: flagM ? flagM[2] : 'true',
      }
    }, reactionMeta);
  }

  // ── Quest requirements ────────────────────────────────────────────────────
  let questReqM = body.match(/_questStatus\(player,\s*"((?:[^"\\]|\\.)*)"\)\s*==\s*"([^"]+)"[\s\S]*?return\s+0[\s\S]*?return\s+-1/);
  if (questReqM) {
    const block = { type: 'npc_quest_require_status', fields: { QUEST_ID: decodeLuaStringContent(questReqM[1]), STATUS: questReqM[2] } };
    attachStatementInput(block, 'THEN', buildContinuation(reactions.find(r => Number(r.code) === 0)?.targetVar));
    attachStatementInput(block, 'ELSE', buildContinuation(reactions.find(r => Number(r.code) === -1)?.targetVar));
    return enrichSerializedBlock(block, reactionMeta);
  }

  // A quest completion may also grant items; retain the composite operation.
  const completeQuest = body.match(/_questSet\(player,\s*"((?:[^"\\]|\\.)*)",\s*"complete"/);
  if (completeQuest) {
    const credits = body.match(/getCredits\(\)\s*\+\s*(\d+)/);
    const item = body.match(/giveType\(\s*(\d+)\s*,\s*(\d+)\s*\)/);
    return { type: 'npc_quest_complete', fields: {
      QUEST_ID: decodeLuaStringContent(completeQuest[1]),
      REWARD_CREDITS: credits ? Number(credits[1]) : 0,
      REWARD_ITEM: item ? Number(item[1]) : 0, REWARD_COUNT: item ? Number(item[2]) : 0,
    } };
  }
  questReqM = body.match(/_questStep\(player,\s*"((?:[^"\\]|\\.)*)"\)\s*(>=|<=|==|~=|>|<)\s*(-?\d+(?:\.\d+)?)[\s\S]*?return\s+0[\s\S]*?return\s+-1/);
  if (questReqM) {
    const block = { type: 'npc_quest_require_step', fields: { QUEST_ID: decodeLuaStringContent(questReqM[1]), OP: questReqM[2], STEP: Number(questReqM[3]) } };
    attachStatementInput(block, 'THEN', buildContinuation(reactions.find(r => Number(r.code) === 0)?.targetVar));
    attachStatementInput(block, 'ELSE', buildContinuation(reactions.find(r => Number(r.code) === -1)?.targetVar));
    return enrichSerializedBlock(block, reactionMeta);
  }

  // ── Crew ──────────────────────────────────────────────────────────────────
  // Test unhire before hire — unhireConverationPartner contains "hire" as substring
  if (/unhireConverationPartner/.test(body) || funcName.includes('unhireHook'))
    return resultInputs({ type: 'npc_unhire', fields: {} }, { 0: 'SUCCESS', '-1': 'FAIL' });
  if (/hireConverationPartner/.test(body) || funcName.includes('hireHook'))
    return attachVarRefInput(
      resultInputs({ type: 'npc_hire', fields: { PRICE: price } }, { 0: 'HIRED', '-2': 'CREW_FULL', '-3': 'REFUSED' }),
      'PRICE_VAR',
      priceVarName
    );
  if (/spawnCrew/.test(body)) {
    const [token] = nativeArguments('spawnCrew', 1);
    return attachVarRefInput(
      resultInputs({ type: 'npc_spawn_crew', fields: { PRICE: itemNumberField(numericToken(token), 'COST') } }, { 0: 'SUCCESS', '-1': 'NO_CREDITS', '-2': 'CREW_FULL' }),
      'PRICE_VAR',
      referenceToken(token)
    );
  }

  // A paid item action must not be reduced to the giveType call inside it.
  const takeItemM = body.match(/giveType\((-?\d+),\s*(-?\d+)\)/);
  const takeCredM = body.match(/setCredits\(.*-\s*(-?\d+)\)/);
  if (takeCredM && takeItemM && !body.includes('_stockTake') && !body.includes('_repAdd')) {
    throw new Error('UNSUPPORTED_IMPORTED_PAID_BLOCK_GRANT: a purchase cannot become inventory removal');
  }

  // ── Items (order: longest method name first) ──────────────────────────────
  const itemMap = [
    ['giveTransporterMarkerBeam', 'transporter'],
    ['givePowerSupplyBeam',       'power'],
    ['giveRocketLauncher',        'rocket'],
    ['giveSniperRifle',           'sniper'],
    ['giveLaserWeapon',           'laser'],
    ['giveHealingBeam',           'healing'],
    ['giveMarkerBeam',            'marker'],
    ['giveGrappleBeam',           'grapple'],
    ['giveTorchBeam',             'torch'],
    ['giveBuildProhibiter',       'prohibiter'],
    ['giveFlashLight',            'flashlight'],
    ['giveHelmet',                'helmet'],
  ];
  for (const [fn, item] of itemMap) {
    if (body.includes(fn) || funcName.toLowerCase().includes(item)) {
      const [token] = nativeArguments(fn, 1);
      return attachVarRefInput(
        resultInputs({ type: 'npc_sell_item', fields: { ITEM: item, PRICE: itemNumberField(numericToken(token), 'COST') } }, { 0: 'SOLD', '-1': 'NO_CREDITS', '-2': 'INV_FULL' }),
        'PRICE_VAR',
        referenceToken(token)
      );
    }
  }

  // ── Give type (must be AFTER stock_sell which also uses giveType) ─────────
  if ((/giveType/.test(body) || funcName.includes('giveType')) && !body.includes('_stockTake')) {
    const call = /dialogObject:giveType\s*\(/.exec(body);
    if (!call) throw new Error('Unsupported imported item grant');
    const args = readCallArguments(body.slice(call.index + call[0].length - 1));
    if (args.length !== 2) throw new Error('Unsupported imported item grant arity');
    const tokens = args.map(arg => Object.hasOwn(namedArgs, arg) ? namedArgs[arg] : arg);
    const values = tokens.map(token => {
      const value = numericToken(token);
      if (!Number.isSafeInteger(value)) throw new Error('Unsupported imported item grant number');
      return value;
    });
    blockGrantField(values[0], 'TYPE');
    blockGrantField(values[1], 'COUNT');
    const block = { type: 'npc_give_type', fields: { TYPE_ID: values[0], COUNT: values[1] } };
    const legacy = reactions.some(r => Number(r.code) === -2);
    for (const reaction of reactions) {
      const code = Number(reaction.code);
      let input;
      if (code === 0) input = 'GIVEN';
      else if (code === -1) input = legacy ? 'NO_CREDITS' : 'INV_FULL';
      else if (code === -2) input = 'INV_FULL';
      else throw new Error('Unsupported imported block grant result');
      attachStatementInput(block, input, buildContinuation(reaction.targetVar));
    }
    attachVarRefInput(block, 'COUNT_VAR', referenceToken(tokens[1]));
    return enrichSerializedBlock(block, reactionMeta);
  }

  // ── World actions ─────────────────────────────────────────────────────────
  const positionCall = /dialogObject:(activateBlockSwitch|activateBlock|moveTo|isAtBlock)\s*\(/.exec(body);
  const simplePositionCheck = /^if\s+\(?dialogObject:isAtBlock\([\s\S]*\)\)?\s+then\s+return\s+0\s+end\s+return\s+-1;?$/.test(body.trim());
  if (positionCall && (positionCall[1] !== 'isAtBlock' || (simplePositionCheck && !/^ifConditionHook_/.test(funcName)))) {
    const tokens = readCallArguments(body.slice(positionCall.index + positionCall[0].length - 1))
      .map(token => Object.hasOwn(namedArgs, token) ? namedArgs[token] : token);
    const method = positionCall[1];
    const expected = method === 'activateBlock' ? 4 : 3;
    if (tokens.length !== expected) throw new Error('Invalid imported position action arity');
    const values = tokens.slice(0, 3).map(token => {
      if (typeof token !== 'string') throw new Error('Unbound imported coordinate');
      const literal = /^-?\d+$/.test(token);
      if (!literal && !referenceToken(token)) throw new Error('Unsupported imported coordinate: ' + token);
      const value = numericToken(token);
      if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) throw new Error('Imported coordinate is outside the Java int range');
      return value;
    });
    if (method === 'activateBlock' && !['true', 'false'].includes(tokens[3])) throw new Error('Imported block state must be a boolean');
    const fields = { X: values[0], Y: values[1], Z: values[2] };
    if (method === 'activateBlock' || method === 'activateBlockSwitch') fields.STATE = method === 'activateBlockSwitch' ? 'toggle' : tokens[3];
    if (method === 'isAtBlock') {
      fields.SUCCESS = reactionText(reactionMeta, 0, 'You are in position!');
      fields.FAIL = reactionText(reactionMeta, -1, 'You need to go to the marker.');
    }
    let block = { type: method === 'moveTo' ? 'npc_move_to' : method === 'isAtBlock' ? 'npc_is_at_block' : 'npc_activate_block', fields };
    for (const [index, input] of ['X_VAR', 'Y_VAR', 'Z_VAR'].entries()) {
      block = attachVarRefInput(block, input, referenceToken(tokens[index]));
    }
    return block;
  }

  // Decode the actual call argument; unrelated strings and function names are not values.
  const stringCall = /dialogObject:(callTutorial|destroyShip|setConversationState)\s*\(/.exec(body);
  if (stringCall) {
    const args = readCallArguments(body.slice(stringCall.index + stringCall[0].length - 1));
    if (args.length !== 1) throw new Error('Invalid imported string action arity');
    const token = Object.hasOwn(namedArgs, args[0]) ? namedArgs[args[0]] : args[0];
    const value = Object.hasOwn(constVals, token) ? constVals[token] : decodeStringExpression(token);
    if (typeof value !== 'string') throw new Error('Imported action argument must be a string');
    const [type, field] = {
      callTutorial: ['npc_call_tutorial', 'NAME'], destroyShip: ['npc_destroy_ship', 'UID'],
      setConversationState: ['npc_set_conv_state', 'STATE'],
    }[stringCall[1]];
    return enrichSerializedBlock({ type, fields: { [field]: value } }, reactionMeta);
  }

  // ── giveGravity ───────────────────────────────────────────────────────────
  const gravityCall = /dialogObject:giveGravity\s*\(/.exec(body);
  if (gravityCall) {
    const args = readCallArguments(body.slice(gravityCall.index + gravityCall[0].length - 1));
    if (args.length !== 1) throw new Error('Invalid imported gravity action arity');
    const gravVal = Object.hasOwn(namedArgs, args[0]) ? namedArgs[args[0]] : args[0];
    if (!['true', 'false'].includes(gravVal)) throw new Error('Imported gravity state must be a boolean');
    return enrichSerializedBlock({
      type: 'npc_give_gravity',
      fields: { STATE: gravVal }
    }, reactionMeta);
  }

  // ── SQLite / memory / quest actions ──────────────────────────────────────
  // Current HSQLDB quest mutations, with escaped literal identities.
  let m2 = body.match(/_questSet\(player,\s*"((?:[^"\\]|\\.)*)",\s*"active",\s*(\d+)\)/);
  if (m2) {
    if (/^questSetStepHook_/.test(funcName) || /Quest updated|Updating quest/.test(reactionMeta.waitText)) {
      return { type: 'npc_quest_set_step', fields: { QUEST_ID: decodeLuaStringContent(m2[1]), STEP: Number(m2[2]) } };
    }
    return { type: 'npc_quest_start', fields: { QUEST_ID: decodeLuaStringContent(m2[1]), STEP: Number(m2[2]) } };
  }
  m2 = body.match(/_questSet\(player,\s*"((?:[^"\\]|\\.)*)",\s*"failed"/);
  if (m2) {
    return { type: 'npc_quest_fail', fields: { QUEST_ID: decodeLuaStringContent(m2[1]) } };
  }
  // Import: ancien format _memSet (rétro-compat)
  m2 = body.match(/_memSet\(player,\s*"quest:([^":]+):status",\s*"active"\)[\s\S]*?_memSet\(player,\s*"quest:\1:step",\s*(-?\d+(?:\.\d+)?)\)/);
  if (m2) {
    if (/Quest updated|Updating quest/.test(reactionMeta.waitText)) {
      return { type: 'npc_quest_set_step', fields: { QUEST_ID: m2[1], STEP: Number(m2[2]) } };
    }
    return { type: 'npc_quest_start', fields: { QUEST_ID: m2[1], STEP: Number(m2[2]) } };
  }
  m2 = body.match(/_memSet\(player,\s*"quest:([^":]+):status",\s*"complete"\)/);
  if (m2) {
    return { type: 'npc_quest_complete', fields: { QUEST_ID: m2[1], REWARD_CREDITS: 0, REWARD_ITEM: 0, REWARD_COUNT: 0 } };
  }
  m2 = body.match(/_memSet\(player,\s*"quest:([^":]+):status",\s*"failed"\)/);
  if (m2) {
    return { type: 'npc_quest_fail', fields: { QUEST_ID: m2[1] } };
  }
  m2 = body.match(/_memSet\(player,\s*"([^"]+)",\s*(.+)\)/);
  if (m2) {
    let mode = 'raw', value = m2[2].trim();
    if (/^".*"$/.test(value)) { mode = 'text'; value = decodeLuaStringContent(value.slice(1, -1)); }
    else if (/^-?\d+(?:\.\d+)?$/.test(value)) { mode = 'number'; }
    const block = { type: 'npc_memory_set', fields: { KEY: m2[1], MODE: mode, VALUE: value } };
    attachRuntimeInput(block, 'VALUE', value, 'raw');
    return enrichSerializedBlock(block, reactionMeta);
  }
  m2 = body.match(/_memIncrement\(player,\s*"([^"]+)",\s*(.+)\)/);
  if (m2) {
    const block = { type: 'npc_memory_increment', fields: { KEY: m2[1], AMOUNT: numericInput(m2[2]) } };
    attachRuntimeInput(block, 'AMOUNT', m2[2], 'number');
    return enrichSerializedBlock(block, reactionMeta);
  }

  // ── Conditions ────────────────────────────────────────────────────────────
  const ifExprM = body.match(/--\s*NPCC_IF_CONDITION[\s\S]*?local\s+_cond\s*=\s*([\s\S]*?)\n\s*if\s+_cond\s+then\s+return\s+0\s+end/);
  if (ifExprM) {
    return enrichSerializedBlock({
      type: 'npc_if_condition',
      fields: { SUCCESS: reactionText(reactionMeta, 0, 'Condition met.'), FAIL: reactionText(reactionMeta, -1, 'Condition failed.') },
      inputs: { COND: { block: buildConditionBlockFromExpression(ifExprM[1].trim()) } }
    }, reactionMeta);
  }

  const waitExprM = body.match(/--\s*NPCC_WAIT_UNTIL[\s\S]*?local\s+_cond\s*=\s*([\s\S]*?)\n\s*if\s+_cond\s+then\s+return\s+0\s+end/);
  if (waitExprM) {
    return enrichSerializedBlock({
      type: 'npc_wait_until',
      fields: { WAIT: reactionMeta.waitText, SUCCESS: reactionText(reactionMeta, 0, 'Done!') },
      inputs: { COND: { block: buildConditionBlockFromExpression(waitExprM[1].trim()) } }
    }, reactionMeta);
  }

  // Current generator format: retain the predicate as well as both destinations.
  const conditionM = body.match(/^if\s+(.+)\s+then\s+return\s+0\s+end\s*\n\s*return\s+-1\s*$/);
  if (/^ifConditionHook_/.test(funcName) && conditionM) {
    const block = { type: 'npc_if_condition', fields: {}, inputs: {
      COND: { block: buildConditionBlockFromExpression(conditionM[1]) },
    } };
    attachStatementInput(block, 'THEN', buildContinuation(reactions.find(r => Number(r.code) === 0)?.targetVar));
    attachStatementInput(block, 'ELSE', buildContinuation(reactions.find(r => Number(r.code) === -1)?.targetVar));
    return enrichSerializedBlock(block, reactionMeta);
  }

  const creditM = body.match(/local\s+credits\s*=\s*ps:getCredits\(\)[\s\S]*?if\s+credits\s*>=\s*(-?\d+(?:\.\d+)?)\s+then\s+return\s+0\s+end/);
  if (creditM) {
    return {
      type: 'npc_check_credits',
      fields: { AMOUNT: Number(creditM[1]), SUCCESS: 'You have enough credits!', FAIL: "You don't have enough credits." }
    };
  }

  const valueM = body.match(/local\s+val\s*=\s*(ps:(getCredits|getHealth|getMaxHealth|getFactionId|getCurrentSectorId)\(\))[\s\S]*?if\s+val\s*(>=|<=|==|~=|>|<)\s*(-?\d+(?:\.\d+)?)\s+then\s+return\s+0\s+end/);
  if (valueM) {
    const methodToType = {
      getCredits: 'credits',
      getHealth: 'health',
      getMaxHealth: 'maxHealth',
      getFactionId: 'factionId',
      getCurrentSectorId: 'sectorId',
    };
    return {
      type: 'npc_check_player_value',
      fields: {
        VALUE_TYPE: methodToType[valueM[2]],
        OP: valueM[3],
        VALUE: Number(valueM[4]),
        SUCCESS: 'Condition met.',
        FAIL: 'Condition failed.',
      }
    };
  }

  const flagM = body.match(/local\s+ok\s*=\s*(.+?)\s*\n\s*if\s+ok\s*==\s*(true|false)\s+then\s+return\s+0\s+end/);
  if (flagM) {
    let flag = null;
    if (/isCreativeModeEnabled/.test(flagM[1])) flag = 'creative';
    if (/isConverationPartnerInTeam/.test(flagM[1])) flag = 'inTeam';
    if (flag) {
      return {
        type: 'npc_check_flag',
        fields: {
          FLAG: flag,
          EXPECT: flagM[2],
          SUCCESS: 'Yes.',
          FAIL: 'No.',
        }
      };
    }
  }

  const customCondM = body.match(/^if\s*\((.+)\)\s*then\s*return\s+0\s+end\s*\n\s*return\s+-1\s*$/s);
  if (customCondM && !/^(?:checkValueHook_|checkFlagHook_|ifConditionHook_|checkCreditsHook_|isAtBlockHook_)/.test(funcName)) {
    return {
      type: 'npc_check_custom_condition',
      fields: {
        EXPR: customCondM[1].trim(),
        SUCCESS: 'Condition met.',
        FAIL: 'Condition failed.',
      }
    };
  }

  // ── Reputation ─────────────────────────────────────────────────────────────
  // Reputation reset must be tested before repSet to avoid false match on _repSet(..., 0)
  if (/repResetHook_/.test(funcName)) {
    const npcM = body.match(/_repSet\(player,\s*"([^"]+)"/);
    if (npcM) return enrichSerializedBlock({ type: 'npc_rep_reset', fields: { NPC_ID: npcM[1] } }, reactionMeta);
  }
  const repAddM = body.match(/_repAdd\(player,\s*"([^"]+)",\s*(-?\d+(?:\.\d+)?)\)/);
  if (repAddM) {
    return enrichSerializedBlock({ type: 'npc_rep_add', fields: { NPC_ID: repAddM[1], DELTA: Number(repAddM[2]) } }, reactionMeta);
  }
  const repSetM = body.match(/_repSet\(player,\s*"([^"]+)",\s*(-?\d+(?:\.\d+)?)\)/);
  if (repSetM) {
    return enrichSerializedBlock({ type: 'npc_rep_set', fields: { NPC_ID: repSetM[1], VALUE: Number(repSetM[2]) } }, reactionMeta);
  }
  const repGetM = body.match(/_repGet\(player,\s*"([^"]+)"/);
  if (repGetM && (/repGetHook_|getRepHook_/).test(funcName)) {
    const text = nodes[targetVar].text;
    return enrichSerializedBlock({ type: 'npc_get_rep', fields: { NPC_ID: repGetM[1], TEXT: text.replace('(live)', '%s') } }, reactionMeta);
  }
  const checkRepM = body.match(/_repGet\(player,\s*"([^"]+)"\)\s*(>=|<=|==|~=|>|<)\s*(-?\d+(?:\.\d+)?)[\s\S]*?return\s+0[\s\S]*?return\s+-1/);
  if (checkRepM) {
    return enrichSerializedBlock({ type: 'npc_check_rep', fields: { NPC_ID: checkRepM[1], OP: checkRepM[2], VALUE: Number(checkRepM[3]), SUCCESS: reactionText(reactionMeta, 0, 'Reputation ok.'), FAIL: reactionText(reactionMeta, -1, 'Not enough reputation.') } }, reactionMeta);
  }

  // ── Cooldowns ─────────────────────────────────────────────────────────────
  const coolSetM = body.match(/_cooldownSet\(player,\s*"([^"]+)",\s*(-?\d+(?:\.\d+)?)\)/);
  if (coolSetM) {
    const durSec = Number(coolSetM[2]) / 1000;
    return enrichSerializedBlock({ type: 'npc_cooldown_set', fields: { ACTION_ID: coolSetM[1], DURATION_SEC: durSec } }, reactionMeta);
  }
  const coolClearM = body.match(/_cooldownClear\(player,\s*"((?:[^"\\]|\\.)*)"\)/)
    || body.match(/_dbExec\("DELETE FROM npc_cooldowns WHERE player=\? AND action_id=\?",\s*player,\s*"((?:[^"\\]|\\.)*)"\)/);
  if (coolClearM || /cooldownClearHook_/.test(funcName)) {
    if (!coolClearM) throw new Error('Unsupported imported cooldown deletion');
    const actionId = decodeLuaStringContent(coolClearM[1]);
    return enrichSerializedBlock({ type: 'npc_cooldown_clear', fields: { ACTION_ID: actionId } }, reactionMeta);
  }
  const coolRemM = body.match(/_cooldownRemaining\(player,\s*"([^"]+)"/);
  if (coolRemM) {
    const text = nodes[targetVar].text;
    return enrichSerializedBlock({ type: 'npc_get_cooldown_remaining', fields: { ACTION_ID: coolRemM[1], TEXT: text.replace('...', '%s') } }, reactionMeta);
  }
  const checkCoolM = body.match(/(_cooldownActive)\(player,\s*"([^"]+)"\)[\s\S]*?return\s+0[\s\S]*?return\s+-1/);
  if (checkCoolM) {
    const expired = /not _cooldownActive/.test(body);
    return enrichSerializedBlock({ type: 'npc_check_cooldown', fields: { ACTION_ID: checkCoolM[2], STATE: expired ? 'expired' : 'active', SUCCESS: reactionText(reactionMeta, 0, 'Available.'), FAIL: reactionText(reactionMeta, -1, 'On cooldown.') } }, reactionMeta);
  }

  // ── Stock ─────────────────────────────────────────────────────────────────
  const purchaseM = body.match(/_stockPurchase\(dialogObject,\s*\(\.\.\.\),\s*"((?:[^"\\]|\\.)*)",\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)(?:,\s*"((?:[^"\\]|\\.)*)",\s*(-?\d+))?\)/);
  if (purchaseM) {
    if (boundParams.length !== 1 || luaTokens(boundParams[0]).join(' ') !== luaTokens(PURCHASE_INTENT_BINDING).join(' ')) {
      throw new Error('UNSUPPORTED_PURCHASE_INTENT: preserve the original Lua');
    }
    const purchase = stockPurchaseFields(decodeLuaStringContent(purchaseM[1]), purchaseM[2], purchaseM[3], purchaseM[4]);
    const policy = {};
    if (purchaseM[5] !== undefined) {
      // The Lua call owns integer milliseconds, not the legacy API's integer seconds.
      // Decode before displaying seconds: otherwise a valid 1001 ms receipt is rejected.
      const cooldownId = decodeLuaStringContent(purchaseM[5]);
      const decoded = decodeDialogueJournaledAction({ kind: 'stock-purchase', ...purchase,
        cooldownId, cooldownMs: Number(purchaseM[6]) });
      if (cooldownId === '' || !decoded.action) throw new Error('INVALID_PURCHASE_COOLDOWN');
      policy.COOLDOWN_ID = decoded.action.cooldownId;
      policy.COOLDOWN_SEC = decoded.action.cooldownMs / 1000;
    }
    return enrichSerializedBlock({ type: 'npc_stock_sell', fields: { SHOP_ID: purchase.shopId, ITEM_TYPE: purchase.typeId,
      COUNT: purchase.count, PRICE: purchase.price, ...policy } }, reactionMeta);
  }
  const stockInitM = body.match(/_stockInit\("((?:[^"\\]|\\.)*)",\s*(-?\d+),\s*(-?\d+)\)/);
  if (stockInitM && /stockInitHook_/.test(funcName)) {
    return enrichSerializedBlock({ type: 'npc_stock_init', fields: { SHOP_ID: decodeLuaStringContent(stockInitM[1]), ITEM_TYPE: Number(stockInitM[2]), QTY: Number(stockInitM[3]) } }, reactionMeta);
  }
  const stockSellM = body.match(/_stockTake\("((?:[^"\\]|\\.)*)",\s*(-?\d+),\s*(-?\d+)\)/);
  if (stockSellM && /stockSellHook_/.test(funcName)) {
    const priceM = body.match(/getCredits\(\)\s*<\s*(-?\d+)(?![\d.])/);
    if (!priceM) throw new Error('Unsupported imported stock price');
    return enrichSerializedBlock({ type: 'npc_stock_sell', fields: { SHOP_ID: decodeLuaStringContent(stockSellM[1]), ITEM_TYPE: Number(stockSellM[2]), COUNT: Number(stockSellM[3]), PRICE: Number(priceM[1]) } }, reactionMeta);
  }
  const stockAddM = body.match(/_stockAdd\("((?:[^"\\]|\\.)*)",\s*(-?\d+),\s*(-?\d+)\)/);
  if (stockAddM) {
    return enrichSerializedBlock({ type: 'npc_stock_add', fields: { SHOP_ID: decodeLuaStringContent(stockAddM[1]), ITEM_TYPE: Number(stockAddM[2]), QTY: Number(stockAddM[3]) } }, reactionMeta);
  }
  if (/stockResetHook_/.test(funcName)) {
    const set = body.match(/_stockSet\("((?:[^"\\]|\\.)*)",\s*(\d+),\s*(\d+)\)/);
    if (set) {
      const item = Number(set[2]), quantity = Number(set[3]);
      if (!Number.isSafeInteger(item) || !Number.isSafeInteger(quantity)) throw new Error('Invalid imported stock reset numbers');
      return enrichSerializedBlock({ type: 'npc_stock_reset', fields: { SHOP_ID: decodeLuaStringContent(set[1]), ITEM_TYPE: item, QTY: quantity } }, reactionMeta);
    }
    const calls = Array.from(body.matchAll(/\b_dbExec\s*\(/g), match => readCallArguments(body.slice(match.index + match[0].length - 1)));
    if (calls.length !== 2 || calls.some(args => args.length !== 4)) throw new Error('Unsupported imported stock reset calls');
    const [insert, update] = calls;
    if (decodeStringExpression(insert[0]) !== 'INSERT INTO npc_shop_stock(shop_id,item_type,quantity) VALUES(?,?,?)'
        || decodeStringExpression(update[0]) !== 'UPDATE npc_shop_stock SET quantity=? WHERE shop_id=? AND item_type=?') throw new Error('Unsupported imported stock reset SQL');
    const shop = decodeStringExpression(insert[1]);
    const item = Number(insert[2]);
    const quantity = Number(insert[3]);
    if (!/^\d+$/.test(insert[2]) || !/^\d+$/.test(insert[3]) || !Number.isSafeInteger(item) || !Number.isSafeInteger(quantity)) throw new Error('Invalid imported stock reset numbers');
    if (decodeStringExpression(update[2]) !== shop || Number(update[3]) !== item || Number(update[1]) !== quantity) throw new Error('Inconsistent imported stock reset bindings');
    return enrichSerializedBlock({ type: 'npc_stock_reset', fields: { SHOP_ID: shop, ITEM_TYPE: item, QTY: quantity } }, reactionMeta);
  }
  const checkStockM = body.match(/_stockGet\("((?:[^"\\]|\\.)*)",\s*(-?\d+)\)\s*(>=|<=|==|~=|>|<)\s*(-?\d+)[\s\S]*?return\s+0/);
  if (checkStockM) {
    return enrichSerializedBlock({ type: 'npc_check_stock', fields: { SHOP_ID: decodeLuaStringContent(checkStockM[1]), ITEM_TYPE: Number(checkStockM[2]), OP: checkStockM[3], VALUE: Number(checkStockM[4]), SUCCESS: reactionText(reactionMeta, 0, 'In stock.'), FAIL: reactionText(reactionMeta, -1, 'Out of stock.') } }, reactionMeta);
  }
  const getStockM = body.match(/_stockGet\("([^"]+)",\s*(-?\d+)/);
  if (getStockM && /getStockHook_/.test(funcName)) {
    const text = nodes[targetVar].text;
    return enrichSerializedBlock({ type: 'npc_get_stock', fields: { SHOP_ID: getStockM[1], ITEM_TYPE: Number(getStockM[2]), TEXT: text.replace('...', '%s') } }, reactionMeta);
  }

  // ── Flags & World state ───────────────────────────────────────────────────
  const flagSetM2 = body.match(/_flagSet\(player,\s*"([^"]+)",\s*(true|false)\)/);
  if (flagSetM2) {
    return enrichSerializedBlock({ type: 'npc_flag_set', fields: { FLAG_NAME: flagSetM2[1], VALUE: flagSetM2[2] } }, reactionMeta);
  }
  const checkFlagDbM = body.match(/_flagGet\(player,\s*"([^"]+)"\)\s*==\s*(true|false)[\s\S]*?return\s+0[\s\S]*?return\s+-1/);
  if (checkFlagDbM) {
    return enrichSerializedBlock({ type: 'npc_check_flag_db', fields: { FLAG_NAME: checkFlagDbM[1], VALUE: checkFlagDbM[2], SUCCESS: reactionText(reactionMeta, 0, 'Flag matches.'), FAIL: reactionText(reactionMeta, -1, 'Flag does not match.') } }, reactionMeta);
  }
  const worldSetM = body.match(/_worldSet\("([^"]+)",\s*"([^"]+)"\)/);
  if (worldSetM) {
    return enrichSerializedBlock({ type: 'npc_world_set', fields: { KEY: worldSetM[1], VALUE: worldSetM[2] } }, reactionMeta);
  }
  const worldGetM = body.match(/_worldGet\("([^"]+)",\s*"([^"]*)"\)/);
  if (worldGetM && /^getWorldHook_/.test(funcName)) {
    const text = nodes[targetVar].text;
    return enrichSerializedBlock({ type: 'npc_get_world', fields: { KEY: worldGetM[1], DEFAULT: worldGetM[2], TEXT: text.replace('...', '%s') } }, reactionMeta);
  }
  const checkWorldM = body.match(/_world(?:Get|GetNumber)\("([^"]+)"[^)]*\)\s*(>=|<=|==|~=|>|<|== )\s*(["\d][^\s;]*)/);
  if (checkWorldM) {
    const isNum = body.includes('_worldGetNumber');
    const rawVal = checkWorldM[3].replace(/"/g, '');
    const op = checkWorldM[2].trim();
    return enrichSerializedBlock({ type: 'npc_check_world', fields: { KEY: checkWorldM[1], OP: op + (isNum ? ' num' : ' text'), VALUE: rawVal, SUCCESS: reactionText(reactionMeta, 0, 'Matches.'), FAIL: reactionText(reactionMeta, -1, 'Does not match.') } }, reactionMeta);
  }

  // ── Give credits ──────────────────────────────────────────────────────────
  const giveCredsM = body.match(/local _creditDelta = (-?\d+)\n/)
    || body.match(/setCredits\((?:dialogObject:getEntity\(\):getCredits\(\)|ps:getCredits\(\))\s*\+\s*(-?\d+(?:\.\d+)?)\)/);
  if (giveCredsM && !body.includes('giveType') && !body.includes('_repAdd') && !body.includes('_flagSet') && !body.includes('_stockTake')) {
    return enrichSerializedBlock({ type: 'npc_give_credits', fields: { AMOUNT: Number(giveCredsM[1]) } }, reactionMeta);
  }

  // ── Auto Say (sayAutoHook_) — npc_say in sequence ─────────────────────────
  if (/^sayAutoHook_/.test(funcName) && body.trim() === 'return 0') {
    const text = nodes[targetVar].text;
    const ms   = nodes[targetVar].ms;
    return { type: 'npc_say', fields: { TEXT: text, MS: ms } };
  }

  // ── Wait until (waitUntilHook_) — npc_wait_until ─────────────────────────────
  if (/^waitUntilHook_/.test(funcName)) {
    const condition = body.match(/local\s+_c\s*=\s*([\s\S]*?)\n\s*if\s+_c\s+then\s+return\s+0\s+end/);
    if (!condition) throw new Error('Unsupported imported wait condition');
    return enrichSerializedBlock({
      type: 'npc_wait_until',
      fields: { WAIT: nodes[targetVar].text },
      inputs: { COND: { block: buildConditionBlockFromExpression(condition[1]) } },
    }, reactionMeta);
  }

  // ── Check player value (checkValueHook_) — npc_check_player_value ───────────
  if (/^checkValueHook_/.test(funcName)) {
    const methodToType = { getCredits:'credits', getHealth:'health', getMaxHealth:'maxHealth', getFactionId:'factionId', getSectorId:'sectorId', getCurrentSectorId:'sectorId' };
    const comparison = body.match(/dialogObject:getEntity\(\):(getCredits|getHealth|getMaxHealth|getFactionId|getSectorId|getCurrentSectorId)\(\)\s*(>=|<=|==|~=|>|<)\s*(-?\d+(?:\.\d+)?|__npc_value\(__npc_values, "\w+"\))/);
    if (!comparison) throw new Error('Unsupported imported player value comparison');
    const block = { type: 'npc_check_player_value', fields: {
      VALUE_TYPE: methodToType[comparison[1]],
      OP: comparison[2],
      VALUE: numericInput(comparison[3]),
    }};
    attachRuntimeInput(block, 'VALUE', comparison[3], 'number');
    attachStatementInput(block, 'THEN', buildContinuation(reactions.find(r=>Number(r.code)===0)?.targetVar));
    attachStatementInput(block, 'ELSE', buildContinuation(reactions.find(r=>Number(r.code)===-1)?.targetVar));
    return enrichSerializedBlock(block, reactionMeta);
  }

  // ── Check flag (checkFlagHook_) — npc_check_flag ─────────────────────────────
  if (/^checkFlagHook_/.test(funcName)) {
    const isCreative = body.includes('isCreativeModeEnabled');
    const isTeam     = body.includes('isConverationPartnerInTeam');
    if (!isCreative && !isTeam) throw new Error('Unsupported imported flag check');
    const flag       = isCreative ? 'creative' : 'inTeam';
    const expectM    = body.match(/==\s*(true|false)/);
    if (!expectM) throw new Error('Unsupported imported flag check predicate');
    const expect     = expectM[1];
    const block = { type: 'npc_check_flag', fields: { FLAG: flag, EXPECT: expect } };
    attachStatementInput(block, 'THEN', buildContinuation(reactions.find(r=>Number(r.code)===0)?.targetVar));
    attachStatementInput(block, 'ELSE', buildContinuation(reactions.find(r=>Number(r.code)===-1)?.targetVar));
    return enrichSerializedBlock(block, reactionMeta);
  }

  // ── Check credits (checkCreditsHook_) — npc_check_credits ────────────────────
  if (/^checkCreditsHook_/.test(funcName)) {
    const amtM = body.match(/getCredits\(\)\s*>=\s*(-?\d+(?:\.\d+)?|__npc_value\(__npc_values, "\w+"\))/);
    if (!amtM) throw new Error('Unsupported imported credit check');
    const block = { type: 'npc_check_credits', fields: { AMOUNT: numericInput(amtM[1]) } };
    attachRuntimeInput(block, 'AMOUNT', amtM[1], 'number');
    attachStatementInput(block, 'THEN', buildContinuation(reactions.find(r=>Number(r.code)===0)?.targetVar));
    attachStatementInput(block, 'ELSE', buildContinuation(reactions.find(r=>Number(r.code)===-1)?.targetVar));
    return enrichSerializedBlock(block, reactionMeta);
  }

  // ── Say value (sayValueHook_) — npc_say_value ────────────────────────────────
  if (/^sayValueHook_/.test(funcName)) {
    const typeMap = { credits:'credits', health:'health', maxHealth:'maxHealth', factionId:'factionId', sectorId:'sectorId', convState:'convState' };
    const typeKey = funcName.replace(/^sayValueHook_([^_]+)_.+$/,'$1');
    if (!Object.hasOwn(typeMap, typeKey)) throw new Error('Unsupported imported live value');
    const text    = nodes[targetVar].text.replace('(live)', '%s');
    const ms      = nodes[targetVar].ms;
    return enrichSerializedBlock({ type: 'npc_say_value', fields: { VALUE_TYPE: typeMap[typeKey], TEXT: text, MS: ms } }, reactionMeta);
  }

  // ── Get info (getInfoHook_) — npc_get_info ───────────────────────────────────
  if (/^getInfoHook_/.test(funcName)) {
    const typeKey = funcName.replace(/^getInfoHook_([^_]+)_.+$/,'$1');
    const text    = nodes[targetVar].text.replace('...', '%s');
    return enrichSerializedBlock({ type: 'npc_get_info', fields: { INFO_TYPE: typeKey, TEXT: text } }, reactionMeta);
  }

  // ── Give meta item ────────────────────────────────────────────────────────────
  if (/giveMetaItem/.test(body) || /^giveMetaItemHook_/.test(funcName)) {
    const [metaToken, subToken, costToken] = nativeArguments('giveMetaItem', 3);
    let meta;
    const member = /^MetaType\.([A-Z_]+)$/.exec(metaToken);
    const lookup = /^MetaType\[([A-Za-z_]\w*)\]$/.exec(metaToken);
    if (member) meta = member[1];
    else meta = decodeStringExpression(lookup ? boundToken(lookup[1]) : metaToken);
    const sub = itemNumberField(numericToken(subToken), 'SUBTYPE');
    const cost = itemNumberField(numericToken(costToken), 'COST');
    createMetaItemHook(meta, sub, cost);
    const block = { type: 'npc_give_meta_item', fields: { META_TYPE: meta, SUB_TYPE: sub, COST: cost } };
    return resultInputs(block, { 0: 'GIVEN', '-1': 'NO_CREDITS', '-2': 'INV_FULL' });
  }

  // ── Send message ──────────────────────────────────────────────────────────────
  if (/sendServerMessage\s*\(/.test(body)) {
    const constructor = /luajava\.newInstance\s*\(\s*["']org\.schema\.schine\.network\.server\.ServerMessage["']\s*,/.exec(body);
    if (!constructor) throw new Error('Unsupported imported server message constructor');
    const args = readCallArguments(body.slice(constructor.index + constructor[0].indexOf('(')));
    const typeMap = { '0': 'simple', '1': 'info', '2': 'warn', '3': 'error' };
    if (![3, 4].includes(args.length) || !Object.hasOwn(typeMap, args[2]) || !/^dialogObject:format\s*\(/.test(args[1])) {
      throw new Error('Unsupported imported server message arguments');
    }
    if (args.length === 3) {
      const declaration = body.slice(0, constructor.index).match(/local\s+(\w+)\s*=\s*$/);
      if (!declaration || !new RegExp('\\b' + declaration[1] + '\\.receiverPlayerId\\s*=\\s*ps:getId\\(\\)').test(body)) {
        throw new Error('Unsupported imported server message receiver');
      }
    }
    const text = extractDialogText(args[1], constVals);
    return enrichSerializedBlock({ type: 'npc_send_message', fields: { TYPE: typeMap[args[2]], TEXT: text } }, reactionMeta);
  }

  // ── Check inventory ───────────────────────────────────────────────────────────
  if (/checkInvHook_|^takeItemHook_/.test(funcName) || /inv:getActiveSlotsMax/.test(body)) {
    const itemM  = body.match(/getType\(i\)\s*==\s*(-?\d+)/) || body.match(/inv:getOverallQuantity\((-?\d+)\)/);
    const removal = /^takeItemHook_/.test(funcName);
    const countM = body.match(removal ? /total\s*<\s*(-?\d+)/ : /total\s*>=\s*(-?\d+)/);
    if (!itemM || !countM) throw new Error('Unsupported imported inventory check');
    const block  = { type: removal ? 'npc_take_item' : 'npc_check_inventory', fields: {
      ITEM_TYPE: removal ? blockGrantField(itemM[1], 'TYPE') : Number(itemM[1]),
      COUNT: removal ? blockGrantField(countM[1], 'COUNT') : Number(countM[1]),
    } };
    attachStatementInput(block, 'THEN', buildContinuation(reactions.find(r=>Number(r.code)===0)?.targetVar));
    attachStatementInput(block, 'ELSE', buildContinuation(reactions.find(r=>Number(r.code)===-1)?.targetVar));
    return enrichSerializedBlock(block, reactionMeta);
  }

  // ── SQLite raw helpers ────────────────────────────────────────────────────────
  const sqlGetM = body.match(/_dbGet\("SELECT\s+(\S+)\s+FROM\s+(\S+)\s+WHERE\s+player/);
  if (sqlGetM && /^sqliteGetHook_/.test(funcName)) {
    const varM = body.match(/local\s+(\w+)\s*=\s*\(_dbGet/);
    const defM = body.match(/\)\s+or\s+(.+)\)/);
    if (!defM || !varM) throw new Error('Unsupported imported SQLite lookup');
    return enrichSerializedBlock({ type: 'npc_sqlite_get', fields: { TABLE: sqlGetM[2], COL: sqlGetM[1], DEFAULT: defM[1].trim(), VAR: varM[1] } }, reactionMeta);
  }
  if (/_dbUpsert/.test(body)) {
    const upsM = body.match(/_dbUpsert\("([^"]+)",\s*"[^"]+",\s*player,\s*"([^"]+)",\s*(.+)\)/);
    if (upsM) {
      const block = { type: 'npc_sqlite_set', fields: { TABLE: upsM[1], COL: upsM[2], VALUE: upsM[3].trim() } };
      attachRuntimeInput(block, 'VALUE', upsM[3].trim(), 'raw');
      return enrichSerializedBlock(block, reactionMeta);
    }
  }
  if (/_dbIncrement/.test(body)) {
    const incrM = body.match(/_dbIncrement\("([^"]+)",\s*"[^"]+",\s*player,\s*"([^"]+)",\s*(.+)\)/);
    if (incrM) {
      const block = { type: 'npc_sqlite_increment', fields: { TABLE: incrM[1], COL: incrM[2], AMOUNT: numericInput(incrM[3]) } };
      attachRuntimeInput(block, 'AMOUNT', incrM[3], 'number');
      return enrichSerializedBlock(block, reactionMeta);
    }
  }

  // ── World get (worldGetHook_) — npc_world_get ────────────────────────────────
  if (/^worldGetHook_/.test(funcName)) {
    const wgM   = body.match(/_worldGet\("([^"]+)",\s*"([^"]*)"\)/);
    if (!wgM) throw new Error('Unsupported imported world lookup');
    // worldGetHook_ has a reaction to a display node, npc_world_get style
    return enrichSerializedBlock({ type: 'npc_world_get', fields: { KEY: wgM[1], DEFAULT: wgM[2], SUCCESS: reactionText(reactionMeta, 0, '') } }, reactionMeta);
  }

  // ── Get world state (getWorldHook_) — npc_get_world ────────────────────────
  if (/^getWorldHook_/.test(funcName)) {
    throw new Error('Unsupported imported world lookup');
  }

  // ── Catch-all: Custom Hook ─────────────────────────────────────────────────
  return customHookBlock(funcName, body, boundParams, argDefs);
}

/** Preserve opaque hook source and bindings independently of its result set. */
function customHookBlock(funcName, body, boundParams, argDefs) {
  if (argDefs.includes('...') && argDefs.length !== 1) throw new Error('Unsupported mixed variadic hook signature');
  const custom = {
    type: 'npc_custom_hook',
    fields: {
      NAME: funcName,
      BODY: body,
    }
  };
  return enrichSerializedBlock(custom, {
    parameterNames: argDefs.includes('...') ? undefined : argDefs,
    hookArguments: boundParams,
  });
}



export { parseLuaToBlocklyState };
