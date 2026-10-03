import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { projectEnglish, projectMessage } from '../ui/src/projectMessages.js';
import { projectTranslations } from '../ui/src/projectTranslations.js';

const expectedKeys = [
  'projects', 'dialogue', 'saved', 'openSaved', 'refresh', 'export', 'original',
  'checkpoint', 'undo', 'redo', 'history', 'restore', 'inspect', 'apply',
  'exportLocale', 'compatibility', 'compatibilityWarning', 'readOnly', 'preserved',
  'replace', 'manualBackup', 'manualSaved', 'saving', 'stored', 'unsaved', 'failure',
  'noSaved', 'selectDialogue', 'choose', 'fileLimit', 'invalidUtf8', 'unavailable',
  'legacyRecovery', 'newProject', 'empty', 'jsonBackup',
  'forkPreserve', 'forkRemap', 'forkPreserveWarning', 'forkRemapWarning',
  'exportPackage', 'dependencies', 'packageNotice',
].sort();

describe('Project chrome localization contracts', () => {
  const storageDescriptors = Object.fromEntries(
    Object.entries(Object.getOwnPropertyDescriptors(globalThis))
      .filter(([name]) => name === 'localStorage'),
  );

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'localStorage');
    Object.defineProperties(globalThis, storageDescriptors);
  });

  function locale(value: string) {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true, value: { getItem: () => value },
    });
  }

  it('defines exactly 43 English messages and complete nonempty translations in five locales', () => {
    assert.equal(expectedKeys.length, 43);
    assert.deepEqual(Object.keys(projectEnglish).sort(), expectedKeys);
    assert.equal(Object.isFrozen(projectEnglish), true);
    assert.equal(Object.isFrozen(projectTranslations), true);
    assert.deepEqual(Object.keys(projectTranslations).sort(), ['de', 'es', 'fr', 'ja', 'ru']);
    for (const dictionary of [projectEnglish, ...Object.values(projectTranslations)]) {
      assert.deepEqual(Object.keys(dictionary).sort(), expectedKeys);
      for (const value of Object.values(dictionary)) {
        assert.equal(typeof value, 'string');
        assert.notEqual(value.trim(), '');
      }
    }
    assert.equal(projectEnglish.compatibilityWarning,
      'Legacy compilation from retained business source; not typed IR or simulation admission.');
    assert.equal(projectEnglish.manualBackup,
      'Persistent storage is unavailable. Confirm that you will keep the downloaded project backup before replacing this draft.');
    assert.equal(projectEnglish.manualSaved,
      'Manual backup confirmed; browser-local persistence is still unavailable.');
  });

  it('resolves every translated key using the editor locale and falls back to English', () => {
    for (const [language, dictionary] of Object.entries(projectTranslations)) {
      locale(language);
      for (const key of expectedKeys) assert.equal(projectMessage(key), dictionary[key]);
    }
    locale('en');
    for (const key of expectedKeys) assert.equal(projectMessage(key), projectEnglish[key]);
    locale('unsupported');
    assert.equal(projectMessage('projects'), 'Projects');
  });

  it('rejects unknown and inherited keys instead of exposing prototype members', () => {
    locale('fr');
    for (const key of ['', 'missing', 'toString', 'constructor', '__proto__']) {
      assert.throws(() => projectMessage(key), { message: 'PROJECT_UNKNOWN_MESSAGE' });
    }
  });

  it('connects all static project controls to valid message keys and English fallback text', () => {
    const dom = new JSDOM(readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8'));
    try {
      const bindings = [
        ['summary[data-project-message="projects"]', 'projects'],
        ['label[for="projectDialogue"]', 'dialogue'],
        ['label[for="projectExportLocale"]', 'exportLocale'],
        ['label[for="pendingDialogue"]', 'selectDialogue'],
        ['#pendingOpen', 'openSaved'], ['#projectExport', 'export'],
        ['#projectExportPackage', 'exportPackage'], ['summary[data-project-message="dependencies"]', 'dependencies'],
        ['p[data-project-message="packageNotice"]', 'packageNotice'],
        ['#projectOriginal', 'original'], ['#projectCheckpoint', 'checkpoint'],
        ['#projectForkPreserve', 'forkPreserve'], ['#projectForkRemap', 'forkRemap'],
        ['#projectUndo', 'undo'], ['#projectRedo', 'redo'],
        ['label[for="savedProjects"]', 'saved'], ['#projectRefresh', 'refresh'],
        ['#projectOpenSaved', 'openSaved'], ['label[for="projectHistory"]', 'history'],
        ['#projectHistoryLoad', 'history'], ['#projectHistoryRestore', 'restore'],
        ['#projectCompatibility', 'compatibility'], ['#projectViewWarning', 'readOnly'],
        ['summary[data-project-message="inspect"]', 'inspect'],
        ['label[for="projectJson"]', 'inspect'], ['#projectJsonApply', 'apply'],
      ];
      const document = dom.window.document;
      assert.equal(document.querySelectorAll('[data-project-message]').length, bindings.length);
      for (const [selector, key] of bindings) {
        const element = document.querySelector(selector);
        assert.ok(element, selector);
        assert.equal(element.getAttribute('data-project-message'), key, selector);
        assert.equal(element.textContent, projectEnglish[key], selector);
      }
      for (const element of document.querySelectorAll('[data-project-message]')) {
        assert.ok(Object.hasOwn(projectEnglish, element.getAttribute('data-project-message')));
      }
    } finally {
      dom.window.close();
    }
  });
});
