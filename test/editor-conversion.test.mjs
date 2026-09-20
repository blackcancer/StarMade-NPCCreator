/** @fileoverview Original-source retention and non-lossy import acceptance. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { generateWorkspaceLua } from '../ui/src/compileWorkspace.js';
import { getImportConversion, validateImportConversion, registerImportConversion } from '../ui/src/importConversion.js';
import { luaTokens, isCompleteLuaCall, isImportScaffolding, maskLuaLongComments } from '../ui/src/parser/lua-tokens.js';
import { replaceWorkspace, prepareWorkspaceReplacement } from '../ui/src/workspaceImport.js';
import { JSDOM } from 'jsdom';
import { exportOriginalSource, showImportConversion } from '../ui/src/ui.js';

registerAllBlocks(Blockly);

describe('Lua conversion loss diagnostics', () => {
  beforeEach(() => { Blockly.Events.disable(); });
  afterEach(() => { Blockly.Events.enable(); });
  const sample = () => {
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Root' },
        inputs: { CHOICES: { block: { type: 'npc_choice', inputs: { ACTIONS: { block: { type: 'npc_custom_hook',
          fields: { NAME: 'original', BODY: 'return 0' }, extraState: { resultCodes: [0] },
          inputs: { SUCCESS: { block: { type: 'npc_say', fields: { TEXT: 'Success' } } } },
        } } } } } },
      }] } }, workspace);
      return generateWorkspaceLua(workspace, 'source');
    } finally { workspace.dispose(); }
  };
  it('retains an unrepresented create effect through real Blockly and blocks regeneration', () => {
    const workspace = new Blockly.Workspace();
    try {
      workspace.newBlock('npc_greeting');
      const original = generateWorkspaceLua(workspace, 'conversion').replace(
        '  factory:setRootEntry(',
        '  dialogObject:setConversationState("LOST_CREATE_EFFECT")\n  factory:setRootEntry(');
      const state = parseLuaToBlocklyState(original);
      assert.equal(state.npcImport.source, original);
      assert.equal(state.npcImport.issues.length, 1);
      assert.equal(state.npcImport.issues[0].code, 'UNSUPPORTED_CREATE_STATEMENT');
      assert.match(state.npcImport.issues[0].text, /LOST_CREATE_EFFECT/);
      Blockly.serialization.workspaces.load(state, workspace);
      assert.throws(() => generateWorkspaceLua(workspace, 'converted'), /IMPORT_CONVERSION_BLOCKED/);
      const saved = Blockly.serialization.workspaces.save(workspace);
      assert.deepEqual(saved.npcImport, state.npcImport);
      // Removing/replacing a block is not an explicit discard of source data.
      workspace.clear();
      workspace.newBlock('npc_greeting');
      assert.throws(() => generateWorkspaceLua(workspace, 'replacement'), /IMPORT_CONVERSION_BLOCKED/);
      Blockly.serialization.workspaces.load(saved, workspace);
      assert.equal(Blockly.serialization.workspaces.save(workspace).npcImport.source, original);
    } finally { workspace.dispose(); }
  });

  it('reports executable suffixes on every recognized constructor and wiring call', () => {
    const original = sample();
    for (const pattern of [
      /^  local \w+ = luajava.newInstance\(HookLua[^\n]+/m,
      /^  local \w+ = luajava.newInstance\(TextEntry[^\n]+/m,
      /^  factory:setRootEntry[^\n]+/m, /^  \w+:setHook[^\n]+/m,
      /^  \w+:addReaction[^\n]+/m, /^  \w+:add\([^\n]+/m,
    ]) {
      assert.match(original, pattern);
      const source = original.replace(pattern, '$&; dialogObject:setConversationState("EXTRA")');
      const state = parseLuaToBlocklyState(source);
      assert.equal(state.npcImport.issues.length, 1, String(pattern));
      assert.match(state.npcImport.issues[0].text, /EXTRA/);
      assert.equal(state.npcImport.source, source);
    }
  });

  it('distinguishes literals/comments from executable code without running either', () => {
    assert.deepEqual(luaTokens(`a = "with \\\" quote" -- one\nb = 'x\\\'y' --[=[many\nlines]=]\nc = [[long )]]; t[1] = 2.5 -- last`),
      ['a', '=', '"with \\\" quote"', 'b', '=', "'x\\\'y'", 'c', '=', '[[long )]]', ';', 't', '[', '1', ']', '=', '2.5']);
    assert.equal(isCompleteLuaCall('f(";)", g()) -- tail'), true);
    assert.equal(isCompleteLuaCall('f(); -- tail'), true);
    for (const code of ['f(); g()', 'f() g()', 'f(', 'nothing']) assert.equal(isCompleteLuaCall(code), false);
    for (const code of ['"unfinished', "'unfinished", '[[unfinished', '--[=[unfinished']) {
      assert.throws(() => luaTokens(code), /Unterminated Lua/);
    }
    assert.equal(isImportScaffolding('return dSys; -- done'), true);
    assert.equal(isImportScaffolding('-- inert'), true);
    assert.equal(isImportScaffolding('return other'), false);
    assert.equal(maskLuaLongComments('--[[ DISABLED\nlocal a = 1\n--]]'), '--[[ DISABLED\nlocal a = 1\n--]]');
    const original = sample();
    const comments = original.replace('  factory:setRootEntry(', '  --[=[\ndialogObject:destroyShip("not executed")\n]=]\n  factory:setRootEntry(');
    assert.deepEqual(parseLuaToBlocklyState(comments).npcImport.issues, []);
    const hidden = original.replace('  factory:setRootEntry(', '  --[=[ harmless ]=] dialogObject:setConversationState("VISIBLE")\n  factory:setRootEntry(');
    assert.equal(parseLuaToBlocklyState(hidden).npcImport.issues.length, 1);
  });

  it('retains helper-expanded unsupported operations and limits diagnostic excerpts', () => {
    const source = 'function extra()\ndialogObject:setConversationState("' + 'x'.repeat(250) + '")\nend\n'
      + sample().replace('  factory:setRootEntry(', '  extra()\n  factory:setRootEntry(');
    const state = parseLuaToBlocklyState(source);
    assert.equal(state.npcImport.source, source);
    assert.equal(state.npcImport.issues.length, 1);
    assert.equal(state.npcImport.issues[0].text.length, 200);
    assert.ok(state.npcImport.issues[0].statement > 0);
    const suffix = 'function extra()\n-- empty helper\nend\n'
      + sample().replace('  factory:setRootEntry(', '  extra(); dialogObject:setConversationState("AFTER_HELPER")\n  factory:setRootEntry(');
    assert.match(parseLuaToBlocklyState(suffix).npcImport.issues[0].text, /AFTER_HELPER/);
  });

  it('reports module tails and repeated runtime setup instead of silently discarding them', () => {
    const original = sample();
    assert.deepEqual(parseLuaToBlocklyState(original + '; -- trailing separator').npcImport.issues, []);
    for (const tail of ['dialogObject:setConversationState("AFTER_CREATE")', 'function afterCreate()\nreturn 0\nend']) {
      const source = original + '\n' + tail;
      const report = parseLuaToBlocklyState(source).npcImport;
      assert.equal(report.source, source);
      assert.deepEqual(report.issues, [{ code: 'UNSUPPORTED_MODULE_TAIL', statement: 1, text: tail }]);
      validateImportConversion(report);
    }
    const duplicate = original.replace('  dSys:add(factory)', '  dSys:add(factory)\n  dSys : add ( factory ) ;');
    assert.equal(parseLuaToBlocklyState(duplicate).npcImport.issues.length, 1);
  });

  it('validates records, clones saves, and resets metadata only on whole-workspace replacement', () => {
    registerImportConversion(Blockly);
    const valid = { version: 1, source: sample(), issues: [] };
    const issue = { code: 'UNSUPPORTED_CREATE_STATEMENT', statement: 1, text: 'effect()' };
    for (const invalid of [null, {}, { ...valid, version: 2 }, { ...valid, source: null },
      { ...valid, source: 'x'.repeat(2 * 1024 * 1024 + 1) }, { ...valid, issues: {} }, { ...valid, issues: Array(50001) }]) {
      assert.throws(() => validateImportConversion(invalid), /INVALID_IMPORT_CONVERSION_RECORD/);
    }
    for (const invalid of [null, {}, { ...issue, code: 'invented' }, { ...issue, statement: 1.5 },
      { ...issue, statement: 0 }, { ...issue, text: null }, { ...issue, text: 'x'.repeat(201) }]) {
      assert.throws(() => validateImportConversion({ ...valid, issues: [invalid] }), /INVALID_IMPORT_CONVERSION_ISSUE/);
    }
    validateImportConversion({ ...valid, issues: [issue] });
    const workspace = new Blockly.Workspace();
    try {
      assert.equal(getImportConversion(workspace), undefined);
      assert.equal(Blockly.serialization.workspaces.save(workspace).npcImport, undefined);
      const state = parseLuaToBlocklyState(valid.source);
      Blockly.serialization.workspaces.load(state, workspace);
      assert.equal(generateWorkspaceLua(workspace, 'supported').includes('function create('), true);
      const saved = Blockly.serialization.workspaces.save(workspace);
      saved.npcImport.source = 'changed'; saved.npcImport.issues.push(issue);
      assert.equal(getImportConversion(workspace).source, valid.source);
      assert.deepEqual(getImportConversion(workspace).issues, []);
      assert.equal(replaceWorkspace(Blockly, workspace, {}, () => false), false);
      assert.equal(getImportConversion(workspace).source, valid.source);
      assert.equal(replaceWorkspace(Blockly, workspace, {}, () => true), true);
      assert.equal(getImportConversion(workspace), undefined);
    } finally { workspace.dispose(); }
  });

  it('renders inert diagnostics and exports only explicitly unvalidated original text', async () => {
    const workspace = new Blockly.Workspace();
    const dom = new JSDOM('<input id="scriptName" value="draft"><div id="statusBar"></div><details id="importConversion"><pre id="importConversionReport"></pre></details>');
    const oldDocument = globalThis.document;
    const create = URL.createObjectURL, revoke = URL.revokeObjectURL;
    const blobs = [], names = [], revoked = [];
    try {
      globalThis.document = dom.window.document;
      URL.createObjectURL = blob => { blobs.push(blob); return 'blob:fixture'; };
      URL.revokeObjectURL = url => { revoked.push(url); };
      dom.window.HTMLAnchorElement.prototype.click = function () { names.push(this.download); };
      const el = id => document.getElementById(id);
      showImportConversion(workspace);
      assert.equal(el('importConversion').hidden, true);
      assert.equal(exportOriginalSource(workspace), false);
      assert.match(el('statusBar').textContent, /NO_IMPORTED_SOURCE/);
      const source = sample().replace('  factory:setRootEntry(', '  unknown("<img onerror=bad()>")\n  factory:setRootEntry(');
      Blockly.serialization.workspaces.load(parseLuaToBlocklyState(source), workspace);
      showImportConversion(workspace);
      assert.equal(el('importConversion').hidden, false);
      assert.match(el('importConversionReport').textContent, /UNSUPPORTED_CREATE_STATEMENT/);
      assert.match(el('importConversionReport').textContent, /<img onerror=bad\(\)>/);
      assert.equal(el('importConversionReport').querySelector('img'), null);
      assert.equal(exportOriginalSource(workspace), true);
      assert.equal(await blobs[0].text(), source);
      assert.deepEqual(names, ['draft.original-unvalidated.lua']);
      assert.deepEqual(revoked, ['blob:fixture']);
      assert.match(el('statusBar').textContent, /WITHOUT validation/);
      URL.createObjectURL = () => { throw new Error('download denied'); };
      assert.equal(exportOriginalSource(workspace), false);
      assert.match(el('statusBar').textContent, /download denied/);
      Blockly.serialization.workspaces.load(parseLuaToBlocklyState(sample()), workspace);
      showImportConversion(workspace);
      assert.match(el('importConversionReport').textContent, /not a general Lua equivalence guarantee/);
      const savedSource = getImportConversion(workspace).source;
      const replacement = parseLuaToBlocklyState(sample().replace('Root', 'New root'));
      const commit = prepareWorkspaceReplacement(Blockly, workspace, replacement, () => true);
      const load = Blockly.serialization.workspaces.load;
      try {
        Blockly.serialization.workspaces.load = (state, target) => {
          load(replacement, target); throw new Error('render and rollback failed');
        };
        assert.throws(commit, /WORKSPACE_RECOVERY_FAILED/);
      } finally { Blockly.serialization.workspaces.load = load; }
      assert.notEqual(getImportConversion(workspace).source, savedSource);
      URL.createObjectURL = blob => { blobs.push(blob); return 'blob:recovery'; };
      assert.equal(exportOriginalSource(workspace), true);
      assert.equal(await blobs.at(-1).text(), savedSource);
      el('importConversion').remove(); showImportConversion(workspace);
    } finally {
      globalThis.document = oldDocument;
      URL.createObjectURL = create; URL.revokeObjectURL = revoke;
      dom.window.close(); workspace.dispose();
    }
  });
});
