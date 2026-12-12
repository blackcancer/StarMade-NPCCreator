/** Exact in-memory history. Persistent checkpoints still contain complete JSON strings. */
const CHUNK_UNITS = 64 * 1024;
const CHUNK_LINES = 256;
const HISTORY_PACING_UNITS = 1024 * 1024;
const nativeStringify = JSON.stringify;
const nativeParse = JSON.parse;
const sliceText = String.prototype.slice;
const findText = String.prototype.indexOf;
const joinText = Array.prototype.join;
const pushChunk = Array.prototype.push;
const NativeMap = Map;
const getChunk = NativeMap.prototype.get;
const setChunk = NativeMap.prototype.set;
const freezeChunks = Object.freeze;
const apply = Reflect.apply;

/** An exact snapshot can share bounded chunk strings with an adjacent revision. */
export class ProjectHistoryText {
  #text: string | readonly string[];

  constructor(text: string) {
    this.#text = text;
  }

  readonly read = (): string => {
    return typeof this.#text === 'string' ? this.#text : apply(joinText, this.#text, ['']);
  };

  /** Compact the representation without changing the source observed by any borrower. */
  async retain(previous: readonly string[], yieldTask: () => Promise<void>): Promise<readonly string[]> {
    const raw = this.#text;
    if (typeof raw !== 'string') return raw;
    if (raw.length < HISTORY_PACING_UNITS) return previous;
    const shared = new NativeMap<string, string>();
    for (let index = 0; index < previous.length; index++) {
      const piece = previous[index];
      apply(setChunk, shared, [piece, piece]);
    }
    const pieces: string[] = [];
    let offset = 0, scheduled = 0;
    while (offset < raw.length) {
      const bounded = apply(sliceText, raw, [offset, offset + CHUNK_UNITS]);
      let end = 0;
      for (let line = 0; line < CHUNK_LINES; line++) {
        const newline = apply(findText, bounded, ['\n', end]);
        if (newline === -1) { end = bounded.length; break; }
        end = newline + 1;
      }
      const text = apply(sliceText, bounded, [0, end]);
      // Round trip a bounded string through the selected native codec. This
      // keeps exact UTF-16 (including lone surrogates) while avoiding slices
      // backed by the complete previous revision in engines such as V8.
      const known = apply(getChunk, shared, [text]);
      apply(pushChunk, pieces, [known ?? nativeParse(nativeStringify(text))]);
      offset += end;
      if (offset - scheduled >= HISTORY_PACING_UNITS) {
        scheduled = offset;
        await yieldTask();
      }
    }
    this.#text = freezeChunks(pieces);
    return pieces;
  }
}
