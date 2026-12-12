import { illustrate } from './authoringIllustrations.js';
import { authoringMessage as message } from './authoringMessages.js';

const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const topics = [
  ['#mapPanel, #navMap', 'map'], ['#projectExplorer, #navCommands, #commandDialog, #navFit', 'navigate'],
  ['#authoringDiagnosticPanel, #healthPanel, #navError, [data-panel=healthPanel]', 'checks'],
  ['#layoutDialog, #barView', 'layout'], ['#workspacetest, #workspaceTabtest', 'test'],
  ['#recoveryControls, #projectHistory, #projectHistoryLoad, #projectHistoryRestore', 'recovery'],
  ['#homeDialog, #homeTitle', 'home'], ['#projectControls, #barFile, #getLua', 'import'],
  ['#bridgeDialog, #bridgeTitle', 'bridge'], ['#gridDialog, #gridTitle, #projectTextsPanel, [data-panel=projectTextsPanel]', 'grid'],
  ['#wizardPanel, [data-panel=wizardPanel]', 'wizard'], ['#groupPanel, [data-panel=groupPanel]', 'groups'],
  ['#authoringCommands, [data-panel=authoringCommands]', 'insert'], ['#storyPanel, #storyGraph, #workspaceTabdialogue', 'story'],
  ['[data-trade-field], #shopStage, #shopStock', 'shop'], ['[data-service-creation-field], [data-service-field]', 'services'],
  ['[data-campaign-field], [data-campaign-reference-search]', 'campaign'],
  ['#authoringCreationPanel, [data-panel=authoringCreationPanel]', 'create'],
  ['#projectCatalogPanel, [data-panel=projectCatalogPanel]', 'catalog'],
  ['#authoringEnabled', 'disabled'], ['[data-field-name=TEXT], [data-field-name=LABEL]', 'placeholders']
];
const blockTopics = [
  [/quest|campaign/, 'quests'], [/memory|sqlite|stock|cooldown|rep_|flag/, 'persistence'],
  [/var/, 'variables'], [/check|cond|confirm|expr/, 'logic'], [/greeting|choice|say|goback/, 'dialog']
];

function chapters(document, reference) {
  const pages = [];
  function add(topic, card) {
    delete card.dataset.helpTopic;
    const heading = card.querySelector('h3');
    heading.textContent = heading.textContent.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').replace(/ +/g, ' ').trim();
    illustrate(document, topic, heading);
    pages.push({ topic, card, title: heading.textContent });
  }
  function guide(topic, title, ...steps) {
    const card = document.createElement('article');
    card.className = 'help-card';
    const heading = document.createElement('h3'), list = document.createElement('ol');
    heading.textContent = message(title);
    list.className = 'help-steps';
    for (const step of steps) {
      const row = document.createElement('li');
      row.textContent = step;
      list.append(row);
    }
    card.append(heading, list);
    add(topic, card);
  }
  const [start, ...cards] = document.querySelectorAll('#helpOutput .help-card');
  add('start', start.cloneNode(true));
  guide('tour', 'manualTour', message('manualKiosk'), message('manualKioskReply'), message('manualKioskDone'));
  guide('recovery', 'manualRecovery', message('manualRestore'), message('manualScope'), message('healthScope'));
  guide('home', 'homeTitle', message('manualHome'), message('manualLarge'), message('odysseyManual'), message('fieldManual'), message('dipManual'), message('dipPolicy'), message('odysseyHelp'), message('manualMissions'), message('manualDispatch'), message('manualCopy'));
  guide('wizard', 'wizardTitle', message('manualWizard'), message('wizardRefs'));
  guide('story', 'storyGraph', message('manualStory'), message('storyShared'));
  guide('insert', 'addBlock', message('manualInsert'), message('manualEdit'));
  guide('groups', 'groupTitle', message('groupHint'), message('groupSave'), message('groupPaste'));
  guide('create', 'creationTitle', message('creationHelp'), message('healthScope'));
  guide('campaign', 'createquest', message('campaignHelp'), message('manualDelivery'), message('campaignDraft'));
  guide('services', 'serviceCreate_module', message('serviceCreationHelp'), message('serviceHelp'), message('serviceMigrationHelp'));
  guide('catalog', 'catalogShort', message('manualCatalog'));
  guide('shop', 'tradeCreate', message('manualShop'), message('tradeHelp'));
  guide('grid', 'gridTitle', message('manualGrid'), message('gridGlossary'));
  guide('bridge', 'bridgeTitle', message('manualDeploy'), message('bridgeHint'));
  guide('navigate', 'manualNavigate', message('manualFind'), message('manualEdit'));
  guide('map', 'navMap', message('mapHint'), message('manualMap'));
  guide('test', 'manualTest', message('manualRun'), message('manualReplay'));
  guide('checks', 'diagnostics', message('manualFix'), message('healthScope'));
  guide('layout', 'layout', message('manualLayout'));
  guide('keys', 'manualKeys', ...Object.entries({ F1: 'manualTitle', 'Ctrl+K': 'explorer',
    'Ctrl+Shift+P': 'manualCommands', 'Alt+1': 'dialogue', 'Alt+2': 'logic', 'F8 / Shift+F8': 'diagnostics' })
    .map(([keys, name]) => keys + '   ·   ' + message(name)));
  let number = 0;
  for (const card of cards) add(card.dataset.helpTopic || ['categories', 'install'][number++], card.cloneNode(true));
  const order = ['start','tour','home','wizard','navigate','map','dialog','story','insert','categories','logic','variables',
    'placeholders','comments','disabled','groups','create','quests','campaign','catalog','shop','services',
    'persistence','grid','test','checks','import','bridge','install','safety','recovery','layout','keys'];
  const notes = { recovery:'manualSafe', start:'manualSafe', import:'manualSafe', install:'manualVerify', checks:'healthLink',
    campaign:'wizardRefs', shop:'healthPayment', persistence:'healthScope', grid:'storyShared' };
  pages.sort((a,b) => order.indexOf(a.topic) - order.indexOf(b.topic));
  for (const { topic, card } of pages) {
    if (!notes[topic]) continue;
    const note = document.createElement('aside'), label = document.createElement('strong');
    label.textContent = message('manualNote');
    note.append(label, message(notes[topic]));
    card.append(note);
  }
  for (const [type, info] of reference()) {
    const card = document.createElement('article');
    card.className = 'help-card';
    const heading = document.createElement('h3'), text = document.createElement('p'), fields = document.createElement('code');
    const [title, ...body] = info.tooltip.split('\n');
    heading.textContent = title.slice(0, 60);
    text.textContent = body.join('\n') || info.tooltip;
    fields.textContent = [type, ...info.fields].join(' · ');
    card.append(heading, text, fields);
    add(type, card);
  }
  for (const page of pages) page.text = normalize(page.card.textContent);
  return pages;
}

export function installManual(document, authoring, workspace, reference) {
  const el = id => document.getElementById(id);
  const dialog = el('manualDialog'), popup = el('manualPopup'), search = el('manualSearch');
  const contents = el('manualContents'), article = el('manualArticle'), context = el('manualContext');
  const tips = el('manualTip');
  let pages, matches, current, owner, description, title, selectionTopic;
  function select(page) {
    current = page;
    context.textContent = page.topic === selectionTopic ? el('authoringContextHelp').textContent : '';
    const index = matches.indexOf(page);
    el('manualPrev').disabled = index === 0;
    el('manualNext').disabled = index === matches.length - 1;
    el('manualPager').hidden = false;
    for (const button of contents.querySelectorAll('button')) button.setAttribute('aria-current', String(button.dataset.topic === page.topic));
    article.replaceChildren(page.card);
    el('manualReader').scrollTop = 0;
  }
  function filter() {
    const words = normalize(search.value).split(/\s+/);
    matches = pages.filter(page => words.every(word => page.text.includes(word)));
    contents.replaceChildren();
    for (const page of matches) {
      if (page.topic.startsWith('npc_') && !contents.querySelector('.manualDivider')) {
        const divider = document.createElement('strong');
        divider.className = 'manualDivider';
        divider.textContent = message('manualReference');
        contents.append(divider);
      }
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.topic = page.topic;
      button.textContent = page.title;
      button.onclick = () => select(page);
      contents.append(button);
    }
    if (matches.length) select(matches.includes(current) ? current : matches[0]);
    else {
      el('manualPager').hidden = true;
      context.textContent = '';
      article.textContent = message('manualEmpty');
    }
  }
  function open(topic) {
    if (dialog.open) return;
    hide();
    popup.hidePopover();
    pages ??= chapters(document, reference);
    const state = authoring.selection();
    const type = workspace.getBlockById(state.blockId)?.type;
    selectionTopic = type ? blockTopics.find(([pattern]) => pattern.test(type))?.[1] || 'categories' : 'start';
    const target = topic || (state.view === 'test' ? 'test' : selectionTopic);
    current = pages.find(page => page.topic === target);
    search.value = '';
    filter();
    dialog.showModal();
    search.focus();
    const active = contents.querySelector('[aria-current=true]');
    contents.scrollTop = active.offsetTop - contents.offsetTop;
  }
  function keys(event) {
    hide();
    if (event.key === 'F1' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
      open(topics.find(([selector]) => event.target.closest(selector))?.[1]);
    } else if (dialog.open) event.stopImmediatePropagation();
  }
  function turn(delta) {
    select(matches[matches.indexOf(current) + delta]);
    const button = contents.querySelector('[aria-current=true]');
    contents.scrollTop = button.offsetTop - contents.offsetTop;
  }
  el('manualNext').onclick = () => turn(1);
  el('manualPrev').onclick = () => turn(-1);
  search.placeholder = message('manualSearch');
  search.oninput = filter;
  el('manualOpen').onclick = () => open('start');
  el('manualKeys').onclick = () => open('keys');
  el('manualSelection').onclick = () => open(workspace.getBlockById(authoring.selection().blockId)?.type);
  el('manualClose').onclick = () => dialog.close();
  el('manualMenu').setAttribute('aria-label', el('manualOpen').querySelector('span').textContent);
  const hints = {
    projectHistoryRestore: message('manualRestore'), projectForkRemap: message('manualCopy'),
    projectForkPreserve: message('manualCopy'), authoringAdd: message('manualInsert'),
    toolInsert: message('manualInsert'), toolReplace: message('manualInsert'), shopStage: message('manualShop'),
    simulationLoad: message('manualLoad'), simulationStep: message('manualStep'),
    getLua: message('manualLua'), projectExport: message('manualJson'), projectExportPackage: message('manualPackage'),
    homeTitle: message('manualHome'), bridgeTitle: message('bridgeHint'), gridTitle: message('manualGrid'),
    groupPanel: message('groupHint'), wizardPanel: message('manualWizard'), projectCatalogPanel: message('manualCatalog'),
    projectTextsPanel: message('manualGrid'), healthPanel: message('manualFix'), authoringCommands: message('manualInsert'),
    authoringCreationPanel: message('creationHelp'), storyGraph: message('manualStory'),
    manualMenu: message('manualTitle') + ' · F1', navMap: message('mapHint'),
    navCommands: message('manualCommands') + ' · Ctrl+Shift+P', navError: message('manualFix'),
    layoutOpen: message('manualLayout'), authoringSearch: message('manualFind'),
    workspaceTabdialogue: message('dialogue') + ' · Alt+1', workspaceTablogic: message('logic') + ' · Alt+2',
    workspaceTabtest: message('manualRun'), authoringEnabled: message('enabled'),
    navFit: message('navFit'), navStar: message('navStar'), navBack: message('navBack'),
    navNext: message('navNext'), navCycle: message('navCycle')
  };
  function hide() {
    if (owner) {
      if (description) owner.setAttribute('aria-describedby', description);
      else owner.removeAttribute('aria-describedby');
      if (title) owner.title = title;
    }
    owner = null;
    tips.hidden = true;
  }
  function show(event) {
    const control = event.target.closest('button,input,select');
    if (!control || dialog.open) return;
    const text = control.dataset.fieldName
      ? el('authoringContextHelp').textContent : hints[control.id] || hints[control.dataset.panel];
    if (!text) return;
    hide();
    owner = control;
    description = control.getAttribute('aria-describedby');
    title = control.title;
    control.removeAttribute('title');
    control.setAttribute('aria-describedby', description ? description + ' ' + tips.id : tips.id);
    tips.textContent = text;
    tips.hidden = false;
    const rect = control.getBoundingClientRect();
    tips.style.left = Math.max(6, Math.min(rect.left, document.documentElement.clientWidth - tips.offsetWidth - 6)) + 'px';
    tips.style.top = (rect.bottom + tips.offsetHeight + 8 > document.documentElement.clientHeight
      ? Math.max(6, rect.top - tips.offsetHeight - 6) : rect.bottom + 6) + 'px';
  }
  const listeners = { keydown: keys, focusin: show, pointerover: show, pointerout: hide, focusout: hide, click: hide, scroll: hide };
  for (const [name, listener] of Object.entries(listeners)) document.addEventListener(name, listener, true);
  return () => {
    hide();
    for (const [name, listener] of Object.entries(listeners)) document.removeEventListener(name, listener, true);
  };
}
