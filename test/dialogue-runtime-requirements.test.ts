/** Independent admission expectations: metadata is never host qualification or a simulator. */
import assert from 'node:assert/strict';
import { DIALOGUE_ACTIONS, type DialogueAction } from '../src/core/DialogueActions.js';
import { dialogueRuntimeRequirements, DIALOGUE_RUNTIME_SERVICES, type DialogueRuntimeRequirements } from '../src/core/DialogueRuntimeRequirements.js';
import { dialogueRequiredCapabilities } from '../src/core/DialogueRegistry.js';
import type { DialogueIR, DialogueIRNode } from '../src/core/DialogueIR.js';
import type { DialoguePersistence } from '../src/db/DialoguePersistence.js';
import type { DialogueCustomEffect } from '../src/core/DialogueCustomEffects.js';
import { projectDialogueIR } from '../src/project/NpcProject.js';
import { campaignProjectFixture } from './campaign-fixtures.js';

const persistence: DialoguePersistence = { profile: 'hsqldb-world/v1', scope: { projectId: 'admission', moduleId: 'main' },
  features: ['memory', 'reputation', 'stock', 'cooldowns', 'world-state', 'quests', 'quest-effects', 'stock-purchases', 'daily-reward', 'paid-activation'],
  tables: [{ name: 'VISITS', columns: 'PLAYER VARCHAR(255) PRIMARY KEY, COUNT DOUBLE, TEXT VARCHAR(255), DONE BOOLEAN' }] };
const text = (id: string): DialogueIRNode => ({ id, kind: 'text', text: 'Ready', duration: 0, choices: [] });
function program(action?: DialogueAction): DialogueIR {
  if (action?.kind === 'campaign-transition') return projectDialogueIR(campaignProjectFixture(), 'dialogue-recruiter').ir!;
  const node = { ...text('root'), ...(action ? { action,
    reactions: DIALOGUE_ACTIONS[action.kind].results.map(code => ({ code, target: code === 2 && action.kind === 'paid-block-activation' ? 'confirm' : 'done' })) } : {}) };
  return { version: 1, name: 'Admission', root: 'root', nodes: action ? [node, text('done'),
    ...(action.kind === 'paid-block-activation' ? [{ ...text('confirm'), choices: [{ label: 'Continue', target: 'root' }] }] : [])] : [node],
    ...(action && DIALOGUE_ACTIONS[action.kind].capability.startsWith('persistence.') ? { persistence } : {}) };
}
function manifest(ir: DialogueIR): DialogueRuntimeRequirements {
  const result = dialogueRuntimeRequirements(ir);
  assert.deepEqual(result.diagnostics, []);
  assert.ok(result.requirements);
  return result.requirements;
}
const services = (value: DialogueRuntimeRequirements) => value.services.map(service => service.id);

const actions: readonly DialogueAction[] = [
  { kind: 'campaign-transition', questId: 'delivery-quest', transitionId: 'accept' },
  { kind: 'gravity', active: true }, { kind: 'hire' }, { kind: 'dismiss' },
  { kind: 'activate-block', x: 0, y: 0, z: 0, active: true }, { kind: 'toggle-block', x: 0, y: 0, z: 0 },
  { kind: 'move-to', x: 0, y: 0, z: 0 }, { kind: 'destroy-prefix', uidPrefix: 'target' },
  { kind: 'adjust-credits', amount: 1 }, { kind: 'spawn-crew', cost: 1 },
  { kind: 'grant-equipment', equipment: 'rocket', cost: 1 },
  { kind: 'grant-meta-item', metaType: 'HELMET', subType: -1, cost: 1 },
  { kind: 'grant-blocks', typeId: 424, count: 1 }, { kind: 'withdraw-blocks', typeId: 424, count: 1 },
  { kind: 'set-conversation-state', state: 'visited' }, { kind: 'hud-message', text: 'Hello', messageType: 'info' },
  { kind: 'memory-set', key: 'key', value: 0 }, { kind: 'memory-increment', key: 'key', amount: 1 },
  { kind: 'flag-set', flagName: 'flag', value: true }, { kind: 'reputation-set', npcId: 'guild', value: 1 },
  { kind: 'reputation-add', npcId: 'guild', amount: 1 }, { kind: 'reputation-reset', npcId: 'guild' },
  { kind: 'cooldown-set', actionId: 'timer', durationMs: 1001 }, { kind: 'cooldown-clear', actionId: 'timer' },
  { kind: 'stock-initialize', shopId: 'shop', typeId: 424, count: 1 }, { kind: 'stock-add', shopId: 'shop', typeId: 424, count: 1 },
  { kind: 'stock-set', shopId: 'shop', typeId: 424, count: 1 }, { kind: 'world-set', key: 'key', value: '' },
  { kind: 'table-set', table: 'VISITS', column: 'DONE', value: false }, { kind: 'table-increment', table: 'VISITS', column: 'COUNT', amount: 1 },
  { kind: 'quest-offer-status', questId: 'delivery' }, { kind: 'quest-start', questId: 'delivery', step: 1 },
  { kind: 'quest-set-step', questId: 'delivery', step: 2 }, { kind: 'quest-fail', questId: 'delivery' },
  { kind: 'quest-handover', questId: 'delivery', operationId: 'cargo', typeId: 424, count: 1, nextStep: 2 },
  { kind: 'quest-complete', questId: 'delivery', credits: 1, typeId: 424, count: 1 },
  { kind: 'quest-reward', questId: 'delivery', operationId: 'reward', credits: 1, typeId: 424, count: 1,
    reputationNpcId: 'guild', reputationDelta: 1, flagName: 'done', flagValue: true },
  { kind: 'stock-purchase', shopId: 'shop', typeId: 424, count: 1, price: 1, cooldownId: '', cooldownMs: 0 },
  { kind: 'daily-reward', actionId: 'bonus', credits: 0, durationMs: 1000 },
  { kind: 'paid-block-activation', price: 0, x: 0, y: 0, z: 0, active: true },
];

describe('Runtime admission requirements', () => {
  it('covers every builtin kind without accessing a host and preserves the declared inventory separately', () => {
    assert.deepEqual(actions.map(action => action.kind).sort(), Object.keys(DIALOGUE_ACTIONS).sort());
    for (const action of actions) {
      const ir = program(action), requirements = manifest(ir);
      assert.equal(requirements.status, 'declared-not-qualified');
      assert.ok(requirements.capabilities.includes(DIALOGUE_ACTIONS[action.kind].capability), action.kind);
      assert.deepEqual(dialogueRequiredCapabilities(ir).capabilities, requirements.declaredCapabilities);
      assert.deepEqual(requirements, manifest(ir));
      assert.deepEqual(JSON.parse(JSON.stringify(requirements)), requirements);
    }
  });

  it('requires initialization services even in a navigation-only SQL project, without phantom clock or save ports', () => {
    assert.deepEqual(services(manifest(program())), ['native-dialogue']);
    const value = manifest({ ...program(), persistence: { ...persistence, features: [] } });
    assert.deepEqual(value.capabilities, []);
    assert.deepEqual(services(value), ['native-dialogue', 'player-identity', 'project-schema', 'world-hsqldb']);
    const initializedJournal = manifest({ ...program(), persistence: { ...persistence, features: ['daily-reward'] } });
    assert.ok(services(initializedJournal).includes('effect-journal'));
    assert.ok(!services(initializedJournal).includes('wall-clock'));
    assert.ok(!services(initializedJournal).includes('native-player-save'));
  });

  it('includes SQL readback ports for arithmetic and scalar writes, but not invented reads on simple setters', () => {
    const extra: Record<string, string> = { 'memory-increment': 'persistence.memory-number.read',
      'reputation-add': 'persistence.reputation.read', 'stock-initialize': 'persistence.stock.read',
      'stock-add': 'persistence.stock.read', 'table-increment': 'persistence.table-number.read', 'table-set': 'persistence.custom-table.read' };
    for (const action of actions.filter(action => Object.hasOwn(extra, action.kind))) {
      const value = manifest(program(action));
      assert.ok(value.capabilities.includes(extra[action.kind]), action.kind);
      assert.ok(!value.declaredCapabilities.includes(extra[action.kind]), action.kind);
    }
    for (const kind of ['memory-set', 'reputation-set', 'reputation-reset', 'stock-set', 'world-set', 'cooldown-clear']) {
      const value = manifest(program(actions.find(action => action.kind === kind)!));
      assert.deepEqual(value.capabilities, value.declaredCapabilities);
      assert.ok(!services(value).includes('wall-clock'));
    }
    for (const [column, value] of [['TEXT', ''], ['DONE', false], ['COUNT', null]] as const) {
      const scalar = manifest(program({ kind: 'table-set', table: 'VISITS', column, value }));
      assert.ok(scalar.capabilities.includes('persistence.custom-table.read'));
      assert.ok(!scalar.capabilities.includes('persistence.table-number.read'));
    }
  });

  it('keeps free and journaled inventory operations distinct and never infers checkpoints on standalone writes', () => {
    const withdrawal = manifest(program({ kind: 'withdraw-blocks', typeId: 424, count: 1 }));
    assert.deepEqual(withdrawal.capabilities, ['native.inventory.quantity.read', 'native.inventory.withdraw']);
    assert.deepEqual(services(withdrawal), ['native-dialogue']);
    const handover = manifest(program({ kind: 'quest-handover', questId: 'delivery', operationId: 'cargo', typeId: 424, count: 1, nextStep: 2 }));
    for (const id of ['effect-journal', 'invocation-identity', 'native-player-save', 'element-catalog'] as const) assert.ok(services(handover).includes(id));
    assert.ok(!services(handover).includes('native-structure-save'));
    assert.match(DIALOGUE_RUNTIME_SERVICES['native-player-save'].policy, /optional-inventory-owner/);
    assert.match(DIALOGUE_RUNTIME_SERVICES['invocation-identity'].policy, /fresh-lock-owner.*fresh-quest-instance/);
  });

  it('closes reused composite helper contracts without adding their unrelated standalone hook wrappers', () => {
    for (const [kind, dependency] of [['stock-purchase', 'persistence.stock-add'], ['quest-offer-status', 'persistence.quest-status.read'],
      ['quest-handover', 'persistence.quest-step.read']] as const) {
      const value = manifest(program(actions.find(action => action.kind === kind)!));
      assert.ok(value.capabilities.includes(dependency), kind);
      assert.ok(!value.declaredCapabilities.includes(dependency), kind);
    }
    const purchase = manifest(program(actions.find(action => action.kind === 'stock-purchase')!));
    assert.ok(!purchase.capabilities.includes('persistence.stock.read')); // Raw compensation helper, not the standalone readback hook.
    const completion = manifest(program({ kind: 'quest-complete', questId: 'delivery', credits: 0, typeId: 0, count: 0 }));
    assert.ok(!completion.capabilities.includes('persistence.quest.state')); // Internal finalization UPDATE, not _questChange.
  });

  it('qualifies catalogue families separately; a paid activation also requires observing its unchanged target', () => {
    const block = manifest(program({ kind: 'grant-blocks', typeId: 424, count: 1 }));
    assert.ok(services(block).includes('element-catalog'));
    const equipment = manifest(program(actions.find(action => action.kind === 'grant-equipment')!));
    assert.ok(services(equipment).includes('equipment-catalog'));
    assert.ok(!services(equipment).includes('element-catalog'));
    const meta = manifest(program(actions.find(action => action.kind === 'grant-meta-item')!));
    assert.ok(services(meta).includes('meta-item-catalog'));
    assert.match(DIALOGUE_RUNTIME_SERVICES['meta-item-catalog'].policy, /enum-binding.*subType/);
    const paid = manifest(program(actions.find(action => action.kind === 'paid-block-activation')!));
    for (const id of ['native-block-observation', 'element-catalog', 'native-player-save', 'native-structure-save'] as const) assert.ok(services(paid).includes(id));
    assert.ok(paid.capabilities.includes('native.world.activation'));
    assert.match(DIALOGUE_RUNTIME_SERVICES['native-block-observation'].policy, /isActive.*not-confirmation/);
  });

  it('closes only real optional reward, price and cooldown dependencies, including zero-credit native writes', () => {
    const empty = { kind: 'quest-reward', questId: 'delivery', operationId: 'reward', credits: 0, typeId: 0, count: 0,
      reputationNpcId: '', reputationDelta: 0, flagName: '', flagValue: false } as const;
    const value = manifest(program(empty));
    assert.ok(value.capabilities.includes('native.player.credits.read'));
    assert.ok(!value.capabilities.includes('native.player.credits.adjust'));
    assert.ok(!services(value).includes('native-player-save'));
    const rewarded = manifest(program({ ...empty, credits: 1, typeId: 424, count: 1, reputationNpcId: 'guild', reputationDelta: -1, flagName: 'done' }));
    for (const cap of ['native.player.credits.adjust', 'native.inventory.grant-blocks', 'persistence.reputation-add', 'persistence.reputation.read', 'persistence.flag-set']) assert.ok(rewarded.capabilities.includes(cap));
    assert.ok(services(rewarded).includes('native-player-save'));
    const complete = manifest(program({ kind: 'quest-complete', questId: 'delivery', credits: 0, typeId: 0, count: 0 }));
    assert.ok(services(complete).includes('wall-clock'));
    assert.ok(!services(complete).includes('native-player-save'));
    const purchase = { kind: 'stock-purchase', shopId: 'shop', typeId: 424, count: 1, price: 0, cooldownId: '', cooldownMs: 0 } as const;
    const free = manifest(program(purchase));
    assert.ok(!free.capabilities.includes('native.player.credits.adjust'));
    assert.ok(!services(free).includes('wall-clock'));
    const timed = manifest(program({ ...purchase, price: 1, cooldownId: 'daily', cooldownMs: 1001 }));
    for (const cap of ['native.player.credits.adjust', 'persistence.cooldown-active.read', 'persistence.cooldown-set', 'native.wall-clock.read']) assert.ok(timed.capabilities.includes(cap));
    const daily = manifest(program({ kind: 'daily-reward', actionId: 'bonus', credits: 0, durationMs: 1000 }));
    assert.ok(daily.capabilities.includes('native.player.credits.adjust'));
    assert.ok(services(daily).includes('native-player-save'));
  });

  it('inherits clock/provider requirements through nested predicates, displays and scoped runtime destinations', () => {
    const ir: DialogueIR = { ...program(), persistence, nodes: [{ ...text('root'), condition: { kind: 'all', operands: [
      { kind: 'not', operand: { kind: 'persistent', read: { kind: 'cooldown-active', actionId: 'timer' }, operator: '==', value: true } },
      { kind: 'inventory', typeId: 424, count: 1 }] }, reactions: [{ code: 0, target: 'done' }, { code: -1, target: 'done' }] }, text('done')] };
    const predicate = manifest(ir);
    assert.ok(services(predicate).includes('wall-clock'));
    assert.ok(predicate.capabilities.includes('native.inventory.quantity.read'));
    const display = manifest({ ...program(), persistence, nodes: [{ ...text('root'), text: 'Reading value...',
      display: { read: { kind: 'cooldown-remaining', actionId: 'timer' }, transform: 'ceil-seconds', target: 'message', text: '%s', duration: 0 },
      reactions: [{ code: 0, target: 'message' }] }, { ...text('message'), text: '%s' }] });
    assert.ok(services(display).includes('wall-clock'));
    const runtime = manifest({ ...program(), persistence, nodes: [{ ...text('root'),
      runtimeRead: { table: 'VISITS', column: 'DONE', variable: 'observed', defaultValue: false },
      reactions: [{ code: 0, target: 'done' }] }, text('done')] });
    assert.deepEqual(runtime.declaredCapabilities, ['persistence.custom-table.read']);
    assert.ok(!services(runtime).includes('wall-clock'));
  });

  it('preserves explicit custom boundaries without interpreting source or promoting declared builtin names', () => {
    const effect: DialogueCustomEffect = { name: 'customHook', body: ['error("never evaluate authored Lua")'], parameters: [],
      contract: { capabilities: ['persistence.unknown.read', 'native.wall-clock.read'], effects: [{ resource: 'custom', scope: 'world', access: 'write' }],
        results: [{ code: 0, meaning: 'returned', classification: 'success' }], completion: 'return-only', retry: 'never' } };
    const ir = { ...program(), nodes: [{ ...text('root'), customEffect: effect, reactions: [{ code: 0, target: 'done' }] }, text('done')] };
    const value = manifest(ir);
    assert.deepEqual(services(value), ['custom-bindings', 'native-dialogue']);
    assert.equal(value.customBoundaries[0].simulation, 'requires-explicit-stub');
    assert.deepEqual(value.customBoundaries[0].contract, effect.contract);
    assert.notEqual(value.customBoundaries[0].contract, effect.contract);
    assert.deepEqual(value.capabilities, value.declaredCapabilities);
  });

  it('snapshots immutable JSON data, orders nodes independently of declarations and rejects invalid programs atomically', () => {
    const ir = structuredClone({ ...program(actions.find(action => action.kind === 'stock-add')!), persistence });
    const value = manifest(ir), snapshot = JSON.stringify(value);
    assert.deepEqual(value, manifest({ ...ir, nodes: [...ir.nodes].reverse() }));
    assert.ok(Object.isFrozen(value)); assert.ok(Object.isFrozen(value.nodes[0].capabilities));
    assert.ok(Object.isFrozen(value.persistence!.tables[0])); assert.ok(Object.isFrozen(value.services[0].dependencies));
    Reflect.set(ir.persistence!.scope, 'moduleId', 'other');
    Reflect.set(ir.persistence!.tables[0], 'columns', 'invalid');
    assert.equal(JSON.stringify(value), snapshot);
    const invalid = dialogueRuntimeRequirements({ ...program(), root: 'missing' });
    assert.equal(invalid.requirements, null); assert.ok(invalid.diagnostics.some(d => d.code === 'UNKNOWN_ROOT'));
    const incomplete = program({ kind: 'gravity', active: true });
    const refused = dialogueRuntimeRequirements({ ...incomplete, nodes: incomplete.nodes.map(node => node.action ? { ...node, reactions: [] } : node) });
    assert.equal(refused.requirements, null); assert.ok(refused.diagnostics.some(d => d.code === 'INCOMPLETE_ACTION_RESULTS'));
  });
});
