import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { IDBFactory } from 'fake-indexeddb';
import { archive, compareVersions, recover, installHome, directoryCopies } from '../ui/src/projectHome.js';
import { projectFromDialogue, serializeNpcProject } from '../src/project/NpcProject.js';
import { simulationIr, simulationNode } from './simulation-fixtures.js';

function document() {
  let seq = 0;
  return projectFromDialogue(simulationIr([
    simulationNode('hello', { choices: [{ label: 'Go', target: 'end' }] }), simulationNode('end'),
  ]), { engine: 'test', lua: '5.2', runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1', sqlSchema: 1 }, () => 'entity-' + ++seq);
}

describe('Version library and folder backups', () => {
  it('restores a missing reply, dependencies and owner references without replacing other edits', () => {
    const before = document(), after = structuredClone(before), s = after.semantics;
    const c = s.choices.pop(); s.nodes[0].choiceRefs = [];
    s.texts = s.texts.filter(t => t.id !== c.textRef);
    s.texts[0].values.en = 'Other'; s.nodes.pop();
    const next = recover(before, after, [c.id]);
    assert.deepEqual(next.semantics.nodes, before.semantics.nodes);
    assert.deepEqual(next.semantics.choices, before.semantics.choices);
    assert.equal(next.semantics.texts[0].values.en, 'Other');
    assert.equal(recover(before, next, [c.id, s.nodes[0].id]).semantics.choices.length, 1);
    assert.throws(() => recover(before, after, []), /SELECTION/);
    const dialogue = before.semantics.dialogues[0];
    const missing = structuredClone(before);
    missing.semantics.dialogues = []; missing.semantics.npcs[0].dialogueRefs = [];
    assert.deepEqual(recover(before, missing, [dialogue.id]).semantics.npcs, before.semantics.npcs);
    assert.deepEqual(recover(before, after, [s.nodes[0].id]).semantics.choices, before.semantics.choices);
    after.semantics.variables.push({ id: c.id });
    assert.throws(() => recover(before, after, [c.id]), /CONFLICT/);
    after.project.id = 'other'; assert.throws(() => compareVersions(before, after), /MISMATCH/);
    const invalid = structuredClone(before); invalid.semantics.dialogues[0].rootNodeRef = 'gone';
    assert.throws(() => recover(before, invalid, [c.id]), /PROJECT/);
  });
  it('provides local checkpoints, comparison, staged restore and navigation with denied and failed storage', async () => {
    const { window } = new JSDOM(readFileSync('ui/shell.html','utf8'), { url: 'https://test.local/' });
    const get = id => window.document.getElementById(id), el = key => get('home' + key), run = key => el(key).onclick();
    const db = new IDBFactory(), doc = document(), raw = serializeNpcProject(doc);
    let current, staged, history, action, confirm = true;
    window.indexedDB = db; window.confirm = () => confirm;
    el('Dialog').showModal = () => { action = 'show'; }; el('Dialog').close = () => { action = 'close'; };
    get('wizardPanel').scrollIntoView = () => { action = 'wizard'; };
    const ui = { controller: { projectView: () => current, history: () => history }, businessView: () => ({ project: current }),
      homeRows: async () => [{ key: doc.project.id, record: { current: raw } }, { key: 'other', record: { current: '{}' } }],
      loadNamedExample: name => { action = name; }, homeIndex: () => 0, stageBusinessEdit: p => { staged = p; } };
    const home = installHome(window, ui);
    await run('Title'); assert.equal(action, 'show'); await run('Compare'); assert.match(el('Report').textContent, /NO_HISTORY/);
    await run('Remove'); assert.match(el('Report').textContent, /NAMED/);
    await run('Recover'); assert.match(el('Report').textContent, /COMPARE_FIRST/);
    current = doc; home.saved(); await home.refresh();
    await run('Pin'); assert.match(el('Report').textContent, /NAME_OR_DRAFT/);
    el('Name').value = 'Test'; el('Memo').value = 'Before'; await run('Pin');
    assert.match(el('Versions').textContent, /Before/);
    const [item] = await archive(db, 'list'); await assert.rejects(archive(db, 'add', item.key, item));
    await assert.rejects(archive({ open() { const request = { error: Error('denied') }; queueMicrotask(() => request.onerror()); return request; } }, 'list'), /denied/);
    history = { history: [raw] }; el('Folder').value = 'A/B/C'; await run('Move'); assert.match(el('Cards').textContent, /A\/B\/C/);
    doc.semantics.texts[0].values.en = 'Edit'; doc.semantics.texts.push({ id: 'extra', key: 'extra', values: { en: 'plus' }, placeholders: [] });
    await run('Compare'); assert.match(el('Report').textContent, /Edit/);
    el('Changes').selectedIndex = 0; await run('Recover');
    assert.equal(staged.semantics.texts[0].values.en, 'hello'); assert.equal(staged.semantics.texts.at(-1).id, 'extra');
    el('Trash').checked = true; await run('Compare'); assert.equal(el('Changes').children.length, 0);
    confirm = false; await run('Remove'); assert.equal((await archive(db, 'list')).length, 1);
    confirm = true; await run('Remove'); assert.equal((await archive(db, 'list')).length, 0);
    el('Cards').querySelector('button').click(); assert.equal(action, 'close');
    await run('Example'); assert.equal(action, 'welcome_kiosk'); await run('Template'); assert.equal(action, 'wizard');
    await run('Backup'); assert.equal(action, 'close'); await run('Off');
    Object.defineProperty(window, 'localStorage', { get() { throw Error('denied'); } }); home.saved();
    window.close();
  });
  it('saves a trimmed project summary through the stamped draft and refuses concurrent changes', async () => {
    const {window} = new JSDOM(readFileSync('ui/shell.html','utf8'),{url:'https://test.local/'});
    window.indexedDB = new IDBFactory();
    const el = key => window.document.getElementById('home'+key);
    el('Dialog').showModal = () => {};
    let current = document(), draft = structuredClone(current), dirty = true, staged, accept = false;
    installHome(window,{controller:{projectView:()=>current,history:()=>({history:[]})},homeRows:async()=>[{key:current.project.id,record:{current:serializeNpcProject(current)}}],
      businessView:()=>({project:draft,dirty,stamp:1}),
      stageBusinessEdit(p,stamp) { assert.equal(stamp,1); staged=p; return {stamp:2}; },
      async applyBusinessDraft(stamp) { assert.equal(stamp,2); if (accept) current=staged; return accept; }});
    await el('Title').onclick();
    el('Description').value = '  Orion  ';
    await el('Describe').onclick(); assert.ok(el('Report').textContent);
    dirty=false; draft.project.id='other'; await el('Describe').onclick();
    draft=structuredClone(current); draft.presentation.navigation.description='concurrent';
    await el('Describe').onclick(); assert.equal(staged,undefined);
    draft=structuredClone(current);
    await el('Describe').onclick(); assert.ok(staged); assert.notEqual(current,staged);
    accept=true; await el('Describe').onclick();
    assert.equal(current.presentation.navigation.description,'Orion');
    assert.match(el('Report').textContent,/Description saved|Description enregistrée/);
    assert.equal(el('Cards').querySelector('.projectSummary').textContent,'Orion');
    await el('Title').onclick(); assert.equal(el('Description').value,'Orion');
    window.close();
  });
  it('limits directory writes to approved immutable snapshots, coalesces saves and aborts failures', async () => {
    const project = document(), writes = [], status = [];
    let approved = false, callback, blocked, failure, stale, aborts = 0, trigger, raw = 'A';
    const browser = { confirm: () => approved, crypto, clearTimeout() {}, setTimeout(fn) { callback = fn; } };
    const ui = { controller: { projectView: () => project, export: () => raw }, businessView: () => ({ project }),
      resources: { async entries() { if (stale) raw += 'x'; return []; } } };
    const copies = directoryCopies(browser, ui, text => status.push(text));
    await assert.rejects(copies.start(), /UNAVAILABLE/);
    const folder = { getFileHandle: async () => ({ createWritable: async () => ({
      write(text) { if (failure) throw Error('full'); if (trigger) copies.stop(); writes.push(JSON.parse(text)); },
      abort() { aborts++; }, close() {},
    }) }) };
    browser.showDirectoryPicker = () => { if (blocked) copies.stop(); return folder; };
    await copies.start(); assert.equal(writes.length, 0); approved = true; blocked = true;
    await copies.start(); assert.equal(writes.length, 0); blocked = false;
    await copies.start(); assert.equal(writes[0].format, 'npc-project-backup'); await copies.copy(); assert.equal(writes.length, 1);
    stale = true; raw = 'B'; await copies.copy(); assert.equal(writes.length, 1);
    stale = false; failure = true; copies.saved(); await callback(); assert.equal(status.at(-1), 'full');
    failure = false; trigger = true; await copies.copy(); assert.equal(aborts, 2);
    await copies.copy(); assert.equal(writes.length, 2);
  });
});
