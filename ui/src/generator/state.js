// generator/state.js — GeneratorState singleton reset between generations

/** Create a fresh mutable generator state object. */
export function createState() {
  return {
    nodeCounter: 0,
    // funcName → { body: string[], parameterNames?: string[], disabled, comment }
    hooks: new Map(),
    // Each node owns hookArguments[] and its own emitted hook instance/reactions.
    // { varName, text, ms, hook, hookArguments[], reactions[], choices[], comment, disabled }
    nodes: [],
    rootVar: 'entry',
    dbTables: new Map(),    // table → { cols }
    luaVars: [],            // { name, mode, value }
    runtimeVariables: new Set(), // SQL destinations; values are allocated per create, never globally.
    menuStack: [], // Lexical menu ancestry; action continuations are not menu parents.
    visitedBlocks: new Set(), // Actual action/expression dispatch, not every connected draft.
    blockNodes: new Map(), // Source block -> generated primary node, for import fidelity checks.
    usesHsqlMemory: false,
    usesQuestTable: false,
    usesQuestEffects: false,
    usesReputation: false,
    usesCooldowns:  false,
    usesShopStock:  false,
    usesStockPurchases: false,
    usesPaidActivations: false,
    usesWorldState: false,
  };
}

// Module-level mutable state (reset on each generateLua call)
export let _state = createState();

/** Reset the module-level generator state before a new generation pass. */
export function resetState() {
  _state = createState();
}

/** Run a synchronous inspection without replacing the caller's generator state. */
export function withGeneratorState(callback) {
  const previous = _state;
  _state = createState();
  try { return callback(); }
  finally { _state = previous; }
}
