import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { installGroups } from '../ui/src/authoringGroups.js';

registerAllBlocks(Blockly);
describe('Multi-selection zones and session fragments', () => {
  const cleanups = [];
  afterEach(() => { cleanups.splice(0).forEach(fn => fn()); });
  function setup() {
    const { window } = new JSDOM(readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8'));
    const el = id => window.document.getElementById(id);
    const workspace = new Blockly.Workspace(), create = workspace.newBlock;
    let active, editable = true, confirm = true;
    Blockly.Events.disable();
    cleanups.push(() => { workspace.dispose(); window.close(); Blockly.Events.setGroup(false); Blockly.Events.enable(); });
    workspace.newBlock = function (...args) {
      const block = create.apply(this, args), svg = window.document.createElement('div');
      block.getSvgRoot = () => svg; block.getHeightWidth = () => ({ height: 20, width: 100 }); return block;
    };
    window.confirm = () => confirm;
    const groups = installGroups(window, Blockly, workspace, { editable: () => editable }, { selection: () => ({ blockId: active }) });
    const click = key => window.document.querySelector('[data-group="' + key + '"]').click();
    const toggle = block => { active = block.id; click('groupToggle'); };
    return { el, click, toggle, groups, workspace, create: type => workspace.newBlock(type),
      edit: value => { editable = value; }, accept: value => { confirm = value; } };
  }
  it('moves complete stacks, distributes, colors, collapses and deletes only confirmed groups', () => {
    const { el, click, toggle, create, workspace, groups, accept } = setup();
    click('groupToggle'); assert.match(el('authoringStatus').textContent, /UNAVAILABLE/);
    click('groupAlign'); assert.match(el('authoringStatus').textContent, /READ_ONLY/);
    const a = create('npc_say'), b = create('npc_say'), c = create('npc_say');
    b.moveBy(40, 100); c.moveBy(30, 120);
    toggle(a); toggle(b); toggle(c); toggle(a); toggle(a);
    assert.equal(el('groupCount').textContent, '3');
    click('groupAlign'); click('groupDistribute');
    assert.equal(b.getRelativeToSurfaceXY().x, 0); assert.equal(b.getRelativeToSurfaceXY().y, 60);
    click('groupTitle'); assert.equal(a.getRelativeToSurfaceXY().x, -20);
    click('groupZone'); el('groupName').value = 'First'; click('groupZone'); click('groupZone');
    click('groupClear'); assert.equal(a.getSvgRoot().style.getPropertyValue('--npc-group'), '#40c0e0');
    click('groupFold'); assert.equal(a.isCollapsed(), true); click('groupFold'); assert.equal(a.isCollapsed(), false);
    el('groupZones').firstElementChild.click(); click('groupDisable'); assert.equal(b.isEnabled(), false);
    click('groupRemove'); assert.equal(el('groupZones').childElementCount, 0);
    click('groupZone'); a.setDeletable(false); click('groupDelete'); assert.match(el('authoringStatus').textContent, /READ_ONLY/);
    a.setDeletable(true); accept(false); click('groupDelete'); assert.equal(workspace.getAllBlocks(false).length, 3);
    accept(true); click('groupDelete'); assert.equal(workspace.getAllBlocks(false).length, 0);
    groups.render(); assert.equal(el('groupZones').childElementCount, 0);
  });
  it('keeps connected children once per fragment, drops stale identities and refuses unsafe copies', () => {
    const { el, click, toggle, create, workspace, groups, edit } = setup();
    const a = create('npc_say'), b = create('npc_say');
    a.nextConnection.connect(b.previousConnection);
    toggle(b); click('groupDistribute'); assert.match(el('authoringStatus').textContent, /OCCUPIED/);
    toggle(a); click('groupSave'); assert.equal(el('groupFragments').childElementCount, 0);
    el('groupName').value = 'Greeting'; click('groupSave');
    click('groupCopy'); assert.equal(workspace.getAllBlocks(false).length, 4);
    assert.equal(el('groupCount').textContent, '1');
    const copy = workspace.getTopBlocks(false).find(block => block !== a);
    assert.equal(copy.isEnabled(), false); assert.notEqual(copy.getNextBlock().id, b.id);
    workspace.clear(); groups.render(); assert.equal(el('groupCount').textContent, '0');
    edit(false); click('groupPaste'); assert.match(el('authoringStatus').textContent, /READ_ONLY/);
    edit(true); click('groupPaste'); assert.equal(workspace.getAllBlocks(false).length, 2);
    click('groupClear'); toggle(create('npc_greeting')); click('groupCopy'); assert.match(el('authoringStatus').textContent, /FIELD_UNAVAILABLE/);
    click('groupClear'); toggle(create('npc_graph_ref')); click('groupCopy'); assert.match(el('authoringStatus').textContent, /FIELD_UNAVAILABLE/);
    click('groupClear'); const other = create('npc_say'); toggle(other); other.dispose(false); click('groupClear');
    assert.equal(el('groupCount').textContent, '0');
  });
  it('rolls back earlier copies when a later insertion fails and restores the event owner', () => {
    const { toggle, create, workspace, click, el } = setup();
    toggle(create('npc_say')); toggle(create('npc_say'));
    const original = workspace.newBlock;
    let count = 0;
    workspace.newBlock = function (...args) {
      if (++count === 2) throw new Error('test refusal');
      return original.apply(this, args);
    };
    Blockly.Events.setGroup('outer'); click('groupCopy');
    assert.match(el('authoringStatus').textContent, /test refusal/);
    assert.equal(workspace.getAllBlocks(false).length, 2);
    assert.equal(Blockly.Events.getGroup(), 'outer');
  });
});
