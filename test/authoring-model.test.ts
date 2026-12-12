/** Independent business navigation assertions; layout and labels never own identity. */
import assert from 'node:assert/strict';
import { projectFromDialogue, projectSemanticSnapshot } from '../src/project/NpcProject.js';
import { authoringIndex, searchAuthoring, authoringReferences } from '../ui/src/authoringModel.js';

const targets = { engine: '0.304.7', lua: '5.2' as const, runtimeAbi: 'native/v1', provider: 'hsqldb-world/v1' as const, sqlSchema: 1 };
function fixture() {
  let id = 0;
  return projectFromDialogue({ version: 1, name: 'Merchant', root: 'hello', nodes: [
    { id: 'hello', kind: 'text', text: 'Welcome', duration: 0, choices: [{ label: 'Buy', target: 'sale' }] },
    { id: 'sale', kind: 'text', text: 'Done', duration: 0, choices: [] },
  ] }, targets, () => 'author-' + ++id);
}

describe('Read-only project authoring index', () => {
  it('derives stable typed identities, ordered graph edges and exact owning dialogues without mutation', () => {
    const project = fixture(), before = projectSemanticSnapshot(project), dialogue = project.semantics.dialogues[0];
    const root = project.semantics.nodes.find(node => node.id === dialogue.rootNodeRef)!;
    const choice = project.semantics.choices[0];
    const index = authoringIndex(project, dialogue.id);
    assert.equal(index.lookup(root.id).kind, 'node');
    assert.equal(index.lookup(choice.id).dialogueId, dialogue.id);
    assert.equal(index.lookup(project.semantics.npcs[0].id).dialogueId, null);
    assert.equal(index.graph.root, root.id);
    assert.deepEqual(index.graph.edges.map(edge => [edge.from, edge.to, edge.kind, edge.entityId]), [[root.id, choice.nodeRef, 'choice', choice.id]]);
    assert.equal(index.lookup('absent'), null);
    assert.equal(projectSemanticSnapshot(project), before);
  });

  it('filters declared item references, typed rows and diagnostics without searching raw Lua', () => {
    const project = fixture(), dialogue = project.semantics.dialogues[0];
    const index = authoringIndex(project, dialogue.id), node = index.lookup(dialogue.rootNodeRef);
    index.diagnostics.push({ entityId: node.id, code: 'MISSING' });
    assert.equal(searchAuthoring(index, 'error:miss')[0].id, node.id);
    assert.equal(searchAuthoring(index, 'type:node', 'node').length, 2);
    assert.equal(searchAuthoring(index, 'text:welcome').length, 1);
    assert.equal(searchAuthoring(index, 'disabled:').length, 0);
    assert.equal(searchAuthoring(index, 'unused:').length, index.records.filter(record => !index.links(record.id).incoming.length).length);
    const changed = structuredClone(project);
    changed.semantics.nodes[0].entry = { action: { kind: 'grant-blocks', typeId: 488, count: 2 } };
    const edited = authoringIndex(changed, dialogue.id);
    assert.equal(searchAuthoring(edited, 'item:488').length, 1);
    assert.equal(searchAuthoring(edited, 'item:').length, 1);
    assert.equal(searchAuthoring(edited, 'item:48').length, 0);
  });

  it('searches labels, IDs and declared references by explicit type and locale, never silently translating dialogue text', () => {
    const project = fixture(), dialogue = project.semantics.dialogues[0];
    const rootText = project.semantics.texts.find(text => text.id === project.semantics.nodes[0].textRef)!;
    const changed = { ...project, semantics: { ...project.semantics, dialogueLocale: 'fr',
      texts: project.semantics.texts.map(text => text.id === rootText.id ? { ...text, values: { en: 'Welcome', fr: 'Bonjour' } } : text) } };
    const index = authoringIndex(changed, dialogue.id);
    assert.equal(searchAuthoring(index, ' BONJOUR ', 'node').length, 1);
    assert.equal(searchAuthoring(index, 'Welcome', 'node').length, 0);
    assert.equal(searchAuthoring(index, '', 'npc')[0].id, project.semantics.npcs[0].id);
    assert.equal(searchAuthoring(index, rootText.id, 'node').length, 1);
    assert.equal(searchAuthoring(index, '', 'not-a-kind').length, 0);
    assert.equal(searchAuthoring(index, '', 'all').length, index.records.length);
  });

  it('exposes incoming/outgoing references and unresolved edges without manufacturing missing owners', () => {
    const project = fixture(), dialogue = project.semantics.dialogues[0], root = project.semantics.nodes[0], choice = project.semantics.choices[0];
    const broken = { ...project, semantics: { ...project.semantics,
      choices: [{ ...choice, nodeRef: 'missing-node' }], nodes: project.semantics.nodes.map(node => node.id === root.id
        ? { ...node, reactions: [{ code: -1, nodeRef: 'missing-reaction' }] } : node) } };
    const index = authoringIndex(broken, dialogue.id);
    assert.ok(index.diagnostics.some(issue => issue.code === 'PROJECT_INVALID_REFERENCE'));
    assert.equal(index.graph.edges.find(edge => edge.to === 'missing-node').resolved, false);
    assert.equal(index.graph.edges.find(edge => edge.to === 'missing-reaction').kind, 'reaction');
    const refs = authoringReferences(index, root.id);
    assert.ok(refs.incoming.some(ref => ref.sourceId === dialogue.id && ref.property === 'rootNodeRef'));
    assert.ok(refs.outgoing.some(ref => ref.targetId === choice.id && ref.property === 'choiceRefs.0'));
    assert.deepEqual(authoringReferences(index, 'absent'), { incoming: [], outgoing: [] });
  });

  it('keeps empty/future views, missing dialogue selections and ambiguous business IDs non-navigable', () => {
    const empty = authoringIndex(null, null);
    assert.deepEqual(empty.records, []); assert.deepEqual(empty.graph.nodes, []); assert.equal(empty.graph.root, null);
    const project = fixture(), missing = authoringIndex(project, 'missing');
    assert.equal(missing.graph.root, null); assert.deepEqual(missing.graph.nodes, []);
    const same = project.semantics.nodes[0];
    const duplicate = { ...project, semantics: { ...project.semantics, nodes: [...project.semantics.nodes, { ...same }] } };
    assert.equal(authoringIndex(duplicate, project.semantics.dialogues[0].id).lookup(same.id), null);
  });

  it('indexes every reserved collection and declared nested reference without executing definitions or source', () => {
    const project = structuredClone(fixture()), data = project.semantics;
    const dialogue = data.dialogues[0], root = data.nodes[0], choice = data.choices[0];
    Object.assign(data, {
      namespaces: [{ id: 'scope', projectId: 'merchant', moduleId: 'main' }],
      variables: [{ id: 'balance', name: 'Balance', symbol: 'credits', dialogueRef: dialogue.id, scope: 'module', initialValue: 0 }],
      quests: [{ id: 'delivery', name: 'Delivery', profile: 'quest/v1', namespaceRef: 'scope', storageKey: 'parcel',
        stages: [{ id: 'delivered', name: 'Delivered', legacyStep: 2 }], stageRefs: ['delivered'], definition: {} }],
      modules: [{ id: 'shop', name: 'Shop', profile: 'module/v1', version: '1', definition: { source: 'throw not executed' } }],
      moduleInstances: [{ id: 'shop-instance', name: 'Shop instance', moduleRef: 'shop', version: '1', npcRef: data.npcs[0].id, namespaceRef: 'scope', parameters: {} }],
      resources: [{ id: 'game-items', path: 'catalog/items.json', bytes: 0, sha256: '0'.repeat(64), private: false }],
      catalogs: [{ id: 'items', name: 'Items', target: '0.304.7', version: '1', resourceRef: 'game-items', provenance: 'fixture' }],
      scenarios: [{ id: 'scenario', name: 'Sale scenario', version: 1, dialogueRef: dialogue.id, seed: 7, clock: 0, actors: {}, steps: [], ports: {}, customStubs: {}, expected: [] }],
      drafts: [{ id: 'draft', dialogueRef: dialogue.id, profile: 'blockly-draft/v1', blockId: 'inactive-block', definition: {} }],
    });
    Object.assign(dialogue, { namespaceRef: 'scope' });
    Object.assign(root, { entry: { variableRef: 'balance', actions: [{ objectiveQuestRef: 'delivery', moduleRef: 'shop',
      resourceRef: 'game-items', npcRef: data.npcs[0].id, textRef: root.textRef, empty: null, literal: 7, bad: { nodeRef: false } }] }, opaqueRef: 'receipt' });
    Object.assign(project.preservation, { originals: [{ id: 'source', kind: 'lua', source: 'do not execute' }], opaque: [
      { id: 'receipt', originalRef: 'source', ownerRef: root.id, code: 'UNSUPPORTED', start: 0, end: 14 },
      { id: 'unowned', originalRef: 'source', ownerRef: null, code: 'UNSUPPORTED', start: 0, end: 14 },
    ] });
    Object.assign(project.presentation.bindings, { [root.id]: 'root-block' });
    const before = projectSemanticSnapshot(project), index = authoringIndex(project, dialogue.id);
    assert.equal(index.lookup('scope').label, 'merchant/main'); assert.equal(index.lookup('game-items').label, 'catalog/items.json');
    assert.equal(index.lookup('draft').label, 'inactive-block'); assert.equal(index.lookup(root.id).blockId, 'root-block');
    assert.equal(index.lookup('receipt').dialogueId, dialogue.id); assert.equal(index.lookup('unowned').dialogueId, null);
    assert.equal(index.lookup('delivered').kind, 'stage'); assert.equal(index.lookup(choice.id).enabled, true);
    for (const id of ['balance', 'delivery', 'shop', 'game-items', 'source', 'scope', 'delivered']) assert.ok(index.references.some(ref => ref.targetId === id && ref.resolved), id);
    assert.ok(index.references.some(ref => ref.property === 'entry.actions.0.objectiveQuestRef'));
    assert.ok(index.references.some(ref => ref.property === 'ownerRef' && ref.targetKind === 'any' && ref.resolved));
    assert.ok(index.diagnostics.length > 0, 'Reserved definitions remain unsupported, not silently executable');
    assert.equal(projectSemanticSnapshot(project), before);
  });

  it('does not resolve wrong reference types, absent owner/text data or foreign-dialogue graph edges', () => {
    const project = structuredClone(fixture()), data = project.semantics, root = data.nodes[0], target = data.nodes[1], choice = data.choices[0], dialogue = data.dialogues[0];
    Object.assign(root, { enabled: false, choiceRefs: [...root.choiceRefs, 'missing-choice'],
      reactions: [{ code: -1, nodeRef: target.id }], entry: { display: { nodeRef: target.id } } });
    Object.assign(target, { dialogueRef: 'foreign-dialogue' });
    Object.assign(choice, { ownerNodeRef: 'absent-owner', textRef: data.npcs[0].id, enabled: false });
    const index = authoringIndex(project, dialogue.id);
    assert.equal(index.lookup(choice.id).dialogueId, null); assert.equal(index.lookup(choice.id).label, null);
    assert.equal(index.references.find(ref => ref.sourceId === choice.id && ref.property === 'textRef').resolved, false);
    assert.deepEqual(index.graph.edges.map(edge => [edge.kind, edge.enabled, edge.resolved]), [
      ['choice', false, false], ['reaction', false, false], ['display', false, false],
    ]);
    Object.assign(root, { enabled: true, entry: { display: { nodeRef: root.id } } });
    Object.assign(choice, { ownerNodeRef: root.id, nodeRef: 'missing-node' });
    assert.equal(authoringIndex(project, dialogue.id).graph.edges.find(edge => edge.kind === 'display').resolved, true);
    Object.assign(dialogue, { rootNodeRef: null });
    assert.equal(authoringIndex(project, dialogue.id).graph.root, null);
  });
});
