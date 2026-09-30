/**
 * @fileoverview Shared utilities for StarMade NPC Creator Lua generation.
 *
 * Contains pure formatting helpers plus lightweight generator-state helpers used
 * by parser and action modules. Public helpers are intentionally grouped by
 * responsibility for easier maintenance.
 *
 * @author InitSysRev
 * @version 1.0.0
 */

import { validateHookDefinition, assertCompatibleHookDefinitions } from '../../../src/core/HookContract.ts';
export { resolvePlaceholders, formatArgs, textExpr, luaStringLiteral } from '../../../src/emitter/LuaText.ts';
import { luaStringLiteral } from '../../../src/emitter/LuaText.ts';
import { runtimeValueExpression } from '../../../src/emitter/RuntimeVariables.ts';

// =============================================================================
// TEXT / LUA LITERAL HELPERS
// =============================================================================

/** Sanitize arbitrary text into a safe Lua identifier segment. */
export function sanitizeIdentPart(value) {
  return String(value || '').replace(/\W+/g, '_').replace(/^_+|_+$/g, '') || 'value';
}

/** Produce a stable integer hash for generated hook names. */
export function hashCode(s) {
  s = String(s || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return h;
}

/** Escape text for safe insertion into a RegExp pattern. */
export function escapeRegExp(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Resolve a Lua numeric token from literals, local assignments or constants. */
export function resolveLuaNumeric(token, body, constVals) {
  token = String(token || '').trim().replace(/;$/, '');
  if (!token) return 0;
  if (/^-?\d+(?:\.\d+)?$/.test(token)) return Number(token);
  const localRe = new RegExp(`(?:^|\\r?\\n)\\s*(?:local\\s+)?${escapeRegExp(token)}\\s*=\\s*(-?\\d+(?:\\.\\d+)?)\\s*;?`, 'm');
  const localM = String(body || '').match(localRe);
  if (localM) return Number(localM[1]);
  if (constVals && Object.prototype.hasOwnProperty.call(constVals, token)) {
    return Number(constVals[token]) || 0;
  }
  return 0;
}

// =============================================================================
// BLOCK SERIALIZATION METADATA
// =============================================================================

/** Parse JSON metadata stored in Blockly block.data. */
export function readBlockData(block) {
  if (!block?.data) return {};
  try { return JSON.parse(block.data) || {}; } catch { return {}; }
}

/** Attach parser metadata to a serialized Blockly block. */
export function enrichSerializedBlock(block, data) {
  if (data && Object.keys(data).length > 0) block.data = JSON.stringify(data);
  return block;
}

/** Resolve a reaction target text by return code, with fallback. */
export function reactionText(meta, code, fallback) {
  const reactions = Array.isArray(meta?.reactions) ? meta.reactions : [];
  const hit = reactions.find(r => Number(r.code) === Number(code));
  return hit?.text ?? fallback;
}

// =============================================================================
// VARIABLE REFERENCES
// =============================================================================

/** Read a connected Var Reference block name from an optional value input. */
export function getOptionalVarName(block, inputName) {
  const child = block?.getInputTargetBlock ? block.getInputTargetBlock(inputName) : null;
  if (!child || child.type !== 'npc_var_ref') return '';
  return String(child.getFieldValue('NAME') || '').trim();
}

/** Build serialized Blockly state for a Var Reference block. */
export function serializedVarRef(varName) {
  if (!varName) return null;
  return { block: { type: 'npc_var_ref', fields: { NAME: varName } } };
}

/** Attach a serialized Var Reference input to a serialized block. */
export function attachVarRefInput(block, inputName, varName) {
  if (!varName) return block;
  block.inputs = block.inputs || {};
  block.inputs[inputName] = serializedVarRef(varName);
  return block;
}

/** Collect floating Variable block declarations from a workspace block list. */
export function collectDeclaredVariablesFromBlocks(blocks) {
  const vars = new Map();
  for (const b of blocks || []) {
    if (b.type !== 'npc_lua_var') continue;
    const name = String(b.getFieldValue('NAME') || '').trim();
    if (!name) continue;
    vars.set(name, {
      value: String(b.getFieldValue('VALUE') || ''),
      mode: b.getFieldValue('MODE') || 'raw',
    });
  }
  return vars;
}

/** List connected Var References that have no matching declaration. */
export function getMissingConnectedVariables(allBlocks) {
  const vars = collectDeclaredVariablesFromBlocks(allBlocks);
  const missing = new Set();
  for (const b of allBlocks) {
    if (b.type !== 'npc_var_ref') continue;
    if (!(b.getParent && b.getParent())) continue;
    const name = String(b.getFieldValue('NAME') || '').trim();
    if (name && !vars.has(name)) missing.add(name);
  }
  return Array.from(missing).sort((a, b) => a.localeCompare(b));
}

/** Convert a Variable block value into the correct Lua literal/raw text. */
export function luaVarLiteral(mode, value) {
  if (mode === 'text')   return luaStringLiteral(value || '');
  if (mode === 'number') return String(Number(value) || 0);
  return String(value || 'nil');
}


/** Bind stateful legacy helpers to one explicit context, never a module singleton. */
export function createHelpers(state) {
  // =============================================================================
  // NODE HELPERS
  // =============================================================================

  /** Allocate a unique generated Lua variable name. */
  function nextVar(prefix = 'entry') {
    return `${prefix}${++state.nodeCounter}`;
  }

  /** Create a basic dialog node in generator state. */
  function makeNode(text, ms = 2000) {
    const vn = nextVar();
    state.nodes.push({ varName: vn, text, ms, hook: null, hookArguments: [], reactions: [], choices: [] });
    return vn;
  }

  /** Find a generated node by Lua variable name. */
  function getNode(vn) {
    return state.nodes.find(n => n.varName === vn);
  }

  /** Register a validated Lua definition; reject conflicting bodies or formals. */
  function registerHook(funcName, bodyLines, opts = {}) {
    const definition = { funcName, body: bodyLines, parameterNames: opts.parameterNames };
    validateHookDefinition(definition);
    if (!state.hooks.has(funcName)) {
      state.hooks.set(funcName, { body: [...bodyLines], parameterNames: opts.parameterNames?.slice() });
    } else {
      const existing = state.hooks.get(funcName);
      assertCompatibleHookDefinitions({ funcName, ...(Array.isArray(existing) ? { body: existing } : existing) }, definition);
    }
  }

  /** Body expressions read SQL variables at invocation; native argument names stay separate. */
  function getOptionalVarExpression(block, inputName) {
    const name = getOptionalVarName(block, inputName);
    return state.runtimeVariables.has(name) ? runtimeValueExpression(name) : name;
  }

  // =============================================================================
  // LEGACY FLOW HELPERS
  // =============================================================================

  /** Legacy branch helper retained for modules still importing helpers.js directly. */
  function makeBranchAction(hookFn, bodyLines, block, waitText) {
    registerHook(hookFn, bodyLines);
    const waitVn   = makeNode(waitText || 'Checking...');
    const waitNode = getNode(waitVn);
    waitNode.hook  = hookFn;
    const thenVn = processActions(block, 'THEN', waitVn);
    const elseVn = processActions(block, 'ELSE', waitVn);
    waitNode.reactions = [
      { code:  0, target: thenVn  || makeNode('Done.') },
      { code: -1, target: elseVn  || makeNode('Condition not met.') },
    ];
    return waitVn;
  }

  // =============================================================================
  // LEGACY CHOICE PROCESSING
  // =============================================================================

  /** Legacy choice-chain processor retained for older generator modules. */
  function processChoices(block, inputName, parentVarName) {
    const choices = [];
    let child = block.getInputTargetBlock(inputName);
    while (child) {
      if (child.type === 'npc_choice') {
        const label  = child.getFieldValue('LABEL');
        const action = processActions(child, 'ACTIONS', parentVarName);
        choices.push({ label, targetVarName: action || makeNode(label) });
      } else if (child.type === 'npc_goback') {
        const label = child.getFieldValue('LABEL');
        choices.push({ label, targetVarName: '__BACK__' + parentVarName });
      }
      child = child.getNextBlock();
    }
    return choices;
  }

  /** Legacy action processor retained for older generator modules. */
  function processActions(block, inputName, parentVarName) {
    const child = block.getInputTargetBlock(inputName);
    if (!child) return null;

    if (child.type === 'npc_choice' || child.type === 'npc_goback') {
      const meta = readBlockData(block);
      const nodeText = meta.nodeText || block.getFieldValue('LABEL') || '...';
      const nodeMs   = Number(meta.nodeMs) || 2000;
      const vn   = makeNode(nodeText, nodeMs);
      const node = getNode(vn);
      const choices = processChoices(block, inputName, parentVarName);
      for (const c of choices) {
        node.choices.push({
          label: c.label,
          targetVarName: c.targetVarName?.startsWith('__BACK__') ? parentVarName : c.targetVarName,
        });
      }
      return vn;
    }

    return processActionBlock(child, parentVarName);
  }

  // Forward declaration — filled by generator/blocks/index.js
  let processActionBlock = (_block, _parentVarName) => null;

  /** Inject the current processActionBlock implementation to avoid circular imports. */
  function setProcessActionBlock(fn) {
    processActionBlock = fn;
  }
  return { nextVar, makeNode, getNode, registerHook, getOptionalVarExpression, makeBranchAction, processChoices, processActions, setProcessActionBlock, get processActionBlock() { return processActionBlock; } };
}
