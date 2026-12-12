import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { createNpcProject, compileProjectDialogue } from '../src/project/NpcProject.js';
import { appendProjectNpc } from '../src/project/ProjectCreation.js';
import { installShop, shop } from '../ui/src/projectShop.js';

describe('Catalogue merchant', () => {
  it('creates independent stock-bound offers, only after explicit consent, and refuses oversize or fractional requests', () => {
    const { window } = new JSDOM(readFileSync('ui/shell.html','utf8'));
    let sequence = 0, accepted = false, result;
    const id = () => 'id-' + ++sequence;
    const initial = createNpcProject('Trade', { engine: 'test', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, id);
    const { project, dialogueId } = appendProjectNpc(initial, { name: 'Merchant', dialogueName: 'Shop', text: 'Welcome', scope: { projectId: 'demo', moduleId: 'shop' } }, id);
    const items = [{ typeId: 5, name: 'Ore', price: 4 }, { typeId: 6, name: 'Ice', price: 12 }];
    assert.throws(() => shop(project, dialogueId, [], 5, id), /SHOP_EXPECTED/);
    assert.throws(() => shop(project, dialogueId, Array(25).fill(items[0]), 5, id), /SHOP_EXPECTED/);
    assert.throws(() => shop(project, dialogueId, items, 0.1, id), /SHOP_EXPECTED/);
    assert.throws(() => shop(project, dialogueId, items, -1, id), /SHOP_EXPECTED/);
    window.confirm = () => accepted;
    installShop(window, { businessView: () => ({ project }), controller: { dialogueId: () => dialogueId }, stageBusinessEdit: p => { result = p; } }, { category: () => items });
    const button = window.document.getElementById('shopStage'), report = window.document.getElementById('catalogStatus');
    button.click(); assert.equal(result, undefined); accepted = true; button.click();
    assert.ok(result, report.textContent);
    assert.deepEqual(result.semantics.moduleInstances.map(row => row.parameters.item), [5, 6]);
    assert.ok(compileProjectDialogue(result, dialogueId).lua);
    window.document.getElementById('shopStock').value = ''; button.click(); assert.match(report.textContent, /SHOP_EXPECTED/);
    window.close();
  });
});
