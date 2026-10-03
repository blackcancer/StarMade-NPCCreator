/** Actual Blockly edits must retain central authority and unrelated NPCs through save/reload. */
import assert from 'node:assert/strict';
import Blockly from 'blockly';
import { IDBFactory } from 'fake-indexeddb';
import { campaignProjectFixture } from './campaign-fixtures.js';
import { compileProjectDialogue, loadNpcProject, projectSemanticSnapshot, serializeNpcProject } from '../src/project/NpcProject.js';
import { registerAllBlocks } from '../ui/src/blocks/index.js';
import { importProjectWorkspace, captureProjectWorkspace, verifiedProjectWorkspace } from '../ui/src/projectWorkspace.js';
import { projectBlocklyProjection } from '../ui/src/projectProjection.js';
import { createProjectEditor } from '../ui/src/projectEditor.js';
import { createProjectStore } from '../ui/src/projectStore.js';

registerAllBlocks(Blockly);
const allocator = () => { let next = 0; return () => 'campaign-workspace-' + ++next; };
function authored(npc: string) {
  const workspace = new Blockly.Workspace(), greeting = workspace.newBlock('npc_greeting', npc + '-greeting');
  greeting.setFieldValue('campaign', 'PROJECT_ID'); greeting.setFieldValue(npc, 'MODULE_ID');
  greeting.setFieldValue('Hello ' + npc, 'TEXT');
  const choice = workspace.newBlock('npc_choice', npc + '-choice'); choice.setFieldValue('Apply', 'LABEL');
  greeting.getInput('CHOICES').connection.connect(choice.previousConnection);
  const transition = workspace.newBlock('npc_campaign_transition', npc + '-action');
  transition.setFieldValue('delivery-quest', 'QUEST_REF');
  transition.setFieldValue({ recruiter: 'accept', trader: 'handover', commander: 'claim-reward' }[npc], 'TRANSITION_REF');
  choice.getInput('ACTIONS').connection.connect(transition.previousConnection);
  return { workspace, greeting, choice, transition };
}
const source = workspace => JSON.stringify(Blockly.serialization.workspaces.save(workspace));

describe('Central campaign business/workspace round-trip', () => {
  it('snapshots the complete project before allocator callbacks can alter unrelated NPCs, recovery bytes or creation metadata', () => {
    const project = campaignProjectFixture(), before = structuredClone(project); let index = 0;
    const result = projectBlocklyProjection(Blockly, project, 'dialogue-recruiter', () => {
      project.semantics.texts.find(text => text.id === 'text-commander').values.en = 'Injected unrelated text';
      project.project.name = 'Injected name'; project.presentation.navigation.injected = 'unowned';
      project.preservation.originals.push({ id: 'injected-source', kind: 'lua', source: '-- injected' });
      return 'detached-projection-' + ++index;
    });
    assert.equal(result.editable, true, JSON.stringify(result.diagnostics));
    assert.equal(projectSemanticSnapshot(result.project), projectSemanticSnapshot(before));
    assert.equal(result.project.project.name, before.project.name);
    assert.deepEqual(result.project.presentation.navigation, before.presentation.navigation);
    assert.ok(!result.project.preservation.originals.some(original => original.id === 'injected-source'));
  });
  it('preserves direct choices and both campaign outcomes at the same root, including an ordinary menu self-return', () => {
    const project = campaignProjectFixture(), dialogueId = 'dialogue-recruiter';
    const root = project.semantics.nodes.find(node => node.id === 'root-recruiter');
    project.semantics.texts.push({ id: 'choice-text', key: 'choice-text', values: { en: 'More details' }, placeholders: [] });
    project.semantics.nodes.push({ id: 'choice-menu', dialogueRef: dialogueId, enabled: true, kind: 'text', textRef: 'choice-text',
      duration: 200, choiceRefs: ['choice-back'], reactions: [], opaqueRef: null, entry: { menuKind: 'npc_say_menu' } });
    root.choiceRefs = ['choice-detail'];
    project.semantics.choices.push({ id: 'choice-detail', ownerNodeRef: root.id, textRef: 'choice-text', nodeRef: 'choice-menu', enabled: true },
      { id: 'choice-back', ownerNodeRef: 'choice-menu', textRef: 'choice-text', nodeRef: 'choice-menu', enabled: true },
      { id: 'choice-root-back', ownerNodeRef: root.id, textRef: 'choice-text', nodeRef: root.id, enabled: true });
    root.choiceRefs.push('choice-root-back');
    const next = allocator(), projected = projectBlocklyProjection(Blockly, project, dialogueId, next);
    assert.equal(projected.editable, true, JSON.stringify(projected.diagnostics));
    assert.equal(projectSemanticSnapshot(projected.project), projectSemanticSnapshot(project));
    const workspace = new Blockly.Workspace();
    try {
      Blockly.serialization.workspaces.load(projected.state, workspace);
      const block = workspace.getBlockById(projected.project.presentation.bindings[root.id]);
      assert.equal(block.getInputTargetBlock('CHOICES').type, 'npc_choice');
      assert.ok(block.getInputTargetBlock('SUCCESS')); assert.ok(block.getInputTargetBlock('FAIL'));
      const captured = captureProjectWorkspace(Blockly, source(workspace), 'Dialogue', project.semantics.targets, next, projected.project, dialogueId);
      assert.equal(captured.supported, true, JSON.stringify(captured.diagnostics));
      assert.equal(projectSemanticSnapshot(captured.project), projectSemanticSnapshot(project));
      assert.deepEqual(captured.project.semantics.nodes.find(node => node.id === root.id).choiceRefs, root.choiceRefs);
    } finally { workspace.dispose(); }
  });
  it('regenerates all three root campaigns without caches, preserving shared terminals, IDs, owner tuples and unrelated data', () => {
    const next = allocator(); let project = campaignProjectFixture();
    project.preservation.originals.push({ id: 'root-original', kind: 'lua', source: '-- retained root source\n' });
    const initial = serializeNpcProject(project), semantics = projectSemanticSnapshot(project);
    for (const npc of ['recruiter', 'trader', 'commander']) {
      const dialogueId = 'dialogue-' + npc, before = serializeNpcProject(project);
      const projected = projectBlocklyProjection(Blockly, project, dialogueId, next);
      assert.equal(projected.editable, true, JSON.stringify(projected.diagnostics)); assert.deepEqual(projected.diagnostics, []);
      assert.equal(serializeNpcProject(project), before, 'projection never edits the input document');
      assert.equal(projectSemanticSnapshot(projected.project), semantics);
      const workspace = new Blockly.Workspace();
      try {
        Blockly.serialization.workspaces.load(projected.state, workspace);
        const root = workspace.getTopBlocks(false).find(block => block.type === 'npc_campaign_transition');
        assert.ok(root); assert.equal(root.campaignRoot_, true); assert.equal(root.previousConnection, null);
        assert.equal(root.getFieldValue('PROJECT_ID'), 'campaign'); assert.equal(root.getFieldValue('MODULE_ID'), npc);
        assert.equal(root.getFieldValue('QUEST_REF'), 'delivery-quest');
        const captured = captureProjectWorkspace(Blockly, source(workspace), 'Dialogue', project.semantics.targets, next, projected.project, dialogueId);
        assert.equal(captured.supported, true, JSON.stringify(captured.diagnostics));
        assert.equal(projectSemanticSnapshot(captured.project), semantics);
        const nodes = captured.project.semantics.nodes.filter(node => node.dialogueRef === dialogueId);
        assert.equal(nodes.length, 2); assert.deepEqual(nodes.find(node => node.id === 'root-' + npc).reactions,
          [0, 1].map(code => ({ code, nodeRef: 'result-' + npc })));
        project = captured.project;
      } finally { workspace.dispose(); }
    }
    const reloaded = loadNpcProject(serializeNpcProject(project)); assert.deepEqual(reloaded.diagnostics, []);
    assert.equal(projectSemanticSnapshot(reloaded.project), semantics);
    assert.deepEqual(project.preservation.originals.find(original => original.id === 'root-original'),
      JSON.parse(initial).preservation.originals[0]);
    const uncached = structuredClone(project); uncached.presentation.workspaces = {};
    for (const npc of ['recruiter', 'trader', 'commander']) {
      const regenerated = projectBlocklyProjection(Blockly, uncached, 'dialogue-' + npc, next);
      assert.equal(regenerated.editable, true, JSON.stringify(regenerated.diagnostics));
      assert.equal(projectSemanticSnapshot(regenerated.project), semantics);
    }
  });

  it('regenerates normal choice attachments without cached views instead of replacing the greeting with a fake campaign root', () => {
    const next = allocator(), initial = campaignProjectFixture(); let project = initial;
    for (const npc of ['recruiter', 'trader', 'commander']) {
      const { workspace } = authored(npc), dialogueId = 'dialogue-' + npc;
      try {
        const imported = importProjectWorkspace(Blockly, source(workspace), 'Dialogue', project.semantics.targets, next, project, dialogueId);
        assert.equal(imported.supported, true, JSON.stringify(imported.diagnostics)); project = imported.project;
      } finally { workspace.dispose(); }
    }
    const uncached = structuredClone(project); uncached.presentation.workspaces = {};
    const before = serializeNpcProject(uncached);
    for (const npc of ['recruiter', 'trader', 'commander']) {
      const dialogueId = 'dialogue-' + npc, projected = projectBlocklyProjection(Blockly, uncached, dialogueId, next);
      assert.equal(projected.editable, true, JSON.stringify(projected.diagnostics));
      assert.equal(projectSemanticSnapshot(projected.project), projectSemanticSnapshot(project));
      const workspace = new Blockly.Workspace();
      try {
        Blockly.serialization.workspaces.load(projected.state, workspace);
        const root = workspace.getTopBlocks(false).find(block => block.type === 'npc_greeting'); assert.ok(root);
        const choice = root.getInputTargetBlock('CHOICES'); assert.equal(choice.getFieldValue('LABEL'), 'Apply');
        const transition = choice.getInputTargetBlock('ACTIONS'); assert.equal(transition.type, 'npc_campaign_transition');
        assert.notEqual(transition.campaignRoot_, true); assert.equal(transition.getFieldValue('QUEST_REF'), 'delivery-quest');
        assert.equal(projected.project.presentation.bindings[project.semantics.dialogues.find(d => d.id === dialogueId).rootNodeRef], root.id);
      } finally { workspace.dispose(); }
    }
    assert.equal(serializeNpcProject(uncached), before);
  });

  it('edits a regenerated campaign root text/duration and persists undo/redo/reload without stale waiting metadata or scope adoption', async () => {
    const next = allocator(), project = campaignProjectFixture(), dialogueId = 'dialogue-trader';
    // Root and terminal text resources are deliberately distinct for this edit.
    project.semantics.texts.push({ id: 'trader-result-text', key: 'trader-result-text', values: { en: 'Result unchanged' }, placeholders: [] });
    project.semantics.nodes.find(node => node.id === 'result-trader').textRef = 'trader-result-text';
    const otherNodes = project.semantics.nodes.filter(node => node.dialogueRef !== dialogueId);
    const store = createProjectStore(new IDBFactory()), workspace = new Blockly.Workspace();
    try {
      const editor = createProjectEditor({ Blockly, workspace, store, targets: project.semantics.targets, allocate: next });
      const opened = await editor.open(serializeNpcProject(project), dialogueId); assert.equal(opened.readOnly, false);
      const rootId = editor.project().presentation.bindings['root-trader'], root = workspace.getBlockById(rootId);
      root.setFieldValue('Edited central root', 'TEXT'); root.setFieldValue('750', 'MS');
      const edited = editor.capture('Dialogue'); assert.equal(edited.supported, true, JSON.stringify(edited.diagnostics));
      assert.deepEqual(edited.project.semantics.nodes.filter(node => node.dialogueRef !== dialogueId), otherNodes);
      assert.deepEqual(edited.project.semantics.quests, project.semantics.quests);
      assert.equal(edited.project.semantics.nodes.find(node => node.id === 'root-trader').duration, 750);
      assert.equal(edited.project.semantics.texts.find(text => text.id === 'text-trader').values.en, 'Edited central root');
      assert.equal(edited.project.semantics.texts.find(text => text.id === 'trader-result-text').values.en, 'Result unchanged');
      assert.match(editor.compile().lua, /Edited central root/);
      await editor.save(true); assert.equal(await editor.undo(), true); assert.doesNotMatch(editor.compile().lua, /Edited central root/);
      assert.equal(await editor.redo(), true); assert.match(editor.compile().lua, /Edited central root/); await editor.save(true);
      const freshWorkspace = new Blockly.Workspace();
      try {
        const fresh = createProjectEditor({ Blockly, workspace: freshWorkspace, store, targets: project.semantics.targets, allocate: next });
        const reopened = await fresh.open(serializeNpcProject(edited.project), dialogueId); assert.equal(reopened.readOnly, false);
        assert.equal(freshWorkspace.getBlockById(rootId).getFieldValue('MS'), 750);
        freshWorkspace.getBlockById(rootId).setFieldValue('wrong_owner', 'MODULE_ID');
        const refused = fresh.capture('Dialogue'); assert.equal(refused.supported, false);
        assert.ok(refused.diagnostics.some(issue => issue.code === 'WORKSPACE_PERSISTENCE_SCOPE_CHANGED'));
        assert.deepEqual(refused.project.semantics.namespaces, project.semantics.namespaces);
      } finally { freshWorkspace.dispose(); }
    } finally { workspace.dispose(); }
  });
  it('retains an enabled choice with a disabled central destination as a recoverable inactive route, never an active dangling edge', () => {
    const next = allocator(), { workspace, choice, transition } = authored('recruiter'), initial = campaignProjectFixture(), dialogueId = 'dialogue-recruiter';
    try {
      transition.setEnabled(false); transition.setFieldValue('', 'QUEST_REF'); transition.setFieldValue('', 'TRANSITION_REF');
      let result = importProjectWorkspace(Blockly, source(workspace), 'Dialogue', initial.semantics.targets, next, initial, dialogueId);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics)); assert.equal(choice.isEnabled(), true);
      assert.equal(result.project.semantics.choices.length, 0, 'a disabled destination must not remain an enabled executable edge');
      assert.deepEqual(result.project.semantics.drafts.map(draft => draft.blockId).sort(), [choice.id, transition.id].sort());
      assert.deepEqual(verifiedProjectWorkspace(Blockly, result.project, dialogueId), result.project.presentation.workspaces[dialogueId]);
      transition.setFieldValue('delivery-quest', 'QUEST_REF'); transition.setFieldValue('accept', 'TRANSITION_REF'); transition.setEnabled(true);
      result = captureProjectWorkspace(Blockly, source(workspace), 'Dialogue', initial.semantics.targets, next, result.project, dialogueId);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics)); assert.equal(result.project.semantics.choices.length, 1);
      assert.equal(result.project.semantics.drafts.length, 0); assert.deepEqual(result.project.semantics.quests, initial.semantics.quests);
      assert.ok(compileProjectDialogue(result.project, dialogueId).lua);
    } finally { workspace.dispose(); }
  });
  it('imports every explicitly selected NPC while retaining definitions, recovery sources and other views', () => {
    const next = allocator(); let project = campaignProjectFixture();
    const quests = structuredClone(project.semantics.quests);
    project.preservation.originals.push({ id: 'prior-original', kind: 'lua', source: '-- owned prior source' });
    for (const npc of ['recruiter', 'trader', 'commander']) {
      const { workspace } = authored(npc), before = serializeNpcProject(project), dialogueId = 'dialogue-' + npc;
      try {
        const otherNodes = project.semantics.nodes.filter(n => n.dialogueRef !== dialogueId);
        const otherViews = structuredClone(project.presentation.workspaces);
        const original = source(workspace), result = importProjectWorkspace(Blockly, original, 'Dialogue', project.semantics.targets, next, project, dialogueId);
        assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
        assert.equal(serializeNpcProject(project), before);
        project = result.project;
        assert.deepEqual(project.semantics.quests, quests);
        assert.deepEqual(project.semantics.nodes.filter(n => n.dialogueRef !== dialogueId), otherNodes);
        for (const [id, state] of Object.entries(otherViews)) assert.deepEqual(project.presentation.workspaces[id], state);
        assert.equal(project.preservation.originals[0].id, 'prior-original');
        assert.equal(project.preservation.originals.at(-1).source, original);
        assert.equal(project.preservation.migrations.at(-1).ids.dialogue, dialogueId);
        assert.ok(!Object.keys(project.preservation.migrations.at(-1).ids).some(key => key.startsWith('quest:')));
        const action = project.semantics.nodes.find(n => n.dialogueRef === dialogueId && n.entry.action)?.entry.action;
        assert.equal(action.questRef, 'delivery-quest');
        assert.ok(compileProjectDialogue(project, dialogueId).lua);
        assert.deepEqual(verifiedProjectWorkspace(Blockly, project, dialogueId), project.presentation.workspaces[dialogueId]);
        const projection = projectBlocklyProjection(Blockly, project, dialogueId, next);
        assert.equal(projection.editable, true); assert.deepEqual(projection.diagnostics, []);
        assert.deepEqual(loadNpcProject(serializeNpcProject(project)).diagnostics, []);
      } finally { workspace.dispose(); }
    }
    assert.equal(project.preservation.originals.length, 4, 'no intermediate IR receipt is retained as a workspace');
    assert.equal(project.preservation.migrations.length, 3);
  });

  it('keeps layout out of semantics, retains localized values and replaces only bounded edit receipts', () => {
    const next = allocator(), { workspace, greeting } = authored('trader');
    try {
      const initial = campaignProjectFixture(), dialogueId = 'dialogue-trader';
      let result = importProjectWorkspace(Blockly, source(workspace), 'Dialogue', initial.semantics.targets, next, initial, dialogueId);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
      let project = result.project;
      const root = project.semantics.nodes.find(n => n.id === project.semantics.dialogues.find(d => d.id === dialogueId).rootNodeRef);
      const rootText = project.semantics.texts.find(t => t.id === root.textRef);
      rootText.values.fr = 'Bonjour le marchand'; project.semantics.dialogueLocale = 'fr';
      greeting.setFieldValue('Bonjour le marchand', 'TEXT');
      result = captureProjectWorkspace(Blockly, source(workspace), 'Dialogue', project.semantics.targets, next, project, dialogueId);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics)); project = result.project;
      const beforeLayout = projectSemanticSnapshot(project), identities = project.semantics.nodes.map(n => n.id);
      greeting.moveBy(400, 500); greeting.setCollapsed(true);
      result = captureProjectWorkspace(Blockly, source(workspace), 'Dialogue', project.semantics.targets, next, project, dialogueId);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
      assert.equal(projectSemanticSnapshot(result.project), beforeLayout);
      assert.deepEqual(result.project.semantics.nodes.map(n => n.id), identities);
      project = result.project; greeting.setFieldValue('Texte modifié', 'TEXT');
      result = captureProjectWorkspace(Blockly, source(workspace), 'Dialogue', project.semantics.targets, next, project, dialogueId);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
      assert.deepEqual(result.project.semantics.texts.find(t => t.id === rootText.id).values, { en: 'Hello trader', fr: 'Texte modifié' });
      assert.equal(result.project.preservation.originals.length, 2, 'immutable import plus latest authored edit');
      assert.deepEqual(result.project.semantics.quests, initial.semantics.quests);
    } finally { workspace.dispose(); }
  });

  it('removes the last active reference without deleting shared authority and retains disabled references as stable drafts', () => {
    const next = allocator(), { workspace, choice, transition } = authored('recruiter');
    try {
      const initial = campaignProjectFixture(), dialogueId = 'dialogue-recruiter';
      let result = importProjectWorkspace(Blockly, source(workspace), 'Dialogue', initial.semantics.targets, next, initial, dialogueId);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
      choice.setEnabled(false);
      transition.setFieldValue('', 'QUEST_REF'); transition.setFieldValue('', 'TRANSITION_REF');
      result = captureProjectWorkspace(Blockly, source(workspace), 'Dialogue', initial.semantics.targets, next, result.project, dialogueId);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
      assert.ok(result.project.semantics.drafts.some(d => d.blockId === transition.id));
      assert.deepEqual(result.project.semantics.drafts.find(d => d.blockId === transition.id).definition.fields, { QUEST_REF: '', TRANSITION_REF: '' });
      assert.deepEqual(result.project.semantics.quests, initial.semantics.quests);
      assert.doesNotMatch(compileProjectDialogue(result.project, dialogueId).lua, /local function _campaignTransition\(/);
      const drafts = structuredClone(result.project.semantics.drafts);
      result = captureProjectWorkspace(Blockly, source(workspace), 'Dialogue', initial.semantics.targets, next, result.project, dialogueId);
      assert.deepEqual(result.project.semantics.drafts, drafts);
      choice.dispose();
      result = captureProjectWorkspace(Blockly, source(workspace), 'Dialogue', initial.semantics.targets, next, result.project, dialogueId);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
      assert.deepEqual(result.project.semantics.quests, initial.semantics.quests);
      assert.deepEqual(result.project.semantics.namespaces, initial.semantics.namespaces);
      assert.deepEqual(result.project.semantics.drafts, []);
      assert.deepEqual(verifiedProjectWorkspace(Blockly, result.project, dialogueId), result.project.presentation.workspaces[dialogueId]);
    } finally { workspace.dispose(); }
  });

  it('preserves broken reference bytes for repair without losing other NPCs or adopting a changed persistence scope', () => {
    const next = allocator(), { workspace, transition, greeting } = authored('commander');
    try {
      const initial = campaignProjectFixture(), dialogueId = 'dialogue-commander';
      let result = importProjectWorkspace(Blockly, source(workspace), 'Dialogue', initial.semantics.targets, next, initial, dialogueId);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
      const good = result.project;
      transition.setFieldValue('missing', 'TRANSITION_REF');
      const broken = source(workspace);
      result = captureProjectWorkspace(Blockly, broken, 'Dialogue', initial.semantics.targets, next, good, dialogueId);
      assert.equal(result.supported, false); assert.ok(result.diagnostics.length);
      assert.deepEqual(result.project.semantics.quests, good.semantics.quests);
      assert.deepEqual(result.project.semantics.nodes.filter(n => n.dialogueRef !== dialogueId), good.semantics.nodes.filter(n => n.dialogueRef !== dialogueId));
      assert.ok(result.project.preservation.originals.some(o => o.source === broken));
      assert.equal(compileProjectDialogue(result.project, dialogueId).lua, null);
      transition.setFieldValue('claim-reward', 'TRANSITION_REF');
      result = captureProjectWorkspace(Blockly, source(workspace), 'Dialogue', initial.semantics.targets, next, result.project, dialogueId);
      assert.equal(result.supported, true, JSON.stringify(result.diagnostics));
      assert.ok(compileProjectDialogue(result.project, dialogueId).lua);
      assert.ok(result.project.preservation.originals.some(o => o.source === broken), 'opaque recovery evidence survives repair');
      greeting.setFieldValue('changed_scope', 'MODULE_ID');
      const refused = captureProjectWorkspace(Blockly, source(workspace), 'Dialogue', initial.semantics.targets, next, result.project, dialogueId);
      assert.equal(refused.supported, false);
      assert.ok(refused.diagnostics.some(d => d.code === 'WORKSPACE_PERSISTENCE_SCOPE_CHANGED'));
      assert.deepEqual(refused.project.semantics.namespaces, initial.semantics.namespaces);
    } finally { workspace.dispose(); }
  });

  it('opens a verified central view, saves real IndexedDB data and supports edit/undo/redo/reload without changing owner tuples', async () => {
    const next = allocator(), { workspace: authoredWorkspace } = authored('trader');
    const workspace = new Blockly.Workspace(), store = createProjectStore(new IDBFactory());
    try {
      const initial = campaignProjectFixture(), dialogueId = 'dialogue-trader';
      const imported = importProjectWorkspace(Blockly, source(authoredWorkspace), 'Dialogue', initial.semantics.targets, next, initial, dialogueId);
      assert.equal(imported.supported, true, JSON.stringify(imported.diagnostics));
      const editor = createProjectEditor({ Blockly, workspace, store, targets: initial.semantics.targets, allocate: next });
      const opened = await editor.open(serializeNpcProject(imported.project), dialogueId);
      assert.equal(opened.readOnly, false); assert.deepEqual(opened.diagnostics, []);
      workspace.getBlockById('trader-greeting').setFieldValue('Edited trader', 'TEXT');
      const edited = editor.capture('Dialogue'); assert.equal(edited.supported, true, JSON.stringify(edited.diagnostics));
      assert.deepEqual(edited.project.semantics.quests, initial.semantics.quests);
      assert.match(editor.compile().lua, /Edited trader/);
      await editor.save(true);
      assert.equal(await editor.undo(), true); assert.doesNotMatch(editor.compile().lua, /Edited trader/);
      assert.equal(await editor.redo(), true); assert.match(editor.compile().lua, /Edited trader/);
      await editor.save(true);
      const freshWorkspace = new Blockly.Workspace();
      try {
        const fresh = createProjectEditor({ Blockly, workspace: freshWorkspace, store, targets: initial.semantics.targets, allocate: next });
        const reopened = await fresh.open(serializeNpcProject(edited.project), dialogueId);
        assert.equal(reopened.readOnly, false); assert.match(fresh.compile().lua, /Edited trader/);
        assert.equal(freshWorkspace.getBlockById('trader-action').getFieldValue('QUEST_REF'), 'delivery-quest');
      } finally { freshWorkspace.dispose(); }
    } finally { authoredWorkspace.dispose(); workspace.dispose(); }
  });
});
