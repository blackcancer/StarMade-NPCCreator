/** Real offline editor integration; not native economy or live-game acceptance. */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright';

function fixture() {
  const actors = ['a', 'b'];
  return { format: 'npc-project', schemaVersion: 1, project: { id: 'browser-services', name: 'Pinned merchants' }, semantics: {
    targets: { engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, dialogueLocale: 'en',
    namespaces: actors.map(id => ({ id: 'namespace-' + id, projectId: 'browser_services', moduleId: 'shared' })),
    npcs: actors.map(id => ({ id: 'npc-' + id, name: id, dialogueRefs: ['dialogue-' + id] })),
    dialogues: actors.map(id => ({ id: 'dialogue-' + id, name: 'Merchant ' + id, npcRef: 'npc-' + id, namespaceRef: 'namespace-' + id,
      rootNodeRef: 'menu-' + id, persistence: { profile: 'hsqldb-world/v1', tables: [], features: ['stock', 'stock-purchases'] } })),
    nodes: actors.flatMap(id => [
      { id: 'menu-' + id, dialogueRef: 'dialogue-' + id, enabled: true, kind: 'text', textRef: 'text-menu-' + id,
        duration: 0, choiceRefs: ['buy-' + id], reactions: [], opaqueRef: null, entry: {} },
      { id: 'sale-' + id, dialogueRef: 'dialogue-' + id, enabled: true, kind: 'text', textRef: 'text-sale-' + id,
        duration: 0, choiceRefs: [], reactions: [0, 1].map(code => ({ code, nodeRef: 'result-' + id })), opaqueRef: null,
        entry: { serviceInstanceRef: id } },
      { id: 'result-' + id, dialogueRef: 'dialogue-' + id, enabled: true, kind: 'text', textRef: 'text-result-' + id,
        duration: 0, choiceRefs: [], reactions: [], opaqueRef: null, entry: {} },
    ]),
    choices: actors.map(id => ({ id: 'buy-' + id, ownerNodeRef: 'menu-' + id, nodeRef: 'sale-' + id, textRef: 'text-buy-' + id, enabled: true })),
    texts: actors.flatMap(id => ['menu', 'sale', 'result', 'buy'].map(kind => ({ id: 'text-' + kind + '-' + id,
      key: kind + '.' + id, values: { en: kind + ' ' + id }, placeholders: [] }))),
    modules: [{ id: 'merchant-service', name: 'Merchant', version: '1.0.0', profile: 'npc-service/action/v1', definition: {
      version: 1, service: 'merchant', keyScope: 'instance', bindings: { shopId: 'shop', typeId: 5, count: 1,
        price: { parameter: 'price' }, cooldownId: '', cooldownMs: 0 },
    } }],
    moduleInstances: actors.map(id => ({ id, name: 'Merchant ' + id, moduleRef: 'merchant-service', version: '1.0.0',
      npcRef: 'npc-' + id, namespaceRef: 'namespace-' + id, parameters: { price: 25 } })),
    quests: [], variables: [], catalogs: [], scenarios: [], resources: [], drafts: [],
  }, preservation: { originals: [], opaque: [], migrations: [] },
  presentation: { version: 1, workspaces: {}, bindings: {}, layout: {}, navigation: {} } };
}

test('offline services: two NPCs, isolated instance keys, refused overrides, persistent links and native-package export', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true, locale: 'fr', acceptDownloads: true });
    await context.addInitScript(() => localStorage.setItem('starmade-npccreator.locale', 'fr'));
    await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({
      path: fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url)), contentType: 'application/javascript',
    }));
    const page = await context.newPage(), errors = [];
    page.on('pageerror', errors.push.bind(errors)); page.on('dialog', dialog => dialog.accept());
    await page.goto(new URL('../../ui/index.html', import.meta.url).href);
    await page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork()');
    const original = fixture();
    await page.locator('#projectFile').setInputFiles({ name: 'services.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(original)) });
    await page.locator('#pendingDialogue').selectOption('dialogue-a'); await page.locator('#pendingOpen').click();
    await page.waitForFunction('window._npcProject.project().project.id === "browser-services" && !window._npcProject.hasUnsavedWork()');
    for (const id of ['a', 'b']) {
      await page.locator('#projectDialogue').selectOption('dialogue-' + id);
      await page.waitForFunction(id => window._npcProject.dialogueId() === 'dialogue-' + id && !window._npcProject.hasUnsavedWork(), id);
      const opened = await page.evaluate('window._npcProject.project()');
      assert.deepEqual(opened.semantics.moduleInstances, original.semantics.moduleInstances);
      assert.deepEqual(opened.semantics.modules, original.semantics.modules);
      assert.deepEqual(opened.semantics.nodes.find(n => n.id === 'sale-' + id).entry, { serviceInstanceRef: id });
      const lua = await page.locator('#luaOutput').textContent();
      assert.ok(lua.includes('service:1:' + id + ':shop'), id + ': independently prefixed stock key');
      assert.ok(!lua.includes('service:1:' + (id === 'a' ? 'b' : 'a') + ':shop'), id + ': no other instance key');
    }
    // An actual editor event must retain the central ID while inactive, through
    // project history and IndexedDB reload; no restored action literal is trusted.
    await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_stock_sell",false)[0].setEnabled(false)');
    await page.waitForFunction('window._npcProject.project().semantics.drafts.some(row=>row.id==="sale-b" && row.definition.serviceReference?.entry.serviceInstanceRef==="b") && !window._npcProject.hasUnsavedWork()');
    assert.equal(await page.evaluate('window._npcProject.project().semantics.nodes.some(row=>row.id==="sale-b")'), false);
    assert.deepEqual(await page.evaluate('window._npcProject.project().semantics.moduleInstances'), original.semantics.moduleInstances);
    await page.locator('#projectUndo').click();
    await page.waitForFunction('window._npcProject.project().semantics.nodes.some(row=>row.id==="sale-b" && row.entry.serviceInstanceRef==="b") && !window._npcProject.hasUnsavedWork()');
    await page.locator('#projectRedo').click();
    await page.waitForFunction('window._npcProject.project().semantics.drafts.some(row=>row.id==="sale-b") && !window._npcProject.hasUnsavedWork()');
    await page.reload();
    await page.waitForFunction('window._npcProject?.project()?.semantics.drafts.some(row=>row.id==="sale-b") && !window._npcProject.hasUnsavedWork()');
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_stock_sell",false)[0].isEnabled()'), false);
    await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_stock_sell",false)[0].setEnabled(true)');
    await page.waitForFunction('window._npcProject.project().semantics.nodes.some(row=>row.id==="sale-b" && row.entry.serviceInstanceRef==="b") && !window._npcProject.hasUnsavedWork()');
    assert.equal(await page.evaluate('window._npcProject.project().semantics.drafts.some(row=>row.id==="sale-b")'), false);
    await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_stock_sell",false)[0].setFieldValue(50,"PRICE")');
    await page.waitForFunction('document.getElementById("projectStatus").textContent.includes("SERVICE_AUTHORING_OVERRIDE")');
    assert.match(await page.locator('#luaOutput').textContent(), /AUTHORING_UNCAPTURED_WORKSPACE/);
    assert.deepEqual(await page.evaluate('window._npcProject.project().semantics.moduleInstances'), original.semantics.moduleInstances);
    assert.equal(await page.evaluate('window.downloadLua()'), false);
    await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_stock_sell",false)[0].setFieldValue(25,"PRICE")');
    await page.waitForFunction('!window._npcProject.hasUnsavedWork() && !document.getElementById("luaOutput").textContent.includes("AUTHORING_UNCAPTURED_WORKSPACE")');
    await page.reload();
    await page.waitForFunction('window._npcProject?.project()?.project.id === "browser-services" && !window._npcProject.hasUnsavedWork()');
    assert.equal(await page.evaluate('window._npcProject.dialogueId()'), 'dialogue-b');
    assert.deepEqual(await page.evaluate('window._npcProject.project().semantics.nodes.find(n=>n.id==="sale-b").entry'), { serviceInstanceRef: 'b' });
    await page.evaluate('window._npcAuthoring.selectEntity("b")');
    await page.locator('[data-service-input="parameters.price"]').fill('26');
    await page.locator('[data-service-apply-inputs]').click();
    await page.waitForFunction('window._npcProject.project().semantics.moduleInstances[1].parameters.price === 26 && !window._npcProject.hasUnsavedWork()');
    assert.equal(await page.evaluate('window._npcProject.project().semantics.moduleInstances[0].parameters.price'), 25);
    await page.locator('[data-service-revision-field="id"]').fill('merchant-service-v2');
    await page.locator('[data-service-revision-field="version"]').fill('2.0.0');
    await page.locator('[data-service-revision-field="bindings"]').fill(JSON.stringify({ shopId: 'shop', typeId: 5, count: 1,
      price: { parameter: 'newPrice' }, cooldownId: '', cooldownMs: 0 }));
    await page.locator('[data-service-publish]').click();
    assert.match(await page.locator('[data-service-revision-diff]').textContent(), /definition.bindings.price.parameter/);
    assert.deepEqual(await page.evaluate('window._npcProject.project().semantics.modules.map(row=>row.id)'), ['merchant-service']);
    await page.locator('[data-service-apply-revision]').click();
    await page.waitForFunction('window._npcProject.project().semantics.modules.length === 2 && !window._npcProject.hasUnsavedWork()');
    assert.deepEqual(await page.evaluate('window._npcProject.project().semantics.moduleInstances.map(row=>row.moduleRef)'), ['merchant-service', 'merchant-service']);
    await page.locator('[data-service-target]').selectOption('merchant-service-v2');
    assert.equal(await page.locator('[data-service-migrate-instance]:checked').count(), 0);
    await page.locator('[data-service-migrate-instance="b"]').check();
    await page.locator('[data-service-migrate-input="b.newPrice"]').fill('30');
    await page.locator('[data-service-review-migration]').click();
    const review = JSON.parse(await page.locator('[data-service-migration-diff]').textContent());
    assert.deepEqual(review.instances.map(row => row.instanceRef), ['b']);
    assert.equal(review.instances[0].expected.parameters.price, 26); assert.equal(review.instances[0].parameters.newPrice, 30);
    await page.locator('[data-service-migrate]').click();
    await page.waitForFunction('window._npcProject.project().semantics.moduleInstances[1].moduleRef === "merchant-service-v2" && !window._npcProject.hasUnsavedWork()');
    assert.equal(await page.evaluate('window._npcProject.project().semantics.moduleInstances[0].moduleRef'), 'merchant-service');
    await page.reload();
    await page.waitForFunction('window._npcProject?.project()?.semantics.moduleInstances[1]?.moduleRef === "merchant-service-v2" && !window._npcProject.hasUnsavedWork()');
    assert.equal(await page.evaluate('window._npcProject.project().semantics.moduleInstances[1].parameters.newPrice'), 30);
    assert.deepEqual(await page.evaluate('window._npcProject.project().semantics.nodes.find(n=>n.id==="sale-b").entry'), { serviceInstanceRef: 'b' });
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#projectExportPackage').click()]);
    const pack = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(pack.format, 'npc-native-package'); assert.equal(pack.locale, 'en');
    assert.equal(pack.selectedDialogueRef, 'dialogue-b'); assert.equal(pack.scripts.length, 1);
    assert.equal(pack.dependencies.modules[0].execution, 'native-action');
    assert.ok(pack.scripts[0].lua.includes('service:1:b:shop')); assert.equal(pack.resourcePolicy, 'external-not-included');
    // Create two different service families through actual French controls.
    // Existing merchant rules/pins/prices must survive both complete commands.
    const previousInstances = await page.evaluate('window._npcProject.project().semantics.moduleInstances');
    await page.locator('#authoringCreationPanel summary').click();
    const fillCreation = async (kind, values) => {
      for (const [key, value] of Object.entries(values)) {
        const control = page.locator('[data-service-creation-field="' + kind + '.' + key + '"]');
        if (await control.evaluate(node => node.tagName) === 'SELECT') await control.selectOption(value);
        else await control.fill(value);
      }
    };
    for (const family of ['recruitment', 'toll']) {
      const moduleId = family + '-created';
      await fillCreation('module', { id: moduleId, name: family, version: '1.0.0', service: family, keyScope: 'none',
        bindings: JSON.stringify(family === 'recruitment' ? {} : { price: { parameter: 'fee' }, x: 0, y: 1, z: 2, active: true }) });
      await page.locator('[data-service-creation-submit="module"]').click();
      await page.waitForFunction(id => window._npcProject.project().semantics.modules.some(row => row.id === id) && !window._npcProject.hasUnsavedWork(), moduleId);
      assert.equal(await page.evaluate('window._npcProject.dialogueId()'), 'dialogue-b');
      const actor = family === 'recruitment' ? 'a' : 'b';
      await fillCreation('attachment', { name: family, moduleRef: moduleId, dialogueRef: 'dialogue-' + actor, ownerNodeRef: 'menu-' + actor,
        namespaceRef: 'namespace-' + actor, parameters: JSON.stringify(family === 'recruitment' ? {} : { fee: 10 }),
        label: family, text: family, results: JSON.stringify(family === 'recruitment' ? { 0: 'Hired', '-2': 'Crew full', '-3': 'Different faction' }
          : { 0: 'Confirmed', 1: 'Already active', '-1': 'Refunded', '-2': 'Insufficient credits', 2: 'Wait and confirm' }),
        confirmationLabel: family === 'toll' ? 'Continue' : '', enablePersistence: family === 'toll' ? 'true' : 'false' });
      await page.locator('[data-service-creation-submit="attachment"]').click();
      await page.waitForFunction(id => window._npcProject.project().semantics.moduleInstances.some(row => row.moduleRef === id) && !window._npcProject.hasUnsavedWork(), moduleId);
      assert.deepEqual(await page.evaluate('window._npcProject.project().semantics.moduleInstances.slice(0,2)'), previousInstances);
      assert.equal(await page.evaluate('window._npcProject.dialogueId()'), 'dialogue-b');
    }
    assert.equal(await page.evaluate('window._npcProject.editable()'), true, await page.locator('#projectDiagnostics').textContent());
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_paid_activate",false).length'), 1);
    assert.equal(await page.evaluate('Boolean(Blockly.getMainWorkspace().getBlocksByType("npc_paid_activate",false)[0].getInputTargetBlock("ALREADY_ACTIVE"))'), true);
    await page.locator('#projectDialogue').selectOption('dialogue-a');
    await page.waitForFunction('window._npcProject.dialogueId() === "dialogue-a" && !window._npcProject.hasUnsavedWork()');
    assert.equal(await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_hire",false).length'), 1);
    const newInstances = await page.evaluate('window._npcProject.project().semantics.moduleInstances');
    await page.reload();
    await page.waitForFunction('window._npcProject?.project()?.project.id === "browser-services" && !window._npcProject.hasUnsavedWork()');
    assert.deepEqual(await page.evaluate('window._npcProject.project().semantics.moduleInstances'), newInstances);
    assert.equal(await page.evaluate('window._npcProject.dialogueId()'), 'dialogue-a');
    assert.doesNotMatch(await page.locator('#luaOutput').textContent(), /-- ERROR|-- ERREUR/);
    const [createdDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#projectExportPackage').click()]);
    const createdPackage = JSON.parse(await readFile(await createdDownload.path(), 'utf8'));
    assert.deepEqual(createdPackage.dependencies.modules.map(row => row.moduleRef).sort(), ['merchant-service', 'recruitment-created']);
    assert.equal(createdPackage.selectedDialogueRef, 'dialogue-a');
    // Structured merchant preparation uses the same project authority, not a
    // visual copy of the module's payment/delivery or stock reset action.
    await page.locator('#authoringCreationPanel').evaluate(node => { node.open = true; });
    const beforeTrade = await page.evaluate('window._npcProject.project().semantics.moduleInstances');
    const tradeFields = { name: 'Offre structurée', moduleRef: 'merchant-service', dialogueRef: 'dialogue-a', ownerNodeRef: 'menu-a', namespaceRef: 'namespace-a',
      parameters: '{"price":25}', label: 'Acheter', text: 'Achat', enablePersistence: 'true', successText: 'Confirmé ou déjà enregistré', purchaseRefusalText: 'Refusé sans livraison',
      condition: '{"kind":"credits","operator":">=","amount":25}', conditionText: 'Condition refusée', stockMode: 'initialize-if-missing', stockCount: '3', refusalLabel: '', refusalNodeRef: '' };
    for (const [key, value] of Object.entries(tradeFields)) {
      const control = page.locator('[data-trade-field="' + key + '"]');
      if (await control.evaluate(node => node.tagName) === 'SELECT') await control.selectOption(value);
      else await control.fill(value);
    }
    const tradePreview = JSON.parse(await page.locator('[data-trade-preview]').textContent());
    assert.deepEqual(tradePreview.playerPays, { credits: 25 }); assert.deepEqual(tradePreview.playerReceives, { typeId: 5, count: 1 });
    assert.equal(tradePreview.stockPreparation.count, 3); assert.equal(tradePreview.condition.amount, 25); assert.equal(tradePreview.purchaseResults['1'], 'Refusé sans livraison');
    await page.locator('[data-trade-submit]').click();
    await page.waitForFunction(count => window._npcProject.project().semantics.moduleInstances.length === count + 1 && !window._npcProject.hasUnsavedWork(), beforeTrade.length);
    assert.deepEqual(await page.evaluate('window._npcProject.project().semantics.moduleInstances.slice(0,-1)'), beforeTrade);
    const tradeStock = await page.evaluate('window._npcProject.project().semantics.nodes.find(row=>row.entry.serviceStockInstanceRef)');
    assert.equal(tradeStock.entry.stockCount, 3); assert.equal(await page.evaluate('window._npcProject.editable()'), true);
    await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_stock_init",false)[0].setFieldValue(99,"QTY")');
    await page.waitForFunction('document.getElementById("projectStatus").textContent.includes("SERVICE_AUTHORING_OVERRIDE")');
    assert.deepEqual(await page.evaluate(id => window._npcProject.project().semantics.nodes.find(row=>row.id===id).entry, tradeStock.id), tradeStock.entry);
    await page.evaluate('Blockly.getMainWorkspace().getBlocksByType("npc_stock_init",false)[0].setFieldValue(3,"QTY")');
    await page.waitForFunction('!window._npcProject.hasUnsavedWork()');
    await page.reload();
    await page.waitForFunction('window._npcProject?.project()?.project.id === "browser-services" && !window._npcProject.hasUnsavedWork()');
    assert.deepEqual(await page.evaluate(id => window._npcProject.project().semantics.nodes.find(row=>row.id===id).entry, tradeStock.id), tradeStock.entry);
    assert.equal(await page.evaluate('window._npcProject.editable()'), true);
    assert.deepEqual(errors, []);
    await context.close();
  } finally { await browser.close(); }
});
