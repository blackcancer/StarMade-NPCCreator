import { expect } from 'chai';
import { DialogBuilder, NodeBuilder } from '../src/core/DialogBuilder.js';
import { DialogNode } from '../src/core/DialogNode.js';
import { Hooks } from '../src/core/Hook.js';
import { ScriptDefinition } from '../src/core/ScriptDefinition.js';
import { LuaEmitter } from '../src/emitter/LuaEmitter.js';

describe('API builder and emitter boundaries', () => {
  it('wires parent navigation without re-emitting cyclic nodes', () => {
    const script = new ScriptDefinition({ name: 'cycle' });
    const root = new NodeBuilder(script, 'root', 'Root');
    expect(root.goBack()).to.equal(root);
    expect(root.node.choices).to.have.length(0);
    root.displayMs(17).mark('quoted "mark"\\\n').addChoice('Child', child => child.goBack('Return'));
    script.root = root.node;
    const lua = LuaEmitter.emit(script);
    expect(root.node.displayMs).to.equal(17);
    expect(root.node.choices[0].target.choices[0].target).to.equal(root.node);
    expect(lua.match(/local root =/g)).to.have.length(1);
    expect(lua).to.include('entry1:add(root, dialogObject:format("Return"))');
    expect(lua).to.include(String.raw`root:setEntryMarking("quoted \"mark\"\\\010")`);
  });

  it('rejects reaction routing without a hook before emitting any Lua', () => {
    const script = new ScriptDefinition({ name: 'orphan-reaction' });
    script.root = new DialogNode('root', 'Root').addReaction(0, new DialogNode('target', 'Target'));
    expect(() => LuaEmitter.emit(script)).to.throw(/Reactions require an attached hook/);
  });

  it('wires every built-in sale to its real action and three result destinations', () => {
    const cases = [
      ['laser', 'giveLaserWeapon'], ['sniper', 'giveSniperRifle'], ['rocket', 'giveRocketLauncher'],
      ['helmet', 'giveHelmet'], ['healing', 'giveHealingBeam'], ['power', 'givePowerSupplyBeam'],
      ['marker', 'giveMarkerBeam'], ['transporter', 'giveTransporterMarkerBeam'], ['grapple', 'giveGrappleBeam'],
      ['torch', 'giveTorchBeam'], ['prohibiter', 'giveBuildProhibiter'], ['flashlight', 'giveFlashLight'],
    ] as const;
    for (const [item, method] of cases) {
      const script = new DialogBuilder({ name: item }).greeting('Root').addChoice(item, child => child.sell(item, 73)).build();
      const action = script.root!.choices[0].target;
      expect(action.hook!.body).to.include(`return dialogObject:${method}(cost);`);
      expect(action.hook!.params).to.deep.equal(['73']);
      expect(action.hook!.parameterNames).to.deep.equal(['cost']);
      expect(action.reactions.map(reaction => reaction.code)).to.deep.equal([0, -1, -2]);
      expect(new Set(action.reactions.map(reaction => reaction.target)).size).to.equal(3);
      expect(LuaEmitter.emit(script)).to.include(`dialogObject:${method}(cost)`);
      expect(LuaEmitter.emit(script)).to.include('{73}');
    }
  });

  it('keeps dismiss, block, movement and custom actions in separate nodes', () => {
    const script = new ScriptDefinition({ name: 'actions' });
    const node = (name: string) => new NodeBuilder(script, name, name);
    const dismissed = node('dismissed').unhire();
    expect(dismissed.node.reactions.map(reaction => reaction.target.text)).to.deep.equal(['Yes, commander!', 'No, commander!']);
    expect(dismissed.node.hook!.body).to.deep.equal(['return dialogObject:unhireConverationPartner();']);
    const customDismissed = node('customDismissed').unhire('Released', 'Refused');
    expect(customDismissed.node.reactions.map(reaction => reaction.target.text)).to.deep.equal(['Released', 'Refused']);
    const enabled = node('enabled').activateBlock(1, 2, 3);
    const disabled = node('disabled').activateBlock(4, 5, 6, false);
    expect(enabled.node.hook!.body).to.deep.equal(['return dialogObject:activateBlock(x, y, z, active);']);
    expect(disabled.node.hook!.body).to.deep.equal(enabled.node.hook!.body);
    expect(enabled.node.hook!.params).to.deep.equal(['1', '2', '3', 'true']);
    expect(disabled.node.hook!.params).to.deep.equal(['4', '5', '6', 'false']);
    expect(enabled.node.reactions[0].code).to.equal(0);
    const toggle = node('toggle').activateBlockSwitch(1, 2, 3);
    expect(toggle.node.hook!.body).to.deep.equal(['return dialogObject:activateBlockSwitch(x, y, z);']);
    expect(toggle.node.hook!.params).to.deep.equal(['1', '2', '3']);
    expect(toggle.node.reactions[0].target.text).to.equal('Activation queued.');
    const moved = node('moved').moveTo(1, 2, 3);
    expect(moved.node.hook!.body).to.deep.equal(['return dialogObject:moveTo(x, y, z);']);
    expect(moved.node.hook!.params).to.deep.equal(['1', '2', '3']);
    const target = new DialogNode('customTarget', 'Target');
    const custom = node('custom').customHook({ funcName: 'customAction', body: ['return value'], parameterNames: ['value'], params: ['-7'] }, { [-7]: target });
    expect(custom.node.reactions).to.deep.equal([{ code: -7, target }]);
    script.root = custom.node;
    expect(LuaEmitter.emit(script)).to.include('custom:addReaction(hook_instance_1, -7, customTarget)');
    expect(Hooks.sendMessage('hello').body.join('\n')).to.include('), 1)');
    expect(Hooks.sendMessage('hello', 'unknown' as 'info').body.join('\n')).to.include('), 1)');
    expect(Hooks.sendMessage('hello').body.join('\n')).to.include('message.receiverPlayerId = ps:getId()');
  });

  it('uses the shared encoder for built-in hook string arguments', () => {
    const text = '"\\\r\n\0漢';
    for (const [hook, method] of [
      [Hooks.callTutorial(text), 'callTutorial'],
      [Hooks.setConversationState(text), 'setConversationState'],
    ] as const) expect(hook.body).to.deep.equal([`return dialogObject:${method}("\\"\\\\\\013\\010\\000漢");`]);
    expect(Hooks.destroyShip(text).body).to.deep.equal(['return dialogObject:destroyShip(uidPrefix);']);
    expect(Hooks.destroyShip(text).params).to.deep.equal(['"\\"\\\\\\013\\010\\000漢"']);
    expect(Hooks.sendMessage('100% {self} {self}').body.join('\n')).to.include('format("100%% %s %s", dialogObject:getOwnName(), dialogObject:getOwnName())');
  });

  it('keeps malicious long-comment delimiters inside the API header', () => {
    const script = new DialogBuilder({ name: ']]\ninjected = true\n--[[', description: ']=]' }).greeting('Safe').build();
    const lua = LuaEmitter.emit(script);
    expect(lua).to.match(/^--\[==\[/);
    expect(lua).to.include('\n--]==]\n');
    expect(lua).to.include('Script name: ]]\ninjected = true\n--[[');
  });
});
