import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { JSDOM } from 'jsdom';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import * as i18n from '../ui/src/i18n.js';
import { updateVariableReferenceWarnings } from '../ui/src/varSync.js';
import { initHelpPanel } from '../ui/src/help.js';
import { generateAndShow } from '../ui/src/ui.js';
import { compileWorkspace as compileForContext } from '../ui/src/compileWorkspace.js';

import { TOOLBOX_XML, createToolboxElement } from '../ui/src/toolbox.js';
import { createGenerator } from "../ui/src/generator/core.js";
let generationContext = createGenerator();
function generateWorkspaceLua(workspace, name) {
  const { lua, state } = compileForContext(workspace, name);
  generationContext = createGenerator(state);
  return lua;
}


describe('Localization contracts', () => {
  it('scopes synchronous private capture locales, restores nested scopes and never writes user preferences', () => {
    const before = i18n.getLocale();
    for (const locale of i18n.getAvailableLocales()) {
      assert.equal(i18n.withLocale(locale, () => i18n.getLocale()), locale);
      assert.equal(i18n.getLocale(), before);
    }
    assert.equal(i18n.withLocale('fr', () => {
      assert.equal(i18n.withLocale('ja', () => i18n.getLocale()), 'ja'); return i18n.getLocale();
    }), 'fr');
    assert.throws(() => i18n.withLocale('unknown', () => assert.fail('invalid scope ran')), /INVALID_CAPTURE_LOCALE/);
    assert.throws(() => i18n.withLocale('de', () => { throw new Error('Capture refused'); }), /Capture refused/);
    assert.equal(i18n.getLocale(), before);
  });
  it('translates structured observation controls without rewriting data-only contracts or dropdown values', () => {
    const previousStorage = globalThis.localStorage;
    const keys = ['Standard preset', 'Structured observation', 'Unchanged', 'Round down', 'Round up seconds',
      'Structured profile ignores the preset selector.',
      'INVALID_DISPLAY_READ_JSON: Supply a complete bounded JSON observation.',
      'INVALID_DISPLAY_READ_MODE: Choose a standard or declared observation.'];
    const fields = { READ_MODE: 'declared', READ_CONTRACT: '{"kind":"memory-text","key":"Round down","defaultValue":"Unchanged"}',
      TRANSFORM: 'identity', TEXT: 'Authored %s', MS: 1001 };
    try {
      for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
        globalThis.localStorage = { getItem: () => locale };
        for (const key of keys) if (locale !== 'en') {
          assert.ok(i18n.hasTranslation(key, locale)); assert.notEqual(i18n.t(key), key);
        }
        const state = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_say_value', fields }] } };
        assert.deepEqual(i18n.localizeWorkspaceState(state).blocks.blocks[0].fields, fields);
      }
    } finally { globalThis.localStorage = previousStorage; }
  });

  it('translates declared custom controls and diagnostics without rewriting source, contracts or literals', () => {
    const previousStorage = globalThis.localStorage;
    const keys = ['Lua source profile', 'Existing profile', 'Declared contract', 'Effect contract (JSON)',
      'Literal parameter bindings (JSON)', 'Declarations describe intent, not a sandbox.',
      'INVALID_CUSTOM_SOURCE_MODE', 'INVALID_CUSTOM_DECLARATION_JSON: EFFECT_CONTRACT',
      'INVALID_CUSTOM_DECLARATION_JSON: PARAMETER_BINDINGS',
      'CONNECTED_CUSTOM_RESULTS: Disconnect removed result branches before changing the contract.'];
    const fields = { NAME: 'Declared contract', BODY: 'print("Existing profile")\nreturn 0', SOURCE_MODE: 'declared',
      EFFECT_CONTRACT: '{"meaning":"Declared contract"}', PARAMETER_BINDINGS: '[{"name":"label","value":"Lua source profile"}]' };
    try {
      for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
        globalThis.localStorage = { getItem: () => locale };
        for (const key of keys) {
          if (locale !== 'en') { assert.ok(i18n.hasTranslation(key, locale)); assert.notEqual(i18n.t(key), key); }
          assert.equal(i18n.localizeDiagnostic(key), i18n.t(key));
        }
        const state = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_custom_hook', fields }] } };
        assert.deepEqual(i18n.localizeWorkspaceState(state).blocks.blocks[0].fields, fields);
      }
    } finally { globalThis.localStorage = previousStorage; }
  });

  it('constructs the actual localized toolbox with the paid activation block in every locale', () => {
    const dom = new JSDOM('');
    const previousDocument = globalThis.document;
    const previousStorage = globalThis.localStorage;
    globalThis.document = dom.window.document;
    try {
      for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
        globalThis.localStorage = { getItem: () => locale };
        assert.equal(i18n.getLocale(), locale);
        const toolbox = createToolboxElement();
        assert.equal(toolbox.tagName.toLowerCase(), 'xml');
        assert.equal(toolbox.id, 'toolbox');
        assert.equal(toolbox.querySelectorAll('block[type="npc_paid_activate"]').length, 1);
        assert.equal(toolbox.querySelector('block[type="npc_paid_activate"]').parentElement.getAttribute('name'), i18n.t('⚡ World'));
        assert.equal(toolbox.querySelector('block[type="npc_sqlite_table"]').parentElement.getAttribute('name'), '💾 HSQLDB');
        assert.doesNotMatch(toolbox.textContent + [...toolbox.querySelectorAll('category')].map(node => node.getAttribute('name')).join(' '), /sqlite/i);
        assert.equal(toolbox.querySelectorAll('block').length, TOOLBOX_XML.match(/<block /g).length);
        assert.notEqual(toolbox, createToolboxElement(), 'each construction must have independent DOM ownership');
      }
    } finally {
      globalThis.document = previousDocument;
      globalThis.localStorage = previousStorage;
      dom.window.close();
    }
  });

  it('localizes parameterized compiler errors without altering names or error codes', () => {
    const cases = [
      ['AMBIGUOUS_RUNTIME_VARIABLE: ', 'AMBIGUOUS_RUNTIME_VARIABLE: Choose a unique variable name: {name}.'],
      ['DUPLICATE_PERSISTENCE_TABLE: ', 'DUPLICATE_PERSISTENCE_TABLE: Keep one declaration for table {name}.'],
      ['RESERVED_PERSISTENCE_TABLE: ', 'RESERVED_PERSISTENCE_TABLE: Choose a non-reserved table name instead of {name}.'],
      ['UNDECLARED_PERSISTENCE_TABLE: Add an enabled table declaration for ', 'UNDECLARED_PERSISTENCE_TABLE: Add an enabled table declaration for {name}.'],
    ];
    const dom = new JSDOM('<input id="scriptName"><pre id="luaOutput"></pre><div id="statusBar"></div>');
    globalThis.document = dom.window.document;
    try {
      const name = '<img onerror=bad()>_%s_{literal}';
      for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
        globalThis.localStorage = { getItem: () => locale };
        for (const [prefix, template] of cases) {
          const raw = prefix + name, expected = i18n.t(template, { name });
          if (locale !== 'en') assert.ok(i18n.hasTranslation(template, locale));
          assert.equal(i18n.localizeDiagnostic(raw), expected);
          assert.ok(expected.includes(name));
          assert.equal(expected.split(':')[0], raw.split(':')[0]);
          const error = new Error(raw);
          assert.equal(generateAndShow(() => { throw error; }), false);
          assert.ok(document.getElementById('luaOutput').textContent.includes(expected));
          assert.equal(document.querySelectorAll('img').length, 0);
          assert.equal(error.message, raw);
        }
        assert.equal(i18n.localizeDiagnostic('AMBIGUOUS_RUNTIME_VARIABLE'), 'AMBIGUOUS_RUNTIME_VARIABLE');
      }
    } finally { dom.window.close(); }
  });
  it('localizes generated paid defaults without rewriting authored confirmation text', () => {
    registerAllBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    try {
      const root = workspace.newBlock('npc_greeting');
      root.setFieldValue('paid_locale', 'PROJECT_ID');
      root.setFieldValue('main', 'MODULE_ID');
      const choice = workspace.newBlock('npc_choice');
      const paid = workspace.newBlock('npc_paid_activate');
      root.getInput('CHOICES').connection.connect(choice.previousConnection);
      choice.getInput('ACTIONS').connection.connect(paid.previousConnection);
      paid.setFieldValue('My authored confirmation', 'PENDING_TEXT');
      paid.setFieldValue('My button', 'CONFIRM_LABEL');
      for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
        globalThis.localStorage = { getItem: () => locale };
        generateWorkspaceLua(workspace, 'paid-locale');
        const texts = generationContext.state.nodes.map(node => node.text);
        for (const key of ['Processing...', 'Activation confirmed.', 'Activation refused. Payment refunded.', 'Not enough credits.']) {
          assert.ok(texts.includes(i18n.t(key)), locale + ': ' + key);
        }
        assert.ok(texts.includes('My authored confirmation'));
        assert.ok(generationContext.state.nodes.some(node => node.choices.some(choice => choice.label === 'My button')));
      }
    } finally { workspace.dispose(); }
  });
  it('localizes compiler diagnostics in both output and status without altering raw errors', () => {
    const keys = [
      'UNSUPPORTED_NATIVE_TUTORIAL: StarMade 0.304.7 no longer runs legacy tutorials.',
      'MISSING_ROOT: Add an enabled top-level greeting.',
      'MULTIPLE_ROOTS: Keep exactly one enabled top-level greeting.',
      'DISABLED_CONDITION: Enable or disconnect a condition used by an active action.',
      'WORKSPACE_RECOVERY_REQUIRED: Export the recovery workspace before generating Lua.',
      ...['projectId', 'moduleId'].map(field => 'INVALID_PERSISTENCE_SCOPE: ' + field + ' must contain 1-48 lowercase letters, digits or underscores, starting with a letter or digit.'),
    ];
    const dom = new JSDOM('<input id="scriptName"><pre id="luaOutput"></pre><div id="statusBar"></div>');
    const previous = globalThis.document;
    globalThis.document = dom.window.document;
    try {
      for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
        globalThis.localStorage = { getItem: () => locale };
        for (const key of keys) {
          const error = new Error(key);
          const translated = i18n.localizeDiagnostic(key);
          if (locale !== 'en') {
            assert.ok(i18n.hasTranslation(key, locale), locale + ': ' + key);
            assert.notEqual(translated, key);
          }
          assert.equal(translated.split(':')[0], key.split(':')[0]);
          assert.equal(generateAndShow(() => { throw error; }), false);
          assert.equal(document.getElementById('luaOutput').textContent,
            i18n.t('-- ERROR: {message}', { message: translated }));
          assert.ok(document.getElementById('statusBar').textContent.includes(translated));
          assert.equal(error.message, key);
        }
        const unknown = 'UNKNOWN_RUNTIME_ERROR: <img src=x onerror=bad()>';
        assert.equal(generateAndShow(() => { throw new Error(unknown); }), false);
        assert.ok(document.getElementById('luaOutput').textContent.includes(unknown));
        assert.equal(document.querySelectorAll('img').length, 0);
      }
    } finally {
      globalThis.document = previous;
      dom.window.close();
    }
  });
  it('provides localized persistence and import safety guidance in every help panel', () => {
    const dom = new JSDOM('<div id="helpOutput"></div>');
    const previous = globalThis.document;
    globalThis.document = dom.window.document;
    try {
      const texts = new Set();
      for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
        initHelpPanel(locale);
        const panel = document.getElementById('helpOutput');
        const safety = panel.querySelector('[data-help-topic="safety"]');
        assert.ok(safety, locale);
        assert.equal(safety.querySelectorAll('li').length, 6, locale);
        for (const token of ['projectId', 'moduleId', 'HSQLDB', 'JSON', 'Lua']) {
          assert.ok(safety.textContent.includes(token), locale + ': ' + token);
        }
        assert.match(safety.textContent, /1.{0,3}48/);
        assert.equal(safety.querySelectorAll('script, iframe, input').length, 0);
        texts.add(safety.textContent);
      }
      assert.equal(texts.size, 6, 'each locale must have its own explanation');
      initHelpPanel('en');
      assert.doesNotMatch(document.body.textContent, /auto-advances to the next block after the timer/);
      assert.doesNotMatch(document.body.textContent, /Hook-less blocks.*import as Say/);
      initHelpPanel('fr');
      assert.doesNotMatch(document.body.textContent, /avance automatiquement après le minuteur/);
    } finally {
      globalThis.document = previous;
      dom.window.close();
    }
  });
  it('documents all authoring topics and native storage names in every help locale', () => {
    const dom = new JSDOM('<div id="helpOutput"></div>');
    globalThis.document = dom.window.document;
    try {
      const topics = ['dialog', 'logic', 'variables', 'placeholders', 'quests', 'persistence', 'comments', 'disabled', 'import'];
      for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
        initHelpPanel(locale);
        for (const topic of topics) {
          const cards = document.querySelectorAll('[data-help-topic="' + topic + '"]');
          assert.equal(cards.length, 1, locale + ': ' + topic);
          assert.ok(cards[0].querySelector('h3').textContent.trim().length > 0);
        }
        const placeholders = document.querySelector('[data-help-topic="placeholders"]').textContent;
        for (const token of ['{name}', '{partner}', '{faction}', '{owner}', '{self}', '{entity}', '%s']) assert.ok(placeholders.includes(token), locale + ': ' + token);
        const persistence = document.querySelector('[data-help-topic="persistence"]').textContent;
        for (const token of ['lib/hsqldb.jar', 'npc_quests', 'npc_memory', 'npc_reputation', 'npc_cooldowns', 'npc_shop_stock', 'npc_world_state']) assert.ok(persistence.includes(token), locale + ': ' + token);
        assert.ok(!persistence.includes('world:'), locale);
        assert.ok(document.querySelector('[data-help-topic="disabled"]').textContent.includes('-- [DISABLED]'));
        assert.equal(document.querySelectorAll('script, iframe, input').length, 0);
      }
    } finally { dom.window.close(); }
  });
  it('translates toll refund, queued activation and structure setup guidance', () => {
    const keys = [
      'Continue',
      '✅ Success →',
      'Processing...',
      'Paid activation',
      'Confirmation text',
      '❌ Refunded →',
      '❌ Not enough credits →',
      'Not enough credits.',
      'Activation pending. Continue to check again; no additional payment.',
      'Activation confirmed.',
      'Activation refused. Payment refunded.',
      'Activation requested or already set. Check the gate before proceeding.',
      'Purchase cooldown (optional)',
      'Quest handover (optional)',
      'Operation ID',
      'seconds',
      'The activation request failed. Your 5 000 credits have been refunded.',
      "Install a Plex Door (block 122) at local coordinates 10, 0, 5 on this NPC's affinity structure. Opening a native door requires OFF, not ON. Use a persistent player-built ship or station; regenerated shops are refused before payment.",
    ];
    for (const locale of ['fr', 'de', 'es', 'ru', 'ja']) {
      globalThis.localStorage = { getItem: () => locale };
      for (const key of keys) {
        assert.equal(i18n.hasTranslation(key, locale), true, locale + ': ' + key);
        assert.notEqual(i18n.t(key), key);
      }
    }
  });
  it('translates known recovery and import failures only at the presentation boundary', () => {
    const keys = ["RECOVERY_BLOCKED: Close older editor tabs and reload.","RECOVERY_ABORTED: Checkpoint was not saved.","RECOVERY_CONFLICT: Another tab changed the saved draft. Export your work before restoring.","RECOVERY_INVALID_RECORD: Saved data is retained; export it before repairing storage.","RECOVERY_NOT_READY: Restore or export saved recovery before replacing work.","RECOVERY_AVAILABLE: Existing work was kept. Use Restore saved draft or export both drafts.","RECOVERY_NO_PREVIOUS: No pre-replacement checkpoint exists.","RECOVERY_EMPTY: No saved recovery exists.","RECOVERY_NAME_LIMIT: Script name exceeds 1024 characters.","RECOVERY_SIZE_LIMIT: Saved draft exceeds its budget.","WORKSPACE_RECOVERY_REQUIRED: Export the retained workspace before continuing.","IMPORT_TYPE: Select a Lua or JSON file.","IMPORT_READ_FAILED: File could not be read.","IMPORT_LIMIT: Input exceeds 2 MiB.","IMPORT_LIMIT: Invalid or oversized text.","IMPORT_STALE: The workspace changed while reading. Import again.","IMPORT_STALE: Editing or another replacement continued during checkpoint creation."];
    for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
      globalThis.localStorage = { getItem: () => locale };
      for (const key of keys.concat(["RECOVERY_INVALID_NAME","WORKSPACE_CHANGED: Script name changed during recovery.","NO_IMPORTED_SOURCE: This workspace has no original Lua source.","CLIPBOARD_FAILED: Copy was refused."])) {
        const translated = i18n.localizeDiagnostic(key);
        assert.equal(translated.split(':')[0], key.split(':')[0]);
        assert.equal(translated, i18n.t(key));
        assert.equal(i18n.localizeDiagnostic('Recovery unavailable: ' + key),
          i18n.t('Recovery unavailable: {message}', { message: translated }));
        if (locale !== 'en') {
          assert.equal(i18n.hasTranslation(key, locale), true);
          assert.notEqual(translated, key);
        }
      }
      const unknown = 'UNRECOGNIZED: <img onerror=bad()>_原名 {message}';
      assert.equal(i18n.localizeDiagnostic(unknown), unknown);
      assert.equal(i18n.localizeDiagnostic('Recovery unavailable: ' + unknown),
        i18n.t('Recovery unavailable: {message}', { message: unknown }));
      assert.equal(i18n.localizeDiagnostic('Draft saved locally'), i18n.t('Draft saved locally'));
    }
  });
  it('localizes variable warnings and conversion labels without translating user data', () => {
    const keys = ["Select a variable.","Variable not initialized: {name}","{count} unrepresented statement(s). Validated Lua export blocked.","{code} [statement {statement}]: {text}","Complete diagnostics and original source are retained in workspace JSON.","Original Lua retained. No loss detected by the supported-model checks. This is not a general Lua equivalence guarantee."];
    for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
      globalThis.localStorage = { getItem: () => locale };
      for (const key of keys) {
        if (locale !== 'en') {
          assert.equal(i18n.hasTranslation(key, locale), true, locale + ': ' + key);
          assert.notEqual(i18n.t(key), key);
        }
        assert.deepEqual(i18n.t(key).match(/\{\w+\}/g), key.match(/\{\w+\}/g));
      }
      let name = '', warning;
      const block = { type: 'npc_var_ref', getParent: () => ({}),
        getFieldValue: () => name, setWarningText: value => { warning = value; } };
      const workspace = { getAllBlocks: () => [block] };
      updateVariableReferenceWarnings(workspace);
      assert.equal(warning, i18n.t('Select a variable.'));
      name = '<img onerror=bad()>_原名';
      updateVariableReferenceWarnings(workspace);
      assert.equal(warning, i18n.t('Variable not initialized: {name}', { name }));
      assert.ok(warning.includes(name));
    }
  });
  it('translates recovery controls and progress without changing diagnostic identifiers', () => {
    const keys = ["Lua import conversion report","Export original Lua — unvalidated","Checking saved draft…","Recovery","Restore saved draft","Restore before replacement","Export saved recovery","Saving draft locally…","Draft saved locally","Draft changed; save pending","Saved draft restored"];
    for (const locale of ['fr', 'de', 'es', 'ru', 'ja']) {
      globalThis.localStorage = { getItem: () => locale };
      for (const key of keys) {
        assert.equal(i18n.hasTranslation(key, locale), true, locale + ': ' + key);
        assert.notEqual(i18n.t(key), key);
      }
      assert.equal(i18n.t('RECOVERY_CONFLICT'), 'RECOVERY_CONFLICT');
    }
  });
  it('translates corrected authoring labels in every supported non-English locale', () => {
    const keys = ["Persistent project ID","module ID","🤝 Hire Crew — legacy price","⚠ Legacy credit branch — move/remove →","🚶 Request NPC movement X","💥 DANGER: Delete Entity UID Prefix","Lua body (return 0)","Quest ID","Reward operation ID","❌ Reward refused →","❌ No credits / no stock / inventory full →","Info","Warning","Error","Simple","German","Spanish","Russian","Japanese","Replace the current workspace? Export it first to keep a copy."];
    for (const locale of ['fr', 'de', 'es', 'ru', 'ja']) {
      globalThis.localStorage = { getItem: () => locale };
      for (const key of keys) {
        assert.equal(i18n.hasTranslation(key, locale), true, locale + ': ' + key);
        assert.ok(i18n.t(key).length > 0);
      }
      assert.equal(i18n.t('true'), 'true');
      assert.equal(i18n.t('false'), 'false');
    }
  });
  const saved = new Map();
  function global(name, value) {
    saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  beforeEach(() => {
    global('localStorage', undefined);
    global('navigator', undefined);
    global('document', undefined);
    global('window', undefined);
    global('structuredClone', globalThis.structuredClone);
  });
  afterEach(() => {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
    saved.clear();
  });
  const french = () => { globalThis.localStorage = { getItem: () => 'fr' }; };

  it('resolves supported preferences, fallback languages and inaccessible storage', () => {
    const locales = i18n.getAvailableLocales();
    assert.deepEqual(locales, ['en', 'fr', 'de', 'es', 'ru', 'ja']);
    locales.pop();
    assert.equal(i18n.getAvailableLocales().length, 6);
    assert.equal(i18n.getLocale(), 'en');
    i18n.setLocale('fr');
    globalThis.navigator = {};
    assert.equal(i18n.getLocale(), 'en');
    globalThis.navigator = { userLanguage: 'FR-fr' };
    assert.equal(i18n.getLocale(), 'fr');
    globalThis.navigator.language = 'de-DE';
    assert.equal(i18n.getLocale(), 'en');
    let value = 'unsupported';
    globalThis.localStorage = { getItem: () => value, setItem: (key, next) => { assert.equal(key, 'starmade-npccreator.locale'); value = next; } };
    assert.equal(i18n.getLocale(), 'en');
    for (const locale of i18n.getAvailableLocales()) {
      i18n.setLocale(locale);
      assert.equal(i18n.getLocale(), locale);
    }
    i18n.setLocale('invalid');
    assert.equal(value, 'en');
    globalThis.localStorage = { getItem() { throw Error('denied'); }, setItem() { throw Error('denied'); } };
    assert.equal(i18n.getLocale(), 'en');
    assert.doesNotThrow(() => i18n.setLocale('fr'));
  });

  it('translates text, substitutions, toolbox attributes and only human-readable workspace fields', () => {
    french();
    assert.equal(i18n.hasTranslation('Help'), true);
    assert.equal(i18n.hasTranslation('Help', 'invalid'), false);
    assert.equal(i18n.t('Help'), 'Aide');
    assert.equal(i18n.t(null), '');
    assert.equal(i18n.t('unknown {x} {x}', { x: 42 }), 'unknown 42 42');
    assert.equal(i18n.localizeToolboxXml('<category name="Help"/><category name="a &amp; &quot;b&quot;"/>'), '<category name="Aide"/><category name="a &amp; &quot;b&quot;"/>');
    const state = { fields: { TEXT: 'Help', PROJECT_ID: 'Help', LABEL: 3 }, children: [null, 2, { fields: 'not-fields' }], child: { fields: { TITLE: 'Help' } } };
    const translated = i18n.localizeWorkspaceState(state);
    assert.equal(translated.fields.TEXT, 'Aide');
    assert.equal(translated.child.fields.TITLE, 'Aide');
    assert.equal(translated.fields.PROJECT_ID, 'Help');
    assert.equal(translated.fields.LABEL, 3);
    assert.equal(state.fields.TEXT, 'Help');
    globalThis.structuredClone = undefined;
    assert.deepEqual(i18n.localizeWorkspaceState(state), translated);
  });

  it('localizes static DOM and persists the selector before reload', () => {
    french();
    const dom = new JSDOM('<html><body><select id="languageSelect"><option value="fr">fr</option></select><p data-i18n="Help"></p><input data-i18n-title="Help" data-i18n-placeholder="Help" data-i18n-label="Help" data-i18n-value="Help"></body></html>');
    globalThis.document = dom.window.document;
    i18n.applyStaticI18n();
    assert.equal(document.documentElement.lang, 'fr');
    assert.equal(document.querySelector('p').textContent, 'Aide');
    const input = document.querySelector('input');
    for (const property of ['title', 'placeholder', 'label', 'value']) assert.equal(input[property], 'Aide');
    i18n.applyStaticI18n(document.body);
    i18n.applyStaticI18n({ querySelectorAll: () => [] });
    let reloads = 0;
    let preference;
    globalThis.window = { location: { reload: () => { reloads++; } } };
    globalThis.localStorage.setItem = (key, value) => { preference = value; };
    i18n.wireLocaleSelector();
    document.getElementById('languageSelect').dispatchEvent(new dom.window.Event('change'));
    assert.equal(preference, 'fr');
    assert.equal(reloads, 1);
    document.getElementById('languageSelect').remove();
    i18n.wireLocaleSelector();
    dom.window.close();
  });

  it('wraps Blockly fields and preserves callbacks, objects and installation identity', () => {
    french();
    class Field { constructor(...args) { this.args = args; } }
    class Input { appendField(...args) { return args; } }
    class Block { setTooltip(value) { return value; } }
    const api = { FieldDropdown: Field, FieldTextInput: Field, Input, Block };
    i18n.installBlocklyI18n(null);
    i18n.installBlocklyI18n(api);
    const installed = api.FieldDropdown;
    i18n.installBlocklyI18n(api);
    assert.equal(api.FieldDropdown, installed);
    assert.deepEqual(new api.FieldDropdown([['Help', 'id']], 1, 2).args, [[['Aide', 'id']], 1, 2]);
    const callback = () => 'dynamic';
    assert.equal(new api.FieldDropdown(callback).args[0], callback);
    assert.equal(new api.FieldDropdown(callback).args[0](), 'dynamic');
    assert.equal(new api.FieldTextInput('Help').args[0], 'Aide');
    assert.equal(new api.FieldTextInput('unknown').args[0], 'unknown');
    assert.equal(new api.FieldTextInput(null).args[0], null);
    assert.deepEqual(new Input().appendField('Help', 'name'), ['Aide', 'name']);
    assert.deepEqual(new Input().appendField(callback, 'name'), [callback, 'name']);
    assert.equal(new Block().setTooltip('Help'), 'Aide');
    assert.equal(new Block().setTooltip(callback), callback);
    i18n.installBlocklyI18n({ FieldDropdown: Field, FieldTextInput: Field });
    i18n.installBlocklyI18n({ FieldDropdown: Field, FieldTextInput: Field, Input: class {}, Block: class {} });
  });

  it('translates every NPC tooltip in all locales without losing placeholders', () => {
    registerAllBlocks(Blockly);
    french();
    const workspace = new Blockly.Workspace();
    try {
      const types = Object.keys(Blockly.Blocks).filter(type => type.startsWith('npc_'));
      assert.ok(types.length >= 96);
      for (const type of types) {
        globalThis.localStorage = { getItem: () => 'en' };
        const tooltip = workspace.newBlock(type).tooltip;
        assert.equal(typeof tooltip, 'string', type);
        assert.ok(tooltip.length > 0, type);
        for (const locale of ['fr', 'de', 'es', 'ru', 'ja']) {
          globalThis.localStorage = { getItem: () => locale };
          assert.ok(i18n.hasTranslation(tooltip, locale), locale + ': ' + type);
          const translated = i18n.t(tooltip);
          assert.notEqual(translated, tooltip, locale + ': ' + type);
          const placeholders = text => Array.from(text.matchAll(/\{\w+\}|%s/g), match => match[0]).sort();
          assert.deepEqual(placeholders(translated), placeholders(tooltip), locale + ': ' + type);
        }
      }
    } finally { workspace.dispose(); }
  });
  it('covers every static NPC field label in all non-English locales', () => {
    registerAllBlocks(Blockly);
    globalThis.localStorage = { getItem: () => 'en' };
    const workspace = new Blockly.Workspace();
    try {
      for (const type of Object.keys(Blockly.Blocks).filter(type => type.startsWith('npc_'))) {
        const block = workspace.newBlock(type);
        for (const input of block.inputList) for (const field of input.fieldRow) {
          // Named fields are authored values; symbols, axes and SI seconds
          // are language-invariant, unlike descriptive static labels.
          if (field.name) continue;
          const key = field.getText();
          if (!/\p{L}/u.test(key) || ['X', 'Y', 'Z', 's'].includes(key)) continue;
          for (const locale of ['fr', 'de', 'es', 'ru', 'ja']) {
            assert.ok(i18n.hasTranslation(key, locale), locale + ': ' + type + ': ' + key);
          }
        }
      }
    } finally { workspace.dispose(); }
  });
  it('covers descriptive NPC dropdown options without translating Lua booleans or operators', () => {
    registerAllBlocks(Blockly);
    globalThis.localStorage = { getItem: () => 'en' };
    const workspace = new Blockly.Workspace();
    try {
      for (const type of Object.keys(Blockly.Blocks).filter(type => type.startsWith('npc_'))) {
        const block = workspace.newBlock(type);
        for (const input of block.inputList) for (const field of input.fieldRow) {
          if (!(field instanceof Blockly.FieldDropdown)) continue;
          for (const [key] of field.getOptions(false)) {
            assert.equal(typeof key, 'string');
            if (!/\p{L}/u.test(key) || ['true', 'false'].includes(key)) continue;
            for (const locale of ['fr', 'de', 'es', 'ru', 'ja']) {
              assert.ok(i18n.hasTranslation(key, locale), locale + ': ' + type + ': ' + key);
            }
          }
        }
      }
    } finally { workspace.dispose(); }
  });
});
