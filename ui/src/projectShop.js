import { appendProjectService } from '../../src/project/ServiceCreation.ts';
import { attachProjectTradeOffer } from '../../src/project/TradeOffer.ts';
import { authoringMessage as message } from './authoringMessages.js';

export function shop(source, dialogueId, items, count, allocate) {
  const dialogue = source.semantics.dialogues.find(d => d.id === dialogueId);
  if (!items.length || items.length > 24 || !Number.isSafeInteger(count) || count < 0) throw new Error('SHOP_EXPECTED_1_TO_24_OFFERS_AND_STOCK');
  const id = allocate();
  let next = appendProjectService(source, { id, name: message('shopBuy'), version: '1.0.0', service: 'merchant', keyScope: 'instance',
    bindings: { shopId: { parameter: 'shop' }, typeId: { parameter: 'item' }, count: 1, price: { parameter: 'price' },
      cooldownId: 'wait', cooldownMs: 1000 } }).project;
  for (const { typeId, name, price } of items) {
    const label = message('shopBuy') + ' ' + name + ' · ' + price + ' cr';
    next = attachProjectTradeOffer(next, { service: { name, moduleRef: id, dialogueRef: dialogueId,
      ownerNodeRef: dialogue.rootNodeRef, namespaceRef: dialogue.namespaceRef, enablePersistence: true,
      parameters: { shop: 'item_' + typeId, item: typeId, price }, label, text: label, confirmationLabel: '',
      results: { 0: message('shopOk'), 1: message('shopNo') } }, condition: null,
      stock: { mode: 'initialize-if-missing', count }, refusal: { conditionText: '', choice: null } }, allocate).project;
  }
  return next;
}
export function installShop(browser, ui, catalog) {
  const el = key => browser.document.getElementById(key);
  el('shopStage').onclick = () => {
    try {
      const draft = ui.businessView(), items = catalog.category();
      if (!browser.confirm(message('shopConsent') + '\n' + items.map(i => i.name + ' · ' + i.price + ' cr · 1 s').join('\n'))) return;
      const next = shop(draft.project, ui.controller.dialogueId(), items, el('shopStock').valueAsNumber, () => 'shop-' + browser.crypto.randomUUID());
      ui.stageBusinessEdit(next, draft.stamp);
      el('projectJson').closest('details').open = true;
      el('catalogStatus').textContent = message('homeStaged');
    } catch (error) { el('catalogStatus').textContent = error.message; }
  };
}
