import assert from 'node:assert/strict';
import { createProjectTaskScheduling } from '../ui/src/projectTasks.js';

describe('Owned host-task scheduling', () => {
  it('retains timer fallback callbacks until actual delivery, ignores foreign handles and cancels only its own tasks', () => {
    const callbacks = new Map(), cancelled = [], received = [];
    let next = 0;
    const tasks = createProjectTaskScheduling({ setTimeout: (callback, delay) => {
      assert.equal(delay, 0); callbacks.set(++next, callback); return next;
    }, clearTimeout: id => { cancelled.push(id); } });
    const onFirst = () => received.push('first'), onSecond = () => received.push('second');
    const first = tasks.schedule(onFirst), second = tasks.schedule(onSecond);
    assert(Object.isFrozen(first)); assert.notEqual(first, second); assert.equal(tasks.pending(), 2);
    tasks.cancel({}); tasks.cancel(undefined); assert.equal(tasks.pending(), 2);
    callbacks.get(1)(); assert.deepEqual(received, ['first']); assert.equal(tasks.pending(), 1);
    callbacks.get(2)(); assert.deepEqual(received, ['first', 'second']); assert.equal(tasks.pending(), 0);
    const cancelledTask = tasks.schedule(onSecond);
    tasks.cancel(first); tasks.cancel(second); tasks.cancel(cancelledTask); tasks.cancel(cancelledTask); callbacks.get(3)();
    assert.deepEqual(cancelled, [3]); assert.deepEqual(received, ['first', 'second']); assert.equal(tasks.pending(), 0);
    tasks.schedule(onFirst);
    tasks.dispose(); tasks.dispose(); callbacks.get(4)();
    assert.deepEqual(cancelled, [3, 4]); assert.equal(tasks.pending(), 0); assert.deepEqual(received, ['first', 'second']);
    assert.throws(() => tasks.schedule(assert.fail), /PROJECT_TASK_SCHEDULER_DISPOSED/);
  });

  it('supports a synchronous host and cannot retain jobs after scheduling refusal', () => {
    let calls = 0;
    const tasks = createProjectTaskScheduling({ setTimeout: callback => { callback(); return 42; }, clearTimeout: assert.fail });
    const handle = tasks.schedule(() => { calls++; });
    assert.equal(calls, 1); assert.equal(tasks.pending(), 0); tasks.cancel(handle); tasks.dispose();
    const refused = createProjectTaskScheduling({ setTimeout: () => { throw new Error('host refused'); }, clearTimeout: assert.fail });
    assert.throws(() => refused.schedule(assert.fail), /host refused/); assert.equal(refused.pending(), 0); refused.dispose();
  });

  it('uses owned message ports, releases delivered/cancelled callbacks and closes both ports exactly once', () => {
    const channels = [], delivered = [], closed = [];
    class Channel {
      port1 = { onmessage: null, close: () => closed.push('one') };
      port2 = { postMessage: id => delivered.push(id), close: () => closed.push('two') };
      constructor() { channels.push(this); }
    }
    const tasks = createProjectTaskScheduling({ MessageChannel: Channel, setTimeout: assert.fail, clearTimeout: assert.fail });
    const received = [], onFirst = () => received.push('first'), onSecond = () => received.push('second');
    const first = tasks.schedule(onFirst);
    assert.equal(tasks.pending(), 1); assert.deepEqual(delivered, [1]); assert.deepEqual(received, []);
    const deliver = channels[0].port1.onmessage;
    deliver({ data: 1 }); tasks.cancel(first); assert.equal(tasks.pending(), 0); assert.deepEqual(received, ['first']);
    tasks.schedule(onSecond); deliver({ data: 2 }); assert.deepEqual(received, ['first', 'second']);
    const cancelled = tasks.schedule(onSecond); tasks.cancel(cancelled); deliver({ data: 3 });
    assert.deepEqual(received, ['first', 'second']);
    tasks.schedule(onFirst);
    tasks.dispose(); tasks.dispose(); assert.equal(tasks.pending(), 0); assert.deepEqual(closed, ['one', 'two']);
    assert.equal(channels[0].port1.onmessage, null); deliver({ data: 4 }); assert.deepEqual(received, ['first', 'second']);
    assert.throws(() => tasks.schedule(assert.fail), /PROJECT_TASK_SCHEDULER_DISPOSED/);
  });

  it('refuses a failed message post without retaining a callback or falling back to an unqualified timer', () => {
    let channel, closed = 0;
    class Channel {
      port1 = { onmessage: null, close: () => { closed++; } };
      port2 = { postMessage: () => { throw new Error('post refused'); }, close: () => { closed++; } };
      constructor() { channel = this; }
    }
    const tasks = createProjectTaskScheduling({ MessageChannel: Channel, setTimeout: assert.fail });
    assert.throws(() => tasks.schedule(assert.fail), /post refused/); assert.equal(tasks.pending(), 0);
    channel.port1.onmessage({ data: 1 }); tasks.dispose(); assert.equal(closed, 2);
  });
});
