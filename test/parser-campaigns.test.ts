/** Full-source campaign reconstruction uses independent project authority and never executes imported Lua. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { compileProjectDialogue } from '../src/project/NpcProject.js';
import { importProjectLua } from '../src/project/ProjectLuaImport.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { compileWorkspace } from '../ui/src/compileWorkspace.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { loadWorkspaceSilently } from '../ui/src/workspaceImport.js';
registerAllBlocks(Blockly);

describe('Context-authorized full campaign Lua reconstruction', () => {
  it('preserves campaign session captures beside per-conversation SQL variables and refuses uncaptured or ownerless attachments', () => {
    const project = campaignProjectFixture(), context = { project, dialogueId: 'dialogue-recruiter' }, workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [
        { type: 'npc_sqlite_table', fields: { TABLE: 'custom', COLS: 'player VARCHAR(255) PRIMARY KEY, value INTEGER' } },
        { type: 'npc_greeting', fields: { TEXT: 'Hello', PROJECT_ID: 'campaign', MODULE_ID: 'recruiter' }, inputs: { CHOICES: { block: {
          type: 'npc_choice', fields: { LABEL: 'Accept' }, inputs: { ACTIONS: { block: {
            type: 'npc_campaign_transition', fields: { QUEST_REF: 'delivery-quest', TRANSITION_REF: 'accept' }, inputs: {
              SUCCESS: { block: { type: 'npc_sqlite_get', fields: { TABLE: 'custom', COL: 'value', VAR: 'quantity', DEFAULT: '1' },
                next: { block: { type: 'npc_give_type', fields: { TYPE_ID: 5 },
                  inputs: { COUNT_VAR: { block: { type: 'npc_var_ref', fields: { NAME: 'quantity' } } } } } } } },
            },
          } } },
        } } } },
      ] } }, workspace);
      const lua = compileWorkspace(workspace, 'Contextual campaign', context).lua;
      assert.match(lua, /__npc_values\.bound_\d+ = \{__npc_campaign_session,/);
      const parsed = parseLuaToBlocklyState(lua, context); assert.deepEqual(parsed.npcImport.issues, []);
      assert.equal(parsed.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block.type, 'npc_campaign_transition');
      assert.throws(() => parseLuaToBlocklyState(lua.replace(/local __npc_campaign_session = [^\n]*\n/, ''), context), /IMPORTED_CAMPAIGN_REQUIRES_CLOSURE/);
      const direct = compileProjectDialogue(project, context.dialogueId).lua;
      const bindingName = '"__npc_live_instance_1", {}';
      assert.ok(direct.includes(bindingName));
      assert.throws(() => parseLuaToBlocklyState(direct.replace(bindingName, '"__npc_result_1", {__npc_campaign_session, "delivery-quest", "accept"}'), context),
        /IMPORTED_CAMPAIGN_REQUIRES_CLOSURE/);
    } finally { workspace.dispose(); }
  });
  it('requires independent context, retains the complete runtime and refuses helper/body/actor/closure tampering', () => {
    const project = campaignProjectFixture(), context = { project, dialogueId: 'dialogue-recruiter' };
    const lua = compileProjectDialogue(project, context.dialogueId).lua;
    assert.throws(() => parseLuaToBlocklyState(lua), /WORKSPACE_CAMPAIGN_CONTEXT_REQUIRED/);
    assert.throws(() => parseLuaToBlocklyState(lua, { project, dialogueId: 'missing' }), /WORKSPACE_UNKNOWN_DIALOGUE/);
    const state = parseLuaToBlocklyState(lua, context); assert.deepEqual(state.npcImport.issues, []);
    const noOutcomes = lua.replace('return __npc_result_1(_liveDialog,', 'return campaignTransitionHook(_liveDialog,')
      .replace(/^.*:addReaction\([^\n]*\n/gm, '');
    assert.notEqual(noOutcomes, lua);
    const incomplete = parseLuaToBlocklyState(noOutcomes, context);
    assert.deepEqual(incomplete.blocks.blocks[0].extraState.resultCodes, []);
    assert.ok(incomplete.npcImport.issues.some(issue => issue.code === 'UNQUALIFIED_IMPORT_MODEL'),
      'removing guards and both result routes cannot yield a qualified editable campaign');
    const workspace = new Blockly.Workspace();
    try {
      const group = Blockly.Events.getGroup();
      assert.throws(() => loadWorkspaceSilently(Blockly, state, workspace), /WORKSPACE_CAMPAIGN_CONTEXT_REQUIRED/,
        'a standalone serialized source receipt does not carry project authority');
      assert.equal(Blockly.Events.getGroup(), group, 'a refused import restores the real Blockly event group');
      // The project adapter removes this standalone receipt after its full-source
      // check and explicitly supplies the independent context to compilation.
      delete state.npcImport;
      Blockly.serialization.workspaces.load(state, workspace);
      const compiled = compileWorkspace(workspace, 'Rebuilt campaign', context);
      assert.match(compiled.lua, /local function _campaignTransition\(/);
      assert.match(compiled.lua, /local function _effectClaim\(/);
      assert.deepEqual(compiled.state.campaigns, compileWorkspace(workspace, 'Rebuilt again', context).state.campaigns);
    } finally { workspace.dispose(); }
    const session = 'local __npc_campaign_session = _campaignAttach(dialogObject, "recruiter")';
    for (const changed of [lua.replace(session, session + '\n  ' + session),
      lua.replace(session, session.replace('"recruiter"', '"trader"')),
      lua.replace(session, session.replace('dialogObject,', 'otherDialog,')),
      lua.replace(session, session.replace(', "recruiter"', '')),
      lua.replace(session, session.replace('"recruiter")', '"recruiter", "extra")'))]) {
      assert.throws(() => parseLuaToBlocklyState(changed, context), /INVALID_IMPORTED_CAMPAIGN_SESSION/);
    }
    for (const changed of [lua.replace(session, ''),
      lua.replace(/return __npc_result_1\(_liveDialog,/, 'return missingTarget(_liveDialog,'),
      lua.replace(/(bindings:put\("__npc_live_instance_1"[^\n]*)/, '$1\n  $1')]) {
      assert.throws(() => parseLuaToBlocklyState(changed, context), /INVALID_IMPORTED_CAMPAIGN_BINDING/);
    }
    for (const changed of [lua.replace('return _campaignTransition(dialogObject, session, questRef, transitionRef);', 'return 0;'),
      lua.replace('local function _campaignTransition(', 'local function alteredCampaignTransition('),
      lua.replace('shared:delivery', 'stolen:delivery')]) {
      let parsed;
      try { parsed = parseLuaToBlocklyState(changed, context); }
      catch (error) { assert.ok(error instanceof Error); continue; }
      assert.ok(parsed.npcImport.issues.length, 'tampering must not become a faithful editable graph');
    }
    const changedProject = structuredClone(project); changedProject.semantics.quests[0].definition.rewards[0].credits = 26;
    assert.ok(parseLuaToBlocklyState(lua, { project: changedProject, dialogueId: context.dialogueId }).npcImport.issues.length,
      'the Lua cannot authorize old rules against a different independent project');
    let next = 0; const imported = importProjectLua(lua, 'Standalone source', project.semantics.targets, () => 'standalone-' + ++next);
    assert.equal(imported.supported, false); assert.equal(imported.project.preservation.originals[0].source, lua);
    assert.equal(imported.project.semantics.nodes[0].kind, 'opaque');
  });
});
