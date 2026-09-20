/** @fileoverview Editor regressions with real Blockly; native ESM avoids injected TS import interop. */
import assert from "node:assert/strict";
import Blockly from "blockly";
import { IDBFactory } from "fake-indexeddb";
import { createRecoveryStore } from "../ui/src/recoveryStore.js";
import { createEditorRecovery } from "../ui/src/editorRecovery.js";
import { JSDOM } from "jsdom";
import { registerAllBlocks } from "../ui/src/blocks/index.js";
import { generateWorkspaceLua } from "../ui/src/compileWorkspace.js";
import { parseLuaToBlocklyState } from "../ui/src/parser/lua-to-blocks.js";
import { _state } from "../ui/src/generator/state.js";
import { getFailedRecovery, replaceWorkspace, validateWorkspaceState, WORKSPACE_LIMITS } from "../ui/src/workspaceImport.js";
import * as ui from "../ui/src/ui.js";
import { initHelpPanel } from "../ui/src/help.js";
import { merchant } from "../ui/src/examples/merchant.js";
import { crewRecruiter } from "../ui/src/examples/crew_recruiter.js";
registerAllBlocks(Blockly);
const rootState = (text = "Imported") => ({ blocks: { languageVersion: 0, blocks: [{ type: "npc_greeting", fields: { TEXT: text } }] } });
const fail = () => {
  throw new Error("injected failure");
};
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
    assert.throws(() => compile("missing"), /Undefined variable references: missing/);
    ref.setFieldValue("price", "NAME");
    const types = ["npc_sqlite_table", "npc_memory_set", "npc_quest_start", "npc_rep_set", "npc_cooldown_set", "npc_stock_init", "npc_world_set", "npc_flag_set"];
    for (const type of types) {
      const block = workspace.newBlock(type);
      if (type !== "npc_sqlite_table") connectAction(root, block);
    }
    compile("subsystems");
    assert.equal(_state.dbTables.size, 1);
    for (const key of ["usesHsqlMemory", "usesQuestTable", "usesReputation", "usesCooldowns", "usesShopStock", "usesWorldState"]) assert.equal(_state[key], true);
    const get = variable.getFieldValue.bind(variable);
    patch(variable, "getFieldValue", (name) => name === "NAME" ? " " : get(name));
    assert.equal(variable.getFieldValue("VALUE"), "7");
    ref.dispose();
    compile("blank-name");
    assert.equal(_state.luaVars.length, 0);
    patch(variable, "getFieldValue", (name) => name === "NAME" ? "fallback" : null);
    compile("default-values");
    assert.deepEqual(_state.luaVars, [{ name: "fallback", mode: "raw", value: "" }]);
    patch(variable, "getFieldValue", () => null);
    compile("missing-name");
    assert.equal(_state.luaVars.length, 0);
  });
  it("keeps quest and generic memory table dependencies independent", async () => {
    const root = workspace.newBlock("npc_greeting");
    root.setFieldValue("fixture", "PROJECT_ID"); root.setFieldValue("main", "MODULE_ID");
    const memory = workspace.newBlock("npc_memory_set");
    const choice = connectAction(root, memory);
    const memoryLua = compile("memory-only");
    assert.equal(_state.usesHsqlMemory, true);
    assert.equal(_state.usesQuestTable, false);
    assert.doesNotMatch(memoryLua, /CREATE CACHED TABLE IF NOT EXISTS \\"NPC_QUESTS\\"/);
    memory.dispose();
    choice.getInput("ACTIONS").connection.connect(workspace.newBlock("npc_quest_start").previousConnection);
    const questLua = compile("quest-only");
    assert.equal(_state.usesQuestTable, true);
    assert.equal(_state.usesHsqlMemory, false);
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
    assert.equal(_state.usesReputation, true); assert.equal(_state.usesHsqlMemory, true);
    for (const key of ["usesQuestTable", "usesCooldowns", "usesShopStock", "usesWorldState"]) assert.equal(_state[key], false);
    assert.match(lua, /CREATE CACHED TABLE IF NOT EXISTS \\"NPC_REPUTATION\\"/);
    assert.doesNotMatch(lua, /CREATE CACHED TABLE IF NOT EXISTS \\"NPC_QUESTS\\"/);
    reward.setFieldValue("0", "REP_DELTA"); reward.setFieldValue("", "FLAG_NAME");
    assert.doesNotMatch(compile("reward-without-storage"), /jdbc:hsqldb/);
    reward.setFieldValue("", "NPC_ID"); reward.setFieldValue("2", "REP_DELTA");
    assert.doesNotMatch(compile("reward-without-reputation-id"), /jdbc:hsqldb/);
    table.setEnabled(true);
    assert.match(compile("explicit-table"), /CREATE CACHED TABLE IF NOT EXISTS \\"MY_TABLE\\"/);
    assert.equal(_state.usesQuestTable, false);
  });
  it("uses nested conditions, rejects disabled expressions and ignores unconsumed successors", async () => {
    const root = workspace.newBlock("npc_greeting");
    root.setFieldValue("fixture", "PROJECT_ID"); root.setFieldValue("main", "MODULE_ID");
    const branch = workspace.newBlock("npc_if_condition"); connectAction(root, branch);
    const and = workspace.newBlock("npc_cond_and"); branch.getInput("COND").connection.connect(and.outputConnection);
    const quest = workspace.newBlock("npc_cond_quest_status"); and.getInput("A").connection.connect(quest.outputConnection);
    const memory = workspace.newBlock("npc_cond_memory_exists"); and.getInput("B").connection.connect(memory.outputConnection);
    compile("nested-conditions");
    assert.equal(_state.usesQuestTable, true); assert.equal(_state.usesHsqlMemory, true);
    quest.setEnabled(false);
    assert.throws(() => compile("disabled-expression"), /DISABLED_CONDITION/);
    branch.setEnabled(false);
    assert.doesNotMatch(compile("disabled-condition-parent"), /jdbc:hsqldb/);
    const menu = workspace.newBlock("npc_say_menu"); connectAction(root, menu);
    menu.nextConnection.connect(workspace.newBlock("npc_stock_init").previousConnection);
    // A menu dispatches its choices, not an implicit successor after player interaction.
    assert.doesNotMatch(compile("unconsumed-next"), /CREATE CACHED TABLE IF NOT EXISTS \\"NPC_SHOP_STOCK\\"/);
    assert.equal(_state.usesShopStock, false); assert.equal(_state.usesHsqlMemory, false);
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
    dom.window._npcState = _state;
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
    const frames = [];
    const loads = [];
    const unloads = [];
    let changed;
    patch(Blockly, "inject", () => workspace);
    patch(workspace, "addChangeListener", (listener) => {
      changed = listener;
    });
    patch(dom.window, "Blockly", Blockly);
    patch(dom.window, "addEventListener", (name, listener) => {
      if (name === "load") loads.push(listener); else unloads.push(listener);
    });
    patch(globalThis, "requestAnimationFrame", (callback) => {
      frames.push(callback);
      return 0;
    });
    const entryPoint = new URL("../ui/src/main.js", import.meta.url);
    // Defer native ESM startup until the DOM exists. Do not add tsx's CommonJS
    // interop wrapper or a second module namespace to this browser-entry test.
    // The only evaluated code is this fixed import expression, never user input.
    const importBrowserEntry = new Function("url", "return import(url)");
    await importBrowserEntry(entryPoint.href);
    const app = dom.window;
    app.showTab("help");
    changed();
    changed({ isUiEvent: true }); changed({ isUiEvent: false });
    assert.match(el("statusBar").textContent, /MISSING_ROOT/);
    for (const load of loads) load();
    while (frames.length) await frames.shift()();
    assert.ok(workspace.getAllBlocks(false).length > 0);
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
    assert.equal(saved(), before);
    el("scriptName").value = "renamed";
    el("scriptName").dispatchEvent(new dom.window.Event("input"));
    assert.match(el("luaOutput").textContent, /renamed/);
    let prevented = 0;
    const dirtyUnload = { preventDefault: () => { prevented++; } };
    for (const unload of unloads) unload(dirtyUnload);
    assert.equal(prevented, 1); assert.equal(dirtyUnload.returnValue, "");
    assert.equal(await app.restoreWorkspace(false), true);
    accept = false;
    await app.clearWorkspace();
    await app.loadExample("welcome_kiosk");
    app.onFileLoad({ target: { files: [] } });
    let clicks = 0;
    patch(el("fileInput"), "click", () => {
      clicks++;
    });
    app.importWorkspace();
    assert.equal(clicks, 1);
    patch(URL, "createObjectURL", fail);
    assert.equal(await app.exportSavedRecovery(), false);
    assert.equal(app.exportOriginalSource(), false);
    assert.equal(app.downloadLua(), false);
    assert.equal(app.exportWorkspace(), false);
    workspace.clear();
    assert.equal(await app.copyLua(), false);
    changed();
    assert.match(el("luaOutput").textContent, /MISSING_ROOT/);
  });
});
