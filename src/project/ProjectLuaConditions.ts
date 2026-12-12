/** Closed, non-executing admission of canonical predicate functions and result guards. */
import type { FunctionDeclaration } from 'luaparse';
import { readDialogueConditionAuthoringHook } from '../core/DialogueConditionAuthoring.js';
import type { DialogueCondition } from '../core/DialogueConditions.js';
import { emitResultGuard, RESULT_GUARD_PREFIX } from '../emitter/HookResultGuard.js';
import { ProjectError } from './ProjectSchema.js';

const lines = (source: string) => source.trim().split(/\r?\n/).map(line => line.trim());

/** Every admitted function must be canonical and used by an admitted attachment. */
export function projectLuaConditions(functions: readonly FunctionDeclaration[], source: string) {
  const conditions = new Map<string, DialogueCondition>(), guards = new Map<string, { source: string; target: string }>();
  const used = new Set<string>();
  for (const fn of functions) {
    if (fn.isLocal || fn.identifier?.type !== 'Identifier') throw new ProjectError('LUA_UNSUPPORTED_TOP_LEVEL');
    const name = fn.identifier.name;
    if (name === 'create' || conditions.has(name) || guards.has(name)) throw new ProjectError('LUA_UNSUPPORTED_TOP_LEVEL');
    const range = (fn as FunctionDeclaration & { range: [number, number] }).range;
    const owned = source.slice(range[0], range[1]), body = lines(owned);
    if (name.startsWith(RESULT_GUARD_PREFIX)) {
      const first = fn.body[0];
      const init = first?.type === 'LocalStatement' ? first.init[0] : null;
      const target = init?.type === 'CallExpression' && init.base.type === 'Identifier' && init.base.name === 'pcall'
        && init.arguments[0]?.type === 'Identifier' ? init.arguments[0].name : null;
      if (!target) throw new ProjectError('LUA_UNSUPPORTED_TOP_LEVEL');
      guards.set(name, { source: body.join('\n'), target });
    } else {
      // AST establishes function boundaries; full canonical source establishes
      // the executable meaning. The comment alone never authorizes a function.
      if (body[0] !== `function ${name}(dialogObject)` || body.at(-1) !== 'end') throw new ProjectError('LUA_UNSUPPORTED_TOP_LEVEL');
      let authored;
      try { authored = readDialogueConditionAuthoringHook(body.slice(1, -1).join('\n')); }
      catch { throw new ProjectError('LUA_UNSUPPORTED_TOP_LEVEL'); }
      if (!authored) throw new ProjectError('LUA_UNSUPPORTED_TOP_LEVEL');
      conditions.set(name, authored.condition);
    }
  }
  return {
    resolve(name: string, codes: readonly number[]): DialogueCondition {
      const guard = guards.get(name);
      if (!guard || guard.source !== lines(emitResultGuard(name, guard.target, codes).join('\n')).join('\n')) {
        throw new ProjectError('LUA_UNSUPPORTED_CONDITION_GUARD');
      }
      const condition = conditions.get(guard.target);
      if (!condition) throw new ProjectError('LUA_UNKNOWN_CONDITION');
      used.add(name); used.add(guard.target);
      return condition;
    },
    finish(): void {
      if (used.size !== conditions.size + guards.size) throw new ProjectError('LUA_UNUSED_FUNCTION');
    },
  };
}
