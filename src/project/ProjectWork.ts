/** Same complete walkers, with synchronous and host-paced execution ports. */
export const PROJECT_PACED_BYTES = 64 * 1024;

export function finishProjectWork<T>(work: Generator<void, T>): T {
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}

/** A host task, not a resolved microtask, is required to yield browser input. */
export async function paceProjectWork<T>(work: Generator<void, T>, yieldTask: () => Promise<void>): Promise<T> {
  let step = work.next(), units = 0;
  while (!step.done) {
    if (++units === 2048) { units = 0; await yieldTask(); }
    step = work.next();
  }
  return step.value;
}
