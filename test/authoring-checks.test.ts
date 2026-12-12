import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { projectFromDialogue } from '../src/project/NpcProject.js';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { installGrid, translationCsv, csvRows } from '../ui/src/authoringGrid.js';
import { installHealth, impossible, explain, healthReport } from '../ui/src/authoringHealth.js';
let sequence = 0;
function fixture() {
  const project = projectFromDialogue({ version: 1, name: 'Merchant', root: 'hello', nodes: [
    { id: 'hello', kind: 'text', text: 'Welcome', duration: 0, choices: [{ label: 'Buy', target: 'sale' }] },
    { id: 'sale', kind: 'text', text: 'Done', duration: 0, choices: [] },
  ] }, campaignProjectFixture().semantics.targets, () => 'check-' + ++sequence);
  project.semantics.texts[0].values.fr = 'Bonjour';
  return project;
}
describe('Health preflight and translation workspace', () => {
  const cleanups = [];
  afterEach(() => cleanups.splice(0).forEach(fn => fn()));
  function setup() {
    const { window } = new JSDOM(readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8'), { url: 'https://checks.test' });
    cleanups.push(() => window.close());
    const el = id => window.document.getElementById(id);
    const draft = { project: fixture(), stamp: 1 };
    let staged, allow = false;
    const ui = { businessDraft: () => draft, stageBusinessEdit(project, stamp) {
      if (stamp !== draft.stamp) throw new Error('STALE');
      staged = project; return { stamp };
    }, async applyBusinessDraft() { if (allow) draft.project = staged; return allow; } };
    return { window, el, ui, draft, staged: () => staged, accept() { allow = true; } };
  }
  it('round-trips CSV quotes, Unicode, formula-like input and embedded line breaks, refusing malformed fields', () => {
    const values = [['name', 'fr'], ['a,b', 'é"\n'], ['=formula', "'test"], ['   +12', '-2']];
    assert.deepEqual(csvRows(translationCsv(values)), values);
    assert.deepEqual(csvRows("'=literal", false), [["'=literal"]]);
    assert.deepEqual(csvRows('id,key\n123,z\r'), [['id','key'], ['123','z']]);
    assert.deepEqual(csvRows('""'), [['']]);
    for (const text of ['"a', '"a"x', 'a"']) assert.throws(() => csvRows(text), /CSV/);
  });
  it('previews literal replacements, imports CSV atomically, records glossary and detects stale source revisions', async () => {
    const { window, el, ui, draft, accept } = setup();
    const dialog = el('gridDialog'); dialog.showModal = () => { dialog.open = true; };
    installGrid(window, ui);
    const run = name => el('grid' + name).onclick();
    await run('Title'); assert.equal(dialog.open, true); assert.equal(el('gridLocales').value, 'en, fr');
    const input = el('gridFile'), table = el('gridTable'), report = el('gridReport');
    const row = draft.project.semantics.texts[0], csv = translationCsv([['id','key','en','fr'], [row.id, row.key, 'Hello', 'Salut']]);
    const file = async files => { Object.defineProperty(input, 'files', { configurable: true, value: files }); await input.onchange(); };
    input.click = () => {}; await run('Import'); await file([]);
    await file([{ size: 2 ** 25 }]); assert.match(report.textContent, /CSV/);
    await file([{ size: 2, text: async () => 'bad' }]); assert.match(report.textContent, /CSV/);
    await file([{ size: 3, text: async () => { dialog.oninput(); return csv; } }]); assert.match(report.textContent, /CSV/);
    for (const bad of [csv + '\nmissing,key,x,y', csv + '\n' + row.id + ',bad,x,y', csv.replace(row.key, 'bad-key'), csv.replace(',"Salut"', '')]) {
      await file([{ size: bad.length, text: async () => bad }]); assert.match(report.textContent, /CSV/);
    }
    await file([{ size: csv.length, text: async () => csv }]);
    assert.equal(table.rows[1].cells[2].firstChild.value, 'Salut');
    el('gridGlossary').value = 'Welcome = Bonjour\nHello = Bonjour';
    await run('Review'); await run('Preview'); assert.match(report.textContent, /Hello → Bonjour/);
    await run('Apply'); assert.match(report.textContent, /staged/);
    el('gridFind').value = 'Hello'; el('gridReplace').value = 'Welcome again'; await run('Preview'); accept(); await run('Apply');
    assert.equal(draft.project.semantics.texts[0].values.en, 'Welcome again');
    assert.equal(table.querySelectorAll('.stale').length, 1);
    await run('Review'); assert.equal(table.querySelectorAll('.stale').length, 0);
    el('gridFind').value = ''; table.rows[1].cells[1].firstChild.value = '{name}';
    await run('Preview'); assert.equal(el('gridApply').disabled, true);
    el('gridLocales').value = 'en'; await run('Load'); assert.equal(table.rows[0].cells.length, 2);
    window.URL.createObjectURL = () => 'blob:test'; let revoked;
    window.URL.revokeObjectURL = url => { revoked = url; }; window.setTimeout = fn => fn();
    window.HTMLAnchorElement.prototype.click = function () { assert.equal(this.download, 'translations.csv'); };
    await run('Export'); assert.equal(revoked, 'blob:test');
    el('gridLocales').value = 'invalid language'; await run('Load'); assert.match(report.textContent, /LOCALE/);
  });
  it('detects provable contradictions and conservative transaction warnings', () => {
    const credit = (operator, amount) => ({ kind: 'credits', operator, amount });
    const all = (...operands) => impossible({ kind: 'all', operands });
    assert.equal(all(credit('>', 5), credit('<=', 5)), true);
    assert.equal(all(credit('>=', 5), credit('<=', 5)), false);
    assert.equal(all(credit('==', 5), credit('<', 5)), true);
    assert.equal(all({ kind: 'any', operands: [{ kind: 'constant', value: false }] }), true);
    assert.equal(all(credit('==', 5), { kind: 'not', operand: credit('==', 5) }), true);
    assert.match(explain('INVALID_PERSISTENCE_SCOPE'), /1–48/);
    assert.match(explain('PROJECT_INVALID_REFERENCE'), /target ID/); assert.match(explain('OTHER'), /field/);
    const project = fixture(), s = project.semantics;
    const [a, b] = s.nodes;
    a.entry.action = { kind: 'withdraw-blocks', typeId: 5, count: 1 };
    b.entry.action = { kind: 'grant-blocks', typeId: 5, count: 2 };
    b.reactions.push({ code: 0, nodeRef: a.id });
    s.nodes.push({ ...structuredClone(a), id: 'unused', choiceRefs: [], entry: { condition: { kind: 'constant', value: false } } });
    s.texts.push({ id: 'unused-text', key: 'unused', values: { en: 'Not used' }, placeholders: [] });
    const codes = healthReport(project).map(row => row.code);
    for (const code of ['healthPath', 'healthCondition', 'healthUnused', 'healthPayment', 'healthRepeat']) assert.ok(codes.includes(code), code);
    a.entry.action = { kind: 'adjust-credits', amount: -1 }; b.entry.action = { kind: 'adjust-credits', amount: 1 };
    assert.ok(healthReport(project).some(row => row.code === 'healthPayment'));
    assert.ok(Array.isArray(healthReport(campaignProjectFixture())));
    const broken = campaignProjectFixture();
    broken.semantics.dialogues[0].rootNodeRef = 'unknown';
    const report = healthReport(broken);
    assert.ok(report.some(item => item.code === 'healthPath'));
    assert.equal(report.filter(item => item.code === 'PROJECT_INVALID_REFERENCE' && item.detail === 'rootNodeRef').length, 1);
  });
  it('marks bound issues and previews a missing language fix under the original draft guard', async () => {
    const { window, el, ui, draft, staged } = setup();
    const block = window.document.createElement('div'), picks = [];
    const select = { selectEntity: id => picks.push(id) };
    const workspace = { getBlockById: () => ({ getSvgRoot: () => block }) };
    installHealth(window, ui, workspace, select);
    const run = () => el('healthCheck').click();
    run(); assert.equal(block.classList.contains('npcIssue'), true);
    const buttons = el('healthRows').querySelectorAll('button');
    buttons[0].click(); assert.equal(picks.length, 1);
    const preview = [...buttons].find(button => button.textContent.includes('Preview'));
    window.confirm = () => false; preview.click(); assert.equal(staged(), undefined);
    window.confirm = () => true; preview.click(); assert.match(el('healthStatus').textContent, /staged/);
    const original = ui.businessDraft;
    ui.businessDraft = () => ({ ...draft });
    run(); draft.stamp++; [...el('healthRows').querySelectorAll('button')].find(button => button.textContent.includes('Preview')).click();
    assert.match(el('healthStatus').textContent, /STALE/);
    ui.businessDraft = original; workspace.getBlockById = () => null;
    draft.project.semantics.texts.push({ id: 'unused', key: 'unused', values: { en: 'Extra', fr: 'Autre' }, placeholders: [] });
    run(); assert.equal(block.classList.contains('npcIssue'), false);
    ui.businessDraft = () => { throw new Error('DENIED'); }; run(); assert.equal(el('healthStatus').textContent, 'DENIED');
  });
});
