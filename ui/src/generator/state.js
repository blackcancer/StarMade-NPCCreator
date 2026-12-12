// generator/state.js — Explicit state allocated by each generator context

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
    nodeIndex: new Map(), // Owned node identity; no cross-compilation cache.
    graphDefinitions: new Map(), // Explicit local graph IDs -> source blocks.
    graphReservations: new Map(), // Primary symbols reserved before iterative dispatch.
    graphPending: [], // Reachable definitions; cycles reuse reservations.
    graphPlaceholders: new Map(), // Disabled state until the reserved producer completes.
    usesHsqlMemory: false,
    usesQuestTable: false,
    usesQuestEffects: false,
    usesReputation: false,
    usesCooldowns:  false,
    usesShopStock:  false,
    usesStockPurchases: false,
    usesPaidActivations: false,
    usesDailyRewards: false,
    usesWorldState: false,
    usesCampaigns: false,
  };
}
