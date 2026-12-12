/** Offline Chromium acceptance: project authority and explicit legacy compilation. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

const editor = new URL('../../ui/index.html', import.meta.url).href;
const ready = page => page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork() && window._npcPreview?.status().completed > 0 && !window._npcPreview.status().pending');
const draft = page => page.evaluate('window._npcProject.export()');
const snapshot = page => page.evaluate('Blockly.serialization.workspaces.save(Blockly.getMainWorkspace())');
const importFile = (page, name, source) => page.locator('#projectFile').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(source) });
const download = async (page, selector) => {
  const waiting = page.waitForEvent('download'); await page.locator(selector).click();
  return readFile(await (await waiting).path(), 'utf8');
};
async function open(context) {
  const page = await context.newPage(); page.setDefaultTimeout(10000); await page.goto(editor); await ready(page); return page;
}
async function blocked(page) {
  assert.equal(await page.evaluate('window.downloadLua()'), false);
  assert.equal(await page.evaluate('window.copyLua()'), false);
}

test('real browser: every NPC tooltip and project/recovery controls are translated in all six locales', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const snapshots = [];
    const paidLabels = { en: ['Continue', '✅ Success →'], fr: ['Continuer', '✅ Réussite →'], de: ['Weiter', '✅ Erfolg →'],
      es: ['Continuar', '✅ Éxito →'], ru: ['Продолжить', '✅ Успех →'], ja: ['続行', '✅ 成功 →'] };
    const recoveryLabels = { en: 'Legacy recovery', fr: 'Récupération de l’ancien format', de: 'Wiederherstellung des Altformats',
      es: 'Recuperación del formato antiguo', ru: 'Восстановление старого формата', ja: '旧形式の復元' };
    const savedLabels = { en: 'Project saved locally', fr: 'Projet enregistré localement', de: 'Projekt lokal gespeichert',
      es: 'Proyecto guardado localmente', ru: 'Проект сохранён локально', ja: 'プロジェクトをローカルに保存しました' };
    const importErrors = { en: 'Select a Lua or JSON file.', fr: 'Sélectionnez un fichier Lua ou JSON.',
      de: 'Wählen Sie eine Lua- oder JSON-Datei aus.', es: 'Selecciona un archivo Lua o JSON.',
      ru: 'Выберите файл Lua или JSON.', ja: 'LuaまたはJSONファイルを選択してください。' };
    for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
      const context = await browser.newContext({ offline: true, locale, acceptDownloads: true });
      await context.addInitScript(locale => localStorage.setItem('starmade-npccreator.locale', locale), locale);
      const page = await open(context); page.on('dialog', dialog => dialog.accept());
      assert.equal(await page.locator('#recoveryControls summary').textContent(), recoveryLabels[locale]);
      assert.equal(await page.locator('#projectStatus').textContent(), savedLabels[locale]);
      const help = await page.locator('#tab-help').textContent(), safety = page.locator('[data-help-topic="safety"]');
      assert.match(help, /HSQLDB/); assert.equal(await safety.locator('li').count(), 6);
      const safetyText = await safety.textContent();
      for (const token of ['projectId', 'moduleId', 'HSQLDB', 'JSON', 'Lua']) assert.ok(safetyText.includes(token), locale + ': ' + token);
      assert.match(safetyText, /1.{0,3}48/);
      for (const topic of ['dialog', 'logic', 'variables', 'placeholders', 'quests', 'persistence', 'comments', 'disabled', 'import']) {
        assert.equal(await page.locator('[data-help-topic="' + topic + '"]').count(), 1, locale + ': ' + topic);
      }
      const storageHelp = await page.locator('[data-help-topic="persistence"]').textContent();
      assert.ok(storageHelp.includes('npc_world_state'), locale); assert.ok(!storageHelp.includes('world:'), locale);
      assert.doesNotMatch(help, /SQLite\s*\/|sequences, SQLite|Sequenzen, SQLite|secuencias, SQLite|последовательности, SQLite|シーケンス、SQLite/);
      snapshots.push(await page.evaluate(`(() => {
        const workspace = new Blockly.Workspace();
        const tooltips = Object.fromEntries(Object.keys(Blockly.Blocks).filter(type => type.startsWith('npc_')).map(type => [type, workspace.newBlock(type).tooltip]));
        workspace.dispose(); return tooltips;
      })()`));
      const paid = await page.evaluate(`(() => {
        const workspace = new Blockly.Workspace(), block = workspace.newBlock('npc_paid_activate');
        const value = { labels: block.inputList.flatMap(input => input.fieldRow.map(field => field.getText())), confirmation: block.getFieldValue('CONFIRM_LABEL') };
        workspace.dispose(); return value;
      })()`);
      for (const label of paidLabels[locale]) assert.ok(paid.labels.includes(label), locale + ': ' + label);
      assert.equal(paid.confirmation, paidLabels[locale][0]);
      assert.equal(await page.evaluate('window.loadExample("delivery_quest")'), true);
      await page.waitForFunction('window._npcProject.project().project.name === "delivery_quest" && !window._npcProject.hasUnsavedWork() && !window._npcPreview.status().pending');
      assert.equal(await page.evaluate('JSON.stringify(window._npcProject.project().presentation.workspaces[window._npcProject.dialogueId()]) === JSON.stringify(Blockly.serialization.workspaces.save(Blockly.getMainWorkspace()))'), true);
      assert.match(await page.locator('#luaOutput').textContent(), /PROJECT_OPAQUE_SEMANTICS/);
      assert.doesNotMatch(await page.locator('#luaOutput').textContent(), /AUTHORING_UNCAPTURED_WORKSPACE/);
      await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_greeting",false)[0].setFieldValue("INVALID-ID", "PROJECT_ID")');
      await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("INVALID_PERSISTENCE_SCOPE")');
      await blocked(page);
      assert.equal(await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_greeting",false)[0].getFieldValue("PROJECT_ID")'), 'INVALID-ID');
      await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_greeting",false)[0].setFieldValue("delivery_quest", "PROJECT_ID")');
      await page.waitForFunction('!document.getElementById("luaOutput").textContent.includes("INVALID_PERSISTENCE_SCOPE")');
      const tutorial = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { PROJECT_ID: 'tutorial_fixture', MODULE_ID: 'main' }, inputs: { CHOICES: { block: {
        type: 'npc_choice', inputs: { ACTIONS: { block: { type: 'npc_call_tutorial', fields: { NAME: 'legacy_intro' },
          next: { block: { type: 'npc_say', fields: { TEXT: 'After tutorial', MS: 0 } } } } } },
      } } } }] } };
      await importFile(page, 'tutorial.json', JSON.stringify(tutorial));
      await page.waitForFunction('window._npcProject.project().project.name === "tutorial.json" && !window._npcProject.hasUnsavedWork()');
      assert.ok(JSON.parse(await draft(page)).preservation.opaque.some(unit => unit.code === 'UNSUPPORTED_NATIVE_TUTORIAL')); await blocked(page);
      await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_call_tutorial",false)[0].setEnabled(false)');
      await page.waitForFunction('window._npcProject.project().preservation.opaque.some(unit => unit.code === "WORKSPACE_UNSUPPORTED_SEMANTICS") && !window._npcProject.hasUnsavedWork()');
      await page.locator('#projectCompatibility').click();
      await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("factory:setRootEntry(")');
      assert.doesNotMatch(await page.locator('#luaOutput').textContent(), /UNSUPPORTED_NATIVE_TUTORIAL/);
      assert.equal(await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_call_tutorial",false)[0].getFieldValue("NAME")'), 'legacy_intro');
      assert.equal(await page.evaluate('window.loadExample("delivery_quest")'), true, await page.locator('#projectStatus').textContent());
      await page.locator('#projectCompatibility').click();
      await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("guild_delivery")');
      const source = 'print("<img onerror=bad()>")\n' + await page.locator('#luaOutput').textContent();
      await importFile(page, 'localized.lua', source);
      await page.waitForFunction('window._npcProject.project().project.name === "localized.lua" && !window._npcProject.hasUnsavedWork()');
      const retained = await draft(page); assert.equal(JSON.parse(retained).preservation.originals[0].source, source);
      assert.equal(await page.locator('#projectDiagnostics img').count(), 0);
      assert.equal(await page.evaluate('window._npcProject.editable()'), false);
      await blocked(page); assert.equal(await download(page, '#projectOriginal'), source);
      await importFile(page, 'invalid.txt', 'not a workspace');
      await page.waitForFunction('document.getElementById("projectStatus").textContent.includes("IMPORT_TYPE:")');
      assert.ok((await page.locator('#projectStatus').textContent()).includes(importErrors[locale])); assert.equal(await draft(page), retained);
      // Inject the browser blocked-open event, not a claimed real storage lock.
      const installBlockedOpen = target => {
        Object.defineProperty(target, 'indexedDB', { value: { open() {
          const request = {}; queueMicrotask(() => request.onblocked()); return request;
        } } });
      };
      const fakeWindow = {}; installBlockedOpen(fakeWindow); let blockedOpen = false;
      fakeWindow.indexedDB.open().onblocked = () => { blockedOpen = true; };
      assert.equal(blockedOpen, false); await Promise.resolve(); assert.equal(blockedOpen, true);
      await page.addInitScript('(' + installBlockedOpen.toString() + ')(window)'); await page.reload();
      await page.waitForFunction('document.getElementById("projectStatus").textContent.includes("PROJECT_STORAGE_BLOCKED")');
      assert.equal(await page.evaluate('window._npcProject.project()'), null); await context.close();
    }
    assert.ok(Object.keys(snapshots[0]).length >= 97);
    for (const translated of snapshots.slice(1)) {
      assert.deepEqual(Object.keys(translated), Object.keys(snapshots[0]));
      for (const [type, english] of Object.entries(snapshots[0])) {
        assert.equal(typeof translated[type], 'string', type); assert.ok(translated[type].length > 0, type); assert.notEqual(translated[type], english, type);
      }
    }
  } finally { await browser.close(); }
});

test('real browser: rejected imports and renderer rollback preserve project, view and undo', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true }); const page = await open(context);
    await page.locator('#codeTools summary').click();
    await page.locator('#codeTools').getByText('Help', { exact: true }).click();
    await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_greeting",false)[0].setFieldValue("Private draft", "TEXT")');
    await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("Private draft") && !window._npcProject.hasUnsavedWork()');
    const original = await snapshot(page), business = await draft(page), name = await page.locator('#scriptName').inputValue();
    const undoCount = await page.evaluate('Blockly.getMainWorkspace().getUndoStack().length'); assert.ok(undoCount > 0);
    await importFile(page, 'broken.json', '{');
    await page.waitForFunction('document.getElementById("projectStatus").textContent.includes("Input retained")');
    assert.deepEqual(await snapshot(page), original); assert.equal(await draft(page), business);
    assert.equal(await page.locator('#scriptName').inputValue(), name);
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getUndoStack().length'), undoCount);
    const incoming = JSON.stringify({ blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Imported browser root', PROJECT_ID: 'import_fixture', MODULE_ID: 'main' } }] } });
    page.once('dialog', dialog => dialog.dismiss()); await importFile(page, 'cancelled.json', incoming);
    await page.waitForFunction('document.getElementById("projectFile").value === ""');
    assert.deepEqual(await snapshot(page), original); assert.equal(await draft(page), business);
    await page.evaluate(`(() => { const load = Blockly.serialization.workspaces.load;
      Blockly.serialization.workspaces.load = (state, workspace) => {
        if (workspace.rendered) { Blockly.serialization.workspaces.load = load; workspace.clear(); throw new Error('browser render failure'); }
        return load(state, workspace);
      }; })()`);
    page.once('dialog', dialog => dialog.accept()); await importFile(page, 'failure.json', incoming);
    await page.waitForFunction('document.getElementById("projectStatus").textContent.includes("browser render failure")');
    assert.deepEqual(await snapshot(page), original); assert.equal(await draft(page), business);
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getUndoStack().length'), undoCount);
    await page.evaluate('Blockly.getMainWorkspace().undo(false)');
    await page.waitForFunction('!document.getElementById("luaOutput").textContent.includes("Private draft") && !window._npcProject.hasUnsavedWork()'); assert.notDeepEqual(await snapshot(page), original);
    page.once('dialog', dialog => dialog.accept()); await importFile(page, 'accepted.workspace.json', incoming);
    await page.waitForFunction('window._npcProject.project().project.name === "accepted.workspace.json" && !window._npcProject.hasUnsavedWork()');
    assert.match(await page.locator('#luaOutput').textContent(), /Imported browser root/);
    assert.equal(await page.locator('#scriptName').inputValue(), 'accepted.workspace.json');
    assert.equal(await page.locator('#tab-help').getAttribute('class'), 'tab-content active');
    await page.evaluate('Blockly.getMainWorkspace().getTopBlocks(false)[0].setEnabled(false)');
    await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("MISSING_ROOT")'); await blocked(page);
    await page.evaluate('Blockly.getMainWorkspace().clear()');
    await page.waitForFunction('Blockly.getMainWorkspace().getAllBlocks(false).length === 0'); await blocked(page);
    assert.equal(await page.locator('#tab-help').getAttribute('class'), 'tab-content active');
  } finally { await browser.close(); }
});

test('real browser: opaque Lua stays read-only and exact across project editing, export and reload', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true }); const page = await open(context);
    page.on('dialog', dialog => dialog.accept());
    const original = (await page.locator('#luaOutput').textContent()).replace('  factory:setRootEntry(',
      '  dialogObject:setConversationState("BROWSER_OPAQUE_EFFECT")\n  factory:setRootEntry(');
    assert.match(original, /BROWSER_OPAQUE_EFFECT/); await importFile(page, 'opaque.lua', original);
    await page.waitForFunction('window._npcProject.project().project.name === "opaque.lua" && !window._npcProject.hasUnsavedWork()');
    await blocked(page); assert.equal(await page.evaluate('window._npcProject.editable()'), false);
    assert.equal(await page.locator('#blocklyDiv').getAttribute('aria-disabled'), 'true'); assert.equal(await download(page, '#projectOriginal'), original);
    const edited = JSON.parse(await draft(page)); edited.project.name = 'Edited opaque project';
    await page.locator('#projectControls summary[data-project-message="inspect"]').click();
    await page.locator('#projectJson').fill(JSON.stringify(edited)); await page.locator('#projectJsonApply').click();
    await page.waitForFunction('window._npcProject.project().project.name === "Edited opaque project" && !window._npcProject.hasUnsavedWork()');
    const saved = await draft(page); assert.equal(await download(page, '#projectExport'), saved);
    await page.reload(); await ready(page); assert.equal(await draft(page), saved);
    const restored = JSON.parse(await draft(page));
    assert.equal(restored.preservation.originals[0].source, original); assert.equal(restored.preservation.opaque.length, 1);
    assert.equal(await page.evaluate('window._npcProject.editable()'), false); await blocked(page);
    // A presentation-only mutation cannot erase opaque business authority.
    await page.evaluate('Blockly.getMainWorkspace().clear()'); assert.equal(await draft(page), saved); await blocked(page);
  } finally { await browser.close(); }
});

test('real browser: quest identities/refusals survive project backup; unsupported Lua stays exact and blocked', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true }); const page = await open(context);
    page.on('dialog', dialog => dialog.accept());
    const incoming = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: {
      TEXT: 'Quest browser fixture', PROJECT_ID: 'browser_quest', MODULE_ID: 'main',
    }, inputs: { CHOICES: { block: { type: 'npc_choice', fields: { LABEL: 'Reward' }, inputs: { ACTIONS: { block: {
      type: 'npc_quest_reward', fields: { QUEST_ID: 'delivery', CREDITS: 20, ITEM: 424, COUNT: 2 },
      inputs: { FAIL: { block: { type: 'npc_say', fields: { TEXT: 'Make room first', MS: 0 } } } },
      next: { block: { type: 'npc_say', fields: { TEXT: 'Confirmed reward', MS: 0 } } },
    } } } } } } }] } };
    await importFile(page, 'quest.json', JSON.stringify(incoming));
    await page.waitForFunction('window._npcProject.project().project.name === "quest.json" && !window._npcProject.hasUnsavedWork()');
    const rejected = JSON.parse(await draft(page));
    const rejectedUnit = rejected.preservation.opaque.find(unit => unit.code === 'QUEST_IDENTITY_REQUIRED');
    assert.ok(rejectedUnit); await blocked(page);
    await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_quest_reward",false)[0].setFieldValue("cargo", "OPERATION_ID")');
    await page.waitForFunction(`(() => {
      const project = window._npcProject.project(), dialogue = project.semantics.dialogues.find(item => item.id === window._npcProject.dialogueId());
      return project.semantics.nodes.find(item => item.id === dialogue.rootNodeRef).kind === 'text'
        && !window._npcProject.hasUnsavedWork() && document.getElementById('luaOutput').textContent.includes('NPCC_PERSISTENCE_SCOPE_V1 browser_quest main');
    })()`);
    // A repaired root is typed authority; the rejected import remains exact,
    // unowned provenance rather than being erased to make generation succeed.
    const repaired = JSON.parse(await draft(page));
    assert.deepEqual(repaired.preservation.opaque.find(unit => unit.id === rejectedUnit.id), { ...rejectedUnit, ownerRef: null });
    const rejectedOriginal = rejected.preservation.originals.find(item => item.id === rejectedUnit.originalRef);
    assert.deepEqual(repaired.preservation.originals.find(item => item.id === rejectedOriginal.id), rejectedOriginal);
    // Repair now retains the declared namespace and reaches complete typed IR.
    // The same attachment values move from a legacy inline call to native hook
    // arguments; assert both the shared implementation and those exact values.
    const source = await page.locator('#luaOutput').textContent();
    assert.match(source, /return _questReward\(dialogObject, invocation, questId, operationId, false, credits, typeId, count,/);
    assert.match(source, /"delivery", "cargo", 20, 424, 2, "guild", 0, "", true\}/);
    assert.match(source, /NPCC_PERSISTENCE_SCOPE_V1 browser_quest main/);
    const waiting = page.waitForEvent('download'); assert.equal(await page.evaluate('window.downloadLua()'), true);
    assert.equal(await readFile(await (await waiting).path(), 'utf8'), source);
    const backup = await download(page, '#projectExport'); await importFile(page, 'quest-restored.lua', source);
    await page.waitForFunction('window._npcProject.project().project.name === "quest-restored.lua" && !window._npcProject.hasUnsavedWork()');
    assert.equal(JSON.parse(await draft(page)).preservation.originals[0].source, source); await blocked(page);
    await importFile(page, 'quest-backup.json', backup);
    await page.waitForFunction('window._npcProject.project().project.name === "quest.json" && !window._npcProject.hasUnsavedWork()');
    const restored = await page.evaluate(`(() => { const block=Blockly.getMainWorkspace().getBlocksByType('npc_quest_reward',false)[0];
      return [block.getFieldValue('QUEST_ID'),block.getFieldValue('OPERATION_ID'),block.getInputTargetBlock('FAIL').getFieldValue('TEXT'),block.getNextBlock().getFieldValue('TEXT')]; })()`);
    assert.deepEqual(restored, ['delivery','cargo','Make room first','Confirmed reward']);
    const restoredSource = await page.locator('#luaOutput').textContent();
    assert.match(restoredSource, /return _questReward\(dialogObject, invocation, questId, operationId, false, credits, typeId, count,/);
    assert.match(restoredSource, /"delivery", "cargo", 20, 424, 2, "guild", 0, "", true\}/);
    assert.match(restoredSource, /NPCC_PERSISTENCE_SCOPE_V1 browser_quest main/);
  } finally { await browser.close(); }
});

test('real browser: full-body diagnostics cannot be waived with forged workspace JSON', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true }); const page = await open(context);
    page.on('dialog', dialog => dialog.accept());
    const state = { blocks: { languageVersion: 0, blocks: [{ type: 'npc_greeting', fields: { TEXT: 'Fidelity root', PROJECT_ID: 'fidelity_fixture', MODULE_ID: 'main' }, inputs: { CHOICES: { block: {
      type: 'npc_choice', inputs: { ACTIONS: { block: { type: 'npc_give_gravity', fields: { STATE: 'true' } } } },
    } } } }] } };
    await importFile(page, 'gravity.json', JSON.stringify(state));
    await page.waitForFunction('window._npcProject.project().project.name === "gravity.json" && !window._npcProject.hasUnsavedWork()');
    await page.waitForFunction('document.getElementById("luaOutput").textContent.includes("function giveGravityHook_on(")');
    const original = await page.locator('#luaOutput').textContent();
    assert.match(original, /return dialogObject:giveGravity\(true\)/);
    const changed = original.replace(/(function giveGravityHook_on\([^\n]*\)\n)/, '$1  print("HOOK_EFFECT")\n'); assert.notEqual(changed, original);
    for (const [source, code] of [['print("MODULE_EFFECT")\n' + original, 'UNSUPPORTED_MODULE_PREAMBLE'], [changed, 'UNREPRESENTED_HOOK_BODY']]) {
      await importFile(page, code + '.lua', source);
      await page.waitForFunction(`window._npcProject.project().project.name === ${JSON.stringify(code + '.lua')} && !window._npcProject.hasUnsavedWork()`);
      assert.equal(JSON.parse(await draft(page)).preservation.originals[0].source, source); await blocked(page);
      const forged = { ...state, npcImport: { version: 1, source, issues: [] } };
      await importFile(page, 'forged-' + code + '.json', JSON.stringify(forged));
      await page.waitForFunction(`window._npcProject.project().project.name === ${JSON.stringify('forged-' + code + '.json')} && !window._npcProject.hasUnsavedWork()`);
      const restored = (await snapshot(page)).npcImport;
      assert.equal(restored.source, source); assert.ok(restored.issues.some(issue => issue.code === code));
      assert.ok(JSON.parse(await draft(page)).preservation.opaque.some(unit => unit.code === 'IMPORT_CONVERSION_BLOCKED')); await blocked(page);
    }
  } finally { await browser.close(); }
});
