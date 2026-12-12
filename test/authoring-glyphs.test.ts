import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { JSDOM } from 'jsdom';
import { installBlockGlyphs, paintToolbox } from '../ui/src/authoringGlyphs.js';

describe('Shared SVG icons', () => {
  it('uses the localized toolbox name and one symbol per category', () => {
    const { document } = new JSDOM('<div id="blocklyDiv" class="blocklyTreeRow"><span class="blocklyTreeIcon"></span><span class="blocklyTreeLabel">📋 Dialogue</span></div>').window;
    paintToolbox(document);
    assert.equal(document.querySelector('.blocklyTreeLabel').textContent, 'Dialogue');
    assert.equal(document.querySelector('use').getAttribute('href'), '#icon-dialogue');
  });

  it('decorates rendered NPC blocks only and keeps authored values intact', () => {
    const { document } = new JSDOM('<svg><g/></svg>').window;
    const init = function () { this.initialized = true; };
    const Blocks = { npc_choice: { init }, other: { init } };
    installBlockGlyphs({ ...Blockly, Blocks });
    assert.equal(Blocks.other.init, init);
    const headless = { workspace: { rendered: false } };
    Blocks.npc_choice.init.call(headless);
    assert.deepEqual(headless, { workspace: { rendered: false }, initialized: true });
    const text = new Blockly.FieldTextInput('⭐ Keep'), label = new Blockly.FieldLabel('↩️ Retour');
    const plain = new Blockly.FieldLabel('Duration');
    const svg = document.querySelector('svg');
    const first = { fieldRow: [label], insertFieldAt(index, field) {
      assert.equal(index, 0);
      field.getSvgRoot = () => svg.querySelector('g');
      field.initView();
    } };
    Blocks.npc_choice.init.call({ workspace: { rendered: true }, getSvgRoot: () => svg,
      inputList: [first, { fieldRow: [plain] }, { fieldRow: [text] }, { fieldRow: [] }] });
    assert.equal(svg.dataset.icon, 'choice');
    assert.equal(svg.querySelector('use').getAttribute('href'), '#icon-choice');
    assert.equal(label.getValue(), 'Retour');
    assert.equal(plain.getValue(), 'Duration');
    assert.equal(text.getValue(), '⭐ Keep');
  });
});
