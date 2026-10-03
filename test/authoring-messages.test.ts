import assert from 'node:assert/strict';
import { authoringEnglish, authoringMessage } from '../ui/src/authoringMessages.js';
import { authoringTranslations } from '../ui/src/authoringTranslations.js';
import { getAvailableLocales, setLocale } from '../ui/src/i18n.js';

describe('Authoring chrome translations', () => {
  it('provides every owned label in all supported languages independently of dialogue text', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const values = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    } });
    try {
      assert.equal(authoringMessage('logic'), authoringEnglish.logic);
      for (const locale of getAvailableLocales()) {
        setLocale(locale);
        const dictionary = locale === 'en' ? authoringEnglish : authoringTranslations[locale];
        assert.deepEqual(Object.keys(dictionary).sort(), Object.keys(authoringEnglish).sort());
        for (const key of Object.keys(authoringEnglish)) {
          assert.equal(typeof dictionary[key], 'string'); assert.ok(dictionary[key].trim().length > 0);
          assert.equal(authoringMessage(key), dictionary[key]);
        }
      }
      for (const key of ['missing', 'toString', '__proto__']) assert.throws(() => authoringMessage(key), /AUTHORING_UNKNOWN_MESSAGE/);
    } finally {
      Reflect.deleteProperty(globalThis, 'localStorage');
      Object.defineProperties(globalThis, Object.fromEntries([['localStorage', original]].filter(entry => entry[1])));
    }
  });
});
