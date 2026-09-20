/** @fileoverview Inspect complete imported source against its reconstructed model. */
import { generateWorkspaceLua } from '../compileWorkspace.js';
import { inspectGeneration } from '../generator/core.js';
import { _state } from '../generator/state.js';
import { luaTokens } from './lua-tokens.js';
import { extractGlobalFunctions } from './lua-functions.js';
import { decodeLuaStringContent } from '../../../src/emitter/LuaText.ts';
import { runtimeValueExpression } from '../../../src/emitter/RuntimeVariables.ts';

export const LUA_FIDELITY_WORK_LIMIT = 8 * 1024 * 1024;

/** Read the parser's own serialized blocks, not arbitrary user-provided objects. */
function auditWorkspace(state) {
  const adapters = new Map(), all = [], roots = state.blocks.blocks;
  const pending = roots.map(data => [data, null]);
  while (pending.length) {
    const [data, parent] = pending.pop();
    const block = {
      type: data.type, data: data.data,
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
export function auditLuaFidelity(source, state, functions, actions, helpers, guards) {
  const issues = [];
  const budget = { remaining: LUA_FIDELITY_WORK_LIMIT };
  const issue = (code, text) => issues.push({ code, statement: 1, text: text.slice(0, 200) });
  let expected;
  try {
    expected = inspectGeneration(() => {
      const { adapters, workspace } = auditWorkspace(state);
      const lua = generateWorkspaceLua(workspace, 'Import fidelity');
      return { lua, adapters, generated: _state };
    });
  } catch (error) {
    issue('UNQUALIFIED_IMPORT_MODEL', String(error.message));
    return issues;
  }
  const generatedFunctions = extractGlobalFunctions(expected.lua);
  const definitions = new Map(generatedFunctions.map(fn => [fn.name, fn]));
  const audited = new Set();
  for (const [block, original] of actions) {
    const id = expected.generated.blockNodes.get(expected.adapters.get(block));
    const node = expected.generated.nodes.find(node => node.varName === id);
    const hook = expected.generated.hooks.get(node?.hook);
    audited.add(original.name);
    if (!hook || comparable(original.body, budget, original.parameters, original.arguments)
        !== comparable(hook.body.join('\n'), budget, hook.parameterNames || [], node.hookArguments.map(argument =>
          expected.generated.runtimeVariables.has(argument) ? runtimeValueExpression(argument) : argument))) {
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
  if (comparable(preamble(source, functions), budget) !== comparable(preamble(expected.lua, generatedFunctions), budget)) {
    issue('UNSUPPORTED_MODULE_PREAMBLE', 'Module-level source is not represented by the reconstructed declarations and persistence helpers.');
  }
  return issues;
}
