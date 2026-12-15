import assert from 'node:assert/strict';
import { compileDialogue, decodeDialogueInput, validateDialogue, compileDialogueCondition, decodeDialogueCondition,
  DIALOGUE_CONDITIONS, DIALOGUE_CONDITION_LIMITS, DIALOGUE_CONDITION_ROUTING, Hooks, DialogNode, ScriptDefinition,
  dialogueFromScript, dialogueFromGenerator, type DialogueCondition, type DialogueIR } from '../src/index.js';
import { createDialogueConditionHook } from '../src/core/DialogueConditions.js';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

function graph(condition: DialogueCondition): DialogueIR {
  return { version: 1, name: 'condition', root: 'check', nodes: [
    { id: 'check', kind: 'text', text: 'Checking', duration: 0, choices: [], condition,
      reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] },
    { id: 'yes', kind: 'text', text: 'Yes', duration: 0, choices: [] },
    { id: 'no', kind: 'text', text: 'No', duration: 0, choices: [] },
  ] };
}

function scriptFor(condition: DialogueCondition): ScriptDefinition {
  const script = new ScriptDefinition({ name: 'condition' });
  script.root = new DialogNode('check', 'Checking', 0).setHook(Hooks.condition(condition));
  script.root.addReaction(0, new DialogNode('yes', 'Yes', 0)).addReaction(-1, new DialogNode('no', 'No', 0));
  return script;
}

function visualFor(condition: DialogueCondition) {
  const hook = Hooks.condition(condition);
  return { rootVar: 'check', nodes: graph(condition).nodes.map(node => ({ varName: node.id, text: node.text, ms: node.duration,
    hook: node.condition ? hook.funcName : null, hookArguments: [], choices: [], reactions: [...(node.reactions ?? [])],
    ...(node.condition ? { condition: node.condition } : {}) })),
    hooks: new Map([[hook.funcName, { body: hook.body, parameterNames: hook.parameterNames, condition: hook.condition }]]),
    dbTables: new Map(), luaVars: [], runtimeVariables: new Set<string>() };
}

describe('Typed boolean conditions in the shared IR', () => {
  it('keeps inventory predicates closed and preserves native observation errors rather than false branches', () => {
    const condition: DialogueCondition = { kind: 'inventory', typeId: 424, count: 3 };
    assert.deepEqual(decodeDialogueCondition(condition).condition, condition);
    assert.deepEqual(compileDialogue(graph(condition)).diagnostics, []);
    assert.deepEqual(dialogueFromScript(scriptFor(condition)), dialogueFromGenerator(visualFor(condition), 'condition'));
    const expression = compileDialogueCondition(condition);
    assert.deepEqual(expression.capabilities, ['native.inventory.quantity.read']);
    for (const value of [null, '424', 0, 32768, 0.5, { kind: 'variable', scope: 'module', name: 'id' }]) {
      assert.equal(decodeDialogueCondition({ ...condition, typeId: value }).condition, null);
    }
    for (const value of [null, '3', 0, 2147483648, 0.5, { kind: 'variable', scope: 'module', name: 'quantity' }]) {
      assert.equal(decodeDialogueCondition({ ...condition, count: value }).condition, null);
    }
    assert.equal(decodeDialogueCondition({ ...condition, extra: true }).condition, null);
    assert.equal(compileDialogueCondition(Object.assign({}, condition, { typeId: 0 })).lua, null);
  });

  it('uses shared native observations with correlated number, boolean and conversation-text values', () => {
    const cases: DialogueCondition[] = [
      { kind: 'observed', read: { kind: 'player-value', property: 'health' }, operator: '==', value: 12.5 },
      { kind: 'observed', read: { kind: 'player-value', property: 'max-health' }, operator: '<', value: 100 },
      { kind: 'observed', read: { kind: 'player-value', property: 'faction-id' }, operator: '==', value: -3 },
      { kind: 'observed', read: { kind: 'player-value', property: 'sector-id' }, operator: '==', value: 0 },
      { kind: 'observed', read: { kind: 'player-value', property: 'creative' }, operator: '==', value: false },
      { kind: 'observed', read: { kind: 'conversation-state' }, operator: '==', value: 'ready %s' },
    ];
    for (const condition of cases) {
      assert.deepEqual(decodeDialogueCondition(condition).condition, condition);
      assert.deepEqual(dialogueFromScript(scriptFor(condition)), dialogueFromGenerator(visualFor(condition), 'condition'));
      assert.deepEqual(decodeDialogueInput(graph(condition)).diagnostics, []);
      assert.match(compileDialogue(graph(condition)).lua!, /NPCC_TYPED_CONDITION_V1/);
    }
    const good = cases[0];
    for (const input of [{ ...good, read: null }, { ...good, read: { kind: 'memory-number', key: 'key', defaultValue: 0 } },
      { ...good, value: '12' }, { ...good, value: Infinity }, { ...good, value: Number.MAX_SAFE_INTEGER + 1 },
      { ...cases[4], value: 0 }, { ...cases[4], operator: '<' }, { ...cases[5], value: 0 },
      { ...cases[5], value: 'a'.repeat(65537) }, { ...good, operator: 'execute()' }]) {
      assert.equal(decodeDialogueCondition(input).condition, null);
    }
    const expressions = cases.map(condition => compileDialogueCondition(condition).lua!);
    const source = `local player = {getHealth=function() return 12.5 end, getMaxHealth=function() return 99 end,
      getFactionId=function() return -3 end, getCurrentSectorId=function() return 0 end,
      isCreativeModeEnabled=function() return false end}
      local dialogObject = {getEntity=function() return player end, getConversationState=function() return "ready %s" end}
      ${expressions.map(expression => 'assert(' + expression + ')').join('\n')}
      local ok,failure=pcall(function() player=nil; return ${expressions[0]} end)
      assert(not ok and tostring(failure):find("LIVE_VALUE_PLAYER_UNAVAILABLE",1,true))
      player={getHealth=function() return "12.5" end}
      ok,failure=pcall(function() return ${expressions[0]} end)
      assert(not ok and tostring(failure):find("INVALID_NATIVE_OBSERVATION",1,true))
      dialogObject.getConversationState=function() return 0 end
      ok,failure=pcall(function() return ${expressions[5]} end)
      assert(not ok and tostring(failure):find("INVALID_NATIVE_OBSERVATION",1,true))
      print("LUAJ_SHARED_NATIVE_READS_COMPLETE")`;
    const result = spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar', 'lua', '-'], { input: source, encoding: 'utf8', timeout: 15000 });
    assert.equal(result.error, undefined); assert.equal(result.status, 0); assert.equal(result.stderr, '');
    assert.match(result.stdout, /LUAJ_SHARED_NATIVE_READS_COMPLETE/);
    const wrong = source.replace('getHealth()', 'getMaxHealth()');
    const rejected = spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar', 'lua', '-'], { input: wrong, encoding: 'utf8', timeout: 15000 });
    assert.ok(rejected.status !== 0 || rejected.stderr.includes('assertion failed'), 'The incorrect health read must not pass the independent value oracle');
    assert.doesNotMatch(rejected.stdout, /LUAJ_SHARED_NATIVE_READS_COMPLETE/);
  });
  it('lowers a boolean condition through an explicit integer true/false routing bridge', () => {
    const input = { version: 1, name: 'condition', root: 'check', nodes: [
      { id: 'check', kind: 'text', text: 'Checking', duration: 0, choices: [], condition: { kind: 'constant', value: true },
        reactions: [{ code: 0, target: 'yes' }, { code: -1, target: 'no' }] },
      { id: 'yes', kind: 'text', text: 'Yes', duration: 0, choices: [] },
      { id: 'no', kind: 'text', text: 'No', duration: 0, choices: [] },
    ] };
    const decoded = decodeDialogueInput(input);
    assert.deepEqual(decoded.diagnostics, []);
    const result = compileDialogue(decoded.ir!);
    assert.deepEqual(result.diagnostics, []);
    assert.match(result.lua!, /if true then return 0 end/);
    assert.match(result.lua!, /return -1/);
    assert.ok(result.sourceMap.some(span => span.nodeId === 'check' && span.property === 'condition'));
    const body = result.sourceMap.filter(span => span.nodeId === 'check' && span.property.startsWith('condition.body.'));
    assert.equal(body.length, 2);
    assert.match(result.lua!.split('\n')[body[0].start.line - 1], /if true then return 0 end/);
    assert.match(result.lua!.split('\n')[body[1].start.line - 1], /return -1/);
    assert.deepEqual(compileDialogue({ ...decoded.ir!, nodes: [...decoded.ir!.nodes].reverse() }), result);
  });

  it('freezes registry contracts and keeps boolean observations separate from integer routing', () => {
    assert.deepEqual(Object.keys(DIALOGUE_CONDITIONS).sort(), ['all', 'any', 'at-block', 'constant', 'credits', 'in-team', 'inventory', 'not', 'observed', 'persistent']);
    for (const object of [DIALOGUE_CONDITIONS, DIALOGUE_CONDITION_LIMITS, DIALOGUE_CONDITION_ROUTING,
      DIALOGUE_CONDITION_ROUTING.results, DIALOGUE_CONDITION_ROUTING.resultMeanings]) assert.equal(Object.isFrozen(object), true);
    for (const [kind, contract] of Object.entries(DIALOGUE_CONDITIONS)) {
      assert.equal(contract.kind, kind); assert.equal(contract.resultType, 'boolean'); assert.equal(contract.effect, 'none');
      assert.equal(contract.failurePolicy, 'raise-not-false'); assert.equal(contract.requiresStableConversationContext, true);
      for (const object of [contract, contract.signature]) {
        assert.equal(Object.isFrozen(object), true); assert.equal(Reflect.set(object, 'injected', true), false);
      }
    }
    assert.equal(DIALOGUE_CONDITION_ROUTING.resultType, 'integer');
    assert.deepEqual(DIALOGUE_CONDITION_ROUTING.results, [0, -1]);
    assert.deepEqual(DIALOGUE_CONDITION_ROUTING.resultMeanings, { 0: 'true', '-1': 'false' });
  });

  it('compiles distinct predicates with colliding legacy helper hashes using compiler-owned unique symbols', () => {
    const first: DialogueCondition = { kind: 'credits', operator: '>=', amount: 3574709450 };
    const second: DialogueCondition = { kind: 'credits', operator: '>=', amount: 775928725 };
    assert.equal(Hooks.condition(first).funcName, Hooks.condition(second).funcName);
    const input = graph(first);
    const combined: DialogueIR = { ...input, nodes: [
      { ...input.nodes[0], choices: [{ label: 'Other', target: 'other' }] }, ...input.nodes.slice(1),
      { ...input.nodes[0], id: 'other', condition: second },
    ] };
    const result = compileDialogue(combined);
    assert.deepEqual(result.diagnostics, []);
    assert.match(result.lua!, /observed >= 3574709450/); assert.match(result.lua!, /observed >= 775928725/);
    assert.equal(result.sourceMap.filter(span => span.property === 'condition.body.0').length, 2);
    assert.deepEqual(compileDialogue({ ...combined, nodes: [...combined.nodes].reverse() }), result);
    // Legacy fluent hook definitions still reject a conflicting symbol; callers
    // can name them explicitly instead of silently merging different predicates.
    const script = scriptFor(first);
    const other = new DialogNode('other', 'Other', 0).setHook(Hooks.condition(second));
    other.addReaction(0, script.root!.reactions[0].target).addReaction(-1, script.root!.reactions[1].target);
    script.root!.addChoice('Other', other);
    assert.equal(dialogueFromScript(script).ir, null);
    other.hook = Hooks.condition(second, 'otherPredicate');
    assert.equal(other.hook.funcName, 'otherPredicate');
    assert.deepEqual(dialogueFromScript(script).diagnostics, []);
  });

  it('decodes complete owned trees, rejecting unknown source, coercion, narrowing and partial children', () => {
    const rejects = (input: unknown, code: string, property: string) => {
      const result = decodeDialogueCondition(input);
      assert.equal(result.condition, null);
      assert.ok(result.diagnostics.some(d => d.code === code && d.property === property), JSON.stringify(result));
    };
    for (const input of [null, undefined, [], 1, true, 'return true']) rejects(input, 'EXPECTED_OBJECT', '');
    for (const kind of [undefined, 1, 'constructor', '__proto__', 'raw-lua']) rejects({ kind }, 'UNSUPPORTED_CONDITION', 'kind');
    rejects({ kind: 'constant', value: 'true' }, 'EXPECTED_BOOLEAN', 'value');
    rejects({ kind: 'in-team', expected: 0 }, 'EXPECTED_BOOLEAN', 'expected');
    rejects({ kind: 'constant', value: true, lua: 'os.exit()' }, 'UNSUPPORTED_PROPERTY', 'lua');
    rejects({ kind: 'credits', operator: 'or true', amount: 1 }, 'INVALID_CONDITION_OPERATOR', 'operator');
    rejects({ kind: 'credits', operator: true, amount: 1 }, 'INVALID_CONDITION_OPERATOR', 'operator');
    rejects({ kind: 'credits', operator: '>=', amount: '10' }, 'EXPECTED_NUMBER', 'amount');
    for (const amount of [-1, NaN, Infinity, -Infinity, 0.5, 9007199254740992]) {
      rejects({ kind: 'credits', operator: '>=', amount }, 'INVALID_CONDITION_ARGUMENT', 'amount');
    }
    for (const axis of ['x', 'y', 'z']) {
      rejects({ kind: 'at-block', x: 0, y: 0, z: 0, [axis]: '0' }, 'EXPECTED_NUMBER', axis);
      for (const value of [-2147483649, 2147483648]) {
        rejects({ kind: 'at-block', x: 0, y: 0, z: 0, [axis]: value }, 'INVALID_CONDITION_ARGUMENT', axis);
      }
    }
    rejects({ kind: 'not', operand: null }, 'EXPECTED_OBJECT', 'operand.');
    rejects({ kind: 'all', operands: null }, 'EXPECTED_ARRAY', 'operands');
    rejects({ kind: 'any', operands: [] }, 'CONDITION_OPERAND_LIMIT', 'operands');
    rejects({ kind: 'all', operands: Array(257).fill({ kind: 'constant', value: true }) }, 'CONDITION_OPERAND_LIMIT', 'operands');
    rejects({ kind: 'any', operands: [{ kind: 'constant', value: false }, null] }, 'EXPECTED_OBJECT', 'operands.1.');
    const input = { kind: 'all' as const, operands: [{ kind: 'constant' as const, value: true }] };
    const copy = decodeDialogueCondition(input).condition;
    assert.deepEqual(copy, input); input.operands[0].value = false;
    assert.notDeepEqual(copy, input);
    assert.deepEqual(decodeDialogueCondition({ kind: 'credits', operator: '==', amount: Number.MAX_SAFE_INTEGER }).diagnostics, []);
    assert.deepEqual(decodeDialogueCondition({ kind: 'at-block', x: -2147483648, y: 2147483647, z: 0 }).diagnostics, []);
    const hookInput = { kind: 'not' as const, operand: { kind: 'constant' as const, value: true } };
    const hook = Hooks.condition(hookInput); hookInput.operand.value = false;
    assert.deepEqual(hook.condition, { kind: 'not', operand: { kind: 'constant', value: true } });
    assert.equal(createDialogueConditionHook({ kind: 'constant', value: true }, 'predicate').funcName, 'predicate');
    assert.throws(() => createDialogueConditionHook({ kind: 'constant', value: true }, 'end'), /Invalid Lua identifier/);
    const invalid = { kind: 'credits', operator: '>=', amount: -1 } as const;
    assert.deepEqual(compileDialogueCondition(invalid), { lua: null, diagnostics: [{ code: 'INVALID_CONDITION_ARGUMENT', property: 'amount' }], capabilities: [], features: [] });
    assert.throws(() => Hooks.condition(invalid), /INVALID_DIALOGUE_CONDITION/);
  });

  it('enforces depth, breadth and total tree budgets, including cyclic in-memory data', () => {
    const leaf: DialogueCondition = { kind: 'constant', value: true };
    let chain = leaf;
    for (let i = 1; i < DIALOGUE_CONDITION_LIMITS.depth; i++) chain = { kind: 'not', operand: chain };
    assert.deepEqual(decodeDialogueCondition(chain).diagnostics, []);
    assert.equal(decodeDialogueCondition({ kind: 'not', operand: chain }).diagnostics[0].code, 'CONDITION_DEPTH_LIMIT');
    const cycle: { kind: 'not'; operand?: unknown } = { kind: 'not' }; cycle.operand = cycle;
    assert.equal(decodeDialogueCondition(cycle).diagnostics[0].code, 'CONDITION_DEPTH_LIMIT');
    const group: DialogueCondition = { kind: 'all', operands: Array(255).fill(leaf) };
    const boundary: DialogueCondition = { kind: 'any', operands: [...Array(15).fill(group), { kind: 'all', operands: Array(254).fill(leaf) }] };
    assert.deepEqual(decodeDialogueCondition(boundary).diagnostics, []); // Exactly 4096 nodes.
    assert.ok(decodeDialogueCondition({ kind: 'all', operands: [boundary, leaf] }).diagnostics.some(d => d.code === 'CONDITION_NODE_LIMIT'));
    assert.deepEqual(decodeDialogueCondition({ kind: 'all', operands: Array(256).fill(leaf) }).diagnostics, []);
  });

  it('requires complete condition results and refuses competing entry effects or invalid trees', () => {
    const valid = graph({ kind: 'constant', value: true });
    const invalids = [
      { ...valid.nodes[0], reactions: undefined },
      { ...valid.nodes[0], reactions: [{ code: 0, target: 'yes' }] },
      { ...valid.nodes[0], reactions: [...valid.nodes[0].reactions!, { code: 1, target: 'yes' }] },
    ];
    for (const node of invalids) assert.ok(validateDialogue({ ...valid, nodes: [node, ...valid.nodes.slice(1)] })
      .some(d => d.code === 'INCOMPLETE_CONDITION_RESULTS'));
    assert.ok(validateDialogue({ ...valid, nodes: [{ ...valid.nodes[0], action: { kind: 'dismiss' } }, ...valid.nodes.slice(1)] })
      .some(d => d.code === 'CONFLICTING_ENTRY_SEMANTICS'));
    const malformed = { ...valid, nodes: [{ ...valid.nodes[0], condition: { kind: 'not', operand: null } }, ...valid.nodes.slice(1)] };
    const decoded = decodeDialogueInput(malformed);
    assert.equal(decoded.ir, null); assert.ok(decoded.diagnostics.some(d => d.property === 'condition.operand.'));
    assert.equal(decodeDialogueInput({ ...valid, nodes: [{ ...valid.nodes[0], condition: null }, ...valid.nodes.slice(1)] }).ir, null);
    // Typed callers are also guarded at runtime; deliberately malformed data is
    // not an excuse to skip semantic validation at the direct compiler boundary.
    assert.ok(validateDialogue(malformed as unknown as DialogueIR).some(d => d.property === 'condition.operand.'));
    assert.ok(validateDialogue({ ...valid, nodes: [{ ...valid.nodes[0], condition: null }, ...valid.nodes.slice(1)] } as unknown as DialogueIR)
      .some(d => d.code === 'EXPECTED_OBJECT' && d.property === 'condition'));
    const missingTarget = { ...valid, nodes: [{ ...valid.nodes[0], reactions: [{ code: 0, target: 'missing' }, { code: -1, target: 'no' }] }, ...valid.nodes.slice(1)] };
    assert.ok(validateDialogue(missingTarget).some(d => d.code === 'UNKNOWN_TARGET'));
  });

  it('normalizes explicit fluent and visual predicates without inferring or discarding custom Lua', () => {
    const condition: DialogueCondition = { kind: 'all', operands: [{ kind: 'in-team', expected: false }, { kind: 'credits', operator: '>=', amount: 10 }] };
    const expected = { ...graph(condition), nodes: [...graph(condition).nodes].sort((a, b) => a.id < b.id ? -1 : 1) };
    const script = scriptFor(condition); script.registerHook(script.root!.hook!);
    assert.deepEqual(dialogueFromScript(script), { ir: expected, diagnostics: [] });
    const visual = visualFor(condition);
    assert.deepEqual(dialogueFromGenerator(visual, 'condition'), dialogueFromScript(script));
    assert.deepEqual(compileDialogue(dialogueFromGenerator(visual, 'condition').ir!), compileDialogue(expected));
    const definition = visual.hooks.values().next().value!;
    delete visual.nodes[0].condition;
    assert.deepEqual(dialogueFromGenerator(visual, 'condition').diagnostics, []); // Definition-only declaration.
    visual.nodes[0].condition = condition;
    delete definition.condition;
    assert.deepEqual(dialogueFromGenerator(visual, 'condition').diagnostics, []); // Attachment-only declaration.
    definition.condition = condition;
    for (const wrong of [{ kind: 'constant', value: true }, { kind: 'credits', operator: '>=', amount: -1 }] as const) {
      Object.assign(definition, { condition: wrong });
      assert.ok(dialogueFromGenerator(visual, 'condition').diagnostics.some(d => d.property === 'hook.condition'));
    }
    definition.condition = condition;
    visual.nodes[0].condition = { kind: 'credits', operator: '>=', amount: -1 };
    assert.ok(dialogueFromGenerator(visual, 'condition').diagnostics.some(d => d.property === 'hook.condition'));
    visual.nodes[0].condition = condition;
    Object.assign(definition, { action: { kind: 'dismiss' } });
    assert.ok(dialogueFromGenerator(visual, 'condition').diagnostics.some(d => d.property === 'hook'));
    const orphan = visualFor(condition); orphan.nodes[0].hook = null;
    assert.ok(dialogueFromGenerator(orphan, 'condition').diagnostics.some(d => d.property === 'condition'));
    for (const mutate of [
      (hook: ReturnType<typeof Hooks.condition>) => { hook.body.push('return true'); },
      (hook: ReturnType<typeof Hooks.condition>) => { hook.opaque = true; },
      (hook: ReturnType<typeof Hooks.condition>) => { hook.action = { kind: 'dismiss' }; },
      (hook: ReturnType<typeof Hooks.condition>) => { delete hook.condition; },
      (hook: ReturnType<typeof Hooks.condition>) => { hook.condition = { kind: 'credits', operator: '>=', amount: -1 }; },
    ]) {
      const bad = scriptFor(condition); mutate(bad.root!.hook!);
      assert.equal(dialogueFromScript(bad).ir, null);
    }
  });

  it('executes all predicate kinds and operators on installed LuaJ with ordered short-circuit and strict failure doubles', function () {
    this.timeout(30000);
    const constant = (value: boolean): DialogueCondition => ({ kind: 'constant', value });
    const credits: DialogueCondition = { kind: 'credits', operator: '>=', amount: 10 };
    const team: DialogueCondition = { kind: 'in-team', expected: true };
    const at: DialogueCondition = { kind: 'at-block', x: -1, y: 0, z: 3 };
    const cases: readonly { condition: DialogueCondition; expected: boolean }[] = [
      { condition: constant(true), expected: true }, { condition: constant(false), expected: false },
      { condition: credits, expected: true }, { condition: team, expected: true }, { condition: at, expected: true },
      { condition: { kind: 'in-team', expected: false }, expected: false },
      { condition: { kind: 'not', operand: constant(false) }, expected: true },
      { condition: { kind: 'all', operands: [constant(true), credits] }, expected: true },
      { condition: { kind: 'any', operands: [constant(false), team] }, expected: true },
      ...(['==', '~=', '<', '<=', '>', '>='] as const).map(operator => ({ condition: { kind: 'credits' as const, operator, amount: 10 },
        expected: ['==', '<=', '>='].includes(operator) })),
    ];
    const mixed: DialogueCondition = { kind: 'any', operands: [team, { kind: 'all', operands: [credits, at] }, credits] };
    assert.deepEqual(compileDialogueCondition(mixed).capabilities, ['native.crew.membership.read', 'native.npc.block-position.read', 'native.player.credits.read']);
    const expression = (condition: DialogueCondition) => compileDialogueCondition(condition).lua!;
    const source = `
      -- These are explicit runtime fault doubles, not native position/crew proof.
      local amount, member, npc, creature, affinity, position = 10, true, {}, {}, {}, true
      local player={getCredits=function() return amount end}
      local dialogObject={getEntity=function() return player end,isConverationPartnerInTeam=function() return member end,
        getConverationPartner=function() return npc end,isAtBlock=function(self,x,y,z) assert(x==-1 and y==0 and z==3); return position end}
      npc.getCreature=function() return creature end; creature.getAffinity=function() return affinity end
      local validType=true
      local luajava={bindClass=function(name) assert(name=="java.lang.Class"); return {
        forName=function(self,name) return name end,isInstance=function(class,obj) return validType end} end}
      local function failed(fn, expected) local ok,err=pcall(fn); assert(not ok and tostring(err):find(expected,1,true), tostring(err)) end
      ${cases.map(test => `assert(${expression(test.condition)} == ${test.expected})`).join('\n')}
      player=nil; failed(function() return ${expression(credits)} end,"CONDITION_PLAYER_UNAVAILABLE")
      assert(${expression({ kind: 'all', operands: [constant(false), credits] })}==false)
      assert(${expression({ kind: 'any', operands: [constant(true), credits] })}==true)
      player={getCredits=function() return amount end}
      for _,bad in ipairs({"10",true,0/0,math.huge,-1,1.5,9007199254740992}) do
        amount=bad; failed(function() return ${expression(credits)} end,"CONDITION_CREDITS_REQUIRED")
      end
      amount=9007199254740991; assert(${expression({ kind: 'credits', operator: '==', amount: Number.MAX_SAFE_INTEGER })})
      amount=10; member=1; failed(function() return ${expression(team)} end,"CONDITION_BOOLEAN_REQUIRED")
      member=false; assert(${expression(team)}==false)
      npc=nil; failed(function() return ${expression(at)} end,"CONDITION_NPC_UNAVAILABLE")
      npc={getCreature=function() return creature end}; validType=false
      failed(function() return ${expression(at)} end,"CONDITION_NPC_UNAVAILABLE"); validType=true
      creature=nil; failed(function() return ${expression(at)} end,"CONDITION_CREATURE_UNAVAILABLE")
      creature={getAffinity=function() return affinity end}; affinity=nil
      failed(function() return ${expression(at)} end,"CONDITION_AFFINITY_UNAVAILABLE")
      affinity={}; validType=false
      -- First class check must succeed; only the affinity has the wrong class.
      luajava.bindClass=function() return {forName=function(self,name) return name end,
        isInstance=function(class,obj) return class:find("AIPlayer",1,true)~=nil end} end
      failed(function() return ${expression(at)} end,"CONDITION_AFFINITY_UNAVAILABLE")
      luajava.bindClass=function() return {forName=function(self,name) return name end,isInstance=function() return true end} end
      position=1; failed(function() return ${expression(at)} end,"CONDITION_BOOLEAN_REQUIRED")
      position=false; assert(${expression(at)}==false)
      dialogObject.isConverationPartnerInTeam=function() error("INJECTED_READ_FAILURE") end
      failed(function() return ${expression(team)} end,"INJECTED_READ_FAILURE")
      print("LUAJ_TYPED_CONDITIONS_COMPLETE")
    `;
    const result = spawnSync('java', ['-cp', '/srv/StarMade/lib/luaj-jse-3.0.jar', 'lua', '-'], { input: source, encoding: 'utf8', timeout: 15000 });
    assert.equal(result.error, undefined); assert.equal(result.status, 0); assert.equal(result.stderr, '');
    assert.match(result.stdout, /LUAJ_TYPED_CONDITIONS_COMPLETE/);
  });

  it('checks native credit reads, rejects the native invalid-position true fallback, and detects removed guards and routing edges', function () {
    this.timeout(90000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-conditions-native-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    const installed = '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*';
    try {
      const compilation = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', installed, '-d', scratch,
        join(root, 'test/contracts/java/NativeHookFixture.java'), join(root, 'test/runtime/java/NativePlayerSaveFixture.java'),
        join(root, 'test/runtime/java/NativeEconomyFixture.java'), join(root, 'test/runtime/java/WorldResultRoutingFixture.java')], { encoding: 'utf8', timeout: 30000 });
      assert.equal(compilation.error, undefined); assert.equal(compilation.status, 0, compilation.stderr);
      const at = compileDialogueCondition({ kind: 'at-block', x: 1, y: 2, z: 3 }).lua!;
      const credit = compileDialogueCondition({ kind: 'credits', operator: '>=', amount: 2147483648 }).lua!;
      const position = compileDialogueCondition({ kind: 'at-block', x: 16, y: 16, z: 16 }).lua!;
      const wrongPosition = compileDialogueCondition({ kind: 'at-block', x: 17, y: 16, z: 16 }).lua!;
      const member = compileDialogueCondition({ kind: 'in-team', expected: true }).lua!;
      const path = join(scratch, 'condition.lua');
      const source = `
        local dialogObject=native
        native:getEntity():setCredits(2147483648)
        assert(${credit}); native:getEntity():setCredits(2147483647); assert(not ${credit})
        native:getEntity():setCredits(9007199254740992)
        local ok,err=pcall(function() return ${credit} end)
        assert(not ok and tostring(err):find("CONDITION_CREDITS_REQUIRED",1,true))
        -- Actual installed isAtBlock returns true without a conversation partner
        -- when -ea is absent. The new bridge must raise instead of accepting it.
        assert(native:isAtBlock(1,2,3)==true)
        ok,err=pcall(function() return ${at} end)
        assert(not ok and tostring(err):find("CONDITION_NPC_UNAVAILABLE",1,true))
        local classes=luajava.bindClass("java.lang.Class")
        local fixture=luajava.bindClass("NativePlayerSaveFixture")
        local aiClass=classes:forName("org.schema.game.common.data.player.dialog.AICreatureDialogAI")
        fixture:field(aiClass,native,"converationPartner",native:getEntity())
        ok,err=pcall(function() return ${at} end)
        assert(not ok and tostring(err):find("CONDITION_NPC_UNAVAILABLE",1,true))
        local partner=fixture:allocate(classes:forName("org.schema.game.common.data.creature.AICharacterPlayer"))
        fixture:field(aiClass,native,"converationPartner",partner)
        ok,err=pcall(function() return ${at} end)
        assert(not ok and tostring(err):find("CONDITION_CREATURE_UNAVAILABLE",1,true))
        local creature=fixture:allocate(classes:forName("org.schema.game.common.data.creature.AICharacter"))
        fixture:field(classes:forName("org.schema.game.common.data.creature.AIPlayer"),partner,"creature",creature)
        ok,err=pcall(function() return ${at} end)
        assert(not ok and tostring(err):find("CONDITION_AFFINITY_UNAVAILABLE",1,true))
        -- AICharacter is a transformable, but not a SegmentController. Native
        -- FloatingRock would be a valid segment controller, not a wrong type.
        fixture:field(classes:forName("org.schema.game.common.data.creature.AICreature"),creature,"affinity",creature)
        ok,err=pcall(function() return ${at} end)
        assert(not ok and tostring(err):find("CONDITION_AFFINITY_UNAVAILABLE",1,true))
        -- The installed transform/query implementations are real. Startup,
        -- physics and recruitment are not exercised by these synthetic objects.
        local ship=fixture:allocate(classes:forName("org.schema.game.common.controller.Ship"))
        creature:initialize()
        creature:getWorldTransform():setIdentity()
        ship:setRemoteTransformable(creature:getRemoteTransformable())
        fixture:field(classes:forName("org.schema.game.common.data.creature.AICreature"),creature,"affinity",ship)
        assert(native:isAtBlock(16,16,16)==true)
        assert(${position}==true and ${wrongPosition}==false)
        creature:setUniqueIdentifier("ENTITY_CREATURE_CONDITION_FIXTURE")
        assert(${member}==false)
        local crew=native:getEntity():getPlayerAiManager():getCrew()
        local container=luajava.newInstance("org.schema.game.common.controller.ai.UnloadedAiContainer",creature:getUniqueIdentifier(),native:getEntity():getState(),0)
        crew:add(container)
        assert(${member}==true)
        local previous=dialogObject; dialogObject=nativeOther
        fixture:field(aiClass,nativeOther,"converationPartner",partner)
        assert(${member}==false)
        dialogObject=previous; container.uid="ENTITY_CREATURE_OTHER"
        assert(${member}==false)
        return "ECONOMY_ASSERTIONS_COMPLETE"
      `;
      for (const broken of [false, true]) {
        writeFileSync(path, broken ? source.replace(at, '(dialogObject:isAtBlock(1,2,3))') : source);
        const result = spawnSync('java', ['-cp', scratch + ':' + installed, 'NativeEconomyFixture', path], { cwd: scratch, encoding: 'utf8', timeout: 30000 });
        assert.equal(result.error, undefined); assert.equal(result.status, broken ? 1 : 0, result.stderr);
        if (broken) assert.match(result.stderr, /assertion failed/);
        else assert.match(result.stdout, /NATIVE_ECONOMY_FIXTURE_COMPLETE/);
      }
      const original = compileDialogue(graph({ kind: 'credits', operator: '>=', amount: 1 })).lua!;
      // Only the player-read boundary is STUBBED. The predicate, boolean/integer
      // bridge, native factory and native entry-hook transitions stay unchanged.
      const routing = original.replace('local player = dialogObject:getEntity();',
        'probe_calls=probe_calls+1; local player={getCredits=function() if probe_result==0 then return 1 else return 0 end end};');
      assert.notEqual(routing, original);
      const mutant = routing.replace(/^.*:addReaction\(hook_instance_1, -1,.*\n/m, '');
      assert.notEqual(mutant, routing);
      for (const broken of [false, true]) {
        writeFileSync(path, broken ? mutant : routing);
        const result = spawnSync('java', ['-cp', scratch + ':' + installed, 'WorldResultRoutingFixture', path, 'unhireConverationPartner'],
          { cwd: scratch, encoding: 'utf8', timeout: 15000 });
        assert.equal(result.error, undefined); assert.equal(result.status, broken ? 1 : 0, result.stderr);
        if (broken) assert.match(result.stderr, /FSMException:[\s\S]*DIALOG_HOOK[\s\S]*not found/);
        else assert.match(result.stdout, /WORLD_RESULT_ROUTING_FIXTURE_COMPLETE/);
      }
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });

  it('keeps the public condition registry documentation synchronized without claiming native observation coverage', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const actual = readFileSync(join(root, 'docs/API.md'), 'utf8').split('<!-- DIALOGUE_CONDITION_REGISTRY_START -->\n')[1]
      .split('\n<!-- DIALOGUE_CONDITION_REGISTRY_END -->')[0];
    const rows = Object.values(DIALOGUE_CONDITIONS).map(contract => `| ${contract.kind} | ${contract.nativeMethod ?? '—'} | ${contract.capability ?? '—'} |`);
    assert.equal(actual, ['| Kind | Native read | Required capability |', '| --- | --- | --- |', ...rows].join('\n'));
  });

  it('strictly checks public predicate declarations and rejects integer/action/Lua substitutions', function () {
    this.timeout(30000);
    const scratch = mkdtempSync(join(tmpdir(), 'npcc-condition-types-'));
    const root = fileURLToPath(new URL('..', import.meta.url));
    try {
      const path = join(scratch, 'condition.mts');
      writeFileSync(path, `import { Hooks, DIALOGUE_CONDITIONS, compileDialogueCondition, type DialogueCondition,
        type DialogueComparison } from ${JSON.stringify(join(root, 'src/index.js'))};
        const condition: DialogueCondition = {kind:'all',operands:[{kind:'credits',operator:'>=',amount:100},{kind:'not',operand:{kind:'in-team',expected:false}}]};
        Hooks.condition(condition); compileDialogueCondition(condition);
        const booleanType: 'boolean' = DIALOGUE_CONDITIONS.credits.resultType;
        // @ts-expect-error integer action results are not boolean predicates
        const action: DialogueCondition = {kind:'hire'};
        // @ts-expect-error no executable Lua escapes in predicate trees
        const lua: DialogueCondition = {kind:'raw-lua',source:'return true'};
        // @ts-expect-error numeric truthiness is forbidden
        const numeric: DialogueCondition = {kind:'constant',value:1};
        // @ts-expect-error comparisons are a closed vocabulary
        const injected: DialogueComparison = 'or true';
        // @ts-expect-error runtime expressions are not literal numeric reads
        const expression: DialogueCondition = {kind:'credits',operator:'>=',amount:'os.exit()'};
        // @ts-expect-error registry contracts are immutable
        DIALOGUE_CONDITIONS.credits.signature.amount = 'any';
        // @ts-expect-error predicate results cannot become integer effects
        DIALOGUE_CONDITIONS.credits.resultType = 'integer';
      `);
      const result = spawnSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict', '--skipLibCheck', 'false',
        '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', path], { env: { ...process.env, NODE_V8_COVERAGE: '' }, encoding: 'utf8', timeout: 15000 });
      assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stdout + result.stderr);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  });
});
