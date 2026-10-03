/** Corpus construction checks complement, never replace, installed-JVM execution. */
import assert from 'node:assert/strict';
import { campaignLifecycleScript, campaignCrashScripts, campaignConcurrencyScript,
  campaignObjectivesScript, campaignPositionScript, campaignAdmissionConcurrencyScripts, campaignConcurrencyRecoveryScript,
  CAMPAIGN_CRASH_POINTS, CAMPAIGN_CONCURRENCY_POINTS, CAMPAIGN_ADMISSION_MODES } from './runtime/campaign-qualification-corpus.js';

describe('Independent native campaign qualification corpus', () => {
  it('distinguishes duplicate decisions, fresh racing starts and cross-quest player barriers across independent reopening', () => {
    for (const mode of CAMPAIGN_ADMISSION_MODES) {
      const source = campaignAdmissionConcurrencyScripts(mode);
      assert.match(source.run, /CountDownLatch/); assert.match(source.run, /cross-quest barrier/);
      assert.match(source.recover, /:loadCheckpoint/); assert.match(source.recover, /complete state tuple/);
    }
    assert.throws(() => campaignAdmissionConcurrencyScripts('unknown' as never), /UNKNOWN_CAMPAIGN_ADMISSION_MODE/);
  });
  it('requires real partner geometry, rounded thresholds and guards before the actual engine position call', () => {
    const source = campaignPositionScript();
    assert.match(source, /converationPartner/); assert.match(source, /getCurrentPhysicsTransform/);
    assert.match(source, /native position calls/); assert.match(source, /rounded threshold/);
  });
  it('requires real per-player prerequisite/status, aggregate delivery, held-item and exact credit assertions', () => {
    const source = campaignObjectivesScript();
    assert.match(source, /prerequisite is per player/); assert.match(source, /hold-only requirement/);
    assert.match(source, /aggregate withdrawals/); assert.match(source, /renaming must not reset/);
  });
  it('builds every repeatability/lifecycle matrix with explicit controlled-clock and economic assertions', () => {
    for (const mode of ['never', 'after-complete', 'after-terminal'] as const) {
      const source = campaignLifecycleScript(mode);
      assert.match(source, /clock\(2050\)/); assert.match(source, /old committed receipt/);
      assert.match(source, /repeat occurrence/); assert.match(source, /ECONOMY_ASSERTIONS_COMPLETE/);
    }
    assert.throws(() => campaignLifecycleScript('unknown' as never), /UNKNOWN_CAMPAIGN_MODE/);
  });

  it('builds abrupt-exit and independent recovery scripts for every explicitly expected durable phase', () => {
    assert.equal(CAMPAIGN_CRASH_POINTS.length, 13);
    for (const point of CAMPAIGN_CRASH_POINTS) {
      const scripts = campaignCrashScripts(point);
      assert.match(scripts.interrupt, /:halt\(73\)/); assert.ok(scripts.interrupt.includes('CAMPAIGN_HALT_' + point));
      assert.match(scripts.recover, /:loadCheckpoint/); assert.match(scripts.recover, /npc_effect_locks/);
      assert.match(scripts.recover, /ECONOMY_ASSERTIONS_COMPLETE/);
    }
    assert.throws(() => campaignCrashScripts('unknown' as never), /UNKNOWN_CAMPAIGN_CRASH_POINT/);
  });

  it('builds genuine thread contention at committed journal boundaries without timing sleeps', () => {
    assert.equal(CAMPAIGN_CONCURRENCY_POINTS.length, 4);
    for (const point of CAMPAIGN_CONCURRENCY_POINTS) {
      const source = campaignConcurrencyScript(point);
      const recover = campaignConcurrencyRecoveryScript(point);
      assert.match(source, /CountDownLatch/); assert.match(source, /reconciliation_required/);
      assert.match(source, /CAMPAIGN_busy/); assert.match(source, /independent player/);
      assert.match(recover, /:loadCheckpoint/); assert.match(recover, /reconciliation_required/);
      assert.match(recover, /after\.instance==before\.instance/);
    }
    assert.throws(() => campaignConcurrencyScript('unknown' as never), /UNKNOWN_CAMPAIGN_CONCURRENCY_POINT/);
    assert.throws(() => campaignConcurrencyRecoveryScript('unknown' as never), /UNKNOWN_CAMPAIGN_CONCURRENCY_POINT/);
  });
});
