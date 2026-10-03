/** Real offline Chromium central-quest tasks; this does not certify native Lua/game execution. */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { campaignEnglish, campaignTranslations } from '../../ui/src/authoringCampaignMessages.js';
import { creationEnglish, creationTranslations } from '../../ui/src/authoringCreationMessages.js';
import { projectEnglish } from '../../ui/src/projectMessages.js';
import { projectTranslations } from '../../ui/src/projectTranslations.js';

const editor = new URL('../../ui/index.html', import.meta.url).href;
const blockly = fileURLToPath(new URL('../../node_modules/blockly/blockly.min.js', import.meta.url));
function fixture() {
  const npcs = ['recruiter', 'trader', 'commander'];
  const transitions = ['accept', 'handover', 'claim'];
  return { format: 'npc-project', schemaVersion: 1, project: { id: 'browser-campaign', name: 'Campaign' }, semantics: {
    targets: { engine: 'fixture', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, dialogueLocale: 'en',
    namespaces: ['shared', ...npcs].map(moduleId => ({ id: 'ns-' + moduleId, projectId: 'browser_campaign', moduleId })),
    npcs: npcs.map(id => ({ id, name: id, dialogueRefs: ['dialogue-' + id] })),
    dialogues: npcs.map(id => ({ id: 'dialogue-' + id, name: id, npcRef: id, namespaceRef: 'ns-' + id, rootNodeRef: 'root-' + id,
      persistence: { profile: 'hsqldb-world/v1', tables: [], features: ['campaigns'] } })),
    nodes: [...npcs.map((id, i) => ({ id: 'root-' + id, dialogueRef: 'dialogue-' + id, enabled: true, kind: 'text', textRef: 'text-' + id,
      duration: 0, choiceRefs: [], reactions: [0, 1].map(code => ({ code, nodeRef: 'result-' + id })), opaqueRef: null,
      entry: { action: { kind: 'campaign-transition', questRef: 'delivery-quest', transitionRef: transitions[i] } } })),
    ...npcs.map(id => ({ id: 'result-' + id, dialogueRef: 'dialogue-' + id, enabled: true, kind: 'text', textRef: 'text-' + id,
      duration: 0, choiceRefs: [], reactions: [], opaqueRef: null, entry: {} }))],
    texts: npcs.map(id => ({ id: 'text-' + id, key: 'text-' + id, values: { en: 'Hello' }, placeholders: [] })),
    quests: [{ id: 'delivery-quest', name: 'Delivery', profile: 'structured-quest/v1', namespaceRef: 'ns-shared', storageKey: 'delivery',
      stages: [{ id: 'deliver', name: 'Delivery', legacyStep: null }, { id: 'reward', name: 'Reward', legacyStep: null }], stageRefs: ['deliver', 'reward'], definition: {
        version: 1, initialStageRef: 'deliver', repeatability: 'after-terminal', cooldownMs: 1000, prerequisites: [],
        objectives: [{ id: 'ore', name: 'Ore', kind: 'deliver-items', stageRef: 'deliver', typeId: 5, count: 3 }],
        rewards: [{ id: 'bonus', name: 'Bonus', credits: 25, typeId: 0, count: 0, reputationNpcRef: null, reputationDelta: 0 }],
        transitions: [
          { id: 'accept', name: 'Accept', kind: 'start', npcRefs: ['recruiter'], fromStageRef: null, toStageRef: 'deliver', objectiveRefs: [], rewardRef: null },
          { id: 'handover', name: 'Deliver', kind: 'advance', npcRefs: ['trader'], fromStageRef: 'deliver', toStageRef: 'reward', objectiveRefs: ['ore'], rewardRef: null },
          { id: 'claim', name: 'Claim', kind: 'complete', npcRefs: ['commander'], fromStageRef: 'reward', toStageRef: null, objectiveRefs: [], rewardRef: 'bonus' },
        ],
      } }], variables: [], modules: [], moduleInstances: [], catalogs: [], scenarios: [], resources: [], drafts: [], choices: [],
  }, preservation: { originals: [{ id: 'source', kind: 'lua', source: '-- retained, never executed' }], opaque: [], migrations: [] },
  presentation: { version: 1, workspaces: {}, bindings: {}, layout: {}, navigation: {} } };
}

test('central campaign inspector: six locales, native-view-independent editing, applied restart, refused drafts and cross-references', { timeout: 120000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
      const context = await browser.newContext({ offline: true, locale, viewport: { width: 320, height: 900 }, acceptDownloads: true });
      await context.addInitScript(locale => localStorage.setItem('starmade-npccreator.locale', locale), locale);
      await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: blockly, contentType: 'application/javascript' }));
      const page = await context.newPage(), errors = []; page.on('pageerror', errors.push.bind(errors)); page.on('dialog', dialog => dialog.accept());
      await page.goto(editor); await page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork()');
      const original = fixture();
      await page.locator('#projectFile').setInputFiles({ name: 'campaign.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(original)) });
      await page.locator('#pendingDialogue').selectOption('dialogue-trader'); await page.locator('#pendingOpen').click();
      await page.waitForFunction('window._npcProject.project()?.project.id === "browser-campaign" && !window._npcProject.hasUnsavedWork()');
      const opened = await page.evaluate('window._npcProject.project()');
      assert.deepEqual(opened.semantics, original.semantics, 'opening a cacheless campaign changes presentation, not business authority');
      assert.deepEqual(opened.preservation.originals[0], original.preservation.originals[0]);
      assert.equal(await page.evaluate('Blockly.getMainWorkspace().getBlockById(window._npcProject.project().presentation.bindings["root-trader"]).campaignRoot_'), true);
      const projectDictionary = locale === 'en' ? projectEnglish : projectTranslations[locale];
      assert.equal(await page.locator('#projectExportPackage').textContent(), projectDictionary.exportPackage);
      assert.equal(await page.locator('[data-project-message="packageNotice"]').textContent(), projectDictionary.packageNotice);
      const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#projectExportPackage').click()]);
      assert.equal(download.suggestedFilename(), 'npc-scripts.native-package.json');
      const pack = JSON.parse(await readFile(await download.path(), 'utf8'));
      assert.equal(pack.format, 'npc-native-package'); assert.equal(pack.locale, 'en', 'chrome language cannot change authored export locale');
      assert.equal(pack.selectedDialogueRef, 'dialogue-trader'); assert.equal(pack.scripts.length, 3);
      assert.deepEqual(pack.dependencies.npcRefs, ['commander', 'recruiter', 'trader']);
      assert.deepEqual(pack.dependencies, JSON.parse(await page.locator('#projectDependencies').textContent()));
      assert.doesNotMatch(JSON.stringify(pack), /retained, never executed/);
      assert.equal(new Set(pack.scripts.map(script => script.path.toLowerCase())).size, 3);
      await page.evaluate('window._npcAuthoring.selectEntity("delivery-quest")');
      const dictionary = locale === 'en' ? campaignEnglish : campaignTranslations[locale];
      assert.equal(await page.locator('#authoringPermission').textContent(), dictionary.campaignDraft);
      assert.equal(await page.locator('#authoringEnabled').isDisabled(), true);
      assert.equal(await page.locator('#authoringAdd').isDisabled(), true);
      for (const entry of await page.locator('[data-campaign-field]').evaluateAll(nodes => nodes.map(node => [node.dataset.campaignField.split('.').at(-1), node.getAttribute('aria-label')]))) {
        assert.equal(entry[1], dictionary['campaign_' + entry[0]], locale + ': ' + entry[0]);
      }
      assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), locale + ': inspector page overflow');
      const name = page.locator('[data-campaign-field="name"]');
      await name.fill('Renamed ' + locale); await page.evaluate('window._npcAuthoring.refresh()');
      assert.equal(await name.inputValue(), 'Renamed ' + locale);
      assert.equal(await page.evaluate('window._npcProject.project().semantics.quests[0].name'), 'Delivery');
      assert.equal(await page.evaluate('JSON.parse(document.getElementById("projectJson").value).semantics.quests[0].name'), 'Renamed ' + locale);
      assert.equal(await page.evaluate(`(() => { const event = new Event('beforeunload', {cancelable:true}); dispatchEvent(event); return event.defaultPrevented; })()`), true);
      const cooldown = page.locator('[data-campaign-field="definition.cooldownMs"]');
      await cooldown.fill(''); assert.match(await page.locator('[data-campaign-diagnostics]').textContent(), /CAMPAIGN_NUMBER/);
      await cooldown.fill('2000'); await page.locator('[data-campaign-apply]').click();
      await page.waitForFunction('window._npcProject.project().semantics.quests[0].definition.cooldownMs === 2000 && !window._npcProject.hasUnsavedWork()');
      let project = await page.evaluate('window._npcProject.project()');
      assert.equal(project.semantics.quests[0].name, 'Renamed ' + locale);
      assert.deepEqual(project.semantics.namespaces, original.semantics.namespaces); assert.deepEqual(project.preservation, opened.preservation);
      assert.equal(await page.evaluate('window._npcAuthoring.selection().dialogueId'), 'dialogue-trader');
      // Deliberately lose the optional localStorage pointer; the committed
      // IndexedDB selection must restore the exact project and dialogue.
      await page.evaluate('localStorage.removeItem("starmade-npc-project.last-v1")');
      await page.reload(); await page.waitForFunction('window._npcProject?.project()?.project.id === "browser-campaign" && !window._npcProject.hasUnsavedWork()');
      assert.equal(await page.evaluate('window._npcProject.dialogueId()'), 'dialogue-trader');
      project = await page.evaluate('window._npcProject.project()'); assert.equal(project.semantics.quests[0].name, 'Renamed ' + locale);
      await page.evaluate('window._npcAuthoring.selectEntity("delivery-quest")');
      assert.match(await page.locator('#authoringReferences').textContent(), /stageRefs/);
      await page.locator('#projectJson').locator('..').locator('summary').click();
      await page.locator('#projectJson').fill('{unfinished');
      await page.evaluate('window._npcAuthoring.refresh()');
      assert.equal(await page.locator('#projectJson').inputValue(), '{unfinished');
      assert.equal((await page.evaluate('window._npcProject.project()')).semantics.quests[0].name, 'Renamed ' + locale);
      assert.deepEqual(errors, []); await context.close();
    }
  } finally { await browser.close(); }
});

test('central creation and attachment: six locales, explicit ownership, disabled admission, stable capture and durable restart', { timeout: 120000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    for (const locale of ['en', 'fr', 'de', 'es', 'ru', 'ja']) {
      const context = await browser.newContext({ offline: true, locale, viewport: { width: 320, height: 900 } });
      await context.addInitScript(locale => localStorage.setItem('starmade-npccreator.locale', locale), locale);
      await context.route('**/blockly@10.4.3/blockly.min.js', route => route.fulfill({ path: blockly, contentType: 'application/javascript' }));
      const page = await context.newPage(), errors = []; page.on('pageerror', errors.push.bind(errors)); page.on('dialog', dialog => dialog.accept());
      await page.goto(editor); await page.waitForFunction('window._npcProject?.project() && !window._npcProject.hasUnsavedWork()');
      const original = fixture(), dictionary = locale === 'en' ? creationEnglish : creationTranslations[locale];
      await page.locator('#projectFile').setInputFiles({ name: 'campaign.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(original)) });
      await page.locator('#pendingDialogue').selectOption('dialogue-trader'); await page.locator('#pendingOpen').click();
      await page.waitForFunction('window._npcProject.project()?.project.id === "browser-campaign" && !window._npcProject.hasUnsavedWork()');
      await page.locator('#authoringCreationPanel summary').click();
      assert.equal(await page.locator('#authoringCreationPanel summary').textContent(), dictionary.creationTitle);
      for (const entry of await page.locator('[data-creation-field]').evaluateAll(nodes => nodes.map(node => [node.dataset.creationField.split('.').at(-1), node.getAttribute('aria-label')]))) assert.equal(entry[1], dictionary['creation_' + entry[0]]);
      for (const [key, value] of Object.entries({ name: 'Created NPC', dialogueName: 'Greeting', text: 'Hello new NPC', projectId: 'browser_campaign', moduleId: 'created' })) await page.locator('[data-creation-field="npc.' + key + '"]').fill(value);
      assert.equal(await page.evaluate('window._npcProject.project().semantics.npcs.length'), 3, 'unapplied creation must not mutate the authority');
      await page.locator('[data-creation-submit="npc"]').click();
      await page.waitForFunction('window._npcProject.project().semantics.npcs.length === 4 && !window._npcProject.hasUnsavedWork()');
      const npc = await page.evaluate('window._npcProject.project().semantics.npcs.at(-1)');
      assert.equal(await page.evaluate('window._npcProject.dialogueId()'), 'dialogue-trader');
      assert.equal(await page.locator('[data-creation-field="npc.name"]').inputValue(), '');
      for (const [key, value] of Object.entries({ name: 'Created quest', storageKey: 'created_quest' })) await page.locator('[data-creation-field="quest.' + key + '"]').fill(value);
      await page.locator('[data-creation-field="quest.namespaceRef"]').selectOption('ns-shared');
      await page.locator('[data-creation-field="quest.npcRef"]').selectOption(npc.id); await page.locator('[data-creation-submit="quest"]').click();
      await page.waitForFunction('window._npcProject.project().semantics.quests.length === 2 && !window._npcProject.hasUnsavedWork()');
      const quest = await page.evaluate('window._npcProject.project().semantics.quests.at(-1)');
      assert.equal(quest.namespaceRef, 'ns-shared'); assert.equal(quest.storageKey, 'created_quest');
      assert.deepEqual(quest.definition.transitions[0].npcRefs, [npc.id]);
      await page.locator('#projectDialogue').selectOption(npc.dialogueRefs[0]);
      await page.waitForFunction(id => window._npcProject.dialogueId() === id, npc.dialogueRefs[0]);
      assert.equal(await page.evaluate('window._npcProject.editable()'), true, JSON.stringify(await page.evaluate('window._npcProject.diagnostics()')));
      await page.waitForFunction('!window._npcProject.hasUnsavedWork()');
      const rootId = await page.evaluate('window._npcProject.project().semantics.dialogues.at(-1).rootNodeRef');
      await page.evaluate(id => window._npcAuthoring.selectEntity(id), rootId);
      await page.locator('#authoringCommands summary').click();
      await page.locator('#authoringBlockType').selectOption('npc_choice'); await page.locator('#authoringPort').selectOption('CHOICES'); await page.locator('#authoringAdd').click();
      await page.waitForFunction('Blockly.getSelected()?.type === "npc_choice" && window._npcProject.project().semantics.choices.length === 1 && !window._npcProject.hasUnsavedWork()');
      await page.locator('#authoringBlockType').selectOption('npc_campaign_transition'); await page.locator('#authoringPort').selectOption('ACTIONS'); await page.locator('#authoringAdd').click();
      await page.waitForFunction('Blockly.getSelected()?.type === "npc_campaign_transition" && window._npcProject.project().semantics.drafts.length === 2 && !window._npcProject.hasUnsavedWork()');
      assert.deepEqual(await page.evaluate('window._npcProject.project().semantics.drafts.map(draft => draft.definition.type).sort()'), ['npc_campaign_transition', 'npc_choice']);
      assert.equal(await page.locator('#authoringEnabled').isChecked(), false);
      const selector = page.locator('[data-campaign-reference]'), search = page.locator('[data-campaign-reference-search]');
      assert.equal(await selector.getAttribute('aria-label'), dictionary.campaignReference); assert.equal(await search.getAttribute('aria-label'), dictionary.campaignReferenceSearch);
      await search.fill('created quest'); assert.equal(await selector.locator('option').count(), 3, 'only the unresolved draft and two actor-owned transitions are shown');
      await selector.selectOption(JSON.stringify([quest.id, quest.definition.transitions[0].id]));
      await page.waitForFunction(id => window._npcProject.project().semantics.drafts.some(draft => draft.definition.fields.TRANSITION_REF === id) && !window._npcProject.hasUnsavedWork(), quest.definition.transitions[0].id);
      assert.equal(await page.locator('#authoringEnabled').isChecked(), false, 'reference selection does not activate a draft');
      await page.locator('#authoringEnabled').check();
      await page.waitForFunction(id => window._npcProject.project().semantics.nodes.some(node => node.entry.action?.questRef === id) && !window._npcProject.hasUnsavedWork(), quest.id);
      const attached = await page.evaluate(id => window._npcProject.project().semantics.nodes.find(node => node.dialogueRef === id && node.entry.action?.kind === 'campaign-transition'), npc.dialogueRefs[0]);
      assert.ok(attached); assert.equal(attached.entry.action.transitionRef, quest.definition.transitions[0].id);
      await selector.selectOption(JSON.stringify([quest.id, quest.definition.transitions[1].id]));
      await page.waitForFunction(([id, transition]) => window._npcProject.project().semantics.nodes.find(node => node.id === id)?.entry.action.transitionRef === transition && !window._npcProject.hasUnsavedWork(), [attached.id, quest.definition.transitions[1].id]);
      const after = await page.evaluate('window._npcProject.project()');
      assert.equal(after.semantics.nodes.find(node => node.id === attached.id).entry.action.transitionRef, quest.definition.transitions[1].id);
      assert.deepEqual(after.semantics.quests.at(-1), quest); assert.deepEqual(after.semantics.quests[0], original.semantics.quests[0]);
      assert.deepEqual(after.semantics.targets, original.semantics.targets); assert.deepEqual(await page.evaluate('window._npcProject.diagnostics()'), []);
      assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), locale + ': creation page overflow');
      await page.reload(); await page.waitForFunction('window._npcProject?.project()?.semantics.quests.length === 2 && !window._npcProject.hasUnsavedWork()');
      assert.deepEqual(await page.evaluate('window._npcProject.project()'), after); assert.deepEqual(errors, []);
      await context.close();
    }
  } finally { await browser.close(); }
});
