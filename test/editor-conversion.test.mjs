/** @fileoverview Original-source retention and non-lossy import acceptance. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { parseLuaToBlocklyState } from '../ui/src/parser/lua-to-blocks.js';
import { compileWorkspace as compileForContext } from '../ui/src/compileWorkspace.js';
import { getImportConversion, validateImportConversion, registerImportConversion } from '../ui/src/importConversion.js';
import { luaTokens, isCompleteLuaCall, isImportScaffolding, maskLuaLongComments } from '../ui/src/parser/lua-tokens.js';
import { replaceWorkspace, prepareWorkspaceReplacement } from '../ui/src/workspaceImport.js';
import { JSDOM } from 'jsdom';
import { exportOriginalSource, showImportConversion } from '../ui/src/ui.js';
import { extractGlobalFunctions } from '../ui/src/parser/lua-functions.js';
import { auditLuaFidelity } from '../ui/src/parser/lua-fidelity.js';


import { t } from '../ui/src/i18n.js';
import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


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
      saved.npcImport.issues = [];
      Blockly.serialization.workspaces.load(saved, workspace);
      assert.equal(getImportConversion(workspace).issues.length, 1);
      assert.throws(() => generateWorkspaceLua(workspace, 'forged-report'), /IMPORT_CONVERSION_BLOCKED/);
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

  it('does not treat extra choice arguments or lookalike native classes as represented', () => {
    const original = sample();
    for (const source of [
      original.replace(/^(  \w+:add\([^\n]*)\)$/m, '$1, extraEffect())'),
      original.replace('luajava.newInstance(HookLua,', 'luajava.newInstance("foreign.HookLua",'),
      original.replace('luajava.newInstance(TextEntry,', 'luajava.newInstance("foreign.TextEntry",'),
      original.replace('luajava.newInstance(TextEntry,', 'luajava.newInstance(CancelDialogEntry,'),
    ]) {
      assert.notEqual(source, original);
      const report = parseLuaToBlocklyState(source).npcImport;
      assert.equal(report.source, source);
      assert.ok(report.issues.some(issue => issue.code === 'UNSUPPORTED_CREATE_STATEMENT'));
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

  it('reports extra effects in a recognized hook and in the module preamble', () => {
    const workspace = new Blockly.Workspace();
    try {
      const state = parseLuaToBlocklyState(sample());
      state.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block = { type: 'npc_give_gravity', fields: { STATE: 'true' } };
      Blockly.serialization.workspaces.load(state, workspace);
      const original = generateWorkspaceLua(workspace, 'gravity');
      const hook = extractGlobalFunctions(original).find(fn => fn.body.includes('return dialogObject:giveGravity'));
      assert.ok(hook);
      for (const [source, code] of [
        [original.replace(hook.rawBody, '\nprint("ADDITIONAL_HOOK_EFFECT")' + hook.rawBody), 'UNREPRESENTED_HOOK_BODY'],
        ['print("ADDITIONAL_MODULE_EFFECT")\n' + original, 'UNSUPPORTED_MODULE_PREAMBLE'],
      ]) {
        const imported = parseLuaToBlocklyState(source);
        assert.equal(imported.npcImport.source, source);
        assert.ok(imported.npcImport.issues.some(issue => issue.code === code), code);
        Blockly.serialization.workspaces.load(imported, workspace);
        assert.throws(() => generateWorkspaceLua(workspace, 'loss'), /IMPORT_CONVERSION_BLOCKED/);
      }
    } finally { workspace.dispose(); }
  });

  it('does not lose an inlined helper that an opaque custom hook also calls', () => {
    const original = sample().replace('-- NPCC_CUSTOM_HOOK_V1\n  return 0', '-- NPCC_CUSTOM_HOOK_V1\n  helper()\n  return 0');
    assert.match(original, /helper\(\)/);
    const source = 'function helper()\n-- intentionally empty\nend\n'
      + original.replace('  factory:setRootEntry(', '  helper()\n  factory:setRootEntry(');
    const imported = parseLuaToBlocklyState(source);
    assert.equal(imported.npcImport.source, source);
    assert.ok(imported.npcImport.issues.some(issue => issue.code === 'UNREPRESENTED_FUNCTION' && issue.text.startsWith('helper:')));
  });

  it('keeps referenced hook names and complete storage implementations in the fidelity boundary', () => {
    const workspace = new Blockly.Workspace();
    try {
      const state = parseLuaToBlocklyState(sample());
      const root = state.blocks.blocks[0];
      root.fields.PROJECT_ID = 'fidelity'; root.fields.MODULE_ID = 'main';
      const choice = root.inputs.CHOICES.block;
      choice.inputs.ACTIONS.block.fields.BODY = 'return gravityHook_true(dialogObject)';
      choice.next = { block: { type: 'npc_choice', fields: { LABEL: 'Gravity' }, inputs: {
        ACTIONS: { block: { type: 'npc_give_gravity', fields: { STATE: 'true' } } },
      } } };
      Blockly.serialization.workspaces.load(state, workspace);
      const original = generateWorkspaceLua(workspace, 'references');
      assert.match(original, /function gravityHook_true\(/);
      assert.deepEqual(parseLuaToBlocklyState(original).npcImport.issues, []);
      const renamed = original.replaceAll('gravityHook_true', 'renamedGravity');
      const report = parseLuaToBlocklyState(renamed).npcImport;
      assert.ok(report.issues.some(issue => issue.code === 'UNREPRESENTED_FUNCTION' && issue.text.startsWith('renamedGravity:')));

      for (const type of ['npc_memory_increment', 'npc_quest_offer_advanced', 'npc_stock_sell', 'npc_check_credits']) {
        choice.inputs.ACTIONS.block = { type };
        delete choice.next;
        Blockly.serialization.workspaces.load(state, workspace);
        const source = generateWorkspaceLua(workspace, type);
        assert.deepEqual(parseLuaToBlocklyState(source).npcImport.issues, [], type);
        const functions = extractGlobalFunctions(source);
        const hooks = functions.filter(fn => fn.parameters.startsWith('dialogObject') && fn.name !== 'create' && !fn.name.startsWith('__npc_result_'));
        assert.ok(hooks.length > 0);
        for (const fn of hooks) {
          const modified = source.slice(0, fn.start) + source.slice(fn.start, fn.end).replace(fn.rawBody, '\nprint("LOST_EFFECT")' + fn.rawBody) + source.slice(fn.end);
          if (type === 'npc_check_credits' || type === 'npc_memory_increment' || type === 'npc_stock_sell') {
            // An explicit typed declaration cannot turn into a custom escape
            // merely by prepending an effect before its metadata comment.
            assert.throws(() => parseLuaToBlocklyState(modified), /ALTERED_(?:TYPED_CONDITION|PERSISTENT_MUTATION|JOURNALED_AUTHORING)_BODY/);
            continue;
          }
          const imported = parseLuaToBlocklyState(modified);
          assert.equal(imported.npcImport.source, modified);
          assert.ok(imported.npcImport.issues.length > 0, type + '/' + fn.name);
        }
        if (type === 'npc_memory_increment') {
          const modified = source.replace('local _dbSchema = "PUBLIC"', 'print("MODULE_INITIALIZATION_EFFECT")\nlocal _dbSchema = "PUBLIC"');
          assert.ok(parseLuaToBlocklyState(modified).npcImport.issues.some(issue => issue.code === 'UNSUPPORTED_MODULE_PREAMBLE'));
        }
      }
    } finally { workspace.dispose(); }
  });

  it('reports an action omitted by reconstruction and restores generator state on failures', () => {
    const source = 'function create(dialogObject, bindings)\nlocal root = luajava.newInstance(TextEntry, "Root", 0)\nfactory:setRootEntry(root)\nend';
    const state = parseLuaToBlocklyState(source);
    const previous = generationContext.state;
    previous.nodeCounter = 917;
    const orphan = { type: 'npc_give_gravity', fields: { STATE: 'true' } };
    const issues = auditLuaFidelity(source, state, extractGlobalFunctions(source), new Map([[orphan, {
      name: 'omitted', body: 'return dialogObject:giveGravity(true)', parameters: [], arguments: [],
    }]]), new Set(), new Set());
    assert.deepEqual(issues, [{ code: 'UNREPRESENTED_HOOK_BODY', statement: 1, text: 'omitted: return dialogObject:giveGravity(true)' }]);
    assert.equal(generationContext.state, previous); assert.equal(generationContext.state.nodeCounter, 917);
    assert.throws(() => createGenerator().processActionBlock({ type: 'npc_say',
      getFieldValue() { throw new Error('inspection failed'); },
    }, null), /inspection failed/);
    assert.equal(generationContext.state, previous); assert.equal(generationContext.state.nodeCounter, 917);
  });

  it('bounds repeated long arguments during lexical fidelity comparison', () => {
    const state = parseLuaToBlocklyState(sample());
    const action = state.blocks.blocks[0].inputs.CHOICES.block.inputs.ACTIONS.block;
    action.fields.BODY = 'local combined = ' + Array(200).fill('part').join(' .. ') + '\nreturn 0';
    action.data = JSON.stringify({ parameterNames: ['part'], hookArguments: ['"' + 'x'.repeat(50000) + '"'] });
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(state, workspace);
      const source = generateWorkspaceLua(workspace, 'bounded');
      assert.ok(source.length < 2 * 1024 * 1024);
      const previous = generationContext.state;
      assert.throws(() => parseLuaToBlocklyState(source), /fidelity work limit/);
      assert.equal(generationContext.state, previous);
      action.fields.BODY = 'local combined = part .. part\nreturn 0';
      Blockly.serialization.workspaces.load(state, workspace);
      assert.deepEqual(parseLuaToBlocklyState(generateWorkspaceLua(workspace, 'bounded-small')).npcImport.issues, []);
    } finally { workspace.dispose(); }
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

  it('renders conversion reports in six locales while retaining inert original diagnostics', () => {
    const workspace = new Blockly.Workspace();
    const dom = new JSDOM('<details id="importConversion"><pre id="importConversionReport"></pre></details>');
    const oldDocument = globalThis.document, oldStorage = globalThis.localStorage;
    try {
      globalThis.document = dom.window.document;
      const original = sample();
      const unsupported = original.replace('  factory:setRootEntry(', '  unknown("<img onerror=bad()>")\n  factory:setRootEntry(');
      for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
        globalThis.localStorage = { getItem: () => locale };
        Blockly.serialization.workspaces.load(parseLuaToBlocklyState(unsupported), workspace);
        showImportConversion(workspace);
        const report = document.getElementById('importConversionReport');
        const record = getImportConversion(workspace);
        assert.equal(report.textContent, t('{count} unrepresented statement(s). Validated Lua export blocked.', { count: 1 }) + '\n'
          + t('{code} [statement {statement}]: {text}', record.issues[0]) + '\n'
          + t('Complete diagnostics and original source are retained in workspace JSON.'));
        assert.match(report.textContent, /UNSUPPORTED_CREATE_STATEMENT/);
        assert.match(report.textContent, /<img onerror=bad\(\)>/);
        assert.equal(report.querySelector('img'), null);
        assert.equal(record.source, unsupported);
        assert.throws(() => generateWorkspaceLua(workspace, 'blocked'), /IMPORT_CONVERSION_BLOCKED/);
        Blockly.serialization.workspaces.load(parseLuaToBlocklyState(original), workspace);
        showImportConversion(workspace);
        assert.equal(report.textContent, t('Original Lua retained. No loss detected by the supported-model checks. This is not a general Lua equivalence guarantee.'));
        assert.equal(getImportConversion(workspace).source, original);
      }
    } finally {
      globalThis.document = oldDocument; globalThis.localStorage = oldStorage;
      dom.window.close(); workspace.dispose();
    }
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
