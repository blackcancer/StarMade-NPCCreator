/** @fileoverview Isolated Chromium acceptance against the rebuilt editor bundle. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

test('real browser: every NPC tooltip is translated in all supported locales', async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const snapshots = [];
    const paidLabels = {
      en: ['Continue', '✅ Success →'], fr: ['Continuer', '✅ Réussite →'],
      de: ['Weiter', '✅ Erfolg →'], es: ['Continuar', '✅ Éxito →'],
      ru: ['Продолжить', '✅ Успех →'], ja: ['続行', '✅ 成功 →'],
    };
    const recoveryLabels = { en: 'Recovery', fr: 'Récupération', de: 'Wiederherstellung', es: 'Recuperación', ru: 'Восстановление', ja: '復元' };
    const savedLabels = { en: 'Draft saved locally', fr: 'Brouillon enregistré localement', de: 'Entwurf lokal gespeichert', es: 'Borrador guardado localmente', ru: 'Черновик сохранён локально', ja: '下書きをローカルに保存しました' };
    const reportLabels = {
      en: '1 unrepresented statement(s). Validated Lua export blocked.',
      fr: '1 instruction(s) non représentée(s). Export Lua validé bloqué.',
      de: '1 nicht abgebildete Anweisung(en). Validierter Lua-Export gesperrt.',
      es: '1 instrucción(es) no representada(s). Exportación de Lua validado bloqueada.',
      ru: 'Неотображённых инструкций: 1. Экспорт проверенного Lua заблокирован.',
      ja: '未表現の文が1件あります。検証済みLuaのエクスポートはブロックされています。',
    };
    const importErrors = {
      en: 'Select a Lua or JSON file.', fr: 'Sélectionnez un fichier Lua ou JSON.',
      de: 'Wählen Sie eine Lua- oder JSON-Datei aus.', es: 'Selecciona un archivo Lua o JSON.',
      ru: 'Выберите файл Lua или JSON.', ja: 'LuaまたはJSONファイルを選択してください。',
    };
    const recoveryErrors = {
      en: 'Recovery unavailable: RECOVERY_BLOCKED: Close older editor tabs and reload.',
      fr: 'Récupération indisponible : RECOVERY_BLOCKED: Fermez les anciens onglets de l’éditeur et rechargez.',
      de: 'Wiederherstellung nicht verfügbar: RECOVERY_BLOCKED: Schließen Sie ältere Editor-Tabs und laden Sie neu.',
      es: 'Recuperación no disponible: RECOVERY_BLOCKED: Cierra las pestañas antiguas del editor y recarga.',
      ru: 'Восстановление недоступно: RECOVERY_BLOCKED: Закройте старые вкладки редактора и перезагрузите страницу.',
      ja: '復元を利用できません: RECOVERY_BLOCKED: 古いエディターのタブを閉じて再読み込みしてください。',
    };
    const scopeExplanations = {
      en: 'projectId must contain 1-48', fr: 'projectId doit contenir 1–48',
      de: 'projectId muss 1–48', es: 'projectId debe contener 1–48',
      ru: 'projectId должен содержать 1–48', ja: 'projectId は英小文字',
    };
    const tutorialExplanations = {
      en: 'no longer runs legacy tutorials', fr: 'ne lance plus les anciens tutoriels',
      de: 'führt die alten Tutorials nicht mehr aus', es: 'ya no ejecuta los tutoriales antiguos',
      ru: 'больше не запускает старые учебные задания', ja: '旧チュートリアルを実行できません',
    };
    for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
      const context = await browser.newContext({ offline: true, locale });
      await context.addInitScript(locale => localStorage.setItem('starmade-npccreator.locale', locale), locale);
      await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url)), contentType: 'application/javascript' }));
      const page = await context.newPage();
      await page.goto(new URL('../../ui/index.html', import.meta.url).href);
      await page.waitForFunction('window._npcState?.nodes.length > 0');
      assert.equal(await page.locator('#recoveryControls summary').textContent(), recoveryLabels[locale]);
      await page.waitForFunction('expected => document.getElementById("recoveryStatus").textContent === expected', savedLabels[locale]);
      const help = await page.locator('#tab-help').textContent();
      assert.match(help, /HSQLDB/);
      const safety = page.locator('[data-help-topic="safety"]');
      assert.equal(await safety.locator('li').count(), 6);
      const safetyText = await safety.textContent();
      for (const token of ['projectId', 'moduleId', 'HSQLDB', 'JSON', 'Lua']) {
        assert.ok(safetyText.includes(token), locale + ': ' + token);
      }
      assert.match(safetyText, /1.{0,3}48/);
      for (const topic of ['dialog', 'logic', 'variables', 'placeholders', 'quests', 'persistence', 'comments', 'disabled', 'import']) {
        assert.equal(await page.locator('[data-help-topic="' + topic + '"]').count(), 1, locale + ': ' + topic);
      }
      const storageHelp = await page.locator('[data-help-topic="persistence"]').textContent();
      assert.ok(storageHelp.includes('npc_world_state'), locale);
      assert.ok(!storageHelp.includes('world:'), locale);
      assert.doesNotMatch(help, /SQLite\s*\/|sequences, SQLite|Sequenzen, SQLite|secuencias, SQLite|последовательности, SQLite|シーケンス、SQLite/);
      snapshots.push(await page.evaluate(`(() => {
        const workspace = new Blockly.Workspace();
        const tooltips = Object.fromEntries(Object.keys(Blockly.Blocks).filter(type => type.startsWith('npc_')).map(type => [type, workspace.newBlock(type).tooltip]));
        workspace.dispose();
        return tooltips;
      })()`));
      const paid = await page.evaluate(`(() => {
        const workspace = new Blockly.Workspace();
        const block = workspace.newBlock('npc_paid_activate');
        const value = { labels: block.inputList.flatMap(input => input.fieldRow.map(field => field.getText())),
          confirmation: block.getFieldValue('CONFIRM_LABEL') };
        workspace.dispose();
        return value;
      })()`);
      for (const label of paidLabels[locale]) assert.ok(paid.labels.includes(label), locale + ': ' + label);
      assert.equal(paid.confirmation, paidLabels[locale][0]);
      page.on('dialog', dialog => dialog.accept());
      assert.equal(await page.evaluate('window.loadExample("delivery_quest")'), true);
      await page.evaluate('Blockly.getMainWorkspace().getTopBlocks(false).find(b => b.type === "npc_greeting").setFieldValue("INVALID-ID", "PROJECT_ID")');
      await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("INVALID_PERSISTENCE_SCOPE:")');
      assert.ok((await page.locator('#luaOutput').textContent()).includes(scopeExplanations[locale]));
      assert.ok((await page.locator('#statusBar').textContent()).includes(scopeExplanations[locale]));
      assert.equal(await page.evaluate('window.downloadLua()'), false);
      assert.equal(await page.evaluate('window.copyLua()'), false);
      assert.equal(await page.evaluate('Blockly.getMainWorkspace().getTopBlocks(false).find(b => b.type === "npc_greeting").getFieldValue("PROJECT_ID")'), 'INVALID-ID');
      await page.evaluate('Blockly.getMainWorkspace().getTopBlocks(false).find(b => b.type === "npc_greeting").setFieldValue("delivery_quest", "PROJECT_ID")');
      await page.waitForFunction('!document.getElementById("luaOutput").textContent.includes("INVALID_PERSISTENCE_SCOPE:")');
      await page.evaluate(`(() => {
        const workspace = Blockly.getMainWorkspace(); workspace.clear();
        Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{
          type: 'npc_greeting', inputs: { CHOICES: { block: { type: 'npc_choice',
            inputs: { ACTIONS: { block: { type: 'npc_call_tutorial', fields: { NAME: 'legacy_intro' } } } },
          } } },
        }] } }, workspace);
      })()`);
      await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("UNSUPPORTED_NATIVE_TUTORIAL:")');
      assert.ok((await page.locator('#luaOutput').textContent()).includes(tutorialExplanations[locale]));
      assert.equal(await page.evaluate('window.downloadLua()'), false);
      assert.equal(await page.evaluate('window.copyLua()'), false);
      await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_call_tutorial", false)[0].setEnabled(false)');
      await page.waitForFunction('!document.getElementById("luaOutput").textContent.includes("UNSUPPORTED_NATIVE_TUTORIAL:")');
      assert.equal(await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_call_tutorial", false)[0].getFieldValue("NAME")'), 'legacy_intro');
      assert.equal(await page.evaluate('window.loadExample("delivery_quest")'), true);
      await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("guild_delivery")');
      const source = 'print("<img onerror=bad()>")\n' + await page.locator('#luaOutput').textContent();
      await page.locator('#fileInput').setInputFiles({ name: 'localized.lua', mimeType: 'text/plain', buffer: Buffer.from(source) });
      await page.waitForFunction('document.getElementById("importConversionReport").textContent.includes("UNSUPPORTED_MODULE_PREAMBLE")');
      const report = page.locator('#importConversionReport');
      assert.equal((await report.textContent()).split('\n')[0], reportLabels[locale]);
      assert.equal(await report.locator('img').count(), 0);
      assert.equal(await page.evaluate('Blockly.serialization.workspaces.save(Blockly.getMainWorkspace()).npcImport.source'), source);
      assert.equal(await page.evaluate('window.downloadLua()'), false);
      await page.locator('#fileInput').setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('not a workspace') });
      await page.waitForFunction('document.getElementById("statusBar").textContent.includes("IMPORT_TYPE:")');
      assert.ok((await page.locator('#statusBar').textContent()).includes('IMPORT_TYPE: ' + importErrors[locale]));
      assert.equal(await page.evaluate('Blockly.serialization.workspaces.save(Blockly.getMainWorkspace()).npcImport.source'), source);
      // Inject only the browser blocked-open event, then exercise the actual
      // store/controller/main display path; this is not a real storage lock.
      const installBlockedOpen = target => {
        Object.defineProperty(target, 'indexedDB', { value: { open() {
          const request = {}; queueMicrotask(() => request.onblocked()); return request;
        } } });
      };
      // Independently check the injected fixture and include its executable
      // lines in the Node coverage gate, not only the browser execution.
      const fakeWindow = {};
      installBlockedOpen(fakeWindow);
      let blocked = false;
      fakeWindow.indexedDB.open().onblocked = () => { blocked = true; };
      assert.equal(blocked, false);
      await Promise.resolve();
      assert.equal(blocked, true);
      await page.addInitScript('(' + installBlockedOpen.toString() + ')(window)');
      await page.reload();
      await page.waitForFunction('document.getElementById("recoveryStatus").textContent.includes("RECOVERY_BLOCKED")');
      assert.equal(await page.locator('#recoveryStatus').textContent(), recoveryErrors[locale]);
      await context.close();
    }
    assert.ok(Object.keys(snapshots[0]).length >= 97);
    for (const translated of snapshots.slice(1)) {
      assert.deepEqual(Object.keys(translated), Object.keys(snapshots[0]));
      for (const [type, english] of Object.entries(snapshots[0])) {
        assert.equal(typeof translated[type], 'string', type);
        assert.ok(translated[type].length > 0, type);
        assert.notEqual(translated[type], english, type);
      }
    }
  } finally { await browser.close(); }
});

test('real browser: non-destructive imports and blocking generation errors', async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true });
    const page = await context.newPage();
    // Supply exactly the declared CDN version locally; no external network calls.
    // This verifies the UI, not the unfinished offline distribution contract.
    await page.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url)), contentType: 'application/javascript' }));
    await page.goto(new URL('../../ui/index.html', import.meta.url).href);
    await page.waitForFunction('window._npcState?.nodes.length > 0');
    await page.getByText('Help', { exact: true }).click();
    await page.evaluate('Blockly.getMainWorkspace().getTopBlocks(false).find(b => b.type === "npc_greeting").setFieldValue("Private draft", "TEXT")');
    await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("Private draft")');
    assert.equal(await page.locator('#tab-help').getAttribute('class'), 'tab-content active');
    const snapshot = 'JSON.stringify(Blockly.serialization.workspaces.save(Blockly.getMainWorkspace()))';
    const original = await page.evaluate(snapshot);
    const name = await page.locator('#scriptName').inputValue();
    const undoCount = await page.evaluate('Blockly.getMainWorkspace().getUndoStack().length');
    assert.ok(undoCount > 0);

    await page.locator('#fileInput').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{') });
    await page.waitForFunction('document.getElementById("statusBar").textContent.includes("Error")');
    assert.equal(await page.evaluate(snapshot), original);
    assert.equal(await page.locator('#scriptName').inputValue(), name);
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getUndoStack().length'), undoCount);

    const incoming = JSON.stringify({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Imported browser root' } }] } });
    page.once('dialog', dialog => dialog.dismiss());
    await page.locator('#fileInput').setInputFiles({ name: 'cancelled.json', mimeType: 'application/json', buffer: Buffer.from(incoming) });
    await page.waitForFunction('document.getElementById("fileInput").value === ""');
    assert.equal(await page.evaluate(snapshot), original);
    assert.equal(await page.locator('#scriptName').inputValue(), name);

    // Inject a commit-only renderer failure; staging still uses real Blockly.
    await page.evaluate(`(() => {
      const load = Blockly.serialization.workspaces.load;
      Blockly.serialization.workspaces.load = (state, workspace) => {
        if (workspace.rendered) {
          Blockly.serialization.workspaces.load = load;
          workspace.clear();
          throw new Error('browser render failure');
        }
        return load(state, workspace);
      };
    })()`);
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#fileInput').setInputFiles({ name: 'failure.json', mimeType: 'application/json', buffer: Buffer.from(incoming) });
    await page.waitForFunction('document.getElementById("statusBar").textContent.includes("browser render failure")');
    assert.equal(await page.evaluate(snapshot), original);
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getUndoStack().length'), undoCount);
    await page.evaluate('Blockly.getMainWorkspace().undo(false)');
    await page.waitForFunction('!document.getElementById("luaOutput").textContent.includes("Private draft")');
    assert.notEqual(await page.evaluate(snapshot), original);

    page.once('dialog', dialog => dialog.accept());
    await page.locator('#fileInput').setInputFiles({ name: 'accepted.workspace.json', mimeType: 'application/json', buffer: Buffer.from(incoming) });
    await page.waitForFunction('document.getElementById("statusBar").textContent.includes("Workspace imported")');
    assert.equal(await page.locator('#scriptName').inputValue(), 'accepted');
    assert.match(await page.locator('#luaOutput').textContent(), /accepted/);
    assert.equal(await page.locator('#tab-help').getAttribute('class'), 'tab-content active');

    await page.evaluate('Blockly.getMainWorkspace().getTopBlocks(false)[0].setEnabled(false)');
    await page.waitForFunction('document.getElementById("statusBar").textContent.includes("MISSING_ROOT")');
    assert.equal(await page.evaluate('window.downloadLua()'), false);
    assert.equal(await page.evaluate('window.copyLua()'), false);
    await page.evaluate('Blockly.getMainWorkspace().clear()');
    await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("MISSING_ROOT")');
    assert.equal(await page.locator('#tab-help').getAttribute('class'), 'tab-content active');
  } finally {
    await browser.close();
  }
});

test('real browser: opaque source survives editing/reload and only exports as unvalidated', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url)), contentType: 'application/javascript' }));
    const page = await context.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto(new URL('../../ui/index.html', import.meta.url).href);
    await page.waitForFunction('window._npcState?.nodes.length > 0');
    const original = (await page.locator('#luaOutput').textContent()).replace('  factory:setRootEntry(',
      '  dialogObject:setConversationState("BROWSER_OPAQUE_EFFECT")\n  factory:setRootEntry(');
    await page.locator('#fileInput').setInputFiles({ name: 'opaque.lua', mimeType: 'text/plain', buffer: Buffer.from(original) });
    await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("IMPORT_CONVERSION_BLOCKED")');
    assert.equal(await page.evaluate('window.downloadLua()'), false);
    assert.equal(await page.evaluate('window.copyLua()'), false);
    await page.locator('#importConversion summary').click();
    assert.match(await page.locator('#importConversionReport').textContent(), /BROWSER_OPAQUE_EFFECT/);
    const downloadWait = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export original Lua — unvalidated', exact: true }).click();
    const download = await downloadWait;
    assert.equal(download.suggestedFilename(), 'opaque.original-unvalidated.lua');
    assert.equal(await readFile(await download.path(), 'utf8'), original);
    // A Promise is truthy to waitForFunction even when it later resolves false.
    // Poll a synchronous flag, set only after the edited payload is read from a
    // completed transaction. An old "saved" status alone is not evidence.
    await page.evaluate(`(() => {
      window.__editedDraftRead = false;
      window.__editedDraftReadError = null;
      window.__editedDraftReadAttempts = 0;
      const read = () => {
        const open = indexedDB.open('starmade-npc-editor-recovery-v1', 1);
        open.onerror = () => { window.__editedDraftReadError = String(open.error); };
        open.onsuccess = () => {
          const db = open.result, tx = db.transaction('checkpoints', 'readonly');
          const get = tx.objectStore('checkpoints').get('editor');
          tx.oncomplete = () => {
            db.close();
            const state = JSON.parse(get.result.current).state;
            window.__editedDraftRead = state.blocks.blocks.some(block => block.type === 'npc_greeting' && block.fields.TEXT === 'Edited subset');
            window.__editedDraftReadAttempts++;
            if (!window.__editedDraftRead) requestAnimationFrame(read);
          };
          tx.onabort = () => { db.close(); window.__editedDraftReadError = String(tx.error); };
        };
      };
      read();
    })()`);
    await page.waitForFunction('window.__editedDraftReadAttempts > 0 || window.__editedDraftReadError');
    assert.equal(await page.evaluate('window.__editedDraftReadError'), null);
    assert.equal(await page.evaluate('window.__editedDraftRead'), false);
    await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_greeting",false)[0].setFieldValue("Edited subset", "TEXT")');
    await page.waitForFunction('window.__editedDraftRead || window.__editedDraftReadError');
    assert.equal(await page.evaluate('window.__editedDraftReadError'), null);
    assert.equal(await page.evaluate('window.__editedDraftRead'), true);
    await page.waitForFunction('document.getElementById("recoveryStatus").textContent === "Draft saved locally"');
    await page.reload();
    await page.waitForFunction('document.getElementById("recoveryStatus").textContent === "Saved draft restored"');
    assert.match(await page.locator('#luaOutput').textContent(), /IMPORT_CONVERSION_BLOCKED/);
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_greeting",false)[0].getFieldValue("TEXT")'), 'Edited subset');
    const snapshot = await page.evaluate('Blockly.serialization.workspaces.save(Blockly.getMainWorkspace())');
    assert.equal(snapshot.npcImport.source, original);
    assert.equal(snapshot.npcImport.issues.length, 1);
    await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_greeting",false)[0].dispose(false)');
    await page.waitForFunction('Blockly.getMainWorkspace().getBlocksByType("npc_greeting",false).length === 0');
    assert.equal(await page.evaluate('Blockly.serialization.workspaces.save(Blockly.getMainWorkspace()).npcImport.source'), original);
    assert.equal(await page.evaluate('window.downloadLua()'), false);
  } finally { await browser.close(); }
});

test('real browser: quest reward identities and refusal continuations survive Lua import', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true });
    await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url)), contentType: 'application/javascript' }));
    const page = await context.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto(new URL('../../ui/index.html', import.meta.url).href);
    await page.waitForFunction('window._npcState?.nodes.length > 0');
    const incoming = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
      TEXT: 'Quest browser fixture', PROJECT_ID: 'browser_quest', MODULE_ID: 'main',
    }, inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Reward' }, inputs: { ACTIONS: { block: {
      type: 'npc_quest_reward', fields: { QUEST_ID: 'delivery', CREDITS: 20, ITEM: 424, COUNT: 2 },
      inputs: { FAIL: { block: { type: 'npc_say', fields: { TEXT: 'Make room first', MS: 0 } } } },
      next: { block: { type: 'npc_say', fields: { TEXT: 'Confirmed reward', MS: 0 } } },
    } } } } } } }] } };
    await page.locator('#fileInput').setInputFiles({ name: 'quest.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(incoming)) });
    await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("QUEST_IDENTITY_REQUIRED")');
    assert.equal(await page.evaluate('window.downloadLua()'), false);
    await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_quest_reward",false)[0].setFieldValue("cargo", "OPERATION_ID")');
    await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("function questRewardHook_delivery_cargo_")');
    const source = await page.locator('#luaOutput').textContent();
    assert.match(source, /_questReward\(dialogObject, \(\.\.\.\), "delivery", "cargo", false, 20, 424, 2/);
    const downloadWait = page.waitForEvent('download');
    assert.equal(await page.evaluate('window.downloadLua()'), true);
    const download = await downloadWait;
    assert.equal(await readFile(await download.path(), 'utf8'), source);
    await page.locator('#fileInput').setInputFiles({ name: 'quest-restored.lua', mimeType: 'text/plain', buffer: Buffer.from(source) });
    await page.waitForFunction('document.getElementById("scriptName").value === "quest-restored"');
    const restored = await page.evaluate(`(() => {
      const block=Blockly.getMainWorkspace().getBlocksByType('npc_quest_reward',false)[0];
      return [block.getFieldValue('QUEST_ID'),block.getFieldValue('OPERATION_ID'),
        block.getInputTargetBlock('FAIL').getFieldValue('TEXT'),block.getNextBlock().getFieldValue('TEXT')];
    })()`);
    assert.deepEqual(restored, ['delivery','cargo','Make room first','Confirmed reward']);
    assert.match(await page.locator('#luaOutput').textContent(), /function questRewardHook_delivery_cargo_\d+\(/);
    assert.doesNotMatch(await page.locator('#luaOutput').textContent(), /IMPORT_CONVERSION_BLOCKED/);
  } finally { await browser.close(); }
});

test('real browser: full-body diagnostics cannot be removed through workspace JSON', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true });
    await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url)), contentType: 'application/javascript' }));
    const page = await context.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto(new URL('../../ui/index.html', import.meta.url).href);
    await page.waitForFunction('window._npcState?.nodes.length > 0');
    await page.evaluate(`Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [{
      type: 'npc_greeting', fields: { TEXT: 'Fidelity root' }, inputs: { CHOICES: { block: {
        type: 'npc_choice', inputs: { ACTIONS: { block: { type: 'npc_give_gravity', fields: { STATE: 'true' } } } },
      } } },
    }] } }, Blockly.getMainWorkspace())`);
    await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("function gravityHook_true(")');
    const original = await page.locator('#luaOutput').textContent();
    const changedHook = original.replace(/(function gravityHook_true\([^\n]*\)\n)/, '$1  print("HOOK_EFFECT")\n');
    assert.notEqual(changedHook, original);
    for (const [source, code] of [
      ['print("MODULE_EFFECT")\n' + original, 'UNSUPPORTED_MODULE_PREAMBLE'],
      [changedHook, 'UNREPRESENTED_HOOK_BODY'],
    ]) {
      await page.locator('#fileInput').setInputFiles({ name: code + '.lua', mimeType: 'text/plain', buffer: Buffer.from(source) });
      await page.waitForFunction(code => document.getElementById('luaOutput').textContent.includes(code), code);
      assert.equal(await page.evaluate('window.downloadLua()'), false);
      const snapshot = await page.evaluate('Blockly.serialization.workspaces.save(Blockly.getMainWorkspace())');
      assert.equal(snapshot.npcImport.source, source);
      snapshot.npcImport.issues = [];
      await page.locator('#fileInput').setInputFiles({ name: 'forged-' + code + '.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(snapshot)) });
      await page.waitForFunction(name => document.getElementById('scriptName').value === name, 'forged-' + code);
      const restored = await page.evaluate('Blockly.serialization.workspaces.save(Blockly.getMainWorkspace()).npcImport');
      assert.equal(restored.source, source);
      assert.ok(restored.issues.some(issue => issue.code === code));
      assert.equal(await page.evaluate('window.copyLua()'), false);
    }
  } finally { await browser.close(); }
});
