import assert from 'node:assert/strict';
import { ProjectHistoryText } from '../src/project/ProjectHistory.js';

const source = 'same content with ␀, emoji 🐈 and lone surrogate \ud800\r\n'.repeat(22000) + '\n' + '\udc00'.repeat(65537);

describe('Exact in-memory project history', () => {
  it('detaches bounded full chunks, reuses exact strings across edits, and preserves every UTF-16 unit', async () => {
    const snapshot = new ProjectHistoryText(source);
    let yields = 0;
    const collect = async () => { yields++; assert.equal(snapshot.read(), source); };
    const chunks = await snapshot.retain([], collect);
    assert.ok(yields > 0);
    assert.ok(Object.isFrozen(chunks));
    assert.ok(chunks.length > 10);
    assert.ok(chunks.every(piece => piece.length > 0 && piece.length <= 65536));
    assert.equal(snapshot.read(), source);
    const edited = 'different size\n' + source.slice(source.indexOf('\n') + 1);
    const following = new ProjectHistoryText(edited);
    const nextChunks = await following.retain(chunks, collect);
    assert.notEqual(nextChunks[0], chunks[0]);
    assert.deepEqual(nextChunks.slice(1), chunks.slice(1));
    assert.equal(following.read(), edited);
    assert.equal(await snapshot.retain([], collect), chunks);
  });

  it('keeps small snapshots and an interrupted large snapshot exactly readable', async () => {
    const chunks = ['previous'];
    const small = new ProjectHistoryText('short');
    assert.equal(await small.retain(chunks, assert.fail), chunks);
    assert.equal(small.read(), 'short');
    const large = new ProjectHistoryText(source);
    const failure = new Error('history scheduler retired');
    await assert.rejects(large.retain(chunks, async () => { throw failure; }), candidate => candidate === failure);
    assert.equal(large.read(), source);
  });

  it('uses the captured string, lookup and join providers through host task boundaries', async () => {
    const snapshot = new ProjectHistoryText(source);
    const original = { slice: String.prototype.slice, indexOf: String.prototype.indexOf, get: Map.prototype.get,
      join: Array.prototype.join };
    const refuse = () => { throw new Error('foreign provider'); };
    let restored;
    assert.throws(refuse, /foreign provider/);
    try {
      await snapshot.retain([], async () => {
        String.prototype.slice = refuse;
        String.prototype.indexOf = refuse;
        Map.prototype.get = refuse;
        Array.prototype.join = refuse;
      });
      restored = snapshot.read();
    } finally {
      String.prototype.slice = original.slice;
      String.prototype.indexOf = original.indexOf;
      Map.prototype.get = original.get;
      Array.prototype.join = original.join;
    }
    assert.equal(restored, source);
  });
});
