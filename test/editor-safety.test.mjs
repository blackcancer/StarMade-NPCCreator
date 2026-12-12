/** @fileoverview Editor regressions with real Blockly; native ESM avoids injected TS import interop. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import Blockly from "blockly";
import { IDBFactory } from "fake-indexeddb";
import { createRecoveryStore } from "../ui/src/recoveryStore.js";
import { createEditorRecovery } from "../ui/src/editorRecovery.js";
import { JSDOM } from "jsdom";
import { registerAllBlocks } from "../ui/src/blocks/index.js";
import { compileWorkspace as compileForContext } from "../ui/src/compileWorkspace.js";
import { parseLuaToBlocklyState } from "../ui/src/parser/lua-to-blocks.js";

import { getFailedRecovery, replaceWorkspace, validateWorkspaceState, WORKSPACE_LIMITS } from "../ui/src/workspaceImport.js";
import * as ui from "../ui/src/ui.js";
import { highlight } from '../ui/src/highlight.js';
import { initHelpPanel } from "../ui/src/help.js";
import { merchant } from "../ui/src/examples/merchant.js";
import { crewRecruiter } from "../ui/src/examples/crew_recruiter.js";
import { examples } from "../ui/src/examples/index.js";
import { dailyTrader } from "../ui/src/examples/daily_trader.js";
import { guard } from "../ui/src/examples/guard.js";
import { inventoryQuest } from "../ui/src/examples/inventory_quest.js";
import { questGiver } from "../ui/src/examples/quest_giver.js";
import { localizeWorkspaceState } from "../ui/src/i18n.js";
import { createGenerator } from "../ui/src/generator/core.js";
import { createNpcProject } from '../src/project/NpcProject.ts';
let generationContext = createGenerator();
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}

registerAllBlocks(Blockly);
const rootState = (text = "Imported") => ({ blocks: { languageVersion: 0, blocks: [{ type: "npc_greeting", fields: { TEXT: text } }] } });
const fail = () => {
  throw new Error("injected failure");
};
describe('Owned Blockly load phases', () => {
  it('binds the actual bundled Worker dependency before any job, closing its minified loader cache', function () {
    this.timeout(10000);
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import { build } from 'esbuild';
      import { runInNewContext } from 'node:vm';
      const artifact = await build({ stdin: { resolveDir: process.cwd(), contents:
        'import "./ui/src/projectCaptureWorker.js"; import Blockly from "blockly/core-browser.js"; import {loadWorkspaceSilently} from "./ui/src/workspaceImport.js";' +
        'let calls=0,ordinal=0;globalThis.document={createElement(){return{style:{},getContext(){return{measureText(text){calls++;return{width:text.length}}}}}},body:{appendChild(){}}};' +
        'const measure=()=>{const text={textContent:"bundled_"+(++ordinal),className:{baseVal:"owned"}},before=calls;for(let i=0;i<2;i++)Blockly.utils.dom.getFastTextWidthWithSizeString(text,"12px","normal","sans-serif");return calls-before};' +
        'const check=(actual,expected)=>{if(actual!==expected)throw new Error("BUNDLED_CACHE_OWNERSHIP: "+actual+" !== "+expected)};' +
        'check(measure(),2);const workspace=new Blockly.Workspace(),bad={blocks:{languageVersion:0,blocks:[{type:"bundled_unknown"}]}};' +
        'try{for(let i=0;i<20;i++){let failure=false;try{loadWorkspaceSilently(Blockly,bad,workspace)}catch{failure=true}check(failure,true);check(measure(),2)}' +
        'Blockly.utils.dom.startTextWidthCache();try{try{loadWorkspaceSilently(Blockly,bad,workspace)}catch{}check(measure(),1)}finally{Blockly.utils.dom.stopTextWidthCache()}check(measure(),2)}finally{workspace.dispose()}'
      }, bundle: true, platform: 'browser', format: 'iife', minify: true, write: false });
      runInNewContext(artifact.outputFiles[0].text, { console, setTimeout, clearTimeout });
    `], { cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 8000 });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  });

  it('closes only its own cache on repeated native failures, preserving borrowed cache and event context', function () {
    this.timeout(10000);
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import assert from 'node:assert/strict';
      import Blockly from 'blockly';
      import { JSDOM } from 'jsdom';
      import { loadWorkspaceSilently, bindBundledWorkspaceLoading } from './ui/src/workspaceImport.js';
      const dom = new JSDOM('<body></body>');
      globalThis.window = dom.window; globalThis.document = dom.window.document;
      let calls = 0, ordinal = 0;
      dom.window.HTMLCanvasElement.prototype.getContext = () => ({ measureText(text) { calls++; return { width: text.length }; } });
      const measure = () => {
        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text'); text.textContent = 'owned_' + ++ordinal;
        const before = calls;
        for (let i = 0; i < 2; i++) Blockly.utils.dom.getFastTextWidthWithSizeString(text, '12px', 'normal', 'sans-serif');
        return calls - before;
      };
      assert.equal(measure(), 2);
      for (const provider of [{ ...Blockly, VERSION: 'other' }, { ...Blockly, WorkspaceSvg: undefined },
        { ...Blockly, serialization: { workspaces: { load: 42 } } }]) {
        assert.throws(() => bindBundledWorkspaceLoading(provider), /UNSUPPORTED_BUNDLED_BLOCKLY_LOADER/);
      }
      bindBundledWorkspaceLoading(Blockly); bindBundledWorkspaceLoading(Blockly);
      const workspace = new Blockly.Workspace();
      const bad = { blocks: { languageVersion: 0, blocks: [{ type: 'owned_unknown_type' }] } };
      Blockly.Events.setGroup('borrowed-group'); Blockly.Events.setRecordUndo(true);
      try {
        for (let i = 0; i < 20; i++) {
          assert.throws(() => loadWorkspaceSilently(Blockly, bad, workspace), /Invalid block definition/);
          assert.equal(Blockly.Events.getGroup(), 'borrowed-group'); assert.equal(Blockly.Events.getRecordUndo(), true);
          assert.equal(Blockly.Events.isEnabled(), true);
          assert.equal(measure(), 2, 'native failure must not retain a cache lease');
        }
        Blockly.utils.dom.startTextWidthCache();
        try {
          assert.equal(measure(), 1);
          assert.throws(() => loadWorkspaceSilently(Blockly, bad, workspace), /Invalid block definition/);
          assert.equal(measure(), 1, 'a borrowed cache remains owned by its original caller');
        } finally { Blockly.utils.dom.stopTextWidthCache(); }
        assert.equal(measure(), 2);
        // Unchanged public native serializer semantics, including attributes,
        // priorities and a completed event constructed only after cache close.
        Blockly.Blocks.owned_type = { init() { this.appendDummyInput().appendField('Owned'); } };
        const valid = { blocks: { languageVersion: 0, blocks: [{ type: 'owned_type', id: 'owned-native', data: 'retained', editable: false }] } };
        const reference = new Blockly.Workspace();
        Blockly.serialization.workspaces.load(valid, reference);
        loadWorkspaceSilently(Blockly, valid, workspace);
        assert.deepEqual(Blockly.serialization.workspaces.save(workspace), Blockly.serialization.workspaces.save(reference)); reference.dispose();
        assert.equal(measure(), 2);

        const nativeLoad = Blockly.serialization.workspaces.load;
        let delegated = 0;
        Blockly.serialization.workspaces.load = function () { assert.equal(this, Blockly.serialization.workspaces); delegated++; throw new Error('custom loader refused'); };
        try {
          for (let i = 0; i < 2; i++) assert.throws(() => loadWorkspaceSilently(Blockly, {}, workspace), /custom loader refused/);
        } finally { Blockly.serialization.workspaces.load = nativeLoad; }
        assert.equal(delegated, 2);
        loadWorkspaceSilently({ ...Blockly, VERSION: 'other' }, {}, workspace);
        loadWorkspaceSilently({ ...Blockly, WorkspaceSvg: undefined }, {}, workspace);
        assert.equal(measure(), 2);

        const getAll = Blockly.registry.getAllItems, getEvent = Blockly.Events.get, startCache = Blockly.utils.dom.startTextWidthCache;
        const svg = Object.create(Blockly.WorkspaceSvg.prototype); svg.id = 'owned-svg';
        let trace = [], refused = '';
        svg.setResizesEnabled = value => { trace.push(value); if (refused === String(value)) throw new Error('resize refused ' + value); };
        let serializers;
        Blockly.registry.getAllItems = function (...args) { return args[0] === Blockly.registry.Type.SERIALIZER ? serializers : Reflect.apply(getAll, this, args); };
        try {
          serializers = undefined; loadWorkspaceSilently(Blockly, {}, workspace); assert.equal(measure(), 2);
          serializers = { null: null }; loadWorkspaceSilently(Blockly, { null: {} }, workspace); assert.equal(measure(), 2);
          serializers = {
            low: { priority: 1, clear(target) { assert.equal(target, svg); trace.push('clear-low'); }, load() { trace.push('load-low'); } },
            high: { priority: 2, clear() { trace.push('clear-high'); }, load() { trace.push('load-high'); } },
          };
          Blockly.Events.setGroup('');
          loadWorkspaceSilently(Blockly, { low: {}, high: {} }, svg);
          assert.deepEqual(trace, [false, 'clear-low', 'clear-high', 'load-high', 'load-low', true]);
          assert.equal(Blockly.Events.getGroup(), ''); assert.equal(measure(), 2);
          for (const flag of ['false', 'true']) {
            refused = flag; trace = [];
            assert.throws(() => loadWorkspaceSilently(Blockly, { low: {} }, svg), /resize refused/);
            assert.equal(trace[0], false); assert.equal(trace.at(-1), true); assert.equal(measure(), 2);
          }
          refused = ''; trace = [];
          Blockly.utils.dom.startTextWidthCache = () => { throw new Error('cache acquisition refused'); };
          assert.throws(() => loadWorkspaceSilently(Blockly, {}, svg), /cache acquisition refused/);
          assert.deepEqual(trace, [], 'no resize lease acquired before cache acquisition');
          Blockly.utils.dom.startTextWidthCache = startCache;
          assert.equal(measure(), 2);
          Blockly.Events.get = () => class { constructor() { throw new Error('completion construction refused'); } };
          assert.throws(() => loadWorkspaceSilently(Blockly, {}, svg), /completion construction refused/);
          assert.equal(measure(), 2, 'completion failure must not decrement an already closed cache');
          assert.equal(Blockly.Events.isEnabled(), true);
        } finally {
          Blockly.registry.getAllItems = getAll; Blockly.Events.get = getEvent; Blockly.utils.dom.startTextWidthCache = startCache;
        }
      } finally { workspace.dispose(); dom.window.close(); }
    `], { cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 8000 });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  });
});
describe("Editor safety with Blockly 10.4.3", () => {
  let workspace;
  let dom;
  let restore;
  let readers;
  let accept;
  let confirmations;
  const el = (id) => dom.window.document.getElementById(id);
  const compile = (name) => generateWorkspaceLua(workspace, name);
  function connectAction(root, action) {
    const choice = workspace.newBlock("npc_choice");
    choice.getInput("ACTIONS").connection.connect(action.previousConnection);
    let tail = root.getInputTargetBlock("CHOICES");
    if (!tail) root.getInput("CHOICES").connection.connect(choice.previousConnection);
    else {
      while (tail.getNextBlock()) tail = tail.getNextBlock();
      tail.nextConnection.connect(choice.previousConnection);
    }
    return choice;
  }
  function patch(object, key, value) {
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    Object.defineProperty(object, key, { configurable: true, writable: true, value });
    restore.push(() => {
      if (descriptor) Object.defineProperty(object, key, descriptor);
      else delete object[key];
    });
  }
  class Reader {
    result;
    onload;
    onerror;
    onabort;
    readAsText(file) {
      this.result = file.source;
      readers.push(this);
    }
  }
  function startFile(source, name = "replacement.workspace.json", size = 100) {
    const event = { target: { files: [{ source, name, size }], value: "selected" } };
    ui.onFileLoad(event, Blockly, workspace, compile);
    assert.equal(event.target.value, "");
    return readers.at(-1);
  }
  async function importFile(source, name = "replacement.workspace.json") {
    await startFile(source, name).onload();
  }
  const saved = () => JSON.stringify(Blockly.serialization.workspaces.save(workspace));
  beforeEach(() => {
    restore = [];
    readers = [];
    accept = true;
    confirmations = 0;
    // Blockly shares its event group across workspaces and test suites.
    const group = Blockly.Events.getGroup();
    restore.push(() => Blockly.Events.setGroup(group));
    Blockly.Events.setGroup(false);
    Blockly.Events.disable();
    workspace = new Blockly.Workspace();
    dom = new JSDOM('<input id="scriptName" value="original"><input id="fileInput"><pre id="luaOutput">original output</pre><div id="statusBar">original status</div><div id="recoveryStatus"></div><span id="copyBadge"></span><button class="tab"></button><button class="tab active"></button><section class="tab-content" id="tab-lua"></section><section class="tab-content active" id="tab-help"></section><div id="helpOutput"></div><select id="languageSelect"></select>', { url: "https://editor.invalid/" });
    patch(dom.window, "indexedDB", new IDBFactory());
    patch(globalThis, "window", dom.window);
    patch(globalThis, "document", dom.window.document);
    patch(globalThis, "navigator", dom.window.navigator);
    patch(globalThis, "FileReader", Reader);
    patch(globalThis, "confirm", () => {
      confirmations++;
      return accept;
    });
  });
  afterEach(() => {
    workspace.dispose();
    Blockly.Events.enable();
    for (const undo of restore.reverse()) undo();
    dom.window.close();
  });
  it("throws on absent, disabled and ambiguous roots, including nested greetings", async () => {
    assert.throws(() => compile("empty"), /MISSING_ROOT/);
    const root = workspace.newBlock("npc_greeting");
    root.setEnabled(false);
    assert.throws(() => compile("disabled"), /MISSING_ROOT/);
    root.setEnabled(true);
    assert.match(compile("valid"), /create/);
    workspace.newBlock("npc_cond_greeting");
    assert.throws(() => compile("ambiguous"), /MULTIPLE_ROOTS/);
    workspace.clear();
    const choice = workspace.newBlock("npc_choice");
    const nested = workspace.newBlock("npc_greeting");
    choice.getInput("ACTIONS").connection.connect(nested.previousConnection);
    assert.throws(() => compile("nested"), /MISSING_ROOT/);
    workspace.clear();
    workspace.newBlock("npc_cond_greeting");
    assert.match(compile("conditional"), /condGreetingHook/);
  });
  it("renders honest hire guidance and compiles the free-hire examples with scoped reputation", async () => {
    initHelpPanel("en");
    assert.match(el("helpOutput").textContent, /Free Hire/);
    assert.match(el("helpOutput").textContent, /Nonzero legacy hire prices block export/);
    const english = el("helpOutput").innerHTML;
    initHelpPanel("unknown");
    assert.equal(el("helpOutput").innerHTML, english);
    initHelpPanel("fr");
    assert.match(el("helpOutput").textContent, /Équipage/);
    el("helpOutput").remove();
    initHelpPanel();
    for (const state of [merchant, crewRecruiter]) {
      replaceWorkspace(Blockly, workspace, state, () => true);
      const hires = workspace.getAllBlocks(false).filter(block => block.type === "npc_hire");
      assert.equal(hires.length, 1);
      assert.equal(hires[0].getFieldValue("PRICE"), 0);
      assert.match(compile("free-crew-example"), /hireConverationPartner/);
    }
    assert.match(compile("crew-reputation"), /NPCC_PERSISTENCE_SCOPE_V1 crew_recruiter main/);
    assert.match(compile("crew-reputation"), /_message\[1\] = _text/);
  });
  it("does not reward repeatable crew membership changes and describes the shared refusal code", () => {
    replaceWorkspace(Blockly, workspace, crewRecruiter, () => true);
    const blocks = workspace.getAllBlocks(false);
    assert.equal(blocks.filter(block => block.type === "npc_rep_add").length, 0);
    const hire = blocks.find(block => block.type === "npc_hire");
    assert.equal(hire.getInputTargetBlock("HIRED").type, "npc_send_message");
    assert.equal(hire.getInputTargetBlock("CREW_FULL").getFieldValue("TEXT"), "Your crew is full, or I am already in your team.");
    assert.equal(blocks.filter(block => block.type === "npc_unhire").length, 1);
    assert.equal(blocks.filter(block => block.type === "npc_get_rep").length, 1);
    const spawn = blocks.find(block => block.type === "npc_spawn_crew");
    assert.equal(spawn.getInputTargetBlock("SUCCESS").getFieldValue("TEXT"), "Crew creation requested. Check your crew list.");
  });
  it("collects declarations, subsystems and missing variables from real blocks", async () => {
    const root = workspace.newBlock("npc_greeting");
    root.setFieldValue("fixture", "PROJECT_ID"); root.setFieldValue("main", "MODULE_ID");
    const variable = workspace.newBlock("npc_lua_var");
    variable.setFieldValue("price", "NAME");
    variable.setFieldValue("7", "VALUE");
    assert.match(compile("vars"), /price.*7/);
    const buy = workspace.newBlock("npc_sell_item");
    const ref = workspace.newBlock("npc_var_ref");
    ref.setFieldValue("missing", "NAME");
    buy.getInput("PRICE_VAR").connection.connect(ref.outputConnection);
    connectAction(root, buy);
    assert.throws(() => compile("missing"), /Undefined variable references: missing/);
    ref.setFieldValue("price", "NAME");
    const types = ["npc_sqlite_table", "npc_memory_set", "npc_quest_start", "npc_rep_set", "npc_cooldown_set", "npc_stock_init", "npc_world_set", "npc_flag_set"];
    for (const type of types) {
      const block = workspace.newBlock(type);
      if (type === "npc_stock_init") block.setFieldValue(488, "ITEM_TYPE");
      if (type !== "npc_sqlite_table") connectAction(root, block);
    }
    compile("subsystems");
    assert.equal(generationContext.state.dbTables.size, 1);
    for (const key of ["usesHsqlMemory", "usesQuestTable", "usesReputation", "usesCooldowns", "usesShopStock", "usesWorldState"]) assert.equal(generationContext.state[key], true);
    const get = variable.getFieldValue.bind(variable);
    patch(variable, "getFieldValue", (name) => name === "NAME" ? " " : get(name));
    assert.equal(variable.getFieldValue("VALUE"), "7");
    ref.dispose();
    compile("blank-name");
    assert.equal(generationContext.state.luaVars.length, 0);
    patch(variable, "getFieldValue", (name) => name === "NAME" ? "fallback" : null);
    compile("default-values");
    assert.deepEqual(generationContext.state.luaVars, [{ name: "fallback", mode: "raw", value: "" }]);
    patch(variable, "getFieldValue", () => null);
    compile("missing-name");
    assert.equal(generationContext.state.luaVars.length, 0);
  });
  it("keeps quest and generic memory table dependencies independent", async () => {
    const root = workspace.newBlock("npc_greeting");
    root.setFieldValue("fixture", "PROJECT_ID"); root.setFieldValue("main", "MODULE_ID");
    const memory = workspace.newBlock("npc_memory_set");
    const choice = connectAction(root, memory);
    const memoryLua = compile("memory-only");
    assert.equal(generationContext.state.usesHsqlMemory, true);
    assert.equal(generationContext.state.usesQuestTable, false);
    assert.doesNotMatch(memoryLua, /CREATE CACHED TABLE IF NOT EXISTS \\"NPC_QUESTS\\"/);
    memory.dispose();
    choice.getInput("ACTIONS").connection.connect(workspace.newBlock("npc_quest_start").previousConnection);
    const questLua = compile("quest-only");
    assert.equal(generationContext.state.usesQuestTable, true);
    assert.equal(generationContext.state.usesHsqlMemory, false);
    assert.doesNotMatch(questLua, /CREATE CACHED TABLE IF NOT EXISTS \\"NPC_MEMORY\\"/);
  });
  it("exposes explicit persistent scopes on both greeting types and keeps dialog blocks constructible", async () => {
    for (const type of ["npc_greeting", "npc_cond_greeting", "npc_say", "npc_say_menu", "npc_choice", "npc_goback", "npc_say_value", "npc_confirm"]) {
      const block = workspace.newBlock(type);
      assert.ok(block.getTooltip()); assert.ok(block.previousConnection);
      if (type === "npc_greeting" || type === "npc_cond_greeting") {
        assert.equal(block.getFieldValue("PROJECT_ID"), ""); assert.equal(block.getFieldValue("MODULE_ID"), "");
      }
      block.dispose();
    }
    const root = workspace.newBlock("npc_greeting");
    connectAction(root, workspace.newBlock("npc_memory_set"));
    assert.throws(() => compile("not-a-storage-id"), /INVALID_PERSISTENCE_SCOPE/);
    root.setFieldValue("campaign", "PROJECT_ID"); root.setFieldValue("chapter", "MODULE_ID");
    const lua = compile("renamable-file");
    assert.match(lua, /NPCC_PERSISTENCE_SCOPE_V1 campaign chapter/);
    const state = parseLuaToBlocklyState(lua);
    assert.equal(state.blocks.blocks[0].fields.PROJECT_ID, "campaign");
    assert.equal(state.blocks.blocks[0].fields.MODULE_ID, "chapter");
  });
  it("activates only consumed, enabled persistence blocks and explicit declarations", async () => {
    const root = workspace.newBlock("npc_greeting");
    const actions = ["npc_memory_set", "npc_quest_start", "npc_rep_set", "npc_cooldown_set", "npc_stock_init", "npc_world_set", "npc_flag_set", "npc_quest_reward"];
    for (const type of actions) workspace.newBlock(type);
    workspace.newBlock("npc_cond_quest_status");
    assert.doesNotMatch(compile("floating-drafts"), /jdbc:hsqldb|CREATE CACHED TABLE/);
    const nestedRoot = workspace.newBlock("npc_greeting");
    nestedRoot.setEnabled(false);
    connectAction(nestedRoot, workspace.newBlock("npc_memory_set"));
    const reward = workspace.newBlock("npc_quest_reward");
    reward.setFieldValue("delivery", "QUEST_ID"); reward.setFieldValue("delivery_reward", "OPERATION_ID");
    reward.setFieldValue("guild", "NPC_ID"); reward.setFieldValue("2", "REP_DELTA"); reward.setFieldValue("paid", "FLAG_NAME");
    const disabledChoice = connectAction(root, reward);
    disabledChoice.setEnabled(false);
    const quest = workspace.newBlock("npc_quest_start");
    connectAction(root, quest); quest.setEnabled(false);
    const table = workspace.newBlock("npc_sqlite_table"); table.setEnabled(false);
    const variable = workspace.newBlock("npc_lua_var"); variable.setEnabled(false);
    assert.doesNotMatch(compile("disabled-drafts"), /jdbc:hsqldb|CREATE CACHED TABLE|-- User variables/);
    root.setFieldValue("fixture", "PROJECT_ID"); root.setFieldValue("main", "MODULE_ID");
    disabledChoice.setEnabled(true);
    const lua = compile("reward-dependencies");
    assert.equal(generationContext.state.usesReputation, true); assert.equal(generationContext.state.usesHsqlMemory, true);
    assert.equal(generationContext.state.usesQuestTable, true); assert.equal(generationContext.state.usesQuestEffects, true);
    for (const key of ["usesCooldowns", "usesShopStock", "usesWorldState"]) assert.equal(generationContext.state[key], false);
    assert.match(lua, /CREATE CACHED TABLE IF NOT EXISTS \\"NPC_REPUTATION\\"/);
    assert.match(lua, /CREATE CACHED TABLE IF NOT EXISTS \\"NPC_QUESTS\\"/);
    reward.setFieldValue("0", "REP_DELTA"); reward.setFieldValue("", "FLAG_NAME");
    assert.match(compile("reward-without-optional-effects"), /jdbc:hsqldb/);
    reward.setFieldValue("", "NPC_ID"); reward.setFieldValue("2", "REP_DELTA");
    assert.throws(() => compile("reward-without-reputation-id"), /QUEST_IDENTITY_REQUIRED/);
    reward.setFieldValue("0", "REP_DELTA"); disabledChoice.setEnabled(false);
    table.setEnabled(true);
    assert.match(compile("explicit-table"), /CREATE CACHED TABLE IF NOT EXISTS \\"MY_TABLE\\"/);
    assert.equal(generationContext.state.usesQuestTable, false);
  });
  it("uses nested conditions, rejects disabled expressions and ignores unconsumed successors", async () => {
    const root = workspace.newBlock("npc_greeting");
    root.setFieldValue("fixture", "PROJECT_ID"); root.setFieldValue("main", "MODULE_ID");
    const branch = workspace.newBlock("npc_if_condition"); connectAction(root, branch);
    const and = workspace.newBlock("npc_cond_and"); branch.getInput("COND").connection.connect(and.outputConnection);
    const quest = workspace.newBlock("npc_cond_quest_status"); and.getInput("A").connection.connect(quest.outputConnection);
    const memory = workspace.newBlock("npc_cond_memory_exists"); and.getInput("B").connection.connect(memory.outputConnection);
    compile("nested-conditions");
    assert.equal(generationContext.state.usesQuestTable, true); assert.equal(generationContext.state.usesHsqlMemory, true);
    quest.setEnabled(false);
    assert.throws(() => compile("disabled-expression"), /DISABLED_CONDITION/);
    branch.setEnabled(false);
    assert.doesNotMatch(compile("disabled-condition-parent"), /jdbc:hsqldb/);
    const menu = workspace.newBlock("npc_say_menu"); connectAction(root, menu);
    menu.nextConnection.connect(workspace.newBlock("npc_stock_init").previousConnection);
    // A menu dispatches its choices, not an implicit successor after player interaction.
    assert.doesNotMatch(compile("unconsumed-next"), /CREATE CACHED TABLE IF NOT EXISTS \\"NPC_SHOP_STOCK\\"/);
    assert.equal(generationContext.state.usesShopStock, false); assert.equal(generationContext.state.usesHsqlMemory, false);
  });
  it("requires enabled custom HSQLDB declarations for active readers and writers", async () => {
    const root = workspace.newBlock("npc_greeting");
    root.setFieldValue("fixture", "PROJECT_ID"); root.setFieldValue("main", "MODULE_ID");
    const write = workspace.newBlock("npc_sqlite_set"); connectAction(root, write);
    assert.throws(() => compile("undeclared-table"), /UNDECLARED_PERSISTENCE_TABLE.*quest_state/);
    const table = workspace.newBlock("npc_sqlite_table"); table.setFieldValue("QUEST_STATE", "TABLE");
    assert.match(compile("declared-table"), /CREATE CACHED TABLE IF NOT EXISTS \\"QUEST_STATE\\"/);
    table.setEnabled(false);
    assert.throws(() => compile("disabled-table"), /UNDECLARED_PERSISTENCE_TABLE/);
    write.setEnabled(false);
    assert.doesNotMatch(compile("disabled-writer"), /jdbc:hsqldb/);
    const branch = workspace.newBlock("npc_if_condition"); connectAction(root, branch);
    const read = workspace.newBlock("npc_cond_sqlite_exists"); branch.getInput("COND").connection.connect(read.outputConnection);
    assert.throws(() => compile("undeclared-reader"), /UNDECLARED_PERSISTENCE_TABLE/);
    table.setEnabled(true);
    assert.match(compile("declared-reader"), /_dbHasPlayerRow/);
  });
  it("rejects duplicate and reserved custom-table names, including case aliases", async () => {
    const root = workspace.newBlock("npc_greeting");
    root.setFieldValue("fixture", "PROJECT_ID"); root.setFieldValue("main", "MODULE_ID");
    const first = workspace.newBlock("npc_sqlite_table"); first.setFieldValue("custom", "TABLE");
    const second = workspace.newBlock("npc_sqlite_table"); second.setFieldValue("CUSTOM", "TABLE");
    assert.throws(() => compile("duplicate"), /DUPLICATE_PERSISTENCE_TABLE/);
    second.setEnabled(false);
    assert.match(compile("single"), /CREATE CACHED TABLE/);
    first.setFieldValue("npc_memory", "TABLE");
    assert.throws(() => compile("reserved"), /RESERVED_PERSISTENCE_TABLE/);
  });
  it("keeps help selected, renders errors and never copies or downloads invalid Lua", async () => {
    assert.equal(ui.generateAndShow(compile), false);
    assert.match(el("luaOutput").textContent, /MISSING_ROOT/);
    assert.equal(ui.downloadLua(compile), false);
    assert.equal(await ui.copyLua(compile), false);
    workspace.newBlock("npc_greeting");
    assert.equal(ui.generateAndShow(compile), true);
    assert.equal(el("tab-help").classList.contains("active"), true);
    dom.window._npcState = {};
    assert.equal(ui.generateAndShow(compile), true);
    dom.window._npcState = generationContext.state;
    assert.equal(ui.generateAndShow(compile), true);
    assert.match(el("statusBar").textContent, /1 nodes, 0 hooks/);
    ui.showTab("lua");
    assert.equal(el("tab-lua").classList.contains("active"), true);
    ui.showTab("help");
    assert.equal(el("tab-help").classList.contains("active"), true);
    workspace.clear();
    ui.generateAndShow(compile);
    assert.match(el("luaOutput").textContent, /MISSING_ROOT/);
  });
  it('publishes complete Lua only after owned rendering phases, retaining current user scroll and propagating scheduler refusal', async () => {
    const output = el('luaOutput'), before = 'return "before"';
    ui.generateAndShow(() => before); let active = true, tasks = 0, calls = 0;
    const generate = () => { calls++; return 'return "after <script>"'; };
    assert.equal(await ui.generateAndShowAsync(generate, { nodes: 2, hooks: 1 }, {
      current: () => active, yieldTask: async () => {
        tasks++; assert.equal(output.textContent, before); output.scrollTop = 42; output.scrollLeft = 7;
      },
    }), true);
    assert.equal(tasks, 2); assert.equal(calls, 1); assert.equal(output.textContent, 'return "after <script>"');
    assert.equal(output.scrollTop, 42); assert.equal(output.scrollLeft, 7); assert.equal(output.querySelector('script'), null);
    const published = output.innerHTML;
    active = false; assert.equal(await ui.generateAndShowAsync(generate, undefined, { current: () => active, yieldTask: assert.fail }), false);
    for (const retireAfter of [1, 2]) {
      active = true; tasks = 0;
      assert.equal(await ui.generateAndShowAsync(generate, undefined, { current: () => active, yieldTask: async () => {
        if (++tasks === retireAfter) active = false;
      } }), false);
    }
    assert.equal(output.innerHTML, published); assert.equal(calls, 1);
    active = true; const error = new Error('Render task refused');
    await assert.rejects(ui.generateAndShowAsync(generate, undefined, { current: () => active,
      yieldTask: async () => { throw error; } }), candidate => candidate === error);
    assert.equal(output.innerHTML, published);
    assert.equal(await ui.generateAndShowAsync(() => { throw new Error('Compiler refused'); }, undefined,
      { current: () => true, yieldTask: async () => {} }), false);
    assert.match(output.textContent, /Compiler refused/);
  });
  it('preserves unchanged highlighted prefix and suffix nodes through complete Lua edits', () => {
    const output = el('luaOutput');
    const first = 'local first = 1\nreturn "before" .. 2\nend';
    const next = 'local first = 1\nreturn "after <script>&" .. 2\nend';
    assert.equal(ui.generateAndShow(() => first), true);
    const prefix = output.firstChild, suffix = output.lastChild, oldString = output.querySelector('.str');
    assert.equal(ui.generateAndShow(() => next), true);
    assert.equal(output.textContent, next); assert.equal(output.querySelector('script'), null);
    const reference = dom.window.document.createElement('pre'); reference.innerHTML = highlight(next);
    assert.equal(output.innerHTML, reference.innerHTML, 'Complete highlighting remains identical to the existing colorizer');
    assert.equal(output.firstChild, prefix); assert.equal(output.lastChild, suffix);
    assert.notEqual(output.querySelector('.str'), oldString);
    const string = output.querySelector('.str');
    assert.equal(ui.generateAndShow(() => next), true); assert.equal(output.querySelector('.str'), string);
    const append = next + '\nreturn 3'; assert.equal(ui.generateAndShow(() => append), true);
    assert.equal(output.firstChild, prefix); assert.equal(output.textContent, append);
    assert.equal(ui.generateAndShow(() => next), true); assert.equal(output.textContent, next);
    assert.equal(ui.generateAndShow(() => ''), true); assert.equal(output.childNodes.length, 0);
    assert.equal(ui.generateAndShow(() => 'return 9'), true); assert.equal(output.textContent, 'return 9');
  });
  it("checks both clipboard paths, refusal and cleanup without false success", async () => {
    el("scriptName").value = "";
    let copied = "";
    let fallbackCalls = 0;
    patch(globalThis, "setTimeout", (callback) => {
      callback();
      return 0;
    });
    patch(dom.window.navigator, "clipboard", { writeText: async (text) => {
      copied = text;
    } });
    assert.equal(await ui.copyLua((name) => name), true);
    assert.equal(copied, "my-npc");
    assert.match(el("statusBar").textContent, /copied to clipboard/);
    assert.equal(el("copyBadge").style.display, "none");
    patch(dom.window.navigator, "clipboard", void 0);
    patch(dom.window.document, "execCommand", () => {
      fallbackCalls++;
      return true;
    });
    assert.equal(await ui.copyLua(() => "fallback"), true);
    assert.equal(fallbackCalls, 1);
    assert.match(el("statusBar").textContent, /fallback/);
    patch(dom.window.navigator, "clipboard", { writeText: fail });
    patch(dom.window.document, "execCommand", () => false);
    assert.equal(await ui.copyLua(() => "refused"), false);
    assert.match(el("statusBar").textContent, /CLIPBOARD_FAILED/);
    patch(dom.window.document, "execCommand", fail);
    assert.equal(await ui.copyLua(() => "throws"), false);
    assert.equal(dom.window.document.querySelectorAll("textarea").length, 0);
  });
  it("downloads the validated name and always releases object URLs", async () => {
    let blob;
    let revoked = "";
    let name = "";
    patch(URL, "createObjectURL", (value) => {
      blob = value;
      return "blob:fixture";
    });
    patch(URL, "revokeObjectURL", (url) => {
      revoked = url;
    });
    patch(dom.window.HTMLAnchorElement.prototype, "click", function() {
      name = this.download;
    });
    workspace.newBlock("npc_greeting");
    assert.equal(ui.downloadLua(compile), true);
    assert.equal(name, "original.lua");
    assert.match(await blob.text(), /original/);
    assert.equal(revoked, "blob:fixture");
    assert.equal(ui.exportWorkspace(Blockly, workspace), true);
    assert.equal(name, "original.workspace.json");
    assert.equal(await blob.text(), JSON.stringify(JSON.parse(saved()), null, 2));
    patch(dom.window.HTMLAnchorElement.prototype, "click", fail);
    assert.equal(ui.downloadLua(compile), false);
    assert.equal(revoked, "blob:fixture");
    assert.equal(ui.exportWorkspace(Blockly, workspace), false);
    patch(URL, "createObjectURL", fail);
    assert.equal(ui.downloadLua(compile), false);
    let clicks = 0;
    patch(el("fileInput"), "click", () => {
      clicks++;
    });
    ui.triggerImportInput();
    assert.equal(clicks, 1);
  });
  it("preserves state, name, output and undo/redo on invalid or cancelled replacement", async () => {
    const root = workspace.newBlock("npc_greeting");
    const undo = new Blockly.Events.BlockChange(root, "field", "TEXT", "Before", "After");
    workspace.getUndoStack().push(undo);
    workspace.getRedoStack().push(undo);
    const before = saved();
    await importFile("{");
    assert.match(el("statusBar").textContent, /Error/);
    await importFile("arbitrary Lua that must not execute", "unsafe.lua");
    assert.match(el("statusBar").textContent, /Error/);
    await importFile(JSON.stringify({ blocks: { blocks: [{ type: "unknown_block" }] } }));
    assert.match(el("statusBar").textContent, /unknown_block/);
    assert.equal(confirmations, 0);
    const status = el("statusBar").textContent;
    accept = false;
    assert.equal(replaceWorkspace(Blockly, workspace, rootState(), () => false), false);
    await importFile(JSON.stringify(rootState()));
    assert.equal(confirmations, 1);
    assert.equal(saved(), before);
    assert.equal(el("scriptName").value, "original");
    assert.equal(el("luaOutput").textContent, "original output");
    assert.equal(el("statusBar").textContent, status);
    assert.deepEqual(workspace.getUndoStack(), [undo]);
    assert.deepEqual(workspace.getRedoStack(), [undo]);
  });
  it("restores a commit-time failure and keeps real undo usable", async () => {
    const root = workspace.newBlock("npc_greeting");
    root.setFieldValue("After", "TEXT");
    const undo = new Blockly.Events.BlockChange(root, "field", "TEXT", "Before", "After");
    workspace.getUndoStack().push(undo);
    const before = saved();
    const load = Blockly.serialization.workspaces.load;
    let failures = 0;
    patch(Blockly.serialization.workspaces, "load", (state, target) => {
      if (target === workspace && failures++ === 0) {
        target.clear();
        throw new Error("render failure");
      }
      return load(state, target);
    });
    assert.throws(() => replaceWorkspace(Blockly, workspace, rootState(), () => true), /render failure/);
    assert.equal(saved(), before);
    assert.equal(getFailedRecovery(workspace), void 0);
    assert.equal(Blockly.Events.getGroup(), "");
    assert.equal(Blockly.Events.getRecordUndo(), true);
    assert.deepEqual(workspace.getUndoStack(), [undo]);
    workspace.undo(false);
    assert.equal(workspace.getBlockById(root.id).getFieldValue("TEXT"), "Before");
  });
  it("retains an exportable emergency snapshot if rollback also fails", async () => {
    workspace.newBlock("npc_greeting");
    const before = saved();
    const load = Blockly.serialization.workspaces.load;
    patch(Blockly.serialization.workspaces, "load", (state, target) => {
      if (target === workspace) {
        target.clear();
        throw new Error("render failed twice");
      }
      return load(state, target);
    });
    assert.throws(() => replaceWorkspace(Blockly, workspace, rootState(), () => true), /WORKSPACE_RECOVERY_FAILED/);
    assert.equal(JSON.stringify(getFailedRecovery(workspace)), before);
    assert.throws(() => replaceWorkspace(Blockly, workspace, rootState(), () => true), /WORKSPACE_RECOVERY_REQUIRED/);
    assert.throws(() => compile("partial"), /WORKSPACE_RECOVERY_REQUIRED/);
    let blob;
    patch(URL, "createObjectURL", (value) => {
      blob = value;
      return "blob:recovery";
    });
    patch(URL, "revokeObjectURL", () => void 0);
    patch(dom.window.HTMLAnchorElement.prototype, "click", () => void 0);
    assert.equal(ui.exportWorkspace(Blockly, workspace), true);
    assert.deepEqual(JSON.parse(await blob.text()), JSON.parse(before));
  });
  it("imports JSON/Lua with the right name and keeps generation failures visible", async () => {
    await importFile(JSON.stringify(rootState()));
    assert.equal(el("scriptName").value, "replacement");
    assert.match(el("luaOutput").textContent, /replacement/);
    assert.match(el("statusBar").textContent, /Workspace imported/);
    const lua = compile("roundtrip");
    await importFile(lua, "again.LUA");
    assert.equal(el("scriptName").value, "again");
    assert.match(el("statusBar").textContent, /Lua imported/);
    await importFile("{}", ".json");
    assert.equal(el("scriptName").value, "again");
    assert.match(el("statusBar").textContent, /MISSING_ROOT/);
    assert.equal(ui.downloadLua(compile), false);
    assert.equal(workspace.getUndoStack().length, 0);
    assert.equal(workspace.getRedoStack().length, 0);
  });
  it("bounds input and preserves work on read failure, abort, wrong type and invalid results", async () => {
    const event = { target: { files: [], value: "unchanged" } };
    ui.onFileLoad(event, Blockly, workspace, compile);
    assert.equal(event.target.value, "unchanged");
    startFile("", "large.lua", WORKSPACE_LIMITS.bytes + 1);
    assert.match(el("statusBar").textContent, /IMPORT_LIMIT/);
    startFile("", "wrong.txt");
    assert.match(el("statusBar").textContent, /IMPORT_TYPE/);
    const reader = startFile("{}");
    reader.onerror();
    assert.match(el("statusBar").textContent, /IMPORT_READ_FAILED/);
    reader.onabort();
    assert.match(el("statusBar").textContent, /IMPORT_READ_FAILED/);
    await importFile(null);
    assert.match(el("statusBar").textContent, /IMPORT_LIMIT/);
    await importFile("x".repeat(WORKSPACE_LIMITS.bytes + 1));
    assert.match(el("statusBar").textContent, /IMPORT_LIMIT/);
    patch(Reader.prototype, "readAsText", fail);
    startFile("{}");
    assert.match(el("statusBar").textContent, /injected failure/);
  });
  it("prevents obsolete reads from overwriting newer edits, names, clears or imports", async () => {
    const source = JSON.stringify(rootState());
    let old = startFile(source);
    workspace.newBlock("npc_greeting");
    await old.onload();
    assert.match(el("statusBar").textContent, /IMPORT_STALE/);
    old = startFile(source);
    el("scriptName").value = "edited";
    await old.onload();
    assert.match(el("statusBar").textContent, /IMPORT_STALE/);
    old = startFile(source);
    await importFile(source, "new.json");
    const success = el("statusBar").textContent;
    await old.onload();
    old.onerror();
    assert.equal(el("statusBar").textContent, success);
    old = startFile(source);
    assert.equal(await ui.clearWorkspace(Blockly, workspace), true);
    await old.onload();
    assert.equal(workspace.getAllBlocks(false).length, 0);
    assert.equal(el("luaOutput").textContent, "-- Workspace cleared.");
  });
  it("protects example loading and cancelled clear without switching help", async () => {
    workspace.newBlock("npc_greeting");
    const before = saved();
    accept = false;
    assert.equal(await ui.clearWorkspace(Blockly, workspace), false);
    assert.equal(saved(), before);
    assert.equal(el("luaOutput").textContent, "original output");
    assert.equal(el("statusBar").textContent, "original status");
    assert.equal(await ui.loadExample("welcome_kiosk", Blockly, workspace, compile), false);
    assert.equal(saved(), before);
    assert.equal(await ui.loadExample("not-an-example", Blockly, workspace, compile), false);
    assert.equal(saved(), before);
    assert.match(el("statusBar").textContent, /UNKNOWN_EXAMPLE/);
    accept = true;
    const old = startFile("{}");
    assert.equal(await ui.loadExample("welcome_kiosk", Blockly, workspace, compile), true);
    const example = saved();
    await old.onload();
    assert.equal(saved(), example);
    assert.equal(el("tab-help").classList.contains("active"), true);
  });
  for (const locale of ["en", "fr"]) {
    it(`compiles every shipped example without discarded fields (${locale})`, async () => {
      patch(globalThis, "navigator", { language: locale });
      const warnings = [];
      patch(console, "warn", warnings.push.bind(warnings));
      for (const [name, source] of Object.entries({ ...examples, merchant, daily_trader: dailyTrader,
        guard, inventory_quest: inventoryQuest, quest_giver: questGiver })) {
        const state = localizeWorkspaceState(source);
        const fields = state.blocks.blocks[0].fields;
        assert.match(fields.PROJECT_ID, /^[a-z0-9][a-z0-9_]{0,47}$/, name);
        assert.equal(fields.MODULE_ID, "main", name);
        workspace.clear();
        Blockly.serialization.workspaces.load(state, workspace);
        assert.match(compile(name), /function create\(/, name);
        assert.deepEqual(warnings, [], name);
      }
      for (const name of Object.keys(examples)) {
        assert.equal(await ui.loadExample(name, Blockly, workspace, compile), true, name);
        assert.match(el("luaOutput").textContent, /function create\(/, name);
      }
    });
  }
  it("commits the daily purchase cooldown inside the sale, with connected failure paths", () => {
    Blockly.serialization.workspaces.load(dailyTrader, workspace);
    assert.equal(workspace.getTopBlocks(false).length, 1);
    const root = workspace.getTopBlocks(false)[0];
    const choice = root.getInputTargetBlock("CHOICES");
    const check = choice.getInputTargetBlock("ACTIONS");
    assert.equal(check.type, "npc_check_cooldown");
    assert.equal(check.getFieldValue("ACTION_ID"), "daily_deal");
    assert.equal(check.getFieldValue("STATE"), "expired");
    const stock = check.getInputTargetBlock("THEN");
    assert.equal(stock.type, "npc_stock_init");
    assert.equal(stock.getFieldValue("SHOP_ID"), "daily_trader_stock");
    assert.equal(stock.getFieldValue("ITEM_TYPE"), 488);
    assert.equal(stock.getFieldValue("QTY"), 10);
    const sale = stock.getNextBlock();
    assert.equal(sale.type, "npc_stock_sell");
    assert.equal(sale.getFieldValue("SHOP_ID"), "daily_trader_stock");
    assert.equal(sale.getFieldValue("ITEM_TYPE"), 488);
    assert.equal(sale.getFieldValue("PRICE"), 500);
    assert.equal(sale.getFieldValue("COUNT"), 1);
    assert.equal(sale.getFieldValue("COOLDOWN_ID"), "daily_deal");
    assert.equal(sale.getFieldValue("COOLDOWN_SEC"), 86400);
    assert.equal(sale.getInputTargetBlock("SOLD").type, "npc_say");
    const failure = sale.getInputTargetBlock("FAIL");
    assert.equal(failure.type, "npc_say");
    assert.equal(failure.getNextBlock(), null);
    assert.equal(check.getInputTargetBlock("ELSE").type, "npc_say");
    assert.equal(workspace.getBlocksByType("npc_cooldown_set", false).length, 0);
    assert.match(compile("daily_trader"), /function create\(/);
  });
  it("uses player identity for greetings and NPC identity for introductions in shipped examples", () => {
    const greetings = [
      [examples.welcome_kiosk, "Welcome to {faction}, {entity}! I am {name}, your station guide."],
      [crewRecruiter, "Greetings, {entity}! I'm {name}, crew recruitment officer for {faction}."],
      [examples.delivery_quest, "Greetings {entity}! I'm {name}, guild quartermaster."],
      [merchant, "Greetings {entity}! I'm {name} of {faction}."],
      [questGiver, "Greetings {entity}! I have a mission for you."],
      [inventoryQuest, "Greetings {entity}! Do you have the ore samples I requested?"],
      [examples.reputation_shop, "Welcome, {entity}. My wares are reserved for trusted members of {faction}."],
    ];
    for (const [source, expected] of greetings) {
      workspace.clear();
      Blockly.serialization.workspaces.load(source, workspace);
      assert.equal(workspace.getTopBlocks(false)[0].getFieldValue("TEXT"), expected);
      assert.match(compile("identity"), /dialogObject:getEntity\(\):getName\(\)/);
    }
    assert.match(JSON.stringify(examples.reputation_shop), /Excellent standing, \{entity\}/);
    assert.match(JSON.stringify(examples.guild_faction_hub), /Welcome back, Commander \{entity\}/);
  });
  it("requires destination and ore handover before advancing the delivery example", () => {
    Blockly.serialization.workspaces.load(examples.delivery_quest, workspace);
    const root = workspace.getTopBlocks(false)[0];
    const offerChoice = root.getInputTargetBlock("CHOICES");
    const offer = offerChoice.getInputTargetBlock("ACTIONS");
    assert.equal(offer.getFieldValue("STEP"), 1);
    assert.equal(offer.getInputTargetBlock("ACCEPTED").getNextBlock(), null);
    const active = offerChoice.getNextBlock().getInputTargetBlock("ACTIONS");
    assert.equal(active.getFieldValue("STATUS"), "active");
    const delivered = active.getInputTargetBlock("THEN");
    assert.equal(delivered.getFieldValue("STEP"), 2);
    const sector = delivered.getInputTargetBlock("ELSE");
    assert.equal(sector.type, "npc_check_custom_condition");
    assert.match(sector.getFieldValue("EXPR"), /getCurrentSector\(\)\.x == 1/);
    assert.match(sector.getFieldValue("EXPR"), /getCurrentSector\(\)\.y == 2/);
    assert.match(sector.getFieldValue("EXPR"), /getCurrentSector\(\)\.z == 3/);
    assert.equal(sector.getInputTargetBlock("ELSE").type, "npc_say");
    const take = sector.getInputTargetBlock("THEN");
    assert.equal(take.type, "npc_take_item");
    assert.equal(take.getFieldValue("ITEM_TYPE"), 488);
    assert.equal(take.getFieldValue("COUNT"), 3);
    assert.equal(take.getFieldValue("QUEST_ID"), "guild_delivery");
    assert.equal(take.getFieldValue("OPERATION_ID"), "ore_handover");
    assert.equal(take.getFieldValue("STEP"), 2);
    assert.equal(take.getInputTargetBlock("ELSE").type, "npc_say");
    const advance = take.getInputTargetBlock("THEN");
    assert.equal(advance.type, "npc_quest_complete");
    assert.equal(delivered.getInputTargetBlock("THEN").type, "npc_quest_complete");
    assert.doesNotMatch(compile("delivery"), /getCurrentSectorId\(\)/);
  });
  it("refunds a refused toll activation and never claims a queued gate is already open", () => {
    Blockly.serialization.workspaces.load(examples.toll_booth, workspace);
    const gate = workspace.getBlocksByType('npc_paid_activate', false)[0];
    assert.equal(gate.getFieldValue('STATE'), 'false', 'native DoorUnit opening requests inactive');
    assert.match(compile('toll-door'), /Plex Door \(block 122\)/);
    assert.equal(gate.getFieldValue('PRICE'), 5000);
    assert.equal(workspace.getBlocksByType('npc_give_credits', false).length, 0,
      'debit/refund must belong to the journaled operation, not separate hooks');
    assert.equal(gate.getInputTargetBlock('SUCCESS').getFieldValue('TEXT'), 'Activation confirmed.');
    assert.equal(gate.getInputTargetBlock('REFUSED').getFieldValue('TEXT'),
      "The activation request failed. Your 5 000 credits have been refunded.");
    assert.match(compile('toll-paid'), /return _paidBlockActivation\(dialogObject, \(\.\.\.\), 5000, 10, 0, 5, false\)/);
    assert.doesNotMatch(compile("toll"), /Gate open\. You may proceed\./);
  });
  it("retries the same delivery loyalty operation when reopening a completed quest", () => {
    Blockly.serialization.workspaces.load(examples.delivery_quest, workspace);
    const offer = workspace.getBlocksByType("npc_quest_offer_advanced", false)[0];
    const retry = offer.getInputTargetBlock("ALREADY_COMPLETE");
    assert.equal(retry.type, "npc_quest_reward");
    assert.equal(retry.getFieldValue("QUEST_ID"), "guild_delivery");
    assert.equal(retry.getFieldValue("OPERATION_ID"), "loyalty_reward");
    assert.equal(retry.getFieldValue("CREDITS"), 0);
    assert.equal(retry.getFieldValue("REP_DELTA"), 15);
    assert.equal(retry.getFieldValue("FLAG_NAME"), "delivery_done");
    assert.equal(retry.getNextBlock().type, "npc_say");
    for (const reward of workspace.getBlocksByType("npc_quest_reward", false)) {
      assert.equal(reward.getFieldValue("OPERATION_ID"), "loyalty_reward");
      assert.equal(reward.getFieldValue("NPC_ID"), "trading_guild");
      assert.equal(reward.getFieldValue("REP_DELTA"), 15);
    }
    assert.match(compile("delivery-loyalty-retry"), /"loyalty_reward", false, 0, 0, 0/);
  });
  it("connects shop initialization and protects restocking with a real admin condition", () => {
    Blockly.serialization.workspaces.load(examples.reputation_shop, workspace);
    assert.equal(workspace.getTopBlocks(false).length, 1);
    const permission = workspace.getTopBlocks(false)[0].getInputTargetBlock("CHOICES")
      .getInputTargetBlock("ACTIONS");
    const cannon = permission.getInputTargetBlock("THEN");
    const shield = cannon.getNextBlock();
    assert.equal(cannon.type, "npc_stock_init");
    assert.equal(cannon.getFieldValue("ITEM_TYPE"), 6);
    assert.equal(cannon.getFieldValue("QTY"), 5);
    assert.equal(shield.type, "npc_stock_init");
    assert.equal(shield.getFieldValue("ITEM_TYPE"), 3);
    assert.equal(shield.getFieldValue("QTY"), 2);
    const menu = shield.getNextBlock();
    assert.equal(menu.type, "npc_say_menu");
    const restock = menu.getInputTargetBlock("CHOICES").getNextBlock().getNextBlock()
      .getInputTargetBlock("ACTIONS");
    assert.equal(restock.type, "npc_check_custom_condition");
    assert.match(restock.getFieldValue("EXPR"), /not .*getAdmins\(\):isEmpty\(\).*:isAdmin\(\)/);
    assert.equal(restock.getInputTargetBlock("THEN").type, "npc_stock_add");
    assert.equal(restock.getInputTargetBlock("ELSE").type, "npc_say");
    const lua = compile("shop");
    assert.match(lua, /_stockInit\("guild_shop", 6, 5\)/);
    assert.match(lua, /NPCC_PERSISTENT_ACTION_V1.*"kind":"stock-initialize"/);
  });
  it("makes the guild sample report attainable only with its sector and sample checks", () => {
    Blockly.serialization.workspaces.load(examples.guild_faction_hub, workspace);
    const offer = workspace.getBlocksByType("npc_quest_offer_advanced", false)[0];
    assert.equal(offer.getFieldValue("QUEST_ID"), "ore_survey");
    const step = offer.getInputTargetBlock("ALREADY_ACTIVE");
    assert.equal(step.getFieldValue("STEP"), 2);
    assert.equal(step.getInputTargetBlock("THEN").type, "npc_quest_complete");
    const sector = step.getInputTargetBlock("ELSE");
    assert.equal(sector.type, "npc_check_custom_condition");
    assert.match(sector.getFieldValue("EXPR"), /getCurrentSector\(\)\.x == 1/);
    assert.match(sector.getFieldValue("EXPR"), /getCurrentSector\(\)\.y == 2/);
    assert.match(sector.getFieldValue("EXPR"), /getCurrentSector\(\)\.z == 4/);
    const sample = sector.getInputTargetBlock("THEN");
    assert.equal(sample.type, "npc_check_inventory");
    assert.equal(sample.getFieldValue("ITEM_TYPE"), 488);
    assert.equal(sample.getFieldValue("COUNT"), 1);
    const advance = sample.getInputTargetBlock("THEN");
    assert.equal(advance.type, "npc_quest_set_step");
    assert.equal(advance.getFieldValue("STEP"), 2);
    assert.equal(sample.getInputTargetBlock("ELSE").type, "npc_say");
    assert.equal(sector.getInputTargetBlock("ELSE").type, "npc_say");
    assert.match(compile("guild"), /getCurrentSector\(\)\.x == 1 and dialogObject:getEntity\(\):getCurrentSector\(\)\.y == 2 and dialogObject:getEntity\(\):getCurrentSector\(\)\.z == 4/);
    assert.doesNotMatch(compile("guild"), /getCurrentSectorId\(\)/);
  });
  it("rejects malformed, recursive, deep and oversized workspaces before Blockly loading", async () => {
    for (const value of [null, "text", []]) assert.throws(() => validateWorkspaceState(Blockly, value), /INVALID_WORKSPACE/);
    assert.throws(() => validateWorkspaceState(Blockly, { ignored: {} }), /UNSUPPORTED_WORKSPACE_SECTION/);
    for (const blocks of [null, "text", [], {}]) assert.throws(() => validateWorkspaceState(Blockly, { blocks }), /INVALID_WORKSPACE/);
    assert.throws(() => validateWorkspaceState(Blockly, { blocks: { blocks: [], languageVersion: 1 } }), /UNSUPPORTED_WORKSPACE_VERSION/);
    const cycle = { blocks: { blocks: [] } };
    cycle.blocks.loop = cycle;
    assert.throws(() => validateWorkspaceState(Blockly, cycle), /RECURSIVE_WORKSPACE/);
    const state = { blocks: { blocks: [] } };
    let cursor = state.blocks;
    for (let depth = 1; depth < WORKSPACE_LIMITS.depth; depth++) cursor = cursor.child = {};
    validateWorkspaceState(Blockly, state);
    cursor.child = {};
    assert.throws(() => validateWorkspaceState(Blockly, state), /WORKSPACE_LIMIT/);
    const objects = { blocks: { blocks: Array.from({ length: WORKSPACE_LIMITS.objects - 3 }, () => ({})) } };
    validateWorkspaceState(Blockly, objects);
    objects.blocks.blocks.push({});
    assert.throws(() => validateWorkspaceState(Blockly, objects), /WORKSPACE_LIMIT/);
    const bytes = { blocks: { blocks: [], extra: "x".repeat(WORKSPACE_LIMITS.bytes - 35) } };
    validateWorkspaceState(Blockly, bytes);
    bytes.blocks.extra += "x";
    assert.throws(() => validateWorkspaceState(Blockly, bytes), /WORKSPACE_LIMIT/);
  });
  it("keeps asynchronous checkpoint races from overwriting edits or newer replacements", async () => {
    workspace.newBlock("npc_greeting");
    const releases = [];
    ui.configureRecovery(workspace, { beforeReplace: () => new Promise(resolve => releases.push(resolve)), save: async () => {} });
    let pending = startFile(JSON.stringify(rootState("Incoming"))).onload();
    el("scriptName").value = "Changed during checkpoint";
    releases.shift()(); await pending;
    assert.match(el("statusBar").textContent, /IMPORT_STALE/);
    pending = startFile(JSON.stringify(rootState("Old read"))).onload();
    startFile(JSON.stringify(rootState("New read")));
    releases.shift()(); await pending;
    assert.match(el("statusBar").textContent, /IMPORT_STALE/);
    pending = ui.loadExample("welcome_kiosk", Blockly, workspace, compile);
    const newer = ui.loadExample("welcome_kiosk", Blockly, workspace, compile);
    releases.shift()(); assert.equal(await pending, false);
    assert.match(el("statusBar").textContent, /IMPORT_STALE/);
    releases.shift()(); assert.equal(await newer, true);
  });
  it("retains durable backups, reports post-commit save faults and exports saved raw recovery", async () => {
    const real = createRecoveryStore(new IDBFactory()); let writes = 0;
    const store = { ...real, write: (...args) => { writes++; if (writes >= 2) throw new Error("quota fault"); return real.write(...args); } };
    const manager = createEditorRecovery({ Blockly, workspace, store,
      getName: () => el("scriptName").value, setName: name => { el("scriptName").value = name; },
      report: message => { el("recoveryStatus").textContent = message; } });
    ui.configureRecovery(workspace, manager); await manager.start();
    Blockly.serialization.workspaces.load(rootState("Original draft"), workspace);
    const before = saved();
    await importFile(JSON.stringify(rootState("Committed but unsaved")));
    assert.match(el("luaOutput").textContent, /Committed but unsaved/);
    assert.match(el("statusBar").textContent, /Workspace imported/);
    assert.match(el("recoveryStatus").textContent, /quota fault/);
    assert.deepEqual(JSON.parse((await real.read()).previous).state, JSON.parse(before));
    assert.equal(await ui.clearWorkspace(Blockly, workspace), false);
    assert.match(el("luaOutput").textContent, /Committed but unsaved/);
    assert.equal(await ui.restoreWorkspace(workspace, false, compile), false);
    assert.match(el("statusBar").textContent, /quota fault/);
    writes = -10; accept = false;
    assert.equal(await ui.restoreWorkspace(workspace, true, compile), false);
    accept = true; assert.equal(await ui.restoreWorkspace(workspace, true, compile), true);
    assert.match(el("luaOutput").textContent, /Original draft/);
    let blob, filename;
    patch(URL, "createObjectURL", value => { blob = value; return "blob:saved-recovery"; });
    patch(URL, "revokeObjectURL", () => {});
    patch(dom.window.HTMLAnchorElement.prototype, "click", function() { filename = this.download; });
    assert.equal(await ui.exportSavedRecovery(workspace), true);
    assert.equal(filename, "npc-editor-recovery.json");
    assert.deepEqual(JSON.parse(await blob.text()), await real.read());
    ui.configureRecovery(workspace, { exportSaved: async () => undefined });
    assert.equal(await ui.exportSavedRecovery(workspace), false);
    assert.match(el("statusBar").textContent, /RECOVERY_EMPTY/);
  });
  it("wires actual entry-point actions, regeneration and non-destructive delayed startup", async () => {
    // Exercise the real default project's DOM, keeping legacy adapter tests above separate.
    dom.window.document.body.innerHTML = new JSDOM(readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8')).window.document.body.innerHTML;
    patch(dom.window, "confirm", () => { confirmations++; return accept; });
    const frames = [];
    const frameHandles = new Map(); let automaticFrames = true;
    const loads = [];
    const unloads = [];
    const pageHides = [], pageShows = [];
    let changed;
    const categories = new Map();
    patch(workspace, 'registerToolboxCategoryCallback', (key, fn) => categories.set(key, fn));
    patch(workspace, 'removeToolboxCategoryCallback', key => categories.delete(key));
    patch(Blockly, "inject", (id, options) => {
      const palette = options.plugins.flyoutsVerticalToolbox.prototype;
      assert.ok(palette instanceof Blockly.VerticalFlyout);
      assert.equal(palette.getFlyoutScale.call({targetWorkspace:{scale:0.3}}), options.zoom.startScale);
      return workspace;
    });
    patch(workspace, "addChangeListener", (listener) => {
      changed = listener;
    });
    patch(dom.window, "Blockly", Blockly);
    patch(dom.window, "addEventListener", (name, listener) => {
      if (name === "load") loads.push(listener);
      else if (name === "beforeunload") unloads.push(listener);
      else if (name === "pagehide") pageHides.push(listener);
      else if (name === "pageshow") pageShows.push(listener);
    });
    patch(globalThis, "requestAnimationFrame", (callback) => {
      frames.push(callback);
      const handle = setImmediate(() => {
        frameHandles.delete(handle);
        if (!automaticFrames) return;
        const index = frames.indexOf(callback);
        if (index !== -1) { frames.splice(index, 1); void callback(); }
      });
      frameHandles.set(handle, callback);
      return handle;
    });
    patch(globalThis, 'cancelAnimationFrame', handle => {
      clearImmediate(handle);
      const callback = frameHandles.get(handle), index = frames.indexOf(callback);
      if (index !== -1) frames.splice(index, 1);
      frameHandles.delete(handle);
    });
    const entryPoint = new URL("../ui/src/main.js", import.meta.url);
    // Defer native ESM startup until the DOM exists. Do not add tsx's CommonJS
    // interop wrapper or a second module namespace to this browser-entry test.
    // The only evaluated code is this fixed import expression, never user input.
    const importBrowserEntry = new Function("url", "return import(url)");
    await importBrowserEntry(entryPoint.href);
    const app = dom.window;
    assert.deepEqual([...categories.keys()], ['toolStars', 'toolRecent']);
    changed({ type: Blockly.Events.BLOCK_DELETE, isUiEvent: true });
    changed({ type: Blockly.Events.FINISHED_LOADING, isUiEvent: true });
    app.showTab("help");
    changed();
    changed({ isUiEvent: true }); changed({ isUiEvent: false });
    await app._npcPreview.flush();
    assert.match(el("statusBar").textContent, /PROJECT_EDITOR_NO_PROJECT/);
    for (const load of loads) load();
    while (frames.length) await frames.shift()();
    assert.ok(workspace.getAllBlocks(false).length > 0);
    assert.equal(app._npcAuthoring.showView('dialogue'), true);
    assert.equal(app._npcAuthoring.showView('logic'), true);
    assert.equal(app._npcAuthoring.selection().view, 'logic');
    const activeBlock = workspace.getBlocksByType('npc_greeting', false)[0];
    changed({ type: Blockly.Events.SELECTED, isUiEvent: true, newElementId: activeBlock.id });
    assert.equal(app._npcAuthoring.selection().blockId, activeBlock.id);
    const safeUnload = { preventDefault: fail };
    for (const unload of unloads) unload(safeUnload);
    assert.equal(safeUnload.returnValue, undefined);
    const before = saved();
    for (const load of loads) load();
    while (frames.length) await frames.shift()();
    assert.equal(saved(), before);
    workspace.clear();
    for (const load of loads) load();
    while (frames.length) await frames.shift()();
    assert.equal(workspace.getAllBlocks(false).length, 0);
    assert.match(el("luaOutput").textContent, /AUTHORING_UNCAPTURED_WORKSPACE/);
    assert.match(app._npcProject.compile().lua, /welcome_kiosk/);
    assert.equal(app.downloadLua(), false, 'an uncaptured empty view cannot export the saved kiosk');
    // Reload callbacks cannot reinterpret a cleared view as a new business document.
    await app._npcProject.select(app._npcProject.dialogueId());
    assert.equal(saved(), before);
    changed();
    await app._npcPreview.flush();
    assert.match(el("luaOutput").textContent, /welcome_kiosk/);
    el("scriptName").value = "renamed";
    el("scriptName").dispatchEvent(new dom.window.Event("input"));
    let queuedPrevented = 0;
    for (const unload of unloads) unload({ preventDefault: () => { queuedPrevented++; } });
    assert.equal(queuedPrevented, 1, 'queued renames count as unsaved before coalesced capture');
    await app._npcPreview.flush();
    assert.match(el("luaOutput").textContent, /renamed/);
    const admittedBeforeManualCapture = app._npcProject.export();
    changed(); app._npcPreview.capture();
    assert.equal(app._npcProject.export(), admittedBeforeManualCapture);
    await app._npcPreview.flush(); assert.match(el('luaOutput').textContent, /renamed/);
    const nativeTask = dom.window.setTimeout, admissionTasks = [];
    patch(dom.window, 'setTimeout', callback => { admissionTasks.push(callback); return 0; });
    el('scriptName').value = 'Cancelled paced capture'; changed();
    const cancelledPacedCapture = app._npcPreview.flush();
    for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    assert.equal(admissionTasks.length, 1); app._npcProject.invalidate();
    patch(dom.window, 'setTimeout', nativeTask); admissionTasks.shift()();
    assert.equal(await cancelledPacedCapture, false);
    assert.equal(app._npcProject.export(), admittedBeforeManualCapture);
    el('scriptName').value = 'renamed'; changed(); await app._npcPreview.flush();
    const realAllocate = dom.window.crypto.randomUUID;
    patch(dom.window.crypto, 'randomUUID', () => { throw new Error('Capture allocation denied'); });
    el('scriptName').value = 'Refused rename'; changed(); await app._npcPreview.flush();
    assert.match(el('luaOutput').textContent, /Capture allocation denied/);
    el('scriptName').value = 'renamed';
    workspace.getBlocksByType('npc_greeting', false)[0].setFieldValue('Refused live edit', 'TEXT'); changed(); await app._npcPreview.flush();
    assert.match(el('luaOutput').textContent, /AUTHORING_UNCAPTURED_WORKSPACE/);
    patch(dom.window.crypto, 'randomUUID', realAllocate);
    changed(); await app._npcPreview.flush(); assert.match(el('luaOutput').textContent, /Refused live edit/);
    assert.equal(await app._npcProject.undo(), true);
    app._npcPreview.request(); await app._npcPreview.flush(); assert.match(el('luaOutput').textContent, /renamed/);
    let prevented = 0;
    const dirtyUnload = { preventDefault: () => { prevented++; } };
    for (const unload of unloads) unload(dirtyUnload);
    assert.equal(prevented, 1); assert.equal(dirtyUnload.returnValue, "");
    await app._npcProject.save();
    const cleanExport = app._npcProject.export;
    patch(app._npcProject, 'export', () => '{invalid snapshot');
    app._npcPreview.request(); await app._npcPreview.flush();
    assert.match(el('luaOutput').textContent, /PROJECT_INVALID_JSON/);
    patch(app._npcProject, 'export', cleanExport);
    app._npcPreview.request(); await app._npcPreview.flush();
    assert.equal(await app.restoreWorkspace(false), false); // No recovery-v1 record was fabricated.
    assert.equal(await app._npcProject.undo(), true);
    assert.equal(app._npcProject.project().semantics.dialogues[0].name, "welcome_kiosk");
    assert.equal(await app.loadExample('delivery_quest'), true);
    el('projectCompatibility').click();
    while (frames.length) await frames.shift()();
    assert.match(el('luaOutput').textContent, /guild_delivery/);
    assert.equal(await app.loadExample('welcome_kiosk'), true);
    app._npcPreview.request();
    while (frames.length) await frames.shift()();
    accept = false;
    await app.clearWorkspace();
    await app.loadExample("welcome_kiosk");
    app.onFileLoad({ target: { files: [] } });
    let clicks = 0;
    patch(el("projectFile"), "click", () => {
      clicks++;
    });
    app.importWorkspace();
    assert.equal(clicks, 1);
    patch(URL, "createObjectURL", fail);
    patch(dom.window.URL, "createObjectURL", fail);
    assert.equal(await app.exportSavedRecovery(), false);
    assert.equal(app.exportOriginalSource(), false);
    assert.equal(app.downloadLua(), false);
    assert.equal(app.exportWorkspace(), false);
    workspace.clear();
    assert.equal(await app.copyLua(), false);
    changed();
    await app._npcPreview.flush();
    assert.match(el("luaOutput").textContent, /MISSING_ROOT/);
    const emptyPreview = createNpcProject('Empty preview', app._npcProject.project().semantics.targets, () => 'empty-preview');
    assert.equal((await app._npcProject.open(JSON.stringify(emptyPreview), null)).opened, true);
    app._npcPreview.request(); await app._npcPreview.flush();
    assert.match(el('luaOutput').textContent, /PROJECT_DIALOGUE_NOT_FOUND/);
    assert.match(el('luaOutput').textContent, /\nPROJECT_DIALOGUE_NOT_FOUND$/);
    assert.equal(el('luaOutput').dataset.previewState, 'blocked');
    for (const show of pageShows) show({ persisted: false });
    for (const hide of pageHides) hide({ persisted: true });
    for (const show of pageShows) show({ persisted: true });
    await app._npcPreview.flush();
    const heldViews = [], cancelledViews = [];
    // Positive/current publishers above use real queued host turns. A terminal
    // owner must also release a frame that this test scheduler never delivers.
    automaticFrames = false;
    app._npcPreview.request(); const heldPublication = app._npcPreview.flush();
    for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    assert.ok(frameHandles.size > 0);
    patch(dom.window, 'setTimeout', callback => { heldViews.push(callback); return 81; });
    patch(dom.window, 'clearTimeout', handle => { cancelledViews.push(handle); });
    el('projectJson').dispatchEvent(new dom.window.Event('input'));
    assert.equal(heldViews.length, 1);
    for (const hide of pageHides) hide({ persisted: false });
    assert.equal(categories.size, 0);
    assert.deepEqual(cancelledViews, [81]);
    assert.equal(await heldPublication, false);
  });
});
