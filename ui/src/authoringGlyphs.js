import { blockIcon } from './authoringTree.js';

const ns = 'http://www.w3.org/2000/svg';
const prefix = /^(?:\p{Extended_Pictographic}\uFE0F?\s*)+/u;
const categories = ['dialogue', 'variable', 'npc', 'market', 'action', 'transition', 'namespace',
  'quest', 'reward', 'wait', 'module', 'stage', 'condition', 'moduleInstance', 'draft', 'favorite', 'recent'];

function glyph(document, icon) {
  const svg = document.createElementNS(ns, 'svg'), use = document.createElementNS(ns, 'use');
  svg.setAttribute('class', 'glyph'); svg.setAttribute('width', '17'); svg.setAttribute('height', '17');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#icon-' + icon);
  svg.append(use);
  return svg;
}

export function paintToolbox(document) {
  document.querySelectorAll('#blocklyDiv .blocklyTreeLabel').forEach((label, index) => {
    label.textContent = label.textContent.replace(prefix, '');
    const holder = label.parentElement.querySelector('.blocklyTreeIcon');
    label.closest('.blocklyTreeRow').dataset.icon = categories[index];
    holder.replaceChildren(glyph(document, categories[index]));
  });
}

/** Use the image field's fixed footprint with a local SVG symbol. No named
 * field, serialized image, external URL or authored text is introduced. */
export function installBlockGlyphs(Blockly) {
  class BlockGlyph extends Blockly.FieldImage {
    initView() {
      const group = this.getSvgRoot();
      group.append(glyph(group.ownerDocument, this.getValue()));
    }
  }
  for (const [type, definition] of Object.entries(Blockly.Blocks)) {
    if (!type.startsWith('npc_')) continue;
    const init = definition.init;
    definition.init = function () {
      init.call(this);
      if (!this.workspace.rendered) return;
      const icon = blockIcon(type);
      this.getSvgRoot().setAttribute('data-icon', icon);
      for (const input of this.inputList) {
        const first = input.fieldRow[0];
        if (first instanceof Blockly.FieldLabel) {
          const label = first.getValue();
          if (prefix.test(label)) first.setValue(label.replace(prefix, ''));
        }
      }
      this.inputList[0].insertFieldAt(0, new BlockGlyph(icon, 17, 17, ''));
    };
  }
}
