/**
 * @fileoverview Fail-closed native action results, shared by both emitters.
 * The native action ABI coerces numbers/strings and can terminate the process on
 * a missing transition. Each attachment therefore gets its own checked wrapper.
 * This is not a sandbox, effect rollback, retry policy or a world-effect proof.
 */
export const RESULT_GUARD_PREFIX = '__npc_result_';

/**
 * Emit the canonical body for an attachment with graph-validated int32 results.
 * @param functionName Validated, non-reserved original function identifier.
 * @param codes Nonempty, unique int32 reaction codes from the validated graph.
 * @returns Lua source lines, also used to recognize intact guards on import.
 * @example resultGuardBody('give', [0, -1]);
 */
export function resultGuardBody(functionName: string, codes: readonly number[]): string[] {
  return [
    `local _ok, _result = pcall(${functionName}, dialogObject, ...)`,
    `if not _ok then error("HOOK_EXECUTION_FAILED:${functionName}: " .. tostring(_result), 0) end`,
    `if type(_result) ~= "number" or not (${codes.map(code => `_result == ${code}`).join(' or ')}) then`,
    `  error("HOOK_RESULT_UNMAPPED:${functionName}", 0)`,
    'end',
    'return _result',
  ];
}

/** Emit one global wrapper; it adds no local in the native create() function. */
export function emitResultGuard(name: string, functionName: string, codes: readonly number[]): string[] {
  return [`function ${name}(dialogObject, ...)`, ...resultGuardBody(functionName, codes).map(line => '  ' + line), 'end', ''];
}
