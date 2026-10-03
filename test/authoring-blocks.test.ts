/** Native Blockly validators/connections own keyboard authoring, including rejection and rollback. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { JSDOM } from 'jsdom';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { authoringBlockFields, authoringBlockPorts, editAuthoringField, addAuthoringBlock } from '../ui/src/authoringBlocks.js';

registerAllBlocks(Blockly);
describe('Authoring through native Blockly controls', () => {
  let workspace: Blockly.Workspace;
  beforeEach(() => { Blockly.Events.disable(); workspace = new Blockly.Workspace(); });
  afterEach(() => { workspace.dispose(); Blockly.Events.setGroup(false); Blockly.Events.enable(); });

  it('exposes real field types, bounds and variable choices without progression remapping controls', () => {
    const root = workspace.newBlock('npc_greeting');
    const fields = authoringBlockFields(Blockly, workspace, root.id);
    assert.equal(fields.find(field => field.name === 'TEXT').type, 'text');
    assert.deepEqual(fields.find(field => field.name === 'MS'), { name: 'MS', value: 2000, type: 'number', options: [], locked: false,
      minimum: 0, maximum: Number.MAX_SAFE_INTEGER, precision: 1 });
    assert.equal(fields.find(field => field.name === 'PROJECT_ID').locked, true);
    assert.equal(fields.find(field => field.name === 'MODULE_ID').locked, true);
    assert.deepEqual(authoringBlockFields(Blockly, workspace, 'missing'), []);
    Blockly.Blocks.authoring_field_fixture = { init() {
      this.appendDummyInput().appendField(new Blockly.FieldNumber(0), 'UNBOUNDED')
        .appendField(new Blockly.FieldCheckbox('TRUE'), 'BOOLEAN')
        .appendField(new Blockly.FieldVariable('balance'), 'VARIABLE')
        .appendField(new Blockly.FieldDropdown([[{ src: 'data:image/png;base64,AA==', width: 1, height: 1, alt: 'Image option' }, 'image'], ['Text option', 'text']]), 'IMAGE')
        .appendField(new Blockly.FieldLabel('read-only'), 'LABEL')
        .appendField(new Blockly.FieldTextInput('unused'));
    } };
    const block = workspace.newBlock('authoring_field_fixture');
    block.getField('VARIABLE').initModel();
    const controls = authoringBlockFields(Blockly, workspace, block.id);
    assert.equal(controls.length, 4);
    assert.equal(controls.find(field => field.name === 'BOOLEAN').type, 'checkbox');
    assert.equal(controls.find(field => field.name === 'UNBOUNDED').minimum, null);
    assert.equal(controls.find(field => field.name === 'UNBOUNDED').maximum, null);
    assert.equal(controls.find(field => field.name === 'UNBOUNDED').precision, 0);
    assert.deepEqual(controls.find(field => field.name === 'VARIABLE').options, [{ label: 'balance', value: block.getFieldValue('VARIABLE') }]);
    assert.deepEqual(controls.find(field => field.name === 'IMAGE').options, [{ label: 'Image option', value: 'image' }, { label: 'Text option', value: 'text' }]);
  });

  it('uses field normalization/rejection and normal events, and refuses missing, immutable and read-only fields', () => {
    const root = workspace.newBlock('npc_greeting');
    assert.deepEqual(editAuthoringField(workspace, true, root.id, 'TEXT', 'Merchant'), { accepted: true, changed: true, value: 'Merchant' });
    assert.deepEqual(editAuthoringField(workspace, true, root.id, 'TEXT', 'Merchant'), { accepted: true, changed: false, value: 'Merchant' });
    assert.equal(editAuthoringField(workspace, true, root.id, 'MS', '-1').value, 0);
    assert.deepEqual(editAuthoringField(workspace, true, root.id, 'MS', 'not-a-number'), { accepted: false, changed: false, value: 0 });
    root.getField('TEXT').setValidator(value => value === 'refuse' ? null : value);
    assert.equal(editAuthoringField(workspace, true, root.id, 'TEXT', 'refuse').accepted, false);
    assert.equal(editAuthoringField(workspace, true, root.id, 'TEXT', 'accepted').value, 'accepted');
    assert.throws(() => editAuthoringField(workspace, false, root.id, 'TEXT', 'x'), /AUTHORING_READ_ONLY/);
    for (const name of ['missing', 'PROJECT_ID', 'MODULE_ID']) assert.throws(() => editAuthoringField(workspace, true, root.id, name, 'x'), /AUTHORING_FIELD_UNAVAILABLE/);
    assert.throws(() => editAuthoringField(workspace, true, 'missing', 'TEXT', 'x'), /AUTHORING_FIELD_UNAVAILABLE/);
  });

  it('creates a detached draft or a typed attachment without displacing an occupied child', () => {
    const root = workspace.newBlock('npc_greeting');
    assert.deepEqual(authoringBlockPorts(workspace, 'missing'), []);
    assert.deepEqual(authoringBlockPorts(workspace, root.id), [
      { name: 'CHOICES', targetId: null, check: ['npc_choice', 'npc_goback'] }, { name: '$next', targetId: null, check: null },
    ]);
    Blockly.Events.setGroup('outer-command');
    const choice = addAuthoringBlock(Blockly, workspace, true, 'npc_choice', { blockId: root.id, port: 'CHOICES' });
    assert.equal(root.getInputTargetBlock('CHOICES'), choice); assert.equal(Blockly.Events.getGroup(), 'outer-command');
    assert.equal(authoringBlockPorts(workspace, root.id)[0].targetId, choice.id);
    assert.throws(() => addAuthoringBlock(Blockly, workspace, true, 'npc_choice', { blockId: root.id, port: 'CHOICES' }), /AUTHORING_PORT_OCCUPIED/);
    const next = addAuthoringBlock(Blockly, workspace, true, 'npc_say', { blockId: root.id, port: '$next' });
    assert.equal(root.getNextBlock(), next); assert.equal(authoringBlockPorts(workspace, root.id)[1].targetId, next.id);
    const condition = addAuthoringBlock(Blockly, workspace, true, 'npc_cond_greeting');
    const expression = addAuthoringBlock(Blockly, workspace, true, 'npc_cond_flag', { blockId: condition.id, port: 'COND' });
    assert.equal(condition.getInputTargetBlock('COND'), expression);
    assert.deepEqual(authoringBlockPorts(workspace, expression.id), []);
  });

  it('rolls back only the new block on incompatible sockets and restores the surrounding undo group', () => {
    const root = workspace.newBlock('npc_greeting');
    for (const type of ['npc_cond_flag']) {
      const before = workspace.getAllBlocks(false).map(block => block.id);
      assert.throws(() => addAuthoringBlock(Blockly, workspace, true, type, { blockId: root.id, port: 'CHOICES' }), /AUTHORING_CONNECTION_INCOMPATIBLE/);
      assert.deepEqual(workspace.getAllBlocks(false).map(block => block.id), before);
    }
    Blockly.Blocks.authoring_no_connection = { init() { this.appendDummyInput().appendField('No connections'); } };
    assert.throws(() => addAuthoringBlock(Blockly, workspace, true, 'authoring_no_connection', { blockId: root.id, port: 'CHOICES' }), /AUTHORING_CONNECTION_INCOMPATIBLE/);
    assert.throws(() => addAuthoringBlock(Blockly, workspace, false, 'npc_choice'), /AUTHORING_READ_ONLY/);
    for (const type of ['not-a-block', 'toString']) assert.throws(() => addAuthoringBlock(Blockly, workspace, true, type), /AUTHORING_UNKNOWN_BLOCK/);
    for (const port of ['missing', '$next']) assert.throws(() => addAuthoringBlock(Blockly, workspace, true, 'npc_choice', { blockId: 'missing', port }), /AUTHORING_PORT_UNAVAILABLE/);
    assert.throws(() => addAuthoringBlock(Blockly, workspace, true, 'npc_choice', { blockId: root.id, port: 'missing' }), /AUTHORING_PORT_UNAVAILABLE/);
    Blockly.Blocks.authoring_throw = { init() { throw new Error('Fixture initialization refused'); } };
    const count = workspace.getAllBlocks(false).length;
    assert.throws(() => addAuthoringBlock(Blockly, workspace, true, 'authoring_throw'), /Fixture initialization refused/);
    assert.equal(workspace.getAllBlocks(false).length, count);
    assert.equal(Blockly.Events.getGroup(), '');
    const create = workspace.newBlock;
    try {
      workspace.newBlock = () => { throw new Error('Host allocation refused'); };
      assert.throws(() => addAuthoringBlock(Blockly, workspace, true, 'npc_choice'), /Host allocation refused/);
      assert.equal(workspace.getAllBlocks(false).length, count);
    } finally { workspace.newBlock = create; }
  });

  it('connects new central transitions as disabled drafts until explicit references and activation', () => {
    const choice = workspace.newBlock('npc_choice');
    Blockly.Events.setGroup('outer-command');
    const block = addAuthoringBlock(Blockly, workspace, true, 'npc_campaign_transition', { blockId: choice.id, port: 'ACTIONS' });
    assert.equal(choice.getInputTargetBlock('ACTIONS'), block); assert.equal(block.isEnabled(), false);
    assert.equal(block.getFieldValue('QUEST_REF'), 'quest-reference'); assert.equal(block.getFieldValue('TRANSITION_REF'), 'transition-reference');
    assert.equal(Blockly.Events.getGroup(), 'outer-command');
    block.setFieldValue('stable-quest', 'QUEST_REF'); block.setFieldValue('start', 'TRANSITION_REF');
    assert.equal(block.isEnabled(), false, 'choosing references never implicitly enables a draft');
    block.setEnabled(true); assert.equal(block.isEnabled(), true);
  });

  it('initializes and renders an actual SVG block, not a synthetic headless rendering callback', () => {
    const dom = new JSDOM('<div id="editor"></div>', { pretendToBeVisual: true });
    const keys = ['window', 'document', 'Element', 'HTMLElement', 'SVGElement', 'Node'];
    const descriptors = new Map(keys.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
    for (const key of keys) Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
    // JSDOM has no canvas font metrics; only text measurement is substituted.
    // Blockly's real BlockSvg construction, fields, connections and rendering run unchanged.
    dom.window.HTMLCanvasElement.prototype.getContext = function () { return { measureText: text => ({ width: text.length * 8 }) }; };
    let svg;
    try {
      svg = Blockly.inject(dom.window.document.getElementById('editor'), { toolbox: null });
      const block = addAuthoringBlock(Blockly, svg, true, 'npc_say');
      assert.equal(block.getSvgRoot().tagName, 'g'); assert.equal(block.rendered, true);
      assert.equal(block.getFieldValue('TEXT'), '...'); assert.equal(svg.getBlockById(block.id), block);
    } finally {
      svg?.dispose(); dom.window.close();
      for (const key of keys) Reflect.deleteProperty(globalThis, key);
      Object.defineProperties(globalThis, Object.fromEntries([...descriptors].filter(entry => entry[1])));
    }
  });
});
