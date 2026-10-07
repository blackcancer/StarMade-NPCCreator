import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { emitBoundedWaitRuntime } from '../src/emitter/BoundedWait.js';
import { decodeDialogueWait, DIALOGUE_WAIT_CONTRACT, DIALOGUE_WAIT_LIMITS, startDialogueWait,
  pollDialogueWait, completeDialogueWait, type DialogueWait, type DialogueWaitPorts } from '../src/core/DialogueWaits.js';

const wait: DialogueWait = { condition: { kind: 'constant', value: false }, intervalMs: 100, timeoutMs: 500,
  profile: 'native-conversation/v1', cancellation: 'owner-or-explicit' };
const initial = () => startDialogueWait(wait, 'generation-a', 0);
const fail = () => { throw new Error('independent port failure'); };
const ports = (overrides: Partial<DialogueWaitPorts> = {}): DialogueWaitPorts => ({ owner: () => true, clock: () => 0, observe: () => false, ...overrides });

describe('Bounded wait protocol (not a scheduler or native lifecycle receipt)', () => {
  it('loads the owned native helper with strict LuaJ error and missing-invocation oracles', () => {
    const emitted = emitBoundedWaitRuntime();
    assert.equal(emitted, emitBoundedWaitRuntime());
    const result = spawnSync('java', ['-cp', '/srv/StarMade/StarMade.jar:/srv/StarMade/lib/*', 'lua', '-'], {
      encoding: 'utf8', timeout: 15000, input: emitted + `
assert(_npcWaitStart(nil,'invalid-owner',function() return true end,100,500)==2)
-- Unknown callbacks cannot request the native state-writing follow-up.
assert(_npcWaitPoll(nil,'missing')==false)
assert(_npcWaitComplete(nil,'missing')==0)
assert(_npcWaitCancel(nil)==false)
local missing=_npcWaitInspect(nil)
assert(missing.pending==0 and missing.active==nil and #missing.receiptOrder==0 and next(missing.receipts)==nil)
print('WAIT_RUNTIME_MISSING_INVOCATION_COMPLETE')
`,
    });
    assert.equal(result.error, undefined); assert.equal(result.status, 0);
    // Installed lua.main may return zero after a LuaError; status alone is not a receipt.
    assert.equal(result.stderr, ''); assert.match(result.stdout, /WAIT_RUNTIME_MISSING_INVOCATION_COMPLETE/);
  });
  it('decodes a closed declaration with explicit capabilities and timing budgets', () => {
    assert.deepEqual(decodeDialogueWait(wait), { wait, diagnostics: [] });
    for (const input of [undefined, null, 1, 'wait', [], () => true]) assert.deepEqual(decodeDialogueWait(input), {
      wait: null, diagnostics: [{ code: 'EXPECTED_OBJECT', property: '' }],
    });
    for (const field of ['intervalMs', 'timeoutMs']) {
      for (const value of ['100', undefined, null, true]) assert.deepEqual(decodeDialogueWait({ ...wait, [field]: value }).diagnostics,
        [{ code: 'EXPECTED_NUMBER', property: field }]);
      for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, 2147483648]) {
        assert.deepEqual(decodeDialogueWait({ ...wait, [field]: value }).diagnostics, [{ code: 'INVALID_WAIT_TIMING', property: field }]);
      }
      assert.ok(decodeDialogueWait({ ...wait, [field]: 1 }).wait);
      assert.ok(decodeDialogueWait({ ...wait, [field]: DIALOGUE_WAIT_LIMITS.milliseconds }).wait);
    }
    assert.deepEqual(decodeDialogueWait({ ...wait, unknown: true }).diagnostics, [{ code: 'UNSUPPORTED_PROPERTY', property: 'unknown' }]);
    assert.deepEqual(decodeDialogueWait({ ...wait, profile: 'durable-world/v1' }).diagnostics, [{ code: 'UNSUPPORTED_WAIT_PROFILE', property: 'profile' }]);
    assert.deepEqual(decodeDialogueWait({ ...wait, cancellation: 'automatic-on-goodbye' }).diagnostics, [{ code: 'UNSUPPORTED_WAIT_CANCELLATION', property: 'cancellation' }]);
    assert.deepEqual(decodeDialogueWait({ ...wait, condition: null }).diagnostics, [{ code: 'EXPECTED_OBJECT', property: 'condition' }]);
    assert.deepEqual(decodeDialogueWait({ ...wait, condition: { kind: 'constant', value: 0 } }).diagnostics,
      [{ code: 'EXPECTED_BOOLEAN', property: 'condition.value' }]);
    for (const object of [DIALOGUE_WAIT_CONTRACT, DIALOGUE_WAIT_LIMITS, DIALOGUE_WAIT_CONTRACT.results, DIALOGUE_WAIT_CONTRACT.meanings]) assert.ok(Object.isFrozen(object));
    assert.deepEqual(DIALOGUE_WAIT_CONTRACT.results, [0, 1, 2, 3]);
    assert.equal(DIALOGUE_WAIT_CONTRACT.conditionResult, 'boolean');
    assert.equal(DIALOGUE_WAIT_CONTRACT.entryResult, 'integer');
    assert.equal(DIALOGUE_WAIT_CONTRACT.nativeCloseNotification, 'does-not-detach-or-cancel');
    assert.equal(DIALOGUE_WAIT_CONTRACT.persistence, 'memory-only');
  });

  it('rejects invalid initial timing and generation rather than coercing data', () => {
    assert.throws(() => startDialogueWait({ ...wait, intervalMs: 0 }, 'a', 0), /INVALID_WAIT_DECLARATION/);
    for (const generation of ['', 'a'.repeat(129), 7]) assert.throws(() => startDialogueWait(wait, generation as string, 0), /INVALID_WAIT_GENERATION/);
    for (const now of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '0']) assert.throws(() => startDialogueWait(wait, 'a', now as number), /INVALID_WAIT_CLOCK/);
    assert.equal(startDialogueWait(wait, 'a', Number.MAX_SAFE_INTEGER).startedAt, Number.MAX_SAFE_INTEGER);
  });

  it('observes at most once per interval, never catches up, and isolates actors', () => {
    const original = initial(); let observed = 0;
    let alice = pollDialogueWait(original, ports({ observe: () => { observed++; return false; } }));
    assert.equal(alice.event, 'observed-false'); assert.equal(alice.state.nextDueElapsed, 100);
    assert.equal(alice.state.observations, 1); assert.equal(original.observations, 0);
    for (const now of [0, 99]) {
      alice = pollDialogueWait(alice.state, ports({ clock: () => now, observe: fail }));
      assert.equal(alice.event, 'throttled'); assert.equal(alice.state.terminal, null);
    }
    alice = pollDialogueWait(alice.state, ports({ clock: () => 100, observe: () => { observed++; return false; } }));
    assert.equal(alice.state.nextDueElapsed, 200);
    alice = pollDialogueWait(alice.state, ports({ clock: () => 450, observe: () => { observed++; return false; } }));
    assert.equal(alice.state.nextDueElapsed, 500); assert.equal(observed, 3);
    const bob = startDialogueWait(wait, 'generation-b', 0);
    const success = pollDialogueWait(bob, ports({ observe: () => true }));
    assert.deepEqual(success.state.terminal, { code: 0, reason: 'condition-true', routable: true });
    assert.equal(alice.state.terminal, null); assert.equal(bob.observations, 0);
  });

  it('gives ownership and cancellation priority over timing and observations', () => {
    for (const cancelled of [false, true]) {
      const lost = pollDialogueWait(initial(), ports({ owner: () => false, clock: fail, observe: fail }), cancelled);
      assert.deepEqual(lost.state.terminal, { code: 3, reason: 'owner-lost', routable: false });
    }
    for (const owner of [fail, () => 0 as unknown as boolean]) assert.deepEqual(pollDialogueWait(initial(), ports({ owner, clock: fail, observe: fail }), true).state.terminal,
      { code: 2, reason: 'owner-error', routable: false });
    assert.deepEqual(pollDialogueWait(initial(), ports({ clock: fail, observe: fail }), true).state.terminal,
      { code: 3, reason: 'explicit-cancel', routable: true });
    const throttled = pollDialogueWait(initial(), ports()).state;
    assert.equal(pollDialogueWait(throttled, ports({ owner: () => false, clock: fail })).state.terminal!.code, 3);
  });

  it('protects every port, rejects non-booleans, and makes deadline equality win', () => {
    const run = (overrides: Partial<DialogueWaitPorts>) => pollDialogueWait(initial(), ports(overrides)).state;
    assert.deepEqual(run({ clock: fail }).terminal, { code: 2, reason: 'clock-error', routable: true });
    for (const now of [-1, NaN, Infinity, 0.5, '0']) assert.deepEqual(run({ clock: () => now as number }).terminal, { code: 2, reason: 'invalid-clock', routable: true });
    const started = startDialogueWait(wait, 'later', 10);
    assert.equal(pollDialogueWait(started, ports({ clock: () => 9 })).state.terminal!.reason, 'invalid-clock');
    assert.deepEqual(run({ observe: fail }).terminal, { code: 2, reason: 'observation-error', routable: true });
    for (const value of [0, 1, 'true', null, undefined, {}]) {
      const rejected = run({ observe: () => value });
      assert.deepEqual(rejected.terminal, { code: 2, reason: 'nonboolean-observation', routable: true });
      assert.equal(rejected.observations, 1);
    }
    for (const now of [500, 900]) {
      const timedOut = run({ clock: () => now, observe: fail });
      assert.deepEqual(timedOut.terminal, { code: 1, reason: 'deadline', routable: true });
      assert.equal(timedOut.observations, 0);
    }
    // Relative elapsed time cannot overflow when the clock itself remains safe.
    const nearLimit = startDialogueWait(wait, 'large-clock', Number.MAX_SAFE_INTEGER - 500);
    assert.equal(pollDialogueWait(nearLimit, ports({ clock: () => Number.MAX_SAFE_INTEGER, observe: fail })).state.terminal!.code, 1);
  });

  it('never repeats observation or loses a terminal receipt when navigation fails', () => {
    assert.throws(() => completeDialogueWait(initial(), fail), /WAIT_NOT_TERMINAL/);
    const success = pollDialogueWait(initial(), ports({ observe: () => true })).state;
    const repeat = pollDialogueWait(success, ports({ owner: fail, clock: fail, observe: fail }), true);
    assert.equal(repeat.state, success); assert.equal(repeat.event, 'terminal');
    const receipt = completeDialogueWait(success, () => true);
    assert.deepEqual(receipt, { generation: 'generation-a', outcome: { code: 0, reason: 'condition-true', routable: true }, observations: 1, navigation: 'confirmed' });
    for (const route of [() => false, fail, () => 1 as unknown as boolean]) {
      assert.equal(completeDialogueWait(success, route).navigation, 'failed');
      assert.equal(completeDialogueWait(success, route).outcome.code, 0);
    }
    const lost = pollDialogueWait(initial(), ports({ owner: () => false })).state;
    assert.equal(completeDialogueWait(lost, fail).navigation, 'suppressed');
    assert.notEqual(receipt.outcome, success.terminal);
  });
});
