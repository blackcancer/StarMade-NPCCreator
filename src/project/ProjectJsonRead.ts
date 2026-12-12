/** @fileoverview Exact native JSON presentation reads; never validation or mutation authority. */
import type { ProjectJson } from './ProjectTypes.js';
import { paceProjectWork } from './ProjectWork.js';

const nativeStringify = JSON.stringify, nativeKeys = Object.keys, nativeArray = Array.isArray;
const nativeDescriptor = Object.getOwnPropertyDescriptor, NativeEncoder = globalThis.TextEncoder;
const nativeEncode = NativeEncoder?.prototype.encode, nativePrefix = String.prototype.startsWith;
const invokeNativeRead = Reflect.apply;
const nativeProvider = () => typeof NativeEncoder === 'function'
  && JSON.stringify === nativeStringify && Object.keys === nativeKeys && Array.isArray === nativeArray
  && Object.getOwnPropertyDescriptor === nativeDescriptor && globalThis.TextEncoder === NativeEncoder
  && nativeDescriptor(NativeEncoder.prototype, 'encode')?.value === nativeEncode
  && !('toJSON' in Object.prototype) && !('toJSON' in Array.prototype);
const stringBytes = (value: string) => {
  if (!/[\x00-\x1f"\\\x7f-\uffff]/.test(value)) return value.length + 2;
  const literal = nativeStringify(value);
  return /[^\x00-\x7f]/.test(literal) ? invokeNativeRead(nativeEncode, new NativeEncoder(), [literal]).length : literal.length;
};

/**
 * Count exact compact JSON bytes during an enclosing complete safety walk.
 * @returns A fresh operation-local accumulator; finish returns null for foreign
 * providers. It is not an admission receipt: callers must still visit every
 * actual value, reject unsafe descriptors/aliases and apply their own limits.
 */
export function createJsonByteRead() {
  const enabled = nativeProvider(); let bytes = 0;
  return {
    scalar(value: string | number | boolean | null) {
      if (!enabled) return;
      bytes += typeof value === 'string' ? stringBytes(value) : value === null ? 4
        : typeof value === 'boolean' ? value ? 4 : 5 : nativeStringify(value).length;
    },
    container(array: boolean, keys: string[]) {
      if (!enabled) return;
      bytes += 2 + Math.max(0, keys.length - 1);
      if (!array) for (const key of keys) bytes += stringBytes(key) + 1;
    },
    finish(): number | null { return enabled && nativeProvider() ? bytes : null; },
  };
}

/**
 * Compare every native pretty-JSON byte against a complete existing string.
 * This is a read, not a replacement encoder, parser or admission shortcut.
 * The enclosing codec owns and completely admits the value before calling;
 * no caller-supplied canonical/valid flag or previous result is accepted.
 * @param value Codec-owned JSON tree, kept private across all host tasks.
 * @param source Complete possible canonical string, including final newline.
 * @param yieldTask Real host task; refusal propagates without a partial result.
 * @returns The exact source only on full equality and unchanged native provider;
 * otherwise null, requiring the existing complete host encoding path.
 */
export async function readPrettyJsonText(value: ProjectJson, source: string, yieldTask: () => Promise<void>): Promise<string | null> {
  if (typeof source !== 'string' || !nativeProvider()) return null;
  return paceProjectWork(prettyRead(value, source), yieldTask);
}

function* prettyRead(value: ProjectJson, source: string): Generator<void, string | null> {
  type Frame = { value: ProjectJson; depth: number; keys?: string[]; index?: number; array?: boolean };
  const stack: Frame[] = [{ value, depth: 0 }]; let offset = 0;
  const match = (literal: string) => {
    if (!invokeNativeRead(nativePrefix, source, [literal, offset])) return false;
    offset += literal.length; return true;
  };
  while (stack.length) {
    yield;
    const frame = stack[stack.length - 1], current = frame.value;
    if (current === null || typeof current !== 'object') {
      const literal = nativeStringify(current);
      if (typeof literal !== 'string' || !match(literal)) return null;
      stack.pop(); continue;
    }
    if (frame.keys === undefined) {
      frame.keys = nativeKeys(current); frame.index = 0; frame.array = nativeArray(current);
      if (!match(frame.array ? '[' : '{')) return null;
    } else frame.index!++;
    if (frame.index === frame.keys.length) {
      if (frame.keys.length && !match('\n' + ' '.repeat(frame.depth * 2))) return null;
      if (!match(frame.array ? ']' : '}')) return null;
      stack.pop(); continue;
    }
    const key = frame.keys[frame.index!];
    if (!match((frame.index ? ',' : '') + '\n' + ' '.repeat((frame.depth + 1) * 2))) return null;
    if (!frame.array && !match(nativeStringify(key) + ': ')) return null;
    stack.push({ value: (current as { readonly [key: string]: ProjectJson })[key], depth: frame.depth + 1 });
  }
  return match('\n') && offset === source.length && nativeProvider() ? source : null;
}
