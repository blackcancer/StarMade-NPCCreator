import assert from 'node:assert/strict';
import { DialogNode } from '../src/core/DialogNode.js';
import { ScriptDefinition } from '../src/core/ScriptDefinition.js';
import { LuaEmitter } from '../src/emitter/LuaEmitter.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';

function offer(advanced = false) {
  const root = new DialogNode('root', '[Root]');
  const menu = new DialogNode('menu', '[Offer]', 0);
  const accepted = new DialogNode('accepted', '', 0);
  const refused = new DialogNode('refused', '[Refused]', 0);
  const start = new DialogNode('start', 'Starting').setHook({ funcName: 'questOfferHook_test', body: ['_questSet(player, "delivery", "active", 3)', 'return 0'] });
  start.addReaction(0, accepted);
  menu.addChoice('', start).addChoice('', refused);
  const check = new DialogNode('check', 'Checking').setHook({ funcName: 'questOfferCheckHook_test', body: [
    'local status = _questStatus(player, "delivery")', 'if status == "complete" then return 2 end',
    'if status == "active" then return 1 end', 'return 0',
  ] });
  check.addReaction(0, menu).addReaction(1, new DialogNode('active', '[Active]', 0)).addReaction(2, new DialogNode('complete', '[Complete]', 0));
  root.addChoice('[Mission]', advanced ? check : menu);
  const script = new ScriptDefinition({ name: 'quest-import' });
  script.root = root;
  return { script, root, menu, start, check, accepted, refused };
}

function importOffer(fixture: ReturnType<typeof offer>) {
  return parseLuaToBlocklyState(LuaEmitter.emit(fixture.script)).blocks.blocks[0];
}

describe('Quest offer structural import', () => {
  it('preserves empty labels, zero timings and literal brackets in both supported offers', () => {
    for (const advanced of [false, true]) {
      const parsed = importOffer(offer(advanced));
      assert.equal(parsed.fields.TEXT, '[Root]');
      const choice = parsed.inputs.CHOICES.block;
      assert.equal(choice.fields.LABEL, '[Mission]');
      const action = choice.inputs.ACTIONS.block;
      assert.equal(action.type, advanced ? 'npc_quest_offer_advanced' : 'npc_quest_offer');
      assert.deepEqual(action.fields, { QUEST_ID: 'delivery', OFFER_TEXT: '[Offer]', ACCEPT_LABEL: '', REFUSE_LABEL: '', STEP: 3 });
      assert.deepEqual(action.inputs.ACCEPTED.block.fields, { TEXT: '', MS: 0 });
      assert.deepEqual(action.inputs.REFUSED.block.fields, { TEXT: '[Refused]', MS: 0 });
      if (advanced) {
        assert.deepEqual(action.inputs.ALREADY_ACTIVE.block.fields, { TEXT: '[Active]', MS: 0 });
        assert.deepEqual(action.inputs.ALREADY_COMPLETE.block.fields, { TEXT: '[Complete]', MS: 0 });
      }
    }
  });

  it('does not turn an unrelated menu or a quest completion into a quest offer', () => {
    const reversed = offer();
    reversed.menu.choices.reverse();
    const parsed = importOffer(reversed).inputs.CHOICES.block.inputs.ACTIONS.block;
    assert.equal(parsed.type, 'npc_say_menu');
    assert.equal(parsed.inputs.CHOICES.block.next.block.inputs.ACTIONS.block.type, 'npc_quest_start');
    const completion = offer();
    completion.start.hook!.body[0] = '_questSet(player, "delivery", "complete", 3)';
    assert.equal(importOffer(completion).inputs.CHOICES.block.inputs.ACTIONS.block.type, 'npc_say_menu');
  });

  it('rejects incomplete advanced offers instead of inventing destinations or quest identifiers', () => {
    for (const code of [0, 1, 2]) {
      const fixture = offer(true);
      fixture.check.reactions.splice(fixture.check.reactions.findIndex(reaction => reaction.code === code), 1);
      assert.throws(() => importOffer(fixture), /Incomplete imported advanced quest offer/);
    }
    const missingAccept = offer(true);
    missingAccept.menu.choices.length = 0;
    assert.throws(() => importOffer(missingAccept), /Incomplete imported advanced quest offer/);
    const wrongQuest = offer(true);
    wrongQuest.start.hook!.body[0] = '_questSet(player, "different", "active", 3)';
    assert.throws(() => importOffer(wrongQuest), /Incomplete imported advanced quest offer/);
    const missingResult = offer(true);
    missingResult.start.reactions.length = 0;
    assert.throws(() => importOffer(missingResult), /HOOK_WITHOUT_REACTIONS/);
    // Legacy files may predate guards. Their incomplete offers must still fail
    // during import, independently of the current emitter's earlier rejection.
    const legacy = LuaEmitter.emit(offer(true).script)
      .replace(/"__npc_result_2", \{\}/, '"questOfferHook_test", {}')
      .replace('start:addReaction(hook_instance_2, 0, accepted)', '');
    assert.throws(() => parseLuaToBlocklyState(legacy), /Incomplete imported advanced quest offer/);
    const wrongResult = offer(true);
    wrongResult.start.reactions[0].code = 1;
    assert.throws(() => importOffer(wrongResult), /Incomplete imported advanced quest offer/);
    const extraStart = offer(true);
    extraStart.start.addReaction(-1, extraStart.refused);
    assert.throws(() => importOffer(extraStart), /Incomplete imported advanced quest offer/);
    const extraStatus = offer(true);
    extraStatus.check.addReaction(7, extraStatus.refused);
    assert.throws(() => importOffer(extraStatus), /Incomplete imported advanced quest offer/);
  });
});
