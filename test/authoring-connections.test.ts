import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { rewriteBlock } from '../ui/src/authoringConnections.js';
import { installBlockTools, extendToolbox } from '../ui/src/authoringBlockTools.js';

registerAllBlocks(Blockly);
describe('Connected Blockly operations', () => {
  let workspace;
  beforeEach(() => { Blockly.Events.disable(); workspace = new Blockly.Workspace(); });
  afterEach(() => { workspace.dispose(); Blockly.Events.setGroup(false); Blockly.Events.enable(); });
  const create = type => workspace.newBlock(type);
  it('inserts and replaces in place with children, values and undo group preserved', () => {
    const root = create('npc_greeting'), end = create('npc_say');
    root.nextConnection.connect(end.previousConnection);
    Blockly.Events.setGroup('outer');
    const fresh = rewriteBlock(Blockly, workspace, true, root.id, 'npc_say', false);
    assert.equal(root.getNextBlock(), fresh); assert.equal(fresh.getNextBlock(), end);
    fresh.setFieldValue('Custom', 'TEXT'); fresh.setEnabled(false);
    const menu = rewriteBlock(Blockly, workspace, true, fresh.id, 'npc_say_menu', true);
    assert.equal(menu.isEnabled(), false); assert.equal(menu.getFieldValue('TEXT'), 'Custom');
    assert.equal(root.getNextBlock(), menu); assert.equal(menu.getNextBlock(), end);
    const choice = create('npc_choice'); menu.getInput('CHOICES').connection.connect(choice.previousConnection);
    const next = rewriteBlock(Blockly, workspace, true, menu.id, 'npc_say_menu', true);
    assert.equal(next.getInputTargetBlock('CHOICES'), choice);
    assert.equal(Blockly.Events.getGroup(), 'outer');
    assert.throws(() => rewriteBlock(Blockly, workspace, true, next.id, 'npc_say', true), /INCOMPATIBLE/);
    assert.equal(next.getInputTargetBlock('CHOICES'), choice);
    assert.equal(root.getNextBlock(), next); assert.equal(next.getNextBlock(), end);
    const other = rewriteBlock(Blockly, workspace, true, choice.id, 'npc_goback', true);
    assert.equal(next.getInputTargetBlock('CHOICES'), other);
  });
  it('rolls back stale, read-only, incompatible, rejected and partially connected edits', () => {
    const root = create('npc_greeting'), end = create('npc_say');
    assert.throws(() => rewriteBlock(Blockly, workspace, true, 'missing', 'npc_say', false), /READ_ONLY/);
    assert.throws(() => rewriteBlock(Blockly, workspace, false, root.id, 'npc_say', false), /READ_ONLY/);
    root.setEditable(false); assert.throws(() => rewriteBlock(Blockly, workspace, true, root.id, 'npc_say', false), /READ_ONLY/);
    root.setEditable(true);
    assert.throws(() => rewriteBlock(Blockly, workspace, true, root.id, 'npc_say', true), /FIELD_UNAVAILABLE/);
    assert.throws(() => rewriteBlock(Blockly, workspace, true, root.id, 'npc_say', false), /PORT_UNAVAILABLE/);
    assert.throws(() => rewriteBlock(Blockly, workspace, true, root.id, 'unknown', false), /UNKNOWN_BLOCK/);
    root.nextConnection.connect(end.previousConnection);
    assert.throws(() => rewriteBlock(Blockly, workspace, true, root.id, 'npc_cond_flag', false), /INCOMPATIBLE/);
    assert.throws(() => rewriteBlock(Blockly, workspace, true, end.id, 'npc_cond_flag', true), /INCOMPATIBLE/);
    const connect = root.nextConnection.connect;
    root.nextConnection.connect = function () { this.connect = connect; };
    assert.throws(() => rewriteBlock(Blockly, workspace, true, root.id, 'npc_say', false), /INCOMPATIBLE/);
    assert.equal(root.getNextBlock(), end); assert.equal(workspace.getAllBlocks(false).length, 2);
    Blockly.Blocks.test_limit = { init() {
      this.appendDummyInput().appendField(new Blockly.FieldNumber(0, 0, 1), 'MS');
      this.setPreviousStatement(true);
    } };
    try {
      assert.throws(() => rewriteBlock(Blockly, workspace, true, end.id, 'test_limit', true), /FIELD_UNAVAILABLE/);
    } finally { delete Blockly.Blocks.test_limit; }
  });
  it('exposes native block categories, search, recent creations and connection filters', () => {
    const dom = new JSDOM(readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8'), { url: 'https://tools.test' });
    const browser = dom.window, document = browser.document, el = id => document.getElementById(id);
    const types = el('authoringBlockType'), port = el('authoringPort'), input = el('toolFind');
    const callbacks = new Map(), root = create('npc_greeting'), end = create('npc_say');
    root.nextConnection.connect(end.previousConnection);
    const xml = extendToolbox(document.createElement('xml'));
    assert.equal(xml.querySelectorAll('category').length, 2);
    for (const type of ['standard', ...Object.keys(Blockly.Blocks).filter(key => key.startsWith('npc_'))]) types.add(new browser.Option(type, type));
    for (const name of ['', 'CHOICES', '$next']) port.add(new browser.Option(name, name));
    workspace.registerToolboxCategoryCallback = (name, callback) => callbacks.set(name, callback);
    workspace.removeToolboxCategoryCallback = name => callbacks.delete(name);
    workspace.getToolbox = () => ({ refreshSelection() {} });
    let editable = true;
    workspace.getMetrics = () => ({viewLeft:10,viewTop:15});
    workspace.scale = 1;
    const install = () => installBlockTools(browser, Blockly, workspace, { editable: () => editable },
      { selection: () => ({ blockId: root.id }), showView: view => assert.equal(view, 'logic') });
    const tools = install();
    try {
      el('toolNote').click();
      editable = false; el('toolNote').click(); editable = true;
      assert.equal(workspace.getTopComments().length,1);
      input.value = 'parler'; input.oninput(); assert.equal(types.value, 'npc_say');
      el('toolStars').click(); assert.equal(callbacks.get('toolStars')()[0].type, 'npc_say');
      el('toolStars').click(); assert.equal(callbacks.get('toolStars')().length, 0);
      tools.event({ type: Blockly.Events.BLOCK_CREATE, ids: [] });
      tools.event({ type: Blockly.Events.BLOCK_CREATE, ids: ['absent'], blockId: 'absent' });
      for (const block of [root, end, root]) tools.event({ type: Blockly.Events.BLOCK_CREATE, ids: [block.id], blockId: block.id });
      assert.deepEqual(callbacks.get('toolRecent')().map(item => item.type), ['npc_greeting', 'npc_say']);
      input.value = ''; input.oninput(); el('toolMatch').checked = true; el('toolMatch').onchange();
      assert.equal(types.options.length, 0);
      port.value = 'CHOICES'; port.onchange(); assert.ok([...types.options].some(item => item.value === 'npc_choice'));
      assert.ok(![...types.options].some(item => item.value === 'npc_cond_flag'));
      root.getInput('CHOICES').setCheck('different');
      port.onchange(); assert.ok(![...types.options].some(item => item.value === 'npc_choice'));
      port.value = '$next'; tools.event({ type: Blockly.Events.SELECTED });
      types.value = 'npc_say'; types.onchange();
      browser.confirm = () => false; el('toolReplace').click();
      browser.confirm = () => true; el('toolReplace').click(); assert.match(el('authoringStatus').textContent, /FIELD_UNAVAILABLE/);
      const native = workspace.newBlock;
      workspace.newBlock = function (...args) { const result = native.apply(this, args); result.select = () => {}; return result; };
      el('toolInsert').click(); assert.equal(root.getNextBlock().getNextBlock(), end);
      tools.dispose(); assert.equal(callbacks.size, 0);
      const restored = install(); assert.equal(callbacks.get('toolRecent')().length, 2); restored.dispose();
      Object.defineProperty(browser, 'localStorage', { get() { throw new Error('denied'); } });
      const denied = install(); el('toolStars').click(); assert.match(el('authoringStatus').textContent, /unavailable/); denied.dispose();
    } finally { dom.window.close(); }
  });
});
