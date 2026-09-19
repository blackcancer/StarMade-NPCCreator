import { expect } from 'chai';
import { DialogBuilder } from '../src/core/DialogBuilder.js';
import { DialogNode } from '../src/core/DialogNode.js';
import { ScriptDefinition } from '../src/core/ScriptDefinition.js';
import { LuaEmitter } from '../src/emitter/LuaEmitter.js';

describe('Hook attachment isolation', () => {
  it('allocates one descriptor per node, preserving bound arguments and reactions', () => {
    const script = new ScriptDefinition({ name: 'shared-function' });
    const root = new DialogNode('root', 'Root');
    script.root = root;
    for (const [label, argument] of [['a', '11'], ['b', '22']]) {
      const node = new DialogNode(label, label);
      const hook = { funcName: 'shared', body: ['return amount'], parameterNames: ['amount'], params: [argument] };
      script.registerHook(hook);
      node.setHook(hook).addReaction(0, new DialogNode(label + 'Ok', 'OK')).addReaction(-1, new DialogNode(label + 'Fail', 'Failed'));
      root.addChoice(label, node);
    }
    const lua = LuaEmitter.emit(script);
    expect(lua.match(/^function shared\(/gm)).to.have.length(1);
    expect(lua).to.include('function shared(dialogObject, amount)');
    expect(lua).to.include('local hook_instance_1 = luajava.newInstance("org.schema.game.common.data.player.dialog.DialogTextEntryHookLua", "__npc_result_1", {11})');
    expect(lua).to.include('local hook_instance_2 = luajava.newInstance("org.schema.game.common.data.player.dialog.DialogTextEntryHookLua", "__npc_result_2", {22})');
    expect(lua).to.include('pcall(shared, dialogObject, ...)');
    expect(lua).to.include('a:setHook(hook_instance_1)');
    expect(lua).to.include('b:setHook(hook_instance_2)');
    expect(lua).to.include('a:addReaction(hook_instance_1, 0, aOk)');
    expect(lua).to.include('a:addReaction(hook_instance_1, -1, aFail)');
    expect(lua).to.include('b:addReaction(hook_instance_2, 0, bOk)');
    expect(lua).to.include('b:addReaction(hook_instance_2, -1, bFail)');
    expect(LuaEmitter.emit(script)).to.equal(lua);
  });

  it('rejects conflicting function bodies and formal signatures instead of overwriting', () => {
    const script = new ScriptDefinition({ name: 'conflict' });
    script.registerHook({ funcName: 'shared', body: ['return 0'], params: ['11'] });
    expect(() => script.registerHook({ funcName: 'shared', body: ['return 1'] })).to.throw(/conflicting hook definition/i);
    expect(() => script.registerHook({ funcName: 'shared', body: ['return 0'], parameterNames: ['amount'] })).to.throw(/conflicting hook definition/i);
    expect(() => script.registerHook({ funcName: 'shared', body: ['return 0'], params: ['22'] })).not.to.throw();
  });

  it('keeps legacy bound expressions out of the formal parameter list', () => {
    const script = new ScriptDefinition({ name: 'variadic' });
    script.root = new DialogNode('root', 'Root').setHook({ funcName: 'shared', body: ['return 0'], params: ['11'] });
    script.root.addReaction(0, new DialogNode('done', 'Done'));
    expect(LuaEmitter.emit(script)).to.include('function shared(dialogObject, ...)');
    expect(LuaEmitter.emit(script)).not.to.include('function shared(dialogObject, 11)');
  });

  it('does not allow a second action to silently replace the first action', () => {
    const node = new DialogNode('root', 'Root');
    const hook = { funcName: 'one', body: ['return 0'] };
    node.setHook(hook);
    expect(node.setHook(hook)).to.equal(node);
    expect(() => node.setHook({ funcName: 'two', body: ['return 0'] })).to.throw(/already has a hook/);
  });

  it('builds only once and has counters independent of interleaved builders', () => {
    let calls = 0;
    const first = new DialogBuilder({ name: 'one' }).greeting('one').addChoice('A', () => { calls += 1; });
    const second = new DialogBuilder({ name: 'two' }).greeting('two').addChoice('B');
    const firstScript = first.build();
    expect(first.build()).to.equal(firstScript);
    expect(firstScript.root!.choices).to.have.length(1);
    expect(calls).to.equal(1);
    expect(firstScript.root!.choices[0].target.varName).to.equal('entry1');
    expect(second.build().root!.choices[0].target.varName).to.equal('entry1');
    expect(() => first.addChoice('late')).to.throw(/already built/);
    expect(() => first.greeting('changed')).to.throw(/already built/);
  });

  it('does not retry partially failed callbacks or permit reentrant builds', () => {
    let calls = 0;
    const failed = new DialogBuilder({ name: 'failed' }).greeting('Root')
      .addChoice('first', () => { calls += 1; })
      .addChoice('fails', () => { throw new Error('callback failed'); });
    expect(() => failed.build()).to.throw('callback failed');
    expect(() => failed.build()).to.throw(/already started/);
    expect(() => failed.addChoice('late')).to.throw(/already started/);
    expect(() => failed.greeting('late')).to.throw(/already started/);
    expect(calls).to.equal(1);
    const reentrant = new DialogBuilder({ name: 'reentrant' }).greeting('Root')
      .addChoice('recursive', () => { reentrant.build(); });
    expect(() => reentrant.build()).to.throw(/already started/);
  });

  it('allows a missing greeting to be supplied before the first build begins', () => {
    const builder = new DialogBuilder({ name: 'late-greeting' });
    expect(() => builder.build()).to.throw(/call greeting/);
    expect(builder.greeting('Ready').build().root!.text).to.equal('Ready');
  });
});
