/** @fileoverview Isolated Chromium acceptance against the rebuilt editor bundle. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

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
    await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_greeting",false)[0].setFieldValue("Edited subset", "TEXT")');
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
