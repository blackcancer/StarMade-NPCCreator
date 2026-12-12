/** Real project editor integration plus controlled stale/storage refusal ports for central text forms. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { createProjectUI } from '../ui/src/projectUi.js';
import { createProjectTextsUI, projectTextDraft } from '../ui/src/projectTextsUi.js';
import { textEnglish, textTranslations, textMessage } from '../ui/src/projectTextMessages.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { setLocale, getAvailableLocales } from '../ui/src/i18n.js';
import { serializeNpcProject } from '../src/project/NpcProject.js';
import { projectTextReport } from '../src/project/ProjectTexts.js';

registerAllBlocks(Blockly);
const shell = readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8');
const source = JSON.stringify({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Hello {name}', PROJECT_ID: 'translations', MODULE_ID: 'main' } }] } });
describe('Central dialogue text authoring UI', () => {
  const opened: { dom: JSDOM; workspace?: Blockly.Workspace }[] = [];
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const restoreStorage = descriptor => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else delete globalThis.localStorage;
  };
  beforeEach(() => {
    const saved = new Map(); Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) } });
    Blockly.Events.disable(); setLocale('fr');
  });
  const projectInterfaces = [];
  afterEach(async () => {
    await Promise.all(projectInterfaces.splice(0).map(ui => ui.dispose()));
    for (const item of opened.splice(0)) { item.workspace?.dispose(); item.dom.window.close(); }
    restoreStorage(oldStorage);
    Blockly.Events.enable();
  });
  function setup() {
    const dom = new JSDOM(shell, { url: 'https://texts.test/' }), browser = dom.window, document = browser.document;
    const workspace = new Blockly.Workspace(); opened.push({ dom, workspace });
    Object.defineProperty(browser, 'indexedDB', { value: new IDBFactory() }); browser.confirm = () => true;
    let texts;
    const ui = createProjectUI({ Blockly, workspace, browser, regenerate: () => {}, onView: () => texts.refresh() });
    projectInterfaces.push(ui);
    texts = createProjectTextsUI({ projectUI: ui, document });
    const element = (id: string) => document.getElementById(id);
    const input = (key: string, value: string, type = 'input') => { const node = element('textEdit-' + key); node.value = value; node.dispatchEvent(new browser.Event(type)); };
    const file = (contents: string) => ui.onFileLoad({ target: { value: 'selected', files: [{ name: 'translations.json', size: Buffer.byteLength(contents), arrayBuffer: async () => new TextEncoder().encode(contents) }] } });
    return { ui, texts, document, browser, element, input, file };
  }
  it('has complete nonempty chrome for every supported UI locale, independent of export locale', () => {
    for (const locale of getAvailableLocales()) {
      setLocale(locale);
      for (const key of Object.keys(textEnglish)) assert.equal(typeof textMessage(key), 'string');
      if (locale !== 'en') { assert.equal(textTranslations[locale].length, Object.keys(textEnglish).length); assert.ok(textTranslations[locale].every(value => value.length)); }
    }
    assert.throws(() => textMessage('unknown'), /TEXT_UNKNOWN_MESSAGE/);
  });
  it('paces complete text-option preparation and reporting without omitting data or replacing unchanged controls', async () => {
    const t = setup(); await t.file(source);
    const project = t.ui.controller.project(), original = project.semantics.texts[0];
    for (let i = 0; i < 130; i++) project.semantics.texts.push({ ...structuredClone(original), id: 'paced-text-' + i, key: 'paced.' + i });
    await t.ui.controller.open(serializeNpcProject(project), t.ui.controller.dialogueId());
    t.texts.refresh();
    const select = t.element('textEdit-textRef'), expected = select.innerHTML, option = select.lastElementChild;
    const report = t.element('textReport').textContent; let tasks = 0;
    assert.equal(await t.texts.refreshAsync({ current: () => true, yieldTask: async () => { tasks++; } }), true);
    assert.ok(tasks >= 2); assert.equal(select.lastElementChild, option); assert.equal(select.innerHTML, expected);
    assert.equal(t.element('textReport').textContent, report); assert.equal(JSON.parse(report).texts.length, 131);
    select.lastElementChild.textContent = 'Foreign label'; tasks = 0;
    assert.equal(await t.texts.refreshAsync({ current: () => true, yieldTask: async () => {
      tasks++;
      if (tasks <= 3) assert.equal(select.lastElementChild.textContent, 'Foreign label');
      else assert.equal(select.innerHTML, expected, 'Complete controls publish before the independent reporting task');
    } }), true);
    assert.ok(tasks >= 4); assert.equal(select.innerHTML, expected);
    assert.equal(t.element('textReport').textContent, report);
  });

  it('never publishes obsolete text phases over newer user input, explicit refresh or a retired owner', async () => {
    const t = setup(); await t.file(source); const report = t.element('textReport').textContent;
    assert.equal(await t.texts.refreshAsync({ current: () => false, yieldTask: assert.fail }), false);
    for (const phase of ['owner', 'refresh', 'check', 'input', 'source']) {
      let active = true, tasks = 0;
      assert.equal(await t.texts.refreshAsync({ current: () => active, yieldTask: async () => {
        assert.equal(++tasks, 1, 'Each cancellation happens during the first owned text task');
        if (phase === 'owner') active = false;
        if (phase === 'refresh') t.texts.refresh();
        if (phase === 'check') t.texts.check();
        if (phase === 'input') t.input('locales', 'en');
        if (phase === 'source') {
          const draft = t.ui.businessDraft(); draft.project.project.name = 'Newer source';
          t.ui.stageBusinessEdit(draft.project, draft.stamp);
        }
      } }), false, phase);
      assert.equal(t.element('textReport').textContent, report, phase);
    }
    assert.equal(await t.texts.refreshAsync({ current: () => true, yieldTask: async () => {} }), true);
  });

  it('retains text refusals and cannot clobber a newer report after a late task or host failure', async () => {
    const t = setup();
    assert.equal(await t.texts.refreshAsync({ current: () => true, yieldTask: assert.fail }), false);
    assert.match(t.element('textStatus').textContent, /AUTHORING_BUSINESS_UNAVAILABLE/);
    await t.file(source);
    for (const retireAt of [1, 2]) {
      let tasks = 0, active = true;
      assert.equal(await t.texts.refreshAsync({ current: () => active, yieldTask: async () => {
        if (++tasks === retireAt) active = false;
      } }), false);
    }
    const original = t.ui.businessView; let reads = 0;
    t.ui.businessView = () => { const result = original(); return ++reads > 1 ? { ...result, stamp: 'revoked' } : result; };
    assert.equal(await t.texts.refreshAsync({ current: () => true, yieldTask: async () => {} }), false);
    assert.equal(reads, 2);
    t.ui.businessView = original;
    const error = new Error('Text task refused');
    await assert.rejects(t.texts.refreshAsync({ current: () => true, yieldTask: async () => { throw error; } }), candidate => candidate === error);
    assert.equal(await t.texts.refreshAsync({ current: () => true, yieldTask: async () => {} }), true);
  });

  it('guards reentrant text hosts during construction, final reads, fallback reporting and late failures', async () => {
    const t = setup(); await t.file(source); const select = t.element('textEdit-textRef');
    const report = t.element('textReport').textContent;
    // The host may revoke between the outer loop check and a generator phase.
    for (const limit of [4, 8]) {
      let checks = 0;
      assert.equal(await t.texts.refreshAsync({ current: () => ++checks < limit, yieldTask: async () => {} }), false);
      assert.equal(checks, limit); assert.equal(t.element('textReport').textContent, report);
    }
    const original = t.ui.businessView, reporting = t.ui.reportBusinessTexts;
    delete t.ui.reportBusinessTexts;
    assert.equal(await t.texts.refreshAsync({ current: () => true, yieldTask: async () => {} }), true);
    let reads = 0;
    t.ui.businessView = () => { const value = original(); return ++reads === 3 ? { ...value, stamp: 'late foreign stamp' } : value; };
    assert.equal(await t.texts.refreshAsync({ current: () => true, yieldTask: async () => {} }), false);
    assert.equal(reads, 3); assert.equal(t.element('textReport').textContent, report);
    t.ui.businessView = original; t.ui.reportBusinessTexts = reporting;
    let active = true;
    t.ui.businessView = () => { active = false; throw new Error('Retired text host refusal'); };
    assert.equal(await t.texts.refreshAsync({ current: () => active, yieldTask: assert.fail }), false);
    assert.doesNotMatch(t.element('textStatus').textContent, /Retired text host refusal/);
    t.ui.businessView = original;
    const project = t.ui.controller.project(), originalText = project.semantics.texts[0];
    for (let i = 0; i < 64; i++) project.semantics.texts.push({ ...structuredClone(originalText), id: 'guarded-' + i, key: 'guarded.' + i });
    await t.ui.controller.open(serializeNpcProject(project), t.ui.controller.dialogueId()); t.texts.refresh();
    const expected = select.innerHTML;
    select.lastElementChild.textContent = 'Foreign'; let checks = 0;
    assert.equal(await t.texts.refreshAsync({ current: () => ++checks < 6, yieldTask: async () => {} }), false);
    assert.equal(select.lastElementChild.textContent, 'Foreign');
    active = true; reads = 0;
    t.ui.businessView = () => { const value = original(); if (++reads === 2) active = false; return value; };
    assert.equal(await t.texts.refreshAsync({ current: () => active, yieldTask: async () => {} }), false);
    assert.equal(reads, 2); assert.equal(select.lastElementChild.textContent, 'Foreign');
    t.ui.businessView = original;
    assert.equal(await t.texts.refreshAsync({ current: () => true, yieldTask: async () => {} }), true);
    assert.equal(select.innerHTML, expected);
  });
  it('uses one immutable snapshot for the complete report but a fresh guarded draft for explicit checks', async () => {
    const t = setup(); assert.equal(await t.file(source), true);
    const original = t.ui.businessView, detached = t.ui.businessDraft; let reads = 0, detachedReads = 0;
    t.ui.businessView = () => { reads++; return original(); };
    t.ui.businessDraft = () => { detachedReads++; return detached(); };
    t.texts.refresh(); assert.equal(reads, 1); assert.equal(detachedReads, 0);
    const report = JSON.parse(t.element('textReport').textContent);
    assert.equal(report.texts.length, t.ui.controller.project().semantics.texts.length);
    assert.deepEqual(report.diagnostics, []);
    t.element('textCheck').click(); assert.equal(reads, 1);
    assert.equal(detachedReads, 1, 'explicit checks still obtain the current guarded snapshot');
  });
  it('matches the public full report, rejects foreign stamps and keeps the checked legacy reporting fallback', async () => {
    const t = setup(); await t.file(source);
    const draft = t.ui.businessView(), expected = projectTextReport(draft.project, ['en', 'fr']);
    assert.deepEqual(t.ui.reportBusinessTexts(draft.stamp, '', null, ['en', 'fr']), expected);
    assert.throws(() => t.ui.reportBusinessTexts(Object.freeze({}), '', null, ['en']), /AUTHORING_STALE_BUSINESS_DRAFT/);
    const report = t.ui.reportBusinessTexts;
    Reflect.deleteProperty(t.ui, 'reportBusinessTexts');
    t.texts.refresh(); assert.equal(t.texts.check().texts.length, draft.project.semantics.texts.length);
    const id = draft.project.semantics.texts[0].id; t.input('textRef', id, 'change');
    t.input('values', JSON.stringify({ en: 'Checked legacy {name}', fr: 'Ancien contrôle {name}' }));
    assert.deepEqual(t.texts.check().diagnostics, []);
    t.ui.reportBusinessTexts = report;
    assert.deepEqual(t.texts.check().diagnostics, []);
    assert.equal(t.ui.controller.project().semantics.texts[0].values.en, 'Hello {name}');
  });
  it('preserves actual unchanged text options and input selection without skipping their complete report', async () => {
    const t = setup(); await t.file(source);
    t.input('textRef', t.ui.controller.project().semantics.texts[0].id, 'change');
    t.input('values', JSON.stringify({ en: 'Retained {name}', fr: 'Conservé {name}' }));
    const select = t.element('textEdit-textRef'), option = select.lastElementChild;
    const values = t.element('textEdit-values'); values.focus(); values.setSelectionRange(4, 12);
    const before = t.element('textReport').textContent;
    t.texts.refresh();
    assert.equal(select.lastElementChild, option);
    assert.equal(values.selectionStart, 4); assert.equal(values.selectionEnd, 12);
    assert.equal(t.element('textReport').textContent, before);
    assert.equal(JSON.parse(before).texts.length, t.ui.controller.project().semantics.texts.length);
  });
  it('repairs the actual complete option list rather than trusting a previous render', async () => {
    const t = setup(); await t.file(source);
    const select = t.element('textEdit-textRef'), expected = [...select.children].map(option => [option.value, option.textContent]);
    for (const kind of ['value', 'label', 'type', 'length']) {
      if (kind === 'value') select.lastElementChild.value = 'foreign';
      if (kind === 'label') select.lastElementChild.textContent = 'Foreign label';
      if (kind === 'type') { const node = t.document.createElement('div'); node.value = expected[1][0]; node.textContent = expected[1][1]; select.lastElementChild.replaceWith(node); }
      if (kind === 'length') select.append(t.document.createElement('option'));
      t.texts.refresh();
      assert.deepEqual([...select.children].map(option => [option.tagName, option.value, option.textContent]), expected.map(([value, label]) => ['OPTION', value, label]));
    }
  });
  it('attaches a changed complete option list once and repairs foreign report text while retaining unchanged controls', async () => {
    const t = setup(); await t.file(source);
    const select = t.element('textEdit-textRef'), native = select.replaceChildren;
    let attachments = 0;
    select.replaceChildren = function (...nodes) { attachments++; return native.apply(this, nodes); };
    const originalReport = t.element('textReport').textContent;
    select.lastElementChild.textContent = 'Foreign label'; t.texts.refresh();
    assert.equal(attachments, 1); assert.equal(select.children.length, t.ui.controller.project().semantics.texts.length + 1);
    const first = select.firstElementChild;
    t.element('textReport').textContent = 'Foreign report'; t.texts.refresh();
    assert.equal(attachments, 1); assert.equal(select.firstElementChild, first);
    assert.equal(t.element('textReport').textContent, originalReport);
  });
  it('restores host locale-storage descriptors without retaining the test-owned storage', () => {
    const current = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    restoreStorage(undefined); assert.equal(Object.hasOwn(globalThis, 'localStorage'), false);
    restoreStorage(current); assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), current);
  });
  it('edits a central text through the real project boundary, retains IDs/translations and supports undo/redo', async () => {
    const t = setup(); assert.equal(await t.file(source), true);
    const before = t.ui.controller.project(), id = before.semantics.texts[0].id;
    assert.match(t.element('projectTextsPanel').textContent, /Textes de dialogue/);
    t.input('textRef', id, 'change'); t.input('key', 'greeting.shared');
    t.input('values', JSON.stringify({ en: 'Hello {name}', fr: '<img src=x onerror=boom> Bonjour {name}' }));
    t.input('placeholders', JSON.stringify([{ name: 'name', type: 'text' }]));
    t.input('locales', 'en,fr'); assert.deepEqual(t.texts.check().diagnostics, []);
    assert.equal(await t.texts.apply(), true, t.element('textStatus').textContent);
    const saved = t.ui.controller.project(); assert.equal(saved.semantics.dialogueLocale, 'en'); assert.equal(saved.semantics.texts[0].id, id);
    assert.equal(saved.semantics.texts[0].values.fr, '<img src=x onerror=boom> Bonjour {name}');
    assert.equal(t.element('projectTextsPanel').querySelector('img'), null);
    assert.deepEqual(saved.semantics.nodes, before.semantics.nodes); assert.match(t.element('textStatus').textContent, /Texte central appliqué/);
    assert.equal(await t.ui.controller.undo(), true); assert.equal(t.ui.controller.project().semantics.texts[0].key, before.semantics.texts[0].key);
    assert.equal(await t.ui.controller.redo(), true); assert.equal(t.ui.controller.project().semantics.texts[0].key, 'greeting.shared');
  });
  it('retains malformed raw JSON in the existing project draft and never replaces business text on failed apply', async () => {
    const t = setup(); await t.file(source); const original = serializeNpcProject(t.ui.controller.project()), id = t.ui.controller.project().semantics.texts[0].id;
    t.input('textRef', id, 'change'); t.input('values', '{not-json');
    assert.equal(projectTextDraft(t.ui.businessDraft().project).values, '{not-json');
    assert.equal(await t.texts.apply(), false); assert.equal(serializeNpcProject(t.ui.controller.project()), original);
    t.texts.refresh(); assert.equal(t.element('textEdit-values').value, '{not-json');
    t.input('values', JSON.stringify({ en: 'Hello {name}' }));
    t.input('locales', 'fr'); t.element('textCheck').click(); assert.match(t.element('textStatus').textContent, /PROJECT_MISSING_TRANSLATION/);
    t.input('locales', 'en,'); assert.equal(t.texts.check(), null); assert.match(t.element('textStatus').textContent, /PROJECT_TEXT_LOCALE/);
  });
  it('applies incomplete translation drafts as data, blocks export and permits explicit repair', async () => {
    const t = setup(); await t.file(source); const id = t.ui.controller.project().semantics.texts[0].id;
    t.input('textRef', id, 'change'); t.input('values', JSON.stringify({ fr: 'Bonjour {name}' }));
    assert.equal(await t.texts.apply(), true, t.element('textStatus').textContent); assert.throws(() => t.ui.compile(), /PROJECT_MISSING_TRANSLATION/);
    t.input('values', JSON.stringify({ en: 'Hello {name}', fr: 'Bonjour {name}' }));
    assert.equal(await t.texts.apply(), true, t.element('textStatus').textContent); assert.doesNotMatch(t.ui.compile(), /ERREUR|ERROR/);
  });
  it('refuses stale inputs and selection, yet keeps their local form strings visible', async () => {
    const t = setup(); await t.file(source); const id = t.ui.controller.project().semantics.texts[0].id;
    t.input('textRef', id, 'change');
    const changed = t.ui.controller.project(); changed.project.name = 'Newer authority';
    await t.ui.controller.open(serializeNpcProject(changed), t.ui.controller.dialogueId());
    t.input('key', 'stale.key'); assert.match(t.element('textStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.equal(t.element('textEdit-key').value, 'stale.key'); assert.equal(await t.texts.apply(), false);
    t.input('textRef', '', 'change'); assert.match(t.element('textStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.notEqual(t.ui.controller.project().semantics.texts[0].key, 'stale.key');
  });
  it('handles absent projects, malformed form metadata, empty selection and unknown text IDs explicitly', async () => {
    const t = setup(); t.texts.refresh(); assert.match(t.element('textStatus').textContent, /AUTHORING_BUSINESS_UNAVAILABLE/);
    assert.equal(t.texts.check(), null); assert.equal(await t.texts.apply(), false);
    await t.file(source); t.input('textRef', '', 'change'); assert.equal(t.element('textEdit-values').value, '{}');
    assert.equal(await t.texts.apply(), false); assert.match(t.element('textStatus').textContent, /PROJECT_TEXT_NOT_FOUND/);
    const option = t.document.createElement('option'); option.value = 'unknown'; t.element('textEdit-textRef').append(option);
    t.input('textRef', 'unknown', 'change'); assert.match(t.element('textStatus').textContent, /PROJECT_TEXT_NOT_FOUND/);
    const draft = t.ui.businessDraft();
    for (const value of [null, [], {}, { version: 2 }, { version: 1, textRef: '', key: '', values: 1, placeholders: '[]', locales: '' },
      { version: 1, textRef: '', key: '', values: '{}', placeholders: '[]', locales: '', extra: '' }]) {
      const next = structuredClone(draft.project); next.presentation.navigation.textEditing = value;
      assert.throws(() => projectTextDraft(next), /PROJECT_TEXT_DRAFT/);
    }
    const next = structuredClone(draft.project); next.presentation.navigation.textEditing = null;
    t.ui.stageBusinessEdit(next, draft.stamp); t.texts.refresh(); assert.match(t.element('textStatus').textContent, /PROJECT_TEXT_DRAFT/);
  });
  it('serializes applies, reports a refused host commit honestly and retains the staged JSON for retry', async () => {
    const t = setup(); await t.file(source); t.input('textRef', t.ui.controller.project().semantics.texts[0].id, 'change');
    t.input('values', JSON.stringify({ en: 'Changed {name}', fr: 'Modifié {name}' }));
    const original = t.ui.applyBusinessDraft;
    let release, attempted;
    const called = new Promise(resolve => { attempted = resolve; });
    const pending = new Promise(resolve => { release = resolve; });
    t.ui.applyBusinessDraft = async () => { attempted(); return pending; };
    t.element('textApply').click(); await called;
    assert.equal(t.element('textApply').disabled, true); assert.equal(await t.texts.apply(), false);
    release(false);
    for (let n = 0; n < 100 && t.element('textApply').disabled; n++) await new Promise(resolve => setTimeout(resolve, 1));
    assert.equal(t.element('textApply').disabled, false); assert.match(t.element('textStatus').textContent, /brouillon/);
    assert.equal(t.ui.controller.project().semantics.texts[0].values.en, 'Hello {name}');
    assert.equal(t.ui.businessDraft().project.semantics.texts[0].values.en, 'Changed {name}');
    t.ui.applyBusinessDraft = async () => { throw new Error('PROJECT_STORAGE_UNAVAILABLE'); };
    assert.equal(await t.texts.apply(), false); assert.equal(t.element('textApply').disabled, false);
    assert.match(t.element('textStatus').textContent, /PROJECT_STORAGE_UNAVAILABLE/);
    t.ui.applyBusinessDraft = original; assert.equal(await t.texts.apply(), true, t.element('textStatus').textContent);
  });
  it('rejects a mismatched view stamp independently of the underlying project JSON guards', async () => {
    const t = setup(); await t.file(source);
    const original = t.ui.businessDraft, view = t.ui.businessView; let generation = 0;
    t.ui.businessDraft = () => ({ ...original(), stamp: 'controlled-stamp-' + generation });
    t.ui.businessView = () => Object.freeze({ ...view(), stamp: 'controlled-stamp-' + generation });
    t.texts.refresh(); generation++;
    t.input('key', 'stale-view'); assert.match(t.element('textStatus').textContent, /AUTHORING_STALE_BUSINESS_DRAFT/);
    assert.equal(await t.texts.apply(), false);
    assert.notEqual(t.ui.controller.project().semantics.texts[0].key, 'stale-view');
  });
  it('releases the busy flag even if the host status element fails while reporting a rejected commit', async () => {
    const t = setup(); await t.file(source); t.input('textRef', t.ui.controller.project().semantics.texts[0].id, 'change');
    t.ui.applyBusinessDraft = async () => {
      Object.defineProperty(t.element('textStatus'), 'textContent', { configurable: true, set() { throw new Error('STATUS_HOST_FAILURE'); } });
      throw new Error('PROJECT_STORAGE_UNAVAILABLE');
    };
    await assert.rejects(t.texts.apply(), /STATUS_HOST_FAILURE/);
    assert.equal(t.element('textApply').disabled, false);
    delete t.element('textStatus').textContent;
  });
});
