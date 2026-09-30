/** @fileoverview Credit mutation validation, native result routing and import fidelity. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { compileWorkspace as compileForContext } from '../ui/src/compileWorkspace.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';


import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function resetState() { generationContext = createGenerator(); }
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


registerAllBlocks(Blockly);
const noNext = () => null;

describe('Credit mutation boundaries', () => {
  it('rejects invalid or lossy amounts before registering any hook', () => {
    for (const amount of [NaN, Infinity, -Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1, -Number.MAX_SAFE_INTEGER - 1,
      '', '1.5', '1e2', '0x10', ' 1', '1; injected()', false, {}]) {
      resetState();
      assert.throws(() => generationContext.processActionBlock({ type: 'npc_give_credits', getFieldValue: () => amount, getNextBlock: noNext }, 'root'), /INVALID_CREDIT_AMOUNT/);
      assert.equal(generationContext.state.hooks.size, 0);
    }
  });

  it('accepts exact signed integer amounts, including explicit zero and the safe boundaries', () => {
    for (const amount of [0, '0', -17, '-17', 17, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER, undefined]) {
      resetState();
      generationContext.processActionBlock({ type: 'npc_give_credits', getFieldValue: () => amount, getNextBlock: noNext }, 'root');
      const [hook] = generationContext.state.hooks.values();
      assert.ok(hook.body.includes('local _creditDelta = ' + Number(amount ?? 0)));
      assert.ok(hook.body.some(line => line.includes('CREDIT_BALANCE_RANGE')));
      assert.ok(hook.body.some(line => line.includes('CREDIT_WRITE_UNCONFIRMED')));
      assert.ok(hook.body.includes('if _creditNext < 0 then return -1 end'));
      assert.ok(!hook.body.join('\n').includes('setCredits(ps:getCredits()'));
    }
  });

  it('round-trips guarded charges through actual Blockly without changing amounts or continuations', () => {
    Blockly.Events.disable();
    const workspace = new Blockly.Workspace();
    try {
      for (const amount of [-17, 0, 17]) {
        Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting',
          inputs: { CHOICES: { block: { type: 'npc_choice', inputs: { ACTIONS: { block: {
            type: 'npc_give_credits', fields: { AMOUNT: amount }, next: { block: { type: 'npc_say', fields: { TEXT: 'Confirmed' } } },
          } } } } } } }] } }, workspace);
        const original = generateWorkspaceLua(workspace, 'credits');
        const state = parseLuaToBlocklyState(original);
        assert.deepEqual(state.npcImport.issues, []);
        const action = state.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
        assert.equal(action.type, 'npc_give_credits');
        assert.equal(action.fields.AMOUNT, amount);
        Blockly.serialization.workspaces.load(state, workspace);
        const regenerated = generateWorkspaceLua(workspace, 'credits');
        assert.equal(regenerated, original);
      }
    } finally { workspace.dispose(); Blockly.Events.enable(); }
  });
});
