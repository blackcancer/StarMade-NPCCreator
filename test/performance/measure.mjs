/** @fileoverview Injectable bounded measurements; rejection is never a successful compile sample. */
import { performance } from 'node:perf_hooks';

/** Nearest-rank percentiles, independent of sample ordering. */
export function percentile(values, fraction) {
  if (!values.length || values.some(value => !Number.isFinite(value) || value < 0)
      || !Number.isFinite(fraction) || fraction <= 0 || fraction > 1) throw new Error('INVALID_PERFORMANCE_SAMPLES');
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.ceil(ordered.length * fraction) - 1];
}

/**
 * Measure one operation on fresh snapshots with explicit observed success.
 * @param {object} input Data-only immutable authority owned by the caller.
 * @param {(snapshot:object)=>object} operation Operation returning its result.
 * @param {(result:object)=>boolean} accepted Result contract, not latency alone.
 * @param {{samples?:number,warmups?:number,now?:()=>number,clone?:(value:object)=>object}} options Bounds/ports.
 * @returns {object} Warm/cold outcomes and separate successful/rejected latencies.
 */
export function measureOperation(input, operation, accepted, options = {}) {
  const { samples = 21, warmups = 3, now = () => performance.now(), clone = structuredClone } = options;
  if (!Number.isInteger(samples) || samples < 2 || samples > 100 || !Number.isInteger(warmups) || warmups < 0 || warmups > 20)
    throw new Error('INVALID_PERFORMANCE_RUN_BUDGET');
  const execute = () => {
    const snapshot = clone(input), started = now(), result = operation(snapshot), elapsedMs = now() - started;
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) throw new Error('INVALID_PERFORMANCE_CLOCK');
    return { accepted: accepted(result), elapsedMs, result };
  };
  const cold = execute();
  const preparation = Array.from({ length: warmups }, execute);
  const warm = Array.from({ length: samples }, execute);
  const summarize = entries => entries.length ? { samples: entries.length, p50Ms: percentile(entries, 0.5), p95Ms: percentile(entries, 0.95) } : null;
  return { cold, warmups: preparation, warm, successLatency: summarize(warm.filter(sample => sample.accepted).map(sample => sample.elapsedMs)),
    rejectionLatency: summarize(warm.filter(sample => !sample.accepted).map(sample => sample.elapsedMs)),
    allAccepted: cold.accepted && preparation.every(sample => sample.accepted) && warm.every(sample => sample.accepted) };
}
