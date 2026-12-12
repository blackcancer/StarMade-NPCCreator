import { finishProjectWork, paceProjectWork } from './ProjectWork.js';

const actuallyFrozen = Object.isFrozen;

/** Freeze only privately owned, already admitted data; this is not an admission or edit authority. */
export function freezeOwnedProjectRead<T>(snapshot: T): T {
  return finishProjectWork(freezeWork(snapshot));
}

/** Keep the data private through every scheduling boundary until all descendants are frozen. */
export function freezeOwnedProjectReadAsync<T>(snapshot: T, yieldTask: () => Promise<void>, observeNumber?: (value: number) => void): Promise<T> {
  return paceProjectWork(freezeWork(snapshot, observeNumber), yieldTask);
}

function* freezeWork<T>(snapshot: T, observeNumber?: (value: number) => void): Generator<void, T> {
  const pending: unknown[] = [snapshot], seen = new Set<object>();
  while (pending.length) {
    yield;
    const value = pending.pop();
    // Primitive-only observation cannot leak or authorize the private tree.
    if (typeof value === 'number') observeNumber?.(value);
    if (value === null || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    for (const child of Object.values(value)) pending.push(child);
    Object.freeze(value);
    // A changed host freeze port cannot mint an immutable-read proof while
    // leaving any privately owned descendant writable.
    if (!actuallyFrozen(value)) throw new Error('PROJECT_READ_FREEZE_FAILED');
  }
  return snapshot;
}
