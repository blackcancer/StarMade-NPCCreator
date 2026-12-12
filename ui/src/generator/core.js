/**
 * @fileoverview Lua generator coordinator for StarMade NPC Creator.
 *
 * This module owns the generation state plumbing and delegates concrete block
 * families to small action modules. The section layout mirrors the structured
 * style used in StarMade-DB: clear file purpose, explicit sections, and concise
 * comments at orchestration boundaries.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

import { createState } from './state.js';
import { emitLua, emitLuaWithSourceMap } from './emitter.js';
import { explicitResultReactions, makeResultNode, isDialogueRootBlock } from '../resultRoutes.js';
import { assertDialogueConditionResults, createDialogueConditionAuthoringHook } from '../../../src/core/DialogueConditionAuthoring.ts';
import { readPersistentBranchBlock } from './persistentConditions.js';
import { readTypedCondition } from './typedConditions.js';
import { compileDialogueCondition } from '../../../src/core/DialogueConditions.ts';
import { LIVE_VALUE_DEFAULTS, liveValueContract, liveValueDisplay } from '../../../src/emitter/LiveValue.ts';
import { compileDialogueValueRead, createDialogueDisplayHook } from '../../../src/core/DialogueDisplays.ts';
import { declaredDisplayFromBlock } from './displays.js';
import { validateHookDefinition, assertCompatibleHookDefinitions } from '../../../src/core/HookContract.ts';
import { createDialogueQuestAuthoringHook } from '../../../src/core/DialogueQuestAuthoring.ts';
import { dialogueQuestActionFeatures } from '../../../src/core/DialogueQuestActions.ts';
import { createConditionCompiler, applyConditionDependencies } from './conditions.js';
import {
  textExpr,
  luaStringLiteral,
  luaVarLiteral,
  readBlockData,
  enrichSerializedBlock,
  reactionText,
  sanitizeIdentPart,
  getOptionalVarName,
  createHelpers,
  serializedVarRef,
  attachVarRefInput,
  collectDeclaredVariablesFromBlocks,
  hashCode,
  escapeRegExp,
  resolveLuaNumeric,
} from './helpers.js';
import {
  VAR_SYNC_BINDINGS,
  getMissingConnectedVariables,
  syncVariableDisplays,
  updateVariableReferenceWarnings,
} from '../varSync.js';
import { genCrewAction } from './actions/crew.js';
import { genWorldAction } from './actions/world.js';
import { genSequenceAction } from './actions/sequences.js';
import { genBranchAction } from './actions/branches.js';
import { genItemAction } from './actions/items.js';
import { genPersistenceAction } from './actions/persistence.js';
import { genQuestAction } from './actions/quests.js';
import { genReputationAction } from './actions/reputation.js';
import { genCooldownAction } from './actions/cooldowns.js';
import { genStockAction } from './actions/stock.js';
import { genWorldStateAction } from './actions/worldstate.js';
import { genAdvancedAction } from './actions/advanced.js';
import { genDialogAction } from './actions/dialog.js';
import { genPersistentMutation } from './persistentMutations.js';
import { boundActionFromBlock } from './variables.js';

/** Own nodes, hooks, metadata and expression dispatch for one compilation. */
export function createGenerator(state = createState()) {
  for (const node of state.nodes) state.nodeIndex.set(node.varName, node);
  const helpers = createHelpers(state);
  const { getOptionalVarExpression } = helpers;
  const buildConditionExpression = createConditionCompiler(state);
  // =============================================================================
  // GENERATION METADATA
  // =============================================================================

  /**
   * Metadata copied from the current Blockly block.
   *
   * `registerHook()` reads it without consuming it because hooks are often
   * registered before the first node is created. `makeNode()` consumes it once so
   * comments/disabled state attach to the primary generated TextEntry.
   */
  let _pendingBlockMeta = { comment: null, disabled: false };
  let _activeBlock = null;

  /**
   * Subtree-level disabled context.
   *
   * Set to `true` when processing actions inside a disabled `npc_choice` or
   * `npc_goback` block. Causes ALL nodes and hooks generated in that subtree
   * (including chained getNextBlock() blocks) to be marked disabled, even if
   * the inner blocks themselves have isEnabled() = true.
   *
   * Saved and restored around each disabled-choice subtree in processChoices().
   */
  let _subtreeDisabled = false;

  // =============================================================================
  // CORE STATE HELPERS
  // =============================================================================

  /**
   * Allocate the next generated Lua variable name for a dialog node.
   *
   * @param {string} prefix Variable prefix, usually `entry`.
   * @returns {string} Unique Lua variable name.
   */
  function nextVar(prefix = 'entry') {
    const reserved = state.graphReservations.get(_activeBlock);
    if (reserved) { state.graphReservations.delete(_activeBlock); return reserved; }
    return `${prefix}${++state.nodeCounter}`;
  }

  /**
   * Create a dialog TextEntry node in generator state.
   *
   * The first node created for a Blockly action inherits the pending comment and
   * disabled state so Lua round-trips can restore Blockly metadata.
   */
  function makeNode(text, ms = 2000, opts = {}) {
    const vn = nextVar();
    const comment  = opts.comment  ?? _pendingBlockMeta.comment;
    const disabled = opts.disabled ?? _pendingBlockMeta.disabled;
    _pendingBlockMeta = { comment: null, disabled: false };
    state.nodes.push({
      varName: vn,
      ...(typeof _activeBlock?.id === 'string' && _activeBlock.id !== '' ? { blockId: _activeBlock.id } : {}),
      text,
      ms,
      hook: null,
      hookArguments: [],
      reactions: [],
      choices: [],
      comment,
      disabled,
      ...(state.graphPlaceholders.get(vn)?.liveTemplate === undefined ? {} : { liveTemplate: state.graphPlaceholders.get(vn).liveTemplate }),
    });
    state.nodeIndex.set(vn, state.nodes.at(-1));
    if (_activeBlock && !state.blockNodes.has(_activeBlock)) state.blockNodes.set(_activeBlock, vn);
    return vn;
  }

  /**
   * Resolve a generated node by Lua variable name.
   *
   * @param {string} vn Node variable name.
   * @returns {Object|undefined} Matching generator node.
   */
  function getNode(vn) {
    return state.nodeIndex.get(vn) ?? state.nodes.find(n => n.varName === vn) ?? state.graphPlaceholders.get(vn);
  }

  /** Reserve identity, never recursively dispatch a referenced definition. */
  function graphTarget(id, source, alias = true) {
    const target = state.graphDefinitions.get(id);
    if (!target) throw new Error('UNKNOWN_GRAPH_TARGET: ' + id);
    let name = state.blockNodes.get(target);
    if (!name) {
      name = 'entry' + ++state.nodeCounter;
      state.graphReservations.set(target, name); state.blockNodes.set(target, name); state.graphPending.push(target);
      state.graphPlaceholders.set(name, { disabled: !target.isEnabled() });
    }
    state.visitedBlocks.add(source);
    if (alias) state.blockNodes.set(source, name);
    return name;
  }

  /**
   * Register a hook function body and preserve Blockly metadata.
   *
   * Hook registration commonly happens before `makeNode()`, so this function must
   * also see pending block metadata. Reused hooks stay active if at least one
   * active block still references them.
   */
  function registerHook(funcName, bodyLines, opts = {}) {
    const definition = { funcName, body: bodyLines, parameterNames: opts.parameterNames };
    validateHookDefinition(definition);
    const disabled = opts.disabled ?? _pendingBlockMeta.disabled;
    const comment  = opts.comment  ?? _pendingBlockMeta.comment;
    if (!state.hooks.has(funcName)) {
      state.hooks.set(funcName, { body: [...bodyLines], parameterNames: opts.parameterNames?.slice(), disabled, comment,
        ...(opts.action ? { action: { ...opts.action } } : {}) });
    } else {
      const hook = state.hooks.get(funcName);
      assertCompatibleHookDefinitions({ funcName, ...(Array.isArray(hook) ? { body: hook } : hook) }, definition);
      if (!Array.isArray(hook)) {
        hook.disabled = hook.disabled && disabled;
        if (!hook.comment && comment) hook.comment = comment;
      }
    }
  }

  /** Distinct SQL bindings must not collide merely because they use the same key. */
  function storageHookName(prefix, body) {
    return sanitizeIdentPart(prefix) + '_' + Math.abs(hashCode(body.join('\n')));
  }

  /** Read first, display without a hook, and wait for explicit player continuation. */
  function makeLiveValueAction(block) {
    const mode = block.type === 'npc_say_value' ? block.getFieldValue('READ_MODE') : undefined;
    if (mode !== undefined && mode !== null && mode !== '' && mode !== 'standard' && mode !== 'declared') {
      const error = new Error('INVALID_DISPLAY_READ_MODE: Choose a standard or declared observation.');
      error.property = 'display.read'; throw error;
    }
    const declared = mode === 'declared';
    const fields = declared ? null : Object.fromEntries(Object.keys(LIVE_VALUE_DEFAULTS[block.type]).map(key => [key, block.getFieldValue(key)]));
    const metadata = readBlockData(block), canonical = declared || metadata.displayProfile === 'canonical-v1';
    const descriptor = declared ? declaredDisplayFromBlock(block, 'display_target') : null;
    const contract = declared ? { text: descriptor.text, ms: descriptor.duration } : liveValueContract(block.type, fields,
      metadata.displayProfile === 'legacy-v1' || (_pendingBlockMeta.disabled && !canonical) ? 'legacy-v1' : 'shared-v1');
    const waitVn = makeNode(descriptor?.labels?.reading ?? 'Reading value...', 0);
    const wait = getNode(waitVn);
    const linked = metadata.graphDisplayTarget !== undefined;
    if (linked && block.getNextBlock()) throw new Error('AMBIGUOUS_GRAPH_DISPLAY_CONTINUATION');
    const displayVn = linked ? graphTarget(metadata.graphDisplayTarget, block, false)
      : makeNode(contract.text, contract.ms, { disabled: wait.disabled });
    const display = getNode(displayVn);
    display.liveTemplate = contract.text;
    const hook = metadata.displayHookName === undefined ? 'liveValueHook_' + waitVn : metadata.displayHookName;
    const semantics = declared ? { ...descriptor, target: displayVn } : liveValueDisplay(contract, displayVn);
    const definition = canonical ? createDialogueDisplayHook(semantics, displayVn, hook) : contract;
    registerHook(hook, definition.body, { parameterNames: definition.parameterNames, disabled: wait.disabled });
    wait.hook = hook; wait.hookArguments = ['__npc_text_' + displayVn];
    wait.liveDisplay = displayVn;
    if (semantics) {
      wait.display = semantics;
      const flags = { memory: 'usesHsqlMemory', quests: 'usesQuestTable', reputation: 'usesReputation',
        cooldowns: 'usesCooldowns', stock: 'usesShopStock', 'world-state': 'usesWorldState' };
      if (!wait.disabled) for (const feature of compileDialogueValueRead(semantics.read).features) state[flags[feature]] = true;
    }
    wait.reactions = [{ code: 0, target: displayVn }];
    const next = block.getNextBlock();
    if (next) {
      const target = processActionBlock(next, displayVn);
      if (!target) throw new Error('UNSUPPORTED_ACTION_CONTINUATION: ' + next.type);
      display.choices.push({ label: descriptor?.labels?.continue ?? 'Continue', targetVarName: target, blockId: display.blockId });
    }
    return waitVn;
  }

  /** Reuse identical definitions; the existing compatibility guard rejects hash collisions. */
  function registerStorageHook(prefix, body, opts = {}) {
    const name = storageHookName(prefix, body);
    registerHook(name, body, opts);
    return name;
  }

  /** Exact legacy rendering plus explicit business metadata, with no Lua inference. */
  function registerQuestAction(prefix, action, rewardTitle) {
    const hook = createDialogueQuestAuthoringHook(action, 'visual', rewardTitle);
    for (const feature of dialogueQuestActionFeatures(hook.action)) {
      if (feature === 'quests') state.usesQuestTable = true;
      else if (feature === 'quest-effects') state.usesQuestEffects = true;
      else if (feature === 'reputation') state.usesReputation = true;
      else state.usesHsqlMemory = true;
    }
    return registerStorageHook(prefix, hook.body, { action: hook.action });
  }

  /** Bind a persistent predicate's complete body to its own compatible definition. */
  function makeStorageBranchAction(prefix, body, block, waitText) {
    return makeBranchAction(storageHookName(prefix, body), body, block, waitText);
  }

  // =============================================================================
  // SHARED ACTION BUILDERS
  // =============================================================================

  /**
   * Build a hook-backed branch action using Blockly THEN/ELSE inputs.
   *
   * @returns {string} Root wait-node variable name.
   */
  function makeBranchAction(hookFn, bodyLines, block, waitText, opts = {}) {
    if (opts.condition) {
      applyConditionDependencies(state, opts.condition);
    }
    registerHook(hookFn, bodyLines, opts);
    const waitVn   = makeResultNode(block, waitText ?? 'Checking...', makeNode);
    const waitNode = getNode(waitVn);
    waitNode.hook  = hookFn;
    if (opts.condition) waitNode.condition = opts.condition;
    waitNode.reactions = explicitResultReactions(block, waitVn, processActions) ?? [
      { code: 0,  target: processActions(block, 'THEN', waitVn) || makeNode('Done.') },
      { code: -1, target: processActions(block, 'ELSE', waitVn) || makeNode('Condition not met.') },
    ];
    if (opts.condition) assertDialogueConditionResults(waitNode.reactions.map(reaction => reaction.code));
    return waitVn;
  }

  /** Keep an authored successor; terminal success text is only a fallback. */
  function continueAction(block, source, successText) {
    const next = block.getNextBlock();
    if (!next) return makeNode(successText);
    const target = processActionBlock(next, source);
    if (!target) throw new Error('UNSUPPORTED_ACTION_CONTINUATION: ' + next.type);
    return target;
  }

  // =============================================================================
  // FLOW PROCESSING
  // =============================================================================

  /**
   * Convert a chain of Choice/Go Back blocks into generator choice metadata.
   *
   * @returns {Array<{label:string,targetVarName:string}>} Generated choices.
   */
  function processChoices(block, inputName, parentVarName) {
    const choices = [];
    state.menuStack.push(parentVarName);
    try {
      let child = block.getInputTargetBlock(inputName);
      while (child) {
        // Respect the Blockly disabled state of each choice/go-back block.
        const choiceDisabled = typeof child.isEnabled === 'function' ? !child.isEnabled() : false;
        if (child.type === 'npc_graph_choice') {
          const target = graphTarget(child.getFieldValue('TARGET'), child);
          choices.push({ label: child.getFieldValue('LABEL'), targetVarName: target,
            disabled: choiceDisabled || Boolean(getNode(target)?.disabled), blockId: child.id });
        } else if (child.type === 'npc_choice') {
          const label  = child.getFieldValue('LABEL');
          // If the choice block is disabled, propagate that to the pending metadata
          // so that any action nodes generated inside also carry the disabled flag.
          // Also set _subtreeDisabled so all actions in the chain inherit it.
          const prevSubtree = _subtreeDisabled;
          const previousMetadata = _pendingBlockMeta;
          if (choiceDisabled) {
            _subtreeDisabled = true;
            _pendingBlockMeta = { comment: _pendingBlockMeta.comment, disabled: true };
          }
          let action;
          try {
            action = processActions(child, 'ACTIONS', parentVarName);
          } catch (error) {
            _pendingBlockMeta = previousMetadata;
            throw error;
          } finally {
            _subtreeDisabled = prevSubtree;
          }
          // A disabled first action has no executable destination. Retain this
          // route as a draft as well, rather than emit an enabled dangling edge
          // or invent a replacement no-op. Enabling the action restores it.
          choices.push({ label, targetVarName: action || makeNode(label), disabled: choiceDisabled || Boolean(getNode(action)?.disabled),
            ...(typeof child.id === 'string' && child.id !== '' ? { blockId: child.id } : {}) });
        } else if (child.type === 'npc_goback') {
          const label = child.getFieldValue('LABEL');
          const depth = readBlockData(child).menuBackDepth ?? Math.min(1, state.menuStack.length - 1);
          if (!Number.isInteger(depth) || depth < 0 || depth >= state.menuStack.length) throw new Error('INVALID_MENU_BACK_DEPTH');
          choices.push({ label, targetVarName: '__BACK__' + state.menuStack.at(-1 - depth), disabled: choiceDisabled,
            ...(typeof child.id === 'string' && child.id !== '' ? { blockId: child.id } : {}) });
        }
        child = child.getNextBlock();
      }
      return choices;
    } finally { state.menuStack.pop(); }
  }

  /**
   * Convert the first action connected to a statement input into dialog state.
   *
   * @returns {string|null} Generated root node variable name.
   */
  function processActions(block, inputName, parentVarName) {
    const child = block.getInputTargetBlock(inputName);
    if (!child) return null;

    if (child.type === 'npc_choice' || child.type === 'npc_goback') {
      const meta = readBlockData(block);
      const nodeText = meta.nodeText ?? block.getFieldValue('LABEL') ?? '...';
      const nodeMs   = Number(meta.nodeMs ?? 2000);
      const vn   = makeNode(nodeText, nodeMs);
      const node = getNode(vn);
      const choices = processChoices(block, inputName, vn);
      for (const c of choices) {
        node.choices.push({
          label: c.label,
          targetVarName: c.targetVarName?.startsWith('__BACK__') ? c.targetVarName.slice(8) : c.targetVarName,
          disabled: c.disabled,
          ...(c.blockId === undefined ? {} : { blockId: c.blockId }),
        });
      }
      return vn;
    }

    return processActionBlock(child, parentVarName);
  }

  /** Preserve an imported shared terminal and every editable source owner. */
  processActions.reuseTerminalTarget = (target, block) => {
    const node = getNode(target);
    if (node.hook || node.choices.length || node.reactions.length) throw new Error('INVALID_SHARED_TERMINAL');
    state.visitedBlocks.add(block); state.blockNodes.set(block, target);
    if (typeof block.id === 'string' && block.id !== node.blockId) {
      node.blockIdAliases = [...new Set([...(node.blockIdAliases ?? []), block.id])];
    }
    return target;
  };

  // =============================================================================
  // ACTION DISPATCH
  // =============================================================================

  /**
   * Convert a Blockly action block into one or more Lua dialog nodes/hooks.
   *
   * The dispatch intentionally calls category modules first. Remaining inline
   * cases are legacy groups that will be extracted progressively.
   */
  function processActionBlock(block, parentVarName) {
    const previous = _activeBlock;
    _activeBlock = block;
    let failure;
    try { return processActionBlockInner(block, parentVarName); }
    catch (error) {
      if (error instanceof Error && error.blockId === undefined && typeof block?.id === 'string' && block.id !== '') error.blockId = block.id;
      failure = error;
    } finally { _activeBlock = previous; }
    // Restore the caller's context before propagating any producer failure.
    throw failure;
  }

  function processActionBlockInner(block, parentVarName) {
    if (!block) return null;
    if (block.type === 'npc_graph_ref') {
      if (block.getNextBlock()) throw new Error('AMBIGUOUS_GRAPH_REFERENCE_CONTINUATION');
      return graphTarget(block.getFieldValue('TARGET'), block);
    }
    state.visitedBlocks.add(block);
    const blockComment  = (typeof block.getCommentText === 'function' ? block.getCommentText() : null) || null;
    // Block is disabled if either the block itself is disabled OR it lives inside
    // a disabled choice subtree (_subtreeDisabled flag set by processChoices).
    const blockDisabled = _subtreeDisabled || (typeof block.isEnabled === 'function' ? !block.isEnabled() : false);
    _pendingBlockMeta = { comment: blockComment, disabled: blockDisabled };

    const meta = readBlockData(block);
    const finish = result => {
      const node = getNode(result);
      state.blockNodes.set(block, result);
      if (!node.disabled) {
        const bound = boundActionFromBlock(block, state);
        if (bound) {
          const previousHook = node.hook;
          registerHook(bound.funcName, bound.body, { parameterNames: bound.parameterNames });
          node.hook = bound.funcName; node.hookArguments = bound.params;
          node.action = bound.action; node.bindings = bound.bindings;
          if (!state.nodes.some(other => other.hook === previousHook)) state.hooks.delete(previousHook);
        }
      }
      // Plain Say owns editable TEXT/MS fields; imported wait data must not mask edits.
      if (node.hook && block.type !== 'npc_say' && !isDialogueRootBlock(block)) {
        node.text = meta.waitText ?? node.text;
        node.ms = meta.waitMs ?? node.ms;
      }
      return result;
    };

    // Dependency bundle passed to category modules. Keeping this explicit makes
    // action files easy to read/test without importing mutable generator state.
    const actionCtx = {
      state,
      disabled: blockDisabled,
      getOptionalVarName,
      getOptionalVarExpression,
      sanitizeIdentPart,
      registerHook,
      registerStorageHook,
      registerQuestAction,
      makeStorageBranchAction,
      makeNode,
      getNode,
      processActions,
      processChoices,
      processActionBlock,
      processGreeting,
      graphTarget,
      processCondGreeting,
      genSayValue,
      genConfirm,
      buildConditionExpression,
      makeBranchAction,
      continueAction,
      makeLiveValueAction,
      hashCode,
      luaStringLiteral,
    };

    const persistentBranch = !blockDisabled && meta.conditionProfile !== 'legacy-v1'
      ? readPersistentBranchBlock(block) : null;
    if (persistentBranch) {
      const definition = createDialogueConditionAuthoringHook(persistentBranch.condition, persistentBranch.origin);
      const name = storageHookName('persistentBranchHook_' + block.type, definition.body);
      return finish(makeBranchAction(name, definition.body, block, 'Checking...', {
        condition: definition.condition, parameterNames: definition.parameterNames,
      }));
    }
    const mutationResult = genPersistentMutation(block, actionCtx);
    if (mutationResult !== undefined) return finish(mutationResult);
    const crewResult = genCrewAction(block, actionCtx);
    if (crewResult !== undefined) return finish(crewResult);
    const worldResult = genWorldAction(block, actionCtx);
    if (worldResult !== undefined) return finish(worldResult);
    const sequenceResult = genSequenceAction(block, actionCtx);
    if (sequenceResult !== undefined) return finish(sequenceResult);
    const branchResult = genBranchAction(block, actionCtx);
    if (branchResult !== undefined) return finish(branchResult);
    const itemResult = genItemAction(block, actionCtx);
    if (itemResult !== undefined) return finish(itemResult);
    const persistenceResult = genPersistenceAction(block, actionCtx);
    if (persistenceResult !== undefined) return finish(persistenceResult);
    const questResult = genQuestAction(block, actionCtx);
    if (questResult !== undefined) return finish(questResult);
    const reputationResult = genReputationAction(block, actionCtx);
    if (reputationResult !== undefined) return finish(reputationResult);
    const cooldownResult = genCooldownAction(block, actionCtx);
    if (cooldownResult !== undefined) return finish(cooldownResult);
    const stockResult = genStockAction(block, actionCtx);
    if (stockResult !== undefined) return finish(stockResult);
    const worldStateResult = genWorldStateAction(block, actionCtx);
    if (worldStateResult !== undefined) return finish(worldStateResult);
    const advancedResult = genAdvancedAction(block, actionCtx);
    if (advancedResult !== undefined) return finish(advancedResult);
    const dialogResult = genDialogAction(block, actionCtx);
    if (dialogResult !== undefined) return finish(dialogResult);

    return null;
  }

  // =============================================================================
  // DIALOG ROOTS
  // =============================================================================

  /**
   * Generate the root dialog entry from a Greeting block.
   *
   * @returns {string} Root node variable name.
   */
  function processGreeting(block) {
    const text = block.getFieldValue('TEXT');
    const ms   = Number(block.getFieldValue('MS') ?? 2000);
    const vn   = block.type === 'npc_greeting' ? 'entry' : nextVar();
    if (vn === 'entry') state.rootVar = 'entry';
    state.nodes.push({ varName: vn, text, ms, hook: null, reactions: [], choices: [], comment: _pendingBlockMeta.comment,
      ...(typeof _activeBlock?.id === 'string' && _activeBlock.id !== '' ? { blockId: _activeBlock.id } : {}) });
    state.nodeIndex.set(vn, state.nodes.at(-1)); state.blockNodes.set(block, vn);
    _pendingBlockMeta = { comment: null, disabled: false };
    const choices = processChoices(block, 'CHOICES', vn);
    const node = getNode(vn);
    for (const c of choices) {
      if (c.targetVarName && c.targetVarName.startsWith('__BACK__')) {
        node.choices.push({ ...c, targetVarName: c.targetVarName.slice(8) });
      } else {
        node.choices.push({ ...c });
      }
    }
    return vn;
  }

  // npc_cond_greeting: conditional root — evaluates expression, branches to THEN or ELSE greeting
  /**
   * Generate a conditional root that routes to THEN/ELSE greetings.
   *
   * @returns {string} Root node variable name.
   */
  function processCondGreeting(block) {
    const condBlock  = block.getInputTargetBlock('COND');
    const condition = readBlockData(block).conditionProfile === 'legacy-v1' ? null : readTypedCondition(condBlock, state);
    const expr = condition === null ? buildConditionExpression(condBlock) : compileDialogueCondition(condition).lua;
    const hookFn = `condGreetingHook_${Math.abs(hashCode(expr))}`;
    const definition = condition === null ? null : createDialogueConditionAuthoringHook(condition, 'greeting', hookFn);
    registerHook(hookFn, definition ? definition.body : [
      `local _c = ${expr}`,
      `if _c then return 0 end`,
      `return -1`,
    ], { parameterNames: definition?.parameterNames });

    // Root wait node (very short — just evaluates the condition)
    const rootVn   = 'entry';
    state.rootVar = 'entry';
    state.nodes.push({ varName: rootVn, text: '...', ms: 100, hook: hookFn, reactions: [], choices: [],
      ...(typeof _activeBlock?.id === 'string' && _activeBlock.id !== '' ? { blockId: _activeBlock.id } : {}) });
    state.nodeIndex.set(rootVn, state.nodes.at(-1)); state.blockNodes.set(block, rootVn);
    const rootNode = state.nodes.find(n => n.varName === rootVn);
    if (definition) {
      rootNode.condition = definition.condition;
      rootNode.hookArguments = [];
    }

    // THEN branch — new greeting node
    const thenText = block.getFieldValue('TEXT_THEN') ?? '...';
    const thenMs   = Number(block.getFieldValue('MS_THEN') ?? 2000);
    const thenVn   = nextVar('then');
    state.nodes.push({ varName: thenVn, text: thenText, ms: thenMs, hook: null, reactions: [], choices: [],
      ...(typeof _activeBlock?.id === 'string' && _activeBlock.id !== '' ? { blockId: _activeBlock.id } : {}) });
    state.nodeIndex.set(thenVn, state.nodes.at(-1));
    const thenNode = state.nodes.find(n => n.varName === thenVn);
    const thenChoices = processChoices(block, 'CHOICES_THEN', thenVn);
    for (const c of thenChoices) {
      thenNode.choices.push({
        label: c.label,
        targetVarName: c.targetVarName?.startsWith('__BACK__') ? c.targetVarName.slice(8) : c.targetVarName,
        disabled: c.disabled,
        ...(c.blockId === undefined ? {} : { blockId: c.blockId }),
      });
    }

    // ELSE branch — new greeting node
    const elseText = block.getFieldValue('TEXT_ELSE') ?? '...';
    const elseMs   = Number(block.getFieldValue('MS_ELSE') ?? 2000);
    const elseVn   = nextVar('else');
    state.nodes.push({ varName: elseVn, text: elseText, ms: elseMs, hook: null, reactions: [], choices: [],
      ...(typeof _activeBlock?.id === 'string' && _activeBlock.id !== '' ? { blockId: _activeBlock.id } : {}) });
    state.nodeIndex.set(elseVn, state.nodes.at(-1));
    const elseNode = state.nodes.find(n => n.varName === elseVn);
    const elseChoices = processChoices(block, 'CHOICES_ELSE', elseVn);
    for (const c of elseChoices) {
      elseNode.choices.push({
        label: c.label,
        targetVarName: c.targetVarName?.startsWith('__BACK__') ? c.targetVarName.slice(8) : c.targetVarName,
        disabled: c.disabled,
        ...(c.blockId === undefined ? {} : { blockId: c.blockId }),
      });
    }

    rootNode.reactions = [
      { code:  0, target: thenVn },
      { code: -1, target: elseVn },
    ];
    return rootVn;
  }

  // npc_say_value: say text with a live player value interpolated
  // =============================================================================
  // INLINE DIALOG HELPERS
  // =============================================================================

  /**
   * Generate a live-value Say node backed by a stat-reading hook.
   *
   * @returns {string} Generated node variable name.
   */
  function genSayValue(block) {
    return makeLiveValueAction(block);
  }

  // npc_confirm: generic yes/no confirmation
  /**
   * Generate a yes/no confirmation dialog node.
   *
   * @returns {string} Generated node variable name.
   */
  function genConfirm(block) {
    const text     = block.getFieldValue('TEXT')     ?? 'Are you sure?';
    const ms       = Number(block.getFieldValue('MS') ?? 2000);
    const yesLabel = block.getFieldValue('YES_LABEL') ?? 'Yes, proceed.';
    const noLabel  = block.getFieldValue('NO_LABEL')  ?? 'No, cancel.';
    const vn   = makeNode(text, ms);
    const node = getNode(vn);
    node.menuKind = 'npc_confirm';
    state.menuStack.push(vn);
    try {
      const yesVn = processActions(block, 'YES', vn) || makeNode('Done.');
      const noVn  = processActions(block, 'NO',  vn) || makeNode('Cancelled.');
      node.choices = [
        { label: yesLabel, targetVarName: yesVn },
        { label: noLabel,  targetVarName: noVn  },
      ];
      return vn;
    } finally { state.menuStack.pop(); }
  }

  // =============================================================================
  // PUBLIC API
  // =============================================================================

  return { state, helpers, processGreeting, processCondGreeting, processActionBlock, processActions, processChoices, buildConditionExpression, makeBranchAction, makeNode, getNode, registerHook, nextVar,
    emitLua: (name, scope) => emitLua(state, name, scope),
    emitLuaWithSourceMap: (name, scope, context) => emitLuaWithSourceMap(state, name, scope, context) };
}

export { hashCode, luaStringLiteral, sanitizeIdentPart, textExpr, getOptionalVarName, enrichSerializedBlock, reactionText, attachVarRefInput, serializedVarRef, collectDeclaredVariablesFromBlocks, getMissingConnectedVariables, luaVarLiteral, escapeRegExp, resolveLuaNumeric, syncVariableDisplays, updateVariableReferenceWarnings, VAR_SYNC_BINDINGS };
