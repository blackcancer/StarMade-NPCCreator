import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { projectFromDialogue, compileProjectDialogue } from '../src/project/NpcProject.js';
import { authoringIndex } from '../ui/src/authoringModel.js';
import { storyLayout, editStory, installStory } from '../ui/src/authoringStory.js';

const targets = { engine: '0.304.7', lua: '5.2' as const, runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1' as const, sqlSchema: 1 };
let sequence = 0;
const id = () => 'story-' + ++sequence;
function fixture() {
  const project = projectFromDialogue({ version: 1, name: 'Merchant', root: 'hello', nodes: [
    { id: 'hello', kind: 'text', text: 'Welcome', duration: 0, choices: [{ label: 'Buy', target: 'sale' }] },
    { id: 'sale', kind: 'text', text: 'Done', duration: 0, choices: [] },
  ] }, targets, id);
  const dialogue = project.semantics.dialogues[0], index = authoringIndex(project, dialogue.id);
  return { project, dialogue, index, root: dialogue.rootNodeRef, end: project.semantics.choices[0].nodeRef };
}

describe('Story graph and inline authoring', () => {
  it('layers a diamond, marks player returns and automatic cycles, and isolates reachable nodes', () => {
    const graph = { root: 'a', nodes: [...'abcde'].map(id => ({ id })), edges: ['ab', 'ac', 'bd', 'cd', 'da', 'cc'].map(([from, to]) =>
      ({ from, to, enabled: true, resolved: true, kind: to === 'a' ? 'choice' : 'reaction' })) };
    const layout = storyLayout(graph, 'd', 'storyRoutes');
    assert.equal(layout.positions.get('d').column, 2);
    assert.deepEqual([...layout.cycles.values()], ['storyReturn', 'storyLoop']);
    assert.equal(layout.positions.get('e').route, false); assert.equal(layout.positions.get('a').route, true);
    assert.equal(storyLayout(graph, 'e', 'storyBranch').positions.size, 1);
    assert.equal(storyLayout({ ...graph, root: null }, null, 'storyAll').positions.size, 5);
  });
  it('appends a target or return with fresh identities, preserves existing scope and refuses broken choices', () => {
    const { project, dialogue, root, end } = fixture();
    const reply = { kind: 'reply', reply: 'Back', target: root };
    const result = editStory(project, end, reply, id);
    assert.equal(result.semantics.nodes.find(node => node.id === end).entry.menuKind, 'npc_say_menu');
    assert.match(compileProjectDialogue(result, dialogue.id).lua, /Back/);
    const added = editStory(project, root, { ...reply, target: '', text: 'Greetings' }, id);
    assert.match(compileProjectDialogue(added, dialogue.id).lua, /Greetings/);
    assert.equal(added.semantics.nodes.length, 3); assert.equal(project.semantics.nodes.length, 2);
    assert.throws(() => editStory(project, 'missing', reply, id), /UNAVAILABLE/);
    assert.throws(() => editStory(project, root, { ...reply, target: 'missing' }, id), /UNAVAILABLE/);
    assert.throws(() => editStory(project, root, { ...reply, target: '', text: '' }, id), /TEXT_UPDATE/);
    assert.throws(() => editStory(project, root, { ...reply, reply: '' }, id), /PORT/);
    const shared = editStory(project, root, { ...reply, reply: 'Buy', target: end }, id);
    assert.equal(shared.semantics.choices.filter(choice => choice.nodeRef === end).length, 2);
    const broken = structuredClone(project);
    broken.semantics.choices[0].nodeRef = 'missing';
    assert.throws(() => editStory(broken, root, { ...reply, target: end }, id), /PROJECT_INVALID_REFERENCE/);
  });
  it('keeps author notes outside Lua, renders inert labels and guards stale, refused and busy edits', async () => {
    const dom = new JSDOM(readFileSync(new URL('../ui/shell.html', import.meta.url), 'utf8'), { url: 'https://story.test' });
    const { window } = dom, el = id => window.document.getElementById(id);
    const { project, dialogue, index, root, end } = fixture();
    let candidate, allowed = false, picked;
    const draft = { project, stamp: 1 };
    const ui = { businessDraft: () => draft,
      stageBusinessEdit(value, stamp) { assert.equal(stamp, 1); candidate = value; return { stamp: 2 }; },
      async applyBusinessDraft(stamp) { assert.equal(stamp, 2); return allowed; } };
    try {
      const story = installStory(window, ui, id => { picked = id; });
      const update = () => story.update(index, root, project.project.id);
      update(); update(); el('storyGraph').click();
      assert.equal(el('storyBoard').querySelectorAll('path').length, 1);
      const buttons = el('storyBoard').querySelectorAll('article button');
      buttons[0].click(); assert.equal(picked, root); buttons[1].click(); assert.equal(picked, end);
      el('storyRoutes').click(); assert.equal(el('storyBoard').querySelectorAll('.route').length, 1);
      el('storyBranch').click(); el('storyAll').click();
      el('storyPreview').value = '<b>literal</b>'; el('storyPreview').oninput();
      assert.equal(el('storyEdit').querySelector('blockquote').childElementCount, 0);
      el('storyNote').value = 'PRIVATE'; el('storyNote').oninput();
      const apply = el('storyApply'), pending = apply.onclick(); await apply.onclick(); await pending;
      const lua = compileProjectDialogue(candidate, dialogue.id).lua;
      assert.doesNotMatch(lua, /PRIVATE/); assert.match(lua, /literal/);
      assert.match(el('storyStatus').textContent, /staged/);
      allowed = true; el('storyTarget').value = end; el('storyTarget').onchange();
      assert.equal(el('storyNew').disabled, true);
      await el('storyAdd').onclick(); assert.match(el('storyStatus').textContent, /PORT/);
      el('storyReply').value = 'Other'; el('storyTarget').value = ''; el('storyTarget').onchange();
      el('storyNew').value = 'More'; await el('storyAdd').onclick();
      assert.equal(el('storyStatus').textContent, ''); assert.equal(candidate.semantics.nodes.length, 3);
      story.update(index, 'unknown', 'foreign'); assert.match(el('storyStatus').textContent, /STALE/);
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } });
      index.graph.nodes[0].label = 'x'.repeat(200);
      index.graph.nodes[1].enabled = false; index.graph.nodes[1].label = null;
      index.graph.edges.push({ ...index.graph.edges[0], from: end, to: root });
      index.links = () => ({ incoming: [1, 2] });
      draft.project.semantics.nodes.find(node => node.id === root).entry = { condition: {} };
      story.update({ ...index }, root, project.project.id);
      assert.match(el('storyBoard').textContent, /Long line/); assert.match(el('storyBoard').textContent, /Player-controlled/);
      assert.equal(el('storyReply'), null); assert.match(el('storyEdit').textContent, /Shared/);
      el('storyNote').oninput(); assert.match(el('storyStatus').textContent, /unavailable/);
      story.update(authoringIndex(null, null), null, null); assert.equal(el('storyEdit').childElementCount, 0);
      el('storyGraph').click(); assert.equal(el('storyPanel').hidden, true);
    } finally { window.close(); }
  });
});
