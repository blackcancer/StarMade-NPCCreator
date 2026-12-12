/** Shared hook definition rules used by the API and browser compiler. */
export const CUSTOM_HOOK_MARKER = '-- NPCC_CUSTOM_HOOK_V1';
export interface HookFunctionShape {
  funcName: string;
  body: readonly string[];
  /** Absent means variadic; an explicit array declares exact formal names. */
  parameterNames?: readonly string[];
  /** Explicit custom source must retain its import classification. */
  opaque?: boolean;
}

const reservedWords = new Set([
  'and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function',
  'goto', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return',
  'then', 'true', 'until', 'while',
]);

// Lua's `function name(...)` assigns an existing enclosing local too. Protect
// persistence functions AND retained driver/schema/transaction bindings before
// authoring or lowering; a callback must not replace a successful SQL operation.
const economicRuntimeHelpers = new Set(['_ServerConfig', '_worldName', '_npcDbUrl', '_DriverManager', '_dbSchema',
  '_dbOpen', '_dbIdentifier', '_dbDefault', '_dbTransactionContext', '_dbReadValue', '_dbOperation', '_dbRun',
  '_dbGetRow', '_dbGetRows', '_dbGet', '_dbExec', '_dbGetPlayerValue', '_dbGetPlayerNumber', '_dbGetPlayerText', '_dbHasPlayerRow',
  '_playerKey', '_dbTableExists', '_dbRequirePlayerIdentityProfile', '_projectId', '_moduleId', '_targetSchema',
  '_schemaMetadata', '_schemaTables', '_hasVersion', '_schemaContract', '_moduleKey', '_dbUpsert', '_dbIncrement',
  '_questHasContract', '_questSet', '_questStatus', '_questStep', '_memSet', '_memGetText', '_memGetNumber', '_memHas', '_memIncrement',
  '_flagSet', '_flagGet', '_repGet', '_repAdd', '_repSet', '_cooldownSet', '_cooldownActive', '_cooldownRemaining', '_cooldownClear',
  '_stockGet', '_stockInit', '_stockTake', '_stockAdd', '_stockSet', '_effectHasContract', '_worldGet', '_worldGetNumber', '_worldSet',
  '_dbTransaction', '_dailyInteger', '_dailyReward', '_effectText', '_effectEvent', '_effectClaim',
  '_effectSaveTarget', '_effectSavePlan', '_effectSaveNative', '_paidActivation', '_paidBlockActivation', '_paidActivationSessions',
  '_effectCheckCallback', '_effectStage', '_effectFinish', '_effectReconcile', '_purchaseInteger', '_stockPurchase',
  '_questInteger', '_questPart', '_questCurrent', '_questBind', '_questHandle', '_questFailure', '_questChange', '_questReward', '_questTake',
  '_campaignRules', '_campaignInteger', '_campaignPart', '_campaignContains', '_campaignAtBlock', '_campaignUuid', '_campaignRead', '_campaignStatus',
  '_campaignAttach', '_campaignSame', '_campaignWrite', '_campaignFailure', '_campaignTransition',
  '_npcWaitStart', '_npcWaitPoll', '_npcWaitComplete', '_npcWaitCancel', '_npcWaitInspect', '_npcWaitBindState', '_npcWaitBindEntry']);

/** Reject names that would change Lua syntax rather than identify a symbol. */
export function validateLuaIdentifier(name: unknown): asserts name is string {
  if (typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || reservedWords.has(name)) {
    throw new Error('Invalid Lua identifier: ' + String(name));
  }
}

/** Validate a definition independently of any attachment's bound values. */
export function validateHookDefinition(definition: HookFunctionShape): void {
  validateLuaIdentifier(definition.funcName);
  if (definition.funcName === 'create') throw new Error('Hook name create is reserved for the script entry point');
  if (economicRuntimeHelpers.has(definition.funcName)) throw new Error('Hook name is reserved for economic runtime: ' + definition.funcName);
  if (/^__npc_(?:wait|scale|graph$|result_|live_instance_|context_instance_|values$|value$|text_|campaign_session$)/.test(definition.funcName)
      || ['__npcScaleFactory', 'pcall', 'type', 'error', 'tostring'].includes(definition.funcName)) {
    throw new Error('Hook name is reserved for result validation: ' + definition.funcName);
  }
  if (!Array.isArray(definition.body) || definition.body.length === 0 || definition.body.some((line) => typeof line !== 'string')) {
    throw new Error('Hook body must be a nonempty array of Lua source lines');
  }
  if (definition.opaque !== undefined && typeof definition.opaque !== 'boolean') throw new Error('Hook opaque must be a boolean');
  if (definition.parameterNames !== undefined) {
    if (!Array.isArray(definition.parameterNames)) throw new Error('Hook parameterNames must be an array');
    const names = new Set(['dialogObject']);
    for (const name of definition.parameterNames) {
      validateLuaIdentifier(name);
      if (names.has(name)) throw new Error('Duplicate hook parameter: ' + name);
      names.add(name);
    }
  }
}

/** Bound values may differ; two definitions of the same symbol may not. */
export function assertCompatibleHookDefinitions(existing: HookFunctionShape, incoming: HookFunctionShape): void {
  validateHookDefinition(existing);
  validateHookDefinition(incoming);
  if (existing.funcName !== incoming.funcName || existing.body.join('\n') !== incoming.body.join('\n')
      || JSON.stringify(existing.parameterNames ?? null) !== JSON.stringify(incoming.parameterNames ?? null)
      || (existing.opaque ?? false) !== (incoming.opaque ?? false)) {
    throw new Error('Conflicting hook definition: ' + incoming.funcName);
  }
}

/** Legacy bound arguments are trusted Lua expressions, never formal names. */
export function validateHookArguments(definition: HookFunctionShape, args: readonly string[]): void {
  if (!Array.isArray(args) || args.some((argument) => typeof argument !== 'string' || argument.trim() === '')) {
    throw new Error('Hook arguments must be nonempty Lua expressions');
  }
  if (definition.parameterNames !== undefined && args.length !== definition.parameterNames.length) {
    throw new Error('Hook argument count differs from parameterNames: ' + definition.funcName);
  }
}
