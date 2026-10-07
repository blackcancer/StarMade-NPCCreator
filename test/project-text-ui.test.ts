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
  afterEach(() => {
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
    const original = t.ui.businessDraft; let generation = 0;
    t.ui.businessDraft = () => ({ ...original(), stamp: 'controlled-stamp-' + generation });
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
